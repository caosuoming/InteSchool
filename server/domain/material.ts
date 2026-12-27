import type {
  Material,
  MaterialType,
  QuestionVideoReference,
  ResourceFilter,
  ResourcePage,
  ResourceSemester,
  ResourceSortKey,
} from "../../src/types/index.js";
import { db } from "../runtime-db.js";
import { delay, genId, maybeThrowError } from "../domain-shared.js";
import { assertResourceCapacity } from "./quota.js";
import { searchResourcePageInMemory } from "../resource-page.js";
import type { TeacherRecord } from "../types.js";
import {
  activeRecords,
  assertResourceOwner,
  detachResourceReferences,
  findTrashedRecord,
  moveToRecycleBin,
  removeRecord,
  restoreFromRecycleBin,
  trashedRecords,
} from "./resource-recycle-bin.js";

function matchFilter(m: Material, filter: ResourceFilter): boolean {
  if (filter.keyword) {
    const kw = filter.keyword.toLowerCase();
    const haystack = `${m.title} ${m.description || ""} ${m.content}`.toLowerCase();
    if (!haystack.includes(kw)) return false;
  }
  if (filter.ids?.length && !filter.ids.includes(m.id)) return false;
  if (filter.chapterIds?.length) {
    const logic = filter.chapterLogic || "or";
    if (logic === "and") {
      if (!filter.chapterIds.every((c) => m.chapterIds.includes(c))) return false;
    } else {
      if (!filter.chapterIds.some((c) => m.chapterIds.includes(c))) return false;
    }
  }
  if (filter.knowledgePointIds?.length) {
    const logic = filter.knowledgeLogic || "or";
    if (logic === "and") {
      if (!filter.knowledgePointIds.every((k) => m.knowledgePointIds.includes(k))) return false;
    } else {
      if (!filter.knowledgePointIds.some((k) => m.knowledgePointIds.includes(k))) return false;
    }
  }
  if (filter.thoughtMethodIds?.length) {
    const ids = m.thoughtMethodIds || [];
    if ((filter.methodLogic || "or") === "and") {
      if (!filter.thoughtMethodIds.every((id) => ids.includes(id))) return false;
    } else if (!filter.thoughtMethodIds.some((id) => ids.includes(id))) return false;
  }
  if (filter.errorReasonIds?.length) {
    const ids = m.errorReasonIds || [];
    if ((filter.errorReasonLogic || "or") === "and") {
      if (!filter.errorReasonIds.every((id) => ids.includes(id))) return false;
    } else if (!filter.errorReasonIds.some((id) => ids.includes(id))) return false;
  }
  if (filter.grade && m.grade !== filter.grade) return false;
  if (filter.schoolYear && m.schoolYear !== filter.schoolYear) return false;
  if (filter.semester && (m.semester || "上学期") !== filter.semester) return false;
  if (filter.teacherId && m.teacherId !== filter.teacherId) return false;
  if (filter.schoolId && m.schoolId !== filter.schoolId) return false;
  return true;
}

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
  inlineAnswers?: string[];
  fileUrl?: string;
  fileName?: string;
  fileSize?: number;
  explanationVideo?: QuestionVideoReference | null;
  tags: string[];
}

/** 数学实验素材的 content 上限（序列化后的 2D/3D 文档 JSON）。 */
export const MATH_LAB_CONTENT_LIMIT = 2_000_000;
/** 当前支持的数学实验快照版本号上限，与前端 MATH_LAB_EXPERIMENT_VERSION 保持一致。 */
export const MATH_LAB_VERSION_LIMIT = 1;

/**
 * 校验数学实验素材内容：必须是可解析的实验快照（kind=mathLab、version 合法、
 * 两个维度的 objects 均为数组），且序列化体积不超过上限。
 * 详细字段清洗由前端 src/lib/math-lab-material.ts 负责，服务端只做安全边界校验。
 */
export function assertMathLabContent(content: unknown): void {
  if (typeof content !== "string" || content.length === 0) {
    throw new Error("数学实验素材缺少实验内容");
  }
  if (content.length > MATH_LAB_CONTENT_LIMIT) {
    throw new Error("数学实验素材内容过大，请减少对象数量");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("数学实验素材内容不合法");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("数学实验素材内容不合法");
  }
  const snapshot = parsed as Record<string, unknown>;
  const version = snapshot.version;
  if (snapshot.kind !== "mathLab"
    || typeof version !== "number" || !Number.isFinite(version) || version < 1 || version > MATH_LAB_VERSION_LIMIT) {
    throw new Error("数学实验素材内容不合法");
  }
  const dimension = (value: unknown) => Boolean(value) && typeof value === "object"
    && Array.isArray((value as { objects?: unknown }).objects);
  if (!dimension(snapshot.geometry2d) || !dimension(snapshot.geometry3d)) {
    throw new Error("数学实验素材内容不合法");
  }
}

