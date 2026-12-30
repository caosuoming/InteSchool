import {
  addVectors,
  createObjectId,
  crossProduct,
  distance,
  dotProduct,
  isCircle,
  isLinear,
  isPoint,
  isPolygon,
  midpoint,
  nextLabel,
  normalize,
  pointById,
  refreshDocument,
  resolveCircleGeometry,
  resolveLinearGeometry,
  rotateVector,
  scaleVector,
  subtractVectors,
  type ArcObject,
  type CircleObject,
  type ConicObject,
  type DerivedPoint2DOperation,
  type GeoDocument,
  type GeoObject,
  type LinearObject,
  type PointObject,
  type PolygonObject,
  type Vec2,
} from "./geometry2d";

export interface Construction2DResult {
  document: GeoDocument;
  id: string;
  /** 随构造一起新建的辅助顶点。 */
  pointIds?: string[];
}

function append(document: GeoDocument, object: GeoObject): Construction2DResult {
  return { document: refreshDocument({ objects: [...document.objects, object] }), id: object.id };
}

function nextPointLabel(document: GeoDocument): string {
  const used = new Set(document.objects.map((object) => object.label));
  for (const letter of "PQRSTUVWXYZABCDEFGHIJKLMNO") {
    if (!used.has(letter)) return letter;
  }
  return nextLabel(document, "point");
}

function addFreePoint(document: GeoDocument, coordinates: Vec2, label = nextPointLabel(document)): Construction2DResult {
  return append(document, {
    id: createObjectId("point"), type: "point", label, kind: "free", ...coordinates, parents: [], visible: true,
  });
}

function addDerivedPoint(
  document: GeoDocument,
  operation: DerivedPoint2DOperation,
  parents: string[],
  parameter?: number,
): Construction2DResult {
  const point: PointObject = {
    id: createObjectId("point"),
    type: "point", label: nextPointLabel(document), kind: "derived", x: 0, y: 0,
    parents, operation, parameter, visible: true,
  };
  return append(document, point);
}

export function addCenter2D(document: GeoDocument, objectId: string): Construction2DResult | null {
  const target = document.objects.find((object) => object.id === objectId);
  if (!target || !isCircle(target) || !resolveCircleGeometry(document, objectId)) return null;
  return addDerivedPoint(document, "center", [objectId]);
}

export function addFoot2D(document: GeoDocument, pointId: string, lineId: string): Construction2DResult | null {
  const point = document.objects.find((object) => object.id === pointId);
  const line = document.objects.find((object) => object.id === lineId);
  if (!isPoint(point) || !isLinear(line) || !resolveLinearGeometry(document, lineId)) return null;
  return addDerivedPoint(document, "foot", [pointId, lineId]);
}

export function addFixedDistance2D(document: GeoDocument, firstId: string, secondId: string, length = 3): Construction2DResult | null {
  const first = pointById(document, firstId);
  const second = pointById(document, secondId);
  if (!first || !second || firstId === secondId || distance(first, second) < 1e-9) return null;
  return addDerivedPoint(document, "fixed-distance", [firstId, secondId], Math.max(0.1, Math.min(100, length)));
}

export function addSpecialLine2D(
  document: GeoDocument,
  kind: "angle-bisector" | "perpendicular-bisector",
  parents: string[],
): Construction2DResult | null {
  const required = kind === "angle-bisector" ? 3 : 2;
  if (parents.length !== required || new Set(parents).size !== required) return null;
  if (!parents.every((id) => Boolean(pointById(document, id)))) return null;
  const line: LinearObject = {
    id: createObjectId("line"),
    type: "line", label: nextLabel(document, "line"), kind, parents, visible: true,
  };
  return resolveLinearGeometry({ objects: [...document.objects, line] }, line.id) ? append(document, line) : null;
}

export function addCircleThroughPoints2D(document: GeoDocument, parents: string[]): Construction2DResult | null {
  if (parents.length !== 3 || new Set(parents).size !== 3 || !parents.every((id) => Boolean(pointById(document, id)))) return null;
  const circle: CircleObject = {
    id: createObjectId("circle"),
    type: "circle", label: nextLabel(document, "circle"), kind: "three-point", parents, visible: true,
  };
  return resolveCircleGeometry({ objects: [...document.objects, circle] }, circle.id) ? append(document, circle) : null;
}

/** 创建圆弧；终点方向决定弧的方向，弧半径始终由第一个边界点确定。 */
export function addArc2D(document: GeoDocument, parents: [string, string, string]): Construction2DResult | null {
  if (new Set(parents).size !== 3 || !parents.every((id) => Boolean(pointById(document, id)))) return null;
  const center = pointById(document, parents[0]);
  const first = pointById(document, parents[1]);
  const second = pointById(document, parents[2]);
  if (!center || !first || !second || distance(center, first) < 1e-9 || distance(center, second) < 1e-9) return null;
  return append(document, {
    id: createObjectId("arc"),
    type: "arc", label: nextLabel(document, "arc"), parents: [parents[0], parents[1], parents[2]], visible: true,
  } satisfies ArcObject);
}

