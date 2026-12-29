/**
 * 数学实验（2D / 3D 几何）对象的可视化属性：颜色、线宽、点大小、填充透明度、标签显示。
 * 所有字段均为可选项，缺省时使用调色板默认值，历史文档（无 style 字段）完全兼容。
 */
export type GeoStylePatch = {
  [K in keyof GeoStyle]?: GeoStyle[K] | null;
};

export interface GeoStyle {
  /** 十六进制颜色，例如 #d4a24c。 */
  color?: string;
  /** 线宽（像素），用于线段、直线、射线、圆、多边形、函数与三维棱/面。 */
  lineWidth?: number;
  /** 点半径（像素），仅点对象可用。 */
  pointSize?: number;
  /** 填充透明度 0~1，用于多边形、圆与三维面。 */
  fillOpacity?: number;
  /** 课堂坐标轴的箭头、轴线与字母标识；历史素材缺省时保持普通线或棱。 */
  arrow?: boolean;
  axis?: boolean;
  axisName?: "x" | "y" | "z";
  axisOrigin?: boolean;
  axisLabel?: boolean;
  /** 是否绘制标签文字。 */
  showLabel?: boolean;
  /** 圆周构造点仅用于维持底面曲线，默认不绘制或响应命中；选中时仍显示。 */
  hideAnchor?: boolean;
}

export type GeoStyleKind =
  | "point"
  | "linear"
  | "circle"
  | "polygon"
  | "function"
  | "measure"
  | "point3d"
  | "edge3d"
  | "face3d"
  | "measure3d";

export interface StyleCapabilities {
  color: boolean;
  lineWidth: boolean;
  pointSize: boolean;
  fillOpacity: boolean;
  showLabel: boolean;
  rename: boolean;
}

export const STYLE_LIMITS = {
  lineWidth: { min: 1, max: 8, step: 0.5, fallback: 2 },
  pointSize: { min: 3, max: 14, step: 1, fallback: 4.5 },
  fillOpacity: { min: 0, max: 1, step: 0.05, fallback: 0.16 },
} as const;

export const STYLE_PRESET_COLORS: string[] = [
  "#d4a24c",
  "#2c5a80",
  "#c0392b",
  "#2f855a",
  "#6b46c1",
  "#1f2933",
];

const CAPABILITIES: Record<GeoStyleKind, StyleCapabilities> = {
  point: { color: true, lineWidth: false, pointSize: true, fillOpacity: false, showLabel: true, rename: true },
  linear: { color: true, lineWidth: true, pointSize: false, fillOpacity: false, showLabel: false, rename: true },
  circle: { color: true, lineWidth: true, pointSize: false, fillOpacity: true, showLabel: false, rename: true },
  polygon: { color: true, lineWidth: true, pointSize: false, fillOpacity: true, showLabel: false, rename: true },
  function: { color: true, lineWidth: true, pointSize: false, fillOpacity: false, showLabel: true, rename: true },
  measure: { color: true, lineWidth: false, pointSize: false, fillOpacity: false, showLabel: true, rename: true },
  point3d: { color: true, lineWidth: false, pointSize: true, fillOpacity: false, showLabel: true, rename: true },
  edge3d: { color: true, lineWidth: true, pointSize: false, fillOpacity: false, showLabel: false, rename: true },
  face3d: { color: true, lineWidth: true, pointSize: false, fillOpacity: true, showLabel: false, rename: true },
  measure3d: { color: true, lineWidth: false, pointSize: false, fillOpacity: false, showLabel: true, rename: true },
};

export function styleCapabilities(kind: GeoStyleKind): StyleCapabilities {
  return CAPABILITIES[kind] ?? CAPABILITIES.point;
}

/** 把 3 位或 6 位十六进制颜色归一化为 #rrggbb，其余输入返回 undefined。 */
export function normalizeColor(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [r, g, b] = trimmed.slice(1).split("");
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return undefined;
}

export function clampStyleNumber(
  value: unknown,
  range: { min: number; max: number },
): number | undefined {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return undefined;
  return Math.min(range.max, Math.max(range.min, Number(numeric.toFixed(2))));
}

/** 过滤非法字段并规范化取值范围，用于读取历史数据与用户输入。 */
export function sanitizeGeoStyle(input: unknown): GeoStyle {
  if (!input || typeof input !== "object") return {};
  const raw = input as Record<string, unknown>;
  const style: GeoStyle = {};
  const color = normalizeColor(raw.color);
  if (color) style.color = color;
  if (raw.lineWidth !== undefined && raw.lineWidth !== null) {
    const lineWidth = clampStyleNumber(raw.lineWidth, STYLE_LIMITS.lineWidth);
    if (lineWidth !== undefined) style.lineWidth = lineWidth;
  }
  if (raw.pointSize !== undefined && raw.pointSize !== null) {
    const pointSize = clampStyleNumber(raw.pointSize, STYLE_LIMITS.pointSize);
    if (pointSize !== undefined) style.pointSize = pointSize;
  }
  if (raw.fillOpacity !== undefined && raw.fillOpacity !== null) {
    const fillOpacity = clampStyleNumber(raw.fillOpacity, STYLE_LIMITS.fillOpacity);
    if (fillOpacity !== undefined) style.fillOpacity = fillOpacity;
  }
  if (typeof raw.showLabel === "boolean") style.showLabel = raw.showLabel;
  if (typeof raw.hideAnchor === "boolean") style.hideAnchor = raw.hideAnchor;
  for (const key of ["arrow", "axis", "axisOrigin", "axisLabel"] as const) {
    if (typeof raw[key] === "boolean") style[key] = raw[key];
  }
  if (raw.axisName === "x" || raw.axisName === "y" || raw.axisName === "z") style.axisName = raw.axisName;
  return style;
}

/**
 * 合并样式补丁：仅覆盖补丁里出现的合法字段；
 * 补丁里显式传 null 表示“恢复默认”，会移除对应字段。
 */
export function mergeGeoStyle(current: GeoStyle | undefined, patch: unknown): GeoStyle {
  const merged: GeoStyle = { ...(current || {}) };
  const raw = patch && typeof patch === "object" ? (patch as Record<string, unknown>) : {};
  for (const key of Object.keys(raw) as (keyof GeoStyle)[]) {
    if (raw[key as string] === null) {
      delete merged[key];
    }
  }
  const sanitized = sanitizeGeoStyle(patch);
  for (const key of Object.keys(sanitized) as (keyof GeoStyle)[]) {
    const value = sanitized[key];
    if (value === undefined) continue;
    (merged as Record<string, unknown>)[key] = value;
  }
  return merged;
}

/** 对象标签合法化：去空白、限长，空标签返回 undefined 表示拒绝修改。 */
export function normalizeObjectLabel(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, 32);
}
