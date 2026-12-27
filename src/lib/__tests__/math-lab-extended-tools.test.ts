import { describe, expect, it } from "vitest";
import {
  addLinear, addPoint, isLinear, movePoint, pointById, polygonPoints,
  resolveCircleGeometry, resolveLinearGeometry, type GeoDocument,
} from "@/lib/geometry2d";
import { apply2DToolClick } from "@/lib/geometry2d-tools";
import {
  addCenter2D, addCircleThroughPoints2D, addConic2D, addRegularPolygon2D,
  conicSamples2D, transformShape2D,
} from "@/lib/geometry2d-extended";
import {
  addEdge3, addFace3, addPoint3, isEdge3D, resolvePoint3,
  resolveSphere3, type SolidDocument, type Vec3,
} from "@/lib/geometry3d";
import { apply3DToolClick } from "@/lib/geometry3d-tools";
import { addRevolutionSurface3D, addSpatialCircle3D, addSphere3D, extrudeFace3D, transformSpatialPoint3D } from "@/lib/geometry3d-extended";

function document2d(): { document: GeoDocument; ids: string[] } {
  let document: GeoDocument = { objects: [] };
  const ids: string[] = [];
  for (const point of [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 2 }, { x: 3, y: 4 }]) {
    const added = addPoint(document, point);
    document = added.document;
    ids.push(added.id);
  }
  return { document, ids };
}

function click2d(document: GeoDocument, tool: Parameters<typeof apply2DToolClick>[0]["tool"], pendingIds: string[], pointId: string | null = null, objectId: string | null = null, parameter?: number) {
  return apply2DToolClick({
    document, tool, pendingIds, pointId, objectId, hitId: objectId || pointId,
    selectedId: null, world: { x: 8, y: 6 }, screen: { x: 0, y: 0 },
    transform: { scale: 48, originX: 0, originY: 0 }, viewport: { width: 960, height: 580 }, parameter,
  });
}

function document3d(): { document: SolidDocument; ids: string[] } {
  let document: SolidDocument = { objects: [] };
  const ids: string[] = [];
  const coordinates: Vec3[] = [{ x: 0, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }, { x: 0, y: 2, z: 0 }, { x: 0, y: 0, z: 2 }, { x: 4, y: 0, z: 0 }];
  for (const point of coordinates) {
    const added = addPoint3(document, point);
    document = added.document;
    ids.push(added.id);
  }
  return { document, ids };
}

function click3d(document: SolidDocument, tool: Parameters<typeof apply3DToolClick>[0]["tool"], pendingIds: string[], pointId: string | null = null, objectId: string | null = null, parameter?: number) {
  return apply3DToolClick({ document, tool, pendingIds, pointId, objectId, selectedId: null, world: { x: 5, y: 5, z: 0 }, parameter });
}

describe("二维高级构造", () => {
  it("构造随父点联动的正多边形、三点圆与圆心", () => {
    const { document, ids } = document2d();
    const regular = addRegularPolygon2D(document, ids[0], ids[1], 4)!;
    const polygon = regular.document.objects.find((object) => object.id === regular.id);
    expect(polygon?.type).toBe("polygon");
    if (polygon?.type !== "polygon") return;
    const points = polygonPoints(regular.document, polygon);
    expect(points).toHaveLength(4);
    expect(points[0]).toEqual({ x: 0, y: 0 });
    expect(points[1].x).toBeCloseTo(2);
    expect(points[1].y).toBeCloseTo(0);
    expect(points[2].x).toBeCloseTo(2);
    expect(points[2].y).toBeCloseTo(2);

    const circle = addCircleThroughPoints2D(regular.document, ids.slice(0, 3))!;
    expect(resolveCircleGeometry(circle.document, circle.id)).toMatchObject({ center: { x: 1, y: 1 }, radius: Math.sqrt(2) });
    const center = addCenter2D(circle.document, circle.id)!;
    expect(pointById(center.document, center.id)).toEqual({ x: 1, y: 1 });
    const moved = movePoint(center.document, ids[2], { x: 0, y: 4 });
    expect(resolveCircleGeometry(moved, circle.id)?.center.y).toBeCloseTo(2);
  });

  it("通过工具构造垂足、角平分线与正多边形参数", () => {
    const { document, ids } = document2d();
    const base = addLinear(document, "line", ids[0], ids[1]);
    const first = click2d(base.document, "foot", [], ids[3]);
    expect(first.pendingIds).toEqual([ids[3]]);
    const foot = click2d(first.document, "foot", first.pendingIds, null, base.id);
    expect(foot.changed).toBe(true);
    expect(pointById(foot.document, foot.selectedId!)).toEqual({ x: 3, y: 0 });

    const angleFirst = click2d(document, "angle-bisector", [], ids[1]);
    const angleSecond = click2d(angleFirst.document, "angle-bisector", angleFirst.pendingIds, ids[0]);
    const angle = click2d(angleSecond.document, "angle-bisector", angleSecond.pendingIds, ids[2]);
    const line = angle.document.objects.find((object) => object.id === angle.selectedId);
    expect(line && isLinear(line) && resolveLinearGeometry(angle.document, line.id)?.direction.x).toBeCloseTo(Math.SQRT1_2);

    const start = click2d(document, "regular-polygon", [], ids[0], null, 6);
    const end = click2d(start.document, "regular-polygon", start.pendingIds, ids[1], null, 6);
    const polygon = end.document.objects.find((object) => object.id === end.selectedId);
    expect(polygon?.type === "polygon" && polygon.sides).toBe(6);
  });

  it("生成椭圆与可拖动的平移图形副本", () => {
    const { document, ids } = document2d();
    const conic = addConic2D(document, "ellipse", [ids[0], ids[1], ids[2]])!;
    const object = conic.document.objects.find((item) => item.id === conic.id);
    expect(object?.type).toBe("conic");
    if (object?.type !== "conic") return;
    expect(conicSamples2D(conic.document, object)[0]).toHaveLength(241);
    const segment = addLinear(conic.document, "segment", ids[0], ids[1]);
    const transformed = transformShape2D(segment.document, segment.id, "translate", [ids[0], ids[2]])!;
    const copiedPoint = transformed.pointIds?.[0];
    expect(pointById(transformed.document, copiedPoint!)).toEqual({ x: 0, y: 2 });
    expect(pointById(movePoint(transformed.document, copiedPoint!, { x: 2, y: 3 }), copiedPoint!)).toEqual({ x: 2, y: 3 });
  });
});

