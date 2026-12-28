import { genId } from "../domain-shared.js";
import { db } from "../runtime-db.js";
import type { AppState } from "../types.js";
import type {
  AnswerSheetSnapshot,
  AnswerSheetSnapshotQuestion,
  AnswerSheetSnapshotReason,
  ExamPaper,
  Lecture,
  QuestionType,
} from "../../src/types/index.js";
import type { AnswerSheetScanRegion, AnswerSheetScanStructure } from "../../src/types/scanner.js";
import { yantiNumberLayout } from "../../src/lib/yanti-number.js";
import { validAnswerSheetLayout, type AnswerSheetLayoutSnapshot } from "../../src/lib/answer-sheet-layout.js";
import {
  examPaperProjects,
  lectureAnswerSheetLayoutMode,
  lectureAnswerSheetProjects,
  lectureAnswerSheetQuestions,
  orderAnswerSheetQuestions,
  paperAnswerSheetQuestions,
} from "../../src/lib/answer-sheet-structure.js";

/**
 * 答题卡版面快照。
 *
 * 已下载或已扫描的答题卡必须绑定到当时的版面结构：二维码里带有版本号，
 * 扫描时按版本号解析快照，而不是按文档当前内容解析。因此：
 * - 快照一经写入永不修改，撤销下载/撤销扫描只解除文档上的锁定标记；
 * - 后续编辑版面会轮换版本号，旧二维码仍然解析到旧快照；
 * - 历史数据（无版本号、无快照）保持原有行为，不做猜测。
 */

export type AnswerSheetDocument = ExamPaper | Lecture;

function validRecognitionRegion(region: AnswerSheetScanRegion): boolean {
  return ["x", "y", "width", "height"].every((key) => {
    const value = region[key as "x"];
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
  }) && region.width > 0 && region.height > 0 && region.x + region.width <= 1.000001
    && region.y + region.height <= 1.000001 && Number.isInteger(region.page) && region.page >= 0;
}

/** 只接受完整、属于当前题目的打印坐标；不把客户端字段直接当作可信身份信息。 */
export function sanitizeAnswerSheetRecognition(
  value: AnswerSheetScanStructure | undefined,
  document: AnswerSheetDocument,
  documentType: "paper" | "lecture",
): AnswerSheetScanStructure | undefined {
  if (!value || value.documentId !== document.id || value.documentType !== documentType
    || (value.revisionId || undefined) !== (document.answerSheetRevisionId || undefined)
    || !value.identity?.region || !validRecognitionRegion(value.identity.region)) return undefined;
  const settings = document.answerSheetSettings;
  const layout = yantiNumberLayout(settings?.studentNumberMode, settings?.yantiSchoolCode, settings?.studentNumberDigits || 8);
  if (value.identity.mode !== layout.mode || value.identity.digits !== layout.digits
    || value.identity.prefix !== layout.prefix) return undefined;
  if (layout.mode === "yantiSchool") {
    const registered = (db.read("schools") || []).find((school: { id: string }) => school.id === document.schoolId);
    if (!registered?.yantiSchoolCode || layout.prefix !== `YT${registered.yantiSchoolCode}`) return undefined;
  }
  if (value.nameRegion && (value.nameRegion.type !== "name" || !validRecognitionRegion(value.nameRegion))) return undefined;
  const questionIds = new Set(documentType === "paper"
    ? (document as ExamPaper).questions.map((question) => question.id)
    : lectureAnswerSheetQuestions((document as Lecture).sections || [], lectureQuestionsById(document as Lecture)).map((question) => question.id));
  const regionIds = new Set<string>();
  const regions = value.regions.filter((region) => validRecognitionRegion(region)
    && ["choice", "fill", "essay"].includes(region.type)
    && (!region.questionId || questionIds.has(region.questionId))
    && (region.type !== "choice" || (Number.isInteger(region.optionCount) && (region.optionCount || 0) >= 2 && (region.optionCount || 0) <= 8
      && (region.option === undefined || (region.option.length === 1 && region.option >= "A" && region.option <= "H"
        && region.option.charCodeAt(0) - 65 < region.optionCount!))))
    && !regionIds.has(region.id) && Boolean(regionIds.add(region.id)));
  if (regions.length !== value.regions.length || !value.identity.region || value.identity.region.type !== "studentNumber") return undefined;
  const optionSets = new Map<string, Set<string>>();
  for (const region of regions.filter((entry) => entry.type === "choice" && entry.option)) {
    const options = optionSets.get(region.questionId!) || new Set<string>();
    if (options.has(region.option!)) return undefined;
    options.add(region.option!);
    optionSets.set(region.questionId!, options);
  }
  for (const [questionId, options] of optionSets) {
    const count = regions.find((region) => region.questionId === questionId && region.option)?.optionCount || 0;
    if (options.size !== count || regions.some((region) => region.questionId === questionId && region.type === "choice" && !region.option)
      || Array.from({ length: count }, (_, index) => String.fromCharCode(65 + index)).some((option) => !options.has(option))) return undefined;
  }
  // 快照名称以服务端文档为准，不接受客户端伪造的历史信息。
  return structuredClone({ ...value, title: document.title, regions });
}

