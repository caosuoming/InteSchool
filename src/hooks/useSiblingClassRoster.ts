import { useCallback, useRef } from "react";
import { EMPTY_SIBLING_ROSTER, loadSiblingClassRoster, type SiblingClassRoster } from "@/lib/sibling-class-roster";

/**
 * 按学校复用一次兄弟班级名单请求，避免同一页面重复拉取班级与在-read 学生名单。
 * 请求失败时不缓存失败结果，用户下一次切换选项会重新尝试。
 */
export function useSiblingClassRoster(
  schoolId: string | null | undefined,
): () => Promise<SiblingClassRoster> {
  const cacheRef = useRef<{ schoolId: string; promise: Promise<SiblingClassRoster> } | null>(null);

  return useCallback(() => {
    if (!schoolId) return Promise.resolve(EMPTY_SIBLING_ROSTER);
    if (cacheRef.current?.schoolId === schoolId) return cacheRef.current.promise;

    const promise = loadSiblingClassRoster(schoolId).catch((error: unknown) => {
      if (cacheRef.current?.promise === promise) cacheRef.current = null;
      throw error;
    });
    cacheRef.current = { schoolId, promise };
    return promise;
  }, [schoolId]);
}
