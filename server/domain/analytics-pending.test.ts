import { describe, expect, it } from "vitest";
import type { AnswerRecord, ExamPaper, Lecture, PersonalClass, Question, Student, TreeNode } from "../../src/types/index.js";
import type { AppState } from "../types.js";
import { runWithState } from "../runtime-db.js";
import { analyticsService } from "./analytics.js";

const now = "2026-08-25T09:00:00.000Z";

function lecture(
  id: string,
  classIds: string[],
  studentIds: string[],
  questionIds: string[],
): Lecture {
  return {
    id,
    teacherId: "teacher-1",
    schoolId: "school-1",
    title: id,
    chapterIds: [],
    knowledgePointIds: [],
    grade: "高一",
    schoolYear: "2026-2027",
    classIds,
    studentIds,
    sections: [
      {
        id: `${id}-chapter`,
        title: "栏目",
        type: "chapter",
        content: "",
        children: questionIds.map((questionId) => ({
          id: `${id}-${questionId}`,
          title: questionId,
          type: "question" as const,
          content: "",
          questionId,
          children: [],
        })),
      },
    ],
    version: 1,
    status: "draft",
    createdAt: now,
    updatedAt: now,
  };
}

function paper(id: string, classIds: string[], studentIds: string[], questionIds: string[]): ExamPaper {
  return {
    id,
    teacherId: "teacher-1",
    schoolId: "school-1",
    title: id,
    chapterIds: [],
    knowledgePointIds: [],
    grade: "高一",
    schoolYear: "2026-2027",
    duration: 90,
    totalScore: 100,
    questions: questionIds.map((questionId, index) => ({
      id: `${id}-${index}`,
      questionId,
      stem: questionId,
      answer: "A",
      analysis: "",
      score: 10,
      type: "single",
    })),
    status: "draft",
    classIds,
    studentIds,
    createdAt: now,
    updatedAt: now,
  };
}

function state(): AppState {
  const schoolStudent: Student = {
    id: "student-school",
    name: "学校班学生",
    studentNo: "001",
    classId: "class-1",
    schoolId: "school-1",
    grade: "高一",
    status: "active",
  };
  const personalStudent: Student = {
    id: "student-personal",
    name: "个人班学生",
    studentNo: "002",
    classId: "class-other",
    schoolId: "school-1",
    grade: "高一",
    status: "active",
  };
  const inactiveStudent: Student = {
    id: "student-inactive",
    name: "非在读学生",
    studentNo: "003",
    classId: "class-1",
    schoolId: "school-1",
    grade: "高一",
    status: "graduated",
  };
  const personalClass: PersonalClass = {
    id: "personal-1",
    type: "personal",
    teacherId: "teacher-1",
    name: "个人班",
    description: "",
    studentIds: [personalStudent.id],
    createdAt: now,
  };

  return {
    teachers: [],
    currentTeacherId: null,
    students: [schoolStudent, personalStudent, inactiveStudent],
    personalClasses: [personalClass],
    lectures: [
      lecture("lecture-school", ["class-1"], [], ["q-school", "q-shared"]),
      lecture("lecture-legacy", [], [personalStudent.id], ["q-legacy"]),
      lecture("lecture-no-audience", [], [], ["q-unassigned"]),
    ],
    examPapers: [
      paper("paper-personal", [personalClass.id], [], ["q-personal", "q-shared"]),
    ],
    answerRecords: [],
    questions: [],
  };
}

function asKeys(items: Array<{ studentId: string; questionId: string }>): string[] {
  return items.map((item) => `${item.studentId}:${item.questionId}`).sort();
}

