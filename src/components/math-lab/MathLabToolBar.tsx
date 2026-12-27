import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ChevronDown, RotateCcw, Settings2, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Tool2D } from "@/lib/geometry2d-tools";
import type { Tool3D } from "@/lib/geometry3d-tools";
import type { MathLabTool, MathLabToolGroup } from "./MathLabToolCatalog";
import {
  MATH_LAB_2D_TOOL_GROUPS,
  MATH_LAB_3D_TOOL_GROUPS,
  MATH_LAB_SHAPE_PRESETS,
  mathLabToolDefinition,
  type MathLabDimension,
  type MathLabShapePreset,
  MATH_LAB_2D_VIEW_TOOLS,
  MATH_LAB_3D_VIEW_TOOLS,
  MATH_LAB_DYNAMIC_TOOLS,
  type MathLabViewAction,
  type MathLabViewSettings,
} from "./MathLabToolCatalog";
import {
  DEFAULT_MATH_LAB_QUICK_TOOLS,
  loadMathLabQuickTools,
  saveMathLabQuickTools,
  subscribeMathLabQuickTools,
  type MathLabQuickToolPreferences,
} from "./mathLabToolbarPreferences";

interface MathLabToolBarPropsBase {
  dimension: MathLabDimension;
  activeTool: string;
  /** 页面传入的 2D / 3D 标签，与工具按钮保持在同一行。 */
  leading?: ReactNode;
  /** 完成多边形、完成面等上下文操作。 */
  trailing?: ReactNode;
  /** 当前构造工具的数值参数（正多边形边数、定长、角度或位似比例）。 */
  toolParameter?: number;
  onToolParameterChange?: (value: number) => void;
  viewSettings?: MathLabViewSettings;
  onViewAction?: (action: MathLabViewAction) => void;
  expression?: string;
  onExpressionChange?: (value: string) => void;
  onAddExpression?: () => void;
  expressionLabel?: string;
  expressionPlaceholder?: string;
  onDynamicAction?: (action: string) => void;
  onExtrude?: (pyramid: boolean) => void;
}

export type MathLabToolBarProps = MathLabToolBarPropsBase & (
  | { dimension: "2d"; onSelectTool: (tool: Tool2D) => void; onSelectPreset?: never }
  | { dimension: "3d"; onSelectTool: (tool: Tool3D) => void; onSelectPreset?: (preset: MathLabShapePreset) => void }
);

const TOOL_BUTTON_CLASS = "inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors";
const CATEGORY_BUTTON_CLASS = "inline-flex h-8 shrink-0 items-center gap-1 rounded-md border px-1.5 text-xs font-medium transition-colors";

