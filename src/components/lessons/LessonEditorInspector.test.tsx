import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import type { LessonSlide, LessonSlideElement, Question, SchoolClass, Student } from "@/types";
import { LessonEditorInspector } from "./LessonEditorInspector";

const slide: LessonSlide = {
  id: "slide-1",
  type: "question",
  title: "课堂题目",
  questionId: "question-1",
  questionSnapshot: {
    stem: "题干内容",
    type: "single",
    options: ["选项 A", "选项 B"],
    answer: "A",
    analysis: "解析",
  },
  relatedQuestionIds: [],
  askableStudentIds: [],
  textStyles: { stem: { fontSize: 28 } },
};

const element: LessonSlideElement = {
  id: "element-1",
  kind: "text",
  content: "补充说明",
  x: 10,
  y: 4,
  width: 30,
  height: 12,
  fontSize: 24,
  enterAnimation: "fade",
  animationOrder: 1,
};

function renderInspector(overrides: Partial<ComponentProps<typeof LessonEditorInspector>> = {}) {
  const props: ComponentProps<typeof LessonEditorInspector> = {
    slide,
    elements: [element],
    selectedElement: null,
    selectedTextRegion: null,
    students: [{ id: "student-1", name: "张同学", classId: "class-1" } as Student],
    classes: [{ id: "class-1", name: "高一（1）班", grade: "高一", type: "school" } as SchoolClass],
    selectedClassIds: ["class-1"],
    followedStudentIds: new Set(),
    studentWeaknessById: {},
    currentQuestion: null,
    relatedQuestions: [{ id: "question-2", stem: "相关题目", type: "single" } as Question],
    relatedQuestionsLoading: false,
    relatedQuestionsById: {},
    canDeleteSlide: true,
    canMergeSlide: true,
    canPasteElement: false,
    onSelectElement: vi.fn(),
    onSelectTextRegion: vi.fn(),
    onUpdateElement: vi.fn(),
    onDeleteElement: vi.fn(),
    onCopyElement: vi.fn(),
    onCutElement: vi.fn(),
    onPasteElement: vi.fn(),
    onUpdateTextStyle: vi.fn(),
    onUpdateSlide: vi.fn(),
    onAddText: vi.fn(),
    onAddImage: vi.fn(),
    onAddLink: vi.fn(),
    onAddMaterial: vi.fn(),
    onAddQuestion: vi.fn(),
    onAddSlide: vi.fn(),
    onSplitSlide: vi.fn(),
    onMergeSlide: vi.fn(),
    onDeleteSlide: vi.fn(),
    onOpenFormulaEditor: vi.fn(),
    onEditQuestion: vi.fn(),
    onQuestionLayoutChange: vi.fn(),
    onSetAnimationOrder: vi.fn(),
    onToggleStudent: vi.fn(),
    onLoadRelatedQuestions: vi.fn(),
    onAddRelatedQuestion: vi.fn(),
    onRemoveRelatedQuestion: vi.fn(),
    onEditQuestionMetadata: vi.fn(),
    ...overrides,
  };
  render(<LessonEditorInspector {...props} />);
  return props;
}

