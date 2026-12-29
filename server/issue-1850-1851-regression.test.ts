// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { DatabaseStore } from "./database.js";
import { searchResourcePageInMemory, searchResourcePageSql } from "./resource-page.js";
import { isSubjectScopedResource } from "./lib/resource-subject.js";
import type { SqlClient } from "./sql-client.js";
import type { AppState, TeacherRecord } from "./types.js";
import type { Lecture, ResourceFolder, ResourcePage } from "../src/types/index.js";

const teacher = {
  id: "teacher-1", schoolId: "school-1", subject: "数学", currentAffiliationId: "aff-1",
  affiliations: [{ id: "aff-1", schoolId: "school-1", subject: "数学", subjects: ["数学", "语文", "英语"], isCurrent: true }],
} as unknown as TeacherRecord;

function lecture(id: string, index: number, subject = "数学"): Lecture {
  const createdAt = new Date(Date.UTC(2026, 11, 28, 0, 0, index)).toISOString();
  return {
    id, teacherId: teacher.id, schoolId: teacher.schoolId, subject, title: `讲义 ${id}`,
    description: "", chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027",
    classIds: [], studentIds: [], sections: [], status: "draft", createdAt, updatedAt: createdAt,
  } as Lecture;
}

function albumState(): AppState {
  const lectures = Array.from({ length: 25 }, (_, index) => lecture(`outside-${index}`, index));
  const albumLectures = Array.from({ length: 110 }, (_, index) => lecture(`album-${index}`, index + 100));
  return {
    teachers: [structuredClone(teacher)], currentTeacherId: teacher.id,
    lectures: [...lectures, ...albumLectures], examPapers: [], coursewares: [], materials: [], questions: [], baskets: [],
    resourceFolders: [{
      id: "folder-1", teacherId: teacher.id, schoolId: teacher.schoolId, subject: "数学", resourceType: "lecture",
      name: "110 份讲义专辑", resourceIds: albumLectures.map((item) => item.id), pinned: false,
      sortOrder: 0, createdAt: "2026-12-28T00:00:00.000Z", updatedAt: "2026-12-28T00:00:00.000Z",
    }],
  } as unknown as AppState;
}

