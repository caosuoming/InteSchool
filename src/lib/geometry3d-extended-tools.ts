import {
  addPoint3,
  isEdge3D,
  isFace3D,
  isPoint3D,
  type SolidDocument,
} from "./geometry3d";
import type { Tool3DClickInput, Tool3DClickResult } from "./geometry3d-tools";
import { buildMathModel } from "./math-lab-models";
import {
  addNet3D,
  addPlaneIntersection3D,
  addRevolutionSurface3D,
  addParametricSurface3D,
  addRuledSurface3D,
  addSpatialCircle3D,
  addSpatialLine3D,
  addSpatialPlane3D,
  addSpatialVector3D,
  addSphere3D,
  extrudeFace3D,
  transformSpatialPoint3D,
  type Transform3DOperation,
} from "./geometry3d-extended";

const TOOLS = new Set([
  "line", "ray", "perpendicular", "parallel", "angle-bisector", "vector", "common-perpendicular",
  "plane-point-line", "parallel-plane", "perpendicular-plane", "perpendicular-bisector-plane",
  "sphere", "sphere-four-point", "sphere-center-point", "sphere-inscribed",
  "circle-center-axis", "circle-three-point", "arc", "sector",
  "extrude", "regular-polyhedron", "net", "parametric-surface", "surface-of-revolution", "ruled-surface", "surface-intersection",
  "reflect-plane", "rotate-axis", "translate", "dilate", "project",
]);

function pending(document: SolidDocument, ids: string[], message?: string): Tool3DClickResult {
  return { document, pendingIds: ids, selectedId: ids.at(-1) ?? null, changed: false, message };
}

function created(document: SolidDocument, id: string, message?: string): Tool3DClickResult {
  return { document, pendingIds: [], selectedId: id, changed: true, message };
}

function target(document: SolidDocument, id: string | null) {
  return id ? document.objects.find((object) => object.id === id) ?? null : null;
}

function pickPoint(input: Tool3DClickInput, create: boolean) {
  if (input.pointId && isPoint3D(target(input.document, input.pointId))) return { document: input.document, id: input.pointId, changed: false };
  if (!create || input.objectId) return null;
  const added = addPoint3(input.document, input.world);
  return { document: added.document, id: added.id, changed: true };
}

function pickPoints(input: Tool3DClickInput, count: number, create = false): Tool3DClickResult | null {
  const point = pickPoint(input, create);
  if (!point) return null;
  const ids = [...input.pendingIds, point.id];
  if (ids.length < count) return { document: point.document, pendingIds: ids, selectedId: point.id, changed: point.changed };
  if (new Set(ids).size < count) return { ...pending(point.document, input.pendingIds, "请选择不同的点"), changed: point.changed };
  return { document: point.document, pendingIds: ids, selectedId: point.id, changed: point.changed };
}

function reference(input: Tool3DClickInput, kind: "edge" | "face"): string | null {
  const object = target(input.document, input.objectId);
  return kind === "edge" && isEdge3D(object) || kind === "face" && isFace3D(object) ? object.id : null;
}

function parameter(input: Tool3DClickInput, fallback: number): number {
  return typeof input.parameter === "number" && Number.isFinite(input.parameter) ? input.parameter : fallback;
}

