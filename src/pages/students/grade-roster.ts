import type { AnyClass, ClassTypeCategory, GradeQueryClass, GradeQueryData, GradeQueryRecord, Student } from "@/types";
import { buildStudentRosterGroups, orderClassesForRoster, type StudentRosterGroup } from "./student-roster";
import { findClassTypeByReference } from "@/lib/class-type";


export function gradeRosterStudents(data: GradeQueryData): Student[] {
  const records = new Map<string, GradeQueryRecord>();
  for (const exam of data.exams) {
    for (const record of exam.records) {
      // 只从成绩接口已裁剪的明细生成学生，不能把 aggregate 班级提升为明细权限。
      if (data.classes.find((item) => item.id === record.classId)?.access !== "aggregate") {
        records.set(record.studentId, record);
      }
    }
  }
  return [...records.values()].map((record) => ({
    id: record.studentId,
    name: record.studentName,
    studentNo: record.studentNo,
    classId: record.classId,
    schoolId: "",
    grade: record.className,
    status: "active",
  }));
}

function gradeClassMetadata(classInfo: GradeQueryClass, classTypes: ClassTypeCategory[]): Pick<StudentRosterGroup, "cohortLabel" | "gradeLabel" | "classTypeName"> {
  const matchedYear = /^grad-(\d{4})$/.exec(classInfo.cohortKey)?.[1];
  return {
    cohortLabel: classInfo.gradYear ? `${classInfo.gradYear}届` : matchedYear ? `${matchedYear}届` : "届别未设置",
    gradeLabel: classInfo.graduated ? `${classInfo.grade} · 已毕业` : classInfo.grade || "年级未设置",
    classTypeName: findClassTypeByReference(classTypes, classInfo.classTypeId)?.name || "班型未设置",
  };
}

export interface GradeRosterSection {
  id: string;
  label: string;
  groups: StudentRosterGroup[];
}

function gradeSectionKey(group: StudentRosterGroup): string {
  return `${group.cohortLabel || "届别未设置"}:${group.gradeLabel || "年级未设置"}`;
}

/** 只影响成绩查询的展示分组，不改变原有授权班级、已毕业标记与个人班级顺序。 */
export function buildGradeRosterSections(groups: StudentRosterGroup[]): GradeRosterSection[] {
  const sections = new Map<string, GradeRosterSection>();
  for (const group of groups) {
    if (group.classType !== "school") continue;
    const label = group.gradeLabel || "年级未设置";
    const id = `grade:${gradeSectionKey(group)}`;
    const section = sections.get(id) || { id, label, groups: [] };
    section.groups.push(group);
    sections.set(id, section);
  }
  return [...sections.values()];
}

export function buildGradeRosterGroups(
  data: GradeQueryData,
  classTypes: ClassTypeCategory[],
  keyword: string,
  personalClasses: AnyClass[] = [],
  personalStudents: Student[] = [],
): StudentRosterGroup[] {
  const normalized = keyword.trim().toLocaleLowerCase("zh-CN");
  const matches = (student: Student) => !normalized
    || student.name.toLocaleLowerCase("zh-CN").includes(normalized)
    || student.studentNo.toLocaleLowerCase("zh-CN").includes(normalized);
  const students = gradeRosterStudents(data).filter(matches);
  const groups = data.classes
    .filter((classInfo) => classInfo.access !== "aggregate")
    .flatMap((classInfo) => {
      const members = students.filter((student) => student.classId === classInfo.id);
      return members.length === 0 ? [] : [{
        id: classInfo.id,
        name: classInfo.name,
        students: members,
        classType: "school" as const,
        ...gradeClassMetadata(classInfo, classTypes),
      }];
    });
  const ownClasses = orderClassesForRoster(personalClasses.filter((item) => item.type === "personal"));
  const personalGroups = buildStudentRosterGroups(
    personalStudents.filter(matches),
    ownClasses,
    new Set(),
    new Set(),
    {},
  );
  return [...groups, ...personalGroups.filter((group) => group.classType === "personal")];
}
