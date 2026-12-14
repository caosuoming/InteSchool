import type { QuestionAnnotationSummary as QuestionAnnotationSummaryData } from "@/types";
import type { DirectoryBatchMode } from "@/components/editor/document-question-batch";

export function QuestionAnnotationSummary({ summary, onSelect, disabled }: {
  summary?: QuestionAnnotationSummaryData;
  onSelect?: (mode: DirectoryBatchMode) => void;
  disabled?: boolean;
}) {
  if (!summary) return null;
  const items = [
    { mode: "chapter", label: "无章节课", count: summary.missingChapterCount },
    { mode: "knowledge", label: "无知识点", count: summary.missingKnowledgePointCount },
    { mode: "method", label: "无思想方法", count: summary.missingThoughtMethodCount },
  ] as const;
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-500" aria-label="题目属性缺失统计">
      {items.map(({ mode, label, count }) => {
        const content = <>{label} <span className={count ? "font-medium text-amber-700" : "text-ink-500"}>{count}</span> 题</>;
        return onSelect && count > 0
          ? <button key={mode} type="button" className="rounded underline decoration-dotted underline-offset-2 hover:text-gold-700 disabled:opacity-60"
              disabled={disabled} onClick={(event) => { event.stopPropagation(); onSelect(mode); }}>{content}</button>
          : <span key={mode}>{content}</span>;
      })}
    </div>
  );
}
