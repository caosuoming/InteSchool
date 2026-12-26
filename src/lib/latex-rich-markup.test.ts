import { describe, expect, it } from "vitest";
import { stripRichMarkupForLatex, stripRichMarkupInFormulas } from "./latex-rich-markup";

describe("stripRichMarkupForLatex", () => {
  it("reduces decomposed math-variable markup to plain LaTeX", () => {
    expect(stripRichMarkupForLatex('<i class="math-variable">x</i>=0')).toBe("x=0");
    expect(stripRichMarkupForLatex("<i class='math-variable'>y</i>=2")).toBe("y=2");
    expect(stripRichMarkupForLatex('<i class="math-vector">n</i>\\cdot')).toBe("n\\cdot");
    expect(stripRichMarkupForLatex('<i class="math-vector math-vector-zero">0</i>')).toBe("0");
  });

  it("converts script tags into LaTeX scripts", () => {
    expect(stripRichMarkupForLatex("<sub>2</sub>")).toBe("_{2}");
    expect(stripRichMarkupForLatex("<sup>2</sup>")).toBe("^{2}");
    expect(stripRichMarkupForLatex('<sub><i class="math-variable">n</i></sub>')).toBe("_{n}");
    expect(stripRichMarkupForLatex("<sup><sub>1</sub></sup>")).toBe("^{_{1}}");
  });

  it("drops formatting wrappers while keeping their text", () => {
    expect(stripRichMarkupForLatex("<u>x</u>")).toBe("x");
    expect(stripRichMarkupForLatex('<span class="katex-formula">x</span>')).toBe("x");
    expect(stripRichMarkupForLatex("<b>x</b><em>y</em>")).toBe("xy");
  });

  it("keeps inequality signs that are not paired tags", () => {
    expect(stripRichMarkupForLatex("0<i<3")).toBe("0<i<3");
    expect(stripRichMarkupForLatex("a<b>c")).toBe("a<b>c");
    expect(stripRichMarkupForLatex("x<i")).toBe("x<i");
    expect(stripRichMarkupForLatex("<i")).toBe("<i");
    expect(stripRichMarkupForLatex("a < b \\le c")).toBe("a < b \\le c");
  });

  it("leaves tag-free LaTeX untouched", () => {
    const source = String.raw`\left\{\begin{matrix} x=0 \\ y=2 \end{matrix}\right.`;
    expect(stripRichMarkupForLatex(source)).toBe(source);
  });
});

describe("stripRichMarkupInFormulas", () => {
  it("cleans markup inside dollar-delimited formulas only", () => {
    expect(stripRichMarkupInFormulas('$<i class="math-variable">x</i>=0$')).toBe("$x=0$");
    expect(stripRichMarkupInFormulas('$$<i class="math-variable">x</i>=0$$')).toBe("$$x=0$$");
    expect(stripRichMarkupInFormulas('\\(<i class="math-variable">x</i>=0\\)')).toBe("\\(x=0\\)");
    expect(stripRichMarkupInFormulas('\\[<i class="math-variable">x</i>=0\\]')).toBe("\\[x=0\\]");
  });

  it("keeps rich markup outside formulas intact", () => {
    const source = '<i class="math-variable">x</i> 与 $y=1$';
    expect(stripRichMarkupInFormulas(source)).toBe(source);
  });

  it("keeps non-tag inequalities inside formulas intact", () => {
    expect(stripRichMarkupInFormulas("$0<i<3$")).toBe("$0<i<3$");
  });
});

describe("verbatim blocks", () => {
  it("keeps code and pre blocks untouched", () => {
    const source = '<code>$<i class="math-variable">x</i>$</code> 与 $<i class="math-variable">y</i>$';
    expect(stripRichMarkupInFormulas(source))
      .toBe('<code>$<i class="math-variable">x</i>$</code> 与 $y$');
  });
});
