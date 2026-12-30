import { DocumentAnnotationSummaryActions } from "@/components/resources/DocumentAnnotationSummaryActions";
import { QuestionAnnotationSummary } from "@/components/resources/QuestionAnnotationSummary";
import { openPage } from "@/lib/navigation";
import { activeTeacherSubject, isMathSubjectTeacher } from "@/lib/math-subject";
import { lazy, Suspense, useEffect, useState, useMemo, useCallback, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  Search, FileQuestion, BookOpen, Lightbulb,
  Calendar, Eye, Presentation, FileBox,
  ArrowUpDown, Clock, ChevronDown, ChevronRight,
  FileSpreadsheet, Sparkles, Trash2, Share2, Upload, Filter, Library, FileText,
  PlayCircle, Copy, MessageSquareText, Star, Video,
  ShoppingCart, CheckSquare, Square, Plus, X,
  Layout, Network, LayoutGrid, List,
  Gift, Users, Pencil, Check, Tags,
  Folder, FolderPlus, FolderMinus, ArrowUp, ArrowDown, Download, FlaskConical,
} from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { toast } from "@/stores/ui";
import { lessonCoursewareService, loadEditableCoursewarePptSlides } from "@/services/lessonCourseware";
import { questionService } from "@/services/question";
import { clearResourceCache, readResourceCache, resourceCacheKey, writeResourceCache } from "@/lib/resource-cache";
import { loadQuestionDirectory, useQuestionDirectory, writeQuestionDirectory } from "@/lib/question-directory";
import { prepService } from "@/services/prep";
import { examPaperService } from "@/services/examPaper";
import { scannerService, type ScannerPageRecord } from "@/services/scanner";
import { scannerSheetStatistics } from "@/lib/scanner-statistics";
import { coursewareService } from "@/services/courseware";
import { ResourceCover } from "@/components/resource/ResourceCover";
import { clearAnswerSheetCoverCache } from "@/lib/answer-sheet-cover-cache";
import {
  MATH_LAB_MATERIAL_TYPE,
  mathLabExperimentSummary,
} from "@/lib/math-lab-material";
import { uploadFile } from "@/services/api";
import { materialService } from "@/services/material";
import { lectureService } from "@/services/lecture";
import { shareService } from "@/services/share";
import { donationService } from "@/services/donation";
import { knowledgeService } from "@/services/knowledge";
import { isKnowledgeTreeEnabled, knowledgeTreeKinds } from "@/lib/knowledge-tree-visibility";
import { reflectionService } from "@/services/reflection";
import { basketService } from "@/services/basket";
import { resourceFolderService } from "@/services/resourceFolder";
import { quotaService } from "@/services/quota";
import { classService } from "@/services/class";
import { analyticsService, type KnowledgeMastery } from "@/services/analytics";
import { PageHeader } from "@/components/layout/PageHeader";
import { ResizableSidebarLayout } from "@/components/layout/ResizableSidebarLayout";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { Textarea, Input } from "@/components/ui/Input";
import { SearchableTree } from "@/components/tree/SearchableTree";
import type {
  Lecture, ExamPaper, Courseware, Material, Question,
  TreeNode, FilterLogic, ShareScope,
  CoursewareType, MaterialType, ShareableResourceType,
  Reflection, Basket, AnyClass, Student, ResourceStudentChoice, AnswerRecord,
  DonationCheckResult, DonationDecision, DonationItem, PlatformDonation, ResourceSemester,
  ResourceFolder, ResourceFolderType, PersonalClass,
  UserQuotaSnapshot, ResourcePage,
} from "@/types";
import { timeAgo } from "@/lib/service-utils";
import { genId } from "@/lib/service-utils";
import { cn } from "@/lib/utils";
import { getQuestionOptionGridColumns } from "@/lib/question-option-layout";
import { questionContentSimilarity } from "@/lib/question-similarity";
import { subjectAwareDefaultQuestionScore } from "@/lib/question-default-score";
import { ResourceStudentPickerModal } from "@/components/student/ResourceStudentPickerModal";
import { documentStudentProgressLabel, type PendingQuestionAssignment } from "@/lib/document-student-progress";
import {
  QuestionDuplicateReviewModal,
  type QuestionDuplicateResolution,
} from "@/components/extract/QuestionDuplicateReviewModal";
import { AddToBasketDropdown } from "@/components/basket/AddToBasketDropdown";
import { BatchQuestionBasketModal } from "@/components/basket/BatchQuestionBasketModal";
import { DocumentDownloadButton } from "@/components/resource/DocumentDownloadButton";
import { DocumentFormatIcon } from "@/components/resource/DocumentFormatIcon";
import { DonationQuestionComparison } from "@/components/resource/DonationQuestionComparison";
import {
  DocumentMetadataModal,
  type DocumentMetadataValue,
} from "@/components/resource/DocumentMetadataModal";
import { MaterialImageThumbnail, MaterialPreviewModal } from "@/components/resource/MaterialPreviewModal";
import { ResourcePropertyPreview } from "@/components/resource/ResourcePropertyPreview";
import {
  ResourceRecycleBinPanel,
  type RecycleBinItem,
} from "@/components/resource/ResourceRecycleBinPanel";
import {
  ConfigurableResourceActions,
  type ConfigurableResourceAction,
} from "@/components/resource/ConfigurableResourceActions";
import { Badge } from "@/components/ui/Badge";
import { resourceReclassificationService } from "@/services/resourceReclassification";
import { ResourceSubjectPicker, type ResourceSubjectTarget } from "@/components/resource/ResourceSubjectPicker";
import { ResourceSubjectClassificationModal } from "@/components/resource/ResourceSubjectClassificationModal";
import { useSchoolResourceOptions } from "@/hooks/useSchoolResourceOptions";
import { useQuestionTypeOptions } from "@/hooks/useQuestionTypeOptions";
import { useDocumentTypeOptions } from "@/hooks/useDocumentTypeOptions";
import { MathHtml } from "@/components/ui/MathHtml";
import { alignGeographyQuestionAnswer, isGeographyChoiceGroup } from "@/lib/geography-paper-layout";
import { QuestionSupplementaryDetails } from "@/components/question/QuestionSupplementaryDetails";
import { BatchQuestionAttributesModal, type QuestionAttributePatch } from "@/components/question/BatchQuestionAttributesModal";
import { QuestionVideoModal } from "@/components/question/QuestionVideoModal";
import { BasketAudiencePicker } from "@/components/basket/BasketAudiencePicker";
import {
  basketAudienceLabel,
  resolveBasketAudienceStudentIds,
  treeNameMap,
} from "@/lib/basket-audience";
import { documentResourceUsageSummary, isIssuedUnusedDocumentResource } from "@/lib/document-resource-usage";
import { promptToRemoveReferencedBasketQuestions } from "@/lib/basket-reference";
import { createBlankLessonCourseware } from "@/lib/lesson-courseware-create";
import { createLessonFromOwnedDocument } from "@/lib/document-to-lesson";
import {
  downloadOfflineLessonCourseware,
  offlineLessonFromLibraryCourseware,
} from "@/lib/lesson-courseware-offline";
import {
  appendUniqueIds,
  batchResourceKey,
  parseBatchResourceKey,
  type BatchResourceRef,
} from "@/pages/resources/batch-resource";
import {
  isExtractTaskRunning,
  useExtractTasksStore,
} from "@/stores/extractTasks";
import { matchingResourceTypeIds } from "@/lib/resource-type-hierarchy";
import { annotateTreeWithResourceCounts } from "@/lib/resource-tree-counts";
import { AddResourceToPrepModal } from "@/components/prep/AddResourceToPrepModal";
import { openCoursewareInWps } from "@/lib/wps";
import {
  documentCategory,
  documentCategoryOptions,
  isPdfDocumentResource,
  type DocumentCategory,
} from "@/lib/document-resource";
import {
  RECYCLE_BIN_FILTER_LABEL,
  RECYCLE_BIN_FILTER_VALUE,
  supportsRecycleBin,
} from "@/lib/resource-recycle-bin";

const QuestionBankPage = lazy(() => import("@/pages/question-bank/QuestionBankPage"));
const BoardLibrary = lazy(() => import("./BoardLibrary").then((module) => ({ default: module.BoardLibrary })));

type MyResourceTab = "question" | "examPaper" | "lecture" | "courseware" | "material" | "answerSheet" | "board" | "basket";
type RenameableResourceType = Exclude<MyResourceTab, "question" | "answerSheet" | "board" | "basket">;
type LeftTab = "chapter" | "knowledge" | "method" | "error";
type SortKey = "updated" | "created" | "title";

type DocumentMetadataTarget =
  | { resourceType: "examPaper"; resource: ExamPaper }
  | { resourceType: "lecture"; resource: Lecture }
  | { resourceType: "courseware"; resource: Courseware };

interface AnswerSheetLibraryItem extends Pick<ExamPaper, "subject" | "subjectReviewRequired"> {
  id: string;
  title: string;
  sourceId: string;
  sourceType: "examPaper" | "lecture";
  sourceTitle: string;
  answerSheetRevisionId?: string;
  coverUrl?: string;
  chapterIds: string[];
  knowledgePointIds: string[];
  grade: string;
  schoolYear: string;
  semester?: ResourceSemester;
  createdAt: string;
  updatedAt: string;
}

type ResourceListItem = Question | ExamPaper | Lecture | Courseware | Material | AnswerSheetLibraryItem;

function chapterNamesFor(chapterIds: string[], names: Map<string, string>): string[] {
  return chapterIds
    .map((id) => names.get(id))
    .filter((name): name is string => Boolean(name));
}

function knowledgeNamesFor(knowledgePointIds: string[], names: Map<string, string>): string[] {
  return knowledgePointIds
    .map((id) => names.get(id))
    .filter((name): name is string => Boolean(name));
}

function isResourceFolderType(value: MyResourceTab): value is ResourceFolderType {
  return value === "examPaper" || value === "lecture" || value === "courseware";
}

interface MyResourcesPageProps {
  initialTab?: MyResourceTab;
}

const tabConfig: { key: MyResourceTab; label: string; icon: typeof FileText; description: string }[] = [
  { key: "question", label: "题库", icon: FileQuestion, description: "管理我的题目，支持查重和分享" },
  { key: "examPaper", label: "试卷库", icon: FileSpreadsheet, description: "管理试卷，支持拆解入题库" },
  { key: "lecture", label: "讲义库", icon: FileText, description: "管理和创建教学讲义" },
  { key: "courseware", label: "课件库", icon: Presentation, description: "管理课件资源，可在生成讲义时引用" },
  { key: "material", label: "素材库", icon: FileBox, description: "管理教学素材，可在生成讲义时引用" },
  { key: "answerSheet", label: "题卡库", icon: Layout, description: "管理由试卷或讲义制作的答题卡" },
  { key: "board", label: "导图库", icon: Network, description: "总导图、结构板书与课件复用" },
  { key: "basket", label: "资源篮", icon: ShoppingCart, description: "管理资源篮，快速将题目和素材生成讲义或试卷" },
];

const sortOptions: { value: SortKey; label: string; icon: React.ReactNode }[] = [
  { value: "updated", label: "最近更新", icon: <Clock className="w-3.5 h-3.5" /> },
  { value: "created", label: "创建时间", icon: <Calendar className="w-3.5 h-3.5" /> },
  { value: "title", label: "标题排序", icon: <FileText className="w-3.5 h-3.5" /> },
];

const difficultyLabel = ["", "简单", "较易", "中等", "较难", "困难"];

const masteryPresentation: Record<
  KnowledgeMastery["masteryLevel"],
  { label: string; className: string }
