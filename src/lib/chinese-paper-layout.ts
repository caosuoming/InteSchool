/**
 * 语文试卷拆解规则（issue #1773）。
 *
 * 只在语文学科生效：其他学科与历史数据不受影响。
 * 这里只放纯函数与正则，真正的切块合并在 document-block-parser 中调用。
 */

/** 语文阅读题的四种题型。 */
export const CHINESE_READING_QUESTION_TYPES = [
  "chineseModernReading",
  "chineseClassicalReading",
  "chinesePoetryReading",
  "chineseWholeBookReading",
] as const;

export type ChineseReadingQuestionType = (typeof CHINESE_READING_QUESTION_TYPES)[number];

export const CHINESE_QUESTION_TYPE_LABELS: Record<string, string> = {
  chineseModernReading: "现代文阅读",
  chineseClassicalReading: "文言文阅读",
  chinesePoetryReading: "古代诗歌阅读",
  chineseWholeBookReading: "整本书阅读",
  chineseDictation: "名篇名句默写",
  chineseLanguageUse: "语言文字运用",
  chineseComposition: "作文题",
};

export function isChineseSubject(subject?: string | null): boolean {
  return subject?.trim() === "语文";
}

export function isChineseReadingType(type?: string | null): boolean {
  return Boolean(type) && (CHINESE_READING_QUESTION_TYPES as readonly string[]).includes(type!);
}

/** 大题或小题标题中的语文题型标志；顺序即优先级。 */
export function chineseSectionType(heading: string): string | undefined {
  const text = heading.normalize("NFKC").replace(/\s+/g, "");
  if (/现代文阅读/.test(text)) return "chineseModernReading";
  if (/文言文阅读/.test(text)) return "chineseClassicalReading";
  if (/古代诗歌阅读|古诗歌阅读|古诗阅读|诗歌阅读/.test(text)) return "chinesePoetryReading";
  if (/整本书阅读/.test(text)) return "chineseWholeBookReading";
  if (/名篇名句默写|名句默写/.test(text)) return "chineseDictation";
  if (/语言文字运用/.test(text)) return "chineseLanguageUse";
  if (/写作|作文/.test(text)) return "chineseComposition";
  return undefined;
}

const chineseSectionLabelPattern = /^(?:[一二三四五六七八九十]{1,3}\s*[、.．]\s*)?(?:现代文阅读|文言文阅读|古代诗歌阅读|整本书阅读|阅读|名篇名句默写|语言文字运用|写作|作文)(?:\s*[（(][^）)]{0,24}[）)])?\s*$/;

/** 独立成行的语文大题标题（可带分值），如“写作（60分）”。 */
export function isChineseSectionHeading(line: string): boolean {
  const text = line.normalize("NFKC").trim();
  if (!text || text.length > 40) return false;
  return chineseSectionLabelPattern.test(text);
}

const chineseSubsectionPattern = /^[（(【［[]\s*[一二三四五六七八九十]{1,3}\s*[)）】］\]]/;

/** “（一）”“（二）”等阅读大题边界。 */
export function isChineseSubsectionHeading(line: string): boolean {
  return chineseSubsectionPattern.test(line.normalize("NFKC").trim());
}

/** 独立成行、可当作大题边界的“（一）”小节标题（不是题干或小问）。 */
export function isChineseSubsectionTitle(line: string): boolean {
  const text = line.normalize("NFKC").trim();
  if (!isChineseSubsectionHeading(text) || text.length > 60) return false;
  if (/[？?]/.test(text)) return false;
  return !/[（(]\s*[）)]\s*$/.test(text);
}

const leadingNumberPattern = /^(?:第\s*)?([\d０-９]{1,4})\s*(?:题\s*)?[、.．:：)）]\s*\S/;

/** 题目正文首行的题号（1. 2. 等）。 */
export function chineseLeadingQuestionNumber(line: string): number | undefined {
  const match = leadingNumberPattern.exec(line.normalize("NFKC").trim());
  if (!match) return undefined;
  const number = Number(match[1].replace(/[０-９]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0)));
  return Number.isInteger(number) && number > 0 ? number : undefined;
}

/** 合并后的大题内含多少个小题（形如“1.”“2.”的顶层题号）。 */
export function chineseSubQuestionCount(content: string): number {
  const numbers = content
    .split("\n")
    .map((line) => chineseLeadingQuestionNumber(line))
    .filter((value): value is number => value !== undefined);
  return Math.max(1, new Set(numbers).size);
}

const subtypeBands = ["1个小题", "2个小题", "3个小题", "4个及以上小题"];

