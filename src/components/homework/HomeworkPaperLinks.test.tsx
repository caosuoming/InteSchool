import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { HomeworkPaperLinks } from "./HomeworkPaperLinks";
import { HomeworkInkLayer, type Stroke } from "./HomeworkPaperAnnotation";

const paper = { id: "paper-1", title: "月考卷", originalFileUrl: "/api/files/sample" };

/** jsdom 没有 PointerEvent，拖动测试需要补一个带坐标的最小实现。 */
class TestPointerEvent extends MouseEvent {
  pointerId: number;

  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}

beforeAll(() => {
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  // jsdom 不实现 Pointer Capture；允许按真实指针完整结束一次擦写。
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.hasPointerCapture = () => false;
});

afterAll(() => {
  vi.unstubAllGlobals();
});

function mockRect(element: Element, rect: Partial<DOMRect>) {
  const full = {
    x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0,
    width: 0, height: 0, toJSON: () => ({}),
    ...rect,
  } as DOMRect;
  element.getBoundingClientRect = () => full;
}

describe("HomeworkPaperLinks", () => {
  it("keeps ordinary navigation for other pages", () => {
    render(<MemoryRouter><HomeworkPaperLinks papers={[paper]} /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "月考卷" })).toHaveAttribute("href", "/resources/preview/paper-1?type=examPaper");
  });

  it("renders linked questions directly for a classroom device", () => {
    render(<MemoryRouter><HomeworkPaperLinks papers={[{ ...paper, questions: [{ id: "q", stem: "题干", options: ["选项"] }] }]} classroomPreview /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "月考卷" }));
    expect(screen.getByText("题干")).toBeInTheDocument();
    expect(screen.getByText("选项")).toBeInTheDocument();
    expect(screen.queryByTitle("试卷：月考卷")).not.toBeInTheDocument();
  });

  it("opens a classroom document with temporary ink tools without leaving the lesson", () => {
    render(<MemoryRouter><HomeworkPaperLinks papers={[paper]} classroomPreview /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "月考卷" }));
    expect(screen.getByRole("dialog", { name: "课堂试卷批注：月考卷" })).toBeInTheDocument();
    expect(screen.getByTitle("试卷：月考卷")).toHaveAttribute("src", "/resources/preview/paper-1?type=examPaper");
    fireEvent.click(screen.getByRole("button", { name: "批注试卷" }));
    expect(screen.getByRole("button", { name: "批注试卷" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.pointerDown(screen.getByLabelText("试卷批注画布"), { button: 0, pointerId: 1, clientX: 20, clientY: 20 });
    expect(screen.getByLabelText("试卷批注画布").querySelectorAll("circle, polyline")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "撤销批注" }));
    expect(screen.getByLabelText("试卷批注画布").querySelectorAll("circle, polyline")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "关闭试卷批注" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("作业试卷选择题选项", () => {
  const questions = [{
    id: "q1",
    stem: "已知等比数列，则 a3 =（　）",
    options: ["-2", "-√2", "√2", "2"],
  }];

  it("labels every option with A/B/C/D and keeps them on one row when they fit", () => {
    render(<MemoryRouter>
      <HomeworkPaperLinks papers={[{ ...paper, questions }]} classroomPreview />
    </MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "月考卷" }));

    const letters = screen.getAllByTestId("homework-choice-option-letter").map((item) => item.textContent);
    expect(letters).toEqual(["A.", "B.", "C.", "D."]);
    expect(screen.getAllByTestId("homework-choice-option-row")).toHaveLength(1);
    expect(screen.getAllByTestId("homework-choice-option")).toHaveLength(4);
  });

  it("wraps only the options that do not fit on the row", () => {
    render(<MemoryRouter>
      <HomeworkPaperLinks papers={[{
        ...paper,
        questions: [{
          id: "q2",
          stem: "长选项",
          options: ["这是一个特别长的选项内容需要换行显示", "第二个特别长的选项内容同样需要换行", "第三个", "第四个"],
        }],
      }]} classroomPreview />
    </MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "月考卷" }));

    // jsdom 测不到宽度，按 1024 估算宽度时四个长选项必然换行。
    const rows = screen.getAllByTestId("homework-choice-option-row");
    expect(rows.length).toBeGreaterThan(1);
    expect(screen.getAllByTestId("homework-choice-option")).toHaveLength(4);
    expect(screen.getAllByTestId("homework-choice-option-letter").map((item) => item.textContent))
      .toEqual(["A.", "B.", "C.", "D."]);
  });

  it("drops a duplicated leading option letter from stored option text", () => {
    render(<MemoryRouter>
      <HomeworkPaperLinks papers={[{
        ...paper,
        questions: [{ id: "q3", stem: "题干", options: ["A. 1", "B. 2"] }],
      }]} classroomPreview />
    </MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "月考卷" }));

    expect(screen.getAllByTestId("homework-choice-option-letter").map((item) => item.textContent)).toEqual(["A.", "B."]);
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });
});

