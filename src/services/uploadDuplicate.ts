import { rpcCall } from "./api";
import type { FileNameDuplicateMatch } from "@/lib/file-name-duplicate";

/** 上传查重支持的资源库类型，与服务端 uploadDuplicate 保持一致。 */
export type UploadDuplicateResourceType = "examPaper" | "lecture" | "courseware" | "material";

export interface UploadDuplicateCandidate {
  id: string;
  resourceType: UploadDuplicateResourceType;
  title: string;
  fileName?: string;
  description?: string;
  fileSize?: number;
  fileUrl?: string;
  updatedAt?: string;
}

export type UploadDuplicateMatch = FileNameDuplicateMatch<UploadDuplicateCandidate>;

export interface UploadDuplicateResult {
  /** 本次查重实际使用的文件名相似度下限（默认 0.8）。 */
  nameThreshold: number;
  /** 本次查重实际使用的文件大小接近度下限（默认 0.9）。 */
  sizeThreshold: number;
  /** 默认展示的相似度最高的两个。 */
  visibleMatches: UploadDuplicateMatch[];
  /** 其余被折叠的相似文件。 */
  collapsedMatches: UploadDuplicateMatch[];
  /** 全部命中，按统一口径排序。 */
  matches: UploadDuplicateMatch[];
}

export const uploadDuplicateService = {
  /**
   * 上传前查重：服务端按「文件名相似度 ≥ 80% 且 文件大小接近度 ≥ 90%」筛选，
   * 并返回相似度最高的两个（其余折叠）。
   */
  async checkUploadDuplicates(query: {
    resourceType: UploadDuplicateResourceType;
    fileName: string;
    fileSize?: number;
  }): Promise<UploadDuplicateResult> {
    return rpcCall("uploadDuplicate", "checkUploadDuplicates", [query, null]) as Promise<UploadDuplicateResult>;
  },
};
