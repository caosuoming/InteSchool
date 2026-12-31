import {
  addCircle,
  addVectors,
  addDerivedLinear,
  addIntersectionPoint,
  addLinear,
  addMeasurement,
  addMidpoint,
  addPoint,
  addPolygon,
  distance,
  distanceToLine,
  distanceToSegment,
  functionSamples,
  isCircle,
  isConic,
  resolveArcGeometry,
  isLinear,
  isPoint,
  isPolygon,
  linearBounds,
  pointById,
  polygonPoints,
  resolveCircleGeometry,
  resolveLinearGeometry,
  rotateVector,
  scaleVector,
  worldToScreen,
  type GeoDocument,
  type GeoObject,
  type Vec2,
  type ViewTransform,
} from "./geometry2d";
import { apply2DExtendedToolClick } from "./geometry2d-extended-tools";
import { conicSamples2D, resolveConic2D } from "./geometry2d-extended";
import { addPointOnCurve, snapPoints2D } from "./geometry2d-constraints";

export type Tool2D =
  | "move"
  | "point"
  | "segment"
  | "line"
  | "ray"
  | "polygon"
  | "circle"
  | "midpoint"
  | "intersection"
  | "perpendicular"
  | "parallel"
  | "length"
  | "angle"
  | "area"
  | "center"
  | "foot"
  | "fixed-distance"
  | "angle-bisector"
  | "perpendicular-bisector"
  | "circle-three-point"
  | "arc"
  | "circle-compass"
  | "semicircle"
  | "sector"
  | "regular-polygon"
  | "ellipse"
  | "hyperbola"
  | "parabola"
  | "convex-hull"
  | "reflect-line"
  | "reflect-point"
  | "rotate"
  | "translate"
  | "dilate"
  | "slope"
  | "snap";

export interface Tool2DClickInput {
  document: GeoDocument;
  tool: Tool2D;
  world: Vec2;
  screen: Vec2;
  transform: ViewTransform;
  viewport: { width: number; height: number };
  pendingIds: string[];
  hitId: string | null;
  pointId: string | null;
  objectId: string | null;
  selectedId?: string | null;
  /** 正多边形边数、定长、旋转角度（度）或位似比例。 */
  parameter?: number;
}

export interface Tool2DClickResult {
  document: GeoDocument;
  pendingIds: string[];
  selectedId: string | null;
  message?: string;
  changed?: boolean;
}

const POINT_HIT_RADIUS = 14;
const OBJECT_HIT_RADIUS = 9;

function pointScreenDistance(document: GeoDocument, pointId: string, screen: Vec2, transform: ViewTransform): number {
  const point = pointById(document, pointId);
  if (!point) return Number.POSITIVE_INFINITY;
  return distance(worldToScreen(point, transform), screen);
}

export function nearestPoint2D(
  document: GeoDocument,
  screen: Vec2,
  transform: ViewTransform,
  radius = POINT_HIT_RADIUS,
): string | null {
  let bestId: string | null = null;
  let bestDistance = radius;
  for (const object of document.objects) {
    if (!isPoint(object) || !object.visible) continue;
    const value = pointScreenDistance(document, object.id, screen, transform);
    if (value <= bestDistance) {
      bestDistance = value;
      bestId = object.id;
    }
  }
  return bestId;
}