describe("作业试卷平移", () => {
  it("drags the paper until it almost leaves the screen", () => {
    render(<MemoryRouter>
      <HomeworkPaperLinks papers={[{ ...paper, questions: [{ id: "q", stem: "题干" }] }]} classroomPreview />
    </MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "月考卷" }));

    const viewport = screen.getByTestId("homework-paper-viewport");
    const content = screen.getByTestId("homework-paper-content");
    mockRect(viewport, { width: 1000, height: 800 });
    mockRect(content, { width: 1000, height: 800 });

    fireEvent.pointerDown(content, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(content, { pointerId: 1, clientX: 180, clientY: 60 });
    expect(content.style.translate).toBe("80px -40px");

    fireEvent.pointerMove(content, { pointerId: 1, clientX: 100000, clientY: -100000 });
    // 允许拖到接近溢出屏幕，但仍保留一小条可见区域。
    expect(content.style.translate).toBe("952px -752px");
    fireEvent.pointerUp(content, { pointerId: 1 });

    fireEvent.pointerDown(content, { button: 0, pointerId: 2, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(content, { pointerId: 2, clientX: -100000, clientY: 100000 });
    expect(content.style.translate).toBe("-952px 752px");
  });

  it("does not pan while annotating", () => {
    render(<MemoryRouter>
      <HomeworkPaperLinks papers={[{ ...paper, questions: [{ id: "q", stem: "题干" }] }]} classroomPreview />
    </MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "月考卷" }));
    const content = screen.getByTestId("homework-paper-content");
    mockRect(screen.getByTestId("homework-paper-viewport"), { width: 1000, height: 800 });
    mockRect(content, { width: 1000, height: 800 });

    fireEvent.click(screen.getByRole("button", { name: "批注试卷" }));
    fireEvent.pointerDown(content, { button: 0, pointerId: 3, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(content, { pointerId: 3, clientX: 400, clientY: 400 });
    expect(content.style.translate).toBe("0px 0px");
  });
});

describe("作业试卷批注工具栏", () => {
  function openViewer() {
    render(<MemoryRouter>
      <HomeworkPaperLinks papers={[{ ...paper, questions: [{ id: "q", stem: "题干" }] }]} classroomPreview />
    </MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "月考卷" }));
    return screen.getByRole("toolbar", { name: "试卷批注工具栏" });
  }

  it("offers each tool exactly once", () => {
    const toolbar = openViewer();
    for (const name of ["浏览试卷", "批注试卷", "橡皮擦", "调整批注笔颜色和粗细", "调整橡皮大小", "撤销批注", "清空试卷批注", "关闭试卷批注", "全屏"]) {
      expect(within(toolbar).getAllByLabelText(name)).toHaveLength(1);
    }
    // 旧版重复的“画笔 / 橡皮 / 颜色”控件不再出现。
    expect(within(toolbar).queryByLabelText("画笔")).not.toBeInTheDocument();
    expect(within(toolbar).queryByLabelText("批注画笔")).not.toBeInTheDocument();
    expect(within(toolbar).queryByLabelText("清空试卷批注")).toBeInTheDocument();
    expect(toolbar.querySelectorAll("input[type='color']")).toHaveLength(0);
  });

  it("switches between browse, annotate and eraser without duplicating pens", () => {
    const toolbar = openViewer();
    fireEvent.click(within(toolbar).getByLabelText("批注试卷"));
    expect(within(toolbar).getByLabelText("批注试卷")).toHaveAttribute("aria-pressed", "true");
    expect(within(toolbar).getByLabelText("橡皮擦")).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(within(toolbar).getByLabelText("橡皮擦"));
    expect(within(toolbar).getByLabelText("橡皮擦")).toHaveAttribute("aria-pressed", "true");
    expect(within(toolbar).getByLabelText("批注试卷")).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(within(toolbar).getByLabelText("浏览试卷"));
    expect(within(toolbar).getByLabelText("浏览试卷")).toHaveAttribute("aria-pressed", "true");
    expect(within(toolbar).getByLabelText("橡皮擦")).toHaveAttribute("aria-pressed", "false");
  });

  it("can be dragged to another place on screen", () => {
    const toolbar = openViewer();
    mockRect(toolbar, { left: 600, top: 20, width: 400, height: 48, right: 1000, bottom: 68 });
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1000 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });

    fireEvent.pointerDown(toolbar, { button: 0, pointerId: 7, clientX: 700, clientY: 30 });
    fireEvent.pointerMove(toolbar, { pointerId: 7, clientX: 620, clientY: 90 });
    expect(toolbar.style.translate).toBe("-80px 60px");
    fireEvent.pointerUp(toolbar, { pointerId: 7 });
  });

  it("does not start dragging from a tool button", () => {
    const toolbar = openViewer();
    mockRect(toolbar, { left: 600, top: 20, width: 400, height: 48 });
    fireEvent.pointerDown(within(toolbar).getByLabelText("批注试卷"), { button: 0, pointerId: 8, clientX: 700, clientY: 30 });
    fireEvent.pointerMove(toolbar, { pointerId: 8, clientX: 620, clientY: 90 });
    expect(toolbar.style.translate).toBe("0px 0px");
  });
});