/** 一级栏承载维度、快捷工具和分类入口；二级栏按需展示该分类的全部原有工具。 */
export function MathLabToolBar({
  dimension,
  activeTool,
  onSelectTool,
  onSelectPreset,
  leading,
  trailing,
  toolParameter = 6,
  onToolParameterChange,
  viewSettings = { showGrid: true, showAxes: true },
  onViewAction = () => undefined,
  expression = "",
  onExpressionChange = () => undefined,
  onAddExpression = () => undefined,
  expressionLabel = "函数表达式",
  expressionPlaceholder = "例如 y = x^2",
  onDynamicAction = () => undefined,
  onExtrude = () => undefined,
}: MathLabToolBarProps) {
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickTools, setQuickTools] = useState<MathLabQuickToolPreferences>(() => loadMathLabQuickTools());
  const groups: MathLabToolGroup<MathLabTool>[] = dimension === "2d" ? MATH_LAB_2D_TOOL_GROUPS : MATH_LAB_3D_TOOL_GROUPS;
  // 基本工具已在默认快捷集合中，不再重复占用一级栏入口；设置面板仍可选择它们。
  const categoryGroups = groups.filter((group) => group.id !== "basic" && group.id !== "view" && group.id !== "function");
  const selectedQuickTools: MathLabTool[] = quickTools[dimension];
  const availableQuickTools = [...new Map(groups.flatMap((group) => group.tools).map((item) => [item.id, item])).values()];
  const selectedGroup = groups.find((group) => group.id === activeGroup) || null;
  const parameterConfig = activeTool === "regular-polygon"
    ? { label: "边数", min: 3, max: 24, step: 1 }
    : activeTool === "fixed-distance"
      ? { label: "长度", min: 0.1, max: 100, step: 0.1 }
      : activeTool === "rotate" || activeTool === "rotate-axis"
        ? { label: "角度（°）", min: -360, max: 360, step: 15 }
        : activeTool === "sphere"
          ? { label: "半径", min: 0.1, max: 50, step: 0.5 }
          : activeTool === "dilate"
          ? { label: "比例", min: 0.1, max: 10, step: 0.1 }
          : null;

  useEffect(() => subscribeMathLabQuickTools(() => setQuickTools(loadMathLabQuickTools())), []);

  const updateQuickTools = useCallback((next: MathLabQuickToolPreferences) => {
    setQuickTools(next);
    saveMathLabQuickTools(next);
  }, []);

  const selectTool = useCallback((id: MathLabTool) => {
    const select = onSelectTool as (tool: MathLabTool) => void;
    select(id);
  }, [onSelectTool]);

  const toggleQuickTool = useCallback((tool: string) => {
    const current: string[] = quickTools[dimension];
    const next = current.includes(tool) ? current.filter((item) => item !== tool) : [...current, tool];
    updateQuickTools({ ...quickTools, [dimension]: next });
  }, [dimension, quickTools, updateQuickTools]);

  return (
    <div data-testid={`math-lab-${dimension}-toolbars`}>
      <div
        role="toolbar"
        aria-label={`${dimension.toUpperCase()} 数学实验一级工具栏`}
        data-testid={`math-lab-${dimension}-primary-toolbar`}
        className="flex flex-wrap items-center gap-1.5"
      >
        {leading}
        <div className="flex items-center gap-1 rounded-lg border border-gold-200 bg-gold-50/70 p-1" role="group" aria-label="快捷工具" data-testid={`math-lab-${dimension}-quick-tools`}>
          <Star className="mx-0.5 h-3.5 w-3.5 shrink-0 text-gold-700" aria-hidden="true" />
          {selectedQuickTools.length === 0 ? (
            <span className="px-1 text-[11px] text-ink-500">未设置快捷工具</span>
          ) : selectedQuickTools.map((id) => {
            const item = mathLabToolDefinition(dimension, id);
            const Icon = item.icon;
            return (
              <button
                key={id}
                type="button"
                title={item.hint}
                aria-label={item.label}
                aria-pressed={activeTool === id}
                onClick={() => selectTool(id)}
                className={cn(
                  TOOL_BUTTON_CLASS,
                  activeTool === id ? "bg-ink-900 text-gold-300 shadow-sm" : "text-ink-600 hover:bg-paper hover:text-ink-900",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="工具分类">
          {categoryGroups.map((group) => {
            const expanded = activeGroup === group.id;
            return (
              <button
                key={group.id}
                type="button"
                aria-label={group.label}
                aria-expanded={expanded}
                aria-controls={expanded ? `math-lab-${dimension}-secondary-toolbar` : undefined}
                onClick={() => setActiveGroup(expanded ? null : group.id)}
                className={cn(
                  CATEGORY_BUTTON_CLASS,
                  expanded
                    ? "border-gold-300 bg-gold-50 text-ink-900"
                    : "border-ink-100 bg-mist/60 text-ink-600 hover:bg-mist hover:text-ink-900",
                )}
              >
                {group.label}
                <ChevronDown className="h-3 w-3" />
              </button>
            );
          })}
          <button type="button" aria-label="选择与视图" aria-expanded={activeGroup === "view"} onClick={() => setActiveGroup(activeGroup === "view" ? null : "view")} className={cn(CATEGORY_BUTTON_CLASS, activeGroup === "view" ? "border-gold-300 bg-gold-50" : "border-ink-100 bg-mist/60 text-ink-600 hover:bg-mist")}>选择与视图<ChevronDown className="h-3 w-3" /></button>
          <button type="button" aria-label="函数与方程" aria-expanded={activeGroup === "function"} onClick={() => setActiveGroup(activeGroup === "function" ? null : "function")} className={cn(CATEGORY_BUTTON_CLASS, activeGroup === "function" ? "border-gold-300 bg-gold-50" : "border-ink-100 bg-mist/60 text-ink-600 hover:bg-mist")}>函数与方程<ChevronDown className="h-3 w-3" /></button>
          <button type="button" aria-label="动态与标注" aria-expanded={activeGroup === "dynamic"} onClick={() => setActiveGroup(activeGroup === "dynamic" ? null : "dynamic")} className={cn(CATEGORY_BUTTON_CLASS, activeGroup === "dynamic" ? "border-gold-300 bg-gold-50" : "border-ink-100 bg-mist/60 text-ink-600 hover:bg-mist")}>动态与标注<ChevronDown className="h-3 w-3" /></button>
          {dimension === "3d" && onSelectPreset && (
            <button
              type="button"
              aria-label="常用模型"
              aria-expanded={activeGroup === "models"}
              onClick={() => setActiveGroup(activeGroup === "models" ? null : "models")}
              className={cn(
                CATEGORY_BUTTON_CLASS,
                activeGroup === "models"
                  ? "border-gold-300 bg-gold-50 text-ink-900"
                  : "border-ink-100 bg-mist/60 text-ink-600 hover:bg-mist hover:text-ink-900",
              )}
            >
              常用模型
              <ChevronDown className="h-3 w-3" />
            </button>
          )}
        </div>

        <button
          type="button"
          aria-label="设置快捷工具"
          title="设置快捷工具：选择一级栏中显示的常用工具"
          aria-expanded={settingsOpen}
          aria-controls={`math-lab-${dimension}-quick-tool-settings`}
          onClick={() => setSettingsOpen((current) => !current)}
          className={cn(CATEGORY_BUTTON_CLASS, "border-ink-100 text-ink-600 hover:bg-mist hover:text-ink-900")}
        >
          <Settings2 className="h-3.5 w-3.5" />
        </button>
        {parameterConfig && onToolParameterChange && <label className="inline-flex h-8 items-center gap-1 rounded-md border border-gold-200 bg-gold-50/60 px-2 text-xs text-ink-600">
          {parameterConfig.label}
          <input aria-label={`构造${parameterConfig.label}`} type="number" min={parameterConfig.min} max={parameterConfig.max} step={parameterConfig.step}
            value={toolParameter} onChange={(event) => onToolParameterChange(Number(event.target.value))} className="w-16 rounded border border-ink-100 bg-paper px-1 py-0.5 text-right" />
        </label>}
        {trailing && <div className="ml-auto flex items-center gap-1">{trailing}</div>}
      </div>

      {activeGroup === "view" && <div role="toolbar" aria-label="选择与视图二级工具栏" data-testid={`math-lab-${dimension}-secondary-toolbar`} className="mt-2 flex flex-wrap items-center gap-1 rounded-lg border border-ink-100 bg-mist/45 p-1.5">
        {(dimension === "2d" ? MATH_LAB_2D_VIEW_TOOLS : MATH_LAB_3D_VIEW_TOOLS).map((item) => <button key={item.id} type="button" aria-label={item.label} title={item.hint}
          aria-pressed={item.id === "toggle-grid" ? viewSettings.showGrid : item.id === "toggle-axes" ? viewSettings.showAxes : undefined}
          onClick={() => onViewAction(item.id)} className={cn(TOOL_BUTTON_CLASS, "bg-paper/80 text-ink-600 hover:bg-gold-50")}><item.icon className="h-3.5 w-3.5" />{item.label}</button>)}
      </div>}
      {activeGroup === "function" && <div role="toolbar" aria-label="函数与方程二级工具栏" data-testid={`math-lab-${dimension}-secondary-toolbar`} className="mt-2 flex flex-wrap items-end gap-2 rounded-lg border border-ink-100 bg-mist/45 p-2">
        <label className="min-w-52 flex-1 text-xs text-ink-600">{expressionLabel}<input aria-label={expressionLabel} value={expression} onChange={(event) => onExpressionChange(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") onAddExpression(); }} placeholder={expressionPlaceholder} className="input-base mt-1 w-full py-1.5" /></label>
        <button type="button" aria-label={dimension === "2d" ? "绘制函数" : "创建参数曲面"} onClick={onAddExpression} className={cn(TOOL_BUTTON_CLASS, "bg-ink-900 text-gold-300")}>{dimension === "2d" ? "绘制函数" : "创建曲面"}</button>
        <span className="text-[11px] text-ink-500">{dimension === "2d" ? "支持显式函数 y=f(x)，绘制后可在代数区编辑样式。" : "支持含 x、y 的表达式，例如 4-x^2-y^2。"}</span>
      </div>}
      {activeGroup === "dynamic" && <div role="toolbar" aria-label="动态与标注二级工具栏" data-testid={`math-lab-${dimension}-secondary-toolbar`} className="mt-2 flex flex-wrap items-center gap-1 rounded-lg border border-ink-100 bg-mist/45 p-1.5">
        {MATH_LAB_DYNAMIC_TOOLS.map((item) => <button key={item.id} type="button" aria-label={item.label} title={item.hint} onClick={() => onDynamicAction(item.id)} className={cn(TOOL_BUTTON_CLASS, "bg-paper/80 text-ink-600 hover:bg-gold-50")}><item.icon className="h-3.5 w-3.5" />{item.label}</button>)}
      </div>}
      {selectedGroup && (
        <div
          id={`math-lab-${dimension}-secondary-toolbar`}
          role="toolbar"
          aria-label={`${selectedGroup.label}二级工具栏`}
          data-testid={`math-lab-${dimension}-secondary-toolbar`}
          className="mt-2 flex flex-wrap items-center gap-1 rounded-lg border border-ink-100 bg-mist/45 p-1.5"
        >
          <span className="px-1.5 text-xs font-semibold text-ink-500">{selectedGroup.label}</span>
          {selectedGroup.id === "solids" && onSelectPreset && <div role="group" aria-label="立体模型" className="flex flex-wrap gap-1 border-r border-ink-100 pr-1">{MATH_LAB_SHAPE_PRESETS.map((preset) => <button key={preset.id} type="button" aria-label={`添加${preset.label}`} title={preset.hint} onClick={() => onSelectPreset(preset.id)} className={cn(TOOL_BUTTON_CLASS, "bg-gold-50/70 text-ink-700 hover:bg-gold-100")}><preset.icon className="h-3.5 w-3.5" />{preset.label}</button>)}</div>}
          {selectedGroup.id === "solids" && <><button type="button" aria-label="拉伸成棱柱" onClick={() => onExtrude(false)} className={cn(TOOL_BUTTON_CLASS, "bg-paper text-ink-700")}>拉伸成棱柱</button><button type="button" aria-label="拉伸成棱锥" onClick={() => onExtrude(true)} className={cn(TOOL_BUTTON_CLASS, "bg-paper text-ink-700")}>拉伸成棱锥</button></>}
          {selectedGroup.tools.filter((item) => item.id !== "regular-polyhedron").map((item) => {
            const Icon = item.icon;
            const quick = selectedQuickTools.some((id) => id === item.id);
            return (
              <div key={item.id} className="flex items-center rounded-md bg-paper/80">
                <button
                  type="button"
                  title={item.hint}
                  aria-label={item.label}
                  aria-pressed={activeTool === item.id}
                  onClick={() => selectTool(item.id)}
                  className={cn(
                    TOOL_BUTTON_CLASS,
                    activeTool === item.id ? "bg-ink-900 text-gold-300 shadow-sm" : "text-ink-600 hover:bg-gold-50 hover:text-ink-900",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />{item.label}
                </button>
                <button
                  type="button"
                  title={quick ? `从快捷工具移除${item.label}` : `添加${item.label}到快捷工具`}
                  aria-label={quick ? `从快捷工具移除${item.label}` : `添加${item.label}到快捷工具`}
                  aria-pressed={quick}
                  onClick={() => toggleQuickTool(item.id)}
                  className={cn("mr-0.5 rounded p-1 hover:bg-gold-50", quick ? "text-gold-700" : "text-ink-300")}
                >
                  <Star className="h-3.5 w-3.5" fill={quick ? "currentColor" : "none"} />
                </button>
              </div>
            );
          })}
          <button type="button" onClick={() => setActiveGroup(null)} className="ml-auto rounded px-2 py-1 text-xs text-ink-500 hover:bg-paper hover:text-ink-900">
            收起
          </button>
        </div>
      )}

      {dimension === "3d" && activeGroup === "models" && onSelectPreset && (
        <div
          role="toolbar"
          aria-label="常用模型二级工具栏"
          data-testid="math-lab-3d-secondary-toolbar"
          className="mt-2 flex flex-wrap items-center gap-1 rounded-lg border border-ink-100 bg-mist/45 p-1.5"
        >
          <span className="px-1.5 text-xs font-semibold text-ink-500">常用模型</span>
          {MATH_LAB_SHAPE_PRESETS.map((preset) => {
            const Icon = preset.icon;
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.hint}
                aria-label={`添加${preset.label}`}
                onClick={() => onSelectPreset(preset.id)}
                className={cn(TOOL_BUTTON_CLASS, "bg-paper/80 text-ink-600 hover:bg-gold-50 hover:text-ink-900")}
              >
                <Icon className="h-3.5 w-3.5" />{preset.label}
              </button>
            );
          })}
          <button type="button" onClick={() => setActiveGroup(null)} className="ml-auto rounded px-2 py-1 text-xs text-ink-500 hover:bg-paper hover:text-ink-900">
            收起
          </button>
        </div>
      )}

      {settingsOpen && (
        <fieldset
          id={`math-lab-${dimension}-quick-tool-settings`}
          data-testid={`math-lab-${dimension}-quick-tool-settings`}
          className="mt-2 rounded-lg border border-gold-200 bg-gold-50/40 p-2"
        >
          <legend className="px-1 text-xs font-semibold text-ink-700">设置{dimension.toUpperCase()}快捷工具</legend>
          <p className="mb-2 text-[11px] text-ink-500">勾选后显示在一级工具栏，偏好仅保存在当前浏览器。</p>
          <div className="flex flex-wrap gap-x-3 gap-y-2">
            {availableQuickTools.map((item) => (
              <label key={item.id} className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-paper px-2 py-1 text-xs text-ink-700">
                <input
                  type="checkbox"
                  checked={selectedQuickTools.some((id) => id === item.id)}
                  onChange={() => toggleQuickTool(item.id)}
                  className="h-3.5 w-3.5 accent-[#b8860b]"
                />
                {item.label}
              </label>
            ))}
          </div>
          <button
            type="button"
            onClick={() => updateQuickTools({ ...quickTools, [dimension]: [...DEFAULT_MATH_LAB_QUICK_TOOLS[dimension]] })}
            className="mt-2 inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-ink-600 hover:bg-paper"
          >
            <RotateCcw className="h-3 w-3" />恢复默认快捷工具
          </button>
        </fieldset>
      )}
    </div>
  );
}
