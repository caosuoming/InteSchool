import type {
  GradeAcademicTrack,
  GradeCustomTotalScore,
  GradeExam,
  GradeExamSettings,
  GradeImportContext,
  GradeScoreRecord,
  GradeStatisticsTemplate,
  GradeTotalScoreTargetKey,
  GradeTotalScoreAggregateKey,
  GradeTotalScoreSegmentOptions,
} from "../types/index.js";
import { gradeCustomTotal } from "./grade-custom-totals.js";
import { resolveClassAverageOptions } from "./grade-class-average.js";
import { gradeTemplateTotal } from "./grade-reports.js";
import {
  ELECTIVE_GRADE_SUBJECTS,
  inferStatisticSubjectsFromSelections,
  participatingGradeRecords,
  totalRankingGroupKey,
} from "./grade-statistics.js";

export type GradeAcademicTrackClassification = GradeAcademicTrack | "unclassified";

export interface GradeTotalScoreSegmentClass {
  classId: string;
  className: string;
  classLabel: string;
  track: GradeAcademicTrackClassification;
}

export interface GradeTotalScoreSegmentColumn {
  key: string;
  label: string;
  kind: "class" | "subtotal" | "total";
  classId?: string;
  track?: GradeAcademicTrack;
  classIds: string[];
}

export interface GradeTotalScoreSegmentRow {
  threshold: number;
  counts: Record<string, number>;
  isSpecial?: boolean;
}

export type GradeTotalScoreSummaryRowKind = "count" | "target" | "status" | "rate";

export interface GradeTotalScoreSummaryRow {
  key: string;
  label: string;
  kind: GradeTotalScoreSummaryRowKind;
  targetKey?: GradeTotalScoreTargetKey;
  values: Record<string, number | string | null>;
}

export interface GradeTotalScoreSegmentReport {
  customName?: string;
  customId?: string;
  title: string;
  reportDate: string;
  segmentMax: number;
  segmentMin: number;
  segmentSize: number;
  specialThresholds: number[];
  generalStandards: Record<GradeTotalScoreTargetKey, number | null>;
  generalVisibility: Record<GradeTotalScoreTargetKey, boolean>;
  trackVisibility: Record<GradeAcademicTrack, Record<GradeTotalScoreTargetKey, boolean>>;
  trackStandards: Record<GradeAcademicTrack, Record<GradeTotalScoreTargetKey, number | null>>;
  separateStandards: Array<{
    key: string;
    label: string;
    classIds: string[];
    classLabels: string[];
    thresholds: Record<GradeTotalScoreTargetKey, number | null>;
  }>;
  classes: GradeTotalScoreSegmentClass[];
  columns: GradeTotalScoreSegmentColumn[];
  rows: GradeTotalScoreSegmentRow[];
  summaryRows: GradeTotalScoreSummaryRow[];
  validTotalCounts: Record<string, number>;
  /** Denominators for the unified track and general standards; separate groups are excluded. */
  unifiedValidTotalCounts: Record<string, number>;
  totalStandardValidCounts: Record<GradeTotalScoreTargetKey, number>;
  generalStandardStats: Record<GradeTotalScoreTargetKey, { count: number | null; candidates: number }>;
}

export const DEFAULT_TOTAL_SCORE_SEGMENT_MAX = 700;
export const DEFAULT_TOTAL_SCORE_SEGMENT_MIN = 400;
export const DEFAULT_TOTAL_SCORE_SEGMENT_SIZE = 10;

const TARGET_KEYS: GradeTotalScoreTargetKey[] = [
  "highScore1",
  "highScore2",
  "firstTier",
  "undergraduate",
];

const SUBTOTAL_KEYS: Record<GradeAcademicTrack, string> = {
  science: "__science_subtotal__",
  arts: "__arts_subtotal__",
};
const TOTAL_KEY = "__total__";

function finiteInteger(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) ? Math.round(Number(value)) : fallback;
}

