import type { AnswerSheetLayoutSnapshot, AnswerSheetSnapshotQuestion, ExamPaper, ExamPaperProject } from "../types/index.js";
export type { AnswerSheetLayoutSnapshot } from "../types/index.js";

/** 打印时的稳定流程键与实际分栏，防止字体或分页算法变化重排已打印题号。 */

/** 锁定预览所需的最小快照；旧快照缺少 layout 时仍可兼容识别。 */
export interface AnswerSheetSnapshotLayout {
  title: string;
  questions: AnswerSheetSnapshotQuestion[];
  settings?: ExamPaper["answerSheetSettings"];
  projects?: ExamPaperProject[];
  sourceLayoutMode?: "grouped" | "flat";
  questionTypeLabels?: Record<string, string>;
  totalScore?: number;
  layout?: AnswerSheetLayoutSnapshot;
}

export function captureAnswerSheetLayout(pages: readonly HTMLElement[]): AnswerSheetLayoutSnapshot | null {
  const columnKeys = pages.flatMap((page) => Array.from(
    page.querySelectorAll<HTMLElement>(".answer-sheet-preview-column"),
    (column) => Array.from(column.querySelectorAll<HTMLElement>("[data-answer-sheet-flow-item]"),
      (item) => item.dataset.flowKey || ""),
  )).filter((column) => column.length > 0);
  const flowKeys = columnKeys.flat();
  if (flowKeys.length === 0 || flowKeys.some((key) => !key)
    || new Set(flowKeys).size !== flowKeys.length || !columnKeys.every((column) => column.length > 0)) return null;
  const sheetColumnCounts = pages.map((page) => page.querySelectorAll(".answer-sheet-preview-column").length);
  if (sheetColumnCounts.some((count) => count < 1)) return null;
  return { version: 1, flowKeys, columnKeys, sheetColumnCounts };
}

/** 快照与原始流程完全匹配才可启用，否则保留旧版兼容分页。 */
export function matchingAnswerSheetLayout(
  value: AnswerSheetLayoutSnapshot | null | undefined,
  flowKeys: readonly string[],
): AnswerSheetLayoutSnapshot | null {
  return validAnswerSheetLayout(value) && value.flowKeys.length === flowKeys.length
    && value.flowKeys.every((key, index) => key === flowKeys[index]) ? value : null;
}

export function validAnswerSheetLayout(value: AnswerSheetLayoutSnapshot | null | undefined): value is AnswerSheetLayoutSnapshot {
  if (!value || value.version !== 1 || !Array.isArray(value.flowKeys) || !Array.isArray(value.columnKeys)
    || value.flowKeys.length === 0 || value.flowKeys.some((key) => typeof key !== "string" || !key)
    || new Set(value.flowKeys).size !== value.flowKeys.length) return false;
  const flattened = value.columnKeys.flat();
  return value.columnKeys.length > 0 && value.columnKeys.every((column) => Array.isArray(column) && column.length > 0
    && column.every((key) => typeof key === "string" && Boolean(key)))
    && flattened.length === value.flowKeys.length
    && flattened.every((key, index) => key === value.flowKeys[index])
    && (!value.sheetColumnCounts || (value.sheetColumnCounts.length > 0
      && value.sheetColumnCounts.every((count) => Number.isInteger(count) && count > 0)
      && value.sheetColumnCounts.reduce((sum, count) => sum + count, 0) === value.columnKeys.length));
}
