/** 选择题选项默认间距（像素），与课堂试卷的字号相匹配。 */
export const CHOICE_OPTION_GAP = 32;

/** 选项序号对应的字母：A、B、C、D…… */
export function choiceOptionLetter(index: number): string {
  return String.fromCharCode(65 + Math.max(0, index));
}

/** 前缀标签里允许出现的包裹元素；剥离字母后需要把这些开标签保留下来。 */
const LEADING_OPTION_LABEL = /^(\s*(?:<(?:span|p|div|strong)\b[^>]*>\s*)*)([A-Za-z])\s*[.．、:：)）]\s*/;

/**
 * 试卷里有些选项自带“A.”前缀，展示时统一由界面补字母，避免出现“A. A. …”。
 * 只有字母与当前序号一致时才剥离，避免误删正文。
 */
export function stripChoiceOptionLabel(option: string, index: number): string {
  const match = option.match(LEADING_OPTION_LABEL);
  if (!match || match[2].toUpperCase() !== choiceOptionLetter(index)) return option;
  return match[1] + option.slice(match[0].length);
}

function visibleOptionText(option: string): string {
  return option.replace(/<[^>]*>/g, "").replace(/&[a-z]+;/gi, " ").trim();
}

/** 估算选项占用宽度：图片选项按较宽处理，中文按一个字宽、西文按半字宽。 */
export function estimateChoiceOptionWidth(option: string, fontSize = 20): number {
  const labelWidth = fontSize * 1.6;
  if (/<img\b/i.test(option)) return labelWidth + Math.max(fontSize * 10, 200);
  let width = 0;
  for (const character of visibleOptionText(option)) {
    width += character.charCodeAt(0) > 0x2e7f ? fontSize : fontSize * 0.56;
  }
  return labelWidth + width;
}

/**
 * 把选项尽量排在一行：一行放得下就都放一行，放不下的选项才换到下一行。
 * 宽度未知（availableWidth 或任一宽度非正数）时全部放在一行，由外层 flex 兜底换行。
 */
export function choiceOptionRows(
  widths: readonly number[],
  availableWidth: number,
  gap = CHOICE_OPTION_GAP,
): number[][] {
  const indexes = widths.map((_, index) => index);
  if (!(availableWidth > 0) || widths.some((width) => !(width > 0))) return [indexes];

  const rows: number[][] = [];
  let row: number[] = [];
  let rowWidth = 0;
  widths.forEach((width, index) => {
    const nextWidth = row.length ? rowWidth + gap + width : width;
    if (row.length && nextWidth > availableWidth) {
      rows.push(row);
      row = [];
      rowWidth = 0;
    }
    rowWidth = row.length ? rowWidth + gap + width : width;
    row.push(index);
  });
  if (row.length) rows.push(row);
  return rows.length ? rows : [indexes];
}

/** 依据选项文本估算每行排布，测量不可用时的兜底方案。 */
export function estimateChoiceOptionRows(
  options: readonly string[],
  availableWidth: number,
  fontSize = 20,
  gap = CHOICE_OPTION_GAP,
): number[][] {
  return choiceOptionRows(
    options.map((option) => estimateChoiceOptionWidth(option, fontSize)),
    availableWidth,
    gap,
  );
}
