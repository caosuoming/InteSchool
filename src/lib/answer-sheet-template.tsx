import type { ReactElement } from "react";
import {
  ANSWER_SHEET_CALIBRATION_DOT_SIZE_MM,
  ANSWER_SHEET_CALIBRATION_INSET_MM,
  ANSWER_SHEET_CALIBRATION_VERTICAL_OFFSET_MM,
} from "./answer-sheet-geometry";

/** 仅供已冻结 v2 页面回放 #1853 的纸边灰点；新版不得再使用。 */
export function AnswerSheetLegacyCalibrationDots({ side = "front" }: AnswerSheetCalibrationDotsProps): ReactElement {
  const front = side === "front";
  return <span className="answer-sheet-calibration" data-calibration-side={side} data-legacy-template="2" aria-hidden="true">
    <span className="answer-sheet-calibration-dot answer-sheet-calibration-dot-light" data-answer-sheet-calibration="light"
      style={{ left: "2mm", top: front ? "3mm" : "9mm", background: "#808080" }} />
    <span className="answer-sheet-calibration-dot answer-sheet-calibration-dot-dark" data-answer-sheet-calibration="dark"
      style={{ right: "2mm", top: front ? "9mm" : "3mm", background: "#404040" }} />
  </span>;
}

export interface AnswerSheetCalibrationDotsProps {
  /** 独立空白卡按页面提供面信息；试卷/讲义预览按纸张顺序确定面。 */
  side?: "front" | "back";
}

/** 两枚灰度点在纵向中部两侧，以相反的小幅纵向偏移编码旋转与正反面。 */
export function AnswerSheetCalibrationDots({ side = "front" }: AnswerSheetCalibrationDotsProps): ReactElement {
  const front = side === "front";
  const vertical = (offset: number) => `calc(50% ${offset < 0 ? "-" : "+"} ${Math.abs(offset)}mm)`;
  return <span className="answer-sheet-calibration" data-calibration-side={side} aria-hidden="true">
    <span
      className="answer-sheet-calibration-dot answer-sheet-calibration-dot-light"
      data-answer-sheet-calibration="light"
      style={{
        left: `${ANSWER_SHEET_CALIBRATION_INSET_MM}mm`,
        top: vertical(front ? -ANSWER_SHEET_CALIBRATION_VERTICAL_OFFSET_MM : ANSWER_SHEET_CALIBRATION_VERTICAL_OFFSET_MM),
        marginTop: `${-ANSWER_SHEET_CALIBRATION_DOT_SIZE_MM / 2}mm`,
        background: "#808080",
      }}
    />
    <span
      className="answer-sheet-calibration-dot answer-sheet-calibration-dot-dark"
      data-answer-sheet-calibration="dark"
      style={{
        right: `${ANSWER_SHEET_CALIBRATION_INSET_MM}mm`,
        top: vertical(front ? ANSWER_SHEET_CALIBRATION_VERTICAL_OFFSET_MM : -ANSWER_SHEET_CALIBRATION_VERTICAL_OFFSET_MM),
        marginTop: `${-ANSWER_SHEET_CALIBRATION_DOT_SIZE_MM / 2}mm`,
        background: "#404040",
      }}
    />
  </span>;
}
