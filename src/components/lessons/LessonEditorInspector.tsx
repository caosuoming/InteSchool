import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Blocks,
  FileBox,
  FileQuestion,
  EyeOff,
  FlaskConical,
  Image as ImageIcon,
  Link as LinkIcon,
  Music2,
  Plus,
  Scissors,
  Star,
  Trash2,
  Type,
  Video,
  X,
} from "lucide-react";
import type {
  LessonElementActionAnimation,
  LessonElementAnimation,
  LessonElementExitAnimation,
  LessonSlide,
  LessonSlideElement,
  LessonSlideTextRegion,
  LessonQuestionContentSection,
  Question,
  SchoolClass,
  Student,
} from "@/types";
import { QuestionPageProperties } from "./QuestionPageProperties";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import { MathHtml } from "@/components/ui/MathHtml";
import { Modal } from "@/components/ui/Modal";
import { QuestionSupplementaryDetails } from "@/components/question/QuestionSupplementaryDetails";
import { LessonQuestionListEditor } from "./LessonQuestionListEditor";
import { getLessonSlideQuestions } from "@/lib/lesson-slide-questions";
import {
  getLessonElementAnimationOrder,
  hasLessonElementAnimation,
} from "@/lib/lesson-animation";
import { renderMathHtml, serializeMathHtml } from "@/lib/math-html";
import { cn } from "@/lib/utils";

export type LessonEditorInspectorTab = "content" | "properties" | "animation" | "association";

type AnimationPanel = "element" | "order";
type AssociationPanel = "students" | "questions";

interface LessonEditorInspectorProps {
  slide: LessonSlide;
  elements: LessonSlideElement[];
  selectedElement: LessonSlideElement | null;
  selectedTextRegion: LessonSlideTextRegion | null;
  students: Student[];
  classes: SchoolClass[];
  selectedClassIds: string[];
  followedStudentIds: ReadonlySet<string>;
  studentWeaknessById: Readonly<Record<string, number | null | undefined>>;
  currentQuestion: Question | null;
  teacherId?: string;
  relatedQuestions: Question[];
  relatedQuestionsLoading: boolean;
  relatedQuestionsById: Record<string, Question>;
  canDeleteSlide: boolean;
  canMergeSlide: boolean;
  canPasteElement: boolean;
  multiSlideSelection?: boolean;
  onSelectElement: (id: string | null) => void;
  onSelectTextRegion: (region: LessonSlideTextRegion | null) => void;
  onUpdateElement: (patch: Partial<LessonSlideElement>) => void;
  onDeleteElement: () => void;
  onCopyElement: () => void;
  onCutElement: () => void;
  onPasteElement: () => void;
  onUpdateTextStyle: (region: LessonSlideTextRegion, fontSize: number) => void;
  onUpdateSlide: (patch: Partial<LessonSlide> | ((slide: LessonSlide) => Partial<LessonSlide>)) => void;
  onAddText: () => void;
  onAddImage: (file: File) => void;
  onAddLink: () => void;
  onAddMaterial: () => void;
  onAddQuestion: () => void;
  onAddSlide: () => void;
  onSplitSlide: () => void;
  onMergeSlide: () => void;
  onDeleteSlide: () => void;
  onOpenFormulaEditor: (field: "stem" | "answer" | "analysis", questionIndex?: number, optionIndex?: number) => void;
  onEditQuestion: (questionIndex: number, section: Exclude<LessonQuestionContentSection, "supplementary">, optionIndex?: number) => void;
  onQuestionLayoutChange: (questionIndex: number, layout: { x: number; y: number; width: number }) => void;
  onSetAnimationOrder: (elementId: string, order: number) => void;
  onToggleStudent: (studentId: string) => void;
  onLoadRelatedQuestions: () => void;
  onAddRelatedQuestion: (question: Question) => void;
  onRemoveRelatedQuestion: (questionId: string) => void;
  onEditQuestionMetadata: () => void;
}

const QUESTION_TYPE_LABEL: Record<string, string> = {
  single: "单选",
  multiple: "多选",
  judge: "判断",
  short: "填空",
  essay: "解答",
  comprehensive: "综合",
};

const TEXT_REGION_LABEL: Record<LessonSlideTextRegion, string> = {
  title: "页面标题",
  content: "页面正文",
  stem: "题干",
  options: "选项",
};

const DEFAULT_TEXT_SIZE: Record<LessonSlideTextRegion, number> = {
  title: 32,
  content: 20,
  stem: 24,
  options: 16,
};

const SLIDE_BACKGROUND_PRESETS = [
  { label: "纯白", value: "#FFFFFF" },
  { label: "暖白", value: "#FFFEF8" },
  { label: "浅灰", value: "#F5F7FA" },
  { label: "浅蓝", value: "#F1F7FF" },
  { label: "浅绿", value: "#F3FAF5" },
] as const;

function elementLabel(element: LessonSlideElement, index: number): string {
  if (element.kind === "webpage") return element.title || `网页 ${index + 1}`;
  if (element.kind === "geogebra") return element.title || `GeoGebra ${index + 1}`;
  if (element.kind === "mathLab") return element.title || `数学实验 ${index + 1}`;
  if (element.kind === "image") return element.alt || `图片 ${index + 1}`;
  if (element.kind === "audio") return element.title || `音频 ${index + 1}`;
  if (element.kind === "video") return element.title || `视频 ${index + 1}`;
  if (element.kind === "text" && element.href) return element.content || `链接 ${index + 1}`;
  return element.content?.trim().slice(0, 18) || `文本 ${index + 1}`;
}

