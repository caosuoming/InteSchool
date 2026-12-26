import { useCallback, useEffect, useState } from "react";
import { knowledgeService } from "@/services/knowledge";
import { readResourceCache, resourceCacheKey, writeResourceCache } from "@/lib/resource-cache";
import type { TreeNode } from "@/types";

export interface DirectoryTreesState {
  chapterTree: TreeNode | null;
  knowledgeTree: TreeNode | null;
  loading: boolean;
  failed: boolean;
  /** 忽略缓存并重新加载章节课目录与知识点目录。 */
  reload: () => void;
}

interface DirectoryTreesSnapshot {
  chapterTree: TreeNode;
  knowledgeTree: TreeNode;
}

/** 目录缓存有效期，与“我的资源”左侧目录保持一致。 */
const DIRECTORY_CACHE_MAX_AGE = 5 * 60 * 1000;

/**
 * 目录缓存写入“question-directory”分区：目录增删改会通过 knowledgeService 清空该分区，
 * 因此这里读到的树不会长期停留在旧结构上。
 */
function directoryCacheKey(scopeId: string): string {
  return resourceCacheKey("question-directory", { teacherId: scopeId }, "math-lab-save");
}

/**
 * 加载当前教师的章节课目录与知识点目录（不统计题目数量）。
 *
 * 弹窗关闭时组件会被卸载，因此成功结果写入本地目录缓存，重新打开弹窗时直接复用；
 * 加载失败不写缓存，下次打开弹窗或调用 reload 会再次请求。
 */
export function useDirectoryTrees(scopeId?: string | null, enabled = true): DirectoryTreesState {
  const [snapshot, setSnapshot] = useState<DirectoryTreesSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((current) => current + 1), []);

  useEffect(() => {
    setSnapshot(null);
    setFailed(false);
    if (!enabled || !scopeId) {
      setLoading(false);
      return;
    }
    const key = directoryCacheKey(scopeId);
    // 手动重载时跳过缓存，确保拿到最新目录结构。
    const cached = reloadToken === 0
      ? readResourceCache<DirectoryTreesSnapshot>(key, DIRECTORY_CACHE_MAX_AGE)
      : null;
    if (cached?.chapterTree && cached?.knowledgeTree) {
      setSnapshot(cached);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    Promise.all([
      knowledgeService.getChapterTree(scopeId, false),
      knowledgeService.getKnowledgeTree(scopeId, false),
    ]).then(([chapterTree, knowledgeTree]) => {
      if (!active) return;
      const next = { chapterTree, knowledgeTree };
      writeResourceCache(key, next);
      setSnapshot(next);
      setFailed(false);
    }).catch(() => {
      if (!active) return;
      setFailed(true);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [enabled, scopeId, reloadToken]);

  return {
    chapterTree: snapshot?.chapterTree ?? null,
    knowledgeTree: snapshot?.knowledgeTree ?? null,
    loading,
    failed,
    reload,
  };
}
