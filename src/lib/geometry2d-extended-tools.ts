import {
  addCircle,
  addMeasurement,
  addPoint,
  findGeometryObject,
  isCircle,
  isLinear,
  isPoint,
  isPolygon,
  pointById,
  type GeoDocument,
} from "./geometry2d";
import type { Tool2DClickInput, Tool2DClickResult } from "./geometry2d-tools";
import { addPointOnCurve } from "./geometry2d-constraints";
import {
  addArc2D,
  addCenter2D,
  addCircleThroughPoints2D,
  addConic2D,
  addFixedDistance2D,
  addFoot2D,
  addRegularPolygon2D,
  addSpecialLine2D,
  convexHull2D,
  transformPoint2D,
  transformShape2D,
  type Transform2DOperation,
} from "./geometry2d-extended";

const EXTENDED_TOOLS = new Set([
  "center", "foot", "fixed-distance", "angle-bisector", "perpendicular-bisector",
  "circle-three-point", "arc", "circle-compass", "semicircle", "sector",
  "regular-polygon", "ellipse", "hyperbola", "parabola", "convex-hull",
  "reflect-line", "reflect-point", "rotate", "translate", "dilate", "slope",
]);

function pending(document: GeoDocument, ids: string[], message?: string): Tool2DClickResult {
  return { document, pendingIds: ids, selectedId: ids.at(-1) ?? null, changed: false, message };
}

function created(document: GeoDocument, id: string, pointIds?: string[]): Tool2DClickResult {
  return { document, pendingIds: [], selectedId: id, changed: true, pointIds } as Tool2DClickResult & { pointIds?: string[] };
}

function pickPoint(input: Tool2DClickInput): { document: GeoDocument; id: string; changed: boolean } {
  if (input.pointId) return { document: input.document, id: input.pointId, changed: false };
  const target = findGeometryObject(input.document, input.objectId);
  const constrained = target && (isLinear(target) || isCircle(target)) ? addPointOnCurve(input.document, target.id, input.world) : null;
  const added = constrained || addPoint(input.document, input.world);
  return { document: added.document, id: added.id, changed: true };
}

function pickPoints(input: Tool2DClickInput, count: number, allowCreate: boolean): Tool2DClickResult | null {
  if (!allowCreate && !input.pointId) return null;
  const picked = allowCreate ? pickPoint(input) : { document: input.document, id: input.pointId!, changed: false };
  if (!pointById(picked.document, picked.id)) return null;
  const ids = [...input.pendingIds, picked.id];
  if (ids.length < count) {
    return { document: picked.document, pendingIds: ids, selectedId: picked.id, changed: picked.changed };
  }
  if (new Set(ids).size !== count) return pending(picked.document, input.pendingIds, "请选择不同的点");
  return { document: picked.document, pendingIds: ids, selectedId: picked.id, changed: picked.changed, ready: true } as Tool2DClickResult & { ready: boolean };
}

function parameter(input: Tool2DClickInput, fallback: number): number {
  return typeof input.parameter === "number" && Number.isFinite(input.parameter) ? input.parameter : fallback;
}

function transform(input: Tool2DClickInput, operation: Transform2DOperation): Tool2DClickResult {
  const { document, pendingIds, objectId, pointId } = input;
  if (pendingIds.length === 0) {
    const target = objectId || pointId;
    if (!target) return pending(document, [], "请先选择要变换的点或图形");
    return pending(document, [target], operation === "reflect-line" ? "再选择一条对称轴" : "再选择参考点");
  }
  const target = document.objects.find((object) => object.id === pendingIds[0]);
  if (!target) return pending(document, [], "请重新选择要变换的对象");
  if (operation === "reflect-line" && pendingIds.length === 1) {
    const line = objectId ? document.objects.find((object) => object.id === objectId) : null;
    if (!isLinear(line)) return pending(document, pendingIds, "请点击一条直线或线段作为对称轴");
    const result = isPoint(target)
      ? transformPoint2D(document, target.id, operation, [line.id])
      : transformShape2D(document, target.id, operation, [line.id]);
    return result ? created(result.document, result.id) : pending(document, [], "无法完成轴对称，请重新选择");
  }
  if (!pointId) return pending(document, pendingIds, "请点击已有点作为参考点");
  const references = [...pendingIds.slice(1), pointId];
  const required = operation === "translate" ? 2 : 1;
  if (references.length < required) return pending(document, [...pendingIds, pointId], "再选择向量的终点");
  const value = operation === "rotate" ? parameter(input, 90) * Math.PI / 180 : parameter(input, 2);
  const result = isPoint(target)
    ? transformPoint2D(document, target.id, operation, references, value)
    : transformShape2D(document, target.id, operation, references, value);
  return result ? created(result.document, result.id) : pending(document, [], "无法完成变换，请检查参考对象");
}

