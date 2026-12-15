/** Underlined DOCX text is an answer; empty underline runs are just blanks. */
const UNDERLINED_RUNS = /<u\b[^>]*>[\s\S]*?<\/u>(?:<u\b[^>]*>[\s\S]*?<\/u>)*/gi;
const MATH_BETWEEN_BLANKS = /[_＿]{2,}[ \t]*(?:<u\b[^>]*>)?\$\$?[^$\r\n]+\$\$?(?:<\/u>)?[ \t]*[_＿]{2,}/gi;
// Word often underlines a complete interval answer as several separate runs.
// MathType formulas between the runs may not inherit Word's underline style.
const MATH_ANSWER_TOKEN = String.raw`(?:\$\$?[^$\r\n]+\$\$?|<u\b[^>]*>[^\r\n]*?<\/u>)`;
const COMPOSITE_MATH_BETWEEN_BLANKS = new RegExp(
  String.raw`[_＿]{2,}[ \t]*(?:${MATH_ANSWER_TOKEN}[ \t]*(?:[_＿]{2,}[ \t]*)?){2,}[_＿]{2,}`,
  "gi",
);
// Word emits underlined whitespace separately from an unstyled numeric run.
const NUMBER_BETWEEN_BLANKS = /[_＿]{2,}[ \t\u00a0\u3000]*[+−-]?[0-9０-９]+(?:[.．/][0-9０-９]+)?[ \t\u00a0\u3000]*[_＿]{2,}/g;
const INLINE_ANSWER_RUNS = new RegExp(`${COMPOSITE_MATH_BETWEEN_BLANKS.source}|${MATH_BETWEEN_BLANKS.source}|${NUMBER_BETWEEN_BLANKS.source}|${UNDERLINED_RUNS.source}`, "gi");
const KNOWLEDGE_BLANK = /<span class="knowledge-answer-blank" data-answer-index="(\d+)">_{4,}<\/span>/g;

export function extractUnderlinedAnswers(content: string, knowledge = false): {
  content: string;
  answers: string[];
} {
  const answers: string[] = [];
  const cleaned = content.replace(INLINE_ANSWER_RUNS, (match) => {
    if (/^[_＿]{2,}/.test(match)) {
      const tokens = [...match.matchAll(new RegExp(MATH_ANSWER_TOKEN, "gi"))].map(([token]) =>
        token.replace(/<\/?u\b[^>]*>/gi, "").trim(),
      );
      if (tokens.length > 1) {
        answers.push(tokens.join(" "));
        return knowledge
          ? `<span class="knowledge-answer-blank" data-answer-index="${answers.length}">____</span>`
          : "____";
      }
    }
    if (/^[_＿]{2,}/.test(match) && !match.includes("$") && !match.includes("<")) {
      const number = match.replace(/^[_＿]+|[_＿]+$/g, "").trim();
      answers.push(number);
      return knowledge
        ? `<span class="knowledge-answer-blank" data-answer-index="${answers.length}">____</span>`
        : "____";
    }
    if (!match.startsWith("<")) {
      const formula = match.match(/\$\$?[^$\r\n]+\$\$?/);
      if (formula) {
        answers.push(formula[0]);
        return knowledge
          ? `<span class="knowledge-answer-blank" data-answer-index="${answers.length}">____</span>`
          : "____";
      }
    }
    const text = match.replace(/<\/?u\b[^>]*>/gi, "");
    const plain = text.replace(/<\/?[A-Za-z][^>]*>/g, "").trim();
    if (!plain || /^[_＿\s]+$/.test(plain)) return match.replace(/<\/?u\b[^>]*>/gi, "");
    answers.push(text.trim());
    return knowledge
      ? `<span class="knowledge-answer-blank" data-answer-index="${answers.length}">____</span>`
      : "____";
  });
  return { content: cleaned, answers };
}

/** Recover the original answer positions after a question stem has been blanked. */
export function recoverKnowledgeInlineAnswers(content: string, source?: string, answer?: string): {
  content: string;
  answers: string[];
} {
  const extracted = extractUnderlinedAnswers(content, true);
  if (extracted.answers.length) return extracted;

  // Match markers before other HTML, and skip formulas, images and HTML attributes.
  const tokens = /<span class="knowledge-answer-blank" data-answer-index="(\d+)">_{4,}<\/span>|\$\$[\s\S]*?\$\$|\$[^$]*\$|!\[[^\]]*\]\([^)]+\)|<[^>]+>|[_＿]{2,}|[ \t\u3000]{3,}/g;
  const blanks = (value: string) => [...value.matchAll(tokens)].filter((match) => match[1] || /^[_＿ \t\u3000]/.test(match[0]));
  const current = blanks(content);
  if (!current.length) return extracted;

  const original = source === undefined ? undefined : extractUnderlinedAnswers(source, true);
  const originalBlanks = original ? blanks(original.content) : undefined;
  const answers = original?.answers ?? (current.length === 1
    ? [answer?.trim() || ""]
    : (answer || "").split(/[；;\n]/).map((part) => part.trim()));
  if (!answers.length || answers.some((part) => !part)) return extracted;
  if (originalBlanks ? originalBlanks.length !== current.length : answers.length !== current.length) return extracted;

  let result = content;
  for (let i = current.length - 1; i >= 0; i--) {
    const index = originalBlanks ? originalBlanks[i][1] : String(i + 1);
    if (!index) continue; // A genuinely empty underline is not an answer.
    const match = current[i];
    if (match[1]) continue;
    const start = match.index!;
    result = `${result.slice(0, start)}<span class="knowledge-answer-blank" data-answer-index="${index}">____</span>${result.slice(start + match[0].length)}`;
  }
  return { content: result, answers };
}