describe("三维高级构造", () => {
  it("计算四点外接球、空间线与真实拉伸", () => {
    const { document, ids } = document3d();
    const sphere = addSphere3D(document, "four-point", ids.slice(0, 4))!;
    expect(resolveSphere3(sphere.document, sphere.document.objects.find((object) => object.id === sphere.id) as never)).toMatchObject({ center: { x: 1, y: 1, z: 1 }, radius: Math.sqrt(3) });

    const lineStart = click3d(document, "line", [], ids[0]);
    const lineEnd = click3d(lineStart.document, "line", lineStart.pendingIds, ids[1]);
    expect(lineEnd.changed).toBe(true);
    const line = lineEnd.document.objects.find((object) => object.id === lineEnd.selectedId);
    expect(line && isEdge3D(line) && line.kind).toBe("line");

    const face = addFace3(document, ids.slice(0, 3));
    const extruded = extrudeFace3D(face.document, face.id, ids[3])!;
    expect(extruded.document.objects.filter((object) => object.type === "point3d")).toHaveLength(8);
    expect(extruded.document.objects.filter((object) => object.type === "face3d")).toHaveLength(5);
  });

  it("按点、线、参考点顺序构造空间垂线", () => {
    const { document, ids } = document3d();
    const edge = addEdge3(document, ids[0], ids[1]);
    const first = click3d(edge.document, "perpendicular", [], ids[3]);
    const second = click3d(first.document, "perpendicular", first.pendingIds, null, edge.id);
    const third = click3d(second.document, "perpendicular", second.pendingIds, ids[2]);
    expect(third.changed).toBe(true);
    const line = third.document.objects.find((object) => object.id === third.selectedId);
    expect(line && isEdge3D(line) && line.kind).toBe("perpendicular");
    const circle = addSpatialCircle3D(edge.document, "center-axis", [ids[0], edge.id, ids[2]])!;
    const revolution = addRevolutionSurface3D(circle.document, circle.id, edge.id);
    expect(revolution?.document.objects.at(-1)?.type).toBe("surface3d");
  });

  it("通过工具选择点线构造平行平面与旋转/投影后的空间点", () => {
    const { document, ids } = document3d();
    const edge = addEdge3(document, ids[0], ids[1]);
    const planeInput = click3d(edge.document, "plane-point-line", [], ids[2]);
    expect(planeInput.pendingIds).toEqual([ids[2]]);
    const plane = click3d(planeInput.document, "plane-point-line", planeInput.pendingIds, null, edge.id);
    expect(plane.changed).toBe(true);

    const face = addFace3(document, ids.slice(0, 3));
    const projected = transformSpatialPoint3D(face.document, ids[3], "project", [face.id])!;
    expect(resolvePoint3(projected.document, projected.id)).toEqual({ x: 0, y: 0, z: 0 });
    const rotated = transformSpatialPoint3D(edge.document, ids[1], "rotate-axis", [edge.id], 90)!;
    expect(resolvePoint3(rotated.document, rotated.id)).toEqual({ x: 2, y: 0, z: 0 });
  });
});
