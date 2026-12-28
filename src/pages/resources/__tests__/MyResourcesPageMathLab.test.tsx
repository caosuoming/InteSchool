import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearResourceCache } from "@/lib/resource-cache";
import MyResourcesPage from "@/pages/resources/MyResourcesPage";
import MathLabPage from "@/pages/math-lab/MathLabPage";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { knowledgeService } from "@/services/knowledge";
import { materialService } from "@/services/material";
import { questionService } from "@/services/question";
import { examPaperService } from "@/services/examPaper";
import { lectureService } from "@/services/lecture";
import { coursewareService } from "@/services/courseware";
import { lessonCoursewareService } from "@/services/lessonCourseware";
import { analyticsService } from "@/services/analytics";
import { classService } from "@/services/class";
import { resourceFolderService } from "@/services/resourceFolder";
import { reflectionService } from "@/services/reflection";
import { basketService } from "@/services/basket";
import { donationService } from "@/services/donation";
import { quotaService } from "@/services/quota";
import { shareService } from "@/services/share";
import { mockResourcePage } from "@/test/resource-page-mock";
import type { Teacher, TreeNode } from "@/types";

vi.mock("@/hooks/useSchoolResourceOptions", () => ({
  useSchoolResourceOptions: () => ({
    gradeOptions: [],
    schoolYearOptions: [],
    semesterOptions: [],
    defaultGrade: "",
    defaultSchoolYear: "",
    defaultSemester: "上学期",
    ready: true,
  }),
}));
vi.mock("@/hooks/useQuestionTypeOptions", () => ({
  useQuestionTypeOptions: () => ({ options: [], getLabel: (value: string) => value }),
}));
vi.mock("@/components/ui/MathHtml", () => ({
  MathHtml: ({ children }: { children: string }) => <span>{children}</span>,
}));
vi.mock("@/pages/question-bank/QuestionBankPage", () => ({
  default: () => <div>题库</div>,
}));
vi.mock("@/services/question", () => ({
  questionService: { listQuestions: vi.fn(), updateQuestion: vi.fn() },
}));
vi.mock("@/services/examPaper", () => ({
  examPaperService: { listPaperPage: vi.fn(), listAnswerSheetPapers: vi.fn(), listPapers: vi.fn(), getAnnotationSummary: vi.fn(), createPaper: vi.fn() },
}));
vi.mock("@/services/courseware", () => ({
  coursewareService: { listCoursewarePage: vi.fn(), listCoursewares: vi.fn(), createCourseware: vi.fn() },
}));
vi.mock("@/services/material", () => ({
  materialService: {
    listMaterialPage: vi.fn(), listMaterials: vi.fn(),
    createMaterial: vi.fn(),
    updateMaterial: vi.fn(),
    deleteMaterial: vi.fn(),
    getMaterial: vi.fn(),
  },
}));
vi.mock("@/services/lecture", () => ({
  lectureService: { listLecturePage: vi.fn(), listAnswerSheetPage: vi.fn(), listAnswerSheetLectures: vi.fn(), listLectures: vi.fn(), getAnnotationSummary: vi.fn(), createLecture: vi.fn() },
}));
vi.mock("@/services/lessonCourseware", () => ({
  lessonCoursewareService: { listCoursewarePage: vi.fn(), listCoursewares: vi.fn(), getLessonSchedule: vi.fn() },
}));
vi.mock("@/services/share", () => ({
  shareService: { getDonationPrivileges: vi.fn() },
}));
vi.mock("@/services/donation", () => ({
  donationService: { listTeacherDonations: vi.fn(), getDonationCheck: vi.fn() },
}));
vi.mock("@/services/resourceFolder", () => ({
  resourceFolderService: { listFolders: vi.fn(), createFolder: vi.fn() },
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
  reflectionService: { listByTeacher: vi.fn() },
}));
vi.mock("@/services/class", () => ({
  classService: { listAllClasses: vi.fn(), listMyClasses: vi.fn(), listMyStudents: vi.fn() },
}));
vi.mock("@/services/analytics", () => ({
  analyticsService: {
    listUsedDocumentIds: vi.fn(),
    listAnswerRecordsByStudents: vi.fn(),
    getKnowledgeMastery: vi.fn(),
    annotateTreeWithStudentProgress: vi.fn(),
  },
}));
vi.mock("@/services/basket", () => ({
  basketService: { listBaskets: vi.fn(), getBasket: vi.fn(), createBasket: vi.fn() },
}));
vi.mock("@/services/quota", () => ({
  quotaService: { getQuota: vi.fn() },
}));
vi.mock("@/services/scanner", () => ({
  scannerService: { listPages: vi.fn() },
}));
vi.mock("@/stores/ui", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  useUIStore: () => ({ toasts: [] }),
}));

const emptyTree: TreeNode = { id: "root", name: "全部", type: "chapter", count: 0, children: [] };

