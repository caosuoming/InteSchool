import { describe, expect, it } from "vitest";
import { captureAnswerSheetLayout, matchingAnswerSheetLayout, validAnswerSheetLayout } from "./answer-sheet-layout";

function preview(): HTMLElement {
  const page = document.createElement("article");
  for (const keys of [["heading", "question-1"], ["question-2", "footer"]]) {
    const column = document.createElement("section");
    column.className = "answer-sheet-preview-column";
    for (const key of keys) {
      const flow = document.createElement("div");
      flow.dataset.answerSheetFlowItem = "question";
      flow.dataset.flowKey = key;
      column.append(flow);
    }
    page.append(column);
  }
  // 最后一个空栏不对应题目，不应额外产生历史页。
  page.append(document.createElement("section"));
  return page;
}

describe("答题卡实际分栏快照", () => {
  it("保存打印时跨栏题号，并忽略空栏", () => {
    const layout = captureAnswerSheetLayout([preview()]);
    expect(layout).toEqual({ version: 1, flowKeys: ["heading", "question-1", "question-2", "footer"], columnKeys: [["heading", "question-1"], ["question-2", "footer"]], sheetColumnCounts: [2] });
    expect(validAnswerSheetLayout(layout)).toBe(true);
    expect(matchingAnswerSheetLayout(layout, layout!.flowKeys)).toEqual(layout);
    expect(matchingAnswerSheetLayout(layout, ["missing"])).toBeNull();
  });

  it("拒绝重复、缺项或错序的分栏，不将客户端数据直接当作历史版面", () => {
    expect(captureAnswerSheetLayout([])).toBeNull();
    for (const layout of [
      { version: 1, flowKeys: ["a"], columnKeys: [["b"]] },
      { version: 1, flowKeys: ["a", "a"], columnKeys: [["a"], ["a"]] },
      { version: 1, flowKeys: ["a", "b"], columnKeys: [["b"], ["a"]] },
      { version: 2, flowKeys: ["a"], columnKeys: [["a"]] },
    ]) expect(validAnswerSheetLayout(layout as Parameters<typeof validAnswerSheetLayout>[0])).toBe(false);
  });
});