export function addRegularPolygon2D(document: GeoDocument, firstId: string, secondId: string, sides = 6): Construction2DResult | null {
  const first = pointById(document, firstId);
  const second = pointById(document, secondId);
  if (!first || !second || firstId === secondId || distance(first, second) < 1e-9) return null;
  const polygon: PolygonObject = {
    id: createObjectId("polygon"),
    type: "polygon", label: nextLabel(document, "polygon"), kind: "regular",
    sides: Math.max(3, Math.min(60, Math.round(sides))), parents: [firstId, secondId], visible: true,
  };
  return append(document, polygon);
}

export interface ConicGeometry {
  center: Vec2;
  a: number;
  b: number;
  rotation: number;
  directrix: number;
}

export function resolveConic2D(document: GeoDocument, object: ConicObject): ConicGeometry | null {
  const first = pointById(document, object.parents[0]);
  const second = pointById(document, object.parents[1]);
  const sample = pointById(document, object.parents[2]);
  if (!first || !second) return null;
  const center = object.kind === "parabola" ? second : midpoint(first, second);
  const axis = subtractVectors(first, second);
  const c = distance(first, second) / (object.kind === "parabola" ? 1 : 2);
  const rotation = Math.atan2(axis.y, axis.x);
  if (object.kind === "parabola") {
    const p = c / 2;
    return p > 1e-9 ? { center, a: p, b: 0, rotation, directrix: -p } : null;
  }
  if (!sample || c < 1e-9) return null;
  const rotated = rotateVector(subtractVectors(sample, center), -rotation);
  const distanceSum = distance(sample, first) + distance(sample, second);
  const distanceDifference = Math.abs(distance(sample, first) - distance(sample, second));
  const a = object.kind === "ellipse" ? distanceSum / 2 : distanceDifference / 2;
  if (a < 1e-9 || object.kind === "ellipse" && a <= c || object.kind === "hyperbola" && a >= c) return null;
  return { center, a, b: Math.sqrt(Math.abs(a * a - c * c)), rotation, directrix: 0 };
}

export function addConic2D(document: GeoDocument, kind: ConicObject["kind"], parents: string[]): Construction2DResult | null {
  if (parents.length !== 3 || new Set(parents).size !== 3 || !parents.every((id) => Boolean(pointById(document, id)))) return null;
  const conic: ConicObject = {
    id: createObjectId("conic"),
    type: "conic", label: nextLabel(document, "conic"), kind, parents, visible: true,
  };
  return resolveConic2D({ objects: [...document.objects, conic] }, conic) ? append(document, conic) : null;
}

export function conicLatex2D(document: GeoDocument, object: ConicObject): string {
  const geometry = resolveConic2D(document, object);
  if (!geometry) return "";
  const number = (value: number) => {
    const rounded = Math.abs(value) < 1e-9 ? 0 : Number(value.toFixed(4));
    return String(rounded);
  };
  const u = geometry.rotation === 0 ? "x" : "x'";
  const v = geometry.rotation === 0 ? "y" : "y'";
  const centered = (variable: string, value: number) => Math.abs(value) < 1e-9
    ? variable
    : `(${variable}${value > 0 ? "-" : "+"}${number(Math.abs(value))})`;
  const x = centered(u, geometry.center.x);
  const y = centered(v, geometry.center.y);
  const equation = object.kind === "ellipse"
    ? `\\frac{${x}^{2}}{${number(geometry.a ** 2)}}+\\frac{${y}^{2}}{${number(geometry.b ** 2)}}=1`
    : object.kind === "hyperbola"
      ? `\\frac{${x}^{2}}{${number(geometry.a ** 2)}}-\\frac{${y}^{2}}{${number(geometry.b ** 2)}}=1`
      : `${y}^{2}=${number(4 * geometry.a)}${x}`;
  return geometry.rotation === 0 ? equation : `${equation},\\quad \\theta=${number(geometry.rotation)}`;
}

export function conicSamples2D(document: GeoDocument, object: ConicObject): Vec2[][] {
  const geometry = resolveConic2D(document, object);
  if (!geometry) return [];
  const transform = (x: number, y: number): Vec2 => addVectors(geometry.center, rotateVector({ x, y }, geometry.rotation));
  if (object.kind === "parabola") {
    const extent = Math.max(6, Math.abs(geometry.a) * 12);
    return [Array.from({ length: 321 }, (_, index) => {
      const y = -extent + index / 320 * extent * 2;
      return transform(y * y / (4 * geometry.a), y);
    })];
  }
  if (object.kind === "ellipse") {
    return [Array.from({ length: 241 }, (_, index) => {
      const angle = index / 240 * Math.PI * 2;
      return transform(geometry.a * Math.cos(angle), geometry.b * Math.sin(angle));
    })];
  }
  return [-1, 1].map((sign) => Array.from({ length: 321 }, (_, index) => {
    const t = -2.2 + index / 320 * 4.4;
    return transform(sign * geometry.a * Math.cosh(t), geometry.b * Math.sinh(t));
  }));
}

