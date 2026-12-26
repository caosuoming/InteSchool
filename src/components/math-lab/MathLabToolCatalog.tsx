import {
  Box,
  Circle,
  CircleDot,
  Compass,
  Crosshair,
  Cuboid,
  Dot,
  Equal,
  GitCommitHorizontal,
  Minus,
  MousePointer2,
  MoveUpRight,
  Pentagon,
  Ruler,
  Slash,
  Square,
  Triangle,
  type LucideIcon,
} from "lucide-react";
import { TOOL2D_HINTS, TOOL2D_LABELS, type Tool2D } from "@/lib/geometry2d-tools";
import { TOOL3D_HINTS, TOOL3D_LABELS, type Tool3D } from "@/lib/geometry3d-tools";

export type MathLabDimension = "2d" | "3d";
export type MathLabTool = Tool2D | Tool3D;
export type MathLabShapePreset = "cuboid" | "prism" | "pyramid";

export interface MathLabToolDefinition<T extends string = string> {
  id: T;
  label: string;
  hint: string;
  icon: LucideIcon;
}

export interface MathLabToolGroup<T extends string = string> {
  id: string;
  label: string;
  tools: MathLabToolDefinition<T>[];
}

function tools2d(ids: Tool2D[]): MathLabToolDefinition<Tool2D>[] {
  const icons: Record<Tool2D, LucideIcon> = {
    move: MousePointer2,
    point: Dot,
    segment: Minus,
    line: Slash,
    ray: MoveUpRight,
    polygon: Pentagon,
    circle: Circle,
    midpoint: GitCommitHorizontal,
    intersection: Crosshair,
    perpendicular: Compass,
    parallel: Equal,
    length: Ruler,
    angle: Compass,
    area: Triangle,
  };
  return ids.map((id) => ({ id, label: TOOL2D_LABELS[id], hint: TOOL2D_HINTS[id], icon: icons[id] }));
}

function tools3d(ids: Tool3D[]): MathLabToolDefinition<Tool3D>[] {
  const icons: Record<Tool3D, LucideIcon> = {
    move: MousePointer2,
    point: Dot,
    edge: Minus,
    face: Square,
    midpoint: CircleDot,
    distance: Ruler,
    angle: Compass,
    area: Triangle,
    volume: Box,
  };
  return ids.map((id) => ({ id, label: TOOL3D_LABELS[id], hint: TOOL3D_HINTS[id], icon: icons[id] }));
}

export const MATH_LAB_2D_TOOL_GROUPS: MathLabToolGroup<Tool2D>[] = [
  { id: "basic", label: "基本工具", tools: tools2d(["move", "point"]) },
  { id: "construct", label: "构造图形", tools: tools2d(["segment", "line", "ray", "polygon", "circle"]) },
  { id: "relation", label: "关系与交点", tools: tools2d(["midpoint", "intersection", "perpendicular", "parallel"]) },
  { id: "measure", label: "度量", tools: tools2d(["length", "angle", "area"]) },
];

export const MATH_LAB_3D_TOOL_GROUPS: MathLabToolGroup<Tool3D>[] = [
  { id: "basic", label: "基本工具", tools: tools3d(["move", "point"]) },
  { id: "construct", label: "构造图形", tools: tools3d(["edge", "face", "midpoint"]) },
  { id: "measure", label: "度量", tools: tools3d(["distance", "angle", "area", "volume"]) },
];

export const MATH_LAB_SHAPE_PRESETS: MathLabToolDefinition<MathLabShapePreset>[] = [
  { id: "cuboid", label: "长方体", hint: "添加可拖动顶点的长方体", icon: Cuboid },
  { id: "prism", label: "三棱柱", hint: "添加可拖动顶点的三棱柱", icon: Box },
  { id: "pyramid", label: "四棱锥", hint: "添加可拖动顶点的四棱锥", icon: Triangle },
];

export function mathLabToolDefinition(dimension: MathLabDimension, id: string): MathLabToolDefinition<Tool2D | Tool3D>;
export function mathLabToolDefinition(dimension: MathLabDimension, id: string): MathLabToolDefinition<Tool2D | Tool3D> {
  const groups: MathLabToolGroup<Tool2D | Tool3D>[] = dimension === "2d" ? MATH_LAB_2D_TOOL_GROUPS : MATH_LAB_3D_TOOL_GROUPS;
  const tool = groups.flatMap((group) => group.tools).find((item) => item.id === id);
  if (!tool) throw new Error(`未知数学实验工具：${dimension}/${id}`);
  return tool;
}