export function pointInScreenPolygon(point: Vec2, polygon: Vec2[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const current = polygon[index];
    const last = polygon[previous];
    const intersects = (current.y > point.y) !== (last.y > point.y)
      && point.x < ((last.x - current.x) * (point.y - current.y)) / (last.y - current.y || 1e-9) + current.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function objectHitDistance2D(
  document: GeoDocument,
  object: GeoObject,
  screen: Vec2,
  transform: ViewTransform,
  viewport: { width: number; height: number },
): number | null {
  if (!object.visible) return null;
  if (isPoint(object)) {
    const coordinates = pointById(document, object.id);
    if (!coordinates) return null;
    const value = distance(worldToScreen(coordinates, transform), screen);
    return value <= POINT_HIT_RADIUS ? value : null;
  }
  if (isLinear(object)) {
    const bounds = linearBounds(document, object, viewport, transform);
    const geometry = resolveLinearGeometry(document, object.id);
    if (!bounds || !geometry) return null;
    if (object.kind === "two-point") {
      const start = { x: bounds.x1, y: bounds.y1 };
      const end = { x: bounds.x2, y: bounds.y2 };
      if (object.type === "line") {
        const direction = geometry.direction.x !== 0 || geometry.direction.y !== 0
          ? { x: geometry.direction.x, y: -geometry.direction.y }
          : { x: 1, y: 0 };
        const lineDistance = distanceToLine(screen, {
          origin: worldToScreen(geometry.origin, transform),
          direction,
        });
        return lineDistance <= OBJECT_HIT_RADIUS ? lineDistance : null;
      }
      if (object.type === "ray") {
        const delta = { x: end.x - start.x, y: end.y - start.y };
        const length = Math.hypot(delta.x, delta.y) || 1;
        const unit = { x: delta.x / length, y: delta.y / length };
        const t = (screen.x - start.x) * unit.x + (screen.y - start.y) * unit.y;
        if (t < -OBJECT_HIT_RADIUS) return null;
        const projected = { x: start.x + unit.x * Math.max(t, 0), y: start.y + unit.y * Math.max(t, 0) };
        const value = distance(screen, projected);
        return value <= OBJECT_HIT_RADIUS ? value : null;
      }
      const value = distanceToSegment(screen, start, end);
      return value <= OBJECT_HIT_RADIUS ? value : null;
    }
    const origin = worldToScreen(geometry.origin, transform);
    const lineDistance = distanceToLine(screen, {
      origin,
      direction: { x: geometry.direction.x, y: -geometry.direction.y },
    });
    return lineDistance <= OBJECT_HIT_RADIUS ? lineDistance : null;
  }
  if (isCircle(object)) {
    const circle = resolveCircleGeometry(document, object.id);
    if (!circle) return null;
    const center = worldToScreen(circle.center, transform);
    const radius = circle.radius * transform.scale;
    const value = Math.abs(distance(screen, center) - radius);
    return value <= OBJECT_HIT_RADIUS ? value : null;
  }
  if (object.type === "arc") {
    const arc = resolveArcGeometry(document, object);
    if (!arc) return null;
    const center = worldToScreen(arc.center, transform);
    const radius = arc.radius * transform.scale;
    let angle = Math.atan2(transform.originY - screen.y - arc.center.y * transform.scale, screen.x - center.x);
    while (angle < arc.start) angle += Math.PI * 2;
    if (angle > arc.end) return null;
    const value = Math.abs(distance(screen, center) - radius);
    return value <= OBJECT_HIT_RADIUS ? value : null;
  }
  if (isConic(object)) {
    let best: number | null = null;
    for (const segment of conicSamples2D(document, object)) {
      const projected = segment.map((point) => worldToScreen(point, transform));
      for (let index = 1; index < projected.length; index += 1) {
        const hit = distanceToSegment(screen, projected[index - 1], projected[index]);
        if (hit <= OBJECT_HIT_RADIUS && (best === null || hit < best)) best = hit;
      }
    }
    return best;
  }
  if (isPolygon(object)) {
    const points = polygonPoints(document, object).map((point) => worldToScreen(point, transform));
    if (points.length < 3) return null;
    let edgeDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < points.length; index += 1) {
      edgeDistance = Math.min(
        edgeDistance,
        distanceToSegment(screen, points[index], points[(index + 1) % points.length]),
      );
    }
    if (edgeDistance <= OBJECT_HIT_RADIUS) return edgeDistance;
    if (pointInScreenPolygon(screen, points)) return OBJECT_HIT_RADIUS + 1;
    return null;
  }
  if (object.type === "function") {
    const visible = screenToWorldViewport(transform, viewport);
    const segments = functionSamples(object, visible.left, visible.right, 160);
    let best: number | null = null;
    for (const segment of segments) {
      const projected = segment.map((point) => worldToScreen(point, transform));
      for (let index = 1; index < projected.length; index += 1) {
        const hit = distanceToSegment(screen, projected[index - 1], projected[index]);
        if (hit <= OBJECT_HIT_RADIUS && (best === null || hit < best)) best = hit;
      }
    }
    return best;
  }
  const anchor = measurementAnchor2D(document, object);
  if (anchor) {
    const hit = distance(worldToScreen(anchor, transform), screen);
    return hit <= POINT_HIT_RADIUS + 2 ? hit : null;
  }
  return null;
}

function screenToWorldViewport(
  transform: ViewTransform,
  viewport: { width: number; height: number },
): { left: number; right: number; bottom: number; top: number } {
  return {
    left: (0 - transform.originX) / transform.scale,
    right: (viewport.width - transform.originX) / transform.scale,
    bottom: (transform.originY - viewport.height) / transform.scale,
    top: transform.originY / transform.scale,
  };
}

export function hitTest2D(
  document: GeoDocument,
  screen: Vec2,
  transform: ViewTransform,
  viewport: { width: number; height: number },
): string | null {
  let bestId: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const object of document.objects) {
    const value = objectHitDistance2D(document, object, screen, transform, viewport);
    if (value === null) continue;
    const priority = isPoint(object) ? value - 20 : value;
    if (priority < bestDistance) {
      bestDistance = priority;
      bestId = object.id;
    }
  }
  return bestId;
}

