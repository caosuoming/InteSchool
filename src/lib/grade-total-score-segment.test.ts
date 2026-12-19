import { describe, expect, it } from "vitest";
import type {
  GradeExam,
  GradeImportContext,
  GradeStatisticsTemplate,
} from "../types/index.js";
import { parseScoreLineNumbers } from "./grade-score-segment-range.js";
import { buildGradeTotalScoreSegmentReport } from "./grade-total-score-segment.js";

const template: GradeStatisticsTemplate = {
  id: "total-score-segment",
  kind: "totalScoreSegment",
  name: "总分分数（赋分）",
  enabled: true,
  scoreMode: "assigned",
  subjects: ["数学"],
  segmentMax: 100,
  segmentMin: 80,
  segmentSize: 10,
};

const classAverageTemplate: GradeStatisticsTemplate = {
  id: "class-average",
  kind: "classAverage",
  name: "班级平均分表",
  enabled: true,
  scoreMode: "assigned",
  subjects: ["数学"],
  classAverageOptions: {
    classOrder: ["class-2", "class-1"],
    classLabels: { "class-1": "一班", "class-2": "二班" },
  },
};

const exam: GradeExam = {
  id: "exam-1",
  schoolId: "school-1",
  teacherId: "teacher-1",
  cohortKey: "grad-2026",
  cohortLabel: "2026届高三",
  name: "期末考试",
  examDate: "2026-01-27",
  sourceFileName: "scores.xlsx",
  sourceSheetName: "成绩",
  subjects: ["数学"],
  records: [
    ["record-1", "student-1", "甲", "001", "class-1", "高三(1)班", 95],
    ["record-2", "student-2", "乙", "002", "class-1", "高三(1)班", 85],
    ["record-3", "student-3", "丙", "003", "class-2", "高三(2)班", 100],
    ["record-4", "student-4", "丁", "004", "class-2", "高三(2)班", 70],
  ].map(([id, studentId, studentName, studentNo, classId, className, score], index) => ({
    id: String(id),
    studentId: String(studentId),
    studentName: String(studentName),
    studentNo: String(studentNo),
    classId: String(classId),
    className: String(className),
    scores: { 数学: Number(score) },
    assignedScores: { 数学: Number(score) },
    rawTotal: Number(score),
    assignedTotal: Number(score),
    gradeRank: index + 1,
    classRank: index % 2 + 1,
  })),
  settings: {
    subjectTeacherIds: {},
    assignmentRules: {},
    classSubjects: [],
    templates: [classAverageTemplate, template],
  },
  createdAt: "2026-01-27T00:00:00.000Z",
  updatedAt: "2026-01-27T00:00:00.000Z",
};

