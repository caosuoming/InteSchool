import type { QuestionType } from "../types/index.js";

/**
 * 作业答案界面的纯函数：服务端与前端共用同一份选择题判定规则。
 * 只使用相对路径导入，可被 Node 服务直接加载。
 */

/** 选择题题型：与题库、拆解稿的题型取值保持一致。 */
export const CHOICE_ANSWER_QUESTION_TYPES: readonly string[] = [
  "single",
  "multiple",
  "englishSingle",
  "englishListeningChoice",
];

/** 作业答案里的一道题目；字段与 ClassroomHomeworkAnswer 的题目保持一致。 */
export interface HomeworkAnswerQuestion {
  id: string;
  number: number;
  answer: string;
  analysis?: string;
  type?: QuestionType;
  isChoice?: boolean;
}

/** 题型是否属于选择题。 */
export function isChoiceAnswerType(type: QuestionType | undefined | null): boolean {
  return CHOICE_ANSWER_QUESTION_TYPES.includes(String(type || ""));
}

/** 历史试卷可能没有题型记录，此时带两个及以上选项的题目按选择题处理。 */
export function inferChoiceFromOptions(options: readonly string[] | undefined): boolean {
  return (options?.length || 0) >= 2;
}

/** 判定一道答案题目是否属于选择题：优先用服务端标记，缺失时按题型判断。 */
export function isChoiceAnswerQuestion(question: HomeworkAnswerQuestion): boolean {
  if (typeof question.isChoice === "boolean") return question.isChoice;
  return isChoiceAnswerType(question.type);
}

/** “只显示选择题答案”打开时只保留选择题，关闭时原样返回。 */
export function filterChoiceAnswerQuestions<T extends HomeworkAnswerQuestion>(
  questions: readonly T[],
  onlyChoice: boolean,
): T[] {
  return onlyChoice ? questions.filter((question) => isChoiceAnswerQuestion(question)) : [...questions];
}

/**
 * 作业答案自动滚动速度（像素/秒）。
 * 原“慢速”档（20）改为“快速”档，慢速与中速整体再放慢。
 */
export const HOMEWORK_ANSWER_SCROLL_SPEEDS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0, label: "关闭" },
  { value: 8, label: "慢速" },
  { value: 14, label: "中速" },
  { value: 20, label: "快速" },
];

/** 批注笔默认颜色与粗细，与课堂试卷批注保持一致。 */
export const HOMEWORK_ANSWER_PEN_COLOR = "#ef4444";
export const HOMEWORK_ANSWER_PEN_WIDTH = 3;
export const HOMEWORK_ANSWER_ERASER_WIDTH = 18;
