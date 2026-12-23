import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { MathLabDirectorySelector } from "./MathLabDirectorySelector";
import type { ResourceSemester } from "@/types";

export interface MathLabSelectOption {
  value: string;
  label: string;
}

const EMPTY_IDS: readonly string[] = [];

const SEMESTER_OPTIONS: { value: ResourceSemester; label: string }[] = [
  { value: "上学期", label: "上学期" },
  { value: "下学期", label: "下学期" },
  { value: "寒假", label: "寒假" },
  { value: "暑假", label: "暑假" },
];

/** 当前值不在选项列表时补一个同名选项，避免下拉框显示空白。 */
function includeCurrentOption(
  options: MathLabSelectOption[],
  currentValue?: string,
): MathLabSelectOption[] {
  if (!currentValue || options.some((option) => option.value === currentValue)) return options;
  return [{ value: currentValue, label: currentValue }, ...options];
}

export interface MathLabSavePayload {
  title: string;
  description: string;
  grade: string;
  schoolYear: string;
  semester: ResourceSemester;
  chapterIds: string[];
  knowledgePointIds: string[];
}

interface MathLabSaveDialogProps {
  open: boolean;
  saving?: boolean;
  initialTitle?: string;
  initialDescription?: string;
  gradeOptions: MathLabSelectOption[];
  schoolYearOptions: MathLabSelectOption[];
  defaultGrade: string;
  defaultSchoolYear: string;
  defaultSemester?: ResourceSemester;
  /** 已存在的素材时按钮显示“更新素材”。 */
  updating?: boolean;
  objectSummary?: string;
  /** 目录所属教师；未登录时为空，此时不加载目录。 */
  directoryScopeId?: string;
  /** 已有素材关联的章节课，用于回填勾选。 */
  initialChapterIds?: readonly string[];
  /** 已有素材关联的知识点，用于回填勾选。 */
  initialKnowledgePointIds?: readonly string[];
  onClose: () => void;
  onSubmit: (payload: MathLabSavePayload) => void | Promise<void>;
}

/** 保存数学实验到素材库：标题必填，另可填写说明与教材属性。 */
export function MathLabSaveDialog({
  open,
  saving = false,
  initialTitle = "",
  initialDescription = "",
  gradeOptions,
  schoolYearOptions,
  defaultGrade,
  defaultSchoolYear,
  defaultSemester = "上学期",
  updating = false,
  objectSummary,
  directoryScopeId,
  initialChapterIds = EMPTY_IDS,
  initialKnowledgePointIds = EMPTY_IDS,
  onClose,
  onSubmit,
}: MathLabSaveDialogProps) {
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialDescription);
  const [grade, setGrade] = useState(defaultGrade);
  const [schoolYear, setSchoolYear] = useState(defaultSchoolYear);
  const [semester, setSemester] = useState<ResourceSemester>(defaultSemester);
  // 弹窗打开时同步外部初值；关闭后不再跟随，避免已选值被外部重渲染覆盖。
  const [chapterIds, setChapterIds] = useState<string[]>(() => [...initialChapterIds]);
  const [knowledgePointIds, setKnowledgePointIds] = useState<string[]>(() => [...initialKnowledgePointIds]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setTitle(initialTitle);
    setDescription(initialDescription);
    setGrade(defaultGrade);
    setSchoolYear(defaultSchoolYear);
    setSemester(defaultSemester);
    setError("");
  }, [open, initialTitle, initialDescription, defaultGrade, defaultSchoolYear, defaultSemester]);

  useEffect(() => {
    if (!open) return;
    setChapterIds([...initialChapterIds]);
    setKnowledgePointIds([...initialKnowledgePointIds]);
    // 目录勾选只在弹窗打开的那一刻回填，父组件后续重渲染不重置用户已做的修改。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async () => {
    const trimmed = title.trim();
    if (!trimmed) {
      setError("请输入素材标题");
      return;
    }
    setError("");
    await onSubmit({
      title: trimmed.slice(0, 120),
      description: description.trim().slice(0, 500),
      grade: grade || defaultGrade,
      schoolYear: schoolYear || defaultSchoolYear,
      semester,
      chapterIds,
      knowledgePointIds,
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={updating ? "更新数学实验素材" : "保存到素材库"}
      description="保存当前 2D / 3D 实验内容，可在“我的资源 → 素材库”中查看并继续编辑。"
      footer={(
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>取消</Button>
          <Button variant="gold" onClick={() => void submit()} loading={saving} data-testid="math-lab-save-submit">
            {updating ? "更新素材" : "保存到素材库"}
          </Button>
        </div>
      )}
    >
      <div className="space-y-3">
        <Input
          label="素材标题"
          aria-label="素材标题"
          value={title}
          maxLength={120}
          placeholder="例如：三角形的中位线探究"
          onChange={(event) => {
            setTitle(event.target.value);
            setError("");
          }}
        />
        {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
        <Textarea
          label="素材说明（可选）"
          aria-label="素材说明"
          value={description}
          maxLength={500}
          rows={3}
          placeholder="补充实验目的、使用说明等"
          onChange={(event) => setDescription(event.target.value)}
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <Select
            label="年级"
            aria-label="年级"
            value={grade}
            options={includeCurrentOption(gradeOptions, grade)}
            onChange={(event) => setGrade(event.target.value)}
          />
          <Select
            label="学年"
            aria-label="学年"
            value={schoolYear}
            options={includeCurrentOption(schoolYearOptions, schoolYear)}
            onChange={(event) => setSchoolYear(event.target.value)}
          />
          <Select
            label="学期"
            aria-label="学期"
            value={semester}
            options={SEMESTER_OPTIONS}
            onChange={(event) => setSemester(event.target.value as ResourceSemester)}
          />
        </div>
        {objectSummary && (
          <p className="rounded-md bg-mist/60 px-2 py-1.5 text-xs text-ink-500">
            当前实验内容：{objectSummary}
          </p>
        )}
        <MathLabDirectorySelector
          scopeId={directoryScopeId}
          chapterIds={chapterIds}
          knowledgePointIds={knowledgePointIds}
          onChapterIdsChange={setChapterIds}
          onKnowledgePointIdsChange={setKnowledgePointIds}
        />
      </div>
    </Modal>
  );
}
