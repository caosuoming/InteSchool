export interface PanPoint {
  x: number;
  y: number;
}

export interface PanSize {
  width: number;
  height: number;
}

/**
 * 拖动平移时内容至少要在屏幕内保留这么宽的一条，方便再次抓回。
 * 超出该宽度的部分允许被拖到屏幕之外。
 */
export const PAN_MIN_VISIBLE = 48;

/**
 * 平移上限：内容可以一直拖到“快溢出屏幕外”，
 * 但始终在视口内保留 PAN_MIN_VISIBLE 的可见宽度，避免彻底拖丢。
 */
export function panLimit(contentSize: number, viewportSize: number, minVisible = PAN_MIN_VISIBLE): number {
  if (!Number.isFinite(contentSize) || !Number.isFinite(viewportSize)) return 0;
  if (contentSize <= 0 && viewportSize <= 0) return 0;
  return Math.max(0, (viewportSize + Math.max(0, contentSize)) / 2 - minVisible);
}

/** 把单个方向的平移量限制在“接近溢出屏幕”的范围内。 */
export function clampPanOffset(value: number, contentSize: number, viewportSize: number, minVisible = PAN_MIN_VISIBLE): number {
  if (!Number.isFinite(value)) return 0;
  const limit = panLimit(contentSize, viewportSize, minVisible);
  return Math.min(limit, Math.max(-limit, value));
}

/** 同时限制横纵两个方向的平移量。 */
export function clampPanPoint(
  point: PanPoint,
  content: PanSize,
  viewport: PanSize,
  minVisible = PAN_MIN_VISIBLE,
): PanPoint {
  return {
    x: clampPanOffset(point.x, content.width, viewport.width, minVisible),
    y: clampPanOffset(point.y, content.height, viewport.height, minVisible),
  };
}