export function resolveTotalScoreSegmentRange(template: GradeStatisticsTemplate): {
  segmentMax: number;
  segmentMin: number;
  segmentSize: number;
} {
  const rawMax = Math.max(0, Math.min(2000, finiteInteger(
    template.segmentMax,
    DEFAULT_TOTAL_SCORE_SEGMENT_MAX,
  )));
  const rawMin = Math.max(0, Math.min(2000, finiteInteger(
    template.segmentMin,
    DEFAULT_TOTAL_SCORE_SEGMENT_MIN,
  )));
  const segmentSize = Math.max(1, Math.min(500, finiteInteger(
    template.segmentSize,
    DEFAULT_TOTAL_SCORE_SEGMENT_SIZE,
  )));
  return {
    segmentMax: Math.max(rawMax, rawMin),
    segmentMin: Math.min(rawMax, rawMin),
    segmentSize,
  };
}

export function inferGradeAcademicTrackFromSelection(value: string): GradeAcademicTrackClassification {
  const normalized = value.replace(/[\s、,，/|+]+/g, "");
  const withoutBiology = normalized.replace(/生物/g, "");
  const hasPhysics = normalized.includes("物理") || withoutBiology.includes("物");
  const hasHistory = normalized.includes("历史") || normalized.includes("史");
  if (hasPhysics && !hasHistory) return "science";
  if (hasHistory && !hasPhysics) return "arts";
  return "unclassified";
}

function finiteSubjectScore(record: GradeScoreRecord, subject: string): boolean {
  return typeof record.scores[subject] === "number"
    || typeof record.assignedScores[subject] === "number";
}

function hasCompleteTotal(
  record: GradeScoreRecord,
  subjects: string[],
  mode: GradeStatisticsTemplate["scoreMode"],
): boolean {
  const values = mode === "raw" ? record.scores : record.assignedScores;
  return subjects.length > 0 && subjects.every((subject) =>
    typeof record.scores[subject] === "number" && Number.isFinite(record.scores[subject])
    && typeof values[subject] === "number" && Number.isFinite(values[subject]),
  );
}

export function inferGradeClassAcademicTrack(
  classId: string,
  records: GradeScoreRecord[],
  context: GradeImportContext,
): GradeAcademicTrackClassification {
  const selections = [
    ...(context.classProfiles?.[classId]?.subjectSelections || []),
    ...context.students
      .filter((student) => student.classId === classId)
      .map((student) => student.subjectSelection || ""),
    ...records
      .filter((record) => record.classId === classId)
      .map((record) => record.subjectSelection || ""),
  ].map((value) => value.trim()).filter(Boolean);

  let scienceVotes = 0;
  let artsVotes = 0;
  selections.forEach((selection) => {
    const track = inferGradeAcademicTrackFromSelection(selection);
    if (track === "science") scienceVotes += 1;
    if (track === "arts") artsVotes += 1;
  });
  if (scienceVotes > artsVotes) return "science";
  if (artsVotes > scienceVotes) return "arts";

  const classRecords = records.filter((record) => record.classId === classId);
  const physicsCount = classRecords.filter((record) => finiteSubjectScore(record, "物理")).length;
  const historyCount = classRecords.filter((record) => finiteSubjectScore(record, "历史")).length;
  if (physicsCount > historyCount) return "science";
  if (historyCount > physicsCount) return "arts";
  return "unclassified";
}

function buildColumns(
  classes: GradeTotalScoreSegmentClass[],
  trackVisibility: Record<GradeAcademicTrack, Record<GradeTotalScoreTargetKey, boolean>>,
  options: GradeTotalScoreSegmentOptions,
): GradeTotalScoreSegmentColumn[] {
  const columns: GradeTotalScoreSegmentColumn[] = [];
  // Preserve the shared class order, including interleaved science/arts classes.
  // Place each track subtotal immediately after its last class in that order.
  classes.forEach((item, index) => {
    columns.push({
      key: item.classId,
      label: item.classLabel,
      kind: "class",
      classId: item.classId,
      track: item.track === "unclassified" ? undefined : item.track,
      classIds: [item.classId],
    });
    const track = item.track;
    if (track === "unclassified" || classes.slice(index + 1).some((next) => next.track === track)) return;
    if (!TARGET_KEYS.some((key) => trackVisibility[track][key])) return;
    columns.push({
      key: SUBTOTAL_KEYS[track],
      label: track === "science" ? "理科小计" : "文科小计",
      kind: "subtotal",
      track,
      classIds: classes.filter((entry) => entry.track === track).map((entry) => entry.classId),
    });
  });
  columns.push({
    key: TOTAL_KEY,
    label: "总计",
    kind: "total",
    classIds: classes.map((item) => item.classId).filter((id) => options.totalClassIds?.segment?.includes(id) ?? true),
  });
  const available = new Set(classes.map((item) => item.classId));
  for (const subtotal of [...(options.subtotals || [])].sort((a, b) => a.position - b.position)) {
    columns.splice(Math.max(0, Math.min(columns.length, subtotal.position)), 0, {
      key: `__custom_subtotal__${subtotal.id}`,
      label: subtotal.name || "小计",
      kind: "subtotal",
      classIds: [...new Set(subtotal.classIds)].filter((id) => available.has(id)),
    });
  }
  return columns;
}

