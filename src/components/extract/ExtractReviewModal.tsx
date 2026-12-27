import { renderGeographyChoiceGroups } from "@/lib/geography-question-markup";
import { isChemistryCompositeGroup, renumberChemistryGroupStem, renumberChemistryGroupField } from "@/lib/chemistry-paper-layout";
import { useCallback, useEffect, useRef, useState } from "react";
import "katex/dist/katex.min.css";
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Edit3,
  Save,
  X,
  ChevronUp,
  ChevronDown,
  Merge,
  Split,
  FileText,
  Ban,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input, Textarea, Select } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/ui";
import { useAuthStore } from "@/stores/auth";
import { useExtractConfigStore } from "@/stores/extractConfig";
import { extractService } from "@/services/extract";
import { questionService } from "@/services/question";
import { examPaperService } from "@/services/examPaper";
import { lectureService } from "@/services/lecture";
import { renderExtractText } from "@/lib/extract-text-renderer";
import { ensureFillBlankAnswerArea, restoreFillBlankAnswerArea } from "@/lib/fill-blank";
import { extractUnderlinedAnswers, recoverKnowledgeInlineAnswers } from "@/lib/lesson-inline-answers";
import { stripLeadingScoreLabels } from "@/lib/question-text-cleanup";
import {
  AUTO_QUESTION_CATEGORIES,
  REVIEW_QUESTION_CATEGORIES,
  detectQuestionCategories,
  filterReviewQuestionCategories,
} from "@/lib/question-category-detection";
import {
  parseDocumentBlocks,
  findMathQuestionNumberGaps,
  findMathQuestionNumberSequenceGaps,
  findSuspectedMathQuestionNumbers,
  reparseMathQuestionBlock,
  type DocumentBlock as DocBlock,
  type DocumentBlockType as BlockType,
} from "@/lib/document-block-parser";
import { extractStoredFile, uploadFile } from "@/services/api";
import { materialService } from "@/services/material";
import {
  officeMetafilePreviewClassName,
  useOfficeMetafileImages,
} from "@/hooks/useOfficeMetafileImages";
import type {
  ExamPaper,
  ExtractedDocumentBlock,
  ExtractedQuestionItem,
  Lecture,
  Material,
  Question,
  QuestionType,
  ResourceSemester,
} from "@/types";
import { includeCurrentQuestionType, useQuestionTypeOptions } from "@/hooks/useQuestionTypeOptions";
import { isChoiceQuestionType, normalizeQuestionTypeForSubject } from "@/lib/question-types";
import {
  chineseCategoriesForType,
  chineseSubtypeOptions,
  isChineseReadingType,
  replaceChineseSubtype,
} from "@/lib/chinese-paper-layout";
import { emphasizeEnglishQuestionHtml } from "@/lib/english-question-format";
import {
  QuestionDuplicateReviewModal,
  type QuestionDuplicateResolution,
} from "./QuestionDuplicateReviewModal";

interface ExtractReviewModalProps {
  open: boolean;
  onClose: () => void;
  resourceId: string;
  resourceType: "examPaper" | "lecture";
  resourceTitle: string;
  chapterIds: string[];
  knowledgePointIds: string[];
  grade: string;
  schoolYear: string;
  semester: ResourceSemester;
  questionSourceType?: string;
  questionCategory?: string;
  initialBlocks?: DocBlock[];
  extractionWarnings?: string[];
  mathTypeDetectedCount?: number;
  mathTypeFailedCount?: number;
  onConfirmed?: () => void;
}

type Phase = "extracting" | "review" | "confirming";
type SolutionField = "answer" | "analysis" | "summary" | "referenceTranslation";
type MergeTarget = "content" | "answer" | "analysis" | "summary" | "referenceTranslation";

interface DuplicateCheck {
  candidate: Question;
  similarity: number;
  incoming: Pick<
    ExtractedQuestionItem,
    "stem" | "options" | "answer" | "analysis" | "summary" | "referenceTranslation"
  >;
  resolution?: QuestionDuplicateResolution;
}

const baseSolutionFieldOptions: Array<{ value: SolutionField; label: string }> = [
  { value: "answer", label: "答案" },
  { value: "analysis", label: "解析" },
  { value: "summary", label: "总结" },
];

/** 语文文言文题额外提供“参考译文”字段（issue #1773）。 */
function solutionFieldOptions(subject?: string): Array<{ value: SolutionField; label: string }> {
  return subject?.trim() === "语文"
    ? [...baseSolutionFieldOptions, { value: "referenceTranslation", label: "参考译文" }]
    : baseSolutionFieldOptions;
}

const solutionFieldStyles: Record<SolutionField, {
  border: string;
  background: string;
  text: string;
}> = {
  answer: {
    border: "border-emerald-100",
    background: "bg-emerald-50/60",
    text: "text-emerald-700",
  },
  analysis: {
    border: "border-blue-100",
    background: "bg-blue-50/60",
    text: "text-blue-700",
  },
  summary: {
    border: "border-amber-100",
    background: "bg-amber-50/60",
    text: "text-amber-700",
  },
  referenceTranslation: {
    border: "border-violet-100",
    background: "bg-violet-50/60",
    text: "text-violet-700",
  },
};

const blockTypeLabel: Record<BlockType, string> = {
  documentTitle: "文档标题",
  documentInfo: "文档信息",
  groupTitle: "题型或项目名",
  question: "题目",
  knowledge: "知识块",
};

function withDetectedQuestionCategories(blocks: DocBlock[], subject?: string): DocBlock[] {
  return blocks.map((block) => {
    if (block.type !== "question") return block;
    // 地理、化学与语文使用学科专属的细分题型，不再叠加自动题类。
    if (["地理", "化学", "语文"].includes(subject?.trim() || "")) {
      return {
        ...block,
        suggestedCategories: [],
        categories: (block.categories || []).filter((category) => !AUTO_QUESTION_CATEGORIES.some((item) => item === category)),
      };
    }
    const suggestedCategories = filterReviewQuestionCategories(detectQuestionCategories(block, subject));
    return {
      ...block,
      suggestedCategories,
      categories: [
        ...new Set([...filterReviewQuestionCategories(block.categories), ...suggestedCategories]),
      ],
    };
  });
}

const GEOGRAPHY_SUBTYPES: Partial<Record<QuestionType, string[]>> = {
  single: ["单选题·1个小题", "单选题·2个小题", "单选题·3个小题", "单选题·4个及以上小题"],
  multiple: ["多选单题", "多选题组"],
  comprehensive: ["综合题·1问", "综合题·2问", "综合题·3问", "综合题·4问", "综合题·5问", "综合题·6问及以上"],
};

const optionLetter = (idx: number) => String.fromCharCode(65 + idx);

function parseConfirmedMathNumbers(input: string): number[] | null {
  const tokens = input.trim().split(/[,，、;；\s]+/).filter(Boolean);
  if (!tokens.length) return null;
  const numbers: number[] = [];
  for (const token of tokens) {
    const match = /^(\d{1,4})(?:[-—～~](\d{1,4}))?$/.exec(token);
    if (!match) return null;
    const start = Number(match[1]);
    const end = Number(match[2] || match[1]);
    if (start < 1 || end < start || end - start > 49) return null;
    for (let number = start; number <= end; number += 1) {
      if (numbers.length && number !== numbers[numbers.length - 1] + 1) return null;
      numbers.push(number);
    }
    if (numbers.length > 50) return null;
  }
  return numbers;
}

function genBlockId() {
  return `doc-block-${crypto.randomUUID()}`;
}

function blockTypeBadgeVariant(type: BlockType): "green" | "teal" | "ink" | "gold" | "default" {
  switch (type) {
    case "documentTitle":
      return "gold";
    case "documentInfo":
      return "default";
    case "groupTitle":
      return "ink";
    case "question":
      return "green";
    case "knowledge":
      return "teal";
  }
}

function blockBorderClass(type: BlockType): string {
  switch (type) {
    case "documentTitle":
      return "border-gold-200 hover:border-gold-300";
    case "documentInfo":
      return "border-slate-200 hover:border-slate-300";
    case "groupTitle":
      return "border-ink-200 hover:border-ink-300";
    case "question":
      return "border-emerald-200 hover:border-emerald-300";
    case "knowledge":
      return "border-teal-200 hover:border-teal-300";
  }
}

