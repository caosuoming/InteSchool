import { compileExpression } from "./expression";
import {
  add3,
  addEdge3,
  addFace3,
  addPoint3,
  createSolidId,
  cross3,
  distance3,
  dot3,
  isEdge3D,
  isFace3D,
  length3,
  nextSolidLabel,
  normalize3,
  refreshSolid,
  resolveSphere3,
  resolveEdgeLine3,
  resolveFacePlane3,
  resolveCircle3,
  resolvePoint3,
  scale3,
  sub3,
  type Circle3D,
  type Edge3D,
  type Face3D,
  type SolidDocument,
  type SolidObject,
  type Sphere3D,
  type Surface3D,
  type Vec3,
} from "./geometry3d";

export interface Construction3DResult {
  document: SolidDocument;
  id: string;
  pointIds?: string[];
}

function append(document: SolidDocument, object: SolidObject): Construction3DResult {
  return { document: refreshSolid({ objects: [...document.objects, object] }), id: object.id };
}

function points(document: SolidDocument, ids: string[]): Vec3[] | null {
  if (!ids.every((id) => Boolean(resolvePoint3(document, id)))) return null;
  return ids.map((id) => resolvePoint3(document, id)!);
}

export function addSpatialLine3D(
  document: SolidDocument,
  kind: NonNullable<Edge3D["kind"]>,
  parents: string[],
  referenceId?: string,
): Construction3DResult | null {
  const first = resolvePoint3(document, parents[0]);
  if (!first) return null;
  if (["edge", "line", "ray"].includes(kind)) {
    const coordinates = points(document, parents);
    if (parents.length !== 2 || new Set(parents).size !== 2 || !coordinates || distance3(coordinates[0], coordinates[1]) < 1e-9) return null;
  } else if (kind === "parallel" || kind === "perpendicular") {
    const base = document.objects.find((object) => object.id === referenceId);
    if (!base || !isEdge3D(base) || !resolveEdgeLine3(document, base)) return null;
    if (kind === "perpendicular" && (!parents[1] || !resolvePoint3(document, parents[1]))) return null;
  } else if (kind === "angle-bisector" && (parents.length !== 3 || new Set(parents).size !== 3 || !points(document, parents))) return null;
  const edge: Edge3D = {
    id: createSolidId("edge3d"), type: "edge3d", label: nextSolidLabel(document, "e"),
    kind, parents: [...parents] as [string, string], visible: true,
    style: kind === "edge" ? undefined : { lineWidth: 2 },
  };
  if (kind === "common-perpendicular") {
    const firstLine = document.objects.find((object) => object.id === parents[0]);
    const secondLine = document.objects.find((object) => object.id === parents[1]);
    if (!firstLine || !isEdge3D(firstLine) || !secondLine || !isEdge3D(secondLine)) return null;
    const a = resolveEdgeLine3(document, firstLine);
    const b = resolveEdgeLine3(document, secondLine);
    const direction = a && b ? normalize3(cross3(a.direction, b.direction)) : null;
    if (!direction) return null;
    const start = addPoint3(document, a.origin);
    const end = addPoint3(start.document, add3(a.origin, direction));
    edge.parents = [start.id, end.id];
    edge.kind = "line";
    return append(end.document, edge);
  }
  if (kind === "parallel" || kind === "perpendicular") edge.parents = [parents[0], referenceId!, parents[1] ?? parents[0]];
  return resolveEdgeLine3({ objects: [...document.objects, edge] }, edge) ? append(document, edge) : null;
}

export function addSpatialVector3D(document: SolidDocument, firstId: string, secondId: string): Construction3DResult | null {
  const created = addSpatialLine3D(document, "ray", [firstId, secondId]);
  if (!created) return null;
  return { ...created, document: { objects: created.document.objects.map((object) => object.id === created.id ? { ...object, kind: "ray", style: { ...object.style, arrow: true } } as SolidObject : object) } };
}

