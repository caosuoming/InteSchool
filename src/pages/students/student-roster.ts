import type { AnyClass, ClassTypeCategory, Student } from "@/types";
import { findClassTypeByReference } from "@/lib/class-type";

export interface StudentRosterGroup {
  id: string;
  name: string;
  students: Student[];
  classType?: "school" | "personal" | "other";
  cohortLabel?: string;
  gradeLabel?: string;
  classTypeName?: string;
}

export function filterStudentsByKeyword(students: Student[], keyword: string): Student[] {
  const normalized = keyword.trim().toLocaleLowerCase("zh-CN");
  if (!normalized) return students;
  return students.filter((student) =>
    student.name.toLocaleLowerCase("zh-CN").includes(normalized)
    || (student.studentNo || "").toLocaleLowerCase("zh-CN").includes(normalized));
}

export function orderClassesForRoster(classes: AnyClass[]): AnyClass[] {
  return [...classes].sort((left, right) => {
    if (left.type !== right.type) return left.type === "school" ? -1 : 1;
    if (left.type === "school" && right.type === "school") {
      const leftGraduated = left.status === "graduated";
      const rightGraduated = right.status === "graduated";
      if (leftGraduated !== rightGraduated) return leftGraduated ? 1 : -1;
      const cohortDifference = (left.gradYear ?? Number.MAX_SAFE_INTEGER)
        - (right.gradYear ?? Number.MAX_SAFE_INTEGER);
      if (cohortDifference !== 0) return cohortDifference;
      const gradeDifference = left.grade.localeCompare(right.grade, "zh-CN");
      if (gradeDifference !== 0) return gradeDifference;
    }
    return left.name.localeCompare(right.name, "zh-CN");
  });
}

export function toggleExpandedGroup(current: ReadonlySet<string>, groupId: string): Set<string> {
  const next = new Set(current);
  if (next.has(groupId)) next.delete(groupId);
  else next.add(groupId);
  return next;
}

export function schoolClassMetadata(
  classInfo: AnyClass,
  classTypes: ClassTypeCategory[],
): Pick<StudentRosterGroup, "classType" | "cohortLabel" | "gradeLabel" | "classTypeName"> {
  if (classInfo.type !== "school") return { classType: "personal" };
  const graduated = classInfo.status === "graduated" || Boolean(classInfo.graduatedAt);
  return {
    classType: "school",
    cohortLabel: classInfo.gradYear ? `${classInfo.gradYear}届` : "届别未设置",
    gradeLabel: graduated ? `${classInfo.grade} · 已毕业` : classInfo.grade || "年级未设置",
    classTypeName: findClassTypeByReference(classTypes, classInfo.classTypeId)?.name || "班型未设置",
  };
}

export function buildStudentRosterGroups(
  students: Student[],
  classes: AnyClass[],
  followedStudentIds: ReadonlySet<string>,
  ignoredStudentIds: ReadonlySet<string>,
  lastInteractionMap: Readonly<Record<string, string>>,
  classTypes: ClassTypeCategory[] = [],
): StudentRosterGroup[] {
  const sortStudents = (items: Student[]) => [...items].sort((a, b) => {
    const aFollowed = followedStudentIds.has(a.id);
    const bFollowed = followedStudentIds.has(b.id);
    if (aFollowed !== bFollowed) return aFollowed ? -1 : 1;
    const aIgnored = ignoredStudentIds.has(a.id);
    const bIgnored = ignoredStudentIds.has(b.id);
    if (aIgnored !== bIgnored) return aIgnored ? 1 : -1;
    const aTime = lastInteractionMap[a.id] ? new Date(lastInteractionMap[a.id]).getTime() : 0;
    const bTime = lastInteractionMap[b.id] ? new Date(lastInteractionMap[b.id]).getTime() : 0;
    return aTime - bTime || a.name.localeCompare(b.name, "zh-CN");
  });

  const groupedStudentIds = new Set<string>();
  const groups = orderClassesForRoster(classes).flatMap((classInfo) => {
    const members = students.filter((student) => {
      const included = classInfo.type === "school"
        ? student.classId === classInfo.id
        : classInfo.studentIds.includes(student.id);
      if (included) groupedStudentIds.add(student.id);
      return included;
    });
    const sortedMembers = sortStudents(members);
    return [{ id: classInfo.id, name: classInfo.name, students: sortedMembers, ...schoolClassMetadata(classInfo, classTypes) }];
  });

  const ungrouped = sortStudents(students.filter((student) => !groupedStudentIds.has(student.id)));
  if (ungrouped.length > 0) {
    groups.push({ id: "ungrouped", name: "其他学生", students: ungrouped, classType: "other" });
  }
  return groups;
}
