import sanitizeHtml from "sanitize-html";

const SAFE_RICH_TEXT_TAGS = sanitizeHtml.defaults.allowedTags.concat([
  "img",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "colgroup", "col",
  "math", "semantics", "annotation",
  "mrow", "mi", "mo", "mn", "ms", "mtext", "mspace",
  "msup", "msub", "msubsup", "mfrac", "msqrt", "mroot",
  "mover", "munder", "munderover", "mtable", "mtr", "mtd",
  "menclose", "mpadded", "mphantom",
]);

export function sanitizeRichText(content: string): string {
  return sanitizeHtml(content, {
    allowedTags: SAFE_RICH_TEXT_TAGS,
    allowedAttributes: {
      "*": ["class", "title", "role", "aria-hidden", "data-latex", "data-answer-index", "data-answer-step", "style"],
      a: ["href", "title", "target", "rel"],
      img: ["src", "alt", "title", "width", "height", "loading"],
      th: ["colspan", "rowspan", "scope"],
      td: ["colspan", "rowspan"],
      col: ["span"],
      math: ["xmlns", "display"],
      annotation: ["encoding"],
    },
    allowedStyles: {
      "*": {
        "font-family": [/^[^;{}<>]{1,120}$/],
        "font-size": [/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/],
        "font-weight": [/^(?:normal|bold|[1-9]00)$/],
        "font-style": [/^(?:normal|italic|oblique)$/],
        "text-decoration": [/^(?:none|underline|line-through)$/],
        color: [/^(?:#[0-9a-f]{3,8}|rgba?\([^;{}<>]+\)|hsla?\([^;{}<>]+\)|[a-z]+)$/i],
        "background-color": [/^(?:#[0-9a-f]{3,8}|rgba?\([^;{}<>]+\)|hsla?\([^;{}<>]+\)|[a-z]+)$/i],
        "text-align": [/^(?:left|center|right|justify)$/],
        "vertical-align": [/^(?:top|middle|bottom)$/],
        width: [/^\d+(?:\.\d+)?%$/],
        height: [/^\d+(?:\.\d+)?%$/],
      },
    },
    allowedSchemes: ["http", "https", "data"],
    allowedSchemesByTag: {
      img: ["http", "https", "data"],
    },
    allowProtocolRelative: false,
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer" }),
      img: sanitizeHtml.simpleTransform("img", { loading: "lazy" }),
    },
  });
}

export function protectMathAnglesForHtmlParsing(content: string): string {
  return content.replace(
    /\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g,
    (_match, blockLatex: string | undefined, inlineLatex: string | undefined) => {
      const latex = blockLatex ?? inlineLatex ?? "";
      const protectedLatex = latex.replace(/</g, "&lt;").replace(/>/g, "&gt;");
      return blockLatex !== undefined
        ? `$$${protectedLatex}$$`
        : `$${protectedLatex}$`;
    },
  );
}

export function containsHtmlTag(content: string): boolean {
  return /<[a-z][\s\S]*?>/i.test(content);
}
