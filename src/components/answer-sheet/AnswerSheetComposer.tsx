import { useYantiSchoolCode } from "@/hooks/useYantiSchoolCode";
import { yantiNumberLayout, type StudentNumberMode } from "@/lib/yanti-number";
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Download, Eye, FileSpreadsheet, Pencil, Printer } from "lucide-react";
import { toast } from "@/stores/ui";
import { QRCodeSVG } from "qrcode.react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import {
  ANSWER_SHEET_PAPER_MM,
  buildAnswerSheetQrPayload,
  DEFAULT_ANSWER_SHEET_SETTINGS,
  defaultSchoolNumberSettings,
  MAX_STUDENT_NUMBER_DIGITS,
  MIN_STUDENT_NUMBER_DIGITS,
  normalizeAnswerSheetStemFontSize,
  normalizeAnswerSheetQuestionGap,
  normalizeStudentNumberDigits,
  type AnswerSheetBoxStyle,
  type AnswerSheetOptionBreak,
  type AnswerSheetChoiceLayout,
  type AnswerSheetChoiceDirection,
  type AnswerSheetPaperSize,
  type AnswerSheetInlineImageLayout,
  type AnswerSheetInlineBlankLayout,
  type AnswerSheetQuestion,
  type AnswerSheetProject,
  type AnswerSheetResourceType,
  type AnswerSheetSettings,
  type AnswerSheetWideColumns,
} from "@/lib/answer-sheet";
import { decorateFillBlankAnswerAreas } from "@/lib/fill-blank";
import { downloadAnswerSheetPdf, printAnswerSheet } from "@/lib/answer-sheet-export";
import { layoutChoiceOptions, layoutLegacyChoiceOptions } from "@/lib/answer-sheet-choice-options";
import { measureNaturalChoiceOptionWidth } from "@/lib/answer-sheet-choice-option-measure";
import type { AnswerSheetImageLayout } from "@/lib/answer-sheet";
import { captureAnswerSheetRecognition } from "@/lib/answer-sheet-recognition";
import type { AnswerSheetScanStructure } from "@/types/scanner";
import { EssayImages } from "./EssayImages";
import { QuestionImages } from "./QuestionImages";
import { AnswerSheetFiducialMarkers } from "./AnswerSheetFiducialMarkers";
import { AnswerSheetCalibrationDots, AnswerSheetLegacyCalibrationDots } from "@/lib/answer-sheet-template";
import { ANSWER_SHEET_ALIGNED_TEMPLATE_VERSION, ANSWER_SHEET_CHOICE_TEMPLATE_VERSION, ANSWER_SHEET_CONTENT_MARGIN_MM, ANSWER_SHEET_LEGACY_TEMPLATE_VERSION, ANSWER_SHEET_PRINT_TEMPLATE_VERSION, ANSWER_SHEET_TEMPLATE_VERSION, answerSheetPageGeometry } from "@/lib/answer-sheet-geometry";
import { answerSheetResizeBounds, clampAnswerSheetHeight } from "@/lib/answer-sheet-resize";
import {
  answerSheetSnapshotTemplateVersion,
  captureAnswerSheetLayout,
  matchingAnswerSheetLayout,
  type AnswerSheetLayoutSnapshot,
  type AnswerSheetSnapshotLayout,
} from "@/lib/answer-sheet-layout";

const WIDE_COLUMN_PAGE_NUMBER_MM = 6;
const MM_TO_CSS_PX = 96 / 25.4;
const CHOICE_GROUP_SIZE = 5;
const CHOICE_GROUP_GAP_MM = 5;
const CHOICE_VERTICAL_COLUMN_WIDTH_MM = 8;
const CHOICE_VERTICAL_GROUP_GAP_MM = 2;
const CHOICE_NUMBER_WIDTH_MM = 8;
const CHOICE_OPTION_WIDTH_MM = 6;
const FILL_ANSWER_WIDTH_MM = 40;
const FILL_ANSWER_GAP_MM = 3;
const FILL_ZONE_PADDING_MM = 7;

const paperSizeConfig: Record<AnswerSheetPaperSize, {
  physicalWidthMm: number;
  heightMm: number;
  className: string;
}> = {
  A4: {
    physicalWidthMm: ANSWER_SHEET_PAPER_MM.A4.width,
    heightMm: ANSWER_SHEET_PAPER_MM.A4.height,
    className: "answer-sheet-paper-a4",
  },
  "16K": {
    physicalWidthMm: ANSWER_SHEET_PAPER_MM["16K"].width,
    heightMm: ANSWER_SHEET_PAPER_MM["16K"].height,
    className: "answer-sheet-paper-16k",
  },
  A3: {
    physicalWidthMm: ANSWER_SHEET_PAPER_MM.A3.width,
    heightMm: ANSWER_SHEET_PAPER_MM.A3.height,
    className: "answer-sheet-paper-a3",
  },
  "8K": {
    physicalWidthMm: ANSWER_SHEET_PAPER_MM["8K"].width,
    heightMm: ANSWER_SHEET_PAPER_MM["8K"].height,
    className: "answer-sheet-paper-8k",
  },
};

const typeLabels: Record<string, string> = {
  single: "单选题",
  multiple: "多选题",
  judge: "判断题",
  short: "填空题",
  conceptFill: "概念填空",
  essay: "解答题",
  comprehensive: "综合题",
};

const EMPTY_PROJECTS: AnswerSheetProject[] = [];

const chineseNumerals = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

function chineseSectionNumber(number: number): string {
  if (number < 10) return chineseNumerals[number];
  if (number < 100) {
    const tens = Math.floor(number / 10);
    return `${tens === 1 ? "" : chineseNumerals[tens]}十${number % 10 ? chineseNumerals[number % 10] : ""}`;
  }
  return String(number);
}

function cleanQuestionNumber(value: string | number): string {
  return String(value).trim().replace(/[.．、。\s]+$/u, "");
}

function questionNumberText(value: string | number): string {
  return cleanQuestionNumber(value) + ".";
}

// Imported papers may already include the displayed question label in their stem.
function stripMatchingStemNumber(stem: string, number: string | number): string {
  const label = cleanQuestionNumber(number).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!label) return stem;
  const prefix = new RegExp(`^((?:\\s|&nbsp;|&#160;|<(?:p|div|span|strong|b)(?:\\s[^>]*)?>)*)(?:${label})[.．、。]+(?![.．、。0-9])(?:\\s|&nbsp;|&#160;)*`, "u");
  return stem.replace(prefix, "$1");
}

interface NumberedQuestion {
  question: AnswerSheetQuestion;
  number: number;
}

function choiceOptionCount(question: AnswerSheetQuestion): number {
  return Math.min(8, Math.max(2, question.options?.length || 4));
}

function choiceGroupWidthMm(items: NumberedQuestion[], direction: AnswerSheetChoiceDirection): number {
  return direction === "vertical"
    ? items.length * CHOICE_VERTICAL_COLUMN_WIDTH_MM
    : CHOICE_NUMBER_WIDTH_MM + Math.max(...items.map(({ question }) => choiceOptionCount(question))) * CHOICE_OPTION_WIDTH_MM;
}

function groupChoiceRows(
  choices: NumberedQuestion[],
  direction: AnswerSheetChoiceDirection,
  widthMm: number,
): NumberedQuestion[][][] {
  const rows: NumberedQuestion[][][] = [];
  let usedWidth = 0;
  for (let index = 0; index < choices.length; index += CHOICE_GROUP_SIZE) {
    const group = choices.slice(index, index + CHOICE_GROUP_SIZE);
    const width = choiceGroupWidthMm(group, direction);
    const groupGap = direction === "vertical" ? CHOICE_VERTICAL_GROUP_GAP_MM : CHOICE_GROUP_GAP_MM;
    const gap = usedWidth > 0 ? groupGap : 0;
    if (usedWidth > 0 && usedWidth + gap + width > widthMm) usedWidth = 0;
    if (usedWidth === 0) rows.push([]);
    rows[rows.length - 1].push(group);
    usedWidth += (usedWidth > 0 ? groupGap : 0) + width;
  }
  return rows;
}

function fillAnswerWidthPx(question: NumberedQuestion, savedWidths: Record<string, number> | undefined, availableMm: number): number {
  const saved = savedWidths?.[question.question.id];
  const requested = typeof saved === "number" && Number.isFinite(saved) && saved > 0
    ? saved
    : FILL_ANSWER_WIDTH_MM * MM_TO_CSS_PX;
  return Math.min(Math.max(requested, 32 * MM_TO_CSS_PX), availableMm * MM_TO_CSS_PX);
}

function groupFillRows(
  fills: NumberedQuestion[],
  availableMm: number,
  savedWidths: Record<string, number> | undefined,
): NumberedQuestion[][] {
  const rows: NumberedQuestion[][] = [];
  let usedMm = 0;
  for (const item of fills) {
    const widthMm = fillAnswerWidthPx(item, savedWidths, availableMm) / MM_TO_CSS_PX;
    const gapMm = usedMm > 0 ? FILL_ANSWER_GAP_MM : 0;
    if (usedMm > 0 && usedMm + gapMm + widthMm > availableMm) usedMm = 0;
    if (usedMm === 0) rows.push([]);
    rows[rows.length - 1].push(item);
    usedMm += (usedMm > 0 ? FILL_ANSWER_GAP_MM : 0) + widthMm;
  }
  return rows;
}

interface QuestionGroup {
  type: string;
  label: string;
  items: NumberedQuestion[];
}

function groupScoreLabel(group: QuestionGroup): string {
  const scores = group.items.map(({ question }) => question.score);
  if (scores.every((score) => typeof score === "number" && Number.isFinite(score))) {
    if (scores.every((score) => score === scores[0])) {
      return `${scores.length}题，每题${scores[0]}分`;
    }
    return scores.map((score, index) => `第${group.items[index].question.label || group.items[index].number}题${score}分`).join("，");
  }
  const knownScores = group.items
    .filter(({ question }) => typeof question.score === "number" && Number.isFinite(question.score))
    .map(({ question, number }) => `第${question.label || number}题${question.score}分`);
  return knownScores.length
    ? `${group.items.length}题，${knownScores.join("，")}`
    : `${group.items.length}题`;
}

interface FlowItem {
  key: string;
  kind:
    | "zone-heading"
    | "zone-choice"
    | "zone-fill"
    | "group-heading"
    | "question"
    | "footer";
  item?: NumberedQuestion;
  fillRow?: NumberedQuestion[];
  choiceGroups?: NumberedQuestion[][];
  group?: QuestionGroup;
  groupIndex?: number;
  first?: boolean;
  last?: boolean;
  label?: string;
  testId?: string;
}

function isChoiceQuestion(question: AnswerSheetQuestion): boolean {
  return question.type === "single" || question.type === "multiple";
}

function isFillQuestion(question: AnswerSheetQuestion): boolean {
  return question.type === "short" || question.type === "conceptFill";
}

function groupQuestions(questions: AnswerSheetQuestion[], labels: Record<string, string> = {}): QuestionGroup[] {
  const groups: QuestionGroup[] = [];
  questions.forEach((question, index) => {
    const type = question.type;
    const existing = groups[groups.length - 1];
    if (existing?.type === type) {
      existing.items.push({ question, number: index + 1 });
    } else {
      const group = {
        type,
        label: labels[type]?.trim() || typeLabels[type] || type,
        items: [{ question, number: index + 1 }],
      };
      groups.push(group);
    }
  });
  return groups;
}

function groupProjectQuestions(questions: AnswerSheetQuestion[], projects: AnswerSheetProject[]): QuestionGroup[] {
  const projectIds = new Set(projects.map((project) => project.id));
  const numbered = questions.map((question, index) => ({ question, number: index + 1 }));
  const ungrouped = numbered.filter(({ question }) => !question.projectId || !projectIds.has(question.projectId));
  return [
    ...(ungrouped.length ? [{ type: "project", label: "未分组", items: ungrouped }] : []),
    ...projects.map((project) => ({
      type: "project",
      label: project.name,
      items: numbered.filter(({ question }) => question.projectId === project.id),
    })).filter((group) => group.items.length > 0),
  ];
}

