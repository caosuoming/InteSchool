import { describe, expect, it } from "vitest";
import { ommlToLatex } from "./omml-to-latex";

const MATH_NS = "http://schemas.openxmlformats.org/officeDocument/2006/math";

function mathRun(text: string): string {
  return `<m:oMath xmlns:m="${MATH_NS}"><m:r><m:t>${text}</m:t></m:r></m:oMath>`;
}

function piecewiseFunction(endCharacter = "."): string {
  return `
    <m:oMath xmlns:m="${MATH_NS}">
      <m:r><m:t>f(x)=</m:t></m:r>
      <m:d>
        <m:dPr>
          <m:begChr m:val="{"/>
          <m:endChr m:val="${endCharacter}"/>
        </m:dPr>
        <m:e>
          <m:m>
            <m:mPr>
              <m:mcs>
                <m:mc/><m:mc/>
              </m:mcs>
            </m:mPr>
            <m:mr>
              <m:e><m:r><m:t>x+1</m:t></m:r></m:e>
              <m:e><m:r><m:t>x≥0</m:t></m:r></m:e>
            </m:mr>
            <m:mr>
              <m:e><m:r><m:t>x-1</m:t></m:r></m:e>
              <m:e><m:r><m:t>x&lt;0</m:t></m:r></m:e>
            </m:mr>
          </m:m>
        </m:e>
      </m:d>
    </m:oMath>
  `;
}

function piecewiseFunctionWithLiteralBrace(): string {
  return `
    <m:oMath xmlns:m="${MATH_NS}">
      <m:r><m:t>sgn(x)=</m:t></m:r>
      <m:r><m:t>{</m:t></m:r>
      <m:m>
        <m:mPr>
          <m:mcs>
            <m:mc/><m:mc/>
          </m:mcs>
        </m:mPr>
        <m:mr>
          <m:e><m:r><m:t>1,</m:t></m:r></m:e>
          <m:e><m:r><m:t>x&gt;0</m:t></m:r></m:e>
        </m:mr>
        <m:mr>
          <m:e><m:r><m:t>0,</m:t></m:r></m:e>
          <m:e><m:r><m:t>x=0</m:t></m:r></m:e>
        </m:mr>
        <m:mr>
          <m:e><m:r><m:t>-1,</m:t></m:r></m:e>
          <m:e><m:r><m:t>x&lt;0</m:t></m:r></m:e>
        </m:mr>
      </m:m>
    </m:oMath>
  `;
}

function determinantWithSubscripts(): string {
  return `
    <m:oMath xmlns:m="${MATH_NS}">
      <m:r><m:t>|</m:t></m:r>
      <m:m>
        <m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val="2"/></m:mcPr></m:mc></m:mcs></m:mPr>
        <m:mr>
          <m:e>
            <m:r><m:t>4</m:t></m:r>
            <m:sSub>
              <m:e><m:r><m:t>a</m:t></m:r></m:e>
              <m:sub><m:r><m:t>5</m:t></m:r></m:sub>
            </m:sSub>
          </m:e>
          <m:e><m:r><m:t>1</m:t></m:r></m:e>
        </m:mr>
        <m:mr>
          <m:e>
            <m:sSub>
              <m:e><m:r><m:t>a</m:t></m:r></m:e>
              <m:sub><m:r><m:t>3</m:t></m:r></m:sub>
            </m:sSub>
          </m:e>
          <m:e><m:r><m:t>1</m:t></m:r></m:e>
        </m:mr>
      </m:m>
      <m:r><m:t>|=0</m:t></m:r>
    </m:oMath>
  `;
}

function vectorEquationSystem(): string {
  return `
    <m:oMath xmlns:m="${MATH_NS}">
      <m:eqArr>
        <m:e>
          <m:acc>
            <m:accPr><m:chr m:val="⃗"/></m:accPr>
            <m:e><m:r><m:t>a</m:t></m:r></m:e>
          </m:acc>
          <m:r><m:t>=</m:t></m:r>
          <m:acc>
            <m:accPr><m:chr m:val="⃗"/></m:accPr>
            <m:e><m:r><m:t>b</m:t></m:r></m:e>
          </m:acc>
        </m:e>
        <m:e>
          <m:acc>
            <m:accPr><m:chr m:val="⃗"/></m:accPr>
            <m:e><m:r><m:t>c</m:t></m:r></m:e>
          </m:acc>
          <m:r><m:t>=0</m:t></m:r>
        </m:e>
      </m:eqArr>
    </m:oMath>
  `;
}

