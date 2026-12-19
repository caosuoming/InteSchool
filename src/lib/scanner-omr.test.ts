import { describe, expect, it } from "vitest";
import { decodeNumberCell, readNumberGrid } from "./scanner-omr";

// Each digit is one square cell; its four shadable quadrants are [8, 4, 2, 1].
function grid(digits: string, duplicate = false, blank = "0") {
  const cell = 40;
  const width = digits.length * cell;
  const height = cell;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let i = 0; i < digits.length; i++) {
    const marks = duplicate && i === 0 ? [Number(digits[i]), 9] : [Number(digits[i])];
    for (const mark of marks) {
      for (let bit = 0; bit < 4; bit++) {
        if ((mark & (8 >> bit)) === 0) continue;
        const left = i * cell + (bit % 2 ? 0.52 : 0.12) * cell;
        const top = (bit > 1 ? 0.52 : 0.12) * cell;
        for (let y = top; y < top + 0.36 * cell; y++) {
          for (let x = left; x < left + 0.36 * cell; x++) {
            const offset = (Math.floor(y) * width + Math.floor(x)) * 4;
            data[offset] = data[offset + 1] = data[offset + 2] = 0;
          }
        }
      }
    }
    const filled = marks.length;
    if (filled % 2 === 0) {
      const cx = i * cell + cell * 0.5;
      const cy = cell * 0.5;
      for (let y = cy - 6; y < cy + 6; y++) for (let x = cx - 6; x < cx + 6; x++) {
        const offset = (Math.floor(y) * width + Math.floor(x)) * 4;
        data[offset] = data[offset + 1] = data[offset + 2] = 0;
      }
    }
  }
  return { width, height, data };
}

describe("student number grid OMR", () => {
  it("decodes single-cell bit patterns and rejects ambiguous ones", () => {
    expect(decodeNumberCell([0.8, 0.05, 0.05, 0.05])).toBe(8);
    expect(decodeNumberCell([0.05, 0.8, 0.05, 0.05])).toBe(4);
    expect(decodeNumberCell([0.05, 0.05, 0.8, 0.05])).toBe(2);
    expect(decodeNumberCell([0.05, 0.05, 0.05, 0.8])).toBe(1);
    expect(decodeNumberCell([0.8, 0.8, 0.8, 0.05])).toBeNull();
    expect(decodeNumberCell([0.8, 0.8, 0.05, 0.05])).toBeNull();
    expect(decodeNumberCell([0.05, 0.05, 0.05, 0.05])).toBe(0);
    expect(decodeNumberCell([0.8, 0.8, 0.8, 0.8])).toBeNull();
  });

  it("reads the full grid and rejects duplicate marks", () => {
    const area = { x: 0, y: 0, width: 1, height: 1 };
    const result = readNumberGrid(grid("2026"), area, 4);
    expect(result.reason).toBeUndefined();
    expect(result.digits).toBe("2026");
    expect(readNumberGrid(grid("2026", true), area, 4).digits).toBe("");
    expect(readNumberGrid(grid("2026"), area, 0).reason).toBe("学号位数不受支持");
    expect(readNumberGrid(grid("2026"), { ...area, width: 1.2 }, 4).reason).toBe("学号区域超出图像范围");
  });
});
