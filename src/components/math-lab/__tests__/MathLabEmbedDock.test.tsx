import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MathLabEmbedDock } from "@/components/math-lab/MathLabEmbedDock";
import { useMathLabEmbedStore } from "@/stores/mathLabEmbed";

class TestPointerEvent extends MouseEvent {
  pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}
beforeAll(() => { vi.stubGlobal("PointerEvent", TestPointerEvent); });
afterAll(() => { vi.unstubAllGlobals(); });

function resetStore() {
  useMathLabEmbedStore.setState({
    sessions: [],
    activeSessionId: null,
    session: null,
    dockExpanded: false,
    modelsExpanded: false,
  });
}

describe("MathLabEmbedDock 2D/3D classroom tools", () => {
  beforeEach(() => {
    localStorage.clear();
    resetStore();
  });

  it("renames both launchers and renders a compact 2D two-row dialog", () => {
    render(<MathLabEmbedDock />);

    fireEvent.click(screen.getByRole("button", { name: "2D" }));
    const dialog = screen.getByRole("dialog", { name: "2D工具" });
    expect(within(dialog).getByTestId("math-lab-classroom-vertical-title")).toHaveTextContent("2D工具");
    expect(within(dialog).getByRole("toolbar", { name: "快捷工具" })).toBeInTheDocument();
    const groups = within(dialog).getByRole("group", { name: "工具组" });
    for (const label of ["图形", "关系", "度量", "辅助"]) {
      expect(within(groups).getByRole("button", { name: label })).toBeInTheDocument();
    }
    expect(within(groups).queryByRole("button", { name: "组件" })).not.toBeInTheDocument();
  });

  it("moves checked tools into quick tools and removes unchecked tools", () => {
    render(<MathLabEmbedDock />);
    fireEvent.click(screen.getByRole("button", { name: "2D" }));
    const quick = screen.getByRole("toolbar", { name: "快捷工具" });
    expect(within(quick).queryByRole("button", { name: "直线" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "图形" }));
    const line = screen.getByRole("checkbox", { name: "直线" });
    fireEvent.click(line);
    expect(line).toBeChecked();
    expect(within(quick).getByRole("button", { name: "直线" })).toBeInTheDocument();

    fireEvent.click(line);
    expect(line).not.toBeChecked();
    expect(within(quick).queryByRole("button", { name: "直线" })).not.toBeInTheDocument();
  });

  it("offers xy axes and a new 2D experiment in auxiliary tools", () => {
    const onAddExperiment = vi.fn();
    render(<MathLabEmbedDock onAddExperiment={onAddExperiment} />);
    fireEvent.click(screen.getByRole("button", { name: "2D" }));
    fireEvent.click(screen.getByRole("button", { name: "辅助" }));

    expect(screen.getByRole("checkbox", { name: "x轴" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "y轴" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "z轴" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "吸附" })).toBeInTheDocument();
    const quick = screen.getByRole("region", { name: "快捷工具区域" });
    fireEvent.click(within(quick).getByRole("button", { name: "添加新实验" }));
    expect(onAddExperiment).toHaveBeenCalledWith("2d");
    expect(screen.getByRole("dialog", { name: "2D工具" })).toBeInTheDocument();
  });

  it("2D 按钮没有图标，整组按钮可上下拖动", async () => {
    render(<MathLabEmbedDock />);
    const dock = screen.getByTestId("math-lab-embed-dock");
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 1000 });
    const buttons = Array.from(dock.querySelectorAll("button"));
    expect(buttons.filter((button) => ["2D", "3D"].includes(button.getAttribute("aria-label") || "")).every((button) => !button.querySelector("svg"))).toBe(true);
    const handle = screen.getByRole("button", { name: "上下移动 2D 和 3D 工具" });
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 500, button: 0, detail: 1 });
    fireEvent.pointerMove(window, { pointerId: 1, clientY: 200 });
    fireEvent.pointerUp(window, { pointerId: 1, clientY: 200 });
    await waitFor(() => expect(dock.style.top).not.toBe("50%"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2D" }));
    expect(screen.getByRole("dialog", { name: "2D工具" })).toBeInTheDocument();
  });

  it("圆锥曲线位于度量之前，折叠后仍保留右上角关闭按钮", () => {
    render(<MathLabEmbedDock />);
    fireEvent.click(screen.getByRole("button", { name: "2D" }));
    const groups = screen.getByRole("group", { name: "工具组" });
    const buttons = Array.from(groups.querySelectorAll("button"), (button) => button.textContent);
    expect(buttons.indexOf("圆锥曲线")).toBeLessThan(buttons.indexOf("度量"));
    fireEvent.click(screen.getByRole("button", { name: "圆锥曲线" }));
    for (const label of ["椭圆", "双曲线", "抛物线"]) expect(screen.getByRole("checkbox", { name: label })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "折叠" }));
    const close = screen.getByRole("button", { name: "关闭弹窗" });
    expect(close).toBeInTheDocument();
    fireEvent.click(close);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("provides all 3D groups, xyz axes, components and a new 3D experiment", async () => {
    const onAddExperiment = vi.fn();
    render(<MathLabEmbedDock showModels onAddExperiment={onAddExperiment} />);
    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    expect(screen.getByTestId("math-lab-classroom-vertical-title")).toHaveTextContent("3D工具");
    for (const label of ["图形", "关系", "度量", "辅助", "组件"]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("button", { name: "辅助" }));
    for (const axis of ["x", "y", "z"]) {
      expect(screen.getByRole("checkbox", { name: `${axis}轴` })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("button", { name: "添加新实验" }));
    expect(onAddExperiment).toHaveBeenCalledWith("3d");

    expect(screen.getByRole("dialog", { name: "3D工具" })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "组件" }));
    expect(screen.getByTestId("math-lab-embed-dock-models")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "正方体" })).toBeInTheDocument();
  });

  it("在 3D 快捷工具栏把添加新实验放在折叠后面", () => {
    const onAddExperiment = vi.fn();
    render(<MathLabEmbedDock showModels onAddExperiment={onAddExperiment} />);
    fireEvent.click(screen.getByRole("button", { name: "3D" }));

    const quickSection = screen.getByRole("region", { name: "快捷工具区域" });
    const buttons = Array.from(quickSection.querySelectorAll("button"), (button) => button.getAttribute("aria-label") || button.textContent);
    expect(buttons.indexOf("添加新实验")).toBeGreaterThan(buttons.indexOf("折叠"));
    expect(buttons.indexOf("添加新实验")).toBeLessThan(buttons.indexOf("恢复默认快捷工具"));
    fireEvent.click(screen.getByRole("button", { name: "添加新实验" }));
    expect(onAddExperiment).toHaveBeenCalledWith("3d");
  });

  it("折叠后仅保留快捷工具栏目，不显示弹窗标题、注释和竖向标题", () => {
    render(<MathLabEmbedDock showModels />);
    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    expect(screen.getByRole("heading", { name: "3D工具" })).toBeInTheDocument();
    expect(screen.getByText("可添加新实验；已有实验请先点击对应素材区。")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "折叠" }));

    const dialog = screen.getByRole("dialog", { name: "快捷工具" });
    expect(within(dialog).getByRole("toolbar", { name: "快捷工具" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("heading", { name: "3D工具" })).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/当前实验：|可添加新实验/)).not.toBeInTheDocument();
    expect(within(dialog).queryByTestId("math-lab-classroom-vertical-title")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("group", { name: "工具组" })).not.toBeInTheDocument();
    expect(within(dialog).queryByTestId("math-lab-embed-dock-status")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "添加新实验" })).toBeInTheDocument();
  });
});
