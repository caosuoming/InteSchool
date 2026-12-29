import { describe, expect, it } from "vitest";
import {
  DEFAULT_CAMERA,
  addCone,
  addCube,
  addCuboid,
  addCylinder,
  addEdge3,
  addMeasure3,
  addMidpoint3,
  addParallelepiped,
  addPoint3,
  addPrism,
  addPyramid,
  addRegularPrism,
  addTetrahedron,
  angle3,
  boxVolume,
  cloneSolidDocument,
  createSolidId,
  cross3,
  deleteSolidObject,
  distance3,
  dot3,
  isEdge3D,
  isFace3D,
  isPoint3D,
  length3,
  midpoint3,
  movePoint3,
  normalize3,
  panCamera,
  polygonArea3,
  polygonCentroid3,
  polygonNormal3,
  projectPoint3,
  renameSolidObject,
  resolvePoint3,
  rotateCamera,
  scale3,
  screenDeltaToWorld,
  screenToPlaneZ,
  setSolidStyle,
  setSolidVisible,
  solidObjectValue,
  solidPoints,
  sub3,
  tetrahedronVolume,
  visibleFaces,
  zoomCamera,
  type SolidDocument,
} from "@/lib/geometry3d";
import {
  apply3DToolClick,
  finishFace3D,
  finishVolume3D,
  isSolidSelectable,
  measureAnchorLabel,
} from "@/lib/geometry3d-tools";

const center = { x: 300, y: 240 };

function scene() {
  let document: SolidDocument = { objects: [] };
  const points = [
    { x: 0, y: 0, z: 0 },
    { x: 2, y: 0, z: 0 },
    { x: 2, y: 2, z: 0 },
    { x: 0, y: 2, z: 0 },
  ].map((coordinate) => {
    const added = addPoint3(document, coordinate);
    document = added.document;
    return added.id;
  });
  return { document, points };
}

