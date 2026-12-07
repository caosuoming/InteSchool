import type { School, SchoolClass, SchoolGrade, Student } from "../../src/types/index.js";
import type { AppState } from "../types.js";

interface NumberRegistration {
  id: string;
  number: string;
}

/** Allocate from a retained registry, not from the current active roster. */
export function assignYantiNumbers(state: AppState): boolean {
  const schools = (state.schools || []) as School[];
  const students = (state.students || []) as Student[];
  const classes = new Map(((state.schoolClasses || []) as SchoolClass[]).map((item) => [item.id, item]));
  const grades = new Map(((state.schoolGrades || []) as SchoolGrade[]).map((item) => [item.id, item]));
  const registry = [...((state.yantiNumberRegistry || []) as NumberRegistration[])];
  const byId = new Map(registry.map((item) => [item.id, item.number]));
  let changed = false;
  let lastSchool = 0;
  const lastSerial = new Map<string, number>();
  for (const item of registry) {
    if (item.id.startsWith("school:")) {
      lastSchool = Math.max(lastSchool, Number(item.number));
    } else if (item.id.startsWith("student:")) {
      const prefix = item.number.slice(0, -4);
      lastSerial.set(prefix, Math.max(lastSerial.get(prefix) || 0, Number(item.number.slice(-4))));
    }
  }

  function register(id: string, number: string): string {
    registry.push({ id, number });
    byId.set(id, number);
    changed = true;
    return number;
  }

  const schoolNumbers = new Map<string, string>();
  state.schools = schools.map((school) => {
    const key = `school:${school.id}`;
    const number = byId.get(key) ?? register(key, String(++lastSchool).padStart(2, "0"));
    schoolNumbers.set(school.id, number);
    if (school.yantiSchoolCode === number) return school;
    changed = true;
    return { ...school, yantiSchoolCode: number };
  });
  const numberedStudents = students.map((student) => {
    const key = `student:${student.id}`;
    let number = byId.get(key) ?? byId.get(`alias:${student.id}`);
    if (!number) {
      const schoolClass = classes.get(student.classId);
      const schoolNumber = schoolNumbers.get(student.schoolId);
      if (!schoolClass || schoolClass.schoolId !== student.schoolId || !schoolNumber) return student;
      const gradYear = schoolClass.gradYear ?? (schoolClass.gradeId ? grades.get(schoolClass.gradeId)?.gradYear : undefined);
      const year = schoolClass.gradeYear ?? (gradYear === undefined ? undefined : gradYear - 3);
      // Unknown enrollment years need roster correction, not a guessed permanent ID.
      if (year === undefined || !Number.isInteger(year) || year < 1900 || year > 9999) return student;
      const prefix = `YT${schoolNumber}${String(year % 100).padStart(2, "0")}`;
      const serial = (lastSerial.get(prefix) || 0) + 1;
      if (serial > 9999) throw new Error(`研题号 ${prefix} 的编号已用尽`);
      lastSerial.set(prefix, serial);
      number = register(key, prefix + String(serial).padStart(4, "0"));
    }
    if (student.yantiNumber === number) return student;
    changed = true;
    return { ...student, yantiNumber: number };
  });
  // An external personal-class entry may predate its school's enrollment.
  // Match only a unique exact school/name/school-number combination; keep the
  // local record ID so existing homework and interaction history stay intact.
  const normalize = (value: string | undefined) => (value || "").trim().toLocaleLowerCase("zh-CN");
  const schoolsByName = new Map<string, string[]>();
  for (const school of schools) {
    const name = normalize(school.name);
    if (name) schoolsByName.set(name, [...(schoolsByName.get(name) || []), school.id]);
  }
  const roster = new Map<string, Student[]>();
  const matchKey = (schoolId: string, student: Student) => JSON.stringify([
    schoolId, normalize(student.name), normalize(student.studentNo),
  ]);
  for (const student of numberedStudents) {
    if (!byId.has(`student:${student.id}`) || student.status !== "active"
      || !normalize(student.name) || !normalize(student.studentNo)) continue;
    const key = matchKey(student.schoolId, student);
    roster.set(key, [...(roster.get(key) || []), student]);
  }
  state.students = numberedStudents.map((student) => {
    if (byId.has(`student:${student.id}`)) return student;
    // Unregistered client-provided values are never trusted.
    const withoutUnregisteredNumber = (): Student => {
      if (student.yantiNumber === undefined) return student;
      changed = true;
      const clean = { ...student };
      delete clean.yantiNumber;
      return clean;
    };
    const aliasKey = `alias:${student.id}`;
    let number = byId.get(aliasKey);
    if (!number) {
      if (classes.has(student.classId) || !normalize(student.studentNo) || !normalize(student.name)) return withoutUnregisteredNumber();
      const schoolIds = student.externalSchool
        ? schoolsByName.get(normalize(student.externalSchool))
        : student.schoolId ? [student.schoolId] : undefined;
      if (schoolIds?.length !== 1) return withoutUnregisteredNumber();
      const matches = roster.get(matchKey(schoolIds[0], student)) || [];
      if (matches.length !== 1 || (student.grade && matches[0].grade !== student.grade)) return withoutUnregisteredNumber();
      number = register(aliasKey, matches[0].yantiNumber!);
    }
    if (student.yantiNumber === number) return student;
    changed = true;
    return { ...student, yantiNumber: number };
  });
  state.yantiNumberRegistry = registry;
  return changed;
}
