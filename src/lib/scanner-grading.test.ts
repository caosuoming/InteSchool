import { describe, expect, it } from "vitest";
import { scoreScanMark } from "./scanner-grading";

describe("scanner grading suggestions (never automatic final grades)", () => {
  it("compares exact choice options without accepting ambiguous OCR strings", () => {
    expect(scoreScanMark("choice", "CA", "", 4, "AC").suggestedScore).toBe(4);
    expect(scoreScanMark("choice", "D", "", 4, "AC").suggestedScore).toBe(0);
    expect(scoreScanMark("choice", "A?", "", 4, "A").suggestedScore).toBeNull();
    expect(scoreScanMark("choice", "AA", "", 4, "A").suggestedScore).toBeNull();
    expect(scoreScanMark("choice", "A", "", 4, "答案：A").suggestedScore).toBeNull();
  });
  it("treats explicit red crosses and backslashes as fill errors, never assumes correctness", () => {
    for (const mark of ["×", "✕", "X", "\\"]) {
      expect(scoreScanMark("fill", mark, "", 5).suggestedScore).toBe(0);
    }
    for (const mark of ["√", "✓", "✔"]) {
      expect(scoreScanMark("fill", mark, "", 5).suggestedScore).toBe(5);
    }
    expect(scoreScanMark("fill", "", "", 5).suggestedScore).toBeNull();
    expect(scoreScanMark("fill", "+1", "", 5).suggestedScore).toBeNull();
  });
  it("enforces right-bottom score box precedence and keeps invalid boxes unresolved", () => {
    expect(scoreScanMark("essay", "-2", "8", 10).suggestedScore).toBe(8);
    expect(scoreScanMark("essay", "-2", "３", 10).suggestedScore).toBe(3);
    expect(scoreScanMark("essay", "+2", "12", 10).suggestedScore).toBeNull();
    expect(scoreScanMark("essay", "-2", "?", 10).suggestedScore).toBeNull();
  });
  it("computes red +5 from zero and -5 from the printed full score of 15", () => {
    expect(scoreScanMark("essay", "+5", "", 15)).toEqual({
      suggestedScore: 5, reason: "按人工转录的红笔批注，在0分基础上加5分（待复核）",
    });
    expect(scoreScanMark("essay", "-5", "", 15)).toEqual({
      suggestedScore: 10, reason: "按人工转录的红笔批注，在满分15分基础上扣5分（待复核）",
    });
    expect(scoreScanMark("essay", "+16", "", 15).suggestedScore).toBeNull();
    expect(scoreScanMark("essay", "-16", "", 15).suggestedScore).toBeNull();
    expect(scoreScanMark("essay", "+5", "12", 15).suggestedScore).toBe(12);
  });

  it("handles deltas conservatively, without extrapolating malformed or out-of-range marks", () => {
    expect(scoreScanMark("essay", "+2", "", 10).suggestedScore).toBe(2);
    expect(scoreScanMark("essay", "-2", "", 10).suggestedScore).toBe(8);
    expect(scoreScanMark("essay", "－1.5分", "", 10).suggestedScore).toBe(8.5);
    expect(scoreScanMark("essay", "+11", "", 10).suggestedScore).toBeNull();
    expect(scoreScanMark("essay", "2", "", 10).suggestedScore).toBeNull();
    expect(scoreScanMark("essay", "--1", "", 10).suggestedScore).toBeNull();
  });
});
