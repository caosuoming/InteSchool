import { compileExpression, formatNumber } from "./expression";
import { mergeGeoStyle, normalizeObjectLabel, type GeoStyle } from "./geometry-style";

export type { GeoStyle } from "./geometry-style";

export interface Vec2 {
  x: number;
  y: number;
}

export type PointKind = "free" | "midpoint" | "intersection";
export type LinearKind = "two-point" | "parallel" | "perpendicular";
export type LinearType = "segment" | "line" | "ray";
export type MeasurementType = "length" | "angle" | "area";

export interface PointObject {
  id: string;
  type: "point";
  label: string;
  kind: PointKind;
  x: number;
  y: number;
  parents: string[];
  branch?: number;
  visible: boolean;
  style?: GeoStyle;
}

export interface LinearObject {
  id: string;
  type: LinearType;
  label: string;
  kind: LinearKind;
  parents: string[];
  visible: boolean;
  style?: GeoStyle;
}

export interface CircleObject {
  id: string;
  type: "circle";
  label: string;
  parents: [string, string];
  visible: boolean;
  style?: GeoStyle;
}

export interface PolygonObject {
  id: string;
  type: "polygon";
  label: string;
  parents: string[];
  visible: boolean;
  style?: GeoStyle;
}

export interface MeasurementObject {
  id: string;
  type: MeasurementType;
  label: string;
  parents: string[];
  visible: boolean;
  style?: GeoStyle;
}

export interface FunctionObject {
  id: string;
  type: "function";
  label: string;
  expression: string;
  visible: boolean;
  style?: GeoStyle;
}

export type GeoObject =
  | PointObject
  | LinearObject
  | CircleObject
  | PolygonObject
  | MeasurementObject
  | FunctionObject;

export interface GeoDocument {
  objects: GeoObject[];
}

export type GeoDocumentInput = GeoObject | null | undefined;

export interface LineGeometry {
  origin: Vec2;
  direction: Vec2;
}

export const EMPTY_DOCUMENT: GeoDocument = { objects: [] };

let idSeed = 0;

export function createObjectId(prefix = "geo"): string {
  idSeed += 1;
  return `${prefix}-${Date.now().toString(36)}-${idSeed.toString(36)}`;
}

export function cloneDocument(document: GeoDocument): GeoDocument {
  return {
    objects: document.objects.map((object) =>
      object.type === "function" ? { ...object } : { ...object, parents: [...object.parents] },
    ) as GeoObject[],
  };
}

export function isPoint(object: GeoObject | undefined | null): object is PointObject {
  return Boolean(object && object.type === "point");
}

export function isLinear(object: GeoObject | undefined | null): object is LinearObject {
  return Boolean(object && (object.type === "segment" || object.type === "line" || object.type === "ray"));
}

export function isCircle(object: GeoObject | undefined | null): object is CircleObject {
  return Boolean(object && object.type === "circle");
}

export function isPolygon(object: GeoObject | undefined | null): object is PolygonObject {
  return Boolean(object && object.type === "polygon");
}

function objectMap(document: GeoDocument): Map<string, GeoObject> {
  return new Map(document.objects.map((object) => [object.id, object]));
}

export function pointVector(a: Vec2, b: Vec2): Vec2 {
  return { x: b.x - a.x, y: b.y - a.y };
}

