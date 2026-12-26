import { rpcCall } from "./api";
import { clearResourceCache } from "@/lib/resource-cache";

async function mutateDirectory(method: string, args: unknown[]): Promise<unknown> {
  const result = await rpcCall("knowledge", method, args);
  clearResourceCache("question-directory");
  clearResourceCache("question");
  return result;
}

import type {
  Chapter,
  DirectoryCatalog,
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
  TreeNode,
  TreeNodeType,
} from "@/types";

export const knowledgeService = {
  async listChapters(schoolId: string): Promise<Chapter[]> {
    return rpcCall("knowledge", "listChapters", [schoolId]) as any;
  },

  async listKnowledgePoints(schoolId: string): Promise<KnowledgePoint[]> {
    return rpcCall("knowledge", "listKnowledgePoints", [schoolId]) as any;
  },

  async listThoughtMethods(schoolId: string): Promise<ThoughtMethod[]> {
    return rpcCall("knowledge", "listThoughtMethods", [schoolId]) as any;
  },

  async getMethodTree(schoolId: string, includeCounts = false): Promise<TreeNode> {
    return rpcCall("knowledge", "getMethodTree", [schoolId, includeCounts]) as any;
  },

  async listErrorReasons(schoolId: string): Promise<ErrorReason[]> {
    return rpcCall("knowledge", "listErrorReasons", [schoolId]) as any;
  },

  async getErrorReasonTree(schoolId: string, includeCounts = false): Promise<TreeNode> {
    return rpcCall("knowledge", "getErrorReasonTree", [schoolId, includeCounts]) as any;
  },

  async addErrorReason(schoolId: string, parentId: string | null, name: string): Promise<ErrorReason> {
    return mutateDirectory("addErrorReason", [schoolId, parentId, name]) as any;
  },

  async addThoughtMethod(schoolId: string, parentId: string | null, name: string): Promise<ThoughtMethod> {
    return mutateDirectory("addThoughtMethod", [schoolId, parentId, name]) as any;
  },

  async getAliasIds(knowledgePointId: string, schoolId: string): Promise<string[]> {
    return rpcCall("knowledge", "getAliasIds", [knowledgePointId, schoolId]);
  },

  async getChapterTree(schoolId: string, includeCounts = false): Promise<TreeNode> {
    return rpcCall("knowledge", "getChapterTree", [schoolId, includeCounts]) as any;
  },

  async getKnowledgeTree(schoolId: string, includeCounts = false): Promise<TreeNode> {
    return rpcCall("knowledge", "getKnowledgeTree", [schoolId, includeCounts]) as any;
  },

  async listDirectoryCatalogs(teacherId: string, type: TreeNodeType): Promise<DirectoryCatalogSummary[]> {
    return rpcCall("knowledge", "listDirectoryCatalogs", [teacherId, type]) as any;
  },

  async getDirectoryCatalog(teacherId: string, catalogId: string): Promise<DirectoryCatalog> {
    return rpcCall("knowledge", "getDirectoryCatalog", [teacherId, catalogId]) as any;
  },

  async createDirectoryCatalog(
    teacherId: string,
    type: TreeNodeType,
    name: string,
  ): Promise<DirectoryCatalogSummary> {
    return mutateDirectory("createDirectoryCatalog", [teacherId, type, name]) as any;
  },

  async renameDirectoryCatalog(
    teacherId: string,
    catalogId: string,
    name: string,
  ): Promise<DirectoryCatalogSummary> {
    return mutateDirectory("renameDirectoryCatalog", [teacherId, catalogId, name]) as any;
  },

  async listDirectoryNodeAssociations(
    teacherId: string,
    type: TreeNodeType,
  ): Promise<DirectoryNodeAssociation[]> {
    return rpcCall("knowledge", "listDirectoryNodeAssociations", [teacherId, type]) as any;
  },

  async createDirectoryNodeAssociation(
    teacherId: string,
    sourceCatalogId: string,
    sourceNodeId: string,
    targetCatalogId: string,
    targetNodeId: string,
  ): Promise<DirectoryNodeAssociation> {
    return mutateDirectory("createDirectoryNodeAssociation", [
      teacherId,
      sourceCatalogId,
      sourceNodeId,
      targetCatalogId,
      targetNodeId,
    ]) as any;
  },

  async deleteDirectoryNodeAssociation(
    teacherId: string,
    associationId: string,
  ): Promise<void> {
    return mutateDirectory("deleteDirectoryNodeAssociation", [teacherId, associationId]) as any;
  },

  async listDirectoryDonations(teacherId: string, type: TreeNodeType): Promise<DirectoryDonation[]> {
    return rpcCall("knowledge", "listDirectoryDonations", [teacherId, type]) as any;
  },

  async donateDirectory(teacherId: string, type: TreeNodeType): Promise<DirectoryDonationUpsertResult> {
    return mutateDirectory("donateDirectory", [teacherId, type]) as any;
  },

  async acceptDirectoryDonation(
    teacherId: string,
    donationId: string,
    mode: DirectoryDonationAcceptMode,
  ): Promise<DirectoryCatalogSummary> {
    return mutateDirectory("acceptDirectoryDonation", [teacherId, donationId, mode]) as any;
  },

  async activateDirectoryCatalog(teacherId: string, catalogId: string): Promise<DirectoryCatalogSummary> {
    return mutateDirectory("activateDirectoryCatalog", [teacherId, catalogId]) as any;
  },

  async addChapter(schoolId: string, parentId: string | null, name: string): Promise<Chapter> {
    return mutateDirectory("addChapter", [schoolId, parentId, name]) as any;
  },

  async addKnowledgePoint(schoolId: string, parentId: string | null, name: string, questionCount: number = 0): Promise<KnowledgePoint> {
    return mutateDirectory("addKnowledgePoint", [schoolId, parentId, name, questionCount]) as any;
  },

  async getChapterPath(chapterId: string): Promise<string> {
    return rpcCall("knowledge", "getChapterPath", [chapterId]);
  },

  async getKnowledgePath(knowledgeId: string): Promise<string> {
    return rpcCall("knowledge", "getKnowledgePath", [knowledgeId]);
  },

  async setNodePrerequisites(
    teacherId: string,
    type: PrerequisiteNodeType,
    nodeId: string,
    prerequisites: NodePrerequisite[],
  ): Promise<void> {
    return mutateDirectory("setNodePrerequisites", [teacherId, type, nodeId, prerequisites]) as any;
  },

  async renameNode(id: string, type: TreeNodeType, newName: string): Promise<void> {
    return mutateDirectory("renameNode", [id, type, newName]) as any;
  },

  async deleteNode(id: string, type: TreeNodeType): Promise<void> {
    return mutateDirectory("deleteNode", [id, type]) as any;
  },

  async mergeNodes(sourceId: string, targetId: string, type: TreeNodeType): Promise<void> {
    return mutateDirectory("mergeNodes", [sourceId, targetId, type]) as any;
  },

  async moveNode(id: string, type: TreeNodeType, newParentId: string | null): Promise<void> {
    return mutateDirectory("moveNode", [id, type, newParentId]) as any;
  },

  async reorderSiblings(ids: string[], type: TreeNodeType): Promise<void> {
    return mutateDirectory("reorderSiblings", [ids, type]) as any;
  }
};