function StudentNumberCell({ value }: { value?: number }) {
  const filled = (bit: number) => value !== undefined && (value & bit) !== 0;
  const parity = value !== undefined && [8, 4, 2, 1].filter(filled).length % 2 === 0;
  return (
    <svg viewBox="0 0 40 40" className="block aspect-square w-full" aria-hidden="true">
      {[[1, 1, 8], [21, 1, 4], [1, 21, 2], [21, 21, 1]].map(([x, y, bit]) => (
        <rect key={bit} x={x} y={y} width="18" height="18" fill={filled(bit) ? "#111" : "#fff"} stroke="#111" strokeWidth="1.2" />
      ))}
      <circle cx="20" cy="20" r="5" fill={parity ? "#111" : "#fff"} stroke="#111" strokeWidth="1.2" />
    </svg>
  );
}

function StudentNumberGrid({ digits, label = "学号" }: { digits: number; label?: string }) {
  return (
    <div className="w-full min-w-0" aria-label={`${digits}位${label}涂填区`} data-testid="student-number-grid">
      <div className="flex gap-[0.5mm]" data-answer-sheet-student-grid>
        {Array.from({ length: digits }, (_, index) => (
          <div key={index} className="min-w-0 max-w-[8mm] flex-1" data-testid="student-number-row" aria-label={`第${index + 1}位`}>
            <StudentNumberCell />
          </div>
        ))}
      </div>
      <div className="mt-1 text-[8px] leading-tight">按下方图例涂黑，每位涂黑区域数为奇数。</div>
      <div className="mt-1 grid grid-cols-10 gap-[0.5mm]" data-testid="student-number-legend">
        {Array.from({ length: 10 }, (_, digit) => (
          <div key={digit} className="min-w-0 text-center text-[8px] leading-none">
            <StudentNumberCell value={digit} />
            <span>{digit}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface EssayStemContent {
  stem: string;
  images: string;
}

const QUESTION_IMAGE_PATTERN = /<img\b[^>]*>|!\[[^\]]*\]\([^)]+\)/gi;
const EMPTY_BLOCK_PATTERN = /<(p|div)(?:\s[^>]*)?>\s*(?:(?:&nbsp;|&#160;|<br\s*\/?>)\s*)*<\/\1>/gi;

function splitEssayStemContent(stem: string): EssayStemContent {
  const images: string[] = [];
  let compacted = stem.replace(QUESTION_IMAGE_PATTERN, (imageMarkup) => {
    images.push(imageMarkup);
    return "";
  });

  let previous: string;
  do {
    previous = compacted;
    compacted = compacted.replace(EMPTY_BLOCK_PATTERN, "");
  } while (compacted !== previous);

  compacted = compacted
    .replace(/(?:<br\s*\/?>\s*){2,}/gi, "<br>")
    .replace(/(?:\r?\n[ \t]*){2,}/g, "\n")
    .replace(/^(?:\s|<br\s*\/?>)+/gi, "")
    .replace(/(?:\s|<br\s*\/?>)+$/gi, "")
    .trim();

  return {
    stem: compacted,
    images: images.join(""),
  };
}

function ChoiceAnswer({ number, optionCount, direction = "horizontal", grouped = false, questionId, optionFiducials = true }: {
  number: number | string;
  optionCount: number;
  direction?: AnswerSheetChoiceDirection;
  grouped?: boolean;
  questionId?: string;
  optionFiducials?: boolean;
}) {
  const count = Math.min(8, Math.max(2, optionCount || 4));
  const vertical = direction === "vertical";
  return (
    <div
      className={vertical ? "flex w-[8mm] shrink-0 flex-col items-center gap-1" : "flex items-center"}
      style={!vertical && !grouped ? { width: `${CHOICE_NUMBER_WIDTH_MM + count * CHOICE_OPTION_WIDTH_MM}mm` } : undefined}
      data-testid="choice-answer"
      data-question-id={questionId}
    >
      <span className={vertical
        ? "font-mono text-xs font-semibold text-ink-800"
        : "w-[8mm] shrink-0 font-mono text-xs font-semibold text-ink-800"}>{questionNumberText(number)}</span>
      <div
        className={vertical ? "flex flex-col items-center gap-[1mm]" : "flex min-w-0 flex-1 items-center"}
        data-testid="choice-answer-options"
        data-direction={direction}
        data-answer-sheet-region="choice"
        data-option-count={count}
        data-question-id={questionId}
      >
        {Array.from({ length: count }, (_, index) => (
          <span
            key={index}
            data-answer-sheet-choice-option={String.fromCharCode(65 + index)}
            data-option-index={index}
            data-option-count={count}
            className={vertical
              ? "font-mono text-xs text-ink-900"
              : "min-w-0 flex-1 whitespace-nowrap text-center font-mono text-xs text-ink-900"}
          >
            
            [{String.fromCharCode(65 + index)}]
          </span>
        ))}
      </div>
    </div>
  );
}

function ChoiceAnswerGroup({ items, direction, optionFiducials }: {
  items: NumberedQuestion[];
  direction: AnswerSheetChoiceDirection;
  optionFiducials: boolean;
}) {
  const width = choiceGroupWidthMm(items, direction);
  return (
    <div
      className={direction === "vertical"
        ? "flex shrink-0 items-start justify-between"
        : "flex shrink-0 flex-col gap-[1mm]"}
      style={{ width: `${width}mm` }}
      data-testid="choice-answer-group"
      data-direction={direction}
    >
      {items.map(({ question, number }) => (
        <ChoiceAnswer
          key={question.id}
          number={question.label || number}
          optionCount={choiceOptionCount(question)}
          direction={direction}
          grouped
          questionId={question.id}
          optionFiducials={optionFiducials}
        />
      ))}
    </div>
  );
}

function JudgeAnswer({ number, hideNumber = false }: { number: number | string; hideNumber?: boolean }) {
  return (
    <div className="flex items-center gap-2 text-xs text-ink-900">
      {!hideNumber && <span className="w-7 shrink-0 font-mono font-semibold">{questionNumberText(number)}</span>}
      <span>[√]</span>
      <span>[×]</span>
    </div>
  );
}

function AnswerBox({
  number,
  hideNumber = false,
  score,
  boxStyle,
  compact = false,
  lined = false,
  showScore = true,
  maxWidthMm,
  editable,
  height,
  width,
  resizableBoth = false,
  boundedResize = false,
  onResizeGestureChange,
  onHeightChange,
  onWidthChange,
  children,
}: {
  number: number | string;
  hideNumber?: boolean;
  /** 解答题的满分说明；有、无题干时都显示在题号后。 */
  score?: number;
  boxStyle: AnswerSheetBoxStyle;
  compact?: boolean;
  lined?: boolean;
  showScore?: boolean;
  maxWidthMm?: number;
  editable: boolean;
  height?: number;
  width?: number;
  resizableBoth?: boolean;
  /** Only new templates may alter saved geometry; frozen pages stay byte-for-byte in layout. */
  boundedResize?: boolean;
  onResizeGestureChange?: (resizing: boolean) => void;
  onHeightChange?: (height: number) => void;
  onWidthChange?: (width: number) => void;
  children?: ReactNode;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const resizePendingRef = useRef(false);
  const manualResizeRef = useRef<{
    pointerId: number; startY: number; initialHeight: number; previousHeight: string;
    maxHeight: number;
  } | null>(null);
  const resizeBoundsRef = useRef<ReturnType<typeof answerSheetResizeBounds> | null>(null);
  const moveResizeRef = useRef<(event: PointerEvent) => void>(() => undefined);
  const finishGestureRef = useRef<(event: PointerEvent) => void>(() => undefined);
  const finishNativeResizeRef = useRef<() => void>(() => undefined);
  const minHeightPx = (compact ? 13 : 30) * MM_TO_CSS_PX;
  const measureBounds = useCallback(() => {
    if (!boxRef.current) return { minHeight: minHeightPx, maxHeight: minHeightPx };
    const bounds = answerSheetResizeBounds(boxRef.current, minHeightPx);
    const parentStyle = boxRef.current.parentElement
      ? window.getComputedStyle(boxRef.current.parentElement) : null;
    const bottomSpace = parentStyle ? Number.parseFloat(parentStyle.paddingBottom) || 0 : 0;
    return { ...bounds, maxHeight: Math.max(minHeightPx, bounds.maxHeight - bottomSpace) };
  }, [minHeightPx]);
  const boundedSize = useCallback((rect: DOMRect) => {
    if (!boundedResize || !boxRef.current) return { height: rect.height, width: rect.width };
    const bounds = resizeBoundsRef.current ?? measureBounds();
    return {
      height: clampAnswerSheetHeight(rect.height, bounds),
      width: Math.min(rect.width, boxRef.current.parentElement?.getBoundingClientRect().width || rect.width),
    };
  }, [boundedResize, measureBounds]);
  const saveSize = useCallback(() => {
    if (!editable || !boxRef.current) return;
    const rect = boxRef.current.getBoundingClientRect();
    const size = boundedSize(rect);
    resizeBoundsRef.current = null;
    if (boundedResize) {
      boxRef.current.style.height = `${size.height}px`;
      if (resizableBoth) boxRef.current.style.width = `${size.width}px`;
    }
    const nextHeight = Math.round(size.height);
    if (onHeightChange && nextHeight > 0 && nextHeight !== height) onHeightChange(nextHeight);
    const nextWidth = Math.round(size.width);
    if (resizableBoth && onWidthChange && nextWidth > 0 && nextWidth !== width) onWidthChange(nextWidth);
  }, [boundedResize, boundedSize, editable, height, onHeightChange, onWidthChange, resizableBoth, width]);

  const startBoundedResize = useCallback(() => {
    if (!boundedResize || !editable || !boxRef.current) return;
    const bounds = measureBounds();
    resizeBoundsRef.current = bounds;
    boxRef.current.style.maxHeight = `${bounds.maxHeight}px`;
  }, [boundedResize, editable, measureBounds]);

  const startManualResize = (event: React.PointerEvent<HTMLElement>) => {
    if (!editable || event.button !== 0 || !boxRef.current) return;
    event.stopPropagation();
    onResizeGestureChange?.(true);
    startBoundedResize();
    manualResizeRef.current = {
      pointerId: event.pointerId, startY: event.clientY,
      initialHeight: boxRef.current.getBoundingClientRect().height,
      previousHeight: boxRef.current.style.height,
      maxHeight: resizeBoundsRef.current?.maxHeight ?? Number.POSITIVE_INFINITY,
    };
    boxRef.current.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  };

  // Stable listeners survive pagination and ChoiceOptions' frequent render cycles.
  // The latest handlers are read through refs, never by rebinding a live pointer gesture.
  useEffect(() => {
    const move = (event: PointerEvent) => moveResizeRef.current(event);
    const finish = (event: PointerEvent) => finishGestureRef.current(event);
    const finishNative = () => finishNativeResizeRef.current();
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", finish, true);
    window.addEventListener("pointercancel", finish, true);
    window.addEventListener("pointerup", finishNative, true);
    window.addEventListener("pointercancel", finishNative, true);
    return () => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", finish, true);
      window.removeEventListener("pointercancel", finish, true);
      window.removeEventListener("pointerup", finishNative, true);
      window.removeEventListener("pointercancel", finishNative, true);
    };
  }, []);

  useEffect(() => {
    finishNativeResizeRef.current = () => {
      if (!resizePendingRef.current) return;
      resizePendingRef.current = false;
      saveSize();
    };
    moveResizeRef.current = (event: PointerEvent) => {
      if (!editable) return;
      const resizing = manualResizeRef.current;
      const box = boxRef.current;
      if (!box || !resizing || resizing.pointerId !== event.pointerId) return;
      const requested = Math.round(resizing.initialHeight + event.clientY - resizing.startY);
      const nextHeight = boundedResize
        ? clampAnswerSheetHeight(requested, { minHeight: minHeightPx, maxHeight: resizing.maxHeight })
        : Math.max(30 * MM_TO_CSS_PX, requested);
      box.style.height = `${nextHeight}px`;
    };
    finishGestureRef.current = (event: PointerEvent) => {
      if (!editable) return;
      const resizing = manualResizeRef.current;
      const box = boxRef.current;
      if (!box || !resizing || resizing.pointerId !== event.pointerId) return;
      manualResizeRef.current = null;
      resizePendingRef.current = false;
      if (event.type === "pointercancel") {
        box.style.height = resizing.previousHeight;
        resizeBoundsRef.current = null;
      } else {
        saveSize();
      }
      onResizeGestureChange?.(false);
      if (box.hasPointerCapture?.(event.pointerId)) box.releasePointerCapture(event.pointerId);
    };
  });

  return (
    <div
      ref={boxRef}
      className={`answer-sheet-answer-box relative box-border w-full border border-ink-800 p-2 ${boxStyle === "dashed" ? "border-dashed" : "border-solid"}`}
      style={{
        height: height ? `${height}px` : undefined,
        width: width ? `${width}px` : undefined,
        minHeight: compact ? "13mm" : "30mm",
        minWidth: resizableBoth ? "32mm" : undefined,
        maxWidth: maxWidthMm ? `${maxWidthMm}mm` : "100%",
        // The score-cell owns a JS pointer gesture; native resize must not compete for it.
        resize: editable && !manualResizeRef.current ? (resizableBoth ? "both" : "vertical") : "none",
        overflow: children && !boundedResize ? "visible" : "hidden",
      }}
      data-answer-sheet-content-frame={boundedResize ? "" : undefined}
      onPointerDown={(event) => {
        if (!editable || event.button !== 0) return;
        startBoundedResize();
        const rect = event.currentTarget.getBoundingClientRect();
        resizePendingRef.current = event.clientX >= rect.right - 24
          && event.clientX <= rect.right && event.clientY >= rect.bottom - 24
          && event.clientY <= rect.bottom;
      }}
      onPointerUp={(event) => {
        if (manualResizeRef.current) return;
        if (event.target === event.currentTarget) saveSize();
        resizePendingRef.current = false;
      }}
      data-testid="answer-box"
      data-answer-box-style={boxStyle}
      data-answer-sheet-region={lined ? "fill" : "essay"}
    >
      {editable && children && !boundedResize && (
        <button
          type="button"
          aria-label={`调整第${number}题答题框高度`}
          className="no-print absolute bottom-0 right-0 z-10 h-[5mm] w-[5mm] cursor-ns-resize touch-none border-l border-t border-ink-300 bg-white/90"
          title="拖动调整答题框高度"
          onPointerDown={startManualResize}
        />
      )}
      {!hideNumber && (
        <div className="flex items-baseline gap-1 font-mono text-xs font-semibold text-ink-800">
          <span>{questionNumberText(number)}</span>
          {typeof score === "number" && Number.isFinite(score) && (
            <span className="font-sans font-normal" data-testid="essay-full-score">（本题满分{score}分）</span>
          )}
        </div>
      )}
      {children && (
        <div className="answer-sheet-answer-content min-h-0 flow-root pr-[14mm] pb-[9mm]" data-testid="answer-box-content">
          {children}
        </div>
      )}
      {lined && <span className="answer-sheet-fill-rule" style={!showScore ? { right: "2mm" } : undefined} data-testid="fill-answer-rule" aria-hidden="true" />}
      {showScore && (
        <div
          className={`absolute bottom-0 right-0 flex h-[9mm] w-[13mm] items-center justify-center border-l border-t border-ink-800 bg-white text-[8px] text-ink-500 ${editable && boundedResize ? "cursor-ns-resize touch-none" : "pointer-events-none"}`}
          aria-label={`第${number}题评分框`}
          role={editable && boundedResize ? "button" : undefined}
          tabIndex={editable && boundedResize ? 0 : undefined}
          title={editable && boundedResize ? "向下拖动扩大作答区（不越过下一题或页边距）" : undefined}
          onPointerDown={editable && boundedResize ? startManualResize : undefined}
          onKeyDown={editable && boundedResize ? (event) => {
            if (!boxRef.current || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
            event.preventDefault();
            startBoundedResize();
            const current = boxRef.current.getBoundingClientRect().height || minHeightPx;
            const delta = event.key === "ArrowDown" ? MM_TO_CSS_PX : -MM_TO_CSS_PX;
            boxRef.current.style.height = `${clampAnswerSheetHeight(current + delta, measureBounds())}px`;
            saveSize();
          } : undefined}
        >
          得分
        </div>
      )}
    </div>
  );
}

interface QuestionImageProps {
  imageLayouts?: Record<string, AnswerSheetInlineImageLayout[]>;
  blankLayouts?: Record<string, AnswerSheetInlineBlankLayout[]>;
  onBlankLayoutChange: (part: string, index: number, layout: AnswerSheetInlineBlankLayout) => void;
  onImageLayoutChange: (part: string, index: number, layout: AnswerSheetInlineImageLayout) => void;
}

function DraggableQuestionContent({
  children,
  className,
  editable,
  number,
  part,
  imageLayouts,
  blankLayouts,
  onImageLayoutChange,
  onBlankLayoutChange,
  fullScore,
}: {
  children: string;
  className?: string;
  editable: boolean;
  number: number | string;
  part: string;
  fullScore?: number;
} & QuestionImageProps) {
  return (
    <div
      className={`answer-sheet-question-content ${className || ""}`}
      data-answer-sheet-editable={editable ? "true" : "false"}
      data-answer-sheet-content-frame=""
    >
      <QuestionImages
        markup={children}
        fullScore={fullScore}
        editable={editable}
        number={number}
        part={part}
        layouts={imageLayouts?.[part]}
        blankLayouts={blankLayouts?.[part]}
        onBlankLayoutChange={(index, layout) => onBlankLayoutChange(part, index, layout)}
        onLayoutChange={(index, layout) => onImageLayoutChange(part, index, layout)}
      />
    </div>
  );
}

interface ChoiceQuestionProps extends NumberedQuestion, QuestionImageProps {
  editable: boolean;
  breaks?: Record<number, AnswerSheetOptionBreak>;
}

/** Measures rendered option widths, including rich text and mathematical notation. */
function ChoiceOptions({
  question,
  number,
  editable,
  breaks,
  labelStyle,
  imageLayouts,
  blankLayouts,
  onImageLayoutChange,
  onBlankLayoutChange,
  optionFiducials = false,
  alignWithStem = false,
  adaptive = false,
}: ChoiceQuestionProps & { labelStyle: "brackets" | "dots"; optionFiducials?: boolean; alignWithStem?: boolean; adaptive?: boolean }) {
  const options = useMemo(
    () => question.options?.length ? question.options : (labelStyle === "brackets" ? Array(4).fill("") as string[] : []),
    [question.options, labelStyle],
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef(new Map<number, HTMLDivElement>());
  const [measurements, setMeasurements] = useState<{ width: number; widths: number[] }>({
    width: 0,
    widths: [],
  });

  const measure = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const width = root.clientWidth || root.getBoundingClientRect().width || 0;
    const widths = options.map((_, index) => adaptive
      ? measureNaturalChoiceOptionWidth(root, optionRefs.current.get(index))
      : optionRefs.current.get(index)?.scrollWidth
        || optionRefs.current.get(index)?.getBoundingClientRect().width || 0);
    setMeasurements((previous) => (
      previous.width === width && sameNumberArray(previous.widths, widths)
        ? previous
        : { width, widths }
    ));
  }, [adaptive, options]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  const rows = (adaptive ? layoutChoiceOptions : layoutLegacyChoiceOptions)(
    measurements.widths.length === options.length ? measurements.widths : options.map(() => 0),
    measurements.width,
    breaks,
  );
  const rowKey = rows.map((row) => row.join(",")).join("|");

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    if (rootRef.current) observer.observe(rootRef.current);
    if (!adaptive) optionRefs.current.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [adaptive, measure, rowKey]);

  useEffect(() => {
    const root = rootRef.current;
    if (!adaptive || !root || typeof MutationObserver === "undefined") return undefined;
    const observer = new MutationObserver(measure);
    root.querySelectorAll("[data-testid='choice-option']").forEach((element) => {
      observer.observe(element, { subtree: true, childList: true, attributes: true, characterData: true });
    });
    return () => observer.disconnect();
  }, [adaptive, measure, rowKey]);

  useEffect(() => {
    const root = rootRef.current;
    if (!adaptive || !root) return undefined;
    const images = Array.from(root.querySelectorAll("img"));
    images.forEach((image) => {
      image.addEventListener("load", measure);
      image.addEventListener("error", measure);
    });
    return () => images.forEach((image) => {
      image.removeEventListener("load", measure);
      image.removeEventListener("error", measure);
    });
  }, [adaptive, measure, rowKey]);

  if (!options.length) return null;

  return (
    <div className={alignWithStem ? "grid min-w-0 grid-cols-[max-content_minmax(0,1fr)] items-start" : "pl-7"}>
      {alignWithStem && <span className="answer-sheet-question-number answer-sheet-option-number-spacer invisible shrink-0 font-mono font-semibold" aria-hidden="true">{questionNumberText(question.label || number)}</span>}
      <div ref={rootRef} className="min-w-0 space-y-1.5" data-testid="choice-option-layout">
        {rows.map((row) => (
          <div
            key={row[0]}
            className="grid min-w-0 items-start gap-2"
            style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}
            data-testid="choice-option-row"
          >
            {row.map((index) => {
              const label = String.fromCharCode(65 + index);
              return (
                <div
                  key={index}
                  ref={(element) => {
                    if (element) optionRefs.current.set(index, element);
                    else optionRefs.current.delete(index);
                  }}
                  className="answer-sheet-choice-option inline-flex min-w-0 items-start gap-1.5 text-xs text-ink-800"
                  data-testid="choice-option"
                  data-option-layout-index={index}
                >
                  <span className="shrink-0 font-mono font-semibold"
                    data-answer-sheet-choice-option={label}
                    data-option-index={index}
                    data-option-count={options.length}>
                    
                    {labelStyle === "brackets" ? `[${label}]` : `${label}.`}
                  </span>
                  {options[index] && (
                    <DraggableQuestionContent className="answer-sheet-choice-option-content min-w-0 max-w-full" editable={editable}
                      number={question.label || number} part={`option-${index}`} imageLayouts={imageLayouts} blankLayouts={blankLayouts} onImageLayoutChange={onImageLayoutChange} onBlankLayoutChange={onBlankLayoutChange}>
                      {options[index]}
                    </DraggableQuestionContent>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function InlineChoiceQuestion(props: ChoiceQuestionProps & { optionFiducials?: boolean; alignOptionsWithStem?: boolean; adaptiveChoiceOptions?: boolean }) {
  const { question, number, editable, imageLayouts, blankLayouts, onImageLayoutChange, onBlankLayoutChange } = props;
  return (
    <div className="space-y-2" data-testid="inline-choice-question" data-answer-sheet-question>
      <div className="flex items-start gap-0 text-xs text-ink-800" data-testid="choice-question-stem">
        <span className="answer-sheet-question-number shrink-0 font-mono font-semibold">{questionNumberText(question.label || number)}</span>
        <DraggableQuestionContent className="answer-sheet-question-stem min-w-0 flex-1 whitespace-pre-wrap" editable={editable}
        number={question.label || number} part="stem" imageLayouts={imageLayouts} blankLayouts={blankLayouts} onImageLayoutChange={onImageLayoutChange} onBlankLayoutChange={onBlankLayoutChange}>
          {question.stem}
        </DraggableQuestionContent>
      </div>
      <ChoiceOptions {...props} adaptive={props.adaptiveChoiceOptions} alignWithStem={props.alignOptionsWithStem} labelStyle="brackets" />
    </div>
  );
}

function ChoiceQuestionText(props: ChoiceQuestionProps & { optionFiducials?: boolean; alignOptionsWithStem?: boolean; adaptiveChoiceOptions?: boolean }) {
  const { question, number, editable, imageLayouts, blankLayouts, onImageLayoutChange, onBlankLayoutChange } = props;
  return (
    <div className="space-y-1.5" data-testid="concentrated-choice-question" data-answer-sheet-question>
      <div className="flex items-start gap-0 text-xs text-ink-800" data-testid="choice-question-stem">
        <span className="answer-sheet-question-number shrink-0 font-mono font-semibold">{questionNumberText(question.label || number)}</span>
        <DraggableQuestionContent className="answer-sheet-question-stem min-w-0 flex-1 whitespace-pre-wrap" editable={editable}
        number={question.label || number} part="stem" imageLayouts={imageLayouts} blankLayouts={blankLayouts} onImageLayoutChange={onImageLayoutChange} onBlankLayoutChange={onBlankLayoutChange}>
          {question.stem}
        </DraggableQuestionContent>
      </div>
      <ChoiceOptions {...props} adaptive={props.adaptiveChoiceOptions} alignWithStem={props.alignOptionsWithStem} labelStyle="dots" />
    </div>
  );
}

function FillQuestionInline({ question, number, editable, imageLayouts, blankLayouts, onImageLayoutChange, onBlankLayoutChange }: NumberedQuestion & { editable: boolean } & QuestionImageProps) {
  const decoratedStem = useMemo(
    () => decorateFillBlankAnswerAreas(question.stem),
    [question.stem],
  );

  return (
    <div className="flex items-start gap-0 text-xs text-ink-800" data-testid="inline-fill-question" data-answer-sheet-question>
      <span className="answer-sheet-question-number shrink-0 font-mono font-semibold">{questionNumberText(question.label || number)}</span>
      <DraggableQuestionContent className="answer-sheet-question-stem min-w-0 flex-1 whitespace-pre-wrap" editable={editable}
        number={question.label || number} part="stem" imageLayouts={imageLayouts} blankLayouts={blankLayouts} onImageLayoutChange={onImageLayoutChange} onBlankLayoutChange={onBlankLayoutChange}>
        {decoratedStem}
      </DraggableQuestionContent>
    </div>
  );
}

function QuestionStemOnly({ question, number, editable, imageLayouts, blankLayouts, onImageLayoutChange, onBlankLayoutChange }: NumberedQuestion & { editable: boolean } & QuestionImageProps) {
  return (
    <div className="flex items-start gap-0 text-xs text-ink-800" data-testid="concentrated-fill-question" data-answer-sheet-question>
      <span className="answer-sheet-question-number shrink-0 font-mono font-semibold">{questionNumberText(question.label || number)}</span>
      <DraggableQuestionContent className="answer-sheet-question-stem min-w-0 flex-1 whitespace-pre-wrap" editable={editable}
        number={question.label || number} part="stem" imageLayouts={imageLayouts} blankLayouts={blankLayouts} onImageLayoutChange={onImageLayoutChange} onBlankLayoutChange={onBlankLayoutChange}>
        {question.stem}
      </DraggableQuestionContent>
    </div>
  );
}

function AnswerField({
  question,
  number,
  hideNumber = false,
  boxStyle,
  editable,
  height,
  width,
  onHeightChange,
  onWidthChange,
  imageLayouts,
  onImageLayoutChange,
  enhancedPrint,
  boundedResize = false,
  onResizeGestureChange,
}: NumberedQuestion & {
  enhancedPrint: boolean;
  boundedResize?: boolean;
  onResizeGestureChange?: (resizing: boolean) => void;
  hideNumber?: boolean;
  boxStyle: AnswerSheetBoxStyle;
  editable: boolean;
  height?: number;
  width?: number;
  onHeightChange?: (height: number) => void;
  onWidthChange?: (width: number) => void;
  imageLayouts?: AnswerSheetImageLayout[];
  onImageLayoutChange: (index: number, layout: AnswerSheetImageLayout) => void;
}) {
  if (isChoiceQuestion(question)) {
    return <ChoiceAnswer number={question.label || number} optionCount={question.options?.length || 4} optionFiducials={false} />;
  }
  if (question.type === "judge") return <JudgeAnswer number={question.label || number} hideNumber={hideNumber} />;
  const essayContent = question.type === "essay"
    ? splitEssayStemContent(question.stem)
    : null;
  return (
    <AnswerBox
      number={question.label || number}
      hideNumber={hideNumber}
      score={question.type === "essay" && enhancedPrint ? question.score : undefined}
      boxStyle={boxStyle}
      compact={isFillQuestion(question)}
      lined={isFillQuestion(question)}
      showScore={!isFillQuestion(question)}
      editable={editable}
      resizableBoth={isFillQuestion(question)}
      boundedResize={boundedResize}
      onResizeGestureChange={onResizeGestureChange}
      height={height}
      width={width}
      onHeightChange={onHeightChange}
      onWidthChange={onWidthChange}
    >
      {essayContent?.images && (
        <EssayImages
          markup={essayContent.images}
          number={number}
          editable={editable}
          layouts={imageLayouts}
          onLayoutChange={onImageLayoutChange}
        />
      )}
    </AnswerBox>
  );
}

function QuestionWithAnswer({
  question,
  number,
  boxStyle,
  editable,
  height,
  onHeightChange,
  imageLayouts,
  onImageLayoutChange,
  stemImageLayouts,
  stemBlankLayouts,
  onStemImageLayoutChange,
  onStemBlankLayoutChange,
  enhancedPrint,
  legacyEssayLayout = false,
  boundedResize = false,
  onResizeGestureChange,
}: NumberedQuestion & {
  enhancedPrint: boolean;
  boundedResize?: boolean;
  onResizeGestureChange?: (resizing: boolean) => void;
  /** v2 锁定版仍把满分放在不换行题号块内，避免历史坐标漂移。 */
  legacyEssayLayout?: boolean;
  boxStyle: AnswerSheetBoxStyle;
  editable: boolean;
  height?: number;
  onHeightChange?: (height: number) => void;
  imageLayouts?: AnswerSheetImageLayout[];
  onImageLayoutChange: (index: number, layout: AnswerSheetImageLayout) => void;
  stemImageLayouts?: Record<string, AnswerSheetInlineImageLayout[]>;
  stemBlankLayouts?: Record<string, AnswerSheetInlineBlankLayout[]>;
  onStemBlankLayoutChange: (part: string, index: number, layout: AnswerSheetInlineBlankLayout) => void;
  onStemImageLayoutChange: (part: string, index: number, layout: AnswerSheetInlineImageLayout) => void;
}) {
  const essayContent = question.type === "essay"
    ? splitEssayStemContent(question.stem)
    : null;
  const displayStem = essayContent?.stem ?? question.stem;
  const showEssayFullScore = question.type === "essay" && (enhancedPrint || legacyEssayLayout)
    && typeof question.score === "number" && Number.isFinite(question.score);


  return (
    <div className="space-y-1.5" data-answer-sheet-question>
      {(displayStem || question.type === "essay") && (
        <div
          className="flex items-start gap-0 text-xs text-ink-700"
          data-testid={question.type === "essay" ? "essay-question-stem" : undefined}
        >
          <span className="answer-sheet-question-number shrink-0 font-mono font-semibold text-ink-800">
            {questionNumberText(question.label || number)}
            {showEssayFullScore && legacyEssayLayout && (
              <span className="ml-1 font-sans font-normal" data-testid="essay-full-score">（本题满分{question.score}分）</span>
            )}
          </span>
          {question.type === "essay" && enhancedPrint ? (
            <DraggableQuestionContent className="answer-sheet-question-stem min-w-0 flex-1 whitespace-pre-wrap" editable={editable}
              number={question.label || number} part="stem" imageLayouts={stemImageLayouts} blankLayouts={stemBlankLayouts} onImageLayoutChange={onStemImageLayoutChange} onBlankLayoutChange={onStemBlankLayoutChange}
              fullScore={showEssayFullScore ? question.score : undefined}>
              {displayStem}
            </DraggableQuestionContent>
          ) : displayStem ? (
            <DraggableQuestionContent className="answer-sheet-question-stem min-w-0 flex-1 whitespace-pre-wrap" editable={editable}
              number={question.label || number} part="stem" imageLayouts={stemImageLayouts} blankLayouts={stemBlankLayouts} onImageLayoutChange={onStemImageLayoutChange} onBlankLayoutChange={onStemBlankLayoutChange}>
              {displayStem}
            </DraggableQuestionContent>
          ) : null}
        </div>
      )}
      {question.type === "judge" ? (
        <div className={displayStem ? "pl-7" : undefined}>
          <JudgeAnswer number={question.label || number} hideNumber={Boolean(displayStem)} />
        </div>
      ) : (
        <div className={displayStem && question.type !== "essay" ? "pl-7" : undefined}>
          <AnswerBox
            number={question.label || number}
            hideNumber={Boolean(displayStem) || question.type === "essay"}
            score={question.type === "essay" && (enhancedPrint || legacyEssayLayout) ? question.score : undefined}
            boxStyle={boxStyle}
            compact={isFillQuestion(question)}
            lined={isFillQuestion(question)}
            editable={editable}
            boundedResize={boundedResize}
            onResizeGestureChange={onResizeGestureChange}
            height={height}
            onHeightChange={onHeightChange}
          >
            {essayContent?.images && (
              <EssayImages
                markup={essayContent.images}
                number={number}
                editable={editable}
                layouts={imageLayouts}
                onLayoutChange={onImageLayoutChange}
              />
            )}
          </AnswerBox>
        </div>
      )}
    </div>
  );
}

interface AnswerSheetComposerProps {
  title: string;
  description?: string;
  resourceType: AnswerSheetResourceType;
  resourceId: string;
  answerSheetRevisionId?: string;
  /** 当前已锁定版本的快照；锁定预览不得改用文档最新题目或重新分页。 */
  snapshot?: AnswerSheetSnapshotLayout | null;
  resourceLabel: "试卷" | "讲义";
  questions: AnswerSheetQuestion[];
  sourceLayoutMode?: "grouped" | "flat";
  questionTypeLabels?: Record<string, string>;
  projects?: AnswerSheetProject[];
  totalScore?: number;
  initialSettings?: Partial<AnswerSheetSettings>;
  initialViewMode?: "edit" | "preview";
  published?: boolean;
  onPublicationChange?: (publish: boolean, settings: AnswerSheetSettings) => Promise<void>;
  onSettingsChange?: (settings: AnswerSheetSettings) => void;
  onExport?: (settings: AnswerSheetSettings, recognition: AnswerSheetScanStructure | null, layout: AnswerSheetLayoutSnapshot | null) => Promise<void>;
  onInvalidate?: () => Promise<void>;
  exported?: boolean;
  /** 答题卡已下载或已扫描：锁定版面编辑，只有撤销后才能调整。 */
  locked?: boolean;
  /** 锁定原因，用于向教师解释为何不能调整版面。 */
  lockedReason?: string;
  onRevokeDownload?: () => Promise<void>;
  onRevokeScan?: () => Promise<void>;
  onBack: () => void;
  thumbnail?: boolean;
}

function buildInitialSettings(initialSettings?: Partial<AnswerSheetSettings>): AnswerSheetSettings {
  return {
    ...DEFAULT_ANSWER_SHEET_SETTINGS,
    ...initialSettings,
    studentNumberDigits: normalizeStudentNumberDigits(
      initialSettings?.studentNumberDigits ?? DEFAULT_ANSWER_SHEET_SETTINGS.studentNumberDigits,
    ),
    widePaperColumns: initialSettings?.widePaperColumns === 3 ? 3 : 2,
    a4Columns: initialSettings?.a4Columns === 2 ? 2 : 1,
    concentratedChoiceDirection: initialSettings?.concentratedChoiceDirection === "vertical" ? "vertical" : "horizontal",
    answerBoxStyle: initialSettings?.answerBoxStyle === "dashed" ? "dashed" : "solid",
    stemFontSize: normalizeAnswerSheetStemFontSize(
      initialSettings?.stemFontSize ?? DEFAULT_ANSWER_SHEET_SETTINGS.stemFontSize,
    ),
    questionGapPx: normalizeAnswerSheetQuestionGap(initialSettings?.questionGapPx ?? 0),
    questionGapOverrides: Object.fromEntries(
      Object.entries(initialSettings?.questionGapOverrides ?? {})
        .filter(([, value]) => typeof value === "number" && Number.isFinite(value))
        .map(([id, value]) => [id, normalizeAnswerSheetQuestionGap(value)]),
    ),
  };
}

function sameNumberArray(left: number[], right: number[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export function AnswerSheetComposer({
  title,
  resourceType,
  resourceId,
  answerSheetRevisionId,
  snapshot,
  resourceLabel,
  questions: sourceQuestions,
  sourceLayoutMode,
  questionTypeLabels,
  projects = EMPTY_PROJECTS,
  totalScore,
  initialSettings,
  initialViewMode = "edit",
  published = false,
  onPublicationChange,
  onSettingsChange,
  onExport,
  onInvalidate,
  exported = false,
  locked = false,
  lockedReason = "",
  onRevokeDownload,
  onRevokeScan,
  onBack,
  thumbnail = false,
}: AnswerSheetComposerProps) {
  const lockedSnapshot = locked && snapshot ? snapshot : null;
  const [settings, setSettings] = useState<AnswerSheetSettings>(() => buildInitialSettings(
    lockedSnapshot?.settings || initialSettings,
  ));
  const questions = lockedSnapshot?.questions || sourceQuestions;
  const displayTitle = lockedSnapshot?.title || title;
  const displayProjects = lockedSnapshot?.projects || projects;
  const displayLayoutMode = lockedSnapshot?.sourceLayoutMode || sourceLayoutMode;
  const displayTypeLabels = lockedSnapshot?.questionTypeLabels || questionTypeLabels;
  const displayTotalScore = lockedSnapshot?.totalScore ?? totalScore;
  const currentYantiSchoolCode = useYantiSchoolCode();
  useEffect(() => {
    if (locked || !currentYantiSchoolCode) return;
    const next = defaultSchoolNumberSettings(settings, currentYantiSchoolCode);
    if (next === settings) return;
    setSettings(next);
    onSettingsChange?.(next);
  }, [currentYantiSchoolCode, locked, onSettingsChange, settings]);
  const numberLayout = yantiNumberLayout(settings.studentNumberMode, settings.yantiSchoolCode, settings.studentNumberDigits);
  const [viewMode, setViewMode] = useState<"edit" | "preview">(initialViewMode);
  const [pageStarts, setPageStarts] = useState<number[]>([0]);
  const [resizingAnswerBox, setResizingAnswerBox] = useState(false);
  const resizingAnswerBoxRef = useRef(false);
  const changeAnswerBoxResizing = useCallback((resizing: boolean) => {
    resizingAnswerBoxRef.current = resizing;
    setResizingAnswerBox(resizing);
  }, []);
  const [publishing, setPublishing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selectedChoiceId, setSelectedChoiceId] = useState("");
  const [selectedSpacingId, setSelectedSpacingId] = useState("");
  const flowItemRefs = useRef(new Map<number, HTMLDivElement>());
  const headerRef = useRef<HTMLElement>(null);
  const previewPagesRef = useRef<HTMLDivElement>(null);

  const displayQuestions = useMemo(() => questions.map((question, index) => {
    const label = cleanQuestionNumber(question.label || index + 1);
    return { ...question, label, stem: stripMatchingStemNumber(question.stem, label) };
  }), [questions]);
  const groups = useMemo(
    () => displayLayoutMode === "flat" ? groupProjectQuestions(displayQuestions, displayProjects) : groupQuestions(displayQuestions, displayTypeLabels),
    [displayQuestions, displayProjects, displayTypeLabels, displayLayoutMode],
  );
  const numberedQuestions = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const choiceItems = useMemo(
    () => numberedQuestions.filter(({ question }) => isChoiceQuestion(question)),
    [numberedQuestions],
  );
  const selectedChoice = choiceItems.find(({ question }) => question.id === selectedChoiceId) ?? choiceItems[0];
  const selectedSpacingQuestion = numberedQuestions.find(({ question }) => question.id === selectedSpacingId) ?? numberedQuestions[0];
  const fillItems = useMemo(
    () => numberedQuestions.filter(({ question }) => isFillQuestion(question)),
    [numberedQuestions],
  );
  const qrPayload = useMemo(
    () => buildAnswerSheetQrPayload(resourceType, resourceId, answerSheetRevisionId),
    [resourceId, resourceType, answerSheetRevisionId],
  );

  const paperSize = paperSizeConfig[settings.paperSize];
  const isWidePaper = settings.paperSize === "A3" || settings.paperSize === "8K";
  const paperColumns = isWidePaper ? settings.widePaperColumns : settings.a4Columns;
  // 旧快照缺失模板字段时固化 #1853 v2：实际 15 mm 边距，但流程尺寸仍按 8 mm 计算。
  const templateVersion = lockedSnapshot
    ? answerSheetSnapshotTemplateVersion(lockedSnapshot.layout)
    : ANSWER_SHEET_TEMPLATE_VERSION;
  const pageGeometry = answerSheetPageGeometry(
    { width: paperSize.physicalWidthMm, height: paperSize.heightMm }, paperColumns, templateVersion,
  );
  const columnWidthMm = pageGeometry.columnWidthMm;
  const pageContentHeightPx = pageGeometry.contentHeightMm * MM_TO_CSS_PX;
  const pagePadding = templateVersion < ANSWER_SHEET_PRINT_TEMPLATE_VERSION
    ? `${ANSWER_SHEET_CONTENT_MARGIN_MM}mm`
    : `${pageGeometry.verticalContentInsetMm}mm ${pageGeometry.contentMarginMm}mm`;
  const showFooter = templateVersion < ANSWER_SHEET_PRINT_TEMPLATE_VERSION;
  const isPreview = thumbnail || viewMode === "preview" || published || locked;
  const wideEditor = !isPreview && isWidePaper;
  // 新宽纸预览让页眉跨所有栏，二维码与最末栏共用右缘；v2 仍在第一栏内。
  const fullWidthHeader = isWidePaper && templateVersion >= ANSWER_SHEET_PRINT_TEMPLATE_VERSION && !wideEditor;
  const choiceRows = useMemo(
    () => groupChoiceRows(choiceItems, settings.concentratedChoiceDirection, columnWidthMm - 7),
    [choiceItems, columnWidthMm, settings.concentratedChoiceDirection],
  );
  const fillAvailableMm = columnWidthMm - FILL_ZONE_PADDING_MM;
  const fillRows = useMemo(
    () => groupFillRows(fillItems, fillAvailableMm, settings.answerBoxWidths),
    [fillItems, fillAvailableMm, settings.answerBoxWidths],
  );

  const changePublication = async (publish: boolean) => {
    if (!onPublicationChange || publishing) return;
    setPublishing(true);
    try {
      await onPublicationChange(publish, settings);
      toast.success(publish ? "答题卡已发布" : "已撤回发布");
    } catch (error) {
      toast.error("答题卡操作失败", error instanceof Error ? error.message : undefined);
    } finally {
      setPublishing(false);
    }
  };

  const [revoking, setRevoking] = useState<"" | "download" | "scan">("");
  const revoke = async (kind: "download" | "scan", handler?: () => Promise<void>) => {
    if (!handler || revoking) return;
    setRevoking(kind);
    try {
      await handler();
      toast.success(kind === "download" ? "已撤销下载，可以重新调整答题卡版面" : "已撤销扫描，可以重新调整答题卡版面");
    } catch (error) {
      toast.error("撤销失败", error instanceof Error ? error.message : undefined);
    } finally {
      setRevoking("");
    }
  };

  const previewPages = () => Array.from(previewPagesRef.current?.querySelectorAll<HTMLElement>(
    '.answer-sheet-paper[data-paper-view="preview"]',
  ) || []);

  const measuredRecognition = (pages: HTMLElement[]) => captureAnswerSheetRecognition(
    pages, settings, resourceId, resourceType === "exam-paper" ? "paper" : "lecture", answerSheetRevisionId,
  );

  const publishAfterExport = async () => {
    if (published || !onPublicationChange) return;
    setPublishing(true);
    try {
      await onPublicationChange(true, settings);
      toast.success("答题卡已自动发布，可在待扫描列表中查看");
    } catch (error) {
      toast.error("答题卡已导出，但自动发布失败", error instanceof Error ? error.message : undefined);
    } finally {
      setPublishing(false);
    }
  };

  const printSheet = () => {
    try {
      const pages = previewPages();
      printAnswerSheet(pages, settings.paperSize);
      void Promise.resolve(onExport?.(settings, measuredRecognition(pages), captureAnswerSheetLayout(pages)))
        .then(() => publishAfterExport())
        .catch((error) => toast.error("记录答题卡打印失败", error instanceof Error ? error.message : undefined));
    } catch (error) {
      toast.error("打印答题卡失败", error instanceof Error ? error.message : undefined);
    }
  };

  const downloadPdf = async () => {
    if (exporting) return;
    const pages = previewPages();
    setExporting(true);
    try {
      await downloadAnswerSheetPdf(pages, `${title}_答题卡`, settings.paperSize);
      await onExport?.(settings, measuredRecognition(pages), captureAnswerSheetLayout(pages));
      toast.success("答题卡 PDF 已下载");
      await publishAfterExport();
    } catch (error) {
      toast.error("答题卡 PDF 下载失败", error instanceof Error ? error.message : undefined);
    } finally {
      setExporting(false);
    }
  };

  const updateSettings = (patch: Partial<AnswerSheetSettings>) => {
    if (published || locked) return;
    setSettings((current) => {
      const next = { ...current, ...patch };
      onSettingsChange?.(next);
      return next;
    });
  };

  const updateQuestionGap = (questionId: string, gap: number | null) => {
    if (published || locked) return;
    setSettings((current) => {
      const overrides = { ...current.questionGapOverrides };
      if (gap === null) delete overrides[questionId];
      else overrides[questionId] = normalizeAnswerSheetQuestionGap(gap);
      const next = { ...current, questionGapOverrides: overrides };
      onSettingsChange?.(next);
      return next;
    });
  };

  const updateAnswerBoxHeight = (questionId: string, height: number) => {
    if (published || locked) return;
    setSettings((current) => {
      if (current.answerBoxHeights?.[questionId] === height) return current;
      const next = {
        ...current,
        answerBoxHeights: { ...current.answerBoxHeights, [questionId]: height },
      };
      onSettingsChange?.(next);
      return next;
    });
  };

  const updateAnswerBoxWidth = (questionId: string, width: number) => {
    if (published || locked) return;
    setSettings((current) => {
      if (current.answerBoxWidths?.[questionId] === width) return current;
      const next = {
        ...current,
        answerBoxWidths: { ...current.answerBoxWidths, [questionId]: width },
      };
      onSettingsChange?.(next);
      return next;
    });
  };

  const updateChoiceOptionBreak = (questionId: string, index: number, value: AnswerSheetOptionBreak | "auto") => {
    if (published || locked) return;
    setSettings((current) => {
      const perQuestion = { ...current.choiceOptionBreaks?.[questionId] };
      if (value === "auto") delete perQuestion[index];
      else perQuestion[index] = value;
      const choiceOptionBreaks = { ...current.choiceOptionBreaks };
      if (Object.keys(perQuestion).length) choiceOptionBreaks[questionId] = perQuestion;
      else delete choiceOptionBreaks[questionId];
      const next = { ...current, choiceOptionBreaks };
      onSettingsChange?.(next);
      return next;
    });
  };

  const updateQuestionImageLayout = (questionId: string, part: string, index: number, layout: AnswerSheetInlineImageLayout) => {
    if (published || locked) return;
    setSettings((current) => {
      const questionLayouts = { ...current.questionImageLayouts?.[questionId] };
      const partLayouts = [...(questionLayouts[part] || [])];
      partLayouts[index] = layout;
      questionLayouts[part] = partLayouts;
      const next = {
        ...current,
        questionImageLayouts: { ...current.questionImageLayouts, [questionId]: questionLayouts },
      };
      onSettingsChange?.(next);
      return next;
    });
  };

  const updateInlineBlankLayout = (questionId: string, part: string, index: number, layout: AnswerSheetInlineBlankLayout) => {
    if (published || locked) return;
    setSettings((current) => {
      const questionLayouts = { ...current.inlineBlankLayouts?.[questionId] };
      const partLayouts = [...(questionLayouts[part] || [])];
      partLayouts[index] = layout;
      questionLayouts[part] = partLayouts;
      const next = { ...current, inlineBlankLayouts: { ...current.inlineBlankLayouts, [questionId]: questionLayouts } };
      onSettingsChange?.(next);
      return next;
    });
  };

  const updateEssayImageLayout = (questionId: string, index: number, layout: AnswerSheetImageLayout) => {
    if (published || locked) return;
    setSettings((current) => {
      const positions = [...(current.essayImageLayouts?.[questionId] || [])];
      positions[index] = layout;
      const next = {
        ...current,
        essayImageLayouts: { ...current.essayImageLayouts, [questionId]: positions },
      };
      onSettingsChange?.(next);
      return next;
    });
  };

  const flowItems = useMemo<FlowItem[]>(() => {
    const items: FlowItem[] = [];

    if (settings.mode === "with-questions" && settings.choiceLayout === "concentrated") {
      if (choiceItems.length > 0) {
        items.push({
          key: "zone-choice-heading",
          kind: "zone-heading",
          label: "选择题填涂区",
          testId: "concentrated-choice-area",
        });
        choiceRows.forEach((choiceGroups, index) => {
          items.push({
            key: `zone-choice-${index}`,
            kind: "zone-choice",
            choiceGroups,
            first: index === 0,
            last: index === choiceRows.length - 1,
          });
        });
      }

      if (fillItems.length > 0) {
        items.push({
          key: "zone-fill-heading",
          kind: "zone-heading",
          label: "填空题答题区",
          testId: "concentrated-fill-area",
        });
        fillRows.forEach((fillRow, index) => {
          items.push({
            key: `zone-fill-${fillRow[0].question.id}`,
            kind: "zone-fill",
            fillRow,
            first: index === 0,
            last: index === fillRows.length - 1,
          });
        });
      }
    }

    groups.forEach((group, groupIndex) => {
      if (displayLayoutMode !== "flat" || displayProjects.length > 0) {
        items.push({
          key: `group-heading-${groupIndex}`,
          kind: "group-heading",
          group,
          groupIndex,
        });
      }
      // Keep the original project/type order; compact each consecutive choice run.
      for (let itemIndex = 0; itemIndex < group.items.length;) {
        const item = group.items[itemIndex];
        if (settings.mode === "blank" && isChoiceQuestion(item.question)) {
          let end = itemIndex + 1;
          while (end < group.items.length && isChoiceQuestion(group.items[end].question)) end += 1;
          const rows = groupChoiceRows(group.items.slice(itemIndex, end), settings.concentratedChoiceDirection ?? "horizontal", columnWidthMm - 7);
          rows.forEach((choiceGroups, rowIndex) => items.push({
            key: `blank-choice-${item.question.id}-${rowIndex}`,
            kind: "zone-choice",
            choiceGroups,
            first: itemIndex === 0 && rowIndex === 0,
            last: end === group.items.length && rowIndex === rows.length - 1,
          }));
          itemIndex = end;
          continue;
        }
        items.push({
          key: `question-${item.question.id}`,
          kind: "question",
          item,
          group,
          groupIndex,
          first: itemIndex === 0,
          last: itemIndex === group.items.length - 1,
        });
        itemIndex += 1;
      }
    });

    if (showFooter) items.push({ key: "footer", kind: "footer" });
    return items;
  }, [choiceItems, choiceRows, fillItems, fillRows, groups, displayProjects.length, settings.choiceLayout, settings.mode, settings.concentratedChoiceDirection, columnWidthMm, displayLayoutMode, showFooter]);

  const frozenLayout = matchingAnswerSheetLayout(lockedSnapshot?.layout, flowItems.map((item) => item.key));
  const enhancedPrint = !lockedSnapshot || Boolean(frozenLayout);

  const recalculatePagination = useCallback(() => {
    if (frozenLayout || resizingAnswerBoxRef.current || flowItems.length === 0 || pageContentHeightPx <= 0) return;

    const heights = flowItems.map((_, index) => {
      const node = flowItemRefs.current.get(index);
      return node ? (thumbnail ? node.offsetHeight : node.getBoundingClientRect().height) : null;
    });
    if (heights.some((height) => height === null)) return;

    const nextStarts = [0];
    let usedHeight = 0;
    let columnIndex = 0;
    const measuredHeaderHeight = (thumbnail ? headerRef.current?.offsetHeight : headerRef.current?.getBoundingClientRect().height) || 0;
    const pageNumberHeight = isWidePaper ? WIDE_COLUMN_PAGE_NUMBER_MM * MM_TO_CSS_PX : 0;

    for (let index = 0; index < flowItems.length; index += 1) {
      const height = heights[index] || 0;
      const flowItem = flowItems[index];
      const keepWithNext = flowItem.kind === "zone-heading" || flowItem.kind === "group-heading";
      const nextHeight = keepWithNext && index + 1 < heights.length
        ? (heights[index + 1] || 0)
        : 0;
      const requiredHeight = height + nextHeight;

      const hasHeader = isWidePaper ? (fullWidthHeader ? columnIndex < paperColumns : columnIndex === 0) : columnIndex < paperColumns;
      const availableHeight = Math.max(0, pageContentHeightPx - pageNumberHeight
        - (hasHeader ? measuredHeaderHeight : 0));
      if (requiredHeight > 0 && usedHeight > 0 && usedHeight + requiredHeight > availableHeight) {
        nextStarts.push(index);
        usedHeight = 0;
        columnIndex += 1;
      }

      usedHeight += height;
    }

    setPageStarts((current) => sameNumberArray(current, nextStarts) ? current : nextStarts);
  }, [flowItems, frozenLayout, fullWidthHeader, isWidePaper, pageContentHeightPx, paperColumns, thumbnail]);

  useLayoutEffect(() => {
    recalculatePagination();
  }, [
    columnWidthMm, pageStarts, recalculatePagination, settings.answerBoxStyle,
    settings.answerBoxHeights, settings.answerBoxWidths, settings.studentNumberDigits, settings.studentNumberMode, settings.yantiSchoolCode,
    settings.choiceOptionBreaks, settings.concentratedChoiceDirection, settings.stemFontSize,
    settings.questionGapPx, settings.questionGapOverrides,
    settings.questionImageLayouts, settings.inlineBlankLayouts, settings.answerBoxPositions, settings.essayImageLayouts, viewMode,
  ]);

  useEffect(() => {
    if (frozenLayout || resizingAnswerBoxRef.current || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => recalculatePagination());
    flowItemRefs.current.forEach((node) => observer.observe(node));
    if (headerRef.current) observer.observe(headerRef.current);
    return () => observer.disconnect();
  }, [flowItems.length, frozenLayout, pageStarts, recalculatePagination, resizingAnswerBox]);

  const logicalPages = useMemo(() => {
    if (frozenLayout) {
      const indices = new Map(flowItems.map((item, index) => [item.key, index]));
      return frozenLayout.columnKeys.map((columnKeys) => columnKeys.map((key) => indices.get(key)!));
    }
    const normalizedStarts = Array.from(new Set([
      0,
      ...pageStarts.filter((start) => start > 0 && start < flowItems.length),
    ])).sort((left, right) => left - right);

    const normalizedColumns = normalizedStarts.map((start, pageIndex) => {
      const end = normalizedStarts[pageIndex + 1] ?? flowItems.length;
      return Array.from({ length: Math.max(0, end - start) }, (_, offset) => start + offset);
    }).filter((indices) => indices.length > 0);
    // 仅为纸面对齐保留的末尾空栏不是真实内容页，不打印额外空白半页。
    while (normalizedColumns.length > 1 && normalizedColumns[normalizedColumns.length - 1].length === 0) {
      normalizedColumns.pop();
    }
    return normalizedColumns;
  }, [flowItems, frozenLayout, pageStarts]);

  const sheets = useMemo(() => {
    if (frozenLayout?.sheetColumnCounts) {
      let columnIndex = 0;
      return frozenLayout.sheetColumnCounts.map((count) => {
        const sheet = logicalPages.slice(columnIndex, columnIndex + count);
        columnIndex += count;
        return sheet;
      });
    }
    const sheets: number[][][] = [];
    for (let index = 0; index < logicalPages.length; index += paperColumns) {
      sheets.push(logicalPages.slice(index, index + paperColumns));
    }
    // 末尾不再有 footer 时，不为只有空栏的占位打印额外纸页。
    return sheets.filter((sheet) => sheet.some((indices) => indices.length > 0));
  }, [frozenLayout, logicalPages, paperColumns]);

  const renderHeader = () => (
    <header
      className="box-border w-full shrink-0 pb-4"
      ref={headerRef}
      data-testid="answer-sheet-page-header"
    >
      <h1 className="mb-1 text-center font-serif text-xl font-bold">{displayTitle}</h1>

      <div
        className="flex min-w-0 items-stretch gap-[1.5mm]"
        data-testid="answer-sheet-identity-area"
      >
        <div
          className="box-border w-[38mm] shrink-0 border border-ink-900 px-[1mm] pb-[1mm] pt-[1mm]"
          data-testid="answer-sheet-identity-fields"
        >
          <div className={isWidePaper ? "mb-1 flex items-center gap-1 text-xs" : "mb-2 flex items-center gap-2 text-sm"}>
            <span className="shrink-0">班级：</span>
            <span className="h-5 min-w-10 flex-1 border-b border-ink-700" aria-label="班级填写区" />
          </div>
          <div className={isWidePaper ? "flex flex-col items-start gap-1 text-xs" : "flex flex-col items-start gap-1 text-sm"}>
            <div>姓名：</div>
            <span
              className="block h-[13mm] w-[32mm] shrink-0 border border-dashed border-ink-700"
              aria-label="姓名签名填写区"
              data-answer-sheet-name-region
              data-answer-sheet-field="signature"
              data-signature-history-limit="10"
            />
          </div>
        </div>
        <div
          className={isWidePaper
            ? "ml-auto flex w-[49mm] shrink-0 flex-col items-center border border-ink-900 p-[1mm]"
            : "ml-auto flex w-[52mm] shrink-0 flex-col items-center border border-ink-900 p-2"}
          data-testid="answer-sheet-student-number-column"
        >
          <div className="w-full text-center text-xs font-semibold leading-tight tracking-[0.35em]">{numberLayout.label}{numberLayout.prefix && ` · ${numberLayout.prefix}`}</div>
          <StudentNumberGrid digits={numberLayout.digits} label={numberLayout.label} />
        </div>
        <div
          className="answer-sheet-qr flex w-[24mm] shrink-0 flex-col items-center justify-start border border-ink-900 p-1.5"
          data-testid="answer-sheet-qr-position"
        >
          <QRCodeSVG
            value={qrPayload}
            size={82}
            style={{ width: "20mm", height: "20mm", display: "block" }}
            level="M"
            aria-label={`${resourceLabel}答题卡二维码`}
          />
          <div className="mt-1 w-full truncate text-center font-mono text-[7px] text-ink-500" title={resourceId}>
            {resourceType}:{resourceId}
          </div>
        </div>
      </div>
    </header>
  );

  const renderGroupItem = (item: NumberedQuestion) => {
    const { question } = item;
    if (settings.mode === "blank") {
      return (
        <AnswerField
          {...item}
          enhancedPrint={enhancedPrint}
          boundedResize={enhancedPrint && templateVersion >= ANSWER_SHEET_ALIGNED_TEMPLATE_VERSION}
          onResizeGestureChange={changeAnswerBoxResizing}
          boxStyle={settings.answerBoxStyle}
          editable={!isPreview && !locked}
          height={settings.answerBoxHeights?.[question.id]}
          width={settings.answerBoxWidths?.[question.id]}
          onHeightChange={(height) => updateAnswerBoxHeight(question.id, height)}
          onWidthChange={(width) => updateAnswerBoxWidth(question.id, width)}
          imageLayouts={settings.essayImageLayouts?.[question.id]}
          onImageLayoutChange={(index, layout) => updateEssayImageLayout(question.id, index, layout)}
        />
      );
    }

    if (isChoiceQuestion(question)) {
      if (settings.choiceLayout === "inline") {
        return <InlineChoiceQuestion {...item} editable={!isPreview && !locked}
          alignOptionsWithStem={templateVersion >= ANSWER_SHEET_ALIGNED_TEMPLATE_VERSION}
          adaptiveChoiceOptions={templateVersion >= ANSWER_SHEET_CHOICE_TEMPLATE_VERSION}
          imageLayouts={settings.questionImageLayouts?.[question.id]}
        blankLayouts={settings.inlineBlankLayouts?.[question.id]}
        onBlankLayoutChange={(part, index, layout) => updateInlineBlankLayout(question.id, part, index, layout)}
          onImageLayoutChange={(part, index, layout) => updateQuestionImageLayout(question.id, part, index, layout)}
          breaks={settings.choiceOptionBreaks?.[question.id]} optionFiducials={false} />;
      }
      return <ChoiceQuestionText {...item} editable={!isPreview && !locked}
        alignOptionsWithStem={templateVersion >= ANSWER_SHEET_ALIGNED_TEMPLATE_VERSION}
        adaptiveChoiceOptions={templateVersion >= ANSWER_SHEET_CHOICE_TEMPLATE_VERSION}
        imageLayouts={settings.questionImageLayouts?.[question.id]}
        blankLayouts={settings.inlineBlankLayouts?.[question.id]}
        onBlankLayoutChange={(part, index, layout) => updateInlineBlankLayout(question.id, part, index, layout)}
        onImageLayoutChange={(part, index, layout) => updateQuestionImageLayout(question.id, part, index, layout)}
        breaks={settings.choiceOptionBreaks?.[question.id]} optionFiducials={false} />;
    }

    if (isFillQuestion(question)) {
      if (settings.choiceLayout === "inline") {
        return <FillQuestionInline {...item} editable={!isPreview && !locked}
          imageLayouts={settings.questionImageLayouts?.[question.id]}
        blankLayouts={settings.inlineBlankLayouts?.[question.id]}
        onBlankLayoutChange={(part, index, layout) => updateInlineBlankLayout(question.id, part, index, layout)}
          onImageLayoutChange={(part, index, layout) => updateQuestionImageLayout(question.id, part, index, layout)} />;
      }
      return <QuestionStemOnly {...item} editable={!isPreview && !locked}
        imageLayouts={settings.questionImageLayouts?.[question.id]}
        blankLayouts={settings.inlineBlankLayouts?.[question.id]}
        onBlankLayoutChange={(part, index, layout) => updateInlineBlankLayout(question.id, part, index, layout)}
        onImageLayoutChange={(part, index, layout) => updateQuestionImageLayout(question.id, part, index, layout)} />;
    }

    return (
      <QuestionWithAnswer
        {...item}
        enhancedPrint={enhancedPrint && templateVersion >= ANSWER_SHEET_PRINT_TEMPLATE_VERSION}
        boundedResize={enhancedPrint && templateVersion >= ANSWER_SHEET_ALIGNED_TEMPLATE_VERSION}
        onResizeGestureChange={changeAnswerBoxResizing}
        legacyEssayLayout={enhancedPrint && templateVersion <= ANSWER_SHEET_LEGACY_TEMPLATE_VERSION}
        boxStyle={settings.answerBoxStyle}
        editable={!isPreview && !locked}
        height={settings.answerBoxHeights?.[question.id]}
        onHeightChange={(height) => updateAnswerBoxHeight(question.id, height)}
        imageLayouts={settings.essayImageLayouts?.[question.id]}
        onImageLayoutChange={(index, layout) => updateEssayImageLayout(question.id, index, layout)}
        stemImageLayouts={settings.questionImageLayouts?.[question.id]}
        stemBlankLayouts={settings.inlineBlankLayouts?.[question.id]}
        onStemBlankLayoutChange={(part, index, layout) => updateInlineBlankLayout(question.id, part, index, layout)}
        onStemImageLayoutChange={(part, index, layout) => updateQuestionImageLayout(question.id, part, index, layout)}
      />
    );
  };

  const renderFlowItem = (flowItem: FlowItem) => {
    if (flowItem.kind === "zone-heading") {
      return (
        <div className="pt-1 pb-1 text-sm font-semibold" data-testid={flowItem.testId}>
          {flowItem.label}
        </div>
      );
    }

    if (flowItem.kind === "zone-choice" && flowItem.choiceGroups) {
      return (
        <div
          className={`flex flex-wrap ${settings.concentratedChoiceDirection === "vertical" ? "gap-x-[1mm] gap-y-[2mm]" : "gap-[5mm]"} border-x border-ink-800 px-3 py-[1mm] ${flowItem.first ? "border-t pt-3" : ""} ${flowItem.last ? "border-b pb-3 mb-4" : ""}`}
          data-answer-sheet-question
          data-testid="choice-answer-row"
        >
          {flowItem.choiceGroups.map((items) => (
            <ChoiceAnswerGroup
              key={items[0].question.id}
              items={items}
              direction={settings.concentratedChoiceDirection ?? "horizontal"}
              optionFiducials={false}
            />
          ))}
        </div>
      );
    }

    if (flowItem.kind === "zone-fill" && flowItem.fillRow) {
      return (
        <div
          className={`flex flex-wrap items-start gap-[3mm] border-x border-ink-800 px-3 py-1.5 ${flowItem.first ? "border-t pt-3" : ""} ${flowItem.last ? "border-b pb-3 mb-4" : ""}`}
          data-testid="concentrated-fill-row"
          data-answer-sheet-question
        >
          {flowItem.fillRow.map((item) => (
            <div
              key={item.question.id}
              data-question-id={item.question.id}
              className="min-w-0 shrink-0"
              style={{ width: `${fillAnswerWidthPx(item, settings.answerBoxWidths, fillAvailableMm)}px`, maxWidth: "100%" }}
            >
              <AnswerBox
                number={item.question.label || item.number}
                boxStyle={settings.answerBoxStyle}
                compact
                lined
                showScore={false}
                maxWidthMm={fillAvailableMm}
                editable={!isPreview && !locked}
                resizableBoth
                boundedResize={templateVersion >= ANSWER_SHEET_ALIGNED_TEMPLATE_VERSION}
                onResizeGestureChange={changeAnswerBoxResizing}
                height={settings.answerBoxHeights?.[item.question.id]}
                width={settings.answerBoxWidths?.[item.question.id]}
                onHeightChange={(height) => updateAnswerBoxHeight(item.question.id, height)}
                onWidthChange={(width) => updateAnswerBoxWidth(item.question.id, width)}
              />
            </div>
          ))}
        </div>
      );
    }

    if (flowItem.kind === "group-heading" && flowItem.group && flowItem.groupIndex !== undefined) {
      return (
        <div className="pt-1 pb-1 text-sm font-semibold">
          {chineseSectionNumber(flowItem.groupIndex + 1)}、{flowItem.group.label}（{groupScoreLabel(flowItem.group)}）
        </div>
      );
    }

    if (flowItem.kind === "question" && flowItem.item) {
      return (
        <div
          className={`border-x border-ink-800 ${flowItem.item.question.type === "essay" ? "px-[1mm]" : "px-3"} py-2 ${flowItem.first ? "border-t pt-3" : ""} ${flowItem.last ? "border-b pb-3 mb-4" : ""}`}
          data-answer-sheet-question
          data-question-id={flowItem.item.question.id}
          style={settings.mode === "with-questions" ? {
            paddingBottom: `${(flowItem.last ? 12 : 8) + (settings.questionGapOverrides?.[flowItem.item.question.id]
              ?? settings.questionGapPx ?? 0)}px`,
          } : undefined}
        >
          {renderGroupItem(flowItem.item)}
        </div>
      );
    }

    // 旧流程快照的 footer 键仍可回放；新版不再创建任何末尾提示。
    return showFooter ? (
      <footer className="pt-2 text-center text-[10px] text-ink-500 border-t border-ink-300">
        答题结束后请检查学号与作答内容
      </footer>
    ) : null;
  };

  const renderPageContent = (indices: number[]) => (
    <div className="answer-sheet-page-content min-h-0 flex-1 overflow-visible">
      {indices.map((flowIndex) => (
        <div
          key={flowItems[flowIndex].key}
          data-flow-key={flowItems[flowIndex].key}
          ref={(node) => {
            if (node) {
              flowItemRefs.current.set(flowIndex, node);
            } else {
              flowItemRefs.current.delete(flowIndex);
            }
          }}
          data-answer-sheet-flow-item={flowItems[flowIndex].kind}
        >
          {renderFlowItem(flowItems[flowIndex])}
        </div>
      ))}
    </div>
  );

  const renderColumn = (indices: number[] | undefined, columnIndex: number) => (
    <section
      key={columnIndex}
      className="answer-sheet-preview-column box-border flex h-full min-w-0 flex-col overflow-visible"
      style={{ width: `${columnWidthMm}mm` }}
      data-editor-page={columnIndex + 1}
    >
      {isWidePaper && columnIndex === 0 && !fullWidthHeader && renderHeader()}
      {indices ? renderPageContent(indices) : <div className="min-h-0 flex-1" />}
      {isWidePaper && (
        <div
          className="flex h-[6mm] shrink-0 items-end justify-center text-[10px] text-ink-700"
          data-testid="answer-sheet-column-page-number"
        >
          {columnIndex + 1}
        </div>
      )}
    </section>
  );

  const renderPages = () => (
    <div className="answer-sheet-print-shell overflow-x-auto pb-8">
          <div ref={previewPagesRef} className="answer-sheet-preview-pages space-y-6" data-testid={isPreview ? "answer-sheet-preview-pages" : "answer-sheet-editor-pages"}>
            {wideEditor ? logicalPages.map((indices, columnIndex) => (
              <article
                key={columnIndex}
                className={`answer-sheet-paper answer-sheet-editor-page ${paperSize.className} relative mx-auto box-border overflow-hidden bg-white text-ink-950 shadow-xl`}
                style={{
                  width: `${columnWidthMm + pageGeometry.contentMarginMm * 2}mm`,
                  height: `${paperSize.heightMm}mm`,
                  padding: pagePadding,
                }}
                data-answer-sheet-template-version={templateVersion}
                data-paper-size={settings.paperSize}
                data-paper-view="edit"
                data-paper-columns="1"
                data-layout-columns={paperColumns}
                data-editor-page={columnIndex + 1}
              >
                {enhancedPrint && <AnswerSheetFiducialMarkers hasQrCode={columnIndex === 0} />}
                {enhancedPrint && (templateVersion >= ANSWER_SHEET_PRINT_TEMPLATE_VERSION
                  ? <AnswerSheetCalibrationDots side={columnIndex === 0 ? "front" : "back"} />
                  : <AnswerSheetLegacyCalibrationDots side={columnIndex === 0 ? "front" : "back"} />)}
                {renderColumn(indices, columnIndex)}
              </article>
            )) : sheets.map((sheetColumns, sheetIndex) => (
              <article
                key={sheetIndex}
                className={`answer-sheet-paper ${isPreview ? "answer-sheet-preview-sheet" : "answer-sheet-editor-page"} ${paperSize.className} relative mx-auto flex box-border flex-col overflow-hidden bg-white text-ink-950 shadow-xl`}
                style={{
                  width: `${paperSize.physicalWidthMm}mm`,
                  height: `${paperSize.heightMm}mm`,
                  padding: pagePadding,
                }}
                data-answer-sheet-template-version={templateVersion}
                data-paper-size={settings.paperSize}
                data-paper-view={isPreview ? "preview" : "edit"}
                data-paper-columns={paperColumns}
                data-paper-page={sheetIndex + 1}
              >
                {enhancedPrint && <AnswerSheetFiducialMarkers hasQrCode={sheetIndex === 0} />}
                {enhancedPrint && (templateVersion >= ANSWER_SHEET_PRINT_TEMPLATE_VERSION
                  ? <AnswerSheetCalibrationDots side={sheetIndex === 0 ? "front" : "back"} />
                  : <AnswerSheetLegacyCalibrationDots side={sheetIndex === 0 ? "front" : "back"} />)}
                {(!isWidePaper || fullWidthHeader) && sheetIndex === 0 && renderHeader()}
                <div
                  className="answer-sheet-preview-grid grid min-h-0 flex-1"
                  style={{
                    gridTemplateColumns: `repeat(${paperColumns}, minmax(0, 1fr))`,
                    columnGap: `${pageGeometry.columnGapMm}mm`,
                  }}
                  data-testid="answer-sheet-column-flow"
                >
                  {Array.from({ length: paperColumns }, (_, columnIndex) => (
                    renderColumn(sheetColumns[columnIndex], sheetIndex * paperColumns + columnIndex)
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
  );

  if (thumbnail) {
    return (
      <div aria-hidden="true" style={{ "--answer-sheet-stem-font-size": `${settings.stemFontSize}px` } as CSSProperties}>
        {renderPages()}
      </div>
    );
  }

  return (
    <div
      className="answer-sheet-page-root min-h-screen bg-ink-100 px-4 py-8"
      style={{ "--answer-sheet-stem-font-size": `${settings.stemFontSize}px` } as CSSProperties}
    >
      <div className="answer-sheet-page-container mx-auto max-w-[460mm]">
        <div className="no-print">
          <PageHeader
            title={isPreview ? "预览答题卡" : "制作答题卡"}
            description={`${resourceLabel}：${displayTitle}`}
            icon={<FileSpreadsheet className="h-5 w-5" />}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" onClick={onBack}>返回预览</Button>
                {isPreview ? (
                  <>
                    <Button variant="outline" onClick={() => setViewMode("edit")} disabled={published || locked}>
                      <Pencil className="h-4 w-4" />
                      编辑答题卡
                    </Button>
                    {onPublicationChange && (
                      <Button variant="outline" loading={publishing} onClick={() => void changePublication(!published)}>
                        {published ? "撤回发布" : "发布答题卡"}
                      </Button>
                    )}
                    {exported && onInvalidate && !locked && (
                      <Button variant="outline" onClick={() => void onInvalidate()}>
                        答题卡作废
                      </Button>
                    )}
                    {locked && onRevokeDownload && (
                      <Button variant="outline" loading={revoking === "download"} onClick={() => void revoke("download", onRevokeDownload)}>
                        撤销下载
                      </Button>
                    )}
                    {locked && onRevokeScan && (
                      <Button variant="outline" loading={revoking === "scan"} onClick={() => void revoke("scan", onRevokeScan)}>
                        撤销扫描
                      </Button>
                    )}
                    <Button variant="gold" loading={exporting} disabled={exporting || publishing} onClick={() => void downloadPdf()}>
                      <Download className="h-4 w-4" />
                      下载答题卡
                    </Button>
                    <Button variant="outline" onClick={printSheet} disabled={exporting || publishing}>
                      <Printer className="h-4 w-4" />
                      打印答题卡
                    </Button>
                  </>
                ) : (
                  <Button variant="gold" onClick={() => setViewMode("preview")}>
                    <Eye className="h-4 w-4" />
                    预览答题卡
                  </Button>
                )}
              </div>
            }
          />

          {locked && (
            <Card className="mb-6 border border-gold-200 bg-gold-50 p-4">
              <p role="status" className="text-sm text-ink-700">
                {lockedReason || "答题卡已下载或已扫描，不能调整答题卡版面；请先撤销下载或撤销扫描。"}
              </p>
              <p className="mt-1 text-xs text-ink-500">
                已打印或已扫描的答题卡仍按下载时的版面识别；撤销后再次调整不会影响这些历史答题卡。
              </p>
            </Card>
          )}

          {!isPreview && (
            <Card className="mb-6 p-4">
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-[1.2fr_1.1fr_0.65fr_0.65fr_0.65fr_0.8fr_0.8fr_auto] 2xl:items-end">
                <div>
                  <div className="mb-2 text-sm font-medium text-ink-700">答题卡内容</div>
                  <div className="flex h-[42px] items-center gap-5">
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-600">
                      <input
                        type="radio"
                        name="answer-sheet-mode"
                        checked={settings.mode === "blank"}
                        onChange={() => updateSettings({ mode: "blank" })}
                      />
                      不显题干
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-600">
                      <input
                        type="radio"
                        name="answer-sheet-mode"
                        checked={settings.mode === "with-questions"}
                        onChange={() => updateSettings({ mode: "with-questions" })}
                      />
                      显题干
                    </label>
                  </div>
                </div>
                <Select
                  label="显题干答题区布局"
                  value={settings.choiceLayout}
                  disabled={settings.mode !== "with-questions"}
                  onChange={(event) => updateSettings({ choiceLayout: event.target.value as AnswerSheetChoiceLayout })}
                  options={[
                    { value: "inline", label: "填涂在选项中" },
                    { value: "concentrated", label: "填涂区集中" },
                  ]}
                />
                <Select
                  label="纸张"
                  value={settings.paperSize}
                  onChange={(event) => updateSettings({ paperSize: event.target.value as AnswerSheetPaperSize })}
                  options={[
                    { value: "A4", label: "A4" },
                    { value: "16K", label: "16K" },
                    { value: "8K", label: "8K" },
                    { value: "A3", label: "A3" },
                  ]}
                />
                <Select
                  label="题目栏数"
                  value={String(paperColumns)}
                  onChange={(event) => !isWidePaper
                    ? updateSettings({ a4Columns: Number(event.target.value) as 1 | 2 })
                    : updateSettings({ widePaperColumns: Number(event.target.value) as AnswerSheetWideColumns })}
                  options={!isWidePaper ? [
                    { value: "1", label: "单栏" },
                    { value: "2", label: "双栏" },
                  ] : [
                    { value: "2", label: "两栏" },
                    { value: "3", label: "三栏" },
                  ]}
                />
                <Select
                  label="答题框边线"
                  value={settings.answerBoxStyle}
                  onChange={(event) => updateSettings({ answerBoxStyle: event.target.value as AnswerSheetBoxStyle })}
                  options={[
                    { value: "solid", label: "实线" },
                    { value: "dashed", label: "虚线" },
                  ]}
                />
                <Input
                  label="题干字号（px）"
                  type="number"
                  min={10}
                  max={20}
                  value={settings.stemFontSize}
                  disabled={settings.mode !== "with-questions"}
                  onChange={(event) => updateSettings({
                    stemFontSize: normalizeAnswerSheetStemFontSize(Number(event.target.value)),
                  })}
                />
                <Select label="考生编号" value={settings.studentNumberMode || "studentNo"}
                  options={[
                    { label: "原有学号", value: "studentNo" },
                    ...(currentYantiSchoolCode ? [{ label: `校内研题号（YT${currentYantiSchoolCode}）`, value: "yantiSchool" }] : []),
                    { label: "联考研题号", value: "yantiJoint" },
                  ]}
                  onChange={(event) => updateSettings({
                    studentNumberMode: event.target.value as StudentNumberMode,
                    yantiSchoolCode: event.target.value === "yantiSchool" ? currentYantiSchoolCode : undefined,
                    studentNumberDigits: event.target.value === "yantiJoint" ? 8 : settings.studentNumberDigits,
                  })} />
                <Input
                  label={settings.studentNumberMode === "yantiJoint" ? "联考研题号位数" : "学号位数"}
                  type="number"
                  min={settings.studentNumberMode === "yantiJoint" ? 8 : MIN_STUDENT_NUMBER_DIGITS}
                  max={MAX_STUDENT_NUMBER_DIGITS}
                  disabled={settings.studentNumberMode === "yantiSchool"}
                  value={numberLayout.digits}
                  onChange={(event) => updateSettings({
                    studentNumberDigits: normalizeStudentNumberDigits(Math.max(settings.studentNumberMode === "yantiJoint" ? 8 : 1, Number(event.target.value))),
                  })}
                />
                <div className="flex h-[42px] items-center gap-2">
                  <Badge variant="ink">{questions.length}题</Badge>
                  {typeof totalScore === "number" && <Badge variant="gold">{totalScore}分</Badge>}
                </div>
              </div>
              {settings.mode === "with-questions" && numberedQuestions.length > 0 && (
                <div className="mt-4 flex flex-wrap items-end gap-4 border-t border-ink-200 pt-4" data-testid="answer-sheet-spacing-controls">
                  <div className="w-40">
                    <Input
                      label="统一题后间距（px）"
                      type="number"
                      min={0}
                      max={120}
                      value={settings.questionGapPx ?? 0}
                      onChange={(event) => updateSettings({
                        questionGapPx: normalizeAnswerSheetQuestionGap(Number(event.target.value)),
                      })}
                    />
                  </div>
                  <div className="w-36">
                    <Select
                      label="调整题号"
                      value={selectedSpacingQuestion?.question.id ?? ""}
                      onChange={(event) => setSelectedSpacingId(event.target.value)}
                      options={numberedQuestions.map(({ question, number }) => ({
                        value: question.id,
                        label: `第${question.label || number}题`,
                      }))}
                    />
                  </div>
                  {selectedSpacingQuestion && (
                    <>
                      <div className="w-40">
                        <Input
                          label="该题后间距（px）"
                          type="number"
                          min={0}
                          max={120}
                          value={settings.questionGapOverrides?.[selectedSpacingQuestion.question.id]
                            ?? settings.questionGapPx ?? 0}
                          onChange={(event) => updateQuestionGap(
                            selectedSpacingQuestion.question.id, Number(event.target.value),
                          )}
                        />
                      </div>
                      <Button
                        variant="outline"
                        disabled={settings.questionGapOverrides?.[selectedSpacingQuestion.question.id] === undefined}
                        onClick={() => updateQuestionGap(selectedSpacingQuestion.question.id, null)}
                      >
                        跟随统一间距
                      </Button>
                    </>
                  )}
                </div>
              )}
              {settings.mode === "blank" && choiceItems.length > 0 && (
                <div className="mt-4 w-36" data-testid="blank-choice-controls">
                  <Select label="选择题填涂方向" value={settings.concentratedChoiceDirection ?? "horizontal"}
                    onChange={(event) => updateSettings({ concentratedChoiceDirection: event.target.value as AnswerSheetChoiceDirection })}
                    options={[{ value: "horizontal", label: "横向" }, { value: "vertical", label: "竖向" }]} />
                </div>
              )}
              {settings.mode === "with-questions" && choiceItems.length > 0 && (
                <div className="mt-4 flex flex-wrap items-end gap-4 border-t border-ink-200 pt-4" data-testid="answer-sheet-choice-controls">
                  <div className="w-36">
                    <Select
                      label="选择题号"
                      value={selectedChoice?.question.id ?? ""}
                      onChange={(event) => setSelectedChoiceId(event.target.value)}
                      options={choiceItems.map(({ question, number }) => ({
                        value: question.id,
                        label: "第" + (question.label || number) + "题",
                      }))}
                    />
                  </div>
                  {selectedChoice && Array.from(
                    { length: Math.min(8, Math.max(2, selectedChoice.question.options?.length || 4)) - 1 },
                    (_, offset) => offset + 1,
                  ).map((index) => {
                    const label = String.fromCharCode(65 + index);
                    return (
                      <div className="w-32" key={selectedChoice.question.id + "-" + index}>
                        <Select
                          label={label + " 选项位置"}
                          aria-label={"第" + (selectedChoice.question.label || selectedChoice.number) + "题选项" + label + "排列方式"}
                          value={settings.choiceOptionBreaks?.[selectedChoice.question.id]?.[index] ?? "auto"}
                          onChange={(event) => updateChoiceOptionBreak(
                            selectedChoice.question.id, index, event.target.value as AnswerSheetOptionBreak | "auto",
                          )}
                          options={[
                            { value: "auto", label: "自动" },
                            { value: "new-line", label: "另起一行" },
                            { value: "same-line", label: "接上一项" },
                          ]}
                        />
                      </div>
                    );
                  })}
                  {settings.choiceLayout === "concentrated" && (
                    <div className="w-36">
                      <Select
                        label="选择题填涂方向"
                        value={settings.concentratedChoiceDirection ?? "horizontal"}
                        onChange={(event) => updateSettings({
                          concentratedChoiceDirection: event.target.value as AnswerSheetChoiceDirection,
                        })}
                        options={[
                          { value: "horizontal", label: "横向" },
                          { value: "vertical", label: "竖向" },
                        ]}
                      />
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}
        </div>

        {renderPages()}
      </div>
    </div>
  );
}
