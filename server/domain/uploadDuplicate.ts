import {
  findFileNameDuplicates,
  FILE_NAME_SIMILARITY_THRESHOLD,
  FILE_SIZE_SIMILARITY_THRESHOLD,
  VISIBLE_DUPLICATE_MATCH_COUNT,
  type FileNameCandidate,
  type FileNameDuplicateMatch,
  type IncomingFile,
} from "../../src/lib/file-name-duplicate.js";
import { db } from "../runtime-db.js";
import { isSubjectScopedResource, teacherResourceScope } from "../lib/resource-subject.js";
import type { AppState, TeacherRecord } from "../types.js";
import { activeRecords } from "./resource-recycle-bin.js";

/**
 * 上传查重支持的资源库类型。答题卡由试卷/讲义派生，不单独上传。
 */
export type UploadDuplicateResourceType = "examPaper" | "lecture" | "courseware" | "material";

export interface UploadDuplicateCandidate extends FileNameCandidate {
  /** 候选所在资源库。 */
  resourceType: UploadDuplicateResourceType;
}

export type UploadDuplicateMatch = FileNameDuplicateMatch<UploadDuplicateCandidate>;

export interface UploadDuplicateQuery extends IncomingFile {
  resourceType: UploadDuplicateResourceType;
}

export interface UploadDuplicateResult {
  /** 本次查重实际使用的阈值，便于前端展示与排查。 */
  nameThreshold: number;
  sizeThreshold: number;
  /** 默认展示的相似度最高的若干条（默认两个）。 */
  visibleMatches: UploadDuplicateMatch[];
  /** 其余被折叠的相似文件。 */
  collapsedMatches: UploadDuplicateMatch[];
  /** 全部命中，按统一口径排序（visibleMatches + collapsedMatches）。 */
  matches: UploadDuplicateMatch[];
}

interface StoredResource {
  id: string;
  teacherId: string;
  schoolId: string;
  title: string;
  description?: string;
  fileUrl?: string;
  originalFileUrl?: string;
  fileName?: string;
  originalFileName?: string;
  fileSize?: number;
  originalFileSize?: number;
  migratedToMaterial?: boolean;
  updatedAt?: string;
}

const COLLECTIONS: Record<UploadDuplicateResourceType, string> = {
  examPaper: "examPapers",
  lecture: "lectures",
  courseware: "coursewares",
  material: "materials",
};

/** 支持查重的资源库类型列表，供前端与校验共用。 */
export const UPLOAD_DUPLICATE_RESOURCE_TYPES: readonly UploadDuplicateResourceType[] = [
  "examPaper", "lecture", "courseware", "material",
];

function resourceFileUrl(record: StoredResource): string | undefined {
  return record.originalFileUrl || record.fileUrl;
}

function resourceFileName(record: StoredResource): string {
  return record.originalFileName || record.fileName || record.title;
}

function resourceFileSize(record: StoredResource): number | undefined {
  return record.originalFileSize ?? record.fileSize;
}

function readStoredResources(resourceType: UploadDuplicateResourceType): StoredResource[] {
  const records = activeRecords<StoredResource>(COLLECTIONS[resourceType]);
  // 旧版数学媒体已归入素材库，原课件记录仅保留兼容外部引用，不参与查重。
  if (resourceType === "courseware") return records.filter((record) => !record.migratedToMaterial);
  return records;
}

/**
 * 收集某位教师在指定资源库中的可查重候选：
 * 必须在当前身份范围与当前学科内、未进入回收站，且确实带有上传文件。
 */
export function listUploadDuplicateCandidates(
  state: AppState,
  teacher: TeacherRecord,
  resourceType: UploadDuplicateResourceType,
): UploadDuplicateCandidate[] {
  const scope = teacherResourceScope(teacher);
  return readStoredResources(resourceType)
    .filter((record) => record.teacherId === teacher.id
      && record.schoolId === scope
      && Boolean(resourceFileUrl(record))
      && isSubjectScopedResource(state, teacher, record as unknown as Record<string, unknown>))
    .map((record) => ({
      id: record.id,
      resourceType,
      title: record.title,
      fileName: resourceFileName(record),
      description: record.description,
      fileSize: resourceFileSize(record),
      fileUrl: resourceFileUrl(record),
      updatedAt: record.updatedAt,
    }));
}

function currentState(): AppState {
  return { teachers: (db.read("teachers") || []) as TeacherRecord[] } as unknown as AppState;
}

export const uploadDuplicateService = {
  /**
   * 上传查重（#1802）：
   * 只有「文件名相似度 ≥ 80%」且「文件大小接近度 ≥ 90%（min/max）」同时成立才列出；
   * 结果按文件名相似度降序排列，默认只返回相似度最高的两个，其余折叠。
   *
   * 判定、阈值与排序直接复用 src/lib/file-name-duplicate.ts，
   * 与前端弹窗使用同一份实现，保证服务端与前端完全同口径。
   */
  async checkUploadDuplicates(
    query: UploadDuplicateQuery,
    teacher: TeacherRecord,
  ): Promise<UploadDuplicateResult> {
    const candidates = listUploadDuplicateCandidates(currentState(), teacher, query.resourceType);
    const matches = findFileNameDuplicates<UploadDuplicateCandidate>(
      { fileName: query.fileName, fileSize: query.fileSize },
      candidates,
    );
    return {
      nameThreshold: FILE_NAME_SIMILARITY_THRESHOLD,
      sizeThreshold: FILE_SIZE_SIMILARITY_THRESHOLD,
      visibleMatches: matches.slice(0, VISIBLE_DUPLICATE_MATCH_COUNT),
      collapsedMatches: matches.slice(VISIBLE_DUPLICATE_MATCH_COUNT),
      matches,
    };
  },
};
