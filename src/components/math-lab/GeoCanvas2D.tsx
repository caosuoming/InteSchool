import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Grid2x2, LocateFixed, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  functionSamples,
  isCircle,
  isConic,
  isNativeCoordinateAxis,
  resolveArcGeometry,
  isLinear,
  isPoint,
  isPolygon,
  linearBounds,
  pointById,
  polygonPoints,
  resolveCircleGeometry,
  worldToScreen,
  withNativeCoordinateAxes,
  type GeoDocument,
  type GeoObject,
  type Vec2,
  type ViewTransform,
} from "@/lib/geometry2d";
import {
  hitTest2D,
  measurementAnchor2D,
  nearestPoint2D,
  nonPointHit2D,
  type Tool2D,
} from "@/lib/geometry2d-tools";
import { conicSamples2D } from "@/lib/geometry2d-extended";
import { formatNumber } from "@/lib/expression";
import { objectValue } from "@/lib/geometry2d";
import { axisLabelScreenPoint, extendScreenAxis } from "@/lib/math-lab-classroom";
import type { MathLabPalette } from "./palette";
import { hexWithAlpha } from "./palette";

const DEFAULT_VIEWPORT = { width: 960, height: 580 };

export interface GeoCanvas2DClickPayload {
  world: Vec2;
  screen: Vec2;
  transform: ViewTransform;
  viewport: { width: number; height: number };
  pointId: string | null;
  objectId: string | null;
  hitId: string | null;
}

interface GeoCanvas2DProps {
  document: GeoDocument;
  tool: Tool2D;
  pendingIds: string[];
  selectedId: string | null;
  selectedIds?: string[];
  palette: MathLabPalette;
  showGrid: boolean;
  showAxes?: boolean;
  /** 全屏（或页面内最大化）时让画布占满可用高度。 */
  fullscreen?: boolean;
  /** 只读预览：禁用平移、缩放、拖动和选中，隐藏悬浮控制条。 */
  readOnly?: boolean;
  /** 嵌入课件等容器内铺满尺寸，不再限制最小高度。 */
  fill?: boolean;
  /** 嵌入课件时隐藏画布自带的悬浮控制条，由页面左侧工具栏统一提供。 */
  hideControls?: boolean;
  /** 隐藏左下角的操作说明注释。 */
  hideHint?: boolean;
  onShowGridChange: (visible: boolean) => void;
  onToolClick: (payload: GeoCanvas2DClickPayload) => void;
  onSelectObject: (id: string | null) => void;
  onPointDragStart: (id: string) => void;
  onPointDrag: (id: string, world: Vec2) => void;
  onPointDragEnd: () => void;
}

interface DragState {
  kind: "point" | "pan";
  pointerId: number;
  pointId?: string;
  started?: boolean;
  lastX: number;
  lastY: number;
  startX: number;
  startY: number;
  moved: boolean;
}

interface DraftState {
  from: Vec2 | null;
  to: Vec2 | null;
}

function formatMeasurement(
  document: GeoDocument,
  object: GeoObject,
): string | null {
  if (object.type !== "length" && object.type !== "angle" && object.type !== "area" && object.type !== "slope" && object.type !== "arc") return null;
  const info = objectValue(document, object);
  if (info.value === null) return `${object.label} = —`;
  const value = Math.abs(info.value) < 1e-9 ? 0 : info.value;
  if (object.type === "angle") return `${object.label} = ${formatNumber(value, 1)}°`;
  if (object.type === "slope") return `${object.label} = ${formatNumber(value, 2)}`;
  if (object.type === "arc") return `${object.label} = ${formatNumber(value, 2)} 弧长`;
  return `${object.label} = ${formatNumber(value, 2)}${object.type === "length" ? " cm" : " cm²"}`;
}

