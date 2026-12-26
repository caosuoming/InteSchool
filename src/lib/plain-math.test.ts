import { describe, expect, it } from "vitest";
import { normalizePlainMathText } from "./plain-math";

describe("normalizePlainMathText", () => {
  it("canonicalizes plain line equations and Unicode subscripts", () => {
    expect(
      normalizePlainMathText(
        "若直线l₁:ax+(1-a)y=3与l₂:(a-1)x+(2a+3)y=2互相垂直，则实数a=。",
      ),
    ).toBe(
      "若直线$l_{1}:ax+(1-a)y=3$与$l_{2}:(a-1)x+(2a+3)y=2$互相垂直，则实数a=。",
    );
  });

  it("canonicalizes point coordinates without swallowing punctuation", () => {
    expect(
      normalizePlainMathText(
        "已知直线ax-b₁y+1=0和直线a₂x+b₂y+1=0都经过点A(2,1),则过P₁(a₁,b₁),P₂(a₂,b₂)两点。",
      ),
    ).toBe(
      "已知直线$ax-b_{1}y+1=0$和直线$a_{2}x+b_{2}y+1=0$都经过点$A(2,1)$,则过$P_{1}(a_{1},b_{1}),P_{2}(a_{2},b_{2})$两点。",
    );
  });

  it("does not cross line boundaries or rewrite prose-like equalities", () => {
    expect(normalizePlainMathText("ax=1\nA. 2")).toBe("$ax=1$\nA. 2");
    expect(normalizePlainMathText("DNA=RNA")).toBe("DNA=RNA");
    expect(normalizePlainMathText("函数 y = 2x + 1 的斜率")).toBe("函数 $y = 2x + 1$ 的斜率");
    expect(normalizePlainMathText("当 a < b 时")).toBe("当 a < b 时");
    expect(normalizePlainMathText("由 $x>0$ 得 $x<1")).toBe("由 $x>0$ 得 $x<1");
  });

  it("preserves formulas and rich markup that are already canonical", () => {
    const value = '<i class="math-variable">a</i> 与 $x^2=1$';
    expect(normalizePlainMathText(value)).toBe(value);
  });

  it("canonicalizes subset relations including strict-subset glyph variants", () => {
    expect(normalizePlainMathText("若 B⊂A，则 B 是 A 的真子集。")).toBe(
      "若 $B\\subset A$，则 B 是 A 的真子集。",
    );
    expect(normalizePlainMathText("B⊊A")).toBe("$B\\subsetneq A$");
    expect(normalizePlainMathText("B⫋A")).toBe("$B\\subsetneqq A$");
    expect(normalizePlainMathText("A∩B⊆C")).toBe("$A\\cap B\\subseteq C$");
  });

  it("keeps multiple-choice labels outside formulas in set-builder questions", () => {
    const normalized = normalizePlainMathText(
      "2.设集合A={x|1≤x≤3},B={x|2<x<4},则A∪B=( ) A. {x|2<x≤3} B. {x|2≤x≤3} C. {x|1≤x<4} D. {x|1<x<4}",
    );

    expect(normalized).toContain("A. ${x|2<x\\le 3}$");
    expect(normalized).toContain("B. ${x|2\\le x\\le 3}$");
    expect(normalized).toContain("C. ${x|1\\le x<4}$");
    expect(normalized).toContain("D. {x|1<x<4}");
  });

  it("does not let mixed less-than and greater-than choices corrupt later labels", () => {
    const normalized = normalizePlainMathText(
      "4.已知集合A={x|1<x<2026},B={x|x≤a}.若A⊆B,则实数a的取值范围为( ) A. {a|a≥2026} B. {a|a>2026} C. {a|a≥1} D. {a|a>1}",
    );

    expect(normalized).toContain("A. ${a|a\\ge 2026}$");
    expect(normalized).toContain("B. {a|a>2026}");
    expect(normalized).toContain("C. ${a|a\\ge 1}$");
    expect(normalized).toContain("D. {a|a>1}");
  });

  it("formats plain equations with caret exponents from imported documents", () => {
    expect(normalizePlainMathText(
      "若直线y=kx+2与圆(x-2)^2+(y-3)^2=1有两个不同的交点",
    )).toBe("若直线$y=kx+2$与圆$(x-2)^2+(y-3)^2=1$有两个不同的交点");
  });

  it("formats circle names, point labels, and chord lengths in prose", () => {
    expect(normalizePlainMathText(
      "已知圆C的圆心是直线x+y+1=0与直线x-y-1=0的交点,圆C与直线相交于A,B两点,且|AB|=6。",
    )).toBe(
      "已知圆$C$的圆心是直线$x+y+1=0$与直线$x-y-1=0$的交点,圆$C$与直线相交于$A,B$两点,且$|AB|=6$。",
    );
    expect(normalizePlainMathText("点A, B两点"))
      .toBe("点$A, B$两点");
  });

  it("does not style unrelated Latin text or option letters", () => {
    expect(normalizePlainMathText("圆ABC、DNA=RNA、函数C语言、A. 1 B. 2"))
      .toBe("圆ABC、DNA=RNA、函数C语言、A. 1 B. 2");
  });

  it("keeps bare multiple-choice labels outside normalized comparison formulas", () => {
    const normalized = normalizePlainMathText(
      "A {x|x≤1} B {x|x≥2} C {x|x<3} D {x|x>4}",
    );

    expect(normalized).toBe(
      "A ${x|x\\le 1}$ B ${x|x\\ge 2}$ C {x|x<3} D {x|x>4}",
    );
  });

});