export function nonPointHit2D(
  document: GeoDocument,
  screen: Vec2,
  transform: ViewTransform,
  viewport: { width: number; height: number },
): string | null {
  let bestId: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const object of document.objects) {
    if (isPoint(object)) continue;
    const value = objectHitDistance2D(document, object, screen, transform, viewport);
    if (value === null || value >= bestDistance) continue;
    bestDistance = value;
    bestId = object.id;
  }
  return bestId;
}

function resolveConicAnchor(document: GeoDocument, object: Extract<GeoObject, { type: "conic" }>): Vec2 | null {
  const geometry = resolveConic2D(document, object);
  if (!geometry) return null;
  return addVectors(geometry.center, rotateVector({ x: geometry.a, y: 0 }, geometry.rotation));
}

export function measurementAnchor2D(
  document: GeoDocument,
  object: GeoObject,
): Vec2 | null {
  if (object.type === "arc") {
    const arc = resolveArcGeometry(document, object);
    if (!arc) return null;
    const angle = (arc.start + arc.end) / 2;
    return { x: arc.center.x + Math.cos(angle) * arc.radius * 0.65, y: arc.center.y + Math.sin(angle) * arc.radius * 0.65 };
  }
  if (isConic(object)) return resolveConicAnchor(document, object);
  if (object.type === "length") {
    const first = pointById(document, object.parents[0]);
    const second = pointById(document, object.parents[1]);
    if (!first || !second) return null;
    return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
  }
  if (object.type === "angle") {
    const vertex = pointById(document, object.parents[1]);
    const first = pointById(document, object.parents[0]);
    const second = pointById(document, object.parents[2]);
    if (!first || !vertex || !second) return null;
    return {
      x: vertex.x + ((first.x - vertex.x) + (second.x - vertex.x)) * 0.28,
      y: vertex.y + ((first.y - vertex.y) + (second.y - vertex.y)) * 0.28,
    };
  }
  if (object.type === "slope") {
    const line = resolveLinearGeometry(document, object.parents[0]);
    if (!line) return null;
    return addVectors(line.origin, scaleVector(line.direction, 0.7));
  }
  if (object.type === "area") {
    const polygon = document.objects.find((item) => item.id === object.parents[0]);
    if (!polygon || !isPolygon(polygon)) return null;
    const points = polygonPoints(document, polygon);
    if (points.length === 0) return null;
    return {
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
    };
  }
  return null;
}

function pickOrCreatePoint(
  document: GeoDocument,
  pointId: string | null,
  world: Vec2,
  objectId?: string | null,
): { document: GeoDocument; id: string; created: boolean } {
  if (pointId) return { document, id: pointId, created: false };
  const constrained = objectId ? addPointOnCurve(document, objectId, world) : null;
  const added = constrained || addPoint(document, world);
  return { document: added.document, id: added.id, created: true };
}