function pointCoordinatesLabel(document: GeoDocument, object: GeoObject): string | null {
  if (!isPoint(object)) return null;
  const coordinates = pointById(document, object.id);
  if (!coordinates) return `${object.label} = 未定义`;
  return `${object.label} = (${formatNumber(coordinates.x)}, ${formatNumber(coordinates.y)})`;
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  from: Vec2,
  to: Vec2,
  color: string,
  size = 8,
) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(
    to.x - size * Math.cos(angle - Math.PI / 7),
    to.y - size * Math.sin(angle - Math.PI / 7),
  );
  ctx.lineTo(
    to.x - size * Math.cos(angle + Math.PI / 7),
    to.y - size * Math.sin(angle + Math.PI / 7),
  );
  ctx.closePath();
  ctx.fill();
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  transform: ViewTransform,
  viewport: { width: number; height: number },
  palette: MathLabPalette,
  showGrid: boolean,
  showAxes: boolean,
) {
  const left = (0 - transform.originX) / transform.scale;
  const right = (viewport.width - transform.originX) / transform.scale;
  const bottom = (transform.originY - viewport.height) / transform.scale;
  const top = transform.originY / transform.scale;
  if (![left, right, bottom, top, transform.scale].every(Number.isFinite)) return;
  const stepCandidates = [0.25, 0.5, 1, 2, 5, 10, 20, 50, 100];
  const step = stepCandidates.find((value) => value * transform.scale >= 26) || 100;
  const startX = Math.floor(left / step) * step;
  const startY = Math.floor(bottom / step) * step;
  // 视口之外不循环绘制刻度，避免极端平移/缩放导致超范围循环或非有限坐标。
  const gridXs = Number.isFinite(startX) && Math.ceil((right - startX) / step) >= 0 && Math.ceil((right - startX) / step) < 5000
    ? Array.from({ length: Math.ceil((right - startX) / step) + 1 }, (_, index) => startX + index * step)
    : [];
  const gridYs = Number.isFinite(startY) && Math.ceil((top - startY) / step) >= 0 && Math.ceil((top - startY) / step) < 5000
    ? Array.from({ length: Math.ceil((top - startY) / step) + 1 }, (_, index) => startY + index * step)
    : [];
  ctx.lineWidth = 1;
  if (showGrid) for (const x of gridXs) {
    const screenX = transform.originX + x * transform.scale;
    const isAxis = Math.abs(x) < 1e-9;
    // 原生轴由 withNativeCoordinateAxes 的真实几何对象绘制，隐藏时不留下重复轴线。
    ctx.strokeStyle = isAxis && showAxes ? palette.axis : palette.gridMinor;
    ctx.beginPath();
    ctx.moveTo(Math.round(screenX) + 0.5, 0);
    ctx.lineTo(Math.round(screenX) + 0.5, viewport.height);
    ctx.stroke();
  }
  if (showGrid) for (const y of gridYs) {
    const screenY = transform.originY - y * transform.scale;
    const isAxis = Math.abs(y) < 1e-9;
    // 原生轴由 withNativeCoordinateAxes 的真实几何对象绘制，隐藏时不留下重复轴线。
    ctx.strokeStyle = isAxis && showAxes ? palette.axis : palette.gridMinor;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(screenY) + 0.5);
    ctx.lineTo(viewport.width, Math.round(screenY) + 0.5);
    ctx.stroke();
  }
  if (!showAxes) return;
  ctx.fillStyle = palette.mutedText;
  ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
  for (const x of gridXs) {
    if (Math.abs(x) < step / 2) continue;
    const screenX = transform.originX + x * transform.scale;
    ctx.fillText(formatNumber(x, 3), screenX + 3, Math.min(Math.max(transform.originY + 14, 14), viewport.height - 6));
  }
  for (const y of gridYs) {
    if (Math.abs(y) < step / 2) continue;
    const screenY = transform.originY - y * transform.scale;
    ctx.fillText(formatNumber(y, 3), Math.min(Math.max(transform.originX + 5, 5), viewport.width - 30), screenY - 4);
  }
  const origin = worldToScreen({ x: 0, y: 0 }, transform);
  ctx.fillStyle = palette.mutedText;
  ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
  if ([origin.x, origin.y].every(Number.isFinite)) {
    if (origin.y >= 0 && origin.y <= viewport.height) {
      ctx.fillText("x", viewport.width - 16, Math.max(14, Math.min(viewport.height - 8, origin.y - 8)));
    }
    if (origin.x >= 0 && origin.x <= viewport.width) {
      ctx.fillText("y", Math.max(5, Math.min(viewport.width - 16, origin.x + 8)), 14);
    }
  }
}

