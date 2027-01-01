import type { QuestionType } from "@/types";

export type AnswerSheetResourceType = "exam-paper" | "lecture";
export type AnswerSheetPaperSize = "A4" | "16K" | "A3" | "8K";

export const ANSWER_SHEET_PAPER_MM: Record<AnswerSheetPaperSize, { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  "16K": { width: 185, height: 260 },
  A3: { width: 420, height: 297 },
  "8K": { width: 370, height: 260 },
};
export type AnswerSheetMode = "blank" | "with-questions";
export type AnswerSheetChoiceLayout = "inline" | "concentrated";
export type AnswerSheetChoiceDirection = "horizontal" | "vertical";
export type AnswerSheetWideColumns = 2 | 3;
export type AnswerSheetBoxStyle = "solid" | "dashed";
export type AnswerSheetOptionBreak = "new-line" | "same-line";

export interface AnswerSheetImageLayout {
  x: number;
  y: number;
  width: number;
  wrap?: "left" | "right" | "none";
  caption?: string;
}

export interface AnswerSheetInlineBlankLayout {
  x: number;
  y: number;
  width?: number;
  height?: number;
}

export interface AnswerSheetInlineImageLayout {
  x: number;
  y: number;
  wrap: "left" | "right" | "none";
  caption?: string;
}

/** Legacy "none" layouts must also remain in the text flow. */
export function answerSheetImageWrap(wrap?: "left" | "right" | "none"): "left" | "right" {
  return wrap === "right" ? "right" : "left";
}

export interface AnswerSheetSettings {
  paperSize: AnswerSheetPaperSize;
  mode: AnswerSheetMode;
  studentNumberDigits: number;
  studentNumberMode?: import("./yanti-number").StudentNumberMode;
  yantiSchoolCode?: string;
  choiceLayout: AnswerSheetChoiceLayout;
  concentratedChoiceDirection?: AnswerSheetChoiceDirection;
  widePaperColumns: AnswerSheetWideColumns;
  a4Columns: 1 | 2;
  answerBoxStyle: AnswerSheetBoxStyle;
  stemFontSize: number;
  /** Extra space following each question in the stem-visible layout, in CSS pixels. */
  questionGapPx?: number;
  /** Per-question overrides of the default gap (keyed by question ID). */
  questionGapOverrides?: Record<string, number>;
  answerBoxHeights?: Record<string, number>;
  answerBoxWidths?: Record<string, number>;
  choiceOptionBreaks?: Record<string, Record<number, AnswerSheetOptionBreak>>;
  essayImageLayouts?: Record<string, AnswerSheetImageLayout[]>;
  questionImageLayouts?: Record<string, Record<string, AnswerSheetInlineImageLayout[]>>;
  inlineBlankLayouts?: Record<string, Record<string, AnswerSheetInlineBlankLayout[]>>;
  answerBoxPositions?: Record<string, { x: number; y: number }>;
}

export interface AnswerSheetProject {
  id: string;
  name: string;
}

export interface AnswerSheetQuestion {
  id: string;
  projectId?: string;
  label?: string;
  type: QuestionType;
  stem: string;
  options?: string[];
  score?: number;
}

export const DEFAULT_STUDENT_NUMBER_DIGITS = 8;
export const MIN_STUDENT_NUMBER_DIGITS = 1;
export const MAX_STUDENT_NUMBER_DIGITS = 12;

export const DEFAULT_ANSWER_SHEET_SETTINGS: AnswerSheetSettings = {
  paperSize: "A4",
  mode: "blank",
  studentNumberDigits: DEFAULT_STUDENT_NUMBER_DIGITS,
  choiceLayout: "inline",
  concentratedChoiceDirection: "horizontal",
  widePaperColumns: 2,
  a4Columns: 1,
  answerBoxStyle: "solid",
  stemFontSize: 12,
  questionGapPx: 0,
};

/** Only an implicit fresh card may inherit the current school's yanti number. */
export function defaultSchoolNumberSettings(
  current: AnswerSheetSettings,
  schoolCode: string | undefined,
): AnswerSheetSettings {
  if (!schoolCode || current.studentNumberMode !== undefined
    || (current.yantiSchoolCode && current.yantiSchoolCode !== schoolCode)) return current;
  return { ...current, studentNumberMode: "yantiSchool", yantiSchoolCode: schoolCode };
}

export function normalizeAnswerSheetStemFontSize(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_ANSWER_SHEET_SETTINGS.stemFontSize;
  return Math.min(20, Math.max(10, Math.round(value)));
}

export function normalizeAnswerSheetQuestionGap(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(120, Math.max(0, Math.round(value)));
}

export function normalizeStudentNumberDigits(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_STUDENT_NUMBER_DIGITS;
  return Math.min(
    MAX_STUDENT_NUMBER_DIGITS,
    Math.max(MIN_STUDENT_NUMBER_DIGITS, Math.round(value)),
  );
}

export { buildAnswerSheetQrPayload } from "./answer-sheet-qr";
