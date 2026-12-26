import type {
  Chapter,
  DirectoryCatalog,
  DirectoryCatalogNode,
  DirectoryCatalogSummary,
  DirectoryDonation,
  DirectoryDonationAcceptMode,
  DirectoryDonationUpsertResult,
  DirectoryNodeAssociation,
  KnowledgePoint,
  NodePrerequisite,
  PrerequisiteNodeType,
  ThoughtMethod,
  ErrorReason,
  Question,
  TreeNode,
  TreeNodeType,
} from "../../src/types/index.js";
import { db } from "../runtime-db.js";
import { delay, genId } from "../domain-shared.js";
import type { AppState, TeacherRecord } from "../types.js";
import { resourceSubject, selectedSubject, teacherById } from "../lib/resource-subject.js";
import { annotateTreeWithQuestionCounts } from "./tree-counts.js";

// 收集某节点及其所有子孙 ID
function collectSubtree<T extends { id: string; parentId: string | null }>(
  list: T[],
  rootId: string,
): Set<string> {
  const result = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of list) {
      if (item.parentId && result.has(item.parentId) && !result.has(item.id)) {
        result.add(item.id);
        changed = true;
      }
    }
  }
  return result;
}

type MovableDirectoryRecord = {
  id: string;
  schoolId: string;
  teacherId?: string;
  subject?: string;
  parentId: string | null;
  name: string;
  order: number;
  level: number;
};

function moveDirectoryRecord<T extends MovableDirectoryRecord>(
  list: T[],
  id: string,
  newParentId: string | null,
): T[] {
  const source = list.find((item) => item.id === id);
  if (!source) throw new Error("节点不存在");
  if (source.parentId === newParentId) return list;

  const subtree = collectSubtree(list, id);
  if (newParentId && subtree.has(newParentId)) {
    throw new Error("不能将节点移动到自身或其子节点下");
  }

  const parent = newParentId
    ? list.find((item) => item.id === newParentId)
    : undefined;
  if (newParentId && !parent) throw new Error("目标父节点不存在");
  if (parent && parent.schoolId !== source.schoolId) {
    throw new Error("不能跨学校移动目录节点");
  }

  const duplicateSibling = list.some(
    (item) =>
      item.id !== id &&
      item.schoolId === source.schoolId &&
      item.parentId === newParentId &&
      item.name === source.name,
  );
  if (duplicateSibling) throw new Error("目标父节点下已存在同名节点");

  const newLevel = parent ? parent.level + 1 : 0;
  const levelDelta = newLevel - source.level;
  const targetSiblings = list.filter(
    (item) =>
      item.id !== id &&
      item.schoolId === source.schoolId &&
      item.parentId === newParentId,
  );
  const newOrder =
    targetSiblings.reduce((max, item) => Math.max(max, item.order), 0) + 1;

  return list.map((item) => {
    if (item.id === id) {
      return {
        ...item,
        parentId: newParentId,
        level: newLevel,
        order: newOrder,
      };
    }
    if (subtree.has(item.id))
      return { ...item, level: item.level + levelDelta };
    return item;
  });
}

type DirectoryRecord = Chapter | KnowledgePoint | ThoughtMethod | ErrorReason;

type DirectoryTeacher = {
  id: string;
  schoolId?: string | null;
  subject?: string;
  subjects?: string[];
  nickname?: string;
  name?: string;
  affiliations?: Array<Record<string, unknown>>;
  currentAffiliationId?: string | null;
};

function directoryCollection(
  type: TreeNodeType,
): "chapters" | "knowledgePoints" | "thoughtMethods" | "errorReasons" {
  return type === "chapter" ? "chapters" : type === "knowledge" ? "knowledgePoints" : type === "method" ? "thoughtMethods" : "errorReasons";
}

function directoryLabel(type: TreeNodeType): string {
  return type === "chapter" ? "章节课目录" : type === "knowledge" ? "知识点目录" : type === "method" ? "思想方法目录" : "错因字典";
}

function defaultDirectoryRootName(type: TreeNodeType): string {
  return type === "chapter" ? "全部章节" : type === "knowledge" ? "全部知识点" : type === "method" ? "全部思想方法" : "全部错因";
}

function directoryTeacher(teacherId: string): DirectoryTeacher {
  const teacher = teacherById((db.read("teachers") || []) as TeacherRecord[], teacherId);
  if (!teacher) throw new Error("教师不存在");
  return teacher;
}

function currentAffiliation(
  teacher: DirectoryTeacher,
): Record<string, unknown> | undefined {
  return (
    teacher.affiliations?.find(
      (item) => item.id === teacher.currentAffiliationId,
    ) || teacher.affiliations?.find((item) => item.isCurrent === true)
  );
}

function directoryTeacherContext(teacherId: string): {
  teacher: DirectoryTeacher;
  schoolId: string | null;
  subject: string;
  nickname: string;
} {
  const teacher = directoryTeacher(teacherId);
  const affiliation = currentAffiliation(teacher);
  const schoolId =
    (typeof affiliation?.schoolId === "string"
      ? affiliation.schoolId
      : teacher.schoolId
    )?.trim() || null;
  const subject =
    (typeof affiliation?.subject === "string"
      ? affiliation.subject
      : teacher.subject
    )?.trim() || "";
  const nickname =
    teacher.nickname?.trim() || teacher.name?.trim() || "匿名用户";
  return { teacher, schoolId, subject, nickname };
}

// 旧目录尚无学科标签时，以登记的第一任教学科承接，避免切换后误归入新学科。
function legacyDirectorySubject(teacherId: string): string {
  const teacher = directoryTeacher(teacherId);
  const affiliation = currentAffiliation(teacher);
  const subjects = affiliation?.subjects;
  if (Array.isArray(subjects) && typeof subjects[0] === "string") return subjects[0].trim();
  return teacher.subjects?.[0]?.trim() || teacher.subject?.trim() || "";
}

function currentDirectorySubject(teacherId: string): string {
  return directoryTeacherContext(teacherId).subject;
}

function belongsToCurrentSubject(record: { subject?: string }, teacherId: string): boolean {
  return (record.subject ?? legacyDirectorySubject(teacherId)) === currentDirectorySubject(teacherId);
}

function directoryCatalogs(): DirectoryCatalog[] {
  return (db.read("directoryCatalogs") || []) as DirectoryCatalog[];
}

function directoryDonations(): DirectoryDonation[] {
  return (db.read("directoryDonations") || []) as DirectoryDonation[];
}

function directoryNodeAssociations(): DirectoryNodeAssociation[] {
  return (db.read("directoryNodeAssociations") || []) as DirectoryNodeAssociation[];
}

const PERSONAL_DIRECTORY_PREFIX = "personal-directory:";
const DIRECTORY_OWNER_KEYS = [
  "teacherId",
  "ownerId",
  "createdBy",
  "fromTeacherId",
  "publisherId",
] as const;

function personalDirectorySchoolId(teacherId: string): string {
  return `${PERSONAL_DIRECTORY_PREFIX}${teacherId}`;
}

function directoryTeacherSchoolIds(teacher: DirectoryTeacher): Set<string> {
  const result = new Set<string>();
  if (teacher.schoolId?.trim()) result.add(teacher.schoolId.trim());
  for (const affiliation of teacher.affiliations || []) {
    if (
      typeof affiliation.schoolId === "string" &&
      affiliation.schoolId.trim()
    ) {
      result.add(affiliation.schoolId.trim());
    }
  }
  return result;
}

function directoryRecordOwner(record: Record<string, unknown>): string | null {
  for (const key of DIRECTORY_OWNER_KEYS) {
    if (typeof record[key] === "string") return record[key] as string;
  }
  return null;
}

function remapTeacherDirectoryReferences(
  teacherId: string,
  type: TreeNodeType,
  replacements: Map<string, string>,
): void {
  if (replacements.size === 0) return;
  const field = type === "chapter" ? "chapterIds" : type === "knowledge" ? "knowledgePointIds" : type === "method" ? "thoughtMethodIds" : "errorReasonIds";
  for (const collection of DIRECTORY_REFERENCE_COLLECTIONS) {
    const records = db.read(collection);
    if (!Array.isArray(records)) continue;
    db.update(collection, (items: Array<Record<string, unknown>>) =>
      items.map((item) => {
        if (
          directoryRecordOwner(item) !== teacherId ||
          !Array.isArray(item[field])
        )
          return item;
        const ids = (item[field] as unknown[]).filter(
          (id): id is string => typeof id === "string",
        );
        const nextIds = replaceDirectoryIds(ids, replacements);
        return nextIds.length === ids.length &&
          nextIds.every((id, index) => id === ids[index])
          ? item
          : { ...item, [field]: nextIds };
      }),
    );
  }
}

