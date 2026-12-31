import type { Tool2D } from "@/lib/geometry2d-tools";
import type { Tool3D } from "@/lib/geometry3d-tools";

export const MATH_LAB_TOOLBAR_STORAGE_KEY = "inteschool:math-lab:quick-tools:v1";
const STORAGE_EVENT = "inteschool:math-lab:quick-tools-changed";

export interface MathLabQuickToolPreferences {
  "2d": Tool2D[];
  "3d": Tool3D[];
}

export const DEFAULT_MATH_LAB_QUICK_TOOLS: MathLabQuickToolPreferences = {
  "2d": ["move", "point", "segment", "polygon", "circle"],
  "3d": ["move", "point", "edge", "face"],
};

const VALID_TOOLS: MathLabQuickToolPreferences = {
  "2d": [
    "move", "point", "segment", "line", "ray", "polygon", "circle",
    "midpoint", "intersection", "perpendicular", "parallel", "length", "angle", "area",
    "center", "foot", "fixed-distance", "angle-bisector", "perpendicular-bisector",
    "circle-three-point", "arc", "circle-compass", "semicircle", "sector",
    "regular-polygon", "ellipse", "hyperbola", "parabola", "convex-hull",
    "reflect-line", "reflect-point", "rotate", "translate", "dilate", "slope", "snap",
  ],
  "3d": [
    "move", "point", "edge", "face", "midpoint", "distance", "angle", "area", "volume",
    "line", "ray", "perpendicular", "parallel", "angle-bisector", "vector", "common-perpendicular",
    "plane-point-line", "parallel-plane", "perpendicular-plane", "perpendicular-bisector-plane",
    "sphere", "sphere-four-point", "sphere-center-point", "sphere-inscribed",
    "circle-center-axis", "circle-three-point", "arc", "sector",
    "extrude", "regular-polyhedron", "net", "parametric-surface", "surface-of-revolution", "ruled-surface", "surface-intersection",
    "reflect-plane", "rotate-axis", "translate", "dilate", "project",
  ],
};

function sanitizeDimension<T extends string>(value: unknown, valid: readonly T[], fallback: T[]): T[] {
  if (!Array.isArray(value)) return [...fallback];
  return [...new Set(value.filter((item): item is T => typeof item === "string" && valid.includes(item as T)))];
}

/** 只接受白名单内的工具 ID；损坏、旧版本或手工修改的数据不会进入画布状态。 */
export function normalizeMathLabQuickTools(value: unknown): MathLabQuickToolPreferences {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {
      "2d": [...DEFAULT_MATH_LAB_QUICK_TOOLS["2d"]],
      "3d": [...DEFAULT_MATH_LAB_QUICK_TOOLS["3d"]],
    };
  }
  const parsed = value as Record<string, unknown>;
  return {
    "2d": sanitizeDimension(parsed["2d"], VALID_TOOLS["2d"], DEFAULT_MATH_LAB_QUICK_TOOLS["2d"]),
    "3d": sanitizeDimension(parsed["3d"], VALID_TOOLS["3d"], DEFAULT_MATH_LAB_QUICK_TOOLS["3d"]),
  };
}

export function loadMathLabQuickTools(): MathLabQuickToolPreferences {
  if (typeof window === "undefined") return normalizeMathLabQuickTools(null);
  try {
    const raw = window.localStorage.getItem(MATH_LAB_TOOLBAR_STORAGE_KEY);
    return normalizeMathLabQuickTools(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeMathLabQuickTools(null);
  }
}

export function saveMathLabQuickTools(preferences: MathLabQuickToolPreferences): void {
  const normalized = normalizeMathLabQuickTools(preferences);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MATH_LAB_TOOLBAR_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // 隐私模式或存储配额不足时，保留当前页面状态，不重读旧值覆盖它。
    return;
  }
  window.dispatchEvent(new Event(STORAGE_EVENT));
}

export function subscribeMathLabQuickTools(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const handleStorage = (event: StorageEvent) => {
    if (event.key === MATH_LAB_TOOLBAR_STORAGE_KEY) listener();
  };
  window.addEventListener(STORAGE_EVENT, listener);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(STORAGE_EVENT, listener);
    window.removeEventListener("storage", handleStorage);
  };
}