export function addVectors(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function scaleVector(a: Vec2, factor: number): Vec2 {
  return { x: a.x * factor, y: a.y * factor };
}

export function subtractVectors(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function dotProduct(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function crossProduct(a: Vec2, b: Vec2): number {
  return a.x * b.y - a.y * b.x;
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function midpoint(a: Vec2, b: Vec2): Vec2 {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function normalize(vector: Vec2): Vec2 | null {
  const length = Math.hypot(vector.x, vector.y);
  if (length < 1e-9) return null;
  return { x: vector.x / length, y: vector.y / length };
}

export function rotateVector(vector: Vec2, radians: number): Vec2 {
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  return {
    x: vector.x * cosine - vector.y * sine,
    y: vector.x * sine + vector.y * cosine,
  };
}

export function polygonArea(points: Vec2[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    sum += current.x * next.y - next.x * current.y;
  }
  return Math.abs(sum) / 2;
}

export function polygonCentroid(points: Vec2[]): Vec2 {
  if (points.length === 0) return { x: 0, y: 0 };
  let area = 0;
  let x = 0;
  let y = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const factor = current.x * next.y - next.x * current.y;
    area += factor;
    x += (current.x + next.x) * factor;
    y += (current.y + next.y) * factor;
  }
  if (Math.abs(area) < 1e-9) {
    return {
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
    };
  }
  return { x: x / (3 * area), y: y / (3 * area) };
}

export function angleBetween(a: Vec2, vertex: Vec2, b: Vec2): number {
  const first = subtractVectors(a, vertex);
  const second = subtractVectors(b, vertex);
  const lengthProduct = Math.hypot(first.x, first.y) * Math.hypot(second.x, second.y);
  if (lengthProduct < 1e-9) return 0;
  const cosine = Math.max(-1, Math.min(1, dotProduct(first, second) / lengthProduct));
  return Math.acos(cosine);
}

export function lineThroughPoints(a: Vec2, b: Vec2): LineGeometry | null {
  const direction = normalize(pointVector(a, b));
  if (!direction) return null;
  return { origin: a, direction };
}

export function lineIntersection(first: LineGeometry, second: LineGeometry): Vec2 | null {
  const denominator = crossProduct(first.direction, second.direction);
  if (Math.abs(denominator) < 1e-9) return null;
  const delta = subtractVectors(second.origin, first.origin);
  const t = crossProduct(delta, second.direction) / denominator;
  return addVectors(first.origin, scaleVector(first.direction, t));
}

export function lineCircleIntersections(line: LineGeometry, center: Vec2, radius: number): Vec2[] {
  const offset = subtractVectors(line.origin, center);
  const b = 2 * dotProduct(offset, line.direction);
  const c = dotProduct(offset, offset) - radius * radius;
  const discriminant = b * b - 4 * c;
  if (discriminant < -1e-9) return [];
  const root = Math.sqrt(Math.max(discriminant, 0));
  const tValues = Math.abs(root) < 1e-9 ? [-b / 2] : [(-b - root) / 2, (-b + root) / 2];
  return tValues.map((t) => addVectors(line.origin, scaleVector(line.direction, t)));
}

export function circleCircleIntersections(
  centerA: Vec2,
  radiusA: number,
  centerB: Vec2,
  radiusB: number,
): Vec2[] {
  const delta = subtractVectors(centerB, centerA);
  const distanceBetween = Math.hypot(delta.x, delta.y);
  if (distanceBetween < 1e-9) return [];
  if (distanceBetween > radiusA + radiusB + 1e-9) return [];
  if (distanceBetween < Math.abs(radiusA - radiusB) - 1e-9) return [];
  const a = (radiusA * radiusA - radiusB * radiusB + distanceBetween * distanceBetween) / (2 * distanceBetween);
  const heightSquared = radiusA * radiusA - a * a;
  const height = Math.sqrt(Math.max(heightSquared, 0));
  const base = addVectors(centerA, scaleVector(delta, a / distanceBetween));
  if (height < 1e-9) return [base];
  const perpendicular = { x: -delta.y / distanceBetween, y: delta.x / distanceBetween };
  return [
    addVectors(base, scaleVector(perpendicular, height)),
    addVectors(base, scaleVector(perpendicular, -height)),
  ];
}

export function resolveLinearGeometry(
  document: GeoDocument,
  objectId: string,
  visited: Set<string> = new Set(),
): LineGeometry | null {
  if (visited.has(objectId)) return null;
  visited.add(objectId);
  const map = objectMap(document);
  const object = map.get(objectId);
  if (!isLinear(object)) return null;
  if (object.kind === "two-point") {
    const first = pointById(document, object.parents[0]);
    const second = pointById(document, object.parents[1]);
    if (!first || !second) return null;
    return lineThroughPoints(first, second);
  }
  const throughPoint = pointById(document, object.parents[0]);
  const base = resolveLinearGeometry(document, object.parents[1], visited);
  if (!throughPoint || !base) return null;
  const direction = object.kind === "perpendicular"
    ? rotateVector(base.direction, Math.PI / 2)
    : base.direction;
  return lineThroughPoints(throughPoint, addVectors(throughPoint, direction));
}

export function resolveCircleGeometry(
  document: GeoDocument,
  objectId: string,
): { center: Vec2; radius: number } | null {
  const map = objectMap(document);
  const object = map.get(objectId);
  if (!isCircle(object)) return null;
  const center = pointById(document, object.parents[0]);
  const through = pointById(document, object.parents[1]);
  if (!center || !through) return null;
  return { center, radius: distance(center, through) };
}

function intersectionCandidates(
  document: GeoDocument,
  firstId: string,
  secondId: string,
): Vec2[] {
  const map = objectMap(document);
  const first = map.get(firstId);
  const second = map.get(secondId);
  if (!first || !second) return [];
  if (isLinear(first) && isLinear(second)) {
    const firstLine = resolveLinearGeometry(document, first.id);
    const secondLine = resolveLinearGeometry(document, second.id);
    if (!firstLine || !secondLine) return [];
    const point = lineIntersection(firstLine, secondLine);
    return point ? [point] : [];
  }
  if (isLinear(first) && isCircle(second)) {
    const line = resolveLinearGeometry(document, first.id);
    const circle = resolveCircleGeometry(document, second.id);
    if (!line || !circle) return [];
    return lineCircleIntersections(line, circle.center, circle.radius);
  }
  if (isCircle(first) && isLinear(second)) {
    return intersectionCandidates(document, secondId, firstId);
  }
  if (isCircle(first) && isCircle(second)) {
    const firstCircle = resolveCircleGeometry(document, first.id);
    const secondCircle = resolveCircleGeometry(document, second.id);
    if (!firstCircle || !secondCircle) return [];
    return circleCircleIntersections(
      firstCircle.center,
      firstCircle.radius,
      secondCircle.center,
      secondCircle.radius,
    );
  }
  return [];
}

export function resolvePointCoordinates(document: GeoDocument, objectId: string): Vec2 | null {
  const map = objectMap(document);
  const object = map.get(objectId);
  if (!isPoint(object)) return null;
  if (object.kind === "free") return { x: object.x, y: object.y };
  if (object.kind === "midpoint") {
    const first = pointById(document, object.parents[0]);
    const second = pointById(document, object.parents[1]);
    if (!first || !second) return null;
    return midpoint(first, second);
  }
  const candidates = intersectionCandidates(document, object.parents[0], object.parents[1]);
  if (candidates.length === 0) return null;
  const branch = object.branch ?? 0;
  return candidates[Math.min(branch, candidates.length - 1)];
}

export function refreshDocument(document: GeoDocument): GeoDocument {
  const map = new Map<string, Vec2>();
  const objects = document.objects.map((object) => {
    if (!isPoint(object)) return object;
    if (object.kind === "free") {
      map.set(object.id, { x: object.x, y: object.y });
      return object;
    }
    const coordinates = resolvePointCoordinates(document, object.id);
    if (!coordinates) return object;
    map.set(object.id, coordinates);
    return { ...object, x: coordinates.x, y: coordinates.y };
  });
  return { objects };
}

export function pointById(document: GeoDocument, objectId: string): Vec2 | null {
  const map = objectMap(document);
  const object = map.get(objectId);
  if (!isPoint(object)) return null;
  if (object.kind === "free") return { x: object.x, y: object.y };
  return resolvePointCoordinates(document, objectId);
}

export function polygonPoints(document: GeoDocument, polygon: PolygonObject): Vec2[] {
  return polygon.parents
    .map((parentId) => pointById(document, parentId))
    .filter((point): point is Vec2 => Boolean(point));
}

export function objectValue(
  document: GeoDocument,
  object: GeoObject,
): { value: number | null; unit: string; definition: string } {
  if (isPoint(object)) {
    if (object.kind === "free") {
      return {
        value: null,
        unit: "",
        definition: `自由点 (${formatNumber(object.x)}, ${formatNumber(object.y)})`,
      };
    }
    const map = objectMap(document);
    if (object.kind === "midpoint") {
      return {
        value: null,
        unit: "",
        definition: `中点(${map.get(object.parents[0])?.label ?? "?"}, ${map.get(object.parents[1])?.label ?? "?"})`,
      };
    }
    return {
      value: null,
      unit: "",
      definition: `交点(${map.get(object.parents[0])?.label ?? "?"}, ${map.get(object.parents[1])?.label ?? "?"})`,
    };
  }
  if (isLinear(object)) {
    const map = objectMap(document);
    const first = map.get(object.parents[0]);
    const second = map.get(object.parents[1]);
    if (object.kind === "two-point") {
      const a = pointById(document, object.parents[0]);
      const b = pointById(document, object.parents[1]);
      const length = a && b ? distance(a, b) : null;
      const typeLabel = object.type === "segment" ? "线段" : object.type === "ray" ? "射线" : "直线";
      return {
        value: object.type === "segment" ? length : null,
        unit: object.type === "segment" ? "长度" : "",
        definition: `${typeLabel}(${first?.label ?? "?"}, ${second?.label ?? "?"})`,
      };
    }
    return {
      value: null,
      unit: "",
      definition: `${object.kind === "parallel" ? "平行线" : "垂线"}(${first?.label ?? "?"}, ${second?.label ?? "?"})`,
    };
  }
  if (isCircle(object)) {
    const map = objectMap(document);
    const circle = resolveCircleGeometry(document, object.id);
    const center = map.get(object.parents[0]);
    const through = map.get(object.parents[1]);
    return {
      value: circle ? circle.radius : null,
      unit: "半径",
      definition: `圆(${center?.label ?? "?"}, ${through?.label ?? "?"})`,
    };
  }
  if (isPolygon(object)) {
    const points = polygonPoints(document, object);
    return {
      value: polygonArea(points),
      unit: "面积",
      definition: `多边形(${object.parents.length} 个顶点)`,
    };
  }
  if (object.type === "function") {
    return {
      value: null,
      unit: "",
      definition: `${object.label}(x) = ${object.expression}`,
    };
  }
  if (object.type === "length") {
    const first = pointById(document, object.parents[0]);
    const second = pointById(document, object.parents[1]);
    return {
      value: first && second ? distance(first, second) : null,
      unit: "长度",
      definition: "两点距离",
    };
  }
  if (object.type === "angle") {
    const first = pointById(document, object.parents[0]);
    const vertex = pointById(document, object.parents[1]);
    const second = pointById(document, object.parents[2]);
    return {
      value: first && vertex && second
        ? (angleBetween(first, vertex, second) * 180) / Math.PI
        : null,
      unit: "°",
      definition: "角度",
    };
  }
  const polygon = objectMap(document).get(object.parents[0]);
  return {
    value: polygon && isPolygon(polygon) ? polygonArea(polygonPoints(document, polygon)) : null,
    unit: "面积",
    definition: "多边形面积",
  };
}

export function nextLabel(document: GeoDocument, type: GeoObject["type"]): string {
  const used = new Set(document.objects.map((object) => object.label));
  if (type === "point") {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    for (let round = 0; round < 20; round += 1) {
      for (const letter of alphabet) {
        const candidate = round === 0 ? letter : `${letter}${round}`;
        if (!used.has(candidate)) return candidate;
      }
    }
    return `P${document.objects.length + 1}`;
  }
  const prefix = type === "circle" ? "c" : type === "polygon" ? "poly" : type === "segment" ? "s"
    : type === "line" ? "l" : type === "ray" ? "r" : type === "function" ? "f" : "m";
  for (let index = 1; index < 400; index += 1) {
    const candidate = `${prefix}${index}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${prefix}${document.objects.length + 1}`;
}

export function addPoint(
  document: GeoDocument,
  coordinates: Vec2,
): { document: GeoDocument; id: string } {
  const id = createObjectId("point");
  const point: PointObject = {
    id,
    type: "point",
    label: nextLabel(document, "point"),
    kind: "free",
    x: coordinates.x,
    y: coordinates.y,
    parents: [],
    visible: true,
  };
  return { document: refreshDocument({ objects: [...document.objects, point] }), id };
}

export function addLinear(
  document: GeoDocument,
  type: LinearType,
  firstPointId: string,
  secondPointId: string,
): { document: GeoDocument; id: string } {
  const id = createObjectId(type);
  const object: LinearObject = {
    id,
    type,
    label: nextLabel(document, type),
    kind: "two-point",
    parents: [firstPointId, secondPointId],
    visible: true,
  };
  return { document: refreshDocument({ objects: [...document.objects, object] }), id };
}

export function addCircle(
  document: GeoDocument,
  centerId: string,
  throughId: string,
): { document: GeoDocument; id: string } {
  const id = createObjectId("circle");
  const object: CircleObject = {
    id,
    type: "circle",
    label: nextLabel(document, "circle"),
    parents: [centerId, throughId],
    visible: true,
  };
  return { document: refreshDocument({ objects: [...document.objects, object] }), id };
}

export function addPolygon(
  document: GeoDocument,
  pointIds: string[],
): { document: GeoDocument; id: string } {
  const id = createObjectId("polygon");
  const object: PolygonObject = {
    id,
    type: "polygon",
    label: nextLabel(document, "polygon"),
    parents: [...pointIds],
    visible: true,
  };
  return { document: refreshDocument({ objects: [...document.objects, object] }), id };
}

export function addMidpoint(
  document: GeoDocument,
  firstId: string,
  secondId: string,
): { document: GeoDocument; id: string } {
  const id = createObjectId("point");
  const point: PointObject = {
    id,
    type: "point",
    label: nextLabel(document, "point"),
    kind: "midpoint",
    x: 0,
    y: 0,
    parents: [firstId, secondId],
    visible: true,
  };
  return { document: refreshDocument({ objects: [...document.objects, point] }), id };
}

export function addIntersectionPoint(
  document: GeoDocument,
  firstObjectId: string,
  secondObjectId: string,
  hint: Vec2,
): { document: GeoDocument; id: string } | null {
  const candidates = intersectionCandidates(document, firstObjectId, secondObjectId);
  if (candidates.length === 0) return null;
  let branch = 0;
  let bestDistance = Infinity;
  candidates.forEach((candidate, index) => {
    const current = distance(candidate, hint);
    if (current < bestDistance) {
      bestDistance = current;
      branch = index;
    }
  });
  const id = createObjectId("point");
  const point: PointObject = {
    id,
    type: "point",
    label: nextLabel(document, "point"),
    kind: "intersection",
    x: candidates[branch].x,
    y: candidates[branch].y,
    parents: [firstObjectId, secondObjectId],
    branch,
    visible: true,
  };
  return { document: refreshDocument({ objects: [...document.objects, point] }), id };
}

export function addDerivedLinear(
  document: GeoDocument,
  type: "line",
  kind: "parallel" | "perpendicular",
  pointId: string,
  baseLineId: string,
): { document: GeoDocument; id: string } {
  const id = createObjectId(type);
  const object: LinearObject = {
    id,
    type,
    label: nextLabel(document, type),
    kind,
    parents: [pointId, baseLineId],
    visible: true,
  };
  return { document: refreshDocument({ objects: [...document.objects, object] }), id };
}

export function addMeasurement(
  document: GeoDocument,
  type: MeasurementType,
  parents: string[],
): { document: GeoDocument; id: string } {
  const id = createObjectId(type);
  const object: MeasurementObject = {
    id,
    type,
    label: nextLabel(document, type),
    parents: [...parents],
    visible: true,
  };
  return { document: refreshDocument({ objects: [...document.objects, object] }), id };
}

export function addFunction(
  document: GeoDocument,
  expression: string,
): { document: GeoDocument; id: string } {
  const trimmed = expression.trim().replace(/^y\s*=\s*/i, "");
  compileExpression(trimmed);
  const id = createObjectId("function");
  const object: FunctionObject = {
    id,
    type: "function",
    label: nextLabel(document, "function"),
    expression: trimmed,
    visible: true,
  };
  return { document: refreshDocument({ objects: [...document.objects, object] }), id };
}

export function functionSamples(
  object: FunctionObject,
  xMin: number,
  xMax: number,
  count = 240,
): Vec2[][] {
  let evaluator: ReturnType<typeof compileExpression>;
  try {
    evaluator = compileExpression(object.expression);
  } catch {
    return [];
  }
  const segments: Vec2[][] = [];
  let current: Vec2[] = [];
  const span = xMax - xMin;
  for (let index = 0; index <= count; index += 1) {
    const x = xMin + (span * index) / count;
    let y: number;
    try {
      y = evaluator({ x });
    } catch {
      y = Number.NaN;
    }
    if (!Number.isFinite(y) || Math.abs(y) > 1e6) {
      if (current.length > 1) segments.push(current);
      current = [];
      continue;
    }
    current.push({ x, y });
  }
  if (current.length > 1) segments.push(current);
  return segments;
}

export function movePoint(document: GeoDocument, pointId: string, coordinates: Vec2): GeoDocument {
  const map = objectMap(document);
  const object = map.get(pointId);
  if (!isPoint(object) || object.kind !== "free") return document;
  const objects = document.objects.map((item) =>
    item.id === pointId ? { ...item, x: coordinates.x, y: coordinates.y } : item,
  );
  return refreshDocument({ objects });
}

export function deleteObject(document: GeoDocument, objectId: string): GeoDocument {
  const removed = new Set<string>([objectId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const object of document.objects) {
      if (removed.has(object.id)) continue;
      if (object.type === "function") continue;
      if (object.parents.some((parentId) => removed.has(parentId))) {
        removed.add(object.id);
        changed = true;
      }
    }
  }
  return refreshDocument({
    objects: document.objects.filter((object) => !removed.has(object.id)),
  });
}

export function setObjectVisible(
  document: GeoDocument,
  objectId: string,
  visible: boolean,
): GeoDocument {
  return {
    objects: document.objects.map((object) =>
      object.id === objectId ? { ...object, visible } : object,
    ),
  };
}

/** 更新对象样式（颜色 / 线宽 / 点大小 / 填充透明度 / 标签显示）。 */
export function setObjectStyle(
  document: GeoDocument,
  objectId: string,
  patch: unknown,
): GeoDocument {
  let changed = false;
  const objects = document.objects.map((object) => {
    if (object.id !== objectId) return object;
    const style = mergeGeoStyle(object.style, patch);
    if (JSON.stringify(style) === JSON.stringify(object.style || {})) return object;
    changed = true;
    return { ...object, style } as GeoObject;
  });
  return changed ? { objects } : document;
}

/** 重命名对象标签；空值或与现有其他对象重名时返回原文档。 */
export function renameObject(
  document: GeoDocument,
  objectId: string,
  label: string,
): GeoDocument {
  const next = normalizeObjectLabel(label);
  if (!next) return document;
  const target = document.objects.find((object) => object.id === objectId);
  if (!target || target.label === next) return document;
  if (document.objects.some((object) => object.id !== objectId && object.label === next)) {
    return document;
  }
  return {
    objects: document.objects.map((object) =>
      object.id === objectId ? { ...object, label: next } : object,
    ),
  };
}

export function linearBounds(
  document: GeoDocument,
  object: LinearObject,
  viewport: { width: number; height: number },
  transform: { scale: number; originX: number; originY: number },
): { x1: number; y1: number; x2: number; y2: number } | null {
  if (object.kind !== "two-point" && object.kind !== "parallel" && object.kind !== "perpendicular") {
    return null;
  }
  const geometry = resolveLinearGeometry(document, object.id);
  if (!geometry) return null;
  if (object.kind === "two-point") {
    const first = pointById(document, object.parents[0]);
    const second = pointById(document, object.parents[1]);
    if (!first || !second) return null;
    const start = worldToScreen(first, transform);
    const end = worldToScreen(second, transform);
    if (object.type === "segment") {
      if (!object.style?.axis) return { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
      const direction = normalize(pointVector(start, end));
      if (!direction) return null;
      return { x1: start.x, y1: start.y, x2: end.x + direction.x * 14, y2: end.y + direction.y * 14 };
    }
    if (object.type === "ray") {
      const factor = viewport.width + viewport.height;
      const direction = normalize(pointVector(start, end));
      if (!direction) return null;
      return {
        x1: start.x,
        y1: start.y,
        x2: start.x + direction.x * factor,
        y2: start.y + direction.y * factor,
      };
    }
  }
  const direction = geometry.direction;
  const origin = worldToScreen(geometry.origin, transform);
  const unitX = direction.x;
  const unitY = -direction.y;
  const span = viewport.width + viewport.height;
  return {
    x1: origin.x - unitX * span,
    y1: origin.y - unitY * span,
    x2: origin.x + unitX * span,
    y2: origin.y + unitY * span,
  };
}

export interface ViewTransform {
  scale: number;
  originX: number;
  originY: number;
}

export function worldToScreen(point: Vec2, transform: ViewTransform): Vec2 {
  return {
    x: transform.originX + point.x * transform.scale,
    y: transform.originY - point.y * transform.scale,
  };
}

export function screenToWorld(point: Vec2, transform: ViewTransform): Vec2 {
  return {
    x: (point.x - transform.originX) / transform.scale,
    y: (transform.originY - point.y) / transform.scale,
  };
}

export function distanceToSegment(point: Vec2, a: Vec2, b: Vec2): number {
  const delta = subtractVectors(b, a);
  const lengthSquared = dotProduct(delta, delta);
  if (lengthSquared < 1e-9) return distance(point, a);
  const t = Math.max(0, Math.min(1, dotProduct(subtractVectors(point, a), delta) / lengthSquared));
  return distance(point, addVectors(a, scaleVector(delta, t)));
}

export function distanceToLine(point: Vec2, line: LineGeometry): number {
  const offset = subtractVectors(point, line.origin);
  return Math.abs(crossProduct(offset, line.direction));
}
