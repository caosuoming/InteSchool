import type {
  AnswerSheetSnapshot,
  AnswerSheetLayoutSnapshot,
  ExamPaper,
  ExtractedDocumentBlock,
  Lecture,
  LectureColumnTemplate,
  LectureColumnTemplateItem,
  LectureFilter,
  DashboardLectureSummary,
  LectureSection,
  ResourcePage,
  ResourceSemester,
  ResourceSortKey,
} from "../../src/types/index.js";
import { db } from "../runtime-db.js";
import type { TeacherRecord } from "../types.js";
import { resourceSubject, selectedSubject } from "../lib/resource-subject.js";
import { delay, genId, maybeThrowError } from "../domain-shared.js";
import { questionService, recordQuestionUsage } from "./question.js";
import { reflectionService } from "./reflection.js";
import { schoolBackupService } from "./schoolBackup.js";
import { classService } from "./class.js";
import { answerSheetInvalidationPatch, hasDocumentAnswerRecords, withUsagePublishedAnswerSheet, sanitizeLecturePatch } from "./document-resource-lock.js";
import { assertResourceCapacity } from "./quota.js";
import { generateAnswerSheetCover } from "./answer-sheet-cover.js";
import {
  assertAnswerSheetEditable,
  captureAnswerSheetSnapshot,
  isAnswerSheetFrozen,
  isCurrentAnswerSheetRevision,
  listAnswerSheetSnapshots,
  markAnswerSheetSnapshotRevoked,
  resolveAnswerSheetSnapshot,
  rotateAnswerSheetRevisionId,
} from "./answer-sheet-snapshot.js";
import { moveLectureToExamPaper } from "./document-library-move.js";
import { lectureKnowledgePointIds } from "./document-knowledge.js";
import { getLectureAnnotationSummary } from "./document-annotation-summary.js";
import { searchResourcePageInMemory } from "../resource-page.js";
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

function collectQuestionIds(sections: LectureSection[]): string[] {
  const ids: string[] = [];
  for (const section of sections) {
    if (section.questionId) ids.push(section.questionId);
    if (section.children.length > 0) ids.push(...collectQuestionIds(section.children));
  }
  return ids;
}

function copyLectureSections(sections: LectureSection[]): LectureSection[] {
  return sections.map((section) => ({
    ...section,
    id: genId("sec"),
    children: copyLectureSections(section.children || []),
  }));
}

/**
 * Extracted documents keep their original order as a flat sequence where a
 * chapter/group heading is followed by its text, knowledge blocks and
 * questions. Once such a document becomes an authored copy, the editor uses
 * chapter.children as the canonical editable structure, so restore that
 * hierarchy while preserving any leading content that has no chapter.
 */
function restoreEditableChapterHierarchy(sections: LectureSection[]): LectureSection[] {
  const roots: LectureSection[] = [];
  let currentChapter: LectureSection | null = null;

  for (const section of sections) {
    if (section.type === "chapter") {
      currentChapter = section;
      roots.push(section);
    } else if (currentChapter) {
      currentChapter.children.push(section);
    } else {
      roots.push(section);
    }
  }

  return roots;
}

function withDerivedKnowledgePoints(lecture: Lecture): Lecture {
  return { ...withUsagePublishedAnswerSheet(lecture), knowledgePointIds: lectureKnowledgePointIds(lecture) };
}

