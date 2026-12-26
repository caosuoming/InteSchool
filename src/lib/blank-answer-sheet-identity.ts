import type { Student } from "@/types";
import type { BlankAnswerSheetConfig } from "./blank-answer-sheet";
import { matchYantiNumber, normalizeScannedStudentIdentity, yantiNumberLayout } from "./yanti-number";
import { matchScannedStudent } from "./scanner-match";

/** 空白卡无二维码时，仍按制作时的号码类型和位数唯一匹配，不跨编号体系猜测。 */
export function matchBlankAnswerSheetStudent(config: BlankAnswerSheetConfig, digits: string, students: readonly Student[]): Student | undefined {
  const layout = yantiNumberLayout(
    config.identityMode === "yantiSchool" || config.identityMode === "yantiJoint" ? config.identityMode : "studentNo",
    config.yantiSchoolCode, config.examNumberDigits,
  );
  const identity = normalizeScannedStudentIdentity(digits, layout);
  if (!identity) return undefined;
  return layout.mode === "studentNo"
    ? matchScannedStudent(identity.value, students)
    : matchYantiNumber(students, identity.value, config.yantiSchoolCode);
}