describe("geometry3d core", () => {
  it("computes vector helpers and geometry metrics", () => {
    expect(sub3({ x: 3, y: 2, z: 1 }, { x: 1, y: 1, z: 1 })).toEqual({ x: 2, y: 1, z: 0 });
    expect(scale3({ x: 2, y: -1, z: 3 }, 2)).toEqual({ x: 4, y: -2, z: 6 });
    expect(dot3({ x: 1, y: 2, z: 3 }, { x: 4, y: 5, z: 6 })).toBe(32);
    expect(cross3({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })).toEqual({ x: 0, y: 0, z: 1 });
    expect(length3({ x: 3, y: 4, z: 12 })).toBe(13);
    expect(distance3({ x: 0, y: 0, z: 0 }, { x: 1, y: 2, z: 2 })).toBe(3);
    expect(midpoint3({ x: 0, y: 1, z: 2 }, { x: 2, y: 3, z: 6 })).toEqual({ x: 1, y: 2, z: 4 });
    expect(normalize3({ x: 0, y: 0, z: 0 })).toBeNull();
    expect(normalize3({ x: 3, y: 0, z: 0 })).toEqual({ x: 1, y: 0, z: 0 });
    expect(polygonArea3([])).toBe(0);
    expect(polygonArea3([
      { x: 0, y: 0, z: 0 },
      { x: 2, y: 0, z: 0 },
      { x: 0, y: 2, z: 0 },
    ])).toBe(2);
    expect(polygonNormal3([
      { x: 0, y: 0, z: 0 },
      { x: 2, y: 0, z: 0 },
      { x: 0, y: 2, z: 0 },
    ])).toEqual({ x: 0, y: 0, z: expect.closeTo(1, 5) });
    expect(polygonNormal3([])).toBeNull();
    expect(polygonCentroid3([])).toEqual({ x: 0, y: 0, z: 0 });
    expect(polygonCentroid3([
      { x: 0, y: 0, z: 0 },
      { x: 2, y: 0, z: 0 },
      { x: 0, y: 2, z: 0 },
    ])).toEqual({ x: 2 / 3, y: 2 / 3, z: 0 });
    expect(angle3({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })).toBeCloseTo(Math.PI / 2);
    expect(angle3({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })).toBe(0);
    expect(tetrahedronVolume(
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 0, z: 1 },
    )).toBeCloseTo(1 / 6);
  });

  it("computes cuboid volume only for valid vertex sets", () => {
    const cuboid = addCuboid({ objects: [] }, { x: 4, y: 3, z: 2 });
    const volume = solidObjectValue(
      cuboid.document,
      cuboid.document.objects.find((object) => object.type === "volume3d")!,
    );
    expect(volume.value).toBeCloseTo(24);
    expect(volume.unit).toBe("体积");
    const invalid = cuboid.pointIds.map((id) => resolvePoint3(cuboid.document, id)!);
    expect(boxVolume(invalid.slice(0, 7))).toBe(0);
    expect(boxVolume([])).toBe(0);
    const scrambled = [...invalid];
    [scrambled[1], scrambled[2]] = [scrambled[2], scrambled[1]];
    expect(boxVolume(scrambled)).toBe(0);
    const duplicates = invalid.map(() => ({ x: 0, y: 0, z: 0 }));
    expect(boxVolume(duplicates)).toBe(0);
    // degenerate cuboid with zero edge
    const flat = addCuboid({ objects: [] }, { x: 0, y: 3, z: 2 });
    expect(solidObjectValue(
      flat.document,
      flat.document.objects.find((object) => object.type === "volume3d")!,
    ).value).toBe(0);
    expect(createSolidId("demo")).toContain("demo-");
  });

  it("builds every common math model preset", () => {
    const empty: SolidDocument = { objects: [] };
    const cube = addCube(empty);
    expect(cube.pointIds).toHaveLength(8);
    expect(solidObjectValue(
      cube.document,
      cube.document.objects.find((object) => object.type === "volume3d")!,
    ).value).toBeCloseTo(27);

    const parallelepiped = addParallelepiped(empty);
    expect(parallelepiped.pointIds).toHaveLength(8);
    expect(parallelepiped.document.objects.filter((object) => isFace3D(object))).toHaveLength(6);
    expect(solidObjectValue(
      parallelepiped.document,
      parallelepiped.document.objects.find((object) => object.type === "volume3d")!,
    ).value).toBeCloseTo(28.8);

    const regularPrism = addRegularPrism(empty);
    expect(regularPrism.pointIds).toHaveLength(12);
    expect(regularPrism.document.objects.filter((object) => isFace3D(object))).toHaveLength(8);
    // 棱数被限制在合法范围
    expect(addRegularPrism(empty, 1).pointIds).toHaveLength(6);

    const tetrahedron = addTetrahedron(empty);
    expect(tetrahedron.pointIds).toHaveLength(4);
    expect(tetrahedron.document.objects.filter((object) => isFace3D(object))).toHaveLength(4);

    const cylinder = addCylinder(empty);
    expect(cylinder.pointIds).toHaveLength(40);
    expect(cylinder.document.objects.filter((object) => isFace3D(object))).toHaveLength(22);

    const cone = addCone(empty);
    expect(cone.pointIds).toHaveLength(21);
    expect(cone.document.objects.filter((object) => isFace3D(object))).toHaveLength(21);
  });

  it("圆柱、圆锥保留圆滑底面，隐藏圆周密集顶点而保留圆锥顶点", () => {
    const empty: SolidDocument = { objects: [] };
    const cylinder = addCylinder(empty);
    expect(cylinder.document.objects.filter(isPoint3D)).toHaveLength(40);
    expect(cylinder.document.objects.filter(isPoint3D).every((point) => point.style?.hideAnchor && !point.style?.showLabel)).toBe(true);
    const cone = addCone(empty);
    const conePoints = cone.document.objects.filter(isPoint3D);
    expect(conePoints).toHaveLength(21);
    expect(conePoints.slice(0, -1).every((point) => point.style?.hideAnchor && !point.style?.showLabel)).toBe(true);
    expect(conePoints.at(-1)?.style?.hideAnchor).not.toBe(true);
    expect(conePoints.at(-1)?.style?.showLabel).not.toBe(false);
    expect(addCylinder(empty, 1.6, 3.2, 12).pointIds).toHaveLength(24);
    expect(addCone(empty, 1.8, 3.2, 12).pointIds).toHaveLength(13);
    expect(addCylinder(empty, 1.6, 3.2, 2).pointIds).toHaveLength(16);
  });

  it("棱柱上底面沿用下底面对应字母并添加下标一", () => {
    for (const created of [addPrism({ objects: [] }), addRegularPrism({ objects: [] }), addCuboid({ objects: [] })]) {
      const labels = new Map(created.document.objects.filter(isPoint3D).map((point) => [point.id, point.label]));
      const lowerCount = created.pointIds.length / 2;
      const lower = created.pointIds.slice(0, lowerCount).map((id) => labels.get(id));
      const upper = created.pointIds.slice(lowerCount).map((id) => labels.get(id));
      expect(upper).toEqual(lower.map((label) => `${label}₁`));
    }
  });

  it("adds prism/pyramid and supports midpoints and visible toggles", () => {
    const prism = addPrism({ objects: [] });
    expect(prism.pointIds).toHaveLength(6);
    expect(prism.document.objects.filter((object) => isFace3D(object))).toHaveLength(5);
    const pyramid = addPyramid({ objects: [] });
    expect(pyramid.pointIds).toHaveLength(5);
    expect(pyramid.document.objects.filter((object) => isFace3D(object))).toHaveLength(5);
    expect(visibleFaces(pyramid.document)).toHaveLength(5);

    const edge = addEdge3(pyramid.document, pyramid.pointIds[0], pyramid.pointIds[1]);
    const midpoint = addMidpoint3(edge.document, pyramid.pointIds[0], pyramid.pointIds[1]);
    const midpointPoint = resolvePoint3(midpoint.document, midpoint.id);
    const first = resolvePoint3(midpoint.document, pyramid.pointIds[0])!;
    const second = resolvePoint3(midpoint.document, pyramid.pointIds[1])!;
    expect(midpointPoint).toEqual(midpoint3(first, second));
    expect(point3Value(midpoint.document, midpoint.id)).toContain("中点");

    const moved = movePoint3(midpoint.document, pyramid.pointIds[0], { x: 3, y: 3, z: 3 });
    expect(movePoint3(moved, midpoint.id, { x: 0, y: 0, z: 0 })).toBe(moved);
    expect(cloneSolidDocument(moved)).toEqual(moved);

    const hidden = setSolidVisible(moved, edge.id, false);
    expect(hidden.objects.find((object) => object.id === edge.id)?.visible).toBe(false);
    expect(visibleFaces(setSolidVisible(moved, hidden.objects.find((o) => isFace3D(o))!.id, false)).length).toBe(4);

    const removed = deleteSolidObject(moved, pyramid.pointIds[0]);
    expect(removed.objects.some((object) => object.id === pyramid.pointIds[0])).toBe(false);
    expect(removed.objects.some((object) => object.id === midpoint.id)).toBe(false);
  });

  it("describes object values for all solid object kinds", () => {
    const cuboid = addCuboid({ objects: [] });
    const document = cuboid.document;
    const faceObject = document.objects.find((object) => isFace3D(object))!;
    const edge = document.objects.find((object) => isEdge3D(object))!;
    const point = document.objects.find((object) => isPoint3D(object))!;
    expect(solidObjectValue(document, point).definition).toContain("顶点");
    expect(solidObjectValue(document, edge).value).toBeCloseTo(4);
    expect(solidObjectValue(document, faceObject).unit).toBe("面积");
    expect(solidObjectValue(document, faceObject).value).toBeGreaterThan(0);
    expect(solidPoints(document, faceObject as never)).toHaveLength(4);

    const distance = addMeasure3(document, "distance3d", [cuboid.pointIds[0], cuboid.pointIds[1]]);
    expect(solidObjectValue(distance.document, distance.document.objects.at(-1)!).value).toBeCloseTo(4);
    const angle = addMeasure3(document, "angle3d", [cuboid.pointIds[0], cuboid.pointIds[1], cuboid.pointIds[2]]);
    expect(solidObjectValue(angle.document, angle.document.objects.at(-1)!).unit).toBe("°");
    const area = addMeasure3(document, "area3d", [faceObject.id]);
    expect(solidObjectValue(area.document, area.document.objects.at(-1)!).value).toBeCloseTo(12);
    const vertexArea = addMeasure3(document, "area3d", [cuboid.pointIds[0], cuboid.pointIds[1], cuboid.pointIds[2]]);
    expect(solidObjectValue(vertexArea.document, vertexArea.document.objects.at(-1)!).value).toBeGreaterThan(0);
    expect(solidObjectValue(document, {
      id: "v4", type: "volume3d", label: "V", parents: cuboid.pointIds.slice(0, 4), visible: true,
    }).unit).toBe("体积");
    expect(solidObjectValue(document, {
      id: "v8", type: "volume3d", label: "V", parents: cuboid.pointIds, visible: true,
    }).value).toBeCloseTo(36);
    expect(solidObjectValue(document, {
      id: "vx", type: "volume3d", label: "V", parents: [cuboid.pointIds[0]], visible: true,
    }).value).toBeNull();
    // non-existent face / parents fallback
    const missingFaceArea = solidObjectValue(document, {
      id: "fa", type: "area3d", label: "S", parents: ["missing"], visible: true,
    });
    expect(missingFaceArea.value).toBe(0);
  });

  it("projects and unprojects points consistently", () => {
    const point = { x: 1.5, y: -0.5, z: 2 };
    const projected = projectPoint3(point, DEFAULT_CAMERA, center);
    expect(Number.isFinite(projected.screenX)).toBe(true);
    const back = screenToPlaneZ(projected.screenX, projected.screenY, DEFAULT_CAMERA, center, 2);
    expect(back.x).toBeCloseTo(point.x, 1);
    expect(back.y).toBeCloseTo(point.y, 1);
    expect(back.z).toBe(2);

    const zeroPlane = projectPoint3({ x: 0, y: 0, z: 0 }, DEFAULT_CAMERA, center);
    const planePoint = screenToPlaneZ(zeroPlane.screenX, zeroPlane.screenY, DEFAULT_CAMERA, center, 0);
    expect(planePoint.x).toBeCloseTo(0, 6);
    expect(planePoint.y).toBeCloseTo(0, 6);

    const delta = screenDeltaToWorld(10, 0, DEFAULT_CAMERA);
    expect(Math.hypot(delta.x, delta.y, delta.z)).toBeGreaterThan(0);
    const origin = projectPoint3({ x: 0, y: 0, z: 0 }, DEFAULT_CAMERA, center);
    const projectedOffset = projectPoint3(
      { x: delta.x, y: delta.y, z: delta.z },
      DEFAULT_CAMERA,
      center,
    );
    // z 变化会带来透视缩放，检查方向大致一致
    expect(projectedOffset.screenX).toBeGreaterThan(origin.screenX);

    const flatCamera = { ...DEFAULT_CAMERA, pitch: 0 };
    const vertical = screenToPlaneZ(zeroPlane.screenX, zeroPlane.screenY - 20, flatCamera, center, 0);
    expect(vertical).toBeTruthy();

    const rotated = projectPoint3(point, rotateCamera(DEFAULT_CAMERA, 0.4, 2), center);
    expect(Number.isFinite(rotated.screenX)).toBe(true);
    expect(panCamera(DEFAULT_CAMERA, 5, 6)).toMatchObject({ panX: 5, panY: 6 });
    expect(zoomCamera(DEFAULT_CAMERA, 100).zoom).toBe(3.5);
    expect(zoomCamera(DEFAULT_CAMERA, 0.001).zoom).toBe(0.35);
    expect(screenDeltaToWorld(0, -15, DEFAULT_CAMERA).x).toBeTruthy();
  });
});

