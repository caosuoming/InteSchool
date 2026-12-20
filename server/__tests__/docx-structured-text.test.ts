// @vitest-environment node

import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  extractDocxImage,
  extractDocxStructuredText,
} from "../lib/docx-structured-text.js";

const documentPrefix = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:v="urn:schemas-microsoft-com:vml"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>`;
const documentSuffix = `<w:sectPr/></w:body></w:document>`;

async function makeDocx(body: string): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("word/document.xml", `${documentPrefix}${body}${documentSuffix}`);
  return zip.generateAsync({ type: "nodebuffer" });
}

describe("DOCX structure-aware text extraction", () => {
  it("preserves Word equations in their original paragraph order", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>1. 已知 </w:t></w:r>
        <m:oMath>
          <m:f>
            <m:num><m:r><m:t>x</m:t></m:r></m:num>
            <m:den><m:r><m:t>2</m:t></m:r></m:den>
          </m:f>
          <m:r><m:t>=1</m:t></m:r>
        </m:oMath>
        <w:r><w:t>，求 x。</w:t></w:r>
      </w:p>
      <w:p><w:r><w:t>A. 1 B. 2 C. 3 D. 4</w:t></w:r></w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      "1. 已知 $\\frac{x}{2}=1$，求 x。\nA. 1 B. 2 C. 3 D. 4",
    );
  });

  it("preserves checkmarks in judgment questions without breaking actual square roots", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>判断正误：正确的打“</w:t></w:r>
        <m:oMath><m:r><m:t>√</m:t></m:r></m:oMath>
        <w:r><w:t>”，错误的打“×”。</w:t></w:r>
      </w:p>
      <w:p>
        <w:r><w:t>答案：（1）</w:t></w:r>
        <m:oMath><m:r><m:t>√</m:t></m:r></m:oMath>
        <w:r><w:t>；（2）×；（3）√</w:t></w:r>
      </w:p>
      <w:p>
        <w:r><w:t>根式：</w:t></w:r>
        <m:oMath><m:rad><m:e><m:r><m:t>3</m:t></m:r></m:e></m:rad></m:oMath>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      "判断正误：正确的打“$\\surd$”，错误的打“×”。\n答案：（1）$\\surd$；（2）×；（3）√\n根式：$\\sqrt{3}$",
    );
  });

  it("normalizes malformed piecewise LaTeX carried by imported Word text runs", async () => {
    const data = await makeDocx(String.raw`<w:p><w:r><w:t>联立 $\left\begin{cases}x=1\\y=2\end{cases}\right.$。</w:t></w:r></w:p>`);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      String.raw`联立 $\begin{cases}x=1\\y=2\end{cases}$。`,
    );
  });

  it("decodes legacy Symbol-font subsets in multiple-choice questions and solutions", async () => {
    const data = await makeDocx(`
      <w:p><w:r><w:t>A. M</w:t></w:r><w:r><w:sym w:font="Symbol" w:char="F0CC"/></w:r><w:r><w:t>Q</w:t></w:r></w:p>
      <w:p><w:r><w:t>C. Q</w:t></w:r><w:r><w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol"/></w:rPr><w:t></w:t></w:r><w:r><w:t>M</w:t></w:r></w:p>
      <w:p><w:r><w:t>解析中 M</w:t></w:r><w:r><w:sym w:font="Symbol" w:char="00CD"/></w:r><w:r><w:t>Q</w:t></w:r></w:p>
      <w:p><w:r><w:t>严格真子集 M</w:t></w:r><w:r><w:sym w:font="Cambria Math" w:char="228A"/></w:r><w:r><w:t>Q</w:t></w:r></w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      "A. $M\\subset Q$\nC. $Q\\subset M$\n解析中 $M\\subseteq Q$\n严格真子集 $M\\subsetneq Q$",
    );
  });

  it("canonicalizes plain Word math expressions during ingestion", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>若直线l₁:ax+(1-a)y=3与l₂:(a-1)x+(2a+3)y=2互相垂直，则实数a=。</w:t></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      "若直线$l_{1}:ax+(1-a)y=3$与$l_{2}:(a-1)x+(2a+3)y=2$互相垂直，则实数a=。",
    );
  });

  it("normalizes plain geometry formulas in extracted DOCX paragraphs", async () => {
    const data = await makeDocx(`
      <w:p><w:r><w:t>圆C与直线相交于A,B两点，且|AB|=6，圆的方程(x-2)^2+(y-3)^2=1。</w:t></w:r></w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      "圆$C$与直线相交于$A,B$两点，且$|AB|=6$，圆的方程$(x-2)^2+(y-3)^2=1$。",
    );
  });

  it("preserves comparison choices without treating angle brackets as HTML", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>4.已知集合A={x|1&lt;x&lt;2026},B={x|x≤a}.若A⊆B,则实数a的取值范围为( ) A. {a|a≥2026} B. {a|a&gt;2026} C. {a|a≥1} D. {a|a&gt;1}</w:t></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      "4.已知集合$A={x|1<x<2026},B={x|x\\le a}$.若$A\\subseteq B$,则实数a的取值范围为( ) A. ${a|a\\ge 2026}$ B. {a|a>2026} C. ${a|a\\ge 1}$ D. {a|a>1}",
    );
  });


  it("preserves vector-angle formulas with CJK angle delimiters", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>设 </w:t></w:r>
        <m:oMath>
          <m:d>
            <m:dPr><m:begChr m:val="〈"/><m:endChr m:val="〉"/></m:dPr>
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
        <w:r><w:t>。</w:t></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      String.raw`设 $\left\langle\overrightarrow{AB},\overrightarrow{AC}\right\rangle=\theta$。`,
    );
  });

  it("puts Word lower-limit arrows above AF₂ and F₂B throughout DOCX extraction", async () => {
    const f2 = '<m:sSub><m:e><m:r><m:t>F</m:t></m:r></m:e><m:sub><m:r><m:t>2</m:t></m:r></m:sub></m:sSub>';
    const arrow = (body: string) => `<m:limLow><m:e>${body}</m:e><m:lim><m:r><m:t>→</m:t></m:r></m:lim></m:limLow>`;
    const data = await makeDocx(`
      <w:p><w:r><w:t>(2) 若 </w:t></w:r><m:oMath>${arrow(`<m:r><m:t>A</m:t></m:r>${f2}`)}<m:r><m:t>=2</m:t></m:r>${arrow(`${f2}<m:r><m:t>B</m:t></m:r>`)}</m:oMath><w:r><w:t>。</w:t></w:r></w:p>
    `);
    await expect(extractDocxStructuredText(data)).resolves.toBe(
      String.raw`(2) 若 $\overrightarrow{A{F}_{2}}=2\overrightarrow{{F}_{2}B}$。`,
    );
  });

  it("centers single-letter vector arrows while stretching point-pair vectors in DOCX extraction", async () => {
    const limUpp = (body: string) =>
      `<m:limUpp><m:limUppPr/><m:e><m:r><m:t>${body}</m:t></m:r></m:e><m:lim><m:r><m:t>→</m:t></m:r></m:lim></m:limUpp>`;
    const data = await makeDocx(`
      <w:p><w:r><w:t>已知向量 </w:t></w:r><m:oMath>${limUpp("a")}<m:r><m:t>=</m:t></m:r>${limUpp("AB")}</m:oMath><w:r><w:t>。</w:t></w:r></w:p>
    `);
    await expect(extractDocxStructuredText(data)).resolves.toBe(
      String.raw`已知向量 $\vec{a}=\overrightarrow{AB}$。`,
    );
  });

  it("preserves the lower limit and operand of an inline Word limit function", async () => {
    const data = await makeDocx(`<w:p><w:r><w:t>求 </w:t></w:r><m:oMath><m:func><m:fName><m:limLow><m:e><m:r><m:t>lim</m:t></m:r></m:e><m:lim><m:r><m:t>x→0</m:t></m:r></m:lim></m:limLow></m:fName><m:e><m:r><m:t>f(x)</m:t></m:r></m:e></m:func></m:oMath><w:r><w:t>。</w:t></w:r></w:p>`);
    await expect(extractDocxStructuredText(data)).resolves.toBe(String.raw`求 $\lim\limits_{x\rightarrow 0} f(x)$。`);
  });

  it("preserves statistical mean overbars during document decomposition", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>样本均值 </w:t></w:r>
        <m:oMath>
          <m:acc>
            <m:accPr><m:chr m:val="̅"/></m:accPr>
            <m:e><m:r><m:t>x</m:t></m:r></m:e>
          </m:acc>
        </m:oMath>
        <w:r><w:t>=67。</w:t></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      String.raw`样本均值 $\bar{x}$=67。`,
    );
  });

  it("preserves Word run superscript and subscript formatting", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>a</w:t></w:r>
        <w:r><w:rPr><w:vertAlign w:val="subscript"/></w:rPr><w:t>n</w:t></w:r>
        <w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:t>2</w:t></w:r>
        <w:r><w:t>+1</w:t></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      '<i class="math-variable">a</i><sub><i class="math-variable">n</i></sub><sup>2</sup>+1',
    );
  });

  it("preserves standalone italic Word math variables without styling prose letters", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>I 卷：设 </w:t></w:r>
        <w:r><w:rPr><w:i/></w:rPr><w:t>a</w:t></w:r>
        <w:r><w:t>=1。</w:t></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      'I 卷：设 <i class="math-variable">a</i>=1。',
    );
  });

  it("marks bold italic single-letter Word runs as print-style vectors", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>已知向量 </w:t></w:r>
        <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:i/></w:rPr><w:t>a</w:t></w:r>
        <w:r><w:t>、</w:t></w:r>
        <w:r><w:rPr><w:b/><w:i/></w:rPr><w:t>b</w:t></w:r>
        <w:r><w:t> 与平面 </w:t></w:r>
        <w:r><w:rPr><w:b/><w:i/></w:rPr><w:t>ABC</w:t></w:r>
        <w:r><w:t>。</w:t></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      '已知向量 <i class="math-vector">a</i>、<i class="math-vector">b</i> 与平面 '
        + '<i class="math-variable">ABC</i>。',
    );
  });

  it("marks standalone bold Word letters and zero as print-style vectors", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>已知向量 </w:t></w:r>
        <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/></w:rPr><w:t>a</w:t></w:r>
        <w:r><w:t> 与零向量 </w:t></w:r>
        <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/></w:rPr><w:t>0</w:t></w:r>
        <w:r><w:t>，但粗体文本 </w:t></w:r>
        <w:r><w:rPr><w:b/></w:rPr><w:t>ABC</w:t></w:r>
        <w:r><w:t> 不应被当作向量。</w:t></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      '已知向量 <i class="math-vector">a</i> 与零向量 '
        + '<i class="math-vector math-vector-zero">0</i>，但粗体文本 ABC 不应被当作向量。',
    );
  });

  it("preserves multi-letter italic Word math labels", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>三棱锥</w:t></w:r>
        <w:r><w:rPr><w:i/></w:rPr><w:t>O</w:t></w:r>
        <w:r><w:t>－</w:t></w:r>
        <w:r><w:rPr><w:i/></w:rPr><w:t>ABC</w:t></w:r>
        <w:r><w:t>中，</w:t></w:r>
        <w:r><w:rPr><w:i/></w:rPr><w:t>OA</w:t></w:r>
        <w:r><w:t>＝1</w:t></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      '三棱锥<i class="math-variable">O</i>－<i class="math-variable">ABC</i>中，'
        + '<i class="math-variable">OA</i>＝1',
    );
  });

  it("honors an explicit false Word italic property", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:rPr><w:i w:val="0"/></w:rPr><w:t>A</w:t></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe("A");
  });

  it("converts fragmented legacy Word EQ fields instead of leaving formula gaps", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>数列的前 n 项和 b_n=1-</w:t></w:r>
        <w:r><w:fldChar w:fldCharType="begin"/></w:r>
        <w:r><w:instrText> eq \\f</w:instrText></w:r>
        <w:r><w:instrText>(2,</w:instrText></w:r>
        <w:r><w:instrText>7)</w:instrText></w:r>
        <w:r><w:fldChar w:fldCharType="end"/></w:r>
        <w:r><w:t>n。</w:t></w:r>
      </w:p>
      <w:p>
        <w:r><w:t>A. -</w:t></w:r>
        <w:r><w:fldChar w:fldCharType="begin"/></w:r>
        <w:r><w:instrText>eq \\f(1,3)</w:instrText></w:r>
        <w:r><w:fldChar w:fldCharType="end"/></w:r>
        <w:r><w:t> B. </w:t></w:r>
        <w:r><w:fldChar w:fldCharType="begin"/></w:r>
        <w:r><w:instrText>eq \\f(5,7)</w:instrText></w:r>
        <w:r><w:fldChar w:fldCharType="end"/></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      "数列的前 n 项和 b_n=1-$\\frac{2}{7}$n。\n"
        + "A. -$\\frac{1}{3}$ B. $\\frac{5}{7}$",
    );
  });

  it("preserves subscript and superscript formatting inside legacy EQ instructions", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:fldChar w:fldCharType="begin"/></w:r>
        <w:r><w:instrText>eq a</w:instrText></w:r>
        <w:r><w:rPr><w:vertAlign w:val="subscript"/></w:rPr><w:instrText>n</w:instrText></w:r>
        <w:r><w:instrText>＋x</w:instrText></w:r>
        <w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:instrText>2</w:instrText></w:r>
        <w:r><w:fldChar w:fldCharType="end"/></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      "$a{}_{n}+x{}^{2}$",
    );
  });

  it("preserves a nested exponent encoded as a superscript EQ field result", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>所以2</w:t></w:r>
        <w:r><w:fldChar w:fldCharType="begin"/></w:r>
        <w:r><w:instrText>eq 2\\s\\up0(n－1)－1</w:instrText></w:r>
        <w:r><w:fldChar w:fldCharType="separate"/></w:r>
        <w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:t>2n-1-1</w:t></w:r>
        <w:r><w:fldChar w:fldCharType="end"/></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      "所以2${}^{2{}^{n-1}-1}$",
    );
  });

  it("does not invent an outer exponent for mixed-alignment EQ field results", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:fldChar w:fldCharType="begin"/></w:r>
        <w:r><w:instrText>eq 2\\s\\up0(n)</w:instrText></w:r>
        <w:r><w:fldChar w:fldCharType="separate"/></w:r>
        <w:r><w:t>2</w:t></w:r>
        <w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:t>n</w:t></w:r>
        <w:r><w:fldChar w:fldCharType="end"/></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      String.raw`$2{}^{n}$`,
    );
  });

  it("keeps the displayed result of non-equation Word fields", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>日期：</w:t></w:r>
        <w:r><w:fldChar w:fldCharType="begin"/></w:r>
        <w:r><w:instrText>DATE \\@ yyyy-MM-dd</w:instrText></w:r>
        <w:r><w:fldChar w:fldCharType="separate"/></w:r>
        <w:r><w:t>2026-08-11</w:t></w:r>
        <w:r><w:fldChar w:fldCharType="end"/></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      "日期：2026-08-11",
    );
  });

  it("preserves table rows and cells instead of flattening them", async () => {
    const data = await makeDocx(`
      <w:tbl>
        <w:tr>
          <w:tc><w:p><w:r><w:t>A. 甲</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>B. 乙</w:t></w:r></w:p></w:tc>
        </w:tr>
      </w:tbl>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      '<table class="document-table"><tbody><tr><td>A. 甲</td><td>B. 乙</td></tr></tbody></table>',
    );
  });

  it("preserves structured math markup inside table cells without allowing arbitrary HTML", async () => {
    const data = await makeDocx(`
      <w:tbl>
        <w:tr>
          <w:tc>
            <w:p>
              <w:r><w:t>月份序号</w:t></w:r>
              <w:r><w:rPr><w:i/></w:rPr><w:t>x</w:t></w:r>
            </w:p>
          </w:tc>
          <w:tc><w:p><w:r><w:t>&lt;script&gt;alert(1)&lt;/script&gt;</w:t></w:r></w:p></w:tc>
        </w:tr>
      </w:tbl>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      '<table class="document-table"><tbody><tr>'
        + '<td>月份序号<i class="math-variable">x</i></td>'
        + '<td>&lt;script&gt;alert(1)&lt;/script&gt;</td>'
        + '</tr></tbody></table>',
    );
  });

  it("keeps real underlined answers in table cells while escaping unrelated markup", async () => {
    const data = await makeDocx(`
      <w:tbl>
        <w:tr>
          <w:tc><w:p>
            <w:r><w:t>顶点坐标：</w:t></w:r>
            <w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>（2，3）</w:t></w:r>
          </w:p></w:tc>
          <w:tc><w:p>
            <w:r><w:t>普通文本&lt;script&gt;x&lt;/script&gt;</w:t></w:r>
            <w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>最大值</w:t></w:r>
          </w:p></w:tc>
        </w:tr>
      </w:tbl>
    `);
    expect(await extractDocxStructuredText(data)).toBe(
      '<table class="document-table"><tbody><tr>'
      + '<td>顶点坐标：<u>（2，3）</u></td>'
      + '<td>普通文本&lt;script&gt;x&lt;/script&gt;<u>最大值</u></td>'
      + '</tr></tbody></table>',
    );
  });

  it("preserves horizontal and vertical merged table cells", async () => {
    const data = await makeDocx(`
      <w:tbl>
        <w:tr>
          <w:tc>
            <w:tcPr><w:vMerge w:val="restart"/></w:tcPr>
            <w:p><w:r><w:t>题号</w:t></w:r></w:p>
          </w:tc>
          <w:tc>
            <w:tcPr><w:gridSpan w:val="2"/></w:tcPr>
            <w:p><w:r><w:t>1-2</w:t></w:r></w:p>
          </w:tc>
        </w:tr>
        <w:tr>
          <w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc>
          <w:tc><w:p><w:r><w:t>A</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>B</w:t></w:r></w:p></w:tc>
        </w:tr>
      </w:tbl>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      '<table class="document-table"><tbody>'
        + '<tr><td rowspan="2">题号</td><td colspan="2">1-2</td></tr>'
        + '<tr><td>A</td><td>B</td></tr>'
        + '</tbody></table>',
    );
  });

  it("normalizes decomposed not-equal signs before converting Word equations", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>若 </w:t></w:r>
        <m:oMath><m:r><m:t>x≠y</m:t></m:r></m:oMath>
        <w:r><w:t>，则两数不同。</w:t></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      "若 $x\\neq y$，则两数不同。",
    );
  });

  it("preserves embedded images in their paragraph position", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>1. 如图，求阴影面积。</w:t></w:r>
        <w:r><w:drawing><a:blip r:embed="rId5"/></w:drawing></w:r>
      </w:p>
      <w:p><w:r><w:t>答案：4</w:t></w:r></w:p>
    `);

    await expect(
      extractDocxStructuredText(
        data,
        (relationshipId) => `/api/files/file-1/assets/${relationshipId}`,
      ),
    ).resolves.toBe(
      "1. 如图，求阴影面积。![文档图片](/api/files/file-1/assets/rId5)\n答案：4",
    );
  });

  it("marks WMF and EMF image relationships for browser-side conversion", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `${documentPrefix}
      <w:p>
        <w:r><w:t>公式：</w:t></w:r>
        <w:r><w:drawing><a:blip r:embed="rIdWmf"/></w:drawing></w:r>
        <w:r><w:drawing><a:blip r:embed="rIdPng"/></w:drawing></w:r>
      </w:p>
      ${documentSuffix}`,
    );
    zip.file(
      "word/_rels/document.xml.rels",
      `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rIdWmf" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/formula.wmf"/>
        <Relationship Id="rIdPng" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/diagram.png"/>
      </Relationships>`,
    );
    const data = await zip.generateAsync({ type: "nodebuffer" });

    await expect(
      extractDocxStructuredText(
        data,
        (relationshipId) => `/api/files/file-1/assets/${relationshipId}`,
      ),
    ).resolves.toBe(
      "公式：![文档图片](/api/files/file-1/assets/rIdWmf?officeMetafile=wmf)" +
        "![文档图片](/api/files/file-1/assets/rIdPng)",
    );
  });

  it("preserves Word display dimensions for WMF and EMF previews", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `${documentPrefix}
      <w:p>
        <w:r>
          <w:drawing>
            <wp:inline>
              <wp:extent cx="952500" cy="476250"/>
              <a:graphic><a:blip r:embed="rIdWmf"/></a:graphic>
            </wp:inline>
          </w:drawing>
        </w:r>
        <w:r>
          <w:object>
            <v:shape style="width:72pt;height:18pt">
              <v:imagedata r:id="rIdEmf"/>
            </v:shape>
          </w:object>
        </w:r>
      </w:p>
      ${documentSuffix}`,
    );
    zip.file(
      "word/_rels/document.xml.rels",
      `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rIdWmf" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/formula.wmf"/>
        <Relationship Id="rIdEmf" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/formula.emf"/>
      </Relationships>`,
    );
    const data = await zip.generateAsync({ type: "nodebuffer" });

    await expect(
      extractDocxStructuredText(
        data,
        (relationshipId) => `/api/files/file-1/assets/${relationshipId}`,
      ),
    ).resolves.toBe(
      "![文档图片](/api/files/file-1/assets/rIdWmf?officeMetafile=wmf&officeWidth=100.00&officeHeight=50.00)" +
        "![文档图片](/api/files/file-1/assets/rIdEmf?officeMetafile=emf&officeWidth=96.00&officeHeight=24.00)",
    );
  });

  it("preserves legacy VML formula previews referenced through o:relid", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `${documentPrefix}
      <w:p>
        <w:r><w:t>a=</w:t></w:r>
        <w:r>
          <w:object>
            <v:shape style="width:54pt;height:18pt">
              <v:imagedata o:relid="rIdLegacyFormula"/>
            </v:shape>
          </w:object>
        </w:r>
      </w:p>
      ${documentSuffix}`,
    );
    zip.file(
      "word/_rels/document.xml.rels",
      `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rIdLegacyFormula" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/formula.wmf"/>
      </Relationships>`,
    );
    const data = await zip.generateAsync({ type: "nodebuffer" });

    await expect(
      extractDocxStructuredText(
        data,
        (relationshipId) => `/api/files/file-1/assets/${relationshipId}`,
      ),
    ).resolves.toBe(
      "a=![文档图片](/api/files/file-1/assets/rIdLegacyFormula?officeMetafile=wmf&officeWidth=72.00&officeHeight=24.00)",
    );
  });

  it("preserves Word display dimensions for ordinary document images", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `${documentPrefix}
      <w:p>
        <w:r>
          <w:drawing>
            <wp:inline>
              <wp:extent cx="1905000" cy="952500"/>
              <a:graphic><a:blip r:embed="rIdPng"/></a:graphic>
            </wp:inline>
          </w:drawing>
        </w:r>
      </w:p>
      ${documentSuffix}`,
    );
    zip.file(
      "word/_rels/document.xml.rels",
      `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rIdPng" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/diagram.png"/>
      </Relationships>`,
    );
    const data = await zip.generateAsync({ type: "nodebuffer" });

    await expect(
      extractDocxStructuredText(
        data,
        (relationshipId) => `/api/files/file-1/assets/${relationshipId}`,
      ),
    ).resolves.toBe(
      "![文档图片](/api/files/file-1/assets/rIdPng?officeWidth=200.00&officeHeight=100.00)",
    );
  });

  it("reads only internal image relationships from the DOCX package", async () => {
    const zip = new JSZip();
    zip.file(
      "word/_rels/document.xml.rels",
      `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/diagram.png"/>
        <Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="media/not-image.png"/>
        <Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="https://example.com/tracker.png" TargetMode="External"/>
      </Relationships>`,
    );
    const imageData = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    zip.file("word/media/diagram.png", imageData);
    zip.file("word/media/not-image.png", imageData);
    const data = await zip.generateAsync({ type: "nodebuffer" });

    await expect(extractDocxImage(data, "rId5")).resolves.toEqual({
      data: imageData,
      contentType: "image/png",
      fileName: "diagram.png",
    });
    await expect(extractDocxImage(data, "rId6")).resolves.toBeNull();
    await expect(extractDocxImage(data, "rId7")).resolves.toBeNull();
    await expect(extractDocxImage(data, "../../secret")).resolves.toBeNull();
  });

  it("preserves underlined whitespace runs as fill-in answer areas", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>若 x=</w:t></w:r>
        <w:r>
          <w:rPr><w:u w:val="single"/></w:rPr>
          <w:t xml:space="preserve">      </w:t>
        </w:r>
        <w:r><w:t>，则继续计算。</w:t></w:r>
      </w:p>
    `);

    await expect(extractDocxStructuredText(data)).resolves.toBe(
      "若 x=______，则继续计算。",
    );
  });

  it("preserves underline annotations on complete Word math formulas", async () => {
    const data = await makeDocx(`
      <w:p><w:r><w:t>填空：</w:t></w:r>
        <m:oMath><m:f>
          <m:num><m:r><w:rPr><w:u w:val="single"/></w:rPr><m:t>1</m:t></m:r></m:num>
          <m:den><m:r><w:rPr><w:u w:val="single"/></w:rPr><m:t>2</m:t></m:r></m:den>
        </m:f></m:oMath>
        <w:r><w:t>；</w:t></w:r>
        <m:oMath><m:rad><m:e><m:r><w:rPr><w:u/></w:rPr><m:t>5</m:t></m:r></m:e></m:rad></m:oMath>
        <w:r><w:t>；</w:t></w:r>
        <m:oMath><m:nary><m:naryPr><m:chr m:val="∑"/></m:naryPr>
          <m:sub><m:r><w:rPr><w:u/></w:rPr><m:t>i=1</m:t></m:r></m:sub>
          <m:sup><m:r><w:rPr><w:u/></w:rPr><m:t>n</m:t></m:r></m:sup>
          <m:e><m:r><w:rPr><w:u/></w:rPr><m:t>i</m:t></m:r></m:e>
        </m:nary></m:oMath>
      </w:p>
    `);
    expect(await extractDocxStructuredText(data)).toBe(
      String.raw`填空：<u>$\frac{1}{2}$</u>；<u>$\sqrt{5}$</u>；<u>$\sum\limits_{i=1}^{n} i$</u>`,
    );
  });

  it("keeps separated underlines surrounding an inserted Word fraction", async () => {
    const data = await makeDocx(`
      <w:p><w:r><w:t>概率是 </w:t></w:r>
        <w:r><w:rPr><w:u/></w:rPr><w:t xml:space="preserve">    </w:t></w:r>
        <m:oMath><m:f>
          <m:num><m:r><m:t>7</m:t></m:r></m:num>
          <m:den><m:r><m:t>10</m:t></m:r></m:den>
        </m:f></m:oMath>
        <w:r><w:rPr><w:u/></w:rPr><w:t xml:space="preserve">    </w:t></w:r>
      </w:p>
    `);
    expect(await extractDocxStructuredText(data)).toBe(String.raw`概率是 ____$\frac{7}{10}$____`);
  });

  it("does not extract only partially underlined equations as answers", async () => {
    const data = await makeDocx(`
      <w:p><m:oMath><m:f>
        <m:num><m:r><w:rPr><w:u/></w:rPr><m:t>1</m:t></m:r></m:num>
        <m:den><m:r><m:t>2</m:t></m:r></m:den>
      </m:f></m:oMath></w:p>
    `);
    await expect(extractDocxStructuredText(data)).resolves.toBe(String.raw`$\frac{1}{2}$`);
  });

  it("returns an empty string when document.xml is absent", async () => {
    const data = await new JSZip().generateAsync({ type: "nodebuffer" });
    await expect(extractDocxStructuredText(data)).resolves.toBe("");
  });
});


