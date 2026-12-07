import { describe, expect, it } from "vitest";
import { analyzeYantiGrid } from "./scanner-choice-omr";

function grid(digits: string, duplicate = false, vertical = false) {
  const width = (vertical ? digits.length : 10) * 24;
  const height = (vertical ? 10 : digits.length) * 24;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let i = 0; i < digits.length; i++) {
    const marks = duplicate && i === 0 ? [Number(digits[i]), 9] : [Number(digits[i])];
    for (const digit of marks) {
      const x0 = (vertical ? i : digit) * 24;
      const y0 = (vertical ? digit : i) * 24;
      for (let y = y0 + 5; y < y0 + 19; y++) for (let x = x0 + 5; x < x0 + 19; x++) {
        const offset = (y * width + x) * 4;
        data[offset] = data[offset + 1] = data[offset + 2] = 0;
      }
    }
  }
  return { width, height, data };
}
describe("研题号 grid OMR", () => {
  const rect = { x: 0, y: 0, width: 1, height: 1 };
  it("recognizes both row and column grids including leading zeroes", () => {
    expect(analyzeYantiGrid(grid("260001"), rect, 6, "horizontal")).toBe("260001");
    expect(analyzeYantiGrid(grid("01260001", false, true), rect, 8, "vertical")).toBe("01260001");
  });
  it("rejects ambiguous marks", () => {
    expect(analyzeYantiGrid(grid("260001", true), rect, 6, "horizontal")).toBeNull();
  });
});