export const materialService = {
  async listMaterials(filter: ResourceFilter = {}): Promise<Material[]> {
    await delay(300);
    return activeRecords<Material>("materials")
      .filter((m) => matchFilter(m, filter))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  },

  async listMaterialPage(
    filter: ResourceFilter = {}, page = 1, pageSize = 20, sortKey: ResourceSortKey = "updated", teacher: TeacherRecord,
  ): Promise<ResourcePage<Material>> {
    const indexed = await db.searchResourcePage("materials", filter, page, pageSize, sortKey, teacher);
    return (indexed || searchResourcePageInMemory(
      db.snapshot(), "materials", filter, page, pageSize, sortKey, teacher,
    )) as ResourcePage<Material>;
  },

  async getMaterial(id: string): Promise<Material | null> {
    await delay(200);
    return activeRecords<Material>("materials").find((m) => m.id === id) || null;
  },

  async createMaterial(
    teacherId: string,
    schoolId: string,
    input: MaterialInput,
  ): Promise<Material> {
    await delay(400);
    maybeThrowError();
    assertResourceCapacity(teacherId, "material");
    if (input.type === "mathLab") assertMathLabContent(input.content);
    const now = new Date().toISOString();
    const material: Material = {
      id: genId("mat"),
      teacherId,
      schoolId,
      title: input.title,
      description: input.description,
      chapterIds: input.chapterIds,
      knowledgePointIds: input.knowledgePointIds,
      grade: input.grade,
      schoolYear: input.schoolYear,
      semester: input.semester || "上学期",
      type: input.type,
      content: input.content,
      inlineAnswers: input.inlineAnswers,
      fileUrl: input.fileUrl,
      fileName: input.fileName,
      fileSize: input.fileSize,
      explanationVideo: input.explanationVideo ? { ...input.explanationVideo } : null,
      tags: input.tags,
      duplicateHash: input.type === "knowledgeBlock"
        ? computeKnowledgeHash(input.title, input.content)
        : undefined,
      createdAt: now,
      updatedAt: now,
    };
    db.update("materials", (list) => [material, ...list]);
    return material;
  },

  async updateMaterial(id: string, patch: Partial<Material>): Promise<Material> {
    await delay(300);
    maybeThrowError();
    let updated: Material | null = null;
    db.update("materials", (list) =>
      list.map((m) => {
        if (m.id === id) {
          const nextType = patch.type ?? m.type;
          if (nextType === "mathLab" && (patch.content !== undefined || m.type !== "mathLab")) {
            assertMathLabContent(patch.content ?? m.content);
          }
          updated = {
            ...m,
            ...patch,
            updatedAt: new Date().toISOString(),
          };
          return updated;
        }
        return m;
      }),
    );
    if (!updated) throw new Error("素材不存在");
    return updated;
  },

  /** 软删除：素材进入回收站，保留内容与归属，可撤销删除。 */
  async deleteMaterial(id: string): Promise<void> {
    await delay(200);
    moveToRecycleBin<Material>("materials", id, new Date().toISOString());
  },

  /** 回收站列表：仅包含已进入回收站的素材。 */
  async listMaterialRecycleBin(teacher: TeacherRecord): Promise<Material[]> {
    await delay(80);
    return trashedRecords<Material>("materials")
      .filter((material) => material.teacherId === teacher.id);
  },

  /** 撤销删除：素材回到原来的分类与目录位置。 */
  async restoreMaterial(id: string, teacher: TeacherRecord): Promise<Material> {
    await delay(120);
    const trashed = findTrashedRecord<Material>("materials", id);
    if (!trashed) throw new Error("回收站中不存在该素材");
    assertResourceOwner(trashed, teacher, "无权撤销删除其他教师的素材");
    return restoreFromRecycleBin<Material>("materials", id, new Date().toISOString());
  },

  /** 彻底删除：物理移除素材并清理关联引用，不可恢复。 */
  async purgeMaterial(id: string, teacher: TeacherRecord): Promise<void> {
    await delay(200);
    const trashed = findTrashedRecord<Material>("materials", id);
    if (!trashed) throw new Error("回收站中不存在该素材");
    assertResourceOwner(trashed, teacher, "无权彻底删除其他教师的素材");
    detachResourceReferences("material", id, new Date().toISOString());
    removeRecord("materials", id);
  },

  /**
   * 知识块查重：基于标题+内容计算哈希
   */
  async checkKnowledgeBlockDuplicate(
    title: string,
    content: string,
    schoolId?: string,
  ): Promise<Material[]> {
    const hash = computeKnowledgeHash(title, content);
    return activeRecords<Material>("materials")
      .filter((m) => {
        if (m.type !== "knowledgeBlock") return false;
        if (m.duplicateHash !== hash) return false;
        if (schoolId && m.schoolId !== schoolId) return false;
        return true;
      });
  },
};

function computeKnowledgeHash(title: string, content: string): string {
  const normalized = `${title.trim().toLowerCase()}|${content.trim().toLowerCase()}`;
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    const char = normalized.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  return `kh_${Math.abs(hash).toString(36)}`;
}
