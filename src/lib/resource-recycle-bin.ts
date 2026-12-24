/**
 * 判断一条资源记录是否已进入回收站。
 *
 * 历史数据没有 deletedAt 字段，必须视为未删除；只有显式写入的字符串时间才表示已软删除。
 * 该实现与服务端 server/domain/resource-recycle-bin.ts 的 isTrashed 保持同一口径。
 */
export function isRecycledResource(record: { deletedAt?: string | null } | null | undefined): boolean {
  return typeof record?.deletedAt === "string" && record.deletedAt.length > 0;
}

/** 回收站筛选项的固定取值；追加在“文档类别”“课件类型”“素材类型”下拉最下面。 */
export const RECYCLE_BIN_FILTER_VALUE = "recycleBin";

/** 回收站筛选项的中文名称。 */
export const RECYCLE_BIN_FILTER_LABEL = "回收站";

/** 支持回收站的资源库（题卡库由试卷/讲义的答题卡派生，随源文档一起进入回收站）。 */
export const RECYCLE_BIN_TABS = ["examPaper", "lecture", "courseware", "material", "answerSheet"] as const;

export type RecycleBinTab = (typeof RECYCLE_BIN_TABS)[number];

export function supportsRecycleBin(tab: string): tab is RecycleBinTab {
  return (RECYCLE_BIN_TABS as readonly string[]).includes(tab);
}

/** 把回收站入口追加到任意筛选下拉的末尾。 */
export function withRecycleBinOption<T extends { value: string; label: string }>(
  options: readonly T[],
): Array<T | { value: string; label: string }> {
  return [...options, { value: RECYCLE_BIN_FILTER_VALUE, label: RECYCLE_BIN_FILTER_LABEL }];
}

/** 展示回收站条目时使用的删除时间文案。 */
export function recycledAtLabel(deletedAt: string | undefined): string {
  if (!deletedAt) return "删除时间未知";
  const parsed = new Date(deletedAt);
  if (Number.isNaN(parsed.getTime())) return "删除时间未知";
  return `删除于 ${parsed.toLocaleString("zh-CN")}`;
}
