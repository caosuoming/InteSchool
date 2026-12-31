import { rpcCall } from "./api";

export type ResourceSubjectType = "question" | "examPaper" | "lecture" | "courseware" | "material" | "resourceFolder" | "basket";
export interface ResourceSubjectAssignment {
  resourceType: ResourceSubjectType;
  resourceId: string;
  subject: string;
}
export interface ResourceSubjectCandidate {
  resourceType: ResourceSubjectType;
  resourceId: string;
  title: string;
  subject?: string;
  subjectReviewRequired: boolean;
  deletedAt?: string;
}

export const resourceReclassificationService = {
  async listPending(page = 1): Promise<{ items: ResourceSubjectCandidate[]; total: number; page: number; pageSize: number; approvedSubjects: string[] }> {
    return rpcCall("resourceReclassification", "listPending", [page, null]);
  },
  async assignSubjects(assignments: ResourceSubjectAssignment[]): Promise<{ updated: number; resources: ResourceSubjectAssignment[] }> {
    const result = await rpcCall<{ updated: number; resources: ResourceSubjectAssignment[] }>("resourceReclassification", "assignSubjects", [assignments, null]);
    window.dispatchEvent(new Event("inteschool:resources-reclassified"));
    return result;
  },
};
