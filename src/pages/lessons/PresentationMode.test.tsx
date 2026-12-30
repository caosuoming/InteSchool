import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HomeworkClassOverviewRecord, LessonSlide } from "@/types";
import { getMaximumContrastTextColor } from "@/lib/color-contrast";
import { FREE_NODE_HANDLE_SIZE, FREE_NODE_SELECTED_Z_INDEX, FREE_NODE_Z_INDEX } from "@/components/board/board-free-node";
import { PresentationMode } from "./PresentationMode";

const serviceMocks = vi.hoisted(() => ({
  uploadFile: vi.fn(),
  updateQuestion: vi.fn(),
  recordClassroomQuestionProgress: vi.fn(),
  deviceRecordClassroomQuestionProgress: vi.fn(),
  getLessonBoards: vi.fn(),
  getLinkedBoards: vi.fn(),
}));

vi.mock("@/services/api", () => ({
  uploadFile: serviceMocks.uploadFile,
}));

vi.mock("@/services/board", () => ({
  boardService: { getLessonBoards: serviceMocks.getLessonBoards },
}));

vi.mock("@/services/analytics", () => ({
  analyticsService: { recordClassroomQuestionProgress: serviceMocks.recordClassroomQuestionProgress },
}));
vi.mock("@/services/classroomDevice", () => ({
  classroomDeviceService: {
    recordClassroomQuestionProgress: serviceMocks.deviceRecordClassroomQuestionProgress,
    getLinkedBoards: serviceMocks.getLinkedBoards,
  },
}));

vi.mock("@/services/question", () => ({
  questionService: {
    updateQuestion: serviceMocks.updateQuestion,
  },
}));

const slides: LessonSlide[] = [
  {
    id: "slide-1",
    type: "knowledge",
    title: "第一页",
    content: "第一页内容",
    freeformLayout: true,
    elements: [{
      id: "element-1",
      kind: "text",
      content: "第一页内容",
      x: 5,
      y: 5,
      width: 90,
      height: 40,
    }],
  },
  {
    id: "slide-2",
    type: "knowledge",
    title: "第二页",
    content: "第二页内容",
    freeformLayout: true,
    elements: [{
      id: "element-2",
      kind: "text",
      content: "第二页内容",
      x: 5,
      y: 5,
      width: 90,
      height: 40,
    }],
  },
];

const questionSlide: LessonSlide = {
  id: "question-slide",
  type: "question",
  title: "课堂题目",
  questionId: "question-1",
  questionSnapshot: {
    stem: "题干内容",
    type: "single",
    options: ["选项 A", "选项 B"],
    answer: "参考答案",
    analysis: "详细解析",
  },
  relatedQuestionIds: [],
  askableStudentIds: [],
};

beforeEach(() => {
  vi.restoreAllMocks();
  serviceMocks.uploadFile.mockReset();
  serviceMocks.updateQuestion.mockReset();
  serviceMocks.recordClassroomQuestionProgress.mockReset().mockResolvedValue([]);
  serviceMocks.deviceRecordClassroomQuestionProgress.mockReset().mockResolvedValue(undefined);
  serviceMocks.getLessonBoards.mockReset().mockResolvedValue([]);
  serviceMocks.getLinkedBoards.mockReset().mockResolvedValue([]);
  localStorage.clear();
  Object.defineProperty(window, "PointerEvent", {
    configurable: true,
    value: MouseEvent,
  });
  let fullscreenElement: Element | null = null;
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
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    setLineDash: vi.fn(),
    fillText: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    measureText: vi.fn(() => ({ width: 24 })),
    drawImage: vi.fn(),
    lineCap: "round",
    lineJoin: "round",
    globalCompositeOperation: "source-over",
    globalAlpha: 1,
    lineWidth: 1,
    strokeStyle: "#000000",
  } as unknown as CanvasRenderingContext2D);
  Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", {
    configurable: true,
    value: vi.fn((callback: BlobCallback) => callback(new Blob(["png"], { type: "image/png" }))),
  });
});

