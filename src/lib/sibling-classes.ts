/**
 * 兄弟班级（同校同年级的其它在读班级）判定。
 * 本文件同时被前端与 server 端引用，因此不使用路径别名、只依赖结构化最小字段。
 */

/** 兄弟班级判定所需的最小班级信息（与 SchoolClass / PersonalClass 结构兼容）。 */
export type SiblingClassInfo = {
  id: string;
  type?: "school" | "personal";
  schoolId?: string;
  grade?: string;
  gradeId?: string;
  gradeYear?: number;
  gradYear?: number;
  status?: "active" | "graduated" | "deleted";
};

/** 兄弟班级判定所需的最小学生信息（与 Student / ResourceStudentChoice 结构兼容）。 */
export type SiblingStudentInfo = {
  id: string;
  classId?: string;
};

/**
 * 年级归一键：与学情同级对比保持一致，优先年级实体 ID，其次入学年份，最后年级名称。
 * 键只在同一学校内比较，因此旧数据缺少年级实体时仍可按入学年份或年级名称对齐。
 */
export function classGradeKey(cls: SiblingClassInfo): string {
  if (cls.gradeId) return `grade:${cls.gradeId}`;
  if (cls.gradeYear) return `year:${cls.gradeYear}`;
  return `name:${cls.grade ?? ""}`;
}

function isActiveSchoolClass(cls: SiblingClassInfo): boolean {
  if (cls.type && cls.type !== "school") return false;
  return cls.status !== "deleted" && cls.status !== "graduated";
}

function gradeScopeKey(cls: SiblingClassInfo): string {
  return `${cls.schoolId ?? ""}|${classGradeKey(cls)}`;
}

/**
 * 兄弟班级：与任一锚点班级同校、同年级的其它在读学校班级。
 * 个人教学班、已毕业或已删除的班级不参与；跨学校或跨年级班级不属于兄弟班级。
 */
export function siblingClassIds(
  classes: readonly SiblingClassInfo[],
  anchorClassIds: Iterable<string>,
): Set<string> {
  const anchors = new Set(anchorClassIds);
  const result = new Set<string>();
  if (anchors.size === 0) return result;

  const activeClasses = classes.filter(isActiveSchoolClass);
  const anchorClasses = activeClasses.filter((cls) => anchors.has(cls.id));
  if (anchorClasses.length === 0) return result;

  const siblingScopes = new Set(anchorClasses.map(gradeScopeKey));
  for (const cls of activeClasses) {
    if (anchors.has(cls.id)) continue;
    if (siblingScopes.has(gradeScopeKey(cls))) result.add(cls.id);
  }
  return result;
}

/**
 * 给定锚点班级，返回兄弟班级中的候选学生 ID。
 * 锚点班级自身的学生（含所选学生本人）不参与，避免与所选学生重复。
 */
export function siblingClassStudentIdsForClasses(
  candidateStudents: readonly SiblingStudentInfo[],
  classes: readonly SiblingClassInfo[],
  anchorClassIds: Iterable<string>,
): string[] {
  const siblingClasses = siblingClassIds(classes, anchorClassIds);
  if (siblingClasses.size === 0) return [];

  const ids = new Set<string>();
  for (const student of candidateStudents) {
    if (!student.classId || !siblingClasses.has(student.classId)) continue;
    ids.add(student.id);
  }
  return [...ids].sort();
}

/**
 * 兄弟班级学生 ID：所选学生所在班级的同校同年级其它班级的候选学生。
 * 所选学生本人（以及同班同学）不算兄弟班级学生，因此会从结果中排除。
 */
export function siblingClassStudentIds(
  selectedStudents: readonly SiblingStudentInfo[],
  candidateStudents: readonly SiblingStudentInfo[],
  classes: readonly SiblingClassInfo[],
): string[] {
  const anchorClassIds = selectedStudents.flatMap((student) => (student.classId ? [student.classId] : []));
  if (anchorClassIds.length === 0) return [];
  const excluded = new Set(selectedStudents.map((student) => student.id));
  return siblingClassStudentIdsForClasses(candidateStudents, classes, anchorClassIds)
    .filter((id) => !excluded.has(id));
}
