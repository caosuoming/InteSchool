import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { GradeClassAverageTable } from "@/pages/students/GradeClassAverageTable";
import type {
  GradeExam,
  GradeImportContext,
  GradeStatisticsTemplate,
} from "@/types";

const template: GradeStatisticsTemplate = {
  id: "class-average",
  kind: "classAverage",
  name: "班级平均分表",
  enabled: true,
  scoreMode: "assigned",
  subjects: ["数学", "化学"],
};

const exam: GradeExam = {
  id: "exam-1",
  schoolId: "school-1",
  teacherId: "teacher-1",
  cohortKey: "grad-2026",
  cohortLabel: "2026届高三",
  name: "期末考试",
  examDate: "2026-01-27",
  sourceFileName: "scores.xlsx",
  sourceSheetName: "成绩",
  subjects: ["数学", "化学"],
  records: [
    {
      id: "record-1",
      studentId: "student-1",
      studentName: "甲",
      studentNo: "001",
      classId: "class-1",
      className: "高三(1)班",
      scores: { 数学: 90, 化学: 80 },
      assignedScores: { 数学: 90, 化学: 86 },
      rawTotal: 170,
      assignedTotal: 176,
      gradeRank: 1,
      classRank: 1,
    },
    {
      id: "record-2",
      studentId: "student-2",
      studentName: "乙",
      studentNo: "002",
      classId: "class-2",
      className: "高三(2)班",
      scores: { 数学: 80, 化学: 70 },
      assignedScores: { 数学: 80, 化学: 76 },
      rawTotal: 150,
      assignedTotal: 156,
      gradeRank: 2,
      classRank: 1,
    },
  ],
  settings: {
    subjectTeacherIds: {},
    classSubjectTeacherIds: { "class-1": { 数学: ["teacher-math"] } },
    assignmentRules: {},
    classSubjects: [],
    templates: [template],
  },
  createdAt: "2026-01-27T00:00:00.000Z",
  updatedAt: "2026-01-27T00:00:00.000Z",
};

