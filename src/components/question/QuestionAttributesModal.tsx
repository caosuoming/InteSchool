import { useEffect, useState } from "react";
import { useQuestionTypeOptions, includeCurrentQuestionType } from "@/hooks/useQuestionTypeOptions";
import { includeCurrentOption, useSchoolResourceOptions } from "@/hooks/useSchoolResourceOptions";
import { includeCurrentMetadataOption, useQuestionMetadataOptions } from "@/hooks/useQuestionMetadataOptions";
import { questionService } from "@/services/question";
import { knowledgeService } from "@/services/knowledge";
import { SearchableTree } from "@/components/tree/SearchableTree";
import { toast } from "@/stores/ui";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { MathHtml } from "@/components/ui/MathHtml";
import { QuestionExpandedDetails } from "./QuestionExpandedDetails";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/Modal";
import type { Question, ResourceSemester, TreeNode } from "@/types";

type QuestionAttributes = Pick<Question, "type" | "difficulty" | "recommendation"> & {
  grade: string;
  schoolYear: string;
  semester: ResourceSemester;
  category: string;
  sourceType: string;
  chapterIds: string[];
  knowledgePointIds: string[];
  thoughtMethodIds: string[];
  errorReasonIds: string[];
};

const catalogTabs = [
  { id: "chapterIds", label: "章节课", title: "章节目录" },
  { id: "knowledgePointIds", label: "知识点", title: "知识点目录" },
  { id: "thoughtMethodIds", label: "思想方法", title: "思想方法目录" },
  { id: "errorReasonIds", label: "错因", title: "错因目录" },
] as const;
export type QuestionCatalogTab = typeof catalogTabs[number]["id"];

