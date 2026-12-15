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

export function selectedSubject(teacher: TeacherRecord): string {
  const affiliations = teacher.affiliations || [];
  const affiliation = affiliations.find((item) => item.id === teacher.currentAffiliationId)
    || affiliations.find((item) => item.isCurrent);
  if (!affiliation?.schoolId) return "";
  return String(affiliation.subject || teacher.subject || "");
}

export const SUBJECT_RESOURCE_COLLECTIONS = [
  "questions", "examPapers", "lectures", "coursewares", "materials", "resourceFolders", "baskets",
] as const;

export function tagNewPersonalResources(state: AppState, teacher: TeacherRecord, before: Map<string, Set<string>>): void {
  const subject = selectedSubject(teacher);
  if (!subject) return;
  for (const collection of SUBJECT_RESOURCE_COLLECTIONS) {
    const existing = before.get(collection);
    const resources = state[collection];
    if (!existing || !Array.isArray(resources)) continue;
    for (const resource of resources as Record<string, unknown>[]) {
      if (resource.teacherId === teacher.id && typeof resource.id === "string" && !existing.has(resource.id)) {
        // An extracted/duplicated document can keep its source school's scope.
        // In that case, preserve the source affiliation's subject instead of
        // silently reclassifying it under the currently selected school.
        resource.subject = typeof resource.schoolId === "string" && resource.schoolId !== teacher.schoolId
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
  const subject = selectedSubject(teacher);
  if (!subject) return resources;
  return resources.filter((resource) =>
    // Same-school listings may include resources supplied by other teachers.
    // Their documents must respect the selected subject just like our own.
    (typeof resource.schoolId === "string" && resource.schoolId !== teacher.schoolId)
    || resourceSubject(state, resource) === subject);
}
