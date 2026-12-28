import { describe, expect, it } from "vitest";
import type { GradeQueryData } from "@/types";
import { buildGradeRosterGroups } from "./grade-roster";

const data: GradeQueryData = {
  scope: "teacher",
  scopeLabel: "任教班级",
  subject: "数学",
  roles: ["teacher"],
  teachingClassIds: ["class-1"],
  homeroomClassIds: [],
  fullClassIds: [],
  grades: ["高一"],
  classes: [
    { id: "class-1", name: "1班", grade: "高一", cohortKey: "grad-2029", gradYear: 2029, classTypeId: "type-1", access: "subject" },
    { id: "class-2", name: "2班", grade: "高一", cohortKey: "grad-2029", gradYear: 2029, access: "aggregate" },
    { id: "class-3", name: "毕业班", grade: "高三", cohortKey: "grad-2025", gradYear: 2025, graduated: true, access: "all" },
  ],
  exams: [{
    id: "exam-1", cohortKey: "grad-2029", cohortLabel: "2029届高一", name: "期中", examDate: "2026-11-01",
    subjects: ["数学"], subjectAverages: {}, classSummaries: [], createdAt: "2026-11-01",
    records: [
      { id: "record-1", studentId: "student-1", studentName: "张同学", studentNo: "001", classId: "class-1", className: "1班", scores: {}, assignedScores: {}, rawTotal: null, assignedTotal: null, gradeRank: 1, classRank: 1 },
      { id: "record-2", studentId: "student-2", studentName: "李同学", studentNo: "002", classId: "class-2", className: "2班", scores: {}, assignedScores: {}, rawTotal: null, assignedTotal: null, gradeRank: 2, classRank: 1 },
    ],
  }],
};

describe("grade roster permissions and metadata", () => {
  it("does not promote aggregate-only classes or students into the detail roster", () => {
    const groups = buildGradeRosterGroups(data, [], "");
    expect(groups.map((group) => group.id)).toEqual(["class-1"]);
    expect(groups[0].students.map((student) => student.id)).toEqual(["student-1"]);
    expect(groups[0].cohortLabel).toBe("2029届");
    expect(groups[0].gradeLabel).toBe("高一");
    expect(groups[0].classTypeName).toBe("班型未设置");
  });

  it("searches authorized students by name or number", () => {
    expect(buildGradeRosterGroups(data, [], "001")[0].students[0].id).toBe("student-1");
    expect(buildGradeRosterGroups(data, [], "张同学")[0].students[0].id).toBe("student-1");
    expect(buildGradeRosterGroups(data, [], "002")).toEqual([]);
  });

  it("marks graduated school classes without exposing extra details", () => {
    const groups = buildGradeRosterGroups({ ...data, exams: [] }, [], "");
    expect(groups).toEqual([]);
    expect(buildGradeRosterGroups({ ...data, exams: [] }, [], "张")).toEqual([]);
  });
});
