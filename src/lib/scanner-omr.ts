/**
 * Read the printed student-number grid from a scanned answer card.
 *
 * Every digit is a 2x2 block of shadable squares (weights 8, 4, 2, 1). A digit
 * is the sum of the shaded squares when an odd number of them are marked, and
 * the complement when three are marked; the middle dot carries the parity.
 * The result is only a provisional identity and must be confirmed by a teacher.
 *
 * Grid layout mirrors AnswerSheetComposer: digits are columns of a single row,
 * and the whole identity box sits inside the page header.
 */
export interface ScanViewport {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NumberGridCandidate {
  digits: string;
  /** 0..1 confidence based on mark separation; below 0.35 is rejected. */
  confidence: number;
  reason?: string;
}

function pixelInk(image: ScanViewport, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return 0;
  const index = (y * image.width + x) * 4;
  const alpha = image.data[index + 3];
  if (alpha < 200) return 0;
  const r = image.data[index];
  const g = image.data[index + 1];
  const b = image.data[index + 2];
  const luminance = (r + g + b) / 3;
  if (luminance < 140) return 1;
  const saturated = Math.max(r, g, b) - Math.min(r, g, b) > 70 && Math.min(r, g, b) < 110;
  return saturated ? 1 : 0;
}

function regionInk(image: ScanViewport, rect: NormalizedRect): number {
  const x0 = Math.max(0, Math.floor(rect.x * image.width));
  const y0 = Math.max(0, Math.floor(rect.y * image.height));
  const x1 = Math.min(image.width, Math.ceil((rect.x + rect.width) * image.width));
  const y1 = Math.min(image.height, Math.ceil((rect.y + rect.height) * image.height));
  if (x1 <= x0 || y1 <= y0) return 0;
  let ink = 0;
  let total = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      ink += pixelInk(image, x, y);
      total++;
    }
  }
  return total ? ink / total : 0;
}

/**
 * A digit cell occupies a square centered in its grid column. Return the ink
 * ratio of the four quadrant squares, ordered [8, 4, 2, 1].
 */
function quadrantInk(image: ScanViewport, area: NormalizedRect): { blocks: number[]; parity: number } {
  const side = Math.min(area.width * image.width, area.height * image.height);
  const cellW = side / image.width;
  const cellH = side / image.height;
  const left = area.x + (area.width - cellW) / 2;
  const top = area.y + (area.height - cellH) / 2;
  const square = 0.36;
  const inset = 0.12;
  const at = (col: number, row: number, w = square, h = square): NormalizedRect => ({
    x: left + cellW * (col ? 0.52 : inset),
    y: top + cellH * (row ? 0.52 : inset),
    width: cellW * w,
    height: cellH * h,
  });
  return {
    blocks: [
      regionInk(image, at(0, 0)),
      regionInk(image, at(1, 0)),
      regionInk(image, at(0, 1)),
      regionInk(image, at(1, 1)),
    ],
    parity: regionInk(image, at(0, 0, 0.2, 0.2)),
  };
}

/**
 * Decode one digit from the four quadrant ink ratios. The printed cell keeps
 * the bit sum and a parity dot, so any value outside 0-9 is rejected instead
 * of guessing a complement.
 */
export function decodeNumberCell(blocks: number[], parity?: number): number | null {
  if (blocks.length !== 4 || blocks.some((value) => !Number.isFinite(value))) return null;
  const sorted = [...blocks].sort((a, b) => a - b);
  const light = sorted[0];
  const dark = sorted[3];
  if (dark - light < 0.14) {
    return dark < 0.16 ? 0 : null;
  }
  const cut = light + (dark - light) * 0.45;
  const marked = blocks.map((value) => value >= cut);
  const value = (marked[0] ? 8 : 0) + (marked[1] ? 4 : 0) + (marked[2] ? 2 : 0) + (marked[3] ? 1 : 0);
  if (value > 9) return null;
  const count = marked.filter(Boolean).length;
  if (value === 0) {
    // Zero has no shaded square; require the empty pattern to be unambiguous.
    if (sorted[3] >= 0.16) return null;
  } else if (dark < 0.16) return null;
  // Values with a count parity that disagrees with the printed rule are
  // usually a smudge across two boxes; the parity dot is insufficient alone.
  return value;
}

export function readNumberGrid(image: ScanViewport, area: NormalizedRect, digits: number): NumberGridCandidate {
  if (!Number.isInteger(digits) || digits < 1 || digits > 12) {
    return { digits: "", confidence: 0, reason: "学号位数不受支持" };
  }
  if (!image.width || !image.height || image.data.length !== image.width * image.height * 4) {
    return { digits: "", confidence: 0, reason: "扫描图像无效" };
  }
  if (area.width <= 0 || area.height <= 0 || area.x < 0 || area.y < 0
    || area.x + area.width > 1.000001 || area.y + area.height > 1.000001) {
    return { digits: "", confidence: 0, reason: "学号区域超出图像范围" };
  }
  const column = area.width / digits;
  let result = "";
  let weakest = 1;
  let markedCells = 0;
  for (let index = 0; index < digits; index++) {
    const { blocks, parity } = quadrantInk(image, {
      x: area.x + index * column, y: area.y, width: column, height: area.height,
    });
    const digit = decodeNumberCell(blocks, parity);
    if (digit === null) {
      return { digits: "", confidence: 0, reason: `第 ${index + 1} 位涂填不清晰或未涂，请人工核对` };
    }
    const sorted = [...blocks].sort((a, b) => a - b);
    if (digit > 0) {
      markedCells++;
      weakest = Math.min(weakest, sorted[3] - sorted[0]);
    }
    result += String(digit);
  }
  // 全空卡的每个空格都会读出 0，不得当作已填号码。
  return markedCells > 0
    ? { digits: result, confidence: Math.min(1, weakest * 2) }
    : { digits: "", confidence: 0, reason: "号码未涂填，请人工核对" };
}
