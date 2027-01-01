import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useRef, useState } from "react";
import { MathLab2DPanel } from "@/components/math-lab/MathLab2DPanel";
import { MathLab3DPanel } from "@/components/math-lab/MathLab3DPanel";
import {
  EMPTY_MATH_LAB_PANEL_HISTORY,
  type MathLabPanelHandle,
  type MathLabPanelHistoryState,
} from "@/components/math-lab/MathLabPanelHandle";
import { mathLabPalette, hexWithAlpha } from "@/components/math-lab/palette";
import type { SolidDocument } from "@/lib/geometry3d";
import { isPoint, type GeoDocument } from "@/lib/geometry2d";
import { createMathLabSnapshot, serializeMathLabExperiment } from "@/lib/math-lab-material";

function installPointerEventPolyfill() {
  if (typeof window.PointerEvent === "function") return;
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 0;
    }
  }
  Object.defineProperty(window, "PointerEvent", {
    value: PointerEventPolyfill,
    configurable: true,
    writable: true,
  });
}

function createFakeContext() {
  const noop = vi.fn();
  const context: Record<string, unknown> = {
    setTransform: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    setLineDash: noop,
    fillText: noop,
    measureText: vi.fn(() => ({ width: 24 })),
    save: noop,
    restore: noop,
  };
  return new Proxy(context, {
    get(target, property) {
      if (property in target) return target[property as string];
      return noop;
    },
    set(target, property, value) {
      target[property as string] = value;
      return true;
    },
  });
}

const CENTER = { x: 480, y: 290 };

function pointer(canvas: HTMLElement, type: "pointerDown" | "pointerMove" | "pointerUp", x: number, y: number, extra: Record<string, unknown> = {}) {
  fireEvent[type](canvas, { clientX: x, clientY: y, pointerId: 1, button: 0, ...extra });
}

function clickCanvas(canvas: HTMLElement, x = CENTER.x, y = CENTER.y) {
  pointer(canvas, "pointerDown", x, y);
  pointer(canvas, "pointerUp", x, y);
}

/**
 * 页面顶部操作栏在 MathLabPage 中渲染；面板只通过 actionRef / onHistoryStateChange 暴露
 * 撤销、重做、清空，这里用最小外壳还原页面级工具条，验证同一套交互。
 */
function PanelActionHarness({
  appearance = "light",
  kind,
  initialDocument,
}: {
  appearance?: "light" | "dark" | "eye-care";
  kind: "2d" | "3d";
  initialDocument?: GeoDocument | SolidDocument;
}) {
  const actionRef = useRef<MathLabPanelHandle>(null);
  const [history, setHistory] = useState<MathLabPanelHistoryState>(EMPTY_MATH_LAB_PANEL_HISTORY);
  const actions = (
    <div data-testid="page-actions">
      <button type="button" onClick={() => actionRef.current?.undo()} disabled={!history.canUndo} title="撤销">撤销</button>
      <button type="button" onClick={() => actionRef.current?.redo()} disabled={!history.canRedo} title="重做">重做</button>
      <button type="button" onClick={() => actionRef.current?.clear()} disabled={!history.canClear} title="清空画布">清空</button>
    </div>
  );
  return (
    <div>
      {actions}
      {kind === "2d" ? (
        <MathLab2DPanel
          appearance={appearance}
          initialDocument={initialDocument as GeoDocument | undefined}
          actionRef={actionRef}
          onHistoryStateChange={setHistory}
        />
      ) : (
        <MathLab3DPanel
          appearance={appearance}
          initialDocument={initialDocument as SolidDocument | undefined}
          actionRef={actionRef}
          onHistoryStateChange={setHistory}
        />
      )}
    </div>
  );
}

describe("math lab palette", () => {
  it("returns palettes for each appearance mode", () => {
    expect(mathLabPalette("light").background).toBe("#ffffff");
    expect(mathLabPalette("dark").background).toBe("#17212b");
    expect(mathLabPalette("eye-care").background).toBe("#fbfcf5");
    expect(hexWithAlpha("#ff8000", 0.5)).toBe("rgba(255, 128, 0, 0.5)");
    expect(hexWithAlpha("not-a-color", 0.5)).toBe("not-a-color");
  });
});

