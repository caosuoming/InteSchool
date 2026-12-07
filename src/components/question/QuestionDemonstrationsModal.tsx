import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { materialService } from "@/services/material";
import { basketService } from "@/services/basket";
import { questionService } from "@/services/question";
import { uploadFile } from "@/services/api";
import { inferMaterialTypeFromFile } from "@/lib/material-media";
import { toast } from "@/stores/ui";
import type { Material, Question, QuestionDemonstration } from "@/types";

type Entry = QuestionDemonstration & { file?: File };

function reference(material: Material): QuestionDemonstration {
  return {
    materialId: material.id, title: material.title, remark: "",
    type: material.type, content: material.content, fileUrl: material.fileUrl, fileName: material.fileName,
  };
}

export default function QuestionDemonstrationsModal({ question, teacherId, schoolId, onClose, onSaved }: {
  question: Question;
  teacherId?: string;
  schoolId?: string;
  onClose: () => void;
  onSaved: (question: Question) => void;
}) {
  const [entries, setEntries] = useState<Entry[]>(() => question.demonstrations || []);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [basketMaterials, setBasketMaterials] = useState<Material[]>([]);
  const [source, setSource] = useState<"library" | "basket">("library");
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!teacherId || !schoolId) return;
    let active = true;
    void Promise.allSettled([
      materialService.listMaterials({ teacherId, schoolId }),
      basketService.listBaskets(teacherId).then(async (baskets) => {
        const ids = [...new Set(baskets.flatMap((basket) => basket.materialIds || []))];
        return (await Promise.all(ids.map((id) => materialService.getMaterial(id))))
          .filter((item): item is Material => Boolean(item));
      }),
    ]).then(([library, basket]) => {
      if (!active) return;
      if (library.status === "fulfilled") setMaterials(library.value);
      if (basket.status === "fulfilled") setBasketMaterials(basket.value);
      if (library.status === "rejected" || basket.status === "rejected") toast.error("部分演示素材加载失败");
      setLoading(false);
    });
    return () => { active = false; };
  }, [teacherId, schoolId]);

  const save = async () => {
    if (!teacherId || !schoolId || saving) return;
    setSaving(true);
    try {
      const saved: QuestionDemonstration[] = [];
      for (const entry of entries) {
        if (!entry.file) { saved.push(entry); continue; }
        const file = entry.file;
        const uploaded = await uploadFile(file);
        const material = await materialService.createMaterial(teacherId, schoolId, {
          title: file.name, type: entry.type, content: file.name, fileUrl: uploaded.url,
          fileName: file.name, fileSize: file.size, tags: ["题目演示"],
          chapterIds: question.chapterIds, knowledgePointIds: question.knowledgePointIds,
          grade: question.grade || "", schoolYear: question.schoolYear || "", semester: question.semester,
        });
        const item = { ...reference(material), remark: entry.remark };
        saved.push(item);
        // Preserve completed uploads if a later upload or question update fails.
        setEntries((current) => current.map((value) => value.materialId === entry.materialId ? item : value));
      }
      onSaved(await questionService.updateQuestion(question.id, { demonstrations: saved }));
      toast.success("演示文件已保存");
    } catch (error) {
      toast.error("演示文件保存失败", error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const available = (source === "library" ? materials : basketMaterials).filter((item) =>
    item.title.toLowerCase().includes(keyword.toLowerCase()) && !entries.some((entry) => entry.materialId === item.id));

  return (
    <Modal open onClose={() => { if (!saving) onClose(); }} title="插入演示" size="lg"
      description="可添加多个演示文件并设置备注名；本地文件保存时自动加入素材库。"
      footer={<div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={saving}>取消</Button>
        <Button variant="gold" loading={saving} disabled={!teacherId || !schoolId} onClick={save}>保存演示</Button>
      </div>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant={source === "library" ? "gold" : "outline"} onClick={() => setSource("library")}>素材库</Button>
          <Button variant={source === "basket" ? "gold" : "outline"} onClick={() => setSource("basket")}>资源篮</Button>
          <label className="cursor-pointer rounded border border-ink-200 px-3 py-2 text-sm">
            本地添加
            <input aria-label="本地添加" type="file" multiple disabled={saving} className="sr-only" onChange={(event) => {
              const files = Array.from(event.target.files || []);
              setEntries((current) => [...current, ...files.map((file) => ({
                materialId: crypto.randomUUID(), title: file.name, remark: "", type: inferMaterialTypeFromFile(file),
                content: file.name, fileName: file.name, file,
              }))]);
              event.target.value = "";
            }} />
          </label>
        </div>
        <input className="input-base w-full" placeholder="搜索素材" value={keyword} onChange={(event) => setKeyword(event.target.value)} />
        <div className="max-h-48 space-y-1 overflow-auto rounded border border-ink-100 p-2">
          {loading ? <p>正在加载素材...</p> : available.length ? available.map((item) => (
            <button key={item.id} type="button" disabled={saving} className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-mist"
              onClick={() => setEntries((current) => [...current, reference(item)])}>+ {item.title}</button>
          )) : <p className="text-sm text-ink-400">暂无可添加的素材</p>}
        </div>
        <div className="space-y-2">
          <div className="text-sm font-medium">已添加（{entries.length}）</div>
          {entries.map((item, index) => (
            <div key={item.materialId} className="flex items-center gap-2 rounded border border-ink-100 p-2">
              <span className="min-w-0 flex-1 truncate text-sm" title={item.title}>{item.title}</span>
              <input className="input-base min-w-0 flex-1" aria-label={`演示 ${index + 1} 备注名`} placeholder="备注名" disabled={saving}
                value={item.remark} onChange={(event) => setEntries((current) => current.map((entry) =>
                  entry.materialId === item.materialId ? { ...entry, remark: event.target.value } : entry))} />
              <Button variant="ghost" size="sm" disabled={saving} onClick={() => setEntries((current) =>
                current.filter((entry) => entry.materialId !== item.materialId))}>移除</Button>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