function teacherWithSubject(subject: string, options: { includeAffiliation?: boolean; current?: boolean } = {}): Teacher {
  const { includeAffiliation = true, current = true } = options;
  return {
    id: "teacher-1",
    name: "数学老师",
    avatar: "数",
    subject,
    schoolId: "school-1",
    roles: ["teacher"],
    affiliations: includeAffiliation
      ? [{
          id: "affiliation-1",
          teacherId: "teacher-1",
          schoolId: "school-1",
          schoolName: "测试学校",
          subject,
          status: "active",
          role: "teacher",
          roles: ["teacher"],
          subjectGroupIds: [],
          prepGroupIds: [],
          isCurrent: current,
          joinedAt: "2026-08-01T00:00:00.000Z",
        }]
      : [],
    currentAffiliationId: includeAffiliation && !current ? "other-affiliation" : includeAffiliation ? "affiliation-1" : null,
  } as Teacher;
}

function renderMaterialLibrary() {
  return render(
    <MemoryRouter initialEntries={["/my-resources/materials"]}>
      <Routes>
        <Route path="/my-resources/materials" element={<MyResourcesPage initialTab="material" />} />
        <Route path="/math-lab" element={<MathLabPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("MyResourcesPage material toolbar", () => {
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
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      setTransform: vi.fn(), clearRect: vi.fn(), fillRect: vi.fn(), beginPath: vi.fn(),
      moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), stroke: vi.fn(), fill: vi.fn(),
      arc: vi.fn(), fillText: vi.fn(), setLineDash: vi.fn(), measureText: () => ({ width: 20 }),
    } as never);
    useSettingsStore.setState({ appearanceMode: "light" });
    vi.mocked(materialService.listMaterials).mockResolvedValue([]);
    vi.mocked(questionService.listQuestions).mockResolvedValue([]);
    vi.mocked(examPaperService.listPapers).mockResolvedValue([]);
    vi.mocked(lectureService.listLectures).mockResolvedValue([]);
    vi.mocked(coursewareService.listCoursewares).mockResolvedValue([]);
    vi.mocked(lessonCoursewareService.listCoursewares).mockResolvedValue([]);
    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue(emptyTree);
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue(emptyTree);
    vi.mocked(knowledgeService.getMethodTree).mockResolvedValue({ ...emptyTree, type: "method" });
    vi.mocked(knowledgeService.getErrorReasonTree).mockResolvedValue({ ...emptyTree, type: "error" });
    vi.mocked(analyticsService.listUsedDocumentIds).mockResolvedValue([]);
    vi.mocked(analyticsService.listAnswerRecordsByStudents).mockResolvedValue([]);
    vi.mocked(analyticsService.getKnowledgeMastery).mockResolvedValue([]);
    vi.mocked(classService.listAllClasses).mockResolvedValue([]);
    vi.mocked(classService.listMyClasses).mockResolvedValue([]);
    vi.mocked(classService.listMyStudents).mockResolvedValue([]);
    vi.mocked(resourceFolderService.listFolders).mockResolvedValue([]);
    vi.mocked(reflectionService.listByTeacher).mockResolvedValue([]);
    vi.mocked(basketService.listBaskets).mockResolvedValue([]);
    vi.mocked(basketService.getBasket).mockResolvedValue(null);
    vi.mocked(donationService.listTeacherDonations).mockResolvedValue([]);
    vi.mocked(quotaService.getQuota).mockRejectedValue(new Error("quota unavailable"));
    vi.mocked(shareService.getDonationPrivileges).mockResolvedValue({
      donationCount: 0,
      rank: null,
      isTopContributor: false,
      canManagePlatformSettings: false,
      canManageAllSubjects: false,
      moderatedSubjects: [],
    });
  });

  it("removes GeoGebra entry buttons and keeps upload for non-math teachers", async () => {
    useAuthStore.setState({ teacher: teacherWithSubject("物理"), loading: false });
    renderMaterialLibrary();
    await waitFor(() => expect(materialService.listMaterialPage).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /制作几何画板/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /制作 GGB/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /数学实验/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /上传素材/ })).toBeInTheDocument();
  });

  it("shows the math lab entry for math teachers and opens the lab page", async () => {
    useAuthStore.setState({ teacher: teacherWithSubject("数学"), loading: false });
    renderMaterialLibrary();
    const button = await screen.findByRole("button", { name: /数学实验/ });
    fireEvent.click(button);
    expect(await screen.findByTestId("math-lab-page")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "数学实验" })).toBeInTheDocument();
    expect(screen.queryByText(/制作几何画板/)).not.toBeInTheDocument();
    // 切到三维标签
    fireEvent.click(screen.getByRole("tab", { name: "3D" }));
    expect(await screen.findByTestId("math-lab-3d-panel")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "2D" }));
    expect(screen.getByTestId("math-lab-2d-panel")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /返回素材库/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: /上传素材/ })).toBeInTheDocument());
  });

  it("reads subject from current affiliation even when teacher.subject differs", async () => {
    const teacher = teacherWithSubject("数学");
    teacher.subject = "物理";
    useAuthStore.setState({ teacher, loading: false });
    renderMaterialLibrary();
    expect(await screen.findByRole("button", { name: /数学实验/ })).toBeInTheDocument();
  });

  it("falls back to isCurrent affiliation when currentAffiliationId is stale", async () => {
    const teacher = teacherWithSubject("数学", { current: true });
    teacher.currentAffiliationId = "stale";
    useAuthStore.setState({ teacher, loading: false });
    renderMaterialLibrary();
    expect(await screen.findByRole("button", { name: /数学实验/ })).toBeInTheDocument();
  });

  it("hides the math lab entry when no affiliation matches", async () => {
    useAuthStore.setState({ teacher: teacherWithSubject("数学", { includeAffiliation: false }), loading: false });
    renderMaterialLibrary();
    await waitFor(() => expect(materialService.listMaterialPage).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /数学实验/ })).not.toBeInTheDocument();
  });

  it("shows saved math lab materials with a summary and opens them in the lab", async () => {
    useAuthStore.setState({ teacher: teacherWithSubject("数学"), loading: false });
    const content = JSON.stringify({
      version: 1,
      kind: "mathLab",
      tab: "2d",
      geometry2d: {
        objects: [
          { id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true },
          { id: "p2", type: "point", label: "B", kind: "free", x: 3, y: 0, parents: [], visible: true },
        ],
      },
      geometry3d: { objects: [] },
    });
    vi.mocked(materialService.listMaterials).mockResolvedValue([
      {
        id: "mat-lab-1",
        teacherId: "teacher-1",
        schoolId: "school-1",
        title: "中位线实验",
        description: "课堂演示",
        chapterIds: [],
        knowledgePointIds: [],
        grade: "高一",
        schoolYear: "2026-2027",
        semester: "上学期",
        type: "mathLab",
        content,
        tags: ["数学实验"],
        subject: "数学",
        createdAt: "2026-09-01T00:00:00.000Z",
        updatedAt: "2026-09-01T00:00:00.000Z",
      },
    ] as never);
    renderMaterialLibrary();
    expect(await screen.findByText("中位线实验")).toBeInTheDocument();
    // 卡片展示对象数量摘要，而不是原始 JSON
    expect(screen.getAllByText(/平面几何 2 个对象/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/"version"/)).not.toBeInTheDocument();

    vi.mocked(materialService.getMaterial).mockResolvedValue({
      id: "mat-lab-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      title: "中位线实验",
      chapterIds: [],
      knowledgePointIds: [],
      grade: "高一",
      schoolYear: "2026-2027",
      semester: "上学期",
      type: "mathLab",
      content,
      tags: ["数学实验"],
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    } as never);
    fireEvent.click(screen.getByRole("button", { name: /打开数学实验/ }));
    expect(await screen.findByTestId("math-lab-2d-panel")).toBeInTheDocument();
    expect(screen.getByText("正在编辑素材：中位线实验")).toBeInTheDocument();
    expect(materialService.getMaterial).toHaveBeenCalledWith("mat-lab-1");
  });

  it("shows the saved chapter lessons and knowledge points on the material card", async () => {
    useAuthStore.setState({ teacher: teacherWithSubject("数学"), loading: false });
    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue({
      id: "root",
      name: "章节课",
      type: "chapter",
      count: 0,
      children: [
        { id: "chapter-1", name: "第一章 集合与函数", type: "chapter", count: 0, children: [] },
      ],
    } as TreeNode);
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue({
      id: "root",
      name: "知识点",
      type: "knowledge",
      count: 0,
      children: [
        { id: "point-1", name: "单调性", type: "knowledge", count: 0, children: [] },
      ],
    } as TreeNode);
    const content = JSON.stringify({
      version: 1,
      kind: "mathLab",
      tab: "2d",
      geometry2d: { objects: [] },
      geometry3d: { objects: [] },
    });
    vi.mocked(materialService.listMaterials).mockResolvedValue([
      {
        id: "mat-lab-2",
        teacherId: "teacher-1",
        schoolId: "school-1",
        title: "带目录的实验",
        chapterIds: ["chapter-1"],
        knowledgePointIds: ["point-1"],
        grade: "高一",
        schoolYear: "2026-2027",
        semester: "上学期",
        type: "mathLab",
        content,
        tags: ["数学实验"],
        subject: "数学",
        createdAt: "2026-09-01T00:00:00.000Z",
        updatedAt: "2026-09-01T00:00:00.000Z",
      },
    ] as never);

    renderMaterialLibrary();
    const card = (await screen.findByText("带目录的实验")).closest(".card-base") as HTMLElement;
    // 章节课目录随默认的“章节”页签加载，卡片立即显示章节课名称。
    await waitFor(() => {
      expect(within(card).getByTestId("resource-card-chapters")).toHaveTextContent("章节课：第一章 集合与函数");
    });
    // 知识点目录按需加载：切到“知识”页签后卡片补上知识点名称，不额外提前请求。
    expect(within(card).queryByTestId("resource-card-knowledge")).not.toBeInTheDocument();
    expect(knowledgeService.getKnowledgeTree).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "知识" }));
    await waitFor(() => {
      expect(within(card).getByTestId("resource-card-knowledge")).toHaveTextContent("知识点：单调性");
    });
  });
});
