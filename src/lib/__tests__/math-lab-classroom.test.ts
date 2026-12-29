import { describe, expect, it } from "vitest";
import { addCuboid, addPoint3, addPrism, addRegularPrism, DEFAULT_CAMERA, isEdge3D, isPoint3D } from "@/lib/geometry3d";
import { addPoint, linearBounds } from "@/lib/geometry2d";
import { isEdgeOccluded3D } from "@/lib/geometry3d-occlusion";
import { parseMathLabExperiment, serializeMathLabExperiment } from "@/lib/math-lab-material";
import {
  addCoordinateAxis2D, addCoordinateAxis3D, axisLabelScreenPoint, createMathLabSolidDisplay,
  extendScreenAxis, labelMathLabGroup, loadMathLabQuickActions, mathLabGroupLabel, mathLabPointLabel,
  sanitizeMathLabQuickActions, selectCoordinateAxisPoint,
} from "@/lib/math-lab-classroom";

describe("课堂数学实验几何辅助", () => {
  it("按展示区生成 A₁/A₂、B₁/B₂，并支持十位下标和字母扩展", () => {
    expect(mathLabPointLabel(0, 0)).toBe("A₁");
    expect(mathLabPointLabel(0, 9)).toBe("A₁₀");
    expect(mathLabGroupLabel(26)).toBe("AA");
    expect(createMathLabSolidDisplay(0).objects.filter(isPoint3D).slice(0, 3).map((point) => point.label)).toEqual(["A₁", "A₂", "A₃"]);
    expect(createMathLabSolidDisplay(1).objects.filter(isPoint3D)[0].label).toBe("B₁");
    expect(labelMathLabGroup(addCuboid({ objects: [] }).document, 2).objects.filter(isPoint3D).at(-1)?.label).toBe("F₁");
  });

  it("课堂棱柱下底面使用字母，上底面使用对应字母的下标一", () => {
    for (const model of [addPrism({ objects: [] }), addRegularPrism({ objects: [] })]) {
      const labels = labelMathLabGroup(model.document, 0).objects.filter(isPoint3D).map((point) => point.label);
      const count = labels.length / 2;
      expect(labels.slice(count)).toEqual(labels.slice(0, count).map((label) => `${label}₁`));
    }
    expect(labelMathLabGroup(addPrism({ objects: [] }).document, 0).objects.filter(isPoint3D).map((point) => point.label))
      .toEqual(["A", "B", "C", "A₁", "B₁", "C₁"]);
    expect(labelMathLabGroup(addCuboid({ objects: [] }).document, 2).objects.filter(isPoint3D).map((point) => point.label))
      .toEqual(["C", "D", "E", "F", "C₁", "D₁", "E₁", "F₁"]);
  });

  it("2D 坐标轴直接连接两个已选点，只将箭头末端延长一小段", () => {
    const first = addPoint({ objects: [] }, { x: -1, y: 2 });
    const second = addPoint(first.document, { x: 3, y: 2 });
    const created = addCoordinateAxis2D(second.document, "x", first.id, second.id);
    expect(created).not.toBeNull();
    expect(created?.document.objects).toHaveLength(3);
    const axis = created?.document.objects.find((object) => object.id === created.id);
    if (!axis || axis.type === "function") throw new Error("坐标轴对象缺失");
    expect(axis.parents).toEqual([first.id, second.id]);
    expect(axis?.style).toMatchObject({ arrow: true, axis: true, axisName: "x" });
    const bounds = axis && axis.type === "segment" ? linearBounds(created!.document, axis, { width: 960, height: 580 }, { scale: 48, originX: 480, originY: 290 }) : null;
    expect(bounds).toMatchObject({ x1: 432, y1: 194, x2: 638, y2: 194 });
    expect(addCoordinateAxis2D(second.document, "y", first.id, first.id)).toBeNull();
    expect(extendScreenAxis({ x: 10, y: 10 }, { x: 110, y: 10 })).toEqual({ x: 142, y: 10 });
    expect(axisLabelScreenPoint({ x: 10, y: 100 }, { x: 110, y: 100 })).toEqual({ x: 142, y: 88 });
  });

  it("xyz 轴按各自屏幕方向延长 32 像素", () => {
    for (const to of [{ x: 110, y: 10 }, { x: 10, y: 110 }, { x: 110, y: 110 }]) {
      const tip = extendScreenAxis({ x: 10, y: 10 }, to);
      expect(Math.hypot(tip.x - to.x, tip.y - to.y)).toBeCloseTo(32);
    }
  });

  it("xyz 空间轴均使用两个真实点且样式可快照往返", () => {
    const first = addPoint3({ objects: [] }, { x: 1, y: 2, z: 3 });
    const second = addPoint3(first.document, { x: 3, y: 4, z: 5 });
    const xAxis = addCoordinateAxis3D(second.document, "x", first.id, second.id);
    const yAxis = xAxis && addCoordinateAxis3D(xAxis.document, "y", first.id, second.id);
    const zAxis = yAxis && addCoordinateAxis3D(yAxis.document, "z", first.id, second.id);
    expect(zAxis?.document.objects.filter(isPoint3D)).toHaveLength(2);
    const edges = zAxis?.document.objects.filter(isEdge3D) ?? [];
    expect(edges).toHaveLength(3);
    expect(edges.every((edge) => edge.parents[0] === first.id && edge.parents[1] === second.id)).toBe(true);
    expect(edges.map((edge) => edge.style?.axisName)).toEqual(["x", "y", "z"]);
    expect(edges.every((edge) => edge.style?.arrow && edge.style?.axis)).toBe(true);
    const parsed = parseMathLabExperiment(serializeMathLabExperiment({ version: 1, kind: "mathLab", tab: "3d", geometry2d: { objects: [] }, geometry3d: zAxis!.document }));
    expect(parsed?.geometry3d.objects.filter(isEdge3D).map((edge) => edge.style?.axisName)).toEqual(["x", "y", "z"]);
  });

  it("逐点选择时等待第二个不同的点，点空白不会丢失第一个点", () => {
    const empty = selectCoordinateAxisPoint([], null, "z");
    expect(empty.pendingIds).toEqual([]);
    const first = selectCoordinateAxisPoint([], "p1", "z");
    expect(first.pointIds).toBeNull();
    expect(first.pendingIds).toEqual(["p1"]);
    expect(selectCoordinateAxisPoint(first.pendingIds, null, "z").pendingIds).toEqual(["p1"]);
    expect(selectCoordinateAxisPoint(first.pendingIds, "p1", "z").pointIds).toBeNull();
    expect(selectCoordinateAxisPoint(first.pendingIds, "p2", "z").pointIds).toEqual(["p1", "p2"]);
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

  it("隐藏全部面后，仍依据立体面显示背棱虚线", () => {
    const created = addCuboid({ objects: [] });
    const wireframe = {
      objects: created.document.objects.map((object) => object.type === "face3d" ? { ...object, visible: false } : object),
    };
    const visibleStatuses = created.document.objects.filter(isEdge3D).map((edge) => isEdgeOccluded3D(created.document, edge.id, DEFAULT_CAMERA, { x: 480, y: 280 }));
    const wireframeStatuses = created.document.objects.filter(isEdge3D).map((edge) => isEdgeOccluded3D(wireframe, edge.id, DEFAULT_CAMERA, { x: 480, y: 280 }));
    expect(wireframeStatuses).toEqual(visibleStatuses);
    expect(wireframeStatuses.some(Boolean)).toBe(true);
  });

  it("快捷工具按维度过滤非法项、去重，并在存储损坏时回退默认", () => {
    expect(sanitizeMathLabQuickActions({ "3d": ["axis:x", "axis:y", "axis:z", "axis:x", "model:cube", "bad", "2d:point"] })["3d"]).toEqual(["axis:x", "axis:y", "axis:z", "model:cube"]);
    expect(sanitizeMathLabQuickActions({ "2d": ["axis:z", "axis:x", "model:cube"] })["2d"]).toEqual(["axis:x"]);
    expect(sanitizeMathLabQuickActions({ "2d": [] })["2d"]).toEqual([]);
    expect(loadMathLabQuickActions({ getItem: () => "bad-json" })["3d"]).toContain("axis:z");
  });
});
