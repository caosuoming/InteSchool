import { formatNumber } from "./expression";
import { mergeGeoStyle, normalizeObjectLabel, type GeoStyle } from "./geometry-style";

export type { GeoStyle } from "./geometry-style";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Point3D {
  id: string;
  type: "point3d";
  label: string;
  kind: "free" | "midpoint";
  x: number;
  y: number;
  z: number;
  parents: string[];
  visible: boolean;
  style?: GeoStyle;
}

export interface Edge3D {
  id: string;
  type: "edge3d";
  label: string;
  parents: string[];
  kind?: "edge" | "line" | "ray" | "vector" | "parallel" | "perpendicular" | "angle-bisector" | "common-perpendicular";
  visible: boolean;
  style?: GeoStyle;
}

export interface Face3D {
  id: string;
  type: "face3d";
  label: string;
  parents: string[];
  kind?: "polygon" | "point-line" | "parallel" | "perpendicular" | "perpendicular-bisector" | "net" | "extrusion";
  color: string;
  visible: boolean;
  style?: GeoStyle;
}

export interface Sphere3D {
  id: string;
  type: "sphere3d";
  label: string;
  kind: "center-radius" | "center-point" | "four-point" | "inscribed";
  parents: string[];
  radius?: number;
  visible: boolean;
  style?: GeoStyle;
}

export interface Circle3D {
  id: string;
  type: "circle3d";
  label: string;
  kind: "center-axis" | "three-point" | "arc" | "sector";
  parents: string[];
  visible: boolean;
  style?: GeoStyle;
}

export interface Surface3D {
  id: string;
  type: "surface3d";
  label: string;
  kind: "parametric" | "revolution" | "ruled" | "intersection";
  expression?: string;
  parents: string[];
  visible: boolean;
  style?: GeoStyle;
}

export interface Measure3D {
  id: string;
  type: "distance3d" | "area3d" | "angle3d" | "volume3d";
  label: string;
  parents: string[];
  visible: boolean;
  style?: GeoStyle;
}

export type SolidObject = Point3D | Edge3D | Face3D | Sphere3D | Circle3D | Surface3D | Measure3D;

export interface SolidDocument {
  objects: SolidObject[];
}

export const EMPTY_SOLID_DOCUMENT: SolidDocument = { objects: [] };

let solidSeed = 0;

export function createSolidId(prefix = "solid"): string {
  solidSeed += 1;
  return `${prefix}-${Date.now().toString(36)}-${solidSeed.toString(36)}`;
}

export function cloneSolidDocument(document: SolidDocument): SolidDocument {
  return {
    objects: document.objects.map((object) => ({ ...object, parents: [...object.parents] })) as SolidObject[],
  };
}

export function add3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale3(a: Vec3, factor: number): Vec3 {
  return { x: a.x * factor, y: a.y * factor, z: a.z * factor };
}

export function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function length3(vector: Vec3): number {
  return Math.hypot(vector.x, vector.y, vector.z);
}

export function normalize3(vector: Vec3): Vec3 | null {
  const length = length3(vector);
  if (length < 1e-9) return null;
  return scale3(vector, 1 / length);
}

export function distance3(a: Vec3, b: Vec3): number {
  return length3(sub3(a, b));
}

export function midpoint3(a: Vec3, b: Vec3): Vec3 {
  return scale3(add3(a, b), 0.5);
}

export function polygonArea3(points: Vec3[]): number {
  if (points.length < 3) return 0;
  let sum: Vec3 = { x: 0, y: 0, z: 0 };
  for (let index = 0; index < points.length; index += 1) {
    sum = add3(sum, cross3(points[index], points[(index + 1) % points.length]));
  }
  return length3(sum) / 2;
}

export function polygonNormal3(points: Vec3[]): Vec3 | null {
  if (points.length < 3) return null;
  let sum: Vec3 = { x: 0, y: 0, z: 0 };
  for (let index = 0; index < points.length; index += 1) {
    sum = add3(sum, cross3(points[index], points[(index + 1) % points.length]));
  }
  return normalize3(sum);
}

export function polygonCentroid3(points: Vec3[]): Vec3 {
  if (points.length === 0) return { x: 0, y: 0, z: 0 };
  const total = points.reduce((sum, point) => add3(sum, point), { x: 0, y: 0, z: 0 });
  return scale3(total, 1 / points.length);
}

export function angle3(a: Vec3, vertex: Vec3, b: Vec3): number {
  const first = sub3(a, vertex);
  const second = sub3(b, vertex);
  const lengthProduct = length3(first) * length3(second);
  if (lengthProduct < 1e-9) return 0;
  const cosine = Math.max(-1, Math.min(1, dot3(first, second) / lengthProduct));
  return Math.acos(cosine);
}

export function tetrahedronVolume(a: Vec3, b: Vec3, c: Vec3, d: Vec3): number {
  return Math.abs(dot3(sub3(a, d), cross3(sub3(b, d), sub3(c, d)))) / 6;
}

