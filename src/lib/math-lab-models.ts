import {
  addCone,
  addCube,
  addCuboid,
  addCylinder,
  addParallelepiped,
  addPrism,
  addPyramid,
  addRegularPrism,
  addTetrahedron,
  type SolidDocument,
} from "./geometry3d";

/** 常见数学模型预设的标识。 */
export type MathModelId =
  | "cube"
  | "cuboid"
  | "parallelepiped"
  | "prism"
  | "regularPrism"
  | "pyramid"
  | "tetrahedron"
  | "cylinder"
  | "cone";

export interface MathModelPreset {
  id: MathModelId;
  /** 中文名称，同时用于按钮标题与无障碍标签。 */
  label: string;
  /** 在给定文档后追加该模型，返回新文档与新顶点。 */
  build: (document: SolidDocument) => { document: SolidDocument; pointIds: string[] };
}

export const MATH_MODEL_PRESETS: MathModelPreset[] = [
  { id: "cube", label: "正方体", build: (document) => addCube(document) },
  { id: "cuboid", label: "长方体", build: (document) => addCuboid(document) },
  { id: "parallelepiped", label: "平行六面体", build: (document) => addParallelepiped(document) },
  { id: "prism", label: "三棱柱", build: (document) => addPrism(document) },
  { id: "regularPrism", label: "棱柱", build: (document) => addRegularPrism(document) },
  { id: "pyramid", label: "棱锥", build: (document) => addPyramid(document) },
  { id: "tetrahedron", label: "三棱锥", build: (document) => addTetrahedron(document) },
  { id: "cylinder", label: "圆柱", build: (document) => addCylinder(document) },
  { id: "cone", label: "圆锥", build: (document) => addCone(document) },
];

export function buildMathModel(
  id: MathModelId,
  document: SolidDocument,
): { document: SolidDocument; pointIds: string[] } {
  const preset = MATH_MODEL_PRESETS.find((item) => item.id === id);
  if (!preset) return { document, pointIds: [] };
  return preset.build(document);
}
