import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  ArrowUpRight, Blocks, Box, ChevronDown, ChevronUp, Cone,
  Cuboid, Cylinder, Eye, EyeOff, FlaskConical, Grid2x2,
  GripHorizontal, Layers, LocateFixed, Magnet, Minus, Package,
  Plus, Pyramid, Redo2, RotateCcw,
  Trash2, Triangle, Undo2, Waypoints, X, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useMathLabEmbedStore } from "@/stores/mathLabEmbed";
import { TOOL2D_HINTS, TOOL2D_LABELS, type Tool2D } from "@/lib/geometry2d-tools";
import { TOOL3D_HINTS, TOOL3D_LABELS, type Tool3D } from "@/lib/geometry3d-tools";
import { MATH_MODEL_PRESETS, type MathModelId } from "@/lib/math-lab-models";
import { MATH_LAB_2D_TOOL_ICONS as TOOL2D_ICONS, MATH_LAB_3D_TOOL_ICONS as TOOL3D_ICONS } from "./MathLabToolCatalog";
import {
  DEFAULT_MATH_LAB_QUICK_ACTIONS,
  MATH_LAB_QUICK_ACTION_STORAGE_KEY,
  loadMathLabQuickActions,
  type CoordinateAxis,
  type MathLabDimension,
  type MathLabQuickAction,
} from "@/lib/math-lab-classroom";
import { Modal } from "@/components/ui/Modal";

const MODEL_ICONS: Record<MathModelId, LucideIcon> = {
  cube: Box, cuboid: Cuboid, parallelepiped: Package, prism: Layers, regularPrism: Blocks,
  pyramid: Pyramid, tetrahedron: Triangle, cylinder: Cylinder, cone: Cone,
};

interface ClassroomToolDefinition {
  action: MathLabQuickAction;
  label: string;
  hint: string;
  icon: LucideIcon;
}
interface ClassroomToolGroup {
  id: string;
  label: string;
  tools: ClassroomToolDefinition[];
}

function tools2d(ids: Tool2D[]): ClassroomToolDefinition[] {
  return ids.map((tool) => ({
    action: `2d:${tool}`,
    label: TOOL2D_LABELS[tool],
    hint: TOOL2D_HINTS[tool],
    icon: TOOL2D_ICONS[tool],
  }));
}
function tools3d(ids: Tool3D[]): ClassroomToolDefinition[] {
  return ids.map((tool) => ({
    action: `3d:${tool}`,
    label: TOOL3D_LABELS[tool],
    hint: TOOL3D_HINTS[tool],
    icon: TOOL3D_ICONS[tool],
  }));
}
function axes(dimension: MathLabDimension): ClassroomToolDefinition[] {
  const names: CoordinateAxis[] = dimension === "2d" ? ["x", "y"] : ["x", "y", "z"];
  return names.map((axis) => ({
    action: `axis:${axis}`,
    label: `${axis}轴`,
    hint: `依次选取两个已有点，沿两点方向延长并绘制 ${axis} 轴箭头与字母`,
    icon: ArrowUpRight,
  }));
}

const CLASSROOM_TOOL_GROUPS: Record<MathLabDimension, ClassroomToolGroup[]> = {
  "2d": [
    { id: "shapes", label: "图形", tools: tools2d(["move", "point", "segment", "line", "ray", "polygon", "circle"]) },
    { id: "relations", label: "关系", tools: tools2d(["midpoint", "intersection", "perpendicular", "parallel"]) },
    { id: "conics", label: "圆锥曲线", tools: tools2d(["ellipse", "hyperbola", "parabola"]) },
    { id: "measures", label: "度量", tools: tools2d(["length", "angle", "area"]) },
    { id: "auxiliary", label: "辅助", tools: [...axes("2d"), { action: "2d:snap", label: "吸附", hint: TOOL2D_HINTS.snap, icon: Magnet }] },
  ],
  "3d": [
    { id: "shapes", label: "图形", tools: tools3d(["move", "point", "edge", "face"]) },
    { id: "relations", label: "关系", tools: tools3d(["midpoint"]) },
    { id: "measures", label: "度量", tools: tools3d(["distance", "angle", "area", "volume"]) },
    { id: "auxiliary", label: "辅助", tools: axes("3d") },
    { id: "components", label: "组件", tools: [] },
  ],
};
const MODEL_TOOLS: ClassroomToolDefinition[] = MATH_MODEL_PRESETS.map((preset) => ({
  action: `model:${preset.id}`,
  label: preset.label,
  hint: `选中后添加到快捷工具；点击快捷工具插入${preset.label}`,
  icon: MODEL_ICONS[preset.id],
}));
const ALL_CLASSROOM_TOOLS = [...CLASSROOM_TOOL_GROUPS["2d"], ...CLASSROOM_TOOL_GROUPS["3d"]]
  .flatMap((group) => group.tools)
  .concat(MODEL_TOOLS);

