/** 新版答题卡的物理版面。未标记模板版本的冻结快照一律沿用 #1853 的 v2。 */
export const ANSWER_SHEET_TEMPLATE_VERSION = 5 as const;
export const ANSWER_SHEET_CHOICE_TEMPLATE_VERSION = 5 as const;
export const ANSWER_SHEET_ALIGNED_TEMPLATE_VERSION = 4 as const;
export const ANSWER_SHEET_PRINT_TEMPLATE_VERSION = 3 as const;
export const ANSWER_SHEET_LEGACY_TEMPLATE_VERSION = 2 as const;
export type AnswerSheetTemplateVersion = 2 | 3 | 4 | 5;
export const ANSWER_SHEET_CONTENT_MARGIN_MM = 15;
export const ANSWER_SHEET_FIDUCIAL_SIZE_MM = 10;
export const ANSWER_SHEET_FIDUCIAL_INSET_MM = 10;
export const ANSWER_SHEET_COLUMN_GAP_MM = 6;
export const ANSWER_SHEET_CALIBRATION_INSET_MM = 6;
export const ANSWER_SHEET_CALIBRATION_DOT_SIZE_MM = 3;
export const ANSWER_SHEET_CALIBRATION_VERTICAL_OFFSET_MM = 3;

export interface AnswerSheetPageGeometry {
  /** 实际打印内容边界；新版与二维码共用同一右缘。 */
  contentMarginMm: number;
  /** 四角 10 mm 黑块占至纸边 20 mm，正文上下完整避让。 */
  verticalContentInsetMm: number;
  contentWidthMm: number;
  contentHeightMm: number;
  contentRightMm: number;
  columnGapMm: number;
  columnWidthMm: number;
}

/** #1853 曾把计算内边距留作 8 mm，冻结版必须保留该计算以避免重排。 */
const LEGACY_CALCULATION_MARGIN_MM = 8;

export function answerSheetPageGeometry(
  paper: { width: number; height: number },
  columns: number,
  templateVersion: AnswerSheetTemplateVersion = ANSWER_SHEET_TEMPLATE_VERSION,
): AnswerSheetPageGeometry {
  const current = templateVersion >= ANSWER_SHEET_PRINT_TEMPLATE_VERSION;
  const contentMarginMm = current ? ANSWER_SHEET_CONTENT_MARGIN_MM : LEGACY_CALCULATION_MARGIN_MM;
  const verticalContentInsetMm = current
    ? ANSWER_SHEET_FIDUCIAL_INSET_MM + ANSWER_SHEET_FIDUCIAL_SIZE_MM
    : LEGACY_CALCULATION_MARGIN_MM;
  const contentWidthMm = paper.width - contentMarginMm * 2;
  return {
    contentMarginMm,
    verticalContentInsetMm,
    contentWidthMm,
    contentHeightMm: paper.height - verticalContentInsetMm * 2,
    contentRightMm: paper.width - contentMarginMm,
    columnGapMm: ANSWER_SHEET_COLUMN_GAP_MM,
    columnWidthMm: (contentWidthMm - ANSWER_SHEET_COLUMN_GAP_MM * (columns - 1)) / columns,
  };
}
