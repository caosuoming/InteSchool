import { createHash } from "node:crypto";
import { personalResourceScopeId } from "../../src/lib/personal-resource-scope.js";
import type { AppState, TeacherRecord } from "../types.js";

const teacherIndexes = new WeakMap<readonly TeacherRecord[], Map<string, TeacherRecord>>();
const LEGACY_SUBJECT_CUTOFF = Date.parse("2026-12-25T01:40:03Z");
const DIRECTORY_COLLECTIONS = ["chapters", "knowledgePoints", "thoughtMethods", "errorReasons", "schoolChapters", "schoolKnowledgePoints"] as const;
const DIRECTORY_FIELDS = ["chapterIds", "knowledgePointIds", "thoughtMethodIds", "errorReasonIds"] as const;

export function teacherById(teachers: readonly TeacherRecord[], id: unknown): TeacherRecord | undefined {
  if (typeof id !== "string") return undefined;
  if (!Object.isFrozen(teachers)) return teachers.find((teacher) => teacher.id === id);
  let index = teacherIndexes.get(teachers);
  if (!index) {
    index = new Map(teachers.map((teacher) => [teacher.id, teacher]));
    teacherIndexes.set(teachers, index);
  }
  return index.get(id);
}

type Affiliation = Record<string, unknown>;
function affiliationSubject(affiliation: Affiliation | null | undefined): string {
  const current = typeof affiliation?.subject === "string" ? affiliation.subject.trim() : "";
  if (current) return current;
  const subjects = Array.isArray(affiliation?.subjects) ? affiliation.subjects : [];
  return typeof subjects[0] === "string" ? subjects[0].trim() : "";
}

function resourceAffiliation(owner: TeacherRecord, resource: Record<string, unknown>): Affiliation | undefined {
  const affiliations = owner.affiliations || [];
  return affiliations.find((item) => item.schoolId === resource.schoolId)
    || affiliations.find((item) => item.id === owner.currentAffiliationId);
}

function affiliationSubjects(owner: TeacherRecord, affiliation: Affiliation | undefined): string[] {
  const values = Array.isArray(affiliation?.subjects) ? affiliation.subjects : [];
  return [...new Set(values.filter((value): value is string => typeof value === "string" && Boolean(value.trim())).map((value) => value.trim()))];
}

/** Per-school approved subjects used by both SQL resource queries and memory inference. */
export function legacyResourceSubjectsBySchool(teacher: TeacherRecord): Record<string, string[]> {
  return Object.fromEntries((teacher.affiliations || [])
    .filter((affiliation) => affiliation.schoolId && (!affiliation.status || affiliation.status === "active") && !affiliation.platformContext)
    .map((affiliation) => {
      const subjects = Array.isArray(affiliation.subjects) && affiliation.subjects.length ? affiliation.subjects : [affiliation.subject];
      return [affiliation.schoolId, subjects.filter((value): value is string => typeof value === "string" && Boolean(value.trim())).map((value) => value.trim())];
    }));
}

/** Approved subjects always come from the server-side active affiliation. */
export function approvedResourceSubjects(teacher: TeacherRecord): string[] {
  const affiliations = teacher.affiliations || [];
  const affiliation = affiliations.find((item) => item.id === teacher.currentAffiliationId)
    || affiliations.find((item) => item.isCurrent);
  if (!affiliation || (affiliation.status && affiliation.status !== "active") || affiliation.platformContext === true) return [];
  const subjects = Array.isArray(affiliation.subjects) ? affiliation.subjects : [];
  const approved = subjects.length ? subjects : [affiliation.subject];
  return [...new Set(approved.map((value) => typeof value === "string" ? value.trim() : "").filter(Boolean))];
}

function stringIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && Boolean(item)) : [];
}

