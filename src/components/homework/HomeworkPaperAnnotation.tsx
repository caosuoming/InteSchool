import { useEffect, useState, useRef, type PointerEvent, type ReactNode, type Dispatch, type SetStateAction } from "react";
import { createPortal } from "react-dom";
import { Eraser, MousePointer2, Pencil, Undo2, X } from "lucide-react";

type Point = { x: number; y: number };
export type Stroke = { points: Point[]; color: string; width?: number; kind?: "pen" | "eraser" };
const PEN_WIDTHS = [2, 3, 5];
const ERASER_WIDTH = 18;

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

/** A temporary classroom ink layer. The embedded paper stays scrollable in browse mode. */
export function HomeworkPaperAnnotation({ title, url, children, onClose }: {
  title: string;
  url: string;
  children?: ReactNode;
  onClose: () => void;
}) {
  const [drawing, setDrawing] = useState(false);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [color, setColor] = useState("#ef4444");
  const [penWidth, setPenWidth] = useState(3);
  const [eraser, setEraser] = useState(false);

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

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`课堂试卷批注：${title}`}
      className="fixed inset-0 z-[110] flex flex-col bg-neutral-950 p-2 text-white sm:p-4">
      <header className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-neutral-800 px-3 py-2">
        <strong className="mr-auto truncate text-sm">{title}</strong>
        <button type="button" onClick={() => setDrawing(false)} aria-label="浏览试卷"
          aria-pressed={!drawing} className={`rounded px-2 py-1.5 text-xs ${!drawing ? "bg-amber-400 text-black" : "bg-neutral-700"}`}>
          <MousePointer2 className="mr-1 inline h-4 w-4" />浏览
        </button>
        <button type="button" onClick={() => setDrawing(true)} aria-label="批注试卷"
          aria-pressed={drawing} className={`rounded px-2 py-1.5 text-xs ${drawing ? "bg-amber-400 text-black" : "bg-neutral-700"}`}>
          <Pencil className="mr-1 inline h-4 w-4" />批注
        </button>
        <button type="button" aria-label="橡皮擦" aria-pressed={eraser} onClick={() => { setEraser((value) => !value); setDrawing(true); }}
          className={`rounded p-2 ${eraser ? "bg-amber-400 text-black" : "bg-neutral-700"}`}>
          <Eraser className="h-4 w-4" />
        </button>
        <button type="button" aria-label="画笔" aria-pressed={!eraser} onClick={() => setEraser(false)}
          className={`rounded p-2 ${!eraser ? "bg-amber-400 text-black" : "bg-neutral-700"}`}>
          <Pencil className="h-4 w-4" />
        </button>
        <select aria-label="笔画粗细" value={penWidth} onChange={(event) => setPenWidth(Number(event.target.value))}
          className="h-8 rounded bg-neutral-700 px-2 text-xs">
          {PEN_WIDTHS.map((width) => <option key={width} value={width}>{width}px</option>)}
        </select>
        <input type="color" aria-label="批注笔颜色" value={color} onChange={(event) => setColor(event.target.value)}
          className="h-8 w-8 cursor-pointer" />
        <button type="button" aria-label="撤销批注" disabled={!strokes.length}
          onClick={() => setStrokes((current) => current.slice(0, -1))}
          className="rounded bg-neutral-700 p-2 disabled:opacity-30"><Undo2 className="h-4 w-4" /></button>
        <button type="button" aria-label="清空试卷批注" disabled={!strokes.length}
          onClick={() => setStrokes([])} className="rounded bg-neutral-700 p-2 disabled:opacity-30">
          <Eraser className="h-4 w-4" /></button>
        <button type="button" aria-label="关闭试卷批注" onClick={onClose} className="rounded bg-neutral-700 p-2">
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className={`min-h-0 flex-1 rounded-lg bg-white ${children ? "overflow-auto" : "relative overflow-hidden"}`}>
        <div className={`relative ${children ? "min-h-full" : "h-full"}`}>
        {children || <iframe src={url} title={`试卷：${title}`} className="absolute inset-0 h-full w-full border-0" />}
        <HomeworkInkLayer drawing={drawing} color={color} width={eraser ? ERASER_WIDTH : penWidth}
          kind={eraser ? "eraser" : "pen"} strokes={strokes} setStrokes={setStrokes} label="试卷批注画布" />
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] text-neutral-400">在浏览模式滚动文档，切换批注模式书写。批注仅在本次预览中保留。</p>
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
          onPointerDown={(event) => {
            if (!drawing || activePointer.current !== null || (event.button !== undefined && event.button !== 0)) return;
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
          {strokes.map((stroke, index) => {
            const strokeKind = stroke.kind || "pen";
            const strokeWidth = stroke.width || width * 2;
            if (strokeKind === "eraser") {
              if (stroke.points.length === 1) {
                return <circle key={index} cx={stroke.points[0].x} cy={stroke.points[0].y} r={strokeWidth}
                  fill="none" stroke="none" data-eraser="true" />;
              }
              return <path key={index} d={pathFromPoints(stroke.points)} fill="none" stroke="none"
                data-eraser="true" strokeWidth={strokeWidth} />;
            }
            if (stroke.points.length === 1) {
              return <circle key={index} cx={stroke.points[0].x} cy={stroke.points[0].y} r={strokeWidth / 2}
                fill={stroke.color} />;
            }
            return <path key={index} d={pathFromPoints(stroke.points)} fill="none" stroke={stroke.color}
              strokeWidth={strokeWidth} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />;
          })}
        </svg>
  );
}
