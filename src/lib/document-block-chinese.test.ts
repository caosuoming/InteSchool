import { describe, expect, it } from "vitest";
import { parseDocumentBlocks, type DocumentParseConfig } from "./document-block-parser";

const config: DocumentParseConfig = {
  subject: "语文",
  headingKeywords: ["一", "二", "三", "四"],
  questionKeywords: ["例", "练习", "第"],
  answerKeywords: ["答案", "【答案】", "参考答案", "答："],
  analysisKeywords: ["解析", "【解析】", "详解", "【详解】"],
  summaryKeywords: ["总结", "【总结】"],
  singleChoiceKeywords: ["单选"],
  multipleChoiceKeywords: ["多选"],
  fillBlankKeywords: ["填空", "___"],
  essayKeywords: ["解答", "说明"],
};

const parse = (lines: string[], subject = "语文") =>
  parseDocumentBlocks(lines.join("\n"), { ...config, subject });

const questions = (lines: string[], subject = "语文") =>
  parse(lines, subject).filter((block) => block.type === "question");

describe("语文试卷拆解规则 (#1773)", () => {
  it("把试卷头信息聚合为一个文档信息块", () => {
    const blocks = parse([
      "2026届高三语文模拟卷",
      "本试卷共 22 小题，满分 150 分。考试用时 150 分钟。",
      "注意事项：",
      "1. 答卷前，考生务必用黑色字迹钢笔或签字笔将自己的姓名、考生号、考场号和座位号填写在答题卡上。",
      "2. 作答选择题时，选出每小题答案后，用 2B 铅笔在答题卡上对应题目选项的答案信息点涂黑。",
      "3. 非选择题必须用黑色字迹钢笔或签字笔作答，答案必须写在答题卡各题目指定区域内相应位置上。",
      "一、阅读（72分）",
      "（一）阅读Ⅰ（本题共 5 小题，18 分）",
      "阅读下面的文字，完成下面小题。",
      "1. 下列对原文相关内容的理解和分析，不正确的一项是（ ）",
      "A. 廊桥属于当代产物",
      "B. 赵州桥与虹桥与地域文化相关",
      "C. 廊桥多分布在南方山区",
      "D. 廊桥是纯粹的实用建筑",
    ]);
    const infos = blocks.filter((block) => block.type === "documentInfo");
    expect(infos).toHaveLength(1);
    expect(infos[0].content).toContain("本试卷共 22 小题");
    expect(infos[0].content).toContain("注意事项：");
    expect(infos[0].content).toContain("答卷前");
    expect(infos[0].content).toContain("非选择题必须用黑色字迹钢笔");
    expect(blocks.filter((block) => block.type === "question").every(
      (block) => !block.content.includes("答卷前"),
    )).toBe(true);
  });

  it("以（一）（二）为界把阅读材料与小题合并为一道题", () => {
    const parsed = questions([
      "一、阅读（72分）",
      "（一）阅读Ⅰ（本题共 2 小题，6 分）",
      "阅读下面的文字，完成下面小题。",
      "“廊桥”指的是沿桥梁全长覆盖有廊屋的桥。",
      "1. 下列对原文相关内容的理解和分析，不正确的一项是（ ）",
      "A. 廊桥属于当代产物",
      "B. 廊桥与地域文化相关",
      "C. 廊桥多分布在南方山区",
      "D. 廊桥是纯粹的实用建筑",
      "2. 下列对材料相关内容的理解和分析，正确的一项是（ ）",
      "A. 廊桥起源于宋代",
      "B. 廊桥具有文化意义",
      "C. 廊桥全部为木结构",
      "D. 廊桥只用于交通",
      "（二）阅读Ⅱ（本题共 1 小题，3 分）",
      "阅读下面的文字，完成下面小题。",
      "3. 下列说法不正确的一项是（ ）",
      "A. 甲 B. 乙 C. 丙 D. 丁",
    ]);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].content).toContain("（一）阅读Ⅰ");
    expect(parsed[0].content).toContain("阅读下面的文字");
    expect(parsed[0].content).toContain("1. 下列对原文");
    expect(parsed[0].content).toContain("2. 下列对材料");
    expect(parsed[0].content).not.toContain("3. 下列说法");
    expect(parsed[1].content).toContain("（二）阅读Ⅱ");
    expect(parsed[1].content).toContain("3. 下列说法");
  });

  it("识别四种阅读题型并给出细分题型", () => {
    const parsed = questions([
      "一、现代文阅读",
      "（一）阅读Ⅰ（本题共 2 小题，6 分）",
      "阅读下面的文字，完成下面小题。",
      "1. 下列说法不正确的一项是（ ） A. 甲 B. 乙 C. 丙 D. 丁",
      "2. 下列说法正确的一项是（ ） A. 甲 B. 乙 C. 丙 D. 丁",
      "二、文言文阅读",
      "（一）阅读下面的文言文，完成下面小题。",
      "阅读下面的文言文，完成下面小题。",
      "1. 下列对文中画波浪线部分的断句，正确的一项是（ ） A. 甲 B. 乙 C. 丙 D. 丁",
      "三、古代诗歌阅读",
      "（一）阅读下面这首唐诗，完成下面小题。",
      "1. 下列对这首诗的理解和赏析，不正确的一项是（ ） A. 甲 B. 乙 C. 丙 D. 丁",
      "四、整本书阅读",
      "（一）阅读《乡土中国》，完成下面小题。",
      "1. 下列说法不正确的一项是（ ） A. 甲 B. 乙 C. 丙 D. 丁",
    ]);
    expect(parsed.map((block) => block.questionType)).toEqual([
      "chineseModernReading",
      "chineseClassicalReading",
      "chinesePoetryReading",
      "chineseWholeBookReading",
    ]);
    expect(parsed[0].categories).toContain("现代文阅读·2个小题");
    expect(parsed[1].categories).toContain("文言文阅读·1个小题");
  });

  it("把【参考译文】识别为独立字段，并据此判定文言文阅读", () => {
    const parsed = questions([
      "一、阅读（72分）",
      "（一）阅读下面的文言文，完成下面小题。",
      "阅读下面的文言文，完成下面小题。",
      "1. 下列对文中内容的理解，不正确的一项是（ ） A. 甲 B. 乙 C. 丙 D. 丁",
      "【答案】D",
      "【解析】考查文言实词。",
      "【参考译文】",
      "古时候楚国有个人，他家的院子里有一棵大树。",
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].questionType).toBe("chineseClassicalReading");
    expect(parsed[0].answer).toBe("D");
    expect(parsed[0].referenceTranslation).toContain("古时候楚国有个人");
    expect(parsed[0].content).not.toContain("参考译文");
  });

  it("参考译文出现在非文言文题里时不改变其题型", () => {
    const parsed = questions([
      "一、现代文阅读",
      "（一）阅读Ⅰ（本题共 1 小题，3 分）",
      "阅读下面的文字，完成下面小题。",
      "1. 下列说法不正确的一项是（ ） A. 甲 B. 乙 C. 丙 D. 丁",
      "【参考译文】这里的“参考译文”只是普通文本。",
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].questionType).toBe("chineseModernReading");
  });

  it("识别名篇名句默写、语言文字运用与作文题", () => {
    const parsed = questions([
      "一、名篇名句默写",
      "（一）补写出下列句子中的空缺部分。",
      "1. 《论语》中“________________，________________。”",
      "二、语言文字运用",
      "（一）阅读下面的文字，完成下面小题。",
      "1. 下列各句中没有语病的一项是（ ） A. 甲 B. 乙 C. 丙 D. 丁",
      "三、写作",
      "（一）阅读下面的材料，根据要求写作。",
      "1. 阅读下面的材料，根据要求写作。（60分）",
    ]);
    expect(parsed.map((block) => block.questionType)).toEqual([
      "chineseDictation",
      "chineseLanguageUse",
      "chineseComposition",
    ]);
  });

  it("没有阅读字样、缺少（一）时保持原有拆解", () => {
    const parsed = questions([
      "一、选择题",
      "1. 下列词语中没有错别字的一项是（ ） A. 甲 B. 乙 C. 丙 D. 丁",
      "2. 下列成语使用恰当的一项是（ ） A. 甲 B. 乙 C. 丙 D. 丁",
    ]);
    expect(parsed).toHaveLength(2);
    expect(parsed.every((block) => !block.questionType?.startsWith("chinese"))).toBe(true);
  });

  it("其他学科不受语文规则影响", () => {
    const parsed = questions([
      "本试卷共 22 小题，满分 150 分。",
      "注意事项：",
      "1. 答卷前，考生务必用黑色字迹钢笔填写姓名。",
      "一、阅读（72分）",
      "（一）阅读Ⅰ（本题共 1 小题，3 分）",
      "阅读下面的文字，完成下面小题。",
      "1. 下列说法不正确的一项是（ ） A. 甲 B. 乙 C. 丙 D. 丁",
    ], "物理");
    expect(parsed.every((block) => !block.questionType?.startsWith("chinese"))).toBe(true);
    expect(parse([
      "本试卷共 22 小题，满分 150 分。",
      "注意事项：",
      "1. 答卷前，考生务必用黑色字迹钢笔填写姓名。",
    ], "物理").some((block) => block.type === "question")).toBe(true);
  });
});
