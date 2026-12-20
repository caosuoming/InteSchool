import {
  addEdge3,
  addFace3,
  addMeasure3,
  addMidpoint3,
  addPoint3,
  isEdge3D,
  isFace3D,
  isMeasure3D,
  isPoint3D,
  solidPoints,
  type SolidDocument,
  type SolidObject,
  type Vec3,
} from "./geometry3d";

export type Tool3D =
  | "move"
  | "point"
  | "edge"
  | "face"
  | "midpoint"
  | "distance"
  | "angle"
  | "area"
  | "volume";

export interface Tool3DClickInput {
  document: SolidDocument;
  tool: Tool3D;
  pendingIds: string[];
  pointId: string | null;
  objectId: string | null;
  selectedId?: string | null;
  world: Vec3;
}

export interface Tool3DClickResult {
  document: SolidDocument;
  pendingIds: string[];
  selectedId: string | null;
  message?: string;
  changed: boolean;
}

function movePending(
  document: SolidDocument,
  pendingIds: string[],
  selectedId: string | null,
  message?: string,
): Tool3DClickResult {
  return { document, pendingIds, selectedId, message, changed: false };
}

function finish(
  document: SolidDocument,
  id: string,
): Tool3DClickResult {
  return { document, pendingIds: [], selectedId: id, changed: true };
}

function objectById(document: SolidDocument, id: string | null): SolidObject | null {
  if (!id) return null;
  return document.objects.find((object) => object.id === id) || null;
}

export function apply3DToolClick(input: Tool3DClickInput): Tool3DClickResult {
  const { tool, pendingIds, pointId, objectId, world } = input;
  let document = input.document;

  if (tool === "move") {
    return { document, pendingIds: [], selectedId: objectId || pointId, changed: false };
  }

  if (tool === "point") {
    const added = addPoint3(document, world);
    return finish(added.document, added.id);
  }

  if (tool === "edge") {
    let point = pointId;
    let changed = false;
    if (!point) {
      const added = addPoint3(document, world);
      document = added.document;
      point = added.id;
      changed = true;
    }
    if (pendingIds.length === 0) {
      return { document, pendingIds: [point], selectedId: point, changed };
    }
    if (pendingIds[0] === point) {
      return movePending(document, pendingIds, point, "请选择另一个顶点");
    }
    const added = addEdge3(document, pendingIds[0], point);
    return finish(added.document, added.id);
  }

  if (tool === "face") {
    let point = pointId;
    let changed = false;
    if (!point) {
      const added = addPoint3(document, world);
      document = added.document;
      point = added.id;
      changed = true;
    }
    if (pendingIds.includes(point)) {
      return {
        document,
        pendingIds,
        selectedId: point,
        changed,
        message: "该顶点已选择，点击“完成面”生成多边形面",
      };
    }
    return {
      document,
      pendingIds: [...pendingIds, point],
      selectedId: point,
      changed,
      message: pendingIds.length + 1 >= 3 ? "点击“完成面”生成多边形面" : "继续选择顶点",
    };
  }

  if (tool === "midpoint") {
    const point = objectById(document, pointId);
    if (!point || !isPoint3D(point)) {
      return movePending(document, pendingIds, input.selectedId ?? null, "请依次点击两个已有点");
    }
    if (pendingIds.length === 0) return movePending(document, [point.id], point.id);
    if (pendingIds[0] === point.id) {
      return movePending(document, pendingIds, point.id, "请选择两个不同的点");
    }
    const added = addMidpoint3(document, pendingIds[0], point.id);
    return finish(added.document, added.id);
  }

  if (tool === "distance") {
    const point = objectById(document, pointId);
    if (!point || !isPoint3D(point)) {
      return movePending(document, pendingIds, input.selectedId ?? null, "请依次点击两个已有点");
    }
    if (pendingIds.length === 0) return movePending(document, [point.id], point.id);
    const added = addMeasure3(document, "distance3d", [pendingIds[0], point.id]);
    return finish(added.document, added.id);
  }

  if (tool === "angle") {
    const point = objectById(document, pointId);
    if (!point || !isPoint3D(point)) {
      return movePending(document, pendingIds, input.selectedId ?? null, "请依次点击三个已有点");
    }
    const next = [...pendingIds, point.id];
    if (next.length < 3) return movePending(document, next, point.id);
    if (new Set(next).size < 3) return movePending(document, pendingIds, point.id, "请选择不同的点");
    const added = addMeasure3(document, "angle3d", next);
    return finish(added.document, added.id);
  }

  if (tool === "area") {
    const target = objectById(document, objectId);
    if (target && isFace3D(target)) {
      const added = addMeasure3(document, "area3d", [target.id]);
      return finish(added.document, added.id);
    }
    let changed = false;
    let pickedPointId: string | null = null;
    const candidate = objectById(document, pointId || objectId);
    if (candidate && isPoint3D(candidate)) {
      pickedPointId = candidate.id;
    } else if (!objectId) {
      const created = addPoint3(document, world);
      document = created.document;
      pickedPointId = created.id;
      changed = true;
    }
    if (!pickedPointId) {
      return {
        document,
        pendingIds,
        selectedId: input.selectedId ?? null,
        changed,
        message: "请点击已有的面、顶点，或在空白处创建顶点",
      };
    }
    if (pendingIds.includes(pickedPointId)) {
      return {
        document,
        pendingIds,
        selectedId: pickedPointId,
        changed,
        message: "该顶点已选择，点击“完成面”生成多边形面并度量面积",
      };
    }
    const next = [...pendingIds, pickedPointId];
    if (next.length < 3) {
      return {
        document,
        pendingIds: next,
        selectedId: pickedPointId,
        changed,
        message: `已选择 ${next.length} 个顶点，还需 ${3 - next.length} 个`,
      };
    }
    const face = addFace3(document, next);
    const added = addMeasure3(face.document, "area3d", [face.id]);
    return finish(added.document, added.id);
  }

  if (objectId) {
    const target = objectById(document, objectId);
    if (target && isFace3D(target)) {
      const added = addMeasure3(document, "volume3d", [target.id]);
      return finish(added.document, added.id);
    }
  }
  let changed = false;
  let pickedPoint = objectId || pointId;
  const pickedObject = objectById(document, pickedPoint);
  if (pickedObject && !isPoint3D(pickedObject)) {
    return movePending(document, pendingIds, input.selectedId ?? null, "请点击顶点或已有的面");
  }
  if (!pickedObject) {
    const created = addPoint3(document, world);
    document = created.document;
    pickedPoint = created.id;
    changed = true;
  }
  if (!pickedPoint) {
    return movePending(document, pendingIds, input.selectedId ?? null, "请点击已有的面，或依次点击四个顶点");
  }
  if (pendingIds.includes(pickedPoint)) {
    return { document, pendingIds, selectedId: pickedPoint, changed, message: "该顶点已选择，继续点击其他顶点或“计算体积”" };
  }
  const next = [...pendingIds, pickedPoint];
  if (next.length < 4) {
    return {
      document,
      pendingIds: next,
      selectedId: pickedPoint,
      changed,
      message: `已选择 ${next.length} 个顶点，还需 ${4 - next.length} 个`,
    };
  }
  if (new Set(next.slice(0, 4)).size < 4) {
    return { document, pendingIds, selectedId: pickedPoint, changed, message: "请选择不同的顶点" };
  }
  const added = addMeasure3(document, "volume3d", next.slice(0, 4));
  return finish(added.document, added.id);
}

