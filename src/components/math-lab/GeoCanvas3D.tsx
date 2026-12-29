import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Grid2x2, LocateFixed, Minus, Plus, Rotate3d } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DEFAULT_CAMERA,
  isEdge3D,
  resolveEdgeLine3,
  resolveFacePlane3,
  isFace3D,
  isMeasure3D,
  isCircle3D,
  isSphere3D,
  isSurface3D,
  isPoint3D,
  movePoint3,
  panCamera,
  polygonNormal3,
  projectPoint3,
  resolvePoint3,
  rotateCamera,
  screenToPlaneZ,
  solidObjectValue,
  solidPoints,
  zoomCamera,
  dot3,
  normalize3,
  type Camera3D,
  type ProjectedPoint3,
  type SolidDocument,
  type Vec3,
} from "@/lib/geometry3d";
import { formatNumber } from "@/lib/expression";
import { hexWithAlpha, type MathLabPalette } from "./palette";
import { drawExtended3DObjects } from "./MathLabCanvas3DExtras";
import { isEdgeOccluded3D } from "@/lib/geometry3d-occlusion";
import { axisLabelScreenPoint, extendScreenAxis } from "@/lib/math-lab-classroom";

import type { Tool3D } from "@/lib/geometry3d-tools";
export type { Tool3D } from "@/lib/geometry3d-tools";

export interface Canvas3DClickPayload {
  document: SolidDocument;
  pyramid?: boolean;
  tool: Tool3D;
  pointId: string | null;
  objectId: string | null;
  world: Vec3;
}

interface Canvas3DProps {
  document: SolidDocument;
  tool: Tool3D;
  pendingIds: string[];
  selectedId: string | null;
  palette: MathLabPalette;
  showGrid: boolean;
  /** 全屏（或页面内最大化）时让画布占满可用高度。 */
  fullscreen?: boolean;
  /** 只读预览：仅保留拖动旋转视角，禁用编辑与悬浮控制条。 */
  readOnly?: boolean;
  /** 嵌入课件等容器内铺满尺寸，不再限制最小高度。 */
  fill?: boolean;
  /** 嵌入课件时隐藏画布自带的悬浮控制条，由页面左侧工具栏统一提供。 */
  hideControls?: boolean;
  /** 隐藏左下角的操作说明注释。 */
  hideHint?: boolean;
  onShowGridChange: (visible: boolean) => void;
  onPointPicked: (payload: Canvas3DClickPayload) => void;
  onFaceComplete: (pointIds: string[]) => void;
  showAxes?: boolean;
  onSelectObject: (id: string | null) => void;
  onPointDrag: (document: SolidDocument, baseDocument: SolidDocument) => void;
}

interface DragState {
  kind: "point" | "orbit" | "pan";
  pointerId: number;
  pointId?: string;
  baseDocument?: SolidDocument;
  lastX: number;
  lastY: number;
  startX: number;
  startY: number;
  moved: boolean;
}

const DEFAULT_SIZE = { width: 960, height: 560 };
const POINT_HIT_RADIUS = 12;

function hitPoint3D(
  document: SolidDocument,
  screenX: number,
  screenY: number,
  camera: Camera3D,
  center: { x: number; y: number },
  selectedId: string | null,
): { id: string; projected: ProjectedPoint3; distance: number } | null {
  let best: { id: string; projected: ProjectedPoint3; distance: number } | null = null;
  for (const object of document.objects) {
    if (!isPoint3D(object) || !object.visible || object.style?.hideAnchor && object.id !== selectedId) continue;
    const point = resolvePoint3(document, object.id);
    if (!point) continue;
    const projected = projectPoint3(point, camera, center);
    const delta = Math.hypot(projected.screenX - screenX, projected.screenY - screenY);
    if (delta <= POINT_HIT_RADIUS && (!best || delta < best.distance)) {
      best = { id: object.id, projected, distance: delta };
    }
  }
  return best;
}

function screenPointInPolygon(x: number, y: number, polygon: { screenX: number; screenY: number }[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const current = polygon[index];
    const last = polygon[previous];
    const crosses = (current.screenY > y) !== (last.screenY > y)
      && x < ((last.screenX - current.screenX) * (y - current.screenY))
        / (last.screenY - current.screenY || 1e-9) + current.screenX;
    if (crosses) inside = !inside;
  }
  return inside;
}