function ensurePersonalDirectoryCatalogs(teacherId: string, type: TreeNodeType): void {
  if (directoryCatalogs().some((item) => item.teacherId === teacherId && item.type === type && belongsToCurrentSubject(item, teacherId))) return;

  const teacher = directoryTeacher(teacherId);
  const schoolIds = directoryTeacherSchoolIds(teacher);
  const affiliation = currentAffiliation(teacher);
  const currentSchoolId = typeof affiliation?.schoolId === "string" ? affiliation.schoolId : teacher.schoolId;
  if (currentDirectorySubject(teacherId) !== legacyDirectorySubject(teacherId)) return;
  const legacy = directoryCatalogs().filter(
    (item) => !item.teacherId && item.type === type && schoolIds.has(item.schoolId),
  );
  if (legacy.length === 0) return;

  const preferred = legacy.find((item) => item.schoolId === currentSchoolId && item.isActive)
    || legacy.find((item) => item.schoolId === currentSchoolId)
    || legacy.find((item) => item.isActive)
    || legacy[0];
  const ordered = [preferred, ...legacy.filter((item) => item.id !== preferred.id)];
  const names = new Set<string>();
  const schoolId = personalDirectorySchoolId(teacherId);
  const migrated = ordered.map((item) => {
    const baseName = item.name;
    let name = baseName;
    let suffix = 2;
    while (names.has(name)) {
      name = `${baseName} ${suffix}`;
      suffix += 1;
    }
    names.add(name);
    return {
      ...item,
      id: genId("dircat"),
      schoolId,
      teacherId,
      subject: currentDirectorySubject(teacherId),
      name,
      nodes: cloneDirectoryNodes(type, item.nodes),
      isActive: false,
    } satisfies DirectoryCatalog;
  });
  db.update("directoryCatalogs", (items: DirectoryCatalog[]) => [...(items || []), ...migrated]);
}

function ensurePersonalDirectory(teacherId: string, type: TreeNodeType): void {
  const teacher = directoryTeacher(teacherId);
  const collection = directoryCollection(type);
  const records = (db.read(collection) || []) as DirectoryRecord[];
  const personalRecords = records.some((item) => item.teacherId === teacherId && belongsToCurrentSubject(item, teacherId));
  const personalCatalogs = directoryCatalogs().filter(
    (item) => item.teacherId === teacherId && item.type === type && belongsToCurrentSubject(item, teacherId),
  );
  if (personalRecords || personalCatalogs.length > 0) {
    // 部分旧版本迁移了目录快照却未生成活动节点，导致知识树看起来被清空。
    // 只对已有快照恢复；正常删除会同步快照，不会复活已删除节点。
    if (!personalRecords) {
      const catalog = personalCatalogs.find((item) => item.isActive) || personalCatalogs[0];
      if (catalog?.nodes.length) materializeDirectoryNodes(teacherId, type, catalog.nodes);
    }
    ensurePersonalDirectoryCatalogs(teacherId, type);
    return;
  }

  if (currentDirectorySubject(teacherId) !== legacyDirectorySubject(teacherId)) return;
  const schoolIds = directoryTeacherSchoolIds(teacher);
  const legacy = records
    .filter((item) => !item.teacherId && schoolIds.has(item.schoolId))
    .sort(
      (left, right) => left.level - right.level || left.order - right.order,
    );
  if (legacy.length === 0) {
    ensurePersonalDirectoryCatalogs(teacherId, type);
    const personalCatalogs = directoryCatalogs().filter(
      (item) => item.teacherId === teacherId && item.type === type && belongsToCurrentSubject(item, teacherId),
    );
    const catalog = personalCatalogs.find((item) => item.isActive) || personalCatalogs[0];
    if (catalog?.nodes.length) materializeDirectoryNodes(teacherId, type, catalog.nodes);
    return;
  }

  const storageSchoolId = personalDirectorySchoolId(teacherId);
  const personal: DirectoryRecord[] = [];
  const scopedIdMap = new Map<string, string>();
  const replacements = new Map<string, string>();

  for (const item of legacy) {
    const parentId = item.parentId
      ? scopedIdMap.get(`${item.schoolId}\u0000${item.parentId}`) || null
      : null;
    let target = personal.find(
      (candidate) =>
        candidate.parentId === parentId && candidate.name === item.name,
    );
    if (!target) {
      target =
        type === "chapter"
          ? ({
              ...item,
              id: genId("ch"),
              schoolId: storageSchoolId,
              teacherId,
              subject: currentDirectorySubject(teacherId),
              parentId,
              order:
                personal.filter((candidate) => candidate.parentId === parentId)
                  .length + 1,
            } satisfies Chapter)
          : ({
              ...item,
              id: genId(type === "knowledge" ? "kp" : "tm"),
              schoolId: storageSchoolId,
              teacherId,
              subject: currentDirectorySubject(teacherId),
              parentId,
              order:
                personal.filter((candidate) => candidate.parentId === parentId)
                  .length + 1,
            } satisfies KnowledgePoint);
      personal.push(target);
    } else if (
      type !== "chapter" &&
      !(target as KnowledgePoint).description &&
      (item as KnowledgePoint).description
    ) {
      (target as KnowledgePoint).description = (
        item as KnowledgePoint
      ).description;
    }
    scopedIdMap.set(`${item.schoolId}\u0000${item.id}`, target.id);
    replacements.set(item.id, target.id);
  }

  db.write(collection, [...records, ...personal]);
  remapTeacherDirectoryReferences(teacherId, type, replacements);
  ensurePersonalDirectoryCatalogs(teacherId, type);
}

function directoryRecords(
  scopeId: string,
  type: TreeNodeType,
  initialize = true,
): DirectoryRecord[] {
  const collection = directoryCollection(type);
  const teacher = teacherById((db.read("teachers") || []) as TeacherRecord[], scopeId);
  if (teacher) {
    if (initialize) ensurePersonalDirectory(scopeId, type);
    const subject = currentDirectorySubject(scopeId);
    const legacy = legacyDirectorySubject(scopeId);
    return ((db.read(collection) || []) as DirectoryRecord[]).filter(
      (item) => item.teacherId === scopeId && (item.subject ?? legacy) === subject,
    );
  }
  return ((db.read(collection) || []) as DirectoryRecord[]).filter(
    (item) => !item.teacherId && item.schoolId === scopeId,
  );
}

function snapshotNodesFromRecords(records: DirectoryRecord[], type: TreeNodeType): DirectoryCatalogNode[] {
  return records
    .sort((left, right) => left.level - right.level || left.order - right.order)
    .map((item) => ({
      id: item.id,
      parentId: item.parentId,
      name: item.name,
      order: item.order,
      level: item.level,
      ...((type === "chapter" || type === "knowledge") && item.prerequisites?.length ? { prerequisites: structuredClone(item.prerequisites) } : {}),
      ...(type !== "chapter" && (item as KnowledgePoint).description
        ? { description: (item as KnowledgePoint).description }
        : {}),
    }));
}

function snapshotDirectoryNodes(scopeId: string, type: TreeNodeType): DirectoryCatalogNode[] {
  return snapshotNodesFromRecords(directoryRecords(scopeId, type), type);
}

function syncDeletedDirectorySnapshot(teacherId: string, type: TreeNodeType): void {
  const records = ((db.read(directoryCollection(type)) || []) as DirectoryRecord[])
    .filter((item) => item.teacherId === teacherId && belongsToCurrentSubject(item, teacherId));
  const nodes = snapshotNodesFromRecords(records, type);
  db.update("directoryCatalogs", (items: DirectoryCatalog[] = []) => items.map((item) =>
    item.teacherId === teacherId && item.type === type && item.isActive && belongsToCurrentSubject(item, teacherId)
      ? { ...item, nodes, updatedAt: new Date().toISOString() }
      : item,
  ));
}

function materializeDirectoryNodes(
  teacherId: string,
  type: TreeNodeType,
  nodes: DirectoryCatalogNode[],
): void {
  const collection = directoryCollection(type);
  const current = ((db.read(collection) || []) as DirectoryRecord[]).filter(
    (item) => item.teacherId !== teacherId || !belongsToCurrentSubject(item, teacherId),
  );
  const schoolId = personalDirectorySchoolId(teacherId);
  const materialized: DirectoryRecord[] = nodes.map((node) =>
    type === "chapter"
      ? ({
          id: node.id,
          schoolId,
          teacherId,
          subject: currentDirectorySubject(teacherId),
          parentId: node.parentId,
          name: node.name,
          order: node.order,
          level: node.level,
          questionCount: 0,
          prerequisites: node.prerequisites,
        } satisfies Chapter)
      : ({
          id: node.id,
          schoolId,
          teacherId,
          subject: currentDirectorySubject(teacherId),
          parentId: node.parentId,
          name: node.name,
          description: node.description,
          order: node.order,
          level: node.level,
          questionCount: 0,
          prerequisites: node.prerequisites,
        } satisfies KnowledgePoint),
  );
  db.write(collection, [...current, ...materialized]);
}

