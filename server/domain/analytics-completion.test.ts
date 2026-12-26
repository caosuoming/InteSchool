import { describe, expect, it, vi } from "vitest";
import type {
  AnswerRecord,
  Chapter,
  KnowledgePoint,
  Question,
  SchoolClass,
  Student,
  Teacher,
} from "../../src/types/index.js";
import type { AppState, TeacherRecord } from "../types.js";
import { runWithState } from "../runtime-db.js";
import { analyticsService } from "./analytics.js";

const now = "2026-07-30T11:30:00.000Z";

function question(id: string): Question {
  return {
    id,
    teacherId: "teacher-1",
    schoolId: "school-1",
    type: "single",
    stem: id,
    options: ["A", "B"],
    answer: "A",
    analysis: "",
    chapterIds: ["chapter-1"],
    knowledgePointIds: ["point-1"],
    difficulty: 2,
    recommendation: 3,
    usageCount: 0,
    remark: "",
    isShared: false,
    hiddenByExamIds: [],
    createdAt: now,
    updatedAt: now,
  };
}

function state(): AppState {
  const student: Student = {
    id: "student-1",
    name: "测试学生",
    studentNo: "001",
    classId: "class-1",
    schoolId: "school-1",
    grade: "高一",
    status: "active",
  };
  const chapter: Chapter = {
    id: "chapter-1",
    schoolId: "school-1",
    parentId: null,
    name: "集合",
    order: 1,
    level: 0,
    questionCount: 2,
  };
  const point: KnowledgePoint = {
    id: "point-1",
    schoolId: "school-1",
    parentId: null,
    chapterId: "chapter-1",
    name: "集合的概念",
    order: 1,
    level: 0,
    questionCount: 2,
  };
  const childPoint: KnowledgePoint = {
    id: "point-child",
    schoolId: "school-1",
    parentId: point.id,
    name: "子集",
    order: 2,
    level: 1,
    questionCount: 0,
  };
  const existing: AnswerRecord = {
    id: "answer-correct",
    studentId: student.id,
    questionId: "question-scored",
    lectureId: "lecture-1",
    isCorrect: true,
    score: "correct",
    source: "manual",
    answeredAt: now,
  };

  return {
    teachers: [],
    currentTeacherId: null,
    students: [student],
    chapters: [chapter],
    knowledgePoints: [point, childPoint],
    questions: [question("question-scored"), question("question-done")],
    answerRecords: [existing],
  };
}

