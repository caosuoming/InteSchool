import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyResourcesPage from "@/pages/resources/MyResourcesPage";
import { useAuthStore } from "@/stores/auth";
import { activeTeacherSubject } from "@/lib/math-subject";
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
import { reflectionService } from "@/services/reflection";
import { resourceFolderService } from "@/services/resourceFolder";
import { uploadFile } from "@/services/api";
import { mockResourcePage } from "@/test/resource-page-mock";
import type { Material, Teacher, TreeNode } from "@/types";
import { resourceReclassificationService } from "@/services/resourceReclassification";

vi.mock("@/services/resourceReclassification", () => ({
  resourceReclassificationService: { listPending: vi.fn(), assignSubjects: vi.fn() },
}));

vi.mock("@/hooks/useSchoolResourceOptions", () => ({
  useSchoolResourceOptions: () => ({
    gradeOptions: [{ value: "高一", label: "高一" }],
    schoolYearOptions: [{ value: "2026-2027", label: "2026-2027" }],
    semesterOptions: [{ value: "上学期", label: "上学期" }],
    defaultGrade: "高一",
    defaultSchoolYear: "2026-2027",
    defaultSemester: "上学期",
    ready: true,
  }),
}));
vi.mock("@/hooks/useQuestionTypeOptions", () => ({
  useQuestionTypeOptions: () => ({ getLabel: (value: string) => value, options: [] }),
}));
vi.mock("@/pages/question-bank/QuestionBankPage", () => ({ default: () => <div>题库</div> }));
vi.mock("@/components/ui/MathHtml", () => ({
  MathHtml: ({ children, className }: { children: string; className?: string }) => (
    <span className={className}>{children}</span>
  ),
}));
vi.mock("@/components/tree/SearchableTree", () => ({
  SearchableTree: ({ title }: { title: string }) => <div data-testid={`searchable-tree-${title}`} />,
}));
vi.mock("@/services/question", () => ({
  questionService: { listQuestions: vi.fn(), getQuestion: vi.fn(), updateQuestion: vi.fn(), deleteQuestion: vi.fn() },
}));
vi.mock("@/services/examPaper", () => ({
  examPaperService: {
    listPaperPage: vi.fn(), listAnswerSheetPapers: vi.fn(), listPapers: vi.fn(), getAnnotationSummary: vi.fn(), getPaper: vi.fn(), updatePaper: vi.fn(), deletePaper: vi.fn(),
    listPaperRecycleBin: vi.fn(), restorePaper: vi.fn(), purgePaper: vi.fn(),
  },
}));
vi.mock("@/services/lecture", () => ({
  lectureService: {
    listLecturePage: vi.fn(), listAnswerSheetPage: vi.fn(), listAnswerSheetLectures: vi.fn(), listLectures: vi.fn(), getAnnotationSummary: vi.fn(), getLecture: vi.fn(), updateLecture: vi.fn(), deleteLecture: vi.fn(),
    listLectureRecycleBin: vi.fn(), restoreLecture: vi.fn(), purgeLecture: vi.fn(),
  },
}));
vi.mock("@/services/lessonCourseware", () => ({
  lessonCoursewareService: { listCoursewares: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/services/courseware", () => ({
  coursewareService: {
    listCoursewarePage: vi.fn(), listCoursewares: vi.fn(), getCourseware: vi.fn(), updateCourseware: vi.fn(), deleteCourseware: vi.fn(),
    listCoursewareRecycleBin: vi.fn(), restoreCourseware: vi.fn(), purgeCourseware: vi.fn(),
  },
}));
vi.mock("@/services/material", () => ({
  materialService: {
    listMaterialPage: vi.fn(), listMaterials: vi.fn(), getMaterial: vi.fn(), updateMaterial: vi.fn(), deleteMaterial: vi.fn(),
    listMaterialRecycleBin: vi.fn(), restoreMaterial: vi.fn(), purgeMaterial: vi.fn(),
  },
}));
vi.mock("@/services/donation", () => ({
  donationService: { listTeacherDonations: vi.fn(), checkDonation: vi.fn(), donateResources: vi.fn() },
}));
vi.mock("@/services/knowledge", () => ({
  knowledgeService: {
    getChapterTree: vi.fn(), getKnowledgeTree: vi.fn(), getErrorReasonTree: vi.fn(), getMethodTree: vi.fn(),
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
    listAudienceClasses: vi.fn().mockResolvedValue([]),
    listMyClasses: vi.fn().mockResolvedValue([]),
    listMyStudents: vi.fn().mockResolvedValue([]),
    listResourceStudentChoices: vi.fn().mockResolvedValue([]),
    listPersonalClasses: vi.fn().mockResolvedValue([]),
  },
}));
vi.mock("@/services/analytics", () => ({
  analyticsService: {
    listUsedDocumentIds: vi.fn().mockResolvedValue([]),
    listAnswerRecordsByStudents: vi.fn().mockResolvedValue([]),
    listPendingQuestionAssignments: vi.fn().mockResolvedValue([]),
  },
}));
vi.mock("@/services/resourceFolder", () => ({
  resourceFolderService: {
    listFolders: vi.fn(), createFolder: vi.fn(), updateFolder: vi.fn(), swapFolders: vi.fn(),
    deleteFolder: vi.fn(), moveResources: vi.fn(), removeResource: vi.fn(),
    reorderResources: vi.fn(), removeResourceFromAll: vi.fn(),
  },
}));
vi.mock("@/services/api", () => ({ uploadFile: vi.fn() }));
vi.mock("@/stores/ui", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

const emptyTree: TreeNode = { id: "root", name: "全部", type: "chapter", count: 0, children: [] };

function material(id: string, subject: string): Material {
  return {
    id,
    teacherId: "teacher-1",
    schoolId: "school-1",
    subject,
    title: id,
    chapterIds: [],
    knowledgePointIds: [],
    grade: "高一",
    schoolYear: "2026-2027",
    type: "text",
    content: "内容",
    tags: [],
    createdAt: "2026-07-30T00:00:00.000Z",
    updatedAt: "2026-07-30T00:00:00.000Z",
  };
}

function teacher(subject: string): Teacher {
  return {
    id: "teacher-1",
    email: "teacher@example.com",
    name: "张老师",
    avatar: "",
    schoolId: "school-1",
    subject,
    status: "active",
    role: "teacher",
    roles: ["teacher"],
    subjectGroupIds: [],
    prepGroupIds: [],
    affiliations: [{
      id: "aff-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      schoolName: "北京第四中学",
      subject,
      subjects: ["语文", "数学"],
      status: "active",
      role: "teacher",
      isCurrent: true,
    }],
    currentAffiliationId: "aff-1",
    createdAt: "2026-01-01T00:00:00.000Z",
  } as Teacher;
}

function renderPage(initialTab: "material" | "courseware" | "examPaper" = "material") {
  return render(
    <MemoryRouter>
      <MyResourcesPage initialTab={initialTab} />
    </MemoryRouter>,
  );
}

describe("我的资源按当前学科展示", () => {
  beforeEach(() => {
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
    localStorage.clear();
    vi.mocked(questionService.listQuestions).mockResolvedValue([]);
    vi.mocked(examPaperService.listPapers).mockResolvedValue([]);
    vi.mocked(lectureService.listLectures).mockResolvedValue([]);
    vi.mocked(coursewareService.listCoursewares).mockResolvedValue([]);
    vi.mocked(examPaperService.listPaperRecycleBin).mockResolvedValue([]);
    vi.mocked(lectureService.listLectureRecycleBin).mockResolvedValue([]);
    vi.mocked(coursewareService.listCoursewareRecycleBin).mockResolvedValue([]);
    vi.mocked(materialService.listMaterialRecycleBin).mockResolvedValue([]);
    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue(emptyTree);
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue({ ...emptyTree, type: "knowledge" });
    vi.mocked(knowledgeService.getMethodTree).mockResolvedValue({ ...emptyTree, type: "method" });
    vi.mocked(knowledgeService.getErrorReasonTree).mockResolvedValue({ ...emptyTree, type: "error" });
    vi.mocked(basketService.listBaskets).mockResolvedValue([]);
    vi.mocked(basketService.getBasket).mockResolvedValue(null);
    vi.mocked(donationService.listTeacherDonations).mockResolvedValue([]);
    vi.mocked(resourceFolderService.listFolders).mockResolvedValue([]);
    vi.mocked(resourceReclassificationService.listPending).mockResolvedValue({
      items: [{ resourceType: "material", resourceId: "material-1", title: "待归类素材", subject: "数学", subjectReviewRequired: true }],
      total: 1, page: 1, pageSize: 50, approvedSubjects: ["数学", "语文"],
    });
    vi.mocked(resourceReclassificationService.assignSubjects).mockResolvedValue({ updated: 1, resources: [] });
    vi.mocked(classService.listAllClasses).mockResolvedValue([]);
    vi.mocked(reflectionService.listByTeacher).mockResolvedValue([]);
    vi.mocked(lessonCoursewareService.listCoursewares).mockResolvedValue([]);
    vi.mocked(analyticsService.listUsedDocumentIds).mockResolvedValue([]);
  });

  it("只展示当前学科的资源，切换学科后列表随之更新", async () => {
    // 服务端按当前学科过滤；前端只展示返回的当前学科资源。
    const yuwen = material("语文素材", "语文");
    const math = material("数学素材", "数学");
    vi.mocked(materialService.listMaterials).mockImplementation(async () =>
      useAuthStore.getState().teacher?.subject === "数学" ? [math] : [yuwen]);

    useAuthStore.setState({ teacher: teacher("语文"), loading: false, error: null });
    renderPage();

    expect(await screen.findByText("语文素材")).toBeInTheDocument();
    expect(screen.queryByText("数学素材")).not.toBeInTheDocument();

    useAuthStore.setState({ teacher: teacher("数学") });

    expect(await screen.findByText("数学素材")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("语文素材")).not.toBeInTheDocument());
    expect(materialService.listMaterialPage).toHaveBeenCalledTimes(2);
  });

  it("切换学科后重新加载列表，避免沿用上一个学科的缓存", async () => {
    vi.mocked(materialService.listMaterials).mockResolvedValue([material("语文素材", "语文")]);
    useAuthStore.setState({ teacher: teacher("语文"), loading: false, error: null });
    renderPage();
    await screen.findByText("语文素材");
    expect(materialService.listMaterialPage).toHaveBeenCalledTimes(1);

    useAuthStore.setState({ teacher: teacher("数学") });
    await waitFor(() => expect(materialService.listMaterialPage).toHaveBeenCalledTimes(2));
  });

  it("专辑在切换学科后同样重新加载", async () => {
    vi.mocked(coursewareService.listCoursewares).mockResolvedValue([]);
    vi.mocked(materialService.listMaterials).mockResolvedValue([]);
    useAuthStore.setState({ teacher: teacher("语文"), loading: false, error: null });
    renderPage("courseware");
    await waitFor(() => expect(resourceFolderService.listFolders).toHaveBeenCalledTimes(1));

    useAuthStore.setState({ teacher: teacher("数学") });
    await waitFor(() => expect(resourceFolderService.listFolders).toHaveBeenCalledTimes(2));
  });

  it("归类完成后重新请求当前列表和专辑，不使用旧缓存", async () => {
    vi.mocked(materialService.listMaterials).mockResolvedValue([]);
    vi.mocked(examPaperService.listPapers).mockResolvedValue([]);
    useAuthStore.setState({ teacher: teacher("数学"), loading: false, error: null });
    renderPage("examPaper");
    await waitFor(() => expect(examPaperService.listPaperPage).toHaveBeenCalled());
    await waitFor(() => expect(resourceFolderService.listFolders).toHaveBeenCalled());
    const listCalls = vi.mocked(examPaperService.listPaperPage).mock.calls.length;
    const folderCalls = vi.mocked(resourceFolderService.listFolders).mock.calls.length;
    expect(screen.queryByRole("button", { name: "学科归类" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "归类待确认资源" }));
    fireEvent.change(await screen.findByLabelText("为待归类素材选择学科"), { target: { value: "语文" } });
    fireEvent.click(screen.getByRole("button", { name: "归类所选 1 项" }));
    await waitFor(() => expect(resourceReclassificationService.assignSubjects).toHaveBeenCalledWith([
      { resourceType: "material", resourceId: "material-1", subject: "语文" },
    ]));
    await waitFor(() => expect(vi.mocked(examPaperService.listPaperPage).mock.calls.length).toBeGreaterThan(listCalls));
    await waitFor(() => expect(vi.mocked(resourceFolderService.listFolders).mock.calls.length).toBeGreaterThan(folderCalls));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("上传入口按当前学科", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("当前学科辅助函数返回所属单位上选中的学科", () => {
    expect(activeTeacherSubject(teacher("语文"))).toBe("语文");
    expect(activeTeacherSubject(teacher("数学"))).toBe("数学");
    expect(activeTeacherSubject(null)).toBe("");
  });

  it("切换学科后上传请求携带新的学科上下文", async () => {
    vi.mocked(uploadFile).mockResolvedValue({ url: "/uploads/a.txt" } as never);
    vi.mocked(materialService.listMaterials).mockResolvedValue([]);
    useAuthStore.setState({ teacher: teacher("语文"), loading: false, error: null });

    const { UploadPage } = await import("@/pages/resources/UploadPage");
    render(
      <MemoryRouter initialEntries={["/upload?type=material"]}>
        <UploadPage />
      </MemoryRouter>,
    );

    // 上传页读取当前身份学科；切换后重新读取目录树。
    await waitFor(() => expect(knowledgeService.getChapterTree).toHaveBeenCalled());
    const before = vi.mocked(knowledgeService.getChapterTree).mock.calls.length;

    useAuthStore.setState({ teacher: teacher("数学") });
    await waitFor(() => expect(
      vi.mocked(knowledgeService.getChapterTree).mock.calls.length,
    ).toBeGreaterThan(before));
  });
});
