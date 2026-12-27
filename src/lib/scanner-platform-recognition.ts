import type { Student } from "@/types";
import type { AnswerSheetScanRegion, AnswerSheetScanStructure } from "@/types/scanner";
import { readNumberGrid, type ScanViewport } from "./scanner-omr";
import { analyzeChoiceCells, analyzeChoiceStrip, type ChoiceStripAnalysis } from "./scanner-choice-omr";
import { matchScannedStudentIdentity, normalizeScannedStudentIdentity } from "./yanti-number";

export interface PlatformIdentityRecognition {
  digits: string;
  value: string;
  confidence: number;
  student?: Student;
}

export function recognizePlatformIdentity(
  image: ScanViewport,
  structure: AnswerSheetScanStructure,
  students: readonly Student[],
  page = 0,
): PlatformIdentityRecognition | null {
  const identity = structure.identity;
  if (!identity.region || identity.region.page !== page) return null;
  const candidate = readNumberGrid(image, identity.region, identity.digits);
  if (!candidate.digits || candidate.confidence < 0.35) return null;
  const normalized = normalizeScannedStudentIdentity(candidate.digits, identity);
  if (!normalized) return null;
  return {
    ...normalized, confidence: candidate.confidence,
    student: matchScannedStudentIdentity(students, normalized),
  };
}

export interface RecognizedChoiceDraft extends ChoiceStripAnalysis {
  questionId: string;
  requiresReview: true;
  regionIds: string[];
}

/**
 * 按本扫描件的快照分析选择题。单个选项不做绝对亮度猜测；
 * 同一题的多选由各选项相对墨迹产生，仍必须教师确认。
 */
export function recognizePlatformChoiceDrafts(
  image: ScanViewport,
  structure: Pick<AnswerSheetScanStructure, "regions">,
  page = 0,
): RecognizedChoiceDraft[] {
  const groups = new Map<string, AnswerSheetScanRegion[]>();
  for (const region of structure.regions.filter((entry) => entry.page === page && entry.type === "choice")) {
    const key = region.questionId || region.id;
    groups.set(key, [...(groups.get(key) || []), region]);
  }
  return [...groups].map(([questionId, regions]) => {
    const first = regions[0];
    const count = Math.min(8, Math.max(2, first.optionCount || 4));
    const cells = regions.filter((region) => region.option);
    const result = cells.length > 0
      ? cells.length === count && cells.every((region) => region.option
        && region.option.charCodeAt(0) - 65 < count && region.optionCount === count)
        ? analyzeChoiceCells(image, cells.map((region) => ({ rect: region, option: region.option! })))
        : { candidate: null, inkRatios: [], reason: "快照未保存完整的每个选项位置，请人工核对" }
      : analyzeChoiceStrip(image, first, count, first.direction || "horizontal");
    return { questionId, regionIds: regions.map((region) => region.id), ...result, requiresReview: true };
  });
}

export interface RecognizedAnswerRegion {
  region: AnswerSheetScanRegion;
  candidate?: string;
  inkRatios?: number[];
  /** 主观题只定位答题区域，不对书写内容自动评分。 */
  requiresReview: true;
}

/** 按快照定位逐题选项和主观题框；无坐标或无法分辨时留给教师复核。 */
export function recognizePlatformAnswerRegions(
  image: ScanViewport,
  structure: AnswerSheetScanStructure,
  page = 0,
): RecognizedAnswerRegion[] {
  return structure.regions.filter((region) => region.page === page).map((region) => {
    if (region.type !== "choice") return { region, requiresReview: true };
    // 单个坐标不能独立推断选择；必须通过上述分组纯函数与同题选项对比。
    if (region.option) return { region, requiresReview: true };
    const result = analyzeChoiceStrip(image, region, region.optionCount || 4, region.direction || "horizontal");
    return { region, candidate: result.candidate || undefined, inkRatios: result.inkRatios, requiresReview: true };
  });
}