export function extractParenthesizedChoiceAnswer(stem: string, type: "single" | "multiple"): {
  stem: string;
  answer?: string;
} {
  // Italic Word runs become <i class="math-variable">A</i>; MathType
  // can also supply a whole parenthesized choice as one LaTeX fragment.
  const gap = String.raw`(?:\s|&nbsp;|&#160;|\\(?:quad|qquad|,|;|:|!| ))*`;
  const opening = String.raw`(?:<(?:u|i|b|strong|em|span)\b[^>]*>)*`;
  const closing = String.raw`(?:<\/(?:u|i|b|strong|em|span)>)*`;
  const pattern = new RegExp(
    String.raw`([（(])${gap}${opening}${gap}(?:\$(?:\\(?:mathrm|mathit|mathbf)\{)?)?([A-Da-dＡ-Ｄａ-ｄ]{1,4})(?:\}\$|\$)?${gap}${closing}${gap}([）)])`, "gi",
  );
  const matches = [...stem.matchAll(pattern)];
  for (const match of matches.reverse()) {
    const letters = match[2].normalize("NFKC").toUpperCase();
    if (new Set(letters).size !== letters.length) continue;
    if (type === "single" && letters.length !== 1) continue;
    // Diagrams are often emitted after the answer parenthesis, even though
    // they are visually floated beside the stem in the original Word file.
    const trailing = stem.slice(match.index! + match[0].length)
      .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
      // A Word diagram's “（第6题）” / “（第10题答）” caption
      // can appear after the answer parentheses in extraction order.
      .replace(/[（(]第\s*\d+\s*题(?:答)?[）)]/g, "");
    if (!/^[\s\u3000.,。．!?！？]*$/.test(trailing)) continue;
    return {
      stem: `${stem.slice(0, match.index!)}${match[1]}    ${match[3]}${stem.slice(match.index! + match[0].length)}`,
      answer: letters,
    };
  }
  // Only inspect a complete trailing math fragment, never a parenthesis
  // in the middle of an equation or before a later empty answer area.
  const mathTail = /\$([^$\r\n]+)\$([\s\u3000.,。．!?！？]*)$/.exec(stem);
  if (mathTail) {
    const formula = mathTail[1];
    const mathPattern = new RegExp(
      String.raw`((?:\\left\s*)?[（(])${gap}(?:\\(?:mathrm|mathit|mathbf|text)\{)?([A-Da-d]{1,4})\}?${gap}((?:\\right\s*)?[）)])$`,
    );
    const choice = mathPattern.exec(formula);
    if (choice && (/=\s*$/.test(formula.slice(0, choice.index)) ||
      (!choice.index && /(?:是|为|选|填|答案|[=＝])\s*$/.test(stem.slice(0, mathTail.index))))) {
      const letters = choice[2].toUpperCase();
      if (new Set(letters).size === letters.length && (type === "multiple" || letters.length === 1)) {
        return {
          stem: stem.slice(0, mathTail.index) + "$" + formula.slice(0, choice.index)
            + choice[1] + String.raw`\quad ` + choice[3] + "$" + mathTail[2],
          answer: letters,
        };
      }
    }
  }
  return { stem };
}

function escapeAnswerHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function renderKnowledgeInlineAnswers(content: string, answers: string[]): string {
  return content.replace(KNOWLEDGE_BLANK, (match, index: string) => {
    const answer = answers[Number(index) - 1];
    return answer
      ? `<span class="lesson-inline-answer" data-answer-step="${index}">${escapeAnswerHtml(answer)}</span>`
      : match;
  });
}

export function inlineAnswerAnimationOrders(content: string): number[] {
  return [...content.matchAll(/class="lesson-inline-answer" data-answer-step="(\d+)"/g)]
    .map((match) => Number(match[1]))
    .filter((step) => Number.isSafeInteger(step) && step > 0);
}
