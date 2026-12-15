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

export function freeNodeGeometry(x: number, y: number, scale: number, width: number, height: number, nodeWidth = FREE_NODE_WIDTH, nodeHeight = FREE_NODE_HEIGHT) {
  const maxScale = Math.min(3, (width - 20) / nodeWidth, (height - 20) / nodeHeight);
  const freeScale = Math.max(0.4, Math.min(Math.max(0.4, maxScale), scale));
  const marginX = Math.min(50, (nodeWidth * freeScale / 2 + 8) / width * 100);
  const marginY = Math.min(50, (nodeHeight * freeScale / 2 + 8) / height * 100);
  return { freeScale, x: Math.max(marginX, Math.min(100 - marginX, x)), y: Math.max(marginY, Math.min(100 - marginY, y)) };
}

export const FREE_NODE_MAX_WIDTH = 960;
export const FREE_NODE_MAX_HEIGHT = 640;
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
