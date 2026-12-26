import { describe, expect, it } from "vitest";
import { addCuboid, DEFAULT_CAMERA, isEdge3D, isPoint3D } from "@/lib/geometry3d";
import { isEdgeOccluded3D } from "@/lib/geometry3d-occlusion";
import { parseMathLabExperiment, serializeMathLabExperiment } from "@/lib/math-lab-material";
import {
  addCoordinateAxis, createMathLabSolidDisplay, labelMathLabGroup, loadMathLabQuickActions,
  mathLabGroupLabel, mathLabPointLabel, sanitizeMathLabQuickActions,
} from "@/lib/math-lab-classroom";

describe("课堂数学实验几何辅助", () => {
  it("按展示区生成 A₁/A₂、B₁/B₂，并支持十位下标和字母扩展", () => {
    expect(mathLabPointLabel(0, 0)).toBe("A₁");
    expect(mathLabPointLabel(0, 9)).toBe("A₁₀");
    expect(mathLabGroupLabel(26)).toBe("AA");
    expect(createMathLabSolidDisplay(0).objects.filter(isPoint3D).slice(0, 3).map((point) => point.label)).toEqual(["A₁", "A₂", "A₃"]);
    expect(createMathLabSolidDisplay(1).objects.filter(isPoint3D)[0].label).toBe("B₁");
    expect(labelMathLabGroup(addCuboid({ objects: [] }).document, 2).objects.filter(isPoint3D).at(-1)?.label).toBe("C₈");
  });

  it("建系复用同一原点，xyz 都有箭头且可通过快照往返", () => {
    let created = addCoordinateAxis({ objects: [] }, "x");
    created = { ...addCoordinateAxis(created.document, "y"), id: created.id };
    const final = addCoordinateAxis(created.document, "z");
    const points = final.document.objects.filter(isPoint3D);
    const edges = final.document.objects.filter(isEdge3D);
    expect(points.filter((point) => point.style?.axisOrigin)).toHaveLength(1);
    expect(points.filter((point) => point.style?.axisLabel).map((point) => point.label)).toEqual(["x", "y", "z"]);
    expect(edges).toHaveLength(3);
    expect(edges.every((edge) => edge.style?.arrow && edge.style?.axis)).toBe(true);
    const parsed = parseMathLabExperiment(serializeMathLabExperiment({ version: 1, kind: "mathLab", tab: "3d", geometry2d: { objects: [] }, geometry3d: final.document }));
    expect(parsed?.geometry3d.objects.filter(isEdge3D).every((edge) => edge.style?.arrow)).toBe(true);
  });

  it("长方体背面棱为遮挡虚线，可见棱不判为遮挡", () => {
    const created = addCuboid({ objects: [] });
    const statuses = created.document.objects.filter(isEdge3D).map((edge) => isEdgeOccluded3D(created.document, edge.id, DEFAULT_CAMERA, { x: 480, y: 280 }));
    expect(statuses.some(Boolean)).toBe(true);
    expect(statuses.some((value) => !value)).toBe(true);
    const reversed = { ...DEFAULT_CAMERA, yaw: DEFAULT_CAMERA.yaw + Math.PI };
    const changed = created.document.objects.filter(isEdge3D).map((edge) => isEdgeOccluded3D(created.document, edge.id, reversed, { x: 480, y: 280 }));
    expect(changed).not.toEqual(statuses);
  });

  it("快捷工具按维度过滤非法项、去重，并在存储损坏时回退默认", () => {
    expect(sanitizeMathLabQuickActions({ "3d": ["axis:x", "axis:y", "axis:z", "axis:x", "bad", "2d:point"] })["3d"]).toEqual(["axis:x", "axis:y", "axis:z"]);
    expect(sanitizeMathLabQuickActions({ "2d": [] })["2d"]).toEqual([]);
    expect(loadMathLabQuickActions({ getItem: () => "bad-json" })["3d"]).toContain("axis:z");
  });
});
