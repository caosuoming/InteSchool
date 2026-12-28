import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyResourcesPage from "@/pages/resources/MyResourcesPage";
import { useAuthStore } from "@/stores/auth";
import { analyticsService } from "@/services/analytics";
import { basketService } from "@/services/basket";
import { classService } from "@/services/class";
import { coursewareService } from "@/services/courseware";
import { donationService } from "@/services/donation";
import { examPaperService } from "@/services/examPaper";
import { knowledgeService } from "@/services/knowledge";
import { lectureService } from "@/services/lecture";
import { lessonCoursewareService } from "@/services/lessonCourseware";
import { materialService } from "@/services/material";
import { questionService } from "@/services/question";
import { prepService } from "@/services/prep";
import { resourceFolderService } from "@/services/resourceFolder";
import { shareService } from "@/services/share";
import { toast } from "@/stores/ui";
import { mockResourcePage } from "@/test/resource-page-mock";
import { clearResourceCache } from "@/lib/resource-cache";
import type { Courseware, ExamPaper, Lecture, LessonCourseware, Material, Question, Teacher, TreeNode } from "@/types";

const batchQuestion = vi.hoisted(() => ({
  id: "question-1",
  teacherId: "teacher-1",
  schoolId: "school-1",
  type: "single",
  stem: "函数定义题",
  answer: "A",
  analysis: "函数定义",
  chapterIds: ["chapter-existing"],
  knowledgePointIds: ["knowledge-existing"],
  difficulty: 2,
  recommendation: 3,
  usageCount: 0,
  remark: "",
  isShared: false,
  createdAt: "2026-07-30T00:00:00.000Z",
  updatedAt: "2026-07-30T00:00:00.000Z",
}) as Question);

vi.mock("@/hooks/useSchoolResourceOptions", () => ({
  useSchoolResourceOptions: () => ({
    gradeOptions: [{ value: "高一", label: "高一" }, { value: "高二", label: "高二" }],
    schoolYearOptions: [{ value: "2026-2027", label: "2026-2027" }],
    semesterOptions: [{ value: "上学期", label: "上学期" }, { value: "下学期", label: "下学期" }],
    defaultGrade: "高一",
    defaultSchoolYear: "2026-2027",
    defaultSemester: "上学期",
    ready: true,
  }),
}));
vi.mock("@/hooks/useQuestionTypeOptions", () => ({
  useQuestionTypeOptions: () => ({
    getLabel: (value: string) => value,
    options: [{ value: "single", label: "单选" }, { value: "short", label: "简答" }],
  }),
}));
const questionFixtures = vi.hoisted(() => ({
  first: {
    id: "question-1", teacherId: "teacher-1", schoolId: "school-1", type: "short",
    stem: "函数 f(x)=x² 的最小值", answer: "0", analysis: "x=0 时取得", summary: "二次函数",
    chapterIds: [], knowledgePointIds: [], difficulty: 2, recommendation: 3, usageCount: 0,
    remark: "", isShared: false, createdAt: "2026-09-01T00:00:00.000Z", updatedAt: "2026-09-01T00:00:00.000Z",
  } as Question,
  second: {
    id: "question-2", teacherId: "teacher-1", schoolId: "school-1", type: "short",
    stem: "求函数 f(x)=x² 的最小值", answer: "最小值为0", analysis: "配方法", summary: "函数最值",
    chapterIds: [], knowledgePointIds: [], difficulty: 2, recommendation: 3, usageCount: 0,
    remark: "", isShared: false, createdAt: "2026-09-01T00:00:00.000Z", updatedAt: "2026-09-01T00:00:00.000Z",
  } as Question,
}));

vi.mock("@/pages/question-bank/QuestionBankPage", () => ({
  default: ({
    selectedQuestionIds,
    onToggleSelection,
  }: {
    selectedQuestionIds?: Set<string>;
    onToggleSelection?: (question: Question) => void;
  }) => (
    <div>
      题库
      <button type="button" onClick={() => onToggleSelection?.(batchQuestion)}>
        {selectedQuestionIds?.has(batchQuestion.id) ? "取消选择题库题目" : "选择题库题目"}
      </button>
      <button type="button" aria-label="选择题目一" onClick={() => onToggleSelection?.(questionFixtures.first)}>题目一</button>
      <button type="button" aria-label="选择题目二" onClick={() => onToggleSelection?.(questionFixtures.second)}>题目二</button>
    </div>
  ),
}));
vi.mock("@/components/ui/MathHtml", () => ({
  MathHtml: ({ children, className }: { children: string; className?: string }) => (
    <span className={className}>{children}</span>
  ),
}));
vi.mock("@/components/tree/SearchableTree", () => ({
  SearchableTree: ({
    title,
    onCheck,
    onReset,
    showTitle = true,
    editable = false,
  }: {
    title: string;
    onCheck?: (ids: string[]) => void;
    onReset?: () => void;
    showTitle?: boolean;
    editable?: boolean;
  }) => (
    <div data-testid={`searchable-tree-${title}`} data-editable={String(editable)}>
      <button
        type="button"
        aria-label={title.endsWith("目录") ? `勾选${title}` : undefined}
        onClick={() => onCheck?.([title.includes("章节") ? "chapter-new" : title.includes("思想方法") ? "method-new" : "knowledge-new"])}
      >
        {showTitle ? title : "选择"}
      </button>
      {onReset && (
        <button type="button" aria-label={`重置${title}`} onClick={onReset}>
          重置
        </button>
      )}
    </div>
  ),
}));

