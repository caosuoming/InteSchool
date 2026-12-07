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
  state.students = students.map((student) => {
    const key = `student:${student.id}`;
    let number = byId.get(key);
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
  state.yantiNumberRegistry = registry;
  return changed;
}