function literalBraceEquationSystem(): string {
  return `
    <m:oMath xmlns:m="${MATH_NS}">
      <m:r><m:t>{</m:t></m:r>
      <m:eqArr>
        <m:e><m:r><m:t>x=1</m:t></m:r></m:e>
        <m:e><m:r><m:t>y=2</m:t></m:r></m:e>
      </m:eqArr>
    </m:oMath>
  `;
}

function delimitedEquationSystem(): string {
  return `
    <m:oMath xmlns:m="${MATH_NS}">
      <m:d>
        <m:dPr>
          <m:begChr m:val="{"/>
          <m:endChr m:val=""/>
        </m:dPr>
        <m:e>
          <m:eqArr>
            <m:e><m:r><m:t>x=1</m:t></m:r></m:e>
            <m:e><m:r><m:t>y=2</m:t></m:r></m:e>
          </m:eqArr>
        </m:e>
      </m:d>
    </m:oMath>
  `;
}

function vectorAngleWithCjkDelimiters(): string {
  return `
    <m:oMath xmlns:m="${MATH_NS}">
      <m:d>
        <m:dPr>
          <m:begChr m:val="〈"/>
          <m:endChr m:val="〉"/>
        </m:dPr>
        <m:e>
          <m:acc>
            <m:accPr><m:chr m:val="⃗"/></m:accPr>
            <m:e><m:r><m:t>AB</m:t></m:r></m:e>
          </m:acc>
          <m:r><m:t>,</m:t></m:r>
          <m:acc>
            <m:accPr><m:chr m:val="⃗"/></m:accPr>
            <m:e><m:r><m:t>AC</m:t></m:r></m:e>
          </m:acc>
        </m:e>
      </m:d>
      <m:r><m:t>=θ</m:t></m:r>
    </m:oMath>
  `;
}

function finiteSum(): string {
  return `
    <m:oMath xmlns:m="${MATH_NS}">
      <m:nary>
        <m:naryPr><m:chr m:val="∑"/></m:naryPr>
        <m:sub><m:r><m:t>i=1</m:t></m:r></m:sub>
        <m:sup><m:r><m:t>n</m:t></m:r></m:sup>
        <m:e>
          <m:sSub>
            <m:e><m:r><m:t>b</m:t></m:r></m:e>
            <m:sub><m:r><m:t>i</m:t></m:r></m:sub>
          </m:sSub>
        </m:e>
      </m:nary>
    </m:oMath>
  `;
}

function intervalWithFragmentedEntries(): string {
  return `
    <m:oMath xmlns:m="${MATH_NS}">
      <m:d>
        <m:dPr>
          <m:begChr m:val="["/>
          <m:sepChr m:val=""/>
          <m:endChr m:val="]"/>
        </m:dPr>
        <m:e><m:r><m:t>−</m:t></m:r></m:e>
        <m:e><m:r><m:t>1</m:t></m:r></m:e>
        <m:e><m:r><m:t>,</m:t></m:r></m:e>
        <m:e>
          <m:f>
            <m:num><m:r><m:t>5</m:t></m:r></m:num>
            <m:den><m:r><m:t>4</m:t></m:r></m:den>
          </m:f>
        </m:e>
      </m:d>
    </m:oMath>
  `;
}

function superscriptWithFraction(): string {
  return `
    <m:oMath xmlns:m="${MATH_NS}">
      <m:sSup>
        <m:e><m:r><m:t>a</m:t></m:r></m:e>
        <m:sup>
          <m:f>
            <m:num><m:r><m:t>3</m:t></m:r></m:num>
            <m:den><m:r><m:t>2</m:t></m:r></m:den>
          </m:f>
        </m:sup>
      </m:sSup>
    </m:oMath>
  `;
}

function nestedRadicalWithoutEmptyDegree(): string {
  return `
    <m:oMath xmlns:m="${MATH_NS}">
      <m:rad>
        <m:radPr><m:degHide m:val="on"/></m:radPr>
        <m:e>
          <m:rad>
            <m:radPr><m:degHide m:val="off"/></m:radPr>
            <m:deg><m:r><m:t>3</m:t></m:r></m:deg>
            <m:e><m:r><m:t>x</m:t></m:r></m:e>
          </m:rad>
        </m:e>
      </m:rad>
    </m:oMath>
  `;
}

