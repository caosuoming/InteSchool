import { db } from "../runtime-db.js";
import type { AppState, TeacherRecord } from "../types.js";
import {
  inferResourceSubject,
  teacherResourceScope,
  type SUBJECT_RESOURCE_COLLECTIONS,
} from "../lib/resource-subject.js";

export const RESOURCE_SUBJECT_TYPES = [
  "question", "examPaper", "lecture", "courseware", "material", "resourceFolder", "basket",
] as const;

export const resourceReclassificationService = {
  async listPending(page = 1, teacher: TeacherRecord): Promise<{ items: ResourceSubjectCandidate[]; total: number; page: number; pageSize: number; approvedSubjects: string[] }> {
    const requestedPage = Number(page);
    if (!Number.isInteger(requestedPage) || requestedPage < 1) throw new Error("分页参数无效");
    const pageSize = 50;
    const pending = listResourcesRequiringSubjectReview(db.readState(), teacher);
    return {
      items: pending.slice((requestedPage - 1) * pageSize, requestedPage * pageSize),
      total: pending.length,
      page: requestedPage,
      pageSize,
      approvedSubjects: approvedResourceSubjects(teacher),
    };
  },

  async assignSubjects(assignments: readonly ResourceSubjectAssignment[], teacher: TeacherRecord): Promise<{ updated: number; resources: ResourceSubjectAssignment[] }> {
    return reclassifyResourceSubjects(db.readState(), teacher, assignments);
  },
};

export type ResourceSubjectType = typeof RESOURCE_SUBJECT_TYPES[number];
export type SubjectResourceCollection = typeof SUBJECT_RESOURCE_COLLECTIONS[number];

export interface ResourceSubjectRef {
  resourceType: ResourceSubjectType;
  resourceId: string;
}

export interface ResourceSubjectAssignment extends ResourceSubjectRef {
  subject: string;
}

export interface ResourceSubjectCandidate extends ResourceSubjectRef {
  collection: SubjectResourceCollection;
  title: string;
  subject?: string;
  subjectReviewRequired: boolean;
  deletedAt?: string;
}

const COLLECTIONS: Record<ResourceSubjectType, SubjectResourceCollection> = {
  question: "questions",
  examPaper: "examPapers",
  lecture: "lectures",
  courseware: "coursewares",
  material: "materials",
  resourceFolder: "resourceFolders",
  basket: "baskets",
};

function records(state: AppState, collection: SubjectResourceCollection): Array<Record<string, unknown>> {
  return (state[collection] || []) as Array<Record<string, unknown>>;
}

