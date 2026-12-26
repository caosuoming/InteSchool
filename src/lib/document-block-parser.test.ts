import { describe, expect, it } from "vitest";
import {
  findMathQuestionNumberGaps,
  findMathQuestionNumberSequenceGaps,
  findSuspectedMathQuestionNumbers,
  parseDocumentBlocks,
  reparseMathQuestionBlock,
  type DocumentParseConfig,
} from "./document-block-parser";
import { normalizePlainMathText } from "./plain-math";

const config: DocumentParseConfig = {
  headingKeywords: ["一", "二", "三", "四"],
  questionKeywords: ["例", "例题", "练习", "习题", "变式", "拓展", "第"],
  answerKeywords: ["答案", "【答案】", "答案：", "答："],
  analysisKeywords: ["解析", "【解析】", "解析：", "分析", "【分析】", "分析："],
  summaryKeywords: ["总结", "【总结】", "总结："],
  singleChoiceKeywords: ["单选", "单项选择"],
  multipleChoiceKeywords: ["多选", "多项选择", "多个正确", "不止一个"],
  fillBlankKeywords: ["填空", "___"],
  essayKeywords: ["解答", "计算", "证明"],
};

describe("document block parser", () => {
  it("separates knowledge answers and helpful tips while preserving continuation lines", () => {
    const blocks = parseDocumentBlocks([
      "一、基础知识", "教学目标：平行线的性质", "两直线平行，同位角相等。",
      "【答案】相等", "必要时补充图形条件。",
      "温馨提示：注意区分同位角与内错角。", "先找截线。",
      "例1 求 1+1。", "答案：2",
    ].join("\n"), config);
    const knowledge = blocks.find((block) => block.type === "knowledge");
    expect(knowledge?.content).not.toContain("温馨提示");
    expect(knowledge?.answer).toBe("相等\n必要时补充图形条件。");
    expect(knowledge?.analysis).toBe("温馨提示：注意区分同位角与内错角。\n先找截线。");
    expect(blocks.find((block) => block.type === "question")?.answer).toBe("2");
  });

  it("keeps chemistry choice and non-choice sections and splits inline choice solutions", () => {
    const blocks = parseDocumentBlocks([
      "一、选择题", "1. 反应产物是哪一个 A. 甲 B. 乙 C. 丙 D. 丁",
      "答案：B解析：乙符合反应条件。",
      "二、非选择题", "2. 写出化学反应方程式。", "答案：2H₂+O₂=2H₂O",
    ].join("\n"), { ...config, subject: "化学" });
    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(2);
    expect(questions[0]).toMatchObject({ questionType: "single", answer: "B", analysis: "乙符合反应条件。" });
    expect(questions[1]).toMatchObject({ questionType: "essay", answer: "2H₂+O₂=2H₂O" });
  });

  it("uses chemistry 答案与解析 but discards a subsequent 答案-only key", () => {
    const blocks = parseDocumentBlocks([
      "一、选择题", "1. 下列说法正确的是 A. 甲 B. 乙 C. 丙 D. 丁",
      "答案与解析", "1. C解析：丙符合要求。",
      "答案", "1. A", "2. B", "3. D",
    ].join("\n"), { ...config, subject: "化学" });
    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(1);
    expect(questions[0]).toMatchObject({ answer: "C", analysis: "丙符合要求。" });
    expect(blocks.some((block) => block.content === "答案")).toBe(false);
  });

  it("does not import an isolated chemistry answer-only section", () => {
    const blocks = parseDocumentBlocks([
      "一、选择题", "1. 下列说法正确的是 A. 甲 B. 乙 C. 丙 D. 丁",
      "答案", "1. D", "2. C",
    ].join("\n"), { ...config, subject: "化学" });
    expect(blocks.filter((block) => block.type === "question")).toHaveLength(1);
    expect(blocks.find((block) => block.type === "question")?.answer).toBeUndefined();
  });

  it("recognizes configured project headings without treating numbered exercises as headings", () => {
    const blocks = parseDocumentBlocks(
      [
        "专题闯关",
        "训练1 求 1+1。",
        "考向2：函数性质",
        "例2 求 2+2。",
      ].join("\n"),
      { ...config, projectTypeKeywords: ["专题闯关", "考向", "训练"] },
    );

    expect(blocks.map((block) => block.type)).toEqual([
      "groupTitle",
      "question",
      "groupTitle",
      "question",
    ]);
  });

  it("does not recognize removed project-type keywords", () => {
    const blocks = parseDocumentBlocks("课时对点练\n例1 求 1+1。", {
      ...config,
      projectTypeKeywords: [],
    });

    expect(blocks.some((block) => block.type === "groupTitle")).toBe(false);
  });

  it.each([
    ["B", "single"],
    ["（C）", "single"],
    ["Ａ", "single"],
    ["$\\mathrm{D}$", "single"],
    ["AC", "multiple"],
    ["A、C、D", "multiple"],
    ["（A，B）", "multiple"],
  ] as const)("recognizes math choice answers %s as %s", (answer, expected) => {
    const blocks = parseDocumentBlocks(
      ["一、选择题", "1. 下列结论正确的是 A. 甲 B. 乙 C. 丙 D. 丁", `答案：${answer}`].join("\n"),
      { ...config, subject: "数学" },
    );

    expect(blocks[1]).toMatchObject({ questionType: expected, answer });
  });

  it("uses the math answer to distinguish single from multiple even when the section disagrees", () => {
    const blocks = parseDocumentBlocks(
      [
        "一、多选题",
        "1. 下列结论正确的是 A. 甲 B. 乙 C. 丙 D. 丁",
        "答案：B",
        "二、单选题",
        "2. 下列结论正确的是 A. 甲 B. 乙 C. 丙 D. 丁",
        "答案：AC",
      ].join("\n"),
      { ...config, subject: "数学" },
    );

    expect(blocks.filter((block) => block.type === "question").map((block) => block.questionType))
      .toEqual(["single", "multiple"]);
  });

  it("recognizes a math choice answer when option text was not extracted", () => {
    const blocks = parseDocumentBlocks(
      ["一、选择题", "1. 判断哪个选项正确。", "答案：B、D"].join("\n"),
      { ...config, subject: "数学" },
    );

    expect(blocks[1]).toMatchObject({ questionType: "multiple", answer: "B、D", options: [] });
  });

  it("reclassifies math choice questions using answers in the trailing answer section", () => {
    const blocks = parseDocumentBlocks(
      [
        "一、选择题",
        "1. 下列结论正确的是 A. 甲 B. 乙 C. 丙 D. 丁",
        "2. 下列结论正确的是 A. 甲 B. 乙 C. 丙 D. 丁",
        "参考答案",
        "1. AC",
        "2. B",
      ].join("\n"),
      { ...config, subject: "数学" },
    );

    expect(blocks.filter((block) => block.type === "question").map((block) => block.questionType))
      .toEqual(["multiple", "single"]);
  });

  it("does not treat math variable answers as choice keys or change other subjects", () => {
    const source = ["一、多选题", "1. 判断下列结论 A. 甲 B. 乙 C. 丙 D. 丁", "答案：A=2"].join("\n");
    const mathBlocks = parseDocumentBlocks(source, { ...config, subject: "数学" });
    const mathFormulaBlocks = parseDocumentBlocks(
      ["一、单选题", "1. 判断下列结论 A. 甲 B. 乙 C. 丙 D. 丁", "答案：A=2，B=3"].join("\n"),
      { ...config, subject: "数学" },
    );
    const geographyBlocks = parseDocumentBlocks(
      source.replace("答案：A=2", "答案：A"), { ...config, subject: "地理" },
    );
    const nonChoiceBlocks = parseDocumentBlocks(
      ["例1 已知向量 A，求其模。", "答案：A"].join("\n"),
      { ...config, subject: "数学" },
    );

    expect(mathBlocks[1].questionType).toBe("multiple");
    expect(mathFormulaBlocks[1].questionType).toBe("single");
    expect(geographyBlocks[1].questionType).toBe("multiple");
    expect(nonChoiceBlocks[0].questionType).not.toBe("single");
    expect(nonChoiceBlocks[0].questionType).not.toBe("multiple");
  });

  it("keeps formulas and extracts inline options", () => {
    const blocks = parseDocumentBlocks(
      [
        "一、单项选择题",
        "1. 已知 $\\frac{x}{2}=1$，则 x 的值为 A. 1 B. 2 C. 3 D. 4",
        "答案：B",
        "解析：由等式两边同乘 2 得 x=2。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ type: "groupTitle", content: "一、单项选择题" });
    expect(blocks[1]).toMatchObject({
      type: "question",
      questionType: "single",
      content: "1. 已知 $\\frac{x}{2}=1$，则 x 的值为",
      options: ["1", "2", "3", "4"],
      answer: "B",
      analysis: "由等式两边同乘 2 得 x=2。",
    });
  });

  it("preserves print-style vector markers in question text and options", () => {
    const blocks = parseDocumentBlocks(
      [
        '1. 已知向量 <i class="math-vector">a</i>，则 A. <i class="math-vector">a</i> B. <i class="math-vector">0</i> C. 1 D. 2',
        "答案：A",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      content: '1. 已知向量 <i class="math-vector">a</i>，则',
      options: [
        '<i class="math-vector">a</i>',
        '<i class="math-vector">0</i>',
        "1",
        "2",
      ],
      answer: "A",
    });
  });

  it.each([
    ["【解答】", "由等式两边同乘 2 得 x=2。"],
    ["【解答】由等式两边同乘 2 得 x=2。", null],
  ])("treats %s as an analysis marker", (analysisLine, continuation) => {
    const blocks = parseDocumentBlocks(
      [
        "1. 已知 x/2=1，求 x。",
        analysisLine,
        continuation,
      ].filter((line): line is string => Boolean(line)).join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      content: "1. 已知 x/2=1，求 x。",
      analysis: "由等式两边同乘 2 得 x=2。",
    });
  });

  it.each(["4.", "４．"])("recognizes standalone question number %s after a summary", (number) => {
    const blocks = parseDocumentBlocks(
      [
        "3. 已知函数 f(x)，求其最小值。",
        "总结：注意定义域。",
        number,
        "已知集合 A={1,2}，写出其所有子集。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      type: "question",
      content: "3. 已知函数 f(x)，求其最小值。",
      summary: "注意定义域。",
    });
    expect(blocks[1]).toMatchObject({
      type: "question",
      content: `${number}\n已知集合 A={1,2}，写出其所有子集。`,
    });
  });

  it.each([
    ["4. 已知 y，求 y。", "4. 已知 y，求 y。"],
    ["４．已知 y，求 y。", "４．已知 y，求 y。"],
    ["4.\n已知 y，求 y。", "4.\n已知 y，求 y。"],
    ["４．\n已知 y，求 y。", "４．\n已知 y，求 y。"],
  ])("recovers question 4 after a numbered math summary: %s", (source, expected) => {
    const blocks = parseDocumentBlocks([
      "3．已知 x，求 x。",
      "总结：",
      "1. 先审题。",
      "2. 分类讨论。",
      "3. 复核结论。",
      source,
      "5．已知 z，求 z。",
    ].join("\n"), { ...config, subject: "数学" });
    const questions = blocks.filter((block) => block.type === "question");
    expect(questions.map((block) => block.content)).toEqual([
      "3．已知 x，求 x。",
      expected,
      "5．已知 z，求 z。",
    ]);
    expect(questions[0].summary).toBe("1. 先审题。\n2. 分类讨论。\n3. 复核结论。");
  });

  it("keeps numbered summary items when they do not introduce a new math question", () => {
    const blocks = parseDocumentBlocks([
      "3．已知 x，求 x。",
      "总结：",
      "1. 先审题。",
      "2. 分类讨论。",
      "3. 复核结论。",
      "4. 继续检查边界值。",
    ].join("\n"), { ...config, subject: "数学" });
    expect(blocks.filter((block) => block.type === "question")).toHaveLength(1);
    expect(blocks[0].summary).toContain("4. 继续检查边界值。");
  });

  it("recovers consecutive math questions when their number punctuation is missing", () => {
    const blocks = parseDocumentBlocks([
      "61.（苏教版必修第一册）指出下列语句中的全称量词或存在量词：",
      "（1）任意一个质数都是奇数；",
      "（2）所有实数的绝对值都是正数。",
      "本题考查全称量词与存在量词。",
      "62（苏教版必修第一册）试判断下列命题的真假：",
      "（1）∀x∈R，2x²-3x+4>0；",
      "（2）∃x∈N，x²≤x。",
      "63。已知集合 A={1,2}，求其子集个数。",
      "64. 求方程 x²=1 的解。",
    ].join("\n"), { ...config, subject: "数学" });

    expect(blocks.filter((block) => block.type === "question").map((block) => block.content)).toEqual([
      "61.（苏教版必修第一册）指出下列语句中的全称量词或存在量词：\n（1）任意一个质数都是奇数；\n（2）所有实数的绝对值都是正数。\n本题考查全称量词与存在量词。",
      "62. （苏教版必修第一册）试判断下列命题的真假：\n（1）∀x∈R，2x²-3x+4>0；\n（2）∃x∈N，x²≤x。",
      "63. 已知集合 A={1,2}，求其子集个数。",
      "64. 求方程 x²=1 的解。",
    ]);
  });

  it("recovers a missing first math question marker using the following numbered question", () => {
    const blocks = parseDocumentBlocks([
      "61: 已知 x+1=2，求 x。",
      "62. 已知 y+1=3，求 y。",
    ].join("\n"), { ...config, subject: "数学" });
    expect(blocks.filter((block) => block.type === "question").map((block) => block.content)).toEqual([
      "61. 已知 x+1=2，求 x。",
      "62. 已知 y+1=3，求 y。",
    ]);
  });

  it("does not mistake math expressions, quantities, or unanchored numbers for consecutive questions", () => {
    const text = [
      "61. 已知 x 的取值范围，求 x。",
      "62x+1=0 为另一个条件。",
      "62 个数据组成一组样本。",
      "63 已知另一个条件，求其值。",
      "64. 求最后一个问题的解。",
    ].join("\n");
    const mathBlocks = parseDocumentBlocks(text, { ...config, subject: "数学" });
    const otherBlocks = parseDocumentBlocks(text, { ...config, subject: "语文" });
    expect(mathBlocks.filter((block) => block.type === "question").map((block) => block.content)).toEqual([
      "61. 已知 x 的取值范围，求 x。\n62x+1=0 为另一个条件。\n62 个数据组成一组样本。",
      "63. 已知另一个条件，求其值。",
      "64. 求最后一个问题的解。",
    ]);
    expect(otherBlocks.filter((block) => block.type === "question")).toHaveLength(2);
  });

  it("keeps an established numbered list inside a summary", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 计算 1+1。",
        "总结：",
        "1. 先确定运算顺序。",
        "2.",
        "再进行计算。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      summary: "1. 先确定运算顺序。\n2.\n再进行计算。",
    });
  });

  it("recognizes bare option labels followed by whitespace", () => {
    const blocks = parseDocumentBlocks(
      [
        "一、单项选择题",
        "2. 设 a,b,c∈R，且 a>b，则下列不等式一定成立的是（ ）",
        "A a²>b²",
        "B ac²>bc²",
        "C a+c>b+c",
        "D. 1/a<1/b",
        "答案：C",
      ].join("\n"),
      config,
    );

    expect(blocks[1]).toMatchObject({
      type: "question",
      questionType: "single",
      options: ["a²>b²", "ac²>bc²", "a+c>b+c", "1/a<1/b"],
      answer: "C",
    });
  });

  it("extracts Word math-variable choice labels on consecutive lines", () => {
    const blocks = parseDocumentBlocks(
      [
        "一、单项选择题",
        "1. 过点 $A(1,\\sqrt{3})$、$B(4,2\\sqrt{3})$ 的直线倾斜角为（ ）",
        '<i class="math-variable">A</i>.30°　<i class="math-variable">B</i>.60°',
        '<i class="math-variable">C</i>.120°　<i class="math-variable">D</i>.150°',
        "答案：A",
        "解析：斜率为 $\\sqrt{3}/3$。",
      ].join("\n"),
      config,
    );

    expect(blocks[1]).toMatchObject({
      type: "question",
      questionType: "single",
      content: "1. 过点 $A(1,\\sqrt{3})$、$B(4,2\\sqrt{3})$ 的直线倾斜角为（ ）",
      options: ["30°", "60°", "120°", "150°"],
      answer: "A",
      analysis: "斜率为 $\\sqrt{3}/3$。",
    });
  });

  it("extracts LaTeX-rendered choice labels while keeping option formulas", () => {
    const blocks = parseDocumentBlocks(
      [
        "一、单项选择题",
        "2. 角的大小为（ ） $A$. $30^\\circ$ $B$. $60^\\circ$",
        "$C$. $120^\\circ$ $\\mathrm{D}$. $150^\\circ$",
        "答案：B",
      ].join("\n"),
      config,
    );

    expect(blocks[1]).toMatchObject({
      type: "question",
      content: "2. 角的大小为（ ）",
      options: ["$30^\\circ$", "$60^\\circ$", "$120^\\circ$", "$150^\\circ$"],
      answer: "B",
    });
  });

  it("does not mistake inline mathematical variables for option labels", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 已知 $A$ 是点、$B$ 是线段且 $C$ 是角，求 $D$ 的值。",
        "已知 $A$ 和 $B$ 满足上述条件。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      options: [],
    });
  });

  it("recognizes mixed bare and punctuated inline option labels", () => {
    const blocks = parseDocumentBlocks(
      [
        "一、单项选择题",
        "3. 请选择正确结论 A. 甲 B 乙 C、丙 D 丁",
        "答案：B",
      ].join("\n"),
      config,
    );

    expect(blocks[1]).toMatchObject({
      type: "question",
      content: "3. 请选择正确结论",
      options: ["甲", "乙", "丙", "丁"],
      answer: "B",
    });
  });

  it("keeps four set-builder choices after comparison normalization", () => {
    const normalized = normalizePlainMathText(
      "4.已知集合A={x|1<x<2026},B={x|x≤a}.若A⊆B,则实数a的取值范围为( ) A. {a|a≥2026} B. {a|a>2026} C. {a|a≥1} D. {a|a>1}",
    );
    const blocks = parseDocumentBlocks(normalized, config);

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      questionType: "single",
      options: [
        "${a|a\\ge 2026}$",
        "{a|a>2026}",
        "${a|a\\ge 1}$",
        "{a|a>1}",
      ],
    });
  });

  it("does not treat bare variable names as options outside a choice section", () => {
    const blocks = parseDocumentBlocks(
      "1. 已知集合 A 是集合 B 的子集，且 B 是集合 C 的子集，证明 A 是集合 C 的子集。",
      config,
    );

    expect(blocks[0]).toMatchObject({
      type: "question",
      content: "1. 已知集合 A 是集合 B 的子集，且 B 是集合 C 的子集，证明 A 是集合 C 的子集。",
      options: [],
    });
  });

  it.each([
    "一、选择题",
    "一、单选题",
    "二、多选题",
    "三、填空题",
    "四、解答题",
  ])("recognizes %s as a question-section title", (heading) => {
    const blocks = parseDocumentBlocks(
      [heading, "1. 示例题目。"].join("\n"),
      { ...config, headingKeywords: [] },
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ type: "groupTitle", content: heading });
    expect(blocks[1]).toMatchObject({ type: "question" });
  });

  it.each([
    [
      "一、选择题（本题共8小题，每小题5分，共40分，在每小题给出的四个选项中，只有一项是符合题目要求的。）",
      "single",
    ],
    [
      "二、多选题（本大题共3小题，每小题6分，共18分，在每小题给出的选项中，部分选对得部分分。）",
      "multiple",
    ],
    [
      "一 \u200B、 选 择 题 （本题共8小题，每小题5分，共40分）",
      "single",
    ],
    [
      "二\u2060、 多 项 选 择 题：本大题共3小题，每小题6分",
      "multiple",
    ],
  ] as const)("recognizes noisy extracted section heading %s", (heading, questionType) => {
    const blocks = parseDocumentBlocks(
      [heading, "1. 示例题目 A. 甲 B. 乙 C. 丙 D. 丁"].join("\n"),
      { ...config, headingKeywords: [] },
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ type: "groupTitle", content: heading });
    expect(blocks[1]).toMatchObject({ type: "question", questionType });
  });

  it.each([
    ["（本小题12分）1. 已知 x=1，求 x+1。", "1. 已知 x=1，求 x+1。"],
    ["1.（本题10分）已知 x=1，求 x+1。", "1.已知 x=1，求 x+1。"],
    ["２．（本题满分１０分）已知 x=1，求 x+1。", "２．已知 x=1，求 x+1。"],
    ["例3（本题共8分）已知 x=1，求 x+1。", "例3已知 x=1，求 x+1。"],
  ])("filters a leading score annotation from question text: %s", (source, expected) => {
    const blocks = parseDocumentBlocks(source, config);

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      content: expected,
    });
  });

  it("drops a standalone score annotation before a question", () => {
    const blocks = parseDocumentBlocks(
      ["（本题满分10分）", "1. 已知 x=1，求 x+1。"].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      content: "1. 已知 x=1，求 x+1。",
    });
  });

  it("keeps score wording when it is part of the question body", () => {
    const source = [
      "1. 某试卷的标注如下。",
      "（本题10分）",
      "判断这一表述是否规范。",
    ].join("\n");
    const blocks = parseDocumentBlocks(source, config);

    expect(blocks[0]).toMatchObject({
      type: "question",
      content: source,
    });
  });

  it.each([
    "分析：注意题目中的隐含条件。",
    "【分析】注意题目中的隐含条件。",
    "分析 注意题目中的隐含条件。",
  ])("classifies %s as summary instead of analysis", (analysisLine) => {
    const blocks = parseDocumentBlocks(
      [
        "1. 计算 1+1。",
        "答案：2",
        "解析：直接计算即可。",
        analysisLine,
      ].join("\n"),
      config,
    );

    expect(blocks[0]).toMatchObject({
      answer: "2",
      analysis: "直接计算即可。",
      summary: "注意题目中的隐含条件。",
    });
  });

  it("keeps document images in the question stem after option lines", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 如图，判断下列结论。",
        "A. 甲 B. 乙 C. 丙 D. 丁",
        "![文档图片](/api/files/file-1/assets/rId5)",
        "答案：A",
        "解析：由图可知。",
      ].join("\n"),
      config,
    );

    expect(blocks[0]).toMatchObject({
      type: "question",
      content: "1. 如图，判断下列结论。\n![文档图片](/api/files/file-1/assets/rId5)",
      options: ["甲", "乙", "丙", "丁"],
      answer: "A",
      analysis: "由图可知。",
    });
  });

  it("uses section context and multi-letter answers to distinguish multiple choice", () => {
    const blocks = parseDocumentBlocks(
      [
        "一、多项选择题",
        "1. 下列结论正确的是",
        "A. 集合 A 是集合 B 的子集",
        "B. 点 A 在直线 l 上",
        "C. 函数 f(x) 单调递增",
        "D. 向量 a 与 b 平行",
        "答案：A、C",
      ].join("\n"),
      config,
    );

    expect(blocks[1]).toMatchObject({
      type: "question",
      questionType: "multiple",
      options: [
        "集合 A 是集合 B 的子集",
        "点 A 在直线 l 上",
        "函数 f(x) 单调递增",
        "向量 a 与 b 平行",
      ],
      answer: "A、C",
    });
  });

  it("extracts options that share a line with the first question image in a multiple-choice section", () => {
    const blocks = parseDocumentBlocks(
      [
        "二、多项选择题：本大题共4小题，共24分。",
        "9. 已知全集为 U，则下图阴影部分表示正确的为（　）",
        "![文档图片](/api/files/file-1/assets/rId5) A. $C_A(A \\cap B)$ B. $(C_U A) \\cap (C_U B)$ C. $(C_U B) \\cap A$ D. $C_U(A \\cap B)$",
        "答案：AC",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[1]).toMatchObject({
      type: "question",
      questionType: "multiple",
      content: [
        "9. 已知全集为 U，则下图阴影部分表示正确的为（　）",
        "![文档图片](/api/files/file-1/assets/rId5)",
      ].join("\n"),
      options: [
        "$C_A(A \\cap B)$",
        "$(C_U A) \\cap (C_U B)$",
        "$(C_U B) \\cap A$",
        "$C_U(A \\cap B)$",
      ],
      answer: "AC",
    });
  });

  it("recognizes parenthesized option labels and keeps circled numbering in the stem", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 请选择正确答案",
        "(A) 甲 (B) 乙 (C) 丙 (D) 丁",
        "答案：D",
        "2. 比较下列各组结论：",
        "① 甲成立；② 乙不成立；③ 丙成立。",
        "答案：①③",
      ].join("\n"),
      config,
    );

    expect(blocks[0].options).toEqual(["甲", "乙", "丙", "丁"]);
    expect(blocks[1]).toMatchObject({
      content: "2. 比较下列各组结论：\n① 甲成立；② 乙不成立；③ 丙成立。",
      options: [],
      answer: "①③",
    });
  });

  it("maps an embedded math reference-answer and scoring heading to unanswered questions", () => {
    const blocks = parseDocumentBlocks([
      "安徽省八校高三数学联考试卷",
      "一、选择题",
      "1. 计算 1+1 的值 A. 1 B. 2 C. 3 D. 4",
      "2. 判断不等式 A. 对 B. 错 C. 未知 D. 均不对",
      "二、填空题",
      "3. 求方程 x+2=0 的根：____。",
      "安徽省八校联考数学参考答案与评分细则：1. B 由计算可知 1+1=2。",
      "2 AC 根据条件可排除其他选项。",
      "3. -2 代入原方程验证。",
    ].join("\n"), { ...config, subject: "数学" });
    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(3);
    expect(questions.map((q) => q.answer)).toEqual(["B", "AC", "-2"]);
    expect(questions.map((q) => q.analysis)).toEqual([
      "由计算可知 1+1=2。",
      "根据条件可排除其他选项。",
      "代入原方程验证。",
    ]);
    expect(questions.map((q) => q.questionType)).toEqual(["single", "multiple", "short"]);
    expect(blocks.every((block) => !block.content.includes("参考答案"))).toBe(true);
  });

  it.each(["解析", "评分细则", "评分标准"])(
    "maps a math solution section labelled %s even without 答案",
    (heading) => {
      const blocks = parseDocumentBlocks([
        "1. 选择正确结论 A. 甲 B. 乙 C. 丙 D. 丁",
        "2. 求 x+1=2 的解：____。",
        heading,
        "1. C 故选择第三项。",
        "2. $1$ 解得 x=1。",
      ].join("\n"), { ...config, subject: "数学" });
      expect(blocks.filter((block) => block.type === "question")).toHaveLength(2);
      expect(blocks.map((block) => block.answer)).toEqual(["C", "$1$"]);
      expect(blocks.map((block) => block.analysis)).toEqual([
        "故选择第三项。",
        "解得 x=1。",
      ]);
    },
  );

  it("splits compact choice keys from the actual math paper's scoring guide", () => {
    const blocks = parseDocumentBlocks([
      "1. 命题 p 的否定是哪项 A. 甲 B. 乙 C. 丙 D. 丁",
      "2. 求集合的交集 A. 甲 B. 乙 C. 丙 D. 丁",
      "3. 判断对数不等式 A. 甲 B. 乙 C. 丙 D. 丁",
      "2027 届高三 10 月教学质量检测·数学参考答案、解析及评分细则",
      "1.A 命题 p 的否定为全称命题。故选 A。",
      "2. D M={x|x>1}，所以选择 D。",
      "3. B 由对数的单调性可知结论成立。",
    ].join("\n"), { ...config, subject: "数学" });
    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(3);
    expect(questions.map((q) => q.answer)).toEqual(["A", "D", "B"]);
    expect(questions[0].analysis).toContain("命题 p 的否定");
    expect(questions[1].analysis).toContain("M={x|x>1}");
    expect(questions[2].analysis).toContain("对数的单调性");
  });

  it("keeps inline math prose about 解析 when the questions already have answers", () => {
    const blocks = parseDocumentBlocks([
      "1. 解析几何的基本运算 A. 甲 B. 乙 C. 丙 D. 丁",
      "答案：A",
      "2. 求出解析式。",
      "答案：x=2",
      "3. 已知 f(x)，求解析式。",
    ].join("\n"), { ...config, subject: "数学" });
    expect(blocks.filter((block) => block.type === "question")).toHaveLength(3);
    expect(blocks.filter((block) => block.type === "question").map((q) => q.answer))
      .toEqual(["A", "x=2", undefined]);
  });

  it("maps a trailing 答案与解析 section back to numbered questions", () => {
    const blocks = parseDocumentBlocks(
      [
        "一、单项选择题",
        "1. 计算 1+1 的值 A. 1 B. 2 C. 3 D. 4",
        "2. 判断下列说法：① 甲正确；② 乙错误。 A. 仅① B. 仅② C. ①② D. 都不正确",
        "答案与解析",
        "1. 【答案】B",
        "【解析】直接计算可得 1+1=2。",
        "【总结】注意基本运算。",
        "2. 答案：C 解析：两项判断均成立。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(3);
    expect(blocks[1]).toMatchObject({
      type: "question",
      content: "1. 计算 1+1 的值",
      options: ["1", "2", "3", "4"],
      answer: "B",
      analysis: "直接计算可得 1+1=2。",
      summary: "注意基本运算。",
    });
    expect(blocks[2]).toMatchObject({
      type: "question",
      content: "2. 判断下列说法：① 甲正确；② 乙错误。",
      options: ["仅①", "仅②", "①②", "都不正确"],
      answer: "C",
      analysis: "两项判断均成立。",
    });
  });

  it("associates a Word math paper's final 答案以及解析 with the original questions", () => {
    const blocks = parseDocumentBlocks(
      [
        "一、选择题",
        "1. 计算 1+1。 A. 1 B. 2 C. 3 D. 4",
        "2. 判断命题。 A. 甲 B. 乙 C. 丙 D. 丁",
        "3. 判断函数单调性。 A. 甲 B. 乙 C. 丙 D. 丁",
        "4. 已知三角形，求角度。 A. 甲 B. 乙 C. 丙 D. 丁",
        "5. 圆锥的轴截面有什么性质？ A. 甲 B. 乙 C. 丙 D. 丁",
        "17. 求证三角形为等腰三角形。",
        "答案以及解析",
        "1.答案：D",
        "解析：由题意可得D。",
        "2.答案：C",
        "解析：复数的虚部为正。",
        "3【答案】C",
        "4.答案：C",
        "解析：解得结论。",
        "5答案：B",
        "解析：轴截面为正三角形。",
        "17解：（1）由余弦定理可证。",
        "（2）再由正弦定理得到结论。",
      ].join("\n"),
      config,
    );
    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(6);
    expect(questions.map((question) => question.answer)).toEqual([
      "D", "C", "C", "C", "B", "（1）由余弦定理可证。\n（2）再由正弦定理得到结论。",
    ]);
    expect(questions[0].analysis).toBe("由题意可得D。");
    expect(questions[4].analysis).toBe("轴截面为正三角形。");
    expect(questions.every((question) => !question.content.includes("答案以及解析"))).toBe(true);
  });

  it("classifies 分析 markers in a trailing solution section as summary", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 计算 1+1 的值 A. 1 B. 2 C. 3 D. 4",
        "答案与解析",
        "1. 【答案】B",
        "【解析】直接计算可得。",
        "【分析】注意基础运算规则。",
      ].join("\n"),
      config,
    );

    expect(blocks[0]).toMatchObject({
      answer: "B",
      analysis: "直接计算可得。",
      summary: "注意基础运算规则。",
    });
  });

  it("supports 答案和解析, full-width numbers, and continuation paragraphs", () => {
    const blocks = parseDocumentBlocks(
      [
        "１．写出方程 x=1 的解。",
        "２．证明两个偶数之和仍为偶数。",
        "答案和解析：",
        "１．答案：x=1。",
        "解析：代入原方程即可。",
        "２．【答案】命题成立。【解析】设两个偶数分别为 2m 和 2n。",
        "其和为 2(m+n)，所以仍为偶数。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      answer: "x=1。",
      analysis: "代入原方程即可。",
    });
    expect(blocks[1]).toMatchObject({
      answer: "命题成立。",
      analysis: "设两个偶数分别为 2m 和 2n。\n其和为 2(m+n)，所以仍为偶数。",
    });
  });

  it.each([
    "参考答案",
    "答案",
    "答案解析",
    "参考答案及解析",
    "参考答案与解析",
  ])("maps an unlabelled trailing %s section and treats 详解 as analysis", (heading) => {
    const blocks = parseDocumentBlocks(
      [
        "1. 计算集合运算的结果 A. 甲 B. 乙 C. 丙 D. 丁",
        "2. 判断复数等式 A. 甲 B. 乙 C. 丙 D. 丁",
        heading,
        "1. D",
        "【详解】由集合定义直接计算可得。",
        "2. C",
        "详解：设复数 z=a+bi，再比较实部与虚部。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      answer: "D",
      analysis: "由集合定义直接计算可得。",
    });
    expect(blocks[1]).toMatchObject({
      answer: "C",
      analysis: "设复数 z=a+bi，再比较实部与虚部。",
    });
  });

  it("treats numbered sub-question detail markers as analysis", () => {
    const blocks = parseDocumentBlocks(
      [
        "18. 已知函数 f(x)，完成下列各问。",
        "答案与解析",
        "18. 【答案】（1）命题成立；（2）x=2。",
        "【小问1详解】先证明函数在区间上单调。",
        "小问2详解：再代入边界条件求得 x=2。",
        "【小问３详解】最后检验结果满足原条件。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      answer: "（1）命题成立；（2）x=2。",
      analysis: [
        "【小问1详解】先证明函数在区间上单调。",
        "小问2详解：再代入边界条件求得 x=2。",
        "【小问３详解】最后检验结果满足原条件。",
      ].join("\n"),
    });
  });

  it("keeps standalone numbered sub-question detail headings in analysis", () => {
    const blocks = parseDocumentBlocks(
      [
        "21. 已知函数 f(x)，完成下列各问。",
        "【解析】",
        "【分析】（1）先构造辅助函数并讨论单调性。",
        "（2）再利用根的关系完成证明。",
        "【小问 1 详解】",
        "先研究辅助函数的导数符号。",
        "【小问 2 详解】",
        "再代入边界条件得到结论。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      analysis: [
        "【小问 1 详解】",
        "先研究辅助函数的导数符号。",
        "【小问 2 详解】",
        "再代入边界条件得到结论。",
      ].join("\n"),
      summary: [
        "（1）先构造辅助函数并讨论单调性。",
        "（2）再利用根的关系完成证明。",
      ].join("\n"),
    });
  });

  it("recognizes numbered sub-question detail markers in inline answer regions", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 已知函数 f(x)，完成两个小问。",
        "答案：（1）递增；（2）最小值为 0。",
        "【小问1详解】由导数恒正可知函数递增。",
        "小问2详解 根据单调性可得最小值为 0。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      answer: "（1）递增；（2）最小值为 0。",
      analysis: "【小问1详解】由导数恒正可知函数递增。\n小问2详解 根据单调性可得最小值为 0。",
    });
  });

  it("maps compact answer keys from a trailing 答案 section", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 第一题 A. 甲 B. 乙 C. 丙 D. 丁",
        "2. 第二题 A. 甲 B. 乙 C. 丙 D. 丁",
        "3. 第三题 A. 甲 B. 乙 C. 丙 D. 丁",
        "答案",
        "1. A  2. C  3. D",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(3);
    expect(blocks.map((block) => block.answer)).toEqual(["A", "C", "D"]);
  });

  it("maps a horizontal table answer key back to numbered questions", () => {
    const answerTable = '<table class="document-table"><tbody>'
      + '<tr><td>题号</td><td>1</td><td>2</td><td>3</td></tr>'
      + '<tr><td>答案</td><td>A</td><td>BC</td><td>D</td></tr>'
      + '</tbody></table>';
    const blocks = parseDocumentBlocks(
      [
        "1. 第一题 A. 甲 B. 乙 C. 丙 D. 丁",
        "2. 第二题 A. 甲 B. 乙 C. 丙 D. 丁",
        "3. 第三题 A. 甲 B. 乙 C. 丙 D. 丁",
        "参考答案",
        answerTable,
      ].join("\n"),
      config,
    );

    expect(blocks.map((block) => block.answer)).toEqual(["A", "BC", "D"]);
    expect(blocks.map((block) => block.questionType)).toEqual(["single", "multiple", "single"]);
  });

  it("maps a vertical table answer key back to numbered questions", () => {
    const answerTable = '<table class="document-table"><tbody>'
      + '<tr><th>题号</th><th>答案</th></tr>'
      + '<tr><td>1</td><td>B</td></tr>'
      + '<tr><td>2</td><td>A、D</td></tr>'
      + '</tbody></table>';
    const blocks = parseDocumentBlocks(
      [
        "1. 第一题 A. 甲 B. 乙 C. 丙 D. 丁",
        "2. 第二题 A. 甲 B. 乙 C. 丙 D. 丁",
        "答案",
        answerTable,
      ].join("\n"),
      config,
    );

    expect(blocks.map((block) => block.answer)).toEqual(["B", "A、D"]);
  });

  it("keeps a data table inside the question stem", () => {
    const dataTable = '<table class="document-table"><tbody>'
      + '<tr><td>X</td><td>0</td><td>1</td><td>2</td></tr>'
      + '<tr><td>P</td><td>$k(1-\\alpha)^2$</td><td>$k\\alpha$</td><td>$k$</td></tr>'
      + '</tbody></table>';
    const blocks = parseDocumentBlocks(
      [
        "18. 某商品购买数量 X 的分布列如下：",
        dataTable,
        "求 X 的数学期望。",
        "答案：略",
      ].join("\n"),
      config,
    );

    expect(blocks[0]).toMatchObject({
      type: "question",
      content: `18. 某商品购买数量 X 的分布列如下：\n${dataTable}\n求 X 的数学期望。`,
      answer: "略",
    });
  });

  it("keeps numbered sub-question answers together before trailing analysis", () => {
    const blocks = parseDocumentBlocks(
      [
        "2. 前一道题。",
        "18. 已知函数 f(x)，完成下列各问。",
        "答案与解析",
        "18. （1）证明见解析；",
        "（2）（i）证明见解析；（ii）$m\\le e-1$。",
        "【详解】（1）解法一：先研究函数的单调性。",
        "再由零点存在性完成证明。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[1]).toMatchObject({
      content: "18. 已知函数 f(x)，完成下列各问。",
      answer: "（1）证明见解析；\n（2）（i）证明见解析；（ii）$m\\le e-1$。",
      analysis: "（1）解法一：先研究函数的单调性。\n再由零点存在性完成证明。",
    });
    expect(blocks[0].answer).toBeUndefined();
  });

  it("does not reinterpret an inline 答案 label as a trailing answer section", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 第一题 A. 甲 B. 乙 C. 丙 D. 丁",
        "答案",
        "A",
        "解析：第一题解析。",
        "2. 第二题 A. 甲 B. 乙 C. 丙 D. 丁",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ answer: "A", analysis: "第一题解析。" });
    expect(blocks[1]).toMatchObject({ content: "2. 第二题" });
    expect(blocks[1].answer).toBeUndefined();
    expect(blocks[1].analysis).toBeUndefined();
  });

  it("splits keyword-labelled questions without requiring a separator", () => {
    const blocks = parseDocumentBlocks(
      [
        "例1已知函数 f(x)=x+1，求 f(1)。",
        "练习1计算 2+2 的值。",
        "变式1若 x+1=3，求 x。",
        "拓展题1证明两个奇数之和为偶数。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(4);
    expect(blocks.map((block) => block.type)).toEqual([
      "question",
      "question",
      "question",
      "question",
    ]);
    expect(blocks.map((block) => block.content)).toEqual([
      "例1已知函数 f(x)=x+1，求 f(1)。",
      "练习1计算 2+2 的值。",
      "变式1若 x+1=3，求 x。",
      "拓展题1证明两个奇数之和为偶数。",
    ]);
  });

  it("recognizes decorated and full-width keyword labels", () => {
    const blocks = parseDocumentBlocks(
      [
        "【例１】已知 x=1，求 x+1。",
        "变式（2）求方程 x=2 的解。",
        "拓展三证明命题成立。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(3);
    expect(blocks.every((block) => block.type === "question")).toBe(true);
  });

  it("keeps prose as a knowledge block instead of inventing a question", () => {
    const blocks = parseDocumentBlocks(
      "集合是由确定对象组成的整体。\n集合中的对象称为元素。",
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "knowledge",
      content: "集合是由确定对象组成的整体。\n集合中的对象称为元素。",
    });
  });

  it("separates a textbook section heading from its learning-objective knowledge block", () => {
    const blocks = parseDocumentBlocks(
      [
        "1.4.2 充要条件",
        "学习目标 通过对典型数学命题的梳理，理解充要条件的意义。",
        "理解数学定义与充要条件的关系。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      type: "groupTitle",
      content: "1.4.2 充要条件",
    });
    expect(blocks[1]).toMatchObject({
      type: "knowledge",
      content: [
        "学习目标 通过对典型数学命题的梳理，理解充要条件的意义。",
        "理解数学定义与充要条件的关系。",
      ].join("\n"),
    });
  });

  it.each([
    "教学目标 理解充分条件与必要条件。",
    "教 学 目 标 理解充分条件与必要条件。",
    "【教学目标】理解充分条件与必要条件。",
    "学习目标 理解充分条件与必要条件。",
    "学 习 目 标 理解充分条件与必要条件。",
    "【学习目标】理解充分条件与必要条件。",
  ])("starts a knowledge block at objective label %s", (objectiveLine) => {
    const blocks = parseDocumentBlocks(
      ["1. 已知命题 p，判断其真假。", objectiveLine].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ type: "question" });
    expect(blocks[1]).toMatchObject({
      type: "knowledge",
      content: objectiveLine,
    });
  });

  it.each([
    "引入 从生活中的分类现象认识集合。",
    "【引入】从生活中的分类现象认识集合。",
  ])("starts a knowledge block at lecture intro label %s", (introLine) => {
    const blocks = parseDocumentBlocks(
      [
        "例1 已知集合 A={1,2}，求元素个数。",
        "解析：直接数出集合中的元素即可。",
        introLine,
        "集合是由确定对象组成的整体。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ type: "question" });
    expect(blocks[1]).toMatchObject({
      type: "knowledge",
      content: `${introLine}\n集合是由确定对象组成的整体。`,
    });
  });

  it("starts separate knowledge blocks at numbered angle and exploration labels", () => {
    const blocks = parseDocumentBlocks(
      [
        "例1 判断给定对象能否构成集合。",
        "解析：依据集合元素的确定性判断。",
        "角度1 描述法表示集合",
        "描述法适用于元素不便逐一列举的集合。",
        "角度２：列举法表示集合",
        "列举法适用于元素较少的集合。",
        "探究三 集合元素的互异性",
        "集合中的元素不能重复。",
      ].join("\n"),
      config,
    );

    expect(blocks.map((block) => block.type)).toEqual([
      "question",
      "knowledge",
      "knowledge",
      "knowledge",
    ]);
    expect(blocks.slice(1).map((block) => block.content)).toEqual([
      "角度1 描述法表示集合\n描述法适用于元素不便逐一列举的集合。",
      "角度２：列举法表示集合\n列举法适用于元素较少的集合。",
      "探究三 集合元素的互异性\n集合中的元素不能重复。",
    ]);
  });

  it("splits numbered knowledge-point sections into independent knowledge blocks", () => {
    const blocks = parseDocumentBlocks(
      [
        "第一章 集合",
        "知识点一：集合的概念",
        "集合中的元素具有确定性。",
        "知识点二、集合的表示",
        "列举法和描述法均可表示集合。",
        "知识点三",
        "集合元素不能重复。",
        "例1 求集合 A 的元素个数。",
      ].join("\n"),
      config,
    );

    expect(blocks.map((block) => block.type)).toEqual([
      "groupTitle", "knowledge", "knowledge", "knowledge", "question",
    ]);
    expect(blocks[0].content).toBe("第一章 集合");
    expect(blocks.slice(1, 4).map((block) => block.content)).toEqual([
      "知识点一：集合的概念\n集合中的元素具有确定性。",
      "知识点二、集合的表示\n列举法和描述法均可表示集合。",
      "知识点三\n集合元素不能重复。",
    ]);
  });

  it.each([
    "知识点1 基本概念",
    "知 识 点 ２：基本性质",
    "知识点第十、综合应用",
    "【知识点三】集合运算",
    "［知识点４］集合关系",
  ])("recognizes numbered knowledge-point marker %s", (marker) => {
    const blocks = parseDocumentBlocks(
      ["引入 基础说明。", "概念介绍。", marker, "后续内容。"].join("\n"),
      config,
    );

    expect(blocks.map((block) => block.type)).toEqual(["knowledge", "knowledge"]);
    expect(blocks[1].content).toBe(`${marker}\n后续内容。`);
  });

  it("does not split ordinary sentences mentioning knowledge points", () => {
    const blocks = parseDocumentBlocks(
      ["知识点一共有三类，需要依次学习。", "本段说明知识点一的含义。"].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: "knowledge" });
  });

  it("splits numbered 考法 sections into separate knowledge blocks between questions", () => {
    const blocks = parseDocumentBlocks(
      [
        "例1 求集合 A 的元素个数。",
        "解析：逐个数出元素即可。",
        "考法1 集合的表示方法",
        "列举法适用于元素较少的集合。",
        "考法２：集合间的关系",
        "子集关系具有传递性。",
        "【考法三】集合运算",
        "交集是两个集合的公共元素构成的集合。",
        "例2 求 A 与 B 的交集。",
      ].join("\n"),
      config,
    );

    expect(blocks.map((block) => block.type)).toEqual([
      "question", "knowledge", "knowledge", "knowledge", "question",
    ]);
    expect(blocks.slice(1, 4).map((block) => block.content)).toEqual([
      "考法1 集合的表示方法\n列举法适用于元素较少的集合。",
      "考法２：集合间的关系\n子集关系具有传递性。",
      "【考法三】集合运算\n交集是两个集合的公共元素构成的集合。",
    ]);
    expect(blocks.slice(1, 4).map((block) => block.knowledgeTitle)).toEqual([
      "考法1 集合的表示方法",
      "考法２：集合间的关系",
      "【考法三】集合运算",
    ]);
  });

  it.each([
    "考法1",
    "考 法 2：分类讨论",
    "考法第十、综合应用",
    "【考法１０】分类讨论",
  ])("recognizes numbered 考法 label %s at a knowledge boundary", (label) => {
    const blocks = parseDocumentBlocks(
      ["探究1 基本性质", "性质说明。", label, "具体考法的讲解。"].join("\n"),
      config,
    );

    expect(blocks.map((block) => block.type)).toEqual(["knowledge", "knowledge"]);
    expect(blocks[1].content).toBe(`${label}\n具体考法的讲解。`);
  });

  it("does not split ordinary prose merely mentioning 考法", () => {
    const blocks = parseDocumentBlocks(
      ["考法分析应结合具体情境。", "本段介绍考法1的适用条件。"].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: "knowledge" });
  });

  it("separates document title and information before structured content", () => {
    const blocks = parseDocumentBlocks(
      [
        "2026 年春季学期数学阶段检测",
        "考试时间：90 分钟",
        "满分：100 分",
        "一、单项选择题",
        "1. 计算 1+1 的值 A. 1 B. 2 C. 3 D. 4",
        "答案：B",
      ].join("\n"),
      config,
    );

    expect(blocks.map((block) => block.type)).toEqual([
      "documentTitle",
      "documentInfo",
      "groupTitle",
      "question",
    ]);
    expect(blocks[0].content).toBe("2026 年春季学期数学阶段检测");
    expect(blocks[1].content).toBe("考试时间：90 分钟\n满分：100 分");
  });

  it("keeps unlabelled essay solution steps out of the question stem", () => {
    const blocks = parseDocumentBlocks(
      [
        "四、例题精讲",
        "例1 已知椭圆 E，(1) 求切点坐标；(2) 证明存在常数 λ，并求 λ 的值。",
        "由 T(2,1) 知直线斜率，可设辅助直线方程。",
        "联立两条直线可得交点 P 的坐标。",
        "故存在常数 λ，使等式成立。",
        "【答案】(1) T(2,1)；(2) λ=4/5。",
        "【解析】代入椭圆方程并利用判别式求解。",
        "【总结】利用直线与圆锥曲线的位置关系。",
      ].join("\n"),
      config,
    );

    expect(blocks[1]).toMatchObject({
      type: "question",
      questionType: "essay",
      content: "例1 已知椭圆 E，(1) 求切点坐标；(2) 证明存在常数 λ，并求 λ 的值。",
      answer: "(1) T(2,1)；(2) λ=4/5。",
      summary: "利用直线与圆锥曲线的位置关系。",
    });
    expect(blocks[1].analysis).toBe([
      "由 T(2,1) 知直线斜率，可设辅助直线方程。",
      "联立两条直线可得交点 P 的坐标。",
      "故存在常数 λ，使等式成立。",
      "代入椭圆方程并利用判别式求解。",
    ].join("\n"));
  });

  it("treats legacy 解： markers and their continuation as analysis", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 计算 $x^2=4$ 的所有实数解。",
        "解：两边开平方，得到 $x=\\pm 2$。",
        "所以原方程有两个实数解。",
        "答案：$x=\\pm 2$。",
      ].join("\n"),
      { ...config, answerKeywords: [...config.answerKeywords, "解："] },
    );

    expect(blocks[0]).toMatchObject({
      content: "1. 计算 $x^2=4$ 的所有实数解。",
      answer: "$x=\\pm 2$。",
      analysis: "两边开平方，得到 $x=\\pm 2$。\n所以原方程有两个实数解。",
    });
  });

  it("keeps answer continuation paragraphs in the answer field", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 写出方程的解。",
        "答案：第一种情形为 x=1。",
        "第二种情形为 x=-1。",
        "解析：分别代入验证。",
      ].join("\n"),
      config,
    );

    expect(blocks[0]).toMatchObject({
      answer: "第一种情形为 x=1。\n第二种情形为 x=-1。",
      analysis: "分别代入验证。",
    });
  });

  it("keeps a standalone proof requirement in the question stem", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 已知函数 f(x) 在定义域内连续。",
        "证明：函数 f(x) 在该区间上存在零点。",
        "答案：命题成立。",
        "解析：使用零点存在定理。",
      ].join("\n"),
      config,
    );

    expect(blocks[0]).toMatchObject({
      content: "1. 已知函数 f(x) 在定义域内连续。\n证明：函数 f(x) 在该区间上存在零点。",
      answer: "命题成立。",
      analysis: "使用零点存在定理。",
    });
  });

  it("promotes an unnumbered prompt to a question when a following solution starts with 解", () => {
    const blocks = parseDocumentBlocks(
      [
        "【真题体验】",
        "(2021·新高考Ⅰ卷)已知数列 {an} 满足递推关系。",
        "(1) 写出偶数项子列的通项公式；",
        "(2) 求 {an} 的前 20 项和。",
        "解 (1) 由递推关系可得偶数项构成等差数列。",
        "所以可求得通项公式。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ type: "groupTitle", content: "【真题体验】" });
    expect(blocks[1]).toMatchObject({
      type: "question",
      content: expect.stringContaining("(2021·新高考Ⅰ卷)已知数列"),
      analysis: "(1) 由递推关系可得偶数项构成等差数列。\n所以可求得通项公式。",
    });
  });

  it("promotes an unnumbered prompt when the following analysis uses 解析", () => {
    const blocks = parseDocumentBlocks(
      [
        "若函数 f(x) 满足给定条件，求参数 a 的范围。",
        "解析：由判别式非负可得参数约束。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      analysis: "由判别式非负可得参数约束。",
    });
  });

  it("recognizes a labelled proof after an existing proof request", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 求证函数 f(x) 在该区间上存在零点。",
        "证明：由连续性和端点异号可得结论。",
        "答案：命题成立。",
      ].join("\n"),
      config,
    );

    expect(blocks[0]).toMatchObject({
      content: "1. 求证函数 f(x) 在该区间上存在零点。",
      answer: "命题成立。",
      analysis: "由连续性和端点异号可得结论。",
    });
  });

  it("treats bare 解 as the start of analysis", () => {
    const blocks = parseDocumentBlocks(
      [
        "2. 已知数列 {an}，求其通项公式。",
        "解 （1）因为 $4S_n+1=3S_n-9$，",
        "所以可得 $a_n=-\\frac{3^{n+1}}{4^n}$。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      content: "2. 已知数列 {an}，求其通项公式。",
      analysis: "（1）因为 $4S_n+1=3S_n-9$，\n所以可得 $a_n=-\\frac{3^{n+1}}{4^n}$。",
    });
  });

  it.each([
    "（1）解 由导数符号可知函数单调。",
    "（2）解析：由零点存在定理可得结论。",
    "①详解 根据题设整理即可。",
  ])(
    "treats numbered solution line %s as analysis when the stem contains a proof request",
    (solutionLine) => {
      const blocks = parseDocumentBlocks(
        [
          "18. 已知函数 f(x)，（1）证明 f(x) 在区间上单调；（2）求参数范围。",
          solutionLine,
          "所以命题成立。",
        ].join("\n"),
        config,
      );

      expect(blocks).toHaveLength(1);
      expect(blocks[0].content).toBe("18. 已知函数 f(x)，（1）证明 f(x) 在区间上单调；（2）求参数范围。");
      expect(blocks[0].analysis).toBe(`${solutionLine}\n所以命题成立。`);
    },
  );

  it("keeps a numbered 解 prompt in the stem when it is not a solution marker", () => {
    const blocks = parseDocumentBlocks(
      [
        "18. 已知函数 f(x)，完成下列各题。",
        "（1）解方程 f(x)=0；（2）证明 f(x)≥0。",
        "解析：分别使用方程与导数方法。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0].content).toContain("（1）解方程 f(x)=0；（2）证明 f(x)≥0。");
    expect(blocks[0].analysis).toBe("分别使用方程与导数方法。");
  });

  it("splits independent numbered sub-questions with their own choices and answers", () => {
    const blocks = parseDocumentBlocks(
      [
        "训练1 （1）如果甲是乙的必要条件，丙是乙的充分条件，但不是乙的必要条件，那么（　） A. 丙是甲的充分不必要条件 B. 丙是甲的必要不充分条件 C. 丙是甲的充要条件 D. 丙是甲的既不充分又不必要条件 （2）设集合 A={x|x²+x-6=0}，B={x|mx-2=0}，则 B 是 A 的真子集的一个充分不必要条件是（　） A. m∈{0,2/3} B. m∈{0,-2/3} C. m∈{0,-2/3,1} D. m∈{0,2/3,1}",
        "答案：（1）A （2）B",
        "解析：（1）由条件关系可得 A。 （2）由集合包含关系可得 B。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      type: "question",
      content: "训练1 （1）如果甲是乙的必要条件，丙是乙的充分条件，但不是乙的必要条件，那么（　）",
      options: [
        "丙是甲的充分不必要条件",
        "丙是甲的必要不充分条件",
        "丙是甲的充要条件",
        "丙是甲的既不充分又不必要条件",
      ],
      answer: "A",
      analysis: "由条件关系可得 A。",
    });
    expect(blocks[1]).toMatchObject({
      type: "question",
      content: "（2）设集合 A={x|x²+x-6=0}，B={x|mx-2=0}，则 B 是 A 的真子集的一个充分不必要条件是（　）",
      options: [
        "m∈{0,2/3}",
        "m∈{0,-2/3}",
        "m∈{0,-2/3,1}",
        "m∈{0,2/3,1}",
      ],
      answer: "B",
      analysis: "由集合包含关系可得 B。",
    });
  });

  it("starts the next independent sub-question after the previous answer and analysis", () => {
    const blocks = parseDocumentBlocks(
      [
        "例1 （1）下列命题是真命题的是（　） A. 甲 B. 乙 C. 丙 D. 丁",
        "答案：D",
        "解析：逐项判断可知 D 正确。",
        "（2）（多选）下列命题为真命题的是（　） A. 戊 B. 己 C. 庚 D. 辛",
        "答案：BC",
        "解析：由定义可知 B、C 正确。",
        "（3）（多选）下列命题为真命题的是（　） A. 子 B. 丑 C. 寅 D. 卯",
        "答案：BCD",
        "解析：逐项验证可得 B、C、D。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(3);
    expect(blocks.map((block) => block.content)).toEqual([
      "例1 （1）下列命题是真命题的是（　）",
      "（2）（多选）下列命题为真命题的是（　）",
      "（3）（多选）下列命题为真命题的是（　）",
    ]);
    expect(blocks.map((block) => block.answer)).toEqual(["D", "BC", "BCD"]);
    expect(blocks.map((block) => block.analysis)).toEqual([
      "逐项判断可知 D 正确。",
      "由定义可知 B、C 正确。",
      "逐项验证可得 B、C、D。",
    ]);
  });

  it("splits every sequential sub-question when a numbered question starts with （1）", () => {
    const blocks = parseDocumentBlocks(
      [
        "1.（1）第一小题 A. 甲 B. 乙 C. 丙 D. 丁",
        "（2）第二小题 A. 戊 B. 己 C. 庚 D. 辛",
        "（3）第三小题 A. 子 B. 丑 C. 寅 D. 卯",
        "（4）第四小题 A. 辰 B. 巳 C. 午 D. 未",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(4);
    expect(blocks.map((block) => block.content)).toEqual([
      "1.（1）第一小题",
      "（2）第二小题",
      "（3）第三小题",
      "（4）第四小题",
    ]);
    expect(blocks.map((block) => block.options)).toEqual([
      ["甲", "乙", "丙", "丁"],
      ["戊", "己", "庚", "辛"],
      ["子", "丑", "寅", "卯"],
      ["辰", "巳", "午", "未"],
    ]);
  });

  it("splits screenshot-style sub-questions and distributes a shared multiline choice answer list", () => {
    const blocks = parseDocumentBlocks(
      [
        "例1 （1）下列命题是真命题的是（　） A. 甲 B. 乙 C. 丙 D. 丁",
        "答案：",
        "D",
        "BC",
        "BCD",
        "解析：对于 A、B、C 分别判断，只有 D 正确。",
        "（2）（多选）下列命题为真命题的是（　） A. 戊 B. 己 C. 庚 D. 辛",
        "解析：由定义可知 B、C 正确。",
        "（3）（多选）下列命题为真命题的是（　） A. 子 B. 丑 C. 寅 D. 卯",
        "解析：逐项验证可得 B、C、D。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(3);
    expect(blocks.map((block) => block.content)).toEqual([
      "例1 （1）下列命题是真命题的是（　）",
      "（2）（多选）下列命题为真命题的是（　）",
      "（3）（多选）下列命题为真命题的是（　）",
    ]);
    expect(blocks.map((block) => block.answer)).toEqual(["D", "BC", "BCD"]);
    expect(blocks.map((block) => block.analysis)).toEqual([
      "对于 A、B、C 分别判断，只有 D 正确。",
      "由定义可知 B、C 正确。",
      "逐项验证可得 B、C、D。",
    ]);
  });

  it.each(["(2021·全国乙卷)设", "2021年设", "（2021·全国乙卷）设"])(
    "splits keyword-led independent questions before a numeric stem: %s", (stem) => {
      const blocks = parseDocumentBlocks([
        "典例 (1)设 a=1，选择正确答案（　） A. 甲 B. 乙 C. 丙 D. 丁",
        "答案：C", "B",
        "解析：第一题解析。",
        `(2)${stem} b=2，选择正确答案（\u3000）`,
        "A. 戊 B. 己 C. 庚 D. 辛",
        "解析：第二题解析。",
      ].join("\n"), { ...config, subject: "数学", questionKeywords: [...config.questionKeywords, "典例"] });
      expect(blocks.map((block) => block.content)).toEqual([
        "典例 (1)设 a=1，选择正确答案（　）",
        `(2)${stem} b=2，选择正确答案（\u3000）`,
      ]);
      expect(blocks.map((block) => block.answer)).toEqual(["C", "B"]);
      expect(blocks.map((block) => block.analysis)).toEqual(["第一题解析。", "第二题解析。"]);
      expect(blocks.map((block) => block.options)).toEqual([["甲", "乙", "丙", "丁"], ["戊", "己", "庚", "辛"]]);
    },
  );

  it("keeps numbered answer continuations before the next independent sub-question", () => {
    const blocks = parseDocumentBlocks(
      [
        "训练1 （1）第一小题 A. 甲 B. 乙 C. 丙 D. 丁",
        "答案：（1）A",
        "（2）B",
        "（2）第二小题 A. 戊 B. 己 C. 庚 D. 辛",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks.map((block) => block.answer)).toEqual(["A", "B"]);
    expect(blocks.map((block) => block.content)).toEqual([
      "训练1 （1）第一小题",
      "（2）第二小题",
    ]);
  });

  it("keeps sub-questions together when a shared stem precedes them", () => {
    const blocks = parseDocumentBlocks(
      [
        "19. 已知函数 f(x)=x²-2ax，完成下列各问。",
        "（1）当 a=1 时，求 f(x) 的最小值；",
        "（2）若 f(x)≥0 恒成立，求 a 的范围。",
        "答案：（1）-1；（2）a=0。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      content: [
        "19. 已知函数 f(x)=x²-2ax，完成下列各问。",
        "（1）当 a=1 时，求 f(x) 的最小值；",
        "（2）若 f(x)≥0 恒成立，求 a 的范围。",
      ].join("\n"),
      answer: "（1）-1；（2）a=0。",
    });
  });

  it("keeps shared-stem choice sub-questions as one single-choice question", () => {
    const blocks = parseDocumentBlocks(
      [
        "2. 阅读材料并完成下面两个小题。",
        "（1）第一小题 A. 甲 B. 乙 C. 丙 D. 丁",
        "（2）第二小题 A. 戊 B. 己 C. 庚 D. 辛",
        "答案：（1）A （2）B",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      questionType: "single",
      answer: "（1）A （2）B",
    });
    expect(blocks[0].content).toContain("2. 阅读材料并完成下面两个小题。");
    expect(blocks[0].content).toContain("（1）第一小题");
    expect(blocks[0].content).toContain("（2）第二小题");
  });

  it("classifies mixed shared-stem sub-question types as comprehensive", () => {
    const blocks = parseDocumentBlocks(
      [
        "3. 阅读材料并完成下面两个小题。",
        "（1）第一小题 A. 甲 B. 乙 C. 丙 D. 丁",
        "（2）（多选）第二小题 A. 戊 B. 己 C. 庚 D. 辛",
        "答案：（1）A （2）BC",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      questionType: "comprehensive",
      answer: "（1）A （2）BC",
    });
  });

  it.each([
    ["数学", "essay"],
    ["物理", "comprehensive"],
  ])("uses %s subject-specific type for mixed shared-stem sub-questions", (subject, expectedType) => {
    const blocks = parseDocumentBlocks(
      [
        "3. 阅读材料并完成下面两个小题。",
        "（1）第一小题 A. 甲 B. 乙 C. 丙 D. 丁",
        "（2）（多选）第二小题 A. 戊 B. 己 C. 庚 D. 辛",
        "答案：（1）A （2）BC",
      ].join("\n"),
      { ...config, subject },
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      questionType: expectedType,
      answer: "（1）A （2）BC",
    });
  });

  it("keeps math mixed-type extension questions intact without comprehensive labeling", () => {
    const blocks = parseDocumentBlocks(
      [
        "例2 如图所示，已知正四面体 ABCD 的棱长为 1。",
        "延伸探究1 BC 与 CD 的夹角等于（ ） A. 30° B. 60° C. 150° D. 120°",
        "延伸探究2 计算该正四面体的体积。",
        "答案：D",
        "1/6",
      ].join("\n"),
      { ...config, subject: "数学" },
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      questionType: "essay",
      answer: "D\n1/6",
    });
    expect(blocks[0].content).toContain("延伸探究2");
  });

  it("treats 延伸探究 sub-questions after a shared stem as one comprehensive question", () => {
    const blocks = parseDocumentBlocks(
      [
        "例2 如图所示，已知正四面体 ABCD 的棱长为 1。",
        "延伸探究1 BC 与 CD 的夹角等于（ ） A. 30° B. 60° C. 150° D. 120°",
        "延伸探究2 计算该正四面体的体积。",
        "答案：D",
        "1/6",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      questionType: "comprehensive",
      answer: "D\n1/6",
    });
    expect(blocks[0].content).toContain("延伸探究1");
    expect(blocks[0].content).toContain("延伸探究2");
  });

  it("starts new questions for 延伸探究 after the previous example's solution", () => {
    const blocks = parseDocumentBlocks(
      [
        "例4 若函数 f(x) 在 R 上为增函数，求 x 的范围。",
        "答案：(1/2, +∞)",
        "解析：由单调性可得 x>1/2。",
        "延伸探究1 若 f(x) 在 (-1, 1) 上单调递增，求 x 的范围。",
        "所以 x 的取值范围是 (1/2, 1)。",
        "延伸探究2 比较 f(3/2) 与 f(a²+2a+5/2) 的大小。",
        "由函数单调性可得结论。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(3);
    expect(blocks.map((block) => block.type)).toEqual(["question", "question", "question"]);
    expect(blocks[0]).toMatchObject({
      answer: "(1/2, +∞)",
      analysis: "由单调性可得 x>1/2。",
    });
    expect(blocks[1].content).toContain("延伸探究1 若 f(x)");
    expect(blocks[2].content).toContain("延伸探究2 比较 f(3/2)");
    expect(blocks[0].analysis).not.toContain("延伸探究");
  });

  it("recognizes standalone 延伸探究 questions with a legacy keyword config", () => {
    const blocks = parseDocumentBlocks(
      [
        "延伸探究1 求集合 A 的子集个数。",
        "延伸探究（2）证明集合关系。",
        "延伸探究３ 计算集合元素个数。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(3);
    expect(blocks.every((block) => block.type === "question")).toBe(true);
  });

  it("keeps all-single 延伸探究 sub-questions typed as single choice", () => {
    const blocks = parseDocumentBlocks(
      [
        "例3 阅读下面材料后完成延伸探究。",
        "延伸探究1 第一小题 A. 甲 B. 乙 C. 丙 D. 丁",
        "延伸探究2 第二小题 A. 戊 B. 己 C. 庚 D. 辛",
        "答案：A",
        "B",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0].questionType).toBe("single");
  });

  it("splits a trailing combined answer section across independent sub-questions", () => {
    const blocks = parseDocumentBlocks(
      [
        "训练11 （1）第一小题 A. 甲 B. 乙 C. 丙 D. 丁",
        "（2）第二小题 A. 戊 B. 己 C. 庚 D. 辛",
        "参考答案",
        "11. （1）A （2）B",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks.map((block) => block.answer)).toEqual(["A", "B"]);
    expect(blocks.map((block) => block.options)).toEqual([
      ["甲", "乙", "丙", "丁"],
      ["戊", "己", "庚", "辛"],
    ]);
  });

  it("keeps sequential roman-numeral sub-questions in the stem until an explicit answer or analysis marker", () => {
    const blocks = parseDocumentBlocks(
      [
        "19. 已知函数 f(x)，完成下列各问。",
        "（1）若 0<a<e^3，证明：f(x)<2f'(x)。",
        "（2）若两条曲线关于直线 y=x 对称，且方程有三个实根 x1<x2<x3。",
        "（i）求 a 的取值范围；",
        "（ii）证明：x1+x2+x3+3/a+3>0。",
        "答案：（1）证明见解析；（2）（i）(-1/2,0)；（ii）证明见解析。",
        "解析：分别利用导数与根的关系证明。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      content: [
        "19. 已知函数 f(x)，完成下列各问。",
        "（1）若 0<a<e^3，证明：f(x)<2f'(x)。",
        "（2）若两条曲线关于直线 y=x 对称，且方程有三个实根 x1<x2<x3。",
        "（i）求 a 的取值范围；",
        "（ii）证明：x1+x2+x3+3/a+3>0。",
      ].join("\n"),
      answer: "（1）证明见解析；（2）（i）(-1/2,0)；（ii）证明见解析。",
      analysis: "分别利用导数与根的关系证明。",
    });
  });

  it("keeps sequential proof sub-questions in the stem and numbered proof answers in the answer", () => {
    const blocks = parseDocumentBlocks(
      [
        "19. 已知函数 f(x)=4ax+axcosx-3sinx。",
        "(1) 当 a=1 时，求 f(x) 在点 (0,f(0)) 处的切线方程；",
        "(2) 当 a≥3/5 时，证明：对任意 x≥0，都有 f(x)≥0；",
        "(3) 证明：sum(sin(1/(k+2)))<ln(n+1)。",
        "【答案】(1) y=2x",
        "(2) 证明见解析",
        "(3) 证明见解析",
        "【解析】(1) 利用导数的几何意义可得所求切线方程。",
        "(2) 构造函数并利用单调性证明。",
        "(3) 利用放缩法证明。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      content: [
        "19. 已知函数 f(x)=4ax+axcosx-3sinx。",
        "(1) 当 a=1 时，求 f(x) 在点 (0,f(0)) 处的切线方程；",
        "(2) 当 a≥3/5 时，证明：对任意 x≥0，都有 f(x)≥0；",
        "(3) 证明：sum(sin(1/(k+2)))<ln(n+1)。",
      ].join("\n"),
      answer: [
        "(1) y=2x",
        "(2) 证明见解析",
        "(3) 证明见解析",
      ].join("\n"),
      analysis: [
        "(1) 利用导数的几何意义可得所求切线方程。",
        "(2) 构造函数并利用单调性证明。",
        "(3) 利用放缩法证明。",
      ].join("\n"),
    });
  });

  it("keeps the last essay sub-question in the stem and maps a noisy trailing reference-answer section", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 第一题 A. 甲 B. 乙 C. 丙 D. 丁",
        "2. 第二题 A. 甲 B. 乙 C. 丙 D. 丁",
        "19. 已知函数 f(x)，且存在 x0 使 f(x0)=x0。",
        "（1）证明：f(x) 是 R 上的单调增函数；",
        "（2）设 xn、yn 满足给定递推关系，证明 xn<xn+1<x0<yn+1<yn；",
        "（3）证明：(yn+1-xn+1)/(yn-xn)<1/2。",
        "参\u200b考答案",
        "1. B",
        "2. C",
        "19. 【答案】（1）证明见解析；（2）证明见解析；（3）证明见解析。",
        "【解析】分别利用导数、单调性与递推关系完成证明。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(3);
    expect(blocks[2]).toMatchObject({
      type: "question",
      content: [
        "19. 已知函数 f(x)，且存在 x0 使 f(x0)=x0。",
        "（1）证明：f(x) 是 R 上的单调增函数；",
        "（2）设 xn、yn 满足给定递推关系，证明 xn<xn+1<x0<yn+1<yn；",
        "（3）证明：(yn+1-xn+1)/(yn-xn)<1/2。",
      ].join("\n"),
      answer: "（1）证明见解析；（2）证明见解析；（3）证明见解析。",
      analysis: "分别利用导数、单调性与递推关系完成证明。",
    });
    expect(blocks.map((block) => block.answer)).toEqual([
      "B",
      "C",
      "（1）证明见解析；（2）证明见解析；（3）证明见解析。",
    ]);
  });

  it.each(["（1）证明 命题成立。", "（2）证明：命题成立。", "（1）证 命题成立。", "（2）证明由导数符号可得。"]) (
    "treats proof sub-question line %s as analysis when the stem asks for a proof",
    (solutionLine) => {
      const blocks = parseDocumentBlocks(
        [
          "18. 已知函数 f(x)，（1）求单调区间；（2）求证 f(x)≥0。",
          solutionLine,
          "由导数符号即可得到结论。",
        ].join("\n"),
        config,
      );

      expect(blocks).toHaveLength(1);
      expect(blocks[0].content).toBe("18. 已知函数 f(x)，（1）求单调区间；（2）求证 f(x)≥0。");
      expect(blocks[0].analysis).toBe(`${solutionLine}\n由导数符号即可得到结论。`);
    },
  );

  it("recognizes 训练 labels as question starts even with an older saved keyword config", () => {
    const blocks = parseDocumentBlocks(
      [
        "训练1 已知 x+1=3，求 x。",
        "解 x=2。",
        "训练2 求证两个偶数之和仍为偶数。",
        "（1）证 设两个偶数分别为 2m、2n。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ type: "question", analysis: "x=2。" });
    expect(blocks[1]).toMatchObject({
      type: "question",
      analysis: "（1）证 设两个偶数分别为 2m、2n。",
    });
  });

  it("recognizes 跟踪训练 labels as question starts even with an older saved keyword config", () => {
    const blocks = parseDocumentBlocks(
      [
        "跟踪训练1 已知 x+1=3，求 x。",
        "解 x=2。",
        "跟踪训练2 求证两个偶数之和仍为偶数。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      type: "question",
      content: "跟踪训练1 已知 x+1=3，求 x。",
      analysis: "x=2。",
    });
    expect(blocks[1]).toMatchObject({
      type: "question",
      content: "跟踪训练2 求证两个偶数之和仍为偶数。",
    });
  });

  it.each([
    "思维升华：判断对象能否构成集合时先检查确定性。",
    "【思维升华】判断对象能否构成集合时先检查确定性。",
    "规律方法：注意等价转化。",
    "【规律方法】注意等价转化。",
    "易错提醒：不要漏掉端点。",
    "【易错提醒】不要漏掉端点。",
  ])("classifies %s as summary", (summaryLine) => {
    const blocks = parseDocumentBlocks(
      [
        "1. 计算 1+1。",
        "解 直接计算可得 2。",
        summaryLine,
      ].join("\n"),
      config,
    );

    expect(blocks[0].summary).toMatch(/判断对象能否构成集合|注意等价转化|不要漏掉端点/);
  });

  it("keeps sequential numbered summary items in the same question", () => {
    const blocks = parseDocumentBlocks(
      [
        "7. 已知数列满足递推关系，求其通项公式。",
        "解析：先分别研究奇数项和偶数项。",
        "总结：1. 构造隔项等差数列：两式相减得到公差。",
        "2. 构造隔项等比数列：两式相除得到公比。",
        "8. 已知另一数列，求其前 n 项和。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      type: "question",
      content: "7. 已知数列满足递推关系，求其通项公式。",
      summary: [
        "1. 构造隔项等差数列：两式相减得到公差。",
        "2. 构造隔项等比数列：两式相除得到公比。",
      ].join("\n"),
    });
    expect(blocks[1]).toMatchObject({
      type: "question",
      content: "8. 已知另一数列，求其前 n 项和。",
    });
  });

  it("keeps a numbered list in summary even when the summary starts with unnumbered text", () => {
    const blocks = parseDocumentBlocks(
      [
        "7. 已知数列满足递推关系，求其通项公式。",
        "【分析】",
        "先把解题过程归纳为两个步骤。",
        "1. 构造隔项等差数列并求公差。",
        "2. 构造隔项等比数列并求公比。",
        "8. 已知另一数列，求其前 n 项和。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      type: "question",
      summary: [
        "先把解题过程归纳为两个步骤。",
        "1. 构造隔项等差数列并求公差。",
        "2. 构造隔项等比数列并求公比。",
      ].join("\n"),
    });
    expect(blocks[1]).toMatchObject({
      type: "question",
      content: "8. 已知另一数列，求其前 n 项和。",
    });
  });

  it("still starts the expected next question after a numbered summary item", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 已知数列满足递推关系，求其通项公式。",
        "总结：1. 先识别递推关系的结构。",
        "2. 已知另一数列满足 $a_{n+1}=2a_n$，求 $a_n$。",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      type: "question",
      summary: "1. 先识别递推关系的结构。",
    });
    expect(blocks[1]).toMatchObject({
      type: "question",
      content: "2. 已知另一数列满足 $a_{n+1}=2a_n$，求 $a_n$。",
    });
  });

  it("classifies bracketed and 热点 headings as project group titles", () => {
    const blocks = parseDocumentBlocks(
      [
        "1. 求数列的最值。",
        "解 由单调性可得。",
        "【热点突破】",
        "热点一 求数列和式的最值、范围",
        "训练1 求数列的最大项。",
      ].join("\n"),
      config,
    );

    expect(blocks.map((block) => [block.type, block.content])).toEqual([
      ["question", "1. 求数列的最值。"],
      ["groupTitle", "【热点突破】"],
      ["groupTitle", "热点一 求数列和式的最值、范围"],
      ["question", "训练1 求数列的最大项。"],
    ]);
    expect(blocks[0].analysis).toBe("由单调性可得。");
  });

  it("classifies lecture intro and knowledge review labels as project group titles", () => {
    const blocks = parseDocumentBlocks(
      [
        "高一升高二讲义 第13讲",
        "课前引入",
        "立体几何初步是本讲的核心内容。",
        "知识梳理",
        "考向一 空间角的计算",
        "例1 求异面直线所成角。",
      ].join("\n"),
      config,
    );

    expect(blocks.map((block) => [block.type, block.content])).toEqual([
      ["documentTitle", "高一升高二讲义 第13讲"],
      ["groupTitle", "课前引入"],
      ["knowledge", "立体几何初步是本讲的核心内容。"],
      ["groupTitle", "知识梳理"],
      ["groupTitle", "考向一 空间角的计算"],
      ["question", "例1 求异面直线所成角。"],
    ]);
  });

  it.each([
    "练习",
    "练习题",
    "训练",
    "拓展",
    "拓展提升",
    "提升练习",
    "提升训练",
  ])("classifies standalone %s as a project group title", (projectHeading) => {
    const blocks = parseDocumentBlocks(
      [
        "例1 已知数列满足递推关系，求其通项公式。",
        projectHeading,
        "例2 已知另一数列，求其通项公式。",
      ].join("\n"),
      config,
    );

    expect(blocks.map((block) => [block.type, block.content])).toEqual([
      ["question", "例1 已知数列满足递推关系，求其通项公式。"],
      ["groupTitle", projectHeading],
      ["question", "例2 已知另一数列，求其通项公式。"],
    ]);
  });

  it.each([
    "A组",
    "B组",
    "Ｃ组",
    "课时对点练",
    "课后训练",
    "课后训练巩固提升",
  ])("classifies %s as a project group title", (projectHeading) => {
    const blocks = parseDocumentBlocks(
      [
        "例1 已知空间向量 a、b，求 a+b。",
        projectHeading,
        "1. 已知空间四边形 ABCD，求向量 CD。",
      ].join("\n"),
      config,
    );

    expect(blocks.map((block) => [block.type, block.content])).toEqual([
      ["question", "例1 已知空间向量 a、b，求 a+b。"],
      ["groupTitle", projectHeading],
      ["question", "1. 已知空间四边形 ABCD，求向量 CD。"],
    ]);
  });

  it.each([
    "命题点",
    "命题点1 函数的零点",
    "命题点２：函数的零点",
    "命题点一函数的零点",
    "命题点（3）函数的零点",
    "【命题点1】函数的零点",
    "【命题点】函数的零点",
    "高频命题点一 函数的零点",
    "命题点突破：函数的零点",
    "命题点：函数的零点",
    "视角1 根据零点个数分类讨论",
    "视角２：利用图像判断参数范围",
    "目标3 根据零点情况确定参数",
    "题型突破",
    "题型突破：函数的零点问题",
    "举题说法 典型例题剖析",
    "随堂内化",
    "随堂内化：变式训练",
    "配套精炼 A组基础巩固",
    "A组 基础巩固",
    "B组：能力提升",
  ])("recognizes math lecture project heading %s", (heading) => {
    const blocks = parseDocumentBlocks([
      "例1 已知函数 f(x)，求其零点。",
      "解析：由函数的单调性可得。",
      heading,
      "例2 已知另一个函数，求其零点。",
    ].join("\n"), { ...config, subject: "数学" });

    expect(blocks.map((block) => [block.type, block.content])).toEqual([
      ["question", "例1 已知函数 f(x)，求其零点。"],
      ["groupTitle", heading],
      ["question", "例2 已知另一个函数，求其零点。"],
    ]);
    expect(blocks[0].analysis).toBe("由函数的单调性可得。");
  });

  it("keeps mentions of 命题点 in question content and analysis", () => {
    const blocks = parseDocumentBlocks([
      "例1 已知函数 f(x)，求其零点。",
      "解析：本题的命题点是函数的零点。",
      "命题点是本题需要掌握的知识。",
      "例2 求函数的最值。",
    ].join("\n"), { ...config, subject: "数学" });

    expect(blocks.map((block) => block.type)).toEqual(["question", "question"]);
    expect(blocks[0].analysis).toContain("命题点是本题需要掌握的知识。");
  });

  it("recognizes an image-based project marker followed by a title", () => {
    const marker = "![文档图片](/api/files/file-1/assets/rId3?officeWidth=86&officeHeight=32)";
    const heading = `${marker} 根据零点情况确定参数`;
    const blocks = parseDocumentBlocks([
      "例1 已知函数 f(x)，求其零点。",
      "解析：由单调性可得函数零点。",
      heading,
      "视角1 根据零点个数求参数范围",
      "例2 求函数的最值。",
    ].join("\n"), { ...config, subject: "数学" });

    expect(blocks.map((block) => [block.type, block.content])).toEqual([
      ["question", "例1 已知函数 f(x)，求其零点。"],
      ["groupTitle", heading],
      ["groupTitle", "视角1 根据零点个数求参数范围"],
      ["question", "例2 求函数的最值。"],
    ]);
    expect(blocks[0].analysis).toBe("由单调性可得函数零点。");
  });

  it("recognizes a standalone one-line-sized image heading", () => {
    const marker = "![文档图片](/api/files/file-1/assets/rId4?officeWidth=92&officeHeight=34)";
    const blocks = parseDocumentBlocks([
      "例1 计算 x+1 的值。",
      "答案：2",
      marker,
      "例2 计算 x+2 的值。",
    ].join("\n"), { ...config, subject: "数学" });

    expect(blocks.map((block) => [block.type, block.content])).toEqual([
      ["question", "例1 计算 x+1 的值。"],
      ["groupTitle", marker],
      ["question", "例2 计算 x+2 的值。"],
    ]);
  });

  it.each([
    "![图](/api/files/file-1/assets/rId1?officeWidth=300&officeHeight=160)",
    "![图](/api/files/file-1/assets/rId1?officeWidth=28&officeHeight=24)",
    "![图](/api/files/file-1/assets/rId1)",
    "![图](/api/files/file-1/assets/rId1?officeWidth=85&officeHeight=30) 已知 x=1，求 x+2。",
  ])("keeps question illustrations rather than treating %s as a title", (imageLine) => {
    const blocks = parseDocumentBlocks([
      "例1 已知函数图像如下，判断零点。",
      imageLine,
      "解析：观察图像得出结论。",
    ].join("\n"), { ...config, subject: "数学" });

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      content: `例1 已知函数图像如下，判断零点。\n${imageLine}`,
      analysis: "观察图像得出结论。",
    });
  });

  it("keeps a compact formula image following an explicit figure prompt in the question", () => {
    const marker = "![文档图片](/api/files/file-1/assets/rId7?officeWidth=86&officeHeight=28)";
    const blocks = parseDocumentBlocks([
      "例1 已知函数图像如下：",
      marker,
      "求函数的零点。",
      "答案：2",
    ].join("\n"), { ...config, subject: "数学" });

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "question",
      content: `例1 已知函数图像如下：\n${marker}\n求函数的零点。`,
      answer: "2",
    });
  });

  it("keeps a compact formula image line that ends with punctuation inside the question", () => {
    // #1798：真实文档里公式图片会单独换行，并且行尾带“，”“．”等标点，
    // 这些行是前后文的续行，不是项目标题（曾把第 27、30 题的解析截断）。
    const commaImage = "![文档图片](/api/files/file-1/assets/rId1275?officeMetafile=wmf&officeWidth=87.96&officeHeight=21.11)，";
    const periodImage = "![文档图片](/api/files/file-1/assets/rId1420?officeMetafile=wmf&officeWidth=207.68&officeHeight=38.72)．";
    const blocks = parseDocumentBlocks([
      "30．已知曲线 C，求其对称中心．",
      "则曲线方程为",
      commaImage,
      "所以该曲线关于原点对称．",
      "（2）当",
      periodImage,
      "时，曲线为双曲线．",
    ].join("\n"), { ...config, subject: "数学" });

    expect(blocks.map((block) => block.type)).toEqual(["question"]);
    expect(blocks[0].content).toBe([
      "30．已知曲线 C，求其对称中心．",
      "则曲线方程为",
      commaImage,
      "所以该曲线关于原点对称．",
      "（2）当",
      periodImage,
      "时，曲线为双曲线．",
    ].join("\n"));
  });

  it("does not promote a compact image heading that ends with a sentence mark into a group title", () => {
    // 既有行为保护：真正的图片标题（“图片 + 标题文字”或无标点的纯图片行）仍应识别为标题。
    const marker = "![文档图片](/api/files/file-1/assets/rId4?officeWidth=92&officeHeight=34)";
    const titled = `${marker} 根据零点情况确定参数`;
    const blocks = parseDocumentBlocks([
      "例1 计算 x+1 的值。",
      "答案：2",
      titled,
      marker,
      "例2 计算 x+2 的值。",
    ].join("\n"), { ...config, subject: "数学" });

    expect(blocks.map((block) => [block.type, block.content])).toEqual([
      ["question", "例1 计算 x+1 的值。"],
      ["groupTitle", titled],
      ["groupTitle", marker],
      ["question", "例2 计算 x+2 的值。"],
    ]);
  });

  it.each([
    "视角1个重要技巧是观察单调性。",
    "题型突破的方法包括分类讨论。",
    "A组和B组的成绩各有不同。",
  ])("does not promote a normal sentence %s into a group title", (line) => {
    const blocks = parseDocumentBlocks([
      "例1 求函数 f(x) 的最值。",
      line,
    ].join("\n"), { ...config, subject: "数学" });

    expect(blocks).toHaveLength(1);
    expect(blocks[0].content).toBe(`例1 求函数 f(x) 的最值。\n${line}`);
  });

  it.each([
    "练习1 求数列的最大项。",
    "练习题1 求数列的最小项。",
    "训练1 求数列的通项公式。",
    "拓展1 求数列的前 n 项和。",
    "拓展题1 求数列的最值。",
  ])("keeps numbered %s as a question", (questionLine) => {
    const blocks = parseDocumentBlocks(questionLine, config);

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: "question", content: questionLine });
  });

  it.each([
    "考向1 $a_{n+1}=pa_n+q^n$",
    "考向２：递推数列的构造",
    "考向三 数列通项公式的求法",
    "题型一 数列递推关系",
    "题型二 由递推求通项",
    "类型1 等差数列综合题",
    "类型二 数列与函数综合",
  ])("classifies %s as a project or question-type title", (projectHeading) => {
    const blocks = parseDocumentBlocks(
      [
        "例1 已知数列满足递推关系，求其通项公式。",
        "解析：先利用构造法完成前一题。",
        projectHeading,
        "例2 已知另一数列，求其通项公式。",
      ].join("\n"),
      config,
    );

    expect(blocks.map((block) => [block.type, block.content])).toEqual([
      ["question", "例1 已知数列满足递推关系，求其通项公式。"],
      ["groupTitle", projectHeading],
      ["question", "例2 已知另一数列，求其通项公式。"],
    ]);
    expect(blocks[0].analysis).toBe("先利用构造法完成前一题。");
  });

  it.each([
    ["反思", "反思 先判断递推关系的类型，再选择构造方法。"],
    ["反思感悟", "反思感悟 先化简再观察结构。"],
    ["感悟", "感悟：复杂递推式应优先寻找不变量。"],
    ["【反思】", "【反思】 本题容易忽略首项条件。"],
  ])("treats %s as a summary marker instead of a project title", (_label, summaryLine) => {
    const blocks = parseDocumentBlocks(
      [
        "例1 已知数列满足递推关系，求其通项公式。",
        "解析：先完成递推式变形。",
        summaryLine,
        "题型一 递推数列",
        "例2 已知另一数列，求其通项公式。",
      ].join("\n"),
      config,
    );

    expect(blocks.map((block) => block.type)).toEqual([
      "question",
      "groupTitle",
      "question",
    ]);
    expect(blocks[0].summary).toBe(summaryLine
      .replace(/^反思感悟\s*/, "")
      .replace(/^反思\s*/, "")
      .replace(/^感悟\s*[:：]?\s*/, "")
      .replace(/^【反思】\s*/, ""));
  });

  it("keeps content after a standalone bracketed reflection marker in the question summary", () => {
    const blocks = parseDocumentBlocks(
      [
        "例1 已知数列满足递推关系，求其通项公式。",
        "解析：先完成递推式变形。",
        "【反思】",
        "本题容易忽略首项条件。",
        "题型二 递推数列变式",
      ].join("\n"),
      config,
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      type: "question",
      summary: "本题容易忽略首项条件。",
    });
    expect(blocks[1]).toMatchObject({
      type: "groupTitle",
      content: "题型二 递推数列变式",
    });
  });

  it("does not treat a word beginning with 题型一 as a project title without a separator", () => {
    const blocks = parseDocumentBlocks(
      [
        "题型一元二次方程需要先判断判别式。",
        "题型一 二次方程基础",
        "例1 求方程的根。",
      ].join("\n"),
      config,
    );

    expect(blocks.map((block) => [block.type, block.content])).toEqual([
      ["documentTitle", "题型一元二次方程需要先判断判别式。"],
      ["groupTitle", "题型一 二次方程基础"],
      ["question", "例1 求方程的根。"],
    ]);
  });

  it("keeps extracted choice options ahead of the three-space fill heuristic", () => {
    const blocks = parseDocumentBlocks(
      [
        "一、单项选择题",
        "1. 下列结论正确的是   A. 甲 B. 乙 C. 丙 D. 丁",
        "答案：B",
      ].join("\n"),
      config,
    );

    expect(blocks[1]).toMatchObject({
      type: "question",
      questionType: "single",
      options: ["甲", "乙", "丙", "丁"],
      answer: "B",
    });
  });

  it("converts long spaces in fill-blank questions into answer-sized underlines", () => {
    const blocks = parseDocumentBlocks(
      [
        "二、填空题",
        "1. 函数的值域为   。",
        "答案：正无穷",
      ].join("\n"),
      config,
    );

    expect(blocks[1]).toMatchObject({
      type: "question",
      questionType: "short",
      content: "1. 函数的值域为______。",
      fillBlankOriginalContent: "1. 函数的值域为   。",
      answer: "正无穷",
    });
  });

  it("adds an answer area for a fill-blank section even when the source omitted one", () => {
    const blocks = parseDocumentBlocks(
      [
        "二、填空题",
        "1. 方程的根为。",
        "答案：2",
      ].join("\n"),
      config,
    );

    expect(blocks[1]).toMatchObject({
      type: "question",
      questionType: "short",
      content: "1. 方程的根为____。",
      fillBlankOriginalContent: "1. 方程的根为。",
      answer: "2",
    });
  });
});

