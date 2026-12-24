import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type PointerEvent as ReactPointerEvent } from "react";
import { Eye, Pin, Search, X } from "lucide-react";
import sanitizeHtml from "sanitize-html";
import { cleanBoardRichText } from "@/lib/board-rich-text";
import type { BoardDocument, BoardNode, BoardPort } from "@/types";
import { focusBoardNodes, type PositionedNode } from "./board-layout";
import { addBoardNodeAtPoint, canReparent, connectBoardPorts, edgeGeometry, portPoint, PORTS, type NodeBounds, type Point } from "./board-routing";
import { cn } from "@/lib/utils";
import { MathHtml } from "@/components/ui/MathHtml";
import { FREE_NODE_WIDTH, FREE_NODE_HEIGHT, FREE_NODE_HANDLE_SIZE, FREE_NODE_SELECTED_Z_INDEX, FREE_NODE_Z_INDEX, adjustFreeNode, freeNodeHandleScale, type FreeNodeHandle } from "./board-free-node";
import { GRID_MAJOR_STEP, GRID_MINOR_STEP, gridPosition, gridTicks, gridTileOrigin, type GridTick, type GridViewport } from "./board-grid";
import { genId } from "@/lib/service-utils";

export interface BoardPan { x: number; y: number }

interface BoardCanvasProps {
  board: BoardDocument;
  selectedNodeId?: string | null;
  selectedEdgeId?: string | null;
  onSelectNode?: (id: string) => void;
  onSelectEdge?: (id: string) => void;
  onChange?: (board: BoardDocument) => void;
  readonly?: boolean;
  classroom?: boolean;
  selectionMode?: boolean;
  renderBackgroundWriting?: () => ReactNode;
  renderFreeWriting?: (node: BoardNode) => ReactNode;
  onOpenFreeQuestion?: (node: BoardNode) => void;
  className?: string;
  /** 结构板书页面平移量，单位为视口宽高的倍数。 */
  pan?: BoardPan;
  onPanChange?: (pan: BoardPan) => void;
  /** 在空白结构板书背景上绘制淡坐标系与网格线。 */
  coordinateGrid?: boolean;
}

const portPositions: Record<BoardPort, { left: string; top: string }> = {
  "top-left": { left: "30%", top: "0%" },
  "top-right": { left: "70%", top: "0%" },
  "bottom-left": { left: "30%", top: "100%" },
  "bottom-right": { left: "70%", top: "100%" },
  left: { left: "0%", top: "50%" },
  right: { left: "100%", top: "50%" },
};

const PAN_LIMIT = 1.5;

function htmlNotes(html?: string) {
  return cleanBoardRichText(html || "");
}

function clampPan(value: number) {
  return Math.max(-PAN_LIMIT, Math.min(PAN_LIMIT, value));
}

/** 网格线极淡，仅作为书写的辅助参照；刻度线略深一点但仍低于坐标轴，刻度数字压到很低的对比度，避免干扰板书内容。 */
const GRID_MINOR_COLOR = "rgba(72, 101, 129, 0.02)";
const GRID_MAJOR_COLOR = "rgba(72, 101, 129, 0.04)";
const TICK_MINOR_COLOR = "rgba(72, 101, 129, 0.16)";
const TICK_MAJOR_COLOR = "rgba(72, 101, 129, 0.26)";
const TICK_LABEL_COLOR = "rgba(51, 78, 104, 0.22)";
const TICK_MINOR_LENGTH = 5;
const TICK_MAJOR_LENGTH = 10;
const TICK_LABEL_GAP = 9;

