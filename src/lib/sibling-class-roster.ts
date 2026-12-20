import { classService } from "@/services/class";
import {
  siblingClassStudentIds,
  type SiblingClassInfo,
  type SiblingStudentInfo,
} from "@/lib/sibling-classes";

export type SiblingClassRoster = {
  classes: SiblingClassInfo[];
  students: SiblingStudentInfo[];
};

export const EMPTY_SIBLING_ROSTER: SiblingClassRoster = { classes: [], students: [] };

/**
 * 加载判断兄弟班级所需的同校在读班级与在读学生名单。
 * 只使用当前教师权限范围内、且字段最小的既有只读接口：
 * - `class.listSchoolClasses`：本校班级（含年级实体/入学年份等供年级对齐的字段）
 * - `class.listResourceStudentChoices`：本校在读学生（仅 id、姓名、班级等最小身份信息）
 */
export async function loadSiblingClassRoster(schoolId: string | null | undefined): Promise<SiblingClassRoster> {
  if (!schoolId) return EMPTY_SIBLING_ROSTER;
  const [classes, students] = await Promise.all([
    classService.listSchoolClasses(schoolId),
    classService.listResourceStudentChoices(),
  ]);
  return {
    classes: (classes ?? []).map((item) => ({
      id: item.id,
      type: item.type,
      schoolId: item.schoolId,
      grade: item.grade,
      gradeId: item.gradeId,
      gradeYear: item.gradeYear,
      gradYear: item.gradYear,
      status: item.status,
    })),
    students: (students ?? []).map((item) => ({ id: item.id, classId: item.classId })),
  };
}

/**
 * 结合“已知学生（如所选学生的班级信息）”与学校名单，计算所选学生的兄弟班级学生 ID。
 * 名单内学生的 classId 优先取名单数据，其次取已知列表，保证首屏尚未加载完成员列表时也能判定。
 */
export function siblingStudentIdsFromRoster(
  selectedStudentIds: readonly string[],
  knownStudents: readonly SiblingStudentInfo[],
  roster: SiblingClassRoster,
): string[] {
  if (selectedStudentIds.length === 0) return [];
  const classIdByStudentId = new Map<string, string | undefined>();
  for (const student of roster.students) classIdByStudentId.set(student.id, student.classId);
  for (const student of knownStudents) {
    if (student.classId) classIdByStudentId.set(student.id, student.classId);
  }
  const anchors = selectedStudentIds.map((id) => ({ id, classId: classIdByStudentId.get(id) }));
  return siblingClassStudentIds(anchors, roster.students, roster.classes);
}