interface SubjectInferenceIndex {
  directorySubjects: Map<string, string>;
  linkedSubjects: Map<string, string>;
  references: unknown[];
}
const inferenceIndexes = new WeakMap<AppState, SubjectInferenceIndex>();
function inferenceIndex(state: AppState): SubjectInferenceIndex {
  const references = [...DIRECTORY_COLLECTIONS, "questions", "examPapers", "lectures", "documents", "schoolBackups"]
    .map((collection) => state[collection]);
  const cached = inferenceIndexes.get(state);
  if (cached && cached.references.every((value, index) => value === references[index])) return cached;
  const directorySubjects = new Map<string, string>();
  const linkedSubjects = new Map<string, string>();
  for (const collection of DIRECTORY_COLLECTIONS) {
    for (const record of (state[collection] || []) as Array<Record<string, unknown>>) {
      if (typeof record.id === "string" && typeof record.subject === "string" && record.subject.trim()) directorySubjects.set(record.id, record.subject.trim());
    }
  }
  for (const collection of ["questions", "examPapers", "lectures", "documents", "schoolBackups"] as const) {
    for (const record of (state[collection] || []) as Array<Record<string, unknown>>) {
      if (typeof record.id === "string" && typeof record.subject === "string" && record.subject.trim()) linkedSubjects.set(record.id, record.subject.trim());
    }
  }
  const index = { directorySubjects, linkedSubjects, references };
  inferenceIndexes.set(state, index);
  return index;
}

/** Infer only from explicit relationships. Never guess a subject from a multi-subject affiliation. */
export function inferResourceSubject(state: AppState, resource: Record<string, unknown>, index = inferenceIndex(state)): string {
  if (typeof resource.subject === "string" && resource.subject.trim()) return resource.subject.trim();
  const owner = teacherById(state.teachers, resource.teacherId);
  if (!owner) return "";
  const affiliation = resourceAffiliation(owner, resource);
  const subjects = affiliationSubjects(owner, affiliation);
  const evidence = new Set<string>();
  for (const field of DIRECTORY_FIELDS) for (const id of stringIds(resource[field])) {
    const subject = index.directorySubjects.get(id);
    if (subject) evidence.add(subject);
  }
  const linkedIds = new Set<string>();
  if (typeof resource.sourceResourceId === "string") linkedIds.add(resource.sourceResourceId);
  for (const id of [...stringIds(resource.sourceDocIds), ...(typeof resource.sourceDocId === "string" ? [resource.sourceDocId] : [])]) linkedIds.add(id);
  const walkQuestions = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(walkQuestions); return; }
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (key === "questionId" && typeof child === "string") linkedIds.add(child);
      else if (key !== "children" && key !== "sections" && key !== "questions") continue;
      walkQuestions(child);
    }
  };
  walkQuestions(resource);
  for (const id of linkedIds) {
    const subject = index.linkedSubjects.get(id);
    if (subject) evidence.add(subject);
  }
  for (const record of (state.schoolBackups || []) as Array<Record<string, unknown>>) {
    if (record.fromTeacherId === resource.teacherId && record.sourceResourceId === resource.id
      && typeof record.subject === "string" && record.subject.trim()) evidence.add(record.subject.trim());
  }
  const candidates = [...evidence].filter((subject) => !subjects.length || subjects.includes(subject));
  if (candidates.length === 1) return candidates[0];
  // A single approved subject is unambiguous even when there are no directory links.
  return candidates.length === 0 && subjects.length === 1 ? subjects[0] : "";
}

/** Older resources did not persist their subject. */
export function resourceSubject(state: AppState, resource: Record<string, unknown>): string {
  return inferResourceSubject(state, resource) || affiliationSubject(resourceAffiliation(teacherById(state.teachers, resource.teacherId) || { affiliations: [] } as TeacherRecord, resource));
}

export function selectedSubject(teacher: TeacherRecord): string {
  const affiliations = teacher.affiliations || [];
  const affiliation = affiliations.find((item) => item.id === teacher.currentAffiliationId)
    || affiliations.find((item) => item.isCurrent);
  return affiliation ? affiliationSubject(affiliation) || String(teacher.subject || "").trim() : "";
}

export function teacherResourceScope(teacher: TeacherRecord): string {
  return teacher.schoolId || personalResourceScopeId(teacher.id);
}

export const SUBJECT_RESOURCE_COLLECTIONS = [
  "questions", "examPapers", "lectures", "coursewares", "materials", "resourceFolders", "baskets",
] as const;

