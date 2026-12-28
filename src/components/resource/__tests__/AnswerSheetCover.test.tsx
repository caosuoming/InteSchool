import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi, afterEach } from "vitest";
import AnswerSheetCover from "../AnswerSheetCover";
import { clearAnswerSheetCoverCache } from "@/lib/answer-sheet-cover-cache";
import { lectureService } from "@/services/lecture";
import { questionService } from "@/services/question";
import type { Lecture, Question } from "@/types";

vi.mock("@/components/answer-sheet/AnswerSheetComposer", () => ({ AnswerSheetComposer: () => <div data-testid="answer-sheet-preview" /> }));
vi.mock("@/services/lecture", () => ({ lectureService: { getLecture: vi.fn(), getAnswerSheetSnapshot: vi.fn() } }));
vi.mock("@/services/question", () => ({ questionService: { getQuestion: vi.fn(), getQuestionsByIds: vi.fn() } }));

const sections = Array.from({ length: 20 }, (_, index) => ({ id: `section-${index}`, type: "question" as const, title: `题目${index}`, content: "", questionId: `q-${index}`, children: [] }));
const lecture = { id: "lecture-1", title: "二十题讲义", sections, answerSheetSettings: { paperSize: "A4" } } as Lecture;
const questions = sections.map((section, index) => ({ id: section.questionId, stem: `题目${index}`, type: "single", options: ["A", "B"] }) as Question);

describe("answer sheet cover requests", () => {
  afterEach(() => { vi.clearAllMocks(); vi.useRealTimers(); clearAnswerSheetCoverCache(); });
  it("loads one lecture and one batch of questions instead of one request per question", async () => {
    Object.defineProperties(HTMLElement.prototype, {
      clientWidth: { configurable: true, get: () => 320 },
      clientHeight: { configurable: true, get: () => 180 },
    });
    vi.mocked(lectureService.getLecture).mockResolvedValue(lecture);
    vi.mocked(lectureService.getAnswerSheetSnapshot).mockResolvedValue(null);
    vi.mocked(questionService.getQuestionsByIds).mockResolvedValue(questions);
    render(<AnswerSheetCover type="lecture" id="lecture-1" />);
    expect(await screen.findByTestId("answer-sheet-preview")).toBeInTheDocument();
    expect(lectureService.getLecture).toHaveBeenCalledTimes(1);
    expect(questionService.getQuestionsByIds).toHaveBeenCalledTimes(1);
    expect(questionService.getQuestion).not.toHaveBeenCalled();
  });

  it("shows a terminal placeholder after the 15 second deadline", async () => {
    vi.useFakeTimers();
    vi.mocked(lectureService.getLecture).mockReturnValue(new Promise<Lecture>(() => {}));
    render(<AnswerSheetCover type="lecture" id="slow-lecture" />);
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(screen.getByText("暂无答题卡预览")).toBeInTheDocument();
    expect(screen.queryByText("加载答题卡…")).not.toBeInTheDocument();
  });
});
