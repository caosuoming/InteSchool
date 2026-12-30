import type { QuestionPageCriteria, QuestionPageDirectoryNames, QuestionDirectoryKind, QuestionDirectoryFacet } from "@/types";
import { isGeographyChoiceGroup } from "@/lib/geography-paper-layout";
import { geographyOptionLabelClass } from "@/lib/geography-question-markup";
import { openPage } from "@/lib/navigation";
import { lazy, Suspense, useEffect, useState, useMemo, useCallback, useRef } from "react";
import { useNavigate } from "react-router";
import {
  Search, X, FileQuestion, BookOpen, Lightbulb,
  Users, ChevronDown, GraduationCap, Calendar, Clock,
  ListFilter, Layers, Tag, Edit3, Plus, CheckCircle2,
  ArrowUpDown, TrendingUp, Sparkles, Star, Share2, Trash2,
  FileText, ExternalLink,
  Download, RefreshCw, ShoppingBasket,
  PanelLeftClose, PanelLeftOpen,
  CheckSquare, Square, SquareX, WandSparkles, Link2, Video, NotebookPen,
} from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { activeTeacherSubject } from "@/lib/math-subject";
import { ResourceSubjectPicker, type ResourceSubjectTarget } from "@/components/resource/ResourceSubjectPicker";
import { clearResourceCache } from "@/lib/resource-cache";
import { Tags } from "lucide-react";
import { questionService, type QuestionPage } from "@/services/question";
import { readResourceCache, resourceCacheKey, writeResourceCache } from "@/lib/resource-cache";
import { useQuestionDirectory, writeQuestionDirectory, type QuestionDirectoryKind as SharedDirectoryKind } from "@/lib/question-directory";
import { isKnowledgeTreeEnabled, knowledgeTreeKinds } from "@/lib/knowledge-tree-visibility";
import { basketService } from "@/services/basket";
import { classService } from "@/services/class";
import { studentInteractionService } from "@/services/studentInteraction";
import { StudentPickerModal } from "@/components/student/StudentPickerModal";
import { analyticsService, type DateRange, type SchoolQuestionStat } from "@/services/analytics";
import { lectureService } from "@/services/lecture";
import { examPaperService } from "@/services/examPaper";
import { quotaService } from "@/services/quota";
import { MathHtml } from "@/components/ui/MathHtml";
import { toast } from "@/stores/ui";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { ResizableSidebarLayout } from "@/components/layout/ResizableSidebarLayout";
import { SearchableTree } from "@/components/tree/SearchableTree";
import { QuestionExpandedDetails } from "@/components/question/QuestionExpandedDetails";
import { QuestionActionsBar } from "@/components/question/QuestionActionsBar";
import { BasketCountBadge } from "@/components/basket/BasketCountBadge";
import { QuestionBasketModal } from "@/components/basket/QuestionBasketModal";
import { TagSettings } from "@/components/question/TagSettings";
import { useTagPrefsStore } from "@/stores/tagPrefs";
import { useSchoolResourceOptions } from "@/hooks/useSchoolResourceOptions";
import { useQuestionTypeOptions } from "@/hooks/useQuestionTypeOptions";
import { useQuestionMetadataOptions } from "@/hooks/useQuestionMetadataOptions";
import type { Question, TreeNode, Student, SchoolClass, PersonalClass, FilterLogic, AnswerRecord, AnswerScore, Lecture, LectureSection, ExamPaper, ResourceSemester, QuestionSearchField, UserQuotaSnapshot } from "@/types";
import { cn } from "@/lib/utils";
import { questionCategories } from "@/lib/question-category-detection";
import { getQuestionOptionGridColumns } from "@/lib/question-option-layout";
import { inferScore } from "@/services/analytics";
import { generateQuestionDocx } from "@/lib/docx";
import { treeNameMap } from "@/lib/basket-audience";
import { useSiblingClassRoster } from "@/hooks/useSiblingClassRoster";
import { siblingStudentIdsFromRoster, type SiblingClassRoster } from "@/lib/sibling-class-roster";
import { QuestionStudentUsage } from "./QuestionStudentUsage";

const QuestionDetail = lazy(() => import("@/components/question/QuestionDetail"));
const QuestionEditor = lazy(() => import("@/components/question/QuestionEditor"));
const QuestionAdaptationModal = lazy(() => import("@/components/question/QuestionAdaptationModal"));
const QuestionDemonstrationsModal = lazy(() => import("@/components/question/QuestionDemonstrationsModal"));
const QuestionLinksModal = lazy(() => import("@/components/question/QuestionLinksModal"));
const QuestionVideoModal = lazy(() => import("@/components/question/QuestionVideoModal"));
const RelatedQuestionsModal = lazy(() => import("@/components/question/RelatedQuestionsModal"));
const QuickEditModal = lazy(() => import("@/components/question/QuickEditModal"));
const ShareModal = lazy(() => import("@/components/question/ShareModal"));

type Mode = "manage" | "use";
type SortKey = "usage" | "weakness" | "recommendation" | "newest" | "recentUse";
type LeftTab = "chapter" | "knowledge" | "method" | "error";
type TrainingStatusFilter = "all" | "trained" | "untrained";

const difficultyOptions = [
  { value: 1, label: "简单" },
  { value: 2, label: "较易" },
  { value: 3, label: "中等" },
  { value: 4, label: "较难" },
  { value: 5, label: "困难" },
];

const searchFieldOptions: { value: QuestionSearchField; label: string }[] = [
  { value: "stem", label: "题干" },
  { value: "analysis", label: "解析" },
  { value: "summary", label: "总结" },
  { value: "referenceTranslation", label: "参考译文" },
  { value: "remark", label: "备注" },
];

const difficultyLabel = ["", "简单", "较易", "中等", "较难", "困难"];

const sortOptions: { value: SortKey; label: string; icon: React.ReactNode }[] = [
  { value: "usage", label: "使用次数", icon: <TrendingUp className="w-3.5 h-3.5" /> },
  { value: "recentUse", label: "最新使用", icon: <Clock className="w-3.5 h-3.5" /> },
  { value: "weakness", label: "学生薄弱优先", icon: <Sparkles className="w-3.5 h-3.5" /> },
  { value: "recommendation", label: "推荐程度", icon: <Star className="w-3.5 h-3.5" /> },
  { value: "newest", label: "最新创建", icon: <Calendar className="w-3.5 h-3.5" /> },
];

type TimeRangeKey = "all" | "1month" | "2month" | "3month" | "6month" | "1year" | "2year";

const timeRangeOptions: { value: TimeRangeKey; label: string }[] = [
  { value: "all", label: "全部时间" },
  { value: "1month", label: "一个月内" },
  { value: "2month", label: "两个月内" },
  { value: "3month", label: "三个月内" },
  { value: "6month", label: "半年内" },
  { value: "1year", label: "一年内" },
  { value: "2year", label: "两年内" },
];

function adjustDirectorySelectionForDescendants(
  tree: TreeNode | null,
  checkedIds: string[],
  includeDescendants: boolean,
): string[] {
  if (!tree || checkedIds.length === 0) return checkedIds;
  const checked = new Set(checkedIds);
  const next: string[] = [];

  const visit = (node: TreeNode, ancestorSelected: boolean) => {
    const selected = checked.has(node.id);
    if (includeDescendants) {
      if (selected || ancestorSelected) next.push(node.id);
    } else if (selected && !ancestorSelected) {
      next.push(node.id);
    }
    node.children.forEach((child) => visit(child, ancestorSelected || selected));
  };

  visit(tree, false);
  return next;
}

function getDateRange(key: TimeRangeKey): DateRange | undefined {
  if (key === "all") return undefined;
  const now = new Date();
  const start = new Date();
  switch (key) {
    case "1month":
      start.setMonth(now.getMonth() - 1);
      break;
    case "2month":
      start.setMonth(now.getMonth() - 2);
      break;
    case "3month":
      start.setMonth(now.getMonth() - 3);
      break;
    case "6month":
      start.setMonth(now.getMonth() - 6);
      break;
    case "1year":
      start.setFullYear(now.getFullYear() - 1);
      break;
    case "2year":
      start.setFullYear(now.getFullYear() - 2);
      break;
  }
  return { start: start.toISOString(), end: now.toISOString() };
}

interface QuestionBankPageProps {
  selectedQuestionIds?: Set<string>;
  donatedQuestionIds?: Set<string>;
  donationLockedQuestionIds?: Set<string>;
  onToggleSelection?: (question: Question) => void;
  onQuestionDeleted?: (questionId: string) => void;
  refreshToken?: number;
  studentIds?: string[];
  resourceStudents?: ReadonlyArray<Pick<Student, "id" | "name" | "classId">>;
  onStudentIdsChange?: (ids: string[]) => void;
  hideStudentPicker?: boolean;
}

