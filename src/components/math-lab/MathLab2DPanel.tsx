import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
} from "react";
import {
  Eye,
  EyeOff,
  Magnet,
  Plus,
  Trash2,
  Waypoints,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { toast } from "@/stores/ui";
import { cn } from "@/lib/utils";
import {
  addFunction,
  deleteObject,
  isArc,
  isCircle,
  isConic,
  isLinear,
  isPoint,
  isPolygon,
  movePoint,
  objectValue,
  renameObject,
  setObjectStyle,
  setObjectVisible,
  type GeoDocument,
  type GeoObject,
  type Vec2,
} from "@/lib/geometry2d";
import type { GeoStyleKind, GeoStylePatch } from "@/lib/geometry-style";
import type { MathLabFullscreenBinding } from "@/hooks/useMathLabFullscreen";
import type {
  MathLabPanelHandle,
  MathLabPanelHistoryState,
} from "./MathLabPanelHandle";
import { MathLabPropertiesPanel } from "./MathLabPropertiesPanel";
import { MathLabToolBar } from "./MathLabToolBar";
import {
  TOOL2D_HINTS,
  TOOL2D_LABELS,
  apply2DToolClick,
  finishPolygon2D,
  type Tool2D,
} from "@/lib/geometry2d-tools";
import {
  commitHistory,
  createHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
} from "@/lib/geometry-history";
import { formatNumber } from "@/lib/expression";
import type { AppearanceMode } from "@/stores/settings";
import type { ReactNode } from "react";
import { GeoCanvas2D, geometryExpressionHint, type GeoCanvas2DClickPayload, type GeoCanvas2DHandle } from "./GeoCanvas2D";
import { conicLatex2D } from "@/lib/geometry2d-extended";
import { MathHtml } from "@/components/ui/MathHtml";
import type { MathLabViewAction } from "./MathLabToolCatalog";
import { mathLabPalette } from "./palette";
import { snapSelection2D } from "@/lib/geometry2d-constraints";

const TOOL_LABELS: Record<Tool2D, string> = TOOL2D_LABELS;
const EMPTY_DOCUMENT: GeoDocument = { objects: [] };

function formatObjectValue(document: GeoDocument, object: GeoObject): string {
  const info = objectValue(document, object);
  if (isPoint(object)) {
    return info.definition;
  }
  if (info.value === null) return info.definition;
  if (object.type === "angle") return `${formatNumber(info.value, 1)}°`;
  if (object.type === "slope") return `斜率 ${formatNumber(info.value ?? 0, 2)}`;
  if (numberKind(object)) return `${formatNumber(info.value, 2)} ${info.unit}`;
  return info.definition;
}

function numberKind(object: GeoObject): boolean {
  return object.type === "length" || object.type === "area" || object.type === "slope" || object.type === "arc" || object.type === "circle"
    || object.type === "segment" || object.type === "polygon";
}

function objectStyleKind(object: GeoObject): GeoStyleKind {
  if (isPoint(object)) return "point";
  if (isLinear(object)) return "linear";
  if (isArc(object)) return "circle";
  if (isConic(object)) return "function";
  if (isCircle(object)) return "circle";
  if (isPolygon(object)) return "polygon";
  if (object.type === "function") return "function";
  return "measure";
}

function objectKindLabel(object: GeoObject): string {
  if (isPoint(object)) return object.kind === "free" ? "自由点" : object.kind === "on-curve" ? "曲线上的点" : object.kind === "midpoint" ? "中点" : object.kind === "derived" ? "派生点" : "交点";
  if (isLinear(object)) return object.type === "segment" ? "线段" : object.type === "line" ? "直线" : "射线";
  if (isArc(object)) return object.style?.fillOpacity !== undefined ? "扇形" : "圆弧";
  if (isConic(object)) return object.kind === "ellipse" ? "椭圆" : object.kind === "hyperbola" ? "双曲线" : "抛物线";
  if (isCircle(object)) return "圆";
  if (isPolygon(object)) return "多边形";
  if (object.type === "function") return "函数图像";
  if (object.type === "length") return "长度";
  if (object.type === "angle") return "角度";
  return "面积";
}

export interface MathLab2DPanelProps {
  appearance: AppearanceMode;
  initialDocument?: GeoDocument;
  fullscreen?: MathLabFullscreenBinding;
  onDocumentChange?: (document: GeoDocument) => void;
  /** 把撤销 / 重做 / 清空操作与可用状态上报给页面级工具条。 */
  onHistoryStateChange?: (state: MathLabPanelHistoryState) => void;
  actionRef?: Ref<MathLabPanelHandle>;
  /** 页面级 2D / 3D 标签，与一级工具栏同排显示。 */
  dimensionTabs?: ReactNode;
}

export function MathLab2DPanel({
  appearance,
  initialDocument,
  fullscreen,
  onDocumentChange,
  onHistoryStateChange,
  actionRef,
  dimensionTabs,
}: MathLab2DPanelProps) {
  const palette = useMemo(() => mathLabPalette(appearance), [appearance]);
  const [history, setHistory] = useState<HistoryState<GeoDocument>>(
    () => createHistory(initialDocument ?? EMPTY_DOCUMENT),
  );
  const document = history.present;
  const [tool, setTool] = useState<Tool2D>("move");
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showGrid, setShowGrid] = useState(true);
  const [showAxes, setShowAxes] = useState(true);
  const [hint, setHint] = useState("");
  const [expression, setExpression] = useState("");
  const [expressionError, setExpressionError] = useState("");
  const [toolParameter, setToolParameter] = useState(6);
  const dragBaseRef = useRef<GeoDocument | null>(null);
  const canvasRef = useRef<GeoCanvas2DHandle>(null);

  useEffect(() => {
    onDocumentChange?.(document);
  }, [document, onDocumentChange]);

  useEffect(() => {
    setPendingIds([]);
    setHint(TOOL2D_HINTS[tool]);
  }, [tool]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setPendingIds([]);
      setHint(TOOL2D_HINTS[tool]);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [tool]);

  const applyDocument = useCallback((next: GeoDocument, changed = true) => {
    if (!changed) return;
    setHistory((current) => commitHistory(current, next));
  }, []);

  const handleSelectObject = useCallback((objectId: string | null, additive = true) => {
    if (!additive) {
      setSelectedId(objectId);
      setSelectedIds(objectId ? [objectId] : []);
      return;
    }
    if (!objectId) {
      setSelectedId(null);
      setSelectedIds([]);
      return;
    }
    const next = selectedIds.includes(objectId) ? selectedIds.filter((id) => id !== objectId) : [...selectedIds, objectId];
    setSelectedIds(next);
    setSelectedId(next.at(-1) ?? null);
  }, [selectedIds]);

  const handleToolClick = useCallback((payload: GeoCanvas2DClickPayload) => {
    const result = apply2DToolClick({
      document,
      tool,
      world: payload.world,
      screen: payload.screen,
      transform: payload.transform,
      viewport: payload.viewport,
      pendingIds,
      hitId: payload.hitId,
      pointId: payload.pointId,
      objectId: payload.objectId,
      selectedId,
      parameter: toolParameter,
    });
    setPendingIds(result.pendingIds);
    setSelectedId(result.selectedId);
    setSelectedIds(result.selectedId ? [result.selectedId] : []);
    if (result.message) setHint(result.message);
    else setHint(TOOL2D_HINTS[tool]);
    if (result.changed) {
      setHistory((current) => commitHistory(current, result.document));
    }
  }, [document, pendingIds, selectedId, tool, toolParameter]);

  const handleSnap = useCallback(() => {
    setTool("move");
    const ids = selectedIds.length > 0 ? selectedIds : selectedId ? [selectedId] : [];
    const snapped = snapSelection2D(document, ids);
    if (!snapped) {
      setHint("吸附需要多个点，或点与一条线/圆锥曲线；请检查曲线是否依赖待合并点");
      return;
    }
    setHistory((current) => commitHistory(current, snapped.document));
    setSelectedId(snapped.id);
    setSelectedIds([snapped.id]);
    setPendingIds([]);
    setTool("move");
    setHint(snapped.targetId
      ? `已合并 ${snapped.mergedPointCount} 个点并形成持久曲线约束，关联对象已同步`
      : `已将 ${snapped.mergedPointCount} 个点合并为一个点，关联对象已同步`);
  }, [document, selectedId, selectedIds]);

  const handlePointDragStart = useCallback(() => {
    dragBaseRef.current = document;
  }, [document]);

  const handlePointDrag = useCallback((id: string, world: Vec2) => {
    const base = dragBaseRef.current ?? document;
    const next = movePoint(base, id, world);
    setHistory((current) => ({ ...current, present: next }));
  }, [document]);

  const handlePointDragEnd = useCallback(() => {
    const base = dragBaseRef.current;
    dragBaseRef.current = null;
    if (!base) return;
    setHistory((current) => {
      if (current.present === base) return current;
      if (current.past[current.past.length - 1] === base) return current;
      return {
        past: [...current.past.slice(0, -1), base],
        present: current.present,
        future: [],
      };
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((current) => undoHistory(current));
    setPendingIds([]);
    setSelectedIds([]);
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((current) => redoHistory(current));
    setPendingIds([]);
    setSelectedIds([]);
  }, []);

  const handleClear = useCallback(() => {
    if (document.objects.length === 0) return;
    setHistory((current) => commitHistory(current, EMPTY_DOCUMENT));
    setPendingIds([]);
    setSelectedId(null);
    setSelectedIds([]);
    setHint("画布已清空");
  }, [document.objects.length]);

  const handleFinishPolygon = useCallback(() => {
    const result = finishPolygon2D(document, pendingIds);
    setPendingIds(result.pendingIds);
    setSelectedId(result.selectedId);
    setSelectedIds(result.selectedId ? [result.selectedId] : []);
    if (result.message) setHint(result.message);
    if (result.changed) setHistory((current) => commitHistory(current, result.document));
  }, [document, pendingIds]);

  const handleAddExpression = useCallback(() => {
    if (!expression.trim()) {
      setExpressionError("请输入函数表达式");
      return;
    }
    try {
      const added = addFunction(document, expression);
      applyDocument(added.document);
      setSelectedId(added.id);
      setSelectedIds([added.id]);
      setExpression("");
      setExpressionError("");
      setHint("已绘制函数图像");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "表达式无效";
      setExpressionError(message);
      toast.error("无法绘制函数", message);
    }
  }, [applyDocument, document, expression]);

  const handleViewAction = useCallback((action: MathLabViewAction) => {
    if (action === "pan") setTool("move");
    if (action === "zoom-in") canvasRef.current?.zoomIn();
    if (action === "zoom-out") canvasRef.current?.zoomOut();
    if (action === "reset-view") canvasRef.current?.resetView();
    if (action === "toggle-grid") setShowGrid((value) => !value);
    if (action === "toggle-axes") setShowAxes((value) => !value);
  }, []);

  const handleDynamicAction = useCallback((action: string) => {
    if (action === "playground") {
      setTool("move");
      setHint("拖动自由点，所有派生对象与度量会实时更新");
    } else if (!selectedId) {
      toast.info("请先选择对象", "在画布或代数区选中对象后可编辑名称、显示状态和样式");
    } else if (action === "visibility") {
      const target = document.objects.find((object) => object.id === selectedId);
      if (target) setHistory((current) => commitHistory(current, setObjectVisible(current.present, selectedId, !target.visible)));
    } else {
      setHint("请在右侧“已选对象”属性区编辑名称、颜色、线宽或标签");
    }
  }, [document.objects, selectedId]);

  const handleToggleVisible = useCallback((objectId: string) => {
    const target = document.objects.find((object) => object.id === objectId);
    if (!target) return;
    applyDocument(setObjectVisible(document, objectId, !target.visible));
  }, [applyDocument, document]);

  const handleStyleChange = useCallback((objectId: string, patch: GeoStylePatch) => {
    const next = setObjectStyle(document, objectId, patch);
    if (next === document) return;
    setHistory((current) => commitHistory(current, next));
    setHint("已更新对象属性");
  }, [document]);

  const handleRename = useCallback((objectId: string, label: string) => {
    const next = renameObject(document, objectId, label);
    if (next === document) {
      toast.warning("名称已存在或无效，请换一个名称");
      return;
    }
    setHistory((current) => commitHistory(current, next));
    setHint("已重命名对象");
  }, [document]);

  const handleDelete = useCallback((objectId: string) => {
    applyDocument(deleteObject(document, objectId));
    if (selectedId === objectId) setSelectedId(null);
    setSelectedIds((current) => current.filter((id) => id !== objectId));
    setPendingIds((current) => current.filter((id) => id !== objectId));
  }, [applyDocument, document, selectedId]);



  const selectAlgebraObject = useCallback((objectId: string | null) => {
    setSelectedId(objectId);
    setSelectedIds(objectId ? [objectId] : []);
  }, []);

  useImperativeHandle(actionRef, () => ({
    undo: handleUndo,
    redo: handleRedo,
    clear: handleClear,
  }), [handleClear, handleRedo, handleUndo]);

  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;
  const canClear = document.objects.length > 0;

  useEffect(() => {
    onHistoryStateChange?.({ canUndo, canRedo, canClear });
  }, [canClear, canRedo, canUndo, onHistoryStateChange]);

  const algebraRows = useMemo(() => geometryExpressionHint(document), [document]);
  const selectedObject = selectedId
    ? document.objects.find((object) => object.id === selectedId) || null
    : null;
  const canFinishPolygon = tool === "polygon" && pendingIds.length >= 3;

  return (
    <div className="space-y-3" data-testid="math-lab-2d-panel">
      <Card className="p-2">
        <MathLabToolBar
          dimension="2d"
          activeTool={tool}
          leading={dimensionTabs}
          toolParameter={toolParameter}
          viewSettings={{ showGrid, showAxes }}
          onViewAction={handleViewAction}
          expression={expression}
          onExpressionChange={(value) => { setExpression(value); setExpressionError(""); }}
          onAddExpression={handleAddExpression}
          onDynamicAction={handleDynamicAction}
          onToolParameterChange={setToolParameter}
          onSelectTool={(item) => {
            if (item === "snap") {
              handleSnap();
              return;
            }
            setTool(item);
            setToolParameter(item === "regular-polygon" ? 6 : item === "fixed-distance" ? 3 : item === "rotate" ? 90 : item === "dilate" ? 2 : toolParameter);
            setPendingIds([]);
            setHint(TOOL2D_HINTS[item]);
          }}
          trailing={canFinishPolygon ? (
            <Button variant="gold" size="sm" onClick={handleFinishPolygon}>
              <Waypoints className="h-3.5 w-3.5" />完成多边形
            </Button>
          ) : selectedIds.length > 1 ? (
            <Button variant="gold" size="sm" onClick={handleSnap} title="合并选中的点，或把点约束到线/圆锥曲线">
              <Magnet className="h-3.5 w-3.5" />吸附
            </Button>
          ) : undefined}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-500">
          <span className="rounded bg-gold-50 px-2 py-0.5 font-medium text-gold-700">
            当前工具：{TOOL_LABELS[tool]}
          </span>
          <span role="status" data-testid="math-lab-2d-hint">{hint || TOOL2D_HINTS[tool]}</span>
          {pendingIds.length > 0 && (
            <span className="text-ink-400">
              已选 {pendingIds.length} 个对象，按 Esc 或切换工具取消
            </span>
          )}
        </div>
      </Card>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <GeoCanvas2D
          ref={canvasRef}
          document={document}
          tool={tool}
          fullscreen={Boolean(fullscreen?.active)}
          pendingIds={pendingIds}
          selectedId={selectedId}
          selectedIds={selectedIds}
          palette={palette}
          showGrid={showGrid}
          showAxes={showAxes}
          onShowGridChange={setShowGrid}
          onToolClick={handleToolClick}
          onSelectObject={handleSelectObject}
          onPointDragStart={handlePointDragStart}
          onPointDrag={handlePointDrag}
          onPointDragEnd={handlePointDragEnd}
        />

        <Card
          className={cn(
            "flex min-h-[420px] flex-col p-3",
            fullscreen?.active ? "max-h-[calc(100vh-190px)]" : "max-h-[62vh]",
          )}
        >
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-serif text-sm font-semibold text-ink-900">代数区</h3>
            <span className="text-xs text-ink-400">{document.objects.length} 个对象</span>
          </div>
          <div className="mb-3 flex items-center gap-1.5">
            <input
              aria-label="函数表达式"
              value={expression}
              onChange={(event) => {
                setExpression(event.target.value);
                setExpressionError("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") handleAddExpression();
              }}
              placeholder="输入函数，例如 y = x^2"
              className="input-base flex-1 py-1.5 text-xs"
            />
            <Button variant="gold" size="sm" onClick={handleAddExpression} title="绘制函数">
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>
          {expressionError && (
            <p role="alert" className="mb-2 text-xs text-red-600">{expressionError}</p>
          )}

          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
            {document.objects.length === 0 && (
              <p className="py-6 text-center text-xs text-ink-400">
                暂无对象。选择工具在画布上作图，或在上方输入函数表达式。
              </p>
            )}
            {algebraRows.map((row) => {
              const object = document.objects.find((item) => item.id === row.id);
              if (!object) return null;
              const selected = selectedIds.includes(object.id);
              return (
                <div
                  key={row.id}
                  data-testid={`algebra-row-${object.id}`}
                  className={cn(
                    "flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs transition-colors",
                    selected
                      ? "border-gold-300 bg-gold-50"
                      : "border-transparent hover:border-ink-100 hover:bg-mist",
                    !object.visible && "opacity-50",
                  )}
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    title="选中对象"
                    onClick={() => selectAlgebraObject(selected ? null : object.id)}
                  >
                    <span className="font-mono font-semibold text-ink-900">{row.label}</span>
                    <span className="ml-1.5 text-ink-500">{formatObjectValue(document, object)}</span>
                  </button>
                  <button
                    type="button"
                    title={object.visible ? "隐藏对象" : "显示对象"}
                    aria-label={object.visible ? `隐藏 ${object.label}` : `显示 ${object.label}`}
                    onClick={() => handleToggleVisible(object.id)}
                    className="rounded p-1 text-ink-400 hover:bg-paper hover:text-ink-800"
                  >
                    {object.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    title="删除对象"
                    aria-label={`删除 ${object.label}`}
                    onClick={() => handleDelete(object.id)}
                    className="rounded p-1 text-ink-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {selectedObject && (
            <MathLabPropertiesPanel
              objectId={selectedObject.id}
              label={selectedObject.label}
              kind={objectStyleKind(selectedObject)}
              kindLabel={objectKindLabel(selectedObject)}
              style={selectedObject.style}
              summary={formatObjectValue(document, selectedObject)}
              detail={isConic(selectedObject) ? <MathHtml>{`$$${conicLatex2D(document, selectedObject)}$$`}</MathHtml> : undefined}
              extraHint={isPoint(selectedObject) && selectedObject.kind === "free"
                ? `坐标 (${formatNumber(selectedObject.x)}, ${formatNumber(selectedObject.y)})，可在画布上直接拖动。`
                : undefined}
              onStyleChange={handleStyleChange}
              onRename={handleRename}
            />
          )}
        </Card>
        {selectedIds.length > 1 && (
          <Card className="flex items-center gap-2 p-3" data-testid="math-lab-2d-multi-selection">
            <Button variant="gold" size="sm" onClick={handleSnap}><Magnet className="h-3.5 w-3.5" />吸附</Button>
            <span className="text-xs text-ink-500">已选 {selectedIds.length} 个对象；多个点将合并，点与线或圆锥曲线将形成持久约束。</span>
          </Card>
        )}
      </div>
      <span className="sr-only" data-testid="math-lab-2d-selected-ids">{selectedIds.join(",")}</span>
      <span className="sr-only" data-testid="math-lab-2d-document">{JSON.stringify(document)}</span>
    </div>
  );
}
