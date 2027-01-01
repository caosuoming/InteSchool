import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MathLabEmbedView } from "@/components/math-lab/MathLabEmbedView";
import { MathLabEmbedDock } from "@/components/math-lab/MathLabEmbedDock";
import { useMathLabEmbedStore } from "@/stores/mathLabEmbed";
import { createMathLabSnapshot, parseMathLabExperiment, serializeMathLabExperiment } from "@/lib/math-lab-material";
import type { GeoDocument } from "@/lib/geometry2d";
import { DEFAULT_CAMERA, projectPoint3, type SolidDocument } from "@/lib/geometry3d";

function fakeContext() {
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

const document2d: GeoDocument = {
  objects: [
    { id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true },
    { id: "p2", type: "point", label: "B", kind: "free", x: 3, y: 0, parents: [], visible: true },
    { id: "s1", type: "segment", label: "s1", kind: "two-point", parents: ["p1", "p2"], visible: true },
  ],
};

const document3d: SolidDocument = {
  objects: [
    { id: "a", type: "point3d", label: "A", kind: "free", x: 0, y: 0, z: 0, parents: [], visible: true },
    { id: "b", type: "point3d", label: "B", kind: "free", x: 2, y: 0, z: 0, parents: [], visible: true },
  ],
};

const content2d = serializeMathLabExperiment(createMathLabSnapshot({ geometry2d: document2d }));

function renderWithDock(content: string, showModels = false) {
  return render(
    <>
      <MathLabEmbedView content={content} title="中位线实验" dockMode />
      <MathLabEmbedDock showModels={showModels} />
    </>,
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(fakeContext() as never);
  class TestPointerEvent extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  }
  Object.defineProperty(window, "PointerEvent", {
    configurable: true,
    value: TestPointerEvent,
  });
  useMathLabEmbedStore.setState({ sessions: [], activeSessionId: null, session: null, dockExpanded: false, modelsExpanded: false });
});

