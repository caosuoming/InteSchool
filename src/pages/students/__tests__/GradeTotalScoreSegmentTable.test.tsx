import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { GradeTotalScoreSegmentTable } from "@/pages/students/GradeTotalScoreSegmentTable";
import type {
  GradeExam,
  GradeExamSettings,
  GradeImportContext,
  GradeStatisticsTemplate,
} from "@/types";

const classAverageTemplate: GradeStatisticsTemplate = {
  id: "class-average",
  kind: "classAverage",
  name: "班级平均分表",
  enabled: true,
  scoreMode: "assigned",
  subjects: ["数学"],
};

const template: GradeStatisticsTemplate = {
  id: "total-score-segment",
  kind: "totalScoreSegment",
  name: "总分分数（赋分）",
  enabled: true,
  scoreMode: "assigned",
  subjects: ["数学"],
  segmentMax: 100,
  segmentMin: 80,
  segmentSize: 10,
  totalScoreSegmentOptions: {
    highScore1Threshold: 90,
    highScore2Threshold: 85,
    firstTierThreshold: 80,
    undergraduateThreshold: 70,
    trackThresholds: {
      science: { highScore1: 90, highScore2: 85, firstTier: 80, undergraduate: 70 },
      arts: { highScore1: 88, highScore2: 83, firstTier: 78, undergraduate: 68 },
    },
    classTargets: {
      "class-1": { highScore1: 1, highScore2: 1, firstTier: 1, undergraduate: 1 },
    },
  },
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
  subjects: ["数学"],
  records: [{
    id: "record-1",
    studentId: "student-1",
    studentName: "甲",
    studentNo: "001",
    classId: "class-1",
    className: "高三(1)班",
    scores: { 数学: 90 },
    assignedScores: { 数学: 90 },
    rawTotal: 90,
    assignedTotal: 90,
    gradeRank: 1,
    classRank: 1,
  }],
  settings: {
    subjectTeacherIds: {},
    assignmentRules: {},
    classSubjects: [],
    templates: [classAverageTemplate, template],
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
    classIds: ["class-1"],
    studentCount: 1,
  },
  classes: [{
    id: "class-1",
    type: "school",
    schoolId: "school-1",
    name: "高三(1)班",
    grade: "高三",
    studentCount: 1,
    createdBy: "teacher-1",
    createdAt: "2026-01-01T00:00:00.000Z",
  }],
  students: [],
  teachers: [],
  classProfiles: {
    "class-1": { subjectSelections: ["物化生"], scoreSubjects: ["数学"], hasImportedScores: true },
  },
};