function distanceToScreenSegment(
  x: number,
  y: number,
  from: { screenX: number; screenY: number },
  to: { screenX: number; screenY: number },
): number {
  const dx = to.screenX - from.screenX;
  const dy = to.screenY - from.screenY;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < 1e-9) return Math.hypot(x - from.screenX, y - from.screenY);
  const t = Math.max(0, Math.min(1, ((x - from.screenX) * dx + (y - from.screenY) * dy) / lengthSquared));
  return Math.hypot(x - (from.screenX + dx * t), y - (from.screenY + dy * t));
}

function hitObject3D(
  document: SolidDocument,
  screenX: number,
  screenY: number,
  camera: Camera3D,
  center: { x: number; y: number },
): string | null {
  const point = hitPoint3D(document, screenX, screenY, camera, center, null);
  if (point) return point.id;
  let bestId: string | null = null;
  let bestDistance = 10;
  for (const object of document.objects) {
    if (!object.visible) continue;
    if (isEdge3D(object)) {
      const geometry = resolveEdgeLine3(document, object);
      const first = resolvePoint3(document, object.parents[0]);
      const second = resolvePoint3(document, object.parents[1]);
      if (!first || !second || !geometry) continue;
      const length = 20;
      const fromWorld = object.kind === "line" ? { x: geometry.origin.x - geometry.direction.x * length, y: geometry.origin.y - geometry.direction.y * length, z: geometry.origin.z - geometry.direction.z * length } : geometry.origin;
      const toWorld = { x: geometry.origin.x + geometry.direction.x * length, y: geometry.origin.y + geometry.direction.y * length, z: geometry.origin.z + geometry.direction.z * length };
      const from = projectPoint3(object.kind && object.kind !== "edge" ? fromWorld : first, camera, center);
      const to = projectPoint3(object.kind && object.kind !== "edge" ? toWorld : second, camera, center);
      const distance = distanceToScreenSegment(screenX, screenY, from, to);
      if (distance <= bestDistance) {
        bestDistance = distance;
        bestId = object.id;
      }
    }
  }
  if (bestId) return bestId;
  let bestExtra: { id: string; depth: number } | null = null;
  for (const object of document.objects) {
    if (!object.visible || !isCircle3D(object) && !isSphere3D(object) && !isSurface3D(object)) continue;
    const centerWorld = object.type === "sphere3d"
      ? resolvePoint3(document, object.parents[0])
      : object.parents.length > 0
        ? resolvePoint3(document, object.parents[0])
        : { x: 0, y: 0, z: 0 };
    if (!centerWorld) continue;
    const projected = projectPoint3(centerWorld, camera, center);
    const threshold = object.type === "sphere3d" ? 42 : 20;
    if (Math.hypot(projected.screenX - screenX, projected.screenY - screenY) <= threshold && (!bestExtra || projected.depth < bestExtra.depth)) bestExtra = { id: object.id, depth: projected.depth };
  }
  if (bestExtra) return bestExtra.id;
  let bestFaceId: string | null = null;
  let bestDepth = Number.POSITIVE_INFINITY;
  for (const object of document.objects) {
    if (!object.visible || !isFace3D(object)) continue;
    const worldPoints = solidPoints(document, object);
    if (worldPoints.length < 3) continue;
    const projected = worldPoints.map((worldPoint) => projectPoint3(worldPoint, camera, center));
    if (!screenPointInPolygon(screenX, screenY, projected)) continue;
    const depth = projected.reduce((sum, item) => sum + item.depth, 0) / projected.length;
    if (depth < bestDepth) {
      bestDepth = depth;
      bestFaceId = object.id;
    }
  }
  return bestFaceId;
}

