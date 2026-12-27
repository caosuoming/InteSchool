// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { DatabaseStore } from "./database.js";
import type { AppState, SessionUser, TeacherRecord } from "./types.js";
import { invokeRpc } from "./rpc.js";
import { lectureService } from "./domain/lecture.js";
import { examPaperService } from "./domain/examPaper.js";
import { runWithState } from "./runtime-db.js";

const teacher = {
  id: "teacher-1", schoolId: "school-1", subject: "数学", affiliations: [],
} as TeacherRecord;
const session = { userId: "u", teacherId: teacher.id, email: "", csrfToken: "c", expiresAt: "2099-01-01" } as SessionUser;

function setup() {
  const timestamp = "2026-12-01T00:00:00Z";
  const paper = {
    id: "paper-1", teacherId: teacher.id, schoolId: teacher.schoolId, title: "已发布答题卡",
    chapterIds: ["chapter-1"], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027",
    duration: 90, totalScore: 100, status: "published", createdAt: timestamp, updatedAt: timestamp,
    hasAnswerSheet: true, answerSheetRevisionId: "rev-1", answerSheetPublishedAt: timestamp,
    questions: [{ id: "q", stem: "x".repeat(10000), answer: "secret", analysis: "secret", score: 5, type: "short" }],
  };
  const state = {
    teachers: [teacher], currentTeacherId: teacher.id,
    examPapers: [paper, { ...paper, id: "paper-2", title: "未发布", answerSheetPublishedAt: undefined }],
    lectures: [], materials: [], coursewares: [], documents: [], questions: [], baskets: [],
  } as AppState;
  const store = {
    loadState: vi.fn(() => state), saveState: vi.fn(), readState: vi.fn(() => state),
  } as unknown as DatabaseStore;
  return { state, store, timestamp };
}

describe("paged resource RPC scope and projections", () => {
  it("rejects spoofed owner and school, and returns only active answer sheets for the bound identity", async () => {
    const { store } = setup();
    await expect(invokeRpc(store, session, "lecture", "listAnswerSheetPage", [
      { teacherId: "another-teacher", schoolId: "another-school" }, 1, 20, "updated", null,
    ])).rejects.toThrow("无权");
    const page = await invokeRpc(store, session, "lecture", "listAnswerSheetPage", [{}, 1, 20, "updated", null]) as {
      items: Array<Record<string, unknown>>; total: number;
    };
    expect(page.total).toBe(1);
    expect(page.items.map((item) => item.id)).toEqual(["paper-1"]);
    expect(page.items[0].questions).toEqual([]);
    expect(page.items[0].questionCount).toBe(1);
    expect(JSON.stringify(page)).not.toContain("secret");
  });

  it("sorts paper and lecture answer sheets as one SQL page", async () => {
    const { state, timestamp } = setup();
    const lecture = {
      id: "lecture-1", teacherId: teacher.id, schoolId: teacher.schoolId, title: "讲义答题卡",
      chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027",
      classIds: [], studentIds: [], version: 1, status: "draft", createdAt: timestamp,
      updatedAt: "2026-12-02T00:00:00Z", hasAnswerSheet: true, answerSheetRevisionId: "rev-l",
      answerSheetPublishedAt: timestamp, sections: [{ id: "s", title: "正文", type: "text", content: "secret", children: [] }],
    };
    state.lectures = [lecture];
    await runWithState(state, async () => {
      const page = await lectureService.listAnswerSheetPage({}, 1, 1, "updated", teacher);
      expect(page.total).toBe(2);
      expect(page.items.map((item) => item.id)).toEqual(["lecture-1"]);
      const second = await examPaperService.listAnswerSheetPapers({}, 2, 1, "updated", teacher);
      expect(second.items.map((item) => item.id)).toEqual(["paper-1"]);
      expect(second.total).toBe(1);
    });
  });

  it("keeps full content only in explicitly requested backup resources", async () => {
    const { store } = setup();
    const result = await invokeRpc(store, session, "resourceExport", "getCompleteResources", [null, "school-1"]) as {
      examPapers: Array<{ id: string; questions: Array<{ answer: string }> }>;
    };
    expect(result.examPapers[0].questions[0].answer).toBe("secret");
    await expect(invokeRpc(store, session, "resourceExport", "getCompleteResources", [null, "school-2"])).rejects.toThrow("无权");
  });
});