describe("pending question assignments", () => {
  it("derives pending questions from school classes, personal classes, and legacy direct students", async () => {
    const appState = state();

    await runWithState(appState, async () => {
      const assignments = await analyticsService.listPendingQuestionAssignments([
        "student-school",
        "student-personal",
        "student-inactive",
      ]);

      expect(asKeys(assignments)).toEqual([
        "student-personal:q-legacy",
        "student-personal:q-personal",
        "student-personal:q-shared",
        "student-school:q-school",
        "student-school:q-shared",
      ]);
    });
  });

  it("includes questions referenced by imported document blocks and linked exam entries", async () => {
    const appState = state();
    (appState.lectures as Lecture[]).push({
      ...lecture("lecture-block-only", ["class-1"], [], []),
      contentBlocks: [{ id: "block-1", type: "question", content: "题目", questionId: "q-from-lecture-block" }],
    });
    (appState.examPapers as ExamPaper[]).push({
      ...paper("paper-linked-block", ["class-1"], [], ["q-placeholder"]),
      questions: [{
        id: "entry-linked", stem: "题目", answer: "A", analysis: "", score: 10, type: "single",
      }],
      contentBlocks: [{
        id: "block-linked", type: "question", content: "题目", questionId: "q-from-paper-block",
        examPaperQuestionId: "entry-linked",
      }],
    });
    await runWithState(appState, async () => {
      const assignments = await analyticsService.listPendingQuestionAssignments(["student-school"]);
      expect(asKeys(assignments)).toContain("student-school:q-from-lecture-block");
      expect(asKeys(assignments)).toContain("student-school:q-from-paper-block");
    });
  });

  it("counts pending questions only for students who have not answered them", async () => {
    const appState = state();
    appState.questions = ["q-school", "q-shared"].map((id) => ({
      id,
      teacherId: "teacher-1",
      schoolId: "school-1",
      type: "single" as const,
      stem: id,
      options: ["A", "B"],
      answer: "A",
      analysis: "",
      chapterIds: ["ch-1"],
      knowledgePointIds: [],
      difficulty: 2 as const,
      recommendation: 3 as const,
      usageCount: 0,
      remark: "",
      isShared: false,
      createdAt: now,
      updatedAt: now,
    })) as Question[];
    appState.answerRecords = [{
      id: "a-1",
      studentId: "student-school",
      questionId: "q-school",
      lectureId: "lecture-school",
      isCorrect: true,
      score: "correct",
      answeredAt: now,
    }];
    const tree: TreeNode = {
      id: "root", type: "chapter", name: "全部章节", count: 0,
      children: [{ id: "ch-1", type: "chapter", name: "第一章", count: 0, children: [] }],
    };

    await runWithState(appState, async () => {
      const annotated = await analyticsService.annotateTreeWithStudentProgress(
        tree,
        ["student-school"],
        "chapter",
        undefined,
        { includeDone: false, includePending: true, basketQuestionIds: ["q-school", "q-shared"] },
      );
      expect(annotated.children[0]).toMatchObject({
        count: 2, pendingCount: 1, directPendingCount: 1, basketCount: 2,
      });
      expect(annotated.children[0].doneCount).toBeUndefined();
    });
  });

  it("removes the derived pending state when the document audience is cleared", async () => {
    const appState = state();

    await runWithState(appState, async () => {
      const before = await analyticsService.listPendingQuestionAssignments(["student-school"]);
      expect(asKeys(before)).toEqual([
        "student-school:q-school",
        "student-school:q-shared",
      ]);

      (appState.lectures as Lecture[])[0].classIds = [];

      const after = await analyticsService.listPendingQuestionAssignments(["student-school"]);
      expect(after).toEqual([]);
    });
  });
});

describe("document usage state", () => {
  it("returns only requested documents that already have answer records", async () => {
    const appState = state();
    appState.answerRecords = [
      {
        id: "answer-lecture",
        studentId: "student-school",
        questionId: "q-school",
        lectureId: "lecture-school",
        isCorrect: true,
        score: "correct",
        answeredAt: now,
      },
      {
        id: "answer-paper",
        studentId: "student-personal",
        questionId: "q-personal",
        lectureId: "paper-personal",
        isCorrect: false,
        score: "wrong",
        answeredAt: now,
      },
      {
        id: "answer-unrelated",
        studentId: "student-school",
        questionId: "q-other",
        lectureId: "other-document",
        isCorrect: true,
        score: "correct",
        answeredAt: now,
      },
    ];

    await runWithState(appState, async () => {
      expect(await analyticsService.listUsedDocumentIds([
        "paper-personal",
        "lecture-no-audience",
        "lecture-school",
        "paper-personal",
      ])).toEqual(["paper-personal", "lecture-school"]);
    });
  });
});