describe("GradeTotalScoreSegmentTable", () => {
  it("saves independent class selection and allows adding, moving and removing subtotals", async () => {
    const user = userEvent.setup();
    const onAutoSave = vi.fn();
    function Harness() {
      const [settings, setSettings] = useState(exam.settings);
      return <GradeTotalScoreSegmentTable exam={exam} settings={settings} template={template}
        classAverageTemplate={classAverageTemplate} context={context} onChange={setSettings}
        onAutoSave={onAutoSave} />;
    }
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "调整分数段" }));
    const segment = screen.getByRole("checkbox", { name: "总分分数段总计包含1班" });
    expect(segment).toBeChecked();
    await user.click(segment);
    expect(segment).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "高分1总计包含1班" })).toBeChecked();
    expect(onAutoSave.mock.lastCall?.[0].templates[1].totalScoreSegmentOptions.totalClassIds.segment).toEqual([]);
    await user.click(screen.getByRole("button", { name: "新增小计" }));
    expect(screen.getByRole("columnheader", { name: "小计1" })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "小计 1 列位置" }), "0");
    expect(screen.getAllByRole("columnheader")[1]).toHaveTextContent("小计1");
    await user.click(screen.getByRole("button", { name: "删除小计" }));
    expect(screen.queryByRole("columnheader", { name: "小计1" })).not.toBeInTheDocument();
    expect(onAutoSave.mock.lastCall?.[0].templates[1].totalScoreSegmentOptions.subtotals).toEqual([]);
  });

  it("renders cumulative class counts and saves score range changes", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onAutoSave = vi.fn();

    function Harness() {
      const [settings, setSettings] = useState(exam.settings);
      return (
        <GradeTotalScoreSegmentTable
          exam={exam}
          settings={settings}
          template={template}
          classAverageTemplate={classAverageTemplate}
          context={context}
          onChange={(next) => {
            onChange(next);
            setSettings(next);
          }}
          onAutoSave={onAutoSave}
        />
      );
    }

    render(<Harness />);

    expect(screen.getByText("表二、总分分数段汇总表（赋分）")).toBeInTheDocument();
    expect(screen.getByText("期末考试总分分数段汇总表（赋分）")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "1班" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "理科小计" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "总计" })).toBeInTheDocument();
    const emptyCountCells = within(screen.getByRole("row", { name: /100分以上/ })).getAllByRole("cell");
    expect(emptyCountCells).toHaveLength(3);
    emptyCountCells.forEach((cell) => expect(cell).toBeEmptyDOMElement());
    expect(within(screen.getByRole("row", { name: /90分以上/ })).getAllByRole("cell", { name: "1" })).toHaveLength(3);
    expect(within(screen.getByRole("row", { name: /实考人数/ })).getAllByRole("cell", { name: "1" })).toHaveLength(3);
    expect(within(screen.getByRole("row", { name: /高分1达线数/ })).getAllByRole("cell", { name: "1" })).toHaveLength(3);
    expect(within(screen.getByRole("row", { name: /完成情况/ })).getAllByRole("cell", { name: "完成（+0）" })).toHaveLength(3);
    expect(screen.getByTestId("track-standard-summary")).toHaveTextContent(
      "理科标准：高分1 90分|高分2 85分|一本 80分|本科 70分",
    );
    expect(screen.getByTestId("track-standard-summary")).toHaveTextContent(
      "文科标准：高分1 88分|高分2 83分|一本 78分|本科 68分",
    );
    expect(screen.getByTestId("track-standard-summary").querySelector("td")).toHaveAttribute("colspan", "4");

    const scoreMode = screen.getByRole("combobox", { name: "表二总分类型" });
    await user.selectOptions(scoreMode, "raw");
    expect(screen.getByText("表二、总分分数段汇总表（原始分）")).toBeInTheDocument();
    expect(screen.getByText("期末考试总分分数段汇总表（原始分）")).toBeInTheDocument();
    expect(onAutoSave.mock.lastCall?.[0].templates.find((item: GradeStatisticsTemplate) => item.id === template.id)?.scoreMode).toBe("raw");

    const target = screen.getByRole("spinbutton", { name: "1班高分1目标" });
    await user.clear(target);
    await user.type(target, "2");
    await user.tab();
    expect(onAutoSave).toHaveBeenCalled();
    expect(onAutoSave.mock.lastCall?.[0].templates.find((item: GradeStatisticsTemplate) => item.id === template.id)
      ?.totalScoreSegmentOptions?.classTargets?.["class-1"]?.highScore1).toBe(2);

    await user.click(screen.getByRole("button", { name: "调整分数段" }));
    expect(screen.getByTestId("total-score-settings")).toHaveClass("sticky", "top-0");
    const settingsRow = screen.getByTestId("total-score-settings-row");
    expect(within(settingsRow).getAllByRole("spinbutton")).toHaveLength(11);
    expect(screen.getByRole("spinbutton", { name: "理科高分1标准" })).toHaveValue(90);
    expect(screen.getByRole("spinbutton", { name: "文科高分1标准" })).toHaveValue(88);
    expect(screen.getByLabelText("理科高分1达线统计")).toHaveTextContent("1人（100.0%）");
    expect(screen.getByLabelText("文科高分1达线统计")).toHaveTextContent("—人（—）");
    expect(settingsRow.querySelectorAll("output")).toHaveLength(8);
    await user.click(screen.getByRole("checkbox", { name: "显示通用高分1标准" }));
    const generalThreshold = screen.getByRole("spinbutton", { name: "通用高分1标准" });
    await user.clear(generalThreshold);
    await user.type(generalThreshold, "89");
    await user.tab();
    const updatedGeneral = onAutoSave.mock.lastCall?.[0].templates.find(
      (item: GradeStatisticsTemplate) => item.id === template.id,
    )?.totalScoreSegmentOptions;
    expect(updatedGeneral.generalStandardVisibility.highScore1).toBe(true);
    expect(updatedGeneral.generalThresholds.highScore1).toBe(89);

    const scienceThreshold = screen.getByRole("spinbutton", { name: "理科高分1标准" });
    await user.clear(scienceThreshold);
    await user.type(scienceThreshold, "95");
    expect(screen.getByLabelText("理科高分1达线统计")).toHaveTextContent("0人（0.0%）");
    const interval = screen.getByRole("spinbutton", { name: "分数间隔" });
    await user.clear(interval);
    await user.type(interval, "5");

    const changed = onChange.mock.lastCall?.[0];
    expect(changed.templates.find((item: GradeStatisticsTemplate) => item.id === template.id)?.segmentSize).toBe(5);
    expect(screen.getByText("85分以上")).toBeInTheDocument();
  });
  it("shows the correct counts and rates for each track and standard", async () => {
    const mixedExam: GradeExam = {
      ...exam,
      records: [
        ...exam.records,
        ...[88, 78].map((score, index) => ({
          ...exam.records[0],
          id: `record-${index + 2}`,
          studentId: `student-${index + 2}`,
          studentNo: `00${index + 2}`,
          classId: "class-2",
          className: "高三(2)班",
          scores: { 数学: score },
          assignedScores: { 数学: score },
          rawTotal: score,
          assignedTotal: score,
        })),
      ],
    };
    const mixedContext: GradeImportContext = {
      ...context,
      cohort: { ...context.cohort, classIds: ["class-1", "class-2"], studentCount: 3 },
      classes: [
        ...context.classes,
        { ...context.classes[0], id: "class-2", name: "高三(2)班", studentCount: 2 },
      ],
      classProfiles: {
        ...context.classProfiles,
        "class-2": { subjectSelections: ["史政地"], scoreSubjects: ["数学"], hasImportedScores: true },
      },
    };
    const user = userEvent.setup();
    render(
      <GradeTotalScoreSegmentTable
        exam={mixedExam}
        settings={exam.settings}
        template={template}
        classAverageTemplate={classAverageTemplate}
        context={mixedContext}
        onChange={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "调整分数段" }));
    expect(screen.getByLabelText("理科高分1达线统计")).toHaveTextContent("1人（100.0%）");
    expect(screen.getByLabelText("文科高分1达线统计")).toHaveTextContent("1人（50.0%）");
    expect(screen.getByLabelText("文科一本达线统计")).toHaveTextContent("2人（100.0%）");
  });

  it("edits and saves separate ranking group thresholds and restores track fallback", async () => {
    const user = userEvent.setup();
    const onAutoSave = vi.fn();
    const separateSettings: GradeExamSettings = {
      ...exam.settings,
      classSubjects: [
        { classId: "class-1", examSubjects: ["数学"], statisticSubjects: [], separateRankSubjects: ["数学"] },
      ],
    };

    function Harness() {
      const [settings, setSettings] = useState(separateSettings);
      return (
        <GradeTotalScoreSegmentTable
          exam={exam}
          settings={settings}
          template={template}
          classAverageTemplate={classAverageTemplate}
          context={context}
          onChange={setSettings}
          onAutoSave={onAutoSave}
        />
      );
    }

    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "调整分数段" }));
    expect(screen.getByTestId("separate-standard-groups")).toHaveTextContent("单独排名（1班）");
    const input = screen.getByRole("spinbutton", { name: "单独排名（1班）高分1标准" });
    expect(input).toHaveValue(null);
    expect(screen.getByLabelText("单独排名（1班）高分1达线统计")).toHaveTextContent("1人（100.0%）");
    await user.type(input, "95");
    await user.tab();
    expect(screen.getByLabelText("单独排名（1班）高分1达线统计")).toHaveTextContent("0人（0.0%）");
    expect(onAutoSave.mock.lastCall?.[0].templates.find((item: GradeStatisticsTemplate) => item.id === template.id)
      ?.totalScoreSegmentOptions?.separateRankThresholds?.['["数学"]']?.highScore1).toBe(95);
    expect(screen.getByTestId("track-standard-summary")).toHaveTextContent("单独排名（1班）：高分1 95分");

    await user.clear(input);
    await user.tab();
    expect(screen.getByLabelText("单独排名（1班）高分1达线统计")).toHaveTextContent("1人（100.0%）");
    expect(onAutoSave.mock.lastCall?.[0].templates.find((item: GradeStatisticsTemplate) => item.id === template.id)
      ?.totalScoreSegmentOptions?.separateRankThresholds?.['["数学"]']?.highScore1).toBeUndefined();
  });
  it("uses only students with complete totals for separate ranking-group rates", async () => {
    const groupedExam: GradeExam = {
      ...exam,
      subjects: ["数学", "语文"],
      records: [
        { ...exam.records[0], scores: { 数学: 90, 语文: 80 }, assignedScores: { 数学: 90, 语文: 80 } },
        { ...exam.records[0], id: "record-2", studentId: "student-2", studentNo: "002",
          scores: { 数学: 90, 语文: null }, assignedScores: { 数学: 90, 语文: null } },
      ],
    };
    const groupedTemplate = { ...template, subjects: ["数学", "语文"] };
    const groupedSettings: GradeExamSettings = {
      ...exam.settings,
      classSubjects: [{ classId: "class-1", examSubjects: ["数学", "语文"], statisticSubjects: ["数学", "语文"], separateRankSubjects: ["数学"] }],
      templates: [classAverageTemplate, groupedTemplate],
    };
    render(
      <GradeTotalScoreSegmentTable
        exam={groupedExam}
        settings={groupedSettings}
        template={groupedTemplate}
        classAverageTemplate={classAverageTemplate}
        context={context}
        onChange={vi.fn()}
      />,
    );
    expect(within(screen.getByRole("row", { name: /实考人数/ })).getAllByRole("cell", { name: "1" })).toHaveLength(3);
    await userEvent.setup().click(screen.getByRole("button", { name: "调整分数段" }));
    expect(screen.getByLabelText("单独排名（1班）高分1达线统计")).toHaveTextContent("1人（100.0%）");
  });

  it("shows standards as a proportion of students with complete totals", async () => {
    const incompleteExam: GradeExam = {
      ...exam,
      subjects: ["数学", "语文"],
      records: [
        { ...exam.records[0], scores: { 数学: 90, 语文: 80 }, assignedScores: { 数学: 90, 语文: 80 } },
        { ...exam.records[0], id: "record-2", studentId: "student-2", studentNo: "002",
          scores: { 数学: 90, 语文: null }, assignedScores: { 数学: 90, 语文: null } },
      ],
    };
    const incompleteTemplate = {
      ...template,
      subjects: ["数学", "语文"],
      totalScoreSegmentOptions: {
        ...template.totalScoreSegmentOptions,
        highScore1Threshold: 90,
        trackThresholds: { science: { highScore1: 90 } },
      },
    };
    render(
      <GradeTotalScoreSegmentTable
        exam={incompleteExam}
        settings={{ ...exam.settings, templates: [classAverageTemplate, incompleteTemplate] }}
        template={incompleteTemplate}
        classAverageTemplate={classAverageTemplate}
        context={context}
        onChange={vi.fn()}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "调整分数段" }));
    expect(screen.getByLabelText("理科高分1达线统计")).toHaveTextContent("1人（100.0%）");
    expect(within(screen.getByRole("row", { name: /实考人数/ })).getAllByRole("cell", { name: "1" })).toHaveLength(3);
    expect(within(screen.getByRole("row", { name: /一本率/ })).getAllByRole("cell", { name: "100.0%" })).toHaveLength(3);
  });


  it("moves a class from table two through the shared order and auto-saves", async () => {
    const user = userEvent.setup();
    const onAutoSave = vi.fn();
    const secondClass = {
      ...context.classes[0], id: "class-2", name: "高三(2)班",
    };
    const secondRecord = {
      ...exam.records[0], id: "record-2", studentId: "student-2", studentNo: "002",
      classId: "class-2", className: "高三(2)班",
    };
    const twoClassExam = { ...exam, records: [exam.records[0], secondRecord] };
    const twoClassContext = { ...context, classes: [...context.classes, secondClass] };
    function Harness() {
      const [settings, setSettings] = useState(exam.settings);
      return <GradeTotalScoreSegmentTable exam={twoClassExam} settings={settings}
        template={template} classAverageTemplate={classAverageTemplate}
        context={twoClassContext} onChange={setSettings} onAutoSave={onAutoSave} />;
    }
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "调整分数段" }));
    const order = screen.getByRole("combobox", { name: "高三(2)班班级位置" });
    await user.selectOptions(order, "0");
    expect(order).toHaveValue("0");
    expect(onAutoSave.mock.lastCall?.[0].templates.find((item: GradeStatisticsTemplate) => item.id === classAverageTemplate.id)
      ?.classAverageOptions?.classOrder).toEqual(["class-2", "class-1"]);
  });

});