function classroomToolDefinition(action: MathLabQuickAction): ClassroomToolDefinition {
  const definition = ALL_CLASSROOM_TOOLS.find((item) => item.action === action);
  if (!definition) throw new Error(`未知课堂数学实验工具：${action}`);
  return definition;
}

interface ToolButtonProps {
  label: string;
  hint?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children?: ReactNode;
  dimension?: MathLabDimension;
  tool?: string;
}
function ToolButton({ label, hint, active = false, disabled = false, onClick, children, dimension, tool }: ToolButtonProps) {
  return <button type="button" aria-label={label} aria-pressed={active} disabled={disabled} title={hint || label} onClick={onClick}
    data-testid="math-lab-embed-dock-tool" data-tool-dimension={dimension} data-tool={tool}
    className={cn("inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
      active ? "bg-ink-900 text-gold-300" : "bg-mist/70 text-ink-700 hover:bg-gold-50 hover:text-ink-900")}>
    {children}<span>{label}</span>
  </button>;
}

export interface MathLabEmbedDockProps {
  showModels?: boolean;
  className?: string;
  solidDisplays?: { id: string; label: string }[];
  activeDisplayId?: string | null;
  onSelectSolidDisplay?: (id: string) => void;
  /** 在当前课堂页面添加独立、可编辑的空白数学实验窗口。 */
  onAddExperiment?: (dimension: MathLabDimension) => void;
}

