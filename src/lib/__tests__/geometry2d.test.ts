import { describe, expect, it } from "vitest";
import {
  addCircle,
  addDerivedLinear,
  addFunction,
  addIntersectionPoint,
  addLinear,
  addMeasurement,
  addMidpoint,
  addPoint,
  addPolygon,
  cloneDocument,
  createObjectId,
  deleteObject,
  distance,
  distanceToLine,
  distanceToSegment,
  functionSamples,
  isCircle,
  isLinear,
  isPoint,
  isPolygon,
  lineCircleIntersections,
  lineIntersection,
  linearBounds,
  midpoint,
  movePoint,
  objectValue,
  pointById,
  polygonArea,
  renameObject,
  setObjectStyle,
  polygonCentroid,
  polygonPoints,
  refreshDocument,
  resolveCircleGeometry,
  resolveLinearGeometry,
  resolvePointCoordinates,
  rotateVector,
  screenToWorld,
  setObjectVisible,
  worldToScreen,
  type GeoDocument,
  type ViewTransform,
} from "@/lib/geometry2d";
import {
  apply2DToolClick,
  finishPolygon2D,
  hitTest2D,
  measurementAnchor2D,
  nearestPoint2D,
  nonPointHit2D,
  objectHitDistance2D,
  pointInScreenPolygon,
  type Tool2D,
} from "@/lib/geometry2d-tools";

const transform: ViewTransform = { scale: 40, originX: 300, originY: 240 };
const viewport = { width: 600, height: 480 };

function screenOf(x: number, y: number) {
  return worldToScreen({ x, y }, transform);
}

function buildTriangle() {
  let document: GeoDocument = { objects: [] };
  const a = addPoint(document, { x: -2, y: -1 });
  document = a.document;
  const b = addPoint(document, { x: 3, y: -1 });
  document = b.document;
  const c = addPoint(document, { x: 0, y: 2 });
  document = c.document;
  return { document, a: a.id, b: b.id, c: c.id };
}

function pick(document: GeoDocument, world: { x: number; y: number }, tool: Tool2D, objectId: string | null = null) {
  const screen = worldToScreen(world, transform);
  const pointId = nearestPoint2D(document, screen, transform);
  const nonPoint = pointId ? null : nonPointHit2D(document, screen, transform, viewport);
  return apply2DToolClick({
    document,
    tool,
    world,
    screen,
    transform,
    viewport,
    pendingIds: [],
    hitId: pointId || nonPoint,
    pointId,
    objectId,
  });
}

