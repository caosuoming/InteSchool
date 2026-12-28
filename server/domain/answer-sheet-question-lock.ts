import type { Question } from "../../src/types/index.js";
import { db } from "../runtime-db.js";
import { isAnswerSheetFrozen, type AnswerSheetDocument } from "./answer-sheet-snapshot.js";

function referencesQuestion(sections: import("../../src/types/index.js").LectureSection[], questionId: string): boolean {
  return sections.some((section) => section.questionId === questionId || referencesQuestion(section.children || [], questionId));
}

/** 题库编辑不得绕过讲义答题卡锁；试卷使用自己的题目副本，不受此限制。 */
export function assertQuestionBankItemEditable(questionId: string, patch: Partial<Question>): void {
  const changed = (["type", "stem", "options", "score"] as const).some((key) =>
    Object.prototype.hasOwnProperty.call(patch, key)
    && JSON.stringify(patch[key]) !== JSON.stringify((db.read("questions") as Question[])
      .find((question) => question.id === questionId)?.[key]));
  if (!changed) return;
  const lectures = (db.read("lectures") || []) as AnswerSheetDocument[];
  if (lectures.some((lecture) => !lecture.deletedAt && isAnswerSheetFrozen(lecture)
    && "sections" in lecture && referencesQuestion(lecture.sections || [], questionId))) {
    throw new Error("该题目属于已下载或已扫描的答题卡，不能修改题干、题型、选项或分值；请先撤销对应答题卡的下载或扫描");
  }
}