function legacyReviewRequired(resource: Record<string, unknown>): boolean {
  const created = Date.parse(recordDate(resource) || "");
  return !Number.isFinite(created) || created < LEGACY_SUBJECT_CUTOFF;
}

function recordDate(resource: Record<string, unknown>): string | undefined {
  return typeof resource.createdAt === "string" && resource.createdAt ? resource.createdAt : undefined;
}

function inheritedResourceSubject(state: AppState, resource: Record<string, unknown>): string {
  const owner = teacherById(state.teachers, resource.teacherId);
  if (!owner) return "";
  return affiliationSubject(resourceAffiliation(owner, resource)) || String(owner.subject || "").trim();
}

export function isSubjectScopedResource(state: AppState, teacher: TeacherRecord, resource: Record<string, unknown>): boolean {
  const subject = selectedSubject(teacher);
  if (!subject) return true;
  const storedSubject = typeof resource.subject === "string" ? resource.subject.trim() : "";
  // 已确认的学科优先于历史目录、关联文档和跨身份继承规则。
  if (storedSubject && resource.subjectReviewedAt) return storedSubject === subject;
  // 资源归属于教师本人，不归属于上传时的学校身份；不同学校也必须经过同一学科判定。
  const needsReview = resource.subjectReviewRequired === true && legacyReviewRequired(resource);
  const inferred = inferResourceSubject(state, needsReview ? { ...resource, subject: undefined } : resource);
  if (inferred) return inferred === subject;
  // 只有 #1772 学科隔离上线前的历史记录才能使用“待确认但保持可见”兜底。
  // 新记录即使因复制残留旧标记，也必须严格按已明确记录的学科隔离。
  if (needsReview) {
    const owner = teacherById(state.teachers, resource.teacherId);
    const available = owner ? affiliationSubjects(owner, resourceAffiliation(owner, resource)) : [];
    return available.length ? available.includes(subject) : inheritedResourceSubject(state, resource) === subject;
  }
  return inheritedResourceSubject(state, resource) === subject;
}

export function assertSubjectScope(state: AppState, teacher: TeacherRecord, resource: Record<string, unknown>, message = "该资源不属于当前学科，请切换到对应学科后再操作"): void {
  if (!isSubjectScopedResource(state, teacher, resource)) throw new Error(message);
}

/** Switching subjects must not bulk-label unrelated historical resources. */
export function backfillResourceSubjects(state: AppState, teacherId: string, subject: string): void {
  const trimmed = subject.trim();
  if (!trimmed) return;
  for (const collection of SUBJECT_RESOURCE_COLLECTIONS) {
    const records = state[collection];
    if (!Array.isArray(records)) continue;
    state[collection] = (records as Record<string, unknown>[]).map((record) => {
      if (record.teacherId !== teacherId || (typeof record.subject === "string" && record.subject.trim())) return record;
      const inferred = inferResourceSubject(state, record);
      if (inferred) return { ...record, subject: inferred, subjectReviewRequired: undefined };
      return { ...record, subject: trimmed,
        subjectReviewRequired: legacyReviewRequired(record) || undefined };
    });
  }
}

/** Startup migration: infer each record and make pre-#1772 ambiguous records visible for review. */
export function backfillResourceSubjectsByInference(state: AppState): number {
  let changed = 0;
  for (const collection of SUBJECT_RESOURCE_COLLECTIONS) {
    const records = state[collection];
    if (!Array.isArray(records)) continue;
    state[collection] = (records as Record<string, unknown>[]).map((record) => {
      const stored = typeof record.subject === "string" && record.subject.trim();
      if (stored && (record.subjectReviewedAt || !legacyReviewRequired(record))) return record;
      const explicit = inferResourceSubject(state, stored ? { ...record, subject: undefined } : record);
      const inferred = explicit || (stored ? record.subject as string : resourceSubject(state, record));
      const reviewRequired = !explicit && legacyReviewRequired(record);
      if (!inferred && !reviewRequired) return record;
      const subject = typeof inferred === "string" && inferred.trim() ? inferred.trim() : "";
      const previous = typeof record.subject === "string" ? record.subject.trim() : "";
      if (previous === subject && Boolean(record.subjectReviewRequired) === reviewRequired) return record;
      changed++;
      return { ...record, subject: subject || undefined, subjectReviewRequired: reviewRequired || undefined };
    });
  }
  return changed;
}