export function boxVolume(vertices: Vec3[]): number {
  if (vertices.length !== 8) return 0;
  const [origin, first, second, third, fourth, fifth, sixth, seventh] = vertices;
  const edgeA = sub3(first, origin);
  const edgeB = sub3(third, origin);
  const edgeC = sub3(fourth, origin);
  if (length3(edgeA) < 1e-9 || length3(edgeB) < 1e-9 || length3(edgeC) < 1e-9) return 0;
  const expectedSecond = add3(add3(first, third), scale3(origin, -1));
  const expectedFifth = add3(first, edgeC);
  const expectedSeventh = add3(third, edgeC);
  const expectedSixth = add3(add3(add3(first, third), edgeC), scale3(origin, -1));
  if (distance3(second, expectedSecond) > 1e-6) return 0;
  if (distance3(fifth, expectedFifth) > 1e-6) return 0;
  if (distance3(sixth, expectedSixth) > 1e-6) return 0;
  if (distance3(seventh, expectedSeventh) > 1e-6) return 0;
  return Math.abs(dot3(edgeA, cross3(edgeB, edgeC)));
}

export interface Camera3D {
  yaw: number;
  pitch: number;
  zoom: number;
  panX: number;
  panY: number;
}

export const DEFAULT_CAMERA: Camera3D = {
  yaw: -0.62,
  pitch: 0.48,
  zoom: 1,
  panX: 0,
  panY: 0,
};

export const PROJECTION_SCALE = 44;
const PERSPECTIVE_DISTANCE = 22;

export interface ProjectedPoint3 {
  x: number;
  y: number;
  z: number;
  screenX: number;
  screenY: number;
  depth: number;
  scale: number;
}

function rotateToCamera(point: Vec3, yaw: number, pitch: number): Vec3 {
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const x1 = point.x * cosYaw - point.y * sinYaw;
  const y1 = point.x * sinYaw + point.y * cosYaw;
  const z1 = point.z;
  return {
    x: x1,
    y: z1 * cosPitch + y1 * sinPitch,
    z: y1 * cosPitch - z1 * sinPitch,
  };
}

function rotateFromCamera(point: Vec3, yaw: number, pitch: number): Vec3 {
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const x1 = point.x;
  const z1 = point.y * cosPitch - point.z * sinPitch;
  const y1 = point.y * sinPitch + point.z * cosPitch;
  return {
    x: x1 * cosYaw + y1 * sinYaw,
    y: -x1 * sinYaw + y1 * cosYaw,
    z: z1,
  };
}

export function projectPoint3(
  point: Vec3,
  camera: Camera3D,
  center: { x: number; y: number },
): ProjectedPoint3 {
  const rotated = rotateToCamera(point, camera.yaw, camera.pitch);
  const perspective = PERSPECTIVE_DISTANCE
    / Math.max(PERSPECTIVE_DISTANCE * 0.35, PERSPECTIVE_DISTANCE + rotated.z);
  const scale = PROJECTION_SCALE * camera.zoom * perspective;
  return {
    x: rotated.x,
    y: rotated.y,
    z: rotated.z,
    depth: rotated.z,
    scale,
    screenX: center.x + camera.panX + rotated.x * scale,
    screenY: center.y + camera.panY - rotated.y * scale,
  };
}

export function screenDeltaToWorld(
  deltaX: number,
  deltaY: number,
  camera: Camera3D,
  projectedScale = PROJECTION_SCALE * camera.zoom,
): Vec3 {
  const scale = Math.max(projectedScale, 1e-6);
  return rotateFromCamera(
    { x: deltaX / scale, y: -deltaY / scale, z: 0 },
    camera.yaw,
    camera.pitch,
  );
}

export function unprojectToPlaneZ(
  screenX: number,
  screenY: number,
  camera: Camera3D,
  center: { x: number; y: number },
  planeZ = 0,
  perspectiveScale = 1,
): Vec3 {
  const scale = Math.max(PROJECTION_SCALE * camera.zoom * perspectiveScale, 1e-6);
  const camX = (screenX - center.x - camera.panX) / scale;
  const camY = -(screenY - center.y - camera.panY) / scale;
  const sinPitch = Math.sin(camera.pitch);
  const cosPitch = Math.cos(camera.pitch);
  let camZ = 0;
  if (Math.abs(sinPitch) > 1e-4) {
    camZ = (camY * cosPitch - planeZ) / sinPitch;
  }
  return rotateFromCamera({ x: camX, y: camY, z: camZ }, camera.yaw, camera.pitch);
}

export function screenToPlaneZ(
  screenX: number,
  screenY: number,
  camera: Camera3D,
  center: { x: number; y: number },
  planeZ = 0,
): Vec3 {
  // 在透视投影下迭代求交，保证拖动落点与屏幕一致。
  let result = unprojectToPlaneZ(screenX, screenY, camera, center, planeZ);
  for (let index = 0; index < 3; index += 1) {
    const projected = projectPoint3({ ...result, z: planeZ }, camera, center);
    const perspective = projected.scale / Math.max(PROJECTION_SCALE * camera.zoom, 1e-6);
    result = unprojectToPlaneZ(screenX, screenY, camera, center, planeZ, perspective);
  }
  return { ...result, z: planeZ };
}

