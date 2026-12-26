import type { BoardDocument, BoardNode } from "@/types";
import { genId } from "@/lib/service-utils";

export function addFreeBoardNode(board: BoardDocument): BoardDocument {
  if (board.kind !== "structure") return board;
  const offset = board.nodes.filter((node) => node.free).length % 6 * 4;
  return { ...board, nodes: [...board.nodes, { id: genId("board-free"), label: "自由节点", parentId: board.rootNodeId || null,
    free: true, freeScale: 1, hideLabel: true, x: 45 + offset, y: 45 + offset }] };
}

export const FREE_NODE_WIDTH = 240;
export const FREE_NODE_HEIGHT = 160;

/**
 * 自由节点四角控制小方框的屏幕边长（像素）。
 * 节点整体通过 transform: scale() 放缩，手柄必须用反向缩放抵消，
 * 才能在节点放大或缩小时始终保持这个固定的屏幕尺寸。
 */
export const FREE_NODE_HANDLE_SIZE = 10;

/**
 * 手柄相对自由节点缩放系数的反向缩放：节点放大 s 倍时手柄缩小 1/s 倍，
 * 两者相乘后手柄在屏幕上恒为 FREE_NODE_HANDLE_SIZE 像素。
 * freeScale 由 freeNodeGeometry / adjustFreeNode 限制在 [0.4, 3]，这里对非法值兜底为 1。
 */
export function freeNodeHandleScale(freeScale?: number): number {
  return 1 / (freeScale && freeScale > 0 ? freeScale : 1);
}

export function freeNodeGeometry(x: number, y: number, scale: number, width: number, height: number, nodeWidth = FREE_NODE_WIDTH, nodeHeight = FREE_NODE_HEIGHT) {
  const maxScale = Math.min(3, (width - 20) / nodeWidth, (height - 20) / nodeHeight);
  const freeScale = Math.max(0.4, Math.min(Math.max(0.4, maxScale), scale));
  const marginX = Math.min(50, (nodeWidth * freeScale / 2 + 8) / width * 100);
  const marginY = Math.min(50, (nodeHeight * freeScale / 2 + 8) / height * 100);
  return { freeScale, x: Math.max(marginX, Math.min(100 - marginX, x)), y: Math.max(marginY, Math.min(100 - marginY, y)) };
}

export const FREE_NODE_MAX_WIDTH = 960;
export const FREE_NODE_MAX_HEIGHT = 640;

/**
 * 自由节点的层级：未选中的节点彼此同级（20），选中的节点提升到所有节点之上（25）。
 * 仍低于画布外框与浮动面板（z-30），避免选中的节点盖住视口边框和搜索、图钉面板。
 */
export const FREE_NODE_Z_INDEX = 20;
export const FREE_NODE_SELECTED_Z_INDEX = 25;

export type FreeNodeHandle = "move" | "left" | "right" | "top" | "bottom" | "top-right" | "bottom-right";

export function adjustFreeNode(node: BoardNode, handle: FreeNodeHandle, dx: number, dy: number, width: number, height: number) {
  const w = node.freeWidth || FREE_NODE_WIDTH;
  const h = node.freeHeight || FREE_NODE_HEIGHT;
  const scale = node.freeScale || 1;
  if (handle === "move") return freeNodeGeometry(node.x + dx / width * 100, node.y + dy / height * 100, scale, width, height, w, h);

  const left = node.x / 100 * width - w * scale / 2;
  const top = node.y / 100 * height - h * scale / 2;
  const bottom = top + h * scale;
  const right = left + w * scale;
  if (handle === "left" || handle === "right" || handle === "top" || handle === "bottom") {
    const freeWidth = handle === "left" ? Math.max(80, Math.min(FREE_NODE_MAX_WIDTH, right / scale, w - dx / scale))
      : handle === "right" ? Math.max(80, Math.min(FREE_NODE_MAX_WIDTH, (width - left) / scale, w + dx / scale)) : w;
    const freeHeight = handle === "top" ? Math.max(60, Math.min(FREE_NODE_MAX_HEIGHT, bottom / scale, h - dy / scale))
      : handle === "bottom" ? Math.max(60, Math.min(FREE_NODE_MAX_HEIGHT, (height - top) / scale, h + dy / scale)) : h;
    return { freeWidth, freeHeight,
      freeContentOffsetX: (node.freeContentOffsetX || 0) + (handle === "left" ? freeWidth - w : 0),
      freeContentOffsetY: (node.freeContentOffsetY || 0) + (handle === "top" ? freeHeight - h : 0),
      x: (handle === "left" ? right - freeWidth * scale / 2 : left + freeWidth * scale / 2) / width * 100,
      y: (handle === "top" ? bottom - freeHeight * scale / 2 : top + freeHeight * scale / 2) / height * 100 };
  }

  const upper = handle === "top-right";
  const delta = (dx * w + dy * (upper ? -h : h)) / (w * w + h * h);
  const maxScale = Math.min(3, (width - left) / w, (upper ? bottom : height - top) / h);
  const freeScale = Math.max(0.4, Math.min(maxScale, scale + delta));
  return { freeScale, x: (left + w * freeScale / 2) / width * 100,
    y: (upper ? bottom - h * freeScale / 2 : top + h * freeScale / 2) / height * 100 };
}