function toCatalogSummary(catalog: DirectoryCatalog): DirectoryCatalogSummary {
  return {
    id: catalog.id,
    schoolId: catalog.schoolId,
    teacherId: catalog.teacherId,
    subject: catalog.subject,
    type: catalog.type,
    name: catalog.name,
    rootName: catalog.rootName?.trim() || defaultDirectoryRootName(catalog.type),
    nodeCount: catalog.nodes.length,
    isActive: catalog.isActive,
    createdAt: catalog.createdAt,
    updatedAt: catalog.updatedAt,
  };
}

function ensureDefaultDirectoryCatalog(
  teacherId: string,
  type: TreeNodeType,
): DirectoryCatalog {
  ensurePersonalDirectory(teacherId, type);
  const scoped = directoryCatalogs().filter(
    (item) => item.teacherId === teacherId && item.type === type && belongsToCurrentSubject(item, teacherId),
  );
  const active = scoped.find((item) => item.isActive);
  if (active) return active;

  if (scoped.length > 0) {
    const first = scoped[0];
    db.update("directoryCatalogs", (items: DirectoryCatalog[]) =>
      items.map((item) =>
        item.teacherId === teacherId && item.type === type && belongsToCurrentSubject(item, teacherId)
          ? { ...item, isActive: item.id === first.id }
          : item,
      ),
    );
    return { ...first, isActive: true };
  }

  const now = new Date().toISOString();
  const created: DirectoryCatalog = {
    id: genId("dircat"),
    schoolId: personalDirectorySchoolId(teacherId),
    teacherId,
    subject: currentDirectorySubject(teacherId),
    type,
    name: `默认${directoryLabel(type)}`,
    nodes: snapshotDirectoryNodes(teacherId, type),
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
  db.update("directoryCatalogs", (items: DirectoryCatalog[]) => [
    ...(items || []),
    created,
  ]);
  return created;
}

// Run on startup and when a teacher's directory scope changes, never in a tree read.
export function initializeTeacherDirectories(teacherId: string): void {
  for (const type of ["chapter", "knowledge", "method", "error"] as const) {
    ensureDefaultDirectoryCatalog(teacherId, type);
  }
}

function activeDirectoryCatalog(teacherId: string, type: TreeNodeType): DirectoryCatalog | undefined {
  const scoped = directoryCatalogs().filter(
    (item) => item.teacherId === teacherId && item.type === type && belongsToCurrentSubject(item, teacherId),
  );
  return scoped.find((item) => item.isActive) || scoped[0];
}

const directoryNameIndexes = new WeakMap<DirectoryRecord[], {
  teachers: TeacherRecord[];
  scopes: Map<string, Map<string, string>>;
}>();

function directoryNameIndex(teacherId: string, type: TreeNodeType): Map<string, string> {
  const source = db.read(directoryCollection(type)) as DirectoryRecord[] | undefined;
  const teachers = db.read("teachers") as TeacherRecord[];
  const immutable = source && teachers && Object.isFrozen(source) && Object.isFrozen(teachers);
  let entry = immutable ? directoryNameIndexes.get(source) : undefined;
  if (entry?.teachers !== teachers) entry = undefined;
  const cached = entry?.scopes.get(teacherId);
  if (cached) return cached;
  const names = new Map(directoryRecords(teacherId, type, false).map((record) => [record.id, record.name]));
  if (immutable) {
    if (!entry) directoryNameIndexes.set(source, entry = { teachers, scopes: new Map() });
    if (entry.scopes.size >= 64) entry.scopes.delete(entry.scopes.keys().next().value!);
    entry.scopes.set(teacherId, names);
  }
  return names;
}

/** Resolve labels needed by the current question page without fetching entire trees. */
export function questionDirectoryNames(teacherId: string, questions: readonly Question[]): import("../../src/types/index.js").QuestionPageDirectoryNames {
  const names = (type: TreeNodeType, ids: Iterable<string>) => {
    const wanted = new Set(ids);
    if (!wanted.size) return {};
    const index = directoryNameIndex(teacherId, type);
    return Object.fromEntries([...wanted].filter((id) => index.has(id)).map((id) => [id, index.get(id)!]));
  };
  return {
    chapter: names("chapter", questions.flatMap((question) => question.chapterIds || [])),
    knowledge: names("knowledge", questions.flatMap((question) => question.knowledgePointIds || [])),
    method: names("method", questions.flatMap((question) => question.thoughtMethodIds || [])),
  };
}

function syncActiveDirectoryCatalog(
  teacherId: string,
  type: TreeNodeType,
): DirectoryCatalog {
  const active = ensureDefaultDirectoryCatalog(teacherId, type);
  const now = new Date().toISOString();
  const nodes = snapshotDirectoryNodes(teacherId, type);
  const updated = { ...active, nodes, updatedAt: now };
  db.update("directoryCatalogs", (items: DirectoryCatalog[]) =>
    items.map((item) => (item.id === active.id ? updated : item)),
  );
  return updated;
}

function uniqueCatalogName(
  teacherId: string,
  type: TreeNodeType,
  baseName: string,
): string {
  const names = new Set(
    directoryCatalogs()
      .filter((item) => item.teacherId === teacherId && item.type === type && belongsToCurrentSubject(item, teacherId))
      .map((item) => item.name),
  );
  if (!names.has(baseName)) return baseName;
  let suffix = 2;
  while (names.has(`${baseName} ${suffix}`)) suffix += 1;
  return `${baseName} ${suffix}`;
}

function cloneDirectoryNodes(
  type: TreeNodeType,
  nodes: DirectoryCatalogNode[],
): DirectoryCatalogNode[] {
  const idMap = new Map<string, string>();
  for (const node of nodes)
    idMap.set(node.id, genId(type === "chapter" ? "ch" : type === "knowledge" ? "kp" : type === "method" ? "tm" : "er"));
  return nodes.map((node) => ({
    ...structuredClone(node),
    id: idMap.get(node.id)!,
    parentId: node.parentId ? idMap.get(node.parentId) || null : null,
    prerequisites: (type === "method" || type === "error") ? undefined : node.prerequisites
      ?.filter((ref) => ref.type === type && idMap.has(ref.id))
      .map((ref) => ({ type: ref.type, id: idMap.get(ref.id)! })),
  }));
}

function mergeDirectorySnapshots(
  type: TreeNodeType,
  current: DirectoryCatalogNode[],
  incoming: DirectoryCatalogNode[],
): DirectoryCatalogNode[] {
  const merged = structuredClone(current);
  const incomingToMerged = new Map<string, string>();
  const ordered = [...incoming].sort(
    (left, right) => left.level - right.level || left.order - right.order,
  );

  for (const node of ordered) {
    const parentId = node.parentId
      ? incomingToMerged.get(node.parentId) || null
      : null;
    const existing = merged.find(
      (candidate) =>
        candidate.parentId === parentId && candidate.name === node.name,
    );
    if (existing) {
      if (!existing.description && node.description)
        existing.description = node.description;
      incomingToMerged.set(node.id, existing.id);
      continue;
    }

    const order =
      merged
        .filter((candidate) => candidate.parentId === parentId)
        .reduce((maximum, candidate) => Math.max(maximum, candidate.order), 0) +
      1;
    const created: DirectoryCatalogNode = {
      id: genId(type === "chapter" ? "ch" : type === "knowledge" ? "kp" : type === "method" ? "tm" : "er"),
      parentId,
      name: node.name,
      order,
      level: parentId
        ? (merged.find((candidate) => candidate.id === parentId)?.level ?? -1) +
          1
        : 0,
      ...(node.description ? { description: node.description } : {}),
    };
    merged.push(created);
    incomingToMerged.set(node.id, created.id);
  }

  for (const node of incoming) {
    const targetId = incomingToMerged.get(node.id);
    const target = merged.find((item) => item.id === targetId);
    if (!target || type === "method" || type === "error") continue;
    const references = (node.prerequisites || [])
      .filter((ref) => ref.type === type && incomingToMerged.has(ref.id))
      .map((ref) => ({ type: ref.type, id: incomingToMerged.get(ref.id)! }))
      .filter((ref) => ref.id !== targetId);
    target.prerequisites = [...new Map(
      [...(target.prerequisites || []), ...references].map((ref) => [ref.type + ":" + ref.id, ref]),
    ).values()];
  }
  return merged;
}

const DIRECTORY_REFERENCE_COLLECTIONS = [
  "questions",
  "examPapers",
  "coursewares",
  "materials",
  "lectures",
  "lessonCoursewares",
  "schoolBackups",
] as const;

function replaceDirectoryIdsMany(
  ids: string[],
  replacements: Map<string, string[]>,
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    for (const replacement of replacements.get(id) ?? [id]) {
      if (!seen.has(replacement)) {
        result.push(replacement);
        seen.add(replacement);
      }
    }
  }
  return result;
}

