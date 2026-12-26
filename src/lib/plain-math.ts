const RICH_TEXT_TAG_SOURCE = String.raw`<\/?(?:a|abbr|address|article|aside|b|blockquote|br|caption|code|col|colgroup|dd|del|details|div|dl|dt|em|figcaption|figure|footer|h[1-6]|header|hr|i|img|ins|kbd|li|main|mark|math|menu|nav|ol|p|pre|q|rp|rt|ruby|s|samp|section|small|span|strong|sub|summary|sup|table|tbody|td|tfoot|th|thead|time|tr|u|ul|var|semantics|annotation|mrow|mi|mo|mn|ms|mtext|mspace|msup|msub|msubsup|mfrac|msqrt|mroot|mover|munder|munderover|mtable|mtr|mtd|menclose|mpadded|mphantom)\b[^>]*>`;
const PROTECTED_CONTENT_PATTERN = new RegExp(
  `(\\$\\$[\\s\\S]*?\\$\\$|\\$(?:\\\\.|[^$\\n])+\\$|!\\[[^\\]]*\\]\\([^)]+\\)|${RICH_TEXT_TAG_SOURCE}|(?:^|[\\s\\u3000])(?:[（(][A-Ha-h][）)]|[A-Ha-h](?:[.．、:：)）]|(?=[ \\t\\u3000])))[ \\t\\u3000]*)`,
  "gim",
);

/** 保护区间内出现反斜杠命令（如 \left、\begin、\frac）时，判定为跨行公式。 */
const LATEX_COMMAND_PATTERN = /\\[A-Za-z]+/;

/**
 * 已配对的 `$…$` 公式区间（允许跨行）。
 *
 * `PROTECTED_CONTENT_PATTERN` 的行内公式分支不允许换行，遇到跨行公式会跳过
 * 并重新配对，把 `$ 和 $` 这类普通文本包成公式，甚至在公式内部再插入新的
 * `$…$`。这里按 `$` 的真实配对顺序扫描，并只在区间内含 LaTeX 命令时才认定
 * 为公式，避免把普通换行文本误判。跨行的 `$$…$$` 已被现有保护分支覆盖。
 */
function findPairedFormulaRegions(value: string): Array<[number, number]> {
  if (!value.includes("$")) return [];

  const regions: Array<[number, number]> = [];
  let cursor = 0;
  while (cursor < value.length) {
    const open = value.indexOf("$", cursor);
    if (open < 0) break;
    const close = value.indexOf("$", open + 1);
    if (close < 0) break;
    const body = value.slice(open + 1, close);
    if (body.includes("\n") && LATEX_COMMAND_PATTERN.test(body)) {
      regions.push([open, close + 1]);
    }
    cursor = close + 1;
  }
  return regions;
}

const PLAIN_MATH_CHUNK_PATTERN =
  /[A-Za-z0-9\u0370-\u03ffℓ₀-₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾()[\]{}^+\-−－*/×÷·⋅=＝<>≤≥≠≈≡⊥∥∈∉∋⊂⊃⊆⊇⊊⊋⫋⫌∪∩∅|:：,.， \t]+/g;

const SUBSCRIPT_CHARACTERS: Record<string, string> = {
  "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4",
  "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9",
  "₊": "+", "₋": "-", "₌": "=", "₍": "(", "₎": ")",
  "ₐ": "a", "ₑ": "e", "ₕ": "h", "ᵢ": "i", "ⱼ": "j",
  "ₖ": "k", "ₗ": "l", "ₘ": "m", "ₙ": "n", "ₒ": "o",
  "ₚ": "p", "ᵣ": "r", "ₛ": "s", "ₜ": "t", "ᵤ": "u",
  "ᵥ": "v", "ₓ": "x",
};

const SUPERSCRIPT_CHARACTERS: Record<string, string> = {
  "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4",
  "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9",
  "⁺": "+", "⁻": "-", "⁼": "=", "⁽": "(", "⁾": ")",
};

