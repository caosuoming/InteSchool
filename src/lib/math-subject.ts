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

export function isMathSubjectTeacher(teacher: Teacher | null | undefined): boolean {
  return (activeTeacherAffiliation(teacher)?.subject || "").trim() === "数学";
}
