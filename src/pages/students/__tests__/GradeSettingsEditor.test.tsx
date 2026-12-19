import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { GradeSettingsEditor } from "@/pages/students/GradeSettingsEditor";
import { buildDefaultGradeSettings } from "@/lib/grade-statistics";
import type { GradeImportContext, GradeScoreRecord } from "@/types";

const classes: GradeImportContext["classes"] = [
  {
    id: "class-10",
    type: "school",
    schoolId: "school-1",
    name: "高三(10)班",
    grade: "高三",
    classTypeId: "type-1",
    studentCount: 40,
    createdBy: "teacher-1",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "class-2",
    type: "school",
    schoolId: "school-1",
    name: "高三(2)班",
    grade: "高三",
    classTypeId: "type-2",
    studentCount: 42,
    createdBy: "teacher-1",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

const sampleRecord: GradeScoreRecord = {
  id: "score-1",
  studentId: "student-1",
  studentName: "示例学生",
  studentNo: "20260001",
  classId: "class-2",
  className: "高三(2)班",
  subjectSelection: "物化生",
  classType: "实验班",
  scores: { 数学: 90, 化学: 80 },
  assignedScores: { 数学: 90, 化学: 80 },
  rawTotal: 170,
  assignedTotal: 170,
  gradeRank: 1,
  classRank: 1,
};

const context: GradeImportContext = {
  cohort: {
    key: "grad-2026",
    label: "2026届高三",
    grade: "高三",
    gradYear: 2026,
    classIds: ["class-10", "class-2"],
    studentCount: 82,
  },
  classes,
  students: [],
  teachers: [],
  classProfiles: {
    "class-2": {
      classTypeName: "实验班",
      subjectSelections: ["物化生"],
      scoreSubjects: ["数学", "化学"],
      hasImportedScores: true,
    },
    "class-10": {
      classTypeName: "平行班",
      subjectSelections: ["物史地"],
      scoreSubjects: ["数学"],
      hasImportedScores: true,
    },
  },
  sampleRecords: [sampleRecord],
};

describe("GradeSettingsEditor", () => {
  it("sorts classes naturally and keeps ranking columns mutually exclusive", async () => {
    const user = userEvent.setup();
    const settings = buildDefaultGradeSettings(
      ["数学", "化学"],
      classes.map((item) => item.id),
      [],
      {
        "class-2": ["数学", "化学"],
        "class-10": ["数学"],
      },
    );
    const onChange = vi.fn();

    render(
      <GradeSettingsEditor
        settings={settings}
        subjects={["数学", "化学"]}
        context={context}
        onChange={onChange}
        section="settings"
      />,
    );

    const rankingTable = screen.getByRole("columnheader", { name: "纳入统一排名" }).closest("table")!;
    const rows = within(rankingTable).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getByText(/高三\(\d+\)班/).textContent)).toEqual([
      "高三(2)班",
      "高三(10)班",
    ]);
    expect(within(rows[0]).getByText("班型：实验班")).toBeInTheDocument();
    expect(within(rows[0]).getByText("选科：物化生")).toBeInTheDocument();

    const mathButtons = within(rows[0]).getAllByRole("button", { name: "数学" });
    await user.click(mathButtons[1]);

    const next = onChange.mock.lastCall?.[0];
    const classSetting = next.classSubjects.find((item: { classId: string }) => item.classId === "class-2");
    expect(classSetting.statisticSubjects).not.toContain("数学");
    expect(classSetting.separateRankSubjects).toContain("数学");
    expect(classSetting.examSubjects).toContain("数学");
    expect(classSetting.statisticSubjects).toContain("化学");
  });

  it("shows the default exam subject count per class and saves a per-class override", async () => {
    const user = userEvent.setup();
    const subjects = ["语文", "数学", "英语", "物理", "化学", "生物", "历史", "地理"];
    const settings = buildDefaultGradeSettings(subjects, classes.map((item) => item.id));
    const onChange = vi.fn();
    render(<GradeSettingsEditor settings={settings} subjects={subjects} context={context}
      onChange={onChange} section="settings" />);
    const input = screen.getByRole("spinbutton", { name: "高三(2)班考试门数" });
    expect(input).toHaveValue(8);
    await user.clear(input);
    await user.type(input, "5");
    await user.tab();
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
      classSubjects: expect.arrayContaining([
        expect.objectContaining({ classId: "class-2", examSubjectCount: 5 }),
      ]),
    }));
  });

  it("restores existing ranking settings from student elections without replacing other classes", async () => {
    const user = userEvent.setup();
    const subjects = ["语文", "数学", "英语", "物理", "化学", "生物", "历史", "地理"];
    const settings = buildDefaultGradeSettings(subjects, classes.map((item) => item.id));
    const onChange = vi.fn();
    render(<GradeSettingsEditor settings={settings} subjects={subjects}
      context={context} onChange={onChange} section="settings" />);
    const table = screen.getByRole("columnheader", { name: "纳入统一排名" }).closest("table")!;
    const row = within(table).getAllByRole("row")[1];
    await user.click(within(row).getByRole("button", { name: "按选科恢复默认排名" }));
    const next = onChange.mock.lastCall?.[0];
    expect(next.classSubjects.find((item: { classId: string }) => item.classId === "class-2")).toMatchObject({
      statisticSubjects: ["语文", "数学", "英语", "物理", "化学", "生物"],
      separateRankSubjects: [],
    });
    expect(next.classSubjects.find((item: { classId: string }) => item.classId === "class-10"))
      .toEqual(settings.classSubjects.find((item) => item.classId === "class-10"));
  });

  it("restores all ranking subjects when no selection is known, regardless of prior scores", async () => {
    const user = userEvent.setup();
    const subjects = ["数学", "化学"];
    const settings = buildDefaultGradeSettings(subjects, classes.map((item) => item.id));
    settings.classSubjects = settings.classSubjects.filter((item) => item.classId !== "class-10");
    const onChange = vi.fn();
    const noSelection = {
      ...context,
      classProfiles: {
        ...context.classProfiles,
        "class-10": { subjectSelections: [], scoreSubjects: ["数学"], hasImportedScores: true },
      },
    };
    render(<GradeSettingsEditor settings={settings} subjects={subjects}
      context={noSelection} onChange={onChange} section="settings" />);
    const table = screen.getByRole("columnheader", { name: "纳入统一排名" }).closest("table")!;
    const row = within(table).getAllByRole("row")[2];
    const restore = within(row).getByRole("button", { name: "按选科恢复默认排名" });
    await user.click(restore);
    expect(onChange.mock.lastCall?.[0].classSubjects.find((item: { classId: string }) => item.classId === "class-10"))
      .toMatchObject({ statisticSubjects: subjects, examSubjects: subjects, separateRankSubjects: [] });
  });

  it("starts with no class teacher selected and changes only the chosen class", async () => {
    const user = userEvent.setup();
    const settings = buildDefaultGradeSettings(["数学"], classes.map((item) => item.id));
    settings.subjectTeacherIds = { 数学: ["teacher-math"] };
    const teacherContext = {
      ...context,
      teachers: [{ id: "teacher-math", name: "数学老师", subject: "数学" }],
    };
    const onChange = vi.fn();

    const view = render(
      <GradeSettingsEditor settings={settings} subjects={["数学"]} context={teacherContext}
        onChange={onChange} section="settings" />,
    );
    const class2Dropdown = screen.getByRole("combobox", { name: "高三(2)班数学任课教师下拉选择" });
    const class10Dropdown = screen.getByRole("combobox", { name: "高三(10)班数学任课教师下拉选择" });
    expect(within(class2Dropdown).getByRole("option", { name: "数学老师" })).toBeInTheDocument();
    expect(within(class10Dropdown).getByRole("option", { name: "数学老师" })).toBeInTheDocument();

    await user.selectOptions(class2Dropdown, "teacher-math");
    const next = onChange.mock.lastCall?.[0];
    expect(next.classSubjectTeacherIds["class-2"].数学).toEqual(["teacher-math"]);
    expect(next.classSubjectTeacherIds["class-10"].数学).toEqual([]);

    view.rerender(
      <GradeSettingsEditor settings={next} subjects={["数学"]} context={teacherContext}
        onChange={onChange} section="settings" />,
    );
    expect(within(class2Dropdown).queryByRole("option", { name: "数学老师" })).not.toBeInTheDocument();
    expect(within(class10Dropdown).getByRole("option", { name: "数学老师" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "移除高三(2)班数学任课教师下拉选择：数学老师" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "移除高三(2)班数学任课教师下拉选择：数学老师" }));
    expect(onChange.mock.lastCall?.[0].classSubjectTeacherIds["class-2"].数学).toEqual([]);
    expect(onChange.mock.lastCall?.[0].subjectTeacherIds.数学).toEqual([]);
  });

  it("selects a homeroom teacher from school accounts and preserves manual editing", async () => {
    const user = userEvent.setup();
    const settings = buildDefaultGradeSettings(["数学"], classes.map((item) => item.id));
    const teacherContext = {
      ...context,
      teachers: [
        { id: "teacher-1", name: "王老师", subject: "数学" },
        { id: "teacher-2", name: "陈老师", subject: "语文" },
      ],
    };
    const onChange = vi.fn();
    const view = render(<GradeSettingsEditor settings={settings} subjects={["数学"]}
      context={teacherContext} onChange={onChange} section="settings" />);

    const dropdown = screen.getByRole("combobox", { name: "高三(2)班班主任下拉选择" });
    expect(within(dropdown).getByRole("option", { name: "王老师" })).toBeInTheDocument();
    expect(within(dropdown).getByRole("option", { name: "陈老师" })).toBeInTheDocument();
    await user.selectOptions(dropdown, "王老师");
    const selectedSettings = onChange.mock.lastCall?.[0];
    expect(selectedSettings.classHomeroomTeacherNames["class-2"]).toEqual(["王老师"]);

    view.rerender(<GradeSettingsEditor settings={selectedSettings} subjects={["数学"]}
      context={teacherContext} onChange={onChange} section="settings" />);
    expect(screen.getByRole("textbox", { name: "高三(2)班班主任" })).toHaveValue("王老师");
    await user.click(screen.getByRole("button", { name: "移除高三(2)班班主任下拉选择：王老师" }));
    expect(onChange.mock.lastCall?.[0].classHomeroomTeacherNames["class-2"]).toEqual([]);
  });

  it("supports multiple dropdown teachers without dropping manual teachers", async () => {
    const user = userEvent.setup();
    const settings = buildDefaultGradeSettings(["数学"], classes.map((item) => item.id));
    settings.classSubjectTeacherNames = { "class-2": { 数学: ["校外老师"] } };
    const teacherContext = {
      ...context,
      teachers: [
        { id: "math-1", name: "王老师", subject: "数学" },
        { id: "math-2", name: "陈老师", subject: "数学" },
        { id: "chinese-1", name: "刘老师", subject: "语文" },
      ],
    };
    const onChange = vi.fn();
    const view = render(<GradeSettingsEditor settings={settings} subjects={["数学"]}
      context={teacherContext} onChange={onChange} section="settings" />);
    const dropdown = screen.getByRole("combobox", { name: "高三(2)班数学任课教师下拉选择" });
    expect(within(dropdown).queryByRole("option", { name: "刘老师" })).not.toBeInTheDocument();
    await user.selectOptions(dropdown, "math-1");
    const first = onChange.mock.lastCall?.[0];
    view.rerender(<GradeSettingsEditor settings={first} subjects={["数学"]}
      context={teacherContext} onChange={onChange} section="settings" />);
    await user.selectOptions(dropdown, "math-2");
    const next = onChange.mock.lastCall?.[0];
    expect(next.classSubjectTeacherIds["class-2"].数学).toEqual(["math-1", "math-2"]);
    expect(next.subjectTeacherIds.数学).toEqual(["math-1", "math-2"]);
    expect(next.classSubjectTeacherNames["class-2"].数学).toEqual(["校外老师"]);
    expect(screen.getByRole("textbox", { name: "高三(2)班数学手动任课教师" })).toHaveValue("校外老师");
  });

  it("allows manually editing the grade-bound homeroom teacher", async () => {
    const user = userEvent.setup();
    const settings = buildDefaultGradeSettings(["数学"], classes.map((item) => item.id));
    const onChange = vi.fn();

    render(
      <GradeSettingsEditor
        settings={settings}
        subjects={["数学"]}
        context={context}
        onChange={onChange}
        section="settings"
      />,
    );

    const input = screen.getByRole("textbox", { name: "高三(2)班班主任" });
    await user.type(input, "赵班主任");
    await user.tab();

    expect(onChange.mock.lastCall?.[0].classHomeroomTeacherNames).toMatchObject({
      "class-2": ["赵班主任"],
    });
  });

  it("accepts manually entered teachers when no linked account exists", async () => {
    const user = userEvent.setup();
    const settings = buildDefaultGradeSettings(["数学"], classes.map((item) => item.id));
    const onChange = vi.fn();

    render(
      <GradeSettingsEditor
        settings={settings}
        subjects={["数学"]}
        context={context}
        onChange={onChange}
        section="settings"
      />,
    );

    const input = screen.getByRole("textbox", { name: "高三(2)班数学手动任课教师" });
    await user.type(input, "张老师、李老师");
    await user.tab();

    expect(onChange.mock.lastCall?.[0].classSubjectTeacherNames).toMatchObject({
      "class-2": { 数学: ["张老师", "李老师"] },
    });
  });

  it("previews formula columns with recently imported scores", () => {
    const settings = buildDefaultGradeSettings(["数学", "化学"], classes.map((item) => item.id));
    const custom = settings.templates.find((item) => item.kind === "customTable")!;
    custom.columns = [{
      id: "sum",
      name: "数学化学合计",
      formula: '=SUM(SCORES("数学", "化学"))',
      width: 14,
    }];

    render(
      <GradeSettingsEditor
        settings={settings}
        subjects={["数学", "化学"]}
        context={context}
        onChange={vi.fn()}
        section="templates"
      />,
    );

    expect(screen.getByText("在线表格实时预览")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /数学化学合计/ })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "170" })).toBeInTheDocument();
  });

  it("labels statistics configs and shows raw-to-assigned score comparisons for uploaded grades", () => {
    const settings = buildDefaultGradeSettings(["数学", "化学"], classes.map((item) => item.id));
    const secondRecord: GradeScoreRecord = {
      ...sampleRecord,
      id: "score-2",
      studentId: "student-2",
      studentName: "第二位学生",
      studentNo: "20260002",
      scores: { 数学: 85, 化学: 70 },
      assignedScores: { 数学: 85, 化学: 70 },
      rawTotal: 155,
      assignedTotal: 155,
      gradeRank: 2,
      classRank: 2,
    };

    render(
      <GradeSettingsEditor
        settings={settings}
        subjects={["数学", "化学"]}
        context={context}
        onChange={vi.fn()}
        section="settings"
        records={[sampleRecord, secondRecord]}
      />,
    );

    expect(screen.getByText("配置1、班级任课教师")).toBeInTheDocument();
    expect(screen.getByText("配置2、赋分对照表")).toBeInTheDocument();
    expect(screen.getByText("配置3、各班统一排名与单独排名科目")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "下载任课教师模板" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "批量导入" })).toBeInTheDocument();

    const comparison = screen.getByText("本次成绩原始分—赋分对照").parentElement!;
    expect(within(comparison).getByRole("cell", { name: "80" })).toBeInTheDocument();
    expect(within(comparison).getByRole("cell", { name: "100" })).toBeInTheDocument();
    expect(within(comparison).getAllByRole("cell", { name: "70" })).toHaveLength(2);
  });

  it("wraps long assignment comparisons into column pairs beside the rule table", () => {
    const settings = buildDefaultGradeSettings(["数学", "化学"], classes.map((item) => item.id));
    const records = Array.from({ length: 8 }, (_, index): GradeScoreRecord => ({
      ...sampleRecord,
      id: `score-${index + 1}`,
      studentId: `student-${index + 1}`,
      studentName: `学生${index + 1}`,
      studentNo: `2026${String(index + 1).padStart(4, "0")}`,
      scores: { 数学: 90 - index, 化学: 100 - index * 5 },
      assignedScores: { 数学: 90 - index, 化学: 100 - index * 5 },
      rawTotal: 190 - index * 6,
      assignedTotal: 190 - index * 6,
      gradeRank: index + 1,
      classRank: index + 1,
    }));

    render(
      <GradeSettingsEditor
        settings={settings}
        subjects={["数学", "化学"]}
        context={context}
        onChange={vi.fn()}
        section="settings"
        records={records}
      />,
    );

    const ruleTable = screen.getByTestId("assignment-rules-化学");
    const comparisonTable = screen.getByTestId("score-comparison-化学");
    expect(within(ruleTable).getAllByRole("row").slice(1)).toHaveLength(5);
    expect(within(comparisonTable).getAllByRole("row").slice(1)).toHaveLength(5);
    expect(within(comparisonTable).getAllByRole("columnheader", { name: "原始分" }).length).toBeGreaterThan(1);
    expect(within(comparisonTable).getAllByRole("columnheader", { name: "赋分" }).length).toBeGreaterThan(1);
  });
});
