import { describe, expect, it } from "vitest";
import { containsMathDelimiter, renderMathHtml, serializeMathHtml } from "./math-html";

describe("renderMathHtml", () => {
  it.each([String.raw`{lim}_{x\rightarrow 0}`, String.raw`\lim_{x\rightarrow 0}`, String.raw`\lim\limits_{x\rightarrow 0}`])("stacks imported inline limits below the operator (%s)", (source) => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(`求 $${source} f(x)$。`);
    const formula = container.querySelector<HTMLElement>(".katex-formula");
    expect(formula?.dataset.latex).toBe(String.raw`\lim\limits_{x\rightarrow 0} f(x)`);
    expect(formula?.querySelector(".op-limits")).not.toBeNull();
    expect(formula?.querySelector(".katex-error")).toBeNull();
  });

  it("renders math systems missing dollar delimiters in old decomposition records", () => {
    const source = String.raw`得\begin{cases}x-y-z=0 2x-z=0\end{cases}，取\begin{cases}x=1\\y=-1\end{cases}`;
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(source);
    const formulas = container.querySelectorAll<HTMLElement>(".katex-formula");

    expect(formulas).toHaveLength(2);
    expect(formulas[0].dataset.latex).toBe(String.raw`\begin{cases}x-y-z=0\\2x-z=0\end{cases}`);
    expect(formulas[1].dataset.latex).toBe(String.raw`\begin{cases}x=1\\y=-1\end{cases}`);
    expect(container.textContent).not.toContain(String.raw`\begin{cases}`);
    expect(container.querySelector(".katex-error")).toBeNull();
    expect(serializeMathHtml(container.innerHTML)).toContain(String.raw`$\begin{cases}`);
  });

  it("renders multiline systems with a legacy missing left delimiter", () => {
    const source = String.raw`联立 $\left\begin{cases}x=1\\y=2\end{cases}\right.$。`;
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(source);

    expect(container.querySelector(".katex-error")).toBeNull();
    expect(container.querySelector(".katex-formula[data-latex]")).toHaveAttribute(
      "data-latex", String.raw`\begin{cases}x=1\\y=2\end{cases}`,
    );
  });
  it("renders historical superscript-arrow single-letter vectors with a centered arrow", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml("已知向量 ${a}^{\\rightarrow }$ 与 ${b}^{→}$。");
    const formulas = Array.from(container.querySelectorAll<HTMLElement>(".katex-formula"));
    expect(formulas.map((formula) => formula.dataset.latex)).toEqual([
      String.raw`\vec{a}`,
      String.raw`\vec{b}`,
    ]);
    expect(formulas.every((formula) => formula.querySelector(".katex-accent"))).toBe(true);
    expect(container.querySelector(".katex-error")).toBeNull();
  });

  it("renders inline formulas in plain question text", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml("已知 $x^2+y^2=1$，求 $x+y$。");

    const formulas = container.querySelectorAll<HTMLElement>(".katex-formula");
    expect(formulas).toHaveLength(2);
    expect(formulas[0].dataset.latex).toBe("x^2+y^2=1");
    expect(formulas[1].dataset.latex).toBe("x+y");
    expect(container.textContent).not.toContain("$");
  });

  it("renders imported plain geometry notation as Times-style math variables", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      "圆C与直线相交于A,B两点，且|AB|=6，圆的方程(x-2)^2+(y-3)^2=1。",
    );
    const formulas = Array.from(container.querySelectorAll<HTMLElement>(".katex-formula"));
    expect(formulas.map((formula) => formula.dataset.latex)).toEqual([
      "C", "A,B", "|AB|=6", "(x-2)^2+(y-3)^2=1",
    ]);
    expect(formulas.every((formula) => formula.querySelector(".katex .mathnormal")))
      .toBe(true);
    expect(container.querySelector(".katex-error")).toBeNull();
  });

  it("preserves rich HTML while rendering formulas in its text nodes", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml("<p><strong>计算</strong> $\\frac{1}{2}$。</p>");

    expect(container.querySelector("strong")).toHaveTextContent("计算");
    expect(container.querySelector(".katex-formula")).toHaveAttribute(
      "data-latex",
      "\\frac{1}{2}",
    );
  });

  it("renders comparison formulas beside structured math-variable markup", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      '若$0<a<{e}^{3}$，关于<i class="math-variable">x</i>的方程$g(x)=\\frac{a}{x}$恰有三个不等实根${x}_{1}$，${x}_{2}$，${x}_{3}$，其中${x}_{1}<{x}_{2}<{x}_{3}$。',
    );

    expect(container.querySelector("i.math-variable")).toHaveTextContent("x");
    expect(
      Array.from(container.querySelectorAll<HTMLElement>(".katex-formula")).map(
        (formula) => formula.dataset.latex,
      ),
    ).toEqual([
      "0<a<{e}^{3}",
      "g(x)=\\frac{a}{x}",
      "{x}_{1}",
      "{x}_{2}",
      "{x}_{3}",
      "{x}_{1}<{x}_{2}<{x}_{3}",
    ]);
    expect(container.textContent).not.toContain("\\frac");
    expect(container.textContent).not.toContain("$");
  });

  it("restores trusted math-variable markup escaped inside document tables", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      '<table class="document-table"><tbody><tr><td>月份序号&lt;i class=&quot;math-variable&quot;&gt;x&lt;/i&gt;</td><td>1</td></tr></tbody></table>',
    );

    const firstCell = container.querySelector("td");
    expect(firstCell).toHaveTextContent("月份序号x");
    expect(firstCell?.querySelector("i.math-variable")).toHaveTextContent("x");
    expect(firstCell?.textContent).not.toContain("<i");
  });

  it("restores trusted print-vector markup escaped inside rich text", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      '向量 &lt;i class=&quot;math-vector&quot;&gt;a&lt;/i&gt; 与 '
        + '&lt;i class=&quot;math-vector&quot;&gt;b&lt;/i&gt;',
    );

    expect(container.querySelectorAll("i.math-vector")).toHaveLength(2);
    expect(container.textContent).toBe("向量 a 与 b");
  });

  it("restores the upright zero-vector marker escaped inside rich text", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      '零向量 &lt;i class=&quot;math-vector math-vector-zero&quot;&gt;0&lt;/i&gt;',
    );

    const zero = container.querySelector("i.math-vector-zero");
    expect(zero).toHaveTextContent("0");
    expect(zero).toHaveClass("math-vector", "math-vector-zero");
    expect(container.textContent).toBe("零向量 0");
  });

  it("restores escaped Word underline runs and lesson answer placeholders", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      '性质：a&gt;b &lt;u&gt;a&lt;/u&gt;+&lt;u&gt;b&lt;/u&gt;，'
      + '&lt;span class=&quot;knowledge-answer-blank&quot; data-answer-index=&quot;3&quot;&gt;____&lt;/span&gt;',
    );
    expect(container.querySelectorAll("u")).toHaveLength(2);
    expect(container.querySelector(".knowledge-answer-blank")).toHaveAttribute("data-answer-index", "3");
    expect(container.textContent).not.toContain("<u>");
    expect(container.textContent).not.toContain("<span");
  });

  it("does not revive arbitrary escaped HTML", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml('&lt;script&gt;alert(1)&lt;/script&gt; &lt;u onclick=&quot;bad()&quot;&gt;X&lt;/u&gt;');
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("u")).toBeNull();
  });

  it("does not render formulas that are already KaTeX markup", () => {
    const existing = '<span class="katex-formula" data-latex="x"><span class="katex">$x$</span></span>';
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(existing);

    expect(container.querySelectorAll(".katex-formula")).toHaveLength(1);
    expect(container.querySelectorAll(".katex")).toHaveLength(1);
  });

  it("supports block formulas and escaped dollar signs", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml("费用为 \\$5，且 $$x=1$$。");

    expect(container.textContent).toContain("费用为 $5");
    expect(container.querySelector(".katex-formula-block")).toHaveAttribute("data-latex", "x=1");
    expect(container.querySelector(".katex-formula-block")?.tagName).toBe("SPAN");
  });

  it("repairs a trailing formula with a missing closing delimiter", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      "由 $f(x)>0$ 及减函数得 $x\\left(x-1\\right)<2\\Rightarrow {x}^{2}-x-2<0\\Rightarrow -1<x<2",
    );

    expect(container).toHaveTextContent("及减函数得");
    const formulas = container.querySelectorAll(".katex-formula");
    expect(formulas).toHaveLength(2);
    expect(formulas[1]).toHaveAttribute(
      "data-latex",
      "x\\left(x-1\\right)<2\\Rightarrow {x}^{2}-x-2<0\\Rightarrow -1<x<2",
    );
    expect(container.textContent).not.toContain("\\Rightarrow");
  });

  it("does not treat an unmatched currency marker as a formula", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml("资料费为 $5");

    expect(container.querySelector(".katex-formula")).toBeNull();
    expect(container).toHaveTextContent("资料费为 $5");
  });

  it("keeps angle brackets in plain text instead of treating them as HTML", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml("当 a < b 时，$a-b<0$。");

    expect(container.textContent).toContain("当 a < b 时");
    expect(container.querySelector(".katex-formula")).toHaveAttribute("data-latex", "a-b<0");
  });

  it("preserves safe question images", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      '<p>观察下图：</p><img src="/api/files/file-1/assets/figure.png" alt="函数图像">',
    );

    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "/api/files/file-1/assets/figure.png",
    );
    expect(container.querySelector("img")).toHaveAttribute("alt", "函数图像");
    expect(container.querySelector("img")).toHaveAttribute("loading", "lazy");
    expect(container.querySelector("img")).toHaveStyle({ border: "0px" });
  });

  it("renders document-extraction markdown images", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      "观察下图：\n![文档图片](/api/files/file-1/assets/rId7?officeWidth=320&officeHeight=180)",
    );

    expect(container).toHaveTextContent("观察下图");
    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "/api/files/file-1/assets/rId7?officeWidth=320&officeHeight=180",
    );
    expect(container.querySelector("img")).toHaveAttribute("alt", "文档图片");
    expect(container.querySelector("img")).toHaveAttribute("loading", "lazy");
    expect(container.querySelector("img")).toHaveStyle({
      width: "320px",
      maxWidth: "100%",
      height: "auto",
      aspectRatio: "320/180",
      objectFit: "contain",
    });
  });

  it("restores document image dimensions in stored rich HTML", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      '<img src="/api/files/file-1/assets/rId8?officeWidth=240&officeHeight=135" alt="几何图">',
    );

    expect(container.querySelector("img")).toHaveStyle({
      width: "240px",
      maxWidth: "100%",
      height: "auto",
      aspectRatio: "240/135",
    });
  });

  it("leaves unsafe markdown image sources as text", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml("![危险图片](javascript:alert(1))");

    expect(container.querySelector("img")).toBeNull();
    expect(container).toHaveTextContent("![危险图片](javascript:alert(1))");
  });

  it("preserves safe PPT text styles while removing unsupported inline CSS", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      '<div style="text-align:center;background-image:url(javascript:alert(1))"><span style="font-family:Microsoft YaHei;font-size:24pt;font-weight:bold;color:#ff0000;position:fixed">课件文字</span></div>',
    );

    expect(container.querySelector("div")).toHaveStyle({ textAlign: "center" });
    expect(container.querySelector("div")?.getAttribute("style") || "").not.toContain("background-image");
    expect(container.querySelector("span")).toHaveStyle({
      fontFamily: "Microsoft YaHei",
      fontSize: "24pt",
      fontWeight: "bold",
      color: "rgb(255, 0, 0)",
    });
    expect(container.querySelector("span")?.getAttribute("style") || "").not.toContain("position");
  });

  it("keeps imported PPT table layout styles while sanitizing unsafe CSS", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      '<table class="ppt-import-table"><colgroup><col style="width:40%"><col style="width:60%"></colgroup><tbody><tr style="height:100%"><td style="background-color:#fff2cc;vertical-align:middle;background-image:url(javascript:alert(1))">单元格 $x^2$</td></tr></tbody></table>',
    );

    expect(container.querySelectorAll("col")).toHaveLength(2);
    expect(container.querySelector("col")?.getAttribute("style")).toContain("width:40%");
    expect(container.querySelector("tr")?.getAttribute("style")).toContain("height:100%");
    const cell = container.querySelector("td");
    expect(cell).toHaveStyle({
      backgroundColor: "rgb(255, 242, 204)",
      verticalAlign: "middle",
    });
    expect(cell?.getAttribute("style") || "").not.toContain("background-image");
    expect(cell?.querySelector(".katex-formula")).toHaveAttribute("data-latex", "x^2");
  });

  it("removes executable rich-text content", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      '<img src="javascript:alert(1)" onerror="alert(2)"><script>alert(3)</script><p onclick="alert(4)">安全文本</p>',
    );

    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).not.toHaveAttribute("src");
    expect(container.querySelector("img")).not.toHaveAttribute("onerror");
    expect(container.querySelector("p")).not.toHaveAttribute("onclick");
    expect(container).toHaveTextContent("安全文本");
  });
  it("renders legacy plain equations as canonical formulas", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      "若直线l₁:ax+(1-a)y=3与l₂:(a-1)x+(2a+3)y=2互相垂直。",
    );

    expect(
      Array.from(container.querySelectorAll<HTMLElement>(".katex-formula")).map(
        (formula) => formula.dataset.latex,
      ),
    ).toEqual([
      "l_{1}:ax+(1-a)y=3",
      "l_{2}:(a-1)x+(2a+3)y=2",
    ]);
    expect(container.textContent).not.toContain("l₁:ax");
  });

});