function drawGrid3D(
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  center: { x: number; y: number },
  palette: MathLabPalette,
  showGrid: boolean,
  showAxes: boolean,
) {
  const extent = 6;
  ctx.lineWidth = 1;
  if (showGrid) for (let value = -extent; value <= extent; value += 1) {
    ctx.strokeStyle = value === 0 ? palette.gridMajor : palette.gridMinor;
    const horizontalStart = projectPoint3({ x: -extent, y: value, z: 0 }, camera, center);
    const horizontalEnd = projectPoint3({ x: extent, y: value, z: 0 }, camera, center);
    ctx.beginPath();
    ctx.moveTo(horizontalStart.screenX, horizontalStart.screenY);
    ctx.lineTo(horizontalEnd.screenX, horizontalEnd.screenY);
    ctx.stroke();
    const verticalStart = projectPoint3({ x: value, y: -extent, z: 0 }, camera, center);
    const verticalEnd = projectPoint3({ x: value, y: extent, z: 0 }, camera, center);
    ctx.beginPath();
    ctx.moveTo(verticalStart.screenX, verticalStart.screenY);
    ctx.lineTo(verticalEnd.screenX, verticalEnd.screenY);
    ctx.stroke();
  }
  if (!showAxes) return;
  const axes: { from: Vec3; to: Vec3; label: string }[] = [
    { from: { x: -extent, y: 0, z: 0 }, to: { x: extent, y: 0, z: 0 }, label: "x" },
    { from: { x: 0, y: -extent, z: 0 }, to: { x: 0, y: extent, z: 0 }, label: "y" },
    { from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: extent }, label: "z" },
  ];
  ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillStyle = palette.mutedText;
  for (const axis of axes) {
    const start = projectPoint3(axis.from, camera, center);
    const end = projectPoint3(axis.to, camera, center);
    ctx.strokeStyle = palette.axis;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(start.screenX, start.screenY);
    ctx.lineTo(end.screenX, end.screenY);
    ctx.stroke();
    ctx.fillText(axis.label, end.screenX + 4, end.screenY - 4);
  }
}

function shadeColor(hex: string, light: number): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  const factor = Math.max(0.45, Math.min(1.2, light));
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16);
    return Math.max(0, Math.min(255, Math.round(value * factor)));
  };
  return `rgb(${channel(1)}, ${channel(3)}, ${channel(5)})`;
}

interface DrawOptions {
  document: SolidDocument;
  camera: Camera3D;
  center: { x: number; y: number };
  viewport: { width: number; height: number };
  palette: MathLabPalette;
  showGrid: boolean;
  showAxes: boolean;
  selectedId: string | null;
  pendingIds: string[];
  draftPoint: Vec3 | null;
}

