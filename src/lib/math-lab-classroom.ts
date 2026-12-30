import type { Tool2D } from "./geometry2d-tools";
import type { Tool3D } from "./geometry3d-tools";
import { addLinear, distance, pointById, type GeoDocument, type Vec2 } from "./geometry2d";
import {
  addCone, addEdge3, distance3, isPoint3D, resolvePoint3,
  type SolidDocument,
} from "./geometry3d";
import type { MathModelId } from "./math-lab-models";

export type MathLabDimension = "2d" | "3d";
export type CoordinateAxis = "x" | "y" | "z";
export type PlanarCoordinateAxis = Exclude<CoordinateAxis, "z">;
export type MathLabQuickAction = `2d:${Tool2D}` | `3d:${Tool3D}` | `axis:${CoordinateAxis}` | `model:${MathModelId}`;

export const MATH_LAB_QUICK_ACTION_STORAGE_KEY = "inteschool:classroom-math-lab-quick-actions:v1";
export const DEFAULT_MATH_LAB_QUICK_ACTIONS: Record<MathLabDimension, MathLabQuickAction[]> = {
  "2d": ["2d:move", "2d:point", "2d:segment", "2d:circle"],
  "3d": ["3d:move", "3d:point", "3d:edge", "axis:x", "axis:y", "axis:z"],
};

const TOOL_IDS_2D: Tool2D[] = ["move", "point", "segment", "line", "ray", "polygon", "circle", "midpoint", "intersection", "perpendicular", "parallel", "length", "angle", "area", "ellipse", "hyperbola", "parabola", "snap"];
const TOOL_IDS_3D: Tool3D[] = ["move", "point", "edge", "face", "midpoint", "distance", "angle", "area", "volume"];
const MODEL_IDS: MathModelId[] = ["cube", "cuboid", "parallelepiped", "prism", "regularPrism", "pyramid", "tetrahedron", "cylinder", "cone"];
const VALID_ACTIONS = new Set<MathLabQuickAction>([
  ...TOOL_IDS_2D.map((tool) => `2d:${tool}` as MathLabQuickAction),
  ...TOOL_IDS_3D.map((tool) => `3d:${tool}` as MathLabQuickAction),
  ...MODEL_IDS.map((model) => `model:${model}` as MathLabQuickAction),
  "axis:x", "axis:y", "axis:z",
]);