describe("containsMathDelimiter", () => {
  it("recognizes formulas but ignores escaped dollar signs", () => {
    expect(containsMathDelimiter("$x$")).toBe(true);
    expect(containsMathDelimiter("价格为 \\$5")).toBe(false);
  });
});

describe("serializeMathHtml", () => {
  it("restores editable inline and block formulas to dollar-delimited LaTeX", () => {
    const rendered = renderMathHtml(
      "集合 $\\{x\\mid 0\\le x<5\\}$<br>结论：$$A\\cap B$$",
    );

    expect(serializeMathHtml(rendered)).toBe(
      "集合 $\\{x\\mid 0\\le x<5\\}$<br>结论：$$A\\cap B$$",
    );
  });

  it("preserves surrounding rich text while removing expanded KaTeX markup", () => {
    const rendered = renderMathHtml("<strong>已知</strong> $x^2=1$");
    const serialized = serializeMathHtml(rendered);

    expect(serialized).toBe("<strong>已知</strong> $x^2=1$");
    expect(serialized).not.toContain("class=\"katex\"");
  });
});

describe("proper subset rendering", () => {
  it("renders raw proper-subset symbols in question content", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml("<p>若 B⊊A，则 B 是 A 的真子集。</p>");

    expect(container.querySelector(".katex-formula")).toHaveAttribute(
      "data-latex",
      "B\\subsetneq A",
    );
  });
});

describe("rich markup inside formulas (issue 1752)", () => {
  it("renders formulas whose variables still carry decomposed markup", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml(
      '解得 $\\left\\{\\begin{matrix} <i class="math-variable">x</i>=0 \\\\ <i class="math-variable">y</i>=2 \\end{matrix}\\right.$，',
    );

    expect(container.querySelector(".katex-error")).toBeNull();
    expect(container.querySelectorAll(".katex-formula")).toHaveLength(1);
    expect(container.querySelector<HTMLElement>(".katex-formula")?.dataset.latex)
      .toBe(String.raw`\left\{\begin{matrix} x=0 \\ y=2 \end{matrix}\right.`);
  });

  it("keeps rich markup outside formulas as rich text", () => {
    const container = document.createElement("div");
    container.innerHTML = renderMathHtml('<p>已知 <i class="math-variable">f</i>(<i class="math-variable">x</i>) 的零点。</p>');

    expect(container.querySelector("i.math-variable")).not.toBeNull();
    expect(container.querySelector(".katex-error")).toBeNull();
  });
});
