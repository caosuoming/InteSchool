import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Minus, Plus, RotateCcw } from "lucide-react";
import type { ClassroomHomeworkAnswer } from "@/types";
import { cn } from "@/lib/utils";
import { MathHtml } from "@/components/ui/MathHtml";
import { useFullscreen } from "@/hooks/useFullscreen";
import { HomeworkAnnotationToolbar, type HomeworkAnnotationToolbarLabels } from "@/components/homework/HomeworkAnnotationToolbar";
import { HomeworkInkLayer, type Stroke } from "@/components/homework/HomeworkPaperAnnotation";
import { HomeworkFullscreenButton } from "@/components/homework/HomeworkFullscreenButton";
import {
  filterChoiceAnswerQuestions,
  HOMEWORK_ANSWER_ERASER_WIDTH,
  HOMEWORK_ANSWER_PEN_COLOR,
  HOMEWORK_ANSWER_PEN_WIDTH,
  HOMEWORK_ANSWER_SCROLL_SPEEDS,
} from "@/lib/homework-answer-questions";

const DEFAULT_ANSWER_SIZE = 18;
const MIN_ANSWER_SIZE = 14;
const MAX_ANSWER_SIZE = 40;

const ANSWER_TOOLBAR_LABELS: HomeworkAnnotationToolbarLabels = {
  toolbar: "作业答案批注工具栏",
  browse: "浏览答案",
  annotate: "批注答案",
  eraser: "橡皮擦",
  penWidth: "笔画粗细",
  eraserWidth: "橡皮大小",
  color: "批注笔颜色",
  penSettings: "调整批注笔颜色和粗细",
  eraserSettings: "调整橡皮大小",
  undo: "撤销批注",
  clear: "清空答案批注",
  close: "关闭批注",
  drag: "按住拖动工具栏",
};