/** 旧快照和首次扫描只返回固定身份规则，不猜测位置或当前题目坐标。 */
export function snapshotRecognition(snapshot: AnswerSheetSnapshot | AnswerSheetScanStructure): AnswerSheetScanStructure | null {
  if ("identity" in snapshot) return structuredClone(snapshot);
  if (snapshot.recognition) return { ...structuredClone(snapshot.recognition), title: snapshot.title };
  const settings = snapshot.settings;
  const layout = yantiNumberLayout(settings?.studentNumberMode, settings?.yantiSchoolCode, settings?.studentNumberDigits || 8);
  return {
    documentId: snapshot.documentId, documentType: snapshot.documentType,
    revisionId: snapshot.revisionId || null, title: snapshot.title,
    identity: { mode: layout.mode, digits: layout.digits, prefix: layout.prefix }, regions: [],
  };
}

export function isAnswerSheetDocumentType(type: "paper" | "lecture"): boolean {
  return type === "paper" || type === "lecture";
}

/** 文档上记录版面锁定状态的字段。 */
export interface AnswerSheetFreezeState {
  /** 最近一次下载/打印时间；撤销下载后清除。 */
  answerSheetExportedAt?: string;
  /** 首次扫描时间；撤销扫描后清除。 */
  answerSheetScannedAt?: string;
}

/** 文档是否处于“已下载或已扫描”的版面锁定状态。 */
export function isAnswerSheetFrozen(
  document: AnswerSheetFreezeState | null | undefined,
): boolean {
  return Boolean(document?.answerSheetExportedAt || document?.answerSheetScannedAt);
}

function readSnapshots(state?: AppState): AnswerSheetSnapshot[] {
  const source = state ? state.answerSheetSnapshots : db.read("answerSheetSnapshots");
  return (Array.isArray(source) ? source : []) as AnswerSheetSnapshot[];
}

function writeSnapshots(snapshots: AnswerSheetSnapshot[], state?: AppState): void {
  if (state) state.answerSheetSnapshots = snapshots;
  else db.write("answerSheetSnapshots", snapshots);
}

export function listAnswerSheetSnapshots(documentId: string, state?: AppState): AnswerSheetSnapshot[] {
  return readSnapshots(state)
    .filter((snapshot) => snapshot.documentId === documentId)
    .sort((left, right) => left.frozenAt.localeCompare(right.frozenAt));
}

/**
 * 按二维码绑定的版本解析快照。找不到快照时返回 null，由调用方决定是否回退到
 * 文档当前内容（仅当版本号与当前版本一致时才允许回退）。
 */
export function resolveAnswerSheetSnapshot(
  documentId: string,
  revisionId: string | undefined,
  state?: AppState,
): AnswerSheetSnapshot | null {
  const snapshots = listAnswerSheetSnapshots(documentId, state);
  if (revisionId === undefined) {
    return snapshots.find((snapshot) => !snapshot.revisionId) || null;
  }
  return snapshots.find((snapshot) => snapshot.revisionId === revisionId) || null;
}

function snapshotQuestionsForPaper(paper: ExamPaper): AnswerSheetSnapshotQuestion[] {
  return orderAnswerSheetQuestions(
    paperAnswerSheetQuestions(paper.questions || [], paper.contentBlocks),
    {
      layoutMode: paper.layoutMode,
      projects: examPaperProjects(paper.projects),
      questionTypeOrder: paper.questionTypeOrder,
    },
  );
}

