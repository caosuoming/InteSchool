import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassroomPage from "@/pages/lessons/ClassroomPage";
import { classService } from "@/services/class";
import { classroomHomeworkService } from "@/services/classroomHomework";
import { classroomNoticeService } from "@/services/classroomNotice";
import { lessonCoursewareService } from "@/services/lessonCourseware";
import { studentInteractionService } from "@/services/studentInteraction";
import { extractStoredFile } from "@/services/api";
import { useAuthStore } from "@/stores/auth";
import type { ClassroomHomework, ClassroomNotice, LessonCourseware, Teacher } from "@/types";

vi.mock("@/services/class", () => ({
  classService: {
    listSchoolClasses: vi.fn(),
    listStudentsByClass: vi.fn(),
  },
}));

vi.mock("@/services/classroomHomework", () => ({
  classroomHomeworkService: {
    listHomeworks: vi.fn(),
    listHomeworkAnswers: vi.fn(),
  },
}));

vi.mock("@/services/classroomNotice", () => ({
  classroomNoticeService: {
    listNotices: vi.fn(),
  },
}));

vi.mock("@/services/lessonCourseware", () => ({
  lessonCoursewareService: {
    listCoursewares: vi.fn(),
  },
}));

vi.mock("@/services/studentInteraction", () => ({
  studentInteractionService: {
    getHomeworkFollowHighlightEnabled: vi.fn(),
    listFollowedStudentIds: vi.fn(),
    listIgnoredStudentIds: vi.fn(),
  },
}));

vi.mock("@/services/api", () => ({
  extractStoredFile: vi.fn(),
}));

vi.mock("@/stores/ui", () => ({
  toast: {
    error: vi.fn(),
  },
}));

const teacher: Teacher = {
  id: "teacher-1",
  email: "teacher@example.com",
  name: "王老师",
  avatar: "王",
  schoolId: "school-1",
  subject: "数学",
  teachingClassIds: ["class-1"],
  homeroomClassIds: [],
  status: "active",
  role: "teacher",
  roles: ["teacher"],
  subjectGroupIds: [],
  prepGroupIds: [],
  affiliations: [],
  currentAffiliationId: null,
  createdAt: "2026-08-02T00:00:00.000Z",
};

const mathHomework: ClassroomHomework = {
  id: "homework-1",
  teacherId: "teacher-1",
  teacherName: "王老师",
  schoolId: "school-1",
  subject: "数学",
  content: "完成课本第 42 页第 1—6 题",
  classIds: ["class-1"],
  assignedDate: "2026-08-02",
  publishAt: "2026-08-02T00:00:00.000Z",
  createdAt: "2026-08-02T00:00:00.000Z",
  updatedAt: "2026-08-02T00:00:00.000Z",
};

const chineseHomework: ClassroomHomework = {
  ...mathHomework,
  id: "homework-2",
  subject: "语文",
  content: "背诵《劝学》第一段",
};

const pastHomework: ClassroomHomework = {
  ...mathHomework,
  id: "homework-past",
  content: "订正上一周数学周练",
  assignedDate: "2020-01-01",
  publishAt: "2020-01-01T00:00:00.000Z",
};

const activeNotice: ClassroomNotice = {
  id: "notice-1",
  teacherId: "teacher-1",
  teacherName: "王老师",
  schoolId: "school-1",
  content: "今天放学后进行卫生检查",
  classIds: ["class-1"],
  startsAt: "2020-01-01T00:00:00.000Z",
  endsAt: "2999-01-01T00:00:00.000Z",
  createdAt: "2026-08-02T00:00:00.000Z",
  updatedAt: "2026-08-02T00:00:00.000Z",
};

const secondNotice: ClassroomNotice = {
  ...activeNotice,
  id: "notice-2",
  content: "下午第三节课调整到实验楼",
};

const attachedHomework: ClassroomHomework = {
  ...mathHomework,
  id: "homework-attachment",
  content: "阅读附件中的函数定义",
  attachments: [{
    id: "file-1",
    name: "函数定义.docx",
    url: "/api/files/file-1",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    size: 2048,
  }],
};

const imageHomework: ClassroomHomework = {
  ...mathHomework,
  id: "homework-image",
  content: "查看函数图像",
  attachments: [{
    id: "image-1",
    name: "函数图像.png",
    url: "/api/files/image-1",
    mimeType: "image/png",
    size: 4096,
  }],
};

