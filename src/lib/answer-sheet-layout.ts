import type { AnswerSheetLayoutSnapshot, AnswerSheetSnapshotQuestion, ExamPaper, ExamPaperProject } from "../types/index.js";
import { ANSWER_SHEET_TEMPLATE_VERSION, type AnswerSheetTemplateVersion } from "./answer-sheet-geometry.js";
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
  const sheetColumnKeys = pages.map((page) => Array.from(
    page.querySelectorAll<HTMLElement>(".answer-sheet-preview-column"),
    (column) => Array.from(column.querySelectorAll<HTMLElement>("[data-answer-sheet-flow-item]"),
      (item) => item.dataset.flowKey || ""),
  ));
  const columnKeys = sheetColumnKeys.flat();
  const flowKeys = columnKeys.flat();
  if (flowKeys.length === 0 || flowKeys.some((key) => !key)
    || new Set(flowKeys).size !== flowKeys.length) return null;
  const sheetColumnCounts = sheetColumnKeys.map((keys) => keys.length);
  if (sheetColumnCounts.some((count) => count < 1)) return null;
  // 末页留空的栏仍是实际打印几何，保留 [] 使 sheetColumnCounts 能原样回放。
  return { version: 1, templateVersion: ANSWER_SHEET_TEMPLATE_VERSION, flowKeys, columnKeys, sheetColumnCounts };
}

/** 布局快照缺失模板字段就是 #1853 v2；新页面不能据此改写历史打印几何。 */
export function answerSheetSnapshotTemplateVersion(
  layout: AnswerSheetLayoutSnapshot | null | undefined,
): AnswerSheetTemplateVersion {
  return layout?.templateVersion === 5 ? 5 : layout?.templateVersion === 4 ? 4
    : layout?.templateVersion === 3 ? 3 : 2;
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
  if (value.templateVersion !== undefined && value.templateVersion !== 2
    && value.templateVersion !== 3 && value.templateVersion !== 4
    && value.templateVersion !== 5) return false;
  const flattened = value.columnKeys.flat();
  return value.columnKeys.length > 0 && value.columnKeys.every((column) => Array.isArray(column)
    && column.every((key) => typeof key === "string" && Boolean(key)))
    && flattened.length === value.flowKeys.length
    && flattened.every((key, index) => key === value.flowKeys[index])
    && (!value.sheetColumnCounts || (value.sheetColumnCounts.length > 0
      && value.sheetColumnCounts.every((count) => Number.isInteger(count) && count > 0)
      && value.sheetColumnCounts.reduce((sum, count) => sum + count, 0) === value.columnKeys.length));
}
