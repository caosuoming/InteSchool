import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { activeTeacherAffiliation } from "@/lib/math-subject";
import { resourceReclassificationService, type ResourceSubjectType } from "@/services/resourceReclassification";
import { useAuthStore } from "@/stores/auth";
import { toast } from "@/stores/ui";

export interface ResourceSubjectTarget {
  resourceType: ResourceSubjectType;
  resourceId: string;
  title: string;
  subject?: string;
  subjectReviewRequired?: boolean;
}

export function ResourceSubjectPicker({ target, batchCount = 0, onClose, onSaved, onSaveBatch }: {
  target: ResourceSubjectTarget | null;
  batchCount?: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onSaveBatch?: (subject: string) => Promise<void>;
}) {
  const teacher = useAuthStore((state) => state.teacher);
  const affiliation = activeTeacherAffiliation(teacher);
  const active = affiliation && (!affiliation.status || affiliation.status === "active");
  const options = !active || affiliation?.platformContext ? [] : affiliation?.subjects?.length ? affiliation.subjects
    : affiliation?.subject ? [affiliation.subject] : [];
  const [subject, setSubject] = useState("");
  const [saving, setSaving] = useState(false);

  const optionKey = options.join("|");
  const initialSubject = target?.subject && options.includes(target.subject) ? target.subject : options.length === 1 ? options[0] : "";
  useEffect(() => { setSubject(initialSubject); }, [target, optionKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!target) return null;
  const save = async () => {
    if (!subject || saving) return;
    setSaving(true);
    try {
      if (batchCount && onSaveBatch) await onSaveBatch(subject);
      const result = batchCount ? { updated: batchCount } : await resourceReclassificationService.assignSubjects([{
        resourceType: target.resourceType, resourceId: target.resourceId, subject,
      }]);
      await onSaved();
      toast.success(batchCount ? "批量切换学科完成" : target.subjectReviewRequired ? "资源归类完成" : "资源学科已切换", `已更新 ${result.updated} 个关联资源，后续按${subject}展示`);
      onClose();
    } catch (error) {
      toast.error("保存资源学科失败", error instanceof Error ? error.message : undefined);
    } finally { setSaving(false); }
  };
  return <Modal open onClose={() => { if (!saving) onClose(); }} title={target.subjectReviewRequired ? "选择资源学科" : "切换资源学科"} description={target.title} size="sm"
    footer={<><Button variant="outline" onClick={onClose} disabled={saving}>取消</Button><Button variant="gold" onClick={() => void save()} loading={saving} disabled={!subject}>确认{target.subjectReviewRequired ? "归类" : "切换"}</Button></>}>
    <label className="block text-sm text-ink-700">
      <span className="mb-1.5 block font-medium">获批任教学科</span>
      <select aria-label="资源学科" className="w-full rounded-md border border-ink-200 bg-paper px-3 py-2" value={subject} onChange={(event) => setSubject(event.target.value)}>
        <option value="">请选择学科</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
      <p className="mt-2 text-xs text-ink-500">{options.length ? "选择后会清除待确认标记；原稿与同源拆解稿一起归类，资源内容不变。" : "当前身份没有获批任教学科，请先完成审批。"}</p>
    </label>
  </Modal>;
}
