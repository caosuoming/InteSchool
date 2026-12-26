import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowUpRight, Blocks, Box, Circle, CircleDot, Compass, Cone, Crosshair,
  Cuboid, Cylinder, Dot, Equal, Eye, EyeOff, GitCommitHorizontal, Grid2x2,
  Layers, LocateFixed, Minus, MousePointer2, MoveUpRight, Package, Pentagon,
  Plus, Pyramid, Redo2, RotateCcw, Ruler, Slash, SlidersHorizontal, Square,
  Trash2, Triangle, Undo2, Waypoints, X, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useMathLabEmbedStore } from "@/stores/mathLabEmbed";
import { TOOL2D_HINTS, TOOL2D_LABELS, type Tool2D } from "@/lib/geometry2d-tools";
import { TOOL3D_HINTS, TOOL3D_LABELS, type Tool3D } from "@/lib/geometry3d-tools";
import { MATH_MODEL_PRESETS, type MathModelId } from "@/lib/math-lab-models";
import {
  DEFAULT_MATH_LAB_QUICK_ACTIONS,
  MATH_LAB_QUICK_ACTION_STORAGE_KEY,
  loadMathLabQuickActions,
  type CoordinateAxis,
  type MathLabDimension,
  type MathLabQuickAction,
} from "@/lib/math-lab-classroom";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

const TOOL2D_ICONS: Record<Tool2D, LucideIcon> = {
  move: MousePointer2, point: Dot, segment: Minus, line: Slash, ray: MoveUpRight,
  polygon: Pentagon, circle: Circle, midpoint: GitCommitHorizontal, intersection: Crosshair,
  perpendicular: Compass, parallel: Equal, length: Ruler, angle: Compass, area: Triangle,
};
const TOOL3D_ICONS: Record<Tool3D, LucideIcon> = {
  move: MousePointer2, point: Dot, edge: Minus, face: Square, midpoint: CircleDot,
  distance: Ruler, angle: Compass, area: Triangle, volume: Box,
};
const MODEL_ICONS: Record<MathModelId, LucideIcon> = {
  cube: Box, cuboid: Cuboid, parallelepiped: Package, prism: Layers, regularPrism: Blocks,
  pyramid: Pyramid, tetrahedron: Triangle, cylinder: Cylinder, cone: Cone,
};
const TOOLS_2D = Object.keys(TOOL2D_LABELS) as Tool2D[];
const TOOLS_3D = Object.keys(TOOL3D_LABELS) as Tool3D[];

interface ToolButtonProps {
  label: string;
  hint?: string;
  active?: boolean;
  onClick: () => void;
  children?: ReactNode;
  dimension?: MathLabDimension;
  tool?: string;
}
function ToolButton({ label, hint, active, onClick, children, dimension, tool }: ToolButtonProps) {
  return <button type="button" aria-label={label} aria-pressed={active} title={hint || label} onClick={onClick}
    data-testid="math-lab-embed-dock-tool" data-tool-dimension={dimension} data-tool={tool}
    className={cn("inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors",
      active ? "bg-ink-900 text-gold-300" : "bg-mist/70 text-ink-700 hover:bg-gold-50 hover:text-ink-900")}>
    {children}<span>{label}</span>
  </button>;
}

export interface MathLabEmbedDockProps {
  showModels?: boolean;
  className?: string;
  solidDisplays?: { id: string; label: string }[];
  activeDisplayId?: string | null;
  onAddSolidDisplay?: () => void;
  onSelectSolidDisplay?: (id: string) => void;
}

