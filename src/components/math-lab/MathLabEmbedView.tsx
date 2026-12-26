import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settings";
import { nextMathLabEmbedMountOrder, useMathLabEmbedStore } from "@/stores/mathLabEmbed";
import { mathLabPalette } from "./palette";
import { GeoCanvas2D, type GeoCanvas2DClickPayload, type GeoCanvas2DHandle } from "./GeoCanvas2D";
import { GeoCanvas3D, type Canvas3DClickPayload, type GeoCanvas3DHandle } from "./GeoCanvas3D";
import { movePoint, type GeoDocument, type Vec2 } from "@/lib/geometry2d";
import type { SolidDocument } from "@/lib/geometry3d";
import {
  apply2DToolClick,
  finishPolygon2D,
  TOOL2D_HINTS,
  type Tool2D,
} from "@/lib/geometry2d-tools";
import {
  apply3DToolClick,
  finishFace3D,
  finishVolume3D,
  TOOL3D_HINTS,
  type Tool3D,
} from "@/lib/geometry3d-tools";
import { buildMathModel, type MathModelId } from "@/lib/math-lab-models";
import {
  parseMathLabExperiment,
  type MathLabExperimentSnapshot,
} from "@/lib/math-lab-material";
import { genId } from "@/lib/service-utils";

/**
 * 课件 / 课堂中嵌入的数学实验：
 * - 不再显示左下角的操作说明注释，也不显示实验文件名；
 * - 画图工具栏由页面左侧的 MathLabEmbedDock 统一提供（平面几何 + 立体几何），折叠在整个上课页面的左侧，
 *   按钮尺寸固定，不随画布缩放变化；显示不下时可通过上下按钮滚动；
 * - 画布可直接操作：选中对象、拖动自由点、拖动画布平移、滚轮缩放视图；
 * - 所有修改仅保存在本次放映的本地状态中，不会写回素材库，学生端也可安全操作。
 */
