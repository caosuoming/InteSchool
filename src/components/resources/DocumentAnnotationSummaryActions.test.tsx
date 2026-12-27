import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DocumentAnnotationSummaryActions } from "./DocumentAnnotationSummaryActions";
import { questionService } from "@/services/question";
import { lectureService } from "@/services/lecture";
import { examPaperService } from "@/services/examPaper";
import { knowledgeService } from "@/services/knowledge";
import type { ExamPaper, Lecture, Question, TreeNode } from "@/types";

vi.mock("@/services/question", () => ({ questionService: { getQuestion: vi.fn(), updateQuestion: vi.fn() } }));
vi.mock("@/services/lecture", () => ({ lectureService: { getLecture: vi.fn(), getAnnotationSummary: vi.fn() } }));
vi.mock("@/services/examPaper", () => ({ examPaperService: { getPaper: vi.fn(), getAnnotationSummary: vi.fn() } }));
vi.mock("@/services/knowledge", () => ({ knowledgeService: { getChapterTree: vi.fn(), getKnowledgeTree: vi.fn(), getMethodTree: vi.fn() } }));
vi.mock("@/stores/ui", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const summary = { totalQuestions: 2, missingChapterCount: 1, missingKnowledgePointCount: 1, missingThoughtMethodCount: 1 };
const complete = { id: "q1", chapterIds: ["old"], knowledgePointIds: ["old"], thoughtMethodIds: ["old"] } as Question;
const missing = { id: "q2", chapterIds: [], knowledgePointIds: [], thoughtMethodIds: [] } as unknown as Question;
const paper = { id: "paper", annotationSummary: summary, questions: [
  { id: "p1", questionId: "q1", type: "single", stem: "1" }, { id: "p2", questionId: "q2", type: "single", stem: "2" },
] } as ExamPaper;
const lecture = { id: "lecture", annotationSummary: summary, sections: [
  { id: "section", type: "chapter", children: [
    { id: "l1", type: "question", questionId: "q1", children: [] },
    { id: "l2", type: "question", questionId: "q2", customLabel: "例2", children: [] },
  ] },
] } as unknown as Lecture;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(questionService.getQuestion).mockImplementation(async (id) => id === "q1" ? complete : missing);
  vi.mocked(questionService.updateQuestion).mockImplementation(async (_, patch) => ({ ...missing, ...patch }));
  vi.mocked(examPaperService.getPaper).mockResolvedValue(paper);
  vi.mocked(lectureService.getLecture).mockResolvedValue(lecture);
  vi.mocked(lectureService.getAnnotationSummary).mockResolvedValue(summary);
  vi.mocked(examPaperService.getAnnotationSummary).mockResolvedValue(summary);
  for (const [load, type] of [[knowledgeService.getChapterTree, "chapter"], [knowledgeService.getKnowledgeTree, "knowledge"], [knowledgeService.getMethodTree, "method"]] as const) {
    vi.mocked(load).mockResolvedValue({ id: "root", name: "目录", type, count: 0, children: [{ id: "new", name: "新属性", type, count: 0, children: [] }] } as TreeNode);
  }
});

describe("document list annotation actions", () => {
  it.each([
    ["无章节课 1 题", "确认修改", "chapterIds", knowledgeService.getChapterTree],
    ["无知识点 1 题", "确认新增", "knowledgePointIds", knowledgeService.getKnowledgeTree],
    ["无思想方法 1 题", "确认新增", "thoughtMethodIds", knowledgeService.getMethodTree],
  ] as const)("opens %s and updates only missing paper questions", async (label, confirm, field, loadTree) => {
    const onUpdated = vi.fn();
    render(<DocumentAnnotationSummaryActions resource={paper} kind="examPaper" schoolId="school" onUpdated={onUpdated} />);
    expect(examPaperService.getPaper).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: label }));
    expect(await screen.findByRole("checkbox", { name: "第 2 题" })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "第 1 题" })).not.toBeInTheDocument();
    const node = await screen.findByText("新属性");
    expect(loadTree).toHaveBeenCalledWith("school", false);
    fireEvent.click(node.parentElement!.querySelector("button")!);
    fireEvent.click(screen.getByRole("button", { name: confirm }));
    await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(1));
    expect(questionService.updateQuestion).toHaveBeenCalledExactlyOnceWith("q2", { [field]: ["new"] });
  });

  it("uses nested lecture questions and preserves custom labels", async () => {
    render(<DocumentAnnotationSummaryActions resource={lecture} kind="lecture" schoolId="school" onUpdated={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "无章节课 1 题" }));
    expect(await screen.findByRole("checkbox", { name: "例2" })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "第 1 题" })).not.toBeInTheDocument();
  });
});