function sumNumbers(values: Array<number | null | undefined>): number | null {
  const numbers = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  return numbers.length > 0 ? numbers.reduce((sum, value) => sum + value, 0) : null;
}

function generalStandardVisible(
  template: GradeStatisticsTemplate,
  key: GradeTotalScoreTargetKey,
): boolean {
  return template.totalScoreSegmentOptions?.generalStandardVisibility?.[key] === true;
}

function trackStandardVisible(
  template: GradeStatisticsTemplate,
  track: GradeAcademicTrack,
  key: GradeTotalScoreTargetKey,
): boolean {
  return template.totalScoreSegmentOptions?.trackStandardVisibility?.[track]?.[key] !== false;
}

function legacyThreshold(template: GradeStatisticsTemplate, key: GradeTotalScoreTargetKey): number | undefined {
  const options = template.totalScoreSegmentOptions || {};
  return {
    highScore1: options.highScore1Threshold,
    highScore2: options.highScore2Threshold,
    firstTier: options.firstTierThreshold,
    undergraduate: options.undergraduateThreshold,
  }[key];
}

function thresholdForTrack(
  template: GradeStatisticsTemplate,
  track: GradeAcademicTrackClassification,
  key: GradeTotalScoreTargetKey,
): number | undefined {
  const options = template.totalScoreSegmentOptions || {};
  const general = generalStandardVisible(template, key) ? options.generalThresholds?.[key] : undefined;
  if (track === "science" || track === "arts") {
    if (!trackStandardVisible(template, track, key)) return general;
    return options.trackThresholds?.[track]?.[key] ?? legacyThreshold(template, key) ?? general;
  }
  // Preserve old unified thresholds for historical reports without new standard visibility settings.
  return general ?? (Object.keys(options.generalStandardVisibility || {}).length > 0 ? undefined : legacyThreshold(template, key));
}

