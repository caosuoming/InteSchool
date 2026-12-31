import type { Courseware, DocumentRecord, ExamPaper, Lecture, Material, ResourceFilter, ResourceFolder, ResourcePage, ResourceSortKey } from "../src/types/index.js";
import type { SqlClient } from "./sql-client.js";
import type { AppState, TeacherRecord } from "./types.js";
import { projectResourceListItem } from "./lib/resource-list-projection.js";
import { isSubjectScopedResource, resourceSubject, selectedSubject, teacherResourceScope } from "./lib/resource-subject.js";
import { albumCollection, orderedAlbumResourceIds, resourceTypeForAlbum, visibleAlbums, type AlbumCollection } from "./resource-albums.js";

export type ResourceCollection = "questions" | "examPapers" | "lectures" | "coursewares" | "materials" | "documents" | "answerSheets";
export type ResourceRecord = ExamPaper | Lecture | Courseware | Material | DocumentRecord;
export type ResourcePageResult = ResourcePage<ResourceRecord>;

const COLLECTIONS = new Set<ResourceCollection>(["examPapers", "lectures", "coursewares", "materials", "documents", "answerSheets"]);
type Filter = ResourceFilter;

class Where {
  readonly clauses: string[] = [];
  readonly params: unknown[] = [];
  param(value: unknown): string {
    this.params.push(value);
    return `$${this.params.length}`;
  }
  add(sql: string, value?: unknown): void {
    this.clauses.push(value === undefined ? sql : sql.replaceAll("__PARAM__", this.param(value)));
  }
}

function selectedAlbum(
  state: AppState, collection: AlbumCollection | undefined, filter: Filter, teacher: TeacherRecord,
): ResourceFolder | undefined {
  if (!filter.albumId) return undefined;
  if (!collection) throw new Error("当前资源库不支持专辑");
  const album = ((state.resourceFolders || []) as ResourceFolder[]).find((item) => item.id === filter.albumId);
  if (!album || album.teacherId !== teacher.id || album.resourceType !== resourceTypeForAlbum(collection)
    || !isSubjectScopedResource(state, teacher, album as unknown as Record<string, unknown>)) {
    throw new Error("专辑不存在或不属于当前学科");
  }
  return album;
}

function subjectClause(where: Where, state: AppState, teacher: TeacherRecord): void {
  const subject = selectedSubject(teacher);
  if (!subject) return;
  const scope = where.param(teacherResourceScope(teacher));
  const selected = where.param(subject);
  const schoolIds = [...new Set((teacher.affiliations || []).map((item) => item.schoolId).filter((id): id is string => typeof id === "string"))];
  const inherited = where.param(schoolIds.filter((id) => resourceSubject(state, { teacherId: teacher.id, schoolId: id }) === subject));
  const inheritedElsewhere = resourceSubject(state, { teacherId: teacher.id }) === subject
    ? ` OR NOT coalesce(school_id = ANY(${where.param(schoolIds)}::text[]), false)` : "";
  const affiliation = teacher.affiliations.find((item) => item.id === teacher.currentAffiliationId) || teacher.affiliations.find((item) => item.isCurrent);
  const approvedSubjects = affiliation && (!affiliation.status || affiliation.status === "active")
    ? (Array.isArray(affiliation?.subjects) && affiliation.subjects.length ? affiliation.subjects : [affiliation?.subject])
      .filter((item): item is string => typeof item === "string" && Boolean(item.trim())).map((item) => item.trim()) : [];
  const approved = where.param(JSON.stringify(approvedSubjects));
  where.clauses.push(`(
    (school_id IS DISTINCT FROM ${scope}
      AND nullif(btrim(data_json->>'subjectReviewedAt'), '') IS NULL)
    OR (btrim(coalesce(data_json->>'subject', '')) = ${selected}
      AND (nullif(btrim(data_json->>'subjectReviewedAt'), '') IS NOT NULL
        OR NOT coalesce((data_json->>'subjectReviewRequired')::boolean, false)))
    OR (coalesce((data_json->>'subjectReviewRequired')::boolean, false)
      AND nullif(btrim(data_json->>'subjectReviewedAt'), '') IS NULL
      AND (nullif(data_json->>'createdAt', '') IS NULL
        OR nullif(data_json->>'createdAt', '')::timestamptz < '2026-12-25T01:40:03Z'::timestamptz)
      AND ${selected} IN (SELECT value FROM jsonb_array_elements_text(${approved}::jsonb))
      AND (school_id = ANY(${inherited}::text[])${inheritedElsewhere}))
  )`);
}

