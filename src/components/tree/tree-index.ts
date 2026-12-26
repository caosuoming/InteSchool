import type { TreeNode } from "@/types";

export interface DirectoryTreeIndex {
  descendants: ReadonlyMap<string, readonly string[]>;
  nodeById: ReadonlyMap<string, TreeNode>;
  contains(root: TreeNode, id: string): boolean;
}

/** 一次遍历预计算后代及包含关系，避免每个节点渲染时重复递归整棵树。 */
export function buildDirectoryTreeIndex(data: TreeNode): DirectoryTreeIndex {
  const descendants = new Map<string, readonly string[]>();
  const nodeById = new Map<string, TreeNode>();
  const containsIndex = new Map<string, ReadonlySet<string>>();
  const visit = (node: TreeNode): string[] => {
    nodeById.set(node.id, node);
    const ids = [node.id];
    const contained = new Set(ids);
    for (const child of node.children) {
      const childIds = visit(child);
      ids.push(...childIds);
      for (const id of containsIndex.get(child.id) || []) contained.add(id);
    }
    descendants.set(node.id, ids);
    containsIndex.set(node.id, contained);
    return ids;
  };
  visit(data);
  return {
    descendants,
    nodeById,
    contains: (root, id) => containsIndex.get(root.id)?.has(id) || false,
  };
}

export function directoryCheckState(
  ids: readonly string[],
  checked: ReadonlySet<string>,
): { checked: boolean; partial: boolean } {
  let checkedCount = 0;
  for (const id of ids) if (checked.has(id)) checkedCount += 1;
  return { checked: checkedCount === ids.length, partial: checkedCount > 0 && checkedCount < ids.length };
}

export function toggleDirectoryChecked(
  node: TreeNode,
  index: DirectoryTreeIndex,
  checkedIds: readonly string[],
  cascadeCheck: boolean,
): string[] {
  const checked = new Set(checkedIds);
  if (!cascadeCheck) {
    if (checked.delete(node.id)) return [...checked];
    checked.add(node.id);
    return [...checked];
  }
  const ids = index.descendants.get(node.id) || [node.id];
  const state = directoryCheckState(ids, checked);
  for (const id of ids) {
    if (state.checked) checked.delete(id);
    else checked.add(id);
  }
  return [...checked];
}