function remapTeacherDirectoryReferencesMany(
  teacherId: string,
  type: TreeNodeType,
  replacements: Map<string, string[]>,
): void {
  if (replacements.size === 0) return;
  const field = type === "chapter" ? "chapterIds" : type === "knowledge" ? "knowledgePointIds" : type === "method" ? "thoughtMethodIds" : "errorReasonIds";
  for (const collection of DIRECTORY_REFERENCE_COLLECTIONS) {
    const records = db.read(collection);
    if (!Array.isArray(records)) continue;
    db.update(collection, (items: Array<Record<string, unknown>>) =>
      items.map((item) => {
        if (
          directoryRecordOwner(item) !== teacherId ||
          !Array.isArray(item[field])
        ) return item;
        const ids = (item[field] as unknown[]).filter(
          (id): id is string => typeof id === "string",
        );
        const nextIds = replaceDirectoryIdsMany(ids, replacements);
        return nextIds.length === ids.length &&
          nextIds.every((id, index) => id === ids[index])
          ? item
          : { ...item, [field]: nextIds };
      }),
    );
  }
}

function associationReplacementsForActivation(
  teacherId: string,
  type: TreeNodeType,
  sourceCatalogId: string,
  targetCatalogId: string,
): Map<string, string[]> {
  const replacements = new Map<string, string[]>();
  for (const association of directoryNodeAssociations()) {
    if (association.teacherId !== teacherId || association.type !== type) continue;
    let sourceNodeId: string | null = null;
    let targetNodeId: string | null = null;
    if (
      association.sourceCatalogId === sourceCatalogId &&
      association.targetCatalogId === targetCatalogId
    ) {
      sourceNodeId = association.sourceNodeId;
      targetNodeId = association.targetNodeId;
    } else if (
      association.targetCatalogId === sourceCatalogId &&
      association.sourceCatalogId === targetCatalogId
    ) {
      sourceNodeId = association.targetNodeId;
      targetNodeId = association.sourceNodeId;
    }
    if (!sourceNodeId || !targetNodeId) continue;
    const targets = replacements.get(sourceNodeId) ?? [];
    if (!targets.includes(targetNodeId)) targets.push(targetNodeId);
    replacements.set(sourceNodeId, targets);
  }
  return replacements;
}

function removeDirectoryNodeAssociations(
  teacherId: string,
  type: TreeNodeType,
  nodeIds: Set<string>,
): void {
  db.update(
    "directoryNodeAssociations",
    (items: DirectoryNodeAssociation[]) =>
      (items || []).filter(
        (item) =>
          item.teacherId !== teacherId ||
          item.type !== type ||
          (
            !nodeIds.has(item.sourceNodeId) &&
            !nodeIds.has(item.targetNodeId)
          ),
      ),
  );
}

function remapDirectoryNodeAssociations(
  teacherId: string,
  type: TreeNodeType,
  replacements: Map<string, string>,
): void {
  if (replacements.size === 0) return;
  db.update(
    "directoryNodeAssociations",
    (items: DirectoryNodeAssociation[]) => {
      const result: DirectoryNodeAssociation[] = [];
      const seen = new Set<string>();
      for (const item of items || []) {
        const next = item.teacherId === teacherId && item.type === type
          ? {
              ...item,
              sourceNodeId: replacements.get(item.sourceNodeId) ?? item.sourceNodeId,
              targetNodeId: replacements.get(item.targetNodeId) ?? item.targetNodeId,
            }
          : item;
        const left = `${next.sourceCatalogId}:\u0000${next.sourceNodeId}`;
        const right = `${next.targetCatalogId}:\u0000${next.targetNodeId}`;
        const pair = left < right ? `${left}|\u0000${right}` : `${right}|\u0000${left}`;
        const key = `${next.teacherId}\u0000${next.type}\u0000${pair}`;
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(next);
      }
      return result;
    },
  );
}

function replaceDirectoryIds(
  ids: string[],
  replacements: Map<string, string>,
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const replacement = replacements.get(id) ?? id;
    if (replacement && !seen.has(replacement)) {
      result.push(replacement);
      seen.add(replacement);
    }
  }
  return result;
}

function mergeDirectoryRecords<T extends DirectoryRecord>(
  input: T[],
  sourceId: string,
  targetId: string,
): { records: T[]; replacements: Map<string, string> } {
  if (sourceId === targetId) throw new Error("不能将节点合并到自身");

  const records = input.map((item) => ({ ...item }));
  const originalIndex = new Map(records.map((item, index) => [item.id, index]));
  const byId = new Map(records.map((item) => [item.id, item]));
  const source = byId.get(sourceId);
  const target = byId.get(targetId);
  if (!source || !target) throw new Error("待合并节点不存在");
  if (source.schoolId !== target.schoolId)
    throw new Error("不能合并不同学校的节点");
  if (source.parentId !== target.parentId)
    throw new Error("只能合并同一父节点下的子节点");

  const replacements = new Map<string, string>();

  const childrenOf = (parentId: string) =>
    records
      .filter(
        (item) => item.parentId === parentId && !replacements.has(item.id),
      )
      .sort(
        (left, right) =>
          left.order - right.order ||
          (originalIndex.get(left.id) ?? 0) -
            (originalIndex.get(right.id) ?? 0),
      );

  const mergePair = (currentSourceId: string, currentTargetId: string) => {
    const currentSource = byId.get(currentSourceId);
    const currentTarget = byId.get(currentTargetId);
    if (!currentSource || !currentTarget) throw new Error("待合并节点不存在");

    const targetChildren = childrenOf(currentTargetId);
    let nextOrder = targetChildren.reduce(
      (maximum, child) => Math.max(maximum, child.order),
      0,
    );

    for (const sourceChild of childrenOf(currentSourceId)) {
      const sameNameTarget = targetChildren.find(
        (candidate) =>
          candidate.name === sourceChild.name &&
          !replacements.has(candidate.id),
      );
      if (sameNameTarget) {
        mergePair(sourceChild.id, sameNameTarget.id);
      } else {
        sourceChild.parentId = currentTargetId;
        sourceChild.order = ++nextOrder;
        targetChildren.push(sourceChild);
      }
    }

    const sourceDescription = (currentSource as KnowledgePoint).description;
    const targetDescription = (currentTarget as KnowledgePoint).description;
    if (!targetDescription && sourceDescription) {
      (currentTarget as KnowledgePoint).description = sourceDescription;
    }
    if (currentSource.prerequisites?.length) {
      const existing = new Set((currentTarget.prerequisites || []).map((ref) => ref.type + ":" + ref.id));
      currentTarget.prerequisites = [...(currentTarget.prerequisites || [])];
      for (const ref of currentSource.prerequisites) {
        const key = ref.type + ":" + ref.id;
        if (!existing.has(key)) {
          currentTarget.prerequisites.push(ref);
          existing.add(key);
        }
      }
    }
    replacements.set(currentSourceId, currentTargetId);
  };

  mergePair(sourceId, targetId);

  const merged = records.filter((item) => !replacements.has(item.id));
  const siblingGroups = new Map<string, T[]>();
  for (const item of merged) {
    const key = `${item.schoolId}\u0000${item.parentId ?? ""}`;
    const group = siblingGroups.get(key) ?? [];
    group.push(item);
    siblingGroups.set(key, group);
  }
  for (const siblings of siblingGroups.values()) {
    siblings
      .sort(
        (left, right) =>
          left.order - right.order ||
          (originalIndex.get(left.id) ?? 0) -
            (originalIndex.get(right.id) ?? 0),
      )
      .forEach((item, index) => {
        item.order = index + 1;
      });
  }

  return { records: merged, replacements };
}

function updateDirectoryReferences(
  type: TreeNodeType,
  replacements: Map<string, string>,
): void {
  const field = type === "chapter" ? "chapterIds" : type === "knowledge" ? "knowledgePointIds" : type === "method" ? "thoughtMethodIds" : "errorReasonIds";
  for (const collection of DIRECTORY_REFERENCE_COLLECTIONS) {
    const records = db.read(collection);
    if (!Array.isArray(records)) continue;
    db.update(collection, (items: Array<Record<string, unknown>>) =>
      items.map((item) => {
        const ids = item[field];
        if (!Array.isArray(ids)) return item;
        const nextIds = replaceDirectoryIds(
          ids.filter((id): id is string => typeof id === "string"),
          replacements,
        );
        return nextIds.length === ids.length &&
          nextIds.every((id, index) => id === ids[index])
          ? item
          : { ...item, [field]: nextIds };
      }),
    );
  }

  if (type === "chapter") {
    db.update("knowledgePoints", (points: KnowledgePoint[]) =>
      points.map((point) => {
        if (!point.chapterId || !replacements.has(point.chapterId))
          return point;
        return { ...point, chapterId: replacements.get(point.chapterId) };
      }),
    );
  }
}

