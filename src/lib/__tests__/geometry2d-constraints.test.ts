import { describe, expect, it } from "vitest";
import {
  addCircle, addLinear, addMeasurement, addPoint, distance, isPoint, movePoint, resolveCircleGeometry,
  pointById, type GeoDocument,
} from "@/lib/geometry2d";
import { addPointOnCurve, snapPoints2D } from "@/lib/geometry2d-constraints";
import { apply2DToolClick, type Tool2DClickInput } from "@/lib/geometry2d-tools";
import { conicLatex2D, conicSamples2D, resolveConic2D } from "@/lib/geometry2d-extended";
import { createMathLabSnapshot, parseMathLabExperiment, serializeMathLabExperiment } from "@/lib/math-lab-material";

function points(document: GeoDocument, coordinates: { x: number; y: number }[]) {
  const ids: string[] = [];
  for (const value of coordinates) {
    const added = addPoint(document, value);
    document = added.document;
    ids.push(added.id);
  }
  return { document, ids };
}

function click(document: GeoDocument, tool: Tool2DClickInput["tool"], objectId: string | null, world: { x: number; y: number }) {
  return apply2DToolClick({
    document, tool, objectId, pointId: null, hitId: objectId, pendingIds: [], world,
    screen: { x: 0, y: 0 }, transform: { scale: 48, originX: 0, originY: 0 }, viewport: { width: 960, height: 580 },
  });
}

describe("真实曲线约束与吸附", () => {
  it.each(["segment", "line", "ray"] as const)("在%s上画点并沿线拖动", (type) => {
    const { document, ids } = points({ objects: [] }, [{ x: 0, y: 0 }, { x: 4, y: 0 }]);
    const line = addLinear(document, type, ids[0], ids[1]);
    const result = click(line.document, "point", line.id, { x: 2, y: 0 });
    const point = result.document.objects.find((object) => object.id === result.selectedId);
    expect(isPoint(point) && point.kind).toBe("on-curve");
    expect(isPoint(point) && point.parents).toEqual([line.id]);
    expect(pointById(result.document, result.selectedId!)).toEqual({ x: 2, y: 0 });
    const moved = movePoint(result.document, result.selectedId!, { x: 3, y: 4 });
    expect(pointById(moved, result.selectedId!)).toEqual({ x: 3, y: 0 });
    const movedParent = movePoint(moved, ids[1], { x: 6, y: 2 });
    expect(pointById(movedParent, result.selectedId!)?.x).toBeCloseTo(4.5);
    expect(pointById(movedParent, result.selectedId!)?.y).toBeCloseTo(1.5);
  });

  it("在圆上创建角度参数约束，圆心和半径改变后仍保持在圆上", () => {
    const { document, ids } = points({ objects: [] }, [{ x: 0, y: 0 }, { x: 2, y: 0 }]);
    const circle = addCircle(document, ids[0], ids[1]);
    const added = addPointOnCurve(circle.document, circle.id, { x: 0, y: 2 })!;
    expect(pointById(added.document, added.id)?.x).toBeCloseTo(0);
    expect(pointById(added.document, added.id)?.y).toBeCloseTo(2);
    const moved = movePoint(added.document, ids[0], { x: 1, y: 0 });
    expect(pointById(moved, added.id)?.x).toBeCloseTo(1);
    expect(pointById(moved, added.id)?.y).toBeCloseTo(1);
    expect(distance(pointById(moved, added.id)!, { x: 1, y: 0 })).toBeCloseTo(resolveCircleGeometry(moved, circle.id)!.radius);
    const dragged = movePoint(moved, added.id, { x: 3, y: 2 });
    expect(distance(pointById(dragged, added.id)!, { x: 1, y: 0 })).toBeCloseTo(resolveCircleGeometry(dragged, circle.id)!.radius);
  });

  it("吸附删除第二个点，重定向线、圆、多边形、度量，并保留曲线约束", () => {
    const { document, ids } = points({ objects: [] }, [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 3 }, { x: 3, y: 2 }]);
    const line = addLinear(document, "line", ids[0], ids[1]);
    const constrained = addPointOnCurve(line.document, line.id, pointById(line.document, ids[2])!)!;
    const segment = addLinear(constrained.document, "segment", ids[2], ids[3]);
    const circle = addCircle(segment.document, ids[2], ids[4]);
    const measure = addMeasurement(circle.document, "length", [ids[2], ids[4]]);
    const snapped = snapPoints2D(measure.document, constrained.id, ids[2])!;
    expect(snapped.document.objects.some((object) => object.id === ids[2])).toBe(false);
    const constrainedAfter = snapped.document.objects.find((object) => object.id === constrained.id);
    expect(isPoint(constrainedAfter) && constrainedAfter.kind).toBe("on-curve");
    const segmentAfter = snapped.document.objects.find((object) => object.id === segment.id);
    const circleAfter = snapped.document.objects.find((object) => object.id === circle.id);
    const measureAfter = snapped.document.objects.find((object) => object.id === measure.id);
    expect(segmentAfter && "parents" in segmentAfter && segmentAfter.parents).toEqual([constrained.id, ids[3]]);
    expect(circleAfter && "parents" in circleAfter && circleAfter.parents).toEqual([constrained.id, ids[4]]);
    expect(measureAfter && "parents" in measureAfter && measureAfter.parents).toEqual([constrained.id, ids[4]]);
    expect(pointById(snapped.document, constrained.id)).toEqual({ x: 2, y: 0 });
    const moved = movePoint(snapped.document, ids[1], { x: 6, y: 0 });
    expect(pointById(moved, constrained.id)).toEqual({ x: 3, y: 0 });
  });

  it("两个受约束点合并为一个真实交点而不是重叠的两个自由点", () => {
    const { document, ids } = points({ objects: [] }, [{ x: -2, y: 0 }, { x: 2, y: 0 }, { x: 0, y: -2 }, { x: 0, y: 2 }]);
    const horizontal = addLinear(document, "line", ids[0], ids[1]);
    const vertical = addLinear(horizontal.document, "line", ids[2], ids[3]);
    const a = addPointOnCurve(vertical.document, horizontal.id, { x: 0, y: 0 })!;
    const b = addPointOnCurve(a.document, vertical.id, { x: 0, y: 0 })!;
    const snapped = snapPoints2D(b.document, a.id, b.id)!;
    const merged = snapped.document.objects.find((object) => object.id === a.id);
    expect(snapped.document.objects.some((object) => object.id === b.id)).toBe(false);
    expect(isPoint(merged) && merged.kind).toBe("intersection");
    expect(merged && "parents" in merged && merged.parents).toEqual([horizontal.id, vertical.id]);
    expect(pointById(snapped.document, a.id)).toEqual({ x: 0, y: 0 });
    const moved = movePoint(snapped.document, ids[1], { x: 4, y: 2 });
    expect(pointById(moved, a.id)?.x).toBeCloseTo(0);
    expect(pointById(moved, a.id)?.y).toBeCloseTo(2 / 3);
  });

  it("通过工具选择两个点进行吸附，拒绝重复点或空画布", () => {
    const { document, ids } = points({ objects: [] }, [{ x: 0, y: 0 }, { x: 2, y: 0 }]);
    const base = { document, tool: "snap" as const, world: { x: 0, y: 0 }, screen: { x: 0, y: 0 }, transform: { scale: 48, originX: 0, originY: 0 }, viewport: { width: 960, height: 580 } };
    const first = apply2DToolClick({ ...base, pendingIds: [], pointId: ids[0], objectId: null, hitId: ids[0] });
    const second = apply2DToolClick({ ...base, document: first.document, pendingIds: first.pendingIds, pointId: ids[1], objectId: null, hitId: ids[1] });
    expect(second.changed).toBe(true);
    expect(second.document.objects.filter(isPoint)).toHaveLength(1);
    expect(apply2DToolClick({ ...base, pendingIds: [], pointId: null, objectId: null, hitId: null }).changed).toBe(false);
    expect(snapPoints2D(document, ids[0], ids[0])).toBeNull();
  });

  it("约束点随数学实验 JSON 保存并恢复", () => {
    const { document, ids } = points({ objects: [] }, [{ x: 0, y: 0 }, { x: 2, y: 0 }]);
    const line = addLinear(document, "line", ids[0], ids[1]);
    const point = addPointOnCurve(line.document, line.id, { x: 1, y: 0 })!;
    const restored = parseMathLabExperiment(serializeMathLabExperiment(createMathLabSnapshot({ geometry2d: point.document })))!;
    const saved = restored.geometry2d.objects.find((object) => object.id === point.id);
    expect(isPoint(saved) && saved.kind).toBe("on-curve");
    expect(pointById(restored.geometry2d, point.id)).toEqual({ x: 1, y: 0 });
  });
});

