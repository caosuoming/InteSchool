import type {
  AnswerSheetRegionDirection,
  AnswerSheetScanRegion,
  AnswerSheetScanStructure,
} from "@/types/scanner";
import { DEFAULT_ANSWER_SHEET_SETTINGS, type AnswerSheetSettings } from "./answer-sheet";
import { yantiNumberLayout } from "./yanti-number";

function rect(element: Element, page: DOMRect) {
  const box = element.getBoundingClientRect();
  return {
    x: (box.left - page.left) / page.width,
    y: (box.top - page.top) / page.height,
    width: box.width / page.width,
    height: box.height / page.height,
  };
}

/** 从打印预览（而非编辑分栏页）固化身份格、选项和主观题答题框的准确位置。 */
export function captureAnswerSheetRecognition(
  pages: readonly HTMLElement[],
  settings: AnswerSheetSettings,
  documentId: string,
  documentType: "paper" | "lecture",
  revisionId?: string,
): AnswerSheetScanStructure | null {
  const identityElement = pages.flatMap((page) => Array.from(
    page.querySelectorAll<HTMLElement>("[data-answer-sheet-student-grid]"),
  ))[0];
  if (!identityElement) return null;
  const numberLayout = yantiNumberLayout(
    settings.studentNumberMode,
    settings.yantiSchoolCode,
    settings.studentNumberDigits ?? DEFAULT_ANSWER_SHEET_SETTINGS.studentNumberDigits,
  );
  const identityPage = identityElement.closest<HTMLElement>('[data-paper-page]');
  if (!identityPage) return null;
  const regions: AnswerSheetScanRegion[] = [];
  let validCoordinates = true;
  let nameRegion: AnswerSheetScanRegion | undefined;
  const measure = (element: Element, page: HTMLElement, pageIndex: number) => {
    const pageRect = page.getBoundingClientRect();
    const bounds = rect(element, pageRect);
    if ([bounds.x, bounds.y, bounds.width, bounds.height].some((value) => !Number.isFinite(value))
      || bounds.x < 0 || bounds.y < 0 || bounds.width <= 0 || bounds.height <= 0
      || bounds.x + bounds.width > 1.000001 || bounds.y + bounds.height > 1.000001) {
      validCoordinates = false;
      return undefined;
    }
    return { page: pageIndex, ...bounds };
  };
  for (const [pageIndex, page] of pages.entries()) {
    const pageRect = page.getBoundingClientRect();
    if (!(pageRect.width > 0) || !(pageRect.height > 0)) { validCoordinates = false; continue; }
    const nameElement = page.querySelector<HTMLElement>("[data-answer-sheet-name-region]");
    if (nameElement) {
      if (nameRegion) { validCoordinates = false; continue; }
      const bounds = measure(nameElement, page, pageIndex);
      if (bounds) nameRegion = { id: "student-name", type: "name", ...bounds };
    }
    // 新快照逐选项保存题干内位置；旧快照的整条填涂区域仍由原函数兼容。
    for (const element of page.querySelectorAll<HTMLElement>("[data-answer-sheet-choice-option]")) {
      const bounds = measure(element, page, pageIndex);
      const index = Number(element.dataset.optionIndex);
      const optionCount = Number(element.dataset.optionCount);
      const questionId = element.closest<HTMLElement>("[data-question-id]")?.dataset.questionId;
      if (!bounds || !questionId || !Number.isInteger(index) || index < 0 || index >= 8
        || !Number.isInteger(optionCount) || index >= optionCount || optionCount < 2 || optionCount > 8) {
        validCoordinates = false;
        continue;
      }
      regions.push({
        id: `choice-option-${pageIndex}-${regions.length}`, type: "choice", questionId,
        option: String.fromCharCode(65 + index) as AnswerSheetScanRegion["option"], optionCount, ...bounds,
      });
    }
    for (const element of page.querySelectorAll<HTMLElement>("[data-answer-sheet-region], [data-testid='inline-fill-question'] .answer-sheet-inline-blank")) {
      const type = element.dataset.answerSheetRegion || "fill";
      if (!(["choice", "fill", "essay"] as const).includes(type as "choice" | "fill" | "essay")) continue;
      const bounds = measure(element, page, pageIndex);
      if (!bounds) continue;
      const questionId = element.closest<HTMLElement>("[data-question-id]")?.dataset.questionId;
      const region: AnswerSheetScanRegion = {
        id: `${type}-${pageIndex}-${regions.length}`,
        type: type as AnswerSheetScanRegion["type"],
        page: pageIndex,
        ...bounds,
      };
      const optionCount = Number(element.dataset.optionCount);
      if (questionId) region.questionId = questionId;
      if (type === "choice") {
        region.optionCount = Math.min(8, Math.max(2, Number.isInteger(optionCount) ? optionCount : 4));
        region.direction = (element.dataset.direction === "vertical" ? "vertical" : "horizontal") satisfies AnswerSheetRegionDirection;
      }
      regions.push(region);
    }
  }
  if (!validCoordinates) return null;
  const identityBounds = measure(identityElement, identityPage, Number(identityPage.dataset.paperPage || 1) - 1);
  if (!identityBounds) return null;
  return {
    documentId, documentType, revisionId: revisionId || null,
    ...(nameRegion ? { nameRegion } : {}),
    identity: {
      mode: numberLayout.mode,
      digits: numberLayout.digits,
      prefix: numberLayout.prefix,
      region: {
        id: "student-number", type: "studentNumber", ...identityBounds,
      },
    },
    regions,
  };
}

/** 只有实际测量过打印页面的结构才能自动识别；首次扫描或旧快照交给人工复核。 */
export function hasMeasuredAnswerSheetRegions(
  structure: Pick<AnswerSheetScanStructure, "regions"> | null | undefined,
): boolean {
  return Boolean(structure?.regions.every((region) =>
    ["x", "y", "width", "height"].every((key) => Number.isFinite(region[key as "x"]))));
}
