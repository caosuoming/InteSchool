import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { buildDefaultGradeSettings } from "@/lib/grade-statistics";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MyExamsPage from "@/pages/exams/MyExamsPage";
import { examArrangementService } from "@/services/examArrangement";
import { gradeService } from "@/services/grade";
import { quotaService } from "@/services/quota";
import { useAuthStore } from "@/stores/auth";
import type { ExamArrangement, GradeCohort, GradeExam, Teacher, TeacherAffiliation } from "@/types";

vi.mock("@/services/examArrangement", () => ({
  examArrangementService: {
    listArrangements: vi.fn(),
    getContext: vi.fn(),
    getTeachingScheduleContext: vi.fn(),
    getInvigilationProfile: vi.fn(),
    getTeachingScheduleProfile: vi.fn(),
    saveInvigilationConfig: vi.fn(),
    saveTeachingScheduleProfile: vi.fn(),
  },
}));

vi.mock("@/services/grade", () => ({
  gradeService: {
    listCohorts: vi.fn(),
    getImportContext: vi.fn(),
    getCohortSettings: vi.fn(),
    listExams: vi.fn(),
    saveExamStatistics: vi.fn(),
    saveCohortSettings: vi.fn(),
  },
}));

vi.mock("@/services/quota", () => ({
  quotaService: {
    getQuota: vi.fn(),
  },
}));

vi.mock("@/pages/students/GradeSettingsEditor", () => ({
  GradeSettingsEditor: ({
    section,
    settings,
    onChange,
  }: {
    section?: string;
    settings?: { classSubjects: Array<{ classId: string; examSubjectCount?: number }> };
    onChange?: (settings: unknown) => void;
  }) => (
    <div data-testid="grade-settings-editor" data-section={section}>
      <button
        type="button"
        onClick={() => onChange?.({
          ...settings,
          classSubjects: (settings?.classSubjects || []).map((item) => ({
            ...item,
            examSubjectCount: 6,
          })),
        })}
      >
        调整配置3门数
      </button>
    </div>
  ),
}));

const affiliation: TeacherAffiliation = {
  id: "affiliation-1",
  teacherId: "teacher-1",
  schoolId: "school-1",
  schoolName: "测试学校",
  subject: "数学",
  role: "teacher",
  roles: ["gradeLeader"],
  subjectGroupIds: [],
  prepGroupIds: [],
  status: "active",
  isCurrent: true,
  joinedAt: "2026-08-01T00:00:00.000Z",
};

const cohort: GradeCohort = {
  key: "grad-2026",
  label: "2026届高三",
  grade: "高三",
  gradYear: 2026,
  classIds: ["class-1"],
  studentCount: 40,
};

