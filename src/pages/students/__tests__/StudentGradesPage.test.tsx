import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gradeService } from "@/services/grade";
import { useAuthStore } from "@/stores/auth";
import type { Teacher } from "@/types";
import { settingsService } from "@/services/settings";
import type { GradeQueryData, GradeQueryExam } from "@/types";
import StudentGradesPage from "../StudentGradesPage";

vi.mock("@/services/settings", () => ({
  settingsService: { listClassTypes: vi.fn().mockResolvedValue([]) },
}));

vi.mock("@/services/grade", () => ({
  gradeService: {
    getQueryData: vi.fn(),
  },
}));

const exam: GradeQueryExam = {
  id: "exam-1",
  cohortKey: "grad-2028",
  cohortLabel: "2028届高一",
  name: "期中考试",
  examDate: "2026-11-10",
  subjects: ["数学", "化学"],
  subjectAverages: { 数学: 110, 化学: 82 },
  classSummaries: [
    {
      classId: "class-1",
      className: "高一(1)班",
      studentCount: 1,
      subjectAverages: { 数学: 120, 化学: 78 },
      rawTotalAverage: 198,
      assignedTotalAverage: 198,
    },
    {
      classId: "class-2",
      className: "高一(2)班",
      studentCount: 1,
      subjectAverages: { 数学: 100, 化学: 86 },
      rawTotalAverage: 186,
      assignedTotalAverage: 186,
    },
  ],
  records: [
    {
      id: "record-1",
      studentId: "student-1",
      studentName: "张同学",
      studentNo: "202801",
      classId: "class-1",
      className: "高一(1)班",
      scores: { 数学: 120, 化学: 78 },
      assignedScores: { 数学: 120, 化学: 78 },
      rawTotal: 198,
      assignedTotal: 198,
      gradeRank: 3,
      classRank: 1,
      subjectRanks: { 数学: 2, 化学: 1 },
      subjectRankScopes: { 数学: "cohort", 化学: "class" },
    },
  ],
  createdAt: "2026-11-10T08:00:00.000Z",
};

function queryData(scope: GradeQueryData["scope"]): GradeQueryData {
  const homeroom = scope === "homeroom";
  return {
    scope,
    scopeLabel: homeroom ? "班主任班级" : "任教班级",
    subject: "数学",
    roles: homeroom ? ["teacher", "headTeacher"] : ["teacher"],
    teachingClassIds: ["class-1"],
    homeroomClassIds: homeroom ? ["class-1"] : [],
    fullClassIds: homeroom ? ["class-1"] : [],
    grades: ["高一"],
    classes: [
      { id: "class-1", name: "高一(1)班", grade: "高一", cohortKey: "grad-2028", access: homeroom ? "all" : "subject" },
      { id: "class-2", name: "高一(2)班", grade: "高一", cohortKey: "grad-2028", access: "aggregate" },
    ],
    exams: [{ ...exam, subjects: homeroom ? [...exam.subjects] : ["数学"] }],
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/my-students/grades"]}>
      <StudentGradesPage />
    </MemoryRouter>,
  );
}

