/**
 * 文档拆解产物会把数学变量、上下标、下划线写成富文本标记
 * （`<i class="math-variable">x</i>`、`<sub>2</sub>`、`<sup>2</sup>`、`<u>` 等）。
 * 当这些标记落在 LaTeX 公式内部时，KaTeX 无法解析，页面会把原始 LaTeX
 * 字面量（红色）直接显示给用户。
 *
 * 本模块提供纯函数，把公式内部的富文本标记还原成等价的纯 LaTeX。
 *
 * 只处理**成对出现**的白名单标签，避免把 `a<b>c`、`0<i<$64` 这类不等式
 * 误判成 HTML 标签。
 */

/** 拆解与富文本清洗链路里会出现在公式内部的标签。 */
const PAIRED_RICH_TAG_PATTERN =
  /<(i|b|em|strong|u|sub|sup|span|font|var|small|mark|ins|del)(?:\s[^<>]*?)?>([\s\S]*?)<\/\1\s*>/gi;

const MATH_VARIABLE_TAG_PATTERN =
  /<i\s+class=["'](?:math-variable|math-vector)(?:\s+math-vector-zero)?["']\s*>([\s\S]*?)<\/i\s*>/gi;

/** `$$…$$`、`$…$`、`\(…\)`、`\[…\]` 四种已界定公式区间。 */
const DELIMITED_FORMULA_PATTERN =
  /(\$\$[\s\S]*?\$\$|\$(?:\\.|[^$])+\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\])/g;

/** 这些块内的字面量不应被当作公式改写。 */
const VERBATIM_BLOCK_PATTERN =
  /(<(?:code|pre|script|style)\b[^>]*>[\s\S]*?<\/(?:code|pre|script|style)\s*>)/gi;

const MAX_STRIP_PASSES = 6;

/**
 * 把一段 LaTeX 内部的富文本标记还原成纯 LaTeX。
 *
 * - `<i class="math-variable">x</i>` / `<i class="math-vector">n</i>` → `x` / `n`
 * - `<sub>2</sub>` → `_{2}`，`<sup>2</sup>` → `^{2}`
 * - `<u>…</u>`、`<span …>…</span>` 等其余成对标签去掉外壳，保留文本
 *
 * 未成对的 `<`、`>` 以及非白名单标签保持不变。
 */
export function stripRichMarkupForLatex(latex: string): string {
  if (!latex.includes("<")) return latex;

  // 上下标必须保留数学含义，先单独处理（含一层内部标签的情况）。
  let result = latex.replace(MATH_VARIABLE_TAG_PATTERN, (_match, content: string) => content);

  for (let pass = 0; pass < MAX_STRIP_PASSES; pass += 1) {
    const next = result.replace(
      PAIRED_RICH_TAG_PATTERN,
      (_match, tag: string, content: string) => {
        const inner = stripRichMarkupForLatex(content);
        const lower = tag.toLowerCase();
        if (lower === "sub" || lower === "sup") {
          if (!inner) return "";
          return `${lower === "sub" ? "_" : "^"}{${inner}}`;
        }
        return inner;
      },
    );
    if (next === result) break;
    result = next;
  }

  return result;
}

/**
 * 清理整段文本中**已界定公式区间**内部的富文本标记。
 * 公式区间之外的标记保持原样，避免破坏文档拆解产生的富文本结构。
 */
export function stripRichMarkupInFormulas(text: string): string {
  if (!text.includes("<")) return text;

  return text
    .split(VERBATIM_BLOCK_PATTERN)
    .map((segment) => {
      if (/^<(?:code|pre|script|style)\b/i.test(segment)) return segment;
      return segment.replace(DELIMITED_FORMULA_PATTERN, (match) => {
        const wideDelimiter = match.startsWith("$$") || match.startsWith("\\(") || match.startsWith("\\[");
        const delimiterLength = wideDelimiter ? 2 : 1;
        const open = match.slice(0, delimiterLength);
        const close = match.slice(match.length - delimiterLength);
        const body = match.slice(delimiterLength, match.length - delimiterLength);
        return `${open}${stripRichMarkupForLatex(body)}${close}`;
      });
    })
    .join("");
}
