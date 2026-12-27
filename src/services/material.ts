import { rpcCall } from "./api";

import type {
  Material,
  ResourcePage,
  ResourceSortKey,
  MaterialType,
  QuestionVideoReference,
  ResourceFilter,
  ResourceSemester,
} from "@/types";

export interface MaterialInput {
  title: string;
  description?: string;
  chapterIds: string[];
  knowledgePointIds: string[];
  grade: string;
  schoolYear: string;
  semester?: ResourceSemester;
  type: MaterialType;
  content: string;
  fileUrl?: string;
  fileName?: string;
  fileSize?: number;
  explanationVideo?: QuestionVideoReference | null;
  tags: string[];
}

export const materialService = {
  async listMaterials(filter: ResourceFilter = {}): Promise<Material[]> {
    return rpcCall("material", "listMaterials", [filter]) as any;
  },

  async listMaterialPage(filter: ResourceFilter = {}, page = 1, pageSize = 20, sortKey: ResourceSortKey = "updated"): Promise<ResourcePage<Material>> {
    return rpcCall("material", "listMaterialPage", [filter, page, pageSize, sortKey, null]);
  },

  async getMaterial(id: string): Promise<Material | null> {
    return rpcCall("material", "getMaterial", [id]) as any;
  },

  async createMaterial(teacherId: string, schoolId: string, input: MaterialInput): Promise<Material> {
    return rpcCall("material", "createMaterial", [teacherId, schoolId, input]) as any;
  },

  async updateMaterial(id: string, patch: Partial<Material>): Promise<Material> {
    return rpcCall("material", "updateMaterial", [id, patch]) as any;
  },

  /** 软删除：素材进入回收站。 */
  async deleteMaterial(id: string): Promise<void> {
    return rpcCall("material", "deleteMaterial", [id]) as any;
  },

  async listMaterialRecycleBin(): Promise<Material[]> {
    return rpcCall("material", "listMaterialRecycleBin", []) as any;
  },

  async restoreMaterial(id: string): Promise<Material> {
    return rpcCall("material", "restoreMaterial", [id]) as any;
  },

  async purgeMaterial(id: string): Promise<void> {
    return rpcCall("material", "purgeMaterial", [id]) as any;
  },

  async checkKnowledgeBlockDuplicate(title: string, content: string, schoolId?: string): Promise<Material[]> {
    return rpcCall("material", "checkKnowledgeBlockDuplicate", [title, content, schoolId]) as any;
  }
};
