import { describe, expect, it } from "vitest";
import {
  buildAnswerSheetQrPayload,
  DEFAULT_ANSWER_SHEET_SETTINGS,
  DEFAULT_STUDENT_NUMBER_DIGITS,
  defaultSchoolNumberSettings,
  normalizeStudentNumberDigits,
} from "./answer-sheet";

describe("answer-sheet helpers", () => {
  it("defaults only implicit fresh cards to the school yanti number, idempotently", () => {
    const initial = { ...DEFAULT_ANSWER_SHEET_SETTINGS };
    const next = defaultSchoolNumberSettings(initial, "01");
    expect(next).not.toBe(initial);
    expect(next).toMatchObject({ studentNumberMode: "yantiSchool", yantiSchoolCode: "01" });
    expect(defaultSchoolNumberSettings(next, "01")).toBe(next);
    expect(defaultSchoolNumberSettings(initial, undefined)).toBe(initial);
    expect(defaultSchoolNumberSettings({ ...initial, studentNumberMode: "studentNo" as const }, "01").studentNumberMode)
      .toBe("studentNo");
    expect(defaultSchoolNumberSettings({ ...initial, studentNumberMode: "yantiJoint" as const }, "01").studentNumberMode)
      .toBe("yantiJoint");
    expect(defaultSchoolNumberSettings({ ...initial, yantiSchoolCode: "02" }, "01").yantiSchoolCode).toBe("02");
  });

  it("builds a stable resource-specific QR payload", () => {
    expect(buildAnswerSheetQrPayload("exam-paper", "paper-123"))
      .toBe("intes://answer-sheet/v1/exam-paper/paper-123");
    expect(buildAnswerSheetQrPayload("lecture", "lecture/123"))
      .toBe("intes://answer-sheet/v1/lecture/lecture%2F123");
    expect(buildAnswerSheetQrPayload("exam-paper", "paper-123", "version/2"))
      .toBe("intes://answer-sheet/v2/exam-paper/paper-123/version%2F2");
  });

  it("defaults to an 8-digit student number and normalizes the configurable digit count", () => {
    expect(DEFAULT_STUDENT_NUMBER_DIGITS).toBe(8);
    expect(normalizeStudentNumberDigits(0)).toBe(1);
    expect(normalizeStudentNumberDigits(7.4)).toBe(7);
    expect(normalizeStudentNumberDigits(99)).toBe(12);
    expect(normalizeStudentNumberDigits(Number.NaN)).toBe(DEFAULT_STUDENT_NUMBER_DIGITS);
  });
});
