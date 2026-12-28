import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StudentHomeworkRecordPage } from "@/pages/students/StudentHomeworkRecordPage";
import { classService } from "@/services/class";
import { settingsService } from "@/services/settings";
import { homeworkRecordService } from "@/services/homeworkRecord";
import { classroomHomeworkService } from "@/services/classroomHomework";
import { studentInteractionService } from "@/services/studentInteraction";
import { knowledgeService } from "@/services/knowledge";
import { useAuthStore } from "@/stores/auth";
import type { KnowledgePoint, SchoolClass, Student, Teacher, TreeNode } from "@/types";

vi.mock("@/services/class", () => ({
  classService: {
    listMyStudents: vi.fn(),
    listMyClasses: vi.fn(),
  },
}));

vi.mock("@/services/homeworkRecord", () => ({
  homeworkRecordService: {
    listPinnedKnowledgePointIds: vi.fn(),
    setPinnedKnowledgePointIds: vi.fn(),
    listByStudent: vi.fn(),
    getAttitudeByStudent: vi.fn(),
    getClassOverview: vi.fn(),
    listClassOverviews: vi.fn(),
    saveClassOverview: vi.fn(),
    setAttitudeKeywords: vi.fn(),
    setEvaluation: vi.fn(),
    setRecord: vi.fn(),
  },
}));

vi.mock("@/services/classroomHomework", () => ({
  classroomHomeworkService: {
    listHomeworks: vi.fn(),
  },
}));

vi.mock("@/services/settings", () => ({
  settingsService: { listClassTypes: vi.fn() },
}));

vi.mock("@/services/studentInteraction", () => ({
  studentInteractionService: {
    listByTeacher: vi.fn(),
    getHomeworkFollowHighlightEnabled: vi.fn(),
    setHomeworkFollowHighlightEnabled: vi.fn(),
    listFollowedStudentIds: vi.fn(),
    setStudentFollowed: vi.fn(),
    listIgnoredStudentIds: vi.fn(),
    setStudentIgnored: vi.fn(),
  },
}));

vi.mock("@/services/knowledge", () => ({
  knowledgeService: {
    getKnowledgeTree: vi.fn(),
    listKnowledgePoints: vi.fn(),
  },
}));

