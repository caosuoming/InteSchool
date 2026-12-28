// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { DatabaseStore } from "./database.js";
import type { AppState, SessionUser, TeacherRecord } from "./types.js";
import { invokeRpc } from "./rpc.js";

const teacher: TeacherRecord = {
  id: "teacher-1", email: "teacher@example.com", name: "Teacher", avatar: "",
  schoolId: "school-1", subject: "数学", status: "active", role: "teacher",
  roles: ["teacher"], subjectGroupIds: [], prepGroupIds: [],
  affiliations: [{ id: "aff-1", schoolId: "school-1", subject: "数学", status: "active", isCurrent: true }],
  currentAffiliationId: "aff-1", createdAt: "2026-01-01T00:00:00Z",
};

const session: SessionUser = {
  userId: "user-1", teacherId: teacher.id, email: teacher.email,
  csrfToken: "csrf", expiresAt: "2099-01-01T00:00:00Z",
};

function fixture(): { state: AppState; store: DatabaseStore } {
  const state: AppState = {
    teachers: [structuredClone(teacher)], currentTeacherId: teacher.id,
    questions: [{
      id: "question-1", teacherId: teacher.id, schoolId: "school-1",
      type: "single", stem: "Math question", options: ["1", "2"], answer: "1",
      analysis: "", chapterIds: [], knowledgePointIds: [], difficulty: 3, recommendation: 3,
      usageCount: 0, remark: "", isShared: false, hiddenByExamIds: [],
      createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
    }],
    baskets: [
      {
        id: "basket-a", teacherId: teacher.id, name: "数学篮", subject: "数学", isDefault: true,
        questionIds: ["question-1"], materialIds: [], createdAt: "2026-01-01", updatedAt: "2026-01-01",
      },
      {
        id: "basket-b", teacherId: teacher.id, name: "备用篮", subject: "数学",
        questionIds: [], materialIds: [], createdAt: "2026-01-02", updatedAt: "2026-01-02",
      },
      {
        id: "basket-other", teacherId: "teacher-2", name: "他人篮", subject: "数学",
        questionIds: [], materialIds: [], createdAt: "2026-01-02", updatedAt: "2026-01-02",
      },
    ],
    examPapers: [], lectures: [], coursewares: [], materials: [], resourceFolders: [],
    shareRecords: [], knowledgePoints: [], chapters: [], creditTransactions: [],
  } as unknown as AppState;
  const store = { loadState: vi.fn(() => state), saveState: vi.fn() } as unknown as DatabaseStore;
  return { state, store };
}

describe("basket membership RPC", () => {
  it("lists baskets containing the question and batch updates them", async () => {
    const { state, store } = fixture();

    const containing = await invokeRpc(store, session, "basket", "listBasketsForQuestion", [
      teacher.id, "question-1",
    ]) as Array<{ id: string }>;
    expect(containing.map((item) => item.id)).toEqual(["basket-a"]);

    const result = await invokeRpc(store, session, "basket", "updateQuestionBaskets", [
      teacher.id, "question-1", ["basket-b"], ["basket-a"],
    ]);
    expect(result).toEqual({ addedBasketIds: ["basket-b"], removedBasketIds: ["basket-a"] });
    expect((state.baskets as Array<{ id: string; questionIds: string[] }>)
      .find((item) => item.id === "basket-b")?.questionIds).toEqual(["question-1"]);

    const remaining = await invokeRpc(store, session, "basket", "listBasketsForQuestion", [
      teacher.id, "question-1",
    ]) as Array<{ id: string }>;
    expect(remaining.map((item) => item.id)).toEqual(["basket-b"]);
  });

  it("adds multiple questions through the authenticated batch endpoint", async () => {
    const { state, store } = fixture();
    const result = await invokeRpc(store, session, "basket", "addQuestionsToBasket", [
      teacher.id, "basket-b", ["question-1", "question-1"],
    ]);
    expect(result).toEqual({ addedQuestionIds: ["question-1"], alreadyContainedQuestionIds: [] });
    expect((state.baskets as Array<{ id: string; questionIds: string[] }>)
      .find((item) => item.id === "basket-b")?.questionIds).toEqual(["question-1"]);
  });

  it("rejects changing another teacher's identity or basket", async () => {
    const { store } = fixture();

    await expect(invokeRpc(store, session, "basket", "updateQuestionBaskets", [
      "teacher-2", "question-1", ["basket-b"], [],
    ])).rejects.toThrow("无权以其他教师身份执行操作");

    await expect(invokeRpc(store, session, "basket", "updateQuestionBaskets", [
      teacher.id, "question-1", ["basket-other"], [],
    ])).rejects.toThrow("资源篮不存在或无权操作");

    await expect(invokeRpc(store, session, "basket", "addQuestionsToBasket", [
      "teacher-2", "basket-b", ["question-1"],
    ])).rejects.toThrow("无权以其他教师身份执行操作");
    await expect(invokeRpc(store, session, "basket", "addQuestionsToBasket", [
      teacher.id, "basket-other", ["question-1"],
    ])).rejects.toThrow("资源篮不存在或无权操作");

    await expect(invokeRpc(store, session, "basket", "listBasketsForQuestion", [
      "teacher-2", "question-1",
    ])).rejects.toThrow("无权以其他教师身份执行操作");
  });

  it("does not expose baskets from another subject", async () => {
    const { state, store } = fixture();
    teacher.subject = "英语";
    state.teachers[0].subject = "英语";
    state.teachers[0].affiliations[0].subject = "英语";

    const result = await invokeRpc(store, session, "basket", "listBasketsForQuestion", [
      teacher.id, "question-1",
    ]) as Array<{ id: string }>;
    expect(result).toEqual([]);
  });
});
