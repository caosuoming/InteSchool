import { describe, expect, it } from "vitest";
import type { AppState } from "../types.js";
import type { Question } from "../../src/types/index.js";
import { runWithState } from "../runtime-db.js";
import { basketService } from "./basket.js";

const now = "2026-09-01T00:00:00.000Z";

function question(overrides: Partial<Question> = {}): Question {
  return {
    id: "question-1",
    teacherId: "teacher-1",
    schoolId: "school-1",
    type: "single",
    stem: "示例题目",
    options: ["A", "B"],
    answer: "A",
    analysis: "",
    chapterIds: [],
    knowledgePointIds: [],
    difficulty: 3,
    recommendation: 3,
    usageCount: 0,
    remark: "",
    isShared: false,
    hiddenByExamIds: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function state(): AppState {
  return {
    teachers: [],
    currentTeacherId: null,
    questions: [
      question(),
      question({ id: "shared-question", teacherId: "teacher-2", isShared: true }),
      question({ id: "foreign-question", teacherId: "teacher-2", isShared: false }),
    ],
    baskets: [
      {
        id: "basket-default", teacherId: "teacher-1", name: "默认资源篮", isDefault: true,
        questionIds: ["question-1"], materialIds: [], classIds: [], studentIds: [],
        createdAt: now, updatedAt: now,
      },
      {
        id: "basket-other", teacherId: "teacher-1", name: "其他资源篮", isDefault: false,
        questionIds: [], materialIds: [], classIds: [], studentIds: [],
        createdAt: now, updatedAt: now,
      },
      {
        id: "basket-foreign", teacherId: "teacher-2", name: "他人资源篮", isDefault: false,
        questionIds: [], materialIds: [], classIds: [], studentIds: [],
        createdAt: now, updatedAt: now,
      },
    ],
  } as unknown as AppState;
}

describe("basket question membership", () => {
  it("lists the teacher's baskets that contain a question, default first", async () => {
    const appState = state();
    await runWithState(appState, async () => {
      (appState.baskets as Array<{ id: string; teacherId: string; questionIds: string[]; isDefault?: boolean; updatedAt: string }>)
        .find((item) => item.id === "basket-other")!.questionIds = ["question-1"];

      const baskets = await basketService.listBasketsForQuestion("teacher-1", "question-1");
      expect(baskets.map((item) => item.id)).toEqual(["basket-default", "basket-other"]);
    });
  });

  it("returns an empty list for blank question ids", async () => {
    await runWithState(state(), async () => {
      await expect(basketService.listBasketsForQuestion("teacher-1", " ")).resolves.toEqual([]);
    });
  });

  it("adds and removes a question across multiple baskets in one batch", async () => {
    const appState = state();
    await runWithState(appState, async () => {
      const result = await basketService.updateQuestionBaskets(
        "teacher-1",
        "question-1",
        ["basket-other"],
        ["basket-default"],
      );
      expect(result).toEqual({
        addedBasketIds: ["basket-other"],
        removedBasketIds: ["basket-default"],
      });
      const baskets = appState.baskets as Array<{ id: string; questionIds: string[] }>;
      expect(baskets.find((item) => item.id === "basket-default")?.questionIds).toEqual([]);
      expect(baskets.find((item) => item.id === "basket-other")?.questionIds).toEqual(["question-1"]);
    });
  });

  it("rejects touching baskets owned by another teacher", async () => {
    await runWithState(state(), async () => {
      await expect(basketService.updateQuestionBaskets(
        "teacher-1",
        "question-1",
        ["basket-foreign"],
        [],
      )).rejects.toThrow("资源篮不存在或无权操作");
    });
  });

  it("rejects unreadable questions and conflicting add/remove ids", async () => {
    await runWithState(state(), async () => {
      await expect(basketService.updateQuestionBaskets(
        "teacher-1",
        "foreign-question",
        ["basket-other"],
        [],
      )).rejects.toThrow("无权访问该资源");
      await expect(basketService.updateQuestionBaskets(
        "teacher-1",
        "question-1",
        ["basket-other"],
        ["basket-other"],
      )).rejects.toThrow("参数不合法");
      await expect(basketService.updateQuestionBaskets(
        "teacher-1",
        "missing-question",
        ["basket-other"],
        [],
      )).rejects.toThrow("题目不存在");
    });
  });

  it("adds several questions to one owned basket and reports existing membership", async () => {
    const appState = state();
    await runWithState(appState, async () => {
      const result = await basketService.addQuestionsToBasket(
        "teacher-1", "basket-other", ["question-1", "shared-question", "question-1"],
      );
      expect(result).toEqual({
        addedQuestionIds: ["question-1", "shared-question"],
        alreadyContainedQuestionIds: [],
      });
      const basket = (appState.baskets as Array<{ id: string; questionIds: string[] }>)
        .find((item) => item.id === "basket-other");
      expect(basket?.questionIds).toEqual(["question-1", "shared-question"]);
      expect((appState.baskets as Array<{ id: string; questionIds: string[] }>)
        .find((item) => item.id === "basket-default")?.questionIds).toEqual(["question-1"]);
      const existing = await basketService.addQuestionsToBasket(
        "teacher-1", "basket-default", ["question-1", "shared-question"],
      );
      expect(existing).toEqual({ addedQuestionIds: ["shared-question"], alreadyContainedQuestionIds: ["question-1"] });
      expect((appState.baskets as Array<{ id: string; questionIds: string[] }>)
        .find((item) => item.id === "basket-default")?.questionIds).toEqual(["question-1", "shared-question"]);
      await expect(basketService.addQuestionsToBasket(
        "teacher-1", "basket-other", ["shared-question"],
      )).resolves.toEqual({ addedQuestionIds: [], alreadyContainedQuestionIds: ["shared-question"] });
    });
  });

  it("rejects an empty batch, another teacher's basket and an unreadable question atomically", async () => {
    const appState = state();
    await runWithState(appState, async () => {
      await expect(basketService.addQuestionsToBasket("teacher-1", "basket-other", []))
        .rejects.toThrow("请至少选择");
      await expect(basketService.addQuestionsToBasket("teacher-1", "basket-foreign", ["question-1"]))
        .rejects.toThrow("资源篮不存在或无权操作");
      await expect(basketService.addQuestionsToBasket(
        "teacher-1", "basket-other", ["shared-question", "foreign-question"],
      )).rejects.toThrow("无权访问该资源");
      const basket = (appState.baskets as Array<{ id: string; questionIds: string[] }>)
        .find((item) => item.id === "basket-other");
      expect(basket?.questionIds).toEqual([]);
    });
  });

  it("allows shared questions to be added to the teacher's own basket", async () => {
    const appState = state();
    await runWithState(appState, async () => {
      await basketService.updateQuestionBaskets("teacher-1", "shared-question", ["basket-other"], []);
      const basket = (appState.baskets as Array<{ id: string; questionIds: string[] }>)
        .find((item) => item.id === "basket-other");
      expect(basket?.questionIds).toEqual(["shared-question"]);
    });
  });
});