describe("geography paper extraction", () => {
  const geographyConfig = { ...config, subject: "地理" };

  it("joins a passage across blank lines with numbered choice subquestions and maps end-of-paper answers", () => {
    const blocks = parseDocumentBlocks([
      "一、单项选择题",
      "下图表示某区域的气温分布。",
      "图中甲地海拔较高，据此完成下面小题。",
      "",
      "1. 甲地气温较低的主要原因是 A. 纬度 B. 海拔 C. 洋流 D. 季风",
      "",
      "2. 乙地气温的影响因素是 A. 洋流 B. 地形 C. 光照 D. 植被",
      "某校地理试卷参考答案",
      "1. B",
      "2. A",
    ].join("\n"), geographyConfig);

    expect(blocks.filter((block) => block.type === "knowledge")).toHaveLength(0);
    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(1);
    expect(questions[0]).toMatchObject({
      questionType: "single",
      answer: "（1）B\n（2）A",
      categories: expect.arrayContaining(["单选题·2个小题"]),
    });
    expect(questions[0].content).toContain("下图表示某区域的气温分布。");
    expect(questions[0].content).toContain("据此完成下面小题");
    expect(questions[0].content).toContain("2. 乙地气温");
  });

  it("starts a new passage after a blank line rather than appending it to the preceding option", () => {
    const blocks = parseDocumentBlocks([
      "一、单项选择题",
      "1. 降水的主要来源是 A. 河流 B. 湖泊 C. 海洋 D. 土壤",
      "",
      "图2表示另一地区的气候，据此完成下面小题。",
      "",
      "2. 该区主要气候类型是 A. 热带 B. 温带 C. 寒带 D. 高山",
      "3. 该区冬季降水较多的原因是 A. 西风 B. 季风 C. 台风 D. 寒流",
    ].join("\n"), geographyConfig);

    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(2);
    expect(questions[0].options).toEqual(["河流", "湖泊", "海洋", "土壤"]);
    expect(questions[1].content).toContain("图2表示另一地区的气候");
    expect(questions[1].content).toContain("3. 该区冬季降水");
    expect(blocks.some((block) => block.type === "knowledge")).toBe(false);
  });

  it("recognizes a shared stem without an explicit choice-section heading", () => {
    const blocks = parseDocumentBlocks([
      "下图为某地聚落分布。据此完成下面小题。",
      "",
      "1. 聚落主要沿什么分布 A. 河流 B. 沙漠 C. 山脊 D. 冰川",
      "2. 聚落用水来自哪里 A. 海洋 B. 河流 C. 冰川 D. 雨水",
    ].join("\n"), geographyConfig);
    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(1);
    expect(questions[0]).toMatchObject({
      questionType: "single",
      categories: expect.arrayContaining(["单选题·2个小题"]),
    });
    expect(questions[0].content).toContain("下图为某地聚落分布");
    expect(blocks.some((block) => block.type === "knowledge")).toBe(false);
  });

  it("keeps separate reading passages in distinct geography groups", () => {
    const blocks = parseDocumentBlocks([
      "一、单项选择题",
      "材料甲为季风环流示意图，据此完成下面小题。",
      "1. 甲季风盛行于 A. 春 B. 夏 C. 秋 D. 冬",
      "2. 该季风形成原因是 A. 热力差异 B. 地转偏向 C. 洋流 D. 山地",
      "",
      "材料乙为洋流示意图，据此完成下面小题。",
      "3. 乙洋流性质为 A. 暖流 B. 寒流 C. 潮汐 D. 河流",
      "4. 乙洋流影响是 A. 降温 B. 增温 C. 增盐 D. 降盐",
      "学校地理试卷参考答案",
      "1. B",
      "2. A",
      "3. C",
      "4. D",
    ].join("\n"), geographyConfig);
    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(2);
    expect(questions.map((block) => block.answer)).toEqual(["（1）B\n（2）A", "（3）C\n（4）D"]);
    expect(questions[0].content).toContain("材料甲");
    expect(questions[0].content).not.toContain("材料乙");
    expect(questions[1].content).toContain("材料乙");
    expect(blocks.some((block) => block.type === "knowledge")).toBe(false);
  });

  it("groups numbered geography comprehensive subquestions under their common reading passage", () => {
    const blocks = parseDocumentBlocks([
      "二、综合题",
      "阅读下列资料，据此回答下列问题。",
      "",
      "21. 描述该流域的气候特征。",
      "22. 分析区域农业发展的条件。",
      "参考答案",
      "21. 夏季湿润，冬季干燥。",
      "22. 光热充足，水源便利。",
    ].join("\n"), geographyConfig);
    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(1);
    expect(questions[0].content).toContain("阅读下列资料");
    expect(questions[0].content).toContain("22. 分析区域农业");
    expect(questions[0]).toMatchObject({
      questionType: "comprehensive",
      categories: expect.arrayContaining(["综合题·2问"]),
      answer: "（1）夏季湿润，冬季干燥。\n（2）光热充足，水源便利。",
    });
  });

  it("reads compact numbered answers on the same line as the answer section label", () => {
    const blocks = parseDocumentBlocks([
      "1. 第一题 A. 甲 B. 乙 C. 丙 D. 丁",
      "2. 第二题 A. 甲 B. 乙 C. 丙 D. 丁",
      "参考答案：1. C  2. D",
    ].join("\n"), geographyConfig);
    expect(blocks.filter((block) => block.type === "question").map((block) => block.answer)).toEqual(["C", "D"]);
  });

  it("does not confuse an inline question answer with a new trailing answer section", () => {
    const blocks = parseDocumentBlocks([
      "1. 题目一 A. 甲 B. 乙 C. 丙 D. 丁",
      "答案：1. B",
      "2. 题目二 A. 甲 B. 乙 C. 丙 D. 丁",
      "答案：A",
    ].join("\n"), config);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].answer).toBe("1. B");
    expect(blocks[1].answer).toBe("A");
  });

  it("accepts an answer-section heading with descriptive text after it", () => {
    const blocks = parseDocumentBlocks([
      "1. 第一小题 A. 甲 B. 乙 C. 丙 D. 丁",
      "2. 第二小题 A. 甲 B. 乙 C. 丙 D. 丁",
      "参考答案与解析（地理学科）",
      "1. C",
      "2. D",
    ].join("\n"), geographyConfig);
    expect(blocks.filter((block) => block.type === "question").map((block) => block.answer)).toEqual(["C", "D"]);
  });
});