describe("MathLab2DPanel", () => {
  beforeEach(() => {
    window.localStorage.removeItem("inteschool:math-lab:quick-tools:v1");
    installPointerEventPolyfill();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(createFakeContext() as never);
  });

  it("creates objects with tools, supports undo/redo, expression plotting and cleanup", () => {
    render(<PanelActionHarness kind="2d" appearance="light" />);
    // 面板自身的工具条不再重复渲染页面级全局按钮
    const panel = screen.getByTestId("math-lab-2d-panel");
    for (const name of [/保存到素材库/, /全屏/, /退出全屏/, /^撤销$/, /^重做$/, /^清空$/]) {
      expect(within(panel).queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.getByTitle("撤销")).toBeDisabled();
    expect(screen.getByTitle("重做")).toBeDisabled();
    expect(screen.getByTitle("清空画布")).toBeDisabled();
    const canvas = screen.getByTestId("geo-canvas-2d") as HTMLCanvasElement;

    // 点工具
    fireEvent.click(screen.getByRole("button", { name: "点" }));
    clickCanvas(canvas, CENTER.x + 20, CENTER.y - 60);
    expect(screen.getByText(/1 个对象/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("在画布上点击创建自由点");

    // 线段工具：两次点击（第二次在画布另一处创建新点并连线）
    fireEvent.click(screen.getByRole("button", { name: "线段" }));
    clickCanvas(canvas, CENTER.x + 20, CENTER.y - 60);
    expect(screen.getByText(/已选 1 个对象/)).toBeInTheDocument();
    clickCanvas(canvas, CENTER.x + 60, CENTER.y - 60);
    expect(screen.getByText(/3 个对象/)).toBeInTheDocument();

    // 撤销 / 重做（按钮在页面顶部操作栏，状态由面板上报）
    expect(screen.getByTitle("清空画布")).toBeEnabled();
    fireEvent.click(screen.getByTitle("撤销"));
    expect(screen.getByText(/1 个对象/)).toBeInTheDocument();
    expect(screen.getByTitle("重做")).toBeEnabled();
    fireEvent.click(screen.getByTitle("重做"));
    expect(screen.getByText(/3 个对象/)).toBeInTheDocument();

    // 函数表达式：非法与合法
    const expressionInput = screen.getByLabelText("函数表达式");
    fireEvent.change(expressionInput, { target: { value: "(((" } });
    fireEvent.click(screen.getByTitle("绘制函数"));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.change(expressionInput, { target: { value: "" } });
    fireEvent.click(screen.getByTitle("绘制函数"));
    expect(screen.getByRole("alert")).toHaveTextContent("请输入函数表达式");
    fireEvent.change(expressionInput, { target: { value: "y = x^2" } });
    fireEvent.keyDown(expressionInput, { key: "Enter" });
    expect(screen.getByText(/4 个对象/)).toBeInTheDocument();

    // 隐藏 / 删除对象
    const firstRow = screen.getAllByTestId(/^algebra-row-/)[0];
    fireEvent.click(within(firstRow).getByRole("button", { name: /隐藏 / }));
    expect(within(firstRow).getByRole("button", { name: /显示 / })).toBeInTheDocument();
    fireEvent.click(within(firstRow).getByRole("button", { name: /删除 / }));
    expect(screen.getByText(/2 个对象/)).toBeInTheDocument();

    // 选中对象后显示详情
    const rows = screen.getAllByTestId(/^algebra-row-/);
    fireEvent.click(within(rows[0]).getByTitle("选中对象"));
    expect(screen.getByText(/已选对象：/)).toBeInTheDocument();

    // 清空
    fireEvent.click(screen.getByTitle("清空画布"));
    expect(screen.getByText(/0 个对象/)).toBeInTheDocument();
    expect(screen.getByText(/暂无对象/)).toBeInTheDocument();
    expect(screen.getByTitle("清空画布")).toBeDisabled();
  });

  it("finishes polygons, shows anchors and supports dragging free points", () => {
    expect(typeof window.PointerEvent).toBe("function");
    render(<MathLab2DPanel appearance="dark" />);
    const canvas = screen.getByTestId("geo-canvas-2d") as HTMLCanvasElement;
    fireEvent.click(screen.getByRole("button", { name: "多边形" }));
    clickCanvas(canvas, CENTER.x + 20, CENTER.y - 100);
    clickCanvas(canvas, CENTER.x + 80, CENTER.y - 100);
    clickCanvas(canvas, CENTER.x + 30, CENTER.y - 60);
    expect(screen.getByText(/已选 3 个对象/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /完成多边形/ }));
    expect(screen.getByText(/4 个对象/)).toBeInTheDocument();
    expect(screen.getAllByTestId(/^algebra-row-/).some((row) => row.textContent?.includes("poly1"))).toBe(true);

    // 拖拽自由点：pointerDown on point, move, up
    const firstRow = screen.getAllByTestId(/^algebra-row-/)[0];
    fireEvent.click(within(firstRow).getByTitle("选中对象"));
    expect(screen.getByText(/可在画布上直接拖动/)).toBeInTheDocument();
    const before = firstRow.textContent;
    pointer(canvas, "pointerDown", CENTER.x + 20, CENTER.y - 100);
    pointer(canvas, "pointerMove", CENTER.x + 40, CENTER.y - 80);
    pointer(canvas, "pointerUp", CENTER.x + 40, CENTER.y - 80);
    expect(screen.getAllByTestId(/^algebra-row-/)[0].textContent).not.toBe(before);

    // 度量长度：在二级工具栏选择后，点击两个已有点（B、C）
    fireEvent.click(screen.getByRole("button", { name: "度量与关系" }));
    fireEvent.click(screen.getByRole("button", { name: "度量长度" }));
    clickCanvas(canvas, CENTER.x + 80, CENTER.y - 100);
    clickCanvas(canvas, CENTER.x + 30, CENTER.y - 60);
    expect(screen.getByText(/5 个对象/)).toBeInTheDocument();
    expect(screen.getAllByTestId(/^algebra-row-/).at(-1)?.textContent).toContain("m1");
  });

  it("supports dragging the canvas pan and selecting with the move tool", () => {
    render(<MathLab2DPanel appearance="eye-care" />);
    const canvas = screen.getByTestId("geo-canvas-2d") as HTMLCanvasElement;
    // 平移画布
    pointer(canvas, "pointerDown", CENTER.x, CENTER.y);
    pointer(canvas, "pointerMove", CENTER.x + 30, CENTER.y + 10);
    pointer(canvas, "pointerUp", CENTER.x + 30, CENTER.y + 10);
    // 移动工具点击空白取消选择
    clickCanvas(canvas, 20, 20);
    expect(screen.queryByText(/已选对象/)).not.toBeInTheDocument();
    // 切换网格与缩放按钮
    fireEvent.click(screen.getByLabelText("隐藏网格"));
    expect(screen.getByLabelText("显示网格")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("放大画布"));
    fireEvent.click(screen.getByLabelText("缩小画布"));
    fireEvent.click(screen.getByLabelText("重置视图"));
    expect(screen.getByTestId("geo-canvas-2d-container")).toBeInTheDocument();
  });

  it("starts with an initial document", () => {
    const document: GeoDocument = {
      objects: [
        { id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true },
        { id: "p2", type: "point", label: "B", kind: "free", x: 3, y: 4, parents: [], visible: true },
        { id: "s1", type: "segment", label: "s1", kind: "two-point", parents: ["p1", "p2"], visible: true },
      ],
    };
    render(<MathLab2DPanel appearance="light" initialDocument={document} />);
    expect(screen.getByText(/3 个对象/)).toBeInTheDocument();
    expect(screen.getByText(/5 长度/)).toBeInTheDocument();
  });
});

describe("MathLab2DPanel multi-selection", () => {
  function MultiSelectionUndoHarness() {
    const actionRef = useRef<MathLabPanelHandle>(null);
    const initialDocument: GeoDocument = { objects: [
      { id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true },
      { id: "p2", type: "point", label: "B", kind: "free", x: 2, y: 0, parents: [], visible: true },
      { id: "s1", type: "segment", label: "s1", kind: "two-point", parents: ["p1", "p2"], visible: true },
    ] };
    return <>
      <button type="button" onClick={() => actionRef.current?.undo()}>撤销吸附</button>
      <MathLab2DPanel appearance="light" initialDocument={initialDocument} actionRef={actionRef} />
    </>;
  }

  beforeEach(() => {
    installPointerEventPolyfill();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(createFakeContext() as never);
  });

  it("multi-selects points, clears on blank and merges all selected points with references", () => {
    const document: GeoDocument = {
      objects: [
        { id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true },
        { id: "p2", type: "point", label: "B", kind: "free", x: 2, y: 0, parents: [], visible: true },
        { id: "p3", type: "point", label: "C", kind: "free", x: 4, y: 0, parents: [], visible: true },
        { id: "p4", type: "point", label: "D", kind: "free", x: 0, y: 2, parents: [], visible: true },
        { id: "s1", type: "segment", label: "s1", kind: "two-point", parents: ["p2", "p3"], visible: true },
      ],
    };
    render(<MathLab2DPanel appearance="light" initialDocument={document} />);
    const canvas = screen.getByTestId("geo-canvas-2d");
    clickCanvas(canvas, 480, 290);
    clickCanvas(canvas, 576, 290);
    expect(screen.getByTestId("math-lab-2d-selected-ids")).toHaveTextContent("p1,p2");
    clickCanvas(canvas, 10, 10);
    expect(screen.getByTestId("math-lab-2d-selected-ids")).toHaveTextContent("");
    clickCanvas(canvas, 480, 290);
    clickCanvas(canvas, 576, 290);
    clickCanvas(canvas, 672, 290);
    const multiSelection = screen.getByTestId("math-lab-2d-multi-selection");
    fireEvent.click(within(multiSelection).getByRole("button", { name: "吸附" }));
    const result = JSON.parse(screen.getByTestId("math-lab-2d-document").textContent!) as GeoDocument;
    expect(result.objects.filter(isPoint).map((point) => point.id)).toEqual(["p1", "p4"]);
    expect(result.objects.find((object) => object.id === "s1")).toMatchObject({ parents: ["p1", "p1"] });
    expect(screen.getByTestId("math-lab-2d-hint")).toHaveTextContent("3 个点合并");
  });

  it("undoes the whole snap transaction and keeps the surviving object selected", () => {
    render(<MultiSelectionUndoHarness />);
    const canvas = screen.getByTestId("geo-canvas-2d");
    clickCanvas(canvas, 480, 290);
    clickCanvas(canvas, 576, 290);
    fireEvent.click(within(screen.getByTestId("math-lab-2d-multi-selection")).getByRole("button", { name: "吸附" }));
    expect(JSON.parse(screen.getByTestId("math-lab-2d-document").textContent!).objects).toHaveLength(2);
    expect(screen.getByTestId("math-lab-properties")).toHaveTextContent("已选对象：A");
    fireEvent.click(screen.getByRole("button", { name: "撤销吸附" }));
    expect(JSON.parse(screen.getByTestId("math-lab-2d-document").textContent!).objects).toHaveLength(3);
    expect(screen.getByTestId("math-lab-properties")).toHaveTextContent("已选对象：A");
    expect(screen.getByTestId("math-lab-2d-selected-ids")).toHaveTextContent("");
  });

  it("snaps a free point onto a selected segment regardless of selection order", () => {
    const document: GeoDocument = {
      objects: [
        { id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true },
        { id: "p2", type: "point", label: "B", kind: "free", x: 2, y: 0, parents: [], visible: true },
        { id: "p3", type: "point", label: "C", kind: "free", x: 3, y: 1, parents: [], visible: true },
        { id: "s1", type: "segment", label: "s1", kind: "two-point", parents: ["p1", "p2"], visible: true },
      ],
    };
    render(<MathLab2DPanel appearance="light" initialDocument={document} />);
    const canvas = screen.getByTestId("geo-canvas-2d");
    clickCanvas(canvas, 528, 290);
    clickCanvas(canvas, 624, 242);
    fireEvent.click(within(screen.getByTestId("math-lab-2d-multi-selection")).getByRole("button", { name: "吸附" }));
    const result = JSON.parse(screen.getByTestId("math-lab-2d-document").textContent!) as GeoDocument;
    expect(result.objects.find((object) => object.id === "p3")).toMatchObject({ kind: "on-curve", parents: ["s1"], x: 2, y: 0, parameter: 1 });
  });

  it("selects native axes, creates constrained axis points and preserves them through undo/redo and JSON", async () => {
    function AxisHistoryHarness() {
      const actionRef = useRef<MathLabPanelHandle>(null);
      const free: GeoDocument = { objects: [
        { id: "free", type: "point", label: "P", kind: "free", x: 4, y: 2, parents: [], visible: true },
      ] };
      return <>
        <button type="button" onClick={() => actionRef.current?.undo()}>撤销轴操作</button>
        <button type="button" onClick={() => actionRef.current?.redo()}>重做轴操作</button>
        <MathLab2DPanel appearance="light" initialDocument={free} actionRef={actionRef} />
      </>;
    }
    render(<AxisHistoryHarness />);
    const canvas = screen.getByTestId("geo-canvas-2d");
    const readDocument = () => JSON.parse(screen.getByTestId("math-lab-2d-document").textContent!) as GeoDocument;

    // 空白点击仍取消选择；轴自身可选择，且不会悄悄增加持久对象。
    clickCanvas(canvas, 10, 150);
    expect(screen.getByTestId("math-lab-2d-selected-ids")).toHaveTextContent("");
    clickCanvas(canvas, 720, 290);
    expect(screen.getByTestId("math-lab-2d-selected-ids")).toHaveTextContent("coordinate-axis-x");
    expect(screen.getByTestId("math-lab-properties")).toHaveTextContent("x 轴（原坐标系）");
    expect(readDocument().objects).toHaveLength(1);
    clickCanvas(canvas, 10, 150);
    clickCanvas(canvas, 480, 242);
    expect(screen.getByTestId("math-lab-2d-selected-ids")).toHaveTextContent("coordinate-axis-y");

    // 点与 x 轴多选后形成真实约束，再撤销、重做整次事务。
    clickCanvas(canvas, 672, 194);
    expect(screen.getByTestId("math-lab-2d-selected-ids")).toHaveTextContent("coordinate-axis-y,free");
    clickCanvas(canvas, 480, 242); // 再次点 y 轴取消该选项，保留自由点
    clickCanvas(canvas, 768, 290);
    await waitFor(() => expect(screen.getByTestId("math-lab-2d-selected-ids")).toHaveTextContent("free,coordinate-axis-x"));
    fireEvent.click(within(screen.getByTestId("math-lab-2d-multi-selection")).getByRole("button", { name: "吸附" }));
    expect(readDocument().objects.find((object) => object.id === "free")).toMatchObject({
      kind: "on-curve", parents: ["coordinate-axis-x"], x: 4, y: 0, parameter: 4,
    });
    expect(readDocument().objects.find((object) => object.id === "coordinate-axis-x")).toMatchObject({ kind: "coordinate-axis", parents: [] });
    fireEvent.click(screen.getByRole("button", { name: "撤销轴操作" }));
    expect(readDocument().objects).toHaveLength(1);
    expect(readDocument().objects[0]).toMatchObject({ id: "free", kind: "free", x: 4, y: 2 });
    fireEvent.click(screen.getByRole("button", { name: "重做轴操作" }));
    expect(readDocument().objects.find((object) => object.id === "free")).toMatchObject({ kind: "on-curve", parents: ["coordinate-axis-x"] });

    // 显式点工具也在轴上创建 on-curve 点，拖动不会离开原轴。
    fireEvent.click(screen.getByRole("button", { name: "点" }));
    clickCanvas(canvas, 528, 285);
    const added = readDocument();
    const point = added.objects.filter(isPoint).find((object) => object.id !== "free")!;
    expect(point).toMatchObject({ kind: "on-curve", parents: ["coordinate-axis-x"], x: 1, y: 0 });
    pointer(canvas, "pointerDown", 528, 290);
    pointer(canvas, "pointerMove", 576, 194);
    pointer(canvas, "pointerUp", 576, 194);
    expect(readDocument().objects.find((object) => object.id === point.id)).toMatchObject({ x: 2, y: 0 });
    expect(serializeMathLabExperiment(createMathLabSnapshot({ geometry2d: readDocument() }))).toContain("coordinate-axis-x");

    fireEvent.click(screen.getByRole("button", { name: "选择与视图" }));
    fireEvent.click(screen.getByRole("button", { name: "显示/隐藏坐标轴" }));
    expect(screen.getByRole("button", { name: "显示/隐藏坐标轴" })).toHaveAttribute("aria-pressed", "false");
    clickCanvas(canvas, 768, 290);
    expect(readDocument().objects.filter(isPoint)).toHaveLength(3); // 隐藏后不再命中轴，创建自由点
  });
});

describe("MathLab3DPanel", () => {
  beforeEach(() => {
    window.localStorage.removeItem("inteschool:math-lab:quick-tools:v1");
    installPointerEventPolyfill();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(createFakeContext() as never);
  });

  it("adds preset solids and supports undo, redo, clear and row actions", () => {
    render(<PanelActionHarness kind="3d" appearance="light" />);
    const panel = screen.getByTestId("math-lab-3d-panel");
    for (const name of [/保存到素材库/, /全屏/, /退出全屏/, /^撤销$/, /^重做$/, /^清空$/]) {
      expect(within(panel).queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.getByTitle("撤销")).toBeDisabled();
    expect(screen.getByTitle("重做")).toBeDisabled();
    expect(screen.getByTitle("清空画布")).toBeDisabled();
    expect(screen.getByText(/暂无立体对象/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "常用模型" }));
    fireEvent.click(screen.getByRole("button", { name: "添加长方体" }));
    expect(screen.getByText(/8 顶点/)).toBeInTheDocument();
    expect(screen.getByText(/36 体积/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "添加三棱柱" }));
    fireEvent.click(screen.getByRole("button", { name: "添加四棱锥" }));
    expect(screen.getByTestId("math-lab-3d-hint")).toHaveTextContent("已创建立体图形");

    expect(screen.getByTitle("撤销")).toBeEnabled();
    fireEvent.click(screen.getByTitle("撤销"));
    expect(screen.getByTitle("重做")).toBeEnabled();
    fireEvent.click(screen.getByTitle("重做"));

    const rows = screen.getAllByTestId(/^solid-row-/);
    fireEvent.click(within(rows[0]).getByTitle("选中对象"));
    expect(screen.getByText(/已选对象：/)).toBeInTheDocument();
    fireEvent.click(within(rows[0]).getByRole("button", { name: /隐藏 / }));
    expect(within(rows[0]).getByRole("button", { name: /显示 / })).toBeInTheDocument();
    fireEvent.click(within(rows[0]).getByRole("button", { name: /删除 / }));
    fireEvent.click(screen.getByTitle("清空画布"));
    expect(screen.getByText(/暂无立体对象/)).toBeInTheDocument();
    expect(screen.getByTitle("清空画布")).toBeDisabled();
  });

  it("creates points, edges, faces and measures on the 3D canvas", () => {
    render(<MathLab3DPanel appearance="dark" />);
    const canvas = screen.getByTestId("geo-canvas-3d") as HTMLCanvasElement;
    fireEvent.click(screen.getByRole("button", { name: "顶点" }));
    clickCanvas(canvas, CENTER.x, CENTER.y);
    expect(screen.getByText(/1 顶点/)).toBeInTheDocument();
    expect(screen.getByTestId("math-lab-3d-hint")).toHaveTextContent("已添加对象");

    // 棱工具：再次点击同一位置会命中已有点，然后点击空白自动生成新点
    fireEvent.click(screen.getByRole("button", { name: "棱" }));
    clickCanvas(canvas, CENTER.x, CENTER.y);
    clickCanvas(canvas, CENTER.x + 30, CENTER.y);
    expect(screen.getByText(/2 顶点/)).toBeInTheDocument();

    // 面工具：三顶点后完成面
    fireEvent.click(screen.getByRole("button", { name: "面" }));
    clickCanvas(canvas, CENTER.x, CENTER.y);
    clickCanvas(canvas, CENTER.x + 30, CENTER.y);
    clickCanvas(canvas, CENTER.x, CENTER.y - 30);
    fireEvent.click(screen.getAllByRole("button", { name: /完成面/ }).at(-1)!);
    expect(screen.getByTestId("math-lab-3d-hint")).toHaveTextContent("已创建多边形面");

    // 体积工具：在二级工具栏选择，依次点击 4 个顶点后自动完成
    fireEvent.click(screen.getByRole("button", { name: "度量与变换" }));
    fireEvent.click(screen.getByRole("button", { name: "度量体积" }));
    clickCanvas(canvas, 80, 80);
    clickCanvas(canvas, 150, 80);
    clickCanvas(canvas, 80, 150);
    clickCanvas(canvas, 150, 150);
    expect(screen.getByTestId("math-lab-3d-hint")).toHaveTextContent("已度量体积");
    expect(screen.getByText(/7 顶点/)).toBeInTheDocument();

    // 旋转视图、缩放与网格
    pointer(canvas, "pointerDown", 20, 20);
    pointer(canvas, "pointerMove", 40, 30);
    pointer(canvas, "pointerUp", 40, 30);
    pointer(canvas, "pointerDown", 20, 20, { shiftKey: true });
    pointer(canvas, "pointerMove", 30, 30, { shiftKey: true });
    pointer(canvas, "pointerUp", 30, 30, { shiftKey: true });
    fireEvent.click(screen.getByLabelText("放大三维视图"));
    fireEvent.click(screen.getByLabelText("缩小三维视图"));
    fireEvent.click(screen.getByLabelText("重置三维视角"));
    fireEvent.click(screen.getByLabelText("俯视对齐"));
    fireEvent.click(screen.getByLabelText("隐藏三维网格"));
    expect(screen.getByLabelText("显示三维网格")).toBeInTheDocument();
  });

  it("renders an initial document and drags a point", () => {
    const initial: SolidDocument = {
      objects: [
        { id: "p1", type: "point3d", label: "A", kind: "free", x: 0, y: 0, z: 0, parents: [], visible: true },
        { id: "p2", type: "point3d", label: "B", kind: "free", x: 2, y: 0, z: 0, parents: [], visible: true },
        { id: "e1", type: "edge3d", label: "e1", parents: ["p1", "p2"], visible: true },
      ],
    };
    const Wrapper = () => {
      const [doc, setDoc] = useState(initial);
      const [refresh] = useState(0);
      return (
        <div data-refresh={refresh}>
          <MathLab3DPanel appearance="light" initialDocument={doc} key={doc.objects.length} />
          <button type="button" onClick={() => setDoc({ objects: [] })}>reset</button>
        </div>
      );
    };
    render(<Wrapper />);
    expect(screen.getByText(/2 顶点/)).toBeInTheDocument();
    const canvas = screen.getByTestId("geo-canvas-3d") as HTMLCanvasElement;
    // 拖动顶点：先命中点再拖动
    fireEvent.click(screen.getByRole("button", { name: "移动/旋转" }));
    const pointScreen = screen.getByText(/2 顶点/);
    expect(pointScreen).toBeInTheDocument();
    pointer(canvas, "pointerDown", 200, 200);
    pointer(canvas, "pointerMove", 220, 210);
    pointer(canvas, "pointerUp", 220, 210);
    fireEvent.pointerUp(window, { pointerId: 1 });
  });
});
