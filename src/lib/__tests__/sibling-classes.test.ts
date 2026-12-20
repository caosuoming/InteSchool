import { describe, expect, it } from "vitest";
import {
  classGradeKey,
  siblingClassIds,
  siblingClassStudentIds,
  siblingClassStudentIdsForClasses,
  type SiblingClassInfo,
} from "@/lib/sibling-classes";

function schoolClass(
  id: string,
  overrides: Partial<SiblingClassInfo> = {},
): SiblingClassInfo {
  return {
    id,
    type: "school",
    schoolId: "school-1",
    grade: "高一",
    gradeId: "grade-2026-gaoyi",
    gradeYear: 2026,
    status: "active",
    ...overrides,
  };
}

const classes: SiblingClassInfo[] = [
  schoolClass("class-1"),
  schoolClass("class-2"),
  schoolClass("class-3"),
  // 同校其它年级
  schoolClass("class-grade2", { grade: "高二", gradeId: "grade-2025-gaoer", gradeYear: 2025 }),
  // 其它学校同年级
  schoolClass("class-other-school", { schoolId: "school-2" }),
  // 已毕业 / 已删除
  schoolClass("class-graduated", { status: "graduated" }),
  schoolClass("class-deleted", { status: "deleted" }),
  // 个人教学班不属于兄弟班级
  { id: "personal-1", type: "personal" },
];

describe("sibling classes", () => {
  it("builds a grade key from grade entity, grade year, then grade name", () => {
    expect(classGradeKey(schoolClass("c1"))).toBe("grade:grade-2026-gaoyi");
    expect(classGradeKey(schoolClass("c1", { gradeId: undefined }))).toBe("year:2026");
    expect(classGradeKey(schoolClass("c1", { gradeId: undefined, gradeYear: undefined }))).toBe("name:高一");
  });

  it("treats other active classes of the same school and grade as sibling classes", () => {
    expect([...siblingClassIds(classes, ["class-1"])].sort()).toEqual(["class-2", "class-3"]);
  });

  it("unions sibling classes for multiple anchors and never includes the anchors", () => {
    const siblings = siblingClassIds(classes, ["class-1", "class-grade2"]);
    expect([...siblings].sort()).toEqual(["class-2", "class-3"]);
  });

  it("excludes other schools, other grades, personal classes, graduated and deleted classes", () => {
    const siblings = siblingClassIds(classes, ["class-1"]);
    for (const excluded of [
      "class-1",
      "class-grade2",
      "class-other-school",
      "class-graduated",
      "class-deleted",
      "personal-1",
    ]) {
      expect(siblings.has(excluded)).toBe(false);
    }
  });

  it("returns no sibling classes when the anchor is unknown or never a school class", () => {
    expect(siblingClassIds(classes, []).size).toBe(0);
    expect(siblingClassIds(classes, ["unknown-class"]).size).toBe(0);
    expect(siblingClassIds(classes, ["personal-1"]).size).toBe(0);
  });

  it("matches classes without a grade entity by grade year or grade name", () => {
    const legacy: SiblingClassInfo[] = [
      schoolClass("legacy-1", { gradeId: undefined, gradeYear: 2026 }),
      schoolClass("legacy-2", { gradeId: undefined, gradeYear: 2026 }),
      schoolClass("legacy-3", { gradeId: undefined, gradeYear: 2025 }),
    ];
    expect([...siblingClassIds(legacy, ["legacy-1"])]).toEqual(["legacy-2"]);

    const named: SiblingClassInfo[] = [
      schoolClass("named-1", { gradeId: undefined, gradeYear: undefined }),
      schoolClass("named-2", { gradeId: undefined, gradeYear: undefined }),
      schoolClass("named-3", { gradeId: undefined, gradeYear: undefined, grade: "高二" }),
    ];
    expect([...siblingClassIds(named, ["named-1"])]).toEqual(["named-2"]);
  });

  it("collects sibling class students only", () => {
    const students = [
      { id: "s-1", classId: "class-1" },
      { id: "s-2", classId: "class-1" },
      { id: "s-3", classId: "class-2" },
      { id: "s-4", classId: "class-3" },
      { id: "s-5", classId: "class-grade2" },
      { id: "s-6", classId: "class-other-school" },
      { id: "s-7", classId: "personal-1" },
      { id: "s-8", classId: "" },
    ];
    expect(siblingClassStudentIdsForClasses(students, classes, ["class-1"])).toEqual(["s-3", "s-4"]);
  });

  it("derives anchors from the selected students and drops the selected students themselves", () => {
    const students = [
      { id: "s-1", classId: "class-1" },
      { id: "s-3", classId: "class-2" },
      { id: "s-4", classId: "class-3" },
    ];
    expect(siblingClassStudentIds([students[0]], students, classes)).toEqual(["s-3", "s-4"]);
    // 同时选了两个班的学生时，两班互为兄弟班级，但所选学生本人不重复计入。
    expect(siblingClassStudentIds([students[0], students[1]], students, classes)).toEqual(["s-4"]);
    expect(siblingClassStudentIds([], students, classes)).toEqual([]);
    expect(siblingClassStudentIds([{ id: "s-7", classId: "personal-1" }], students, classes)).toEqual([]);
  });
});
