import { describe, expect, it, vi } from "vitest";
import { captureAnswerSheetRecognition, hasMeasuredAnswerSheetRegions } from "./answer-sheet-recognition";
import { DEFAULT_ANSWER_SHEET_SETTINGS } from "./answer-sheet";

function box(left: number, top: number, width: number, height: number): DOMRect {
  return { left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

describe("平台答题卡识别坐标", () => {
  it("固化学号/研题号、逐题选项以及填空和解答题位置", () => {
    const page = document.createElement("article");
    page.dataset.paperPage = "1";
    page.innerHTML = `<div data-answer-sheet-student-grid></div><div data-answer-sheet-name-region></div>
      <div data-answer-sheet-choice-option="A" data-option-index="0" data-option-count="4" data-question-id="choice-inline"></div>
      <div data-answer-sheet-choice-option="B" data-option-index="1" data-option-count="4" data-question-id="choice-inline"></div>
      <div data-answer-sheet-region="choice" data-question-id="choice-1" data-option-count="4" data-direction="vertical"></div>
      <div data-answer-sheet-region="fill" data-question-id="fill-1"></div>
      <div data-answer-sheet-region="essay" data-question-id="essay-1"></div>`;
    vi.spyOn(page, "getBoundingClientRect").mockReturnValue(box(0, 0, 800, 1000));
    const elements = page.querySelectorAll("[data-answer-sheet-student-grid], [data-answer-sheet-name-region], [data-answer-sheet-choice-option], [data-answer-sheet-region]");
    elements.forEach((element, index) => vi.spyOn(element, "getBoundingClientRect").mockReturnValue(box(400, 100 + index * 100, 200, 60)));
    const structure = captureAnswerSheetRecognition([page], {
      ...DEFAULT_ANSWER_SHEET_SETTINGS, studentNumberMode: "yantiSchool", yantiSchoolCode: "02", studentNumberDigits: 6,
    }, "paper-1", "paper", "revision-1");
    expect(structure?.identity).toMatchObject({ mode: "yantiSchool", digits: 6, prefix: "YT02" });
    expect(structure?.identity.region).toMatchObject({ x: 0.5, y: 0.1, width: 0.25, height: 0.06, page: 0 });
    expect(structure?.nameRegion).toMatchObject({ type: "name", x: 0.5, y: 0.2, width: 0.25, height: 0.06, page: 0 });
    expect(structure?.regions.map((region) => [region.type, region.questionId, region.option])).toEqual([
      ["choice", "choice-inline", "A"], ["choice", "choice-inline", "B"],
      ["choice", "choice-1", undefined], ["fill", "fill-1", undefined], ["essay", "essay-1", undefined],
    ]);
    expect(structure?.regions.find((region) => !region.option)).toMatchObject({ optionCount: 4, direction: "vertical", x: 0.5 });
    expect(hasMeasuredAnswerSheetRegions(structure)).toBe(true);
  });

  it("按预览实际位置记录缩栏后的右边界，不推算也不写入成绩", () => {
    const page = document.createElement("article");
    page.dataset.paperPage = "1";
    page.innerHTML = `<div data-answer-sheet-student-grid></div>
      <div data-answer-sheet-region="essay" data-question-id="essay-1"></div>`;
    vi.spyOn(page, "getBoundingClientRect").mockReturnValue(box(0, 0, 420, 297));
    const identity = page.querySelector("[data-answer-sheet-student-grid]")!;
    const essay = page.querySelector("[data-answer-sheet-region]")!;
    vi.spyOn(identity, "getBoundingClientRect").mockReturnValue(box(366, 30, 24, 30));
    // A4 单栏有效正文为 15..195mm；换算到本测试页右缘为 390px。
    vi.spyOn(essay, "getBoundingClientRect").mockReturnValue(box(30, 200, 360, 60));
    const result = captureAnswerSheetRecognition([page], DEFAULT_ANSWER_SHEET_SETTINGS, "paper-1", "paper");
    expect(result?.identity.region).toMatchObject({ x: 366 / 420, width: 24 / 420 });
    expect(result?.regions[0]).toMatchObject({ x: 30 / 420, width: 360 / 420 });
    expect(result!.regions[0].x + result!.regions[0].width).toBeCloseTo(390 / 420, 12);
    expect(result).not.toHaveProperty("score");
    expect(result).not.toHaveProperty("answers");
  });

  it("编辑页无打印坐标时拒绝猜测", () => {
    expect(captureAnswerSheetRecognition([], DEFAULT_ANSWER_SHEET_SETTINGS, "paper-1", "paper")).toBeNull();
    expect(hasMeasuredAnswerSheetRegions(null)).toBe(false);
  });
});
