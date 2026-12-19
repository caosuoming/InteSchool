import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { HomeworkPaperLinks } from "./HomeworkPaperLinks";
import { HomeworkInkLayer, type Stroke } from "./HomeworkPaperAnnotation";

const paper = { id: "paper-1", title: "月考卷", originalFileUrl: "/api/files/sample" };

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

describe("HomeworkInkLayer eraser", () => {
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