function unicodeVerticalDelimiter(delimiter: string): string {
  return `
    <m:oMath xmlns:m="${MATH_NS}">
      <m:d>
        <m:dPr>
          <m:begChr m:val="${delimiter}"/>
          <m:endChr m:val="${delimiter}"/>
        </m:dPr>
        <m:e><m:r><m:t>x-1</m:t></m:r></m:e>
      </m:d>
    </m:oMath>
  `;
}

describe("ommlToLatex", () => {
  it("replaces private-use glyphs with a visible square instead of leaking tofu code points", () => {
    expect(ommlToLatex(mathRun("xyz"))).toBe("x\\square y\\square z");
  });
  it("keeps ordinary Latin set-name letters as ordinary variables", () => {
    expect(ommlToLatex(mathRun("C+Q+N+R+Z"))).toBe("C+Q+N+R+Z");
  });

  it("preserves explicit double-struck Unicode set symbols", () => {
    expect(ommlToLatex(mathRun("ℂ+ℚ+ℕ+ℝ+ℤ"))).toBe(
      "\\mathbb{C}+\\mathbb{Q}+\\mathbb{N}+\\mathbb{R}+\\mathbb{Z}",
    );
  });

  it("does not infer parentheses from matrix column properties", () => {
    const latex = ommlToLatex(piecewiseFunction());

    expect(latex).toContain("\\left\\{");
    expect(latex).not.toContain("\\left\\left\\{");
    expect(latex).toContain("\\begin{matrix}");
    expect(latex).toContain("\\right.");
    expect(latex).not.toContain("pmatrix");
    expect(latex).not.toContain("\\right)");
  });

  it("does not invent a closing parenthesis for a one-sided equation system", () => {
    const withoutEndCharacter = piecewiseFunction().replace(
      '<m:endChr m:val="."/>', "",
    );
    const latex = ommlToLatex(withoutEndCharacter);
    expect(latex).toContain(String.raw`\left\{`);
    expect(latex).toContain(String.raw`\right.`);
    expect(latex).not.toContain(String.raw`\right)`);

    // An explicit right delimiter still carries the author's intent.
    expect(ommlToLatex(piecewiseFunction(")"))).toContain(String.raw`\right)`);
  });

  it("preserves an explicitly empty one-sided delimiter", () => {
    const latex = ommlToLatex(piecewiseFunction(""));

    expect(latex).toContain("\\right.");
    expect(latex).not.toContain("\\right)");
  });

  it("preserves every expression inside a fragmented delimiter", () => {
    expect(ommlToLatex(intervalWithFragmentedEntries())).toBe(
      String.raw`\left[−1,\frac{5}{4}\right]`,
    );
  });

  it("stretches a literal one-sided brace across a following matrix", () => {
    expect(ommlToLatex(piecewiseFunctionWithLiteralBrace())).toBe(
      String.raw`sgn(x)=\left\{\begin{matrix} 1, & x>0 \\ 0, & x=0 \\ -1, & x<0 \end{matrix}\right.`,
    );
  });

  it("keeps nested subscript expressions inside their matrix cells", () => {
    expect(ommlToLatex(determinantWithSubscripts())).toBe(
      String.raw`\left|\begin{matrix} 4{a}_{5} & 1 \\ {a}_{3} & 1 \end{matrix}\right|=0`,
    );
  });

  it("does not turn nested vector operands into extra equation rows", () => {
    expect(ommlToLatex(vectorEquationSystem())).toBe(
      "\\begin{cases}\n\\vec{a}=\\vec{b} \\\\\n\\vec{c}=0\n\\end{cases}",
    );
  });

  it("does not duplicate a literal brace before an equation array", () => {
    expect(ommlToLatex(literalBraceEquationSystem())).toBe(
      String.raw`\begin{cases}
x=1 \\
y=2
\end{cases}`,
    );
  });

  it("does not duplicate a brace around a delimited equation array", () => {
    expect(ommlToLatex(delimitedEquationSystem())).toBe(
      String.raw`\left\{\begin{aligned} x=1 \\ y=2 \end{aligned}\right.`,
    );
  });

  it("normalizes CJK angle delimiters and stretches arrows across point-pair vectors", () => {
    expect(ommlToLatex(vectorAngleWithCjkDelimiters())).toBe(
      String.raw`\left\langle\overrightarrow{AB},\overrightarrow{AC}\right\rangle=\theta`,
    );
  });

  it("keeps finite-sum bounds above and below the operator in inline previews", () => {
    expect(ommlToLatex(finiteSum())).toBe(
      String.raw`\sum\limits_{i=1}^{n} {b}_{i}`,
    );
  });

  it("preserves structured fractions inside superscripts", () => {
    expect(ommlToLatex(superscriptWithFraction())).toBe(
      String.raw`{a}^{\frac{3}{2}}`,
    );
  });

  it("renders standalone checkmarks from Word math as symbols, not incomplete radicals", () => {
    expect(ommlToLatex(mathRun("√"))).toBe(String.raw`\surd`);
    for (const tag of ["sym", "mo"]) {
      expect(ommlToLatex(`<m:oMath xmlns:m="${MATH_NS}"><m:${tag} m:val="surd"/></m:oMath>`))
        .toBe(String.raw`\surd`);
    }
  });

  it("keeps nested radicals scoped to their direct degree elements", () => {
    expect(ommlToLatex(nestedRadicalWithoutEmptyDegree())).toBe(
      String.raw`\sqrt{\sqrt[3]{x}}`,
    );
  });

  it.each(["̄", "̅", "¯", "‾"])(
    "renders Word overbar accent %s as a bar instead of a vector",
    (accent) => {
      expect(ommlToLatex(`
        <m:oMath xmlns:m="${MATH_NS}">
          <m:acc>
            <m:accPr><m:chr m:val="${accent}"/></m:accPr>
            <m:e><m:r><m:t>x</m:t></m:r></m:e>
          </m:acc>
        </m:oMath>
      `)).toBe(String.raw`\bar{x}`);
    },
  );

  it("normalizes Unicode vertical delimiters emitted by Word and MathType", () => {
    expect(ommlToLatex(unicodeVerticalDelimiter("∥"))).toBe(
      String.raw`\left\|x-1\right\|`,
    );
    expect(ommlToLatex(unicodeVerticalDelimiter("∣"))).toBe(
      String.raw`\left|x-1\right|`,
    );
  });

  it.each(["⌒", "⌢", "⏜", "⏠", "͡"])("renders Word arc accent %s as a spanning arc", (accent) => {
    expect(ommlToLatex(`
      <m:oMath xmlns:m="${MATH_NS}">
        <m:acc>
          <m:accPr><m:chr m:val="${accent}"/></m:accPr>
          <m:e><m:r><m:t>AB</m:t></m:r></m:e>
        </m:acc>
      </m:oMath>
    `)).toBe(String.raw`\overgroup{AB}`);
  });

  it("decodes Symbol-font private-use glyphs inside OMML math runs", () => {
    expect(ommlToLatex(`
      <m:oMath xmlns:m="${MATH_NS}" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <m:r><m:t>M</m:t></m:r>
        <m:r><w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol"/></w:rPr><m:t></m:t></m:r>
        <m:r><m:t>Q</m:t></m:r>
      </m:oMath>
    `)).toBe(String.raw`M\subset Q`);
  });

  it.each([
    ["⊊", "B\\subsetneq A"],
    ["⫋", "B\\subsetneqq A"],
  ])("converts strict-subset glyph %s", (symbol, expected) => {
    expect(ommlToLatex(mathRun("B" + symbol + "A"))).toBe(expected);
  });

  it.each([
    ["⇏", String.raw`p\nRightarrow q`],
    ["⇍", String.raw`p\nLeftarrow q`],
    ["⇎", String.raw`p\nLeftrightarrow q`],
  ])("preserves negated implication %s", (symbol, expected) => {
    expect(ommlToLatex(mathRun(`p${symbol}q`))).toBe(expected);
  });

});