export function resourceWhere(state: AppState, collection: ResourceCollection, filter: Filter, teacher: TeacherRecord, roots = true): Where {
  const where = new Where();
  const album = selectedAlbum(state, albumCollection(collection), filter, teacher);
  if (album) where.add("id = ANY(__PARAM__::text[])", orderedAlbumResourceIds(state, collection as AlbumCollection, album));
  const base = collection === "answerSheets" ? "collection IN ('examPapers', 'lectures')" : `collection = ${where.param(collection)}`;
  where.clauses.push(base, `owner_id = ${where.param(teacher.id)}`, "nullif(data_json->>'deletedAt', '') IS NULL");
  if (roots && collection !== "documents" && !album) where.clauses.push("NOT coalesce((data_json->>'isExtractCopy')::boolean, false)");
  if (collection === "coursewares") where.clauses.push("NOT coalesce((data_json->>'migratedToMaterial')::boolean, false)");
  if (collection === "answerSheets" && filter.documentCollection) {
    where.add("collection = __PARAM__", filter.documentCollection);
  }
  if (collection === "answerSheets" || filter.publishedAnswerSheetOnly) {
    where.clauses.push("coalesce((data_json->>'hasAnswerSheet')::boolean, false)",
      "nullif(btrim(data_json->>'answerSheetRevisionId'), '') IS NOT NULL",
      "nullif(btrim(data_json->>'answerSheetPublishedAt'), '') IS NOT NULL");
  }
  subjectClause(where, state, teacher);
  if (filter.teacherId) where.add("owner_id = __PARAM__", filter.teacherId);
  if (filter.schoolId) where.add("school_id = __PARAM__", filter.schoolId);
  if (filter.ids?.length) where.add("id = ANY(__PARAM__::text[])", filter.ids);
  if (filter.keyword?.trim()) {
    const fields = collection === "documents" ? ["fileName"]
      : collection === "coursewares" ? ["title", "description", "content", "sourceResourceTitle"]
        : collection === "materials" ? ["title", "description", "content"]
          : ["title", "description"];
    const text = fields.map((field) => `coalesce(data_json->>'${field}', '')`).join(" || ' ' || ");
    where.add(`strpos(lower(${text}), __PARAM__) > 0`, filter.keyword.trim().toLowerCase());
  }
  for (const [key, column] of [["grade", "grade"], ["schoolYear", "schoolYear"], ["typeId", "typeId"]] as const) {
    const value = filter[key];
    if (value) where.add(`data_json->>'${column}' = __PARAM__`, value);
  }
  if (filter.semester) where.add("coalesce(data_json->>'semester', '上学期') = __PARAM__", filter.semester);
  if (filter.type) where.add(collection === "documents" ? "data_json->>'fileType' = __PARAM__" : "data_json->>'type' = __PARAM__", filter.type);
  const arrayFilter = (field: string, ids: string[] | undefined, logic?: "and" | "or") => {
    if (!ids?.length) return;
    where.add(logic === "and" ? `coalesce(data_json->'${field}', '[]'::jsonb) @> __PARAM__::jsonb`
      : `coalesce(data_json->'${field}', '[]'::jsonb) ?| __PARAM__::text[]`, logic === "and" ? JSON.stringify(ids) : ids);
  };
  arrayFilter("chapterIds", filter.chapterIds, filter.chapterLogic);
  if (collection === "examPapers" || collection === "lectures" || collection === "answerSheets") {
    if (filter.knowledgePointIds?.length) {
      const ids = where.param(filter.knowledgePointIds);
      const linked = `SELECT 1 FROM app_records q
        WHERE q.collection = 'questions' AND q.owner_id = app_records.owner_id
          AND nullif(q.data_json->>'deletedAt', '') IS NULL
          AND coalesce(q.data_json->'knowledgePointIds', '[]'::jsonb) ?| ${ids}::text[]
          AND (q.id IN (SELECT jsonb_array_elements_text(jsonb_path_query_array(app_records.data_json, '$.**.questionId')))
            OR EXISTS (SELECT 1 FROM app_records copy
              WHERE copy.collection = app_records.collection AND copy.owner_id = app_records.owner_id
                AND copy.data_json->>'sourceResourceId' = app_records.id
                AND nullif(copy.data_json->>'deletedAt', '') IS NULL
                AND q.id IN (SELECT jsonb_array_elements_text(jsonb_path_query_array(copy.data_json, '$.**.questionId')))))`;
      where.clauses.push(filter.knowledgeLogic === "and"
        ? `NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(${ids}::jsonb) wanted(value)
          WHERE NOT EXISTS (SELECT 1 FROM app_records q
            WHERE q.collection = 'questions' AND q.owner_id = app_records.owner_id
              AND nullif(q.data_json->>'deletedAt', '') IS NULL
              AND q.data_json->'knowledgePointIds' @> jsonb_build_array(wanted.value)
              AND (q.id IN (SELECT jsonb_array_elements_text(jsonb_path_query_array(app_records.data_json, '$.**.questionId')))
                OR EXISTS (SELECT 1 FROM app_records copy
                  WHERE copy.collection = app_records.collection AND copy.owner_id = app_records.owner_id
                    AND copy.data_json->>'sourceResourceId' = app_records.id
                    AND nullif(copy.data_json->>'deletedAt', '') IS NULL
                    AND q.id IN (SELECT jsonb_array_elements_text(jsonb_path_query_array(copy.data_json, '$.**.questionId')))))))`
        : `EXISTS (${linked})`);
    }
  } else arrayFilter("knowledgePointIds", filter.knowledgePointIds, filter.knowledgeLogic);
  arrayFilter("thoughtMethodIds", filter.thoughtMethodIds, filter.methodLogic);
  arrayFilter("errorReasonIds", filter.errorReasonIds, filter.errorReasonLogic);
  if (filter.onlyUncategorized) {
    where.clauses.push("jsonb_array_length(coalesce(data_json->'chapterIds', '[]'::jsonb)) = 0");
    if (collection !== "answerSheets") where.clauses.push("jsonb_array_length(coalesce(data_json->'knowledgePointIds', '[]'::jsonb)) = 0");
  }
  if (filter.onlyUnused && (collection === "examPapers" || collection === "lectures")) {
    where.clauses.push(`EXISTS (SELECT 1 FROM app_records candidate
      WHERE candidate.collection = app_records.collection AND candidate.owner_id = app_records.owner_id
        AND (candidate.id = app_records.id OR candidate.data_json->>'sourceResourceId' = app_records.id)
        AND nullif(candidate.data_json->>'deletedAt', '') IS NULL
        AND (jsonb_array_length(coalesce(candidate.data_json->'classIds', '[]'::jsonb)) > 0
          OR jsonb_array_length(coalesce(candidate.data_json->'studentIds', '[]'::jsonb)) > 0)
        AND NOT EXISTS (SELECT 1 FROM app_records answer
          WHERE answer.collection = 'answerRecords' AND answer.data_json->>'lectureId' = candidate.id))`);
  }
  if (filter.documentCategory && (collection === "examPapers" || collection === "lectures")) {
    if (filter.documentCategory === "authored") where.clauses.push("nullif(btrim(data_json->>'originalFileUrl'), '') IS NULL");
    else {
      where.clauses.push("nullif(btrim(data_json->>'originalFileUrl'), '') IS NOT NULL");
      const extracted = `(coalesce(data_json->>'extractStatus' = 'done', false) OR EXISTS (SELECT 1 FROM app_records copy
        WHERE copy.collection = app_records.collection AND copy.owner_id = app_records.owner_id
          AND copy.data_json->>'sourceResourceId' = app_records.id
          AND nullif(copy.data_json->>'deletedAt', '') IS NULL
          AND coalesce((copy.data_json->>'isExtractCopy')::boolean, false)))`;
      where.clauses.push(filter.documentCategory === "extracted" ? extracted : `NOT ${extracted}`);
    }
  }
  return where;
}

