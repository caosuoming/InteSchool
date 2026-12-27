import { describe, expect, it, vi } from "vitest";
import type { AppState, TeacherRecord } from "../types.js";
import { runWithState } from "../runtime-db.js";
import { lectureService } from "./lecture.js";
import { examPaperService } from "./examPaper.js";
import { invokeRpc } from "../rpc.js";
import type { DatabaseStore } from "../database.js";

const teacher = { id: "teacher-1", schoolId: "school-1", subject: "数学", affiliations: [] } as TeacherRecord;
const timestamp = "2026-12-01T00:00:00Z";

function stateFixture() {
  return {
    teachers: [teacher], currentTeacherId: teacher.id,
    examPapers: [{ id: "paper", teacherId: teacher.id, schoolId: teacher.schoolId, title: "完整试卷",
      chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027", duration: 90, totalScore: 5,
      questions: [{ id: "q", stem: "正文", answer: "A", analysis: "解析", score: 5, type: "single" }],
      status: "draft", createdAt: timestamp, updatedAt: timestamp }],
    lectures: [{ id: "lecture", teacherId: teacher.id, schoolId: teacher.schoolId, title: "完整讲义",
      chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027", classIds: [], studentIds: [],
      sections: [{ id: "section", title: "正文", type: "text", content: "完整正文", children: [] }],
      version: 1, status: "draft", createdAt: timestamp, updatedAt: timestamp }],
    coursewares: [{ id: "courseware", teacherId: teacher.id, schoolId: teacher.schoolId, title: "旧课件",
      chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027", type: "ppt", content: "摘要",
      fileUrl: "/api/files/courseware", tags: [], createdAt: timestamp, updatedAt: timestamp }],
  } as AppState;
}

describe("resource list compatibility", () => {
  it("preserves full detail in legacy calls but projects only the new pages", async () => {
    const state = stateFixture();
    await runWithState(state, async () => {
      expect((await examPaperService.listPapers())[0].questions[0].stem).toBe("正文");
      expect((await lectureService.listLectures())[0].sections[0].content).toBe("完整正文");
      const page = await lectureService.listLecturePage({}, 1, 20, "updated", teacher);
      expect(page.items[0].sections).toEqual([]);
      expect(page.items[0].sectionCount).toBe(1);
    });
  });

  it("fills missing online tokens on a page only inside a writable RPC transaction", async () => {
    const state = stateFixture();
    const store = {
      loadState: vi.fn(() => state), readState: vi.fn(() => state),
      saveState: vi.fn(async (_before, next) => { Object.assign(state, next); }),
    } as unknown as DatabaseStore;
    const page = await invokeRpc(store, { userId: "u", teacherId: teacher.id, email: "", csrfToken: "", expiresAt: "2099-01-01" },
      "courseware", "listCoursewarePage", [{}, 1, 20, "updated", null]) as { items: Array<{ onlineAccessToken?: string }> };
    expect(page.items[0].onlineAccessToken).toMatch(/^[0-9a-f-]{36}$/);
    expect(store.saveState).toHaveBeenCalled();
  });
});
