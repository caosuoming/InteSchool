import { describe, expect, it } from "vitest";
import { addPoint } from "@/lib/geometry2d";
import { addConic2D, addArc2D } from "@/lib/geometry2d-extended";
import { addPoint3, isSphere3D, isSurface3D, resolveSphere3 } from "@/lib/geometry3d";
import { addParametricSurface3D, addSphere3D } from "@/lib/geometry3d-extended";
import { createMathLabSnapshot, parseMathLabExperiment, serializeMathLabExperiment } from "@/lib/math-lab-material";

it("keeps advanced geometry and dependencies when saving and reopening a math lab material", () => {
  let geometry2d = { objects: [] as ReturnType<typeof addPoint>["document"]["objects"] };
  const ids: string[] = [];
  for (const point of [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 2 }, { x: 1, y: 1 }]) {
    const added = addPoint(geometry2d, point);
    geometry2d = added.document;
    ids.push(added.id);
  }
  const arc = addArc2D(geometry2d, [ids[3], ids[0], ids[1]])!;
  const conic = addConic2D(arc.document, "ellipse", [ids[0], ids[1], ids[2]])!;
  let geometry3d = { objects: [] as ReturnType<typeof addPoint3>["document"]["objects"] };
  const pointIds: string[] = [];
  for (const point of [{ x: 0, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }, { x: 0, y: 2, z: 0 }, { x: 0, y: 0, z: 2 }]) {
    const added = addPoint3(geometry3d, point);
    geometry3d = added.document;
    pointIds.push(added.id);
  }
  const sphere = addSphere3D(geometry3d, "four-point", pointIds)!;
  const surface = addParametricSurface3D(sphere.document, "x^2+y^2");
  const snapshot = createMathLabSnapshot({ tab: "3d", geometry2d: conic.document, geometry3d: surface.document });
  const restored = parseMathLabExperiment(serializeMathLabExperiment(snapshot));
  expect(restored?.geometry2d.objects.map((object) => object.type)).toContain("arc");
  expect(restored?.geometry2d.objects.map((object) => object.type)).toContain("conic");
  const savedSphere = restored?.geometry3d.objects.find(isSphere3D);
  expect(savedSphere && restored && resolveSphere3(restored.geometry3d, savedSphere)?.radius).toBeCloseTo(Math.sqrt(3));
  expect(restored?.geometry3d.objects.find(isSurface3D)?.expression).toBe("x^2+y^2");
  expect(savedSphere?.parents).toEqual(pointIds);
});

describe("advanced math lab persistence", () => {
  it("rejects malformed experiment content without altering valid material parsing", () => {
    expect(parseMathLabExperiment("not-json")).toBeNull();
    expect(parseMathLabExperiment(JSON.stringify({ kind: "other" }))).toBeNull();
  });
});
