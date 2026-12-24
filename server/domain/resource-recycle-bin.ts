import type { TeacherRecord } from "../types.js";
import { db } from "../runtime-db.js";

/**
 * 支持回收站的资源库类型：试卷库、讲义库、课件库、素材库。
 * 题卡库由试卷/讲义的答题卡派生，随源文档一起进入回收站。
 */
export type RecyclableResourceType = "examPaper" | "lecture" | "courseware" | "material";

/**
 * 历史数据没有 deletedAt 字段，一律视为未删除。
 * 只有显式写入的 ISO 字符串才表示资源已进入回收站。
 */
export function isTrashed(record: unknown): boolean {
  if (!record || typeof record !== "object") return false;
  const deletedAt = (record as { deletedAt?: unknown }).deletedAt;
  return typeof deletedAt === "string" && deletedAt.length > 0;
}

function readCollection<T>(collection: string): T[] {
  const records = db.read(collection);
  return Array.isArray(records) ? records as T[] : [];
}

/** 未进入回收站的资源；所有正常业务读取都应使用它。 */
export function activeRecords<T>(collection: string): T[] {
  return readCollection<T>(collection).filter((record) => !isTrashed(record));
}

/** 回收站中的资源，按删除时间倒序。 */
export function trashedRecords<T extends { deletedAt?: string }>(collection: string): T[] {
  return readCollection<T>(collection)
    .filter((record) => isTrashed(record))
    .sort((left, right) => String(right.deletedAt || "").localeCompare(String(left.deletedAt || "")));
}

export function findTrashedRecord<T extends { id: string }>(collection: string, id: string): T | undefined {
  return readCollection<T>(collection).find((record) => record.id === id && isTrashed(record));
}

/** 回收站操作只能由资源所有者执行。 */
export function assertResourceOwner(
  record: { teacherId?: string },
  teacher: TeacherRecord | undefined,
  message: string,
): void {
  if (!teacher || record.teacherId !== teacher.id) throw new Error(message);
}

function updateCollection(collection: string, updater: <T>(records: T[]) => T[]): void {
  const current = db.read(collection);
  if (!Array.isArray(current)) return;
  db.update(collection, (records: unknown[]) => updater(records));
}

/** 软删除：仅写入 deletedAt，保留资源内容、专辑归属与目录关联，便于撤销删除。 */
export function moveToRecycleBin<T extends { id: string }>(collection: string, id: string, now: string): T {
  const record = activeRecords<T>(collection).find((entry) => entry.id === id);
  if (!record) throw new Error("资源不存在或已在回收站中");
  let trashed: T | null = null;
  updateCollection(collection, <R>(records: R[]) => records.map((entry) => {
    const candidate = entry as unknown as T;
    if (candidate.id !== id) return entry;
    trashed = { ...candidate, deletedAt: now, updatedAt: now } as T;
    return trashed as unknown as R;
  }));
  if (!trashed) throw new Error("资源不存在或已在回收站中");
  return trashed;
}

/** 撤销删除：清除 deletedAt，资源回到原来的分类、专辑与目录位置。 */
export function restoreFromRecycleBin<T extends { id: string }>(collection: string, id: string, now: string): T {
  const record = findTrashedRecord<T>(collection, id);
  if (!record) throw new Error("回收站中不存在该资源");
  let restored: T | null = null;
  updateCollection(collection, <R>(records: R[]) => records.map((entry) => {
    const candidate = entry as unknown as T & { deletedAt?: string };
    if (candidate.id !== id) return entry;
    const { deletedAt: _deletedAt, ...rest } = candidate;
    restored = { ...(rest as unknown as T), updatedAt: now };
    return restored as unknown as R;
  }));
  if (!restored) throw new Error("回收站中不存在该资源");
  return restored;
}

/** 彻底删除：物理移除记录。调用方需先完成引用清理。 */
export function removeRecord(collection: string, id: string): void {
  updateCollection(collection, <R>(records: R[]) => records.filter((entry) => (entry as { id?: string }).id !== id));
}

/**
 * 彻底删除后清理仍指向该资源的引用，避免专辑、反思、课堂作业与课件库留下悬空 ID。
 * 备课任务保留原样：协作任务本身不应因文档被彻底删除而静默丢失。
 */
export function detachResourceReferences(
  resourceType: RecyclableResourceType,
  id: string,
  now: string,
): void {
  updateCollection("resourceFolders", <R>(records: R[]) => records.map((entry) => {
    const folder = entry as unknown as { resourceIds?: string[]; updatedAt?: string };
    if (!Array.isArray(folder.resourceIds) || !folder.resourceIds.includes(id)) return entry;
    return {
      ...folder,
      resourceIds: folder.resourceIds.filter((resourceId) => resourceId !== id),
      updatedAt: now,
    } as unknown as R;
  }));

  updateCollection("reflections", <R>(records: R[]) => records.filter((entry) => {
    const reflection = entry as unknown as { targetId?: string; targetType?: string };
    return !(reflection.targetId === id && reflection.targetType === resourceType);
  }));

  if (resourceType === "examPaper") {
    updateCollection("classroomHomeworks", <R>(records: R[]) => records.map((entry) => {
      const homework = entry as unknown as { examPaperIds?: string[]; updatedAt?: string };
      if (!Array.isArray(homework.examPaperIds) || !homework.examPaperIds.includes(id)) return entry;
      return {
        ...homework,
        examPaperIds: homework.examPaperIds.filter((paperId) => paperId !== id),
        updatedAt: now,
      } as unknown as R;
    }));
    updateCollection("thirdPartyCards", <R>(records: R[]) => records.map((entry) => {
      const card = entry as unknown as { paperId?: string };
      return card.paperId === id ? { ...card, paperId: undefined } as unknown as R : entry;
    }));
  }

  if (resourceType === "courseware") {
    updateCollection("lessonCoursewares", <R>(records: R[]) => records.map((entry) => {
      const lesson = entry as unknown as { libraryCoursewareId?: string };
      return lesson.libraryCoursewareId === id
        ? { ...lesson, libraryCoursewareId: undefined } as unknown as R
        : entry;
    }));
  }
}
