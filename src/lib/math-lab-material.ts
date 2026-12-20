import { sanitizeGeoStyle } from "./geometry-style";
import type { GeoDocument, GeoObject } from "./geometry2d";
import type { SolidDocument, SolidObject } from "./geometry3d";

/** 素材库中“数学实验”素材的类型标识。 */
export const MATH_LAB_MATERIAL_TYPE = "mathLab" as const;
export const MATH_LAB_MATERIAL_TAG = "数学实验";
export const MATH_LAB_EXPERIMENT_VERSION = 1;

export interface MathLabExperimentSnapshot {
  version: number;
  kind: typeof MATH_LAB_MATERIAL_TYPE;
  tab: "2d" | "3d";
  geometry2d: GeoDocument;
  geometry3d: SolidDocument;
}

const EMPTY_2D: GeoDocument = { objects: [] };
const EMPTY_3D: SolidDocument = { objects: [] };

export function createMathLabSnapshot(
  input: Partial<Pick<MathLabExperimentSnapshot, "tab" | "geometry2d" | "geometry3d">> = {},
): MathLabExperimentSnapshot {
  return {
    version: MATH_LAB_EXPERIMENT_VERSION,
    kind: MATH_LAB_MATERIAL_TYPE,
    tab: input.tab === "3d" ? "3d" : "2d",
    geometry2d: input.geometry2d ?? EMPTY_2D,
    geometry3d: input.geometry3d ?? EMPTY_3D,
  };
}

/** 序列化为素材 content 字段保存的 JSON 文本。 */
export function serializeMathLabExperiment(snapshot: MathLabExperimentSnapshot): string {
  return JSON.stringify(snapshot);
}

function sanitizeObject<T extends GeoObject | SolidObject>(object: T): T {
  if (!object || typeof object !== "object" || typeof object.id !== "string") return object;
  const style = sanitizeGeoStyle((object as { style?: unknown }).style);
  return Object.keys(style).length > 0
    ? ({ ...object, style } as T)
    : ({ ...object, style: undefined } as T);
}

function sanitizeObjects<T extends GeoObject | SolidObject>(raw: unknown): T[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is T => Boolean(item) && typeof item === "object" && typeof (item as { id?: unknown }).id === "string")
    .map((item) => sanitizeObject(item));
}

/** 解析素材 content；非法或空内容返回 null，便于安全降级。 */
export function parseMathLabExperiment(content: unknown): MathLabExperimentSnapshot | null {
  if (typeof content !== "string" || !content.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const raw = parsed as Record<string, unknown>;
  if (raw.kind !== MATH_LAB_MATERIAL_TYPE) return null;
  const version = typeof raw.version === "number" ? raw.version : 0;
  if (version <= 0 || version > MATH_LAB_EXPERIMENT_VERSION) return null;
  const geometry2dRaw = raw.geometry2d as { objects?: unknown } | undefined;
  const geometry3dRaw = raw.geometry3d as { objects?: unknown } | undefined;
  return {
    version: MATH_LAB_EXPERIMENT_VERSION,
    kind: MATH_LAB_MATERIAL_TYPE,
    tab: raw.tab === "3d" ? "3d" : "2d",
    geometry2d: { objects: sanitizeObjects<GeoObject>(geometry2dRaw?.objects) },
    geometry3d: { objects: sanitizeObjects<SolidObject>(geometry3dRaw?.objects) },
  };
}

/** 素材卡片上展示的一句话摘要。 */
export function mathLabExperimentSummary(content: unknown): string {
  const snapshot = parseMathLabExperiment(content);
  if (!snapshot) return "数学实验素材";
  const count2d = snapshot.geometry2d.objects.length;
  const count3d = snapshot.geometry3d.objects.length;
  if (count2d === 0 && count3d === 0) return "空白数学实验素材";
  const parts: string[] = [];
  if (count2d > 0) parts.push(`平面几何 ${count2d} 个对象`);
  if (count3d > 0) parts.push(`立体几何 ${count3d} 个对象`);
  return parts.join(" · ");
}

export function isEmptyMathLabExperiment(snapshot: MathLabExperimentSnapshot): boolean {
  return snapshot.geometry2d.objects.length === 0 && snapshot.geometry3d.objects.length === 0;
}

/** 素材列表/详情里判断是否为数学实验素材。 */
export function isMathLabMaterial(material: { type?: string } | null | undefined): boolean {
  return Boolean(material && material.type === MATH_LAB_MATERIAL_TYPE);
}