/** 新工具与旧工具分离分发；返回 null 时由原有点/线/圆/度量引擎继续处理。 */
export function apply2DExtendedToolClick(input: Tool2DClickInput): Tool2DClickResult | null {
  const { tool, document, objectId, pointId, pendingIds } = input;
  if (!EXTENDED_TOOLS.has(tool)) return null;

  if (tool === "center") {
    const target = objectId ? document.objects.find((object) => object.id === objectId) : null;
    if (!isCircle(target)) return pending(document, [], "请点击一个圆");
    const result = addCenter2D(document, target.id);
    return result ? created(result.document, result.id) : pending(document, [], "无法解析该圆的圆心");
  }
  if (tool === "convex-hull") {
    const result = convexHull2D(document);
    return result ? created(result.document, result.id) : pending(document, [], "至少需要三个不共线的已有点");
  }
  if (tool === "slope") {
    const target = objectId ? document.objects.find((object) => object.id === objectId) : null;
    if (!isLinear(target)) return pending(document, [], "请点击一条直线或线段");
    const added = addMeasurement(document, "slope", [target.id]);
    return created(added.document, added.id);
  }
  if (tool === "angle-bisector" && pendingIds.length === 0 && objectId && !pointId) {
    return pending(document, [], "请从角的一边上的点开始选择");
  }
  if (tool === "foot") {
    const point = pendingIds.find((id) => isPoint(document.objects.find((object) => object.id === id)));
    const line = pendingIds.find((id) => isLinear(document.objects.find((object) => object.id === id)));
    if (!point && pointId) return pending(document, [...pendingIds, pointId], "再点击一条线");
    if (!line && objectId && isLinear(document.objects.find((object) => object.id === objectId))) {
      if (!point) return pending(document, [...pendingIds, objectId], "再点击一个点");
      const result = addFoot2D(document, point, objectId);
      return result ? created(result.document, result.id) : pending(document, [], "无法生成垂足");
    }
    if (point && line) {
      const result = addFoot2D(document, point, line);
      return result ? created(result.document, result.id) : pending(document, [], "无法生成垂足");
    }
    return pending(document, pendingIds, "请依次点击一个已有点和一条线");
  }
  if (["reflect-line", "reflect-point", "rotate", "translate", "dilate"].includes(tool)) {
    return transform(input, tool as Transform2DOperation);
  }

  const allowCreate = ["fixed-distance", "circle-three-point", "arc", "circle-compass", "semicircle", "sector", "regular-polygon", "ellipse", "hyperbola", "parabola"].includes(tool);
  const required = tool === "fixed-distance" || tool === "perpendicular-bisector" || tool === "regular-polygon" || tool === "semicircle" ? 2 : 3;
  const picked = pickPoints(input, required, allowCreate || tool === "angle-bisector");
  if (!picked) return pending(document, pendingIds, "请选择已有点");
  const ids = picked.pendingIds;
  if (ids.length < required) return picked;
  let result = null;
  if (tool === "fixed-distance") result = addFixedDistance2D(picked.document, ids[0], ids[1], parameter(input, 3));
  if (tool === "perpendicular-bisector") result = addSpecialLine2D(picked.document, "perpendicular-bisector", ids);
  if (tool === "angle-bisector") result = addSpecialLine2D(picked.document, "angle-bisector", ids);
  if (tool === "circle-three-point") result = addCircleThroughPoints2D(picked.document, ids);
  if (tool === "regular-polygon") result = addRegularPolygon2D(picked.document, ids[0], ids[1], parameter(input, 6));
  if (tool === "arc") result = addArc2D(picked.document, ids as [string, string, string]);
  if (tool === "sector") {
    const arc = addArc2D(picked.document, ids as [string, string, string]);
    if (arc) result = { ...arc, document: { objects: arc.document.objects.map((object) => object.id === arc.id ? { ...object, style: { ...object.style, fillOpacity: 0.18 } } : object) } };
  }
  if (tool === "circle-compass") {
    const first = pointById(picked.document, ids[0]);
    const second = pointById(picked.document, ids[1]);
    const center = pointById(picked.document, ids[2]);
    if (first && second && center) {
      const radius = Math.hypot(second.x - first.x, second.y - first.y);
      const direction = { x: second.x - first.x, y: second.y - first.y };
      const length = Math.hypot(direction.x, direction.y) || 1;
      const added = addPoint(picked.document, { x: center.x + direction.x / length * radius, y: center.y + direction.y / length * radius });
      const circle = addCircle(added.document, ids[2], added.id);
      result = { document: circle.document, id: circle.id };
    }
  }
  if (tool === "semicircle") {
    const first = pointById(picked.document, ids[0]);
    const second = pointById(picked.document, ids[1]);
    if (first && second) {
      const center = addPoint(picked.document, { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 });
      result = addArc2D(center.document, [center.id, ids[0], ids[1]]);
    }
  }
  if (tool === "ellipse" || tool === "hyperbola" || tool === "parabola") result = addConic2D(picked.document, tool, ids);
  if (!result) return { ...picked, pendingIds: [], changed: picked.changed, message: "构造条件不成立，请检查是否共线、重合或焦点距离不合适" };
  return { ...created(result.document, result.id), changed: true };
}

export function isAreaTool2D(tool: string): boolean {
  return tool === "sector";
}

export function isShapeTarget2D(document: GeoDocument, id: string): boolean {
  const target = document.objects.find((object) => object.id === id);
  return Boolean(target && (isLinear(target) || isPolygon(target) || isCircle(target)));
}
