import type { Courseware, CoursewareType, ResourceFilter, ResourcePage, ResourceSemester, ResourceSortKey } from "../../src/types/index.js";
import { searchResourcePageInMemory } from "../resource-page.js";
import { projectCoursewareListItem } from "../lib/resource-list-projection.js";
import { db } from "../runtime-db.js";
import { randomUUID } from "node:crypto";
import { delay, genId, maybeThrowError } from "../domain-shared.js";
import { reflectionService } from "./reflection.js";
import { assertResourceCapacity } from "./quota.js";
import { assertMathCoursewareUpload } from "../lib/math-courseware-rules.js";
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

function matchFilter(c: Courseware, filter: ResourceFilter): boolean {
  if (filter.keyword) {
    const kw = filter.keyword.toLowerCase();
    const haystack = `${c.title} ${c.description || ""} ${c.content} ${c.sourceResourceTitle || ""}`.toLowerCase();
    if (!haystack.includes(kw)) return false;
  }
  if (filter.chapterIds?.length) {
    const logic = filter.chapterLogic || "or";
    if (logic === "and") {
      if (!filter.chapterIds.every((ch) => c.chapterIds.includes(ch))) return false;
    } else {
      if (!filter.chapterIds.some((ch) => c.chapterIds.includes(ch))) return false;
    }
  }
  if (filter.knowledgePointIds?.length) {
    const logic = filter.knowledgeLogic || "or";
    if (logic === "and") {
      if (!filter.knowledgePointIds.every((k) => c.knowledgePointIds.includes(k))) return false;
    } else {
      if (!filter.knowledgePointIds.some((k) => c.knowledgePointIds.includes(k))) return false;
    }
  }
  if (filter.thoughtMethodIds?.length) {
    const ids = c.thoughtMethodIds || [];
    if ((filter.methodLogic || "or") === "and") {
      if (!filter.thoughtMethodIds.every((id) => ids.includes(id))) return false;
    } else if (!filter.thoughtMethodIds.some((id) => ids.includes(id))) return false;
  }
  if (filter.errorReasonIds?.length) {
    const ids = c.errorReasonIds || [];
    if ((filter.errorReasonLogic || "or") === "and") {
      if (!filter.errorReasonIds.every((id) => ids.includes(id))) return false;
    } else if (!filter.errorReasonIds.some((id) => ids.includes(id))) return false;
  }
  if (filter.grade && c.grade !== filter.grade) return false;
  if (filter.schoolYear && c.schoolYear !== filter.schoolYear) return false;
  if (filter.semester && (c.semester || "上学期") !== filter.semester) return false;
  if (filter.teacherId && c.teacherId !== filter.teacherId) return false;
  if (filter.schoolId && c.schoolId !== filter.schoolId) return false;
  return true;
}


function normalizeEditorUrl(value?: string): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("在线编辑地址无效");
  }
  if (parsed.protocol !== "https:") throw new Error("在线编辑地址必须使用 HTTPS");
  return parsed.toString();
}

