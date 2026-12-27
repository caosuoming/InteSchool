import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  ChevronDown,
  Eraser,
  GripVertical,
  MousePointer2,
  Pencil,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PAN_MIN_VISIBLE } from "@/lib/pan-offset";

const HOMEWORK_PEN_WIDTHS = [2, 3, 5, 8, 12];
const HOMEWORK_ERASER_WIDTHS = [10, 18, 28, 40, 64];
const HOMEWORK_PEN_COLORS = ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#ffffff", "#111111"];

export interface HomeworkAnnotationToolbarLabels {
  toolbar: string;
  browse: string;
  annotate: string;
  eraser: string;
  penWidth: string;
  eraserWidth: string;
  color: string;
  penSettings: string;
  eraserSettings: string;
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
  eraserWidth: number;
  canUndo: boolean;
  onBrowse: () => void;
  onAnnotate: () => void;
  onEraser: () => void;
  onColorChange: (color: string) => void;
  onPenWidthChange: (width: number) => void;
  onEraserWidthChange: (width: number) => void;
  onUndo: () => void;
  onClear: () => void;
  onClose: () => void;
  className?: string;
  /** 工具栏右侧追加的其他工具（例如缩放和全屏）。 */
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

function ToolWithSettings({ label, settingsLabel, active, expanded, onTool, onSettings, children, icon }: {
  label: string;
  settingsLabel: string;
  active: boolean;
  expanded: boolean;
  onTool: () => void;
  onSettings: () => void;
  children: ReactNode;
  icon: ReactNode;
}) {
  return (
    <div className="relative">
      <div className={cn(
        "relative flex h-9 items-center rounded-lg",
        active ? "bg-amber-400 text-black" : "bg-neutral-800 hover:bg-neutral-700",
      )}>
        <button type="button" aria-label={label} aria-pressed={active} onClick={onTool}
          className="flex h-full items-center rounded-l-lg px-2.5">
          {icon}
        </button>
        <button type="button" aria-label={settingsLabel} aria-expanded={expanded} aria-haspopup="dialog"
          title={settingsLabel} onClick={onSettings}
          className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-neutral-900 bg-neutral-600 text-white hover:bg-amber-400 hover:text-black">
          <ChevronDown className="h-2.5 w-2.5" aria-hidden="true" />
        </button>
      </div>
      {expanded && (
        <div role="dialog" aria-label={settingsLabel}
          className="absolute left-0 top-12 z-30 w-56 rounded-xl border border-white/15 bg-neutral-900 p-3 text-white shadow-2xl">
          {children}
        </div>
      )}
    </div>
  );
}

/** 图片、文档试卷与答案共用的浮动批注工具栏。 */
export function HomeworkAnnotationToolbar({
  labels,
  drawing,
  eraser,
  color,
  penWidth,
  eraserWidth,
  canUndo,
  onBrowse,
  onAnnotate,
  onEraser,
  onColorChange,
  onPenWidthChange,
  onEraserWidthChange,
  onUndo,
  onClear,
  onClose,
  className,
  children,
}: HomeworkAnnotationToolbarProps) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [settings, setSettings] = useState<"pen" | "eraser" | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);

  useEffect(() => {
    if (!settings) return;
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setSettings(null);
    };
    const keydown = (event: KeyboardEvent) => { if (event.key === "Escape") setSettings(null); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", keydown);
    };
  }, [settings]);

  const clampOffset = (
    origin: { x: number; y: number },
    delta: { x: number; y: number },
    rect: DragState["rect"],
  ) => {
    const viewportWidth = typeof window === "undefined" ? rect.width : window.innerWidth || rect.width;
    const viewportHeight = typeof window === "undefined" ? rect.height : window.innerHeight || rect.height;
    const clampAxis = (value: number, min: number, max: number) => Math.min(Math.max(min, max), Math.max(Math.min(min, max), value));
    const nextLeft = clampAxis(rect.left + origin.x + delta.x, PAN_MIN_VISIBLE - rect.width, viewportWidth - PAN_MIN_VISIBLE);
    const nextTop = clampAxis(rect.top + origin.y + delta.y, PAN_MIN_VISIBLE - rect.height, viewportHeight - PAN_MIN_VISIBLE);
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
    setOffset(clampOffset({ x: start.originX, y: start.originY }, { x: event.clientX - start.startX, y: event.clientY - start.startY }, start.rect));
  };

  const stopDragging = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    drag.current = null;
  };

  return (
    <div ref={rootRef} role="toolbar" aria-label={labels.toolbar} data-testid="homework-annotation-toolbar"
      className={cn("flex select-none items-center gap-1 rounded-xl border border-white/15 bg-neutral-900/95 p-1.5 text-white shadow-2xl touch-none", className)}
      style={{ translate: `${offset.x}px ${offset.y}px` }}
      onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={stopDragging}
      onPointerCancel={stopDragging} onLostPointerCapture={stopDragging}>
      <span title={labels.drag} aria-hidden="true" data-testid="homework-annotation-toolbar-handle"
        className="flex h-8 w-5 cursor-move items-center justify-center text-neutral-500 hover:text-neutral-300">
        <GripVertical className="h-4 w-4" />
      </span>
      <button type="button" aria-label={labels.browse} aria-pressed={!drawing} onClick={onBrowse}
        className={cn("flex h-9 items-center rounded-lg px-2 text-xs", !drawing ? "bg-amber-400 text-black" : "bg-neutral-800 hover:bg-neutral-700")}>
        <MousePointer2 className="h-4 w-4" />
      </button>
      <ToolWithSettings label={labels.annotate} settingsLabel={labels.penSettings}
        active={drawing && !eraser} expanded={settings === "pen"}
        onTool={onAnnotate} onSettings={() => setSettings((value) => value === "pen" ? null : "pen")}
        icon={<Pencil className="h-4 w-4" />}>
        <label className="flex items-center justify-between gap-3 text-xs">
          <span>{labels.color}</span>
          <input type="color" aria-label={labels.color} value={color} onChange={(event) => onColorChange(event.target.value)}
            className="h-8 w-12 cursor-pointer rounded bg-neutral-800" />
        </label>
        <div className="mt-2 flex gap-1.5" aria-label="常用批注颜色">
          {HOMEWORK_PEN_COLORS.map((value) => (
            <button type="button" key={value} aria-label={`使用颜色 ${value}`} aria-pressed={color === value}
              onClick={() => onColorChange(value)} className={cn("h-6 w-6 rounded-full border-2", color === value ? "border-amber-300" : "border-neutral-600")}
              style={{ backgroundColor: value }} />
          ))}
        </div>
        <label className="mt-3 flex items-center gap-2 text-xs">
          <span>{labels.penWidth}</span>
          <select aria-label={labels.penWidth} value={penWidth} onChange={(event) => onPenWidthChange(Number(event.target.value))}
            className="ml-auto rounded bg-neutral-800 px-2 py-1">
            {HOMEWORK_PEN_WIDTHS.map((width) => <option key={width} value={width}>{width}px</option>)}
          </select>
        </label>
      </ToolWithSettings>
      <ToolWithSettings label={labels.eraser} settingsLabel={labels.eraserSettings}
        active={drawing && eraser} expanded={settings === "eraser"}
        onTool={onEraser} onSettings={() => setSettings((value) => value === "eraser" ? null : "eraser")}
        icon={<Eraser className="h-4 w-4" />}>
        <label className="flex items-center gap-2 text-xs">
          <span>{labels.eraserWidth}</span>
          <select aria-label={labels.eraserWidth} value={eraserWidth} onChange={(event) => onEraserWidthChange(Number(event.target.value))}
            className="ml-auto rounded bg-neutral-800 px-2 py-1">
            {HOMEWORK_ERASER_WIDTHS.map((width) => <option key={width} value={width}>{width}px</option>)}
          </select>
        </label>
        <input type="range" aria-label={`${labels.eraserWidth}滑块`} min={4} max={80} step={2} value={eraserWidth}
          onChange={(event) => onEraserWidthChange(Number(event.target.value))} className="mt-3 w-full accent-amber-400" />
      </ToolWithSettings>
      <button type="button" aria-label={labels.undo} disabled={!canUndo} onClick={onUndo}
        className="rounded-lg bg-neutral-800 p-2 hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-30">
        <Undo2 className="h-4 w-4" />
      </button>
      <button type="button" aria-label={labels.clear} disabled={!canUndo} onClick={onClear}
        className="rounded-lg bg-neutral-800 p-2 hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-30">
        <Trash2 className="h-4 w-4" />
      </button>
      {children}
      <button type="button" aria-label={labels.close} onClick={onClose}
        className="rounded-lg bg-neutral-800 p-2 hover:bg-neutral-700">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export default HomeworkAnnotationToolbar;
