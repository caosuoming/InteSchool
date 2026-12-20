import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Circle,
  Compass,
  Crosshair,
  Dot,
  Eraser,
  Eye,
  EyeOff,
  GitCommitHorizontal,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  MoveUpRight,
  Pentagon,
  Plus,
  Redo2,
  Ruler,
  Save,
  Slash,
  Trash2,
  Triangle,
  Undo2,
  Equal,
  Waypoints,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { toast } from "@/stores/ui";
import { cn } from "@/lib/utils";
import {
  addFunction,
  deleteObject,
  isCircle,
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
import { MathLabPropertiesPanel } from "./MathLabPropertiesPanel";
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
import { GeoCanvas2D, geometryExpressionHint, type GeoCanvas2DClickPayload } from "./GeoCanvas2D";
import { mathLabPalette } from "./palette";

const TOOL_ICONS: Record<Tool2D, typeof Dot> = {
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

const TOOL_GROUPS: Tool2D[][] = [
  ["move", "point"],
  ["segment", "line", "ray", "polygon", "circle"],
  ["midpoint", "intersection", "perpendicular", "parallel"],
  ["length", "angle", "area"],
];

const TOOL_LABELS: Record<Tool2D, string> = TOOL2D_LABELS;
const EMPTY_DOCUMENT: GeoDocument = { objects: [] };

function formatObjectValue(document: GeoDocument, object: GeoObject): string {
  const info = objectValue(document, object);
  if (isPoint(object)) {
    return info.definition;
  }
  if (info.value === null) return info.definition;
  if (object.type === "angle") return `${formatNumber(info.value, 1)}°`;
  if (numberKind(object)) return `${formatNumber(info.value, 2)} ${info.unit}`;
  return info.definition;
}

function numberKind(object: GeoObject): boolean {
  return object.type === "length" || object.type === "area" || object.type === "circle"
    || object.type === "segment" || object.type === "polygon";
}

function objectStyleKind(object: GeoObject): GeoStyleKind {
  if (isPoint(object)) return "point";
  if (isLinear(object)) return "linear";
  if (isCircle(object)) return "circle";
  if (isPolygon(object)) return "polygon";
  if (object.type === "function") return "function";
  return "measure";
}

function objectKindLabel(object: GeoObject): string {
  if (isPoint(object)) return object.kind === "free" ? "自由点" : object.kind === "midpoint" ? "中点" : "交点";
  if (isLinear(object)) return object.type === "segment" ? "线段" : object.type === "line" ? "直线" : "射线";
  if (isCircle(object)) return "圆";
  if (isPolygon(object)) return "多边形";
  if (object.type === "function") return "函数图像";
  if (object.type === "length") return "长度";
  if (object.type === "angle") return "角度";
  return "面积";
}

interface MathLab2DPanelProps {
  appearance: AppearanceMode;
  initialDocument?: GeoDocument;
  fullscreen?: MathLabFullscreenBinding;
  onDocumentChange?: (document: GeoDocument) => void;
  onSaveToLibrary?: () => void;
  savingToLibrary?: boolean;
}

export function MathLab2DPanel({
  appearance,
  initialDocument,
  fullscreen,
  onDocumentChange,
  onSaveToLibrary,
  savingToLibrary = false,
}: MathLab2DPanelProps) {
  const palette = useMemo(() => mathLabPalette(appearance), [appearance]);
  const [history, setHistory] = useState<HistoryState<GeoDocument>>(
    () => createHistory(initialDocument ?? EMPTY_DOCUMENT),
  );
  const document = history.present;
  const [tool, setTool] = useState<Tool2D>("move");
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showGrid, setShowGrid] = useState(true);
  const [hint, setHint] = useState("");
  const [expression, setExpression] = useState("");
  const [expressionError, setExpressionError] = useState("");
  const dragBaseRef = useRef<GeoDocument | null>(null);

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
    });
    setPendingIds(result.pendingIds);
    setSelectedId(result.selectedId);
    if (result.message) setHint(result.message);
    else setHint(TOOL2D_HINTS[tool]);
    if (result.changed) {
      setHistory((current) => commitHistory(current, result.document));
    }
  }, [document, pendingIds, selectedId, tool]);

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
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((current) => redoHistory(current));
    setPendingIds([]);
  }, []);

  const handleClear = useCallback(() => {
    if (document.objects.length === 0) return;
    setHistory((current) => commitHistory(current, EMPTY_DOCUMENT));
    setPendingIds([]);
    setSelectedId(null);
    setHint("画布已清空");
  }, [document.objects.length]);

  const handleFinishPolygon = useCallback(() => {
    const result = finishPolygon2D(document, pendingIds);
    setPendingIds(result.pendingIds);
    setSelectedId(result.selectedId);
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
      setExpression("");
      setExpressionError("");
      setHint("已绘制函数图像");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "表达式无效";
      setExpressionError(message);
      toast.error("无法绘制函数", message);
    }
  }, [applyDocument, document, expression]);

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
    setPendingIds((current) => current.filter((id) => id !== objectId));
  }, [applyDocument, document, selectedId]);

  const handleSelectObject = useCallback((objectId: string | null) => {
    setSelectedId(objectId);
  }, []);

  const algebraRows = useMemo(() => geometryExpressionHint(document), [document]);
  const selectedObject = selectedId
    ? document.objects.find((object) => object.id === selectedId) || null
    : null;
  const canFinishPolygon = tool === "polygon" && pendingIds.length >= 3;

  return (
    <div className="space-y-3" data-testid="math-lab-2d-panel">
      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          {TOOL_GROUPS.map((group, groupIndex) => (
            <div key={groupIndex} className="flex items-center gap-1 rounded-lg border border-ink-100 bg-mist/60 p-1">
              {group.map((item) => {
                const Icon = TOOL_ICONS[item];
                return (
                  <button
                    key={item}
                    type="button"
                    title={TOOL_LABELS[item]}
                    aria-label={TOOL_LABELS[item]}
                    aria-pressed={tool === item}
                    onClick={() => {
                      setTool(item);
                      setPendingIds([]);
                      setHint(TOOL2D_HINTS[item]);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
                      tool === item
                        ? "bg-ink-900 text-gold-300 shadow-sm"
                        : "text-ink-600 hover:bg-paper hover:text-ink-900",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden xl:inline">{TOOL_LABELS[item]}</span>
                  </button>
                );
              })}
            </div>
          ))}
          <div className="ml-auto flex items-center gap-1">
            {canFinishPolygon && (
              <Button variant="gold" size="sm" onClick={handleFinishPolygon}>
                <Waypoints className="h-3.5 w-3.5" />完成多边形
              </Button>
            )}
            {onSaveToLibrary && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onSaveToLibrary}
                disabled={savingToLibrary}
                title="保存到素材库"
              >
                <Save className="h-3.5 w-3.5" />保存到素材库
              </Button>
            )}
            {fullscreen && (
              <Button
                variant="ghost"
                size="sm"
                onClick={fullscreen.onToggle}
                aria-pressed={fullscreen.active}
                aria-label={fullscreen.label}
                title={fullscreen.label}
              >
                {fullscreen.active
                  ? <Minimize2 className="h-3.5 w-3.5" />
                  : <Maximize2 className="h-3.5 w-3.5" />}
                {fullscreen.label}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={handleUndo}
              disabled={history.past.length === 0}
              title="撤销"
            >
              <Undo2 className="h-3.5 w-3.5" />撤销
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleRedo}
              disabled={history.future.length === 0}
              title="重做"
            >
              <Redo2 className="h-3.5 w-3.5" />重做
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClear}
              disabled={document.objects.length === 0}
              title="清空画布"
            >
              <Eraser className="h-3.5 w-3.5" />清空
            </Button>
          </div>
        </div>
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
          document={document}
          tool={tool}
          fullscreen={Boolean(fullscreen?.active)}
          pendingIds={pendingIds}
          selectedId={selectedId}
          palette={palette}
          showGrid={showGrid}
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
              const selected = selectedId === object.id;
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
                    onClick={() => setSelectedId(selected ? null : object.id)}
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
              extraHint={isPoint(selectedObject) && selectedObject.kind === "free"
                ? `坐标 (${formatNumber(selectedObject.x)}, ${formatNumber(selectedObject.y)})，可在画布上直接拖动。`
                : undefined}
              onStyleChange={handleStyleChange}
              onRename={handleRename}
            />
          )}
        </Card>
      </div>
    </div>
  );
}
