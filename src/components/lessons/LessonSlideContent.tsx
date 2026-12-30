import type { MouseEvent } from "react";
import type {
  LessonQuestionContentSection,
  LessonSlide,
  LessonSlideQuestionItem,
  LessonSlideQuestionSnapshot,
  LessonSlideTextRegion,
} from "@/types";
import { GripHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { MathHtml } from "@/components/ui/MathHtml";
import { QuestionSupplementaryDetails } from "@/components/question/QuestionSupplementaryDetails";
import { getLessonSlideQuestions } from "@/lib/lesson-slide-questions";
import {
  STEM_ONLY_QUESTION_VISIBILITY,
  type LessonQuestionContentVisibility,
} from "@/lib/lesson-slide-visibility";

interface LessonSlideContentProps {
  slide: LessonSlide;
  questionVisibility?: Partial<LessonQuestionContentVisibility>;
  questionNumber?: number;
  editable?: boolean;
  selectedTextRegion?: LessonSlideTextRegion | null;
  onSelectTextRegion?: (region: LessonSlideTextRegion) => void;
  /** 在设计画布直接编辑指定题目的内容。 */
  onEditQuestion?: (
    questionIndex: number,
    section: Exclude<LessonQuestionContentSection, "supplementary">,
    optionIndex?: number,
  ) => void;
  onQuestionLayoutChange?: (questionIndex: number, layout: { x: number; y: number; width: number }) => void;
  onExtractInlineImage?: (region: "title" | "content", image: HTMLImageElement, root: HTMLElement) => void;
  onExtractQuestionImage?: (
    questionIndex: number,
    section: Exclude<LessonQuestionContentSection, "supplementary">,
    image: HTMLImageElement,
    root: HTMLElement,
    optionIndex?: number,
  ) => void;
  className?: string;
}

export function LessonSlideContent({
  slide,
  questionVisibility,
  questionNumber,
  editable = false,
  selectedTextRegion,
  onSelectTextRegion,
  onEditQuestion,
  onQuestionLayoutChange,
  onExtractInlineImage,
  onExtractQuestionImage,
  className,
}: LessonSlideContentProps) {
  const visibility = {
    ...STEM_ONLY_QUESTION_VISIBILITY,
    ...questionVisibility,
  };

  const textRegionProps = (region: LessonSlideTextRegion) => ({
    onClick: editable ? (event: MouseEvent<HTMLElement>) => {
      event.stopPropagation();
      if ((region === "title" || region === "content")
        && event.target instanceof HTMLImageElement
        && onExtractInlineImage) {
        const root = event.target.closest<HTMLElement>(".question-rich-content");
        if (root) {
          event.preventDefault();
          onExtractInlineImage(region, event.target, root);
          return;
        }
      }
      onSelectTextRegion?.(region);
    } : undefined,
    className: cn(
      editable && "cursor-text select-text rounded outline-none transition-shadow [&_img]:cursor-move",
      editable && selectedTextRegion === region && "ring-2 ring-gold-400 ring-offset-2",
    ),
    style: slide.textStyles?.[region]?.fontSize
      ? { fontSize: `${slide.textStyles[region]?.fontSize}px` }
      : undefined,
  });

  const questions = getLessonSlideQuestions(slide);

  if (slide.freeformLayout) {
    if (slide.type === "question" && questions.length > 0 && visibility.supplementary) {
      return (
        <div className={cn("absolute bottom-[4%] left-[4%] right-[4%]", className)}>
          <QuestionSupplementaryDetails
            links={questions[0].snapshot.links}
            explanationVideo={questions[0].snapshot.explanationVideo}
            compact
          />
        </div>
      );
    }
    return null;
  }

  if (slide.type === "section") {
    return (
      <div className={cn("flex h-full flex-col items-center justify-start px-12 pt-[4%] text-center", className)}>
        <div className="mb-5 h-1 w-20 rounded-full bg-gold-400" />
        <h2
          {...textRegionProps("title")}
          className={cn(
            "max-w-4xl font-serif text-4xl font-bold leading-tight text-ink-900",
            textRegionProps("title").className,
          )}
        >
          <MathHtml>{slide.title}</MathHtml>
        </h2>
        {slide.content && (
          <div
            {...textRegionProps("content")}
            className={cn("mt-5 max-w-3xl text-lg text-ink-500", textRegionProps("content").className)}
          >
            <MathHtml>{slide.content}</MathHtml>
          </div>
        )}
      </div>
    );
  }

  if (slide.type === "question" && questions.length > 0) {
    const multiple = questions.length > 1;
    return (
      <div className={cn("h-full overflow-auto px-[4%] pb-[4%] pt-[2.5%]", className)}
        data-question-count={questions.length} data-multi-question-page={multiple ? "true" : "false"}>
        {questions.map((item, index) => <LessonQuestionContent key={`${item.questionId}-${index}`}
          slide={slide} item={item} questionNumber={questionNumber === undefined ? undefined : questionNumber + index}
          visibility={visibility} editable={editable} selectedTextRegion={selectedTextRegion}
          onSelectTextRegion={onSelectTextRegion} onEditQuestion={onEditQuestion}
          onQuestionLayoutChange={onQuestionLayoutChange} onExtractQuestionImage={onExtractQuestionImage}
          questionIndex={index}
          compact={multiple} />)}
      </div>
    );
  }

  return (
    <div className={cn("h-full overflow-hidden px-10 pb-10 pt-4", className)}>
      <div
        {...textRegionProps("title")}
        className={cn(
          "mb-5 border-b border-ink-100 pb-4 font-serif text-2xl font-bold text-ink-900",
          textRegionProps("title").className,
        )}
      >
        <MathHtml>{slide.title}</MathHtml>
      </div>
      <div
        {...textRegionProps("content")}
        className={cn("text-lg leading-relaxed text-ink-800", textRegionProps("content").className)}
      >
        <MathHtml>{slide.content || "暂无内容"}</MathHtml>
      </div>
    </div>
  );
}

interface LessonQuestionContentProps extends Omit<LessonSlideContentProps, "questionVisibility" | "onExtractInlineImage"> {
  item: LessonSlideQuestionItem;
  visibility: LessonQuestionContentVisibility;
  compact: boolean;
  questionIndex: number;
}

function LessonQuestionContent({
  slide, item, visibility, questionNumber, editable = false,
  selectedTextRegion, onSelectTextRegion, onEditQuestion, onQuestionLayoutChange,
  onExtractQuestionImage, compact, questionIndex,
}: LessonQuestionContentProps) {
  const question: LessonSlideQuestionSnapshot = item.snapshot;
  const textRegionProps = (
    region: LessonSlideTextRegion | "answer" | "analysis",
    section?: Exclude<LessonQuestionContentSection, "supplementary">,
  ) => ({
    onClick: editable ? (event: MouseEvent<HTMLElement>) => {
      event.stopPropagation();
      if (event.target instanceof HTMLImageElement && onExtractQuestionImage) {
        const root = event.target.closest<HTMLElement>(".question-rich-content");
        if (root) {
          event.preventDefault();
          const option = event.target.closest<HTMLElement>("[data-question-option-index]");
          onExtractQuestionImage(
            questionIndex,
            section || (region === "title" || region === "content" ? "stem" : region),
            event.target,
            root,
            option ? Number(option.dataset.questionOptionIndex) : undefined,
          );
          return;
        }
      }
      if (onEditQuestion) {
        const option = event.target instanceof Element
          ? event.target.closest<HTMLElement>("[data-question-option-index]")
          : null;
        const targetSection = section || (region === "title" || region === "content" ? "stem" : region);
        onEditQuestion(questionIndex, targetSection, option ? Number(option.dataset.questionOptionIndex) : undefined);
      } else if (region !== "answer" && region !== "analysis") onSelectTextRegion?.(region);
    } : undefined,
    className: cn(
      editable && "cursor-text select-text rounded outline-none transition-shadow [&_img]:cursor-move",
      editable && selectedTextRegion === region && "ring-2 ring-gold-400 ring-offset-2",
    ),
    style: region !== "answer" && region !== "analysis" && region !== "title" && region !== "content" && slide.textStyles?.[region]?.fontSize
      ? { fontSize: `${slide.textStyles[region]?.fontSize}px` }
      : undefined,
  });

  return (
    <section aria-label={questionNumber ? `第 ${questionNumber} 题` : "课堂题目"}
        data-question-id={item.questionId} data-question-index={questionIndex} data-question-layout={item.layout ? "custom" : "flow"}
        style={item.layout ? { left: `${item.layout.x}%`, top: `${item.layout.y}%`, width: `${item.layout.width}%` } : undefined}
        className={cn("h-full overflow-hidden px-[4%] pb-[4%] pt-[2.5%]",
          compact && "h-auto overflow-visible border-b border-ink-200 px-0 pb-4 pt-3 last:border-b-0",
          item.layout && "absolute z-[3] rounded-lg bg-paper/95 p-3 shadow-sm ring-1 ring-gold-200")}>
        {onQuestionLayoutChange && item.layout && <button type="button" data-question-drag-handle data-testid={`question-drag-handle-${questionIndex}`}
          aria-label={`拖动第 ${questionIndex + 1} 题位置`} title="拖动调整题目位置"
          className="absolute right-1 top-1 z-10 cursor-grab touch-none rounded bg-paper/90 p-1 text-ink-400 shadow-sm hover:text-ink-700 active:cursor-grabbing"
          onPointerDown={(event) => {
            if (!onQuestionLayoutChange || !item.layout || (typeof event.button === "number" && event.button !== 0)) return;
            const canvas = event.currentTarget.closest<HTMLElement>("[data-lesson-slide-canvas]");
            if (!canvas) return;
            event.preventDefault();
            event.stopPropagation();
            const initial = item.layout;
            const start = { x: event.clientX, y: event.clientY };
            const move = (nextEvent: PointerEvent) => {
              const rect = canvas.getBoundingClientRect();
              if (rect.width <= 0 || rect.height <= 0) return;
              onQuestionLayoutChange(questionIndex, {
                ...initial,
                x: Math.max(0, Math.min(100 - initial.width, initial.x + (nextEvent.clientX - start.x) * 100 / rect.width)),
                y: Math.max(0, initial.y + (nextEvent.clientY - start.y) * 100 / rect.height),
              });
            };
            const end = () => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", end);
              window.removeEventListener("pointercancel", end);
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", end, { once: true });
            window.addEventListener("pointercancel", end, { once: true });
          }}>
          <GripHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
        </button>}
        <div className={cn("w-full space-y-5", compact && "space-y-3")}>
          <div className="flex w-full items-start gap-3">
            {questionNumber !== undefined && (
              <span
                className="shrink-0 pt-0 font-mono text-2xl leading-relaxed text-ink-900"
                aria-label="题目编号"
                data-testid="lesson-question-number"
              >
                {questionNumber}.
              </span>
            )}
            <div
              {...textRegionProps("stem")}
              className={cn("min-w-0 flex-1 text-2xl leading-relaxed text-ink-900", compact && "text-lg", textRegionProps("stem").className)}
            >
              <MathHtml>{question.stem}</MathHtml>
            </div>
          </div>

          {visibility.options && question.options && question.options.length > 0 && (
            <div
              {...textRegionProps("options")}
              className={cn("grid w-full grid-cols-1 gap-2 sm:grid-cols-2", compact && "text-sm", textRegionProps("options").className)}
            >
              {question.options.map((option, index) => (
                <div
                  key={`${slide.id}-${item.questionId}-option-${index}`}
                  data-question-option-index={index}
                  className="flex items-start gap-3 rounded-lg border border-ink-100 bg-mist/40 p-3"
                >
                  <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-ink-900 font-mono text-sm text-paper">
                    {String.fromCharCode(65 + index)}
                  </span>
                  <MathHtml className="min-w-0 flex-1 text-ink-800">
                    {option}
                  </MathHtml>
                </div>
              ))}
            </div>
          )}

          {visibility.supplementary && (
            <QuestionSupplementaryDetails
              links={question.links}
              explanationVideo={question.explanationVideo}
              compact
            />
          )}

          {(visibility.answer || visibility.analysis) && (
            <div className="grid w-full grid-cols-1 gap-4 border-t border-ink-100 pt-4 sm:grid-cols-2">
              {visibility.answer && (
                <div {...textRegionProps("answer")} className={cn("rounded-lg border border-emerald-200 bg-emerald-50 p-3", textRegionProps("answer").className)}>
                  <div className="mb-1 text-xs font-medium text-emerald-700">参考答案</div>
                  <MathHtml
                    className={cn("question-answer-content text-sm font-medium text-emerald-900", textRegionProps("answer").className)}>
                    {question.answer || "暂无答案"}
                  </MathHtml>
                </div>
              )}
              {visibility.analysis && (
                <div {...textRegionProps("analysis")} className={cn("rounded-lg border border-gold-200 bg-gold-50 p-3", textRegionProps("analysis").className)}>
                  <div className="mb-1 text-xs font-medium text-gold-700">解析</div>
                  <MathHtml
                    className={cn("text-sm text-ink-800", textRegionProps("analysis").className)}>
                    {question.analysis || "暂无解析"}
                  </MathHtml>
                </div>
              )}
            </div>
          )}

          {visibility.analysis && question.summary && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <div className="mb-1 text-xs font-medium text-amber-700">总结</div>
              <MathHtml className="text-sm text-ink-800">{question.summary}</MathHtml>
            </div>
          )}
          {visibility.analysis && (
            <QuestionSupplementaryDetails
              board={question.board}
              boardImages={question.boardImages}
              compact
            />
          )}
        </div>
    </section>
  );
}

export default LessonSlideContent;
