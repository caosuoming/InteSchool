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
  for (const [pageIndex, page] of pages.entries()) {
    const pageRect = page.getBoundingClientRect();
    if (!(pageRect.width > 0) || !(pageRect.height > 0)) { validCoordinates = false; continue; }
    for (const element of page.querySelectorAll<HTMLElement>("[data-answer-sheet-region], [data-testid='inline-fill-question'] .answer-sheet-inline-blank")) {
      const type = element.dataset.answerSheetRegion || "fill";
      if (!(["choice", "fill", "essay"] as const).includes(type as "choice" | "fill" | "essay")) continue;
      const bounds = rect(element, pageRect);
      if (Object.values(bounds).some((value) => !Number.isFinite(value))
        || bounds.x < 0 || bounds.y < 0 || bounds.width <= 0 || bounds.height <= 0
        || bounds.x + bounds.width > 1.000001 || bounds.y + bounds.height > 1.000001) { validCoordinates = false; continue; }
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
  const identityBounds = rect(identityElement, identityPage.getBoundingClientRect());
  if ([identityBounds.x, identityBounds.y].some((value) => value < 0)
    || identityBounds.width <= 0 || identityBounds.height <= 0
    || identityBounds.x + identityBounds.width > 1.000001 || identityBounds.y + identityBounds.height > 1.000001) return null;
  return {
    documentId, documentType, revisionId: revisionId || null,
    identity: {
      mode: numberLayout.mode,
      digits: numberLayout.digits,
      prefix: numberLayout.prefix,
      region: {
        id: "student-number", type: "studentNumber", page: Number(identityPage.dataset.paperPage || 1) - 1,
        ...identityBounds,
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
