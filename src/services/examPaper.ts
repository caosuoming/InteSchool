import { rpcCall } from "./api";
type RequestOptions = { signal?: AbortSignal };
import type { UsageImportItem, UsageMetadataUpdate } from "@/lib/exam-usage-spreadsheet";

import type {
  AnswerSheetSnapshot,
  AnswerSheetLayoutSnapshot,
  ExamPaper,
  ExamPaperQuestion,
  ExtractedDocumentBlock,
  ResourceFilter,
  ResourcePage,
  ResourceSortKey,
  ResourceSemester,
} from "@/types";

export interface ExamPaperInput {
  title: string;
  description?: string;
  chapterIds: string[];
  knowledgePointIds: string[];
  grade: string;
  schoolYear: string;
  semester?: ResourceSemester;
  duration: number;
  totalScore: number;
  questions: ExamPaperQuestion[];
  typeId?: string;
  questionSourceType?: string;
  questionCategory?: string;
  layoutMode?: "grouped" | "flat";
  questionTypeLabels?: Record<string, string>;
  classIds?: string[];
  managementCategory?: "homework" | "exam";
  assignedDate?: string;
  assignedEndDate?: string;
  status?: "draft" | "published";
  originalFileUrl?: string;
  originalFileName?: string;
  originalFileType?: "word" | "pdf";
  originalFileSize?: number;
}

export const examPaperService = {
  async importUsageData(paperId: string, items: UsageImportItem[], metadataUpdates: UsageMetadataUpdate[] = []): Promise<{ imported: number; studentCount: number; updatedPaper?: ExamPaper }> {
    return rpcCall("examPaper", "importUsageData", [paperId, items, metadataUpdates]) as any;
  },

  async listPapers(filter: ResourceFilter = {}): Promise<ExamPaper[]> {
    return rpcCall("examPaper", "listPapers", [filter]) as any;
  },

  async listPaperPage(filter: ResourceFilter = {}, page = 1, pageSize = 20, sortKey: ResourceSortKey = "updated"): Promise<ResourcePage<ExamPaper>> {
    return rpcCall("examPaper", "listPaperPage", [filter, page, pageSize, sortKey, null]);
  },

  async listAnswerSheetPapers(filter: ResourceFilter = {}, page = 1, pageSize = 20, sortKey: ResourceSortKey = "updated"): Promise<ResourcePage<ExamPaper>> {
    return rpcCall("examPaper", "listAnswerSheetPapers", [filter, page, pageSize, sortKey, null]);
  },

  async getAnnotationSummary(id: string): Promise<ExamPaper["annotationSummary"]> {
    return rpcCall("examPaper", "getAnnotationSummary", [id, null]);
  },

  async getPaper(id: string, options: RequestOptions = {}): Promise<ExamPaper | null> {
    return rpcCall("examPaper", "getPaper", [id], options) as any;
  },

  async listPublishedAnswerSheets(): Promise<ExamPaper[]> {
    return rpcCall("examPaper", "listPublishedAnswerSheets", []) as any;
  },

  async getPublishedAnswerSheet(id: string): Promise<ExamPaper | null> {
    return rpcCall("examPaper", "getPublishedAnswerSheet", [id]) as any;
  },

  async publishAnswerSheet(id: string, settings?: ExamPaper["answerSheetSettings"]): Promise<ExamPaper> {
    return rpcCall("examPaper", "publishAnswerSheet", [id, settings]) as any;
  },

  async unpublishAnswerSheet(id: string): Promise<ExamPaper> {
    return rpcCall("examPaper", "unpublishAnswerSheet", [id]) as any;
  },

  async markPaperDownloaded(id: string): Promise<ExamPaper> {
    return rpcCall("examPaper", "markPaperDownloaded", [id]) as any;
  },

  async invalidatePaperDownload(id: string): Promise<ExamPaper> {
    return rpcCall("examPaper", "invalidatePaperDownload", [id]) as any;
  },

  async markAnswerSheetExported(id: string, settings?: ExamPaper["answerSheetSettings"], recognition?: import("../types/scanner").AnswerSheetScanStructure, layout?: AnswerSheetLayoutSnapshot | null): Promise<ExamPaper> {
    return rpcCall("examPaper", "markAnswerSheetExported", [id, settings, recognition, layout]) as any;
  },

  /** 撤销下载/打印：解除版面锁定；已打印的答题卡仍按原版面识别。 */
  async revokeAnswerSheetDownload(id: string): Promise<ExamPaper> {
    return rpcCall("examPaper", "revokeAnswerSheetDownload", [id]) as any;
  },

  /** 撤销扫描：解除版面锁定；历史扫描件仍按原版面识别。 */
  async revokeAnswerSheetScan(id: string): Promise<ExamPaper> {
    return rpcCall("examPaper", "revokeAnswerSheetScan", [id]) as any;
  },

  async listAnswerSheetSnapshots(id: string): Promise<AnswerSheetSnapshot[]> {
    return rpcCall("examPaper", "listAnswerSheetSnapshots", [id]) as any;
  },

  async getAnswerSheetSnapshot(id: string, revisionId?: string, options: RequestOptions = {}): Promise<AnswerSheetSnapshot | null> {
    return rpcCall("examPaper", "getAnswerSheetSnapshot", [id, revisionId], options) as any;
  },

  async invalidateAnswerSheet(id: string): Promise<ExamPaper> {
    return rpcCall("examPaper", "invalidateAnswerSheet", [id]) as any;
  },

  async markAnswerSheetCreated(
    id: string,
    settings?: ExamPaper["answerSheetSettings"],
  ): Promise<ExamPaper | null> {
    return rpcCall("examPaper", "markAnswerSheetCreated", [id, settings]) as any;
  },

  async createPaper(teacherId: string, schoolId: string, input: ExamPaperInput): Promise<ExamPaper> {
    return rpcCall("examPaper", "createPaper", [teacherId, schoolId, input]) as any;
  },

  async updatePaper(id: string, patch: Partial<ExamPaper>): Promise<ExamPaper> {
    return rpcCall("examPaper", "updatePaper", [id, patch]) as any;
  },

  /** 软删除：试卷进入回收站。 */
  async deletePaper(id: string): Promise<void> {
    return rpcCall("examPaper", "deletePaper", [id]) as any;
  },

  async listPaperRecycleBin(): Promise<ExamPaper[]> {
    return rpcCall("examPaper", "listPaperRecycleBin", []) as any;
  },

  async restorePaper(id: string): Promise<ExamPaper> {
    return rpcCall("examPaper", "restorePaper", [id]) as any;
  },

  async purgePaper(id: string): Promise<void> {
    return rpcCall("examPaper", "purgePaper", [id]) as any;
  },

  async duplicatePaper(sourceId: string, newTitle?: string): Promise<ExamPaper> {
    return rpcCall("examPaper", "duplicatePaper", [sourceId, newTitle]) as any;
  },

  async extractToQuestionBank(paperId: string): Promise<string[]> {
    return rpcCall("examPaper", "extractToQuestionBank", [paperId]) as any;
  },

  async createExtractCopy(
    sourceId: string,
    contentBlocks: ExtractedDocumentBlock[] = [],
  ): Promise<ExamPaper> {
    return rpcCall("examPaper", "createExtractCopy", [sourceId, contentBlocks]) as any;
  },

  async getExtractCopy(sourceId: string): Promise<ExamPaper | null> {
    return rpcCall("examPaper", "getExtractCopy", [sourceId]) as any;
  },

  async convertToLecture(paperId: string): Promise<{ lectureId: string }> {
    return rpcCall("examPaper", "convertToLecture", [paperId]) as any;
  }
};
