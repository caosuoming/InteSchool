import type { Student } from "@/types";
import type { AnswerSheetScanRegion, AnswerSheetScanStructure } from "@/types/scanner";
import { readNumberGrid, type ScanViewport } from "./scanner-omr";
import { analyzeChoiceStrip } from "./scanner-choice-omr";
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
    const result = analyzeChoiceStrip(image, region, region.optionCount || 4, region.direction || "horizontal");
    return { region, candidate: result.candidate || undefined, inkRatios: result.inkRatios, requiresReview: true };
  });
}
