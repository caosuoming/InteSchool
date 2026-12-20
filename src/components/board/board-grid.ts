/** 结构板书坐标网格的间距（像素），需与背景网格的 backgroundSize 保持一致。 */
export const GRID_MINOR_STEP = 24;
export const GRID_MAJOR_STEP = 120;
/** 每 5 个细网格出现一条主网格线；主刻度与主网格线重合并标注数值。 */
export const GRID_MAJOR_EVERY = GRID_MAJOR_STEP / GRID_MINOR_STEP;
/** 尚未测量到视口尺寸时（首帧或未实现 ResizeObserver 的环境）使用的默认视口边长。 */
const GRID_FALLBACK_VIEWPORT = 1200;
/** 可见范围两侧各多渲染一个主刻度的余量，避免平移时边缘刻度突然出现。 */
const GRID_TICK_MARGIN = GRID_MAJOR_STEP;
/** 平移量单位为视口宽高的倍数，与 BoardCanvas 的 PAN_LIMIT 保持一致。 */
const GRID_PAN_LIMIT = 1.5;
/**
 * 内容层宽高为视口的 700%、左上角偏移 -300%，因此坐标原点（视口中心）
 * 距内容层左上角恰好 3.5 个视口边长。
 */
const GRID_LAYER_ORIGIN_RATIO = 3.5;

export interface GridTick {
  /** 相对视口中心原点沿坐标轴正方向（屏幕右侧或下方）的像素偏移。 */
  offset: number;
  /** 主刻度与主网格线重合；细刻度只画短线。 */
  major: boolean;
  /** 主刻度的数值，主网格一格记作 1 个单位，原点为 0。 */
  value?: number;
}

export interface GridViewport { width: number; height: number }

/**
 * 生成当前视口内可见的坐标轴刻度。原点固定在内容层中心，偏移以像素表示，
 * 因此刻度线随内容层平移后依旧与背景的主网格线重合。
 * 屏幕纵轴向下为正，传入 `flipValues` 可让 y 轴按数学惯例向上为正。
 */
export function gridTicks(viewportPx: number, pan = 0, flipValues = false): GridTick[] {
  const size = viewportPx > 0 ? viewportPx : GRID_FALLBACK_VIEWPORT;
  const clampedPan = Math.max(-GRID_PAN_LIMIT, Math.min(GRID_PAN_LIMIT, pan));
  // 可见范围（相对原点）：内容层平移 pan 个视口宽，视口自身占半个视口宽。
  const start = -(clampedPan + 0.5) * size - GRID_TICK_MARGIN;
  const end = (0.5 - clampedPan) * size + GRID_TICK_MARGIN;
  const first = Math.ceil(start / GRID_MINOR_STEP);
  const last = Math.floor(end / GRID_MINOR_STEP);
  const ticks: GridTick[] = [];
  for (let index = first; index <= last; index += 1) {
    // 原点由单独的 O 标记表示，两条轴不在交点处重复绘制刻度线。
    if (index === 0) continue;
    const major = index % GRID_MAJOR_EVERY === 0;
    const value = index / GRID_MAJOR_EVERY;
    ticks.push({
      offset: index * GRID_MINOR_STEP,
      major,
      ...(major ? { value: flipValues ? -value : value } : {}),
    });
  }
  return ticks;
}

/** 用相对原点的像素偏移生成 CSS 位置值，避免写出浏览器会丢弃的 `calc(50% + -12px)`。 */
export function gridPosition(offset: number): string {
  const sign = offset < 0 ? "-" : "+";
  return `calc(50% ${sign} ${Math.abs(offset)}px)`;
}

/**
 * 背景网格平铺的原点（像素）：直接落在内容层中心，也就是坐标原点，
 * 因此主网格线穿过原点并与主刻度对齐，细网格线也与细刻度一一对应。
 */
export function gridTileOrigin(viewport: GridViewport): string {
  const width = viewport.width > 0 ? viewport.width : GRID_FALLBACK_VIEWPORT;
  const height = viewport.height > 0 ? viewport.height : GRID_FALLBACK_VIEWPORT;
  return `${width * GRID_LAYER_ORIGIN_RATIO}px ${height * GRID_LAYER_ORIGIN_RATIO}px`;
}