const context: GradeImportContext = {
  cohort: {
    key: "grad-2026",
    label: "2026届高三",
    grade: "高三",
    gradYear: 2026,
    classIds: ["class-1", "class-2"],
    studentCount: 4,
  },
  classes: [
    {
      id: "class-1",
      type: "school",
      schoolId: "school-1",
      name: "高三(1)班",
      grade: "高三",
      studentCount: 2,
      createdBy: "teacher-1",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "class-2",
      type: "school",
      schoolId: "school-1",
      name: "高三(2)班",
      grade: "高三",
      studentCount: 2,
      createdBy: "teacher-1",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  students: [],
  teachers: [],
};

describe("buildGradeTotalScoreSegmentReport", () => {
  it("independently scopes totals and inserts named subtotals without changing class values", () => {
    const report = buildGradeTotalScoreSegmentReport(exam, {
      ...template,
      totalScoreSegmentOptions: {
        highScore1Threshold: 90, highScore2Threshold: 80,
        firstTierThreshold: 80, undergraduateThreshold: 70,
        totalClassIds: { segment: ["class-2"], highScore1: ["class-1"],
          highScore2: [], firstTier: ["class-2"], undergraduate: ["class-1"] },
        subtotals: [
          { id: "first", name: "一班小计", classIds: ["class-1", "class-1", "unknown"], position: 1 },
          { id: "both", name: "合计", classIds: ["class-1", "class-2"], position: 4 },
        ],
      },
    }, context, classAverageTemplate);
    expect(report.columns.map((column) => column.label)).toEqual(["二班", "一班小计", "一班", "总计", "合计"]);
    expect(report.rows.find((row) => row.threshold === 80)?.counts).toEqual({
      "class-1": 2, "class-2": 1, __total__: 1, __custom_subtotal__first: 2, __custom_subtotal__both: 3,
    });
    const summary = Object.fromEntries(report.summaryRows.map((row) => [row.key, row.values]));
    expect(summary.attendedCount.__total__).toBe(2);
    expect(summary.highScore1Count.__total__).toBe(1);
    expect(summary.highScore2Count.__total__).toBeNull();
    expect(summary.firstTierRate.__total__).toBe("50.0%");
    expect(summary.undergraduateRate.__total__).toBe("100.0%");
    expect(summary.firstTierRate.__custom_subtotal__first).toBe("100.0%");
    expect(summary.firstTierRate.__custom_subtotal__both).toBe("75.0%");
    expect(report.totalStandardValidCounts.firstTier).toBe(2);
  });

  it("includes selected separate-ranking classes in ordinary and custom table totals", () => {
    const rankSettings = { ...exam.settings, classSubjects: [
      { classId: "class-1", examSubjects: ["数学"], statisticSubjects: [], separateRankSubjects: ["数学"] },
      { classId: "class-2", examSubjects: ["数学"], statisticSubjects: ["数学"], separateRankSubjects: [] },
    ] };
    const scopedTemplate = {
      ...template,
      totalScoreSegmentOptions: {
        generalThresholds: { highScore1: 80, firstTier: 80, undergraduate: 70 },
        separateRankThresholds: { '["数学"]': { highScore1: 90, firstTier: 90 } },
        classTargets: { "class-1": { highScore1: 2 }, "class-2": { highScore1: 5 } },
        totalClassIds: { segment: ["class-2"], highScore1: ["class-1"],
          firstTier: ["class-1"], undergraduate: [] },
        customTotalGeneralThresholds: { math: { highScore1: 80, firstTier: 80, undergraduate: 70 } },
      },
    };
    const report = buildGradeTotalScoreSegmentReport(exam, scopedTemplate, context, classAverageTemplate, rankSettings);
    const totals = Object.fromEntries(report.summaryRows.map((row) => [row.key, row.values.__total__]));
    expect(totals).toMatchObject({
      attendedCount: 2, highScore1Target: 2, highScore1Count: 1,
      highScore1Status: "未完成（-1）", firstTierCount: 1, firstTierRate: "50.0%",
      undergraduateCount: null, undergraduateRate: null,
    });
    expect(report.rows.find((row) => row.threshold === 80)?.counts.__total__).toBe(1);
    expect(report.totalStandardValidCounts.firstTier).toBe(2);
    expect(report.generalStandardStats.highScore1).toEqual({ count: null, candidates: 0 });

    const custom = buildGradeTotalScoreSegmentReport(exam, scopedTemplate, context, classAverageTemplate, rankSettings,
      { id: "math", name: "数学", subjects: ["数学"], scoreMode: "raw" });
    const customTotals = Object.fromEntries(custom.summaryRows.map((row) => [row.key, row.values.__total__]));
    expect(customTotals).toMatchObject({
      attendedCount: 2, highScore1Count: 2, firstTierCount: 2, firstTierRate: "100.0%",
      undergraduateCount: null, undergraduateRate: null,
    });
  });

  it("respects shared class order across tracks when only general standards are visible", () => {
    const thirdClass = {
      ...context.classes[0], id: "class-10", name: "高三(10)班",
    };
    const tenthRecord = {
      ...exam.records[0], id: "record-10", classId: "class-10", className: "高三(10)班",
    };
    const noTrack = { highScore1: false, highScore2: false, firstTier: false, undergraduate: false };
    const report = buildGradeTotalScoreSegmentReport(
      { ...exam, records: [...exam.records, tenthRecord] },
      { ...template, totalScoreSegmentOptions: {
        generalThresholds: { highScore1: 90 },
        generalStandardVisibility: { highScore1: true },
        trackStandardVisibility: { science: noTrack, arts: noTrack },
      } },
      { ...context, classes: [...context.classes, thirdClass],
        classProfiles: {
          "class-1": { subjectSelections: ["物化生"], scoreSubjects: ["数学"], hasImportedScores: true },
          "class-2": { subjectSelections: ["史政地"], scoreSubjects: ["数学"], hasImportedScores: true },
        },
      },
      { ...classAverageTemplate, classAverageOptions: {
        ...classAverageTemplate.classAverageOptions,
        classOrder: ["class-10", "class-2", "class-1"],
      } },
    );
    expect(report.columns.map((column) => column.label))
      .toEqual(["10班", "二班", "一班", "总计"]);
    expect(report.columns.some((column) => column.kind === "subtotal")).toBe(false);
  });

  it("adds special score lines and independently configured universal lines for custom totals", () => {
    const customTotal = { id: "math-only", name: "数学总分", subjects: ["数学"], scoreMode: "raw" as const };
    const report = buildGradeTotalScoreSegmentReport(exam, {
      ...template,
      totalScoreSegmentOptions: {
        customTotalRanges: { "math-only": { segmentMax: 100, segmentMin: 80, segmentSize: 10 } },
        customTotalSpecialThresholds: { "math-only": [95] },
        customTotalGeneralThresholds: { "math-only": { highScore1: 90, undergraduate: 80 } },
        customTotalGeneralVisibility: { "math-only": { highScore1: true, undergraduate: true } },
      },
    }, context, classAverageTemplate, exam.settings, customTotal);
    expect(report.rows.map((row) => row.threshold)).toEqual([100, 95, 90, 80]);
    expect(report.rows.find((row) => row.threshold === 95)?.isSpecial).toBe(true);
    expect(report.generalStandards.highScore1).toBe(90);
    expect(report.generalVisibility.undergraduate).toBe(true);
    expect(report.columns.some((column) => column.kind === "subtotal")).toBe(false);
    expect(report.summaryRows.find((row) => row.key === "highScore1Count")?.values.__total__).toBe(2);
    expect(report.summaryRows.find((row) => row.key === "undergraduateCount")?.values.__total__).toBe(3);
  });

  it("uses universal standard alone without science and arts subtotals", () => {
    const allDisabled = { highScore1: false, highScore2: false, firstTier: false, undergraduate: false };
    const report = buildGradeTotalScoreSegmentReport(exam, {
      ...template, totalScoreSegmentOptions: {
        generalThresholds: { highScore1: 90, highScore2: 80, firstTier: 75, undergraduate: 70 },
        generalStandardVisibility: { highScore1: true, highScore2: true, firstTier: true, undergraduate: true },
        trackStandardVisibility: { science: allDisabled, arts: allDisabled },
      },
    }, {
      ...context,
      classProfiles: {
        "class-1": { subjectSelections: ["物化生"], scoreSubjects: ["数学"], hasImportedScores: true },
        "class-2": { subjectSelections: ["史政地"], scoreSubjects: ["数学"], hasImportedScores: true },
      },
    }, classAverageTemplate);
    expect(report.columns.map((column) => column.label)).toEqual(["二班", "一班", "总计"]);
    expect(report.summaryRows.find((row) => row.key === "highScore1Count")?.values).toEqual({
      "class-1": 1, "class-2": 1, __total__: 2,
    });
    expect(report.summaryRows.some((row) => row.key === "general-highScore1Count")).toBe(false);
  });

  it("keeps legacy unified lines for unclassified classes after the visibility config is normalized", () => {
    const report = buildGradeTotalScoreSegmentReport(exam, {
      ...template, totalScoreSegmentOptions: { highScore1Threshold: 90, generalStandardVisibility: {} },
    }, context, classAverageTemplate);
    expect(report.summaryRows.find((row) => row.key === "highScore1Count")?.values.__total__).toBe(2);
  });

  it("shows universal and science thresholds independently when both are enabled", () => {
    const report = buildGradeTotalScoreSegmentReport(exam, {
      ...template, totalScoreSegmentOptions: {
        generalThresholds: { highScore1: 90 },
        generalStandardVisibility: { highScore1: true },
        trackThresholds: { science: { highScore1: 100 } },
      },
    }, {
      ...context,
      classProfiles: {
        "class-1": { subjectSelections: ["物化生"], scoreSubjects: ["数学"], hasImportedScores: true },
        "class-2": { subjectSelections: ["史政地"], scoreSubjects: ["数学"], hasImportedScores: true },
      },
    }, classAverageTemplate);
    expect(report.summaryRows.find((row) => row.key === "highScore1Count")?.values.__total__).toBe(1);
    expect(report.summaryRows.find((row) => row.key === "general-highScore1Count")?.values.__total__).toBe(2);
  });

  it("builds cumulative threshold rows with classes as columns", () => {
    const report = buildGradeTotalScoreSegmentReport(exam, template, context, classAverageTemplate);

    expect(report.classes.map((item) => item.classLabel)).toEqual(["二班", "一班"]);
    expect(report.rows.map((row) => row.threshold)).toEqual([100, 90, 80]);
    expect(report.rows.map((row) => [row.counts["class-2"], row.counts["class-1"]])).toEqual([
      [1, 0],
      [1, 1],
      [1, 2],
    ]);
  });

  it("defaults to 700 through 400 in 10-point steps", () => {
    const report = buildGradeTotalScoreSegmentReport(
      exam,
      { ...template, segmentMax: undefined, segmentMin: undefined, segmentSize: undefined },
      context,
      classAverageTemplate,
    );

    expect(report.rows).toHaveLength(31);
    expect(report.rows[0].threshold).toBe(700);
    expect(report.rows.at(-1)?.threshold).toBe(400);
  });

  it("builds cohort target, line-count, completion, and rate rows", () => {
    const report = buildGradeTotalScoreSegmentReport(
      exam,
      {
        ...template,
        totalScoreSegmentOptions: {
          highScore1Threshold: 95,
          highScore2Threshold: 90,
          firstTierThreshold: 85,
          undergraduateThreshold: 70,
          classTargets: {
            "class-1": { highScore1: 1, highScore2: 2, firstTier: 2, undergraduate: 2 },
            "class-2": { highScore1: 2, highScore2: 1, firstTier: 1, undergraduate: 2 },
          },
        },
      },
      context,
      classAverageTemplate,
    );

    const byKey = Object.fromEntries(report.summaryRows.map((row) => [row.key, row]));
    expect(report.summaryRows.map((row) => row.label)).toEqual([
      "实考人数",
      "高分1目标",
      "高分1达线数",
      "完成情况",
      "高分2目标",
      "高分2达线数",
      "达线情况",
      "一本目标",
      "一本人数",
      "一本率",
      "本科目标",
      "本科人数",
      "本科率",
    ]);
    expect(byKey.attendedCount.values).toEqual({ "class-2": 2, "class-1": 2, __total__: 4 });
    expect(byKey.highScore1Count.values).toEqual({ "class-2": 1, "class-1": 1, __total__: 2 });
    expect(byKey.highScore1Status.values).toEqual({
      "class-2": "未完成（-1）",
      "class-1": "完成（+0）",
      __total__: "未完成（-1）",
    });
    expect(byKey.firstTierRate.values).toEqual({ "class-2": "50.0%", "class-1": "100.0%", __total__: "75.0%" });
    expect(byKey.undergraduateRate.values).toEqual({ "class-2": "100.0%", "class-1": "100.0%", __total__: "100.0%" });
    expect(report.trackStandards).toEqual({
      science: { highScore1: 95, highScore2: 90, firstTier: 85, undergraduate: 70 },
      arts: { highScore1: 95, highScore2: 90, firstTier: 85, undergraduate: 70 },
    });
  });

  it("groups physics and history classes and applies separate line thresholds", () => {
    const report = buildGradeTotalScoreSegmentReport(
      exam,
      {
        ...template,
        totalScoreSegmentOptions: {
          trackThresholds: {
            science: { highScore1: 90 },
            arts: { highScore1: 101 },
          },
        },
      },
      {
        ...context,
        classProfiles: {
          "class-1": { subjectSelections: ["物化生"], scoreSubjects: [], hasImportedScores: true },
          "class-2": { subjectSelections: ["史政地"], scoreSubjects: [], hasImportedScores: true },
        },
      },
      classAverageTemplate,
    );

    expect(report.classes.map((item) => [item.classLabel, item.track])).toEqual([
      ["二班", "arts"],
      ["一班", "science"],
    ]);
    expect(report.columns.map((column) => column.label)).toEqual([
      "二班",
      "文科小计",
      "一班",
      "理科小计",
      "总计",
    ]);
    expect(report.trackStandards.science.highScore1).toBe(90);
    expect(report.trackStandards.arts.highScore1).toBe(101);
    const highScore = report.summaryRows.find((row) => row.key === "highScore1Count");
    expect(highScore?.values).toMatchObject({
      "class-1": 1,
      __science_subtotal__: 1,
      "class-2": 0,
      __arts_subtotal__: 0,
      __total__: 1,
    });
  });

  it("applies separate standards to classes sharing a ranking subject combination", () => {
    const separateExam: GradeExam = {
      ...exam,
      settings: {
        ...exam.settings,
        classSubjects: [
          { classId: "class-1", examSubjects: ["数学", "化学", "生物"], statisticSubjects: ["数学"], separateRankSubjects: ["生物", "化学"] },
          { classId: "class-2", examSubjects: ["数学", "化学", "生物"], statisticSubjects: ["数学"], separateRankSubjects: ["化学", "生物"] },
        ],
      },
    };
    const commonOptions = {
      trackThresholds: {
        science: { highScore1: 90, firstTier: 90 },
        arts: { highScore1: 99, firstTier: 99 },
      },
    };
    const separateContext: GradeImportContext = {
      ...context,
      classProfiles: {
        "class-1": { subjectSelections: ["物化生"], scoreSubjects: ["数学"], hasImportedScores: true },
        "class-2": { subjectSelections: ["史政地"], scoreSubjects: ["数学"], hasImportedScores: true },
      },
    };
    const report = buildGradeTotalScoreSegmentReport(
      separateExam,
      {
        ...template,
        totalScoreSegmentOptions: {
          ...commonOptions,
          separateRankThresholds: { '["化学","生物"]': { highScore1: 95 } },
        },
      },
      separateContext,
      classAverageTemplate,
    );
    expect(report.separateStandards).toEqual([{
      key: '["化学","生物"]',
      label: "单独排名（二班、一班）",
      classIds: ["class-2", "class-1"],
      classLabels: ["二班", "一班"],
      thresholds: { highScore1: 95, highScore2: null, firstTier: null, undergraduate: null },
    }]);
    const highScore = report.summaryRows.find((row) => row.key === "highScore1Count");
    expect(highScore?.values).toMatchObject({
      "class-1": 1,
      "class-2": 1,
      __science_subtotal__: null,
      __arts_subtotal__: null,
      __total__: 2,
    });
    const firstTier = report.summaryRows.find((row) => row.key === "firstTierCount");
    expect(firstTier?.values).toMatchObject({ "class-1": 1, "class-2": 1, __total__: 2 });

    const withoutOverrides = buildGradeTotalScoreSegmentReport(
      separateExam,
      { ...template, totalScoreSegmentOptions: commonOptions },
      separateContext,
      classAverageTemplate,
    );
    expect(withoutOverrides.summaryRows.find((row) => row.key === "highScore1Count")?.values)
      .toMatchObject({ "class-1": 1, "class-2": 1, __total__: 2 });
    expect(withoutOverrides.separateStandards[0].thresholds.highScore1).toBeNull();
  });

  it("excludes separate-ranking classes from general and track standard counts and denominators", () => {
    const rankSettings = { ...exam.settings, classSubjects: [
      { classId: "class-1", examSubjects: ["数学"], statisticSubjects: [], separateRankSubjects: ["数学"] },
      { classId: "class-2", examSubjects: ["数学"], statisticSubjects: ["数学"], separateRankSubjects: [] },
    ] };
    const report = buildGradeTotalScoreSegmentReport(exam, {
      ...template, totalScoreSegmentOptions: {
        generalThresholds: { highScore1: 80 },
        generalStandardVisibility: { highScore1: true },
        trackThresholds: { science: { highScore1: 80 }, arts: { highScore1: 80 } },
        separateRankThresholds: { '["数学"]': { highScore1: 90 } },
      },
    }, { ...context, classProfiles: {
      "class-1": { subjectSelections: ["物化生"], scoreSubjects: ["数学"], hasImportedScores: true },
      "class-2": { subjectSelections: ["史政地"], scoreSubjects: ["数学"], hasImportedScores: true },
    } }, classAverageTemplate, rankSettings);
    const main = report.summaryRows.find((row) => row.key === "highScore1Count")!;
    const general = report.summaryRows.find((row) => row.key === "general-highScore1Count")!;
    expect(main.values["class-1"]).toBe(1); // separate threshold 90: 95 passes, 85 fails
    expect(main.values.__science_subtotal__).toBeNull();
    expect(main.values.__arts_subtotal__).toBe(1);
    expect(main.values.__total__).toBe(2);
    expect(general.values["class-1"]).toBeNull();
    expect(general.values.__total__).toBe(1);
    expect(report.validTotalCounts.__total__).toBe(4);
    expect(report.unifiedValidTotalCounts.__total__).toBe(2);
    expect(report.unifiedValidTotalCounts.__science_subtotal__).toBe(0);
    expect(report.unifiedValidTotalCounts.__arts_subtotal__).toBe(2);
  });

  it("leaves ordinary classes on track standards when a separate group has custom standards", () => {
    const rankSettings = {
      ...exam.settings,
      classSubjects: [
        { classId: "class-1", examSubjects: ["数学"], statisticSubjects: [], separateRankSubjects: ["数学"] },
        { classId: "class-2", examSubjects: ["数学"], statisticSubjects: ["数学"], separateRankSubjects: [] },
      ],
    };
    const report = buildGradeTotalScoreSegmentReport(exam, {
      ...template,
      totalScoreSegmentOptions: {
        highScore1Threshold: 90,
        separateRankThresholds: { '["数学"]': { highScore1: 100 } },
      },
    }, context, classAverageTemplate, rankSettings);
    expect(report.summaryRows.find((row) => row.key === "highScore1Count")?.values)
      .toMatchObject({ "class-1": 0, "class-2": 1, __total__: 1 });
    expect(report.separateStandards).toHaveLength(1);
    expect(report.separateStandards[0].classIds).toEqual(["class-1"]);
  });
  it("counts complete examinees using all examined subjects, not ranking subsets", () => {
    const reportExam: GradeExam = {
      ...exam,
      subjects: ["数学", "语文"],
      settings: { ...exam.settings, classSubjects: [
        { classId: "class-1", examSubjects: ["数学", "语文"], statisticSubjects: ["数学"], examSubjectCount: 2 },
        { classId: "class-2", examSubjects: ["数学", "语文"], statisticSubjects: ["数学", "语文"] },
      ] },
      records: exam.records.map((record, index) => ({
        ...record,
        scores: { 数学: record.scores.数学, 语文: index % 2 === 0 ? 100 : null },
        assignedScores: { 数学: record.assignedScores.数学, 语文: index % 2 === 0 ? 100 : null },
      })),
    };
    const report = buildGradeTotalScoreSegmentReport(
      reportExam,
      {
        ...template,
        subjects: ["数学", "语文"],
        segmentMax: 100,
        segmentMin: 80,
        totalScoreSegmentOptions: { highScore1Threshold: 80, firstTierThreshold: 80, undergraduateThreshold: 80 },
      },
      { ...context, classProfiles: {
        "class-1": { subjectSelections: ["物化生"], scoreSubjects: ["数学", "语文"], hasImportedScores: true },
        "class-2": { subjectSelections: ["史政地"], scoreSubjects: ["数学", "语文"], hasImportedScores: true },
      } },
      classAverageTemplate,
    );
    const byKey = Object.fromEntries(report.summaryRows.map((row) => [row.key, row]));
    expect(byKey.attendedCount.values).toEqual({
      "class-1": 1, "class-2": 1, __science_subtotal__: 1, __arts_subtotal__: 1, __total__: 2,
    });
    expect(report.validTotalCounts).toEqual({
      "class-1": 1, "class-2": 1, __science_subtotal__: 1, __arts_subtotal__: 1, __total__: 2,
    });
    expect(report.rows[0].counts).toEqual({
      "class-1": 1, "class-2": 1, __science_subtotal__: 1, __arts_subtotal__: 1, __total__: 2,
    });
    expect(byKey.highScore1Count.values).toEqual({
      "class-1": 1, "class-2": 1, __science_subtotal__: 1, __arts_subtotal__: 1, __total__: 2,
    });
    expect(byKey.firstTierRate.values).toEqual({
      "class-1": "100.0%", "class-2": "100.0%",
      __science_subtotal__: "100.0%", __arts_subtotal__: "100.0%", __total__: "100.0%",
    });
  });

  it("uses the student's chosen electives and excludes assigned-only or zero-subject scores", () => {
    const subjects = ["语文", "数学", "英语", "物理", "化学", "生物", "历史", "政治", "地理"];
    const makeRecord = (id: string, selection: string, present: string[]) => {
      const scores = Object.fromEntries(subjects.map((subject) => [subject, present.includes(subject) ? 90 : null]));
      return {
        ...exam.records[0],
        id,
        studentId: id,
        subjectSelection: selection,
        scores,
        assignedScores: { ...scores },
      };
    };
    const full = makeRecord("complete", "物化生", ["语文", "数学", "英语", "物理", "化学", "生物"]);
    const absent = makeRecord("absent", "史政地", ["语文", "数学", "英语", "历史", "政治"]);
    absent.assignedScores.地理 = 80;
    const reportExam = {
      ...exam,
      subjects,
      records: [full, absent],
      settings: { ...exam.settings, classSubjects: [{
        classId: "class-1", examSubjects: subjects, statisticSubjects: subjects, examSubjectCount: 6,
      }] },
    };
    const report = buildGradeTotalScoreSegmentReport(
      reportExam,
      { ...template, subjects, totalScoreSegmentOptions: { firstTierThreshold: 500 } },
      context,
      classAverageTemplate,
    );
    expect(report.validTotalCounts["class-1"]).toBe(1);
    expect(report.validTotalCounts.__total__).toBe(1);
    expect(report.summaryRows.find((row) => row.key === "firstTierRate")?.values.__total__).toBe("100.0%");
  });

  it("does not count a missing standard total even when enough alternative subject scores exist", () => {
    const report = buildGradeTotalScoreSegmentReport({
      ...exam,
      records: [{ ...exam.records[0], rawTotal: null, assignedTotal: null }, ...exam.records.slice(1)],
    }, template, context, classAverageTemplate);
    expect(report.summaryRows.find((row) => row.key === "attendedCount")?.values["class-1"]).toBe(1);
    expect(report.validTotalCounts.__total__).toBe(3);
  });

  it("does not display a rate when every student has an incomplete total", () => {
    const report = buildGradeTotalScoreSegmentReport(
      { ...exam, records: exam.records.map((record) => ({
        ...record, scores: { 数学: null }, assignedScores: { 数学: null },
      })) },
      { ...template, totalScoreSegmentOptions: { firstTierThreshold: 50 } },
      context,
      classAverageTemplate,
    );
    expect(report.validTotalCounts.__total__).toBe(0);
    expect(report.summaryRows.find((row) => row.key === "attendedCount")?.values.__total__).toBe(0);
    expect(report.summaryRows.find((row) => row.key === "firstTierRate")?.values.__total__).toBeNull();
  });

});


it("clears special score lines from both default and custom totals", () => {
  const customTotal = { id: "math-only", name: "数学总分", subjects: ["数学"], scoreMode: "raw" as const };
  const updated = {
    ...template,
    totalScoreSegmentOptions: {
      specialThresholds: parseScoreLineNumbers(""),
      customTotalSpecialThresholds: { "math-only": parseScoreLineNumbers("， ") },
      customTotalRanges: { "math-only": { segmentMax: 100, segmentMin: 80, segmentSize: 10 } },
    },
  };
  for (const custom of [undefined, customTotal]) {
    const report = buildGradeTotalScoreSegmentReport(exam, updated, context, classAverageTemplate, exam.settings, custom);
    expect(report.rows.map((row) => row.threshold)).toEqual([100, 90, 80]);
    expect(report.rows.some((row) => row.isSpecial)).toBe(false);
  }
});
