import type { AnswerSheetOptionBreak } from "./answer-sheet";

function optionRowsFit(
  widths: number[],
  rows: number[][],
  availableWidth: number,
  gap: number,
): boolean {
  // Before fonts/images have measured, retain the readable four-column default.
  if (availableWidth <= 0 || widths.some((width) => width <= 0)) return true;
  return rows.every((row) => {
    // Rows use equal-width CSS grid columns. The widest option therefore decides
    // whether any option wraps; summing unequal natural widths is not sufficient.
    const widest = Math.max(...row.map((index) => widths[index] || 0));
    return widest * row.length + gap * (row.length - 1) <= availableWidth + 1;
  });
}

function automaticChoiceRows(
  widths: number[],
  availableWidth: number,
  gap: number,
): number[][] {
  const rows: number[][] = [];
  for (let start = 0; start < widths.length; start += 4) {
    const group = Array.from({ length: Math.min(4, widths.length - start) }, (_, offset) => start + offset);
    if (optionRowsFit(widths, [group], availableWidth, gap)) {
      rows.push(group);
      continue;
    }
    // Each four-option group degrades as AB/CD. Only an overflowing pair is
    // split again, so one long option does not force every other option alone.
    for (let pairStart = 0; pairStart < group.length; pairStart += 2) {
      const pair = group.slice(pairStart, pairStart + 2);
      if (pair.length === 1 || optionRowsFit(widths, [pair], availableWidth, gap)) rows.push(pair);
      else pair.forEach((index) => rows.push([index]));
    }
  }
  return rows;
}

/** #1875: natural-width driven 4 -> 2+2 -> 1+1+1+1 layout for new templates. */
export function layoutChoiceOptions(
  widths: number[],
  availableWidth: number,
  breaks: Record<number, AnswerSheetOptionBreak> = {},
  gap = 8,
): number[][] {
  const rows: number[][] = [];
  for (const automaticRow of automaticChoiceRows(widths, availableWidth, gap)) {
    let remaining = automaticRow;
    while (remaining.length) {
      const index = remaining[0];
      const previous = rows[rows.length - 1];
      if (previous && breaks[index] === "same-line"
        && index === previous[previous.length - 1] + 1 && previous.length < 4
        && optionRowsFit(widths, [[...previous, index]], availableWidth, gap)) {
        // same-line is a relationship with the immediately preceding option,
        // not permission to pull the rest of its former automatic row across.
        previous.push(index);
        remaining = remaining.slice(1);
        continue;
      }
      let end = 1;
      while (end < remaining.length && breaks[remaining[end]] !== "new-line") end += 1;
      rows.push(remaining.slice(0, end));
      remaining = remaining.slice(end);
    }
  }
  return rows;
}

/** Frozen v2-v4 snapshots retain the pre-#1875 packing and wrap fallback exactly. */
export function layoutLegacyChoiceOptions(
  widths: number[],
  availableWidth: number,
  breaks: Record<number, AnswerSheetOptionBreak> = {},
  gap = 8,
): number[][] {
  const fits = (columns: number) => {
    if (availableWidth <= 0 || widths.some((width) => width <= 0)) return true;
    for (let index = 0; index < widths.length; index += columns) {
      const row = widths.slice(index, index + columns);
      if (row.reduce((sum, width) => sum + width, 0) + gap * (row.length - 1) > availableWidth) {
        return false;
      }
    }
    return true;
  };
  const columns = fits(4) ? 4 : 2;
  const rows: number[][] = [];
  let row: number[] = [];
  let rowWidth = 0;

  widths.forEach((width, index) => {
    const rule = breaks[index];
    const exceedsWidth = availableWidth > 0 && width > 0 && row.length > 0
      && rowWidth + gap + width > availableWidth;
    if (row.length > 0 && (rule === "new-line"
      || exceedsWidth
      || (rule !== "same-line" && row.length >= columns)
      || row.length >= 4)) {
      rows.push(row);
      row = [];
      rowWidth = 0;
    }
    rowWidth += row.length ? gap + width : width;
    row.push(index);
  });
  if (row.length) rows.push(row);
  return rows;
}
