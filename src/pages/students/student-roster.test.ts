import { describe, expect, it } from "vitest";
import type { AnyClass, ClassTypeCategory, Student } from "@/types";
import {
  buildStudentRosterGroups,
  filterStudentsByKeyword,
  orderClassesForRoster,
  schoolClassMetadata,
} from "./student-roster";

const classTypes = [{ id: "type-1", name: "实验班", color: "#123456", sortOrder: 1, enabled: true }] as ClassTypeCategory[];
const classes: AnyClass[] = [
  {
    id: "personal-1", type: "personal", teacherId: "teacher-1", name: "个别辅导",
    description: "", studentIds: ["student-2"], createdAt: "2026-01-01",
  },
  {
    id: "school-2", type: "school", schoolId: "school-1", name: "2班", grade: "高二",
    gradYear: 2027, gradeYear: 2024, classTypeId: "type-1", studentCount: 1,
    createdBy: "teacher-1", createdAt: "2026-01-01",
  },
  {
    id: "school-1", type: "school", schoolId: "school-1", name: "1班", grade: "高一",
    gradYear: 2029, gradeYear: 2026, studentCount: 1, createdBy: "teacher-1", createdAt: "2026-01-01",
  },
  {
    id: "graduated-1", type: "school", schoolId: "school-1", name: "毕业班", grade: "高三",
    gradYear: 2025, status: "graduated", studentCount: 1, createdBy: "teacher-1", createdAt: "2026-01-01",
  },
];
const students: Student[] = [
  { id: "student-1", name: "张一", studentNo: "001", classId: "school-1", schoolId: "school-1", grade: "高一", status: "active" },
  { id: "student-2", name: "李二", studentNo: "002", classId: "school-2", schoolId: "school-1", grade: "高二", status: "active" },
];

describe("shared student roster", () => {
  it("puts school classes before personal classes and graduated school classes last", () => {
    expect(orderClassesForRoster(classes).map((item) => item.id)).toEqual([
      "school-2", "school-1", "graduated-1", "personal-1",
    ]);
  });

  it("shows cohort, grade, type and graduated state but leaves personal classes unchanged", () => {
    expect(schoolClassMetadata(classes[1], classTypes)).toEqual({
      classType: "school", cohortLabel: "2027届", gradeLabel: "高二", classTypeName: "实验班",
    });
    expect(schoolClassMetadata(classes[3], classTypes)).toMatchObject({
      cohortLabel: "2025届", gradeLabel: "高三 · 已毕业",
    });
    expect(schoolClassMetadata(classes[0], classTypes)).toEqual({ classType: "personal" });
  });

  it("searches name and student number and expands no unrelated class membership", () => {
    expect(filterStudentsByKeyword(students, "002").map((item) => item.id)).toEqual(["student-2"]);
    expect(filterStudentsByKeyword(students, "李").map((item) => item.id)).toEqual(["student-2"]);
    expect(filterStudentsByKeyword(students, "没有")).toEqual([]);
  });

  it("builds the same grouped data for every page, including empty classes", () => {
    const groups = buildStudentRosterGroups(students, classes, new Set(), new Set(), {}, classTypes);
    expect(groups.map((group) => group.id)).toEqual(["school-2", "school-1", "graduated-1", "personal-1"]);
    expect(groups[1]).toMatchObject({ cohortLabel: "2029届", gradeLabel: "高一", classTypeName: "班型未设置" });
    expect(groups[2].students).toEqual([]);
    expect(groups[3].cohortLabel).toBeUndefined();
  });
});