vi.mock("@/stores/ui", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const teacher = {
  id: "teacher-1",
  schoolId: "school-1",
} as Teacher;

const classes: SchoolClass[] = [{
  id: "class-1",
  type: "school",
  schoolId: "school-1",
  name: "高一（1）班",
  grade: "高一",
  studentCount: 1,
  createdBy: "admin-1",
  createdAt: "2026-08-01T00:00:00.000Z",
}];

const students: Student[] = [{
  id: "student-1",
  name: "甲同学",
  studentNo: "001",
  classId: "class-1",
  schoolId: "school-1",
  grade: "高一",
  status: "active",
}];

const knowledgePoints: KnowledgePoint[] = [{
  id: "kp-root",
  schoolId: "personal-directory:teacher-1",
  teacherId: "teacher-1",
  parentId: null,
  name: "函数",
  order: 1,
  level: 0,
}, {
  id: "kp-child",
  schoolId: "personal-directory:teacher-1",
  teacherId: "teacher-1",
  parentId: "kp-root",
  name: "单调区间",
  order: 1,
  level: 1,
}];

const knowledgeTree: TreeNode = {
  id: "root",
  name: "全部知识点",
  type: "knowledge",
  count: 0,
  children: [{
    id: "kp-root",
    name: "函数",
    type: "knowledge",
    count: 0,
    children: [{
      id: "kp-child",
      name: "单调区间",
      type: "knowledge",
      count: 0,
      children: [],
    }],
  }],
};

describe("StudentHomeworkRecordPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ teacher, loading: false, error: null });
    vi.mocked(classService.listMyStudents).mockResolvedValue(students);
    vi.mocked(classService.listMyClasses).mockResolvedValue(classes);
    vi.mocked(settingsService.listClassTypes).mockResolvedValue([]);
    vi.mocked(studentInteractionService.listByTeacher).mockResolvedValue([]);
    vi.mocked(studentInteractionService.getHomeworkFollowHighlightEnabled).mockResolvedValue(true);
    vi.mocked(studentInteractionService.setHomeworkFollowHighlightEnabled).mockResolvedValue();
    vi.mocked(studentInteractionService.listFollowedStudentIds).mockResolvedValue([]);
    vi.mocked(studentInteractionService.setStudentFollowed).mockResolvedValue(undefined);
    vi.mocked(studentInteractionService.listIgnoredStudentIds).mockResolvedValue([]);
    vi.mocked(studentInteractionService.setStudentIgnored).mockResolvedValue(undefined);
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue(knowledgeTree);
    vi.mocked(knowledgeService.listKnowledgePoints).mockResolvedValue(knowledgePoints);
    vi.mocked(homeworkRecordService.listPinnedKnowledgePointIds).mockResolvedValue(["kp-child"]);
    vi.mocked(homeworkRecordService.getClassOverview).mockResolvedValue(null);
    vi.mocked(homeworkRecordService.listClassOverviews).mockResolvedValue([]);
    vi.mocked(classroomHomeworkService.listHomeworks).mockResolvedValue([]);
    vi.mocked(homeworkRecordService.saveClassOverview).mockImplementation(async (input) => ({
      id: "overview-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      classId: input.classId,
      homeworkDate: input.homeworkDate,
      summary: input.summary ?? "",
      studentIds: students.map((student) => student.id),
      submittedStudentIds: input.submittedStudentIds ?? [],
      absentStudentIds: input.absentStudentIds ?? [],
      attendanceTaken: input.attendanceTaken ?? false,
      createdAt: "2026-09-05T08:00:00.000Z",
      updatedAt: "2026-09-05T08:01:00.000Z",
    }));
    vi.mocked(homeworkRecordService.listByStudent).mockResolvedValue([{
      id: "record-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      studentId: "student-1",
      knowledgePointId: "kp-child",
      status: "done",
      createdAt: "2026-09-05T08:00:00.000Z",
      updatedAt: "2026-09-05T08:00:00.000Z",
    }]);
    vi.mocked(homeworkRecordService.getAttitudeByStudent).mockResolvedValue({
      id: "attitude-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      studentId: "student-1",
      keywords: ["按时完成"],
      evaluation: "注意订正错题",
      createdAt: "2026-09-05T08:00:00.000Z",
      updatedAt: "2026-09-05T08:00:00.000Z",
    });
    vi.mocked(homeworkRecordService.setAttitudeKeywords).mockImplementation(async (input) => input.keywords.length > 0 ? ({
      id: "attitude-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      studentId: input.studentId,
      homeworkDate: input.homeworkDate,
      keywords: input.keywords,
      createdAt: "2026-09-05T08:00:00.000Z",
      updatedAt: "2026-09-05T08:01:00.000Z",
    }) : null);
    vi.mocked(homeworkRecordService.setEvaluation).mockImplementation(async (input) => ({
      id: "attitude-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      studentId: input.studentId,
      homeworkDate: input.homeworkDate,
      keywords: ["按时完成"],
      evaluation: input.evaluation || undefined,
      createdAt: "2026-09-05T08:00:00.000Z",
      updatedAt: "2026-09-05T08:01:00.000Z",
    }));
    vi.mocked(homeworkRecordService.setRecord).mockImplementation(async (input) => ({
      id: "record-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      studentId: input.studentId,
      knowledgePointId: input.knowledgePointId,
      status: input.status || "done",
      createdAt: "2026-09-05T08:00:00.000Z",
      updatedAt: "2026-09-05T08:01:00.000Z",
    }));
    vi.mocked(homeworkRecordService.setPinnedKnowledgePointIds).mockImplementation(async (ids) => ids);
  });

  it("keeps the homework pane sticky while the desktop student list can extend with the page", async () => {
    render(<StudentHomeworkRecordPage />);

    await screen.findByPlaceholderText("搜索学生...");
    const stickyPane = document.querySelector('[class~="lg:sticky"]');
    const desktopStudentList = document.querySelector('[class~="lg:overflow-visible"]');

    expect(stickyPane).toHaveClass("lg:sticky", "lg:top-6", "lg:h-[calc(100vh-1.5rem)]", "lg:self-start");
    expect(desktopStudentList).toBeInTheDocument();
  });

  it("uses the same collapsed, followable student roster as student interactions", async () => {
    const user = userEvent.setup();
    render(<StudentHomeworkRecordPage />);

    const groupToggle = await screen.findByRole("button", { name: /高一（1）班/ });
    expect(groupToggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: /^甲同学$/ })).not.toBeInTheDocument();

    await user.click(groupToggle);
    expect(screen.getByRole("button", { name: /^甲同学$/ })).toBeInTheDocument();
    expect(screen.getByText("未互动")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "关注甲同学" }));
    await waitFor(() => {
      expect(studentInteractionService.setStudentFollowed).toHaveBeenCalledWith("student-1", true);
    });
    expect(screen.getByRole("button", { name: "取消关注甲同学" })).toBeInTheDocument();
  });

  it("supports the ignored-student marker in the shared roster", async () => {
    const user = userEvent.setup();
    vi.mocked(studentInteractionService.listIgnoredStudentIds).mockResolvedValue(["student-1"]);
    render(<StudentHomeworkRecordPage />);

    const groupToggle = await screen.findByRole("button", { name: /高一（1）班/ });
    await user.click(groupToggle);
    expect(screen.getByRole("button", { name: "取消不关注甲同学" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "取消不关注甲同学" }));
    await waitFor(() => {
      expect(studentInteractionService.setStudentIgnored).toHaveBeenCalledWith("student-1", false);
    });
  });

  it("passes the existing follow state to the class homework roll call", async () => {
    vi.mocked(studentInteractionService.listFollowedStudentIds).mockResolvedValue(["student-1"]);
    const user = userEvent.setup();
    render(<StudentHomeworkRecordPage />);
    await user.click(await screen.findByRole("button", { name: /高一（1）班/ }));
    expect(await screen.findByRole("img", { name: "甲同学已关注" })).toHaveClass("fill-red-600");
  });

  it("shows the class homework overview and saves attendance for the whole class", async () => {
    const user = userEvent.setup();
    render(<StudentHomeworkRecordPage />);

    const groupToggle = await screen.findByRole("button", { name: /高一（1）班/ });
    await user.click(groupToggle);

    expect(await screen.findByText("高一（1）班 · 作业情况总览")).toBeInTheDocument();
    expect(screen.getByText("当天作业内容")).toBeInTheDocument();
    expect(screen.getByText("作业点名")).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "甲同学已交作业" }));
    expect(screen.queryByRole("button", { name: "保存作业点名" })).not.toBeInTheDocument();

    await waitFor(() => {
      expect(homeworkRecordService.saveClassOverview).toHaveBeenCalledWith(expect.objectContaining({
        classId: "class-1",
        submittedStudentIds: ["student-1"],
        absentStudentIds: [],
        attendanceTaken: true,
      }));
    });
  });

  it("loads a pinned knowledge point for the selected student and saves status changes", async () => {
    const user = userEvent.setup();
    render(<StudentHomeworkRecordPage />);

    expect(await screen.findByText("单调区间")).toBeInTheDocument();
    expect(screen.getByText(/当前学生：甲同学/)).toBeInTheDocument();

    const done = screen.getByRole("button", { name: "已做" });
    await waitFor(() => {
      expect(done).toHaveAttribute("aria-pressed", "true");
    });
    expect(done).toHaveClass("ring-2");

    const partial = screen.getByRole("button", { name: "半对" });
    await user.click(partial);

    await waitFor(() => {
      expect(homeworkRecordService.setRecord).toHaveBeenCalledWith({
        studentId: "student-1",
        knowledgePointId: "kp-child",
        status: "partial",
      });
    });
    expect(partial).toHaveAttribute("aria-pressed", "true");
  });

  it("loads and persists student homework-attitude keywords for the selected homework date", async () => {
    const user = userEvent.setup();
    render(<StudentHomeworkRecordPage />);

    expect(await screen.findByText("作业态度")).toBeInTheDocument();
    const homeworkDate = screen.getByLabelText("作业日期");
    fireEvent.change(homeworkDate, { target: { value: "2026-09-06" } });
    await waitFor(() => {
      expect(homeworkRecordService.getAttitudeByStudent).toHaveBeenCalledWith("student-1", "2026-09-06");
    });
    const onTime = await screen.findByRole("button", { name: "按时完成" });
    await waitFor(() => {
      expect(onTime).toHaveAttribute("aria-pressed", "true");
    });
    expect(onTime).toHaveClass("ring-2");

    const careless = screen.getByRole("button", { name: "粗心" });
    await user.click(careless);

    await waitFor(() => {
      expect(homeworkRecordService.setAttitudeKeywords).toHaveBeenCalledWith({
        studentId: "student-1",
        homeworkDate: "2026-09-06",
        keywords: ["按时完成", "粗心"],
      });
    });
    expect(careless).toHaveAttribute("aria-pressed", "true");
    expect(careless).toHaveClass("ring-2");

    const evaluation = screen.getByRole("textbox", { name: "作业评价" });
    expect(evaluation).toHaveValue("注意订正错题");
    await user.clear(evaluation);
    await user.type(evaluation, "步骤清晰，继续保持");
    await user.click(screen.getByRole("button", { name: "保存评价" }));

    await waitFor(() => {
      expect(homeworkRecordService.setEvaluation).toHaveBeenCalledWith({
        studentId: "student-1",
        homeworkDate: "2026-09-06",
        evaluation: "步骤清晰，继续保持",
      });
    });
  });

  it("opens the knowledge directory picker and persists the pinned selection", async () => {
    const user = userEvent.setup();
    render(<StudentHomeworkRecordPage />);

    await screen.findByText("单调区间");
    await user.click(screen.getByRole("button", { name: /固定知识点/ }));
    expect(screen.getByText("知识点目录")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "保存固定" }));
    await waitFor(() => {
      expect(homeworkRecordService.setPinnedKnowledgePointIds).toHaveBeenCalledWith(["kp-child"]);
    });
  });
});
