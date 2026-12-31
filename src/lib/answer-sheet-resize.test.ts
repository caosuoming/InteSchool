import { describe, expect, it, vi } from "vitest";
import { answerSheetResizeBounds, clampAnswerSheetContentPoint, clampAnswerSheetHeight } from "./answer-sheet-resize";

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return { left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

function bounds(element: Element, value: DOMRect) {
  return vi.spyOn(element, "getBoundingClientRect").mockReturnValue(value);
}

function paperWithQuestions(): { paper: HTMLElement; column: HTMLElement; first: HTMLElement; second: HTMLElement; box: HTMLElement } {
  const paper = document.createElement("article");
  paper.className = "answer-sheet-paper";
  const column = document.createElement("section");
  column.className = "answer-sheet-preview-column";
  const first = document.createElement("div");
  first.dataset.answerSheetFlowItem = "question";
  const box = document.createElement("div");
  const second = document.createElement("div");
  second.dataset.answerSheetFlowItem = "question";
  first.append(box);
  column.append(first, second);
  paper.append(column);
  document.body.append(paper);
  bounds(paper, rect(0, 0, 800, 1000));
  bounds(column, rect(30, 20, 700, 960));
  bounds(box, rect(40, 300, 500, 100));
  bounds(first, rect(30, 20, 700, 420));
  bounds(second, rect(30, 440, 700, 100));
  return { paper, column, first, second, box };
}

describe("答题卡作答框物理边界", () => {
  it("向下扩展至下一题之前，不覆盖页码、定位点或页边距", () => {
    const { paper, column, box, second } = paperWithQuestions();
    expect(answerSheetResizeBounds(box, 80)).toEqual({ minHeight: 80, maxHeight: 140 });
    expect(clampAnswerSheetHeight(500, answerSheetResizeBounds(box, 80))).toBe(140);
    bounds(second, rect(30, 1100, 700, 100));
    expect(answerSheetResizeBounds(box, 80).maxHeight).toBe(680);
    expect(clampAnswerSheetHeight(-10, { minHeight: 80, maxHeight: 140 })).toBe(80);
    box.className = "standalone-without-paper";
    document.body.append(box);
    expect(answerSheetResizeBounds(box, 80).maxHeight).toBe(Number.POSITIVE_INFINITY);
    expect(column.querySelector("[data-testid='answer-box']")).toBeNull();
  });

  it("保留作答框底部边距；缺少有效几何时安全回退到原始尺寸", () => {
    const { box } = paperWithQuestions();
    box.style.marginBottom = "8px";
    expect(answerSheetResizeBounds(box, 80).maxHeight).toBe(132);
    bounds(box, rect(40, 300, 500, 0));
    expect(answerSheetResizeBounds(box, 80)).toEqual({ minHeight: 80, maxHeight: Number.POSITIVE_INFINITY });
    expect(clampAnswerSheetHeight(Number.NaN, { minHeight: 80, maxHeight: 140 })).toBe(80);
  });

  it("末题为组标题和页底保护区预留空间，不因扩大后重新换页", () => {
    const { box, column, second, first } = paperWithQuestions();
    second.remove();
    const heading = document.createElement("div");
    heading.dataset.answerSheetFlowItem = "group-heading";
    column.insertBefore(heading, first);
    bounds(heading, rect(30, 20, 700, 30));
    const pageNumber = document.createElement("div");
    pageNumber.dataset.testid = "answer-sheet-column-page-number";
    column.append(pageNumber);
    bounds(pageNumber, rect(30, 960, 700, 20));
    // 20px 页码 + 30px 组标题 + 40px 题后空白，不能被作答框占用。
    expect(answerSheetResizeBounds(box, 80).maxHeight).toBe(660);
  });

  it("将题干和作答框图片分别限制在自己的内容框内", () => {
    const box = document.createElement("div");
    document.body.append(box);
    box.dataset.answerSheetContentFrame = "";
    box.style.padding = "10px";
    bounds(box, rect(40, 300, 500, 100));
    const image = document.createElement("span");
    box.append(image);
    bounds(image, rect(80, 320, 100, 50));
    image.dataset.dragX = "20";
    image.dataset.dragY = "30";
    expect(clampAnswerSheetContentPoint(image, -30, 10)).toEqual({ x: -10, y: 20 });
    expect(clampAnswerSheetContentPoint(image, 1000, 1000)).toEqual({ x: 370, y: 50 });
    expect(clampAnswerSheetContentPoint(image, -1000, -1000)).toEqual({ x: -10, y: 20 });
    bounds(image, rect(80, 320, 0, 0));
    expect(clampAnswerSheetContentPoint(image, 20, 30)).toEqual({ x: 20, y: 30 });
    image.removeAttribute("data-answer-sheet-content-frame");
    box.removeAttribute("data-answer-sheet-content-frame");
    expect(clampAnswerSheetContentPoint(image, 20, 30)).toEqual({ x: 20, y: 30 });
  });
});