describe("inline answers in mathematics documents", () => {
  it("recognizes a correct letter inside the stem parentheses and removes the leaked letter", () => {
    const blocks = parseDocumentBlocks("一、单项选择题\n1. 下列结论正确的是（ B ）。 A. 甲 B. 乙 C. 丙 D. 丁", config);
    const question = blocks.find((block) => block.type === "question")!;
    expect(question).toMatchObject({ questionType: "single", answer: "B" });
    expect(question.content).not.toContain("（ B ）");
    expect(question.content).toContain("（    ）");
  });

  it("extracts multiple correct choice letters without treating normal formulas as answers", () => {
    const blocks = parseDocumentBlocks("一、多项选择题\n1. 正确的是（ACD） A. 甲 B. 乙 C. 丙 D. 丁", config);
    expect(blocks.find((block) => block.type === "question")).toMatchObject({ answer: "ACD" });
    const unchanged = parseDocumentBlocks("一、单项选择题\n1. 若 x∈(A)，则判断正确的是（ ） A. 甲 B. 乙 C. 丙 D. 丁", config);
    expect(unchanged.find((block) => block.type === "question")?.content).toContain("(A)");
  });

  it("extracts mathematics fill-in answers inside structured document tables", () => {
    const table = '<table class="document-table"><tbody><tr>'
      + '<td>顶点为 <u>（2，3）</u></td><td>最大值 <u>9</u></td>'
      + '</tr></tbody></table>';
    const blocks = parseDocumentBlocks(`二、填空题\n2. 填写下表：\n${table}`, {
      ...config,
      subject: "数学",
    });
    const question = blocks.find((block) => block.type === "question")!;
    expect(question.questionType).toBe("short");
    expect(question.answer).toBe("（2，3）；9");
    expect(question.content).toMatch(/<td>顶点为 _{4,}<\/td>/);
    expect(question.content).toContain("<td>最大值 ____</td>");
    expect(question.content).not.toContain("<u>");
  });

  it("extracts underlined knowledge answers inside document tables in reading order", () => {
    const table = '<table class="document-table"><tbody><tr>'
      + '<td>概念 <u>平行</u></td><td>结论 <u>$x^2$</u></td>'
      + '</tr></tbody></table>';
    const blocks = parseDocumentBlocks(`【知识点1】基本性质\n${table}`, {
      ...config,
      subject: "数学",
    });
    const knowledge = blocks.find((block) => block.type === "knowledge")!;
    expect(knowledge.inlineAnswers).toEqual(["平行", "$x^2$"]);
    expect(knowledge.content).toContain('<td>概念 <span class="knowledge-answer-blank" data-answer-index="1">____</span></td>');
    expect(knowledge.content).toContain('<td>结论 <span class="knowledge-answer-blank" data-answer-index="2">____</span></td>');
    expect(knowledge.content).not.toContain("<u>");
  });

  it("extracts each underlined fill answer, keeping the blank positions", () => {
    const blocks = parseDocumentBlocks("二、填空题\n2. 解为 <u>2</u>，根的个数是 <u>两个</u>。", config);
    const question = blocks.find((block) => block.type === "question")!;
    expect(question).toMatchObject({ questionType: "short", answer: "2；两个" });
    expect(question.inlineAnswerSource).toBe("2. 解为 <u>2</u>，根的个数是 <u>两个</u>。");
    expect(question.content).not.toContain("<u>");
    expect(question.content.match(/_{4,}/g)).toHaveLength(2);
  });

  it("extracts Word underlined mathematical expressions as fill-in answers", () => {
    const source = String.raw`二、填空题
3. 算式的值为 <u>$\frac{1}{2}$</u>，根式为 <u>$\sqrt{5}$</u>，求和为 <u>$\sum_{k=1}^{3}k$</u>。`;
    const question = parseDocumentBlocks(source, { ...config, subject: "数学" })
      .find((block) => block.type === "question")!;
    expect(question.answer).toBe(String.raw`$\frac{1}{2}$；$\sqrt{5}$；$\sum_{k=1}^{3}k$`);
    expect(question.content.match(/____/g)).toHaveLength(3);
  });

  it("recovers a Word fraction printed between underline segments", () => {
    const source = String.raw`二、填空题
5. 摸到红球的概率是 ____ $\frac{7}{10}$ ____。`;
    const question = parseDocumentBlocks(source, { ...config, subject: "数学" })
      .find((block) => block.type === "question")!;
    expect(question.answer).toBe(String.raw`$\frac{7}{10}$`);
    expect(question.content).toContain("概率是 ____。");
    expect(question.content).not.toContain("$\\frac");
  });

  it("preserves an explicit answer instead of overwriting it with an underlined run", () => {
    const blocks = parseDocumentBlocks("二、填空题\n2. 求值：<u>2</u>\n答案：3", config);
    const question = blocks.find((block) => block.type === "question")!;
    expect(question.answer).toBe("3");
    expect(question.content).toContain("____");
  });

  it("extracts ordered knowledge answers but leaves ordinary blank lines and math intact", () => {
    const blocks = parseDocumentBlocks("【知识点1】公式为 <u>a+b</u>，定义域是 <u>实数集</u>，另留 ____，且 $x_1$ 不变。", config);
    const block = blocks.find((item) => item.type === "knowledge")!;
    expect(block.inlineAnswers).toEqual(["a+b", "实数集"]);
    expect(block.content).toContain('data-answer-index="1"');
    expect(block.content).toContain('data-answer-index="2"');
    expect(block.content).toContain("$x_1$");
    expect(block.content).toContain("另留 ____");
    expect(block.content).not.toContain("<u>");
  });
});


