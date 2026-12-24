import { useCallback, useRef } from "react";
import {
  Blocks,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  CircleDot,
  Compass,
  Cone,
  Crosshair,
  Cuboid,
  Cylinder,
  Dot,
  Equal,
  FlaskConical,
  GitCommitHorizontal,
  Grid2x2,
  Layers,
  LocateFixed,
  Minus,
  MousePointer2,
  MoveUpRight,
  Package,
  Pentagon,
  Plus,
  Pyramid,
  RotateCcw,
  Ruler,
  Slash,
  Square,
  Triangle,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useMathLabEmbedStore } from "@/stores/mathLabEmbed";
import { TOOL2D_HINTS, TOOL2D_LABELS, type Tool2D } from "@/lib/geometry2d-tools";
import { TOOL3D_HINTS, TOOL3D_LABELS, type Tool3D } from "@/lib/geometry3d-tools";
import { MATH_MODEL_PRESETS, type MathModelId } from "@/lib/math-lab-models";

/** 工具按钮固定尺寸：画布缩放只改变画布视图，不会放大或缩小这些按钮。 */
const TOOL_BUTTON_CLASS = "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors";
const SCROLL_STEP = 108;

const TOOL2D_ICONS: Record<Tool2D, LucideIcon> = {
  move: MousePointer2,
  point: Dot,
  segment: Minus,
  line: Slash,
  ray: MoveUpRight,
  polygon: Pentagon,
  circle: Circle,
  midpoint: GitCommitHorizontal,
  intersection: Crosshair,
  perpendicular: Compass,
  parallel: Equal,
  length: Ruler,
  angle: Compass,
  area: Triangle,
};

const TOOL2D_GROUPS: Tool2D[][] = [
  ["move", "point"],
  ["segment", "line", "ray", "polygon", "circle"],
  ["midpoint", "intersection", "perpendicular", "parallel"],
  ["length", "angle", "area"],
];

const TOOL3D_ICONS: Record<Tool3D, LucideIcon> = {
  move: MousePointer2,
  point: Dot,
  edge: Minus,
  face: Square,
  midpoint: CircleDot,
  distance: Ruler,
  angle: Compass,
  area: Triangle,
  volume: Box,
};

const TOOL3D_GROUPS: Tool3D[][] = [
  ["move", "point", "edge", "face"],
  ["midpoint", "distance", "angle", "area", "volume"],
];

const MODEL_ICONS: Record<MathModelId, LucideIcon> = {
  cube: Box,
  cuboid: Cuboid,
  parallelepiped: Package,
  prism: Layers,
  regularPrism: Blocks,
  pyramid: Pyramid,
  tetrahedron: Triangle,
  cylinder: Cylinder,
  cone: Cone,
};

export interface MathLabEmbedDockProps {
  /** 是否为数学课课件；只有数学课件才在工具栏下方折叠常见数学模型。 */
  showModels?: boolean;
  className?: string;
}

/**
 * 课件 / 上课页中数学实验的页面级工具栏：
 * - 折叠在整个上课页面的左侧，按钮尺寸固定，画布缩放不会影响工具大小；
 * - 工具较多显示不下时，可通过上下按钮滚动显示；
 * - 数学课课件在工具栏下方再折叠常见数学模型（正方体、平行六面体、棱锥、棱柱、圆柱、圆锥等）。
 */