> = {
  mastered: { label: "已掌握", className: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  basic: { label: "基本掌握", className: "border-amber-200 bg-amber-50 text-amber-700" },
  weak: { label: "薄弱", className: "border-red-200 bg-red-50 text-red-700" },
  untrained: { label: "未训练", className: "border-ink-100 bg-mist text-ink-500" },
};

function usageDateLabels(records: AnswerRecord[]): string[] {
  const formatter = new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return Array.from(new Set(records.map((record) => formatter.format(new Date(record.answeredAt)))));
}

const coursewareTypeLabel: Record<CoursewareType, string> = {
  ppt: "PPT",
  ggb: "GeoGebra",
  pdf: "PDF",
  video: "视频",
  image: "图片",
  other: "其他",
};

const materialTypeLabel: Record<MaterialType, string> = {
  text: "文本",
  image: "图片",
  audio: "音频",
  video: "视频",
  webpage: "网页",
  pdf: "PDF",
  link: "链接",
  file: "文件",
  knowledgeBlock: "知识块",
  mathLab: "数学实验",
};

interface OriginalFileRowProps {
  fileUrl: string;
  fileName?: string;
  fileType?: "word" | "pdf";
  icon: typeof FileText;
  onView: () => void;
}

export function OriginalFileRow({
  fileUrl,
  fileName,
  fileType,
  icon: FileIcon,
  onView,
}: OriginalFileRowProps) {
  const displayName = fileName || "原稿文件";

  return (
    <div className="ml-4 flex min-w-0 items-center gap-3 rounded-lg bg-ink-50/60 px-3 py-2 text-sm">
      <DocumentFormatIcon fileType={fileType} fileName={fileName} />
      {!fileType && !fileName && <FileIcon className="h-4 w-4 flex-shrink-0 text-ink-400" />}
      <span className="min-w-0 flex-1 truncate text-ink-600">
        <span className="font-medium text-ink-500">原稿：</span>
        <span title={displayName}>{displayName}</span>
      </span>
      <div className="flex flex-shrink-0 items-center gap-3 text-xs">
        <button
          type="button"
          className="inline-flex items-center gap-1 text-ink-600 transition-colors hover:text-ink-900"
          onClick={onView}
        >
          <Eye className="h-3.5 w-3.5" />
          查看
        </button>
        <DocumentDownloadButton
          fileUrl={fileUrl}
          fileName={fileName}
          className="text-gold-600 transition-colors hover:text-gold-700"
          iconClassName="h-3.5 w-3.5"
        />
      </div>
    </div>
  );
}

interface LinkedResourceRowProps {
  label: "原稿" | "课件";
  title: string;
  icon: typeof FileText;
  onView: () => void;
}

export function LinkedResourceRow({
  label,
  title,
  icon: ResourceIcon,
  onView,
}: LinkedResourceRowProps) {
  return (
    <div className="ml-4 flex min-w-0 items-center gap-3 rounded-lg bg-ink-50/60 px-3 py-2 text-sm">
      <ResourceIcon className="h-4 w-4 flex-shrink-0 text-ink-400" />
      <button
        type="button"
        className="min-w-0 flex-1 truncate text-left text-ink-600 transition-colors hover:text-ink-900"
        onClick={onView}
        title={title}
      >
        <span className="font-medium text-ink-500">{label}：</span>
        <span>{title}</span>
      </button>
      <button
        type="button"
        className="inline-flex flex-shrink-0 items-center gap-1 text-xs text-ink-600 transition-colors hover:text-ink-900"
        onClick={onView}
        aria-label={`查看${label}：${title}`}
      >
        <Eye className="h-3.5 w-3.5" />
        查看
      </button>
    </div>
  );
}

interface DocumentResourceGroupProps {
  children: React.ReactNode;
}

export function DocumentResourceGroup({ children }: DocumentResourceGroupProps) {
  return (
    <section
      className="rounded-xl border border-ink-200 bg-ink-50/35 p-3 shadow-sm"
      data-testid="document-resource-group"
    >
      <div className="space-y-2">{children}</div>
    </section>
  );
}

interface ResourceFolderHeaderProps {
  folder: ResourceFolder;
  collapsed: boolean;
  visibleCount: number;
  onToggle: () => void;
  onRename: (name: string) => Promise<void>;
  onMoveUp: () => void;
  onMoveDown: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onShare: () => void;
  onDonate: () => void;
  onDelete: () => void;
}

function ResourceFolderHeader({
  folder,
  collapsed,
  visibleCount,
  onToggle,
  onRename,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
  onShare,
  onDonate,
  onDelete,
}: ResourceFolderHeaderProps) {
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(folder.name);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!renaming) setDraft(folder.name);
  }, [folder.name, renaming]);

  const save = async () => {
    const next = draft.trim();
    if (!next) {
      toast.warning("专辑名称不能为空");
      return;
    }
    if (next === folder.name) {
      setRenaming(false);
      return;
    }
    setSaving(true);
    try {
      await onRename(next);
      setRenaming(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2"
      role="group"
      aria-label={`专辑：${folder.name}`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <button
          type="button"
          className="rounded p-0.5 text-amber-700 hover:bg-amber-100"
          onClick={onToggle}
          aria-expanded={!collapsed}
          aria-label={`${collapsed ? "展开" : "收拢"}专辑：${folder.name}`}
        >
          {collapsed
            ? <ChevronRight className="h-4 w-4" />
            : <ChevronDown className="h-4 w-4" />}
        </button>
        <Folder className="h-4 w-4 flex-none text-amber-700" />
        {renaming ? (
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void save();
              if (event.key === "Escape") setRenaming(false);
            }}
            className="min-w-32 max-w-sm flex-1 rounded border border-amber-300 bg-paper px-2 py-1 text-sm font-medium outline-none focus:border-gold-400"
            autoFocus
            aria-label={`重命名专辑：${folder.name}`}
          />
        ) : (
          <button
            type="button"
            className="min-w-0 truncate text-left text-sm font-semibold text-ink-800 hover:text-amber-800"
            onClick={onToggle}
            aria-expanded={!collapsed}
          >
            {folder.name}
          </button>
        )}
        <span className="flex-none text-xs text-ink-500">
          {visibleCount === folder.resourceIds.length
            ? `${folder.resourceIds.length} 个文档`
            : `${visibleCount}/${folder.resourceIds.length} 个文档`}
        </span>
      </div>

      {renaming ? (
        <>
          <button
            type="button"
            className="rounded p-1.5 text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
            onClick={() => void save()}
            disabled={saving}
            title="保存专辑名称"
          >
            <Check className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="rounded p-1.5 text-ink-500 hover:bg-ink-100"
            onClick={() => setRenaming(false)}
            title="取消改名"
          >
            <X className="h-4 w-4" />
          </button>
        </>
      ) : (
        <button
          type="button"
          className="rounded p-1.5 text-ink-500 hover:bg-paper hover:text-ink-800"
          onClick={() => setRenaming(true)}
          title="修改专辑名称"
        >
          <Pencil className="h-4 w-4" />
        </button>
      )}
      <button
        type="button"
        className="rounded p-1.5 text-ink-500 hover:bg-paper disabled:opacity-30"
        onClick={onMoveUp}
        disabled={!canMoveUp}
        title="上移专辑"
      >
        <ArrowUp className="h-4 w-4" />
      </button>
      <button
        type="button"
        className="rounded p-1.5 text-ink-500 hover:bg-paper disabled:opacity-30"
        onClick={onMoveDown}
        disabled={!canMoveDown}
        title="下移专辑"
      >
        <ArrowDown className="h-4 w-4" />
      </button>
      <button
        type="button"
        className="rounded p-1.5 text-ink-500 hover:bg-paper hover:text-teal-700"
        onClick={onShare}
        title="分享专辑（含全部文档）"
      >
        <Share2 className="h-4 w-4" />
      </button>
      <button
        type="button"
        className="rounded p-1.5 text-ink-500 hover:bg-paper hover:text-amber-700"
        onClick={onDonate}
        title="捐赠专辑（含全部文档）"
      >
        <Gift className="h-4 w-4" />
      </button>
      <button
        type="button"
        className="rounded p-1.5 text-ink-500 hover:bg-red-50 hover:text-red-600"
        onClick={onDelete}
        title="删除专辑（保留文档）"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

export default function MyResourcesPage({ initialTab = "question" }: MyResourcesPageProps) {
  const navigate = useNavigate();
  const { search } = useLocation();
  const shortcutStarted = useRef(false);
  const { teacher } = useAuthStore();
  // 资源的上传与展示都按当前学科隔离；切换学科后列表随之重新加载。
  const activeSubject = activeTeacherSubject(teacher);
  const enabledTreeKinds = useMemo(() => knowledgeTreeKinds
    .map(({ kind }) => kind)
    .filter((kind) => isKnowledgeTreeEnabled(teacher, kind)), [teacher]);
  const isTreeEnabled = useCallback((kind: LeftTab) => enabledTreeKinds.includes(kind), [enabledTreeKinds]);
  const [activeTab, setActiveTab] = useState<MyResourceTab>(initialTab);
  const [cardTabs, setCardTabs] = useState<Partial<Record<MyResourceTab, boolean>>>({});
  const supportsCards = activeTab === "material" || activeTab === "courseware" || activeTab === "answerSheet";
  const cardMode = supportsCards && Boolean(cardTabs[activeTab]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");

  const [leftTab, setLeftTab] = useState<LeftTab>("chapter");

  const [checkedChapters, setCheckedChapters] = useState<string[]>([]);
  const [checkedKnowledge, setCheckedKnowledge] = useState<string[]>([]);
  const [checkedMethods, setCheckedMethods] = useState<string[]>([]);
  const [checkedErrors, setCheckedErrors] = useState<string[]>([]);
  const [chapterLogic, setChapterLogic] = useState<FilterLogic>("or");
  const [knowledgeLogic, setKnowledgeLogic] = useState<FilterLogic>("or");
  const [methodLogic, setMethodLogic] = useState<FilterLogic>("or");
  const [errorLogic, setErrorLogic] = useState<FilterLogic>("or");

  const [sortKey, setSortKey] = useState<SortKey>("updated");
  const [resourcePage, setResourcePageState] = useState(1);
  const [resourcePageSize, setResourcePageSize] = useState(20);
  const [resourceTotal, setResourceTotal] = useState(0);
  const [resourcePageAlbumId, setResourcePageAlbumId] = useState<string | null>(null);
  const openedAlbumIdRef = useRef<string | null>(null);
  const setResourcePage = useCallback((page: number) => {
    setResourcePageAlbumId(openedAlbumIdRef.current);
    setResourcePageState(page);
  }, []);
  const [pageAlbums, setPageAlbums] = useState<ResourceFolder[]>([]);
  const [albumTotals, setAlbumTotals] = useState<Record<string, number>>({});
  const [folderResourceDates, setFolderResourceDates] = useState<Record<string, string>>({});
  const [openedAlbum, setOpenedAlbum] = useState<ResourceFolder | null>(null);
  const setResourceView = (album: ResourceFolder | null, page = 1) => {
    setOpenedAlbum(album);
    setResourcePageAlbumId(album?.id || null);
    setResourcePageState(page);
  };
  const [resourceDirectoryCounts, setResourceDirectoryCounts] = useState<Record<string, string[]>>({});
  const [filteredResourceIds, setFilteredResourceIds] = useState<string[] | undefined>();
  const [onlyUncategorized, setOnlyUncategorized] = useState(false);
  const [onlyPendingDocuments, setOnlyPendingDocuments] = useState(false);
  const [selectedGrade, setSelectedGrade] = useState("");
  const [selectedYear, setSelectedYear] = useState("");
  const [selectedSemester, setSelectedSemester] = useState("");
  const [selectedCoursewareType, setSelectedCoursewareType] = useState<CoursewareType | "">("");
  const [selectedMaterialType, setSelectedMaterialType] = useState<MaterialType | "">("");
  const [selectedExamPaperTypeId, setSelectedExamPaperTypeId] = useState("");
  const [selectedLectureTypeId, setSelectedLectureTypeId] = useState("");
  const [selectedDocumentCategory, setSelectedDocumentCategory] = useState<DocumentCategory | "">("");
  // 回收站筛选：仅在“文档类别”“课件类型”“素材类型”下拉中选择后生效。
  const [showRecycleBin, setShowRecycleBin] = useState(false);

  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [examPapers, setExamPapers] = useState<ExamPaper[]>([]);
  const [coursewares, setCoursewares] = useState<Courseware[]>([]);
  const [coursewarePushKey, setCoursewarePushKey] = useState("");
  const [offlineCoursewareDownloadId, setOfflineCoursewareDownloadId] = useState("");
  const [materials, setMaterials] = useState<Material[]>([]);
  const [recycleBinItems, setRecycleBinItems] = useState<RecycleBinItem[]>([]);
  const [recycleBinLoading, setRecycleBinLoading] = useState(false);
  const [recycleBinWorkingId, setRecycleBinWorkingId] = useState<string | null>(null);
  const [quota, setQuota] = useState<UserQuotaSnapshot | null>(null);
  const [resourceFolders, setResourceFolders] = useState<ResourceFolder[]>([]);
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<Set<string>>(new Set());
  // 新版专辑独立分页不再在外层页面展开全部成员；保留旧缓存/mock 的兼容分支。
  const [legacyAlbumGrouping, setLegacyAlbumGrouping] = useState(false);
  const knownFolderIdsRef = useRef<Set<string>>(new Set());
  const resourceLoadIdRef = useRef(0);
  const [folderWorking, setFolderWorking] = useState(false);
  const [folderCreateType, setFolderCreateType] = useState<ResourceFolderType | null>(null);
  const [folderCreateResourceIds, setFolderCreateResourceIds] = useState<string[]>([]);
  const [folderName, setFolderName] = useState("");
  const [folderMoveTarget, setFolderMoveTarget] = useState<{
    resourceType: ResourceFolderType;
    resourceIds: string[];
    resourceTitle: string;
    batch?: boolean;
  } | null>(null);
  const [folderMoveId, setFolderMoveId] = useState("");
  const [knowledgeVideoTarget, setKnowledgeVideoTarget] = useState<Material | null>(null);
  const [documentMetadataTarget, setDocumentMetadataTarget] = useState<DocumentMetadataTarget | null>(null);
  const [savingDocumentMetadata, setSavingDocumentMetadata] = useState(false);
  const [subjectTarget, setSubjectTarget] = useState<ResourceSubjectTarget | null>(null);
  const [batchSubjectIds, setBatchSubjectIds] = useState<string[] | null>(null);
  const [showSubjectClassification, setShowSubjectClassification] = useState(false);

  // 所有试卷/讲义（含拆解副本），用于查找源资源的拆解副本
  const [allExamPapers, setAllExamPapers] = useState<ExamPaper[]>([]);
  const [allLectures, setAllLectures] = useState<Lecture[]>([]);
  const [completedLessonSourceKeys, setCompletedLessonSourceKeys] = useState<Set<string>>(new Set());

  // 展开的题目 ID
  const [expandedQuestionIds, setExpandedQuestionIds] = useState<Set<string>>(new Set());

  // 分享弹窗
  const [shareTarget, setShareTarget] = useState<{
    resourceType: ShareableResourceType;
    resourceId: string;
    resourceTitle: string;
  } | null>(null);
  const [shareScope, setShareScope] = useState<ShareScope>("school");
  const [shareMessage, setShareMessage] = useState("");
  const [sharing, setSharing] = useState(false);
  const [personalLessonTarget, setPersonalLessonTarget] = useState<{
    type: "lecture" | "examPaper";
    resource: Lecture | ExamPaper;
  } | null>(null);
  const [personalLessonClasses, setPersonalLessonClasses] = useState<PersonalClass[]>([]);
  const [selectedPersonalClassIds, setSelectedPersonalClassIds] = useState<string[]>([]);
  const [personalLessonLoading, setPersonalLessonLoading] = useState(false);
  const [personalLessonSaving, setPersonalLessonSaving] = useState(false);
  const [prepTarget, setPrepTarget] = useState<{
    resourceType: "examPaper" | "lecture";
    resourceId: string;
    resourceTitle: string;
  } | null>(null);

  // 批量操作选择可跨资源类型和 Tab 保留。
  const [resourceSelections, setResourceSelections] = useState<Set<string>>(new Set());
  const [teacherDonations, setTeacherDonations] = useState<PlatformDonation[]>([]);
  const [pendingDonationItems, setPendingDonationItems] = useState<DonationItem[]>([]);
  const [donationCheck, setDonationCheck] = useState<DonationCheckResult | null>(null);
  const [donationDecisions, setDonationDecisions] = useState<Record<string, DonationDecision>>({});
  const [donating, setDonating] = useState(false);
  const [batchWorking, setBatchWorking] = useState(false);
  const [batchMergeQuestions, setBatchMergeQuestions] = useState<{ target: Question; source: Question } | null>(null);
  const [batchAttributeIds, setBatchAttributeIds] = useState<string[] | null>(null);
  const [batchBasketQuestionIds, setBatchBasketQuestionIds] = useState<string[] | null>(null);
  const [batchDirectoryMode, setBatchDirectoryMode] = useState<LeftTab | null>(null);
  const [batchDirectoryIds, setBatchDirectoryIds] = useState<string[]>([]);
  const [batchShareLink, setBatchShareLink] = useState("");
  const [batchShareCount, setBatchShareCount] = useState(0);
  const [resourceRefreshToken, setResourceRefreshToken] = useState(0);
  const [platformCopyQuestionIds, setPlatformCopyQuestionIds] = useState<Set<string>>(new Set());

  // 课后反思相关：targetId -> 反思列表
  const [reflectionsMap, setReflectionsMap] = useState<Record<string, Reflection[]>>({});
  const [viewingReflections, setViewingReflections] = useState<{
    title: string;
    list: Reflection[];
  } | null>(null);

  // 创建副本弹窗
  const [duplicateTarget, setDuplicateTarget] = useState<{
    type: "examPaper" | "lecture" | "courseware";
    id: string;
    originalTitle: string;
  } | null>(null);
  const [duplicateTitle, setDuplicateTitle] = useState("");
  const [duplicating, setDuplicating] = useState(false);

  const extractTasks = useExtractTasksStore((state) => state.tasks);
  const startExtractTask = useExtractTasksStore((state) => state.startTask);

  const openPersonalLesson = async (type: "examPaper" | "lecture", resource: ExamPaper | Lecture) => {
    if (!teacher || personalLessonLoading) return;
    setPersonalLessonTarget({ type, resource });
    setSelectedPersonalClassIds([]);
    setPersonalLessonClasses([]);
    setPersonalLessonLoading(true);
    try {
      setPersonalLessonClasses(await classService.listPersonalClasses(teacher.id));
    } catch (error) {
      toast.error("个人教学班加载失败", error instanceof Error ? error.message : undefined);
      setPersonalLessonTarget(null);
    } finally {
      setPersonalLessonLoading(false);
    }
  };

  const addToPersonalLesson = async () => {
    if (!teacher || !personalLessonTarget || !selectedPersonalClassIds.length || personalLessonSaving) return;
    setPersonalLessonSaving(true);
    try {
      const { type, resource } = personalLessonTarget;
      await createLessonFromOwnedDocument(teacher, type, resource, selectedPersonalClassIds);
      toast.success("已添加到个人上课", "可在「个别辅导课件」中查看和编辑");
      const targetClassId = selectedPersonalClassIds.length === 1 ? `?classId=${encodeURIComponent(selectedPersonalClassIds[0])}` : "";
      setPersonalLessonTarget(null);
      navigate(`/individual-tutoring/coursewares${targetClassId}`);
    } catch (error) {
      toast.error("添加失败", error instanceof Error ? error.message : undefined);
    } finally {
      setPersonalLessonSaving(false);
    }
  };

  const addToSchoolLesson = async (type: "examPaper" | "lecture", resource: ExamPaper | Lecture) => {
    if (!teacher?.schoolId) {
      toast.error("添加失败", "请先完成学校认证");
      return;
    }
    try {
      const lesson = await createLessonFromOwnedDocument(teacher, type, resource);
      toast.success("已添加到学校课件", "可在「我的教学」的上课课件中编辑");
      navigate(`/my-lessons/${lesson.id}/edit`);
    } catch (error) {
      toast.error("添加失败", error instanceof Error ? error.message : undefined);
    }
  };

  const handleOpenExtract = (resource: ExamPaper | Lecture, type: "examPaper" | "lecture") => {
    if (isPdfDocumentResource(resource)) {
      toast.warning("PDF 文档不支持拆解", "可直接打开浏览 PDF 原稿");
      return;
    }
    startExtractTask({
      resourceId: resource.id,
      resourceType: type,
      resourceTitle: resource.title,
      subject: activeSubject,
      chapterIds: resource.chapterIds,
      knowledgePointIds: resource.knowledgePointIds,
      grade: resource.grade,
      schoolYear: resource.schoolYear,
      semester: resource.semester || "上学期",
      questionSourceType: resource.questionSourceType,
      questionCategory: resource.questionCategory,
    });
  };

  const handleDownloadCoursewareOffline = async (item: Courseware) => {
    if (offlineCoursewareDownloadId) return;
    setOfflineCoursewareDownloadId(item.id);
    try {
      const linked = item.lessonCoursewareId
        ? await lessonCoursewareService.getCourseware(item.lessonCoursewareId)
        : null;
      const result = await downloadOfflineLessonCourseware(
        linked || offlineLessonFromLibraryCourseware(item),
      );
      if (result.warnings.length > 0) {
        toast.warning(
          "脱机课件已下载",
          `${result.warnings.length} 个资源未能内嵌，离线时可能无法使用`,
        );
      } else {
        toast.success("脱机课件已下载", result.fileName);
      }
    } catch (error) {
      toast.error("下载失败", error instanceof Error ? error.message : undefined);
    } finally {
      setOfflineCoursewareDownloadId("");
    }
  };

  const handlePushCoursewareForEditing = async (item: Courseware) => {
    if (!teacher?.schoolId) return;
    setCoursewarePushKey(`${item.id}:editable`);
    try {
      let pptSlides: Array<{ title: string; content: string }> = [];
      if (item.type === "ppt") {
        try {
          pptSlides = await loadEditableCoursewarePptSlides(item);
        } catch {
          toast.warning("PPT 页面内容读取失败，将按已记录页数创建编辑页");
        }
      }

      let source = item;
      if (pptSlides.length > 0 && item.pageCount !== pptSlides.length) {
        source = await coursewareService.updateCourseware(item.id, { pageCount: pptSlides.length });
        setCoursewares((items) => items.map((courseware) => courseware.id === source.id ? source : courseware));
      }

      const lesson = await lessonCoursewareService.createFromCourseware(
        teacher.id,
        teacher.schoolId,
        source,
        pptSlides,
      );
      toast.success("已生成二次编辑课件", `共 ${lesson.slides.length} 页`);
      navigate(`/my-lessons/${lesson.id}/edit`);
    } catch (error) {
      toast.error("推送失败", error instanceof Error ? error.message : undefined);
    } finally {
      setCoursewarePushKey("");
    }
  };

  const handlePushCoursewareDirect = async (item: Courseware) => {
    if (!teacher?.schoolId) return;
    setCoursewarePushKey(`${item.id}:direct`);
    try {
      await lessonCoursewareService.createDirectFromCourseware(
        teacher.id,
        teacher.schoolId,
        item,
      );
      toast.success("已直接推送到我的上课", "预览、编辑和上课时将使用本机 WPS");
      navigate("/my-lessons");
    } catch (error) {
      toast.error("推送失败", error instanceof Error ? error.message : undefined);
    } finally {
      setCoursewarePushKey("");
    }
  };

  // 资源篮相关状态
  const [baskets, setBaskets] = useState<Basket[]>([]);
  const [selectedBasketId, setSelectedBasketId] = useState<string | null>(null);
  const [basketQuestions, setBasketQuestions] = useState<Question[]>([]);
  const [basketMaterials, setBasketMaterials] = useState<Material[]>([]);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(new Set());
  const [selectedMaterialIds, setSelectedMaterialIds] = useState<Set<string>>(new Set());
  const [expandedBasketQuestionIds, setExpandedBasketQuestionIds] = useState<Set<string>>(new Set());
  const [excludedBasketQuestionTypes, setExcludedBasketQuestionTypes] = useState<Set<string>>(new Set());
  const [creatingBasket, setCreatingBasket] = useState(false);
  const [isCreatingBasket, setIsCreatingBasket] = useState(false);
  const [newBasketName, setNewBasketName] = useState("");
  const [newBasketClassIds, setNewBasketClassIds] = useState<string[]>([]);
  const [newBasketStudentIds, setNewBasketStudentIds] = useState<string[]>([]);
  const [audienceClasses, setAudienceClasses] = useState<AnyClass[]>([]);
  const [audienceStudents, setAudienceStudents] = useState<Student[]>([]);
  const [resourceStudents, setResourceStudents] = useState<ResourceStudentChoice[]>([]);
  const [selectedResourceStudentIds, setSelectedResourceStudentIds] = useState<string[]>([]);
  const [resourceStudentPickerOpen, setResourceStudentPickerOpen] = useState(false);
  const [resourceStudentQuery, setResourceStudentQuery] = useState<{
    key: string;
    status: "loading" | "success" | "error";
    records: AnswerRecord[];
    pendingAssignments: PendingQuestionAssignment[];
  } | null>(null);
  const selectedResourceStudentKey = selectedResourceStudentIds.join(",");
  const [resourceAudienceClasses, setResourceAudienceClasses] = useState<AnyClass[]>([]);
  const [usedDocumentIds, setUsedDocumentIds] = useState<Set<string>>(new Set());
  const [editingBasketAudience, setEditingBasketAudience] = useState(false);
  const [editingBasketAudienceId, setEditingBasketAudienceId] = useState<string | null>(null);
  const [savingBasketAudience, setSavingBasketAudience] = useState(false);
  const [draftBasketClassIds, setDraftBasketClassIds] = useState<string[]>([]);
  const [draftBasketStudentIds, setDraftBasketStudentIds] = useState<string[]>([]);
  const [basketAnswerRecords, setBasketAnswerRecords] = useState<AnswerRecord[]>([]);
  const [basketMastery, setBasketMastery] = useState<KnowledgeMastery[]>([]);
  const [basketInsightsLoading, setBasketInsightsLoading] = useState(false);
  const [basketMasteryVisible, setBasketMasteryVisible] = useState({
    chapter: false,
    knowledge: true,
    method: false,
  });
  const [basketDirectoryProgress, setBasketDirectoryProgress] = useState<{
    chapter: TreeNode | null;
    method: TreeNode | null;
  }>({ chapter: null, method: null });
  const [basketDirectoryLoading, setBasketDirectoryLoading] = useState({
    chapter: false,
    method: false,
  });
  const [basketEditTarget, setBasketEditTarget] = useState<{
    type: "question" | "material";
    id: string;
  } | null>(null);
  const [basketEditChapterIds, setBasketEditChapterIds] = useState<string[]>([]);
  const [basketEditKnowledgeIds, setBasketEditKnowledgeIds] = useState<string[]>([]);
  const [basketEditMethodIds, setBasketEditMethodIds] = useState<string[]>([]);
  const [basketEditDirectoryTab, setBasketEditDirectoryTab] = useState<"chapter" | "knowledge" | "method">("chapter");
  const [basketEditLoading, setBasketEditLoading] = useState(false);
  const [basketEditSaving, setBasketEditSaving] = useState(false);
  const [basketMetadataRevision, setBasketMetadataRevision] = useState(0);

  const schoolId = teacher?.schoolId || "sch-1";
  const [answerSheetScans, setAnswerSheetScans] = useState<ScannerPageRecord[] | null>(null);
  useEffect(() => {
    if (activeTab !== "answerSheet" || !teacher?.schoolId) {
      setAnswerSheetScans(null);
      return;
    }
    let active = true;
    scannerService.listPages(teacher.schoolId)
      .then((pages) => { if (active) setAnswerSheetScans(pages); })
      .catch(() => { if (active) setAnswerSheetScans(null); });
    return () => { active = false; };
  }, [activeTab, teacher?.schoolId]);
  const resourceOptionsSchoolId = activeTab === "question" ? null : schoolId;
  const { gradeOptions, schoolYearOptions, semesterOptions, defaultGrade, defaultSchoolYear, defaultSemester, ready: resourceOptionsReady } = useSchoolResourceOptions(resourceOptionsSchoolId);
  const {
    examPaperTypes,
    lectureTypes,
    examPaperTypeOptions,
    lectureTypeOptions,
    defaultExamPaperTypeId,
    defaultLectureTypeId,
    ready: documentTypesReady,
    getExamPaperTypeLabel,
    getLectureTypeLabel,
  } = useDocumentTypeOptions(resourceOptionsSchoolId);
  const questionTypeConfig = useQuestionTypeOptions(resourceOptionsSchoolId, teacher?.subject);
  const getQuestionTypeLabel = questionTypeConfig.getLabel;
  const [directoryRetry, setDirectoryRetry] = useState(0);
  const directoryTeacherId = teacher?.id || schoolId;
  const directorySubject = activeSubject;
  const directoryScope = useMemo(() => directoryTeacherId ? {
    teacherId: directoryTeacherId, schoolId: schoolId || undefined, subject: directorySubject || undefined,
  } : null, [directoryTeacherId, schoolId, directorySubject]);
  const directoryKind = activeTab === "question" || activeTab === "basket"
    ? (isTreeEnabled(leftTab) ? leftTab : enabledTreeKinds[0] || null)
    : activeTab === "answerSheet" ? (isTreeEnabled("chapter") ? "chapter" : null)
    : isTreeEnabled(leftTab) ? leftTab : enabledTreeKinds[0] || null;
  const needsChapterTree = isTreeEnabled("chapter") && activeTab !== "board";
  const { tree: chapterTree } = useQuestionDirectory(directoryScope, needsChapterTree ? "chapter" : null, directoryRetry, directoryKind !== "chapter");
  const { error: directoryError } = useQuestionDirectory(directoryScope, directoryKind === "chapter" ? null : directoryKind, directoryRetry);
  const setChapterTree = useCallback((tree: TreeNode) => {
    if (directoryScope) writeQuestionDirectory(directoryScope, "chapter", tree);
  }, [directoryScope]);
  const setKnowledgeTree = useCallback((tree: TreeNode) => {
    if (directoryScope) writeQuestionDirectory(directoryScope, "knowledge", tree);
  }, [directoryScope]);
  const setMethodTree = useCallback((tree: TreeNode) => {
    if (directoryScope) writeQuestionDirectory(directoryScope, "method", tree);
  }, [directoryScope]);
  const setErrorTree = useCallback((tree: TreeNode) => {
    if (directoryScope) writeQuestionDirectory(directoryScope, "error", tree);
  }, [directoryScope]);
  const { tree: knowledgeTree } = useQuestionDirectory(directoryScope, (isTreeEnabled("knowledge") || activeTab === "basket") ? "knowledge" : null, directoryRetry, directoryKind !== "knowledge");
  const { tree: methodTree } = useQuestionDirectory(directoryScope, (isTreeEnabled("method") || activeTab === "basket") ? "method" : null, directoryRetry, directoryKind !== "method");
  const { tree: errorTree } = useQuestionDirectory(directoryScope, isTreeEnabled("error") ? "error" : null, directoryRetry, directoryKind !== "error");
  const questionTypeOptions = questionTypeConfig.options ?? [];
  const selectedBasket = useMemo(
    () => baskets.find((basket) => basket.id === selectedBasketId) || null,
    [baskets, selectedBasketId],
  );
  const editingBasketAudienceBasket = useMemo(
    () => baskets.find((basket) => basket.id === editingBasketAudienceId) || null,
    [baskets, editingBasketAudienceId],
  );
  const basketAudienceStudentIds = useMemo(
    () => selectedBasket
      ? resolveBasketAudienceStudentIds(selectedBasket, audienceClasses, audienceStudents)
      : [],
    [selectedBasket, audienceClasses, audienceStudents],
  );
  const chapterNameMap = useMemo(() => treeNameMap(chapterTree), [chapterTree]);
  const knowledgeNameMap = useMemo(() => treeNameMap(knowledgeTree), [knowledgeTree]);
  const basketChapterNames = useMemo(
    () => treeNameMap(basketDirectoryProgress.chapter || chapterTree),
    [basketDirectoryProgress.chapter, chapterTree],
  );
  const basketMethodNames = useMemo(
    () => treeNameMap(basketDirectoryProgress.method || methodTree),
    [basketDirectoryProgress.method, methodTree],
  );
  const basketChapterProgressMap = useMemo(
    () => basketProgressNodeMap(basketDirectoryProgress.chapter),
    [basketDirectoryProgress.chapter],
  );
  const basketMethodProgressMap = useMemo(
    () => basketProgressNodeMap(basketDirectoryProgress.method),
    [basketDirectoryProgress.method],
  );
  const basketMasteryMap = useMemo(
    () => new Map(basketMastery.map((item) => [item.knowledgePointId, item])),
    [basketMastery],
  );
  const answerRecordsByQuestion = useMemo(() => {
    const result = new Map<string, AnswerRecord[]>();
    basketAnswerRecords.forEach((record) => {
      const current = result.get(record.questionId) || [];
      current.push(record);
      result.set(record.questionId, current);
    });
    result.forEach((records) => records.sort(
      (a, b) => new Date(b.answeredAt).getTime() - new Date(a.answeredAt).getTime(),
    ));
    return result;
  }, [basketAnswerRecords]);
  const visibleBasketQuestions = useMemo(
    () => basketQuestions.filter((question) => !excludedBasketQuestionTypes.has(question.type)),
    [basketQuestions, excludedBasketQuestionTypes],
  );
  const allVisibleQuestionsSelected = visibleBasketQuestions.length > 0
    && visibleBasketQuestions.every((question) => selectedQuestionIds.has(question.id));
  const generatedCoursewaresBySource = useMemo(() => {
    const result = new Map<string, Courseware[]>();
    coursewares.forEach((courseware) => {
      if (!courseware.sourceResourceType || !courseware.sourceResourceId) return;
      const key = `${courseware.sourceResourceType}:${courseware.sourceResourceId}`;
      result.set(key, [...(result.get(key) || []), courseware]);
    });
    return result;
  }, [coursewares]);

  const openLinkedCourseware = useCallback((courseware: Courseware) => {
    navigate(courseware.lessonCoursewareId
      ? `/my-lessons/${courseware.lessonCoursewareId}/edit`
      : `/coursewares/${courseware.id}`);
  }, [navigate]);
  const renderGeneratedCoursewareRows = (
    sourceType: "examPaper" | "lecture",
    sourceIds: string | string[],
  ) => {
    const ids = Array.isArray(sourceIds) ? sourceIds : [sourceIds];
    const seen = new Set<string>();
    return ids
      .flatMap((sourceId) => generatedCoursewaresBySource.get(`${sourceType}:${sourceId}`) || [])
      .filter((courseware) => {
        if (seen.has(courseware.id)) return false;
        seen.add(courseware.id);
        return true;
      })
      .map((courseware) => (
        <LinkedResourceRow
          key={courseware.id}
          label="课件"
          title={courseware.title}
          icon={Presentation}
          onView={() => openLinkedCourseware(courseware)}
        />
      ));
  };

  const loadTeacherDonations = useCallback(async () => {
    if (!teacher) return;
    const records = await donationService.listTeacherDonations(teacher.id);
    setTeacherDonations(records);
  }, [teacher]);

  const loadResourceFolders = useCallback(async () => {
    if (!teacher || !isResourceFolderType(activeTab)) {
      setResourceFolders([]);
      return;
    }
    const folders = await resourceFolderService.listFolders(teacher.id, activeTab);
    const nextFolders = folders || [];
    setResourceFolders(nextFolders);
    setCollapsedFolderIds((current) => {
      const next = new Set(current);
      for (const folder of nextFolders) {
        if (!knownFolderIdsRef.current.has(folder.id)) next.add(folder.id);
        knownFolderIdsRef.current.add(folder.id);
      }
      return next;
    });
  }, [activeTab, teacher]);

  useEffect(() => {
    loadTeacherDonations().catch(() => setTeacherDonations([]));
  }, [loadTeacherDonations]);

  useEffect(() => {
    loadResourceFolders().catch(() => setResourceFolders([]));
  }, [loadResourceFolders]);

  /**
   * 加载回收站内容。题卡库由试卷/讲义的答题卡派生，
   * 因此与试卷库、讲义库共用同一批回收站文档。
   */
  const loadRecycleBin = useCallback(async () => {
    if (!teacher || !supportsRecycleBin(activeTab)) {
      setRecycleBinItems([]);
      return;
    }
    setRecycleBinLoading(true);
    try {
      if (activeTab === "examPaper") {
        setRecycleBinItems(await examPaperService.listPaperRecycleBin());
      } else if (activeTab === "lecture") {
        setRecycleBinItems(await lectureService.listLectureRecycleBin());
      } else if (activeTab === "courseware") {
        setRecycleBinItems(await coursewareService.listCoursewareRecycleBin());
      } else if (activeTab === "material") {
        setRecycleBinItems(await materialService.listMaterialRecycleBin());
      } else {
        const [papers, lectures] = await Promise.all([
          examPaperService.listPaperRecycleBin(),
          lectureService.listLectureRecycleBin(),
        ]);
        setRecycleBinItems([
          ...papers.filter((paper) => paper.hasAnswerSheet).map((paper) => ({
            id: `examPaper:${paper.id}`,
            title: `${paper.title}（答题卡）`,
            deletedAt: paper.deletedAt,
            grade: paper.grade,
            schoolYear: paper.schoolYear,
            semester: paper.semester,
          })),
          ...lectures.filter((lecture) => lecture.hasAnswerSheet).map((lecture) => ({
            id: `lecture:${lecture.id}`,
            title: `${lecture.title}（答题卡）`,
            deletedAt: lecture.deletedAt,
            grade: lecture.grade,
            schoolYear: lecture.schoolYear,
            semester: lecture.semester,
          })),
        ]);
      }
    } catch (error) {
      console.error("加载回收站失败", error);
      setRecycleBinItems([]);
    } finally {
      setRecycleBinLoading(false);
    }
  }, [activeTab, teacher]);

  const loadAll = useCallback(async () => {
    const loadId = ++resourceLoadIdRef.current;
    if (activeTab === "question" || activeTab === "basket" || activeTab === "board") {
      setLoading(false);
      return;
    }
    setLoading(true);
    const baseFilter: import("@/types").ResourceFilter = {
      keyword: debouncedKeyword,
      chapterIds: isTreeEnabled("chapter") ? checkedChapters : [],
      chapterLogic,
      knowledgePointIds: activeTab === "answerSheet" || !isTreeEnabled("knowledge") ? [] : checkedKnowledge,
      knowledgeLogic,
      thoughtMethodIds: activeTab === "answerSheet" || !isTreeEnabled("method") ? [] : checkedMethods,
      methodLogic,
      errorReasonIds: activeTab === "answerSheet" || !isTreeEnabled("error") ? [] : checkedErrors,
      errorReasonLogic: errorLogic,
      grade: selectedGrade || undefined,
      schoolYear: selectedYear || undefined,
      semester: (selectedSemester || undefined) as ResourceSemester | undefined,
      teacherId: teacher?.id,
      typeId: activeTab === "examPaper" ? selectedExamPaperTypeId || undefined
        : activeTab === "lecture" ? selectedLectureTypeId || undefined : undefined,
      type: activeTab === "courseware" ? selectedCoursewareType || undefined
        : activeTab === "material" ? selectedMaterialType || undefined : undefined,
      onlyUncategorized: checkedChapters.length === 0 && (activeTab === "answerSheet"
        || (checkedKnowledge.length === 0 && checkedMethods.length === 0 && checkedErrors.length === 0)) && onlyUncategorized,
      onlyUnused: checkedChapters.length === 0
        && checkedKnowledge.length === 0 && checkedMethods.length === 0 && checkedErrors.length === 0 && onlyPendingDocuments,
      documentCategory: activeTab === "answerSheet" ? undefined : selectedDocumentCategory || undefined,
      ...(resourcePageAlbumId && isResourceFolderType(activeTab) ? { albumId: resourcePageAlbumId } : {}),
    };
    const cacheQuery = { filter: baseFilter, page: resourcePage, pageSize: resourcePageSize, sortKey };
    const listCacheKey = teacher ? resourceCacheKey(activeTab, {
      teacherId: teacher.id, schoolId: teacher.schoolId || undefined, subject: activeSubject || undefined,
    }, cacheQuery) : null;
    const cached = listCacheKey ? readResourceCache<ResourcePage<Lecture | ExamPaper | Courseware | Material>>(listCacheKey) : null;
    const applyPage = (result: ResourcePage<Lecture | ExamPaper | Courseware | Material>) => {
      const items = result.items || [];
      const related = result.relatedItems || [];
      if (activeTab === "lecture" || activeTab === "answerSheet") {
        setLectures((activeTab === "answerSheet" ? items.filter((item): item is Lecture => "sections" in item) : [...items, ...related]) as Lecture[]);
        setAllLectures((activeTab === "answerSheet" ? items.filter((item): item is Lecture => "sections" in item) : [...items, ...related]) as Lecture[]);
      }
      if (activeTab === "examPaper" || activeTab === "answerSheet") {
        setExamPapers((activeTab === "answerSheet" ? items.filter((item): item is ExamPaper => "questions" in item) : [...items, ...related]) as ExamPaper[]);
        setAllExamPapers((activeTab === "answerSheet" ? items.filter((item): item is ExamPaper => "questions" in item) : [...items, ...related]) as ExamPaper[]);
      }
      if (activeTab === "courseware") setCoursewares(items as Courseware[]);
      if (activeTab === "material") setMaterials(items as Material[]);
      setResourceTotal(result.total || 0);
      const albums = result.albums;
      setPageAlbums(albums || []);
      setAlbumTotals(result.albumTotals || {});
      if (result.albumResourceDates) setFolderResourceDates(result.albumResourceDates);
      setLegacyAlbumGrouping(albums === undefined && isResourceFolderType(activeTab));
      setResourceDirectoryCounts(result.directoryCounts || {});
      setFilteredResourceIds(result.filteredIds);
    };
    if (cached && Array.isArray(cached.items) && typeof cached.total === "number") {
      applyPage(cached);
      setLoading(false);
    }
    try {
      let result: ResourcePage<Lecture | ExamPaper | Courseware | Material>;
      if (activeTab === "lecture") result = await lectureService.listLecturePage(baseFilter, resourcePage, resourcePageSize, sortKey);
      else if (activeTab === "examPaper") result = await examPaperService.listPaperPage(baseFilter, resourcePage, resourcePageSize, sortKey);
      else if (activeTab === "courseware") result = await coursewareService.listCoursewarePage(baseFilter, resourcePage, resourcePageSize, sortKey);
      else if (activeTab === "material") result = await materialService.listMaterialPage(baseFilter, resourcePage, resourcePageSize, sortKey);
      else if (activeTab === "answerSheet") {
        result = await lectureService.listAnswerSheetPage(baseFilter, resourcePage, resourcePageSize, sortKey);
      } else return;
      if (resourceLoadIdRef.current !== loadId) return;
      applyPage(result);
      if (listCacheKey) writeResourceCache(listCacheKey, result);
      setLoading(false);

      if (activeTab !== "answerSheet" && teacher?.id) {
        void quotaService.getQuota(teacher.id).then((snapshot) => {
          if (resourceLoadIdRef.current === loadId) setQuota(snapshot);
        }).catch(() => undefined);
      }
      const primaryDocuments = activeTab === "lecture" || activeTab === "examPaper" ? result.items : [];
      if (primaryDocuments.length > 0 && teacher?.id) {
        const documentIds = [...result.items, ...(result.relatedItems || [])].map((item) => item.id);
        void Promise.all([
          classService.listAllClasses(schoolId, teacher.id).catch(() => []),
          analyticsService.listUsedDocumentIds(documentIds).catch(() => []),
        ]).then(([nextClasses, nextUsedDocumentIds]) => {
          if (resourceLoadIdRef.current !== loadId) return;
          setResourceAudienceClasses(nextClasses);
          setUsedDocumentIds(new Set(nextUsedDocumentIds));
        });
        void lessonCoursewareService.listCoursewares({ teacherId: teacher.id, schoolId, lifecycleStatus: "completed" })
          .then((completedLessons) => {
            if (resourceLoadIdRef.current !== loadId) return;
            setCompletedLessonSourceKeys(new Set((completedLessons || []).filter((lesson) => lesson.sourceId && ["examPaper", "lecture"].includes(lesson.sourceType))
              .map((lesson) => `${lesson.sourceType}:${lesson.sourceId}`)));
          }).catch(() => undefined);
        void coursewareService.listCoursewarePage({ teacherId: teacher.id, schoolId }, 1, 200, "updated").then((nextCoursewares) => {
          if (resourceLoadIdRef.current === loadId) setCoursewares(nextCoursewares.items as Courseware[]);
        }).catch(() => undefined);
        void reflectionService.listByTeacher(teacher.id).then((teacherRefs) => {
          if (resourceLoadIdRef.current !== loadId) return;
          const targetSet = new Set(documentIds);
          const map: Record<string, Reflection[]> = {};
          for (const reflection of teacherRefs || []) {
            if (!targetSet.has(reflection.targetId)) continue;
            (map[reflection.targetId] ||= []).push(reflection);
          }
          setReflectionsMap(map);
        }).catch(() => { if (resourceLoadIdRef.current === loadId) setReflectionsMap({}); });
      } else {
        setResourceAudienceClasses([]);
        setUsedDocumentIds(new Set());
        setReflectionsMap({});
      }
    } catch (error) {
      if (resourceLoadIdRef.current !== loadId) return;
      console.error("加载资源失败", error);
      if (!cached) {
        setLectures([]); setAllLectures([]); setExamPapers([]); setAllExamPapers([]); setCoursewares([]); setMaterials([]);
        setResourceTotal(0);
      }
      setLoading(false);
      toast.error("加载资源失败", error instanceof Error ? error.message : undefined);
    }
  }, [
    activeTab, debouncedKeyword, checkedChapters, checkedKnowledge, checkedMethods, checkedErrors,
    chapterLogic, knowledgeLogic, methodLogic, errorLogic, selectedGrade, selectedYear,
    selectedSemester, teacher, activeSubject, isTreeEnabled, resourcePage, resourcePageSize, sortKey,
    selectedExamPaperTypeId, selectedLectureTypeId, selectedCoursewareType, selectedMaterialType,
    selectedDocumentCategory, onlyPendingDocuments, onlyUncategorized, schoolId, resourcePageAlbumId,
  ]);

  useEffect(() => {
    if (!isTreeEnabled(leftTab)) setLeftTab(enabledTreeKinds[0] || "chapter");
    if (!isTreeEnabled("chapter")) setCheckedChapters((current) => current.length ? [] : current);
    if (!isTreeEnabled("knowledge")) setCheckedKnowledge((current) => current.length ? [] : current);
    if (!isTreeEnabled("method")) setCheckedMethods((current) => current.length ? [] : current);
    if (!isTreeEnabled("error")) setCheckedErrors((current) => current.length ? [] : current);
  }, [teacher?.id, leftTab, isTreeEnabled, enabledTreeKinds]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedKeyword(keyword), 300);
    return () => clearTimeout(timer);
  }, [keyword]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // 切换资源库时退出回收站视图，避免把上一个库的筛选带到下一个库。
  useEffect(() => {
    setShowRecycleBin(false);
    setResourceView(null);
  }, [activeTab]);

  useEffect(() => {
    if (!showRecycleBin) {
      setRecycleBinItems([]);
      return;
    }
    void loadRecycleBin();
  }, [showRecycleBin, loadRecycleBin]);

  useEffect(() => () => { resourceLoadIdRef.current++; }, []);

  useEffect(() => {
    const handleExtractConfirmed = () => {
      void loadAll();
    };
    window.addEventListener("extract-task-confirmed", handleExtractConfirmed);
    window.addEventListener("inteschool:resources-reclassified", handleExtractConfirmed);
    return () => {
      window.removeEventListener("extract-task-confirmed", handleExtractConfirmed);
      window.removeEventListener("inteschool:resources-reclassified", handleExtractConfirmed);
    };
  }, [loadAll]);

  const handleResourceStudentsLoaded = useCallback((incoming: ResourceStudentChoice[]) => {
    setResourceStudents((current) => {
      const merged = new Map(current.map((student) => [student.id, student]));
      incoming.forEach((student) => merged.set(student.id, student));
      return [...merged.values()];
    });
  }, []);

  useEffect(() => {
    if (!selectedResourceStudentIds.length || (activeTab !== "examPaper" && activeTab !== "lecture")) {
      setResourceStudentQuery(null);
      return;
    }
    let cancelled = false;
    const key = selectedResourceStudentKey;
    setResourceStudentQuery({ key, status: "loading", records: [], pendingAssignments: [] });
    Promise.all([
      analyticsService.listAnswerRecordsByStudents(selectedResourceStudentIds),
      analyticsService.listPendingQuestionAssignments(selectedResourceStudentIds),
    ])
      .then(([records, pendingAssignments]) => {
        if (!cancelled) setResourceStudentQuery({ key, status: "success", records, pendingAssignments });
      })
      .catch(() => {
        if (!cancelled) setResourceStudentQuery({ key, status: "error", records: [], pendingAssignments: [] });
      });
    return () => { cancelled = true; };
  }, [activeTab, selectedResourceStudentIds, selectedResourceStudentKey]);

  const studentProgressDescription = (document: ExamPaper | Lecture): string => {
    if (!selectedResourceStudentIds.length) return "";
    if (!resourceStudentQuery || resourceStudentQuery.key !== selectedResourceStudentKey
      || resourceStudentQuery.status === "loading") return "学生题目统计加载中...";
    if (resourceStudentQuery.status === "error") return "学生题目统计加载失败";
    return documentStudentProgressLabel(
      document, selectedResourceStudentIds, resourceStudentQuery.records, resourceStudentQuery.pendingAssignments,
    );
  };

  const documentDescription = (document: ExamPaper | Lecture): string =>
    documentResourceUsageSummary(document, resourceAudienceClasses, usedDocumentIds);

  // 资源篮加载逻辑
  useEffect(() => {
    if (activeTab !== "basket" || !teacher) return;
    basketService.listBaskets(teacher.id).then(setBaskets);
  }, [activeTab, teacher]);

  useEffect(() => {
    if (activeTab !== "basket" || !teacher) return;
    Promise.all([
      classService.listMyClasses(teacher.schoolId || null, teacher.id),
      classService.listMyStudents(teacher.schoolId || null, teacher.id),
    ]).then(([classes, students]) => {
      setAudienceClasses(classes);
      setAudienceStudents(students);
    }).catch(() => {
      setAudienceClasses([]);
      setAudienceStudents([]);
    });
  }, [activeTab, teacher]);

  useEffect(() => {
    if (!selectedBasketId) {
      setBasketQuestions([]);
      setBasketMaterials([]);
      setSelectedQuestionIds(new Set());
      setSelectedMaterialIds(new Set());
      setExpandedBasketQuestionIds(new Set());
      return;
    }
    basketService.getBasket(selectedBasketId).then(async (basket) => {
      if (!basket) return;
      const [qs, ms] = await Promise.all([
        questionService.listQuestions({ ids: basket.questionIds }),
        materialService.listMaterials({ ids: basket.materialIds }),
      ]);
      const questionMap = new Map(qs.map((question) => [question.id, question]));
      const materialMap = new Map(ms.map((material) => [material.id, material]));
      setBasketQuestions(
        basket.questionIds.map((questionId) => questionMap.get(questionId)).filter(Boolean) as Question[],
      );
      setBasketMaterials(
        basket.materialIds.map((materialId) => materialMap.get(materialId)).filter(Boolean) as Material[],
      );
      setBaskets((current) => current.map((item) => item.id === basket.id ? basket : item));
      setSelectedQuestionIds(new Set());
      setSelectedMaterialIds(new Set());
      setExpandedBasketQuestionIds(new Set());
    });
  }, [selectedBasketId]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedBasket || basketAudienceStudentIds.length === 0) {
      setBasketAnswerRecords([]);
      setBasketMastery([]);
      setBasketInsightsLoading(false);
      return () => { cancelled = true; };
    }

    setBasketInsightsLoading(true);
    Promise.all([
      analyticsService.listAnswerRecordsByStudents(basketAudienceStudentIds),
      analyticsService.getKnowledgeMastery(basketAudienceStudentIds, schoolId),
    ]).then(([records, mastery]) => {
      if (cancelled) return;
      setBasketAnswerRecords(records);
      setBasketMastery(mastery);
    }).catch(() => {
      if (cancelled) return;
      setBasketAnswerRecords([]);
      setBasketMastery([]);
    }).finally(() => {
      if (!cancelled) setBasketInsightsLoading(false);
    });
    return () => { cancelled = true; };
  }, [selectedBasket, basketAudienceStudentIds, schoolId, basketMetadataRevision]);

  const showBasketChapterMastery = basketMasteryVisible.chapter;
  const showBasketMethodMastery = basketMasteryVisible.method;
  useEffect(() => {
    let cancelled = false;
    if (activeTab !== "basket" || !selectedBasketId || basketAudienceStudentIds.length === 0) {
      setBasketDirectoryProgress({ chapter: null, method: null });
      setBasketDirectoryLoading({ chapter: false, method: false });
      return () => { cancelled = true; };
    }

    const kinds = (["chapter", "method"] as const).filter((kind) =>
      kind === "chapter" ? showBasketChapterMastery : showBasketMethodMastery);
    setBasketDirectoryProgress({ chapter: null, method: null });
    setBasketDirectoryLoading({
      chapter: kinds.includes("chapter"),
      method: kinds.includes("method"),
    });
    for (const kind of kinds) {
      const scope = teacher?.id || schoolId;
      const treePromise = kind === "chapter"
        ? knowledgeService.getChapterTree(scope, false)
        : knowledgeService.getMethodTree(scope, false);
      void treePromise
        .then((tree) => analyticsService.annotateTreeWithStudentProgress(
          tree, basketAudienceStudentIds, kind,
        ))
        .then((progress) => {
          if (!cancelled) setBasketDirectoryProgress((current) => ({ ...current, [kind]: progress }));
        })
        .catch((error) => {
          if (!cancelled) toast.error("掌握情况加载失败", error instanceof Error ? error.message : undefined);
        })
        .finally(() => {
          if (!cancelled) setBasketDirectoryLoading((current) => ({ ...current, [kind]: false }));
        });
    }
    return () => { cancelled = true; };
  }, [
    activeTab, selectedBasketId, basketAudienceStudentIds, schoolId, teacher?.id,
    showBasketChapterMastery, showBasketMethodMastery, basketMetadataRevision,
  ]);

  const openBasketResourceEditor = async (type: "question" | "material", resource: Question | Material) => {
    setBasketEditTarget({ type, id: resource.id });
    setBasketEditDirectoryTab("chapter");
    setBasketEditChapterIds([...(resource.chapterIds || [])]);
    setBasketEditKnowledgeIds([...(resource.knowledgePointIds || [])]);
    setBasketEditMethodIds([...(resource.thoughtMethodIds || [])]);
    setBasketEditLoading(true);
    const scope = teacher?.id || schoolId;
    const sharedScope = { teacherId: scope, schoolId: schoolId || undefined, subject: activeSubject || undefined };
    try {
      const [chapters, knowledge, methods] = await Promise.all([
        chapterTree ? Promise.resolve(chapterTree) : loadQuestionDirectory(sharedScope, "chapter"),
        knowledgeTree ? Promise.resolve(knowledgeTree) : loadQuestionDirectory(sharedScope, "knowledge"),
        methodTree ? Promise.resolve(methodTree) : loadQuestionDirectory(sharedScope, "method"),
      ]);
      setChapterTree(chapters);
      setKnowledgeTree(knowledge);
      setMethodTree(methods);
    } catch (error) {
      toast.error("属性目录加载失败", error instanceof Error ? error.message : undefined);
    } finally {
      setBasketEditLoading(false);
    }
  };

  const saveBasketResourceProperties = async () => {
    if (!basketEditTarget || basketEditSaving) return;
    setBasketEditSaving(true);
    const patch = {
      chapterIds: basketEditChapterIds,
      knowledgePointIds: basketEditKnowledgeIds,
      thoughtMethodIds: basketEditMethodIds,
    };
    try {
      if (basketEditTarget.type === "question") {
        const updated = await questionService.updateQuestion(basketEditTarget.id, patch);
        setBasketQuestions((current) => current.map((item) => item.id === updated.id ? updated : item));
      } else {
        const updated = await materialService.updateMaterial(basketEditTarget.id, patch);
        setBasketMaterials((current) => current.map((item) => item.id === updated.id ? updated : item));
      }
      setBasketEditTarget(null);
      setBasketMetadataRevision((current) => current + 1);
      toast.success("资源属性已更新");
    } catch (error) {
      toast.error("保存资源属性失败", error instanceof Error ? error.message : undefined);
    } finally {
      setBasketEditSaving(false);
    }
  };

  const loadBaskets = useCallback(async () => {
    if (!teacher) return;
    const list = await basketService.listBaskets(teacher.id);
    setBaskets(list);
  }, [teacher]);

  const handleCreateBasket = async () => {
    if (!teacher || !newBasketName.trim()) return;
    if (newBasketClassIds.length === 0 && newBasketStudentIds.length === 0) {
      toast.warning("请选择资源篮使用对象");
      return;
    }
    setIsCreatingBasket(true);
    try {
      const created = await basketService.createBasket(
        teacher.id,
        newBasketName.trim(),
        undefined,
        false,
        { classIds: newBasketClassIds, studentIds: newBasketStudentIds },
      );
      toast.success(`已创建资源篮「${newBasketName.trim()}」`);
      setNewBasketName("");
      setNewBasketClassIds([]);
      setNewBasketStudentIds([]);
      await loadBaskets();
      setSelectedBasketId(created.id);
      setIsCreatingBasket(false);
      setCreatingBasket(false);
    } catch (e: any) {
      toast.error("创建失败", e?.message);
      setIsCreatingBasket(false);
    }
  };

  const openBasketAudienceEditor = (basket: Basket) => {
    setEditingBasketAudienceId(basket.id);
    setDraftBasketClassIds(basket.classIds || []);
    setDraftBasketStudentIds(basket.studentIds || []);
    setEditingBasketAudience(true);
  };

  const handleSaveBasketAudience = async () => {
    if (!editingBasketAudienceId) return;
    setSavingBasketAudience(true);
    try {
      const updated = await basketService.updateBasket(editingBasketAudienceId, {
        classIds: draftBasketClassIds,
        studentIds: draftBasketStudentIds,
      });
      setBaskets((current) => current.map((item) => item.id === updated.id ? updated : item));
      setEditingBasketAudience(false);
      setEditingBasketAudienceId(null);
      toast.success("资源篮使用对象已更新");
    } catch (e: any) {
      toast.error("更新使用对象失败", e?.message);
    } finally {
      setSavingBasketAudience(false);
    }
  };

  const handleDeleteBasket = async (basketId: string, basketName: string) => {
    if (!confirm(`确定要删除资源篮「${basketName}」吗？`)) return;
    try {
      await basketService.deleteBasket(basketId);
      toast.success("已删除");
      if (selectedBasketId === basketId) {
        setSelectedBasketId(null);
      }
      loadBaskets();
    } catch (e: any) {
      toast.error("删除失败", e?.message);
    }
  };

  const handleSetDefaultBasket = async (basketId: string) => {
    if (!teacher) return;
    try {
      await basketService.setDefaultBasket(teacher.id, basketId);
      toast.success("已设为默认资源篮");
      loadBaskets();
    } catch (e: any) {
      toast.error("设置失败", e?.message);
    }
  };

  const toggleQuestionSelection = (questionId: string) => {
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  };

  const toggleMaterialSelection = (materialId: string) => {
    setSelectedMaterialIds((prev) => {
      const next = new Set(prev);
      if (next.has(materialId)) next.delete(materialId);
      else next.add(materialId);
      return next;
    });
  };

  const toggleBasketQuestionExpanded = (questionId: string) => {
    setExpandedBasketQuestionIds((previous) => {
      const next = new Set(previous);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  };

  const toggleBasketQuestionType = (questionType: string) => {
    setExcludedBasketQuestionTypes((previous) => {
      const next = new Set(previous);
      if (next.has(questionType)) next.delete(questionType);
      else next.add(questionType);
      return next;
    });
  };

  const selectAllQuestions = () => {
    setSelectedQuestionIds((previous) => {
      const next = new Set(previous);
      if (allVisibleQuestionsSelected) {
        visibleBasketQuestions.forEach((question) => next.delete(question.id));
      } else {
        visibleBasketQuestions.forEach((question) => next.add(question.id));
      }
      return next;
    });
  };

  const selectAllMaterials = () => {
    if (selectedMaterialIds.size === basketMaterials.length) {
      setSelectedMaterialIds(new Set());
    } else {
      setSelectedMaterialIds(new Set(basketMaterials.map((m) => m.id)));
    }
  };

  const handleRemoveBasketQuestion = async (questionId: string) => {
    if (!selectedBasketId) return;
    try {
      await basketService.removeQuestion(selectedBasketId, questionId);
      setBasketQuestions((current) => current.filter((question) => question.id !== questionId));
      setSelectedQuestionIds((current) => {
        const next = new Set(current);
        next.delete(questionId);
        return next;
      });
      setExpandedBasketQuestionIds((current) => {
        const next = new Set(current);
        next.delete(questionId);
        return next;
      });
      setBaskets((current) => current.map((basket) => basket.id === selectedBasketId
        ? { ...basket, questionIds: basket.questionIds.filter((id) => id !== questionId) }
        : basket));
      toast.success("已从资源篮移除题目");
    } catch (error: any) {
      toast.error("移除题目失败", error?.message);
    }
  };

  const promptToRemoveReferencedQuestions = async (questionIds: string[]) => {
    const result = await promptToRemoveReferencedBasketQuestions(selectedBasketId, questionIds);
    const removedQuestionIds = new Set(result.removedQuestionIds);

    if (removedQuestionIds.size > 0) {
      setBasketQuestions((current) => current.filter((question) => !removedQuestionIds.has(question.id)));
      setSelectedQuestionIds((current) => {
        const next = new Set(current);
        removedQuestionIds.forEach((questionId) => next.delete(questionId));
        return next;
      });
      setExpandedBasketQuestionIds((current) => {
        const next = new Set(current);
        removedQuestionIds.forEach((questionId) => next.delete(questionId));
        return next;
      });
      setBaskets((current) => current.map((basket) => basket.id === selectedBasketId
        ? {
            ...basket,
            questionIds: basket.questionIds.filter((questionId) => !removedQuestionIds.has(questionId)),
          }
        : basket));
    }

    if (result.failedQuestionIds.length > 0) {
      toast.warning("部分已引用题目未能从资源篮移除");
    }
  };

  const handleRemoveBasketMaterial = async (materialId: string) => {
    if (!selectedBasketId) return;
    try {
      await basketService.removeMaterial(selectedBasketId, materialId);
      setBasketMaterials((current) => current.filter((material) => material.id !== materialId));
      setSelectedMaterialIds((current) => {
        const next = new Set(current);
        next.delete(materialId);
        return next;
      });
      setBaskets((current) => current.map((basket) => basket.id === selectedBasketId
        ? { ...basket, materialIds: basket.materialIds.filter((id) => id !== materialId) }
        : basket));
      toast.success("已从资源篮移除素材");
    } catch (error: any) {
      toast.error("移除素材失败", error?.message);
    }
  };

  const handleGenerateLecture = async () => {
    if (!teacher || selectedQuestionIds.size === 0 && selectedMaterialIds.size === 0) {
      toast.warning("请先选择题目或素材");
      return;
    }
    const selectedQs = basketQuestions.filter((q) => selectedQuestionIds.has(q.id));
    const selectedMs = basketMaterials.filter((m) => selectedMaterialIds.has(m.id));
    const sections: Lecture["sections"] = [];
    selectedMs.forEach((m) => {
      sections.push({
        id: genId("sec"),
        title: m.title,
        type: "text",
        content: m.content,
        children: [],
      });
    });
    selectedQs.forEach((q) => {
      sections.push({
        id: genId("sec"),
        title: `题目 ${sections.length + 1}`,
        type: "question",
        content: q.stem,
        questionId: q.id,
        children: [],
      });
    });
    const lecture: Lecture = {
      id: genId("lec"),
      teacherId: teacher.id,
      schoolId: schoolId,
      title: `从资源篮生成的讲义`,
      description: `包含 ${selectedQs.length} 题、${selectedMs.length} 素材`,
      chapterIds: [],
      knowledgePointIds: [],
      grade: selectedQs[0]?.grade || defaultGrade,
      schoolYear: selectedQs[0]?.schoolYear || defaultSchoolYear,
      semester: selectedQs[0]?.semester || defaultSemester,
      classIds: selectedBasket?.classIds || [],
      studentIds: selectedBasket?.studentIds || [],
      sections,
      version: 1,
      status: "draft",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    try {
      const created = await lectureService.createLecture(teacher.id, schoolId, lecture);
      await promptToRemoveReferencedQuestions(selectedQs.map((question) => question.id));
      toast.success("讲义已生成，正在进入编辑...");
      navigate(`/lectures/${created.id}/edit`);
    } catch (e: any) {
      toast.error("生成讲义失败", e?.message);
    }
  };

  const handleGenerateExamPaper = async () => {
    if (!teacher || selectedQuestionIds.size === 0) {
      toast.warning("请至少选择一道题目");
      return;
    }
    const selectedQs = basketQuestions.filter((q) => selectedQuestionIds.has(q.id));
    const questions: ExamPaper["questions"] = selectedQs.map((q) => ({
      id: genId("eq"),
      questionId: q.id,
      stem: q.stem,
      options: q.options,
      answer: q.answer,
      analysis: q.analysis,
      score: subjectAwareDefaultQuestionScore(
        q.type,
        activeSubject,
        q.type === "essay" ? 15 : q.type === "short" ? 5 : 2,
      ),
      type: q.type,
    }));
    const totalScore = questions.reduce((sum, q) => sum + q.score, 0);
    const paper: ExamPaper = {
      id: genId("exam"),
      teacherId: teacher.id,
      schoolId: schoolId,
      title: `从资源篮生成的试卷`,
      description: `包含 ${questions.length} 题、总分 ${totalScore} 分`,
      chapterIds: [],
      knowledgePointIds: [],
      grade: selectedQs[0]?.grade || defaultGrade,
      schoolYear: selectedQs[0]?.schoolYear || defaultSchoolYear,
      semester: selectedQs[0]?.semester || defaultSemester,
      duration: Math.max(30, questions.length * 5),
      totalScore,
      questions,
      classIds: selectedBasket?.classIds || [],
      status: "draft",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    try {
      const created = await examPaperService.createPaper(teacher.id, schoolId, paper);
      await promptToRemoveReferencedQuestions(selectedQs.map((question) => question.id));
      toast.success("试卷已生成，正在进入编辑...");
      navigate(`/exam-papers/${created.id}`);
    } catch (e: any) {
      toast.error("生成试卷失败", e?.message);
    }
  };

  // 创建空白试卷并进入编辑页面
  const handleCreateBlankExamPaper = useCallback(async (fromHomeworkManagement = false) => {
    if (!teacher) return;
    try {
      const created = await examPaperService.createPaper(teacher.id, schoolId, {
        title: fromHomeworkManagement ? "未命名作业" : "未命名试卷",
        managementCategory: "homework",
        description: "",
        chapterIds: [],
        knowledgePointIds: [],
        grade: defaultGrade,
        schoolYear: defaultSchoolYear,
        semester: defaultSemester,
        duration: 90,
        totalScore: 0,
        questions: [],
        typeId: defaultExamPaperTypeId || undefined,
        status: "draft",
      });
      navigate(`/exam-papers/${created.id}`);
    } catch (e: any) {
      toast.error("创建试卷失败", e?.message);
    }
  }, [teacher, schoolId, defaultGrade, defaultSchoolYear, defaultSemester, defaultExamPaperTypeId, navigate]);

  useEffect(() => {
    if (new URLSearchParams(search).get("create") !== "homework"
      || shortcutStarted.current || !resourceOptionsReady || !documentTypesReady || !teacher) return;
    shortcutStarted.current = true;
    void handleCreateBlankExamPaper(true);
  }, [search, resourceOptionsReady, documentTypesReady, teacher, handleCreateBlankExamPaper]);

  // 创建空白讲义并进入编辑页面
  const handleCreateBlankLecture = async () => {
    if (!teacher) return;
    try {
      const created = await lectureService.createLecture(teacher.id, schoolId, {
        title: "未命名讲义",
        description: "",
        chapterIds: [],
        knowledgePointIds: [],
        grade: defaultGrade,
        schoolYear: defaultSchoolYear,
        semester: defaultSemester,
        classIds: [],
        studentIds: [],
        sections: [],
        typeId: defaultLectureTypeId || undefined,
      });
      navigate(`/lectures/${created.id}/edit`);
    } catch (e: any) {
      toast.error("创建讲义失败", e?.message);
    }
  };

  const handleCreateBlankCourseware = async () => {
    if (!teacher) return;
    try {
      const created = await createBlankLessonCourseware(teacher.id, schoolId, {
        grade: defaultGrade,
        schoolYear: defaultSchoolYear,
        semester: defaultSemester,
      });
      navigate(`/my-lessons/${created.id}/edit`);
    } catch (e: any) {
      toast.error("创建课件失败", e?.message);
    }
  };

  const noTreeSelection = checkedChapters.length === 0
    && (activeTab === "answerSheet" || (checkedKnowledge.length === 0 && checkedMethods.length === 0 && checkedErrors.length === 0));
  const uncategorizedFilterAvailable = activeTab === "answerSheet"
    ? isTreeEnabled("chapter")
    : isTreeEnabled("chapter") || isTreeEnabled("knowledge");
  useEffect(() => {
    if (!uncategorizedFilterAvailable) setOnlyUncategorized(false);
  }, [uncategorizedFilterAvailable]);
  const resetDirectorySelections = useCallback(() => {
    setCheckedChapters([]);
    setCheckedKnowledge([]);
    setCheckedMethods([]);
    setCheckedErrors([]);
  }, []);

  const coursewareTypeOptions = useMemo(
    () => Object.entries(coursewareTypeLabel)
      .filter(([value]) => coursewares.some((item) => item.type === value))
      .map(([value, label]) => ({ value, label })),
    [coursewares],
  );
  const materialTypeOptions = useMemo(
    () => Object.entries(materialTypeLabel)
      .filter(([value]) => ["webpage", "pdf", "video"].includes(value)
        || materials.some((item) => item.type === value))
      .map(([value, label]) => ({ value, label })),
    [materials],
  );
  // “文档类别”“课件类型”“素材类型”下拉最下面固定追加“回收站”入口。
  const documentCategoryFilterOptions = useMemo(
    () => [...documentCategoryOptions, { value: RECYCLE_BIN_FILTER_VALUE, label: RECYCLE_BIN_FILTER_LABEL }],
    [],
  );
  const coursewareTypeFilterOptions = useMemo(
    () => [...coursewareTypeOptions, { value: RECYCLE_BIN_FILTER_VALUE, label: RECYCLE_BIN_FILTER_LABEL }],
    [coursewareTypeOptions],
  );
  const materialTypeFilterOptions = useMemo(
    () => [...materialTypeOptions, { value: RECYCLE_BIN_FILTER_VALUE, label: RECYCLE_BIN_FILTER_LABEL }],
    [materialTypeOptions],
  );

  const answerSheets = useMemo<AnswerSheetLibraryItem[]>(() => [
    ...examPapers
      .filter((paper) => paper.hasAnswerSheet)
      .map((paper) => ({
        id: `examPaper:${paper.id}`,
        title: `${paper.title}（答题卡）`,
        sourceId: paper.id,
        sourceType: "examPaper" as const,
        sourceTitle: paper.title,
        answerSheetRevisionId: paper.answerSheetRevisionId,
        coverUrl: paper.answerSheetCoverUrl,
        subject: paper.subject,
        subjectReviewRequired: paper.subjectReviewRequired,
        chapterIds: paper.chapterIds,
        knowledgePointIds: paper.knowledgePointIds,
        grade: paper.grade,
        schoolYear: paper.schoolYear,
        semester: paper.semester,
        createdAt: paper.answerSheetCreatedAt || paper.createdAt,
        updatedAt: paper.updatedAt,
      })),
    ...lectures
      .filter((lecture) => lecture.hasAnswerSheet)
      .map((lecture) => ({
        id: `lecture:${lecture.id}`,
        title: `${lecture.title}（答题卡）`,
        sourceId: lecture.id,
        sourceType: "lecture" as const,
        sourceTitle: lecture.title,
        answerSheetRevisionId: lecture.answerSheetRevisionId,
        coverUrl: lecture.answerSheetCoverUrl,
        subject: lecture.subject,
        subjectReviewRequired: lecture.subjectReviewRequired,
        chapterIds: lecture.chapterIds,
        knowledgePointIds: lecture.knowledgePointIds,
        grade: lecture.grade,
        schoolYear: lecture.schoolYear,
        semester: lecture.semester,
        createdAt: lecture.answerSheetCreatedAt || lecture.createdAt,
        updatedAt: lecture.updatedAt,
      })),
  ], [examPapers, lectures]);

  // 排序
  const sortedData = useMemo<ResourceListItem[]>(() => {
    const sortByKey = <T extends { updatedAt: string; createdAt: string; title?: string; stem?: string }>(arr: T[]) => {
      const sorted = [...arr];
      switch (sortKey) {
        case "updated":
          sorted.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
          break;
        case "created":
          sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          break;
        case "title":
          sorted.sort((a, b) => {
            const ta = a.title || a.stem || "";
            const tb = b.title || b.stem || "";
            return ta.localeCompare(tb, "zh");
          });
          break;
      }
      return sorted;
    };
    switch (activeTab) {
      case "question": return [];
      case "lecture": return sortByKey(lectures);
      case "examPaper": return sortByKey(examPapers);
      case "courseware": return sortByKey(coursewares);
      case "material": return sortByKey(materials);
      case "answerSheet": return sortByKey(answerSheets);
      case "basket": return [];
    }
  }, [activeTab, lectures, examPapers, coursewares, materials, answerSheets, sortKey]);

  // 非试卷/讲义库保留“仅看未分类”；试卷/讲义的“仅看未做”在同源分组后处理。
  const displayedData = useMemo(() => {
    let result = sortedData;
    if (onlyUncategorized && uncategorizedFilterAvailable && noTreeSelection && activeTab !== "examPaper" && activeTab !== "lecture") {
      result = result.filter((item) => {
        const chapterIds = (item as { chapterIds?: string[] }).chapterIds ?? [];
        if (activeTab === "answerSheet") return chapterIds.length === 0;
        const knowledgePointIds = (item as { knowledgePointIds?: string[] }).knowledgePointIds ?? [];
        return (!isTreeEnabled("chapter") || chapterIds.length === 0)
          && (!isTreeEnabled("knowledge") || knowledgePointIds.length === 0);
      });
    }
    if (activeTab === "examPaper" && selectedExamPaperTypeId) {
      const matchingIds = matchingResourceTypeIds(selectedExamPaperTypeId, examPaperTypes);
      result = (result as ExamPaper[]).filter((item) => Boolean(item.typeId && matchingIds.has(item.typeId)));
    }
    if (activeTab === "lecture" && selectedLectureTypeId) {
      const matchingIds = matchingResourceTypeIds(selectedLectureTypeId, lectureTypes);
      result = (result as Lecture[]).filter((item) => Boolean(item.typeId && matchingIds.has(item.typeId)));
    }
    if (activeTab === "courseware" && selectedCoursewareType) {
      result = (result as Courseware[]).filter((item) => item.type === selectedCoursewareType);
    }
    if (activeTab === "material" && selectedMaterialType) {
      result = (result as Material[]).filter((item) => item.type === selectedMaterialType);
    }
    return result;
  }, [
    activeTab,
    examPaperTypes,
    lectureTypes,
    noTreeSelection,
    onlyUncategorized,
    uncategorizedFilterAvailable,
    isTreeEnabled,
    selectedCoursewareType,
    selectedExamPaperTypeId,
    selectedLectureTypeId,
    selectedMaterialType,
    sortedData,
  ]);

  const directoryCountResources = useMemo<ResourceListItem[] | null>(() => {
    switch (activeTab) {
      case "lecture":
        return lectures.filter((item) => !item.isExtractCopy);
      case "examPaper":
        return examPapers.filter((item) => !item.isExtractCopy);
      case "courseware":
        return coursewares;
      case "material":
        return materials;
      case "answerSheet":
        return answerSheets;
      default:
        return null;
    }
  }, [activeTab, answerSheets, coursewares, examPapers, lectures, materials]);

  const displayedChapterTree = useMemo(() => {
    if (!chapterTree) return chapterTree;
    return annotateTreeWithResourceCounts(chapterTree, [], "chapter", resourceDirectoryCounts, filteredResourceIds);
  }, [chapterTree, resourceDirectoryCounts, filteredResourceIds]);

  const displayedKnowledgeTree = useMemo(() => {
    if (!knowledgeTree || !directoryCountResources) return knowledgeTree;
    return annotateTreeWithResourceCounts(knowledgeTree, directoryCountResources, "knowledge");
  }, [directoryCountResources, knowledgeTree]);

  const displayedMethodTree = useMemo(() => {
    if (!methodTree || !directoryCountResources) return methodTree;
    return annotateTreeWithResourceCounts(methodTree, directoryCountResources, "method");
  }, [directoryCountResources, methodTree]);

  const displayedErrorTree = useMemo(() => {
    if (!errorTree || !directoryCountResources) return errorTree;
    return annotateTreeWithResourceCounts(errorTree, directoryCountResources, "error");
  }, [directoryCountResources, errorTree]);

  const currentTab = tabConfig.find((t) => t.key === activeTab)!;
  const directoryLeftTab: LeftTab = activeTab === "answerSheet" && isTreeEnabled("chapter")
    ? "chapter"
    : isTreeEnabled(leftTab) && activeTab !== "answerSheet"
      ? leftTab
      : (activeTab === "answerSheet" ? "chapter" : enabledTreeKinds[0] || "chapter");
  const activeResourceQuota = activeTab === "basket" || activeTab === "answerSheet"
    ? null
    : quota?.resources[activeTab] || null;
  const hiddenResourceCount = activeResourceQuota && !loading
    ? Math.max(0, activeResourceQuota.used - resourceTotal) : 0;
  const hasCompletedLesson = (resourceType: "examPaper" | "lecture", resourceId: string) => (
    completedLessonSourceKeys.has(`${resourceType}:${resourceId}`)
  );

  // 试卷/讲义按同源文档分组分页，拆解副本作为源文档的组内子项展示。
  const examPapersFiltered = useMemo(
    () => (activeTab === "examPaper"
      ? (displayedData as ExamPaper[])
        .filter((paper) => !paper.isExtractCopy)
        .filter((paper) => {
          if (!onlyPendingDocuments || !noTreeSelection) return true;
          const extractCopies = allExamPapers.filter(
            (copy) => copy.isExtractCopy && copy.sourceResourceId === paper.id,
          );
          const visibleDocuments = extractCopies.length > 0 ? extractCopies : [paper];
          return visibleDocuments.some((document) => (
            isIssuedUnusedDocumentResource(document, usedDocumentIds)
          ));
        })
        .filter((paper) => !selectedDocumentCategory
          || documentCategory(paper, allExamPapers) === selectedDocumentCategory)
      : []),
    [
      activeTab,
      allExamPapers,
      displayedData,
      noTreeSelection,
      onlyPendingDocuments,
      selectedDocumentCategory,
      usedDocumentIds,
    ],
  );
  const lecturesFiltered = useMemo(
    () => (activeTab === "lecture"
      ? (displayedData as Lecture[])
        .filter((lecture) => !lecture.isExtractCopy)
        .filter((lecture) => {
          if (!onlyPendingDocuments || !noTreeSelection) return true;
          const extractCopy = allLectures.find(
            (copy) => copy.isExtractCopy && copy.sourceResourceId === lecture.id,
          );
          return isIssuedUnusedDocumentResource(extractCopy || lecture, usedDocumentIds);
        })
        .filter((lecture) => !selectedDocumentCategory
          || documentCategory(lecture, allLectures) === selectedDocumentCategory)
      : []),
    [
      activeTab,
      allLectures,
      displayedData,
      noTreeSelection,
      onlyPendingDocuments,
      selectedDocumentCategory,
      usedDocumentIds,
    ],
  );

  const baseResourceListData = useMemo<ResourceListItem[]>(() => {
    switch (activeTab) {
      case "lecture":
        return lecturesFiltered;
      case "examPaper":
        return examPapersFiltered;
      case "courseware":
        return displayedData as Courseware[];
      case "material":
        return displayedData as Material[];
      case "answerSheet":
        return displayedData as AnswerSheetLibraryItem[];
      default:
        return [];
    }
  }, [activeTab, displayedData, examPapersFiltered, lecturesFiltered]);

  const resourceListData = useMemo<ResourceListItem[]>(() => {
    if (!legacyAlbumGrouping || openedAlbum || !isResourceFolderType(activeTab) || resourceFolders.length === 0) {
      return baseResourceListData;
    }

    const resourceMap = new Map(baseResourceListData.map((item) => [item.id, item]));
    const used = new Set<string>();
    const items: ResourceListItem[] = [];

    for (const folder of resourceFolders) {
      const visibleItems = folder.resourceIds
        .map((id) => resourceMap.get(id))
        .filter(Boolean) as ResourceListItem[];
      if (visibleItems.length === 0) continue;
      items.push(...(collapsedFolderIds.has(folder.id) ? visibleItems.slice(0, 1) : visibleItems));
      visibleItems.forEach((item) => used.add(item.id));
    }

    baseResourceListData.forEach((item) => {
      if (!used.has(item.id)) items.push(item);
    });

    return items;
  }, [activeTab, baseResourceListData, collapsedFolderIds, legacyAlbumGrouping, openedAlbum, resourceFolders]);

  const visibleFolderFirstResourceIds = useMemo(() => {
    const map = new Map<string, string>();
    if (!isResourceFolderType(activeTab)) return map;
    if (!legacyAlbumGrouping) {
      baseResourceListData.forEach((item) => map.set(`document:${item.id}`, item.id));
      pageAlbums.forEach((folder) => map.set(folder.id, folder.id));
      return map;
    }
    const visibleIds = new Set(baseResourceListData.map((item) => item.id));
    resourceFolders.forEach((folder) => {
      const first = folder.resourceIds.find((id) => visibleIds.has(id));
      if (first) map.set(folder.id, first);
    });
    return map;
  }, [activeTab, baseResourceListData, legacyAlbumGrouping, pageAlbums, resourceFolders]);

  const activeAlbum = openedAlbum && isResourceFolderType(activeTab)
    ? resourceFolders.find((folder) => folder.id === openedAlbum.id) || openedAlbum
    : null;
  openedAlbumIdRef.current = activeAlbum?.id || null;
  const totalResourcePages = Math.max(1, Math.ceil(resourceTotal / resourcePageSize));
  const safeResourcePage = Math.min(resourcePage, totalResourcePages);
  const paginatedResourceData = useMemo(() => resourceListData, [resourceListData]);
  const firstDynamicAnswerSheetIndex = cardMode && activeTab === "answerSheet"
    ? (paginatedResourceData as AnswerSheetLibraryItem[]).findIndex((item) => !item.coverUrl) : -1;

  useEffect(() => {
    setResourcePage(1);
  }, [
    activeTab,
    checkedChapters,
    checkedKnowledge,
    checkedMethods,
    keyword,
    onlyUncategorized,
    onlyPendingDocuments,
    resourcePageSize,
    selectedExamPaperTypeId,
    selectedDocumentCategory,
    selectedGrade,
    selectedLectureTypeId,
    selectedSemester,
    selectedYear,
    sortKey,
    selectedCoursewareType,
    selectedMaterialType,
    chapterLogic,
    knowledgeLogic,
    methodLogic,
    errorLogic,
    checkedErrors,
    setResourcePage,
  ]);

  useEffect(() => {
    if (resourcePage !== safeResourcePage) {
      setResourcePage(safeResourcePage);
    }
  }, [resourcePage, safeResourcePage, setResourcePage]);

  const toggleQuestionExpand = (id: string) => {
    setExpandedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDelete = async (id: string) => {
    if (!confirm("确定要删除这个资源吗？删除后可在回收站中撤销。")) return;
    try {
      if (activeTab === "question") await questionService.deleteQuestion(id);
      else if (activeTab === "lecture") await lectureService.deleteLecture(id);
      else if (activeTab === "courseware") await coursewareService.deleteCourseware(id);
      else if (activeTab === "material") await materialService.deleteMaterial(id);
      else if (activeTab === "examPaper") await examPaperService.deletePaper(id);
      // 软删除保留专辑归属，撤销删除后文档回到原专辑；这里不再移除专辑引用。
      toast.success("已移入回收站", "可在分类下拉最下面的「回收站」中撤销删除或彻底删除");
      if (activeTab !== "basket" && activeTab !== "answerSheet" && activeTab !== "board") {
        const key = batchResourceKey(activeTab, id);
        setResourceSelections((previous) => {
          const next = new Set(previous);
          next.delete(key);
          return next;
        });
      }
      loadAll();
      if (showRecycleBin) void loadRecycleBin();
    } catch (e: any) {
      toast.error("删除失败", e?.message);
    }
  };

  /** 撤销删除：资源回到原来的分类、专辑与目录位置。 */
  const handleRestoreFromRecycleBin = async (id: string) => {
    setRecycleBinWorkingId(id);
    try {
      if (activeTab === "lecture") await lectureService.restoreLecture(id);
      else if (activeTab === "courseware") await coursewareService.restoreCourseware(id);
      else if (activeTab === "material") await materialService.restoreMaterial(id);
      else if (activeTab === "answerSheet") {
        const separator = id.indexOf(":");
        const sourceType = id.slice(0, separator);
        const sourceId = id.slice(separator + 1);
        if (sourceType === "lecture") await lectureService.restoreLecture(sourceId);
        else await examPaperService.restorePaper(sourceId);
      } else await examPaperService.restorePaper(id);
      toast.success("已撤销删除", "文档已回到原来的位置");
      await Promise.all([loadRecycleBin(), loadAll()]);
    } catch (error) {
      toast.error("撤销删除失败", error instanceof Error ? error.message : undefined);
    } finally {
      setRecycleBinWorkingId(null);
    }
  };

  /** 彻底删除：物理移除并清理关联引用，不可恢复。 */
  const handlePurgeFromRecycleBin = async (id: string) => {
    setRecycleBinWorkingId(id);
    try {
      if (activeTab === "lecture") await lectureService.purgeLecture(id);
      else if (activeTab === "courseware") await coursewareService.purgeCourseware(id);
      else if (activeTab === "material") await materialService.purgeMaterial(id);
      else if (activeTab === "answerSheet") {
        const separator = id.indexOf(":");
        const sourceType = id.slice(0, separator);
        const sourceId = id.slice(separator + 1);
        if (sourceType === "lecture") await lectureService.purgeLecture(sourceId);
        else await examPaperService.purgePaper(sourceId);
      } else await examPaperService.purgePaper(id);
      toast.success("已彻底删除");
      await loadRecycleBin();
    } catch (error) {
      toast.error("彻底删除失败", error instanceof Error ? error.message : undefined);
    } finally {
      setRecycleBinWorkingId(null);
    }
  };

  const handleRenameResource = async (
    resourceType: RenameableResourceType,
    id: string,
    title: string,
  ) => {
    const nextTitle = title.trim();
    if (!nextTitle) throw new Error("文档名称不能为空");

    try {
      if (resourceType === "lecture") {
        const updated = await lectureService.updateLecture(id, { title: nextTitle });
        setLectures((items) => items.map((item) => item.id === id ? updated : item));
        setAllLectures((items) => items.map((item) => item.id === id ? updated : item));
      } else if (resourceType === "examPaper") {
        const updated = await examPaperService.updatePaper(id, { title: nextTitle });
        setExamPapers((items) => items.map((item) => item.id === id ? updated : item));
        setAllExamPapers((items) => items.map((item) => item.id === id ? updated : item));
      } else if (resourceType === "courseware") {
        const updated = await coursewareService.updateCourseware(id, { title: nextTitle });
        setCoursewares((items) => items.map((item) => item.id === id ? updated : item));
      } else {
        const updated = await materialService.updateMaterial(id, { title: nextTitle });
        setMaterials((items) => items.map((item) => item.id === id ? updated : item));
      }
      toast.success("文档名称已修改");
    } catch (error) {
      toast.error("修改名称失败", error instanceof Error ? error.message : undefined);
      throw error;
    }
  };

  const handleSaveDocumentMetadata = async (value: DocumentMetadataValue) => {
    if (!documentMetadataTarget) return;
    setSavingDocumentMetadata(true);
    try {
      const { resourceType, resource } = documentMetadataTarget;
      if (resourceType === "lecture") {
        const updated = await lectureService.updateLecture(resource.id, value);
        setLectures((items) => items.map((item) => item.id === updated.id ? updated : item));
        setAllLectures((items) => items.map((item) => item.id === updated.id ? updated : item));
      } else if (resourceType === "examPaper") {
        const updated = await examPaperService.updatePaper(resource.id, value);
        setExamPapers((items) => items.map((item) => item.id === updated.id ? updated : item));
        setAllExamPapers((items) => items.map((item) => item.id === updated.id ? updated : item));
      } else {
        const updated = await coursewareService.updateCourseware(resource.id, value);
        setCoursewares((items) => items.map((item) => item.id === updated.id ? updated : item));
      }
      setDocumentMetadataTarget(null);
      toast.success("文档属性已更新");
    } catch (error) {
      toast.error("更新文档属性失败", error instanceof Error ? error.message : undefined);
    } finally {
      setSavingDocumentMetadata(false);
    }
  };

  const handleMoveLectureToExamPaper = async (lectureId: string) => {
    if (!teacher) return;
    try {
      await lectureService.convertToExamPaper(lectureId);
      toast.success("已移至试卷库");
      navigate("/my-resources/exam-papers");
    } catch (error) {
      toast.error("移动失败", error instanceof Error ? error.message : undefined);
    }
  };

  const handleMoveExamPaperToLecture = async (paperId: string) => {
    if (!teacher) return;
    try {
      await examPaperService.convertToLecture(paperId);
      toast.success("已移至讲义库");
      navigate("/my-resources/lectures");
    } catch (error) {
      toast.error("移动失败", error instanceof Error ? error.message : undefined);
    }
  };

  const handleOpenShare = (resourceType: ShareableResourceType, resourceId: string, resourceTitle: string) => {
    setShareScope("school");
    setShareMessage("");
    setShareTarget({ resourceType, resourceId, resourceTitle });
  };

  const handleShare = async () => {
    if (!shareTarget || !teacher) return;
    setSharing(true);
    try {
      await shareService.createShare({
        fromTeacherId: teacher.id,
        fromSchoolId: schoolId,
        scope: shareScope,
        resourceType: shareTarget.resourceType,
        resourceId: shareTarget.resourceId,
        resourceTitle: shareTarget.resourceTitle,
        message: shareMessage.trim() || undefined,
      });
      toast.success("已发起分享");
      setShareTarget(null);
    } catch (e: any) {
      toast.error("分享失败", e?.message);
    } finally {
      setSharing(false);
    }
  };

  const openDuplicate = (type: "examPaper" | "lecture" | "courseware", id: string, originalTitle: string) => {
    setDuplicateTitle(`${originalTitle}（副本）`);
    setDuplicateTarget({ type, id, originalTitle });
  };

  const handleDuplicate = async () => {
    if (!duplicateTarget) return;
    setDuplicating(true);
    try {
      let resourceLabel: string;
      if (duplicateTarget.type === "examPaper") {
        await examPaperService.duplicatePaper(duplicateTarget.id, duplicateTitle.trim() || undefined);
        resourceLabel = "试卷";
      } else if (duplicateTarget.type === "lecture") {
        await lectureService.duplicateLecture(duplicateTarget.id, duplicateTitle.trim() || undefined);
        resourceLabel = "讲义";
      } else {
        await coursewareService.duplicateCourseware(duplicateTarget.id, duplicateTitle.trim() || undefined);
        resourceLabel = "课件";
      }
      toast.success(`${resourceLabel}副本已创建`, "课后反思已同步复制");
      setDuplicateTarget(null);
      loadAll();
    } catch (e: any) {
      toast.error("创建副本失败", e?.message);
    } finally {
      setDuplicating(false);
    }
  };

  const platformCopyKeys = useMemo(() => new Set([
    ...[...platformCopyQuestionIds].map((id) => batchResourceKey("question", id)),
    ...examPapers.filter((item) => item.platformSourceDonationIds?.length).map((item) => batchResourceKey("examPaper", item.id)),
    ...lectures.filter((item) => item.platformSourceDonationIds?.length).map((item) => batchResourceKey("lecture", item.id)),
    ...coursewares.filter((item) => item.platformSourceDonationIds?.length).map((item) => batchResourceKey("courseware", item.id)),
    ...materials.filter((item) => item.platformSourceDonationIds?.length).map((item) => batchResourceKey("material", item.id)),
  ]), [platformCopyQuestionIds, examPapers, lectures, coursewares, materials]);

  const isDonated = (resourceType: ShareableResourceType, resourceId: string) =>
    teacherDonations.some((record) =>
      record.resourceType === resourceType && record.sourceResourceId === resourceId,
    );

  const toggleResourceSelection = (resourceType: ShareableResourceType, resourceId: string) => {
    const key = batchResourceKey(resourceType, resourceId);
    setResourceSelections((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const batchSelectionCardProps = (resourceType: ShareableResourceType, resourceId: string) => ({
    selected: resourceSelections.has(batchResourceKey(resourceType, resourceId)),
    donated: isDonated(resourceType, resourceId),
    donationLocked: platformCopyKeys.has(batchResourceKey(resourceType, resourceId)),
    onToggleSelection: () => toggleResourceSelection(resourceType, resourceId),
  });

  const selectedResourceRefs = (): BatchResourceRef[] =>
    [...resourceSelections].map(parseBatchResourceKey);

  const subjectActionFor = (
    resourceType: ResourceSubjectTarget["resourceType"],
    resourceId: string,
    title: string,
    resource: Pick<ResourceSubjectTarget, "subject" | "subjectReviewRequired"> = {},
  ) => ({
    key: "changeSubject",
    label: resource.subjectReviewRequired ? "选择学科" : "切换学科",
    ariaLabel: `选择学科：${title}`,
    icon: <Tags />,
    onClick: () => setSubjectTarget({ resourceType, resourceId, title, ...resource }),
    tone: "teal" as const,
  });

  const refreshClassifiedResources = async () => {
    clearResourceCache();
    await refreshResourceViews();
    if (activeTab === "basket") await loadBaskets();
  };
  const subjectPickerTarget = batchSubjectIds
    ? { ...subjectTarget!, subjectReviewRequired: false } : subjectTarget;
  const saveBatchSubjectSelection = async (subject: string) => {
    if (!batchSubjectIds || !subjectTarget) return;
    await resourceReclassificationService.assignSubjects(batchSubjectIds.map((key) => {
      const ref = parseBatchResourceKey(key);
      return { resourceType: ref.resourceType, resourceId: ref.resourceId, subject };
    }));
    setResourceSelections(new Set());
  };

  const donationItemsFor = (refs: BatchResourceRef[], albumId?: string): DonationItem[] => refs
    .filter((item) => !platformCopyKeys.has(batchResourceKey(item.resourceType, item.resourceId)))
    .map((item) => albumId ? { ...item, albumId } : item);

  const completeDonation = async (items: DonationItem[], decisions: DonationDecision[] = []) => {
    if (!teacher || items.length === 0) return;
    setDonating(true);
    try {
      const result = await donationService.donateResources(
        teacher.id,
        schoolId,
        items,
        decisions,
      );
      toast.success("捐赠完成", `已处理 ${result.created.length} 个资源`);
      setResourceSelections(new Set());
      setDonationCheck(null);
      setPendingDonationItems([]);
      setDonationDecisions({});
      await loadTeacherDonations();
    } catch (error) {
      toast.error("捐赠失败", error instanceof Error ? error.message : undefined);
    } finally {
      setDonating(false);
    }
  };

  const handlePrepareDonation = async (refsOverride?: BatchResourceRef[], albumId?: string) => {
    if (!teacher) return;
    const selectedItems = refsOverride || selectedResourceRefs();
    const items = donationItemsFor(selectedItems, albumId);
    if (items.length === 0) {
      toast.warning(selectedItems.length === 0 ? "请先选择资源" : "所选资源不可捐赠");
      return;
    }
    const skippedCount = selectedItems.length - items.length;
    if (skippedCount > 0) {
      toast.warning("已跳过不可捐赠资源", `${skippedCount} 个平台资源副本不会重复捐赠`);
    }
    setDonating(true);
    try {
      const check = await donationService.checkDonation(teacher.id, schoolId, items);
      const already = new Set(check.alreadyDonated.map((item) => batchResourceKey(item.resourceType, item.resourceId)));
      const pending = items.filter((item) =>
        item.albumId || !already.has(batchResourceKey(item.resourceType, item.resourceId)),
      );
      if (check.alreadyDonated.length > 0) {
        if (albumId) {
          toast.info("专辑包含已捐赠文档", `${check.alreadyDonated.length} 个已有平台资源会关联到该专辑`);
        } else {
          toast.warning("已跳过重复捐赠", `${check.alreadyDonated.length} 个资源已经捐赠过`);
        }
      }
      if (pending.length === 0) {
        setResourceSelections(new Set());
        await loadTeacherDonations();
        return;
      }
      if (check.conflicts.length === 0) {
        setDonating(false);
        await completeDonation(pending);
        return;
      }
      const defaults: Record<string, DonationDecision> = {};
      for (const conflict of check.conflicts) {
        defaults[conflict.item.resourceId] = {
          sourceResourceId: conflict.item.resourceId,
          action: "new",
          targetDonationId: conflict.targetDonationId,
          fields: {
            stem: "target",
            answer: "target",
            analysis: "target",
            summary: "target",
          },
        };
      }
      setPendingDonationItems(pending);
      setDonationCheck(check);
      setDonationDecisions(defaults);
    } catch (error) {
      toast.error("查重失败", error instanceof Error ? error.message : undefined);
    } finally {
      setDonating(false);
    }
  };

  const updateDonationDecision = (
    resourceId: string,
    updater: (decision: DonationDecision) => DonationDecision,
  ) => {
    setDonationDecisions((previous) => ({
      ...previous,
      [resourceId]: updater(previous[resourceId]),
    }));
  };

  const deleteBatchResource = async ({ resourceType, resourceId }: BatchResourceRef) => {
    switch (resourceType) {
      case "question":
        return questionService.deleteQuestion(resourceId);
      case "examPaper":
        return examPaperService.deletePaper(resourceId);
      case "lecture":
        return lectureService.deleteLecture(resourceId);
      case "courseware":
        return coursewareService.deleteCourseware(resourceId);
      case "material":
        return materialService.deleteMaterial(resourceId);
    }
  };

  const getBatchResource = async ({ resourceType, resourceId }: BatchResourceRef) => {
    switch (resourceType) {
      case "question":
        return questionService.getQuestion(resourceId);
      case "examPaper":
        return examPaperService.getPaper(resourceId);
      case "lecture":
        return lectureService.getLecture(resourceId);
      case "courseware":
        return coursewareService.getCourseware(resourceId);
      case "material":
        return materialService.getMaterial(resourceId);
    }
  };

  const updateBatchResource = async (
    { resourceType, resourceId }: BatchResourceRef,
    patch: { chapterIds?: string[]; knowledgePointIds?: string[]; thoughtMethodIds?: string[] },
  ) => {
    switch (resourceType) {
      case "question":
        return questionService.updateQuestion(resourceId, patch);
      case "examPaper":
        return examPaperService.updatePaper(resourceId, patch);
      case "lecture":
        return lectureService.updateLecture(resourceId, patch);
      case "courseware":
        return coursewareService.updateCourseware(resourceId, patch);
      case "material":
        return materialService.updateMaterial(resourceId, patch);
    }
  };

  const refreshResourceViews = async () => {
    await loadAll();
    setResourceRefreshToken((value) => value + 1);
  };

  const handleBatchShare = async (refsOverride?: BatchResourceRef[]) => {
    if (!teacher) return;
    const refs = refsOverride || selectedResourceRefs();
    if (refs.length === 0) return;

    setBatchWorking(true);
    try {
      const batchId = genId("batch-share");
      const results = await Promise.allSettled(refs.map(async (ref) => {
        const resource = await getBatchResource(ref);
        if (!resource) throw new Error(`资源不存在：${ref.resourceId}`);
        const resourceTitle = ref.resourceType === "question"
          ? (resource as Question).stem
          : (resource as ExamPaper | Lecture | Courseware | Material).title;
        return shareService.createShare({
          fromTeacherId: teacher.id,
          fromSchoolId: schoolId,
          scope: "public",
          resourceType: ref.resourceType,
          resourceId: ref.resourceId,
          resourceTitle,
          batchId,
        });
      }));
      const succeededCount = results.filter((result) => result.status === "fulfilled").length;
      const failedCount = refs.length - succeededCount;

      if (succeededCount > 0) {
        setBatchShareLink(`${window.location.origin}/shared-resources/${encodeURIComponent(batchId)}`);
        setBatchShareCount(succeededCount);
        toast.success("批量分享链接已生成", `链接包含 ${succeededCount} 个资源`);
      }
      if (failedCount > 0) {
        toast.error("部分资源分享失败", `${failedCount} 个资源未加入分享链接`);
      }
    } finally {
      setBatchWorking(false);
    }
  };

  const handleCopyBatchShareLink = async () => {
    if (!batchShareLink) return;
    try {
      await navigator.clipboard.writeText(batchShareLink);
      toast.success("链接已复制");
    } catch (error) {
      toast.error("复制失败", error instanceof Error ? error.message : "请手动复制链接");
    }
  };

  const selectedQuestionPairRefs = (): BatchResourceRef[] | null => {
    const refs = selectedResourceRefs();
    return refs.length === 2 && refs.every((ref) => ref.resourceType === "question") ? refs : null;
  };

  const openBatchQuestionMerge = async () => {
    const refs = selectedQuestionPairRefs();
    if (!refs) return;
    setBatchWorking(true);
    try {
      const [target, source] = await Promise.all(refs.map((ref) => questionService.getQuestion(ref.resourceId)));
      if (!target || !source) throw new Error("选中的题目不存在或已被删除");
      setBatchMergeQuestions({ target, source });
    } catch (error) {
      toast.error("加载题目失败", error instanceof Error ? error.message : undefined);
    } finally {
      setBatchWorking(false);
    }
  };

  const handleConfirmBatchQuestionMerge = async (
    resolutions: Record<string, QuestionDuplicateResolution>,
  ) => {
    if (!batchMergeQuestions) return;
    const resolution = resolutions[batchMergeQuestions.source.id];
    if (!resolution || resolution.action !== "merge") return;

    setBatchWorking(true);
    try {
      await prepService.mergeQuestions(
        batchMergeQuestions.target.id,
        batchMergeQuestions.source.id,
        resolution.fields,
      );
      setBatchMergeQuestions(null);
      setResourceSelections(new Set());
      await refreshResourceViews();
      toast.success("题目已合并");
    } catch (error) {
      toast.error("合并失败", error instanceof Error ? error.message : undefined);
    } finally {
      setBatchWorking(false);
    }
  };

  const handleApplyBatchAttributes = async (patch: QuestionAttributePatch) => {
    if (!batchAttributeIds?.length || Object.keys(patch).length === 0) return;
    const ids = batchAttributeIds;
    setBatchWorking(true);
    try {
      const results = await Promise.allSettled(ids.map((id) => questionService.updateQuestion(id, patch)));
      const succeeded = ids.filter((_, index) => results[index].status === "fulfilled");
      const failedCount = ids.length - succeeded.length;
      if (succeeded.length > 0) {
        setResourceSelections((current) => {
          const next = new Set(current);
          succeeded.forEach((id) => next.delete(batchResourceKey("question", id)));
          return next;
        });
        await refreshResourceViews();
        toast.success("批量修改属性完成", `已更新 ${succeeded.length} 道题目`);
      }
      if (failedCount > 0) {
        toast.error("部分题目修改失败", `${failedCount} 道题目未能更新，仍保持选中`);
      }
      setBatchAttributeIds(null);
    } catch (error) {
      toast.error("批量修改属性失败", error instanceof Error ? error.message : undefined);
    } finally {
      setBatchWorking(false);
    }
  };

  const handleBatchAction = (action: string) => {
    switch (action) {
      case "attributes": {
        const refs = selectedResourceRefs();
        if (refs.length >= 2 && refs.every((ref) => ref.resourceType === "question")) {
          setBatchAttributeIds(refs.map((ref) => ref.resourceId));
        }
        break;
      }
      case "mergeQuestions":
        void openBatchQuestionMerge();
        break;
      case "share":
        void handleBatchShare();
        break;
      case "changeSubject": {
        const refs = selectedResourceRefs();
        if (refs.length) setSubjectTarget({ resourceType: refs[0].resourceType, resourceId: refs[0].resourceId,
          title: `批量切换 ${refs.length} 个已选资源的学科` });
        setBatchSubjectIds(refs.map((ref) => `${ref.resourceType}:${ref.resourceId}`));
        break;
      }
      case "delete":
        void handleBatchDelete();
        break;
      case "donate":
        void handlePrepareDonation();
        break;
      case "chapter":
        openBatchDirectoryPicker("chapter");
        break;
      case "knowledge":
        openBatchDirectoryPicker("knowledge");
        break;
      case "method":
        openBatchDirectoryPicker("method");
        break;
      case "folder":
        openCreateFolderFromSelection();
        break;
      case "basket": {
        const ids = selectedResourceRefs()
          .filter((ref) => ref.resourceType === "question")
          .map((ref) => ref.resourceId);
        if (ids.length === 0) {
          toast.warning("请先选择要加入资源篮的题目");
        } else {
          setBatchBasketQuestionIds(ids);
        }
        break;
      }
      case "folderAdd":
        openBatchFolderMove();
        break;
    }
  };

  const handleBatchDelete = async () => {
    const refs = selectedResourceRefs();
    if (refs.length === 0) return;
    if (!confirm(`确定要删除选中的 ${refs.length} 个资源吗？删除后可在回收站中撤销。`)) return;

    setBatchWorking(true);
    try {
      const results = await Promise.allSettled(refs.map(deleteBatchResource));
      const succeededKeys = new Set(
        refs
          .filter((_, index) => results[index].status === "fulfilled")
          .map((item) => batchResourceKey(item.resourceType, item.resourceId)),
      );
      const succeededRefs = refs.filter((item) =>
        succeededKeys.has(batchResourceKey(item.resourceType, item.resourceId)),
      );
      const failedCount = refs.length - succeededKeys.size;

      // 软删除保留专辑归属，撤销删除后文档回到原专辑；彻底删除时才由服务端清理引用。
      setResourceSelections((previous) => {
        const next = new Set(previous);
        succeededKeys.forEach((key) => next.delete(key));
        return next;
      });
      await refreshResourceViews();

      if (succeededKeys.size > 0) {
        toast.success("批量删除完成", `已移入回收站 ${succeededKeys.size} 个资源`);
      }
      if (failedCount > 0) {
        toast.error("部分资源删除失败", `${failedCount} 个资源未能删除，仍保持选中`);
      }
    } finally {
      setBatchWorking(false);
    }
  };

  const openBatchDirectoryPicker = (mode: LeftTab) => {
    if (!isTreeEnabled(mode) || !directoryScope) return;
    setBatchDirectoryIds([]);
    setBatchDirectoryMode(mode);
    const current = mode === "chapter" ? chapterTree : mode === "knowledge" ? knowledgeTree : methodTree;
    if (current) return;
    void loadQuestionDirectory(directoryScope, mode)
      .then((tree) => writeQuestionDirectory(directoryScope, mode, tree))
      .catch((error) => toast.error("目录加载失败", error instanceof Error ? error.message : undefined));
  };

  const handleApplyBatchDirectory = async () => {
    if (!batchDirectoryMode || batchDirectoryIds.length === 0) {
      toast.warning(batchDirectoryMode === "chapter" ? "请选择修改后的章节课" : batchDirectoryMode === "knowledge" ? "请选择要新增的知识点" : "请选择要新增的思想方法");
      return;
    }

    const refs = selectedResourceRefs();
    setBatchWorking(true);
    try {
      const results = await Promise.allSettled(refs.map(async (ref) => {
        const resource = await getBatchResource(ref);
        if (!resource) throw new Error(`资源不存在：${ref.resourceId}`);

        if (batchDirectoryMode === "chapter") {
          return updateBatchResource(ref, { chapterIds: [...batchDirectoryIds] });
        }
        if (batchDirectoryMode === "method") {
          const thoughtMethodIds = appendUniqueIds(resource.thoughtMethodIds || [], batchDirectoryIds);
          return updateBatchResource(ref, { thoughtMethodIds });
        }
        const knowledgePointIds = appendUniqueIds(resource.knowledgePointIds, batchDirectoryIds);
        return updateBatchResource(ref, { knowledgePointIds });
      }));

      const succeededCount = results.filter((result) => result.status === "fulfilled").length;
      const failedCount = results.length - succeededCount;
      await refreshResourceViews();

      if (succeededCount > 0) {
        if (batchDirectoryMode === "chapter") {
          toast.success("已统一修改章节课", `已更新 ${succeededCount} 个资源，原章节课关联已替换`);
        } else {
          toast.success(batchDirectoryMode === "knowledge" ? "已新增统一知识点" : "已新增统一思想方法", `已更新 ${succeededCount} 个资源，原有关联保持不变`);
        }
        setBatchDirectoryMode(null);
        setBatchDirectoryIds([]);
      }
      if (failedCount > 0) {
        toast.error("部分资源更新失败", `${failedCount} 个资源未能更新`);
      }
    } finally {
      setBatchWorking(false);
    }
  };


  const normalizeFolderResourceId = (
    resourceType: ResourceFolderType,
    resourceId: string,
  ): string => {
    if (resourceType === "examPaper") {
      const paper = allExamPapers.find((item) => item.id === resourceId);
      return paper?.isExtractCopy && paper.sourceResourceId ? paper.sourceResourceId : resourceId;
    }
    if (resourceType === "lecture") {
      const lecture = allLectures.find((item) => item.id === resourceId);
      return lecture?.isExtractCopy && lecture.sourceResourceId ? lecture.sourceResourceId : resourceId;
    }
    return resourceId;
  };

  const folderForResource = (resourceType: ResourceFolderType, resourceId: string) => {
    const normalizedId = normalizeFolderResourceId(resourceType, resourceId);
    return resourceFolders.find((folder) =>
      folder.resourceType === resourceType && folder.resourceIds.includes(normalizedId),
    ) || null;
  };

  const folderRefs = (folder: ResourceFolder): BatchResourceRef[] =>
    folder.resourceIds.map((resourceId) => ({
      resourceType: folder.resourceType,
      resourceId,
    }));

  const donationFolderRefs = (folder: ResourceFolder): BatchResourceRef[] =>
    folder.resourceIds.map((resourceId) => {
      const candidates = folder.resourceType === "examPaper"
        ? allExamPapers
        : folder.resourceType === "lecture"
          ? allLectures
          : [];
      const extractCopy = candidates
        .filter((item) => item.teacherId === teacher?.id && item.isExtractCopy && item.sourceResourceId === resourceId)
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];
      return {
        resourceType: folder.resourceType,
        resourceId: extractCopy?.id || resourceId,
      };
    });

  const openCreateFolderFromSelection = () => {
    const refs = selectedResourceRefs();
    if (refs.length < 2) {
      toast.warning("请至少选择两个文档后创建专辑");
      return;
    }
    const resourceTypes = new Set(refs.map((ref) => ref.resourceType));
    if (resourceTypes.size !== 1) {
      toast.warning("创建专辑时请选择同一资源库中的文档");
      return;
    }
    const resourceType = refs[0].resourceType;
    if (!isResourceFolderType(resourceType as MyResourceTab)) {
      toast.warning("专辑仅支持试卷库、讲义库和课件库");
      return;
    }
    const folderType = resourceType as ResourceFolderType;
    const resourceIds = Array.from(new Set(
      refs.map((ref) => normalizeFolderResourceId(folderType, ref.resourceId)),
    ));
    if (resourceIds.length < 2) {
      toast.warning("请至少选择两个不同文档后创建专辑");
      return;
    }
    setFolderCreateType(folderType);
    setFolderCreateResourceIds(resourceIds);
    setFolderName("");
  };

  const handleCreateFolder = async () => {
    if (!teacher || !folderCreateType) return;
    const nextName = folderName.trim();
    if (!nextName) {
      toast.warning("请输入专辑名称");
      return;
    }
    setFolderWorking(true);
    try {
      const created = await resourceFolderService.createFolder(
        teacher.id,
        schoolId,
        folderCreateType,
        nextName,
        folderCreateResourceIds,
      );
      if (activeTab === folderCreateType) await Promise.all([loadResourceFolders(), loadAll()]);
      setCollapsedFolderIds((current) => {
        const next = new Set(current);
        next.delete(created.id);
        return next;
      });
      setResourceSelections(new Set());
      setFolderCreateType(null);
      setFolderCreateResourceIds([]);
      setFolderName("");
      toast.success("专辑已创建", `已加入 ${created.resourceIds.length} 个文档`);
    } catch (error) {
      toast.error("创建专辑失败", error instanceof Error ? error.message : undefined);
    } finally {
      setFolderWorking(false);
    }
  };

  const handleRenameFolder = async (folder: ResourceFolder, name: string) => {
    try {
      await resourceFolderService.updateFolder(folder.id, { name });
      await Promise.all([loadResourceFolders(), loadAll()]);
      toast.success("专辑名称已更新");
    } catch (error) {
      toast.error("修改专辑名称失败", error instanceof Error ? error.message : undefined);
      throw error;
    }
  };

  const visibleFolders = resourceFolders.filter((folder) => visibleFolderFirstResourceIds.has(folder.id));

  const handleMoveFolder = async (folder: ResourceFolder, direction: number) => {
    const index = visibleFolders.findIndex((item) => item.id === folder.id);
    const other = visibleFolders[index + direction];
    if (!other || folderWorking) return;
    setFolderWorking(true);
    try {
      await resourceFolderService.swapFolders(folder.id, other.id);
      await Promise.all([loadResourceFolders(), loadAll()]);
    } catch (error) {
      toast.error("调整专辑顺序失败", error instanceof Error ? error.message : undefined);
    } finally {
      setFolderWorking(false);
    }
  };

  const handleDeleteFolder = async (folder: ResourceFolder) => {
    if (!confirm(`确定删除专辑“${folder.name}”吗？专辑内文档会保留。`)) return;
    try {
      await resourceFolderService.deleteFolder(folder.id);
      if (openedAlbum?.id === folder.id) setResourceView(null);
      await Promise.all([loadResourceFolders(), loadAll()]);
      setCollapsedFolderIds((current) => {
        const next = new Set(current);
        next.delete(folder.id);
        return next;
      });
      toast.success("专辑已删除", "文档已保留在资源库中");
    } catch (error) {
      toast.error("删除专辑失败", error instanceof Error ? error.message : undefined);
    }
  };

  const openFolderMove = (
    resourceType: ResourceFolderType,
    resourceId: string,
    resourceTitle: string,
  ) => {
    const normalizedId = normalizeFolderResourceId(resourceType, resourceId);
    const currentFolder = folderForResource(resourceType, normalizedId);
    setFolderMoveTarget({ resourceType, resourceIds: [normalizedId], resourceTitle });
    setFolderMoveId(currentFolder?.id || resourceFolders[0]?.id || "");
  };

  const openBatchFolderMove = () => {
    const refs = selectedResourceRefs();
    if (!isResourceFolderType(activeTab) || !refs.length || refs.some((ref) => ref.resourceType !== activeTab)) {
      toast.warning("请选择同一资源库中的文档");
      return;
    }
    if (!resourceFolders.length) {
      toast.warning("请先创建专辑");
      return;
    }
    const resourceIds = Array.from(new Set(refs.map((ref) => normalizeFolderResourceId(activeTab, ref.resourceId))));
    setFolderMoveTarget({ resourceType: activeTab, resourceIds, resourceTitle: `将选中的 ${resourceIds.length} 个文档加入专辑`, batch: true });
    setFolderMoveId(resourceFolders[0].id);
  };

  const handleApplyFolderMove = async () => {
    if (!folderMoveTarget || !folderMoveId) {
      toast.warning("请选择专辑");
      return;
    }
    setFolderWorking(true);
    try {
      await resourceFolderService.moveResources(folderMoveId, folderMoveTarget.resourceIds);
      if (folderMoveTarget.batch) setResourceSelections(new Set());
      await Promise.all([loadResourceFolders(), loadAll()]);
      setFolderMoveTarget(null);
      setFolderMoveId("");
      toast.success("文档已加入专辑");
    } catch (error) {
      toast.error("移动文档失败", error instanceof Error ? error.message : undefined);
    } finally {
      setFolderWorking(false);
    }
  };

  const handleRemoveResourceFromFolder = async (
    resourceType: ResourceFolderType,
    resourceId: string,
  ) => {
    const normalizedId = normalizeFolderResourceId(resourceType, resourceId);
    const folder = folderForResource(resourceType, normalizedId);
    if (!folder) return;
    try {
      await resourceFolderService.removeResource(folder.id, normalizedId);
      await Promise.all([loadResourceFolders(), loadAll()]);
      toast.success("文档已移出专辑");
    } catch (error) {
      toast.error("移出专辑失败", error instanceof Error ? error.message : undefined);
    }
  };

  const handleMoveFolderResource = async (
    resourceType: ResourceFolderType,
    resourceId: string,
    direction: -1 | 1,
  ) => {
    const normalizedId = normalizeFolderResourceId(resourceType, resourceId);
    const folder = folderForResource(resourceType, normalizedId);
    if (!folder) return;
    const orderedIds = [...folder.resourceIds].sort((left, right) =>
      (folderResourceDates[right] || "").localeCompare(folderResourceDates[left] || ""));
    const memberIds = folder.manualResourceOrder ? folder.resourceIds : orderedIds;
    const index = memberIds.indexOf(normalizedId);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= folder.resourceIds.length) return;
    const nextIds = [...memberIds];
    [nextIds[index], nextIds[targetIndex]] = [nextIds[targetIndex], nextIds[index]];
    try {
      await resourceFolderService.reorderResources(folder.id, nextIds);
      await loadAll();
    } catch (error) {
      toast.error("调整专辑内文档顺序失败", error instanceof Error ? error.message : undefined);
    }
  };

  const folderActionsFor = (
    resourceType: ResourceFolderType,
    resourceId: string,
    resourceTitle: string,
  ): ConfigurableResourceAction[] => {
    const normalizedId = normalizeFolderResourceId(resourceType, resourceId);
    const folder = folderForResource(resourceType, normalizedId);
    const index = folder?.resourceIds.indexOf(normalizedId) ?? -1;
    const actions: ConfigurableResourceAction[] = [{
      key: "folderMove",
      label: folder ? "移动到专辑" : "加入专辑",
      icon: <FolderPlus />,
      onClick: () => {
        if (resourceFolders.length === 0) {
          toast.warning("请先选择至少两个文档，通过批量操作创建专辑");
          return;
        }
        openFolderMove(resourceType, normalizedId, resourceTitle);
      },
      tone: "amber",
    }];
    if (folder) {
      actions.push({
        key: "folderRemove",
        label: "移出专辑",
        icon: <FolderMinus />,
        onClick: () => void handleRemoveResourceFromFolder(resourceType, normalizedId),
      });
      if (index > 0) {
        actions.push({
          key: "folderMoveUp",
          label: "在专辑内上移",
          icon: <ArrowUp />,
          onClick: () => void handleMoveFolderResource(resourceType, normalizedId, -1),
        });
      }
      if (index >= 0 && index < folder.resourceIds.length - 1) {
        actions.push({
          key: "folderMoveDown",
          label: "在专辑内下移",
          icon: <ArrowDown />,
          onClick: () => void handleMoveFolderResource(resourceType, normalizedId, 1),
        });
      }
    }
    return actions;
  };

  const saveCover = async (item: Material | Courseware | AnswerSheetLibraryItem, file?: File) => {
    const coverUrl = file ? (await uploadFile(file)).url : "";
    if ("sourceType" in item) {
      clearAnswerSheetCoverCache({ type: item.sourceType, id: item.sourceId, revisionId: item.answerSheetRevisionId });
      if (item.sourceType === "examPaper") {
        const updated = await examPaperService.updatePaper(item.sourceId, { answerSheetCoverUrl: coverUrl });
        setExamPapers((current) => current.map((entry) => entry.id === updated.id ? updated : entry));
        setAllExamPapers((current) => current.map((entry) => entry.id === updated.id ? updated : entry));
      } else {
        const updated = await lectureService.updateLecture(item.sourceId, { answerSheetCoverUrl: coverUrl });
        setLectures((current) => current.map((entry) => entry.id === updated.id ? updated : entry));
        setAllLectures((current) => current.map((entry) => entry.id === updated.id ? updated : entry));
      }
    } else if (activeTab === "material") {
      const updated = await materialService.updateMaterial(item.id, { coverUrl });
      setMaterials((current) => current.map((entry) => entry.id === updated.id ? updated : entry));
    } else {
      const updated = await coursewareService.updateCourseware(item.id, { coverUrl });
      setCoursewares((current) => current.map((entry) => entry.id === updated.id ? updated : entry));
    }
  };

  const renderAlbumHeader = (
    folder: ResourceFolder,
    options: { collapsed: boolean; visibleCount: number; onToggle: () => void; canMoveUp: boolean; canMoveDown: boolean },
  ) => (
    <ResourceFolderHeader
      folder={folder}
      collapsed={options.collapsed}
      visibleCount={options.visibleCount}
      onToggle={options.onToggle}
      onRename={(name) => handleRenameFolder(folder, name)}
      onMoveUp={() => void handleMoveFolder(folder, -1)}
      onMoveDown={() => void handleMoveFolder(folder, 1)}
      canMoveUp={options.canMoveUp}
      canMoveDown={options.canMoveDown}
      onShare={() => void handleBatchShare(folderRefs(folder))}
      onDonate={() => void handlePrepareDonation(donationFolderRefs(folder), folder.id)}
      onDelete={() => void handleDeleteFolder(folder)}
    />
  );

  const renderPagedAlbum = (folder: ResourceFolder) => {
    const index = visibleFolders.findIndex((item) => item.id === folder.id);
    return (
      <section key={folder.id} aria-label={`专辑列表项：${folder.name}`} className={cn("space-y-2", cardMode && "col-span-full")}>
        {renderAlbumHeader(folder, {
          collapsed: true,
          visibleCount: albumTotals[folder.id] ?? folder.resourceIds.length,
          onToggle: () => { setResourceView(folder); },
          canMoveUp: !folderWorking && index > 0,
          canMoveDown: !folderWorking && index >= 0 && index < visibleFolders.length - 1,
        })}
      </section>
    );
  };

  const renderFolderedResource = (
    resourceType: ResourceFolderType,
    resourceId: string,
    node: React.ReactNode,
  ) => {
    if (!legacyAlbumGrouping || activeAlbum) return node;
    const normalizedId = normalizeFolderResourceId(resourceType, resourceId);
    const folder = folderForResource(resourceType, normalizedId);
    if (!folder) return node;
    const isFirstVisible = visibleFolderFirstResourceIds.get(folder.id) === normalizedId;
    const collapsed = collapsedFolderIds.has(folder.id);
    const visibleIds = new Set(baseResourceListData.map((item) => item.id));
    const visibleCount = folder.resourceIds.filter((id) => visibleIds.has(id)).length;

    return (
      <div key={`${folder.id}:${normalizedId}`} className={cn("space-y-2", cardMode && "col-span-full")}>
        {isFirstVisible && renderAlbumHeader(folder, {
          collapsed,
          visibleCount,
          onToggle: () => setCollapsedFolderIds((current) => {
            const next = new Set(current);
            if (next.has(folder.id)) next.delete(folder.id);
            else next.add(folder.id);
            return next;
          }),
          canMoveUp: !folderWorking && visibleFolders.findIndex((item) => item.id === folder.id) > 0,
          canMoveDown: !folderWorking && visibleFolders.findIndex((item) => item.id === folder.id) < visibleFolders.length - 1,
        })}
        {!collapsed && (
          <div className="ml-5 border-l-2 border-amber-100 pl-3">
            {node}
          </div>
        )}
      </div>
    );
  };

  return (
    <div>
      <PageHeader
        title="我的资源"
        description="统一管理我的题库、试卷库、讲义库、课件库、素材库、题卡库、导图库"
        titleAction={(
          <Button variant="outline" size="sm" onClick={() => setResourceStudentPickerOpen(true)}>
            <Users className="w-3.5 h-3.5" />
            {selectedResourceStudentIds.length
              ? (resourceStudents.filter((item) => selectedResourceStudentIds.includes(item.id))
                .map((item) => item.name).slice(0, 2).join("、")
                + (selectedResourceStudentIds.length > 2 ? `等 ${selectedResourceStudentIds.length} 人` : ""))
              : "选择学生"}
            {selectedResourceStudentIds.length > 0 && <span>({selectedResourceStudentIds.length}人)</span>}
          </Button>
        )}
        action={<Button variant="outline" size="sm" onClick={() => setShowSubjectClassification(true)}><Tags className="w-3.5 h-3.5" />学科归类</Button>}
        icon={<Library className="w-5 h-5" />}
      />

      <ResourceStudentPickerModal
        open={resourceStudentPickerOpen}
        onClose={() => setResourceStudentPickerOpen(false)}
        selectedStudentIds={selectedResourceStudentIds}
        onChange={setSelectedResourceStudentIds}
        teacherId={teacher?.id || ""}
        schoolId={teacher?.schoolId || null}
        teachingGrades={teacher?.affiliations?.find((item) => item.id === teacher.currentAffiliationId)?.teachingGrades
          || teacher?.teachingGrades || []}
        onStudentsLoaded={handleResourceStudentsLoaded}
      />

      {/* Tab 切换 */}
      <div className="mb-4 border-b border-ink-200">
        <div className="flex items-center justify-between">
          <div className="flex gap-1">
            {tabConfig.filter((t) => t.key !== "basket").map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    "px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px flex items-center gap-2",
                    active
                      ? "text-gold-600 border-gold-500"
                      : "text-ink-500 border-transparent hover:text-ink-700 hover:border-ink-300",
                  )}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1 pb-px">
            {(() => {
              const basketTab = tabConfig.find((t) => t.key === "basket")!;
              const Icon = basketTab.icon;
              const active = activeTab === "basket";
              return (
                <button
                  onClick={() => setActiveTab("basket")}
                  className={cn(
                    "px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px flex items-center gap-2",
                    active
                      ? "text-gold-600 border-gold-500"
                      : "text-ink-500 border-transparent hover:text-ink-700 hover:border-ink-300",
                  )}
                >
                  <Icon className="w-4 h-4" />
                  {basketTab.label}
                </button>
              );
            })()}
          </div>
        </div>
      </div>

      {activeTab !== "question" && (
        <div className="mb-3 text-sm text-ink-500">{currentTab.description}</div>
      )}

      {/* 题库 Tab：渲染完整的题库管理/使用页面 */}
      {activeTab === "question" ? (
        <Suspense fallback={<div className="flex justify-center py-8"><Spinner size={24} /></div>}>
        <QuestionBankPage
          studentIds={selectedResourceStudentIds}
          resourceStudents={resourceStudents}
          onStudentIdsChange={setSelectedResourceStudentIds}
          hideStudentPicker
          selectedQuestionIds={new Set(
            [...resourceSelections]
              .filter((key) => key.startsWith("question:"))
              .map((key) => key.slice("question:".length)),
          )}
          donatedQuestionIds={new Set(
            teacherDonations
              .filter((record) => record.resourceType === "question")
              .map((record) => record.sourceResourceId),
          )}
          onToggleSelection={(question) => {
            if (question.platformSourceDonationIds?.length) {
              setPlatformCopyQuestionIds((previous) => new Set(previous).add(question.id));
            }
            toggleResourceSelection("question", question.id);
          }}
          onQuestionDeleted={(questionId) => {
            setResourceSelections((previous) => {
              const next = new Set(previous);
              next.delete(batchResourceKey("question", questionId));
              return next;
            });
          }}
          refreshToken={resourceRefreshToken}
        />
        </Suspense>
      ) : activeTab === "board" ? (
        <Suspense fallback={<div className="flex justify-center py-8"><Spinner size={24} /></div>}>
          <BoardLibrary />
        </Suspense>
      ) : activeTab === "basket" ? (
        <div className="grid grid-cols-12 gap-4">
          {/* 左侧：资源篮列表 */}
          <div className="col-span-3">
            <Card className="p-3 sticky top-4 h-fit">
              <div className="flex items-center justify-between mb-3">
                <div className="font-serif font-semibold text-sm text-ink-800 flex items-center gap-1.5">
                  <ShoppingCart className="w-4 h-4" />
                  我的资源篮
                </div>
                <button
                  onClick={() => setCreatingBasket(true)}
                  className="p-1 rounded hover:bg-gold-50 text-gold-600"
                  title="新建资源篮"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              {baskets.length === 0 ? (
                <div className="py-6 text-center text-xs text-ink-400">
                  暂无资源篮，点击右上角 + 创建
                </div>
              ) : (
                <div className="space-y-1">
                  {baskets.map((b) => (
                    <div
                      key={b.id}
                      className={cn(
                        "p-2.5 rounded-md cursor-pointer transition-all flex items-start justify-between",
                        selectedBasketId === b.id
                          ? "bg-gold-50 border border-gold-200"
                          : "hover:bg-mist",
                      )}
                      onClick={() => setSelectedBasketId(b.id)}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-sm text-ink-800 truncate">
                          {b.name}
                          {b.isDefault && <span className="ml-1 text-[10px] text-gold-600">默认</span>}
                        </div>
                        <div className="text-xs text-ink-400 mt-0.5">
                          {b.questionIds.length} 题 · {b.materialIds.length} 素材
                        </div>
                        <div className="text-[11px] leading-4 text-ink-400 mt-0.5 break-words">
                          {basketAudienceLabel(b, audienceClasses, audienceStudents)}
                        </div>
                      </div>
                      <div className="flex flex-col items-end self-stretch gap-1 ml-2">
                        <div className="flex items-center gap-0.5">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSetDefaultBasket(b.id);
                            }}
                            className={cn(
                              "p-1 rounded transition-colors",
                              b.isDefault
                                ? "text-gold-500 bg-gold-50"
                                : "text-ink-300 hover:text-gold-500 hover:bg-gold-50",
                            )}
                            title={b.isDefault ? "当前为默认资源篮" : "设为默认资源篮"}
                          >
                            <Star className="w-3 h-3" fill={b.isDefault ? "currentColor" : "none"} />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSubjectTarget({ resourceType: "basket", resourceId: b.id, title: b.name,
                                subject: b.subject, subjectReviewRequired: b.subjectReviewRequired });
                            }}
                            className="p-1 rounded text-ink-300 hover:bg-teal-50 hover:text-teal-600"
                            title="选择学科"
                            aria-label={`选择学科：${b.name}`}
                          ><Tags className="w-3 h-3" /></button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteBasket(b.id, b.name);
                            }}
                            className="p-1 rounded text-ink-300 hover:text-red-500 hover:bg-red-50"
                            title="删除"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openBasketAudienceEditor(b);
                          }}
                          className="mt-auto inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] leading-4 text-ink-400 transition-colors hover:bg-gold-50 hover:text-gold-600"
                        >
                          <Pencil className="w-3 h-3" />
                          调整适用对象
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* 右侧：资源篮内容 */}
          <div className="col-span-9">
            {!selectedBasketId ? (
              <EmptyState
                icon={<ShoppingCart className="w-12 h-12 text-ink-200" />}
                title="选择一个资源篮"
                description="点击左侧资源篮查看其中的题目和素材"
              />
            ) : (
              <div>
                {/* 顶部操作栏 */}
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div className="text-sm min-w-0">
                    <div>
                      <span className="font-medium text-ink-800">{selectedBasket?.name}</span>
                      <span className="text-ink-400 ml-2">
                        共 {basketQuestions.length} 题 · {basketMaterials.length} 素材
                      </span>
                    </div>
                    <div className={cn(
                      "mt-1 flex items-center gap-1.5 text-xs",
                      basketAudienceStudentIds.length > 0 ? "text-ink-500" : "text-amber-600",
                    )}>
                      <Users className="w-3.5 h-3.5" />
                      {selectedBasket
                        ? basketAudienceLabel(selectedBasket, audienceClasses, audienceStudents)
                        : "尚未选择使用对象"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap justify-end">
                    <Button variant="outline" onClick={handleGenerateLecture} disabled={selectedQuestionIds.size === 0 && selectedMaterialIds.size === 0}>
                      <FileText className="w-4 h-4" />
                      生成讲义
                    </Button>
                    <Button variant="gold" onClick={handleGenerateExamPaper} disabled={selectedQuestionIds.size === 0}>
                      <FileSpreadsheet className="w-4 h-4" />
                      生成试卷
                    </Button>
                  </div>
                </div>

                {/* 题目列表 */}
                {basketQuestions.length > 0 && (
                  <Card className="p-3 mb-4">
                    <div className="flex items-center justify-between gap-3 mb-3 pb-2 border-b border-ink-100">
                      <div className="flex items-center gap-3 flex-wrap min-w-0">
                        <div className="text-sm font-medium text-ink-700 flex items-center gap-1.5 whitespace-nowrap">
                          <FileQuestion className="w-4 h-4" />
                          题目（{visibleBasketQuestions.length === basketQuestions.length
                            ? basketQuestions.length
                            : `${visibleBasketQuestions.length}/${basketQuestions.length}`}）
                        </div>
                        <fieldset
                          className="flex items-center gap-x-3 gap-y-1 flex-wrap"
                          aria-label="按题型筛选资源篮题目"
                        >
                          {questionTypeOptions.map((option) => (
                            <label
                              key={option.value}
                              className="inline-flex items-center gap-1.5 text-xs text-ink-600 cursor-pointer select-none"
                            >
                              <input
                                type="checkbox"
                                checked={!excludedBasketQuestionTypes.has(option.value)}
                                onChange={() => toggleBasketQuestionType(option.value)}
                                className="w-3.5 h-3.5 rounded border-ink-300 text-gold-500 focus:ring-gold-500"
                              />
                              {option.label}
                            </label>
                          ))}
                        </fieldset>
                        <span className="h-5 w-px bg-ink-200" aria-hidden="true" />
                        <fieldset className="flex items-center gap-x-3 gap-y-1 flex-wrap" aria-label="选择掌握情况">
                          {([
                            { key: "chapter", label: "章节课" },
                            { key: "knowledge", label: "知识点" },
                            { key: "method", label: "方法" },
                          ] as const).map(({ key, label }) => (
                            <label key={key} className="inline-flex items-center gap-1.5 text-xs text-ink-600 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={basketMasteryVisible[key]}
                                onChange={(event) => setBasketMasteryVisible((current) => ({
                                  ...current, [key]: event.target.checked,
                                }))}
                                className="w-3.5 h-3.5 rounded border-ink-300 text-gold-500 focus:ring-gold-500"
                              />
                              {label}
                            </label>
                          ))}
                        </fieldset>
                      </div>
                      <button
                        onClick={selectAllQuestions}
                        disabled={visibleBasketQuestions.length === 0}
                        className="text-xs text-ink-500 hover:text-gold-600 disabled:text-ink-300 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        {allVisibleQuestionsSelected ? "取消全选" : `全选 (${visibleBasketQuestions.length})`}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2" data-testid="basket-question-list">
                      {visibleBasketQuestions.map((q) => {
                        const usageRecords = answerRecordsByQuestion.get(q.id) || [];
                        const usedByAudience = usageRecords.length > 0;
                        const usageDates = usageDateLabels(usageRecords);
                        const expanded = expandedBasketQuestionIds.has(q.id);
                        return (
                          <div
                            key={q.id}
                            className={cn(
                              "p-3 rounded-md border transition-all flex items-start gap-2",
                              usedByAudience
                                ? "border-red-300 bg-red-50/40"
                                : selectedQuestionIds.has(q.id)
                                  ? "border-gold-300 bg-gold-50/50"
                                  : "border-ink-100 hover:border-ink-200",
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={selectedQuestionIds.has(q.id)}
                              onChange={() => toggleQuestionSelection(q.id)}
                              aria-label={`选择题目：${q.stem}`}
                              className="mt-1 h-4 w-4 flex-shrink-0 rounded border-ink-300 text-gold-500 focus:ring-gold-500"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1 flex-wrap">
                                <span className="tag-gold">{getQuestionTypeLabel(q.type)}</span>
                                <span className="text-xs text-ink-400">难度：{difficultyLabel[q.difficulty]}</span>
                                {usedByAudience && (
                                  <span className="text-xs font-medium text-red-600">所选学生已使用</span>
                                )}
                              </div>
                              <div
                                role="button"
                                tabIndex={0}
                                aria-expanded={expanded}
                                title="查看完整答案、解析、总结和板书"
                                className="group cursor-pointer rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-400/50"
                                onClick={() => toggleBasketQuestionExpanded(q.id)}
                                onKeyDown={(event) => {
                                  if (event.key === "Enter" || event.key === " ") {
                                    event.preventDefault();
                                    toggleBasketQuestionExpanded(q.id);
                                  }
                                }}
                              >
                                <div className="flex items-start gap-2">
                                  <div className="flex-1 min-w-0">
                                    <MathHtml geographyLabels={q.subject?.trim() === "地理"} geographyChoiceGroup={isGeographyChoiceGroup(q.stem, q.type, q.subject)} className="whitespace-pre-wrap text-sm text-ink-800">{q.stem}</MathHtml>
                                    {q.options && q.options.length > 0 && (
                                      <div
                                        data-testid={`basket-question-options-${q.id}`}
                                        className={cn(
                                          "mt-2 grid gap-x-4 gap-y-1.5 text-sm text-ink-700",
                                          getQuestionOptionGridColumns(q.options),
                                        )}
                                      >
                                        {q.options.map((option, index) => (
                                          <div key={`${q.id}-option-${index}`} className="flex items-start gap-1">
                                            <span className="font-mono font-semibold text-ink-500 flex-shrink-0">
                                              {String.fromCharCode(65 + index)}.
                                            </span>
                                            <MathHtml className="min-w-0 break-all">{option}</MathHtml>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                  {expanded ? (
                                    <ChevronDown className="w-4 h-4 mt-0.5 flex-shrink-0 text-gold-600" />
                                  ) : (
                                    <ChevronRight className="w-4 h-4 mt-0.5 flex-shrink-0 text-ink-400 group-hover:text-gold-600" />
                                  )}
                                </div>
                              </div>

                              {expanded && (
                                <div className="mt-3 grid gap-3 rounded-md border border-ink-100 bg-paper/70 p-3">
                                  <div>
                                    <div className="text-xs font-medium text-ink-500 mb-1">答案</div>
                                    <MathHtml className="question-answer-content text-sm text-ink-800">{alignGeographyQuestionAnswer(q.stem, q.answer || "暂无答案", q.type, q.subject)}</MathHtml>
                                  </div>
                                  <div>
                                    <div className="text-xs font-medium text-ink-500 mb-1">解析</div>
                                    <MathHtml className="text-sm text-ink-800">{alignGeographyQuestionAnswer(q.stem, q.analysis || "暂无解析", q.type, q.subject)}</MathHtml>
                                  </div>
                                  <div>
                                    <div className="text-xs font-medium text-ink-500 mb-1">总结</div>
                                    <MathHtml className="text-sm text-ink-800">{q.summary || "暂无总结"}</MathHtml>
                                  </div>
                                  <QuestionSupplementaryDetails
                                    board={q.board}
                                    boardImages={q.boardImages}
                                    links={q.links}
                                    explanationVideo={q.explanationVideo}
                                    compact
                                  />
                                </div>
                              )}

                              {usedByAudience && (
                                <div className="mt-2 rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700">
                                  使用时间：{usageDates.slice(0, 3).join("、")}
                                  {usageDates.length > 3 && ` 等 ${usageDates.length} 天`}
                                  <span className="ml-2 text-red-500">共 {usageRecords.length} 条记录</span>
                                </div>
                              )}

                              {basketMasteryVisible.chapter && q.chapterIds.length > 0 && (
                                <BasketDirectoryMastery
                                  label="章节课"
                                  ids={q.chapterIds}
                                  names={basketChapterNames}
                                  progress={basketChapterProgressMap}
                                  audienceStudentCount={basketAudienceStudentIds.length}
                                  loading={basketDirectoryLoading.chapter}
                                />
                              )}
                              {basketMasteryVisible.knowledge && isTreeEnabled("knowledge") && q.knowledgePointIds.length > 0 && (
                                <div className="mt-2 pt-2 border-t border-ink-100/80">
                                  <div className="text-[11px] text-ink-400 mb-1.5">知识点掌握情况</div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {q.knowledgePointIds.map((knowledgePointId) => {
                                      const mastery = basketMasteryMap.get(knowledgePointId);
                                      const presentation = mastery
                                        ? masteryPresentation[mastery.masteryLevel]
                                        : null;
                                      return (
                                        <span
                                          key={knowledgePointId}
                                          className={cn(
                                            "inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px]",
                                            basketAudienceStudentIds.length === 0 || basketInsightsLoading
                                              ? "border-ink-100 bg-mist text-ink-500"
                                              : presentation?.className || "border-ink-100 bg-mist text-ink-500",
                                          )}
                                        >
                                          <span>{knowledgeNameMap.get(knowledgePointId) || mastery?.knowledgePointName || "未命名知识点"}</span>
                                          <span className="font-medium">
                                            {basketAudienceStudentIds.length === 0
                                              ? "未选择对象"
                                              : basketInsightsLoading
                                                ? "统计中"
                                                : mastery
                                                  ? `${presentation?.label}${mastery.totalAttempts > 0 ? ` ${Math.round(mastery.correctRate * 100)}%` : ""}`
                                                  : "暂无数据"}
                                          </span>
                                        </span>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                              {basketMasteryVisible.method && (q.thoughtMethodIds?.length || 0) > 0 && (
                                <BasketDirectoryMastery
                                  label="方法"
                                  ids={q.thoughtMethodIds || []}
                                  names={basketMethodNames}
                                  progress={basketMethodProgressMap}
                                  audienceStudentCount={basketAudienceStudentIds.length}
                                  loading={basketDirectoryLoading.method}
                                />
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => setSubjectTarget({ resourceType: "question", resourceId: q.id, title: q.stem,
                                subject: q.subject, subjectReviewRequired: q.subjectReviewRequired })}
                              className="p-1 rounded text-ink-300 hover:text-teal-600 hover:bg-teal-50 flex-shrink-0"
                              title="选择学科"
                              aria-label="选择题目学科"
                            ><Tags className="w-4 h-4" /></button>
                            <button
                              type="button"
                              onClick={() => void openBasketResourceEditor("question", q)}
                              className="p-1 rounded text-ink-300 hover:text-gold-600 hover:bg-gold-50 flex-shrink-0"
                              title="编辑属性"
                              aria-label="编辑题目属性"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveBasketQuestion(q.id)}
                              className="p-1 rounded text-ink-300 hover:text-red-500 hover:bg-red-50 flex-shrink-0"
                              title="从资源篮移除"
                              aria-label="从资源篮移除题目"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                      {visibleBasketQuestions.length === 0 && (
                        <div className="py-8 text-center text-sm text-ink-400">
                          当前题型筛选下没有题目
                        </div>
                      )}
                    </div>
                  </Card>
                )}

                {/* 素材列表 */}
                {basketMaterials.length > 0 && (
                  <Card className="p-3">
                    <div className="flex items-center justify-between mb-3 pb-2 border-b border-ink-100">
                      <div className="text-sm font-medium text-ink-700 flex items-center gap-1.5">
                        <FileBox className="w-4 h-4" />
                        素材（{basketMaterials.length}）
                      </div>
                      <button
                        onClick={selectAllMaterials}
                        className="text-xs text-ink-500 hover:text-gold-600"
                      >
                        {selectedMaterialIds.size === basketMaterials.length ? "取消全选" : `全选 (${basketMaterials.length})`}
                      </button>
                    </div>
                    <div className="space-y-2">
                      {basketMaterials.map((material) => (
                        <BasketMaterialListItem
                          key={material.id}
                          material={material}
                          selected={selectedMaterialIds.has(material.id)}
                          onToggleSelection={() => toggleMaterialSelection(material.id)}
                          onEdit={() => void openBasketResourceEditor("material", material)}
                          onRemove={() => handleRemoveBasketMaterial(material.id)}
                        />
                      ))}
                    </div>
                  </Card>
                )}

                {basketQuestions.length === 0 && basketMaterials.length === 0 && (
                  <EmptyState
                    icon={<FileText className="w-10 h-10 text-ink-200" />}
                    title="资源篮为空"
                    description="从题库或素材库添加资源到此处"
                  />
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
      <ResizableSidebarLayout
        storageKey="inteschool.my-resources.directory-width"
        defaultWidth={300}
        separatorLabel={activeTab === "answerSheet"
          ? "调整我的资源章节课目录宽度"
          : "调整我的资源章节课与知识点目录宽度"}
        sidebar={(
          <Card className="p-3 sticky top-4">
            <div className={cn(
              "flex gap-1 mb-3 p-1 bg-mist rounded-md",
              activeTab === "answerSheet" && "hidden",
            )}>
              {isTreeEnabled("chapter") && <button
                onClick={() => setLeftTab("chapter")}
                aria-label="章节" title="章节课"
                className={cn(
                  "flex-1 px-3 py-1.5 rounded text-sm font-medium transition-colors flex items-center justify-center gap-1.5",
                  leftTab === "chapter" ? "bg-paper text-gold-600 shadow-sm" : "text-ink-500 hover:text-ink-700",
                )}
              >
                <span className="relative inline-flex">
                  <BookOpen className="w-3.5 h-3.5" />
                  {checkedChapters.length > 0 && (
                    <span
                      className="absolute -bottom-1.5 -right-1.5 inline-flex h-3 w-3 items-center justify-center rounded-full bg-emerald-500 text-white ring-1 ring-paper"
                      aria-label="章节课目录已有勾选"
                    >
                      <Check className="h-2.5 w-2.5" strokeWidth={3} />
                    </span>
                  )}
                </span>
                章节
              </button>}
              {isTreeEnabled("knowledge") && activeTab !== "answerSheet" && <button
                onClick={() => setLeftTab("knowledge")}
                aria-label="知识" title="知识点"
                className={cn(
                  "flex-1 px-3 py-1.5 rounded text-sm font-medium transition-colors flex items-center justify-center gap-1.5",
                  leftTab === "knowledge" ? "bg-paper text-gold-600 shadow-sm" : "text-ink-500 hover:text-ink-700",
                )}
              >
                <span className="relative inline-flex">
                  <Lightbulb className="w-3.5 h-3.5" />
                  {checkedKnowledge.length > 0 && (
                    <span
                      className="absolute -bottom-1.5 -right-1.5 inline-flex h-3 w-3 items-center justify-center rounded-full bg-emerald-500 text-white ring-1 ring-paper"
                      aria-label="知识点目录已有勾选"
                    >
                      <Check className="h-2.5 w-2.5" strokeWidth={3} />
                    </span>
                  )}
                </span>
                知识
              </button>}
              {isTreeEnabled("method") && activeTab !== "answerSheet" && <button
                onClick={() => setLeftTab("method")}
                aria-label="思想" title="思想方法"
                className={cn(
                  "flex-1 px-2 py-1.5 rounded text-sm font-medium transition-colors flex items-center justify-center gap-1.5",
                  leftTab === "method" ? "bg-paper text-gold-600 shadow-sm" : "text-ink-500 hover:text-ink-700",
                )}
              >
                <Lightbulb className="w-3.5 h-3.5" />
                思想
              </button>}
              {isTreeEnabled("error") && activeTab !== "answerSheet" && <button
                onClick={() => setLeftTab("error")}
                aria-label="错因库"
                className={cn(
                  "flex-1 px-2 py-1.5 rounded text-sm font-medium transition-colors",
                  leftTab === "error" ? "bg-paper text-gold-600 shadow-sm" : "text-ink-500 hover:text-ink-700",
                )}
              >
                错因库
              </button>}
            </div>
            {(activeTab === "answerSheet" && !isTreeEnabled("chapter")) || enabledTreeKinds.length === 0 ? null : (directoryLeftTab === "chapter" ? displayedChapterTree : directoryLeftTab === "knowledge" ? displayedKnowledgeTree : directoryLeftTab === "method" ? displayedMethodTree : displayedErrorTree) ? (
              directoryLeftTab === "chapter" ? (
                <SearchableTree
                  data={displayedChapterTree!}
                  title="章节课目录"
                  showTitle={activeTab === "answerSheet"}
                  accent="gold"
                  checkable
                  checkedIds={checkedChapters}
                  onCheck={setCheckedChapters}
                  searchPlaceholder="搜索章节..."
                  showLogicSelector
                  logic={chapterLogic}
                  onLogicChange={setChapterLogic}
                  onReset={resetDirectorySelections}
                />
              ) : directoryLeftTab === "knowledge" ? (
                <SearchableTree
                  data={displayedKnowledgeTree!}
                  title="知识点目录"
                  showTitle={false}
                  accent="teal"
                  checkable
                  checkedIds={checkedKnowledge}
                  onCheck={setCheckedKnowledge}
                  searchPlaceholder="搜索知识点..."
                  showLogicSelector
                  logic={knowledgeLogic}
                  onLogicChange={setKnowledgeLogic}
                  onReset={resetDirectorySelections}
                />
              ) : directoryLeftTab === "error" ? (
                <SearchableTree
                  data={displayedErrorTree!}
                  title="错因库"
                  showTitle={false}
                  accent="teal"
                  checkable
                  checkedIds={checkedErrors}
                  onCheck={setCheckedErrors}
                  searchPlaceholder="搜索错因..."
                  showLogicSelector
                  logic={errorLogic}
                  onLogicChange={setErrorLogic}
                  onReset={resetDirectorySelections}
                />
              ) : (
                <SearchableTree
                  data={displayedMethodTree!}
                  title="思想方法目录"
                  showTitle={false}
                  accent="teal"
                  checkable
                  checkedIds={checkedMethods}
                  onCheck={setCheckedMethods}
                  searchPlaceholder="搜索思想方法..."
                  showLogicSelector
                  logic={methodLogic}
                  onLogicChange={setMethodLogic}
                  onReset={resetDirectorySelections}
                />
              )
            ) : (activeTab === "answerSheet" && !isTreeEnabled("chapter")) || enabledTreeKinds.length === 0 ? (
              <p className="py-6 text-center text-sm text-ink-500">当前未启用可用的目录筛选</p>
            ) : (
              directoryError ? (
                <div role="alert" className="py-6 text-center text-sm text-ink-500">
                  {directoryError}
                  <button type="button" className="ml-2 underline" onClick={() => setDirectoryRetry((value) => value + 1)}>重试</button>
                </div>
              ) : (
                <div role="status" className="flex items-center justify-center py-10">
                  <Spinner size={20} />
                  <span className="sr-only">正在加载目录</span>
                </div>
              )
            )}
          </Card>
        )}
      >
        {/* 右侧：资源列表 */}
        <div>
          {/* 搜索与排序 */}
          <div className="flex items-center gap-3 mb-4 flex-wrap">
            <div className="relative flex-1 max-w-md min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-400" />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder={activeTab === "answerSheet" ? "搜索答题卡..." : "搜索资源..."}
                className="w-full pl-9 pr-3 py-2 text-sm border border-ink-200 rounded-md bg-paper focus:outline-none focus:ring-2 focus:ring-gold-400/40 focus:border-gold-400"
              />
            </div>
            <div className="ml-auto flex items-center gap-2">
              {activeTab === "examPaper" && (
                <>
                  <Button variant="gold" size="sm" onClick={() => void handleCreateBlankExamPaper()}>
                    <Plus className="w-3.5 h-3.5" />
                    出试卷
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => openPage("/upload?type=examPaper")}>
                    <Upload className="w-3.5 h-3.5" />
                    上传试卷
                  </Button>
                </>
              )}
              {activeTab === "lecture" && (
                <>
                  <Button variant="gold" size="sm" onClick={handleCreateBlankLecture}>
                    <Plus className="w-3.5 h-3.5" />
                    编讲义
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => openPage("/upload?type=lecture")}>
                    <Upload className="w-3.5 h-3.5" />
                    上传讲义
                  </Button>
                </>
              )}
              {activeTab === "courseware" && (
                <>
                  <Button variant="gold" size="sm" onClick={handleCreateBlankCourseware}>
                    <Plus className="w-3.5 h-3.5" />
                    做课件
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => openPage("/upload?type=courseware")}>
                    <Upload className="w-3.5 h-3.5" />
                    上传课件
                  </Button>
                </>
              )}
              {activeTab === "material" && (
                <>
                  {isMathSubjectTeacher(teacher) && (
                    <Button variant="gold" size="sm" onClick={() => navigate("/math-lab")}>
                      <Plus className="w-3.5 h-3.5" />数学实验
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={() => openPage("/upload?type=material")}>
                    <Upload className="w-3.5 h-3.5" />上传素材
                  </Button>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap w-full">
              {(activeTab === "examPaper" || activeTab === "lecture" || activeTab === "answerSheet") && (
                <FilterSelect
                  label="文档类别"
                  value={showRecycleBin ? RECYCLE_BIN_FILTER_VALUE : selectedDocumentCategory}
                  options={documentCategoryFilterOptions}
                  onChange={(value) => {
                    if (value === RECYCLE_BIN_FILTER_VALUE) {
                      setShowRecycleBin(true);
                      setSelectedDocumentCategory("");
                      return;
                    }
                    setShowRecycleBin(false);
                    setSelectedDocumentCategory(value as DocumentCategory | "");
                  }}
                />
              )}
              {activeTab === "examPaper" && (
                <FilterSelect
                  label="试卷类型"
                  value={selectedExamPaperTypeId}
                  options={examPaperTypeOptions}
                  onChange={setSelectedExamPaperTypeId}
                />
              )}
              {activeTab === "lecture" && (
                <FilterSelect
                  label="讲义类型"
                  value={selectedLectureTypeId}
                  options={lectureTypeOptions}
                  onChange={setSelectedLectureTypeId}
                />
              )}
              {activeTab === "courseware" && (
                <FilterSelect
                  label="课件类型"
                  value={showRecycleBin ? RECYCLE_BIN_FILTER_VALUE : selectedCoursewareType}
                  options={coursewareTypeFilterOptions}
                  onChange={(value) => {
                    if (value === RECYCLE_BIN_FILTER_VALUE) {
                      setShowRecycleBin(true);
                      setSelectedCoursewareType("");
                      return;
                    }
                    setShowRecycleBin(false);
                    setSelectedCoursewareType(value as CoursewareType | "");
                  }}
                />
              )}
              {activeTab === "material" && (
                <FilterSelect
                  label="素材类型"
                  value={showRecycleBin ? RECYCLE_BIN_FILTER_VALUE : selectedMaterialType}
                  options={materialTypeFilterOptions}
                  onChange={(value) => {
                    if (value === RECYCLE_BIN_FILTER_VALUE) {
                      setShowRecycleBin(true);
                      setSelectedMaterialType("");
                      return;
                    }
                    setShowRecycleBin(false);
                    setSelectedMaterialType(value as MaterialType | "");
                  }}
                />
              )}
              <FilterSelect
                label="年级"
                value={selectedGrade}
                options={gradeOptions}
                onChange={setSelectedGrade}
              />
              <FilterSelect
                label="学年"
                value={selectedYear}
                options={schoolYearOptions}
                onChange={setSelectedYear}
              />
              <FilterSelect
                label="学期"
                value={selectedSemester}
                options={semesterOptions}
                onChange={setSelectedSemester}
              />
              {noTreeSelection && ((activeTab === "examPaper" || activeTab === "lecture") || uncategorizedFilterAvailable) && (
                <button
                  onClick={() => {
                    if (activeTab === "examPaper" || activeTab === "lecture") {
                      setOnlyPendingDocuments((value) => !value);
                    } else {
                      setOnlyUncategorized((value) => !value);
                    }
                  }}
                  className={cn(
                    "px-2.5 py-1 rounded text-xs border transition-all flex items-center gap-1",
                    (activeTab === "examPaper" || activeTab === "lecture"
                      ? onlyPendingDocuments
                      : onlyUncategorized)
                      ? "bg-amber-100 border-amber-300 text-amber-800"
                      : "bg-paper border-ink-200 text-ink-600 hover:border-ink-300",
                  )}
                  title={activeTab === "examPaper" || activeTab === "lecture"
                    ? "仅显示已设置适用对象且尚未录入答题情况的文档"
                    : activeTab === "answerSheet"
                      ? "仅显示未关联任何章节课的答题卡"
                      : `仅显示没有关联${[isTreeEnabled("chapter") ? "章节" : "", isTreeEnabled("knowledge") ? "知识点" : ""].filter(Boolean).join("/")}的资源`}
                >
                  <Filter className="w-3 h-3" />
                  {activeTab === "examPaper" || activeTab === "lecture" ? "仅看未做" : "仅看未分类"}
                </button>
              )}
              {supportsCards && (
                <div className="flex items-center rounded border border-ink-200" role="group" aria-label="资源显示模式">
                  {([{ value: false, label: "列表模式", Icon: List }, { value: true, label: "卡片模式", Icon: LayoutGrid }]).map(({ value, label, Icon }) => (
                    <button key={label} type="button" aria-label={label} title={label} aria-pressed={cardMode === value}
                      className={cn("p-1.5 rounded", cardMode === value ? "bg-gold-100 text-gold-800" : "text-ink-500 hover:bg-mist")}
                      onClick={() => setCardTabs((current) => ({ ...current, [activeTab]: value }))}>
                      <Icon className="h-4 w-4" />
                    </button>
                  ))}
                </div>
              )}
              <ArrowUpDown className="w-3.5 h-3.5 text-ink-400" />
              <span className="text-xs text-ink-500">排序：</span>
              <div className="flex items-center gap-1">
                {sortOptions.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setSortKey(opt.value)}
                    className={cn(
                      "px-2.5 py-1 rounded text-xs border transition-all flex items-center gap-1",
                      sortKey === opt.value
                        ? "bg-gold-400 border-gold-400 text-ink-900"
                        : "bg-paper border-ink-200 text-ink-600 hover:border-ink-300",
                    )}
                  >
                    {opt.icon}
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {showRecycleBin && supportsRecycleBin(activeTab) ? (
            <ResourceRecycleBinPanel
              libraryLabel={currentTab.label}
              items={recycleBinItems}
              loading={recycleBinLoading}
              workingId={recycleBinWorkingId}
              onRestore={handleRestoreFromRecycleBin}
              onPurge={handlePurgeFromRecycleBin}
            />
          ) : (
          <>
          {!loading && resourceTotal > 0 && (
            <div className="mb-3">
              <PaginationBar
                currentPage={safeResourcePage}
                totalPages={totalResourcePages}
                totalItems={resourceTotal}
                pageSize={resourcePageSize}
                pageSizeOptions={[10, 20, 50, 100]}
                itemLabel="项"
                summaryExtra={activeResourceQuota ? (
                  <span className="text-xs text-ink-500">
                    容量 {activeResourceQuota.used}/{activeResourceQuota.capacity}
                    {activeResourceQuota.creditCapacityBonus > 0
                      ? `（积分兑换扩容 +${activeResourceQuota.creditCapacityBonus}）`
                      : ""}
                  </span>
                ) : undefined}
                onPageChange={(page) => setResourcePage(Math.min(totalResourcePages, Math.max(1, page)))}
                onPageSizeChange={(pageSize) => {
                  setResourcePageSize(pageSize);
                  setResourcePage(1);
                }}
              />
            </div>
          )}

          {(
            <div className="mb-3 rounded-md border border-ink-100 bg-mist/40 px-3 py-2 text-xs text-ink-600">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{hiddenResourceCount > 0
                  ? `当前筛选显示 ${resourceTotal} 项，教师资源总量 ${activeResourceQuota?.used || 0} 项；${hiddenResourceCount} 项可能因学科归属或其他筛选条件未显示。`
                  : "若历史资源未显示，可切换顶栏学科或按教师任教关系检查资源归属。"}</span>
                <div className="flex gap-2">
                  <button type="button" className="text-gold-700 hover:underline" onClick={() => window.dispatchEvent(new Event("inteschool:open-subject-picker"))}>切换学科</button>
                  <button type="button" className="text-gold-700 hover:underline" onClick={() => setShowSubjectClassification(true)}>归类待确认资源</button>
                </div>
              </div>
            </div>
          )}

          {/* 资源列表内容 */}
          {activeAlbum && !loading && (
            <div className="mb-3 space-y-2" aria-label={`当前专辑：${activeAlbum.name}`}>
              <Button variant="outline" size="sm" onClick={() => { setResourceView(null); }}>
                <ChevronRight className="h-4 w-4 rotate-180" />
                返回资源列表
              </Button>
              {renderAlbumHeader(activeAlbum, {
                collapsed: false,
                visibleCount: resourceTotal,
                onToggle: () => { setResourceView(null); },
                canMoveUp: false,
                canMoveDown: false,
              })}
            </div>
          )}
          {!activeAlbum && !legacyAlbumGrouping && pageAlbums.map(renderPagedAlbum)}
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Spinner size={24} />
            </div>
          ) : resourceTotal === 0 ? (
            <EmptyState
              icon={<currentTab.icon className="w-10 h-10 text-ink-200" />}
              title={activeTab === "answerSheet" ? "暂无答题卡" : `暂无${currentTab.label}资源`}
              description={activeTab === "answerSheet"
                ? (noTreeSelection && onlyUncategorized
                  ? "当前没有未分类答题卡"
                  : "从试卷或讲义中制作答题卡后会自动收录到这里")
                : (activeTab === "examPaper" || activeTab === "lecture")
                  ? (noTreeSelection && onlyPendingDocuments
                    ? "当前没有已出未做的文档"
                    : "点击右上角「上传资源」按钮添加资源")
                  : (noTreeSelection && onlyUncategorized
                    ? "当前没有未分类资源"
                    : "点击右上角「上传资源」按钮添加资源")}
            />
          ) : (
            <div className={cardMode ? "grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-3 items-start" : "space-y-3"}>
              {/* 题卡库 */}
              {activeTab === "answerSheet" && (paginatedResourceData as AnswerSheetLibraryItem[]).map((item, index) => (
                <ResourceCard
                  key={item.id}
                  title={item.title}
                  cover={cardMode ? <ResourceCover title={item.title} coverUrl={item.coverUrl} type="answerSheet"
                    answerSheet={index === firstDynamicAnswerSheetIndex
                      ? { type: item.sourceType, id: item.sourceId, revisionId: item.answerSheetRevisionId } : undefined}
                    onSave={(file) => saveCover(item, file)} /> : undefined}
                  description={`${item.sourceType === "examPaper" ? "试卷" : "讲义"}：${item.sourceTitle}`}
                  alwaysShowActions={cardMode}
                  additionalActions={[subjectActionFor(item.sourceType, item.sourceId, item.title, item)]}
                  titleIcon={<Layout className="h-4 w-4 text-gold-600" />}
                  titleActions={(
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={item.sourceType === "examPaper" ? "amber" : "teal"}>
                        {item.sourceType === "examPaper" ? "试卷" : "讲义"}
                      </Badge>
                      {answerSheetScans && scannerSheetStatistics(answerSheetScans, {
                        id: item.sourceId, type: item.sourceType === "examPaper" ? "paper" : "lecture",
                        answerSheetRevisionId: item.answerSheetRevisionId,
                      }).exceptions > 0 && <button type="button" className="text-xs text-amber-700 underline" onClick={(event) => {
                        event.stopPropagation();
                        openPage("/homework-exams/exams");
                      }}>处理异常扫描</button>}
                    </div>
                  )}
                  meta={[
                    { label: "年级", value: item.grade },
                    { label: "学年", value: item.schoolYear },
                    { label: "学期", value: item.semester || "上学期" },
                    ...(answerSheetScans ? [{ label: "扫描记录", value: (() => {
                      const stats = scannerSheetStatistics(answerSheetScans, {
                        id: item.sourceId, type: item.sourceType === "examPaper" ? "paper" : "lecture",
                        answerSheetRevisionId: item.answerSheetRevisionId,
                      });
                      return stats.total + " 张 · 有效 " + stats.valid + " 张 · 异常 " + stats.exceptions + " 张"
                        + (stats.classes.length ? " · " + stats.classes.map((entry) => entry.name + " " + entry.count + " 份").join("、") : "");
                    })() }] : []),
                  ]}
                  updatedAt={item.updatedAt}
                  onClick={() => openPage(item.sourceType === "examPaper"
                    ? `/exam-papers/${item.sourceId}/answer-sheet`
                    : `/lectures/${item.sourceId}/answer-sheet`)}
                />
              ))}

              {/* 讲义库 */}
              {activeTab === "lecture" && (paginatedResourceData as Lecture[]).map((item) => {
                const extractCopies = allLectures.filter(
                  (copy) => copy.sourceResourceId === item.id && copy.isExtractCopy
                );
                const hasExtractCopy = extractCopies.length > 0;
                const isExtracted = item.extractStatus === "done";
                const isExtracting = item.extractStatus === "extracting"
                  || isExtractTaskRunning(extractTasks, item.id, "lecture");
                const isPdfOriginal = isPdfDocumentResource(item);
                const mainLecture = hasExtractCopy ? extractCopies[0] : item;
                const lectureWasTaught = hasCompletedLesson("lecture", mainLecture.id)
                  || hasCompletedLesson("lecture", item.id);
                return renderFolderedResource("lecture", item.id, (
                  <DocumentResourceGroup key={item.id}>
                    <ResourceCard
                      key={mainLecture.id}
                      {...batchSelectionCardProps("lecture", mainLecture.id)}
                      title={mainLecture.title}
                      chapterNames={chapterNamesFor(mainLecture.chapterIds, chapterNameMap)}
                      remark={mainLecture.description}
                      description={documentDescription(mainLecture)}
                      studentProgress={studentProgressDescription(mainLecture)}
                      annotationSummary={mainLecture.annotationSummary}
                          annotationActions={<DocumentAnnotationSummaryActions resource={mainLecture} kind="lecture" schoolId={schoolId} onUpdated={() => void refreshResourceViews()} />}
                      titleIcon={item.originalFileUrl ? (
                        <DocumentFormatIcon
                          fileType={item.originalFileType}
                          fileName={item.originalFileName}
                        />
                      ) : undefined}
                      titleActions={lectureWasTaught
                        || (item.originalFileUrl && !isExtracted && !hasExtractCopy) ? (
                        <>
                          {lectureWasTaught && <Badge variant="green">已上课</Badge>}
                          {item.originalFileUrl && !isExtracted && !hasExtractCopy && (
                            <>
                              <DocumentDownloadButton
                                fileUrl={item.originalFileUrl}
                                fileName={item.originalFileName}
                                className="text-xs font-normal text-gold-600 hover:text-gold-700"
                                iconClassName="w-3.5 h-3.5"
                              />
                              {!isPdfOriginal && (
                                <Button
                                  variant="gold"
                                  size="sm"
                                  onClick={() => handleOpenExtract(item, "lecture")}
                                  loading={isExtracting}
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  {isExtracting ? "拆解中..." : "文档拆解"}
                                </Button>
                              )}
                            </>
                          )}
                        </>
                      ) : undefined}
                      meta={[
                        { label: "类型", value: getLectureTypeLabel(mainLecture.typeId) },
                        { label: "年级", value: `${mainLecture.grade} · ${mainLecture.schoolYear} · ${mainLecture.semester || "上学期"}` },
                        { label: "内容", value: `${mainLecture.sectionCount ?? mainLecture.sections.length} 节` },
                        { label: "状态", value: mainLecture.status === "published" ? "已发布" : "草稿" },
                      ]}
                      updatedAt={mainLecture.updatedAt}
                      reflections={reflectionsMap[mainLecture.id]}
                      onClick={() => {
                        if (item.originalFileUrl && !isExtracted && !hasExtractCopy) {
                          openPage(`/resources/preview/${item.id}?type=lecture`);
                        } else {
                          openPage(`/lectures/${mainLecture.id}/preview`);
                        }
                      }}
                      onShare={() => handleOpenShare("lecture", mainLecture.id, mainLecture.title)}
                      onAddToPrep={() => setPrepTarget({
                        resourceType: "lecture",
                        resourceId: mainLecture.id,
                        resourceTitle: mainLecture.title,
                      })}
                      onDelete={() => handleDelete(mainLecture.id)}
                      onEditProperties={() => setDocumentMetadataTarget({ resourceType: "lecture", resource: mainLecture })}
                      onViewReflections={() => setViewingReflections({ title: mainLecture.title, list: reflectionsMap[mainLecture.id] || [] })}
                      onDuplicate={() => openDuplicate("lecture", mainLecture.id, mainLecture.title)}
                      additionalActions={[subjectActionFor("lecture", mainLecture.id, mainLecture.title, mainLecture), ...folderActionsFor("lecture", item.id, mainLecture.title)]}
                      alwaysShowActions
                      compactActions
                      configurableActions
                      detailsPresentation="titleTooltip"
                      onConvertToExamPaper={() => handleMoveLectureToExamPaper(mainLecture.id)}
                      showAddToLesson
                      lessonActionLabel="添加到学校课件"
                      onAddToPersonalLesson={() => void openPersonalLesson("lecture", mainLecture)}
                      titleBadge={hasExtractCopy
                        ? { text: "拆解稿", variant: "gold" }
                        : (!isExtracted && item.originalFileUrl
                          ? { text: "未拆解原稿", variant: "amber" }
                          : undefined)}
                      onAddToLesson={() => void addToSchoolLesson("lecture", mainLecture)}
                    />
                    {renderGeneratedCoursewareRows(
                      "lecture",
                      [item.id, ...extractCopies.map((copy) => copy.id)],
                    )}
                    {item.originalFileUrl && !hasExtractCopy && isExtracted && (
                      <div className="flex items-center gap-3 text-xs flex-wrap pl-4">
                        <div className="flex items-center gap-2">
                          <DocumentFormatIcon
                            fileType={item.originalFileType}
                            fileName={item.originalFileName}
                          />
                          <span className="text-ink-500">原稿：{item.originalFileName}</span>
                          <DocumentDownloadButton
                            fileUrl={item.originalFileUrl}
                            fileName={item.originalFileName}
                            className="text-gold-600 hover:text-gold-700"
                            iconClassName="w-3 h-3"
                          />
                        </div>
                        <Badge variant="teal">已拆解</Badge>
                      </div>
                    )}
                    {hasExtractCopy && item.originalFileUrl && (
                      <OriginalFileRow
                        fileUrl={item.originalFileUrl}
                        fileName={item.originalFileName}
                        fileType={item.originalFileType}
                        icon={FileText}
                        onView={() => openPage(`/resources/preview/${item.id}?type=lecture`)}
                      />
                    )}
                  </DocumentResourceGroup>
                ));
              })}

              {/* 试卷库 */}
              {activeTab === "examPaper" && (paginatedResourceData as ExamPaper[]).map((item) => {
                const extractCopies = allExamPapers.filter(
                  (copy) => copy.sourceResourceId === item.id && copy.isExtractCopy
                );
                const hasExtractCopy = extractCopies.length > 0;
                const isExtracted = item.extractStatus === "done";
                const isExtracting = item.extractStatus === "extracting"
                  || isExtractTaskRunning(extractTasks, item.id, "examPaper");
                const isPdfOriginal = isPdfDocumentResource(item);
                return renderFolderedResource("examPaper", item.id, (
                  <DocumentResourceGroup key={item.id}>
                    {hasExtractCopy && extractCopies.map((copy) => (
                      <div key={copy.id} className="space-y-2">
                        <ResourceCard
                        {...batchSelectionCardProps("examPaper", copy.id)}
                        title={copy.title}
                        chapterNames={chapterNamesFor(copy.chapterIds, chapterNameMap)}
                        remark={copy.description}
                        description={documentDescription(copy)}
                        studentProgress={studentProgressDescription(copy)}
                        annotationSummary={copy.annotationSummary}
                          annotationActions={<DocumentAnnotationSummaryActions resource={copy} kind="examPaper" schoolId={schoolId} onUpdated={() => void refreshResourceViews()} />}
                        titleActions={hasCompletedLesson("examPaper", copy.id)
                          || hasCompletedLesson("examPaper", item.id)
                          ? <Badge variant="green">已上课</Badge>
                          : undefined}
                        meta={[
                          { label: "类型", value: getExamPaperTypeLabel(copy.typeId) },
                          { label: "年级", value: `${copy.grade} · ${copy.schoolYear} · ${copy.semester || "上学期"}` },
                          { label: "题目", value: `${copy.questionCount ?? copy.questions.length} 题` },
                          { label: "总分", value: `${copy.totalScore} 分` },
                          { label: "时长", value: `${copy.duration} 分钟` },
                          { label: "状态", value: copy.status === "published" ? "已发布" : "草稿" },
                        ]}
                        updatedAt={copy.updatedAt}
                        reflections={reflectionsMap[copy.id]}
                        onClick={() => openPage(`/exam-papers/${copy.id}/preview`)}
                        onShare={() => handleOpenShare("examPaper", copy.id, copy.title)}
                        onAddToPrep={() => setPrepTarget({
                          resourceType: "examPaper",
                          resourceId: copy.id,
                          resourceTitle: copy.title,
                        })}
                        onDelete={() => handleDelete(copy.id)}
                        onEditProperties={() => setDocumentMetadataTarget({ resourceType: "examPaper", resource: copy })}
                        onViewReflections={() => setViewingReflections({ title: copy.title, list: reflectionsMap[copy.id] || [] })}
                        onDuplicate={() => openDuplicate("examPaper", copy.id, copy.title)}
                        additionalActions={[
                          subjectActionFor("examPaper", copy.id, copy.title, copy),
                          ...folderActionsFor("examPaper", item.id, copy.title),
                          {
                            key: "convertToLecture",
                            label: "转讲义",
                            icon: <FileText />,
                            onClick: () => handleMoveExamPaperToLecture(copy.id),
                            tone: "gold",
                          },
                        ]}
                        showAddToLesson
                        lessonActionLabel="添加到学校课件"
                        onAddToPersonalLesson={() => void openPersonalLesson("examPaper", copy)}
                        alwaysShowActions
                        compactActions
                        configurableActions
                        detailsPresentation="titleTooltip"
                        titleBadge={{ text: "拆解稿", variant: "gold" }}
                        onAddToLesson={() => void addToSchoolLesson("examPaper", copy)}
                        />
                      </div>
                    ))}
                    {!hasExtractCopy && (
                      <>
                        <ResourceCard
                          {...batchSelectionCardProps("examPaper", item.id)}
                          title={item.title}
                          chapterNames={chapterNamesFor(item.chapterIds, chapterNameMap)}
                          remark={item.description}
                          description={documentDescription(item)}
                          studentProgress={studentProgressDescription(item)}
                          annotationSummary={item.annotationSummary}
                          annotationActions={<DocumentAnnotationSummaryActions resource={item} kind="examPaper" schoolId={schoolId} onUpdated={() => void refreshResourceViews()} />}
                          titleIcon={item.originalFileUrl ? (
                            <DocumentFormatIcon
                              fileType={item.originalFileType}
                              fileName={item.originalFileName}
                            />
                          ) : undefined}
                          titleActions={hasCompletedLesson("examPaper", item.id)
                            || (item.originalFileUrl && !isExtracted) ? (
                            <>
                              {hasCompletedLesson("examPaper", item.id) && <Badge variant="green">已上课</Badge>}
                              {item.originalFileUrl && !isExtracted && (
                                <>
                                  <DocumentDownloadButton
                                    fileUrl={item.originalFileUrl}
                                    fileName={item.originalFileName}
                                    className="text-xs font-normal text-gold-600 hover:text-gold-700"
                                    iconClassName="w-3.5 h-3.5"
                                  />
                                  {!isPdfOriginal && (
                                    <Button
                                      variant="gold"
                                      size="sm"
                                      onClick={() => handleOpenExtract(item, "examPaper")}
                                      loading={isExtracting}
                                    >
                                      <Sparkles className="w-3.5 h-3.5" />
                                      {isExtracting ? "拆解中..." : "文档拆解"}
                                    </Button>
                                  )}
                                </>
                              )}
                            </>
                          ) : undefined}
                          meta={[
                            { label: "类型", value: getExamPaperTypeLabel(item.typeId) },
                            { label: "年级", value: `${item.grade} · ${item.schoolYear} · ${item.semester || "上学期"}` },
                            { label: "题目", value: `${item.questionCount ?? item.questions.length} 题` },
                            { label: "总分", value: `${item.totalScore} 分` },
                            { label: "时长", value: `${item.duration} 分钟` },
                            { label: "状态", value: item.status === "published" ? "已发布" : "草稿" },
                          ]}
                          updatedAt={item.updatedAt}
                          reflections={reflectionsMap[item.id]}
                          onClick={() => {
                            if (item.originalFileUrl && !isExtracted) {
                              openPage(`/resources/preview/${item.id}?type=examPaper`);
                            } else {
                              openPage(`/exam-papers/${item.id}/preview`);
                            }
                          }}
                          onShare={() => handleOpenShare("examPaper", item.id, item.title)}
                          onAddToPrep={() => setPrepTarget({
                            resourceType: "examPaper",
                            resourceId: item.id,
                            resourceTitle: item.title,
                          })}
                          onDelete={() => handleDelete(item.id)}
                          onEditProperties={() => setDocumentMetadataTarget({ resourceType: "examPaper", resource: item })}
                          onViewReflections={() => setViewingReflections({ title: item.title, list: reflectionsMap[item.id] || [] })}
                          onDuplicate={() => openDuplicate("examPaper", item.id, item.title)}
                          showAddToLesson
                          lessonActionLabel="添加到学校课件"
                          onAddToPersonalLesson={() => void openPersonalLesson("examPaper", item)}
                          alwaysShowActions
                          compactActions
                          configurableActions
                          detailsPresentation="titleTooltip"
                          additionalActions={[
                            subjectActionFor("examPaper", item.id, item.title, item),
                            ...folderActionsFor("examPaper", item.id, item.title),
                            {
                              key: "answerSheet",
                              label: item.hasAnswerSheet ? "预览答题卡" : "制作答题卡",
                              icon: <Layout />,
                              onClick: () => openPage(`/exam-papers/${item.id}/answer-sheet`),
                              tone: "gold",
                            },
                            {
                              key: "convertToLecture",
                              label: "转讲义",
                              icon: <FileText />,
                              onClick: () => handleMoveExamPaperToLecture(item.id),
                              tone: "gold",
                            },
                          ]}
                          titleBadge={!isExtracted && item.originalFileUrl
                            ? { text: "未拆解原稿", variant: "amber" }
                            : undefined}
                          onAddToLesson={() => void addToSchoolLesson("examPaper", item)}
                        />
                        {item.originalFileUrl && isExtracted && (
                          <div className="flex items-center gap-3 text-xs flex-wrap pl-1">
                            <div className="flex items-center gap-2">
                              <DocumentFormatIcon
                                fileType={item.originalFileType}
                                fileName={item.originalFileName}
                              />
                              <span className="text-ink-500">原稿：{item.originalFileName}</span>
                              <DocumentDownloadButton
                                fileUrl={item.originalFileUrl}
                                fileName={item.originalFileName}
                                className="text-gold-600 hover:text-gold-700"
                                iconClassName="w-3 h-3"
                              />
                            </div>
                            <Badge variant="teal">已拆解</Badge>
                          </div>
                        )}
                      </>
                    )}
                    {renderGeneratedCoursewareRows(
                      "examPaper",
                      [item.id, ...extractCopies.map((copy) => copy.id)],
                    )}
                    {hasExtractCopy && item.originalFileUrl && (
                      <OriginalFileRow
                        fileUrl={item.originalFileUrl}
                        fileName={item.originalFileName}
                        fileType={item.originalFileType}
                        icon={FileSpreadsheet}
                        onView={() => openPage(`/resources/preview/${item.id}?type=examPaper`)}
                      />
                    )}
                  </DocumentResourceGroup>
                ));
              })}

              {/* 课件库 */}
              {activeTab === "courseware" && (paginatedResourceData as Courseware[]).map((item) => renderFolderedResource("courseware", item.id, (
                <div key={item.id} className="space-y-2">
                  <ResourceCard
                  {...batchSelectionCardProps("courseware", item.id)}
                  cover={cardMode ? <ResourceCover title={item.title} coverUrl={item.coverUrl} type={item.type} fileUrl={item.fileUrl}
                    lessonCoursewareId={item.lessonCoursewareId} content={item.contentPreview ?? item.content} onSave={(file) => saveCover(item, file)} /> : undefined}
                  title={item.title}
                  remark={item.description}
                  meta={[
                    { label: "类型", value: coursewareTypeLabel[item.type] },
                    { label: "年级", value: `${item.grade} · ${item.schoolYear} · ${item.semester || "上学期"}` },
                    { label: "标签", value: item.tags.join("、") || "无" },
                  ]}
                  content={item.contentPreview ?? item.content}
                  updatedAt={item.updatedAt}
                  fileUrl={item.fileUrl}
                  type={item.type}
                  reflections={reflectionsMap[item.id]}
                  showAddToBasket={item.type === "ggb"}
                  basketResourceType="courseware"
                  basketResourceId={item.id}
                  onBasketChanged={loadAll}
                  onClick={() => item.lessonCoursewareId
                    ? openLinkedCourseware(item)
                    : item.type === "ppt"
                      ? void coursewareService.getCourseware(item.id).then((courseware) => courseware && openCoursewareInWps(courseware))
                      : openPage(`/coursewares/${item.id}`)}
                  primaryActions={item.lessonCoursewareId ? (
                    <Button
                      variant="gold"
                      size="sm"
                      onClick={() => openLinkedCourseware(item)}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      编辑课件
                    </Button>
                  ) : item.type === "ppt" ? (
                    <>
                      <Button
                        variant="gold"
                        size="sm"
                        loading={coursewarePushKey === `${item.id}:editable`}
                        disabled={Boolean(coursewarePushKey)}
                        onClick={() => void handlePushCoursewareForEditing(item)}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        推送到我的上课（二次编辑）
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        loading={coursewarePushKey === `${item.id}:direct`}
                        disabled={Boolean(coursewarePushKey)}
                        onClick={() => void handlePushCoursewareDirect(item)}
                      >
                        <PlayCircle className="w-3.5 h-3.5" />
                        直接推送我要上课（PPT上课）
                      </Button>
                    </>
                  ) : undefined}
                  alwaysShowActions
                  showAddToLesson={!item.lessonCoursewareId && item.type !== "ppt"}
                  onAddToLesson={async () => {
                    if (!teacher) return;
                    try {
                      const lesson = await lessonCoursewareService.createFromCourseware(
                        teacher.id,
                        teacher.schoolId!,
                        item,
                      );
                      toast.success("已添加到上课", "请选择班级并完成发布");
                      navigate(`/my-lessons/${lesson.id}/edit`);
                    } catch (error) {
                      toast.error("添加失败", error instanceof Error ? error.message : undefined);
                    }
                  }}
                  onShare={() => handleOpenShare("courseware", item.id, item.title)}
                  onDelete={() => handleDelete(item.id)}
                  onEditProperties={() => setDocumentMetadataTarget({ resourceType: "courseware", resource: item })}
                  onViewReflections={() => setViewingReflections({ title: item.title, list: reflectionsMap[item.id] || [] })}
                  onDuplicate={() => openDuplicate("courseware", item.id, item.title)}
                  additionalActions={[
                    subjectActionFor("courseware", item.id, item.title, item),
                    {
                      key: "downloadOffline",
                      label: "下载脱机课件",
                      ariaLabel: `下载脱机课件：${item.title}`,
                      icon: <Download />,
                      onClick: () => void handleDownloadCoursewareOffline(item),
                      disabled: Boolean(offlineCoursewareDownloadId),
                      tone: "teal",
                    },
                    ...folderActionsFor("courseware", item.id, item.title),
                  ]}
                  />
                  {item.sourceResourceType && item.sourceResourceId && (
                    <LinkedResourceRow
                      label="原稿"
                      title={item.sourceResourceTitle || "源文档"}
                      icon={item.sourceResourceType === "examPaper" ? FileSpreadsheet : FileText}
                      onView={() => openPage(item.sourceResourceType === "examPaper"
                        ? `/exam-papers/${item.sourceResourceId}/preview`
                        : `/lectures/${item.sourceResourceId}/preview`)}
                    />
                  )}
                </div>
              )))}

              {/* 素材库 */}
              {activeTab === "material" && (paginatedResourceData as Material[]).map((item) => (
                <ResourceCard
                  key={item.id}
                  {...batchSelectionCardProps("material", item.id)}
                  cover={cardMode ? <ResourceCover title={item.title} coverUrl={item.coverUrl} type={item.type} fileUrl={item.fileUrl}
                    content={item.type === MATH_LAB_MATERIAL_TYPE ? item.contentPreview ?? mathLabExperimentSummary(item.content) : item.content}
                    onSave={(file) => saveCover(item, file)} /> : undefined}
                  title={item.title}
                  chapterNames={chapterNamesFor(item.chapterIds, chapterNameMap)}
                  knowledgeNames={knowledgeNamesFor(item.knowledgePointIds, knowledgeNameMap)}
                  description={item.description}
                  meta={[
                    { label: "类型", value: materialTypeLabel[item.type] },
                    { label: "年级", value: `${item.grade} · ${item.schoolYear} · ${item.semester || "上学期"}` },
                    { label: "标签", value: item.tags.join("、") || "无" },
                    ...(item.type === "knowledgeBlock"
                      ? [{ label: "讲解视频", value: item.explanationVideo?.title || "未关联" }]
                      : []),
                  ]}
                  content={item.type === MATH_LAB_MATERIAL_TYPE
                    ? item.contentPreview ?? mathLabExperimentSummary(item.content)
                    : item.content}
                  updatedAt={item.updatedAt}
                  fileUrl={item.fileUrl}
                  type={item.type}
                  showAddToBasket
                  basketResourceType="material"
                  basketResourceId={item.id}
                  onBasketChanged={loadAll}
                  onShare={() => handleOpenShare("material", item.id, item.title)}
                  onExplanationVideo={item.type === "knowledgeBlock"
                    ? () => setKnowledgeVideoTarget(item)
                    : undefined}
                  onDelete={() => handleDelete(item.id)}
                  onRename={(title) => handleRenameResource("material", item.id, title)}
                  alwaysShowActions
                  additionalActions={[
                    subjectActionFor("material", item.id, item.title, item),
                    ...(item.type === MATH_LAB_MATERIAL_TYPE ? [{
                        key: "openMathLab",
                        label: "打开数学实验",
                        ariaLabel: `打开数学实验：${item.title}`,
                        icon: <FlaskConical />,
                        onClick: () => navigate(`/math-lab?material=${item.id}`),
                        tone: "gold" as const,
                      }] : []),
                  ]}
                />
              ))}
            </div>
          )}

          {!loading && resourceTotal > 0 && (
            <div className="mt-4">
              <PaginationBar
                currentPage={safeResourcePage}
                totalPages={totalResourcePages}
                totalItems={resourceTotal}
                pageSize={resourcePageSize}
                pageSizeOptions={[10, 20, 50, 100]}
                itemLabel="项"
                summaryExtra={activeResourceQuota ? (
                  <span className="text-xs text-ink-500">
                    容量 {activeResourceQuota.used}/{activeResourceQuota.capacity}
                    {activeResourceQuota.creditCapacityBonus > 0
                      ? `（积分兑换扩容 +${activeResourceQuota.creditCapacityBonus}）`
                      : ""}
                  </span>
                ) : undefined}
                onPageChange={(page) => setResourcePage(Math.min(totalResourcePages, Math.max(1, page)))}
                onPageSizeChange={(pageSize) => {
                  setResourcePageSize(pageSize);
                  setResourcePage(1);
                }}
              />
            </div>
          )}
          </>
          )}
        </div>
      </ResizableSidebarLayout>
      )}

      <ResourceSubjectPicker target={subjectPickerTarget} batchCount={batchSubjectIds?.length} onClose={() => { setSubjectTarget(null); setBatchSubjectIds(null); }} onSaved={refreshClassifiedResources} onSaveBatch={saveBatchSubjectSelection} />
      {showSubjectClassification && <ResourceSubjectClassificationModal onClose={() => setShowSubjectClassification(false)} onSaved={refreshClassifiedResources} />}

      {documentMetadataTarget && (
        <DocumentMetadataModal
          key={`${documentMetadataTarget.resourceType}:${documentMetadataTarget.resource.id}`}
          open
          onClose={() => setDocumentMetadataTarget(null)}
          onSave={handleSaveDocumentMetadata}
          loading={savingDocumentMetadata}
          resourceLabel={documentMetadataTarget.resourceType === "examPaper"
            ? "试卷"
            : documentMetadataTarget.resourceType === "lecture"
              ? "讲义"
              : "课件"}
          value={{
            title: documentMetadataTarget.resource.title,
            description: documentMetadataTarget.resource.description || "",
            grade: documentMetadataTarget.resource.grade,
            schoolYear: documentMetadataTarget.resource.schoolYear,
            semester: documentMetadataTarget.resource.semester || "上学期",
            chapterIds: documentMetadataTarget.resource.chapterIds,
            ...(documentMetadataTarget.resourceType !== "courseware"
              ? { typeId: documentMetadataTarget.resource.typeId || "" }
              : {}),
          }}
          gradeOptions={gradeOptions}
          schoolYearOptions={schoolYearOptions}
          semesterOptions={semesterOptions}
          documentTypeLabel={documentMetadataTarget.resourceType === "examPaper"
            ? "试卷类型"
            : documentMetadataTarget.resourceType === "lecture"
              ? "讲义类型"
              : undefined}
          documentTypeOptions={documentMetadataTarget.resourceType === "examPaper"
            ? examPaperTypeOptions
            : documentMetadataTarget.resourceType === "lecture"
              ? lectureTypeOptions
              : undefined}
          chapterTree={chapterTree}
          onChapterTreeChange={setChapterTree}
        />
      )}

      <QuestionVideoModal
        open={Boolean(knowledgeVideoTarget)}
        question={null}
        material={knowledgeVideoTarget}
        teacherId={teacher?.id}
        schoolId={teacher?.schoolId}
        onClose={() => setKnowledgeVideoTarget(null)}
        onMaterialSaved={(updated) => {
          setMaterials((current) => current.map((item) => item.id === updated.id ? updated : item));
          setKnowledgeVideoTarget(null);
        }}
      />

      {resourceSelections.size > 0 && (
        <div
          role="region"
          aria-label="批量操作"
          className="fixed bottom-6 right-6 z-40 flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-lg border border-ink-200 bg-paper p-2 shadow-xl"
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setResourceSelections(new Set())}
            disabled={batchWorking || donating}
            className="whitespace-nowrap"
          >
            <X className="h-3.5 w-3.5" />
            取消批量选择
          </Button>
          <select
            value=""
            onChange={(event) => handleBatchAction(event.target.value)}
            disabled={batchWorking || donating}
            aria-label="选择批量操作"
            className="h-8 min-w-44 cursor-pointer rounded-md border border-ink-200 bg-paper px-3 text-sm text-ink-700 outline-none transition-colors hover:border-ink-300 focus:border-gold-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <option value="" disabled>
              {batchWorking || donating ? "正在处理..." : `批量操作（${resourceSelections.size}）`}
            </option>
            {selectedResourceRefs().length >= 2 && selectedResourceRefs().every((ref) => ref.resourceType === "question") && (
              <option value="attributes">批量修改属性</option>
            )}
            {selectedQuestionPairRefs() && <option value="mergeQuestions">合并两题</option>}
            <option value="share">批量分享</option>
            <option value="changeSubject">批量切换学科</option>
            <option value="delete">批量删除</option>
            <option value="donate">捐赠到平台</option>
            {resourceSelections.size >= 2 && <option value="folder">创建专辑</option>}
            {selectedResourceRefs().some((ref) => ref.resourceType === "question") && (
              <option value="basket">批量添加到资源篮</option>
            )}
            {isResourceFolderType(activeTab) && resourceFolders.length > 0 && selectedResourceRefs().every((ref) => ref.resourceType === activeTab) && (
              <option value="folderAdd">添加到专辑</option>
            )}
            {isTreeEnabled("chapter") && <option value="chapter">统一修改章节课</option>}
            {isTreeEnabled("knowledge") && <option value="knowledge">新增统一知识点</option>}
            {isTreeEnabled("method") && <option value="method">新增统一的思想方法</option>}
          </select>
        </div>
      )}

      {batchBasketQuestionIds && (
        <BatchQuestionBasketModal
          open
          questionIds={batchBasketQuestionIds}
          onClose={() => setBatchBasketQuestionIds(null)}
          onSaved={() => {
            setResourceSelections(new Set());
            setResourceRefreshToken((value) => value + 1);
          }}
        />
      )}

      {batchAttributeIds && (
        <BatchQuestionAttributesModal
          schoolId={schoolId}
          count={batchAttributeIds.length}
          saving={batchWorking}
          gradeOptions={gradeOptions}
          schoolYearOptions={schoolYearOptions}
          semesterOptions={semesterOptions}
          questionTypeOptions={questionTypeOptions}
          onClose={() => { if (!batchWorking) setBatchAttributeIds(null); }}
          onApply={(patch) => void handleApplyBatchAttributes(patch)}
        />
      )}

      {batchMergeQuestions && (
        <QuestionDuplicateReviewModal
          mode="merge"
          items={[{
            id: batchMergeQuestions.source.id,
            similarity: questionContentSimilarity(batchMergeQuestions.target, batchMergeQuestions.source),
            existing: batchMergeQuestions.target,
            incoming: batchMergeQuestions.source,
            canMerge: true,
          }]}
          existingLabel="题目一"
          incomingLabel="题目二"
          onClose={() => {
            if (!batchWorking) setBatchMergeQuestions(null);
          }}
          onConfirm={(resolutions) => void handleConfirmBatchQuestionMerge(resolutions)}
        />
      )}

      <Modal
        open={!!batchShareLink}
        onClose={() => setBatchShareLink("")}
        title="批量分享链接"
        description={`已生成包含 ${batchShareCount} 个资源的分享链接。接收者登录后可一次性导入。`}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setBatchShareLink("")}>关闭</Button>
            <Button variant="gold" onClick={handleCopyBatchShareLink}>
              <Copy className="h-4 w-4" />
              复制链接
            </Button>
          </div>
        }
      >
        <Input
          label="分享链接"
          aria-label="批量分享链接"
          value={batchShareLink}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
          className="font-mono text-xs"
        />
      </Modal>

      <Modal
        open={!!batchDirectoryMode && isTreeEnabled(batchDirectoryMode)}
        onClose={() => {
          if (batchWorking) return;
          setBatchDirectoryMode(null);
          setBatchDirectoryIds([]);
        }}
        title={batchDirectoryMode === "chapter" ? "统一修改章节课" : batchDirectoryMode === "knowledge" ? "新增统一知识点" : "新增统一的思想方法"}
        description={batchDirectoryMode === "chapter"
          ? `所选章节课会替换 ${resourceSelections.size} 个资源原有的章节课关联。`
          : `所选目录会追加到 ${resourceSelections.size} 个资源，原有关联不会被覆盖。`}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setBatchDirectoryMode(null);
                setBatchDirectoryIds([]);
              }}
              disabled={batchWorking}
            >
              取消
            </Button>
            <Button
              variant="gold"
              onClick={handleApplyBatchDirectory}
              loading={batchWorking}
              disabled={batchDirectoryIds.length === 0}
            >
              {batchDirectoryMode === "chapter" ? "确认修改" : "确认新增"}
            </Button>
          </div>
        }
      >
        <div className="max-h-[55vh] overflow-y-auto pr-1">
          {batchDirectoryMode === "chapter" ? (
            displayedChapterTree ? (
              <SearchableTree
                editable
                data={displayedChapterTree}
                onDataChange={setChapterTree}
                title="选择章节课"
                accent="gold"
                checkable
                checkedIds={batchDirectoryIds}
                onCheck={setBatchDirectoryIds}
                searchPlaceholder="搜索章节..."
              />
            ) : (
              <div className="flex justify-center py-10"><Spinner size={20} /></div>
            )
          ) : batchDirectoryMode === "method" ? (
            displayedMethodTree ? (
              <SearchableTree
                editable
                data={displayedMethodTree}
                onDataChange={setMethodTree}
                title="选择思想方法"
                accent="teal"
                checkable
                checkedIds={batchDirectoryIds}
                onCheck={setBatchDirectoryIds}
                searchPlaceholder="搜索思想方法..."
              />
            ) : <div className="flex justify-center py-10"><Spinner size={20} /></div>
          ) : displayedKnowledgeTree ? (
            <SearchableTree
              editable
              data={displayedKnowledgeTree}
              onDataChange={setKnowledgeTree}
              title="选择知识点"
              accent="teal"
              checkable
              checkedIds={batchDirectoryIds}
              onCheck={setBatchDirectoryIds}
              searchPlaceholder="搜索知识点..."
            />
          ) : (
            <div className="flex justify-center py-10"><Spinner size={20} /></div>
          )}
        </div>
      </Modal>

      <Modal
        open={folderCreateType !== null}
        onClose={() => {
          if (folderWorking) return;
          setFolderCreateType(null);
          setFolderCreateResourceIds([]);
          setFolderName("");
        }}
        title="创建专辑"
        description={`将选中的 ${folderCreateResourceIds.length} 个文档加入新专辑。`}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setFolderCreateType(null);
                setFolderCreateResourceIds([]);
                setFolderName("");
              }}
              disabled={folderWorking}
            >
              取消
            </Button>
            <Button
              variant="gold"
              onClick={handleCreateFolder}
              loading={folderWorking}
              disabled={!folderName.trim()}
            >
              <FolderPlus className="h-4 w-4" />
              创建
            </Button>
          </div>
        }
      >
        <Input
          label="专辑名称"
          value={folderName}
          onChange={(event) => setFolderName(event.target.value)}
          placeholder="输入专辑名称"
          autoFocus
          onKeyDown={(event) => {
            if (event.key === "Enter" && folderName.trim()) void handleCreateFolder();
          }}
        />
      </Modal>

      <Modal
        open={personalLessonTarget !== null}
        onClose={() => { if (!personalLessonSaving) setPersonalLessonTarget(null); }}
        title="添加到个人上课"
        description={personalLessonTarget?.resource.title}
        footer={<>
          <Button variant="outline" onClick={() => setPersonalLessonTarget(null)} disabled={personalLessonSaving}>取消</Button>
          <Button variant="gold" onClick={() => void addToPersonalLesson()} disabled={!selectedPersonalClassIds.length || personalLessonLoading} loading={personalLessonSaving}>生成个别辅导课件</Button>
        </>}
      >
        {personalLessonLoading ? <Spinner /> : personalLessonClasses.length ? (
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium text-ink-700 mb-2">选择个人教学班（可多选）</legend>
            {personalLessonClasses.map((item) => <label key={item.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-ink-100 p-3 text-sm">
              <input type="checkbox" checked={selectedPersonalClassIds.includes(item.id)}
                onChange={(event) => setSelectedPersonalClassIds((previous) => event.target.checked
                  ? [...previous, item.id] : previous.filter((id) => id !== item.id))} />
              {item.name}
            </label>)}
          </fieldset>
        ) : <div className="space-y-3 text-sm text-ink-500">
          <p>尚无个人教学班，请先在班级管理中创建。</p>
          <Button variant="outline" onClick={() => { setPersonalLessonTarget(null); navigate("/individual-tutoring/classes"); }}>前往个人教学班管理</Button>
        </div>}
      </Modal>
      <Modal
        open={folderMoveTarget !== null}
        onClose={() => {
          if (folderWorking) return;
          setFolderMoveTarget(null);
          setFolderMoveId("");
        }}
        title="添加到专辑"
        description={folderMoveTarget?.resourceTitle}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setFolderMoveTarget(null);
                setFolderMoveId("");
              }}
              disabled={folderWorking}
            >
              取消
            </Button>
            <Button
              variant="gold"
              onClick={handleApplyFolderMove}
              loading={folderWorking}
              disabled={!folderMoveId}
            >
              确认
            </Button>
          </div>
        }
      >
        <label className="block text-sm text-ink-700">
          <span className="mb-1.5 block font-medium">目标专辑</span>
          <select
            value={folderMoveId}
            onChange={(event) => setFolderMoveId(event.target.value)}
            className="w-full rounded-md border border-ink-200 bg-paper px-3 py-2 outline-none focus:border-gold-400"
            aria-label="目标专辑"
          >
            {resourceFolders.map((folder) => (
              <option key={folder.id} value={folder.id}>{folder.name}</option>
            ))}
          </select>
        </label>
      </Modal>

      {/* 分享弹窗 */}
      <Modal
        open={!!shareTarget}
        onClose={() => setShareTarget(null)}
        title="分享资源"
        description={shareTarget?.resourceTitle}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShareTarget(null)}>取消</Button>
            <Button variant="gold" onClick={handleShare} loading={sharing}>
              <Share2 className="w-4 h-4" />
              确认分享
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <div className="text-sm font-medium text-ink-700 mb-2">分享范围</div>
            <div className="grid grid-cols-3 gap-2">
              {([
                { value: "school", label: "本校", desc: "校内教师可见" },
                { value: "friends", label: "好友", desc: "指定教师" },
                { value: "public", label: "平台公开", desc: "全平台可见" },
              ] as { value: ShareScope; label: string; desc: string }[]).map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setShareScope(opt.value)}
                  className={cn(
                    "p-2.5 rounded-md border text-left transition-all",
                    shareScope === opt.value
                      ? "border-gold-300 bg-gold-50"
                      : "border-ink-200 bg-paper hover:border-ink-300",
                  )}
                >
                  <div className="text-sm font-medium text-ink-800">{opt.label}</div>
                  <div className="text-[10px] text-ink-500 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>
          <Textarea
            label="附言（可选）"
            placeholder="给接收者留一句话..."
            value={shareMessage}
            onChange={(e) => setShareMessage(e.target.value)}
            rows={3}
          />
        </div>
      </Modal>

      {prepTarget && (
        <AddResourceToPrepModal
          open
          onClose={() => setPrepTarget(null)}
          resourceType={prepTarget.resourceType}
          resourceId={prepTarget.resourceId}
          resourceTitle={prepTarget.resourceTitle}
        />
      )}

      {/* 捐赠题目查重与身份关联 */}
      <Modal
        open={!!donationCheck && donationCheck.conflicts.length > 0}
        onClose={() => {
          setDonationCheck(null);
          setPendingDonationItems([]);
          setDonationDecisions({});
        }}
        title="题目查重"
        description="发现高度相似题目。可保留为独立新题，或标记为同一题；两题编号、题干、答案、解析及知识点均不合并。"
        size="full"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setDonationCheck(null);
                setPendingDonationItems([]);
                setDonationDecisions({});
              }}
            >
              取消
            </Button>
            <Button
              variant="gold"
              loading={donating}
              onClick={() => completeDonation(pendingDonationItems, Object.values(donationDecisions))}
            >
              <Gift className="w-4 h-4" />
              确认捐赠
            </Button>
          </div>
        }
      >
        <div className="space-y-5 max-h-[68vh] overflow-y-auto pr-1">
          {donationCheck?.conflicts.map((conflict) => {
            const decision = donationDecisions[conflict.item.resourceId];
            if (!decision) return null;
            return (
              <Card key={conflict.item.resourceId} className="p-4">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div>
                    <div className="font-medium text-ink-900">相似题目比较</div>
                    <div className="text-xs text-ink-500 mt-1">
                      相似度 {(conflict.similarity * 100).toFixed(1)}% · 平台贡献者：{conflict.targetDonorNickname}
                    </div>
                  </div>
                  <div className="flex rounded-md border border-ink-200 overflow-hidden">
                    {([
                      { value: "new", label: "作为新题新增" },
                      { value: "same", label: "标记为同一题" },
                    ] as const).map((option) => (
                      <button
                        key={option.value}
                        onClick={() => updateDonationDecision(conflict.item.resourceId, (current) => ({
                          ...current,
                          action: option.value,
                        }))}
                        className={cn(
                          "px-3 py-1.5 text-xs transition-colors",
                          decision.action === option.value
                            ? "bg-gold-400 text-ink-900"
                            : "bg-paper text-ink-600 hover:bg-mist",
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
                <DonationQuestionComparison
                  conflict={conflict}
                  decision={decision}
                  onChange={(next) => updateDonationDecision(conflict.item.resourceId, () => next)}
                />
              </Card>
            );
          })}
        </div>
      </Modal>

      {/* 课后反思查看弹窗 */}
      <Modal
        open={!!viewingReflections}
        onClose={() => setViewingReflections(null)}
        title="课后反思"
        description={viewingReflections?.title}
        size="md"
        footer={
          <div className="flex justify-end">
            <Button variant="ghost" onClick={() => setViewingReflections(null)}>关闭</Button>
          </div>
        }
      >
        {viewingReflections && viewingReflections.list.length > 0 ? (
          <div className="space-y-3 max-h-[60vh] overflow-auto pr-1">
            {viewingReflections.list.map((r) => (
              <div key={r.id} className="p-3 rounded-md border border-gold-200 bg-gold-50/40">
                <div className="flex items-center gap-2 mb-1.5">
                  {r.rating && (
                    <div className="flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={cn(
                            "w-3.5 h-3.5",
                            i < r.rating!
                              ? "fill-gold-500 text-gold-500"
                              : "text-ink-200",
                          )}
                        />
                      ))}
                    </div>
                  )}
                  <span className="text-[11px] text-ink-400 ml-auto">{timeAgo(r.createdAt)}</span>
                </div>
                <div className="text-sm text-ink-800 leading-relaxed whitespace-pre-wrap">
                  {r.content}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-8 text-center text-sm text-ink-400">
            <MessageSquareText className="w-10 h-10 mx-auto mb-2 text-ink-200" />
            暂无课后反思
          </div>
        )}
      </Modal>

      {/* 创建副本弹窗 */}
      <Modal
        open={!!duplicateTarget}
        onClose={() => setDuplicateTarget(null)}
        title="创建副本"
        description={duplicateTarget?.originalTitle}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDuplicateTarget(null)}>取消</Button>
            <Button variant="gold" onClick={handleDuplicate} loading={duplicating}>
              <Copy className="w-4 h-4" />
              确认创建副本
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Input
            label="新标题"
            value={duplicateTitle}
            onChange={(e) => setDuplicateTitle(e.target.value)}
            placeholder="输入新资源标题"
          />
          <div className="p-2.5 rounded-md bg-teal-50/60 border border-teal-200 text-xs text-teal-800 flex items-start gap-2">
            <Sparkles className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
            <div>
              创建副本会生成一个新的资源，并自动复制所有关联的课后反思。
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!basketEditTarget}
        onClose={() => { if (!basketEditSaving) setBasketEditTarget(null); }}
        title="编辑资源属性"
        description="查看完整资源内容，并修改关联的章节课、知识点和思想方法。"
        size="full"
        className="max-w-7xl"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setBasketEditTarget(null)} disabled={basketEditSaving}>取消</Button>
            <Button variant="gold" onClick={() => void saveBasketResourceProperties()} loading={basketEditSaving} disabled={basketEditLoading || !chapterTree || !knowledgeTree || !methodTree}>
              保存属性
            </Button>
          </div>
        }
      >
        {basketEditTarget && (
          <div className="grid max-h-[70vh] min-h-0 gap-5 overflow-y-auto lg:h-[70vh] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:overflow-hidden">
            <div className="min-h-0 lg:overflow-y-auto lg:pr-1">
              {basketEditTarget.type === "question" ? (
                basketQuestions.find((item) => item.id === basketEditTarget.id) && (
                  <ResourcePropertyPreview
                    key={basketEditTarget.id}
                    type="question"
                    resource={basketQuestions.find((item) => item.id === basketEditTarget.id)!}
                  />
                )
              ) : (
                basketMaterials.find((item) => item.id === basketEditTarget.id) && (
                  <ResourcePropertyPreview
                    key={basketEditTarget.id}
                    type="material"
                    resource={basketMaterials.find((item) => item.id === basketEditTarget.id)!}
                  />
                )
              )}
            </div>
            <div className="flex min-h-[380px] min-w-0 flex-col overflow-hidden rounded-lg border border-ink-200">
              <div role="tablist" aria-label="资源属性目录" className="grid grid-cols-3 gap-2 border-b border-ink-100 bg-mist/30 p-3">
                {([
                  { kind: "chapter", label: "章节课", count: basketEditChapterIds.length },
                  { kind: "knowledge", label: "知识点", count: basketEditKnowledgeIds.length },
                  { kind: "method", label: "思想方法", count: basketEditMethodIds.length },
                ] as const).map(({ kind, label, count }) => (
                  <button
                    key={kind}
                    type="button"
                    role="tab"
                    aria-selected={basketEditDirectoryTab === kind}
                    onClick={() => setBasketEditDirectoryTab(kind)}
                    className={cn(
                      "min-w-0 rounded-lg border px-2 py-3 text-center text-sm transition-colors",
                      basketEditDirectoryTab === kind
                        ? "border-gold-400 bg-gold-50 font-semibold text-gold-800"
                        : "border-ink-200 bg-paper text-ink-600 hover:border-gold-200 hover:bg-mist/60",
                    )}
                  >
                    <span className="block">{label}</span>
                    <span className="mt-1 block text-xs font-normal text-ink-500">已选 {count}</span>
                  </button>
                ))}
              </div>
              <div role="tabpanel" aria-label={basketEditDirectoryTab === "chapter" ? "章节课" : basketEditDirectoryTab === "knowledge" ? "知识点" : "思想方法"} className="min-h-0 flex-1 overflow-y-auto p-3">
                {basketEditLoading || !chapterTree || !knowledgeTree || !methodTree ? (
                  <div className="flex justify-center py-10"><Spinner size={24} /></div>
                ) : (
                  <SearchableTree
                    key={basketEditDirectoryTab}
                    data={basketEditDirectoryTab === "chapter" ? chapterTree : basketEditDirectoryTab === "knowledge" ? knowledgeTree : methodTree}
                    title={basketEditDirectoryTab === "chapter" ? "章节课" : basketEditDirectoryTab === "knowledge" ? "知识点" : "思想方法"}
                    accent={basketEditDirectoryTab === "chapter" ? "gold" : "teal"}
                    checkable
                    cascadeCheck={false}
                    checkedIds={basketEditDirectoryTab === "chapter" ? basketEditChapterIds : basketEditDirectoryTab === "knowledge" ? basketEditKnowledgeIds : basketEditMethodIds}
                    onCheck={basketEditDirectoryTab === "chapter" ? setBasketEditChapterIds : basketEditDirectoryTab === "knowledge" ? setBasketEditKnowledgeIds : setBasketEditMethodIds}
                    searchPlaceholder={basketEditDirectoryTab === "chapter" ? "搜索章节课..." : basketEditDirectoryTab === "knowledge" ? "搜索知识点..." : "搜索思想方法..."}
                    treeMaxHeightClassName="max-h-[45vh] overflow-y-auto"
                  />
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* 新建资源篮弹窗 */}
      <Modal
        open={creatingBasket}
        onClose={() => {
          setCreatingBasket(false);
          setNewBasketName("");
          setNewBasketClassIds([]);
          setNewBasketStudentIds([]);
        }}
        size="lg"
        title="新建资源篮"
        description="创建资源篮并选择它面向的班级或具体学生"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setCreatingBasket(false);
                setNewBasketName("");
                setNewBasketClassIds([]);
                setNewBasketStudentIds([]);
              }}
            >
              取消
            </Button>
            <Button
              variant="gold"
              onClick={handleCreateBasket}
              loading={isCreatingBasket}
              disabled={!newBasketName.trim() || newBasketClassIds.length + newBasketStudentIds.length === 0}
            >
              创建
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Input
            label="资源篮名称"
            value={newBasketName}
            onChange={(e) => setNewBasketName(e.target.value)}
            placeholder="输入资源篮名称"
            autoFocus
          />
          <BasketAudiencePicker
            classes={audienceClasses}
            students={audienceStudents}
            classIds={newBasketClassIds}
            studentIds={newBasketStudentIds}
            onChange={({ classIds, studentIds }) => {
              setNewBasketClassIds(classIds);
              setNewBasketStudentIds(studentIds);
            }}
          />
        </div>
      </Modal>

      <Modal
        open={editingBasketAudience}
        onClose={() => {
          setEditingBasketAudience(false);
          setEditingBasketAudienceId(null);
        }}
        size="lg"
        title="调整资源篮使用对象"
        description={editingBasketAudienceBasket ? `资源篮：${editingBasketAudienceBasket.name}` : undefined}
        footer={
          <div className="flex items-center justify-between w-full">
            <Button
              variant="ghost"
              onClick={() => {
                setDraftBasketClassIds([]);
                setDraftBasketStudentIds([]);
              }}
            >
              清空选择
            </Button>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setEditingBasketAudience(false);
                  setEditingBasketAudienceId(null);
                }}
              >
                取消
              </Button>
              <Button variant="gold" onClick={handleSaveBasketAudience} loading={savingBasketAudience}>
                保存
              </Button>
            </div>
          </div>
        }
      >
        <BasketAudiencePicker
          classes={audienceClasses}
          students={audienceStudents}
          classIds={draftBasketClassIds}
          studentIds={draftBasketStudentIds}
          onChange={({ classIds, studentIds }) => {
            setDraftBasketClassIds(classIds);
            setDraftBasketStudentIds(studentIds);
          }}
        />
      </Modal>

    </div>
  );
}

// ============ 题目列表项组件 ============
interface QuestionListItemProps {
  question: Question;
  expanded: boolean;
  onToggle: () => void;
  onShare: () => void;
  onDelete: () => void;
}

export function QuestionListItem({ question, expanded, onToggle, onShare, onDelete }: QuestionListItemProps) {
  const { teacher } = useAuthStore();
  const { getLabel: getQuestionTypeLabel } = useQuestionTypeOptions(teacher?.schoolId, teacher?.subject);
  const difficultyVariant =
    question.difficulty <= 2
      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
      : question.difficulty <= 3
        ? "bg-amber-50 text-amber-700 border border-amber-200"
        : "bg-red-50 text-red-700 border border-red-200";

  return (
    <div className="card-base p-4 hover:shadow-cardHover transition-all group">
      <div className="flex items-start gap-3">
        <button
          onClick={onToggle}
          className="mt-0.5 p-0.5 rounded text-ink-400 hover:bg-mist hover:text-ink-700 flex-shrink-0"
          title={expanded ? "收起" : "展开"}
        >
          {expanded
            ? <ChevronDown className="w-4 h-4" />
            : <ChevronRight className="w-4 h-4" />}
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap gap-1.5 mb-2">
            <span className="tag-ink">{getQuestionTypeLabel(question.type)}</span>
            <span className={cn("tag-base", difficultyVariant)}>
              {difficultyLabel[question.difficulty]}
            </span>
            {question.duplicateHash && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-purple-50 text-purple-700 border border-purple-200">
                <Sparkles className="w-3 h-3" />
                已查重
              </span>
            )}
            {question.isShared && <span className="tag-teal">共享</span>}
            {question.recommendation >= 4 && <span className="tag-gold">推荐</span>}
          </div>

          <div
            className="text-sm text-ink-900 leading-relaxed mb-1"
            onClick={onToggle}
            role="button"
          >
            <MathHtml emphasizeEnglishQuestions={question.subject === "英语" || teacher?.subject === "英语"} geographyLabels={question.subject?.trim() === "地理"} geographyChoiceGroup={isGeographyChoiceGroup(question.stem, question.type, question.subject)} className="whitespace-pre-wrap">{question.stem}</MathHtml>
          </div>

          {question.options && question.options.length > 0 && expanded && (
            <div
              data-testid={`resource-question-options-${question.id}`}
              className={cn(
                "mb-2 mt-2 grid gap-x-4 gap-y-1.5 rounded bg-mist/40 p-2 text-xs text-ink-600",
                getQuestionOptionGridColumns(question.options),
              )}
            >
              {question.options.map((opt, i) => (
                <div key={i} className="flex min-w-0 items-start gap-1">
                  <span className={`font-mono font-semibold flex-shrink-0 ${question.subject === "英语" || teacher?.subject === "英语" ? ["text-blue-700", "text-emerald-700", "text-amber-700", "text-violet-700"][i % 4] : ""}`}>{String.fromCharCode(65 + i)}.</span>
                  <MathHtml className="min-w-0 flex-1 break-all whitespace-pre-wrap">{opt}</MathHtml>
                </div>
              ))}
            </div>
          )}

          {expanded && (
            <div className="text-xs text-ink-600 space-y-1.5 mt-2 bg-mist/40 p-2 rounded">
              <div>
                <span className="text-ink-400">答案：</span>
                <MathHtml className="question-answer-content text-ink-800">{alignGeographyQuestionAnswer(question.stem, question.answer, question.type, question.subject)}</MathHtml>
              </div>
              {question.analysis && (
                <div>
                  <span className="text-ink-400">解析：</span>
                  <MathHtml className="text-ink-700">{alignGeographyQuestionAnswer(question.stem, question.analysis, question.type, question.subject)}</MathHtml>
                </div>
              )}
              {question.remark && (
                <div>
                  <span className="text-ink-400">备注：</span>
                  <span className="text-ink-700">{question.remark}</span>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-3 flex-wrap text-xs text-ink-400 mt-2">
            <span>使用 {question.usageCount} 次</span>
            {question.grade && <span>年级：{question.grade}</span>}
            <span className="ml-auto">{timeAgo(question.updatedAt)}</span>
          </div>
        </div>
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={onToggle}
            className="p-1.5 rounded text-ink-400 hover:bg-mist hover:text-ink-700"
            title="查看详情"
          >
            <Eye className="w-4 h-4" />
          </button>
          <button
            onClick={onShare}
            className="p-1.5 rounded text-ink-400 hover:bg-teal-50 hover:text-teal-700"
            title="分享"
          >
            <Share2 className="w-4 h-4" />
          </button>
          <button
            onClick={onDelete}
            className="p-1.5 rounded text-ink-400 hover:bg-red-50 hover:text-red-600"
            title="删除"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ============ 资源卡片组件 ============
interface ResourceCardProps {
  title: string;
  cover?: React.ReactNode;
  titleIcon?: React.ReactNode;
  titleActions?: React.ReactNode;
  primaryActions?: React.ReactNode;
  chapterNames?: string[];
  knowledgeNames?: string[];
  description?: string;
  studentProgress?: string;
  annotationSummary?: ExamPaper["annotationSummary"];
  annotationActions?: React.ReactNode;
  remark?: string;
  meta: { label: string; value: string }[];
  content?: string;
  updatedAt: string;
  onClick?: () => void;
  onRename?: (title: string) => void | Promise<void>;
  onEditProperties?: () => void;
  onShare?: () => void;
  onDelete?: () => void;
  onAddToLesson?: () => void;
  onAddToPersonalLesson?: () => void;
  lessonActionLabel?: string;
  onAddToPrep?: () => void;
  onDuplicate?: () => void;
  onExplanationVideo?: () => void;
  onConvertToExamPaper?: () => void;
  onViewReflections?: () => void;
  reflections?: Reflection[];
  fileUrl?: string;
  type?: string;
  showAddToLesson?: boolean;
  showAddToBasket?: boolean;
  basketResourceType?: "material" | "courseware";
  basketResourceId?: string;
  onBasketChanged?: () => void;
  className?: string;
  titleBadge?: { text: string; variant: "gold" | "teal" | "ink" | "red" | "green" | "amber" | "default" };
  selected?: boolean;
  donated?: boolean;
  donationLocked?: boolean;
  onToggleSelection?: () => void;
  alwaysShowActions?: boolean;
  compactActions?: boolean;
  configurableActions?: boolean;
  detailsPresentation?: "inline" | "titleTooltip";
  additionalActions?: ConfigurableResourceAction[];
}

export function ResourceCard({ title, cover, titleIcon, titleActions, primaryActions, chapterNames, knowledgeNames, description, studentProgress, annotationSummary, annotationActions, remark, meta, content, updatedAt, onClick, onRename, onEditProperties, onShare, onDelete, onAddToLesson, onAddToPersonalLesson, lessonActionLabel = "添加到上课", onAddToPrep, onDuplicate, onExplanationVideo, onConvertToExamPaper, onViewReflections, reflections, fileUrl, type, showAddToLesson, showAddToBasket, basketResourceType, basketResourceId, onBasketChanged, className, titleBadge, selected, donated, donationLocked, onToggleSelection, alwaysShowActions, compactActions, configurableActions, detailsPresentation = "inline", additionalActions = [] }: ResourceCardProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [knowledgeExpanded, setKnowledgeExpanded] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [titleDraft, setTitleDraft] = useState(title);
  const [savingTitle, setSavingTitle] = useState(false);
  const isImage = type === "image";
  const isAudio = type === "audio";
  const isVideo = type === "video";
  const isMediaPreviewable = isImage || isAudio || isVideo;
  const isKnowledgeBlock = type === "knowledgeBlock";
  const handlePreviewOpen = () => setPreviewOpen(true);
  const previewLabel = isImage ? "预览图片" : isAudio ? "预览音频" : "预览视频";
  const toggleKnowledge = () => setKnowledgeExpanded((expanded) => !expanded);
  const primaryClick = isKnowledgeBlock
    ? toggleKnowledge
    : onClick || (isMediaPreviewable ? handlePreviewOpen : undefined);
  const reflectionCount = reflections?.length || 0;
  const latestReflection = reflections?.[0];
  const actionButtonPadding = compactActions ? "p-1" : "p-1.5";
  const actionIconSize = compactActions ? "w-3.5 h-3.5" : "w-4 h-4";
  const titleDetails = [
    ...meta.map((item) => `${item.label}：${item.value}`),
    `更新：${timeAgo(updatedAt)}`,
  ].join("\n");
  const resourceActions: ConfigurableResourceAction[] = [
    ...(onClick ? [{
      key: "view",
      label: "查看/编辑",
      icon: <Eye />,
      onClick,
    }] : []),
    ...(onEditProperties ? [{
      key: "rename",
      label: "修改属性",
      ariaLabel: `修改属性：${title}`,
      icon: <Pencil />,
      onClick: onEditProperties,
      tone: "gold" as const,
    }] : onRename ? [{
      key: "rename",
      label: "修改名称",
      ariaLabel: `修改名称：${title}`,
      icon: <Pencil />,
      onClick: () => {
        setTitleDraft(title);
        setRenaming(true);
      },
      disabled: renaming || savingTitle,
      tone: "gold" as const,
    }] : []),
    ...((isMediaPreviewable || isKnowledgeBlock) ? [{
      key: "preview",
      label: isMediaPreviewable ? previewLabel : knowledgeExpanded ? "收起知识块" : "展开知识块",
      icon: <Eye />,
      onClick: isMediaPreviewable ? handlePreviewOpen : toggleKnowledge,
      tone: "gold" as const,
    }] : []),
    ...(onShare ? [{
      key: "share",
      label: "分享",
      icon: <Share2 />,
      onClick: onShare,
      tone: "teal" as const,
    }] : []),
    ...(onAddToPrep ? [{
      key: "addToPrep",
      label: "添加到集体备课",
      icon: <Users />,
      onClick: onAddToPrep,
      tone: "amber" as const,
    }] : []),
    ...(onExplanationVideo ? [{
      key: "explanationVideo",
      label: "讲解视频",
      icon: <Video />,
      onClick: onExplanationVideo,
      tone: "violet" as const,
    }] : []),
    ...(showAddToLesson && onAddToLesson ? [{
      key: "addToLesson",
      label: lessonActionLabel,
      icon: <PlayCircle />,
      onClick: onAddToLesson,
      tone: "gold" as const,
    }] : []),
    ...(onAddToPersonalLesson ? [{
      key: "addToPersonalLesson",
      label: "添加到个人上课",
      icon: <Users />,
      onClick: onAddToPersonalLesson,
      tone: "teal" as const,
    }] : []),
    ...(onConvertToExamPaper ? [{
      key: "convertToExamPaper",
      label: "转试卷",
      icon: <FileSpreadsheet />,
      onClick: onConvertToExamPaper,
      tone: "gold" as const,
    }] : []),
    ...(onDuplicate ? [{
      key: "duplicate",
      label: "创建副本",
      icon: <Copy />,
      onClick: onDuplicate,
      tone: "indigo" as const,
    }] : []),
    ...additionalActions,
    ...(onDelete ? [{
      key: "delete",
      label: "删除",
      icon: <Trash2 />,
      onClick: onDelete,
      tone: "danger" as const,
    }] : []),
  ];

  useEffect(() => {
    if (!renaming) setTitleDraft(title);
  }, [renaming, title]);

  const beginRename = () => {
    setTitleDraft(title);
    setRenaming(true);
  };

  const cancelRename = () => {
    setTitleDraft(title);
    setRenaming(false);
  };

  const saveTitle = async () => {
    const nextTitle = titleDraft.trim();
    if (!nextTitle) {
      toast.warning("文档名称不能为空");
      return;
    }
    if (nextTitle === title) {
      setRenaming(false);
      return;
    }

    setSavingTitle(true);
    try {
      await onRename?.(nextTitle);
      setRenaming(false);
    } catch {
      // 页面级回调负责显示具体错误；保留编辑态便于用户修正或重试。
    } finally {
      setSavingTitle(false);
    }
  };

  return (
    <>
      <div className={cn(
        "card-base p-4 hover:shadow-cardHover transition-all group",
        selected && "ring-2 ring-gold-300/60 bg-gold-50/20",
        className,
      )}>
        {cover}
        <div data-testid="resource-card-main-row" className={cn("flex items-start gap-3", cover && "flex-wrap")}>
          {onToggleSelection && (
            <button
              onClick={onToggleSelection}
              className={cn(
                "mt-0.5 rounded p-0.5 flex-shrink-0 transition-colors",
                selected ? "text-gold-600" : "text-ink-300 hover:text-gold-600",
              )}
              aria-label={selected ? `取消选择资源：${title}` : `选择资源：${title}`}
              title={selected ? "取消选择" : "选择资源"}
            >
              {selected
                ? <CheckSquare className="w-4 h-4" />
                : <Square className="w-4 h-4" />}
            </button>
          )}
          {!cover && isImage && fileUrl && (
            <MaterialImageThumbnail
              title={title}
              fileUrl={fileUrl}
              onOpen={handlePreviewOpen}
              className="h-20 w-20"
            />
          )}
          <div className="flex-1 min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-2" data-testid="resource-card-title-row">
              {renaming ? (
                <div className="flex min-w-[16rem] flex-1 items-center gap-1.5">
                  <input
                    autoFocus
                    aria-label={`修改文档名称：${title}`}
                    value={titleDraft}
                    onChange={(event) => setTitleDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void saveTitle();
                      } else if (event.key === "Escape") {
                        event.preventDefault();
                        cancelRename();
                      }
                    }}
                    disabled={savingTitle}
                    className="h-8 min-w-0 flex-1 rounded-md border border-gold-300 bg-paper px-2 text-sm font-medium text-ink-900 outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-100"
                  />
                  <button
                    type="button"
                    onClick={() => void saveTitle()}
                    disabled={savingTitle}
                    className="rounded p-1.5 text-teal-700 hover:bg-teal-50 disabled:cursor-wait disabled:opacity-50"
                    title="保存名称"
                    aria-label="保存名称"
                  >
                    {savingTitle ? <Spinner size={14} /> : <Check className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={cancelRename}
                    disabled={savingTitle}
                    className="rounded p-1.5 text-ink-400 hover:bg-mist hover:text-ink-700 disabled:opacity-50"
                    title="取消修改"
                    aria-label="取消修改"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div
                  data-testid="resource-card-title"
                  className={cn("font-medium text-ink-900 flex min-w-0 items-center gap-2", primaryClick && "cursor-pointer hover:text-gold-700")}
                  onClick={primaryClick}
                  title={detailsPresentation === "titleTooltip" ? titleDetails : undefined}
                >
                  {titleIcon}
                  <span className="truncate">{title}</span>
                  {titleBadge && <Badge variant={titleBadge.variant}>{titleBadge.text}</Badge>}
                </div>
              )}
              {titleActions && (
                <div className="flex items-center gap-2" data-testid="resource-card-title-actions">
                  {titleActions}
                </div>
              )}
            </div>
            {annotationSummary && (
              <div className="mb-1">{annotationActions || <QuestionAnnotationSummary summary={annotationSummary} />}</div>
            )}
            {chapterNames && chapterNames.length > 0 && (
              <div data-testid="resource-card-chapters" className="mb-1 text-xs text-ink-600" title={chapterNames.join("、")}>
                <span className="text-ink-400">章节课：</span>{chapterNames.join("、")}
              </div>
            )}
            {knowledgeNames && knowledgeNames.length > 0 && (
              <div data-testid="resource-card-knowledge" className="mb-1 text-xs text-ink-600" title={knowledgeNames.join("、")}>
                <span className="text-ink-400">知识点：</span>{knowledgeNames.join("、")}
              </div>
            )}
            {remark?.trim() && (
              <div data-testid="resource-card-remark" className="mb-1 text-xs text-ink-600 line-clamp-2">
                <span className="text-ink-400">备注：</span>{remark.trim()}
              </div>
            )}
            {description && (
              <div className={cn("text-xs text-ink-500 line-clamp-1", studentProgress ? "mb-1" : "mb-2")}>{description}</div>
            )}
            {studentProgress && (
              <div data-testid="resource-card-student-progress" className="mb-2 text-xs text-ink-600">
                {studentProgress}
              </div>
            )}
            {content && !isImage && (
              isKnowledgeBlock ? (
                <button
                  type="button"
                  aria-label={`${knowledgeExpanded ? "收起" : "展开"}知识块：${title}`}
                  aria-expanded={knowledgeExpanded}
                  onClick={toggleKnowledge}
                  className="mb-2 w-full rounded bg-mist/40 p-2 text-left text-xs leading-relaxed text-ink-600 transition-colors hover:bg-mist/70 hover:text-ink-800"
                >
                  <MathHtml className={cn("whitespace-pre-wrap", !knowledgeExpanded && "line-clamp-3")}>
                    {content}
                  </MathHtml>
                </button>
              ) : (
                <div className="mb-2 rounded bg-mist/40 p-2 text-xs leading-relaxed text-ink-600 line-clamp-2">
                  {content}
                </div>
              )
            )}
            {/* 关联课后反思预览 */}
            {reflectionCount > 0 && (
              <div
                onClick={onViewReflections}
                className="mb-2 p-2 rounded-md bg-gold-50/60 border border-gold-200 cursor-pointer hover:bg-gold-50 transition-colors"
              >
                <div className="flex items-center gap-1.5 text-xs text-gold-800 mb-0.5">
                  <MessageSquareText className="w-3.5 h-3.5" />
                  <span className="font-medium">课后反思 · {reflectionCount} 条</span>
                  {latestReflection?.rating && (
                    <span className="flex items-center gap-0.5 ml-1">
                      <Star className="w-3 h-3 fill-gold-500 text-gold-500" />
                      <span>{latestReflection.rating}</span>
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-ink-600 line-clamp-1 pl-5">
                  {latestReflection?.content}
                </div>
              </div>
            )}
          </div>
          <div className={cn("flex items-start flex-shrink-0", cover && "w-full flex-wrap", compactActions ? "gap-1" : "gap-2")}>
            {donated && <Badge variant="teal">已捐赠</Badge>}
            {donationLocked && <Badge variant="ink">平台副本</Badge>}
            <div
              data-testid="resource-card-actions"
              className={cn(
                "flex items-center transition-opacity",
                cover && "flex-wrap",
                compactActions ? "gap-0.5" : "gap-1",
                alwaysShowActions ? "opacity-100" : "opacity-0 group-hover:opacity-100",
              )}
            >
            {configurableActions ? (
              <ConfigurableResourceActions actions={resourceActions} compact={compactActions} />
            ) : (
              <>
            {onClick && (
              <button
                onClick={onClick}
                className={cn(actionButtonPadding, "rounded text-ink-400 hover:bg-mist hover:text-ink-700")}
                title="查看/编辑"
              >
                <Eye className={actionIconSize} />
              </button>
            )}
            {onEditProperties ? (
              <button
                onClick={onEditProperties}
                className={cn(actionButtonPadding, "rounded text-ink-400 hover:bg-gold-50 hover:text-gold-700")}
                title="修改属性"
                aria-label={`修改属性：${title}`}
              >
                <Pencil className={actionIconSize} />
              </button>
            ) : onRename && (
              <button
                onClick={beginRename}
                disabled={renaming || savingTitle}
                className={cn(actionButtonPadding, "rounded text-ink-400 hover:bg-gold-50 hover:text-gold-700 disabled:opacity-40")}
                title="修改名称"
                aria-label={`修改名称：${title}`}
              >
                <Pencil className={actionIconSize} />
              </button>
            )}
            {(isMediaPreviewable || isKnowledgeBlock) && (
              <button
                onClick={isMediaPreviewable ? handlePreviewOpen : toggleKnowledge}
                className={cn(actionButtonPadding, "rounded text-ink-400 hover:bg-gold-50 hover:text-gold-600")}
                title={isMediaPreviewable ? previewLabel : knowledgeExpanded ? "收起知识块" : "展开知识块"}
              >
                <Eye className={actionIconSize} />
              </button>
            )}
            {onShare && (
              <button
                onClick={onShare}
                className={cn(actionButtonPadding, "rounded text-ink-400 hover:bg-teal-50 hover:text-teal-700")}
                title="分享"
              >
                <Share2 className={actionIconSize} />
              </button>
            )}
            {onAddToPrep && (
              <button
                onClick={onAddToPrep}
                className={cn(actionButtonPadding, "rounded text-ink-400 hover:bg-amber-50 hover:text-amber-700")}
                title="添加到集体备课"
              >
                <Users className={actionIconSize} />
              </button>
            )}
            {onExplanationVideo && (
              <button
                onClick={onExplanationVideo}
                className={cn(actionButtonPadding, "rounded text-ink-400 hover:bg-violet-50 hover:text-violet-700")}
                title="讲解视频"
              >
                <Video className={actionIconSize} />
              </button>
            )}
            {showAddToLesson && onAddToLesson && (
              <button
                onClick={onAddToLesson}
                className={cn(actionButtonPadding, "rounded text-ink-400 hover:bg-gold-50 hover:text-gold-600")}
                title={lessonActionLabel}
              >
                <PlayCircle className={actionIconSize} />
              </button>
            )}
            {onAddToPersonalLesson && (
              <button
                onClick={onAddToPersonalLesson}
                className={cn(actionButtonPadding, "rounded text-ink-400 hover:bg-teal-50 hover:text-teal-700")}
                title="添加到个人上课"
              >
                <Users className={actionIconSize} />
              </button>
            )}
            {onConvertToExamPaper && (
              <button
                onClick={onConvertToExamPaper}
                className={cn(actionButtonPadding, "rounded text-ink-400 hover:bg-gold-50 hover:text-gold-600")}
                title="转试卷"
              >
                <FileSpreadsheet className={actionIconSize} />
              </button>
            )}
            {onDuplicate && (
              <button
                onClick={onDuplicate}
                className={cn(actionButtonPadding, "rounded text-ink-400 hover:bg-indigo-50 hover:text-indigo-700")}
                title="创建副本"
              >
                <Copy className={actionIconSize} />
              </button>
            )}
            {additionalActions.map((action) => (
              <button
                key={action.key}
                type="button"
                onClick={action.onClick}
                disabled={action.disabled}
                className={cn(
                  actionButtonPadding,
                  "rounded disabled:cursor-not-allowed disabled:opacity-40",
                  action.tone === "amber"
                    ? "text-ink-400 hover:bg-amber-50 hover:text-amber-700"
                    : action.tone === "gold"
                      ? "text-ink-400 hover:bg-gold-50 hover:text-gold-700"
                      : action.tone === "teal"
                        ? "text-ink-400 hover:bg-teal-50 hover:text-teal-700"
                        : action.tone === "danger"
                          ? "text-ink-400 hover:bg-red-50 hover:text-red-600"
                          : "text-ink-400 hover:bg-mist hover:text-ink-700",
                  compactActions ? "[&_svg]:h-3.5 [&_svg]:w-3.5" : "[&_svg]:h-4 [&_svg]:w-4",
                )}
                title={action.label}
                aria-label={action.ariaLabel || action.label}
              >
                {action.icon}
              </button>
            ))}
            {onDelete && (
              <button
                onClick={onDelete}
                className={cn(actionButtonPadding, "rounded text-ink-400 hover:bg-red-50 hover:text-red-600")}
                title="删除"
              >
                <Trash2 className={actionIconSize} />
              </button>
            )}
              </>
            )}
            </div>
          </div>
        </div>
        {detailsPresentation === "inline" && (
          <div
            data-testid="resource-card-details"
            className="mt-2 flex w-full items-center gap-x-4 gap-y-1.5 text-xs text-ink-400"
          >
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1.5">
              {meta.map((m, i) => (
                <span key={i}>
                  <span className="text-ink-300">{m.label}：</span>
                  <span className="text-ink-600">{m.value}</span>
                </span>
              ))}
            </div>
            <span className="flex-shrink-0 text-ink-300">{timeAgo(updatedAt)}</span>
          </div>
        )}
        {showAddToBasket && basketResourceType && basketResourceId && (
          <div className="mt-3 border-t border-ink-50 pt-3">
            <AddToBasketDropdown
              resourceType={basketResourceType}
              resourceId={basketResourceId}
              resourceTitle={title}
              size="sm"
              variant="outline"
              onAdded={onBasketChanged}
            />
          </div>
        )}
        {primaryActions && (
          <div
            data-testid="resource-card-primary-actions"
            className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-ink-50 pt-3"
          >
            {primaryActions}
          </div>
        )}
      </div>

      {isMediaPreviewable && (
        <MaterialPreviewModal
          open={previewOpen}
          onClose={() => setPreviewOpen(false)}
          title={title}
          type={type as MaterialType}
          content={content}
          fileUrl={fileUrl}
        />
      )}
    </>
  );
}

function basketProgressNodeMap(root: TreeNode | null): Map<string, TreeNode> {
  const result = new Map<string, TreeNode>();
  const walk = (node: TreeNode) => {
    result.set(node.id, node);
    node.children.forEach(walk);
  };
  if (root) walk(root);
  return result;
}

function BasketDirectoryMastery({
  label, ids, names, progress, audienceStudentCount, loading,
}: {
  label: string;
  ids: string[];
  names: Map<string, string>;
  progress: Map<string, TreeNode>;
  audienceStudentCount: number;
  loading: boolean;
}) {
  return (
    <div className="mt-2 pt-2 border-t border-ink-100/80">
      <div className="text-[11px] text-ink-400 mb-1.5">{label}掌握情况</div>
      <div className="flex flex-wrap gap-1.5">
        {ids.map((id) => {
          const node = progress.get(id);
          const rate = node?.masteryRate;
          const level = rate === undefined ? null
            : rate >= 0.8 ? "mastered" : rate >= 0.6 ? "basic" : "weak";
          const presentation = level ? masteryPresentation[level] : null;
          return (
            <span key={id} className={cn(
              "inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px]",
              presentation?.className || "border-ink-100 bg-mist text-ink-500",
            )}>
              <span>{names.get(id) || node?.name || `未命名${label}`}</span>
              <span className="font-medium">
                {audienceStudentCount === 0 ? "未选择对象"
                  : loading ? "统计中"
                    : rate === undefined ? "暂无数据"
                      : `${presentation?.label} ${Math.round(rate * 100)}%`}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

interface BasketMaterialListItemProps {
  material: Material;
  selected: boolean;
  onToggleSelection: () => void;
  onEdit?: () => void;
  onRemove: () => void;
}

export function BasketMaterialListItem({
  material,
  selected,
  onToggleSelection,
  onEdit,
  onRemove,
}: BasketMaterialListItemProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [knowledgeExpanded, setKnowledgeExpanded] = useState(false);
  const isImage = material.type === "image";
  const isAudio = material.type === "audio";
  const isVideo = material.type === "video";
  const isMediaPreviewable = isImage || isAudio || isVideo;
  const isKnowledgeBlock = material.type === "knowledgeBlock";
  const openPreview = () => setPreviewOpen(true);
  const toggleKnowledge = () => setKnowledgeExpanded((expanded) => !expanded);
  const primaryClick = isKnowledgeBlock ? toggleKnowledge : isMediaPreviewable ? openPreview : undefined;

  return (
    <>
      <div
        className={cn(
          "flex items-start gap-3 rounded-md border p-3 transition-all",
          selected
            ? "border-gold-300 bg-gold-50/50"
            : "border-ink-100 hover:border-ink-200",
        )}
      >
        <button
          type="button"
          onClick={onToggleSelection}
          className="mt-0.5 flex-shrink-0"
          aria-label={selected ? `取消选择素材：${material.title}` : `选择素材：${material.title}`}
        >
          {selected ? (
            <CheckSquare className="h-4 w-4 text-gold-600" />
          ) : (
            <Square className="h-4 w-4 text-ink-300" />
          )}
        </button>
        {isImage && material.fileUrl && (
          <MaterialImageThumbnail
            title={material.title}
            fileUrl={material.fileUrl}
            onOpen={openPreview}
            className="h-20 w-20"
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-2">
            <span className="tag-teal">{materialTypeLabel[material.type]}</span>
          </div>
          <div
            className={cn(
              "text-sm font-medium text-ink-800",
              (isMediaPreviewable || isKnowledgeBlock) && "cursor-pointer hover:text-gold-700",
            )}
            onClick={primaryClick}
          >
            {material.title}
          </div>
          {material.content && (
            isKnowledgeBlock ? (
              <button
                type="button"
                aria-label={`${knowledgeExpanded ? "收起" : "展开"}知识块：${material.title}`}
                aria-expanded={knowledgeExpanded}
                onClick={toggleKnowledge}
                className="mt-1 w-full text-left text-xs leading-relaxed text-ink-500 hover:text-ink-700"
              >
                <MathHtml className={cn("whitespace-pre-wrap", !knowledgeExpanded && "line-clamp-3")}>
                  {material.content}
                </MathHtml>
              </button>
            ) : (
              <div className="mt-1 text-xs text-ink-500 line-clamp-1">{material.content}</div>
            )
          )}
        </div>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="flex-shrink-0 rounded p-1 text-ink-300 hover:bg-gold-50 hover:text-gold-600"
            title="编辑属性"
            aria-label="编辑素材属性"
          >
            <Pencil className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={onRemove}
          className="flex-shrink-0 rounded p-1 text-ink-300 hover:bg-red-50 hover:text-red-500"
          title="从资源篮移除"
          aria-label="从资源篮移除素材"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {isMediaPreviewable && (
        <MaterialPreviewModal
          open={previewOpen}
          onClose={() => setPreviewOpen(false)}
          title={material.title}
          type={material.type}
          content={material.content}
          fileUrl={material.fileUrl}
        />
      )}
    </>
  );
}

// ============ 筛选下拉组件 ============
function FilterSelect({
  label, value, options, onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={cn(
          "flex items-center gap-1.5 px-2.5 py-1 rounded text-xs border transition-all",
          value
            ? "bg-gold-50 border-gold-300 text-gold-800"
            : "bg-paper border-ink-200 text-ink-600 hover:border-ink-300",
        )}
      >
        <span>{label}</span>
        {value && <span className="font-medium">· {options.find((o) => o.value === value)?.label}</span>}
        <ChevronDown className="w-3 h-3" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute top-full left-0 mt-1 min-w-40 w-max max-w-64 bg-paper border border-ink-100 rounded-lg shadow-lg z-20 py-1 animate-fade-in">
            <button
              onClick={() => { onChange(""); setOpen(false); }}
              className={cn(
                "w-full text-left px-3 py-1.5 text-xs hover:bg-mist transition-colors",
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
                  "w-full text-left px-3 py-1.5 text-xs hover:bg-mist transition-colors",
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