function ensureOnlineAccessToken(courseware: Courseware): Courseware {
  if (!courseware.fileUrl || courseware.onlineAccessToken) return courseware;
  const updated = { ...courseware, onlineAccessToken: randomUUID() };
  db.update("coursewares", (list) => list.map((item) => item.id === courseware.id ? updated : item));
  return updated;
}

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
    await delay(300);
    return activeRecords<Courseware>("coursewares")
      .filter((c) => !c.migratedToMaterial && matchFilter(c, filter))
      .map((item) => projectCoursewareListItem(ensureOnlineAccessToken(item)))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  },

  async listCoursewarePage(
    filter: ResourceFilter = {}, page = 1, pageSize = 20, sortKey: ResourceSortKey = "updated", teacher: TeacherRecord,
  ): Promise<ResourcePage<Courseware>> {
    const indexed = await db.searchResourcePage("coursewares", filter, page, pageSize, sortKey, teacher);
    const result = indexed || searchResourcePageInMemory(
      db.snapshot(), "coursewares", filter, page, pageSize, sortKey, teacher,
    );
    return { ...result, items: result.items.map((item) => ensureOnlineAccessToken(item as Courseware)) } as ResourcePage<Courseware>;
  },

  async getCourseware(id: string): Promise<Courseware | null> {
    await delay(200);
    const courseware = activeRecords<Courseware>("coursewares").find((c) => c.id === id);
    return courseware ? ensureOnlineAccessToken(courseware) : null;
  },

  async createCourseware(
    teacherId: string,
    schoolId: string,
    input: CoursewareInput,
  ): Promise<Courseware> {
    await delay(400);
    maybeThrowError();
    assertResourceCapacity(teacherId, "courseware");
    const subject = db.read("teachers").find((teacher) => teacher.id === teacherId)?.subject;
    assertMathCoursewareUpload(subject, input.type, input.fileUrl, input.fileName);
    const now = new Date().toISOString();
    const courseware: Courseware = {
      id: genId("cw"),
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
      fileUrl: input.fileUrl,
      fileName: input.fileName,
      fileSize: input.fileSize,
      pageCount: input.pageCount && input.pageCount > 0
        ? Math.min(Math.floor(input.pageCount), 500)
        : undefined,
      onlineAccessToken: input.fileUrl ? randomUUID() : undefined,
      editorUrl: normalizeEditorUrl(input.editorUrl),
      tags: input.tags,
      createdAt: now,
      updatedAt: now,
    };
    db.update("coursewares", (list) => [courseware, ...list]);
    return courseware;
  },

  async updateCourseware(id: string, patch: Partial<Courseware>): Promise<Courseware> {
    await delay(300);
    maybeThrowError();
    let updated: Courseware | null = null;
    const normalizedPatch = Object.prototype.hasOwnProperty.call(patch, "editorUrl")
      ? { ...patch, editorUrl: normalizeEditorUrl(patch.editorUrl) }
      : patch;
    db.update("coursewares", (list) =>
      list.map((c) => {
        if (c.id === id) {
          if (normalizedPatch.fileUrl !== undefined || normalizedPatch.fileName !== undefined || normalizedPatch.type !== undefined) {
            const subject = db.read("teachers").find((teacher) => teacher.id === c.teacherId)?.subject;
            assertMathCoursewareUpload(subject, normalizedPatch.type || c.type,
              normalizedPatch.fileUrl === undefined ? c.fileUrl : normalizedPatch.fileUrl,
              normalizedPatch.fileName === undefined ? c.fileName : normalizedPatch.fileName);
          }
          const nextFileUrl = normalizedPatch.fileUrl === undefined ? c.fileUrl : normalizedPatch.fileUrl;
          updated = {
            ...c,
            ...normalizedPatch,
            onlineAccessToken: nextFileUrl
              ? normalizedPatch.onlineAccessToken || c.onlineAccessToken || randomUUID()
              : undefined,
            updatedAt: new Date().toISOString(),
          };
          return updated;
        }
        return c;
      }),
    );
    if (!updated) throw new Error("课件不存在");
    if (updated.lessonCoursewareId) {
      const linkedCourseware = updated;
      db.update("lessonCoursewares", (list) => list.map((lesson) => (
        lesson.id === linkedCourseware.lessonCoursewareId
          ? {
            ...lesson,
            title: linkedCourseware.title,
            description: linkedCourseware.description,
            chapterIds: linkedCourseware.chapterIds,
            knowledgePointIds: linkedCourseware.knowledgePointIds,
            grade: linkedCourseware.grade,
            schoolYear: linkedCourseware.schoolYear,
            semester: linkedCourseware.semester || "上学期",
            updatedAt: linkedCourseware.updatedAt,
          }
          : lesson
      )));
    }
    return updated;
  },

  /** 软删除：课件进入回收站，保留内容与归属，可撤销删除。 */
  async deleteCourseware(id: string): Promise<void> {
    await delay(200);
    moveToRecycleBin<Courseware>("coursewares", id, new Date().toISOString());
  },

  /** 回收站列表：仅包含已进入回收站的课件。 */
  async listCoursewareRecycleBin(teacher: TeacherRecord): Promise<Courseware[]> {
    await delay(80);
    return trashedRecords<Courseware>("coursewares")
      .filter((courseware) => courseware.teacherId === teacher.id && !courseware.migratedToMaterial);
  },

  /** 撤销删除：课件回到原来的分类、专辑与目录位置。 */
  async restoreCourseware(id: string, teacher: TeacherRecord): Promise<Courseware> {
    await delay(120);
    const trashed = findTrashedRecord<Courseware>("coursewares", id);
    if (!trashed) throw new Error("回收站中不存在该课件");
    assertResourceOwner(trashed, teacher, "无权撤销删除其他教师的课件");
    return restoreFromRecycleBin<Courseware>("coursewares", id, new Date().toISOString());
  },

  /** 彻底删除：物理移除课件并清理关联引用，不可恢复。 */
  async purgeCourseware(id: string, teacher: TeacherRecord): Promise<void> {
    await delay(200);
    const trashed = findTrashedRecord<Courseware>("coursewares", id);
    if (!trashed) throw new Error("回收站中不存在该课件");
    assertResourceOwner(trashed, teacher, "无权彻底删除其他教师的课件");
    detachResourceReferences("courseware", id, new Date().toISOString());
    removeRecord("coursewares", id);
  },

  /**
   * 创建副本：复制课件，并复制关联的课后反思
   */
  async duplicateCourseware(
    sourceId: string,
    newTitle?: string,
  ): Promise<Courseware> {
    await delay(400);
    maybeThrowError();
    const source = activeRecords<Courseware>("coursewares").find((c) => c.id === sourceId);
    if (!source) throw new Error("原课件不存在");
    if (source.migratedToMaterial) throw new Error("该资源已归入素材库");
    assertResourceCapacity(source.teacherId, "courseware");
    const now = new Date().toISOString();
    const duplicated: Courseware = {
      ...source,
      id: genId("cw"),
      title: newTitle || `${source.title}（副本）`,
      lessonCoursewareId: undefined,
      sourceResourceType: undefined,
      sourceResourceId: undefined,
      sourceResourceTitle: undefined,
      onlineAccessToken: source.fileUrl ? randomUUID() : undefined,
      createdAt: now,
      updatedAt: now,
    };
    db.update("coursewares", (list) => [duplicated, ...list]);
    // 复制关联反思
    await reflectionService.copyToTarget(
      source.teacherId,
      source.schoolId,
      source.id,
      duplicated.id,
    );
    return duplicated;
  },
};