export function rotateCamera(
  camera: Camera3D,
  deltaYaw: number,
  deltaPitch: number,
): Camera3D {
  const pitch = Math.max(-1.45, Math.min(1.45, camera.pitch + deltaPitch));
  return { ...camera, yaw: camera.yaw + deltaYaw, pitch };
}

export function zoomCamera(camera: Camera3D, factor: number): Camera3D {
  return { ...camera, zoom: Math.max(0.35, Math.min(3.5, camera.zoom * factor)) };
}

export function panCamera(camera: Camera3D, deltaX: number, deltaY: number): Camera3D {
  return { ...camera, panX: camera.panX + deltaX, panY: camera.panY + deltaY };
}

function solidMap(document: SolidDocument): Map<string, SolidObject> {
  return new Map(document.objects.map((object) => [object.id, object]));
}

export function isPoint3D(object: SolidObject | undefined | null): object is Point3D {
  return Boolean(object && object.type === "point3d");
}

export function isEdge3D(object: SolidObject | undefined | null): object is Edge3D {
  return Boolean(object && object.type === "edge3d");
}

export function isFace3D(object: SolidObject | undefined | null): object is Face3D {
  return Boolean(object && object.type === "face3d");
}

export function isSphere3D(object: SolidObject | undefined | null): object is Sphere3D {
  return Boolean(object && object.type === "sphere3d");
}

export function isCircle3D(object: SolidObject | undefined | null): object is Circle3D {
  return Boolean(object && object.type === "circle3d");
}

export function isSurface3D(object: SolidObject | undefined | null): object is Surface3D {
  return Boolean(object && object.type === "surface3d");
}

export function resolveEdgeLine3(document: SolidDocument, object: Edge3D): { origin: Vec3; direction: Vec3 } | null {
  const first = resolvePoint3(document, object.parents[0]);
  if (!first) return null;
  if (!object.kind || object.kind === "edge" || object.kind === "line" || object.kind === "ray") {
    const second = resolvePoint3(document, object.parents[1]);
    const direction = second ? normalize3(sub3(second, first)) : null;
    return second && direction ? { origin: first, direction } : null;
  }
  if (object.kind === "angle-bisector") {
    const vertex = resolvePoint3(document, object.parents[1]);
    const second = resolvePoint3(document, object.parents[2]);
    const a = normalize3(sub3(first, vertex ?? first));
    const b = normalize3(sub3(second ?? first, vertex ?? first));
    const direction = a && b && vertex ? normalize3(add3(a, b)) : null;
    return vertex && direction ? { origin: vertex, direction } : null;
  }
  const base = document.objects.find((item) => item.id === object.parents[1]);
  if (!base || !isEdge3D(base)) return null;
  const geometry = resolveEdgeLine3(document, base);
  if (!geometry) return null;
  if (object.kind === "perpendicular") {
    const reference = resolvePoint3(document, object.parents[2]);
    if (!reference) return null;
    const projected = add3(geometry.origin, scale3(geometry.direction, dot3(sub3(reference, geometry.origin), geometry.direction)));
    const direction = normalize3(sub3(reference, projected));
    return direction ? { origin: first, direction } : null;
  }
  if (object.kind === "common-perpendicular") {
    const other = document.objects.find((item) => item.id === object.parents[2]);
    const second = other && isEdge3D(other) ? resolveEdgeLine3(document, other) : null;
    const direction = second ? normalize3(cross3(geometry.direction, second.direction)) : null;
    return direction ? { origin: first, direction } : null;
  }
  return { origin: first, direction: geometry.direction };
}

export function resolveFacePlane3(document: SolidDocument, object: Face3D): { origin: Vec3; normal: Vec3 } | null {
  const first = resolvePoint3(document, object.parents[0]);
  if (!first) return null;
  if (!object.kind || object.kind === "polygon" || object.kind === "net" || object.kind === "extrusion") {
    const normal = polygonNormal3(solidPoints(document, object));
    return normal ? { origin: first, normal } : null;
  }
  if (object.kind === "point-line" || object.kind === "parallel" || object.kind === "perpendicular") {
    const target = document.objects.find((item) => item.id === object.parents[1]);
    if (target && isEdge3D(target)) {
      const line = resolveEdgeLine3(document, target);
      if (!line) return null;
      if (object.kind === "perpendicular") return { origin: first, normal: line.direction };
      const direction = normalize3(cross3(line.direction, sub3(first, line.origin)));
      return direction ? { origin: first, normal: direction } : null;
    }
    if (target && isFace3D(target)) {
      const plane = resolveFacePlane3(document, target);
      if (!plane) return null;
      return { origin: first, normal: object.kind === "parallel" ? plane.normal : normalize3(cross3(plane.normal, sub3(first, plane.origin))) ?? plane.normal };
    }
  }
  if (object.kind === "perpendicular-bisector") {
    const second = resolvePoint3(document, object.parents[1]);
    const direction = second ? normalize3(sub3(second, first)) : null;
    return second && direction ? { origin: midpoint3(first, second), normal: direction } : null;
  }
  return null;
}

