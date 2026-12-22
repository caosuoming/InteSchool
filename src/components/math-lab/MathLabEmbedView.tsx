import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, FlaskConical, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settings";
import { mathLabPalette } from "./palette";
import { GeoCanvas2D } from "./GeoCanvas2D";
import { GeoCanvas3D } from "./GeoCanvas3D";
import { movePoint, type GeoDocument, type Vec2 } from "@/lib/geometry2d";
import type { SolidDocument } from "@/lib/geometry3d";
import {
  parseMathLabExperiment,
  type MathLabExperimentSnapshot,
} from "@/lib/math-lab-material";

/**
 * 课件 / 课堂中嵌入的数学实验：
 * - 左下角只保留可展开/收起的小工具栏，不显示实验文件名；
 * - 画布可直接操作：选中对象、拖动自由点、拖动画布平移、滚轮或按钮缩放视图；
 * - 所有修改仅保存在本次放映的本地状态中，不会写回素材库，学生端也可安全操作。
 */
export interface MathLabEmbedViewProps {
  content: string;
  title?: string;
  className?: string;
}

const EMPTY_2D: GeoDocument = { objects: [] };
const EMPTY_3D: SolidDocument = { objects: [] };

function resolveSnapshot(content: string): MathLabExperimentSnapshot | null {
  return parseMathLabExperiment(content);
}

export function MathLabEmbedView({
  content,
  title,
  className,
}: MathLabEmbedViewProps) {
  const appearanceMode = useSettingsStore((state) => state.appearanceMode);
  const palette = useMemo(() => mathLabPalette(appearanceMode), [appearanceMode]);
  const snapshot = useMemo(() => resolveSnapshot(content), [content]);
  const [tab, setTab] = useState<"2d" | "3d">(snapshot?.tab ?? "2d");
  const [document2d, setDocument2d] = useState<GeoDocument>(() => snapshot?.geometry2d ?? EMPTY_2D);
  const [document3d, setDocument3d] = useState<SolidDocument>(() => snapshot?.geometry3d ?? EMPTY_3D);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showGrid, setShowGrid] = useState(true);
  const [toolbarExpanded, setToolbarExpanded] = useState(false);
  const [viewVersion, setViewVersion] = useState(0);
  const dragBaseRef = useRef<GeoDocument | null>(null);
  const contentRef = useRef(content);

  // 切换到另一个实验内容（例如编辑器中改选元素）时重置本地状态与视图。
  useEffect(() => {
    if (contentRef.current === content) return;
    contentRef.current = content;
    if (!snapshot) return;
    setTab(snapshot.tab);
    setDocument2d(snapshot.geometry2d);
    setDocument3d(snapshot.geometry3d);
    setSelectedId(null);
    setShowGrid(true);
    setViewVersion((current) => current + 1);
  }, [content, snapshot]);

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

  const preferredCount = tab === "2d" ? document2d.objects.length : document3d.objects.length;
  const otherCount = tab === "2d" ? document3d.objects.length : document2d.objects.length;
  const activeTab: "2d" | "3d" = preferredCount === 0 && otherCount > 0
    ? (tab === "2d" ? "3d" : "2d")
    : tab;
  const canSwitch3d = document3d.objects.length > 0;
  const canSwitch2d = document2d.objects.length > 0;

  const handlePointDragStart = () => {
    dragBaseRef.current = document2d;
  };

  const handlePointDrag = (id: string, world: Vec2) => {
    const base = dragBaseRef.current ?? document2d;
    setDocument2d(movePoint(base, id, world));
  };

  const handlePointDragEnd = () => {
    dragBaseRef.current = null;
  };

  const resetExperiment = () => {
    setDocument2d(snapshot.geometry2d);
    setDocument3d(snapshot.geometry3d);
    setSelectedId(null);
    setShowGrid(true);
    setViewVersion((current) => current + 1);
  };

  return (
    <div
      className={cn("relative flex h-full w-full flex-col overflow-hidden rounded-md bg-paper", className)}
      style={{ backgroundColor: palette.background }}
      data-testid="math-lab-embed"
      data-toolbar-state={toolbarExpanded ? "expanded" : "collapsed"}
      data-math-lab-tab={activeTab}
      data-selected-id={selectedId ?? ""}
      aria-label={title || "数学实验"}
    >
      <div className="relative min-h-0 flex-1">
        {activeTab === "3d" ? (
          <GeoCanvas3D
            key={`3d-${viewVersion}`}
            document={document3d}
            tool="move"
            pendingIds={[]}
            selectedId={selectedId}
            palette={palette}
            showGrid={showGrid}
            fill
            onShowGridChange={setShowGrid}
            onPointPicked={() => undefined}
            onFaceComplete={() => undefined}
            onSelectObject={setSelectedId}
            onPointDrag={(next) => setDocument3d(next)}
          />
        ) : (
          <GeoCanvas2D
            key={`2d-${viewVersion}`}
            document={document2d}
            tool="move"
            pendingIds={[]}
            selectedId={selectedId}
            palette={palette}
            showGrid={showGrid}
            fill
            onShowGridChange={setShowGrid}
            onToolClick={() => undefined}
            onSelectObject={setSelectedId}
            onPointDragStart={handlePointDragStart}
            onPointDrag={handlePointDrag}
            onPointDragEnd={handlePointDragEnd}
          />
        )}
        <div
          className="pointer-events-auto absolute bottom-1.5 left-1.5 flex max-w-[calc(100%-12px)] items-center gap-0.5 rounded-md border border-ink-100/80 bg-paper/90 px-1 py-1 text-[11px] text-ink-600 shadow-sm backdrop-blur"
          data-testid="math-lab-embed-toolbar"
        >
          {toolbarExpanded ? (
            <>
              <button
                type="button"
                aria-label="折叠工具栏"
                title="折叠工具栏"
                onClick={() => setToolbarExpanded(false)}
                className="rounded p-0.5 hover:bg-mist"
              >
                <ChevronLeft className="h-3 w-3" />
              </button>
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
                aria-label="重置实验"
                title="恢复初始图形"
                onClick={resetExperiment}
                className="rounded p-0.5 hover:bg-mist"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </>
          ) : (
            <button
              type="button"
              aria-label="展开工具栏"
              title="展开工具栏"
              onClick={() => setToolbarExpanded(true)}
              className="flex items-center gap-0.5 rounded px-0.5 py-0.5 hover:bg-mist"
            >
              <FlaskConical className="h-3 w-3 shrink-0 text-gold-700" />
              <ChevronRight className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default MathLabEmbedView;