/** 刻度与数值标签：相对内容层中心（坐标原点）定位，随内容层平移一起移动。 */
function AxisTicks({ axis, ticks }: { axis: "x" | "y"; ticks: GridTick[] }) {
  return (
    <>
      {ticks.map((tick) => {
        const length = tick.major ? TICK_MAJOR_LENGTH : TICK_MINOR_LENGTH;
        const background = tick.major ? TICK_MAJOR_COLOR : TICK_MINOR_COLOR;
        const style: CSSProperties = axis === "x"
          ? { left: gridPosition(tick.offset), top: "50%", width: 1, height: length,
            transform: "translate(-50%, -50%)", background }
          : { left: "50%", top: gridPosition(tick.offset), width: length, height: 1,
            transform: "translate(-50%, -50%)", background };
        return <span key={`${axis}:${tick.offset}`} aria-hidden="true" data-grid-tick={axis}
          data-tick-major={tick.major ? "true" : undefined} data-tick-value={tick.value}
          className="absolute" style={style} />;
      })}
      {ticks.filter((tick) => tick.major).map((tick) => (
        <span key={`${axis}:label:${tick.offset}`} aria-hidden="true" data-grid-tick-label={axis}
          data-tick-value={tick.value} className="absolute select-none tabular-nums"
          style={axis === "x"
            ? { left: gridPosition(tick.offset), top: "50%", fontSize: 10, lineHeight: 1,
              color: TICK_LABEL_COLOR, transform: `translate(-50%, ${TICK_LABEL_GAP}px)` }
            : { left: "50%", top: gridPosition(tick.offset), fontSize: 10, lineHeight: 1,
              color: TICK_LABEL_COLOR, transform: `translate(calc(-100% - ${TICK_LABEL_GAP}px), -50%)` }}>
          {tick.value}
        </span>
      ))}
    </>
  );
}

function CoordinateGrid({ viewport, pan }: { viewport: GridViewport; pan: BoardPan }) {
  const xTicks = gridTicks(viewport.width, pan.x);
  // 纵轴按数学惯例向上为正，与横轴方向组成平面直角坐标系。
  const yTicks = gridTicks(viewport.height, pan.y, true);
  const tileOrigin = gridTileOrigin(viewport);
  return (
    <div data-testid="structure-board-grid" role="img" aria-label="平面直角坐标系"
      className="pointer-events-none absolute z-0 overflow-hidden"
      style={{ left: "-300%", top: "-300%", width: "700%", height: "700%" }}>
      <div data-testid="structure-board-grid-lines" className="absolute inset-0" style={{
        backgroundImage: [
          `linear-gradient(to right, ${GRID_MINOR_COLOR} 1px, transparent 1px)`,
          `linear-gradient(to bottom, ${GRID_MINOR_COLOR} 1px, transparent 1px)`,
          `linear-gradient(to right, ${GRID_MAJOR_COLOR} 1px, transparent 1px)`,
          `linear-gradient(to bottom, ${GRID_MAJOR_COLOR} 1px, transparent 1px)`,
        ].join(","),
        backgroundSize: `${GRID_MINOR_STEP}px ${GRID_MINOR_STEP}px, ${GRID_MINOR_STEP}px ${GRID_MINOR_STEP}px, ${GRID_MAJOR_STEP}px ${GRID_MAJOR_STEP}px, ${GRID_MAJOR_STEP}px ${GRID_MAJOR_STEP}px`,
        // 让细网格与主网格都穿过内容层中心（坐标原点），主刻度才会与主网格线重合。
        // background-position 只给一个值，CSS 会将其重复应用到全部四层渐变。
        backgroundPosition: tileOrigin,
      }} />
      <div data-testid="structure-board-axis-x"
        className="absolute left-0 right-0 top-1/2 h-px -translate-y-1/2 bg-ink-400/25" />
      <div data-testid="structure-board-axis-y"
        className="absolute bottom-0 left-1/2 top-0 w-px -translate-x-1/2 bg-ink-400/25" />
      <div aria-hidden="true" data-testid="structure-board-ticks-x" data-grid-axis="x">
        <AxisTicks axis="x" ticks={xTicks} />
      </div>
      <div aria-hidden="true" data-testid="structure-board-ticks-y" data-grid-axis="y">
        <AxisTicks axis="y" ticks={yTicks} />
      </div>
      <span aria-hidden="true" data-testid="structure-board-origin" className="absolute select-none"
        style={{ left: "50%", top: "50%", fontSize: 10, lineHeight: 1, color: TICK_LABEL_COLOR,
          transform: "translate(calc(-100% - 5px), 4px)" }}>O</span>
    </div>
  );
}

