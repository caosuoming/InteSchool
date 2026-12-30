import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { Spinner } from "@/components/ui/Spinner";
import { resourceReclassificationService, type ResourceSubjectCandidate } from "@/services/resourceReclassification";
import { toast } from "@/stores/ui";

const typeLabels: Record<ResourceSubjectCandidate["resourceType"], string> = {
  question: "题目", examPaper: "试卷", lecture: "讲义", courseware: "课件",
  material: "素材", resourceFolder: "专辑", basket: "资源篮",
};

export function ResourceSubjectClassificationModal({ onClose, onSaved }: {
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [items, setItems] = useState<ResourceSubjectCandidate[]>([]);
  const [approvedSubjects, setApprovedSubjects] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [subjects, setSubjects] = useState<Record<string, string>>({});
  const [batchSubject, setBatchSubject] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (requestedPage: number) => {
    setLoading(true);
    try {
      const result = await resourceReclassificationService.listPending(requestedPage);
      setItems(result.items);
      setTotal(result.total);
      setPage(result.page);
      setPageSize(result.pageSize);
      setApprovedSubjects(result.approvedSubjects);
      setSubjects((current) => Object.fromEntries(result.items.map((item) => [
        `${item.resourceType}:${item.resourceId}`,
        current[`${item.resourceType}:${item.resourceId}`] || (result.approvedSubjects.length === 1 ? result.approvedSubjects[0] : ""),
      ])));
      setSelected(new Set());
    } catch (error) {
      toast.error("待确认资源加载失败", error instanceof Error ? error.message : undefined);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(1); }, [load]);

  const save = async () => {
    if (!selected.size || saving) return;
    const assignments = items.filter((item) => selected.has(`${item.resourceType}:${item.resourceId}`)).map((item) => ({
      resourceType: item.resourceType,
      resourceId: item.resourceId,
      subject: subjects[`${item.resourceType}:${item.resourceId}`] || "",
    }));
    if (assignments.some((item) => !item.subject)) {
      toast.warning("请为每个已选资源选择学科");
      return;
    }
    setSaving(true);
    try {
      const result = await resourceReclassificationService.assignSubjects(assignments);
      await onSaved();
      toast.success(`已归类 ${result.updated} 个资源`, "后续列表将按新学科展示");
      await load(page);
    } catch (error) {
      toast.error("资源归类失败", error instanceof Error ? error.message : undefined);
    } finally { setSaving(false); }
  };

  return (
    <Modal
      open
      onClose={() => { if (!saving) onClose(); }}
      title="选择资源学科"
      description="待确认资源仅在您的获批任教学科下可见；选择学科后即完成归类，不再跨学科显示。"
      size="lg"
      footer={<>
        <Button variant="outline" onClick={onClose} disabled={saving}>关闭</Button>
        <Button variant="gold" onClick={() => void save()} loading={saving} disabled={!selected.size}>归类所选 {selected.size || ""} 项</Button>
      </>}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <label htmlFor="batch-resource-subject">批量设为</label>
          <select id="batch-resource-subject" aria-label="批量选择学科" className="rounded border border-ink-200 bg-paper px-2 py-1" value={batchSubject} onChange={(event) => setBatchSubject(event.target.value)}>
            <option value="">请选择任教学科</option>
            {approvedSubjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}
          </select>
          <Button variant="outline" size="sm" disabled={!batchSubject || !items.length} onClick={() => {
            setSubjects((current) => Object.fromEntries(items.map((item) => [`${item.resourceType}:${item.resourceId}`, batchSubject])));
            setSelected(new Set(items.map((item) => `${item.resourceType}:${item.resourceId}`)));
          }}>应用到本页全部</Button>
          <span className="text-xs">共 {total} 项待确认</span>
        </div>
        {loading && !items.length ? <div className="flex justify-center py-10"><Spinner /></div> : !items.length ? (
          <p className="py-8 text-center text-sm text-ink-500">{approvedSubjects.length ? "没有待确认学科的资源。" : "当前身份没有获批任教学科，请先完成任教学科审批。"}</p>
        ) : (
          <div className="max-h-[50vh] space-y-2 overflow-auto">
            {items.map((item) => {
              const key = `${item.resourceType}:${item.resourceId}`;
              return <div key={key} className="flex flex-wrap items-center gap-3 rounded-md border border-ink-100 p-3">
                <input type="checkbox" aria-label={`选择待归类资源：${item.title}`} checked={selected.has(key)} onChange={() => setSelected((current) => {
                  const next = new Set(current);
                  if (next.has(key)) next.delete(key); else next.add(key);
                  return next;
                })} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-ink-800">{item.title}</div>
                  <div className="text-xs text-ink-500">{typeLabels[item.resourceType]} · {item.subject ? `暂记为${item.subject}` : "无法推断学科"}{item.deletedAt ? " · 回收站" : ""}</div>
                </div>
                <select aria-label={`为${item.title}选择学科`} value={subjects[key] || ""} onChange={(event) => {
                  const subject = event.target.value;
                  setSubjects((current) => ({ ...current, [key]: subject }));
                  if (subject) setSelected((current) => new Set(current).add(key));
                }} className="rounded-md border border-ink-200 bg-paper px-2 py-1.5 text-sm">
                  <option value="">请选择学科</option>
                  {approvedSubjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}
                </select>
              </div>;
            })}
          </div>
        )}
        {total > pageSize && <PaginationBar currentPage={page} totalPages={Math.ceil(total / pageSize)} totalItems={total} pageSize={pageSize} pageSizeOptions={[pageSize]} itemLabel="项" onPageChange={(next) => void load(next)} onPageSizeChange={() => undefined} />}
      </div>
    </Modal>
  );
}
