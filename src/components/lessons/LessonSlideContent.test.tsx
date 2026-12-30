import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { LessonSlide } from "@/types";
import { LessonSlideContent } from "./LessonSlideContent";

class TestPointerEvent extends MouseEvent {
  pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}
beforeAll(() => { vi.stubGlobal("PointerEvent", TestPointerEvent); });
afterAll(() => { vi.unstubAllGlobals(); });

const slide: LessonSlide = {
  id: "slide-question-1",
  type: "question",
  title: "课堂题目",
  questionId: "question-1",
  questionSnapshot: {
    stem: "题干内容",
    type: "short",
    options: ["选项 A", "选项 B"],
    answer: "参考答案",
    analysis: "详细解析",
    summary: "题目总结",
    board: "/api/files/board.png",
    links: [{ id: "link-1", name: "拓展链接", url: "https://example.com" }],
    explanationVideo: {
      materialId: "video-1",
      title: "视频讲解",
      fileUrl: "/api/files/video.mp4",
    },
  },
  relatedQuestionIds: [],
  askableStudentIds: [],
};

describe("LessonSlideContent", () => {
  it("renders formulas in an imported PPT page title and body", () => {
    const pptSlide: LessonSlide = {
      id: "slide-ppt-1",
      type: "knowledge",
      title: "数列 $a_n$",
      content: "通项为 $a_n=(-1)^n$。",
      pptSlideNumber: 1,
    };

    const { container } = render(<LessonSlideContent slide={pptSlide} />);

    expect(container.querySelectorAll(".katex")).toHaveLength(2);
    expect(container.querySelector('[data-latex="a_n"]')).not.toBeNull();
    expect(container.querySelector('[data-latex="a_n=(-1)^n"]')).not.toBeNull();
  });

  it("allows extracting images from legacy knowledge slide content", async () => {
    const user = userEvent.setup();
    const onExtractInlineImage = vi.fn();
    const onSelectTextRegion = vi.fn();
    render(
      <LessonSlideContent
        slide={{
          id: "legacy-knowledge", type: "knowledge", title: "知识块",
          content: '结论 <img src="/api/files/chart.png" alt="示意图" />',
        }}
        editable
        onExtractInlineImage={onExtractInlineImage}
        onSelectTextRegion={onSelectTextRegion}
      />,
    );
    await user.click(screen.getByAltText("示意图"));
    expect(onExtractInlineImage).toHaveBeenCalledWith(
      "content", expect.any(HTMLImageElement), expect.any(HTMLElement),
    );
    expect(onSelectTextRegion).not.toHaveBeenCalled();
  });

  it("shows only the full question stem by default", () => {
    render(<LessonSlideContent slide={slide} />);

    expect(screen.getByText("题干内容")).toBeInTheDocument();
    expect(screen.queryByText("课堂题目")).not.toBeInTheDocument();
    expect(screen.queryByText("选项 A")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /拓展链接/ })).not.toBeInTheDocument();
    expect(screen.queryByText("参考答案")).not.toBeInTheDocument();
    expect(screen.queryByText("详细解析")).not.toBeInTheDocument();
  });

  it("reveals options and supplementary resources independently", () => {
    render(
      <LessonSlideContent
        slide={slide}
        questionVisibility={{ options: true, supplementary: true }}
      />,
    );

    expect(screen.getByText("选项 A")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /拓展链接/ })).toHaveAttribute("href", "https://example.com");
    expect(screen.getByText("视频讲解")).toBeInTheDocument();
    expect(screen.queryByText("参考答案")).not.toBeInTheDocument();
  });

  it("reveals answer, analysis, summary, and board on demand", () => {
    render(
      <LessonSlideContent
        slide={slide}
        questionVisibility={{ answer: true, analysis: true }}
      />,
    );

    expect(screen.getAllByText("参考答案")).toHaveLength(2);
    expect(screen.getByText("详细解析")).toBeInTheDocument();
    expect(screen.getByText("题目总结")).toBeInTheDocument();
    expect(screen.getByAltText("题目板书")).toHaveAttribute("src", "/api/files/board.png");
  });

  it("renders all items with independent numbers, options, answers and analyses on a multi-question page", () => {
    const multiple: LessonSlide = {
      ...slide,
      questionItems: [
        { questionId: "question-1", snapshot: slide.questionSnapshot! },
        { questionId: "question-2", snapshot: { ...slide.questionSnapshot!, stem: "第二道题干", answer: "第二道答案" } },
      ],
    };
    render(<LessonSlideContent slide={multiple} questionNumber={3} questionVisibility={{ options: true, answer: true, analysis: true }} />);
    expect(screen.getAllByTestId("lesson-question-number")[0].closest("[data-question-count]")).toHaveAttribute("data-question-count", "2");
    expect(screen.getByText("题干内容")).toBeInTheDocument();
    expect(screen.getByText("第二道题干")).toBeInTheDocument();
    expect(screen.getAllByTestId("lesson-question-number").map((node) => node.textContent)).toEqual(["3.", "4."]);
    expect(screen.getAllByText("选项 A")).toHaveLength(2);
    expect(screen.getByText("第二道答案")).toBeInTheDocument();
    expect(screen.getAllByText("详细解析")).toHaveLength(2);
  });

  it("supports selecting and resizing built-in question text in editor mode", async () => {
    const user = userEvent.setup();
    const onSelectTextRegion = vi.fn();
    render(
      <LessonSlideContent
        slide={{ ...slide, textStyles: { stem: { fontSize: 30 } } }}
        questionVisibility={{ options: true }}
        editable
        selectedTextRegion="stem"
        onSelectTextRegion={onSelectTextRegion}
      />,
    );

    const stem = screen.getByText("题干内容").parentElement;
    expect(stem).toHaveStyle({ fontSize: "30px" });
    expect(stem).toHaveClass("select-text");
    expect(screen.getByText("选项 A")).toBeInTheDocument();

    await user.click(screen.getByText("题干内容"));
    expect(onSelectTextRegion).toHaveBeenCalledWith("stem");
  });

  it("selects text and extracts images from every question on a multi-question page", async () => {
    const user = userEvent.setup();
    const onSelectTextRegion = vi.fn();
    const onExtractQuestionImage = vi.fn();
    const multiple: LessonSlide = {
      ...slide,
      questionItems: [
        { questionId: "question-1", snapshot: slide.questionSnapshot! },
        { questionId: "question-2", snapshot: {
          ...slide.questionSnapshot!, stem: '第二题<img src="/api/files/second.png" alt="第二题图" />',
        } },
      ],
    };
    const onEditQuestion = vi.fn();
    const onQuestionLayoutChange = vi.fn();
    render(<LessonSlideContent slide={{ ...multiple, questionItems: multiple.questionItems!.map((item, index) => index === 1 ? { ...item, layout: { x: 12, y: 20, width: 70 } } : item) }}
      editable questionVisibility={{ options: true }} onSelectTextRegion={onSelectTextRegion}
      onEditQuestion={onEditQuestion} onQuestionLayoutChange={onQuestionLayoutChange}
      onExtractQuestionImage={onExtractQuestionImage} />);
    const secondStem = screen.getAllByText("第二题")[0].closest("section")!;
    expect(secondStem).toHaveStyle({ left: "12%", top: "20%", width: "70%" });
    await user.click(screen.getAllByText("第二题")[0]);
    expect(onEditQuestion).toHaveBeenCalledWith(1, "stem", undefined);
    await user.click(screen.getAllByText("选项 B")[1]);
    expect(onEditQuestion).toHaveBeenCalledWith(1, "options", 1);
    await user.click(screen.getByText("题干内容"));
    expect(onSelectTextRegion).not.toHaveBeenCalled();
    await user.click(screen.getByAltText("第二题图"));
    expect(onExtractQuestionImage).toHaveBeenCalledWith(
      1, "stem", expect.any(HTMLImageElement), expect.any(HTMLElement), undefined,
    );
  });

  it("supports direct editing and dragging single and multiple question layouts", async () => {
    const user = userEvent.setup();
    const onEditQuestion = vi.fn();
    const onQuestionLayoutChange = vi.fn();
    const single: LessonSlide = { ...slide, questionItems: [{ questionId: "question-1", snapshot: slide.questionSnapshot!, layout: { x: 10, y: 12, width: 80 } }] };
    render(<LessonSlideContent slide={single} editable questionVisibility={{ options: true, answer: true, analysis: true }}
      onEditQuestion={onEditQuestion} onQuestionLayoutChange={onQuestionLayoutChange} />);
    const question = screen.getByText("题干内容").closest("section")!;
    await user.click(screen.getAllByText("参考答案")[1]);
    expect(onEditQuestion).toHaveBeenCalledWith(0, "answer", undefined);
    await user.click(screen.getByText("详细解析"));
    expect(onEditQuestion).toHaveBeenCalledWith(0, "analysis", undefined);
    const handle = screen.getByTestId("question-drag-handle-0");
    const canvas = handle.parentElement!;
    canvas.setAttribute("data-lesson-slide-canvas", "");
    Object.defineProperty(canvas, "getBoundingClientRect", { value: () => ({ left: 0, top: 0, width: 1000, height: 500 }) });
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, detail: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 200, clientY: 150 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 200, clientY: 150 });
    await waitFor(() => expect(onQuestionLayoutChange).toHaveBeenCalledWith(0, { x: 20, y: 22, width: 80 }));
  });
});
