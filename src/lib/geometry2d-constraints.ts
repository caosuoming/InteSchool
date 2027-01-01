import {
  addVectors,
  createObjectId,
  distance,
  dotProduct,
  ensureNativeCoordinateAxis,
  isArc,
  isCircle,
  isConic,
  isLinear,
  isPoint,
  nextLabel,
  pointById,
  refreshDocument,
  resolveArcGeometry,
  resolveCircleGeometry,
  resolveLinearGeometry,
  rotateVector,
  scaleVector,
  subtractVectors,
  type GeoDocument,
  type GeoObject,
  type PointObject,
  type Vec2,
} from "./geometry2d";
import { resolveConic2D } from "./geometry2d-extended";

/** 点与一条真实几何对象的约束，parents[0] 永远指向该对象。 */
export function isPointOnCurve(object: GeoObject | undefined): object is PointObject {
  return Boolean(isPoint(object) && object.kind === "on-curve");
}

function pointAtParameter(document: GeoDocument, object: GeoObject, parameter: number, branch = 0): Vec2 | null {
  if (isLinear(object)) {
    const line = resolveLinearGeometry(document, object.id);
    if (!line) return null;
    const t = object.type === "segment" ? Math.max(0, Math.min(1, parameter)) : object.type === "ray" ? Math.max(0, parameter) : parameter;
    if (object.kind === "two-point") {
      const first = pointById(document, object.parents[0]);
      const second = pointById(document, object.parents[1]);
      if (!first || !second) return null;
      const length = distance(first, second);
      return addVectors(first, scaleVector(subtractVectors(second, first), t));
    }
    return addVectors(line.origin, scaleVector(line.direction, t));
  }
  if (isCircle(object)) {
    const circle = resolveCircleGeometry(document, object.id);
    return circle ? addVectors(circle.center, { x: Math.cos(parameter) * circle.radius, y: Math.sin(parameter) * circle.radius }) : null;
  }
  if (isArc(object)) {
    const arc = resolveArcGeometry(document, object);
    if (!arc) return null;
    const angle = Math.max(arc.start, Math.min(arc.end, parameter));
    return addVectors(arc.center, { x: Math.cos(angle) * arc.radius, y: Math.sin(angle) * arc.radius });
  }
  if (isConic(object)) {
    const conic = resolveConic2D(document, object);
    if (!conic) return null;
    let local: Vec2;
    if (object.kind === "ellipse") local = { x: conic.a * Math.cos(parameter), y: conic.b * Math.sin(parameter) };
    else if (object.kind === "hyperbola") local = { x: (branch === 1 ? -1 : 1) * conic.a * Math.cosh(parameter), y: conic.b * Math.sinh(parameter) };
    else local = { x: parameter * parameter / (4 * conic.a), y: parameter };
    return addVectors(conic.center, rotateVector(local, conic.rotation));
  }
  return null;
}

export function resolvePointOnCurve(document: GeoDocument, point: PointObject): Vec2 | null {
  const target = document.objects.find((object) => object.id === point.parents[0]);
  return target ? pointAtParameter(document, target, point.parameter ?? 0, point.branch) : null;
}

/** 把指针位置投到对象上，并记录可随父对象变化而重算的参数。 */
export function projectPointToCurve(document: GeoDocument, objectId: string, world: Vec2): { point: Vec2; parameter: number; branch?: number } | null {
  document = ensureNativeCoordinateAxis(document, objectId);
  const object = document.objects.find((item) => item.id === objectId);
  if (!object) return null;
  if (isLinear(object)) {
    const line = resolveLinearGeometry(document, objectId);
    if (!line) return null;
    let parameter = dotProduct(subtractVectors(world, line.origin), line.direction);
    if (object.kind === "two-point") {
      const first = pointById(document, object.parents[0]);
      const second = pointById(document, object.parents[1]);
      if (!first || !second) return null;
      parameter /= distance(first, second);
    }
    parameter = object.type === "segment" ? Math.max(0, Math.min(1, parameter)) : object.type === "ray" ? Math.max(0, parameter) : parameter;
    return { point: pointAtParameter(document, object, parameter)!, parameter };
  }
  if (isCircle(object) || isArc(object)) {
    const geometry = isCircle(object) ? resolveCircleGeometry(document, objectId) : resolveArcGeometry(document, object);
    if (!geometry) return null;
    let parameter = Math.atan2(world.y - geometry.center.y, world.x - geometry.center.x);
    if (isArc(object)) {
      const arc = resolveArcGeometry(document, object)!;
      while (parameter < arc.start) parameter += Math.PI * 2;
      parameter = Math.max(arc.start, Math.min(arc.end, parameter));
    }
    return { point: pointAtParameter(document, object, parameter)!, parameter };
  }
  if (isConic(object)) {
    const conic = resolveConic2D(document, object);
    if (!conic) return null;
    const local = rotateVector(subtractVectors(world, conic.center), -conic.rotation);
    if (object.kind === "ellipse") {
      const parameter = Math.atan2(local.y / conic.b, local.x / conic.a);
      return { point: pointAtParameter(document, object, parameter)!, parameter };
    }
    if (object.kind === "parabola") {
      const parameter = local.y;
      return { point: pointAtParameter(document, object, parameter)!, parameter };
    }
    const branch = local.x < 0 ? 1 : 0;
    const parameter = Math.asinh(local.y / conic.b);
    return { point: pointAtParameter(document, object, parameter, branch)!, parameter, branch };
  }
  return null;
}