export function resolveSphere3(document: SolidDocument, object: Sphere3D): { center: Vec3; radius: number } | null {
  const center = resolvePoint3(document, object.parents[0]);
  if (!center) return null;
  if (object.kind === "center-radius") return { center, radius: Math.max(0.1, object.radius ?? 2) };
  if (object.kind === "center-point") {
    const point = resolvePoint3(document, object.parents[1]);
    return point ? { center, radius: distance3(center, point) } : null;
  }
  if (object.kind === "inscribed") {
    const points = object.parents.map((id) => resolvePoint3(document, id)).filter((point): point is Vec3 => Boolean(point));
    if (points.length !== 4) return null;
    const [a, b, c, d] = points;
    const areas = [polygonArea3([b, c, d]), polygonArea3([a, c, d]), polygonArea3([a, b, d]), polygonArea3([a, b, c])];
    const total = areas.reduce((sum, area) => sum + area, 0);
    const volume = tetrahedronVolume(a, b, c, d);
    if (total < 1e-9 || volume < 1e-9) return null;
    const center = scale3(points.reduce((sum, point, index) => add3(sum, scale3(point, areas[index])), { x: 0, y: 0, z: 0 }), 1 / total);
    return { center, radius: 3 * volume / total };
  }
  const points = object.parents.map((id) => resolvePoint3(document, id)).filter((point): point is Vec3 => Boolean(point));
  if (points.length !== 4) return null;
  const [a,b,c,d] = points;
  // Solve |P-A|²=|P-B|²=|P-C|²=|P-D|² for the circumsphere centre.
  const rows = [b,c,d].map((point) => scale3(sub3(point, a), 2));
  const rhs = [b,c,d].map((point) => dot3(point,point) - dot3(a,a));
  const determinant = dot3(rows[0], cross3(rows[1], rows[2]));
  if (Math.abs(determinant) < 1e-8) return null;
  const centerOffset = scale3(add3(add3(scale3(cross3(rows[1],rows[2]),rhs[0]),scale3(cross3(rows[2],rows[0]),rhs[1])),scale3(cross3(rows[0],rows[1]),rhs[2])),1/determinant);
  const result = add3(a, centerOffset);
  return { center: result, radius: distance3(result, a) };
}

export function resolveCircle3(document: SolidDocument, object: Circle3D): { center: Vec3; normal: Vec3; radius: number; start: Vec3; end: Vec3 } | null {
  if (object.kind === "center-axis") {
    const center = resolvePoint3(document, object.parents[0]);
    const target = document.objects.find((item) => item.id === object.parents[1]);
    const sample = resolvePoint3(document, object.parents[2]);
    const axis = target && isEdge3D(target) ? resolveEdgeLine3(document, target) : null;
    if (!center || !axis || !sample) return null;
    const start = normalize3(sub3(sample, center));
    const radius = start ? distance3(center, sample) : 0;
    return start && radius > 1e-9 ? { center, normal: axis.direction, radius, start, end: start } : null;
  }
  const points = object.parents.map((id) => resolvePoint3(document, id)).filter((point): point is Vec3 => Boolean(point));
  if (points.length < 3) return null;
  const [a,b,c] = points;
  const ab = sub3(b,a);
  const ac = sub3(c,a);
  const normalRaw = cross3(ab,ac);
  const normal = normalize3(normalRaw);
  if (!normal) return null;
  const denominator = 2 * dot3(normalRaw,normalRaw);
  if (Math.abs(denominator) < 1e-9) return null;
  const offset = scale3(add3(scale3(cross3(ac,normalRaw),dot3(ab,ab)),scale3(cross3(normalRaw,ab),dot3(ac,ac))),1/denominator);
  const center = add3(a,offset);
  const start = normalize3(sub3(a,center));
  const end = normalize3(sub3(c,center));
  return start && end ? { center, normal, radius: distance3(center,a), start, end } : null;
}

export function isMeasure3D(object: SolidObject | undefined | null): object is Measure3D {
  return Boolean(object && (
    object.type === "distance3d"
    || object.type === "area3d"
    || object.type === "angle3d"
    || object.type === "volume3d"
  ));
}

export function resolvePoint3(document: SolidDocument, pointId: string): Vec3 | null {
  const map = solidMap(document);
  const object = map.get(pointId);
  if (!isPoint3D(object)) return null;
  if (object.kind === "free") return { x: object.x, y: object.y, z: object.z };
  const first = resolvePoint3(document, object.parents[0]);
  const second = resolvePoint3(document, object.parents[1]);
  if (!first || !second) return null;
  return midpoint3(first, second);
}

export function refreshSolid(document: SolidDocument): SolidDocument {
  const objects = document.objects.map((object) => {
    if (!isPoint3D(object) || object.kind === "free") return object;
    const resolved = resolvePoint3(document, object.id);
    if (!resolved) return object;
    return { ...object, x: resolved.x, y: resolved.y, z: resolved.z };
  });
  return { objects };
}

