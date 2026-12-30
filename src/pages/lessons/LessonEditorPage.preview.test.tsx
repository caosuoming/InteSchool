import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { createLessonQuestionSlides } from "@/lib/lesson-slide-questions";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Basket, LessonCourseware, LessonSlideElement, Material, Question, Teacher } from "@/types";

const mocks = vi.hoisted(() => ({
  getCourseware: vi.fn(),
  updateCourseware: vi.fn(),
  publishCourseware: vi.fn(),
  unpublishCourseware: vi.fn(),
  getQuestion: vi.fn(),
  listQuestions: vi.fn(),
  listBaskets: vi.fn(),
  removeQuestion: vi.fn(),
  getMaterial: vi.fn(),
  listMaterials: vi.fn(),
  listMyStudents: vi.fn(),
  listMyClasses: vi.fn(),
  listPersonalClasses: vi.fn(),
  listFollowedStudentIds: vi.fn(),
  listIgnoredStudentIds: vi.fn(),
  getKnowledgeMastery: vi.fn(),
  uploadFile: vi.fn(),
  listLibraryCoursewares: vi.fn(),
  saveOnPageHide: vi.fn(),
  offlineDownload: vi.fn(),
}));

const teacher = {
  id: "teacher-1",
  schoolId: "school-1",
  name: "测试教师",
} as Teacher;

const courseware = {
  id: "lesson-courseware-1",
  teacherId: teacher.id,
  schoolId: teacher.schoolId,
  title: "函数专题课件",
  chapterIds: [],
  knowledgePointIds: [],
  grade: "高一",
  schoolYear: "2026-2027",
  semester: "上学期",
  sourceType: "lecture",
  sourceId: "lecture-1",
  slides: [{
    id: "slide-1",
    type: "section",
    title: "函数专题",
    relatedQuestionIds: [],
    askableStudentIds: [],
  }],
  classIds: [],
  status: "draft",
  lifecycleStatus: "active",
  createdAt: "2026-08-01T00:00:00.000Z",
  updatedAt: "2026-08-01T00:00:00.000Z",
} as LessonCourseware;

vi.mock("@/stores/auth", () => ({
  useAuthStore: () => ({ teacher }),
}));
vi.mock("@/services/courseware", () => ({
  coursewareService: { listCoursewares: mocks.listLibraryCoursewares },
}));
vi.mock("@/services/lessonCourseware", () => ({
  lessonCoursewareService: {
    getCourseware: mocks.getCourseware,
    updateCourseware: mocks.updateCourseware,
    saveOnPageHide: mocks.saveOnPageHide,
    publishCourseware: mocks.publishCourseware,
    unpublishCourseware: mocks.unpublishCourseware,
  },
}));
vi.mock("@/lib/lesson-courseware-offline", () => ({
  downloadOfflineLessonCourseware: mocks.offlineDownload,
}));
vi.mock("@/services/class", () => ({
  classService: {
    listMyStudents: mocks.listMyStudents,
    listMyClasses: mocks.listMyClasses,
    listPersonalClasses: mocks.listPersonalClasses,
  },
}));
vi.mock("@/services/question", () => ({
  questionService: {
    getQuestion: mocks.getQuestion,
    listQuestions: mocks.listQuestions,
  },
}));
vi.mock("@/services/basket", () => ({
  basketService: {
    listBaskets: mocks.listBaskets,
    removeQuestion: mocks.removeQuestion,
  },
}));
vi.mock("@/services/material", () => ({
  materialService: { getMaterial: mocks.getMaterial, listMaterials: mocks.listMaterials },
}));
vi.mock("@/services/studentInteraction", () => ({
  studentInteractionService: {
    listFollowedStudentIds: mocks.listFollowedStudentIds,
    listIgnoredStudentIds: mocks.listIgnoredStudentIds,
  },
}));
vi.mock("@/services/analytics", () => ({
  analyticsService: { getKnowledgeMastery: mocks.getKnowledgeMastery },
}));
vi.mock("@/services/api", () => ({
  uploadFile: mocks.uploadFile,
}));
vi.mock("./PresentationMode", () => ({
  PresentationMode: () => <div>课件预览模式</div>,
}));

import LessonEditorPage from "./LessonEditorPage";

function question(id: string): Question {
  return { id, type: "short", stem: `${id}题干`, answer: `${id}答案`, analysis: "" } as Question;
}

function TutoringDestination() {
  const location = useLocation();
  return <div data-testid="tutoring-destination">{location.pathname}{location.search}</div>;
}

