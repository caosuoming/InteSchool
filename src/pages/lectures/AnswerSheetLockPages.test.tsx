import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ExamPaper, Lecture } from "@/types";
import ExamPaperAnswerSheetPage from "@/pages/exam-papers/ExamPaperAnswerSheetPage";
import LectureAnswerSheetPage from "./LectureAnswerSheetPage";

const mocks = vi.hoisted(() => ({
  getPaper: vi.fn(),
  markAnswerSheetCreated: vi.fn(),
  markAnswerSheetExported: vi.fn(),
  getAnswerSheetSnapshot: vi.fn(),
  revokeAnswerSheetDownload: vi.fn(),
  revokeAnswerSheetScan: vi.fn(),
  getLecture: vi.fn(),
  lectureMarkAnswerSheetCreated: vi.fn(),
  lectureMarkAnswerSheetExported: vi.fn(),
  lectureGetAnswerSheetSnapshot: vi.fn(),
  lectureRevokeDownload: vi.fn(),
  lectureRevokeScan: vi.fn(),
  getQuestion: vi.fn(),
  composer: vi.fn(),
}));

vi.mock("@/services/examPaper", () => ({
  examPaperService: {
    getPaper: mocks.getPaper,
    markAnswerSheetCreated: mocks.markAnswerSheetCreated,
    markAnswerSheetExported: mocks.markAnswerSheetExported,
    getAnswerSheetSnapshot: mocks.getAnswerSheetSnapshot,
    revokeAnswerSheetDownload: mocks.revokeAnswerSheetDownload,
    revokeAnswerSheetScan: mocks.revokeAnswerSheetScan,
  },
}));
vi.mock("@/services/lecture", () => ({
  lectureService: {
    getLecture: mocks.getLecture,
    markAnswerSheetCreated: mocks.lectureMarkAnswerSheetCreated,
    markAnswerSheetExported: mocks.lectureMarkAnswerSheetExported,
    getAnswerSheetSnapshot: mocks.lectureGetAnswerSheetSnapshot,
    revokeAnswerSheetDownload: mocks.lectureRevokeDownload,
    revokeAnswerSheetScan: mocks.lectureRevokeScan,
  },
}));
vi.mock("@/services/question", () => ({ questionService: { getQuestion: mocks.getQuestion } }));
vi.mock("@/components/answer-sheet/AnswerSheetComposer", () => ({
  AnswerSheetComposer: (props: Record<string, unknown>) => {
    mocks.composer(props);
    return (
      <div>
        <span data-testid="locked">{String(Boolean(props.locked))}</span>
        <span data-testid="locked-reason">{String(props.lockedReason || "")}</span>
        <button type="button" onClick={() => void (props.onRevokeDownload as () => Promise<void>)?.()}>撤销下载</button>
        <button type="button" onClick={() => void (props.onRevokeScan as () => Promise<void>)?.()}>撤销扫描</button>
        <button type="button" onClick={() => void (props.onExport as (settings: unknown) => Promise<void>)?.({})}>导出</button>
      </div>
    );
  },
}));
vi.mock("@/lib/navigation", () => ({ openPage: vi.fn() }));
vi.mock("@/stores/ui", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

function renderPaperPage() {
  return render(
    <MemoryRouter initialEntries={["/exam-papers/paper-1/answer-sheet"]}>
      <Routes>
        <Route path="/exam-papers/:id/answer-sheet" element={<ExamPaperAnswerSheetPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function renderLecturePage() {
  return render(
    <MemoryRouter initialEntries={["/lectures/lecture-1/answer-sheet"]}>
      <Routes>
        <Route path="/lectures/:id/answer-sheet" element={<LectureAnswerSheetPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function paper(overrides: Partial<ExamPaper> = {}): ExamPaper {
  return {
    id: "paper-1", teacherId: "teacher-1", schoolId: "school-1", chapterIds: [], knowledgePointIds: [],
    totalScore: 5, status: "draft", createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
    title: "数学试卷", grade: "高一", schoolYear: "2026", duration: 90, hasAnswerSheet: true,
    questions: [{ id: "item-1", type: "single", stem: "题干", score: 5 }],
    ...overrides,
  } as ExamPaper;
}

function lecture(overrides: Partial<Lecture> = {}): Lecture {
  return {
    id: "lecture-1", teacherId: "teacher-1", schoolId: "school-1", chapterIds: [], knowledgePointIds: [],
    classIds: [], studentIds: [], status: "draft", version: 1,
    createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
    title: "数学讲义", grade: "高一", schoolYear: "2026", hasAnswerSheet: true, sections: [],
    ...overrides,
  } as Lecture;
}

describe("答题卡页面的锁定与撤销", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAnswerSheetSnapshot.mockResolvedValue(null);
    mocks.lectureGetAnswerSheetSnapshot.mockResolvedValue(null);
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  it("试卷下载后锁定版面并给出中文原因", async () => {
    mocks.getPaper.mockResolvedValue(paper({ answerSheetExportedAt: "2026-11-02T00:00:00.000Z" }));
    renderPaperPage();
    expect(await screen.findByTestId("locked")).toHaveTextContent("true");
    expect(screen.getByTestId("locked-reason")).toHaveTextContent("答题卡已下载，不能调整答题卡版面；请先撤销下载");
  });

  it("试卷扫描后锁定版面", async () => {
    mocks.getPaper.mockResolvedValue(paper({ answerSheetScannedAt: "2026-11-02T00:00:00.000Z" }));
    renderPaperPage();
    expect(await screen.findByTestId("locked")).toHaveTextContent("true");
    expect(screen.getByTestId("locked-reason")).toHaveTextContent("答题卡已扫描，不能调整答题卡版面；请先撤销扫描");
  });

  it("未下载未扫描的试卷不锁定", async () => {
    mocks.getPaper.mockResolvedValue(paper());
    renderPaperPage();
    expect(await screen.findByTestId("locked")).toHaveTextContent("false");
  });

  it("试卷撤销下载与撤销扫描调用对应服务", async () => {
    mocks.getPaper.mockResolvedValue(paper({
      answerSheetExportedAt: "2026-11-02T00:00:00.000Z",
      answerSheetScannedAt: "2026-11-02T00:00:00.000Z",
    }));
    mocks.revokeAnswerSheetDownload.mockResolvedValue(paper());
    mocks.revokeAnswerSheetScan.mockResolvedValue(paper());
    renderPaperPage();
    await screen.findByTestId("locked");
    screen.getByRole("button", { name: "撤销下载" }).click();
    await waitFor(() => expect(mocks.revokeAnswerSheetDownload).toHaveBeenCalledWith("paper-1"));
    screen.getByRole("button", { name: "撤销扫描" }).click();
    await waitFor(() => expect(mocks.revokeAnswerSheetScan).toHaveBeenCalledWith("paper-1"));
  });

  it("试卷导出时调用下载固化接口", async () => {
    mocks.getPaper.mockResolvedValue(paper());
    mocks.markAnswerSheetExported.mockResolvedValue(paper({ answerSheetExportedAt: "2026-11-02T00:00:00.000Z" }));
    renderPaperPage();
    await screen.findByTestId("locked");
    screen.getByRole("button", { name: "导出" }).click();
    await waitFor(() => expect(mocks.markAnswerSheetExported).toHaveBeenCalledWith("paper-1", {}, undefined, undefined));
    expect(await screen.findByTestId("locked")).toHaveTextContent("true");
  });

  it("讲义下载后锁定版面并可撤销", async () => {
    mocks.getLecture.mockResolvedValue(lecture({ answerSheetExportedAt: "2026-11-02T00:00:00.000Z" }));
    mocks.lectureRevokeDownload.mockResolvedValue(lecture());
    renderLecturePage();
    expect(await screen.findByTestId("locked")).toHaveTextContent("true");
    expect(screen.getByTestId("locked-reason")).toHaveTextContent("答题卡已下载，不能调整答题卡版面");
    screen.getByRole("button", { name: "撤销下载" }).click();
    await waitFor(() => expect(mocks.lectureRevokeDownload).toHaveBeenCalledWith("lecture-1"));
  });

  it("讲义扫描后锁定版面并可撤销扫描", async () => {
    mocks.getLecture.mockResolvedValue(lecture({ answerSheetScannedAt: "2026-11-02T00:00:00.000Z" }));
    mocks.lectureRevokeScan.mockResolvedValue(lecture());
    renderLecturePage();
    expect(await screen.findByTestId("locked")).toHaveTextContent("true");
    screen.getByRole("button", { name: "撤销扫描" }).click();
    await waitFor(() => expect(mocks.lectureRevokeScan).toHaveBeenCalledWith("lecture-1"));
  });

  it("讲义导出时调用下载固化接口", async () => {
    mocks.getLecture.mockResolvedValue(lecture());
    mocks.lectureMarkAnswerSheetExported.mockResolvedValue(lecture({ answerSheetExportedAt: "2026-11-02T00:00:00.000Z" }));
    renderLecturePage();
    await screen.findByTestId("locked");
    screen.getByRole("button", { name: "导出" }).click();
    await waitFor(() => expect(mocks.lectureMarkAnswerSheetExported).toHaveBeenCalledWith("lecture-1", {}, undefined, undefined));
    expect(await screen.findByTestId("locked")).toHaveTextContent("true");
  });

  it("取消确认时不会调用撤销", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    mocks.getPaper.mockResolvedValue(paper({ answerSheetExportedAt: "2026-11-02T00:00:00.000Z" }));
    renderPaperPage();
    await screen.findByTestId("locked");
    screen.getByRole("button", { name: "撤销下载" }).click();
    await waitFor(() => expect(window.confirm).toHaveBeenCalled());
    expect(mocks.revokeAnswerSheetDownload).not.toHaveBeenCalled();
  });
});
