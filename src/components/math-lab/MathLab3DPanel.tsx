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
  Orbit,
  Plus,
  Trash2,
  Waypoints,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { toast } from "@/stores/ui";
import { cn } from "@/lib/utils";
import {
  isCircle3D,
  isSphere3D,
  isSurface3D,
  deleteSolidObject,
  isEdge3D,
  isFace3D,
  addPoint3,
  isMeasure3D,
  isPoint3D,
  renameSolidObject,
  setSolidStyle,
  setSolidVisible,
  solidObjectValue,
  type SolidDocument,
  type SolidObject,
} from "@/lib/geometry3d";
import type { GeoStyleKind, GeoStylePatch } from "@/lib/geometry-style";
import type { MathLabFullscreenBinding } from "@/hooks/useMathLabFullscreen";
import type {
  MathLabPanelHandle,
  MathLabPanelHistoryState,
} from "./MathLabPanelHandle";
import { MathLabPropertiesPanel } from "./MathLabPropertiesPanel";
import { MathLabToolBar } from "./MathLabToolBar";
import type { MathLabShapePreset, MathLabViewAction } from "./MathLabToolCatalog";
import { buildMathModel } from "@/lib/math-lab-models";
import { addParametricSurface3D, extrudeFace3D } from "@/lib/geometry3d-extended";
import {
  TOOL3D_HINTS,
  TOOL3D_LABELS,
  apply3DToolClick,
  finishFace3D,
  finishVolume3D,
  type Tool3D,
} from "@/lib/geometry3d-tools";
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
import { GeoCanvas3D, type Canvas3DClickPayload, type GeoCanvas3DHandle } from "./GeoCanvas3D";
import { mathLabPalette } from "./palette";

const EMPTY_SOLID: SolidDocument = { objects: [] };

function formatSolidValue(document: SolidDocument, object: SolidObject): string {
  const info = solidObjectValue(document, object);
  if (object.type === "angle3d") return `${formatNumber(info.value ?? 0, 1)}°`;
  if (info.value === null) return info.definition;
  if (object.type === "face3d" || object.type === "area3d") return `${formatNumber(info.value, 2)} 面积`;
  if (object.type === "volume3d") return `${formatNumber(info.value, 2)} 体积`;
  if (object.type === "edge3d" || object.type === "distance3d") return `${formatNumber(info.value, 2)} 长度`;
  return info.definition;
}

function solidKindLabel(object: SolidObject): string {
  if (isPoint3D(object)) return "顶点";
  if (isEdge3D(object)) return "棱";
  if (isSphere3D(object)) return "球";
  if (isCircle3D(object)) return object.kind === "arc" ? "圆弧" : object.kind === "sector" ? "扇形" : "圆";
  if (isSurface3D(object)) return "曲面";
  if (isFace3D(object)) return "面";
  if (isMeasure3D(object)) {
    return object.type === "distance3d" ? "距离"
      : object.type === "angle3d" ? "角度"
        : object.type === "area3d" ? "面积" : "体积";
  }
  return "";
}

function solidStyleKind(object: SolidObject): GeoStyleKind {
  if (isPoint3D(object)) return "point3d";
  if (isEdge3D(object)) return "edge3d";
  if (isSphere3D(object) || isCircle3D(object)) return "circle";
  if (isSurface3D(object)) return "function";
  if (isFace3D(object)) return "face3d";
  return "measure3d";
}

export interface MathLab3DPanelProps {
  appearance: AppearanceMode;
  initialDocument?: SolidDocument;
  fullscreen?: MathLabFullscreenBinding;
  onDocumentChange?: (document: SolidDocument) => void;
  /** 把撤销 / 重做 / 清空操作与可用状态上报给页面级工具条。 */
  onHistoryStateChange?: (state: MathLabPanelHistoryState) => void;
  actionRef?: Ref<MathLabPanelHandle>;
  /** 页面级 2D / 3D 标签，与一级工具栏同排显示。 */
  dimensionTabs?: ReactNode;
}

