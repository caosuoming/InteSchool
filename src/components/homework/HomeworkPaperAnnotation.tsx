import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from "react";
import { createPortal } from "react-dom";
import { HomeworkAnnotationToolbar, type HomeworkAnnotationToolbarLabels } from "./HomeworkAnnotationToolbar";
import { HomeworkFullscreenButton } from "./HomeworkFullscreenButton";
import { useFullscreen } from "@/hooks/useFullscreen";
import { clampPanPoint } from "@/lib/pan-offset";
import { cn } from "@/lib/utils";

type Point = { x: number; y: number };
export type Stroke = { points: Point[]; color: string; width?: number; kind?: "pen" | "eraser" };
const ERASER_WIDTH = 18;

const PAPER_TOOLBAR_LABELS: HomeworkAnnotationToolbarLabels = {
  toolbar: "试卷批注工具栏",
  browse: "浏览试卷",
  annotate: "批注试卷",
  eraser: "橡皮擦",
  penWidth: "笔画粗细",
  eraserWidth: "橡皮大小",
  color: "批注笔颜色",
  penSettings: "调整批注笔颜色和粗细",
  eraserSettings: "调整橡皮大小",
  undo: "撤销批注",
  clear: "清空试卷批注",
  close: "关闭试卷批注",
  drag: "按住拖动工具栏",
};

function homeworkStrokeSegments(strokes: readonly Stroke[]): Array<{
  from: number;
  to: number;
  pens: Array<{ stroke: Stroke; index: number }>;
  erasers: Array<{ stroke: Stroke; index: number }>;
}> {
  const result: Array<{
    from: number;
    to: number;
    pens: Array<{ stroke: Stroke; index: number }>;
    erasers: Array<{ stroke: Stroke; index: number }>;
  }> = [];
  let from = 0;
  for (let index = 0; index <= strokes.length; index += 1) {
    if (index !== strokes.length && strokes[index].kind !== "eraser") continue;
    if (index > from) {
      const pens = strokes.slice(from, index).flatMap((stroke, offset) =>
        stroke.kind === "eraser" ? [] : [{ stroke, index: from + offset }]);
      if (pens.length) result.push({
        from,
        to: index,
        pens,
        // 只应用本段之后的橡皮：之前的擦除不能掩盖后来新写的笔迹。
        erasers: strokes.slice(index).flatMap((stroke, laterIndex) =>
          stroke.kind === "eraser" ? [{ stroke, index: index + laterIndex }] : []),
      });
    }
    from = index + 1;
  }
  return result;
}

