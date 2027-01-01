import { describe, expect, it } from "vitest";
import {
  addCircle, addLinear, addMeasurement, addPoint, distance, isPoint, movePoint, resolveCircleGeometry,
  ensureNativeCoordinateAxis, NATIVE_COORDINATE_AXIS_IDS, nativeCoordinateAxisName,
  pointById, rotateVector, subtractVectors, withNativeCoordinateAxes, type GeoDocument,
} from "@/lib/geometry2d";
import { addPointOnCurve, snapPoints2D, snapSelection2D } from "@/lib/geometry2d-constraints";
import { apply2DToolClick, type Tool2DClickInput } from "@/lib/geometry2d-tools";
import { addConic2D, conicLatex2D, conicSamples2D, resolveConic2D } from "@/lib/geometry2d-extended";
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
  it("原 x/y 轴是稳定根几何，只在形成约束时写入文档", () => {
    const empty: GeoDocument = { objects: [] };
    expect(withNativeCoordinateAxes(empty, false).objects).toHaveLength(0);
    expect(withNativeCoordinateAxes(empty, true).objects.map((object) => object.id)).toEqual([
      NATIVE_COORDINATE_AXIS_IDS.x, NATIVE_COORDINATE_AXIS_IDS.y,
    ]);
    expect(nativeCoordinateAxisName(NATIVE_COORDINATE_AXIS_IDS.y)).toBe("y");
    expect(nativeCoordinateAxisName("other")).toBeNull();
    const ensured = ensureNativeCoordinateAxis(empty, NATIVE_COORDINATE_AXIS_IDS.x);
    expect(ensureNativeCoordinateAxis(ensured, NATIVE_COORDINATE_AXIS_IDS.x)).toBe(ensured);
    expect(ensured.objects[0]).toMatchObject({ type: "line", kind: "coordinate-axis", parents: [] });
    expect(withNativeCoordinateAxes(ensured, false).objects).toHaveLength(0);
  });

  it.each([
    { axis: "x" as const, world: { x: 3, y: 0.4 }, expected: { x: 3, y: 0 }, drag: { x: 5, y: 4 } },
    { axis: "y" as const, world: { x: -0.4, y: 2 }, expected: { x: 0, y: 2 }, drag: { x: -4, y: 5 } },
  ])("在原 $axis 轴上创建、保存并沿轴拖动真实约束点", ({ axis, world, expected, drag }) => {
    const id = NATIVE_COORDINATE_AXIS_IDS[axis];
    const added = addPointOnCurve({ objects: [] }, id, world)!;
    expect(added.document.objects.find((object) => object.id === id)).toMatchObject({ kind: "coordinate-axis", parents: [] });
    expect(added.document.objects.find((object) => object.id === added.id)).toMatchObject({
      kind: "on-curve", parents: [id], parameter: axis === "x" ? 3 : 2,
    });
    expect(pointById(added.document, added.id)).toEqual(expected);
    const moved = movePoint(added.document, added.id, drag);
    expect(pointById(moved, added.id)).toEqual(axis === "x" ? { x: 5, y: 0 } : { x: 0, y: 5 });
    const restored = parseMathLabExperiment(serializeMathLabExperiment(createMathLabSnapshot({ geometry2d: moved })))!;
    expect(pointById(restored.geometry2d, added.id)).toEqual(pointById(moved, added.id));
    expect(restored.geometry2d.objects.find((object) => object.id === id)).toMatchObject({ kind: "coordinate-axis" });
  });

  it("自由点吸附到原轴保留约束，两个轴点合并为真实原点交点", () => {
    const free = addPoint({ objects: [] }, { x: 3, y: 2 });
    const snapped = snapSelection2D(free.document, [free.id, NATIVE_COORDINATE_AXIS_IDS.x])!;
    expect(snapped.targetId).toBe(NATIVE_COORDINATE_AXIS_IDS.x);
    expect(snapped.document.objects.find((object) => object.id === free.id)).toMatchObject({
      kind: "on-curve", parents: [NATIVE_COORDINATE_AXIS_IDS.x], x: 3, y: 0,
    });
    const yPoint = addPointOnCurve(snapped.document, NATIVE_COORDINATE_AXIS_IDS.y, { x: 0, y: 0 })!;
    const xPoint = addPointOnCurve(yPoint.document, NATIVE_COORDINATE_AXIS_IDS.x, { x: 0, y: 0 })!;
    const origin = snapSelection2D(xPoint.document, [xPoint.id, yPoint.id])!;
    expect(origin.document.objects.find((object) => object.id === xPoint.id)).toMatchObject({
      kind: "intersection", parents: [NATIVE_COORDINATE_AXIS_IDS.x, NATIVE_COORDINATE_AXIS_IDS.y], x: 0, y: 0,
    });
    expect(pointById(origin.document, xPoint.id)).toEqual({ x: 0, y: 0 });
  });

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