export function QuestionAttributesModal({ question, schoolId, initialTab = "chapterIds", onClose, onUpdated, onTreeChange }: {
  question: Question;
  schoolId?: string;
  initialTab?: QuestionCatalogTab;
  onTreeChange?: (tab: QuestionCatalogTab, tree: TreeNode) => void;
  onClose: () => void;
  onUpdated: (question: Question) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<QuestionAttributes>({
    type: question.type,
    difficulty: question.difficulty,
    recommendation: question.recommendation,
    grade: question.grade || "",
    schoolYear: question.schoolYear || "",
    semester: question.semester || "上学期",
    category: question.category || "",
    sourceType: question.sourceType || "",
    chapterIds: [...question.chapterIds],
    knowledgePointIds: [...question.knowledgePointIds],
    thoughtMethodIds: [...(question.thoughtMethodIds || [])],
    errorReasonIds: [...(question.errorReasonIds || [])],
  });
  const [activeTab, setActiveTab] = useState<QuestionCatalogTab>(initialTab);
  const [expanded, setExpanded] = useState(false);
  const [trees, setTrees] = useState<Partial<Record<QuestionCatalogTab, TreeNode | null>>>({});
  const ownerId = question.teacherId;
  useEffect(() => {
    if (!schoolId) return;
    let active = true;
    const load = async (tab: QuestionCatalogTab, fetchTree: () => Promise<TreeNode>) => {
      try {
        const tree = await fetchTree();
        if (active) setTrees((current) => ({ ...current, [tab]: tree || null }));
      } catch {
        if (active) setTrees((current) => ({ ...current, [tab]: null }));
      }
    };
    void load("chapterIds", () => knowledgeService.getChapterTree(schoolId, false));
    void load("knowledgePointIds", () => knowledgeService.getKnowledgeTree(schoolId, false));
    void load("thoughtMethodIds", () => knowledgeService.getMethodTree(ownerId, false));
    void load("errorReasonIds", () => knowledgeService.getErrorReasonTree(ownerId, false));
    return () => { active = false; };
  }, [schoolId, ownerId]);
  const tab = catalogTabs.find((item) => item.id === activeTab)!;
  const tree = trees[activeTab];
  const { options: questionTypes } = useQuestionTypeOptions(schoolId, question.subject);
  const { gradeOptions, schoolYearOptions, semesterOptions } = useSchoolResourceOptions(schoolId);
  const { categoryOptions, sourceOptions, getCategoryLabel, getSourceLabel } = useQuestionMetadataOptions(schoolId);

  const save = async () => {
    setSaving(true);
    try {
      const updated = await questionService.updateQuestion(question.id, draft);
      onUpdated(updated);
      onClose();
      toast.success("题目属性已更新");
    } catch (error) {
      toast.error("更新题目属性失败", error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={() => { if (!saving) onClose(); }} size="full" className="max-w-[1250px]" title="编辑题目属性"
      description="修改题型、分类和基本属性，不改变题目内容或文档编排。"
      footer={<div className="flex justify-end gap-2">
        <Button variant="outline" disabled={saving} onClick={onClose}>取消</Button>
        <Button variant="gold" loading={saving} onClick={() => void save()}>保存属性</Button>
      </div>}>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section aria-label="题目预览" className="min-w-0 rounded-lg border border-ink-100 p-4 lg:sticky lg:top-0 lg:max-h-[65vh] lg:overflow-y-auto">
          <h4 className="mb-3 text-sm font-semibold text-ink-700">题目预览</h4>
          <MathHtml className="text-sm leading-relaxed whitespace-pre-wrap">{question.stem}</MathHtml>
          {question.options?.map((option, index) => (
            <div key={index} className="mt-2 flex items-start gap-2 text-sm">
              <span className="shrink-0 font-mono">{String.fromCharCode(65 + index)}.</span>
              <MathHtml className="min-w-0">{option}</MathHtml>
            </div>
          ))}
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
            className="my-3 rounded border border-ink-100 px-3 py-1.5 text-xs text-gold-700 hover:bg-gold-50">
            {expanded ? "收起答案与解析" : "展开答案与解析"}
          </button>
          {expanded && <QuestionExpandedDetails question={question} />}
        </section>
        <section aria-label="属性编辑" className="min-w-0 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="题型" value={draft.type}
              options={includeCurrentQuestionType(questionTypes, draft.type)}
              onChange={(event) => setDraft((value) => ({ ...value, type: event.target.value as Question["type"] }))} />
            <Select label="难度" value={String(draft.difficulty)}
              options={[1, 2, 3, 4, 5].map((value) => ({ value: String(value), label: `${value} / 5` }))}
              onChange={(event) => setDraft((value) => ({ ...value, difficulty: Number(event.target.value) as Question["difficulty"] }))} />
            <Select label="推荐程度" value={String(draft.recommendation)}
              options={[1, 2, 3, 4, 5].map((value) => ({ value: String(value), label: `${value} / 5` }))}
              onChange={(event) => setDraft((value) => ({ ...value, recommendation: Number(event.target.value) as Question["recommendation"] }))} />
            <Select label="年级" value={draft.grade}
              options={[{ value: "", label: "未设置" }, ...includeCurrentOption(gradeOptions, draft.grade)]}
              onChange={(event) => setDraft((value) => ({ ...value, grade: event.target.value }))} />
            <Select label="学年" value={draft.schoolYear}
              options={[{ value: "", label: "未设置" }, ...includeCurrentOption(schoolYearOptions, draft.schoolYear)]}
              onChange={(event) => setDraft((value) => ({ ...value, schoolYear: event.target.value }))} />
            <Select label="学期" value={draft.semester} options={semesterOptions}
              onChange={(event) => setDraft((value) => ({ ...value, semester: event.target.value as ResourceSemester }))} />
            <Select label="题类" value={draft.category}
              options={[{ value: "", label: "未设置" }, ...includeCurrentMetadataOption(categoryOptions, draft.category, getCategoryLabel(draft.category))]}
              onChange={(event) => setDraft((value) => ({ ...value, category: event.target.value }))} />
            <Select label="来源" value={draft.sourceType}
              options={[{ value: "", label: "未设置" }, ...includeCurrentMetadataOption(sourceOptions, draft.sourceType, getSourceLabel(draft.sourceType))]}
              onChange={(event) => setDraft((value) => ({ ...value, sourceType: event.target.value }))} />
          </div>
          <div className="overflow-hidden rounded-lg border border-ink-100">
            <div role="group" aria-label="属性目录" className="grid grid-cols-2 gap-2 bg-mist p-2 sm:grid-cols-4">
              {catalogTabs.map((item) => (
                <button key={item.id} type="button" aria-pressed={activeTab === item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={cn("rounded-md border px-2 py-2 text-xs font-medium transition-colors",
                    activeTab === item.id ? "border-gold-300 bg-paper text-gold-700 shadow-sm" : "border-transparent text-ink-500 hover:bg-paper")}>
                  {item.label}（{draft[item.id].length}）
                </button>
              ))}
            </div>
            {tree ? (
              <SearchableTree key={activeTab} editable data={tree}
                editableSchoolId={activeTab === "thoughtMethodIds" || activeTab === "errorReasonIds" ? ownerId : schoolId}
                onDataChange={(updated) => {
                  setTrees((current) => ({ ...current, [activeTab]: updated }));
                  onTreeChange?.(activeTab, updated);
                }}
                title={tab.title} accent={activeTab === "chapterIds" ? "gold" : "teal"}
                checkable checkedIds={draft[activeTab]}
                onCheck={(ids) => setDraft((current) => ({ ...current, [activeTab]: ids }))}
                searchPlaceholder={`搜索${tab.label}...`} treeMaxHeightClassName="max-h-[320px]" />
            ) : <div className="p-6 text-center text-xs text-ink-400">{tree === null || !schoolId ? `${tab.title}加载失败` : "正在加载目录..."}</div>}
          </div>
        </section>
      </div>
    </Modal>
  );
}
