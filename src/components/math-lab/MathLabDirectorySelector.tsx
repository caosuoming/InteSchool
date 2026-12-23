import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { SearchableTree } from "@/components/tree/SearchableTree";
import { useDirectoryTrees } from "@/hooks/useDirectoryTrees";
import { useAuthStore } from "@/stores/auth";
import { isKnowledgeTreeEnabled } from "@/lib/knowledge-tree-visibility";
import { cn } from "@/lib/utils";
import type { TreeNode } from "@/types";

export type MathLabDirectoryTab = "chapter" | "knowledge";

interface DirectoryTabDefinition {
  kind: MathLabDirectoryTab;
  label: string;
  treeTitle: string;
  searchPlaceholder: string;
}

const DIRECTORY_TABS: DirectoryTabDefinition[] = [
  { kind: "chapter", label: "章节课", treeTitle: "所属章节课", searchPlaceholder: "搜索章节课..." },
  { kind: "knowledge", label: "知识点", treeTitle: "所属知识点", searchPlaceholder: "搜索知识点..." },
];

interface MathLabDirectorySelectorProps {
  /** 目录所属教师；未登录时为空，此时不加载目录。 */
  scopeId?: string;
  /** 弹窗关闭时不加载目录。 */
  enabled?: boolean;
  chapterIds: string[];
  knowledgePointIds: string[];
  onChapterIdsChange: (ids: string[]) => void;
  onKnowledgePointIdsChange: (ids: string[]) => void;
}

function isEmptyTree(tree: TreeNode): boolean {
  return tree.children.length === 0;
}

/**
 * 数学实验保存弹窗底部的目录选择：可分别勾选所属章节课与知识点。
 * 目录加载中、加载失败（可重试）、空目录与未登录都会给出明确提示；
 * 教师在“知识目录”中关闭的目录类型不会出现在这里。
 */
export function MathLabDirectorySelector({
  scopeId,
  enabled = true,
  chapterIds,
  knowledgePointIds,
  onChapterIdsChange,
  onKnowledgePointIdsChange,
}: MathLabDirectorySelectorProps) {
  const teacher = useAuthStore((state) => state.teacher);
  const { chapterTree, knowledgeTree, loading, failed, reload } = useDirectoryTrees(scopeId, enabled);
  const visibleTabs = DIRECTORY_TABS.filter((item) => isKnowledgeTreeEnabled(teacher, item.kind));
  const [activeTab, setActiveTab] = useState<MathLabDirectoryTab>("chapter");
  const counts: Record<MathLabDirectoryTab, number> = {
    chapter: chapterIds.length,
    knowledge: knowledgePointIds.length,
  };
  const trees: Record<MathLabDirectoryTab, TreeNode | null> = {
    chapter: chapterTree,
    knowledge: knowledgeTree,
  };
  const tab = visibleTabs.find((item) => item.kind === activeTab) ?? visibleTabs[0] ?? null;
  const tree = tab ? trees[tab.kind] : null;
  const checkedIds = tab?.kind === "knowledge" ? knowledgePointIds : chapterIds;
  const onCheck = tab?.kind === "knowledge" ? onKnowledgePointIdsChange : onChapterIdsChange;

  let body: ReactNode;
  if (!scopeId) {
    body = <div className="p-4 text-center text-xs text-ink-400">未获取到当前教师信息，无法加载目录</div>;
  } else if (visibleTabs.length === 0) {
    body = <div className="p-4 text-center text-xs text-ink-400">当前学科未启用章节课与知识点目录</div>;
  } else if (loading && !tree) {
    body = (
      <div className="flex items-center justify-center gap-2 p-4 text-xs text-ink-500">
        <Spinner size={14} />正在加载{tab?.label}目录…
      </div>
    );
  } else if (failed && !tree) {
    body = (
      <div className="flex flex-col items-center gap-2 p-4 text-xs text-ink-500">
        <span data-testid="math-lab-directory-error">{tab?.label}目录加载失败</span>
        <Button size="sm" variant="outline" onClick={reload}>重试</Button>
      </div>
    );
  } else if (!tab || !tree || isEmptyTree(tree)) {
    body = <div className="p-4 text-center text-xs text-ink-400">暂无{tab?.label}目录</div>;
  } else {
    body = (
      <SearchableTree
        key={tab.kind}
        data={tree}
        title={tab.treeTitle}
        accent={tab.kind === "chapter" ? "gold" : "teal"}
        checkable
        showCount={false}
        checkedIds={checkedIds}
        onCheck={onCheck}
        searchPlaceholder={tab.searchPlaceholder}
        treeMaxHeightClassName="max-h-[220px]"
      />
    );
  }

  return (
    <section aria-label="所属章节课与知识点" className="space-y-2">
      <span className="block text-sm font-medium text-ink-700">所属章节课与知识点（可选）</span>
      {visibleTabs.length > 0 && (
        <div role="tablist" aria-label="所属目录" className="grid grid-cols-2 gap-2">
          {visibleTabs.map((item) => (
            <button
              key={item.kind}
              type="button"
              role="tab"
              aria-selected={tab?.kind === item.kind}
              onClick={() => setActiveTab(item.kind)}
              className={cn(
                "rounded-lg border px-2 py-2 text-sm transition-colors",
                tab?.kind === item.kind
                  ? "border-gold-400 bg-gold-50 font-semibold text-gold-800"
                  : "border-ink-100 bg-paper text-ink-600 hover:bg-mist",
              )}
            >
              <span className="block">{item.label}</span>
              <span className="mt-0.5 block text-xs font-normal text-ink-500">已选 {counts[item.kind]}</span>
            </button>
          ))}
        </div>
      )}
      <div
        role="tabpanel"
        aria-label={tab ? `${tab.label}目录` : "目录"}
        className="overflow-hidden rounded-lg border border-ink-100"
      >
        {body}
      </div>
    </section>
  );
}