function elementPreviewText(element: LessonSlideElement, index: number): string {
  if (element.kind === "webpage") return element.title || `网页 ${index + 1}`;
  if (element.kind === "geogebra") return element.title || `GeoGebra ${index + 1}`;
  if (element.kind === "image") return element.alt || `图片 ${index + 1}`;
  if (element.kind === "audio") return element.title || `音频 ${index + 1}`;
  if (element.kind === "video") return element.title || `视频 ${index + 1}`;
  if (element.kind === "text" && element.href) return element.content || `链接 ${index + 1}`;
  return element.content?.trim() || `文本 ${index + 1}`;
}

function MathTextPropertyEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || document.activeElement === editor) return;
    const rendered = renderMathHtml(value);
    if (editor.innerHTML !== rendered) editor.innerHTML = rendered;
  }, [value]);

  const readValue = () => {
    const editor = editorRef.current;
    if (!editor) return "";
    return editor.innerHTML === "<br>"
      ? ""
      : serializeMathHtml(editor.innerHTML);
  };

  const commit = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const serialized = readValue();
    onChange(serialized);
    const rendered = renderMathHtml(serialized);
    if (editor.innerHTML !== rendered) editor.innerHTML = rendered;
  };

  return (
    <div
      ref={editorRef}
      role="textbox"
      aria-label="文本内容"
      aria-multiline="true"
      contentEditable
      suppressContentEditableWarning
      className={cn(
        "input-base min-h-[112px] resize-y overflow-auto whitespace-pre-wrap py-2 text-sm leading-6",
        "focus:outline-none",
      )}
      onInput={() => onChange(readValue())}
      onBlur={commit}
    />
  );
}