describe("issue 1850 专辑与文档混合分页", () => {
  it("内存分页把专辑作为一项，并完整计算及独立分页专辑内文档", () => {
    const state = albumState();
    const first = searchResourcePageInMemory(state, "lectures", {}, 1, 20, "updated", teacher) as ResourcePage<Lecture>;
    expect(first.total).toBe(26);
    expect(first.albums?.map((item) => item.id)).toEqual(["folder-1"]);
    expect(first.albumTotals?.["folder-1"]).toBe(110);
    expect(first.items).toHaveLength(19);
    expect(first.items.every((item) => item.id.startsWith("outside-"))).toBe(true);

    const second = searchResourcePageInMemory(state, "lectures", {}, 2, 20, "updated", teacher);
    expect(second.albums).toEqual([]);
    expect(second.items).toHaveLength(6);

    const albumFirst = searchResourcePageInMemory(state, "lectures", { albumId: "folder-1" }, 1, 20, "updated", teacher);
    expect(albumFirst.total).toBe(110);
    expect(albumFirst.items).toHaveLength(20);
    expect(albumFirst.albums).toBeUndefined();
    const albumLast = searchResourcePageInMemory(state, "lectures", { albumId: "folder-1" }, 6, 20, "updated", teacher);
    expect(albumLast.items).toHaveLength(10);
  });

  it("上传原稿和拆解稿按有效拆解结果映射，内存与 SQL 一致", async () => {
    const uploaded: Lecture = { ...lecture("uploaded", 1), originalFileUrl: "/original.docx" };
    const pending: Lecture = { ...lecture("pending", 0), originalFileUrl: "/pending.docx" };
    const extracted: Lecture = { ...lecture("extracted", 2), originalFileUrl: "/done.docx", extractStatus: "done" };
    const authored: Lecture = lecture("authored", 3);
    const copy: Lecture = { ...lecture("copy", 4), isExtractCopy: true, sourceResourceId: uploaded.id, originalFileUrl: undefined };
    const recycled: Lecture = { ...lecture("recycled-copy", 5), isExtractCopy: true, sourceResourceId: pending.id, originalFileUrl: undefined, deletedAt: "2026-12-28T00:00:00Z" };
    const state: AppState = { ...albumState(), lectures: [uploaded, pending, extracted, authored, copy, recycled] };
    const filteredState: AppState = { ...state, resourceFolders: [] };
    const matches = (category: "uploaded" | "extracted") => searchResourcePageInMemory(
      filteredState, "lectures", { documentCategory: category }, 1, 20, "updated", teacher,
    ).items.map((item) => item.id).sort();
    expect(matches("uploaded")).toEqual(["pending"]);
    expect(matches("extracted")).toEqual(["extracted", "uploaded"]);
    expect(searchResourcePageInMemory(state, "lectures", { albumId: "folder-1", documentCategory: "extracted" }, 1, 20, "updated", teacher).items).toHaveLength(0);
    (state.resourceFolders[0] as { resourceIds: string[] }).resourceIds = [uploaded.id, extracted.id, authored.id, copy.id];
    expect(searchResourcePageInMemory(state, "lectures", { albumId: "folder-1", documentCategory: "uploaded" }, 1, 20, "updated", teacher).total).toBe(0);
    expect(searchResourcePageInMemory(state, "lectures", { albumId: "folder-1", documentCategory: "extracted" }, 1, 20, "updated", teacher).items.map((item) => item.id).sort()).toEqual(["extracted", "uploaded"]);
    expect(searchResourcePageInMemory(state, "lectures", { albumId: "folder-1" }, 1, 20, "updated", teacher).total).toBe(4);

    const sql = new PGlite();
    try {
      await sql.exec("CREATE TABLE app_records (collection text, id text, school_id text, owner_id text, data_json jsonb, created_at timestamptz, updated_at timestamptz)");
      for (const record of [uploaded, pending, extracted, authored, copy, recycled]) await sql.query("INSERT INTO app_records VALUES ('lectures', $1, 'school-1', $2, $3::jsonb, now(), now())", [record.id, teacher.id, JSON.stringify(record)]);
      const client: SqlClient = { kind: "pglite", query: <T,>(text: string, params?: unknown[]) => sql.query<T>(text, params).then((result) => ({ rows: result.rows, rowCount: result.affectedRows ?? result.rows.length })), transaction: (task) => task(sql as never), close: () => sql.close() };
      for (const category of ["uploaded", "extracted"] as const) {
        const result = await searchResourcePageSql(client, filteredState, "lectures", { documentCategory: category }, 1, 20, "updated", teacher);
        expect(matches(category), "内存").toEqual(category === "uploaded" ? ["pending"] : ["extracted", "uploaded"]);
        expect(result.items.map((item) => item.id).sort(), "SQL").toEqual(category === "uploaded" ? ["pending"] : ["extracted", "uploaded"]);
      }
      const inner = await searchResourcePageSql(client, state, "lectures", { albumId: "folder-1" }, 1, 20, "updated", teacher);
      expect(inner.total).toBe(4);
      expect(inner.items.map((item) => item.id)).toContain("copy");
      expect(inner.relatedItems?.map((item) => item.id)).toContain("copy");
    } finally { await sql.close(); }
  }, 30_000);

  it("SQL 分页使用相同的混合计数，不把当前页成员数误作专辑总数", async () => {
    const state = albumState();
    const pglite = new PGlite();
    const sql: SqlClient = {
      kind: "pglite",
      query: <T,>(text: string, params?: unknown[]) => pglite.query<T>(text, params)
        .then((result) => ({ rows: result.rows, rowCount: result.affectedRows ?? result.rows.length })),
      transaction: (task) => task(pglite as never),
      close: () => pglite.close(),
    };
    try {
      await pglite.exec("CREATE TABLE app_records (collection text, id text, school_id text, owner_id text, data_json jsonb, created_at timestamptz, updated_at timestamptz)");
      for (const record of state.lectures as Lecture[]) {
        await sql.query("INSERT INTO app_records VALUES ('lectures', $1, 'school-1', $2, $3::jsonb, $4, $4)", [record.id, teacher.id, JSON.stringify(record), record.createdAt]);
      }
      const folder = (state.resourceFolders as unknown as ResourceFolder[])[0];
      await sql.query("INSERT INTO app_records VALUES ('resourceFolders', $1, 'school-1', $2, $3::jsonb, now(), now())", [folder.id, teacher.id, JSON.stringify(folder)]);
      const first = await searchResourcePageSql(sql, state, "lectures", {}, 1, 20, "updated", teacher) as ResourcePage<Lecture>;
      expect(first.total).toBe(26);
      expect(first.albumTotals?.["folder-1"]).toBe(110);
      expect(first.albums?.map((item) => item.id)).toEqual(["folder-1"]);
      expect(first.items).toHaveLength(19);
      const second = await searchResourcePageSql(sql, state, "lectures", {}, 2, 20, "updated", teacher);
      expect(second.total).toBe(26);
      expect(second.items).toHaveLength(6);
      const album = await searchResourcePageSql(sql, state, "lectures", { albumId: "folder-1" }, 6, 20, "updated", teacher);
      expect(album.total).toBe(110);
      expect(album.items).toHaveLength(10);
    } finally {
      await pglite.close();
    }
  }, 30_000);
});

