import { createContext, memo, useContext, useMemo, useState, useCallback, type DragEvent, type ReactNode } from "react";
import { ChevronRight, ChevronDown, Folder, FolderOpen, FileText, Circle } from "lucide-react";
import type { TreeNode } from "@/types";
import { DirectoryMathName } from "./DirectoryMathName";
import { cn } from "@/lib/utils";
import { buildDirectoryTreeIndex, directoryCheckState, toggleDirectoryChecked, type DirectoryTreeIndex } from "./tree-index";

const EMPTY_IDS: string[] = [];
const EMPTY_CHECKED: ReadonlySet<string> = new Set();

interface TreeViewProps {
  data: TreeNode;
  checkable?: boolean;
  checkedIds?: string[];
  onCheck?: (ids: string[]) => void;
  /** 勾选节点时是否同时勾选其所有子节点。 */
  cascadeCheck?: boolean;
  selectedId?: string;
  onSelect?: (node: TreeNode) => void;
  showCount?: boolean;
  includeDescendantCounts?: boolean;
  showDoneCount?: boolean;
  showPendingCount?: boolean;
  showBasketCount?: boolean;
  className?: string;
  defaultExpandAll?: boolean;
  expandLevel?: number;
  highlightedIds?: string[];
  highlightAccent?: "gold" | "teal";
  renderNodeActions?: (node: TreeNode) => ReactNode;
  renderNodeConnections?: (node: TreeNode) => ReactNode;
  onNodeDrop?: (source: TreeNode, target: TreeNode) => void | Promise<void>;
  canDropNode?: (source: TreeNode, target: TreeNode) => boolean;
}

interface TreeNodeRowDisplayProps {
  node: TreeNode;
  depth: number;
  checkable?: boolean;
  selectedId?: string;
  onSelect?: (node: TreeNode) => void;
  showCount?: boolean;
  includeDescendantCounts?: boolean;
  showDoneCount?: boolean;
  showPendingCount?: boolean;
  showBasketCount?: boolean;
  highlightedIds?: string[];
  highlightAccent?: "gold" | "teal";
  renderNodeActions?: (node: TreeNode) => ReactNode;
  renderNodeConnections?: (node: TreeNode) => ReactNode;
  onNodeDrop?: (source: TreeNode, target: TreeNode) => void | Promise<void>;
}

interface TreeNodeRowProps extends TreeNodeRowDisplayProps {
  expanded: boolean;
  checked: boolean;
  partial: boolean;
  selected: boolean;
  highlighted: boolean;
  dragging: boolean;
  dropTarget: boolean;
  onToggle: (id: string) => void;
  onNodeCheck: (node: TreeNode) => void;
  onDragStart: (event: DragEvent<HTMLDivElement>, node: TreeNode) => void;
  onDragOver: (event: DragEvent<HTMLDivElement>, target: TreeNode) => void;
  onDrop: (event: DragEvent<HTMLDivElement>, target: TreeNode) => void;
  onDragEnd: () => void;
}

