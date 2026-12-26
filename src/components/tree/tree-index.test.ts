import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import type { TreeNode } from "@/types";
import { buildDirectoryTreeIndex, directoryCheckState, toggleDirectoryChecked } from "./tree-index";

function wideTree(size: number): TreeNode {
  return {
    id: "root", name: "全部知识点", type: "knowledge", count: 0,
    children: Array.from({ length: size }, (_, index) => ({
      id: `point-${index}`, name: `知识点 ${index}`, type: "knowledge", count: 0, children: [],
    })),
  };
}

describe("directory tree checked-state index", () => {
  it("builds one descendant map and preserves cascade checking", () => {
    const data: TreeNode = {
      id: "root", name: "全部", type: "chapter", count: 0,
      children: [{ id: "parent", name: "父", type: "chapter", count: 0, children: [
        { id: "child", name: "子", type: "chapter", count: 0, children: [] },
      ] }],
    };
    const index = buildDirectoryTreeIndex(data);
    expect(index.descendants.get("parent")).toEqual(["parent", "child"]);
    expect(index.contains(data.children[0], "child")).toBe(true);
    expect(index.contains(data.children[0], "root")).toBe(false);
    expect(directoryCheckState(index.descendants.get("parent")!, new Set(["child"])))
      .toEqual({ checked: false, partial: true });
    const checked = toggleDirectoryChecked(data.children[0], index, [], true);
    expect(checked.sort()).toEqual(["child", "parent"]);
    expect(toggleDirectoryChecked(data.children[0], index, checked, true)).toEqual([]);
    expect(toggleDirectoryChecked(data.children[0], index, [], false)).toEqual(["parent"]);
  });

  it("keeps 3000 nodes and 100 checks within the 20ms calculation budget", () => {
    const data = wideTree(3000);
    const started = performance.now();
    const index = buildDirectoryTreeIndex(data);
    const checked = new Set(Array.from({ length: 100 }, (_, item) => `point-${item * 29}`));
    for (const ids of index.descendants.values()) directoryCheckState(ids, checked);
    const elapsed = performance.now() - started;
    expect(index.descendants.size).toBe(3001);
    expect(elapsed).toBeLessThan(20);
  });
});