function resourceType(value: unknown): ResourceSubjectType | undefined {
  return typeof value === "string" && (RESOURCE_SUBJECT_TYPES as readonly string[]).includes(value)
    ? value as ResourceSubjectType
    : undefined;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function activeAffiliation(teacher: TeacherRecord): Record<string, unknown> | undefined {
  const affiliations = teacher.affiliations || [];
  const current = affiliations.find((item) => item.id === teacher.currentAffiliationId)
    || affiliations.find((item) => item.isCurrent);
  return current;
}

/** Approved subjects come from the server-side active affiliation, never from the request. */
export function approvedResourceSubjects(teacher: TeacherRecord): string[] {
  const affiliation = activeAffiliation(teacher);
  if (!affiliation || (affiliation.status && affiliation.status !== "active") || affiliation.platformContext === true) return [];
  const subjects = Array.isArray(affiliation.subjects) ? affiliation.subjects : [];
  const approved = subjects.length ? subjects : [affiliation.subject];
  return [...new Set(approved.map(text).filter(Boolean))];
}

function ownedCurrentScopeResource(
  teacher: TeacherRecord,
  resource: Record<string, unknown> | undefined,
): resource is Record<string, unknown> {
  if (!resource || resource.teacherId !== teacher.id || text(resource.id) === "") return false;
  return resource.schoolId === teacherResourceScope(teacher) || resource.schoolId == null;
}

function assertAssignable(teacher: TeacherRecord, resource: Record<string, unknown>, subject: string): void {
  if (!ownedCurrentScopeResource(teacher, resource)) throw new Error("资源不存在或不属于当前教师身份");
  if (!approvedResourceSubjects(teacher).includes(subject)) {
    throw new Error("只能归类到当前身份已获批的任教学科");
  }
}

function requiresSubjectSelection(state: AppState, resource: Record<string, unknown>): boolean {
  if (resource.subjectReviewRequired === true) return true;
  return !text(resource.subject) && !inferResourceSubject(state, resource);
}

function sourceHasPendingReview(state: AppState, resource: Record<string, unknown>): boolean {
  if (resource.isExtractCopy !== true || !text(resource.sourceResourceId)) return false;
  return (["examPapers", "lectures"] as const).some((collection) => records(state, collection)
    .some((source) => source.id === resource.sourceResourceId && requiresSubjectSelection(state, source)));
}

/** Pending resources remain discoverable in the existing approved-subject scope until explicitly assigned. */
export function listResourcesRequiringSubjectReview(state: AppState, teacher: TeacherRecord): ResourceSubjectCandidate[] {
  const result: ResourceSubjectCandidate[] = [];
  for (const resourceType of RESOURCE_SUBJECT_TYPES) {
    const collection = COLLECTIONS[resourceType];
    for (const resource of records(state, collection)) {
      if (!ownedCurrentScopeResource(teacher, resource)
        || (!requiresSubjectSelection(state, resource) && !sourceHasPendingReview(state, resource))) continue;
      result.push({
        resourceType,
        resourceId: resource.id as string,
        collection,
        title: text(resource.title) || text(resource.name) || text(resource.stem) || text(resource.fileName) || resource.id as string,
        subject: text(resource.subject) || undefined,
        subjectReviewRequired: true,
        deletedAt: text(resource.deletedAt) || undefined,
      });
    }
  }
  return result.sort((left, right) => left.resourceType.localeCompare(right.resourceType)
    || left.resourceId.localeCompare(right.resourceId));
}

function relatedDocumentRecords(state: AppState, ref: ResourceSubjectRef, resource: Record<string, unknown>): Array<Record<string, unknown>> {
  if (ref.resourceType !== "examPaper" && ref.resourceType !== "lecture") return [resource];
  const collection = COLLECTIONS[ref.resourceType];
  const sourceId = (resource.isExtractCopy === true && text(resource.sourceResourceId)) || text(resource.id);
  return records(state, collection).filter((candidate) => candidate === resource || (
    candidate.teacherId === resource.teacherId && candidate.schoolId === resource.schoolId
    && (candidate.id === sourceId || (candidate.isExtractCopy === true && candidate.sourceResourceId === sourceId))
  ));
}

/**
 * Validate the complete request before changing any collection. The RPC layer
 * persists the draft in one SQL transaction; memory-only stores see the same data.
 */
export function reclassifyResourceSubjects(
  state: AppState,
  teacher: TeacherRecord,
  assignments: readonly ResourceSubjectAssignment[],
): { updated: number; resources: ResourceSubjectAssignment[] } {
  if (!Array.isArray(assignments) || assignments.length === 0 || assignments.length > 200) {
    throw new Error("请选择 1 至 200 个需要归类的资源");
  }
  const requested = new Map<string, { ref: ResourceSubjectRef; resource: Record<string, unknown>; subject: string }>();
  for (const assignment of assignments) {
    const type = resourceType(assignment?.resourceType);
    const resourceId = text(assignment?.resourceId);
    const subject = text(assignment?.subject);
    if (!type || !resourceId || !subject || subject.length > 50) throw new Error("资源或学科参数不合法");
    const key = `${type}:${resourceId}`;
    if (requested.has(key)) throw new Error("同一资源不能重复提交归类");
    const resource = records(state, COLLECTIONS[type]).find((item) => item.id === resourceId);
    if (!resource) throw new Error("资源不存在或已被删除");
    assertAssignable(teacher, resource, subject);
    requested.set(key, { ref: { resourceType: type, resourceId }, resource, subject });
  }

  const updates = new Map<SubjectResourceCollection, Map<string, string>>();
  const affected: ResourceSubjectAssignment[] = [];
  const add = (collection: SubjectResourceCollection, resource: Record<string, unknown>, subject: string, ref: ResourceSubjectRef) => {
    assertAssignable(teacher, resource, subject);
    const byId = updates.get(collection) || new Map<string, string>();
    const previous = byId.get(resource.id as string);
    if (previous && previous !== subject) throw new Error("同源原稿和拆解稿必须归入同一学科");
    if (previous) return;
    byId.set(resource.id as string, subject);
    updates.set(collection, byId);
    affected.push({ ...ref, subject });
  };
  for (const { ref, resource, subject } of requested.values()) {
    for (const related of relatedDocumentRecords(state, ref, resource)) {
      add(COLLECTIONS[ref.resourceType], related, subject, { resourceType: ref.resourceType, resourceId: related.id as string });
    }
  }

  const reviewedAt = new Date().toISOString();
  for (const [collection, byId] of updates) {
    db.write(collection, records(state, collection).map((resource) => {
      const subject = byId.get(resource.id as string);
      if (!subject) return resource;
      const { subjectReviewRequired: _reviewRequired, ...rest } = resource;
      return { ...rest, subject, subjectReviewedAt: reviewedAt };
    }));
  }
  return { updated: affected.length, resources: affected };
}