interface ResolvedObjectStyle {
  color: string;
  lineWidth: number;
  pointSize: number;
  fillOpacity: number | undefined;
  showLabel: boolean;
  halo: boolean;
}

function resolveObjectStyle(
  object: GeoObject,
  palette: MathLabPalette,
  selected: boolean,
): ResolvedObjectStyle {
  const style = object.style || {};
  const fallbackColor = object.type === "function"
    ? palette.circle
    : isPolygon(object)
      ? palette.polygonStroke
      : isCircle(object)
        ? palette.circle
        : isConic(object) || object.type === "arc"
          ? palette.circle
        : isNativeCoordinateAxis(object)
          ? palette.axis
        : isLinear(object)
          ? palette.line
          : isPoint(object)
            ? palette.point
            : palette.measurement;
  const fallbackLineWidth = isPolygon(object) ? 1.8 : isNativeCoordinateAxis(object) ? 1.5 : 2;
  const fallbackPointSize = 4.5;
  const fallbackFillOpacity = isPolygon(object) ? 0.16 : undefined;
  return {
    color: style.color || fallbackColor,
    lineWidth: style.lineWidth ?? fallbackLineWidth,
    pointSize: style.pointSize ?? fallbackPointSize,
    fillOpacity: style.fillOpacity ?? fallbackFillOpacity,
    showLabel: style.showLabel !== false,
    halo: selected,
  };
}

/** 选中光晕：同一条路径上先描一层半透明粗线，再描主体，保证选中状态醒目。 */
function strokeWithSelection(
  ctx: CanvasRenderingContext2D,
  palette: MathLabPalette,
  color: string,
  lineWidth: number,
  selected: boolean,
) {
  if (selected) {
    ctx.strokeStyle = hexWithAlpha(palette.selection, 0.32);
    ctx.lineWidth = lineWidth + 7;
    ctx.stroke();
  }
  ctx.strokeStyle = selected ? palette.selection : color;
  ctx.lineWidth = selected ? lineWidth + 1.2 : lineWidth;
  ctx.stroke();
}