export interface MathLabEmbedViewProps {
  content: string;
  title?: string;
  className?: string;
  /** 页面左侧已挂载工具栏时，隐藏画布自带的悬浮控制条，避免重复。 */
  dockMode?: boolean;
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
  dockMode = false,
}: MathLabEmbedViewProps) {
  const appearanceMode = useSettingsStore((state) => state.appearanceMode);
  const palette = useMemo(() => mathLabPalette(appearanceMode), [appearanceMode]);
  const snapshot = useMemo(() => resolveSnapshot(content), [content]);
  const [sessionId] = useState(() => genId("math-lab-embed"));
  const [mountOrder] = useState(() => nextMathLabEmbedMountOrder());
  const [tab, setTab] = useState<"2d" | "3d">(snapshot?.tab ?? "2d");
  const [document2d, setDocument2d] = useState<GeoDocument>(() => snapshot?.geometry2d ?? EMPTY_2D);
  const [document3d, setDocument3d] = useState<SolidDocument>(() => snapshot?.geometry3d ?? EMPTY_3D);
  const [tool2d, setTool2d] = useState<Tool2D>("move");
  const [tool3d, setTool3d] = useState<Tool3D>("move");
  const [pending2d, setPending2d] = useState<string[]>([]);
  const [pending3d, setPending3d] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showGrid, setShowGrid] = useState(true);
  const [hint, setHint] = useState("");
  const [viewVersion, setViewVersion] = useState(0);
  const dragBaseRef = useRef<GeoDocument | null>(null);
  const dragBase3dRef = useRef<SolidDocument | null>(null);
  const contentRef = useRef(content);
  const canvas2dRef = useRef<GeoCanvas2DHandle>(null);
  const canvas3dRef = useRef<GeoCanvas3DHandle>(null);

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
    setPending2d([]);
    setPending3d([]);
    setHint("");
    setViewVersion((current) => current + 1);
  }, [content, snapshot]);

  const preferredCount = tab === "2d" ? document2d.objects.length : document3d.objects.length;
  const otherCount = tab === "2d" ? document3d.objects.length : document2d.objects.length;
  const activeTab: "2d" | "3d" = preferredCount === 0 && otherCount > 0
    ? (tab === "2d" ? "3d" : "2d")
    : tab;

  const resetExperiment = useCallback(() => {
    if (!snapshot) return;
    setDocument2d(snapshot.geometry2d);
    setDocument3d(snapshot.geometry3d);
    setSelectedId(null);
    setShowGrid(true);
    setPending2d([]);
    setPending3d([]);
    setHint("");
    setViewVersion((current) => current + 1);
  }, [snapshot]);

  const handlePointDragStart = useCallback(() => {
    dragBaseRef.current = document2d;
  }, [document2d]);

  const handlePointDrag = useCallback((id: string, world: Vec2) => {
    const base = dragBaseRef.current ?? document2d;
    setDocument2d(movePoint(base, id, world));
  }, [document2d]);

  const handlePointDragEnd = useCallback(() => {
    dragBaseRef.current = null;
  }, []);

  const handleToolClick2d = useCallback((payload: GeoCanvas2DClickPayload) => {
    const result = apply2DToolClick({
      document: document2d,
      tool: tool2d,
      world: payload.world,
      screen: payload.screen,
      transform: payload.transform,
      viewport: payload.viewport,
      pendingIds: pending2d,
      hitId: payload.hitId,
      pointId: payload.pointId,
      objectId: payload.objectId,
      selectedId,
    });
    setPending2d(result.pendingIds);
    setSelectedId(result.selectedId);
    setHint(result.message || TOOL2D_HINTS[tool2d]);
    if (result.changed) setDocument2d(result.document);
  }, [document2d, pending2d, selectedId, tool2d]);

  const handlePointPicked3d = useCallback((payload: Canvas3DClickPayload) => {
    const result = apply3DToolClick({
      document: document3d,
      tool: tool3d,
      pendingIds: pending3d,
      pointId: payload.pointId,
      objectId: payload.objectId,
      selectedId,
      world: payload.world,
    });
    setPending3d(result.pendingIds);
    setSelectedId(result.selectedId);
    setHint(result.message || TOOL3D_HINTS[tool3d]);
    if (result.changed) setDocument3d(result.document);
  }, [document3d, pending3d, selectedId, tool3d]);

  const handlePointDrag3d = useCallback((next: SolidDocument, base: SolidDocument) => {
    if (!dragBase3dRef.current) dragBase3dRef.current = base;
    setDocument3d(next);
  }, []);

  const selectTool2d = useCallback((tool: Tool2D) => {
    setTool2d(tool);
    setPending2d([]);
    setHint(TOOL2D_HINTS[tool]);
  }, []);

  const selectTool3d = useCallback((tool: Tool3D) => {
    setTool3d(tool);
    setPending3d([]);
    setHint(TOOL3D_HINTS[tool]);
  }, []);

  const switchTab = useCallback((next: "2d" | "3d") => {
    setTab(next);
    setSelectedId(null);
    setPending2d([]);
    setPending3d([]);
    setHint("");
  }, []);

  const finishPending = useCallback(() => {
    if (activeTab === "3d") {
      const result = tool3d === "volume"
        ? finishVolume3D(document3d, pending3d)
        : finishFace3D(document3d, pending3d);
      setPending3d(result.pendingIds);
      setSelectedId(result.selectedId);
      setHint(result.message || "已完成");
      if (result.changed) setDocument3d(result.document);
      return;
    }
    const result = finishPolygon2D(document2d, pending2d);
    setPending2d(result.pendingIds);
    setSelectedId(result.selectedId);
    setHint(result.message || "已创建多边形");
    if (result.changed) setDocument2d(result.document);
  }, [activeTab, document2d, document3d, pending2d, pending3d, tool3d]);

  const insertModel = useCallback((id: MathModelId) => {
    const created = buildMathModel(id, document3d);
    setDocument3d(created.document);
    setTab("3d");
    setPending3d([]);
    setSelectedId(created.pointIds[0] || null);
    setHint("已插入立体模型，可拖动顶点变形");
  }, [document3d]);

  const zoomIn = useCallback(() => {
    if (activeTab === "3d") canvas3dRef.current?.zoomIn();
    else canvas2dRef.current?.zoomIn();
  }, [activeTab]);

  const zoomOut = useCallback(() => {
    if (activeTab === "3d") canvas3dRef.current?.zoomOut();
    else canvas2dRef.current?.zoomOut();
  }, [activeTab]);

  const resetView = useCallback(() => {
    if (activeTab === "3d") canvas3dRef.current?.resetView();
    else canvas2dRef.current?.resetView();
  }, [activeTab]);

  const register = useMathLabEmbedStore((state) => state.register);
  const unregister = useMathLabEmbedStore((state) => state.unregister);

  const pendingCount = activeTab === "3d" ? pending3d.length : pending2d.length;
  const canFinish = activeTab === "3d"
    ? (tool3d === "face" && pending3d.length >= 3) || (tool3d === "volume" && pending3d.length >= 4)
    : tool2d === "polygon" && pending2d.length >= 3;
  const finishLabel = activeTab === "3d"
    ? (tool3d === "volume" ? "计算体积" : "完成面")
    : "完成多边形";

  useEffect(() => {
    if (!snapshot) return;
    register({
      id: sessionId,
      mountOrder,
      tab: activeTab,
      tool2d,
      tool3d,
      pendingCount,
      canFinish,
      finishLabel,
      showGrid,
      objectCount: activeTab === "3d" ? document3d.objects.length : document2d.objects.length,
      hint,
      actions: {
        selectTool2d,
        selectTool3d,
        switchTab,
        zoomIn,
        zoomOut,
        resetView,
        toggleGrid: () => setShowGrid((current) => !current),
        resetExperiment,
        finishPending,
        insertModel,
      },
    });
  }, [
    activeTab,
    canFinish,
    document2d.objects.length,
    document3d.objects.length,
    finishLabel,
    finishPending,
    hint,
    insertModel,
    mountOrder,
    pendingCount,
    register,
    resetExperiment,
    resetView,
    selectTool2d,
    selectTool3d,
    sessionId,
    showGrid,
    snapshot,
    switchTab,
    tool2d,
    tool3d,
    zoomIn,
    zoomOut,
  ]);

  useEffect(() => () => unregister(sessionId), [sessionId, unregister]);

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

  return (
    <div
      className={cn("relative flex h-full w-full flex-col overflow-hidden rounded-md bg-paper", className)}
      style={{ backgroundColor: palette.background }}
      data-testid="math-lab-embed"
      data-toolbar-state="collapsed"
      data-math-lab-tab={activeTab}
      data-selected-id={selectedId ?? ""}
      data-active-tool={activeTab === "3d" ? tool3d : tool2d}
      aria-label={title || "数学实验"}
    >
      <div className="relative min-h-0 flex-1">
        {activeTab === "3d" ? (
          <GeoCanvas3D
            ref={canvas3dRef}
            key={`3d-${viewVersion}`}
            document={document3d}
            tool={tool3d}
            pendingIds={pending3d}
            selectedId={selectedId}
            palette={palette}
            showGrid={showGrid}
            fill
            hideControls={dockMode}
            hideHint
            onShowGridChange={setShowGrid}
            onPointPicked={handlePointPicked3d}
            onFaceComplete={() => finishPending()}
            onSelectObject={setSelectedId}
            onPointDrag={handlePointDrag3d}
          />
        ) : (
          <GeoCanvas2D
            ref={canvas2dRef}
            key={`2d-${viewVersion}`}
            document={document2d}
            tool={tool2d}
            pendingIds={pending2d}
            selectedId={selectedId}
            palette={palette}
            showGrid={showGrid}
            fill
            hideControls={dockMode}
            hideHint
            onShowGridChange={setShowGrid}
            onToolClick={handleToolClick2d}
            onSelectObject={setSelectedId}
            onPointDragStart={handlePointDragStart}
            onPointDrag={handlePointDrag}
            onPointDragEnd={handlePointDragEnd}
          />
        )}
      </div>
    </div>
  );
}

export default MathLabEmbedView;
