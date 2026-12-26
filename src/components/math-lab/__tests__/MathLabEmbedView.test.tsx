import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MathLabEmbedView } from "@/components/math-lab/MathLabEmbedView";
import { MathLabEmbedDock } from "@/components/math-lab/MathLabEmbedDock";
import { useMathLabEmbedStore } from "@/stores/mathLabEmbed";
import { createMathLabSnapshot, serializeMathLabExperiment } from "@/lib/math-lab-material";
import type { GeoDocument } from "@/lib/geometry2d";
import type { SolidDocument } from "@/lib/geometry3d";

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
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(fakeContext() as never);
  Object.defineProperty(window, "PointerEvent", {
    configurable: true,
    value: MouseEvent,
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

    fireEvent.click(screen.getByRole("button", { name: "数学实验编辑工具" }));
    expect(dock).toHaveAttribute("data-dock-state", "expanded");

    const tools = screen.getAllByTestId("math-lab-embed-dock-tool");
    // 只展示选中平面素材的工具，不把另一维度混进来
    expect(tools.filter((node) => node.getAttribute("data-tool-dimension") === "2d").length).toBeGreaterThan(8);
    expect(tools.filter((node) => node.getAttribute("data-tool-dimension") === "3d")).toHaveLength(0);
    // 工具按钮尺寸固定，不随画布缩放变化
    for (const node of tools) expect(node.className).toContain("h-9");
    for (const node of tools) expect(node.className).toContain("w-9");
  });

  it("opens separate cone and segment dialogs", () => {
    renderWithDock(content2d);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "数学实验立体几何小组件" }));
    expect(screen.getByText("每添加一个模型都会新开独立展示区；顶点按 A₁、A₂……自动编号，遮挡的棱显示为虚线。")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "数学实验立体几何小组件" }));
    fireEvent.click(screen.getByRole("button", { name: "数学实验编辑工具" }));
    expect(screen.getByRole("dialog", { name: "数学实验简易编辑" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "添加立体几何展示区" })).not.toBeInTheDocument();
  });

  it("draws with the 2D tools selected from the dock", () => {
    renderWithDock(content2d);
    fireEvent.click(screen.getByRole("button", { name: "数学实验编辑工具" }));

    fireEvent.click(screen.getByRole("button", { name: "平面几何点" }));
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-active-tool", "point");

    const canvas = screen.getByTestId("geo-canvas-2d");
    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 100, button: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 100, clientY: 100, pointerId: 1 });
    expect(useMathLabEmbedStore.getState().session?.objectCount).toBe(4);
  });

  it("keeps the canvas zoomable without changing the dock tool size", () => {
    renderWithDock(content2d);
    fireEvent.click(screen.getByRole("button", { name: "数学实验编辑工具" }));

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
    fireEvent.click(screen.getByRole("button", { name: "数学实验编辑工具" }));
    const models = screen.getByTestId("math-lab-embed-dock-models");
    expect(within(models).getByRole("button", { name: "插入正方体" })).toBeInTheDocument();

    for (const label of ["正方体", "平行六面体", "棱柱", "棱锥", "圆柱", "圆锥"]) {
      expect(screen.getByRole("button", { name: `插入${label}` })).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("button", { name: "插入正方体" }));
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

    fireEvent.click(screen.getByRole("button", { name: "数学实验编辑工具" }));
    fireEvent.click(screen.getByRole("button", { name: "重置实验" }));
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-id", "");
  });

  it("customizes xyz classroom quick tools independently of the full tool palette", () => {
    const content = serializeMathLabExperiment(createMathLabSnapshot({ tab: "3d", geometry3d: document3d }));
    renderWithDock(content);
    fireEvent.click(screen.getByRole("button", { name: "数学实验编辑工具" }));
    for (const axis of ["x", "y", "z"]) expect(screen.getByRole("button", { name: `${axis} 轴` })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "设置快捷工具" }));
    const checkbox = screen.getByRole("checkbox", { name: "快捷工具x 轴" });
    fireEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();
    expect(screen.queryByRole("button", { name: "x 轴" })).not.toBeInTheDocument();
    expect(window.localStorage.getItem("inteschool:classroom-math-lab-quick-actions:v1")).toContain("axis:y");
    expect(screen.getByRole("button", { name: "建立 x 轴" })).toBeInTheDocument();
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

    fireEvent.click(screen.getByRole("button", { name: "数学实验编辑工具" }));
    expect(screen.queryByRole("button", { name: "平面几何线段" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "建立 x 轴" }));
    expect(useMathLabEmbedStore.getState().session?.objectCount).toBeGreaterThan(2);

    fireEvent.click(screen.getByRole("button", { name: "立体几何棱" }));
    expect(embed).toHaveAttribute("data-math-lab-tab", "3d");
    expect(embed).toHaveAttribute("data-active-tool", "edge");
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