function pathFromPoints(points: Point[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y} L ${points[0].x + 0.01} ${points[0].y}`;
  const [first, ...rest] = points;
  const commands = [`M ${first.x} ${first.y}`];
  for (let index = 0; index < rest.length; index += 1) {
    const current = rest[index];
    const previous = points[index];
    const midX = (previous.x + current.x) / 2;
    const midY = (previous.y + current.y) / 2;
    commands.push(`Q ${previous.x} ${previous.y} ${midX} ${midY}`);
  }
  const last = rest[rest.length - 1];
  commands.push(`L ${last.x} ${last.y}`);
  return commands.join(" ");
}

interface PanDrag {
  id: number;
  x: number;
  y: number;
  originX: number;
  originY: number;
}

/** A temporary classroom ink layer. The embedded paper can be dragged around in browse mode. */
export function HomeworkPaperAnnotation({ title, url, children, onClose, toolbarExtras, zoom = 100, onZoomChange }: {
  title: string;
  url: string;
  children?: ReactNode;
  onClose: () => void;
  toolbarExtras?: ReactNode;
  zoom?: number;
  onZoomChange?: (zoom: number) => void;
}) {
  const [drawing, setDrawing] = useState(false);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [color, setColor] = useState("#ef4444");
  const [penWidth, setPenWidth] = useState(3);
  const [eraser, setEraser] = useState(false);
  const [eraserWidth, setEraserWidth] = useState(ERASER_WIDTH);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const drag = useRef<PanDrag | null>(null);
  const fullscreen = useFullscreen();

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const keydown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", keydown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", keydown);
    };
  }, [onClose]);

  const applyOffset = useCallback((next: { x: number; y: number }) => {
    const viewport = viewportRef.current?.getBoundingClientRect();
    const content = contentRef.current?.getBoundingClientRect();
    setOffset(clampPanPoint(
      next,
      { width: content?.width || 0, height: content?.height || 0 },
      { width: viewport?.width || 0, height: viewport?.height || 0 },
    ));
  }, []);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`课堂试卷批注：${title}`}
      className="fixed inset-0 z-[110] flex flex-col bg-neutral-950 p-2 text-white sm:p-4">
      <div className="relative min-h-0 flex-1">
        <div ref={viewportRef} data-testid="homework-paper-viewport"
          className={cn("h-full w-full rounded-lg bg-white", onZoomChange ? "overflow-auto" : "overflow-hidden")}>
          <div ref={contentRef} data-testid="homework-paper-content"
            className={cn(
              "relative w-full min-h-full touch-none",
              children ? "h-max" : "h-full",
              drawing ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing",
            )}
            style={{ translate: `${offset.x}px ${offset.y}px`, ...(onZoomChange ? { zoom: zoom / 100 } : {}) }}
            onPointerDown={(event) => {
              if (drawing || drag.current || (event.button !== undefined && event.button !== 0)) return;
              drag.current = {
                id: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                originX: offset.x,
                originY: offset.y,
              };
              event.currentTarget.setPointerCapture?.(event.pointerId);
            }}
            onPointerMove={(event) => {
              const start = drag.current;
              if (!start || start.id !== event.pointerId) return;
              applyOffset({
                x: start.originX + event.clientX - start.x,
                y: start.originY + event.clientY - start.y,
              });
            }}
            onPointerUp={(event) => {
              if (drag.current?.id === event.pointerId) drag.current = null;
            }}
            onPointerCancel={() => { drag.current = null; }}
            onLostPointerCapture={() => { drag.current = null; }}>
            {children || (
              <iframe src={url} title={`试卷：${title}`}
                className="pointer-events-none absolute inset-0 h-full w-full border-0" />
            )}
            <HomeworkInkLayer drawing={drawing} color={color} width={eraser ? eraserWidth : penWidth}
              kind={eraser ? "eraser" : "pen"} strokes={strokes} setStrokes={setStrokes} label="试卷批注画布" />
          </div>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-2 top-2 max-w-[45%] truncate rounded-lg bg-neutral-900/80 px-2 py-1 text-xs text-white sm:left-4 sm:top-4"
        >
          {title}
        </div>
        <HomeworkAnnotationToolbar
          labels={PAPER_TOOLBAR_LABELS}
          drawing={drawing}
          eraser={eraser}
          color={color}
          penWidth={penWidth}
          eraserWidth={eraserWidth}
          canUndo={strokes.length > 0}
          onBrowse={() => setDrawing(false)}
          onAnnotate={() => { setEraser(false); setDrawing(true); }}
          onEraser={() => { setEraser(true); setDrawing(true); }}
          onColorChange={setColor}
          onPenWidthChange={setPenWidth}
          onEraserWidthChange={setEraserWidth}
          onUndo={() => setStrokes((current) => current.slice(0, -1))}
          onClear={() => setStrokes([])}
          onClose={onClose}
          className="absolute right-2 top-2 sm:right-4 sm:top-4"
        >
          {toolbarExtras}
          <span className="mx-1 h-6 w-px bg-white/20" aria-hidden="true" />
          <HomeworkFullscreenButton fullscreen={fullscreen} />
        </HomeworkAnnotationToolbar>
      </div>
      <p className="mt-2 text-center text-[11px] text-neutral-400">
        浏览模式下按住试卷可上下左右拖动，直到快移出屏幕；切换批注模式即可书写。批注仅在本次预览中保留。
      </p>
    </div>, document.body,
  );
}

export function HomeworkInkLayer({ drawing, color, width = 3, kind = "pen", strokes, setStrokes, label }: {
  drawing: boolean;
  color: string;
  width?: number;
  kind?: "pen" | "eraser";
  strokes: Stroke[];
  setStrokes: Dispatch<SetStateAction<Stroke[]>>;
  label: string;
}) {
  const activePointer = useRef<number | null>(null);
  // 橡皮笔画放在遮罩里，涂过的地方会真正擦掉已画的批注；笔画本身仍留在历史里可撤销。
  const maskId = `homework-ink-mask-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const position = (event: PointerEvent<SVGSVGElement>): Point => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1000, ((event.clientX || 0) - bounds.left) * 1000 / Math.max(1, bounds.width))),
      y: Math.max(0, Math.min(1000, ((event.clientY || 0) - bounds.top) * 1000 / Math.max(1, bounds.height))),
    };
  };

  return (
        <svg aria-label={label} viewBox="0 0 1000 1000" preserveAspectRatio="none"
          className={`absolute inset-0 h-full w-full touch-none ${drawing ? "cursor-crosshair pointer-events-auto" : "pointer-events-none"}`}
          onPointerDown={(event) => {            if (!drawing || activePointer.current !== null || (event.button !== undefined && event.button !== 0)) return;
            activePointer.current = event.pointerId;
            event.currentTarget.setPointerCapture?.(event.pointerId);
            const start = position(event);
            setStrokes((current) => [...current, { points: [start], color, width, kind }]);
          }}
          onPointerMove={(event) => {
            if (!drawing || activePointer.current !== event.pointerId) return;
            const next = position(event);
            setStrokes((current) => current.map((stroke, index) => index === current.length - 1
              ? { ...stroke, points: [...stroke.points, next] } : stroke));
          }}
          onPointerUp={(event) => {
            activePointer.current = null;
            if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
          }} onPointerCancel={() => { activePointer.current = null; }} onLostPointerCapture={() => { activePointer.current = null; }}>
          <defs>
            {homeworkStrokeSegments(strokes).map((segment) => {
              if (!segment.erasers.length) return null;
              const id = `${maskId}-${segment.from}`;
              return (
                <mask key={id} id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="1000">
                  <rect x="0" y="0" width="1000" height="1000" fill="white" />
                  {segment.erasers.map(({ stroke, index }) => stroke.points.length === 1 ? (
                    <circle key={index} cx={stroke.points[0].x} cy={stroke.points[0].y}
                      r={(stroke.width || ERASER_WIDTH) / 2} fill="black" />
                  ) : (
                    <path key={index} d={pathFromPoints(stroke.points)} fill="none" stroke="black"
                      strokeWidth={stroke.width || ERASER_WIDTH} strokeLinecap="round" strokeLinejoin="round" />
                  ))}
                </mask>
              );
            })}
          </defs>
          {homeworkStrokeSegments(strokes).map((segment) => {
            const id = `${maskId}-${segment.from}`;
            return (
              <g key={id} mask={segment.erasers.length ? `url(#${id})` : null} data-pen-segment={segment.from}>
                {segment.pens.map(({ stroke, index }) => {
                  const strokeWidth = stroke.width || 3;
                  if (stroke.points.length === 1) {
                    return <circle key={index} data-stroke-index={index} cx={stroke.points[0].x} cy={stroke.points[0].y}
                      r={strokeWidth / 2} fill={stroke.color} />;
                  }
                  return <path key={index} data-stroke-index={index} d={pathFromPoints(stroke.points)}
                    fill="none" stroke={stroke.color} strokeWidth={strokeWidth} vectorEffect="non-scaling-stroke"
                    strokeLinecap="round" strokeLinejoin="round" />;
                })}
              </g>
            );
          })}
          {/* 不可见的橡皮路径仅用于操作历史与测试，实际擦除由各时间段遮罩执行。 */}
          {strokes.flatMap((stroke, index) => stroke.kind === "eraser" ? [stroke.points.length === 1 ? (
            <circle key={`eraser-${index}`} data-eraser="true" cx={stroke.points[0].x} cy={stroke.points[0].y}
              r={(stroke.width || ERASER_WIDTH) / 2} fill="none" stroke="none" />
          ) : (
            <path key={`eraser-${index}`} data-eraser="true" d={pathFromPoints(stroke.points)}
              fill="none" stroke="none" strokeWidth={stroke.width || ERASER_WIDTH} />
          )] : [])}
        </svg>
  );
}
