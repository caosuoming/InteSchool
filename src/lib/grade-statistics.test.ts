import { describe, expect, it } from "vitest";
import type { GradeExamSettings } from "../types/index.js";
import {
  buildDefaultGradeSettings,
  calculateGradeRecords,
  defaultClassRankingSubjects,
  ensureExamAttendance,
  gradeAttendance,
  gradeTotalSubjects,
  inferClassSubjectAvailability,
  inferStatisticSubjectsFromSelections,
  normalizeGradeSettings,
  validateAssignmentRules,
} from "./grade-statistics.js";

const baseRecords = [
  {
    id: "score-1",
    studentId: "student-1",
    studentName: "甲",
    studentNo: "001",
    classId: "class-1",
    className: "高一(1)班",
    scores: { 数学: 100, 化学: 90 },
  },
  {
    id: "score-2",
    studentId: "student-2",
    studentName: "乙",
    studentNo: "002",
    classId: "class-1",
    className: "高一(1)班",
    scores: { 数学: 90, 化学: 70 },
  },
  {
    id: "score-3",
    studentId: "student-3",
    studentName: "丙",
    studentNo: "003",
    classId: "class-2",
    className: "高一(2)班",
    scores: { 数学: 80, 化学: 50 },
  },
];

describe("grade statistics", () => {
  it("detects missing required subjects without calling non-selected electives absent", () => {
    const subjects = ["语文", "数学", "英语", "物理", "化学", "生物", "政治", "历史", "地理"];
    const settings = buildDefaultGradeSettings(subjects, ["class-1"]);
    settings.classSubjects[0] = {
      classId: "class-1",
      examSubjects: ["语文", "数学", "英语", "物理", "化学", "生物"],
      statisticSubjects: ["语文", "数学", "英语", "物理", "化学", "生物"],
      separateRankSubjects: [],
    };
    const examined = { classId: "class-1", subjectSelection: "物化生", scores: {
      语文: 100, 数学: 0, 英语: 90, 物理: 85, 化学: null, 生物: 76,
      政治: null, 历史: null, 地理: null,
    } };
    expect(gradeAttendance(examined, subjects, settings)).toEqual({
      missingSubjects: ["化学"], missingElectiveCount: 0, complete: false,
    });
    expect(gradeAttendance({ ...examined, scores: { ...examined.scores, 化学: 0 } }, subjects, settings))
      .toEqual({ missingSubjects: [], missingElectiveCount: 0, complete: true });
    expect(gradeAttendance({ ...examined, subjectSelection: "", scores: {
      ...examined.scores, 化学: 80,
    } }, subjects, settings).complete).toBe(true);
    expect(gradeAttendance({ ...examined, subjectSelection: "", scores: {
      语文: 100, 数学: 100, 英语: 100, 物理: 88,
    } }, subjects, settings)).toEqual({
      missingSubjects: ["化学", "生物"], missingElectiveCount: 0, complete: false,
    });
    expect(gradeAttendance({ ...examined, subjectSelection: "", scores: {
      语文: 100, 数学: 100, 英语: 100, 物理: 88,
    } }, subjects)).toMatchObject({ missingSubjects: [], missingElectiveCount: 2, complete: false });
  });

  it("treats sat-subject count as attendance and locates absences by selection", () => {
    const subjects = ["语文", "数学", "英语", "物理", "化学", "政治", "地理"];
    const settings = buildDefaultGradeSettings(subjects, ["class-1"]);
    settings.classSubjects[0] = {
      classId: "class-1",
      examSubjects: subjects,
      statisticSubjects: ["语文", "数学", "英语", "物理", "化学", "地理"],
      separateRankSubjects: [],
    };
    // 物化地 class with six ranked subjects. A 物化政 student sat six subjects
    // (政治 instead of 地理) and must count as present and get a full total.
    const mixed = { classId: "class-1", subjectSelection: "物化政", scores: {
      语文: 91, 数学: 92, 英语: 93, 物理: 94, 化学: 95, 政治: 90, 地理: null,
    } };
    expect(gradeAttendance(mixed, subjects, settings)).toEqual({
      missingSubjects: [], missingElectiveCount: 0, complete: true,
    });
    expect(gradeTotalSubjects(mixed, subjects, settings))
      .toEqual(["语文", "数学", "英语", "物理", "化学", "政治"]);
    // Same selection missing one subject is absent and the selection names it.
    expect(gradeAttendance({ ...mixed, scores: { ...mixed.scores, 政治: null } }, subjects, settings))
      .toEqual({ missingSubjects: ["政治"], missingElectiveCount: 0, complete: false });
    // A student with fewer attended subjects than the configured count is absent.
    expect(gradeAttendance({ ...mixed, scores: { ...mixed.scores, 物理: null } }, subjects, settings))
      .toEqual({ missingSubjects: ["物理"], missingElectiveCount: 0, complete: false });
    // A 物理 student without a selection string falls back to the ranked list.
    const plain = { classId: "class-1", scores: {
      语文: 90, 数学: 0, 英语: 85, 物理: 88, 化学: 90, 地理: null,
    } };
    expect(gradeAttendance(plain, subjects, settings)).toEqual({
      missingSubjects: ["地理"], missingElectiveCount: 0, complete: false,
    });
    expect(gradeAttendance({ ...plain, scores: { ...plain.scores, 地理: 0 } }, subjects, settings))
      .toEqual({ missingSubjects: [], missingElectiveCount: 0, complete: true });
    // Lowering or raising the class exam count changes the required number.
    settings.classSubjects[0].examSubjectCount = 7;
    expect(gradeAttendance(mixed, subjects, settings).complete).toBe(false);
    settings.classSubjects[0].examSubjectCount = 6;
    expect(gradeAttendance(mixed, subjects, settings).complete).toBe(true);
  });

  it("treats a student whose scored subjects match the configured exam count as present", () => {
    const subjects = ["语文", "数学", "英语", "物理", "化学", "历史", "地理", "生物", "政治"];
    const settings = buildDefaultGradeSettings(subjects, ["class-1"]);
    // 配置3：默认按 9 科统一排名，实验班改为 6 科单独排名 + 3 科统一排名。
    settings.classSubjects[0] = {
      classId: "class-1",
      examSubjects: subjects,
      statisticSubjects: ["英语", "历史", "地理", "政治"],
      separateRankSubjects: ["语文", "数学", "物理", "化学", "生物"],
    };
    const full = {
      classId: "class-1",
      scores: Object.fromEntries(subjects.map((subject) => [subject, 90])) as Record<string, number | null>,
    };
    // 9 科考试、默认 9 门：有成绩的科目数与门数一致时不算缺考。
    expect(gradeAttendance(full, subjects, settings))
      .toEqual({ missingSubjects: [], missingElectiveCount: 0, complete: true });
    // 配置3 调整门数后立即生效：缺 2 科时不算缺考，缺 4 科时按门数定位待补学科。
    settings.classSubjects[0].examSubjectCount = 5;
    const fiveSat = {
      classId: "class-1",
      scores: { ...full.scores, 语文: null, 数学: null, 英语: null, 物理: null, 化学: 90,
        历史: 90, 地理: 90, 生物: 90, 政治: 90 },
    };
    expect(gradeAttendance(fiveSat, subjects, settings))
      .toEqual({ missingSubjects: [], missingElectiveCount: 0, complete: true });
    expect(gradeTotalSubjects(fiveSat, subjects, settings))
      .toEqual(["化学", "历史", "地理", "生物", "政治"]);
    const threeSat = {
      classId: "class-1",
      subjectSelection: "物化生",
      scores: { ...full.scores, 物理: null, 化学: null, 生物: null,
        历史: null, 地理: null, 政治: null },
    };
    expect(gradeAttendance(threeSat, subjects, settings)).toEqual({
      missingSubjects: ["物理", "化学", "生物"],
      missingElectiveCount: 0,
      complete: false,
    });
    // 考试门数多于选科可解释的科数时，先用排名科目补齐缺考学科。
    settings.classSubjects[0].examSubjectCount = 8;
    expect(gradeAttendance(threeSat, subjects, settings)).toEqual({
      missingSubjects: ["物理", "化学", "生物", "历史", "地理"],
      missingElectiveCount: 0,
      complete: false,
    });
    // 门数超过考试科目总数时会被归一化为科目总数，仍按缺考处理。
    settings.classSubjects[0].examSubjectCount = 30;
    const tooMany = gradeAttendance(threeSat, subjects, settings);
    expect(tooMany.complete).toBe(false);
    expect(tooMany.missingSubjects)
      .toEqual(["物理", "化学", "生物", "历史", "地理", "政治"]);
    expect(tooMany.missingElectiveCount).toBe(0);
    settings.classSubjects[0].examSubjectCount = 5;
    // 只有部分科目有成绩的学生仍按自身选科定位缺考学科。
    settings.classSubjects[0].examSubjectCount = undefined;
    const partial = {
      classId: "class-1",
      subjectSelection: "物化生",
      scores: { 语文: 100, 数学: 100, 英语: 100, 物理: 88, 化学: null, 生物: 76 },
    };
    expect(gradeAttendance(partial, subjects, settings)).toEqual({
      missingSubjects: ["化学", "历史", "地理", "政治"],
      missingElectiveCount: 0,
      complete: false,
    });
    // 没有班级配置的旧考试按选科推导，不把未选科目算作缺考。
    const legacy = buildDefaultGradeSettings(subjects, ["class-2"]);
    const noClassSetting = { classId: "class-unknown", subjectSelection: "物化生", scores: partial.scores };
    expect(gradeAttendance(noClassSetting, subjects, legacy))
      .toMatchObject({ complete: false });
    const student = calculateGradeRecords([{
      id: "score-1", studentId: "student-1", studentName: "甲", studentNo: "001",
      classId: "class-1", className: "高一(1)班", subjectSelection: "物化生", scores: partial.scores,
    }], subjects, settings).find((record) => record.studentId === "student-1")!;
    expect(student.rawTotal).toBeNull();
  });

  it("recomputes legacy partial totals only for incomplete students", () => {
    const subjects = ["数学", "化学"];
    const settings = buildDefaultGradeSettings(subjects, ["class-1"]);
    settings.assignmentRules = {};
    const records = calculateGradeRecords([
      { ...baseRecords[0], scores: { 数学: 80, 化学: 90 } },
      { ...baseRecords[1], scores: { 数学: 100, 化学: null } },
    ], subjects, settings);
    const imported = records.map((record) => record.studentId === "student-2"
      ? { ...record, rawTotal: 100, assignedTotal: 100, gradeRank: 2, classRank: 2 }
      : record);
    const exam = {
      id: "legacy", schoolId: "s", teacherId: "t", cohortKey: "c", cohortLabel: "届",
      name: "期末", subjects, sourceFileName: "scores", sourceSheetName: "Sheet1",
      records: imported, settings, createdAt: "2026-01-01", updatedAt: "2026-01-01",
    };
    const refreshed = ensureExamAttendance(exam);
    expect(refreshed).not.toBe(exam);
    const absent = refreshed.records.find((record) => record.studentId === "student-2")!;
    expect(absent.rawTotal).toBeNull();
    expect(absent.gradeRank).toBe(0);
    expect(ensureExamAttendance(refreshed)).toBe(refreshed);
  });

  it("removes absentees from every total and total rank but preserves their subject scores", () => {
    const subjects = ["语文", "数学", "英语", "化学"];
    const settings = buildDefaultGradeSettings(subjects, ["class-1"]);
    settings.assignmentRules = {};
    const records = calculateGradeRecords([
      { ...baseRecords[0], scores: { 语文: 85, 数学: 95, 英语: 80, 化学: 90 } },
      { ...baseRecords[1], scores: { 语文: 100, 数学: 0, 英语: null, 化学: 100 } },
    ], subjects, settings);
    const attended = records.find((record) => record.studentId === "student-1")!;
    const absent = records.find((record) => record.studentId === "student-2")!;
    expect(attended.rawTotal).toBe(350);
    expect(attended.gradeRank).toBe(1);
    expect(absent.rawTotal).toBeNull();
    expect(absent.assignedTotal).toBeNull();
    expect(absent.gradeRank).toBe(0);
    expect(absent.classRank).toBe(0);
    expect(absent.scores.数学).toBe(0);
    expect(absent.subjectRanks?.语文).toBe(1);
  });

  it("keeps excluded students' scores without using them in ranks or grade conversion", () => {
    const settings = buildDefaultGradeSettings(["数学", "化学"], ["class-1", "class-2"]);
    const scores = calculateGradeRecords([
      baseRecords[0],
      { ...baseRecords[1], includeInStatistics: false, scores: { 数学: 999, 化学: 99 } },
      baseRecords[2],
    ], ["数学", "化学"], settings);
    const included = scores.find((record) => record.studentId === "student-1")!;
    const excluded = scores.find((record) => record.studentId === "student-2")!;
    const otherClass = scores.find((record) => record.studentId === "student-3")!;

    expect(scores).toHaveLength(3);
    expect(excluded.scores.数学).toBe(999);
    expect(excluded.rawTotal).toBe(1098);
    expect(excluded.gradeRank).toBe(0);
    expect(excluded.classRank).toBe(0);
    expect(excluded.subjectRanks?.数学).toBeNull();
    expect(included.gradeRank).toBe(1);
    expect(included.classRank).toBe(1);
    expect(otherClass.gradeRank).toBe(2);
    expect(included.subjectRanks?.数学).toBe(1);
    expect(otherClass.subjectRanks?.数学).toBe(2);
    expect(excluded.assignedScores.化学).toBe(99);
    expect(included.assignedScores.化学).toBe(100);
  });

  it("uses student electives for unified ranking instead of the last exam", () => {
    const subjects = ["语文", "数学", "英语", "物理", "化学", "生物", "政治", "历史", "地理"];
    expect(inferStatisticSubjectsFromSelections(subjects, ["史政地"]))
      .toEqual(["语文", "数学", "英语", "政治", "历史", "地理"]);
    expect(defaultClassRankingSubjects(subjects, ["物化生", "物史地"]))
      .toEqual(["语文", "数学", "英语", "物理", "化学", "生物", "历史", "地理"]);

    const settings = buildDefaultGradeSettings(
      subjects,
      ["class-1", "class-2", "class-3"],
      [],
      { "class-1": subjects, "class-2": ["语文", "化学"] },
      { "class-1": ["史政地"], "class-2": ["未提供"], "class-3": ["物化生"] },
    );
    expect(settings.classSubjects).toEqual([
      {
        classId: "class-1",
        examSubjects: ["语文", "数学", "英语", "政治", "历史", "地理"],
        statisticSubjects: ["语文", "数学", "英语", "政治", "历史", "地理"],
        separateRankSubjects: [],
      },
      {
        classId: "class-2",
        examSubjects: subjects,
        statisticSubjects: subjects,
        separateRankSubjects: [],
      },
      {
        classId: "class-3",
        examSubjects: ["语文", "数学", "英语", "物理", "化学", "生物"],
        statisticSubjects: ["语文", "数学", "英语", "物理", "化学", "生物"],
        separateRankSubjects: [],
      },
    ]);
  });

  it("infers all examined subjects even when some students lack a score", () => {
    const availability = inferClassSubjectAvailability([
      { classId: "class-1", scores: { 数学: 100, 化学: 90 } },
      { classId: "class-1", scores: { 数学: 80, 化学: null } },
      { classId: "class-2", scores: { 数学: 70, 化学: 60 } },
      {
        classId: "class-3",
        scores: { 数学: 88, 化学: null },
        assignedScores: { 数学: 88, 化学: 92 },
      },
    ], ["数学", "化学"]);

    expect(availability).toEqual({
      "class-1": ["数学", "化学"],
      "class-2": ["数学", "化学"],
      "class-3": ["数学", "化学"],
    });
  });

  it("selects all imported subjects when a class has no election data", () => {
    const settings = buildDefaultGradeSettings(
      ["数学", "化学"],
      ["class-1", "class-2", "class-3"],
      [],
      {
        "class-1": ["数学"],
        "class-2": ["数学", "化学"],
      },
    );

    expect(settings.classSubjects).toEqual([
      {
        classId: "class-1",
        examSubjects: ["数学", "化学"],
        statisticSubjects: ["数学", "化学"],
        separateRankSubjects: [],
      },
      {
        classId: "class-2",
        examSubjects: ["数学", "化学"],
        statisticSubjects: ["数学", "化学"],
        separateRankSubjects: [],
      },
      {
        classId: "class-3",
        examSubjects: ["数学", "化学"],
        statisticSubjects: ["数学", "化学"],
        separateRankSubjects: [],
      },
    ]);
  });

  it("builds elective assignment and configurable report defaults", () => {
    const settings = buildDefaultGradeSettings(
      ["数学", "化学"],
      ["class-1", "class-2"],
      [
        {
          id: "teacher-chemistry-1",
          name: "一班化学教师",
          subject: "化学",
          teachingClassIds: ["class-1"],
        },
        {
          id: "teacher-chemistry-2",
          name: "二班化学教师",
          subject: "化学",
          teachingClassIds: ["class-2"],
        },
      ],
    );

    expect(settings.assignmentRules.化学).toHaveLength(5);
    expect(settings.assignmentRules.数学).toBeUndefined();
    expect(settings.subjectTeacherIds.化学).toEqual(["teacher-chemistry-1", "teacher-chemistry-2"]);
    expect(settings.classSubjectTeacherIds?.["class-1"].化学).toEqual(["teacher-chemistry-1"]);
    expect(settings.classSubjectTeacherIds?.["class-2"].化学).toEqual(["teacher-chemistry-2"]);
    expect(settings.classSubjects).toHaveLength(2);
    expect(settings.templates.map((item) => item.kind)).toContain("classAverage");
    expect(settings.templates.find((item) => item.kind === "customTable")?.columns?.length).toBeGreaterThan(0);
  });

  it("only enables assignment conversion for chemistry, biology, politics, and geography", () => {
    const subjects = ["物理", "化学", "生物", "政治", "历史", "地理"];
    const settings = buildDefaultGradeSettings(subjects, ["class-1"]);

    expect(Object.keys(settings.assignmentRules).sort()).toEqual(
      ["化学", "生物", "政治", "地理"].sort(),
    );

    settings.assignmentRules.物理 = settings.assignmentRules.化学.map((rule) => ({ ...rule }));
    const normalized = normalizeGradeSettings(settings, subjects, ["class-1"]);
    expect(normalized.assignmentRules.物理).toBeUndefined();
    expect(normalized.assignmentRules.历史).toBeUndefined();
  });

  it("ranks separately configured subjects in their own pool and includes them in each class total", () => {
    const settings = buildDefaultGradeSettings(["数学", "化学"], ["class-1", "class-2"]);
    settings.classSubjects = settings.classSubjects.map((item) => item.classId === "class-1"
      ? { ...item, separateRankSubjects: ["化学"] }
      : item);
    const normalized = normalizeGradeSettings(settings, ["数学", "化学"], ["class-1", "class-2"]);
    const records = calculateGradeRecords([
      { ...baseRecords[0], scores: { 数学: 100, 化学: 90 } },
      { ...baseRecords[1], scores: { 数学: 90, 化学: 80 } },
      { ...baseRecords[2], scores: { 数学: 80, 化学: 70 } },
      {
        ...baseRecords[2],
        id: "score-4",
        studentId: "student-4",
        studentName: "丁",
        studentNo: "004",
        scores: { 数学: 70, 化学: 60 },
      },
    ], ["数学", "化学"], normalized);

    const firstClassTop = records.find((record) => record.studentId === "student-1")!;
    const firstClassSecond = records.find((record) => record.studentId === "student-2")!;
    const secondClassTop = records.find((record) => record.studentId === "student-3")!;
    const secondClassSecond = records.find((record) => record.studentId === "student-4")!;

    expect(normalized.classSubjects.find((item) => item.classId === "class-1")?.statisticSubjects)
      .toEqual(["数学"]);
    expect(firstClassTop.rawTotal).toBe(190);
    expect(secondClassTop.rawTotal).toBe(150);
    expect(firstClassTop.assignedScores.化学).toBe(100);
    expect(secondClassTop.assignedScores.化学).toBe(70);
    expect(firstClassTop.subjectRanks?.化学).toBe(1);
    expect(firstClassSecond.subjectRanks?.化学).toBe(2);
    expect(firstClassTop.subjectRankScopes?.化学).toBe("separate");
    expect(secondClassTop.subjectRanks?.化学).toBe(1);
    expect(secondClassSecond.subjectRanks?.化学).toBe(2);
    expect(secondClassTop.subjectRankScopes?.化学).toBe("cohort");
  });

  it("uses one exam-wide assignment mapping across separate and unified ranking pools", () => {
    const settings = buildDefaultGradeSettings(["化学"], ["c1", "c2", "c3"]);
    settings.classSubjects[0].statisticSubjects = [];
    settings.classSubjects[0].separateRankSubjects = ["化学"];
    settings.classSubjects[2].statisticSubjects = [];
    const records = calculateGradeRecords([
      { id: "1", studentId: "1", studentName: "甲", studentNo: "1", classId: "c1", className: "一班", scores: { 化学: 90 } },
      { id: "2", studentId: "2", studentName: "乙", studentNo: "2", classId: "c1", className: "一班", scores: { 化学: 70 } },
      { id: "3", studentId: "3", studentName: "丙", studentNo: "3", classId: "c2", className: "二班", scores: { 化学: 90 } },
      { id: "4", studentId: "4", studentName: "丁", studentNo: "4", classId: "c2", className: "二班", scores: { 化学: 80 } },
      { id: "5", studentId: "5", studentName: "戊", studentNo: "5", classId: "c3", className: "三班", scores: { 化学: 100 } },
    ], ["化学"], normalizeGradeSettings(settings, ["化学"], ["c1", "c2", "c3"]));
    const byId = Object.fromEntries(records.map((record) => [record.studentId, record]));
    expect(byId["1"].assignedScores.化学).toBe(100);
    expect(byId["3"].assignedScores.化学).toBe(100);
    expect(byId["2"].assignedScores.化学).toBeLessThan(byId["4"].assignedScores.化学!);
    expect(byId["5"].assignedScores.化学).toBe(100);
    expect(byId["5"].subjectRanks?.化学).toBeNull();
    expect(byId["1"].subjectRankScopes?.化学).toBe("separate");
    expect(byId["3"].subjectRankScopes?.化学).toBe("cohort");
  });

  it("excludes unchecked subjects from cohort ranks while retaining their imported scores", () => {
    const settings = buildDefaultGradeSettings(["数学", "化学"], ["class-1", "class-2"]);
    settings.assignmentRules = {};
    settings.classSubjects[0].statisticSubjects = ["数学"];
    const normalized = normalizeGradeSettings(settings, ["数学", "化学"], ["class-1", "class-2"]);
    const records = calculateGradeRecords(baseRecords, ["数学", "化学"], normalized);

    const byStudent = Object.fromEntries(records.map((record) => [record.studentId, record]));
    expect(byStudent["student-1"].scores.化学).toBe(90);
    expect(byStudent["student-1"].assignedScores.化学).toBe(90);
    expect(byStudent["student-1"].subjectRanks?.化学).toBeNull();
    expect(byStudent["student-2"].subjectRanks?.化学).toBeNull();
    expect(byStudent["student-3"].subjectRanks?.化学).toBe(1);
    expect([1, 2, 3].map((id) => byStudent[`student-${id}`].subjectRanks?.数学)).toEqual([1, 2, 3]);
    expect([1, 2, 3].map((id) => byStudent[`student-${id}`].rawTotal)).toEqual([100, 90, 130]);
  });

  it("pools several separate classes, keeps other classes together, and partitions total ranks", () => {
    const settings = buildDefaultGradeSettings(["数学", "化学"], ["c1", "c2", "c3", "c4"]);
    settings.assignmentRules = {};
    settings.classSubjects = settings.classSubjects.map((item) => ["c1", "c2"].includes(item.classId)
      ? { ...item, separateRankSubjects: ["化学"] }
      : item);
    const normalized = normalizeGradeSettings(settings, ["数学", "化学"], ["c1", "c2", "c3", "c4"]);
    const values = [
      ["c1", 50, 60], ["c2", 70, 90], ["c3", 80, 100], ["c4", 90, 80],
    ] as const;
    const records = calculateGradeRecords(values.map(([classId, math, chemistry], index) => ({
      id: `r${index}`,
      studentId: `s${index}`,
      studentName: `学生${index}`,
      studentNo: `${index}`,
      classId,
      className: classId,
      scores: { 数学: math, 化学: chemistry },
    })), ["数学", "化学"], normalized);
    const byClass = Object.fromEntries(records.map((record) => [record.classId, record]));

    expect([byClass.c1.subjectRanks?.化学, byClass.c2.subjectRanks?.化学]).toEqual([2, 1]);
    expect([byClass.c3.subjectRanks?.化学, byClass.c4.subjectRanks?.化学]).toEqual([1, 2]);
    expect([byClass.c1.gradeRank, byClass.c2.gradeRank, byClass.c3.gradeRank, byClass.c4.gradeRank])
      .toEqual([2, 1, 1, 2]);
    expect([byClass.c1.rawTotal, byClass.c2.rawTotal, byClass.c3.rawTotal, byClass.c4.rawTotal])
      .toEqual([110, 160, 180, 170]);
  });

  it("separates total rank pools for distinct combinations of separately ranked subjects", () => {
    const settings = buildDefaultGradeSettings(["数学", "化学", "生物"], ["c1", "c2", "c3"]);
    settings.assignmentRules = {};
    settings.classSubjects = settings.classSubjects.map((item) => ({
      ...item,
      separateRankSubjects: item.classId === "c1" ? ["化学"] : item.classId === "c2" ? ["生物"] : [],
    }));
    const records = calculateGradeRecords(["c1", "c2", "c3"].map((classId, index) => ({
      id: `r${index}`, studentId: `s${index}`, studentName: `学生${index}`,
      studentNo: `${index}`, classId, className: classId,
      scores: { 数学: 80, 化学: 80, 生物: 80 },
    })), ["数学", "化学", "生物"], normalizeGradeSettings(settings, ["数学", "化学", "生物"], ["c1", "c2", "c3"]));

    expect(records.map((record) => record.gradeRank)).toEqual([1, 1, 1]);
    expect(records.map((record) => record.assignedTotal)).toEqual([240, 240, 240]);
  });

  it("does not infer class teachers from subject-wide legacy selections", () => {
    const settings = normalizeGradeSettings({
      subjectTeacherIds: { 数学: ["teacher-math"] },
      classSubjectTeacherIds: { "class-1": { 数学: ["teacher-math"] } },
      assignmentRules: {},
      classSubjects: [],
      templates: [],
    }, ["数学"], ["class-1", "class-2"], ["teacher-math"]);

    expect(settings.classSubjectTeacherIds).toEqual({
      "class-1": { 数学: ["teacher-math"] },
      "class-2": { 数学: [] },
    });
  });

  it("only preselects teachers assigned to the specific class", () => {
    const settings = buildDefaultGradeSettings(["数学"], ["class-1", "class-2"], [
      { id: "unassigned", name: "未分配老师", subject: "数学" },
      { id: "assigned", name: "指定老师", subject: "数学", teachingClassIds: ["class-1"] },
    ]);

    expect(settings.classSubjectTeacherIds).toEqual({
      "class-1": { 数学: ["assigned"] },
      "class-2": { 数学: [] },
    });
    expect(settings.subjectTeacherIds.数学).toEqual(["assigned"]);
  });

  it("normalizes manually entered class teachers", () => {
    const settings = buildDefaultGradeSettings(["数学"], ["class-1"]);
    settings.classSubjectTeacherNames = {
      "class-1": { 数学: [" 张老师 ", "张老师", "李老师"] },
    };

    const normalized = normalizeGradeSettings(settings, ["数学"], ["class-1"]);
    expect(normalized.classSubjectTeacherNames).toEqual({
      "class-1": { 数学: ["张老师", "李老师"] },
    });
  });

  it("normalizes editable class-average table options", () => {
    const settings = buildDefaultGradeSettings(["数学"], ["class-1", "class-2"]);
    const template = settings.templates.find((item) => item.kind === "classAverage")!;
    template.classAverageOptions = {
      title: "  期末平均分表  ",
      reportDate: "2026/01/27",
      classOrder: ["class-2", "removed-class"],
      hiddenClassIds: ["class-1", "removed-class"],
      classCategories: { "class-1": "  强基班  ", "removed-class": "旧班级" },
      classLabels: { "class-2": "  二班  " },
      subjectScoreModes: {
        "class-1": { 数学: "both", 不存在学科: "raw" },
        "removed-class": { 数学: "assigned" },
      },
      customDifferences: [
        { id: "diff-1", classIds: ["class-2", "class-1", "removed-class", "class-1"], afterClassId: "class-2" },
        { id: "diff-2", classIds: ["class-1", "class-2"], afterClassId: "removed-class" },
        { id: "bad", classIds: ["class-1", "removed-class"], afterClassId: null },
      ],
      totalScoreMode: "raw",
      showTeacherRows: false,
    };

    const normalized = normalizeGradeSettings(settings, ["数学"], ["class-1", "class-2"]);
    const options = normalized.templates.find((item) => item.kind === "classAverage")?.classAverageOptions;

    expect(options).toMatchObject({
      title: "期末平均分表",
      classOrder: ["class-2", "class-1"],
      hiddenClassIds: ["class-1"],
      classCategories: { "class-1": "强基班" },
      classLabels: { "class-2": "二班" },
      subjectScoreModes: { "class-1": { 数学: "raw" } },
      totalScoreMode: "raw",
      showTeacherRows: false,
    });
    expect(options?.reportDate).toBeUndefined();
    expect(options?.customDifferences).toEqual([
      { id: "diff-1", classIds: ["class-2", "class-1"], afterClassId: "class-2" },
      { id: "diff-2", classIds: ["class-1", "class-2"], afterClassId: null },
    ]);
  });

  it("preserves valid separate ranking standards when normalizing grade settings", () => {
    const settings = buildDefaultGradeSettings(["数学", "化学", "生物"], ["class-1"]);
    const template = settings.templates.find((item) => item.kind === "totalScoreSegment")!;
    template.totalScoreSegmentOptions = {
      separateRankThresholds: {
        '["生物","化学"]': { highScore1: 920, firstTier: -20, highScore2: 3000 },
        '["已删除科目"]': { highScore1: 300 },
        invalid: { highScore1: 100 },
      },
    };
    const normalized = normalizeGradeSettings(settings, ["数学", "化学", "生物"], ["class-1"]);
    expect(normalized.templates.find((item) => item.kind === "totalScoreSegment")
      ?.totalScoreSegmentOptions?.separateRankThresholds).toEqual({
      '["化学","生物"]': { highScore1: 920, highScore2: 2000, firstTier: 0, undergraduate: undefined },
    });
  });

  it("normalizes universal standards, visibility and column placement", () => {
    const settings = buildDefaultGradeSettings(["数学", "化学"], ["class-1"]);
    const average = settings.templates.find((item) => item.kind === "classAverage")!;
    average.classAverageOptions = {
      customTotals: [{ id: "c1", name: "自定义", subjects: ["数学"], scoreMode: "raw" }],
      scoreColumnOrder: ["custom:c1", "subject:化学", "custom:missing", "total", "subject:数学"],
    };
    const segment = settings.templates.find((item) => item.kind === "totalScoreSegment")!;
    segment.totalScoreSegmentOptions = {
      generalThresholds: { highScore1: 620, undergraduate: 2100 },
      generalStandardVisibility: { highScore1: true, highScore2: false },
      trackStandardVisibility: { science: { highScore1: false }, arts: { firstTier: true } },
    };
    const normalized = normalizeGradeSettings(settings, ["数学", "化学"], ["class-1"]);
    expect(normalized.templates.find((item) => item.kind === "classAverage")?.classAverageOptions?.scoreColumnOrder)
      .toEqual(["custom:c1", "subject:化学", "total", "subject:数学"]);
    expect(normalized.templates.find((item) => item.kind === "totalScoreSegment")?.totalScoreSegmentOptions).toMatchObject({
      generalThresholds: { highScore1: 620, undergraduate: 2000 },
      generalStandardVisibility: { highScore1: true, highScore2: false },
      trackStandardVisibility: { science: { highScore1: false }, arts: { firstTier: true } },
    });
  });

  it("persists selected total classes and custom subtotal definitions", () => {
    const settings = buildDefaultGradeSettings(["数学"], ["class-1", "class-2"]);
    const segment = settings.templates.find((item) => item.kind === "totalScoreSegment")!;
    segment.totalScoreSegmentOptions = {
      totalClassIds: { segment: ["class-1", "class-1"], highScore1: [] },
      subtotals: [{ id: "custom-1", name: "  实验班  ", classIds: ["class-2", "class-2"], position: 2 }],
    };
    const normalized = normalizeGradeSettings(settings, ["数学"], ["class-1", "class-2"]);
    expect(normalized.templates.find((item) => item.kind === "totalScoreSegment")?.totalScoreSegmentOptions).toMatchObject({
      totalClassIds: { segment: ["class-1"], highScore1: [] },
      subtotals: [{ id: "custom-1", name: "实验班", classIds: ["class-2"], position: 2 }],
    });
  });

  it("normalizes the separate ranking top-N independently", () => {
    const settings = buildDefaultGradeSettings(["数学"], ["class-1"]);
    const template = settings.templates.find((item) => item.kind === "totalScoreSegment")!;
    template.totalScoreSegmentOptions = { totalScoreTopN: 32, totalScoreSeparateTopN: 1200 };
    const normalized = normalizeGradeSettings(settings, ["数学"], ["class-1"]);
    expect(normalized.templates.find((item) => item.kind === "totalScoreSegment")
      ?.totalScoreSegmentOptions).toMatchObject({ totalScoreTopN: 32, totalScoreSeparateTopN: 1000 });
  });

  it("assigns elective scores and produces grade and class competition ranks", () => {
    const settings = buildDefaultGradeSettings(["数学", "化学"], ["class-1", "class-2"]);
    const records = calculateGradeRecords(baseRecords, ["数学", "化学"], settings);

    expect(records.map((record) => record.studentId)).toEqual(["student-1", "student-2", "student-3"]);
    expect(records[0].assignedScores.化学).toBeGreaterThan(records[1].assignedScores.化学!);
    expect(records[1].assignedScores.化学).toBeGreaterThan(records[2].assignedScores.化学!);
    expect(records.map((record) => record.gradeRank)).toEqual([1, 2, 3]);
    expect(records.find((record) => record.studentId === "student-3")?.classRank).toBe(1);
  });

  it("preserves imported assigned scores and supports assigned-only subjects", () => {
    const settings = buildDefaultGradeSettings(["化学", "生物"], ["class-1"]);
    const records = calculateGradeRecords([{
      ...baseRecords[0],
      subjectSelection: "物化生",
      classType: "强基班",
      scores: { 化学: 72, 生物: null },
      sourceAssignedScores: { 化学: 88, 生物: 91 },
    }], ["化学", "生物"], settings);

    expect(records[0]).toMatchObject({
      subjectSelection: "物化生",
      classType: "强基班",
      scores: { 化学: 72, 生物: null },
      sourceAssignedScores: { 化学: 88, 生物: 91 },
      assignedScores: { 化学: 88, 生物: 91 },
      rawTotal: null,
      assignedTotal: null,
    });
  });

  it("uses competition ranking for equal totals", () => {
    const settings: GradeExamSettings = {
      subjectTeacherIds: { 数学: [] },
      assignmentRules: {},
      classSubjects: [{ classId: "class-1", examSubjects: ["数学"], statisticSubjects: ["数学"] }],
      templates: [],
    };
    const records = calculateGradeRecords([
      { ...baseRecords[0], scores: { 数学: 90 }, classId: "class-1" },
      { ...baseRecords[1], scores: { 数学: 90 }, classId: "class-1" },
      { ...baseRecords[2], scores: { 数学: 80 }, classId: "class-1" },
    ], ["数学"], settings);

    expect(records.map((record) => record.gradeRank)).toEqual([1, 1, 3]);
    expect(records.map((record) => record.classRank)).toEqual([1, 1, 3]);
  });

  it("rejects assignment bands with percentile gaps", () => {
    expect(() => validateAssignmentRules([
      { label: "A", percentileFrom: 0, percentileTo: 20, assignedMin: 80, assignedMax: 100 },
      { label: "B", percentileFrom: 30, percentileTo: 100, assignedMin: 60, assignedMax: 79 },
    ])).toThrow("首尾相接");
  });

  it("rejects unsupported formulas in custom templates", () => {
    const settings = buildDefaultGradeSettings(["数学"], ["class-1"]);
    const custom = settings.templates.find((item) => item.kind === "customTable")!;
    custom.columns = [{ id: "unsafe", name: "非法列", formula: '=process("x")' }];

    expect(() => normalizeGradeSettings(
      settings,
      ["数学"],
      ["class-1"],
      [],
    )).toThrow("不支持函数");
  });
});