function matchFilter(l: Lecture, filter: LectureFilter): boolean {
  if (filter.keyword) {
    const kw = filter.keyword.toLowerCase();
    if (!l.title.toLowerCase().includes(kw)) return false;
  }
  if (filter.chapterIds?.length) {
    const logic = filter.chapterLogic || "or";
    if (logic === "and") {
      if (!filter.chapterIds.every((c) => l.chapterIds.includes(c))) return false;
    } else {
      if (!filter.chapterIds.some((c) => l.chapterIds.includes(c))) return false;
    }
  }
  if (filter.knowledgePointIds?.length) {
    const ids = lectureKnowledgePointIds(l);
    const logic = filter.knowledgeLogic || "or";
    if (logic === "and") {
      if (!filter.knowledgePointIds.every((k) => ids.includes(k))) return false;
    } else {
      if (!filter.knowledgePointIds.some((k) => ids.includes(k))) return false;
    }
  }
  if (filter.thoughtMethodIds?.length) {
    const ids = l.thoughtMethodIds || [];
    if ((filter.methodLogic || "or") === "and") {
      if (!filter.thoughtMethodIds.every((id) => ids.includes(id))) return false;
    } else if (!filter.thoughtMethodIds.some((id) => ids.includes(id))) return false;
  }
  if (filter.errorReasonIds?.length) {
    const ids = l.errorReasonIds || [];
    if ((filter.errorReasonLogic || "or") === "and") {
      if (!filter.errorReasonIds.every((id) => ids.includes(id))) return false;
    } else if (!filter.errorReasonIds.some((id) => ids.includes(id))) return false;
  }
  if (filter.grade && l.grade !== filter.grade) return false;
  if (filter.schoolYear && l.schoolYear !== filter.schoolYear) return false;
  if (filter.semester && (l.semester || "上学期") !== filter.semester) return false;
  if (filter.status && l.status !== filter.status) return false;
  if (filter.teacherId && l.teacherId !== filter.teacherId) return false;
  if (filter.schoolId && l.schoolId !== filter.schoolId) return false;
  if (filter.typeId && l.typeId !== filter.typeId) return false;
  return true;
}

export interface LectureInput {
  title: string;
  description?: string;
  chapterIds: string[];
  knowledgePointIds: string[];
  grade: string;
  schoolYear: string;
  semester?: ResourceSemester;
  classIds: string[];
  studentIds: string[];
  sections: LectureSection[];
  typeId?: string;
  questionSourceType?: string;
  questionCategory?: string;
  originalFileUrl?: string;
  originalFileName?: string;
  originalFileType?: "word" | "pdf";
  originalFileSize?: number;
}

export interface LectureColumnTemplateInput {
  name: string;
  description?: string;
  columns: LectureColumnTemplateItem[];
}