describe("geometry2d core", () => {
  it("creates points, lines, circles and polygons", () => {
    const triangle = buildTriangle();
    expect(triangle.document.objects).toHaveLength(3);
    expect(isPoint(triangle.document.objects[0])).toBe(true);

    const segment = addLinear(triangle.document, "segment", triangle.a, triangle.b);
    expect(isLinear(segment.document.objects[3])).toBe(true);
    const line = addLinear(segment.document, "line", triangle.a, triangle.b);
    const ray = addLinear(line.document, "ray", triangle.a, triangle.c);
    const circle = addCircle(ray.document, triangle.a, triangle.b);
    const polygon = addPolygon(circle.document, [triangle.a, triangle.b, triangle.c]);
    expect(isCircle(polygon.document.objects[6])).toBe(true);
    expect(isPolygon(polygon.document.objects[7])).toBe(true);
    expect(polygon.document.objects[7].label).toBe("poly1");
    expect(cloneDocument(polygon.document)).toEqual(polygon.document);
    expect(createObjectId("x")).toContain("x-");
  });

  it("computes intersections between lines and circles", () => {
    const triangle = buildTriangle();
    const first = addLinear(triangle.document, "line", triangle.a, triangle.b);
    const second = addLinear(first.document, "line", triangle.b, triangle.c);
    const intersection = addIntersectionPoint(second.document, first.id, second.id, { x: 3, y: -1 });
    expect(intersection).not.toBeNull();
    const point = pointById(intersection!.document, intersection!.id);
    expect(point!.x).toBeCloseTo(3);
    expect(point!.y).toBeCloseTo(-1);

    const circle = addCircle(intersection!.document, triangle.a, triangle.b);
    const lineCircle = addIntersectionPoint(circle.document, second.id, circle.id, { x: -4.8, y: 0 });
    expect(lineCircle).not.toBeNull();
    const secondCircle = addCircle(circle.document, triangle.b, triangle.a);
    const circleCircle = addIntersectionPoint(secondCircle.document, circle.id, secondCircle.id, { x: 0, y: 0 });
    expect(circleCircle).not.toBeNull();
    const parallel = addDerivedLinear(circle.document, "line", "parallel", triangle.c, first.id);
    const noIntersection = addIntersectionPoint(parallel.document, parallel.id, first.id, { x: 0, y: 0 });
    expect(noIntersection).toBeNull();
  });

  it("handles degenerate intersections and geometry helpers", () => {
    expect(lineIntersection(
      { origin: { x: 0, y: 0 }, direction: { x: 1, y: 0 } },
      { origin: { x: 0, y: 1 }, direction: { x: 1, y: 0 } },
    )).toBeNull();
    expect(lineCircleIntersections(
      { origin: { x: 0, y: 5 }, direction: { x: 1, y: 0 } },
      { x: 0, y: 0 },
      2,
    )).toEqual([]);
    expect(lineCircleIntersections(
      { origin: { x: 0, y: 1 }, direction: { x: 1, y: 0 } },
      { x: 0, y: 0 },
      1,
    )).toHaveLength(1);
    expect(lineCircleIntersections(
      { origin: { x: -3, y: 0 }, direction: { x: 1, y: 0 } },
      { x: 0, y: 0 },
      2,
    )).toHaveLength(2);
    expect(midpoint({ x: 0, y: 0 }, { x: 4, y: 2 })).toEqual({ x: 2, y: 1 });
    expect(rotateVector({ x: 1, y: 0 }, Math.PI / 2)).toEqual({ x: expect.closeTo(0, 6), y: 1 });
    expect(polygonArea([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 2 }])).toBe(2);
    expect(polygonCentroid([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 2 }])).toEqual({ x: 2 / 3, y: 2 / 3 });
    expect(polygonCentroid([{ x: 0, y: 0 }, { x: 2, y: 0 }])).toEqual({ x: 1, y: 0 });
    expect(distanceToSegment({ x: 0, y: 5 }, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(5);
    expect(distanceToSegment({ x: 1, y: 3 }, { x: 0, y: 0 }, { x: 2, y: 0 })).toBe(3);
    expect(distanceToLine({ x: 0, y: 3 }, { origin: { x: 0, y: 0 }, direction: { x: 1, y: 0 } })).toBe(3);
    expect(screenToWorld(worldToScreen({ x: 2, y: 3 }, transform), transform)).toEqual({ x: 2, y: 3 });
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });

  it("resolves dependent points, lines and circles", () => {
    const triangle = buildTriangle();
    const midpointAdded = addMidpoint(triangle.document, triangle.a, triangle.b);
    const m = pointById(midpointAdded.document, midpointAdded.id);
    expect(m).toEqual({ x: 0.5, y: -1 });
    expect(midpointAdded.document.objects.find((o) => o.id === midpointAdded.id)?.label).toBe("D");

    const line = addLinear(midpointAdded.document, "line", triangle.a, triangle.b);
    const perpendicular = addDerivedLinear(line.document, "line", "perpendicular", triangle.c, line.id);
    const geometry = resolveLinearGeometry(perpendicular.document, perpendicular.id);
    expect(geometry).not.toBeNull();
    expect(geometry!.origin).toEqual({ x: 0, y: 2 });
    expect(geometry!.direction.x).toBeCloseTo(0);
    expect(Math.abs(geometry!.direction.y)).toBeCloseTo(1);

    const parallel = addDerivedLinear(perpendicular.document, "line", "parallel", triangle.c, line.id);
    const parallelGeometry = resolveLinearGeometry(parallel.document, parallel.id);
    expect(parallelGeometry!.direction.x).toBeCloseTo(1);

    const circle = addCircle(parallel.document, triangle.a, triangle.b);
    expect(resolveCircleGeometry(circle.document, circle.id)).toEqual({
      center: { x: -2, y: -1 },
      radius: 5,
    });

    // self-referencing guard
    const broken: GeoDocument = {
      objects: [{
        id: "l1", type: "line", label: "l1", kind: "parallel",
        parents: ["missing", "l1"], visible: true,
      }],
    };
    expect(resolveLinearGeometry(broken, "l1")).toBeNull();
    expect(resolvePointCoordinates(broken, "nope")).toBeNull();
  });

  it("moves free points and refreshes dependents; deletes cascades", () => {
    const triangle = buildTriangle();
    const midpointAdded = addMidpoint(triangle.document, triangle.a, triangle.b);
    const moved = movePoint(midpointAdded.document, triangle.a, { x: -4, y: -3 });
    expect(pointById(moved, midpointAdded.id)).toEqual({ x: -0.5, y: -2 });
    // moving a dependent point does not change it
    expect(movePoint(moved, midpointAdded.id, { x: 0, y: 0 })).toBe(moved);

    const segment = addLinear(moved, "segment", triangle.a, triangle.b);
    const polygon = addPolygon(segment.document, [triangle.a, triangle.b, triangle.c]);
    const deleted = deleteObject(polygon.document, triangle.a);
    expect(deleted.objects.some((object) => object.id === triangle.a)).toBe(false);
    expect(deleted.objects.some((object) => object.id === midpointAdded.id)).toBe(false);
    expect(deleted.objects.some((object) => object.id === segment.id)).toBe(false);
    expect(deleted.objects.some((object) => object.id === polygon.id)).toBe(false);
    expect(deleted.objects.some((object) => object.id === triangle.b)).toBe(true);

    const hidden = setObjectVisible(polygon.document, triangle.b, false);
    expect(hidden.objects.find((object) => object.id === triangle.b)?.visible).toBe(false);
    expect(refreshDocument(polygon.document).objects).toHaveLength(polygon.document.objects.length);
  });

  it("describes object values and linear bounds", () => {
    const triangle = buildTriangle();
    const segment = addLinear(triangle.document, "segment", triangle.a, triangle.b);
    const line = addLinear(segment.document, "line", triangle.a, triangle.c);
    const ray = addLinear(line.document, "ray", triangle.a, triangle.b);
    const circle = addCircle(ray.document, triangle.a, triangle.b);
    const polygon = addPolygon(circle.document, [triangle.a, triangle.b, triangle.c]);
    const midpointAdded = addMidpoint(polygon.document, triangle.a, triangle.b);
    const document = midpointAdded.document;

    const object = (type: string) => document.objects.find((item) => item.type === type)!;
    expect(objectValue(document, object("point")).value).toBeNull();
    expect(objectValue(document, object("point")).definition).toContain("自由点");
    expect(objectValue(document, document.objects.find((o) => o.id === midpointAdded.id)!).definition).toContain("中点");
    expect(objectValue(document, object("segment")).value).toBeCloseTo(5);
    expect(objectValue(document, object("circle")).value).toBeCloseTo(5);
    expect(objectValue(document, object("circle")).unit).toBe("半径");
    expect(objectValue(document, object("polygon")).value).toBeCloseTo(7.5);
    expect(objectValue(document, object("polygon")).unit).toBe("面积");
    expect(objectValue(document, object("line")).value).toBeNull();
    expect(objectValue(document, object("ray")).value).toBeNull();
    expect(polygonPoints(document, document.objects.find((o) => o.type === "polygon") as never)).toHaveLength(3);

    const measurement = addMeasurement(document, "length", [triangle.a, triangle.b]);
    expect(objectValue(measurement.document, measurement.document.objects.at(-1)!).value).toBeCloseTo(5);
    const angle = addMeasurement(measurement.document, "angle", [triangle.a, triangle.c, triangle.b]);
    expect(objectValue(angle.document, angle.document.objects.at(-1)!).value).toBeCloseTo(78.6900675);
    const area = addMeasurement(angle.document, "area", [polygon.id]);
    expect(objectValue(area.document, area.document.objects.at(-1)!).value).toBeCloseTo(7.5);

    const functionAdded = addFunction(area.document, "y = x^2");
    expect(objectValue(functionAdded.document, functionAdded.document.objects.at(-1)!).definition).toContain("x^2");
    expect(() => addFunction(area.document, "((((")).toThrow();
  });

  it("samples functions with discontinuities", () => {
    const added = addFunction({ objects: [] }, "1/x");
    const fn = added.document.objects[0];
    expect(fn.type).toBe("function");
    if (fn.type === "function") {
      const segments = functionSamples(fn, -2, 2, 40);
      expect(segments.length).toBeGreaterThanOrEqual(2);
      expect(segments.flat().every((point) => Number.isFinite(point.y))).toBe(true);
    }
    const broken = { id: "f1", type: "function" as const, label: "f1", expression: "(((", visible: true };
    expect(functionSamples(broken, -1, 1)).toEqual([]);
  });

  it("computes linear bounds for segments, rays and lines", () => {
    const triangle = buildTriangle();
    const segment = addLinear(triangle.document, "segment", triangle.a, triangle.b);
    const bounds = linearBounds(segment.document, segment.document.objects[3] as never, viewport, transform);
    expect(bounds!.x1).toBeLessThan(bounds!.x2);

    const line = addLinear(triangle.document, "line", triangle.a, triangle.b);
    const lineBounds = linearBounds(line.document, line.document.objects[3] as never, viewport, transform);
    expect(lineBounds!.x2 - lineBounds!.x1).toBeGreaterThan(viewport.width);

    const ray = addLinear(triangle.document, "ray", triangle.a, triangle.b);
    const rayBounds = linearBounds(ray.document, ray.document.objects[3] as never, viewport, transform);
    expect(rayBounds!.x1).toBeCloseTo(screenOf(-2, -1).x);
    expect(linearBounds(triangle.document, {
      id: "x", type: "line", label: "x", kind: "parallel", parents: [], visible: true,
    }, viewport, transform)).toBeNull();
  });

  it("computes hit tests for points, lines, circles, polygons, functions and measurements", () => {
    const triangle = buildTriangle();
    const document = triangle.document;
    const aScreen = screenOf(-2, -1);
    expect(nearestPoint2D(document, aScreen, transform)).toBe(triangle.a);
    expect(nearestPoint2D(document, { x: 0, y: 0 }, transform)).toBeNull();

    const segment = addLinear(document, "segment", triangle.a, triangle.b);
    const line = addLinear(segment.document, "line", triangle.a, triangle.c);
    const ray = addLinear(line.document, "ray", triangle.a, triangle.b);
    const circle = addCircle(ray.document, triangle.a, triangle.b);
    const polygon = addPolygon(circle.document, [triangle.a, triangle.b, triangle.c]);
    const added = polygon.document;

    expect(hitTest2D(added, screenOf(0.5, -1), transform, viewport)).not.toBeNull();
    expect(nonPointHit2D(added, screenOf(0.5, -1), transform, viewport)).not.toBeNull();
    // inside polygon
    expect(hitTest2D(added, screenOf(0.3, 0), transform, viewport)).toBe(polygon.id);
    // circle edge
    expect(objectHitDistance2D(added, added.objects.find((o) => o.id === circle.id)!, screenOf(-2, 4), transform, viewport)).not.toBeNull();
    // ray near both sides
    const rayObject = added.objects.find((o) => o.id === ray.id)!;
    expect(objectHitDistance2D(added, rayObject, screenOf(5, -1 + 0.0001), transform, viewport)).not.toBeNull();
    expect(objectHitDistance2D(added, rayObject, screenOf(-8, -1), transform, viewport)).toBeNull();

    // function hit
    const fn = addFunction(added, "x");
    const fnHit = objectHitDistance2D(fn.document, fn.document.objects.at(-1)!, screenOf(1, 1), transform, viewport);
    expect(fnHit).not.toBeNull();

    // measurements hit and anchor
    const lengthMeasure = addMeasurement(fn.document, "length", [triangle.a, triangle.b]);
    const lengthObject = lengthMeasure.document.objects.at(-1)!;
    const anchor = measurementAnchor2D(lengthMeasure.document, lengthObject);
    expect(anchor).toEqual({ x: 0.5, y: -1 });
    expect(objectHitDistance2D(lengthMeasure.document, lengthObject, screenOf(0.5, -1), transform, viewport)).not.toBeNull();
    expect(measurementAnchor2D(lengthMeasure.document, { id: "x", type: "length", label: "x", parents: ["a", "b"], visible: true })).toBeNull();

    const angleMeasure = addMeasurement(lengthMeasure.document, "angle", [triangle.a, triangle.c, triangle.b]);
    const angleObject = angleMeasure.document.objects.at(-1)!;
    const angleAnchor = measurementAnchor2D(angleMeasure.document, angleObject)!;
    expect(angleAnchor).not.toBeNull();
    expect(objectHitDistance2D(angleMeasure.document, angleObject, screenOf(angleAnchor.x, angleAnchor.y), transform, viewport)).not.toBeNull();

    const areaMeasure = addMeasurement(angleMeasure.document, "area", [polygon.id]);
    const areaObject = areaMeasure.document.objects.at(-1)!;
    const areaAnchor = measurementAnchor2D(angleMeasure.document, areaObject);
    expect(areaAnchor).not.toBeNull();
    expect(measurementAnchor2D(areaMeasure.document, { id: "x", type: "area", label: "x", parents: ["missing"], visible: true })).toBeNull();
    expect(pointInScreenPolygon({ x: 0, y: 0 }, [{ x: -1, y: -1 }, { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }])).toBe(true);
  });
});