export function BoardCanvas({
  board, selectedNodeId, selectedEdgeId, onSelectNode, onSelectEdge, onChange, readonly = false, className, classroom = false, selectionMode = true, renderBackgroundWriting, renderFreeWriting, onOpenFreeQuestion, pan, onPanChange, coordinateGrid = false,
}: BoardCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const panX = pan?.x || 0;
  const panY = pan?.y || 0;
  const dragRef = useRef<{ id: string; startX: number; startY: number; originalX: number; originalY: number; moved: boolean } | null>(null);
  const freeDragRef = useRef<{ node: BoardNode; startX: number; startY: number; handle: FreeNodeHandle } | null>(null);
  const connectRef = useRef<{ id: string; port: BoardPort; startX: number; startY: number } | null>(null);
  const panDragRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const [preview, setPreview] = useState<{ start: Point; end: Point } | null>(null);
  const [measured, setMeasured] = useState<Record<string, NodeBounds>>({});
  const [query, setQuery] = useState("");
  const [viewport, setViewport] = useState<GridViewport>({ width: 0, height: 0 });
  // 调用方未受控地传入 selectedNodeId 时（课堂空白结构板书），在组件内部维护选中节点，
  // 让自由节点的“选中置顶”在选择模式下生效；一旦外部提供选中 id 就以外部为准。
  const [localSelectedId, setLocalSelectedId] = useState<string | null>(null);
  const controlledSelection = selectedNodeId !== undefined;
  const usesLocalSelection = !controlledSelection && selectionMode && board.kind === "structure";
  const activeSelectedId = controlledSelection ? selectedNodeId : (usesLocalSelection ? localSelectedId : null);
  const selectNode = (id: string) => {
    if (usesLocalSelection) setLocalSelectedId(id);
    onSelectNode?.(id);
  };
  const pannable = Boolean(classroom && selectionMode && onPanChange && !readonly);
  const positioned = useMemo(() => board.kind === "master"
    ? focusBoardNodes(board, activeSelectedId || board.rootNodeId)
    : board.nodes.filter((node) => !node.hidden).map((node) => ({ node, x: node.id === board.rootNodeId ? 50 : node.x,
      y: node.id === board.rootNodeId ? 9 : node.y, distance: 0 })),
  [board, activeSelectedId]);
  const byId = new Map(positioned.map((entry) => [entry.node.id, entry]));

  useLayoutEffect(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;
    const measure = () => {
      const root = content.getBoundingClientRect();
      if (!root.width || !root.height) return;
      const next: Record<string, NodeBounds> = {};
      content.querySelectorAll<HTMLElement>("[data-board-node-id]").forEach((element) => {
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        next[element.dataset.boardNodeId || ""] = {
          cx: (rect.left + rect.width / 2 - root.left) / root.width * 1000,
          cy: (rect.top + rect.height / 2 - root.top) / root.height * 600,
          width: rect.width / root.width * 1000, height: rect.height / root.height * 600,
        };
      });
      setMeasured((prev) => JSON.stringify(prev) === JSON.stringify(next) ? prev : next);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    content.querySelectorAll<HTMLElement>("[data-board-node-id]").forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [positioned]);

  // 视口尺寸变化时重新生成刻度，避免平移后刻度覆盖不到屏幕边缘。
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => {
      const rect = container.getBoundingClientRect();
      setViewport((prev) => prev.width === rect.width && prev.height === rect.height
        ? prev : { width: rect.width, height: rect.height });
    };
    measure();
    window.addEventListener("resize", measure);
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(measure);
      observer.observe(container);
    }
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, []);

  const bounds = (entry: PositionedNode): NodeBounds => measured[entry.node.id] || {
    cx: entry.x * 10, cy: entry.y * 6,
    width: Math.min(190, Math.max(90, (entry.node.hideLabel ? 0 : entry.node.label.length) * 14 + 24)),
    height: entry.node.richText || entry.node.imageUrl ? 105 : 46,
  };
  const lines = board.edges.flatMap((edge) => {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) return [];
    return [{ edge, geometry: edgeGeometry(bounds(from), bounds(to), edge) }];
  });

  const handleDown = (event: ReactPointerEvent<HTMLButtonElement>, node: BoardNode) => {
    if (readonly || classroom || !onChange || node.id === board.rootNodeId) return;
    dragRef.current = { id: node.id, startX: event.clientX, startY: event.clientY,
      originalX: node.x, originalY: node.y, moved: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const handleMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || !onChange || !containerRef.current) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.hypot(dx, dy) < 5 && !drag.moved) return;
    drag.moved = true;
    if (board.kind === "master") return;
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(4, Math.min(96, drag.originalX + dx / rect.width * 100));
    const y = Math.max(5, Math.min(95, drag.originalY + dy / rect.height * 100));
    onChange({ ...board, nodes: board.nodes.map((node) => node.id === drag.id ? { ...node, x, y } : node) });
  };
  const handleUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (board.kind !== "master" || !drag.moved || !onChange) return;
    const element = document.elementFromPoint?.(event.clientX, event.clientY);
    const targetId = element?.closest("[data-board-node-id]")?.getAttribute("data-board-node-id");
    if (!targetId || !canReparent(board.nodes, targetId, drag.id, board.rootNodeId)) return;
    const nodes = board.nodes.map((node) => node.id === drag.id ? { ...node, parentId: targetId } : node);
    const edges = [...board.edges.filter((edge) => edge.id !== `parent:${drag.id}`), {
      id: `parent:${drag.id}`, from: targetId, to: drag.id,
      style: "solid" as const, arrow: "forward" as const, route: "curve" as const,
    }];
    onChange({ ...board, nodes, edges });
  };
  const startFree = (event: ReactPointerEvent<HTMLElement>, node: BoardNode, handle: FreeNodeHandle = "move") => {
    if (!onChange || readonly) return;
    event.stopPropagation();
    event.preventDefault();
    selectNode(node.id);
    freeDragRef.current = { node, startX: event.clientX, startY: event.clientY, handle };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const moveFree = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = freeDragRef.current;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!drag || !onChange || !rect?.width || !rect.height) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const changes = adjustFreeNode(drag.node, drag.handle, dx, dy, rect.width, rect.height);
    onChange({ ...board, nodes: board.nodes.map((node) => node.id === drag.node.id ? { ...node, ...changes } : node) });
  };
  const endFree = () => { freeDragRef.current = null; };
  const startPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest("[data-board-node-id], [data-board-port], button, input, select, textarea")) return;
    // 在空白处按下鼠标时取消自由节点选中，避免被选中的节点一直压在最上层。
    if (usesLocalSelection) setLocalSelectedId(null);
    if (!pannable) return;
    event.preventDefault();
    panDragRef.current = { startX: event.clientX, startY: event.clientY, panX, panY };
    setPanning(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const movePan = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!drag || !onPanChange || !rect?.width || !rect.height) return;
    onPanChange({
      x: clampPan(drag.panX + (event.clientX - drag.startX) / rect.width),
      y: clampPan(drag.panY + (event.clientY - drag.startY) / rect.height),
    });
  };
  const endPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!panDragRef.current) return;
    panDragRef.current = null;
    setPanning(false);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const startConnection = (event: ReactPointerEvent<HTMLButtonElement>, id: string, port: BoardPort) => {
    if (readonly || !onChange) return;
    event.stopPropagation();
    event.preventDefault();
    const node = byId.get(id);
    if (!node) return;
    const start = portPoint(bounds(node), port);
    connectRef.current = { id, port, startX: event.clientX, startY: event.clientY };
    setPreview({ start, end: start });
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const moveConnection = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!connectRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width && rect.height) setPreview((prev) => prev ? ({ ...prev,
      end: { x: ((event.clientX - rect.left) / rect.width - panX) * 1000,
        y: ((event.clientY - rect.top) / rect.height - panY) * 600 } }) : prev);
  };
  const endConnection = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const source = connectRef.current;
    connectRef.current = null;
    setPreview(null);
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!source || !onChange) return;
    const element = document.elementFromPoint?.(event.clientX, event.clientY);
    const portButton = element?.closest<HTMLElement>("[data-board-port]");
    const toId = portButton?.dataset.boardNode;
    const toPort = portButton?.dataset.boardPort as BoardPort | undefined;
    if (toId && toPort && PORTS.includes(toPort)) {
      const next = connectBoardPorts(board, source.id, source.port, toId, toPort);
      if (next !== board) onChange(next);
      return;
    }
    // An accidental release over a node body or a sidebar must not create extra nodes.
    if (element?.closest("[data-board-node-id]") || !containerRef.current ||
      Math.hypot(event.clientX - source.startX, event.clientY - source.startY) < 8) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height || event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) return;
    const id = genId("board-node");
    onChange(addBoardNodeAtPoint(board, source.id, source.port,
      { x: ((event.clientX - rect.left) / rect.width - panX) * 100,
        y: ((event.clientY - rect.top) / rect.height - panY) * 100 }, id));
    selectNode(id);
  };
  const searchResults = query.trim() ? board.nodes.filter((node) =>
    `${node.label} ${sanitizeHtml(node.richText || "", { allowedTags: [], allowedAttributes: {} })}`
      .toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).slice(0, 12) : [];
  const pinned = board.nodes.filter((node) => node.pinned);
  const hidden = board.nodes.filter((node) => node.hidden);
  const reveal = (id: string) => {
    if (board.nodes.find((node) => node.id === id)?.hidden && onChange) {
      onChange({ ...board, nodes: board.nodes.map((node) => node.id === id ? { ...node, hidden: false } : node) });
    }
    selectNode(id);
    setQuery("");
  };

  return (
    <div ref={containerRef} role="group" aria-label={board.title}
      onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan}
      className={cn("relative isolate h-full w-full overflow-hidden rounded-lg bg-[#fbfaf6]",
        pannable ? cn("touch-none", panning ? "cursor-grabbing" : "cursor-grab") : "", className)}>
      <div ref={contentRef} data-testid="structure-board-content"
        className="absolute inset-0 z-[1]"
        style={{ transform: `translate(${panX * 100}%, ${panY * 100}%)` }}>
        {coordinateGrid && <CoordinateGrid viewport={viewport} pan={{ x: panX, y: panY }} />}
        <svg viewBox="0 0 1000 600" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
          <defs>
            <marker id={`board-arrow-end-${board.id}`} markerWidth="7" markerHeight="7" refX="7" refY="3.5" orient="auto" markerUnits="strokeWidth">
              <path d="M0 0 L7 3.5 L0 7" fill="none" stroke="#667085" strokeWidth="1.4" />
            </marker>
            <marker id={`board-arrow-start-${board.id}`} markerWidth="7" markerHeight="7" refX="0" refY="3.5" orient="auto-start-reverse" markerUnits="strokeWidth">
              <path d="M7 0 L0 3.5 L7 7" fill="none" stroke="#667085" strokeWidth="1.4" />
            </marker>
          </defs>
          {lines.map(({ edge, geometry }) => <g key={edge.id}>
            <path d={geometry.path} fill="none" stroke={edge.id === selectedEdgeId ? "#c28c26" : "#87909b"}
              strokeWidth={edge.style === "double" ? 4 : 1.9}
              strokeDasharray={edge.style === "dashed" ? "6 5" : undefined}
              markerStart={["reverse", "both"].includes(edge.arrow) ? `url(#board-arrow-start-${board.id})` : undefined}
              markerEnd={["forward", "both"].includes(edge.arrow) ? `url(#board-arrow-end-${board.id})` : undefined} />
            {edge.style === "double" && <path d={geometry.path} fill="none" stroke="#fbfaf6" strokeWidth={1.2} />}
          </g>)}
          {preview && <path d={`M${preview.start.x} ${preview.start.y} L${preview.end.x} ${preview.end.y}`}
            fill="none" stroke="#b88a35" strokeWidth="2" strokeDasharray="6 4" />}
        </svg>
        {!readonly && !classroom && <svg viewBox="0 0 1000 600" preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full" aria-label="板书连线">
          {lines.map(({ edge, geometry }) => <path key={edge.id} d={geometry.path}
            fill="none" stroke="transparent" strokeWidth="16" className="cursor-pointer"
            role="button" aria-label={`编辑连线 ${edge.id}`}
            onClick={() => onSelectEdge?.(edge.id)} />)}
        </svg>}
        {lines.filter(({ edge }) => edge.richText).map(({ edge, geometry }) => <div key={`text:${edge.id}`}
          className="absolute z-[5] max-w-[22%] -translate-x-1/2 -translate-y-1/2 rounded bg-white/90 px-1.5 py-0.5 text-center shadow-sm"
          style={{ left: `${geometry.midpoint.x / 10}%`, top: `${geometry.midpoint.y / 6}%`, fontSize: edge.fontSize || 13 }}
          onClick={() => !readonly && onSelectEdge?.(edge.id)}
          dangerouslySetInnerHTML={{ __html: htmlNotes(edge.richText) }} />)}
        {positioned.map(({ node, x, y, distance }) => {
          if (node.free && board.kind === "structure") {
            const selected = activeSelectedId === node.id;
            const freeWidth = node.freeWidth || FREE_NODE_WIDTH;
            const freeHeight = node.freeHeight || FREE_NODE_HEIGHT;
            // 角落手柄用反向缩放抵消节点的放缩，屏幕尺寸恒为 FREE_NODE_HANDLE_SIZE。
            const handleScale = freeNodeHandleScale(node.freeScale);
            return <div key={node.id} data-board-node-id={node.id}
            aria-label={node.label} data-free-node-selected={selected ? "true" : undefined}
            className={cn("pointer-events-auto absolute touch-none rounded border border-dashed border-ink-200 bg-transparent", selectionMode && "cursor-move", selected && "ring-2 ring-amber-500")}
            style={{ left: `${x}%`, top: `${y}%`, width: freeWidth, height: freeHeight,
              // 被选中的自由节点置于所有节点之上，避免被其他节点遮挡。
              zIndex: selected ? FREE_NODE_SELECTED_Z_INDEX : FREE_NODE_Z_INDEX,
              transform: `translate(-50%, -50%) scale(${node.freeScale || 1})` }}
            onClick={() => selectNode(node.id)}
            onDoubleClick={() => { if (node.freeQuestion && selectionMode) onOpenFreeQuestion?.(node); }}
            onPointerDown={(event) => { if (selectionMode && event.button === 0) startFree(event, node); }}
            onPointerMove={moveFree} onPointerUp={endFree} onPointerCancel={endFree}>
            <div className="absolute inset-0 overflow-hidden">
              <div className="pointer-events-none absolute break-words text-xs"
                style={{ left: 8 + (node.freeContentOffsetX || 0), top: 8 + (node.freeContentOffsetY || 0), fontSize: node.fontSize || 14, width: FREE_NODE_WIDTH - 16 }}>
                {!node.hideLabel && <div className="font-semibold">{node.label}</div>}
                {node.freeQuestion && <><MathHtml>{node.freeQuestion.stem}</MathHtml>{node.freeQuestion.options?.map((option, index) => <MathHtml key={index}>{option}</MathHtml>)}</>}
                {node.richText && <div dangerouslySetInnerHTML={{ __html: htmlNotes(node.richText) }} />}
                {node.imageUrl && <img src={node.imageUrl} alt={node.label} className="max-h-full max-w-full object-contain" />}
              </div>
              <div className="pointer-events-none absolute inset-0">
                {renderFreeWriting?.(node)}
              </div>
            </div>
            {!readonly && onChange && (["top-left", "bottom-left", "top-right", "bottom-right"] as const).map((corner) => {
              const resize = corner.endsWith("right");
              const top = corner.startsWith("top");
              return <button key={corner} type="button" aria-label={`${resize ? "缩放" : "移动"}自由节点 ${corner}`}
                data-free-node-handle={corner}
                className={cn("absolute z-30 touch-none rounded border border-dashed border-ink-200 bg-white/80", resize ? (top ? "cursor-nesw-resize" : "cursor-nwse-resize") : "cursor-move")}
                style={{ width: FREE_NODE_HANDLE_SIZE, height: FREE_NODE_HANDLE_SIZE,
                  // 手柄锚在节点内容框的角点上（自身中心对准角点），再按节点缩放系数的倒数缩放，使屏幕尺寸固定。
                  left: resize ? freeWidth : 0, top: top ? 0 : freeHeight,
                  transform: `translate(-50%, -50%) scale(${handleScale})` }}
                onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}
                onPointerDown={(event) => startFree(event, node, resize ? (top ? "top-right" : "bottom-right") : "move")}
                onPointerMove={(event) => { event.stopPropagation(); moveFree(event); }} onPointerUp={endFree} onPointerCancel={endFree} />;
            })}
            {!readonly && onChange && (["left", "right", "top", "bottom"] as const).map((side) => (
              <button key={side} type="button" aria-label={`调整自由节点显示区域 ${side}`}
                className={cn("absolute z-30 touch-none bg-transparent",
                  side === "left" || side === "right" ? cn("inset-y-3 w-2 cursor-ew-resize", side === "left" ? "-left-1" : "-right-1") :
                    cn("inset-x-3 h-2 cursor-ns-resize", side === "top" ? "-top-1" : "-bottom-1"))}
                onPointerDown={(event) => startFree(event, node, side)}
                onPointerMove={(event) => { event.stopPropagation(); moveFree(event); }} onPointerUp={endFree} onPointerCancel={endFree}
                onClick={(event) => event.stopPropagation()} />
            ))}
            </div>;
          }
          const root = node.id === board.rootNodeId;
          const selected = node.id === activeSelectedId;
          const fontSize = node.fontSize || (root && board.kind === "structure" ? 26 : board.kind === "master"
            ? Math.max(10, 17 - distance * 3) : 17);
          return <div key={node.id} data-board-node-id={node.id}
            className="pointer-events-none absolute z-10 w-max min-w-24 max-w-[19%]"
            style={{ left: `${x}%`, top: `${y}%`, transform: "translate(-50%, -50%)" }}>
            <button type="button" aria-label={`导图节点 ${node.label}`}
              onClick={() => selectNode(node.id)}
              onPointerDown={(event) => handleDown(event, node)} onPointerMove={handleMove} onPointerUp={handleUp}
              onPointerCancel={() => { dragRef.current = null; }}
              className={cn("pointer-events-auto w-full touch-none select-none rounded-lg border px-3 py-2 text-center leading-snug shadow-sm transition-colors",
                root && board.kind === "structure" ? "border-amber-400 bg-amber-50 font-bold text-ink-900"
                  : selected ? "border-amber-500 bg-amber-50 font-semibold text-ink-900"
                    : "border-ink-200 bg-white text-ink-700",
                !readonly && node.id !== board.rootNodeId && "cursor-grab active:cursor-grabbing")}
              style={{ fontSize, borderColor: node.borderColor,
                ...(node.borderVisible === false ? { borderWidth: 0 } : {}) }}>
              {!node.hideLabel && <span className="block break-words">{node.label}</span>}
              {node.pinned && <Pin size={12} aria-label="已固定" className="ml-auto text-amber-600" />}
              {node.imageUrl && <img src={node.imageUrl} alt={node.label} className="mt-1 max-h-24 w-full rounded object-contain" draggable={false} />}
              {node.hideLabel && !node.richText && !node.imageUrl && <span aria-hidden="true">{"\u00a0"}</span>}
              {node.richText && <span className="mt-1 block break-words text-left font-normal [&_img]:max-h-48 [&_img]:max-w-full [&_img]:object-contain"
                dangerouslySetInnerHTML={{ __html: htmlNotes(node.richText) }} />}
            </button>
            {!readonly && !classroom && onChange && PORTS.map((port) => <button type="button" key={port}
              data-board-node={node.id} data-board-port={port}
              aria-label={`连接点 ${node.label} ${port}`} title={`拖动连接：${port}`}
              onPointerDown={(event) => startConnection(event, node.id, port)}
              onPointerMove={moveConnection} onPointerUp={endConnection}
              onPointerCancel={() => { connectRef.current = null; setPreview(null); }}
              className="pointer-events-auto absolute z-20 flex h-3 w-3 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center rounded-full"
              style={portPositions[port]}><span aria-hidden="true" className="h-[2.4px] w-[2.4px] rounded-full border-[0.5px] border-amber-700 bg-white group-hover:bg-amber-100" /></button>)}
          </div>;
        })}
        {renderBackgroundWriting?.()}
      </div>
      {coordinateGrid && <div data-testid="structure-board-frame"
        className="pointer-events-none absolute inset-2 z-30 rounded-sm border-2 border-ink-400/60" />}
      {!readonly && !classroom && <div className="absolute bottom-3 left-3 z-30 w-52 max-w-[42%]">
        <div className="flex items-center gap-1 rounded-md border border-ink-200 bg-white/95 px-2 shadow-sm">
          <Search size={14} className="text-ink-400" />
          <input aria-label="搜索导图节点" placeholder="搜索节点..." value={query} onChange={(event) => setQuery(event.target.value)}
            className="min-w-0 flex-1 bg-transparent py-2 text-xs outline-none" />
          {query && <button aria-label="清空搜索" onClick={() => setQuery("")}><X size={12} /></button>}
        </div>
        {query && <div className="mt-1 max-h-48 overflow-y-auto rounded-md border bg-white shadow-md">
          {searchResults.length ? searchResults.map((node) => <button key={node.id} onClick={() => reveal(node.id)}
            className="block w-full truncate px-2 py-1.5 text-left text-xs hover:bg-amber-50">
            {node.label}{node.hidden ? "（已隐藏）" : ""}
          </button>) : <p className="p-2 text-xs text-ink-400">无匹配节点</p>}
        </div>}
      </div>}
      {(pinned.length > 0 || hidden.length > 0) && <div className="absolute bottom-3 right-3 z-30 max-h-44 w-40 max-w-[35%] overflow-y-auto rounded-lg border border-ink-200 bg-white/95 p-2 text-xs shadow-sm">
        {pinned.length > 0 && <div><div className="mb-1 flex items-center gap-1 font-medium text-ink-600"><Pin size={12} />图钉节点</div>
          {pinned.map((node) => <button type="button" key={node.id} onClick={() => reveal(node.id)}
            className="block w-full truncate rounded px-1 py-1 text-left hover:bg-amber-50">{node.label}</button>)}</div>}
        {hidden.length > 0 && !readonly && <div className={pinned.length ? "mt-2 border-t pt-2" : ""}>
          <div className="mb-1 flex items-center gap-1 font-medium text-ink-600"><Eye size={12} />隐藏节点</div>
          {hidden.map((node) => <button type="button" key={node.id} onClick={() => reveal(node.id)}
            className="block w-full truncate rounded px-1 py-1 text-left hover:bg-amber-50">{node.label} · 显示</button>)}
        </div>}
      </div>}
    </div>
  );
}
