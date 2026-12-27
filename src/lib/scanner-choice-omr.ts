/**
 * Image-assisted OMR for a teacher-selected strip of printed [A]...[H] choices.
 * This is only a candidate; misalignment, ink bleed or a skewed scan are common.
 * The result must never be used to publish grades without teacher review.
 */
export interface NormalizedScanRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ChoiceStripDirection = "horizontal" | "vertical";

export interface ChoiceStripAnalysis {
  candidate: string | null;
  inkRatios: number[];
  reason: string;
}

export function analyzeBubbleStrip(
  image: { data: Uint8Array | Uint8ClampedArray; width: number; height: number },
  rect: NormalizedScanRect,
  count: number,
  direction: ChoiceStripDirection,
): ChoiceStripAnalysis {
  const invalid = (reason: string): ChoiceStripAnalysis => ({ candidate: null, inkRatios: [], reason });
  if (count < 2 || count > 10 || !Number.isInteger(count) || !["horizontal", "vertical"].includes(direction)) {
    return invalid("选项数或排列方向不合法");
  }
  if (image.width < 1 || image.height < 1 || image.data.length !== image.width * image.height * 4
    || ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) || rect.x < 0 || rect.y < 0
    || rect.width <= 0 || rect.height <= 0 || rect.x + rect.width > 1.00001 || rect.y + rect.height > 1.00001) {
    return invalid("裁剪范围或扫描图像无效");
  }
  const box = {
    x: Math.floor(rect.x * image.width),
    y: Math.floor(rect.y * image.height),
    width: Math.floor(rect.width * image.width),
    height: Math.floor(rect.height * image.height),
  };
  const cellW = direction === "horizontal" ? box.width / count : box.width;
  const cellH = direction === "vertical" ? box.height / count : box.height;
  if (cellW < 9 || cellH < 9) return invalid("涂卡区域过小，无法可靠分析");

  const ratios: number[] = [];
  for (let i = 0; i < count; i++) {
    // Ignore the printed square brackets and most of the surrounding border.
    const cellX = box.x + (direction === "horizontal" ? i * cellW : 0);
    const cellY = box.y + (direction === "vertical" ? i * cellH : 0);
    const ratio = measureChoiceInkRatio(image, {
      x: cellX / image.width, y: cellY / image.height, width: cellW / image.width, height: cellH / image.height,
    });
    if (ratio === null) return invalid("无法读取涂卡像素");
    ratios.push(ratio);
  }

  const baseline = Math.min(...ratios);
  const cutoff = Math.max(0.24, baseline + 0.16);
  const selected = ratios.flatMap((ratio, index) => ratio >= cutoff ? [String.fromCharCode(65 + index)] : []);
  if (!selected.length) return { candidate: null, inkRatios: ratios, reason: "未检测到明显深于其他选项的涂写" };
  if (selected.length === count) return { candidate: null, inkRatios: ratios, reason: "所有选项均较深，无法区分" };
  return {
    candidate: selected.join(""),
    inkRatios: ratios,
    reason: "仅为像素密度候选，需对照原图确认；不可自动评分",
  };
}

/** 单个打印选项标记的墨迹比例；不把后面的选项文字计入填涂框。 */
export function measureChoiceInkRatio(
  image: { data: Uint8Array | Uint8ClampedArray; width: number; height: number },
  rect: NormalizedScanRect,
): number | null {
  if (image.width < 1 || image.height < 1 || image.data.length !== image.width * image.height * 4
    || ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) || rect.x < 0 || rect.y < 0
    || rect.width <= 0 || rect.height <= 0 || rect.x + rect.width > 1.00001 || rect.y + rect.height > 1.00001) return null;
  const box = { x: rect.x * image.width, y: rect.y * image.height, width: rect.width * image.width, height: rect.height * image.height };
  const x0 = Math.max(0, Math.ceil(box.x + box.width * 0.23));
  const x1 = Math.min(image.width, Math.floor(box.x + box.width * 0.77));
  const y0 = Math.max(0, Math.ceil(box.y + box.height * 0.20));
  const y1 = Math.min(image.height, Math.floor(box.y + box.height * 0.80));
  if (x1 - x0 < 2 || y1 - y0 < 2) return null;
  let ink = 0;
  let total = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const offset = (y * image.width + x) * 4;
    const r = image.data[offset];
    const g = image.data[offset + 1];
    const b = image.data[offset + 2];
    if (image.data[offset + 3] < 240) continue;
    if ((r + g + b) / 3 < 130 || (Math.min(r, g, b) < 100 && Math.max(r, g, b) - Math.min(r, g, b) > 75)) ink++;
    total++;
  }
  return total ? ink / total : null;
}

/** 题干内选项不要求等间距，但必须利用同一题的全部快照坐标相互比较。 */
export function analyzeChoiceCells(
  image: { data: Uint8Array | Uint8ClampedArray; width: number; height: number },
  cells: readonly { rect: NormalizedScanRect; option: string }[],
): ChoiceStripAnalysis {
  if (cells.length < 2 || cells.length > 8 || cells.some((cell) => !/^[A-H]$/.test(cell.option))
    || new Set(cells.map((cell) => cell.option)).size !== cells.length) {
    return { candidate: null, inkRatios: [], reason: "快照选项位置不完整，请人工核对" };
  }
  const ordered = [...cells].sort((a, b) => a.option.localeCompare(b.option));
  const ratios = ordered.map((cell) => measureChoiceInkRatio(image, cell.rect));
  if (ratios.some((ratio) => ratio === null)) return { candidate: null, inkRatios: [], reason: "选项裁剪范围或扫描图像无效" };
  const validRatios = ratios as number[];
  const cutoff = Math.max(0.24, Math.min(...validRatios) + 0.16);
  const selected = ordered.flatMap((cell, index) => validRatios[index] >= cutoff ? [cell.option] : []);
  if (!selected.length) return { candidate: null, inkRatios: validRatios, reason: "未检测到明显填涂，请人工核对" };
  if (selected.length === ordered.length) return { candidate: null, inkRatios: validRatios, reason: "所有选项均较深，无法区分" };
  return { candidate: selected.join(""), inkRatios: validRatios, reason: "仅为像素密度候选，需对照原图确认；不可自动评分" };
}

export function analyzeChoiceStrip(
  image: { data: Uint8Array | Uint8ClampedArray; width: number; height: number },
  rect: NormalizedScanRect,
  count: number,
  direction: ChoiceStripDirection,
): ChoiceStripAnalysis {
  if (count > 8) return { candidate: null, inkRatios: [], reason: "选项数不合法" };
  return analyzeBubbleStrip(image, rect, count, direction);
}

/** Select the entire grid of ten bubbles per digit, excluding headers. */
export function analyzeYantiGrid(
  image: { data: Uint8Array | Uint8ClampedArray; width: number; height: number },
  rect: NormalizedScanRect,
  digits: number,
  direction: ChoiceStripDirection,
): string | null {
  if (!Number.isInteger(digits) || (digits !== 6 && (digits < 8 || digits > 12))) return null;
  if (!["horizontal", "vertical"].includes(direction)) return null;
  let number = "";
  for (let i = 0; i < digits; i++) {
    const strip = direction === "horizontal"
      ? { ...rect, y: rect.y + i * rect.height / digits, height: rect.height / digits }
      : { ...rect, x: rect.x + i * rect.width / digits, width: rect.width / digits };
    const { candidate } = analyzeBubbleStrip(image, strip, 10, direction);
    if (!candidate || candidate.length !== 1) return null;
    number += String(candidate.charCodeAt(0) - 65);
  }
  return number;
}
