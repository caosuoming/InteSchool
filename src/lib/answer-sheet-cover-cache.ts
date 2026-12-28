import type { ComponentProps } from "react";
import type { AnswerSheetComposer } from "@/components/answer-sheet/AnswerSheetComposer";

export interface AnswerSheetCoverSource {
  type: "examPaper" | "lecture";
  id: string;
  revisionId?: string;
}
export type AnswerSheetCoverData = ComponentProps<typeof AnswerSheetComposer>;
export const ANSWER_SHEET_COVER_TIMEOUT_MS = 15_000;
const requests = new Map<string, Promise<AnswerSheetCoverData>>();
const results = new Map<string, AnswerSheetCoverData>();

export function answerSheetCoverKey(source: AnswerSheetCoverSource): string {
  return `${source.type}:${source.id}:${source.revisionId || ""}`;
}
export function readAnswerSheetCover(source: AnswerSheetCoverSource): AnswerSheetCoverData | undefined {
  return results.get(answerSheetCoverKey(source));
}
export function cacheAnswerSheetCover(source: AnswerSheetCoverSource, load: () => Promise<AnswerSheetCoverData>): Promise<AnswerSheetCoverData> {
  const key = answerSheetCoverKey(source);
  const cached = results.get(key);
  if (cached) return Promise.resolve(cached);
  const existing = requests.get(key);
  if (existing) return existing;
  const request = load().then((value) => {
    results.set(key, value); requests.delete(key); return value;
  }).catch((error: unknown) => { requests.delete(key); throw error; });
  requests.set(key, request);
  return request;
}
export function clearAnswerSheetCoverCache(source?: AnswerSheetCoverSource): void {
  if (source) {
    const key = answerSheetCoverKey(source);
    requests.delete(key); results.delete(key);
    return;
  }
  requests.clear(); results.clear();
}