describe("Vector arrows from Word lower-limit and accent layouts", () => {
  const f2 = '<m:sSub><m:e><m:r><m:t>F</m:t></m:r></m:e><m:sub><m:r><m:t>2</m:t></m:r></m:sub></m:sSub>';
  const vectorBase = (start: string, end: string) => start === "A"
    ? `<m:r><m:t>${start}</m:t></m:r>${f2}`
    : `${f2}<m:r><m:t>${end}</m:t></m:r>`;

  it.each([
    ["A", "F", String.raw`\overrightarrow{A{F}_{2}}`],
    ["F", "B", String.raw`\overrightarrow{{F}_{2}B}`],
  ])("moves imported lower-limit vector %s%s above both letters", (start, end, expected) => {
    const xml = `<m:oMath xmlns:m="${MATH_NS}"><m:limLow><m:e>${vectorBase(start, end)}</m:e><m:lim><m:r><m:t>→</m:t></m:r></m:lim></m:limLow></m:oMath>`;
    expect(ommlToLatex(xml)).toBe(expected);
  });

  it("normalizes a Word subscript arrow attached to an entire point pair", () => {
    const xml = `<m:oMath xmlns:m="${MATH_NS}"><m:sSub><m:e><m:r><m:t>A</m:t></m:r>${f2}</m:e><m:sub><m:r><m:t>→</m:t></m:r></m:sub></m:sSub></m:oMath>`;
    expect(ommlToLatex(xml)).toBe(String.raw`\overrightarrow{A{F}_{2}}`);
  });

  it("keeps mathematical lower limits intact when they are not vector arrows", () => {
    const xml = `<m:oMath xmlns:m="${MATH_NS}"><m:limLow><m:e><m:r><m:t>lim</m:t></m:r></m:e><m:lim><m:r><m:t>x→0</m:t></m:r></m:lim></m:limLow></m:oMath>`;
    expect(ommlToLatex(xml)).toBe(String.raw`\lim\limits_{x\rightarrow 0}`);
  });

  it.each(["limLow", "sSub"])("keeps the limit expression in a Word function (%s)", (tag) => {
    const indexTag = tag === "limLow" ? "lim" : "sub";
    const xml = `<m:oMath xmlns:m="${MATH_NS}"><m:func><m:fName><m:${tag}><m:e><m:r><m:t>lim</m:t></m:r></m:e><m:${indexTag}><m:r><m:t>x→0</m:t></m:r></m:${indexTag}></m:${tag}></m:fName><m:e><m:r><m:t>f(x)</m:t></m:r></m:e></m:func></m:oMath>`;
    expect(ommlToLatex(xml)).toBe(String.raw`\lim\limits_{x\rightarrow 0} f(x)`);
  });

  it("stretches explicit Word accents across a two-letter subscripted vector", () => {
    const xml = `<m:oMath xmlns:m="${MATH_NS}"><m:acc><m:accPr><m:chr m:val="→"/></m:accPr><m:e><m:r><m:t>A</m:t></m:r>${f2}</m:e></m:acc></m:oMath>`;
    expect(ommlToLatex(xml)).toBe(String.raw`\overrightarrow{A{F}_{2}}`);
  });
});