function requireExistingPoint(
  document: GeoDocument,
  pointId: string | null,
): boolean {
  return Boolean(pointId && pointById(document, pointId));
}

function resetPending(
  document: GeoDocument,
  selectedId: string | null,
  changed: boolean,
  message?: string,
): Tool2DClickResult {
  return {
    document,
    pendingIds: [],
    selectedId,
    message,
    changed,
  };
}

export function apply2DToolClick(input: Tool2DClickInput): Tool2DClickResult {
  const { tool, world, pendingIds, transform, viewport } = input;
  const extended = apply2DExtendedToolClick(input);
  if (extended) return extended;
  let document = input.document;
  let changed = false;

  if (tool === "point") {
    const target = input.objectId ? document.objects.find((object) => object.id === input.objectId) : null;
    const added = target && (isLinear(target) || isCircle(target) || isConic(target) || target.type === "arc")
      ? addPointOnCurve(document, target.id, world)
      : null;
    if (target && !added) return resetPending(document, input.selectedId, false, "该对象暂不支持曲线上取点");
    const created = added || addPoint(document, world);
    return {
      document: created.document,
      pendingIds: [],
      selectedId: created.id,
      message: added ? "已创建曲线上的点，拖动时会始终沿曲线移动" : undefined,
      changed: true,
    };
  }

  if (tool === "snap") {
    if (!input.pointId) return resetPending(document, input.selectedId ?? null, false, "请依次选择两个点，再点击“吸附”合并");
    if (pendingIds.length === 0) {
      return { document, pendingIds: [input.pointId], selectedId: input.pointId, changed: false, message: "已选择第一个点，请选择第二个点" };
    }
    if (pendingIds[0] === input.pointId) return resetPending(document, pendingIds[0], false, "请选择两个不同的点");
    const snapped = snapPoints2D(document, pendingIds[0], input.pointId);
    return snapped
      ? { document: snapped.document, pendingIds: [], selectedId: snapped.id, changed: true, message: "已合并为一个点，相关线、圆、多边形和度量已同步" }
      : resetPending(document, input.selectedId ?? null, false, "无法合并：请检查点与曲线约束");
  }

  if (tool === "move") {
    return {
      document,
      pendingIds: [],
      selectedId: input.hitId,
      changed: false,
    };
  }

  if (tool === "midpoint") {
    if (!requireExistingPoint(document, input.pointId)) {
      return resetPending(document, input.selectedId, false, "请依次点击两个已有点");
    }
    if (pendingIds.length === 0) {
      return { document, pendingIds: [input.pointId!], selectedId: input.pointId, changed: false };
    }
    if (pendingIds[0] === input.pointId) {
      return resetPending(document, input.selectedId, false, "请选择两个不同的点");
    }
    const added = addMidpoint(document, pendingIds[0], input.pointId!);
    return { document: added.document, pendingIds: [], selectedId: added.id, changed: true };
  }

  if (tool === "intersection") {
    const hitId = input.objectId;
    const target = hitId ? document.objects.find((object) => object.id === hitId) : undefined;
    const valid = target && (isLinear(target) || isCircle(target));
    if (!valid) {
      return resetPending(document, input.selectedId, false, "请点击两条线或圆");
    }
    if (pendingIds.length === 0) {
      return { document, pendingIds: [hitId!], selectedId: hitId, changed: false };
    }
    if (pendingIds[0] === hitId) {
      return resetPending(document, input.selectedId, false, "请选择两个不同的对象");
    }
    const added = addIntersectionPoint(document, pendingIds[0], hitId!, world);
    if (!added) {
      return resetPending(document, input.selectedId, false, "所选对象当前没有交点");
    }
    return { document: added.document, pendingIds: [], selectedId: added.id, changed: true };
  }

  if (tool === "perpendicular" || tool === "parallel") {
    const hitObject = input.objectId
      ? document.objects.find((object) => object.id === input.objectId)
      : undefined;
    const pointHit = input.pointId;
    let pointId = pendingIds.find((id) => {
      const object = document.objects.find((item) => item.id === id);
      return isPoint(object);
    }) || null;
    let lineId = pendingIds.find((id) => {
      const object = document.objects.find((item) => item.id === id);
      return isLinear(object);
    }) || null;
    if (pointHit && !lineId && !(hitObject && isLinear(hitObject))) {
      pointId = pointHit;
    } else if (hitObject && isLinear(hitObject) && !lineId) {
      lineId = hitObject.id;
    } else if (pointHit) {
      pointId = pointHit;
    } else if (hitObject && isLinear(hitObject)) {
      lineId = hitObject.id;
    } else {
      return resetPending(document, input.selectedId, false, "请依次点击一个点和一条线");
    }
    if (!pointId) {
      return { document, pendingIds: [lineId!], selectedId: lineId, changed: false, message: "再点击一个点" };
    }
    if (!lineId) {
      return { document, pendingIds: [pointId], selectedId: pointId, changed: false, message: "再点击一条线" };
    }
    const added = addDerivedLinear(document, "line", tool === "parallel" ? "parallel" : "perpendicular", pointId, lineId);
    return { document: added.document, pendingIds: [], selectedId: added.id, changed: true };
  }

  if (tool === "length" || tool === "angle") {
    if (!requireExistingPoint(document, input.pointId)) {
      return resetPending(document, input.selectedId, false, tool === "length" ? "请点击两个已有点" : "请依次点击三个已有点");
    }
    const nextPending = [...pendingIds, input.pointId!];
    const required = tool === "length" ? 2 : 3;
    if (nextPending.length < required) {
      return {
        document,
        pendingIds: nextPending,
        selectedId: input.pointId,
        changed: false,
      };
    }
    if (new Set(nextPending).size < required) {
      return resetPending(document, input.selectedId, false, "请选择不同的点");
    }
    const added = addMeasurement(document, tool, nextPending);
    return { document: added.document, pendingIds: [], selectedId: added.id, changed: true };
  }

  if (tool === "area") {
    const target = input.objectId
      ? document.objects.find((object) => object.id === input.objectId)
      : null;
    if (!target || !isPolygon(target)) {
      return resetPending(document, input.selectedId, false, "请点击一个多边形");
    }
    const added = addMeasurement(document, "area", [target.id]);
    return { document: added.document, pendingIds: [], selectedId: added.id, changed: true };
  }

  if (tool === "segment" || tool === "line" || tool === "ray" || tool === "circle") {
    const picked = pickOrCreatePoint(document, input.pointId, world, input.objectId);
    document = picked.document;
    changed = changed || picked.created;
    if (pendingIds.length === 0) {
      return {
        document,
        pendingIds: [picked.id],
        selectedId: picked.id,
        changed,
      };
    }
    if (pendingIds[0] === picked.id) {
      return resetPending(document, picked.id, changed, "请选择另一个点");
    }
    const added = tool === "circle"
      ? addCircle(document, pendingIds[0], picked.id)
      : addLinear(document, tool, pendingIds[0], picked.id);
    return { document: added.document, pendingIds: [], selectedId: added.id, changed: true };
  }

  if (tool === "polygon") {
    const existingPoint = input.pointId;
    if (existingPoint && pendingIds.length >= 3 && existingPoint === pendingIds[0]) {
      const added = addPolygon(document, pendingIds);
      return { document: added.document, pendingIds: [], selectedId: added.id, changed: true };
    }
    const picked = pickOrCreatePoint(document, existingPoint, world, input.objectId);
    document = picked.document;
    changed = changed || picked.created;
    if (pendingIds.includes(picked.id)) {
      return {
        document,
        pendingIds,
        selectedId: picked.id,
        changed,
        message: "该点已加入多边形，点击第一个点或“完成”闭合",
      };
    }
    return {
      document,
      pendingIds: [...pendingIds, picked.id],
      selectedId: picked.id,
      changed,
      message: pendingIds.length + 1 >= 3 ? "点击第一个点或“完成多边形”闭合" : "继续点击添加顶点",
    };
  }

  void transform;
  void viewport;
  return resetPending(document, input.selectedId, false, "暂不支持该工具");
}

