/** 新版答题卡的物理版面。未标记模板的冻结快照一律沿用历史 v1。 */
export const ANSWER_SHEET_TEMPLATE_VERSION = 2 as const;
export const ANSWER_SHEET_CONTENT_MARGIN_MM = 15;
export const ANSWER_SHEET_FIDUCIAL_SIZE_MM = 10;
export const ANSWER_SHEET_FIDUCIAL_INSET_MM = 10;

export interface AnswerSheetCalibrationDotsProps {
  /** 独立空白卡每页都有正反信息；试卷/讲义预览按纸张顺序确定面。 */
  side?: "front" | "back";
}

/** 两枚不同灰度、不同边距的点可唯一确定 90° 旋转及翻面状态。 */
export function AnswerSheetCalibrationDots({ side = "front" }: AnswerSheetCalibrationDotsProps) {
  const front = side === "front";
  return (
    <span className="answer-sheet-calibration" data-calibration-side={side} aria-hidden="true">
      <span
        className="answer-sheet-calibration-dot answer-sheet-calibration-dot-light"
        data-answer-sheet-calibration="light"
        style={{ left: "2mm", top: front ? "3mm" : "9mm", background: "#808080" }}
      />
      <span
        className="answer-sheet-calibration-dot answer-sheet-calibration-dot-dark"
        data-answer-sheet-calibration="dark"
        style={{ right: "2mm", top: front ? "9mm" : "3mm", background: "#404040" }}
      />
    </span>
  );
}
