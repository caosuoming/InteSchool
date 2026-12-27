import type {
  Basket,
  DashboardLectureSummary,
  DashboardPendingTodos,
  DashboardSummary,
  ExamPaper,
  LessonCourseware,
  PlatformResourceCorrection,
} from "../../src/types/index.js";
import type { TeacherRecord } from "../types.js";
import { db } from "../runtime-db.js";
import { isSubjectScopedResource, selectedSubject } from "../lib/resource-subject.js";
import { activeRecords } from "./resource-recycle-bin.js";

function weekStart(value: string): number {
  const start = Date.parse(value);
  if (!Number.isFinite(start)) throw new Error("无效的统计时间");
  return start;
}

export function pendingDashboardCoursewares(coursewares: LessonCourseware[], teacherId: string, schoolId: string) {
  return coursewares.filter((item) => item.teacherId === teacherId && item.schoolId === schoolId
    && (item.lifecycleStatus === undefined || item.lifecycleStatus === "active") && item.status === "draft"
    && !item.deletedAt);
}

export function pendingDashboardPapers(
  papers: ExamPaper[],
  scannedSheetIds: ReadonlySet<string>,
  teacherId: string,
  schoolId: string,
) {
  return papers.filter((paper) => paper.teacherId === teacherId && paper.schoolId === schoolId
    && paper.answerSheetPublishedAt && !scannedSheetIds.has(paper.id) && !paper.deletedAt);
}

export const dashboardService = {
  async getSummary(teacher: TeacherRecord, weekStartIso: string): Promise<DashboardSummary> {
    const start = weekStart(weekStartIso);
    const state = {
      teachers: (db.read("teachers") || []) as TeacherRecord[],
      questions: (db.read("questions") || []) as import("../../src/types/index.js").Question[],
      documents: (db.read("documents") || []) as import("../../src/types/index.js").DocumentRecord[],
      baskets: (db.read("baskets") || []) as Basket[],
      schoolClasses: (db.read("schoolClasses") || []) as Array<{ schoolId: string; status?: string }>,
      personalClasses: (db.read("personalClasses") || []) as Array<{ teacherId: string }>,
      platformResourceCorrections: (db.read("platformResourceCorrections") || []) as PlatformResourceCorrection[],
      currentTeacherId: null,
    } as import("../types.js").AppState;
    const scope = teacher.schoolId || "";
    const subject = selectedSubject(teacher);
    const visible = (item: Record<string, unknown>) => isSubjectScopedResource(state, teacher, item);
    const lectures = activeRecords<LectureRecord>("lectures").filter((item) => item.teacherId === teacher.id
      && (!subject || visible(item as unknown as Record<string, unknown>)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const indexedLectures = await db.getDashboardLectureSummary(teacher, weekStartIso);
    const lectureSummary: DashboardLectureSummary = {
      ...(indexedLectures || {
        total: lectures.length,
        weekly: lectures.filter((item) => Date.parse(item.updatedAt) >= start).length,
        recent: lectures.slice(0, 4).map(({ id, title, grade, schoolYear, status, updatedAt, sections }) => ({
          id, title, grade, schoolYear, status, updatedAt, sectionCount: sections.length,
        })),
      }),
      drafts: lectures.filter((item) => item.status === "draft").map(({ id, title, updatedAt }) => ({ id, title, updatedAt })),
    };
    const questions = ((state.questions || []) as import("../../src/types/index.js").Question[]).filter((item) => item.teacherId === teacher.id && visible(item as unknown as Record<string, unknown>));
    const documents = ((state.documents || []) as import("../../src/types/index.js").DocumentRecord[]).filter((item) => item.teacherId === teacher.id);
    const baskets = ((state.baskets || []) as Basket[]).filter((item) => item.teacherId === teacher.id
      && visible(item as unknown as Record<string, unknown>));
    const corrections = ((state.platformResourceCorrections || []) as PlatformResourceCorrection[])
      .filter((item) => item.recipientTeacherId === teacher.id && item.status === "pending")
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      questions: {
        total: subject ? questions.length : (await db.getDashboardQuestionCounts(teacher, weekStartIso))?.total ?? questions.length,
        weekly: subject ? questions.filter((item) => Date.parse(item.createdAt) >= start).length
          : (await db.getDashboardQuestionCounts(teacher, weekStartIso))?.weekly ?? questions.filter((item) => Date.parse(item.createdAt) >= start).length,
      },
      lectures: lectureSummary,
      baskets: baskets.map((item) => ({ ...item, questionIds: [], materialIds: [] })),
      documents: {
        weekly: documents.filter((item) => Date.parse(item.createdAt) >= start).length,
        recognized: documents.filter((item) => item.status === "recognized")
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(({ id, fileName }) => ({ id, fileName })),
      },
      schoolClassCount: scope ? ((state.schoolClasses || []) as Array<{ schoolId: string; status?: string }>).filter((item) => item.schoolId === scope && item.status !== "deleted" && item.status !== "graduated").length : 0,
      personalClassCount: ((state.personalClasses || []) as Array<{ teacherId: string }>).filter((item) => item.teacherId === teacher.id).length,
      corrections: corrections.map(({ id, donationId, resourceType, resourceTitle, reporterTeacherId,
        reporterNickname, recipientTeacherId, message, attachments, status, createdAt }) => ({
        id, donationId, resourceType, resourceTitle, reporterTeacherId, reporterNickname,
        recipientTeacherId, message, status, createdAt,
        attachments: Array.from({ length: attachments.length }, (_, index) => ({ id: `attachment-${index + 1}`, name: "", url: "", mimeType: "", size: 0 })),
      })),
    };
  },

  async getPendingTodos(teacher: TeacherRecord, schoolId: string): Promise<DashboardPendingTodos> {
    if (!schoolId || schoolId !== teacher.schoolId) return { coursewares: [], unscannedPapers: [] };
    const state = { teachers: (db.read("teachers") || []) as TeacherRecord[], currentTeacherId: null } as import("../types.js").AppState;
    const coursewares = ((db.read("lessonCoursewares") || []) as LessonCourseware[])
      .filter((item) => isSubjectScopedResource(state, teacher, item as unknown as Record<string, unknown>));
    const scannedIds = new Set(((db.read("scannerPages") || []) as Array<{ schoolId: string; sheetType: string; sheetId: string }>)
      .filter((page) => page.schoolId === schoolId && page.sheetType === "paper").map((page) => page.sheetId));
    const papers = activeRecords<ExamPaper>("examPapers")
      .filter((paper) => paper.teacherId === teacher.id && paper.schoolId === schoolId);
    return {
      coursewares: pendingDashboardCoursewares(coursewares, teacher.id, schoolId)
        .map(({ id, title, updatedAt, status }) => ({ id, title, updatedAt, status })),
      unscannedPapers: pendingDashboardPapers(papers, scannedIds, teacher.id, schoolId)
        .map(({ id, title, updatedAt, answerSheetPublishedAt }) => ({
          id, title, updatedAt, hasAnswerSheet: Boolean(answerSheetPublishedAt),
        })),
    };
  },
};

type LectureRecord = import("../../src/types/index.js").Lecture;
