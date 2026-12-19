export type DocumentQuestionCompletionMode = "done" | "pending" | "undone";

/**
 * 批量操作后文档的待做排除范围。
 * “已做/待做”以所选题目为待做范围，未勾选题目不再待做。
 * “未做”把所选题目标记为不再待做，同时保留其他题目的待做范围。
 */
export function nextExcludedPendingQuestionIds(
  current: readonly string[] | undefined,
  availableQuestionIds: Iterable<string>,
  selectedQuestionIds: Iterable<string>,
  mode: DocumentQuestionCompletionMode,
): string[] {
  const available = new Set(availableQuestionIds);
  const selected = new Set(selectedQuestionIds);
  if (mode === "undone") {
    return Array.from(new Set([
      ...(current || []),
      ...selected,
    ])).filter((id) => available.has(id));
  }
  return Array.from(available).filter((id) => !selected.has(id));
}
