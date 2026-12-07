export type StudentNumberMode = "studentNo" | "yantiSchool" | "yantiJoint";

export function validYantiSchoolCode(value: string | undefined): value is string {
  return /^\d{2,6}$/.test(value || "");
}

export function yantiNumberLayout(mode: StudentNumberMode | undefined, schoolCode: string | undefined, legacyDigits: number) {
  if (mode === "yantiSchool" && validYantiSchoolCode(schoolCode)) {
    return { label: "研题号", prefix: "YT" + schoolCode, digits: 6 };
  }
  if (mode === "yantiJoint") {
    return { label: "研题号", prefix: "YT", digits: Math.max(8, legacyDigits) };
  }
  return { label: "学号", prefix: "", digits: legacyDigits };
}

/** Resolve only against students already visible to this teacher; never guess a duplicate. */
export function matchYantiNumber<T extends { yantiNumber?: string }>(students: readonly T[], input: string, schoolCode?: string): T | undefined {
  const value = input.trim().toUpperCase().replace(/\s/g, "");
  const full = /^\d{6}$/.test(value) && validYantiSchoolCode(schoolCode)
    ? "YT" + schoolCode + value
    : value.startsWith("YT") ? value : "YT" + value;
  if (!/^YT\d{8,12}$/.test(full)) return undefined;
  const matches = students.filter((student) => student.yantiNumber === full);
  return matches.length === 1 ? matches[0] : undefined;
}