export function nextSolidLabel(document: SolidDocument, prefix: string, alphabet = false): string {
  const used = new Set(document.objects.map((object) => object.label));
  if (alphabet) {
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    for (let round = 0; round < 20; round += 1) {
      for (const letter of letters) {
        const candidate = round === 0 ? letter : `${letter}${round}`;
        if (!used.has(candidate)) return candidate;
      }
    }
  }
  for (let index = 1; index < 500; index += 1) {
    const candidate = `${prefix}${index}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${prefix}${document.objects.length + 1}`;
}

export function addPoint3(
  document: SolidDocument,
  coordinates: Vec3,
): { document: SolidDocument; id: string } {
  const id = createSolidId("point3d");
  const point: Point3D = {
    id,
    type: "point3d",
    label: nextSolidLabel(document, "P", true),
    kind: "free",
    ...coordinates,
    parents: [],
    visible: true,
  };
  return { document: refreshSolid({ objects: [...document.objects, point] }), id };
}

export function addEdge3(
  document: SolidDocument,
  firstPointId: string,
  secondPointId: string,
): { document: SolidDocument; id: string } {
  const id = createSolidId("edge3d");
  const edge: Edge3D = {
    id,
    type: "edge3d",
    label: nextSolidLabel(document, "e"),
    parents: [firstPointId, secondPointId],
    visible: true,
  };
  return { document: refreshSolid({ objects: [...document.objects, edge] }), id };
}

const FACE_COLORS = ["#5A95BF", "#D4A24C", "#7FB3D5", "#E8BD66", "#3D77A1", "#B8842F"];

/** 上底面与下底面按顶点顺序一一对应，使用 A 与 A₁ 的数学标记。 */
function labelPrismVertexPairs(document: SolidDocument, pointIds: string[]): SolidDocument {
  const lowerCount = pointIds.length / 2;
  const lowerLabels = new Map(document.objects.filter(isPoint3D).map((point) => [point.id, point.label]));
  const upperIds = new Map(pointIds.slice(lowerCount).map((id, index) => [id, pointIds[index]]));
  return {
    objects: document.objects.map((object) => {
      const lowerId = isPoint3D(object) ? upperIds.get(object.id) : undefined;
      const lowerLabel = lowerId ? lowerLabels.get(lowerId) : undefined;
      return lowerLabel ? { ...object, label: `${lowerLabel}₁` } : object;
    }),
  };
}

export function addFace3(
  document: SolidDocument,
  pointIds: string[],
  color?: string,
): { document: SolidDocument; id: string } {
  const id = createSolidId("face3d");
  const colorIndex = document.objects.filter((object) => isFace3D(object)).length % FACE_COLORS.length;
  const face: Face3D = {
    id,
    type: "face3d",
    label: nextSolidLabel(document, "f"),
    parents: [...pointIds],
    color: color || FACE_COLORS[colorIndex],
    visible: true,
  };
  return { document: refreshSolid({ objects: [...document.objects, face] }), id };
}

export function addMidpoint3(
  document: SolidDocument,
  firstPointId: string,
  secondPointId: string,
): { document: SolidDocument; id: string } {
  const id = createSolidId("point3d");
  const point: Point3D = {
    id,
    type: "point3d",
    label: nextSolidLabel(document, "M", true),
    kind: "midpoint",
    x: 0,
    y: 0,
    z: 0,
    parents: [firstPointId, secondPointId],
    visible: true,
  };
  return { document: refreshSolid({ objects: [...document.objects, point] }), id };
}

export function addMeasure3(
  document: SolidDocument,
  type: Measure3D["type"],
  parents: string[],
): { document: SolidDocument; id: string } {
  const id = createSolidId(type);
  const prefix = type === "distance3d" ? "d" : type === "area3d" ? "S" : type === "angle3d" ? "α" : "V";
  const measure: Measure3D = {
    id,
    type,
    label: nextSolidLabel(document, prefix),
    parents: [...parents],
    visible: true,
  };
  return { document: refreshSolid({ objects: [...document.objects, measure] }), id };
}

function appendBox(
  document: SolidDocument,
  size: Vec3,
  offset: Vec3 = { x: 0, y: 0, z: 0 },
): { document: SolidDocument; pointIds: string[] } {
  let next = document;
  const half = { x: size.x / 2, y: size.y / 2, z: size.z / 2 };
  const coordinates: Vec3[] = [
    { x: -half.x, y: -half.y, z: -half.z },
    { x: half.x, y: -half.y, z: -half.z },
    { x: half.x, y: half.y, z: -half.z },
    { x: -half.x, y: half.y, z: -half.z },
    { x: -half.x, y: -half.y, z: half.z },
    { x: half.x, y: -half.y, z: half.z },
    { x: half.x, y: half.y, z: half.z },
    { x: -half.x, y: half.y, z: half.z },
  ];
  const pointIds: string[] = [];
  for (const coordinate of coordinates) {
    const added = addPoint3(next, add3(coordinate, offset));
    next = added.document;
    pointIds.push(added.id);
  }
  const edges: [number, number][] = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  for (const [first, second] of edges) {
    next = addEdge3(next, pointIds[first], pointIds[second]).document;
  }
  const faces: number[][] = [
    [0, 3, 2, 1],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ];
  for (const face of faces) {
    next = addFace3(next, face.map((index) => pointIds[index])).document;
  }
  return { document: labelPrismVertexPairs(next, pointIds), pointIds };
}

export function addCuboid(
  document: SolidDocument,
  size: Vec3 = { x: 4, y: 3, z: 3 },
): { document: SolidDocument; pointIds: string[] } {
  const created = appendBox(document, size);
  const measured = addMeasure3(created.document, "volume3d", created.pointIds);
  return { document: measured.document, pointIds: created.pointIds };
}

export function addPrism(document: SolidDocument): { document: SolidDocument; pointIds: string[] } {
  let next = document;
  const base = [
    { x: -2, y: -1.5, z: -1.5 },
    { x: 2, y: -1.5, z: -1.5 },
    { x: 0, y: 2, z: -1.5 },
    { x: -2, y: -1.5, z: 1.5 },
    { x: 2, y: -1.5, z: 1.5 },
    { x: 0, y: 2, z: 1.5 },
  ];
  const pointIds: string[] = [];
  for (const coordinate of base) {
    const added = addPoint3(next, coordinate);
    next = added.document;
    pointIds.push(added.id);
  }
  const edgePairs: [number, number][] = [
    [0, 1], [1, 2], [2, 0],
    [3, 4], [4, 5], [5, 3],
    [0, 3], [1, 4], [2, 5],
  ];
  for (const [first, second] of edgePairs) {
    next = addEdge3(next, pointIds[first], pointIds[second]).document;
  }
  const faces = [
    [0, 2, 1],
    [3, 4, 5],
    [0, 1, 4, 3],
    [1, 2, 5, 4],
    [2, 0, 3, 5],
  ];
  for (const face of faces) {
    next = addFace3(next, face.map((index) => pointIds[index])).document;
  }
  return { document: labelPrismVertexPairs(next, pointIds), pointIds };
}

export function addPyramid(document: SolidDocument): { document: SolidDocument; pointIds: string[] } {
  let next = document;
  const coordinates: Vec3[] = [
    { x: -2, y: -1.5, z: -1.5 },
    { x: 2, y: -1.5, z: -1.5 },
    { x: 2, y: -1.5, z: 1.5 },
    { x: -2, y: -1.5, z: 1.5 },
    { x: 0, y: 2.4, z: 0 },
  ];
  const pointIds: string[] = [];
  for (const coordinate of coordinates) {
    const added = addPoint3(next, coordinate);
    next = added.document;
    pointIds.push(added.id);
  }
  const edgePairs: [number, number][] = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [0, 4], [1, 4], [2, 4], [3, 4],
  ];
  for (const [first, second] of edgePairs) {
    next = addEdge3(next, pointIds[first], pointIds[second]).document;
  }
  const faces = [
    [0, 3, 2, 1],
    [0, 1, 4],
    [1, 2, 4],
    [2, 3, 4],
    [3, 0, 4],
  ];
  for (const face of faces) {
    next = addFace3(next, face.map((index) => pointIds[index])).document;
  }
  return { document: next, pointIds };
}