describe("Word group character vector accents", () => {
  it("places an imported vector arrow above both point letters", () => {
    const xml = `<m:oMath xmlns:m="${MATH_NS}"><m:groupChr><m:groupChrPr><m:chr m:val="→"/><m:pos m:val="bot"/></m:groupChrPr><m:e><m:r><m:t>AE</m:t></m:r></m:e></m:groupChr></m:oMath>`;
    expect(ommlToLatex(xml)).toBe(String.raw`\overrightarrow{AE}`);
  });
});

describe("issue 1751: single-letter vectors keep arrows centered", () => {
  const limUpp = (body: string, limit: string) =>
    `<m:oMath xmlns:m="${MATH_NS}"><m:limUpp><m:e>${body}</m:e><m:lim><m:r><m:t>${limit}</m:t></m:r></m:lim></m:limUpp></m:oMath>`;
  const run = (value: string) => `<m:r><m:t>${value}</m:t></m:r>`;

  it.each([
    ["a", String.raw`\vec{a}`],
    ["b", String.raw`\vec{b}`],
    ["0", String.raw`\vec{0}`],
  ])("centers the arrow above the single-letter vector %s", (letter, expected) => {
    expect(ommlToLatex(limUpp(run(letter), "→"))).toBe(expected);
  });

  it("keeps a centered arrow over a single-letter vector with a subscript", () => {
    const subscripted = `<m:sSub><m:e>${run("a")}</m:e><m:sub>${run("1")}</m:sub></m:sSub>`;
    expect(ommlToLatex(limUpp(subscripted, "→"))).toBe(String.raw`\vec{a}_{1}`);
    // Point-pair vectors such as AA₁ still stretch across both labels.
    const pointPair = `${run("A")}<m:sSub><m:e>${run("A")}</m:e><m:sub>${run("1")}</m:sub></m:sSub>`;
    expect(ommlToLatex(limUpp(pointPair, "→"))).toBe(String.raw`\overrightarrow{A{A}_{1}}`);
  });

  it("accepts LaTeX arrow limits and left arrows on single letters", () => {
    expect(ommlToLatex(limUpp(run("a"), String.raw`\rightarrow`))).toBe(String.raw`\vec{a}`);
    expect(ommlToLatex(limUpp(run("a"), "⟶"))).toBe(String.raw`\vec{a}`);
    expect(ommlToLatex(limUpp(run("a"), "←"))).toBe(String.raw`\overleftarrow{a}`);
  });

  it("does not turn ordinary superscripts into vectors", () => {
    expect(ommlToLatex(limUpp(run("x"), "2"))).toBe("{x}^{2}");
    expect(ommlToLatex(limUpp(run("e"), "x"))).toBe("{e}^{x}");
  });

  it("handles single-letter vectors in sub, sub-sup and group-character layouts", () => {
    const sub = `<m:oMath xmlns:m="${MATH_NS}"><m:sSub><m:e>${run("a")}</m:e><m:sub>${run("→")}</m:sub></m:sSub></m:oMath>`;
    expect(ommlToLatex(sub)).toBe(String.raw`\vec{a}`);
    const subSup = `<m:oMath xmlns:m="${MATH_NS}"><m:sSubSup><m:e>${run("a")}</m:e><m:sub>${run("→")}</m:sub><m:sup>${run("2")}</m:sup></m:sSubSup></m:oMath>`;
    expect(ommlToLatex(subSup)).toBe(String.raw`\vec{a}^{2}`);
    const groupChr = `<m:oMath xmlns:m="${MATH_NS}"><m:groupChr><m:groupChrPr><m:chr m:val="→"/><m:pos m:val="bot"/></m:groupChrPr><m:e>${run("a")}</m:e></m:groupChr></m:oMath>`;
    expect(ommlToLatex(groupChr)).toBe(String.raw`\vec{a}`);
  });

  it("keeps two-letter point-pair vectors stretched", () => {
    expect(ommlToLatex(limUpp(run("AB"), "→"))).toBe(String.raw`\overrightarrow{AB}`);
    expect(ommlToLatex(limUpp(run("a"), "→"))).not.toContain("overrightarrow");
  });
});