describe("三类可编辑圆锥曲线", () => {
  it.each([
    { kind: "ellipse" as const, coordinates: [{ x: -2, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 2 }], token: "+" },
    { kind: "hyperbola" as const, coordinates: [{ x: -3, y: 0 }, { x: 3, y: 0 }, { x: 2, y: 0 }], token: "-" },
    { kind: "parabola" as const, coordinates: [{ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 2 }], token: "y" },
  ])("通过工具创建$kind，父点可拖动并保留 KaTeX 方程", ({ kind, coordinates, token }) => {
    const { document, ids } = points({ objects: [] }, coordinates);
    let current = document;
    let pending: string[] = [];
    for (const id of ids) {
      const result = apply2DToolClick({
        document: current, tool: kind, pendingIds: pending, pointId: id, objectId: null, hitId: id,
        world: pointById(current, id)!, screen: { x: 0, y: 0 }, transform: { scale: 48, originX: 0, originY: 0 }, viewport: { width: 960, height: 580 },
      });
      current = result.document;
      pending = result.pendingIds;
      if (result.changed) {
        expect(result.selectedId).toBeTruthy();
        const conic = current.objects.find((object) => object.id === result.selectedId);
        expect(conic?.type).toBe("conic");
        if (conic?.type !== "conic") return;
        expect(conic.kind).toBe(kind);
        expect(conicSamples2D(current, conic).length).toBeGreaterThan(0);
        expect(conicLatex2D(current, conic)).toContain(token);
        expect(resolveConic2D(current, conic)).not.toBeNull();
        const moved = movePoint(current, ids[0], { x: coordinates[0].x + (coordinates[0].x === 0 ? -1 : Math.sign(coordinates[0].x)), y: coordinates[0].y });
        expect(resolveConic2D(moved, conic)).not.toEqual(resolveConic2D(current, conic));
        expect(conicLatex2D(moved, conic)).toBeTruthy();
      }
    }
  });
});