function snapshotQuestionsForLecture(
  lecture: Lecture,
  questionsById: ReadonlyMap<string, { type: QuestionType; stem: string; options?: string[]; score?: number; answer?: string }>,
): AnswerSheetSnapshotQuestion[] {
  return lectureAnswerSheetQuestions(lecture.sections || [], questionsById);
}

function lectureQuestionsById(
  lecture: Lecture,
  state?: AppState,
): Map<string, { type: QuestionType; stem: string; options?: string[]; score?: number; answer?: string }> {
  const questions = (state ? state.questions : db.read("questions")) as Array<{
    id: string; type: QuestionType; stem: string; options?: string[]; score?: number; answer?: string;
  }> | undefined;
  const needed = new Set<string>();
  const walk = (sections: Lecture["sections"]): void => {
    for (const section of sections || []) {
      if (section.questionId) needed.add(section.questionId);
      walk(section.children || []);
    }
  };
  walk(lecture.sections);
  const map = new Map<string, { type: QuestionType; stem: string; options?: string[]; score?: number; answer?: string }>();
  for (const question of questions || []) {
    if (needed.has(question.id)) {
      map.set(question.id, {
        type: question.type, stem: question.stem, options: question.options, score: question.score, answer: question.answer,
      });
    }
  }
  return map;
}

/**
 * 固化当前版面。同一文档同一版本只固化一次；重复下载或扫描不会覆盖既有快照，
 * 因此历史答题卡的结构永远保持首次固化时的样子。
 */
export function captureAnswerSheetSnapshot(
  document: AnswerSheetDocument,
  documentType: "paper" | "lecture",
  reason: AnswerSheetSnapshotReason,
  state?: AppState,
  recognition?: AnswerSheetScanStructure,
  layout?: AnswerSheetLayoutSnapshot | null,
): AnswerSheetSnapshot {
  const existing = resolveAnswerSheetSnapshot(document.id, document.answerSheetRevisionId, state);
  if (existing) return existing;
  const now = new Date().toISOString();
  const snapshot: AnswerSheetSnapshot = {
    id: genId("sheet-snapshot"),
    schoolId: document.schoolId,
    teacherId: document.teacherId,
    documentType,
    documentId: document.id,
    ...(document.answerSheetRevisionId ? { revisionId: document.answerSheetRevisionId } : {}),
    reason,
    frozenAt: now,
    title: document.title,
    grade: document.grade,
    schoolYear: document.schoolYear,
    ...(document.answerSheetSettings ? { settings: document.answerSheetSettings } : {}),
    questions: documentType === "paper"
      ? snapshotQuestionsForPaper(document as ExamPaper)
      : snapshotQuestionsForLecture(document as Lecture, lectureQuestionsById(document as Lecture, state)),
    ...(documentType === "paper"
      ? {
        projects: examPaperProjects((document as ExamPaper).projects),
        sourceLayoutMode: (document as ExamPaper).layoutMode || "grouped",
        questionTypeLabels: (document as ExamPaper).questionTypeLabels,
        questionTypeOrder: (document as ExamPaper).questionTypeOrder,
        totalScore: (document as ExamPaper).totalScore,
      }
      : {
        projects: lectureAnswerSheetProjects((document as Lecture).sections || []),
        sourceLayoutMode: lectureAnswerSheetLayoutMode((document as Lecture).sections || []),
      }),
  };
  // 快照必须与文档后续编辑完全隔离：深拷贝避免同一次事务内的后续写入污染历史。
  const frozen = structuredClone(snapshot);
  const measured = sanitizeAnswerSheetRecognition(recognition, document, documentType);
  if (measured) frozen.recognition = measured;
  if (validAnswerSheetLayout(layout)) frozen.layout = structuredClone(layout);
  writeSnapshots([...readSnapshots(state), frozen], state);
  return frozen;
}

/** 扫描的版本是否就是文档当前版本；只有当前版本才需要固化并锁定。 */
export function isCurrentAnswerSheetRevision(
  document: Pick<AnswerSheetDocument, "answerSheetRevisionId">,
  scannedRevisionId: string | undefined,
): boolean {
  return (scannedRevisionId || undefined) === (document.answerSheetRevisionId || undefined);
}