describe("math question number continuity", () => {
  const mathConfig = { ...config, subject: "数学" };

  it("recognizes alternative numbering punctuation without changing the source text", () => {
    const source = [
      "1. 第一题：计算。",
      "2，第二题：求值。",
      "3。第三题：证明。",
      "4；第四题：计算。",
      "5—第五题：求解。",
      "6：第六题：求解。",
    ].join("\n");
    const blocks = parseDocumentBlocks(source, mathConfig);
    expect(blocks.map((block) => block.content)).toEqual(source.split("\n"));
    expect(blocks.every((block) => block.type === "question")).toBe(true);
    expect(findMathQuestionNumberSequenceGaps(blocks)).toEqual([]);
  });

  it("reports uncertain gaps instead of silently inventing missing questions", () => {
    const source = ["1. 第一题", "2? 第二题", "3. 第三题"].join("\n");
    const blocks = parseDocumentBlocks(source, mathConfig);
    expect(blocks.filter((block) => block.type === "question")).toHaveLength(2);
    expect(findMathQuestionNumberSequenceGaps(blocks)).toEqual([{
      previous: 1, next: 3, missing: [2],
    }]);
    const recovered = parseDocumentBlocks(source, {
      ...mathConfig,
      confirmedMathQuestionNumbers: [2],
    });
    expect(recovered.map((block) => block.content)).toEqual(source.split("\n"));
    expect(findMathQuestionNumberSequenceGaps(recovered, [2])).toEqual([]);
  });

  it("does not split expressions starting with multiplication dots or a minus sign", () => {
    const blocks = parseDocumentBlocks([
      "1. 计算以下表达式。",
      "2·x+1=3",
      "3-x=2",
      "4. 计算另一道题。",
    ].join("\n"), mathConfig);
    expect(blocks.filter((block) => block.type === "question")).toHaveLength(2);
    expect(blocks[0].content).toContain("2·x+1=3");
    expect(blocks[0].content).toContain("3-x=2");
  });

  it("never uses confirmed question numbers to cut through an arithmetic expression", () => {
    const blocks = parseDocumentBlocks([
      "1. 求下列各式的值：",
      "2+3=5",
      "3. 计算另一个式子。",
    ].join("\n"), { ...mathConfig, confirmedMathQuestionNumbers: [2] });
    expect(blocks).toHaveLength(2);
    expect(findMathQuestionNumberSequenceGaps(blocks, [2])[0]?.missing).toEqual([2]);
  });

  it("does not change punctuation parsing for other subjects", () => {
    const blocks = parseDocumentBlocks("1. 第一题\n2，第二题\n3. 第三题", config);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].content).toContain("2，第二题");
  });
});


