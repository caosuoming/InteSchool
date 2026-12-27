import { rpcCall } from "./api";

import type { Courseware, CoursewareType, ResourceFilter, ResourcePage, ResourceSemester, ResourceSortKey } from "@/types";

export interface CoursewareInput {
  title: string;
  description?: string;
  chapterIds: string[];
  knowledgePointIds: string[];
  grade: string;
  schoolYear: string;
  semester?: ResourceSemester;
  type: CoursewareType;
  content: string;
  fileUrl?: string;
  fileName?: string;
  fileSize?: number;
  pageCount?: number;
  editorUrl?: string;
  tags: string[];
}

export const coursewareService = {
  async listCoursewares(filter: ResourceFilter = {}): Promise<Courseware[]> {
    return rpcCall("courseware", "listCoursewares", [filter]) as any;
  },

  async listCoursewarePage(filter: ResourceFilter = {}, page = 1, pageSize = 20, sortKey: ResourceSortKey = "updated"): Promise<ResourcePage<Courseware>> {
    return rpcCall("courseware", "listCoursewarePage", [filter, page, pageSize, sortKey, null]);
  },

  async getCourseware(id: string): Promise<Courseware | null> {
    return rpcCall("courseware", "getCourseware", [id]) as any;
  },

  async createCourseware(teacherId: string, schoolId: string, input: CoursewareInput): Promise<Courseware> {
    return rpcCall("courseware", "createCourseware", [teacherId, schoolId, input]) as any;
  },

  async updateCourseware(id: string, patch: Partial<Courseware>): Promise<Courseware> {
    return rpcCall("courseware", "updateCourseware", [id, patch]) as any;
  },

  /** 软删除：课件进入回收站。 */
  async deleteCourseware(id: string): Promise<void> {
    return rpcCall("courseware", "deleteCourseware", [id]) as any;
  },

  async listCoursewareRecycleBin(): Promise<Courseware[]> {
    return rpcCall("courseware", "listCoursewareRecycleBin", []) as any;
  },

  async restoreCourseware(id: string): Promise<Courseware> {
    return rpcCall("courseware", "restoreCourseware", [id]) as any;
  },

  async purgeCourseware(id: string): Promise<void> {
    return rpcCall("courseware", "purgeCourseware", [id]) as any;
  },

  async duplicateCourseware(sourceId: string, newTitle?: string): Promise<Courseware> {
    return rpcCall("courseware", "duplicateCourseware", [sourceId, newTitle]) as any;
  }
};