export function MathLabEmbedDock({ showModels = false, className }: MathLabEmbedDockProps) {
  const session = useMathLabEmbedStore((state) => state.session);
  const expanded = useMathLabEmbedStore((state) => state.dockExpanded);
  const modelsExpanded = useMathLabEmbedStore((state) => state.modelsExpanded);
  const setDockExpanded = useMathLabEmbedStore((state) => state.setDockExpanded);
  const setModelsExpanded = useMathLabEmbedStore((state) => state.setModelsExpanded);
  const listRef = useRef<HTMLDivElement>(null);

  const scrollList = useCallback((direction: "up" | "down") => {
    const list = listRef.current;
    if (!list) return;
    list.scrollTop += direction === "up" ? -SCROLL_STEP : SCROLL_STEP;
  }, []);

  if (!session) return null;

  const { actions } = session;

  return (
    <aside
      data-testid="math-lab-embed-dock"
      data-dock-state={expanded ? "expanded" : "collapsed"}
      data-models-state={showModels ? (modelsExpanded ? "expanded" : "collapsed") : "hidden"}
      aria-label="数学实验工具栏"
      className={cn(
        "pointer-events-auto absolute left-1 top-1/2 z-[95] flex w-11 -translate-y-1/2 flex-col items-center gap-1 rounded-xl border border-white/60 bg-paper/95 p-1 text-ink-700 shadow-2xl backdrop-blur",
        className,
      )}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        aria-label={expanded ? "折叠工具栏" : "展开工具栏"}
        title={expanded ? "折叠工具栏" : "展开工具栏"}
        onClick={() => setDockExpanded(!expanded)}
        className={cn(TOOL_BUTTON_CLASS, "hover:bg-gold-50 hover:text-ink-900")}
      >
        {expanded ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
      </button>

      {expanded && (
        <>
          <button
            type="button"
            aria-label="向上滚动工具"
            title="向上滚动工具"
            onClick={() => scrollList("up")}
            className={cn(TOOL_BUTTON_CLASS, "h-7 hover:bg-gold-50 hover:text-ink-900")}
          >
            <ChevronUp className="h-4 w-4" />
          </button>

          <div
            ref={listRef}
            data-testid="math-lab-embed-dock-tools"
            className="flex max-h-[38vh] w-full flex-col items-center gap-1 overflow-y-auto overscroll-contain"
          >
            <span className="text-[9px] font-semibold leading-none text-ink-400">平面</span>
            {TOOL2D_GROUPS.map((group, groupIndex) => (
              <div key={`2d-${groupIndex}`} className="flex w-full flex-col items-center gap-0.5 rounded-lg bg-mist/60 p-0.5">
                {group.map((tool) => {
                  const Icon = TOOL2D_ICONS[tool];
                  const active = session.tab === "2d" && session.tool2d === tool;
                  return (
                    <button
                      key={`2d-${tool}`}
                      type="button"
                      data-testid="math-lab-embed-dock-tool"
                      data-tool-dimension="2d"
                      data-tool={tool}
                      aria-label={`平面几何${TOOL2D_LABELS[tool]}`}
                      aria-pressed={active}
                      title={`${TOOL2D_LABELS[tool]}：${TOOL2D_HINTS[tool]}`}
                      onClick={() => {
                        actions.switchTab("2d");
                        actions.selectTool2d(tool);
                      }}
                      className={cn(
                        TOOL_BUTTON_CLASS,
                        active ? "bg-ink-900 text-gold-300 shadow-sm" : "hover:bg-paper hover:text-ink-900",
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>
            ))}

            <span className="text-[9px] font-semibold leading-none text-ink-400">立体</span>
            {TOOL3D_GROUPS.map((group, groupIndex) => (
              <div key={`3d-${groupIndex}`} className="flex w-full flex-col items-center gap-0.5 rounded-lg bg-mist/60 p-0.5">
                {group.map((tool) => {
                  const Icon = TOOL3D_ICONS[tool];
                  const active = session.tab === "3d" && session.tool3d === tool;
                  return (
                    <button
                      key={`3d-${tool}`}
                      type="button"
                      data-testid="math-lab-embed-dock-tool"
                      data-tool-dimension="3d"
                      data-tool={tool}
                      aria-label={`立体几何${TOOL3D_LABELS[tool]}`}
                      aria-pressed={active}
                      title={`${TOOL3D_LABELS[tool]}：${TOOL3D_HINTS[tool]}`}
                      onClick={() => {
                        actions.switchTab("3d");
                        actions.selectTool3d(tool);
                      }}
                      className={cn(
                        TOOL_BUTTON_CLASS,
                        active ? "bg-ink-900 text-gold-300 shadow-sm" : "hover:bg-paper hover:text-ink-900",
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>
            ))}

            <span className="text-[9px] font-semibold leading-none text-ink-400">视图</span>
            <div className="flex w-full flex-col items-center gap-0.5 rounded-lg bg-mist/60 p-0.5">
              <button
                type="button"
                aria-label="放大画布"
                title="放大画布"
                onClick={actions.zoomIn}
                className={cn(TOOL_BUTTON_CLASS, "hover:bg-paper hover:text-ink-900")}
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="缩小画布"
                title="缩小画布"
                onClick={actions.zoomOut}
                className={cn(TOOL_BUTTON_CLASS, "hover:bg-paper hover:text-ink-900")}
              >
                <Minus className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="重置视图"
                title="重置视图"
                onClick={actions.resetView}
                className={cn(TOOL_BUTTON_CLASS, "hover:bg-paper hover:text-ink-900")}
              >
                <LocateFixed className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={session.showGrid ? "隐藏网格" : "显示网格"}
                aria-pressed={session.showGrid}
                title={session.showGrid ? "隐藏网格" : "显示网格"}
                onClick={actions.toggleGrid}
                className={cn(
                  TOOL_BUTTON_CLASS,
                  session.showGrid ? "text-gold-700 hover:bg-paper" : "text-ink-400 hover:bg-paper",
                )}
              >
                <Grid2x2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="重置实验"
                title="重置实验：恢复初始图形"
                onClick={actions.resetExperiment}
                className={cn(TOOL_BUTTON_CLASS, "hover:bg-paper hover:text-ink-900")}
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>

            {session.canFinish && (
              <button
                type="button"
                aria-label={session.finishLabel}
                title={session.finishLabel}
                onClick={actions.finishPending}
                className={cn(TOOL_BUTTON_CLASS, "bg-gold-400 text-ink-900 hover:bg-gold-300")}
              >
                <Waypoints className="h-4 w-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            aria-label="向下滚动工具"
            title="向下滚动工具"
            onClick={() => scrollList("down")}
            className={cn(TOOL_BUTTON_CLASS, "h-7 hover:bg-gold-50 hover:text-ink-900")}
          >
            <ChevronDown className="h-4 w-4" />
          </button>

          {showModels && (
            <div
              data-testid="math-lab-embed-dock-models"
              className="flex w-full flex-col items-center gap-0.5 border-t border-ink-100 pt-1"
            >
              <button
                type="button"
                aria-label={modelsExpanded ? "折叠常见数学模型" : "展开常见数学模型"}
                aria-expanded={modelsExpanded}
                title={modelsExpanded ? "折叠常见数学模型" : "展开常见数学模型"}
                onClick={() => setModelsExpanded(!modelsExpanded)}
                className={cn(TOOL_BUTTON_CLASS, "hover:bg-gold-50 hover:text-ink-900")}
              >
                {modelsExpanded ? <ChevronDown className="h-4 w-4" /> : <FlaskConical className="h-4 w-4 text-gold-700" />}
              </button>
              {modelsExpanded && MATH_MODEL_PRESETS.map((preset) => {
                const Icon = MODEL_ICONS[preset.id];
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid="math-lab-embed-dock-model"
                    data-model={preset.id}
                    aria-label={`插入${preset.label}`}
                    title={`插入${preset.label}`}
                    onClick={() => actions.insertModel(preset.id)}
                    className={cn(TOOL_BUTTON_CLASS, "hover:bg-paper hover:text-ink-900")}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      <span className="sr-only" role="status" data-testid="math-lab-embed-dock-status">
        {session.hint}
      </span>
    </aside>
  );
}

export default MathLabEmbedDock;
