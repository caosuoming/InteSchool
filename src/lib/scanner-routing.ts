import { buildAnswerSheetQrPayload } from "./answer-sheet-qr";
import type { PublishedScannerSheet } from "@/services/scanner";

export function matchPublishedSheet(qr: string | null, sheets: PublishedScannerSheet[]) {
  if (!qr) return undefined;
  return sheets.find((sheet) => qr === buildAnswerSheetQrPayload(
    sheet.type === "paper" ? "exam-paper" : "lecture", sheet.id, sheet.answerSheetRevisionId,
  ));
}
