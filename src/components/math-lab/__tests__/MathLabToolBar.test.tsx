import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MathLabToolBar } from "@/components/math-lab/MathLabToolBar";
import {
  DEFAULT_MATH_LAB_QUICK_TOOLS,
  MATH_LAB_TOOLBAR_STORAGE_KEY,
  loadMathLabQuickTools,
  normalizeMathLabQuickTools,
} from "@/components/math-lab/mathLabToolbarPreferences";

describe("MathLabToolBar", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("expands and collapses every 2D category without losing the original tools", () => {
    const onSelectTool = vi.fn();
    render(<MathLabToolBar dimension="2d" activeTool="move" onSelectTool={onSelectTool} />);

    expect(screen.queryByTestId("math-lab-2d-secondary-toolbar")).not.toBeInTheDocument();
    const categories: [string, string[]][] = [
      ["线与特殊线", ["线段", "直线", "射线", "垂线", "平行线", "角平分线", "垂直平分线"]],
      ["点工具", ["点", "交点", "中点", "圆心", "垂足", "定长取点"]],
      ["圆与圆弧", ["圆", "三点圆", "圆弧", "圆规", "半圆", "扇形"]],
      ["度量与关系", ["度量长度", "度量角度", "度量面积", "度量斜率"]],
    ];
    for (const [category, labels] of categories) {
      fireEvent.click(screen.getByRole("button", { name: category }));
      const secondary = screen.getByTestId("math-lab-2d-secondary-toolbar");
      for (const label of labels) expect(within(secondary).getByRole("button", { name: label })).toBeInTheDocument();
      fireEvent.click(within(secondary).getByRole("button", { name: labels[0] }));
      expect(onSelectTool).toHaveBeenLastCalledWith(expect.any(String));
      fireEvent.click(within(secondary).getByRole("button", { name: "收起" }));
      expect(screen.queryByTestId("math-lab-2d-secondary-toolbar")).not.toBeInTheDocument();
    }
    expect(onSelectTool).toHaveBeenCalledTimes(4);
  });

  it("configures quick tools, persists them across remounts and restores defaults", () => {
    const first = render(<MathLabToolBar dimension="2d" activeTool="move" onSelectTool={vi.fn()} />);
    const quickTools = () => within(screen.getByTestId("math-lab-2d-quick-tools"));
    expect(quickTools().getByRole("button", { name: "点" })).toBeInTheDocument();
    expect(quickTools().queryByRole("button", { name: "直线" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "设置快捷工具" }));
    const settings = screen.getByTestId("math-lab-2d-quick-tool-settings");
    const line = within(settings).getByRole("checkbox", { name: "直线" });
    fireEvent.click(line);
    expect(line).toBeChecked();
    expect(quickTools().getByRole("button", { name: "直线" })).toBeInTheDocument();

    fireEvent.click(within(settings).getByRole("checkbox", { name: "点" }));
    expect(quickTools().queryByRole("button", { name: "点" })).not.toBeInTheDocument();
    expect(loadMathLabQuickTools()["2d"]).toEqual(["move", "segment", "polygon", "circle", "line"]);
    expect(JSON.parse(localStorage.getItem(MATH_LAB_TOOLBAR_STORAGE_KEY) || "null")).toEqual(loadMathLabQuickTools());

    first.unmount();
    render(<MathLabToolBar dimension="2d" activeTool="line" onSelectTool={vi.fn()} />);
    expect(quickTools().getByRole("button", { name: "直线" })).toHaveAttribute("aria-pressed", "true");
    expect(quickTools().queryByRole("button", { name: "点" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "设置快捷工具" }));
    fireEvent.click(screen.getByRole("button", { name: "恢复默认快捷工具" }));
    expect(loadMathLabQuickTools()["2d"]).toEqual(DEFAULT_MATH_LAB_QUICK_TOOLS["2d"]);
    expect(quickTools().getByRole("button", { name: "点" })).toBeInTheDocument();
  });

  it("allows an empty quick set and toggles a tool directly from the secondary toolbar", () => {
    render(<MathLabToolBar dimension="2d" activeTool="move" onSelectTool={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "设置快捷工具" }));
    const settings = screen.getByTestId("math-lab-2d-quick-tool-settings");
    for (const label of ["移动/选择", "点", "线段", "多边形", "圆"]) {
      fireEvent.click(within(settings).getByRole("checkbox", { name: label }));
    }
    expect(screen.getByText("未设置快捷工具")).toBeInTheDocument();
    expect(loadMathLabQuickTools()["2d"]).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "度量与关系" }));
    fireEvent.click(screen.getByRole("button", { name: "添加度量角度到快捷工具" }));
    expect(loadMathLabQuickTools()["2d"]).toEqual(["angle"]);
    expect(screen.getByRole("button", { name: "从快捷工具移除度量角度" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "从快捷工具移除度量角度" }));
    expect(loadMathLabQuickTools()["2d"]).toEqual([]);
  });

  it("keeps 3D presets in a separate secondary toolbar and configures 3D tools", () => {
    const onSelectTool = vi.fn();
    const onSelectPreset = vi.fn();
    render(
      <MathLabToolBar
        dimension="3d"
        activeTool="move"
        onSelectTool={onSelectTool}
        onSelectPreset={onSelectPreset}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "常用模型" }));
    const models = screen.getByRole("toolbar", { name: "常用模型二级工具栏" });
    for (const label of ["长方体", "三棱柱", "四棱锥"]) {
      fireEvent.click(within(models).getByRole("button", { name: `添加${label}` }));
    }
    expect(onSelectPreset.mock.calls.map((call) => call[0])).toEqual(["cuboid", "prism", "pyramid"]);

    fireEvent.click(screen.getByRole("button", { name: "度量与变换" }));
    expect(screen.queryByRole("toolbar", { name: "常用模型二级工具栏" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "度量体积" }));
    expect(onSelectTool).toHaveBeenCalledWith("volume");
    fireEvent.click(screen.getByRole("button", { name: "添加度量体积到快捷工具" }));
    expect(loadMathLabQuickTools()["3d"]).toEqual([...DEFAULT_MATH_LAB_QUICK_TOOLS["3d"], "volume"]);
  });

  it("exposes the reference view, function and dynamic groups and 3D model catalog", () => {
    const onViewAction = vi.fn();
    const onAddExpression = vi.fn();
    const onDynamicAction = vi.fn();
    render(<MathLabToolBar dimension="2d" activeTool="regular-polygon" onSelectTool={vi.fn()} toolParameter={5} onToolParameterChange={vi.fn()} onViewAction={onViewAction} onAddExpression={onAddExpression} onDynamicAction={onDynamicAction} />);
    expect(screen.getByRole("spinbutton", { name: "构造边数" })).toHaveValue(5);
    fireEvent.click(screen.getByRole("button", { name: "选择与视图" }));
    fireEvent.click(screen.getByRole("button", { name: "显示/隐藏坐标轴" }));
    expect(onViewAction).toHaveBeenCalledWith("toggle-axes");
    fireEvent.click(screen.getByRole("button", { name: "函数与方程" }));
    fireEvent.click(screen.getByRole("button", { name: "绘制函数" }));
    expect(onAddExpression).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "动态与标注" }));
    fireEvent.click(screen.getByRole("button", { name: "文本标注" }));
    expect(onDynamicAction).toHaveBeenCalledWith("label");

    render(<MathLabToolBar dimension="3d" activeTool="move" onSelectTool={vi.fn()} onSelectPreset={vi.fn()} onViewAction={onViewAction} />);
    const tools3d = within(screen.getByTestId("math-lab-3d-toolbars"));
    fireEvent.click(tools3d.getByRole("button", { name: "选择与视图" }));
    for (const label of ["正视图", "俯视图", "侧视图", "正对对象"]) expect(tools3d.getByRole("button", { name: label })).toBeInTheDocument();
    fireEvent.click(tools3d.getByRole("button", { name: "常用模型" }));
    for (const label of ["正方体", "长方体", "平行六面体", "三棱柱", "棱柱", "四棱锥", "三棱锥", "圆柱", "圆锥"]) expect(tools3d.getByRole("button", { name: `添加${label}` })).toBeInTheDocument();
  });

  it("persists newly added construction tools in the independent quick preferences", () => {
    render(<MathLabToolBar dimension="2d" activeTool="move" onSelectTool={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "圆与圆弧" }));
    fireEvent.click(screen.getByRole("button", { name: "添加三点圆到快捷工具" }));
    expect(loadMathLabQuickTools()["2d"]).toContain("circle-three-point");
    expect(within(screen.getByTestId("math-lab-2d-quick-tools")).getByRole("button", { name: "三点圆" })).toBeInTheDocument();
  });
})