function regularPolygonRing(radius: number, sides: number, z: number, phase = Math.PI / 2): Vec3[] {
  return Array.from({ length: sides }, (_, index) => {
    const angle = phase + (index / sides) * Math.PI * 2;
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, z };
  });
}

/** 底面多边形沿 offset 平移生成棱柱（含上下底面与侧面）。 */
function appendPrismSolid(
  document: SolidDocument,
  base: Vec3[],
  offset: Vec3,
): { document: SolidDocument; pointIds: string[] } {
  let next = document;
  const count = base.length;
  const coordinates = [...base, ...base.map((point) => add3(point, offset))];
  const pointIds: string[] = [];
  for (const coordinate of coordinates) {
    const added = addPoint3(next, coordinate);
    next = added.document;
    pointIds.push(added.id);
  }
  for (let index = 0; index < count; index += 1) {
    const nextIndex = (index + 1) % count;
    next = addEdge3(next, pointIds[index], pointIds[nextIndex]).document;
    next = addEdge3(next, pointIds[count + index], pointIds[count + nextIndex]).document;
    next = addEdge3(next, pointIds[index], pointIds[count + index]).document;
  }
  const faces: number[][] = [
    Array.from({ length: count }, (_, index) => count - 1 - index),
    Array.from({ length: count }, (_, index) => count + index),
  ];
  for (let index = 0; index < count; index += 1) {
    const nextIndex = (index + 1) % count;
    faces.push([index, nextIndex, count + nextIndex, count + index]);
  }
  for (const face of faces) {
    next = addFace3(next, face.map((index) => pointIds[index])).document;
  }
  return { document: labelPrismVertexPairs(next, pointIds), pointIds };
}

