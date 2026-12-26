import { describe, expect, it } from "vitest";
import type { StudentAnswerDetail } from "@/services/analytics";
import type { Chapter, KnowledgePoint, Question } from "@/types";
import {
  expandedChapterSelection,
  expandedKnowledgePointSelection,
  filterAnsweredQuestionDetails,
  filterUnansweredQuestions,
} from "./student-learning-questions";

function question(id: string, chapterIds: string[], knowledgePointIds: string[]): Question {
  return {
    id,
    teacherId: "teacher-1",
    schoolId: "school-1",
    type: "single",
    stem: `题目 ${id}`,
    options: ["A", "B"],
    answer: "A",
    analysis: "解析",
    chapterIds,
    knowledgePointIds,
    difficulty: 2,
    recommendation: 3,
    usageCount: 0,
    remark: "",
    isShared: false,
    createdAt: "2026-08-25T00:00:00.000Z",
    updatedAt: "2026-08-25T00:00:00.000Z",
  };
}

function detail(q: Question | null, recordId: string, questionId = q?.id ?? "deleted"): StudentAnswerDetail {
  return {
    record: {
      id: recordId,
      studentId: "student-1",
      questionId,
      lectureId: "lecture-1",
      isCorrect: true,
      score: "correct",
      answeredAt: "2026-08-25T00:00:00.000Z",
    },
    question: q,
  };
}

const chapters = [
  { id: "chapter-root", parentId: null },
  { id: "chapter-child", parentId: "chapter-root" },
  { id: "chapter-leaf", parentId: "chapter-child" },
  { id: "chapter-other", parentId: null },
] as Chapter[];

const knowledgePoints = [
  { id: "kp-root", parentId: null },
  { id: "kp-child", parentId: "kp-root" },
  { id: "kp-other", parentId: null },
] as KnowledgePoint[];

const rootQuestion = question("q-root", ["chapter-root"], ["kp-root"]);
const childQuestion = question("q-child", ["chapter-leaf"], ["kp-child"]);
const otherQuestion = question("q-other", ["chapter-other"], ["kp-other"]);

const answerDetails = [
  detail(rootQuestion, "record-root"),
  detail(childQuestion, "record-child"),
  detail(null, "record-deleted"),
];

describe("student learning question filters", () => {
  it("expands a selected chapter or knowledge directory to all descendants", () => {
    expect([...expandedChapterSelection(chapters, new Set(["chapter-root"]))]).toEqual([
      "chapter-root",
      "chapter-child",
      "chapter-leaf",
    ]);
    expect([...expandedKnowledgePointSelection(knowledgePoints, new Set(["kp-root"]))]).toEqual([
      "kp-root",
      "kp-child",
    ]);
  });

  it("shows all answered records when no directory is selected", () => {
    expect(filterAnsweredQuestionDetails(
      answerDetails,
      "chapter",
      new Set(),
      new Set(),
    )).toEqual(answerDetails);
  });

  it("filters answered records by the active selected directory including descendants", () => {
    const selectedChapters = expandedChapterSelection(chapters, new Set(["chapter-root"]));
    expect(filterAnsweredQuestionDetails(
      answerDetails,
      "chapter",
      selectedChapters,
      new Set(),
    ).map((item) => item.record.id)).toEqual(["record-root", "record-child"]);

    const selectedKnowledgePoints = expandedKnowledgePointSelection(knowledgePoints, new Set(["kp-root"]));
    expect(filterAnsweredQuestionDetails(
      answerDetails,
      "knowledge",
      new Set(),
      selectedKnowledgePoints,
    ).map((item) => item.record.id)).toEqual(["record-root", "record-child"]);
  });

  it("builds unanswered questions from the current answer set and selected directory", () => {
    const selectedChapters = expandedChapterSelection(chapters, new Set(["chapter-other"]));
    expect(filterUnansweredQuestions(
      [rootQuestion, childQuestion, otherQuestion],
      answerDetails,
      "chapter",
      selectedChapters,
      new Set(),
    ).map((item) => item.id)).toEqual(["q-other"]);
  });

  it("keeps only questions the taught class has not done but sibling classes have done (#1768)", () => {
    const unseen = question("q-unseen", ["chapter-root"], ["kp-root"]);
    const siblingDone = question("q-sibling", ["chapter-root"], ["kp-root"]);
    const bothDone = question("q-both", ["chapter-root"], ["kp-root"]);
    const selectedChapters = expandedChapterSelection(chapters, new Set(["chapter-root"]));
    const questions = [rootQuestion, unseen, siblingDone, bothDone];
    // 所教班级（所选学生）已做：rootQuestion（来自 answerDetails）与 bothDone。
    const details = [...answerDetails, detail(bothDone, "record-both")];

    // 未勾选：不限制，列出所教班级没做过的题。
    expect(filterUnansweredQuestions(
      questions,
      details,
      "chapter",
      selectedChapters,
      new Set(),
    ).map((item) => item.id)).toEqual(["q-unseen", "q-sibling"]);

    // 勾选“兄弟班级做过”：只保留兄弟班级做过的题（白名单/交集）。
    expect(filterUnansweredQuestions(
      questions,
      details,
      "chapter",
      selectedChapters,
      new Set(),
      new Set(["q-sibling", "q-both", "q-deleted"]),
    ).map((item) => item.id)).toEqual(["q-sibling"]);

    // 所教班级自己做过的题不会因为兄弟班级也做过而重新出现。
    expect(filterUnansweredQuestions(
      questions,
      details,
      "chapter",
      selectedChapters,
      new Set(),
      new Set(["q-root", "q-both"]),
    ).map((item) => item.id)).toEqual([]);

    // 兄弟班级没有任何做题记录：没有符合条件的题目（而不是回退到全部未做题）。
    expect(filterUnansweredQuestions(
      questions,
      details,
      "chapter",
      selectedChapters,
      new Set(),
      new Set(),
    )).toEqual([]);

    // 兄弟班级做题情况尚未就绪（null）：不做限制。
    expect(filterUnansweredQuestions(
      questions,
      details,
      "chapter",
      selectedChapters,
      new Set(),
      null,
    ).map((item) => item.id)).toEqual(["q-unseen", "q-sibling"]);

    // 白名单仍受所选目录约束。
    expect(filterUnansweredQuestions(
      questions,
      details,
      "chapter",
      expandedChapterSelection(chapters, new Set(["chapter-other"])),
      new Set(),
      new Set(["q-sibling"]),
    )).toEqual([]);
  });
});