export function addSpatialPlane3D(document: SolidDocument, kind: NonNullable<Face3D["kind"]>, parents: string[]): Construction3DResult | null {
  if (kind === "point-line") {
    const line = document.objects.find((object) => object.id === parents[1]);
    if (!resolvePoint3(document, parents[0]) || !line || !isEdge3D(line)) return null;
  } else if (kind === "parallel" || kind === "perpendicular") {
    const plane = document.objects.find((object) => object.id === parents[1]);
    if (!resolvePoint3(document, parents[0]) || !plane || !isFace3D(plane) || !resolveFacePlane3(document, plane)) return null;
  } else if (kind === "perpendicular-bisector" && (parents.length !== 2 || !points(document, parents) || parents[0] === parents[1])) return null;
  const face: Face3D = {
    id: createSolidId("face3d"), type: "face3d", label: nextSolidLabel(document, "f"), kind,
    parents, color: "#7fb3d5", visible: true, style: { fillOpacity: 0.12 },
  };
  return resolveFacePlane3({ objects: [...document.objects, face] }, face) ? append(document, face) : null;
}

export function addSphere3D(document: SolidDocument, kind: Sphere3D["kind"], parents: string[], radius = 2): Construction3DResult | null {
  const required = kind === "center-radius" ? 1 : kind === "center-point" ? 2 : 4;
  if (parents.length !== required || new Set(parents).size !== required || !points(document, parents)) return null;
  const sphere: Sphere3D = {
    id: createSolidId("sphere3d"), type: "sphere3d", label: nextSolidLabel(document, "S"), kind,
    parents, radius: Math.max(0.1, Math.min(50, radius)), visible: true,
    style: { color: "#5a95bf", fillOpacity: 0.12, lineWidth: 1.4 },
  };
  return resolveSphere3({ objects: [...document.objects, sphere] }, sphere) ? append(document, sphere) : null;
}

export function addSpatialCircle3D(document: SolidDocument, kind: Circle3D["kind"], parents: string[]): Construction3DResult | null {
  if (parents.length !== 3 || new Set(parents).size !== 3) return null;
  if (kind === "center-axis") {
    const axis = document.objects.find((object) => object.id === parents[1]);
    if (!axis || !isEdge3D(axis) || !resolveEdgeLine3(document, axis) || !resolvePoint3(document, parents[0]) || !resolvePoint3(document, parents[2])) return null;
  } else if (!points(document, parents)) return null;
  const circle: Circle3D = {
    id: createSolidId("circle3d"), type: "circle3d", label: nextSolidLabel(document, "c"), kind,
    parents, visible: true, style: { color: "#6b46c1", fillOpacity: kind === "sector" ? 0.18 : 0 },
  };
  return append(document, circle);
}

export function extrudeFace3D(document: SolidDocument, faceId: string, targetId: string, pyramid = false): Construction3DResult | null {
  const face = document.objects.find((object) => object.id === faceId);
  const target = resolvePoint3(document, targetId);
  if (!face || !isFace3D(face) || !target || face.parents.length < 3) return null;
  const base = face.parents.map((id) => resolvePoint3(document, id)).filter((point): point is Vec3 => Boolean(point));
  const center = scale3(base.reduce(add3, { x: 0, y: 0, z: 0 }), 1 / base.length);
  const offset = sub3(target, center);
  if (length3(offset) < 1e-9) return null;
  let next = document;
  const topIds: string[] = [];
  if (pyramid) {
    const added = addPoint3(next, target);
    next = added.document;
    topIds.push(added.id);
  } else {
    for (const point of base) {
      const added = addPoint3(next, add3(point, offset));
      next = added.document;
      topIds.push(added.id);
    }
  }
  const edgePairs: [string, string][] = [];
  if (!pyramid) {
    const top = addFace3(next, topIds, face.color);
    next = top.document;
    for (let index = 0; index < base.length; index += 1) {
      const following = (index + 1) % base.length;
      edgePairs.push([face.parents[index], topIds[index]], [topIds[index], topIds[following]]);
      const side = addFace3(next, [face.parents[index], face.parents[following], topIds[following], topIds[index]], face.color);
      next = side.document;
    }
  } else {
    for (let index = 0; index < base.length; index += 1) {
      const following = (index + 1) % base.length;
      edgePairs.push([face.parents[index], topIds[0]]);
      const side = addFace3(next, [face.parents[index], face.parents[following], topIds[0]], face.color);
      next = side.document;
    }
  }
  for (const [a,b] of edgePairs) next = addEdge3(next, a, b).document;
  return { document: next, id: pyramid ? topIds[0] : topIds[0], pointIds: topIds };
}

