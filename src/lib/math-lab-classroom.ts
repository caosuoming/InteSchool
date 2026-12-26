import type { Tool2D } from "./geometry2d-tools";
import type { Tool3D } from "./geometry3d-tools";
import { addCone, addEdge3, addPoint3, isPoint3D, type SolidDocument, type Vec3 } from "./geometry3d";

export type MathLabDimension = "2d" | "3d";
export type CoordinateAxis = "x" | "y" | "z";
export type MathLabQuickAction = `2d:${Tool2D}` | `3d:${Tool3D}` | `axis:${CoordinateAxis}`;

export const MATH_LAB_QUICK_ACTION_STORAGE_KEY = "inteschool:classroom-math-lab-quick-actions:v1";
export const DEFAULT_MATH_LAB_QUICK_ACTIONS: Record<MathLabDimension, MathLabQuickAction[]> = {
  "2d": ["2d:move", "2d:point", "2d:segment", "2d:circle"],
  "3d": ["3d:move", "3d:point", "3d:edge", "axis:x", "axis:y", "axis:z"],
};

const VALID_ACTIONS = new Set<MathLabQuickAction>([
  ...(["move", "point", "segment", "line", "ray", "polygon", "circle", "midpoint", "intersection", "perpendicular", "parallel", "length", "angle", "area"] as Tool2D[]).map((tool) => `2d:${tool}` as MathLabQuickAction),
  ...(["move", "point", "edge", "face", "midpoint", "distance", "angle", "area", "volume"] as Tool3D[]).map((tool) => `3d:${tool}` as MathLabQuickAction),
  "axis:x", "axis:y", "axis:z",
]);

export function sanitizeMathLabQuickActions(value: unknown): Record<MathLabDimension, MathLabQuickAction[]> {
  const source = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const read = (dimension: MathLabDimension): MathLabQuickAction[] => {
    const raw = source[dimension];
    if (!Array.isArray(raw)) return [...DEFAULT_MATH_LAB_QUICK_ACTIONS[dimension]];
    return [...new Set(raw.filter((item): item is MathLabQuickAction => (
      typeof item === "string" && VALID_ACTIONS.has(item as MathLabQuickAction)
      && (item.startsWith(`${dimension}:`) || dimension === "3d" && item.startsWith("axis:"))
    )))];
  };
  return { "2d": read("2d"), "3d": read("3d") };
}

export function loadMathLabQuickActions(storage?: Pick<Storage, "getItem"> | null): Record<MathLabDimension, MathLabQuickAction[]> {
  try {
    const raw = storage?.getItem(MATH_LAB_QUICK_ACTION_STORAGE_KEY);
    return raw ? sanitizeMathLabQuickActions(JSON.parse(raw)) : sanitizeMathLabQuickActions(null);
  } catch {
    return sanitizeMathLabQuickActions(null);
  }
}

export function mathLabGroupLabel(index: number): string {
  let value = Math.max(0, Math.floor(index));
  let label = "";
  do {
    label = String.fromCharCode(65 + value % 26) + label;
    value = Math.floor(value / 26) - 1;
  } while (value >= 0);
  return label;
}

const SUBSCRIPT_DIGITS = ["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"];
export function mathLabPointLabel(groupIndex: number, pointIndex: number): string {
  const suffix = String(pointIndex + 1).split("").map((digit) => SUBSCRIPT_DIGITS[Number(digit)]).join("");
  return `${mathLabGroupLabel(groupIndex)}${suffix}`;
}

/** 每个课堂立体展示区都有独立分组，顶点从 A₁、A₂……依次命名。 */
export function labelMathLabGroup(document: SolidDocument, groupIndex: number): SolidDocument {
  let pointIndex = 0;
  return {
    objects: document.objects.map((object) => {
      if (!isPoint3D(object) || object.style?.axisOrigin || object.style?.axisLabel) return object;
      const label = mathLabPointLabel(groupIndex, pointIndex);
      pointIndex += 1;
      return { ...object, label };
    }),
  };
}

export function createMathLabSolidDisplay(groupIndex: number): SolidDocument {
  return labelMathLabGroup(addCone({ objects: [] }).document, groupIndex);
}

/** 创建从原点到指定坐标轴正方向的带箭头轴线，返回轴线对象 id。 */
export function addCoordinateAxis(document: SolidDocument, axis: CoordinateAxis, length = 5): { document: SolidDocument; id: string } {
  const origin = document.objects.find((object) => object.style?.axisOrigin === true);
  const createdOrigin = origin ? null : addPoint3(document, { x: 0, y: 0, z: 0 });
  const originId = origin?.id ?? createdOrigin!.id;
  let next: SolidDocument = origin ? document : {
    objects: createdOrigin!.document.objects.map((object) => object.id === originId ? { ...object, label: "O", style: { ...object.style, axisOrigin: true } } : object),
  };
  const endpoint: Vec3 = { x: axis === "x" ? length : 0, y: axis === "y" ? length : 0, z: axis === "z" ? length : 0 };
  const end = addPoint3(next, endpoint);
  next = { objects: end.document.objects.map((object) => object.id === end.id ? { ...object, label: axis, style: { ...object.style, axisLabel: true } } : object) };
  const edge = addEdge3(next, originId, end.id);
  next = { objects: edge.document.objects.map((object) => object.id === edge.id ? { ...object, label: `${axis} 轴`, style: { ...object.style, arrow: true, axis: true } } : object) };
  return { document: next, id: edge.id };
}