export function finishFace3D(
  document: SolidDocument,
  pendingIds: string[],
): Tool3DClickResult {
  if (pendingIds.length < 3) {
    return {
      document,
      pendingIds,
      selectedId: pendingIds[pendingIds.length - 1] || null,
      changed: false,
      message: "至少需要 3 个顶点",
    };
  }
  const added = addFace3(document, pendingIds);
  return finish(added.document, added.id);
}

export function finishVolume3D(
  document: SolidDocument,
  pendingIds: string[],
): Tool3DClickResult {
  if (pendingIds.length < 4) {
    return {
      document,
      pendingIds,
      selectedId: pendingIds[pendingIds.length - 1] || null,
      changed: false,
      message: "至少需要 4 个顶点或一个面",
    };
  }
  const added = addMeasure3(document, "volume3d", pendingIds.slice(0, 4));
  return finish(added.document, added.id);
}

export function isSolidSelectable(object: SolidObject | null): boolean {
  if (!object) return false;
  return isPoint3D(object) || isEdge3D(object) || isFace3D(object) || isMeasure3D(object);
}

export const TOOL3D_LABELS: Record<Tool3D, string> = {
  move: "移动/旋转",
  point: "顶点",
  edge: "棱",
  face: "面",
  midpoint: "中点",
  distance: "度量距离",
  angle: "度量角度",
  area: "度量面积",
  volume: "度量体积",
};

export const TOOL3D_HINTS: Record<Tool3D, string> = {
  move: "拖动空白处旋转视图，拖动顶点改变形状，点击对象可选中",
  point: "在三维空间的基准平面上点击创建顶点",
  edge: "依次点击两个顶点创建棱",
  face: "依次选择至少三个顶点，然后点击“完成面”",
  midpoint: "依次点击两个已有点，生成其中点",
  distance: "依次点击两个已有点，度量空间距离",
  angle: "依次点击三个已有点，第二个点为顶点",
  area: "点击已有的面，或选择至少三个顶点后生成面并度量面积",
  volume: "点击已有的面，或依次点击四个顶点组成四面体",
};

export function measureAnchorLabel(object: SolidDocument, target: SolidObject): string {
  if (isFace3D(target)) {
    const points = solidPoints(object, target);
    return `${points.length} 边形面`;
  }
  return target.label;
}