export function addPointOnCurve(document: GeoDocument, objectId: string, world: Vec2): { document: GeoDocument; id: string } | null {
  document = ensureNativeCoordinateAxis(document, objectId);
  const projected = projectPointToCurve(document, objectId, world);
  if (!projected) return null;
  const point: PointObject = {
    id: createObjectId("point"), type: "point", label: nextLabel(document, "point"),
    kind: "on-curve", x: projected.point.x, y: projected.point.y, parents: [objectId],
    parameter: projected.parameter, branch: projected.branch, visible: true,
  };
  return { document: refreshDocument({ objects: [...document.objects, point] }), id: point.id };
}

export function moveConstrainedPoint(document: GeoDocument, pointId: string, world: Vec2): GeoDocument {
  const point = document.objects.find((object) => object.id === pointId);
  if (!isPointOnCurve(point)) return document;
  const projected = projectPointToCurve(document, point.parents[0], world);
  if (!projected) return document;
  return refreshDocument({
    objects: document.objects.map((object) => object.id === pointId && isPointOnCurve(object)
      ? { ...object, ...projected.point, parameter: projected.parameter, branch: projected.branch }
      : object),
  });
}

/**
 * 合并两个点：保留第一个点的 ID，把第二个点的所有父级引用改指到第一个点。
 * 若任一输入点受曲线约束，合并点也保留该约束；两条曲线则额外形成真实交点约束。
 */
export function snapPoints2D(document: GeoDocument, firstId: string, secondId: string): { document: GeoDocument; id: string } | null {
  if (firstId === secondId) return null;
  const first = document.objects.find((object) => object.id === firstId);
  const second = document.objects.find((object) => object.id === secondId);
  const a = pointById(document, firstId);
  const b = pointById(document, secondId);
  if (!isPoint(first) || !isPoint(second) || !a || !b) return null;
  const firstTarget = first.kind === "on-curve" ? document.objects.find((object) => object.id === first.parents[0]) : undefined;
  const secondTarget = second.kind === "on-curve" ? document.objects.find((object) => object.id === second.parents[0]) : undefined;
  const target = firstTarget || secondTarget;
  let merged: PointObject;
  if (firstTarget && secondTarget && firstTarget.id !== secondTarget.id) {
    merged = {
      ...first, kind: "intersection", parents: [firstTarget.id, secondTarget.id], branch: 0,
      parameter: undefined, operation: undefined,
    };
  } else if (target) {
    const projected = projectPointToCurve(document, target.id, a);
    if (!projected) return null;
    merged = {
      ...first, kind: "on-curve", parents: [target.id], ...projected.point,
      parameter: projected.parameter, branch: projected.branch, operation: undefined,
    };
  } else {
    merged = { ...first, kind: "free", parents: [], x: a.x, y: a.y, operation: undefined, parameter: undefined, branch: undefined };
  }
  const redirected = document.objects.flatMap((object): GeoObject[] => {
    if (object.id === secondId) return [];
    if (object.id === firstId) return [merged];
    if (object.type === "function") return [object];
    return [{ ...object, parents: object.parents.map((parent) => parent === secondId ? firstId : parent) } as GeoObject];
  });
  const next = refreshDocument({ objects: redirected });
  // 两个不同的约束对象合并为交点时，选取距原来两点最近的交点分支。
  if (merged.kind === "intersection") {
    const resolved = pointById(next, firstId);
    if (!resolved) return null;
  }
  return { document: next, id: firstId };
}

