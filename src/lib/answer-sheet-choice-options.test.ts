import { describe, expect, it } from "vitest";
import { layoutChoiceOptions, layoutLegacyChoiceOptions } from "./answer-sheet-choice-options";

describe("layoutChoiceOptions", () => {
  it("prefers four choices per row when their total widths fit", () => {
    expect(layoutChoiceOptions([20, 25, 20, 20], 140)).toEqual([[0, 1, 2, 3]]);
    expect(layoutChoiceOptions([20, 25, 20, 20, 20], 140)).toEqual([[0, 1, 2, 3], [4]]);
  });

  it("uses two per row when a group of four cannot fit", () => {
    expect(layoutChoiceOptions([70, 70, 30, 30], 155)).toEqual([[0, 1], [2, 3]]);
  });

  it("splits only the overflowing AB pair and retains a fitting CD pair", () => {
    expect(layoutChoiceOptions([135, 40, 30, 40], 150)).toEqual([[0], [1], [2, 3]]);
    expect(layoutChoiceOptions([30, 40, 135, 40], 150)).toEqual([[0, 1], [2], [3]]);
    expect(layoutChoiceOptions([90, 90, 90, 90], 150)).toEqual([[0], [1], [2], [3]]);
  });

  it("uses equal grid columns and does not hide an unbalanced option's wrap", () => {
    expect(layoutChoiceOptions([20, 55, 20, 20], 140)).toEqual([[0, 1], [2, 3]]);
  });

  it("allows explicit new-line and same-line overrides without overflow", () => {
    expect(layoutChoiceOptions([55, 55, 55, 55], 180, { 1: "new-line", 2: "same-line" }))
      .toEqual([[0], [1, 2], [3]]);
    expect(layoutChoiceOptions([25, 25, 25, 25], 150, { 1: "new-line", 2: "same-line", 3: "same-line" }))
      .toEqual([[0], [1, 2, 3]]);
    expect(layoutChoiceOptions([25, 25, 25, 25], 150, { 1: "new-line", 2: "new-line", 3: "new-line" }))
      .toEqual([[0], [1], [2], [3]]);
    expect(layoutChoiceOptions([25, 25, 25, 100], 150, { 2: "same-line" }))
      .toEqual([[0, 1, 2], [3]]);
    expect(layoutChoiceOptions([110, 110], 150, { 1: "same-line" }))
      .toEqual([[0], [1]]);
  });

  it("keeps the pre-#1875 algorithm available for frozen templates", () => {
    expect(layoutLegacyChoiceOptions([135, 40, 30, 40], 150)).toEqual([[0], [1, 2], [3]]);
    expect(layoutLegacyChoiceOptions([20, 55, 20, 20], 140)).toEqual([[0, 1, 2, 3]]);
  });
});
