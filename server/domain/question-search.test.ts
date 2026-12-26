import { describe, expect, it, vi } from "vitest";
import type { Question } from "../../src/types/index.js";
import type { AppState } from "../types.js";
import type { TeacherRecord } from "../types.js";
import { runWithState } from "../runtime-db.js";
import { questionService } from "./question.js";

const now = "2026-07-30T10:00:00.000Z";

function question(id: string, overrides: Partial<Question>): Question {
  return {
    id,
    teacherId: "teacher-1",
    schoolId: "school-1",
    type: "single",
    stem: "默认题干",
    options: ["A", "B"],
    answer: "默认答案",
    analysis: "默认解析",
    summary: "默认总结",
    chapterIds: [],
    knowledgePointIds: [],
    difficulty: 2,
    recommendation: 3,
    usageCount: 0,
    remark: "",
    remarks: [],
    isShared: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function state(questions: Question[]): AppState {
  return {
    teachers: [],
    currentTeacherId: null,
    questions,
  };
}

describe("question keyword search", () => {
  it("requires all whitespace-separated keywords across selected fields", async () => {
    const questions = [
      question("both", { stem: "函数 ABC", analysis: "求最值" }),
      question("one", { stem: "函数 ABC" }),
      question("same-field", { stem: "求最值的函数 abc" }),
    ];
    await runWithState(state(questions), async () => {
      const result = await questionService.listQuestions({ keyword: "  最值　ABC  " });
      expect(result.map((item) => item.id)).toEqual(["both", "same-field"]);
      const restricted = await questionService.listQuestions({ keyword: "ABC 最值", searchFields: ["stem"] });
      expect(restricted.map((item) => item.id)).toEqual(["same-field"]);
    });
  });

  it("searches summary when no field is selected", async () => {
    const questions = [
      question("summary-match", { summary: "用配方法求最值" }),
      question("no-match", { summary: "使用判别式" }),
    ];

    await runWithState(state(questions), async () => {
      const result = await questionService.listQuestions({ keyword: "配方法" });
      expect(result.map((item) => item.id)).toEqual(["summary-match"]);
    });
  });

  it("limits matching to selected fields", async () => {
    const questions = [
      question("stem-match", { stem: "关键词只在题干", analysis: "其他内容" }),
      question("analysis-match", { stem: "其他内容", analysis: "关键词只在解析" }),
    ];

    await runWithState(state(questions), async () => {
      const result = await questionService.listQuestions({
        keyword: "关键词",
        searchFields: ["analysis"],
      });
      expect(result.map((item) => item.id)).toEqual(["analysis-match"]);
    });
  });

  it("searches both legacy and structured remarks", async () => {
    const questions = [
      question("legacy-remark", { remark: "适合课堂例题" }),
      question("structured-remark", {
        remarks: [{
          id: "remark-1",
          content: "学生容易漏写定义域",
          createdAt: now,
          updatedAt: now,
        }],
      }),
    ];

    await runWithState(state(questions), async () => {
      const legacy = await questionService.listQuestions({
        keyword: "课堂例题",
        searchFields: ["remark"],
      });
      const structured = await questionService.listQuestions({
        keyword: "定义域",
        searchFields: ["remark"],
      });
      expect(legacy.map((item) => item.id)).toEqual(["legacy-remark"]);
      expect(structured.map((item) => item.id)).toEqual(["structured-remark"]);
    });
  });
});

describe("question pagination", () => {
  it("filters visibility before counting, sorts, and returns only the requested page", async () => {
    const questions = [
      question("owned-low", { teacherId: "teacher-1", usageCount: 20 }),
      question("owned-high", { teacherId: "teacher-1", usageCount: 0 }),
      question("shared", { teacherId: "teacher-2", isShared: true, usageCount: 50 }),
      question("private-other", { teacherId: "teacher-2", isShared: false, usageCount: 99 }),
    ];
    const teacher = { id: "teacher-1", schoolId: "school-1" } as TeacherRecord;
    const appState = state(questions);
    appState.examPapers = [
      { id: "paper-high-1", questions: [{ questionId: "owned-high" }] },
      { id: "paper-high-2", questions: [{ questionId: "owned-high" }] },
      { id: "paper-high-3", questions: [{ questionId: "owned-high" }] },
      { id: "paper-shared-1", questions: [{ questionId: "shared" }] },
      { id: "paper-shared-2", questions: [{ questionId: "shared" }] },
      { id: "paper-low-1", questions: [{ questionId: "owned-low" }] },
    ];

    await runWithState(appState, async () => {
      const result = await questionService.listQuestionPage(
        { schoolId: "school-1" },
        2,
        1,
        "usage",
        teacher,
      );

      expect(result.total).toBe(3);
      expect(result.items.map((item) => item.id)).toEqual(["shared"]);
    });
  });

  it("filters and sorts use-mode criteria before pagination without exposing private questions", async () => {
    const teacher = { id: "teacher-1", schoolId: "school-1" } as TeacherRecord;
    const questions = [
      question("high", { knowledgePointIds: ["high"] }),
      question("low", { knowledgePointIds: ["low"] }),
      question("untrained", { knowledgePointIds: ["none"] }),
      question("private", { teacherId: "teacher-2", knowledgePointIds: ["low"] }),
    ];
    await runWithState(state(questions), async () => {
      const criteria = { trainingStatus: "trained" as const, mastery: [
        { knowledgePointId: "high", totalAttempts: 4, correctRate: 0.8 },
        { knowledgePointId: "low", totalAttempts: 4, correctRate: 0.25 },
        { knowledgePointId: "none", totalAttempts: 0, correctRate: 0 },
      ] };
      const first = await questionService.listQuestionPage({}, 1, 1, "newest", teacher, criteria);
      const second = await questionService.listQuestionPage({}, 2, 1, "newest", teacher, criteria);
      expect(first.total).toBe(2);
      expect(first.items.map((item) => item.id)).toEqual(["low"]);
      expect(second.items.map((item) => item.id)).toEqual(["high"]);
      const done = await questionService.listQuestionPage({}, 1, 20, "newest", teacher, { answeredOnlyIds: ["private", "high"] });
      expect(done.items.map((item) => item.id)).toEqual(["high"]);
      const empty = await questionService.listQuestionPage({}, 1, 20, "newest", teacher, { answeredOnlyIds: [] });
      expect(empty.total).toBe(0);
      // #1768：“兄弟班级做过的题”白名单，只保留所选班级没做过但同年级其它班级做过的题。
      const siblingOnly = await questionService.listQuestionPage({}, 1, 20, "newest", teacher, { onlyQuestionIds: ["low", "untrained", "private"] });
      expect(siblingOnly.total).toBe(2);
      expect(siblingOnly.items.map((item) => item.id).sort()).toEqual(["low", "untrained"]);
      const siblingNone = await questionService.listQuestionPage({}, 1, 20, "newest", teacher, { onlyQuestionIds: [] });
      expect(siblingNone.total).toBe(0);
      expect(siblingNone.items).toEqual([]);
      // 与 answeredOnlyIds 同时给出时取交集。
      const both = await questionService.listQuestionPage({}, 1, 20, "newest", teacher, { answeredOnlyIds: ["low", "high"], onlyQuestionIds: ["low", "untrained"] });
      expect(both.items.map((item) => item.id)).toEqual(["low"]);
      // 白名单不影响分页：先过滤再分页。
      const siblingPage1 = await questionService.listQuestionPage({}, 1, 1, "newest", teacher, { onlyQuestionIds: ["low", "untrained"] });
      const siblingPage2 = await questionService.listQuestionPage({}, 2, 1, "newest", teacher, { onlyQuestionIds: ["low", "untrained"] });
      expect(siblingPage1.total).toBe(2);
      expect(siblingPage2.total).toBe(2);
      expect([...siblingPage1.items, ...siblingPage2.items].map((item) => item.id).sort())
        .toEqual(["low", "untrained"]);
    });
  });

  it.each(["chapter", "knowledge", "method"] as const)("iterates %s facets across all matching pages", async (kind) => {
    const teacher = { id: "teacher-1", schoolId: "school-1" } as TeacherRecord;
    const field = kind === "chapter" ? "chapterIds" : kind === "knowledge" ? "knowledgePointIds" : "thoughtMethodIds";
    const questions = [
      question("many", { [field]: ["a", "b", "c", "b"] }),
      question("few", { [field]: ["a"] }),
      question("middle", { [field]: ["a", "b"] }),
      question("unrelated", { [field]: ["b"] }),
      question("private", { teacherId: "teacher-2", [field]: ["a", "secret"] }),
    ];
    await runWithState(state(questions), async () => {
      const filter = { [field]: ["a"] };
      const first = await questionService.listQuestionPage(filter, 1, 1, "newest", teacher, { directory: { kind, requiredIds: [], preferFewer: true } });
      expect(first.total).toBe(3);
      expect(first.items.map(q => q.id)).toEqual(["few"]);
      expect(first.directoryFacets).toEqual([{ id: "b", count: 2 }, { id: "c", count: 1 }]);
      const refined = await questionService.listQuestionPage(filter, 1, 1, "newest", teacher, { directory: { kind, requiredIds: ["b"], preferFewer: true } });
      expect(refined.total).toBe(2);
      expect(refined.items.map(q => q.id)).toEqual(["middle"]);
      expect(refined.directoryFacets).toEqual([{ id: "c", count: 1 }]);
      const final = await questionService.listQuestionPage(filter, 1, 1, "newest", teacher, { directory: { kind, requiredIds: ["b", "c"], preferFewer: true } });
      expect(final.items.map(q => q.id)).toEqual(["many"]);
      expect(final.directoryFacets).toEqual([]);
      const manual = await questionService.listQuestionPage(filter, 1, 1, "newest", teacher, { directory: { kind, requiredIds: [], preferFewer: false } });
      expect(manual.items.map(q => q.id)).toEqual(["many"]);
    });
  });

  it("keeps teacher subject-filtered pages on indexed pagination", async () => {
    const teacher = { id: "teacher-1", schoolId: "school-1" } as TeacherRecord;
    const filter = { teacherId: teacher.id, subject: "数学" };
    const backendPage = { items: [question("math", { subject: "数学" })], total: 1 };
    const searchQuestionPage = vi.fn().mockResolvedValue(backendPage);
    const searchQuestions = vi.fn().mockRejectedValue(new Error("full bank scan is forbidden"));

    await runWithState(state([]), async () => {
      const page = await questionService.listQuestionPage(filter, 1, 20, "newest", teacher);
      expect(page.items.map((item) => item.id)).toEqual(["math"]);
      expect(page.total).toBe(1);
    }, { searchQuestionPage, searchQuestions });

    expect(searchQuestionPage).toHaveBeenCalledWith(filter, 1, 20, "newest", teacher.id, undefined);
    expect(searchQuestions).not.toHaveBeenCalled();
  });

  it("returns indexed directory facets and their display names without a full-bank fallback", async () => {
    const teacher = { id: "teacher-1", schoolId: "school-1" } as TeacherRecord;
    const filter = { teacherId: teacher.id, chapterIds: ["a"] };
    const backendPage = {
      items: [question("few", { chapterIds: ["a"] })], total: 2,
      directoryFacets: [{ id: "b", count: 1 }],
    };
    const searchQuestionPage = vi.fn().mockResolvedValue(backendPage);
    const searchQuestions = vi.fn().mockRejectedValue(new Error("full bank scan is forbidden"));
    const appState = state([]);
    appState.teachers = [teacher];
    appState.directoryCatalogs = [];
    appState.chapters = [
      { id: "a", teacherId: teacher.id, schoolId: "school-1", parentId: null, name: "章节 A", order: 0, level: 0 },
      { id: "b", teacherId: teacher.id, schoolId: "school-1", parentId: null, name: "章节 B", order: 1, level: 0 },
    ];
    await runWithState(appState, async () => {
      const page = await questionService.listQuestionPage(filter, 1, 20, "newest", teacher, {
        directory: { kind: "chapter", requiredIds: [], preferFewer: true },
      });
      expect(page.directoryFacets).toEqual([{ id: "b", count: 1 }]);
      expect(page.directoryNames.chapter).toEqual({ a: "章节 A", b: "章节 B" });
    }, { searchQuestionPage, searchQuestions });
    expect(searchQuestionPage).toHaveBeenCalledWith(filter, 1, 20, "newest", teacher.id, {
      kind: "chapter", requiredIds: [], preferFewer: true,
    });
    expect(searchQuestions).not.toHaveBeenCalled();
  });

  it("delegates pagination to the database backend when available", async () => {
    const teacher = { id: "teacher-1", schoolId: "school-1" } as TeacherRecord;
    const backendPage = {
      items: [question("db-page", { usageCount: 7 })],
      total: 73,
    };
    const searchQuestions = vi.fn().mockRejectedValue(new Error("full search should not run"));
    const searchQuestionPage = vi.fn().mockResolvedValue(backendPage);

    await runWithState(state([]), async () => {
      const result = await questionService.listQuestionPage(
        { teacherId: teacher.id, keyword: "函数" },
        3,
        20,
        "recentUse",
        teacher,
      );
      expect(result).toEqual({
        ...backendPage,
        directoryNames: { chapter: {}, knowledge: {}, method: {} },
        items: [expect.objectContaining({ id: "db-page", usageCount: 0 })],
      });
    }, { searchQuestions, searchQuestionPage });

    expect(searchQuestionPage).toHaveBeenCalledWith(
      { teacherId: teacher.id, keyword: "函数" },
      3,
      20,
      "recentUse",
      teacher.id,
      undefined,
    );
    expect(searchQuestions).not.toHaveBeenCalled();
  });
});

describe("question category search", () => {
  it("matches primary legacy categories and additive categories independently", async () => {
    const questions = [
      question("legacy", { category: "practice" }),
      question("multi-method", { category: "exam", categories: ["exam", "一题多解"] }),
      question("multi-part", { categories: ["一题多问"] }),
    ];
    await runWithState(state(questions), async () => {
      expect((await questionService.listQuestions({ category: ["practice"] })).map((item) => item.id)).toEqual(["legacy"]);
      expect((await questionService.listQuestions({ category: ["一题多解"] })).map((item) => item.id)).toEqual(["multi-method"]);
      expect((await questionService.listQuestions({ category: ["一题多问", "exam"] })).map((item) => item.id))
        .toEqual(["multi-method", "multi-part"]);
    });
  });
});