export function addNet3D(document: SolidDocument, faceId: string): Construction3DResult | null {
  const face = document.objects.find((object) => object.id === faceId);
  if (!face || !isFace3D(face) || face.parents.length < 3) return null;
  const base = face.parents.map((id) => resolvePoint3(document, id)).filter((point): point is Vec3 => Boolean(point));
  if (base.length !== 3 && base.length !== 4) return null;
  const edge = sub3(base[1], base[0]);
  const length = length3(edge);
  if (length < 1e-9) return null;
  const direction = scale3(edge, 1 / length);
  const normal = normalize3(cross3(edge, sub3(base[2], base[0]))) ?? { x: 0, y: 0, z: 1 };
  const other = normalize3(cross3(normal, direction)) ?? { x: 0, y: 1, z: 0 };
  const shift = scale3(direction, length + 0.4);
  const moved = base.map((point) => add3(point, shift));
  const pointsToAdd = base.length === 3
    ? [moved[0], moved[1], moved[2], add3(moved[0], scale3(other, length)), add3(moved[1], scale3(other, length))]
    : [moved[0], moved[1], moved[2], moved[3], add3(moved[0], scale3(other, length)), add3(moved[1], scale3(other, length)), add3(moved[2], scale3(other, length)), add3(moved[3], scale3(other, length))];
  let next = document;
  const ids: string[] = [];
  for (const point of pointsToAdd) { const added = addPoint3(next, point); next = added.document; ids.push(added.id); }
  const count = base.length;
  const first = addFace3(next, ids.slice(0, count), face.color);
  next = first.document;
  const second = addFace3(next, [...ids.slice(count, count + 2), ...ids.slice(count, count + 4).reverse()], face.color);
  next = second.document;
  return { document: next, id: first.id, pointIds: ids };
}

export function addParametricSurface3D(document: SolidDocument, expression = "4 - x^2 - y^2"): Construction3DResult {
  compileExpression(expression.replace(/^z\s*=\s*/i, ""));
  return append(document, {
    id: createSolidId("surface3d"), type: "surface3d", label: nextSolidLabel(document, "z"),
    kind: "parametric", expression: expression.replace(/^z\s*=\s*/i, ""), parents: [], visible: true,
    style: { color: "#2c5a80", fillOpacity: 0.18 },
  });
}

export function parametricSurfaceSamples3D(object: Surface3D): { points: Vec3[]; indices: number[][] } {
  let evaluate: ReturnType<typeof compileExpression>;
  try { evaluate = compileExpression(object.expression ?? "0"); } catch { return { points: [], indices: [] }; }
  const count = 18;
  const points: Vec3[] = [];
  for (let row = 0; row <= count; row += 1) {
    for (let column = 0; column <= count; column += 1) {
      const x = -4 + column / count * 8;
      const y = -4 + row / count * 8;
      let z = Number.NaN;
      try { z = evaluate({ x, y }); } catch { /* 保持该采样点未定义 */ }
      points.push({ x, y, z: Number.isFinite(z) && Math.abs(z) < 100 ? z : 0 });
    }
  }
  const indices: number[][] = [];
  for (let row = 0; row < count; row += 1) for (let column = 0; column < count; column += 1) {
    const start = row * (count + 1) + column;
    indices.push([start, start + 1, start + count + 2, start + count + 1]);
  }
  return { points, indices };
}