describe("StudentGradesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ teacher: { id: "teacher-1", schoolId: "school-1" } as Teacher, loading: false, error: null });
  });

  it("renders a read-only score query without legacy management actions", async () => {
    vi.mocked(gradeService.getQueryData).mockResolvedValue(queryData("teacher"));
    renderPage();

    expect(await screen.findByRole("heading", { name: "成绩查询" })).toBeInTheDocument();
    expect(screen.getAllByText("成绩查询").length).toBeGreaterThan(1);
    expect(screen.getByText("班级学科对比")).toBeInTheDocument();
    expect(screen.getByText("学生名次趋势")).toBeInTheDocument();
    expect(screen.queryByText("导入成绩")).not.toBeInTheDocument();
    expect(screen.queryByText("导出成绩")).not.toBeInTheDocument();
    expect(screen.queryByText("统计设置")).not.toBeInTheDocument();
    expect(screen.queryByText("删除记录")).not.toBeInTheDocument();
  });

  it("shows the shared searchable class roster without exposing aggregate-only students", async () => {
    const withAggregate = queryData("teacher");
    withAggregate.exams[0].records.push({
      ...withAggregate.exams[0].records[0],
      id: "record-hidden", studentId: "student-hidden", studentName: "不可见学生",
      studentNo: "hidden", classId: "class-2", className: "高一(2)班",
    });
    withAggregate.classes[0] = { ...withAggregate.classes[0], gradYear: 2029, classTypeId: "type-1" };
    vi.mocked(gradeService.getQueryData).mockResolvedValue(withAggregate);
    vi.mocked(settingsService.listClassTypes).mockResolvedValue([{ id: "type-1", schoolId: "school-1", name: "实验班", color: "#123456", sortOrder: 1, enabled: true, createdAt: "2026-01-01" }]);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "年级：高一" }));
    expect(await screen.findByText("2029届 · 高一 · 实验班")).toBeInTheDocument();
    expect(screen.queryByText("不可见学生")).not.toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "搜索学生" }), "张同学");
    expect(await screen.findByRole("button", { name: "张同学" })).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "搜索学生" }), "不可见");
    expect(screen.getByText("没有找到匹配的学生")).toBeInTheDocument();
  });

  it("collapses grades and classes only in the grade-query roster, expanding matches while searching", async () => {
    const data = queryData("teacher");
    data.classes.push({ ...data.classes[0], id: "class-3", name: "高二(1)班", grade: "高二", access: "subject" });
    data.exams[0].records.push({ ...data.exams[0].records[0], id: "record-3", studentId: "student-3", studentName: "王同学", studentNo: "202802", classId: "class-3", className: "高二(1)班" });
    vi.mocked(gradeService.getQueryData).mockResolvedValue(data);
    const user = userEvent.setup();
    renderPage();

    const grade = await screen.findByRole("button", { name: "年级：高一" });
    expect(grade).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "年级：高二" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("button", { name: "张同学" })).not.toBeInTheDocument();
    await user.click(grade);
    expect(grade).toHaveAttribute("aria-expanded", "false");
    await user.click(grade);
    const classButton = screen.getByRole("button", { name: "高一(1)班" });
    expect(classButton).toHaveAttribute("aria-expanded", "false");
    await user.click(classButton);
    expect(screen.getByRole("button", { name: "张同学" })).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "搜索学生" }), "王同学");
    expect(await screen.findByRole("button", { name: "王同学" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "年级：高二" })).toHaveAttribute("aria-expanded", "true");
    await user.clear(screen.getByRole("textbox", { name: "搜索学生" }));
    expect(screen.getByRole("button", { name: "年级：高二" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("button", { name: "王同学" })).not.toBeInTheDocument();
  });

  it("labels non-unified subject rankings as class-only", async () => {
    vi.mocked(gradeService.getQueryData).mockResolvedValue(queryData("homeroom"));
    renderPage();

    await userEvent.click(await screen.findByRole("button", { name: /学生名次趋势/ }));

    expect(await screen.findByText("化学 · 班内第 1")).toBeInTheDocument();
    expect(screen.getByText("数学 · 年级第 2")).toBeInTheDocument();
  });

  it("shows full-subject analysis for a homeroom teacher", async () => {
    vi.mocked(gradeService.getQueryData).mockResolvedValue(queryData("homeroom"));
    renderPage();

    const tab = await screen.findByRole("button", { name: /班级全科分析/ });
    await userEvent.click(tab);

    await waitFor(() => {
      expect(screen.getByText("班级各学科整体情况")).toBeInTheDocument();
      expect(screen.getByText("学生薄弱学科")).toBeInTheDocument();
    });
  });
});