describe("geometry2d tools", () => {
  it("applies point, segment, line, ray, circle and polygon tools", () => {
    let result = pick({ objects: [] }, { x: 0, y: 0 }, "point");
    expect(result.changed).toBe(true);
    expect(result.document.objects).toHaveLength(1);
    const firstId = result.selectedId!;

    result = apply2DToolClick({
      document: result.document, tool: "segment", world: { x: 2, y: 0 }, screen: screenOf(2, 0),
      transform, viewport, pendingIds: [], hitId: null, pointId: null, objectId: null,
    });
    expect(result.pendingIds).toHaveLength(1);
    expect(result.document.objects).toHaveLength(2);
    const secondId = result.pendingIds[0];

    result = apply2DToolClick({
      document: result.document, tool: "segment", world: { x: 2, y: 0 }, screen: screenOf(2, 0),
      transform, viewport, pendingIds: [firstId], hitId: null, pointId: secondId, objectId: null,
    });
    expect(result.changed).toBe(true);
    expect(result.document.objects.at(-1)?.type).toBe("segment");

    // same point twice is rejected
    const duplicate = apply2DToolClick({
      document: result.document, tool: "line", world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: [firstId], hitId: null, pointId: firstId, objectId: null,
    });
    expect(duplicate.changed).toBe(false);
    expect(duplicate.message).toBeTruthy();

    for (const tool of ["line", "ray", "circle"] as Tool2D[]) {
      const created = apply2DToolClick({
        document: result.document, tool, world: { x: 0, y: 3 }, screen: screenOf(0, 3),
        transform, viewport, pendingIds: [firstId], hitId: null, pointId: secondId, objectId: null,
      });
      expect(created.changed).toBe(true);
      expect(created.document.objects.length).toBe(result.document.objects.length + 1);
    }

    let polygon = pick(result.document, { x: -1, y: -1 }, "point");
    const p1 = polygon.selectedId!;
    polygon = apply2DToolClick({
      document: polygon.document, tool: "polygon", world: { x: 1, y: -1 }, screen: screenOf(1, -1),
      transform, viewport, pendingIds: [p1], hitId: null, pointId: null, objectId: null,
    });
    const p2 = polygon.pendingIds[1];
    polygon = apply2DToolClick({
      document: polygon.document, tool: "polygon", world: { x: 0, y: 1 }, screen: screenOf(0, 1),
      transform, viewport, pendingIds: polygon.pendingIds, hitId: null, pointId: null, objectId: null,
    });
    expect(polygon.pendingIds).toHaveLength(3);
    // duplicate point rejected
    const dupPending = apply2DToolClick({
      document: polygon.document, tool: "polygon", world: { x: 0, y: 1 }, screen: screenOf(0, 1),
      transform, viewport, pendingIds: polygon.pendingIds, hitId: null, pointId: p2, objectId: null,
    });
    expect(dupPending.message).toContain("已加入多边形");
    const closed = finishPolygon2D(polygon.document, polygon.pendingIds);
    expect(closed.changed).toBe(true);
    expect(closed.document.objects.at(-1)?.type).toBe("polygon");
    expect(finishPolygon2D(polygon.document, [p1, p2]).changed).toBe(false);

    // clicking the first vertex closes it in the tool flow
    const reopened = apply2DToolClick({
      document: polygon.document, tool: "polygon", world: { x: -1, y: -1 }, screen: screenOf(-1, -1),
      transform, viewport, pendingIds: polygon.pendingIds, hitId: p1, pointId: p1, objectId: null,
    });
    expect(reopened.changed).toBe(true);
  });

  it("applies midpoint, intersection, perpendicular, parallel and measurement tools", () => {
    const triangle = buildTriangle();
    const segment = addLinear(triangle.document, "segment", triangle.a, triangle.b);
    const line = addLinear(segment.document, "line", triangle.b, triangle.c);
    const document = line.document;

    // midpoint requires existing points
    const needPoint = apply2DToolClick({
      document, tool: "midpoint", world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: [], hitId: null, pointId: null, objectId: null,
    });
    expect(needPoint.message).toContain("已有点");
    const midPending = apply2DToolClick({
      document, tool: "midpoint", world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: [], hitId: null, pointId: triangle.a, objectId: null,
    });
    expect(midPending.pendingIds).toEqual([triangle.a]);
    const same = apply2DToolClick({
      document, tool: "midpoint", world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: [triangle.a], hitId: null, pointId: triangle.a, objectId: null,
    });
    expect(same.message).toContain("不同");
    const mid = apply2DToolClick({
      document, tool: "midpoint", world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: [triangle.a], hitId: null, pointId: triangle.b, objectId: null,
    });
    expect(mid.changed).toBe(true);

    // intersection
    const invalidInt = apply2DToolClick({
      document, tool: "intersection", world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: [], hitId: null, pointId: null, objectId: triangle.a,
    });
    expect(invalidInt.message).toContain("线或圆");
    const firstPick = apply2DToolClick({
      document, tool: "intersection", world: { x: 3, y: -1 }, screen: screenOf(3, -1),
      transform, viewport, pendingIds: [], hitId: null, pointId: null, objectId: segment.id,
    });
    expect(firstPick.pendingIds).toEqual([segment.id]);
    const secondSame = apply2DToolClick({
      document, tool: "intersection", world: { x: 3, y: -1 }, screen: screenOf(3, -1),
      transform, viewport, pendingIds: [segment.id], hitId: null, pointId: null, objectId: segment.id,
    });
    expect(secondSame.message).toContain("不同");
    const intersection = apply2DToolClick({
      document, tool: "intersection", world: { x: 3, y: -1 }, screen: screenOf(3, -1),
      transform, viewport, pendingIds: [segment.id], hitId: null, pointId: null, objectId: line.id,
    });
    expect(intersection.changed).toBe(true);
    expect(intersection.document.objects.at(-1)?.type).toBe("point");

    // parallel and perpendicular
    let parallel = apply2DToolClick({
      document, tool: "parallel", world: { x: 0, y: 2 }, screen: screenOf(0, 2),
      transform, viewport, pendingIds: [], hitId: null, pointId: triangle.c, objectId: null,
    });
    expect(parallel.pendingIds).toEqual([triangle.c]);
    parallel = apply2DToolClick({
      document: parallel.document, tool: "parallel", world: { x: 0, y: -1 }, screen: screenOf(0, -1),
      transform, viewport, pendingIds: parallel.pendingIds, hitId: null, pointId: null, objectId: segment.id,
    });
    expect(parallel.changed).toBe(true);
    expect(parallel.document.objects.at(-1)?.type).toBe("line");
    expect((parallel.document.objects.at(-1) as { kind: string }).kind).toBe("parallel");

    const perpendicularFirst = apply2DToolClick({
      document, tool: "perpendicular", world: { x: 0, y: -1 }, screen: screenOf(0, -1),
      transform, viewport, pendingIds: [], hitId: null, pointId: null, objectId: segment.id,
    });
    expect(perpendicularFirst.pendingIds).toEqual([segment.id]);
    const perpendicular = apply2DToolClick({
      document: perpendicularFirst.document, tool: "perpendicular", world: { x: 0, y: 2 }, screen: screenOf(0, 2),
      transform, viewport, pendingIds: perpendicularFirst.pendingIds, hitId: null, pointId: triangle.c, objectId: null,
    });
    expect(perpendicular.changed).toBe(true);
    expect((perpendicular.document.objects.at(-1) as { kind: string }).kind).toBe("perpendicular");
    const missing = apply2DToolClick({
      document, tool: "perpendicular", world: { x: 1, y: 1 }, screen: screenOf(1, 1),
      transform, viewport, pendingIds: [], hitId: null, pointId: null, objectId: null,
    });
    expect(missing.message).toContain("一个点和一条线");

    // length / angle / area
    const lenPending = apply2DToolClick({
      document, tool: "length", world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: [], hitId: null, pointId: triangle.a, objectId: null,
    });
    expect(lenPending.pendingIds).toEqual([triangle.a]);
    const length = apply2DToolClick({
      document, tool: "length", world: { x: 3, y: -1 }, screen: screenOf(3, -1),
      transform, viewport, pendingIds: lenPending.pendingIds, hitId: null, pointId: triangle.b, objectId: null,
    });
    expect(length.changed).toBe(true);
    expect(length.document.objects.at(-1)?.type).toBe("length");
    const lenMissing = apply2DToolClick({
      document, tool: "length", world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: [], hitId: null, pointId: null, objectId: null,
    });
    expect(lenMissing.message).toContain("已有点");

    const angle1 = apply2DToolClick({
      document, tool: "angle", world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: [], hitId: null, pointId: triangle.a, objectId: null,
    });
    const angle2 = apply2DToolClick({
      document, tool: "angle", world: { x: 0, y: 2 }, screen: screenOf(0, 2),
      transform, viewport, pendingIds: angle1.pendingIds, hitId: null, pointId: triangle.c, objectId: null,
    });
    const duplicatedAngle = apply2DToolClick({
      document, tool: "angle", world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: angle2.pendingIds, hitId: null, pointId: triangle.a, objectId: null,
    });
    expect(duplicatedAngle.message).toContain("不同");
    const angle = apply2DToolClick({
      document, tool: "angle", world: { x: 3, y: -1 }, screen: screenOf(3, -1),
      transform, viewport, pendingIds: angle2.pendingIds, hitId: null, pointId: triangle.b, objectId: null,
    });
    expect(angle.changed).toBe(true);
    expect(angle.document.objects.at(-1)?.type).toBe("angle");
    const angleMissing = apply2DToolClick({
      document, tool: "angle", world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: [], hitId: null, pointId: null, objectId: null,
    });
    expect(angleMissing.message).toContain("已有点");

    const polygon = addPolygon(document, [triangle.a, triangle.b, triangle.c]);
    const areaInvalid = apply2DToolClick({
      document: polygon.document, tool: "area", world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: [], hitId: null, pointId: null, objectId: triangle.a,
    });
    expect(areaInvalid.message).toContain("多边形");
    const area = apply2DToolClick({
      document: polygon.document, tool: "area", world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: [], hitId: null, pointId: null, objectId: polygon.id,
    });
    expect(area.changed).toBe(true);
    expect(area.document.objects.at(-1)?.type).toBe("area");
  });

  it("handles move tool and unknown tools", () => {
    const triangle = buildTriangle();
    const moved = apply2DToolClick({
      document: triangle.document, tool: "move", world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: [], hitId: triangle.a, pointId: triangle.a, objectId: null,
    });
    expect(moved.selectedId).toBe(triangle.a);
    expect(moved.changed).toBe(false);
    const unknown = apply2DToolClick({
      document: triangle.document, tool: "unknown" as Tool2D, world: { x: 0, y: 0 }, screen: screenOf(0, 0),
      transform, viewport, pendingIds: [], hitId: null, pointId: null, objectId: null,
    });
    expect(unknown.message).toBeTruthy();
  });
});