export function addRuledSurface3D(document: SolidDocument, firstEdgeId: string, secondEdgeId: string): Construction3DResult | null {
  const first = document.objects.find((object) => object.id === firstEdgeId);
  const second = document.objects.find((object) => object.id === secondEdgeId);
  if (!first || !isEdge3D(first) || !second || !isEdge3D(second)) return null;
  return append(document, {
    id: createSolidId("surface3d"), type: "surface3d", label: nextSolidLabel(document, "r"),
    kind: "ruled", parents: [firstEdgeId, secondEdgeId], visible: true, style: { color: "#d4a24c", fillOpacity: 0.2 },
  });
}

export function ruledSurfaceSamples3D(document: SolidDocument, object: Surface3D): { points: Vec3[]; indices: number[][] } {
  const first = document.objects.find((item) => item.id === object.parents[0]);
  const second = document.objects.find((item) => item.id === object.parents[1]);
  if (!first || !isEdge3D(first) || !second || !isEdge3D(second)) return { points: [], indices: [] };
  const a = first.parents.map((id) => resolvePoint3(document, id));
  const b = second.parents.map((id) => resolvePoint3(document, id));
  if (!a[0] || !a[1] || !b[0] || !b[1]) return { points: [], indices: [] };
  const count = 16;
  const points: Vec3[] = [];
  const indices: number[][] = [];
  for (let index = 0; index <= count; index += 1) {
    const t = index / count;
    points.push(add3(scale3(a[0], 1 - t), scale3(a[1], t)), add3(scale3(b[0], 1 - t), scale3(b[1], t)));
    if (index < count) indices.push([index * 2, index * 2 + 1, index * 2 + 3, index * 2 + 2]);
  }
  return { points, indices };
}


export function addPlaneIntersection3D(document: SolidDocument, firstFaceId: string, secondFaceId: string): Construction3DResult | null {
  const first = document.objects.find((object) => object.id === firstFaceId);
  const second = document.objects.find((object) => object.id === secondFaceId);
  if (!first || !isFace3D(first) || !second || !isFace3D(second)) return null;
  const a = resolveFacePlane3(document, first);
  const b = resolveFacePlane3(document, second);
  if (!a || !b) return null;
  const direction = normalize3(cross3(a.normal, b.normal));
  if (!direction) return null;
  const da = dot3(a.normal, a.origin);
  const db = dot3(b.normal, b.origin);
  const base = scale3(add3(scale3(a.normal, da), scale3(b.normal, db)), 0.5);
  const rows = [a.normal, b.normal, direction];
  const rhs = [da, db, dot3(direction, base)];
  const determinant = dot3(rows[0], cross3(rows[1], rows[2]));
  if (Math.abs(determinant) < 1e-8) return null;
  const offset = scale3(add3(add3(scale3(cross3(rows[1], rows[2]), rhs[0]), scale3(cross3(rows[2], rows[0]), rhs[1])), scale3(cross3(rows[0], rows[1]), rhs[2])), 1 / determinant);
  const start = addPoint3(document, offset);
  const end = addPoint3(start.document, add3(offset, direction));
  return addSpatialLine3D(end.document, "line", [start.id, end.id]);
}

function rotateAroundAxis(point: Vec3, origin: Vec3, axis: Vec3, angle: number): Vec3 {
  const relative = sub3(point, origin);
  return add3(origin, add3(add3(scale3(relative, Math.cos(angle)), scale3(cross3(axis, relative), Math.sin(angle))), scale3(axis, dot3(axis, relative) * (1 - Math.cos(angle)))));
}

