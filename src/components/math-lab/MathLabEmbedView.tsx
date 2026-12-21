import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, FlaskConical, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settings";
import { mathLabPalette } from "./palette";
import { GeoCanvas2D } from "./GeoCanvas2D";
import { GeoCanvas3D } from "./GeoCanvas3D";
import {
  mathLabExperimentSummary,
  parseMathLabExperiment,
  type MathLabExperimentSnapshot,
} from "@/lib/math-lab-material";

/**
 * 课件中的数学实验只读预览：
 * - 默认渲染 2D/3D 几何画布，工具栏折叠为顶部精简栏；
 * - 点击“展开工具栏”可在 2D/3D 与网格之间切换，再次点击折叠；
 * - 不写回实验素材，保持只读，学生端也可安全展示。
 */
export interface MathLabEmbedViewProps {
  content: string;
  title?: string;
  className?: string;
  /** 上课模式下默认折叠工具栏且不显示展开按钮时可设为 true。 */
  presentation?: boolean;
}

function resolveSnapshot(content: string): MathLabExperimentSnapshot | null {
  return parseMathLabExperiment(content);
}

export function MathLabEmbedView({
  content,
  title,
  className,
  presentation = false,
}: MathLabEmbedViewProps) {
  const appearanceMode = useSettingsStore((state) => state.appearanceMode);
  const palette = useMemo(() => mathLabPalette(appearanceMode), [appearanceMode]);
  const snapshot = useMemo(() => resolveSnapshot(content), [content]);
  const [tab, setTab] = useState<"2d" | "3d">(snapshot?.tab ?? "2d");
  const [showGrid, setShowGrid] = useState(true);
  const [toolbarExpanded, setToolbarExpanded] = useState(false);
  const [viewVersion, setViewVersion] = useState(0);

  const preferredCount = tab === "2d" ? snapshot?.geometry2d.objects.length ?? 0 : snapshot?.geometry3d.objects.length ?? 0;
  const otherCount = tab === "2d" ? snapshot?.geometry3d.objects.length ?? 0 : snapshot?.geometry2d.objects.length ?? 0;
  const activeTab: "2d" | "3d" = snapshot && preferredCount === 0 && otherCount > 0
    ? (tab === "2d" ? "3d" : "2d")
    : tab;
  const summary = useMemo(() => mathLabExperimentSummary(content), [content]);

  if (!snapshot) {
    return (
      <div
        className={cn("flex h-full w-full flex-col items-center justify-center gap-1 rounded-md bg-paper px-3 text-center", className)}
        data-testid="math-lab-embed"
        data-toolbar-state="collapsed"
      >
        <FlaskConical className="h-5 w-5 text-ink-400" />
        <span className="text-xs font-medium text-ink-700">{title || "数学实验"}</span>
        <span className="text-[11px] text-ink-400">数学实验内容无效或已损坏</span>
      </div>
    );
  }

  const canSwitch3d = snapshot.geometry3d.objects.length > 0;
  const canSwitch2d = snapshot.geometry2d.objects.length > 0;

  return (
    <div
      className={cn("relative flex h-full w-full flex-col overflow-hidden rounded-md bg-paper", className)}
      style={{ backgroundColor: palette.background }}
      data-testid="math-lab-embed"
      data-toolbar-state={toolbarExpanded ? "expanded" : "collapsed"}
      data-math-lab-tab={activeTab}
      aria-label={title || "数学实验预览"}
    >
      <div className="relative min-h-0 flex-1">
        {activeTab === "3d" ? (
          <GeoCanvas3D
            key={`3d-${viewVersion}`}
            document={snapshot.geometry3d}
            tool="move"
            pendingIds={[]}
            selectedId={null}
            palette={palette}
            showGrid={showGrid}
            readOnly
            fill
            onShowGridChange={setShowGrid}
            onPointPicked={() => undefined}
            onFaceComplete={() => undefined}
            onSelectObject={() => undefined}
            onPointDrag={() => undefined}
          />
        ) : (
          <GeoCanvas2D
            key={`2d-${viewVersion}`}
            document={snapshot.geometry2d}
            tool="move"
            pendingIds={[]}
            selectedId={null}
            palette={palette}
            showGrid={showGrid}
            readOnly
            fill
            onShowGridChange={setShowGrid}
            onToolClick={() => undefined}
            onSelectObject={() => undefined}
            onPointDragStart={() => undefined}
            onPointDrag={() => undefined}
            onPointDragEnd={() => undefined}
          />
        )}
        <div
          className="pointer-events-auto absolute bottom-1.5 left-1.5 flex max-w-[calc(100%-12px)] items-center gap-1 rounded-md border border-ink-100/80 bg-paper/90 px-1.5 py-1 text-[11px] text-ink-600 shadow-sm backdrop-blur"
          data-testid="math-lab-embed-toolbar"
        >
          <FlaskConical className="h-3 w-3 shrink-0 text-gold-700" />
          {toolbarExpanded ? (
            <>
              <span className="max-w-[9rem] truncate font-medium text-ink-800" title={title}>
                {title || "数学实验"}
              </span>
              <button
                type="button"
                aria-label="切换到平面几何"
                aria-pressed={activeTab === "2d"}
                disabled={!canSwitch2d}
                onClick={() => setTab("2d")}
                className={cn(
                  "rounded px-1.5 py-0.5 transition-colors disabled:opacity-40",
                  activeTab === "2d" ? "bg-gold-400 font-semibold text-ink-900" : "hover:bg-mist",
                )}
              >
                平面几何
              </button>
              <button
                type="button"
                aria-label="切换到立体几何"
                aria-pressed={activeTab === "3d"}
                disabled={!canSwitch3d}
                onClick={() => setTab("3d")}
                className={cn(
                  "rounded px-1.5 py-0.5 transition-colors disabled:opacity-40",
                  activeTab === "3d" ? "bg-gold-400 font-semibold text-ink-900" : "hover:bg-mist",
                )}
              >
                立体几何
              </button>
              <button
                type="button"
                aria-label={showGrid ? "隐藏网格" : "显示网格"}
                aria-pressed={showGrid}
                onClick={() => setShowGrid((current) => !current)}
                className="rounded px-1.5 py-0.5 hover:bg-mist"
              >
                网格
              </button>
              <button
                type="button"
                aria-label="重置视图"
                onClick={() => {
                  setShowGrid(true);
                  setViewVersion((current) => current + 1);
                }}
                className="rounded p-0.5 hover:bg-mist"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
              {!presentation && (
                <button
                  type="button"
                  aria-label="折叠工具栏"
                  title="折叠工具栏"
                  onClick={() => setToolbarExpanded(false)}
                  className="rounded p-0.5 hover:bg-mist"
                >
                  <ChevronUp className="h-3 w-3" />
                </button>
              )}
            </>
          ) : (
            <>
              <span className="max-w-[10rem] truncate text-ink-700" title={title || summary}>
                {title || summary}
              </span>
              {!presentation && (
                <button
                  type="button"
                  aria-label="展开工具栏"
                  title="展开工具栏"
                  onClick={() => setToolbarExpanded(true)}
                  className="rounded p-0.5 hover:bg-mist"
                >
                  <ChevronDown className="h-3 w-3" />
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default MathLabEmbedView;
