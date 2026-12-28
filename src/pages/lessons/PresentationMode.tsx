import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Camera,
  Dices,
  Eraser,
  Eye,
  Link2,
  LogOut,
  Maximize2,
  Minimize2,
  Move,
  MoveDiagonal,
  MoveDiagonal2,
  MousePointer2,
  NotebookPen,
  ClipboardList,
  Palette,
  Plus,
  RotateCcw,
  Trash2,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { inlineAnswerAnimationOrders } from "@/lib/lesson-inline-answers";
import type { LessonSlide, LessonSlideElement, LessonSlideMathLabElement, LessonSlideTextElement, Question, HomeworkClassOverviewRecord } from "@/types";
import { cn } from "@/lib/utils";
import { getMaximumContrastTextColor, normalizeHexColor } from "@/lib/color-contrast";
import { eligibleLotteryStudents, pickWeightedLotteryStudent, studentLotteryDurationMs } from "@/lib/student-lottery";
import {
  getLessonElementAnimationOrder,
  hasLessonElementAnimation,
} from "@/lib/lesson-animation";
import { MathLabEmbedDock } from "@/components/math-lab/MathLabEmbedDock";
import type { MathLabDimension } from "@/lib/math-lab-classroom";
import { createMathLabSnapshot, serializeMathLabExperiment } from "@/lib/math-lab-material";
import { genId } from "@/lib/service-utils";
import { useMathLabEmbedStore } from "@/stores/mathLabEmbed";
import { CoursewareEmbed } from "@/components/courseware/CoursewareEmbed";
import { LessonSlideCanvas } from "@/components/lessons/LessonSlideCanvas";
import { QuestionDemonstrations } from "@/components/question/QuestionDemonstrations";
import { LessonSlideContent } from "@/components/lessons/LessonSlideContent";
import { getLessonSlideQuestionIds, getLessonSlideQuestions } from "@/lib/lesson-slide-questions";
import { MathHtml } from "@/components/ui/MathHtml";
import { uploadFile } from "@/services/api";
import { boardService } from "@/services/board";
import { BoardCanvas } from "@/components/board/BoardCanvas";
import { addFreeBoardNode, FREE_NODE_MAX_WIDTH, FREE_NODE_MAX_HEIGHT } from "@/components/board/board-free-node";
import type { BoardDocument, BoardNode } from "@/types";
import { HomeworkHistoryPanel } from "./HomeworkHistoryPanel";
import { questionService } from "@/services/question";
import { analyticsService } from "@/services/analytics";
import { classroomDeviceService } from "@/services/classroomDevice";
import { toast } from "@/stores/ui";
import {
  getVisibleLessonSlideElements,
  STEM_ONLY_QUESTION_VISIBILITY,
  type LessonQuestionContentVisibility,
} from "@/lib/lesson-slide-visibility";

interface PresentationModeProps {
  slides: LessonSlide[];
  initialIndex: number;
  coursewareId?: string;
  boardIds?: string[];
  boardOwnerId?: string;
  classId?: string;
  deviceToken?: string;
  students: { id: string; name: string }[];
  homeworkRecords?: HomeworkClassOverviewRecord[];
  followedStudentIds?: ReadonlySet<string>;
  highlightFollowedHomeworkStudents?: boolean;
  ignoredStudentIds?: ReadonlySet<string>;
  relatedQuestionsById: Record<string, Question>;
  preferenceOwnerId?: string;
  allowBlankPageCreation?: boolean;
  /** 课件学科；数学课件才会在工具栏下方折叠常见数学模型。 */
  coursewareSubject?: string;
  onExit: () => void;
}

type DrawingToolId =
  | "pen-red"
  | "pen-blue"
  | "pen-black"
  | "highlighter-yellow"
  | "highlighter-green";

type Tool = "none" | "select" | "eraser" | DrawingToolId;
type Side = "left" | "right";
type SideTab = "homework" | "display" | "ask" | "related";
type QuestionRevealSection = "answer" | "analysis";
type StudentMastery = "correct" | "partial" | "incorrect";

interface PickedStudent {
  id: string;
  mastery: StudentMastery | null;
}

const STUDENT_MASTERY_OPTIONS: { value: StudentMastery; label: string }[] = [
  { value: "correct", label: "全对" },
  { value: "partial", label: "半对" },
  { value: "incorrect", label: "做错" },
];

interface DrawingPreset {
  id: DrawingToolId;
  kind: "pen" | "highlighter";
  label: string;
  color: string;
  width: number;
}

interface WritableCanvasProps {
  tool: Tool;
  preset?: DrawingPreset;
  eraserWidth?: number;
  clearToken: number;
  cancelToken?: number;
  strokes?: DrawingStroke[];
  onStrokesChange?: (strokes: DrawingStroke[]) => void;
  className?: string;
  ariaLabel?: string;
  verticalOffset?: number;
  horizontalOffset?: number;
  coordinateWidth?: number;
  coordinateHeight?: number;
}

interface DrawingPoint {
  x: number;
  y: number;
}

interface DrawingStroke {
  kind: "pen" | "highlighter" | "eraser";
  color: string;
  width: number;
  points: DrawingPoint[];
  sequence: number;
}

type ResizeDirection = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";

interface QuestionPanelInteraction {
  mode: "move" | "resize";
  element: LessonSlideTextElement;
  resizeDirection?: ResizeDirection;
  startX: number;
  startY: number;
}

const HIGHLIGHTER_ALPHA = 0.45;
const CLASSROOM_QUESTION_DONE_MS = 2 * 60_000;
const EMPTY_STUDENT_ID_SET: ReadonlySet<string> = new Set<string>();

interface BoardWritingArea {
  id: string;
  frameX: number;
  frameY: number;
  scale: number;
  clearToken: number;
  cancelDrawingToken: number;
  strokes: DrawingStroke[];
}

interface BoardPage {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  writingAreas: BoardWritingArea[];
  activeWritingAreaId: string;
  restoreBounds?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

type ClearUndoSnapshot =
  | {
      kind: "page";
      slideKey: string;
      annotationStrokes: DrawingStroke[];
      questionPanelStrokes: Partial<Record<QuestionRevealSection, DrawingStroke[]>>;
    }
  | {
      kind: "board";
      slideKey: string;
      boardId: string;
      writingAreaId: string;
      strokes: DrawingStroke[];
    };

type BoardResizeDirection = ResizeDirection;

interface BoardInteraction {
  mode: "move" | "resize" | "move-frame";
  boardId: string;
  writingAreaId?: string;
  resizeDirection?: BoardResizeDirection;
  startX: number;
  startY: number;
  board: BoardPage;
}

interface BoardPinchInteraction {
  boardId: string;
  writingAreaId: string;
  startDistance: number;
  startScale: number;
  startFrameX: number;
  startFrameY: number;
  startCenterX: number;
  startCenterY: number;
}

interface ResizeHandle {
  direction: BoardResizeDirection;
  label: string;
  className: string;
  corner?: boolean;
}

type TextColorMode = "auto" | "custom";

interface PresentationColorPreferences {
  pageBackgroundColor: string;
  textColorMode: TextColorMode;
  textColor: string;
  boardBackgroundColor: string;
}

const INITIAL_DRAWING_PRESETS: DrawingPreset[] = [
  { id: "pen-red", kind: "pen", label: "红色画笔", color: "#dc2626", width: 3 },
  { id: "pen-blue", kind: "pen", label: "蓝色画笔", color: "#2563eb", width: 3 },
  { id: "pen-black", kind: "pen", label: "黑色画笔", color: "#111827", width: 3 },
  { id: "highlighter-yellow", kind: "highlighter", label: "黄色荧光笔", color: "#facc15", width: 18 },
  { id: "highlighter-green", kind: "highlighter", label: "绿色荧光笔", color: "#4ade80", width: 18 },
];

const DRAWING_COLORS = ["#dc2626", "#ea580c", "#ca8a04", "#16a34a", "#2563eb", "#7c3aed", "#111827", "#ffffff"];
const DRAWING_WIDTH_RANGES: Record<DrawingPreset["kind"], { min: number; max: number }> = {
  pen: { min: 1, max: 12 },
  highlighter: { min: 6, max: 36 },
};
const ERASER_WIDTHS = [12, 24, 48];
const BOARD_WRITING_AREA_MIN_SCALE = 1;
const BOARD_WRITING_AREA_MAX_SCALE = 2;
const BOARD_WRITING_AREA_VISIBLE_MARGIN_PX = 48;
const BOARD_WRITING_AREA_WHEEL_ZOOM_SPEED = 0.0015;
const BOARD_SIDE_CONTROLS_SCREEN_Y = 50;
const BOARD_HORIZONTAL_MARGIN_PERCENT = 1.5;
const QUESTION_PANEL_MIN_WIDTH = 12;
const QUESTION_PANEL_MIN_HEIGHT = 8;
let blankPresentationSlideSequence = 0;
let drawingStrokeSequence = 0;

function nextDrawingStrokeSequence() {
  drawingStrokeSequence += 1;
  return drawingStrokeSequence;
}

function latestEraserSequence(strokes: DrawingStroke[]) {
  for (let index = strokes.length - 1; index >= 0; index -= 1) {
    if (strokes[index].kind === "eraser") return strokes[index].sequence;
  }
  return null;
}

function removeEraserStroke(strokes: DrawingStroke[], sequence: number) {
  return strokes.filter((stroke) => stroke.kind !== "eraser" || stroke.sequence !== sequence);
}

function createBlankPresentationSlide(index: number): LessonSlide {
  blankPresentationSlideSequence += 1;
  return {
    id: `presentation-blank-slide-${blankPresentationSlideSequence}`,
    type: "knowledge",
    title: `空白页 ${index + 1}`,
    content: "",
    freeformLayout: true,
    elements: [],
    relatedQuestionIds: [],
    askableStudentIds: [],
  };
}

function createBoardPage(slideId: string, index: number): BoardPage {
  const offset = (index % 5) * 3;
  const boardId = `board-${slideId}-${Date.now()}-${index}`;
  const firstWritingArea: BoardWritingArea = {
    id: `${boardId}-writing-area-1`,
    frameX: 0,
    frameY: 0,
    scale: BOARD_WRITING_AREA_MIN_SCALE,
    clearToken: 0,
    cancelDrawingToken: 0,
    strokes: [],
  };
  return {
    id: boardId,
    x: BOARD_HORIZONTAL_MARGIN_PERCENT,
    y: 10 + offset,
    width: 100 - BOARD_HORIZONTAL_MARGIN_PERCENT * 2,
    height: 62,
    writingAreas: [firstWritingArea],
    activeWritingAreaId: firstWritingArea.id,
  };
}

function boardSideControlsStyle(board: BoardPage): CSSProperties {
  const screenY = Math.max(BOARD_SIDE_CONTROLS_SCREEN_Y, board.y);
  return {
    top: `${((screenY - board.y) / board.height) * 100}%`,
    maxHeight: `${((100 - screenY) / board.height) * 100}%`,
  };
}

const questionTypeLabel: Record<string, string> = {
  single: "单选",
  multiple: "多选",
  judge: "判断",
  short: "填空",
  essay: "解答",
  comprehensive: "综合",
};

const PRESENTATION_COLOR_PREFERENCES_KEY = "inteschool-presentation-color-preferences";
const PRESENTATION_FONT_SIZE_PREFERENCES_KEY = "inteschool-presentation-font-size";
const DEFAULT_PRESENTATION_FONT_SIZE = 38;
const MIN_PRESENTATION_FONT_SIZE = 20;
const MAX_PRESENTATION_FONT_SIZE = 72;
const PRESENTATION_FONT_SIZE_OPTIONS = Array.from(
  { length: (MAX_PRESENTATION_FONT_SIZE - MIN_PRESENTATION_FONT_SIZE) / 2 + 1 },
  (_, index) => MIN_PRESENTATION_FONT_SIZE + index * 2,
);
const DEFAULT_COLOR_PREFERENCES: PresentationColorPreferences = {
  pageBackgroundColor: "#fffef8",
  textColorMode: "auto",
  textColor: "#111827",
  boardBackgroundColor: "#fffef8",
};
const COLOR_PRESETS = ["#fffef8", "#ffffff", "#f8fafc", "#fff7ed", "#eff6ff", "#ecfdf5", "#000000"];
const DEFAULT_PRESENTATION_QUESTION_VISIBILITY: LessonQuestionContentVisibility = {
  ...STEM_ONLY_QUESTION_VISIBILITY,
  options: true,
};

const RESIZE_HANDLES: ResizeHandle[] = [
  { direction: "n", label: "上边", className: "left-6 right-6 top-0 h-2 cursor-ns-resize" },
  { direction: "ne", label: "右上角", className: "right-0 top-0 h-6 w-6 cursor-nesw-resize", corner: true },
  { direction: "e", label: "右边", className: "bottom-6 right-0 top-6 w-2 cursor-ew-resize" },
  { direction: "se", label: "右下角", className: "bottom-0 right-0 h-6 w-6 cursor-nwse-resize", corner: true },
  { direction: "s", label: "下边", className: "bottom-0 left-6 right-6 h-2 cursor-ns-resize" },
  { direction: "sw", label: "左下角", className: "bottom-0 left-0 h-6 w-6 cursor-nesw-resize", corner: true },
  { direction: "w", label: "左边", className: "bottom-6 left-0 top-6 w-2 cursor-ew-resize" },
  { direction: "nw", label: "左上角", className: "left-0 top-0 h-6 w-6 cursor-nwse-resize", corner: true },
];

const QUESTION_PANEL_RESIZE_LABELS: Record<ResizeDirection, string> = {
  n: "上边界",
  ne: "右上角",
  e: "右边界",
  se: "右下角",
  s: "下边界",
  sw: "左下角",
  w: "左边界",
  nw: "左上角",
};

const PRESENTATION_ELEMENT_PREFIX = "presentation-built-in";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isQuestionRevealElement(element: LessonSlideElement): element is LessonSlideTextElement {
  return element.kind === "text"
    && (element.questionSection === "answer" || element.questionSection === "analysis");
}

function fontSizePreferencesKey(ownerId?: string): string {
  return `${PRESENTATION_FONT_SIZE_PREFERENCES_KEY}:${ownerId || "default"}`;
}

function readPresentationFontSize(ownerId?: string): number {
  const raw = localStorage.getItem(fontSizePreferencesKey(ownerId));
  if (raw === null) return DEFAULT_PRESENTATION_FONT_SIZE;
  const stored = Number(raw);
  if (!Number.isFinite(stored)) return DEFAULT_PRESENTATION_FONT_SIZE;
  return clamp(Math.round(stored / 2) * 2, MIN_PRESENTATION_FONT_SIZE, MAX_PRESENTATION_FONT_SIZE);
}

function readColorPreferences(): PresentationColorPreferences {
  try {
    const stored = JSON.parse(localStorage.getItem(PRESENTATION_COLOR_PREFERENCES_KEY) || "null") as Partial<PresentationColorPreferences> | null;
    if (!stored) return DEFAULT_COLOR_PREFERENCES;
    return {
      pageBackgroundColor: normalizeHexColor(
        stored.pageBackgroundColor,
        DEFAULT_COLOR_PREFERENCES.pageBackgroundColor,
      ),
      textColorMode: stored.textColorMode === "custom" ? "custom" : "auto",
      textColor: normalizeHexColor(stored.textColor, DEFAULT_COLOR_PREFERENCES.textColor),
      boardBackgroundColor: normalizeHexColor(
        stored.boardBackgroundColor,
        DEFAULT_COLOR_PREFERENCES.boardBackgroundColor,
      ),
    };
  } catch {
    return DEFAULT_COLOR_PREFERENCES;
  }
}

function boardBackgroundStyle(backgroundColor: string): CSSProperties {
  return {
    backgroundColor,
    backgroundImage: "repeating-linear-gradient(to bottom, transparent 0, transparent 31px, rgba(37, 99, 235, 0.13) 32px)",
  };
}

function asPresentationText(
  slide: LessonSlide,
  suffix: string,
  content: string,
  position: Pick<LessonSlideElement, "x" | "y" | "width" | "height">,
  options?: Pick<Extract<LessonSlideElement, { kind: "text" }>, "fontSize" | "textAlign" | "questionSection">,
): LessonSlideElement {
  return {
    id: `${PRESENTATION_ELEMENT_PREFIX}-${slide.id}-${suffix}`,
    kind: "text",
    content,
    ...position,
    ...options,
  };
}

function getPresentationElements(slide: LessonSlide): LessonSlideElement[] {
  const existing = slide.elements || [];
  if (slide.freeformLayout || slide.type === "courseware") return existing;

  if (slide.type === "section") {
    return [
      asPresentationText(
        slide,
        "section-title",
        slide.title,
        { x: 10, y: 18, width: 80, height: 24 },
        { fontSize: slide.textStyles?.title?.fontSize || 38, textAlign: "center" },
      ),
      ...(slide.content ? [asPresentationText(
        slide,
        "section-content",
        slide.content,
        { x: 14, y: 48, width: 72, height: 28 },
        { fontSize: slide.textStyles?.content?.fontSize || 22, textAlign: "center" },
      )] : []),
      ...existing,
    ];
  }

  if (slide.type === "question" && slide.questionSnapshot) {
    const questions = getLessonSlideQuestions(slide);
    if (questions.length > 1) return existing;
    if (!questions.length) return [];
    const question = questions[0].snapshot;
    const optionWidth = question.options && question.options.length > 1 ? 43 : 90;
      return [
        asPresentationText(slide, "stem", question.stem, { x: 5, y: 5, width: 90, height: 23 },
          { fontSize: slide.textStyles?.stem?.fontSize || 26, questionSection: "stem" }),
        ...(question.options || []).map((option, index) => asPresentationText(
          slide, `option-${index}`, `<strong>${String.fromCharCode(65 + index)}.</strong> ${option}`,
          { x: 5 + (index % 2) * 47, y: 32 + Math.floor(index / 2) * 15, width: optionWidth, height: 12 },
          { fontSize: slide.textStyles?.options?.fontSize || 20, questionSection: "options" },
        )),
        asPresentationText(slide, "answer", `<strong>参考答案</strong><br />${question.answer || "暂无答案"}`,
          { x: 5, y: 68, width: 42, height: 24 }, { fontSize: 18, questionSection: "answer" }),
        asPresentationText(slide, "analysis", `<strong>解析</strong><br />${question.analysis || "暂无解析"}${question.summary ? `<br /><strong>总结</strong><br />${question.summary}` : ""}`,
          { x: 53, y: 68, width: 42, height: 24 }, { fontSize: 18, questionSection: "analysis" }),
        ...existing,
    ];
  }

  return [
    ...(slide.content ? [asPresentationText(
      slide,
      "knowledge-content",
      slide.content,
      { x: 5, y: 6, width: 90, height: 88 },
      { fontSize: slide.textStyles?.content?.fontSize || 24 },
    )] : []),
    ...existing,
  ];
}

function animationOrderOf(element: LessonSlideElement): number | null {
  if (!hasLessonElementAnimation(element)) return null;
  return getLessonElementAnimationOrder(element);
}

function getAnimationSteps(elements: LessonSlideElement[]): number[] {
  return [...new Set(elements.flatMap((element) => [
    ...(animationOrderOf(element) === null ? [] : [animationOrderOf(element)!]),
    ...(element.kind === "text" ? inlineAnswerAnimationOrders(element.content) : []),
  ]))]
    .sort((left, right) => left - right);
}

function getElementsAtAnimationProgress(
  elements: LessonSlideElement[],
  steps: number[],
  revealedStepCount: number,
): LessonSlideElement[] {
  if (steps.length === 0) return elements;
  const lastRevealedOrder = revealedStepCount > 0
    ? steps[Math.min(revealedStepCount, steps.length) - 1]
    : null;
  return elements.filter((element) => {
    const order = animationOrderOf(element);
    return order === null || (lastRevealedOrder !== null && order <= lastRevealedOrder);
  });
}

function drawRecordedStroke(
  context: CanvasRenderingContext2D,
  stroke: DrawingStroke,
  canvasWidth: number,
  canvasHeight: number,
  verticalOffset = 0,
  horizontalOffset = 0,
) {
  if (stroke.points.length === 0) return;
  context.beginPath();
  const first = stroke.points[0];
  context.moveTo((first.x - horizontalOffset) * canvasWidth, (first.y - verticalOffset) * canvasHeight);
  for (const point of stroke.points.slice(1)) {
    context.lineTo((point.x - horizontalOffset) * canvasWidth, (point.y - verticalOffset) * canvasHeight);
  }
  if (stroke.points.length === 1) {
    context.lineTo((first.x - horizontalOffset) * canvasWidth + 0.01, (first.y - verticalOffset) * canvasHeight);
  }

  context.lineJoin = "round";
  context.lineWidth = stroke.width;
  if (stroke.kind === "eraser") {
    context.globalCompositeOperation = "destination-out";
    context.globalAlpha = 1;
    context.lineCap = "round";
    context.strokeStyle = "rgba(0, 0, 0, 1)";
  } else if (stroke.kind === "highlighter") {
    context.globalCompositeOperation = "multiply";
    context.globalAlpha = HIGHLIGHTER_ALPHA;
    context.lineCap = "butt";
    context.strokeStyle = stroke.color;
  } else {
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;
    context.lineCap = "round";
    context.strokeStyle = stroke.color;
  }
  context.stroke();
  context.globalCompositeOperation = "source-over";
  context.globalAlpha = 1;
}

function drawBoardScreenshotStroke(
  context: CanvasRenderingContext2D,
  stroke: DrawingStroke,
  board: BoardPage,
  writingArea: BoardWritingArea,
  width: number,
  height: number,
) {
  if (stroke.points.length === 0) return;
  const mapPoint = (point: DrawingPoint) => ({
    x: ((writingArea.frameX + point.x * 100 * writingArea.scale) / board.width) * width,
    y: ((writingArea.frameY + point.y * 100 * writingArea.scale) / board.height) * height,
  });
  const first = mapPoint(stroke.points[0]);
  context.beginPath();
  context.moveTo(first.x, first.y);
  for (const point of stroke.points.slice(1)) {
    const mapped = mapPoint(point);
    context.lineTo(mapped.x, mapped.y);
  }
  if (stroke.points.length === 1) context.lineTo(first.x + 0.01, first.y);

  context.lineJoin = "round";
  context.lineWidth = Math.max(1, stroke.width * writingArea.scale);
  if (stroke.kind === "eraser") {
    context.globalCompositeOperation = "destination-out";
    context.globalAlpha = 1;
    context.lineCap = "round";
    context.strokeStyle = "rgba(0, 0, 0, 1)";
  } else if (stroke.kind === "highlighter") {
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = HIGHLIGHTER_ALPHA;
    context.lineCap = "butt";
    context.strokeStyle = stroke.color;
  } else {
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;
    context.lineCap = "round";
    context.strokeStyle = stroke.color;
  }
  context.stroke();
  context.globalCompositeOperation = "source-over";
  context.globalAlpha = 1;
}

function canvasPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("板书截图生成失败"));
    }, "image/png");
  });
}