/** 上课页左侧独立的 2D / 3D 工具入口；弹窗只显示竖向标题、快捷工具与工具组两行。 */
export function MathLabEmbedDock({
  showModels = false,
  className,
  solidDisplays = [],
  activeDisplayId = null,
  onSelectSolidDisplay = () => undefined,
  onAddExperiment = () => undefined,
}: MathLabEmbedDockProps) {
  const session = useMathLabEmbedStore((state) => state.session);
  const [open, setOpen] = useState<MathLabDimension | null>(null);
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [toolsCollapsed, setToolsCollapsed] = useState(false);
  const [dockY, setDockY] = useState(50);
  const dockMovedRef = useRef(false);
  const [expression, setExpression] = useState("");
  const [quickActions, setQuickActions] = useState(() => loadMathLabQuickActions(typeof window === "undefined" ? null : window.localStorage));
  const dimension: MathLabDimension = open ?? session?.tab ?? "2d";
  const actions = session?.actions;
  const dimensionLabel = dimension.toUpperCase();
  const groups = CLASSROOM_TOOL_GROUPS[dimension];

  useEffect(() => {
    setActiveGroup(null);
    setAdvancedOpen(false);
    setToolsCollapsed(false);
  }, [open]);

  const saveQuickActions = (next: Record<MathLabDimension, MathLabQuickAction[]>) => {
    setQuickActions(next);
    try { window.localStorage.setItem(MATH_LAB_QUICK_ACTION_STORAGE_KEY, JSON.stringify(next)); } catch { /* 无存储权限时仍可在本次课堂使用 */ }
  };
  const toggleQuickAction = (action: MathLabQuickAction) => {
    const current = quickActions[dimension];
    saveQuickActions({
      ...quickActions,
      [dimension]: current.includes(action) ? current.filter((item) => item !== action) : [...current, action],
    });
  };
  const runQuickAction = (action: MathLabQuickAction) => {
    if (!actions) return;
    if (action.startsWith("axis:")) {
      actions.selectAxis(action.slice(5) as CoordinateAxis, dimension);
    } else if (action.startsWith("model:")) {
      if (!showModels || dimension !== "3d") return;
      actions.switchTab("3d");
      actions.insertModel(action.slice(6) as MathModelId);
    } else if (action.startsWith("2d:")) {
      actions.switchTab("2d");
      actions.selectTool2d(action.slice(3) as Tool2D);
    } else {
      actions.switchTab("3d");
      actions.selectTool3d(action.slice(3) as Tool3D);
    }
  };
  const startDockDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (typeof event.button === "number" && event.button !== 0) return;
    const startY = event.clientY;
    const startPosition = dockY;
    event.preventDefault();
    event.stopPropagation();
    const move = (nextEvent: PointerEvent) => {
      const delta = nextEvent.clientY - startY;
      if (Math.abs(delta) > 2) dockMovedRef.current = true;
      setDockY(Math.max(10, Math.min(90, startPosition + delta * 100 / window.innerHeight)));
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end, { once: true });
    window.addEventListener("pointercancel", end, { once: true });
  };

  const quickActive = (action: MathLabQuickAction) => {
    if (session?.tab !== dimension) return false;
    if (action.startsWith("axis:")) return session.activeAxis === action.slice(5);
    if (action.startsWith("2d:")) return !session.activeAxis && session.tool2d === action.slice(3);
    if (action.startsWith("3d:")) return !session.activeAxis && session.tool3d === action.slice(3);
    return false;
  };

  return <>
    <aside data-testid="math-lab-embed-dock" data-dock-state={open ? "expanded" : "collapsed"}
      data-models-state={showModels ? "collapsed" : "hidden"} aria-label="数学实验课堂工具"
      style={{ top: `${dockY}%` }}
      className={cn("pointer-events-auto absolute left-1 z-[95] flex w-12 -translate-y-1/2 cursor-grab touch-none flex-col items-center gap-1 rounded-xl border border-white/60 bg-paper/95 p-1 text-ink-700 shadow-2xl backdrop-blur active:cursor-grabbing", className)}
      onPointerDown={(event) => event.stopPropagation()}>
      <button type="button" aria-label="上下移动 2D 和 3D 工具" title="上下拖动调整位置"
        className="flex h-4 w-9 cursor-grab touch-none items-center justify-center rounded text-ink-400 hover:bg-mist active:cursor-grabbing"
        onPointerDown={startDockDrag}><GripHorizontal className="h-3.5 w-3.5" aria-hidden="true" /></button>
      {(["3d", "2d"] as MathLabDimension[]).map((item) => <button key={item} type="button"
        className={cn("flex h-10 w-10 items-center justify-center rounded-lg text-sm font-bold tracking-wide hover:bg-gold-50", open === item && "bg-ink-900 text-gold-300")}
        aria-label={item.toUpperCase()} title={`${item.toUpperCase()}工具；上下拖动调整位置`} aria-expanded={open === item}
        onClick={() => { setOpen((current) => current === item ? null : item); dockMovedRef.current = false; }}>
        {item.toUpperCase()}
      </button>)}
    </aside>

    <Modal open={open !== null} onClose={() => setOpen(null)} title={toolsCollapsed ? undefined : `${dimensionLabel}工具`}
      description={toolsCollapsed ? undefined : session ? `当前实验：${session.title || "数学实验"}。勾选工具加入快捷工具，取消勾选即移除。` : "可添加新实验；已有实验请先点击对应素材区。"}
      accessibleLabel={toolsCollapsed ? "快捷工具" : undefined}
      size="lg" nonModal className="max-w-3xl">
      <div className="flex items-stretch gap-4" data-testid={`math-lab-${dimension}-classroom-tools`}>
        {!toolsCollapsed && <div data-testid="math-lab-classroom-vertical-title"
          className="flex w-9 shrink-0 items-center justify-center rounded-lg border border-gold-200 bg-gold-50/70 py-3 text-sm font-bold tracking-[0.3em] text-gold-800 [writing-mode:vertical-rl]">
          {dimensionLabel}工具
        </div>}
        <div className="min-w-0 flex-1 space-y-3">
          <section aria-label="快捷工具区域" className="rounded-lg border border-gold-200 bg-gold-50/50 p-2">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-ink-600">快捷工具</h4>
              <div className="flex items-center gap-1">
                <button type="button" className="rounded px-2 py-1 text-[11px] text-ink-600 hover:bg-paper"
                  aria-label={toolsCollapsed ? "展开其他工具" : "折叠"} title={toolsCollapsed ? "展开快捷工具以外的内容" : "折叠快捷工具以外的全部内容"}
                  aria-expanded={!toolsCollapsed}
                  onClick={() => { setToolsCollapsed((current) => !current); setActiveGroup(null); setAdvancedOpen(false); }}>
                  {toolsCollapsed ? <ChevronDown className="mr-0.5 inline h-3.5 w-3.5" /> : <ChevronUp className="mr-0.5 inline h-3.5 w-3.5" />}{toolsCollapsed ? "展开" : "折叠"}
                </button>
                <button type="button" aria-label="添加新实验" className="rounded px-2 py-1 text-[11px] font-medium text-gold-800 hover:bg-paper"
                  onClick={() => onAddExperiment(dimension)}><FlaskConical className="mr-0.5 inline h-3.5 w-3.5" />添加新实验</button>
                {!toolsCollapsed && dimension === "3d" && <button type="button" className="rounded px-2 py-1 text-[11px] text-ink-600 hover:bg-paper" disabled={!actions}
                  aria-label={session?.showAxes ? "隐藏坐标系" : "显示坐标系"} aria-pressed={session?.showAxes ?? true}
                  title="一键隐藏或显示原来的三维坐标系，不影响网格与作图坐标轴"
                  onClick={() => actions?.toggleAxes()}>{session?.showAxes ? <EyeOff className="mr-0.5 inline h-3.5 w-3.5" /> : <Eye className="mr-0.5 inline h-3.5 w-3.5" />}{session?.showAxes ? "隐藏坐标系" : "显示坐标系"}</button>}
                {!toolsCollapsed && <button type="button" className="rounded px-2 py-1 text-[11px] text-ink-500 hover:bg-paper" disabled={!actions}
                  aria-expanded={advancedOpen} onClick={() => setAdvancedOpen(!advancedOpen)}>更多编辑与视图</button>}
                {!toolsCollapsed && <button type="button" className="rounded p-1 text-ink-500 hover:bg-paper" aria-label="恢复默认快捷工具" title="恢复默认快捷工具"
                  onClick={() => saveQuickActions({ ...quickActions, [dimension]: [...DEFAULT_MATH_LAB_QUICK_ACTIONS[dimension]] })}>
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>}
              </div>
            </div>
            <div role="toolbar" aria-label="快捷工具" data-testid={`math-lab-${dimension}-quick-tools`} className="flex min-h-9 flex-wrap gap-1.5">
              {quickActions[dimension].map((action) => {
                const item = classroomToolDefinition(action);
                const Icon = item.icon;
                return <ToolButton key={action} label={item.label} hint={item.hint} active={quickActive(action)}
                  disabled={!actions || action.startsWith("model:") && !showModels}
                  onClick={() => runQuickAction(action)} dimension={dimension} tool={action}>
                  <Icon className="h-4 w-4" />
                </ToolButton>;
              })}
              {quickActions[dimension].length === 0 && <span className="self-center px-1 text-xs text-ink-500">尚未设置快捷工具</span>}
            </div>
          </section>

          {!toolsCollapsed && <section aria-label="工具组区域">
            <h4 className="sr-only">工具组</h4>
            <div role="group" aria-label="工具组" className="flex flex-wrap items-start gap-2">
              {groups.map((group) => {
                const expanded = activeGroup === group.id;
                const items = group.id === "components" ? MODEL_TOOLS : group.tools;
                return <div key={group.id} className="relative">
                  <button type="button" aria-label={group.label} aria-expanded={expanded}
                    aria-controls={expanded ? `math-lab-${dimension}-${group.id}-tools` : undefined}
                    onClick={() => setActiveGroup(expanded ? null : group.id)}
                    className={cn("inline-flex h-9 items-center gap-1 rounded-lg border px-3 text-xs font-semibold", expanded ? "border-gold-300 bg-gold-50 text-ink-900" : "border-ink-100 bg-mist/60 text-ink-600 hover:bg-mist")}>
                    {group.label}<ChevronDown className="h-3.5 w-3.5" />
                  </button>
                  {expanded && <div id={`math-lab-${dimension}-${group.id}-tools`} role="group" aria-label={`${group.label}工具`}
                    className="absolute left-0 top-10 z-20 grid min-w-56 max-w-80 gap-1 rounded-lg border border-ink-100 bg-paper p-2 shadow-xl">
                    {items.map((item) => <label key={item.action} title={item.hint}
                      className={cn("flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs text-ink-700 hover:bg-gold-50", !showModels && item.action.startsWith("model:") && "cursor-not-allowed opacity-45")}>
                      <input type="checkbox" checked={quickActions[dimension].includes(item.action)} disabled={!showModels && item.action.startsWith("model:")}
                        aria-label={item.label} onChange={() => toggleQuickAction(item.action)} className="h-3.5 w-3.5 accent-[#b8860b]" />
                      <item.icon className="h-3.5 w-3.5" />{item.label}
                    </label>)}
                    {group.id === "components" && <>
                      {solidDisplays.map((display) => <button key={display.id} type="button" aria-pressed={activeDisplayId === display.id}
                        className="rounded px-2 py-1 text-left text-xs text-ink-600 hover:bg-mist" onClick={() => { onSelectSolidDisplay(display.id); setOpen(null); }}>
                        立体展示区 {display.label}
                      </button>)}
                      <div data-testid="math-lab-embed-dock-models" className="sr-only" aria-label="立体组件已列出" />
                    </>}
                  </div>}
                </div>;
              })}
            </div>
          </section>}

          {!toolsCollapsed && advancedOpen && session && actions && <div className="space-y-3 border-t border-ink-100 pt-3" data-testid="math-lab-classroom-advanced">
            {dimension === "2d" && <section aria-label="函数工具" className="flex flex-wrap items-end gap-2 rounded-lg bg-mist p-3">
              <label className="min-w-52 flex-1 text-xs text-ink-600">函数表达式<input value={expression} onChange={(event) => setExpression(event.target.value)} placeholder="例如 y = x^2" className="input-base mt-1 w-full py-2" /></label>
              <ToolButton label="绘制函数" onClick={() => { if (actions.addExpression(expression)) setExpression(""); }}><Plus className="h-4 w-4" /></ToolButton>
            </section>}
            <section aria-label="编辑与视图工具" className="flex flex-wrap gap-2">
              <ToolButton label="撤销" onClick={actions.undo}><Undo2 className="h-4 w-4" /></ToolButton>
              <ToolButton label="重做" onClick={actions.redo}><Redo2 className="h-4 w-4" /></ToolButton>
              <ToolButton label="放大画布" onClick={actions.zoomIn}><Plus className="h-4 w-4" /></ToolButton>
              <ToolButton label="缩小画布" onClick={actions.zoomOut}><Minus className="h-4 w-4" /></ToolButton>
              <ToolButton label="重置视图" onClick={actions.resetView}><LocateFixed className="h-4 w-4" /></ToolButton>
              <ToolButton label={session.showGrid ? "隐藏网格" : "显示网格"} onClick={actions.toggleGrid}><Grid2x2 className="h-4 w-4" /></ToolButton>
              <ToolButton label="重置实验" onClick={actions.resetExperiment}><RotateCcw className="h-4 w-4" /></ToolButton>
              <ToolButton label="清空画布" onClick={actions.clear}><X className="h-4 w-4" /></ToolButton>
              {session.selectedObjectLabel && <><ToolButton label={session.selectedObjectVisible ? `隐藏 ${session.selectedObjectLabel}` : `显示 ${session.selectedObjectLabel}`} onClick={actions.toggleSelectedVisible}>{session.selectedObjectVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</ToolButton>
                <ToolButton label={`删除 ${session.selectedObjectLabel}`} onClick={actions.deleteSelected}><Trash2 className="h-4 w-4" /></ToolButton></>}
              {dimension === "2d" && <ToolButton label="吸附" hint={TOOL2D_HINTS.snap} active={session.selectedCount > 1} onClick={actions.snap2d}><Magnet className="h-4 w-4" /></ToolButton>}
              {session.selectedCount > 1 && <span role="status" className="self-center text-xs text-ink-500">已选 {session.selectedCount} 个对象，连续点击可增删选中，空白点击清空</span>}
              {session.canFinish && <ToolButton label={session.finishLabel} onClick={actions.finishPending}><Waypoints className="h-4 w-4" /></ToolButton>}
            </section>
          </div>}
          {!toolsCollapsed && session && <p role="status" data-testid="math-lab-embed-dock-status" className="text-xs text-ink-500">{session.hint || "在画布上直接作图、选择和拖动对象；修改仅保留在本次课堂。"}</p>}
        </div>
      </div>
    </Modal>
  </>;
}

export default MathLabEmbedDock;