/** 底面多边形与顶点生成棱锥（含底面与侧面）。 */
function appendPyramidSolid(
  document: SolidDocument,
  base: Vec3[],
  apex: Vec3,
): { document: SolidDocument; pointIds: string[] } {
  let next = document;
  const count = base.length;
  const pointIds: string[] = [];
  for (const coordinate of [...base, apex]) {
    const added = addPoint3(next, coordinate);
    next = added.document;
    pointIds.push(added.id);
  }
  const apexIndex = count;
  for (let index = 0; index < count; index += 1) {
    const nextIndex = (index + 1) % count;
    next = addEdge3(next, pointIds[index], pointIds[nextIndex]).document;
    next = addEdge3(next, pointIds[index], pointIds[apexIndex]).document;
  }
  const faces: number[][] = [Array.from({ length: count }, (_, index) => count - 1 - index)];
  for (let index = 0; index < count; index += 1) {
    faces.push([index, (index + 1) % count, apexIndex]);
  }
  for (const face of faces) {
    next = addFace3(next, face.map((index) => pointIds[index])).document;
  }
  return { document: next, pointIds };
}

/** 正方体：三条棱长相等的长方体，同样附带体积度量。 */
export function addCube(
  document: SolidDocument,
  size = 3,
): { document: SolidDocument; pointIds: string[] } {
  return addCuboid(document, { x: size, y: size, z: size });
}

/** 平行六面体：底面为平行四边形、侧棱倾斜的六面体，附带体积度量。 */
export function addParallelepiped(
  document: SolidDocument,
): { document: SolidDocument; pointIds: string[] } {
  const base: Vec3[] = [
    { x: -2, y: -1.2, z: -1.5 },
    { x: 2, y: -1.2, z: -1.5 },
    { x: 2, y: 1.2, z: -1.5 },
    { x: -2, y: 1.2, z: -1.5 },
  ];
  const created = appendPrismSolid(document, base, { x: 0.9, y: 0.6, z: 3 });
  const measured = addMeasure3(created.document, "volume3d", created.pointIds);
  return { document: measured.document, pointIds: created.pointIds };
}

/** 正棱柱：底面为正多边形，侧面垂直于底面。 */
export function addRegularPrism(
  document: SolidDocument,
  sides = 6,
  radius = 1.8,
  height = 3,
): { document: SolidDocument; pointIds: string[] } {
  const count = Math.max(3, Math.min(24, Math.round(sides)));
  return appendPrismSolid(document, regularPolygonRing(radius, count, -height / 2), { x: 0, y: 0, z: height });
}

/** 三棱锥：底面为三角形的三棱锥。 */
export function addTetrahedron(
  document: SolidDocument,
): { document: SolidDocument; pointIds: string[] } {
  return appendPyramidSolid(document, regularPolygonRing(2, 3, -1.4), { x: 0, y: 0, z: 2 });
}

/** 保留圆周的几何分段，只隐藏密集锚点，避免将圆底误画成少边形。 */
function hideCircularBaseAnchors(
  document: SolidDocument,
  pointIds: string[],
  apex: boolean,
): SolidDocument {
  const hidden = new Set(apex ? pointIds.slice(0, -1) : pointIds);
  return {
    objects: document.objects.map((object) => isPoint3D(object) && hidden.has(object.id)
      ? { ...object, style: mergeGeoStyle(object.style, { hideAnchor: true, showLabel: false }) }
      : object),
  };
}

/** 圆柱：以足够细的圆周分段保持圆底外观，不显示密集顶点。 */
export function addCylinder(
  document: SolidDocument,
  radius = 1.6,
  height = 3.2,
  sides = 20,
): { document: SolidDocument; pointIds: string[] } {
  const created = appendPrismSolid(
    document,
    regularPolygonRing(radius, Math.max(8, Math.min(36, Math.round(sides))), -height / 2),
    { x: 0, y: 0, z: height },
  );
  return { document: hideCircularBaseAnchors(created.document, created.pointIds, false), pointIds: created.pointIds };
}

/** 圆锥：与圆柱保留同样的圆底外观，只显示可辨认的顶点。 */
export function addCone(
  document: SolidDocument,
  radius = 1.8,
  height = 3.2,
  sides = 20,
): { document: SolidDocument; pointIds: string[] } {
  const created = appendPyramidSolid(
    document,
    regularPolygonRing(radius, Math.max(8, Math.min(36, Math.round(sides))), -height / 2),
    { x: 0, y: 0, z: height / 2 },
  );
  return { document: hideCircularBaseAnchors(created.document, created.pointIds, true), pointIds: created.pointIds };
}

export function movePoint3(document: SolidDocument, pointId: string, coordinates: Vec3): SolidDocument {
  const map = solidMap(document);
  const object = map.get(pointId);
  if (!isPoint3D(object) || object.kind !== "free") return document;
  const objects = document.objects.map((item) =>
    item.id === pointId ? { ...item, ...coordinates } : item,
  );
  return refreshSolid({ objects });
}

export function deleteSolidObject(document: SolidDocument, objectId: string): SolidDocument {
  const removed = new Set<string>([objectId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const object of document.objects) {
      if (removed.has(object.id)) continue;
      if (object.parents.some((parentId) => removed.has(parentId))) {
        removed.add(object.id);
        changed = true;
      }
    }
  }
  return refreshSolid({
    objects: document.objects.filter((object) => !removed.has(object.id)),
  });
}

export function setSolidVisible(
  document: SolidDocument,
  objectId: string,
  visible: boolean,
): SolidDocument {
  return {
    objects: document.objects.map((object) =>
      object.id === objectId ? { ...object, visible } : object,
    ),
  };
}