async function renderBoardWritingAreaScreenshot(
  board: BoardPage,
  writingArea: BoardWritingArea,
  backgroundColor: string,
): Promise<Blob> {
  const width = 1600;
  const height = Math.max(1, Math.round(width * (board.height / board.width)));
  const composite = document.createElement("canvas");
  const highlighterLayer = document.createElement("canvas");
  const inkLayer = document.createElement("canvas");
  for (const canvas of [composite, highlighterLayer, inkLayer]) {
    canvas.width = width;
    canvas.height = height;
  }
  const context = composite.getContext("2d");
  const highlighterContext = highlighterLayer.getContext("2d");
  const inkContext = inkLayer.getContext("2d");
  if (!context || !highlighterContext || !inkContext) {
    throw new Error("当前浏览器无法生成板书截图");
  }

  context.fillStyle = backgroundColor;
  context.fillRect(0, 0, width, height);
  context.strokeStyle = "rgba(37, 99, 235, 0.13)";
  context.lineWidth = 1;
  for (let y = 32; y < height; y += 32) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }

  for (const stroke of writingArea.strokes) {
    if (stroke.kind === "highlighter" || stroke.kind === "eraser") {
      drawBoardScreenshotStroke(highlighterContext, stroke, board, writingArea, width, height);
    }
    if (stroke.kind === "pen" || stroke.kind === "eraser") {
      drawBoardScreenshotStroke(inkContext, stroke, board, writingArea, width, height);
    }
  }
  context.globalCompositeOperation = "multiply";
  context.drawImage(highlighterLayer, 0, 0);
  context.globalCompositeOperation = "source-over";
  context.drawImage(inkLayer, 0, 0);
  return canvasPngBlob(composite);
}

function WritableCanvas({
  tool,
  preset,
  eraserWidth = 24,
  clearToken,
  cancelToken = 0,
  strokes,
  onStrokesChange,
  className,
  ariaLabel,
  verticalOffset = 0,
  horizontalOffset = 0,
  coordinateWidth,
  coordinateHeight,
}: WritableCanvasProps) {
  const highlighterCanvasRef = useRef<HTMLCanvasElement>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement>(null);
  const interactionCanvasRef = useRef<HTMLCanvasElement>(null);
  const highlighterContextRef = useRef<CanvasRenderingContext2D | null>(null);
  const inkContextRef = useRef<CanvasRenderingContext2D | null>(null);
  const strokesRef = useRef<DrawingStroke[]>(strokes || []);
  const activeStrokeRef = useRef<DrawingStroke | null>(null);
  const drawingBoundsRef = useRef<DOMRect | null>(null);
  const pendingDrawStartRef = useRef<number | null>(null);
  const drawFrameRef = useRef<number | null>(null);
  const previousClearTokenRef = useRef(clearToken);

  const getHighlighterContext = useCallback(() => {
    const canvas = highlighterCanvasRef.current;
    if (!canvas) return null;
    if (!highlighterContextRef.current) {
      highlighterContextRef.current = canvas.getContext("2d", { desynchronized: true });
    }
    return highlighterContextRef.current;
  }, []);

  const getInkContext = useCallback(() => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return null;
    if (!inkContextRef.current) {
      inkContextRef.current = canvas.getContext("2d", { desynchronized: true });
    }
    return inkContextRef.current;
  }, []);

  const redraw = useCallback(() => {
    const highlighterCanvas = highlighterCanvasRef.current;
    const inkCanvas = inkCanvasRef.current;
    if (!highlighterCanvas || !inkCanvas) return;
    const highlighterContext = getHighlighterContext();
    const inkContext = getInkContext();
    if (!highlighterContext || !inkContext) return;

    highlighterContext.clearRect(0, 0, highlighterCanvas.width, highlighterCanvas.height);
    inkContext.clearRect(0, 0, inkCanvas.width, inkCanvas.height);
    const strokes = activeStrokeRef.current
      ? [...strokesRef.current, activeStrokeRef.current]
      : strokesRef.current;
    for (const stroke of strokes) {
      if (stroke.kind === "highlighter" || stroke.kind === "eraser") {
        drawRecordedStroke(
          highlighterContext,
          stroke,
          coordinateWidth || highlighterCanvas.width,
          coordinateHeight || highlighterCanvas.height,
          verticalOffset, horizontalOffset,
        );
      }
      if (stroke.kind === "pen" || stroke.kind === "eraser") {
        drawRecordedStroke(inkContext, stroke, coordinateWidth || inkCanvas.width, coordinateHeight || inkCanvas.height, verticalOffset, horizontalOffset);
      }
    }
  }, [getHighlighterContext, getInkContext, verticalOffset, horizontalOffset, coordinateWidth, coordinateHeight]);

  const drawStrokeFragment = useCallback((stroke: DrawingStroke, firstNewPointIndex: number) => {
    const firstPointIndex = Math.max(0, firstNewPointIndex - 1);
    const fragment = {
      ...stroke,
      points: stroke.points.slice(firstPointIndex),
    };
    if (fragment.points.length === 0) return;

    const highlighterCanvas = highlighterCanvasRef.current;
    const inkCanvas = inkCanvasRef.current;
    if (stroke.kind === "highlighter" || stroke.kind === "eraser") {
      const context = getHighlighterContext();
      if (context && highlighterCanvas) {
        drawRecordedStroke(context, fragment, coordinateWidth || highlighterCanvas.width, coordinateHeight || highlighterCanvas.height, verticalOffset, horizontalOffset);
      }
    }
    if (stroke.kind === "pen" || stroke.kind === "eraser") {
      const context = getInkContext();
      if (context && inkCanvas) {
        drawRecordedStroke(context, fragment, coordinateWidth || inkCanvas.width, coordinateHeight || inkCanvas.height, verticalOffset, horizontalOffset);
      }
    }
  }, [getHighlighterContext, getInkContext, verticalOffset, horizontalOffset, coordinateWidth, coordinateHeight]);

  const flushPendingStrokeDraw = useCallback(() => {
    if (drawFrameRef.current !== null) {
      window.cancelAnimationFrame(drawFrameRef.current);
      drawFrameRef.current = null;
    }
    const firstNewPointIndex = pendingDrawStartRef.current;
    pendingDrawStartRef.current = null;
    const stroke = activeStrokeRef.current;
    if (stroke && firstNewPointIndex !== null) {
      drawStrokeFragment(stroke, firstNewPointIndex);
    }
  }, [drawStrokeFragment]);

  const scheduleStrokeDraw = useCallback((firstNewPointIndex: number) => {
    pendingDrawStartRef.current = pendingDrawStartRef.current === null
      ? firstNewPointIndex
      : Math.min(pendingDrawStartRef.current, firstNewPointIndex);
    if (drawFrameRef.current !== null) return;
    drawFrameRef.current = window.requestAnimationFrame(() => {
      drawFrameRef.current = null;
      const pendingStart = pendingDrawStartRef.current;
      pendingDrawStartRef.current = null;
      const stroke = activeStrokeRef.current;
      if (stroke && pendingStart !== null) {
        drawStrokeFragment(stroke, pendingStart);
      }
    });
  }, [drawStrokeFragment]);

  const cancelPendingStrokeDraw = useCallback(() => {
    if (drawFrameRef.current !== null) window.cancelAnimationFrame(drawFrameRef.current);
    drawFrameRef.current = null;
    pendingDrawStartRef.current = null;
  }, []);

  const resizeCanvases = useCallback(() => {
    const interactionCanvas = interactionCanvasRef.current;
    const parent = interactionCanvas?.parentElement;
    if (!interactionCanvas || !parent) return;
    const rect = parent.getBoundingClientRect();
    drawingBoundsRef.current = null;
    const width = Math.round(parent.clientWidth || rect.width);
    const height = Math.round(parent.clientHeight || rect.height);
    if (width <= 0 || height <= 0) return;

    for (const canvas of [highlighterCanvasRef.current, inkCanvasRef.current, interactionCanvas]) {
      if (!canvas) continue;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    }
    cancelPendingStrokeDraw();
    redraw();
  }, [cancelPendingStrokeDraw, redraw]);

  useEffect(() => {
    resizeCanvases();
    window.addEventListener("resize", resizeCanvases);
    const parent = interactionCanvasRef.current?.parentElement;
    const observer = typeof ResizeObserver === "undefined" || !parent
      ? null
      : new ResizeObserver(resizeCanvases);
    observer?.observe(parent);
    return () => {
      window.removeEventListener("resize", resizeCanvases);
      observer?.disconnect();
    };
  }, [resizeCanvases]);

  useEffect(() => {
    if (previousClearTokenRef.current === clearToken) return;
    previousClearTokenRef.current = clearToken;
    cancelPendingStrokeDraw();
    strokesRef.current = [];
    activeStrokeRef.current = null;
    onStrokesChange?.([]);
    redraw();
  }, [cancelPendingStrokeDraw, clearToken, onStrokesChange, redraw]);

  useEffect(() => {
    if (!strokes || strokes === strokesRef.current) return;
    cancelPendingStrokeDraw();
    strokesRef.current = strokes;
    activeStrokeRef.current = null;
    drawingBoundsRef.current = null;
    redraw();
  }, [cancelPendingStrokeDraw, redraw, strokes]);

  useEffect(() => {
    cancelPendingStrokeDraw();
    activeStrokeRef.current = null;
    drawingBoundsRef.current = null;
    redraw();
  }, [cancelPendingStrokeDraw, cancelToken, redraw]);

  useEffect(() => () => {
    if (drawFrameRef.current !== null) window.cancelAnimationFrame(drawFrameRef.current);
  }, []);

  const pointFromClientPosition = useCallback((clientX: number, clientY: number): DrawingPoint => {
    const canvas = interactionCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = drawingBoundsRef.current || canvas.getBoundingClientRect();
    drawingBoundsRef.current = rect;
    return {
      x: horizontalOffset + (rect.width > 0 ? clamp((clientX - rect.left) / rect.width, 0, 1) * (coordinateWidth ? canvas.width / coordinateWidth : 1) : 0),
      y: verticalOffset + (rect.height > 0 ? clamp((clientY - rect.top) / rect.height, 0, 1) * (coordinateHeight ? canvas.height / coordinateHeight : 1) : 0),
    };
  }, [verticalOffset, horizontalOffset, coordinateWidth, coordinateHeight]);

  const pointsFromMoveEvent = useCallback((event: PointerEvent): DrawingPoint[] => {
    const coalescedEvents = event.getCoalescedEvents?.() || [];
    const samples = coalescedEvents.length > 0 ? [...coalescedEvents] : [event];
    const lastSample = samples[samples.length - 1];
    if (lastSample.clientX !== event.clientX || lastSample.clientY !== event.clientY) {
      samples.push(event);
    }

    const points: DrawingPoint[] = [];
    for (const sample of samples) {
      const point = pointFromClientPosition(sample.clientX, sample.clientY);
      const previous = points[points.length - 1];
      if (!previous || previous.x !== point.x || previous.y !== point.y) points.push(point);
    }
    return points;
  }, [pointFromClientPosition]);

  const startDrawing = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (tool === "none" || tool === "select") return;
    event.preventDefault();
    drawingBoundsRef.current = event.currentTarget.getBoundingClientRect();
    const sequence = nextDrawingStrokeSequence();
    const stroke: DrawingStroke = tool === "eraser"
      ? { kind: "eraser", color: "#000000", width: eraserWidth, points: [], sequence }
      : preset
        ? { kind: preset.kind, color: preset.color, width: preset.width, points: [], sequence }
        : { kind: "pen", color: "#000000", width: 3, points: [], sequence };
    stroke.points.push(pointFromClientPosition(event.clientX, event.clientY));
    activeStrokeRef.current = stroke;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drawStrokeFragment(stroke, 0);
  };

  const continueDrawing = useCallback((event: PointerEvent) => {
    const stroke = activeStrokeRef.current;
    if (!stroke) return;
    if (event.cancelable) event.preventDefault();
    const firstNewPointIndex = stroke.points.length;
    const points = pointsFromMoveEvent(event);
    if (points.length === 0) return;
    const previous = stroke.points[stroke.points.length - 1];
    if (previous && previous.x === points[0].x && previous.y === points[0].y) points.shift();
    if (points.length === 0) return;
    stroke.points.push(...points);
    scheduleStrokeDraw(firstNewPointIndex);
  }, [pointsFromMoveEvent, scheduleStrokeDraw]);

  useEffect(() => {
    const canvas = interactionCanvasRef.current;
    if (!canvas) return;
    const eventName = "onpointerrawupdate" in window ? "pointerrawupdate" : "pointermove";
    const onMove = (event: Event) => continueDrawing(event as PointerEvent);
    canvas.addEventListener(eventName, onMove, { passive: false });
    return () => canvas.removeEventListener(eventName, onMove);
  }, [continueDrawing]);

  const stopDrawing = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const stroke = activeStrokeRef.current;
    if (stroke) {
      if (event.type === "pointerup") {
        const lastPoint = stroke.points[stroke.points.length - 1];
        const finalPoint = pointFromClientPosition(event.clientX, event.clientY);
        if (!lastPoint || lastPoint.x !== finalPoint.x || lastPoint.y !== finalPoint.y) {
          const firstNewPointIndex = stroke.points.length;
          stroke.points.push(finalPoint);
          pendingDrawStartRef.current = pendingDrawStartRef.current === null
            ? firstNewPointIndex
            : Math.min(pendingDrawStartRef.current, firstNewPointIndex);
        }
      }
      flushPendingStrokeDraw();
      const nextStrokes = [...strokesRef.current, stroke];
      strokesRef.current = nextStrokes;
      activeStrokeRef.current = null;
      drawingBoundsRef.current = null;
      onStrokesChange?.(nextStrokes);
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }
  };

  return (
    <div className={cn("pointer-events-none absolute inset-0", className)}>
      <canvas
        ref={highlighterCanvasRef}
        aria-hidden="true"
        data-drawing-layer="highlighter"
        className="pointer-events-none absolute inset-0 h-full w-full"
        style={{ mixBlendMode: "multiply" }}
      />
      <canvas
        ref={inkCanvasRef}
        aria-hidden="true"
        data-drawing-layer="ink"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
      <canvas
        ref={interactionCanvasRef}
        aria-label={ariaLabel}
        data-drawing-layer="interaction"
        data-recorded-stroke-count={strokes?.length ?? strokesRef.current.length}
        className={cn(
          "absolute inset-0 h-full w-full touch-none",
          tool === "none" || tool === "select"
            ? "pointer-events-none"
            : "pointer-events-auto cursor-crosshair",
        )}
        onPointerDown={startDrawing}
        onPointerUp={stopDrawing}
        onPointerCancel={stopDrawing}
        onPointerLeave={stopDrawing}
      />
    </div>
  );
}