export type Transform2DOperation = "reflect-line" | "reflect-point" | "rotate" | "translate" | "dilate";

export function transformPoint2D(
  document: GeoDocument,
  pointId: string,
  operation: Transform2DOperation,
  referenceIds: string[],
  parameter?: number,
): Construction2DResult | null {
  const point = pointById(document, pointId);
  if (!point) return null;
  if (operation === "reflect-line") {
    const target = document.objects.find((object) => object.id === referenceIds[0]);
    if (!isLinear(target) || !resolveLinearGeometry(document, target.id)) return null;
  } else if (!referenceIds.every((id) => Boolean(pointById(document, id)))) return null;
  if (operation === "translate" && referenceIds.length !== 2) return null;
  return addDerivedPoint(document, operation, [pointId, ...referenceIds], parameter);
}

function cloneObjectWithParents(object: GeoObject, parents: string[], id: string, label: string): GeoObject {
  if (object.type === "function") return { ...object, id, label };
  if (object.type === "point") return { ...object, id, label, parents: [] };
  if (object.type === "arc" && parents.length === 3) return { ...object, id, label, parents: parents as [string, string, string] };
  return { ...object, id, label, parents } as GeoObject;
}

function transformedCoordinate(point: Vec2, operation: Transform2DOperation, references: Vec2[], parameter = Math.PI / 2): Vec2 | null {
  if (operation === "reflect-line") {
    const direction = normalize(subtractVectors(references[1], references[0]));
    if (!direction) return null;
    const projection = addVectors(references[0], scaleVector(direction, dotProduct(subtractVectors(point, references[0]), direction)));
    return addVectors(projection, subtractVectors(projection, point));
  }
  if (operation === "reflect-point") return addVectors(references[0], subtractVectors(references[0], point));
  if (operation === "rotate") return addVectors(references[0], rotateVector(subtractVectors(point, references[0]), parameter));
  if (operation === "translate") return addVectors(point, subtractVectors(references[1], references[0]));
  return addVectors(references[0], scaleVector(subtractVectors(point, references[0]), parameter));
}

/** 复制整条边或整个多边形，并为副本建立独立的可拖动顶点。 */
export function transformShape2D(
  document: GeoDocument,
  objectId: string,
  operation: Transform2DOperation,
  referenceIds: string[],
  parameter?: number,
): Construction2DResult | null {
  const target = document.objects.find((object) => object.id === objectId);
  if (!target || !isLinear(target) && !isPolygon(target) && !isCircle(target)) return null;
  const references = referenceIds.map((id) => pointById(document, id)).filter((point): point is Vec2 => Boolean(point));
  if (operation === "reflect-line") {
    const line = document.objects.find((object) => object.id === referenceIds[0]);
    const geometry = line && isLinear(line) ? resolveLinearGeometry(document, line.id) : null;
    if (!geometry) return null;
    references.splice(0, references.length, geometry.origin, addVectors(geometry.origin, geometry.direction));
  }
  const required = operation === "translate" ? 2 : 1;
  if (references.length !== required) return null;
  let next = document;
  const pointIds: string[] = [];
  for (const parentId of target.parents) {
    const point = pointById(document, parentId);
    const coordinates = point ? transformedCoordinate(point, operation, references, parameter) : null;
    if (!coordinates) return null;
    const added = addFreePoint(next, coordinates);
    next = added.document;
    pointIds.push(added.id);
  }
  const copy = cloneObjectWithParents(target, pointIds, createObjectId(target.type), nextLabel(next, target.type));
  const created = append(next, copy);
  return { ...created, pointIds };
}

export function convexHull2D(document: GeoDocument): Construction2DResult | null {
  const source = document.objects.filter(isPoint).map((point) => ({ point, coordinates: pointById(document, point.id) })).filter((item): item is { point: PointObject; coordinates: Vec2 } => Boolean(item.coordinates));
  const unique = [...new Map(source.map((item) => [`${item.coordinates.x.toFixed(8)}:${item.coordinates.y.toFixed(8)}`, item])).values()]
    .sort((a, b) => a.coordinates.x - b.coordinates.x || a.coordinates.y - b.coordinates.y);
  if (unique.length < 3) return null;
  const cross = (origin: Vec2, a: Vec2, b: Vec2) => crossProduct(subtractVectors(a, origin), subtractVectors(b, origin));
  const build = (items: typeof unique) => {
    const result: typeof unique = [];
    for (const item of items) {
      while (result.length >= 2 && cross(result.at(-2)!.coordinates, result.at(-1)!.coordinates, item.coordinates) <= 1e-9) result.pop();
      result.push(item);
    }
    return result;
  };
  const lower = build(unique);
  const upper = build([...unique].reverse());
  const hull = [...lower.slice(0, -1), ...upper.slice(0, -1)];
  if (hull.length < 3) return null;
  return append(document, {
    id: createObjectId("polygon"),
    type: "polygon", label: nextLabel(document, "polygon"), parents: hull.map((item) => item.point.id), visible: true,
  });
}