export function finishPolygon2D(
  document: GeoDocument,
  pendingIds: string[],
): Tool2DClickResult {
  if (pendingIds.length < 3) {
    return {
      document,
      pendingIds,
      selectedId: pendingIds[pendingIds.length - 1] || null,
      message: "至少需要 3 个顶点",
      changed: false,
    };
  }
  const added = addPolygon(document, pendingIds);
  return { document: added.document, pendingIds: [], selectedId: added.id, changed: true };
}

export const TOOL2D_LABELS: Record<Tool2D, string> = {
  move: "移动/选择",
  point: "点",
  segment: "线段",
  line: "直线",
  ray: "射线",
  polygon: "多边形",
  circle: "圆",
  midpoint: "中点",
  intersection: "交点",
  perpendicular: "垂线",
  parallel: "平行线",
  length: "度量长度",
  angle: "度量角度",
  area: "度量面积",
  center: "圆心",
  foot: "垂足",
  "fixed-distance": "定长取点",
  "angle-bisector": "角平分线",
  "perpendicular-bisector": "垂直平分线",
  "circle-three-point": "三点圆",
  arc: "圆弧",
  "circle-compass": "圆规",
  semicircle: "半圆",
  sector: "扇形",
  "regular-polygon": "正多边形",
  ellipse: "椭圆",
  hyperbola: "双曲线",
  parabola: "抛物线",
  "convex-hull": "凸包",
  "reflect-line": "轴对称",
  "reflect-point": "中心对称",
  rotate: "绕点旋转",
  translate: "按向量平移",
  dilate: "位似缩放",
  slope: "度量斜率",
  snap: "吸附",
};