export default function QuestionBankPage({
  selectedQuestionIds,
  donatedQuestionIds,
  donationLockedQuestionIds,
  onToggleSelection,
  onQuestionDeleted,
  refreshToken = 0,
  studentIds,
  resourceStudents,
  onStudentIdsChange,
  hideStudentPicker = false,
}: QuestionBankPageProps = {}) {
  const { teacher } = useAuthStore();
  const [firstPageScope, setFirstPageScope] = useState("");
  const activeSubject = activeTeacherSubject(teacher);
  const visibleSearchFieldOptions = searchFieldOptions.filter((option) =>
    option.value !== "referenceTranslation" || activeSubject === "语文" || activeSubject === "英语");
  const resourceScope = useMemo(() => teacher ? { teacherId: teacher.id, schoolId: teacher.schoolId || undefined, subject: activeSubject || undefined } : null, [teacher, activeSubject]);
  const scopeKey = resourceScope ? resourceCacheKey("scope", resourceScope, null) : "";
  const firstPageReady = !!scopeKey && firstPageScope === scopeKey;
  const metadataSchoolId = firstPageReady ? teacher?.schoolId : undefined;
  const enabledTreeKinds = useMemo(() => knowledgeTreeKinds
    .map(({ kind }) => kind)
    .filter((kind) => isKnowledgeTreeEnabled(teacher, kind)), [teacher]);
  const isTreeEnabled = useCallback((kind: LeftTab) => enabledTreeKinds.includes(kind), [enabledTreeKinds]);
  const hasEnabledTree = enabledTreeKinds.length > 0;
  const { gradeOptions, schoolYearOptions, semesterOptions } = useSchoolResourceOptions(metadataSchoolId);
  const { options: questionTypeOptions, getLabel: getQuestionTypeLabel } = useQuestionTypeOptions(metadataSchoolId, activeSubject);
  const {
    sourceOptions,
    categoryOptions,
    getSourceLabel,
    getCategoryLabel,
    normalizeCategory,
    expandCategoryFilter,
  } = useQuestionMetadataOptions(metadataSchoolId);
  const tagPrefs = useTagPrefsStore((state) => state.prefs);
  const [leftTab, setLeftTab] = useState<LeftTab>("chapter");
  const visibleLeftTab = isTreeEnabled(leftTab) ? leftTab : enabledTreeKinds[0] || "chapter";
  const [directoryCollapsed, setDirectoryCollapsed] = useState(false);

  const [questions, setQuestions] = useState<Question[]>([]);
  const [subjectTarget, setSubjectTarget] = useState<ResourceSubjectTarget | null>(null);
  const [schoolQuestionStats, setSchoolQuestionStats] = useState<Map<string, SchoolQuestionStat>>(new Map());
  const [totalQuestionCount, setTotalQuestionCount] = useState(0);
  const [quota, setQuota] = useState<UserQuotaSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const questionsLoadIdRef = useRef(0);
  const [keyword, setKeyword] = useState("");
  const [submittedKeyword, setSubmittedKeyword] = useState("");
  const [searchFields, setSearchFields] = useState<QuestionSearchField[]>([]);

  const [directoryReloadToken, setDirectoryReloadToken] = useState(0);
  const [otherLoadErrors, setOtherLoadErrors] = useState<string[]>([]);
  const sharedDirectoryKind = isTreeEnabled(visibleLeftTab) ? visibleLeftTab as SharedDirectoryKind : null;
  const { tree: chapterTree, error: chapterDirectoryError } = useQuestionDirectory(resourceScope, sharedDirectoryKind === "chapter" ? "chapter" : null, directoryReloadToken + refreshToken);
  const { tree: knowledgeTree, error: knowledgeDirectoryError } = useQuestionDirectory(resourceScope, sharedDirectoryKind === "knowledge" ? "knowledge" : null, directoryReloadToken + refreshToken);
  const { tree: methodTree, error: methodDirectoryError } = useQuestionDirectory(resourceScope, sharedDirectoryKind === "method" ? "method" : null, directoryReloadToken + refreshToken);
  const { tree: errorTree, error: errorDirectoryError } = useQuestionDirectory(resourceScope, sharedDirectoryKind === "error" ? "error" : null, directoryReloadToken + refreshToken);
  const directoryLoadErrors = [...otherLoadErrors, chapterDirectoryError && "章节课", knowledgeDirectoryError && "知识点", methodDirectoryError && "思想方法", errorDirectoryError && "错因库"].filter((value): value is string => Boolean(value));
  const setChapterTree = useCallback((tree: TreeNode) => { if (resourceScope) writeQuestionDirectory(resourceScope, "chapter", tree); }, [resourceScope]);
  const setKnowledgeTree = useCallback((tree: TreeNode) => { if (resourceScope) writeQuestionDirectory(resourceScope, "knowledge", tree); }, [resourceScope]);
  const setMethodTree = useCallback((tree: TreeNode) => { if (resourceScope) writeQuestionDirectory(resourceScope, "method", tree); }, [resourceScope]);
  const setErrorTree = useCallback((tree: TreeNode) => { if (resourceScope) writeQuestionDirectory(resourceScope, "error", tree); }, [resourceScope]);
  const [checkedChapters, setCheckedChapters] = useState<string[]>([]);
  const [checkedKnowledge, setCheckedKnowledge] = useState<string[]>([]);
  const [checkedMethods, setCheckedMethods] = useState<string[]>([]);
  const [checkedErrors, setCheckedErrors] = useState<string[]>([]);
  const [chapterLogic, setChapterLogic] = useState<FilterLogic>("or");
  const [knowledgeLogic, setKnowledgeLogic] = useState<FilterLogic>("or");
  const [methodLogic, setMethodLogic] = useState<FilterLogic>("or");
  const [errorLogic, setErrorLogic] = useState<FilterLogic>("or");
  const [includeDescendants, setIncludeDescendants] = useState(true);
  const [showDirectoryCounts, setShowDirectoryCounts] = useState(false);
  const [showDirectoryDone, setShowDirectoryDone] = useState(false);
  const [showDirectoryPending, setShowDirectoryPending] = useState(false);
  const [showDirectoryBasket, setShowDirectoryBasket] = useState(false);
  const [annotatedDirectory, setAnnotatedDirectory] = useState<{ type: LeftTab; tree: TreeNode } | null>(null);
  const [noChapter, setNoChapter] = useState(false);
  const [noKnowledge, setNoKnowledge] = useState(false);
  const [noMethod, setNoMethod] = useState(false);

  const [selectedDifficulties, setSelectedDifficulties] = useState<number[]>([]);
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [selectedGrade, setSelectedGrade] = useState<string>("");
  const [selectedYear, setSelectedYear] = useState<string>("");
  const [selectedSemester, setSelectedSemester] = useState<string>("");
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [manualSort, setSortKey] = useState<SortKey | null>(null);
  const sortKey = manualSort ?? "newest";
  const facetKind: QuestionDirectoryKind | null = visibleLeftTab === "error" ? null : visibleLeftTab;
  const facetActive = Boolean(facetKind && isTreeEnabled(facetKind) && (
    facetKind === "chapter" ? checkedChapters.length : facetKind === "knowledge" ? checkedKnowledge.length : checkedMethods.length));
  const [refinement, setRefinement] = useState<{ kind: QuestionDirectoryKind; ids: string[] } | null>(null);
  const refinementIds = useMemo(() => facetActive && refinement?.kind === facetKind ? refinement.ids : [], [facetActive, refinement, facetKind]);
  const [facets, setFacets] = useState<QuestionDirectoryFacet[]>([]);
  const [facetsExpanded, setFacetsExpanded] = useState(false);

  const [detailQuestion, setDetailQuestion] = useState<Question | null>(null);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [basketsLoading, setBasketsLoading] = useState(true);
  const [metadataReloadToken, setMetadataReloadToken] = useState(0);
  const [baskets, setBaskets] = useState<{ id: string; name: string; isDefault?: boolean; questionIds?: string[] }[]>([]);
  const [addToBasketFor, setAddToBasketFor] = useState<Question | null>(null);

  // 章节、知识点和思想方法名称映射（用于卡片显示）
  const [pageDirectoryNames, setPageDirectoryNames] = useState<QuestionPageDirectoryNames | undefined>();
  const chapterMap = useMemo(() => new Map([...Object.entries(pageDirectoryNames?.chapter || {}), ...(chapterTree ? treeNameMap(chapterTree) : [])]), [pageDirectoryNames, chapterTree]);
  const knowledgeMap = useMemo(() => new Map([...Object.entries(pageDirectoryNames?.knowledge || {}), ...(knowledgeTree ? treeNameMap(knowledgeTree) : [])]), [pageDirectoryNames, knowledgeTree]);
  const methodMap = useMemo(() => new Map([...Object.entries(pageDirectoryNames?.method || {}), ...(methodTree ? treeNameMap(methodTree) : [])]), [pageDirectoryNames, methodTree]);

  const [showStudentPicker, setShowStudentPicker] = useState(false);
  const [localStudentIds, setLocalStudentIds] = useState<string[]>([]);
  const selectedStudentIds = studentIds ?? localStudentIds;
  const setSelectedStudentIds = (ids: string[]) => {
    if (studentIds !== undefined) onStudentIdsChange?.(ids);
    else setLocalStudentIds(ids);
  };
  const [students, setStudents] = useState<Student[]>([]);
  const [schoolClasses, setSchoolClasses] = useState<SchoolClass[]>([]);
  const [personalClasses, setPersonalClasses] = useState<PersonalClass[]>([]);
  const [followedStudentIds, setFollowedStudentIds] = useState<Set<string>>(new Set());
  const [sameQuestionIds, setSameQuestionIds] = useState<Record<string, string[]>>({});

  const hasSelectedStudents = selectedStudentIds.length > 0;
  const mode: Mode = hasSelectedStudents ? "use" : "manage";

  // 选中学学生的答题记录（题库使用模式下用于在题目上方显示答题情况）
  const [studentAnswerRecords, setStudentAnswerRecords] = useState<AnswerRecord[]>([]);
  const [pendingQuestionAssignments, setPendingQuestionAssignments] = useState<Array<{ studentId: string; questionId: string }>>([]);
  const pendingQuestionKeys = useMemo(
    () => new Set(pendingQuestionAssignments.map((item) => `${item.studentId}:${item.questionId}`)),
    [pendingQuestionAssignments],
  );
  const [excludeDone, setExcludeDone] = useState(true);
  const [showSiblingDone, setShowSiblingDone] = useState(false);
  const [siblingRoster, setSiblingRoster] = useState<SiblingClassRoster | null>(null);
  const [siblingRosterReady, setSiblingRosterReady] = useState(false);
  const [siblingRosterLoading, setSiblingRosterLoading] = useState(false);
  // 最近一次加载是否已应用“兄弟班级做过的题”白名单（用于空状态文案）。
  const [siblingWhitelistApplied, setSiblingWhitelistApplied] = useState(false);
  const [showDoneOnly, setShowDoneOnly] = useState(false);
  const loadSiblingRoster = useSiblingClassRoster(teacher?.schoolId);
  // “兄弟班级做过的题”子选项（#1768）：只看“所选班级没做过、但同年级其它班级做过”的题目。
  // 它挂在“自动排除做过和待做的题目”下，默认不选，只有父选项生效时才启用；
  // 父选项负责保证“所选班级没做过”，本子选项负责取兄弟班级已做题目的交集。
  const siblingDoneFilterActive = mode === "use" && excludeDone && !showDoneOnly
    && showSiblingDone && selectedStudentIds.length > 0;
  // 兄弟班级学生 ID：仅在勾选“兄弟班级做过的题”且父选项生效时使用。
  const siblingStudentIds = useMemo(() => {
    if (!siblingRoster || !siblingDoneFilterActive) return [];
    const knownStudents = [
      ...students.map((item) => ({ id: item.id, classId: item.classId })),
      ...(resourceStudents || []).map((item) => ({ id: item.id, classId: item.classId })),
    ];
    return siblingStudentIdsFromRoster(selectedStudentIds, knownStudents, siblingRoster);
  }, [siblingRoster, siblingDoneFilterActive, selectedStudentIds, students, resourceStudents]);
  const [timeRangeKey, setTimeRangeKey] = useState<TimeRangeKey>("all");
  const dateRange = useMemo(() => getDateRange(timeRangeKey), [timeRangeKey]);

  // 题库使用模式下：章节/知识点/备注显示开关
  const [showChapter, setShowChapter] = useState(true);
  const [showKnowledge, setShowKnowledge] = useState(true);
  const [showRemark, setShowRemark] = useState(true);
  const [showStudentAnswers, setShowStudentAnswers] = useState(true);
  const [trainingStatus, setTrainingStatus] = useState<TrainingStatusFilter>("all");

  // 相关题目弹窗
  const [relatedModal, setRelatedModal] = useState<{
    open: boolean;
    title: string;
    description?: string;
    filterType: "chapter" | "knowledge" | "keyword";
    filterValue: string;
  } | null>(null);

  // 快速编辑弹窗
  const [quickEditQuestion, setQuickEditQuestion] = useState<Question | null>(null);

  // 分享弹窗
  const [shareQuestion, setShareQuestion] = useState<Question | null>(null);

  const [adaptingQuestion, setAdaptingQuestion] = useState<Question | null>(null);
  const [demonstrationQuestion, setDemonstrationQuestion] = useState<Question | null>(null);
  const [linksQuestion, setLinksQuestion] = useState<Question | null>(null);
  const [videoQuestion, setVideoQuestion] = useState<Question | null>(null);

  // 替换题目弹窗
  const [replaceQuestion, setReplaceQuestion] = useState<Question | null>(null);
  const [replaceForm, setReplaceForm] = useState<{
    stem: string;
    options: string[];
    answer: string;
    analysis: string;
    difficulty: number;
    recommendation: number;
  } | null>(null);
  const [replaceSaving, setReplaceSaving] = useState(false);

  // 讲义/试卷体积较大，仅在学情模式或查看使用记录时按需加载。
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [examPapers, setExamPapers] = useState<ExamPaper[]>([]);
  const [usageResourcesLoaded, setUsageResourcesLoaded] = useState(false);
  const [usageResourcesLoading, setUsageResourcesLoading] = useState(false);

  // 使用次数详情弹窗
  const [usageDetailModal, setUsageDetailModal] = useState<{
    open: boolean;
    question: Question;
  } | null>(null);

  // 分页状态
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const navigate = useNavigate();

  const hasFilter =
    (isTreeEnabled("chapter") && checkedChapters.length > 0) ||
    (isTreeEnabled("knowledge") && checkedKnowledge.length > 0) ||
    (isTreeEnabled("method") && checkedMethods.length > 0) ||
    (isTreeEnabled("error") && checkedErrors.length > 0) ||
    (isTreeEnabled("chapter") && noChapter) ||
    (isTreeEnabled("knowledge") && noKnowledge) ||
    (isTreeEnabled("method") && noMethod) ||
    selectedDifficulties.length > 0 ||
    selectedTypes.length > 0 ||
    selectedGrade ||
    selectedYear ||
    selectedSemester ||
    selectedSources.length > 0 ||
    selectedCategories.length > 0 ||
    (isTreeEnabled("knowledge") && trainingStatus !== "all") ||
    keyword || submittedKeyword ||
    searchFields.length > 0 ||
    selectedStudentIds.length > 0;

  const expandedCategoryKey = JSON.stringify(expandCategoryFilter(selectedCategories));
  const loadQuestions = useCallback(async () => {
    const loadId = ++questionsLoadIdRef.current;
    if (!teacher) return;
    setLoading(true);

    try {
      let excludeIds: string[] = [];
      // 兄弟班级做过的题白名单（#1768）；null 表示不限制（子选项未生效或名单尚未就绪）。
      let onlyQuestionIds: string[] | null = null;
      const doneOnly = mode === "use" && showDoneOnly && selectedStudentIds.length > 0;
      const answeredOnlyIds = doneOnly ? new Set(await analyticsService.getAnsweredQuestionIds(selectedStudentIds, dateRange)) : null;
      if (mode === "use" && !doneOnly && excludeDone && selectedStudentIds.length > 0) {
        // “做过”在本页统一包含同类变式题（includeSimilar），与“自动排除做过和待做的题目”一致。
        const siblingReady = siblingDoneFilterActive && siblingRosterReady;
        const [answeredIds, pendingAssignments, siblingAnsweredIds] = await Promise.all([
          analyticsService.getAnsweredQuestionIds(selectedStudentIds, dateRange, true),
          analyticsService.listPendingQuestionAssignments(selectedStudentIds),
          // 名单未就绪时返回 null（不限制），避免把“加载中”误判成“兄弟班级没做过题”。
          // 名单已就绪但没有兄弟班级学生时返回空集合，表示确实没有符合条件的题目。
          siblingReady
            ? (siblingStudentIds.length > 0
              ? analyticsService.getAnsweredQuestionIds(siblingStudentIds, dateRange, true).catch(() => {
                if (questionsLoadIdRef.current === loadId) {
                  toast.error("兄弟班级做题情况加载失败", "已恢复显示所选班级未做过的全部题目");
                }
                return null;
              })
              : Promise.resolve(new Set<string>()))
            : Promise.resolve(null),
        ]);
        // 所选班级（所选学生）已做或待做的题目：始终排除。
        excludeIds = Array.from(new Set([
          ...answeredIds,
          ...pendingAssignments.map((item) => item.questionId),
        ]));
        if (siblingReady && siblingAnsweredIds) {
          // #1768：“兄弟班级做过的题”= 所选班级没做过，但同年级其它班级做过的题。
          // 取兄弟班级已做题目的白名单（交集）；所选班级已做/待做的题目仍由 excludeIds 排除。
          onlyQuestionIds = [...siblingAnsweredIds];
        }
      }

      const filter = {
        teacherId: teacher.id,
        keyword: submittedKeyword,
        searchFields,
        chapterIds: isTreeEnabled("chapter") ? checkedChapters : [],
        chapterLogic,
        knowledgePointIds: isTreeEnabled("knowledge") ? checkedKnowledge : [],
        knowledgeLogic,
        thoughtMethodIds: isTreeEnabled("method") ? checkedMethods : [],
        methodLogic,
        errorReasonIds: isTreeEnabled("error") ? checkedErrors : [],
        errorReasonLogic: errorLogic,
        noChapter: isTreeEnabled("chapter") && noChapter,
        noKnowledge: isTreeEnabled("knowledge") && noKnowledge,
        noMethod: isTreeEnabled("method") && noMethod,
        difficulty: selectedDifficulties,
        type: selectedTypes as any,
        grade: selectedGrade || undefined,
        schoolYear: selectedYear || undefined,
        semester: (selectedSemester || undefined) as ResourceSemester | undefined,
        sourceType: selectedSources,
        category: JSON.parse(expandedCategoryKey) as string[],
        excludeQuestionIds: excludeIds,
      };

      const criteria: QuestionPageCriteria = {};
      if (facetActive && facetKind) {
        criteria.directory = { kind: facetKind, requiredIds: refinementIds, preferFewer: manualSort === null };
      }
      if (answeredOnlyIds) criteria.answeredOnlyIds = [...answeredOnlyIds];
      if (onlyQuestionIds) criteria.onlyQuestionIds = onlyQuestionIds;
      if (mode === "use" && selectedStudentIds.length > 0 && isTreeEnabled("knowledge") && trainingStatus !== "all") {
        criteria.trainingStatus = trainingStatus;
        criteria.mastery = await analyticsService.getKnowledgeMastery(selectedStudentIds, teacher.schoolId!, dateRange);
      } else if (mode === "use" && selectedStudentIds.length > 0 && sortKey === "weakness") {
        criteria.weakness = [...await analyticsService.getQuestionWeaknessScore(teacher.schoolId!, selectedStudentIds, dateRange)];
      }
      if (questionsLoadIdRef.current !== loadId) return;
      const cacheKey = resourceCacheKey("question", {
        teacherId: teacher.id, schoolId: teacher.schoolId || undefined, subject: activeSubject || undefined,
      }, { filter, currentPage, pageSize, sortKey, ...(criteria.directory ? { directory: criteria.directory } : {}) });
      const cached = mode === "manage" ? readResourceCache<QuestionPage>(cacheKey) : null;
      if (cached && Array.isArray(cached.items) && Number.isFinite(cached.total)) {
        setQuestions(cached.items);
        setPageDirectoryNames(cached.directoryNames);
        setFacets(cached.directoryFacets || []);
        setTotalQuestionCount(cached.total);
        setLoading(false);
      }
      const page = Object.keys(criteria).length > 0
        ? await questionService.listQuestionPage(filter, currentPage, pageSize, sortKey, criteria)
        : await questionService.listQuestionPage(filter, currentPage, pageSize, sortKey);
      if (questionsLoadIdRef.current !== loadId) return;
      setQuestions(page.items);
      setPageDirectoryNames(page.directoryNames);
      setFacets(page.directoryFacets || []);
      setTotalQuestionCount(page.total);
      setSiblingWhitelistApplied(onlyQuestionIds !== null);
      if (mode === "manage") writeResourceCache(cacheKey, page);
    } catch (error) {
      if (questionsLoadIdRef.current === loadId) {
        console.error("加载题库失败", error);
        setSiblingWhitelistApplied(false);
      }
    } finally {
      if (questionsLoadIdRef.current === loadId) {
        setLoading(false);
        setFirstPageScope(resourceCacheKey("scope", { teacherId: teacher.id, schoolId: teacher.schoolId || undefined, subject: activeSubject || undefined }, null));
      }
    }
  }, [
    teacher, submittedKeyword, searchFields, checkedChapters, checkedKnowledge, checkedMethods, checkedErrors, chapterLogic, knowledgeLogic, methodLogic, errorLogic,
    noChapter, noKnowledge, noMethod,
    selectedDifficulties, selectedTypes, selectedGrade, selectedYear, selectedSemester,
    selectedSources, expandedCategoryKey, mode, selectedStudentIds, excludeDone, showDoneOnly, siblingStudentIds, siblingDoneFilterActive, siblingRosterReady, sortKey, trainingStatus, dateRange,
    currentPage, pageSize, isTreeEnabled, facetKind, facetActive, refinementIds, manualSort, activeSubject,
  ]);

  useEffect(() => {
    if (activeSubject === "语文" || activeSubject === "英语") return;
    setSearchFields((current) => current.includes("referenceTranslation")
      ? current.filter((field) => field !== "referenceTranslation") : current);
  }, [activeSubject]);

  useEffect(() => {
    if ((selectedStudentIds.length === 0 || !isTreeEnabled("knowledge")) && trainingStatus !== "all") {
      setTrainingStatus("all");
    }
  }, [selectedStudentIds.length, trainingStatus, isTreeEnabled]);

  useEffect(() => {
    if (!isTreeEnabled(leftTab)) setLeftTab(enabledTreeKinds[0] || "chapter");
    if (!isTreeEnabled("chapter")) { setCheckedChapters((current) => current.length ? [] : current); setNoChapter(false); }
    if (!isTreeEnabled("knowledge")) { setCheckedKnowledge((current) => current.length ? [] : current); setNoKnowledge(false); }
    if (!isTreeEnabled("method")) { setCheckedMethods((current) => current.length ? [] : current); setNoMethod(false); }
    if (!isTreeEnabled("error")) setCheckedErrors((current) => current.length ? [] : current);
  }, [teacher?.id, isTreeEnabled, enabledTreeKinds, leftTab]);

  useEffect(() => {
    setPageDirectoryNames(undefined);
    setFacets([]);
    setRefinement(null);
    setQuestions([]); setTotalQuestionCount(0);
    setBaskets([]); setBasketsLoading(true); setQuota(null); setSchoolQuestionStats(new Map());
  }, [scopeKey]);

  useEffect(() => {
    if (!teacher || !firstPageReady) return;
    let cancelled = false;
    setBasketsLoading(true);
    void quotaService.getQuota(teacher.id).then((value) => { if (!cancelled) setQuota(value); }).catch(() => undefined);
    void basketService.listBaskets(teacher.id)
      .then((items) => {
        if (!cancelled) setBaskets(items.map((basket) => ({
          id: basket.id, name: basket.name, isDefault: basket.isDefault,
          questionIds: basket.questionIds,
        })));
      }).catch(() => {
        if (!cancelled) setOtherLoadErrors((errors) => [...new Set([...errors, "资源篮"])]);
      }).finally(() => { if (!cancelled) setBasketsLoading(false); });
    return () => { cancelled = true; };
  }, [teacher, firstPageReady, directoryReloadToken, metadataReloadToken, refreshToken]);

  useEffect(() => {
    // Student data is only required after opening the picker or selecting students.
    // Loading every student's record on every ordinary question-bank visit delays
    // the essential paginated question request on larger schools.
    if (!teacher || (selectedStudentIds.length === 0 && !showStudentPicker)) return;
    let cancelled = false;
    void Promise.all([
      classService.listMyClasses(teacher.schoolId, teacher.id),
      classService.listMyStudents(teacher.schoolId, teacher.id),
    ]).then(([classes, students]) => {
      if (cancelled) return;
      setSchoolClasses(classes.filter((item): item is SchoolClass => item.type === "school"));
      setPersonalClasses(classes.filter((item): item is PersonalClass => item.type === "personal"));
      setStudents(students);
      setOtherLoadErrors((errors) => errors.filter((error) => error !== "学生"));
    }).catch(() => {
      if (cancelled) return;
      setSchoolClasses([]);
      setPersonalClasses([]);
      setStudents([]);
      setOtherLoadErrors((errors) => errors.includes("学生") ? errors : [...errors, "学生"]);
    });
    return () => { cancelled = true; };
  }, [teacher, selectedStudentIds.length, showStudentPicker]);

  // 勾选“兄弟班级做过的题”时，按同校同年级其它班级加载兄弟班级学生 ID。
  // 名单未就绪时不请求兄弟班级做题情况，避免把“尚无兄弟班级学生”误当成“兄弟班级没做过题”。
  useEffect(() => {
    if (!siblingDoneFilterActive) {
      setSiblingRoster(null);
      setSiblingRosterReady(false);
      setSiblingRosterLoading(false);
      return;
    }
    let cancelled = false;
    setSiblingRosterLoading(true);
    setSiblingRosterReady(false);
    void loadSiblingRoster()
      .then((roster) => {
        if (cancelled) return;
        setSiblingRoster(roster);
        setSiblingRosterReady(true);
        setSiblingRosterLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setSiblingRoster(null);
        setSiblingRosterReady(false);
        setSiblingRosterLoading(false);
        toast.error("兄弟班级名单加载失败", "已恢复显示所选班级未做过的全部题目");
      });
    return () => { cancelled = true; };
  }, [siblingDoneFilterActive, loadSiblingRoster]);

  // 切换所选学生后，“兄弟班级做过的题”回到默认不选，避免沿用上一批学生的口径。
  const selectedStudentKey = selectedStudentIds.join(",");
  useEffect(() => {
    setShowSiblingDone(false);
  }, [selectedStudentKey]);

  useEffect(() => {
    let cancelled = false;
    if (!teacher?.id || !hasSelectedStudents) {
      setFollowedStudentIds(new Set());
      return;
    }
    studentInteractionService.listFollowedStudentIds()
      .then((ids) => { if (!cancelled) setFollowedStudentIds(new Set(ids)); })
      .catch(() => { if (!cancelled) setFollowedStudentIds(new Set()); });
    return () => { cancelled = true; };
  }, [teacher?.id, hasSelectedStudents]);

  useEffect(() => {
    let cancelled = false;
    if (mode !== "use" || questions.length === 0) {
      setSameQuestionIds({});
      return;
    }
    const visible = questions;
    analyticsService.listSameQuestionIds(visible.map((item) => item.id))
      .then((ids) => { if (!cancelled) setSameQuestionIds(ids); })
      .catch(() => { if (!cancelled) setSameQuestionIds({}); });
    return () => { cancelled = true; };
  }, [mode, questions, currentPage, pageSize]);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  useEffect(() => () => { questionsLoadIdRef.current++; }, []);

  useEffect(() => {
    const schoolId = teacher?.schoolId;
    if (!firstPageReady || !teacher || !schoolId || questions.length === 0) {
      setSchoolQuestionStats(new Map());
      return;
    }

    let cancelled = false;
    const cacheKey = resourceCacheKey("question-stats", { teacherId: teacher.id, schoolId, subject: activeSubject || undefined }, questions.map((question) => question.id));
    const cached = readResourceCache<SchoolQuestionStat[]>(cacheKey, 30 * 1000);
    if (cached) setSchoolQuestionStats(new Map(cached.map((stat) => [stat.questionId, stat])));
    analyticsService.getSchoolQuestionStats(schoolId, questions.map((question) => question.id))
      .then((stats) => {
        if (!cancelled) {
          setSchoolQuestionStats(new Map(stats.map((stat) => [stat.questionId, stat])));
          writeResourceCache(cacheKey, stats);
        }
      })
      .catch(() => {
        if (!cancelled) setSchoolQuestionStats(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, [teacher, firstPageReady, questions, studentAnswerRecords, activeSubject]);

  useEffect(() => {
    if (refreshToken === 0) return;
    loadQuestions();
  }, [loadQuestions, refreshToken]);

  // 目录统计按需计算；默认只加载目录结构，不遍历题库或汇总学情。
  const directoryDoneEnabled = showDirectoryDone && selectedStudentIds.length > 0;
  const directoryPendingEnabled = showDirectoryPending && selectedStudentIds.length > 0;
  const needsDirectoryCounts = showDirectoryCounts || directoryDoneEnabled
    || directoryPendingEnabled || showDirectoryBasket;
  const basketQuestionIds = useMemo(
    () => Array.from(new Set(baskets.flatMap((basket) => basket.questionIds || []))),
    [baskets],
  );
  useEffect(() => {
    const base = visibleLeftTab === "chapter" ? chapterTree : visibleLeftTab === "knowledge" ? knowledgeTree : visibleLeftTab === "method" ? methodTree : errorTree;
    setAnnotatedDirectory(null);
    if (!base || !needsDirectoryCounts) return;

    let cancelled = false;
    analyticsService.annotateTreeWithStudentProgress(
      base,
      directoryDoneEnabled || directoryPendingEnabled ? selectedStudentIds : [],
      visibleLeftTab,
      directoryDoneEnabled ? dateRange : undefined,
      {
        includeDone: directoryDoneEnabled,
        includePending: directoryPendingEnabled,
        basketQuestionIds: showDirectoryBasket ? basketQuestionIds : undefined,
      },
    ).then((tree) => {
      if (!cancelled) setAnnotatedDirectory({ type: visibleLeftTab, tree });
    }).catch(() => {
      if (!cancelled) setAnnotatedDirectory(null);
    });
    return () => { cancelled = true; };
  }, [
    visibleLeftTab, chapterTree, knowledgeTree, methodTree, errorTree, needsDirectoryCounts,
    directoryDoneEnabled, directoryPendingEnabled, selectedStudentIds, dateRange,
    showDirectoryBasket, basketQuestionIds, questions, studentAnswerRecords,
    pendingQuestionAssignments,
  ]);

  // 拉取选中学生的答题记录和文档使用对象派生的“待做”题目。
  useEffect(() => {
    if (mode !== "use" || selectedStudentIds.length === 0) {
      setStudentAnswerRecords([]);
      setPendingQuestionAssignments([]);
      return;
    }
    Promise.all([
      analyticsService.listAnswerRecordsByStudents(selectedStudentIds, dateRange),
      analyticsService.listPendingQuestionAssignments(selectedStudentIds),
    ])
      .then(([records, pendingAssignments]) => {
        setStudentAnswerRecords(records);
        setPendingQuestionAssignments(pendingAssignments);
      })
      .catch(() => {
        setStudentAnswerRecords([]);
        setPendingQuestionAssignments([]);
      });
  }, [mode, selectedStudentIds, dateRange]);

  const loadUsageResources = useCallback(async () => {
    if (!teacher?.id || usageResourcesLoaded || usageResourcesLoading) return;
    setUsageResourcesLoading(true);
    try {
      const [nextLectures, nextExamPapers] = await Promise.all([
        lectureService.listLectures({ teacherId: teacher.id }),
        examPaperService.listPapers({ teacherId: teacher.id }),
      ]);
      setLectures(nextLectures);
      setExamPapers(nextExamPapers);
      setUsageResourcesLoaded(true);
    } finally {
      setUsageResourcesLoading(false);
    }
  }, [teacher?.id, usageResourcesLoaded, usageResourcesLoading]);

  // 学情模式需要判断题目是否已在选中学生的讲义中使用；默认管理模式无需预取。
  useEffect(() => {
    if (selectedStudentIds.length === 0) return;
    void loadUsageResources();
  }, [loadUsageResources, selectedStudentIds.length]);

  // 初始化替换题目的表单
  useEffect(() => {
    if (replaceQuestion) {
      setReplaceForm({
        stem: replaceQuestion.stem,
        options: replaceQuestion.options ? [...replaceQuestion.options] : [],
        answer: replaceQuestion.answer,
        analysis: replaceQuestion.analysis,
        difficulty: replaceQuestion.difficulty,
        recommendation: replaceQuestion.recommendation,
      });
      setReplaceSaving(false);
    } else {
      setReplaceForm(null);
    }
  }, [replaceQuestion]);

  // 递归检查讲义章节是否包含某题目
  const sectionContainsQuestion = useCallback((sections: LectureSection[], questionId: string): boolean => {
    for (const sec of sections) {
      if (sec.questionId === questionId) return true;
      if (sec.children && sec.children.length > 0) {
        if (sectionContainsQuestion(sec.children, questionId)) return true;
      }
    }
    return false;
  }, []);

  // 获取使用了某题目的讲义列表
  const getLecturesUsingQuestion = useCallback((questionId: string): Lecture[] => {
    return lectures.filter((l) => sectionContainsQuestion(l.sections, questionId));
  }, [lectures, sectionContainsQuestion]);

  const getExamPapersUsingQuestion = useCallback((questionId: string): ExamPaper[] => {
    return examPapers.filter((paper) => paper.questions.some((question) => question.questionId === questionId));
  }, [examPapers]);

  // 判断某题目是否处于选中学生当前文档使用对象中。
  const isQuestionUsedBySelectedStudents = useCallback((questionId: string): boolean => {
    if (selectedStudentIds.length === 0) return false;
    return selectedStudentIds.some((studentId) => pendingQuestionKeys.has(`${studentId}:${questionId}`));
  }, [pendingQuestionKeys, selectedStudentIds]);

  const getSelectedStudentNames = useCallback((): string => {
    if (selectedStudentIds.length === 0) return "";
    const selected = students.filter((s) => selectedStudentIds.includes(s.id));
    if (selected.length === 0) return `${selectedStudentIds.length}人`;
    if (selected.length <= 3) {
      return selected.map((s) => s.name).join("、");
    }
    return `${selected[0].name}等${selected.length}人`;
  }, [selectedStudentIds, students]);

  const toggleDifficulty = (d: number) => {
    setSelectedDifficulties((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d],
    );
  };

  const toggleType = (t: string) => {
    setSelectedTypes((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t],
    );
  };

  const toggleSource = (s: string) => {
    setSelectedSources((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s],
    );
  };

  const toggleCategory = (c: string) => {
    setSelectedCategories((prev) =>
      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c],
    );
  };

  const toggleSearchField = (field: QuestionSearchField) => {
    setSearchFields((prev) =>
      prev.includes(field) ? prev.filter((value) => value !== field) : [...prev, field],
    );
  };

  const clearAllFilters = () => {
    setKeyword("");
    setSubmittedKeyword("");
    setSearchFields([]);
    setCheckedChapters([]);
    setRefinement(null);
    setCheckedKnowledge([]);
    setCheckedMethods([]);
    setCheckedErrors([]);
    setNoChapter(false);
    setNoKnowledge(false);
    setNoMethod(false);
    setSelectedDifficulties([]);
    setSelectedTypes([]);
    setSelectedGrade("");
    setSelectedYear("");
    setSelectedSemester("");
    setSelectedSources([]);
    setSelectedCategories([]);
    setTrainingStatus("all");
    setSelectedStudentIds([]);
  };

  const refreshBaskets = useCallback(async () => {
    if (!teacher) return;
    const bs = await basketService.listBaskets(teacher.id);
    setBaskets(bs.map((b) => ({ id: b.id, name: b.name, isDefault: b.isDefault, questionIds: b.questionIds })));
  }, [teacher]);

  const handleBasketsSaved = useCallback(async () => {
    await refreshBaskets();
    setMetadataReloadToken((value) => value + 1);
  }, [refreshBaskets]);

  const handleAddToDefaultBasket = async (question: Question) => {
    if (!teacher) return;
    const result = await basketService.addQuestionToDefault(teacher.id, question.id);
    if (result) {
      toast.success(`已加入默认试题篮「${result.name}」`);
      await refreshBaskets();
    } else {
      toast.info("暂无默认试题篮，请先在试题篮页面设置");
    }
  };

  const handleRemoveFromDefaultBasket = async (question: Question) => {
    if (!teacher || !defaultBasket) return;
    await basketService.removeQuestion(defaultBasket.id, question.id);
    toast.success(`已从默认试题篮「${defaultBasket.name}」移除`);
    await refreshBaskets();
  };

  const defaultBasket = useMemo(() => baskets.find((b) => b.isDefault), [baskets]);

  const reloadAfterMutation = () => {
    setMetadataReloadToken((value) => value + 1);
    void loadQuestions();
  };

  const handleDeleteQuestion = async (question: Question) => {
    if (!confirm(`确定要删除这道题目吗？\n\n${question.stem.slice(0, 50)}...`)) return;
    try {
      await questionService.deleteQuestion(question.id);
      toast.success("题目已删除");
      onQuestionDeleted?.(question.id);
      reloadAfterMutation();
    } catch (e: any) {
      toast.error("删除失败", e?.message);
    }
  };

  const handleUpdateStudentAnswer = async (studentId: string, questionId: string, score: AnswerScore | null) => {
    try {
      await analyticsService.saveAnswerRecord({
        studentId,
        questionId,
        lectureId: "manual",
        score,
        source: "manual",
      });
      const records = await analyticsService.listAnswerRecordsByStudents(selectedStudentIds, dateRange);
      setStudentAnswerRecords(records);
      toast.success("答题结果已更新");
    } catch (e: any) {
      toast.error("更新失败", e?.message);
    }
  };

  const handleDownloadQuestion = async (question: Question) => {
    const chapterNames = question.chapterIds.map((id) => chapterMap.get(id)).filter(Boolean) as string[];
    const pointNames = question.knowledgePointIds.map((id) => knowledgeMap.get(id)).filter(Boolean) as string[];
    const remarkContents = (question.remarks || []).map((r) => r.content);
    if (!question.remarks && question.remark) {
      remarkContents.unshift(question.remark);
    }
    try {
      await generateQuestionDocx(question, {
        chapterNames,
        pointNames,
        remarks: remarkContents,
      });
      toast.success("题目已下载为 Word 文档");
    } catch (e: any) {
      toast.error("下载失败", e?.message);
    }
  };

  const handleReplaceQuestion = async () => {
    if (!replaceQuestion || !replaceForm || !teacher?.schoolId) return;
    setReplaceSaving(true);
    try {
      let duplicateDecision: "add" | undefined;
      if (replaceForm.stem !== replaceQuestion.stem
        || JSON.stringify(replaceForm.options) !== JSON.stringify(replaceQuestion.options || [])) {
        const [candidate] = await questionService.findSimilarQuestions(
          replaceForm.stem,
          teacher.schoolId,
          replaceQuestion.id,
          replaceForm.options,
        );
        if (candidate) {
          const accepted = confirm(
            `发现高度相似题目（相似度 ${(candidate.similarity * 100).toFixed(1)}%）\n`
            + `已有题目 ID：${candidate.question.id}\n\n`
            + `${candidate.question.stem.slice(0, 160)}\n\n仍要保存为当前题目吗？`,
          );
          if (!accepted) return;
          duplicateDecision = "add";
        }
      }
      await questionService.updateQuestion(replaceQuestion.id, {
        stem: replaceForm.stem,
        options: replaceForm.options.length > 0 ? replaceForm.options : undefined,
        answer: replaceForm.answer,
        analysis: replaceForm.analysis,
        difficulty: replaceForm.difficulty as 1 | 2 | 3 | 4 | 5,
        recommendation: replaceForm.recommendation as 1 | 2 | 3 | 4 | 5,
      }, duplicateDecision);
      toast.success("题目已替换");
      setReplaceQuestion(null);
      reloadAfterMutation();
    } catch (e: any) {
      toast.error("替换失败", e?.message);
    } finally {
      setReplaceSaving(false);
    }
  };

  // 分页计算
  const totalQuestions = totalQuestionCount;
  const totalPages = Math.max(1, Math.ceil(totalQuestions / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedQuestions = questions;

  useEffect(() => {
    if (currentPage !== safeCurrentPage) setCurrentPage(safeCurrentPage);
  }, [currentPage, safeCurrentPage]);

  const pageSizeOptions = [10, 20, 50, 100, 200];

  const handlePageChange = (page: number) => {
    setCurrentPage(Math.max(1, Math.min(page, totalPages)));
  };

  const currentPageSelectedCount = paginatedQuestions
    .filter((question) => selectedQuestionIds?.has(question.id)).length;
  const currentPageFullySelected = paginatedQuestions.length > 0
    && currentPageSelectedCount === paginatedQuestions.length;
  const currentPageHasSelection = currentPageSelectedCount > 0;

  const handleSelectCurrentPage = () => {
    if (!onToggleSelection) return;
    paginatedQuestions.forEach((question) => {
      if (!selectedQuestionIds?.has(question.id)) {
        onToggleSelection(question);
      }
    });
  };

  const handleDeselectCurrentPage = () => {
    if (!onToggleSelection) return;
    paginatedQuestions.forEach((question) => {
      if (selectedQuestionIds?.has(question.id)) {
        onToggleSelection(question);
      }
    });
  };

  // 获取当前显示的树
  const baseDisplayTree = visibleLeftTab === "chapter" ? chapterTree : visibleLeftTab === "knowledge" ? knowledgeTree : visibleLeftTab === "method" ? methodTree : errorTree;
  const countsReady = needsDirectoryCounts && annotatedDirectory?.type === visibleLeftTab;
  const displayTree = countsReady ? annotatedDirectory.tree : baseDisplayTree;
  // 旧树只用于切换目录时占位，不参与状态更新，避免 displayTree 到达后再渲染一轮。
  const previousDirectory = useRef<{ scope: string; tree: TreeNode } | null>(null);
  const fallbackDirectory = !displayTree && directoryLoadErrors.length === 0 && previousDirectory.current?.scope === scopeKey
    ? previousDirectory.current.tree
    : null;
  if (displayTree) previousDirectory.current = { scope: scopeKey, tree: displayTree };
  const displayCheckedIds = visibleLeftTab === "chapter" ? checkedChapters : visibleLeftTab === "knowledge" ? checkedKnowledge : visibleLeftTab === "method" ? checkedMethods : checkedErrors;
  const setDisplayCheckedIds = visibleLeftTab === "chapter" ? setCheckedChapters : visibleLeftTab === "knowledge" ? setCheckedKnowledge : visibleLeftTab === "method" ? setCheckedMethods : setCheckedErrors;
  const handleIncludeDescendantsChange = (next: boolean) => {
    setRefinement(null);
    setCurrentPage(1);
    setIncludeDescendants(next);
    setCheckedChapters((current) =>
      adjustDirectorySelectionForDescendants(chapterTree, current, next),
    );
    setCheckedKnowledge((current) =>
      adjustDirectorySelectionForDescendants(knowledgeTree, current, next),
    );
    setCheckedMethods((current) =>
      adjustDirectorySelectionForDescendants(methodTree, current, next),
    );
    setCheckedErrors((current) =>
      adjustDirectorySelectionForDescendants(errorTree, current, next),
    );
  };

  return (
    <div>
      {/* 选择学生 + 时间周期 + 排序 */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        {!hideStudentPicker && <Button
          variant="outline"
          size="sm"
          onClick={() => setShowStudentPicker(true)}
        >
          <span className="flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            {selectedStudentIds.length > 0 ? (
              <span>{getSelectedStudentNames()}</span>
            ) : (
              <span>选择学生</span>
            )}
            {selectedStudentIds.length > 0 && (
              <span className="ml-1 px-1.5 py-0.5 bg-gold-500/20 text-gold-800 rounded text-xs font-medium">
                {selectedStudentIds.length}人
              </span>
            )}
          </span>
        </Button>}

        {/* 时间周期选择 */}
        {selectedStudentIds.length > 0 && (
          <div className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-ink-400" />
            <select
              value={timeRangeKey}
              onChange={(e) => setTimeRangeKey(e.target.value as TimeRangeKey)}
              className="text-xs border border-ink-200 rounded px-2 py-1 bg-paper text-ink-700 cursor-pointer focus:outline-none focus:border-gold-400"
            >
              {timeRangeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {selectedStudentIds.length > 0 && (
          <>
            <label className="inline-flex items-center gap-1 text-xs text-ink-600 cursor-pointer" title="显示已做题数量及已评分答题得分率">
              <input type="checkbox" checked={showDirectoryDone} onChange={(e) => setShowDirectoryDone(e.target.checked)} />
              已做题
            </label>
            <label className="inline-flex items-center gap-1 text-xs text-ink-600 cursor-pointer" title="显示当前分配但尚未完成的题目数量">
              <input type="checkbox" checked={showDirectoryPending} onChange={(e) => setShowDirectoryPending(e.target.checked)} />
              待做题
            </label>
          </>
        )}
        <label className="inline-flex items-center gap-1 text-xs text-ink-600 cursor-pointer" title="统计我的所有资源篮中的去重题目数量">
          <input type="checkbox" checked={showDirectoryBasket} onChange={(e) => setShowDirectoryBasket(e.target.checked)} />
          篮中题
        </label>

        {/* 排序选择 */}
        <div className="ml-auto flex items-center gap-2">
          <ArrowUpDown className="w-3.5 h-3.5 text-ink-400" />
          <span className="text-xs text-ink-500">排序：</span>
          <div className="flex items-center gap-1">
            {facetActive && <button type="button" onClick={() => { setSortKey(null); setCurrentPage(1); }} className={cn("px-2.5 py-1 rounded text-xs border", manualSort === null ? "bg-gold-400 border-gold-400 text-ink-900" : "bg-paper border-ink-200 text-ink-600")}>关联目录少优先</button>}
            {sortOptions.map((opt) => (
              <button
                key={opt.value}
                onClick={() => { setSortKey(opt.value); setCurrentPage(1); }}
                disabled={opt.value === "weakness" && selectedStudentIds.length === 0}
                    className={cn(
                      "px-2.5 py-1 rounded text-xs border transition-all flex items-center gap-1",
                      sortKey === opt.value && !(facetActive && manualSort === null)
                        ? "bg-gold-400 border-gold-400 text-ink-900"
                        : "bg-paper border-ink-200 text-ink-600 hover:border-ink-300",
                      opt.value === "weakness" && selectedStudentIds.length === 0 && "opacity-40 cursor-not-allowed",
                    )}
                    title={opt.value === "weakness" && selectedStudentIds.length === 0 ? "需先选择学生" : ""}
                  >
                    {opt.icon}
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
      </div>

      <ResizableSidebarLayout
        storageKey="inteschool.question-bank.directory-width"
        defaultWidth={360}
        collapsed={directoryCollapsed || !hasEnabledTree}
        separatorLabel="调整题库章节课、知识点与思想方法目录宽度"
        sidebar={(
          <Card className="p-0 overflow-hidden sticky top-4 h-fit">
              {/* Tab 头 */}
              <div className="flex border-b border-ink-100">
                <div className="flex flex-1 min-w-0">
                  {isTreeEnabled("chapter") && <button
                    onClick={() => { setLeftTab("chapter"); setRefinement(null); setFacetsExpanded(false); setCurrentPage(1); }}
                    title="章节课"
                    className={cn(
                      "flex-1 px-4 py-2.5 text-sm font-medium transition-colors",
                      leftTab === "chapter"
                        ? "bg-gold-50 text-gold-800 border-b-2 border-gold-500"
                        : "text-ink-500 hover:text-ink-700",
                    )}
                  >
                    <span className="flex items-center justify-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5" />
                      章节
                    </span>
                  </button>}
                  {isTreeEnabled("knowledge") && <button
                    onClick={() => { setLeftTab("knowledge"); setRefinement(null); setFacetsExpanded(false); setCurrentPage(1); }}
                    title="知识点"
                    className={cn(
                      "flex-1 px-4 py-2.5 text-sm font-medium transition-colors",
                      leftTab === "knowledge"
                        ? "bg-teal-50 text-teal-800 border-b-2 border-teal-500"
                        : "text-ink-500 hover:text-ink-700",
                    )}
                  >
                    <span className="flex items-center justify-center gap-1.5">
                      <Lightbulb className="w-3.5 h-3.5" />
                      知识
                    </span>
                  </button>}
                  {isTreeEnabled("method") && <button
                    onClick={() => { setLeftTab("method"); setRefinement(null); setFacetsExpanded(false); setCurrentPage(1); }}
                    title="思想方法"
                    className={cn(
                      "flex-1 px-2 py-2.5 text-sm font-medium transition-colors",
                      leftTab === "method"
                        ? "bg-teal-50 text-teal-800 border-b-2 border-teal-500"
                        : "text-ink-500 hover:text-ink-700",
                    )}
                  >
                    <span className="flex items-center justify-center gap-1.5">
                      <Lightbulb className="w-3.5 h-3.5" />
                      思想
                    </span>
                  </button>}
                  {isTreeEnabled("error") && <button
                    onClick={() => { setLeftTab("error"); setRefinement(null); setFacetsExpanded(false); setCurrentPage(1); }}
                    className={cn(
                      "flex-1 px-2 py-2.5 text-sm font-medium transition-colors",
                      leftTab === "error"
                        ? "bg-teal-50 text-teal-800 border-b-2 border-teal-500"
                        : "text-ink-500 hover:text-ink-700",
                    )}
                  >
                    错因库
                  </button>}
                </div>
                <button
                  type="button"
                  onClick={() => setDirectoryCollapsed(true)}
                  className="px-3 text-ink-400 hover:text-gold-700 hover:bg-gold-50 transition-colors border-l border-ink-100"
                  title="向左折叠目录"
                  aria-label="向左折叠章节课、知识点与思想方法目录"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              </div>

              {/* 搜索 + 树 */}
              <div className="p-3">
                {directoryLoadErrors.length > 0 && (
                  <div role="alert" className="mb-3 rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
                    {directoryLoadErrors.join("、")}加载失败。
                    <button type="button" className="ml-2 underline" onClick={() => setDirectoryReloadToken((value) => value + 1)}>重试</button>
                  </div>
                )}
                <div className="relative" aria-busy={!displayTree && directoryLoadErrors.length === 0}>
                <div inert={!displayTree} className={!displayTree ? "opacity-40 pointer-events-none" : undefined}>
                <SearchableTree
                  title=""
                  accent={leftTab === "chapter" ? "gold" : "teal"}
                  data={displayTree ?? fallbackDirectory ?? { id: "root", name: "", type: leftTab, count: 0, children: [] }}
                  checkable
                  checkedIds={displayCheckedIds}
                  onCheck={(ids) => {
                    setDisplayCheckedIds(ids);
                    setRefinement(null);
                    setFacetsExpanded(false);
                    setCurrentPage(1);
                  }}
                  cascadeCheck={includeDescendants}
                  includeDescendantCounts={includeDescendants}
                  showCount={Boolean(countsReady)}
                  showDoneCount={directoryDoneEnabled}
                  showPendingCount={directoryPendingEnabled}
                  showBasketCount={showDirectoryBasket}
                  expandLevel={1}
                  searchPlaceholder={leftTab === "chapter" ? "搜索章节..." : leftTab === "knowledge" ? "搜索知识点..." : leftTab === "method" ? "搜索思想方法..." : "搜索错因..."}
                  showLogicSelector
                  logic={leftTab === "chapter" ? chapterLogic : leftTab === "knowledge" ? knowledgeLogic : leftTab === "method" ? methodLogic : errorLogic}
                  onLogicChange={(logic) => {
                    if (leftTab === "chapter") {
                      setChapterLogic(logic);
                    } else if (leftTab === "knowledge") {
                      setKnowledgeLogic(logic);
                    } else if (leftTab === "method") {
                      setMethodLogic(logic);
                    } else {
                      setErrorLogic(logic);
                    }
                  }}
                  headerActions={(
                    <>
                    <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-ink-600" title="显示目录节点题目数量">
                      <input
                        type="checkbox"
                        checked={showDirectoryCounts}
                        onChange={(event) => setShowDirectoryCounts(event.target.checked)}
                      />
                      显
                    </label>
                    <label
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-ink-600"
                      title="包含子节点对应的题目"
                    >
                      <input
                        type="checkbox"
                        checked={includeDescendants}
                        onChange={(event) => handleIncludeDescendantsChange(event.target.checked)}
                      />
                      含
                    </label>
                    </>
                  )}
                />
                </div>
                {!displayTree && directoryLoadErrors.length === 0 && (
                  <div role="status" className="absolute inset-0 flex items-start justify-center pt-12">
                    <Spinner size={24} />
                    <span className="sr-only">正在加载目录</span>
                  </div>
                )}
                </div>
              </div>
          </Card>
        )}
      >
        {/* 右侧：筛选 + 题目列表 */}
        <div>
          {directoryCollapsed && hasEnabledTree && (
            <div className="mb-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDirectoryCollapsed(false)}
                title="展开目录"
              >
                <PanelLeftOpen className="w-3.5 h-3.5" />
                展开章节课、知识点与思想方法目录
              </Button>
            </div>
          )}

          {/* 顶部筛选栏 */}
          <Card className="mb-4 p-4">
            <div className="flex flex-wrap items-start gap-3">
              {/* 搜索：可限定题干、解析、总结和备注；未选择时搜索全部 */}
              <div className="flex-1 min-w-[280px] space-y-2">
                <div className="relative">
                  <input
                    type="text"
                    placeholder="搜索题干、解析、总结、备注..."
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        setSubmittedKeyword(keyword.trim());
                      }
                    }}
                    className="input-base pr-10"
                    title="空格分隔多个关键词，全部匹配；回车或点击搜索"
                  />
                  <button
                    type="button"
                    aria-label="搜索题库"
                    title="搜索题库"
                    onClick={() => setSubmittedKeyword(keyword.trim())}
                    className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-2 text-ink-500 hover:text-gold-600 focus-visible:ring-2 focus-visible:ring-gold-500"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                </div>
                <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1">
                  <legend className="sr-only">搜索范围</legend>
                  <span className="text-xs text-ink-500">搜索范围：</span>
                  {visibleSearchFieldOptions.map((option) => (
                    <label
                      key={option.value}
                      className="inline-flex items-center gap-1.5 text-xs text-ink-600 cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={searchFields.includes(option.value)}
                        onChange={() => toggleSearchField(option.value)}
                        className="w-3.5 h-3.5 rounded border-ink-300 text-gold-500 focus:ring-gold-500"
                      />
                      {option.label}
                    </label>
                  ))}
                  <span className="text-[11px] text-ink-400">未选择则搜索全部；空格分隔关键词，需同时满足</span>
                </fieldset>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start">
                {isTreeEnabled("chapter") && <ToggleFilter label="无章节" checked={noChapter} onChange={setNoChapter} icon={<BookOpen className="w-3.5 h-3.5" />} />}
                {isTreeEnabled("knowledge") && <ToggleFilter label="无知识点" checked={noKnowledge} onChange={setNoKnowledge} icon={<Lightbulb className="w-3.5 h-3.5" />} />}
                {isTreeEnabled("method") && <ToggleFilter label="无方法" checked={noMethod} onChange={setNoMethod} icon={<Lightbulb className="w-3.5 h-3.5" />} />}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <SelectFilter label="年级" value={selectedGrade} options={gradeOptions} onChange={setSelectedGrade} icon={<GraduationCap className="w-3.5 h-3.5" />} />
              <SelectFilter label="学年" value={selectedYear} options={schoolYearOptions} onChange={setSelectedYear} icon={<Calendar className="w-3.5 h-3.5" />} />
              <SelectFilter label="学期" value={selectedSemester} options={semesterOptions} onChange={setSelectedSemester} icon={<Calendar className="w-3.5 h-3.5" />} />
              <MultiFilter label="题型" values={selectedTypes} options={questionTypeOptions} onToggle={toggleType} icon={<FileQuestion className="w-3.5 h-3.5" />} />
              <MultiFilter label="难度" values={selectedDifficulties.map(String)} options={difficultyOptions.map((d) => ({ value: String(d.value), label: d.label }))} onToggle={(v) => toggleDifficulty(Number(v))} icon={<Layers className="w-3.5 h-3.5" />} />
              <MultiFilter label="来源" values={selectedSources} options={sourceOptions} onToggle={toggleSource} icon={<ListFilter className="w-3.5 h-3.5" />} />
              <MultiFilter label="题类" values={selectedCategories} options={categoryOptions} onToggle={toggleCategory} icon={<Tag className="w-3.5 h-3.5" />} />

              {hasFilter && (
                <Button variant="ghost" size="sm" onClick={clearAllFilters}>
                  <X className="w-3.5 h-3.5" />
                  清空筛选
                </Button>
              )}
            </div>

            {mode === "use" && selectedStudentIds.length > 0 && (
              <div className="mt-3 pt-3 border-t border-ink-100 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span className="text-ink-600">
                    已针对 <span className="font-medium text-ink-900">{selectedStudentIds.length} 名学生</span> 优化排序
                  </span>
                </div>
                <div className="flex flex-wrap items-start gap-3">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={showDoneOnly} onChange={(e) => { setShowDoneOnly(e.target.checked); if (e.target.checked) { setExcludeDone(false); setShowSiblingDone(false); } }} />
                  做过的题目
                </label>
                <div className="flex flex-col gap-1.5">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={excludeDone}
                    onChange={(e) => { setExcludeDone(e.target.checked); if (e.target.checked) setShowDoneOnly(false); else setShowSiblingDone(false); }}
                    className="w-4 h-4 rounded border-ink-300 text-gold-500 focus:ring-gold-500"
                  />
                  <span className="text-ink-600">自动排除做过和待做的题目</span>
                </label>
                {excludeDone && (
                  <>
                  <label
                    className="flex items-center gap-1.5 text-xs cursor-pointer pl-6"
                    title="只看所选班级没做过、但同年级其它班级做过的题目"
                  >
                    <input
                      type="checkbox"
                      aria-label="兄弟班级做过的题"
                      checked={showSiblingDone}
                      onChange={(e) => setShowSiblingDone(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-ink-300 text-gold-500 focus:ring-gold-500"
                    />
                    <span className="text-ink-600">兄弟班级做过的题</span>
                  </label>
                  {showSiblingDone && siblingRosterLoading && (
                    <span className="flex items-center gap-1 pl-6 text-xs text-ink-400">
                      <Spinner size={12} /> 正在加载兄弟班级名单
                    </span>
                  )}
                  </>
                )}
                </div>
                </div>
              </div>
            )}

            {mode === "use" && (
              <div className="mt-3 pt-3 border-t border-ink-100 flex items-center gap-3 flex-wrap">
                <span className="text-xs text-ink-500">显示选项：</span>
                {isTreeEnabled("chapter") && <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showChapter}
                    onChange={(e) => setShowChapter(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-ink-300 text-gold-500 focus:ring-gold-500"
                  />
                  <span className="text-ink-600">章节</span>
                </label>}
                {isTreeEnabled("knowledge") && <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showKnowledge}
                    onChange={(e) => setShowKnowledge(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-ink-300 text-gold-500 focus:ring-gold-500"
                  />
                  <span className="text-ink-600">知识点</span>
                </label>}
                <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showRemark}
                    onChange={(e) => setShowRemark(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-ink-300 text-gold-500 focus:ring-gold-500"
                  />
                  <span className="text-ink-600">备注</span>
                </label>
                <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showStudentAnswers}
                    onChange={(e) => setShowStudentAnswers(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-ink-300 text-gold-500 focus:ring-gold-500"
                  />
                  <span className="text-ink-600">学生答题情况</span>
                </label>
                {isTreeEnabled("knowledge") && <>
                <span className="ml-2 text-xs text-ink-500">训练状态：</span>
                <button
                  type="button"
                  aria-pressed={trainingStatus === "trained"}
                  onClick={() => setTrainingStatus((value) => value === "trained" ? "all" : "trained")}
                  className={cn(
                    "px-2.5 py-1 rounded text-xs border transition-all",
                    trainingStatus === "trained"
                      ? "bg-gold-400 border-gold-400 text-ink-900"
                      : "bg-paper border-ink-200 text-ink-600 hover:border-ink-300",
                  )}
                  title="仅显示至少关联一个已训练知识点的题目，并优先显示掌握度较低的知识点"
                >
                  训练过
                </button>
                <button
                  type="button"
                  aria-pressed={trainingStatus === "untrained"}
                  onClick={() => setTrainingStatus((value) => value === "untrained" ? "all" : "untrained")}
                  className={cn(
                    "px-2.5 py-1 rounded text-xs border transition-all",
                    trainingStatus === "untrained"
                      ? "bg-gold-400 border-gold-400 text-ink-900"
                      : "bg-paper border-ink-200 text-ink-600 hover:border-ink-300",
                  )}
                  title="仅显示至少关联一个未训练知识点的题目，并按难度从易到难排列"
                >
                  未训练
                </button>
                </>}
              </div>
            )}
          </Card>

          {facetActive && facetKind && (
            <Card className="mb-3">
              <div className="flex flex-wrap items-center gap-2 text-xs" aria-label="关联目录迭代筛选">
                <span className="text-ink-500">关联{facetKind === "chapter" ? "章节课" : facetKind === "knowledge" ? "知识点" : "思想方法"}：</span>
                {refinementIds.map((id) => (
                  <button key={id} type="button" aria-pressed="true" className="rounded border border-gold-400 bg-gold-400 px-2 py-1" onClick={() => { setRefinement({ kind: facetKind, ids: refinementIds.filter((item) => item !== id) }); setCurrentPage(1); }}>
                    {(facetKind === "chapter" ? chapterMap : facetKind === "knowledge" ? knowledgeMap : methodMap).get(id) || id} ×
                  </button>
                ))}
                {!loading && (facetsExpanded ? facets : facets.slice(0, 5)).map(({ id, count }) => (
                  <button key={id} type="button" aria-pressed="false" className="rounded border border-ink-200 px-2 py-1 hover:border-gold-400" onClick={() => { setRefinement({ kind: facetKind, ids: [...new Set([...refinementIds, id])] }); setFacetsExpanded(false); setCurrentPage(1); }}>
                    {(facetKind === "chapter" ? chapterMap : facetKind === "knowledge" ? knowledgeMap : methodMap).get(id) || id}（{count}）
                  </button>
                ))}
                {!loading && facets.length > 5 && <button type="button" className="text-gold-600" aria-expanded={facetsExpanded} onClick={() => setFacetsExpanded((old) => !old)}>{facetsExpanded ? "收起" : `更多（${facets.length - 5}）`}</button>}
                {loading ? <span className="text-ink-400">统计中…</span> : facets.length === 0 && <span className="text-ink-400">无其他关联目录</span>}
              </div>
            </Card>
          )}

          {/* 结果计数 + 顶部分页 */}
          <div className="flex items-center justify-between mb-3">
            <div className="text-sm text-ink-600">
              共 <span className="font-mono font-semibold text-ink-900">{totalQuestions}</span> 道题目
              {quota && (
                <span className="ml-2 text-xs text-ink-500">
                  · 我的题库容量 {quota.resources.question.used}/{quota.resources.question.capacity}
                  {quota.resources.question.creditCapacityBonus > 0
                    ? `（积分兑换扩容 +${quota.resources.question.creditCapacityBonus}）`
                    : ""}
                </span>
              )}
              <span className="ml-2 text-xs text-ink-400">
                {mode === "manage" ? "· 管理模式：点击编辑按钮可精细编辑题目" : "· 使用模式：可加入试题篮"}
              </span>
            </div>
            <TagSettings />
          </div>

          {/* 顶部分页控件 */}
          {!loading && totalQuestions > 0 && (
            <PaginationBar
              currentPage={safeCurrentPage}
              totalPages={totalPages}
              totalItems={totalQuestions}
              pageSize={pageSize}
              pageSizeOptions={pageSizeOptions}
              itemLabel="题"
              navigationExtra={onToggleSelection ? (
                <>
                  <button
                    type="button"
                    onClick={handleSelectCurrentPage}
                    disabled={currentPageFullySelected}
                    className={cn(
                      "mr-1 flex items-center gap-1 rounded px-2 py-1 text-xs transition-colors",
                      currentPageFullySelected
                        ? "cursor-default text-gold-600"
                        : "text-ink-600 hover:bg-ink-100 hover:text-ink-900",
                    )}
                  >
                    <CheckSquare className="h-3.5 w-3.5" />
                    本页
                  </button>
                  <button
                    type="button"
                    onClick={handleDeselectCurrentPage}
                    disabled={!currentPageHasSelection}
                    aria-label="本页全部取消选中"
                    title="本页全部取消选中"
                    className={cn(
                      "mr-1 flex items-center gap-1 rounded px-2 py-1 text-xs transition-colors",
                      !currentPageHasSelection
                        ? "cursor-default text-ink-300"
                        : "text-ink-600 hover:bg-ink-100 hover:text-ink-900",
                    )}
                  >
                    <SquareX className="h-3.5 w-3.5" />
                    本页
                  </button>
                </>
              ) : undefined}
              onPageChange={handlePageChange}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setCurrentPage(1);
              }}
            />
          )}

          {/* 题目列表 */}
          {loading && questions.length === 0 ? (
            <div className="flex items-center justify-center py-20">
              <Spinner size={24} />
            </div>
          ) : questions.length === 0 ? (
            <Card>
              <EmptyState
                icon={<FileQuestion className="w-7 h-7" />}
                title={siblingWhitelistApplied ? "没有“所选班级没做过、但同年级其它班级做过”的题目" : "未找到匹配的题目"}
                description={
                  siblingWhitelistApplied
                    ? "可取消勾选“兄弟班级做过的题”，或调整筛选条件"
                    : hasFilter ? "尝试调整筛选条件或清空筛选" : "您还没有题目，可以从导入文档开始"
                }
                action={
                  hasFilter ? (
                    <Button variant="outline" size="sm" onClick={clearAllFilters}>
                      <X className="w-3.5 h-3.5" />
                      清空筛选
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <div className={cn("relative space-y-3 animate-fade-in", loading && "opacity-60")} aria-busy={loading}>
              {loading && <div className="sticky top-4 z-10 flex justify-center"><Spinner size={20} /></div>}
              {paginatedQuestions.map((q) => (
                <QuestionRow
                  key={q.id}
                  question={q}
                  schoolStat={schoolQuestionStats.get(q.id)}
                  mode={mode}
                  chapterMap={chapterMap}
                  knowledgeMap={knowledgeMap}
                  methodMap={methodMap}
                  teacher={teacher}
                  students={students}
                  resourceStudents={resourceStudents}
                  classes={[...schoolClasses, ...personalClasses]}
                  followedStudentIds={followedStudentIds}
                  sameQuestionIds={sameQuestionIds[q.id] || []}
                  selectedStudentIds={selectedStudentIds}
                  studentAnswerRecords={studentAnswerRecords}
                  pendingQuestionKeys={pendingQuestionKeys}
                  defaultBasket={defaultBasket}
                  showChapter={isTreeEnabled("chapter") && (mode !== "use" || showChapter)}
                  showKnowledge={isTreeEnabled("knowledge") && (mode !== "use" || showKnowledge)}
                  showMethod={isTreeEnabled("method")}
                  showRemark={mode === "use" ? showRemark : undefined}
                  showStudentAnswers={mode === "use" ? showStudentAnswers : showStudentAnswers}
                  isUsedBySelectedStudents={isQuestionUsedBySelectedStudents(q.id)}
                  lecturesUsingQuestion={getLecturesUsingQuestion(q.id)}
                  examPapersUsingQuestion={getExamPapersUsingQuestion(q.id)}
                  usageResourcesLoaded={usageResourcesLoaded}
                  usageResourcesLoading={usageResourcesLoading}
                  onLoadUsageResources={loadUsageResources}
                  onView={setDetailQuestion}
                  onEdit={mode === "manage" ? setEditingQuestion : undefined}
                  onAddToBasket={setAddToBasketFor}
                  onQuickAddToDefault={defaultBasket ? handleAddToDefaultBasket : undefined}
                  onRemoveFromDefault={defaultBasket ? handleRemoveFromDefaultBasket : undefined}
                  isInDefaultBasket={defaultBasket?.questionIds?.includes(q.id) || false}
                  containingBasketNames={baskets.filter((b) => b.questionIds?.includes(q.id)).map((b) => b.name)}
                  onShowUsageDetail={(question) => {
                    setUsageDetailModal({ open: true, question });
                    void loadUsageResources();
                  }}
                  onNavigateToLecture={(lectureId) => openPage(`/lectures/${lectureId}/preview`)}
                  onQuickEdit={setQuickEditQuestion}
                  onShare={setShareQuestion}
                  onAdapt={setAdaptingQuestion}
                  onInsertLinks={setLinksQuestion}
                  onInsertDemonstrations={setDemonstrationQuestion}
                  onExplanationVideo={setVideoQuestion}
                  onDelete={handleDeleteQuestion}
                  onShowRelated={(type, value, title, desc) =>
                    setRelatedModal({
                      open: true,
                      title,
                      description: desc,
                      filterType: type,
                      filterValue: value,
                    })
                  }
                  onUpdateStudentAnswer={selectedStudentIds.length > 0 ? handleUpdateStudentAnswer : undefined}
                  onDownload={handleDownloadQuestion}
                  onReplace={mode === "manage" ? setReplaceQuestion : undefined}
                  tagOrder={tagPrefs.order}
                  hiddenTags={tagPrefs.hidden}
                  wideLayout={directoryCollapsed}
                  selected={selectedQuestionIds?.has(q.id) || false}
                  donated={donatedQuestionIds?.has(q.id) || false}
                  donationLocked={donationLockedQuestionIds
                    ? donationLockedQuestionIds.has(q.id)
                    : Boolean(q.platformSourceDonationIds?.length)}
                  onToggleSelection={onToggleSelection}
                  onChooseSubject={onToggleSelection ? (question) => setSubjectTarget({ resourceType: "question", resourceId: question.id,
                    title: question.stem, subject: question.subject, subjectReviewRequired: question.subjectReviewRequired }) : undefined}
                  getQuestionTypeLabel={getQuestionTypeLabel}
                  getSourceLabel={getSourceLabel}
                  getCategoryLabel={getCategoryLabel}
                  normalizeCategory={normalizeCategory}
                />
              ))}
            </div>
          )}

          {/* 底部分页控件 */}
          {!loading && totalQuestions > 0 && (
            <div className="mt-4">
              <PaginationBar
                currentPage={safeCurrentPage}
                totalPages={totalPages}
                totalItems={totalQuestions}
                pageSize={pageSize}
                pageSizeOptions={pageSizeOptions}
                itemLabel="题"
                onPageChange={handlePageChange}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setCurrentPage(1);
                }}
              />
            </div>
          )}
        </div>
      </ResizableSidebarLayout>

      {/* 题目详情 */}
      <Modal
        open={Boolean(detailQuestion)}
        onClose={() => setDetailQuestion(null)}
        size="lg"
        title="题目详情"
      >
        {detailQuestion && <Suspense fallback={<Spinner size={20} />}><QuestionDetail question={detailQuestion} /></Suspense>}
      </Modal>

      {/* 编辑题目（完整属性编辑） */}
      <Modal
        open={Boolean(editingQuestion)}
        onClose={() => setEditingQuestion(null)}
        size="full"
        title="编辑题目"
        description="修改题目属性、章节、知识点、备注等"
        footer={null}
      >
        {editingQuestion && (
          <Suspense fallback={<Spinner size={20} />}>
          <QuestionEditor
            question={editingQuestion}
            onSaved={(q) => {
              setEditingQuestion(null);
              setDetailQuestion(q);
              reloadAfterMutation();
            }}
            onCancel={() => setEditingQuestion(null)}
          />
          </Suspense>
        )}
      </Modal>

      <ResourceSubjectPicker target={subjectTarget} onClose={() => setSubjectTarget(null)} onSaved={async () => {
        clearResourceCache();
        await loadQuestions();
      }} />

      {Boolean(adaptingQuestion) && <Suspense fallback={null}>
      <QuestionAdaptationModal
        open={Boolean(adaptingQuestion)}
        question={adaptingQuestion}
        onClose={() => setAdaptingQuestion(null)}
        onCreated={(created) => {
          setAdaptingQuestion(null);
          setDetailQuestion(created);
          reloadAfterMutation();
        }}
      />
      </Suspense>}

      {demonstrationQuestion && <Suspense fallback={null}>
        <QuestionDemonstrationsModal
          question={demonstrationQuestion}
          teacherId={teacher?.id}
          schoolId={teacher?.schoolId}
          onClose={() => setDemonstrationQuestion(null)}
          onSaved={(updated) => {
            setDemonstrationQuestion(null);
            setDetailQuestion((current) => current?.id === updated.id ? updated : current);
            loadQuestions();
          }}
        />
      </Suspense>}

      {Boolean(linksQuestion) && <Suspense fallback={null}>
      <QuestionLinksModal
        open={Boolean(linksQuestion)}
        question={linksQuestion}
        onClose={() => setLinksQuestion(null)}
        onSaved={(updated) => {
          setLinksQuestion(null);
          setDetailQuestion((current) => current?.id === updated.id ? updated : current);
          reloadAfterMutation();
        }}
      />
      </Suspense>}

      {Boolean(videoQuestion) && <Suspense fallback={null}>
      <QuestionVideoModal
        open={Boolean(videoQuestion)}
        question={videoQuestion}
        teacherId={teacher?.id}
        schoolId={teacher?.schoolId}
        onClose={() => setVideoQuestion(null)}
        onSaved={(updated) => {
          setVideoQuestion(null);
          setDetailQuestion((current) => current?.id === updated.id ? updated : current);
          reloadAfterMutation();
        }}
      />
      </Suspense>}

      {/* 加入资源篮（多选） */}
      <QuestionBasketModal
        open={Boolean(addToBasketFor)}
        question={addToBasketFor}
        baskets={baskets}
        basketsLoading={basketsLoading}
        onClose={() => setAddToBasketFor(null)}
        onSaved={handleBasketsSaved}
      />

      {/* 相关题目选择弹窗 */}
      {relatedModal && teacher && (
        <Suspense fallback={null}><RelatedQuestionsModal
          open={relatedModal.open}
          onClose={() => setRelatedModal(null)}
          title={relatedModal.title}
          description={relatedModal.description}
          filterType={relatedModal.filterType}
          filterValue={relatedModal.filterValue}
          schoolId={teacher.schoolId!}
          onSelect={(q) => setAddToBasketFor(q)}
        /></Suspense>
      )}

      {/* 快速属性编辑弹窗 */}
      {Boolean(quickEditQuestion) && <Suspense fallback={null}>
      <QuickEditModal
        open={Boolean(quickEditQuestion)}
        onClose={() => setQuickEditQuestion(null)}
        question={quickEditQuestion}
        onSaved={(q) => {
          setQuickEditQuestion(null);
          reloadAfterMutation();
        }}
      />
      </Suspense>}

      {/* 分享弹窗 */}
      {Boolean(shareQuestion) && <Suspense fallback={null}>
      <ShareModal
        open={Boolean(shareQuestion)}
        onClose={() => setShareQuestion(null)}
        question={shareQuestion}
      />
      </Suspense>}

      {/* 替换题目弹窗 */}
      <Modal
        open={Boolean(replaceQuestion)}
        onClose={() => setReplaceQuestion(null)}
        size="lg"
        title="替换题目"
        description="使用新的题目内容替换当前题目，保留章节、知识点、使用记录等其他属性"
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <Button variant="outline" size="sm" onClick={() => setReplaceQuestion(null)} disabled={replaceSaving}>
              取消
            </Button>
            <Button variant="gold" size="sm" onClick={handleReplaceQuestion} loading={replaceSaving}>
              <RefreshCw className="w-3.5 h-3.5" />
              确认替换
            </Button>
          </div>
        }
      >
        {replaceQuestion && replaceForm && (
          <div className="space-y-5">
            {/* 当前题干预览 */}
            <div className="p-3 rounded-lg bg-mist/50 border border-ink-100">
              <div className="text-xs font-medium text-ink-500 mb-1">当前题目</div>
              <div className="text-sm text-ink-900 line-clamp-3">{replaceQuestion.stem}</div>
            </div>

            {/* 分割线 */}
            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-ink-100" />
              <span className="text-xs text-ink-400">替换为</span>
              <div className="flex-1 h-px bg-ink-100" />
            </div>

            {/* 题干 */}
            <div>
              <label className="block text-sm font-medium text-ink-700 mb-1.5">题干</label>
              <textarea
                value={replaceForm.stem}
                onChange={(e) => setReplaceForm({ ...replaceForm, stem: e.target.value })}
                className="input-base resize-y min-h-[80px] w-full"
                rows={3}
                placeholder="请输入题干..."
              />
            </div>

            {/* 选项 */}
            {(replaceQuestion.type === "single" || replaceQuestion.type === "multiple") && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-medium text-ink-700">选项</label>
                  <button
                    onClick={() => setReplaceForm({ ...replaceForm, options: [...replaceForm.options, ""] })}
                    className="text-xs text-gold-600 hover:text-gold-800 flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    添加选项
                  </button>
                </div>
                <div className="space-y-2">
                  {replaceForm.options.map((opt, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="w-6 h-6 flex items-center justify-center bg-ink-100 rounded text-xs font-mono font-semibold text-ink-600 flex-shrink-0">
                        {String.fromCharCode(65 + i)}
                      </span>
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) => {
                          const newOptions = [...replaceForm.options];
                          newOptions[i] = e.target.value;
                          setReplaceForm({ ...replaceForm, options: newOptions });
                        }}
                        className="input-base flex-1"
                        placeholder={`选项 ${String.fromCharCode(65 + i)}`}
                      />
                      {replaceForm.options.length > 2 && (
                        <button
                          onClick={() => {
                            const newOptions = replaceForm.options.filter((_, idx) => idx !== i);
                            setReplaceForm({ ...replaceForm, options: newOptions });
                          }}
                          className="p-1.5 text-ink-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                          title="删除选项"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 答案 */}
            <div>
              <label className="block text-sm font-medium text-ink-700 mb-1.5">答案</label>
              <input
                type="text"
                value={replaceForm.answer}
                onChange={(e) => setReplaceForm({ ...replaceForm, answer: e.target.value })}
                className="input-base w-full"
                placeholder={
                  replaceQuestion.type === "single" || replaceQuestion.type === "multiple"
                    ? "如：A 或 AB"
                    : "请输入答案"
                }
              />
            </div>

            {/* 解析 */}
            <div>
              <label className="block text-sm font-medium text-ink-700 mb-1.5">解析</label>
              <textarea
                value={replaceForm.analysis}
                onChange={(e) => setReplaceForm({ ...replaceForm, analysis: e.target.value })}
                className="input-base resize-y min-h-[80px] w-full"
                rows={3}
                placeholder="请输入解析..."
              />
            </div>

            {/* 难度和推荐度 */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-1.5">难度</label>
                <select
                  value={String(replaceForm.difficulty)}
                  onChange={(e) => setReplaceForm({ ...replaceForm, difficulty: Number(e.target.value) })}
                  className="input-base w-full cursor-pointer"
                >
                  {difficultyOptions.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-1.5">推荐度</label>
                <select
                  value={String(replaceForm.recommendation)}
                  onChange={(e) => setReplaceForm({ ...replaceForm, recommendation: Number(e.target.value) })}
                  className="input-base w-full cursor-pointer"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} 星
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {!hideStudentPicker && <StudentPickerModal
        open={showStudentPicker}
        onClose={() => setShowStudentPicker(false)}
        selectedStudentIds={selectedStudentIds}
        onChange={setSelectedStudentIds}
        students={students}
        classes={[...schoolClasses, ...personalClasses]}
      />}

      {/* 使用次数详情弹窗 */}
      <Modal
        open={Boolean(usageDetailModal?.open)}
        onClose={() => setUsageDetailModal(null)}
        size="md"
        title="题目使用记录"
        description={usageDetailModal ? `该题目已被使用 ${usageDetailModal.question.usageCount} 次` : undefined}
      >
        {usageDetailModal && (
          <div className="space-y-3">
            {usageResourcesLoading && !usageResourcesLoaded ? (
              <div className="flex items-center justify-center py-8">
                <Spinner size={20} />
              </div>
            ) : (() => {
              const usingLectures = getLecturesUsingQuestion(usageDetailModal.question.id);
              const usingExamPapers = getExamPapersUsingQuestion(usageDetailModal.question.id);
              const usingResources = [
                ...usingLectures.map((resource) => ({ type: "lecture" as const, resource })),
                ...usingExamPapers.map((resource) => ({ type: "examPaper" as const, resource })),
              ].sort((a, b) =>
                new Date(b.resource.updatedAt).getTime() - new Date(a.resource.updatedAt).getTime(),
              );
              if (usingResources.length === 0) {
                return (
                  <div className="py-8 text-center text-sm text-ink-500">
                    <FileText className="w-8 h-8 mx-auto mb-2 text-ink-300" />
                    暂无讲义或试卷使用此题目
                  </div>
                );
              }
              return (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-ink-500 mb-2">
                    共 {usingResources.length} 个讲义/试卷使用了此题目：
                  </div>
                  {usingResources.map(({ type, resource }) => (
                    <button
                      type="button"
                      key={`${type}:${resource.id}`}
                      onClick={() => {
                        setUsageDetailModal(null);
                        openPage(
                          type === "lecture"
                            ? `/lectures/${resource.id}/preview`
                            : `/exam-papers/${resource.id}/preview`,
                        );
                      }}
                      className="flex w-full items-center justify-between p-3 rounded-md border border-ink-200 hover:border-gold-300 hover:bg-gold-50/30 transition-all group text-left"
                      aria-label={`预览${type === "lecture" ? "讲义" : "试卷"}“${resource.title}”`}
                    >
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className="w-8 h-8 rounded-md bg-teal-50 text-teal-600 flex items-center justify-center flex-shrink-0">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-ink-900 truncate">
                            {resource.title}
                            <span className="ml-2 text-[10px] font-normal text-ink-400">
                              {type === "lecture" ? "讲义" : "试卷"}
                            </span>
                          </div>
                          <div className="text-xs text-ink-500 mt-0.5">
                            {resource.grade} · {resource.schoolYear} ·
                            <span className={cn(
                              "ml-1 px-1.5 py-0.5 rounded text-[10px]",
                              resource.status === "published" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                            )}>
                              {resource.status === "published" ? "已发布" : "草稿"}
                            </span>
                          </div>
                        </div>
                      </div>
                      <span className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-gold-700 group-hover:bg-gold-100 transition-colors flex-shrink-0 ml-3">
                        预览
                        <ExternalLink className="w-3 h-3" />
                      </span>
                    </button>
                  ))}
                </div>
              );
            })()}
            <QuestionStudentUsage key={usageDetailModal.question.id} questionId={usageDetailModal.question.id} />
          </div>
        )}
      </Modal>

    </div>
  );
}

function SelectFilter({
  label, value, options, onChange, icon,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  icon?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={cn(
          "flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm transition-all",
          value
            ? "bg-gold-50 border-gold-200 text-gold-800"
            : "bg-paper border-ink-200 text-ink-600 hover:border-ink-300",
        )}
      >
        {icon}
        <span>{label}</span>
        {value && <span className="font-medium">· {options.find((o) => o.value === value)?.label}</span>}
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute top-full left-0 mt-1 w-40 bg-paper border border-ink-100 rounded-lg shadow-lg z-20 py-1 animate-fade-in">
            <button
              onClick={() => { onChange(""); setOpen(false); }}
              className={cn(
                "w-full text-left px-3 py-1.5 text-sm hover:bg-mist transition-colors",
                !value && "text-gold-700 font-medium",
              )}
            >
              全部
            </button>
            {options.map((o) => (
              <button
                key={o.value}
                onClick={() => { onChange(o.value); setOpen(false); }}
                className={cn(
                  "w-full text-left px-3 py-1.5 text-sm hover:bg-mist transition-colors",
                  value === o.value && "text-gold-700 font-medium",
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function MultiFilter({
  label, values, options, onToggle, icon,
}: {
  label: string;
  values: string[];
  options: { value: string; label: string }[];
  onToggle: (v: string) => void;
  icon?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={cn(
          "flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm transition-all",
          values.length > 0
            ? "bg-ink-50 border-ink-300 text-ink-800"
            : "bg-paper border-ink-200 text-ink-600 hover:border-ink-300",
        )}
      >
        {icon}
        <span>{label}</span>
        {values.length > 0 && (
          <span className="px-1.5 py-0.5 bg-ink-900 text-paper rounded text-xs font-medium">
            {values.length}
          </span>
        )}
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute top-full left-0 mt-1 w-36 bg-paper border border-ink-100 rounded-lg shadow-lg z-20 py-1 animate-fade-in">
            {options.map((o) => {
              const checked = values.includes(o.value);
              return (
                <button
                  key={o.value}
                  onClick={() => onToggle(o.value)}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-mist transition-colors text-left"
                >
                  <span
                    className={cn(
                      "w-3.5 h-3.5 rounded border flex items-center justify-center flex-shrink-0",
                      checked ? "bg-gold-400 border-gold-400 text-ink-900" : "border-ink-300 bg-white",
                    )}
                  >
                    {checked && (
                      <svg viewBox="0 0 12 12" className="w-2.5 h-2.5" fill="currentColor">
                        <path d="M10 3L4.5 8.5 2 6l-.7.7L4.5 9.9 10.7 3.7z" />
                      </svg>
                    )}
                  </span>
                  <span className={cn(checked ? "text-ink-900 font-medium" : "text-ink-600")}>
                    {o.label}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function ToggleFilter({
  label, checked, onChange, icon,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  icon?: React.ReactNode;
}) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className={cn(
        "flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm transition-all",
        checked
          ? "bg-gold-50 border-gold-300 text-gold-800"
          : "bg-paper border-ink-200 text-ink-600 hover:border-ink-300",
      )}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function QuestionRow({
  question, schoolStat, mode, chapterMap, knowledgeMap, methodMap, teacher,
  students, resourceStudents, classes, followedStudentIds, sameQuestionIds, selectedStudentIds, studentAnswerRecords, pendingQuestionKeys,
  defaultBasket, showChapter, showKnowledge, showMethod = true, showRemark, showStudentAnswers,
  isUsedBySelectedStudents, lecturesUsingQuestion, examPapersUsingQuestion,
  usageResourcesLoaded, usageResourcesLoading, onLoadUsageResources,
  onView, onEdit, onAddToBasket, onQuickAddToDefault, onRemoveFromDefault, isInDefaultBasket,
  containingBasketNames = [],
  onShowUsageDetail, onNavigateToLecture,
  onQuickEdit, onShare, onAdapt, onInsertLinks, onInsertDemonstrations, onExplanationVideo, onDelete, onShowRelated,
  onDownload, onReplace, onUpdateStudentAnswer,
  tagOrder,
  hiddenTags,
  wideLayout,
  selected,
  donated,
  donationLocked,
  onToggleSelection,
  onChooseSubject,
  getQuestionTypeLabel,
  getSourceLabel,
  getCategoryLabel,
  normalizeCategory,
}: {
  question: Question;
  schoolStat?: SchoolQuestionStat;
  mode: Mode;
  chapterMap: Map<string, string>;
  knowledgeMap: Map<string, string>;
  methodMap: Map<string, string>;
  teacher: any;
  students: Student[];
  resourceStudents?: ReadonlyArray<Pick<Student, "id" | "name" | "classId">>;
  classes: Array<SchoolClass | PersonalClass>;
  followedStudentIds: ReadonlySet<string>;
  sameQuestionIds: string[];
  selectedStudentIds: string[];
  studentAnswerRecords: AnswerRecord[];
  pendingQuestionKeys: Set<string>;
  defaultBasket?: { id: string; name: string; isDefault?: boolean; questionIds?: string[] } | undefined;
  showChapter?: boolean;
  showKnowledge?: boolean;
  showMethod?: boolean;
  showRemark?: boolean;
  showStudentAnswers?: boolean;
  isUsedBySelectedStudents: boolean;
  lecturesUsingQuestion: Lecture[];
  examPapersUsingQuestion: ExamPaper[];
  usageResourcesLoaded: boolean;
  usageResourcesLoading: boolean;
  onLoadUsageResources: () => Promise<void>;
  onView: (q: Question) => void;
  onEdit?: (q: Question) => void;
  onAddToBasket: (q: Question) => void;
  onQuickAddToDefault?: (q: Question) => void;
  onRemoveFromDefault?: (q: Question) => void;
  isInDefaultBasket?: boolean;
  containingBasketNames?: string[];
  onShowUsageDetail: (q: Question) => void;
  onNavigateToLecture: (lectureId: string) => void;
  onQuickEdit: (q: Question) => void;
  onShare: (q: Question) => void;
  onAdapt: (q: Question) => void;
  onInsertLinks: (q: Question) => void;
  onInsertDemonstrations: (q: Question) => void;
  onExplanationVideo: (q: Question) => void;
  onDelete: (q: Question) => void;
  onShowRelated: (type: "chapter" | "knowledge" | "keyword", value: string, title: string, desc?: string) => void;
  onDownload: (q: Question) => void;
  onReplace?: (q: Question) => void;
  onUpdateStudentAnswer?: (studentId: string, questionId: string, score: AnswerScore | null) => void;
  tagOrder: string[];
  hiddenTags: string[];
  wideLayout?: boolean;
  selected?: boolean;
  donated?: boolean;
  donationLocked?: boolean;
  onToggleSelection?: (q: Question) => void;
  onChooseSubject?: (q: Question) => void;
  getQuestionTypeLabel: (type: Question["type"]) => string;
  getSourceLabel: (value?: string) => string;
  getCategoryLabel: (value?: string) => string;
  normalizeCategory: (value: string) => string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [editingAnswers, setEditingAnswers] = useState(false);
  const [expandedAnswerClassIds, setExpandedAnswerClassIds] = useState<Set<string>>(new Set());
  const chapterNames = question.chapterIds.map((id) => chapterMap.get(id) || "已关联章节（名称暂不可用）");
  const pointNames = question.knowledgePointIds.map((id) => knowledgeMap.get(id) || "已关联知识点（名称暂不可用）");
  const methodNames = (question.thoughtMethodIds || []).map((id) => methodMap.get(id) || "已关联思想方法（名称暂不可用）");
  const hasChapter = question.chapterIds.length > 0;
  const hasPoint = question.knowledgePointIds.length > 0;
  const usageResources = useMemo(() => [
    ...lecturesUsingQuestion.map((resource) => ({ type: "讲义" as const, resource })),
    ...examPapersUsingQuestion.map((resource) => ({ type: "试卷" as const, resource })),
  ].sort((a, b) => (
    new Date(b.resource.updatedAt).getTime() - new Date(a.resource.updatedAt).getTime()
  )), [examPapersUsingQuestion, lecturesUsingQuestion]);

  const questionStudentAnswers = useMemo(() => {
    if (mode !== "use" || selectedStudentIds.length === 0) return [];
    const matchingIds = new Set([question.id, ...sameQuestionIds]);
    const latest = new Map<string, AnswerRecord>();
    for (const record of studentAnswerRecords) {
      if (!matchingIds.has(record.questionId)) continue;
      const existing = latest.get(record.studentId);
      if (!existing || record.answeredAt > existing.answeredAt
        || (record.answeredAt === existing.answeredAt && record.questionId === question.id)) {
        latest.set(record.studentId, record);
      }
    }
    return selectedStudentIds.map((sid) => {
      const student = students.find((item) => item.id === sid) || resourceStudents?.find((item) => item.id === sid);
      const record = latest.get(sid);
      const score = record ? inferScore(record) : null;
      const pending = !record && pendingQuestionKeys.has(sid + ":" + question.id);
      return { student, studentId: sid, record, score, pending };
    });
  }, [mode, selectedStudentIds, students, resourceStudents, studentAnswerRecords, pendingQuestionKeys, question.id, sameQuestionIds]);

  const visibleStudentAnswers = useMemo(() => {
    if (editingAnswers || questionStudentAnswers.length <= 5) return questionStudentAnswers;
    return [...questionStudentAnswers]
      .sort((a, b) => {
        const priority = (item: typeof a) => {
          if (item.score) return 0;
          const personal = classes.some((group) => group.type === "personal" && group.studentIds.includes(item.studentId));
          const taught = classes.some((group) => group.type === "school" && group.id === item.student?.classId);
          if (personal && !taught) return 1;
          return followedStudentIds.has(item.studentId) ? 2 : 3;
        };
        return priority(a) - priority(b);
      })
      .slice(0, 5);
  }, [editingAnswers, questionStudentAnswers, followedStudentIds, classes]);

  const answerClassGroups = useMemo(() => {
    const groups = new Map<string, { name: string; answers: typeof questionStudentAnswers }>();
    for (const item of questionStudentAnswers) {
      const schoolClass = classes.find((value) => value.type === "school" && value.id === item.student?.classId);
      const personalClass = classes.find((value) => value.type === "personal" && value.studentIds.includes(item.studentId));
      const classInfo = schoolClass || personalClass;
      const id = classInfo?.id || "other";
      if (!groups.has(id)) groups.set(id, { name: classInfo?.name || "其他学生", answers: [] });
      groups.get(id)!.answers.push(item);
    }
    return [...groups.entries()].map(([id, value]) => ({ id, ...value }));
  }, [classes, questionStudentAnswers]);

  const renderStudentAnswer = ({ student, studentId: selectedId, score, pending }: typeof questionStudentAnswers[number]) => {
    const name = student?.name || "未知学生";
    const studentId = students.some((item) => item.id === selectedId) ? selectedId : undefined;
    if (editingAnswers && onUpdateStudentAnswer && studentId) {
      const options: Array<{ value: AnswerScore | null; label: string; cls: string }> = [
        { value: null, label: pending ? "待做" : "未做", cls: "bg-ink-100 text-ink-500 border-ink-200" },
        { value: "done", label: "已做", cls: "bg-teal-50 text-teal-700 border-teal-200" },
        { value: "correct", label: "全对", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
        { value: "partial", label: "半对", cls: "bg-amber-50 text-amber-700 border-amber-200" },
        { value: "wrong", label: "做错", cls: "bg-red-50 text-red-700 border-red-200" },
      ];
      return (
        <div
          key={studentId}
          className="flex flex-col gap-1 p-1.5 rounded border border-ink-200 bg-paper"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="text-[10px] font-medium text-ink-700 px-1">{name}</span>
          <div className="flex gap-0.5">
            {options.map((opt) => (
              <button
                key={opt.label}
                onClick={() => onUpdateStudentAnswer(studentId, question.id, opt.value)}
                className={cn(
                  "px-1.5 py-0.5 rounded text-[10px] border transition-colors",
                  score === opt.value
                    ? opt.cls + " font-semibold"
                    : "bg-white text-ink-400 border-ink-100 hover:border-ink-300",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      );
    }
    if (!score) {
      return (
        <span
          key={selectedId}
          className={cn(
            "inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px]",
            pending
              ? "bg-sky-50 text-sky-700 border border-sky-200"
              : "bg-ink-100 text-ink-500",
          )}
          title={pending ? "待做" : "未作答"}
        >
          <span className={cn(
            "w-1.5 h-1.5 rounded-full",
            pending ? "bg-sky-500" : "bg-ink-300",
          )} />
          {name}
          <span className="opacity-70">{pending ? "待做" : "未做"}</span>
        </span>
      );
    }
    const config = {
      done: { bg: "bg-teal-50", text: "text-teal-700", border: "border-teal-200", dot: "bg-teal-500", label: "已做" },
      correct: { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200", dot: "bg-emerald-500", label: "全对" },
      partial: { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200", dot: "bg-amber-500", label: "半对" },
      wrong: { bg: "bg-red-50", text: "text-red-700", border: "border-red-200", dot: "bg-red-500", label: "做错" },
    }[score];
    return (
      <span
        key={selectedId}
        className={cn(
          "inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] border",
          config.bg, config.text, config.border,
        )}
        title={`${name}：${config.label}`}
      >
        <span className={cn("w-1.5 h-1.5 rounded-full", config.dot)} />
        {name}
        <span className="opacity-80">{config.label}</span>
      </span>
    );
  };

  // 管理模式：只有点击题干/选项区域才展开，其他区域不触发
  const handleStemClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setExpanded(!expanded);
  };

  const handleCardClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest("button") || target.closest("a")) return;
    // 使用模式：整张卡片点击展开；管理模式：只有题干区域点击才展开
    if (mode === "use") {
      setExpanded(!expanded);
    }
  };

  return (
    <div
      className={cn(
        "card-base hover:shadow-cardHover transition-all group",
        wideLayout ? "p-5" : "p-4",
        expanded && "ring-2 ring-gold-300/60",
        selected && "bg-gold-50/20",
      )}
      onClick={handleCardClick}
    >
      <div className="flex items-start gap-4 cursor-pointer">
        {onToggleSelection && (
          <button
            onClick={(event) => {
              event.stopPropagation();
              onToggleSelection(question);
            }}
            className={cn(
              "mt-0.5 flex-shrink-0 rounded p-0.5 transition-colors",
              selected ? "text-gold-600" : "text-ink-300 hover:text-gold-600",
            )}
            title={selected ? "取消选择" : "选择资源"}
          >
            {selected
              ? <CheckSquare className="w-4 h-4" />
              : <Square className="w-4 h-4" />}
          </button>
        )}
        <div className="flex-1 min-w-0">
          {/* 选中学生的答题情况（显示在题目上方，可折叠，支持编辑） */}
          {questionStudentAnswers.length > 0 && showStudentAnswers !== false && (
            <div className="mb-2.5 p-2 rounded-md bg-mist/60 border border-ink-100">
              <div className="flex items-center gap-1.5 mb-1.5">
                <Users className="w-3 h-3 text-ink-500" />
                <span className="text-[11px] font-medium text-ink-500">学生答题情况</span>
                <span className="text-[10px] text-ink-400">
                  （{questionStudentAnswers.filter((a) => a.score).length}/{questionStudentAnswers.length} 已答）
                </span>
                {onUpdateStudentAnswer && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingAnswers(!editingAnswers);
                      setExpandedAnswerClassIds(new Set());
                    }}
                    className="ml-auto text-[10px] text-gold-600 hover:text-gold-700 font-medium"
                  >
                    {editingAnswers ? "完成" : "编辑"}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {editingAnswers && answerClassGroups.length > 1 ? (
                  <div className="w-full space-y-1.5">
                    {answerClassGroups.map((group) => (
                      <div key={group.id} className="rounded border border-ink-200 bg-paper">
                        <button
                          type="button"
                          className="flex w-full items-center justify-between px-2 py-1.5 text-xs text-ink-700"
                          aria-expanded={expandedAnswerClassIds.has(group.id)}
                          onClick={(event) => {
                            event.stopPropagation();
                            setExpandedAnswerClassIds((current) => {
                              const next = new Set(current);
                              if (next.has(group.id)) next.delete(group.id);
                              else next.add(group.id);
                              return next;
                            });
                          }}
                        >
                          <span>{group.name}（{group.answers.length} 人）</span>
                          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", expandedAnswerClassIds.has(group.id) && "rotate-180")} />
                        </button>
                        {expandedAnswerClassIds.has(group.id) && (
                          <div className="flex flex-wrap gap-1.5 border-t border-ink-100 p-2">
                            {group.answers.map(renderStudentAnswer)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : visibleStudentAnswers.map(renderStudentAnswer)}
                {!editingAnswers && questionStudentAnswers.length > 5 && (
                  <span className="px-1 py-0.5 text-[11px] text-ink-500">等</span>
                )}

              </div>
            </div>
          )}

          {/* 标签行 */}
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            {isUsedBySelectedStudents && (
              <Badge variant="gold">
                <CheckCircle2 className="w-3 h-3 mr-0.5" />
                已选用
              </Badge>
            )}
            {(question.board || question.boardImages?.length) && (
              <Badge variant="gold" className="bg-sky-50 text-sky-700 border-sky-200">
                <NotebookPen className="w-3 h-3 mr-0.5" />
                有板书
              </Badge>
            )}
            {tagOrder.filter((key) => !hiddenTags.includes(key)).map((key) => {
              switch (key) {
                case "type":
                  return <Badge key="type" variant="ink">{getQuestionTypeLabel(question.type)}</Badge>;
                case "difficulty":
                  return (
                    <span key="difficulty" className="contents">
                      <Badge
                        variant={
                          question.difficulty <= 2 ? "green" : question.difficulty <= 3 ? "amber" : "red"
                        }
                      >
                        {difficultyLabel[question.difficulty]}
                      </Badge>
                      <span className="text-xs text-ink-500">
                        校得分率 {schoolStat?.scoreRate == null ? "—" : `${Math.round(schoolStat.scoreRate * 100)}%`}
                        （{schoolStat ? `${schoolStat.studentCount}人` : "—"}）
                      </span>
                    </span>
                  );
                case "recommendation":
                  return question.recommendation >= 4 ? (
                    <Badge key="recommendation" variant="gold">推荐 {question.recommendation}</Badge>
                  ) : null;
                case "remark":
                  return (question.remarks && question.remarks.length > 0) || question.remark ? (
                    <Badge key="remark" variant="gold" className="bg-gold-50 text-gold-700 border-gold-200">
                      <FileText className="w-3 h-3 mr-0.5" />
                      备注 {question.remarks?.length || (question.remark ? 1 : 0)}
                    </Badge>
                  ) : null;
                case "source":
                  return question.sourceType ? (
                    <span key="source" className="text-xs text-ink-400">
                      来源：{getSourceLabel(question.sourceType)}
                    </span>
                  ) : null;
                case "category":
                  return questionCategories(question).length ? (
                    <span key="category" className="text-xs text-ink-400">
                      · {[...new Set(questionCategories(question).map(normalizeCategory))].map(getCategoryLabel).join("、")}
                    </span>
                  ) : null;
                case "grade":
                  return question.grade ? (
                    <span key="grade" className="text-xs text-ink-400">· {question.grade}</span>
                  ) : null;
                case "schoolYear":
                  return question.schoolYear ? (
                    <span key="schoolYear" className="text-xs text-ink-400">· {question.schoolYear}</span>
                  ) : null;
                case "usage":
                  return (
                    <div key="usage" className="relative ml-auto group/usage">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onShowUsageDetail(question);
                        }}
                        onMouseEnter={() => void onLoadUsageResources()}
                        onFocus={() => void onLoadUsageResources()}
                        className="text-xs text-ink-400 hover:text-gold-600 flex items-center gap-1 cursor-pointer transition-colors"
                        aria-label={`使用 ${question.usageCount} 次，查看使用记录`}
                      >
                        使用 {question.usageCount} 次
                        <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", expanded && "rotate-180")} />
                      </button>
                      <div
                        role="tooltip"
                        className="invisible absolute right-0 bottom-full z-30 mb-2 w-72 rounded-lg border border-ink-100 bg-paper p-2.5 text-left shadow-lg opacity-0 transition-opacity group-hover/usage:visible group-hover/usage:opacity-100 group-focus-within/usage:visible group-focus-within/usage:opacity-100"
                      >
                        <div className="mb-1.5 text-[11px] font-medium text-ink-500">引用此题目的文档</div>
                        {usageResourcesLoading && !usageResourcesLoaded ? (
                          <div className="py-2 text-xs text-ink-400">正在加载…</div>
                        ) : usageResources.length === 0 ? (
                          <div className="py-2 text-xs text-ink-400">暂无引用此题目的讲义或试卷</div>
                        ) : (
                          <div className="max-h-64 space-y-1 overflow-y-auto">
                            {usageResources.map(({ type, resource }) => (
                              <div key={`${type}:${resource.id}`} className="flex items-center gap-2 rounded px-1.5 py-1 text-xs text-ink-700">
                                <span className="flex-1 truncate">{resource.title}</span>
                                <span className="flex-shrink-0 text-[10px] text-ink-400">{type}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                default:
                  return null;
              }
            })}
          </div>

          {/* 题干+选项区域（管理模式下点击此区域才展开答案） */}
          <div
            className={mode === "manage" ? "cursor-pointer" : undefined}
            onClick={mode === "manage" ? handleStemClick : undefined}
          >
            {/* 题干 */}
            <div className={cn(
              "text-ink-900 leading-relaxed mb-2",
              wideLayout ? "text-base" : "text-sm",
            )}>
              <MathHtml geographyLabels={question.subject?.trim() === "地理"} geographyChoiceGroup={isGeographyChoiceGroup(question.stem, question.type, question.subject)} className="whitespace-pre-wrap">{question.stem}</MathHtml>
            </div>

            {/* 选项（网格布局，根据选项长度动态调整列数；答案高亮仅在展开时显示） */}
            {question.options && question.options.length > 0 && (() => {
              const gridCols = getQuestionOptionGridColumns(question.options);
              return (
                <div className={cn(
                  "mb-2 grid gap-x-4 gap-y-1.5 text-ink-700",
                  wideLayout ? "text-sm" : "text-xs",
                  gridCols,
                )}>
                  {question.options.map((opt, i) => (
                    <div
                      key={i}
                      className={cn(
                        "flex items-start gap-1",
                        expanded && question.answer.includes(String.fromCharCode(65 + i)) && "text-emerald-700 font-medium"
                      )}
                    >
                      <span className={cn("font-mono font-semibold flex-shrink-0", question.subject?.trim() === "地理" && geographyOptionLabelClass(i) + " rounded px-1")}>
                        {String.fromCharCode(65 + i)}.
                      </span>
                      <MathHtml className="min-w-0 break-all">{opt}</MathHtml>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          {/* 展开时显示答案、解析与总结，选项已在上方常驻显示 */}
          {expanded && (
            <QuestionExpandedDetails question={question} wideLayout={wideLayout} />
          )}

          {/* 章节与知识点（可点击，使用模式下可隐藏） */}
          {(showChapter !== false || showKnowledge !== false || showMethod) && (
            <div className="flex items-start gap-3 mb-2 flex-wrap">
              {showChapter !== false && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <BookOpen className="w-3 h-3 text-gold-500 flex-shrink-0 mt-0.5" />
                  {hasChapter ? (
                    chapterNames.map((n, index) => (
                      <button
                        key={question.chapterIds[index]}
                        onClick={(e) => {
                          e.stopPropagation();
                          onShowRelated("chapter", question.chapterIds[index], `章节：${n}`, `查看同章节「${n}」下的所有题目`);
                        }}
                        className="tag-gold text-xs py-0.5 cursor-pointer hover:bg-gold-200 transition-colors"
                        title="点击查看同章节题目"
                      >
                        {n}
                      </button>
                    ))
                  ) : (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickEdit(question);
                      }}
                      className="text-xs text-ink-400 italic hover:text-gold-600 cursor-pointer"
                      title="点击编辑章节"
                    >
                      未关联章节
                    </button>
                  )}
                </div>
              )}
              {showKnowledge !== false && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Lightbulb className="w-3 h-3 text-teal-500 flex-shrink-0 mt-0.5" />
                  {hasPoint ? (
                    pointNames.map((n, index) => (
                      <button
                        key={question.knowledgePointIds[index]}
                        onClick={(e) => {
                          e.stopPropagation();
                          onShowRelated("knowledge", question.knowledgePointIds[index], `知识点：${n}`, `查看同知识点「${n}」下的所有题目`);
                        }}
                        className="tag-teal text-xs py-0.5 cursor-pointer hover:bg-teal-200 transition-colors"
                        title="点击查看同知识点题目"
                      >
                        {n}
                      </button>
                    ))
                  ) : (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickEdit(question);
                      }}
                      className="text-xs text-ink-400 italic hover:text-teal-600 cursor-pointer"
                      title="点击编辑知识点"
                    >
                      未关联知识点
                    </button>
                  )}
                </div>
              )}
              {showMethod && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Lightbulb className="w-3 h-3 text-teal-500 flex-shrink-0 mt-0.5" />
                  <span className="text-xs text-ink-500">思想方法：</span>
                  {methodNames.length > 0 ? (
                    methodNames.map((name, index) => (
                      <span key={question.thoughtMethodIds![index]} className="tag-teal text-xs py-0.5">{name}</span>
                    ))
                  ) : (
                    <button
                      onClick={(event) => {
                        event.stopPropagation();
                        onQuickEdit(question);
                      }}
                      className="text-xs text-ink-400 italic hover:text-teal-600 cursor-pointer"
                      title="点击编辑思想方法"
                    >
                      未关联思想方法
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 备注（可点击，使用模式下可隐藏） */}
          {showRemark !== false && ((question.remarks && question.remarks.length > 0) || question.remark) ? (
            <div className="space-y-1.5">
              {(question.remarks || []).length > 0 ? (
                question.remarks!.slice(0, 2).map((r) => (
                  <div
                    key={r.id}
                    className="flex items-start gap-1.5 text-xs text-ink-600 bg-gold-50/50 px-2 py-1.5 rounded border border-gold-100"
                  >
                    <span className="text-gold-600 font-medium flex-shrink-0">备注：</span>
                    <div className="flex-1 min-w-0">
                      <div className="truncate">{r.content}</div>
                      <div className="text-[10px] text-ink-400 mt-0.5">
                        {new Date(r.updatedAt).toLocaleString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="flex items-start gap-1.5 text-xs text-ink-600 bg-gold-50/50 px-2 py-1.5 rounded border border-gold-100">
                  <span className="text-gold-600 font-medium flex-shrink-0">备注：</span>
                  <span className="truncate flex-1">{question.remark}</span>
                </div>
              )}
              {(question.remarks?.length || 0) > 2 && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onQuickEdit(question);
                  }}
                  className="text-[11px] text-ink-400 pl-2 hover:text-gold-600"
                >
                  还有 {question.remarks!.length - 2} 条备注，点击查看全部
                </button>
              )}
            </div>
          ) : (
            showRemark !== false && mode === "manage" && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickEdit(question);
                }}
                className="text-xs text-ink-400 italic hover:text-gold-600 cursor-pointer"
                title="点击添加备注"
              >
                + 添加备注
              </button>
            )
          )}

          {!!question.demonstrations?.length && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-600">
              <span className="font-medium">演示：</span>
              {question.demonstrations.map((item) => (
                <span key={item.materialId} className="rounded border border-ink-100 bg-mist/40 px-2 py-1" title={item.title}>
                  {item.remark || item.title}
                </span>
              ))}
            </div>
          )}

          {/* 底部操作菜单 */}
          <div className="mt-3 pt-2 border-t border-ink-50">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              {/* 左侧：添加到资源篮（固定显示，不参与折叠） */}
              <div className="flex items-center gap-1.5">
                {defaultBasket ? (
                  <div className="relative flex items-center">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isInDefaultBasket && onRemoveFromDefault) {
                          onRemoveFromDefault(question);
                        } else if (!isInDefaultBasket && onQuickAddToDefault) {
                          onQuickAddToDefault(question);
                        }
                      }}
                      className={cn(
                        "flex items-center gap-1 px-3 py-1.5 rounded-l-md text-xs font-medium transition-colors border",
                        isInDefaultBasket
                          ? "bg-gold-50 text-gold-700 border-gold-200 hover:bg-gold-100"
                          : "bg-gold-500 text-white border-gold-500 hover:bg-gold-600"
                      )}
                      title={isInDefaultBasket ? `已在默认资源篮「${defaultBasket?.name || ""}」，点击移除` : `添加到默认资源篮「${defaultBasket?.name || ""}」`}
                    >
                      <ShoppingBasket className="w-3.5 h-3.5" />
                      {isInDefaultBasket ? "已加入" : "添加到默认"}
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddToBasket(question);
                      }}
                      className={cn(
                        "px-2 py-1.5 rounded-r-md text-xs border border-l-0 transition-colors",
                        isInDefaultBasket
                          ? "bg-gold-50 text-gold-700 border-gold-200 hover:bg-gold-100"
                          : "bg-gold-500 text-white border-gold-500 hover:bg-gold-600"
                      )}
                      title="选择其他资源篮"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <BasketCountBadge baskets={containingBasketNames} />
                  </div>
                ) : (
                  <div className="relative flex items-center">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddToBasket(question);
                      }}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium bg-gold-500 text-white hover:bg-gold-600 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      添加到默认
                    </button>
                    <BasketCountBadge baskets={containingBasketNames} />
                  </div>
                )}
              </div>

              {/* 右侧：其他操作按钮（可折叠） */}
              <QuestionActionsBar
                question={question}
                actions={[
                  ...(onChooseSubject ? [{
                    key: "changeSubject",
                    label: question.subjectReviewRequired ? "选择学科" : "切换学科",
                    icon: <Tags className="w-3.5 h-3.5" />,
                    variant: "outline" as const,
                    onClick: () => onChooseSubject(question),
                  }] : []),
                  {
                    key: "edit",
                    label: "完整编辑",
                    icon: <Edit3 className="w-3.5 h-3.5" />,
                    variant: "ghost",
                    onClick: () => onEdit?.(question),
                  },
                  {
                    key: "adapt",
                    label: "题目改编",
                    icon: <WandSparkles className="w-3.5 h-3.5" />,
                    variant: "gold",
                    onClick: () => onAdapt(question),
                  },
                  {
                    key: "demonstrations",
                    label: "插入演示",
                    icon: <FileText className="w-3.5 h-3.5" />,
                    variant: "ghost",
                    onClick: () => onInsertDemonstrations(question),
                  },
                  {
                    key: "links",
                    label: "插入链接",
                    icon: <Link2 className="w-3.5 h-3.5" />,
                    variant: "ghost",
                    onClick: () => onInsertLinks(question),
                  },
                  {
                    key: "video",
                    label: "讲解视频",
                    icon: <Video className="w-3.5 h-3.5" />,
                    variant: "ghost",
                    onClick: () => onExplanationVideo(question),
                  },
                  {
                    key: "download",
                    label: "下载题目",
                    icon: <Download className="w-3.5 h-3.5" />,
                    variant: "ghost",
                    onClick: () => onDownload(question),
                  },
                  {
                    key: "replace",
                    label: "替换题目",
                    icon: <RefreshCw className="w-3.5 h-3.5" />,
                    variant: "ghost",
                    onClick: () => onReplace?.(question),
                  },
                  {
                    key: "share",
                    label: "分享题目",
                    icon: <Share2 className="w-3.5 h-3.5" />,
                    variant: "ghost",
                    onClick: () => onShare(question),
                  },
                  {
                    key: "quickEdit",
                    label: "调整属性",
                    icon: <Edit3 className="w-3.5 h-3.5" />,
                    variant: "ghost",
                    onClick: () => onQuickEdit(question),
                  },
                  {
                    key: "delete",
                    label: "删除题目",
                    icon: <Trash2 className="w-3.5 h-3.5" />,
                    variant: "danger",
                    onClick: () => onDelete(question),
                  },
                ]}
              />
            </div>
          </div>
        </div>
        {donated && (
          <div className="flex-shrink-0">
            <Badge variant="teal">已捐赠</Badge>
          </div>
        )}
        {donationLocked && (
          <div className="flex-shrink-0">
            <Badge variant="ink">平台副本</Badge>
          </div>
        )}
      </div>
    </div>
  );
}
