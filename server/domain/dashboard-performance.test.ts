import { expect, it } from "vitest";
import type { AppState, TeacherRecord } from "../types.js";
import { runWithState } from "../runtime-db.js";
import { dashboardService } from "./dashboard.js";

const teacher = { id: "teacher-1", schoolId: "school-1", subject: "数学", affiliations: [] } as TeacherRecord;

it("returns only compact pending todo summaries, never paper or courseware bodies", async () => {
  const timestamp = "2026-12-01T00:00:00Z";
  const state: AppState = {
    teachers: [teacher], currentTeacherId: null,
    lessonCoursewares: Array.from({ length: 100 }, (_, index) => ({
      id: `courseware-${index}`, teacherId: teacher.id, schoolId: teacher.schoolId,
      title: `待编辑课件 ${index}`, status: "draft", lifecycleStatus: "active",
      updatedAt: timestamp, content: "x".repeat(10000), slides: [{ content: "y".repeat(10000) }],
    })),
    examPapers: Array.from({ length: 41 }, (_, index) => ({
      id: `paper-${index}`, teacherId: teacher.id, schoolId: teacher.schoolId,
      title: `未扫描作业 ${index}`, chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027",
      duration: 90, totalScore: 100, status: "published", updatedAt: timestamp, createdAt: timestamp,
      answerSheetPublishedAt: timestamp, answerSheetRevisionId: `rev-${index}`,
      questions: [{ id: "q", stem: "x".repeat(25000), analysis: "y".repeat(25000), answer: "secret", score: 10, type: "short" }],
    })),
    scannerPages: [{ id: "scan-1", schoolId: teacher.schoolId, sheetType: "paper", sheetId: "paper-0" }],
  } as AppState;
  await runWithState(state, async () => {
    const result = await dashboardService.getPendingTodos(teacher, teacher.schoolId);
    expect(result.coursewares).toHaveLength(100);
    expect(result.unscannedPapers).toHaveLength(40);
    expect(result.unscannedPapers.every((paper) => paper.hasAnswerSheet)).toBe(true);
    const serialized = JSON.stringify(result);
    expect(Buffer.byteLength(serialized)).toBeLessThan(50 * 1024);
    expect(serialized).not.toContain("secret");
    expect(result.coursewares[0]).toEqual({ id: "courseware-0", title: "待编辑课件 0", status: "draft", updatedAt: timestamp });
    expect(result.unscannedPapers[0]).not.toHaveProperty("questions");
    expect(result.coursewares[0]).not.toHaveProperty("content");
    expect(await dashboardService.getPendingTodos(teacher, "another-school")).toEqual({ coursewares: [], unscannedPapers: [] });
  });
});
