import { useState } from "react";
import { RotateCcw, Trash2, Inbox } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { Modal } from "@/components/ui/Modal";
import { recycledAtLabel } from "@/lib/resource-recycle-bin";

export interface RecycleBinItem {
  id: string;
  title?: string;
  stem?: string;
  deletedAt?: string;
  grade?: string;
  schoolYear?: string;
  semester?: string;
  type?: string;
  subjectReviewRequired?: boolean;
}

interface ResourceRecycleBinPanelProps {
  /** 资源库名称，用于空状态与确认文案。 */
  libraryLabel: string;
  items: RecycleBinItem[];
  loading: boolean;
  /** 当前正在处理的资源 ID，避免重复提交。 */
  workingId: string | null;
  onRestore: (id: string) => Promise<void>;
  onPurge: (id: string) => Promise<void>;
}

/**
 * 试卷库、讲义库、课件库、素材库、题卡库共用的回收站面板。
 * 回收站里的文档只有两个出口：撤销删除或彻底删除。
 */
export function ResourceRecycleBinPanel({
  libraryLabel,
  items,
  loading,
  workingId,
  onRestore,
  onPurge,
}: ResourceRecycleBinPanelProps) {
  const [purgeTarget, setPurgeTarget] = useState<RecycleBinItem | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [purging, setPurging] = useState(false);

  const itemTitle = (item: RecycleBinItem) => item.title || item.stem || "未命名资源";

  // 失败时保持当前列表与确认框，由调用方负责提示用户，这里不吞掉界面状态。
  const confirmRestore = async (item: RecycleBinItem) => {
    setRestoring(true);
    try {
      await onRestore(item.id);
    } catch {
      // 调用方已提示错误，保留条目以便重试。
    } finally {
      setRestoring(false);
    }
  };

  const confirmPurge = async () => {
    if (!purgeTarget) return;
    setPurging(true);
    try {
      await onPurge(purgeTarget.id);
      setPurgeTarget(null);
    } catch {
      // 调用方已提示错误，保留确认框以便重试。
    } finally {
      setPurging(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20" data-testid="resource-recycle-bin-loading">
        <Spinner size={24} />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<Inbox className="w-10 h-10 text-ink-200" />}
        title={`${libraryLabel}回收站为空`}
        description="直接删除的文档会进入回收站，可在这里撤销删除或彻底删除"
      />
    );
  }

  return (
    <>
      <div className="space-y-3" data-testid="resource-recycle-bin">
        <div className="text-xs text-ink-500" data-testid="recycle-bin-summary">
          共 {items.length} 项 · 回收站中的文档只能撤销删除或彻底删除，彻底删除后不可恢复
        </div>
        {items.map((item) => {
          const busy = workingId === item.id;
          return (
            <Card key={item.id} className="p-4" data-testid={`recycle-bin-item-${item.id}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink-800"><span className="truncate">{itemTitle(item)}</span>{item.subjectReviewRequired && <span className="text-xs text-amber-700">学科待确认</span>}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-400">
                    <span>{recycledAtLabel(item.deletedAt)}</span>
                    {item.grade && <span>{item.grade}</span>}
                    {item.schoolYear && <span>{item.schoolYear}</span>}
                    {item.semester && <span>{item.semester}</span>}
                  </div>
                </div>
                <div className="flex flex-shrink-0 items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    loading={busy && restoring}
                    disabled={Boolean(workingId)}
                    onClick={() => void confirmRestore(item)}
                    aria-label={`撤销删除：${itemTitle(item)}`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    撤销删除
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={busy && purging}
                    disabled={Boolean(workingId)}
                    onClick={() => setPurgeTarget(item)}
                    aria-label={`彻底删除：${itemTitle(item)}`}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-500" />
                    彻底删除
                  </Button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <Modal
        open={Boolean(purgeTarget)}
        onClose={() => { if (!purging) setPurgeTarget(null); }}
        title="彻底删除"
        footer={(
          <>
            <Button variant="outline" size="sm" disabled={purging} onClick={() => setPurgeTarget(null)}>
              取消
            </Button>
            <Button variant="gold" size="sm" loading={purging} onClick={() => void confirmPurge()}>
              确认彻底删除
            </Button>
          </>
        )}
      >
        <p className="text-sm text-ink-600" data-testid="recycle-bin-purge-confirm">
          确定彻底删除「{purgeTarget ? itemTitle(purgeTarget) : ""}」吗？彻底删除后无法恢复，关联的专辑与课后反思也会一并清理。
        </p>
      </Modal>
    </>
  );
}

export default ResourceRecycleBinPanel;
