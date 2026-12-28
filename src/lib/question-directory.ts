import { useEffect, useState } from "react";
import { knowledgeService } from "@/services/knowledge";
import { readResourceCache, registerResourceDirectoryReset, resourceCacheKey, writeResourceCache } from "@/lib/resource-cache";
import type { TreeNode } from "@/types";

export type QuestionDirectoryKind = "chapter" | "knowledge" | "method" | "error";
export interface QuestionDirectoryScope { teacherId: string; schoolId?: string; subject?: string }
export const QUESTION_DIRECTORY_TTL_MS = 30 * 60 * 1000;
const values = new Map<string, TreeNode>();
const requests = new Map<string, Promise<TreeNode>>();
const listeners = new Map<string, Set<() => void>>();
registerResourceDirectoryReset(() => { values.clear(); requests.clear(); listeners.forEach((subscribers) => subscribers.forEach((listener) => listener())); });

function notify(key: string): void { listeners.get(key)?.forEach((listener) => listener()); }
export function questionDirectoryKey(scope: QuestionDirectoryScope, kind: QuestionDirectoryKind): string {
  return resourceCacheKey("question-directory", scope, kind);
}

export function readQuestionDirectory(scope: QuestionDirectoryScope, kind: QuestionDirectoryKind): TreeNode | null {
  const key = questionDirectoryKey(scope, kind);
  const memory = values.get(key);
  if (memory) return memory;
  const cached = readResourceCache<TreeNode>(key, QUESTION_DIRECTORY_TTL_MS);
  if (cached) values.set(key, cached);
  return cached || null;
}

export function loadQuestionDirectory(scope: QuestionDirectoryScope, kind: QuestionDirectoryKind): Promise<TreeNode> {
  const key = questionDirectoryKey(scope, kind);
  const cached = readQuestionDirectory(scope, kind);
  if (cached) return Promise.resolve(cached);
  const pending = requests.get(key);
  if (pending) return pending;
  const request = knowledgeService[{
    chapter: "getChapterTree", knowledge: "getKnowledgeTree", method: "getMethodTree", error: "getErrorReasonTree",
  }[kind]](scope.teacherId, false).then((tree) => {
    values.set(key, tree);
    writeResourceCache(key, tree);
    requests.delete(key);
    notify(key);
    return tree;
  }).catch((error: unknown) => { requests.delete(key); throw error; });
  requests.set(key, request);
  return request;
}

export function writeQuestionDirectory(scope: QuestionDirectoryScope, kind: QuestionDirectoryKind, tree: TreeNode): void {
  const key = questionDirectoryKey(scope, kind);
  values.set(key, tree);
  writeResourceCache(key, tree);
  notify(key);
}

export function invalidateQuestionDirectory(scope: QuestionDirectoryScope, kind?: QuestionDirectoryKind): void {
  const prefix = resourceCacheKey("question-directory", scope, "");
  for (const key of [...values.keys(), ...requests.keys()]) {
    if (key.startsWith(prefix.slice(0, -2))) { values.delete(key); requests.delete(key); notify(key); }
  }
}

export function useQuestionDirectory(scope: QuestionDirectoryScope | null, kind: QuestionDirectoryKind | null, reloadToken = 0, subscribeOnly = false) {
  const key = scope && kind ? questionDirectoryKey(scope, kind) : "";
  const [tree, setTree] = useState<TreeNode | null>(() => scope && kind ? readQuestionDirectory(scope, kind) : null);
  const currentTree = scope && kind && tree?.type === kind ? tree : scope && kind ? readQuestionDirectory(scope, kind) : null;
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!scope || !kind) return;
    let active = true;
    const listener = () => { if (active) setTree(readQuestionDirectory(scope, kind)); };
    const subscribers = listeners.get(key) || new Set<() => void>();
    subscribers.add(listener); listeners.set(key, subscribers);
    const cached = readQuestionDirectory(scope, kind);
    setTree(cached);
    if ((cached && reloadToken === 0) || subscribeOnly) { setError(null); return () => { active = false; subscribers.delete(listener); if (!subscribers.size) listeners.delete(key); }; }
    setError(null);
    if (reloadToken > 0) {
      const cacheKey = questionDirectoryKey(scope, kind);
      values.delete(cacheKey);
      requests.delete(cacheKey);
    }
    void loadQuestionDirectory(scope, kind).then((value) => { if (active) setTree(value); })
      .catch(() => { if (active) setError("目录加载失败"); });
    return () => { active = false; subscribers.delete(listener); if (!subscribers.size) listeners.delete(key); };
  }, [scope, kind, reloadToken, key, subscribeOnly]);
  return { tree: currentTree, error };
}

/** Test-only reset of in-memory sharing; persistent cache remains independently testable. */
export function clearQuestionDirectoryMemory(): void {
  values.clear(); requests.clear(); listeners.clear();
}