const RELATION_PATTERN = /[=＝<>≤≥≠≈≡⊥∥∈∉∋⊂⊃⊆⊇⊊⊋⫋⫌]/;
const STRONG_RELATION_PATTERN = /[=＝≤≥≠≈≡⊥∥∈∉∋⊂⊃⊆⊇⊊⊋⫋⫌]/;
const EXTRA_MATH_STRUCTURE_PATTERN =
  /[+\-−－*/×÷·⋅()[\]{}^₀-₉₊₋₌₍₎⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾⊥∥∪∩∅]/;
const COORDINATE_PATTERN =
  /(?:^|[,，\s])(?:[A-Z]|[A-Z][₀-₉0-9]+)\s*[（(]\s*[A-Za-z0-9+\-−－₀-₉.]+\s*[,，]\s*[A-Za-z0-9+\-−－₀-₉.]+\s*[)）]/;

function replaceScriptCharacters(
  value: string,
  map: Record<string, string>,
  pattern: RegExp,
  marker: "_" | "^",
): string {
  return value.replace(pattern, (run) => {
    const content = Array.from(run).map((character) => map[character] || character).join("");
    return `${marker}{${content}}`;
  });
}

function normalizeLatexCandidate(value: string): string {
  let normalized = value
    .normalize("NFC")
    .replace(/[（]/g, "(")
    .replace(/[）]/g, ")")
    .replace(/[，]/g, ",")
    .replace(/[：]/g, ":")
    .replace(/[＝]/g, "=")
    .replace(/[－−]/g, "-");

  normalized = replaceScriptCharacters(
    normalized,
    SUBSCRIPT_CHARACTERS,
    /[₀-₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ]+/g,
    "_",
  );
  normalized = replaceScriptCharacters(
    normalized,
    SUPERSCRIPT_CHARACTERS,
    /[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾]+/g,
    "^",
  );

  return normalized
    .replace(/×/g, String.raw`\times `)
    .replace(/÷/g, String.raw`\div `)
    .replace(/[·⋅]/g, String.raw`\cdot `)
    .replace(/≤/g, String.raw`\le `)
    .replace(/≥/g, String.raw`\ge `)
    .replace(/≠/g, String.raw`\ne `)
    .replace(/≈/g, String.raw`\approx `)
    .replace(/≡/g, String.raw`\equiv `)
    .replace(/⊥/g, String.raw`\perp `)
    .replace(/∥/g, String.raw`\parallel `)
    .replace(/∈/g, String.raw`\in `)
    .replace(/∉/g, String.raw`\notin `)
    .replace(/∋/g, String.raw`\ni `)
    .replace(/⊂/g, String.raw`\subset `)
    .replace(/⊃/g, String.raw`\supset `)
    .replace(/⊆/g, String.raw`\subseteq `)
    .replace(/⊇/g, String.raw`\supseteq `)
    .replace(/⊊/g, String.raw`\subsetneq `)
    .replace(/⫋/g, String.raw`\subsetneqq `)
    .replace(/⊋/g, String.raw`\supsetneq `)
    .replace(/⫌/g, String.raw`\supsetneqq `)
    .replace(/∪/g, String.raw`\cup `)
    .replace(/∩/g, String.raw`\cap `)
    .replace(/∅/g, String.raw`\emptyset `)
    .replace(/ℓ/g, String.raw`\ell `)
    .replace(/\b(sin|cos|tan|cot|sec|csc|log|ln|lg|lim|max|min)\b/g, String.raw`\$1`)
    .replace(/\s+/g, " ")
    .trim();
}