describe("school question statistics", () => {
  it("uses the SQL aggregate without reading full question and answer collections", async () => {
    const appState = state();
    const expected = [{ questionId: "question-scored", scoreRate: 1, studentCount: 1 }];
    const getSchoolQuestionStats = vi.fn().mockResolvedValue(expected);
    Object.defineProperties(appState, {
      questions: { get: () => { throw new Error("不应全量读取题库"); } },
      answerRecords: { get: () => { throw new Error("不应全量读取答题记录"); } },
    });
    await runWithState(appState, async () => {
      await expect(analyticsService.getSchoolQuestionStats("school-1", ["question-scored"], { id: "teacher-1" } as TeacherRecord))
        .resolves.toEqual(expected);
    }, { getSchoolQuestionStats });
    expect(getSchoolQuestionStats).toHaveBeenCalledWith("school-1", ["question-scored"], "teacher-1");
  });

  it("scopes stats to the active school, counts unique students, and uses each student's latest answer", async () => {
    const appState = state();
    const sharedQuestion = {
      ...question("question-shared"),
      teacherId: "teacher-2",
      schoolId: "school-2",
      isShared: true,
    };
    const privateQuestion = {
      ...question("question-private"),
      teacherId: "teacher-2",
      schoolId: "school-2",
      isShared: false,
    };
    appState.questions = [...appState.questions as Question[], sharedQuestion, privateQuestion];
    appState.students = [
      ...appState.students as Student[],
      {
        id: "student-2",
        name: "同校学生二",
        studentNo: "002",
        classId: "class-1",
        schoolId: "school-1",
        grade: "高一",
        status: "active",
      },
      {
        id: "student-other-school",
        name: "外校学生",
        studentNo: "003",
        classId: "class-2",
        schoolId: "school-2",
        grade: "高一",
        status: "active",
      },
    ];
    appState.answerRecords = [
      ...appState.answerRecords as AnswerRecord[],
      {
        id: "shared-student-1-old",
        studentId: "student-1",
        questionId: sharedQuestion.id,
        lectureId: "lecture-old",
        isCorrect: false,
        score: "wrong",
        answeredAt: "2026-07-29T10:00:00.000Z",
      },
      {
        id: "shared-student-1-new",
        studentId: "student-1",
        questionId: sharedQuestion.id,
        lectureId: "lecture-new",
        isCorrect: true,
        score: "correct",
        answeredAt: "2026-07-30T10:00:00.000Z",
      },
      {
        id: "shared-student-2-scored",
        studentId: "student-2",
        questionId: sharedQuestion.id,
        lectureId: "lecture-score",
        isCorrect: false,
        score: "partial",
        answeredAt: "2026-07-30T09:00:00.000Z",
      },
      {
        id: "shared-student-2-done",
        studentId: "student-2",
        questionId: sharedQuestion.id,
        lectureId: "lecture-done",
        isCorrect: false,
        score: "done",
        answeredAt: "2026-07-30T11:00:00.000Z",
      },
      {
        id: "shared-other-school",
        studentId: "student-other-school",
        questionId: sharedQuestion.id,
        lectureId: "lecture-other",
        isCorrect: false,
        score: "wrong",
        answeredAt: "2026-07-30T11:15:00.000Z",
      },
      {
        id: "done-only",
        studentId: "student-1",
        questionId: "question-done",
        lectureId: "lecture-done-only",
        isCorrect: false,
        score: "done",
        answeredAt: "2026-07-30T11:20:00.000Z",
      },
    ];

    await runWithState(appState, async () => {
      const teacher = { id: "teacher-1" } as TeacherRecord;
      const stats = await analyticsService.getSchoolQuestionStats(
        "school-1",
        [sharedQuestion.id, "question-done", "question-scored", privateQuestion.id],
        teacher,
      );

      expect(stats.find((item) => item.questionId === sharedQuestion.id)).toEqual({
        questionId: sharedQuestion.id,
        scoreRate: 0.75,
        studentCount: 2,
      });
      expect(stats.find((item) => item.questionId === "question-done")).toEqual({
        questionId: "question-done",
        scoreRate: null,
        studentCount: 1,
      });
      expect(stats.find((item) => item.questionId === "question-scored")).toEqual({
        questionId: "question-scored",
        scoreRate: 1,
        studentCount: 1,
      });
      expect(stats.some((item) => item.questionId === privateQuestion.id)).toBe(false);
    });
  });
});

describe("hierarchical knowledge mastery", () => {
  it("rolls descendant records into directory nodes without double counting", async () => {
    const appState = state();
    const childQuestion = {
      ...question("question-child"),
      knowledgePointIds: ["point-1", "point-child"],
    };
    appState.questions = [childQuestion];
    appState.answerRecords = [{
      id: "answer-child",
      studentId: "student-1",
      questionId: childQuestion.id,
      lectureId: "lecture-1",
      isCorrect: false,
      score: "partial",
      source: "manual",
      answeredAt: now,
    }];

    await runWithState(appState, async () => {
      const mastery = await analyticsService.getKnowledgeMastery(["student-1"], "school-1");
      expect(mastery.find((item) => item.knowledgePointId === "point-1")).toMatchObject({
        totalAttempts: 1,
        correctCount: 0,
        partialCount: 1,
        wrongCount: 0,
        correctRate: 0,
        masteryLevel: "weak",
      });
      expect(mastery.find((item) => item.knowledgePointId === "point-child")).toMatchObject({
        totalAttempts: 1,
        partialCount: 1,
      });
    });
  });
});