function renderPage(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/my-lessons/:id/edit" element={<LessonEditorPage />} />
        <Route path="/individual-tutoring/coursewares" element={<TutoringDestination />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("LessonEditorPage preview query", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCourseware.mockResolvedValue(courseware);
    mocks.updateCourseware.mockImplementation(async (_id, patch) => ({ ...courseware, ...patch }));
    mocks.publishCourseware.mockImplementation(async () => ({ ...courseware, status: "published" }));
    mocks.unpublishCourseware.mockImplementation(async () => ({ ...courseware, status: "draft" }));
    mocks.getQuestion.mockResolvedValue(null);
    mocks.listQuestions.mockResolvedValue([]);
    mocks.listBaskets.mockResolvedValue([]);
    mocks.removeQuestion.mockResolvedValue(undefined);
    window.confirm = vi.fn(() => false);
    mocks.getMaterial.mockResolvedValue(null);
    mocks.listMaterials.mockResolvedValue([]);
    mocks.listMyStudents.mockResolvedValue([]);
    mocks.listMyClasses.mockResolvedValue([]);
    mocks.listPersonalClasses.mockResolvedValue([]);
    mocks.listFollowedStudentIds.mockResolvedValue([]);
    mocks.listIgnoredStudentIds.mockResolvedValue([]);
    mocks.getKnowledgeMastery.mockResolvedValue([]);
    mocks.uploadFile.mockResolvedValue({ url: "/uploads/pasted.png" });
    mocks.listLibraryCoursewares.mockResolvedValue([]);
    mocks.saveOnPageHide.mockResolvedValue(courseware);
    mocks.offlineDownload.mockResolvedValue({ warnings: [], fileName: "lesson.html" });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
  });

  it("returns a personal teaching class deck to its tutoring class and keeps its affiliation", async () => {
    const personalDeck = {
      ...courseware, schoolId: "previous-school", classIds: ["pc-1", "pc-2"],
    };
    mocks.getCourseware.mockResolvedValue(personalDeck);
    mocks.listPersonalClasses.mockResolvedValue([
      { id: "pc-1", type: "personal", teacherId: teacher.id, name: "个人一班" },
      { id: "pc-2", type: "personal", teacherId: teacher.id, name: "个人二班" },
    ]);
    renderPage("/my-lessons/lesson-courseware-1/edit?classId=pc-2");
    expect(await screen.findByDisplayValue(personalDeck.title)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /授课班级/ }));
    expect(await screen.findByText("个人一班")).toBeInTheDocument();
    expect(screen.getByText("个人二班")).toBeInTheDocument();
    expect(screen.getByText("授课班级 (2)")).toBeInTheDocument();
    expect(screen.getByText("个人课件")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "发布到上课" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "撤回发布" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "预览上课" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "返回" }));
    expect(await screen.findByTestId("tutoring-destination")).toHaveTextContent(
      "/individual-tutoring/coursewares?classId=pc-2",
    );
  });

  it("does not offer withdrawal for an already published personal class deck", async () => {
    mocks.getCourseware.mockResolvedValue({
      ...courseware,
      classIds: ["pc-1"],
      status: "published",
      publishedAt: "2026-11-01T12:00:00.000Z",
    });
    mocks.listPersonalClasses.mockResolvedValue([
      { id: "pc-1", type: "personal", teacherId: teacher.id, name: "个人一班" },
    ]);
    renderPage(`/my-lessons/${courseware.id}/edit`);

    expect(await screen.findByText("个人课件")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "撤回发布" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "发布到上课" })).not.toBeInTheDocument();
    expect(screen.queryByText("已发布")).not.toBeInTheDocument();
    expect(mocks.publishCourseware).not.toHaveBeenCalled();
    expect(mocks.unpublishCourseware).not.toHaveBeenCalled();
  });

  it("removes every GGB insert entry from the lesson editor", async () => {
    renderPage("/my-lessons/lesson-courseware-1/edit");
    await screen.findByRole("button", { name: "添加页面" });
    expect(screen.queryByRole("button", { name: "插入 GGB 课件" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /插入 GGB/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/插入 GGB/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "插入 GGB 素材" })).not.toBeInTheDocument();
  });

  it("reorders slides while keeping the selected slide and saves the new order", async () => {
    mocks.getCourseware.mockResolvedValue({
      ...courseware,
      slides: [
        { id: "slide-1", type: "knowledge", title: "第一页", content: "第一段" },
        { id: "slide-2", type: "knowledge", title: "第二页", content: "第二段" },
        { id: "slide-3", type: "knowledge", title: "第三页", content: "第三段" },
      ],
    });
    renderPage("/my-lessons/lesson-courseware-1/edit");
    await screen.findByRole("button", { name: "拖动排序：第 1 页" });
    expect(screen.getAllByRole("button", { name: /拖动排序：第/ })).toHaveLength(3);
    fireEvent.click(screen.getByText("第二段").closest(".group")!);
    expect(screen.getByText("第 2 页，共 3 页")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "下移第 1 页" }));
    expect(screen.getByText("第 1 页，共 3 页")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.updateCourseware).toHaveBeenCalled());
    const savedSlides = mocks.updateCourseware.mock.calls.at(-1)?.[1].slides as LessonCourseware["slides"];
    expect(savedSlides.map((slide) => slide.id)).toEqual(["slide-2", "slide-1", "slide-3"]);
  });

  it("aligns the question ordinal with the first line of its stem", async () => {
    mocks.getCourseware.mockResolvedValue({
      ...courseware,
      slides: [
        { id: "slide-1", type: "question", title: "题目一", questionSnapshot: { stem: "首题题干", type: "shortAnswer" } },
        { id: "slide-2", type: "question", title: "题目二", questionSnapshot: { stem: "第二题题干", type: "shortAnswer" } },
      ],
    });
    renderPage("/my-lessons/lesson-courseware-1/edit");
    const number = await screen.findByTestId("lesson-question-number");
    expect(number).toHaveTextContent("1.");
    expect(number.parentElement).toHaveClass("flex", "items-start");
    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    expect(number).toHaveTextContent("2.");
  });

  it("keeps existing GGB elements editable and insertable through basket materials", async () => {
    mocks.getCourseware.mockResolvedValue({
      ...courseware,
      slides: [
        {
          id: "slide-1",
          type: "knowledge",
          title: "第一页",
          backgroundColor: "#F1F7FF",
          elements: [
            { id: "ggb-existing", kind: "geogebra", src: "/api/files/existing", title: "已有交互圆", x: 10, y: 10, width: 60, height: 60 },
          ],
        },
        { id: "slide-2", type: "question", title: "第二页" },
      ],
    });
    const ggbMaterial = {
      id: "material-ggb",
      type: "file",
      title: "交互圆",
      content: "",
      fileUrl: "/api/files/circle",
      fileName: "circle.ggb",
    } as Material;
    mocks.listBaskets.mockResolvedValue([{
      id: "basket-1",
      teacherId: teacher.id,
      name: "默认资源篮",
      questionIds: [],
      materialIds: [ggbMaterial.id],
    } as Basket]);
    mocks.getMaterial.mockResolvedValue(ggbMaterial);

    renderPage("/my-lessons/lesson-courseware-1/edit");
    expect(await screen.findByLabelText("已有交互圆")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "素材" }));
    await screen.findByRole("heading", { name: "从资源篮插入素材" });
    fireEvent.click(screen.getByRole("button", { name: `插入素材：${ggbMaterial.title}` }));
    expect(screen.getByText("第 1 页，共 2 页")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.updateCourseware).toHaveBeenCalled());
    const slides = mocks.updateCourseware.mock.calls.at(-1)?.[1].slides as LessonCourseware["slides"];
    expect(slides).toHaveLength(2);
    expect(slides[0]).toMatchObject({
      backgroundColor: "#F1F7FF",
      elements: [
        { id: "ggb-existing", kind: "geogebra", src: "/api/files/existing" },
        { kind: "geogebra", title: "交互圆", src: "/api/files/circle", x: 10, y: 10, width: 75, height: 75 },
      ],
    });
    expect(slides[1].elements).toBeUndefined();
  });

  it("disables save while clean and can undo unsaved courseware changes", async () => {
    mocks.listMyClasses.mockResolvedValue([{ id: "class-1", type: "school", schoolId: teacher.schoolId, grade: "高一", name: "1班" }]);
    renderPage(`/my-lessons/${courseware.id}/edit`);

    const saveButton = await screen.findByRole("button", { name: "保存" });
    const undoButton = screen.getByRole("button", { name: "撤销" });
    expect(saveButton).toBeDisabled();
    expect(undoButton).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "授课班级" }));
    fireEvent.click(await screen.findByRole("button", { name: "高一 · 1班" }));
    fireEvent.click(screen.getByRole("button", { name: "完成" }));

    expect(saveButton).toBeEnabled();
    expect(undoButton).toBeEnabled();
    fireEvent.click(undoButton);
    expect(saveButton).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "授课班级" }));
    fireEvent.click(await screen.findByRole("button", { name: "高一 · 1班" }));
    fireEvent.click(screen.getByRole("button", { name: "保存班级" }));

    await waitFor(() => {
      expect(mocks.updateCourseware).toHaveBeenCalledWith(
        courseware.id,
        expect.objectContaining({ classIds: ["class-1"] }),
      );
      expect(saveButton).toBeDisabled();
    });
  });

  it("groups metadata and editing actions into separate toolbar rows", async () => {
    renderPage(`/my-lessons/${courseware.id}/edit`);
    await screen.findByRole("textbox", { name: "课件名称" });
    const info = screen.getByTestId("lesson-editor-toolbar-info");
    const actions = screen.getByTestId("lesson-editor-toolbar-actions");
    expect(info).toContainElement(screen.getByRole("button", { name: "授课班级" }));
    expect(info).toContainElement(screen.getByRole("button", { name: "关联板书" }));
    expect(info).toContainElement(screen.getByRole("button", { name: "全屏" }));
    expect(actions).toContainElement(screen.getByRole("button", { name: "撤销" }));
    expect(actions).toContainElement(screen.getByRole("button", { name: "保存" }));
    expect(actions).toContainElement(screen.getByRole("button", { name: "下载" }));
    expect(actions).toContainElement(screen.getByRole("button", { name: "预览上课" }));
  });

  it("opens the editor fullscreen without hiding dialogs and restores layout on exit or Esc", async () => {
    let fullscreenElement: Element | null = null;
    const previousElement = Object.getOwnPropertyDescriptor(document, "fullscreenElement");
    const previousEnter = Object.getOwnPropertyDescriptor(document.documentElement, "requestFullscreen");
    const previousExit = Object.getOwnPropertyDescriptor(document, "exitFullscreen");
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => fullscreenElement,
    });
    const requestFullscreen = vi.fn(async () => {
      fullscreenElement = document.documentElement;
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    const exitFullscreen = vi.fn(async () => {
      fullscreenElement = null;
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true, value: requestFullscreen,
    });
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true, value: exitFullscreen,
    });
    try {
      renderPage(`/my-lessons/${courseware.id}/edit`);
      const fullscreenButton = await screen.findByRole("button", { name: "全屏" });
      const editor = screen.getByTestId("lesson-editor-toolbar").parentElement!;
      expect(editor).not.toHaveClass("fixed");
      fireEvent.click(fullscreenButton);
      await waitFor(() => expect(screen.getByRole("button", { name: "退出全屏" })).toBeInTheDocument());
      expect(requestFullscreen).toHaveBeenCalledOnce();
      expect(editor).toHaveClass("fixed", "inset-0", "z-40");
      fireEvent.click(screen.getByRole("button", { name: "授课班级" }));
      expect(await screen.findByText("选择授课班级")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "退出全屏" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "全屏" })).toBeInTheDocument());
      expect(exitFullscreen).toHaveBeenCalledOnce();
      expect(editor).not.toHaveClass("fixed");
      fireEvent.click(screen.getByRole("button", { name: "全屏" }));
      await screen.findByRole("button", { name: "退出全屏" });
      fullscreenElement = null;
      document.dispatchEvent(new Event("fullscreenchange"));
      await waitFor(() => expect(screen.getByRole("button", { name: "全屏" })).toBeInTheDocument());
      expect(editor).not.toHaveClass("fixed");
    } finally {
      for (const [target, key, old] of [
        [document, "fullscreenElement", previousElement],
        [document.documentElement, "requestFullscreen", previousEnter],
        [document, "exitFullscreen", previousExit],
      ] as const) {
        if (old) Object.defineProperty(target, key, old);
        else Reflect.deleteProperty(target, key);
      }
    }
  });

  it("retains undo history across a successful manual save", async () => {
    renderPage(`/my-lessons/${courseware.id}/edit`);
    const title = await screen.findByRole("textbox", { name: "课件名称" });
    fireEvent.change(title, { target: { value: "第一版标题" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "保存" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "撤销" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "撤销" }));
    expect(title).toHaveValue("函数专题课件");
    expect(screen.getByRole("button", { name: "保存" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.updateCourseware).toHaveBeenCalledWith(
      courseware.id, expect.objectContaining({ title: "函数专题课件" }),
    ));
  });

  it("saves a personal lesson before returning to its class page", async () => {
    mocks.getCourseware.mockResolvedValue({ ...courseware, classIds: ["pc-1"] });
    mocks.listPersonalClasses.mockResolvedValue([{
      id: "pc-1", type: "personal", teacherId: teacher.id, name: "个人一班",
    }]);
    renderPage(`/my-lessons/${courseware.id}/edit?classId=pc-1`);
    fireEvent.change(await screen.findByRole("textbox", { name: "课件名称" }), {
      target: { value: "返回前保存的标题" },
    });
    fireEvent.click(screen.getByRole("button", { name: "返回" }));
    await waitFor(() => expect(mocks.updateCourseware).toHaveBeenCalledWith(
      courseware.id, expect.objectContaining({ title: "返回前保存的标题" }),
    ));
    expect(await screen.findByTestId("tutoring-destination")).toHaveTextContent(
      "/individual-tutoring/coursewares?classId=pc-1",
    );
  });

  it("blocks return when the save fails", async () => {
    mocks.getCourseware.mockResolvedValue({ ...courseware, classIds: ["pc-1"] });
    mocks.listPersonalClasses.mockResolvedValue([{
      id: "pc-1", type: "personal", teacherId: teacher.id, name: "个人一班",
    }]);
    mocks.updateCourseware.mockRejectedValueOnce(new Error("Network failure"));
    renderPage(`/my-lessons/${courseware.id}/edit`);
    fireEvent.change(await screen.findByRole("textbox", { name: "课件名称" }), {
      target: { value: "未能保存的标题" },
    });
    fireEvent.click(screen.getByRole("button", { name: "返回" }));
    await waitFor(() => expect(mocks.updateCourseware).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("tutoring-destination")).not.toBeInTheDocument();
  });

  it("saves changes before generating the offline download", async () => {
    renderPage(`/my-lessons/${courseware.id}/edit`);
    fireEvent.change(await screen.findByRole("textbox", { name: "课件名称" }), {
      target: { value: "下载前保存的标题" },
    });
    fireEvent.click(screen.getByRole("button", { name: "下载" }));
    await waitFor(() => expect(mocks.offlineDownload).toHaveBeenCalled());
    expect(mocks.updateCourseware).toHaveBeenCalledWith(
      courseware.id, expect.objectContaining({ title: "下载前保存的标题" }),
    );
    expect(mocks.updateCourseware.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.offlineDownload.mock.invocationCallOrder[0],
    );
  });

  it("issues a keepalive save when the document is closed", async () => {
    renderPage(`/my-lessons/${courseware.id}/edit`);
    fireEvent.change(await screen.findByRole("textbox", { name: "课件名称" }), {
      target: { value: "关闭前标题" },
    });
    fireEvent(window, new Event("pagehide"));
    expect(mocks.saveOnPageHide).toHaveBeenCalledWith(
      courseware.id, expect.objectContaining({ title: "关闭前标题" }),
    );
  });

  it("auto-saves dirty content after five minutes", async () => {
    renderPage(`/my-lessons/${courseware.id}/edit`);
    const title = await screen.findByRole("textbox", { name: "课件名称" });
    vi.useFakeTimers();
    try {
      fireEvent.change(title, { target: { value: "五分钟后保存（最终）" } });
      await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60_000); });
      expect(mocks.updateCourseware).toHaveBeenCalledWith(
        courseware.id, expect.objectContaining({ title: "五分钟后保存（最终）" }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("pastes a system clipboard image from the inspector button", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { read: vi.fn().mockResolvedValue([{
        types: ["image/png"],
        getType: vi.fn().mockResolvedValue(new Blob(["external-image"], { type: "image/png" })),
      }]) },
    });
    renderPage(`/my-lessons/${courseware.id}/edit`);
    await screen.findByRole("textbox", { name: "课件名称" });
    fireEvent.click(screen.getByRole("button", { name: "粘贴元素" }));
    await waitFor(() => expect(mocks.uploadFile).toHaveBeenCalledWith(
      expect.objectContaining({ name: "clipboard-1.png", type: "image/png" }),
    ));
  });

  it("pastes system clipboard text as a slide element via the inspector", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { readText: vi.fn().mockResolvedValue("剪贴板外部文本") },
    });
    renderPage(`/my-lessons/${courseware.id}/edit`);
    await screen.findByRole("textbox", { name: "课件名称" });
    fireEvent.click(screen.getByRole("button", { name: "粘贴元素" }));
    expect((await screen.findAllByText("剪贴板外部文本")).length).toBeGreaterThan(0);
  });

  it("opens linked courseware directly in preview mode when preview=1", async () => {
    renderPage(`/my-lessons/${courseware.id}/edit?preview=1`);

    expect(await screen.findByText("课件预览模式")).toBeInTheDocument();
  });

  it("clears former-school classes and rebinds the lesson to the current school when publishing", async () => {
    const formerSchoolCourseware = {
      ...courseware,
      schoolId: "school-old",
      classIds: ["old-class"],
      status: "published" as const,
    };
    mocks.getCourseware.mockResolvedValue(formerSchoolCourseware);
    mocks.updateCourseware.mockImplementation(async (_id, patch) => ({
      ...formerSchoolCourseware,
      ...patch,
    }));
    mocks.listMyClasses.mockResolvedValue([{
      id: "class-1",
      type: "school",
      schoolId: teacher.schoolId,
      grade: "高一",
      name: "1班",
    }]);

    renderPage(`/my-lessons/${courseware.id}/edit`);

    expect(await screen.findByRole("textbox", { name: "课件名称" })).toHaveValue(courseware.title);
    expect(screen.getByRole("button", { name: "授课班级" })).toBeInTheDocument();
    expect(screen.getByText("草稿")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "授课班级" }));
    fireEvent.click(await screen.findByRole("button", { name: "高一 · 1班" }));
    fireEvent.click(screen.getByRole("button", { name: "完成" }));
    fireEvent.click(screen.getByRole("button", { name: "发布到上课" }));

    await waitFor(() => {
      expect(mocks.updateCourseware).toHaveBeenCalledWith(
        courseware.id,
        expect.objectContaining({
          schoolId: "school-1",
          classIds: ["class-1"],
          status: "draft",
          publishedAt: undefined,
        }),
      );
      expect(mocks.publishCourseware).toHaveBeenCalledWith(courseware.id);
    });
  });

  it("replaces publish with unpublish for published courseware and allows publishing again after withdrawal", async () => {
    let storedCourseware: LessonCourseware = {
      ...courseware,
      classIds: ["class-1"],
      status: "published",
      publishedAt: "2026-09-14T12:00:00.000Z",
    };
    mocks.getCourseware.mockImplementation(async () => storedCourseware);
    mocks.updateCourseware.mockImplementation(async (_id, patch) => {
      storedCourseware = { ...storedCourseware, ...patch };
      return storedCourseware;
    });
    mocks.unpublishCourseware.mockImplementation(async () => {
      storedCourseware = { ...storedCourseware, status: "draft", publishedAt: undefined };
      return storedCourseware;
    });
    mocks.publishCourseware.mockImplementation(async () => {
      storedCourseware = {
        ...storedCourseware,
        status: "published",
        publishedAt: "2026-09-14T12:05:00.000Z",
      };
      return storedCourseware;
    });

    renderPage(`/my-lessons/${courseware.id}/edit`);

    const unpublishButton = await screen.findByRole("button", { name: "撤回发布" });
    expect(screen.queryByRole("button", { name: "发布到上课" })).not.toBeInTheDocument();

    fireEvent.click(unpublishButton);

    await waitFor(() => {
      expect(mocks.unpublishCourseware).toHaveBeenCalledWith(courseware.id);
      expect(screen.getByRole("button", { name: "发布到上课" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "发布到上课" }));

    await waitFor(() => {
      expect(mocks.publishCourseware).toHaveBeenCalledWith(courseware.id);
      expect(screen.getByRole("button", { name: "撤回发布" })).toBeInTheDocument();
    });
  });

  it("keeps normal courseware navigation in edit mode without the preview query", async () => {
    renderPage(`/my-lessons/${courseware.id}/edit`);

    expect(await screen.findByRole("textbox", { name: "课件名称" })).toHaveValue(courseware.title);
    expect(screen.queryByText("课件预览模式")).not.toBeInTheDocument();
  });

  it("edits the courseware name directly from the top-left toolbar", async () => {
    renderPage(`/my-lessons/${courseware.id}/edit`);

    const titleInput = await screen.findByRole("textbox", { name: "课件名称" });
    const saveButton = screen.getByRole("button", { name: "保存" });
    fireEvent.change(titleInput, { target: { value: "函数课堂版" } });

    expect(titleInput).toHaveValue("函数课堂版");
    expect(saveButton).toBeEnabled();
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mocks.updateCourseware).toHaveBeenCalledWith(
        courseware.id,
        expect.objectContaining({ title: "函数课堂版" }),
      );
    });
  });

  it("pastes clipboard images directly onto the current slide as free elements", async () => {
    renderPage(`/my-lessons/${courseware.id}/edit`);
    const hint = await screen.findByText(/也可直接粘贴剪贴板图片/);
    const image = new File(["pasted-image"], "clipboard.png", { type: "image/png" });

    fireEvent.paste(hint, {
      clipboardData: {
        files: [image],
        items: [],
      },
    });

    await waitFor(() => {
      expect(mocks.uploadFile).toHaveBeenCalledWith(image);
      expect(screen.getByAltText("clipboard.png")).toHaveAttribute("src", "/uploads/pasted.png");
    });
    expect(screen.getByRole("button", { name: "保存" })).toBeEnabled();
  });

  it("copies a free element and pastes an independent clone onto another slide", async () => {
    const sourceElement = {
      id: "element-source",
      kind: "text",
      content: "跨页复制文本",
      x: 18,
      y: 22,
      width: 44,
      height: 16,
      fontSize: 28,
      fontWeight: "bold",
      textAlign: "center",
      enterAnimation: "rise",
      actionAnimation: "pulse",
      exitAnimation: "fade",
      animationOrder: 2,
    } satisfies LessonSlideElement;
    const clipboardCourseware: LessonCourseware = {
      ...courseware,
      slides: [
        { ...courseware.slides[0], id: "slide-source", title: "来源页", elements: [sourceElement] },
        { ...courseware.slides[0], id: "slide-target", title: "目标页", elements: [] },
      ],
    };
    mocks.getCourseware.mockResolvedValue(clipboardCourseware);

    renderPage(`/my-lessons/${courseware.id}/edit`);

    fireEvent.click(await screen.findByRole("button", { name: "跨页复制文本" }));
    fireEvent.click(await screen.findByRole("button", { name: "复制元素" }, { timeout: 5_000 }));
    fireEvent.click(screen.getByText("目标页"));

    const pasteButton = screen.getByRole("button", { name: "粘贴元素" });
    expect(pasteButton).toBeEnabled();
    fireEvent.click(pasteButton);
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(mocks.updateCourseware).toHaveBeenCalled();
    });
    const savedSlides = mocks.updateCourseware.mock.calls.at(-1)?.[1].slides as LessonCourseware["slides"];
    expect(savedSlides[0].elements).toEqual([sourceElement]);
    expect(savedSlides[1].elements).toHaveLength(1);
    expect(savedSlides[1].elements?.[0]).toMatchObject({
      ...sourceElement,
      id: expect.not.stringMatching(/^element-source$/),
    });
  });

  it("cuts a free element from its source slide and pastes it onto another slide", async () => {
    const sourceElement = {
      id: "element-cut-source",
      kind: "image",
      src: "/uploads/source.png",
      alt: "待剪切图片",
      x: 9,
      y: 13,
      width: 36,
      height: 30,
      enterAnimation: "fade",
    } satisfies LessonSlideElement;
    const clipboardCourseware: LessonCourseware = {
      ...courseware,
      slides: [
        { ...courseware.slides[0], id: "slide-source", title: "剪切来源页", elements: [sourceElement] },
        { ...courseware.slides[0], id: "slide-target", title: "剪切目标页", elements: [] },
      ],
    };
    mocks.getCourseware.mockResolvedValue(clipboardCourseware);

    renderPage(`/my-lessons/${courseware.id}/edit`);

    fireEvent.click(await screen.findByRole("button", { name: "待剪切图片" }));
    fireEvent.click(await screen.findByRole("button", { name: "剪切元素" }));
    fireEvent.click(screen.getByText("剪切目标页"));
    fireEvent.click(screen.getByRole("button", { name: "粘贴元素" }));
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(mocks.updateCourseware).toHaveBeenCalled();
    });
    const savedSlides = mocks.updateCourseware.mock.calls.at(-1)?.[1].slides as LessonCourseware["slides"];
    expect(savedSlides[0].elements).toEqual([]);
    expect(savedSlides[1].elements).toHaveLength(1);
    expect(savedSlides[1].elements?.[0]).toMatchObject({
      ...sourceElement,
      id: expect.not.stringMatching(/^element-cut-source$/),
    });
  });

  it("inserts questions only from the teacher resource baskets", async () => {
    const question = {
      id: "question-basket-1",
      type: "single",
      stem: "若 $x^2=4$，则 $x$ 等于？",
      options: ["$2$", "$-2$", "$\\pm2$"],
      answer: "$\\pm2$",
      analysis: "由平方根定义可得。",
    } as unknown as Question;
    mocks.listBaskets.mockResolvedValue([{
      id: "basket-1",
      teacherId: teacher.id,
      name: "默认资源篮",
      questionIds: [question.id],
      materialIds: [],
    } as Basket]);
    mocks.getQuestion.mockImplementation(async (questionId: string) => (
      questionId === question.id ? question : null
    ));

    renderPage(`/my-lessons/${courseware.id}/edit`);
    expect(await screen.findByRole("textbox", { name: "课件名称" })).toHaveValue(courseware.title);

    fireEvent.click(screen.getByRole("button", { name: "题目" }));

    expect(await screen.findByRole("heading", { name: "从资源篮插入题目" })).toBeInTheDocument();
    expect(mocks.listBaskets).toHaveBeenCalledWith(teacher.id);
    expect(mocks.getQuestion).toHaveBeenCalledWith(question.id);
    fireEvent.click(screen.getByRole("button", { name: "插入" }));

    expect(await screen.findByText("第 2 页，共 2 页")).toBeInTheDocument();
    expect(document.querySelector(".katex")).not.toBeNull();
  });

  it("selects multiple basket questions and inserts one page per question or one shared page", async () => {
    const questions = [
      { id: "q1", type: "short", stem: "第一道", answer: "一", analysis: "" },
      { id: "q2", type: "short", stem: "第二道", answer: "二", analysis: "" },
    ] as Question[];
    mocks.listBaskets.mockResolvedValue([{ id: "basket", teacherId: teacher.id, name: "题库", questionIds: questions.map((item) => item.id), materialIds: [] } as Basket]);
    mocks.getQuestion.mockImplementation(async (id: string) => questions.find((item) => item.id === id) || null);
    renderPage(`/my-lessons/${courseware.id}/edit`);
    await screen.findByRole("textbox", { name: "课件名称" });
    fireEvent.click(screen.getByRole("button", { name: "题目" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "选择第 1 道题" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "选择第 2 道题" }));
    fireEvent.click(screen.getByRole("button", { name: "插入所选题目（2）" }));
    expect(await screen.findByText("第 2 页，共 3 页")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.updateCourseware).toHaveBeenCalled());
    expect(mocks.updateCourseware.mock.calls.at(-1)?.[1].slides).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "题目" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "选择第 1 道题" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "选择第 2 道题" }));
    fireEvent.click(screen.getByRole("radio", { name: "多题一页" }));
    fireEvent.click(screen.getByRole("button", { name: "插入所选题目（2）" }));
    await waitFor(() => expect(document.querySelector("[data-question-count='2']")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.updateCourseware).toHaveBeenCalledTimes(2));
    const saved = mocks.updateCourseware.mock.calls.at(-1)?.[1].slides as LessonCourseware["slides"];
    expect(saved).toHaveLength(4);
    expect(saved[2].questionItems?.map((item) => item.questionId)).toEqual(["q1", "q2"]);
  });

  it("renames question insertion after checking multiple pages and merges their questions", async () => {
    const questions = createLessonQuestionSlides([question("q1"), question("q2"), question("q3")], "single");
    mocks.getCourseware.mockResolvedValue({ ...courseware, slides: questions });
    renderPage(`/my-lessons/${courseware.id}/edit`);
    await screen.findByRole("checkbox", { name: "选择第 1 页" });
    fireEvent.click(screen.getByRole("checkbox", { name: "选择第 1 页" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "选择第 3 页" }));
    fireEvent.click(screen.getByRole("button", { name: "多页合并" }));
    expect(await screen.findByText("第 1 页，共 2 页")).toBeInTheDocument();
    expect(document.querySelector("[data-question-count='2']")).toBeInTheDocument();
    expect(screen.getByText("q1题干")).toBeInTheDocument();
    expect(screen.getByText("q3题干")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "上一页" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    expect(screen.getAllByText("q2题干")).toHaveLength(2);
  });

  it("edits any question, extracts its image and persists their new order", async () => {
    const [multi] = createLessonQuestionSlides([question("q1"), question("q2"), question("q3")], "multiple");
    multi.questionItems![1].snapshot.stem = '第二题<img src="/api/files/second.png" alt="第二题图" />';
    multi.questionItems = multi.questionItems!.map((item) => ({
      ...item,
      snapshot: { ...item.snapshot, stem: item.snapshot.stem.replace(/q2题干(?=<img)/, "") },
    }));
    mocks.getCourseware.mockResolvedValue({ ...courseware, slides: [multi] });
    renderPage(`/my-lessons/${courseware.id}/edit`);

    await waitFor(() => expect(document.querySelector("[data-lesson-slide-canvas] img[alt='第二题图']")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "属性" }));
    await screen.findByRole("button", { name: "编辑第 2 题题干" });
    const canvas = document.querySelector<HTMLElement>("[data-lesson-slide-canvas]")!;
    vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, width: 1000, height: 500, right: 1000, bottom: 500, x: 0, y: 0, toJSON: () => ({}),
    });
    const embedded = canvas.querySelector<HTMLImageElement>("img[alt='第二题图']")!;
    vi.spyOn(embedded, "getBoundingClientRect").mockReturnValue({
      left: 600, top: 100, width: 200, height: 100, right: 800, bottom: 200, x: 600, y: 100, toJSON: () => ({}),
    });
    fireEvent.click(embedded);
    await waitFor(() => expect(canvas.querySelectorAll("img[alt='第二题图']")).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: "返回页面属性" }));
    fireEvent.click(screen.getByRole("button", { name: "编辑第 2 题题干" }));
    expect(await screen.findByRole("heading", { name: "编辑第 2 题题干" })).toBeInTheDocument();
    const formulaEditor = document.querySelector<HTMLElement>("[contenteditable='true']")!;
    formulaEditor.innerHTML = "第二题修改后";
    fireEvent.click(screen.getAllByRole("button", { name: "保存" }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole("heading", { name: "编辑第 2 题题干" })).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "下移第 1 题" }));
    expect(screen.getByText("第 1 题").closest("li")).toHaveTextContent("第二题修改后");
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.updateCourseware).toHaveBeenCalled());
    const saved = mocks.updateCourseware.mock.calls.at(-1)?.[1].slides[0] as LessonCourseware["slides"][number];
    expect(saved.questionItems?.map((item) => item.questionId)).toEqual(["q2", "q1", "q3"]);
    expect(saved.questionItems?.[0].snapshot.stem).toContain("第二题修改后");
    expect(saved.questionItems?.[0].snapshot.stem).not.toContain("second.png");
    expect(saved.questionSnapshot).toEqual(saved.questionItems?.[0].snapshot);
    expect(saved.questionId).toBe("q2");
    expect(saved.elements?.find((element) => element.kind === "image" && element.src === "/api/files/second.png"))
      .toMatchObject({ questionSection: "stem", questionIndex: 0, x: 60, y: 20 });

    fireEvent.click(screen.getByRole("button", { name: "下载" }));
    await waitFor(() => expect(mocks.offlineDownload).toHaveBeenCalled());
    expect(mocks.offlineDownload.mock.calls.at(-1)?.[0].slides[0].questionItems.map((item: { questionId?: string }) => item.questionId))
      .toEqual(["q2", "q1", "q3"]);
  });

  it("edits second-question options and persists custom positions on single and multi-question pages", async () => {
    const [single] = createLessonQuestionSlides([question("q1")], "single");
    const [multi] = createLessonQuestionSlides([
      { ...question("q2"), type: "single", options: ["原 A", "原 B"] },
      { ...question("q3"), type: "single", options: ["三 A", "三 B"] },
    ], "multiple");
    mocks.getCourseware.mockResolvedValue({ ...courseware, slides: [single, multi] });
    renderPage(`/my-lessons/${courseware.id}/edit`);
    await waitFor(() => expect(document.querySelector("[data-question-index='0'] .question-rich-content")).toHaveTextContent("q1题干"));
    fireEvent.click(screen.getByRole("button", { name: "属性" }));
    fireEvent.click(await screen.findByRole("button", { name: "启用第 1 题自由位置" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "第 1 题横坐标" }), { target: { value: "7" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "第 1 题纵坐标" }), { target: { value: "24" } });
    await waitFor(() => {
      expect(screen.getByRole("spinbutton", { name: "第 1 题横坐标" })).toHaveValue(7);
      expect(screen.getByRole("spinbutton", { name: "第 1 题纵坐标" })).toHaveValue(24);
    });

    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    await waitFor(() => expect(document.querySelectorAll("[data-question-index='1'] [data-question-option-index='0'] .question-rich-content").length).toBeGreaterThan(0));
    const secondOption = document.querySelectorAll<HTMLElement>("[data-question-index='1'] [data-question-option-index='0'] .question-rich-content")[0];
    fireEvent.click(secondOption);
    const optionEditor = await screen.findByRole("textbox", { name: "第 2 题选项 A内容" });
    fireEvent.change(optionEditor, { target: { value: "修改后的第二题 A" } });
    fireEvent.click(screen.getByRole("button", { name: "完成编辑" }));
    expect(screen.getByText("修改后的第二题 A")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "启用第 1 题自由位置" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "第 1 题横坐标" }), { target: { value: "6" } });
    await waitFor(() => expect(screen.getByRole("spinbutton", { name: "第 1 题横坐标" })).toHaveValue(6));
    fireEvent.click(screen.getByRole("button", { name: "下移第 1 题" }));

    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.updateCourseware).toHaveBeenCalled());
    const saved = mocks.updateCourseware.mock.calls.at(-1)?.[1].slides as LessonCourseware["slides"];
    expect(saved[0].questionItems?.[0].layout).toMatchObject({ x: 7, y: 24 });
    expect(saved[1].questionItems?.map((item) => item.questionId)).toEqual(["q3", "q2"]);
    expect(saved[1].questionItems?.[0].snapshot.options?.[0]).toBe("修改后的第二题 A");
    expect(saved[1].questionItems?.[1].snapshot.options?.[0]).toBe("原 A");
    expect(saved[1].questionItems?.[1].layout).toMatchObject({ x: 6 });
    expect(saved[1].questionId).toBe("q3");
    expect(saved[1].questionSnapshot).toEqual(saved[1].questionItems?.[0].snapshot);

    fireEvent.click(screen.getByRole("button", { name: "预览上课" }));
    expect(screen.getByText("课件预览模式")).toBeInTheDocument();
    expect(mocks.updateCourseware).toHaveBeenCalled();
  });

  it("persists a keyboard drag reorder of questions", async () => {
    const [multi] = createLessonQuestionSlides([question("q1"), question("q2")], "multiple");
    mocks.getCourseware.mockResolvedValue({ ...courseware, slides: [multi] });
    renderPage(`/my-lessons/${courseware.id}/edit`);
    await screen.findByText("q2题干");
    fireEvent.click(screen.getByRole("button", { name: "属性" }));
    const handle = await screen.findByRole("button", { name: "拖动排序：第 2 题" });
    document.querySelectorAll<HTMLElement>("[data-question-editor-index]").forEach((row, index) => {
      const top = index * 120;
      vi.spyOn(row, "getBoundingClientRect").mockReturnValue({
        left: 0, top, width: 220, height: 110, right: 220, bottom: top + 110, x: 0, y: top, toJSON: () => ({}),
      });
    });

    handle.focus();
    fireEvent.keyDown(handle, { code: "Space", key: " " });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    fireEvent.keyDown(handle, { code: "ArrowUp", key: "ArrowUp" });
    fireEvent.keyDown(handle, { code: "Space", key: " " });
    await waitFor(() => expect(screen.getByText("第 1 题").closest("li")).toHaveTextContent("q2题干"));

    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.updateCourseware).toHaveBeenCalled());
    const saved = mocks.updateCourseware.mock.calls.at(-1)?.[1].slides[0] as LessonCourseware["slides"][number];
    expect(saved.questionItems?.map((item) => item.questionId)).toEqual(["q2", "q1"]);
    expect(saved.questionId).toBe("q2");
  });

  it("prefers the basket matching the lesson audience and can remove the inserted question from it", async () => {
    const audienceCourseware = {
      ...courseware,
      classIds: ["class-1"],
    } as LessonCourseware;
    const question = {
      id: "question-class-1",
      type: "single",
      stem: '<p>观察函数图像。</p><img src="/api/files/function.png" alt="函数图像">',
      options: ["递增", "递减"],
      answer: "递增",
      analysis: "观察图像可知。",
    } as unknown as Question;
    const defaultBasket = {
      id: "basket-default",
      teacherId: teacher.id,
      name: "默认资源篮",
      questionIds: [],
      materialIds: [],
      classIds: [],
      isDefault: true,
    } as Basket;
    const matchingBasket = {
      id: "basket-class-1",
      teacherId: teacher.id,
      name: "一班资源篮",
      questionIds: [question.id],
      materialIds: [],
      classIds: ["class-1"],
    } as Basket;

    mocks.getCourseware.mockResolvedValue(audienceCourseware);
    mocks.updateCourseware.mockImplementation(async (_id, patch) => ({
      ...audienceCourseware,
      ...patch,
    }));
    mocks.listBaskets.mockResolvedValue([defaultBasket, matchingBasket]);
    mocks.getQuestion.mockImplementation(async (questionId: string) => (
      questionId === question.id ? question : null
    ));
    window.confirm = vi.fn(() => true);

    renderPage(`/my-lessons/${courseware.id}/edit`);
    expect(await screen.findByRole("textbox", { name: "课件名称" })).toHaveValue(courseware.title);

    fireEvent.click(screen.getByRole("button", { name: "题目" }));

    const basketSelect = await screen.findByRole("combobox", { name: "选择资源篮" });
    expect(basketSelect).toHaveValue(matchingBasket.id);
    expect(screen.getByText("使用对象：1 个班级")).toBeInTheDocument();
    expect(await screen.findByText("观察函数图像。")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "插入" }));

    await waitFor(() => {
      expect(mocks.removeQuestion).toHaveBeenCalledWith(matchingBasket.id, question.id);
      expect(screen.getByAltText("函数图像")).toHaveAttribute("src", "/api/files/function.png");
    });

    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.updateCourseware).toHaveBeenCalled());
    const savedSlides = mocks.updateCourseware.mock.calls.at(-1)?.[1].slides as LessonCourseware["slides"];
    const insertedSlide = savedSlides[1];
    expect(insertedSlide.questionSnapshot?.stem).toBe("<p>观察函数图像。</p>");
    expect(insertedSlide.elements).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: "image",
        src: "/api/files/function.png",
        questionSection: "stem",
      }),
    ]));
  });

  it("inserts math lab basket materials as embeddable preview elements", async () => {
    const content = JSON.stringify({
      version: 1,
      kind: "mathLab",
      tab: "2d",
      geometry2d: {
        objects: [
          { id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true },
          { id: "p2", type: "point", label: "B", kind: "free", x: 3, y: 0, parents: [], visible: true },
          { id: "s1", type: "segment", label: "s1", kind: "two-point", parents: ["p1", "p2"], visible: true },
        ],
      },
      geometry3d: { objects: [] },
    });
    const mathLabMaterial = {
      id: "material-mathlab",
      teacherId: teacher.id,
      schoolId: teacher.schoolId,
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
    } as Material;
    const brokenMaterial = {
      ...mathLabMaterial,
      id: "material-mathlab-broken",
      title: "损坏实验",
      content: "not-json",
    } as Material;
    mocks.listBaskets.mockResolvedValue([{
      id: "basket-1",
      teacherId: teacher.id,
      name: "默认资源篮",
      questionIds: [],
      materialIds: [mathLabMaterial.id, brokenMaterial.id],
    } as Basket]);
    mocks.getMaterial.mockImplementation(async (materialId: string) => (
      materialId === mathLabMaterial.id ? mathLabMaterial
        : materialId === brokenMaterial.id ? brokenMaterial : null
    ));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      setLineDash: vi.fn(),
      fillText: vi.fn(),
      measureText: vi.fn(() => ({ width: 24 })),
    } as unknown as CanvasRenderingContext2D);

    renderPage(`/my-lessons/${courseware.id}/edit`);
    expect(await screen.findByRole("textbox", { name: "课件名称" })).toHaveValue(courseware.title);

    fireEvent.click(screen.getByRole("button", { name: "素材" }));
    expect(await screen.findByRole("heading", { name: "从资源篮插入素材" })).toBeInTheDocument();
    // 插入前即可看到对象数量摘要，而不是原始 JSON
    expect(screen.getAllByText(/平面几何 3 个对象/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/"version"/)).not.toBeInTheDocument();

    // 损坏的数学实验内容不会作为元素插入，仍停留在素材面板
    fireEvent.click(screen.getByRole("button", { name: "插入素材：损坏实验" }));
    expect(screen.getByRole("heading", { name: "从资源篮插入素材" })).toBeInTheDocument();
    expect(screen.queryByTestId("math-lab-embed")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "插入素材：中位线实验" }));
    expect(await screen.findByTestId("math-lab-embed")).toBeInTheDocument();
    expect(screen.getByTestId("math-lab-embed")).toHaveAttribute("data-toolbar-state", "collapsed");
    // 编辑器预览不再有内嵌工具栏与左下角注释
    expect(screen.queryByTestId("math-lab-embed-toolbar")).not.toBeInTheDocument();
    expect(screen.queryByText(/拖动自由点可实时更新依赖对象/)).not.toBeInTheDocument();
    // 插入后呈现可交互的数学实验预览而非旧的纯文本元素
    expect(document.querySelector("[data-math-lab-tab]")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mocks.updateCourseware).toHaveBeenCalled());
    const savedSlides = mocks.updateCourseware.mock.calls.at(-1)?.[1].slides as LessonCourseware["slides"];
    const mathLabElement = savedSlides[0].elements?.find((element) => element.kind === "mathLab");
    expect(mathLabElement).toMatchObject({
      kind: "mathLab",
      title: "中位线实验",
      materialId: "material-mathlab",
      content,
      width: 68,
      height: 68,
    });
  });

  it("inserts basket materials onto the current slide and stores scheduled media playback", async () => {
    const materials = [
      {
        id: "material-image",
        type: "image",
        title: "函数图像",
        content: "",
        fileUrl: "/api/files/function-image",
      },
      {
        id: "material-knowledge",
        type: "knowledgeBlock",
        title: "单调性知识块",
        content: "函数在区间内保持增减趋势。",
      },
      {
        id: "material-audio",
        type: "audio",
        title: "课堂提示音",
        content: "",
        fileUrl: "/api/files/class-audio",
      },
      {
        id: "material-video",
        type: "video",
        title: "函数变化演示",
        content: "",
        fileUrl: "/api/files/function-video",
      },
    ] as Material[];
    mocks.listBaskets.mockResolvedValue([{
      id: "basket-1",
      teacherId: teacher.id,
      name: "默认资源篮",
      questionIds: [],
      materialIds: materials.map((material) => material.id),
    } as Basket]);
    mocks.getMaterial.mockImplementation(async (materialId: string) => (
      materials.find((material) => material.id === materialId) || null
    ));

    renderPage(`/my-lessons/${courseware.id}/edit`);
    expect(await screen.findByRole("textbox", { name: "课件名称" })).toHaveValue(courseware.title);

    for (const material of materials) {
      fireEvent.click(screen.getByRole("button", { name: "素材" }));
      expect(await screen.findByRole("heading", { name: "从资源篮插入素材" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: `插入素材：${material.title}` }));
    }

    expect(screen.getByAltText("函数图像")).toHaveAttribute("src", "/api/files/function-image");
    expect(screen.getAllByText(/单调性知识块/).length).toBeGreaterThan(0);
    expect(document.querySelector('audio[src="/api/files/class-audio"]')).not.toBeNull();
    expect(document.querySelector('video[src="/api/files/function-video"]')).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "属性" }));
    const scheduledTime = screen.getByLabelText("预约播放时刻");
    fireEvent.change(scheduledTime, { target: { value: "09:35" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(mocks.updateCourseware).toHaveBeenCalledWith(
        courseware.id,
        expect.objectContaining({
          slides: expect.arrayContaining([
            expect.objectContaining({
              elements: expect.arrayContaining([
                expect.objectContaining({
                  kind: "video",
                  materialId: "material-video",
                  scheduledPlayAt: "09:35",
                }),
              ]),
            }),
          ]),
        }),
      );
    });
  });
});