/** 阅读题的细分题型选项，与地理细分题型同样的“小题数”分档。 */
export function chineseSubtypeOptions(type?: string | null): string[] {
  if (!isChineseReadingType(type)) return [];
  const label = CHINESE_QUESTION_TYPE_LABELS[type!];
  return subtypeBands.map((band) => `${label}·${band}`);
}

/** 全部语文细分题型取值，用于在切换题型时清理旧取值。 */
export const CHINESE_SUBTYPE_VALUES: readonly string[] = CHINESE_READING_QUESTION_TYPES
  .flatMap((type) => chineseSubtypeOptions(type));

export function chineseDetailCategory(type: string | undefined, count: number): string | undefined {
  if (!isChineseReadingType(type)) return undefined;
  const options = chineseSubtypeOptions(type);
  const band = count >= 4 ? options[options.length - 1] : options[Math.max(1, count) - 1];
  return band;
}

/** 用新的细分题型替换已有的语文细分题型，其余题类保持不变。 */
export function replaceChineseSubtype(categories: string[] | undefined, subtype: string): string[] {
  const rest = (categories || []).filter((category) => !CHINESE_SUBTYPE_VALUES.includes(category));
  return [...new Set([subtype, ...rest])];
}

/** 题型切换后重新给出细分题型；非阅读题不再保留语文细分题型。 */
export function chineseCategoriesForType(type: string | undefined, categories: string[] | undefined): string[] {
  const rest = (categories || []).filter((category) => !CHINESE_SUBTYPE_VALUES.includes(category));
  const options = chineseSubtypeOptions(type);
  if (!options.length) return rest;
  // 保留教师已选的细分题型，与地理细分题型的做法一致。
  const selected = (categories || []).find((category) => options.includes(category));
  return [...new Set([selected || options[0], ...rest])];
}

// ── 试卷头信息 ────────────────────────────────────────────────────────────

const headerMarkerPattern = /(?:本试卷共\s*[\d０-９]+\s*(?:小)?题|注意事项|考生须知|答题须知|考试用时|考试时间|满分\s*[\d０-９]+\s*分)/;
const noticeHeadingPattern = /^(?:【\s*)?(?:注意事项|考生须知|答题须知)(?:\s*】)?\s*[:：]?\s*$/;
const noticeKeywordPattern = /(?:答卷|作答|考生|答题卡|准考证|条形码|填涂|草稿纸|交回|卷面|整洁|姓名|考场|座位号|黑色字迹|铅笔|钢笔|签字笔|考试结束)/;

/** “本试卷共22题”“注意事项”等试卷头信息标志。 */
export function isChineseHeaderMarker(line: string): boolean {
  return headerMarkerPattern.test(line.normalize("NFKC"));
}

/** “注意事项：”“考生须知：”等独立成行的提示标题。 */
export function isChineseNoticeHeading(line: string): boolean {
  return noticeHeadingPattern.test(line.normalize("NFKC").trim());
}

/** 注意事项中的编号条目（1. 2. …），必须是连续的下一条且为提示性文字。 */
export function isChineseNoticeItem(line: string, expectedNumber: number): boolean {
  const text = line.normalize("NFKC").trim();
  const number = chineseLeadingQuestionNumber(text);
  if (number !== expectedNumber) return false;
  if (/[?？]/.test(text)) return false;
  if (/^\s*[A-Ha-h]\s*[.．、:：)）]/.test(text)) return false;
  return noticeKeywordPattern.test(text);
}

/** 试卷首行标题：短、不以句号结尾，也不是题目或提示。 */
export function looksLikeChinesePaperTitle(line: string): boolean {
  const text = line.normalize("NFKC").trim();
  if (!text || text.length > 60) return false;
  if (/[。！？?!?；;]$/.test(text)) return false;
  if (isChineseHeaderMarker(text) || isChineseNoticeHeading(text)) return false;
  return /(?:试卷|模拟卷|测试卷|考试卷|语文|试题|联考|统考|月考|期中|期末|高考)/.test(text);
}

/** 试卷头信息里不能再出现题目或大题，否则聚合到此为止。 */
export function startsChineseBody(line: string): boolean {
  const text = line.normalize("NFKC").trim();
  if (isChineseSectionHeading(text)) return true;
  if (chineseLeadingQuestionNumber(text) !== undefined && !noticeKeywordPattern.test(text)) return true;
  return false;
}

// ── 参考译文 ──────────────────────────────────────────────────────────────

export const chineseReferenceTranslationLabelSource = String.raw`(?:【|［|\[)?\s*参考\s*译文\s*(?:】|］|\])?\s*[:：]?\s*`;
export const chineseReferenceTranslationStartPattern = /^(?:(?:【|［|\[)\s*参考\s*译文\s*(?:】|］|\])|参考\s*译文\s*[:：])/;
