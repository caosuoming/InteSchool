import { describe, expect, it } from "vitest";
import { matchPublishedSheet } from "@/lib/scanner-routing";
import type { PublishedScannerSheet } from "@/services/scanner";

const sheet = (id: string, type: PublishedScannerSheet["type"], revision?: string): PublishedScannerSheet => ({
  id, type, title: id, grade: "", schoolYear: "", publishedAt: "", answerSheetRevisionId: revision, subject: "", classes: [],
});

describe("automatic scanner routing", () => {
  const sheets = [sheet("math", "paper", "new"), sheet("science", "paper"), sheet("science", "lecture")];
  it("routes each image independently by exact published QR", () => {
    expect(matchPublishedSheet("intes://answer-sheet/v2/exam-paper/math/new", sheets)).toBe(sheets[0]);
    expect(matchPublishedSheet("intes://answer-sheet/v1/exam-paper/science", sheets)).toBe(sheets[1]);
    expect(matchPublishedSheet("intes://answer-sheet/v1/lecture/science", sheets)).toBe(sheets[2]);
  });
  it("does not auto-assign stale, foreign or missing QR", () => {
    for (const qr of [null, "intes://answer-sheet/v1/exam-paper/math", "intes://answer-sheet/v2/exam-paper/math/old", "intes://answer-sheet/v1/exam-paper/foreign", "unrelated"]) {
      expect(matchPublishedSheet(qr, sheets)).toBeUndefined();
    }
  });
});