describe("math question numbering", () => {
  const mathConfig = { ...config, subject: "数学" };

  it("separates the next consecutive question from an unnumbered summary", () => {
    const blocks = parseDocumentBlocks([
      "12. 已知命题 p 与 q，判断真假。",
      "解：分别讨论四种情况。",
      "总结：",
      "对于命题，学生要能判断它们的真假。",
      "13.指出下列命题中的条件 p 和结论 q：",
      "（1）若 ab=0，则 a=0。",
      "（2）若 a<0，则 |a|>0。",
    ].join("\n"), mathConfig);
    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(2);
    expect(questions[0].summary).toBe("对于命题，学生要能判断它们的真假。");
    expect(questions[1].content).toContain("13.指出下列命题中的条件");
    expect(questions[1].content).toContain("（2）若 a<0");
  });

  it.each(["13·指出条件", "13。指出条件", "13—指出条件", "13 指出条件", "１３．指出条件"])(
    "recovers a consecutive math number with an unusual delimiter (%s)", (next) => {
      const blocks = parseDocumentBlocks([
        "12. 判断命题 p 的真假。",
        "总结：需要辨析命题和条件。",
        next,
        "14. 求函数的定义域。",
      ].join("\n"), mathConfig);
      expect(blocks.filter((block) => block.type === "question")).toHaveLength(3);
      expect(blocks[1]).toMatchObject({ type: "question", content: next });
    },
  );

  it("does not treat decimals or established numbered summary lists as new questions", () => {
    const blocks = parseDocumentBlocks([
      "1. 判断下列命题。",
      "总结：",
      "1. 先辨析条件。",
      "2. 再判断命题的真假。",
      "补充：13.5 是小数，不是题号。",
      "2. 求下列函数的值。",
    ].join("\n"), mathConfig);
    expect(blocks.filter((block) => block.type === "question")).toHaveLength(2);
    expect(blocks[0].summary).toContain("2. 再判断");
  });

  it.each(["19．21世纪汽车博览会在上海举行，下表为颜色分布如下表所示：", "19.21世纪汽车博览会在上海举行，下表为颜色分布如下表所示："])(
    "recognizes a consecutive question with a numeric stem (%s)", (stem) => {
      const blocks = parseDocumentBlocks([
        "18．求函数的值。",
        "【答案】1",
        "【总结】注意定义域。",
        stem,
        "（1）求概率。",
        "【答案】0.5",
        "20．求曲线的方程。",
      ].join("\n"), mathConfig);
      const questions = blocks.filter((block) => block.type === "question");
      expect(questions.map((block) => block.content)).toEqual([
        "18．求函数的值。", `${stem}\n（1）求概率。`, "20．求曲线的方程。",
      ]);
      expect(questions[1].answer).toBe("0.5");
      expect(findMathQuestionNumberSequenceGaps(questions)).toEqual([]);
    },
  );

  it("does not mistake an image-only inline answer for a trailing answer key", () => {
    const blocks = parseDocumentBlocks([
      "1．计算第一题。",
      "【答案】![文档图片](/api/files/equation.png)",
      "【分析】直接计算。",
      "2．计算第二题。",
      "【答案】2",
      "3．计算第三题。",
      "【答案】3",
    ].join("\n"), mathConfig);
    expect(blocks.filter((block) => block.type === "question")).toHaveLength(3);
    expect(blocks[0].answer).toBe("![文档图片](/api/files/equation.png)");
  });

  it("keeps decimal values and expressions inside the previous question", () => {
    const blocks = parseDocumentBlocks([
      "18．求结果。",
      "【解析】计算如下：",
      "19.21+2=21.21",
      "19．21元",
      "19.21是近似值。",
      "19．求另一个结果。",
    ].join("\n"), mathConfig);
    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(2);
    expect(questions[0].analysis).toContain("19.21+2=21.21\n19．21元\n19.21是近似值。");
  });

  it("reports missing math numbers and supports teacher-confirmed local repair", () => {
    const blocks = parseDocumentBlocks([
      "12. 已知命题 p，求证。",
      "总结：先化简。",
      "13指出下列命题的条件。",
      "（1）若 ab=0，则 a=0。",
    ].join("\n"), mathConfig);
    expect(blocks).toHaveLength(1);
    expect(findSuspectedMathQuestionNumbers(blocks, mathConfig)).toEqual([{
      blockId: blocks[0].id,
      number: 13,
    }]);
    const repaired = reparseMathQuestionBlock(blocks[0], mathConfig, [13]);
    expect(repaired).toHaveLength(2);
    expect(repaired![0].summary).toBe("先化简。");
    expect(repaired![1].content).toContain("13指出下列命题");
    expect(repaired![1].content).toContain("（1）若 ab=0");
    expect(reparseMathQuestionBlock(blocks[0], mathConfig, [13, 14])).toBeNull();
    expect(findMathQuestionNumberGaps(repaired!, mathConfig)).toEqual([]);
  });

  it("highlights gaps between recognized questions within a section", () => {
    const blocks = parseDocumentBlocks([
      "11. 解方程。",
      "13. 判断命题。",
    ].join("\n"), mathConfig);
    expect(findMathQuestionNumberGaps(blocks, mathConfig)).toEqual([{
      afterBlockId: blocks[0].id,
      previousNumber: 11,
      nextNumber: 13,
    }]);
  });
});