export function HomeworkAnswersPanel({ answers }: { answers: ClassroomHomeworkAnswer[] }) {
  const subjects = useMemo(() => [...new Set(answers.map((item) => item.subject))]
    .sort((a, b) => a.localeCompare(b, "zh-CN")), [answers]);
  const [subject, setSubject] = useState("");
  const [fontSize, setFontSize] = useState(DEFAULT_ANSWER_SIZE);
  const [onlyChoice, setOnlyChoice] = useState(false);
  useEffect(() => {
    if (!subjects.includes(subject)) setSubject(subjects[0] || "");
  }, [subject, subjects]);
  const selected = useMemo(() => answers.filter((item) => item.subject === subject)
    .sort((a, b) => b.assignedDate.localeCompare(a.assignedDate)), [answers, subject]);
  const visible = useMemo(() => selected
    .map((item) => ({ ...item, questions: filterChoiceAnswerQuestions(item.questions, onlyChoice) }))
    .filter((item) => item.questions.length > 0), [onlyChoice, selected]);
  const [speed, setSpeed] = useState(0);
  const [drawing, setDrawing] = useState(false);
  const [eraser, setEraser] = useState(false);
  const [color, setColor] = useState(HOMEWORK_ANSWER_PEN_COLOR);
  const [penWidth, setPenWidth] = useState(HOMEWORK_ANSWER_PEN_WIDTH);
  const [eraserWidth, setEraserWidth] = useState(HOMEWORK_ANSWER_ERASER_WIDTH);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const fullscreen = useFullscreen();
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [subject]);
  useEffect(() => {
    if (!speed) return;
    let frame = 0;
    let previous = 0;
    let fraction = 0;
    const tick = (now: number) => {
      const element = scrollRef.current;
      if (previous && element) {
        fraction += Math.min(now - previous, 100) * speed / 1000;
        const pixels = Math.floor(fraction);
        fraction -= pixels;
        element.scrollTop += pixels;
      }
      previous = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [speed, subject]);
  const percentage = Math.round(fontSize / DEFAULT_ANSWER_SIZE * 100);

  if (!answers.length) {
    return (
      <div className="flex min-h-52 flex-col items-center justify-center gap-3 text-center text-neutral-500">
        <BookOpen className="h-10 w-10 text-neutral-700" />
        <div className="text-sm">暂无可查看的作业答案</div>
        <div className="text-xs">完成对应日期的作业批改后，或试卷添加了使用记录（录入学生答题情况、上传使用数据）后，即可查看参考答案。</div>
      </div>
    );
  }
  return (
    <div
      data-testid="homework-answers-panel"
      data-fullscreen={fullscreen.isFullscreen ? "true" : "false"}
      className={cn(
        "flex min-h-0 flex-1 flex-col",
        fullscreen.isFullscreen && "fixed inset-0 z-[70] bg-neutral-950",
      )}
    >
      <div role="toolbar" aria-label="答案缩放" className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-b border-neutral-800 px-4 py-2">
        <label className="flex items-center gap-2 text-xs text-neutral-300">
          自动滚动
          <select aria-label="自动滚动速度" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}
            className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-white">
            {HOMEWORK_ANSWER_SCROLL_SPEEDS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className="mr-auto flex items-center gap-2 text-xs text-neutral-300">
          <input type="checkbox" aria-label="只显示选择题答案" checked={onlyChoice}
            onChange={(event) => setOnlyChoice(event.target.checked)}
            className="h-4 w-4 accent-amber-400" />
          只显示选择题答案
        </label>
        <button type="button" aria-label="缩小答案" title="缩小答案"
          disabled={fontSize <= MIN_ANSWER_SIZE} onClick={() => setFontSize((size) => Math.max(MIN_ANSWER_SIZE, size - 2))}
          className="rounded-lg border border-neutral-700 p-2 text-neutral-200 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-30">
          <Minus className="h-4 w-4" />
        </button>
        <span className="w-14 text-center text-sm tabular-nums text-white" aria-live="polite">{percentage}%</span>
        <button type="button" aria-label="放大答案" title="放大答案"
          disabled={fontSize >= MAX_ANSWER_SIZE} onClick={() => setFontSize((size) => Math.min(MAX_ANSWER_SIZE, size + 2))}
          className="rounded-lg border border-neutral-700 p-2 text-neutral-200 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-30">
          <Plus className="h-4 w-4" />
        </button>
        <button type="button" aria-label="重置答案缩放" title="恢复原始大小" onClick={() => setFontSize(DEFAULT_ANSWER_SIZE)}
          className="rounded-lg border border-neutral-700 p-2 text-neutral-200 hover:bg-neutral-800">
          <RotateCcw className="h-4 w-4" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <nav aria-label="答案学科" data-subject-width="narrow" className="flex max-h-28 shrink-0 gap-2 overflow-auto border-b border-neutral-800 bg-neutral-950 p-2 sm:max-h-none sm:w-24 sm:flex-col sm:border-b-0 sm:border-r">
          {subjects.map((name) => (
            <button key={name} type="button" onClick={() => setSubject(name)}
              aria-pressed={subject === name}
              className={cn(
                "shrink-0 rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition-colors",
                subject === name ? "bg-amber-400 text-neutral-950" : "bg-neutral-900 text-neutral-300 hover:text-white",
              )}>
              {name}
            </button>
          ))}
        </nav>
        <div className="relative min-h-0 flex-1">
        <div ref={scrollRef} className="h-full min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6" role="region" tabIndex={0} aria-label="作业答案列表">
          {visible.length === 0 ? (
            <div className="flex min-h-40 items-center justify-center text-sm text-neutral-500">当前学科没有选择题答案</div>
          ) : (
            <div className="relative space-y-5">
              {visible.map((item) => (
                <article key={item.id} className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/50">
                  <header className="border-b border-neutral-800 px-4 py-3">
                    <div className="text-xs text-amber-300">{item.assignedDate}</div>
                    {item.homeworkTitle && <div className="mt-1 text-sm text-neutral-300">作业：{item.homeworkTitle}</div>}
                    <h3 className="mt-1 font-semibold text-white" style={{ fontSize: `${fontSize + 2}px` }}>{item.title}</h3>
                  </header>
                  <ol data-testid="homework-answer-question-list" data-columns={onlyChoice ? 4 : 1}
                    className={cn("divide-y divide-neutral-800", onlyChoice && "grid grid-cols-1 gap-3 divide-y-0 sm:grid-cols-4")}>
                    {item.questions.map((question) => (
                      <li key={question.id} className={cn("flex flex-col gap-1 px-4 py-3 sm:flex-row sm:gap-5", onlyChoice && "rounded-lg border border-neutral-800 bg-neutral-900/70 sm:flex-col sm:gap-2")}
                        style={{ fontSize: `${fontSize}px` }}>
                        <span className="shrink-0 text-neutral-400 sm:min-w-[5.5em]">第 {question.number} 题</span>
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className={cn("flex flex-col gap-1 sm:flex-row sm:gap-3", onlyChoice && "sm:flex-col")}>
                            <span className="shrink-0 text-neutral-500">答案</span>
                            <div data-testid="homework-answer-text"
                              className={cn("min-w-0 whitespace-pre-wrap break-words text-neutral-100", !question.answer && "text-neutral-500")}>
                              {question.answer ? <MathHtml>{question.answer}</MathHtml> : "暂无答案"}
                            </div>
                          </div>
                          {!onlyChoice && <div className="flex flex-col gap-1 sm:flex-row sm:gap-3">
                            <span className="shrink-0 text-neutral-500">解析</span>
                            <div data-testid="homework-answer-analysis"
                              className={cn("min-w-0 whitespace-pre-wrap break-words text-neutral-300", !question.analysis && "text-neutral-500")}>
                              {question.analysis ? <MathHtml>{question.analysis}</MathHtml> : "暂无解析"}
                            </div>
                          </div>}
                        </div>
                      </li>
                    ))}
                  </ol>
                </article>
              ))}
              <HomeworkInkLayer drawing={drawing} color={color} width={eraser ? eraserWidth : penWidth}
                kind={eraser ? "eraser" : "pen"} strokes={strokes} setStrokes={setStrokes} label="作业答案批注画布" />
            </div>
          )}
        </div>
        <HomeworkAnnotationToolbar
          labels={ANSWER_TOOLBAR_LABELS}
          drawing={drawing}
          eraser={eraser}
          color={color}
          penWidth={penWidth}
          eraserWidth={eraserWidth}
          canUndo={strokes.length > 0}
          onBrowse={() => setDrawing(false)}
          onAnnotate={() => { setEraser(false); setDrawing(true); }}
          onEraser={() => { setEraser(true); setDrawing(true); }}
          onColorChange={setColor}
          onPenWidthChange={setPenWidth}
          onEraserWidthChange={setEraserWidth}
          onUndo={() => setStrokes((current) => current.slice(0, -1))}
          onClear={() => setStrokes([])}
          onClose={() => { setDrawing(false); setEraser(false); setStrokes([]); }}
          className="absolute right-2 top-2 z-10 sm:right-4 sm:top-4"
        >
          <span className="mx-1 h-6 w-px bg-white/20" aria-hidden="true" />
          <HomeworkFullscreenButton fullscreen={fullscreen} />
        </HomeworkAnnotationToolbar>
        </div>
      </div>
    </div>
  );
}