export function apply3DExtendedToolClick(input: Tool3DClickInput): Tool3DClickResult | null {
  const { document, tool, pendingIds, objectId, pointId } = input;
  if (!TOOLS.has(tool)) return null;
  if (tool === "parametric-surface") {
    const result = addParametricSurface3D(document, input.expression);
    return created(result.document, result.id, "已创建参数曲面，可在工具栏修改 z=f(x,y)");
  }
  if (["line", "ray", "vector"].includes(tool)) {
    const picked = pickPoints(input, 2, true);
    if (!picked) return pending(document, pendingIds, "请选择两个不同的空间点");
    if (picked.pendingIds.length < 2) return picked;
    const result = tool === "vector"
      ? addSpatialVector3D(picked.document, ...picked.pendingIds as [string, string])
      : addSpatialLine3D(picked.document, tool === "line" ? "line" : "ray", picked.pendingIds);
    return result ? created(result.document, result.id) : { ...picked, pendingIds: [], message: "两个点不能重合" };
  }
  if (["angle-bisector", "circle-three-point", "arc", "sector"].includes(tool)) {
    const picked = pickPoints(input, 3, true);
    if (!picked) return pending(document, pendingIds, tool === "angle-bisector" ? "依次选择三个点，第二个点为顶点" : "依次选择三个不共线的点");
    if (picked.pendingIds.length < 3) return picked;
    const result = tool === "angle-bisector"
      ? addSpatialLine3D(picked.document, "angle-bisector", picked.pendingIds)
      : addSpatialCircle3D(picked.document, tool === "circle-three-point" ? "three-point" : tool === "arc" ? "arc" : "sector", picked.pendingIds);
    return result ? created(result.document, result.id) : { ...picked, pendingIds: [], message: "所选点不能共线或重合" };
  }
  if (["sphere", "sphere-four-point", "sphere-center-point", "sphere-inscribed"].includes(tool)) {
    const kind = tool === "sphere" ? "center-radius" : tool === "sphere-four-point" ? "four-point" : tool === "sphere-center-point" ? "center-point" : "inscribed";
    const count = kind === "center-radius" ? 1 : kind === "center-point" ? 2 : 4;
    const picked = pickPoints(input, count, true);
    if (!picked) return pending(document, pendingIds, kind === "center-radius" ? "请选择或创建球心" : "请选择球上的点");
    if (picked.pendingIds.length < count) return picked;
    const result = addSphere3D(picked.document, kind, picked.pendingIds, parameter(input, 2));
    return result ? created(result.document, result.id) : { ...picked, pendingIds: [], message: "四点不能共面或重合" };
  }
  if (tool === "perpendicular-bisector-plane") {
    const picked = pickPoints(input, 2, true);
    if (!picked) return pending(document, pendingIds, "请选择线段的两个端点");
    if (picked.pendingIds.length < 2) return picked;
    const result = addSpatialPlane3D(picked.document, "perpendicular-bisector", picked.pendingIds);
    return result ? created(result.document, result.id) : { ...picked, pendingIds: [], message: "两个点不能重合" };
  }
  if (["perpendicular", "parallel"].includes(tool)) {
    const existingPoint = pendingIds.find((id) => isPoint3D(target(document, id)));
    const existingEdge = pendingIds.find((id) => isEdge3D(target(document, id)));
    const point = (tool === "perpendicular" || !existingPoint) && pointId ? pointId : null;
    const edge = !existingEdge ? reference(input, "edge") : null;
    const next = [...pendingIds];
    if (point && !next.includes(point)) next.push(point);
    if (edge && !next.includes(edge)) next.push(edge);
    const through = next.find((id) => isPoint3D(target(document, id)));
    const base = next.find((id) => isEdge3D(target(document, id)));
    if (!through || !base) return pending(document, next, !through ? "再选择直线外一点" : "再选择一条基准空间线");
    if (tool === "parallel") {
      const result = addSpatialLine3D(document, "parallel", [through, through], base);
      return result ? created(result.document, result.id) : pending(document, [], "无法构造空间平行线");
    }
    const referencePoint = next.filter((id) => isPoint3D(target(document, id))).at(-1);
    if (next.filter((id) => isPoint3D(target(document, id))).length < 2) return pending(document, next, "再选择一个方向参考点");
    const result = addSpatialLine3D(document, "perpendicular", [through, referencePoint!], base);
    return result ? created(result.document, result.id) : pending(document, [], "参考点不能在基准线上");
  }
  if (tool === "common-perpendicular") {
    const edgeId = reference(input, "edge");
    if (!edgeId || pendingIds.includes(edgeId)) return pending(document, pendingIds, "请依次选择两条不重合的空间线");
    if (pendingIds.length === 0) return pending(document, [edgeId], "再选择第二条空间线");
    const result = addSpatialLine3D(document, "common-perpendicular", [pendingIds[0], edgeId]);
    return result ? created(result.document, result.id) : pending(document, [], "平行线没有唯一公垂线方向");
  }
  if (["plane-point-line", "parallel-plane", "perpendicular-plane"].includes(tool)) {
    const existingPoint = pendingIds.find((id) => isPoint3D(target(document, id)));
    const existingReference = pendingIds.find((id) => tool === "plane-point-line" ? isEdge3D(target(document, id)) : isFace3D(target(document, id)));
    if (!existingPoint && pointId) return pending(document, [pointId], tool === "plane-point-line" ? "再选择一条空间线" : "再选择一个基准平面");
    const refId = existingReference ?? reference(input, tool === "plane-point-line" ? "edge" : "face");
    if (!refId) return pending(document, pendingIds, tool === "plane-point-line" ? "请选择一条空间线" : "请选择一个基准平面");
    if (!existingPoint) return pending(document, [...pendingIds, refId], "再选择一个点");
    const kind = tool === "plane-point-line" ? "point-line" : tool === "parallel-plane" ? "parallel" : "perpendicular";
    const result = addSpatialPlane3D(document, kind, [existingPoint, refId]);
    return result ? created(result.document, result.id) : pending(document, [], "无法构造平面，请确保点不在基准线上");
  }
  if (tool === "circle-center-axis") {
    const existingPoint = pendingIds.find((id) => isPoint3D(target(document, id)));
    const existingEdge = pendingIds.find((id) => isEdge3D(target(document, id)));
    if (!existingPoint && pointId) return pending(document, [pointId], "再选择一条轴线");
    const edgeId = existingEdge ?? reference(input, "edge");
    if (!edgeId) return pending(document, pendingIds, "再选择一条轴线");
    if (!existingPoint) return pending(document, [edgeId], "再选择圆心");
    const sample = pendingIds.find((id) => isPoint3D(target(document, id)) && id !== existingPoint) || (pointId !== existingPoint ? pointId : null);
    if (!sample) return pending(document, [...pendingIds, edgeId], "再选择圆上一点");
    const result = addSpatialCircle3D(document, "center-axis", [existingPoint, edgeId, sample]);
    return result ? created(result.document, result.id) : pending(document, [], "圆上点不能在轴线上");
  }
  if (tool === "ruled-surface" || tool === "surface-intersection" || tool === "surface-of-revolution") {
    const kind = tool === "ruled-surface" || tool === "surface-of-revolution" ? "edge" : "face";
    const id = tool === "surface-of-revolution" && pendingIds.length === 0 && input.objectId && target(document, input.objectId)?.type === "circle3d" ? input.objectId : reference(input, kind);
    if (!id || pendingIds.includes(id)) return pending(document, pendingIds, tool === "ruled-surface" ? "依次选择两条空间线" : tool === "surface-of-revolution" ? "依次选择空间圆和轴线" : "依次选择两个面");
    if (pendingIds.length === 0) return pending(document, [id], "再选择第二个对象");
    if (tool === "surface-intersection") {
      const result = addPlaneIntersection3D(document, pendingIds[0], id);
      return result ? created(result.document, result.id, "已创建两平面的交线") : pending(document, [], "平行平面没有交线");
    }
    if (tool === "surface-of-revolution") {
      const result = addRevolutionSurface3D(document, pendingIds[0], id);
      return result ? created(result.document, result.id, "已创建旋转曲面") : pending(document, [], "请先选择空间圆，再选择旋转轴");
    }
    const result = addRuledSurface3D(document, pendingIds[0], id);
    return result ? created(result.document, result.id) : pending(document, [], "无法创建直纹面");
  }
  if (["extrude", "net"].includes(tool)) {
    const faceId = pendingIds[0] ?? reference(input, "face");
    if (!faceId) return pending(document, [], "请先选择一个已有面");
    if (tool === "net") {
      const result = addNet3D(document, faceId);
      return result ? created(result.document, result.id, "已在面的一侧生成展开图") : pending(document, [], "目前支持三角形或四边形面的展开");
    }
    if (!pointId || isFace3D(target(document, objectId)) && !pointId) return pending(document, [faceId], "再选择或创建顶点；按住 Shift 点击可拉伸成棱锥");
    const result = extrudeFace3D(document, faceId, pointId, Boolean(input.pyramid));
    return result ? created(result.document, result.id, input.pyramid ? "已拉伸成棱锥" : "已拉伸成棱柱") : pending(document, [], "目标点不能与底面中心重合");
  }
  if (["reflect-plane", "rotate-axis", "translate", "dilate", "project"].includes(tool)) {
    if (pendingIds.length === 0) {
      if (!pointId) return pending(document, [], "请先选择要变换的空间点");
      return pending(document, [pointId], tool === "translate" ? "再依次选择向量起点和终点" : tool === "dilate" ? "再选择位似中心" : tool === "rotate-axis" ? "再选择旋转轴" : "再选择参考平面");
    }
    const sourceId = pendingIds[0];
    if (tool === "translate") {
      if (!pointId || pointId === sourceId) return pending(document, pendingIds, "请选择向量起点");
      if (pendingIds.length < 2) return pending(document, [...pendingIds, pointId], "再选择向量终点");
      const result = transformSpatialPoint3D(document, sourceId, tool as Transform3DOperation, [pendingIds[1], pointId]);
      return result ? created(result.document, result.id) : pending(document, [], "无法完成平移");
    }
    if (tool === "dilate") {
      if (!pointId || pointId === sourceId) return pending(document, pendingIds, "请选择位似中心");
      const result = transformSpatialPoint3D(document, sourceId, tool, [pointId], parameter(input, 2));
      return result ? created(result.document, result.id) : pending(document, [], "无法完成位似");
    }
    const refId = reference(input, tool === "rotate-axis" ? "edge" : "face");
    if (!refId) return pending(document, pendingIds, tool === "rotate-axis" ? "请选择旋转轴" : "请选择参考平面");
    const operation = tool as Transform3DOperation;
    const result = transformSpatialPoint3D(document, sourceId, operation, [refId], parameter(input, 90));
    return result ? created(result.document, result.id) : pending(document, [], "无法完成空间变换");
  }
  if (tool === "regular-polyhedron") {
    const result = buildMathModel("tetrahedron", document);
    return created(result.document, result.pointIds[0], "已添加正四面体");
  }
  return pending(document, []);
}