export function buildGradeTotalScoreSegmentReport(
  exam: GradeExam,
  template: GradeStatisticsTemplate,
  context: GradeImportContext,
  classAverageTemplate?: GradeStatisticsTemplate,
  rankSettings: GradeExamSettings = exam.settings,
  customTotal?: GradeCustomTotalScore,
): GradeTotalScoreSegmentReport {
  const options = template.totalScoreSegmentOptions || {};
  const customRange = customTotal && options.customTotalRanges?.[customTotal.id];
  const range = resolveTotalScoreSegmentRange(customRange
    ? { ...template, ...customRange } : template);
  const segmentSize = range.segmentSize;
  const customValues = customTotal
    ? participatingGradeRecords(exam.records)
      .map((record) => gradeCustomTotal(record, customTotal))
      .filter((value): value is number => value !== null) : [];
  const segmentMin = customTotal && customRange?.segmentMin === undefined ? 0 : range.segmentMin;
  const segmentMax = customTotal && customRange?.segmentMax === undefined
    ? Math.ceil(customValues.reduce((maximum, value) => Math.max(maximum, value), 0) / segmentSize) * segmentSize : range.segmentMax;
  const configuredSpecial = customTotal
    ? options.customTotalSpecialThresholds?.[customTotal.id]
    : options.specialThresholds;
  const specialThresholds = [...new Set(configuredSpecial || [])]
    .filter((value) => Number.isFinite(value) && value >= 0 && value <= 2000)
    .sort((left, right) => right - left);
  const classOptions = resolveClassAverageOptions(exam, context, classAverageTemplate?.classAverageOptions);
  const hiddenClassIds = new Set(classOptions.hiddenClassIds || []);
  const recordsByClass = new Map<string, GradeScoreRecord[]>();
  participatingGradeRecords(exam.records).forEach((record) => {
    const current = recordsByClass.get(record.classId) || [];
    current.push(record);
    recordsByClass.set(record.classId, current);
  });
  const classNames = new Map(context.classes.map((item) => [item.id, item.name]));
  // Default total always counts every examined subject. Custom totals provide
  // the only explicit subject subset for this report.
  const effectiveTemplate = { ...template, subjects: [...exam.subjects] };

  const sourceClasses = (classOptions.classOrder || [])
    .filter((classId) => !hiddenClassIds.has(classId))
    .map((classId) => {
      const records = recordsByClass.get(classId) || [];
      const className = classNames.get(classId) || records[0]?.className || classId;
      return {
        classId,
        className,
        classLabel: classOptions.classLabels?.[classId] || className,
        track: inferGradeClassAcademicTrack(classId, exam.records, context),
      } satisfies GradeTotalScoreSegmentClass;
    });
  const customThresholds = customTotal ? options.customTotalGeneralThresholds?.[customTotal.id] : undefined;
  const customVisibility = customTotal ? options.customTotalGeneralVisibility?.[customTotal.id] : undefined;
  const generalVisibility = Object.fromEntries(TARGET_KEYS.map((key) => [
    key, customTotal
      ? (customVisibility?.[key] ?? typeof customThresholds?.[key] === "number")
      : generalStandardVisible(template, key),
  ])) as GradeTotalScoreSegmentReport["generalVisibility"];
  const trackVisibility = Object.fromEntries((["science", "arts"] as const).map((track) => [
    track,
    Object.fromEntries(TARGET_KEYS.map((key) => [
      key, customTotal ? false : trackStandardVisible(template, track, key),
    ])),
  ])) as GradeTotalScoreSegmentReport["trackVisibility"];
  const classes = sourceClasses;
  const columns = buildColumns(classes, trackVisibility, options);

  const studentSelections = new Map(context.students.map((student) => [student.id, student.subjectSelection || ""]));
  const electiveSubjects = new Set<string>(ELECTIVE_GRADE_SUBJECTS);
  const totalsByClass = new Map(classes.map((classItem) => [
    classItem.classId,
    (recordsByClass.get(classItem.classId) || []).flatMap((record) => {
      if (customTotal) {
        const total = gradeCustomTotal(record, customTotal);
        return total === null ? [] : [total];
      }
      const rankedSubjects = effectiveTemplate.subjects;
      const requiredCoreSubjects = rankedSubjects.filter((subject) => !electiveSubjects.has(subject));
      const availableElectives = rankedSubjects.filter((subject) => electiveSubjects.has(subject));
      const expectedSubjectCount = requiredCoreSubjects.length + Math.min(3, availableElectives.length);
      const requiredFullCore = effectiveTemplate.subjects.filter((subject) => !electiveSubjects.has(subject));
      const expectedFullCount = requiredFullCore.length + Math.min(3, effectiveTemplate.subjects.filter((subject) => electiveSubjects.has(subject)).length);
      if (expectedSubjectCount === 0) return [];
      const sourceScores = effectiveTemplate.scoreMode === "raw" ? record.scores : record.assignedScores;
      const fullAttended = effectiveTemplate.subjects.filter((subject) =>
        typeof record.scores[subject] === "number" && Number.isFinite(record.scores[subject])
        && typeof sourceScores[subject] === "number" && Number.isFinite(sourceScores[subject]));
      if (expectedFullCount > 0 && (fullAttended.length < expectedFullCount
        || !requiredFullCore.every((subject) => fullAttended.includes(subject)))) return [];
      const totalTemplate = { ...effectiveTemplate, subjects: rankedSubjects };
      const total = gradeTemplateTotal(record, totalTemplate);
      if (total === null || !Number.isFinite(total)) return [];
      const selected = inferStatisticSubjectsFromSelections(rankedSubjects, [
        record.subjectSelection || studentSelections.get(record.studentId) || "",
      ]);
      const required = selected?.length ? [...new Set([...requiredCoreSubjects, ...selected])] : null;
      if (required && required.length >= expectedSubjectCount) {
        return hasCompleteTotal(record, required, effectiveTemplate.scoreMode)
          ? [total] : [];
      }
      const modeScores = effectiveTemplate.scoreMode === "raw" ? record.scores : record.assignedScores;
      const attended = rankedSubjects.filter((subject) =>
        typeof record.scores[subject] === "number" && Number.isFinite(record.scores[subject])
        && typeof modeScores[subject] === "number" && Number.isFinite(modeScores[subject]),
      );
      return requiredCoreSubjects.every((subject) => attended.includes(subject))
        && attended.length >= expectedSubjectCount
        ? [total] : [];
    }),
  ]));
  const unifiedClassIds = new Set(classes
    .filter((item) => totalRankingGroupKey(rankSettings, item.classId) === "[]")
    .map((item) => item.classId));
  const validTotalCounts = Object.fromEntries(columns.map((column) => [
    column.key,
    column.classIds.reduce((sum, classId) => sum + (totalsByClass.get(classId)?.length || 0), 0),
  ]));
  const unifiedValidTotalCounts = Object.fromEntries(columns.map((column) => [
    column.key,
    column.classIds.filter((id) => unifiedClassIds.has(id))
      .reduce((sum, classId) => sum + (totalsByClass.get(classId)?.length || 0), 0),
  ]));

  const rows: GradeTotalScoreSegmentRow[] = [];
  const thresholds: number[] = [];
  for (let value = segmentMax; value >= segmentMin; value -= segmentSize) thresholds.push(value);
  const specialSet = new Set(specialThresholds);
  for (const threshold of [...new Set([...thresholds, ...specialThresholds])].sort((a, b) => b - a)) {
    const classCounts = Object.fromEntries(classes.map((classItem) => [
      classItem.classId,
      (totalsByClass.get(classItem.classId) || []).filter((total) => total >= threshold).length,
    ]));
    rows.push({
      threshold,
      isSpecial: specialSet.has(threshold),
      counts: Object.fromEntries(columns.map((column) => [
        column.key,
        column.classIds.reduce((sum, classId) => sum + (classCounts[classId] || 0), 0),
      ])),
    });
  }

  const segmentOptions = template.totalScoreSegmentOptions || {};
  const separateGroups = new Map<string, GradeTotalScoreSegmentClass[]>();
  classes.forEach((classItem) => {
    const groupKey = totalRankingGroupKey(rankSettings, classItem.classId);
    if (groupKey === "[]") return;
    separateGroups.set(groupKey, [...(separateGroups.get(groupKey) || []), classItem]);
  });
  const separateStandards = [...separateGroups].map(([key, groupClasses]) => ({
    key,
    label: `单独排名（${groupClasses.map((item) => item.classLabel).join("、")}）`,
    classIds: groupClasses.map((classItem) => classItem.classId),
    classLabels: groupClasses.map((classItem) => classItem.classLabel),
    thresholds: Object.fromEntries(TARGET_KEYS.map((targetKey) => [
      targetKey,
      segmentOptions.separateRankThresholds?.[key]?.[targetKey] ?? null,
    ])) as Record<GradeTotalScoreTargetKey, number | null>,
  }));
  const generalStandards = Object.fromEntries(TARGET_KEYS.map((key) => [
    key, (customTotal ? customThresholds?.[key] : segmentOptions.generalThresholds?.[key]) ?? null,
  ])) as GradeTotalScoreSegmentReport["generalStandards"];
  const trackStandards = Object.fromEntries((["science", "arts"] as const).map((track) => [
    track,
    Object.fromEntries(TARGET_KEYS.map((key) => [
      key,
      thresholdForTrack(template, track, key) ?? null,
    ])),
  ])) as GradeTotalScoreSegmentReport["trackStandards"];
  const targets = Object.fromEntries(classes.map((classItem) => [
    classItem.classId,
    segmentOptions.classTargets?.[classItem.classId] || {},
  ]));
  const lineCounts = Object.fromEntries(TARGET_KEYS.map((key) => [
    key,
    Object.fromEntries(classes.map((classItem) => {
      const groupKey = totalRankingGroupKey(rankSettings, classItem.classId);
      const threshold = customTotal
        ? (generalVisibility[key] ? customThresholds?.[key] : undefined)
        : ((groupKey === "[]" ? undefined : segmentOptions.separateRankThresholds?.[groupKey]?.[key])
          ?? thresholdForTrack(template, classItem.track, key));
      return [
        classItem.classId,
        typeof threshold === "number"
          ? (totalsByClass.get(classItem.classId) || []).filter((total) => total >= threshold).length
          : null,
      ];
    })),
  ])) as Record<GradeTotalScoreTargetKey, Record<string, number | null>>;

  // Table totals follow the selected classes, including separate-ranking classes.
  // Track subtotals and shared-standard statistics retain their unified-ranking scope.
  const unifiedIds = (classIds: string[]) => classIds.filter((id) => unifiedClassIds.has(id));
  const totalIds = (key: GradeTotalScoreAggregateKey) => classes.map((item) => item.classId)
    .filter((id) => options.totalClassIds?.[key]?.includes(id) ?? true);
  const totalStandardValidCounts = Object.fromEntries(TARGET_KEYS.map((key) => [
    key, totalIds(key).reduce((sum, id) => sum + (totalsByClass.get(id)?.length || 0), 0),
  ])) as Record<GradeTotalScoreTargetKey, number>;
  const valuesByColumns = (
    key: GradeTotalScoreTargetKey,
    classValues: Record<string, number | string | null>,
    aggregate: (classIds: string[]) => number | string | null,
  ) => Object.fromEntries(columns.map((column) => [
    column.key,
    column.kind === "class" && column.classId
      ? classValues[column.classId] ?? null
      : aggregate(column.kind === "total" ? totalIds(key) : column.track ? unifiedIds(column.classIds) : column.classIds),
  ]));

  const targetValues = (key: GradeTotalScoreTargetKey) => {
    const perClass = Object.fromEntries(classes.map((classItem) => [
      classItem.classId,
      targets[classItem.classId]?.[key] ?? null,
    ]));
    return valuesByColumns(key, perClass, (classIds) => sumNumbers(classIds.map((classId) => perClass[classId] as number | null)));
  };
  const countValues = (key: GradeTotalScoreTargetKey) => {
    const perClass = Object.fromEntries(classes.map((classItem) => [classItem.classId, lineCounts[key][classItem.classId]]));
    return valuesByColumns(key, perClass, (classIds) => sumNumbers(classIds.map((classId) => perClass[classId] as number | null)));
  };
  const statusValues = (key: GradeTotalScoreTargetKey) => {
    const perClass = Object.fromEntries(classes.map((classItem) => {
      const target = targets[classItem.classId]?.[key];
      const actual = lineCounts[key][classItem.classId];
      if (typeof target !== "number" || typeof actual !== "number") return [classItem.classId, null];
      const difference = actual - target;
      return [classItem.classId, difference >= 0 ? `完成（+${difference}）` : `未完成（${difference}）`];
    }));
    return valuesByColumns(key, perClass, (classIds) => {
      const target = sumNumbers(classIds.map((classId) => targets[classId]?.[key]));
      const actual = sumNumbers(classIds.map((classId) => lineCounts[key][classId]));
      if (target === null || actual === null) return null;
      const difference = actual - target;
      return difference >= 0 ? `完成（+${difference}）` : `未完成（${difference}）`;
    });
  };
  const rateValues = (key: GradeTotalScoreTargetKey) => {
    const perClass = Object.fromEntries(classes.map((classItem) => {
      const actual = lineCounts[key][classItem.classId];
      const total = totalsByClass.get(classItem.classId)?.length || 0;
      return [
        classItem.classId,
        typeof actual === "number" && total > 0 ? `${((actual / total) * 100).toFixed(1)}%` : null,
      ];
    }));
    return valuesByColumns(key, perClass, (classIds) => {
      const actual = sumNumbers(classIds.map((classId) => lineCounts[key][classId]));
      const total = classIds.reduce((sum, classId) => sum + (totalsByClass.get(classId)?.length || 0), 0);
      return actual !== null && total > 0 ? `${((actual / total) * 100).toFixed(1)}%` : null;
    });
  };

  const generalCountValues = (key: GradeTotalScoreTargetKey) => {
    const threshold = generalStandards[key];
    const perClass = Object.fromEntries(classes.map((classItem) => [
      classItem.classId,
      threshold === null || !unifiedClassIds.has(classItem.classId) ? null : (totalsByClass.get(classItem.classId) || [])
        .filter((total) => total >= threshold).length,
    ]));
    return valuesByColumns(key, perClass, (classIds) => sumNumbers(classIds.map((classId) => perClass[classId])));
  };
  const generalStandardStats = Object.fromEntries(TARGET_KEYS.map((key) => {
    const ids = unifiedIds(totalIds(key));
    const threshold = generalStandards[key];
    const count = sumNumbers(ids.map((id) => threshold === null
      ? null : (totalsByClass.get(id) || []).filter((total) => total >= threshold).length));
    const candidates = ids.reduce((sum, id) => sum + (totalsByClass.get(id)?.length || 0), 0);
    return [key, { count, candidates }];
  })) as GradeTotalScoreSegmentReport["generalStandardStats"];
  const extraGeneralRows = TARGET_KEYS.filter((key) => generalVisibility[key]
    && (["science", "arts"] as const).some((track) => trackVisibility[track][key]))
    .map((key) => ({
      key: `general-${key}Count`,
      label: `通用${{ highScore1: "高分1", highScore2: "高分2", firstTier: "一本", undergraduate: "本科" }[key]}达线数`,
      kind: "count" as const,
      values: generalCountValues(key),
    }));

  const summaryRows: GradeTotalScoreSummaryRow[] = [
    {
      key: "attendedCount",
      label: "实考人数",
      kind: "count",
      values: validTotalCounts,
    },
    { key: "highScore1Target", label: "高分1目标", kind: "target", targetKey: "highScore1", values: targetValues("highScore1") },
    { key: "highScore1Count", label: "高分1达线数", kind: "count", values: countValues("highScore1") },
    { key: "highScore1Status", label: "完成情况", kind: "status", values: statusValues("highScore1") },
    { key: "highScore2Target", label: "高分2目标", kind: "target", targetKey: "highScore2", values: targetValues("highScore2") },
    { key: "highScore2Count", label: "高分2达线数", kind: "count", values: countValues("highScore2") },
    { key: "highScore2Status", label: "达线情况", kind: "status", values: statusValues("highScore2") },
    { key: "firstTierTarget", label: "一本目标", kind: "target", targetKey: "firstTier", values: targetValues("firstTier") },
    { key: "firstTierCount", label: "一本人数", kind: "count", values: countValues("firstTier") },
    { key: "firstTierRate", label: "一本率", kind: "rate", values: rateValues("firstTier") },
    { key: "undergraduateTarget", label: "本科目标", kind: "target", targetKey: "undergraduate", values: targetValues("undergraduate") },
    { key: "undergraduateCount", label: "本科人数", kind: "count", values: countValues("undergraduate") },
    { key: "undergraduateRate", label: "本科率", kind: "rate", values: rateValues("undergraduate") },
    ...extraGeneralRows,
  ];

  return {
    customName: customTotal?.name,
    customId: customTotal?.id,
    title: customTotal
      ? `${exam.name}${customTotal.name}分数段汇总表（${customTotal.scoreMode === "raw" ? "原始分" : "赋分"}）`
      : `${exam.name}总分分数段汇总表（${template.scoreMode === "raw" ? "原始分" : "赋分"}）`,
    reportDate: exam.examDate || exam.createdAt.slice(0, 10),
    segmentMax,
    segmentMin,
    segmentSize,
    specialThresholds,
    generalStandards,
    generalVisibility,
    trackVisibility,
    trackStandards,
    separateStandards,
    classes,
    columns,
    rows,
    summaryRows: customTotal ? summaryRows.filter((row) => row.key === "attendedCount"
      || TARGET_KEYS.some((key) => generalVisibility[key]
        && (row.key === `${key}Count` || row.key === `${key}Rate`))) : summaryRows.filter((row) => {
      const key = TARGET_KEYS.find((candidate) => row.key.startsWith(candidate));
      return !key || generalVisibility[key]
        || (["science", "arts"] as const).some((track) => trackVisibility[track][key]);
    }),
    validTotalCounts,
    unifiedValidTotalCounts,
    totalStandardValidCounts,
    generalStandardStats,
  };
}
