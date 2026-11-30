import type { BoardDocument } from "@/types";
import { genId } from "@/lib/service-utils";

export function addFreeBoardNode(board: BoardDocument): BoardDocument {
  if (board.kind !== "structure") return board;
  const offset = board.nodes.filter((node) => node.free).length % 6 * 4;
  return { ...board, nodes: [...board.nodes, { id: genId("board-free"), label: "自由节点", parentId: board.rootNodeId,
    free: true, freeScale: 1, hideLabel: true, x: 45 + offset, y: 45 + offset }] };
}

export const FREE_NODE_WIDTH = 240;
export const FREE_NODE_HEIGHT = 160;

export function freeNodeGeometry(x: number, y: number, scale: number, width: number, height: number) {
  const maxScale = Math.min(3, (width - 20) / FREE_NODE_WIDTH, (height - 20) / FREE_NODE_HEIGHT);
  const freeScale = Math.max(0.4, Math.min(Math.max(0.4, maxScale), scale));
  const marginX = Math.min(50, (FREE_NODE_WIDTH * freeScale / 2 + 8) / width * 100);
  const marginY = Math.min(50, (FREE_NODE_HEIGHT * freeScale / 2 + 8) / height * 100);
  return { freeScale, x: Math.max(marginX, Math.min(100 - marginX, x)), y: Math.max(marginY, Math.min(100 - marginY, y)) };
}