function isLikelyPlainMath(candidate: string): boolean {
  const compact = candidate.replace(/\s+/g, "");
  if (!compact || !/[A-Za-z\u0370-\u03ffℓ]/.test(compact)) return false;
  if (COORDINATE_PATTERN.test(candidate)) return true;
  if (!STRONG_RELATION_PATTERN.test(candidate)) return false;

  if (EXTRA_MATH_STRUCTURE_PATTERN.test(candidate)) return true;
  // A chord/segment length such as |AB|=6 is mathematical notation even
  // though the expression has no arithmetic operator or parentheses.
  if (/\|[A-Za-z]{1,3}\|/.test(candidate)) return true;

  const sides = compact.split(RELATION_PATTERN).filter(Boolean);
  return sides.some((side) => /^(?:[a-z]{1,2}|[A-Z]|[\u0370-\u03ffℓ])(?:[₀-₉0-9])?$/.test(side));
}

function normalizeProseMathLabels(value: string): string {
  return value
    // Names of geometric objects are variables, not upright prose letters.
    .replace(/(圆|点)([A-Z])(?!\s*[，,、]\s*[A-Z])(?=[\u4e00-\u9fff，,。；;:]|$)/g, "$1$$$2$")
    // A list of named intersections/points occurs outside an equation.
    .replace(/([A-Z](?:[，,、]\s*[A-Z]){1,3})(?=(?:两点|三点|四点|各点))/g,
      (labels) => `$${labels.replace(/[，、]/g, ",")}$`);
}

function normalizePlainChunk(value: string): string {
  // An unmatched dollar usually starts a legacy/incomplete LaTeX formula.
  // Leave the whole chunk alone so the dedicated formula repair path can handle it.
  if (value.includes("$")) return value;

  const mathNormalized = value.replace(PLAIN_MATH_CHUNK_PATTERN, (candidate) => {
    const leading = candidate.match(/^\s*/)?.[0] || "";
    const trailing = candidate.match(/\s*$/)?.[0] || "";
    let core = candidate.slice(leading.length, candidate.length - trailing.length);
    if (!core || !isLikelyPlainMath(core)) return candidate;
    if (/[=＝<>≤≥≠≈≡⊥∥+\-−－*/×÷·⋅:]$/.test(core)) return candidate;

    let suffix = "";
    while (/[.;,，]$/.test(core)) {
      suffix = core.slice(-1) + suffix;
      core = core.slice(0, -1);
    }
    if (!core || !isLikelyPlainMath(core)) return candidate;

    return `${leading}$${normalizeLatexCandidate(core)}$${suffix}${trailing}`;
  });

  return normalizeProseMathLabels(mathNormalized);
}

/** 对一段不含跨行公式的文本执行 plain-math 归一化。 */
function normalizePlainSegments(value: string): string {
  const result: string[] = [];
  let cursor = 0;
  PROTECTED_CONTENT_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PROTECTED_CONTENT_PATTERN.exec(value)) !== null) {
    if (match.index > cursor) {
      result.push(normalizePlainChunk(value.slice(cursor, match.index)));
    }
    result.push(match[0]);
    cursor = PROTECTED_CONTENT_PATTERN.lastIndex;
  }
  if (cursor < value.length) result.push(normalizePlainChunk(value.slice(cursor)));
  return result.join("");
}

/**
 * Converts obvious plain-text mathematical expressions into InteSchool's
 * canonical dollar-delimited LaTeX representation. The heuristic is
 * intentionally conservative: it requires a mathematical relation or a
 * coordinate-like point, and leaves prose, existing formulas, images and HTML
 * untouched. Dollar-delimited formulas that span multiple lines are protected
 * as a whole so their interior is never rewritten.
 */
export function normalizePlainMathText(value: string): string {
  if (!value) return value;

  const multilineRegions = findPairedFormulaRegions(value);
  if (!multilineRegions.length) return normalizePlainSegments(value);

  // 跨行公式区间整体保护：区间内部不做任何 plain-math 改写。
  const result: string[] = [];
  let cursor = 0;
  for (const [start, end] of multilineRegions) {
    if (start > cursor) result.push(normalizePlainSegments(value.slice(cursor, start)));
    result.push(value.slice(start, end));
    cursor = end;
  }
  if (cursor < value.length) result.push(normalizePlainSegments(value.slice(cursor)));
  return result.join("");
}