const context: GradeImportContext = {
  cohort: {
    key: "grad-2026",
    label: "2026届高三",
    grade: "高三",
    gradYear: 2026,
    classIds: ["class-1", "class-2"],
    studentCount: 2,
  },
  classes: [
    {
      id: "class-1",
      type: "school",
      schoolId: "school-1",
      name: "高三(1)班",
      grade: "高三",
      studentCount: 1,
      createdBy: "teacher-1",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "class-2",
      type: "school",
      schoolId: "school-1",
      name: "高三(2)班",
      grade: "高三",
      studentCount: 1,
      createdBy: "teacher-1",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  students: [],
  teachers: [{
    id: "teacher-math",
    name: "数学教师",
    subject: "数学",
    teachingClassIds: ["class-1"],
    homeroomClassIds: ["class-1"],
  }],
  classProfiles: {
    "class-1": {
      classTypeName: "强基班",
      subjectSelections: ["物化生"],
      scoreSubjects: ["数学", "化学"],
      hasImportedScores: true,
    },
    "class-2": {
      classTypeName: "普通班",
      subjectSelections: ["物化生"],
      scoreSubjects: ["数学", "化学"],
      hasImportedScores: true,
    },
  },
};

describe("GradeClassAverageTable", () => {
  it("adds, positions, updates and removes multiple configurable class differences", async () => {
    const user = userEvent.setup();
    const onAutoSave = vi.fn();
    function Harness() {
      const [settings, setSettings] = useState(exam.settings);
      return <GradeClassAverageTable exam={exam} settings={settings}
        template={template} context={context} onChange={setSettings} onAutoSave={onAutoSave} />;
    }
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "调整表格" }));
    await user.click(screen.getByRole("button", { name: "新增分差" }));
    expect(screen.getByRole("checkbox", { name: "个性化分差1选择高三(1)班" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "个性化分差1选择高三(2)班" })).toBeChecked();
    const first = screen.getAllByTestId("custom-class-difference-row")[0];
    expect(first).toHaveTextContent("分差（1-2）");
    expect(first).toHaveTextContent("10.00");
    expect(first).toHaveTextContent("20.00");
    expect(first.previousElementSibling?.previousElementSibling).toHaveTextContent("2班");

    await user.selectOptions(screen.getByRole("combobox", { name: "个性化分差1显示位置" }), "");
    expect(screen.getByTestId("custom-class-difference-row").previousElementSibling).toHaveTextContent("全校平均");
    await user.click(screen.getByRole("button", { name: "新增分差" }));
    expect(screen.getAllByTestId("custom-class-difference-row")).toHaveLength(2);
    await user.click(screen.getByRole("checkbox", { name: "个性化分差2选择高三(1)班" }));
    expect(screen.getByRole("checkbox", { name: "个性化分差2选择高三(1)班" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "删除个性化分差1" }));
    expect(screen.getAllByTestId("custom-class-difference-row")).toHaveLength(1);
    expect(onAutoSave).toHaveBeenCalledTimes(4);
    expect(onAutoSave.mock.lastCall?.[0].templates.find((item: { kind: string }) => item.kind === "classAverage")?.classAverageOptions?.customDifferences).toHaveLength(1);
  });

  it("shows the separately ranked class note beside the school-wide mean", () => {
    const settings = {
      ...exam.settings,
      classSubjects: [
        { classId: "class-1", examSubjects: ["数学", "化学"], statisticSubjects: ["数学"], separateRankSubjects: ["化学"] },
        { classId: "class-2", examSubjects: ["数学", "化学"], statisticSubjects: ["数学", "化学"], separateRankSubjects: [] },
      ],
    };
    render(<GradeClassAverageTable exam={exam} settings={settings} template={template} context={context} onChange={vi.fn()} />);

    const meanCell = screen.getByRole("cell", {
      name: "全校平均（部分）",
    });
    const row = meanCell.closest("tr")!;
    expect(row).toHaveTextContent("76.00");
    expect(row).toHaveTextContent("156.00");
    expect(row).toHaveTextContent("85.00");
  });

  it("renders uploaded scores and persists user layout adjustments", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    function Harness() {
      const [settings, setSettings] = useState(exam.settings);
      return (
        <GradeClassAverageTable
          exam={exam}
          settings={settings}
          template={template}
          context={context}
          onChange={(next) => {
            onChange(next);
            setSettings(next);
          }}
        />
      );
    }

    render(<Harness />);

    expect(screen.getByText("表一、班级平均分统计表")).toBeInTheDocument();
    expect(screen.getByText("期末考试班级平均分统计表")).toBeInTheDocument();
    expect(screen.getAllByText("数学教师").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("cell", { name: "90.00" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("cell", { name: "86.00" }).length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "调整表格" }));
    expect(screen.queryByRole("textbox", { name: "表格标题" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("统计日期")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "高三(1)班数学赋分" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "数学批量设置" })).not.toBeInTheDocument();

    const bulkSelect = screen.getByRole("combobox", { name: "化学批量设置" });
    expect(bulkSelect).toHaveValue("assigned");
    await user.selectOptions(bulkSelect, "both");
    const bulkSettings = onChange.mock.lastCall?.[0];
    expect(bulkSettings.templates[0].classAverageOptions.subjectScoreModes["class-1"].化学)
      .toBe("both");
    expect(bulkSettings.templates[0].classAverageOptions.subjectScoreModes["class-2"].化学)
      .toBe("both");
    expect(screen.getAllByRole("cell", { name: "80.00|86.00" }).length).toBeGreaterThan(0);

    const rawCheckbox = screen.getByRole("checkbox", { name: "高三(1)班化学原始分" });
    const assignedCheckbox = screen.getByRole("checkbox", { name: "高三(1)班化学赋分" });
    expect(rawCheckbox).toBeChecked();
    expect(assignedCheckbox).toBeChecked();

    await user.click(rawCheckbox);
    const scoreModeSettings = onChange.mock.lastCall?.[0];
    expect(scoreModeSettings.templates[0].classAverageOptions.subjectScoreModes["class-1"].化学)
      .toBe("assigned");
    expect(scoreModeSettings.templates[0].classAverageOptions.subjectScoreModes["class-2"].化学)
      .toBe("both");
    expect(screen.getByRole("combobox", { name: "化学批量设置" })).toHaveValue("");

    await user.click(screen.getByRole("radio", { name: "原始总分" }));
    const totalModeSettings = onChange.mock.lastCall?.[0];
    expect(totalModeSettings.templates[0].classAverageOptions.totalScoreMode).toBe("raw");
    expect(screen.getAllByRole("cell", { name: "170.00" }).length).toBeGreaterThan(0);

    const categoryInput = screen.getByRole("textbox", { name: "高三(1)班类别" });
    await user.clear(categoryInput);
    await user.type(categoryInput, "物化实验");

    const categorySettings = onChange.mock.lastCall?.[0];
    expect(categorySettings.templates[0].classAverageOptions.classCategories["class-1"])
      .toBe("物化实验");

    await user.click(screen.getByRole("button", { name: "新增总分" }));
    expect(screen.getByRole("columnheader", { name: "个性化总分1" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "左移个性化总分1" }));
    expect(onChange.mock.lastCall?.[0].templates[0].classAverageOptions.scoreColumnOrder)
      .toEqual(["subject:数学", "subject:化学", expect.stringMatching(/^custom:/), "total"]);
    const headings = screen.getAllByRole("columnheader").map((column) => column.textContent);
    expect(headings.indexOf("个性化总分1")).toBeLessThan(headings.indexOf("总分平均"));

    await user.click(screen.getByRole("checkbox", { name: "显示高三(1)班" }));
    const hiddenSettings = onChange.mock.lastCall?.[0];
    expect(hiddenSettings.templates[0].classAverageOptions.hiddenClassIds).toContain("class-1");
  });
});
