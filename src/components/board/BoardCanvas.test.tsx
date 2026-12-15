import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BoardDocument } from "@/types";
import { addFreeBoardNode, freeNodeGeometry, adjustFreeNode } from "./board-free-node";
import { BoardCanvas } from "./BoardCanvas";
import { focusBoardNodes } from "./board-layout";

const board: BoardDocument = {
  id: "master:teacher-a", kind: "master", teacherId: "teacher-a", schoolId: "school-a", subject: "数学", title: "总导图", rootNodeId: "root",
  nodes: [
    { id: "root", parentId: null, label: "总导图", x: 50, y: 8 },
    { id: "parent", parentId: "root", label: "一级", x: 50, y: 25 },
    { id: "sibling", parentId: "root", label: "兄弟", x: 60, y: 25 },
    { id: "focus", parentId: "parent", label: "聚焦", x: 50, y: 40 },
    { id: "child", parentId: "focus", label: "子节点", x: 40, y: 60 },
    { id: "leaf", parentId: "child", label: "孙节点", x: 40, y: 80 },
  ],
  edges: [{ id: "parent:focus", from: "parent", to: "focus", style: "solid", arrow: "forward", route: "straight" }],
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("board canvas focus view", () => {
  it("places the parent above the focus and children below", () => {
    const positioned = focusBoardNodes(board, "focus");
    const location = (id: string) => positioned.find((item) => item.node.id === id)!;
    expect(location("parent").y).toBeLessThan(location("focus").y);
    expect(location("child").y).toBeGreaterThan(location("focus").y);
    expect(location("leaf").distance).toBe(2);
  });

  it("exposes six ports and searches hidden nodes without displaying them", () => {
    const modified = { ...board, nodes: board.nodes.map((node) => node.id === "child" ? { ...node, hidden: true, pinned: true } : node) };
    const result = render(<BoardCanvas board={modified} selectedNodeId="focus" onSelectNode={() => {}} onChange={() => {}} />);
    expect(screen.queryByRole("button", { name: "导图节点 子节点" })).toBeNull();
    expect(screen.getByText("隐藏节点")).toBeInTheDocument();
    expect(screen.getByText("图钉节点")).toBeInTheDocument();
    expect(result.container.querySelectorAll('[data-board-port="top-left"]')).toHaveLength(3);
    fireEvent.change(screen.getByRole("textbox", { name: "搜索导图节点" }), { target: { value: "子节点" } });
    expect(screen.getByRole("button", { name: "子节点（已隐藏）" })).toBeInTheDocument();
  });

  it("hides only the visual title and still renders editable node content", () => {
    const modified = { ...board, nodes: board.nodes.map((node) => node.id === "focus"
      ? { ...node, hideLabel: true, richText: "<b>保留内容</b>" } : node) };
    const result = render(<BoardCanvas board={modified} selectedNodeId="focus" readonly />);
    const focus = result.container.querySelector('[data-board-node-id="focus"]')!;
    expect(focus.textContent).not.toContain("聚焦");
    expect(focus.textContent).toContain("保留内容");
    expect(screen.getByRole("button", { name: "导图节点 聚焦" })).toBeInTheDocument();
  });

  it("keeps six tiny connection handles on pinned nodes and applies border options", () => {
    const modified = { ...board, nodes: board.nodes.map((node) => node.id === "focus"
      ? { ...node, pinned: true, borderVisible: false, borderColor: "#123abc" } : node) };
    const { container } = render(<BoardCanvas board={modified} selectedNodeId="focus" onChange={() => {}} />);
    const wrapper = container.querySelector('[data-board-node-id="focus"]')!;
    const button = wrapper.querySelector<HTMLButtonElement>('button[aria-label="导图节点 聚焦"]')!;
    expect(button.style.borderWidth).toBe("0px");
    expect(button.style.borderColor).toBe("rgb(18, 58, 188)");
    expect(wrapper.querySelectorAll("[data-board-port]")).toHaveLength(6);
    expect(wrapper.querySelector("[data-board-port] span")?.className).toContain("h-[2.4px]");
  });

  it("creates independent free nodes with move and scale handles", () => {
    const structure = addFreeBoardNode({ ...board, kind: "structure" });
    const node = structure.nodes.at(-1)!;
    expect(node.free).toBe(true);
    expect(structure.edges).toEqual(board.edges);
    expect(addFreeBoardNode(board)).toBe(board);
    const open = vi.fn();
    const change = vi.fn();
    const modified = { ...structure, nodes: structure.nodes.map((item) => item.id === node.id
      ? { ...item, freeQuestion: { type: "single", stem: "自由节点题干", options: ["选项"], answer: "", analysis: "" } } : item) };
    const { container } = render(<BoardCanvas board={modified} classroom onChange={change}
      onOpenFreeQuestion={open} renderFreeWriting={() => <span>书写层</span>} />);
    const wrapper = container.querySelector(`[data-board-node-id="${node.id}"]`)!;
    expect(within(wrapper as HTMLElement).getByText("自由节点题干")).toBeInTheDocument();
    expect(within(wrapper as HTMLElement).getByText("书写层")).toBeInTheDocument();
    expect(within(wrapper as HTMLElement).getAllByRole("button", { name: /移动自由节点/ })).toHaveLength(2);
    expect(within(wrapper as HTMLElement).getAllByRole("button", { name: /缩放自由节点/ })).toHaveLength(2);
    expect(within(wrapper as HTMLElement).getAllByRole("button", { name: /调整自由节点显示区域/ })).toHaveLength(4);
    fireEvent.doubleClick(wrapper);
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: node.id }));
    expect(freeNodeGeometry(99, 99, 2, 1000, 600)).toMatchObject({ freeScale: 2, x: 75.2, y: 72 });
  });

  it("resizes the viewport independently and scales towards the dragged right corner", () => {
    const node = { id: "free", label: "自由节点", parentId: null, x: 50, y: 50, freeScale: 1 };
    expect(adjustFreeNode(node, "right", 60, 0, 1000, 600)).toMatchObject({ freeWidth: 300, freeHeight: 160, x: 53, y: 50 });
    expect(adjustFreeNode(node, "top", 0, -60, 1000, 600)).toMatchObject({ freeWidth: 240, freeHeight: 220, x: 50, y: 45, freeContentOffsetY: 60 });
    expect(adjustFreeNode(node, "left", -60, 0, 1000, 600)).toMatchObject({ freeWidth: 300, freeHeight: 160, x: 47, y: 50, freeContentOffsetX: 60 });
    const expanded = { ...node, ...adjustFreeNode(node, "left", -60, 0, 1000, 600) };
    expect(adjustFreeNode(expanded, "left", 60, 0, 1000, 600)).toMatchObject({ freeWidth: 240, x: 50, freeContentOffsetX: 0 });
    expect(adjustFreeNode(node, "bottom", 0, 60, 1000, 600)).toMatchObject({ freeWidth: 240, freeHeight: 220, x: 50 });
    expect(adjustFreeNode(node, "bottom", 0, 60, 1000, 600).y).toBeCloseTo(55);
    expect(adjustFreeNode(node, "top-right", 120, -80, 1000, 600)).toMatchObject({ freeScale: 1.5 });
    expect(adjustFreeNode(node, "top-right", 120, -80, 1000, 600).x).toBeCloseTo(56);
    expect(adjustFreeNode(node, "top-right", 120, -80, 1000, 600).y).toBeCloseTo(43.3333);
    expect(adjustFreeNode(node, "bottom-right", 120, 80, 1000, 600).y).toBeCloseTo(56.6667);
  });

  it("creates a connected node only when a handle is released on empty canvas", () => {
    const change = vi.fn();
    const select = vi.fn();
    const { container } = render(<BoardCanvas board={board} selectedNodeId="focus"
      onChange={change} onSelectNode={select} />);
    const canvas = container.querySelector('[role="group"]') as HTMLDivElement;
    vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600,
      x: 0, y: 0, toJSON: () => ({}),
    });
    const originalHitTest = document.elementFromPoint;
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => null });
    try {
      const source = container.querySelector<HTMLButtonElement>(
        '[data-board-node="focus"][data-board-port="right"]')!;
      fireEvent.pointerDown(source, { clientX: 500, clientY: 200, pointerId: 1 });
      fireEvent.pointerMove(source, { clientX: 800, clientY: 360, pointerId: 1 });
      fireEvent.pointerUp(source, { clientX: 800, clientY: 360, pointerId: 1 });
      expect(change).toHaveBeenCalledTimes(1);
      const updated = change.mock.calls[0][0] as BoardDocument;
      expect(updated.nodes).toHaveLength(board.nodes.length + 1);
      expect(updated.edges.at(-1)).toMatchObject({ from: "focus", fromPort: "right", toPort: "left" });
      expect(select).toHaveBeenCalledWith(updated.nodes.at(-1)?.id);
    } finally {
      Object.defineProperty(document, "elementFromPoint",
        { configurable: true, value: originalHitTest });
    }
  });

  it("renders focus labels and SVG links", () => {
    const result = render(<BoardCanvas board={board} selectedNodeId="focus" readonly />);
    expect(screen.getByRole("button", { name: "导图节点 聚焦" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "导图节点 子节点" })).toBeInTheDocument();
    expect(result.container.querySelector("svg path[marker-end]")).toBeTruthy();
  });
});
