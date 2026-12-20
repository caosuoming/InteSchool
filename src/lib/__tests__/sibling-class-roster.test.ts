import { beforeEach, describe, expect, it, vi } from "vitest";
import { classService } from "@/services/class";
import {
  EMPTY_SIBLING_ROSTER,
  loadSiblingClassRoster,
  siblingStudentIdsFromRoster,
} from "@/lib/sibling-class-roster";

vi.mock("@/services/class", () => ({
  classService: {
    listSchoolClasses: vi.fn(),
    listResourceStudentChoices: vi.fn(),
  },
}));

describe("sibling class roster", () => {
  beforeEach(() => {
    vi.mocked(classService.listSchoolClasses).mockReset();
    vi.mocked(classService.listResourceStudentChoices).mockReset();
  });

  it("returns an empty roster without a school and does not call the server", async () => {
    expect(await loadSiblingClassRoster(null)).toBe(EMPTY_SIBLING_ROSTER);
    expect(classService.listSchoolClasses).not.toHaveBeenCalled();
    expect(classService.listResourceStudentChoices).not.toHaveBeenCalled();
  });

  it("loads school classes and minimal student identities", async () => {
    vi.mocked(classService.listSchoolClasses).mockResolvedValue([
      {
        id: "class-1", type: "school", schoolId: "school-1", name: "高一（1）班", grade: "高一",
        gradeId: "grade-1", gradeYear: 2026, gradYear: 2029, studentCount: 3,
        createdBy: "teacher-1", createdAt: "2026-09-01T00:00:00.000Z",
      },
    ]);
    vi.mocked(classService.listResourceStudentChoices).mockResolvedValue([
      { id: "s-1", name: "甲", classId: "class-1", schoolId: "school-1", grade: "高一", studentNo: "1" },
    ]);

    const roster = await loadSiblingClassRoster("school-1");

    expect(roster.classes).toEqual([{
      id: "class-1", type: "school", schoolId: "school-1", grade: "高一",
      gradeId: "grade-1", gradeYear: 2026, gradYear: 2029, status: undefined,
    }]);
    expect(roster.students).toEqual([{ id: "s-1", classId: "class-1" }]);
  });

  it("resolves sibling students from known students and roster members", () => {
    const roster = {
      classes: [
        { id: "class-1", type: "school" as const, schoolId: "school-1", gradeId: "grade-1" },
        { id: "class-2", type: "school" as const, schoolId: "school-1", gradeId: "grade-1" },
        { id: "class-3", type: "school" as const, schoolId: "school-1", gradeId: "grade-2" },
      ],
      students: [
        { id: "s-1", classId: "class-1" },
        { id: "s-2", classId: "class-2" },
        { id: "s-3", classId: "class-3" },
      ],
    };
    // 名单里没有所选学生时，用已知班级信息补齐锚点。
    expect(siblingStudentIdsFromRoster(["s-known"], [{ id: "s-known", classId: "class-1" }], roster))
      .toEqual(["s-2"]);
    expect(siblingStudentIdsFromRoster([], [{ id: "s-known", classId: "class-1" }], roster)).toEqual([]);
    expect(siblingStudentIdsFromRoster(["s-unknown"], [], roster)).toEqual([]);
  });
});