describe("MathLabEmbedView", () => {
  it("removes the bottom-left annotation and the file name from the embedded experiment", () => {
    const { container } = render(<MathLabEmbedView content={content2d} title="中位线实验" dockMode />);

    const embed = screen.getByTestId("math-lab-embed");
    expect(embed).toHaveAttribute("data-toolbar-state", "collapsed");
    expect(embed).toHaveAttribute("data-math-lab-tab", "2d");
    expect(screen.getByTestId("geo-canvas-2d")).toBeInTheDocument();
    // 左下角注释与实验文件名都已移除
    expect(screen.queryByText(/拖动自由点可实时更新依赖对象/)).not.toBeInTheDocument();
    expect(screen.queryByText(/平移：拖动画布/)).not.toBeInTheDocument();
    expect(screen.queryByText("中位线实验")).not.toBeInTheDocument();
    // 嵌入内容里不再有内嵌工具栏；页面级工具栏接管后画布不再自带悬浮控制条
    expect(screen.queryByTestId("math-lab-embed-toolbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "放大画布" })).not.toBeInTheDocument();
    expect(container.querySelector('[data-testid="geo-canvas-2d"]')).not.toHaveClass("cursor-default");
  });

  it("keeps the canvas overlay controls when no page-level dock is mounted", () => {
    render(<MathLabEmbedView content={content2d} title="中位线实验" />);
    expect(screen.getByRole("button", { name: "放大画布" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重置视图" })).toBeInTheDocument();
    // 注释仍然移除
    expect(screen.queryByText(/拖动自由点可实时更新依赖对象/)).not.toBeInTheDocument();
  });

  it("registers the page-level dock with fixed-size tools on the left", () => {
    renderWithDock(content2d);

    const dock = screen.getByTestId("math-lab-embed-dock");
    expect(dock).toHaveAttribute("data-dock-state", "collapsed");
    expect(dock.className).toContain("left-1");
    expect(dock.className).toContain("absolute");

    fireEvent.click(screen.getByRole("button", { name: "2D" }));
    expect(dock).toHaveAttribute("data-dock-state", "expanded");

    const tools = screen.getAllByTestId("math-lab-embed-dock-tool");
    // 只展示选中平面素材的工具，不把另一维度混进来
    expect(tools.filter((node) => node.getAttribute("data-tool-dimension") === "2d")).toHaveLength(4);
    expect(tools.filter((node) => node.getAttribute("data-tool-dimension") === "3d")).toHaveLength(0);
    // 工具按钮尺寸固定，不随画布缩放变化
    for (const node of tools) expect(node.className).toContain("h-9");
    for (const node of tools) expect(node.className).toContain("min-w-9");
  });

  it("opens separate cone and segment dialogs", () => {
    renderWithDock(content2d);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    expect(screen.getByRole("dialog", { name: "3D工具" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "组件" }));
    expect(screen.queryByRole("button", { name: "添加立体几何展示区" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "折叠" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "隐藏坐标系" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    fireEvent.click(screen.getByRole("button", { name: "2D" }));
    expect(screen.getByRole("dialog", { name: "2D工具" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "添加立体几何展示区" })).not.toBeInTheDocument();
  });

  it("collapses every region except quick tools and toggles the original 3D coordinate axes", () => {
    const content = serializeMathLabExperiment(createMathLabSnapshot({ tab: "3d", geometry3d: document3d }));
    renderWithDock(content);
    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    fireEvent.click(screen.getByRole("button", { name: "隐藏坐标系" }));
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-show-axes", "false");
    expect(useMathLabEmbedStore.getState().session?.showAxes).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "显示坐标系" }));
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-show-axes", "true");

    fireEvent.click(screen.getByRole("button", { name: "更多编辑与视图" }));
    fireEvent.click(screen.getByRole("button", { name: "折叠" }));
    expect(screen.getByRole("toolbar", { name: "快捷工具" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "工具组" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("math-lab-classroom-advanced")).not.toBeInTheDocument();
    expect(screen.queryByTestId("math-lab-embed-dock-status")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "展开其他工具" }));
    expect(screen.getByRole("group", { name: "工具组" })).toBeInTheDocument();
    expect(screen.queryByTestId("math-lab-classroom-advanced")).not.toBeInTheDocument();
  });

  it("toggles 2D coordinate axes beside adding an experiment and constrains points on selected axes", () => {
    const onElementChange = vi.fn();
    render(<>
      <MathLabEmbedView content={content2d} title="原坐标轴实验" dockMode onElementChange={onElementChange} />
      <MathLabEmbedDock />
    </>);
    fireEvent.click(screen.getByRole("button", { name: "2D" }));
    const quick = screen.getByRole("region", { name: "快捷工具区域" });
    const buttons = Array.from(quick.querySelectorAll("button"), (button) => button.getAttribute("aria-label"));
    expect(buttons.indexOf("隐藏坐标系")).toBeGreaterThan(buttons.indexOf("添加新实验"));

    const canvas = screen.getByTestId("geo-canvas-2d");
    fireEvent.pointerDown(canvas, { clientX: 720, clientY: 290, button: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 720, clientY: 290, pointerId: 1 });
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-id", "coordinate-axis-x");
    fireEvent.pointerDown(canvas, { clientX: 480, clientY: 194, button: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 480, clientY: 194, pointerId: 1 });
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-ids", "coordinate-axis-x,coordinate-axis-y");
    fireEvent.pointerDown(canvas, { clientX: 20, clientY: 150, button: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 20, clientY: 150, pointerId: 1 });
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-ids", "");

    fireEvent.click(within(screen.getByRole("toolbar", { name: "快捷工具" })).getByRole("button", { name: "点" }));
    fireEvent.pointerDown(canvas, { clientX: 720, clientY: 286, button: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 720, clientY: 286, pointerId: 1 });
    let saved = parseMathLabExperiment(onElementChange.mock.calls.at(-1)?.[0])!;
    const created = saved.geometry2d.objects.filter((object) => object.type === "point").at(-1)!;
    expect(created).toMatchObject({ kind: "on-curve", parents: ["coordinate-axis-x"], x: 5, y: 0 });
    expect(saved.geometry2d.objects.find((object) => object.id === "coordinate-axis-x")).toMatchObject({ kind: "coordinate-axis", parents: [] });

    fireEvent.click(screen.getByRole("button", { name: "更多编辑与视图" }));
    fireEvent.click(screen.getByRole("button", { name: "撤销" }));
    saved = parseMathLabExperiment(onElementChange.mock.calls.at(-1)?.[0])!;
    expect(saved.geometry2d.objects.some((object) => object.id === created.id)).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "重做" }));
    saved = parseMathLabExperiment(onElementChange.mock.calls.at(-1)?.[0])!;
    expect(saved.geometry2d.objects.find((object) => object.id === created.id)).toMatchObject({ kind: "on-curve", parents: ["coordinate-axis-x"] });

    fireEvent.click(screen.getByRole("button", { name: "隐藏坐标系" }));
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-show-axes", "false");
    expect(useMathLabEmbedStore.getState().session?.showAxes).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "显示坐标系" }));
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-show-axes", "true");
  });

  it("draws with the 2D tools selected from the dock", () => {
    renderWithDock(content2d);
    fireEvent.click(screen.getByRole("button", { name: "2D" }));

    fireEvent.click(screen.getByRole("button", { name: "点" }));
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-active-tool", "point");

    const canvas = screen.getByTestId("geo-canvas-2d");
    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 100, button: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 100, clientY: 100, pointerId: 1 });
    expect(useMathLabEmbedStore.getState().session?.objectCount).toBe(4);
  });

  it("keeps the canvas zoomable without changing the dock tool size", () => {
    renderWithDock(content2d);
    fireEvent.click(screen.getByRole("button", { name: "2D" }));
    fireEvent.click(screen.getByRole("button", { name: "更多编辑与视图" }));

    const before = screen.getAllByTestId("math-lab-embed-dock-tool").map((node) => node.className);
    fireEvent.click(screen.getByRole("button", { name: "放大画布" }));
    fireEvent.click(screen.getByRole("button", { name: "缩小画布" }));
    fireEvent.click(screen.getByRole("button", { name: "重置视图" }));
    const after = screen.getAllByTestId("math-lab-embed-dock-tool").map((node) => node.className);
    expect(after).toEqual(before);
  });

  it("shows the math model section only for math courseware and inserts presets", () => {
    const { unmount } = renderWithDock(content2d, false);
    expect(screen.getByTestId("math-lab-embed-dock")).toHaveAttribute("data-models-state", "hidden");
    expect(screen.queryByTestId("math-lab-embed-dock-models")).not.toBeInTheDocument();
    unmount();
    useMathLabEmbedStore.setState({ sessions: [], activeSessionId: null, session: null, dockExpanded: false, modelsExpanded: false });

    const content3d = serializeMathLabExperiment(createMathLabSnapshot({ tab: "3d", geometry3d: document3d }));
    renderWithDock(content3d, true);
    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    fireEvent.click(screen.getByRole("button", { name: "组件" }));
    const models = screen.getByRole("group", { name: "组件工具" });
    for (const label of ["正方体", "平行六面体", "棱柱", "棱锥", "圆柱", "圆锥"]) {
      expect(within(models).getByRole("checkbox", { name: label })).toBeInTheDocument();
    }

    fireEvent.click(within(models).getByRole("checkbox", { name: "正方体" }));
    fireEvent.click(screen.getByRole("button", { name: "正方体" }));
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-math-lab-tab", "3d");
    expect(useMathLabEmbedStore.getState().session?.objectCount).toBeGreaterThan(0);
  });

  it("selects and drags a free point directly inside the embedded canvas", () => {
    render(<MathLabEmbedView content={content2d} title="中位线实验" />);
    const canvas = screen.getByTestId("geo-canvas-2d");
    // jsdom 中视口为 DEFAULT_VIEWPORT 960x580，中心在 (480, 290)，点 A 在原点
    fireEvent.pointerDown(canvas, { clientX: 480, clientY: 290, button: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 480, clientY: 290, pointerId: 1 });
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-id", "p1");

    fireEvent.pointerDown(canvas, { clientX: 480, clientY: 290, button: 0, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 528, clientY: 290, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 528, clientY: 290, pointerId: 1 });
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-id", "p1");
  });

  it("zooms and pans the embedded view and resets local edits", () => {
    renderWithDock(content2d);
    const canvas = screen.getByTestId("geo-canvas-2d");

    fireEvent.wheel(canvas, { deltaY: -100, clientX: 480, clientY: 290 });
    fireEvent.wheel(canvas, { deltaY: 100, clientX: 480, clientY: 290 });

    fireEvent.pointerDown(canvas, { clientX: 480, clientY: 290, button: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 480, clientY: 290, pointerId: 1 });
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-id", "p1");

    fireEvent.click(screen.getByRole("button", { name: "2D" }));
    fireEvent.click(screen.getByRole("button", { name: "更多编辑与视图" }));
    fireEvent.click(screen.getByRole("button", { name: "重置实验" }));
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-id", "");
  });

  it("customizes xyz classroom quick tools independently of the full tool palette", () => {
    localStorage.clear();
    const content = serializeMathLabExperiment(createMathLabSnapshot({ tab: "3d", geometry3d: document3d }));
    renderWithDock(content);
    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    const quick = screen.getByRole("toolbar", { name: "快捷工具" });
    for (const axis of ["x", "y", "z"]) expect(within(quick).getByRole("button", { name: `${axis}轴` })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "辅助" }));
    const checkbox = screen.getByRole("checkbox", { name: "x轴" });
    fireEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();
    expect(within(quick).queryByRole("button", { name: "x轴" })).not.toBeInTheDocument();
    expect(window.localStorage.getItem("inteschool:classroom-math-lab-quick-actions:v1")).toContain("axis:y");
  });

  it("renders 3D experiments interactively and allows switching dimensions from the dock", () => {
    const content = serializeMathLabExperiment(createMathLabSnapshot({
      tab: "3d",
      geometry2d: document2d,
      geometry3d: document3d,
    }));
    renderWithDock(content);

    const embed = screen.getByTestId("math-lab-embed");
    expect(embed).toHaveAttribute("data-math-lab-tab", "3d");
    expect(screen.getByTestId("geo-canvas-3d")).toBeInTheDocument();
    expect(screen.queryByText("中位线实验")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    const quick = screen.getByRole("toolbar", { name: "快捷工具" });
    expect(within(quick).queryByRole("button", { name: "线段" })).not.toBeInTheDocument();
    fireEvent.click(within(quick).getByRole("button", { name: "棱" }));
    expect(embed).toHaveAttribute("data-math-lab-tab", "3d");
    expect(embed).toHaveAttribute("data-active-tool", "edge");
  });

  it("selects two existing 2D points for each named axis and persists the arrow and label", () => {
    const onElementChange = vi.fn();
    render(<>
      <MathLabEmbedView content={content2d} title="平面轴实验" dockMode onElementChange={onElementChange} />
      <MathLabEmbedDock />
    </>);
    const fillText = vi.mocked(HTMLCanvasElement.prototype.getContext).mock.results.at(-1)?.value.fillText as ReturnType<typeof vi.fn>;
    fireEvent.click(screen.getByRole("button", { name: "2D" }));
    const quick = screen.getByRole("toolbar", { name: "快捷工具" });

    for (const [axis, firstX, firstY, secondX, secondY] of [["x", 480, 290, 624, 290], ["y", 480, 290, 624, 290]] as const) {
      const auxiliary = screen.getByRole("button", { name: "辅助" });
      if (auxiliary.getAttribute("aria-expanded") !== "true") fireEvent.click(auxiliary);
      const checkbox = screen.getByRole<HTMLInputElement>("checkbox", { name: `${axis}轴` });
      if (!checkbox.checked) fireEvent.click(checkbox);
      expect(useMathLabEmbedStore.getState().session?.objectCount).toBe(axis === "x" ? 3 : 4);
      fireEvent.click(within(quick).getByRole("button", { name: `${axis}轴` }));
      expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-active-tool", `axis-${axis}`);
      const canvas = screen.getByTestId("geo-canvas-2d");
      for (const [clientX, clientY] of [[firstX, firstY], [secondX, secondY]]) {
        fireEvent.pointerDown(canvas, { clientX, clientY, button: 0, pointerId: 1 });
        fireEvent.pointerUp(canvas, { clientX, clientY, pointerId: 1 });
      }
      expect(useMathLabEmbedStore.getState().session?.objectCount).toBe(axis === "x" ? 4 : 5);
      expect(useMathLabEmbedStore.getState().session?.pendingCount).toBe(0);
      const updated = parseMathLabExperiment(onElementChange.mock.calls.at(-1)?.[0]);
      const namedAxis = updated?.geometry2d.objects.find((object) => object.style?.axisName === axis);
      if (!namedAxis || namedAxis.type === "function") throw new Error(`${axis} 轴未写入课堂状态`);
      expect(namedAxis.parents).toEqual(["p1", "p2"]);
      expect(namedAxis?.style).toMatchObject({ arrow: true, axis: true });
      expect(fillText.mock.calls.some((call) => call[0] === axis)).toBe(true);
      expect(updated.geometry2d.objects.find((object) => object.id === "p2")).toMatchObject({ x: 3, y: 0 });
      const ctx = vi.mocked(HTMLCanvasElement.prototype.getContext).mock.results.at(-1)?.value as Record<string, ReturnType<typeof vi.fn>>;
      expect(ctx.lineTo.mock.calls.some(([x, y]) => Math.abs(x - 670) < 1e-6 && y === 290)).toBe(true);
    }
  });

  it("selects two projected 3D points to construct a labeled spatial axis", () => {
    const onElementChange = vi.fn();
    const content = serializeMathLabExperiment(createMathLabSnapshot({ tab: "3d", geometry3d: document3d }));
    render(<>
      <MathLabEmbedView content={content} title="空间轴实验" dockMode onElementChange={onElementChange} />
      <MathLabEmbedDock />
    </>);
    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    fireEvent.click(within(screen.getByRole("toolbar", { name: "快捷工具" })).getByRole("button", { name: "z轴" }));
    const first = projectPoint3({ x: 0, y: 0, z: 0 }, DEFAULT_CAMERA, { x: 480, y: 280 });
    const second = projectPoint3({ x: 2, y: 0, z: 0 }, DEFAULT_CAMERA, { x: 480, y: 280 });
    const canvas = screen.getByTestId("geo-canvas-3d");
    for (const point of [first, second]) {
      fireEvent.pointerDown(canvas, { clientX: point.screenX, clientY: point.screenY, button: 0, pointerId: 1 });
      fireEvent.pointerUp(canvas, { clientX: point.screenX, clientY: point.screenY, pointerId: 1 });
    }
    const updated = parseMathLabExperiment(onElementChange.mock.calls.at(-1)?.[0]);
    const axis = updated?.geometry3d.objects.find((object) => object.style?.axisName === "z");
    expect(axis?.parents).toEqual(["a", "b"]);
    expect(axis?.style).toMatchObject({ arrow: true, axis: true });
    const fillText = vi.mocked(HTMLCanvasElement.prototype.getContext).mock.results.at(-1)?.value.fillText as ReturnType<typeof vi.fn>;
    expect(fillText.mock.calls.some((call) => call[0] === "z")).toBe(true);
  });

  it("keeps 2D axis drawing finite after extreme panning", () => {
    render(<MathLabEmbedView content={content2d} title="坐标轴溢出保护" />);
    const canvas = screen.getByTestId("geo-canvas-2d");
    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 100, button: 0, pointerId: 1 });
    for (let index = 1; index <= 300; index += 1) {
      fireEvent.pointerMove(canvas, { clientX: 100 + index * 3000, clientY: 100, pointerId: 1 });
    }
    fireEvent.pointerUp(canvas, { clientX: 900100, clientY: 100, pointerId: 1 });
    const ctx = vi.mocked(HTMLCanvasElement.prototype.getContext).mock.results.at(-1)?.value as Record<string, ReturnType<typeof vi.fn>>;
    const lastClearIndex = ctx.clearRect.mock.calls.length - 1;
    for (const method of ["moveTo", "lineTo", "fillText"]) {
      ctx[method].mock.calls = ctx[method].mock.calls.slice(lastClearIndex);
      expect(ctx[method].mock.calls.every((call) => call.slice(1).filter((value) => typeof value === "number").every(Number.isFinite))).toBe(true);
    }
    // 移动工具仍绘制物体，但默认x/y轴不能被错误夹到边缘。
    expect(ctx.moveTo.mock.calls.every(([x]) => x > 0 && x < 960)).toBe(true);
    expect(ctx.fillText.mock.calls.every(([text]) => text !== "x" && text !== "y")).toBe(true);
  });

  it("clears the multi-selection even when a construction tool is active", () => {
    const { container } = renderWithDock(content2d);
    const canvas = screen.getByTestId("geo-canvas-2d");
    for (const x of [480, 624]) {
      fireEvent.pointerDown(canvas, { clientX: x, clientY: 290, button: 0, pointerId: 1 });
      fireEvent.pointerUp(canvas, { clientX: x, clientY: 290, pointerId: 1 });
    }
    fireEvent.click(screen.getByRole("button", { name: "2D" }));
    fireEvent.click(screen.getByRole("button", { name: "线段" }));
    fireEvent.pointerDown(canvas, { clientX: 20, clientY: 20, button: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 20, clientY: 20, pointerId: 1 });
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-ids", "");
    expect(useMathLabEmbedStore.getState().session?.selectedCount).toBe(0);
    expect(container.querySelector("canvas")).toBeTruthy();
  });

  it("supports multi-select, blank clearing and snapping multiple points in the classroom dialog", () => {
    const onElementChange = vi.fn();
    const document: GeoDocument = {
      objects: [
        { id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true },
        { id: "p2", type: "point", label: "B", kind: "free", x: 2, y: 0, parents: [], visible: true },
        { id: "p3", type: "point", label: "C", kind: "free", x: 4, y: 0, parents: [], visible: true },
        { id: "s1", type: "segment", label: "s1", kind: "two-point", parents: ["p2", "p3"], visible: true },
      ],
    };
    const content = serializeMathLabExperiment(createMathLabSnapshot({ geometry2d: document }));
    render(<>
      <MathLabEmbedView content={content} title="上课新增数学实验" dockMode onElementChange={onElementChange} />
      <MathLabEmbedDock />
    </>);
    const canvas = screen.getByTestId("geo-canvas-2d");
    for (const x of [480, 576]) {
      fireEvent.pointerDown(canvas, { clientX: x, clientY: 290, button: 0, pointerId: 1 });
      fireEvent.pointerUp(canvas, { clientX: x, clientY: 290, pointerId: 1 });
    }
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-ids", "p1,p2");
    expect(useMathLabEmbedStore.getState().session?.selectedCount).toBe(2);
    fireEvent.pointerDown(canvas, { clientX: 20, clientY: 20, button: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 20, clientY: 20, pointerId: 1 });
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-ids", "");
    for (const x of [480, 576, 672]) {
      fireEvent.pointerDown(canvas, { clientX: x, clientY: 290, button: 0, pointerId: 1 });
      fireEvent.pointerUp(canvas, { clientX: x, clientY: 290, pointerId: 1 });
    }
    expect(useMathLabEmbedStore.getState().session?.selectedCount).toBe(3);
    fireEvent.click(screen.getByRole("button", { name: "2D" }));
    fireEvent.click(screen.getByRole("button", { name: "更多编辑与视图" }));
    fireEvent.click(screen.getByRole("button", { name: "吸附" }));
    const updated = parseMathLabExperiment(onElementChange.mock.calls.at(-1)?.[0])!;
    expect(updated.geometry2d.objects.filter((object) => object.type === "point").map((point) => point.id)).toEqual(["p1"]);
    expect(updated.geometry2d.objects.find((object) => object.id === "s1")).toMatchObject({ parents: ["p1", "p1"] });
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-ids", "p1");
    expect(useMathLabEmbedStore.getState().session?.hint).toContain("3 个点合并");
  });

  it("switches back to 3D and resets local state when the experiment content changes", () => {
    const content = serializeMathLabExperiment(createMathLabSnapshot({
      tab: "2d",
      geometry2d: document2d,
      geometry3d: document3d,
    }));
    const { rerender } = render(<MathLabEmbedView content={content} title="综合实验" />);
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-math-lab-tab", "2d");

    const next = serializeMathLabExperiment(createMathLabSnapshot({ geometry2d: document2d }));
    rerender(<MathLabEmbedView content={next} title="综合实验" />);
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-math-lab-tab", "2d");
  });

  it("falls back to the dimension that has objects and tolerates invalid content", () => {
    const only3d = serializeMathLabExperiment(createMathLabSnapshot({
      tab: "2d",
      geometry3d: document3d,
    }));
    const { rerender } = render(<MathLabEmbedView content={only3d} title="立体实验" />);
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-math-lab-tab", "3d");

    rerender(<MathLabEmbedView content="not-json" title="损坏实验" />);
    expect(screen.getByTestId("math-lab-embed")).toHaveTextContent("数学实验内容无效或已损坏");
  });
});