const lesson: LessonCourseware = {
  id: "lesson-1",
  teacherId: "teacher-1",
  teacherName: "王老师",
  schoolId: "school-1",
  subject: "数学",
  title: "函数图像",
  chapterIds: [],
  knowledgePointIds: [],
  grade: "高一",
  schoolYear: "2026-2027",
  sourceType: "manual",
  slides: [],
  classIds: ["class-1"],
  status: "published",
  publishedAt: "2026-08-02T00:00:00.000Z",
  createdAt: "2026-08-02T00:00:00.000Z",
  updatedAt: "2026-08-02T00:00:00.000Z",
};

const chineseLesson: LessonCourseware = {
  ...lesson,
  id: "lesson-2",
  teacherId: "teacher-2",
  teacherName: "李老师",
  subject: "语文",
  title: "《劝学》文本研读",
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/classroom/class-1"]}>
      <Routes>
        <Route path="/classroom/:classId" element={<ClassroomPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ClassroomPage", () => {
  let fullscreenElement: Element | null;

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: vi.fn(() => ({
        clearRect: vi.fn(),
        drawImage: vi.fn(),
      })),
    });
    localStorage.clear();
    sessionStorage.clear();
    fullscreenElement = null;
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => fullscreenElement,
    });
    Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
      configurable: true,
      value: vi.fn(async () => {
        fullscreenElement = document.documentElement;
        document.dispatchEvent(new Event("fullscreenchange"));
      }),
    });
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true,
      value: vi.fn(async () => {
        fullscreenElement = null;
        document.dispatchEvent(new Event("fullscreenchange"));
      }),
    });

    useAuthStore.setState({ teacher, loading: false, error: null });
    vi.mocked(classService.listSchoolClasses).mockResolvedValue([{
      id: "class-1",
      type: "school",
      schoolId: "school-1",
      name: "高一（1）班",
      grade: "高一",
      studentCount: 40,
      status: "active",
      createdBy: "teacher-1",
      createdAt: "2026-08-02T00:00:00.000Z",
    }]);
    vi.mocked(classService.listStudentsByClass).mockResolvedValue([]);
    vi.mocked(classroomHomeworkService.listHomeworks).mockResolvedValue([mathHomework]);
    vi.mocked(classroomHomeworkService.listHomeworkAnswers).mockResolvedValue([
      { id: "paper-1", title: "期中复习", subject: "数学", assignedDate: "2026-10-01",
        questions: [{ id: "q1", number: 1, answer: "A" }] },
      { id: "paper-2", title: "古诗词", subject: "语文", assignedDate: "2026-09-30",
        questions: [{ id: "q2", number: 1, answer: "借景抒情" }] },
    ]);
    vi.mocked(classroomNoticeService.listNotices).mockResolvedValue([activeNotice]);
    vi.mocked(lessonCoursewareService.listCoursewares).mockResolvedValue([lesson]);
    vi.mocked(studentInteractionService.getHomeworkFollowHighlightEnabled).mockResolvedValue(true);
    vi.mocked(studentInteractionService.listFollowedStudentIds).mockResolvedValue([]);
    vi.mocked(studentInteractionService.listIgnoredStudentIds).mockResolvedValue([]);
    vi.mocked(extractStoredFile).mockResolvedValue({
      text: "函数定义",
      html: "<p>函数定义</p>",
      format: "docx",
      warnings: [],
    });
  });

  it("shows the compact homework layout and keeps display preferences locally", async () => {
    const user = userEvent.setup();
    const { unmount } = renderPage();

    const homeworkContent = await screen.findByText("完成课本第 42 页第 1—6 题");
    expect(homeworkContent).toBeInTheDocument();
    expect(homeworkContent.closest("article")).not.toHaveClass("min-h-40");
    expect(homeworkContent.closest("article")).toHaveClass("grid-cols-[2.75rem_minmax(0,1fr)_4.25rem]");
    expect(screen.queryByText(/任课教师/)).not.toBeInTheDocument();
    expect(screen.queryByText("王老师")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^作业(?:，|$)/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^上课/ })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "放大作业字体" }));
    await waitFor(() => {
      expect(localStorage.getItem("inteschool-classroom-preferences:class-1")).toContain('"fontSize":32');
    });

    unmount();
    renderPage();
    expect(await screen.findByText("完成课本第 42 页第 1—6 题")).toHaveStyle({ fontSize: "32px" });

    await user.click(screen.getByRole("button", { name: "将数学作业标记为已完成" }));
    expect(screen.getByRole("button", { name: /已完成 1/ })).toBeInTheDocument();
    expect(localStorage.getItem("inteschool-classroom-preferences:class-1")).toContain("数学");
  });

  it("moves subjects with arrow controls and opens previous homework from the footer", async () => {
    const user = userEvent.setup();
    vi.mocked(classroomHomeworkService.listHomeworks)
      .mockResolvedValueOnce([mathHomework, chineseHomework])
      .mockResolvedValueOnce([pastHomework]);

    renderPage();

    expect(await screen.findByText("背诵《劝学》第一段")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "语文作业上移" }));
    expect(localStorage.getItem("inteschool-classroom-preferences:class-1")).toContain(
      '"subjectOrder":["语文","数学"]',
    );

    await user.click(screen.getByRole("button", { name: "往期作业查看" }));
    expect(await screen.findByText("订正上一周数学周练")).toBeInTheDocument();
  });

  it("opens homework answers next to history and filters by subject", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("完成课本第 42 页第 1—6 题");
    const historyButton = screen.getByRole("button", { name: "往期作业查看" });
    const answersButton = screen.getByRole("button", { name: "作业答案" });
    expect(historyButton.compareDocumentPosition(answersButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(answersButton);
    expect(classroomHomeworkService.listHomeworkAnswers).toHaveBeenCalledWith("school-1", "class-1");
    const dialog = await screen.findByRole("dialog", { name: "作业答案" });
    expect(dialog).toHaveClass("h-full", "w-full");
    expect(dialog).not.toHaveClass("max-w-4xl");
    expect(within(dialog).getByRole("toolbar", { name: "答案缩放" })).toBeInTheDocument();
    expect(within(dialog).getByText("期中复习")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "语文" }));
    expect(within(dialog).getByText("古诗词")).toBeInTheDocument();
    expect(within(dialog).queryByText("期中复习")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "关闭" }));
    expect(screen.queryByRole("dialog", { name: "作业答案" })).not.toBeInTheDocument();
  });

  it("switches to the lesson tab and starts published courseware in fullscreen presentation mode", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText("完成课本第 42 页第 1—6 题");
    await user.click(screen.getByRole("button", { name: /^上课/ }));

    expect(await screen.findByText("函数图像")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "数学" })).not.toBeInTheDocument();
    expect(screen.queryByText("1 份已推送课件")).not.toBeInTheDocument();
    expect(screen.getByText("全屏上课")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /函数图像/ }));

    expect(HTMLElement.prototype.requestFullscreen).toHaveBeenCalled();
    expect(await screen.findByText("课件暂无页面")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "退出全屏" })).toBeInTheDocument();
  });

  it("skips courseware pages hidden for the active class", async () => {
    const user = userEvent.setup();
    vi.mocked(lessonCoursewareService.listCoursewares).mockResolvedValue([{
      ...lesson,
      slides: [
        {
          id: "hidden-slide",
          type: "knowledge",
          title: "仅其他班可见",
          content: "这页不应出现在当前班级",
          hiddenClassIds: ["class-1"],
        },
        {
          id: "visible-slide",
          type: "knowledge",
          title: "当前班级可见",
          content: "这页应正常展示",
        },
      ],
    }]);

    renderPage();

    await screen.findByText("完成课本第 42 页第 1—6 题");
    await user.click(screen.getByRole("button", { name: /^上课/ }));
    await user.click(screen.getByRole("button", { name: /函数图像/ }));

    expect(await screen.findByText("这页应正常展示")).toBeInTheDocument();
    expect(screen.queryByText("这页不应出现在当前班级")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "当前第 1 页，选择页码" })).toHaveAttribute(
      "title",
      "第 1 页，共 1 页",
    );
  });

  it("starts a blank lesson beside More and appends blank pages while teaching", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText("完成课本第 42 页第 1—6 题");
    await user.click(screen.getByRole("button", { name: /^上课/ }));

    const blankLessonButton = screen.getByRole("button", { name: "空白页上课" });
    const moreLessonsButton = screen.getByRole("button", { name: "更多课件" });
    expect(blankLessonButton.compareDocumentPosition(moreLessonsButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(blankLessonButton);
    expect(HTMLElement.prototype.requestFullscreen).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "当前第 1 页，选择页码" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "右侧下一页" }));
    expect(screen.getByRole("button", { name: "当前第 2 页，选择页码" })).toBeInTheDocument();
  });

  it("keeps the subject rail available before any lesson is published", async () => {
    const user = userEvent.setup();
    vi.mocked(lessonCoursewareService.listCoursewares).mockResolvedValue([]);
    renderPage();

    await screen.findByText("完成课本第 42 页第 1—6 题");
    await user.click(screen.getByRole("button", { name: /^上课/ }));

    expect(screen.getByRole("complementary", { name: "上课学科" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "选择语文学科，0份课件" })).toBeInTheDocument();
    expect(screen.getByText("该学科暂无已推送课件")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "更多课件" }));
    expect(screen.getByText("该班级暂无已发布课件。")).toBeInTheDocument();
  });

  it("filters lessons by an ordered subject rail and opens every lesson from More", async () => {
    const user = userEvent.setup();
    vi.mocked(lessonCoursewareService.listCoursewares).mockResolvedValue([lesson, chineseLesson]);
    renderPage();

    await screen.findByText("完成课本第 42 页第 1—6 题");
    await user.click(screen.getByRole("button", { name: /^上课/ }));

    expect(screen.getByRole("complementary", { name: "上课学科" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "选择英语学科，0份课件" })).toBeInTheDocument();
    expect(await screen.findByText("《劝学》文本研读")).toBeInTheDocument();
    expect(screen.queryByText("函数图像")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "选择数学学科，1份课件" }));
    expect(await screen.findByText("函数图像")).toBeInTheDocument();
    expect(screen.queryByText("《劝学》文本研读")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "数学学科上移" }));
    expect(localStorage.getItem("inteschool-classroom-preferences:class-1")).toContain(
      '"lessonSubjectOrder":["数学","语文"',
    );

    await user.click(screen.getByRole("button", { name: "更多课件" }));
    expect(screen.getByRole("heading", { name: "全部上课课件" })).toBeInTheDocument();
    expect(screen.getAllByText("函数图像")).toHaveLength(2);
    expect(screen.getByText("《劝学》文本研读")).toBeInTheDocument();
  });

  it("scrolls active notices outside lesson mode and toggles page fullscreen", async () => {
    const user = userEvent.setup();
    vi.mocked(classroomNoticeService.listNotices).mockResolvedValue([activeNotice, secondNotice]);
    renderPage();

    const noticeBar = await screen.findByRole("status", { name: "班级通知" });
    expect(noticeBar).toHaveTextContent("今天放学后进行卫生检查");
    expect(noticeBar).toHaveTextContent("下午第三节课调整到实验楼");
    expect(noticeBar).toHaveClass("bg-black", "text-amber-300");
    expect(noticeBar.querySelector(".classroom-notice-track")?.children).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: /^上课/ }));
    expect(screen.queryByRole("status", { name: "班级通知" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^作业(?:，|$)/ }));
    expect(screen.getByRole("status", { name: "班级通知" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "全屏" }));
    expect(await screen.findByRole("button", { name: "退出全屏" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "退出全屏" }));
    expect(await screen.findByRole("button", { name: "全屏" })).toBeInTheDocument();
  });

  it("opens homework documents with shared annotation tools and page zoom", async () => {
    const user = userEvent.setup();
    vi.mocked(classroomHomeworkService.listHomeworks).mockResolvedValue([attachedHomework]);
    renderPage();

    await user.click(await screen.findByRole("button", { name: /函数定义\.docx/ }));
    expect(await screen.findByText("函数定义")).toBeInTheDocument();
    expect(extractStoredFile).toHaveBeenCalledWith("/api/files/file-1");

    await user.click(screen.getByRole("button", { name: "放大附件页面" }));
    const toolbar = screen.getByRole("toolbar", { name: "试卷批注工具栏" });
    expect(within(toolbar).getByLabelText("调整批注笔颜色和粗细")).toBeInTheDocument();
    expect(within(toolbar).getByLabelText("调整橡皮大小")).toBeInTheDocument();
    expect(screen.getByTestId("homework-paper-content").style.zoom).toBe("1.25");
    expect(screen.getByText("125%")).toBeInTheDocument();
    await user.click(within(toolbar).getByRole("button", { name: "全屏" }));
    expect(within(toolbar).getByLabelText("退出全屏")).toBeInTheDocument();
  });

  it("opens homework images in a fullscreen viewer with zoom and close controls", async () => {
    const user = userEvent.setup();
    vi.mocked(classroomHomeworkService.listHomeworks).mockResolvedValue([imageHomework]);
    renderPage();

    await user.click(await screen.findByRole("button", { name: /函数图像\.png/ }));

    const viewer = screen.getByRole("dialog", { name: "全屏预览 函数图像.png" });
    expect(viewer).toHaveClass("fixed", "inset-0", "bg-black/75");
    expect(viewer.className).not.toContain("backdrop-blur");
    expect(screen.getByRole("img", { name: "函数图像.png" })).toHaveAttribute("src", "/api/files/image-1");
    expect(screen.getByText("100%")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "放大图片" }));
    expect(screen.getByText("125%")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "缩小图片" }));
    expect(screen.getByText("100%")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "关闭图片" }));
    expect(screen.queryByRole("dialog", { name: "全屏预览 函数图像.png" })).not.toBeInTheDocument();
  });
});
