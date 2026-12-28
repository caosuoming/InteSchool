import { rpcCall } from "./api";
type RequestOptions = { signal?: AbortSignal };

import type {
  AnswerSheetSnapshot,
  AnswerSheetLayoutSnapshot,
  ExtractedDocumentBlock,
  Lecture,
  LectureColumnTemplate,
  LectureColumnTemplateItem,
  LectureFilter,
  ExamPaper,
  ResourcePage,
  ResourceSortKey,
  DashboardLectureSummary,
  LectureSection,
  ResourceSemester,
} from "@/types";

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
  async getDashboardLectureSummary(weekStartIso: string): Promise<DashboardLectureSummary> {
    return rpcCall("lecture", "getDashboardLectureSummary", [null, weekStartIso]);
  },

  async listLectures(filter: LectureFilter = {}): Promise<Lecture[]> {
    return rpcCall("lecture", "listLectures", [filter]) as any;
  },

  async listLecturePage(filter: LectureFilter = {}, page = 1, pageSize = 20, sortKey: ResourceSortKey = "updated"): Promise<ResourcePage<Lecture>> {
    return rpcCall("lecture", "listLecturePage", [filter, page, pageSize, sortKey, null]);
  },

  async listAnswerSheetLectures(filter: LectureFilter = {}, page = 1, pageSize = 20, sortKey: ResourceSortKey = "updated"): Promise<ResourcePage<Lecture>> {
    return rpcCall("lecture", "listAnswerSheetLectures", [filter, page, pageSize, sortKey, null]);
  },

  async listAnswerSheetPage(filter: LectureFilter = {}, page = 1, pageSize = 20, sortKey: ResourceSortKey = "updated"): Promise<ResourcePage<Lecture | ExamPaper>> {
    return rpcCall("lecture", "listAnswerSheetPage", [filter, page, pageSize, sortKey, null]);
  },

  async getAnnotationSummary(id: string): Promise<Lecture["annotationSummary"]> {
    return rpcCall("lecture", "getAnnotationSummary", [id, null]);
  },

  async getLecture(id: string, options: RequestOptions = {}): Promise<Lecture | null> {
    return rpcCall("lecture", "getLecture", [id], options) as any;
  },

  async listPublishedAnswerSheets(): Promise<Lecture[]> {
    return rpcCall("lecture", "listPublishedAnswerSheets", []) as any;
  },

  async getPublishedAnswerSheet(id: string): Promise<Lecture | null> {
    return rpcCall("lecture", "getPublishedAnswerSheet", [id]) as any;
  },

  async publishAnswerSheet(id: string, settings?: Lecture["answerSheetSettings"]): Promise<Lecture> {
    return rpcCall("lecture", "publishAnswerSheet", [id, settings]) as any;
  },

  async unpublishAnswerSheet(id: string): Promise<Lecture> {
    return rpcCall("lecture", "unpublishAnswerSheet", [id]) as any;
  },

  async markAnswerSheetCreated(
    id: string,
    settings?: Lecture["answerSheetSettings"],
  ): Promise<Lecture | null> {
    return rpcCall("lecture", "markAnswerSheetCreated", [id, settings]) as any;
  },

  /** 下载/打印即固化：此后该版本版面锁定，扫描按此快照识别。 */
  async markAnswerSheetExported(id: string, settings?: Lecture["answerSheetSettings"], recognition?: import("../types/scanner").AnswerSheetScanStructure, layout?: AnswerSheetLayoutSnapshot | null): Promise<Lecture> {
    return rpcCall("lecture", "markAnswerSheetExported", [id, settings, recognition, layout]) as any;
  },

  /** 撤销下载/打印：解除版面锁定；已打印的答题卡仍按原版面识别。 */
  async revokeAnswerSheetDownload(id: string): Promise<Lecture> {
    return rpcCall("lecture", "revokeAnswerSheetDownload", [id]) as any;
  },

  /** 撤销扫描：解除版面锁定；历史扫描件仍按原版面识别。 */
  async revokeAnswerSheetScan(id: string): Promise<Lecture> {
    return rpcCall("lecture", "revokeAnswerSheetScan", [id]) as any;
  },

  async listAnswerSheetSnapshots(id: string): Promise<AnswerSheetSnapshot[]> {
    return rpcCall("lecture", "listAnswerSheetSnapshots", [id]) as any;
  },

  async getAnswerSheetSnapshot(id: string, revisionId?: string, options: RequestOptions = {}): Promise<AnswerSheetSnapshot | null> {
    return rpcCall("lecture", "getAnswerSheetSnapshot", [id, revisionId], options) as any;
  },

  async listColumnTemplates(teacherId: string, schoolId: string): Promise<LectureColumnTemplate[]> {
    return rpcCall("lecture", "listColumnTemplates", [teacherId, schoolId]) as any;
  },

  async createColumnTemplate(
    teacherId: string,
    schoolId: string,
    input: LectureColumnTemplateInput,
  ): Promise<LectureColumnTemplate> {
    return rpcCall("lecture", "createColumnTemplate", [teacherId, schoolId, input]) as any;
  },

  async deleteColumnTemplate(templateId: string, teacherId: string): Promise<void> {
    return rpcCall("lecture", "deleteColumnTemplate", [templateId, teacherId]) as any;
  },

  async createLecture(teacherId: string, schoolId: string, input: LectureInput): Promise<Lecture> {
    return rpcCall("lecture", "createLecture", [teacherId, schoolId, input]) as any;
  },

  async updateLecture(id: string, patch: Partial<Lecture>): Promise<Lecture> {
    return rpcCall("lecture", "updateLecture", [id, patch]) as any;
  },

  /** 软删除：讲义进入回收站。 */
  async deleteLecture(id: string): Promise<void> {
    return rpcCall("lecture", "deleteLecture", [id]) as any;
  },

  async listLectureRecycleBin(): Promise<Lecture[]> {
    return rpcCall("lecture", "listLectureRecycleBin", []) as any;
  },

  async restoreLecture(id: string): Promise<Lecture> {
    return rpcCall("lecture", "restoreLecture", [id]) as any;
  },

  async purgeLecture(id: string): Promise<void> {
    return rpcCall("lecture", "purgeLecture", [id]) as any;
  },

  async duplicateLecture(sourceId: string, newTitle?: string): Promise<Lecture> {
    return rpcCall("lecture", "duplicateLecture", [sourceId, newTitle]) as any;
  },

  async addQuestionToLecture(lectureId: string, questionId: string, position?: number): Promise<void> {
    return rpcCall("lecture", "addQuestionToLecture", [lectureId, questionId, position]) as any;
  },

  async addSectionToLecture(lectureId: string, section: Omit<LectureSection, "id">): Promise<LectureSection> {
    return rpcCall("lecture", "addSectionToLecture", [lectureId, section]) as any;
  },

  async removeSection(lectureId: string, sectionId: string): Promise<void> {
    return rpcCall("lecture", "removeSection", [lectureId, sectionId]) as any;
  },

  async reorderSections(lectureId: string, sectionIds: string[]): Promise<void> {
    return rpcCall("lecture", "reorderSections", [lectureId, sectionIds]) as any;
  },

  async publish(lectureId: string): Promise<void> {
    return rpcCall("lecture", "publish", [lectureId]) as any;
  },

  async createExtractCopy(
    sourceId: string,
    contentBlocks: ExtractedDocumentBlock[] = [],
  ): Promise<Lecture> {
    return rpcCall("lecture", "createExtractCopy", [sourceId, contentBlocks]) as any;
  },

  async getExtractCopy(sourceId: string): Promise<Lecture | null> {
    return rpcCall("lecture", "getExtractCopy", [sourceId]) as any;
  },

  async convertToExamPaper(lectureId: string): Promise<{ paperId: string }> {
    return rpcCall("lecture", "convertToExamPaper", [lectureId]) as any;
  }
};