vi.mock("@/services/question", () => ({
  questionService: {
    listQuestions: vi.fn(),
    getQuestion: vi.fn(),
    updateQuestion: vi.fn(),
    deleteQuestion: vi.fn(),
  },
}));
vi.mock("@/services/prep", () => ({
  prepService: {
    mergeQuestions: vi.fn(),
  },
}));
vi.mock("@/services/examPaper", () => ({
  examPaperService: {
    listPaperPage: vi.fn(), listAnswerSheetPapers: vi.fn(), listPapers: vi.fn(), getAnnotationSummary: vi.fn(),
    getPaper: vi.fn(),
    updatePaper: vi.fn(),
    deletePaper: vi.fn(),
  },
}));
vi.mock("@/services/lecture", () => ({
  lectureService: {
    listLecturePage: vi.fn(), listAnswerSheetPage: vi.fn(), listAnswerSheetLectures: vi.fn(), listLectures: vi.fn(), getAnnotationSummary: vi.fn(),
    getLecture: vi.fn(),
    updateLecture: vi.fn(),
    deleteLecture: vi.fn(),
  },
}));
vi.mock("@/services/lessonCourseware", () => ({
  lessonCoursewareService: { listCoursewares: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/services/courseware", () => ({
  coursewareService: {
    listCoursewarePage: vi.fn(), listCoursewares: vi.fn(),
    getCourseware: vi.fn(),
    updateCourseware: vi.fn(),
    deleteCourseware: vi.fn(),
  },
}));
vi.mock("@/services/material", () => ({
  materialService: {
    listMaterialPage: vi.fn(), listMaterials: vi.fn(),
    getMaterial: vi.fn(),
    updateMaterial: vi.fn(),
    deleteMaterial: vi.fn(),
  },
}));
vi.mock("@/services/donation", () => ({
  donationService: {
    listTeacherDonations: vi.fn(),
    checkDonation: vi.fn(),
    donateResources: vi.fn(),
  },
}));
vi.mock("@/services/knowledge", () => ({
  knowledgeService: {
    getChapterTree: vi.fn(),
    getKnowledgeTree: vi.fn(),
    getErrorReasonTree: vi.fn(),
    getMethodTree: vi.fn(),
  },
}));
vi.mock("@/services/reflection", () => ({
  reflectionService: { listByTeacher: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/services/basket", () => ({
  basketService: { listBaskets: vi.fn(), getBasket: vi.fn() },
}));
vi.mock("@/services/class", () => ({
  classService: {
    listAllClasses: vi.fn().mockResolvedValue([]),
    listAudienceClasses: vi.fn(),
    listMyClasses: vi.fn(),
    listMyStudents: vi.fn(),
    listResourceStudentChoices: vi.fn(),
  },
}));
vi.mock("@/services/school", () => ({ schoolService: { listSchools: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/services/analytics", () => ({
  analyticsService: {
    listUsedDocumentIds: vi.fn().mockResolvedValue([]),
    listAnswerRecordsByStudents: vi.fn().mockResolvedValue([]),
    listPendingQuestionAssignments: vi.fn().mockResolvedValue([]),
  },
}));
vi.mock("@/services/share", () => ({
  shareService: {
    createShare: vi.fn(),
  },
}));
vi.mock("@/services/resourceFolder", () => ({
  resourceFolderService: {
    listFolders: vi.fn(),
    createFolder: vi.fn(),
    updateFolder: vi.fn(),
    swapFolders: vi.fn(),
    deleteFolder: vi.fn(),
    moveResources: vi.fn(),
    removeResource: vi.fn(),
    reorderResources: vi.fn(),
    removeResourceFromAll: vi.fn(),
  },
}));
vi.mock("@/stores/ui", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

const material: Material = {
  id: "material-1",
  teacherId: "teacher-1",
  schoolId: "school-1",
  title: "函数素材",
  description: "用于课堂讲解",
  chapterIds: ["chapter-existing"],
  knowledgePointIds: ["knowledge-existing"],
  grade: "高一",
  schoolYear: "2026-2027",
  semester: "上学期",
  type: "text",
  content: "函数定义",
  tags: [],
  createdAt: "2026-07-30T00:00:00.000Z",
  updatedAt: "2026-07-30T00:00:00.000Z",
};

const videoMaterial: Material = {
  ...material,
  id: "material-2",
  title: "函数讲解视频",
  type: "video",
};

const pptCourseware: Courseware = {
  id: "courseware-1",
  teacherId: "teacher-1",
  schoolId: "school-1",
  title: "函数 PPT",
  chapterIds: [],
  knowledgePointIds: [],
  grade: "高一",
  schoolYear: "2026-2027",
  semester: "上学期",
  type: "ppt",
  content: "",
  tags: [],
  createdAt: "2026-07-30T00:00:00.000Z",
  updatedAt: "2026-07-30T00:00:00.000Z",
};

const pdfCourseware: Courseware = {
  ...pptCourseware,
  id: "courseware-2",
  title: "函数 PDF",
  type: "pdf",
};

const examPaper: ExamPaper = {
  id: "paper-1",
  teacherId: "teacher-1",
  schoolId: "school-1",
  title: "函数单元测验",
  chapterIds: [],
  knowledgePointIds: [],
  grade: "高一",
  schoolYear: "2026-2027",
  semester: "上学期",
  duration: 45,
  totalScore: 100,
  questions: [],
  status: "draft",
  createdAt: "2026-07-30T00:00:00.000Z",
  updatedAt: "2026-07-30T00:00:00.000Z",
};

const examPaperTwo: ExamPaper = {
  ...examPaper,
  id: "paper-2",
  title: "函数综合测验",
  createdAt: "2026-07-31T00:00:00.000Z",
  updatedAt: "2026-07-31T00:00:00.000Z",
};

const answerSheetLecture: Lecture = {
  id: "lecture-answer-sheet",
  teacherId: "teacher-1",
  schoolId: "school-1",
  title: "函数复习讲义",
  chapterIds: ["chapter-existing"],
  knowledgePointIds: [],
  grade: "高一",
  schoolYear: "2026-2027",
  semester: "上学期",
  classIds: [],
  studentIds: [],
  sections: [],
  version: 1,
  status: "draft",
  hasAnswerSheet: true,
  answerSheetCreatedAt: "2026-08-01T00:00:00.000Z",
  createdAt: "2026-07-30T00:00:00.000Z",
  updatedAt: "2026-08-01T00:00:00.000Z",
};

const completedLesson: LessonCourseware = {
  id: "lesson-1",
  teacherId: "teacher-1",
  schoolId: "school-1",
  title: "函数单元测验（上课课件）",
  chapterIds: [],
  knowledgePointIds: [],
  grade: "高一",
  schoolYear: "2026-2027",
  semester: "上学期",
  sourceType: "examPaper",
  sourceId: examPaper.id,
  sourceTitle: examPaper.title,
  slides: [],
  classIds: ["class-1"],
  status: "draft",
  lifecycleStatus: "completed",
  completedAt: "2026-07-30T10:00:00.000Z",
  createdAt: "2026-07-30T00:00:00.000Z",
  updatedAt: "2026-07-30T10:00:00.000Z",
};

const chapterTree: TreeNode = {
  id: "chapter-root",
  name: "全部章节",
  type: "chapter",
  count: 1,
  children: [],
};

const knowledgeTree: TreeNode = {
  id: "knowledge-root",
  name: "全部知识点",
  type: "knowledge",
  count: 1,
  children: [],
};

function renderPage(initialTab: "question" | "material" | "courseware" | "examPaper" | "lecture" | "answerSheet" | "basket" = "material") {
  return render(
    <MemoryRouter>
      <MyResourcesPage initialTab={initialTab} />
    </MemoryRouter>,
  );
}

const resourcePickerClass = {
  id: "class-1", name: "高一（1）班", type: "school" as const, schoolId: "school-1",
  grade: "高一", studentCount: 49, createdBy: "teacher-1", createdAt: "2026-08-01",
};

describe("MyResourcesPage batch actions", () => {
  beforeEach(() => {
    clearResourceCache();
    vi.clearAllMocks();
    vi.mocked(examPaperService.listPaperPage).mockImplementation(async (filter, page, size, sort) => mockResourcePage(await examPaperService.listPapers(filter), filter, page, size, sort, new Set(await analyticsService.listUsedDocumentIds([]))));
    vi.mocked(examPaperService.listAnswerSheetPapers).mockImplementation(async (filter, page, size, sort) => mockResourcePage((await examPaperService.listPapers(filter)).filter((item) => item.hasAnswerSheet), filter, page, size, sort));
    vi.mocked(lectureService.listAnswerSheetPage).mockImplementation(async (filter, page, size, sort) => mockResourcePage([...await examPaperService.listPapers(filter), ...await lectureService.listLectures(filter)].filter((item) => item.hasAnswerSheet), filter, page, size, sort));
    vi.mocked(lectureService.listLecturePage).mockImplementation(async (filter, page, size, sort) => mockResourcePage(await lectureService.listLectures(filter), filter, page, size, sort, new Set(await analyticsService.listUsedDocumentIds([]))));
    vi.mocked(lectureService.listAnswerSheetLectures).mockImplementation(async (filter, page, size, sort) => mockResourcePage((await lectureService.listLectures(filter)).filter((item) => item.hasAnswerSheet), filter, page, size, sort));
    vi.mocked(coursewareService.listCoursewarePage).mockImplementation(async (filter, page, size, sort) => mockResourcePage(await coursewareService.listCoursewares(filter), filter, page, size, sort));
    vi.mocked(materialService.listMaterialPage).mockImplementation(async (filter, page, size, sort) => mockResourcePage(await materialService.listMaterials(filter), filter, page, size, sort));
    vi.mocked(examPaperService.getAnnotationSummary).mockResolvedValue(undefined);
    vi.mocked(lectureService.getAnnotationSummary).mockResolvedValue(undefined);
    useAuthStore.setState({
      teacher: {
        id: "teacher-1",
        schoolId: "school-1",
      } as Teacher,
      loading: false,
      error: null,
    });

    vi.mocked(questionService.listQuestions).mockResolvedValue([]);
    vi.mocked(questionService.getQuestion).mockImplementation(async (id) => {
      if (id === questionFixtures.first.id) return questionFixtures.first as never;
      if (id === questionFixtures.second.id) return questionFixtures.second as never;
      return undefined;
    });
    vi.mocked(prepService.mergeQuestions).mockResolvedValue(undefined);
    vi.mocked(questionService.updateQuestion).mockImplementation(async (id) =>
      (id === "question-1" ? questionFixtures.first : questionFixtures.second));
    vi.mocked(examPaperService.listPapers).mockResolvedValue([]);
    vi.mocked(lectureService.listLectures).mockResolvedValue([]);
    vi.mocked(lessonCoursewareService.listCoursewares).mockResolvedValue([]);
    vi.mocked(coursewareService.listCoursewares).mockResolvedValue([]);
    vi.mocked(materialService.listMaterials).mockResolvedValue([material]);
    vi.mocked(materialService.getMaterial).mockResolvedValue(material);
    vi.mocked(materialService.updateMaterial).mockResolvedValue(material);
    vi.mocked(materialService.deleteMaterial).mockResolvedValue(undefined);
    vi.mocked(shareService.createShare).mockResolvedValue({} as never);
    vi.mocked(resourceFolderService.listFolders).mockResolvedValue([]);
    vi.mocked(resourceFolderService.createFolder).mockImplementation(async (
      teacherId,
      schoolId,
      resourceType,
      name,
      resourceIds,
    ) => ({
      id: "folder-1",
      teacherId,
      schoolId,
      resourceType,
      name,
      resourceIds,
      pinned: false,
      createdAt: "2026-08-10T00:00:00.000Z",
      updatedAt: "2026-08-10T00:00:00.000Z",
    }));
    vi.mocked(donationService.listTeacherDonations).mockResolvedValue([]);
    vi.mocked(donationService.checkDonation).mockResolvedValue({ alreadyDonated: [], conflicts: [] });
    vi.mocked(donationService.donateResources).mockResolvedValue({ created: [], skipped: [] });
    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue(chapterTree);
    vi.mocked(knowledgeService.getErrorReasonTree).mockResolvedValue({ id: "root", name: "全部错因", type: "error", count: 0, children: [] });
    vi.mocked(knowledgeService.getMethodTree).mockResolvedValue({ id: "root", name: "全部思想方法", type: "method", count: 0, children: [] });
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue(knowledgeTree);
    vi.mocked(knowledgeService.getMethodTree).mockResolvedValue({
      id: "root", name: "全部思想方法", type: "method", count: 0, children: [],
    });
    vi.mocked(basketService.listBaskets).mockResolvedValue([]);
    vi.mocked(basketService.getBasket).mockResolvedValue(null);
    vi.mocked(classService.listAllClasses).mockResolvedValue([]);
    vi.mocked(classService.listAudienceClasses).mockResolvedValue([resourcePickerClass]);
    vi.mocked(classService.listMyClasses).mockResolvedValue([resourcePickerClass]);
    vi.mocked(classService.listMyStudents).mockResolvedValue([]);
    vi.mocked(classService.listResourceStudentChoices).mockResolvedValue([]);
    vi.mocked(analyticsService.listUsedDocumentIds).mockResolvedValue([]);
  });

  it("edits basket question properties beside a full preview with card-style directory tabs", async () => {
    const basket = {
      id: "basket-1565",
      teacherId: "teacher-1",
      name: "预览测试资源篮",
      questionIds: ["question-1"],
      materialIds: [],
      createdAt: "2026-11-21T00:00:00.000Z",
      updatedAt: "2026-11-21T00:00:00.000Z",
    };
    const basketQuestion = {
      ...batchQuestion,
      stem: "完整题干",
      options: ["甲选项", "乙选项", "丙选项", "丁选项"],
      answer: "B",
      analysis: "解析保密内容",
      thoughtMethodIds: ["method-existing"],
    };
    vi.mocked(basketService.listBaskets).mockResolvedValue([basket]);
    vi.mocked(basketService.getBasket).mockResolvedValue(basket);
    vi.mocked(questionService.listQuestions).mockResolvedValue([basketQuestion]);
    vi.mocked(questionService.updateQuestion).mockResolvedValue(basketQuestion);

    renderPage("basket");
    fireEvent.click(await screen.findByText("预览测试资源篮"));
    fireEvent.click(await screen.findByRole("button", { name: "编辑题目属性" }));
    const preview = await screen.findByTestId("resource-property-question-preview");
    expect(preview).toHaveTextContent("完整题干");
    expect(preview).toHaveTextContent("丁选项");
    expect(preview).not.toHaveTextContent("解析保密内容");
    const tabs = screen.getByRole("tablist", { name: "资源属性目录" });
    expect(within(tabs).getAllByRole("tab")).toHaveLength(3);
    fireEvent.click(within(tabs).getByRole("tab", { name: /思想方法/ }));
    expect(within(tabs).getByRole("tab", { name: /思想方法/ })).toHaveAttribute("aria-selected", "true");
    await screen.findByRole("tabpanel", { name: "思想方法" });
    await waitFor(() => expect(screen.getByRole("button", { name: "保存属性" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "保存属性" }));
    await waitFor(() => expect(questionService.updateQuestion).toHaveBeenCalledWith("question-1", {
      chapterIds: ["chapter-existing"],
      knowledgePointIds: ["knowledge-existing"],
      thoughtMethodIds: ["method-existing"],
    }));
  });

  it("starts loading a resource tab immediately instead of waiting for search debounce", () => {
    vi.useFakeTimers();
    try {
      renderPage("material");
      expect(materialService.listMaterialPage).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["examPaper", "lecture"] as const)(
    "shows linked chapter names under filenames in the %s library, including multi-selection",
    async (tab) => {
      vi.mocked(knowledgeService.getChapterTree).mockResolvedValue({
        ...chapterTree,
        children: [
          { id: "chapter-existing", name: "函数概念", type: "chapter", count: 0, children: [] },
          { id: "chapter-next", name: "函数单调性", type: "chapter", count: 0, children: [] },
        ],
      });
      const linkedIds = ["chapter-existing", "missing-chapter", "chapter-next"];
      vi.mocked(examPaperService.listPapers).mockResolvedValue(tab === "examPaper"
        ? [{ ...examPaper, chapterIds: linkedIds }, examPaperTwo] : []);
      vi.mocked(lectureService.listLectures).mockResolvedValue(tab === "lecture"
        ? [{ ...answerSheetLecture, chapterIds: linkedIds },
          { ...answerSheetLecture, id: "lecture-without-chapter", title: "没有章节的讲义", chapterIds: [] }]
        : []);

      renderPage(tab);
      const linkedTitle = tab === "examPaper" ? examPaper.title : answerSheetLecture.title;
      const linkedCard = (await screen.findByText(linkedTitle)).closest(".card-base") as HTMLElement;
      await waitFor(() => expect(within(linkedCard).getByTestId("resource-card-chapters"))
        .toHaveTextContent("章节课：函数概念、函数单调性"));
      const chapterLine = within(linkedCard).getByTestId("resource-card-chapters");
      expect(within(linkedCard).getByTestId("resource-card-title-row")
        .compareDocumentPosition(chapterLine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

      const unlinkedTitle = tab === "examPaper" ? examPaperTwo.title : "没有章节的讲义";
      const unlinkedCard = (await screen.findByText(unlinkedTitle)).closest(".card-base") as HTMLElement;
      expect(within(unlinkedCard).queryByTestId("resource-card-chapters")).not.toBeInTheDocument();
    },
  );

  it.each(["examPaper", "lecture"] as const)(
    "shows chapter names from the displayed extracted copy in the %s library",
    async (tab) => {
      vi.mocked(knowledgeService.getChapterTree).mockResolvedValue({
        ...chapterTree,
        children: [{ id: "chapter-existing", name: "导数基础", type: "chapter", count: 0, children: [] }],
      });
      const source = tab === "examPaper" ? examPaper : answerSheetLecture;
      const copy = {
        ...source, id: `extracted-${tab}`, title: "拆解后的文档",
        chapterIds: ["chapter-existing"], isExtractCopy: true, sourceResourceId: source.id,
      };
      vi.mocked(examPaperService.listPapers).mockResolvedValue(tab === "examPaper"
        ? [examPaper, copy as ExamPaper] : []);
      vi.mocked(lectureService.listLectures).mockResolvedValue(tab === "lecture"
        ? [answerSheetLecture, copy as Lecture] : []);

      renderPage(tab);
      const card = (await screen.findByText("拆解后的文档")).closest(".card-base") as HTMLElement;
      await waitFor(() => expect(within(card).getByTestId("resource-card-chapters"))
        .toHaveTextContent("章节课：导数基础"));
    },
  );

  it("shows created answer sheets after the material tab with only the chapter directory", async () => {
    vi.mocked(examPaperService.listPapers).mockResolvedValue([
      { ...examPaper, hasAnswerSheet: true, answerSheetCreatedAt: "2026-08-02T00:00:00.000Z" },
      examPaperTwo,
    ]);
    vi.mocked(lectureService.listLectures).mockResolvedValue([answerSheetLecture]);

    renderPage("answerSheet");

    expect(await screen.findByText("试卷：函数单元测验")).toBeInTheDocument();
    expect(screen.getByText("函数单元测验（答题卡）")).toBeInTheDocument();
    expect(screen.getByText("讲义：函数复习讲义")).toBeInTheDocument();
    expect(screen.getByText("函数复习讲义（答题卡）")).toBeInTheDocument();
    expect(screen.queryByText("试卷：函数综合测验")).not.toBeInTheDocument();

    const materialTab = screen.getByRole("button", { name: "素材库" });
    const answerSheetTab = screen.getByRole("button", { name: "题卡库" });
    expect(materialTab.compareDocumentPosition(answerSheetTab) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(screen.getByTestId("searchable-tree-章节课目录")).toBeInTheDocument();
    expect(screen.queryByTestId("searchable-tree-知识点目录")).not.toBeInTheDocument();
    expect(knowledgeService.getKnowledgeTree).not.toHaveBeenCalled();
  });

  it("shows only the enabled tree in my resources and skips hidden directory loading", async () => {
    useAuthStore.setState({ teacher: {
      ...useAuthStore.getState().teacher!,
      knowledgeTreeEnabled: { chapter: false, knowledge: false, method: true, error: false },
    } });
    renderPage("material");
    expect(await screen.findByRole("button", { name: "思想" })).toHaveTextContent(/^思想$/);
    expect(screen.queryByRole("button", { name: "章节" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "知识" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "错因库" })).not.toBeInTheDocument();
    expect(knowledgeService.getChapterTree).not.toHaveBeenCalled();
    expect(knowledgeService.getKnowledgeTree).not.toHaveBeenCalled();
    expect(knowledgeService.getErrorReasonTree).not.toHaveBeenCalled();
    expect(knowledgeService.getMethodTree).toHaveBeenCalledWith("teacher-1", false);
    expect(screen.queryByRole("button", { name: "仅看未分类" })).not.toBeInTheDocument();
  });

  it("switches resource display modes without losing material metadata or actions", async () => {
    renderPage("material");
    expect(await screen.findByText("函数素材")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "列表模式" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "卡片模式" }));
    expect(screen.getByRole("button", { name: "卡片模式" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "更换封面" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "选择资源：函数素材" })).toBeInTheDocument();
    expect(screen.getByText("高一 · 2026-2027 · 上学期")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "列表模式" }));
    expect(screen.queryByRole("button", { name: "更换封面" })).not.toBeInTheDocument();
    expect(screen.getByText("函数素材")).toBeInTheDocument();
  });

  it("filters materials by the existing material types and places the type filter before grade", async () => {
    vi.mocked(materialService.listMaterials).mockResolvedValue([material, videoMaterial]);

    renderPage("material");

    expect(await screen.findByText("函数素材")).toBeInTheDocument();
    expect(screen.getByText("函数讲解视频")).toBeInTheDocument();

    const typeButton = screen.getByRole("button", { name: "素材类型" });
    const gradeButton = screen.getByRole("button", { name: "年级" });
    expect(typeButton.compareDocumentPosition(gradeButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(typeButton);
    expect(screen.getByRole("button", { name: "文本" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "视频" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "网页" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "PDF" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "图片" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "视频" }));
    expect(screen.queryByText("函数素材")).not.toBeInTheDocument();
    expect(await screen.findByText("函数讲解视频")).toBeInTheDocument();
  });

  it("filters coursewares by the existing courseware types and places the type filter before grade", async () => {
    vi.mocked(coursewareService.listCoursewares).mockResolvedValue([pptCourseware, pdfCourseware]);

    renderPage("courseware");

    expect(await screen.findByText("函数 PPT")).toBeInTheDocument();
    expect(screen.getByText("函数 PDF")).toBeInTheDocument();

    const typeButton = screen.getByRole("button", { name: "课件类型" });
    const gradeButton = screen.getByRole("button", { name: "年级" });
    expect(typeButton.compareDocumentPosition(gradeButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(typeButton);
    expect(screen.getByRole("button", { name: "PPT" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "PDF" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "GeoGebra" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "PDF" }));
    expect(screen.queryByText("函数 PPT")).not.toBeInTheDocument();
    expect(await screen.findByText("函数 PDF")).toBeInTheDocument();
  });

  it("does not preload the outer resource libraries when the embedded question bank is active", async () => {
    renderPage("question");

    expect((await screen.findAllByText("题库")).length).toBeGreaterThan(0);
    await new Promise((resolve) => setTimeout(resolve, 350));

    expect(questionService.listQuestions).not.toHaveBeenCalled();
    expect(lectureService.listLectures).not.toHaveBeenCalled();
    expect(examPaperService.listPapers).not.toHaveBeenCalled();
    expect(coursewareService.listCoursewares).not.toHaveBeenCalled();
    expect(materialService.listMaterialPage).not.toHaveBeenCalled();
    expect(lessonCoursewareService.listCoursewares).not.toHaveBeenCalled();
    // 父页面共享当前章节树，但不预取外层资源列表或未选中的目录。
    expect(knowledgeService.getChapterTree).toHaveBeenCalledTimes(1);
    expect(knowledgeService.getKnowledgeTree).not.toHaveBeenCalled();
    expect(basketService.listBaskets).not.toHaveBeenCalled();
    expect(classService.listMyClasses).not.toHaveBeenCalled();
    expect(classService.listMyStudents).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "选择学生" }));
    await waitFor(() => expect(classService.listMyClasses).toHaveBeenCalledWith("school-1", "teacher-1"));
    expect(classService.listAudienceClasses).toHaveBeenCalledWith("school-1");
    expect(classService.listResourceStudentChoices).toHaveBeenCalledWith();
  });

  it("lazy-loads the knowledge tree and appends a shared knowledge point to selected questions", async () => {
    vi.mocked(questionService.getQuestion).mockResolvedValue(batchQuestion);
    vi.mocked(questionService.updateQuestion).mockResolvedValue({
      ...batchQuestion,
      knowledgePointIds: ["knowledge-existing", "knowledge-new"],
    });

    renderPage("question");
    fireEvent.click(await screen.findByRole("button", { name: "选择题库题目" }));
    fireEvent.change(screen.getByRole("combobox", { name: "选择批量操作" }), {
      target: { value: "knowledge" },
    });

    await waitFor(() => {
      expect(knowledgeService.getKnowledgeTree).toHaveBeenCalledWith("teacher-1", false);
    });
    fireEvent.click(await screen.findByRole("button", { name: "选择知识点" }));
    fireEvent.click(screen.getByRole("button", { name: "确认新增" }));

    await waitFor(() => {
      expect(questionService.updateQuestion).toHaveBeenCalledWith("question-1", {
        knowledgePointIds: ["knowledge-existing", "knowledge-new"],
      });
    });
  });

  it("appends a shared method to selected questions without overwriting the existing methods", async () => {
    useAuthStore.setState({ teacher: { ...useAuthStore.getState().teacher!, knowledgeTreeEnabled: { method: true } } });
    vi.mocked(questionService.getQuestion).mockResolvedValue({
      ...batchQuestion,
      thoughtMethodIds: ["method-existing"],
    });
    vi.mocked(questionService.updateQuestion).mockResolvedValue({
      ...batchQuestion,
      thoughtMethodIds: ["method-existing", "method-new"],
    });

    renderPage("question");
    fireEvent.click(await screen.findByRole("button", { name: "选择题库题目" }));
    fireEvent.change(screen.getByRole("combobox", { name: "选择批量操作" }), {
      target: { value: "method" },
    });
    await waitFor(() => expect(knowledgeService.getMethodTree).toHaveBeenCalledWith("teacher-1", false));
    fireEvent.click(await screen.findByRole("button", { name: "选择思想方法" }));
    fireEvent.click(screen.getByRole("button", { name: "确认新增" }));
    await waitFor(() => expect(questionService.updateQuestion).toHaveBeenCalledWith(
      "question-1", { thoughtMethodIds: ["method-existing", "method-new"] },
    ));
  });

  it("replaces existing question chapters when applying a unified chapter change", async () => {
    vi.mocked(questionService.getQuestion).mockResolvedValue(batchQuestion);
    vi.mocked(questionService.updateQuestion).mockResolvedValue({
      ...batchQuestion,
      chapterIds: ["chapter-new"],
    });

    renderPage("question");
    fireEvent.click(await screen.findByRole("button", { name: "选择题库题目" }));
    fireEvent.change(screen.getByRole("combobox", { name: "选择批量操作" }), {
      target: { value: "chapter" },
    });

    await waitFor(() => {
      expect(knowledgeService.getChapterTree).toHaveBeenCalledWith("teacher-1", false);
    });
    expect(screen.getByRole("heading", { name: "统一修改章节课" })).toBeInTheDocument();
    expect(screen.getByText("所选章节课会替换 1 个资源原有的章节课关联。")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "选择章节课" }));
    fireEvent.click(screen.getByRole("button", { name: "确认修改" }));

    await waitFor(() => {
      expect(questionService.updateQuestion).toHaveBeenCalledWith("question-1", {
        chapterIds: ["chapter-new"],
      });
    });
  });

  it("loads only the active personal resource library without restricting it to the active school", async () => {
    useAuthStore.setState((state) => ({
      ...state,
      teacher: { ...state.teacher!, schoolId: "school-2" } as Teacher,
    }));

    renderPage("material");

    expect(material.schoolId).toBe("school-1");
    expect(await screen.findByText(material.title)).toBeInTheDocument();

    expect(materialService.listMaterialPage).toHaveBeenCalled();
    expect(vi.mocked(materialService.listMaterialPage).mock.calls[0]?.[0]).toMatchObject({ teacherId: "teacher-1" });
    expect(vi.mocked(materialService.listMaterialPage).mock.calls[0]?.[0]).not.toHaveProperty("schoolId");
    expect(lectureService.listLectures).not.toHaveBeenCalled();
    expect(examPaperService.listPapers).not.toHaveBeenCalled();
    expect(coursewareService.listCoursewares).not.toHaveBeenCalled();
    expect(lessonCoursewareService.listCoursewares).not.toHaveBeenCalled();
  });

  it.each(["examPaper", "lecture"] as const)(
    "shows accurate selected-student progress on its own row in the %s library",
    async (tab) => {
      const questionIds = ["q-1", "q-2", "q-3"];
      const paper: ExamPaper = {
        ...examPaper,
        classIds: ["class-1"],
        questions: questionIds.map((questionId, index) => ({
          id: `entry-${index}`, questionId, stem: "测试题", answer: "A", analysis: "", score: 5, type: "single",
        })),
      };
      const lecture: Lecture = {
        ...answerSheetLecture,
        classIds: ["class-1"],
        hasAnswerSheet: false,
        sections: questionIds.map((questionId) => ({
          id: `section-${questionId}`, title: "测试题", type: "question", content: "测试题", questionId, children: [],
        })),
      };
      vi.mocked(examPaperService.listPapers).mockResolvedValue(tab === "examPaper" ? [paper] : []);
      vi.mocked(lectureService.listLectures).mockResolvedValue(tab === "lecture" ? [lecture] : []);
      vi.mocked(classService.listResourceStudentChoices).mockResolvedValue([{
        id: "student-1", name: "测试学生甲", studentNo: "001", classId: "class-1",
        schoolId: "school-1", grade: "高一",
      }]);
      vi.mocked(analyticsService.listAnswerRecordsByStudents).mockResolvedValue([{
        id: "record-1", studentId: "student-1", questionId: "q-1", lectureId: "unrelated-document",
        isCorrect: true, answeredAt: "2026-10-01T00:00:00.000Z",
      }]);
      vi.mocked(analyticsService.listPendingQuestionAssignments).mockResolvedValue([
        { studentId: "student-1", questionId: "q-1" },
        { studentId: "student-1", questionId: "q-2" },
      ]);

      renderPage(tab);
      expect(await screen.findByText(tab === "examPaper" ? paper.title : lecture.title)).toBeInTheDocument();
      expect(screen.queryByTestId("resource-card-student-progress")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "选择学生" }));
      fireEvent.click(await screen.findAllByRole("button", { name: "展开班级 高一（1）班" }).then((items) => items[0]));
      fireEvent.click(await screen.findAllByText("测试学生甲").then((items) => items[0]));
      fireEvent.click(screen.getByRole("button", { name: "确定（1 人）" }));

      await waitFor(() => {
        expect(analyticsService.listAnswerRecordsByStudents).toHaveBeenCalledWith(["student-1"]);
        expect(analyticsService.listPendingQuestionAssignments).toHaveBeenCalledWith(["student-1"]);
        expect(screen.getByTestId("resource-card-student-progress"))
          .toHaveTextContent("做过 1 题 · 待做 1 题 · 未做 1 题");
      });
      const progress = screen.getByTestId("resource-card-student-progress");
      expect(progress.previousElementSibling).toHaveTextContent("适用对象：1 个班级 · 未用");
      fireEvent.click(screen.getByRole("button", { name: /测试学生甲/ }));
      fireEvent.click(screen.getByRole("button", { name: "清空选择" }));
      await waitFor(() => expect(screen.queryByTestId("resource-card-student-progress")).not.toBeInTheDocument());
    },
  );

  it("shows question counts, not student-question attempts, when selecting an entire class", async () => {
    const paper: ExamPaper = {
      ...examPaper,
      questions: ["q-1", "q-2", "q-3", "q-4"].map((questionId) => ({
        id: `entry-${questionId}`, questionId, stem: "测试题", answer: "A", analysis: "", score: 5, type: "single",
      })),
    };
    const students = Array.from({ length: 49 }, (_, index) => ({
      id: `student-${index}`, name: `学生${index}`, studentNo: String(index),
      classId: "class-1", schoolId: "school-1", grade: "高一", status: "active" as const,
    }));
    vi.mocked(examPaperService.listPapers).mockResolvedValue([paper]);
    vi.mocked(classService.listResourceStudentChoices).mockResolvedValue(students);
    vi.mocked(analyticsService.listAnswerRecordsByStudents).mockResolvedValue([{
      id: "record-1", studentId: "student-0", questionId: "q-1", lectureId: "other-document",
      isCorrect: true, answeredAt: "2026-10-01T00:00:00.000Z",
    }]);
    vi.mocked(analyticsService.listPendingQuestionAssignments).mockResolvedValue([
      { studentId: "student-0", questionId: "q-1" },
      { studentId: "student-1", questionId: "q-2" },
      { studentId: "student-2", questionId: "q-2" },
      { studentId: "student-3", questionId: "q-3" },
      { studentId: "student-4", questionId: "q-3" },
    ]);

    renderPage("examPaper");
    expect(await screen.findByText(paper.title)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "选择学生" }));
    fireEvent.click(await screen.findAllByRole("checkbox", { name: "选择班级 高一（1）班" }).then((items) => items[0]));
    fireEvent.click(screen.getByRole("button", { name: "确定（49 人）" }));

    await waitFor(() => {
      expect(analyticsService.listAnswerRecordsByStudents).toHaveBeenCalledWith(students.map((student) => student.id));
      expect(screen.getByTestId("resource-card-student-progress"))
        .toHaveTextContent("做过 1 题 · 待做 2 题 · 未做 1 题");
    });
  });

  it("filters the exam-paper library to issued documents with no recorded answers", async () => {
    const pendingPaper: ExamPaper = {
      ...examPaper,
      id: "paper-pending",
      title: "待做试卷",
      classIds: ["class-1"],
      studentIds: [],
    };
    const usedPaper: ExamPaper = {
      ...examPaperTwo,
      id: "paper-used",
      title: "已做试卷",
      classIds: ["class-1"],
      studentIds: [],
    };
    const unassignedPaper: ExamPaper = {
      ...examPaper,
      id: "paper-unassigned",
      title: "未布置试卷",
      classIds: [],
      studentIds: [],
    };
    vi.mocked(examPaperService.listPapers).mockResolvedValue([pendingPaper, usedPaper, unassignedPaper]);
    vi.mocked(analyticsService.listUsedDocumentIds).mockResolvedValue([usedPaper.id]);

    renderPage("examPaper");

    expect(await screen.findByText(pendingPaper.title)).toBeInTheDocument();
    expect(screen.getByText(usedPaper.title)).toBeInTheDocument();
    expect(screen.getByText(unassignedPaper.title)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "仅看未做" }));

    expect(await screen.findByText(pendingPaper.title)).toBeInTheDocument();
    expect(screen.queryByText(usedPaper.title)).not.toBeInTheDocument();
    expect(screen.queryByText(unassignedPaper.title)).not.toBeInTheDocument();
  });

  it("filters the lecture library to issued documents with no recorded answers", async () => {
    const pendingLecture: Lecture = {
      ...answerSheetLecture,
      id: "lecture-pending",
      title: "待做讲义",
      chapterIds: [],
      classIds: ["class-1"],
      studentIds: [],
      hasAnswerSheet: false,
    };
    const usedLecture: Lecture = {
      ...pendingLecture,
      id: "lecture-used",
      title: "已做讲义",
    };
    const unassignedLecture: Lecture = {
      ...pendingLecture,
      id: "lecture-unassigned",
      title: "未布置讲义",
      classIds: [],
    };
    vi.mocked(lectureService.listLectures).mockResolvedValue([
      pendingLecture,
      usedLecture,
      unassignedLecture,
    ]);
    vi.mocked(analyticsService.listUsedDocumentIds).mockResolvedValue([usedLecture.id]);

    renderPage("lecture");

    expect(await screen.findByText(pendingLecture.title)).toBeInTheDocument();
    expect(screen.getByText(usedLecture.title)).toBeInTheDocument();
    expect(screen.getByText(unassignedLecture.title)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "仅看未做" }));

    expect(await screen.findByText(pendingLecture.title)).toBeInTheDocument();
    expect(screen.queryByText(usedLecture.title)).not.toBeInTheDocument();
    expect(screen.queryByText(unassignedLecture.title)).not.toBeInTheDocument();
  });

  it("marks an exam paper when its linked lesson has been completed", async () => {
    vi.mocked(examPaperService.listPapers).mockResolvedValue([examPaper]);
    vi.mocked(lessonCoursewareService.listCoursewares).mockResolvedValue([completedLesson]);

    renderPage("examPaper");

    expect(await screen.findByText(examPaper.title)).toBeInTheDocument();
    expect(screen.getByText("已上课")).toBeInTheDocument();
    expect(lessonCoursewareService.listCoursewares).toHaveBeenCalledWith(expect.objectContaining({
      teacherId: "teacher-1",
      schoolId: "school-1",
      lifecycleStatus: "completed",
    }));
  });

  it("creates an album from two selected exam papers", async () => {
    vi.mocked(examPaperService.listPapers).mockResolvedValue([examPaper, examPaperTwo]);

    renderPage("examPaper");

    fireEvent.click(await screen.findByRole("button", { name: `选择资源：${examPaper.title}` }));
    fireEvent.click(screen.getByRole("button", { name: `选择资源：${examPaperTwo.title}` }));

    const actionSelect = screen.getByRole("combobox", { name: "选择批量操作" });
    expect(screen.getByRole("option", { name: "创建专辑" })).toBeInTheDocument();
    fireEvent.change(actionSelect, { target: { value: "folder" } });

    fireEvent.change(screen.getByRole("textbox", { name: "专辑名称" }), {
      target: { value: "函数单元资料" },
    });
    fireEvent.click(screen.getByRole("button", { name: "创建" }));

    await waitFor(() => {
      expect(resourceFolderService.createFolder).toHaveBeenCalledWith(
        "teacher-1",
        "school-1",
        "examPaper",
        "函数单元资料",
        ["paper-1", "paper-2"],
      );
    });
    expect(screen.queryByRole("region", { name: "批量操作" })).not.toBeInTheDocument();
  });

  it("adds selected documents to an existing album using only its name", async () => {
    const folder = {
      id: "existing",
      teacherId: "teacher-1",
      schoolId: "school-1",
      resourceType: "examPaper" as const,
      name: "已有专辑",
      resourceIds: [],
      pinned: false,
      createdAt: "2026-08-10T00:00:00.000Z",
      updatedAt: "2026-08-10T00:00:00.000Z",
    };
    vi.mocked(examPaperService.listPapers).mockResolvedValue([examPaper, examPaperTwo]);
    vi.mocked(resourceFolderService.listFolders).mockResolvedValue([folder]);
    vi.mocked(resourceFolderService.moveResources).mockResolvedValue(folder);
    renderPage("examPaper");
    fireEvent.click(await screen.findByRole("button", { name: `选择资源：${examPaper.title}` }));
    fireEvent.click(screen.getByRole("button", { name: `选择资源：${examPaperTwo.title}` }));
    fireEvent.change(screen.getByRole("combobox", { name: "选择批量操作" }), { target: { value: "folderAdd" } });
    expect(screen.getByRole("option", { name: "已有专辑" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "确认" }));
    await waitFor(() => expect(resourceFolderService.moveResources).toHaveBeenCalledWith("existing", [examPaper.id, examPaperTwo.id]));
    await waitFor(() => expect(screen.queryByRole("region", { name: "批量操作" })).not.toBeInTheDocument());
  });

  it("moves albums using the adjacent album id", async () => {
    const folder = {
      id: "first",
      teacherId: "teacher-1",
      schoolId: "school-1",
      resourceType: "examPaper" as const,
      name: "第一专辑",
      resourceIds: [examPaper.id],
      pinned: false,
      createdAt: "2026-08-10T00:00:00.000Z",
      updatedAt: "2026-08-10T00:00:00.000Z",
    };
    vi.mocked(examPaperService.listPapers).mockResolvedValue([examPaper, examPaperTwo]);
    vi.mocked(resourceFolderService.listFolders).mockResolvedValue([folder, {
      ...folder, id: "second", name: "第二专辑", resourceIds: [examPaperTwo.id],
    }]);
    renderPage("examPaper");
    const album = await screen.findByRole("group", { name: "专辑：第一专辑" });
    expect(within(album).getByTitle("上移专辑")).toBeDisabled();
    fireEvent.click(within(album).getByTitle("下移专辑"));
    await waitFor(() => expect(resourceFolderService.swapFolders).toHaveBeenCalledWith("first", "second"));
  });

  it("groups album documents and collapses them from the album name", async () => {
    vi.mocked(examPaperService.listPapers).mockResolvedValue([examPaper, examPaperTwo]);
    vi.mocked(resourceFolderService.listFolders).mockResolvedValue([{
      id: "folder-existing",
      teacherId: "teacher-1",
      schoolId: "school-1",
      resourceType: "examPaper",
      name: "函数资料",
      resourceIds: [examPaper.id, examPaperTwo.id],
      pinned: false,
      createdAt: "2026-08-10T00:00:00.000Z",
      updatedAt: "2026-08-10T00:00:00.000Z",
    }]);

    renderPage("examPaper");

    expect(await screen.findByRole("group", { name: "专辑：函数资料" })).toBeInTheDocument();
    expect(screen.queryByText(examPaper.title)).not.toBeInTheDocument();
    expect(screen.queryByText(examPaperTwo.title)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "函数资料" }));

    expect(await screen.findByText(examPaper.title)).toBeInTheDocument();
    expect(screen.getByText(examPaperTwo.title)).toBeInTheDocument();
  });

  it("keeps albums ahead of standalone documents", async () => {
    const standalone: ExamPaper = {
      ...examPaper,
      id: "paper-standalone",
      title: "最新独立试卷",
      createdAt: "2026-08-12T00:00:00.000Z",
      updatedAt: "2026-08-12T00:00:00.000Z",
    };
    vi.mocked(examPaperService.listPapers).mockResolvedValue([examPaper, examPaperTwo, standalone]);
    vi.mocked(resourceFolderService.listFolders).mockResolvedValue([{
      id: "folder-existing",
      teacherId: "teacher-1",
      schoolId: "school-1",
      resourceType: "examPaper",
      name: "函数资料",
      resourceIds: [examPaper.id, examPaperTwo.id],
      pinned: false,
      createdAt: "2026-08-10T00:00:00.000Z",
      updatedAt: "2026-08-10T00:00:00.000Z",
    }]);

    renderPage("examPaper");

    const standaloneTitle = await screen.findByText(standalone.title);
    const album = screen.getByRole("group", { name: "专辑：函数资料" });
    expect(album.compareDocumentPosition(standaloneTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("removes the legacy pin indicator from albums", async () => {
    const standalone: ExamPaper = {
      ...examPaper,
      id: "paper-standalone",
      title: "最新独立试卷",
      createdAt: "2026-08-12T00:00:00.000Z",
      updatedAt: "2026-08-12T00:00:00.000Z",
    };
    vi.mocked(examPaperService.listPapers).mockResolvedValue([examPaper, examPaperTwo, standalone]);
    vi.mocked(resourceFolderService.listFolders).mockResolvedValue([{
      id: "folder-existing",
      teacherId: "teacher-1",
      schoolId: "school-1",
      resourceType: "examPaper",
      name: "函数资料",
      resourceIds: [examPaper.id, examPaperTwo.id],
      pinned: true,
      createdAt: "2026-08-10T00:00:00.000Z",
      updatedAt: "2026-08-10T00:00:00.000Z",
    }]);

    renderPage("examPaper");

    const album = await screen.findByRole("group", { name: "专辑：函数资料" });
    const standaloneTitle = screen.getByText(standalone.title);
    expect(album.compareDocumentPosition(standaloneTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByLabelText("已置顶")).not.toBeInTheDocument();
  });

  it("donates every album document with the album id", async () => {
    vi.mocked(examPaperService.listPapers).mockResolvedValue([examPaper, examPaperTwo]);
    vi.mocked(resourceFolderService.listFolders).mockResolvedValue([{
      id: "album-existing",
      teacherId: "teacher-1",
      schoolId: "school-1",
      resourceType: "examPaper",
      name: "函数资料",
      resourceIds: [examPaper.id, examPaperTwo.id],
      pinned: false,
      createdAt: "2026-08-10T00:00:00.000Z",
      updatedAt: "2026-08-10T00:00:00.000Z",
    }]);

    renderPage("examPaper");

    fireEvent.click(await screen.findByTitle("捐赠专辑（含全部文档）"));

    await waitFor(() => {
      expect(donationService.checkDonation).toHaveBeenCalledWith(
        "teacher-1",
        "school-1",
        [
          { resourceType: "examPaper", resourceId: examPaper.id, albumId: "album-existing" },
          { resourceType: "examPaper", resourceId: examPaperTwo.id, albumId: "album-existing" },
        ],
      );
      expect(donationService.donateResources).toHaveBeenCalledWith(
        "teacher-1",
        "school-1",
        [
          { resourceType: "examPaper", resourceId: examPaper.id, albumId: "album-existing" },
          { resourceType: "examPaper", resourceId: examPaperTwo.id, albumId: "album-existing" },
        ],
        [],
      );
    });
  });

  it("donates the extracted document version when an album source has been extracted", async () => {
    const extractedPaper: ExamPaper = {
      ...examPaper,
      id: "paper-1-extract",
      title: "函数单元测验（拆解版）",
      isExtractCopy: true,
      sourceResourceId: examPaper.id,
      extractStatus: "done",
      updatedAt: "2026-08-11T00:00:00.000Z",
    };
    vi.mocked(examPaperService.listPapers).mockResolvedValue([examPaper, extractedPaper, examPaperTwo]);
    vi.mocked(resourceFolderService.listFolders).mockResolvedValue([{
      id: "album-extracted",
      teacherId: "teacher-1",
      schoolId: "school-1",
      resourceType: "examPaper",
      name: "函数资料",
      resourceIds: [examPaper.id, examPaperTwo.id],
      pinned: false,
      createdAt: "2026-08-10T00:00:00.000Z",
      updatedAt: "2026-08-10T00:00:00.000Z",
    }]);

    renderPage("examPaper");

    fireEvent.click(await screen.findByTitle("捐赠专辑（含全部文档）"));

    await waitFor(() => {
      expect(donationService.checkDonation).toHaveBeenCalledWith(
        "teacher-1",
        "school-1",
        [
          { resourceType: "examPaper", resourceId: extractedPaper.id, albumId: "album-extracted" },
          { resourceType: "examPaper", resourceId: examPaperTwo.id, albumId: "album-extracted" },
        ],
      );
    });
  });

  it("shows the floating panel only after selecting a resource", async () => {
    renderPage();

    expect(screen.queryByRole("region", { name: "批量操作" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "上传资源" })).not.toBeInTheDocument();

    fireEvent.click(await screen.findByTitle("选择资源"));

    const panel = screen.getByRole("region", { name: "批量操作" });
    expect(panel).toHaveTextContent("取消批量选择");
    const actionSelect = screen.getByRole("combobox", { name: "选择批量操作" });
    expect(actionSelect).toHaveTextContent("批量操作（1）");
    expect(screen.getByRole("option", { name: "批量分享" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "批量删除" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "捐赠到平台" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "统一修改章节课" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "新增统一知识点" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "取消批量选择" }));
    expect(screen.queryByRole("region", { name: "批量操作" })).not.toBeInTheDocument();
  });

  it("keeps the left-side chapter and knowledge trees read-only", async () => {
    renderPage();

    expect(await screen.findByTestId("searchable-tree-章节课目录")).toHaveAttribute("data-editable", "false");

    fireEvent.click(screen.getByRole("button", { name: "知识" }));
    expect(await screen.findByTestId("searchable-tree-知识点目录")).toHaveAttribute("data-editable", "false");
  });

  it("loads only the visible directory and reuses it when switching resource tabs", async () => {
    renderPage("material");
    await screen.findByTestId("searchable-tree-章节课目录");
    expect(knowledgeService.getChapterTree).toHaveBeenCalledOnce();
    expect(knowledgeService.getKnowledgeTree).not.toHaveBeenCalled();
    expect(knowledgeService.getMethodTree).not.toHaveBeenCalled();
    expect(knowledgeService.getErrorReasonTree).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "知识" }));
    await screen.findByTestId("searchable-tree-知识点目录");
    expect(knowledgeService.getKnowledgeTree).toHaveBeenCalledWith("teacher-1", false);
    fireEvent.click(screen.getByRole("button", { name: "课件库" }));
    await screen.findByTestId("searchable-tree-知识点目录");
    fireEvent.click(screen.getByRole("button", { name: "章节" }));
    await screen.findByTestId("searchable-tree-章节课目录");
    expect(knowledgeService.getChapterTree).toHaveBeenCalledOnce();
    expect(knowledgeService.getKnowledgeTree).toHaveBeenCalledOnce();
  });

  it("marks selected directory tabs and resets both directory selections together", async () => {
    renderPage();

    expect(await screen.findByRole("button", { name: "章节" })).toHaveTextContent(/^章节$/);
    expect(screen.getByRole("button", { name: "知识" })).toHaveTextContent(/^知识$/);
    expect(screen.queryByText("章节课目录")).not.toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "勾选章节课目录" }));
    expect(screen.getByLabelText("章节课目录已有勾选")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "知识" }));
    expect(screen.queryByText("知识点目录")).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "勾选知识点目录" }));
    expect(screen.getByLabelText("章节课目录已有勾选")).toBeInTheDocument();
    expect(screen.getByLabelText("知识点目录已有勾选")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "重置知识点目录" }));
    expect(screen.queryByLabelText("章节课目录已有勾选")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("知识点目录已有勾选")).not.toBeInTheDocument();
  });

  it("replaces existing chapter ids for selected resources", async () => {
    renderPage();
    fireEvent.click(await screen.findByTitle("选择资源"));
    fireEvent.change(screen.getByRole("combobox", { name: "选择批量操作" }), {
      target: { value: "chapter" },
    });
    fireEvent.click(screen.getByRole("button", { name: "选择章节课" }));
    fireEvent.click(screen.getByRole("button", { name: "确认修改" }));

    await waitFor(() => {
      expect(materialService.updateMaterial).toHaveBeenCalledWith("material-1", {
        chapterIds: ["chapter-new"],
      });
    });
  });

  it("deletes all selected resources and clears the panel", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderPage();
    fireEvent.click(await screen.findByTitle("选择资源"));
    fireEvent.change(screen.getByRole("combobox", { name: "选择批量操作" }), {
      target: { value: "delete" },
    });

    await waitFor(() => {
      expect(materialService.deleteMaterial).toHaveBeenCalledWith("material-1");
      expect(screen.queryByRole("region", { name: "批量操作" })).not.toBeInTheDocument();
    });
  });

  it("creates one copyable link for the selected resources", async () => {
    renderPage();
    fireEvent.click(await screen.findByTitle("选择资源"));
    fireEvent.change(screen.getByRole("combobox", { name: "选择批量操作" }), {
      target: { value: "share" },
    });

    await waitFor(() => {
      expect(shareService.createShare).toHaveBeenCalledWith(expect.objectContaining({
        fromTeacherId: "teacher-1",
        fromSchoolId: "school-1",
        scope: "public",
        resourceType: "material",
        resourceId: "material-1",
        resourceTitle: "函数素材",
        batchId: expect.stringMatching(/^batch-share-/),
      }));
    });

    expect((screen.getByRole("textbox", { name: "批量分享链接" }) as HTMLInputElement).value)
      .toMatch(/\/shared-resources\/batch-share-/);
    expect(screen.getByRole("button", { name: "复制链接" })).toBeInTheDocument();
  });
  it("updates only checked attributes and auto-selects changed values", async () => {
    renderPage("question");
    fireEvent.click(screen.getByRole("button", { name: "选择题目一" }));
    expect(screen.queryByRole("option", { name: "批量修改属性" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "选择题目二" }));
    fireEvent.change(screen.getByRole("combobox", { name: "选择批量操作" }), {
      target: { value: "attributes" },
    });
    expect(screen.getByText("将勾选的属性统一应用到 2 道题目；未勾选的属性保持原值。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "确认修改" })).toBeDisabled();

    fireEvent.change(screen.getByRole("combobox", { name: "年级新值" }), { target: { value: "高二" } });
    fireEvent.change(screen.getByRole("combobox", { name: "难度新值" }), { target: { value: "5" } });
    fireEvent.change(screen.getByRole("combobox", { name: "题型新值" }), { target: { value: "single" } });
    expect(screen.getByRole("checkbox", { name: "修改年级" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "修改难度" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "修改题型" })).toBeChecked();

    fireEvent.click(screen.getByRole("checkbox", { name: "修改难度" }));
    fireEvent.click(screen.getByRole("button", { name: "确认修改" }));

    await waitFor(() => {
      expect(questionService.updateQuestion).toHaveBeenCalledTimes(2);
      expect(questionService.updateQuestion).toHaveBeenCalledWith("question-1", { grade: "高二", type: "single" });
      expect(questionService.updateQuestion).toHaveBeenCalledWith("question-2", { grade: "高二", type: "single" });
      expect(screen.queryByRole("region", { name: "批量操作" })).not.toBeInTheDocument();
    });
  });

  it("supports clearing optional attributes while leaving unchecked attributes unchanged", async () => {
    renderPage("question");
    fireEvent.click(screen.getByRole("button", { name: "选择题目一" }));
    fireEvent.click(screen.getByRole("button", { name: "选择题目二" }));
    fireEvent.change(screen.getByRole("combobox", { name: "选择批量操作" }), {
      target: { value: "attributes" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "修改学期" }));
    expect(screen.getByRole("button", { name: "确认修改" })).toBeDisabled();
    fireEvent.change(screen.getByRole("combobox", { name: "年级新值" }), { target: { value: "__clear__" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "修改学期" }));
    fireEvent.click(screen.getByRole("button", { name: "确认修改" }));
    await waitFor(() => {
      expect(questionService.updateQuestion).toHaveBeenCalledWith("question-1", { grade: "" });
      expect(questionService.updateQuestion).toHaveBeenCalledWith("question-2", { grade: "" });
    });
  });

  it("retains failed questions selected for retry", async () => {
    vi.mocked(questionService.updateQuestion).mockImplementation(async (id) => {
      if (id === "question-2") throw new Error("write failed");
      return questionFixtures.first;
    });
    renderPage("question");
    fireEvent.click(screen.getByRole("button", { name: "选择题目一" }));
    fireEvent.click(screen.getByRole("button", { name: "选择题目二" }));
    fireEvent.change(screen.getByRole("combobox", { name: "选择批量操作" }), {
      target: { value: "attributes" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "难度新值" }), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "确认修改" }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("部分题目修改失败", "1 道题目未能更新，仍保持选中");
      expect(screen.getByRole("combobox", { name: "选择批量操作" })).toHaveTextContent("批量操作（1）");
    });
  });

  it("offers merge for exactly two selected questions and submits merge fields", async () => {
    renderPage("question");

    fireEvent.click(screen.getByRole("button", { name: "选择题目一" }));
    expect(screen.queryByRole("option", { name: "合并两题" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "选择题目二" }));

    const actionSelect = screen.getByRole("combobox", { name: "选择批量操作" });
    expect(screen.getByRole("option", { name: "合并两题" })).toBeInTheDocument();
    fireEvent.change(actionSelect, { target: { value: "mergeQuestions" } });

    expect(await screen.findByText("合并两题")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("相似题 1 选择上传题题干"));
    fireEvent.click(screen.getByRole("button", { name: "相似题 1 点击上传题题干展开详情" }));
    fireEvent.click(screen.getByLabelText("相似题 1 保留上传题答案"));
    fireEvent.click(screen.getByRole("button", { name: "确认合并" }));

    await waitFor(() => {
      expect(prepService.mergeQuestions).toHaveBeenCalledWith(
        "question-1",
        "question-2",
        {
          stem: "incoming",
          answer: "both",
          analysis: "existing",
          summary: "existing",
        },
      );
    });
    expect(screen.queryByRole("region", { name: "批量操作" })).not.toBeInTheDocument();
  });

});