export function LessonEditorInspector({
  slide,
  elements,
  selectedElement,
  selectedTextRegion,
  students,
  classes,
  selectedClassIds,
  followedStudentIds,
  studentWeaknessById,
  currentQuestion,
  teacherId,
  relatedQuestions,
  relatedQuestionsLoading,
  relatedQuestionsById,
  canDeleteSlide,
  canMergeSlide,
  canPasteElement,
  multiSlideSelection = false,
  onSelectElement,
  onSelectTextRegion,
  onUpdateElement,
  onDeleteElement,
  onCopyElement,
  onCutElement,
  onPasteElement,
  onUpdateTextStyle,
  onUpdateSlide,
  onAddText,
  onAddImage,
  onAddLink,
  onAddMaterial,
  onAddQuestion,
  onAddSlide,
  onSplitSlide,
  onMergeSlide,
  onDeleteSlide,
  onOpenFormulaEditor,
  onEditQuestion,
  onQuestionLayoutChange,
  onSetAnimationOrder,
  onToggleStudent,
  onLoadRelatedQuestions,
  onAddRelatedQuestion,
  onRemoveRelatedQuestion,
  onEditQuestionMetadata,
}: LessonEditorInspectorProps) {
  const [tab, setTab] = useState<LessonEditorInspectorTab>("content");
  const [animationPanel, setAnimationPanel] = useState<AnimationPanel>("element");
  const [associationPanel, setAssociationPanel] = useState<AssociationPanel>("students");
  const [activeStudentClassId, setActiveStudentClassId] = useState("");
  const [questionDetail, setQuestionDetail] = useState<Question | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tab === "association" && associationPanel === "questions") {
      onLoadRelatedQuestions();
    }
  }, [associationPanel, onLoadRelatedQuestions, tab]);

  const selectElement = (id: string | null) => {
    onSelectElement(id);
    if (id) onSelectTextRegion(null);
  };

  const selectTextRegion = (region: LessonSlideTextRegion | null) => {
    onSelectTextRegion(region);
    if (region) onSelectElement(null);
  };

  const handleImageFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return;
    onAddImage(file);
  };

  const animatedElements = elements.filter(hasLessonElementAnimation);
  const animationOrderOf = (element: LessonSlideElement) => (
    getLessonElementAnimationOrder(element) ?? animatedElements.indexOf(element) + 1
  );
  const orderedElements = [...animatedElements].sort((left, right) => {
    const orderDifference = animationOrderOf(left) - animationOrderOf(right);
    return orderDifference || elements.indexOf(left) - elements.indexOf(right);
  });
  const animationOrders = [...new Set(orderedElements.map(animationOrderOf))];
  const selectedClasses = selectedClassIds
    .map((classId) => classes.find((item) => item.id === classId))
    .filter((item): item is SchoolClass => Boolean(item));
  const effectiveStudentClassId = selectedClassIds.includes(activeStudentClassId)
    ? activeStudentClassId
    : selectedClasses[0]?.id || "";
  const visibleStudents = students.filter((student) => student.classId === effectiveStudentClassId);
  const selectedStudentIds = new Set(slide.askableStudentIds || []);
  const selectableStudentIds = new Set(
    students
      .filter((student) => selectedClassIds.includes(student.classId))
      .map((student) => student.id),
  );
  const selectedStudentCount = [...selectedStudentIds]
    .filter((studentId) => selectableStudentIds.has(studentId)).length;
  const hiddenClassIds = new Set(slide.hiddenClassIds || []);

  const toggleSlideHiddenClass = (classId: string) => {
    const next = new Set(hiddenClassIds);
    if (next.has(classId)) next.delete(classId);
    else next.add(classId);
    onUpdateSlide({ hiddenClassIds: next.size > 0 ? [...next] : undefined });
  };

  const updateSelectedAnimation = (patch: Partial<LessonSlideElement>) => {
    if (!selectedElement) return;
    const nextElement = { ...selectedElement, ...patch } as LessonSlideElement;
    const hasAnimation = hasLessonElementAnimation(nextElement);
    const existingOrder = hasLessonElementAnimation(selectedElement)
      ? getLessonElementAnimationOrder(selectedElement)
      : null;
    const nextOrder = animatedElements.reduce(
      (maximum, element) => Math.max(maximum, animationOrderOf(element)),
      0,
    ) + 1;
    onUpdateElement({
      ...patch,
      animationOrder: hasAnimation ? existingOrder ?? nextOrder : undefined,
    });
  };

  const moveAnimationGroup = (element: LessonSlideElement, direction: -1 | 1) => {
    const currentOrder = animationOrderOf(element);
    const currentGroupIndex = animationOrders.indexOf(currentOrder);
    const targetOrder = animationOrders[currentGroupIndex + direction];
    if (targetOrder === undefined) return;

    animatedElements.forEach((item) => {
      const order = animationOrderOf(item);
      if (order === currentOrder) onSetAnimationOrder(item.id, targetOrder);
      if (order === targetOrder) onSetAnimationOrder(item.id, currentOrder);
    });
  };

  const setAnimationWithPrevious = (
    element: LessonSlideElement,
    previousElement: LessonSlideElement,
    withPrevious: boolean,
  ) => {
    const previousOrder = animationOrderOf(previousElement);
    if (withPrevious) {
      onSetAnimationOrder(element.id, previousOrder);
      return;
    }

    const splitOrder = previousOrder + 1;
    animatedElements.forEach((item) => {
      if (item.id === element.id) return;
      const order = animationOrderOf(item);
      if (order >= splitOrder) onSetAnimationOrder(item.id, order + 1);
    });
    onSetAnimationOrder(element.id, splitOrder);
  };
  const canInsertElements = slide.type !== "courseware";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="grid grid-cols-4 border-b border-ink-200">
        {([
          ["content", "内容"],
          ["properties", "属性"],
          ["animation", "动画"],
          ["association", "关联"],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            className={cn(
              "border-b-2 px-1 py-2.5 text-xs font-medium transition-colors",
              tab === value
                ? "border-gold-400 text-gold-700"
                : "border-transparent text-ink-500 hover:text-ink-800",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-auto p-3">
        {tab === "content" && (
          <div className="space-y-4">
            <div>
              <div className="mb-2 text-xs font-medium text-ink-700">插入内容</div>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" size="sm" className="h-auto flex-col gap-1 py-3" onClick={onAddText} disabled={!canInsertElements}>
                  <Type className="h-4 w-4" />
                  文本
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-auto flex-col gap-1 py-3"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={!canInsertElements}
                >
                  <ImageIcon className="h-4 w-4" />
                  图片
                </Button>
                <Button variant="outline" size="sm" className="h-auto flex-col gap-1 py-3" onClick={onAddLink} disabled={!canInsertElements}>
                  <LinkIcon className="h-4 w-4" />
                  超链接
                </Button>
                <Button variant="outline" size="sm" className="h-auto flex-col gap-1 py-3" onClick={onAddMaterial} disabled={!canInsertElements}>
                  <FileBox className="h-4 w-4" />
                  素材
                </Button>
                <Button variant="outline" size="sm" className="h-auto flex-col gap-1 py-3" onClick={onAddQuestion}>
                  <FileQuestion className="h-4 w-4" />
                  {multiSlideSelection ? "多页合并" : "题目"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-auto flex-col gap-1 py-3"
                  onClick={onPasteElement}
                  disabled={!canPasteElement || !canInsertElements}
                >
                  <ClipboardPaste className="h-4 w-4" />
                  粘贴元素
                </Button>
              </div>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                  handleImageFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </div>

            <div className="border-t border-ink-100 pt-3">
              <div className="mb-2 flex items-center justify-between text-xs font-medium text-ink-700">
                <span>页面对象</span>
                <span className="text-[11px] font-normal text-ink-400">{elements.length} 个自由元素</span>
              </div>
              <div className="space-y-1.5">
                {(["title", "content", "stem", "options"] as LessonSlideTextRegion[])
                  .filter((region) => {
                    if (slide.freeformLayout) return false;
                    if (region === "stem" || region === "options") return slide.type === "question";
                    if (region === "content") return slide.type !== "question" && Boolean(slide.content);
                    return slide.type !== "question";
                  })
                  .map((region) => (
                    <button
                      key={region}
                      type="button"
                      onClick={() => {
                        selectTextRegion(region);
                        setTab("properties");
                      }}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs",
                        selectedTextRegion === region
                          ? "border-gold-300 bg-gold-50 text-gold-800"
                          : "border-ink-100 text-ink-700 hover:border-ink-300",
                      )}
                    >
                      <Type className="h-3.5 w-3.5" />
                      <span className="flex-1">{TEXT_REGION_LABEL[region]}</span>
                    </button>
                  ))}
                {elements.map((element, index) => (
                  <button
                    key={element.id}
                    type="button"
                    onClick={() => {
                      selectElement(element.id);
                      setTab("properties");
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs",
                      selectedElement?.id === element.id
                        ? "border-gold-300 bg-gold-50 text-gold-800"
                        : "border-ink-100 text-ink-700 hover:border-ink-300",
                    )}
                  >
                    {element.kind === "image" ? <ImageIcon className="h-3.5 w-3.5" />
                      : element.kind === "audio" ? <Music2 className="h-3.5 w-3.5" />
                      : element.kind === "video" ? <Video className="h-3.5 w-3.5" />
                      : element.kind === "geogebra" ? <Blocks className="h-3.5 w-3.5" />
                      : element.kind === "mathLab" ? <FlaskConical className="h-3.5 w-3.5" />
                      : element.kind === "webpage" || (element.kind === "text" && element.href) ? <LinkIcon className="h-3.5 w-3.5" />
                      : <Type className="h-3.5 w-3.5" />}
                    {element.kind === "text" ? (
                      <MathHtml className="min-w-0 flex-1 truncate text-xs leading-5 [&_.katex-formula-block]:inline">
                        {elementPreviewText(element, index)}
                      </MathHtml>
                    ) : (
                      <span className="min-w-0 flex-1 truncate">{elementLabel(element, index)}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === "properties" && selectedTextRegion && (
          <div className="space-y-4">
            <div className="rounded-lg bg-mist px-3 py-2 text-sm font-medium text-ink-800">
              {TEXT_REGION_LABEL[selectedTextRegion]}
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-600">字号</label>
              <Input
                aria-label="字号"
                type="number"
                min={12}
                max={96}
                value={slide.textStyles?.[selectedTextRegion]?.fontSize || DEFAULT_TEXT_SIZE[selectedTextRegion]}
                onChange={(event) => onUpdateTextStyle(selectedTextRegion, Number(event.target.value) || DEFAULT_TEXT_SIZE[selectedTextRegion])}
              />
            </div>
            <Button variant="outline" size="sm" className="w-full" onClick={() => selectTextRegion(null)}>
              返回页面属性
            </Button>
          </div>
        )}

        {tab === "properties" && slide.type === "question" && currentQuestion && currentQuestion.id === slide.questionId && teacherId && (
          <QuestionPageProperties key={currentQuestion.id} question={currentQuestion} teacherId={teacherId} students={students} onEdit={onEditQuestionMetadata} />
        )}

        {tab === "properties" && !selectedTextRegion && selectedElement && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg bg-mist px-3 py-2 text-sm font-medium text-ink-800">
              {selectedElement.kind === "image" ? <ImageIcon className="h-4 w-4" />
                : selectedElement.kind === "geogebra" ? <Blocks className="h-4 w-4" />
                : selectedElement.kind === "mathLab" ? <FlaskConical className="h-4 w-4" />
                : selectedElement.kind === "audio" ? <Music2 className="h-4 w-4" />
                : selectedElement.kind === "video" ? <Video className="h-4 w-4" />
                : selectedElement.kind === "webpage" ? <LinkIcon className="h-4 w-4" />
                : selectedElement.kind === "text" && selectedElement.href ? <LinkIcon className="h-4 w-4" />
                : <Type className="h-4 w-4" />}
              {selectedElement.kind === "image" ? "图片元素"
                : selectedElement.kind === "geogebra" ? "GeoGebra 课件"
                : selectedElement.kind === "mathLab" ? "数学实验预览"
                : selectedElement.kind === "audio" ? "音频素材"
                : selectedElement.kind === "video" ? "视频素材"
                : selectedElement.kind === "webpage" ? "网页素材"
                : selectedElement.kind === "text" && selectedElement.href ? "超链接元素"
                : "文本元素"}
            </div>

            {selectedElement.kind === "text" ? (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-600">文本内容</label>
                  <MathTextPropertyEditor
                    value={selectedElement.content}
                    onChange={(content) => onUpdateElement({ content })}
                  />
                </div>
                {selectedElement.href !== undefined && (
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-ink-600">链接地址</label>
                    <Input
                      type="url"
                      value={selectedElement.href}
                      onChange={(event) => onUpdateElement({ href: event.target.value })}
                      placeholder="https://example.com"
                    />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs font-medium text-ink-600">
                    字号
                    <Input
                      type="number"
                      min={12}
                      max={96}
                      value={selectedElement.fontSize || 24}
                      onChange={(event) => onUpdateElement({ fontSize: Number(event.target.value) || 24 })}
                    />
                  </label>
                  <label className="text-xs font-medium text-ink-600">
                    对齐
                    <select
                      value={selectedElement.textAlign || "left"}
                      onChange={(event) => onUpdateElement({ textAlign: event.target.value as "left" | "center" | "right" })}
                      className="input-base"
                    >
                      <option value="left">左对齐</option>
                      <option value="center">居中</option>
                      <option value="right">右对齐</option>
                    </select>
                  </label>
                </div>
              </>
            ) : selectedElement.kind === "image" ? (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">图片说明</label>
                <Input
                  value={selectedElement.alt || ""}
                  onChange={(event) => onUpdateElement({ alt: event.target.value })}
                  placeholder="课件图片"
                />
              </div>
            ) : selectedElement.kind === "webpage" ? (
              <div className="space-y-3">
                <label className="block text-xs font-medium text-ink-600">显示方式</label>
                <select aria-label="网页素材显示方式" className="input-base w-full" value={selectedElement.displayMode} onChange={(event) => onUpdateElement({ displayMode: event.target.value as "embed" | "button" })}>
                  <option value="embed">嵌入当前页面</option>
                  <option value="button">点击按钮在新页面打开</option>
                </select>
                <label className="block text-xs font-medium text-ink-600">背景颜色</label>
                <select
                  aria-label="网页素材背景模式"
                  className="input-base w-full"
                  value={selectedElement.backgroundColor ? "custom" : "slide"}
                  onChange={(event) => onUpdateElement({
                    backgroundColor: event.target.value === "custom" ? (slide.backgroundColor || "#FFFFFF") : undefined,
                  })}
                >
                  <option value="slide">与页面背景一致</option>
                  <option value="custom">自定义</option>
                </select>
                {selectedElement.backgroundColor && (
                  <Input
                    aria-label="网页素材背景颜色"
                    type="color"
                    value={selectedElement.backgroundColor}
                    onChange={(event) => onUpdateElement({ backgroundColor: event.target.value })}
                  />
                )}
                <label className="block text-xs font-medium text-ink-600">标题</label>
                <Input value={selectedElement.title} onChange={(event) => onUpdateElement({ title: event.target.value })} />
              </div>
            ) : selectedElement.kind === "geogebra" ? (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">GGB 课件名称</label>
                <Input
                  value={selectedElement.title}
                  onChange={(event) => onUpdateElement({ title: event.target.value })}
                />
              </div>
            ) : selectedElement.kind === "mathLab" ? (
              <div className="space-y-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-600">数学实验名称</label>
                  <Input
                    value={selectedElement.title}
                    onChange={(event) => onUpdateElement({ title: event.target.value })}
                    placeholder="数学实验"
                  />
                </div>
                <div className="rounded-lg bg-mist px-2.5 py-2 text-[11px] leading-5 text-ink-500">
                  嵌入的数学实验可在课堂上直接选中、拖动和缩放，工具栏默认折叠；这些操作仅影响本次放映，如需永久修改实验图形，请到“我的资源 → 素材库”打开数学实验编辑后重新保存该素材。
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-600">素材名称</label>
                  <Input
                    value={selectedElement.title || ""}
                    onChange={(event) => onUpdateElement({ title: event.target.value })}
                    placeholder={selectedElement.kind === "video" ? "视频素材" : "音频素材"}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-600">预约播放时刻</label>
                  <Input
                    aria-label="预约播放时刻"
                    type="time"
                    value={selectedElement.scheduledPlayAt || ""}
                    onChange={(event) => onUpdateElement({ scheduledPlayAt: event.target.value || undefined })}
                  />
                  <div className="mt-1 text-[11px] leading-5 text-ink-400">留空时仅手动播放；预览/上课到达该时刻后自动播放。</div>
                </div>
              </div>
            )}

            <div>
              <div className="mb-2 text-xs font-medium text-ink-600">位置与尺寸（%）</div>
              <div className="grid grid-cols-2 gap-2">
                {(["x", "y", "width", "height"] as const).map((field) => (
                  <label key={field} className="text-[11px] text-ink-500">
                    {{ x: "横坐标", y: "纵坐标", width: "宽度", height: "高度" }[field]}
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={Math.round(selectedElement[field])}
                      onChange={(event) => onUpdateElement({ [field]: Number(event.target.value) } as Partial<LessonSlideElement>)}
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" size="sm" onClick={onCopyElement}>
                <Copy className="h-4 w-4" />复制元素
              </Button>
              <Button variant="outline" size="sm" onClick={onCutElement}>
                <Scissors className="h-4 w-4" />剪切元素
              </Button>
            </div>
            <Button variant="ghost" size="sm" className="w-full text-red-500" onClick={onDeleteElement}>
              <Trash2 className="h-4 w-4" />删除元素
            </Button>
            <Button variant="outline" size="sm" className="w-full" onClick={() => selectElement(null)}>
              返回页面属性
            </Button>
          </div>
        )}

        {tab === "properties" && !selectedTextRegion && !selectedElement && (
          <div className="space-y-4">
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={onPasteElement}
              disabled={!canPasteElement || !canInsertElements}
            >
              <ClipboardPaste className="h-4 w-4" />粘贴元素
            </Button>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-600">页面标题</label>
              <Input value={slide.title} onChange={(event) => onUpdateSlide({ title: event.target.value })} />
            </div>
            {(slide.type === "knowledge" || slide.type === "section") && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-600">页面内容</label>
                <Textarea
                  value={slide.content || ""}
                  onChange={(event) => onUpdateSlide({ content: event.target.value })}
                  rows={7}
                />
              </div>
            )}
            {slide.type === "question" && getLessonSlideQuestions(slide).length > 0 && (
              <LessonQuestionListEditor key={slide.id} slide={slide} onUpdateSlide={onUpdateSlide}
                onOpenFormulaEditor={(field, index, optionIndex) => optionIndex === undefined
                  ? onOpenFormulaEditor(field, index)
                  : onOpenFormulaEditor(field, index, optionIndex)}
                onEditQuestion={onEditQuestion} onQuestionLayoutChange={onQuestionLayoutChange} />
            )}
            <div className="border-t border-ink-100 pt-3">
              <div className="mb-3 text-xs font-medium text-ink-600">页面控制</div>
              <div className="space-y-4">
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-ink-600">页面背景</label>
                    {slide.backgroundColor && (
                      <button
                        type="button"
                        className="text-[11px] text-ink-400 underline decoration-ink-200 underline-offset-2 hover:text-ink-700"
                        onClick={() => onUpdateSlide({ backgroundColor: undefined })}
                      >
                        使用默认背景
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {SLIDE_BACKGROUND_PRESETS.map((preset) => {
                      const active = (slide.backgroundColor || "").toUpperCase() === preset.value;
                      return (
                        <button
                          key={preset.value}
                          type="button"
                          aria-label={`设置页面背景：${preset.label}`}
                          aria-pressed={active}
                          title={preset.label}
                          onClick={() => onUpdateSlide({ backgroundColor: preset.value })}
                          className={cn(
                            "h-7 w-7 rounded-full border-2 shadow-sm transition-transform hover:scale-105",
                            active ? "border-gold-500 ring-2 ring-gold-100" : "border-ink-200",
                          )}
                          style={{ backgroundColor: preset.value }}
                        />
                      );
                    })}
                    <label className="flex items-center gap-2 rounded-md border border-ink-200 px-2 py-1 text-[11px] text-ink-500">
                      自定义
                      <input
                        type="color"
                        aria-label="自定义页面背景色"
                        value={slide.backgroundColor || "#FFFFFF"}
                        onChange={(event) => onUpdateSlide({ backgroundColor: event.target.value.toUpperCase() })}
                        className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
                      />
                    </label>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-medium text-ink-600">本页不显示给</div>
                  <div className="mb-2 text-[11px] leading-5 text-ink-400">
                    仅影响上课时的页面序列；未勾选的授课班级仍正常显示本页。
                  </div>
                  {selectedClasses.length === 0 ? (
                    <div className="rounded-lg bg-mist px-3 py-4 text-center text-xs text-ink-400">
                      请先选择授课班级
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {selectedClasses.map((item) => {
                        const hidden = hiddenClassIds.has(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-label={`切换${item.name}当前页可见性`}
                            aria-pressed={hidden}
                            onClick={() => toggleSlideHiddenClass(item.id)}
                            className={cn(
                              "flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors",
                              hidden
                                ? "border-amber-200 bg-amber-50 text-amber-800"
                                : "border-ink-100 text-ink-700 hover:border-ink-300",
                            )}
                          >
                            <EyeOff className={cn("h-3.5 w-3.5", hidden ? "text-amber-600" : "text-ink-300")} />
                            <span className="min-w-0 flex-1 truncate">{item.grade} · {item.name}</span>
                            <span className={cn("text-[10px]", hidden ? "text-amber-700" : "text-ink-400")}>
                              {hidden ? "不显示" : "显示"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="border-t border-ink-100 pt-3">
              <div className="mb-2 text-xs font-medium text-ink-600">页面操作</div>
              <div className="space-y-2">
                <Button variant="outline" size="sm" className="w-full" onClick={onAddSlide}>
                  <Plus className="h-4 w-4" />在下方插入新页
                </Button>
                {slide.type === "knowledge" && (
                  <>
                    <Button variant="outline" size="sm" className="w-full" onClick={onSplitSlide}>拆分当前页</Button>
                    <Button variant="outline" size="sm" className="w-full" onClick={onMergeSlide} disabled={!canMergeSlide}>与下一页合并</Button>
                  </>
                )}
                <Button variant="ghost" size="sm" className="w-full text-red-500" onClick={onDeleteSlide} disabled={!canDeleteSlide}>
                  <Trash2 className="h-4 w-4" />删除当前页
                </Button>
              </div>
            </div>
          </div>
        )}

        {tab === "animation" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 rounded-lg bg-mist p-1">
              {(["element", "order"] as AnimationPanel[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAnimationPanel(value)}
                  className={cn(
                    "rounded-md px-2 py-1.5 text-xs font-medium",
                    animationPanel === value ? "bg-paper text-ink-900 shadow-sm" : "text-ink-500",
                  )}
                >
                  {value === "element" ? "元素" : "顺序"}
                </button>
              ))}
            </div>

            {animationPanel === "element" && (
              selectedElement ? (
                <div className="space-y-3">
                  <div className="rounded-lg border border-gold-200 bg-gold-50 p-2 text-xs text-gold-800">
                    {elementLabel(selectedElement, elements.indexOf(selectedElement))}
                  </div>
                  <label className="block text-xs font-medium text-ink-600">
                    出现
                    <select
                      className="input-base"
                      value={selectedElement.enterAnimation || selectedElement.animation || "none"}
                      onChange={(event) => updateSelectedAnimation({
                        enterAnimation: event.target.value as LessonElementAnimation,
                        animation: event.target.value as LessonElementAnimation,
                      })}
                    >
                      <option value="none">无</option>
                      <option value="fade">淡入</option>
                      <option value="rise">上浮</option>
                      <option value="zoom">缩放</option>
                    </select>
                  </label>
                  <label className="block text-xs font-medium text-ink-600">
                    动作
                    <select
                      className="input-base"
                      value={selectedElement.actionAnimation || "none"}
                      onChange={(event) => updateSelectedAnimation({ actionAnimation: event.target.value as LessonElementActionAnimation })}
                    >
                      <option value="none">无</option>
                      <option value="pulse">脉冲</option>
                      <option value="sway">摆动</option>
                      <option value="spin">旋转</option>
                    </select>
                  </label>
                  <label className="block text-xs font-medium text-ink-600">
                    消失
                    <select
                      className="input-base"
                      value={selectedElement.exitAnimation || "none"}
                      onChange={(event) => updateSelectedAnimation({ exitAnimation: event.target.value as LessonElementExitAnimation })}
                    >
                      <option value="none">无</option>
                      <option value="fade">淡出</option>
                      <option value="shrink">缩小</option>
                      <option value="drop">下落</option>
                    </select>
                  </label>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-xs text-ink-500">选择一个自由元素后设置出现、动作和消失效果。</div>
                  {elements.map((element, index) => (
                    <button
                      key={element.id}
                      type="button"
                      onClick={() => selectElement(element.id)}
                      className="flex w-full items-center gap-2 rounded-lg border border-ink-100 px-2.5 py-2 text-left text-xs text-ink-700 hover:border-gold-300"
                    >
                      {element.kind === "image" ? <ImageIcon className="h-3.5 w-3.5" />
                        : element.kind === "geogebra" ? <Blocks className="h-3.5 w-3.5" />
                        : element.kind === "mathLab" ? <FlaskConical className="h-3.5 w-3.5" />
                        : element.kind === "audio" ? <Music2 className="h-3.5 w-3.5" />
                        : element.kind === "video" ? <Video className="h-3.5 w-3.5" />
                        : <Type className="h-3.5 w-3.5" />}
                      <span className="truncate">{elementLabel(element, index)}</span>
                    </button>
                  ))}
                </div>
              )
            )}

            {animationPanel === "order" && (
              <div className="space-y-2">
                <div className="rounded-lg bg-mist px-2.5 py-2 text-[11px] leading-5 text-ink-500">
                  只排列已添加动画的对象。步骤号相同的对象会在同一次“下一页”操作中同时执行。
                </div>
                {orderedElements.length === 0 ? (
                  <div className="py-6 text-center text-xs text-ink-400">暂无已添加动画的对象</div>
                ) : orderedElements.map((element, index) => {
                  const label = elementLabel(element, elements.indexOf(element));
                  const order = animationOrderOf(element);
                  const groupIndex = animationOrders.indexOf(order);
                  const previousElement = orderedElements[index - 1];
                  const withPrevious = previousElement
                    ? animationOrderOf(previousElement) === order
                    : false;

                  return (
                    <div key={element.id} className="rounded-lg border border-ink-100 p-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 min-w-7 items-center justify-center rounded border border-ink-200 bg-mist px-1 font-mono text-xs font-semibold text-ink-600">
                          {order}
                        </span>
                        <button type="button" className="min-w-0 flex-1 truncate text-left text-xs text-ink-700" onClick={() => selectElement(element.id)}>
                          {label}
                        </button>
                        <div className="flex overflow-hidden rounded border border-ink-200">
                          <button
                            type="button"
                            className="p-1.5 text-ink-500 transition-colors hover:bg-mist disabled:cursor-not-allowed disabled:text-ink-200"
                            aria-label={`${label}上移`}
                            title="提前一个动画步骤"
                            disabled={groupIndex <= 0}
                            onClick={() => moveAnimationGroup(element, -1)}
                          >
                            <ChevronUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            className="border-l border-ink-200 p-1.5 text-ink-500 transition-colors hover:bg-mist disabled:cursor-not-allowed disabled:text-ink-200"
                            aria-label={`${label}下移`}
                            title="延后一个动画步骤"
                            disabled={groupIndex < 0 || groupIndex >= animationOrders.length - 1}
                            onClick={() => moveAnimationGroup(element, 1)}
                          >
                            <ChevronDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <Input
                          type="number"
                          min={1}
                          max={Math.max(1, elements.length)}
                          value={order}
                          aria-label={`${label}出现步骤`}
                          className="h-8 w-14 px-1 text-center font-mono text-xs"
                          onChange={(event) => {
                            const nextOrder = Math.max(1, Math.min(
                              Math.max(1, elements.length),
                              Number.parseInt(event.target.value, 10) || 1,
                            ));
                            onSetAnimationOrder(element.id, nextOrder);
                          }}
                        />
                      </div>
                      {previousElement && (
                        <label className="mt-2 flex cursor-pointer items-center gap-2 pl-9 text-[11px] text-ink-500">
                          <input
                            type="checkbox"
                            checked={withPrevious}
                            aria-label={`${label}与上一动画同时`}
                            onChange={(event) => setAnimationWithPrevious(
                              element,
                              previousElement,
                              event.target.checked,
                            )}
                          />
                          与上一动画同时
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === "association" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 rounded-lg bg-mist p-1">
              {(["students", "questions"] as AssociationPanel[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAssociationPanel(value)}
                  className={cn(
                    "rounded-md px-2 py-1.5 text-xs font-medium",
                    associationPanel === value ? "bg-paper text-ink-900 shadow-sm" : "text-ink-500",
                  )}
                >
                  {value === "students" ? "相关学生" : "相关题"}
                </button>
              ))}
            </div>

            {associationPanel === "students" && (
              <div className="space-y-2.5">
                {selectedClasses.length === 0 ? (
                  <div className="rounded-lg bg-mist px-3 py-5 text-center text-xs text-ink-400">
                    请先选择授课班级
                  </div>
                ) : (
                  <>
                    <div className="space-y-1 text-xs text-ink-500">
                      <div className="text-[11px] text-ink-400">
                        {slide.type === "question" && currentQuestion?.knowledgePointIds?.length
                          ? "按当前题目知识点薄弱度排序；金色五角星为“我的学生”中的关注学生"
                          : "金色五角星为“我的学生”中的关注学生，关注学生优先显示"}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="相关学生班级">
                      {selectedClasses.map((item) => {
                        const active = item.id === effectiveStudentClassId;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            title={`${item.grade} · ${item.name}`}
                            onClick={() => setActiveStudentClassId(item.id)}
                            className={cn(
                              "rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
                              active
                                ? "border-gold-300 bg-gold-50 text-gold-800"
                                : "border-ink-100 text-ink-600 hover:border-ink-300 hover:bg-mist",
                            )}
                          >
                            {item.name}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between pb-0.5 text-xs text-ink-500">
                      <span>已选 {selectedStudentCount} 人</span>
                      <span>{visibleStudents.length} 名学生</span>
                    </div>
                    <div className="space-y-1.5">
                      {visibleStudents.length === 0 ? (
                        <div className="rounded-lg bg-mist px-3 py-5 text-center text-xs text-ink-400">
                          该班暂无学生
                        </div>
                      ) : visibleStudents.map((student) => {
                        const selected = selectedStudentIds.has(student.id);
                        const followed = followedStudentIds.has(student.id);
                        const weakness = studentWeaknessById[student.id];
                        return (
                          <button
                            key={student.id}
                            type="button"
                            onClick={() => onToggleStudent(student.id)}
                            className={cn(
                              "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm",
                              selected ? "bg-gold-50 text-gold-800" : "text-ink-700 hover:bg-mist",
                            )}
                          >
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-mist text-[10px]">{student.name.slice(0, 1)}</span>
                            <span className="flex-1">{student.name}</span>
                            {weakness !== null && weakness !== undefined && (
                              <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] tabular-nums text-red-600">
                                薄弱 {Math.round(weakness * 100)}%
                              </span>
                            )}
                            {followed && (
                              <Star
                                aria-label="关注学生"
                                className="h-3.5 w-3.5 text-gold-500"
                                fill="currentColor"
                              />
                            )}
                            {selected && <Check className="h-3.5 w-3.5" />}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}

            {associationPanel === "questions" && (
              slide.type !== "question" ? (
                <div className="py-6 text-center text-xs text-ink-400">
                  <FileQuestion className="mx-auto mb-2 h-5 w-5" />
                  仅题目页提供按知识点推荐的相关题
                </div>
              ) : (
              <div className="space-y-3">
                <div className="rounded-lg border border-ink-100 bg-mist/40 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-medium text-ink-700">题目目录属性</div>
                      <div className="mt-1 text-[10px] text-ink-500">
                        {currentQuestion
                          ? `章节课 ${currentQuestion.chapterIds?.length || 0} 项 · 知识点 ${currentQuestion.knowledgePointIds?.length || 0} 项`
                          : "正在读取题目属性..."}
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-[11px]"
                      onClick={onEditQuestionMetadata}
                      disabled={!currentQuestion}
                    >
                      编辑章节课 / 知识点
                    </Button>
                  </div>
                  {currentQuestion && (currentQuestion.knowledgePointIds?.length || 0) === 0 && (
                    <div className="mt-2 text-[10px] leading-4 text-amber-700">
                      当前题目尚未设置知识点；补充后会自动生成更准确的相关题推荐。
                    </div>
                  )}
                </div>
                {(slide.relatedQuestionIds || []).length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-medium text-ink-600">已关联题目</div>
                    {(slide.relatedQuestionIds || []).map((questionId, index) => {
                      const question = relatedQuestionsById[questionId];
                      return (
                        <div key={questionId} className="flex items-start gap-2 rounded border border-emerald-200 bg-emerald-50 p-2">
                          <span className="pt-0.5 text-xs text-emerald-700">#{index + 1}</span>
                          <button
                            type="button"
                            onClick={() => question && setQuestionDetail(question)}
                            disabled={!question}
                            className="min-w-0 flex-1 text-left disabled:cursor-default"
                            aria-label={`查看已关联题目 ${index + 1}`}
                          >
                            {question ? (
                              <MathHtml className="line-clamp-2 text-xs text-emerald-800">{question.stem}</MathHtml>
                            ) : (
                              <span className="block truncate text-xs text-emerald-800">{questionId}</span>
                            )}
                          </button>
                          <button type="button" onClick={() => onRemoveRelatedQuestion(questionId)} className="pt-0.5 text-emerald-600" aria-label="移除相关题">
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-ink-600">推荐相关题</div>
                  {relatedQuestionsLoading && (
                    <div className="py-4 text-center text-xs text-ink-400">正在根据知识点查找相关题...</div>
                  )}
                  {relatedQuestions.map((question) => {
                    const added = (slide.relatedQuestionIds || []).includes(question.id);
                    return (
                      <div key={question.id} className="rounded border border-ink-100 p-2">
                        <button
                          type="button"
                          onClick={() => setQuestionDetail(question)}
                          className="mb-1 block w-full text-left"
                          aria-label={`查看题目 ${question.id}`}
                        >
                          <MathHtml className="line-clamp-2 text-xs text-ink-700">{question.stem}</MathHtml>
                        </button>
                        <div className="flex items-center justify-between">
                          <Badge variant="ink">{QUESTION_TYPE_LABEL[question.type]}</Badge>
                          {added ? (
                            <span className="flex items-center gap-1 text-[11px] text-emerald-600"><Check className="h-3 w-3" />已添加</span>
                          ) : (
                            <button type="button" onClick={() => onAddRelatedQuestion(question)} className="text-[11px] text-gold-700">+ 添加</button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {!relatedQuestionsLoading && relatedQuestions.length === 0 && (
                    <div className="py-6 text-center text-xs text-ink-400">
                      <FileQuestion className="mx-auto mb-2 h-5 w-5" />
                      {currentQuestion?.knowledgePointIds?.length ? "暂无匹配知识点的推荐题目" : "请先为当前题目设置知识点"}
                    </div>
                  )}
                </div>
              </div>
              )
            )}
          </div>
        )}
      </div>

      <Modal
        open={!!questionDetail}
        onClose={() => setQuestionDetail(null)}
        title="题目详情"
        size="lg"
        footer={null}
      >
        {questionDetail && (
          <div className="space-y-4 text-sm">
            <div>
              <div className="mb-1.5 text-xs font-medium text-ink-500">题干</div>
              <MathHtml className="leading-7 text-ink-900">{questionDetail.stem}</MathHtml>
            </div>
            {questionDetail.options && questionDetail.options.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-ink-500">选项</div>
                {questionDetail.options.map((option, index) => (
                  <div key={`${questionDetail.id}-detail-option-${index}`} className="flex items-start gap-2 rounded-lg border border-ink-100 bg-mist/40 px-3 py-2">
                    <span className="font-mono text-xs font-semibold text-ink-500">{String.fromCharCode(65 + index)}.</span>
                    <MathHtml className="min-w-0 flex-1 text-ink-800">{option}</MathHtml>
                  </div>
                ))}
              </div>
            )}
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
              <div className="mb-1 text-xs font-medium text-emerald-700">参考答案</div>
              <MathHtml className="question-answer-content text-emerald-900">{questionDetail.answer || "暂无答案"}</MathHtml>
            </div>
            <div className="rounded-lg border border-gold-200 bg-gold-50 p-3">
              <div className="mb-1 text-xs font-medium text-gold-700">解析</div>
              <MathHtml className="text-ink-800">{questionDetail.analysis || "暂无解析"}</MathHtml>
            </div>
            {questionDetail.summary && (
              <div className="rounded-lg border border-ink-100 bg-mist/40 p-3">
                <div className="mb-1 text-xs font-medium text-ink-500">总结</div>
                <MathHtml className="text-ink-800">{questionDetail.summary}</MathHtml>
              </div>
            )}
            <QuestionSupplementaryDetails
              board={questionDetail.board}
              boardImages={questionDetail.boardImages}
              links={questionDetail.links}
              explanationVideo={questionDetail.explanationVideo}
              compact
            />
          </div>
        )}
      </Modal>
    </div>
  );
}

export default LessonEditorInspector;