export function MathLab3DPanel({
  appearance,
  initialDocument,
  fullscreen,
  onDocumentChange,
  onHistoryStateChange,
  actionRef,
  dimensionTabs,
}: MathLab3DPanelProps) {
  const palette = useMemo(() => mathLabPalette(appearance), [appearance]);
  const [history, setHistory] = useState<HistoryState<SolidDocument>>(
    () => createHistory(initialDocument ?? EMPTY_SOLID),
  );
  const document = history.present;
  const [tool, setTool] = useState<Tool3D>("move");
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showGrid, setShowGrid] = useState(true);
  const [showAxes, setShowAxes] = useState(true);
  const [surfaceExpression, setSurfaceExpression] = useState("4-x^2-y^2");
  const [toolParameter, setToolParameter] = useState(2);
  const [hint, setHint] = useState("");
  const dragBaseRef = useRef<SolidDocument | null>(null);
  const canvasRef = useRef<GeoCanvas3DHandle>(null);

  useEffect(() => {
    onDocumentChange?.(document);
  }, [document, onDocumentChange]);

  useEffect(() => {
    setPendingIds([]);
    setHint(TOOL3D_HINTS[tool]);
  }, [tool]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setPendingIds([]);
      setHint(TOOL3D_HINTS[tool]);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [tool]);

  const commit = useCallback((next: SolidDocument) => {
    setHistory((current) => commitHistory(current, next));
  }, []);

  const handlePointPicked = useCallback((payload: Canvas3DClickPayload) => {
    const result = apply3DToolClick({
      document: payload.document,
      tool,
      pendingIds,
      pointId: payload.pointId,
      objectId: payload.objectId,
      selectedId,
      world: payload.world,
      parameter: toolParameter,
      expression: surfaceExpression,
      pyramid: payload.pyramid,
    });
    setPendingIds(result.pendingIds);
    setSelectedId(result.selectedId);
    if (result.message) setHint(result.message);
    else if (result.changed) {
      setHint(tool === "volume" ? "已度量体积"
        : tool === "area" ? "已度量面积并生成面"
          : tool === "face" ? "已创建多边形面"
            : tool === "edge" ? "已创建棱"
              : tool === "distance" ? "已度量距离"
                : tool === "angle" ? "已度量角度"
                  : tool === "midpoint" ? "已创建中点"
                    : "已添加对象");
    } else setHint(TOOL3D_HINTS[tool]);
    if (result.changed) commit(result.document);
  }, [commit, pendingIds, selectedId, surfaceExpression, tool, toolParameter]);

  const handleFaceComplete = useCallback((pointIds: string[]) => {
    const result = tool === "volume"
      ? finishVolume3D(document, pointIds)
      : finishFace3D(document, pointIds);
    setPendingIds(result.pendingIds);
    setSelectedId(result.selectedId);
    if (result.message) {
      setHint(result.message);
      if (!result.changed) toast.warning(result.message);
    }
    if (result.changed) {
      commit(result.document);
      setHint(tool === "volume" ? "已度量体积" : "已创建多边形面");
    }
  }, [commit, document, tool]);

  const handlePointDrag = useCallback((next: SolidDocument, base: SolidDocument) => {
    if (!dragBaseRef.current) dragBaseRef.current = base;
    setHistory((current) => ({ ...current, present: next }));
  }, []);

  useEffect(() => {
    const release = () => {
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
    };
    window.addEventListener("pointerup", release);
    return () => window.removeEventListener("pointerup", release);
  }, []);

  const handlePreset = useCallback((preset: MathLabShapePreset) => {
    const created = buildMathModel(preset, document);
    commit(created.document);
    setPendingIds([]);
    setSelectedId(created.pointIds[0] || null);
    setHint(`已创建${preset === "cuboid" ? "长方体" : "立体图形"}，可拖动顶点变形`);
  }, [commit, document]);

  const handleViewAction = useCallback((action: MathLabViewAction) => {
    if (action === "zoom-in") canvasRef.current?.zoomIn();
    if (action === "zoom-out") canvasRef.current?.zoomOut();
    if (action === "reset-view") canvasRef.current?.resetView();
    if (action === "front-view" || action === "top-view" || action === "side-view") canvasRef.current?.setView(action === "front-view" ? "front" : action === "top-view" ? "top" : "side");
    if (action === "toggle-grid") setShowGrid((value) => !value);
    if (action === "toggle-axes") setShowAxes((value) => !value);
    if (action === "focus-selection") {
      if (!selectedId) toast.info("请先选择对象", "选中对象后可将其移到三维视图中心");
      else canvasRef.current?.focusSelection();
    }
  }, [selectedId]);

  const handleDynamicAction = useCallback((action: string) => {
    if (action === "playground") {
      setTool("move");
      setHint("拖动自由顶点，关联棱、面、球和度量会实时更新");
    } else if (!selectedId) {
      toast.info("请先选择对象", "在画布或对象列表选中对象后可编辑名称、显示状态和样式");
    } else if (action === "visibility") {
      const target = document.objects.find((object) => object.id === selectedId);
      if (target) commit(setSolidVisible(document, selectedId, !target.visible));
    } else {
      setHint("请在右侧“已选对象”属性区编辑名称、颜色、线宽或标签");
    }
  }, [commit, document, selectedId]);

  const handleAddSurface = useCallback(() => {
    try {
      const created = addParametricSurface3D(document, surfaceExpression);
      commit(created.document);
      setSelectedId(created.id);
      setHint("已创建参数曲面");
    } catch (cause) {
      toast.error("无法创建曲面", cause instanceof Error ? cause.message : "表达式无效");
    }
  }, [commit, document, surfaceExpression]);

  const handleExtrude = useCallback((pyramid: boolean) => {
    const selectedFace = selectedId && document.objects.find((object) => object.id === selectedId && isFace3D(object));
    if (!selectedFace) {
      setTool("extrude");
      setHint("先点击一个已有面，再选择目标顶点；也可用 Shift 点击拉伸成棱锥");
      return;
    }
    const base = selectedFace.parents.map((id) => document.objects.find((object) => object.id === id)).filter(isPoint3D);
    if (base.length < 3) return;
    const center = base.reduce((sum, point) => ({ x: sum.x + point.x / base.length, y: sum.y + point.y / base.length, z: sum.z + point.z / base.length }), { x: 0, y: 0, z: 0 });
    const target = { x: center.x, y: center.y, z: center.z + (pyramid ? 3 : 2) };
    const added = addPoint3(document, target);
    const result = extrudeFace3D(added.document, selectedFace.id, added.id, pyramid);
    if (!result) return;
    commit(result.document);
    setSelectedId(result.id);
    setHint(pyramid ? "已拉伸成棱锥" : "已拉伸成棱柱");
  }, [commit, document, selectedId]);

  const handleUndo = useCallback(() => {
    setHistory((current) => undoHistory(current));
    setPendingIds([]);
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((current) => redoHistory(current));
    setPendingIds([]);
  }, []);

  const handleClear = useCallback(() => {
    if (document.objects.length === 0) return;
    commit(EMPTY_SOLID);
    setPendingIds([]);
    setSelectedId(null);
    setHint("三维画布已清空");
  }, [commit, document.objects.length]);

  const handleToggleVisible = useCallback((objectId: string) => {
    const target = document.objects.find((object) => object.id === objectId);
    if (!target) return;
    commit(setSolidVisible(document, objectId, !target.visible));
  }, [commit, document]);

  const handleStyleChange = useCallback((objectId: string, patch: GeoStylePatch) => {
    const next = setSolidStyle(document, objectId, patch);
    if (next === document) return;
    commit(next);
    setHint("已更新对象属性");
  }, [commit, document]);

  const handleRename = useCallback((objectId: string, label: string) => {
    const next = renameSolidObject(document, objectId, label);
    if (next === document) {
      toast.warning("名称已存在或无效，请换一个名称");
      return;
    }
    commit(next);
    setHint("已重命名对象");
  }, [commit, document]);

  const handleDelete = useCallback((objectId: string) => {
    commit(deleteSolidObject(document, objectId));
    if (selectedId === objectId) setSelectedId(null);
    setPendingIds((current) => current.filter((id) => id !== objectId));
  }, [commit, document, selectedId]);

  const handleSelectObject = useCallback((objectId: string | null) => {
    setSelectedId(objectId);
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

  const selectedObject = selectedId
    ? document.objects.find((object) => object.id === selectedId) || null
    : null;

  const canFinishFace = (tool === "face" && pendingIds.length >= 3)
    || (tool === "volume" && pendingIds.length >= 4);
  const vertexCount = document.objects.filter((object) => isPoint3D(object)).length;

  return (
    <div className="space-y-3" data-testid="math-lab-3d-panel">
      <Card className="p-2">
        <MathLabToolBar
          dimension="3d"
          activeTool={tool}
          leading={dimensionTabs}
          onSelectTool={(item) => {
            setTool(item);
            setPendingIds([]);
            setHint(TOOL3D_HINTS[item]);
          }}
          onSelectPreset={handlePreset}
          toolParameter={toolParameter}
          onToolParameterChange={setToolParameter}
          viewSettings={{ showGrid, showAxes }}
          onViewAction={handleViewAction}
          expression={surfaceExpression}
          expressionLabel="曲面表达式 z=f(x,y)"
          expressionPlaceholder="例如 4-x^2-y^2"
          onExpressionChange={setSurfaceExpression}
          onAddExpression={handleAddSurface}
          onDynamicAction={handleDynamicAction}
          onExtrude={handleExtrude}
          trailing={canFinishFace ? (
            <Button variant="gold" size="sm" onClick={() => handleFaceComplete(pendingIds)}>
              <Waypoints className="h-3.5 w-3.5" />
              {tool === "volume" ? "计算体积" : "完成面"}
            </Button>
          ) : undefined}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-500">
          <span className="rounded bg-gold-50 px-2 py-0.5 font-medium text-gold-700">
            当前工具：{TOOL3D_LABELS[tool]}
          </span>
          <span role="status" data-testid="math-lab-3d-hint">{hint || TOOL3D_HINTS[tool]}</span>
          {pendingIds.length > 0 && (
            <span className="text-ink-400">已选 {pendingIds.length} 个对象</span>
          )}
          <span className="ml-auto inline-flex items-center gap-1 text-ink-400">
            <Orbit className="h-3.5 w-3.5" />拖动旋转 · Shift 平移 · 滚轮缩放
          </span>
        </div>
      </Card>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <GeoCanvas3D
          ref={canvasRef}
          document={document}
          tool={tool}
          pendingIds={pendingIds}
          selectedId={selectedId}
          palette={palette}
          showGrid={showGrid}
          showAxes={showAxes}
          fullscreen={Boolean(fullscreen?.active)}
          onShowGridChange={setShowGrid}
          onPointPicked={handlePointPicked}
          onFaceComplete={handleFaceComplete}
          onSelectObject={handleSelectObject}
          onPointDrag={handlePointDrag}
        />

        <Card
          className={cn(
            "flex min-h-[420px] flex-col p-3",
            fullscreen?.active ? "max-h-[calc(100vh-190px)]" : "max-h-[62vh]",
          )}
        >
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-serif text-sm font-semibold text-ink-900">对象列表</h3>
            <span className="text-xs text-ink-400">
              {vertexCount} 顶点 · {document.objects.length} 对象
            </span>
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
            {document.objects.length === 0 && (
              <p className="py-6 text-center text-xs text-ink-400">
                暂无立体对象。点击上方“长方体/三棱柱/四棱锥”快速创建，或使用“顶点”“棱”“面”工具手动作图。
              </p>
            )}
            {document.objects.map((object) => {
              const selected = selectedId === object.id;
              return (
                <div
                  key={object.id}
                  data-testid={`solid-row-${object.id}`}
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
                    onClick={() => setSelectedId(selected ? null : object.id)}
                  >
                    <span className="font-mono font-semibold text-ink-900">{object.label}</span>
                    <span className="ml-1 rounded bg-ink-100 px-1 text-[10px] text-ink-600">
                      {solidKindLabel(object)}
                    </span>
                    <span className="ml-1.5 text-ink-500">{formatSolidValue(document, object)}</span>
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
              kind={solidStyleKind(selectedObject)}
              kindLabel={solidKindLabel(selectedObject)}
              style={selectedObject.style}
              summary={formatSolidValue(document, selectedObject)}
              extraHint={isPoint3D(selectedObject) && selectedObject.kind === "free"
                ? `空间坐标 (${formatNumber(selectedObject.x)}, ${formatNumber(selectedObject.y)}, ${formatNumber(selectedObject.z)})，可在画布上直接拖动。`
                : undefined}
              onStyleChange={handleStyleChange}
              onRename={handleRename}
            />
          )}

          <div className="mt-2 flex items-center gap-2 text-xs text-ink-500">
            <Button variant="outline" size="sm" onClick={() => handlePreset("cuboid")}>
              <Plus className="h-3.5 w-3.5" />长方体
            </Button>
            <Button variant="outline" size="sm" onClick={() => handlePreset("prism")}>
              <Plus className="h-3.5 w-3.5" />三棱柱
            </Button>
            <Button variant="outline" size="sm" onClick={() => handlePreset("pyramid")}>
              <Plus className="h-3.5 w-3.5" />四棱锥
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
