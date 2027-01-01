import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlaskConical } from "lucide-react";
import {
  addCoordinateAxis2D, addCoordinateAxis3D, labelMathLabGroup, selectCoordinateAxisPoint,
  type CoordinateAxis, type MathLabDimension,
} from "@/lib/math-lab-classroom";
import { addFunction, deleteObject, setObjectVisible } from "@/lib/geometry2d";
import { deleteSolidObject, setSolidVisible } from "@/lib/geometry3d";
import { commitHistory, createHistory, redoHistory, undoHistory, type HistoryState } from "@/lib/geometry-history";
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
import { snapSelection2D } from "@/lib/geometry2d-constraints";

/**
 * 课件 / 课堂中嵌入的数学实验：
 * - 不再显示左下角的操作说明注释，也不显示实验文件名；
 * - 圆锥与线段两个入口由 MathLabEmbedDock 提供，编辑工具跟随当前选中的素材区；
 * - 画布可直接操作：选中对象、拖动自由点、拖动画布平移、滚轮缩放视图；
 * - 所有修改仅保存在本次放映的本地状态中，不会写回素材库，学生端也可安全操作。
 */
export interface MathLabEmbedViewProps {
  content: string;
  title?: string;
  className?: string;
  /** 页面左侧已挂载工具栏时，隐藏画布自带的悬浮控制条，避免重复。 */
  dockMode?: boolean;
  /** 上课页选中素材区后，页面工具弹窗只操作这一会话。 */
  active?: boolean;
  elementId?: string;
  onActivate?: () => void;
  /** 几何编辑保留在本次上课状态中，位置尺寸仍由素材区容器维护。 */
  onElementChange?: (content: string) => void;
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
  active = false,
  elementId,
  onActivate,
  onElementChange,
}: MathLabEmbedViewProps) {
  const appearanceMode = useSettingsStore((state) => state.appearanceMode);
  const palette = useMemo(() => mathLabPalette(appearanceMode), [appearanceMode]);
  const snapshot = useMemo(() => resolveSnapshot(content), [content]);
  const [sessionId] = useState(() => genId("math-lab-embed"));
  const [mountOrder] = useState(() => nextMathLabEmbedMountOrder());
  const [tab, setTab] = useState<"2d" | "3d">(snapshot?.tab ?? "2d");
  const [history2d, setHistory2d] = useState<HistoryState<GeoDocument>>(() => createHistory(snapshot?.geometry2d ?? EMPTY_2D));
  const [history3d, setHistory3d] = useState<HistoryState<SolidDocument>>(() => createHistory(snapshot?.geometry3d ?? EMPTY_3D));
  const document2d = history2d.present;
  const document3d = history3d.present;
  const setDocument2d = useCallback((next: GeoDocument) => setHistory2d((current) => commitHistory(current, next)), []);
  const setDocument3d = useCallback((next: SolidDocument) => setHistory3d((current) => commitHistory(current, next)), []);
  const [tool2d, setTool2d] = useState<Tool2D>("move");
  const [tool3d, setTool3d] = useState<Tool3D>("move");
  const [activeAxis, setActiveAxis] = useState<{ dimension: MathLabDimension; axis: CoordinateAxis } | null>(null);
  const [pending2d, setPending2d] = useState<string[]>([]);
  const [pending3d, setPending3d] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected2dIds, setSelected2dIds] = useState<string[]>([]);
  const [showGrid, setShowGrid] = useState(true);
  const [showAxes, setShowAxes] = useState(true);
  const [hint, setHint] = useState("");
  const [viewVersion, setViewVersion] = useState(0);
  const dragBaseRef = useRef<GeoDocument | null>(null);
  const dragBase3dRef = useRef<SolidDocument | null>(null);
  const contentRef = useRef(content);
  const editingRef = useRef(false);
  const originalSnapshotRef = useRef(snapshot);
  const canvas2dRef = useRef<GeoCanvas2DHandle>(null);
  const canvas3dRef = useRef<GeoCanvas3DHandle>(null);

  // 切换到另一个实验内容（例如编辑器中改选元素）时重置本地状态与视图。
  useEffect(() => {
    if (contentRef.current === content) return;
    contentRef.current = content;
    if (!snapshot) return;
    if (editingRef.current) return;
    originalSnapshotRef.current = snapshot;
    setTab(snapshot.tab);
    setHistory2d(createHistory(snapshot.geometry2d));
    setHistory3d(createHistory(snapshot.geometry3d));
    setSelectedId(null);
    setSelected2dIds([]);
    setShowGrid(true);
    setShowAxes(true);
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

  useEffect(() => {
    if (!onElementChange || !editingRef.current) return;
    const currentContent = JSON.stringify({ version: 1, kind: "mathLab", tab: activeTab, geometry2d: document2d, geometry3d: document3d });
    if (currentContent === contentRef.current) return;
    contentRef.current = currentContent;
    onElementChange(currentContent);
  }, [activeTab, content, document2d, document3d, onElementChange]);

  const resetExperiment = useCallback(() => {
    const original = originalSnapshotRef.current;
    if (!original) return;
    editingRef.current = true;
    setActiveAxis(null);
    setHistory2d(createHistory(original.geometry2d));
    setHistory3d(createHistory(original.geometry3d));
    setSelectedId(null);
    setSelected2dIds([]);
    setShowGrid(true);
    setShowAxes(true);
    setPending2d([]);
    setPending3d([]);
    setHint("");
    setViewVersion((current) => current + 1);
  }, []);

  const handlePointDragStart = useCallback(() => {
    dragBaseRef.current = document2d;
  }, [document2d]);

  const handlePointDrag = useCallback((id: string, world: Vec2) => {
    const base = dragBaseRef.current ?? document2d;
    editingRef.current = true;
    setHistory2d((current) => ({ ...current, present: movePoint(base, id, world) }));
  }, [document2d]);

  const handlePointDragEnd = useCallback(() => {
    const base = dragBaseRef.current;
    dragBaseRef.current = null;
    if (base) setHistory2d((current) => ({ past: [...current.past, base], present: current.present, future: [] }));
  }, []);

  const selectObject2d = useCallback((objectId: string | null) => {
    if (!objectId) {
      setSelectedId(null);
      setSelected2dIds([]);
      return;
    }
    const next = selected2dIds.includes(objectId) ? selected2dIds.filter((id) => id !== objectId) : [...selected2dIds, objectId];
    setSelected2dIds(next);
    setSelectedId(next.at(-1) ?? null);
  }, [selected2dIds]);

  const snap2d = useCallback(() => {
    setActiveAxis(null);
    const ids = selected2dIds.length > 0 ? selected2dIds : selectedId ? [selectedId] : [];
    const snapped = snapSelection2D(document2d, ids);
    if (!snapped) {
      setHint("吸附需要多个点，或点与一条线/圆锥曲线；请检查曲线是否依赖待合并点");
      return;
    }
    editingRef.current = true;
    setDocument2d(snapped.document);
    setSelectedId(snapped.id);
    setSelected2dIds([snapped.id]);
    setPending2d([]);
    setTool2d("move");
    setHint(snapped.targetId
      ? `已合并 ${snapped.mergedPointCount} 个点并形成持久曲线约束，关联对象已同步`
      : `已将 ${snapped.mergedPointCount} 个点合并为一个点，关联对象已同步`);
  }, [document2d, selected2dIds, selectedId, setDocument2d]);

  const handleToolClick2d = useCallback((payload: GeoCanvas2DClickPayload) => {
    if (activeAxis?.dimension === "2d" && (payload.objectId === "coordinate-axis-x" || payload.objectId === "coordinate-axis-y")) {
      setHint("原坐标系的 x/y 轴已可选中、取点和吸附；新建轴请先选择两个已有点");
      return;
    }
    if (activeAxis?.dimension === "2d" && activeAxis.axis !== "z") {
      const progress = selectCoordinateAxisPoint(pending2d, payload.pointId, activeAxis.axis);
      setPending2d(progress.pendingIds);
      setSelectedId(progress.selectedId);
      setSelected2dIds([]);
      setHint(progress.message);
      if (progress.pointIds) {
        const created = addCoordinateAxis2D(document2d, activeAxis.axis, ...progress.pointIds);
        if (created) {
          editingRef.current = true;
          setDocument2d(created.document);
          setSelectedId(created.id);
          setSelected2dIds([]);
        }
      }
      return;
    }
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
    setSelected2dIds([]);
    setHint(result.message || TOOL2D_HINTS[tool2d]);
    if (result.changed) { editingRef.current = true; setDocument2d(result.document); }
  }, [activeAxis, document2d, pending2d, selectedId, setDocument2d, tool2d]);

  const handlePointPicked3d = useCallback((payload: Canvas3DClickPayload) => {
    if (activeAxis?.dimension === "3d") {
      const progress = selectCoordinateAxisPoint(pending3d, payload.pointId, activeAxis.axis);
      setPending3d(progress.pendingIds);
      setSelectedId(progress.selectedId);
      setSelected2dIds([]);
      setHint(progress.message);
      if (progress.pointIds) {
        const created = addCoordinateAxis3D(document3d, activeAxis.axis, ...progress.pointIds);
        if (created) {
          editingRef.current = true;
          setDocument3d(created.document);
          setSelectedId(created.id);
          setSelected2dIds([]);
        }
      }
      return;
    }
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
    setSelected2dIds([]);
    setHint(result.message || TOOL3D_HINTS[tool3d]);
    if (result.changed) {
      editingRef.current = true;
      const groupIndex = title?.startsWith("立体展示区 ") ? [...title.slice(6)].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0) - 1 : -1;
      setDocument3d(groupIndex >= 0 ? labelMathLabGroup(result.document, groupIndex) : result.document);
    }
  }, [activeAxis, document3d, pending3d, selectedId, setDocument3d, title, tool3d]);

  const handlePointDrag3d = useCallback((next: SolidDocument, base: SolidDocument) => {
    if (!dragBase3dRef.current) dragBase3dRef.current = base;
    editingRef.current = true;
    setHistory3d((current) => ({ ...current, present: next }));
  }, []);

  const selectTool2d = useCallback((tool: Tool2D) => {
    if (tool === "snap") {
      snap2d();
      return;
    }
    setActiveAxis(null);
    setTool2d(tool);
    setPending2d([]);
    setHint(TOOL2D_HINTS[tool]);
  }, [snap2d]);

  const selectTool3d = useCallback((tool: Tool3D) => {
    setActiveAxis(null);
    setTool3d(tool);
    setPending3d([]);
    setHint(TOOL3D_HINTS[tool]);
  }, []);

  const switchTab = useCallback((next: "2d" | "3d") => {
    setActiveAxis(null);
    setTab(next);
    setSelectedId(null);
    setSelected2dIds([]);
    setPending2d([]);
    setPending3d([]);
    setHint("");
  }, []);

  const handlePointDragEnd3d = useCallback(() => {
    const base = dragBase3dRef.current;
    dragBase3dRef.current = null;
    if (base) setHistory3d((current) => ({ past: [...current.past, base], present: current.present, future: [] }));
  }, []);

  useEffect(() => {
    window.addEventListener("pointerup", handlePointDragEnd3d);
    return () => window.removeEventListener("pointerup", handlePointDragEnd3d);
  }, [handlePointDragEnd3d]);

  const finishPending = useCallback(() => {
    if (activeTab === "3d") {
      const result = tool3d === "volume"
        ? finishVolume3D(document3d, pending3d)
        : finishFace3D(document3d, pending3d);
      setPending3d(result.pendingIds);
      setSelectedId(result.selectedId);
      setSelected2dIds([]);
      setHint(result.message || "已完成");
      if (result.changed) { editingRef.current = true; setDocument3d(result.document); }
      return;
    }
    const result = finishPolygon2D(document2d, pending2d);
    setPending2d(result.pendingIds);
    setSelectedId(result.selectedId);
    setSelected2dIds([]);
    setHint(result.message || "已创建多边形");
    if (result.changed) { editingRef.current = true; setDocument2d(result.document); }
  }, [activeTab, document2d, document3d, pending2d, pending3d, setDocument2d, setDocument3d, tool3d]);

  const insertModel = useCallback((id: MathModelId) => {
    editingRef.current = true;
    setActiveAxis(null);
    const created = buildMathModel(id, document3d);
    const groupIndex = title?.startsWith("立体展示区 ") ? [...title.slice(6)].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0) - 1 : -1;
    setDocument3d(groupIndex >= 0 ? labelMathLabGroup(created.document, groupIndex) : created.document);
    setTab("3d");
    setPending3d([]);
    setSelectedId(created.pointIds[0] || null);
    setSelected2dIds([]);
    setHint("已插入立体模型，可拖动顶点变形");
  }, [document3d, setDocument3d, title]);

  const addExpression = useCallback((expression: string) => {
    try {
      editingRef.current = true;
      const added = addFunction(document2d, expression);
      setDocument2d(added.document); setTab("2d"); setSelectedId(added.id); setSelected2dIds([]); setHint("已绘制函数图像");
      return true;
    } catch (cause) {
      setHint(cause instanceof Error ? cause.message : "函数表达式无效");
      return false;
    }
  }, [document2d, setDocument2d]);

  const selectAxis = useCallback((axis: CoordinateAxis, dimension: MathLabDimension = "3d") => {
    if (dimension === "2d" && axis === "z") return;
    setActiveAxis({ dimension, axis });
    if (dimension === "2d") setTool2d("point");
    setTab(dimension);
    setSelectedId(null);
    setSelected2dIds([]);
    setPending2d([]);
    setPending3d([]);
    setHint(`请依次选取两个已有点作为 ${axis} 轴的起点和方向点`);
  }, []);

  const undo = useCallback(() => {
    editingRef.current = true;
    if (activeTab === "3d") setHistory3d(undoHistory);
    else setHistory2d(undoHistory);
    setPending2d([]); setPending3d([]); setSelected2dIds([]);
  }, [activeTab]);
  const redo = useCallback(() => {
    editingRef.current = true;
    if (activeTab === "3d") setHistory3d(redoHistory);
    else setHistory2d(redoHistory);
    setPending2d([]); setPending3d([]); setSelected2dIds([]);
  }, [activeTab]);
  const clear = useCallback(() => {
    editingRef.current = true;
    if (activeTab === "3d") setDocument3d(EMPTY_3D); else setDocument2d(EMPTY_2D);
    setPending2d([]); setPending3d([]); setSelected2dIds([]);
  }, [activeTab, setDocument2d, setDocument3d]);
  const toggleSelectedVisible = useCallback(() => {
    if (!selectedId) return;
    editingRef.current = true;
    if (activeTab === "3d") {
      const object = document3d.objects.find((item) => item.id === selectedId);
      if (object) setDocument3d(setSolidVisible(document3d, selectedId, !object.visible));
    } else {
      const object = document2d.objects.find((item) => item.id === selectedId);
      if (object) setDocument2d(setObjectVisible(document2d, selectedId, !object.visible));
    }
  }, [activeTab, document2d, document3d, selectedId, setDocument2d, setDocument3d]);
  const deleteSelected = useCallback(() => {
    if (!selectedId) return;
    editingRef.current = true;
    if (activeTab === "3d") setDocument3d(deleteSolidObject(document3d, selectedId));
    else setDocument2d(deleteObject(document2d, selectedId));
    setSelectedId(null);
    setSelected2dIds([]);
    setPending2d([]);
    setPending3d([]);
  }, [activeTab, document2d, document3d, selectedId, setDocument2d, setDocument3d]);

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
  const selectSession = useMathLabEmbedStore((state) => state.selectSession);

  const pendingCount = activeTab === "3d" ? pending3d.length : pending2d.length;
  const canFinish = activeTab === "3d"
    ? (tool3d === "face" && pending3d.length >= 3) || (tool3d === "volume" && pending3d.length >= 4)
    : tool2d === "polygon" && pending2d.length >= 3;
  const finishLabel = activeTab === "3d"
    ? (tool3d === "volume" ? "计算体积" : "完成面")
    : "完成多边形";

  useEffect(() => {
    if (!snapshot || (onActivate && !active)) {
      if (onActivate && !active) unregister(sessionId);
      return;
    }
    register({
      id: sessionId,
      title,
      mountOrder,
      tab: activeTab,
      tool2d,
      tool3d,
      activeAxis: activeAxis?.dimension === activeTab ? activeAxis.axis : null,
      pendingCount,
      canFinish,
      finishLabel,
      showGrid,
      showAxes,
      objectCount: activeTab === "3d" ? document3d.objects.length : document2d.objects.length,
      selectedObjectLabel: (activeTab === "3d" ? document3d.objects : document2d.objects).find((item) => item.id === selectedId)?.label ?? "",
      selectedObjectVisible: (activeTab === "3d" ? document3d.objects : document2d.objects).find((item) => item.id === selectedId)?.visible ?? true,
      selectedCount: activeTab === "2d" ? selected2dIds.length : selectedId ? 1 : 0,
      canUndo: activeTab === "3d" ? history3d.past.length > 0 : history2d.past.length > 0,
      canRedo: activeTab === "3d" ? history3d.future.length > 0 : history2d.future.length > 0,
      hint,
      actions: {
        selectTool2d,
        snap2d,
        selectTool3d,
        switchTab,
        zoomIn,
        zoomOut,
        resetView,
        toggleGrid: () => setShowGrid((current) => !current),
        toggleAxes: () => setShowAxes((current) => !current),
        resetExperiment,
        finishPending,
        insertModel,
        addExpression,
        selectAxis,
        undo,
        redo,
        clear,
        toggleSelectedVisible,
        deleteSelected,
      },
    });
  }, [
    active,
    activeAxis,
    activeTab,
    addExpression,
    canFinish,
    clear,
    deleteSelected,
    document2d,
    document3d,
    history2d.future.length,
    history2d.past.length,
    history3d.future.length,
    history3d.past.length,
    finishLabel,
    finishPending,
    hint,
    insertModel,
    mountOrder,
    onActivate,
    pendingCount,
    register,
    redo,
    resetExperiment,
    resetView,
    selectTool2d,
    selectTool3d,
    sessionId,
    selectAxis,
    selectedId,
    selected2dIds,
    snap2d,
    selectObject2d,
    showGrid,
    showAxes,
    snapshot,
    switchTab,
    unregister,
    tool2d,
    title,
    toggleSelectedVisible,
    tool3d,
    undo,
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
      data-selected-ids={activeTab === "2d" ? selected2dIds.join(",") : selectedId ?? ""}
      data-active-tool={activeAxis?.dimension === activeTab ? `axis-${activeAxis.axis}` : activeTab === "3d" ? tool3d : tool2d}
      aria-label={title || "数学实验"}
      data-active-session={active ? "true" : "false"}
      data-show-axes={String(showAxes)}
      onPointerDownCapture={() => { onActivate?.(); selectSession(sessionId); }}
      onFocusCapture={() => { onActivate?.(); selectSession(sessionId); }}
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
            showAxes={showAxes}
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
            selectedIds={selected2dIds}
            palette={palette}
            showGrid={showGrid}
            showAxes={showAxes}
            fill
            hideControls={dockMode}
            hideHint
            onShowGridChange={setShowGrid}
            onToolClick={handleToolClick2d}
            onSelectObject={selectObject2d}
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
