import { describe, expect, it } from "vitest";
import { renderExtractText } from "./extract-text-renderer";

function asElement(html: string): HTMLDivElement {
  const container = document.createElement("div");
  container.innerHTML = html;
  return container;
}

describe("extract text renderer", () => {
  it("renders the formerly red set-builder expressions from issue 1540", () => {
    const source = String.raw`已知集合 $A=\left\{x\left|-1\leq x<3\right \right\}$，求交集。`;
    const container = asElement(renderExtractText(source, [], false));
    expect(container.querySelector(".katex-error")).toBeNull();
    expect(container.querySelector(".katex")).not.toBeNull();
    expect(container.querySelector(".katex-html")?.textContent).not.toContain(String.raw`\right`);
  });

  it("renders unmarked cases in the extraction review without exposing LaTeX commands", () => {
    const container = asElement(renderExtractText(
      String.raw`解得\begin{cases}x=4, y=3\end{cases}。`,
      [], false,
    ));

    expect(container.querySelectorAll(".formula-inline")).toHaveLength(1);
    expect(container.querySelector(".katex-error")).toBeNull();
    expect(container.querySelector(".katex-html")?.textContent).not.toContain(String.raw`\begin{cases}`);
  });

  it("renders double-escaped formulas in highlighted knowledge text", () => {
    const html = renderExtractText(
      "核心结论：若 &amp;dollar;x\\neq 0&amp;dollar;，则 &dollar;\\Delta > 0&dollar;。",
      ["核心结论"],
      true,
    );
    const container = asElement(html);

    expect(container.querySelectorAll(".formula-inline")).toHaveLength(2);
    expect(container.querySelectorAll(".katex")).toHaveLength(2);
    expect(container.querySelector(".bg-ink-700")).toHaveTextContent(
      "核心结论",
    );
    expect(container.textContent).toContain("x≠0");
    expect(container.textContent).toContain("Δ>0");
    expect(html).not.toContain("$x");
  });

  it("keeps inline formulas on the surrounding text baseline", () => {
    const html = renderExtractText("如图，$P-ABCD$ 中", [], false);
    const formula = asElement(html).querySelector<HTMLElement>(".formula-inline");

    expect(formula).not.toBeNull();
    expect(formula?.style.verticalAlign).toBe("0");
  });

  it("renders extracted sequence answers and underlined superscripts without exposing tags", () => {
    const source = '若 $m+n=p+q$，则<u>$a$</u><u><sub>$m$</sub></u>'
      + '<u>$a$<sub>$n$</sub>=$a$<sub>$p$</sub>$a$<sub>$q$</sub></u>，'
      + '公比为<u>$q$</u><u><sup>$m$</sup></u>，递<u>增</u>。';
    const container = asElement(renderExtractText(source));
    expect(container.querySelectorAll("u")).toHaveLength(6);
    expect(container.querySelector("u sub .katex")).not.toBeNull();
    expect(container.querySelector("u sup .katex")).not.toBeNull();
    expect(container.querySelector(".katex-error")).toBeNull();
    expect(container.textContent).not.toMatch(/<\/?(?:u|sub|sup)>/);
  });

  it.each([
    '<span class="knowledge-answer-blank" data-answer-index="1">____</span>',
    '&lt;span class=&quot;knowledge-answer-blank&quot; data-answer-index=&quot;1&quot;&gt;____&lt;/span&gt;',
  ])("renders knowledge blanks rather than their markup: %s", (blank) => {
    const container = asElement(renderExtractText(
      '等比数列：从第' + blank + '项起，公比 $q\\ne0$。',
      ["等比数列"], true,
    ));
    expect(container.querySelector(".knowledge-answer-blank")).toHaveAttribute("data-answer-index", "1");
    expect(container.querySelector(".knowledge-answer-blank")).toHaveTextContent("____");
    expect(container.querySelector(".bg-ink-700")).toHaveTextContent("等比数列");
    expect(container.querySelector(".formula-inline .katex")).not.toBeNull();
    expect(container.textContent).not.toContain("<span");
  });

  it("sanitizes markup inside underlined answers", () => {
    const container = asElement(renderExtractText('<u>答案<script>alert(1)</script><img src="x" onerror="alert(1)"></u>'));
    expect(container.querySelector("u")).not.toBeNull();
    expect(container.querySelector("script, [onerror]")).toBeNull();
  });

  it("preserves extracted superscript and subscript markup", () => {
    const html = renderExtractText("a<sub>n</sub><sup>2</sup>+1", [], false);
    const container = asElement(html);

    expect(container.querySelector("sub")).toHaveTextContent("n");
    expect(container.querySelector("sup")).toHaveTextContent("2");
    expect(container.textContent).toBe("an2+1");
  });

  it("preserves extracted Times New Roman italic math-variable markers", () => {
    const html = renderExtractText(
      '<i class="math-variable">a</i><sub><i class="math-variable">n</i></sub>=1',
      [],
      false,
    );
    const container = asElement(html);

    expect(container.querySelectorAll(".math-variable")).toHaveLength(2);
    expect(container.querySelector(".math-variable")).toHaveTextContent("a");
    expect(container.querySelector("sub .math-variable")).toHaveTextContent("n");
    expect(container.textContent).toBe("an=1");
  });

  it("preserves extracted bold italic print-vector markers", () => {
    const html = renderExtractText(
      '向量 <i class="math-vector">a</i> 与 <i class="math-vector">b</i>，A. '
        + '<i class="math-vector">a</i>+<i class="math-vector">b</i>',
      [],
      false,
    );
    const container = asElement(html);

    expect(container.querySelectorAll("i.math-vector")).toHaveLength(4);
    expect(container.querySelector("i.math-vector")).toHaveTextContent("a");
    expect(container.textContent).toBe("向量 a 与 b，A. a+b");
    expect(html).not.toContain("&lt;i");
  });

  it.each([
    '<i class="math-vector math-vector-zero">0</i>',
    '&lt;i class=&quot;math-vector math-vector-zero&quot;&gt;0&lt;/i&gt;',
  ])("preserves extracted zero-vector markers from %s", (zeroVector) => {
    const html = renderExtractText(`零向量 ${zeroVector} 与任意向量共线`, [], false);
    const container = asElement(html);
    const zero = container.querySelector("i.math-vector-zero");

    expect(zero).toHaveClass("math-vector", "math-vector-zero");
    expect(zero).toHaveTextContent("0");
    expect(container.textContent).toBe("零向量 0 与任意向量共线");
    expect(html).not.toContain("&lt;i");
  });

  it("renders safe markdown images and leaves unsafe sources as text", () => {
    const html = renderExtractText(
      "![示意图](https://example.com/figure.png)\n![危险](javascript:alert(1))",
      [],
      false,
    );
    const container = asElement(html);

    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "https://example.com/figure.png",
    );
    expect(container.textContent).toContain("![危险](javascript:alert(1))");
  });

  it("uses the Word layout size for ordinary document images", () => {
    const html = renderExtractText(
      "![示意图](/api/files/file-1/assets/rId6?officeWidth=320.00&officeHeight=180.00)",
      [],
      false,
    );
    const image = asElement(html).querySelector("img");

    expect(image).toHaveAttribute("data-office-width", "320");
    expect(image).toHaveAttribute("data-office-height", "180");
    expect(image).toHaveClass("office-document-image", "inline-block");
    expect(image).toHaveStyle({
      width: "320px",
      maxWidth: "100%",
      height: "auto",
      aspectRatio: "320/180",
      objectFit: "contain",
    });
  });

  it("preserves the Office metafile marker for extraction review conversion", () => {
    const html = renderExtractText(
      "![公式](/api/files/file-1/assets/rId5?officeMetafile=wmf)",
      [],
      false,
    );
    const image = asElement(html).querySelector("img");

    expect(image).toHaveAttribute("data-office-metafile", "wmf");
    expect(image).toHaveAttribute(
      "src",
      "/api/files/file-1/assets/rId5?officeMetafile=wmf",
    );
  });

  it("uses the Word layout size for legacy formula previews", () => {
    const html = renderExtractText(
      "![公式](/api/files/file-1/assets/rId5?officeMetafile=wmf&officeWidth=96.00&officeHeight=24.00)",
      [],
      false,
    );
    const image = asElement(html).querySelector("img");

    expect(image).toHaveAttribute("data-office-metafile", "wmf");
    expect(image).toHaveAttribute("data-office-width", "96");
    expect(image).toHaveAttribute("data-office-height", "24");
    expect(image).toHaveStyle({
      width: "96px",
      maxWidth: "100%",
      height: "auto",
      aspectRatio: "96/24",
      objectFit: "contain",
    });
    expect(image).toHaveClass("office-metafile-image", "inline-block");
    expect(image).not.toHaveClass("border");
  });

  it("renders preserved tables with formulas and safe spans", () => {
    const html = renderExtractText(
      '<table class="document-table"><tbody>'
        + '<tr><td rowspan="2">X</td><td>0</td><td>1</td></tr>'
        + '<tr><td>$k(1-\\alpha)^2$</td><td>$k\\alpha$</td></tr>'
        + '</tbody></table>',
      [],
      false,
    );
    const container = asElement(html);

    expect(container.querySelector("table.document-table")).not.toBeNull();
    expect(container.querySelector("td[rowspan='2']")).toHaveTextContent("X");
    expect(container.querySelectorAll(".katex")).toHaveLength(2);
    expect(container.textContent).not.toContain("<table");
  });

  it("escapes decoded HTML and handles empty input and formulas", () => {
    expect(renderExtractText("")).toBe("");

    const html = renderExtractText(
      "&lt;script&gt;bad()&lt;/script&gt; $$",
      [],
      false,
    );
    const container = asElement(html);

    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toBe("<script>bad()</script> ");
  });

  it("keeps unmatched formula delimiters as plain text", () => {
    const html = renderExtractText("普通文本 $x+1", [], true);
    expect(asElement(html).textContent).toBe("普通文本 $x+1");
  });

  it("repairs legacy curve labels in stored extraction text", () => {
    const html = renderExtractText(
      "椭圆 $\\mathbb{C}_1$ 与点 $\\mathbb{Q}$",
      [],
      false,
    );
    const container = asElement(html);

    const formulas = Array.from(container.querySelectorAll(".katex-html")).map(
      (element) => element.textContent?.replace(/\u200b/g, ""),
    );
    expect(formulas).toEqual(["C1", "Q"]);
    expect(container.querySelector(".mathbb")).toBeNull();
  });

  it("renders malformed systems from existing extraction records as formulas", () => {
    const source = String.raw`联立 $\left\begin{cases}
PM: y-y_{1}=-\sqrt{3}(x-x_{1}), \\
QM: y-y_{2}=\sqrt{3}(x-x_{2}),
\end{cases}\right.$。`;
    const container = asElement(renderExtractText(source, [], false));

    expect(container.querySelector(".katex-error")).toBeNull();
    expect(container.querySelector(".katex-html")).not.toBeNull();
    expect(container.textContent).toContain("PM");
    expect(container.textContent).toContain("QM");
  });

  it("renders all three discriminant-system rows without red LaTeX from issue 1845", () => {
    const source = String.raw`则\left\{\begin{matrix} \begin{matrix} \Delta ={(-8m)}^{2}-4\times 12({m}^{2}+4)=16{m}^{2}-192>0 \\ {y}_{1}+{y}_{2}=\frac{8m}{{m}^{2}+4}>0 \end{matrix}\right. \\ {y}_{1}{y}_{2}=\frac{12}{{m}^{2}+4}>0 \end{matrix}，解得`;
    const container = asElement(renderExtractText(source, [], false));
    expect(container.querySelector(".katex-error")).toBeNull();
    expect(container.querySelectorAll(".formula-inline")).toHaveLength(1);
    expect(container.querySelector(".katex-html")?.textContent).toContain("Δ");
    expect(container.querySelector(".katex-html")?.textContent).toContain("12");
    expect(container.querySelector(".katex-error")).toBeNull();
    expect(container.querySelector(".katex-html")?.textContent).not.toContain(String.raw`\begin{matrix}`);
  });

  it("renders stored formulas containing Unicode vertical delimiters", () => {
    const html = renderExtractText(
      "$S=\\left\\{y\\left| y=\\sqrt{{x}^{2}-5}\\right.\\right\\},"
        + "T=\\left\\{x\\in Z\\left∥\\begin{aligned} x-1 \\end{aligned}\\right∥\\neq 1\\right\\}$",
      [],
      false,
    );
    const container = asElement(html);

    expect(container.querySelector(".katex")).not.toBeNull();
    expect(container.querySelector(".katex-error")).toBeNull();
  });

  it("renders bare systems and negated implications in legacy exam solutions", () => {
    const source = String.raw`解得 \begin{cases}b=2\\c=-1\end{cases}。因此 p\overset{}\Rightarrow }q。`;
    const container = asElement(renderExtractText(source, [], false));

    expect(container.querySelectorAll(".formula-inline")).toHaveLength(2);
    expect(container.querySelector(".katex-error")).toBeNull();
    const visibleMath = Array.from(container.querySelectorAll(".katex-html"))
      .map((element) => element.textContent).join(" ");
    expect(visibleMath).not.toContain("\\begin{cases}");
    expect(visibleMath).not.toContain("\\overset");
    expect(visibleMath).toContain("b");
    expect(visibleMath).toContain("q");
  });

  it("renders legacy nested piecewise matrices instead of exposing LaTeX commands", () => {
    const source = String.raw`函数 f(x)=\left\{\begin{matrix}\begin{matrix}-1,&x\leq0\\\log_{2}x-\frac{1}{x},&x>0\end{matrix}\right.\end{matrix} 的零点个数。`;
    const container = asElement(renderExtractText(source, [], false));

    expect(container.querySelector(".formula-inline .katex-html")).not.toBeNull();
    expect(container.querySelector(".katex-error")).toBeNull();
    const visibleMath = container.querySelector(".katex-html")?.textContent || "";
    expect(visibleMath).toContain("log");
    expect(visibleMath).not.toContain("\\begin{matrix}");
  });
});