// 将扁平章节列表构建为树形结构
function buildDirectoryTree(records: DirectoryRecord[], type: TreeNodeType): TreeNode[] {
  const groups = new Map<string | null, DirectoryRecord[]>();
  for (const record of records) {
    const bucket = groups.get(record.parentId);
    if (bucket) bucket.push(record);
    else groups.set(record.parentId, [record]);
  }
  for (const bucket of groups.values()) bucket.sort((a, b) => a.order - b.order);
  const build = (parentId: string | null): TreeNode[] =>
    (groups.get(parentId) || []).map((record) => ({
      id: record.id,
      name: record.name,
      type,
      count: 0,
      order: record.order,
      parentId: record.parentId,
      level: record.level,
      prerequisites: record.prerequisites,
      children: build(record.id),
    }));
  return build(null);
}

function remapPrerequisites(type: PrerequisiteNodeType, replacements: Map<string, string>): void {
  if (!replacements.size) return;
  const remap = <T extends { id: string; prerequisites?: NodePrerequisite[] }>(node: T): T => {
    if (!node.prerequisites?.length) return node;
    const seen = new Set<string>();
    const refs = node.prerequisites.flatMap((ref) => {
      const id = ref.type === type ? (replacements.get(ref.id) ?? ref.id) : ref.id;
      const key = ref.type + ":" + id;
      if (!id || (ref.type === type && node.id === id) || seen.has(key)) return [];
      seen.add(key);
      return [{ type: ref.type, id }];
    });
    return { ...node, prerequisites: refs };
  };
  db.update("chapters", (items: Chapter[]) => items.map(remap));
  db.update("knowledgePoints", (items: KnowledgePoint[]) => items.map(remap));
  db.update("directoryCatalogs", (items: DirectoryCatalog[]) =>
    (items || []).map((item) => ({ ...item, nodes: (item.nodes || []).map(remap) })),
  );
}

// 获取与指定知识点同名的所有知识点ID（分身）
function getAliasIds(knowledgePointId: string, scopeId: string): string[] {
  const points = directoryRecords(scopeId, "knowledge") as KnowledgePoint[];
  const target = points.find((p) => p.id === knowledgePointId);
  if (!target) return [knowledgePointId];
  return points.filter((p) => p.name === target.name).map((p) => p.id);
}

function directoryQuestions(scopeId: string): Question[] {
  const teachers = (db.read("teachers") || []) as TeacherRecord[];
  const teacher = teacherById(teachers, scopeId);
  const questions = db.read("questions") as Question[];
  if (!teacher) return questions.filter((question) => question.schoolId === scopeId);

  const subject = selectedSubject(teacher);
  const state = { teachers } as AppState;
  return questions.filter((question) =>
    question.teacherId === scopeId &&
    (!subject || resourceSubject(state, question as unknown as Record<string, unknown>) === subject),
  );
}

// Read-only RPC snapshots reuse frozen collection identities. Mutable transaction
// state deliberately bypasses the cache so in-place changes cannot become stale.
const directoryTreeCache = new WeakMap<DirectoryRecord[], Map<string, {
  teachers: TeacherRecord[];
  catalogs: DirectoryCatalog[];
  questions: Question[] | undefined;
  tree: TreeNode;
}>>();

function getDirectoryTree(scopeId: string, type: TreeNodeType, includeCounts: boolean): TreeNode {
  const source = db.read(directoryCollection(type)) as DirectoryRecord[] | undefined;
  const teachers = db.read("teachers") as TeacherRecord[];
  const catalogs = db.read("directoryCatalogs") as DirectoryCatalog[];
  const questions = includeCounts ? db.read("questions") as Question[] : undefined;
  const immutable = Boolean(source && teachers && catalogs &&
    Object.isFrozen(source) && Object.isFrozen(teachers) && Object.isFrozen(catalogs) &&
    (!includeCounts || (questions && Object.isFrozen(questions))));
  const key = JSON.stringify([scopeId, type, includeCounts]);
  const cache = immutable && source ? directoryTreeCache.get(source) : undefined;
  const hit = cache?.get(key);
  if (hit && hit.teachers === teachers && hit.catalogs === catalogs && hit.questions === questions) {
    return structuredClone(hit.tree);
  }
  const records = directoryRecords(scopeId, type, false);
  const active = teacherById(teachers || [], scopeId) ? activeDirectoryCatalog(scopeId, type) : null;
  let tree: TreeNode = {
    id: "root",
    name: active?.rootName?.trim() || defaultDirectoryRootName(type),
    type,
    count: 0,
    children: buildDirectoryTree(records, type),
  };
  if (includeCounts) {
    tree = annotateTreeWithQuestionCounts(tree, directoryQuestions(scopeId), type,
      type === "knowledge" ? records as KnowledgePoint[] : undefined);
  }
  if (immutable && source) {
    let entries = cache;
    if (!entries) directoryTreeCache.set(source, entries = new Map());
    if (entries.size >= 64 && !entries.has(key)) entries.delete(entries.keys().next().value!);
    entries.set(key, { teachers, catalogs, questions, tree });
    return structuredClone(tree);
  }
  return tree;
}