describe("issue 1424: inline answers and math subquestion regrouping", () => {
  it("collects later math essay prompts and numbers interleaved solutions", () => {
    const blocks = parseDocumentBlocks([
      "一、解答题",
      "例2 已知正方体 ABCD-A1B1C1D1，如图所示。",
      "![文档图片](/api/files/example.png)",
      "（1）判断 A、C、M 三点是否共面；",
      "解析：连接 AC，由三点确定一个平面，故共面。",
      "![文档图片](/api/files/solution.png)",
      "（2）求证 EF 平面 ABCD。",
      "连接 E、F，利用平行关系即可证明。",
    ].join("\n"), { ...config, subject: "数学" });
    const question = blocks.find((block) => block.type === "question");
    expect(question?.content).toContain("（1）判断");
    expect(question?.content).toContain("（2）求证");
    expect(question?.analysis).toContain("（1）连接 AC");
    expect(question?.analysis).toContain("（2）连接 E、F");
    expect(question?.analysis).not.toContain("（2）求证");
  });

  it("keeps analysis references that do not introduce new questions", () => {
    const blocks = parseDocumentBlocks([
      "一、解答题",
      "例1 求下列函数的值。",
      "（1）求 f(0)。",
      "解析：代入即可。",
      "（2）在图中的曲线仍然连续。",
    ].join("\n"), { ...config, subject: "数学" });
    const question = blocks.find((block) => block.type === "question");
    expect(question?.analysis).toContain("（2）在图中的曲线");
    expect(question?.content).not.toContain("（2）在图中的曲线");
  });

  it("extracts math choice answer when an image follows it", () => {
    const blocks = parseDocumentBlocks([
      "一、选择题",
      "28. 如图已知四边形，正确选项是（D）。",
      "![文档图片](/api/files/diagram.png)",
      "A. 2/3 B. 1/4 C. 1/3 D. 1/2",
    ].join("\n"), { ...config, subject: "数学" });
    expect(blocks[1]).toMatchObject({ questionType: "single", answer: "D" });
    expect(blocks[1].content).toContain("![文档图片]");
  });
});