describe("Word underlined answers", () => {
  it("retains answers inside underlined runs while preserving empty underline blanks", async () => {
    const data = await makeDocx(`
      <w:p>
        <w:r><w:t>2. 函数的解是 </w:t></w:r>
        <w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>五</w:t></w:r>
        <w:r><w:t>，并填写 </w:t></w:r>
        <w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">    </w:t></w:r>
      </w:p>
    `);
    await expect(extractDocxStructuredText(data)).resolves.toBe("2. 函数的解是 <u>五</u>，并填写 ____");
  });
});

describe("DOCX automatic Word list numbering", () => {
  it("uses numbering.xml start values to recover question numbers missing from w:t", async () => {
    const zip = new JSZip();
    zip.file("word/document.xml", `${documentPrefix}
      <w:p><w:r><w:t>2. 已有题号</w:t></w:r></w:p>
      <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr></w:pPr><w:r><w:t>第三题内容</w:t></w:r></w:p>
      <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr></w:pPr><w:r><w:t>第四题内容</w:t></w:r></w:p>
      <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="8"/></w:numPr></w:pPr><w:r><w:t>第十二题内容</w:t></w:r></w:p>
      <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr></w:pPr><w:r><w:t>不启用自动编号</w:t></w:r></w:p>
      ${documentSuffix}`);
    zip.file("word/numbering.xml", `<?xml version="1.0" encoding="UTF-8"?>
      <w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="3"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum>
        <w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:start w:val="12"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum>
        <w:num w:numId="7"><w:abstractNumId w:val="1"/></w:num>
        <w:num w:numId="8"><w:abstractNumId w:val="2"/></w:num>
      </w:numbering>`);
    const content = await extractDocxStructuredText(await zip.generateAsync({ type: "nodebuffer" }));
    expect(content).toBe("2. 已有题号\n3. 第三题内容\n4. 第四题内容\n12. 第十二题内容\n不启用自动编号");
  });

  it("respects numbering instance start overrides without numbering bullet paragraphs", async () => {
    const zip = new JSZip();
    zip.file("word/document.xml", `${documentPrefix}
      <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr></w:pPr><w:r><w:t>数字编号</w:t></w:r></w:p>
      <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="8"/></w:numPr></w:pPr><w:r><w:t>普通项目符号</w:t></w:r></w:p>
      ${documentSuffix}`);
    zip.file("word/numbering.xml", `<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum>
      <w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="●"/></w:lvl></w:abstractNum>
      <w:num w:numId="7"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="18"/></w:lvlOverride></w:num>
      <w:num w:numId="8"><w:abstractNumId w:val="2"/></w:num>
      </w:numbering>`);
    expect(await extractDocxStructuredText(await zip.generateAsync({ type: "nodebuffer" }))).toBe(
      "18. 数字编号\n普通项目符号",
    );
  });
});