export interface ResourceReclassificationChange {
  collection: typeof SUBJECT_RESOURCE_COLLECTIONS[number];
  id: string;
  title: string;
  from: string;
  to: string;
  reviewRequired: boolean;
}

export function historicalResourceReclassification(state: AppState, teacherId: string): ResourceReclassificationChange[] {
  const changes: ResourceReclassificationChange[] = [];
  for (const collection of SUBJECT_RESOURCE_COLLECTIONS) {
    for (const record of (state[collection] || []) as Array<Record<string, unknown>>) {
      if (record.teacherId !== teacherId || typeof record.id !== "string" || record.subjectReviewedAt) continue;
      const from = typeof record.subject === "string" ? record.subject.trim() : "";
      const explicit = inferResourceSubject(state, { ...record, subject: undefined });
      const inherited = resourceSubject(state, { ...record, subject: undefined });
      const inferred = explicit || (!from || (legacyReviewRequired(record) && record.subjectReviewRequired === true) ? inherited : "");
      const reviewRequired = !explicit && legacyReviewRequired(record) && (!from || record.subjectReviewRequired === true);
      const to = inferred || from;
      if (to === from && Boolean(record.subjectReviewRequired) === reviewRequired) continue;
      if (!to) continue;
      changes.push({ collection, id: record.id,
        title: String(record.title || record.name || record.fileName || record.id), from, to, reviewRequired });
    }
  }
  return changes.sort((a, b) => a.collection.localeCompare(b.collection) || a.id.localeCompare(b.id));
}

export function resourceReclassificationToken(teacherId: string, changes: readonly ResourceReclassificationChange[]): string {
  return createHash("sha256").update(JSON.stringify({ teacherId, changes })).digest("hex");
}

export function applyHistoricalResourceReclassification(state: AppState, teacherId: string, token: string): number {
  const changes = historicalResourceReclassification(state, teacherId);
  if (resourceReclassificationToken(teacherId, changes) !== token) throw new Error("资源归属已变化，请重新预览后再确认");
  if (!changes.length) return 0;
  for (const collection of SUBJECT_RESOURCE_COLLECTIONS) {
    const byId = new Map(changes.filter((change) => change.collection === collection).map((change) => [change.id, change]));
    if (!byId.size) continue;
    state[collection] = ((state[collection] || []) as Array<Record<string, unknown>>).map((record) => {
      const change = typeof record.id === "string" ? byId.get(record.id) : undefined;
      if (!change || record.teacherId !== teacherId) return record;
      return { ...record, subject: change.to, subjectReviewRequired: change.reviewRequired || undefined };
    });
  }
  return changes.length;
}

export function tagNewPersonalResources(state: AppState, teacher: TeacherRecord, before: Map<string, Set<string>>): void {
  const subject = selectedSubject(teacher);
  if (!subject) return;
  const scope = teacherResourceScope(teacher);
  for (const collection of SUBJECT_RESOURCE_COLLECTIONS) {
    const existing = before.get(collection);
    const resources = state[collection];
    if (!existing || !Array.isArray(resources)) continue;
    for (const resource of resources as Record<string, unknown>[]) {
      if (resource.teacherId === teacher.id && typeof resource.id === "string" && !existing.has(resource.id)) {
        resource.subject = typeof resource.schoolId === "string" && resource.schoolId !== scope
          ? resourceSubject(state, resource) || subject : subject;
        resource.subjectReviewRequired = undefined;
      }
    }
  }
}

export function captureResourceIds(state: AppState): Map<string, Set<string>> {
  return new Map(SUBJECT_RESOURCE_COLLECTIONS.map((collection) => [collection,
    new Set(((state[collection] || []) as Array<{ id: string }>).map((item) => item.id)),
  ]));
}

export function filterPersonalResources<T extends Record<string, unknown>>(state: AppState, teacher: TeacherRecord, resources: T[]): T[] {
  return resources.filter((resource) => isSubjectScopedResource(state, teacher, resource));
}