/** 上课页左侧的圆锥“小组件”和线段“简易编辑”两个独立入口。 */
export function MathLabEmbedDock({ showModels = false, className, solidDisplays = [], activeDisplayId = null, onAddSolidDisplay = () => undefined, onSelectSolidDisplay = () => undefined }: MathLabEmbedDockProps) {
  const session = useMathLabEmbedStore((state) => state.session);
  const [open, setOpen] = useState<"tools" | "widgets" | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [expression, setExpression] = useState("");
  const [quickActions, setQuickActions] = useState(() => loadMathLabQuickActions(typeof window === "undefined" ? null : window.localStorage));
  const dimension: MathLabDimension = session?.tab ?? "2d";
  const actions = session?.actions;

  useEffect(() => { setSettingsOpen(false); }, [open]);
  const toggleQuickAction = (action: MathLabQuickAction) => {
    const current = quickActions[dimension];
    const next = { ...quickActions, [dimension]: current.includes(action) ? current.filter((item) => item !== action) : [...current, action] };
    setQuickActions(next);
    try { window.localStorage.setItem(MATH_LAB_QUICK_ACTION_STORAGE_KEY, JSON.stringify(next)); } catch { /* 无存储权限时仍可在本次课堂使用 */ }
  };

  const runQuickAction = (action: MathLabQuickAction) => {
    if (!actions) return;
    if (action.startsWith("axis:")) actions.addAxis(action.slice(5) as CoordinateAxis);
    else if (action.startsWith("2d:")) { actions.switchTab("2d"); actions.selectTool2d(action.slice(3) as Tool2D); }
    else { actions.switchTab("3d"); actions.selectTool3d(action.slice(3) as Tool3D); }
  };
  const quickLabel = (action: MathLabQuickAction) => action.startsWith("axis:")
    ? `${action.slice(5)} 轴` : action.startsWith("2d:") ? TOOL2D_LABELS[action.slice(3) as Tool2D] : TOOL3D_LABELS[action.slice(3) as Tool3D];

  return <>
    <aside data-testid="math-lab-embed-dock" data-dock-state={open ? "expanded" : "collapsed"}
      data-models-state={showModels ? "collapsed" : "hidden"} aria-label="数学实验课堂工具"
      className={cn("pointer-events-auto absolute left-1 top-1/2 z-[95] flex w-12 -translate-y-1/2 flex-col items-center gap-2 rounded-xl border border-white/60 bg-paper/95 p-1.5 text-ink-700 shadow-2xl backdrop-blur", className)}
      onPointerDown={(event) => event.stopPropagation()}>
      <button type="button" className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-gold-50" aria-label="数学实验立体几何小组件" title="数学实验立体几何小组件" aria-expanded={open === "widgets"}
        onClick={() => setOpen(open === "widgets" ? null : "widgets")}><Cone className="h-5 w-5" /></button>
      <button type="button" className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-gold-50" aria-label="数学实验编辑工具" title="数学实验编辑工具" aria-expanded={open === "tools"}
        onClick={() => setOpen(open === "tools" ? null : "tools")}><Slash className="h-5 w-5" /></button>
    </aside>

    <Modal open={open === "widgets"} onClose={() => setOpen(null)} title="数学实验立体几何小组件"
      description="每添加一个模型都会新开独立展示区；顶点按 A₁、A₂……自动编号，遮挡的棱显示为虚线。" size="md">
      <div className="space-y-4">
        <Button variant="gold" onClick={onAddSolidDisplay}><Plus className="h-4 w-4" />添加立体几何展示区</Button>
        <div className="grid gap-2 sm:grid-cols-2" data-testid="math-lab-solid-display-list">
          {solidDisplays.length === 0 && <p className="text-sm text-ink-500">尚未添加展示区。点击上方按钮创建第一个展示区 A。</p>}
          {solidDisplays.map((display) => <button key={display.id} type="button" onClick={() => { onSelectSolidDisplay(display.id); setOpen(null); }}
            aria-pressed={activeDisplayId === display.id} className={cn("flex items-center gap-3 rounded-lg border p-3 text-left", activeDisplayId === display.id ? "border-gold-400 bg-gold-50" : "border-ink-100 hover:bg-mist")}>
            <Cone className="h-5 w-5 text-gold-700" /><span><strong className="block text-sm">立体展示区 {display.label}</strong><span className="text-xs text-ink-500">顶点 {display.label}₁、{display.label}₂……</span></span>
          </button>)}
        </div>
      </div>
    </Modal>

    <Modal open={open === "tools"} onClose={() => setOpen(null)} title="数学实验简易编辑"
      description={session ? `正在编辑：${session.title || "数学实验"} · ${dimension === "3d" ? "立体几何" : "平面几何"}。快捷工具仅用于上课页，与数学实验独立界面分别设置。` : "请先在当前页面点击一个数学实验素材区或立体展示区。"}
      size="xl" nonModal className="max-w-4xl">
      {!session || !actions ? <p className="py-8 text-center text-sm text-ink-500">尚未选中数学实验素材区</p> : <div className="space-y-4">
        <section aria-label="课堂快捷工具" className="rounded-lg border border-gold-200 bg-gold-50/60 p-3">
          <div className="mb-2 flex items-center justify-between"><h4 className="text-sm font-semibold">课堂快捷工具</h4>
            <Button size="sm" variant="outline" onClick={() => setSettingsOpen(!settingsOpen)}><SlidersHorizontal className="h-3.5 w-3.5" />设置快捷工具</Button></div>
          <div className="flex flex-wrap gap-2">
            {quickActions[dimension].map((action) => <ToolButton key={action} label={quickLabel(action)} onClick={() => runQuickAction(action)} dimension={dimension} tool={action}>
              {action.startsWith("axis:") ? <ArrowUpRight className="h-4 w-4" /> : null}
            </ToolButton>)}
            {quickActions[dimension].length === 0 && <span className="text-xs text-ink-500">尚未设置快捷工具</span>}
          </div>
          {settingsOpen && <div className="mt-3 rounded-lg border border-ink-100 bg-paper p-3" data-testid="math-lab-quick-settings">
            <p className="mb-2 text-xs text-ink-500">勾选需要在课堂弹窗顶部显示的工具，不影响数学实验独立页面。</p>
            <div className="flex flex-wrap gap-2">
              {(dimension === "2d" ? TOOLS_2D.map((tool) => `2d:${tool}` as MathLabQuickAction) : [...TOOLS_3D.map((tool) => `3d:${tool}` as MathLabQuickAction), "axis:x", "axis:y", "axis:z"] as MathLabQuickAction[]).map((action) => <label key={action} className="flex items-center gap-1 rounded bg-mist px-2 py-1 text-xs">
                <input type="checkbox" checked={quickActions[dimension].includes(action)} onChange={() => toggleQuickAction(action)} aria-label={`快捷工具${quickLabel(action)}`} />{quickLabel(action)}
              </label>)}
            </div>
            <button type="button" className="mt-3 text-xs text-gold-700 underline" onClick={() => {
              const next = { ...quickActions, [dimension]: [...DEFAULT_MATH_LAB_QUICK_ACTIONS[dimension]] };
              setQuickActions(next);
              try { window.localStorage.setItem(MATH_LAB_QUICK_ACTION_STORAGE_KEY, JSON.stringify(next)); } catch { /* 忽略 */ }
            }}>恢复默认快捷工具</button>
          </div>}
        </section>

        <section aria-label="全部数学实验工具" className="space-y-2">
          <h4 className="text-sm font-semibold">全部{dimension === "3d" ? "立体" : "平面"}几何工具</h4>
          <div className="flex flex-wrap gap-2">
            {dimension === "2d" ? TOOLS_2D.map((tool) => { const Icon = TOOL2D_ICONS[tool]; return <ToolButton key={tool} label={`平面几何${TOOL2D_LABELS[tool]}`} hint={TOOL2D_HINTS[tool]} active={session.tool2d === tool} dimension="2d" tool={tool} onClick={() => actions.selectTool2d(tool)}><Icon className="h-4 w-4" /></ToolButton>; })
              : TOOLS_3D.map((tool) => { const Icon = TOOL3D_ICONS[tool]; return <ToolButton key={tool} label={`立体几何${TOOL3D_LABELS[tool]}`} hint={TOOL3D_HINTS[tool]} active={session.tool3d === tool} dimension="3d" tool={tool} onClick={() => actions.selectTool3d(tool)}><Icon className="h-4 w-4" /></ToolButton>; })}
          </div>
        </section>

        {dimension === "2d" && <section aria-label="函数工具" className="flex flex-wrap items-end gap-2 rounded-lg bg-mist p-3">
          <label className="min-w-52 flex-1 text-xs text-ink-600">函数表达式<input value={expression} onChange={(event) => setExpression(event.target.value)} placeholder="例如 y = x^2" className="input-base mt-1 w-full py-2" /></label>
          <ToolButton label="绘制函数" onClick={() => { if (actions.addExpression(expression)) setExpression(""); }}><Plus className="h-4 w-4" /></ToolButton>
        </section>}

        {dimension === "3d" && <section aria-label="建系工具" className="flex flex-wrap items-center gap-2 rounded-lg bg-mist p-3"><span className="text-sm font-semibold">建系工具</span>
          {(["x", "y", "z"] as CoordinateAxis[]).map((axis) => <ToolButton key={axis} label={`建立 ${axis} 轴`} onClick={() => actions.addAxis(axis)} dimension="3d" tool={`axis-${axis}`}><ArrowUpRight className="h-4 w-4" /><strong>{axis}</strong></ToolButton>)}
        </section>}

        {showModels && dimension === "3d" && <section aria-label="常见数学模型"><h4 className="mb-2 text-sm font-semibold">常见数学模型</h4><div className="flex flex-wrap gap-2" data-testid="math-lab-embed-dock-models">
          {MATH_MODEL_PRESETS.map((preset) => { const Icon = MODEL_ICONS[preset.id]; return <ToolButton key={preset.id} label={`插入${preset.label}`} onClick={() => actions.insertModel(preset.id)}><Icon className="h-4 w-4" /></ToolButton>; })}
        </div></section>}

        <section aria-label="编辑与视图工具" className="flex flex-wrap gap-2 border-t border-ink-100 pt-3">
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
          {session.canFinish && <ToolButton label={session.finishLabel} onClick={actions.finishPending}><Waypoints className="h-4 w-4" /></ToolButton>}
        </section>
        <p role="status" data-testid="math-lab-embed-dock-status" className="rounded bg-mist px-3 py-2 text-xs text-ink-600">{session.hint || "在画布上直接作图、选择和拖动对象；所有修改只保留在本次课堂。"}</p>
      </div>}
    </Modal>
  </>;
}

export default MathLabEmbedDock;
