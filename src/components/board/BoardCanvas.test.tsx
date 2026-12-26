import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BoardDocument } from "@/types";
import { addFreeBoardNode, freeNodeGeometry, adjustFreeNode, freeNodeHandleScale, FREE_NODE_HANDLE_SIZE, FREE_NODE_SELECTED_Z_INDEX, FREE_NODE_Z_INDEX } from "./board-free-node";
import { BoardCanvas } from "./BoardCanvas";
import { GRID_MAJOR_EVERY, GRID_MAJOR_STEP, GRID_MINOR_STEP, gridPosition, gridTicks, gridTileOrigin } from "./board-grid";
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

  it("keeps corner handles small and at a fixed screen size regardless of node scale", () => {
    const base = addFreeBoardNode({ ...board, kind: "structure" });
    const node = base.nodes.at(-1)!;
    // 手柄尺寸必须比原先的 16px（h-4 w-4）更小。
    expect(FREE_NODE_HANDLE_SIZE).toBeLessThan(16);
    // 选中层级高于普通节点，但低于 z-30 的画布边框与浮动面板。
    expect(FREE_NODE_SELECTED_Z_INDEX).toBeGreaterThan(FREE_NODE_Z_INDEX);
    expect(FREE_NODE_SELECTED_Z_INDEX).toBeLessThan(30);
    expect(freeNodeHandleScale(1)).toBe(1);
    expect(freeNodeHandleScale(2)).toBe(0.5);
    expect(freeNodeHandleScale(0.5)).toBe(2);
    // 非法或缺失的缩放系数退回 1，避免出现除零或负缩放。
    expect(freeNodeHandleScale(undefined)).toBe(1);
    expect(freeNodeHandleScale(0)).toBe(1);
    const scaled = { ...base, nodes: base.nodes.map((item) => item.id === node.id
      ? { ...item, freeScale: 2.5 } : item) };
    const { container } = render(<BoardCanvas board={scaled} classroom onChange={vi.fn()} />);
    const wrapper = container.querySelector(`[data-board-node-id="${node.id}"]`)!;
    const handles = [...wrapper.querySelectorAll<HTMLButtonElement>("[data-free-node-handle]")];
    expect(handles).toHaveLength(4);
    for (const handle of handles) {
      // 手柄自身尺寸固定，再乘以节点缩放系数的倒数，屏幕上恒为 FREE_NODE_HANDLE_SIZE。
      expect(handle.style.width).toBe(`${FREE_NODE_HANDLE_SIZE}px`);
      expect(handle.style.height).toBe(`${FREE_NODE_HANDLE_SIZE}px`);
      const own = Number(/scale\(([\d.]+)\)/.exec(handle.style.transform)?.[1]);
      expect(own).toBe(freeNodeHandleScale(2.5));
      expect(own * 2.5 * FREE_NODE_HANDLE_SIZE).toBeCloseTo(FREE_NODE_HANDLE_SIZE);
      // 不再使用随节点放缩的 h-4 w-4 固定类。
      expect(handle.className).not.toContain("h-4");
      expect(handle.className).not.toContain("w-4");
    }
  });

  it("renders free nodes with a transparent background and no opaque fill", () => {
    const structure = addFreeBoardNode({ ...board, kind: "structure" });
    const node = structure.nodes.at(-1)!;
    const { container } = render(<BoardCanvas board={structure} classroom onChange={vi.fn()} />);
    const wrapper = container.querySelector<HTMLElement>(`[data-board-node-id="${node.id}"]`)!;
    expect(wrapper.className).toContain("bg-transparent");
    expect(wrapper.className).not.toContain("bg-white");
  });

  it("raises the selected free node above every other node", () => {
    const first = addFreeBoardNode({ ...board, kind: "structure" });
    const withTwo = addFreeBoardNode(first);
    const ids = withTwo.nodes.filter((item) => item.free).map((item) => item.id);
    expect(ids).toHaveLength(2);
    const { container } = render(<BoardCanvas board={withTwo} classroom onChange={vi.fn()} />);
    const nodeElement = (id: string) => container.querySelector<HTMLElement>(`[data-board-node-id="${id}"]`)!;
    // 未选中时两个自由节点同级。
    expect(nodeElement(ids[0]).style.zIndex).toBe(String(FREE_NODE_Z_INDEX));
    expect(nodeElement(ids[1]).style.zIndex).toBe(String(FREE_NODE_Z_INDEX));
    // 选中第一个（更早渲染）后它必须高于后渲染的节点。
    const selected = render(<BoardCanvas board={withTwo} classroom onChange={vi.fn()} selectedNodeId={ids[0]} />);
    const selectedFirst = selected.container.querySelector<HTMLElement>(`[data-board-node-id="${ids[0]}"]`)!;
    const other = selected.container.querySelector<HTMLElement>(`[data-board-node-id="${ids[1]}"]`)!;
    expect(selectedFirst.style.zIndex).toBe(String(FREE_NODE_SELECTED_Z_INDEX));
    expect(selectedFirst).toHaveAttribute("data-free-node-selected", "true");
    expect(other.style.zIndex).toBe(String(FREE_NODE_Z_INDEX));
    expect(other).not.toHaveAttribute("data-free-node-selected");
    expect(Number(selectedFirst.style.zIndex)).toBeGreaterThan(Number(other.style.zIndex));
    selected.unmount();
    // 未受控选中：点击节点后内部维护选中态并置顶。
    fireEvent.click(nodeElement(ids[0]));
    expect(nodeElement(ids[0]).style.zIndex).toBe(String(FREE_NODE_SELECTED_Z_INDEX));
    expect(nodeElement(ids[1]).style.zIndex).toBe(String(FREE_NODE_Z_INDEX));
    // 在空白处按下鼠标取消选中，节点回到普通层级（jsdom 默认没有 PointerEvent，先补上）。
    Object.defineProperty(window, "PointerEvent", { configurable: true, value: MouseEvent });
    const canvas = container.querySelector('[role="group"]') as HTMLElement;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1 });
    expect(nodeElement(ids[0]).style.zIndex).toBe(String(FREE_NODE_Z_INDEX));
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

  it("runs the coordinate grid behind the board content when enabled", () => {
    const withGrid = render(<BoardCanvas board={{ ...board, kind: "structure" }} coordinateGrid readonly />);
    expect(screen.getByTestId("structure-board-grid")).toBeInTheDocument();
    expect(screen.getByTestId("structure-board-ticks-x")).toBeInTheDocument();
    expect(screen.getByTestId("structure-board-ticks-y")).toBeInTheDocument();
    expect(withGrid.container.querySelector("[data-testid=structure-board-grid]")).toBeTruthy();
    withGrid.unmount();
    render(<BoardCanvas board={board} readonly />);
    expect(screen.queryByTestId("structure-board-grid")).not.toBeInTheDocument();
  });

  it("labels grid ticks on both axes and keeps them inside the panned content layer", () => {
    const { container } = render(<BoardCanvas board={{ ...board, kind: "structure" }} coordinateGrid pan={{ x: 0.25, y: -0.5 }} readonly />);
    const content = screen.getByTestId("structure-board-content");
    const ticksX = within(screen.getByTestId("structure-board-ticks-x"));
    const ticksY = within(screen.getByTestId("structure-board-ticks-y"));
    expect(ticksX.getAllByText("1")).toHaveLength(1);
    expect(ticksX.getAllByText("-1")).toHaveLength(1);
    expect(ticksY.getAllByText("1")).toHaveLength(1);
    // 纵轴按数学惯例向上为正：数值 1 的标签位于原点上方。
    const yLabel = screen.getByTestId("structure-board-ticks-y")
      .querySelector<HTMLElement>('[data-grid-tick-label="y"][data-tick-value="1"]')!;
    expect(yLabel.style.top).toBe(gridPosition(-GRID_MAJOR_STEP));
    expect(yLabel.style.top).toContain("calc(50% - 120px)");
    // 刻度必须在平移层内部，才能随平移一起移动。
    expect(content.contains(screen.getByTestId("structure-board-ticks-x"))).toBe(true);
    expect(content.contains(screen.getByTestId("structure-board-ticks-y"))).toBe(true);
    const major = container.querySelector<HTMLElement>('[data-grid-tick="x"][data-tick-value="1"]')!;
    expect(major.style.left).toBe(gridPosition(GRID_MAJOR_STEP));
    const minor = container.querySelector<HTMLElement>('[data-grid-tick="x"]:not([data-tick-major])');
    expect(minor).toBeTruthy();
    expect(minor?.dataset.tickValue).toBeUndefined();
    expect(major.style.height).toBe("10px");
    expect(minor?.style.height).toBe("5px");
    const axisX = screen.getByTestId("structure-board-axis-x");
    expect(axisX.className).toContain("bg-ink-400/25");
    expect(screen.getByTestId("structure-board-origin")).toHaveTextContent("O");
  });

  it("draws a thicker frame and fainter grid lines than the plain axis rules", () => {
    render(<BoardCanvas board={{ ...board, kind: "structure" }} coordinateGrid readonly />);
    const frame = screen.getByTestId("structure-board-frame");
    expect(frame.className).toContain("border-2");
    expect(frame.className).not.toContain("border-ink-300/25");
    const lines = screen.getByTestId("structure-board-grid-lines");
    // 网格线要比上一版（0.03 / 0.05）更淡，但依然可见。
    expect(lines.style.backgroundImage).toContain("rgba(72, 101, 129, 0.02)");
    expect(lines.style.backgroundImage).toContain("rgba(72, 101, 129, 0.04)");
    expect(lines.style.backgroundImage).not.toContain("rgba(72, 101, 129, 0.03)");
    expect(lines.style.backgroundImage).not.toContain("rgba(72, 101, 129, 0.05)");
    expect(lines.style.backgroundImage).not.toContain("rgba(72, 101, 129, 0.12)");
    // 网格平铺原点必须对齐坐标原点，才能在视口内看到与刻度重合的主网格线。
    expect(lines.style.backgroundPosition).toBe(gridTileOrigin({ width: 0, height: 0 }));
    expect(lines.style.backgroundPosition).toMatch(/^[\d.]+px [\d.]+px$/);
  });

  it("keeps axis rules and fainter tick numbers", () => {
    const { container } = render(<BoardCanvas board={{ ...board, kind: "structure" }} coordinateGrid readonly />);
    expect(screen.getByTestId("structure-board-axis-x").className).toContain("bg-ink-400/25");
    expect(screen.getByTestId("structure-board-axis-y").className).toContain("bg-ink-400/25");
    // 刻度数字要比上一版（0.3）更淡：透明度远低于坐标轴，也不弱化到完全不可辨。
    const label = container.querySelector<HTMLElement>('[data-grid-tick-label="x"][data-tick-value="1"]')!;
    const alpha = Number(/rgba\([^)]*,\s*([\d.]+)\)/.exec(label.style.color)?.[1]);
    expect(alpha).toBeGreaterThan(0.1);
    expect(alpha).toBeLessThan(0.3);
    expect(screen.getByTestId("structure-board-origin").style.color).toBe(label.style.color);
    // 刻度线本身仍清晰于网格线，但淡于坐标轴。
    const major = container.querySelector<HTMLElement>('[data-grid-tick="x"][data-tick-value="1"]')!;
    const majorAlpha = Number(/rgba\([^)]*,\s*([\d.]+)\)/.exec(major.style.background)?.[1]);
    expect(majorAlpha).toBeGreaterThan(alpha);
    expect(majorAlpha).toBeLessThan(0.5);
    const minor = container.querySelector<HTMLElement>('[data-grid-tick="x"]:not([data-tick-major])')!;
    const minorAlpha = Number(/rgba\([^)]*,\s*([\d.]+)\)/.exec(minor.style.background)?.[1]);
    expect(minorAlpha).toBeLessThan(majorAlpha);
    expect(minorAlpha).toBeGreaterThan(0.1);
  });

  it("derives axis ticks from the grid spacing with majors on every fifth line", () => {
    expect(GRID_MAJOR_EVERY).toBe(5);
    const ticks = gridTicks(1000);
    expect(ticks.some((tick) => tick.offset === 0)).toBe(false);
    expect(ticks.every((tick) => tick.offset % GRID_MINOR_STEP === 0)).toBe(true);
    const majors = ticks.filter((tick) => tick.major);
    expect(majors.length).toBeGreaterThan(0);
    expect(majors.every((tick) => tick.offset % GRID_MAJOR_STEP === 0)).toBe(true);
    expect(majors.every((tick) => tick.value === tick.offset / GRID_MAJOR_STEP)).toBe(true);
    expect(ticks.filter((tick) => !tick.major).every((tick) => tick.value === undefined)).toBe(true);
    // 平移后只返回当前视口内的刻度：内容层右移时左侧刻度减少、右侧也移出视口。
    const panned = gridTicks(1000, 0.5);
    const pannedOffsets = panned.map((tick) => tick.offset);
    const offsets = ticks.map((tick) => tick.offset);
    expect(Math.min(...pannedOffsets)).toBeLessThan(Math.min(...offsets));
    expect(Math.max(...pannedOffsets)).toBeLessThan(Math.max(...offsets));
    expect(Math.min(...pannedOffsets)).toBeGreaterThanOrEqual(-1000 - GRID_MAJOR_STEP);
    expect(Math.max(...pannedOffsets)).toBeLessThanOrEqual(GRID_MAJOR_STEP);
    // 未测量到视口尺寸时回退到默认范围，仍能渲染刻度。
    expect(gridTicks(0).length).toBeGreaterThan(0);
    // 位置字符串必须是合法 calc()，负偏移不能用 `+ -`。
    expect(gridPosition(-240)).toBe("calc(50% - 240px)");
    expect(gridPosition(120)).toBe("calc(50% + 120px)");
    // 未测量到视口时退回默认边长，网格原点相对内容层为 3.5 个视口边长。
    expect(gridTileOrigin({ width: 0, height: 0 })).toBe("4200px 4200px");
    expect(gridTileOrigin({ width: 800, height: 600 })).toBe("2800px 2100px");
  });

  it("scales the tick range with the measured viewport", () => {
    const { container } = render(<BoardCanvas board={{ ...board, kind: "structure" }} coordinateGrid readonly />);
    const group = screen.getByRole("group", { name: board.title });
    const rect = { x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600, toJSON: () => ({}) };
    vi.spyOn(group, "getBoundingClientRect").mockReturnValue(rect);
    fireEvent(window, new Event("resize"));
    const ticksX = within(screen.getByTestId("structure-board-ticks-x"));
    expect(ticksX.getByText("4")).toBeInTheDocument();
    expect(ticksX.getByText("-4")).toBeInTheDocument();
    expect(container.querySelectorAll('[data-grid-tick="x"]').length).toBeGreaterThan(10);
    // 测量到视口尺寸后，网格原点按实际边长计算，与内容层（700% 大小）中心一致。
    expect(screen.getByTestId("structure-board-grid-lines").style.backgroundPosition)
      .toBe(gridTileOrigin({ width: 1000, height: 600 }));
  });
});
