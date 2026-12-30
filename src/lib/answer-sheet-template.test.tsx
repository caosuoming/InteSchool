import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AnswerSheetCalibrationDots } from "./answer-sheet-template";
import {
  ANSWER_SHEET_CALIBRATION_DOT_SIZE_MM,
  ANSWER_SHEET_CALIBRATION_INSET_MM,
  ANSWER_SHEET_CONTENT_MARGIN_MM,
  ANSWER_SHEET_FIDUCIAL_INSET_MM,
  ANSWER_SHEET_FIDUCIAL_SIZE_MM,
  ANSWER_SHEET_TEMPLATE_VERSION,
  answerSheetPageGeometry,
} from "./answer-sheet-geometry";
import { ANSWER_SHEET_PAPER_MM } from "./answer-sheet";

describe("答题卡物理打印模板", () => {
  it.each([
    ["A4", 1], ["A4", 2], ["16K", 1], ["16K", 2],
    ["A3", 2], ["A3", 3], ["8K", 2], ["8K", 3],
  ] as const)("使 %s %i 栏右缘与二维码共用正文右缘对齐", (paperSize, columns) => {
    const geometry = answerSheetPageGeometry(ANSWER_SHEET_PAPER_MM[paperSize], columns);
    expect(geometry.contentMarginMm).toBe(15);
    expect(geometry.contentWidthMm).toBe(ANSWER_SHEET_PAPER_MM[paperSize].width - 30);
    expect(geometry.columnGapMm).toBe(6);
    expect(geometry.contentRightMm).toBe(ANSWER_SHEET_PAPER_MM[paperSize].width - 15);
    expect(geometry.columnWidthMm).toBeCloseTo(
      (geometry.contentWidthMm - geometry.columnGapMm * (columns - 1)) / columns,
      10,
    );
    const lastColumnRight = geometry.contentMarginMm
      + columns * geometry.columnWidthMm + (columns - 1) * geometry.columnGapMm;
    expect(lastColumnRight).toBeCloseTo(geometry.contentRightMm, 10);
    expect(lastColumnRight).toBeLessThanOrEqual(ANSWER_SHEET_PAPER_MM[paperSize].width);
    // 两侧 10–20 mm 定位块之间不得有正文；横向无需像旧版一样再缩 7 mm。
    expect(geometry.contentMarginMm).toBeLessThan(ANSWER_SHEET_FIDUCIAL_INSET_MM + ANSWER_SHEET_FIDUCIAL_SIZE_MM);
    expect(geometry.verticalContentInsetMm).toBe(ANSWER_SHEET_FIDUCIAL_INSET_MM + ANSWER_SHEET_FIDUCIAL_SIZE_MM);
    expect(geometry.contentHeightMm).toBe(ANSWER_SHEET_PAPER_MM[paperSize].height - 40);
  });

  it.each(["front", "back"] as const)("将 %s 面灰点放在可打印的纵向中部两侧", (side) => {
    const { container } = render(<AnswerSheetCalibrationDots side={side} />);
    const dots = container.querySelectorAll<HTMLElement>("[data-answer-sheet-calibration]");
    expect(dots).toHaveLength(2);
    expect(ANSWER_SHEET_TEMPLATE_VERSION).toBe(3);
    expect(ANSWER_SHEET_CONTENT_MARGIN_MM).toBe(15);
    expect(ANSWER_SHEET_CALIBRATION_INSET_MM).toBeGreaterThanOrEqual(5);
    for (const dot of dots) {
      expect(dot.style.left === `${ANSWER_SHEET_CALIBRATION_INSET_MM}mm`
        || dot.style.right === `${ANSWER_SHEET_CALIBRATION_INSET_MM}mm`).toBe(true);
      expect(dot.style.top).toContain("50%");
      expect(dot.style.marginTop).toBe(`${-ANSWER_SHEET_CALIBRATION_DOT_SIZE_MM / 2}mm`);
    }
    expect(dots[0].dataset.answerSheetCalibration).not.toBe(dots[1].dataset.answerSheetCalibration);
    expect(dots[0].style.background).not.toBe(dots[1].style.background);
    expect(dots[0].style.top).not.toBe(dots[1].style.top);
  });
});
