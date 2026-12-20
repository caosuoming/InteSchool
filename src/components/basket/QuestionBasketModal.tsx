import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, ShoppingBasket } from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { basketService } from "@/services/basket";
import { toast } from "@/stores/ui";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { MathHtml } from "@/components/ui/MathHtml";
import { QuestionSupplementaryDetails } from "@/components/question/QuestionSupplementaryDetails";
import { useQuestionTypeOptions } from "@/hooks/useQuestionTypeOptions";
import { alignGeographyQuestionAnswer, isGeographyChoiceGroup } from "@/lib/geography-paper-layout";
import { geographyOptionLabelClass } from "@/lib/geography-question-markup";
import { getQuestionOptionGridColumns } from "@/lib/question-option-layout";
import { cn } from "@/lib/utils";
import type { Question } from "@/types";

const difficultyLabel = ["", "简单", "较易", "中等", "较难", "困难"];

interface QuestionBasketModalProps {
  open: boolean;
  question: Question | null;
  baskets: Array<{ id: string; name: string; isDefault?: boolean; questionIds?: string[] }>;
  basketsLoading?: boolean;
  onClose: () => void;
  onSaved?: () => void | Promise<void>;
}

function QuestionBasketPreview({ question }: { question: Question }) {
  const { teacher } = useAuthStore();
  const { getLabel: getQuestionTypeLabel } = useQuestionTypeOptions(
    teacher?.schoolId,
    question.subject || teacher?.subject,
  );
  const english = (question.subject || teacher?.subject) === "英语";
  const geography = question.subject?.trim() === "地理";
  const displayAnswer = alignGeographyQuestionAnswer(question.stem, question.answer, question.type, question.subject);
  const displayAnalysis = alignGeographyQuestionAnswer(question.stem, question.analysis, question.type, question.subject);

  return (
    <div className="space-y-4" data-testid="basket-question-preview">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="ink">{getQuestionTypeLabel(question.type)}</Badge>
        <Badge variant={question.difficulty <= 2 ? "green" : question.difficulty <= 3 ? "amber" : "red"}>
          {difficultyLabel[question.difficulty] || `难度 ${question.difficulty}`}
        </Badge>
        {question.isShared && <Badge variant="teal">共享</Badge>}
        {question.recommendation >= 4 && <Badge variant="gold">推荐 {question.recommendation}/5</Badge>}
      </div>

      <div>
        <div className="mb-1.5 text-xs font-medium text-ink-500">题干</div>
        <div className="rounded-md border border-ink-100 bg-mist p-3 text-sm leading-relaxed text-ink-900">
          <MathHtml
            emphasizeEnglishQuestions={english}
            geographyLabels={geography}
            geographyChoiceGroup={isGeographyChoiceGroup(question.stem, question.type, question.subject)}
          >
            {question.stem}
          </MathHtml>
        </div>
      </div>

      {question.options && question.options.length > 0 && (
        <div>
          <div className="mb-1.5 text-xs font-medium text-ink-500">选项</div>
          <div className={cn(
            geography ? `grid gap-2 ${getQuestionOptionGridColumns(question.options)}` : "space-y-1.5",
          )}>
            {question.options.map((option, index) => (
              <div
                key={`${index}-${option.slice(0, 12)}`}
                className={cn(
                  "flex items-start gap-2 rounded-md border p-2.5 text-sm",
                  question.answer.includes(String.fromCharCode(65 + index))
                    ? "border-emerald-200 bg-emerald-50/50"
                    : "border-ink-100 bg-paper",
                )}
              >
                <span className={cn(
                  "flex-shrink-0 font-mono font-semibold text-ink-700",
                  geography && geographyOptionLabelClass(index),
                )}>
                  {String.fromCharCode(65 + index)}.
                </span>
                <MathHtml className="min-w-0 text-ink-900">{option}</MathHtml>
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <div className="mb-1.5 text-xs font-medium text-ink-500">答案</div>
        <div className="rounded-md border border-emerald-200 bg-emerald-50/40 p-3 text-sm font-medium text-emerald-900">
          <MathHtml className="question-answer-content">{displayAnswer}</MathHtml>
        </div>
      </div>

      <div>
        <div className="mb-1.5 text-xs font-medium text-ink-500">解析</div>
        <div className="rounded-md border border-gold-200 bg-gold-50/30 p-3 text-sm leading-relaxed text-ink-900">
          <MathHtml>{displayAnalysis}</MathHtml>
        </div>
      </div>

      {question.summary && (
        <div>
          <div className="mb-1.5 text-xs font-medium text-ink-500">总结</div>
          <div className="rounded-md border border-amber-200 bg-amber-50/40 p-3 text-sm leading-relaxed text-amber-900">
            <MathHtml>{question.summary}</MathHtml>
          </div>
        </div>
      )}

      <QuestionSupplementaryDetails
        board={question.board}
        boardImages={question.boardImages}
        links={question.links}
        explanationVideo={question.explanationVideo}
        listeningAudios={question.listeningAudios}
      />
    </div>
  );
}

export function QuestionBasketModal({
  open,
  question,
  baskets,
  basketsLoading = false,
  onClose,
  onSaved,
}: QuestionBasketModalProps) {
  const { teacher } = useAuthStore();
  const [selectedBasketIds, setSelectedBasketIds] = useState<Set<string>>(new Set());
  const [initialBasketIds, setInitialBasketIds] = useState<Set<string>>(new Set());
  const [membershipLoading, setMembershipLoading] = useState(false);
  const [membershipError, setMembershipError] = useState(false);
  const [membershipLoadedKey, setMembershipLoadedKey] = useState("");
  const [saving, setSaving] = useState(false);
  const membershipKey = open && teacher && question ? `${teacher.id}:${question.id}` : "";
  const membershipRequestRef = useRef(0);

  const loadMembership = useCallback(async () => {
    if (!teacher || !question) return;
    const key = `${teacher.id}:${question.id}`;
    const requestId = ++membershipRequestRef.current;
    setMembershipLoading(true);
    setMembershipError(false);
    setMembershipLoadedKey("");
    try {
      const containing = await basketService.listBasketsForQuestion(teacher.id, question.id);
      if (membershipRequestRef.current !== requestId) return;
      const ids = new Set((containing || []).map((basket) => basket.id));
      setInitialBasketIds(ids);
      setSelectedBasketIds(new Set(ids));
      setMembershipLoadedKey(key);
    } catch {
      if (membershipRequestRef.current !== requestId) return;
      setMembershipError(true);
      setInitialBasketIds(new Set());
      setSelectedBasketIds(new Set());
    } finally {
      if (membershipRequestRef.current === requestId) setMembershipLoading(false);
    }
  }, [question, teacher]);

  useEffect(() => {
    if (!open || !question) return;
    setSaving(false);
    void loadMembership();
  }, [open, question, loadMembership]);

  const selectedCount = selectedBasketIds.size;
  const membershipReady = membershipLoadedKey === membershipKey;
  const loading = basketsLoading || membershipLoading || !membershipReady;
  const canConfirm = !loading && !membershipError && !saving && baskets.length > 0;

  const toggleBasket = (basketId: string) => {
    setSelectedBasketIds((previous) => {
      const next = new Set(previous);
      if (next.has(basketId)) next.delete(basketId);
      else next.add(basketId);
      return next;
    });
  };

  const changes = useMemo(() => {
    const addBasketIds = [...selectedBasketIds].filter((id) => !initialBasketIds.has(id));
    const removeBasketIds = [...initialBasketIds].filter((id) => !selectedBasketIds.has(id));
    return { addBasketIds, removeBasketIds };
  }, [initialBasketIds, selectedBasketIds]);

  const handleConfirm = async () => {
    if (!teacher || !question || !canConfirm) return;
    if (changes.addBasketIds.length === 0 && changes.removeBasketIds.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      const result = await basketService.updateQuestionBaskets(
        teacher.id,
        question.id,
        changes.addBasketIds,
        changes.removeBasketIds,
      );
      const added = result?.addedBasketIds?.length ?? 0;
      const removed = result?.removedBasketIds?.length ?? 0;
      if (added > 0 && removed > 0) {
        toast.success(`已加入 ${added} 个资源篮，并从 ${removed} 个资源篮移出`);
      } else if (added > 0) {
        toast.success(`已加入 ${added} 个资源篮`);
      } else if (removed > 0) {
        toast.success(`已从 ${removed} 个资源篮移出`);
      } else {
        toast.info("资源篮内容未发生变化");
      }
      setSaving(false);
      onClose();
      try {
        await onSaved?.();
      } catch {
        // 资源篮已保存；列表刷新失败不影响本次批量操作结果。
      }
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : undefined;
      toast.error("更新资源篮失败", message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="加入资源篮"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose} disabled={saving}>
            取消
          </Button>
          <Button variant="gold" size="sm" onClick={() => void handleConfirm()} loading={saving} disabled={!canConfirm}>
            确认
          </Button>
        </>
      }
    >
      {question && (
        <div className="grid gap-5 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <section aria-label="题目内容" className="min-w-0 md:max-h-[62vh] md:overflow-y-auto md:pr-2">
            <QuestionBasketPreview question={question} />
          </section>

          <section aria-label="资源篮列表" className="flex min-w-0 flex-col rounded-xl border border-ink-100 bg-mist/30">
            <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-4 py-3">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-ink-800">
                  <ShoppingBasket className="h-4 w-4 text-gold-600" />
                  选择资源篮
                </div>
                <div className="mt-0.5 text-[11px] text-ink-400">可同时加入或移出多个资源篮</div>
              </div>
              <span className="flex-shrink-0 rounded-full bg-paper px-2 py-0.5 text-[11px] text-ink-500">
                已选 {selectedCount} 个
              </span>
            </div>

            <div className="min-h-0 flex-1 p-3 md:max-h-[52vh] md:overflow-y-auto">
              {membershipError ? (
                <div className="flex flex-col items-center gap-3 py-8 text-center" role="alert">
                  <span className="text-sm text-red-600">加载资源篮包含情况失败</span>
                  <Button variant="outline" size="sm" onClick={() => void loadMembership()}>
                    <RefreshCw className="h-3 w-3" />
                    重试
                  </Button>
                </div>
              ) : loading ? (
                <div className="flex flex-col items-center justify-center gap-2 py-10 text-xs text-ink-400">
                  <Spinner size={20} />
                  正在加载资源篮…
                </div>
              ) : baskets.length === 0 ? (
                <div className="py-10 text-center text-sm text-ink-500">
                  您还没有资源篮，请先到资源篮页面创建
                </div>
              ) : (
                <div className="space-y-2">
                  {baskets.map((basket) => {
                    const checked = selectedBasketIds.has(basket.id);
                    const questionCount = basket.questionIds?.length || 0;
                    return (
                      <label
                        key={basket.id}
                        className={cn(
                          "flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors",
                          checked
                            ? "border-gold-300 bg-gold-50/60"
                            : "border-ink-100 bg-paper hover:border-ink-200 hover:bg-mist/50",
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleBasket(basket.id)}
                          aria-label={`选择资源篮 ${basket.name}`}
                          className="h-4 w-4 flex-shrink-0 cursor-pointer accent-gold-500"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5 text-sm font-medium text-ink-800">
                            <span className="truncate">{basket.name}</span>
                            {basket.isDefault && (
                              <span className="flex-shrink-0 text-[10px] text-gold-600">默认</span>
                            )}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-ink-400">
                            已包含 {questionCount} 题
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </Modal>
  );
}

export default QuestionBasketModal;