export const knowledgeService = {
  async listChapters(scopeId: string): Promise<Chapter[]> {
    await delay(200);
    return directoryRecords(scopeId, "chapter") as Chapter[];
  },

  async listKnowledgePoints(scopeId: string): Promise<KnowledgePoint[]> {
    await delay(200);
    return directoryRecords(scopeId, "knowledge") as KnowledgePoint[];
  },

  async listThoughtMethods(scopeId: string): Promise<ThoughtMethod[]> {
    await delay(200);
    return directoryRecords(scopeId, "method") as ThoughtMethod[];
  },

  async listErrorReasons(scopeId: string): Promise<ErrorReason[]> {
    await delay(200);
    return directoryRecords(scopeId, "error") as ErrorReason[];
  },

  async setNodePrerequisites(
    teacherId: string,
    type: PrerequisiteNodeType,
    nodeId: string,
    prerequisites: NodePrerequisite[],
  ): Promise<void> {
    if (type !== "chapter" && type !== "knowledge") throw new Error("不支持的节点类型");
    if (!Array.isArray(prerequisites) || prerequisites.length > 100) throw new Error("前置节点数据不合法");
    ensureDefaultDirectoryCatalog(teacherId, "chapter");
    ensureDefaultDirectoryCatalog(teacherId, "knowledge");
    const chapters = directoryRecords(teacherId, "chapter") as Chapter[];
    const points = directoryRecords(teacherId, "knowledge") as KnowledgePoint[];
    const all = new Map<string, Chapter | KnowledgePoint>();
    for (const chapter of chapters) all.set("chapter:" + chapter.id, chapter);
    for (const point of points) all.set("knowledge:" + point.id, point);
    const key = type + ":" + nodeId;
    if (!all.has(key)) throw new Error("节点不在当前目录中");
    const next = new Set<string>();
    for (const ref of prerequisites) {
      if (!ref || (ref.type !== "chapter" && ref.type !== "knowledge") ||
          typeof ref.id !== "string" || !all.has(ref.type + ":" + ref.id)) {
        throw new Error("前置节点不在当前目录中");
      }
      const refKey = ref.type + ":" + ref.id;
      if (refKey === key) throw new Error("不能将自身设为前置节点");
      if (next.has(refKey)) throw new Error("前置节点不能重复");
      next.add(refKey);
    }
    const reachesSelf = (refKey: string, visited: Set<string>): boolean => {
      if (refKey === key) return true;
      if (visited.has(refKey)) return false;
      visited.add(refKey);
      const record = all.get(refKey);
      return (record?.prerequisites || []).some((ref) =>
        reachesSelf(ref.type + ":" + ref.id, visited),
      );
    };
    if ([...next].some((refKey) => reachesSelf(refKey, new Set()))) {
      throw new Error("前置节点关系不能形成循环");
    }
    db.update(directoryCollection(type), (items: Array<Chapter | KnowledgePoint>) =>
      items.map((item) => item.id === nodeId && item.teacherId === teacherId
        ? { ...item, prerequisites: structuredClone(prerequisites) }
        : item),
    );
  },

  // 获取与指定知识点同名的所有知识点ID（分身），供外部查询题目时使用
  getAliasIds(knowledgePointId: string, scopeId: string): string[] {
    return getAliasIds(knowledgePointId, scopeId);
  },

  async getChapterTree(scopeId: string, includeCounts = false): Promise<TreeNode> {
    return getDirectoryTree(scopeId, "chapter", includeCounts);
  },

  async getKnowledgeTree(scopeId: string, includeCounts = false): Promise<TreeNode> {
    return getDirectoryTree(scopeId, "knowledge", includeCounts);
  },

  async getMethodTree(scopeId: string, includeCounts = false): Promise<TreeNode> {
    return getDirectoryTree(scopeId, "method", includeCounts);
  },

  async getErrorReasonTree(scopeId: string, includeCounts = false): Promise<TreeNode> {
    return getDirectoryTree(scopeId, "error", includeCounts);
  },

  async listDirectoryCatalogs(
    teacherId: string,
    type: TreeNodeType,
  ): Promise<DirectoryCatalogSummary[]> {
    await delay(100);
    syncActiveDirectoryCatalog(teacherId, type);
    return directoryCatalogs()
      .filter((item) => item.teacherId === teacherId && item.type === type && belongsToCurrentSubject(item, teacherId))
      .map(toCatalogSummary);
  },

  async getDirectoryCatalog(
    teacherId: string,
    catalogId: string,
  ): Promise<DirectoryCatalog> {
    await delay(80);
    const catalog = directoryCatalogs().find(
      (item) => item.id === catalogId && item.teacherId === teacherId && belongsToCurrentSubject(item, teacherId),
    );
    if (!catalog) throw new Error("目录体系不存在");
    return structuredClone(catalog);
  },

  async createDirectoryCatalog(
    teacherId: string,
    type: TreeNodeType,
    name: string,
  ): Promise<DirectoryCatalogSummary> {
    await delay(120);
    const normalizedName = name.trim();
    if (!normalizedName) throw new Error("目录名称不能为空");
    syncActiveDirectoryCatalog(teacherId, type);
    if (
      directoryCatalogs().some(
        (item) =>
          item.teacherId === teacherId &&
          item.type === type &&
          belongsToCurrentSubject(item, teacherId) &&
          item.name === normalizedName,
      )
    ) {
      throw new Error("已存在同名目录");
    }
    const now = new Date().toISOString();
    const created: DirectoryCatalog = {
      id: genId("dircat"),
      schoolId: personalDirectorySchoolId(teacherId),
      teacherId,
      subject: currentDirectorySubject(teacherId),
      type,
      name: normalizedName,
      rootName: normalizedName,
      nodes: [],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    db.update("directoryCatalogs", (items: DirectoryCatalog[]) => [
      ...(items || []).map((item) =>
        item.teacherId === teacherId && item.type === type && belongsToCurrentSubject(item, teacherId)
          ? { ...item, isActive: false }
          : item,
      ),
      created,
    ]);
    materializeDirectoryNodes(teacherId, type, []);
    return toCatalogSummary(created);
  },

  async renameDirectoryCatalog(
    teacherId: string,
    catalogId: string,
    name: string,
  ): Promise<DirectoryCatalogSummary> {
    await delay(100);
    const normalizedName = name.trim();
    if (!normalizedName) throw new Error("目录名称不能为空");
    const target = directoryCatalogs().find(
      (item) => item.id === catalogId && item.teacherId === teacherId && belongsToCurrentSubject(item, teacherId),
    );
    if (!target) throw new Error("目录体系不存在");
    if (
      directoryCatalogs().some(
        (item) =>
          item.id !== catalogId &&
          item.teacherId === teacherId &&
          item.type === target.type &&
          belongsToCurrentSubject(item, teacherId) &&
          item.name === normalizedName,
      )
    ) {
      throw new Error("已存在同名目录");
    }
    const now = new Date().toISOString();
    const updated: DirectoryCatalog = {
      ...target,
      name: normalizedName,
      rootName: normalizedName,
      updatedAt: now,
    };
    db.update("directoryCatalogs", (items: DirectoryCatalog[]) =>
      (items || []).map((item) => (item.id === catalogId ? updated : item)),
    );
    return toCatalogSummary(updated);
  },

  async listDirectoryNodeAssociations(
    teacherId: string,
    type: TreeNodeType,
  ): Promise<DirectoryNodeAssociation[]> {
    await delay(80);
    return directoryNodeAssociations()
      .filter((item) => item.teacherId === teacherId && item.type === type)
      .filter((item) => {
        const source = directoryCatalogs().find((catalog) => catalog.id === item.sourceCatalogId);
        return source && belongsToCurrentSubject(source, teacherId);
      })
      .map((item) => structuredClone(item));
  },

  async createDirectoryNodeAssociation(
    teacherId: string,
    sourceCatalogId: string,
    sourceNodeId: string,
    targetCatalogId: string,
    targetNodeId: string,
  ): Promise<DirectoryNodeAssociation> {
    await delay(100);
    if (sourceCatalogId === targetCatalogId) {
      throw new Error("只能关联不同目录体系中的节点");
    }
    const initialCatalogs = directoryCatalogs().filter(
      (item) => item.teacherId === teacherId && belongsToCurrentSubject(item, teacherId),
    );
    const initialSource = initialCatalogs.find((item) => item.id === sourceCatalogId);
    const initialTarget = initialCatalogs.find((item) => item.id === targetCatalogId);
    if (!initialSource || !initialTarget) throw new Error("目录体系不存在");
    if (initialSource.type !== initialTarget.type) {
      throw new Error("只能关联同类型目录节点");
    }
    syncActiveDirectoryCatalog(teacherId, initialSource.type);
    const catalogs = directoryCatalogs().filter(
      (item) => item.teacherId === teacherId && belongsToCurrentSubject(item, teacherId),
    );
    const sourceCatalog = catalogs.find((item) => item.id === sourceCatalogId)!;
    const targetCatalog = catalogs.find((item) => item.id === targetCatalogId)!;
    if (!sourceCatalog.nodes.some((item) => item.id === sourceNodeId)) {
      throw new Error("源目录节点不存在");
    }
    if (!targetCatalog.nodes.some((item) => item.id === targetNodeId)) {
      throw new Error("目标目录节点不存在");
    }
    const applyAssociationToActiveCatalog = () => {
      if (sourceCatalog.isActive && !targetCatalog.isActive) {
        remapTeacherDirectoryReferencesMany(
          teacherId,
          sourceCatalog.type,
          new Map([[targetNodeId, [sourceNodeId]]]),
        );
      } else if (targetCatalog.isActive && !sourceCatalog.isActive) {
        remapTeacherDirectoryReferencesMany(
          teacherId,
          sourceCatalog.type,
          new Map([[sourceNodeId, [targetNodeId]]]),
        );
      }
    };
    const existing = directoryNodeAssociations().find(
      (item) =>
        item.teacherId === teacherId &&
        item.type === sourceCatalog.type &&
        (
          (
            item.sourceCatalogId === sourceCatalogId &&
            item.sourceNodeId === sourceNodeId &&
            item.targetCatalogId === targetCatalogId &&
            item.targetNodeId === targetNodeId
          ) ||
          (
            item.sourceCatalogId === targetCatalogId &&
            item.sourceNodeId === targetNodeId &&
            item.targetCatalogId === sourceCatalogId &&
            item.targetNodeId === sourceNodeId
          )
        ),
    );
    if (existing) {
      applyAssociationToActiveCatalog();
      return structuredClone(existing);
    }
    const created: DirectoryNodeAssociation = {
      id: genId("dirassoc"),
      teacherId,
      type: sourceCatalog.type,
      sourceCatalogId,
      sourceNodeId,
      targetCatalogId,
      targetNodeId,
      createdAt: new Date().toISOString(),
    };
    db.update(
      "directoryNodeAssociations",
      (items: DirectoryNodeAssociation[]) => [...(items || []), created],
    );
    applyAssociationToActiveCatalog();
    return structuredClone(created);
  },

  async deleteDirectoryNodeAssociation(
    teacherId: string,
    associationId: string,
  ): Promise<void> {
    await delay(80);
    const association = directoryNodeAssociations().find(
      (item) => item.id === associationId,
    );
    if (!association || association.teacherId !== teacherId) {
      throw new Error("目录节点关联不存在");
    }
    db.update(
      "directoryNodeAssociations",
      (items: DirectoryNodeAssociation[]) =>
        (items || []).filter((item) => item.id !== associationId),
    );
  },

  async listDirectoryDonations(
    teacherId: string,
    type: TreeNodeType,
  ): Promise<DirectoryDonation[]> {
    await delay(100);
    const { subject } = directoryTeacherContext(teacherId);
    if (!subject) return [];
    return directoryDonations()
      .filter((item) => item.type === type && item.subject === subject)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map((item) => structuredClone(item));
  },

  async donateDirectory(
    teacherId: string,
    type: TreeNodeType,
  ): Promise<DirectoryDonationUpsertResult> {
    await delay(150);
    const { schoolId, subject, nickname } = directoryTeacherContext(teacherId);
    if (!subject) throw new Error("请先在当前任教单位设置学科后再捐赠目录");
    const active = syncActiveDirectoryCatalog(teacherId, type);
    if (active.nodes.length === 0) throw new Error("目录为空，无法捐赠");

    const existing = directoryDonations().find(
      (item) =>
        item.donorTeacherId === teacherId &&
        item.subject === subject &&
        item.type === type,
    );
    const now = new Date().toISOString();
    if (existing) {
      const updated: DirectoryDonation = {
        ...existing,
        donorSchoolId: schoolId,
        donorNickname: nickname,
        nodes: structuredClone(active.nodes),
        updatedAt: now,
      };
      db.update("directoryDonations", (items: DirectoryDonation[]) =>
        (items || []).map((item) => (item.id === existing.id ? updated : item)),
      );
      return { donation: structuredClone(updated), replaced: true };
    }

    const created: DirectoryDonation = {
      id: genId("dirdonation"),
      donorTeacherId: teacherId,
      donorSchoolId: schoolId,
      donorNickname: nickname,
      subject,
      type,
      nodes: structuredClone(active.nodes),
      createdAt: now,
      updatedAt: now,
    };
    db.update("directoryDonations", (items: DirectoryDonation[]) => [
      ...(items || []),
      created,
    ]);
    return { donation: structuredClone(created), replaced: false };
  },

  async acceptDirectoryDonation(
    teacherId: string,
    donationId: string,
    mode: DirectoryDonationAcceptMode,
  ): Promise<DirectoryCatalogSummary> {
    await delay(150);
    const { subject } = directoryTeacherContext(teacherId);
    const donation = directoryDonations().find(
      (item) => item.id === donationId,
    );
    if (!donation) throw new Error("目录捐赠不存在");
    if (!subject || donation.subject !== subject)
      throw new Error("只能接受同学科的目录捐赠");
    if (mode !== "merge" && mode !== "new")
      throw new Error("目录接受方式不合法");

    const active = syncActiveDirectoryCatalog(teacherId, donation.type);
    const now = new Date().toISOString();
    if (mode === "merge") {
      const nodes = mergeDirectorySnapshots(
        donation.type,
        active.nodes,
        donation.nodes,
      );
      const updated: DirectoryCatalog = { ...active, nodes, updatedAt: now };
      db.update("directoryCatalogs", (items: DirectoryCatalog[]) =>
        (items || []).map((item) => (item.id === active.id ? updated : item)),
      );
      materializeDirectoryNodes(teacherId, donation.type, nodes);
      return toCatalogSummary(updated);
    }

    const nodes = cloneDirectoryNodes(donation.type, donation.nodes);
    const created: DirectoryCatalog = {
      id: genId("dircat"),
      schoolId: personalDirectorySchoolId(teacherId),
      teacherId,
      subject: currentDirectorySubject(teacherId),
      type: donation.type,
      name: uniqueCatalogName(
        teacherId,
        donation.type,
        `${donation.donorNickname}的${directoryLabel(donation.type)}`,
      ),
      nodes,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    db.update("directoryCatalogs", (items: DirectoryCatalog[]) => [
      ...(items || []).map((item) =>
        item.teacherId === teacherId && item.type === donation.type && belongsToCurrentSubject(item, teacherId)
          ? { ...item, isActive: false }
          : item,
      ),
      created,
    ]);
    materializeDirectoryNodes(teacherId, donation.type, nodes);
    return toCatalogSummary(created);
  },

  async activateDirectoryCatalog(
    teacherId: string,
    catalogId: string,
  ): Promise<DirectoryCatalogSummary> {
    await delay(150);
    const target = directoryCatalogs().find((item) => item.id === catalogId);
    if (!target || target.teacherId !== teacherId || !belongsToCurrentSubject(target, teacherId)) throw new Error("目录体系不存在");

    const current = syncActiveDirectoryCatalog(teacherId, target.type);
    if (current.id === target.id) return toCatalogSummary(current);

    const refreshedTarget = directoryCatalogs().find((item) => item.id === target.id) || target;
    const replacements = associationReplacementsForActivation(
      teacherId,
      target.type,
      current.id,
      target.id,
    );
    remapTeacherDirectoryReferencesMany(teacherId, target.type, replacements);
    const now = new Date().toISOString();
    db.update("directoryCatalogs", (items: DirectoryCatalog[]) =>
      (items || []).map((item) =>
        item.teacherId === teacherId && item.type === target.type && belongsToCurrentSubject(item, teacherId)
          ? {
              ...item,
              isActive: item.id === target.id,
              updatedAt: item.id === target.id ? now : item.updatedAt,
            }
          : item,
      ),
    );
    materializeDirectoryNodes(teacherId, target.type, refreshedTarget.nodes);
    return toCatalogSummary({ ...refreshedTarget, isActive: true, updatedAt: now });
  },

  async addChapter(
    scopeId: string,
    parentId: string | null,
    name: string,
  ): Promise<Chapter> {
    await delay(300);
    const chapters = directoryRecords(scopeId, "chapter") as Chapter[];
    const teacher = ((db.read("teachers") || []) as DirectoryTeacher[]).find((item) => item.id === scopeId);
    const parent = parentId ? chapters.find((c) => c.id === parentId) : undefined;
    if (parentId && !parent) throw new Error("父章节不存在");
    const parentLevel = parent?.level ?? -1;
    const siblings = chapters.filter((c) => c.parentId === parentId);
    const newChapter: Chapter = {
      id: genId("ch"),
      schoolId: teacher ? personalDirectorySchoolId(scopeId) : scopeId,
      ...(teacher ? { teacherId: scopeId, subject: currentDirectorySubject(scopeId) } : {}),
      parentId,
      name,
      order: siblings.length + 1,
      level: parentLevel + 1,
      questionCount: 0,
    };
    db.update("chapters", (list) => [...list, newChapter]);
    return newChapter;
  },

  async addKnowledgePoint(
    scopeId: string,
    parentId: string | null,
    name: string,
    questionCount: number = 0,
  ): Promise<KnowledgePoint> {
    await delay(300);
    const points = directoryRecords(scopeId, "knowledge") as KnowledgePoint[];
    const teacher = ((db.read("teachers") || []) as DirectoryTeacher[]).find((item) => item.id === scopeId);
    const parent = parentId ? points.find((p) => p.id === parentId) : undefined;
    if (parentId && !parent) throw new Error("父知识点不存在");
    const parentLevel = parent?.level ?? -1;
    const siblings = points.filter((p) => p.parentId === parentId);
    const newPoint: KnowledgePoint = {
      id: genId("kp"),
      schoolId: teacher ? personalDirectorySchoolId(scopeId) : scopeId,
      ...(teacher ? { teacherId: scopeId, subject: currentDirectorySubject(scopeId) } : {}),
      parentId,
      name,
      order: siblings.length + 1,
      level: parentLevel + 1,
      questionCount,
    };
    db.update("knowledgePoints", (list) => [...list, newPoint]);
    return newPoint;
  },

  async addThoughtMethod(
    scopeId: string,
    parentId: string | null,
    name: string,
  ): Promise<ThoughtMethod> {
    const methods = directoryRecords(scopeId, "method") as ThoughtMethod[];
    const teacher = ((db.read("teachers") || []) as DirectoryTeacher[]).find((item) => item.id === scopeId);
    const parent = parentId ? methods.find((item) => item.id === parentId) : undefined;
    if (parentId && !parent) throw new Error("父思想方法不存在");
    if (methods.some((item) => item.parentId === parentId && item.name === name.trim())) {
      throw new Error("同一父节点下已存在同名节点");
    }
    if (!name.trim()) throw new Error("名称不能为空");
    const method: ThoughtMethod = {
      id: genId("tm"),
      schoolId: teacher ? personalDirectorySchoolId(scopeId) : scopeId,
      ...(teacher ? { teacherId: scopeId, subject: currentDirectorySubject(scopeId) } : {}),
      parentId,
      name: name.trim(),
      order: methods.reduce((max, item) => item.parentId === parentId ? Math.max(max, item.order) : max, 0) + 1,
      level: (parent?.level ?? -1) + 1,
      questionCount: 0,
    };
    db.update("thoughtMethods", (items: ThoughtMethod[] = []) => [...items, method]);
    return method;
  },

  async addErrorReason(
    scopeId: string,
    parentId: string | null,
    name: string,
  ): Promise<ErrorReason> {
    const reasons = directoryRecords(scopeId, "error") as ErrorReason[];
    const teacher = ((db.read("teachers") || []) as DirectoryTeacher[]).find((item) => item.id === scopeId);
    const parent = parentId ? reasons.find((item) => item.id === parentId) : undefined;
    if (parentId && !parent) throw new Error("父错因不存在");
    const trimmed = name.trim();
    if (!trimmed) throw new Error("名称不能为空");
    if (reasons.some((item) => item.parentId === parentId && item.name === trimmed)) {
      throw new Error("同一父节点下已存在同名节点");
    }
    const reason: ErrorReason = {
      id: genId("er"),
      schoolId: teacher ? personalDirectorySchoolId(scopeId) : scopeId,
      ...(teacher ? { teacherId: scopeId, subject: currentDirectorySubject(scopeId) } : {}),
      parentId,
      name: trimmed,
      order: reasons.reduce((max, item) => item.parentId === parentId ? Math.max(max, item.order) : max, 0) + 1,
      level: (parent?.level ?? -1) + 1,
      questionCount: 0,
    };
    db.update("errorReasons", (items: ErrorReason[] = []) => [...items, reason]);
    return reason;
  },

  // 获取章节/知识点的全路径名（用于显示）
  getChapterPath(chapterId: string): string {
    const chapters = db.read("chapters");
    const path: string[] = [];
    let current: Chapter | undefined = chapters.find((c) => c.id === chapterId);
    while (current) {
      path.unshift(current.name);
      current = current.parentId
        ? chapters.find((c) => c.id === current!.parentId)
        : undefined;
    }
    return path.join(" / ");
  },

  getKnowledgePath(knowledgeId: string): string {
    const points = db.read("knowledgePoints");
    const path: string[] = [];
    let current: KnowledgePoint | undefined = points.find(
      (p) => p.id === knowledgeId,
    );
    while (current) {
      path.unshift(current.name);
      current = current.parentId
        ? points.find((p) => p.id === current!.parentId)
        : undefined;
    }
    return path.join(" / ");
  },

  // 改名
  async renameNode(
    id: string,
    type: TreeNodeType,
    newName: string,
  ): Promise<void> {
    await delay(200);
    if (type === "chapter") {
      db.update("chapters", (list) =>
        list.map((c) => (c.id === id ? { ...c, name: newName } : c)),
      );
    } else {
      db.update(directoryCollection(type), (list: DirectoryRecord[] = []) =>
        list.map((item) => (item.id === id ? { ...item, name: newName } : item)),
      );
    }
  },

  // 删除节点（级联删除所有子孙节点）
  async deleteNode(id: string, type: TreeNodeType): Promise<void> {
    await delay(200);
    let ownerToSync: string | undefined;
    if (type === "chapter") {
      const list = db.read("chapters");
      const target = list.find((item) => item.id === id);
      if (target?.teacherId) ensureDefaultDirectoryCatalog(target.teacherId, "chapter");
      ownerToSync = target?.teacherId;
      const toDelete = collectSubtree(list, id);
      if (target?.teacherId) {
        removeDirectoryNodeAssociations(target.teacherId, "chapter", toDelete);
      }
      remapPrerequisites("chapter", new Map([...toDelete].map((nodeId) => [nodeId, ""])));
      db.update("chapters", (l) => l.filter((c) => !toDelete.has(c.id)));
      // 清理题目中的章节关联
      db.update("questions", (l) =>
        l.map((q) => ({
          ...q,
          chapterIds: q.chapterIds.filter((cid) => !toDelete.has(cid)),
        })),
      );
    } else if (type === "method" || type === "error") {
      const list = (db.read(directoryCollection(type)) || []) as ThoughtMethod[];
      const target = list.find((item) => item.id === id);
      if (target?.teacherId) ensureDefaultDirectoryCatalog(target.teacherId, type);
      ownerToSync = target?.teacherId;
      const toDelete = collectSubtree(list, id);
      if (target?.teacherId) removeDirectoryNodeAssociations(target.teacherId, type, toDelete);
      db.update(directoryCollection(type), (items: ThoughtMethod[] = []) => items.filter((item) => !toDelete.has(item.id)));
      const replacements = new Map([...toDelete].map((methodId) => [methodId, ""]));
      updateDirectoryReferences(type, replacements);
    } else {
      const list = db.read("knowledgePoints");
      const target = list.find((item) => item.id === id);
      if (target?.teacherId) ensureDefaultDirectoryCatalog(target.teacherId, "knowledge");
      ownerToSync = target?.teacherId;
      const toDelete = collectSubtree(list, id);
      if (target?.teacherId) {
        removeDirectoryNodeAssociations(target.teacherId, "knowledge", toDelete);
      }

      // 删除前收集所有被删除节点的名称对应的其他分身ID
      const remainingAliasMap = new Map<string, string[]>();
      for (const deletedId of toDelete) {
        const deletedPoint = list.find((p) => p.id === deletedId);
        if (deletedPoint) {
          const schoolId = deletedPoint.schoolId;
          const remaining = list
            .filter(
              (p) =>
                p.name === deletedPoint.name &&
                !toDelete.has(p.id) &&
                p.schoolId === schoolId,
            )
            .map((p) => p.id);
          if (remaining.length > 0) {
            remainingAliasMap.set(deletedId, remaining);
          }
        }
      }

      remapPrerequisites("knowledge", new Map([...toDelete].map((nodeId) => [nodeId, ""])));
      db.update("knowledgePoints", (l) => l.filter((p) => !toDelete.has(p.id)));

      // 清理题目中的知识点关联，并保留其他同名分身的关联
      db.update("questions", (l) =>
        l.map((q) => {
          const newKpIds = new Set<string>();
          for (const kid of q.knowledgePointIds) {
            if (!toDelete.has(kid)) {
              newKpIds.add(kid);
            } else {
              // 如果被删除的知识点有同名分身，添加分身ID
              const aliases = remainingAliasMap.get(kid);
              if (aliases) {
                aliases.forEach((aid) => newKpIds.add(aid));
              }
            }
          }
          return {
            ...q,
            knowledgePointIds: Array.from(newKpIds),
          };
        }),
      );
    }
    if (ownerToSync) syncDeletedDirectorySnapshot(ownerToSync, type);
  },

  // 将一个节点合并到同级目标节点；保留目标节点并迁移子节点和所有资源关联
  async mergeNodes(
    sourceId: string,
    targetId: string,
    type: TreeNodeType,
  ): Promise<void> {
    await delay(200);
    if (type === "chapter") {
      const source = (db.read("chapters") as Chapter[]).find(
        (item) => item.id === sourceId,
      );
      const { records, replacements } = mergeDirectoryRecords(
        db.read("chapters") as Chapter[],
        sourceId,
        targetId,
      );
      db.write("chapters", records);
      updateDirectoryReferences(type, replacements);
      remapPrerequisites(type, replacements);
      if (source?.teacherId) {
        remapDirectoryNodeAssociations(source.teacherId, type, replacements);
      }
    } else if (type === "method" || type === "error") {
      const source = ((db.read(directoryCollection(type)) || []) as ThoughtMethod[]).find((item) => item.id === sourceId);
      const { records, replacements } = mergeDirectoryRecords(
        (db.read(directoryCollection(type)) || []) as ThoughtMethod[],
        sourceId,
        targetId,
      );
      db.write(directoryCollection(type), records);
      updateDirectoryReferences(type, replacements);
      if (source?.teacherId) remapDirectoryNodeAssociations(source.teacherId, type, replacements);
    } else {
      const source = (db.read("knowledgePoints") as KnowledgePoint[]).find(
        (item) => item.id === sourceId,
      );
      const { records, replacements } = mergeDirectoryRecords(
        db.read("knowledgePoints") as KnowledgePoint[],
        sourceId,
        targetId,
      );
      db.write("knowledgePoints", records);
      updateDirectoryReferences(type, replacements);
      remapPrerequisites("knowledge", replacements);
      if (source?.teacherId) {
        remapDirectoryNodeAssociations(source.teacherId, type, replacements);
      }
    }
  },

  // 移动节点到新的父节点下（null 表示顶级），并递归更新 level
  async moveNode(
    id: string,
    type: TreeNodeType,
    newParentId: string | null,
  ): Promise<void> {
    await delay(200);
    if (type === "chapter") {
      db.update("chapters", (list) =>
        moveDirectoryRecord(list, id, newParentId),
      );
    } else {
      db.update(directoryCollection(type), (list: DirectoryRecord[]) =>
        moveDirectoryRecord(list, id, newParentId),
      );
    }
  },

  // 重排同级节点顺序（按 ids 数组顺序写入 order 1,2,3...）
  async reorderSiblings(
    ids: string[],
    type: TreeNodeType,
  ): Promise<void> {
    await delay(200);
    const orderMap = new Map<string, number>();
    ids.forEach((nid, idx) => orderMap.set(nid, idx + 1));
    if (type === "chapter") {
      db.update("chapters", (l) =>
        l.map((c) =>
          orderMap.has(c.id) ? { ...c, order: orderMap.get(c.id)! } : c,
        ),
      );
    } else {
      db.update(directoryCollection(type), (l: DirectoryRecord[]) =>
        l.map((item) =>
          orderMap.has(item.id) ? { ...item, order: orderMap.get(item.id)! } : item,
        ),
      );
    }
  },
};