describe("geography marker emphasis", () => {
  it("highlights every numbered question and marks A–D differently while preserving formulas", () => {
    const html = renderExtractText(
      "读图完成下面小题。\n1. 根据 $x^2$ 判断。\nA. 甲  B. 乙  C. 丙  D. 丁\n2. 下列哪项正确？",
      [], true, true,
    );
    const container = asElement(html);
    expect([...container.querySelectorAll(".geography-label")].map((item) => item.textContent))
      .toEqual(["1.", "A.", "B.", "C.", "D.", "2."]);
    expect(new Set([...container.querySelectorAll(".geography-label")].slice(1, 5)
      .map((item) => item.className.split(" ").at(-1))).size).toBe(4);
    expect(container.querySelectorAll(".katex")).toHaveLength(1);
  });

  it("leaves markup untouched unless geography highlighting is requested", () => {
    expect(asElement(renderExtractText("1. 甲 A. 东", [], true)).querySelector(".geography-label")).toBeNull();
  });
});

describe("issue 1752 math symbol recognition", () => {
  it("renders a bare equation system whose variables carry rich markup", () => {
    const source = String.raw`∴ \left\{\begin{matrix} <i class="math-variable">x</i>=0 \\ <i class="math-variable">y</i>=2 \end{matrix}\right.，解得`;
    const container = asElement(renderExtractText(source, [], false));

    expect(container.querySelector(".katex-error")).toBeNull();
    expect(container.querySelectorAll(".formula-inline")).toHaveLength(1);
    expect(container.querySelector(".katex-html")?.textContent).not.toContain(String.raw`\begin{matrix}`);
    expect(container.textContent).not.toContain("<i");
  });

  it("renders the issue screenshot fragments with markup inside systems", () => {
    const sources = [
      String.raw`∴ \left\{\begin{matrix} <i class="math-variable">x</i>-1=-2\times (\frac{1}{2}-<i class="math-variable">x</i>) \\ <i class="math-variable">y</i>=-2\times (1-<i class="math-variable">y</i>) \\ <i class="math-variable">z</i>=-2\times (1-<i class="math-variable">z</i>) \end{matrix}\right.，解得`,
      String.raw`代入得\left\{\begin{matrix} 2<i class="math-variable">k</i>=\lambda \\ 2+<i class="math-variable">k</i>=2\mu \\ <i class="math-variable">k</i>=-2\lambda-2\mu \end{matrix}\right.`,
    ];

    for (const source of sources) {
      const container = asElement(renderExtractText(source, [], false));
      expect(container.querySelector(".katex-error")).toBeNull();
      expect(container.querySelectorAll(".formula-inline")).toHaveLength(1);
      const visibleMath = container.querySelector(".katex-html")?.textContent || "";
      expect(visibleMath).not.toContain(String.raw`\left\{`);
      expect(visibleMath).not.toContain(String.raw`\begin{matrix}`);
    }
  });

  it("renders dollar-delimited formulas that contain rich markup", () => {
    const container = asElement(renderExtractText(
      String.raw`$\left\{ <i class="math-variable">x</i>=0 \right.$ 与 $<i class="math-variable">y</i><sub>2</sub>=1$`,
      [], false,
    ));

    expect(container.querySelector(".katex-error")).toBeNull();
    expect(container.querySelectorAll(".formula-inline")).toHaveLength(2);
  });

  it("keeps rich markup outside formulas rendered as rich text", () => {
    const container = asElement(renderExtractText(
      '已知 <i class="math-variable">f</i>(<i class="math-variable">x</i>)<sub>1</sub> 的零点。',
      [], false,
    ));

    expect(container.querySelector(".katex-error")).toBeNull();
    expect(container.querySelector("i.math-variable")).not.toBeNull();
    expect(container.querySelector("sub")).not.toBeNull();
  });

  it("does not turn inequalities inside formulas into broken markup", () => {
    const container = asElement(renderExtractText("解得 $0<i<3$，且 $a<b$。", [], false));

    expect(container.querySelector(".katex-error")).toBeNull();
    expect(container.querySelectorAll(".formula-inline")).toHaveLength(2);
  });
});

describe("dollar pairing boundaries", () => {
  it("keeps rich markup that sits between two formulas as rich text", () => {
    const container = asElement(renderExtractText(
      '$x=1$ 与 <i class="math-variable">y</i>，再由 $y=2$ 得',
      [], false,
    ));

    expect(container.querySelectorAll(".formula-inline")).toHaveLength(2);
    expect(container.querySelector("i.math-variable")).not.toBeNull();
    expect(container.querySelector(".katex-error")).toBeNull();
  });

  it("leaves an unpaired dollar as plain text", () => {
    const container = asElement(renderExtractText("价格为 $5，未闭合。", [], false));

    expect(container.querySelectorAll(".formula-inline")).toHaveLength(0);
    expect(container.textContent).toContain("$5");
  });
});