describe("LessonEditorInspector", () => {
  it("uses the four requested sections and inserts content from the content section", async () => {
    const user = userEvent.setup();
    const props = renderInspector();

    expect(screen.getByRole("button", { name: "内容" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "属性" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "动画" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "关联" })).toBeInTheDocument();
    expect(screen.queryByText("课后反思")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /GGB/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/插入 GGB/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "超链接" }));
    expect(props.onAddLink).toHaveBeenCalledOnce();

    await user.click(screen.getByRole("button", { name: "素材" }));
    expect(props.onAddMaterial).toHaveBeenCalledOnce();

    await user.click(screen.getByRole("button", { name: "题目" }));
    expect(props.onAddQuestion).toHaveBeenCalledOnce();

    const image = new File(["image"], "diagram.png", { type: "image/png" });
    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    await user.upload(fileInput!, image);
    expect(props.onAddImage).toHaveBeenCalledWith(image);
  });

  it("configures scheduled playback for audio and video materials", async () => {
    const user = userEvent.setup();
    const mediaElement: LessonSlideElement = {
      id: "media-1",
      kind: "video",
      src: "/api/files/video-1",
      title: "函数演示",
      x: 10,
      y: 10,
      width: 50,
      height: 40,
    };
    const onUpdateElement = vi.fn();
    renderInspector({
      elements: [mediaElement],
      selectedElement: mediaElement,
      onUpdateElement,
    });

    await user.click(screen.getByRole("button", { name: "属性" }));
    expect(screen.getByText("视频素材")).toBeInTheDocument();
    const scheduledTime = screen.getByLabelText("预约播放时刻");
    fireEvent.change(scheduledTime, { target: { value: "09:35" } });
    expect(onUpdateElement).toHaveBeenCalledWith({ scheduledPlayAt: "09:35" });
  });

  it("lists and configures embedded mathLab experiment elements", async () => {
    const user = userEvent.setup();
    const mathLab: LessonSlideElement = {
      id: "math-1",
      kind: "mathLab",
      content: JSON.stringify({ version: 1, kind: "mathLab", tab: "2d", geometry2d: { objects: [] }, geometry3d: { objects: [] } }),
      title: "中位线实验",
      x: 10, y: 10, width: 60, height: 60,
    };
    const onUpdateElement = vi.fn();
    renderInspector({ elements: [mathLab], selectedElement: mathLab, onUpdateElement });

    expect(screen.getByText("中位线实验")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "属性" }));
    expect(screen.getByText("数学实验预览")).toBeInTheDocument();
    expect(screen.getByText(/可在课堂上直接选中、拖动和缩放/)).toBeInTheDocument();
    const titleInput = screen.getByDisplayValue("中位线实验");
    fireEvent.change(titleInput, { target: { value: "新实验名称" } });
    expect(onUpdateElement).toHaveBeenLastCalledWith({ title: "新实验名称" });
  });

  it("allows webpage backgrounds to follow the slide or use a custom color", async () => {
    const user = userEvent.setup();
    const webpage: LessonSlideElement = {
      id: "web-1", kind: "webpage", src: "/api/files/animation", title: "函数动画",
      displayMode: "embed", x: 10, y: 10, width: 70, height: 65,
    };
    const onUpdateElement = vi.fn();
    renderInspector({
      slide: { ...slide, backgroundColor: "#F1F7FF" },
      elements: [webpage], selectedElement: webpage, onUpdateElement,
    });
    await user.click(screen.getByRole("button", { name: "属性" }));
    const mode = screen.getByLabelText("网页素材背景模式");
    expect(mode).toHaveValue("slide");
    expect(screen.queryByLabelText("网页素材背景颜色")).not.toBeInTheDocument();
    await user.selectOptions(mode, "custom");
    expect(onUpdateElement).toHaveBeenLastCalledWith({ backgroundColor: "#F1F7FF" });
  });

  it("can revert a custom webpage background to the current slide", async () => {
    const user = userEvent.setup();
    const webpage: LessonSlideElement = {
      id: "web-2", kind: "webpage", src: "/api/files/animation", title: "动画",
      displayMode: "embed", x: 10, y: 10, width: 70, height: 65,
      backgroundColor: "#FFCC00",
    };
    const onUpdateElement = vi.fn();
    renderInspector({ elements: [webpage], selectedElement: webpage, onUpdateElement });
    await user.click(screen.getByRole("button", { name: "属性" }));
    expect(screen.getByLabelText("网页素材背景颜色")).toHaveValue("#ffcc00");
    await user.selectOptions(screen.getByLabelText("网页素材背景模式"), "slide");
    expect(onUpdateElement).toHaveBeenLastCalledWith({ backgroundColor: undefined });
  });

  it("configures the current page background and class visibility", async () => {
    const user = userEvent.setup();
    const onUpdateSlide = vi.fn();
    renderInspector({
      onUpdateSlide,
      classes: [
        { id: "class-1", name: "高一（1）班", grade: "高一", type: "school" } as SchoolClass,
        { id: "class-2", name: "高一（2）班", grade: "高一", type: "school" } as SchoolClass,
      ],
      selectedClassIds: ["class-1", "class-2"],
    });

    await user.click(screen.getByRole("button", { name: "属性" }));
    expect(screen.getByText("页面控制")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "设置页面背景：浅蓝" }));
    expect(onUpdateSlide).toHaveBeenCalledWith({ backgroundColor: "#F1F7FF" });

    await user.click(screen.getByRole("button", { name: "切换高一（2）班当前页可见性" }));
    expect(onUpdateSlide).toHaveBeenCalledWith({ hiddenClassIds: ["class-2"] });
  });

  it("updates the selected built-in text region font size", async () => {
    const user = userEvent.setup();
    const onUpdateTextStyle = vi.fn();
    renderInspector({ selectedTextRegion: "stem", onUpdateTextStyle });

    await user.click(screen.getByRole("button", { name: "属性" }));
    const fontSize = screen.getByRole("spinbutton", { name: "字号" });
    expect(fontSize).toHaveValue(28);
    fireEvent.change(fontSize, { target: { value: "34" } });
    expect(onUpdateTextStyle).toHaveBeenLastCalledWith("stem", 34);
  });

  it("renders formulas in the content list and selected text properties", async () => {
    const user = userEvent.setup();
    const formulaElement: LessonSlideElement = {
      ...element,
      id: "formula-element",
      content: "A. $\\frac{3}{2}$",
    };
    const onUpdateElement = vi.fn();
    renderInspector({
      elements: [formulaElement],
      selectedElement: formulaElement,
      onUpdateElement,
    });

    expect(document.querySelector(".katex")).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "属性" }));
    const editor = screen.getByRole("textbox", { name: "文本内容" });
    expect(editor.querySelector(".katex")).not.toBeNull();

    editor.innerHTML = "B. $x^2$";
    fireEvent.blur(editor);
    expect(onUpdateElement).toHaveBeenLastCalledWith({ content: "B. $x^2$" });
    expect(editor.querySelector(".katex")).not.toBeNull();
  });

  it("exposes element and order animation controls plus the two association groups", async () => {
    const user = userEvent.setup();
    const onLoadRelatedQuestions = vi.fn();
    renderInspector({ selectedElement: element, onLoadRelatedQuestions });

    await user.click(screen.getByRole("button", { name: "动画" }));
    expect(screen.getByRole("button", { name: "元素" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "顺序" })).toBeInTheDocument();
    expect(screen.getByText("出现")).toBeInTheDocument();
    expect(screen.getByText("动作")).toBeInTheDocument();
    expect(screen.getByText("消失")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "关联" }));
    expect(screen.getByRole("button", { name: "相关学生" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "相关题" }));
    expect(onLoadRelatedQuestions).toHaveBeenCalled();
  });

  it("groups related students by the selected teaching classes", async () => {
    const user = userEvent.setup();
    const onToggleStudent = vi.fn();
    renderInspector({
      students: [
        { id: "student-1", name: "张同学", classId: "class-1" } as Student,
        { id: "student-2", name: "李同学", classId: "class-2" } as Student,
        { id: "student-3", name: "未授课同学", classId: "class-3" } as Student,
      ],
      classes: [
        { id: "class-1", name: "高一（1）班", grade: "高一", type: "school" } as SchoolClass,
        { id: "class-2", name: "高一（2）班", grade: "高一", type: "school" } as SchoolClass,
        { id: "class-3", name: "高一（3）班", grade: "高一", type: "school" } as SchoolClass,
      ],
      selectedClassIds: ["class-1", "class-2"],
      onToggleStudent,
    });

    await user.click(screen.getByRole("button", { name: "关联" }));
    expect(screen.getByRole("tab", { name: "高一（1）班" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "高一（2）班" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "高一（3）班" })).not.toBeInTheDocument();
    expect(screen.getByText("张同学")).toBeInTheDocument();
    expect(screen.queryByText("李同学")).not.toBeInTheDocument();
    expect(screen.queryByText("未授课同学")).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "高一（2）班" }));
    expect(screen.queryByText("张同学")).not.toBeInTheDocument();
    expect(screen.getByText("李同学")).toBeInTheDocument();
    await user.click(screen.getByText("李同学"));
    expect(onToggleStudent).toHaveBeenCalledWith("student-2");
  });

  it("asks for a teaching class before showing related students", async () => {
    const user = userEvent.setup();
    renderInspector({ selectedClassIds: [] });

    await user.click(screen.getByRole("button", { name: "关联" }));
    expect(screen.getByText("请先选择授课班级")).toBeInTheDocument();
    expect(screen.queryByText("张同学")).not.toBeInTheDocument();
  });

  it("shows followed students, knowledge weakness, and the question directory edit entry", async () => {
    const user = userEvent.setup();
    const onEditQuestionMetadata = vi.fn();
    const currentQuestion = {
      id: "question-1",
      chapterIds: ["chapter-1"],
      knowledgePointIds: ["kp-1", "kp-2"],
    } as Question;
    renderInspector({
      students: [
        { id: "student-weak", name: "薄弱同学", classId: "class-1" } as Student,
        { id: "student-followed", name: "关注同学", classId: "class-1" } as Student,
      ],
      followedStudentIds: new Set(["student-followed"]),
      studentWeaknessById: { "student-weak": 0.75 },
      currentQuestion,
      onEditQuestionMetadata,
    });

    await user.click(screen.getByRole("button", { name: "关联" }));
    expect(screen.getByText("薄弱 75%")).toBeInTheDocument();
    expect(screen.getByLabelText("关注学生")).toBeInTheDocument();
    expect(screen.getByText(/按当前题目知识点薄弱度排序/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "相关题" }));
    expect(screen.getByText("章节课 1 项 · 知识点 2 项")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "编辑章节课 / 知识点" }));
    expect(onEditQuestionMetadata).toHaveBeenCalledOnce();
  });

  it("renders related-question math and opens complete details including the answer", async () => {
    const user = userEvent.setup();
    const relatedQuestion = {
      id: "question-2",
      type: "single",
      stem: "若 $x^2=4$，则 $x$ 等于？",
      options: ["$2$", "$-2$", "$\\pm2$"],
      answer: "$\\pm2$",
      analysis: "由平方根定义可得。",
      summary: "平方方程有正负两个根。",
    } as Question;
    renderInspector({
      slide: { ...slide, relatedQuestionIds: [relatedQuestion.id] },
      relatedQuestions: [relatedQuestion],
      relatedQuestionsById: { [relatedQuestion.id]: relatedQuestion },
    });

    await user.click(screen.getByRole("button", { name: "关联" }));
    await user.click(screen.getByRole("button", { name: "相关题" }));

    expect(document.querySelector(".katex")).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "查看已关联题目 1" }));

    expect(screen.getByRole("heading", { name: "题目详情" })).toBeInTheDocument();
    expect(screen.getByText("参考答案")).toBeInTheDocument();
    expect(screen.getByText("解析")).toBeInTheDocument();
    expect(screen.getByText("总结")).toBeInTheDocument();
  });

  it("lets multiple objects share one appearance step", async () => {
    const user = userEvent.setup();
    const secondElement: LessonSlideElement = {
      ...element,
      id: "element-2",
      content: "图示说明",
      animationOrder: 2,
    };
    const onSetAnimationOrder = vi.fn();
    renderInspector({
      elements: [element, secondElement],
      selectedElement: null,
      onSetAnimationOrder,
    });

    await user.click(screen.getByRole("button", { name: "动画" }));
    await user.click(screen.getByRole("button", { name: "顺序" }));

    expect(screen.getByText(/步骤号相同的对象/)).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "补充说明出现步骤" })).toHaveValue(1);
    const secondOrder = screen.getByRole("spinbutton", { name: "图示说明出现步骤" });
    expect(secondOrder).toHaveValue(2);
    fireEvent.change(secondOrder, { target: { value: "1" } });
    expect(onSetAnimationOrder).toHaveBeenCalledWith("element-2", 1);

    onSetAnimationOrder.mockClear();
    await user.click(screen.getByRole("checkbox", { name: "图示说明与上一动画同时" }));
    expect(onSetAnimationOrder).toHaveBeenCalledWith("element-2", 1);

    onSetAnimationOrder.mockClear();
    await user.click(screen.getByRole("button", { name: "图示说明上移" }));
    expect(onSetAnimationOrder).toHaveBeenCalledWith("element-1", 2);
    expect(onSetAnimationOrder).toHaveBeenCalledWith("element-2", 1);
  });

  it("only orders animated objects and assigns an order when animation is added", async () => {
    const user = userEvent.setup();
    const plainElement: LessonSlideElement = {
      ...element,
      id: "element-plain",
      content: "默认无动画",
      enterAnimation: "none",
      animation: "none",
      animationOrder: 9,
    };
    const onUpdateElement = vi.fn();
    renderInspector({
      elements: [element, plainElement],
      selectedElement: plainElement,
      onUpdateElement,
    });

    await user.click(screen.getByRole("button", { name: "动画" }));
    fireEvent.change(screen.getByLabelText("出现"), { target: { value: "rise" } });
    expect(onUpdateElement).toHaveBeenLastCalledWith(expect.objectContaining({
      animation: "rise",
      enterAnimation: "rise",
      animationOrder: 2,
    }));

    await user.click(screen.getByRole("button", { name: "顺序" }));
    expect(screen.getByRole("spinbutton", { name: "补充说明出现步骤" })).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton", { name: "默认无动画出现步骤" })).not.toBeInTheDocument();
  });

  it("clears the animation order when the last animation is removed", async () => {
    const user = userEvent.setup();
    const onUpdateElement = vi.fn();
    renderInspector({ selectedElement: element, onUpdateElement });

    await user.click(screen.getByRole("button", { name: "动画" }));
    fireEvent.change(screen.getByLabelText("出现"), { target: { value: "none" } });

    expect(onUpdateElement).toHaveBeenLastCalledWith(expect.objectContaining({
      animation: "none",
      enterAnimation: "none",
      animationOrder: undefined,
    }));
  });

  it("edits a non-first question and reorders questions with accessible controls", async () => {
    const user = userEvent.setup();
    const onOpenFormulaEditor = vi.fn();
    const onUpdateSlide = vi.fn();
    renderInspector({
      slide: {
        ...slide,
        questionItems: [
          { questionId: "question-1", snapshot: slide.questionSnapshot! },
          { questionId: "question-2", snapshot: { ...slide.questionSnapshot!, stem: "第二题" } },
        ],
      },
      onOpenFormulaEditor,
      onUpdateSlide,
    });

    await user.click(screen.getByRole("button", { name: "属性" }));
    expect(screen.getByRole("button", { name: "拖动排序：第 1 题" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "编辑第 2 题题干" }));
    expect(onOpenFormulaEditor).toHaveBeenCalledWith("stem", 1);
    await user.click(screen.getByRole("button", { name: "下移第 1 题" }));
    expect(onUpdateSlide).toHaveBeenCalledWith(expect.any(Function));
    const reordered = onUpdateSlide.mock.calls[0][0]({
      ...slide,
      questionItems: [
        { questionId: "question-1", snapshot: slide.questionSnapshot! },
        { questionId: "question-2", snapshot: { ...slide.questionSnapshot!, stem: "第二题" } },
      ],
    });
    expect(reordered).toMatchObject({
      questionId: "question-2",
      questionItems: [
        expect.objectContaining({ questionId: "question-2" }),
        expect.objectContaining({ questionId: "question-1" }),
      ],
    });
  });
});
