import { describe, expect, it } from "vitest";
import { matchPublishedSheet, matchScannedStudent } from "./scanner-match";
import type { PublishedScannerSheet } from "@/services/scanner";
import type { Student } from "@/types";

const sheet = (id: string, type: PublishedScannerSheet["type"], revision?: string): PublishedScannerSheet => ({
  id, type, title: id, grade: "", schoolYear: "", publishedAt: "", answerSheetRevisionId: revision, subject: "", classes: [],
});
const student = (id: string, studentNo: string, yantiNumber?: string) => ({
  id, studentNo, yantiNumber, name: id, classId: "c", schoolId: "s", grade: "",
}) as Student;

describe("scanner routing", () => {
  const sheets = [sheet("math", "paper", "new"), sheet("science", "paper"), sheet("science", "lecture")];
  it("routes each image independently by exact published QR revision", () => {
    expect(matchPublishedSheet("intes://answer-sheet/v2/exam-paper/math/new", sheets)).toBe(sheets[0]);
    expect(matchPublishedSheet("intes://answer-sheet/v1/exam-paper/science", sheets)).toBe(sheets[1]);
    expect(matchPublishedSheet("intes://answer-sheet/v1/lecture/science", sheets)).toBe(sheets[2]);
    expect(matchPublishedSheet("intes://answer-sheet/v2/exam-paper/math/old", sheets)).toBe(sheets[0]);
  });
  it("does not auto-assign stale, foreign or missing QR", () => {
    for (const qr of [null, "intes://answer-sheet/v1/exam-paper/foreign", "intes://answer-sheet/v2/lecture/math/old", "unrelated"]) {
      expect(matchPublishedSheet(qr, sheets)).toBeUndefined();
    }
  });
});

describe("scanned student identity", () => {
  const students = [student("a", "20260001", "YT0100260001"), student("b", "20260002"), student("c", "20260001")];
  it("matches a unique student number or 研题号", () => {
    expect(matchScannedStudent("20260002", students)?.id).toBe("b");
    expect(matchScannedStudent("yt0100260001", students)?.id).toBe("a");
  });
  it("never guesses between duplicate numbers or missing input", () => {
    expect(matchScannedStudent("20260001", students)).toBeUndefined();
    expect(matchScannedStudent("", students)).toBeUndefined();
    expect(matchScannedStudent(null, students)).toBeUndefined();
  });
});