describe("math lab quick tool preferences", () => {
  beforeEach(() => localStorage.clear());

  it("sanitizes unknown, duplicate and malformed stored tool IDs independently by dimension", () => {
    expect(normalizeMathLabQuickTools(null)).toEqual(DEFAULT_MATH_LAB_QUICK_TOOLS);
    expect(normalizeMathLabQuickTools({
      "2d": ["point", "point", "unknown", 42, "line"],
      "3d": ["volume", "volume", "segment", null],
    })).toEqual({ "2d": ["point", "line"], "3d": ["volume"] });
    expect(normalizeMathLabQuickTools([])).toEqual(DEFAULT_MATH_LAB_QUICK_TOOLS);
  });

  it("falls back when stored JSON is broken and survives unavailable storage", () => {
    localStorage.setItem(MATH_LAB_TOOLBAR_STORAGE_KEY, "not-json");
    expect(loadMathLabQuickTools()).toEqual(DEFAULT_MATH_LAB_QUICK_TOOLS);

    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    expect(loadMathLabQuickTools()).toEqual(DEFAULT_MATH_LAB_QUICK_TOOLS);
    getItem.mockRestore();

    render(<MathLabToolBar dimension="2d" activeTool="move" onSelectTool={vi.fn()} />);
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => {
      fireEvent.click(screen.getByRole("button", { name: "设置快捷工具" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "直线" }));
    }).not.toThrow();
    expect(screen.getByRole("checkbox", { name: "直线" })).toBeChecked();
    setItem.mockRestore();
  });

  it("synchronizes preferences between mounted dimension toolbars", () => {
    render(
      <>
        <MathLabToolBar dimension="2d" activeTool="move" onSelectTool={vi.fn()} />
        <MathLabToolBar dimension="3d" activeTool="move" onSelectTool={vi.fn()} />
      </>,
    );
    const settingsButtons = screen.getAllByRole("button", { name: "设置快捷工具" });
    fireEvent.click(settingsButtons[0]);
    fireEvent.click(screen.getByRole("checkbox", { name: "直线" }));
    expect(loadMathLabQuickTools()["2d"]).toContain("line");

    fireEvent.click(settingsButtons[1]);
    fireEvent.click(screen.getByRole("checkbox", { name: "度量体积" }));
    expect(within(screen.getByTestId("math-lab-3d-quick-tools")).getByRole("button", { name: "度量体积" })).toBeInTheDocument();
    expect(within(screen.getByTestId("math-lab-2d-quick-tools")).getByRole("button", { name: "直线" })).toBeInTheDocument();
  });
});
