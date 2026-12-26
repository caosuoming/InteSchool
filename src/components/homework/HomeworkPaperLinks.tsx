import { useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";
import { Link } from "react-router";
import type { ClassroomHomework } from "@/types";
import { cn } from "@/lib/utils";
import { MathHtml } from "@/components/ui/MathHtml";
import {
  choiceOptionLetter,
  estimateChoiceOptionRows,
  stripChoiceOptionLabel,
} from "@/lib/choice-option-rows";
import { HomeworkPaperAnnotation } from "./HomeworkPaperAnnotation";

type HomeworkPaper = NonNullable<ClassroomHomework["linkedPapers"]>[number];

/** 测量不到容器宽度时使用的课堂大屏默认行宽。 */
const FALLBACK_CHOICE_ROW_WIDTH = 1024;
const CHOICE_OPTION_FONT_SIZE = 20;

/**
 * 选择题选项：每项前面补 A、B、C、D，选项尽量排在一行，
 * 一行放不下时才把放不下的选项换到下一行。
 */
export function HomeworkChoiceOptions({ options, fontSize = CHOICE_OPTION_FONT_SIZE }: {
  options: readonly string[];
  fontSize?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const measure = () => setWidth(element.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [options]);

  const availableWidth = width > 0 ? width : FALLBACK_CHOICE_ROW_WIDTH;
  const rows = estimateChoiceOptionRows(options, availableWidth, fontSize);

  return (
    <div ref={containerRef} data-testid="homework-choice-options" className="mt-3 space-y-2">
      {rows.map((row, rowIndex) => (
        <div key={rowIndex} data-testid="homework-choice-option-row"
          className="flex flex-wrap items-start gap-x-8 gap-y-2">
          {row.map((optionIndex) => (
            <div key={optionIndex} data-testid="homework-choice-option"
              className="flex min-w-0 max-w-full flex-none items-start gap-2">
              <span data-testid="homework-choice-option-letter" className="shrink-0 font-semibold">
                {choiceOptionLetter(optionIndex)}.
              </span>
              <MathHtml revealedAnswerStep={0} className="min-w-0">
                {stripChoiceOptionLabel(options[optionIndex] || "", optionIndex)}
              </MathHtml>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function HomeworkPaperLinks({ papers, theme = "light", className, classroomPreview = false }: {
  papers?: readonly HomeworkPaper[];
  theme?: "light" | "dark";
  className?: string;
  classroomPreview?: boolean;
}) {
  const [previewing, setPreviewing] = useState<HomeworkPaper | null>(null);
  if (!papers?.length) return null;
  const linkClassName = cn("inline-flex max-w-full items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs hover:underline",
    theme === "dark"
      ? "border-neutral-700 bg-neutral-900 text-amber-300 hover:border-amber-600"
      : "border-teal-200 bg-teal-50/40 text-teal-700 hover:border-teal-400");
  const url = (paper: HomeworkPaper) => paper.originalFileUrl
    ? `/resources/preview/${encodeURIComponent(paper.id)}?type=examPaper`
    : `/exam-papers/${encodeURIComponent(paper.id)}/preview`;
  return (
    <>
      <div className={cn("flex flex-wrap gap-2", className)} aria-label="关联试卷">
        {papers.map((paper) => classroomPreview ? (
          <button type="button" key={paper.id} onClick={() => setPreviewing(paper)} className={linkClassName}
            title={`打开并批注 ${paper.title}`}>
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span className="break-all">{paper.title}</span>
          </button>
        ) : (
          <Link key={paper.id} to={url(paper)} className={linkClassName}>
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span className="break-all">{paper.title}</span>
          </Link>
        ))}
      </div>
      {classroomPreview && previewing && (
        <HomeworkPaperAnnotation title={previewing.title} url={url(previewing)} onClose={() => setPreviewing(null)}>
          {previewing.questions?.length ? (
            <article className="mx-auto max-w-5xl space-y-6 p-6 text-xl text-neutral-900">
              <h2 className="text-center text-2xl font-semibold">{previewing.title}</h2>
              {previewing.questions.map((question, index) => (
                <section key={question.id} className="flex gap-3">
                  <span className="shrink-0 font-semibold">{index + 1}.</span>
                  <div className="min-w-0 flex-1">
                    <MathHtml revealedAnswerStep={0}>{question.stem || ""}</MathHtml>
                    {question.options?.length ? (
                      <HomeworkChoiceOptions options={question.options} fontSize={CHOICE_OPTION_FONT_SIZE} />
                    ) : null}
                  </div>
                </section>
              ))}
            </article>
          ) : undefined}
        </HomeworkPaperAnnotation>
      )}
    </>
  );
}