function DrawingPresetGlyph({ preset }: { preset: DrawingPreset }) {
  const thickness = preset.kind === "pen"
    ? clamp(preset.width, 2, 8)
    : clamp(preset.width / 2, 5, 13);
  return (
    <span className="relative block h-7 w-6" aria-hidden="true">
      <span
        data-pen-tip="up"
        className="absolute left-1/2 top-0 block h-2 w-2 -translate-x-1/2 rotate-45 border-l-2 border-t-2"
        style={{ color: preset.color }}
      />
      <span
        className="absolute bottom-0 left-1/2 block h-[22px] -translate-x-1/2 rounded-b-full rounded-t-sm"
        style={{
          width: `${thickness}px`,
          backgroundColor: preset.color,
          opacity: preset.kind === "highlighter" ? 0.7 : 1,
        }}
      />
    </span>
  );
}

function toastRandom(name: string) {
  const div = document.createElement("div");
  div.className = "fixed left-1/2 top-1/2 z-[100] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-gold-400 px-8 py-4 font-serif text-2xl font-bold text-ink-900 shadow-2xl";
  div.textContent = `请回答：${name}`;
  document.body.appendChild(div);
  setTimeout(() => {
    div.style.transition = "opacity 0.5s";
    div.style.opacity = "0";
    setTimeout(() => div.remove(), 500);
  }, 1500);
}

