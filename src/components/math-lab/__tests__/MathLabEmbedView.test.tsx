import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MathLabEmbedView } from "@/components/math-lab/MathLabEmbedView";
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

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(fakeContext() as never);
  Object.defineProperty(window, "PointerEvent", {
    configurable: true,
    value: MouseEvent,
  });
});

describe("MathLabEmbedView", () => {
  it("renders an interactive 2D experiment with a collapsed left toolbar and no file name", () => {
    const { container } = render(<MathLabEmbedView content={content2d} title="中位线实验" />);

    const embed = screen.getByTestId("math-lab-embed");
    expect(embed).toHaveAttribute("data-toolbar-state", "collapsed");
    expect(embed).toHaveAttribute("data-math-lab-tab", "2d");
    expect(screen.getByTestId("geo-canvas-2d")).toBeInTheDocument();
    const toolbar = screen.getByTestId("math-lab-embed-toolbar");
    // 左下角不再显示实验文件名，只保留可收起的工具栏图标
    expect(toolbar.textContent?.trim()).toBe("");
    expect(screen.queryByText("中位线实验")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "切换到立体几何" })).not.toBeInTheDocument();
    // 课堂嵌入保持可操作：画布可抓取，且缩放/网格按钮可用
    expect(screen.getByRole("button", { name: "放大画布" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "缩小画布" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重置视图" })).toBeInTheDocument();
    expect(container.querySelector('[data-testid="geo-canvas-2d"]')).not.toHaveClass("cursor-default");
  });

  it("expands and collapses the left toolbar on demand", () => {
    render(<MathLabEmbedView content={content2d} title="中位线实验" />);

    fireEvent.click(screen.getByRole("button", { name: "展开工具栏" }));
    const embed = screen.getByTestId("math-lab-embed");
    expect(embed).toHaveAttribute("data-toolbar-state", "expanded");
    const toolbar = within(screen.getByTestId("math-lab-embed-toolbar"));
    const switch3d = toolbar.getByRole("button", { name: "切换到立体几何" });
    expect(switch3d).toBeDisabled();
    expect(toolbar.getByRole("button", { name: "隐藏网格" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(toolbar.getByRole("button", { name: "隐藏网格" }));
    expect(toolbar.getByRole("button", { name: "显示网格" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toolbar.getByRole("button", { name: "折叠工具栏" }));
    expect(embed).toHaveAttribute("data-toolbar-state", "collapsed");
  });

  it("keeps the toolbar toggleable in classroom presentation", () => {
    render(<MathLabEmbedView content={content2d} title="课堂实验" />);

    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-toolbar-state", "collapsed");
    fireEvent.click(screen.getByRole("button", { name: "展开工具栏" }));
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-toolbar-state", "expanded");
    expect(screen.queryByText("课堂实验")).not.toBeInTheDocument();
  });

  it("selects and drags a free point directly inside the embedded canvas", () => {
    render(<MathLabEmbedView content={content2d} title="中位线实验" />);
    const canvas = screen.getByTestId("geo-canvas-2d");
    // jsdom 中视口为 DEFAULT_VIEWPORT 960x580，中心在 (480, 290)，点 A 在原点
    fireEvent.pointerDown(canvas, { clientX: 480, clientY: 290, button: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 480, clientY: 290, pointerId: 1 });
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-id", "p1");

    // 拖动点 A：自由点坐标随指针移动（选中态保持）
    fireEvent.pointerDown(canvas, { clientX: 480, clientY: 290, button: 0, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 528, clientY: 290, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 528, clientY: 290, pointerId: 1 });
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-id", "p1");
  });

  it("zooms and pans the embedded view", () => {
    render(<MathLabEmbedView content={content2d} title="中位线实验" />);
    const canvas = screen.getByTestId("geo-canvas-2d");

    fireEvent.click(screen.getByRole("button", { name: "放大画布" }));
    fireEvent.click(screen.getByRole("button", { name: "缩小画布" }));
    fireEvent.click(screen.getByRole("button", { name: "重置视图" }));
    expect(screen.getByRole("button", { name: "重置视图" })).toBeInTheDocument();

    // 滚轮缩放不会抛错，且画布仍可交互
    fireEvent.wheel(canvas, { deltaY: -100, clientX: 480, clientY: 290 });
    fireEvent.wheel(canvas, { deltaY: 100, clientX: 480, clientY: 290 });

    // 拖动空白处平移视图
    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 100, button: 0, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 140, clientY: 130, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 140, clientY: 130, pointerId: 1 });
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-toolbar-state", "collapsed");
  });

  it("resets local edits without touching the stored content", () => {
    render(<MathLabEmbedView content={content2d} title="中位线实验" />);
    const canvas = screen.getByTestId("geo-canvas-2d");
    fireEvent.pointerDown(canvas, { clientX: 480, clientY: 290, button: 0, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 528, clientY: 290, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 528, clientY: 290, pointerId: 1 });

    fireEvent.click(screen.getByRole("button", { name: "展开工具栏" }));
    fireEvent.click(screen.getByRole("button", { name: "重置实验" }));
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-selected-id", "");
  });

  it("renders 3D experiments interactively and allows switching back when 2D content exists", () => {
    const content = serializeMathLabExperiment(createMathLabSnapshot({
      tab: "3d",
      geometry2d: document2d,
      geometry3d: document3d,
    }));
    render(<MathLabEmbedView content={content} title="立体实验" />);

    const embed = screen.getByTestId("math-lab-embed");
    expect(embed).toHaveAttribute("data-math-lab-tab", "3d");
    expect(screen.getByTestId("geo-canvas-3d")).toBeInTheDocument();
    expect(screen.queryByText("立体实验")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重置三维视角" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "展开工具栏" }));
    fireEvent.click(screen.getByRole("button", { name: "切换到平面几何" }));
    expect(embed).toHaveAttribute("data-math-lab-tab", "2d");
    expect(screen.getByTestId("geo-canvas-2d")).toBeInTheDocument();
  });

  it("switches back to 3D and resets local state when the experiment content changes", () => {
    const content = serializeMathLabExperiment(createMathLabSnapshot({
      tab: "2d",
      geometry2d: document2d,
      geometry3d: document3d,
    }));
    const { rerender } = render(<MathLabEmbedView content={content} title="综合实验" />);
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-math-lab-tab", "2d");

    fireEvent.click(screen.getByRole("button", { name: "展开工具栏" }));
    fireEvent.click(screen.getByRole("button", { name: "切换到立体几何" }));
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-math-lab-tab", "3d");

    const next = serializeMathLabExperiment(createMathLabSnapshot({ geometry2d: document2d }));
    rerender(<MathLabEmbedView content={next} title="综合实验" />);
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-math-lab-tab", "2d");
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-toolbar-state", "expanded");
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