describe("HomeworkInkLayer eraser", () => {
  it("allows later pen strokes to remain visible after erasing, across repeated operations", () => {
    function Harness() {
      const [strokes, setStrokes] = useState<Stroke[]>([]);
      const [eraser, setEraser] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setEraser((value) => !value)}>toggle-eraser</button>
          <HomeworkInkLayer drawing color="#ef4444" width={eraser ? 28 : 3} kind={eraser ? "eraser" : "pen"}
            strokes={strokes} setStrokes={setStrokes} label="测试批注画布" />
        </>
      );
    }
    render(<Harness />);
    const canvas = screen.getByLabelText("测试批注画布");
    const stroke = (pointerId: number) => {
      fireEvent.pointerDown(canvas, { button: 0, pointerId, clientX: 30, clientY: 40 });
      fireEvent.pointerUp(canvas, { button: 0, pointerId });
    };
    stroke(1);
    fireEvent.click(screen.getByRole("button", { name: "toggle-eraser" }));
    stroke(2);
    expect(canvas.querySelector("[data-pen-segment='0']")?.getAttribute("mask")).toMatch(/^url\(#homework-ink-mask-.+-0\)$/);
    fireEvent.click(screen.getByRole("button", { name: "toggle-eraser" }));
    stroke(3);
    expect(canvas.querySelector("[data-pen-segment='2']")).not.toHaveAttribute("mask");
    expect(canvas.querySelector("[data-pen-segment='2'] [data-stroke-index='2']")).toHaveAttribute("fill", "#ef4444");
    expect(canvas.querySelector("[data-eraser='true']")).toHaveAttribute("r", "14");
    fireEvent.click(screen.getByRole("button", { name: "toggle-eraser" }));
    stroke(4);
    fireEvent.click(screen.getByRole("button", { name: "toggle-eraser" }));
    stroke(5);
    expect(canvas.querySelector("[data-pen-segment='2']")?.getAttribute("mask")).toMatch(/^url\(#.+\)$/);
    expect(canvas.querySelector("[data-pen-segment='4']")).not.toHaveAttribute("mask");
    expect(canvas.querySelector("[data-pen-segment='4'] [data-stroke-index='4']")).toHaveAttribute("fill", "#ef4444");
  });

  it("draws removable eraser strokes without removing the path from the history", () => {
    function Harness() {
      const [strokes, setStrokes] = useState<Stroke[]>([]);
      const [eraser, setEraser] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setEraser((value) => !value)}>toggle-eraser</button>
          <HomeworkInkLayer drawing color="#ef4444" width={eraser ? 18 : 3} kind={eraser ? "eraser" : "pen"}
            strokes={strokes} setStrokes={setStrokes} label="测试批注画布" />
        </>
      );
    }
    render(<Harness />);
    const canvas = screen.getByLabelText("测试批注画布");
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 30, clientY: 30 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 30, clientY: 30 });
    expect(canvas.querySelectorAll("path[data-eraser='true']")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "toggle-eraser" }));
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 2, clientX: 20, clientY: 20 });
    fireEvent.pointerUp(canvas, { pointerId: 2, clientX: 20, clientY: 20 });
    expect(canvas.querySelectorAll("[data-eraser='true']")).toHaveLength(1);
  });
});
