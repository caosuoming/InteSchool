import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import userEvent from "@testing-library/user-event";
import { dashboardTodoService } from "@/services/dashboardTodo";
import { aiService } from "@/services/ai";
import DashboardPage from "./DashboardPage";
import { lessonCoursewareService } from "@/services/lessonCourseware";
import { examPaperService } from "@/services/examPaper";
import { scannerService } from "@/services/scanner";
import { dashboardService } from "@/services/dashboard";
import { prepService } from "@/services/prep";

vi.mock("@/stores/auth", () => {
  const teacher = {
    id: "teacher1", name: "测试", subject: "数学", schoolId: "school1",
    affiliations: [], roles: [], subjectGroupIds: [],
  };
  return { useAuthStore: () => ({ teacher }) };
});
vi.mock("@/hooks/useSchoolResourceOptions", () => ({ useSchoolResourceOptions: () => ({ gradeOptions: [] }) }));
vi.mock("@/lib/roster-permissions", () => ({ canManageSchoolRoster: () => false }));
vi.mock("@/services/question", () => ({ questionService: { getDashboardQuestionCounts: vi.fn(async () => ({ total: 0, weekly: 0 })) } }));
vi.mock("@/services/lecture", () => ({ lectureService: { getDashboardLectureSummary: vi.fn(async () => ({ total: 0, weekly: 0, recent: [], drafts: [] })) } }));
vi.mock("@/services/basket", () => ({ basketService: { listBaskets: vi.fn(async () => []) } }));
vi.mock("@/services/ai", () => ({ aiService: { getDashboardDocumentSummary: vi.fn(async () => ({ weekly: 0, recognized: [] })) } }));
vi.mock("@/services/class", () => ({ classService: {
  listSchoolClasses: vi.fn(async () => []), listPersonalClasses: vi.fn(async () => []),
} }));
vi.mock("@/services/share", () => ({ shareService: { listCorrectionTodos: vi.fn(async () => []) } }));
vi.mock("@/services/prep", () => ({ prepService: { listTasks: vi.fn(async () => []) }, taskTypeLabels: {}, taskStatusLabels: {} }));
vi.mock("@/services/lessonCourseware", () => ({ lessonCoursewareService: { listCoursewares: vi.fn() } }));
vi.mock("@/services/examPaper", () => ({ examPaperService: { listPapers: vi.fn() } }));
vi.mock("@/services/scanner", () => ({ scannerService: { listPages: vi.fn() } }));
vi.mock("@/services/dashboardTodo", () => ({ dashboardTodoService: { listTodoRecords: vi.fn(), setTodoStatus: vi.fn(), createManualTodo: vi.fn() } }));
vi.mock("@/services/dashboard", () => ({ dashboardService: { getSummary: vi.fn(), getPendingTodos: vi.fn() } }));
vi.mock("./ScheduledDuplicatePanel", () => ({ ScheduledDuplicatePanel: () => <div>预约定时任务</div> }));

beforeEach(() => {
  vi.mocked(dashboardService.getSummary).mockReset().mockImplementation(async () => ({
    questions: { total: 0, weekly: 0 }, lectures: { total: 0, weekly: 0, recent: [], drafts: [] },
    baskets: [], documents: await aiService.getDashboardDocumentSummary("teacher1", "now"),
    schoolClassCount: 0, personalClassCount: 0, corrections: [],
  }));
  vi.mocked(dashboardService.getPendingTodos).mockReset().mockResolvedValue({ coursewares: [], unscannedPapers: [] });
  vi.mocked(dashboardTodoService.listTodoRecords).mockReset().mockResolvedValue([]);
  vi.mocked(dashboardTodoService.setTodoStatus).mockReset();
  vi.mocked(dashboardTodoService.createManualTodo).mockReset();
  vi.mocked(aiService.getDashboardDocumentSummary).mockReset().mockResolvedValue({ weekly: 0, recognized: [] });
  vi.mocked(lessonCoursewareService.listCoursewares).mockReset().mockResolvedValue([]);
  vi.mocked(examPaperService.listPapers).mockReset().mockResolvedValue([]);
  vi.mocked(scannerService.listPages).mockReset().mockResolvedValue([]);
});

