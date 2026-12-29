import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import QuestionBankPage from "@/pages/question-bank/QuestionBankPage";
import { clearResourceCache, resourceCacheKey, writeResourceCache } from "@/lib/resource-cache";
import { useAuthStore } from "@/stores/auth";
import { questionService } from "@/services/question";
import { knowledgeService } from "@/services/knowledge";
import { basketService } from "@/services/basket";
import { classService } from "@/services/class";
import { studentInteractionService } from "@/services/studentInteraction";
import { prepService } from "@/services/prep";
import { quotaService } from "@/services/quota";
import { analyticsService, inferScore } from "@/services/analytics";
import { lectureService } from "@/services/lecture";
import { examPaperService } from "@/services/examPaper";
import { useTagPrefsStore } from "@/stores/tagPrefs";
import { openPage } from "@/lib/navigation";
import type { AnswerRecord, ExamPaper, Lecture, Question, SchoolClass, Student, Teacher, TreeNode } from "@/types";

vi.mock("@/lib/navigation", () => ({
  openPage: vi.fn(),
}));

vi.mock("@/hooks/useSchoolResourceOptions", () => ({
  useSchoolResourceOptions: () => ({
    gradeOptions: [],
    schoolYearOptions: [],
    semesterOptions: [],
  }),
}));

vi.mock("@/hooks/useQuestionTypeOptions", () => ({
  useQuestionTypeOptions: () => ({
    options: [],
    getLabel: (value: string) => value,
  }),
}));

vi.mock("@/hooks/useQuestionMetadataOptions", () => {
  const normalizeCategory = (value: string) => value;
  const expandCategoryFilter = (values: string[]) => values;
  return {
    useQuestionMetadataOptions: () => ({
      sourceOptions: [],
      categoryOptions: [],
      getSourceLabel: (value: string) => value,
      getCategoryLabel: (value: string) => value,
      normalizeCategory,
      expandCategoryFilter,
    }),
  };
});

vi.mock("@/components/tree/SearchableTree", () => ({
  SearchableTree: ({
    data,
    editable = false,
    onDataChange,
    onCheck,
    cascadeCheck = true,
    includeDescendantCounts = true,
    showCount = true,
    showDoneCount = false,
    showPendingCount = false,
    showBasketCount = false,
    headerActions,
  }: {
    data: TreeNode;
    editable?: boolean;
    onDataChange?: (data: TreeNode) => void;
    onCheck?: (ids: string[]) => void;
    cascadeCheck?: boolean;
    includeDescendantCounts?: boolean;
    showCount?: boolean;
    showDoneCount?: boolean;
    showPendingCount?: boolean;
    showBasketCount?: boolean;
    headerActions?: import("react").ReactNode;
  }) => (
    <div
      data-testid={`searchable-tree-${data.type}`}
      data-tree-id={data.id}
      data-editable={String(editable)}
      data-has-data-change={String(Boolean(onDataChange))}
      data-cascade-check={String(cascadeCheck)}
      data-include-descendant-counts={String(includeDescendantCounts)}
      data-show-count={String(showCount)}
      data-show-done={String(showDoneCount)}
      data-show-pending={String(showPendingCount)}
      data-show-basket={String(showBasketCount)}
    >
      {data.name}
      {onCheck && <button type="button" onClick={() => onCheck(["base"])}>勾选测试目录</button>}
      {headerActions}
    </div>
  ),
}));

vi.mock("@/services/question", () => ({
  questionService: {
    listQuestionPage: vi.fn(),
    listQuestions: vi.fn(),
  },
}));

vi.mock("@/services/knowledge", () => ({
  knowledgeService: {
    getChapterTree: vi.fn(),
    getKnowledgeTree: vi.fn(),
    getMethodTree: vi.fn(),
    getErrorReasonTree: vi.fn(),
    listChapters: vi.fn(),
    listKnowledgePoints: vi.fn(),
  },
}));

vi.mock("@/services/basket", () => ({
  basketService: {
    listBaskets: vi.fn(),
    addQuestion: vi.fn(),
    listBasketsForQuestion: vi.fn(),
    updateQuestionBaskets: vi.fn(),
  },
}));

vi.mock("@/services/class", () => ({
  classService: {
    listMyClasses: vi.fn(),
    listMyStudents: vi.fn(),
    listSchoolClasses: vi.fn(),
    listResourceStudentChoices: vi.fn(),
  },
}));

vi.mock("@/services/studentInteraction", () => ({
  studentInteractionService: { listFollowedStudentIds: vi.fn() },
}));

vi.mock("@/services/analytics", () => ({
  analyticsService: {
    getSchoolQuestionStats: vi.fn(),
    getAnsweredQuestionIds: vi.fn(),
    listPendingQuestionAssignments: vi.fn(),
    getQuestionWeaknessScore: vi.fn(),
    annotateTreeWithStudentProgress: vi.fn(),
    listSameQuestionIds: vi.fn(),
    listQuestionStudentUsage: vi.fn(),
    listAnswerRecordsByStudents: vi.fn(),
    getKnowledgeMastery: vi.fn(),
    saveAnswerRecord: vi.fn(),
  },
  inferScore: vi.fn(),
}));

vi.mock("@/services/prep", () => ({
  prepService: {
    getUsedQuestionIds: vi.fn(),
    checkDuplicateQuestion: vi.fn(),
  },
}));

vi.mock("@/services/lecture", () => ({
  lectureService: {
    listLectures: vi.fn(),
  },
}));

vi.mock("@/services/examPaper", () => ({
  examPaperService: {
    listPapers: vi.fn(),
  },
}));

vi.mock("@/services/quota", () => ({
  quotaService: {
    getQuota: vi.fn(),
  },
}));

const chapterTree: TreeNode = {
  id: "chapter-root",
  name: "全部章节",
  type: "chapter",
  count: 0,
  children: [],
};

const knowledgeTree: TreeNode = {
  id: "knowledge-root",
  name: "全部知识点",
  type: "knowledge",
  count: 0,
  children: [],
};

