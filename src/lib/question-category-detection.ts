export const AUTO_QUESTION_CATEGORIES = ["一题多解", "一题多问"] as const;
export type AutoQuestionCategory = (typeof AUTO_QUESTION_CATEGORIES)[number];

/** 文档拆解审阅页不再提供的题类：题库筛选元数据仍保留，用于兼容历史题目。 */
const HIDDEN_REVIEW_CATEGORIES: readonly AutoQuestionCategory[] = ["一题多问"];

/** 文档拆解审阅页展示并允许自动添加的题类。 */
export const REVIEW_QUESTION_CATEGORIES: readonly AutoQuestionCategory[] = AUTO_QUESTION_CATEGORIES
  .filter((category) => !HIDDEN_REVIEW_CATEGORIES.includes(category));

export function filterReviewQuestionCategories(categories: string[] = []): string[] {
  return categories.filter(
    (category) => !(HIDDEN_REVIEW_CATEGORIES as readonly string[]).includes(category),
  );
}

interface QuestionCategoryText {
  content: string;
  analysis?: string;
}

function hasMultipleSolutions(analysis: string): boolean {
  return /(?:方法|解法|思路|(?<!算)法)\s*[:：、.．]?\s*[一二三四五六七八九十1-9]/u.test(
    analysis.normalize("NFKC"),
  );
}

function hasSubquestions(stem: string, minimumCount: number): boolean {
  const indices = new Set<number>();
  const pattern = /[（(]\s*([1-9]\d?|[一二三四五六七八九十])\s*[）)]|(?:^|[\s；;。])([1-9]\d?)[.．、]|第\s*([1-9]\d?|[一二三四五六七八九十])\s*问|[①-⑳]/gmu;
  const chineseNumbers = "一二三四五六七八九十";
  for (const match of stem.matchAll(pattern)) {
    const value = match[1] || match[2] || match[3];
    const index = value
      ? (/^\d+$/.test(value) ? Number(value) : chineseNumbers.indexOf(value) + 1)
      : match[0].codePointAt(match[0].length - 1)! - 0x2460 + 1;
    if (index > 0) indices.add(index);
  }
  return Array.from({ length: minimumCount }, (_, index) => index + 1).every((index) => indices.has(index));
}

export function detectQuestionCategories(question: QuestionCategoryText, subject?: string): AutoQuestionCategory[] {
  const result: AutoQuestionCategory[] = [];
  if (hasMultipleSolutions(question.analysis || "")) result.push("一题多解");
  // Math stems often enumerate statements as ①②③④ inside a single choice
  // question, so multi-part detection is disabled for math documents.
  if (subject?.trim() !== "数学" && hasSubquestions(question.content, 3)) result.push("一题多问");
  return result;
}

export function questionCategories(question: { category?: string; categories?: string[] }): string[] {
  return [...new Set([question.category, ...(question.categories || [])].filter((value): value is string => Boolean(value)))];
}