describe("issue 1851 新题严格学科隔离", () => {
  it("新记录即使残留待确认标记也不能跨学科，历史待确认记录保持任教学科可见", async () => {
    const current = lecture("new-math", 1);
    const flagged = { ...current, subjectReviewRequired: true } as unknown as Record<string, unknown>;
    expect(isSubjectScopedResource(albumState(), teacher, flagged)).toBe(true);
    expect(isSubjectScopedResource(albumState(), {
      ...teacher, subject: "语文", affiliations: [{ ...teacher.affiliations[0], subject: "语文" }],
    }, flagged)).toBe(false);

    const legacy = { ...current, id: "legacy", createdAt: "2026-01-01T00:00:00.000Z", subjectReviewRequired: true };
    expect(isSubjectScopedResource(albumState(), {
      ...teacher, subject: "语文", affiliations: [{ ...teacher.affiliations[0], subject: "语文" }],
    }, legacy)).toBe(true);

    const sql = new PGlite();
    try {
      await sql.exec("CREATE TABLE app_records (collection text, id text, school_id text, owner_id text, data_json jsonb, created_at timestamptz)");
      for (const record of [flagged, legacy]) {
        await sql.query("INSERT INTO app_records VALUES ('questions', $1, 'school-1', $2, $3::jsonb, now())", [record.id, teacher.id, JSON.stringify(record)]);
      }
      const store = Object.assign(Object.create(DatabaseStore.prototype), {
        sql, stateCache: { teachers: [teacher] } as AppState, questionPageCursors: new Map(),
      }) as DatabaseStore;
      for (const subject of ["语文", "英语"]) {
        const page = await store.searchQuestionPage({ teacherId: teacher.id, subject }, 1, 20, "newest", teacher.id);
        expect(page.items.map((item) => item.id)).toEqual(["legacy"]);
      }
      const math = await store.searchQuestionPage({ teacherId: teacher.id, subject: "数学" }, 1, 20, "newest", teacher.id);
      expect(math.items.map((item) => item.id).sort()).toEqual(["legacy", "new-math"]);
    } finally {
      await sql.close();
    }
  });
});