/** 更新立体对象样式；面对象的 color 字段同步保存，便于既有逻辑继续读取。 */
export function setSolidStyle(
  document: SolidDocument,
  objectId: string,
  patch: unknown,
): SolidDocument {
  let changed = false;
  const objects = document.objects.map((object) => {
    if (object.id !== objectId) return object;
    const style = mergeGeoStyle(object.style, patch);
    if (JSON.stringify(style) === JSON.stringify(object.style || {})) return object;
    changed = true;
    if (isFace3D(object) && style.color) {
      return { ...object, color: style.color, style } as SolidObject;
    }
    return { ...object, style } as SolidObject;
  });
  return changed ? { objects } : document;
}

/** 重命名立体对象标签；空值或重名时返回原文档。 */
export function renameSolidObject(
  document: SolidDocument,
  objectId: string,
  label: string,
): SolidDocument {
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

export function solidPoints(document: SolidDocument, object: Edge3D | Face3D): Vec3[] {
  return object.parents
    .map((parentId) => resolvePoint3(document, parentId))
    .filter((point): point is Vec3 => Boolean(point));
}

export function solidObjectValue(
  document: SolidDocument,
  object: SolidObject,
): { value: number | null; unit: string; definition: string } {
  if (isPoint3D(object)) {
    const position = resolvePoint3(document, object.id);
    return {
      value: null,
      unit: "",
      definition: object.kind === "free"
        ? `顶点 (${formatNumber(object.x)}, ${formatNumber(object.y)}, ${formatNumber(object.z)})`
        : "中点",
    };
  }
  if (isSphere3D(object)) {
    const sphere = resolveSphere3(document, object);
    return { value: sphere ? 4 * Math.PI * sphere.radius ** 3 / 3 : null, unit: "体积", definition: "球" };
  }
  if (isCircle3D(object)) {
    const circle = resolveCircle3(document, object);
    return { value: circle ? circle.radius : null, unit: "半径", definition: object.kind === "arc" ? "空间圆弧" : object.kind === "sector" ? "空间扇形" : "空间圆" };
  }
  if (isSurface3D(object)) return { value: null, unit: "", definition: object.kind === "parametric" ? `曲面 ${object.expression ?? ""}` : "构造曲面" };
  if (isEdge3D(object)) {
    const first = resolvePoint3(document, object.parents[0]);
    const second = resolvePoint3(document, object.parents[1]);
    return {
      value: first && second ? distance3(first, second) : null,
      unit: "长度",
      definition: object.kind === "line" ? "空间直线" : object.kind === "ray" ? "空间射线" : object.kind === "parallel" ? "空间平行线" : object.kind === "perpendicular" ? "空间垂线" : object.kind === "vector" ? "向量" : "棱长",
    };
  }
  if (isFace3D(object)) {
    const points = solidPoints(document, object);
    return {
      value: polygonArea3(points),
      unit: "面积",
      definition: `${points.length} 边形面`,
    };
  }
  if (object.type === "distance3d") {
    const first = resolvePoint3(document, object.parents[0]);
    const second = resolvePoint3(document, object.parents[1]);
    return { value: first && second ? distance3(first, second) : null, unit: "长度", definition: "两点距离" };
  }
  if (object.type === "angle3d") {
    const first = resolvePoint3(document, object.parents[0]);
    const vertex = resolvePoint3(document, object.parents[1]);
    const second = resolvePoint3(document, object.parents[2]);
    return {
      value: first && vertex && second ? (angle3(first, vertex, second) * 180) / Math.PI : null,
      unit: "°",
      definition: "空间角",
    };
  }
  if (object.type === "area3d") {
    const face = solidMap(document).get(object.parents[0]);
    if (isFace3D(face)) {
      return { value: polygonArea3(solidPoints(document, face)), unit: "面积", definition: "面的面积" };
    }
    const points = object.parents
      .map((id) => resolvePoint3(document, id))
      .filter((point): point is Vec3 => Boolean(point));
    return { value: polygonArea3(points), unit: "面积", definition: "多边形面积" };
  }
  const resolvedPoints = object.parents
    .map((id) => resolvePoint3(document, id))
    .filter((point): point is Vec3 => Boolean(point));
  if (resolvedPoints.length === 4) {
    const [a, b, c, d] = resolvedPoints;
    return { value: tetrahedronVolume(a, b, c, d), unit: "体积", definition: "四面体体积" };
  }
  if (resolvedPoints.length === 8) {
    return { value: boxVolume(resolvedPoints), unit: "体积", definition: "长方体体积" };
  }
  return { value: null, unit: "体积", definition: "体积" };
}

export function visibleFaces(document: SolidDocument): { face: Face3D; points: Vec3[] }[] {
  const map = solidMap(document);
  return document.objects
    .filter((object): object is Face3D => isFace3D(object) && object.visible)
    .map((face) => ({
      face,
      points: face.parents
        .map((parentId) => resolvePoint3(document, parentId))
        .filter((point): point is Vec3 => Boolean(point)),
    }))
    .filter((entry) => entry.points.length >= 3 && entry.face.parents.every((id) => map.has(id)));
}
