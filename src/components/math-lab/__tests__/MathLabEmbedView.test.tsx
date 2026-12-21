import { fireEvent, render, screen } from "@testing-library/react";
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
});

describe("MathLabEmbedView", () => {
  it("renders a read-only 2D experiment with a collapsed toolbar by default", () => {
    const { container } = render(<MathLabEmbedView content={content2d} title="中位线实验" />);

    const embed = screen.getByTestId("math-lab-embed");
    expect(embed).toHaveAttribute("data-toolbar-state", "collapsed");
    expect(embed).toHaveAttribute("data-math-lab-tab", "2d");
    expect(screen.getByTestId("geo-canvas-2d")).toBeInTheDocument();
    expect(screen.getByTestId("math-lab-embed-toolbar")).toHaveTextContent("中位线实验");
    expect(screen.queryByRole("button", { name: "切换到立体几何" })).not.toBeInTheDocument();
    // 只读预览不显示编辑用的画布控制条
    expect(screen.queryByRole("button", { name: "放大画布" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "重置视图" })).not.toBeInTheDocument();
    expect(container.querySelector('[data-testid="geo-canvas-2d"]')).toHaveClass("cursor-default");
  });

  it("expands and collapses the preview toolbar on demand", () => {
    render(<MathLabEmbedView content={content2d} title="中位线实验" />);

    fireEvent.click(screen.getByRole("button", { name: "展开工具栏" }));
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-toolbar-state", "expanded");
    const switch3d = screen.getByRole("button", { name: "切换到立体几何" });
    expect(switch3d).toBeDisabled();
    expect(screen.getByRole("button", { name: "隐藏网格" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "隐藏网格" }));
    expect(screen.getByRole("button", { name: "显示网格" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByRole("button", { name: "折叠工具栏" }));
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-toolbar-state", "collapsed");
  });

  it("keeps the toolbar permanently collapsed in presentation mode", () => {
    render(<MathLabEmbedView content={content2d} title="课堂实验" presentation />);

    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-toolbar-state", "collapsed");
    expect(screen.queryByRole("button", { name: "展开工具栏" })).not.toBeInTheDocument();
    expect(screen.getByTestId("math-lab-embed-toolbar")).toHaveTextContent("课堂实验");
  });

  it("renders 3D experiments and allows switching back when 2D content exists", () => {
    const content = serializeMathLabExperiment(createMathLabSnapshot({
      tab: "3d",
      geometry2d: document2d,
      geometry3d: document3d,
    }));
    render(<MathLabEmbedView content={content} title="立体实验" />);

    const embed = screen.getByTestId("math-lab-embed");
    expect(embed).toHaveAttribute("data-math-lab-tab", "3d");
    expect(screen.getByTestId("geo-canvas-3d")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "放大三维视图" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "展开工具栏" }));
    fireEvent.click(screen.getByRole("button", { name: "切换到平面几何" }));
    expect(embed).toHaveAttribute("data-math-lab-tab", "2d");
    expect(screen.getByTestId("geo-canvas-2d")).toBeInTheDocument();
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