describe("geometry2d object style & rename", () => {
  it("updates styles per object and ignores invalid patches", () => {
    const point = addPoint({ objects: [] }, { x: 1, y: 2 });
    const linear = addLinear(point.document, "line", point.id, addPoint(point.document, { x: 3, y: 4 }).id);
    const styled = setObjectStyle(linear.document, linear.id, { color: "#FF0000", lineWidth: 100 });
    const target = styled.objects.find((object) => object.id === linear.id);
    expect(target?.style).toEqual({ color: "#ff0000", lineWidth: 8 });

    // 相同补丁不产生新文档
    expect(setObjectStyle(styled, linear.id, { color: "#ff0000", lineWidth: 8 })).toBe(styled);
    // 未知对象不改变文档
    expect(setObjectStyle(styled, "missing", { color: "#00ff00" })).toBe(styled);
    // null 恢复默认
    const reset = setObjectStyle(styled, linear.id, { color: null });
    expect(reset.objects.find((object) => object.id === linear.id)?.style).toEqual({ lineWidth: 8 });
    // 样式不影响坐标解析
    expect(pointById(reset, point.id)).toEqual({ x: 1, y: 2 });
  });

  it("renames objects while guarding blanks and duplicates", () => {
    const first = addPoint({ objects: [] }, { x: 0, y: 0 });
    const second = addPoint(first.document, { x: 1, y: 1 });
    const renamed = renameObject(second.document, second.id, "  P  ");
    expect(renamed.objects.find((object) => object.id === second.id)?.label).toBe("P");

    // 空标签、重名与不存在的对象都被拒绝
    expect(renameObject(renamed, second.id, "   ")).toBe(renamed);
    const firstLabel = renamed.objects.find((object) => object.id === first.id)!.label;
    expect(renameObject(renamed, second.id, firstLabel)).toBe(renamed);
    expect(renameObject(renamed, "missing", "Z")).toBe(renamed);
    expect(renameObject(renamed, second.id, "P")).toBe(renamed);
  });

  it("keeps styles when cloning documents", () => {
    const point = addPoint({ objects: [] }, { x: 0, y: 0 });
    const styled = setObjectStyle(point.document, point.id, { pointSize: 9 });
    const cloned = cloneDocument(styled);
    expect(cloned.objects[0].style).toEqual({ pointSize: 9 });
  });
});
