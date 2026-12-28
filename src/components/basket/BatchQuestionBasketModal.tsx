import { useEffect, useState } from "react";
import { ShoppingBasket } from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { basketService, type BatchAddQuestionsResult } from "@/services/basket";
import { toast } from "@/stores/ui";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import type { Basket } from "@/types";
import { cn } from "@/lib/utils";

interface BatchQuestionBasketModalProps {
  open: boolean;
  questionIds: string[];
  onClose: () => void;
  onSaved?: (result: BatchAddQuestionsResult) => void | Promise<void>;
}

/** 多题只加入一个资源篮；不移出其他篮，也不逐题发请求造成部分成功。 */
export function BatchQuestionBasketModal({
  open,
  questionIds,
  onClose,
  onSaved,
}: BatchQuestionBasketModalProps) {
  const { teacher } = useAuthStore();
  const [baskets, setBaskets] = useState<Basket[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [selectedBasketId, setSelectedBasketId] = useState("");
  const [saving, setSaving] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!open || !teacher) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    setSelectedBasketId("");
    void basketService.listBaskets(teacher.id)
      .then((items) => {
        if (cancelled) return;
        setBaskets(items);
        setSelectedBasketId(items.find((item) => item.isDefault)?.id || items[0]?.id || "");
      })
      .catch(() => {
        if (!cancelled) {
          setBaskets([]);
          setLoadError(true);
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, reloadToken, teacher]);

  const close = () => {
    if (!saving) onClose();
  };
  const confirm = async () => {
    if (!teacher || !selectedBasketId || questionIds.length === 0 || saving) return;
    setSaving(true);
    try {
      const result = await basketService.addQuestionsToBasket(teacher.id, selectedBasketId, questionIds);
      const name = baskets.find((item) => item.id === selectedBasketId)?.name || "资源篮";
      if (result.addedQuestionIds.length > 0) {
        toast.success(
          `已将 ${result.addedQuestionIds.length} 道题目加入「${name}」`,
          result.alreadyContainedQuestionIds.length > 0
            ? `${result.alreadyContainedQuestionIds.length} 道题目原本已在篮中，未重复添加`
            : undefined,
        );
      } else {
        toast.info("所选题目均已在该资源篮中", "未重复添加题目");
      }
      onClose();
      try {
        await onSaved?.(result);
      } catch {
        // 保存已完成；列表或角标刷新失败不改变批量操作结果。
      }
    } catch (error) {
      toast.error("批量添加到资源篮失败", error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="批量添加到资源篮"
      description={`将选中的 ${questionIds.length} 道题目加入同一个资源篮；已在篮中的题目不会重复添加。`}
      size="md"
      footer={<>
        <Button variant="ghost" size="sm" onClick={close} disabled={saving}>取消</Button>
        <Button
          variant="gold"
          size="sm"
          onClick={() => void confirm()}
          loading={saving}
          disabled={!selectedBasketId || questionIds.length === 0 || loading || loadError}
        >
          确认添加
        </Button>
      </>}
    >
      <fieldset className="min-w-0" disabled={saving}>
        <legend className="mb-2 flex items-center gap-1.5 text-sm font-medium text-ink-700">
          <ShoppingBasket className="h-4 w-4 text-gold-600" />
          选择一个资源篮
        </legend>
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-ink-400">
            <Spinner size={20} />正在加载资源篮…
          </div>
        ) : loadError ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-8 text-sm text-red-600">
            资源篮列表加载失败
            <Button variant="outline" size="sm" onClick={() => setReloadToken((value) => value + 1)}>重试</Button>
          </div>
        ) : baskets.length === 0 ? (
          <div className="rounded-lg border border-dashed border-ink-200 px-4 py-10 text-center text-sm text-ink-500">
            您还没有资源篮，请先到资源篮页面创建
          </div>
        ) : (
          <div className="max-h-80 space-y-2 overflow-y-auto">
            {baskets.map((basket) => {
              const containedCount = questionIds.filter((id) => basket.questionIds.includes(id)).length;
              return (
                <label
                  key={basket.id}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-3",
                    selectedBasketId === basket.id
                      ? "border-gold-300 bg-gold-50/60"
                      : "border-ink-100 bg-paper hover:border-ink-200",
                  )}
                >
                  <input
                    type="radio"
                    name="batch-question-basket"
                    value={basket.id}
                    checked={selectedBasketId === basket.id}
                    onChange={() => setSelectedBasketId(basket.id)}
                    aria-label={`选择资源篮 ${basket.name}`}
                    className="accent-gold-500"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink-800">
                      {basket.name}{basket.isDefault ? "（默认）" : ""}
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-400">
                      已包含 {basket.questionIds.length} 题
                      {containedCount > 0 ? ` · 本次 ${containedCount} 题已包含` : ""}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </fieldset>
    </Modal>
  );
}
