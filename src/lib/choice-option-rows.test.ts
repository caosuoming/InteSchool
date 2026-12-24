import { describe, expect, it } from "vitest";
import {
  CHOICE_OPTION_GAP,
  choiceOptionLetter,
  choiceOptionRows,
  estimateChoiceOptionRows,
  estimateChoiceOptionWidth,
  stripChoiceOptionLabel,
} from "./choice-option-rows";

describe("choiceOptionLetter", () => {
  it("labels options from A", () => {
    expect([0, 1, 2, 3].map(choiceOptionLetter)).toEqual(["A", "B", "C", "D"]);
  });
});

describe("stripChoiceOptionLabel", () => {
  it("removes a duplicated leading letter that matches the option order", () => {
    expect(stripChoiceOptionLabel("A. 1", 0)).toBe("1");
    expect(stripChoiceOptionLabel("B、2", 1)).toBe("2");
    expect(stripChoiceOptionLabel("<span>C．</span>3", 2)).toBe("<span></span>3");
  });

  it("keeps text that does not start with the expected letter", () => {
    expect(stripChoiceOptionLabel("B. 1", 0)).toBe("B. 1");
    expect(stripChoiceOptionLabel("A. 三角形", 0)).toBe("三角形");
    expect(stripChoiceOptionLabel("答案", 0)).toBe("答案");
  });
});

describe("estimateChoiceOptionWidth", () => {
  it("grows with visible text and treats images as wide options", () => {
    expect(estimateChoiceOptionWidth("1")).toBeLessThan(estimateChoiceOptionWidth("1 000 000"));
    expect(estimateChoiceOptionWidth("<img src=\"a.png\" />")).toBeGreaterThan(200);
  });
});

describe("choiceOptionRows", () => {
  it("keeps every option on a single row when they fit", () => {
    expect(choiceOptionRows([100, 100, 100, 100], 1000)).toEqual([[0, 1, 2, 3]]);
  });

  it("wraps only the options that do not fit", () => {
    const rows = choiceOptionRows([300, 300, 300, 300], 700, 20);
    expect(rows).toEqual([[0, 1], [2, 3]]);
  });

  it("gives an overlong option its own row", () => {
    expect(choiceOptionRows([2000, 100], 500, 20)).toEqual([[0], [1]]);
  });

  it("falls back to one row when nothing can be measured", () => {
    expect(choiceOptionRows([0, 0], 800)).toEqual([[0, 1]]);
    expect(choiceOptionRows([100, 100], 0)).toEqual([[0, 1]]);
  });

  it("uses the shared gap by default", () => {
    expect(choiceOptionRows([100, 100], 100 + CHOICE_OPTION_GAP + 100)).toEqual([[0, 1]]);
    expect(choiceOptionRows([100, 100], 100 + CHOICE_OPTION_GAP + 99)).toEqual([[0], [1]]);
  });
});

describe("estimateChoiceOptionRows", () => {
  it("puts short choices on one row and wraps long ones", () => {
    expect(estimateChoiceOptionRows(["1", "2", "3", "4"], 1200)).toEqual([[0, 1, 2, 3]]);
    const long = ["这是一个非常长的选项内容需要换行显示", "另一个同样很长的选项内容也需要换行"];
    expect(estimateChoiceOptionRows(long, 200).flat().length).toBe(2);
    expect(estimateChoiceOptionRows(long, 200).length).toBeGreaterThan(1);
  });
});
