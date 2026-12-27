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
import { reflectionService } from "@/services/reflection";
import { resourceFolderService } from "@/services/resourceFolder";
import { toast } from "@/stores/ui";
import { mockResourcePage } from "@/test/resource-page-mock";
import type { Courseware, ExamPaper, Lecture, Material, Teacher, TreeNode } from "@/types";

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
  questionService: {
    listQuestions: vi.fn(), getQuestion: vi.fn(), updateQuestion: vi.fn(), deleteQuestion: vi.fn(),
  },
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
vi.mock("@/services/school", () => ({ schoolService: { listSchools: vi.fn().mockResolvedValue([]) } }));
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
vi.mock("@/stores/ui", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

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

const trashedPaper: ExamPaper = {
  ...examPaper,
  id: "paper-trashed",
  title: "已删除的试卷",
  deletedAt: "2026-08-01T00:00:00.000Z",
};

const lecture: Lecture = {
  id: "lecture-1",
  teacherId: "teacher-1",
  schoolId: "school-1",
  title: "函数复习讲义",
  chapterIds: [],
  knowledgePointIds: [],
  grade: "高一",
  schoolYear: "2026-2027",
  semester: "上学期",
  classIds: [],
  studentIds: [],
  sections: [],
  version: 1,
  status: "draft",
  createdAt: "2026-07-30T00:00:00.000Z",
  updatedAt: "2026-07-30T00:00:00.000Z",
};

const trashedLecture: Lecture = {
  ...lecture,
  id: "lecture-trashed",
  title: "已删除的讲义",
  deletedAt: "2026-08-02T00:00:00.000Z",
};

const courseware: Courseware = {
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

const trashedCourseware: Courseware = {
  ...courseware,
  id: "courseware-trashed",
  title: "已删除的课件",
  deletedAt: "2026-08-03T00:00:00.000Z",
};

const material: Material = {
  id: "material-1",
  teacherId: "teacher-1",
  schoolId: "school-1",
  title: "函数素材",
  chapterIds: [],
  knowledgePointIds: [],
  grade: "高一",
  schoolYear: "2026-2027",
  semester: "上学期",
  type: "text",
  content: "函数定义",
  tags: [],
  createdAt: "2026-07-30T00:00:00.000Z",
  updatedAt: "2026-07-30T00:00:00.000Z",
};

const trashedMaterial: Material = {
  ...material,
  id: "material-trashed",
  title: "已删除的素材",
  deletedAt: "2026-08-04T00:00:00.000Z",
};

const chapterTree: TreeNode = { id: "chapter-root", name: "全部章节", type: "chapter", count: 0, children: [] };
const knowledgeTree: TreeNode = { id: "knowledge-root", name: "全部知识点", type: "knowledge", count: 0, children: [] };

type Tab = "examPaper" | "lecture" | "courseware" | "material" | "answerSheet";

function renderPage(initialTab: Tab) {
  return render(
    <MemoryRouter>
      <MyResourcesPage initialTab={initialTab} />
    </MemoryRouter>,
  );
}

/** 分类下拉按钮；选中后无障碍名称会带上当前筛选项（如“素材类型 · 回收站”）。 */
function filterButton(filterLabel: string) {
  return screen.getByRole("button", { name: new RegExp(`^${filterLabel}`) });
}

/** 打开对应的分类下拉并点击最下面的“回收站”。 */
function openRecycleBin(filterLabel: string) {
  fireEvent.click(filterButton(filterLabel));
  const options = screen.getAllByRole("button");
  const recycleBin = options.filter((button) => button.textContent === "回收站");
  expect(recycleBin.length).toBeGreaterThan(0);
  fireEvent.click(recycleBin[recycleBin.length - 1]);
}

describe("我的资源回收站入口", () => {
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
    useAuthStore.setState({
      teacher: { id: "teacher-1", schoolId: "school-1" } as Teacher,
      loading: false,
      error: null,
    });

    vi.mocked(questionService.listQuestions).mockResolvedValue([]);
    vi.mocked(examPaperService.listPapers).mockResolvedValue([examPaper]);
    vi.mocked(lectureService.listLectures).mockResolvedValue([lecture]);
    vi.mocked(coursewareService.listCoursewares).mockResolvedValue([courseware]);
    vi.mocked(materialService.listMaterials).mockResolvedValue([material]);
    vi.mocked(lessonCoursewareService.listCoursewares).mockResolvedValue([]);
    vi.mocked(examPaperService.listPaperRecycleBin).mockResolvedValue([trashedPaper]);
    vi.mocked(lectureService.listLectureRecycleBin).mockResolvedValue([trashedLecture]);
    vi.mocked(coursewareService.listCoursewareRecycleBin).mockResolvedValue([trashedCourseware]);
    vi.mocked(materialService.listMaterialRecycleBin).mockResolvedValue([trashedMaterial]);
    vi.mocked(examPaperService.restorePaper).mockResolvedValue(examPaper);
    vi.mocked(lectureService.restoreLecture).mockResolvedValue(lecture);
    vi.mocked(coursewareService.restoreCourseware).mockResolvedValue(courseware);
    vi.mocked(materialService.restoreMaterial).mockResolvedValue(material);
    vi.mocked(examPaperService.purgePaper).mockResolvedValue(undefined);
    vi.mocked(lectureService.purgeLecture).mockResolvedValue(undefined);
    vi.mocked(coursewareService.purgeCourseware).mockResolvedValue(undefined);
    vi.mocked(materialService.purgeMaterial).mockResolvedValue(undefined);
    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue(chapterTree);
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue(knowledgeTree);
    vi.mocked(knowledgeService.getMethodTree).mockResolvedValue({ id: "root", name: "全部思想方法", type: "method", count: 0, children: [] });
    vi.mocked(knowledgeService.getErrorReasonTree).mockResolvedValue({ id: "root", name: "全部错因", type: "error", count: 0, children: [] });
    vi.mocked(basketService.listBaskets).mockResolvedValue([]);
    vi.mocked(basketService.getBasket).mockResolvedValue(null);
    vi.mocked(donationService.listTeacherDonations).mockResolvedValue([]);
    vi.mocked(resourceFolderService.listFolders).mockResolvedValue([]);
    vi.mocked(classService.listAllClasses).mockResolvedValue([]);
    vi.mocked(classService.listAudienceClasses).mockResolvedValue([]);
    vi.mocked(classService.listMyClasses).mockResolvedValue([]);
    vi.mocked(classService.listMyStudents).mockResolvedValue([]);
    vi.mocked(classService.listResourceStudentChoices).mockResolvedValue([]);
    vi.mocked(analyticsService.listUsedDocumentIds).mockResolvedValue([]);
    vi.mocked(reflectionService.listByTeacher).mockResolvedValue([]);
  });

  it.each([
    ["examPaper", "文档类别", "已删除的试卷"],
    ["lecture", "文档类别", "已删除的讲义"],
    ["courseware", "课件类型", "已删除的课件"],
    ["material", "素材类型", "已删除的素材"],
  ] as const)("在 %s 库的分类下拉最下面提供回收站入口并列出已删除文档", async (tab, filterLabel, trashedTitle) => {
    renderPage(tab);

    // 正常列表只包含未删除资源。
    expect(await screen.findByText(
      tab === "examPaper" ? "函数单元测验"
        : tab === "lecture" ? "函数复习讲义"
          : tab === "courseware" ? "函数 PPT" : "函数素材",
    )).toBeInTheDocument();
    expect(screen.queryByText(trashedTitle)).not.toBeInTheDocument();

    openRecycleBin(filterLabel);

    // 回收站视图只展示已删除文档。
    expect(await screen.findByText(trashedTitle)).toBeInTheDocument();
    expect(screen.queryByText(
      tab === "examPaper" ? "函数单元测验"
        : tab === "lecture" ? "函数复习讲义"
          : tab === "courseware" ? "函数 PPT" : "函数素材",
    )).not.toBeInTheDocument();
    expect(screen.getByTestId("resource-recycle-bin")).toBeInTheDocument();
  });

  it("回收站入口位于分类下拉的最下面", async () => {
    renderPage("material");
    await screen.findByText("函数素材");

    fireEvent.click(filterButton("素材类型"));
    const labels = screen.getAllByRole("button").map((button) => button.textContent);
    const recycleBinIndex = labels.lastIndexOf("回收站");
    const allIndex = labels.indexOf("全部");
    const textIndex = labels.indexOf("文本");

    expect(recycleBinIndex).toBeGreaterThan(-1);
    // “回收站”排在“全部”和所有具体类型之后。
    expect(recycleBinIndex).toBeGreaterThan(allIndex);
    expect(recycleBinIndex).toBeGreaterThan(textIndex);
  });

  it("试卷库回收站支持撤销删除", async () => {
    renderPage("examPaper");
    await screen.findByText("函数单元测验");
    openRecycleBin("文档类别");

    fireEvent.click(await screen.findByRole("button", { name: "撤销删除：已删除的试卷" }));

    await waitFor(() => expect(examPaperService.restorePaper).toHaveBeenCalledWith("paper-trashed"));
    await waitFor(() => expect(examPaperService.listPaperRecycleBin).toHaveBeenCalled());
  });

  it.each([
    ["lecture", "文档类别", "函数复习讲义", "已删除的讲义", "lecture-trashed"],
    ["courseware", "课件类型", "函数 PPT", "已删除的课件", "courseware-trashed"],
    ["material", "素材类型", "函数素材", "已删除的素材", "material-trashed"],
  ] as const)("%s 库回收站调用对应的撤销删除接口", async (tab, filterLabel, activeTitle, trashedTitle, id) => {
    const restore = tab === "lecture"
      ? lectureService.restoreLecture
      : tab === "courseware" ? coursewareService.restoreCourseware : materialService.restoreMaterial;
    renderPage(tab);
    await screen.findByText(activeTitle);
    openRecycleBin(filterLabel);

    const item = await screen.findByText(trashedTitle);
    const card = item.closest("[data-testid^='recycle-bin-item-']") as HTMLElement;
    fireEvent.click(within(card).getByRole("button", { name: /撤销删除/ }));

    await waitFor(() => expect(restore).toHaveBeenCalledWith(id));
  });

  it("彻底删除需要二次确认后调用对应接口", async () => {
    renderPage("courseware");
    await screen.findByText("函数 PPT");
    openRecycleBin("课件类型");

    fireEvent.click(await screen.findByRole("button", { name: "彻底删除：已删除的课件" }));
    expect(screen.getByTestId("recycle-bin-purge-confirm")).toHaveTextContent("确定彻底删除「已删除的课件」吗？");
    expect(coursewareService.purgeCourseware).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "确认彻底删除" }));
    await waitFor(() => expect(coursewareService.purgeCourseware).toHaveBeenCalledWith("courseware-trashed"));
  });

  it("撤销删除失败时提示错误并保留回收站条目", async () => {
    vi.mocked(examPaperService.restorePaper).mockRejectedValueOnce(new Error("无权撤销删除其他教师的试卷"));
    renderPage("examPaper");
    await screen.findByText("函数单元测验");
    openRecycleBin("文档类别");

    fireEvent.click(await screen.findByRole("button", { name: "撤销删除：已删除的试卷" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("撤销删除失败", "无权撤销删除其他教师的试卷"));
    expect(screen.getByText("已删除的试卷")).toBeInTheDocument();
  });

  it("彻底删除失败时提示错误并保留回收站条目", async () => {
    vi.mocked(materialService.purgeMaterial).mockRejectedValueOnce(new Error("无权彻底删除其他教师的素材"));
    renderPage("material");
    await screen.findByText("函数素材");
    openRecycleBin("素材类型");

    fireEvent.click(await screen.findByRole("button", { name: "彻底删除：已删除的素材" }));
    fireEvent.click(screen.getByRole("button", { name: "确认彻底删除" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("彻底删除失败", "无权彻底删除其他教师的素材"));
    expect(screen.getByText("已删除的素材")).toBeInTheDocument();
  });

  it("题卡库回收站展示已删除文档的答题卡并可撤销删除", async () => {
    vi.mocked(examPaperService.listPapers).mockResolvedValue([
      { ...examPaper, hasAnswerSheet: true, answerSheetCreatedAt: "2026-08-02T00:00:00.000Z" },
    ]);
    vi.mocked(examPaperService.listPaperRecycleBin).mockResolvedValue([
      { ...trashedPaper, hasAnswerSheet: true },
    ]);
    renderPage("answerSheet");

    expect(await screen.findByText("函数单元测验（答题卡）")).toBeInTheDocument();
    openRecycleBin("文档类别");

    expect(await screen.findByText("已删除的试卷（答题卡）")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "撤销删除：已删除的试卷（答题卡）" }));

    await waitFor(() => expect(examPaperService.restorePaper).toHaveBeenCalledWith("paper-trashed"));
  });

  it("题卡库回收站彻底删除会删除源文档", async () => {
    vi.mocked(examPaperService.listPapers).mockResolvedValue([
      { ...examPaper, hasAnswerSheet: true, answerSheetCreatedAt: "2026-08-02T00:00:00.000Z" },
    ]);
    vi.mocked(examPaperService.listPaperRecycleBin).mockResolvedValue([
      { ...trashedPaper, hasAnswerSheet: true },
    ]);
    renderPage("answerSheet");
    await screen.findByText("函数单元测验（答题卡）");
    openRecycleBin("文档类别");

    fireEvent.click(await screen.findByRole("button", { name: "彻底删除：已删除的试卷（答题卡）" }));
    fireEvent.click(screen.getByRole("button", { name: "确认彻底删除" }));

    await waitFor(() => expect(examPaperService.purgePaper).toHaveBeenCalledWith("paper-trashed"));
  });

  it("题卡库回收站只展示制作过答题卡的已删除文档", async () => {
    vi.mocked(examPaperService.listPapers).mockResolvedValue([
      { ...examPaper, hasAnswerSheet: true, answerSheetCreatedAt: "2026-08-02T00:00:00.000Z" },
    ]);
    vi.mocked(examPaperService.listPaperRecycleBin).mockResolvedValue([
      { ...trashedPaper, hasAnswerSheet: false, title: "没有答题卡的已删除试卷" },
    ]);
    vi.mocked(lectureService.listLectureRecycleBin).mockResolvedValue([
      { ...trashedLecture, hasAnswerSheet: true },
    ]);
    renderPage("answerSheet");
    await screen.findByText("函数单元测验（答题卡）");
    openRecycleBin("文档类别");

    expect(await screen.findByText("已删除的讲义（答题卡）")).toBeInTheDocument();
    expect(screen.queryByText("没有答题卡的已删除试卷（答题卡）")).not.toBeInTheDocument();
  });

  it("选择普通分类后退出回收站视图", async () => {
    vi.mocked(materialService.listMaterials).mockResolvedValue([material, { ...material, id: "material-2", type: "video", title: "函数讲解视频" }]);
    renderPage("material");
    await screen.findByText("函数素材");
    openRecycleBin("素材类型");
    expect(await screen.findByText("已删除的素材")).toBeInTheDocument();

    fireEvent.click(filterButton("素材类型"));
    fireEvent.click(screen.getByRole("button", { name: "视频" }));

    expect(await screen.findByText("函数讲解视频")).toBeInTheDocument();
    expect(screen.queryByText("已删除的素材")).not.toBeInTheDocument();
    expect(screen.queryByTestId("resource-recycle-bin")).not.toBeInTheDocument();
  });

  it("回收站为空时展示中文空状态", async () => {
    vi.mocked(materialService.listMaterialRecycleBin).mockResolvedValue([]);
    renderPage("material");
    await screen.findByText("函数素材");
    openRecycleBin("素材类型");

    expect(await screen.findByText("素材库回收站为空")).toBeInTheDocument();
  });

  it("删除资源后提示已移入回收站", async () => {
    vi.mocked(materialService.deleteMaterial).mockResolvedValue(undefined);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderPage("material");
    const card = (await screen.findByText("函数素材")).closest(".card-base") as HTMLElement;
    fireEvent.click(within(card).getByTitle("删除"));

    await waitFor(() => expect(materialService.deleteMaterial).toHaveBeenCalledWith("material-1"));
    expect(toast.success).toHaveBeenCalledWith("已移入回收站", expect.stringContaining("回收站"));
    vi.mocked(window.confirm).mockRestore();
  });

  it("未进入回收站时不会请求回收站数据", async () => {
    renderPage("material");
    await screen.findByText("函数素材");
    expect(materialService.listMaterialRecycleBin).not.toHaveBeenCalled();
  });
});