function projection(collection: ResourceCollection): string {
  const pieces = [`'projectionCollection', collection`];
  if (collection === "lectures" || collection === "answerSheets") pieces.push("'sectionCount', CASE WHEN collection = 'lectures' THEN jsonb_array_length(coalesce(data_json->'sections', '[]'::jsonb)) ELSE NULL END, 'sections', CASE WHEN collection = 'lectures' THEN '[]'::jsonb ELSE NULL END");
  if (collection === "examPapers" || collection === "answerSheets") pieces.push("'questionCount', CASE WHEN collection = 'examPapers' THEN jsonb_array_length(coalesce(data_json->'questions', '[]'::jsonb)) ELSE NULL END");
  if (collection === "documents") pieces.push("'sectionCount', jsonb_array_length(coalesce(data_json->'sections', '[]'::jsonb)), 'sections', '[]'::jsonb");
  if (collection === "coursewares") pieces.push("'content', left(coalesce(data_json->>'content', ''), 240), 'contentPreview', left(coalesce(data_json->>'content', ''), 240)");
  if (collection === "materials") pieces.push("'contentPreview', CASE WHEN data_json->>'type' = 'mathLab' THEN '数学实验素材' ELSE left(coalesce(data_json->>'content', ''), 240) END");
  return `(data_json - 'sections' - 'contentBlocks' - 'questions' - 'content' - 'annotationSummary' || jsonb_strip_nulls(jsonb_build_object(${pieces.join(", ")})))`;
}

