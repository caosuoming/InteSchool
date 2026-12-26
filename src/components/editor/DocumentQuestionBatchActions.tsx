import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { BookOpen, Lightbulb, ListChecks } from "lucide-react";
import { knowledgeService } from "@/services/knowledge";
import { questionService } from "@/services/question";
import { toast } from "@/stores/ui";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { SearchableTree } from "@/components/tree/SearchableTree";
import type { Question, TreeNode } from "@/types";
import { DocumentQuestionNumberPicker, type NumberedDocumentQuestion } from "./DocumentQuestionNumberPicker";
import { batchQuestionCatalogPatch, type DirectoryBatchMode } from "./document-question-batch";

type Mode = DirectoryBatchMode;

const modes = [
  { key: "chapter" as const, label: "修改章节课", title: "统一修改章节课", icon: BookOpen },
  { key: "knowledge" as const, label: "新增知识点", title: "新增统一知识点", icon: ListChecks },
  { key: "method" as const, label: "新增思想方法", title: "新增统一思想方法", icon: Lightbulb },
];

interface Props {
  schoolId?: string;
  questions: NumberedDocumentQuestion[];
  onUpdated: (questions: Question[]) => void;
  disabled?: boolean;
  markAllButton?: ReactNode;
  layout?: "vertical" | "horizontal";
  renderTrigger?: (open: (mode: Mode) => void, disabled: boolean) => ReactNode;
  loadQuestions?: (mode: Mode) => Promise<NumberedDocumentQuestion[]>;
}

export function DocumentQuestionBatchActions({ schoolId, questions, onUpdated, disabled, markAllButton, layout = "vertical", renderTrigger, loadQuestions }: Props) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(new Set());
  const [tree, setTree] = useState<TreeNode | null>(null);
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState(false);
  const [loadedQuestions, setLoadedQuestions] = useState<NumberedDocumentQuestion[]>([]);
  const pickerQuestions = loadQuestions ? loadedQuestions : questions;
  const uniqueIds = [...new Set(pickerQuestions.map((question) => question.id).filter(Boolean))];
  const targetIds = uniqueIds.filter((id) => selectedQuestionIds.has(id));
  const selectedMode = modes.find((item) => item.key === mode);

  const openPicker = async (nextMode: Mode) => {
    if (mode || loading || working || !schoolId || disabled || (!loadQuestions && uniqueIds.length === 0)) return;
    setMode(nextMode);
    setSelectedIds([]);
    setLoadedQuestions([]);
    setSelectedQuestionIds(new Set(loadQuestions ? [] : uniqueIds));
    setTree(null);
    setLoading(true);
    try {
      const treeRequest = nextMode === "chapter"
        ? knowledgeService.getChapterTree(schoolId, false)
        : nextMode === "knowledge"
          ? knowledgeService.getKnowledgeTree(schoolId, false)
          : knowledgeService.getMethodTree(schoolId, false);
      const [loaded, targets] = await Promise.all([treeRequest, loadQuestions?.(nextMode)]);
      if (targets) {
        setLoadedQuestions(targets);
        setSelectedQuestionIds(new Set(targets.map((question) => question.id)));
      }
      setTree(loaded);
    } catch (error) {
      toast.error(loadQuestions ? "加载题目或目录失败" : "加载目录失败", error instanceof Error ? error.message : undefined);
      setMode(null);
    } finally {
      setLoading(false);
    }
  };

  const apply = async () => {
    if (!mode || !selectedIds.length || !targetIds.length || working || disabled) return;
    setWorking(true);
    try {
      const results = await Promise.allSettled(targetIds.map(async (id) => {
        // Read the latest associations so additions preserve concurrent changes.
        const question = await questionService.getQuestion(id);
        if (!question) throw new Error(`题目 ${id} 不存在`);
        return questionService.updateQuestion(id, batchQuestionCatalogPatch(question, mode, selectedIds));
      }));
      const updated = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
      const failed = results.length - updated.length;
      if (updated.length) {
        onUpdated(updated);
        toast.success("批量操作完成", `成功更新 ${updated.length} 道题目`);
      }
      if (failed) toast.error("部分题目更新失败", `${failed} 道题目未更新，请检查权限或稍后重试`);
      if (!failed) {
        setMode(null);
        setSelectedIds([]);
      }
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className={cn(layout === "horizontal" ? "flex flex-wrap items-center gap-2" : "space-y-2")} data-testid="document-question-batch-actions">
      {renderTrigger ? renderTrigger((nextMode) => void openPicker(nextMode), Boolean(disabled || mode || loading || working || !schoolId)) : <>
      <div className="text-[11px] font-medium text-ink-500">批量操作（{uniqueIds.length} 题）</div>
      <div className={cn(layout === "horizontal" ? "flex flex-wrap items-center gap-2" : "grid grid-cols-3 gap-1.5")}>
        {markAllButton}
        {modes.map(({ key, label, icon: Icon }) => (
          <Button key={key} variant="outline" size="sm" className={cn(layout === "horizontal" ? "justify-start" : "min-w-0 whitespace-nowrap px-1 text-[11px] gap-1")} onClick={() => void openPicker(key)}
            disabled={disabled || mode !== null || loading || working || !schoolId || uniqueIds.length === 0}>
            <Icon className="h-3.5 w-3.5 shrink-0" />{label}
          </Button>
        ))}
      </div>
      </>}
      <Modal nonModal open={mode !== null} onClose={() => { if (!working && !loading) setMode(null); }}
        title={selectedMode?.title || "批量修改"}
        description={mode === "chapter"
          ? `选中的章节课将替换所选 ${targetIds.length} 道题目原有的章节课关联。`
          : `所选目录将追加到所选 ${targetIds.length} 道题目，保留原有关联。`}
        size="md" footer={<div className="flex justify-end gap-2">
          <Button variant="ghost" disabled={working || loading} onClick={() => setMode(null)}>取消</Button>
          <Button variant="gold" loading={working} disabled={selectedIds.length === 0 || targetIds.length === 0 || loading || disabled}
            onClick={() => void apply()}>{mode === "chapter" ? "确认修改" : "确认新增"}</Button>
        </div>}>
        <DocumentQuestionNumberPicker questions={pickerQuestions} selectedIds={selectedQuestionIds} onChange={setSelectedQuestionIds} disabled={working || loading} />
        {loading ? <div className="flex justify-center py-10"><Spinner size={20} /></div> : tree ? (
          <div className="max-h-[35vh] overflow-y-auto">
            <SearchableTree editable data={tree} onDataChange={setTree} title={selectedMode?.label}
              accent={mode === "chapter" ? "gold" : "teal"} checkable
              checkedIds={selectedIds} onCheck={setSelectedIds} searchPlaceholder="搜索目录..." />
          </div>
        ) : <div className="py-6 text-center text-sm text-ink-400">暂无可选目录</div>}
      </Modal>
    </div>
  );
}