function isSupportedSnapTarget(object: GeoObject | undefined): boolean {
  return Boolean(object && (isLinear(object) || isCircle(object) || isArc(object) || isConic(object)));
}

/** 一次吸附必须留下完整、无环的依赖图，不能保存仅看似重合的损坏文档。 */
function hasValidDependencies(document: GeoDocument): boolean {
  const objects = new Map(document.objects.map((object) => [object.id, object]));
  if (objects.size !== document.objects.length) return false;
  for (const object of document.objects) {
    if (object.type === "function") continue;
    if (object.parents.some((id) => id === object.id || !objects.has(id))) return false;
  }
  const visited = new Map<string, "visiting" | "done">();
  const visit = (id: string): boolean => {
    if (visited.get(id) === "done") return true;
    if (visited.get(id) === "visiting") return false;
    visited.set(id, "visiting");
    const object = objects.get(id)!;
    const valid = object.type === "function" || object.parents.every(visit);
    visited.set(id, "done");
    return valid;
  };
  return document.objects.every((object) => visit(object.id));
}

export interface SnapSelection2DResult {
  document: GeoDocument;
  id: string;
  mergedPointCount: number;
  targetId?: string;
}

/**
 * 对一次选择做原子吸附：多个点合并，或把合并点持久约束到一条线、圆或圆锥曲线。
 * 先根据选择快照计算，再统一重定向引用；不会逐对吸附导致父对象在中途变化。
 */
export function snapSelection2D(document: GeoDocument, selectedIds: string[]): SnapSelection2DResult | null {
  for (const id of selectedIds) document = ensureNativeCoordinateAxis(document, id);
  const selected = [...new Set(selectedIds)]
    .map((id) => document.objects.find((object) => object.id === id))
    .filter((object): object is GeoObject => Boolean(object));
  if (selected.length < 2) return null;
  const points = selected.filter(isPoint);
  const targets = selected.filter(isSupportedSnapTarget);
  if (targets.length > 1 || points.length === 0 || targets.length === 0 && points.length < 2) return null;
  if (selected.length !== points.length + targets.length) return null;
  const target = targets[0];
  const constrainedTargets = [...new Set(points.flatMap((point) => point.kind === "on-curve" ? [point.parents[0]] : []))];
  if (constrainedTargets.length > 2 || target && constrainedTargets.some((id) => id !== target.id)) return null;

  // 保留旧版两个曲线点合并为真实交点的能力。
  if (!target && points.length === 2 && constrainedTargets.length === 2) {
    const snapped = snapPoints2D(document, points[0].id, points[1].id);
    return snapped && hasValidDependencies(snapped.document)
      ? { ...snapped, mergedPointCount: 2 }
      : null;
  }
  if (!target && constrainedTargets.length === 2) return null;
  const targetId = target?.id ?? constrainedTargets[0];
  const first = points[0];
  const removed = new Set(points.slice(1).map((point) => point.id));
  const redirected = document.objects.flatMap((object): GeoObject[] => {
    if (removed.has(object.id)) return [];
    if (object.id === first.id) return [{ ...first, parents: targetId ? [targetId] : [] }];
    if (object.type === "function") return [object];
    return [{ ...object, parents: object.parents.map((id) => removed.has(id) ? first.id : id) } as GeoObject];
  });
  // 必须先删除旧点，再校验重定向后的图：不能让refreshDocument递归求解环。
  if (!hasValidDependencies({ objects: redirected })) return null;
  const anchorPoint = targetId
    ? points.find((point) => point.kind === "on-curve" && point.parents[0] === targetId) ?? first
    : points.find((point) => point.kind === "free") ?? first;
  const anchor = pointById(document, anchorPoint.id);
  if (!anchor) return null;
  const projected = targetId ? projectPointToCurve(document, targetId, anchor) : null;
  if (targetId && !projected || projected && ![projected.point.x, projected.point.y, projected.parameter].every(Number.isFinite)) return null;
  const merged: PointObject = targetId && projected
    ? {
      ...first, kind: "on-curve", parents: [targetId], ...projected.point,
      parameter: projected.parameter, branch: projected.branch, operation: undefined,
    }
    : {
      ...first, kind: "free", parents: [], x: anchor.x, y: anchor.y,
      parameter: undefined, branch: undefined, operation: undefined,
    };
  const resolvedObjects = redirected.map((object) => object.id === first.id ? merged : object);
  const next = refreshDocument({ objects: resolvedObjects });
  if (!hasValidDependencies(next)) return null;
  return {
    document: next,
    id: first.id,
    mergedPointCount: points.length,
    targetId,
  };
}
