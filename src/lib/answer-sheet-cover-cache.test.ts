import { afterEach, describe, expect, it, vi } from "vitest";
import { cacheAnswerSheetCover, clearAnswerSheetCoverCache, readAnswerSheetCover } from "./answer-sheet-cover-cache";

const source = { type: "lecture" as const, id: "lecture-1", revisionId: "rev-1" };
const sheet = { title: "封面", questions: [] } as never;
describe("answer sheet cover cache", () => {
  afterEach(() => clearAnswerSheetCoverCache());
  it("deduplicates concurrent loads and caches the completed sheet by revision", async () => {
    const load = vi.fn().mockResolvedValue(sheet);
    expect(await Promise.all([cacheAnswerSheetCover(source, load), cacheAnswerSheetCover(source, load)])).toEqual([sheet, sheet]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(readAnswerSheetCover(source)).toBe(sheet);
    expect(await cacheAnswerSheetCover(source, load)).toBe(sheet);
    expect(load).toHaveBeenCalledTimes(1);
    expect(readAnswerSheetCover({ ...source, revisionId: "rev-2" })).toBeUndefined();
  });

  it("does not cache failures and clears a restored default cover", async () => {
    await expect(cacheAnswerSheetCover(source, () => Promise.reject(new Error("timeout")))).rejects.toThrow("timeout");
    expect(readAnswerSheetCover(source)).toBeUndefined();
    await expect(cacheAnswerSheetCover(source, () => Promise.resolve(sheet))).resolves.toBe(sheet);
    clearAnswerSheetCoverCache(source);
    expect(readAnswerSheetCover(source)).toBeUndefined();
  });
});
