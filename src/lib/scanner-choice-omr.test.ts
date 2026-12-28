import { describe, expect, it } from "vitest";
import { analyzeChoiceCells, analyzeChoiceStrip } from "./scanner-choice-omr";

function strip(marked: number[], count = 4, vertical = false) {
  const width = vertical ? 28 : count * 28;
  const height = vertical ? count * 28 : 28;
  const data = new Uint8ClampedArray(width * height * 4);
  data.fill(255);
  for (let option = 0; option < count; option++) {
    const ox = vertical ? 0 : option * 28;
    const oy = vertical ? option * 28 : 0;
    // Printed characters are small (similar density for all options).
    for (let y = 11; y < 15; y++) for (let x = 12; x < 14; x++) {
      const pos = ((oy + y) * width + ox + x) * 4;
      data[pos] = data[pos + 1] = data[pos + 2] = 20;
    }
    if (marked.includes(option)) {
      for (let y = 8; y < 20; y++) for (let x = 8; x < 20; x++) {
        const pos = ((oy + y) * width + ox + x) * 4;
        data[pos] = data[pos + 1] = data[pos + 2] = 25;
      }
    }
  }
  return { width, height, data };
}

const full = { x: 0, y: 0, width: 1, height: 1 };
describe("scanner candidate OMR", () => {
  it("detects single darkened choice from a teacher-aligned row", () => {
    expect(analyzeChoiceStrip(strip([1]), full, 4, "horizontal").candidate).toBe("B");
  });
  it("detects multiple choices from a vertical column", () => {
    expect(analyzeChoiceStrip(strip([0, 2], 4, true), full, 4, "vertical").candidate).toBe("AC");
  });
  it("leaves blank or uniformly printed choices unresolved", () => {
    const result = analyzeChoiceStrip(strip([]), full, 4, "horizontal");
    expect(result.candidate).toBeNull();
  });
  it("读取题干内非等间距选项，识别单选 B 与多选 CD", () => {
    const cells = (marked: string[]) => {
      const image = strip([]);
      const positions = [{ x: 10, y: 3 }, { x: 70, y: 3 }, { x: 8, y: 16 }, { x: 68, y: 16 }];
      return analyzeChoiceCells(image, positions.map((position, index) => ({
        option: String.fromCharCode(65 + index),
        rect: { x: position.x / image.width, y: position.y / image.height, width: 24 / image.width, height: 12 / image.height },
        ...(marked.includes(String.fromCharCode(65 + index)) ? { mark: true } : {}),
      })).map((cell) => {
        if ("mark" in cell) {
          const x = Math.round(cell.rect.x * image.width);
          const y = Math.round(cell.rect.y * image.height);
          for (let dy = 2; dy < 10; dy++) for (let dx = 6; dx < 18; dx++) {
            const offset = ((y + dy) * image.width + x + dx) * 4;
            image.data[offset] = image.data[offset + 1] = image.data[offset + 2] = 0;
          }
        }
        return { rect: cell.rect, option: cell.option };
      }));
    };
    expect(cells(["B"]).candidate).toBe("B");
    expect(cells(["C", "D"]).candidate).toBe("CD");
    expect(cells([]).candidate).toBeNull();
  });
  it("选项定位黑块位于裁剪窗外，不会被误报为学生填涂", () => {
    const before = strip([1]);
    const withFiducials = strip([1]);
    // 每个选项的定位块在其左上外侧；不进入选项窗及 23%–77% 的墨迹样本。
    for (let option = 0; option < 4; option++) {
      for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
        const offset = (y * withFiducials.width + option * 28 + x) * 4;
        withFiducials.data[offset] = withFiducials.data[offset + 1] = withFiducials.data[offset + 2] = 0;
      }
    }
    expect(analyzeChoiceStrip(withFiducials, full, 4, "horizontal")).toEqual(analyzeChoiceStrip(before, full, 4, "horizontal"));
    expect(analyzeChoiceStrip(withFiducials, full, 4, "horizontal").candidate).toBe("B");
  });

  it("rejects invalid and tiny crop regions", () => {
    expect(analyzeChoiceStrip(strip([1]), { x: -0.1, y: 0, width: 1, height: 1 }, 4, "horizontal").candidate).toBeNull();
    expect(analyzeChoiceStrip(strip([1]), { x: 0, y: 0, width: 0.05, height: 0.05 }, 4, "horizontal").candidate).toBeNull();
    expect(analyzeChoiceStrip(strip([1]), full, 9, "horizontal").candidate).toBeNull();
  });
});