export const TOOL2D_HINTS: Record<Tool2D, string> = {
  move: "拖动自由点或空白区域平移视图，点击对象可选中",
  point: "在画布上点击创建自由点",
  segment: "依次点击两个点创建线段（点击空白处自动新建点）",
  line: "依次点击两个点创建直线",
  ray: "先点击端点，再点击方向上一点创建射线",
  polygon: "依次点击顶点，点击第一个顶点或“完成多边形”闭合",
  circle: "先点击圆心，再点击圆上一点",
  midpoint: "依次点击两个已有点，生成其中点",
  intersection: "依次点击两条线或圆，生成其交点",
  perpendicular: "点击一个点和一条线，生成过该点的垂线",
  parallel: "点击一个点和一条线，生成过该点的平行线",
  length: "依次点击两个已有点，度量两点距离",
  angle: "依次点击三个已有点，第二个点为顶点",
  area: "点击一个多边形，度量其面积",
  center: "点击一个圆，生成随圆变化的圆心",
  foot: "依次点击一个点和一条线，生成垂足",
  "fixed-distance": "依次选择起点与方向点，按设定长度在射线上取点",
  "angle-bisector": "依次选择三个点，第二个点为顶点，生成内角平分线",
  "perpendicular-bisector": "选择两个已有点，生成线段的垂直平分线",
  "circle-three-point": "依次选择三个不共线的点，生成外接圆",
  arc: "依次选择圆心、弧起点和方向点，沿逆时针方向生成圆弧",
  "circle-compass": "先选择两个点确定半径，再选择圆心",
  semicircle: "选择直径的两个端点，生成半圆弧",
  sector: "依次选择圆心、起点和终点方向，生成扇形",
  "regular-polygon": "选择一条边的两个端点，按设定边数生成正多边形",
  ellipse: "依次选择两个焦点和椭圆上一点",
  hyperbola: "依次选择两个焦点和双曲线上一点",
  parabola: "依次选择焦点、顶点和对称轴上一点",
  "convex-hull": "点击一次，为当前所有不共线的点生成凸包",
  "reflect-line": "选择点或图形，再选择一条对称轴",
  "reflect-point": "选择点或图形，再选择对称中心",
  rotate: "选择点或图形，再选择旋转中心；默认旋转 90°",
  translate: "选择点或图形，再依次选择向量的起点和终点",
  dilate: "选择点或图形，再选择位似中心；默认比例为 2",
  slope: "点击一条直线或线段，度量其斜率",
  snap: "先用移动工具多选对象，再点击吸附；多个点合并，点与线或圆锥曲线形成持久约束",
};