describe("多选对象的一次性吸附", () => {
  it("三个自由点合并为一个点，并同步所有父级引用", () => {
    const { document, ids } = points({ objects: [] }, [
      { x: 0, y: 0 }, { x: 2, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 3 },
    ]);
    const line = addLinear(document, "line", ids[1], ids[2]);
    const circle = addCircle(line.document, ids[2], ids[3]);
    const measure = addMeasurement(circle.document, "length", [ids[1], ids[3]]);
    const snapped = snapSelection2D(measure.document, ids.slice(0, 3))!;
    expect(snapped.id).toBe(ids[0]);
    expect(snapped.mergedPointCount).toBe(3);
    expect(snapped.document.objects.filter(isPoint)).toHaveLength(2);
    expect(snapped.document.objects.filter((object) => object.id === ids[1] || object.id === ids[2])).toHaveLength(0);
    for (const id of [line.id, circle.id, measure.id]) {
      const object = snapped.document.objects.find((item) => item.id === id)!;
      expect("parents" in object && object.parents).not.toContain(ids[1]);
      expect("parents" in object && object.parents).not.toContain(ids[2]);
    }
    expect(line.id && snapped.document.objects.find((object) => object.id === line.id)).toBeTruthy();
    const moved = movePoint(snapped.document, ids[0], { x: 1, y: 1 });
    expect(pointById(moved, ids[0])).toEqual({ x: 1, y: 1 });
  });

  it.each([
    { type: "segment" as const, world: { x: 3, y: 1 }, expected: { x: 2, y: 0 } },
    { type: "line" as const, world: { x: 3, y: 1 }, expected: { x: 3, y: 0 } },
  ])("自由点与直线或线段无论选择先后都形成可重算约束", ({ type, world, expected }) => {
    const { document, ids } = points({ objects: [] }, [{ x: 0, y: 0 }, { x: 2, y: 0 }, world]);
    const line = addLinear(document, type, ids[0], ids[1]);
    for (const selected of [[ids[2], line.id], [line.id, ids[2]]]) {
      const snapped = snapSelection2D(line.document, selected)!;
      const point = snapped.document.objects.find((object) => object.id === ids[2]);
      expect(isPoint(point) && point.kind).toBe("on-curve");
      expect(isPoint(point) && point.parents).toEqual([line.id]);
      expect(pointById(snapped.document, ids[2])).toEqual(expected);
      expect(isPoint(point) && point.x).toEqual(expected.x);
      const moved = movePoint(snapped.document, ids[1], { x: 4, y: 2 });
      expect(pointById(moved, ids[2])).not.toBeNull();
      const movedPoint = moved.objects.find((object) => object.id === ids[2]);
      expect(isPoint(movedPoint) && movedPoint.parents).toEqual([line.id]);
    }
  });

  it.each([
    { kind: "ellipse" as const, coordinates: [{ x: -2, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 3 }], free: { x: 1, y: 2 } },
    { kind: "hyperbola" as const, coordinates: [{ x: -3, y: 0 }, { x: 3, y: 0 }, { x: 2, y: 0 }], free: { x: 3, y: 2 } },
    { kind: "parabola" as const, coordinates: [{ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 2 }], free: { x: 2, y: 2.5 } },
  ])("自由点持久约束到$kind，焦点或顶点移动后仍在曲线上", ({ kind, coordinates, free }) => {
    const { document, ids } = points({ objects: [] }, [...coordinates, free]);
    const conic = addConic2D(document, kind, ids.slice(0, 3));
    expect(conic).not.toBeNull();
    const snapped = snapSelection2D(conic!.document, [conic!.id, ids[3]])!;
    const point = snapped.document.objects.find((object) => object.id === ids[3]);
    expect(isPoint(point) && point.kind).toBe("on-curve");
    expect(isPoint(point) && point.parents).toEqual([conic!.id]);
    expect(point?.type === "point" && Number.isFinite(point.parameter)).toBe(true);
    const moved = movePoint(snapped.document, kind === "parabola" ? ids[1] : ids[0], kind === "parabola" ? { x: 0, y: 1 } : { ...coordinates[0], x: coordinates[0].x - 1 });
    const conicObject = moved.objects.find((object) => object.id === conic!.id);
    expect(conicObject?.type).toBe("conic");
    const samples = conicObject?.type === "conic" ? conicSamples2D(moved, conicObject).flat() : [];
    const resolved = pointById(moved, ids[3]);
    expect(resolved).not.toBeNull();
    if (kind === "parabola") {
      // 旋转后仍满足 y²=4ax，而不是误将局部参数当作世界y。
      const geometry = conicObject?.type === "conic" ? resolveConic2D(moved, conicObject)! : null;
      const local = rotateVector(subtractVectors(resolved!, geometry!.center), -geometry!.rotation);
      expect(local.y ** 2).toBeCloseTo(4 * geometry!.a * local.x);
    } else {
      const nearest = Math.min(...samples.map((sample) => distance(sample, resolved!)));
      expect(nearest).toBeLessThan(0.05);
    }
  });

  it("多个自由点与目标线合并为一个可随线变化的约束点", () => {
    const { document, ids } = points({ objects: [] }, [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 1, y: 2 }, { x: 3, y: 1 }, { x: 0, y: 3 }]);
    const line = addLinear(document, "line", ids[0], ids[1]);
    const circle = addCircle(line.document, ids[2], ids[3]);
    const snapped = snapSelection2D(circle.document, [ids[2], line.id, ids[3]])!;
    expect(snapped.document.objects.filter(isPoint)).toHaveLength(4);
    expect(snapped.document.objects.find((object) => object.id === ids[2])).toMatchObject({ kind: "on-curve", parents: [line.id], x: 1, y: 0 });
    expect(snapped.document.objects.find((object) => object.id === circle.id)).toMatchObject({ parents: [ids[2], ids[2]] });
    const moved = movePoint(snapped.document, ids[1], { x: 6, y: 2 });
    expect(pointById(moved, ids[2])).toEqual({ x: 1.5, y: 0.5 });
  });

  it("按选择顺序合并后也拒绝线端点与目标线形成的依赖环", () => {
    const { document, ids } = points({ objects: [] }, [{ x: 5, y: 4 }, { x: 0, y: 0 }, { x: 2, y: 0 }]);
    const line = addLinear(document, "line", ids[1], ids[2]);
    for (const selected of [[ids[0], ids[1], line.id], [ids[0], line.id, ids[1]]]) {
      const snapped = snapSelection2D(line.document, selected);
      expect(snapped).toBeNull();
      expect(line.document.objects).toHaveLength(4);
      expect(line.document.objects.find((object) => object.id === line.id)).toMatchObject({ parents: [ids[1], ids[2]] });
    }
  });

  it("直线能投影到方向点的反向延长区域", () => {
    const { document, ids } = points({ objects: [] }, [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: -3, y: 1 }]);
    const line = addLinear(document, "line", ids[0], ids[1]);
    const snapped = snapSelection2D(line.document, [ids[2], line.id])!;
    expect(pointById(snapped.document, ids[2])).toEqual({ x: -3, y: 0 });
    expect(snapped.document.objects.find((object) => object.id === ids[2])).toMatchObject({ kind: "on-curve", parameter: -1.5 });
  });

  it("拒绝多目标、单对象以及会制造依赖环的合并", () => {
    const { document, ids } = points({ objects: [] }, [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 2 }]);
    const line = addLinear(document, "line", ids[0], ids[1]);
    expect(snapSelection2D(line.document, [ids[0], ids[1], line.id])).toBeNull();
    expect(snapSelection2D(line.document, [line.id])).toBeNull();
    expect(snapSelection2D(line.document, [ids[0], ids[2]])).not.toBeNull();
    const constrained = addPointOnCurve(line.document, line.id, { x: 1, y: 0 })!;
    const secondLine = addLinear(constrained.document, "line", ids[0], ids[2]);
    expect(snapSelection2D(secondLine.document, [ids[0], line.id, secondLine.id])).toBeNull();
  });
});