export function sanitizeMathLabQuickActions(value: unknown): Record<MathLabDimension, MathLabQuickAction[]> {
  const source = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const read = (dimension: MathLabDimension): MathLabQuickAction[] => {
    const raw = source[dimension];
    if (!Array.isArray(raw)) return [...DEFAULT_MATH_LAB_QUICK_ACTIONS[dimension]];
    return [...new Set(raw.filter((item): item is MathLabQuickAction => (
      typeof item === "string" && VALID_ACTIONS.has(item as MathLabQuickAction)
      && (item.startsWith(`${dimension}:`)
        || item.startsWith("axis:") && (dimension === "3d" || item !== "axis:z")
        || dimension === "3d" && item.startsWith("model:"))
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
  let prismVertexIndex = 0;
  const pointLabels = new Set(document.objects.filter(isPoint3D).map((point) => point.label));
  const prismLowerLabels = new Set(document.objects.filter(isPoint3D).flatMap((point) => {
    const match = /^(.+)₁$/u.exec(point.label);
    return match && pointLabels.has(match[1]) ? [match[1]] : [];
  }));
  const renamedLowerLabels = new Map<string, string>();
  return {
    objects: document.objects.map((object) => {
      if (!isPoint3D(object) || object.style?.axisOrigin || object.style?.axisLabel) return object;
      const upperMatch = /^(.+)₁$/u.exec(object.label);
      const renamedLower = upperMatch ? renamedLowerLabels.get(upperMatch[1]) : undefined;
      if (renamedLower) return { ...object, label: `${renamedLower}₁` };
      if (prismLowerLabels.has(object.label)) {
        const label = mathLabGroupLabel(groupIndex + prismVertexIndex);
        prismVertexIndex += 1;
        renamedLowerLabels.set(object.label, label);
        return { ...object, label };
      }
      const label = mathLabPointLabel(groupIndex, pointIndex);
      pointIndex += 1;
      return { ...object, label };
    }),
  };
}

export function createMathLabSolidDisplay(groupIndex: number): SolidDocument {
  return labelMathLabGroup(addCone({ objects: [] }).document, groupIndex);
}

export interface AxisPointProgress {
  pendingIds: string[];
  selectedId: string | null;
  pointIds: [string, string] | null;
  message: string;
}

/** 坐标轴只接受两个已有点；重复点仍保留第一次选择，方便继续点第二个点。 */
export function selectCoordinateAxisPoint(
  pendingIds: string[],
  pointId: string | null,
  axis: CoordinateAxis,
): AxisPointProgress {
  const firstPointId = pendingIds[0] ?? null;
  if (!pointId) {
    return {
      pendingIds,
      selectedId: firstPointId,
      pointIds: null,
      message: `请依次选取两个已有点作为 ${axis} 轴的起点和方向点`,
    };
  }
  if (!firstPointId) {
    return {
      pendingIds: [pointId],
      selectedId: pointId,
      pointIds: null,
      message: `已选取第一个点，请再选取一个不同的点确定 ${axis} 轴方向`,
    };
  }
  if (firstPointId === pointId) {
    return {
      pendingIds: [firstPointId],
      selectedId: firstPointId,
      pointIds: null,
      message: "请选择两个不同的点",
    };
  }
  return {
    pendingIds: [],
    selectedId: pointId,
    pointIds: [firstPointId, pointId],
    message: `已创建 ${axis} 轴`,
  };
}

/** 以两个已有点构造平面坐标轴；箭头末端只在渲染时稍作延长。 */
export function addCoordinateAxis2D(
  document: GeoDocument,
  axis: PlanarCoordinateAxis,
  firstPointId: string,
  secondPointId: string,
): { document: GeoDocument; id: string } | null {
  const first = pointById(document, firstPointId);
  const second = pointById(document, secondPointId);
  if (!first || !second || firstPointId === secondPointId || distance(first, second) < 1e-9) return null;
  const added = addLinear(document, "segment", firstPointId, secondPointId);
  return {
    id: added.id,
    document: {
      objects: added.document.objects.map((object) => object.id === added.id ? {
        ...object,
        label: `${axis} 轴`,
        style: { ...object.style, arrow: true, axis: true, axisName: axis },
      } : object),
    },
  };
}

/** 以两个已有点构造空间坐标轴，保留真实空间方向。 */
export function addCoordinateAxis3D(
  document: SolidDocument,
  axis: CoordinateAxis,
  firstPointId: string,
  secondPointId: string,
): { document: SolidDocument; id: string } | null {
  const first = resolvePoint3(document, firstPointId);
  const second = resolvePoint3(document, secondPointId);
  if (!first || !second || firstPointId === secondPointId || distance3(first, second) < 1e-9) return null;
  const added = addEdge3(document, firstPointId, secondPointId);
  return {
    id: added.id,
    document: {
      objects: added.document.objects.map((object) => object.id === added.id ? {
        ...object,
        label: `${axis} 轴`,
        style: { ...object.style, arrow: true, axis: true, axisName: axis },
      } : object),
    },
  };
}

/** 空间与平面轴统一适当延长，使方向和字母不再紧贴几何顶点。 */
export const MATH_LAB_AXIS_EXTENSION = 32;

/** 屏幕上沿两点方向延长箭头，只改变显示长度，不改变几何点坐标。 */
export function extendScreenAxis(from: Vec2, to: Vec2, extension = MATH_LAB_AXIS_EXTENSION): Vec2 {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-9) return { ...to };
  return { x: to.x + dx / length * extension, y: to.y + dy / length * extension };
}

/** 字母放在箭头上方的屏幕法向位置；水平向右的轴对应正上方。 */
export function axisLabelScreenPoint(from: Vec2, to: Vec2, offset = 12): Vec2 {
  const tip = extendScreenAxis(from, to);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-9) return { x: tip.x, y: tip.y - offset };
  return { x: tip.x + dy / length * offset, y: tip.y - dx / length * offset };
}
