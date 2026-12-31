import {
  Activity,
  Angle,
  ArrowUpRight,
  Box,
  Circle,
  CircleDashed,
  CircleDot,
  Compass,
  Cone,
  Crosshair,
  Cuboid,
  Cylinder,
  Dot,
  Ellipsis,
  Equal,
  FlipHorizontal2,
  Focus,
  FunctionSquare,
  GitCommitHorizontal,
  Hexagon,
  Layers,
  Maximize,
  Magnet,
  Minus,
  MousePointer2,
  Move,
  MoveUpRight,
  Orbit,
  Pentagon,
  Play,
  Plus,
  Pyramid,
  Radius,
  RotateCcw,
  Ruler,
  Scaling,
  Shapes,
  Slash,
  Slice,
  Square,
  SquareFunction,
  Tangent,
  Triangle,
  type LucideIcon,
} from "lucide-react";
import { TOOL2D_HINTS, TOOL2D_LABELS, type Tool2D } from "@/lib/geometry2d-tools";
import { TOOL3D_HINTS, TOOL3D_LABELS, type Tool3D } from "@/lib/geometry3d-tools";
import { MATH_MODEL_PRESETS, type MathModelId } from "@/lib/math-lab-models";

export type MathLabDimension = "2d" | "3d";
export type MathLabTool = Tool2D | Tool3D;
export type MathLabShapePreset = MathModelId;
export type MathLabViewAction =
  | "pan" | "zoom-in" | "zoom-out" | "reset-view" | "toggle-grid" | "toggle-axes"
  | "front-view" | "top-view" | "side-view" | "focus-selection";
export type MathLabViewSettings = { showGrid: boolean; showAxes: boolean };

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

export const MATH_LAB_2D_TOOL_ICONS: Record<Tool2D, LucideIcon> = {
  move: MousePointer2, point: Dot, segment: Minus, line: Slash, ray: MoveUpRight,
  polygon: Pentagon, circle: Circle, midpoint: GitCommitHorizontal, intersection: Crosshair,
  perpendicular: Compass, parallel: Equal, length: Ruler, angle: Angle, area: Triangle,
  center: CircleDot, foot: Focus, "fixed-distance": Radius,
  "angle-bisector": Slice, "perpendicular-bisector": Equal,
  "circle-three-point": CircleDashed, arc: CircleDashed, "circle-compass": Compass,
  semicircle: CircleDashed, sector: Slice, "regular-polygon": Hexagon,
  ellipse: Ellipsis, hyperbola: Activity, parabola: FunctionSquare, "convex-hull": Shapes,
  "reflect-line": FlipHorizontal2, "reflect-point": Focus, rotate: RotateCcw,
  translate: Move, dilate: Scaling, slope: Tangent, snap: Magnet,
};

export const MATH_LAB_3D_TOOL_ICONS: Record<Tool3D, LucideIcon> = {
  move: MousePointer2, point: Dot, edge: Minus, face: Square, midpoint: CircleDot,
  distance: Ruler, angle: Angle, area: Triangle, volume: Box,
  line: Slash, ray: MoveUpRight, perpendicular: Compass, parallel: Equal,
  "angle-bisector": Slice, vector: ArrowUpRight, "common-perpendicular": Focus,
  "plane-point-line": Square, "parallel-plane": Layers, "perpendicular-plane": Focus,
  "perpendicular-bisector-plane": Equal, sphere: Circle, "sphere-four-point": CircleDashed,
  "sphere-center-point": CircleDot, "sphere-inscribed": CircleDashed,
  "circle-center-axis": Circle, "circle-three-point": CircleDashed, arc: CircleDashed,
  sector: Slice, extrude: Layers, "regular-polyhedron": Hexagon, net: Square,
  "parametric-surface": FunctionSquare, "surface-of-revolution": Orbit,
  "ruled-surface": Square, "surface-intersection": Crosshair,
  "reflect-plane": FlipHorizontal2, "rotate-axis": RotateCcw,
  translate: Move, dilate: Scaling, project: Focus,
};

function tools2d(ids: Tool2D[]): MathLabToolDefinition<Tool2D>[] {
  return ids.map((id) => ({ id, label: TOOL2D_LABELS[id], hint: TOOL2D_HINTS[id], icon: MATH_LAB_2D_TOOL_ICONS[id] }));
}

function tools3d(ids: Tool3D[]): MathLabToolDefinition<Tool3D>[] {
  return ids.map((id) => ({ id, label: TOOL3D_LABELS[id], hint: TOOL3D_HINTS[id], icon: MATH_LAB_3D_TOOL_ICONS[id] }));
}

export const MATH_LAB_2D_TOOL_GROUPS: MathLabToolGroup<Tool2D>[] = [
  { id: "basic", label: "基本工具", tools: tools2d(["move", "point"]) },
  { id: "points", label: "点工具", tools: tools2d(["point", "intersection", "midpoint", "center", "foot", "fixed-distance"]) },
  { id: "lines", label: "线与特殊线", tools: tools2d(["segment", "line", "ray", "perpendicular", "parallel", "angle-bisector", "perpendicular-bisector"]) },
  { id: "circles", label: "圆与圆弧", tools: tools2d(["circle", "circle-three-point", "arc", "circle-compass", "semicircle", "sector"]) },
  { id: "polygons", label: "多边形与圆锥曲线", tools: tools2d(["polygon", "regular-polygon", "ellipse", "hyperbola", "parabola", "convex-hull"]) },
  { id: "auxiliary", label: "辅助", tools: tools2d(["snap"]) },
  { id: "transforms", label: "图形变换", tools: tools2d(["reflect-line", "reflect-point", "rotate", "translate", "dilate"]) },
  { id: "measure", label: "度量与关系", tools: tools2d(["length", "angle", "area", "slope"]) },
];