function blockBgClass(type: BlockType): string {
  switch (type) {
    case "documentTitle":
      return "bg-gold-50/50";
    case "documentInfo":
      return "bg-slate-50/50";
    case "groupTitle":
      return "bg-ink-50/50";
    case "question":
      return "bg-emerald-50/50";
    case "knowledge":
      return "bg-teal-50/50";
  }
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}...`;
}

/**
 * 获取选项的颜色（用于不同选项的色块显示）
 */
function getOptionColor(index: number): string {
  const colors = [
    "bg-blue-500",
    "bg-green-500",
    "bg-orange-500",
    "bg-purple-500",
    "bg-pink-500",
    "bg-cyan-500",
    "bg-red-500",
    "bg-teal-500",
  ];
  return colors[index % colors.length];
}

/**
 * 从文本中移除行首的关键字和编号（用于入库时过滤）
 */
function removeKeywords(text: string, keywords: string[], preserveNumberedLines = false): string {
  if (!text) return text;

  const numeralSource = "[\\d一二三四五六七八九十百零〇两]+";
  const explicitQuestionNumberPattern = new RegExp(
    `^[\\s]*第[\\s]*${numeralSource}[\\s]*题[\\s]*[:：、.．-]?[\\s]*`,
  );
  const keywordPatterns = [...new Set(keywords.map((keyword) => keyword.trim()).filter(Boolean))]
    .filter((keyword) => keyword !== "第")
    .sort((left, right) => right.length - left.length)
    .map((keyword) => {
      const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const selfDelimited = /[:：、.．-]$/.test(keyword) || /^[【［[].*[】］\]]$/.test(keyword);
      if (selfDelimited) {
        return new RegExp(`^[\\s]*${escaped}[\\s]*`);
      }
      return new RegExp(
        `^[\\s]*${escaped}(?:(?:[\\s]*题)?[\\s]*${numeralSource}[、．.）)]?[\\s]*[:：、.．-]?[\\s]*|[\\s]*题[\\s]*[:：、.．-]?[\\s]*|[\\s]*[:：、.．-][\\s]*|[\\s]+(?=\\S)|[\\s]*$)`,
      );
    });

  // 将文本按换行符分割，逐行处理
  const lines = text.split(/(\r?\n)/);

  const processedLines = lines.map((line) => {
    // 如果是换行符本身，直接返回
    if (line === "\n" || line === "\r\n") {
      return line;
    }

    let processedLine = line.replace(explicitQuestionNumberPattern, "");

    // 关键字只有在明显充当结构标签时才移除。比如“第一象限”中的“第一”
    // 属于正文，不能因为“第”配置成题目关键字就在入库时被删除。
    for (const keywordPattern of keywordPatterns) {
      if (!keywordPattern.test(processedLine)) continue;
      processedLine = processedLine.replace(keywordPattern, "");
      break;
    }

    // 移除行首的数字编号（如 "1."、"一、" 等）
    if (!preserveNumberedLines) {
      processedLine = processedLine.replace(/^[\d一二三四五六七八九十]+[、．.）),，。｡:：;；·•—–-]\s*/, "");
    }

    return processedLine;
  });

  // 合并处理后的行并去除首尾空白
  return processedLines.join("").trim();
}

function originalQuestionLabel(source: string, cleanedStem: string): string | undefined {
  const sourceFirstLine = source.trim().split(/\r?\n/, 1)[0]?.trim() || "";
  const stemFirstLine = cleanedStem.trim().split(/\r?\n/, 1)[0]?.trim() || "";
  if (!sourceFirstLine || !stemFirstLine || sourceFirstLine === stemFirstLine) return undefined;
  if (!sourceFirstLine.endsWith(stemFirstLine)) return undefined;
  return sourceFirstLine.slice(0, -stemFirstLine.length).trim() || undefined;
}

function normalizeQuestionField(text: string, missingMarkers: string[] = []): string {
  const normalized = text.trim();
  return normalized && !missingMarkers.includes(normalized) ? normalized : "略";
}

export function ExtractReviewModal({
  open,
  onClose,
  resourceId,
  resourceType,
  resourceTitle,
  chapterIds,
  knowledgePointIds,
  grade,
  schoolYear,
  semester,
  questionSourceType,
  questionCategory,
  initialBlocks,
  extractionWarnings,
  mathTypeDetectedCount,
  mathTypeFailedCount,
  onConfirmed,
}: ExtractReviewModalProps) {
  const previewRootRef = useRef<HTMLDivElement>(null);
  const sourceTextRef = useRef<string | null>(null);
  useOfficeMetafileImages(previewRootRef);
  const { teacher } = useAuthStore();
  const { options: questionTypeOptions, defaultType: defaultQuestionType } = useQuestionTypeOptions(teacher?.schoolId, teacher?.subject);
  const subject = teacher?.subject;
  const availableQuestionTypes = subject?.trim() === "化学"
    ? [{ value: "single" as const, label: "选择题" }, { value: "essay" as const, label: "非选择题" }]
    : subject?.trim() === "数学"
      ? questionTypeOptions.filter((option) => option.value !== "comprehensive")
      : questionTypeOptions;
  const subjectDefaultQuestionType = availableQuestionTypes[0]?.value
    || normalizeQuestionTypeForSubject(defaultQuestionType, subject);
  const extractConfig = useExtractConfigStore();
  const [phase, setPhase] = useState<Phase>(initialBlocks ? "review" : "extracting");
  const [progress, setProgress] = useState(initialBlocks ? 100 : 0);
  const [progressMsg, setProgressMsg] = useState(initialBlocks ? "拆解完成，等待审阅" : "正在初始化...");
  const [error, setError] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<DocBlock[]>(withDetectedQuestionCategories(initialBlocks || [], subject));
  const [audioMaterials, setAudioMaterials] = useState<Material[]>([]);
  const [audioAssignments, setAudioAssignments] = useState<Record<string, string[]>>({});
  const [uploadingAudio, setUploadingAudio] = useState(false);

  useEffect(() => {
    if (!open || subject?.trim() !== "英语" || !teacher?.id || !teacher.schoolId) return;
    let active = true;
    materialService.listMaterials({ teacherId: teacher.id, schoolId: teacher.schoolId })
      .then((items) => {
        if (active) setAudioMaterials(items.filter((item) => item.type === "audio"));
      })
      .catch((error) => {
        if (active) toast.error("加载听力音频素材失败", error instanceof Error ? error.message : undefined);
      });
    return () => { active = false; };
  }, [open, subject, teacher?.id, teacher?.schoolId]);

  const uploadListeningAudios = async (files: File[]) => {
    if (!teacher?.id || !teacher.schoolId || !files.length) return;
    if (files.some((file) => !/\.(mp3|wav)$/i.test(file.name))) {
      toast.warning("听力音频支持 MP3、WAV 格式");
      return;
    }
    setUploadingAudio(true);
    try {
      for (const file of files) {
        const uploaded = await uploadFile(file);
        const material = await materialService.createMaterial(teacher.id, teacher.schoolId, {
          title: file.name,
          description: `英语试卷听力音频：${resourceTitle}`,
          chapterIds,
          knowledgePointIds,
          grade,
          schoolYear,
          semester,
          type: "audio",
          content: file.name,
          fileName: file.name,
          fileUrl: uploaded.url,
          fileSize: uploaded.size,
          tags: ["英语听力"],
        });
        setAudioMaterials((current) => [material, ...current]);
      }
      toast.success("听力音频已加入素材库", "请在对应听力题中选择关联的音频");
    } catch (error) {
      toast.error("上传听力音频失败", error instanceof Error ? error.message : undefined);
    } finally {
      setUploadingAudio(false);
    }
  };

  const [mathNumberInput, setMathNumberInput] = useState("");
  const [mathConfirmedNumbers, setMathConfirmedNumbers] = useState<number[]>([]);
  const [acceptedMathGapSignature, setAcceptedMathGapSignature] = useState("");
  const [mathRepairError, setMathRepairError] = useState<string | null>(null);
  const [mathRepairing, setMathRepairing] = useState(false);
  const [mathTypeWarning, setMathTypeWarning] = useState<{ detected: number; failed: number } | null>(null);
  const mathGaps = subject?.trim() === "数学" && resourceType === "examPaper"
    ? findMathQuestionNumberSequenceGaps(blocks, mathConfirmedNumbers)
    : [];
  const mathMissing = [...new Set(mathGaps.flatMap((gap) => gap.missing))];
  const mathGapSignature = mathGaps.map((gap) => `${gap.previous}-${gap.next}`).join(",");
  const mathGapsUnconfirmed = mathGaps.length > 0 && acceptedMathGapSignature !== mathGapSignature;
  const [preservedScoreLabelBlockIds, setPreservedScoreLabelBlockIds] = useState<Set<string>>(new Set());
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [mergeTargets, setMergeTargets] = useState<Record<string, MergeTarget>>({});
  const [duplicateChecks, setDuplicateChecks] = useState<Record<string, DuplicateCheck>>({});
  const [repairingMathBlockId, setRepairingMathBlockId] = useState<string | null>(null);
  const [confirmedMathNumberInput, setConfirmedMathNumberInput] = useState("");
  const [confirmedMathIssueSignature, setConfirmedMathIssueSignature] = useState("");
  const [showKeywordConfig, setShowKeywordConfig] = useState(false);
  const [newKeywordValue, setNewKeywordValue] = useState("");
  const [activeKeywordTab, setActiveKeywordTab] = useState<"question" | "answerAnalysis" | "questionType" | "projectType">("question");
  const [selectedKeywordType, setSelectedKeywordType] = useState<"answer" | "analysis" | "summary">("answer");
  const [selectedQuestionType, setSelectedQuestionType] = useState<"single" | "multiple" | "fillblank" | "essay">("single");
  // 拖动弹窗状态 - 初始位置居右，靠近切块列表
  const [dragPosition, setDragPosition] = useState({ x: window.innerWidth - 350, y: 120 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

  const runExtraction = useCallback(async () => {
    const cancelled = false;

    setPhase("extracting");
    setProgress(0);
    setProgressMsg("正在初始化...");
    setError(null);
    sourceTextRef.current = null;
    setMathNumberInput("");
    setMathConfirmedNumbers([]);
    setAcceptedMathGapSignature("");
    setMathRepairError(null);
    setMathTypeWarning(null);
    setBlocks([]);
    setAudioAssignments({});
    setPreservedScoreLabelBlockIds(new Set());
    setEditingBlockId(null);
    setMergeTargets({});
    setDuplicateChecks({});
    setRepairingMathBlockId(null);
    setConfirmedMathIssueSignature("");

    if (!teacher) {
      setError("未获取到教师信息，请重新登录后再试");
      setPhase("review");
      return;
    }

    try {
      setProgress(10);
      setProgressMsg("正在获取文档信息...");

      let resource: Lecture | ExamPaper | null = null;
      if (resourceType === "lecture") {
        resource = await lectureService.getLecture(resourceId);
      } else {
        resource = await examPaperService.getPaper(resourceId);
      }

      if (!resource || !resource.originalFileUrl) {
        throw new Error("文档文件不存在");
      }

      setProgress(20);
      setProgressMsg("正在由服务端解析文档...");

      const fileName = resource.originalFileName || "";
      if (!/\.(docx|pdf|txt|md)$/i.test(fileName)) {
        throw new Error("暂不支持该格式文档的文档拆解");
      }

      const extracted = await extractStoredFile(resource.originalFileUrl, { textOnly: true });
      if (extracted.mathTypeFailedCount) {
        setMathTypeWarning({
          detected: extracted.mathTypeDetectedCount || extracted.mathTypeFailedCount,
          failed: extracted.mathTypeFailedCount,
        });
      }
      sourceTextRef.current = extracted.text;
      setProgress(60);
      setProgressMsg("正在分析文档结构...");
      let blocks: DocBlock[] = parseDocumentBlocks(extracted.text, { ...extractConfig, subject,
        chemistryComprehensiveSections: resourceType === "examPaper" && subject?.trim() === "化学",
      });

      if (blocks.length === 0) {
        blocks = parseDocumentBlocks("文档内容为空，请检查文档是否包含题目或知识块内容。", { ...extractConfig, subject });
      }

      setProgress(80);
      setProgressMsg("正在整理切块结果...");

      await new Promise((r) => setTimeout(r, 300));
      
      setProgress(100);
      setBlocks(withDetectedQuestionCategories(blocks, subject));
      setPhase("review");
    } catch (e) {
      if (cancelled) return;
      const message = e instanceof Error ? e.message : "文档拆解失败，请稍后重试";
      setError(message);
      setPhase("review");
    }
  }, [extractConfig, resourceId, resourceType, subject, teacher]);

  useEffect(() => {
    if (!open) return;
    if (initialBlocks) {
      setPhase("review");
      setProgress(100);
      setProgressMsg("拆解完成，等待审阅");
      setError(null);
      sourceTextRef.current = null;
      setMathConfirmedNumbers([]);
      setMathNumberInput("");
      setAcceptedMathGapSignature("");
      setMathRepairError(null);
      setBlocks(withDetectedQuestionCategories(initialBlocks.map((block) => (block.type === "question" && block.questionType
        ? { ...block, questionType: normalizeQuestionTypeForSubject(block.questionType, subject) }
        : block)), subject));
      setPreservedScoreLabelBlockIds(new Set());
      setEditingBlockId(null);
      setMergeTargets({});
      setDuplicateChecks({});
      setRepairingMathBlockId(null);
      setConfirmedMathIssueSignature("");
      return;
    }
    runExtraction();
  }, [initialBlocks, open, runExtraction, subject]);

  const repairMathNumbering = async () => {
    const values = mathNumberInput.trim() || mathMissing.join(",");
    const tokens = values.split(/[,，、\s]+/).filter(Boolean);
    const numbers = [...new Set(tokens.map(Number))];
    if (tokens.length === 0 || numbers.some((number) => !Number.isInteger(number) || number < 1 || number > 9999)) {
      setMathRepairError("请输入有效的缺失题号，用逗号分隔。");
      return;
    }
    if (numbers.some((number) => !mathMissing.includes(number))) {
      setMathRepairError("仅填写上方检测到的缺失题号。");
      return;
    }

    setMathRepairing(true);
    setMathRepairError(null);
    try {
      let source = sourceTextRef.current;
      if (source === null) {
        const resource = resourceType === "lecture"
          ? await lectureService.getLecture(resourceId)
          : await examPaperService.getPaper(resourceId);
        if (!resource?.originalFileUrl) throw new Error("无法获取原始文档，请检查文件是否仍然存在。");
        const extracted = await extractStoredFile(resource.originalFileUrl, { textOnly: true });
        source = extracted.text;
        sourceTextRef.current = source;
      }
      const confirmedNumbers = [...new Set([...mathConfirmedNumbers, ...numbers])];
      const reparsed = parseDocumentBlocks(source, {
        ...extractConfig,
        subject,
        confirmedMathQuestionNumbers: confirmedNumbers,
      });
      const remaining = new Set(findMathQuestionNumberSequenceGaps(reparsed, confirmedNumbers).flatMap((gap) => gap.missing));
      if (numbers.every((number) => remaining.has(number))) {
        throw new Error("原文中未找到可拆分的对应题号行。请在审阅区手动拆分或修改题号。");
      }

      // 匹配原样未变化的切块，以免重新拆分时丢失其他题目的审阅修改。
      const originalByContent = new Map(blocks.map((block) => [`${block.type}\0${block.content}`, block]));
      const updated = reparsed.map((block) => {
        const original = originalByContent.get(`${block.type}\0${block.content}`);
        return original ? { ...original, order: block.order } : block;
      });
      setBlocks(withDetectedQuestionCategories(updated, subject));
      setMathConfirmedNumbers(confirmedNumbers);
      setMathNumberInput("");
      setAcceptedMathGapSignature("");
      toast.success("题号重新识别完成", "请检查重新拆分的题目、答案和解析。");
    } catch (error) {
      setMathRepairError(error instanceof Error ? error.message : "重新拆解失败");
    } finally {
      setMathRepairing(false);
    }
  };

  // 拖动处理函数
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    setDragOffset({
      x: e.clientX - dragPosition.x,
      y: e.clientY - dragPosition.y,
    });
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;
      setDragPosition({
        x: Math.max(0, Math.min(window.innerWidth - 320, e.clientX - dragOffset.x)),
        y: Math.max(0, Math.min(window.innerHeight - 500, e.clientY - dragOffset.y)),
      });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    if (isDragging) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDragging, dragOffset]);

  const stats = (() => {
    let documentTitleCount = 0;
    let documentInfoCount = 0;
    let groupTitleCount = 0;
    let questionCount = 0;
    let knowledgeCount = 0;
    for (const b of blocks) {
      switch (b.type) {
        case "documentTitle":
          documentTitleCount++;
          break;
        case "documentInfo":
          documentInfoCount++;
          break;
        case "groupTitle":
          groupTitleCount++;
          break;
        case "question":
          questionCount++;
          break;
        case "knowledge":
          knowledgeCount++;
          break;
      }
    }
    return {
      total: blocks.length,
      documentTitle: documentTitleCount,
      documentInfo: documentInfoCount,
      groupTitle: groupTitleCount,
      question: questionCount,
      knowledge: knowledgeCount,
      toStore: questionCount + knowledgeCount,
    };
  })();

  const handleChangeBlockType = (id: string, type: BlockType) => {
    setBlocks((list) =>
      list.map((b) => {
        if (b.id !== id) return b;
        const updated: DocBlock = { ...b, type, status: "edited" };
        if (type === "question" && b.type !== "question") {
          updated.suggestedCategories = ["地理", "化学", "语文"].includes(subject?.trim() || "")
            ? [] : filterReviewQuestionCategories(detectQuestionCategories(updated, subject));
          updated.categories = [
            ...new Set([...filterReviewQuestionCategories(updated.categories), ...updated.suggestedCategories]),
          ];
        }
        if (type === "question" && !updated.questionType) {
          updated.questionType = subject?.trim() === "化学" ? "essay" : "single";
          updated.options = subject?.trim() === "化学" ? [] : ["", ""];
          updated.answer = "";
          updated.analysis = "";
          updated.difficulty = 3;
        }
        if (type === "knowledge" && b.type !== "knowledge") {
          const extracted = b.type === "question" && b.questionType === "short"
            ? recoverKnowledgeInlineAnswers(b.content, b.inlineAnswerSource, b.answer)
            : extractUnderlinedAnswers(b.content, true);
          updated.content = extracted.content;
          if (extracted.answers.length) {
            updated.inlineAnswers = extracted.answers;
            if (updated.answer?.trim() === extracted.answers.join("；")) updated.answer = "";
          }
        }
        if (type === "knowledge" && !updated.knowledgeTitle) {
          updated.knowledgeTitle = truncate(b.content, 20);
        }
        return updated;
      }),
    );
  };

  const handleEditBlock = (id: string) => {
    setEditingBlockId(editingBlockId === id ? null : id);
  };

  const updateBlockField = (id: string, field: Partial<DocBlock>) => {
    setBlocks((list) =>
      list.map((block) => {
        if (block.id !== id) return block;
        const updated: DocBlock = { ...block, ...field, status: "edited" };
        if (block.questionType === "short" && field.questionType && field.questionType !== "short") {
          if (block.fillBlankOriginalContent !== undefined) {
            updated.content = restoreFillBlankAnswerArea(
              block.content, block.fillBlankOriginalContent, block.answer,
            );
            updated.fillBlankOriginalContent = undefined;
          }
        }
        if (
          updated.type === "question"
          && updated.questionType === "short"
          && (field.questionType === "short" || field.answer !== undefined || (field.content !== undefined && /<u\b/i.test(field.content)))
        ) {
          const extracted = extractUnderlinedAnswers(updated.content);
          if (extracted.answers.length) {
            updated.inlineAnswerSource = updated.content;
            updated.content = extracted.content;
            if (!updated.answer?.trim()) updated.answer = extracted.answers.join("；");
          }
          const normalized = ensureFillBlankAnswerArea(updated.content, updated.answer);
          if (normalized !== updated.content) updated.fillBlankOriginalContent ??= updated.content;
          updated.content = normalized;
        }
        return updated;
      }),
    );
    if (field.content !== undefined) {
      setDuplicateChecks((current) => {
        if (!current[id]) return current;
        const next = { ...current };
        delete next[id];
        return next;
      });
    }
  };

  const convertSolutionField = (
    blockId: string,
    sourceField: SolutionField,
    targetField: SolutionField,
  ) => {
    if (sourceField === targetField) return;

    setBlocks((list) =>
      list.map((block) => {
        if (block.id !== blockId) return block;

        const sourceValue = block[sourceField] || "";
        const targetValue = block[targetField] || "";

        return {
          ...block,
          [sourceField]: targetValue,
          [targetField]: sourceValue,
          status: "edited",
        };
      }),
    );
  };

  const setScoreLabelCleanupEnabled = (id: string, enabled: boolean) => {
    setPreservedScoreLabelBlockIds((current) => {
      const next = new Set(current);
      if (enabled) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const updateOption = (blockId: string, idx: number, value: string) => {
    setBlocks((list) =>
      list.map((b) => {
        if (b.id !== blockId) return b;
        const options = [...(b.options || [])];
        options[idx] = value;
        return { ...b, options, status: "edited" };
      }),
    );
  };

  const addOption = (blockId: string) => {
    setBlocks((list) =>
      list.map((b) => {
        if (b.id !== blockId) return b;
        return { ...b, options: [...(b.options || []), ""], status: "edited" };
      }),
    );
  };

  const removeOption = (blockId: string, idx: number) => {
    setBlocks((list) =>
      list.map((b) => {
        if (b.id !== blockId) return b;
        return {
          ...b,
          options: (b.options || []).filter((_, i) => i !== idx),
          status: "edited",
        };
      }),
    );
  };

  const insertBlock = (afterId: string | null) => {
    const id = genBlockId();
    setBlocks((list) => {
      const index = afterId === null ? 0 : list.findIndex((block) => block.id === afterId) + 1;
      if (afterId !== null && index === 0) return list;
      const next = [...list];
      next.splice(index, 0, { id, type: "documentInfo", content: "", order: index, status: "new" });
      return next.map((block, order) => ({ ...block, order }));
    });
    setEditingBlockId(id);
  };

  const deleteBlock = (id: string) => {
    setBlocks((list) => list.filter((block) => block.id !== id).map((block, order) => ({ ...block, order })));
    setEditingBlockId((current) => current === id ? null : current);
    const withoutBlock = <T,>(current: Record<string, T>) => {
      const next = { ...current };
      delete next[id];
      return next;
    };
    setAudioAssignments(withoutBlock);
    setMergeTargets(withoutBlock);
    setDuplicateChecks(withoutBlock);
    setPreservedScoreLabelBlockIds((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    if (repairingMathBlockId === id) {
      setRepairingMathBlockId(null);
      setConfirmedMathNumberInput("");
    }
  };

  const renderInsertBlock = (afterId: string | null, label: string) => (
    <div className="flex items-center gap-2">
      <div className="h-px flex-1 bg-ink-100" />
      <Button type="button" size="icon" variant="outline" className="rounded-full"
        aria-label={label} title={label} disabled={phase === "confirming" || mathRepairing}
        onClick={() => insertBlock(afterId)}>
        <Plus className="h-4 w-4" />
      </Button>
      <div className="h-px flex-1 bg-ink-100" />
    </div>
  );

  const moveBlockUp = (id: string) => {
    const idx = blocks.findIndex((b) => b.id === id);
    if (idx <= 0) return;
    const newBlocks = [...blocks];
    [newBlocks[idx - 1], newBlocks[idx]] = [newBlocks[idx], newBlocks[idx - 1]];
    newBlocks[idx - 1].order = idx - 1;
    newBlocks[idx].order = idx;
    setBlocks(newBlocks);
  };

  const moveBlockDown = (id: string) => {
    const idx = blocks.findIndex((b) => b.id === id);
    if (idx < 0 || idx >= blocks.length - 1) return;
    const newBlocks = [...blocks];
    [newBlocks[idx], newBlocks[idx + 1]] = [newBlocks[idx + 1], newBlocks[idx]];
    newBlocks[idx].order = idx;
    newBlocks[idx + 1].order = idx + 1;
    setBlocks(newBlocks);
  };

  const mergeWithPrevious = (id: string, requestedTarget: MergeTarget = "content") => {
    const idx = blocks.findIndex((b) => b.id === id);
    if (idx <= 0) return;
    const prev = blocks[idx - 1];
    const curr = blocks[idx];
    const target = prev.type === "question" ? requestedTarget : "content";
    const append = (existing: string | undefined, incoming: string) =>
      [existing, incoming].filter(Boolean).join("\n\n");
    const merged: DocBlock = {
      ...prev,
      [target]: append(prev[target], curr.content),
      status: "edited",
    };
    if (curr.options) {
      merged.options = [...(prev.options || []), ...curr.options];
    }
    if (curr.answer) {
      merged.answer = target === "answer" ? append(merged.answer, curr.answer) : curr.answer;
    }
    if (curr.analysis) {
      merged.analysis = append(merged.analysis, curr.analysis);
    }
    if (curr.summary) {
      merged.summary = append(merged.summary, curr.summary);
    }
    if (curr.referenceTranslation) {
      merged.referenceTranslation = append(merged.referenceTranslation, curr.referenceTranslation);
    }
    const newBlocks = [...blocks];
    newBlocks[idx - 1] = merged;
    newBlocks.splice(idx, 1);
    newBlocks.forEach((b, i) => (b.order = i));
    setBlocks(newBlocks);
    setAudioAssignments((current) => {
      const { [id]: removed, ...rest } = current;
      return { ...rest, [prev.id]: [...new Set([...(current[prev.id] || []), ...(removed || [])])] };
    });
    if (editingBlockId === id) setEditingBlockId(prev.id);
  };

  const splitBlock = (id: string) => {
    const idx = blocks.findIndex((b) => b.id === id);
    if (idx < 0) return;
    const block = blocks[idx];
    const mid = Math.floor(block.content.length / 2);
    let splitIndex = block.content.indexOf("\n", mid);
    if (splitIndex === -1 || splitIndex < mid - 20) {
      splitIndex = mid;
    }
    const firstPart = block.content.slice(0, splitIndex).trim();
    const secondPart = block.content.slice(splitIndex).trim();
    if (!firstPart || !secondPart) {
      toast.warning("内容太短，无法拆分");
      return;
    }
    const newBlock1: DocBlock = {
      ...block,
      id: genBlockId(),
      content: firstPart,
      order: idx,
      status: "edited",
    };
    const newBlock2: DocBlock = {
      id: genBlockId(),
      type: "documentInfo",
      content: secondPart,
      order: idx + 1,
      status: "new",
    };
    const newBlocks = [...blocks];
    newBlocks.splice(idx, 1, newBlock1, newBlock2);
    newBlocks.forEach((b, i) => (b.order = i));
    setBlocks(newBlocks);
    setAudioAssignments((current) => {
      const { [id]: selected, ...rest } = current;
      return selected ? { ...rest, [newBlock1.id]: selected } : rest;
    });
  };

  const mathParseConfig = { ...extractConfig, subject };
  const mathNumberGaps = findMathQuestionNumberGaps(blocks, mathParseConfig);
  const suspectedMathNumbers = findSuspectedMathQuestionNumbers(blocks, mathParseConfig);
  const mathIssueSignature = [
    ...mathNumberGaps.map((gap) => gap.afterBlockId + ":" + gap.previousNumber + "-" + gap.nextNumber),
    ...suspectedMathNumbers.map((item) => item.blockId + ":" + item.number),
  ].join("|");
  const mathNumbersUnconfirmed = Boolean(mathIssueSignature && mathIssueSignature !== confirmedMathIssueSignature);

  const handleMathBlockRepair = (id: string) => {
    const numbers = parseConfirmedMathNumbers(confirmedMathNumberInput);
    if (!numbers) {
      toast.warning("请输入连续题号，例如 13,14 或 13-15");
      return;
    }
    const index = blocks.findIndex((block) => block.id === id);
    if (index < 0) return;
    const repaired = reparseMathQuestionBlock(blocks[index], mathParseConfig, numbers);
    if (!repaired) {
      toast.warning("未在当前切块中找到全部指定题号，请核对原文后修改编号");
      return;
    }
    const next = [...blocks];
    next.splice(index, 1, ...withDetectedQuestionCategories(repaired));
    next.forEach((block, order) => { block.order = order; });
    setBlocks(next);
    setDuplicateChecks({});
    setRepairingMathBlockId(null);
    setConfirmedMathNumberInput("");
    setConfirmedMathIssueSignature("");
    setEditingBlockId(null);
    toast.success("局部重拆完成", "已按第 " + numbers.join("、") + " 题重新拆解，请复核结果");
  };

  const handleConfirm = async (
    reviewResolutions?: Record<string, QuestionDuplicateResolution>,
  ) => {
    if (mathGapsUnconfirmed || mathNumbersUnconfirmed) {
      toast.warning("请先核对数学题号或补拆缺失题目");
      return;
    }
    if (!teacher) {
      toast.error("未获取到教师信息");
      return;
    }
    const questionBlocks = blocks.filter((b) => b.type === "question");
    const knowledgeBlocks = blocks.filter((b) => b.type === "knowledge");

    if (questionBlocks.length === 0 && knowledgeBlocks.length === 0) {
      toast.warning("没有可入库的题目或知识块");
      return;
    }

    for (const q of questionBlocks) {
      if (!q.content.trim()) {
        toast.warning("存在题干为空的题目");
        return;
      }
    }
    for (const k of knowledgeBlocks) {
      if (!k.content.trim()) {
        toast.warning("存在内容为空的知识块");
        return;
      }
    }

    setPhase("confirming");
    try {
      // 入库时过滤关键字
      const questionKeywords = [...extractConfig.questionKeywords];
      const answerKeywords = [...extractConfig.answerKeywords];
      const analysisKeywords = [...extractConfig.analysisKeywords];
      const summaryKeywords = [...extractConfig.summaryKeywords];

      // Source paper renders each section title separately. Keep its topic
      // within the bank question when the section is used independently.
      const chemistrySectionTitles = new Map<string, string>();
      if (subject?.trim() === "化学" && resourceType === "examPaper") {
        let sectionTitle = "";
        for (const block of blocks) {
          if (block.type === "groupTitle") {
            const match = /^[一二三四五六七八九十百]{1,4}\s*[、.．]\s*(.+)$/.exec(block.content.trim());
            sectionTitle = match && !/(?:非?选择题|填空题|判断题|综合题|解答题|计算题|证明题)/.test(match[1])
              ? match[1] : "";
          } else if (block.type === "question" && sectionTitle) {
            chemistrySectionTitles.set(block.id, sectionTitle);
          }
        }
      }

      const extractedQuestions = questionBlocks.map((b) => {
        const type = normalizeQuestionTypeForSubject(b.questionType || subjectDefaultQuestionType, subject);
        const answer = normalizeQuestionField(
          removeKeywords(b.answer || "", answerKeywords,
            isChemistryCompositeGroup(b.content, b.questionType || subjectDefaultQuestionType, subject)),
          ["待教师补充"],
        );
        const chemistryComposite = isChemistryCompositeGroup(b.content, type, subject);
        const keywordFilteredStem = removeKeywords(b.content, questionKeywords, chemistryComposite);
        const cleanedStem = preservedScoreLabelBlockIds.has(b.id)
          ? keywordFilteredStem
          : stripLeadingScoreLabels(keywordFilteredStem).text;
        const numberedStem = type === "short"
          ? ensureFillBlankAnswerArea(cleanedStem, answer)
          : chemistryComposite ? renumberChemistryGroupStem(cleanedStem, 1) : cleanedStem;
        const sectionTitle = chemistrySectionTitles.get(b.id);
        const stem = sectionTitle ? sectionTitle + "\n" + numberedStem : numberedStem;
        return {
          id: b.id,
          type,
          listeningAudios: type.startsWith("englishListening")
            ? (audioAssignments[b.id] || []).map((id) => audioMaterials.find((material) => material.id === id))
              .filter((material): material is Material => Boolean(material?.fileUrl))
              .map((material) => ({ materialId: material.id, title: material.title, fileUrl: material.fileUrl! }))
            : undefined,
          categories: subject?.trim() === "地理"
            ? (GEOGRAPHY_SUBTYPES[type]
              ? [(b.categories || []).find((category) => GEOGRAPHY_SUBTYPES[type]?.includes(category))
                || GEOGRAPHY_SUBTYPES[type]![0]]
              : [])

            : subject?.trim() === "语文"
              ? chineseCategoriesForType(type, b.categories)
              : filterReviewQuestionCategories(b.categories),
          stem,
          options: b.options?.map(opt => removeKeywords(opt, questionKeywords)),
          answer: chemistryComposite
            ? renumberChemistryGroupField(b.content, answer, 1) : answer,
          analysis: chemistryComposite
            ? renumberChemistryGroupField(b.content, normalizeQuestionField(
              removeKeywords(b.analysis || "", analysisKeywords, true), ["待教师补充解析"],
            ), 1)
            : normalizeQuestionField(removeKeywords(b.analysis || "", analysisKeywords), ["待教师补充解析"]),
          summary: normalizeQuestionField(removeKeywords(b.summary || "", summaryKeywords)),
          // 语文文言文题的参考译文；没有内容时不写入该字段。
          referenceTranslation: b.referenceTranslation?.trim() || undefined,
          difficulty: b.difficulty || 3,
          status: b.status as "new" | "duplicate" | "confirmed" | "edited",
          duplicateOf: b.duplicateOf as Question | undefined,
        };
      });

      if (extractedQuestions.some((question) => !question.stem.trim())) {
        toast.warning("过滤分值说明后存在题干为空的题目，请检查后重试");
        setPhase("review");
        return;
      }

      const candidateGroups = await questionService.findSimilarQuestionsBatch(
        extractedQuestions.map((item) => ({ stem: item.stem, options: item.options })), teacher.schoolId!,
      );
      const duplicateResults = extractedQuestions.map((item, index) => ({
        item,
        candidates: candidateGroups[index],
      }));
      const nextDuplicateChecks: Record<string, DuplicateCheck> = {};
      for (const { item, candidates } of duplicateResults) {
        const candidate = candidates[0];
        if (!candidate) continue;
        const previous = duplicateChecks[item.id];
        nextDuplicateChecks[item.id] = {
          candidate: candidate.question,
          similarity: candidate.similarity,
          incoming: item,
          resolution: reviewResolutions?.[item.id]
            || (previous?.candidate.id === candidate.question.id
              ? previous.resolution
              : undefined),
        };
      }
      setDuplicateChecks(nextDuplicateChecks);
      if (Object.values(nextDuplicateChecks).some((check) => !check.resolution)) {
        toast.warning("发现高度相似题目，请完成重题处理后再入库");
        setPhase("review");
        return;
      }

      const resolvedQuestions = extractedQuestions.map((item) => {
        const check = nextDuplicateChecks[item.id];
        if (!check) return item;
        if (check.resolution?.action === "merge") {
          return {
            ...item,
            status: "duplicate" as const,
            duplicateOf: undefined,
            duplicateAction: "merge" as const,
            duplicateTargetId: check.candidate.id,
            duplicateFields: check.resolution.fields,
          };
        }
        return {
          ...item,
          status: "confirmed" as const,
          duplicateOf: undefined,
          duplicateAction: check.resolution?.action === "similar" ? "similar" as const : "add" as const,
          duplicateTargetId: check.resolution?.action === "similar" ? check.candidate.id : undefined,
          duplicateFields: undefined,
        };
      });

      const extractedKnowledge = knowledgeBlocks.map((b) => ({
        id: b.id,
        title: b.knowledgeTitle || truncate(removeKeywords(b.content, questionKeywords), 20),
        // Materials have one content field: retain structured answers and tips on save.
        content: [
          removeKeywords(b.content, questionKeywords),
          ...(b.answer?.trim() ? [`【答案】\n${b.answer.trim()}`] : []),
          ...(b.analysis?.trim() ? [`【解析】\n${b.analysis.trim()}`] : []),
        ].join("\n"),
        inlineAnswers: b.inlineAnswers,
        status: b.status as "new" | "duplicate" | "confirmed" | "edited",
        duplicateOf: b.duplicateOf as Material | undefined,
      }));

      const extractedQuestionById = new Map(extractedQuestions.map((item) => [item.id, item]));
      const extractedKnowledgeById = new Map(extractedKnowledge.map((item) => [item.id, item]));
      const extractCopyBlocks: ExtractedDocumentBlock[] = blocks.map((block) => {
        if (block.type === "question") {
          const item = extractedQuestionById.get(block.id);
          const content = item?.type === "short"
            ? ensureFillBlankAnswerArea(block.content, item.answer)
            : block.content;
          const customLabel = item ? originalQuestionLabel(content, item.stem) : undefined;
          return {
            id: block.id,
            type: "question",
            content,
            ...(customLabel ? { customLabel } : {}),
            questionType: item?.type || block.questionType || subjectDefaultQuestionType,
          };
        }
        if (block.type === "knowledge") {
          const item = extractedKnowledgeById.get(block.id);
          return {
            id: block.id,
            type: "knowledge",
            title: item?.title || block.knowledgeTitle,
            content: item?.content || block.content,
            inlineAnswers: item?.inlineAnswers || block.inlineAnswers,
          };
        }
        return { id: block.id, type: block.type, content: block.content };
      });

      const { createdQuestions, mergedQuestions, createdMaterials } = await extractService.confirmExtract(
        teacher.id,
        teacher.schoolId!,
        { questions: resolvedQuestions, knowledgeBlocks: extractedKnowledge },
        chapterIds,
        knowledgePointIds,
        grade,
        schoolYear,
        semester,
        resourceId,
        questionSourceType,
        questionCategory,
        resourceType,
        extractCopyBlocks,
      );

      toast.success(
        "入库成功",
        `已新增 ${createdQuestions.length} 道题目、合并 ${mergedQuestions.length} 道重题、添加 ${createdMaterials.length} 个知识块`,
      );
      onConfirmed?.();
      onClose();
    } catch (e) {
      const message = e instanceof Error ? e.message : "未知错误";
      toast.error("入库失败", message);
    } finally {
      setPhase("review");
    }
  };

  const renderExtracting = () => (
    <div className="py-16 px-4">
      <div className="flex flex-col items-center gap-6 max-w-md mx-auto">
        <div className="w-20 h-20 rounded-full bg-gold-50 flex items-center justify-center">
          <Sparkles className="w-10 h-10 text-gold-500" />
        </div>
        <div className="text-center">
          <div className="font-serif text-xl font-semibold text-ink-900 mb-2">
            AI 拆解中
          </div>
          <div className="text-sm text-ink-500">{progressMsg}</div>
        </div>
        <div className="w-full">
          <div className="h-2.5 bg-mist rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-gold-400 via-gold-300 to-gold-500 transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="mt-2 text-right text-xs text-ink-400">{progress}%</div>
        </div>
        <div className="text-xs text-ink-400 text-center leading-relaxed">
          正在识别文档结构，自动切分为题目、知识块、标题等区域...
        </div>
      </div>
    </div>
  );

  // 收集所有关键字用于高亮
  const allKeywords = [
    ...extractConfig.questionKeywords,
    ...extractConfig.answerKeywords,
    ...extractConfig.analysisKeywords,
    ...extractConfig.summaryKeywords,
  ];

  const renderDocumentBlock = (block: DocBlock) => {
    const previousBlock = blocks[blocks.findIndex((item) => item.id === block.id) - 1];
    const isEditing = editingBlockId === block.id;
    const duplicateCheck = duplicateChecks[block.id];
    const scoreLabelCleanup = block.type === "question"
      ? stripLeadingScoreLabels(removeKeywords(block.content, extractConfig.questionKeywords))
      : { text: block.content, labels: [] };
    const scoreLabelCleanupEnabled = !preservedScoreLabelBlockIds.has(block.id);

    const renderSolutionField = (field: SolutionField) => {
      const value = block[field];
      if (!value) return null;

      const fieldOptions = solutionFieldOptions(subject);
      const label = fieldOptions.find((option) => option.value === field)?.label || field;
      const styles = solutionFieldStyles[field];

      return (
        <div className={cn("rounded border px-2 py-1.5 text-xs", styles.border, styles.background)}>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className={cn("font-medium", styles.text)}>{label}：</span>
            <select
              aria-label={`将${label}内容转换为`}
              title="切换内容类型"
              value={field}
              onChange={(event) =>
                convertSolutionField(block.id, field, event.target.value as SolutionField)
              }
              className="h-6 rounded border border-ink-200 bg-paper px-1.5 text-[11px] text-ink-600 outline-none transition-colors hover:border-gold-300 focus:border-gold-400"
            >
              {fieldOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  转为{option.label}
                </option>
              ))}
            </select>
          </div>
          <div
            className={cn("whitespace-pre-wrap text-ink-700", field === "answer" && "question-answer-content")}
            dangerouslySetInnerHTML={{ __html: renderExtractText(value, allKeywords, true) }}
          />
        </div>
      );
    };

    return (
      <div
        key={block.id}
        className={cn(
          "overflow-hidden rounded-xl border transition-colors",
          blockBorderClass(block.type),
          blockBgClass(block.type),
        )}
      >
        <div className="p-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
            <div className="min-w-0 flex-1">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Badge variant={blockTypeBadgeVariant(block.type)}>
                  {blockTypeLabel[block.type]}
                </Badge>
                <span className="text-xs text-ink-400">#{block.order + 1}</span>
                {block.status === "edited" && <Badge variant="gold">已编辑</Badge>}
                {block.status === "duplicate" && <Badge variant="amber">重复</Badge>}
                {duplicateCheck && !duplicateCheck.resolution && <Badge variant="amber">待重题处理</Badge>}
              </div>

              {block.type === "documentTitle" && (
                <div
                  className="font-serif text-xl font-bold text-ink-900"
                  dangerouslySetInnerHTML={{ __html: renderExtractText(block.content, allKeywords, true) }}
                />
              )}

              {block.type === "groupTitle" && (
                <div
                  className="font-serif text-lg font-bold text-ink-900"
                  dangerouslySetInnerHTML={{ __html: renderExtractText(block.content, allKeywords, true) }}
                />
              )}

              {block.type === "documentInfo" && (
                <div
                  className="whitespace-pre-wrap text-sm leading-relaxed text-ink-600"
                  dangerouslySetInnerHTML={{ __html: renderExtractText(block.content, allKeywords, true) }}
                />
              )}

              {block.type === "knowledge" && (
                <div className="space-y-1">
                  {block.knowledgeTitle && (
                    <div
                      className="text-sm font-semibold text-ink-900"
                      dangerouslySetInnerHTML={{ __html: renderExtractText(block.knowledgeTitle, allKeywords, true) }}
                    />
                  )}
                  <div
                    className="whitespace-pre-wrap text-sm leading-relaxed text-ink-700"
                    dangerouslySetInnerHTML={{ __html: renderExtractText(block.content, allKeywords, true) }}
                  />
                  {!!block.inlineAnswers?.length && (
                    <div className="rounded border border-ink-200 px-2 py-1.5 text-xs">
                      <span className="font-medium text-ink-700">行内答案：</span>
                      {block.inlineAnswers.map((answer, index) => (
                        <div key={index} dangerouslySetInnerHTML={{ __html: renderExtractText(`${index + 1}. ${answer}`, [], false) }} />
                      ))}
                    </div>
                  )}
                  {renderSolutionField("answer")}
                  {renderSolutionField("analysis")}
                </div>
              )}

              {block.type === "question" && (
                <div className="space-y-2">
                  <div
                    className="whitespace-pre-wrap text-sm text-ink-800"
                    dangerouslySetInnerHTML={{ __html: subject?.trim() === "地理"
                      ? renderGeographyChoiceGroups(block.content, (part) => renderExtractText(part, allKeywords, true, true))
                      : subject === "英语"
                        ? emphasizeEnglishQuestionHtml(renderExtractText(block.content, allKeywords, true))
                        : renderExtractText(block.content, allKeywords, true) }}
                  />
                  {block.options && block.options.length > 0 && (
                    <div className="grid grid-cols-1 gap-1.5 pl-1 sm:grid-cols-2">
                      {block.options.map((opt, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-1.5 text-sm"
                          dangerouslySetInnerHTML={{ __html: `<span class="flex-shrink-0 w-6 h-6 flex items-center justify-center rounded text-xs font-medium text-white ${getOptionColor(idx)}">${optionLetter(idx)}</span><span class="text-ink-700 flex-1">${renderExtractText(opt, allKeywords, true)}</span>` }}
                        />
                      ))}
                    </div>
                  )}
                  {renderSolutionField("answer")}
                  {renderSolutionField("analysis")}
                  {renderSolutionField("summary")}
                  {renderSolutionField("referenceTranslation")}
                  {scoreLabelCleanup.labels.length > 0 && (
                    <label className="flex cursor-pointer items-start gap-2 rounded border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-xs text-amber-900">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-3.5 w-3.5 rounded border-amber-300"
                        checked={scoreLabelCleanupEnabled}
                        onChange={(event) => setScoreLabelCleanupEnabled(block.id, event.target.checked)}
                      />
                      <span>
                        入库时过滤分值说明
                        <span className="ml-1 font-medium">{scoreLabelCleanup.labels.join("、")}</span>
                      </span>
                    </label>
                  )}
                </div>
              )}

            </div>

            <div className="w-full flex-shrink-0 space-y-3 rounded-lg border border-ink-100 bg-paper/90 p-3 lg:w-56">
              <Select
                label="调整区域属性"
                value={block.type}
                onChange={(e) => handleChangeBlockType(block.id, e.target.value as BlockType)}
                className="h-9 py-0 text-sm"
                options={[
                  { value: "documentTitle", label: "文档标题" },
                  { value: "documentInfo", label: "文档信息" },
                  { value: "knowledge", label: "知识块" },
                  { value: "groupTitle", label: "题型或项目名" },
                  { value: "question", label: "题目" },
                ]}
              />
              {block.type === "question" && !["英语", "地理", "化学", "语文"].includes(subject?.trim() || "") && (

                <div className={cn(
                  "rounded-lg border p-2.5",
                  block.suggestedCategories?.length ? "border-amber-200 bg-amber-50/70" : "border-ink-100 bg-paper",
                )}>
                  <div className="mb-2 text-xs font-semibold text-ink-800">
                    {block.suggestedCategories?.length ? "自动识别题类 · 请复核" : "附加题类"}
                  </div>
                  <div className="space-y-2">
                    {REVIEW_QUESTION_CATEGORIES.map((category) => (
                      <label key={category} className="flex cursor-pointer items-center gap-2 text-xs text-ink-700">
                        <input
                          type="checkbox"
                          aria-label={`第${block.order + 1}题：${category}`}
                          checked={block.categories?.includes(category) || false}
                          onChange={(event) => updateBlockField(block.id, {
                            categories: event.target.checked
                              ? [...new Set([...(block.categories || []), category])]
                              : (block.categories || []).filter((value) => value !== category),
                          })}
                          className="h-4 w-4 rounded border-amber-300 text-amber-700"
                        />
                        <span>{category}</span>
                        {block.suggestedCategories?.includes(category) && (
                          <span className="rounded bg-amber-200 px-1.5 py-0.5 font-medium text-amber-900">自动识别</span>
                        )}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {block.type === "question" && subject?.trim() === "英语"
                  && block.questionType?.startsWith("englishListening") && (
                <div className="space-y-2 rounded border border-sky-200 bg-sky-50/30 p-2 text-xs">
                  <label className="block font-semibold text-sky-900" htmlFor={`listening-audio-${block.id}`}>
                    听力音频（可关联多个素材）
                  </label>
                  <select
                    id={`listening-audio-${block.id}`}
                    aria-label={`第${block.order + 1}块听力音频`}
                    className="input-base w-full"
                    value=""
                    onChange={(event) => {
                      const id = event.target.value;
                      if (!id) return;
                      setAudioAssignments((current) => ({
                        ...current, [block.id]: [...new Set([...(current[block.id] || []), id])],
                      }));
                    }}
                  >
                    <option value="">从素材库选择音频…</option>
                    {audioMaterials.filter((material) => !(audioAssignments[block.id] || []).includes(material.id))
                      .map((material) => <option key={material.id} value={material.id}>{material.title}</option>)}
                  </select>
                  {(audioAssignments[block.id] || []).map((id) => {
                    const material = audioMaterials.find((item) => item.id === id);
                    if (!material) return null;
                    return (
                      <div key={id} className="flex items-center justify-between gap-2">
                        <span className="truncate">{material.title}</span>
                        <button type="button" className="text-red-700 hover:underline"
                          aria-label={`移除${material.title}与第${block.order + 1}块的关联`}
                          onClick={() => setAudioAssignments((current) => ({
                            ...current, [block.id]: (current[block.id] || []).filter((value) => value !== id),
                          }))}>移除</button>
                      </div>
                    );
                  })}
                </div>
              )}
              {block.type === "question" && (
                <Select
                  label="题型选择"
                  value={normalizeQuestionTypeForSubject(block.questionType || subjectDefaultQuestionType, subject)}
                  className="h-9 py-0 text-sm"
                  options={includeCurrentQuestionType(availableQuestionTypes, normalizeQuestionTypeForSubject(block.questionType || subjectDefaultQuestionType, subject))}
                  onChange={(e) => {
                    const questionType = e.target.value as QuestionType;
                    updateBlockField(block.id, {
                      questionType,
                      categories: subject?.trim() === "地理"
                        ? (GEOGRAPHY_SUBTYPES[questionType]?.slice(0, 1) || [])
                        : subject?.trim() === "语文"
                          ? chineseCategoriesForType(questionType, block.categories)
                          : block.categories,
                    });
                  }}
                />
              )}
              {block.type === "question" && subject?.trim() === "地理" && GEOGRAPHY_SUBTYPES[block.questionType || "single"] && (
                <Select
                  label="地理细分题型"
                  value={(block.categories || []).find((category) => GEOGRAPHY_SUBTYPES[block.questionType || "single"]?.includes(category))
                    || GEOGRAPHY_SUBTYPES[block.questionType || "single"]![0]}
                  options={GEOGRAPHY_SUBTYPES[block.questionType || "single"]!.map((category) => ({ value: category, label: category }))}
                  onChange={(e) => updateBlockField(block.id, {
                    categories: [e.target.value],
                  })}
                />
              )}
              {block.type === "question" && subject?.trim() === "语文"
                && isChineseReadingType(block.questionType)
                && chineseSubtypeOptions(block.questionType).length > 0 && (
                <Select
                  label="语文细分题型"
                  value={(block.categories || []).find((category) => chineseSubtypeOptions(block.questionType).includes(category))
                    || chineseSubtypeOptions(block.questionType)[0]}
                  options={chineseSubtypeOptions(block.questionType).map((category) => ({ value: category, label: category }))}
                  onChange={(e) => updateBlockField(block.id, {
                    categories: replaceChineseSubtype(block.categories, e.target.value),
                  })}
                />
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2 border-t border-ink-100 pt-3">
            <Button size="sm" variant={isEditing ? "gold" : "outline"} onClick={() => handleEditBlock(block.id)}>
              <Edit3 className="h-3.5 w-3.5" />
              {isEditing ? "收起编辑" : "编辑内容"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => mergeWithPrevious(block.id, mergeTargets[block.id])}
              disabled={!previousBlock}
            >
              <Merge className="h-3.5 w-3.5" />
              与上一块合并
            </Button>
            {previousBlock?.type === "question" && (
              <label className="flex items-center gap-1.5 text-xs text-ink-600">
                合并至
                <select
                  aria-label={`第${block.order + 1}块合并到上一题的部分`}
                  value={mergeTargets[block.id] || "content"}
                  onChange={(event) => setMergeTargets((current) => ({
                    ...current,
                    [block.id]: event.target.value as MergeTarget,
                  }))}
                  className="h-8 rounded-lg border border-ink-200 bg-paper px-2 text-xs text-ink-700 outline-none focus:border-gold-400"
                >
                  <option value="content">题干</option>
                  <option value="answer">答案</option>
                  <option value="analysis">解析</option>
                  <option value="summary">总结</option>
                  {subject?.trim() === "语文" && <option value="referenceTranslation">参考译文</option>}
                </select>
              </label>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => moveBlockUp(block.id)}
              disabled={block.order === 0}
              title="上移"
            >
              <ChevronUp className="h-3.5 w-3.5" />
              上移
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => moveBlockDown(block.id)}
              disabled={block.order === blocks.length - 1}
              title="下移"
            >
              <ChevronDown className="h-3.5 w-3.5" />
              下移
            </Button>
            {block.type === "question" && subject?.trim() === "数学" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setRepairingMathBlockId(repairingMathBlockId === block.id ? null : block.id);
                  setConfirmedMathNumberInput("");
                }}
              >
                <Split className="h-3.5 w-3.5" />
                按题号补拆
              </Button>
            )}
            {block.type !== "question" && (
              <Button size="sm" variant="outline" onClick={() => splitBlock(block.id)}>
                <Split className="h-3.5 w-3.5" />
                拆分
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" className="text-red-600 hover:text-red-700"
              disabled={phase === "confirming" || mathRepairing}
              onClick={() => deleteBlock(block.id)}>
              <Trash2 className="h-3.5 w-3.5" />
              删除
            </Button>
          </div>
        </div>

        {repairingMathBlockId === block.id && (
          <div className="space-y-3 border-t border-amber-200 bg-amber-50/50 p-4">
            <p className="text-sm text-ink-700">
              请确认当前切块内实际包含的后续连续题号。只重拆这一块，其余切块及编辑内容保持不变。
            </p>
            <Input
              label="需要补拆的连续题号"
              value={confirmedMathNumberInput}
              onChange={(event) => setConfirmedMathNumberInput(event.target.value)}
              placeholder="如 13,14 或 13-15"
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={() => handleMathBlockRepair(block.id)}>确认并局部重拆</Button>
              <Button size="sm" variant="outline" onClick={() => setRepairingMathBlockId(null)}>取消</Button>
            </div>
          </div>
        )}

        {isEditing && (
          <div className="space-y-3 border-t border-ink-100 bg-paper/80 p-4">
            {block.type === "question" && (
              <>
                <Textarea
                  label="题干"
                  value={block.content}
                  onChange={(e) => updateBlockField(block.id, { content: e.target.value })}
                  rows={3}
                />
                {(isChoiceQuestionType(block.questionType || "")) && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="block text-sm font-medium text-ink-700">选项</label>
                      <button
                        type="button"
                        onClick={() => addOption(block.id)}
                        className="text-xs text-gold-600 hover:text-gold-700"
                      >
                        + 添加选项
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                      {(block.options || []).map((opt, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <span className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded text-xs font-medium text-white ${getOptionColor(idx)}`}>
                            {optionLetter(idx)}
                          </span>
                          <Input
                            value={opt}
                            onChange={(e) => updateOption(block.id, idx, e.target.value)}
                          />
                          <button
                            type="button"
                            onClick={() => removeOption(block.id, idx)}
                            className="flex-shrink-0 p-1 text-ink-400 hover:text-red-600"
                            title="删除选项"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <Textarea
                  label="答案"
                  value={block.answer || ""}
                  onChange={(e) => updateBlockField(block.id, { answer: e.target.value })}
                  rows={2}
                />
                <Textarea
                  label="解析"
                  value={block.analysis || ""}
                  onChange={(e) => updateBlockField(block.id, { analysis: e.target.value })}
                  rows={2}
                />
                <Textarea
                  label="总结"
                  value={block.summary || ""}
                  onChange={(e) => updateBlockField(block.id, { summary: e.target.value })}
                  rows={2}
                />
                {subject?.trim() === "语文" && (
                  <Textarea
                    label="参考译文"
                    value={block.referenceTranslation || ""}
                    onChange={(e) => updateBlockField(block.id, { referenceTranslation: e.target.value })}
                    rows={3}
                  />
                )}
                <Select
                  label="难度"
                  value={String(block.difficulty || 3)}
                  options={[
                    { value: "1", label: "简单" },
                    { value: "2", label: "较易" },
                    { value: "3", label: "中等" },
                    { value: "4", label: "较难" },
                    { value: "5", label: "困难" },
                  ]}
                  onChange={(e) => updateBlockField(block.id, { difficulty: Number(e.target.value) })}
                />
              </>
            )}

            {block.type === "knowledge" && (
              <>
                <Input
                  label="标题"
                  value={block.knowledgeTitle || ""}
                  onChange={(e) => updateBlockField(block.id, { knowledgeTitle: e.target.value })}
                />
                <Textarea
                  label="内容"
                  value={block.content}
                  onChange={(e) => updateBlockField(block.id, { content: e.target.value })}
                  rows={5}
                />
                {block.inlineAnswers?.map((answer, index) => (
                  <Textarea
                    key={index}
                    label={`行内答案 ${index + 1}`}
                    value={answer}
                    onChange={(e) => updateBlockField(block.id, {
                      inlineAnswers: block.inlineAnswers?.map((value, i) => i === index ? e.target.value : value),
                    })}
                    rows={2}
                  />
                ))}
                <Textarea
                  label="答案"
                  value={block.answer || ""}
                  onChange={(e) => updateBlockField(block.id, { answer: e.target.value })}
                  rows={2}
                />
                <Textarea
                  label="解析"
                  value={block.analysis || ""}
                  onChange={(e) => updateBlockField(block.id, { analysis: e.target.value })}
                  rows={2}
                />
              </>
            )}

            {block.type === "documentTitle" && (
              <Textarea
                label="文档标题"
                value={block.content}
                onChange={(e) => updateBlockField(block.id, { content: e.target.value })}
                rows={2}
              />
            )}

            {block.type === "groupTitle" && (
              <Textarea
                label="题型或项目名"
                value={block.content}
                onChange={(e) => updateBlockField(block.id, { content: e.target.value })}
                rows={2}
              />
            )}

            {block.type === "documentInfo" && (
              <>
                <Textarea
                  label="文档信息"
                  value={block.content}
                  onChange={(e) => updateBlockField(block.id, { content: e.target.value })}
                  rows={4}
                />
                <div className="text-sm text-ink-500">文档信息不会入库，仅保留在文档原始结构中。</div>
              </>
            )}

            <div className="flex justify-end pt-1">
              <Button size="sm" variant="gold" onClick={() => handleEditBlock(block.id)}>
                <Save className="h-3.5 w-3.5" />
                完成编辑
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderKeywordConfig = () => (
    <div className="space-y-3">
      <div className="flex items-center gap-2 mb-2">
        <Settings className="w-4 h-4 text-ink-500" />
        <span className="text-sm font-medium text-ink-900">拆解关键字配置</span>
        <Button
          size="sm"
          variant="ghost"
          onClick={extractConfig.resetToDefault}
          className="ml-auto"
          title="重置为默认"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-1 p-1 bg-mist/50 rounded-lg">
        <button
          type="button"
          onClick={() => setActiveKeywordTab("question")}
          className={cn(
            "flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors",
            activeKeywordTab === "question"
              ? "bg-paper text-ink-900 shadow-sm"
              : "text-ink-500 hover:text-ink-700",
          )}
        >
          题目拆解关键字
        </button>
        <button
          type="button"
          onClick={() => setActiveKeywordTab("answerAnalysis")}
          className={cn(
            "flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors",
            activeKeywordTab === "answerAnalysis"
              ? "bg-paper text-ink-900 shadow-sm"
              : "text-ink-500 hover:text-ink-700",
          )}
        >
          答案解析关键字
        </button>
        <button
          type="button"
          onClick={() => setActiveKeywordTab("questionType")}
          className={cn(
            "flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors",
            activeKeywordTab === "questionType"
              ? "bg-paper text-ink-900 shadow-sm"
              : "text-ink-500 hover:text-ink-700",
          )}
        >
          题型识别关键字
        </button>
        <button
          type="button"
          onClick={() => setActiveKeywordTab("projectType")}
          className={cn(
            "px-3 py-1.5 text-xs font-medium rounded-md transition-colors",
            activeKeywordTab === "projectType"
              ? "bg-paper text-ink-900 shadow-sm"
              : "text-ink-500 hover:text-ink-700",
          )}
        >
          项目类型关键字
        </button>
      </div>

      {activeKeywordTab === "question" && (
        <div className="space-y-2">
          <div className="text-xs text-ink-500">
            以下关键字用于识别题目开头，如"例1"、"变式2"等
          </div>
          <div className="space-y-1">
            {extractConfig.questionKeywords.map((keyword, idx) => (
              <div key={idx} className="flex items-center gap-1">
                <span className="text-xs text-ink-400 w-4">{idx + 1}.</span>
                <span className="flex-1 text-sm text-ink-700 bg-mist/50 px-2 py-1 rounded">
                  {keyword}
                </span>
                <button
                  type="button"
                  onClick={() => extractConfig.removeQuestionKeyword(idx)}
                  className="p-0.5 text-ink-400 hover:text-red-600"
                  title="删除"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex gap-1">
            <Input
              value={newKeywordValue}
              onChange={(e) => setNewKeywordValue(e.target.value)}
              placeholder="新增关键字"
              className="text-xs h-7"
              onKeyDown={(e) => {
                if (e.key === "Enter" && newKeywordValue.trim()) {
                  extractConfig.addQuestionKeyword(newKeywordValue.trim());
                  setNewKeywordValue("");
                }
              }}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (newKeywordValue.trim()) {
                  extractConfig.addQuestionKeyword(newKeywordValue.trim());
                  setNewKeywordValue("");
                }
              }}
              className="h-7 px-2"
            >
              <Plus className="w-3 h-3" />
            </Button>
          </div>
        </div>
      )}

      {activeKeywordTab === "answerAnalysis" && (
        <div className="space-y-3">
          <div>
            <div className="text-xs text-ink-500 mb-1.5">答案关键字</div>
            <div className="flex flex-wrap gap-1">
              {extractConfig.answerKeywords.map((keyword, idx) => (
                <div key={idx} className="flex items-center gap-1 bg-emerald-50 px-2 py-0.5 rounded">
                  <span className="text-xs text-emerald-700">{keyword}</span>
                  <button
                    type="button"
                    onClick={() => extractConfig.removeAnswerKeyword(idx)}
                    className="p-0.5 text-emerald-400 hover:text-emerald-600"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs text-ink-500 mb-1.5">解析关键字</div>
            <div className="flex flex-wrap gap-1">
              {extractConfig.analysisKeywords.map((keyword, idx) => (
                <div key={idx} className="flex items-center gap-1 bg-blue-50 px-2 py-0.5 rounded">
                  <span className="text-xs text-blue-700">{keyword}</span>
                  <button
                    type="button"
                    onClick={() => extractConfig.removeAnalysisKeyword(idx)}
                    className="p-0.5 text-blue-400 hover:text-blue-600"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs text-ink-500 mb-1.5">总结关键字</div>
            <div className="flex flex-wrap gap-1">
              {extractConfig.summaryKeywords.map((keyword, idx) => (
                <div key={idx} className="flex items-center gap-1 bg-amber-50 px-2 py-0.5 rounded">
                  <span className="text-xs text-amber-700">{keyword}</span>
                  <button
                    type="button"
                    onClick={() => extractConfig.removeSummaryKeyword(idx)}
                    className="p-0.5 text-amber-400 hover:text-amber-600"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex gap-1">
            <Select
              value={selectedKeywordType}
              className="text-xs h-7 w-24"
              options={[
                { value: "answer", label: "答案" },
                { value: "analysis", label: "解析" },
                { value: "summary", label: "总结" },
              ]}
              onChange={(e) => {
                setSelectedKeywordType(e.target.value as "answer" | "analysis" | "summary");
              }}
            />
            <Input
              value={newKeywordValue}
              onChange={(e) => setNewKeywordValue(e.target.value)}
              placeholder="新增关键字"
              className="text-xs h-7 flex-1"
              onKeyDown={(e) => {
                if (e.key === "Enter" && newKeywordValue.trim()) {
                  if (selectedKeywordType === "answer") {
                    extractConfig.addAnswerKeyword(newKeywordValue.trim());
                  } else if (selectedKeywordType === "analysis") {
                    extractConfig.addAnalysisKeyword(newKeywordValue.trim());
                  } else {
                    extractConfig.addSummaryKeyword(newKeywordValue.trim());
                  }
                  setNewKeywordValue("");
                }
              }}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (newKeywordValue.trim()) {
                  if (selectedKeywordType === "answer") {
                    extractConfig.addAnswerKeyword(newKeywordValue.trim());
                  } else if (selectedKeywordType === "analysis") {
                    extractConfig.addAnalysisKeyword(newKeywordValue.trim());
                  } else {
                    extractConfig.addSummaryKeyword(newKeywordValue.trim());
                  }
                  setNewKeywordValue("");
                }
              }}
              className="h-7 px-2"
            >
              <Plus className="w-3 h-3" />
            </Button>
          </div>
        </div>
      )}

      {/* 题型识别关键字 */}
      {activeKeywordTab === "questionType" && (
        <div className="space-y-3">
          <div className="text-xs text-ink-500">
            以下关键字用于识别题目类型，当题目内容包含这些关键字时会自动识别为对应题型
          </div>
          
          {/* 单选题 */}
          <div>
            <div className="text-xs text-ink-500 mb-1.5">单选题关键字</div>
            <div className="flex flex-wrap gap-1">
              {extractConfig.singleChoiceKeywords.map((keyword, idx) => (
                <div key={idx} className="flex items-center gap-1 bg-blue-50 px-2 py-0.5 rounded">
                  <span className="text-xs text-blue-700">{keyword}</span>
                  <button
                    type="button"
                    onClick={() => extractConfig.removeSingleChoiceKeyword(idx)}
                    className="p-0.5 text-blue-400 hover:text-blue-600"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* 多选题 */}
          <div>
            <div className="text-xs text-ink-500 mb-1.5">多选题关键字</div>
            <div className="flex flex-wrap gap-1">
              {extractConfig.multipleChoiceKeywords.map((keyword, idx) => (
                <div key={idx} className="flex items-center gap-1 bg-green-50 px-2 py-0.5 rounded">
                  <span className="text-xs text-green-700">{keyword}</span>
                  <button
                    type="button"
                    onClick={() => extractConfig.removeMultipleChoiceKeyword(idx)}
                    className="p-0.5 text-green-400 hover:text-green-600"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* 填空题 */}
          <div>
            <div className="text-xs text-ink-500 mb-1.5">填空题关键字</div>
            <div className="flex flex-wrap gap-1">
              {extractConfig.fillBlankKeywords.map((keyword, idx) => (
                <div key={idx} className="flex items-center gap-1 bg-purple-50 px-2 py-0.5 rounded">
                  <span className="text-xs text-purple-700">{keyword}</span>
                  <button
                    type="button"
                    onClick={() => extractConfig.removeFillBlankKeyword(idx)}
                    className="p-0.5 text-purple-400 hover:text-purple-600"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* 解答题 */}
          <div>
            <div className="text-xs text-ink-500 mb-1.5">解答题关键字</div>
            <div className="flex flex-wrap gap-1">
              {extractConfig.essayKeywords.map((keyword, idx) => (
                <div key={idx} className="flex items-center gap-1 bg-amber-50 px-2 py-0.5 rounded">
                  <span className="text-xs text-amber-700">{keyword}</span>
                  <button
                    type="button"
                    onClick={() => extractConfig.removeEssayKeyword(idx)}
                    className="p-0.5 text-amber-400 hover:text-amber-600"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* 添加新关键字 */}
          <div className="flex gap-1">
            <Select
              value={selectedQuestionType || "single"}
              className="text-xs h-7 w-24"
              options={[
                { value: "single", label: "单选" },
                { value: "multiple", label: "多选" },
                { value: "fillblank", label: "填空" },
                { value: "essay", label: "解答" },
              ]}
              onChange={(e) => {
                setSelectedQuestionType(e.target.value as "single" | "multiple" | "fillblank" | "essay");
              }}
            />
            <Input
              value={newKeywordValue}
              onChange={(e) => setNewKeywordValue(e.target.value)}
              placeholder="新增关键字"
              className="text-xs h-7 flex-1"
              onKeyDown={(e) => {
                if (e.key === "Enter" && newKeywordValue.trim()) {
                  const type = selectedQuestionType || "single";
                  if (type === "single") {
                    extractConfig.addSingleChoiceKeyword(newKeywordValue.trim());
                  } else if (type === "multiple") {
                    extractConfig.addMultipleChoiceKeyword(newKeywordValue.trim());
                  } else if (type === "fillblank") {
                    extractConfig.addFillBlankKeyword(newKeywordValue.trim());
                  } else {
                    extractConfig.addEssayKeyword(newKeywordValue.trim());
                  }
                  setNewKeywordValue("");
                }
              }}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (newKeywordValue.trim()) {
                  const type = selectedQuestionType || "single";
                  if (type === "single") {
                    extractConfig.addSingleChoiceKeyword(newKeywordValue.trim());
                  } else if (type === "multiple") {
                    extractConfig.addMultipleChoiceKeyword(newKeywordValue.trim());
                  } else if (type === "fillblank") {
                    extractConfig.addFillBlankKeyword(newKeywordValue.trim());
                  } else {
                    extractConfig.addEssayKeyword(newKeywordValue.trim());
                  }
                  setNewKeywordValue("");
                }
              }}
              className="h-7 px-2"
            >
              <Plus className="w-3 h-3" />
            </Button>
          </div>
        </div>
      )}
      {activeKeywordTab === "projectType" && (
        <div className="space-y-2">
          <div className="text-xs text-ink-500">
            用于识别文档中独立成行的项目标题，拆解为“题型或项目名”。新增关键字将自动保存，下次拆解仍可使用。
          </div>
          <div className="space-y-1">
            {extractConfig.projectTypeKeywords.map((keyword, idx) => (
              <div key={keyword} className="flex items-center gap-1">
                <span className="text-xs text-ink-400 w-4">{idx + 1}.</span>
                <span className="flex-1 text-sm text-ink-700 bg-mist/50 px-2 py-1 rounded">
                  {keyword}
                </span>
                <button
                  type="button"
                  onClick={() => extractConfig.removeProjectTypeKeyword(idx)}
                  className="p-0.5 text-ink-400 hover:text-red-600"
                  title={`删除${keyword}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex gap-1">
            <Input
              value={newKeywordValue}
              onChange={(e) => setNewKeywordValue(e.target.value)}
              placeholder="新增项目类型关键字"
              className="text-xs h-7"
              onKeyDown={(e) => {
                if (e.key === "Enter" && newKeywordValue.trim()) {
                  extractConfig.addProjectTypeKeyword(newKeywordValue);
                  setNewKeywordValue("");
                }
              }}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (newKeywordValue.trim()) {
                  extractConfig.addProjectTypeKeyword(newKeywordValue);
                  setNewKeywordValue("");
                }
              }}
              className="h-7 px-2"
              title="添加项目类型关键字"
            >
              <Plus className="w-3 h-3" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  const renderReview = () => {
    return (
      <div className="flex h-full flex-col overflow-hidden rounded-lg bg-mist/30">
        <div className="flex-shrink-0 border-b border-ink-100 bg-mist/90 px-4 py-3 backdrop-blur-sm">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <FileText className="h-4 w-4 text-ink-500" />
                <span className="font-serif font-semibold text-ink-900">{resourceTitle}</span>
                <Badge variant="default">{resourceType === "examPaper" ? "试卷" : "讲义"}</Badge>
              </div>
              <div className="mt-1 text-xs text-ink-500">文档预览 · 共 {stats.total} 个切块</div>
            </div>
            <Button size="sm" variant="outline" onClick={() => setShowKeywordConfig(true)}>
              <Settings className="h-3.5 w-3.5" />
              关键字与重新拆解
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <Badge variant="default">共 {stats.total} 块</Badge>
            <Badge variant="green">题目 {stats.question}</Badge>
            <Badge variant="gold">文档标题 {stats.documentTitle}</Badge>
            <Badge variant="default">文档信息 {stats.documentInfo}</Badge>
            <Badge variant="teal">知识块 {stats.knowledge}</Badge>
            <Badge variant="ink">题型或项目名 {stats.groupTitle}</Badge>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {(mathTypeWarning || (extractionWarnings && mathTypeFailedCount)) && (
            <div role="alert" className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="space-y-1">
                <strong>
                  检测到 {mathTypeWarning?.detected || mathTypeDetectedCount || mathTypeFailedCount} 个 MathType 公式（非 Word 原生公式），其中
                  {mathTypeWarning?.failed || mathTypeFailedCount} 个未能识别，已保留为图片。
                </strong>
                <p>请逐个复查保留图片的公式。建议在 Word 中选中公式，使用「公式工具」转换为 Office 数学公式后重新上传。</p>
              </div>
            </div>
          )}
          {subject?.trim() === "英语" && blocks.some((block) => block.type === "question"
            && block.questionType?.startsWith("englishListening")) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50/50 p-3 text-sm">
              <div>
                <div className="font-semibold text-sky-900">英语听力音频</div>
                <p className="text-xs text-sky-700">
                  上传的音频自动进入素材库。可在多个听力题中选择同一音频，也可为单题关联多个音频。
                </p>
                <div className="mt-1 text-xs text-sky-700">素材库现有 {audioMaterials.length} 个音频</div>
              </div>
              <label className={cn("cursor-pointer rounded border border-sky-300 bg-paper px-3 py-2 text-xs font-medium text-sky-800",
                uploadingAudio && "pointer-events-none opacity-50")}>
                {uploadingAudio ? "上传中…" : "上传音频（支持多选）"}
                <input type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" multiple className="sr-only"
                  disabled={uploadingAudio}
                  onChange={(event) => {
                    const files = Array.from(event.target.files || []);
                    event.target.value = "";
                    void uploadListeningAudios(files);
                  }} />
              </label>
            </div>
          )}
          {mathIssueSignature && (
            <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <div className="font-medium">数学试卷题号可能不连续，请确认原文</div>
              {mathNumberGaps.map((gap) => (
                <p key={gap.afterBlockId}>
                  已识别第 {gap.previousNumber} 题和第 {gap.nextNumber} 题，中间可能遗漏
                  {Array.from({ length: gap.nextNumber - gap.previousNumber - 1 }, (_, index) => gap.previousNumber + index + 1).join("、")}。
                </p>
              ))}
              {suspectedMathNumbers.map((item) => (
                <p key={item.blockId}>第 {item.number} 题可能使用了不常见的编号格式，尚未识别为独立题目。</p>
              ))}
              <p>如原文包含这些题目，请在对应切块点击“按题号补拆”，填写确认的连续题号。</p>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  aria-label="确认原文题号无需补拆"
                  checked={!mathNumbersUnconfirmed}
                  onChange={(event) => setConfirmedMathIssueSignature(event.target.checked ? mathIssueSignature : "")}
                />
                <span>我已核对原文，确认这些编号无需补拆</span>
              </label>
            </div>
          )}
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              <AlertTriangle className="h-4 w-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {mathGaps.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2 text-sm text-amber-950">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 flex-shrink-0" />
                数学试卷题号可能不连续，请确认
              </div>
              <div>
                {mathGaps.map((gap) => `${gap.previous} → ${gap.next}（缺 ${gap.missing.join("、")}${gap.next - gap.previous > 101 ? " 等" : ""}）`).join("；")}
              </div>
              <div className="text-xs">如果原稿题号连续，请填写实际存在但未识别的题号，然后重新拆解。会从原稿重新识别题目并尽量保留未变化的切块；请复查原有手动修改。</div>
              <div className="flex flex-wrap items-end gap-2">
                <Input
                  label="未识别的题号"
                  value={mathNumberInput}
                  onChange={(event) => setMathNumberInput(event.target.value)}
                  placeholder={`例如：${mathMissing.slice(0, 5).join(",")}`}
                  className="min-w-36 flex-1"
                />
                <Button size="sm" variant="outline" onClick={() => void repairMathNumbering()} loading={mathRepairing}>
                  按确认题号重新拆解
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setAcceptedMathGapSignature(mathGapSignature)}>
                  确认原稿确实跳号
                </Button>
              </div>
              {mathRepairError && <div role="alert" className="text-red-700">{mathRepairError}</div>}
              {!mathGapsUnconfirmed && <div className="text-xs">已确认原稿编号，允许继续入库。</div>}
            </div>
          )}

          {renderInsertBlock(null, "在开头添加空白区域")}
          {blocks.length === 0 ? (
            <div className="py-12 text-center text-sm text-ink-400">
              <FileText className="mx-auto mb-2 h-10 w-10 text-ink-200" />
              暂无文档块
            </div>
          ) : (
            blocks.map((block) => (
              <div key={block.id} className="space-y-3">
                {renderDocumentBlock(block)}
                {renderInsertBlock(block.id, `在第${block.order + 1}块后添加空白区域`)}
              </div>
            ))
          )}
        </div>
      </div>
    );
  };

  const duplicateReviewItems = Object.entries(duplicateChecks)
    .filter(([, check]) => !check.resolution)
    .map(([id, check]) => ({
      id,
      similarity: check.similarity,
      existing: check.candidate,
      canMerge: check.candidate.teacherId === teacher?.id,
      incoming: check.incoming,
    }));
  const duplicateReviewOpen = open && duplicateReviewItems.length > 0;

  return (
    <>
      <Modal
        open={open && !duplicateReviewOpen}
        onClose={onClose}
        size="full"
        title={
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-gold-500" />
            文档拆解审阅
          </div>
        }
        description={
          <span className="truncate inline-flex items-center">
            {resourceTitle}
            <span className="ml-2 text-xs text-ink-400">
              （{resourceType === "examPaper" ? "试卷" : "讲义"}）
            </span>
          </span>
        }
        footer={
          phase === "extracting" ? (
            <div className="flex items-center gap-2 text-sm text-ink-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              拆解进行中，请稍候...
            </div>
          ) : (
            <div className="w-full flex items-center justify-between">
              <div className="flex items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  将入库 {stats.toStore} 项
                </span>
                <span className="inline-flex items-center gap-1 text-ink-500">
                  <FileText className="w-3.5 h-3.5" />
                  题目 {stats.question} + 知识块 {stats.knowledge}
                </span>
                <span className="inline-flex items-center gap-1 text-ink-400">
                  <Ban className="w-3.5 h-3.5" />
                  未入库 {stats.documentTitle + stats.documentInfo + stats.groupTitle}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" onClick={onClose} disabled={phase === "confirming"}>
                  取消
                </Button>
                <Button
                  variant="gold"
                  onClick={() => void handleConfirm()}
                  loading={phase === "confirming"}
                  disabled={stats.toStore === 0 || mathGapsUnconfirmed || mathNumbersUnconfirmed || mathRepairing}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  确认入库
                </Button>
              </div>
            </div>
          )
        }
      >
        <div
          ref={previewRootRef}
          className={cn("question-rich-content", officeMetafilePreviewClassName)}
        >
          {phase === "extracting" ? renderExtracting() : renderReview()}
        </div>
      </Modal>

      {duplicateReviewOpen && (
        <QuestionDuplicateReviewModal
          items={duplicateReviewItems}
          onClose={() => setDuplicateChecks({})}
          onConfirm={(resolutions) => {
            setDuplicateChecks((current) => Object.fromEntries(
              Object.entries(current).map(([id, check]) => [
                id,
                { ...check, resolution: resolutions[id] || check.resolution },
              ]),
            ));
            void handleConfirm(resolutions);
          }}
        />
      )}
      
      {/* 关键字配置弹窗 - 可拖动 */}
      {showKeywordConfig && (
        <>
          <div
            className="fixed inset-0 bg-black/30 z-[2000]"
            onClick={() => setShowKeywordConfig(false)}
          />
          <div
            className="fixed z-[2001] w-96 min-h-[500px] max-h-[80vh] bg-white rounded-lg shadow-xl border border-ink-200 flex flex-col overflow-hidden"
            style={{
              left: dragPosition.x,
              top: dragPosition.y,
              cursor: isDragging ? "grabbing" : "default",
            }}
          >
            {/* 标题栏 - 可拖动 */}
            <div
              className="px-4 py-2 bg-mist/50 border-b border-ink-100 flex items-center justify-between cursor-grab active:cursor-grabbing"
              onMouseDown={handleMouseDown}
            >
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-ink-600" />
                <span className="text-sm font-medium text-ink-900">关键字配置</span>
              </div>
              <button
                onClick={() => setShowKeywordConfig(false)}
                className="text-ink-400 hover:text-ink-600 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            
            {/* 内容区域 */}
            <div className="p-4 flex-1 overflow-y-auto">
              {renderKeywordConfig()}
            </div>
            
            {/* 底部按钮 */}
            <div className="px-4 py-3 border-t border-ink-100 flex items-center justify-between">
              <Button variant="outline" size="sm" onClick={runExtraction}>
                <RotateCcw className="w-3 h-3 mr-1" />
                重新拆解
              </Button>
              <Button size="sm" onClick={() => setShowKeywordConfig(false)}>
                关闭
              </Button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

export default ExtractReviewModal;
