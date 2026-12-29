import { useState, type CSSProperties } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  sortableKeyboardCoordinates,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import type { LessonSlide } from "@/types";
import { getLessonSlideQuestions, moveLessonSlideQuestion } from "@/lib/lesson-slide-questions";
import { MathHtml } from "@/components/ui/MathHtml";
import { Button } from "@/components/ui/Button";

type EditableQuestionField = "stem" | "answer" | "analysis";

interface LessonQuestionListEditorProps {
  slide: LessonSlide;
  onUpdateSlide: (patch: Partial<LessonSlide>) => void;
  onOpenFormulaEditor: (field: EditableQuestionField, questionIndex: number) => void;
}

function SortableQuestionEditor({
  id,
  index,
  count,
  stem,
  onMove,
  onOpenFormulaEditor,
}: {
  id: string;
  index: number;
  count: number;
  stem: string;
  onMove: (to: number) => void;
  onOpenFormulaEditor: (field: EditableQuestionField) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  };
  return (
    <li ref={setNodeRef} style={style} data-question-editor-index={index}
      className="space-y-2 rounded-lg border border-ink-100 bg-paper p-2.5">
      <div className="flex items-center gap-1.5">
        <button ref={setActivatorNodeRef} type="button" aria-label={`拖动排序：第 ${index + 1} 题`}
          title="拖动调整题目顺序；键盘可按空格后使用方向键"
          className="touch-none rounded p-1 text-ink-400 hover:bg-mist hover:text-ink-700 focus-visible:ring-2 focus-visible:ring-gold-400"
          {...attributes} {...listeners}>
          <GripVertical className="h-4 w-4" />
        </button>
        <span className="font-mono text-xs font-semibold text-ink-600">第 {index + 1} 题</span>
        <div className="ml-auto flex">
          <button type="button" aria-label={`上移第 ${index + 1} 题`} disabled={index === 0}
            onClick={() => onMove(index - 1)}
            className="rounded p-1 text-ink-500 hover:bg-mist disabled:text-ink-200">
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button type="button" aria-label={`下移第 ${index + 1} 题`} disabled={index === count - 1}
            onClick={() => onMove(index + 1)}
            className="rounded p-1 text-ink-500 hover:bg-mist disabled:text-ink-200">
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <MathHtml className="line-clamp-2 text-xs leading-5 text-ink-600">{stem || "暂无题干"}</MathHtml>
      <div className="grid grid-cols-3 gap-1.5">
        {(["stem", "answer", "analysis"] as const).map((field) => (
          <Button key={field} variant="outline" size="sm" className="h-7 px-1 text-[11px]"
            aria-label={`编辑第 ${index + 1} 题${field === "stem" ? "题干" : field === "answer" ? "答案" : "解析"}`}
            onClick={() => onOpenFormulaEditor(field)}>
            {field === "stem" ? "题干" : field === "answer" ? "答案" : "解析"}
          </Button>
        ))}
      </div>
    </li>
  );
}

/** 同页每道题独立编辑，可拖拽排序，也提供上下移动按钮作为无障碍替代。 */
export function LessonQuestionListEditor({ slide, onUpdateSlide, onOpenFormulaEditor }: LessonQuestionListEditorProps) {
  const questions = getLessonSlideQuestions(slide);
  const [ids, setIds] = useState(() => questions.map((_, index) => `lesson-question-${index}`));
  const stableIds = ids.length === questions.length
    ? ids
    : questions.map((_, index) => `lesson-question-${index}`);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const move = (from: number, to: number) => {
    if (from === to || !questions[from] || !questions[to]) return;
    setIds((current) => arrayMove(current, from, to));
    onUpdateSlide(moveLessonSlideQuestion(slide, from, to));
  };
  const dragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    move(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
  };
  return (
    <div className="space-y-2">
      <div className="text-xs font-medium text-ink-600">题目内容（{questions.length} 题）</div>
      <p className="text-[11px] leading-5 text-ink-400">逐题编辑题干、答案和解析；拖动手柄可调整题目顺序。点击画布中的题图，可移出为独立图片再拖动或缩放。</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ol aria-label="题目编辑与排序" className="space-y-2">
            {questions.map((item, index) => (
              <SortableQuestionEditor key={stableIds[index]} id={stableIds[index]} index={index} count={questions.length}
                stem={item.snapshot.stem} onMove={(to) => move(index, to)}
                onOpenFormulaEditor={(field) => onOpenFormulaEditor(field, index)} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
    </div>
  );
}