/**
 * 版本轮换：当前版本已被快照固化后再次调整版面，必须生成新的版本号。
 * 旧二维码继续绑定旧快照（无版本号的 v1 二维码仍解析到无版本快照），新打印的
 * 答题卡才使用新结构；从未固化过的历史数据保持原版本号，不做猜测性迁移。
 */
export function rotateAnswerSheetRevisionId(
  documentId: string,
  currentRevisionId: string | undefined,
  state?: AppState,
): string | undefined {
  return resolveAnswerSheetSnapshot(documentId, currentRevisionId, state)
    ? genId("sheet")
    : undefined;
}

/** 记录撤销时间，仅用于审计与界面提示；快照的题目结构永不修改。 */
export function markAnswerSheetSnapshotRevoked(
  documentId: string,
  revisionId: string | undefined,
  state?: AppState,
): void {
  const snapshots = readSnapshots(state);
  const now = new Date().toISOString();
  const next = snapshots.map((snapshot) => (
    snapshot.documentId === documentId && (snapshot.revisionId || undefined) === (revisionId || undefined)
      ? { ...snapshot, revokedAt: now }
      : snapshot
  ));
  writeSnapshots(next, state);
}

/** 快照题目转为评分所需的结构；旧快照缺少答案时按空答案处理，绝不读取文档当前答案。 */
export function snapshotGradingQuestions(snapshot: AnswerSheetSnapshot): Array<{
  id: string;
  number: number;
  kind: "choice" | "fill" | "essay";
  fullScore: number;
  optionCount?: number;
  answer?: string;
}> {
  return (snapshot.questions || []).map((question, index) => {
    const kind = question.type === "single" || question.type === "multiple" ? "choice"
      : question.type === "short" || question.type === "conceptFill" ? "fill" : "essay";
    return {
      id: question.id,
      number: index + 1,
      kind: kind as "choice" | "fill" | "essay",
      fullScore: typeof question.score === "number" ? question.score : 0,
      ...(kind === "choice" ? { optionCount: Math.min(8, Math.max(2, question.options?.length || 4)) } : {}),
      answer: question.answer,
    };
  });
}

/** 会改变答题卡版面或题面结构的字段；冻结期间一律拒绝修改。 */
const PAPER_FROZEN_FIELDS = [
  "title", "grade", "schoolYear", "duration", "totalScore", "questions",
  "contentBlocks", "layoutMode", "questionTypeOrder", "questionTypeLabels", "projects",
  "answerSheetSettings",
] as const;
const LECTURE_FROZEN_FIELDS = [
  "title", "grade", "schoolYear", "sections", "contentBlocks", "answerSheetSettings",
] as const;

function changedKeys(
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
  keys: readonly string[],
): string[] {
  return keys.filter((key) => Object.prototype.hasOwnProperty.call(patch, key)
    && JSON.stringify(current[key]) !== JSON.stringify(patch[key]));
}

/**
 * 冻结期间拒绝任何会改变答题卡版面的修改。撤销下载/撤销扫描后才允许继续调整，
 * 调整会生成新的版本号，历史答题卡仍按原快照识别。
 */
export function assertAnswerSheetEditable(
  current: AnswerSheetDocument & AnswerSheetFreezeState,
  patch: Partial<AnswerSheetDocument>,
  type: "paper" | "lecture",
): void {
  if (!isAnswerSheetFrozen(current)) return;
  const keys = type === "paper" ? PAPER_FROZEN_FIELDS : LECTURE_FROZEN_FIELDS;
  const changed = changedKeys(current as unknown as Record<string, unknown>, patch as Record<string, unknown>, keys);
  if (changed.length === 0) return;
  const reason = current.answerSheetExportedAt && current.answerSheetScannedAt
    ? "答题卡已下载并已扫描"
    : current.answerSheetScannedAt ? "答题卡已扫描" : "答题卡已下载";
  throw new Error(`${reason}，不能调整答题卡版面；请先撤销下载或撤销扫描`);
}

export function sameAnswerSheetSettings(
  left: ExamPaper["answerSheetSettings"] | undefined,
  right: ExamPaper["answerSheetSettings"] | undefined,
): boolean {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}