describe("neutral completed answer records", () => {
  it("stores completed records while excluding them from correctness and mastery denominators", async () => {
    const appState = state();

    await runWithState(appState, async () => {
      const saved = await analyticsService.batchSaveAnswerRecords([
        {
          studentId: "student-1",
          questionId: "question-done",
          lectureId: "lecture-1",
          score: "done",
          source: "manual",
        },
      ]);

      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({ score: "done", isCorrect: false });

      const records = await analyticsService.listAnswerRecordsByStudent("student-1");
      expect(records.map((record) => record.score).sort()).toEqual(["correct", "done"]);

      const [studentStat] = await analyticsService.getStudentStats("school-1");
      expect(studentStat).toMatchObject({ answerCount: 2, correctRate: 1 });

      const questionStats = await analyticsService.getQuestionStats("school-1");
      expect(questionStats.find((item) => item.question.id === "question-done")).toMatchObject({
        answerCount: 1,
        correctRate: 0,
      });

      const weakness = await analyticsService.getQuestionWeaknessScore(
        "school-1",
        ["student-1"],
      );
      expect(weakness.get("question-done")).toBe(0.5);

      const mastery = await analyticsService.getKnowledgeMastery(["student-1"], "school-1");
      expect(mastery[0]).toMatchObject({
        knowledgePointPath: ["集合的概念"],
        totalAttempts: 1,
        doneCount: 1,
        correctCount: 1,
        partialCount: 0,
        wrongCount: 0,
        correctRate: 1,
      });
      expect(mastery.find((item) => item.knowledgePointId === "point-child")).toMatchObject({
        knowledgePointPath: ["集合的概念", "子集"],
      });
    });
  });
});

describe("school tutoring weaknesses", () => {
  it("compares scored students with their grade, includes partial and exact scores, and ignores unscored or inactive students", async () => {
    const appState = state();
    const cls = { id: "class-1", type: "school", schoolId: "school-1", grade: "高一", gradeId: "g1", status: "active", name: "一班" } as SchoolClass;
    appState.schoolClasses = [cls, { ...cls, id: "class-2", name: "二班" }, { ...cls, id: "class-3", gradeId: "g2" }];
    const student = appState.students[0];
    appState.students = [student, { ...student, id: "student-2", classId: "class-2" },
      { ...student, id: "student-3", classId: "class-1" },
      { ...student, id: "student-4", classId: "class-1", status: "suspended" },
      { ...student, id: "student-5", classId: "class-3" }];
    const answer = appState.answerRecords[0];
    appState.answerRecords = [
      { ...answer, score: "partial", isCorrect: false, earnedScore: 2, maxScore: 5 },
      { ...answer, id: "a2", studentId: "student-2", score: "correct" },
      { ...answer, id: "a3", studentId: "student-3", score: "done", isCorrect: false },
      { ...answer, id: "a4", studentId: "student-4", score: "wrong", isCorrect: false },
      { ...answer, id: "a5", studentId: "student-5", score: "wrong", isCorrect: false },
    ];
    await runWithState(appState, async () => {
      const teacher = { id: "teacher-1", schoolId: "school-1" } as Teacher;
      const result = await analyticsService.getSchoolTutoringWeakness("class-1", false, "school-1", teacher);
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({ knowledgePointId: "point-1", weakStudentCount: 1, trainedStudentCount: 1, targetRate: 0.4 });
      expect(result[0].gradeRate).toBeCloseTo(0.7);
      expect(result[0].weakness).toBeCloseTo(0.3);
      expect(await analyticsService.getSchoolTutoringWeakness("class-2", false, "school-1", teacher)).toEqual([]);
      const grade = await analyticsService.getSchoolTutoringWeakness("class-1", true, "school-1", teacher);
      expect(grade[0]).toMatchObject({ weakStudentCount: 1, trainedStudentCount: 2 });
      expect(grade[0].weakness).toBeCloseTo(0.3);
      await expect(analyticsService.getSchoolTutoringWeakness("class-1", false, "school-2", teacher)).rejects.toThrow("无权");
    });
  });
});