function drawSelectionHandles(
  ctx: CanvasRenderingContext2D,
  palette: MathLabPalette,
  handles: Vec2[],
) {
  for (const handle of handles) {
    ctx.beginPath();
    ctx.arc(handle.x, handle.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = palette.background;
    ctx.fill();
    ctx.strokeStyle = palette.selection;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
}

function drawObjects(
  ctx: CanvasRenderingContext2D,
  document: GeoDocument,
  transform: ViewTransform,
  viewport: { width: number; height: number },
  palette: MathLabPalette,
  selectedId: string | null,
  selectedIds: string[] = [],
) {
  const selectedSet = new Set([...selectedIds, ...(selectedId ? [selectedId] : [])]);
  for (const object of document.objects) {
    if (!object.visible) continue;
    const selected = selectedSet.has(object.id);
    const style = resolveObjectStyle(object, palette, selected);
    if (object.type === "function") {
      const left = (0 - transform.originX) / transform.scale;
      const right = (viewport.width - transform.originX) / transform.scale;
      const segments = functionSamples(object, left, right, 280);
      for (const segment of segments) {
        ctx.beginPath();
        segment.forEach((point, index) => {
          const screen = worldToScreen(point, transform);
          if (index === 0) ctx.moveTo(screen.x, screen.y);
          else ctx.lineTo(screen.x, screen.y);
        });
        strokeWithSelection(ctx, palette, style.color, style.lineWidth, selected);
      }
      const sampleX = left + (right - left) * 0.82;
      const sample = segmentForLabel(object, sampleX);
      if (sample !== null && style.showLabel) {
        const screen = worldToScreen({ x: sampleX, y: sample }, transform);
        ctx.fillStyle = palette.text;
        ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillText(`${object.label}(x) = ${object.expression}`, screen.x + 6, screen.y - 6);
      }
      continue;
    }
    if (isPolygon(object)) {
      const worldPoints = polygonPoints(document, object);
      const points = worldPoints.map((point) => worldToScreen(point, transform));
      if (points.length < 3) continue;
      ctx.beginPath();
      points.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.closePath();
      const fillAlpha = style.fillOpacity ?? 0.16;
      ctx.fillStyle = selected
        ? hexWithAlpha(palette.selection, Math.min(1, fillAlpha + 0.14))
        : hexWithAlpha(style.color, fillAlpha);
      ctx.fill();
      strokeWithSelection(ctx, palette, style.color, style.lineWidth, selected);
      if (selected) drawSelectionHandles(ctx, palette, points);
      continue;
    }
    if (object.type === "arc") {
      const arc = resolveArcGeometry(document, object);
      if (!arc) continue;
      const center = worldToScreen(arc.center, transform);
      const radius = arc.radius * transform.scale;
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius, -arc.start, -arc.end, true);
      if (style.fillOpacity !== undefined && style.fillOpacity > 0) {
        ctx.lineTo(center.x, center.y);
        ctx.closePath();
        ctx.fillStyle = hexWithAlpha(style.color, style.fillOpacity);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(center.x, center.y, radius, -arc.start, -arc.end, true);
      }
      strokeWithSelection(ctx, palette, style.color, style.lineWidth, selected);
      if (style.showLabel) {
        const label = formatMeasurement(document, object);
        const anchor = measurementAnchor2D(document, object);
        if (label && anchor) {
          const screen = worldToScreen(anchor, transform);
          ctx.fillStyle = style.color;
          ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.fillText(label, screen.x, screen.y);
        }
      }
      continue;
    }
    if (isConic(object)) {
      for (const segment of conicSamples2D(document, object)) {
        if (segment.length < 2) continue;
        ctx.beginPath();
        segment.forEach((point, index) => {
          const screen = worldToScreen(point, transform);
          if (index === 0) ctx.moveTo(screen.x, screen.y);
          else ctx.lineTo(screen.x, screen.y);
        });
        strokeWithSelection(ctx, palette, style.color, style.lineWidth, selected);
      }
      if (style.showLabel) {
        const anchor = measurementAnchor2D(document, object);
        if (anchor) {
          const screen = worldToScreen(anchor, transform);
          ctx.fillStyle = style.color;
          ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.fillText(object.label, screen.x + 5, screen.y - 5);
        }
      }
      continue;
    }
    if (isCircle(object)) {
      const circle = resolveCircleGeometry(document, object.id);
      if (!circle) continue;
      const center = worldToScreen(circle.center, transform);
      const radius = circle.radius * transform.scale;
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
      if (style.fillOpacity !== undefined && style.fillOpacity > 0) {
        ctx.fillStyle = selected
          ? hexWithAlpha(palette.selection, Math.min(1, style.fillOpacity + 0.14))
          : hexWithAlpha(style.color, style.fillOpacity);
        ctx.fill();
      }
      strokeWithSelection(ctx, palette, style.color, style.lineWidth, selected);
      if (selected) {
        drawSelectionHandles(ctx, palette, [
          center,
          { x: center.x + radius, y: center.y },
        ]);
      }
      continue;
    }
    if (isLinear(object)) {
      const bounds = linearBounds(document, object, viewport, transform);
      if (!bounds) continue;
      ctx.setLineDash(object.type === "line" && !isNativeCoordinateAxis(object) ? [8, 5] : object.kind === "parallel" || object.kind === "perpendicular" ? [6, 4] : []);
      ctx.beginPath();
      ctx.moveTo(bounds.x1, bounds.y1);
      ctx.lineTo(bounds.x2, bounds.y2);
      strokeWithSelection(ctx, palette, style.color, style.lineWidth, selected);
      ctx.setLineDash([]);
      if (object.style?.axis && !isNativeCoordinateAxis(object)) {
        const from = { x: bounds.x1, y: bounds.y1 };
        const to = extendScreenAxis(from, { x: bounds.x2, y: bounds.y2 });
        ctx.strokeStyle = selected ? palette.selection : style.color;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
      if (object.type === "ray" || object.style?.arrow && !isNativeCoordinateAxis(object)) {
        drawArrowHead(
          ctx,
          { x: bounds.x1, y: bounds.y1 },
          object.style?.axis ? extendScreenAxis(
            { x: bounds.x1, y: bounds.y1 },
            { x: bounds.x2, y: bounds.y2 },
          ) : object.type === "ray" ? {
            x: bounds.x1 + (bounds.x2 - bounds.x1) * 0.001,
            y: bounds.y1 + (bounds.y2 - bounds.y1) * 0.001,
          } : { x: bounds.x2, y: bounds.y2 },
          selected ? palette.selection : style.color,
        );
      }
      if (object.style?.axisName) {
        const nativeAxis = isNativeCoordinateAxis(object);
        const origin = worldToScreen({ x: 0, y: 0 }, transform);
        const label = nativeAxis
          ? object.style.axisName === "x"
            ? { x: viewport.width - 16, y: Math.max(14, Math.min(viewport.height - 8, origin.y - 8)) }
            : { x: Math.max(5, Math.min(viewport.width - 16, origin.x + 8)), y: 14 }
          : axisLabelScreenPoint(
            { x: bounds.x1, y: bounds.y1 },
            { x: bounds.x2, y: bounds.y2 },
          );
        ctx.fillStyle = selected ? palette.selection : palette.text;
        ctx.font = "italic 14px ui-serif, Georgia, serif";
        ctx.fillText(object.style.axisName, label.x, label.y);
      }
      if (selected && object.type === "segment") {
        drawSelectionHandles(ctx, palette, [
          { x: bounds.x1, y: bounds.y1 },
          { x: bounds.x2, y: bounds.y2 },
        ]);
      }
      continue;
    }
    if (isPoint(object)) {
      const coordinates = pointById(document, object.id);
      if (!coordinates) continue;
      const screen = worldToScreen(coordinates, transform);
      const radius = style.pointSize;
      if (selected) {
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, radius + 5.5, 0, Math.PI * 2);
        ctx.fillStyle = hexWithAlpha(palette.selection, 0.26);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, selected ? radius + 1.5 : radius, 0, Math.PI * 2);
      ctx.fillStyle = object.style?.color
        ? hexWithAlpha(object.style.color, 0.6)
        : object.kind === "free"
          ? palette.pointFill
          : palette.dependentPoint;
      ctx.fill();
      ctx.lineWidth = selected ? 2.4 : 1.6;
      ctx.strokeStyle = selected ? palette.selection : style.color;
      ctx.stroke();
      if (style.showLabel) {
        ctx.fillStyle = palette.text;
        ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
        ctx.fillText(object.label, screen.x + radius + 4, screen.y - radius - 4);
      }
      continue;
    }
    if (object.type === "length" || object.type === "angle" || object.type === "area") {
      const label = formatMeasurement(document, object);
      if (!label) continue;
      if (object.type === "length") {
        const first = pointById(document, object.parents[0]);
        const second = pointById(document, object.parents[1]);
        if (first && second) {
          const a = worldToScreen(first, transform);
          const b = worldToScreen(second, transform);
          ctx.strokeStyle = selected ? palette.selection : style.color;
          ctx.lineWidth = selected ? 2 : 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      if (object.type === "angle") {
        const vertex = pointById(document, object.parents[1]);
        const first = pointById(document, object.parents[0]);
        const second = pointById(document, object.parents[2]);
        if (vertex && first && second) {
          const center = worldToScreen(vertex, transform);
          const start = Math.atan2(-(first.y - vertex.y), first.x - vertex.x);
          const end = Math.atan2(-(second.y - vertex.y), second.x - vertex.x);
          ctx.strokeStyle = selected ? palette.selection : style.color;
          ctx.lineWidth = selected ? 2.4 : 1.4;
          ctx.setLineDash(selected ? [5, 3] : []);
          ctx.beginPath();
          ctx.arc(center.x, center.y, 26, start, end, false);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      const anchor = measurementAnchor2D(document, object);
      if (anchor && style.showLabel) {
        const screen = worldToScreen(anchor, transform);
        ctx.fillStyle = palette.background;
        ctx.globalAlpha = 0.82;
        ctx.fillRect(screen.x - 34, screen.y - 12, 92, 20);
        ctx.globalAlpha = 1;
        ctx.fillStyle = selected ? palette.selection : style.color;
        ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillText(label, screen.x - 30, screen.y + 3);
      }
    }
  }
}

function segmentForLabel(object: Extract<GeoObject, { type: "function" }>, x: number): number | null {
  const samples = functionSamples(object, x - 0.05, x + 0.05, 2);
  const point = samples[0]?.find((item) => Math.abs(item.x - x) < 0.2);
  return point ? point.y : null;
}

function drawPendingDraft(
  ctx: CanvasRenderingContext2D,
  document: GeoDocument,
  pendingIds: string[],
  draft: DraftState,
  tool: Tool2D,
  transform: ViewTransform,
  palette: MathLabPalette,
) {
  const pendingPoints = pendingIds
    .map((id) => pointById(document, id))
    .filter((point): point is Vec2 => Boolean(point))
    .map((point) => worldToScreen(point, transform));
  ctx.strokeStyle = palette.draft;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);

  if ((tool === "polygon" || tool === "regular-polygon") && pendingPoints.length >= 2) {
    ctx.beginPath();
    pendingPoints.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    if (draft.to) ctx.lineTo(draft.to.x, draft.to.y);
    ctx.stroke();
  } else if (pendingPoints.length === 1 && draft.to) {
    ctx.beginPath();
    ctx.moveTo(pendingPoints[0].x, pendingPoints[0].y);
    ctx.lineTo(draft.to.x, draft.to.y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const point of pendingPoints) {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 6.5, 0, Math.PI * 2);
    ctx.strokeStyle = palette.draft;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  if (draft.from && draft.to && tool !== "move" && tool !== "point") {
    ctx.beginPath();
    ctx.arc(draft.to.x, draft.to.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = palette.draft;
    ctx.fill();
  }
}

/** 页面工具栏通过该句柄控制画布视图，工具按钮尺寸不受画布缩放影响。 */
export interface GeoCanvas2DHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
}

export const GeoCanvas2D = forwardRef<GeoCanvas2DHandle, GeoCanvas2DProps>(function GeoCanvas2D({
  document,
  tool,
  pendingIds,
  selectedId,
  selectedIds = [],
  palette,
  showGrid,
  showAxes = true,
  fullscreen = false,
  readOnly = false,
  fill = false,
  hideControls = false,
  hideHint = false,
  onShowGridChange,
  onToolClick,
  onSelectObject,
  onPointDragStart,
  onPointDrag,
  onPointDragEnd,
}: GeoCanvas2DProps, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [viewport, setViewport] = useState(DEFAULT_VIEWPORT);
  const [transform, setTransform] = useState<ViewTransform>({
    scale: 48,
    originX: DEFAULT_VIEWPORT.width / 2,
    originY: DEFAULT_VIEWPORT.height / 2,
  });
  const [draft, setDraft] = useState<DraftState>({ from: null, to: null });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport({
          width: Math.max(readOnly ? 1 : 320, Math.round(rect.width)),
          height: Math.max(readOnly ? 1 : 360, Math.round(rect.height)),
        });
      }
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      observer.observe(container);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [readOnly]);

  useEffect(() => {
    setTransform((current) => ({
      ...current,
      originX: viewport.width / 2,
      originY: viewport.height / 2,
    }));
    // Re-center only when the viewport itself changes substantially.
  }, [viewport.width, viewport.height]);

  useEffect(() => {
    setDraft({ from: null, to: null });
  }, [tool, pendingIds.length]);

  const localPoint = useCallback((clientX: number, clientY: number): Vec2 => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: clientX, y: clientY };
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? viewport.width / rect.width : 1;
    const scaleY = rect.height > 0 ? viewport.height / rect.height : 1;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }, [viewport.height, viewport.width]);

  const handleWheel = useCallback((event: WheelEvent) => {
    if (readOnly) return;
    event.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? viewport.width / rect.width : 1;
    const scaleY = rect.height > 0 ? viewport.height / rect.height : 1;
    const pointer = {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
    setTransform((current) => {
      const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
      const nextScale = Math.min(240, Math.max(10, current.scale * factor));
      const worldBefore = {
        x: (pointer.x - current.originX) / current.scale,
        y: (current.originY - pointer.y) / current.scale,
      };
      return {
        scale: nextScale,
        originX: pointer.x - worldBefore.x * nextScale,
        originY: pointer.y + worldBefore.y * nextScale,
      };
    });
  }, [readOnly, viewport.height, viewport.width]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || readOnly) return;
    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, [handleWheel, readOnly]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    canvas.width = Math.round(viewport.width * dpr);
    canvas.height = Math.round(viewport.height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, viewport.width, viewport.height);
    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, viewport.width, viewport.height);
    const drawableDocument = withNativeCoordinateAxes(document, showAxes);
    if (showGrid || showAxes) drawGrid(ctx, transform, viewport, palette, showGrid, showAxes);
    drawObjects(ctx, drawableDocument, transform, viewport, palette, selectedId, selectedIds);
    if (tool !== "move") {
      drawPendingDraft(ctx, document, pendingIds, draft, tool, transform, palette);
    }
  }, [document, draft, palette, pendingIds, selectedId, selectedIds, showAxes, showGrid, tool, transform, viewport]);

  const finishClick = useCallback((screen: Vec2) => {
    const world = {
      x: (screen.x - transform.originX) / transform.scale,
      y: (transform.originY - screen.y) / transform.scale,
    };
    const interactiveDocument = withNativeCoordinateAxes(document, showAxes);
    const pointHit = nearestPoint2D(interactiveDocument, screen, transform);
    const objectHit = pointHit ? null : nonPointHit2D(interactiveDocument, screen, transform, viewport);
    const hitId = pointHit || objectHit || hitTest2D(interactiveDocument, screen, transform, viewport);
    if (tool === "move") {
      onSelectObject(hitId);
      return;
    }
    if (!hitId) onSelectObject(null);
    onToolClick({
      world,
      screen,
      transform,
      viewport,
      pointId: pointHit,
      objectId: objectHit,
      hitId,
    });
  }, [document, onSelectObject, onToolClick, showAxes, tool, transform, viewport]);

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (readOnly) return;
    if (event.button !== undefined && event.button !== 0) return;
    const screen = localPoint(event.clientX, event.clientY);
    const pointHit = nearestPoint2D(document, screen, transform);
    const pointObject = pointHit ? document.objects.find((object) => object.id === pointHit) : null;
    const canDragPoint = pointHit && isPoint(pointObject) && (pointObject.kind === "free" || pointObject.kind === "on-curve");
    const target = event.currentTarget;
    try {
      target.setPointerCapture?.(event.pointerId);
    } catch {
      // jsdom 不实现 pointer capture，测试环境可忽略。
    }
    if (canDragPoint && pointHit) {
      dragRef.current = {
        kind: "point",
        pointerId: event.pointerId,
        pointId: pointHit,
        lastX: screen.x,
        lastY: screen.y,
        startX: screen.x,
        startY: screen.y,
        moved: false,
      };
      return;
    }
    dragRef.current = {
      kind: "pan",
      pointerId: event.pointerId,
      lastX: screen.x,
      lastY: screen.y,
      startX: screen.x,
      startY: screen.y,
      moved: false,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (readOnly) return;
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const screen = localPoint(event.clientX, event.clientY);
    const dx = screen.x - drag.lastX;
    const dy = screen.y - drag.lastY;
    if (Math.hypot(screen.x - drag.startX, screen.y - drag.startY) > 4) drag.moved = true;
    if (drag.kind === "point" && drag.pointId) {
      if (!drag.moved) return;
      if (!drag.started) {
        drag.started = true;
        onPointDragStart(drag.pointId);
      }
      onPointDrag(drag.pointId, {
        x: (screen.x - transform.originX) / transform.scale,
        y: (transform.originY - screen.y) / transform.scale,
      });
    } else {
      setTransform((current) => ({
        ...current,
        originX: current.originX + dx,
        originY: current.originY + dy,
      }));
    }
    drag.lastX = screen.x;
    drag.lastY = screen.y;
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (readOnly) return;
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const screen = localPoint(event.clientX, event.clientY);
    if (drag.kind === "point" && drag.pointId) {
      if (drag.started) {
        onPointDragEnd();
        return;
      }
      if (!drag.moved) finishClick(screen);
      return;
    }
    if (!drag.moved) finishClick(screen);
  };

  const handlePointerMoveHover = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (readOnly || dragRef.current) return;
    if (tool === "move" || tool === "point") return;
    const screen = localPoint(event.clientX, event.clientY);
    setDraft((current) => ({ ...current, to: screen }));
    if (pendingIds.length === 0) {
      setDraft({ from: null, to: screen });
    }
  };

  const zoomBy = useCallback((factor: number) => {
    setTransform((current) => {
      const center = { x: viewport.width / 2, y: viewport.height / 2 };
      const world = {
        x: (center.x - current.originX) / current.scale,
        y: (current.originY - center.y) / current.scale,
      };
      const nextScale = Math.min(240, Math.max(10, current.scale * factor));
      return {
        scale: nextScale,
        originX: center.x - world.x * nextScale,
        originY: center.y + world.y * nextScale,
      };
    });
  }, [viewport.height, viewport.width]);

  const resetView = useCallback(() => {
    setTransform({
      scale: 48,
      originX: viewport.width / 2,
      originY: viewport.height / 2,
    });
  }, [viewport.height, viewport.width]);

  useImperativeHandle(ref, () => ({
    zoomIn: () => zoomBy(1.2),
    zoomOut: () => zoomBy(1 / 1.2),
    resetView,
  }), [resetView, zoomBy]);

  const cursorClass = tool === "move" ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair";
  const gridLabel = showGrid ? "隐藏网格" : "显示网格";

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative w-full overflow-hidden bg-paper",
        fill ? "h-full w-full" : cn(
          "rounded-xl border border-ink-100",
          fullscreen ? "h-[calc(100vh-200px)] min-h-[520px]" : "h-[62vh] min-h-[420px]",
        ),
      )}
      data-testid="geo-canvas-2d-container"
    >
      <canvas
        ref={canvasRef}
        data-testid="geo-canvas-2d"
        aria-label="二维几何作图画布"
        role="img"
        style={{ width: viewport.width, height: viewport.height }}
        className={cn("block select-none", readOnly ? "cursor-default" : cn("touch-none", cursorClass))}
        onPointerDown={readOnly ? undefined : handlePointerDown}
        onPointerMove={readOnly ? undefined : (event) => {
          handlePointerMove(event);
          handlePointerMoveHover(event);
        }}
        onPointerUp={readOnly ? undefined : handlePointerUp}
        onPointerCancel={readOnly ? undefined : handlePointerUp}
        onPointerLeave={readOnly ? undefined : () => {
          if (!dragRef.current) setDraft({ from: null, to: null });
        }}
      />
      {!readOnly && !hideControls && (
      <div className="absolute left-3 top-3 flex flex-col gap-1 rounded-lg border border-ink-100 bg-paper/95 p-1 shadow-card backdrop-blur">
        <button
          type="button"
          title="放大画布"
          aria-label="放大画布"
          onClick={() => zoomBy(1.2)}
          className="rounded p-1.5 text-ink-600 hover:bg-mist hover:text-ink-900"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="缩小画布"
          aria-label="缩小画布"
          onClick={() => zoomBy(1 / 1.2)}
          className="rounded p-1.5 text-ink-600 hover:bg-mist hover:text-ink-900"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="重置视图"
          aria-label="重置视图"
          onClick={resetView}
          className="rounded p-1.5 text-ink-600 hover:bg-mist hover:text-ink-900"
        >
          <LocateFixed className="h-4 w-4" />
        </button>
        <button
          type="button"
          title={gridLabel}
          aria-label={gridLabel}
          aria-pressed={showGrid}
          onClick={() => onShowGridChange(!showGrid)}
          className={cn(
            "rounded p-1.5 hover:bg-mist hover:text-ink-900",
            showGrid ? "text-gold-700" : "text-ink-400",
          )}
        >
          <Grid2x2 className="h-4 w-4" />
        </button>
      </div>
      )}
      {!readOnly && !hideHint && (
      <div className="pointer-events-none absolute bottom-2 left-3 rounded bg-paper/85 px-2 py-1 text-[11px] text-ink-500">
        平移：拖动画布 · 缩放：滚轮 · 连续点击可多选，空白点击清空 · 拖动点更新依赖对象
      </div>
      )}
    </div>
  );
});

export function geometryExpressionHint(document: GeoDocument): { id: string; label: string; description: string }[] {
  return document.objects.map((object) => {
    const coordinates = pointCoordinatesLabel(document, object);
    const info = objectValue(document, object);
    return {
      id: object.id,
      label: object.label,
      description: coordinates || info.definition,
    };
  });
}