function drawScene(ctx: CanvasRenderingContext2D, options: DrawOptions) {
  const { document, camera, center, viewport, palette, showGrid, showAxes, selectedId, pendingIds, draftPoint } = options;
  ctx.clearRect(0, 0, viewport.width, viewport.height);
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, viewport.width, viewport.height);
  if (showGrid || showAxes) drawGrid3D(ctx, camera, center, palette, showGrid, showAxes);

  const lightDirection = normalize3({ x: 0.4, y: 0.6, z: 0.7 }) || { x: 0, y: 0, z: 1 };
  const faces: {
    id: string; color: string; points: ProjectedPoint3[]; depth: number;
    light: number; lineWidth: number; fillOpacity: number;
  }[] = [];
  const edges: {
    id: string; from: ProjectedPoint3; to: ProjectedPoint3; depth: number;
    color?: string; lineWidth?: number; hidden: boolean; arrow: boolean; axisName?: "x" | "y" | "z";
  }[] = [];
  const points: {
    id: string; label: string; free: boolean; projected: ProjectedPoint3;
    color?: string; pointSize: number; showLabel: boolean;
  }[] = [];
  const measures: {
    id: string; label: string; x: number; y: number; depth: number;
    color?: string; showLabel: boolean;
  }[] = [];
  const pendingSet = new Set(pendingIds);

  for (const object of document.objects) {
    if (!object.visible && !pendingSet.has(object.id)) continue;
    if (isPoint3D(object)) {
      if (object.style?.axisOrigin) continue;
      if (object.style?.hideAnchor && object.id !== selectedId && !pendingSet.has(object.id)) continue;
      const world = resolvePoint3(document, object.id);
      if (!world) continue;
      points.push({
        id: object.id,
        label: object.label,
        free: object.kind === "free",
        projected: projectPoint3(world, camera, center),
        color: object.style?.color,
        pointSize: object.style?.pointSize ?? 4.5,
        showLabel: object.style?.showLabel !== false,
      });
      continue;
    }
    if (isEdge3D(object)) {
      const first = resolvePoint3(document, object.parents[0]);
      const second = resolvePoint3(document, object.parents[1]);
      if (!first || !second) continue;
      const geometry = resolveEdgeLine3(document, object);
      let from = projectPoint3(first, camera, center);
      let projectedTo = projectPoint3(second, camera, center);
      if (geometry && object.kind && object.kind !== "edge") {
        const length = Math.max(viewport.width, viewport.height) * 2;
        const fromWorld = {
          x: geometry.origin.x - geometry.direction.x * length,
          y: geometry.origin.y - geometry.direction.y * length,
          z: geometry.origin.z - geometry.direction.z * length,
        };
        const toWorld = {
          x: geometry.origin.x + geometry.direction.x * length,
          y: geometry.origin.y + geometry.direction.y * length,
          z: geometry.origin.z + geometry.direction.z * length,
        };
        from = projectPoint3(fromWorld, camera, center);
        projectedTo = projectPoint3(toWorld, camera, center);
      }
      const tip = object.style?.axis
        ? extendScreenAxis(
            { x: from.screenX, y: from.screenY },
            { x: projectedTo.screenX, y: projectedTo.screenY },
          )
        : null;
      const to = tip ? { ...projectedTo, screenX: tip.x, screenY: tip.y } : projectedTo;
      edges.push({
        id: object.id,
        from,
        to,
        depth: (from.depth + to.depth) / 2,
        color: object.style?.color,
        lineWidth: object.style?.lineWidth,
        hidden: !object.style?.axis && isEdgeOccluded3D(document, object.id, camera, center),
        arrow: object.style?.arrow === true,
        axisName: object.style?.axisName,
      });
      continue;
    }
    if (isFace3D(object)) {
      const worldPoints = solidPoints(document, object);
      if (worldPoints.length < 3) continue;
      if (object.kind && !["polygon", "net", "extrusion"].includes(object.kind)) {
        const plane = resolveFacePlane3(document, object);
        if (plane) {
          const axis = Math.abs(plane.normal.z) < 0.8 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
          const direction = normalize3({ x: plane.normal.y * axis.z - plane.normal.z * axis.y, y: plane.normal.z * axis.x - plane.normal.x * axis.z, z: plane.normal.x * axis.y - plane.normal.y * axis.x }) || { x: 1, y: 0, z: 0 };
          const other = normalize3({ x: plane.normal.y * direction.z - plane.normal.z * direction.y, y: plane.normal.z * direction.x - plane.normal.x * direction.z, z: plane.normal.x * direction.y - plane.normal.y * direction.x }) || { x: 0, y: 1, z: 0 };
          const extent = 4;
          worldPoints.splice(0, worldPoints.length, ...[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b]) => ({ x: plane.origin.x + direction.x * extent * a + other.x * extent * b, y: plane.origin.y + direction.y * extent * a + other.y * extent * b, z: plane.origin.z + direction.z * extent * a + other.z * extent * b })));
        }
      }
      const projected = worldPoints.map((point) => projectPoint3(point, camera, center));
      const depth = projected.reduce((sum, point) => sum + point.depth, 0) / projected.length;
      const normal = polygonNormal3(worldPoints);
      const light = normal ? 0.55 + Math.abs(dot3(normal, lightDirection)) * 0.45 : 0.7;
      faces.push({
        id: object.id,
        color: object.style?.color || object.color,
        points: projected,
        depth,
        light,
        lineWidth: object.style?.lineWidth ?? 1.4,
        fillOpacity: object.style?.fillOpacity ?? palette.faceOpacity,
      });
      continue;
    }
    if (isMeasure3D(object)) {
      const value = solidObjectValue(document, object);
      const worldPoints = object.type === "area3d"
        ? (() => {
            const face = document.objects.find((item) => item.id === object.parents[0]);
            return face && isFace3D(face) ? solidPoints(document, face) : [];
          })()
        : object.parents
            .map((id) => resolvePoint3(document, id))
            .filter((point): point is Vec3 => Boolean(point));
      if (worldPoints.length === 0) continue;
      const anchor = {
        x: worldPoints.reduce((sum, point) => sum + point.x, 0) / worldPoints.length,
        y: worldPoints.reduce((sum, point) => sum + point.y, 0) / worldPoints.length,
        z: worldPoints.reduce((sum, point) => sum + point.z, 0) / worldPoints.length,
      };
      const projected = projectPoint3(anchor, camera, center);
      const label = value.value === null
        ? `${object.label} = —`
        : object.type === "angle3d"
          ? `${object.label} = ${formatNumber(value.value, 1)}°`
          : `${object.label} = ${formatNumber(value.value, 2)} ${value.unit}`;
      measures.push({
        id: object.id,
        label,
        x: projected.screenX,
        y: projected.screenY,
        depth: projected.depth,
        color: object.style?.color,
        showLabel: object.style?.showLabel !== false,
      });
    }
  }

  faces.sort((a, b) => b.depth - a.depth);
  edges.sort((a, b) => b.depth - a.depth);
  points.sort((a, b) => a.projected.depth - b.projected.depth);
  measures.sort((a, b) => a.depth - b.depth);

  for (const face of faces) {
    const selected = face.id === selectedId;
    ctx.beginPath();
    face.points.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.screenX, point.screenY);
      else ctx.lineTo(point.screenX, point.screenY);
    });
    ctx.closePath();
    ctx.fillStyle = hexWithAlpha(shadeColor(face.color, face.light), face.fillOpacity);
    ctx.fill();
    if (selected) {
      ctx.strokeStyle = hexWithAlpha(palette.selection, 0.34);
      ctx.lineWidth = face.lineWidth + 6;
      ctx.stroke();
    }
    ctx.strokeStyle = selected ? palette.selection : hexWithAlpha(face.color, 0.9);
    ctx.lineWidth = selected ? face.lineWidth + 1.2 : face.lineWidth;
    ctx.stroke();
    if (selected) {
      for (const point of face.points) {
        ctx.beginPath();
        ctx.arc(point.screenX, point.screenY, 4, 0, Math.PI * 2);
        ctx.fillStyle = palette.background;
        ctx.fill();
        ctx.strokeStyle = palette.selection;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
  }

  for (const edge of edges) {
    const selected = edge.id === selectedId;
    const pending = pendingSet.has(edge.id);
    const baseColor = edge.color || palette.line;
    const baseWidth = edge.lineWidth ?? 1.8;
    ctx.beginPath();
    ctx.moveTo(edge.from.screenX, edge.from.screenY);
    ctx.lineTo(edge.to.screenX, edge.to.screenY);
    ctx.setLineDash(pending || edge.hidden ? [6, 4] : []);
    if (selected) {
      ctx.strokeStyle = hexWithAlpha(palette.selection, 0.32);
      ctx.lineWidth = baseWidth + 7;
      ctx.stroke();
    }
    ctx.strokeStyle = selected ? palette.selection : pending ? palette.draft : baseColor;
    ctx.lineWidth = selected ? baseWidth + 1.2 : pending ? baseWidth + 0.8 : baseWidth;
    ctx.stroke();
    ctx.setLineDash([]);
    if (edge.arrow && !edge.hidden) {
      const angle = Math.atan2(edge.to.screenY - edge.from.screenY, edge.to.screenX - edge.from.screenX);
      const size = 10;
      ctx.beginPath();
      ctx.moveTo(edge.to.screenX, edge.to.screenY);
      ctx.lineTo(edge.to.screenX - Math.cos(angle - Math.PI / 6) * size, edge.to.screenY - Math.sin(angle - Math.PI / 6) * size);
      ctx.lineTo(edge.to.screenX - Math.cos(angle + Math.PI / 6) * size, edge.to.screenY - Math.sin(angle + Math.PI / 6) * size);
      ctx.closePath();
      ctx.fillStyle = selected ? palette.selection : baseColor;
      ctx.fill();
    }
    if (edge.axisName && !edge.hidden) {
      const label = axisLabelScreenPoint(
        { x: edge.from.screenX, y: edge.from.screenY },
        { x: edge.to.screenX, y: edge.to.screenY },
      );
      ctx.fillStyle = selected ? palette.selection : palette.text;
      ctx.font = "italic 14px ui-serif, Georgia, serif";
      ctx.fillText(edge.axisName, label.x, label.y);
    }
  }

  for (const point of points) {
    const selected = point.id === selectedId;
    const pending = pendingSet.has(point.id);
    const radius = selected ? point.pointSize + 1.5 : point.pointSize;
    if (selected) {
      ctx.beginPath();
      ctx.arc(point.projected.screenX, point.projected.screenY, radius + 5.5, 0, Math.PI * 2);
      ctx.fillStyle = hexWithAlpha(palette.selection, 0.26);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(point.projected.screenX, point.projected.screenY, radius, 0, Math.PI * 2);
    ctx.fillStyle = point.color
      ? hexWithAlpha(point.color, 0.65)
      : point.free
        ? palette.pointFill
        : palette.dependentPoint;
    ctx.fill();
    ctx.lineWidth = selected || pending ? 2.4 : 1.5;
    ctx.strokeStyle = selected || pending ? palette.selection : point.color || palette.point;
    ctx.stroke();
    if (point.showLabel) {
      ctx.fillStyle = palette.text;
      ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
      ctx.fillText(point.label, point.projected.screenX + radius + 4, point.projected.screenY - radius - 4);
    }
  }

  if (draftPoint) {
    const projected = projectPoint3(draftPoint, camera, center);
    const pendingPoints = pendingIds
      .map((id) => resolvePoint3(document, id))
      .filter((point): point is Vec3 => Boolean(point));
    if (pendingPoints.length > 0) {
      ctx.strokeStyle = palette.draft;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      pendingPoints.forEach((point, index) => {
        const screen = projectPoint3(point, camera, center);
        if (index === 0) ctx.moveTo(screen.screenX, screen.screenY);
        else ctx.lineTo(screen.screenX, screen.screenY);
      });
      ctx.lineTo(projected.screenX, projected.screenY);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    ctx.arc(projected.screenX, projected.screenY, 4, 0, Math.PI * 2);
    ctx.fillStyle = palette.draft;
    ctx.fill();
  }

  drawExtended3DObjects(ctx, document, camera, center, palette, selectedId);

  for (const measure of measures) {
    const selected = measure.id === selectedId;
    ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
    const width = ctx.measureText(measure.label).width + 12;
    ctx.fillStyle = palette.background;
    ctx.globalAlpha = 0.86;
    ctx.fillRect(measure.x - 6, measure.y - 14, width, 20);
    ctx.globalAlpha = 1;
    if (selected) {
      ctx.strokeStyle = palette.selection;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(measure.x - 6, measure.y - 14, width, 20);
    }
    if (measure.showLabel) {
      ctx.fillStyle = selected ? palette.selection : measure.color || palette.measurement;
      ctx.fillText(measure.label, measure.x, measure.y);
    }
  }
}

/** 页面工具栏通过该句柄控制三维视图，工具按钮尺寸不受画布缩放影响。 */
export interface GeoCanvas3DHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
  setView: (view: "front" | "top" | "side") => void;
  focusSelection: () => void;
}

export const GeoCanvas3D = forwardRef<GeoCanvas3DHandle, Canvas3DProps>(function GeoCanvas3D({
  document,
  tool,
  pendingIds,
  selectedId,
  palette,
  showGrid,
  showAxes = true,
  fullscreen = false,
  readOnly = false,
  fill = false,
  hideControls = false,
  hideHint = false,
  onShowGridChange,
  onPointPicked,
  onFaceComplete,
  onSelectObject,
  onPointDrag,
}: Canvas3DProps, ref) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [viewport, setViewport] = useState(DEFAULT_SIZE);
  const [camera, setCamera] = useState<Camera3D>(DEFAULT_CAMERA);
  const [draftPoint, setDraftPoint] = useState<Vec3 | null>(null);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport({
          width: Math.max(readOnly ? 1 : 320, Math.round(rect.width)),
          height: Math.max(readOnly ? 1 : 340, Math.round(rect.height)),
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
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    canvas.width = Math.round(viewport.width * dpr);
    canvas.height = Math.round(viewport.height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawScene(ctx, {
      document,
      camera,
      center: { x: viewport.width / 2, y: viewport.height / 2 },
      viewport,
      palette,
      showGrid,
      showAxes,
      selectedId,
      pendingIds,
      draftPoint,
    });
  }, [camera, document, draftPoint, palette, pendingIds, selectedId, showAxes, showGrid, viewport]);

  const localPoint = useCallback((clientX: number, clientY: number) => {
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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || readOnly) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.08 : 1 / 1.08;
      setCamera((current) => zoomCamera(current, factor));
    };
    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, [readOnly]);

  const center = { x: viewport.width / 2, y: viewport.height / 2 };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== undefined && event.button !== 0) return;
    const screen = localPoint(event.clientX, event.clientY);
    const hit = hitPoint3D(document, screen.x, screen.y, cameraRef.current, center, selectedId);
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // jsdom 不实现 pointer capture
    }
    if (!readOnly && tool === "move" && hit) {
      const point = document.objects.find((object) => object.id === hit.id);
      if (point && isPoint3D(point) && point.kind === "free") {
        dragRef.current = {
          kind: "point",
          pointerId: event.pointerId,
          pointId: hit.id,
          baseDocument: document,
          lastX: screen.x,
          lastY: screen.y,
          startX: screen.x,
          startY: screen.y,
          moved: false,
        };
        return;
      }
    }
    dragRef.current = {
      kind: !readOnly && event.shiftKey ? "pan" : "orbit",
      pointerId: event.pointerId,
      lastX: screen.x,
      lastY: screen.y,
      startX: screen.x,
      startY: screen.y,
      moved: false,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    const screen = localPoint(event.clientX, event.clientY);
    if (!drag) {
      if (!readOnly && tool !== "move" && tool !== "point") {
        setDraftPoint(screenToPlaneZ(screen.x, screen.y, cameraRef.current, center, 0));
      }
      return;
    }
    if (drag.pointerId !== event.pointerId) return;
    const dx = screen.x - drag.lastX;
    const dy = screen.y - drag.lastY;
    if (Math.hypot(screen.x - drag.startX, screen.y - drag.startY) > 4) drag.moved = true;
    if (drag.kind === "point" && drag.pointId && drag.baseDocument) {
      if (!drag.moved) return;
      const current = resolvePoint3(drag.baseDocument, drag.pointId);
      if (!current) return;
      const projected = projectPoint3(current, cameraRef.current, center);
      const scale = Math.max(projected.scale, 1e-6);
      const yaw = cameraRef.current.yaw;
      const pitch = cameraRef.current.pitch;
      const camX = dx / scale;
      const camY = -dy / scale;
      const cosYaw = Math.cos(yaw);
      const sinYaw = Math.sin(yaw);
      const cosPitch = Math.cos(pitch);
      const sinPitch = Math.sin(pitch);
      const z1 = camY * cosPitch;
      const y1 = camY * sinPitch;
      const delta = {
        x: camX * cosYaw + y1 * sinYaw,
        y: -camX * sinYaw + y1 * cosYaw,
        z: z1,
      };
      const next = movePoint3(drag.baseDocument, drag.pointId, {
        x: current.x + delta.x,
        y: current.y + delta.y,
        z: current.z + delta.z,
      });
      onPointDrag(next, drag.baseDocument);
    } else if (drag.kind === "pan") {
      setCamera((current) => panCamera(current, dx, dy));
    } else {
      setCamera((current) => rotateCamera(current, dx * 0.01, dy * 0.01));
    }
    drag.lastX = screen.x;
    drag.lastY = screen.y;
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.moved || readOnly) return;
    const screen = localPoint(event.clientX, event.clientY);
    const pointHit = hitPoint3D(document, screen.x, screen.y, cameraRef.current, center, selectedId);
    const objectHit = hitObject3D(document, screen.x, screen.y, cameraRef.current, center);
    if (pointHit || objectHit) {
      onSelectObject(objectHit);
      if (tool === "move") {
        onPointPicked({
          document, tool, pointId: pointHit?.id ?? null, objectId: objectHit, world: { x: 0, y: 0, z: 0 },
        });
        return;
      }
      if (pointHit) {
        onPointPicked({ document, tool, pointId: pointHit.id, objectId: objectHit, world: { x: 0, y: 0, z: 0 }, pyramid: event.shiftKey });
        return;
      }
      if (objectHit) {
        onPointPicked({ document, tool, pointId: null, objectId: objectHit, world: { x: 0, y: 0, z: 0 }, pyramid: event.shiftKey });
        return;
      }
    }
    if (tool === "move") {
      onSelectObject(null);
      return;
    }
    const world = screenToPlaneZ(screen.x, screen.y, cameraRef.current, center, 0);
    onPointPicked({ document, tool, pointId: null, objectId: null, world, pyramid: event.shiftKey });
  };

  const canCompleteFace = tool === "face" && pendingIds.length >= 3;

  useImperativeHandle(ref, () => ({
    zoomIn: () => setCamera((current) => zoomCamera(current, 1.15)),
    zoomOut: () => setCamera((current) => zoomCamera(current, 1 / 1.15)),
    resetView: () => setCamera(DEFAULT_CAMERA),
    setView: (view) => setCamera({ ...DEFAULT_CAMERA, yaw: view === "side" ? Math.PI / 2 : 0, pitch: view === "top" ? 1.45 : 0 }),
    focusSelection: () => {
      if (!selectedId) return;
      const point = resolvePoint3(document, selectedId);
      const target = point || document.objects.find((object) => object.id === selectedId)?.parents.map((id) => resolvePoint3(document, id)).filter((item): item is Vec3 => Boolean(item));
      if (!target) return;
      const centerPoint = Array.isArray(target)
        ? target.reduce((sum, item) => ({ x: sum.x + item.x / target.length, y: sum.y + item.y / target.length, z: sum.z + item.z / target.length }), { x: 0, y: 0, z: 0 })
        : target;
      setCamera((current) => {
        const projected = projectPoint3(centerPoint, current, { x: viewport.width / 2, y: viewport.height / 2 });
        return { ...current, panX: current.panX - (projected.screenX - viewport.width / 2), panY: current.panY - (projected.screenY - viewport.height / 2) };
      });
    },
  }), [document, selectedId, viewport.height, viewport.width]);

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
      data-testid="geo-canvas-3d-container"
      data-hidden-edge-ids={document.objects.filter((object) => isEdge3D(object) && isEdgeOccluded3D(document, object.id, camera, center)).map((object) => object.id).join(",")}
    >
      <canvas
        ref={canvasRef}
        data-testid="geo-canvas-3d"
        aria-label="三维几何作图画布"
        role="img"
        style={{ width: viewport.width, height: viewport.height }}
        className={cn("block select-none", readOnly ? "cursor-default" : "touch-none cursor-grab active:cursor-grabbing")}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => setDraftPoint(null)}
      />
      {!readOnly && !hideControls && (
      <div className="absolute left-3 top-3 flex flex-col gap-1 rounded-lg border border-ink-100 bg-paper/95 p-1 shadow-card backdrop-blur">
        <button
          type="button"
          title="放大视图"
          aria-label="放大三维视图"
          onClick={() => setCamera((current) => zoomCamera(current, 1.15))}
          className="rounded p-1.5 text-ink-600 hover:bg-mist hover:text-ink-900"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="缩小视图"
          aria-label="缩小三维视图"
          onClick={() => setCamera((current) => zoomCamera(current, 1 / 1.15))}
          className="rounded p-1.5 text-ink-600 hover:bg-mist hover:text-ink-900"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="重置视角"
          aria-label="重置三维视角"
          onClick={() => setCamera(DEFAULT_CAMERA)}
          className="rounded p-1.5 text-ink-600 hover:bg-mist hover:text-ink-900"
        >
          <Rotate3d className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="俯视对齐"
          aria-label="俯视对齐"
          onClick={() => setCamera((current) => ({ ...current, yaw: 0, pitch: 0.9, panX: 0, panY: 0 }))}
          className="rounded p-1.5 text-ink-600 hover:bg-mist hover:text-ink-900"
        >
          <LocateFixed className="h-4 w-4" />
        </button>
        <button
          type="button"
          title={showGrid ? "隐藏网格" : "显示网格"}
          aria-label={showGrid ? "隐藏三维网格" : "显示三维网格"}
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
      {canCompleteFace && !readOnly && !hideControls && (
        <div className="absolute right-3 top-3">
          <button
            type="button"
            onClick={() => onFaceComplete(pendingIds)}
            className="btn-gold px-3 py-1.5 text-xs"
          >
            完成面
          </button>
        </div>
      )}
      {!readOnly && !hideHint && (
      <div className="pointer-events-none absolute bottom-2 left-3 rounded bg-paper/85 px-2 py-1 text-[11px] text-ink-500">
        拖动空白处旋转视角 · Shift 拖动平移 · 滚轮缩放 · 拖动顶点改变立体形状
      </div>
      )}
    </div>
  );
});
