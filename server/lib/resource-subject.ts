import { personalResourceScopeId } from "../../src/lib/personal-resource-scope.js";
import type { AppState, TeacherRecord } from "../types.js";

const teacherIndexes = new WeakMap<readonly TeacherRecord[], Map<string, TeacherRecord>>();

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

/** Older resources did not persist their subject. Assign them to the first approved subject. */
export function resourceSubject(state: AppState, resource: Record<string, unknown>): string {
  if (typeof resource.subject === "string" && resource.subject.trim()) return resource.subject.trim();
  const owner = teacherById(state.teachers, resource.teacherId);
  if (!owner) return "";
  const affiliations = owner.affiliations || [];
  const affiliation = affiliations.find((item) => item.schoolId === resource.schoolId)
    || affiliations.find((item) => item.id === owner.currentAffiliationId);
  const subjects = affiliation?.subjects;
  if (Array.isArray(subjects) && subjects.length && typeof subjects[0] === "string") return subjects[0];
  return String(affiliation?.subject || owner.subject || "");
}

/**
 * 当前身份下选中的学科。
 * 个人身份（无学校）同样按当前学科隔离资源；没有任何所属单位时返回空字符串，
 * 表示不做学科过滤，兼容历史账号与仅含最小字段的教师记录。
 */
export function selectedSubject(teacher: TeacherRecord): string {
  const affiliations = teacher.affiliations || [];
  const affiliation = affiliations.find((item) => item.id === teacher.currentAffiliationId)
    || affiliations.find((item) => item.isCurrent);
  if (!affiliation) return "";
  return String(affiliation.subject || teacher.subject || "").trim();
}

/** 资源归属的身份范围：学校身份为学校 ID，个人身份为个人资源范围 ID。 */
export function teacherResourceScope(teacher: TeacherRecord): string {
  return teacher.schoolId || personalResourceScopeId(teacher.id);
}

export const SUBJECT_RESOURCE_COLLECTIONS = [
  "questions", "examPapers", "lectures", "coursewares", "materials", "resourceFolders", "baskets",
] as const;

/**
 * 判断资源是否属于当前学科。
 *
 * - 未设置学科时不做过滤（历史账号、缺少所属单位的教师记录）。
 * - 其他身份范围（其他学校）的资源保持可见，避免跨身份切换时丢失个人资源（#1533）。
 * - 当前身份范围内的资源必须与当前学科一致，其他学科一律不可见。
 */
export function isSubjectScopedResource(
  state: AppState,
  teacher: TeacherRecord,
  resource: Record<string, unknown>,
): boolean {
  const subject = selectedSubject(teacher);
  if (!subject) return true;
  const scope = teacherResourceScope(teacher);
  if (typeof resource.schoolId === "string" && resource.schoolId !== scope) return true;
  return resourceSubject(state, resource) === subject;
}

/** 跨学科写入必须被服务端拒绝，不能只依赖前端不展示。 */
export function assertSubjectScope(
  state: AppState,
  teacher: TeacherRecord,
  resource: Record<string, unknown>,
  message = "该资源不属于当前学科，请切换到对应学科后再操作",
): void {
  if (!isSubjectScopedResource(state, teacher, resource)) throw new Error(message);
}

/**
 * 切换学科前，为尚未记录学科的历史资源补写原学科，
 * 避免旧资源在切换后整体跟随新学科而“消失”或被重新归类。
 */
export function backfillResourceSubjects(state: AppState, teacherId: string, subject: string): void {
  const trimmed = subject.trim();
  if (!trimmed) return;
  for (const collection of SUBJECT_RESOURCE_COLLECTIONS) {
    const records = state[collection];
    if (!Array.isArray(records)) continue;
    state[collection] = (records as Record<string, unknown>[]).map((record) => (
      record.teacherId === teacherId && (typeof record.subject !== "string" || !record.subject.trim())
        ? { ...record, subject: trimmed }
        : record
    ));
  }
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
        // An extracted/duplicated document can keep its source school's scope.
        // In that case, preserve the source affiliation's subject instead of
        // silently reclassifying it under the currently selected school.
        // 个人身份的资源范围是 personal-directory:<id>，同样按当前学科归属。
        resource.subject = typeof resource.schoolId === "string" && resource.schoolId !== scope
          ? resourceSubject(state, resource) || subject
          : subject;
      }
    }
  }
}

export function captureResourceIds(state: AppState): Map<string, Set<string>> {
  return new Map(SUBJECT_RESOURCE_COLLECTIONS.map((collection) => [collection,
    new Set(((state[collection] || []) as Array<{ id: string }>).map((item) => item.id)),
  ]));
}

export function filterPersonalResources<T extends Record<string, unknown>>(
  state: AppState, teacher: TeacherRecord, resources: T[],
): T[] {
  return resources.filter((resource) => isSubjectScopedResource(state, teacher, resource));
}
