import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Eraser, GripVertical, MousePointer2, Pencil, Trash2, Undo2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { PAN_MIN_VISIBLE } from "@/lib/pan-offset";

const HOMEWORK_PEN_WIDTHS = [2, 3, 5];

export interface HomeworkAnnotationToolbarLabels {
  toolbar: string;
  browse: string;
  annotate: string;
  eraser: string;
  penWidth: string;
  color: string;
  undo: string;
  clear: string;
  close: string;
  drag: string;
}

export interface HomeworkAnnotationToolbarProps {
  labels: HomeworkAnnotationToolbarLabels;
  drawing: boolean;
  eraser: boolean;
  color: string;
  penWidth: number;
  canUndo: boolean;
  onBrowse: () => void;
  onAnnotate: () => void;
  onEraser: () => void;
  onColorChange: (color: string) => void;
  onPenWidthChange: (width: number) => void;
  onUndo: () => void;
  onClear: () => void;
  onClose: () => void;
  className?: string;
  /** 工具栏右侧追加的其他工具（例如图片缩放）。 */
  children?: ReactNode;
}

const INTERACTIVE_SELECTOR = "button, select, input, textarea, a, [role='button']";

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  rect: { left: number; top: number; width: number; height: number };
}

/**
 * 课堂试卷 / 图片批注共用的浮动工具栏。
 * 工具只保留一套：浏览、批注、橡皮、粗细、颜色、撤销、清空、关闭；
 * 工具栏整体可以按住拖动，并始终在屏幕内保留可见区域。
 */
export function HomeworkAnnotationToolbar({
  labels,
  drawing,
  eraser,
  color,
  penWidth,
  canUndo,
  onBrowse,
  onAnnotate,
  onEraser,
  onColorChange,
  onPenWidthChange,
  onUndo,
  onClear,
  onClose,
  className,
  children,
}: HomeworkAnnotationToolbarProps) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<DragState | null>(null);

  const clampOffset = (
    origin: { x: number; y: number },
    delta: { x: number; y: number },
    rect: DragState["rect"],
  ) => {
    const viewportWidth = typeof window === "undefined" ? rect.width : window.innerWidth || rect.width;
    const viewportHeight = typeof window === "undefined" ? rect.height : window.innerHeight || rect.height;
    // 工具栏可以拖到接近溢出屏幕，但始终在屏幕内保留 PAN_MIN_VISIBLE 宽的一条。
    const clampAxis = (value: number, min: number, max: number) => {
      const low = Math.min(min, max);
      const high = Math.max(min, max);
      return Math.min(high, Math.max(low, value));
    };
    const nextLeft = clampAxis(
      rect.left + origin.x + delta.x,
      PAN_MIN_VISIBLE - rect.width,
      viewportWidth - PAN_MIN_VISIBLE,
    );
    const nextTop = clampAxis(
      rect.top + origin.y + delta.y,
      PAN_MIN_VISIBLE - rect.height,
      viewportHeight - PAN_MIN_VISIBLE,
    );
    return { x: nextLeft - rect.left, y: nextTop - rect.top };
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== undefined && event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest(INTERACTIVE_SELECTOR)) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
      rect: { left: bounds.left - offset.x, top: bounds.top - offset.y, width: bounds.width, height: bounds.height },
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    setOffset(clampOffset(
      { x: start.originX, y: start.originY },
      { x: event.clientX - start.startX, y: event.clientY - start.startY },
      start.rect,
    ));
  };

  const stopDragging = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    drag.current = null;
  };

  return (
    <div
      role="toolbar"
      aria-label={labels.toolbar}
      data-testid="homework-annotation-toolbar"
      className={cn(
        "flex select-none items-center gap-1 rounded-xl border border-white/15 bg-neutral-900/95 p-1.5 text-white shadow-2xl touch-none",
        className,
      )}
      style={{ translate: `${offset.x}px ${offset.y}px` }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={stopDragging}
      onPointerCancel={stopDragging}
      onLostPointerCapture={stopDragging}
    >
      <span
        title={labels.drag}
        aria-hidden="true"
        data-testid="homework-annotation-toolbar-handle"
        className="flex h-8 w-5 cursor-move items-center justify-center text-neutral-500 hover:text-neutral-300"
      >
        <GripVertical className="h-4 w-4" />
      </span>
      <button
        type="button"
        aria-label={labels.browse}
        aria-pressed={!drawing}
        onClick={onBrowse}
        className={cn("flex h-9 items-center gap-1 rounded-lg px-2 text-xs", !drawing ? "bg-amber-400 text-black" : "bg-neutral-800 hover:bg-neutral-700")}
      >
        <MousePointer2 className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label={labels.annotate}
        aria-pressed={drawing && !eraser}
        onClick={onAnnotate}
        className={cn("flex h-9 items-center gap-1 rounded-lg px-2 text-xs", drawing && !eraser ? "bg-amber-400 text-black" : "bg-neutral-800 hover:bg-neutral-700")}
      >
        <Pencil className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label={labels.eraser}
        aria-pressed={drawing && eraser}
        onClick={onEraser}
        className={cn("flex h-9 items-center gap-1 rounded-lg px-2 text-xs", drawing && eraser ? "bg-amber-400 text-black" : "bg-neutral-800 hover:bg-neutral-700")}
      >
        <Eraser className="h-4 w-4" />
      </button>
      <select
        aria-label={labels.penWidth}
        value={penWidth}
        onChange={(event) => onPenWidthChange(Number(event.target.value))}
        className="h-9 rounded-lg bg-neutral-800 px-2 text-xs"
      >
        {HOMEWORK_PEN_WIDTHS.map((width) => <option key={width} value={width}>{width}px</option>)}
      </select>
      <input
        type="color"
        aria-label={labels.color}
        value={color}
        onChange={(event) => onColorChange(event.target.value)}
        className="h-8 w-8 cursor-pointer rounded bg-neutral-800"
      />
      <button
        type="button"
        aria-label={labels.undo}
        disabled={!canUndo}
        onClick={onUndo}
        className="rounded-lg bg-neutral-800 p-2 hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-30"
      >
        <Undo2 className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label={labels.clear}
        disabled={!canUndo}
        onClick={onClear}
        className="rounded-lg bg-neutral-800 p-2 hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-30"
      >
        <Trash2 className="h-4 w-4" />
      </button>
      {children}
      <button
        type="button"
        aria-label={labels.close}
        onClick={onClose}
        className="rounded-lg bg-neutral-800 p-2 hover:bg-neutral-700"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export default HomeworkAnnotationToolbar;
