import type { ResourceFilter, ResourcePage, ResourceSortKey } from "@/types";

/** 测试夹具的内存分页：模拟服务端根记录分页与当前页拆解副本关联。 */
export function mockResourcePage<T extends {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  isExtractCopy?: boolean;
  sourceResourceId?: string;
}>(
  items: T[],
  filter: ResourceFilter = {},
  page = 1,
  pageSize = 20,
  sortKey: ResourceSortKey = "updated",
  usedResourceIds: ReadonlySet<string> = new Set(),
): ResourcePage<T> {
  const roots = items.filter((item) => !item.isExtractCopy).filter((item) => {
    const record = item as T & Record<string, unknown>;
    if (filter.type && record.type !== filter.type) return false;
    if (filter.typeId && record.typeId !== filter.typeId) return false;
    if (filter.keyword && !item.title.toLowerCase().includes(filter.keyword.toLowerCase())) return false;
    if (filter.chapterIds?.length && !filter.chapterIds.some((id) => (record.chapterIds as string[] | undefined)?.includes(id))) return false;
    if (filter.knowledgePointIds?.length && !filter.knowledgePointIds.some((id) => (record.knowledgePointIds as string[] | undefined)?.includes(id))) return false;
    if (filter.documentCategory === "authored" && record.originalFileUrl) return false;
    if (filter.documentCategory === "uploaded" && (!record.originalFileUrl || record.extractStatus === "done")) return false;
    if (filter.documentCategory === "extracted" && record.originalFileUrl && record.extractStatus !== "done") return false;
    if (filter.publishedAnswerSheetOnly && !(record.hasAnswerSheet && record.answerSheetRevisionId && record.answerSheetPublishedAt)) return false;
    if (filter.onlyUnused) {
      const used = usedResourceIds;
      const audience = [...(record.classIds as string[] | undefined || []), ...(record.studentIds as string[] | undefined || [])];
      if (!audience.length || used.has(item.id)) return false;
    }
    return true;
  }).sort((left, right) => sortKey === "title" ? left.title.localeCompare(right.title, "zh")
    : (sortKey === "created" ? right.createdAt.localeCompare(left.createdAt) : right.updatedAt.localeCompare(left.updatedAt)));
  const current = roots.slice((page - 1) * pageSize, page * pageSize);
  const ids = new Set(current.map((item) => item.id));
  return {
    items: current,
    total: roots.length,
    relatedItems: items.filter((item) => item.isExtractCopy && ids.has(item.sourceResourceId || "")),
    directoryCounts: {},
  };
}