export function addRevolutionSurface3D(document: SolidDocument, circleId: string, axisId: string): Construction3DResult | null {
  const circle = document.objects.find((object) => object.id === circleId);
  const axis = document.objects.find((object) => object.id === axisId);
  if (!circle || circle.type !== "circle3d" || !axis || !isEdge3D(axis) || !resolveCircle3(document, circle) || !resolveEdgeLine3(document, axis)) return null;
  return append(document, {
    id: createSolidId("surface3d"), type: "surface3d", label: nextSolidLabel(document, "r"), kind: "revolution",
    parents: [circleId, axisId], visible: true, style: { color: "#5a95bf", fillOpacity: 0.16 },
  });
}

export function revolutionSurfaceSamples3D(document: SolidDocument, object: Surface3D): { points: Vec3[]; indices: number[][] } {
  const circleObject = document.objects.find((item) => item.id === object.parents[0]);
  const axisObject = document.objects.find((item) => item.id === object.parents[1]);
  if (!circleObject || circleObject.type !== "circle3d" || !axisObject || !isEdge3D(axisObject)) return { points: [], indices: [] };
  const circle = resolveCircle3(document, circleObject);
  const axis = resolveEdgeLine3(document, axisObject);
  if (!circle || !axis) return { points: [], indices: [] };
  const other = normalize3(cross3(circle.normal, circle.start)) ?? { x: 0, y: 1, z: 0 };
  const points: Vec3[] = [];
  const indices: number[][] = [];
  const around = 24;
  const along = 32;
  for (let ring = 0; ring <= along; ring += 1) {
    const angle = ring / along * Math.PI * 2;
    const source = add3(circle.center, add3(scale3(circle.start, Math.cos(angle) * circle.radius), scale3(other, Math.sin(angle) * circle.radius)));
    for (let index = 0; index <= around; index += 1) points.push(rotateAroundAxis(source, axis.origin, axis.direction, index / around * Math.PI * 2));
  }
  for (let ring = 0; ring < along; ring += 1) for (let index = 0; index < around; index += 1) {
    const start = ring * (around + 1) + index;
    indices.push([start, start + 1, start + around + 2, start + around + 1]);
  }
  return { points, indices };
}

export type Transform3DOperation = "reflect-plane" | "rotate-axis" | "translate" | "dilate" | "project";

export function transformSpatialPoint3D(document: SolidDocument, pointId: string, operation: Transform3DOperation, referenceIds: string[], parameter = 90): Construction3DResult | null {
  const point = resolvePoint3(document, pointId);
  if (!point) return null;
  let coordinate: Vec3 | null = null;
  if (operation === "reflect-plane" || operation === "project") {
    const plane = document.objects.find((object) => object.id === referenceIds[0]);
    const resolved = plane && isFace3D(plane) ? resolveFacePlane3(document, plane) : null;
    if (!resolved) return null;
    const distance = dot3(sub3(point, resolved.origin), resolved.normal);
    coordinate = operation === "project"
      ? sub3(point, scale3(resolved.normal, distance))
      : sub3(point, scale3(resolved.normal, 2 * distance));
  } else if (operation === "translate") {
    const first = resolvePoint3(document, referenceIds[0]);
    const second = resolvePoint3(document, referenceIds[1]);
    if (!first || !second) return null;
    coordinate = add3(point, sub3(second, first));
  } else if (operation === "dilate") {
    const center = resolvePoint3(document, referenceIds[0]);
    if (!center) return null;
    coordinate = add3(center, scale3(sub3(point, center), parameter));
  } else {
    const axis = document.objects.find((object) => object.id === referenceIds[0]);
    const line = axis && isEdge3D(axis) ? resolveEdgeLine3(document, axis) : null;
    if (!line) return null;
    const projection = add3(line.origin, scale3(line.direction, dot3(sub3(point, line.origin), line.direction)));
    const relative = sub3(point, projection);
    const angle = parameter * Math.PI / 180;
    const rotated = add3(add3(scale3(relative, Math.cos(angle)), scale3(cross3(line.direction, relative), Math.sin(angle))), scale3(line.direction, dot3(line.direction, relative) * (1 - Math.cos(angle))));
    coordinate = add3(projection, rotated);
  }
  return coordinate ? addPoint3(document, coordinate) : null;
}