describe("MyExamsPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      teacher: {
        id: "teacher-1",
        name: "测试教师",
        schoolId: "school-1",
        subject: "数学",
        role: "teacher",
        roles: ["gradeLeader"],
      } as Teacher,
      loading: false,
      error: null,
      getCurrentAffiliation: () => affiliation,
    });
    vi.mocked(gradeService.listCohorts).mockResolvedValue([cohort]);
    vi.mocked(gradeService.getImportContext).mockResolvedValue({
      cohort,
      classes: [],
      students: [],
      teachers: [],
    });
    vi.mocked(gradeService.getCohortSettings).mockResolvedValue(null);
    vi.mocked(gradeService.listExams).mockResolvedValue([]);
    vi.mocked(examArrangementService.listArrangements).mockResolvedValue([]);
    vi.mocked(examArrangementService.getInvigilationProfile).mockResolvedValue(null);
    vi.mocked(examArrangementService.getTeachingScheduleProfile).mockResolvedValue(null);
    vi.mocked(examArrangementService.getTeachingScheduleContext).mockResolvedValue({
      cohort: {
        key: "school:school-1",
        label: "全校",
        grade: "全校",
        classIds: [],
        studentCount: 0,
      },
      cohorts: [cohort],
      classCohortKeys: {},
      classes: [],
      students: [],
      teachers: [],
    });
    vi.mocked(examArrangementService.getContext).mockResolvedValue({
      cohort,
      classes: [],
      students: [],
      teachers: [],
    });
    vi.mocked(quotaService.getQuota).mockResolvedValue({
      teacherId: "teacher-1",
      creditBalance: 0,
      creditSettings: {
        donationCredits: { question: 1, examPaper: 1, lecture: 1, courseware: 1, material: 1 },
        capacityPerCredit: { question: 10, examPaper: 10, lecture: 10, courseware: 10, material: 10 },
      },
      resources: {
        question: { key: "question", used: 0, baseCapacity: 10_000, creditCapacityBonus: 0, effectiveDonations: 0, donationBonus: 0, capacity: 10_000, remaining: 10_000 },
        examPaper: { key: "examPaper", used: 0, baseCapacity: 1_000, creditCapacityBonus: 0, effectiveDonations: 0, donationBonus: 0, capacity: 1_000, remaining: 1_000 },
        lecture: { key: "lecture", used: 0, baseCapacity: 1_000, creditCapacityBonus: 0, effectiveDonations: 0, donationBonus: 0, capacity: 1_000, remaining: 1_000 },
        courseware: { key: "courseware", used: 0, baseCapacity: 1_000, creditCapacityBonus: 0, effectiveDonations: 0, donationBonus: 0, capacity: 1_000, remaining: 1_000 },
        material: { key: "material", used: 0, baseCapacity: 1_000, creditCapacityBonus: 0, effectiveDonations: 0, donationBonus: 0, capacity: 1_000, remaining: 1_000 },
      },
      exam: {
        examRoom: { key: "examRoom", remaining: 50 },
        invigilation: { key: "invigilation", remaining: 50 },
        gradeStatistics: { key: "gradeStatistics", remaining: 50 },
      },
    });
  });

  it("highlights the active cohort and collapses graduated cohorts that remain selectable", async () => {
    const user = userEvent.setup();
    const graduatedCohort: GradeCohort = {
      key: "grad-2025",
      label: "2025届高三",
      grade: "高三",
      gradYear: 2025,
      classIds: ["class-9"],
      studentCount: 12,
      graduated: true,
    };
    const activeCohort: GradeCohort = {
      key: "grad-2029",
      label: "2029届高一",
      grade: "高一",
      gradYear: 2029,
      classIds: ["class-1"],
      studentCount: 934,
      graduated: false,
    };
    vi.mocked(gradeService.listCohorts).mockResolvedValue([graduatedCohort, activeCohort]);
    vi.mocked(gradeService.getImportContext).mockImplementation(async (_schoolId, key) => ({
      cohort: key === activeCohort.key ? activeCohort : graduatedCohort,
      classes: [],
      students: [],
      teachers: [],
    }));

    render(
      <MemoryRouter initialEntries={["/my-exams/grades?cohort=grad-2029"]}>
        <MyExamsPage section="grades" />
      </MemoryRouter>,
    );

    const current = await screen.findByLabelText("当前所属年级");
    expect(current).toHaveTextContent("2029届高一（934 人）");
    expect(current).toHaveTextContent("当前在读");
    expect(screen.getByRole("button", { name: "选择年级 2029届高一（934 人）" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "选择年级 2025届高三（12 人）" })).not.toBeInTheDocument();

    const graduatedToggle = screen.getByRole("button", { name: "已毕业年级 (1)" });
    expect(graduatedToggle).toHaveAttribute("aria-expanded", "false");
    await user.click(graduatedToggle);
    expect(graduatedToggle).toHaveAttribute("aria-expanded", "true");

    // 展开后可以选择已毕业年级进行历史成绩统计。
    await user.click(screen.getByRole("button", { name: "选择年级 2025届高三（12 人）" }));
    await waitFor(() => expect(gradeService.getImportContext).toHaveBeenCalledWith("school-1", "grad-2025"));
    const graduatedCurrent = await screen.findByLabelText("当前所属年级");
    expect(graduatedCurrent).toHaveTextContent("2025届高三（12 人）");
    expect(graduatedCurrent).toHaveTextContent("已毕业");

    // 选中已毕业年级后仍可切回在读年级。
    await user.click(screen.getByRole("button", { name: "选择年级 2029届高一（934 人）" }));
    await waitFor(() => expect(gradeService.getImportContext).toHaveBeenCalledWith("school-1", "grad-2029"));
    expect(await screen.findByLabelText("当前所属年级")).toHaveTextContent("2029届高一（934 人）");
  });

  it("shows only configurations 1-3 in grade statistics", async () => {
    render(
      <MemoryRouter initialEntries={["/my-exams/grades"]}>
        <MyExamsPage section="grades" />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("grade-settings-editor")).toHaveAttribute("data-section", "settings");
  });

  it("defaults to an active cohort when graduated cohorts come first", async () => {
    const graduatedCohort: GradeCohort = {
      key: "grad-2025",
      label: "2025届高三",
      grade: "高三",
      gradYear: 2025,
      classIds: ["class-9"],
      studentCount: 12,
      graduated: true,
    };
    const activeCohort: GradeCohort = {
      key: "grad-2029",
      label: "2029届高一",
      grade: "高一",
      gradYear: 2029,
      classIds: ["class-1"],
      studentCount: 934,
      graduated: false,
    };
    vi.mocked(gradeService.listCohorts).mockResolvedValue([graduatedCohort, activeCohort]);
    vi.mocked(gradeService.getImportContext).mockImplementation(async (_schoolId, key) => ({
      cohort: key === activeCohort.key ? activeCohort : graduatedCohort,
      classes: [],
      students: [],
      teachers: [],
    }));

    render(
      <MemoryRouter initialEntries={["/my-exams/grades"]}>
        <MyExamsPage section="grades" />
      </MemoryRouter>,
    );

    expect(await screen.findByLabelText("当前所属年级")).toHaveTextContent("2029届高一（934 人）");
    expect(gradeService.getImportContext).toHaveBeenCalledWith("school-1", "grad-2029");
    expect(screen.getByRole("button", { name: "已毕业年级 (1)" }))
      .toHaveAttribute("aria-expanded", "false");
  });

  it("immediately reflects unsaved config-3 exam subject counts in the absence list", async () => {
    const user = userEvent.setup();
    const subjects = ["语文", "数学", "英语", "物理", "化学", "生物", "政治", "历史", "地理"];
    const settings = buildDefaultGradeSettings(subjects, ["class-1"]);
    const partialScores = Object.fromEntries(subjects.map((subject) => [
      subject,
      subject === "语文" || subject === "数学" || subject === "英语"
        || subject === "物理" || subject === "化学" || subject === "生物" ? 90 : null,
    ]));
    const exam: GradeExam = {
      id: "exam-1745",
      schoolId: "school-1",
      teacherId: "teacher-1",
      cohortKey: cohort.key,
      cohortLabel: cohort.label,
      name: "期中",
      sourceFileName: "scores.xlsx",
      sourceSheetName: "成绩",
      subjects,
      records: [{
        id: "score-1",
        studentId: "student-1",
        studentName: "缺考同学",
        studentNo: "202601",
        classId: "class-1",
        className: "高三(1)班",
        scores: partialScores,
        assignedScores: partialScores,
        rawTotal: null,
        assignedTotal: null,
        gradeRank: 0,
        classRank: 0,
      }],
      settings,
      createdAt: "2026-09-01T00:00:00Z",
      updatedAt: "2026-09-01T00:00:00Z",
    };
    vi.mocked(gradeService.listExams).mockResolvedValue([exam]);
    vi.mocked(gradeService.getCohortSettings).mockResolvedValue({
      id: "cohort-settings", schoolId: "school-1", cohortKey: cohort.key, cohortLabel: cohort.label,
      subjects, settings, updatedBy: "teacher-1", createdAt: exam.createdAt, updatedAt: exam.updatedAt,
    });
    vi.mocked(gradeService.getImportContext).mockResolvedValue({
      cohort,
      classes: [{
        id: "class-1", type: "school", schoolId: "school-1", name: "高三(1)班",
        grade: "高三", gradYear: 2026, studentCount: 1,
        createdBy: "teacher-1", createdAt: exam.createdAt,
      }],
      students: [],
      teachers: [],
    });

    render(
      <MemoryRouter initialEntries={["/my-exams/grades"]}>
        <MyExamsPage section="grades" />
      </MemoryRouter>,
    );

    const absence = await screen.findByLabelText("缺考学生与学科");
    expect(within(absence).getByText("缺考同学")).toBeInTheDocument();
    expect(within(absence).getByText("1 人")).toBeInTheDocument();

    // 未保存的配置3 门数调整应立即驱动缺考名单。
    await user.click(screen.getByRole("button", { name: "调整配置3门数" }));
    await waitFor(() => expect(within(absence).queryByText("缺考同学")).not.toBeInTheDocument());
    expect(within(absence).getByText("0 人")).toBeInTheDocument();
    expect(gradeService.saveCohortSettings).not.toHaveBeenCalled();
  });

  it("places the uploaded-exams hint below the source select row and keeps recycle controls with it", async () => {
    const settings = buildDefaultGradeSettings(["数学"], []);
    const exam: GradeExam = {
      id: "exam-1770", schoolId: "school-1", teacherId: "teacher-1",
      cohortKey: "grad-2026", cohortLabel: "2026届高三", name: "期中",
      sourceFileName: "scores.xlsx", sourceSheetName: "成绩",
      subjects: ["数学"], records: [], settings,
      createdAt: "2026-09-01T00:00:00Z", updatedAt: "2026-09-01T00:00:00Z",
    };
    vi.mocked(gradeService.listExams).mockResolvedValue([exam]);

    render(<MemoryRouter initialEntries={["/my-exams/grades"]}><MyExamsPage section="grades" /></MemoryRouter>);

    const source = await screen.findByRole("combobox", { name: "统计数据来源" });
    const scope = screen.getByRole("combobox", { name: "配置编辑范围" });
    const hint = screen.getByTestId("grade-source-hint");
    expect(hint).toHaveTextContent("已上传 1 次考试；未单独保存时沿用同届配置，保存后可独立调整本次统计。");

    const controlsGrid = source.closest(".grid");
    expect(controlsGrid).not.toBeNull();
    expect(controlsGrid).toContainElement(scope);
    expect(controlsGrid).not.toContainElement(hint);
    expect(source.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(scope.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(hint.parentElement as HTMLElement).getByRole("button", { name: /移入回收站/ })).toBeInTheDocument();
  });

  it("keeps the read-only badge on the hint row below the source selects", async () => {
    const settings = buildDefaultGradeSettings(["数学"], []);
    const exam: GradeExam = {
      id: "exam-1770-readonly", schoolId: "school-1", teacherId: "teacher-2",
      cohortKey: "grad-2026", cohortLabel: "2026届高三", name: "期中",
      sourceFileName: "scores.xlsx", sourceSheetName: "成绩",
      subjects: ["数学"], records: [], settings,
      createdAt: "2026-09-01T00:00:00Z", updatedAt: "2026-09-01T00:00:00Z",
    };
    vi.mocked(gradeService.listExams).mockResolvedValue([exam]);

    render(<MemoryRouter initialEntries={["/my-exams/grades"]}><MyExamsPage section="grades" /></MemoryRouter>);

    const hint = await screen.findByTestId("grade-source-hint");
    expect(within(hint.parentElement as HTMLElement).getByText("只读")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /移入回收站/ })).not.toBeInTheDocument();
  });

  it("saves this exam independently and switches to its saved configuration", async () => {
    const user = userEvent.setup();
    const settings = buildDefaultGradeSettings(["数学"], []);
    const exam: GradeExam = {
      id: "exam-1138", schoolId: "school-1", teacherId: "teacher-1",
      cohortKey: "grad-2026", cohortLabel: "2026届高三", name: "期中",
      sourceFileName: "scores.xlsx", sourceSheetName: "成绩",
      subjects: ["数学"], records: [], settings,
      createdAt: "2026-09-01T00:00:00Z", updatedAt: "2026-09-01T00:00:00Z",
    };
    const frozen: GradeExam = { ...exam, statisticsSavedAt: "2026-10-19T09:00:00Z" };
    vi.mocked(gradeService.listExams).mockResolvedValue([exam]);
    vi.mocked(gradeService.saveExamStatistics).mockResolvedValue(frozen);
    vi.mocked(gradeService.saveCohortSettings).mockImplementation(async (schoolId, teacherId, cohortKey, subjects, settings) => ({
      id: "cohort-settings", schoolId, cohortKey, cohortLabel: cohort.label, subjects, settings,
      updatedBy: teacherId, createdAt: exam.createdAt, updatedAt: exam.updatedAt,
    }));
    render(<MemoryRouter initialEntries={["/my-exams/grades"]}><MyExamsPage section="grades" /></MemoryRouter>);
    await user.click(await screen.findByRole("button", { name: "保存本次成绩统计" }));
    await waitFor(() => expect(gradeService.saveExamStatistics).toHaveBeenCalledWith(
      "exam-1138", expect.objectContaining({ classSubjects: [] }),
      expect.objectContaining({ comparisonExamIds: [] }),
    ));
    expect(gradeService.saveCohortSettings).toHaveBeenCalledWith(
      "school-1", "teacher-1", "grad-2026", expect.any(Array), expect.objectContaining({ templates: expect.any(Array) }),
    );
    expect(await screen.findByText(/已独立保存：/)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "配置编辑范围" })).toHaveValue("exam");
    expect(screen.getByRole("button", { name: "保存同届配置以复用" })).toBeDisabled();
    await user.selectOptions(screen.getByRole("combobox", { name: "配置编辑范围" }), "cohort");
    expect(screen.getByRole("button", { name: "保存同届配置以复用" })).toBeEnabled();
  });

  it("does not expose the saved settings editor for a locked exam", async () => {
    const settings = buildDefaultGradeSettings(["数学"], []);
    vi.mocked(gradeService.listExams).mockResolvedValue([{
      id: "locked-1138", schoolId: "school-1", teacherId: "teacher-2",
      cohortKey: "grad-2026", cohortLabel: "2026届高三", name: "期中",
      sourceFileName: "scores.xlsx", sourceSheetName: "成绩",
      subjects: ["数学"], records: [], settings, statisticsSavedAt: undefined,
      accessControl: { locked: true, passwordProtected: true },
      createdAt: "2026-09-01T00:00:00Z", updatedAt: "2026-09-01T00:00:00Z",
    }]);
    render(<MemoryRouter initialEntries={["/my-exams/grades"]}><MyExamsPage section="grades" /></MemoryRouter>);
    expect(await screen.findByText("成绩统计已设置访问密码")).toBeInTheDocument();
    expect(screen.queryByTestId("grade-settings-editor")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "保存本次成绩统计" })).not.toBeInTheDocument();
  });

  it("allows ordinary school teachers to view grades without exam-management controls", async () => {
    const viewerAffiliation = { ...affiliation, roles: ["teacher"] as TeacherAffiliation["roles"] };
    useAuthStore.setState({
      teacher: {
        id: "teacher-2",
        name: "普通教师",
        schoolId: "school-1",
        subject: "语文",
        role: "teacher",
        roles: ["teacher"],
      } as Teacher,
      getCurrentAffiliation: () => viewerAffiliation,
    });

    render(
      <MemoryRouter initialEntries={["/my-exams/grades"]}>
        <MyExamsPage section="grades" />
      </MemoryRouter>,
    );

    expect(await screen.findByText("尚未上传该年级成绩")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /成绩统计/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /考场布置/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "导入成绩" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "保存年级配置" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("grade-settings-editor")).not.toBeInTheDocument();
  });

  it("shows 排课表 after grade statistics and uses 我的教务 as the page title", async () => {
    render(
      <MemoryRouter initialEntries={["/my-exams/invigilation"]}>
        <MyExamsPage section="invigilation" />
      </MemoryRouter>,
    );

    expect(await screen.findByText("暂无监考表")).toBeInTheDocument();
    expect(screen.getByText("我的教务")).toBeInTheDocument();
    const tabLinks = screen.getAllByRole("link").slice(0, 4);
    expect(tabLinks.map((link) => link.textContent?.trim())).toEqual([
      "考场布置剩余 50 次",
      "监考表剩余 50 次",
      "成绩统计剩余 50 次",
      "排课表",
    ]);
    expect(screen.queryByText("成绩处理")).not.toBeInTheDocument();
  });

  it("renders the four scheduling configurations", async () => {
    render(
      <MemoryRouter initialEntries={["/my-exams/schedule"]}>
        <MyExamsPage section="schedule" />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "配置一、教师分工表" })).toBeInTheDocument();
    expect(screen.queryByLabelText("选择排课年级")).not.toBeInTheDocument();
    expect(screen.getByLabelText("选择排课学年")).toBeInTheDocument();
    expect(screen.getByLabelText("选择排课学期")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "配置二、年级学科课时" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "配置三、学科配置要求" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "配置四、教师要求" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /表一、课表/ })).toBeInTheDocument();
  });

  it("builds a print-room statistics table from a saved room arrangement", async () => {
    const observers: Array<{ callback: IntersectionObserverCallback; targets: Element[] }> = [];
    class MockPointerEvent extends MouseEvent {
      readonly pointerId: number;
      constructor(type: string, init: MouseEventInit & { pointerId?: number } = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
      }
    }
    class MockIntersectionObserver {
      readonly root = null;
      readonly rootMargin = "0px";
      readonly thresholds = [0.08];
      readonly callback: IntersectionObserverCallback;
      readonly targets: Element[] = [];
      constructor(callback: IntersectionObserverCallback) {
        this.callback = callback;
        observers.push(this);
      }
      disconnect() {}
      observe(target: Element) { this.targets.push(target); }
      takeRecords(): IntersectionObserverEntry[] { return []; }
      unobserve() {}
    }
    vi.stubGlobal("PointerEvent", MockPointerEvent);
    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

    const savedArrangement: ExamArrangement = {
      id: "arrangement-1",
      schoolId: "school-1",
      teacherId: "teacher-1",
      cohortKey: cohort.key,
      cohortLabel: cohort.label,
      name: "高三期中考试",
      examDate: "2026-10-20",
      mode: "combination",
      subjectSetupMode: "selection",
      subjects: ["语文", "数学", "英语", "物理", "化学", "生物"],
      separateSubjects: [],
      rooms: [
        { id: "room-1", name: "1考场", number: "1考场", location: "高三1班教室", capacity: 40 },
        { id: "room-2", name: "2考场", number: "2考场", location: "高三1班教室", capacity: 40 },
      ],
      classRules: [],
      studentSubjects: [
        { studentId: "student-1", subjects: ["语文", "数学", "英语", "物理", "化学", "生物"] },
        { studentId: "student-2", subjects: ["语文", "数学", "英语", "物理", "化学", "生物"] },
      ],
      assignments: [{
        id: "combined:student-1",
        studentId: "student-1",
        studentName: "学生甲",
        studentNo: "001",
        classId: "class-1",
        className: "高三（1）班",
        subjectLabel: "语文 / 数学 / 英语 / 物理 / 化学 / 生物",
        sessionKey: "combined",
        roomId: "room-1",
        roomName: "1考场",
        roomNumber: "1考场",
        roomLocation: "高三1班教室",
        seatNo: 1,
        admissionNo: "20261020010001",
      }, {
        id: "combined:student-2",
        studentId: "student-2",
        studentName: "学生乙",
        studentNo: "002",
        classId: "class-1",
        className: "高三（1）班",
        subjectLabel: "语文 / 数学 / 英语",
        sessionKey: "combined",
        roomId: "room-2",
        roomName: "2考场",
        roomNumber: "2考场",
        roomLocation: "高三1班教室",
        seatNo: 1,
        admissionNo: "20261020020001",
      }],
      invigilation: {
        teachers: [
          { id: "teacher-chinese-1", name: "语文教师甲", subject: "语文" },
          { id: "teacher-chinese-2", name: "语文教师乙", subject: "语文" },
          { id: "teacher-leader", name: "年级领导", subject: "数学", isLeader: true },
        ],
        subjectTimes: [{
          subject: "语文",
          date: "2026-10-20",
          period: "evening",
          time: "18:30",
          durationMinutes: 120,
        }, {
          subject: "数学",
          date: "2026-10-20",
          period: "evening",
          time: "20:40",
          durationMinutes: 60,
        }],
        patrolTeacherIds: ["teacher-leader"],
        overrides: {},
      },
      createdAt: "2026-08-16T00:00:00.000Z",
      updatedAt: "2026-08-16T00:00:00.000Z",
    };
    vi.mocked(examArrangementService.listArrangements).mockResolvedValue([savedArrangement]);

    render(
      <MemoryRouter initialEntries={[`/my-exams/invigilation?cohort=${cohort.key}`]}>
        <MyExamsPage section="invigilation" />
      </MemoryRouter>,
    );

    const tableOneHeading = await screen.findByRole("heading", { name: "表一、文印室统计表" });
    expect(screen.getByLabelText("选择文印室统计表考试")).toHaveDisplayValue("高三期中考试 · 2026-10-20");
    expect(screen.getAllByText("高三1班教室").length).toBeGreaterThan(0);
    const printRoomTable = within(tableOneHeading.closest(".card-base") as HTMLElement);
    expect(printRoomTable.queryByRole("rowheader", { name: "组合" })).not.toBeInTheDocument();
    for (const subject of ["语文", "数学", "英语", "物理", "化学", "生物"]) {
      expect(printRoomTable.getByRole("rowheader", { name: subject })).toBeInTheDocument();
    }
    expect(printRoomTable.queryByRole("rowheader", { name: "语数外" })).not.toBeInTheDocument();
    const physicsRow = printRoomTable.getByRole("rowheader", { name: "物理" }).closest("tr") as HTMLElement;
    const roomCells = within(physicsRow).getAllByRole("cell");
    expect(roomCells[0]).toHaveTextContent("1");
    expect(roomCells[1]).toHaveClass("bg-ink-100");
    expect(roomCells[1]).toHaveTextContent("");
    const tableTwoHeading = screen.getByRole("heading", { name: "表二、监考表" });
    const invigilationCard = tableTwoHeading.closest(".card-base");
    expect(invigilationCard).not.toBeNull();
    const invigilationTable = within(invigilationCard as HTMLElement);
    const wrappedLocationHeader = invigilationTable.getByRole("columnheader", { name: "高三1班教室" });
    expect(wrappedLocationHeader).not.toHaveAttribute("colspan");
    expect(within(wrappedLocationHeader).getByText("高三1班")).toBeInTheDocument();
    expect(within(wrappedLocationHeader).getByText("教室")).toBeInTheDocument();
    expect(invigilationTable.getByRole("columnheader", { name: "1考场、2考场" })).toBeInTheDocument();
    expect(invigilationTable.getByRole("columnheader", { name: "巡考" })).toHaveAttribute("rowspan", "3");
    expect(invigilationTable.queryByRole("button", { name: /调整考场列宽/ })).not.toBeInTheDocument();
    expect(wrappedLocationHeader).toHaveStyle({ width: "52px" });
    expect(invigilationTable.getByRole("cell", { name: "2026-10-20 星期二" })).toHaveAttribute("rowspan", "2");
    expect(invigilationTable.getByRole("cell", { name: "晚上" })).toHaveAttribute("rowspan", "2");
    expect(invigilationTable.getByRole("cell", { name: "18:30–20:30" })).toBeInTheDocument();
    expect(invigilationTable.getAllByRole("checkbox", { name: /高三1班教室监考单元格/ })).toHaveLength(2);
    expect(invigilationTable.getByRole("button", { name: "年级领导" })).toBeInTheDocument();
    const durationCard = screen.getByRole("region", { name: "监考时长面板" });
    expect(within(durationCard).queryByRole("button", { name: "选择监考教师 年级领导" })).not.toBeInTheDocument();
    expect(invigilationTable.queryByRole("slider", { name: "单独调整场外监考列宽" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "保存监考表" })).toBeInTheDocument();
    const teachersHeading = screen.getByRole("heading", { name: "配置一、监考老师名单" });
    const teacherConfigCard = teachersHeading.closest(".card-base");
    expect(teacherConfigCard).not.toBeNull();
    expect(durationCard).not.toBeNull();
    const teacherConfig = within(teacherConfigCard as HTMLElement);
    const durationTable = within(durationCard as HTMLElement);
    expect(teacherConfig.getAllByRole("checkbox", { name: /场外$/ })).toHaveLength(3);
    expect(teacherConfig.getAllByRole("checkbox", { name: /巡考$/ })).toHaveLength(3);
    expect(teacherConfig.queryByText("备课组长")).not.toBeInTheDocument();
    expect(teacherConfig.queryByText("领导", { exact: true })).not.toBeInTheDocument();
    expect(teacherConfig.getByText("累计范围（勾选往期监考表）")).toBeInTheDocument();
    expect(durationTable.queryByText("累计范围（勾选往期监考表）")).not.toBeInTheDocument();

    const timesHeading = screen.getByRole("heading", { name: "配置二、考试时间配置" });
    const timesCard = timesHeading.closest(".card-base");
    expect(timesCard).not.toBeNull();
    const timesConfig = within(timesCard as HTMLElement);
    const chineseSubjectBefore = timesConfig.getByText("语文");
    const mathSubjectBefore = timesConfig.getByText("数学");
    expect(chineseSubjectBefore.compareDocumentPosition(mathSubjectBefore) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.change(timesConfig.getByLabelText("数学考试时刻"), { target: { value: "17:00" } });
    const chineseSubjectAfter = timesConfig.getByText("语文");
    const mathSubjectAfter = timesConfig.getByText("数学");
    expect(mathSubjectAfter.compareDocumentPosition(chineseSubjectAfter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "下载导入模板" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "上传 Excel" })).toBeInTheDocument();
    expect(screen.queryByLabelText("批量添加")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "批量加入" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "本学科优先" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "时长优先" })).toBeInTheDocument();
    expect(tableOneHeading.compareDocumentPosition(tableTwoHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tableOneHeading.compareDocumentPosition(teachersHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(teachersHeading.compareDocumentPosition(timesHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(timesHeading.compareDocumentPosition(tableTwoHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tableTwoHeading.compareDocumentPosition(durationCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(teacherConfig.getByRole("columnheader", { name: "往期累计" })).toBeInTheDocument();
    expect(teacherConfig.queryByLabelText("教师姓名 1")).not.toBeInTheDocument();
    fireEvent.click(teacherConfig.getByRole("button", { name: "增加老师" }));
    expect(screen.getByRole("heading", { name: "增加老师" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("老师姓名"), { target: { value: "地理老师乙" } });
    fireEvent.change(screen.getByLabelText("任教学科"), { target: { value: "地理" } });
    fireEvent.click(screen.getByRole("button", { name: "确认增加" }));
    expect(teacherConfig.getByLabelText("监考老师人数统计")).toHaveTextContent("共有老师 4 名");
    expect(teacherConfig.getByText("地理老师乙")).toBeInTheDocument();
    expect(teacherConfig.getByText("语文教师甲")).toBeInTheDocument();
    expect(teacherConfig.getByRole("columnheader", { name: "是否在同一天" })).toBeInTheDocument();
    expect(teacherConfig.getByRole("columnheader", { name: "是否请假" })).toBeInTheDocument();
    expect(teacherConfig.getByRole("columnheader", { name: "备注" })).toBeInTheDocument();
    expect(teacherConfig.getByLabelText("语文教师甲是否在同一天")).toHaveValue("yes");
    expect(teacherConfig.getByLabelText("语文教师甲是否请假")).not.toBeChecked();
    expect(durationTable.queryByLabelText("语文教师甲是否在同一天")).not.toBeInTheDocument();
    const footerNote = invigilationTable.getByLabelText("监考表年级说明");
    fireEvent.change(footerNote, { target: { value: "第一行\n第二行" } });
    expect(footerNote).toHaveValue("第一行\n第二行");
    fireEvent.change(teacherConfig.getByLabelText("语文教师甲监考备注"), { target: { value: "第一场后换教室" } });
    expect(durationTable.getByText("第一场后换教室")).toBeInTheDocument();
    const chineseRoomCell = invigilationTable.getByRole("checkbox", { name: "选择 语文 高三1班教室监考单元格" }).closest("td");
    expect(chineseRoomCell).toHaveTextContent("1考场：语1人");
    expect(chineseRoomCell).toHaveTextContent("2考场：语1人");

    const tableObserver = observers.find((observer) => observer.targets.some((target) => target.contains(tableTwoHeading)));
    const tableObserverTarget = tableObserver?.targets.find((target) => target.contains(tableTwoHeading));
    expect(tableObserver).toBeDefined();
    expect(tableObserverTarget).toBeDefined();
    act(() => {
      tableObserver?.callback([
        { isIntersecting: true, target: tableObserverTarget } as IntersectionObserverEntry,
      ], tableObserver as unknown as IntersectionObserver);
    });
    const leftDragHandle = await screen.findByRole("button", { name: "从左上角拖动监考时长面板" });
    const rightDragHandle = screen.getByRole("button", { name: "从右上角拖动监考时长面板" });
    const floatingPanel = durationCard.closest(".fixed") as HTMLElement | null;
    expect(floatingPanel).not.toBeNull();
    expect(floatingPanel).toHaveClass("z-50");
    Object.defineProperty(wrappedLocationHeader, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ left: 120, right: 420, top: 120, bottom: 180, width: 300, height: 60, x: 120, y: 120, toJSON: () => ({}) }),
    });
    fireEvent.resize(window);
    expect(floatingPanel).toHaveStyle({ width: "300px" });
    expect(leftDragHandle.parentElement).toBe(floatingPanel);
    expect(rightDragHandle.parentElement).toBe(floatingPanel);

    Object.defineProperties(leftDragHandle, {
      setPointerCapture: { value: vi.fn(), configurable: true },
      hasPointerCapture: { value: vi.fn(() => true), configurable: true },
      releasePointerCapture: { value: vi.fn(), configurable: true },
    });
    const originalLeft = floatingPanel?.style.left;
    fireEvent.pointerDown(leftDragHandle, { pointerId: 1, button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(leftDragHandle, { pointerId: 1, clientX: 140, clientY: 125 });
    expect(floatingPanel?.style.left).not.toBe(originalLeft);
    fireEvent.pointerUp(leftDragHandle, { pointerId: 1, clientX: 140, clientY: 125 });

    const collapseButton = within(durationCard as HTMLElement).getByRole("button", { name: "收起面板" });
    expect(collapseButton).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(collapseButton);
    expect(within(durationCard as HTMLElement).queryByRole("columnheader", { name: "姓名" })).not.toBeInTheDocument();
    expect(within(durationCard as HTMLElement).queryByText("自动排表先应用基本要求")).not.toBeInTheDocument();
    expect(durationCard).toHaveClass("p-3");
    const expandButton = within(durationCard as HTMLElement).getByRole("button", { name: "展开面板" });
    expect(expandButton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(expandButton);
    expect(within(durationCard as HTMLElement).getByRole("columnheader", { name: "姓名" })).toBeInTheDocument();
    expect(within(durationCard as HTMLElement).queryByRole("heading", { name: "监考时长" })).not.toBeInTheDocument();
    fireEvent.click(within(durationCard as HTMLElement).getByRole("button", { name: "最长" }));
    expect(within(durationCard as HTMLElement).getByRole("button", { name: "最长" })).toHaveAttribute("aria-pressed", "true");
    expect(within(durationCard as HTMLElement).getByLabelText("最长监考老师名单")).not.toHaveTextContent("年级领导");
    fireEvent.click(within(durationCard as HTMLElement).getByRole("button", { name: "最短" }));
    expect(within(durationCard as HTMLElement).getByRole("button", { name: "最短" })).toHaveAttribute("aria-pressed", "true");
    const shortestNames = within(durationCard as HTMLElement).getByLabelText("最短监考老师名单");
    expect(within(shortestNames).getAllByRole("button", { name: /选择最短监考教师/ }).length).toBeGreaterThan(0);
    expect(within(durationCard as HTMLElement).getByLabelText("最长监考老师名单")).toBeVisible();
  });

  it("accumulates selected previous invigilation durations", async () => {
    const baseArrangement: ExamArrangement = {
      id: "current",
      schoolId: "school-1",
      teacherId: "teacher-1",
      cohortKey: cohort.key,
      cohortLabel: cohort.label,
      name: "十月月考",
      examDate: "2026-10-20",
      mode: "subject",
      subjectSetupMode: "all",
      subjects: ["数学"],
      separateSubjects: ["数学"],
      rooms: [{ id: "room-1", name: "1考场", number: "1考场", location: "一楼", capacity: 40 }],
      classRules: [],
      studentSubjects: [{ studentId: "student-1", subjects: ["数学"] }],
      assignments: [{
        id: "math:student-1",
        studentId: "student-1",
        studentName: "学生甲",
        studentNo: "001",
        classId: "class-1",
        className: "高三（1）班",
        subjectLabel: "数学",
        sessionKey: "数学",
        roomId: "room-1",
        roomName: "1考场",
        roomNumber: "1考场",
        roomLocation: "一楼",
        seatNo: 1,
        admissionNo: "001",
      }],
      invigilation: {
        teachers: [{ id: "teacher-math", name: "张老师", subject: "数学" }],
        subjectTimes: [{ subject: "数学", date: "2026-10-20", period: "morning", time: "08:00", durationMinutes: 90 }],
        overrides: {},
      },
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
    };
    const previousArrangement: ExamArrangement = {
      ...baseArrangement,
      id: "previous",
      name: "九月月考",
      examDate: "2026-09-20",
      invigilation: {
        teachers: [
          { id: "teacher-math", name: "张老师", subject: "数学", isPrepLeader: true },
          { id: "teacher-math-2", name: "李老师", subject: "数学" },
        ],
        subjectTimes: [{ subject: "数学", date: "2026-09-20", period: "morning", time: "08:00", durationMinutes: 120 }],
        overrides: {},
      },
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    };
    vi.mocked(examArrangementService.listArrangements).mockResolvedValue([baseArrangement, previousArrangement]);

    render(
      <MemoryRouter initialEntries={[`/my-exams/invigilation?cohort=${cohort.key}`]}>
        <MyExamsPage section="invigilation" />
      </MemoryRouter>,
    );

    const teachersHeading = await screen.findByRole("heading", { name: "配置一、监考老师名单" });
    const durationCard = screen.getByRole("region", { name: "监考时长面板" });
    const teachersCard = teachersHeading.closest(".card-base");
    expect(teachersCard).not.toBeNull();
    expect(durationCard).not.toBeNull();
    expect(examArrangementService.getInvigilationProfile).not.toHaveBeenCalled();
    expect(within(teachersCard as HTMLElement).getByLabelText("监考老师人数统计")).toHaveTextContent("共有老师 1 名");
    expect(within(teachersCard as HTMLElement).queryByText("李老师")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "复用名单" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "复用时间配置" })).toBeEnabled();
    expect(within(teachersCard as HTMLElement).getByLabelText("累计 九月月考")).toBeInTheDocument();
    expect(within(durationCard as HTMLElement).queryByLabelText("累计 九月月考")).not.toBeInTheDocument();
    expect(await screen.findAllByText("1 小时 30 分钟")).toHaveLength(2);
    fireEvent.click(screen.getByLabelText("累计 九月月考"));
    expect(await within(teachersCard as HTMLElement).findByText("2 小时")).toBeInTheDocument();
    expect(await screen.findByText("3 小时 30 分钟")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "复用名单" }));
    expect(screen.getByRole("heading", { name: "复用监考老师名单" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /九月月考/ }));
    expect(within(teachersCard as HTMLElement).getByLabelText("监考老师人数统计")).toHaveTextContent("共有老师 2 名");
    expect(within(teachersCard as HTMLElement).getByText("李老师")).toBeInTheDocument();

    expect(screen.getByLabelText("数学考试日期")).toHaveValue("2026-10-20");
    fireEvent.click(screen.getByRole("button", { name: "复用时间配置" }));
    expect(screen.getByRole("heading", { name: "复用考试时间配置" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /九月月考/ }));
    expect(screen.getByLabelText("数学考试日期")).toHaveValue("2026-09-20");
    expect(screen.getByLabelText("数学考试时长")).toHaveClass("[appearance:textfield]");
  });

  it("assigns teachers by selecting cells and can swap two existing assignments", async () => {
    const user = userEvent.setup();
    const arrangement: ExamArrangement = {
      id: "arrangement-invigilation-1",
      schoolId: "school-1",
      teacherId: "teacher-1",
      cohortKey: cohort.key,
      cohortLabel: cohort.label,
      name: "高三期中考试",
      examDate: "2026-10-20",
      mode: "combination",
      subjectSetupMode: "selection",
      subjects: ["数学"],
      separateSubjects: [],
      rooms: [
        { id: "room-1", name: "1考场", number: "1考场", location: "4107", capacity: 40 },
        { id: "room-2", name: "2考场", number: "2考场", location: "4108", capacity: 40 },
      ],
      classRules: [],
      studentSubjects: [
        { studentId: "student-1", subjects: ["数学"] },
        { studentId: "student-2", subjects: ["数学"] },
      ],
      assignments: [
        {
          id: "combined:student-1",
          studentId: "student-1",
          studentName: "学生甲",
          studentNo: "001",
          classId: "class-1",
          className: "高三（1）班",
          subjectLabel: "数学",
          sessionKey: "combined",
          roomId: "room-1",
          roomName: "1考场",
          roomNumber: "1考场",
          roomLocation: "4107",
          seatNo: 1,
          admissionNo: "20261020010001",
        },
        {
          id: "combined:student-2",
          studentId: "student-2",
          studentName: "学生乙",
          studentNo: "002",
          classId: "class-1",
          className: "高三（1）班",
          subjectLabel: "数学",
          sessionKey: "combined",
          roomId: "room-2",
          roomName: "2考场",
          roomNumber: "2考场",
          roomLocation: "4108",
          seatNo: 1,
          admissionNo: "20261020020001",
        },
      ],
      invigilation: {
        teachers: [
          { id: "invigilator-1", name: "张老师", subject: "数学" },
          { id: "invigilator-2", name: "李老师", subject: "数学" },
        ],
        subjectTimes: [{ subject: "数学", date: "2026-10-20", period: "morning", time: "08:00", durationMinutes: 120 }],
        overrides: {
          "2026-10-20|morning|08:00|数学": {
            roomTeacherIds: { "room-1": null },
            outsideTeacherId: null,
          },
        },
      },
      createdAt: "2026-08-16T00:00:00.000Z",
      updatedAt: "2026-08-16T00:00:00.000Z",
    };
    vi.mocked(examArrangementService.listArrangements).mockResolvedValue([arrangement]);

    render(
      <MemoryRouter initialEntries={[`/my-exams/invigilation?cohort=${cohort.key}`]}>
        <MyExamsPage section="invigilation" />
      </MemoryRouter>,
    );

    const roomOne = await screen.findByRole("checkbox", { name: "选择 数学 4107监考单元格" });
    const roomTwo = screen.getByRole("checkbox", { name: "选择 数学 4108监考单元格" });
    expect(screen.queryByRole("combobox", { name: "数学 1考场监考教师" })).not.toBeInTheDocument();

    expect(roomOne.closest("td")).toHaveTextContent("空缺");
    expect(roomTwo.closest("td")).toHaveTextContent("李老师");
    await user.click(screen.getByRole("button", { name: "选择监考教师 李老师" }));
    expect(roomTwo.closest("td")).toHaveClass("bg-[#fff86b]");

    await user.click(roomOne);
    await user.click(screen.getByRole("button", { name: "选择监考教师 张老师" }));
    expect(roomOne.closest("td")).toHaveTextContent("张老师");
    expect(roomTwo.closest("td")).toHaveTextContent("李老师");

    await user.click(screen.getByRole("button", { name: "时长优先" }));
    // Both teachers have their own-subject slots before duration balancing.
    expect(roomOne.closest("td")).toHaveTextContent("张老师");
    expect(roomTwo.closest("td")).toHaveTextContent("李老师");

    await user.click(screen.getByRole("button", { name: "最长" }));
    const longestCandidates = within(screen.getByLabelText("最长监考老师名单"))
      .getAllByRole("button", { name: /选择最长监考教师/ });
    expect(longestCandidates).toHaveLength(2);
    const cellForTeacher = (name: string) => [roomOne, roomTwo]
      .find((checkbox) => checkbox.closest("td")?.textContent?.includes(name))?.closest("td");
    const firstLongestCell = cellForTeacher(longestCandidates[0].textContent || "");
    const secondLongestCell = cellForTeacher(longestCandidates[1].textContent || "");
    // Both teachers have the same duration, so they appear in both rankings.
    // The two independent defaults select the first teacher in each group.
    expect(firstLongestCell).toHaveClass("bg-amber-200");
    expect(longestCandidates[0]).toHaveClass("ring-2", "ring-amber-500");
    await user.click(screen.getByRole("button", { name: "最短" }));
    const shortestCandidates = within(screen.getByLabelText("最短监考老师名单"))
      .getAllByRole("button", { name: /选择最短监考教师/ });
    expect(shortestCandidates).toHaveLength(2);
    expect(shortestCandidates[0]).toHaveClass("ring-2", "ring-sky-500");
    expect(firstLongestCell).toHaveClass("bg-gradient-to-r", "from-amber-200", "to-sky-200");

    // Changing the longest selection does not clear or move the shortest one.
    await user.click(longestCandidates[1]);
    expect(longestCandidates[0]).not.toHaveClass("ring-amber-500");
    expect(longestCandidates[1]).toHaveClass("ring-amber-500");
    expect(shortestCandidates[0]).toHaveClass("ring-sky-500");
    expect(firstLongestCell).toHaveClass("bg-sky-200");
    expect(firstLongestCell).not.toHaveClass("bg-[#fff86b]");
    expect(secondLongestCell).toHaveClass("bg-amber-200");

    // Changing the shortest selection does not clear or move the longest one.
    await user.click(shortestCandidates[1]);
    expect(shortestCandidates[0]).not.toHaveClass("ring-sky-500");
    expect(shortestCandidates[1]).toHaveClass("ring-sky-500");
    expect(longestCandidates[1]).toHaveClass("ring-amber-500");
    expect(secondLongestCell).toHaveClass("bg-gradient-to-r", "from-amber-200", "to-sky-200");
    expect(firstLongestCell).not.toHaveClass("bg-sky-200");

    await user.click(shortestCandidates[0]);
    expect(firstLongestCell).toHaveClass("bg-sky-200");
    expect(secondLongestCell).toHaveClass("bg-amber-200");

    await user.click(screen.getByRole("button", { name: "最长" }));
    expect(firstLongestCell).toHaveClass("bg-sky-200");
    expect(secondLongestCell).not.toHaveClass("bg-amber-200");
    await user.click(screen.getByRole("button", { name: "最长" }));
    expect(firstLongestCell).toHaveClass("bg-gradient-to-r", "from-amber-200", "to-sky-200");
    expect(within(screen.getByLabelText("最长监考老师名单"))
      .getAllByRole("button", { name: /选择最长监考教师/ })[0]).toHaveClass("ring-amber-500");

    await user.click(roomOne);
    await user.click(roomTwo);
    await user.click(screen.getByRole("button", { name: "是否交换" }));

    expect(roomOne.closest("td")).toHaveTextContent("李老师");
    expect(roomTwo.closest("td")).toHaveTextContent("张老师");
  });

  it("keeps other invigilation cells unchanged when replacing one teacher", async () => {
    const user = userEvent.setup();
    const arrangement: ExamArrangement = {
      id: "arrangement-invigilation-stable-replace",
      schoolId: "school-1",
      teacherId: "teacher-1",
      cohortKey: cohort.key,
      cohortLabel: cohort.label,
      name: "高三期中考试",
      examDate: "2026-10-20",
      mode: "combination",
      subjectSetupMode: "selection",
      subjects: ["数学", "物理"],
      separateSubjects: [],
      rooms: [{ id: "room-1", name: "1考场", number: "1考场", location: "4107", capacity: 40 }],
      classRules: [],
      studentSubjects: [{ studentId: "student-1", subjects: ["数学", "物理"] }],
      assignments: [{
        id: "combined:student-1",
        studentId: "student-1",
        studentName: "学生甲",
        studentNo: "001",
        classId: "class-1",
        className: "高三（1）班",
        subjectLabel: "数学 / 物理",
        sessionKey: "combined",
        roomId: "room-1",
        roomName: "1考场",
        roomNumber: "1考场",
        roomLocation: "4107",
        seatNo: 1,
        admissionNo: "20261020010001",
      }],
      invigilation: {
        teachers: [
          { id: "invigilator-a", name: "A老师", subject: "数学" },
          { id: "invigilator-b", name: "B老师", subject: "物理" },
        ],
        subjectTimes: [
          { subject: "数学", date: "2026-10-20", period: "morning", time: "08:00", durationMinutes: 120 },
          { subject: "物理", date: "2026-10-20", period: "afternoon", time: "14:00", durationMinutes: 120 },
        ],
        overrides: {
          "2026-10-20|morning|08:00|数学": { roomTeacherIds: {}, outsideTeacherId: null },
          "2026-10-20|afternoon|14:00|物理": { roomTeacherIds: {}, outsideTeacherId: null },
        },
      },
      createdAt: "2026-08-16T00:00:00.000Z",
      updatedAt: "2026-08-16T00:00:00.000Z",
    };
    vi.mocked(examArrangementService.listArrangements).mockResolvedValue([arrangement]);

    render(
      <MemoryRouter initialEntries={[`/my-exams/invigilation?cohort=${cohort.key}`]}>
        <MyExamsPage section="invigilation" />
      </MemoryRouter>,
    );

    const mathRoomCell = await screen.findByRole("checkbox", { name: "选择 数学 4107监考单元格" });
    const physicsRoomCell = screen.getByRole("checkbox", { name: "选择 物理 4107监考单元格" });
    expect(mathRoomCell.closest("td")).toHaveTextContent("A老师");
    expect(physicsRoomCell.closest("td")).toHaveTextContent("B老师");

    await user.click(mathRoomCell);
    await user.click(screen.getByRole("button", { name: "选择监考教师 B老师" }));

    expect(mathRoomCell.closest("td")).toHaveTextContent("B老师");
    expect(physicsRoomCell.closest("td")).toHaveTextContent("B老师");

    // A老师 now has the shortest cumulative duration. Clicking a name in the
    // schedule must select its cell, even without using its tiny checkbox.
    await user.click(screen.getByRole("button", { name: "最短" }));
    const shortestNames = screen.getByLabelText("最短监考老师名单");
    const shortestTeacher = within(shortestNames).getByRole("button", { name: "选择最短监考教师 A老师" });
    expect(screen.getByRole("button", { name: "选择监考教师 A老师" })).toHaveClass("bg-sky-200");
    await user.click(within(mathRoomCell.closest("td") as HTMLElement).getByRole("button", { name: "B老师" }));
    expect(mathRoomCell).toBeChecked();
    await user.click(shortestTeacher);
    expect(mathRoomCell.closest("td")).toHaveTextContent("A老师");
    expect(physicsRoomCell.closest("td")).toHaveTextContent("B老师");
    expect(mathRoomCell).not.toBeChecked();
  });
});