const TreeNodeRow = memo(function TreeNodeRow({
  node, depth, expanded, checked, partial, selected, highlighted, dragging, dropTarget,
  checkable = false, includeDescendantCounts = true,
  showCount = true, showDoneCount = false, showPendingCount = false, showBasketCount = false,
  highlightAccent = "gold", onSelect, renderNodeActions, renderNodeConnections, onNodeDrop,
  onToggle, onNodeCheck, onDragStart, onDragOver, onDrop, onDragEnd,
}: TreeNodeRowProps) {
  if (import.meta.env.MODE === "test") {
    const counts = (globalThis as typeof globalThis & { __treeViewRowRenders?: Record<string, number> }).__treeViewRowRenders
      || ((globalThis as typeof globalThis & { __treeViewRowRenders?: Record<string, number> }).__treeViewRowRenders = {});
    counts[node.id] = (counts[node.id] || 0) + 1;
  }
  const hasChildren = node.children.length > 0;
  const isRoot = node.id === "root";
  const showDirectCounts = !includeDescendantCounts && node.directCount !== undefined;
  const count = showDirectCounts ? node.directCount : node.count;
  const doneCount = showDirectCounts ? node.directDoneCount : node.doneCount;
  const masteryRate = showDirectCounts ? node.directMasteryRate : node.masteryRate;
  const pendingCount = showDirectCounts ? node.directPendingCount : node.pendingCount;
  const basketCount = showDirectCounts ? node.directBasketCount : node.basketCount;
  const indentDepth = isRoot ? 0 : node.level !== undefined ? node.level + 1 : depth;
  const context = useContext(TreeRenderContext);

  return (
    <div className="relative">
      <div
        data-search-match={highlighted ? "true" : undefined}
        data-drop-target={dropTarget ? "true" : undefined}
        draggable={Boolean(onNodeDrop && !isRoot)}
        className={cn(
          "flex items-center gap-1.5 py-1.5 px-2 rounded-md transition-colors group",
          !isRoot && "hover:bg-mist cursor-pointer",
          selected && "bg-gold-50 border border-gold-200",
          isRoot && "font-serif font-semibold text-ink-900",
          onNodeDrop && !isRoot && "cursor-grab active:cursor-grabbing",
          dragging && "opacity-40", dropTarget && "bg-gold-100 ring-2 ring-inset ring-gold-400",
          highlighted && (highlightAccent === "gold"
            ? "bg-gold-100/80 ring-1 ring-inset ring-gold-300" : "bg-teal-100/80 ring-1 ring-inset ring-teal-300"),
          renderNodeActions && "pr-14",
        )}
        style={{ paddingLeft: `${indentDepth * 16 + 8}px` }}
        onClick={() => !isRoot && onSelect?.(node)}
        onDragStart={(event) => onDragStart(event, node)}
        onDragOver={(event) => onDragOver(event, node)}
        onDrop={(event) => onDrop(event, node)}
        onDragEnd={onDragEnd}
      >
        {hasChildren ? (
          <button
            onClick={(event) => { event.stopPropagation(); onToggle(node.id); }}
            className="inline-flex h-[18px] w-[18px] flex-shrink-0 items-center justify-center rounded hover:bg-ink-100 text-ink-400"
            aria-label={`${expanded ? "收起" : "展开"}${node.name}`}
            aria-expanded={expanded}
          >
            {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
        ) : <span className="inline-block h-[18px] w-[18px] flex-shrink-0" />}

        {checkable && !isRoot && (
          <button
            onClick={(event) => { event.stopPropagation(); onNodeCheck(node); }}
            className="flex-shrink-0"
            aria-label={`${checked ? "取消勾选" : "勾选"}${node.name}`}
            aria-pressed={checked}
          >
            {checked ? (
              <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-gold-400 text-ink-900">
                <svg viewBox="0 0 12 12" className="w-3 h-3" fill="currentColor"><path d="M10 3L4.5 8.5 2 6l-.7.7L4.5 9.9 10.7 3.7z" /></svg>
              </span>
            ) : partial ? (
              <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-gold-400 text-ink-900"><span className="block w-2 h-0.5 bg-ink-900" /></span>
            ) : <span className="inline-block w-4 h-4 rounded border border-ink-300 bg-white" />}
          </button>
        )}

        <span className={cn("flex-shrink-0", node.type === "chapter" ? "text-gold-500" : "text-teal-400", isRoot && "text-ink-700")}>
          {isRoot ? <Folder className="w-4 h-4" /> : hasChildren
            ? expanded ? <FolderOpen className="w-4 h-4" /> : <Folder className="w-4 h-4" />
            : node.type === "chapter" ? <FileText className="w-4 h-4" /> : <Circle className="w-2.5 h-2.5 fill-current" />}
        </span>
        <span
          className={cn(
            "flex-1 whitespace-nowrap text-sm", isRoot ? "font-medium text-ink-900" : "text-ink-700",
            highlighted && (highlightAccent === "gold" ? "font-semibold text-gold-800" : "font-semibold text-teal-800"),
          )}
          title={node.name}
        ><DirectoryMathName>{node.name}</DirectoryMathName></span>

        {showCount && !isRoot && (
          <span className="text-xs font-mono flex-shrink-0 flex items-center gap-1">
            {showDoneCount && doneCount !== undefined && <span className="text-emerald-600">{doneCount}{masteryRate !== undefined && `（${Math.round(masteryRate * 100)}%）`}/</span>}
            {showPendingCount && pendingCount !== undefined && <span className="text-amber-700" title={`待做题 ${pendingCount}`}>待{pendingCount} /</span>}
            {showBasketCount && basketCount !== undefined && <span className="text-teal-700" title={`篮中题 ${basketCount}`}>篮{basketCount} /</span>}
            <span className="text-ink-400" title={`题目总数 ${count}`}>{count}</span>
          </span>
        )}
      </div>

      {renderNodeActions && <div className="absolute right-1 top-1.5 z-10">{renderNodeActions(node)}</div>}
      {renderNodeConnections && !isRoot && renderNodeConnections(node) && (
        <div className="pb-1" style={{ paddingLeft: `${indentDepth * 16 + 29}px` }}>{renderNodeConnections(node)}</div>
      )}
      {hasChildren && expanded && (
        <div className="animate-fade-in">
          {context && node.children.map((child) => <TreeNodeRow key={child.id} {...renderTreeNode(child, depth + 1, context)} />)}
        </div>
      )}
    </div>
  );
});

interface TreeDisplayOptions {
  checkable: boolean;
  selectedId?: string;
  onSelect?: (node: TreeNode) => void;
  showCount: boolean;
  includeDescendantCounts: boolean;
  showDoneCount: boolean;
  showPendingCount: boolean;
  showBasketCount: boolean;
  highlightAccent: "gold" | "teal";
  renderNodeActions?: (node: TreeNode) => ReactNode;
  renderNodeConnections?: (node: TreeNode) => ReactNode;
  onNodeDrop?: (source: TreeNode, target: TreeNode) => void | Promise<void>;
}

interface TreeRenderContextValue extends TreeDisplayOptions {
  index: DirectoryTreeIndex;
  checked: ReadonlySet<string>;
  cascadeCheck: boolean;
  expandedIds: ReadonlySet<string>;
  selectedId?: string;
  highlighted: ReadonlySet<string>;
  draggedNode: TreeNode | null;
  dropTargetId: string | null;
  canDrop: (source: TreeNode, target: TreeNode) => boolean;
  toggle: (id: string) => void;
  handleCheck: (node: TreeNode) => void;
  handleDragStart: (event: DragEvent<HTMLDivElement>, node: TreeNode) => void;
  handleDragOver: (event: DragEvent<HTMLDivElement>, target: TreeNode) => void;
  handleDrop: (event: DragEvent<HTMLDivElement>, target: TreeNode) => void;
  handleDragEnd: () => void;
}
const TreeRenderContext = createContext<TreeRenderContextValue | null>(null);

function renderTreeNode(node: TreeNode, depth: number, context: TreeRenderContextValue): TreeNodeRowProps {
  const ids = context.index.descendants.get(node.id) || [node.id];
  const checked = context.checked.has(node.id);
  const state = context.cascadeCheck
    ? directoryCheckState(ids, context.checked)
    : { checked, partial: !checked && ids.slice(1).some((id) => context.checked.has(id)) };
  return {
    node, depth, checkable: context.checkable,
    expanded: context.expandedIds.has(node.id), checked: state.checked, partial: state.partial,
    selected: context.selectedId === node.id, highlighted: context.highlighted.has(node.id),
    dragging: context.draggedNode?.id === node.id,
    dropTarget: context.dropTargetId === node.id && Boolean(context.draggedNode && context.canDrop(context.draggedNode, node)),
    onToggle: context.toggle, onNodeCheck: context.handleCheck,
    onDragStart: context.handleDragStart, onDragOver: context.handleDragOver,
    onDrop: context.handleDrop, onDragEnd: context.handleDragEnd,
    selectedId: context.selectedId, onSelect: context.onSelect, showCount: context.showCount,
    includeDescendantCounts: context.includeDescendantCounts, showDoneCount: context.showDoneCount,
    showPendingCount: context.showPendingCount, showBasketCount: context.showBasketCount,
    highlightAccent: context.highlightAccent, renderNodeActions: context.renderNodeActions,
    renderNodeConnections: context.renderNodeConnections, onNodeDrop: context.onNodeDrop,
  };
}

export function TreeView({
  data, checkable = false, checkedIds = EMPTY_IDS, onCheck, cascadeCheck = true, selectedId, onSelect,
  showCount = true, includeDescendantCounts = true, showDoneCount = false, showPendingCount = false,
  showBasketCount = false, className, defaultExpandAll = false, expandLevel = 1,
  highlightedIds = EMPTY_IDS, highlightAccent = "gold", renderNodeActions, renderNodeConnections, onNodeDrop, canDropNode,
}: TreeViewProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>([data.id]);
    const collect = (node: TreeNode, level: number) => {
      if (!defaultExpandAll && level <= 0) return;
      initial.add(node.id);
      node.children.forEach((child) => collect(child, level - 1));
    };
    collect(data, expandLevel);
    return initial;
  });
  const [draggedNode, setDraggedNode] = useState<TreeNode | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const index = useMemo(() => buildDirectoryTreeIndex(data), [data]);
  const checked = useMemo(() => new Set(checkedIds), [checkedIds]);
  const highlighted = useMemo(() => new Set(highlightedIds), [highlightedIds]);
  const stateChecked = checkable ? checked : EMPTY_CHECKED;
  const toggle = useCallback((id: string) => setExpandedIds((previous) => {
    const next = new Set(previous);
    if (next.delete(id)) return next;
    next.add(id);
    return next;
  }), []);
  const handleCheck = useCallback((node: TreeNode) => {
    if (onCheck) onCheck(toggleDirectoryChecked(node, index, checkedIds, cascadeCheck));
  }, [onCheck, index, checkedIds, cascadeCheck]);
  const canDrop = useCallback((source: TreeNode, target: TreeNode) =>
    source.id !== "root" && source.id !== target.id && !index.contains(source, target.id)
      && (canDropNode ? canDropNode(source, target) : true), [canDropNode, index]);
  const handleDragStart = useCallback((event: DragEvent<HTMLDivElement>, node: TreeNode) => {
    if (!onNodeDrop || node.id === "root") return;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", node.id);
    setDraggedNode(node); setDropTargetId(null);
  }, [onNodeDrop]);
  const handleDragOver = useCallback((event: DragEvent<HTMLDivElement>, target: TreeNode) => {
    if (!draggedNode) return;
    if (!canDrop(draggedNode, target)) { setDropTargetId(null); return; }
    event.preventDefault(); event.dataTransfer.dropEffect = "move"; setDropTargetId(target.id);
  }, [canDrop, draggedNode]);
  const handleDrop = useCallback((event: DragEvent<HTMLDivElement>, target: TreeNode) => {
    if (!draggedNode || !onNodeDrop || !canDrop(draggedNode, target)) return;
    event.preventDefault(); event.stopPropagation();
    setExpandedIds((previous) => new Set(previous).add(target.id)); setDropTargetId(null);
    const source = draggedNode; setDraggedNode(null); void onNodeDrop(source, target);
  }, [canDrop, draggedNode, onNodeDrop]);
  const handleDragEnd = useCallback(() => { setDraggedNode(null); setDropTargetId(null); }, []);

  const context = useMemo<TreeRenderContextValue>(() => ({
    index, checked: stateChecked, cascadeCheck, expandedIds, selectedId, highlighted, draggedNode, dropTargetId,
    canDrop, toggle, handleCheck, handleDragStart, handleDragOver, handleDrop, handleDragEnd,
    checkable, onSelect, showCount, includeDescendantCounts, showDoneCount, showPendingCount,
    showBasketCount, highlightAccent, renderNodeActions, renderNodeConnections, onNodeDrop,
  }), [index, stateChecked, cascadeCheck, expandedIds, selectedId, highlighted, draggedNode, dropTargetId,
    canDrop, toggle, handleCheck, handleDragStart, handleDragOver, handleDrop, handleDragEnd,
    checkable, onSelect, showCount, includeDescendantCounts, showDoneCount, showPendingCount,
    showBasketCount, highlightAccent, renderNodeActions, renderNodeConnections, onNodeDrop]);

  return <TreeRenderContext.Provider value={context}><div className={cn("text-sm", className)}>
    <TreeNodeRow {...renderTreeNode(data, 0, context)} />
  </div></TreeRenderContext.Provider>;
}

export default TreeView;