describe("multiline dollar formulas (issue 1752)", () => {
  it("protects a dollar-delimited formula that spans multiple lines", () => {
    const source = "将 $\\begin{cases}\n x=1 \\\\ y=2 \\end{cases}$ 和 $\\vec{m}=($ 讨论";
    expect(normalizePlainMathText(source)).toBe(source);
  });

  it("protects a multiline system that follows ordinary prose", () => {
    const source = "解得 $\\begin{cases}\na=1 \\\\\nb=\\frac{1}{2}\n\\end{cases}$，即 $x=1$。";
    expect(normalizePlainMathText(source)).toBe(source);
  });

  it("never injects new dollar delimiters inside a multiline formula", () => {
    const normalized = normalizePlainMathText("由 $\\begin{cases}\nx=\\frac{\\sqrt{7}}{2} \\\\\ny=3\n\\end{cases}$ 代入得");
    expect(normalized).not.toContain("$\\$");
    expect(normalized).not.toContain("\\$frac");
    expect(normalized).toBe("由 $\\begin{cases}\nx=\\frac{\\sqrt{7}}{2} \\\\\ny=3\n\\end{cases}$ 代入得");
  });

  it("still normalizes plain math outside a multiline formula", () => {
    expect(normalizePlainMathText("ax=1\n$\\begin{cases}\nx=1\n\\end{cases}$\nby=2"))
      .toBe("$ax=1$\n$\\begin{cases}\nx=1\n\\end{cases}$\n$by=2$");
  });

  it("still protects a multiline formula that follows an unpaired dollar", () => {
    const source = "价格 $5 与 $\\begin{cases}\nx=1\n\\end{cases}$";
    expect(normalizePlainMathText(source)).toBe(source);
  });

  it("keeps block formulas spanning lines untouched", () => {
    const source = "$$x=1\n\\\\\ny=2$$";
    expect(normalizePlainMathText(source)).toBe(source);
  });

  it("still normalizes plain math between two multiline formulas", () => {
    expect(normalizePlainMathText(
      "$\\begin{cases}\nx=1\n\\end{cases}$ 由此 ax=1 得 $\\begin{cases}\ny=2\n\\end{cases}$",
    )).toBe(
      "$\\begin{cases}\nx=1\n\\end{cases}$ 由此 $ax=1$ 得 $\\begin{cases}\ny=2\n\\end{cases}$",
    );
  });
});

describe("multiline prose between dollars (issue 1752)", () => {
  it("leaves price-like text spanning lines untouched", () => {
    const source = "价格 $5 和 $10\n第二行 $20";
    expect(normalizePlainMathText(source)).toBe(source);
  });

  it("still normalizes single-line plain math next to a multiline formula", () => {
    expect(normalizePlainMathText("ax=1\n$\\begin{cases}\nx=1\n\\end{cases}$"))
      .toBe("$ax=1$\n$\\begin{cases}\nx=1\n\\end{cases}$");
  });
});