describe("issue 1470: Word math import without invented delimiters or lower arrows", () => {
  const m = (inner: string) => `<m:oMath xmlns:m="${MATH_NS}">${inner}</m:oMath>`;
  const r = (value: string) => `<m:r><m:t>${value}</m:t></m:r>`;

  it("keeps a vector arrow above its two letters in sub-superscript OMML", () => {
    const source = m(`<m:sSubSup><m:e>${r("AB")}</m:e><m:sub>${r("→")}</m:sub><m:sup>${r("2")}</m:sup></m:sSubSup>`);
    expect(ommlToLatex(source)).toBe(String.raw`\overrightarrow{AB}^{2}`);
  });

  it("does not invent a right parenthesis for a one-sided brace with non-matrix expressions", () => {
    const source = m(`<m:d><m:dPr><m:begChr m:val="{"/></m:dPr><m:e>${r("x=1")}</m:e><m:e>${r("y=2")}</m:e></m:d>`);
    expect(ommlToLatex(source)).toBe(String.raw`\left\{x=1y=2\right.`);
  });

  it("keeps a deliberately specified closing parenthesis", () => {
    const source = m(`<m:d><m:dPr><m:begChr m:val="{"/><m:endChr m:val=")"/></m:dPr><m:e>${r("x=1")}</m:e></m:d>`);
    expect(ommlToLatex(source)).toBe(String.raw`\left\{x=1\right)`);
  });

  it("does not turn normal paired parentheses or genuine subscripts into arrows", () => {
    const delimited = m(`<m:d><m:dPr><m:begChr m:val="("/></m:dPr><m:e>${r("x+1")}</m:e></m:d>`);
    const indexed = m(`<m:sSubSup><m:e>${r("AB")}</m:e><m:sub>${r("n")}</m:sub><m:sup>${r("2")}</m:sup></m:sSubSup>`);
    expect(ommlToLatex(delimited)).toBe(String.raw`\left(x+1\right)`);
    expect(ommlToLatex(indexed)).toBe(String.raw`AB_{n}^{2}`);
  });
});