export function PresentationMode({
  slides,
  initialIndex,
  coursewareId,
  boardIds,
  boardOwnerId,
  classId,
  deviceToken,
  students,
  homeworkRecords = [],
  followedStudentIds = EMPTY_STUDENT_ID_SET,
  highlightFollowedHomeworkStudents = true,
  ignoredStudentIds = EMPTY_STUDENT_ID_SET,
  relatedQuestionsById,
  preferenceOwnerId,
  allowBlankPageCreation = false,
  coursewareSubject,
  onExit,
}: PresentationModeProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const questionPanelInteractionRef = useRef<QuestionPanelInteraction | null>(null);
  const boardInteractionRef = useRef<BoardInteraction | null>(null);
  const boardTouchPointersRef = useRef(new Map<number, {
    boardId: string;
    writingAreaId: string;
    clientX: number;
    clientY: number;
  }>());
  const boardPinchRef = useRef<BoardPinchInteraction | null>(null);
  const suppressBoardTouchDrawingRef = useRef(false);
  const activePageButtonRef = useRef<HTMLButtonElement | null>(null);
  const [currentIndex, setCurrentIndex] = useState(() => clamp(initialIndex, 0, Math.max(0, slides.length - 1)));
  const [appendedBlankSlides, setAppendedBlankSlides] = useState<LessonSlide[]>([]);
  const [pagePickerOpen, setPagePickerOpen] = useState(false);
  const [tool, setTool] = useState<Tool>("select");
  const [drawingPresets, setDrawingPresets] = useState(INITIAL_DRAWING_PRESETS);
  const [presetMenuToolId, setPresetMenuToolId] = useState<DrawingToolId | null>(null);
  const [eraserWidth, setEraserWidth] = useState(24);
  const [eraserSizeMenuOpen, setEraserSizeMenuOpen] = useState(false);
  const [questionVisibility, setQuestionVisibility] = useState<LessonQuestionContentVisibility>({
    ...DEFAULT_PRESENTATION_QUESTION_VISIBILITY,
  });
  const [sidePanel, setSidePanel] = useState<{ side: Side; tab: SideTab } | null>(null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [elementOverrides, setElementOverrides] = useState<Record<string, LessonSlideElement[]>>({});
  const [mathLabToolsAvailable, setMathLabToolsAvailable] = useState(false);
  const [animationProgress, setAnimationProgress] = useState<Record<string, number>>({});
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [boardsBySlide, setBoardsBySlide] = useState<Record<string, BoardPage[]>>({});
  const [activeBoardIdsBySlide, setActiveBoardIdsBySlide] = useState<Record<string, string | null>>({});
  const [annotationStrokesBySlide, setAnnotationStrokesBySlide] = useState<Record<string, DrawingStroke[]>>({});
  const [questionPanelStrokesBySlide, setQuestionPanelStrokesBySlide] = useState<Record<
    string,
    Partial<Record<QuestionRevealSection, DrawingStroke[]>>
  >>({});
  const [boardsVisible, setBoardsVisible] = useState(false);
  const [linkedBoards, setLinkedBoards] = useState<BoardDocument[]>([]);
  const [linkedBoardIndex, setLinkedBoardIndex] = useState<number | null>(null);
  const [defaultBoard, setDefaultBoard] = useState<BoardDocument>({
    id: "classroom-board", kind: "structure",
    teacherId: "", schoolId: "", subject: "", title: "空白结构板书",
    rootNodeId: "", nodes: [], edges: [], createdAt: "", updatedAt: "",
  });
  const [structurePans, setStructurePans] = useState<Record<string, { x: number; y: number }>>({});
  const [freeNodeStrokes, setFreeNodeStrokes] = useState<Record<string, DrawingStroke[]>>({});
  const [linkedBoardLoading, setLinkedBoardLoading] = useState(false);
  const [savingBoardId, setSavingBoardId] = useState<string | null>(null);
  const [mainClearToken, setMainClearToken] = useState(0);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearUndoMenuOpen, setClearUndoMenuOpen] = useState(false);
  const [clearUndoSnapshot, setClearUndoSnapshot] = useState<ClearUndoSnapshot | null>(null);
  const [colorSettingsOpen, setColorSettingsOpen] = useState(false);
  const [colorPreferences, setColorPreferences] = useState<PresentationColorPreferences>(readColorPreferences);
  const [presentationFontSize, setPresentationFontSize] = useState(() => (
    readPresentationFontSize(preferenceOwnerId)
  ));
  const [studentLottery, setStudentLottery] = useState<{
    phase: "rolling" | "winner";
    name: string;
  } | null>(null);
  const [pickedStudentsBySlide, setPickedStudentsBySlide] = useState<Record<string, PickedStudent[]>>({});
  const lotteryIntervalRef = useRef<number | null>(null);
  const lotteryFinishTimeoutRef = useRef<number | null>(null);
  const lotteryDismissTimeoutRef = useRef<number | null>(null);

  const presentationSlides = [...slides, ...appendedBlankSlides];
  const currentSlide = presentationSlides[currentIndex];
  const currentSlideStateKey = currentSlide?.id || "__empty-slide__";
  const completedQuestionsRef = useRef(new Set<string>());
  const recordQueueRef = useRef<Promise<void>>(Promise.resolve());
  const recordQuestionProgress = useCallback((questionId: string, studentId?: string, score?: StudentMastery) => {
    if (!coursewareId || !classId) return;
    const input = {
      coursewareId, classId, questionId, ...(studentId ? { studentId } : {}),
      ...(score ? { score: score === "incorrect" ? "wrong" as const : score } : {}),
    };
    recordQueueRef.current = recordQueueRef.current.catch(() => undefined).then(async () => {
      if (deviceToken) await classroomDeviceService.recordClassroomQuestionProgress(deviceToken, input);
      else await analyticsService.recordClassroomQuestionProgress(input);
    });
    return recordQueueRef.current;
  }, [coursewareId, classId, deviceToken]);

  const currentQuestionIdsKey = getLessonSlideQuestionIds(currentSlide).join(",");
  useEffect(() => {
    const currentQuestionIds = currentQuestionIdsKey ? currentQuestionIdsKey.split(",") : [];
    if (!coursewareId || !classId || currentQuestionIds.length === 0) return;
    const keys = currentQuestionIds.map((questionId) => `${coursewareId}:${classId}:${questionId}`);
    if (keys.every((key) => completedQuestionsRef.current.has(key))) return;
    let timeout: number | undefined;
    let active = true;
    const schedule = () => {
      if (timeout !== undefined) window.clearTimeout(timeout);
      if (document.visibilityState === "hidden") return;
      timeout = window.setTimeout(() => {
        timeout = undefined;
        void Promise.all(currentQuestionIds.map(async (questionId, index) => {
          const key = keys[index];
          if (completedQuestionsRef.current.has(key)) return;
          await recordQuestionProgress(questionId)?.then(() => completedQuestionsRef.current.add(key));
        })).catch((error: unknown) => {
          if (active) toast.error("课堂例题记录失败", error instanceof Error ? error.message : undefined);
        });
      }, CLASSROOM_QUESTION_DONE_MS);
    };
    document.addEventListener("visibilitychange", schedule);
    schedule();
    return () => {
      active = false;
      if (timeout !== undefined) window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [classId, coursewareId, currentSlide?.id, currentQuestionIdsKey, recordQuestionProgress]);
  const boards = boardsBySlide[currentSlideStateKey] || [];
  const activeBoardId = activeBoardIdsBySlide[currentSlideStateKey] || null;
  const availableStructureBoards = linkedBoards.length ? linkedBoards : [defaultBoard];
  const activeStructureBoard = linkedBoardIndex === null ? undefined : availableStructureBoards[linkedBoardIndex];
  const structureBoardId = activeStructureBoard?.id;
  const structurePan = (structureBoardId && structurePans[structureBoardId]) || { x: 0, y: 0 };
  const setStructurePan = (pan: { x: number; y: number }) => {
    if (!structureBoardId) return;
    setStructurePans((current) => ({ ...current, [structureBoardId]: pan }));
  };
  const annotationStateKey = activeStructureBoard ? `structure:${activeStructureBoard.id}` : currentSlideStateKey;
  const currentAnnotationStrokes = annotationStrokesBySlide[annotationStateKey] || [];
  const currentQuestionPanelStrokes = activeStructureBoard ? {} : questionPanelStrokesBySlide[currentSlideStateKey] || {};
  const activeBoard = boards.find((board) => board.id === activeBoardId);
  const activeWritingArea = activeBoard?.writingAreas.find((area) => area.id === activeBoard.activeWritingAreaId);
  const activeSurfaceIsBoard = Boolean(boardsVisible && activeBoard && activeWritingArea);
  const canUndoClear = Boolean(clearUndoSnapshot && (
    clearUndoSnapshot.kind === "board"
      ? activeSurfaceIsBoard
        && clearUndoSnapshot.slideKey === currentSlideStateKey
        && clearUndoSnapshot.boardId === activeBoard?.id
        && clearUndoSnapshot.writingAreaId === activeWritingArea?.id
      : !activeSurfaceIsBoard && clearUndoSnapshot.slideKey === annotationStateKey
  ));
  const canUndoEraser = activeSurfaceIsBoard
    ? Boolean(activeWritingArea?.strokes.some((stroke) => stroke.kind === "eraser"))
    : currentAnnotationStrokes.some((stroke) => stroke.kind === "eraser")
      || Object.values(currentQuestionPanelStrokes).some((strokes) => (
        strokes?.some((stroke) => stroke.kind === "eraser")
      ));
  const setBoards = useCallback((update: BoardPage[] | ((current: BoardPage[]) => BoardPage[])) => {
    setBoardsBySlide((current) => {
      const currentBoards = current[currentSlideStateKey] || [];
      const nextBoards = typeof update === "function" ? update(currentBoards) : update;
      if (nextBoards === currentBoards) return current;
      return { ...current, [currentSlideStateKey]: nextBoards };
    });
  }, [currentSlideStateKey]);
  const setActiveBoardId = useCallback((boardId: string | null) => {
    setActiveBoardIdsBySlide((current) => ({ ...current, [currentSlideStateKey]: boardId }));
  }, [currentSlideStateKey]);
  const selectedDrawingPreset = drawingPresets.find((preset) => preset.id === tool);
  const effectivePageBackgroundColor = currentSlide?.backgroundColor || colorPreferences.pageBackgroundColor;
  const effectiveTextColor = colorPreferences.textColorMode === "auto"
    ? getMaximumContrastTextColor(effectivePageBackgroundColor)
    : colorPreferences.textColor;
  const baseCurrentElements = currentSlide ? getPresentationElements(currentSlide) : [];
  const currentElements = currentSlide
    ? elementOverrides[currentSlide.id] ?? baseCurrentElements
    : [];
  const selectedTextElement = currentElements.find((element) => (
    element.id === selectedElementId && element.kind === "text"
  ));
  const displayedSlide = currentSlide
    ? {
        ...currentSlide,
        freeformLayout: currentSlide.type === "courseware" ? currentSlide.freeformLayout : true,
        elements: currentElements,
      }
    : undefined;

  const presetAskableStudentIds = currentSlide?.askableStudentIds || [];
  const eligibleStudents = eligibleLotteryStudents(students, ignoredStudentIds);
  const askableStudents = eligibleLotteryStudents(students, ignoredStudentIds, presetAskableStudentIds);
  const pickedStudents = pickedStudentsBySlide[currentSlideStateKey] || [];
  const pickedById = new Map(pickedStudents.map((student, index) => [student.id, { ...student, index }]));
  const orderedAskableStudents = [...askableStudents].sort((a, b) => (
    (pickedById.get(a.id)?.index ?? pickedStudents.length) - (pickedById.get(b.id)?.index ?? pickedStudents.length)
  ));

  const clearStudentLotteryTimers = useCallback(() => {
    if (lotteryIntervalRef.current !== null) {
      window.clearInterval(lotteryIntervalRef.current);
      lotteryIntervalRef.current = null;
    }
    if (lotteryFinishTimeoutRef.current !== null) {
      window.clearTimeout(lotteryFinishTimeoutRef.current);
      lotteryFinishTimeoutRef.current = null;
    }
    if (lotteryDismissTimeoutRef.current !== null) {
      window.clearTimeout(lotteryDismissTimeoutRef.current);
      lotteryDismissTimeoutRef.current = null;
    }
  }, []);

  const startStudentLottery = useCallback(() => {
    if (eligibleStudents.length === 0 || askableStudents.length === 0) return;
    clearStudentLotteryTimers();

    const showRandomClassStudent = () => {
      const randomStudent = eligibleStudents[Math.floor(Math.random() * eligibleStudents.length)];
      if (randomStudent) setStudentLottery({ phase: "rolling", name: randomStudent.name });
    };

    showRandomClassStudent();
    lotteryIntervalRef.current = window.setInterval(showRandomClassStudent, 70);
    lotteryFinishTimeoutRef.current = window.setTimeout(() => {
      if (lotteryIntervalRef.current !== null) {
        window.clearInterval(lotteryIntervalRef.current);
        lotteryIntervalRef.current = null;
      }
      lotteryFinishTimeoutRef.current = null;
      const winner = pickWeightedLotteryStudent(askableStudents, followedStudentIds);
      if (!winner) {
        setStudentLottery(null);
        return;
      }
      setStudentLottery({ phase: "winner", name: winner.name });
      setPickedStudentsBySlide((current) => {
        const previous = current[currentSlideStateKey] || [];
        return {
          ...current,
          [currentSlideStateKey]: [
            { id: winner.id, mastery: previous.find((student) => student.id === winner.id)?.mastery ?? null },
            ...previous.filter((student) => student.id !== winner.id),
          ],
        };
      });
      lotteryDismissTimeoutRef.current = window.setTimeout(() => {
        setStudentLottery(null);
        lotteryDismissTimeoutRef.current = null;
      }, 2200);
    }, studentLotteryDurationMs());
  }, [askableStudents, clearStudentLotteryTimers, currentSlideStateKey, eligibleStudents, followedStudentIds]);

  const markStudentMastery = (studentId: string, mastery: StudentMastery) => {
    const questionIds = getLessonSlideQuestionIds(currentSlide);
    if (questionIds.length > 0) {
      void Promise.all(questionIds.map((questionId) => recordQuestionProgress(questionId, studentId, mastery)))?.catch((error: unknown) => {
        toast.error("学生掌握情况保存失败", error instanceof Error ? error.message : undefined);
      });
    }
    setPickedStudentsBySlide((current) => ({
      ...current,
      [currentSlideStateKey]: (current[currentSlideStateKey] || []).map((student) => (
        student.id === studentId ? { ...student, mastery } : student
      )),
    }));
  };
  const relatedQuestions = (currentSlide?.relatedQuestionIds || [])
    .map((id) => relatedQuestionsById[id])
    .filter((question): question is Question => Boolean(question));
  const animationCandidateElements = displayedSlide
    ? getVisibleLessonSlideElements(displayedSlide, questionVisibility)
    : [];
  const currentAnimationSteps = getAnimationSteps(animationCandidateElements);
  const minimumAnimationProgress = currentAnimationSteps.length > 0
    && getElementsAtAnimationProgress(animationCandidateElements, currentAnimationSteps, 0).length === 0
    ? 1
    : 0;
  const currentAnimationProgress = currentSlide
    ? Math.max(
        minimumAnimationProgress,
        Math.min(
          animationProgress[currentSlide.id] ?? minimumAnimationProgress,
          currentAnimationSteps.length,
        ),
      )
    : 0;
  const visibleSlideElements = getElementsAtAnimationProgress(
    animationCandidateElements,
    currentAnimationSteps,
    currentAnimationProgress,
  );
  const questionRevealElements = visibleSlideElements.filter(isQuestionRevealElement);
  const regularVisibleSlideElements = visibleSlideElements.filter((element) => !isQuestionRevealElement(element));
  const hasMathLabElement = regularVisibleSlideElements.some((element) => element.kind === "mathLab") || mathLabToolsAvailable;
  const solidDisplays = regularVisibleSlideElements.flatMap((element) => element.kind === "mathLab" && element.title.startsWith("立体展示区 ")
    ? [{ id: element.id, label: element.title.slice("立体展示区 ".length) }] : []);
  const mathCourseware = (coursewareSubject || "").trim() === "数学";

  const currentQuestionItems = getLessonSlideQuestions(currentSlide);
  const questionContentControls = currentQuestionItems.length > 0
    ? [
        {
          key: "answer" as const,
          label: "答案",
          available: currentQuestionItems.some((item) => Boolean(item.snapshot.answer)),
        },
        {
          key: "analysis" as const,
          label: "解析",
          available: Boolean(
            currentQuestionItems.some((item) => item.snapshot.analysis || item.snapshot.summary || item.snapshot.board),
          ),
        },
        {
          key: "supplementary" as const,
          label: "补充",
          available: Boolean(
            currentQuestionItems.some((item) => item.snapshot.links?.length || item.snapshot.explanationVideo),
          ),
        },
      ].filter((item) => item.available)
    : [];

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  useEffect(() => () => clearStudentLotteryTimers(), [clearStudentLotteryTimers]);

  useEffect(() => {
    clearStudentLotteryTimers();
    setStudentLottery(null);
  }, [clearStudentLotteryTimers, currentSlide?.id]);

  useEffect(() => {
    localStorage.setItem(PRESENTATION_COLOR_PREFERENCES_KEY, JSON.stringify(colorPreferences));
  }, [colorPreferences]);

  useEffect(() => {
    localStorage.setItem(fontSizePreferencesKey(preferenceOwnerId), String(presentationFontSize));
  }, [preferenceOwnerId, presentationFontSize]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest("[data-presentation-popup-root]")) {
        setSidePanel(null);
        setPresetMenuToolId(null);
        setEraserSizeMenuOpen(false);
        setClearConfirmOpen(false);
        setClearUndoMenuOpen(false);
        setColorSettingsOpen(false);
      }
      if (!(target instanceof Element) || !target.closest("[data-presentation-page-picker]")) {
        setPagePickerOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => document.removeEventListener("pointerdown", handlePointerDown, true);
  }, []);

  useEffect(() => {
    if (!pagePickerOpen) return;
    const frame = window.requestAnimationFrame(() => {
      activePageButtonRef.current?.scrollIntoView?.({ block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [currentIndex, pagePickerOpen]);

  useEffect(() => {
    setQuestionVisibility({ ...DEFAULT_PRESENTATION_QUESTION_VISIBILITY });
    setSidePanel(null);
    setSelectedElementId(null);
    setMathLabToolsAvailable(false);
    setPresetMenuToolId(null);
    setEraserSizeMenuOpen(false);
    setClearConfirmOpen(false);
    setClearUndoMenuOpen(false);
    setColorSettingsOpen(false);
    setPagePickerOpen(false);
  }, [currentIndex]);

  useEffect(() => {
    if (!boardsVisible || !currentSlide || boards.length > 0) return;
    const board = createBoardPage(currentSlide.id, 0);
    setBoards([board]);
    setActiveBoardId(board.id);
  }, [boards.length, boardsVisible, currentSlide, setActiveBoardId, setBoards]);

  const goPrev = useCallback(() => {
    if (currentSlide && currentAnimationProgress > minimumAnimationProgress) {
      setAnimationProgress((current) => ({
        ...current,
        [currentSlide.id]: currentAnimationProgress - 1,
      }));
      return;
    }
    setCurrentIndex((index) => Math.max(0, index - 1));
  }, [currentAnimationProgress, currentSlide, minimumAnimationProgress]);

  const goNext = useCallback(() => {
    if (currentSlide && currentAnimationProgress < currentAnimationSteps.length) {
      setAnimationProgress((current) => ({
        ...current,
        [currentSlide.id]: currentAnimationProgress + 1,
      }));
      return;
    }
    if (allowBlankPageCreation && currentIndex >= presentationSlides.length - 1) {
      const nextIndex = presentationSlides.length;
      setAppendedBlankSlides((current) => [
        ...current,
        createBlankPresentationSlide(slides.length + current.length),
      ]);
      setCurrentIndex(nextIndex);
      return;
    }
    setCurrentIndex((index) => Math.min(presentationSlides.length - 1, index + 1));
  }, [
    allowBlankPageCreation,
    currentAnimationProgress,
    currentAnimationSteps.length,
    currentIndex,
    currentSlide,
    presentationSlides.length,
    slides.length,
  ]);

  const goToPage = useCallback((index: number) => {
    setCurrentIndex(clamp(index, 0, Math.max(0, presentationSlides.length - 1)));
    setPagePickerOpen(false);
  }, [presentationSlides.length]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName)) {
        return;
      }
      if (event.key === "Escape") {
        if (linkedBoardIndex !== null) {
          setLinkedBoardIndex(null);
        } else if (boardsVisible) {
          setBoardsVisible(false);
        } else if (sidePanel) {
          setSidePanel(null);
        } else if (!document.fullscreenElement) {
          onExit();
        }
        return;
      }
      if (event.key === "ArrowRight" || event.key === " " || event.key === "PageDown") {
        event.preventDefault();
        goNext();
      } else if (event.key === "ArrowLeft" || event.key === "PageUp") {
        event.preventDefault();
        goPrev();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [boardsVisible, goNext, goPrev, linkedBoardIndex, onExit, sidePanel]);

  const toggleQuestionContent = (section: keyof LessonQuestionContentVisibility) => {
    setQuestionVisibility((current) => ({ ...current, [section]: !current[section] }));
  };

  const updateVisibleElements = (nextVisibleElements: LessonSlideElement[]) => {
    if (!currentSlide) return;
    const changedById = new Map(nextVisibleElements.map((element) => [element.id, element]));
    setElementOverrides((current) => ({
      ...current,
      [currentSlide.id]: currentElements.map((element) => changedById.get(element.id) ?? element),
    }));
  };

  const updateMathLabElement = (element: LessonSlideMathLabElement) => {
    if (!currentSlide) return;
    setElementOverrides((current) => {
      const source = current[currentSlide.id] ?? currentElements;
      return { ...current, [currentSlide.id]: source.map((item) => item.id === element.id ? element : item) };
    });
  };

  const addMathLabExperiment = (dimension: MathLabDimension) => {
    if (!currentSlide) return;
    const experimentCount = currentElements.filter((element) => element.kind === "mathLab").length;
    const id = genId("math-lab-experiment");
    const element: LessonSlideMathLabElement = {
      id,
      kind: "mathLab",
      title: `${dimension.toUpperCase()} 数学实验 ${experimentCount + 1}`,
      content: serializeMathLabExperiment(createMathLabSnapshot({ tab: dimension })),
      x: 8 + (experimentCount % 2) * 46,
      y: 8 + (Math.floor(experimentCount / 2) % 2) * 46,
      width: 44,
      height: 44,
    };
    setElementOverrides((current) => {
      const source = current[currentSlide.id] ?? currentElements;
      return { ...current, [currentSlide.id]: [...source, element] };
    });
    setMathLabToolsAvailable(true);
    setSelectedElementId(id);
  };

  const updateQuestionPanelElement = useCallback((
    elementId: string,
    update: (element: LessonSlideTextElement) => LessonSlideTextElement,
  ) => {
    if (!currentSlide) return;
    setElementOverrides((current) => {
      const source = current[currentSlide.id] ?? getPresentationElements(currentSlide);
      return {
        ...current,
        [currentSlide.id]: source.map((element) => (
          element.id === elementId && isQuestionRevealElement(element)
            ? update(element)
            : element
        )),
      };
    });
  }, [currentSlide]);

  const startQuestionPanelInteraction = (
    event: ReactPointerEvent<HTMLElement>,
    element: LessonSlideTextElement,
    mode: QuestionPanelInteraction["mode"],
    resizeDirection?: QuestionPanelInteraction["resizeDirection"],
  ) => {
    if (mode === "move" && tool !== "select") return;
    event.preventDefault();
    event.stopPropagation();
    setSelectedElementId(element.id);
    questionPanelInteractionRef.current = {
      mode,
      element,
      resizeDirection,
      startX: event.clientX,
      startY: event.clientY,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const moveQuestionPanelInteraction = (event: ReactPointerEvent<HTMLElement>) => {
    const interaction = questionPanelInteractionRef.current;
    const surface = surfaceRef.current;
    if (!interaction || !surface) return;
    const rect = surface.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = ((event.clientX - interaction.startX) / rect.width) * 100;
    const dy = ((event.clientY - interaction.startY) / rect.height) * 100;

    updateQuestionPanelElement(interaction.element.id, (element) => {
      if (interaction.mode === "move") {
        return {
          ...element,
          x: Number(clamp(interaction.element.x + dx, 0, 100 - interaction.element.width).toFixed(4)),
          y: Number((interaction.element.y + dy).toFixed(4)),
        };
      }
      const direction = interaction.resizeDirection || "se";
      let x = interaction.element.x;
      let y = interaction.element.y;
      let width = interaction.element.width;
      let height = interaction.element.height;
      const right = interaction.element.x + interaction.element.width;
      const bottom = interaction.element.y + interaction.element.height;

      if (direction.includes("e")) {
        width = clamp(
          interaction.element.width + dx,
          QUESTION_PANEL_MIN_WIDTH,
          100 - interaction.element.x,
        );
      }
      if (direction.includes("w")) {
        x = clamp(
          interaction.element.x + dx,
          0,
          right - QUESTION_PANEL_MIN_WIDTH,
        );
        width = right - x;
      }
      if (direction.includes("s")) {
        height = clamp(
          interaction.element.height + dy,
          QUESTION_PANEL_MIN_HEIGHT,
          100 - interaction.element.y,
        );
      }
      if (direction.includes("n")) {
        y = clamp(
          interaction.element.y + dy,
          0,
          bottom - QUESTION_PANEL_MIN_HEIGHT,
        );
        height = bottom - y;
      }
      return {
        ...element,
        x: Number(x.toFixed(4)),
        y: Number(y.toFixed(4)),
        width: Number(width.toFixed(4)),
        height: Number(height.toFixed(4)),
      };
    });
  };

  const endQuestionPanelInteraction = (event: ReactPointerEvent<HTMLElement>) => {
    if (!questionPanelInteractionRef.current) return;
    questionPanelInteractionRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }
  };

  const setQuestionPanelStrokes = useCallback((section: QuestionRevealSection, strokes: DrawingStroke[]) => {
    setQuestionPanelStrokesBySlide((current) => ({
      ...current,
      [currentSlideStateKey]: {
        ...(current[currentSlideStateKey] || {}),
        [section]: strokes,
      },
    }));
  }, [currentSlideStateKey]);

  const scaleSelectedText = (factor: number) => {
    if (!selectedElementId || !currentSlide) return;
    setElementOverrides((current) => {
      const source = current[currentSlide.id] ?? getPresentationElements(currentSlide);
      return {
        ...current,
        [currentSlide.id]: source.map((element) => {
          if (element.id !== selectedElementId || element.kind !== "text") return element;
          const previousFontSize = element.fontSize || 24;
          const fontSize = Number(clamp(previousFontSize * factor, 12, 96).toFixed(2));
          const appliedFactor = fontSize / previousFontSize;
          const centerX = element.x + element.width / 2;
          const centerY = element.y + element.height / 2;
          const width = Number(clamp(element.width * appliedFactor, 6, 100).toFixed(4));
          const height = Number(clamp(element.height * appliedFactor, 6, 100).toFixed(4));
          return {
            ...element,
            fontSize,
            width,
            height,
            x: Number(clamp(centerX - width / 2, 0, 100 - width).toFixed(4)),
            y: Number(clamp(centerY - height / 2, 0, 100 - height).toFixed(4)),
          };
        }),
      };
    });
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await rootRef.current?.requestFullscreen();
      }
    } catch {
      // Browsers may reject fullscreen when the page is embedded; the presentation stays usable.
    }
  };

  const toggleSidePanel = (side: Side, tab: SideTab) => {
    setPresetMenuToolId(null);
    setEraserSizeMenuOpen(false);
    setClearConfirmOpen(false);
    setClearUndoMenuOpen(false);
    setColorSettingsOpen(false);
    setSidePanel((current) => (
      current?.side === side && current.tab === tab ? null : { side, tab }
    ));
  };

  const requestClearActiveSurface = () => {
    setPresetMenuToolId(null);
    setEraserSizeMenuOpen(false);
    setClearUndoMenuOpen(false);
    setColorSettingsOpen(false);
    setSidePanel(null);
    setClearConfirmOpen(true);
  };

  const confirmClearActiveSurface = () => {
    setClearConfirmOpen(false);
    if (activeSurfaceIsBoard && activeBoard && activeWritingArea) {
      setClearUndoSnapshot(activeWritingArea.strokes.length > 0
        ? {
            kind: "board",
            slideKey: currentSlideStateKey,
            boardId: activeBoard.id,
            writingAreaId: activeWritingArea.id,
            strokes: activeWritingArea.strokes,
          }
        : null);
      setBoards((current) => current.map((board) => (
        board.id === activeBoard.id
          ? {
              ...board,
              writingAreas: board.writingAreas.map((area) => (
                area.id === activeWritingArea.id
                  ? { ...area, strokes: [], clearToken: area.clearToken + 1 }
                  : area
              )),
            }
          : board
      )));
      return;
    }

    const hasQuestionPanelStrokes = Object.values(currentQuestionPanelStrokes)
      .some((strokes) => Boolean(strokes?.length));
    setClearUndoSnapshot(currentAnnotationStrokes.length > 0 || hasQuestionPanelStrokes
      ? {
          kind: "page",
          slideKey: annotationStateKey,
          annotationStrokes: currentAnnotationStrokes,
          questionPanelStrokes: currentQuestionPanelStrokes,
        }
      : null);
    setAnnotationStrokesBySlide((current) => ({ ...current, [annotationStateKey]: [] }));
    if (!activeStructureBoard) setQuestionPanelStrokesBySlide((current) => ({
      ...current,
      [currentSlideStateKey]: {},
    }));
    setMainClearToken((value) => value + 1);
  };

  const undoLastClear = () => {
    const snapshot = clearUndoSnapshot;
    if (!snapshot) return;

    if (snapshot.kind === "board") {
      if (
        !activeSurfaceIsBoard
        || snapshot.slideKey !== currentSlideStateKey
        || snapshot.boardId !== activeBoard?.id
        || snapshot.writingAreaId !== activeWritingArea?.id
      ) return;
      setBoards((current) => current.map((board) => (
        board.id === snapshot.boardId
          ? {
              ...board,
              writingAreas: board.writingAreas.map((area) => (
                area.id === snapshot.writingAreaId
                  ? { ...area, strokes: [...snapshot.strokes, ...area.strokes] }
                  : area
              )),
            }
          : board
      )));
      setClearUndoSnapshot(null);
      return;
    }

    if (activeSurfaceIsBoard || snapshot.slideKey !== annotationStateKey) return;
    setAnnotationStrokesBySlide((current) => ({
      ...current,
      [annotationStateKey]: [
        ...snapshot.annotationStrokes,
        ...(current[annotationStateKey] || []),
      ],
    }));
    if (!activeStructureBoard) setQuestionPanelStrokesBySlide((current) => {
      const currentPanels = current[currentSlideStateKey] || {};
      const restoredPanels: Partial<Record<QuestionRevealSection, DrawingStroke[]>> = { ...currentPanels };
      for (const section of ["answer", "analysis"] as const) {
        const clearedStrokes = snapshot.questionPanelStrokes[section] || [];
        const laterStrokes = currentPanels[section] || [];
        if (clearedStrokes.length > 0 || laterStrokes.length > 0) {
          restoredPanels[section] = [...clearedStrokes, ...laterStrokes];
        }
      }
      return { ...current, [currentSlideStateKey]: restoredPanels };
    });
    setClearUndoSnapshot(null);
  };

  const undoLastEraser = () => {
    if (activeSurfaceIsBoard && activeBoard && activeWritingArea) {
      const sequence = latestEraserSequence(activeWritingArea.strokes);
      if (sequence === null) return;
      setBoards((current) => current.map((board) => (
        board.id === activeBoard.id
          ? {
              ...board,
              writingAreas: board.writingAreas.map((area) => (
                area.id === activeWritingArea.id
                  ? { ...area, strokes: removeEraserStroke(area.strokes, sequence) }
                  : area
              )),
            }
          : board
      )));
      return;
    }

    let target: "annotation" | QuestionRevealSection = "annotation";
    let sequence = latestEraserSequence(currentAnnotationStrokes);
    for (const section of ["answer", "analysis"] as const) {
      const candidate = latestEraserSequence(currentQuestionPanelStrokes[section] || []);
      if (candidate !== null && (sequence === null || candidate > sequence)) {
        target = section;
        sequence = candidate;
      }
    }
    if (sequence === null) return;

    if (target === "annotation") {
      setAnnotationStrokesBySlide((current) => ({
        ...current,
        [annotationStateKey]: removeEraserStroke(current[annotationStateKey] || [], sequence),
      }));
      return;
    }
    setQuestionPanelStrokesBySlide((current) => ({
      ...current,
      [currentSlideStateKey]: {
        ...(current[currentSlideStateKey] || {}),
        [target]: removeEraserStroke(current[currentSlideStateKey]?.[target] || [], sequence),
      },
    }));
  };

  const addBoard = () => {
    const index = boards.length;
    const board = createBoardPage(currentSlideStateKey, index);
    setBoards((current) => [...current, board]);
    setActiveBoardId(board.id);
    setBoardsVisible(true);
  };

  const addWritingArea = (boardId: string) => {
    setBoards((current) => current.map((board) => {
      if (board.id !== boardId) return board;
      const index = board.writingAreas.length;
      const writingArea: BoardWritingArea = {
        id: `${board.id}-writing-area-${Date.now()}-${index}`,
        frameX: 0,
        frameY: 0,
        scale: BOARD_WRITING_AREA_MIN_SCALE,
        clearToken: 0,
        cancelDrawingToken: 0,
        strokes: [],
      };
      return {
        ...board,
        writingAreas: [...board.writingAreas, writingArea],
        activeWritingAreaId: writingArea.id,
      };
    }));
    setActiveBoardId(boardId);
    setBoardsVisible(true);
  };

  const toggleBoardFullscreen = (boardId: string) => {
    setBoards((current) => current.map((board) => {
      if (board.id !== boardId) return board;
      if (board.restoreBounds) {
        return {
          ...board,
          ...board.restoreBounds,
          restoreBounds: undefined,
        };
      }
      return {
        ...board,
        restoreBounds: {
          x: board.x,
          y: board.y,
          width: board.width,
          height: board.height,
        },
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        writingAreas: board.writingAreas.map((area) => ({
          ...area,
          frameX: 0,
          frameY: 0,
          scale: BOARD_WRITING_AREA_MIN_SCALE,
        })),
      };
    }));
    setActiveBoardId(boardId);
    setBoardsVisible(true);
  };

  const saveBoardScreenshots = async (board: BoardPage) => {
    const questionId = currentSlide?.questionId;
    if (!questionId) {
      toast.error("当前页面未关联题目，无法保存板书截图");
      return;
    }
    if (board.writingAreas.length === 0 || savingBoardId) return;

    setSavingBoardId(board.id);
    try {
      const boardImages: string[] = [];
      for (const [index, writingArea] of board.writingAreas.entries()) {
        const blob = await renderBoardWritingAreaScreenshot(
          board,
          writingArea,
          colorPreferences.boardBackgroundColor,
        );
        const uploaded = await uploadFile(new File(
          [blob],
          `板书-${questionId}-${index + 1}.png`,
          { type: "image/png" },
        ));
        boardImages.push(uploaded.url);
      }
      await questionService.updateQuestion(questionId, { boardImages });
      toast.success(`已保存 ${boardImages.length} 张板书截图`);
    } catch (error) {
      toast.error("板书截图保存失败", error instanceof Error ? error.message : undefined);
    } finally {
      setSavingBoardId(null);
    }
  };

  const selectWritingArea = (boardId: string, writingAreaId: string) => {
    setBoards((current) => current.map((board) => (
      board.id === boardId ? { ...board, activeWritingAreaId: writingAreaId } : board
    )));
    setActiveBoardId(boardId);
  };

  const openLinkedBoards = async () => {
    if (linkedBoardIndex !== null) {
      setLinkedBoardIndex(null);
      return;
    }
    setBoardsVisible(false);
    if (linkedBoards.length || !boardIds?.length || (!boardOwnerId && !deviceToken)) {
      setLinkedBoardIndex(0);
      return;
    }
    setLinkedBoardLoading(true);
    try {
      const items = deviceToken && classId && coursewareId
        ? await classroomDeviceService.getLinkedBoards(deviceToken, classId, coursewareId)
        : coursewareId
          ? await boardService.getLessonBoards(coursewareId)
          : await Promise.all(boardIds.map((id) => boardService.getBoard(id, boardOwnerId!)));
      const validItems = items.filter((item) => item.kind === "structure");
      setLinkedBoards(validItems);
      setLinkedBoardIndex(0);
    } catch (error) {
      toast.error("加载关联板书失败", error instanceof Error ? error.message : undefined);
      setLinkedBoardIndex(0);
    } finally {
      setLinkedBoardLoading(false);
    }
  };

  const changeLinkedBoard = (next: BoardDocument) => {
    if (linkedBoards.length) {
      setLinkedBoards((current) => current.map((board) => board.id === next.id ? next : board));
    } else {
      setDefaultBoard(next);
    }
  };
  const openFreeQuestion = (node: BoardNode) => {
    if (!node.freeQuestion) return;
    setAppendedBlankSlides((current) => [...current, {
      ...createBlankPresentationSlide(slides.length + current.length),
      type: "question", title: "题目", freeformLayout: false, questionSnapshot: node.freeQuestion,
    }]);
    setCurrentIndex(presentationSlides.length);
    setLinkedBoardIndex(null);
  };

  const renderMainWriting = (className: string) => (
    <WritableCanvas key={annotationStateKey} tool={tool} preset={selectedDrawingPreset}
      eraserWidth={eraserWidth} clearToken={mainClearToken} strokes={currentAnnotationStrokes}
      onStrokesChange={(strokes) => setAnnotationStrokesBySlide((current) => ({
        ...current, [annotationStateKey]: strokes,
      }))} ariaLabel="课件批注画布" className={className} />
  );

  const toggleBoards = () => {
    setLinkedBoardIndex(null);
    if (boards.length === 0) {
      addBoard();
      return;
    }
    setBoardsVisible((visible) => !visible);
  };

  const startBoardInteraction = (
    event: ReactPointerEvent<HTMLElement>,
    board: BoardPage,
    mode: BoardInteraction["mode"],
    options?: Pick<BoardInteraction, "writingAreaId" | "resizeDirection">,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setActiveBoardId(board.id);
    boardInteractionRef.current = {
      mode,
      boardId: board.id,
      writingAreaId: options?.writingAreaId,
      resizeDirection: options?.resizeDirection,
      startX: event.clientX,
      startY: event.clientY,
      board,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const writingAreaFrameBounds = (
    board: BoardPage,
    scale: number,
    surfaceRect: DOMRect,
  ) => {
    const visibleX = Math.min(
      board.width,
      (BOARD_WRITING_AREA_VISIBLE_MARGIN_PX / surfaceRect.width) * 100,
    );
    const visibleY = Math.min(
      board.height,
      (BOARD_WRITING_AREA_VISIBLE_MARGIN_PX / surfaceRect.height) * 100,
    );
    return {
      minX: visibleX - 100 * scale,
      maxX: board.width - visibleX,
      minY: visibleY - 100 * scale,
      maxY: board.height - visibleY,
    };
  };

  const scaleWritingAreaAtClientPoint = (
    boardId: string,
    writingAreaId: string,
    clientX: number,
    clientY: number,
    scaleFactor: number,
  ) => {
    const surface = surfaceRef.current;
    if (!surface || !Number.isFinite(scaleFactor) || scaleFactor <= 0) return;
    const rect = surface.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    setBoards((current) => current.map((board) => {
      if (board.id !== boardId) return board;
      const focalX = ((clientX - rect.left) / rect.width) * 100 - board.x;
      const focalY = ((clientY - rect.top) / rect.height) * 100 - board.y;
      return {
        ...board,
        writingAreas: board.writingAreas.map((area) => {
          if (area.id !== writingAreaId) return area;
          const nextScale = clamp(
            area.scale * scaleFactor,
            BOARD_WRITING_AREA_MIN_SCALE,
            BOARD_WRITING_AREA_MAX_SCALE,
          );
          if (Math.abs(nextScale - area.scale) < 0.0001) return area;
          const ratio = nextScale / area.scale;
          const bounds = writingAreaFrameBounds(board, nextScale, rect);
          return {
            ...area,
            scale: Number(nextScale.toFixed(4)),
            frameX: Number(clamp(
              focalX - (focalX - area.frameX) * ratio,
              bounds.minX,
              bounds.maxX,
            ).toFixed(4)),
            frameY: Number(clamp(
              focalY - (focalY - area.frameY) * ratio,
              bounds.minY,
              bounds.maxY,
            ).toFixed(4)),
          };
        }),
      };
    }));
  };

  const beginWritingAreaTouch = (
    event: ReactPointerEvent<HTMLElement>,
    board: BoardPage,
    writingArea: BoardWritingArea,
  ) => {
    if (event.pointerType !== "touch") return;
    boardTouchPointersRef.current.set(event.pointerId, {
      boardId: board.id,
      writingAreaId: writingArea.id,
      clientX: event.clientX,
      clientY: event.clientY,
    });
    const pointers = [...boardTouchPointersRef.current.values()].filter((pointer) => (
      pointer.boardId === board.id && pointer.writingAreaId === writingArea.id
    ));
    if (pointers.length < 2) return;

    const [first, second] = pointers;
    const startDistance = Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
    const surface = surfaceRef.current;
    if (!surface || startDistance <= 0) return;
    const rect = surface.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const centerClientX = (first.clientX + second.clientX) / 2;
    const centerClientY = (first.clientY + second.clientY) / 2;

    boardInteractionRef.current = null;
    setBoards((current) => current.map((currentBoard) => (
      currentBoard.id === board.id
        ? {
            ...currentBoard,
            writingAreas: currentBoard.writingAreas.map((area) => (
              area.id === writingArea.id
                ? { ...area, cancelDrawingToken: area.cancelDrawingToken + 1 }
                : area
            )),
          }
        : currentBoard
    )));
    boardPinchRef.current = {
      boardId: board.id,
      writingAreaId: writingArea.id,
      startDistance,
      startScale: writingArea.scale,
      startFrameX: writingArea.frameX,
      startFrameY: writingArea.frameY,
      startCenterX: ((centerClientX - rect.left) / rect.width) * 100 - board.x,
      startCenterY: ((centerClientY - rect.top) / rect.height) * 100 - board.y,
    };
    suppressBoardTouchDrawingRef.current = true;
    event.preventDefault();
    event.stopPropagation();
  };

  const moveWritingAreaTouch = (
    event: ReactPointerEvent<HTMLElement>,
    board: BoardPage,
    writingArea: BoardWritingArea,
  ) => {
    if (event.pointerType !== "touch") return;
    const tracked = boardTouchPointersRef.current.get(event.pointerId);
    if (tracked) {
      boardTouchPointersRef.current.set(event.pointerId, {
        ...tracked,
        clientX: event.clientX,
        clientY: event.clientY,
      });
    }
    const pinch = boardPinchRef.current;
    if (!pinch || pinch.boardId !== board.id || pinch.writingAreaId !== writingArea.id) {
      if (suppressBoardTouchDrawingRef.current) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }

    const pointers = [...boardTouchPointersRef.current.values()].filter((pointer) => (
      pointer.boardId === board.id && pointer.writingAreaId === writingArea.id
    ));
    if (pointers.length < 2) return;
    const [first, second] = pointers;
    const distance = Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
    const surface = surfaceRef.current;
    if (!surface || distance <= 0) return;
    const rect = surface.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nextScale = clamp(
      pinch.startScale * (distance / pinch.startDistance),
      BOARD_WRITING_AREA_MIN_SCALE,
      BOARD_WRITING_AREA_MAX_SCALE,
    );
    const centerClientX = (first.clientX + second.clientX) / 2;
    const centerClientY = (first.clientY + second.clientY) / 2;
    const centerX = ((centerClientX - rect.left) / rect.width) * 100 - board.x;
    const centerY = ((centerClientY - rect.top) / rect.height) * 100 - board.y;
    const contentX = (pinch.startCenterX - pinch.startFrameX) / pinch.startScale;
    const contentY = (pinch.startCenterY - pinch.startFrameY) / pinch.startScale;
    const bounds = writingAreaFrameBounds(board, nextScale, rect);
    const nextFrameX = clamp(centerX - contentX * nextScale, bounds.minX, bounds.maxX);
    const nextFrameY = clamp(centerY - contentY * nextScale, bounds.minY, bounds.maxY);

    setBoards((current) => current.map((currentBoard) => (
      currentBoard.id === board.id
        ? {
            ...currentBoard,
            writingAreas: currentBoard.writingAreas.map((area) => (
              area.id === writingArea.id
                ? {
                    ...area,
                    scale: Number(nextScale.toFixed(4)),
                    frameX: Number(nextFrameX.toFixed(4)),
                    frameY: Number(nextFrameY.toFixed(4)),
                  }
                : area
            )),
          }
        : currentBoard
    )));
    event.preventDefault();
    event.stopPropagation();
  };

  const endWritingAreaTouch = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType !== "touch") return;
    const wasSuppressing = suppressBoardTouchDrawingRef.current;
    boardTouchPointersRef.current.delete(event.pointerId);
    const pinch = boardPinchRef.current;
    if (pinch) {
      const remaining = [...boardTouchPointersRef.current.values()].filter((pointer) => (
        pointer.boardId === pinch.boardId && pointer.writingAreaId === pinch.writingAreaId
      ));
      if (remaining.length < 2) boardPinchRef.current = null;
    }
    if (boardTouchPointersRef.current.size === 0) {
      suppressBoardTouchDrawingRef.current = false;
    }
    if (wasSuppressing) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const moveBoardInteraction = (event: ReactPointerEvent<HTMLElement>) => {
    const interaction = boardInteractionRef.current;
    const surface = surfaceRef.current;
    if (!interaction || !surface) return;
    const rect = surface.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = ((event.clientX - interaction.startX) / rect.width) * 100;
    const dy = ((event.clientY - interaction.startY) / rect.height) * 100;
    setBoards((current) => current.map((board) => {
      if (board.id !== interaction.boardId) return board;
      if (interaction.mode === "move") {
        return {
          ...board,
          x: Number(clamp(
            interaction.board.x + dx,
            0,
            100 - interaction.board.width,
          ).toFixed(4)),
          y: Number(clamp(
            interaction.board.y + dy,
            0,
            100 - interaction.board.height,
          ).toFixed(4)),
        };
      }
      if (interaction.mode === "move-frame") {
        const sourceArea = interaction.board.writingAreas.find((area) => (
          area.id === interaction.writingAreaId
        ));
        if (!sourceArea || !interaction.writingAreaId) return board;
        const bounds = writingAreaFrameBounds(board, sourceArea.scale, rect);
        return {
          ...board,
          writingAreas: board.writingAreas.map((area) => (
            area.id === interaction.writingAreaId
              ? {
                  ...area,
                  frameX: Number(clamp(
                    sourceArea.frameX + dx,
                    bounds.minX,
                    bounds.maxX,
                  ).toFixed(4)),
                  frameY: Number(clamp(
                    sourceArea.frameY + dy,
                    bounds.minY,
                    bounds.maxY,
                  ).toFixed(4)),
                }
              : area
          )),
        };
      }

      const direction = interaction.resizeDirection || "se";
      let x = interaction.board.x;
      let y = interaction.board.y;
      let width = interaction.board.width;
      let height = interaction.board.height;
      const right = interaction.board.x + interaction.board.width;
      const bottom = interaction.board.y + interaction.board.height;

      if (direction.includes("e")) {
        width = clamp(interaction.board.width + dx, 28, 100 - interaction.board.x);
      }
      if (direction.includes("w")) {
        x = clamp(interaction.board.x + dx, 0, right - 28);
        width = right - x;
      }
      if (direction.includes("s")) {
        height = clamp(interaction.board.height + dy, 24, 100 - interaction.board.y);
      }
      if (direction.includes("n")) {
        y = clamp(interaction.board.y + dy, 0, bottom - 24);
        height = bottom - y;
      }
      return {
        ...board,
        x: Number(x.toFixed(4)),
        y: Number(y.toFixed(4)),
        width: Number(width.toFixed(4)),
        height: Number(height.toFixed(4)),
      };
    }));
  };

  const endBoardInteraction = (event: ReactPointerEvent<HTMLElement>) => {
    if (!boardInteractionRef.current) return;
    boardInteractionRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }
  };

  const renderPanelContent = (tab: SideTab) => {
    if (tab === "homework") return <HomeworkHistoryPanel records={homeworkRecords} students={students}
      followedStudentIds={followedStudentIds} highlightFollowed={highlightFollowedHomeworkStudents}
      ignoredStudentIds={ignoredStudentIds} />;
    if (tab === "display") {
      return (
        <div role="group" aria-label="显示内容开关" className="flex items-center gap-1 whitespace-nowrap">
          {questionContentControls.length === 0 ? (
            <span className="px-2 py-1 text-xs text-ink-400">当前页面没有可切换内容</span>
          ) : questionContentControls.map(({ key, label }) => {
            const visible = questionVisibility[key];
            return (
              <button
                key={key}
                type="button"
                aria-pressed={visible}
                onClick={() => toggleQuestionContent(key)}
                className={cn(
                  "flex h-8 items-center rounded-md border px-2.5 text-xs font-medium transition-colors",
                  visible
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : "border-ink-100 text-ink-700 hover:border-emerald-200",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      );
    }

    if (tab === "ask") {
      return (
        <div>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-ink-900">提问学生</h2>
            <button
              type="button"
              onClick={startStudentLottery}
              disabled={askableStudents.length === 0 || studentLottery?.phase === "rolling"}
              className="inline-flex h-8 flex-shrink-0 items-center gap-1 rounded-lg border border-gold-300 bg-gold-50 px-2.5 text-xs font-medium text-gold-800 transition-colors hover:bg-gold-100 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="摇人"
              title={askableStudents.length === 0
                ? "当前没有可参与摇人的学生"
                : presetAskableStudentIds.length === 0
                  ? "随机滚动 3–5 秒后，从当前班级可参与学生中抽取一人"
                  : "随机滚动 3–5 秒后，从当前页面可参与候选学生中抽取一人"}
            >
              <Dices className="h-3.5 w-3.5" />
              摇人
            </button>
          </div>
          <div className="mt-3 max-h-80 space-y-1.5 overflow-y-auto">
            {askableStudents.length === 0 ? (
              <div className="rounded-lg bg-mist px-3 py-5 text-center text-xs text-ink-400">暂无可参与摇人的学生</div>
            ) : orderedAskableStudents.map((student) => {
              const picked = pickedById.get(student.id);
              return (
                <div
                  key={student.id}
                  data-testid={`lottery-student-${student.id}`}
                  className={cn("rounded-lg", picked && "border border-gold-200 bg-gold-50/60")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toastRandom(student.name)}
                      className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-ink-800 hover:bg-gold-50"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold-100 text-xs font-semibold text-gold-700">
                        {student.name.slice(0, 1)}
                      </span>
                      <span className="truncate">{student.name}</span>
                    </button>
                    {picked && <span className="shrink-0 pr-2 text-[10px] text-gold-800">已摇到</span>}
                  </div>
                  {picked && (
                    <div role="group" aria-label={`${student.name}掌握情况`} className="flex gap-1 px-2 pb-2">
                      {STUDENT_MASTERY_OPTIONS.map(({ value, label }) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={picked.mastery === value}
                          onClick={() => markStudentMastery(student.id, value)}
                          className={cn(
                            "flex-1 rounded-md border px-1 py-1 text-xs transition-colors",
                            picked.mastery === value
                              ? "border-gold-400 bg-gold-400 font-semibold text-ink-900"
                              : "border-ink-100 bg-paper text-ink-600 hover:border-gold-300",
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <div>
        <h2 className="text-sm font-semibold text-ink-900">相关题</h2>
        <p className="mt-1 text-xs text-ink-400">查看当前题目预选的相关练习。</p>
        <div className="mt-3 max-h-96 space-y-2 overflow-y-auto">
          {relatedQuestions.length === 0 ? (
            <div className="rounded-lg bg-mist px-3 py-5 text-center text-xs text-ink-400">未预设相关题</div>
          ) : relatedQuestions.map((question) => (
            <article key={question.id} className="rounded-lg border border-ink-100 p-3">
              <div className="flex items-center gap-2 text-[10px]">
                <span className="rounded bg-teal-50 px-1.5 py-0.5 text-teal-700">
                  {questionTypeLabel[question.type] || question.type}
                </span>
                <span className="text-ink-400">难度 {question.difficulty}</span>
              </div>
              <div className="mt-2 line-clamp-4 text-xs leading-relaxed text-ink-800">{question.stem}</div>
              <div className="mt-2 text-[11px] text-emerald-700">答案：{question.answer}</div>
            </article>
          ))}
        </div>
      </div>
    );
  };

  const renderQuestionRevealPanel = (element: LessonSlideTextElement) => {
    const section = element.questionSection as QuestionRevealSection;
    const label = section === "answer" ? "答案" : "解析";
    const selected = tool === "select" && selectedElementId === element.id;
    const strokes = questionPanelStrokesBySlide[currentSlideStateKey]?.[section] || [];
    return (
      <div
        key={element.id}
        role="region"
        aria-label={`${label}浮层`}
        data-question-reveal-panel={section}
        className={cn(
          "absolute z-20 overflow-hidden rounded-xl border shadow-xl",
          section === "answer" ? "border-emerald-300" : "border-gold-300",
          selected && "ring-2 ring-gold-400 ring-offset-1",
          tool === "select" && "cursor-move",
        )}
        style={{
          left: `${element.x}%`,
          top: `${element.y}%`,
          width: `${element.width}%`,
          height: `${element.height}%`,
          backgroundColor: effectivePageBackgroundColor,
          color: effectiveTextColor,
        }}
        onPointerDown={(event) => startQuestionPanelInteraction(event, element, "move")}
        onPointerMove={moveQuestionPanelInteraction}
        onPointerUp={endQuestionPanelInteraction}
        onPointerCancel={endQuestionPanelInteraction}
      >
        <div
          className="h-full overflow-auto px-4 py-3"
          style={{
            fontSize: `${(element.fontSize || 18) * (presentationFontSize / DEFAULT_PRESENTATION_FONT_SIZE)}px`,
            fontFamily: element.fontFamily,
            fontWeight: element.fontWeight,
            fontStyle: element.fontStyle,
            textDecoration: element.textDecoration,
            textAlign: element.textAlign || "left",
          }}
        >
          <MathHtml className="leading-snug">{element.content || label}</MathHtml>
        </div>

        <WritableCanvas
          tool={tool}
          preset={selectedDrawingPreset}
          eraserWidth={eraserWidth}
          clearToken={mainClearToken}
          strokes={strokes}
          onStrokesChange={(nextStrokes) => setQuestionPanelStrokes(section, nextStrokes)}
          ariaLabel={`${label}书写画布`}
          className="z-10"
        />

        {RESIZE_HANDLES.map((handle) => {
          const verticalEdge = handle.direction === "e" || handle.direction === "w";
          const horizontalEdge = handle.direction === "n" || handle.direction === "s";
          return (
            <button
              key={handle.direction}
              type="button"
              aria-label={`调整${label}框${QUESTION_PANEL_RESIZE_LABELS[handle.direction]}`}
              data-question-panel-resize-handle={handle.direction}
              className={cn(
                "absolute z-30 touch-none border-0 bg-transparent p-0",
                handle.className,
              )}
              onPointerDown={(event) => startQuestionPanelInteraction(
                event,
                element,
                "resize",
                handle.direction,
              )}
              onPointerMove={moveQuestionPanelInteraction}
              onPointerUp={endQuestionPanelInteraction}
              onPointerCancel={endQuestionPanelInteraction}
            >
              {(verticalEdge || horizontalEdge) && (
                <span
                  className={cn(
                    "pointer-events-none absolute rounded-full",
                    verticalEdge && "bottom-3 top-3 w-0.5",
                    horizontalEdge && "left-3 right-3 h-0.5",
                    handle.direction === "w" && "left-0",
                    handle.direction === "e" && "right-0",
                    handle.direction === "n" && "top-0",
                    handle.direction === "s" && "bottom-0",
                    section === "answer" ? "bg-emerald-400/80" : "bg-gold-400/80",
                  )}
                />
              )}
            </button>
          );
        })}
      </div>
    );
  };

  const renderSideRail = (side: Side) => {
    const tabs: Array<{ id: SideTab; short: string; label: string; icon: typeof Eye }> = [
      ...(currentIndex === 0 ? [{ id: "homework" as const, short: "作", label: "作业记录", icon: ClipboardList }] : []),
      { id: "display", short: "答", label: "显示内容", icon: Eye },
      { id: "ask", short: "问", label: "提问学生", icon: Users },
      { id: "related", short: "题", label: "相关题", icon: Link2 },
    ];
    const activeTab = sidePanel?.side === side ? sidePanel.tab : null;
    return (
      <div
        data-presentation-side-controls={side}
        data-presentation-popup-root
        className={cn(
          "absolute bottom-[4.25rem] z-[90]",
          side === "left" ? "left-4" : "right-4",
        )}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="relative mb-1 flex w-9 flex-col gap-1 rounded-lg border border-white/30 bg-paper/95 p-1 shadow-xl">
          <button type="button" aria-label={`${side === "left" ? "左侧" : "右侧"}打开结构板书`}
            aria-pressed={linkedBoardIndex !== null} disabled={linkedBoardLoading}
            title={linkedBoardIndex !== null ? "隐藏结构板书" : "打开结构板书"}
            onClick={() => void openLinkedBoards()}
            className={cn("rounded-md px-2 py-1.5 text-sm font-bold",
              linkedBoardIndex !== null ? "bg-amber-300 text-ink-900" : "text-ink-700 hover:bg-amber-50")}>
            板
          </button>
          {linkedBoardIndex !== null && availableStructureBoards.length > 1 && (
            <select aria-label={`${side === "left" ? "左侧" : "右侧"}选择结构板书`}
              value={linkedBoardIndex} onChange={(event) => setLinkedBoardIndex(Number(event.target.value))}
              className={cn("absolute top-0 max-w-28 rounded border bg-paper px-1 py-1 text-xs", side === "left" ? "left-full ml-1" : "right-full mr-1")}>
              {availableStructureBoards.map((item, index) => <option key={item.id} value={index}>{item.title}</option>)}
            </select>
          )}
        </div>
        <div className="flex flex-col overflow-hidden rounded-xl border border-white/60 bg-paper/95 shadow-2xl backdrop-blur">
          {tabs.map(({ id, short, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-label={`${side === "left" ? "左侧" : "右侧"}${label}`}
                aria-pressed={active}
                onClick={() => toggleSidePanel(side, id)}
                className={cn(
                  "flex h-10 w-9 flex-col items-center justify-center gap-0.5 border-b border-ink-100 text-ink-600 transition-colors last:border-b-0",
                  active ? "bg-gold-400 text-ink-900" : "hover:bg-gold-50",
                )}
                title={label}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="text-[10px] font-semibold leading-3">{short}</span>
              </button>
            );
          })}
        </div>
        {activeTab && (
          <section
            className={cn(
              "absolute bottom-1/2 z-[100] translate-y-1/2 rounded-xl border border-ink-100 bg-paper text-ink-900 shadow-2xl",
              activeTab === "display" ? "w-max max-w-[calc(100vw-7rem)] p-2"
                : activeTab === "homework" ? "w-[min(36rem,calc(100vw-7rem))] p-4" : "w-72 p-4",
              side === "left" ? "left-full ml-2" : "right-full mr-2",
            )}
          >
            {renderPanelContent(activeTab)}
          </section>
        )}
      </div>
    );
  };

  const renderPageNavigation = (side: Side) => (
    <div
      className={cn(
        "absolute bottom-3 z-[90] flex items-center gap-1 rounded-xl border border-white/15 bg-ink-900/80 p-1 text-paper shadow-xl backdrop-blur",
        side === "left" ? "left-4" : "right-4",
      )}
      aria-label={`${side === "left" ? "左侧" : "右侧"}翻页控制`}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {side === "left" && (
        <button
          type="button"
          onClick={onExit}
          aria-label="左侧下课"
          className="flex h-8 items-center gap-1 rounded-lg bg-red-500/15 px-2.5 text-xs font-medium text-red-100 transition-colors hover:bg-red-500/30"
        >
          <LogOut className="h-3.5 w-3.5" />
          下课
        </button>
      )}
      {side === "left" && <div className="mx-0.5 h-5 w-px bg-white/15" aria-hidden="true" />}
      <button
        type="button"
        onClick={goPrev}
        disabled={currentIndex === 0 && currentAnimationProgress === 0}
        aria-label={`${side === "left" ? "左侧" : "右侧"}上一页`}
        title="上一页"
        className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      {side === "right" && (
        <div className="relative" data-presentation-page-picker>
          <button
            type="button"
            onClick={() => setPagePickerOpen((open) => !open)}
            aria-label={`当前第 ${currentIndex + 1} 页，选择页码`}
            aria-haspopup="listbox"
            aria-expanded={pagePickerOpen}
            title={`第 ${currentIndex + 1} 页，共 ${presentationSlides.length} 页`}
            className="flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-xs font-semibold tabular-nums transition-colors hover:bg-white/10"
          >
            {currentIndex + 1}
          </button>
          {pagePickerOpen && (
            <div
              role="listbox"
              aria-label="选择页码"
              className="absolute bottom-full left-1/2 mb-2 max-h-[26rem] w-14 -translate-x-1/2 touch-pan-y overflow-y-auto overscroll-contain rounded-xl border border-white/15 bg-ink-900/95 p-1 shadow-2xl backdrop-blur"
            >
              {presentationSlides.map((_, index) => {
                const page = index + 1;
                const active = index === currentIndex;
                return (
                  <button
                    key={page}
                    ref={active ? activePageButtonRef : undefined}
                    type="button"
                    role="option"
                    aria-selected={active}
                    aria-label={`第 ${page} 页`}
                    onClick={() => goToPage(index)}
                    className={cn(
                      "flex h-8 w-full shrink-0 items-center justify-center rounded-lg text-xs font-medium tabular-nums transition-colors",
                      active ? "bg-gold-400 text-ink-900" : "text-paper hover:bg-white/10",
                    )}
                  >
                    {page}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={goNext}
        disabled={!allowBlankPageCreation
          && currentIndex === presentationSlides.length - 1
          && currentAnimationProgress >= currentAnimationSteps.length}
        aria-label={`${side === "left" ? "左侧" : "右侧"}下一页`}
        title="下一页"
        className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
      {side === "right" && (
        <>
          <div className="mx-0.5 h-5 w-px bg-white/15" aria-hidden="true" />
          <button
            type="button"
            onClick={onExit}
            aria-label="右侧下课"
            className="flex h-8 items-center gap-1 rounded-lg bg-red-500/15 px-2.5 text-xs font-medium text-red-100 transition-colors hover:bg-red-500/30"
          >
            <LogOut className="h-3.5 w-3.5" />
            下课
          </button>
        </>
      )}
    </div>
  );

  const renderBoardSideControls = (board: BoardPage, label: string, side: Side) => (
    <div
      data-board-side-controls={side}
      className={cn(
        "pointer-events-auto absolute z-20 flex flex-col items-center gap-0.5 overflow-y-auto",
        side === "left" ? "left-1" : "right-1",
      )}
      style={boardSideControlsStyle(board)}
    >
      <button
        type="button"
        aria-label={`从${side === "left" ? "左侧" : "右侧"}${board.restoreBounds ? "退出全屏" : "全屏"}${label}`}
        onClick={() => toggleBoardFullscreen(board.id)}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-transparent text-ink-500 drop-shadow-sm transition-colors hover:bg-paper/60 hover:text-teal-700"
        title={board.restoreBounds ? "退出板书全屏" : "板书全屏"}
      >
        {board.restoreBounds
          ? <Minimize2 className="h-3.5 w-3.5" />
          : <Maximize2 className="h-3.5 w-3.5" />}
      </button>
      <button
        type="button"
        aria-label={`从${side === "left" ? "左侧" : "右侧"}截图${label}`}
        onClick={() => void saveBoardScreenshots(board)}
        disabled={!currentSlide?.questionId || savingBoardId === board.id}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-transparent text-ink-500 drop-shadow-sm transition-colors hover:bg-paper/60 hover:text-teal-700 disabled:cursor-not-allowed disabled:opacity-30"
        title={currentSlide?.questionId ? "截图并保存到题目板书" : "当前页面未关联题目"}
      >
        <Camera className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        aria-label={`从${side === "left" ? "左侧" : "右侧"}在${label}中新增书写区`}
        onClick={() => addWritingArea(board.id)}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-transparent text-ink-500 drop-shadow-sm transition-colors hover:bg-paper/60 hover:text-teal-700"
        title="新增书写区"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
      <div
        role="tablist"
        aria-label={`${label}${side === "left" ? "左侧" : "右侧"}书写区切换`}
        className="flex flex-col items-center gap-0.5"
      >
        {board.writingAreas.map((writingArea, writingAreaIndex) => {
          const selected = board.activeWritingAreaId === writingArea.id;
          return (
            <button
              key={writingArea.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-label={`从${side === "left" ? "左侧" : "右侧"}切换到${label}书写区 ${writingAreaIndex + 1}`}
              onClick={() => selectWritingArea(board.id, writingArea.id)}
              className={cn(
                "flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-transparent text-[10px] font-semibold drop-shadow-sm transition-colors",
                selected
                  ? "bg-ink-900/55 text-paper"
                  : "text-ink-600 hover:bg-paper/60 hover:text-ink-900",
              )}
            >
              {writingAreaIndex + 1}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div ref={rootRef} className="fixed inset-0 z-50 flex flex-col bg-ink-900">
      <div
        ref={surfaceRef}
        data-testid="presentation-surface"
        className="relative flex-1 overflow-hidden bg-ink-800"
      >
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="flex h-full w-full items-center justify-center">
            {displayedSlide?.type === "courseware" ? (
              <div
                data-testid="presentation-slide-page"
                className="h-full w-full overflow-hidden bg-paper"
                style={{ backgroundColor: effectivePageBackgroundColor }}
              >
                <CoursewareEmbed courseware={displayedSlide} title={displayedSlide.title} className="h-full min-h-0" backgroundColor={effectivePageBackgroundColor} />
              </div>
            ) : displayedSlide ? (
              <div data-testid="presentation-slide-page" className="relative flex h-full w-full">
                <div className={cn("relative min-w-0 flex-1", getLessonSlideQuestions(displayedSlide).length > 1 && "flex flex-col")}>
                <LessonSlideCanvas
                  key={displayedSlide.id}
                  elements={regularVisibleSlideElements}
                  editable={tool === "select"}
                  allowWebpageControls
                  showAnimationOrder={false}
                  animationMode="step"
                  inlineAnswerOrder={currentAnimationProgress > 0
                    ? currentAnimationSteps[currentAnimationProgress - 1]
                    : 0}
                  allowTextEditing={false}
                  mathLabPageDock
                  allowVerticalElementOverflow
                  enableScheduledMediaPlayback
                  selectedElementId={selectedElementId}
                  onSelectElement={setSelectedElementId}
                  onMathLabElementChange={updateMathLabElement}
                  onElementsChange={updateVisibleElements}
                  className={cn("w-full aspect-auto rounded-none shadow-none", getLessonSlideQuestions(displayedSlide).length > 1 ? "h-auto flex-1" : "h-full")}
                  canvasStyle={{ backgroundColor: effectivePageBackgroundColor }}
                  textColor={effectiveTextColor}
                  textBackgroundColor="transparent"
                  textFontSizeScale={presentationFontSize / DEFAULT_PRESENTATION_FONT_SIZE}
                >
                  {getLessonSlideQuestions(displayedSlide).length > 1
                    ? <LessonSlideContent slide={{ ...displayedSlide, freeformLayout: false }} questionVisibility={questionVisibility}
                      questionNumber={1 + presentationSlides.slice(0, currentIndex).reduce((count, slide) => count + getLessonSlideQuestions(slide).length, 0)} />
                    : <LessonSlideContent slide={displayedSlide} questionVisibility={questionVisibility} />}
                </LessonSlideCanvas>
                {questionRevealElements.map(renderQuestionRevealPanel)}
                </div>
                {!!getLessonSlideQuestions(displayedSlide).flatMap((item) => item.snapshot.demonstrations || []).length && (
                  <div className="relative z-20 h-full w-[45%] shrink-0 bg-paper p-2">
                    <QuestionDemonstrations key={displayedSlide.id} items={getLessonSlideQuestions(displayedSlide).flatMap((item) => item.snapshot.demonstrations || [])} />
                  </div>
                )}
              </div>
            ) : (
              <div className="text-sm text-ink-300">课件暂无页面</div>
            )}
          </div>
        </div>

        {activeStructureBoard && (
          <div className="absolute inset-0 z-[15]" data-testid="linked-board-page">
            <div key={activeStructureBoard.id} className="absolute inset-0 overflow-hidden"
              data-testid="structure-board-viewport">
              <BoardCanvas board={activeStructureBoard} classroom selectionMode={tool === "select"}
                coordinateGrid pan={structurePan} onPanChange={setStructurePan}
                onChange={changeLinkedBoard} onOpenFreeQuestion={openFreeQuestion} className="rounded-none"
                renderBackgroundWriting={() => <div className="pointer-events-none absolute inset-0 z-[15]">
                  {renderMainWriting("z-[15]")}
                </div>}
                renderFreeWriting={(node) => {
                  const key = `${activeStructureBoard.id}:${node.id}`;
                  return <WritableCanvas tool={tool} preset={selectedDrawingPreset} eraserWidth={eraserWidth}
                    clearToken={0} strokes={freeNodeStrokes[key] || []} ariaLabel={`自由节点书写 ${node.label}`}
                    coordinateWidth={FREE_NODE_MAX_WIDTH} coordinateHeight={FREE_NODE_MAX_HEIGHT}
                    horizontalOffset={-(node.freeContentOffsetX || 0) / FREE_NODE_MAX_WIDTH}
                    verticalOffset={-(node.freeContentOffsetY || 0) / FREE_NODE_MAX_HEIGHT}
                    onStrokesChange={(strokes) => setFreeNodeStrokes((current) => ({ ...current, [key]: strokes }))} />;
                }} />
            </div>
            <button type="button" onClick={() => changeLinkedBoard(addFreeBoardNode(activeStructureBoard))}
              className="absolute bottom-3 left-[13rem] z-30 rounded border border-ink-200 bg-paper px-3 py-2 text-sm shadow-sm">添加自由节点</button>
          </div>
        )}

        {linkedBoardIndex === null && renderMainWriting("z-10")}

        {!hasMathLabElement && <div className="pointer-events-auto absolute left-1 top-1/2 z-[95] -translate-y-1/2">
          <MathLabEmbedDock showModels={mathCourseware} solidDisplays={[]} activeDisplayId={null}
            onAddExperiment={addMathLabExperiment}
            onSelectSolidDisplay={() => undefined} />
        </div>}
        {hasMathLabElement && (
          <MathLabEmbedDock showModels={mathCourseware} solidDisplays={solidDisplays}
            activeDisplayId={solidDisplays.some((item) => item.id === selectedElementId) ? selectedElementId : null}
            onAddExperiment={addMathLabExperiment}
            onSelectSolidDisplay={(id) => { setSelectedElementId(id); useMathLabEmbedStore.getState().selectSession(id); }} />
        )}

        {renderSideRail("left")}
        {renderSideRail("right")}
        {renderPageNavigation("left")}
        {renderPageNavigation("right")}

        {studentLottery && (
          <div
            className="pointer-events-none absolute inset-0 z-[120] flex items-center justify-center bg-black/15"
            data-testid="student-lottery-overlay"
            role="status"
            aria-live="assertive"
          >
            <div className={cn(
              "min-w-64 rounded-2xl border px-10 py-7 text-center shadow-2xl backdrop-blur-sm",
              studentLottery.phase === "winner"
                ? "border-gold-300 bg-gold-400 text-ink-950"
                : "border-white/70 bg-paper/95 text-ink-900",
            )}>
              <div className="text-xs font-medium tracking-[0.2em] opacity-60">
                {studentLottery.phase === "winner" ? "抽中学生" : "正在摇人"}
              </div>
              <div className="mt-2 font-serif text-4xl font-bold tracking-wide">{studentLottery.name}</div>
            </div>
          </div>
        )}

        {boards.map((board, index) => {
          const active = activeBoardId === board.id;
          const label = `板书 ${index + 1}`;
          return (
            <section
              key={board.id}
              role="region"
              aria-label={label}
              data-active={active}
              data-board-layer
              className={cn(
                "absolute rounded-xl border-2 bg-ink-700/30 shadow-2xl transition-[box-shadow,opacity]",
                active ? "border-gold-400 ring-2 ring-gold-300/60" : "border-ink-600",
                !boardsVisible && "invisible pointer-events-none opacity-0",
              )}
              style={{
                left: `${board.x}%`,
                top: `${board.y}%`,
                width: `${board.width}%`,
                height: `${board.height}%`,
                zIndex: active ? 60 : 26 + index,
              }}
              onPointerDown={() => setActiveBoardId(board.id)}
            >
              <div className="absolute inset-0 overflow-hidden rounded-[10px]">
                {board.writingAreas.map((writingArea, writingAreaIndex) => {
                  const activeWritingArea = board.activeWritingAreaId === writingArea.id;
                  return (
                    <div
                      key={writingArea.id}
                      data-board-writing-frame
                      data-writing-area-index={writingAreaIndex + 1}
                      data-active={activeWritingArea}
                      data-draggable={activeWritingArea && tool === "select"}
                      data-board-writing-scale={writingArea.scale}
                      className={cn(
                        "absolute touch-none overflow-hidden border border-ink-300/70 shadow-inner",
                        activeWritingArea ? "visible" : "invisible pointer-events-none",
                        activeWritingArea && tool === "select" && "cursor-move",
                      )}
                      style={{
                        ...boardBackgroundStyle(colorPreferences.boardBackgroundColor),
                        left: `${(writingArea.frameX / board.width) * 100}%`,
                        top: `${(writingArea.frameY / board.height) * 100}%`,
                        width: `${10000 / board.width}%`,
                        height: `${10000 / board.height}%`,
                        transform: `scale(${writingArea.scale})`,
                        transformOrigin: "top left",
                      }}
                      onWheel={(event) => {
                        if (!activeWritingArea) return;
                        event.preventDefault();
                        event.stopPropagation();
                        setActiveBoardId(board.id);
                        scaleWritingAreaAtClientPoint(
                          board.id,
                          writingArea.id,
                          event.clientX,
                          event.clientY,
                          Math.exp(-event.deltaY * BOARD_WRITING_AREA_WHEEL_ZOOM_SPEED),
                        );
                      }}
                      onPointerDownCapture={(event) => beginWritingAreaTouch(event, board, writingArea)}
                      onPointerMoveCapture={(event) => moveWritingAreaTouch(event, board, writingArea)}
                      onPointerUpCapture={endWritingAreaTouch}
                      onPointerCancelCapture={endWritingAreaTouch}
                      onPointerDown={(event) => {
                        if (activeWritingArea && tool === "select") {
                          startBoardInteraction(event, board, "move-frame", {
                            writingAreaId: writingArea.id,
                          });
                        }
                      }}
                      onPointerMove={moveBoardInteraction}
                      onPointerUp={endBoardInteraction}
                      onPointerCancel={endBoardInteraction}
                    >
                      <div
                        data-board-divider="center"
                        className="pointer-events-none absolute bottom-0 left-1/2 top-0 z-[1] w-px -translate-x-1/2 bg-red-600/20"
                        aria-hidden="true"
                      />
                      <WritableCanvas
                        tool={boardsVisible && active && activeWritingArea ? tool : "none"}
                        preset={selectedDrawingPreset}
                        eraserWidth={eraserWidth}
                        clearToken={writingArea.clearToken}
                        cancelToken={writingArea.cancelDrawingToken}
                        strokes={writingArea.strokes}
                        onStrokesChange={(strokes) => setBoards((current) => current.map((currentBoard) => (
                          currentBoard.id === board.id
                            ? {
                                ...currentBoard,
                                writingAreas: currentBoard.writingAreas.map((area) => (
                                  area.id === writingArea.id ? { ...area, strokes } : area
                                )),
                              }
                            : currentBoard
                        )))}
                        ariaLabel={`${label}书写区 ${writingAreaIndex + 1}`}
                        className="z-10"
                      />
                    </div>
                  );
                })}

                {!board.restoreBounds && (
                  <div className="pointer-events-none absolute left-10 top-3 z-20">
                    <button
                      type="button"
                      aria-label={`移动${label}`}
                      className="pointer-events-auto flex h-8 w-8 shrink-0 cursor-move items-center justify-center rounded-lg bg-ink-900/50 text-paper shadow hover:bg-ink-900/80"
                      onPointerDown={(event) => startBoardInteraction(event, board, "move")}
                      onPointerMove={moveBoardInteraction}
                      onPointerUp={endBoardInteraction}
                      onPointerCancel={endBoardInteraction}
                    >
                      <Move className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

              </div>

              {renderBoardSideControls(board, label, "left")}
              {renderBoardSideControls(board, label, "right")}

              {!board.restoreBounds && RESIZE_HANDLES.map((handle) => (
                <button
                  key={handle.direction}
                  type="button"
                  aria-label={`从${handle.label}调整${label}大小`}
                  data-board-resize-handle={handle.direction}
                  className={cn(
                    "absolute z-30 touch-none border-0 bg-transparent p-0",
                    handle.className,
                  )}
                  onPointerDown={(event) => startBoardInteraction(event, board, "resize", {
                    resizeDirection: handle.direction,
                  })}
                  onPointerMove={moveBoardInteraction}
                  onPointerUp={endBoardInteraction}
                  onPointerCancel={endBoardInteraction}
                >
                  {handle.corner && (
                    <span
                      data-board-resize-arrow={handle.direction}
                      className="pointer-events-none absolute left-1/2 top-1/2 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md border border-white/80 bg-ink-900/80 text-gold-300 shadow-md backdrop-blur-sm"
                      aria-hidden="true"
                    >
                      {handle.direction === "ne" || handle.direction === "sw"
                        ? <MoveDiagonal className="h-3.5 w-3.5" strokeWidth={2.5} />
                        : <MoveDiagonal2 className="h-3.5 w-3.5" strokeWidth={2.5} />}
                    </span>
                  )}
                </button>
              ))}
            </section>
          );
        })}

        <div
          className="absolute bottom-3 left-1/2 z-[90] flex -translate-x-1/2 items-end gap-1 rounded-xl border border-white/60 bg-paper/95 px-1.5 py-1.5 shadow-2xl backdrop-blur"
          onPointerDown={(event) => event.stopPropagation()}
          aria-label="书写工具"
        >
          <button
            type="button"
            aria-label="选择工具"
            aria-pressed={tool === "select"}
            onClick={() => {
              setTool(tool === "select" ? "none" : "select");
              setPresetMenuToolId(null);
            }}
            className={cn(
              "flex h-10 w-9 items-center justify-center rounded-lg transition-all",
              tool === "select"
                ? "bg-gold-100 text-ink-900 shadow ring-2 ring-gold-400"
                : "bg-mist text-ink-600 hover:bg-ink-100",
            )}
            title="选择并移动课件对象"
          >
            <MousePointer2 className="h-5 w-5" />
          </button>
          <div className="mx-0.5 h-7 w-px self-center bg-ink-200" />

          {drawingPresets.map((preset) => {
            const selected = tool === preset.id;
            return (
              <div key={preset.id} className="relative" data-presentation-popup-root>
                {presetMenuToolId === preset.id && (
                  <div className="absolute bottom-full left-1/2 mb-2 w-56 -translate-x-1/2 rounded-xl border border-ink-100 bg-paper p-3 shadow-2xl">
                    <div className="text-[10px] font-medium text-ink-400">颜色</div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {DRAWING_COLORS.map((color) => (
                        <button
                          key={color}
                          type="button"
                          aria-label={`${preset.label}改为${color}`}
                          className={cn(
                            "h-6 w-6 rounded-full border-2 shadow-sm",
                            preset.color === color ? "border-ink-900" : "border-ink-100",
                          )}
                          style={{ backgroundColor: color }}
                          onClick={() => {
                            setDrawingPresets((current) => current.map((item) => (
                              item.id === preset.id ? { ...item, color } : item
                            )));
                            setTool(preset.id);
                          }}
                        />
                      ))}
                    </div>
                    <div className="mt-3 flex items-center justify-between text-[10px] font-medium text-ink-400">
                      <span>粗细</span>
                      <span>{preset.width}px</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: preset.color }} />
                      <input
                        type="range"
                        aria-label={`${preset.label}粗细`}
                        min={DRAWING_WIDTH_RANGES[preset.kind].min}
                        max={DRAWING_WIDTH_RANGES[preset.kind].max}
                        step={1}
                        value={preset.width}
                        onChange={(event) => {
                          const width = Number(event.target.value);
                          setDrawingPresets((current) => current.map((item) => (
                            item.id === preset.id ? { ...item, width } : item
                          )));
                          setTool(preset.id);
                        }}
                        className="h-5 min-w-0 flex-1 cursor-pointer"
                      />
                      <span
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{
                          backgroundColor: preset.color,
                          opacity: preset.kind === "highlighter" ? 0.65 : 1,
                        }}
                      />
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  aria-label={preset.label}
                  aria-pressed={selected}
                  onClick={() => {
                    setTool(selected ? "none" : preset.id);
                    setPresetMenuToolId(null);
                    setEraserSizeMenuOpen(false);
                    setSidePanel(null);
                    setColorSettingsOpen(false);
                  }}
                  className={cn(
                    "relative flex h-10 w-9 items-center justify-center rounded-lg transition-all",
                    selected
                      ? "-translate-y-0.5 bg-gold-100 shadow ring-2 ring-gold-400"
                      : "bg-mist text-ink-600 hover:-translate-y-0.5 hover:bg-ink-100",
                  )}
                  title={`${preset.label} · ${preset.width}px`}
                >
                  <DrawingPresetGlyph preset={preset} />
                </button>
                {selected && (
                  <button
                    type="button"
                    aria-label={`设置${preset.label}`}
                    className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-ink-800 text-paper shadow"
                    onClick={(event) => {
                      event.stopPropagation();
                      setEraserSizeMenuOpen(false);
                      setSidePanel(null);
                      setColorSettingsOpen(false);
                      setPresetMenuToolId((current) => current === preset.id ? null : preset.id);
                    }}
                  >
                    <ChevronUp className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}

          <div className="mx-0.5 h-7 w-px self-center bg-ink-200" />
          <div className="relative" data-presentation-popup-root>
            {eraserSizeMenuOpen && (
              <div className="absolute bottom-full left-1/2 mb-2 w-44 -translate-x-1/2 rounded-xl border border-ink-100 bg-paper p-3 shadow-2xl">
                <button
                  type="button"
                  aria-label="撤销上次擦除"
                  disabled={!canUndoEraser}
                  onClick={undoLastEraser}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-ink-100 px-2 py-2 text-xs font-medium text-ink-700 transition-colors hover:border-gold-300 hover:bg-gold-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  撤销擦除
                </button>
                <div className="mt-3 text-[10px] font-medium text-ink-400">擦除范围</div>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {ERASER_WIDTHS.map((width) => (
                    <button
                      key={width}
                      type="button"
                      aria-label={`橡皮擦范围${width}`}
                      aria-pressed={eraserWidth === width}
                      onClick={() => {
                        setEraserWidth(width);
                        setTool("eraser");
                      }}
                      className={cn(
                        "flex h-10 items-center justify-center rounded-lg border",
                        eraserWidth === width
                          ? "border-gold-400 bg-gold-50"
                          : "border-ink-100 hover:border-gold-200",
                      )}
                    >
                      <span
                        className="block rounded-full bg-ink-500/80"
                        style={{ width: `${clamp(width / 2, 7, 24)}px`, height: `${clamp(width / 2, 7, 24)}px` }}
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button
              type="button"
              aria-label="橡皮擦"
              aria-pressed={tool === "eraser"}
              onClick={() => {
                setTool(tool === "eraser" ? "none" : "eraser");
                setPresetMenuToolId(null);
                setClearConfirmOpen(false);
                setClearUndoMenuOpen(false);
                setSidePanel(null);
                setColorSettingsOpen(false);
                if (tool === "eraser") setEraserSizeMenuOpen(false);
              }}
              className={cn(
                "flex h-10 w-9 items-center justify-center rounded-lg transition-all",
                tool === "eraser"
                  ? "bg-gold-100 text-ink-900 shadow ring-2 ring-gold-400"
                  : "bg-mist text-ink-600 hover:bg-ink-100",
              )}
              title={`橡皮擦 · ${eraserWidth}px`}
            >
              <Eraser className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="橡皮擦设置与撤销"
              aria-expanded={eraserSizeMenuOpen}
              className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-ink-800 text-paper shadow"
              onClick={(event) => {
                event.stopPropagation();
                setPresetMenuToolId(null);
                setClearConfirmOpen(false);
                setClearUndoMenuOpen(false);
                setSidePanel(null);
                setColorSettingsOpen(false);
                setEraserSizeMenuOpen((open) => !open);
              }}
              title="橡皮擦设置与撤销"
            >
              <ChevronUp className="h-3 w-3" />
            </button>
          </div>
          <div className="relative" data-presentation-popup-root>
            {clearConfirmOpen && (
              <div
                role="dialog"
                aria-label="确认清屏"
                className="absolute bottom-full left-1/2 mb-2 w-40 -translate-x-1/2 rounded-xl border border-red-100 bg-paper p-2.5 shadow-2xl"
              >
                <div className="text-xs font-medium text-ink-700">确认清空当前书写？</div>
                <div className="mt-2 flex gap-1.5">
                  <button
                    type="button"
                    aria-label="确认清屏"
                    onClick={confirmClearActiveSurface}
                    className="flex-1 rounded-lg bg-red-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                  >
                    确认清屏
                  </button>
                  <button
                    type="button"
                    aria-label="取消清屏"
                    onClick={() => setClearConfirmOpen(false)}
                    className="rounded-lg border border-ink-100 px-2 py-1.5 text-xs text-ink-600 hover:bg-mist"
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
            {clearUndoMenuOpen && (
              <div className="absolute bottom-full left-1/2 mb-2 w-40 -translate-x-1/2 rounded-xl border border-ink-100 bg-paper p-2.5 shadow-2xl">
                <button
                  type="button"
                  aria-label="撤销上次清屏"
                  disabled={!canUndoClear}
                  onClick={() => {
                    undoLastClear();
                    setClearUndoMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-ink-100 px-2 py-2 text-xs font-medium text-ink-700 transition-colors hover:border-gold-300 hover:bg-gold-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  撤销清屏
                </button>
              </div>
            )}
            <button
              type="button"
              aria-label={activeSurfaceIsBoard ? "清空当前板书" : "清空批注"}
              onClick={requestClearActiveSurface}
              className="flex h-10 w-9 flex-col items-center justify-center gap-0.5 rounded-lg bg-mist text-ink-500 transition-colors hover:bg-red-50 hover:text-red-600"
              title={activeSurfaceIsBoard ? "清空当前板书" : "清空批注"}
            >
              <Trash2 className="h-4 w-4" />
              <span className="text-[9px] leading-none">清屏</span>
            </button>
            <button
              type="button"
              aria-label="清屏操作"
              aria-expanded={clearUndoMenuOpen}
              className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-ink-800 text-paper shadow"
              onClick={(event) => {
                event.stopPropagation();
                setPresetMenuToolId(null);
                setEraserSizeMenuOpen(false);
                setClearConfirmOpen(false);
                setSidePanel(null);
                setColorSettingsOpen(false);
                setClearUndoMenuOpen((open) => !open);
              }}
              title="撤销上次清屏"
            >
              <ChevronUp className="h-3 w-3" />
            </button>
          </div>
          <button
            type="button"
            aria-label={boardsVisible ? "收起板书" : "打开板书"}
            aria-pressed={boardsVisible}
            onClick={toggleBoards}
            className={cn(
              "flex h-10 w-9 items-center justify-center rounded-lg transition-colors",
              boardsVisible
                ? "bg-teal-100 text-teal-800 ring-2 ring-teal-400"
                : "bg-mist text-ink-600 hover:bg-teal-50 hover:text-teal-700",
            )}
            title="板书"
          >
            <NotebookPen className="h-5 w-5" />
          </button>
          <div className="relative" data-presentation-popup-root>
            <button
              type="button"
              aria-label="页面与板书颜色设置"
              aria-expanded={colorSettingsOpen}
              onClick={() => {
                setPresetMenuToolId(null);
                setEraserSizeMenuOpen(false);
                setSidePanel(null);
                setColorSettingsOpen((open) => !open);
              }}
              className={cn(
                "relative flex h-10 w-9 items-center justify-center rounded-lg transition-colors",
                colorSettingsOpen
                  ? "bg-gold-100 text-ink-900 ring-2 ring-gold-400"
                  : "bg-mist text-ink-600 hover:bg-gold-50 hover:text-gold-700",
              )}
              title="页面、文字与板书颜色"
            >
              <Palette className="h-5 w-5" />
              <span
                className="absolute bottom-1 right-1 h-2.5 w-2.5 rounded-full border border-white shadow"
                style={{ backgroundColor: colorPreferences.pageBackgroundColor }}
                aria-hidden="true"
              />
            </button>

            {colorSettingsOpen && (
              <section
                role="dialog"
                aria-label="颜色设置"
                className="absolute bottom-full right-0 mb-2 w-72 rounded-xl border border-ink-100 bg-paper p-3 text-ink-900 shadow-2xl"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold">颜色设置</h2>
                    <p className="mt-0.5 text-[10px] leading-4 text-ink-400">统一调整课件页面、文字和板书书写区。</p>
                  </div>
                  <button
                    type="button"
                    aria-label="关闭颜色设置"
                    onClick={() => setColorSettingsOpen(false)}
                    className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-3 rounded-lg border border-ink-100 p-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="presentation-page-color" className="text-xs font-medium text-ink-700">页面颜色</label>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] uppercase text-ink-400">{colorPreferences.pageBackgroundColor}</span>
                      <input
                        id="presentation-page-color"
                        type="color"
                        aria-label="页面颜色"
                        value={colorPreferences.pageBackgroundColor}
                        onChange={(event) => setColorPreferences((current) => ({
                          ...current,
                          pageBackgroundColor: event.target.value,
                        }))}
                        className="h-7 w-9 cursor-pointer rounded border border-ink-100 bg-transparent p-0.5"
                      />
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {COLOR_PRESETS.map((color) => (
                      <button
                        key={`page-${color}`}
                        type="button"
                        aria-label={`页面颜色 ${color}`}
                        aria-pressed={colorPreferences.pageBackgroundColor === color}
                        onClick={() => setColorPreferences((current) => ({
                          ...current,
                          pageBackgroundColor: color,
                        }))}
                        className={cn(
                          "h-6 w-6 rounded-full border-2 shadow-sm",
                          colorPreferences.pageBackgroundColor === color ? "border-gold-500" : "border-paper",
                        )}
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                </div>

                <div className="mt-2 rounded-lg border border-ink-100 p-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-ink-700">文字颜色</div>
                      <div className="mt-0.5 text-[10px] text-ink-400">自动模式选择与页面反差更大的颜色。</div>
                    </div>
                    <span
                      className="h-5 w-5 flex-shrink-0 rounded-full border border-ink-100 shadow-sm"
                      style={{ backgroundColor: effectiveTextColor }}
                      aria-label={`当前文字颜色 ${effectiveTextColor}`}
                    />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-lg bg-mist p-1">
                    <button
                      type="button"
                      aria-label="文字颜色自动对比"
                      aria-pressed={colorPreferences.textColorMode === "auto"}
                      onClick={() => setColorPreferences((current) => ({ ...current, textColorMode: "auto" }))}
                      className={cn(
                        "h-7 rounded-md text-[11px] font-medium",
                        colorPreferences.textColorMode === "auto"
                          ? "bg-paper text-ink-900 shadow-sm"
                          : "text-ink-500 hover:text-ink-800",
                      )}
                    >
                      自动对比
                    </button>
                    <button
                      type="button"
                      aria-label="自定义文字颜色"
                      aria-pressed={colorPreferences.textColorMode === "custom"}
                      onClick={() => setColorPreferences((current) => ({ ...current, textColorMode: "custom" }))}
                      className={cn(
                        "h-7 rounded-md text-[11px] font-medium",
                        colorPreferences.textColorMode === "custom"
                          ? "bg-paper text-ink-900 shadow-sm"
                          : "text-ink-500 hover:text-ink-800",
                      )}
                    >
                      自定义
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <span className="font-mono text-[10px] uppercase text-ink-400">{effectiveTextColor}</span>
                    <input
                      type="color"
                      aria-label="文字颜色"
                      value={colorPreferences.textColor}
                      disabled={colorPreferences.textColorMode !== "custom"}
                      onChange={(event) => setColorPreferences((current) => ({
                        ...current,
                        textColorMode: "custom",
                        textColor: event.target.value,
                      }))}
                      className="h-7 w-9 cursor-pointer rounded border border-ink-100 bg-transparent p-0.5 disabled:cursor-not-allowed disabled:opacity-35"
                    />
                  </div>
                </div>

                <div className="mt-2 rounded-lg border border-ink-100 p-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="presentation-board-color" className="text-xs font-medium text-ink-700">板书书写区背景</label>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] uppercase text-ink-400">{colorPreferences.boardBackgroundColor}</span>
                      <input
                        id="presentation-board-color"
                        type="color"
                        aria-label="板书背景颜色"
                        value={colorPreferences.boardBackgroundColor}
                        onChange={(event) => setColorPreferences((current) => ({
                          ...current,
                          boardBackgroundColor: event.target.value,
                        }))}
                        className="h-7 w-9 cursor-pointer rounded border border-ink-100 bg-transparent p-0.5"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setColorPreferences(DEFAULT_COLOR_PREFERENCES)}
                  className="mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-[11px] text-ink-500 hover:bg-ink-100 hover:text-ink-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  恢复默认颜色
                </button>
              </section>
            )}
          </div>
          <label className="flex h-10 items-center gap-1 rounded-lg bg-mist px-1.5 text-ink-600" title="课件字号">
            <span className="text-[10px] font-medium text-ink-500">字号</span>
            <select
              aria-label="课件字号"
              value={presentationFontSize}
              onChange={(event) => setPresentationFontSize(Number(event.target.value))}
              className="h-7 w-14 cursor-pointer rounded-md border border-ink-200 bg-paper px-1 text-center text-xs font-semibold text-ink-800 outline-none focus:border-gold-400"
            >
              {PRESENTATION_FONT_SIZE_OPTIONS.map((fontSize) => (
                <option key={fontSize} value={fontSize}>{fontSize}</option>
              ))}
            </select>
          </label>
          <div
            aria-label="文本与全屏控制"
            className="absolute bottom-0 left-full ml-3 flex items-center gap-1 whitespace-nowrap rounded-xl border border-white/60 bg-paper/95 p-1.5 shadow-xl backdrop-blur"
          >
            <button
              type="button"
              aria-label="缩小所选文本"
              onClick={() => scaleSelectedText(0.9)}
              disabled={!selectedTextElement}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-700 hover:bg-ink-100 disabled:cursor-not-allowed disabled:opacity-30"
              title="缩小所选文本"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="放大所选文本"
              onClick={() => scaleSelectedText(1.1)}
              disabled={!selectedTextElement}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-700 hover:bg-ink-100 disabled:cursor-not-allowed disabled:opacity-30"
              title="放大所选文本"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <div className="mx-0.5 h-5 w-px bg-ink-200" />
            <button
              type="button"
              aria-label={isFullscreen ? "退出全屏" : "全屏"}
              onClick={() => void toggleFullscreen()}
              className="flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-ink-700 hover:bg-ink-100"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              {isFullscreen ? "退出全屏" : "全屏"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