function point3Value(document: SolidDocument, id: string): string {
  const object = document.objects.find((item) => item.id === id)!;
  return solidObjectValue(document, object).definition;
}

describe("geometry3d tools", () => {
  it("creates points, edges, faces and measures through the tool flow", () => {
    const result = apply3DToolClick({
      document: { objects: [] }, tool: "point", pendingIds: [], pointId: null, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(result.changed).toBe(true);
    const firstId = result.selectedId!;

    // edge creates missing points automatically
    let edge = apply3DToolClick({
      document: result.document, tool: "edge", pendingIds: [], pointId: firstId, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(edge.pendingIds).toEqual([firstId]);
    const firstDocument = edge.document;
    edge = apply3DToolClick({
      document: firstDocument, tool: "edge", pendingIds: edge.pendingIds, pointId: null, objectId: null,
      world: { x: 2, y: 0, z: 0 },
    });
    expect(edge.changed).toBe(true);
    expect(edge.document.objects.filter((object) => isEdge3D(object))).toHaveLength(1);
    const duplicateEdge = apply3DToolClick({
      document: firstDocument, tool: "edge", pendingIds: [firstId], pointId: firstId, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(duplicateEdge.message).toContain("另一个顶点");

    const secondId = edge.document.objects.filter((object) => isPoint3D(object))[1].id;
    let face = apply3DToolClick({
      document: edge.document, tool: "face", pendingIds: [], pointId: null, objectId: null,
      world: { x: 0, y: 2, z: 0 },
    });
    expect(face.changed).toBe(true);
    const thirdId = face.pendingIds[0];
    const dupFace = apply3DToolClick({
      document: face.document, tool: "face", pendingIds: face.pendingIds, pointId: thirdId, objectId: null,
      world: { x: 0, y: 2, z: 0 },
    });
    expect(dupFace.message).toContain("已选择");
    face = apply3DToolClick({
      document: face.document, tool: "face", pendingIds: face.pendingIds, pointId: firstId, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(face.pendingIds).toHaveLength(2);
    expect(finishFace3D(face.document, face.pendingIds).changed).toBe(false);
    face = apply3DToolClick({
      document: face.document, tool: "face", pendingIds: face.pendingIds, pointId: secondId, objectId: null,
      world: { x: 2, y: 0, z: 0 },
    });
    const completed = finishFace3D(face.document, face.pendingIds);
    expect(completed.changed).toBe(true);
    const faceId = completed.selectedId!;

    // midpoint
    let midpoint = apply3DToolClick({
      document: completed.document, tool: "midpoint", pendingIds: [], pointId: null, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(midpoint.message).toContain("已有点");
    midpoint = apply3DToolClick({
      document: completed.document, tool: "midpoint", pendingIds: [], pointId: firstId, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(midpoint.pendingIds).toEqual([firstId]);
    const sameMid = apply3DToolClick({
      document: completed.document, tool: "midpoint", pendingIds: [firstId], pointId: firstId, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(sameMid.message).toContain("不同");
    midpoint = apply3DToolClick({
      document: completed.document, tool: "midpoint", pendingIds: [firstId], pointId: secondId, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(midpoint.changed).toBe(true);

    // distance
    let distance = apply3DToolClick({
      document: midpoint.document, tool: "distance", pendingIds: [], pointId: null, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(distance.message).toContain("已有点");
    distance = apply3DToolClick({
      document: midpoint.document, tool: "distance", pendingIds: [], pointId: firstId, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    distance = apply3DToolClick({
      document: midpoint.document, tool: "distance", pendingIds: distance.pendingIds, pointId: secondId,
      objectId: null, world: { x: 0, y: 0, z: 0 },
    });
    expect(distance.changed).toBe(true);

    // angle
    let angle = apply3DToolClick({
      document: distance.document, tool: "angle", pendingIds: [], pointId: null, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(angle.message).toContain("已有点");
    angle = apply3DToolClick({
      document: distance.document, tool: "angle", pendingIds: [], pointId: firstId, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    angle = apply3DToolClick({
      document: distance.document, tool: "angle", pendingIds: angle.pendingIds, pointId: secondId,
      objectId: null, world: { x: 0, y: 0, z: 0 },
    });
    const repeatedAnglePoint = apply3DToolClick({
      document: distance.document, tool: "angle", pendingIds: angle.pendingIds, pointId: firstId,
      objectId: null, world: { x: 0, y: 0, z: 0 },
    });
    expect(repeatedAnglePoint.message).toContain("不同");
    angle = apply3DToolClick({
      document: distance.document, tool: "angle", pendingIds: angle.pendingIds, pointId: thirdId,
      objectId: null, world: { x: 0, y: 0, z: 0 },
    });
    expect(angle.changed).toBe(true);

    // area from face
    const faceArea = apply3DToolClick({
      document: angle.document, tool: "area", pendingIds: [], pointId: null, objectId: faceId,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(faceArea.changed).toBe(true);

    // area from vertices (auto creates face)
    let vertexArea = apply3DToolClick({
      document: angle.document, tool: "area", pendingIds: [], pointId: null, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(vertexArea.message).toContain("顶点");
    vertexArea = apply3DToolClick({
      document: angle.document, tool: "area", pendingIds: [], pointId: firstId, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    vertexArea = apply3DToolClick({
      document: angle.document, tool: "area", pendingIds: vertexArea.pendingIds, pointId: secondId,
      objectId: null, world: { x: 0, y: 0, z: 0 },
    });
    vertexArea = apply3DToolClick({
      document: angle.document, tool: "area", pendingIds: vertexArea.pendingIds, pointId: thirdId,
      objectId: null, world: { x: 0, y: 0, z: 0 },
    });
    expect(vertexArea.changed).toBe(true);
    expect(vertexArea.document.objects.filter((object) => isFace3D(object))).toHaveLength(2);

    // volume by face and by four vertices
    const volumeByFace = apply3DToolClick({
      document: angle.document, tool: "volume", pendingIds: [], pointId: null, objectId: faceId,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(volumeByFace.changed).toBe(true);
    const volumeNothing = apply3DToolClick({
      document: angle.document, tool: "volume", pendingIds: [], pointId: null, objectId: null,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(volumeNothing.message).toContain("顶点");
    const fourth = apply3DToolClick({
      document: angle.document, tool: "point", pendingIds: [], pointId: null, objectId: null,
      world: { x: 0, y: 0, z: 2 },
    });
    const volumeVertices = finishVolume3D(angle.document, [firstId, secondId, thirdId, fourth.selectedId!]);
    expect(volumeVertices.changed).toBe(true);
    expect(finishVolume3D(angle.document, [firstId, secondId, thirdId]).changed).toBe(false);

    // move tool & selection helper
    const move = apply3DToolClick({
      document: angle.document, tool: "move", pendingIds: [], pointId: null, objectId: faceId,
      world: { x: 0, y: 0, z: 0 },
    });
    expect(move.selectedId).toBe(faceId);
    const faceObject = angle.document.objects.find((object) => isFace3D(object))!;
    expect(isSolidSelectable(faceObject)).toBe(true);
    expect(isSolidSelectable(null)).toBe(false);
    expect(measureAnchorLabel(angle.document, faceObject)).toContain("边形面");
  });
});

describe("geometry3d object style & rename", () => {
  it("updates solid styles and mirrors face color", () => {
    const cuboid = addCuboid({ objects: [] });
    const face = cuboid.document.objects.find((object) => isFace3D(object))!;
    const styled = setSolidStyle(cuboid.document, face.id, { color: "#112233", fillOpacity: 0.6, lineWidth: 3 });
    const target = styled.objects.find((object) => object.id === face.id);
    expect(isFace3D(target!) && target!.color).toBe("#112233");
    expect(target?.style).toEqual({ color: "#112233", fillOpacity: 0.6, lineWidth: 3 });

    // 相同补丁不产生新文档，未知对象不改变文档
    expect(setSolidStyle(styled, face.id, { color: "#112233", fillOpacity: 0.6, lineWidth: 3 })).toBe(styled);
    expect(setSolidStyle(styled, "missing", { color: "#00ff00" })).toBe(styled);

    // 顶点样式不影响坐标
    const point = cuboid.document.objects.find((object) => isPoint3D(object))!;
    const pointStyled = setSolidStyle(styled, point.id, { pointSize: 12, showLabel: false });
    expect(pointStyled.objects.find((object) => object.id === point.id)?.style)
      .toEqual({ pointSize: 12, showLabel: false });
    expect(resolvePoint3(pointStyled, point.id)).toEqual(resolvePoint3(cuboid.document, point.id));
  });

  it("renames solid objects with duplicate guards", () => {
    const cuboid = addCuboid({ objects: [] });
    const point = cuboid.document.objects.find((object) => isPoint3D(object))!;
    const face = cuboid.document.objects.find((object) => isFace3D(object))!;
    const renamed = renameSolidObject(cuboid.document, face.id, "底面");
    expect(renamed.objects.find((object) => object.id === face.id)?.label).toBe("底面");

    expect(renameSolidObject(renamed, face.id, "  ")).toBe(renamed);
    expect(renameSolidObject(renamed, face.id, point.label)).toBe(renamed);
    expect(renameSolidObject(renamed, "missing", "X")).toBe(renamed);
    expect(renameSolidObject(renamed, face.id, "底面")).toBe(renamed);
  });
});
