export type StudentNumberMode = "studentNo" | "yantiSchool" | "yantiJoint";

export function validYantiSchoolCode(value: string | undefined): value is string {
  return /^\d{2,6}$/.test(value || "");
}

export function yantiNumberLayout(mode: StudentNumberMode | undefined, schoolCode: string | undefined, legacyDigits: number) {
  if (mode === "yantiSchool" && validYantiSchoolCode(schoolCode)) {
    return { label: "研题号", prefix: "YT" + schoolCode, digits: 6, mode };
  }
  if (mode === "yantiJoint") {
    return { label: "研题号", prefix: "YT", digits: Math.max(8, legacyDigits), mode };
  }
  return { label: "学号", prefix: "", digits: legacyDigits, mode: "studentNo" as const };
}

export interface ScannedStudentIdentity {
  mode: StudentNumberMode;
  digits: string;
  value: string;
}

/** 平台答题卡的号码类型由快照决定，不能因为字符串相同而跨编号体系猜测。 */
export function normalizeScannedStudentIdentity(
  digits: string,
  identity: Pick<ReturnType<typeof yantiNumberLayout>, "mode" | "digits" | "prefix">,
): ScannedStudentIdentity | null {
  const input = digits.trim().toUpperCase();
  const value = identity.mode !== "studentNo" && identity.prefix && input.startsWith(identity.prefix)
    ? input.slice(identity.prefix.length) : input;
  if (!/^\d+$/.test(value) || value.length !== identity.digits) return null;
  return {
    mode: identity.mode, digits: value,
    value: identity.mode === "studentNo" ? value : identity.prefix + value,
  };
}

/** 只在已经授权的同校名单内做类型明确的唯一精确匹配。 */
export function matchScannedStudentIdentity<T extends { studentNo: string; yantiNumber?: string }>(
  students: readonly T[],
  identity: ScannedStudentIdentity,
): T | undefined {
  const normalized = identity.value.toUpperCase();
  const matches = students.filter((student) => identity.mode === "studentNo"
    ? student.studentNo.trim().toUpperCase() === normalized
    : student.yantiNumber?.toUpperCase() === normalized);
  return matches.length === 1 ? matches[0] : undefined;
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