describe("DashboardPage pending work", () => {
  it("keeps the welcome header and cards visible while loading and uses at most six RPCs", async () => {
    let resolveSummary: ((value: Awaited<ReturnType<typeof dashboardService.getSummary>>) => void) | undefined;
    vi.mocked(dashboardService.getSummary).mockImplementation(() => new Promise((resolve) => { resolveSummary = resolve; }));
    render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    expect(screen.getByText("欢迎回来，测试老师")).toBeInTheDocument();
    expect(screen.getByText("题库总量")).toBeInTheDocument();
    expect(screen.getAllByText("—")).toHaveLength(4);
    expect(dashboardService.getSummary).toHaveBeenCalledTimes(1);
    resolveSummary?.({ questions: { total: 0, weekly: 0 }, lectures: { total: 0, weekly: 0, recent: [], drafts: [] },
      baskets: [], documents: { weekly: 0, recognized: [] }, schoolClassCount: 0, personalClassCount: 0, corrections: [] });
    await screen.findByText("0 项待处理");
    await waitFor(() => expect(dashboardService.getPendingTodos).toHaveBeenCalledTimes(1));
    const visibleRpcCalls = [dashboardService.getSummary, dashboardService.getPendingTodos, dashboardTodoService.listTodoRecords, prepService.listTasks]
      .reduce((sum, service) => sum + vi.mocked(service).mock.calls.length, 0);
    expect(visibleRpcCalls).toBeLessThanOrEqual(6);
  });

  it("loads and displays editable coursewares and unscanned homework, with correct count", async () => {
    vi.mocked(dashboardService.getPendingTodos).mockResolvedValue({
      coursewares: [{ id: "courseware1", title: "课件A", status: "draft", updatedAt: new Date().toISOString() }],
      unscannedPapers: [{ id: "paper1", title: "作业B", hasAnswerSheet: true, updatedAt: new Date().toISOString() }],
    });
    render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    expect(await screen.findByText("课件A")).toBeInTheDocument();
    expect(screen.getByText("作业B")).toBeInTheDocument();
    expect(screen.getByText("2 项待处理")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /课件A/ })).toHaveAttribute("href", "/my-lessons/courseware1/edit");
    expect(screen.getByRole("link", { name: /作业B/ })).toHaveAttribute("href", "/homework-exams/homework");
    expect(dashboardService.getPendingTodos).toHaveBeenCalledWith("school1");
    expect(lessonCoursewareService.listCoursewares).not.toHaveBeenCalled();
    expect(examPaperService.listPapers).not.toHaveBeenCalled();
    expect(scannerService.listPages).not.toHaveBeenCalled();
  });

  it("does not claim all tasks are done when scan lookup fails", async () => {
    vi.mocked(dashboardService.getPendingTodos).mockRejectedValue(new Error("scan unavailable"));
    render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    expect(await screen.findByText("扫描待办暂时无法加载，请刷新重试。")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("0 项待处理")).toBeInTheDocument());
    expect(screen.queryByText("暂无待办事项，一切就绪")).not.toBeInTheDocument();
  });
});