describe("math document standalone subquestion labels", () => {
  it("moves a standalone second label and its next prompt out of analysis", () => {
    const blocks = parseDocumentBlocks([
      "一、解答题",
      "例1 已知正方体。",
      "（1）证明 AC 与 EF 平行。",
      "解析：由平行公理可得。",
      "（2）",
      "求直线 AB 与平面 DEF 的距离。",
      "利用平面法向量可得距离。",
    ].join("\n"), { ...config, subject: "数学" });
    const question = blocks.find((block) => block.type === "question");
    expect(question?.content).toContain("（2） 求直线 AB");
    expect(question?.analysis).toContain("（1）由平行公理可得。");
    expect(question?.analysis).toContain("（2）利用平面法向量");
  });
});

describe("issue 1439: image-adjacent mixed answer and stem", () => {
  const math = { ...config, subject: "数学" };

  it("recovers ABC as a multiple choice answer even under a generic choice section, with a diagram", () => {
    const questions = parseDocumentBlocks([
      "一、选择题",
      "6. 如图所示，平面展开图中下列结论正确的是（ABC）",
      "![文档图片](/api/files/diagram.png)",
      "（第6题）",
      "A. 平面 EFGH 平行于平面 ABCD",
      "B. PA 平行于平面 BDG",
      "C. EF 平行于平面 PBC",
      "D. EF 平行于平面 BDG",
      "解析：如图展开即可。",
    ].join("\n"), math).filter((block) => block.type === "question");
    expect(questions).toHaveLength(1);
    expect(questions[0]).toMatchObject({ questionType: "multiple", answer: "ABC" });
    expect(questions[0].content).toContain("正确的是（    ）");
    expect(questions[0].content).toContain("![文档图片]");
    expect(questions[0].options).toHaveLength(4);
  });

  it("does not mistake a geometric plane (ABC) for a multiple-choice answer", () => {
    const question = parseDocumentBlocks([
      "一、选择题",
      "6. 求点到平面（ABC）的距离，并选择正确选项。",
      "A. 1", "B. 2", "C. 3", "D. 4",
    ].join("\n"), math).find((block) => block.type === "question")!;
    expect(question.content).toContain("平面（ABC）");
    expect(question.answer).toBeUndefined();
  });

  it("moves the second subquestion from analysis after an inline solution figure and caption", () => {
    const question = parseDocumentBlocks([
      "三、解答题",
      "10. 如图，在三棱柱 ABC-A1B1C1 中，M、N 分别是线段 A1B、AC1 的中点。",
      "![文档图片](/api/files/question.png)",
      "（第10题）",
      "（1）求证：MN 平行于平面 ABC。",
      "解析：如图，连接 A1C，利用中位线即可证明。",
      "![文档图片](/api/files/answer.png)（第10题答）",
      "（2）在线段 BC1 上是否存在一点 P，使得平面 MNP 平行于平面 ABC？若存在，指出点 P 的具体位置；若不存在，请说明理由。",
      "存在。当 P 为 BC1 的中点时，证明如下。",
    ].join("\n"), math).find((block) => block.type === "question")!;
    expect(question.content).toContain("（2）在线段 BC1 上是否存在一点 P");
    expect(question.analysis).toContain("![文档图片](/api/files/answer.png)");
    expect(question.analysis).not.toContain("（2）在线段 BC1 上是否存在一点 P");
    expect(question.analysis).toContain("（2）存在。当 P 为 BC1 的中点时");
  });

  it("extracts a second prompt that shares a Word paragraph with a preceding image", () => {
    const question = parseDocumentBlocks([
      "三、解答题",
      "10. 如图，设 M 为线段 AB 中点。",
      "（1）证明直线 MN 平行于平面 ABC。",
      "解析：由平行关系可得。",
      "![文档图片](/api/files/answer.png)（第10题答）（2）在线段 BC 上是否存在一点 P，使得 MN 平行于直线 CP？",
      "存在，P 为中点。",
    ].join("\n"), math).find((block) => block.type === "question")!;
    expect(question.content).toContain("（2）在线段 BC 上是否存在一点 P");
    expect(question.analysis).toContain("![文档图片](/api/files/answer.png)");
    expect(question.analysis).toContain("（2）存在，P 为中点。");
  });
});


describe("issue 1454: mathematics compound example numbering", () => {
  const math = { ...config, subject: "数学" };

  it("recognizes 例1-1, 例2-1 and 例1-2 as distinct top-level questions", () => {
    const blocks = parseDocumentBlocks([
      "例1-1 求函数 f(x) 的定义域。",
      "答案：全体实数。",
      "例2-1 已知双曲线，求离心率。",
      "解析：由定义可得。",
      "例1-2 求双曲线的渐近线。",
      "答案：y=2x。",
    ].join("\n"), math);
    expect(blocks.filter((block) => block.type === "question")).toMatchObject([
      { content: "例1-1 求函数 f(x) 的定义域。", answer: "全体实数。" },
      { content: "例2-1 已知双曲线，求离心率。", analysis: "由定义可得。" },
      { content: "例1-2 求双曲线的渐近线。", answer: "y=2x。" },
    ]);
    expect(findMathQuestionNumberGaps(blocks, math)).toEqual([]);
  });

  it("splits immediately following numbered subquestions with separate solutions", () => {
    const blocks = parseDocumentBlocks([
      "例1-2（1）若双曲线过点 P，求方程。",
      "答案：x²-y²=1。",
      "解析：代入坐标。",
      "（2）已知离心率，求另一方程。",
      "答案：x²-2y²=1。",
      "解析：根据离心率计算。",
      "例1-3（1）计算新的例题。",
    ].join("\n"), math).filter((block) => block.type === "question");
    expect(blocks).toMatchObject([
      { content: "例1-2（1）若双曲线过点 P，求方程。", answer: "x²-y²=1。", analysis: "代入坐标。" },
      { content: "（2）已知离心率，求另一方程。", answer: "x²-2y²=1。", analysis: "根据离心率计算。" },
      { content: "例1-3（1）计算新的例题。" },
    ]);
  });

  it("splits same-paragraph numbered parts and distributes their labelled answers", () => {
    const blocks = parseDocumentBlocks([
      "例2-1（1）求第一式。（2）求第二式。",
      "答案：（1）x=1。（2）x=2。",
      "解析：（1）移项。（2）化简。",
    ].join("\n"), math).filter((block) => block.type === "question");
    expect(blocks).toMatchObject([
      { content: "例2-1（1）求第一式。", answer: "x=1。", analysis: "移项。" },
      { content: "（2）求第二式。", answer: "x=2。", analysis: "化简。" },
    ]);
  });

  it("regroups an essay's later prompts from analysis and labels their solutions", () => {
    const blocks = parseDocumentBlocks([
      "一、解答题",
      "例3-2（2025·淄博期末）已知双曲线 C，离心率为根号5/2。",
      "（1）求双曲线 C 的标准方程；",
      "解析：由条件计算，方程为 x²/4-y²=1。",
      "（2）若 F1、F2 为焦点，求直线方程。",
      "由题意联立方程，可得直线斜率。",
    ].join("\n"), math).filter((block) => block.type === "question");
    expect(blocks).toHaveLength(1);
    expect(blocks[0].content).toContain("例3-2（2025·淄博期末）");
    expect(blocks[0].content).toContain("（1）求双曲线");
    expect(blocks[0].content).toContain("（2）若 F1、F2 为焦点");
    expect(blocks[0].analysis).toContain("（1）由条件计算");
    expect(blocks[0].analysis).toContain("（2）由题意联立");
    expect(blocks[0].analysis).not.toContain("（2）若 F1");
  });

  it("does not mistake subtraction or subject-specific labels for compound examples", () => {
    const source = [
      "例1 求值。",
      "3-2=1。",
      "例1-2 求新题。",
    ].join("\n");
    const blocks = parseDocumentBlocks(source, math).filter((block) => block.type === "question");
    expect(blocks).toHaveLength(2);
    expect(blocks[0].content).toContain("3-2=1。");
    expect(parseDocumentBlocks("例1-2 求新题。", { ...config, subject: "地理" }))
      .toHaveLength(1);
  });
});