describe("QuestionBankPage personal resource scope", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearResourceCache();
    useAuthStore.setState({
      teacher: {
        id: "teacher-1",
        schoolId: "school-2",
      } as Teacher,
      loading: false,
      error: null,
    });

    vi.mocked(questionService.listQuestionPage).mockResolvedValue({ items: [], total: 0 });
    vi.mocked(questionService.listQuestions).mockResolvedValue([]);
    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue(chapterTree);
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue(knowledgeTree);
    vi.mocked(knowledgeService.getErrorReasonTree).mockResolvedValue({ id: "root", name: "全部错因", type: "error", count: 0, children: [] });
    vi.mocked(knowledgeService.getMethodTree).mockResolvedValue({
      id: "root", name: "全部思想方法", type: "method", count: 0, children: [],
    });
    vi.mocked(knowledgeService.listChapters).mockResolvedValue([]);
    vi.mocked(knowledgeService.listKnowledgePoints).mockResolvedValue([]);
    vi.mocked(basketService.listBaskets).mockResolvedValue([]);
    vi.mocked(basketService.listBasketsForQuestion).mockResolvedValue([]);
    vi.mocked(basketService.updateQuestionBaskets).mockResolvedValue({ addedBasketIds: [], removedBasketIds: [] });
    vi.mocked(classService.listMyClasses).mockResolvedValue([]);
    vi.mocked(classService.listMyStudents).mockResolvedValue([]);
    vi.mocked(classService.listSchoolClasses).mockResolvedValue([]);
    vi.mocked(classService.listResourceStudentChoices).mockResolvedValue([]);
    vi.mocked(prepService.getUsedQuestionIds).mockResolvedValue([]);
    vi.mocked(quotaService.getQuota).mockResolvedValue(null as never);
    vi.mocked(analyticsService.getSchoolQuestionStats).mockResolvedValue([]);
    vi.mocked(analyticsService.getAnsweredQuestionIds).mockResolvedValue(new Set());
    vi.mocked(analyticsService.listPendingQuestionAssignments).mockResolvedValue([]);
    vi.mocked(analyticsService.getQuestionWeaknessScore).mockResolvedValue(new Map());
    vi.mocked(analyticsService.annotateTreeWithStudentProgress).mockImplementation(async (tree) => tree);
    vi.mocked(analyticsService.listAnswerRecordsByStudents).mockResolvedValue([]);
    vi.mocked(analyticsService.listSameQuestionIds).mockResolvedValue({});
    vi.mocked(analyticsService.listQuestionStudentUsage).mockResolvedValue([]);
    vi.mocked(studentInteractionService.listFollowedStudentIds).mockResolvedValue([]);
    vi.mocked(analyticsService.getKnowledgeMastery).mockResolvedValue([]);
    vi.mocked(inferScore).mockImplementation((record) => record.score || (record.isCorrect ? "correct" : "wrong"));
    vi.mocked(analyticsService.saveAnswerRecord).mockResolvedValue(null);
    vi.mocked(lectureService.listLectures).mockResolvedValue([]);
    vi.mocked(examPaperService.listPapers).mockResolvedValue([]);
    useTagPrefsStore.setState({
      prefs: {
        order: ["type", "difficulty", "recommendation", "remark", "source", "category", "grade", "schoolYear", "usage"],
        hidden: ["source", "category", "grade", "schoolYear"],
      },
    });
  });

  it("只在语文和英语显示参考译文搜索，切换数学时清除该条件", async () => {
    const teacher = (subject: string): Teacher => ({
      id: "teacher-1", schoolId: "school-2", subject,
      currentAffiliationId: "aff-1",
      affiliations: [{ id: "aff-1", schoolId: "school-2", subject, subjects: ["语文", "英语", "数学"], isCurrent: true }],
    } as Teacher);
    useAuthStore.setState({ teacher: teacher("语文") });
    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    const translation = await screen.findByRole("checkbox", { name: "参考译文" });
    fireEvent.click(translation);
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ searchFields: ["referenceTranslation"] }), 1, 20, "newest",
    ));
    act(() => useAuthStore.setState({ teacher: teacher("数学") }));
    await waitFor(() => expect(screen.queryByRole("checkbox", { name: "参考译文" })).not.toBeInTheDocument());
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ searchFields: [] }), 1, 20, "newest",
    ));
    act(() => useAuthStore.setState({ teacher: teacher("英语") }));
    expect(await screen.findByRole("checkbox", { name: "参考译文" })).not.toBeChecked();
  });

  it("limits status chips to five, prioritizing completed same questions and followed students, and groups the full editor by class", async () => {
    const studentIds = Array.from({ length: 8 }, (_, i) => "student-" + (i + 1));
    const students: Student[] = studentIds.map((id, index) => ({
      id, name: "学生" + (index + 1), studentNo: String(index + 1),
      schoolId: "school-2", classId: index < 4 ? "class-1" : "class-2",
      grade: "高一", status: "active",
    }));
    const classes: SchoolClass[] = ["一班", "二班"].map((name, i) => ({
      id: "class-" + (i + 1), type: "school", schoolId: "school-2",
      name, grade: "高一", studentCount: 4, createdBy: "teacher-1",
      createdAt: "2026-09-01T00:00:00.000Z",
    }));
    const question: Question = {
      id: "question-summary", teacherId: "teacher-1", schoolId: "school-2",
      type: "short", stem: "答题情况测试题", answer: "1", analysis: "",
      chapterIds: [], knowledgePointIds: [], difficulty: 3, recommendation: 3,
      usageCount: 0, remark: "", isShared: false,
      createdAt: "2026-09-01T00:00:00.000Z", updatedAt: "2026-09-01T00:00:00.000Z",
    };
    const record = (studentId: string, questionId: string, score: AnswerRecord["score"]): AnswerRecord => ({
      id: studentId + ":" + questionId, studentId, questionId, lectureId: "lecture-1",
      isCorrect: score === "correct", score, answeredAt: "2026-09-10T00:00:00.000Z",
    });
    vi.mocked(classService.listMyStudents).mockResolvedValue(students);
    vi.mocked(classService.listMyClasses).mockResolvedValue(classes);
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({ items: [question], total: 1 });
    vi.mocked(studentInteractionService.listFollowedStudentIds).mockResolvedValue(["student-6", "student-8"]);
    vi.mocked(analyticsService.listSameQuestionIds).mockResolvedValue({ "question-summary": ["question-same"] });
    vi.mocked(analyticsService.listAnswerRecordsByStudents).mockResolvedValue([
      record("student-2", "question-summary", "correct"),
      record("student-5", "question-same", "wrong"),
    ]);

    render(<MemoryRouter><QuestionBankPage studentIds={studentIds} hideStudentPicker /></MemoryRouter>);

    const stem = await screen.findByText("答题情况测试题");
    const row = stem.closest(".card-base") as HTMLElement;
    const statusTitle = within(row).getByText("学生答题情况");
    const status = statusTitle.parentElement!.parentElement!;
    await waitFor(() => expect(within(status).getByText("学生5")).toBeInTheDocument());
    await waitFor(() => expect(within(status).getByText("学生6")).toBeInTheDocument());
    for (const name of ["学生1", "学生2", "学生5", "学生6", "学生8"]) {
      expect(within(status).getByText(name)).toBeInTheDocument();
    }
    for (const name of ["学生3", "学生4", "学生7"]) {
      expect(within(status).queryByText(name)).not.toBeInTheDocument();
    }
    expect(within(status).getByText("等")).toBeInTheDocument();
    expect(within(status).getByText(/2\/8 已答/)).toBeInTheDocument();

    fireEvent.click(within(status).getByRole("button", { name: "编辑" }));
    expect(within(status).getByRole("button", { name: "一班（4 人）" })).toHaveAttribute("aria-expanded", "false");
    expect(within(status).getByRole("button", { name: "二班（4 人）" })).toHaveAttribute("aria-expanded", "false");
    expect(within(status).queryByText("学生2")).not.toBeInTheDocument();
    fireEvent.click(within(status).getByRole("button", { name: "一班（4 人）" }));
    expect(within(status).getByText("学生4")).toBeInTheDocument();
    fireEvent.click(within(status).getByRole("button", { name: "二班（4 人）" }));
    expect(within(status).getByText("学生8")).toBeInTheDocument();
    expect(within(status).queryByText("等")).not.toBeInTheDocument();
    fireEvent.click(within(status).getByRole("button", { name: "完成" }));
    expect(within(status).getByText("等")).toBeInTheDocument();
  });

  it("shows every selected student without abbreviation when five or fewer are selected", async () => {
    const students: Student[] = Array.from({ length: 5 }, (_, i) => ({
      id: "student-" + i, name: "小组" + i, studentNo: String(i),
      classId: "class-1", schoolId: "school-2", grade: "高一", status: "active",
    }));
    vi.mocked(classService.listMyStudents).mockResolvedValue(students);
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({ items: [{
      id: "question-five", teacherId: "teacher-1", schoolId: "school-2",
      type: "short", stem: "五人题目", answer: "1", analysis: "",
      chapterIds: [], knowledgePointIds: [], difficulty: 3, recommendation: 3,
      usageCount: 0, remark: "", isShared: false,
      createdAt: "2026-09-01T00:00:00.000Z", updatedAt: "2026-09-01T00:00:00.000Z",
    }], total: 1 });
    render(<MemoryRouter><QuestionBankPage studentIds={students.map((item) => item.id)} hideStudentPicker /></MemoryRouter>);
    const stem = await screen.findByText("五人题目");
    const row = stem.closest(".card-base") as HTMLElement;
    const title = within(row).getByText("学生答题情况");
    const status = title.parentElement!.parentElement!;
    for (const student of students) expect(within(status).getByText(student.name)).toBeInTheDocument();
    expect(within(status).queryByText("等")).not.toBeInTheDocument();
  });

  it("renders a cached question page before the server responds and then replaces it", async () => {
    const cachedQuestion = {
      id: "cached-q", teacherId: "teacher-1", schoolId: "school-2",
      type: "short", stem: "缓存题干", answer: "1", analysis: "",
      chapterIds: [], knowledgePointIds: [], difficulty: 3, recommendation: 3,
      usageCount: 0, remark: "", isShared: false,
      createdAt: "2026-10-01T00:00:00Z", updatedAt: "2026-10-01T00:00:00Z",
    } as Question;
    const freshQuestion = { ...cachedQuestion, id: "fresh-q", stem: "服务器新题干" };
    vi.mocked(questionService.listQuestionPage).mockResolvedValueOnce({ items: [cachedQuestion], total: 1 });
    const first = render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    expect(await screen.findByText("缓存题干")).toBeInTheDocument();
    first.unmount();

    let finishRequest!: (page: { items: Question[]; total: number }) => void;
    vi.mocked(questionService.listQuestionPage).mockImplementationOnce(() => new Promise((resolve) => {
      finishRequest = resolve;
    }));
    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);

    expect(screen.getByText("缓存题干")).toBeInTheDocument();
    finishRequest({ items: [freshQuestion], total: 1 });
    expect(await screen.findByText("服务器新题干")).toBeInTheDocument();
    expect(screen.queryByText("缓存题干")).not.toBeInTheDocument();
  });

  it("starts the visible tree request in parallel with a pending first question page", async () => {
    vi.mocked(questionService.listQuestionPage).mockImplementation(() => new Promise(() => {}));
    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    await waitFor(() => expect(knowledgeService.getChapterTree).toHaveBeenCalledWith("teacher-1", false));
    expect(questionService.listQuestionPage).toHaveBeenCalledTimes(1);
  });

  it("shows the requested knowledge tree and question list without waiting for auxiliary metadata", async () => {
    // Slow school roster and resource basket endpoints must not delay the first useful render.
    vi.mocked(basketService.listBaskets).mockImplementation(() => new Promise(() => {}));
    vi.mocked(classService.listMyClasses).mockImplementation(() => new Promise(() => {}));
    vi.mocked(classService.listMyStudents).mockImplementation(() => new Promise(() => {}));
    vi.mocked(knowledgeService.getKnowledgeTree).mockImplementation(() => new Promise(() => {}));
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({
      items: [{
        id: "first-screen-question", teacherId: "teacher-1", schoolId: "school-2",
        type: "short", stem: "首屏题目", answer: "1", analysis: "",
        chapterIds: [], knowledgePointIds: [], difficulty: 3, recommendation: 3,
        usageCount: 0, remark: "", isShared: false,
        createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
      } as Question],
      total: 1,
    });

    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);

    expect(await screen.findByText("首屏题目")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("searchable-tree-chapter"))
      .toHaveAttribute("data-tree-id", "chapter-root"));
    expect(knowledgeService.getChapterTree).toHaveBeenCalledWith("teacher-1", false);
    expect(knowledgeService.getKnowledgeTree).not.toHaveBeenCalled();
    expect(knowledgeService.getMethodTree).not.toHaveBeenCalled();
    expect(knowledgeService.getErrorReasonTree).not.toHaveBeenCalled();
  });

  it("keeps the previous directory during a tab switch without an extra state render", async () => {
    let resolveKnowledge!: (tree: TreeNode) => void;
    vi.mocked(knowledgeService.getKnowledgeTree).mockImplementation(() => new Promise((resolve) => { resolveKnowledge = resolve; }));
    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId("searchable-tree-chapter")).toHaveTextContent("全部章节"));
    fireEvent.click(screen.getByRole("button", { name: "知识" }));
    expect(screen.getByTestId("searchable-tree-chapter")).toHaveTextContent("全部章节");
    await act(async () => resolveKnowledge(knowledgeTree));
    await waitFor(() => expect(screen.getByTestId("searchable-tree-knowledge")).toHaveTextContent("全部知识点"));
  });

  it("reuses a fresh shared directory cache without a network request", async () => {
    writeResourceCache(resourceCacheKey("question-directory", {
      teacherId: "teacher-1", schoolId: "school-2",
    }, "chapter"), chapterTree);
    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId("searchable-tree-chapter"))
      .toHaveAttribute("data-tree-id", "chapter-root"));
    expect(knowledgeService.getChapterTree).not.toHaveBeenCalled();
  });

  it("keeps visible directory content when an unrelated metadata request fails", async () => {
    vi.mocked(classService.listMyStudents).mockRejectedValue(new Error("roster unavailable"));
    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId("searchable-tree-chapter"))
      .toHaveAttribute("data-tree-id", "chapter-root"));
    expect(classService.listMyStudents).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "选择学生" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("学生加载失败"));
    expect(screen.getByTestId("searchable-tree-chapter"))
      .toHaveAttribute("data-tree-id", "chapter-root");
  });

  it("adds a question to another basket without checking for similar questions", async () => {
    const question: Question = {
      id: "question-1",
      teacherId: "teacher-1",
      schoolId: "school-2",
      type: "short",
      stem: "无需查重的测试题",
      answer: "42",
      analysis: "",
      chapterIds: [],
      knowledgePointIds: [],
      difficulty: 3,
      recommendation: 3,
      usageCount: 0,
      remark: "",
      isShared: false,
      hiddenByExamIds: [],
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    };
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({ items: [question], total: 1 });
    const defaultBasket = {
      id: "basket-default",
      teacherId: "teacher-1",
      name: "默认资源篮",
      isDefault: true,
      questionIds: [],
      materialIds: [],
      classIds: [],
      studentIds: [],
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    };
    const otherBasket = {
      id: "basket-other",
      teacherId: "teacher-1",
      name: "其他资源篮",
      isDefault: false,
      questionIds: [],
      materialIds: [],
      classIds: [],
      studentIds: [],
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    };
    vi.mocked(basketService.listBaskets).mockResolvedValue([defaultBasket, otherBasket]);
    vi.mocked(basketService.listBasketsForQuestion).mockResolvedValue([{ ...defaultBasket, questionIds: [question.id] }]);
    vi.mocked(basketService.updateQuestionBaskets).mockResolvedValue({
      addedBasketIds: ["basket-other"],
      removedBasketIds: [],
    });

    render(
      <MemoryRouter>
        <QuestionBankPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("无需查重的测试题")).toBeInTheDocument();
    fireEvent.click(await screen.findByTitle("选择其他资源篮"));

    // 新弹窗左侧完整展示题目，右侧资源篮可多选，已包含该题的资源篮自动勾选。
    expect(await screen.findByText("选择资源篮")).toBeInTheDocument();
    const defaultCheckbox = await screen.findByRole("checkbox", { name: "选择资源篮 默认资源篮" });
    await waitFor(() => expect(defaultCheckbox).toBeChecked());
    const otherCheckbox = screen.getByRole("checkbox", { name: "选择资源篮 其他资源篮" });
    expect(otherCheckbox).not.toBeChecked();
    fireEvent.click(otherCheckbox);
    fireEvent.click(screen.getByRole("button", { name: "确认" }));

    await waitFor(() => expect(basketService.updateQuestionBaskets).toHaveBeenCalledWith(
      "teacher-1",
      "question-1",
      ["basket-other"],
      [],
    ));
    expect(basketService.addQuestion).not.toHaveBeenCalled();
    expect(prepService.checkDuplicateQuestion).not.toHaveBeenCalled();
  });

  it("shows how many baskets contain each question and lists their names on the default-add badge", async () => {
    const question: Question = {
      id: "question-badge",
      teacherId: "teacher-1",
      schoolId: "school-2",
      type: "short",
      stem: "资源篮角标测试题",
      answer: "1",
      analysis: "",
      chapterIds: [],
      knowledgePointIds: [],
      difficulty: 3,
      recommendation: 3,
      usageCount: 0,
      remark: "",
      isShared: false,
      hiddenByExamIds: [],
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    };
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({ items: [question], total: 1 });
    const defaultBasket = {
      id: "basket-default",
      teacherId: "teacher-1",
      name: "默认资源篮",
      isDefault: true,
      questionIds: [question.id],
      materialIds: [],
      classIds: [],
      studentIds: [],
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    };
    const extraBasket = { ...defaultBasket, id: "basket-extra", name: "专题强化篮", isDefault: false };
    vi.mocked(basketService.listBaskets).mockResolvedValue([defaultBasket, extraBasket]);

    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    const badge = await screen.findByLabelText("包含该题的资源篮（2）：默认资源篮、专题强化篮");
    expect(badge).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: "已加入" })).toBeInTheDocument();
    fireEvent.mouseEnter(badge);
    const tooltip = screen.getByText("包含该题的资源篮：默认资源篮、专题强化篮");
    expect(tooltip).toHaveAttribute("role", "tooltip");
  });

  it("hides disabled methods by default and does not fetch the method tree", async () => {
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({ items: [], total: 0 });
    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "思想" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "错因库" })).not.toBeInTheDocument();
    expect(knowledgeService.getMethodTree).not.toHaveBeenCalled();
    expect(knowledgeService.getErrorReasonTree).not.toHaveBeenCalled();
  });

  it("shows each question’s thought methods after the knowledge points", async () => {
    useAuthStore.setState({ teacher: { ...useAuthStore.getState().teacher!, knowledgeTreeEnabled: { method: true } } });
    const question: Question = {
      id: "question-method",
      teacherId: "teacher-1",
      schoolId: "school-2",
      type: "short",
      stem: "含思想方法的题目",
      answer: "42",
      analysis: "",
      chapterIds: [],
      knowledgePointIds: ["knowledge-1"],
      thoughtMethodIds: ["method-1"],
      difficulty: 3,
      recommendation: 3,
      usageCount: 0,
      remark: "",
      isShared: false,
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    };
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({ items: [question], total: 1, directoryNames: { chapter: {}, knowledge: { "knowledge-1": "集合概念" }, method: { "method-1": "数形结合" } } });
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue({
      ...knowledgeTree,
      children: [{ id: "knowledge-1", name: "集合概念", type: "knowledge", count: 1, children: [] }],
    });
    vi.mocked(knowledgeService.getMethodTree).mockResolvedValue({
      id: "root", name: "全部思想方法", type: "method", count: 1,
      children: [{ id: "method-1", name: "数形结合", type: "method", count: 1, children: [] }],
    });

    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);

    expect(await screen.findByText("含思想方法的题目")).toBeInTheDocument();
    expect(await screen.findByText("数形结合")).toBeInTheDocument();
    const row = screen.getByText("含思想方法的题目").closest(".card-base") ?? document.body;
    const text = row.textContent || "";
    expect(text.indexOf("集合概念")).toBeLessThan(text.indexOf("思想方法："));
    expect(text.indexOf("思想方法：")).toBeLessThan(text.indexOf("数形结合"));
  });

  it("refreshes method counts when the question list changes", async () => {
    useAuthStore.setState({ teacher: { ...useAuthStore.getState().teacher!, knowledgeTreeEnabled: { method: true } } });
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({ items: [], total: 0 });
    const view = render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    expect(analyticsService.annotateTreeWithStudentProgress).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "思想" }));
    await waitFor(() => expect(knowledgeService.getMethodTree).toHaveBeenCalled());
    fireEvent.click(screen.getByLabelText("显"));
    await waitFor(() => expect(analyticsService.annotateTreeWithStudentProgress).toHaveBeenCalled());
    const previousCalls = vi.mocked(analyticsService.annotateTreeWithStudentProgress).mock.calls.length;
    view.rerender(<MemoryRouter><QuestionBankPage refreshToken={1} /></MemoryRouter>);
    await waitFor(() => expect(vi.mocked(analyticsService.annotateTreeWithStudentProgress).mock.calls.length)
      .toBeGreaterThan(previousCalls));
  });

  it("keeps the chapter and knowledge directory trees read-only", async () => {
    render(
      <MemoryRouter>
        <QuestionBankPage />
      </MemoryRouter>,
    );

    const chapterDirectory = await screen.findByTestId("searchable-tree-chapter");
    expect(chapterDirectory).toHaveAttribute("data-editable", "false");
    expect(chapterDirectory).toHaveAttribute("data-has-data-change", "false");
    expect(chapterDirectory).toHaveAttribute("data-cascade-check", "true");
    expect(screen.getByRole("button", { name: "章节" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "含" })).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "知识" }));

    const knowledgeDirectory = await screen.findByTestId("searchable-tree-knowledge");
    expect(knowledgeDirectory).toHaveAttribute("data-editable", "false");
    expect(knowledgeDirectory).toHaveAttribute("data-has-data-change", "false");
    expect(knowledgeDirectory).toHaveAttribute("data-cascade-check", "true");

    fireEvent.click(screen.getByRole("checkbox", { name: "含" }));
    expect(screen.getByTestId("searchable-tree-knowledge")).toHaveAttribute("data-cascade-check", "false");
    expect(screen.getByTestId("searchable-tree-knowledge")).toHaveAttribute("data-include-descendant-counts", "false");
  });

  it("folds related directories, intersects selections and allows manual sorting", async () => {
    const directoryFacets = Array.from({ length: 6 }, (_, i) => ({ id: String(i), count: 6 - i }));
    vi.mocked(questionService.listQuestionPage).mockImplementation(async (_filter, _page, _size, _sort, criteria) => ({
      items: [], total: 10,
      directoryFacets: criteria?.directory ? directoryFacets.filter((item) => !criteria.directory?.requiredIds.includes(item.id)) : undefined,
      directoryNames: { chapter: Object.fromEntries(directoryFacets.map((item) => [item.id, "关联" + item.id])), knowledge: {}, method: {} },
    }));
    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "勾选测试目录" }));
    expect(await screen.findByRole("button", { name: "关联0（6）" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "关联5（1）" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "更多（1）" }));
    expect(screen.getByRole("button", { name: "关联5（1）" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "关联0（6）" }));
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ chapterIds: ["base"] }), 1, 20, "newest",
      { directory: { kind: "chapter", requiredIds: ["0"], preferFewer: true } },
    ));
    fireEvent.click(await screen.findByRole("button", { name: "关联1（5）" }));
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ chapterIds: ["base"] }), 1, 20, "newest",
      { directory: { kind: "chapter", requiredIds: ["0", "1"], preferFewer: true } },
    ));
    fireEvent.click(screen.getByRole("button", { name: "推荐程度" }));
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenLastCalledWith(
      expect.anything(), 1, 20, "recommendation",
      { directory: { kind: "chapter", requiredIds: ["0", "1"], preferFewer: false } },
    ));
    fireEvent.click(screen.getByRole("button", { name: "关联0 ×" }));
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenLastCalledWith(
      expect.anything(), 1, 20, "recommendation",
      { directory: { kind: "chapter", requiredIds: ["1"], preferFewer: false } },
    ));
  });

  it("only submits typed keywords on search click or Enter", async () => {
    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenCalledTimes(1));
    const input = screen.getByPlaceholderText("搜索题干、解析、总结、备注...");
    fireEvent.change(input, { target: { value: "函数  最值" } });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 220)); });
    expect(questionService.listQuestionPage).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "搜索题库" }));
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ keyword: "函数  最值" }), expect.any(Number), expect.any(Number), expect.any(String),
    ));
    fireEvent.change(input, { target: { value: " 导数 " } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(questionService.listQuestionPage).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ keyword: "导数" }), expect.any(Number), expect.any(Number), expect.any(String),
    ));
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ keyword: "" }), expect.any(Number), expect.any(Number), expect.any(String),
    ));
  });

  it("keeps the previous question rows mounted while tree filters refresh", async () => {
    const question = {
      id: "q-stable",
      teacherId: "teacher-1",
      schoolId: "school-2",
      type: "short",
      stem: "原有题目",
      answer: "1",
      analysis: "",
      chapterIds: [],
      knowledgePointIds: [],
      difficulty: 3,
      recommendation: 3,
      usageCount: 0,
      remark: "",
      isShared: false,
      createdAt: "2026-11-01T00:00:00Z",
      updatedAt: "2026-11-01T00:00:00Z",
    } as Question;
    vi.mocked(questionService.listQuestionPage).mockResolvedValueOnce({ items: [question], total: 1 });
    let resolveReload!: (page: { items: Question[]; total: number }) => void;
    vi.mocked(questionService.listQuestionPage).mockImplementationOnce(() => new Promise((resolve) => {
      resolveReload = resolve;
    }));
    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    expect(await screen.findByText("原有题目")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("搜索题干、解析、总结、备注..."), { target: { value: "另一个" } });
    fireEvent.click(screen.getByRole("button", { name: "搜索题库" }));
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenCalledTimes(2));
    expect(screen.getByText("原有题目")).toBeInTheDocument();
    expect(screen.getByText("原有题目").closest('[aria-busy="true"]')).not.toBeNull();

    await act(async () => resolveReload({ items: [], total: 0 }));
    expect(screen.queryByText("原有题目")).not.toBeInTheDocument();
  });

  it("does not compute directory counts until one of the display options is enabled", async () => {
    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    await waitFor(() => expect(knowledgeService.getChapterTree).toHaveBeenCalledWith("teacher-1", false));
    expect(screen.getByRole("checkbox", { name: "显" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "篮中题" })).not.toBeChecked();
    expect(screen.getByTestId("searchable-tree-chapter")).toHaveAttribute("data-show-count", "false");
    expect(analyticsService.annotateTreeWithStudentProgress).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox", { name: "显" }));
    await waitFor(() => expect(analyticsService.annotateTreeWithStudentProgress).toHaveBeenCalled());
    expect(screen.getByTestId("searchable-tree-chapter")).toHaveAttribute("data-show-count", "true");
    expect(vi.mocked(analyticsService.annotateTreeWithStudentProgress).mock.lastCall?.[4]).toMatchObject({
      includeDone: false,
      includePending: false,
    });

    fireEvent.click(screen.getByRole("checkbox", { name: "显" }));
    expect(screen.getByTestId("searchable-tree-chapter")).toHaveAttribute("data-show-count", "false");
  });

  it("enables done and pending indicators only when students are selected", async () => {
    render(<MemoryRouter><QuestionBankPage studentIds={["student-1"]} /></MemoryRouter>);
    expect(await screen.findByRole("checkbox", { name: "已做题" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "待做题" })).not.toBeChecked();

    fireEvent.click(screen.getByRole("checkbox", { name: "已做题" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "待做题" }));
    await waitFor(() => expect(vi.mocked(analyticsService.annotateTreeWithStudentProgress).mock.lastCall?.[4]).toMatchObject({
      includeDone: true, includePending: true,
    }));
    expect(screen.getByTestId("searchable-tree-chapter")).toHaveAttribute("data-show-done", "true");
    expect(screen.getByTestId("searchable-tree-chapter")).toHaveAttribute("data-show-pending", "true");
  });

  it("counts questions from every basket without double counting duplicates", async () => {
    vi.mocked(basketService.listBaskets).mockResolvedValue([
      { id: "basket-a", questionIds: ["q-a", "q-b"] },
      { id: "basket-b", questionIds: ["q-b", "q-c"] },
    ] as never);
    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole("checkbox", { name: "篮中题" }));
    await waitFor(() => expect(vi.mocked(analyticsService.annotateTreeWithStudentProgress).mock.lastCall?.[4]?.basketQuestionIds)
      .toEqual(["q-a", "q-b", "q-c"]));
    expect(screen.getByTestId("searchable-tree-chapter")).toHaveAttribute("data-show-basket", "true");
  });

  it("places missing metadata toggles by the search box and filters questions without methods", async () => {
    useAuthStore.setState({
      teacher: {
        ...useAuthStore.getState().teacher!,
        knowledgeTreeEnabled: { chapter: true, knowledge: true, method: true, error: false },
      } as Teacher,
    });
    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    const search = screen.getByPlaceholderText("搜索题干、解析、总结、备注...");
    const missingMethod = screen.getByRole("button", { name: "无方法" });
    expect(search.closest(".flex.flex-wrap")).toContainElement(missingMethod);
    expect(screen.getByRole("button", { name: "无章节" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "无知识点" })).toBeInTheDocument();

    fireEvent.click(missingMethod);
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ noMethod: true }),
      expect.any(Number),
      expect.any(Number),
      expect.any(String),
    ));
    fireEvent.click(screen.getAllByRole("button", { name: "清空筛选" })[0]);
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ noMethod: false }),
      expect.any(Number),
      expect.any(Number),
      expect.any(String),
    ));
  });

  it("queries personal questions by teacher while keeping class context on the active school", async () => {
    render(
      <MemoryRouter>
        <QuestionBankPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenCalled());

    const filter = vi.mocked(questionService.listQuestionPage).mock.calls[0]?.[0];
    expect(filter).toMatchObject({ teacherId: "teacher-1" });
    expect(filter).not.toHaveProperty("schoolId");

    expect(classService.listMyClasses).not.toHaveBeenCalled();
    expect(classService.listMyStudents).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "选择学生" }));
    await waitFor(() => {
      expect(classService.listMyClasses).toHaveBeenCalledWith("school-2", "teacher-1");
      expect(classService.listMyStudents).toHaveBeenCalledWith("school-2", "teacher-1");
    });
  });

  it("filters trained knowledge points by low mastery and untrained knowledge points by easy difficulty", async () => {
    const baseQuestion: Question = {
      id: "question-base",
      teacherId: "teacher-1",
      schoolId: "school-2",
      type: "short",
      stem: "基础题",
      answer: "1",
      analysis: "",
      chapterIds: ["chapter-1"],
      knowledgePointIds: [],
      difficulty: 3,
      recommendation: 3,
      usageCount: 0,
      remark: "",
      isShared: false,
      hiddenByExamIds: [],
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    };
    const lowMasteryQuestion = {
      ...baseQuestion,
      id: "question-low-mastery",
      stem: "低掌握题",
      knowledgePointIds: ["kp-low"],
      difficulty: 4 as const,
    };
    const highMasteryQuestion = {
      ...baseQuestion,
      id: "question-high-mastery",
      stem: "高掌握题",
      knowledgePointIds: ["kp-high"],
      difficulty: 1 as const,
    };
    const easyUntrainedQuestion = {
      ...baseQuestion,
      id: "question-untrained-easy",
      stem: "未训练易题",
      knowledgePointIds: ["kp-untrained"],
      difficulty: 1 as const,
    };
    const hardUntrainedQuestion = {
      ...baseQuestion,
      id: "question-untrained-hard",
      stem: "未训练难题",
      knowledgePointIds: ["kp-untrained"],
      difficulty: 5 as const,
    };

    vi.mocked(classService.listMyStudents).mockResolvedValue([{
      id: "student-1",
      schoolId: "school-2",
      classId: "class-1",
      studentNo: "001",
      name: "张三",
      grade: "高一",
    } as never]);
    vi.mocked(questionService.listQuestionPage).mockImplementation(async (_filter, _page, _size, _sort, criteria) => {
      const items = criteria?.trainingStatus === "trained" ? [lowMasteryQuestion, highMasteryQuestion]
        : criteria?.trainingStatus === "untrained" ? [easyUntrainedQuestion, hardUntrainedQuestion]
          : [highMasteryQuestion, hardUntrainedQuestion, lowMasteryQuestion, easyUntrainedQuestion];
      return { items, total: items.length };
    });
    vi.mocked(analyticsService.getKnowledgeMastery).mockResolvedValue([
      { knowledgePointId: "kp-low", totalAttempts: 4, doneCount: 0, correctRate: 0.25 },
      { knowledgePointId: "kp-high", totalAttempts: 5, doneCount: 0, correctRate: 0.8 },
      { knowledgePointId: "kp-untrained", totalAttempts: 0, doneCount: 0, correctRate: 0 },
    ] as never);

    render(
      <MemoryRouter>
        <QuestionBankPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "选择学生" }));
    fireEvent.click(await screen.findByText("张三"));
    fireEvent.click(screen.getByRole("button", { name: "确定（1 人）" }));

    expect(await screen.findByRole("button", { name: "训练过" })).toBeInTheDocument();
    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenCalled());
    expect(questionService.listQuestions).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "训练过" }));
    await waitFor(() => {
      expect(screen.getByText("低掌握题")).toBeInTheDocument();
      expect(screen.getByText("高掌握题")).toBeInTheDocument();
      expect(screen.queryByText("未训练易题")).not.toBeInTheDocument();
    });
    expect(document.body.textContent!.indexOf("低掌握题")).toBeLessThan(document.body.textContent!.indexOf("高掌握题"));

    fireEvent.click(screen.getByRole("button", { name: "未训练" }));
    await waitFor(() => {
      expect(screen.getByText("未训练易题")).toBeInTheDocument();
      expect(screen.getByText("未训练难题")).toBeInTheDocument();
      expect(screen.queryByText("低掌握题")).not.toBeInTheDocument();
    });
    expect(document.body.textContent!.indexOf("未训练易题")).toBeLessThan(document.body.textContent!.indexOf("未训练难题"));
    expect(analyticsService.getKnowledgeMastery).toHaveBeenCalledWith(["student-1"], "school-2", undefined);
  });

  it("selects every unselected question on the current page without clearing existing selections", async () => {
    const question1: Question = {
      id: "question-page-1",
      teacherId: "teacher-1",
      schoolId: "school-2",
      type: "short",
      stem: "本页已选题",
      answer: "1",
      analysis: "",
      chapterIds: [],
      knowledgePointIds: [],
      difficulty: 3,
      recommendation: 3,
      usageCount: 0,
      remark: "",
      isShared: false,
      hiddenByExamIds: [],
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    };
    const question2: Question = {
      ...question1,
      id: "question-page-2",
      stem: "本页未选题",
    };
    const onToggleSelection = vi.fn();
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({
      items: [question1, question2],
      total: 42,
    });

    render(
      <MemoryRouter>
        <QuestionBankPage
          selectedQuestionIds={new Set([question1.id])}
          onToggleSelection={onToggleSelection}
        />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "本页" }));

    expect(onToggleSelection).toHaveBeenCalledTimes(1);
    expect(onToggleSelection).toHaveBeenCalledWith(question2);
  });

  it("deselects every selected question on the current page without touching other pages", async () => {
    const question1: Question = {
      id: "question-page-1",
      teacherId: "teacher-1",
      schoolId: "school-2",
      type: "short",
      stem: "本页已选题",
      answer: "1",
      analysis: "",
      chapterIds: [],
      knowledgePointIds: [],
      difficulty: 3,
      recommendation: 3,
      usageCount: 0,
      remark: "",
      isShared: false,
      hiddenByExamIds: [],
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    };
    const question2: Question = {
      ...question1,
      id: "question-page-2",
      stem: "本页未选题",
    };
    const onToggleSelection = vi.fn();
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({
      items: [question1, question2],
      total: 42,
    });

    render(
      <MemoryRouter>
        <QuestionBankPage
          selectedQuestionIds={new Set([question1.id, "question-other-page"])}
          onToggleSelection={onToggleSelection}
        />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "本页全部取消选中" }));

    expect(onToggleSelection).toHaveBeenCalledTimes(1);
    expect(onToggleSelection).toHaveBeenCalledWith(question1);
  });

  it("keeps usage documents across schools, shows them on hover, and opens their previews", async () => {
    const question: Question = {
      id: "question-used-across-schools",
      teacherId: "teacher-1",
      schoolId: "school-1",
      type: "short",
      stem: "跨学校使用记录测试题",
      answer: "42",
      analysis: "",
      chapterIds: [],
      knowledgePointIds: [],
      difficulty: 3,
      recommendation: 3,
      usageCount: 2,
      remark: "",
      isShared: false,
      hiddenByExamIds: [],
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    };
    const oldSchoolLecture = {
      id: "lecture-old-school",
      teacherId: "teacher-1",
      schoolId: "school-1",
      title: "旧学校函数讲义",
      grade: "高一",
      schoolYear: "2025-2026",
      status: "published",
      sections: [{
        id: "section-question",
        title: "例题",
        type: "question",
        content: "",
        questionId: question.id,
        children: [],
      }],
      updatedAt: "2026-09-10T00:00:00.000Z",
    } as Lecture;
    const currentSchoolPaper = {
      id: "paper-current-school",
      teacherId: "teacher-1",
      schoolId: "school-2",
      title: "当前学校月考试卷",
      grade: "高一",
      schoolYear: "2026-2027",
      status: "draft",
      questions: [{ id: "paper-question", questionId: question.id }],
      updatedAt: "2026-09-11T00:00:00.000Z",
    } as ExamPaper;
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({ items: [question], total: 1 });
    vi.mocked(lectureService.listLectures).mockResolvedValue([oldSchoolLecture]);
    vi.mocked(examPaperService.listPapers).mockResolvedValue([currentSchoolPaper]);

    render(
      <MemoryRouter>
        <QuestionBankPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("跨学校使用记录测试题")).toBeInTheDocument();
    const usageButton = screen.getByRole("button", { name: "使用 2 次，查看使用记录" });
    fireEvent.mouseEnter(usageButton);

    await waitFor(() => {
      expect(lectureService.listLectures).toHaveBeenCalledWith({ teacherId: "teacher-1" });
      expect(examPaperService.listPapers).toHaveBeenCalledWith({ teacherId: "teacher-1" });
    });
    expect(lectureService.listLectures).not.toHaveBeenCalledWith({ schoolId: "school-2" });
    expect(examPaperService.listPapers).not.toHaveBeenCalledWith({ schoolId: "school-2" });
    expect(await screen.findByText("旧学校函数讲义")).toBeInTheDocument();
    expect(screen.getByText("当前学校月考试卷")).toBeInTheDocument();

    vi.mocked(analyticsService.listQuestionStudentUsage).mockResolvedValue([
      { id: "usage-new-1", studentName: "学生甲", answeredAt: "2026-09-11T00:00:00Z", scoreRate: 0.75 },
      { id: "usage-new-2", studentName: "学生乙", answeredAt: "2026-09-11T00:00:12Z", scoreRate: 1 },
      { id: "usage-old", studentName: "学生丙", answeredAt: "2026-09-10T00:00:00Z", scoreRate: null },
    ]);
    fireEvent.click(usageButton);
    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent("学生甲（75%）");
    expect(rows[1]).toHaveTextContent("学生乙（100%）");
    expect(rows[2]).toHaveTextContent("学生丙（已做，未评分）");
    expect(rows[1].querySelector("details")).not.toHaveAttribute("open");
    expect(analyticsService.listQuestionStudentUsage).toHaveBeenCalledWith(question.id);
    const lecturePreview = await screen.findByRole("button", { name: "预览讲义“旧学校函数讲义”" });
    fireEvent.click(lecturePreview);
    expect(openPage).toHaveBeenCalledWith("/lectures/lecture-old-school/preview");
  });

  it("keeps directories, question attributes and basket counts available when student loading fails", async () => {
    const question = {
      id: "question-with-directories", teacherId: "teacher-1", schoolId: "school-2",
      type: "short", stem: "目录异常回归题", answer: "1", analysis: "",
      chapterIds: ["ch-1"], knowledgePointIds: ["kp-1"],
      difficulty: 3, recommendation: 3, usageCount: 0, remark: "", isShared: false,
      createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z",
    } as Question;
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({ items: [question], total: 1, directoryNames: { chapter: { "ch-1": "函数章节" }, knowledge: { "kp-1": "函数概念" }, method: {} } });
    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue({
      ...chapterTree, children: [{ id: "ch-1", name: "函数章节", type: "chapter", count: 1, children: [] }],
    });
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue({
      ...knowledgeTree, children: [{ id: "kp-1", name: "函数概念", type: "knowledge", count: 1, children: [] }],
    });
    vi.mocked(classService.listMyStudents).mockRejectedValue(new Error("student request failed"));
    vi.mocked(basketService.listBaskets).mockResolvedValue([{ id: "basket-1", questionIds: [question.id] }] as never);

    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    const row = (await screen.findByText("目录异常回归题")).closest(".card-base") as HTMLElement;
    expect(await within(row).findByText("函数章节")).toBeInTheDocument();
    expect(within(row).getByText("函数概念")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "选择学生" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("学生加载失败"));
    expect(screen.getByRole("checkbox", { name: "篮中题" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "篮中题" }));
    await waitFor(() => expect(vi.mocked(analyticsService.annotateTreeWithStudentProgress).mock.lastCall?.[4]?.basketQuestionIds)
      .toEqual([question.id]));
  });

  it("preserves existing question associations when a directory request fails", async () => {
    const question = {
      id: "question-with-missing-directory", teacherId: "teacher-1", schoolId: "school-2",
      type: "short", stem: "保留关联的题目", answer: "1", analysis: "",
      chapterIds: [], knowledgePointIds: ["kp-unavailable"],
      difficulty: 3, recommendation: 3, usageCount: 0, remark: "", isShared: false,
      createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z",
    } as Question;
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({ items: [question], total: 1 });
    vi.mocked(knowledgeService.getKnowledgeTree).mockRejectedValue(new Error("knowledge request failed"));

    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);
    const row = (await screen.findByText("保留关联的题目")).closest(".card-base") as HTMLElement;
    expect(await within(row).findByText("已关联知识点（名称暂不可用）")).toBeInTheDocument();
    expect(within(row).queryByText("未关联知识点")).not.toBeInTheDocument();
    expect(knowledgeService.getKnowledgeTree).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "知识" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("知识点加载失败"));
    expect(screen.getByTestId("searchable-tree-knowledge")).toBeInTheDocument();
  });

  it("shows active-school score rate, refreshes it after a school switch, and hides it with difficulty", async () => {
    const question: Question = {
      id: "question-shared-history",
      teacherId: "teacher-1",
      schoolId: "school-1",
      type: "short",
      stem: "函数测试题",
      answer: "42",
      analysis: "",
      chapterIds: [],
      knowledgePointIds: [],
      difficulty: 3,
      recommendation: 3,
      usageCount: 0,
      remark: "",
      isShared: false,
      hiddenByExamIds: [],
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    };
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({ items: [question], total: 1 });
    vi.mocked(analyticsService.getSchoolQuestionStats).mockImplementation(async (schoolId) => [
      schoolId === "school-3"
        ? { questionId: question.id, scoreRate: 0.25, studentCount: 4 }
        : { questionId: question.id, scoreRate: 0.625, studentCount: 8 },
    ]);

    render(
      <MemoryRouter>
        <QuestionBankPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/校得分率 63%/)).toHaveTextContent("校得分率 63%（8人）");
    expect(analyticsService.getSchoolQuestionStats).toHaveBeenCalledWith("school-2", [question.id]);

    act(() => {
      useAuthStore.setState({
        teacher: {
          id: "teacher-1",
          schoolId: "school-3",
        } as Teacher,
      });
    });

    expect(await screen.findByText(/校得分率 25%/)).toHaveTextContent("校得分率 25%（4人）");
    expect(analyticsService.getSchoolQuestionStats).toHaveBeenCalledWith("school-3", [question.id]);

    act(() => {
      useTagPrefsStore.setState((state) => ({
        prefs: {
          ...state.prefs,
          hidden: [...state.prefs.hidden, "difficulty"],
        },
      }));
    });

    await waitFor(() => expect(screen.queryByText(/校得分率/)).not.toBeInTheDocument());
  });

  it("shows only questions the selected class has not done but sibling classes have done (#1768)", async () => {
    const students: Student[] = [
      { id: "student-a", name: "甲", studentNo: "1", schoolId: "school-2", classId: "class-1", grade: "高一", status: "active" },
      { id: "student-b", name: "乙", studentNo: "2", schoolId: "school-2", classId: "class-2", grade: "高一", status: "active" },
      { id: "student-c", name: "丙", studentNo: "3", schoolId: "school-2", classId: "class-2", grade: "高一", status: "active" },
    ];
    const classes: SchoolClass[] = ["class-1", "class-2", "class-3"].map((id, index) => ({
      id, type: "school", schoolId: "school-2", name: `高一（${index + 1}）班`,
      grade: "高一", gradeId: "grade-gaoyi", gradeYear: 2026, studentCount: 1,
      createdBy: "teacher-1", createdAt: "2026-09-01T00:00:00.000Z",
    }));
    const otherGradeClass: SchoolClass = {
      id: "class-grade2", type: "school", schoolId: "school-2", name: "高二（1）班",
      grade: "高二", gradeId: "grade-gaoer", gradeYear: 2025, studentCount: 1,
      createdBy: "teacher-1", createdAt: "2026-09-01T00:00:00.000Z",
    };
    vi.mocked(classService.listMyStudents).mockResolvedValue(students);
    vi.mocked(classService.listMyClasses).mockResolvedValue(classes);
    vi.mocked(classService.listSchoolClasses).mockResolvedValue([...classes, otherGradeClass]);
    vi.mocked(classService.listResourceStudentChoices).mockResolvedValue(
      [...students, { id: "student-d", name: "丁", classId: "class-grade2", schoolId: "school-2", grade: "高二" }],
    );
    vi.mocked(analyticsService.getAnsweredQuestionIds).mockImplementation(async (ids) => (
      ids.includes("student-a") ? new Set(["q-own"])
        : new Set(["q-sibling", "q-sibling-same", "q-both"])
    ));
    vi.mocked(analyticsService.listPendingQuestionAssignments).mockResolvedValue([
      { studentId: "student-a", questionId: "q-pending" },
    ]);

    render(<MemoryRouter><QuestionBankPage studentIds={["student-a"]} hideStudentPicker /></MemoryRouter>);

    const siblingCheckbox = await screen.findByRole("checkbox", { name: "兄弟班级做过的题" });
    expect(siblingCheckbox).not.toBeChecked();
    await waitFor(() => expect(analyticsService.getAnsweredQuestionIds).toHaveBeenCalledWith(["student-a"], undefined, true));

    // 默认不选：只排除所选班级已做/待做，不传兄弟班级白名单，也不查兄弟班级名单。
    const defaultCall = vi.mocked(questionService.listQuestionPage).mock.calls.at(-1);
    expect(defaultCall?.[0].excludeQuestionIds).toEqual(expect.arrayContaining(["q-own", "q-pending"]));
    expect(defaultCall?.[0].excludeQuestionIds).not.toContain("q-sibling");
    expect(defaultCall?.[4]).toBeUndefined();
    expect(classService.listSchoolClasses).not.toHaveBeenCalled();

    fireEvent.click(siblingCheckbox);

    // 勾选后：所选班级已做/待做仍排除，兄弟班级已做题目以白名单传入（交集）。
    await waitFor(() => {
      expect(analyticsService.getAnsweredQuestionIds).toHaveBeenCalledWith(
        ["student-b", "student-c"],
        undefined,
        true,
      );
      const call = vi.mocked(questionService.listQuestionPage).mock.calls.at(-1);
      expect(call?.[0].excludeQuestionIds).toEqual(expect.arrayContaining(["q-own", "q-pending"]));
      expect(call?.[0].excludeQuestionIds).not.toContain("q-sibling");
      expect(call?.[4]?.onlyQuestionIds).toEqual(expect.arrayContaining(["q-sibling", "q-sibling-same", "q-both"]));
    });

    // 取消“自动排除”后子选项随之下线，不再排除做过题，也不再传白名单。
    fireEvent.click(screen.getByRole("checkbox", { name: "自动排除做过和待做的题目" }));
    expect(screen.queryByRole("checkbox", { name: "兄弟班级做过的题" })).not.toBeInTheDocument();
    await waitFor(() => {
      const call = vi.mocked(questionService.listQuestionPage).mock.calls.at(-1);
      expect(call?.[0].excludeQuestionIds).toEqual([]);
      expect(call?.[4]?.onlyQuestionIds).toBeUndefined();
    });
  });

  it("keeps the full own-unanswered list while the sibling roster is still loading", async () => {
    const students: Student[] = [
      { id: "student-a", name: "甲", studentNo: "1", schoolId: "school-2", classId: "class-1", grade: "高一", status: "active" },
      { id: "student-b", name: "乙", studentNo: "2", schoolId: "school-2", classId: "class-2", grade: "高一", status: "active" },
    ];
    const classes: SchoolClass[] = ["class-1", "class-2"].map((id, index) => ({
      id, type: "school", schoolId: "school-2", name: `高一（${index + 1}）班`,
      grade: "高一", gradeId: "grade-gaoyi", gradeYear: 2026, studentCount: 1,
      createdBy: "teacher-1", createdAt: "2026-09-01T00:00:00.000Z",
    }));
    vi.mocked(classService.listMyStudents).mockResolvedValue(students);
    vi.mocked(classService.listMyClasses).mockResolvedValue(classes);
    vi.mocked(classService.listResourceStudentChoices).mockResolvedValue(students);
    let resolveRoster: ((value: SchoolClass[]) => void) | undefined;
    vi.mocked(classService.listSchoolClasses).mockImplementation(() => new Promise((resolve) => {
      resolveRoster = resolve;
    }));
    vi.mocked(analyticsService.getAnsweredQuestionIds).mockResolvedValue(new Set(["q-sibling"]));

    render(<MemoryRouter><QuestionBankPage studentIds={["student-a"]} hideStudentPicker /></MemoryRouter>);

    fireEvent.click(await screen.findByRole("checkbox", { name: "兄弟班级做过的题" }));

    // 名单加载中：不传白名单（不限制），也不请求兄弟班级做题情况，避免误判为“没有”。
    await waitFor(() => expect(classService.listSchoolClasses).toHaveBeenCalled());
    expect(vi.mocked(questionService.listQuestionPage).mock.calls.at(-1)?.[4]?.onlyQuestionIds).toBeUndefined();
    expect(analyticsService.getAnsweredQuestionIds).not.toHaveBeenCalledWith(["student-b"], undefined, true);

    // 名单就绪后才按白名单取交集。
    resolveRoster?.(classes);
    await waitFor(() => {
      expect(vi.mocked(questionService.listQuestionPage).mock.calls.at(-1)?.[4]?.onlyQuestionIds).toEqual(["q-sibling"]);
    });
    expect(analyticsService.getAnsweredQuestionIds).toHaveBeenCalledWith(["student-b"], undefined, true);
  });

  it("shows an empty whitelist when the roster is ready but no sibling class has students", async () => {
    const students: Student[] = [
      { id: "student-a", name: "甲", studentNo: "1", schoolId: "school-2", classId: "class-1", grade: "高一", status: "active" },
    ];
    const classes: SchoolClass[] = [{
      id: "class-1", type: "school", schoolId: "school-2", name: "高一（1）班",
      grade: "高一", gradeId: "grade-gaoyi", gradeYear: 2026, studentCount: 1,
      createdBy: "teacher-1", createdAt: "2026-09-01T00:00:00.000Z",
    }];
    vi.mocked(classService.listMyStudents).mockResolvedValue(students);
    vi.mocked(classService.listMyClasses).mockResolvedValue(classes);
    vi.mocked(classService.listSchoolClasses).mockResolvedValue(classes);
    vi.mocked(classService.listResourceStudentChoices).mockResolvedValue(students);
    vi.mocked(analyticsService.getAnsweredQuestionIds).mockResolvedValue(new Set());

    render(<MemoryRouter><QuestionBankPage studentIds={["student-a"]} hideStudentPicker /></MemoryRouter>);

    fireEvent.click(await screen.findByRole("checkbox", { name: "兄弟班级做过的题" }));

    // 名单已就绪但没有兄弟班级学生：白名单为空集合（确实没有符合条件的题目），而不是回退为不限制。
    await waitFor(() => {
      expect(vi.mocked(questionService.listQuestionPage).mock.calls.at(-1)?.[4]?.onlyQuestionIds).toEqual([]);
    });
    // 没有兄弟班级学生时不应请求兄弟班级做题情况。
    expect(analyticsService.getAnsweredQuestionIds).not.toHaveBeenCalledWith([], undefined, true);
  });

  it("falls back to all own-unanswered questions when the sibling roster fails to load", async () => {
    const students: Student[] = [
      { id: "student-a", name: "甲", studentNo: "1", schoolId: "school-2", classId: "class-1", grade: "高一", status: "active" },
    ];
    vi.mocked(classService.listMyStudents).mockResolvedValue(students);
    vi.mocked(classService.listSchoolClasses).mockRejectedValue(new Error("boom"));
    vi.mocked(analyticsService.getAnsweredQuestionIds).mockResolvedValue(new Set(["q-own"]));

    render(<MemoryRouter><QuestionBankPage studentIds={["student-a"]} hideStudentPicker /></MemoryRouter>);

    fireEvent.click(await screen.findByRole("checkbox", { name: "兄弟班级做过的题" }));

    await waitFor(() => expect(classService.listSchoolClasses).toHaveBeenCalled());
    await waitFor(() => {
      const call = vi.mocked(questionService.listQuestionPage).mock.calls.at(-1);
      expect(call?.[0].excludeQuestionIds).toEqual(["q-own"]);
      expect(call?.[4]?.onlyQuestionIds).toBeUndefined();
    });
  });

  it("falls back to all own-unanswered questions when the sibling answered ids fail to load", async () => {
    const students: Student[] = [
      { id: "student-a", name: "甲", studentNo: "1", schoolId: "school-2", classId: "class-1", grade: "高一", status: "active" },
      { id: "student-b", name: "乙", studentNo: "2", schoolId: "school-2", classId: "class-2", grade: "高一", status: "active" },
    ];
    const classes: SchoolClass[] = ["class-1", "class-2"].map((id, index) => ({
      id, type: "school", schoolId: "school-2", name: `高一（${index + 1}）班`,
      grade: "高一", gradeId: "grade-gaoyi", gradeYear: 2026, studentCount: 1,
      createdBy: "teacher-1", createdAt: "2026-09-01T00:00:00.000Z",
    }));
    vi.mocked(classService.listMyStudents).mockResolvedValue(students);
    vi.mocked(classService.listMyClasses).mockResolvedValue(classes);
    vi.mocked(classService.listSchoolClasses).mockResolvedValue(classes);
    vi.mocked(classService.listResourceStudentChoices).mockResolvedValue(students);
    vi.mocked(analyticsService.getAnsweredQuestionIds).mockImplementation(async (ids) => {
      if (ids.includes("student-b")) throw new Error("boom");
      return new Set(["q-own"]);
    });

    render(<MemoryRouter><QuestionBankPage studentIds={["student-a"]} hideStudentPicker /></MemoryRouter>);

    fireEvent.click(await screen.findByRole("checkbox", { name: "兄弟班级做过的题" }));

    // 兄弟班级做题情况加载失败：不做限制（回退为所选班级未做过的全部题目），不传空白名单。
    await waitFor(() => expect(analyticsService.getAnsweredQuestionIds).toHaveBeenCalledWith(["student-b"], undefined, true));
    await waitFor(() => {
      const call = vi.mocked(questionService.listQuestionPage).mock.calls.at(-1);
      expect(call?.[0].excludeQuestionIds).toEqual(["q-own"]);
      expect(call?.[4]?.onlyQuestionIds).toBeUndefined();
    });
  });

  it("resets the sibling-class option when the selected students change", async () => {
    const students: Student[] = [
      { id: "student-a", name: "甲", studentNo: "1", schoolId: "school-2", classId: "class-1", grade: "高一", status: "active" },
      { id: "student-b", name: "乙", studentNo: "2", schoolId: "school-2", classId: "class-2", grade: "高一", status: "active" },
    ];
    const classes: SchoolClass[] = ["class-1", "class-2"].map((id, index) => ({
      id, type: "school", schoolId: "school-2", name: `高一（${index + 1}）班`,
      grade: "高一", gradeId: "grade-gaoyi", gradeYear: 2026, studentCount: 1,
      createdBy: "teacher-1", createdAt: "2026-09-01T00:00:00.000Z",
    }));
    vi.mocked(classService.listMyStudents).mockResolvedValue(students);
    vi.mocked(classService.listMyClasses).mockResolvedValue(classes);
    vi.mocked(classService.listSchoolClasses).mockResolvedValue(classes);
    vi.mocked(classService.listResourceStudentChoices).mockResolvedValue(students);
    vi.mocked(analyticsService.getAnsweredQuestionIds).mockResolvedValue(new Set(["q-sibling"]));

    const { rerender } = render(
      <MemoryRouter><QuestionBankPage studentIds={["student-a"]} hideStudentPicker /></MemoryRouter>,
    );

    const siblingCheckbox = await screen.findByRole("checkbox", { name: "兄弟班级做过的题" });
    fireEvent.click(siblingCheckbox);
    await waitFor(() => expect(siblingCheckbox).toBeChecked());

    // 切换所选学生：子选项回到默认不选，避免沿用上一批学生的口径。
    rerender(<MemoryRouter><QuestionBankPage studentIds={["student-b"]} hideStudentPicker /></MemoryRouter>);
    await waitFor(() => expect(siblingCheckbox).not.toBeChecked());
    await waitFor(() => {
      expect(vi.mocked(questionService.listQuestionPage).mock.calls.at(-1)?.[4]?.onlyQuestionIds).toBeUndefined();
    });
  });

  it("hides the sibling-class checkbox and never queries sibling answers when no student is selected", async () => {
    vi.mocked(questionService.listQuestionPage).mockResolvedValue({ items: [], total: 0 });

    render(<MemoryRouter><QuestionBankPage /></MemoryRouter>);

    await waitFor(() => expect(questionService.listQuestionPage).toHaveBeenCalled());
    expect(screen.queryByRole("checkbox", { name: "兄弟班级做过的题" })).not.toBeInTheDocument();
    expect(classService.listSchoolClasses).not.toHaveBeenCalled();
    expect(classService.listResourceStudentChoices).not.toHaveBeenCalled();
    expect(analyticsService.getAnsweredQuestionIds).not.toHaveBeenCalled();
  });
});