describe("DashboardPage todo status", () => {
  it("adds a personal todo with content and due date, then completes it", async () => {
    const user = userEvent.setup();
    const record = {
      id: "teacher1:manual:1", teacherId: "teacher1", type: "manual" as const,
      resourceId: "1", title: "准备材料", detail: "整理讲义", href: "",
      dueDate: "2026-12-15", status: "pending" as const, updatedAt: "2026-12-07T00:00:00Z",
    };
    vi.mocked(dashboardTodoService.createManualTodo).mockResolvedValue(record);
    vi.mocked(dashboardTodoService.setTodoStatus).mockResolvedValue({ ...record, status: "completed" });
    const view = render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    await screen.findByText("0 项待处理");
    await user.click(screen.getByRole("button", { name: "添加待办" }));
    expect(screen.getByRole("button", { name: "保存待办" })).toBeDisabled();
    await user.type(screen.getByLabelText("标题 *"), record.title);
    await user.type(screen.getByLabelText("内容"), record.detail);
    await user.type(screen.getByLabelText("截止日期"), record.dueDate);
    await user.click(screen.getByRole("button", { name: "保存待办" }));
    expect(await screen.findByText("1 项待处理")).toBeInTheDocument();
    expect(dashboardTodoService.createManualTodo).toHaveBeenCalledWith("teacher1", {
      title: record.title, detail: record.detail, dueDate: record.dueDate,
    });
    expect(screen.getByText("整理讲义")).toBeInTheDocument();
    expect(screen.getByText("截止日期：2026-12-15")).toBeInTheDocument();
    view.unmount();
    vi.mocked(dashboardTodoService.listTodoRecords).mockResolvedValue([record]);
    render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    await user.click(await screen.findByRole("button", { name: "将准备材料标记为已完成" }));
    expect(await screen.findByText("0 项待处理")).toBeInTheDocument();
    expect(screen.getByText("准备材料")).toBeInTheDocument();
    expect(screen.getByText("截止日期：2026-12-15")).toBeInTheDocument();
  });

  it("moves a pending task to completed and keeps it after reloading", async () => {
    const user = userEvent.setup();
    vi.mocked(aiService.getDashboardDocumentSummary).mockResolvedValue({ weekly: 0, recognized: [{
      id: "document1", fileName: "待处理文档.pdf",
    }] });
    const archived = {
      id: "teacher1:document:document1", teacherId: "teacher1", type: "document" as const,
      resourceId: "document1", title: "待处理文档.pdf", detail: "AI 识别完成，等待您确认入库",
      href: "/import", status: "completed" as const, updatedAt: "2026-11-07T10:00:00.000Z",
    };
    vi.mocked(dashboardTodoService.setTodoStatus).mockResolvedValue(archived);
    const view = render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    expect(await screen.findByText("待处理文档.pdf")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "将待处理文档.pdf标记为已完成" }));
    await waitFor(() => expect(dashboardTodoService.setTodoStatus).toHaveBeenCalledWith(
      "teacher1", expect.objectContaining({ type: "document", resourceId: "document1", status: "completed" }),
    ));
    expect(await screen.findByText("0 项待处理")).toBeInTheDocument();
    expect(screen.getByText("待处理文档.pdf")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "将待处理文档.pdf标记为已完成" })).not.toBeInTheDocument();
    view.unmount();

    vi.mocked(dashboardTodoService.listTodoRecords).mockResolvedValue([archived]);
    render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    expect(await screen.findByText("0 项待处理")).toBeInTheDocument();
    expect(screen.getByText("待处理文档.pdf")).toBeInTheDocument();
  });

  it("cancels a task and shows at most three archived records until expanded", async () => {
    const user = userEvent.setup();
    vi.mocked(dashboardService.getPendingTodos).mockResolvedValue({
      coursewares: [{ id: "cw1", title: "待取消课件", status: "draft", updatedAt: "2026-11-07T08:00:00.000Z" }], unscannedPapers: [],
    });
    const archived = Array.from({ length: 5 }, (_, i) => ({
      id: `teacher1:lecture:old${i}`, teacherId: "teacher1", type: "lecture" as const,
      resourceId: `old${i}`, title: `归档任务${i}`, detail: "草稿",
      href: "/lectures", status: "completed" as const, updatedAt: `2026-11-0${i + 1}T10:00:00Z`,
    }));
    vi.mocked(dashboardTodoService.listTodoRecords).mockResolvedValue(archived);
    vi.mocked(dashboardTodoService.setTodoStatus).mockImplementation(async (_teacherId, input) => ({
      ...input, id: `teacher1:${input.type}:${input.resourceId}`, teacherId: "teacher1",
      updatedAt: "2026-11-07T10:00:00Z",
    }));
    render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    expect(await screen.findByText("5 项")).toBeInTheDocument();
    expect(screen.getAllByText(/^归档任务/)).toHaveLength(3);
    await user.click(screen.getByRole("button", { name: "更多（2）" }));
    expect(screen.getAllByText(/^归档任务/)).toHaveLength(5);
    await user.click(screen.getByRole("button", { name: "收起" }));
    expect(screen.getAllByText(/^归档任务/)).toHaveLength(3);

    await user.click(screen.getByRole("button", { name: "取消待取消课件" }));
    await waitFor(() => expect(screen.getByText("0 项待处理")).toBeInTheDocument());
    expect(screen.getByText("待取消课件")).toBeInTheDocument();
    expect(screen.getByText("1 项")).toBeInTheDocument();
  });
});
