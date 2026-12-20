import { describe, expect, it } from "vitest";
import {
  MATH_LAB_EXPERIMENT_VERSION,
  MATH_LAB_MATERIAL_TYPE,
  createMathLabSnapshot,
  isEmptyMathLabExperiment,
  isMathLabMaterial,
  mathLabExperimentSummary,
  parseMathLabExperiment,
  serializeMathLabExperiment,
} from "@/lib/math-lab-material";
import type { GeoDocument } from "@/lib/geometry2d";
import type { SolidDocument } from "@/lib/geometry3d";

const document2d: GeoDocument = {
  objects: [
    { id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true, style: { color: "#ff0000", pointSize: 8 } },
    { id: "p2", type: "point", label: "B", kind: "free", x: 3, y: 0, parents: [], visible: true },
    { id: "l1", type: "line", label: "l1", kind: "two-point", parents: ["p1", "p2"], visible: true, style: { lineWidth: 4 } },
  ],
};

const document3d: SolidDocument = {
  objects: [
    { id: "p1", type: "point3d", label: "A", kind: "free", x: 0, y: 0, z: 0, parents: [], visible: true },
    { id: "f1", type: "face3d", label: "f1", parents: ["p1"], color: "#5A95BF", visible: true, style: { fillOpacity: 0.5 } },
  ],
};

describe("math-lab material snapshot", () => {
  it("round-trips a snapshot through serialization", () => {
    const snapshot = createMathLabSnapshot({ tab: "3d", geometry2d: document2d, geometry3d: document3d });
    const content = serializeMathLabExperiment(snapshot);
    const parsed = parseMathLabExperiment(content);
    expect(parsed).not.toBeNull();
    expect(parsed?.kind).toBe(MATH_LAB_MATERIAL_TYPE);
    expect(parsed?.version).toBe(MATH_LAB_EXPERIMENT_VERSION);
    expect(parsed?.tab).toBe("3d");
    expect(parsed?.geometry2d.objects).toHaveLength(3);
    expect(parsed?.geometry3d.objects).toHaveLength(2);
    expect(parsed?.geometry2d.objects[0].style).toEqual({ color: "#ff0000", pointSize: 8 });
    expect(parsed?.geometry3d.objects[1].style).toEqual({ fillOpacity: 0.5 });
  });

  it("defaults tab to 2d and empty objects", () => {
    const snapshot = createMathLabSnapshot();
    expect(snapshot.tab).toBe("2d");
    expect(isEmptyMathLabExperiment(snapshot)).toBe(true);
    expect(isEmptyMathLabExperiment(createMathLabSnapshot({ geometry2d: document2d }))).toBe(false);
  });

  it("returns null for invalid content", () => {
    expect(parseMathLabExperiment(undefined)).toBeNull();
    expect(parseMathLabExperiment("")).toBeNull();
    expect(parseMathLabExperiment("not json")).toBeNull();
    expect(parseMathLabExperiment("{}")).toBeNull();
    expect(parseMathLabExperiment(JSON.stringify({ kind: "other", version: 1 }))).toBeNull();
    expect(parseMathLabExperiment(JSON.stringify({ kind: MATH_LAB_MATERIAL_TYPE }))).toBeNull();
    expect(parseMathLabExperiment(JSON.stringify({
      kind: MATH_LAB_MATERIAL_TYPE, version: MATH_LAB_EXPERIMENT_VERSION + 5,
    }))).toBeNull();
  });

  it("drops malformed objects and sanitizes styles on parse", () => {
    const parsed = parseMathLabExperiment(JSON.stringify({
      kind: MATH_LAB_MATERIAL_TYPE,
      version: 1,
      tab: "unknown",
      geometry2d: {
        objects: [
          null,
          { type: "point" },
          { id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true, style: { color: "nope", lineWidth: 999 } },
          { id: "p2", type: "point", label: "B", kind: "free", x: 1, y: 0, parents: [], visible: true, style: { color: "#00ff00" } },
        ],
      },
      geometry3d: { objects: "bad" },
    }));
    expect(parsed?.tab).toBe("2d");
    expect(parsed?.geometry2d.objects).toHaveLength(2);
    expect(parsed?.geometry2d.objects[0].style).toEqual({ lineWidth: 8 });
    expect(parsed?.geometry2d.objects[1].style).toEqual({ color: "#00ff00" });
    expect(parsed?.geometry3d.objects).toEqual([]);
  });

  it("summarizes object counts per dimension", () => {
    expect(mathLabExperimentSummary("bad")).toBe("数学实验素材");
    expect(mathLabExperimentSummary(serializeMathLabExperiment(createMathLabSnapshot())))
      .toBe("空白数学实验素材");
    expect(mathLabExperimentSummary(serializeMathLabExperiment(
      createMathLabSnapshot({ geometry2d: document2d }),
    ))).toBe("平面几何 3 个对象");
    expect(mathLabExperimentSummary(serializeMathLabExperiment(
      createMathLabSnapshot({ geometry2d: document2d, geometry3d: document3d }),
    ))).toBe("平面几何 3 个对象 · 立体几何 2 个对象");
  });

  it("detects math lab materials by type", () => {
    expect(isMathLabMaterial({ type: MATH_LAB_MATERIAL_TYPE })).toBe(true);
    expect(isMathLabMaterial({ type: "text" })).toBe(false);
    expect(isMathLabMaterial(null)).toBe(false);
  });
});