export const MATH_LAB_3D_TOOL_GROUPS: MathLabToolGroup<Tool3D>[] = [
  { id: "basic", label: "基本工具", tools: tools3d(["move", "point"]) },
  { id: "points", label: "空间点", tools: tools3d(["point", "midpoint"]) },
  { id: "lines", label: "空间线", tools: tools3d(["edge", "line", "ray", "perpendicular", "parallel", "angle-bisector", "vector", "common-perpendicular"]) },
  { id: "planes", label: "平面构造", tools: tools3d(["face", "plane-point-line", "parallel-plane", "perpendicular-plane", "perpendicular-bisector-plane"]) },
  { id: "spheres", label: "圆与球", tools: tools3d(["sphere", "sphere-four-point", "sphere-center-point", "sphere-inscribed", "circle-center-axis", "circle-three-point", "arc", "sector"]) },
  { id: "solids", label: "立体与拉伸", tools: tools3d(["extrude", "regular-polyhedron", "net"]) },
  { id: "surfaces", label: "曲面与自建", tools: tools3d(["parametric-surface", "surface-of-revolution", "ruled-surface", "surface-intersection"]) },
  { id: "measure", label: "度量与变换", tools: tools3d(["distance", "angle", "area", "volume", "reflect-plane", "rotate-axis", "translate", "dilate", "project"]) },
];

const MODEL_ICONS: Record<MathModelId, LucideIcon> = {
  cube: Box, cuboid: Cuboid, parallelepiped: Layers, prism: Layers, regularPrism: Hexagon,
  pyramid: Pyramid, tetrahedron: Triangle, cylinder: Cylinder, cone: Cone,
};

export const MATH_LAB_SHAPE_PRESETS: MathLabToolDefinition<MathLabShapePreset>[] = MATH_MODEL_PRESETS.map((preset) => ({
  id: preset.id, label: preset.id === "pyramid" ? "四棱锥" : preset.label, hint: `添加可拖动顶点的${preset.label}`, icon: MODEL_ICONS[preset.id],
}));

export const MATH_LAB_2D_VIEW_TOOLS: MathLabToolDefinition<MathLabViewAction>[] = [
  { id: "pan", label: "平移视图", hint: "选择后拖动空白画布平移视图", icon: Move },
  { id: "zoom-in", label: "放大", hint: "以画布中心放大", icon: Plus },
  { id: "zoom-out", label: "缩小", hint: "以画布中心缩小", icon: Minus },
  { id: "reset-view", label: "视图复位", hint: "恢复默认缩放与原点位置", icon: Focus },
  { id: "toggle-grid", label: "显示/隐藏网格", hint: "切换作图网格", icon: Layers },
  { id: "toggle-axes", label: "显示/隐藏坐标轴", hint: "独立切换坐标轴，不影响网格", icon: Crosshair },
];

export const MATH_LAB_3D_VIEW_TOOLS: MathLabToolDefinition<MathLabViewAction>[] = [
  { id: "reset-view", label: "视图复位", hint: "恢复默认三维视角", icon: Focus },
  { id: "front-view", label: "正视图", hint: "从正前方观察", icon: Square },
  { id: "top-view", label: "俯视图", hint: "从正上方观察", icon: Square },
  { id: "side-view", label: "侧视图", hint: "从侧面观察", icon: Square },
  { id: "zoom-in", label: "放大", hint: "放大三维视图", icon: Plus },
  { id: "zoom-out", label: "缩小", hint: "缩小三维视图", icon: Minus },
  { id: "toggle-grid", label: "显示/隐藏网格", hint: "切换三维基准网格", icon: Layers },
  { id: "toggle-axes", label: "显示/隐藏坐标轴", hint: "独立切换三维坐标轴", icon: Crosshair },
  { id: "focus-selection", label: "正对对象", hint: "将选中对象移到视图中心", icon: Maximize },
];

export const MATH_LAB_DYNAMIC_TOOLS: MathLabToolDefinition<string>[] = [
  { id: "label", label: "文本标注", hint: "选中对象后在属性区修改名称", icon: CircleDot },
  { id: "visibility", label: "显示/隐藏对象", hint: "在对象列表中切换显示与标签", icon: Focus },
  { id: "playground", label: "动态拖动", hint: "使用移动工具拖动自由点，观察派生对象联动", icon: Play },
  { id: "style", label: "复制样式", hint: "选中对象后在属性区编辑颜色、线宽和填充", icon: SquareFunction },
];

export function mathLabToolDefinition(dimension: MathLabDimension, id: string): MathLabToolDefinition<Tool2D | Tool3D>;
export function mathLabToolDefinition(dimension: MathLabDimension, id: string): MathLabToolDefinition<Tool2D | Tool3D> {
  const groups: MathLabToolGroup<Tool2D | Tool3D>[] = dimension === "2d" ? MATH_LAB_2D_TOOL_GROUPS : MATH_LAB_3D_TOOL_GROUPS;
  const tool = groups.flatMap((group) => group.tools).find((item) => item.id === id);
  if (!tool) throw new Error(`未知数学实验工具：${dimension}/${id}`);
  return tool;
}