describe("document question completion batch", () => {
  it("marks only selected questions as done and excludes unchecked questions from pending", async () => {
    const appState = state();
    await runWithState(appState, async () => {
      const result = await analyticsService.batchSetDocumentQuestionStatus("lecture-school", ["q-school"], "done");
      expect(result).toEqual({ created: 1, cleared: 0, excluded: 1 });
      expect((appState.lectures as Lecture[])[0].excludedPendingQuestionIds).toEqual(["q-shared"]);
      expect(asKeys(await analyticsService.listPendingQuestionAssignments(["student-school"])))
        .toEqual(["student-school:q-school"]);
      expect((appState.answerRecords as AnswerRecord[] || []).map((record) => `${record.studentId}:${record.questionId}:${record.score}`))
        .toEqual(["student-school:q-school:done"]);

      const repeat = await analyticsService.batchSetDocumentQuestionStatus("lecture-school", ["q-school"], "done");
      expect(repeat.created).toBe(0);
    });
  });

  it("restores pending for selected questions without deleting scored answers", async () => {
    const appState = state();
    await runWithState(appState, async () => {
      await analyticsService.batchSetDocumentQuestionStatus("lecture-school", ["q-school", "q-shared"], "done");
      const scored = (appState.answerRecords as AnswerRecord[] || []).find((record) => record.questionId === "q-shared")!;
      scored.score = "correct";
      scored.isCorrect = true;
      const result = await analyticsService.batchSetDocumentQuestionStatus("lecture-school", ["q-school", "q-shared"], "pending");
      expect(result).toEqual({ created: 0, cleared: 1, excluded: 0 });
      expect((appState.answerRecords as AnswerRecord[] || []).map((record) => record.questionId)).toEqual(["q-shared"]);
      expect((appState.answerRecords as AnswerRecord[] || [])[0].score).toBe("correct");
      expect(asKeys(await analyticsService.listPendingQuestionAssignments(["student-school"])))
        .toEqual(["student-school:q-school", "student-school:q-shared"]);
    });
  });

  it("clears done marks and removes pending assignment for selected undone questions", async () => {
    const appState = state();
    await runWithState(appState, async () => {
      await analyticsService.batchSetDocumentQuestionStatus("lecture-school", ["q-school", "q-shared"], "done");
      const scored = (appState.answerRecords as AnswerRecord[] || []).find((record) => record.questionId === "q-shared")!;
      scored.score = "correct";
      scored.isCorrect = true;

      const result = await analyticsService.batchSetDocumentQuestionStatus("lecture-school", ["q-school", "q-shared"], "undone");
      expect(result).toEqual({ created: 0, cleared: 1, excluded: 2 });
      expect(asKeys(await analyticsService.listPendingQuestionAssignments(["student-school"])))
        .toEqual([]);
      expect((appState.lectures as Lecture[])[0].excludedPendingQuestionIds)
        .toEqual(["q-school", "q-shared"]);
      expect((appState.answerRecords as AnswerRecord[] || []).map((record) => record.questionId))
        .toEqual(["q-shared"]);
    });
  });

  it("only excludes selected questions from pending when marking undone", async () => {
    const appState = state();
    await runWithState(appState, async () => {
      const result = await analyticsService.batchSetDocumentQuestionStatus("lecture-school", ["q-school"], "undone");
      expect(result).toEqual({ created: 0, cleared: 0, excluded: 1 });
      expect((appState.lectures as Lecture[])[0].excludedPendingQuestionIds).toEqual(["q-school"]);
      expect(asKeys(await analyticsService.listPendingQuestionAssignments(["student-school"])))
        .toEqual(["student-school:q-shared"]);
    });
  });

  it("supports document-only exam questions and rejects foreign question IDs", async () => {
    const appState = state();
    const doc = paper("exam-unlinked", ["class-1"], [], []);
    doc.questions = [{ id: "local-1", stem: "题目", answer: "A", analysis: "", score: 5, type: "single" }];
    (appState.examPapers as ExamPaper[]).push(doc);
    await runWithState(appState, async () => {
      await expect(analyticsService.batchSetDocumentQuestionStatus(doc.id, ["foreign"], "done"))
        .rejects.toThrow("不属于当前文档");
      expect(await analyticsService.batchSetDocumentQuestionStatus(doc.id, [`exam-item:${doc.id}:local-1`], "done"))
        .toMatchObject({ created: 1 });
      expect((appState.answerRecords as AnswerRecord[] || []).some((record) => record.questionId === `exam-item:${doc.id}:local-1`)).toBe(true);
      const undone = await analyticsService.batchSetDocumentQuestionStatus(
        doc.id, [`exam-item:${doc.id}:local-1`], "undone",
      );
      expect(undone).toEqual({ created: 0, cleared: 1, excluded: 1 });
    });
  });
});