function ordering(sortKey: ResourceSortKey): string {
  if (sortKey === "title") return "coalesce(data_json->>'title', data_json->>'fileName', '') ASC, collection, id";
  const field = sortKey === "created" ? "createdAt" : "updatedAt";
  return `NULLIF(data_json->>'${field}', '')::timestamptz DESC NULLS LAST, collection, id`;
}

function documentIdsCount(result: { rows: Array<{ total: number | string }> }): number {
  return Number(result.rows[0]?.total || 0);
}

function bounds(total: number, page: number, pageSize: number): { size: number; page: number } {
  const size = Math.max(1, Math.min(200, Math.floor(pageSize) || 20));
  return { size, page: Math.max(1, Math.min(Math.max(1, Math.ceil(total / size)), Math.floor(page) || 1)) };
}

export async function searchResourcePageSql(
  sql: SqlClient, state: AppState, collection: ResourceCollection, filter: Filter,
  page: number, pageSize: number, sortKey: ResourceSortKey, teacher: TeacherRecord,
): Promise<ResourcePageResult> {
  if (!COLLECTIONS.has(collection)) throw new Error("不支持的资源集合");
  if (!["updated", "created", "title"].includes(sortKey)) throw new Error("不支持的资源排序");
  if (!Number.isFinite(page) || !Number.isFinite(pageSize)
    || !Number.isInteger(page) || !Number.isInteger(pageSize)) throw new Error("分页参数无效");
  const where = resourceWhere(state, collection, filter, teacher);
  const condition = where.clauses.join(" AND ");
  const kind = filter.albumId ? undefined : albumCollection(collection);
  const documentIds = kind ? await sql.query<{ id: string; created_at: string | null; album_id: string | null }>(`
    SELECT id, data_json->>'createdAt' AS created_at, (
      SELECT f.id FROM app_records f WHERE f.collection = 'resourceFolders'
        AND f.owner_id = app_records.owner_id AND f.data_json->>'resourceType' = $${where.params.length + 1}
        AND coalesce(f.data_json->'resourceIds', '[]'::jsonb) @> jsonb_build_array(app_records.id)
        AND btrim(coalesce(f.data_json->>'subject', '')) = btrim(coalesce(app_records.data_json->>'subject', ''))
      LIMIT 1
    ) AS album_id FROM app_records WHERE ${condition} ORDER BY ${ordering(sortKey)}
  `, [...where.params, resourceTypeForAlbum(kind)]) : { rows: [] };
  let albums: ResourceFolder[] = [];
  let albumResourceDates: Record<string, string> = {};
  if (kind) {
    const visibleIds = new Set(documentIds.rows.map((item) => item.id));
    albums = visibleAlbums(state, kind, teacher, visibleIds);
  }
  // 只允许当前学科可见的专辑收起文档；已归类到其他学科的文档必须作为外层项返回。
  const groupedIds = new Set(documentIds.rows.filter((item) => item.album_id
    && albums.some((album) => album.id === item.album_id))
    .map((item) => item.id));
  const outerRows = kind ? [
    ...albums.map((album) => ({ kind: "album" as const, id: album.id })),
    ...documentIds.rows.filter((item) => !groupedIds.has(item.id)).map((item) => ({ kind: "document" as const, id: item.id })),
  ] : [];
  const count = kind ? { rows: [{ total: outerRows.length }] } : await sql.query<{ total: number | string }>(
    `SELECT count(*) AS total FROM app_records WHERE ${condition}`, where.params,
  );
  const total = documentIdsCount(count);
  const boundsValue = bounds(total, page, pageSize);
  const start = (boundsValue.page - 1) * boundsValue.size;
  const outerPage = outerRows.slice(start, start + boundsValue.size);
  const wantedIds = kind
    ? outerPage.filter((item) => item.kind === "document").map((item) => item.id)
    : [];
  const pageParams = [...where.params, boundsValue.size, start];
  const rows = kind ? await sql.query<{ data_json: ResourceRecord; collection: ResourceCollection }>(`
    SELECT ${projection(collection)} AS data_json, collection FROM app_records
    WHERE ${condition} AND id = ANY($${where.params.length + 1}::text[]) ORDER BY ${ordering(sortKey)}
  `, [...where.params, wantedIds]) : await sql.query<{ data_json: ResourceRecord; collection: ResourceCollection }>(`
    SELECT ${projection(collection)} AS data_json, collection FROM app_records
    WHERE ${condition} ORDER BY ${ordering(sortKey)} LIMIT $${pageParams.length - 1} OFFSET $${pageParams.length}
  `, pageParams);
  const project = (record: ResourceRecord, kind: ResourceCollection) => projectResourceListItem(
    (kind === "answerSheets" ? "examPapers" : kind) as "examPapers" | "lectures" | "coursewares" | "materials" | "documents", record,
  ) as ResourceRecord;
  const items = rows.rows.map((row) => project(row.data_json, row.collection));
  const pageAlbumIds = new Set(outerPage.filter((item) => item.kind === "album").map((item) => item.id));
  const pageAlbums = albums.filter((album) => pageAlbumIds.has(album.id));
  albumResourceDates = albums.length
    ? Object.fromEntries(documentIds.rows.filter((item) => item.album_id).map((item) => [item.id, item.created_at || ""]))
    : {};
  const albumTotals = Object.fromEntries(pageAlbums.map((album) => [album.id,
    documentIds.rows.filter((item) => item.album_id === album.id && groupedIds.has(item.id)).length]));
  let relatedItems: ResourceRecord[] = [];
  if (items.length && (collection === "examPapers" || collection === "lectures")) {
    const relatedWhere = resourceWhere(state, collection, { ...filter, albumId: undefined }, teacher, false);
    relatedWhere.add("coalesce((data_json->>'isExtractCopy')::boolean, false)");
    relatedWhere.add("data_json->>'sourceResourceId' = ANY(__PARAM__::text[])", items.map((item) => item.id));
    const related = await sql.query<{ data_json: ResourceRecord }>(`
      SELECT ${projection(collection)} AS data_json FROM app_records
      WHERE ${relatedWhere.clauses.join(" AND ")}
      ORDER BY NULLIF(data_json->>'updatedAt', '')::timestamptz DESC NULLS LAST, id
    `, relatedWhere.params);
    relatedItems = related.rows.map((row) => project(row.data_json, collection));
  }
  const directoryCounts: Record<string, string[]> = {};
  if (collection !== "documents") {
    const facetWhere = resourceWhere(state, collection, {
      ...filter, chapterIds: [], knowledgePointIds: [], thoughtMethodIds: [], errorReasonIds: [],
    }, teacher, !filter.albumId);
    const facets = await sql.query<{ id: string; count: number | string }>(`
      SELECT chapter.value AS id, count(*) AS count FROM app_records
      CROSS JOIN LATERAL jsonb_array_elements_text(coalesce(data_json->'chapterIds', '[]'::jsonb)) AS chapter(value)
      WHERE ${facetWhere.clauses.join(" AND ")} GROUP BY chapter.value
    `, facetWhere.params);
    for (const facet of facets.rows) directoryCounts[facet.id] = Array(Number(facet.count)).fill(facet.id) as string[];
  }
  let filteredIds: string[] | undefined;
  if (filter.chapterIds?.length || filter.knowledgePointIds?.length || filter.thoughtMethodIds?.length || filter.errorReasonIds?.length) {
    const ids = await sql.query<{ id: string }>(`SELECT id FROM app_records WHERE ${condition}`, where.params);
    filteredIds = ids.rows.map((item) => item.id);
  }
  return { items, total, relatedItems, directoryCounts,
    ...(kind ? { albums: pageAlbums, albumTotals, albumResourceDates } : {}),
    ...(filteredIds ? { filteredIds } : {}) };
}

