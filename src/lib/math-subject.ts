import type { Teacher, TeacherAffiliation } from "@/types";

export function activeTeacherAffiliation(
  teacher: Teacher | null | undefined,
): TeacherAffiliation | null {
  if (!teacher) return null;
  const affiliations = teacher.affiliations || [];
  return affiliations.find((item) => item.id === teacher.currentAffiliationId)
    || affiliations.find((item) => item.isCurrent)
    || null;
}

/**
 * 当前身份下选中的学科；资源的上传与展示都以它为界。
 *
 * 与服务端 server/lib/resource-subject.ts 的 selectedSubject 保持同一口径：
 * 没有匹配的所属单位时返回空字符串，不回退到教师资料上的旧版 subject 字段。
 */
export function activeTeacherSubject(teacher: Teacher | null | undefined): string {
  return (activeTeacherAffiliation(teacher)?.subject || "").trim();
}

export function isMathSubjectTeacher(teacher: Teacher | null | undefined): boolean {
  return activeTeacherSubject(teacher) === "数学";
}
