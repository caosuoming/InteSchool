import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Question, Student } from "@/types";
import { QuestionPageProperties } from "./QuestionPageProperties";

vi.mock("@/services/knowledge", () => ({ knowledgeService: {
  getChapterTree: async () => ({ id: "root", children: [{ id: "chapter", name: "函数章节" }] }),
  getKnowledgeTree: async () => ({ id: "root", children: [{ id: "point", name: "单调性" }] }),
  getMethodTree: async () => ({ id: "root", children: [{ id: "method", name: "数形结合" }] }),
} }));
vi.mock("@/services/analytics", () => ({ analyticsService: {
  listAnswerRecordsByQuestion: async () => [
    { studentId: "alice", score: "partial", answeredAt: "2026-01-01" },
    { studentId: "alice", score: "done", answeredAt: "2026-01-02" },
    { studentId: "bob", score: "done", answeredAt: "2026-01-02" },
    { studentId: "outside", score: "wrong", answeredAt: "2026-01-02" },
  ],
} }));

describe("QuestionPageProperties", () => {
  it("resolves knowledge labels and displays only visible students, without counting unscored records as zero", async () => {
    const onEdit = vi.fn();
    render(<QuestionPageProperties teacherId="teacher" question={{
      id: "question", chapterIds: ["chapter"], knowledgePointIds: ["point"], thoughtMethodIds: ["method"],
    } as Question} students={[
      { id: "alice", name: "学生甲" }, { id: "bob", name: "学生乙" }, { id: "never", name: "学生丙" },
    ] as Student[]} onEdit={onEdit} />);
    expect(await screen.findByText("函数章节")).toBeInTheDocument();
    expect(screen.getByText("单调性")).toBeInTheDocument();
    expect(screen.getByText("数形结合")).toBeInTheDocument();
    expect(await screen.findByText("已做 2 人 · 得分率 50%")).toBeInTheDocument();
    expect(screen.getByText("学生甲")).toBeInTheDocument();
    expect(screen.getByText("学生乙")).toBeInTheDocument();
    expect(screen.getByText("已做（未评分）")).toBeInTheDocument();
    expect(screen.queryByText("学生丙")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "编辑知识标签" }));
    expect(onEdit).toHaveBeenCalledOnce();
  });
});