describe("PresentationMode", () => {
  it("marks a classroom question done only after two continuous visible minutes, and not after leaving the page", async () => {
    vi.useFakeTimers();
    try {
      const props = {
        slides: [questionSlide, slides[0]], initialIndex: 0,
        students: [{ id: "student-1", name: "学生甲" }],
        coursewareId: "course-1", classId: "class-1",
        relatedQuestionsById: {}, onExit: vi.fn(),
      };
      render(<PresentationMode {...props} />);
      await act(async () => vi.advanceTimersByTime(119_999));
      expect(serviceMocks.recordClassroomQuestionProgress).not.toHaveBeenCalled();
      await act(async () => vi.advanceTimersByTime(1));
      expect(serviceMocks.recordClassroomQuestionProgress).toHaveBeenCalledExactlyOnceWith({
        coursewareId: "course-1", classId: "class-1", questionId: "question-1",
      });
      fireEvent.click(screen.getByRole("button", { name: "右侧下一页" }));
      await act(async () => vi.advanceTimersByTime(120_000));
      expect(serviceMocks.recordClassroomQuestionProgress).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole("button", { name: "右侧上一页" }));
      await act(async () => vi.advanceTimersByTime(120_000));
      expect(serviceMocks.recordClassroomQuestionProgress).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("marks every question on a multi-question page done and renders each item", async () => {
    vi.useFakeTimers();
    try {
      const multiQuestionSlide: LessonSlide = {
        ...questionSlide,
        id: "multi-question-slide",
        questionItems: [
          { questionId: "question-1", snapshot: questionSlide.questionSnapshot! },
          { questionId: "question-2", snapshot: { ...questionSlide.questionSnapshot!, stem: "第二道题干" } },
        ],
      };
      render(<PresentationMode slides={[multiQuestionSlide]} initialIndex={0} students={[]}
        coursewareId="course-1" classId="class-1" relatedQuestionsById={{}} onExit={vi.fn()} />);
      expect(screen.getByText("题干内容")).toBeInTheDocument();
      expect(screen.getByText("第二道题干")).toBeInTheDocument();
      expect(screen.getAllByTestId("lesson-question-number").map((node) => node.textContent)).toEqual(["1.", "2."]);
      await act(async () => vi.advanceTimersByTime(120_000));
      expect(serviceMocks.recordClassroomQuestionProgress).toHaveBeenCalledTimes(2);
      expect(serviceMocks.recordClassroomQuestionProgress.mock.calls.map(([input]) => input.questionId).sort()).toEqual(["question-1", "question-2"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shares the blank structure board across slides with a coordinate grid and pans it in selection mode", () => {
    render(<PresentationMode slides={slides} initialIndex={0} students={[]}
      relatedQuestionsById={{}} onExit={vi.fn()} />);
    const left = screen.getByRole("button", { name: "左侧打开结构板书" });
    const right = screen.getByRole("button", { name: "右侧打开结构板书" });
    expect(left.compareDocumentPosition(screen.getByRole("button", { name: "左侧作业记录" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(left);
    expect(screen.getByRole("group", { name: "空白结构板书" })).toBeInTheDocument();
    expect(screen.getByTestId("structure-board-grid")).toBeInTheDocument();
    expect(screen.getByTestId("structure-board-frame")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "向下延展" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("自由节点书写 自由节点")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "添加自由节点" }));
    expect(screen.getByLabelText("自由节点书写 自由节点")).toBeInTheDocument();
    fireEvent.click(right);
    expect(screen.queryByTestId("linked-board-page")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "右侧下一页" }));
    fireEvent.click(left);
    expect(screen.getByLabelText("自由节点书写 自由节点")).toBeInTheDocument();
    const firstNode = screen.getByLabelText("自由节点书写 自由节点").closest<HTMLElement>("[data-board-node-id]")!;
    expect(firstNode.style.top).toBe("45%");
    const content = screen.getByTestId("structure-board-content");
    const group = screen.getByRole("group", { name: "空白结构板书" });
    vi.spyOn(group, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 600,
      width: 1000, height: 600, toJSON: () => ({}),
    });
    fireEvent.pointerDown(group, { pointerId: 3, button: 0, clientX: 500, clientY: 300 });
    fireEvent.pointerMove(group, { pointerId: 3, clientX: 600, clientY: 360 });
    fireEvent.pointerUp(group, { pointerId: 3, clientX: 600, clientY: 360 });
    expect(content.style.transform).toBe("translate(10%, 10%)");
    fireEvent.click(screen.getByRole("button", { name: "红色画笔" }));
    const mainCanvas = screen.getByLabelText("课件批注画布");
    fireEvent.pointerDown(mainCanvas, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(mainCanvas, { pointerId: 1, clientX: 150, clientY: 150 });
    expect(mainCanvas).toHaveAttribute("data-recorded-stroke-count", "1");
    fireEvent.click(screen.getByRole("button", { name: "添加自由节点" }));
    expect(screen.getAllByLabelText("自由节点书写 自由节点")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "右侧上一页" }));
    expect(screen.getAllByLabelText("自由节点书写 自由节点")).toHaveLength(2);
    expect(mainCanvas).toHaveAttribute("data-recorded-stroke-count", "1");
  });

  it("keeps blank board free nodes transparent with fixed-size handles and raises the selected one", () => {
    render(<PresentationMode slides={slides} initialIndex={0} students={[]}
      relatedQuestionsById={{}} onExit={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "左侧打开结构板书" }));
    fireEvent.click(screen.getByRole("button", { name: "添加自由节点" }));
    fireEvent.click(screen.getByRole("button", { name: "添加自由节点" }));
    const nodes = screen.getAllByLabelText("自由节点书写 自由节点")
      .map((canvas) => canvas.closest<HTMLElement>("[data-board-node-id]")!);
    expect(nodes).toHaveLength(2);
    for (const node of nodes) {
      // 自由节点背景透明，不再有白色底。
      expect(node.className).toContain("bg-transparent");
      expect(node.className).not.toContain("bg-white/90");
      const handles = node.querySelectorAll<HTMLElement>("[data-free-node-handle]");
      expect(handles).toHaveLength(4);
      handles.forEach((handle) => {
        expect(handle.style.width).toBe(`${FREE_NODE_HANDLE_SIZE}px`);
        expect(handle.style.height).toBe(`${FREE_NODE_HANDLE_SIZE}px`);
        expect(handle.className).not.toContain("h-4");
        expect(handle.className).not.toContain("w-4");
      });
    }
    // 未选中时两个节点同级；选中后被选中的那个置于顶层。
    expect(nodes[0].style.zIndex).toBe(String(FREE_NODE_Z_INDEX));
    expect(nodes[1].style.zIndex).toBe(String(FREE_NODE_Z_INDEX));
    fireEvent.click(nodes[0]);
    expect(nodes[0].style.zIndex).toBe(String(FREE_NODE_SELECTED_Z_INDEX));
    expect(nodes[1].style.zIndex).toBe(String(FREE_NODE_Z_INDEX));
    fireEvent.click(nodes[1]);
    expect(nodes[1].style.zIndex).toBe(String(FREE_NODE_SELECTED_Z_INDEX));
    expect(nodes[0].style.zIndex).toBe(String(FREE_NODE_Z_INDEX));
  });

  it("opens the latest linked structure board from either side without removing writing tools", async () => {
    serviceMocks.getLessonBoards.mockResolvedValue([{
      id: "linked-one", teacherId: "teacher-1", schoolId: "school-1", kind: "structure",
      subject: "数学", title: "函数结构板书", rootNodeId: "root",
      nodes: [{ id: "root", parentId: null, label: "函数结构板书", x: 50, y: 9 }], edges: [],
      createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
    }]);
    render(<PresentationMode slides={slides} initialIndex={0} students={[]}
      boardIds={["linked-one"]} boardOwnerId="teacher-1" coursewareId="course-1"
      relatedQuestionsById={{}} onExit={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "左侧打开结构板书" }));
    await waitFor(() => expect(screen.getByTestId("linked-board-page")).toBeInTheDocument());
    expect(screen.getByLabelText("书写工具")).toBeInTheDocument();
    expect(serviceMocks.getLessonBoards).toHaveBeenCalledWith("course-1");
    fireEvent.click(screen.getByRole("button", { name: "添加自由节点" }));
    fireEvent.click(screen.getByRole("button", { name: "右侧下一页" }));
    expect(screen.getByLabelText("自由节点书写 自由节点")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "函数结构板书" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "右侧打开结构板书" }));
    expect(screen.queryByTestId("linked-board-page")).not.toBeInTheDocument();
  });

  it("adds writable free nodes, retains them on reopen and opens a question on a new page", async () => {
    serviceMocks.getLessonBoards.mockResolvedValue([{
      id: "linked-one", teacherId: "teacher-1", schoolId: "school-1", kind: "structure",
      subject: "数学", title: "结构板书", rootNodeId: "root",
      nodes: [
        { id: "root", parentId: null, label: "结构板书", x: 50, y: 9 },
        { id: "free", parentId: "root", label: "备课自由节点", x: 50, y: 50, free: true,
          freeQuestion: { type: "essay", stem: "独立例题题干", answer: "答案", analysis: "" } },
      ], edges: [], createdAt: "", updatedAt: "",
    }]);
    render(<PresentationMode slides={slides} initialIndex={0} students={[]} boardIds={["linked-one"]}
      boardOwnerId="teacher-1" coursewareId="course-1" relatedQuestionsById={{}} onExit={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "左侧打开结构板书" }));
    await waitFor(() => expect(screen.getByTestId("linked-board-page")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "添加自由节点" }));
    expect(screen.getByLabelText("自由节点书写 自由节点")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "右侧打开结构板书" }));
    fireEvent.click(screen.getByRole("button", { name: "左侧打开结构板书" }));
    expect(screen.getByLabelText("自由节点书写 自由节点")).toBeInTheDocument();
    fireEvent.doubleClick(screen.getByLabelText("备课自由节点"));
    expect(screen.queryByTestId("linked-board-page")).not.toBeInTheDocument();
    expect(screen.getByText("独立例题题干")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "右侧上一页" }));
    expect(screen.getByText("第二页内容")).toBeInTheDocument();
  });

  it("does not credit a question when a slide changes before the two-minute threshold", async () => {
    vi.useFakeTimers();
    try {
      render(<PresentationMode slides={[questionSlide, slides[0]]} initialIndex={0}
        students={[]} coursewareId="course-1" classId="class-1"
        relatedQuestionsById={{}} onExit={vi.fn()} />);
      await act(async () => vi.advanceTimersByTime(90_000));
      fireEvent.click(screen.getByRole("button", { name: "右侧下一页" }));
      await act(async () => vi.advanceTimersByTime(90_000));
      expect(serviceMocks.recordClassroomQuestionProgress).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "右侧上一页" }));
      await act(async () => vi.advanceTimersByTime(90_000));
      expect(serviceMocks.recordClassroomQuestionProgress).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("saves a drawn student's scored mastery using the device token", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
    try {
      render(<PresentationMode slides={[questionSlide]} initialIndex={0}
        students={[{ id: "student-1", name: "学生甲" }]}
        coursewareId="course-1" classId="class-1" deviceToken="device-token"
        relatedQuestionsById={{}} onExit={vi.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: "右侧提问学生" }));
      fireEvent.click(screen.getByRole("button", { name: "摇人" }));
      await act(async () => vi.advanceTimersByTime(5000));
      fireEvent.click(within(screen.getByRole("group", { name: "学生甲掌握情况" }))
        .getByRole("button", { name: "做错" }));
      await act(async () => Promise.resolve());
      expect(serviceMocks.deviceRecordClassroomQuestionProgress).toHaveBeenCalledExactlyOnceWith("device-token", {
        coursewareId: "course-1", classId: "class-1", questionId: "question-1",
        studentId: "student-1", score: "wrong",
      });
      expect(serviceMocks.recordClassroomQuestionProgress).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });


  it("shows followed student markers in the first-page homework panel only when enabled", async () => {
    const record: HomeworkClassOverviewRecord = {
      id: "record-1", classId: "class-1", schoolId: "school-1", teacherId: "teacher-1",
      homeworkDate: "2020-01-01", summary: "函数练习", studentIds: ["student-1", "student-2"],
      submittedStudentIds: ["student-2"], absentStudentIds: [], attendanceTaken: true,
      createdAt: "2020-01-01T00:00:00.000Z", updatedAt: "2020-01-01T00:00:00.000Z",
    };
    const props = {
      slides, initialIndex: 0, students: [{ id: "student-1", name: "甲同学" }],
      homeworkRecords: [record], followedStudentIds: new Set(["student-1"]),
      relatedQuestionsById: {}, onExit: vi.fn(),
    };
    const user = userEvent.setup();
    const { rerender } = render(<PresentationMode {...props} />);
    await user.click(screen.getByRole("button", { name: "左侧作业记录" }));
    expect(screen.getByRole("img", { name: "甲同学已关注" })).toBeInTheDocument();
    rerender(<PresentationMode {...props} highlightFollowedHomeworkStudents={false} />);
    expect(screen.queryByRole("img", { name: "甲同学已关注" })).not.toBeInTheDocument();
  });

  it("adds another blank page from either next-page control when blank-page creation is enabled", async () => {
    const user = userEvent.setup();
    const blankSlide: LessonSlide = {
      id: "blank-slide-1",
      type: "knowledge",
      title: "空白页 1",
      content: "",
      freeformLayout: true,
      elements: [],
    };

    render(
      <PresentationMode
        slides={[blankSlide]}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        allowBlankPageCreation
        onExit={vi.fn()}
      />,
    );

    const rightNext = screen.getByRole("button", { name: "右侧下一页" });
    expect(rightNext).toBeEnabled();
    await user.click(rightNext);
    expect(screen.getByRole("button", { name: "当前第 2 页，选择页码" })).toHaveAttribute(
      "title",
      "第 2 页，共 2 页",
    );

    const leftNext = screen.getByRole("button", { name: "左侧下一页" });
    expect(leftNext).toBeEnabled();
    await user.click(leftNext);
    expect(screen.getByRole("button", { name: "当前第 3 页，选择页码" })).toHaveAttribute(
      "title",
      "第 3 页，共 3 页",
    );
  });

  it("reveals animation steps before changing pages and groups equal orders", async () => {
    const user = userEvent.setup();
    const animatedSlides: LessonSlide[] = [
      {
        id: "animated-slide",
        type: "knowledge",
        title: "动画页",
        freeformLayout: true,
        elements: [
          {
            id: "first-step",
            kind: "text",
            content: "第一步",
            x: 5,
            y: 5,
            width: 30,
            height: 15,
            enterAnimation: "fade",
            animationOrder: 1,
          },
          {
            id: "second-step-a",
            kind: "text",
            content: "第二步甲",
            x: 5,
            y: 25,
            width: 30,
            height: 15,
            enterAnimation: "rise",
            animationOrder: 2,
          },
          {
            id: "second-step-b",
            kind: "text",
            content: "第二步乙",
            x: 40,
            y: 25,
            width: 30,
            height: 15,
            enterAnimation: "zoom",
            animationOrder: 2,
          },
          {
            id: "plain-with-stale-order",
            kind: "text",
            content: "默认无动画",
            x: 5,
            y: 45,
            width: 30,
            height: 15,
            enterAnimation: "none",
            animationOrder: 3,
          },
        ],
      },
      {
        id: "plain-slide",
        type: "knowledge",
        title: "下一张",
        freeformLayout: true,
        elements: [{
          id: "plain-element",
          kind: "text",
          content: "下一张内容",
          x: 5,
          y: 5,
          width: 90,
          height: 40,
        }],
      },
    ];

    render(
      <PresentationMode
        slides={animatedSlides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    expect(screen.queryByText("第一步")).not.toBeInTheDocument();
    expect(screen.queryByText("第二步甲")).not.toBeInTheDocument();
    expect(screen.getByText("默认无动画")).toBeInTheDocument();

    const next = screen.getByRole("button", { name: "左侧下一页" });
    await user.click(next);
    const firstStep = screen.getByText("第一步").closest<HTMLElement>(".absolute");
    expect(firstStep?.style.animation).toContain("lessonElementFade");
    expect(firstStep?.style.animationDelay).toBe("");
    expect(screen.queryByLabelText("动画顺序 1")).not.toBeInTheDocument();
    expect(screen.queryByText("第二步甲")).not.toBeInTheDocument();

    await user.click(next);
    expect(screen.getByText("第二步甲")).toBeInTheDocument();
    expect(screen.getByText("第二步乙")).toBeInTheDocument();
    expect(screen.queryByText("下一张内容")).not.toBeInTheDocument();

    await user.click(next);
    expect(screen.getByText("下一张内容")).toBeInTheDocument();
  });

  it("shows the first animation step immediately when an animated page would otherwise be blank", async () => {
    const user = userEvent.setup();
    const animatedSlides: LessonSlide[] = [{
      id: "animated-only",
      type: "knowledge",
      title: "动画页",
      freeformLayout: true,
      elements: [{
        id: "step-one",
        kind: "text",
        content: "第一步直接显示",
        x: 5,
        y: 5,
        width: 30,
        height: 15,
        enterAnimation: "fade",
        animationOrder: 1,
      }, {
        id: "step-two",
        kind: "text",
        content: "第二步再显示",
        x: 5,
        y: 25,
        width: 30,
        height: 15,
        enterAnimation: "rise",
        animationOrder: 2,
      }],
    }, slides[1]];

    render(
      <PresentationMode
        slides={animatedSlides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    expect(screen.getByText("第一步直接显示")).toBeInTheDocument();
    expect(screen.queryByText("第二步再显示")).not.toBeInTheDocument();

    const next = screen.getByRole("button", { name: "左侧下一页" });
    await user.click(next);
    expect(screen.getByText("第二步再显示")).toBeInTheDocument();
    await user.click(next);
    expect(screen.getByText("第二页内容")).toBeInTheDocument();
  });

  it("restores slide annotations and board writing independently per page", async () => {
    const user = userEvent.setup();
    render(
      <PresentationMode
        slides={slides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "红色画笔" }));
    const mainCanvas = screen.getByLabelText("课件批注画布") as HTMLCanvasElement;
    vi.spyOn(mainCanvas, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 800,
      width: 1000, height: 800, toJSON: () => ({}),
    });
    fireEvent.pointerDown(mainCanvas, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(mainCanvas, { pointerId: 1, clientX: 180, clientY: 140 });
    fireEvent.pointerUp(mainCanvas, { pointerId: 1, clientX: 180, clientY: 140 });
    expect(screen.getByLabelText("课件批注画布")).toHaveAttribute("data-recorded-stroke-count", "1");

    await user.click(screen.getByRole("button", { name: "打开板书" }));
    const boardCanvas = screen.getByLabelText("板书 1书写区 1") as HTMLCanvasElement;
    vi.spyOn(boardCanvas, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 800,
      width: 1000, height: 800, toJSON: () => ({}),
    });
    fireEvent.pointerDown(boardCanvas, { pointerId: 2, clientX: 200, clientY: 200 });
    fireEvent.pointerMove(boardCanvas, { pointerId: 2, clientX: 260, clientY: 250 });
    fireEvent.pointerUp(boardCanvas, { pointerId: 2, clientX: 260, clientY: 250 });
    expect(screen.getByLabelText("板书 1书写区 1")).toHaveAttribute("data-recorded-stroke-count", "1");

    await user.click(screen.getByRole("button", { name: "左侧下一页" }));
    expect(screen.getByText("第二页内容")).toBeInTheDocument();
    expect(screen.getByLabelText("课件批注画布")).toHaveAttribute("data-recorded-stroke-count", "0");
    await waitFor(() => {
      expect(screen.getByLabelText("板书 1书写区 1")).toHaveAttribute("data-recorded-stroke-count", "0");
    });

    await user.click(screen.getByRole("button", { name: "左侧上一页" }));
    expect(screen.getByText("第一页内容")).toBeInTheDocument();
    expect(screen.getByLabelText("课件批注画布")).toHaveAttribute("data-recorded-stroke-count", "1");
    expect(screen.getByLabelText("板书 1书写区 1")).toHaveAttribute("data-recorded-stroke-count", "1");
  });

  it("requires clear confirmation and restores cleared annotations while eraser undo can repeat", async () => {
    const user = userEvent.setup();
    render(
      <PresentationMode
        slides={[slides[0]]}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "红色画笔" }));
    const canvas = screen.getByLabelText("课件批注画布") as HTMLCanvasElement;
    vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 800,
      width: 1000, height: 800, toJSON: () => ({}),
    });
    const drawStroke = (pointerId: number, startX: number, startY: number, endX: number, endY: number) => {
      fireEvent.pointerDown(canvas, { pointerId, clientX: startX, clientY: startY });
      fireEvent.pointerMove(canvas, { pointerId, clientX: endX, clientY: endY });
      fireEvent.pointerUp(canvas, { pointerId, clientX: endX, clientY: endY });
    };

    drawStroke(11, 100, 100, 180, 140);
    expect(canvas).toHaveAttribute("data-recorded-stroke-count", "1");

    const clearButton = screen.getByRole("button", { name: "清空批注" });
    expect(within(clearButton).getByText("清屏")).toBeInTheDocument();
    await user.click(clearButton);
    expect(canvas).toHaveAttribute("data-recorded-stroke-count", "1");
    expect(screen.getByRole("dialog", { name: "确认清屏" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "确认清屏" }));
    await waitFor(() => expect(canvas).toHaveAttribute("data-recorded-stroke-count", "0"));

    await user.click(screen.getByRole("button", { name: "清屏操作" }));
    const undoClear = screen.getByRole("button", { name: "撤销上次清屏" });
    expect(undoClear).toBeEnabled();
    await user.click(undoClear);
    expect(canvas).toHaveAttribute("data-recorded-stroke-count", "1");

    await user.click(screen.getByRole("button", { name: "橡皮擦" }));
    drawStroke(12, 120, 110, 150, 130);
    drawStroke(13, 130, 120, 160, 140);
    expect(canvas).toHaveAttribute("data-recorded-stroke-count", "3");

    await user.click(screen.getByRole("button", { name: "橡皮擦设置与撤销" }));
    const undoEraser = screen.getByRole("button", { name: "撤销上次擦除" });
    expect(undoEraser).toBeEnabled();
    await user.click(undoEraser);
    expect(canvas).toHaveAttribute("data-recorded-stroke-count", "2");
    expect(undoEraser).toBeEnabled();
    await user.click(undoEraser);
    expect(canvas).toHaveAttribute("data-recorded-stroke-count", "1");
    expect(undoEraser).toBeDisabled();
  });

  it("restores the active board writing area after confirmed clear", async () => {
    const user = userEvent.setup();
    render(
      <PresentationMode
        slides={[slides[0]]}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "打开板书" }));
    await user.click(screen.getByRole("button", { name: "红色画笔" }));
    const boardCanvas = screen.getByLabelText("板书 1书写区 1") as HTMLCanvasElement;
    vi.spyOn(boardCanvas, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 800,
      width: 1000, height: 800, toJSON: () => ({}),
    });
    fireEvent.pointerDown(boardCanvas, { pointerId: 21, clientX: 200, clientY: 200 });
    fireEvent.pointerMove(boardCanvas, { pointerId: 21, clientX: 260, clientY: 240 });
    fireEvent.pointerUp(boardCanvas, { pointerId: 21, clientX: 260, clientY: 240 });
    expect(boardCanvas).toHaveAttribute("data-recorded-stroke-count", "1");

    await user.click(screen.getByRole("button", { name: "清空当前板书" }));
    expect(boardCanvas).toHaveAttribute("data-recorded-stroke-count", "1");
    await user.click(screen.getByRole("button", { name: "确认清屏" }));
    await waitFor(() => expect(boardCanvas).toHaveAttribute("data-recorded-stroke-count", "0"));

    await user.click(screen.getByRole("button", { name: "清屏操作" }));
    await user.click(screen.getByRole("button", { name: "撤销上次清屏" }));
    expect(boardCanvas).toHaveAttribute("data-recorded-stroke-count", "1");
  });

  it("batches high-frequency handwriting updates per animation frame without repainting the full canvas", async () => {
    const clearRect = vi.fn();
    const stroke = vi.fn();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({
      clearRect,
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke,
      drawImage: vi.fn(),
      fillRect: vi.fn(),
      lineCap: "round",
      lineJoin: "round",
      globalCompositeOperation: "source-over",
      globalAlpha: 1,
      lineWidth: 1,
      strokeStyle: "#000000",
    } as unknown as CanvasRenderingContext2D);
    let pendingFrame: FrameRequestCallback | null = null;
    const requestFrame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      pendingFrame = callback;
      return 1;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {
      pendingFrame = null;
    });

    const user = userEvent.setup();
    render(
      <PresentationMode
        slides={slides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "红色画笔" }));

    const canvas = screen.getByLabelText("课件批注画布") as HTMLCanvasElement;
    const bounds = vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 800,
      width: 1000, height: 800, toJSON: () => ({}),
    });
    const clearsBeforeStroke = clearRect.mock.calls.length;

    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 100, clientY: 100 });
    const strokesAfterPointerDown = stroke.mock.calls.length;
    const contextLookupsAfterPointerDown = vi.mocked(HTMLCanvasElement.prototype.getContext).mock.calls.length;
    for (let index = 1; index <= 20; index += 1) {
      fireEvent.pointerMove(canvas, {
        pointerId: 1,
        clientX: 100 + index * 10,
        clientY: 100 + index * 4,
      });
    }

    expect(requestFrame).toHaveBeenCalledTimes(1);
    expect(stroke).toHaveBeenCalledTimes(strokesAfterPointerDown);
    act(() => pendingFrame?.(16));
    expect(stroke).toHaveBeenCalledTimes(strokesAfterPointerDown + 1);

    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 310, clientY: 184 });

    expect(clearRect).toHaveBeenCalledTimes(clearsBeforeStroke);
    expect(HTMLCanvasElement.prototype.getContext).toHaveBeenCalledTimes(contextLookupsAfterPointerDown);
    expect(stroke.mock.calls.length).toBeLessThanOrEqual(strokesAfterPointerDown + 2);
    expect(bounds).toHaveBeenCalledTimes(1);
    expect(canvas).toHaveAttribute("data-recorded-stroke-count", "1");
  });

  it("uses a slide-specific background with automatic text contrast", () => {
    const customBackgroundSlide: LessonSlide = {
      ...slides[0],
      backgroundColor: "#111827",
    };

    render(
      <PresentationMode
        slides={[customBackgroundSlide]}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    const text = screen.getByText("第一页内容");
    const textBox = text.closest<HTMLElement>('[style*="font-size"]');
    const slideCanvas = text.closest<HTMLElement>(".aspect-auto");
    expect(slideCanvas).toHaveStyle({ backgroundColor: "#111827" });
    expect(textBox).toHaveStyle({ color: "#ffffff" });
  });

  it("combines page, text, and board colors with automatic maximum contrast", async () => {
    expect(getMaximumContrastTextColor("#ffffff")).toBe("#111827");
    expect(getMaximumContrastTextColor("#111827")).toBe("#ffffff");

    const user = userEvent.setup();
    render(
      <PresentationMode
        slides={slides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    const text = screen.getByText("第一页内容");
    const textBox = text.closest<HTMLElement>('[style*="font-size"]');
    const slideCanvas = text.closest<HTMLElement>(".aspect-auto");
    expect(textBox).toHaveStyle({ color: "#111827" });
    expect(textBox?.getAttribute("style")).toContain("background-color: transparent");
    expect(slideCanvas).toHaveStyle({ backgroundColor: "#fffef8" });
    expect(slideCanvas).toHaveClass("h-full", "w-full", "rounded-none", "shadow-none");

    await user.click(screen.getByRole("button", { name: "页面与板书颜色设置" }));
    expect(screen.getByRole("dialog", { name: "颜色设置" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "文字颜色自动对比" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "页面颜色 #000000" }));
    expect(slideCanvas).toHaveStyle({ backgroundColor: "#000000" });
    expect(textBox).toHaveStyle({ color: "#ffffff" });

    await user.click(screen.getByRole("button", { name: "自定义文字颜色" }));
    fireEvent.change(screen.getByLabelText("文字颜色"), { target: { value: "#dc2626" } });
    expect(textBox).toHaveStyle({ color: "#dc2626" });

    fireEvent.change(screen.getByLabelText("板书背景颜色"), { target: { value: "#eff6ff" } });
    await user.click(screen.getByRole("button", { name: "关闭颜色设置" }));
    await user.click(screen.getByRole("button", { name: "打开板书" }));
    const writingFrame = screen
      .getByRole("region", { name: "板书 1" })
      .querySelector<HTMLElement>("[data-board-writing-frame]");
    expect(writingFrame).toHaveStyle({ backgroundColor: "#eff6ff" });

    await waitFor(() => {
      expect(localStorage.getItem("inteschool-presentation-color-preferences")).toContain(
        '"boardBackgroundColor":"#eff6ff"',
      );
    });
  });

  it("defaults the whole courseware to 38 and persists a teacher-specific font size across lessons", async () => {
    const user = userEvent.setup();
    const sizedSlides: LessonSlide[] = [
      {
        id: "font-slide-1",
        type: "knowledge",
        title: "字号第一页",
        freeformLayout: true,
        elements: [{
          id: "font-element-1",
          kind: "text",
          content: "字号正文一",
          x: 5,
          y: 5,
          width: 90,
          height: 40,
          fontSize: 38,
        }],
      },
      {
        id: "font-slide-2",
        type: "knowledge",
        title: "字号第二页",
        freeformLayout: true,
        elements: [{
          id: "font-element-2",
          kind: "text",
          content: "字号正文二",
          x: 5,
          y: 5,
          width: 90,
          height: 40,
          fontSize: 38,
        }],
      },
    ];

    const firstRender = render(
      <PresentationMode
        slides={sizedSlides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        preferenceOwnerId="teacher-font"
        onExit={vi.fn()}
      />,
    );

    const fontSizeSelect = screen.getByRole("combobox", { name: "课件字号" });
    expect(fontSizeSelect).toHaveValue("38");
    expect(screen.getByText("字号正文一").closest<HTMLElement>('[style*="font-size"]')).toHaveStyle({ fontSize: "38px" });

    await user.selectOptions(fontSizeSelect, "46");
    expect(screen.getByText("字号正文一").closest<HTMLElement>('[style*="font-size"]')).toHaveStyle({ fontSize: "46px" });
    await waitFor(() => {
      expect(localStorage.getItem("inteschool-presentation-font-size:teacher-font")).toBe("46");
    });

    await user.click(screen.getByRole("button", { name: "左侧下一页" }));
    expect(screen.getByText("字号正文二").closest<HTMLElement>('[style*="font-size"]')).toHaveStyle({ fontSize: "46px" });

    firstRender.unmount();
    const secondRender = render(
      <PresentationMode
        slides={sizedSlides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        preferenceOwnerId="teacher-font"
        onExit={vi.fn()}
      />,
    );
    expect(screen.getByRole("combobox", { name: "课件字号" })).toHaveValue("46");
    expect(screen.getByText("字号正文一").closest<HTMLElement>('[style*="font-size"]')).toHaveStyle({ fontSize: "46px" });

    secondRender.unmount();
    render(
      <PresentationMode
        slides={sizedSlides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        preferenceOwnerId="another-teacher"
        onExit={vi.fn()}
      />,
    );
    expect(screen.getByRole("combobox", { name: "课件字号" })).toHaveValue("38");
  });

  it("defaults to the whole class when the slide has no preset students", async () => {
    vi.useFakeTimers();
    const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
    try {
      render(
        <PresentationMode
          slides={[{ ...questionSlide, askableStudentIds: [] }]}
          initialIndex={0}
          students={[
            { id: "student-a", name: "学生甲" },
            { id: "student-b", name: "学生乙" },
          ]}
          relatedQuestionsById={{}}
          onExit={vi.fn()}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: "右侧提问学生" }));
      const lotteryButton = screen.getByRole("button", { name: "摇人" });
      expect(lotteryButton).toBeEnabled();
      expect(screen.getByText("学生甲")).toBeInTheDocument();
      expect(screen.getByText("学生乙")).toBeInTheDocument();

      fireEvent.click(lotteryButton);
      await act(async () => {
        vi.advanceTimersByTime(5000);
      });

      expect(screen.getByTestId("student-lottery-overlay")).toHaveTextContent("抽中学生");
      expect(screen.getByTestId("student-lottery-overlay")).toHaveTextContent("学生乙");
    } finally {
      random.mockRestore();
      vi.useRealTimers();
    }
  });

  it("rolls for a randomized duration and finishes on a slide candidate", async () => {
    vi.useFakeTimers();
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    try {
      render(
        <PresentationMode
          slides={[{ ...questionSlide, askableStudentIds: ["candidate"] }]}
          initialIndex={0}
          students={[
            { id: "classmate", name: "普通同学" },
            { id: "candidate", name: "候选同学" },
          ]}
          relatedQuestionsById={{}}
          onExit={vi.fn()}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: "右侧提问学生" }));
      const lotteryButton = screen.getByRole("button", { name: "摇人" });
      expect(lotteryButton).toBeEnabled();
      fireEvent.click(lotteryButton);

      expect(screen.getByTestId("student-lottery-overlay")).toHaveTextContent("正在摇人");
      expect(screen.getByTestId("student-lottery-overlay")).toHaveTextContent("普通同学");

      await act(async () => {
        vi.advanceTimersByTime(5000);
      });

      expect(screen.getByTestId("student-lottery-overlay")).toHaveTextContent("抽中学生");
      expect(screen.getByTestId("student-lottery-overlay")).toHaveTextContent("候选同学");
    } finally {
      random.mockRestore();
      vi.useRealTimers();
    }
  });

  it("keeps ignored students out of both the rolling display and winner pool", async () => {
    vi.useFakeTimers();
    const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
    try {
      render(
        <PresentationMode
          slides={[{ ...questionSlide, askableStudentIds: [] }]}
          initialIndex={0}
          students={[
            { id: "followed", name: "关注同学" },
            { id: "normal", name: "普通同学" },
            { id: "ignored", name: "不关注同学" },
          ]}
          followedStudentIds={new Set(["followed"])}
          ignoredStudentIds={new Set(["ignored"])}
          relatedQuestionsById={{}}
          onExit={vi.fn()}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: "右侧提问学生" }));
      expect(screen.queryByText("不关注同学")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "摇人" }));
      expect(screen.getByTestId("student-lottery-overlay")).toHaveTextContent("普通同学");

      await act(async () => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.getByTestId("student-lottery-overlay")).toHaveTextContent("普通同学");
      expect(screen.getByTestId("student-lottery-overlay")).not.toHaveTextContent("不关注同学");
    } finally {
      random.mockRestore();
      vi.useRealTimers();
    }
  });

  it("sorts recently drawn students first and retains exclusive mastery marks after redrawing", async () => {
    vi.useFakeTimers();
    const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
    try {
      render(
        <PresentationMode
          slides={[questionSlide]}
          initialIndex={0}
          students={[
            { id: "first", name: "学生甲" },
            { id: "second", name: "学生乙" },
            { id: "third", name: "学生丙" },
          ]}
          relatedQuestionsById={{}}
          onExit={vi.fn()}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: "右侧提问学生" }));
      expect(screen.queryByText("不关注学生不参与；关注学生抽中权重为普通学生的 2 倍。")).not.toBeInTheDocument();
      expect(screen.queryByRole("group", { name: "学生丙掌握情况" })).not.toBeInTheDocument();

      const draw = async () => {
        fireEvent.click(screen.getByRole("button", { name: "摇人" }));
        await act(async () => vi.advanceTimersByTime(5000));
      };
      const listedIds = () => screen.getAllByTestId(/^lottery-student-/).map((element) => element.dataset.testid);

      await draw();
      expect(listedIds()).toEqual(["lottery-student-third", "lottery-student-first", "lottery-student-second"]);
      const thirdMastery = within(screen.getByRole("group", { name: "学生丙掌握情况" }));
      fireEvent.click(thirdMastery.getByRole("button", { name: "半对" }));
      expect(thirdMastery.getByRole("button", { name: "半对" })).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(thirdMastery.getByRole("button", { name: "做错" }));
      expect(thirdMastery.getByRole("button", { name: "半对" })).toHaveAttribute("aria-pressed", "false");
      expect(thirdMastery.getByRole("button", { name: "做错" })).toHaveAttribute("aria-pressed", "true");

      random.mockReturnValue(0);
      await draw();
      expect(listedIds()).toEqual(["lottery-student-first", "lottery-student-third", "lottery-student-second"]);
      fireEvent.click(within(screen.getByRole("group", { name: "学生甲掌握情况" }))
        .getByRole("button", { name: "全对" }));

      random.mockReturnValue(0.99);
      await draw();
      expect(listedIds()).toEqual(["lottery-student-third", "lottery-student-first", "lottery-student-second"]);
      expect(within(screen.getByRole("group", { name: "学生丙掌握情况" }))
        .getByRole("button", { name: "做错" })).toHaveAttribute("aria-pressed", "true");
      expect(within(screen.getByRole("group", { name: "学生甲掌握情况" }))
        .getByRole("button", { name: "全对" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getAllByTestId("lottery-student-third")).toHaveLength(1);
    } finally {
      random.mockRestore();
      vi.useRealTimers();
    }
  });

  it("isolates drawn students by slide and drops marks after presentation unmounts", async () => {
    vi.useFakeTimers();
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    try {
      const props = {
        slides: [questionSlide, { ...questionSlide, id: "another-question" }],
        initialIndex: 0,
        students: [{ id: "first", name: "学生甲" }, { id: "second", name: "学生乙" }],
        relatedQuestionsById: {},
        onExit: vi.fn(),
      };
      const view = render(<PresentationMode {...props} />);
      fireEvent.click(screen.getByRole("button", { name: "右侧提问学生" }));
      fireEvent.click(screen.getByRole("button", { name: "摇人" }));
      await act(async () => vi.advanceTimersByTime(5000));
      fireEvent.click(within(screen.getByRole("group", { name: "学生甲掌握情况" }))
        .getByRole("button", { name: "全对" }));

      fireEvent.click(screen.getByRole("button", { name: "右侧下一页" }));
      fireEvent.click(screen.getByRole("button", { name: "右侧提问学生" }));
      expect(screen.queryByRole("group", { name: "学生甲掌握情况" })).not.toBeInTheDocument();

      random.mockReturnValue(0.99);
      fireEvent.click(screen.getByRole("button", { name: "摇人" }));
      await act(async () => vi.advanceTimersByTime(5000));
      expect(screen.getByRole("group", { name: "学生乙掌握情况" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "右侧上一页" }));
      fireEvent.click(screen.getByRole("button", { name: "右侧提问学生" }));
      expect(within(screen.getByRole("group", { name: "学生甲掌握情况" }))
        .getByRole("button", { name: "全对" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.queryByRole("group", { name: "学生乙掌握情况" })).not.toBeInTheDocument();

      view.unmount();
      render(<PresentationMode {...props} />);
      fireEvent.click(screen.getByRole("button", { name: "右侧提问学生" }));
      expect(screen.queryByRole("group", { name: "学生甲掌握情况" })).not.toBeInTheDocument();
    } finally {
      random.mockRestore();
      vi.useRealTimers();
    }
  });

  it("uses mirrored navigation, text resizing, upward pen tips, fullscreen, and formal boards", async () => {
    const user = userEvent.setup();
    const onExit = vi.fn();
    render(
      <PresentationMode
        slides={slides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={onExit}
      />,
    );

    expect(screen.queryByText("退出预览")).not.toBeInTheDocument();
    expect(screen.queryByText("保存板书")).not.toBeInTheDocument();
    expect(screen.queryByText("临时板书")).not.toBeInTheDocument();
    expect(screen.queryByText("第一页")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "左侧作业记录" })).toHaveTextContent("作");
    expect(screen.getByRole("button", { name: "右侧作业记录" })).toHaveTextContent("作");
    expect(screen.getByRole("button", { name: "左侧显示内容" })).toHaveTextContent("答");
    expect(screen.getByRole("button", { name: "左侧显示内容" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "右侧显示内容" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "左侧提问学生" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "右侧相关题" })).toBeInTheDocument();
    const leftSideRail = screen.getByRole("button", { name: "左侧显示内容" }).closest('[data-presentation-side-controls="left"]');
    const rightSideRail = screen.getByRole("button", { name: "右侧显示内容" }).closest('[data-presentation-side-controls="right"]');
    expect(leftSideRail).toContainElement(
      screen.getByRole("button", { name: "左侧显示内容" }),
    );
    expect(rightSideRail).toContainElement(
      screen.getByRole("button", { name: "右侧显示内容" }),
    );
    expect(leftSideRail).toHaveClass("bottom-[4.25rem]", "left-4");
    expect(rightSideRail).toHaveClass("bottom-[4.25rem]", "right-4");
    expect(screen.getByRole("button", { name: "左侧显示内容" })).toHaveClass("h-10", "w-9");
    expect(screen.getByTestId("presentation-slide-page")).toHaveClass("h-full", "w-full");
    expect(screen.queryByText("上一页")).not.toBeInTheDocument();
    expect(screen.queryByText("下一页")).not.toBeInTheDocument();
    const leftExit = screen.getByRole("button", { name: "左侧下课" });
    const rightExit = screen.getByRole("button", { name: "右侧下课" });
    expect(screen.getByLabelText("左侧翻页控制")).toContainElement(leftExit);
    expect(screen.getByLabelText("右侧翻页控制")).toContainElement(rightExit);
    expect(screen.getByLabelText("右侧翻页控制").lastElementChild).toBe(rightExit);
    expect(screen.getByLabelText("文本与全屏控制")).toHaveClass("bottom-0", "left-full");

    const selectTool = screen.getByRole("button", { name: "选择工具" });
    expect(selectTool).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "放大所选文本" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "缩小所选文本" })).toBeDisabled();
    const slideText = screen.getByText("第一页内容");
    const slideElement = slideText.closest(".absolute") as HTMLElement;
    const textBox = slideElement.querySelector('[style*="font-size"]') as HTMLElement;
    expect(slideElement).toHaveStyle({ width: "90%", height: "40%" });
    expect(textBox).toHaveStyle({ fontSize: "24px" });
    await user.click(slideText);
    expect(slideElement).toHaveClass("ring-2");
    await user.click(screen.getByRole("button", { name: "放大所选文本" }));
    expect(slideElement).toHaveStyle({ height: "44%" });
    expect(Number.parseFloat(slideElement?.style.width || "0")).toBeCloseTo(99);
    expect(textBox).toHaveStyle({ fontSize: "26.4px" });

    const redPen = screen.getByRole("button", { name: "红色画笔" });
    expect(redPen.querySelector('[data-pen-tip="up"]')).toBeInTheDocument();
    await user.click(redPen);
    expect(redPen).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "设置红色画笔" }));
    expect(screen.getByRole("button", { name: "红色画笔改为#2563eb" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "红色画笔改为#ffffff" })).toBeInTheDocument();
    const penWidth = screen.getByRole("slider", { name: "红色画笔粗细" });
    expect(penWidth).toHaveValue("3");
    fireEvent.change(penWidth, { target: { value: "7" } });
    expect(screen.getByRole("button", { name: "红色画笔" })).toHaveAttribute("title", "红色画笔 · 7px");

    await user.click(screen.getByRole("button", { name: "全屏" }));
    expect(await screen.findByRole("button", { name: "退出全屏" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "退出全屏" }));
    expect(await screen.findByRole("button", { name: "全屏" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "打开板书" }));
    const firstBoard = screen.getByRole("region", { name: "板书 1" });
    expect(firstBoard).toHaveStyle({ left: "1.5%", width: "97%" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(firstBoard.querySelector('[data-board-divider="center"]')).toHaveClass("left-1/2");
    expect(screen.getByRole("button", { name: "移动板书 1" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /调整板书 1大小/ })).toHaveLength(8);
    expect(firstBoard.querySelectorAll("[data-board-resize-arrow]")).toHaveLength(4);
    expect(firstBoard.querySelector('[data-board-resize-arrow="nw"]')).toBeInTheDocument();
    expect(firstBoard.querySelector('[data-board-resize-arrow="ne"]')).toBeInTheDocument();
    expect(firstBoard.querySelector('[data-board-resize-arrow="sw"]')).toBeInTheDocument();
    expect(firstBoard.querySelector('[data-board-resize-arrow="se"]')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "清空当前板书" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "删除板书 1" })).not.toBeInTheDocument();
    const leftBoardControls = firstBoard.querySelector<HTMLElement>('[data-board-side-controls="left"]');
    const rightBoardControls = firstBoard.querySelector<HTMLElement>('[data-board-side-controls="right"]');
    expect(leftBoardControls).not.toBeNull();
    expect(rightBoardControls).not.toBeNull();
    expect(Number.parseFloat(leftBoardControls?.style.top || "0")).toBeCloseTo((40 / 62) * 100);
    expect(Number.parseFloat(rightBoardControls?.style.top || "0")).toBeCloseTo((40 / 62) * 100);
    const addWritingAreaButton = within(leftBoardControls!).getByRole("button", { name: "从左侧在板书 1中新增书写区" });
    const rightAddWritingAreaButton = within(rightBoardControls!).getByRole("button", { name: "从右侧在板书 1中新增书写区" });
    const firstWritingAreaTab = within(leftBoardControls!).getByRole("tab", { name: "从左侧切换到板书 1书写区 1" });
    const rightFirstWritingAreaTab = within(rightBoardControls!).getByRole("tab", { name: "从右侧切换到板书 1书写区 1" });
    expect(addWritingAreaButton).toHaveClass("h-7", "w-7", "bg-transparent");
    expect(rightAddWritingAreaButton).toHaveClass("h-7", "w-7", "bg-transparent");
    expect(firstWritingAreaTab).toHaveClass("h-6", "w-6");
    expect(rightFirstWritingAreaTab).toHaveClass("h-6", "w-6");
    expect(firstWritingAreaTab).toHaveAttribute("aria-selected", "true");
    expect(rightFirstWritingAreaTab).toHaveAttribute("aria-selected", "true");
    await user.click(addWritingAreaButton);
    expect(screen.getAllByRole("region", { name: /板书/ })).toHaveLength(1);
    expect(within(leftBoardControls!).getByRole("tab", { name: "从左侧切换到板书 1书写区 2" })).toHaveAttribute("aria-selected", "true");
    expect(within(rightBoardControls!).getByRole("tab", { name: "从右侧切换到板书 1书写区 2" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("region", { name: "板书 2" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "收起板书" }));
    expect(firstBoard).toHaveClass("invisible");

    expect(screen.getByRole("button", { name: "左侧上一页" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "左侧下一页" }));
    expect(screen.getByRole("button", { name: "左侧上一页" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "右侧上一页" })).toBeEnabled();
    expect(screen.getByText("第二页内容")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "右侧下课" }));
    expect(onExit).toHaveBeenCalledOnce();
  });

  it("shows the current page between the right navigation buttons and jumps from a scrollable page picker", async () => {
    const user = userEvent.setup();
    const pagedSlides: LessonSlide[] = Array.from({ length: 20 }, (_, index) => ({
      id: `slide-${index + 1}`,
      type: "knowledge",
      title: `第 ${index + 1} 页`,
      content: `第 ${index + 1} 页内容`,
      freeformLayout: true,
      elements: [{
        id: `element-${index + 1}`,
        kind: "text",
        content: `第 ${index + 1} 页内容`,
        x: 5,
        y: 5,
        width: 90,
        height: 40,
      }],
    }));

    render(
      <PresentationMode
        slides={pagedSlides}
        initialIndex={9}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    const rightNavigation = screen.getByLabelText("右侧翻页控制");
    const previousButton = within(rightNavigation).getByRole("button", { name: "右侧上一页" });
    const nextButton = within(rightNavigation).getByRole("button", { name: "右侧下一页" });
    const currentPageButton = within(rightNavigation).getByRole("button", { name: "当前第 10 页，选择页码" });
    expect(previousButton.nextElementSibling).toContainElement(currentPageButton);
    expect(previousButton.nextElementSibling?.nextElementSibling).toBe(nextButton);

    await user.click(currentPageButton);
    const pagePicker = screen.getByRole("listbox", { name: "选择页码" });
    expect(pagePicker).toHaveClass("max-h-[26rem]", "touch-pan-y", "overflow-y-auto", "overscroll-contain");
    expect(within(pagePicker).getAllByRole("option")).toHaveLength(20);
    expect(within(pagePicker).getByRole("option", { name: "第 10 页" })).toHaveAttribute("aria-selected", "true");

    await user.click(within(pagePicker).getByRole("option", { name: "第 17 页" }));
    expect(screen.getByText("第 17 页内容")).toBeInTheDocument();
    expect(within(rightNavigation).getByRole("button", { name: "当前第 17 页，选择页码" })).toBeInTheDocument();
    expect(screen.queryByRole("listbox", { name: "选择页码" })).not.toBeInTheDocument();
  });

  it("fullscreens a board and saves one screenshot for every writing area", async () => {
    const user = userEvent.setup();
    serviceMocks.uploadFile
      .mockResolvedValueOnce({ url: "/api/files/board-1" })
      .mockResolvedValueOnce({ url: "/api/files/board-2" });
    serviceMocks.updateQuestion.mockResolvedValue({});

    render(
      <PresentationMode
        slides={[questionSlide]}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "打开板书" }));
    const surface = screen.getByTestId("presentation-surface");
    vi.spyOn(surface, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 1000,
      bottom: 800,
      width: 1000,
      height: 800,
      toJSON: () => ({}),
    });
    const board = screen.getByRole("region", { name: "板书 1" });
    const leftControlsElement = () => board.querySelector<HTMLElement>('[data-board-side-controls="left"]')!;
    const leftControls = () => within(leftControlsElement());

    expect(leftControls().getByRole("button", { name: "从左侧全屏板书 1" })).toBeInTheDocument();
    expect(leftControls().getByRole("button", { name: "从左侧截图板书 1" })).toBeInTheDocument();

    await user.click(leftControls().getByRole("button", { name: "从左侧在板书 1中新增书写区" }));
    let writingFrames = Array.from(board.querySelectorAll<HTMLElement>("[data-board-writing-frame]"));
    fireEvent.wheel(writingFrames[1], { deltaY: -500, clientX: 500, clientY: 300 });
    expect(Number(writingFrames[1].dataset.boardWritingScale)).toBeGreaterThan(1);
    await user.click(leftControls().getByRole("tab", { name: "从左侧切换到板书 1书写区 1" }));
    fireEvent.wheel(writingFrames[0], { deltaY: -500, clientX: 500, clientY: 300 });
    expect(Number(writingFrames[0].dataset.boardWritingScale)).toBeGreaterThan(1);

    await user.click(leftControls().getByRole("button", { name: "从左侧全屏板书 1" }));
    expect(board).toHaveStyle({ left: "0%", top: "0%", width: "100%", height: "100%" });
    expect(leftControlsElement()).toHaveStyle({ top: "50%" });
    expect(leftControls().getByRole("button", { name: "从左侧退出全屏板书 1" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "移动板书 1" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /调整板书 1大小/ })).not.toBeInTheDocument();
    writingFrames = Array.from(board.querySelectorAll<HTMLElement>("[data-board-writing-frame]"));
    for (const writingFrame of writingFrames) {
      expect(writingFrame).toHaveAttribute("data-board-writing-scale", "1");
      expect(writingFrame).toHaveStyle({
        left: "0%",
        top: "0%",
        width: "100%",
        height: "100%",
        transform: "scale(1)",
      });
    }

    await user.click(leftControls().getByRole("button", { name: "从左侧退出全屏板书 1" }));
    expect(board).toHaveStyle({ left: "1.5%", top: "10%", width: "97%", height: "62%" });

    await user.click(leftControls().getByRole("button", { name: "从左侧截图板书 1" }));

    await waitFor(() => expect(serviceMocks.uploadFile).toHaveBeenCalledTimes(2));
    expect(serviceMocks.updateQuestion).toHaveBeenCalledWith("question-1", {
      boardImages: ["/api/files/board-1", "/api/files/board-2"],
    });
    expect(serviceMocks.uploadFile.mock.calls.map(([file]) => (file as File).name)).toEqual([
      "板书-question-1-1.png",
      "板书-question-1-2.png",
    ]);
  });

  it("renders highlighter strokes on an independent multiply layer with flat 45% strokes", async () => {
    const compositeModes: string[] = [];
    const alphaValues: number[] = [];
    const capValues: CanvasLineCap[] = [];
    let compositeMode = "source-over";
    let alpha = 1;
    let cap: CanvasLineCap = "round";
    const context = {
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      lineJoin: "round" as CanvasLineJoin,
      lineWidth: 1,
      strokeStyle: "#000000",
    } as unknown as CanvasRenderingContext2D;
    Object.defineProperties(context, {
      globalCompositeOperation: {
        configurable: true,
        get: () => compositeMode,
        set: (value: string) => { compositeMode = value; compositeModes.push(value); },
      },
      globalAlpha: {
        configurable: true,
        get: () => alpha,
        set: (value: number) => { alpha = value; alphaValues.push(value); },
      },
      lineCap: {
        configurable: true,
        get: () => cap,
        set: (value: CanvasLineCap) => { cap = value; capValues.push(value); },
      },
    });
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(context);

    const user = userEvent.setup();
    const { container } = render(
      <PresentationMode
        slides={slides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "黄色荧光笔" }));

    const interaction = screen.getByLabelText("课件批注画布") as HTMLCanvasElement;
    vi.spyOn(interaction, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 800,
      width: 1000, height: 800, toJSON: () => ({}),
    });
    fireEvent.pointerDown(interaction, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(interaction, { pointerId: 1, clientX: 300, clientY: 100 });
    fireEvent.pointerUp(interaction, { pointerId: 1, clientX: 300, clientY: 100 });

    const highlighterLayer = container.querySelector<HTMLCanvasElement>('[data-drawing-layer="highlighter"]');
    const inkLayer = container.querySelector<HTMLCanvasElement>('[data-drawing-layer="ink"]');
    expect(highlighterLayer).not.toBeNull();
    expect(inkLayer).not.toBeNull();
    expect(highlighterLayer).toHaveStyle({ mixBlendMode: "multiply" });
    expect(compositeModes).toContain("multiply");
    expect(alphaValues).toContain(0.45);
    expect(capValues).toContain("butt");
  });

  it("keeps the slide writable while a board moves and switches independent writing areas", async () => {
    const user = userEvent.setup();
    render(
      <PresentationMode
        slides={slides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "红色画笔" }));
    await user.click(screen.getByRole("button", { name: "打开板书" }));

    const surface = screen.getByTestId("presentation-surface");
    vi.spyOn(surface, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 1000,
      bottom: 800,
      width: 1000,
      height: 800,
      toJSON: () => ({}),
    });

    const firstBoard = screen.getByRole("region", { name: "板书 1" });
    const writingFrame = firstBoard.querySelector<HTMLElement>("[data-board-writing-frame]");
    expect(writingFrame).not.toBeNull();
    expect(Number.parseFloat(writingFrame?.style.width || "0")).toBeGreaterThanOrEqual(100);
    expect(Number.parseFloat(writingFrame?.style.height || "0")).toBeGreaterThan(100);
    expect(writingFrame).toHaveAttribute("data-draggable", "false");

    expect(screen.getByLabelText("课件批注画布")).toHaveClass("pointer-events-auto");
    expect(screen.getByLabelText("板书 1书写区 1")).toHaveClass("pointer-events-auto");
    expect(screen.getByRole("button", { name: "从左侧在板书 1中新增书写区" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "从右侧在板书 1中新增书写区" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "选择工具" }));
    expect(writingFrame).toHaveAttribute("data-draggable", "true");

    const frameLeftBeforeBoardMove = writingFrame?.style.left;
    const moveBoardButton = screen.getByRole("button", { name: "移动板书 1" });
    fireEvent.pointerDown(moveBoardButton, { pointerId: 1, clientX: 200, clientY: 160 });
    fireEvent.pointerMove(moveBoardButton, { pointerId: 1, clientX: -500, clientY: 160 });
    fireEvent.pointerUp(moveBoardButton, { pointerId: 1, clientX: -500, clientY: 160 });
    expect(firstBoard).toHaveStyle({ left: "0%", width: "97%" });
    expect(writingFrame?.style.left).toBe(frameLeftBeforeBoardMove);

    const frameLeftBefore = writingFrame?.style.left;
    fireEvent.pointerDown(writingFrame!, { pointerId: 2, clientX: 200, clientY: 160 });
    fireEvent.pointerMove(writingFrame!, { pointerId: 2, clientX: 350, clientY: 240 });
    fireEvent.pointerUp(writingFrame!, { pointerId: 2, clientX: 350, clientY: 240 });
    expect(writingFrame?.style.left).not.toBe(frameLeftBefore);

    await user.click(screen.getByRole("button", { name: "从左侧在板书 1中新增书写区" }));
    const writingFrames = firstBoard.querySelectorAll<HTMLElement>("[data-board-writing-frame]");
    expect(writingFrames).toHaveLength(2);
    expect(writingFrames[0]).toHaveAttribute("data-active", "false");
    expect(writingFrames[1]).toHaveAttribute("data-active", "true");
    await user.click(screen.getByRole("button", { name: "红色画笔" }));
    expect(screen.getByLabelText("板书 1书写区 1")).toHaveClass("pointer-events-none");
    expect(screen.getByLabelText("板书 1书写区 2")).toHaveClass("pointer-events-auto");

    await user.click(screen.getByRole("tab", { name: "从右侧切换到板书 1书写区 1" }));
    expect(writingFrames[0]).toHaveAttribute("data-active", "true");
    expect(writingFrames[1]).toHaveAttribute("data-active", "false");
    expect(screen.getByLabelText("板书 1书写区 1")).toHaveClass("pointer-events-auto");
    expect(screen.getByLabelText("板书 1书写区 2")).toHaveClass("pointer-events-none");
    expect(screen.getAllByRole("region", { name: /板书/ })).toHaveLength(1);
  });

  it("zooms a board writing area from 100% to 200% with the wheel and a two-finger pinch", async () => {
    class TestPointerEvent extends MouseEvent {
      pointerId: number;
      pointerType: string;

      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId || 0;
        this.pointerType = init.pointerType || "mouse";
      }
    }
    Object.defineProperty(window, "PointerEvent", {
      configurable: true,
      value: TestPointerEvent,
    });

    const user = userEvent.setup();
    render(
      <PresentationMode
        slides={slides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "打开板书" }));
    const surface = screen.getByTestId("presentation-surface");
    vi.spyOn(surface, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 1000,
      bottom: 800,
      width: 1000,
      height: 800,
      toJSON: () => ({}),
    });

    const board = screen.getByRole("region", { name: "板书 1" });
    const writingFrame = board.querySelector<HTMLElement>("[data-board-writing-frame]");
    expect(writingFrame).not.toBeNull();
    expect(writingFrame).toHaveAttribute("data-board-writing-scale", "1");
    expect(writingFrame).toHaveStyle({ transform: "scale(1)" });

    fireEvent.wheel(writingFrame!, { deltaY: -500, clientX: 500, clientY: 300 });
    expect(Number(writingFrame?.dataset.boardWritingScale)).toBeGreaterThan(1);
    fireEvent.wheel(writingFrame!, { deltaY: -10000, clientX: 500, clientY: 300 });
    expect(writingFrame).toHaveAttribute("data-board-writing-scale", "2");
    expect(writingFrame).toHaveStyle({ transform: "scale(2)" });
    fireEvent.wheel(writingFrame!, { deltaY: 10000, clientX: 500, clientY: 300 });
    expect(writingFrame).toHaveAttribute("data-board-writing-scale", "1");

    fireEvent.pointerDown(writingFrame!, {
      pointerId: 10,
      pointerType: "touch",
      clientX: 400,
      clientY: 300,
    });
    fireEvent.pointerDown(writingFrame!, {
      pointerId: 11,
      pointerType: "touch",
      clientX: 600,
      clientY: 300,
    });
    fireEvent.pointerMove(writingFrame!, {
      pointerId: 11,
      pointerType: "touch",
      clientX: 800,
      clientY: 300,
    });
    expect(writingFrame).toHaveAttribute("data-board-writing-scale", "2");
    fireEvent.pointerUp(writingFrame!, { pointerId: 11, pointerType: "touch", clientX: 800, clientY: 300 });
    fireEvent.pointerUp(writingFrame!, { pointerId: 10, pointerType: "touch", clientX: 400, clientY: 300 });
  });

  it("keeps classroom controls above boards and resizes from every edge and corner", async () => {
    const user = userEvent.setup();
    render(
      <PresentationMode
        slides={slides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "打开板书" }));
    const surface = screen.getByTestId("presentation-surface");
    vi.spyOn(surface, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 1000,
      bottom: 800,
      width: 1000,
      height: 800,
      toJSON: () => ({}),
    });

    const board = screen.getByRole("region", { name: "板书 1" });
    expect(board).toHaveStyle({ zIndex: "60" });
    expect(screen.getByLabelText("书写工具")).toHaveClass("z-[90]");
    expect(screen.getByLabelText("左侧翻页控制")).toHaveClass("z-[90]");
    expect(screen.getByRole("button", { name: "左侧显示内容" }).parentElement?.parentElement).toHaveClass("z-[90]");

    const resizeHandles = board.querySelectorAll<HTMLElement>("[data-board-resize-handle]");
    expect(Array.from(resizeHandles).map((handle) => handle.dataset.boardResizeHandle)).toEqual([
      "n", "ne", "e", "se", "s", "sw", "w", "nw",
    ]);

    const westHandle = screen.getByRole("button", { name: "从左边调整板书 1大小" });
    expect(board).toHaveStyle({ left: "1.5%", width: "97%" });
    fireEvent.pointerDown(westHandle, { pointerId: 3, clientX: 0, clientY: 300 });
    fireEvent.pointerMove(westHandle, { pointerId: 3, clientX: 100, clientY: 300 });
    fireEvent.pointerUp(westHandle, { pointerId: 3, clientX: 100, clientY: 300 });
    expect(board).toHaveStyle({ left: "11.5%", width: "87%" });

    const northHandle = screen.getByRole("button", { name: "从上边调整板书 1大小" });
    fireEvent.pointerDown(northHandle, { pointerId: 4, clientX: 400, clientY: 80 });
    fireEvent.pointerMove(northHandle, { pointerId: 4, clientX: 400, clientY: 0 });
    fireEvent.pointerUp(northHandle, { pointerId: 4, clientX: 400, clientY: 0 });
    expect(board).toHaveStyle({ top: "0%", height: "72%" });

    const southEastHandle = screen.getByRole("button", { name: "从右下角调整板书 1大小" });
    fireEvent.pointerDown(southEastHandle, { pointerId: 5, clientX: 840, clientY: 576 });
    fireEvent.pointerMove(southEastHandle, { pointerId: 5, clientX: 940, clientY: 656 });
    fireEvent.pointerUp(southEastHandle, { pointerId: 5, clientX: 940, clientY: 656 });
    expect(board).toHaveStyle({ left: "11.5%", width: "88.5%", top: "0%", height: "82%" });

    const southHandle = screen.getByRole("button", { name: "从下边调整板书 1大小" });
    fireEvent.pointerDown(southHandle, { pointerId: 6, clientX: 500, clientY: 656 });
    fireEvent.pointerMove(southHandle, { pointerId: 6, clientX: 500, clientY: 192 });
    fireEvent.pointerUp(southHandle, { pointerId: 6, clientX: 500, clientY: 192 });
    expect(board).toHaveStyle({ top: "0%", height: "24%" });

    const moveBoardButton = screen.getByRole("button", { name: "移动板书 1" });
    fireEvent.pointerDown(moveBoardButton, { pointerId: 7, clientX: 500, clientY: 100 });
    fireEvent.pointerMove(moveBoardButton, { pointerId: 7, clientX: 500, clientY: 580 });
    fireEvent.pointerUp(moveBoardButton, { pointerId: 7, clientX: 500, clientY: 580 });
    expect(board).toHaveStyle({ top: "60%", height: "24%" });
    expect(board.querySelector<HTMLElement>('[data-board-side-controls="left"]')).toHaveStyle({ top: "0%" });
    expect(board.querySelector<HTMLElement>('[data-board-side-controls="right"]')).toHaveStyle({ top: "0%" });
  });

  it("dismisses floating controls outside and configures eraser size without replaying slide animations", async () => {
    const user = userEvent.setup();
    render(
      <PresentationMode
        slides={[{
          id: "animated-slide",
          type: "knowledge",
          title: "动画页",
          freeformLayout: true,
          elements: [{
            id: "animated-text",
            kind: "text",
            content: "不应闪烁",
            x: 10,
            y: 10,
            width: 40,
            height: 20,
            enterAnimation: "fade",
          }],
        }]}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    const animatedElement = screen.getByText("不应闪烁").closest<HTMLElement>(".absolute");
    expect(animatedElement?.style.animation).toBe("");
    await user.click(screen.getByRole("button", { name: "红色画笔" }));
    expect(animatedElement?.style.animation).toBe("");

    await user.click(screen.getByRole("button", { name: "橡皮擦" }));
    expect(screen.getByRole("button", { name: "橡皮擦设置与撤销" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "橡皮擦设置与撤销" }));
    expect(screen.getByRole("button", { name: "橡皮擦范围48" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "橡皮擦范围48" }));
    expect(screen.getByRole("button", { name: "橡皮擦" })).toHaveAttribute("title", "橡皮擦 · 48px");

    await user.click(screen.getByRole("button", { name: "左侧显示内容" }));
    expect(screen.getByRole("group", { name: "显示内容开关" })).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByTestId("presentation-surface"));
    expect(screen.queryByRole("group", { name: "显示内容开关" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "页面与板书颜色设置" }));
    expect(screen.getByRole("dialog", { name: "颜色设置" })).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByTestId("presentation-surface"));
    expect(screen.queryByRole("dialog", { name: "颜色设置" })).not.toBeInTheDocument();
  });

  it("turns legacy knowledge content into a selectable object without showing its title", async () => {
    const user = userEvent.setup();
    render(
      <PresentationMode
        slides={[{
          id: "legacy-knowledge",
          type: "knowledge",
          title: "不应显示的知识块标题",
          content: "可自由调整的知识内容",
        }]}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    expect(screen.queryByText("不应显示的知识块标题")).not.toBeInTheDocument();
    const content = screen.getByText("可自由调整的知识内容");
    const element = content.closest(".absolute") as HTMLElement;
    expect(element).toHaveStyle({ left: "5%", top: "6%", width: "90%", height: "88%" });
    await user.click(content);
    expect(element).toHaveClass("ring-2");
    expect(screen.getByRole("button", { name: "放大所选文本" })).toBeEnabled();
  });

  it("keeps answer and analysis opaque, resizable from every edge and corner, and restores hidden panel writing", async () => {
    const user = userEvent.setup();
    render(
      <PresentationMode
        slides={[questionSlide]}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    const surface = screen.getByTestId("presentation-surface");
    vi.spyOn(surface, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 800,
      width: 1000, height: 800, toJSON: () => ({}),
    });

    await user.click(screen.getByRole("button", { name: "左侧显示内容" }));
    await user.click(screen.getByRole("button", { name: "答案" }));
    await user.click(screen.getByRole("button", { name: "解析" }));

    const answerPanel = screen.getByRole("region", { name: "答案浮层" });
    const analysisPanel = screen.getByRole("region", { name: "解析浮层" });
    expect(answerPanel).toHaveStyle({ backgroundColor: "#fffef8" });
    expect(analysisPanel).toHaveStyle({ backgroundColor: "#fffef8" });
    expect(screen.getByLabelText("调整解析框左边界")).toBeInTheDocument();
    expect(screen.getByLabelText("调整解析框右边界")).toBeInTheDocument();
    expect(screen.getByLabelText("调整解析框上边界")).toBeInTheDocument();
    expect(screen.getByLabelText("调整解析框下边界")).toBeInTheDocument();
    expect(screen.getByLabelText("调整解析框左上角")).toBeInTheDocument();
    expect(screen.getByLabelText("调整解析框右上角")).toBeInTheDocument();
    expect(screen.getByLabelText("调整解析框左下角")).toBeInTheDocument();
    expect(screen.getByLabelText("调整解析框右下角")).toBeInTheDocument();
    expect(Array.from(
      analysisPanel.querySelectorAll<HTMLElement>("[data-question-panel-resize-handle]"),
    ).map((handle) => handle.dataset.questionPanelResizeHandle)).toEqual([
      "n", "ne", "e", "se", "s", "sw", "w", "nw",
    ]);

    const rightHandle = screen.getByLabelText("调整解析框右边界");
    fireEvent.pointerDown(rightHandle, { pointerId: 31, clientX: 950, clientY: 650 });
    fireEvent.pointerMove(rightHandle, { pointerId: 31, clientX: 990, clientY: 650 });
    fireEvent.pointerUp(rightHandle, { pointerId: 31, clientX: 990, clientY: 650 });
    expect(analysisPanel).toHaveStyle({ width: "46%" });

    const leftHandle = screen.getByLabelText("调整解析框左边界");
    fireEvent.pointerDown(leftHandle, { pointerId: 32, clientX: 530, clientY: 650 });
    fireEvent.pointerMove(leftHandle, { pointerId: 32, clientX: 500, clientY: 650 });
    fireEvent.pointerUp(leftHandle, { pointerId: 32, clientX: 500, clientY: 650 });
    expect(analysisPanel).toHaveStyle({ left: "50%", width: "49%" });

    const topHandle = screen.getByLabelText("调整解析框上边界");
    fireEvent.pointerDown(topHandle, { pointerId: 33, clientX: 700, clientY: 544 });
    fireEvent.pointerMove(topHandle, { pointerId: 33, clientX: 700, clientY: 504 });
    fireEvent.pointerUp(topHandle, { pointerId: 33, clientX: 700, clientY: 504 });
    expect(analysisPanel).toHaveStyle({ top: "63%", height: "29%" });

    const southEastHandle = screen.getByLabelText("调整解析框右下角");
    fireEvent.pointerDown(southEastHandle, { pointerId: 34, clientX: 990, clientY: 736 });
    fireEvent.pointerMove(southEastHandle, { pointerId: 34, clientX: 950, clientY: 776 });
    fireEvent.pointerUp(southEastHandle, { pointerId: 34, clientX: 950, clientY: 776 });
    expect(analysisPanel).toHaveStyle({
      left: "50%",
      top: "63%",
      width: "45%",
      height: "34%",
    });

    await user.click(screen.getByRole("button", { name: "红色画笔" }));
    const analysisCanvas = screen.getByLabelText("解析书写画布") as HTMLCanvasElement;
    vi.spyOn(analysisCanvas, "getBoundingClientRect").mockReturnValue({
      x: 500, y: 504, left: 500, top: 504, right: 950, bottom: 776,
      width: 450, height: 272, toJSON: () => ({}),
    });
    fireEvent.pointerDown(analysisCanvas, { pointerId: 35, clientX: 560, clientY: 600 });
    fireEvent.pointerMove(analysisCanvas, { pointerId: 35, clientX: 620, clientY: 630 });
    fireEvent.pointerUp(analysisCanvas, { pointerId: 35, clientX: 620, clientY: 630 });
    expect(analysisCanvas).toHaveAttribute("data-recorded-stroke-count", "1");

    await user.click(screen.getByRole("button", { name: "左侧显示内容" }));
    await user.click(screen.getByRole("button", { name: "解析" }));
    expect(screen.queryByRole("region", { name: "解析浮层" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("解析书写画布")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "解析" }));
    expect(screen.getByRole("region", { name: "解析浮层" })).toBeInTheDocument();
    expect(screen.getByLabelText("解析书写画布")).toHaveAttribute("data-recorded-stroke-count", "1");
  });

  it("mounts the math lab dock on the left of the class page and folds models for math courseware", async () => {
    const user = userEvent.setup();
    const mathLabSlide: LessonSlide = {
      id: "slide-math-lab",
      type: "knowledge",
      title: "数学实验",
      content: "",
      freeformLayout: true,
      elements: [{
        id: "lab-1",
        kind: "mathLab",
        title: "中位线实验",
        content: JSON.stringify({
          version: 1,
          kind: "mathLab",
          tab: "2d",
          geometry2d: {
            objects: [
              { id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true },
            ],
          },
          geometry3d: { objects: [] },
        }),
        x: 10,
        y: 10,
        width: 70,
        height: 70,
      }],
    };

    const { rerender } = render(
      <PresentationMode
        slides={[mathLabSlide]}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        coursewareSubject="语文"
        onExit={vi.fn()}
      />,
    );

    // 非数学课件不显示 2D/3D 工具；课件中的既有实验仍可查看。
    expect(screen.queryByTestId("math-lab-embed-dock")).not.toBeInTheDocument();
    // 嵌入内容里不再有左下角注释
    expect(screen.queryByText(/拖动自由点可实时更新依赖对象/)).not.toBeInTheDocument();

    rerender(
      <PresentationMode
        slides={[mathLabSlide]}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        coursewareSubject="数学"
        onExit={vi.fn()}
      />,
    );
    expect(screen.getByTestId("math-lab-embed-dock")).toHaveAttribute("data-models-state", "collapsed");

    await user.click(screen.getByTestId("math-lab-embed"));
    await user.click(screen.getByRole("button", { name: "2D" }));
    expect(screen.getByTestId("math-lab-embed-dock")).toHaveAttribute("data-dock-state", "expanded");
    const tools = screen.getAllByTestId("math-lab-embed-dock-tool");
    expect(tools.length).toBeGreaterThan(0);
    // 按钮尺寸固定，画布缩放不会放大或缩小工具
    for (const node of tools) expect(node.className).toContain("h-9");

    expect(screen.queryByRole("checkbox", { name: "正方体" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "3D" }));
    await user.click(screen.getByRole("button", { name: "组件" }));
    expect(screen.queryByRole("button", { name: "添加立体几何展示区" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "圆柱" }));
    await user.click(screen.getByRole("button", { name: "圆柱" }));
    expect(screen.getAllByTestId("math-lab-embed").at(-1)).toHaveAttribute("data-math-lab-tab", "3d");
  });

  it("keeps the two classroom launchers available on slides without math lab elements", () => {
    render(
      <PresentationMode
        slides={slides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        coursewareSubject="数学"
        onExit={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "3D" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2D" })).toBeInTheDocument();
  });

  it("非数学课件不显示 2D/3D 工具入口", () => {
    render(<PresentationMode slides={slides} initialIndex={0} students={[]} relatedQuestionsById={{}} coursewareSubject="语文" onExit={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "2D" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "3D" })).not.toBeInTheDocument();
  });

  it("adds independent blank 2D and 3D math experiment windows from auxiliary tools", async () => {
    const user = userEvent.setup();
    render(
      <PresentationMode
        slides={slides}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        coursewareSubject="数学"
        onExit={vi.fn()}
      />,
    );
    for (const dimension of ["2D", "3D"]) {
      await user.click(screen.getByRole("button", { name: dimension }));
      await user.click(screen.getByRole("button", { name: "辅助" }));
      await user.click(screen.getByRole("button", { name: "添加新实验" }));
      expect(await screen.findByRole("dialog", { name: `${dimension}工具` })).toBeInTheDocument();
      if (dimension === "2D") await user.click(screen.getByRole("button", { name: "2D" }));
      else await user.click(screen.getByRole("button", { name: "2D" }));
    }
    const experiments = screen.getAllByTestId("math-lab-embed");
    expect(experiments).toHaveLength(2);
    expect(experiments[0]).toHaveAttribute("data-math-lab-tab", "2d");
    expect(experiments[1]).toHaveAttribute("data-math-lab-tab", "3d");
    expect(experiments[0]).toHaveAttribute("data-active-session", "false");
    expect(experiments[1]).toHaveAttribute("data-active-session", "true");
    await user.click(experiments[0]);
    expect(experiments[0]).toHaveAttribute("data-active-session", "true");
  });

  it("shows question options by default and keeps only answer and analysis as display toggles", async () => {
    const user = userEvent.setup();
    render(
      <PresentationMode
        slides={[questionSlide]}
        initialIndex={0}
        students={[]}
        relatedQuestionsById={{}}
        onExit={vi.fn()}
      />,
    );

    expect(screen.getByText("选项 A")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "左侧显示内容" }));
    const displayPanel = screen.getByRole("group", { name: "显示内容开关" });
    expect(displayPanel).toHaveClass("flex", "items-center");
    expect(screen.queryByText("按需显示当前题目的内容。")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "选项" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "答案" }));
    await user.click(screen.getByRole("button", { name: "解析" }));

    expect(screen.getByText("选项 A")).toBeInTheDocument();
    expect(screen.getAllByText("参考答案").length).toBeGreaterThan(0);
    expect(screen.getByText("详细解析")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "右侧显示内容" }));
    expect(screen.queryByRole("button", { name: "选项" })).not.toBeInTheDocument();
  });
});