describe("issue 1470: math essay subquestions alternating with worked solutions", () => {
  const math = { ...config, subject: "数学" };

  it("collects all prompts and numbers every 【解答】 segment", () => {
    const questions = parseDocumentBlocks([
      "三、解答题",
      "例3 已知四面体 P-ABC，求以下空间角。",
      "（1）求直线 PA 与 BC 所成的角。",
      "【解答】取 M 为 AB 中点，连接 PM。",
      "根据向量关系求得 $\\cos\\theta=1/2$。",
      "（2）计算直线 PA 与平面 ABC 所成的角。",
      "【解答】建立空间直角坐标系。",
      "所以该角为 $30^\\circ$。",
      "（3）证明平面 PAB 垂直平面 PAC。",
      "【解答】由法向量垂直可证。",
    ].join("\n"), math).filter((block) => block.type === "question");
    expect(questions).toHaveLength(1);
    expect(questions[0].content).toContain("（1）求直线");
    expect(questions[0].content).toContain("（2）计算直线");
    expect(questions[0].content).toContain("（3）证明平面");
    expect(questions[0].content).not.toContain("取 M 为");
    expect(questions[0].analysis).toContain("（1）取 M 为 AB 中点");
    expect(questions[0].analysis).toContain("（2）建立空间直角坐标系");
    expect(questions[0].analysis).toContain("（3）由法向量垂直可证");
    expect(questions[0].analysis).not.toContain("（2）计算直线");
  });

  it("handles first subquestion on the shared-stem line", () => {
    const questions = parseDocumentBlocks([
      "三、解答题",
      "例4 如图，在正四面体中，（1）求直线 AB 与 CD 的夹角。",
      "【解答】由空间向量数量积得角为直角。",
      "（2）求直线 AB 与平面 BCD 所成的角。",
      "【解答】建立法向量后得结果。",
    ].join("\n"), math).filter((block) => block.type === "question");
    expect(questions).toHaveLength(1);
    expect(questions[0].content).toContain("（2）求直线 AB");
    expect(questions[0].analysis).toContain("（1）由空间向量数量积");
    expect(questions[0].analysis).toContain("（2）建立法向量");
    expect(questions[0].analysis).not.toContain("（2）求直线 AB");
  });
});

describe("issue 1470: long rich-text math essay prompts", () => {
  it("recovers the second subquestion even when a Word-imported math expression is very long", () => {
    const longCondition = '<i class="math-variable">OA</i>＝2<i class="math-variable">OD</i>＝2，直线<i class="math-variable">DC</i>与平面<i class="math-variable">PBC</i>所成角的正弦值为$\\frac{4\\sqrt{5}}{15}$，';
    const blocks = parseDocumentBlocks([
      "四、解答题",
      "9．已知底面为菱形的四棱锥 P-ABCD，完成下面两个小问。",
      "(1) 求证：PO⊥平面 ABCD。",
      "【解答】由面面垂直得 PO⊥平面 ABCD。",
      `(2) 若${longCondition}求平面 PAC 与平面 PBC 夹角的余弦值。`,
      "【解答】建立坐标系，求得两平面法向量的夹角。",
    ].join("\n"), { ...config, subject: "数学" }).filter((block) => block.type === "question");
    expect(blocks).toHaveLength(1);
    expect(blocks[0].content).toContain("(2) 若");
    expect(blocks[0].analysis).toContain("（1）由面面垂直");
    expect(blocks[0].analysis).toContain("（2）建立坐标系");
    expect(blocks[0].analysis).not.toContain("(2) 若");
  });
});

describe("issue 1476: circled indices in mathematical solutions", () => {
  const math = { ...config, subject: "数学" };

  it("keeps circled alternative solution steps in analysis rather than creating a question", () => {
    const questions = parseDocumentBlocks([
      "训练1 （1）求双曲线的标准方程。",
      "答案：$4x^2-y^2=1$。",
      "解析：方法一：①若双曲线的焦点在x轴上，则可得方程。",
      "②若双曲线的焦点在y轴上，则可得另一方程。",
      "方法二：将已知点代入，得到相同结果。",
      "（2）已知双曲线的离心率，求其标准方程。",
      "答案：$x^2-y^2=1$。",
      "解析：由离心率可解出参数。",
    ].join("\n"), math).filter((block) => block.type === "question");

    expect(questions).toHaveLength(2);
    expect(questions[0].content).toBe("训练1 （1）求双曲线的标准方程。");
    expect(questions[0].analysis).toContain("①若双曲线的焦点在x轴上");
    expect(questions[0].analysis).toContain("②若双曲线的焦点在y轴上");
    expect(questions[0].analysis).toContain("方法二：将已知点代入");
    expect(questions[1].content).toContain("（2）已知双曲线的离心率");
  });

  it("keeps consecutive circled solutions within a numbered math question", () => {
    const questions = parseDocumentBlocks([
      "例1 ①求方程的两个解。",
      "答案：$x=1$ 或 $x=-1$。",
      "解析：方法一：代入求根。",
      "②利用公式求根，得到同样的结果。",
      "所以两个根分别为1和-1。",
    ].join("\n"), math).filter((block) => block.type === "question");

    expect(questions).toHaveLength(1);
    expect(questions[0].analysis).toContain("②利用公式求根");
  });

  it("recognizes a clear circled choice question even after an earlier solution", () => {
    const questions = parseDocumentBlocks([
      "训练2 ①第一小题 A. 甲 B. 乙 C. 丙 D. 丁",
      "答案：A",
      "解析：先判断甲的真假。",
      "②第二小题 A. 戊 B. 己 C. 庚 D. 辛",
      "答案：B",
      "解析：再判断己的真假。",
    ].join("\n"), math).filter((block) => block.type === "question");

    expect(questions).toHaveLength(2);
    expect(questions.map((question) => question.answer)).toEqual(["A", "B"]);
    expect(questions[1].content).toContain("②第二小题");
  });

  it("keeps circled procedure verbs like 求导 and 计算 inside analysis", () => {
    const questions = parseDocumentBlocks([
      "例2 ①求函数的最值。",
      "解析：①求导得到 f'(x)=2x。",
      "②计算驻点可得 x=0。",
      "③求导数符号便可确定最值。",
    ].join("\n"), math).filter((block) => block.type === "question");

    expect(questions).toHaveLength(1);
    expect(questions[0].analysis).toContain("②计算驻点");
    expect(questions[0].analysis).toContain("③求导数符号");
  });

  it("continues splitting genuine circled subquestions in the stem", () => {
    const questions = parseDocumentBlocks([
      "训练1 ①第一小题 A. 甲 B. 乙 C. 丙 D. 丁",
      "②第二小题 A. 戊 B. 己 C. 庚 D. 辛",
    ].join("\n"), math).filter((block) => block.type === "question");

    expect(questions).toHaveLength(2);
    expect(questions[1].content).toContain("②第二小题");
  });
});

describe("compact grouped mathematics answer keys", () => {
  const questions = Array.from({ length: 14 }, (_, i) => `${i + 1}. 第${i + 1}题${i < 8 ? " A. 甲 B. 乙 C. 丙 D. 丁" : "，求结果。"}`);

  it("assigns spaced single, multiple and formula answers by explicit number range", () => {
    const blocks = parseDocumentBlocks([
      "一、单选题", ...questions.slice(0, 8),
      "二、多选题", ...questions.slice(8, 11),
      "三、填空题", ...questions.slice(11),
      "高三数学参考答案",
      "单选题1-8：C D B A D B B C",
      "多选题9-11：ACD   AD   ACD",
      "填空题12-14：  1  ![公式](/api/files/paper-1/assets/rId263?officeMetafile=wmf)  3",
    ].join("\n"), { ...config, subject: "数学" });
    const parsed = blocks.filter((item) => item.type === "question");
    expect(parsed).toHaveLength(14);
    expect(parsed.map((item) => item.answer)).toEqual([
      "C", "D", "B", "A", "D", "B", "B", "C", "ACD", "AD", "ACD",
      "1", "![公式](/api/files/paper-1/assets/rId263?officeMetafile=wmf)", "3",
    ]);
  });

  it("leaves incomplete ranges unassigned rather than shifting answers", () => {
    const blocks = parseDocumentBlocks([
      "三、填空题", ...questions.slice(11),
      "高三数学参考答案", "填空题12-14： 1 3",
    ].join("\n"), { ...config, subject: "数学" });
    const parsed = blocks.filter((item) => item.type === "question");
    expect(parsed).toHaveLength(3);
    expect(parsed.every((item) => !item.answer)).toBe(true);
  });
});

describe("issue 1539: interleaved mathematics essay prompts", () => {
  const math = { ...config, subject: "数学" };

  it("recovers the sequence question 12 second prompt beginning with 令 (screenshot reconstruction)", () => {
    const blocks = parseDocumentBlocks([
      "12．（2026·临沂期中节选）已知数列{a_n}中，a_1=1，a_n+a_{n+1}=6×5^n。",
      "(1) 证明：数列{a_n-5^n}是等比数列；",
      "解析：因为 a_1=1，a_{n+1}-5^{n+1}=-(a_n-5^n)，所以数列{a_n-5^n}是等比数列。",
      "(2) 令 b_n=n^3/(a_n-4(-1)^n)，求数列{b_n}的最大项。",
      "由(1)知 a_n=5^n+4(-1)^n，所以 b_n=n^3/5^n。",
      "当 n=2 时，数列{b_n}的最大项为 b_2=8/25。",
      "B组 滚动小练",
      "13．已知等差数列，求其前 n 项和。",
    ].join("\n"), math);

    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(2);
    expect(questions[0].content).toContain("(1) 证明：数列");
    expect(questions[0].content).toContain("(2) 令 b_n=");
    expect(questions[0].analysis).toContain("（1）因为 a_1=1");
    expect(questions[0].analysis).toContain("（2）由(1)知 a_n=");
    expect(questions[0].analysis).not.toContain("(2) 令 b_n=");
    expect(questions[0].analysis).not.toContain("B组");
    expect(blocks.filter((block) => block.type === "groupTitle").map((block) => block.content))
      .toEqual(["B组 滚动小练"]);
  });

  it("separates a Word-joined project heading from a preceding solution sentence", () => {
    const blocks = parseDocumentBlocks([
      "12．已知数列{a_n}，求其最大项。",
      "解析：比较相邻两项得到 b_2=8/25。B组 滚动小练",
      "13．已知等比数列，求其公比。",
    ].join("\n"), math);
    expect(blocks.filter((block) => block.type === "groupTitle").map((block) => block.content))
      .toEqual(["B组 滚动小练"]);
    expect(blocks.filter((block) => block.type === "question")[0].analysis)
      .toBe("比较相邻两项得到 b_2=8/25。");
  });

  it("does not mistake a numbered computation introduced by 令 for a later prompt", () => {
    const question = parseDocumentBlocks([
      "12．已知数列{a_n}，(1) 证明其为等比数列。",
      "解析：由递推关系得到公比为 2。",
      "(2) 令 x=2 并求得 b=4，因此原命题成立。",
    ].join("\n"), math).find((block) => block.type === "question")!;
    expect(question.content).not.toContain("(2) 令 x=2");
    expect(question.analysis).toContain("(2) 令 x=2");
  });

  it("regroups a later proof prompt beginning with 过 and keeps solutions numbered", () => {
    const blocks = parseDocumentBlocks([
      "B组",
      "11．已知双曲线 C 的左、右顶点分别为 A、B，左焦点为 F。",
      "(1) 求双曲线 C 的标准方程；",
      "【解答】由题意可得双曲线的标准方程为 x²-y²/3=1。",
      "(2) 过左焦点 F 的直线 l 分别交双曲线 C 的左、右两支于 N、M，直线 AM 与 BN 相交于点 T，求证：点 T 在定直线上。",
      "【解答】设交点坐标并联立方程，解得点 T 的横坐标为常数。",
      "C组",
      "12．已知抛物线，求其焦点坐标。",
    ].join("\n"), math);

    expect(blocks.filter((block) => block.type === "groupTitle").map((block) => block.content))
      .toEqual(["B组", "C组"]);
    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(2);
    expect(questions[0].content).toContain("(1) 求双曲线");
    expect(questions[0].content).toContain("(2) 过左焦点 F");
    expect(questions[0].analysis).toContain("（1）由题意可得");
    expect(questions[0].analysis).toContain("（2）设交点坐标");
    expect(questions[0].analysis).not.toContain("(2) 过左焦点");
    expect(questions[1].content).toContain("12．已知抛物线");
  });

  it("recognizes math-formatted B/C project headings from Word", () => {
    const blocks = parseDocumentBlocks([
      "12．已知数列，求最大项。",
      "【解答】由递推关系得到最大项。",
      '<i class="math-vector">B</i>组　滚动小练',
      "13．已知等差数列，求公差。",
      '<i class="math-variable">C</i>组',
      "14．已知等比数列，求公比。",
    ].join("\n"), math);
    expect(blocks.filter((block) => block.type === "groupTitle").map((block) => block.content))
      .toEqual(['<i class="math-vector">B</i>组　滚动小练', '<i class="math-variable">C</i>组']);
    const questions = blocks.filter((block) => block.type === "question");
    expect(questions).toHaveLength(3);
    expect(questions[0].analysis).not.toContain("滚动小练");
    expect(questions[1].content).toContain("13．");
  });

  it("splits a solution sentence joined with a math-formatted project heading", () => {
    const blocks = parseDocumentBlocks([
      "12．已知数列，求最大项。",
      '【解答】得到最大项。<i class="math-vector">B</i>组 滚动小练',
      "13．已知等差数列，求公差。",
    ].join("\n"), math);
    expect(blocks.filter((block) => block.type === "groupTitle").map((block) => block.content))
      .toEqual(['<i class="math-vector">B</i>组 滚动小练']);
    expect(blocks.filter((block) => block.type === "question")[0].analysis)
      .toBe("得到最大项。");
  });

  it("does not promote a numbered proof step into an essay prompt", () => {
    const question = parseDocumentBlocks([
      "四、解答题",
      "11．已知双曲线 C，求其标准方程。",
      "(1) 求出参数 a；",
      "【解答】先根据离心率建立关系式。",
      "(2) 过点 A 作辅助线，由相似三角形可得 b 的值。",
    ].join("\n"), math).find((block) => block.type === "question")!;
    expect(question.content).not.toContain("(2) 过点 A");
    expect(question.analysis).toContain("(2) 过点 A");
  });
});

describe("issue 1619: math answers and explanations in the same paragraph", () => {
  const math = { ...config, subject: "数学" };

  it("splits numbered answers with or without analysis labels and preserves highlights", () => {
    const blocks = parseDocumentBlocks([
      "一、选择题",
      "1. 选择正确结论 A. 甲 B. 乙 C. 丙 D. 丁",
      "2. 选择正确结论 A. 甲 B. 乙 C. 丙 D. 丁",
      "3. 选择正确结论 A. 甲 B. 乙 C. 丙 D. 丁",
      "4. 选择正确结论 A. 甲 B. 乙 C. 丙 D. 丁",
      "参考答案与解析",
      "1. B 解析 由条件可知。",
      "2. C 函数单调递增。【试题亮点】考查函数性质。",
      "3. Ｄ 易知",
      "【试题亮点】注意边界。",
      "4. A 初步计算。",
      "【解析】进一步验证。",
    ].join("\n"), math).filter((block) => block.type === "question");
    expect(blocks).toHaveLength(4);
    expect(blocks.map((block) => block.answer)).toEqual(["B", "C", "Ｄ", "A"]);
    expect(blocks.map((block) => block.analysis)).toEqual([
      "由条件可知。", "函数单调递增。", "易知", "初步计算。\n进一步验证。",
    ]);
    expect(blocks[1].summary).toBe("考查函数性质。");
    expect(blocks[2].summary).toBe("注意边界。");
  });
});

describe("issue 1707: answers embedded in mathematics stems", () => {
  it("extracts choice and numeric fill answers even when only analysis follows", () => {
    const source = String.raw`一、单项选择题
5. 若 $3\sin(\pi-\alpha)-4\cos\alpha=0$，则 $1-\cos2\alpha=$（ <i class="math-variable">D</i> ）
A. 7 B. 18 C. 27 D. 32
解析：由已知条件计算。
6. 则 $\tan\theta=\left(\quad\mathrm{A}\quad\right)$
A. 1 B. 2 C. 3 D. 4
解析：化简可得。
二、填空题
13. 计算：$\frac{1}{1}=$____ 1 ____。
解析：原式等于 1。`;
    const questions = parseDocumentBlocks(source, { ...config, subject: "数学" }).filter((block) => block.type === "question");
    expect(questions.map((block) => block.answer)).toEqual(["D", "A", "1"]);
    expect(questions[0].content).not.toContain('>D<');
    expect(questions[1].content).not.toContain('mathrm{A}');
    expect(questions[2].content).toContain("____。");
  });
});

describe("issue 1726: math choice questions with numbered statements", () => {
  const mathConfig = { ...config, subject: "数学" };

  it.each([
    [
      "① 甲成立② 乙不成立③ 丙成立④ 丁不成立".replace(/②/g, "\n②").replace(/③/g, "\n③").replace(/④/g, "\n④"),
      "single", "B",
    ],
    [
      "① 甲成立\n② 乙不成立\n③ 丙成立\n④ 丁不成立",
      "multiple", "BC",
    ],
    [
      "（1）甲成立\n（2）乙不成立\n（3）丙成立\n（4）丁不成立",
      "single", "A",
    ],
  ] as const)("keeps numbered statements as a %s choice question: %s", (statements, answerType, answer) => {
    const blocks = parseDocumentBlocks([
      "二、选择题",
      "13. 设集合 $M_m(n)$。下列说法正确的是（ ）",
      statements,
      "A. ①②③ B. ①②④ C. ①③④ D. ②③④",
      `答案：${answer}`,
    ].join("\n"), mathConfig);
    const question = blocks.find((block) => block.type === "question")!;
    expect(question.questionType).toBe(answerType);
    expect(question.options).toHaveLength(4);
    expect(question.answer).toBe(answer);
  });

  it("keeps an inline option math choice single choice", () => {
    const blocks = parseDocumentBlocks(
      "13. 设集合 $M_m(n)$。下列说法正确的是（ ）\nA. 甲 B. 乙 C. 丙 D. 丁",
      mathConfig,
    );
    expect(blocks.find((block) => block.type === "question")).toMatchObject({ questionType: "single" });
  });
});