function questionIds(value: unknown, ids = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((item) => questionIds(item, ids));
  else if (value && typeof value === "object") for (const [key, child] of Object.entries(value)) {
    if (key === "questionId" && typeof child === "string") ids.add(child);
    else questionIds(child, ids);
  }
  return ids;
}

export function searchResourcePageInMemory(
  state: AppState, collection: ResourceCollection, filter: Filter,
  page: number, pageSize: number, sortKey: ResourceSortKey, teacher: TeacherRecord,
): ResourcePageResult {
  const sources = collection === "answerSheets" ? ["examPapers", "lectures"] as const : [collection] as const;
  const records = sources.filter((key) => !filter.documentCollection || key === filter.documentCollection)
    .flatMap((key) => (state[key] || []) as ResourceRecord[]);
  const album = selectedAlbum(state, albumCollection(collection), filter, teacher);
  const albumIds = album ? new Set(orderedAlbumResourceIds(state, collection as AlbumCollection, album)) : undefined;
  const arrayMatches = (values: string[] | undefined, wanted: string[] | undefined, logic?: "and" | "or") =>
    !wanted?.length || (logic === "and" ? wanted.every((id) => values?.includes(id)) : wanted.some((id) => values?.includes(id)));
  const visible = (record: ResourceRecord) => {
    const item = record as ResourceRecord & Record<string, unknown>;
    if (record.teacherId !== teacher.id || item.deletedAt || (collection !== "documents" && item.isExtractCopy && !filter.albumId) || item.migratedToMaterial) return false;
    return isSubjectScopedResource(state, teacher, item);
  };
  const knowledgeOf = (record: ResourceRecord) => {
    const copies = records.filter((entry) => (entry as ResourceRecord & Record<string, unknown>).sourceResourceId === record.id
      && !(entry as ResourceRecord & Record<string, unknown>).deletedAt);
    const ids = questionIds([record, ...copies]);
    return [...new Set(((state.questions || []) as Array<{ id: string; knowledgePointIds: string[] }>)
      .filter((question) => ids.has(question.id)).flatMap((question) => question.knowledgePointIds))];
  };
  const filtered = records.filter((record) => {
    const item = record as ResourceRecord & Record<string, unknown>;
    if (!visible(record) || (albumIds && !albumIds.has(record.id))) return false;
    if ((collection === "answerSheets" || filter.publishedAnswerSheetOnly)
      && !(item.hasAnswerSheet && item.answerSheetRevisionId && item.answerSheetPublishedAt)) return false;
    if (filter.teacherId && record.teacherId !== filter.teacherId) return false;
    if (filter.schoolId && record.schoolId !== filter.schoolId) return false;
    if (filter.ids?.length && !filter.ids.includes(record.id)) return false;
    const keyword = filter.keyword?.trim().toLowerCase();
    const fields = [item.title, item.description, item.sourceResourceTitle, item.fileName,
      ...(collection === "materials" || collection === "coursewares" ? [item.content] : [])];
    if (keyword && !fields.some((value) => typeof value === "string" && value.toLowerCase().includes(keyword))) return false;
    if (filter.grade && item.grade !== filter.grade) return false;
    if (filter.schoolYear && item.schoolYear !== filter.schoolYear) return false;
    if (filter.semester && (item.semester || "上学期") !== filter.semester) return false;
    if (filter.typeId && item.typeId !== filter.typeId) return false;
    if (filter.type && collection !== "answerSheets" && (collection === "documents" ? item.fileType : item.type) !== filter.type) return false;
    if (!arrayMatches(item.chapterIds as string[] | undefined, filter.chapterIds, filter.chapterLogic)) return false;
    const knowledge = collection === "examPapers" || collection === "lectures" || collection === "answerSheets" ? knowledgeOf(record) : item.knowledgePointIds;
    if (!arrayMatches(knowledge as string[], filter.knowledgePointIds, filter.knowledgeLogic)) return false;
    if (!arrayMatches(item.thoughtMethodIds as string[] | undefined, filter.thoughtMethodIds, filter.methodLogic)) return false;
    if (!arrayMatches(item.errorReasonIds as string[] | undefined, filter.errorReasonIds, filter.errorReasonLogic)) return false;
    if (filter.onlyUncategorized && (((item.chapterIds as string[] | undefined)?.length || 0) > 0
      || (collection !== "answerSheets" && (knowledge as string[]).length > 0))) return false;
    if (filter.onlyUnused && (collection === "examPapers" || collection === "lectures")) {
      const candidates = [record, ...records.filter((entry) => (entry as ResourceRecord & Record<string, unknown>).sourceResourceId === record.id
      && !(entry as ResourceRecord & Record<string, unknown>).deletedAt)];
      const used = new Set(((state.answerRecords || []) as Array<{ lectureId: string }>).map((item) => item.lectureId));
      if (!candidates.some((candidate) => {
        const entry = candidate as ResourceRecord & Record<string, unknown>;
        return (((entry.classIds as string[] | undefined)?.length || 0)
          + ((entry.studentIds as string[] | undefined)?.length || 0) > 0) && !used.has(candidate.id);
      })) return false;
    }
    if (filter.documentCategory && (collection === "examPapers" || collection === "lectures")) {
      const extracted = item.extractStatus === "done" || records.some((entry) => (entry as ResourceRecord & Record<string, unknown>).isExtractCopy && (entry as ResourceRecord & Record<string, unknown>).sourceResourceId === record.id && !(entry as ResourceRecord & Record<string, unknown>).deletedAt);
      const category = !item.originalFileUrl ? "authored" : extracted ? "extracted" : "uploaded";
      if (category !== filter.documentCategory) return false;
    }
    return true;
  });
  filtered.sort((left, right) => {
    if (album) {
      const order = orderedAlbumResourceIds(state, collection as AlbumCollection, album);
      return order.indexOf(left.id) - order.indexOf(right.id);
    }
    const l = left as ResourceRecord & { title?: string; updatedAt?: string; createdAt?: string };
    const r = right as ResourceRecord & { title?: string; updatedAt?: string; createdAt?: string };
    if (sortKey === "title") return String(l.title || "").localeCompare(String(r.title || ""), "zh");
    const lTime = sortKey === "created" ? l.createdAt : l.updatedAt;
    const rTime = sortKey === "created" ? r.createdAt : r.updatedAt;
    return String(rTime || "").localeCompare(String(lTime || "")) || left.id.localeCompare(right.id);
  });
  const kind = filter.albumId ? undefined : albumCollection(collection);
  const allIds = new Set(filtered.map((item) => item.id));
  const albums = kind ? visibleAlbums(state, kind, teacher, allIds) : [];
  const membership = new Map<string, ResourceFolder>();
  if (kind) for (const album of albums) for (const id of orderedAlbumResourceIds(state, kind, album)) {
    const member = filtered.find((item) => item.id === id) as ResourceRecord & { subject?: string } | undefined;
    if (member && member.subject === album.subject) membership.set(id, album);
  }
  const outerRows = kind ? [
    ...albums.map((album) => ({ kind: "album" as const, id: album.id })),
    ...filtered.filter((item) => !membership.has(item.id)).map((item) => ({ kind: "document" as const, id: item.id })),
  ] : [];
  const total = kind ? outerRows.length : filtered.length;
  const boundsValue = bounds(total, page, pageSize);
  const outerPage = outerRows.slice((boundsValue.page - 1) * boundsValue.size, boundsValue.page * boundsValue.size);
  const pageIds = kind ? new Set(outerPage.filter((item) => item.kind === "document").map((item) => item.id)) : undefined;
  const roots = pageIds ? filtered.filter((item) => pageIds.has(item.id)) : filtered.slice((boundsValue.page - 1) * boundsValue.size, boundsValue.page * boundsValue.size);
  const pageAlbumIds = new Set(outerPage.filter((item) => item.kind === "album").map((item) => item.id));
  const pageAlbums = albums.filter((album) => pageAlbumIds.has(album.id));
  const albumTotals = Object.fromEntries(pageAlbums.map((album) => [album.id,
    filtered.filter((item) => membership.get(item.id) === album).length]));
  const albumResourceDates = kind ? Object.fromEntries(filtered.map((item) => [item.id, item.createdAt])) : undefined;
  const ids = new Set(roots.map((item) => item.id));
  const relatedItems = (collection === "examPapers" || collection === "lectures")
    ? records.filter((entry) => (entry as ResourceRecord & Record<string, unknown>).isExtractCopy && !(entry as ResourceRecord & Record<string, unknown>).deletedAt && entry.teacherId === teacher.id
      && ids.has(((entry as ResourceRecord & Record<string, unknown>).sourceResourceId as string | undefined) || "")
      && isSubjectScopedResource(state, teacher, entry as unknown as Record<string, unknown>))
      .sort((a, b) => String((b as ResourceRecord & Record<string, unknown>).updatedAt || "").localeCompare(String((a as ResourceRecord & Record<string, unknown>).updatedAt || ""))) : [];
  const project = (item: ResourceRecord) => {
    const kind = "questions" in item ? "examPapers" : "sections" in item && collection !== "documents" ? "lectures" : collection;
    return projectResourceListItem((kind === "answerSheets" ? "examPapers" : kind) as "examPapers" | "lectures" | "coursewares" | "materials" | "documents", item) as ResourceRecord;
  };
  const directoryCounts: Record<string, string[]> = {};
  const directoryRecords = album ? records.filter((record) => albumIds!.has(record.id) && visible(record)) : filtered;
  if (collection !== "documents") for (const item of directoryRecords) for (const id of (item as ResourceRecord & Record<string, unknown>).chapterIds as string[] || []) directoryCounts[id] = [...new Set([...(directoryCounts[id] || []), item.id])];
  const filteredIds = filter.chapterIds?.length || filter.knowledgePointIds?.length
    || filter.thoughtMethodIds?.length || filter.errorReasonIds?.length ? filtered.map((item) => item.id) : undefined;
  return { items: roots.map(project), total, relatedItems: relatedItems.map(project), directoryCounts,
    ...(kind ? { albums: pageAlbums, albumTotals, albumResourceDates } : {}),
    ...(filteredIds ? { filteredIds } : {}) };
}