export const lectureService = {
  async getDashboardLectureSummary(teacher: TeacherRecord, weekStartIso: string): Promise<DashboardLectureSummary> {
    const start = Date.parse(weekStartIso);
    const indexed = await db.getDashboardLectureSummary(teacher, weekStartIso);
    if (indexed) return indexed;
    if (!Number.isFinite(start)) throw new Error("无效的统计时间");
    const currentSubject = selectedSubject(teacher);
    const state = { teachers: [teacher] } as import("../types.js").AppState;
    const lectures = activeRecords<Lecture>("lectures")
      .filter((lecture) => lecture.teacherId === teacher.id
        && (!currentSubject || resourceSubject(state, lecture as unknown as Record<string, unknown>) === currentSubject))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return {
      total: lectures.length,
      weekly: lectures.filter((lecture) => Date.parse(lecture.updatedAt) >= start).length,
      recent: lectures.slice(0, 4).map(({ id, title, grade, schoolYear, status, updatedAt, sections }) =>
        ({ id, title, grade, schoolYear, status, updatedAt, sectionCount: sections.length })),
      drafts: lectures.filter((lecture) => lecture.status === "draft").map(({ id, title, updatedAt }) =>
        ({ id, title, updatedAt })),
    };
  },

  async listLectures(filter: LectureFilter = {}): Promise<Lecture[]> {
    await delay(300);
    const result: Lecture[] = [];
    for (const lecture of activeRecords<Lecture>("lectures")) {
      if (matchFilter(lecture, filter)) result.push(withDerivedKnowledgePoints(lecture));
    }
    return result.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  },

  async listLecturePage(
    filter: LectureFilter = {}, page = 1, pageSize = 20, sortKey: ResourceSortKey = "updated", teacher: TeacherRecord,
  ): Promise<ResourcePage<Lecture>> {
    const indexed = await db.searchResourcePage("lectures", filter, page, pageSize, sortKey, teacher);
    return (indexed || searchResourcePageInMemory(
      db.snapshot(), "lectures", filter, page, pageSize, sortKey, teacher,
    )) as ResourcePage<Lecture>;
  },

  async listAnswerSheetLectures(
    filter: LectureFilter = {}, page = 1, pageSize = 20, sortKey: ResourceSortKey = "updated", teacher: TeacherRecord,
  ): Promise<ResourcePage<Lecture>> {
    const indexed = await db.searchResourcePage("answerSheets", { ...filter, ids: [], documentCollection: "lectures" }, page, pageSize, sortKey, teacher);
    return (indexed || searchResourcePageInMemory(
      db.snapshot(), "answerSheets", { ...filter, documentCollection: "lectures" }, page, pageSize, sortKey, teacher,
    )) as ResourcePage<Lecture>;
  },

  async listAnswerSheetPage(
    filter: LectureFilter = {}, page = 1, pageSize = 20, sortKey: ResourceSortKey = "updated", teacher: TeacherRecord,
  ): Promise<ResourcePage<Lecture | ExamPaper>> {
    const indexed = await db.searchResourcePage("answerSheets", filter, page, pageSize, sortKey, teacher);
    return (indexed || searchResourcePageInMemory(
      db.snapshot(), "answerSheets", filter, page, pageSize, sortKey, teacher,
    )) as ResourcePage<Lecture | ExamPaper>;
  },

  async getAnnotationSummary(id: string, teacher: TeacherRecord): Promise<Lecture["annotationSummary"]> {
    const lecture = activeRecords<Lecture>("lectures").find((item) => item.id === id);
    if (!lecture || lecture.teacherId !== teacher.id) return undefined;
    return getLectureAnnotationSummary(lecture);
  },

  async getLecture(id: string): Promise<Lecture | null> {
    await delay(200);
    const lecture = activeRecords<Lecture>("lectures").find((l) => l.id === id);
    return lecture ? withDerivedKnowledgePoints(lecture) : null;
  },

  async listPublishedAnswerSheets(): Promise<Lecture[]> {
    return activeRecords<Lecture>("lectures")
      .map(withDerivedKnowledgePoints)
      .filter((item) => Boolean(item.hasAnswerSheet && item.answerSheetPublishedAt));
  },

  async getPublishedAnswerSheet(id: string): Promise<Lecture | null> {
    const item = activeRecords<Lecture>("lectures").find((entry) => entry.id === id);
    const result = item ? withDerivedKnowledgePoints(item) : null;
    return result?.hasAnswerSheet && result.answerSheetPublishedAt ? result : null;
  },

  async publishAnswerSheet(id: string, settings?: Lecture["answerSheetSettings"]): Promise<Lecture> {
    let updated: Lecture | undefined;
    db.update("lectures", (list) => list.map((item) => {
      if (item.id !== id) return item;
      if (!item.hasAnswerSheet) throw new Error("请先制作答题卡");
      if (settings) assertAnswerSheetEditable(item, { answerSheetSettings: settings }, "lecture");
      updated = item.answerSheetPublishedAt ? item : {
        ...item,
        ...(settings ? { answerSheetSettings: settings } : {}),
        answerSheetPublishedAt: new Date().toISOString(),
      };
      return updated;
    }));
    if (!updated) throw new Error("讲义不存在");
    if (updated.answerSheetPublishedAt && !updated.answerSheetCoverUrl) {
      const answerSheetCoverUrl = await generateAnswerSheetCover(updated, "lecture");
      if (answerSheetCoverUrl) {
        db.update("lectures", (list) => list.map((item) => item.id === id ? { ...item, answerSheetCoverUrl } : item));
        updated = { ...updated, answerSheetCoverUrl };
      }
    }
    return withDerivedKnowledgePoints(updated);
  },

  async unpublishAnswerSheet(id: string): Promise<Lecture> {
    if (hasDocumentAnswerRecords(id)) throw new Error("已有学生答题记录，不能撤回发布");
    let updated: Lecture | undefined;
    db.update("lectures", (list) => list.map((item) => {
      if (item.id !== id) return item;
      updated = { ...item, answerSheetPublishedAt: undefined };
      return updated;
    }));
    if (!updated) throw new Error("讲义不存在");
    return withDerivedKnowledgePoints(updated);
  },

  async markAnswerSheetCreated(
    id: string,
    settings?: Lecture["answerSheetSettings"],
  ): Promise<Lecture | null> {
    await delay(100);
    let updated: Lecture | null = null;
    const now = new Date().toISOString();
    db.update("lectures", (list) => list.map((lecture) => {
      if (lecture.id !== id) return lecture;
      if (lecture.answerSheetPublishedAt && settings && JSON.stringify(settings) !== JSON.stringify(lecture.answerSheetSettings)) {
        throw new Error("答题卡已发布，请先撤回发布再编辑");
      }
      if (isAnswerSheetFrozen(lecture) && settings && JSON.stringify(settings) !== JSON.stringify(lecture.answerSheetSettings)) {
        throw new Error("答题卡已下载或已扫描，不能调整答题卡版面；请先撤销下载或撤销扫描");
      }
      updated = {
        ...lecture,
        hasAnswerSheet: true,
        answerSheetCreatedAt: lecture.answerSheetCreatedAt || now,
        answerSheetRevisionId: lecture.hasAnswerSheet ? lecture.answerSheetRevisionId : genId("sheet"),
        ...(settings ? { answerSheetSettings: settings } : {}),
      };
      return updated;
    }));
    return updated ? withDerivedKnowledgePoints(updated) : null;
  },

  /** 下载/打印即固化：此后该版本的版面不得调整，扫描按此快照识别。 */
  async markAnswerSheetExported(id: string, settings?: Lecture["answerSheetSettings"], recognition?: import("../../src/types/scanner.js").AnswerSheetScanStructure, layout?: AnswerSheetLayoutSnapshot | null): Promise<Lecture> {
    let updated: Lecture | undefined;
    db.update("lectures", (list) => list.map((item) => {
      if (item.id !== id) return item;
      if (!item.hasAnswerSheet) throw new Error("请先制作答题卡");
      if (isAnswerSheetFrozen(item) && settings && JSON.stringify(settings) !== JSON.stringify(item.answerSheetSettings)) {
        throw new Error("答题卡已下载或已扫描，不能调整答题卡版面；请先撤销下载或撤销扫描");
      }
      updated = {
        ...item,
        ...(settings ? { answerSheetSettings: settings } : {}),
        answerSheetExportedAt: item.answerSheetExportedAt || new Date().toISOString(),
      };
      return updated;
    }));
    if (!updated) throw new Error("讲义不存在");
    captureAnswerSheetSnapshot(updated, "lecture", "download", undefined, recognition, layout);
    return withDerivedKnowledgePoints(updated);
  },

  /**
   * 撤销下载/打印：解除版面锁定，但保留已打印答题卡的快照。
   * 当前版本已固化时轮换版本号，避免再次编辑后旧二维码被误认成新版面。
   */
  async revokeAnswerSheetDownload(id: string): Promise<Lecture> {
    let updated: Lecture | undefined;
    let previousRevisionId: string | undefined;
    db.update("lectures", (list) => list.map((item) => {
      if (item.id !== id) return item;
      previousRevisionId = item.answerSheetRevisionId;
      updated = {
        ...item,
        answerSheetExportedAt: undefined,
        answerSheetRevisionId: item.answerSheetScannedAt
          ? item.answerSheetRevisionId
          : rotateAnswerSheetRevisionId(item.id, item.answerSheetRevisionId) || item.answerSheetRevisionId,
      };
      return updated;
    }));
    if (!updated) throw new Error("讲义不存在");
    if (!updated.answerSheetScannedAt) markAnswerSheetSnapshotRevoked(id, previousRevisionId);
    return withDerivedKnowledgePoints(updated);
  },

  /** 撤销扫描状态：不再因扫描锁定版面，历史扫描件仍按原快照识别。 */
  async revokeAnswerSheetScan(id: string): Promise<Lecture> {
    let updated: Lecture | undefined;
    let previousRevisionId: string | undefined;
    db.update("lectures", (list) => list.map((item) => {
      if (item.id !== id) return item;
      previousRevisionId = item.answerSheetRevisionId;
      updated = {
        ...item,
        answerSheetScannedAt: undefined,
        answerSheetRevisionId: item.answerSheetExportedAt
          ? item.answerSheetRevisionId
          : rotateAnswerSheetRevisionId(item.id, item.answerSheetRevisionId) || item.answerSheetRevisionId,
      };
      return updated;
    }));
    if (!updated) throw new Error("讲义不存在");
    if (!updated.answerSheetExportedAt) markAnswerSheetSnapshotRevoked(id, previousRevisionId);
    return withDerivedKnowledgePoints(updated);
  },

  /**
   * 首次扫描即固化：只有扫描的版本就是文档当前版本时才固化并锁定当前版面；历史
   * 版本的扫描件复用它自己的快照，不影响当前版面的可编辑性。
   */
  async markAnswerSheetScanned(id: string, scannedRevisionId?: string): Promise<Lecture> {
    let updated: Lecture | undefined;
    db.update("lectures", (list) => list.map((item) => {
      if (item.id !== id) return item;
      if (!isCurrentAnswerSheetRevision(item, scannedRevisionId)) {
        updated = item;
        return updated;
      }
      updated = { ...item, answerSheetScannedAt: item.answerSheetScannedAt || new Date().toISOString() };
      return updated;
    }));
    if (!updated) throw new Error("讲义不存在");
    if (isCurrentAnswerSheetRevision(updated, scannedRevisionId)) {
      captureAnswerSheetSnapshot(updated, "lecture", "scan");
    }
    return withDerivedKnowledgePoints(updated);
  },

  async listAnswerSheetSnapshots(id: string): Promise<AnswerSheetSnapshot[]> {
    return listAnswerSheetSnapshots(id);
  },

  async getAnswerSheetSnapshot(id: string, revisionId?: string): Promise<AnswerSheetSnapshot | null> {
    return resolveAnswerSheetSnapshot(id, revisionId);
  },

  async listColumnTemplates(
    teacherId: string,
    schoolId: string,
  ): Promise<LectureColumnTemplate[]> {
    await delay(150);
    return db
      .read("lectureColumnTemplates")
      .filter((template: LectureColumnTemplate) => (
        template.teacherId === teacherId && template.schoolId === schoolId
      ))
      .sort((a: LectureColumnTemplate, b: LectureColumnTemplate) => (
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      ));
  },

  async createColumnTemplate(
    teacherId: string,
    schoolId: string,
    input: LectureColumnTemplateInput,
  ): Promise<LectureColumnTemplate> {
    await delay(250);
    maybeThrowError();
    const name = input.name.trim();
    const columns = input.columns
      .map((column) => ({
        title: column.title.trim(),
        content: column.content.trim(),
      }))
      .filter((column) => column.title.length > 0);
    if (!name) throw new Error("请填写模板名称");
    if (columns.length === 0) throw new Error("请至少保存一个栏目");

    const now = new Date().toISOString();
    const template: LectureColumnTemplate = {
      id: genId("lectpl"),
      teacherId,
      schoolId,
      name,
      description: input.description?.trim() || undefined,
      columns,
      createdAt: now,
      updatedAt: now,
    };
    db.update("lectureColumnTemplates", (list) => [template, ...list]);
    return template;
  },

  async deleteColumnTemplate(
    templateId: string,
    teacherId: string,
  ): Promise<void> {
    await delay(150);
    const template = db
      .read("lectureColumnTemplates")
      .find((item: LectureColumnTemplate) => item.id === templateId);
    if (!template) return;
    if (template.teacherId !== teacherId) throw new Error("无权删除该栏目模板");
    db.update(
      "lectureColumnTemplates",
      (list) => list.filter((item: LectureColumnTemplate) => item.id !== templateId),
    );
  },

  async createLecture(
    teacherId: string,
    schoolId: string,
    input: LectureInput,
  ): Promise<Lecture> {
    await delay(400);
    maybeThrowError();
    assertResourceCapacity(teacherId, "lecture");
    const now = new Date().toISOString();
    const lecture: Lecture = {
      id: genId("lec"),
      teacherId,
      schoolId,
      title: input.title,
      description: input.description,
      chapterIds: input.chapterIds,
      knowledgePointIds: [],
      grade: input.grade,
      schoolYear: input.schoolYear,
      semester: input.semester || "上学期",
      classIds: input.classIds,
      studentIds: input.studentIds,
      sections: input.sections,
      typeId: input.typeId,
      questionSourceType: input.questionSourceType,
      questionCategory: input.questionCategory,
      version: 1,
      status: "draft",
      originalFileUrl: input.originalFileUrl,
      originalFileName: input.originalFileName,
      originalFileType: input.originalFileType,
      originalFileSize: input.originalFileSize,
      createdAt: now,
      updatedAt: now,
    };
    db.update("lectures", (list) => [lecture, ...list]);
    return withDerivedKnowledgePoints(lecture);
  },

  async updateLecture(id: string, patch: Partial<Lecture>): Promise<Lecture> {
    await delay(300);
    maybeThrowError();
    let updated: Lecture | null = null;
    db.update("lectures", (list) =>
      list.map((l) => {
        if (l.id === id) {
          // 在 patch 清洗前校验，防止通用编辑器改变已固化的设置。
          assertAnswerSheetEditable(l, patch, "lecture");
          const safePatch = sanitizeLecturePatch(l, patch);
          delete safePatch.knowledgePointIds;
          updated = {
            ...l,
            ...safePatch,
            ...answerSheetInvalidationPatch(l, safePatch, "lecture"),
            version: safePatch.sections ? l.version + 1 : l.version,
            updatedAt: new Date().toISOString(),
          };
          return updated;
        }
        return l;
      }),
    );
    if (!updated) throw new Error("讲义不存在");
    return withDerivedKnowledgePoints(updated);
  },

  /** 软删除：讲义进入回收站，保留内容与归属，可撤销删除。 */
  async deleteLecture(id: string): Promise<void> {
    await delay(200);
    const lecture = activeRecords<Lecture>("lectures").find((item) => item.id === id);
    if (!lecture) throw new Error("讲义不存在或已在回收站中");
    if (lecture.answerSheetPublishedAt) {
      throw new Error("答题卡已发布，请先撤回发布再删除讲义");
    }
    moveToRecycleBin<Lecture>("lectures", id, new Date().toISOString());
  },

  /** 回收站列表：仅包含已进入回收站的讲义。 */
  async listLectureRecycleBin(teacher: TeacherRecord): Promise<Lecture[]> {
    await delay(80);
    return trashedRecords<Lecture>("lectures")
      .filter((lecture) => lecture.teacherId === teacher.id)
      .map(withDerivedKnowledgePoints);
  },

  /** 撤销删除：讲义回到原来的分类、专辑与目录位置。 */
  async restoreLecture(id: string, teacher: TeacherRecord): Promise<Lecture> {
    await delay(120);
    const trashed = findTrashedRecord<Lecture>("lectures", id);
    if (!trashed) throw new Error("回收站中不存在该讲义");
    assertResourceOwner(trashed, teacher, "无权撤销删除其他教师的讲义");
    const restored = restoreFromRecycleBin<Lecture>("lectures", id, new Date().toISOString());
    return withDerivedKnowledgePoints(restored);
  },

  /** 彻底删除：物理移除讲义并清理关联引用，不可恢复。 */
  async purgeLecture(id: string, teacher: TeacherRecord): Promise<void> {
    await delay(200);
    const trashed = findTrashedRecord<Lecture>("lectures", id);
    if (!trashed) throw new Error("回收站中不存在该讲义");
    assertResourceOwner(trashed, teacher, "无权彻底删除其他教师的讲义");
    detachResourceReferences("lecture", id, new Date().toISOString());
    removeRecord("lectures", id);
  },

  /**
   * 创建副本：复制讲义（含 sections），并复制关联的课后反思
   */
  async duplicateLecture(
    sourceId: string,
    newTitle?: string,
  ): Promise<Lecture> {
    await delay(400);
    maybeThrowError();
    const source = activeRecords<Lecture>("lectures").find((l) => l.id === sourceId);
    if (!source) throw new Error("原讲义不存在");
    assertResourceCapacity(source.teacherId, "lecture");
    const now = new Date().toISOString();
    const copiedSections = copyLectureSections(source.sections);
    const editableSections = source.isExtractCopy || source.originalFileUrl
      ? restoreEditableChapterHierarchy(copiedSections)
      : copiedSections;
    const duplicated: Lecture = {
      ...source,
      id: genId("lec"),
      title: newTitle || `${source.title}（副本）`,
      status: "draft",
      version: 1,
      excludedPendingQuestionIds: [],
      sections: editableSections,
      knowledgePointIds: [],
      contentBlocks: undefined,
      originalFileUrl: undefined,
      originalFileName: undefined,
      originalFileType: undefined,
      originalFileSize: undefined,
      isExtractCopy: undefined,
      sourceResourceId: undefined,
      extractStatus: undefined,
      versionType: undefined,
      hasOrigin: undefined,
      hasPreview: undefined,
      hasAnswerSheet: undefined,
      answerSheetCreatedAt: undefined,
      answerSheetRevisionId: undefined,
      answerSheetCoverUrl: undefined,
      answerSheetPublishedAt: undefined,
      answerSheetSettings: undefined,
      createdAt: now,
      updatedAt: now,
    };
    db.update("lectures", (list) => [duplicated, ...list]);
    // 复制关联反思
    await reflectionService.copyToTarget(
      source.teacherId,
      source.schoolId,
      source.id,
      duplicated.id,
    );
    return withDerivedKnowledgePoints(duplicated);
  },

  async addQuestionToLecture(
    lectureId: string,
    questionId: string,
    position?: number,
  ): Promise<void> {
    await delay(200);
    const lecture = activeRecords<Lecture>("lectures").find((l) => l.id === lectureId);
    if (!lecture) throw new Error("讲义不存在");
    if (lecture.answerSheetPublishedAt) throw new Error("答题卡已发布，请先撤回发布再编辑讲义");
    const question = db.read("questions").find((q) => q.id === questionId);
    if (!question) throw new Error("题目不存在");

    const newSection: LectureSection = {
      id: genId("sec"),
      title: `题目·${question.stem.slice(0, 20)}${question.stem.length > 20 ? "..." : ""}`,
      type: "question",
      content: "",
      questionId,
      children: [],
    };

    const sections = [...lecture.sections];
    if (position === undefined || position >= sections.length) {
      sections.push(newSection);
    } else {
      sections.splice(position, 0, newSection);
    }

    await this.updateLecture(lectureId, { sections });
    await questionService.incrementUsage(questionId);
  },

  async addSectionToLecture(
    lectureId: string,
    section: Omit<LectureSection, "id">,
  ): Promise<LectureSection> {
    await delay(250);
    const newSection: LectureSection = { ...section, id: genId("sec") };
    const lecture = activeRecords<Lecture>("lectures").find((l) => l.id === lectureId);
    if (!lecture) throw new Error("讲义不存在");
    await this.updateLecture(lectureId, {
      sections: [...lecture.sections, newSection],
    });
    return newSection;
  },

  async removeSection(lectureId: string, sectionId: string): Promise<void> {
    await delay(200);
    const lecture = activeRecords<Lecture>("lectures").find((l) => l.id === lectureId);
    if (!lecture) throw new Error("讲义不存在");
    await this.updateLecture(lectureId, {
      sections: lecture.sections.filter((s) => s.id !== sectionId),
    });
  },

  async reorderSections(lectureId: string, sectionIds: string[]): Promise<void> {
    await delay(200);
    const lecture = activeRecords<Lecture>("lectures").find((l) => l.id === lectureId);
    if (!lecture) throw new Error("讲义不存在");
    const sectionMap = new Map(lecture.sections.map((s) => [s.id, s]));
    const newSections = sectionIds
      .map((id) => sectionMap.get(id))
      .filter((s): s is LectureSection => Boolean(s));
    await this.updateLecture(lectureId, { sections: newSections });
  },

  async publish(lectureId: string): Promise<void> {
    await delay(300);
    const lecture = activeRecords<Lecture>("lectures").find((item) => item.id === lectureId);
    if (!lecture) throw new Error("讲义不存在");
    await this.updateLecture(lectureId, { status: "published" });

    try {
      const [myClassIds, myStudents] = await Promise.all([
        classService.listMyClassIds(lecture.schoolId, lecture.teacherId),
        classService.listMyStudents(lecture.schoolId, lecture.teacherId),
      ]);
      const myStudentIds = new Set(myStudents.map((student) => student.id));
      const targetClassIds = lecture.classIds || [];
      const targetStudentIds = lecture.studentIds || [];
      const nonMyClassIds = targetClassIds.filter((id) => !myClassIds.has(id));
      const nonMyStudentIds = targetStudentIds.filter((id) => !myStudentIds.has(id));
      if (nonMyClassIds.length === 0 && nonMyStudentIds.length === 0) return;

      const reasonParts = [];
      if (nonMyClassIds.length > 0) reasonParts.push(`${nonMyClassIds.length} 个非所教班级`);
      if (nonMyStudentIds.length > 0) reasonParts.push(`${nonMyStudentIds.length} 名非所教学生`);
      const backupReason = `讲义发布到${reasonParts.join("、")}`;
      await schoolBackupService.autoBackupForResource(
        lecture.schoolId,
        lecture.teacherId,
        "lecture",
        lecture.id,
        nonMyClassIds,
        backupReason,
        nonMyStudentIds,
      );

      for (const questionId of [...new Set(collectQuestionIds(lecture.sections))]) {
        await schoolBackupService.autoBackupForResource(
          lecture.schoolId,
          lecture.teacherId,
          "question",
          questionId,
          nonMyClassIds,
          `随讲义「${lecture.title}」发布`,
          nonMyStudentIds,
        );
      }
    } catch (error) {
      console.error("校本备份失败（不影响讲义发布）", error);
    }
  },

  /**
   * 创建拆解副本：复制源讲义结构，标记为拆解副本，关联源资源ID
   */
  async createExtractCopy(
    sourceId: string,
    contentBlocks: ExtractedDocumentBlock[] = [],
  ): Promise<Lecture> {
    await delay(400);
    maybeThrowError();
    const source = activeRecords<Lecture>("lectures").find((l) => l.id === sourceId);
    if (!source) throw new Error("源讲义不存在");
    if (source.answerSheetPublishedAt) throw new Error("答题卡已发布，请先撤回发布再拆解讲义");
    assertResourceCapacity(source.teacherId, "lecture");
    const now = new Date().toISOString();
    const normalizedBlocks = contentBlocks.map((block) => ({
      ...block,
      id: genId("doc-block"),
    }));
    const extractedSections: LectureSection[] = normalizedBlocks.map((block, index) => {
      if (block.type === "documentTitle") {
        return {
          id: genId("sec"),
          title: block.content,
          type: "chapter",
          content: "",
          children: [],
        };
      }
      if (block.type === "groupTitle" || block.type === "heading") {
        return {
          id: genId("sec"),
          title: block.content,
          type: "chapter",
          content: "",
          children: [],
        };
      }
      if (block.type === "knowledge") {
        return {
          id: genId("sec"),
          title: block.title || `知识块 ${index + 1}`,
          type: "knowledge",
          content: block.content,
          inlineAnswers: block.inlineAnswers,
          children: [],
        };
      }
      if (block.type === "question") {
        return {
          id: genId("sec"),
          title: `题目·${block.content.slice(0, 18)}${block.content.length > 18 ? "..." : ""}`,
          type: "question",
          content: block.content,
          questionId: block.questionId,
          children: [],
          customLabel: block.customLabel,
          displayMode: "stem-only",
        };
      }
      return {
        id: genId("sec"),
        title: block.title || `正文 ${index + 1}`,
        type: "text",
        content: block.content,
        children: [],
      };
    });
    const copy: Lecture = {
      ...source,
      id: genId("lec"),
      title: `${source.title}（拆解版）`,
      sections: extractedSections.length > 0 ? extractedSections : copyLectureSections(source.sections),
      knowledgePointIds: [],
      contentBlocks: normalizedBlocks.length > 0 ? normalizedBlocks : source.contentBlocks,
      isExtractCopy: true,
      sourceResourceId: sourceId,
      extractStatus: "done",
      originalFileUrl: undefined,
      originalFileName: undefined,
      originalFileType: undefined,
      originalFileSize: undefined,
      version: 1,
      versionType: "extract",
      hasOrigin: true,
      hasAnswerSheet: undefined,
      answerSheetCreatedAt: undefined,
      answerSheetRevisionId: undefined,
      answerSheetCoverUrl: undefined,
      answerSheetPublishedAt: undefined,
      answerSheetSettings: undefined,
      status: "draft",
      createdAt: now,
      updatedAt: now,
    };
    db.update("lectures", (list) => [copy, ...list]);
    // 拆解状态属于系统来源信息，不通过普通属性更新接口写入。
    db.update("lectures", (list) => list.map((lecture) => (
      lecture.id === sourceId
        ? { ...lecture, extractStatus: "done", updatedAt: now }
        : lecture
    )));
    recordQuestionUsage(
      collectQuestionIds(copy.sections),
    );
    return withDerivedKnowledgePoints(copy);
  },

  /**
   * 获取讲义的拆解副本
   */
  async getExtractCopy(sourceId: string): Promise<Lecture | null> {
    await delay(200);
    const copy = activeRecords<Lecture>("lectures").find(
      (l) => l.sourceResourceId === sourceId && l.isExtractCopy,
    );
    return copy ? withDerivedKnowledgePoints(copy) : null;
  },

  /** 将讲义连同其文档状态一起移动到试卷库。 */
  async convertToExamPaper(lectureId: string): Promise<{ paperId: string }> {
    await delay(500);
    maybeThrowError();
    return moveLectureToExamPaper(lectureId);
  },
};
