import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import StudentLearningPage from "@/pages/analytics/StudentLearningPage";
import { useAuthStore } from "@/stores/auth";
import { classService } from "@/services/class";
import { settingsService } from "@/services/settings";
import { analyticsService } from "@/services/analytics";
import { knowledgeService } from "@/services/knowledge";
import { questionService } from "@/services/question";
import type { Question, SchoolClass, Teacher } from "@/types";

vi.mock("@/services/class", () => ({
  classService: {
    listMyClasses: vi.fn(),
    listMyStudents: vi.fn(),
    listStudentsByClass: vi.fn(),
    listSchoolClasses: vi.fn(),
    listResourceStudentChoices: vi.fn(),
  },
}));

vi.mock("@/services/settings", () => ({
  settingsService: {
    listClassTypes: vi.fn(),
  },
}));

vi.mock("@/services/studentInteraction", () => ({
  studentInteractionService: {
    listFollowedStudentIds: vi.fn().mockResolvedValue([]),
    listIgnoredStudentIds: vi.fn().mockResolvedValue([]),
    listByTeacher: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("@/services/knowledge", () => ({
  knowledgeService: {
    listChapters: vi.fn(),
    listKnowledgePoints: vi.fn(),
  },
}));

vi.mock("@/services/analytics", () => ({
  analyticsService: {
    getKnowledgeMastery: vi.fn(),
    getStudentAnswerDetails: vi.fn(),
    getSameGradeTypeAverage: vi.fn(),
    getPrevGradeBestClass: vi.fn(),
    getClassAverageMastery: vi.fn(),
    getAnsweredQuestionIds: vi.fn(),
  },
}));

vi.mock("@/services/question", () => ({
  questionService: {
    listQuestions: vi.fn(),
  },
}));

vi.mock("@/components/basket/AddToBasketDropdown", () => ({
  AddToBasketDropdown: ({ resourceId }: { resourceId: string }) => (
    <button type="button">加入资源篮 {resourceId}</button>
  ),
}));

function makeQuestion(id: string, stem: string, chapterIds: string[], knowledgePointIds: string[]): Question {
  return {
    id,
    teacherId: "teacher-1",
    schoolId: "school-1",
    type: "single",
    stem,
    options: ["选项 A", "选项 B"],
    answer: "答案 $x=2$",
    analysis: "解析 $x^2=4$",
    chapterIds,
    knowledgePointIds,
    difficulty: 2,
    recommendation: 3,
    usageCount: 0,
    remark: "",
    isShared: false,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
  };
}

const schoolClass: SchoolClass = {
  id: "class-1",
  type: "school",
  schoolId: "school-1",
  name: "高一（1）班",
  grade: "高一",
  studentCount: 0,
  createdBy: "teacher-1",
  createdAt: "2026-08-01T00:00:00.000Z",
};

describe("StudentLearningPage", () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({
      teacher: {
        id: "teacher-1",
        schoolId: "school-1",
      } as Teacher,
      loading: false,
      error: null,
    });

    vi.mocked(classService.listMyClasses).mockResolvedValue([schoolClass]);
    vi.mocked(classService.listMyStudents).mockResolvedValue([]);
    vi.mocked(classService.listStudentsByClass).mockResolvedValue([]);
    vi.mocked(classService.listSchoolClasses).mockResolvedValue([]);
    vi.mocked(classService.listResourceStudentChoices).mockResolvedValue([]);
    vi.mocked(settingsService.listClassTypes).mockResolvedValue([]);
    vi.mocked(knowledgeService.listChapters).mockResolvedValue([
      { id: "book-1", schoolId: "school-1", parentId: null, name: "苏教必修第一册", order: 1, level: 0 },
      { id: "chapter-1", schoolId: "school-1", parentId: "book-1", name: "集合章节", order: 1, level: 1 },
      { id: "book-2", schoolId: "school-1", parentId: null, name: "苏教必修第二册", order: 2, level: 0 },
    ]);
    vi.mocked(knowledgeService.listKnowledgePoints).mockResolvedValue([
      { id: "point-root", schoolId: "school-1", parentId: null, name: "集合", order: 1, level: 0 },
      { id: "point-1", schoolId: "school-1", parentId: "point-root", name: "集合的概念", order: 1, level: 1 },
    ]);
    vi.mocked(analyticsService.getKnowledgeMastery).mockResolvedValue([
      {
        knowledgePointId: "point-root",
        knowledgePointName: "集合",
        knowledgePointPath: ["集合"],
        totalAttempts: 0,
        correctCount: 0,
        partialCount: 0,
        wrongCount: 0,
        correctRate: 0,
        masteryLevel: "untrained",
      },
      {
        knowledgePointId: "point-1",
        knowledgePointName: "集合的概念",
        knowledgePointPath: ["集合", "集合的概念"],
        totalAttempts: 2,
        correctCount: 1,
        partialCount: 0,
        wrongCount: 1,
        correctRate: 0.5,
        masteryLevel: "weak",
      },
    ]);
    vi.mocked(analyticsService.getStudentAnswerDetails).mockResolvedValue([]);
    vi.mocked(analyticsService.getSameGradeTypeAverage).mockResolvedValue([]);
    vi.mocked(analyticsService.getPrevGradeBestClass).mockResolvedValue(null);
    vi.mocked(analyticsService.getClassAverageMastery).mockResolvedValue([]);
    vi.mocked(analyticsService.getAnsweredQuestionIds).mockResolvedValue(new Set());
    vi.mocked(questionService.listQuestions).mockResolvedValue([]);
  });

  it("defaults directory trees to collapsed and opens placement controls in a draggable directory modal", async () => {
    render(<StudentLearningPage />);

    expect(screen.getByRole("separator", { name: "调整左侧列表宽度" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "折叠左侧列表" }));
    expect(screen.getByRole("button", { name: "展开左侧列表" })).toBeInTheDocument();
    expect(localStorage.getItem("inteschool:student-learning-sidebar-width:collapsed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "展开左侧列表" }));

    fireEvent.click(await screen.findByRole("button", { name: "高一（1）班" }));

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /章节课训练与掌握情况/ })).toHaveAttribute("aria-selected", "true");
      expect(screen.getByRole("button", { name: "展开章节 苏教必修第一册" })).toBeInTheDocument();
      expect(screen.queryByText("集合章节")).not.toBeInTheDocument();
      expect(analyticsService.getStudentAnswerDetails).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: "展开章节 苏教必修第一册" }));
    expect(screen.getByText("集合章节")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "查看章节课目录 苏教必修第一册" }));
    expect(screen.getByRole("heading", { name: "苏教必修第一册" })).toBeInTheDocument();
    expect(document.querySelector("[data-modal-drag-handle]")).not.toBeNull();
    expect(screen.getByRole("button", { name: "置顶" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "正常" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "沉底" }));
    expect(localStorage.getItem("inteschool:student-learning:placements:school-1:teacher-1"))
      .toContain('"book-1":"bottom"');
    fireEvent.keyDown(window, { key: "Escape" });

    const chapterRows = screen.getAllByRole("row").map((row) => row.textContent ?? "");
    expect(chapterRows.findIndex((text) => text.includes("苏教必修第二册")))
      .toBeLessThan(chapterRows.findIndex((text) => text.includes("苏教必修第一册")));

    fireEvent.click(screen.getByRole("tab", { name: /知识点训练与掌握情况/ }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "展开知识点 集合" })).toBeInTheDocument();
      expect(screen.queryByText("集合的概念")).not.toBeInTheDocument();
    });
    const knowledgeRootRow = screen.getByRole("button", { name: "查看知识点目录 集合" }).closest("tr");
    expect(knowledgeRootRow).not.toBeNull();
    expect(within(knowledgeRootRow!).getAllByRole("cell").at(-1)).toHaveTextContent("未训练");
    fireEvent.click(screen.getByRole("button", { name: "展开知识点 集合" }));
    expect(within(knowledgeRootRow!).getAllByRole("cell").at(-1)).toBeEmptyDOMElement();
    expect(screen.getByTitle("集合\\集合的概念")).toHaveTextContent("集合的概念");

    fireEvent.click(screen.getByRole("button", { name: "查看知识点目录 集合的概念" }));
    expect(screen.getByText("知识点目录题目")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "置顶" }));
    expect(localStorage.getItem("inteschool:student-learning:placements:school-1:teacher-1"))
      .toContain('"point-1":"top"');
    expect(classService.listMyClasses).toHaveBeenCalledWith("school-1", "teacher-1");
  });

  it("hides parent mastery stats as soon as its child level is expanded", async () => {
    vi.mocked(knowledgeService.listChapters).mockResolvedValue([
      { id: "book-1", schoolId: "school-1", parentId: null, name: "选择性必修第二册", order: 1, level: 0 },
      { id: "chapter-1", schoolId: "school-1", parentId: "book-1", name: "第6章 空间向量与立体几何", order: 1, level: 1 },
      { id: "lesson-1", schoolId: "school-1", parentId: "chapter-1", name: "6.1.1 空间向量的线性运算", order: 1, level: 2 },
    ]);
    const answered = makeQuestion("q-hierarchy", "层级统计题", ["lesson-1"], ["point-1"]);
    vi.mocked(analyticsService.getStudentAnswerDetails).mockResolvedValue([
      {
        record: {
          id: "record-hierarchy",
          studentId: "student-1",
          questionId: answered.id,
          lectureId: "lecture-1",
          isCorrect: true,
          score: "correct",
          answeredAt: "2026-08-20T00:00:00.000Z",
        },
        question: answered,
      },
    ]);

    render(<StudentLearningPage />);
    fireEvent.click(await screen.findByRole("button", { name: "高一（1）班" }));

    const rootButton = await screen.findByRole("button", { name: "查看章节课目录 选择性必修第二册" });
    const rootRow = rootButton.closest("tr");
    expect(rootRow).not.toBeNull();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "展开章节 选择性必修第二册" })).toBeInTheDocument();
      expect(within(rootRow!).getAllByRole("cell")[1]).toHaveTextContent("1");
    });

    fireEvent.click(screen.getByRole("button", { name: "展开章节 选择性必修第二册" }));
    expect(within(rootRow!).getAllByRole("cell")[1]).toBeEmptyDOMElement();

    const chapterButton = screen.getByRole("button", { name: "查看章节课目录 第6章 空间向量与立体几何" });
    const chapterRow = chapterButton.closest("tr");
    expect(chapterRow).not.toBeNull();
    expect(within(chapterRow!).getAllByRole("cell")[1]).toHaveTextContent("1");

    fireEvent.click(screen.getByRole("button", { name: "展开章节 第6章 空间向量与立体几何" }));
    expect(within(chapterRow!).getAllByRole("cell")[1]).toBeEmptyDOMElement();

    const lessonRow = screen.getByRole("button", { name: "查看章节课目录 6.1.1 空间向量的线性运算" }).closest("tr");
    expect(lessonRow).not.toBeNull();
    expect(within(lessonRow!).getAllByRole("cell")[1]).toHaveTextContent("1");
  });

  it("shows only the clicked directory's answered and unanswered questions and allows adding both to baskets", async () => {
    const answeredInFirstBook = makeQuestion(
      "q-answered-in",
      "第一册已做：$x^2=4$",
      ["chapter-1"],
      ["point-1"],
    );
    const answeredOutside = makeQuestion(
      "q-answered-out",
      "第二册已做",
      ["book-2"],
      [],
    );
    const unansweredInFirstBook = makeQuestion(
      "q-unanswered-in",
      "第一册未做：$y^2=9$",
      ["chapter-1"],
      ["point-1"],
    );
    const unansweredOutside = makeQuestion(
      "q-unanswered-out",
      "第二册未做",
      ["book-2"],
      [],
    );

    vi.mocked(questionService.listQuestions).mockResolvedValue([
      answeredInFirstBook,
      answeredOutside,
      unansweredInFirstBook,
      unansweredOutside,
    ]);
    vi.mocked(analyticsService.getStudentAnswerDetails).mockResolvedValue([
      {
        record: {
          id: "record-in",
          studentId: "student-1",
          questionId: answeredInFirstBook.id,
          lectureId: "lecture-1",
          isCorrect: true,
          score: "correct",
          answeredAt: "2026-08-20T00:00:00.000Z",
        },
        question: answeredInFirstBook,
        lectureTitle: "第一册练习",
      },
      {
        record: {
          id: "record-out",
          studentId: "student-1",
          questionId: answeredOutside.id,
          lectureId: "lecture-2",
          isCorrect: false,
          score: "wrong",
          answeredAt: "2026-08-19T00:00:00.000Z",
        },
        question: answeredOutside,
        lectureTitle: "第二册练习",
      },
    ]);

    render(<StudentLearningPage />);
    fireEvent.click(await screen.findByRole("button", { name: "高一（1）班" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "查看章节课目录 苏教必修第一册" })).toBeInTheDocument();
      expect(analyticsService.getStudentAnswerDetails).toHaveBeenCalled();
    });

    expect(screen.queryByText(/第一册已做/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "查看章节课目录 苏教必修第一册" }));

    expect(await screen.findByText(/第一册已做/)).toBeInTheDocument();
    expect(screen.queryByText("第二册已做")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "加入资源篮 q-answered-in" })).toBeInTheDocument();
    expect(document.querySelector('[data-latex="x^2=4"]')).not.toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: /未做题/ }));
    expect(await screen.findByText(/第一册未做/)).toBeInTheDocument();
    expect(screen.queryByText("第二册未做")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "加入资源篮 q-unanswered-in" })).toBeInTheDocument();
    expect(document.querySelector('[data-latex="y^2=9"]')).not.toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: /已做题/ }));
    fireEvent.click(screen.getByRole("button", { name: "展开题目详情" }));
    expect(document.querySelector('[data-latex="x=2"]')).not.toBeNull();
  });

  it("updates historical mastery and navigates between linked directories", async () => {
    const question = makeQuestion("history-q", "历史记录题", ["chapter-1"], ["point-1"]);
    vi.mocked(questionService.listQuestions).mockResolvedValue([question]);
    vi.mocked(analyticsService.getStudentAnswerDetails).mockResolvedValue([
      { question, record: { id: "first", studentId: "student-1", questionId: question.id, lectureId: "lecture-1", isCorrect: false, score: "wrong", answeredAt: "2026-08-19T12:00:00" } },
      { question, record: { id: "second", studentId: "student-1", questionId: question.id, lectureId: "lecture-1", isCorrect: true, score: "correct", answeredAt: "2026-08-20T12:00:00" } },
    ]);
    render(<StudentLearningPage />);
    fireEvent.click(await screen.findByRole("button", { name: "高一（1）班" }));
    fireEvent.click(await screen.findByRole("button", { name: "查看章节课目录 苏教必修第一册" }));
    const panel = await screen.findByRole("region", { name: "学情追踪详情" });
    expect(within(panel).getByRole("button", { name: "中心节点 苏教必修第一册" })).toHaveTextContent("50%");
    fireEvent.change(within(panel).getByRole("slider", { name: "历史时间轴" }), { target: { value: "0" } });
    expect(within(panel).getByRole("button", { name: "中心节点 苏教必修第一册" })).toHaveTextContent("0%");
    expect(within(panel).getByRole("columnheader", { name: "08-19" })).toBeInTheDocument();
    expect(within(panel).queryByRole("columnheader", { name: "08-20" })).not.toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "查看知识网络 集合的概念" }));
    expect(screen.getByRole("heading", { name: "集合的概念" })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "中心节点 集合的概念" })).toHaveTextContent("0%");
    expect(screen.getAllByText(/历史记录题/)).toHaveLength(2);
  });

  it("keeps only questions the taught class has not done but sibling classes have done after opting in (#1768)", async () => {
    const siblingClass: SchoolClass = {
      id: "class-2",
      type: "school",
      schoolId: "school-1",
      name: "高一（2）班",
      grade: "高一",
      gradeId: "grade-gaoyi",
      gradeYear: 2026,
      studentCount: 1,
      createdBy: "teacher-1",
      createdAt: "2026-08-01T00:00:00.000Z",
    };
    const ownClass: SchoolClass = { ...schoolClass, gradeId: "grade-gaoyi", gradeYear: 2026 };
    const otherGradeClass: SchoolClass = {
      ...schoolClass,
      id: "class-3",
      name: "高二（1）班",
      grade: "高二",
      gradeId: "grade-gaoer",
      gradeYear: 2025,
    };
    vi.mocked(classService.listMyClasses).mockResolvedValue([ownClass]);
    vi.mocked(classService.listSchoolClasses).mockResolvedValue([ownClass, siblingClass, otherGradeClass]);
    const classStudents = [{
      id: "student-1", name: "甲", studentNo: "1", classId: "class-1",
      schoolId: "school-1", grade: "高一", status: "active" as const,
    }];
    vi.mocked(classService.listStudentsByClass).mockResolvedValue(classStudents);
    vi.mocked(classService.listMyStudents).mockResolvedValue(classStudents);
    vi.mocked(classService.listResourceStudentChoices).mockResolvedValue([
      { id: "student-1", name: "甲", classId: "class-1", schoolId: "school-1", grade: "高一" },
      { id: "student-2", name: "乙", classId: "class-2", schoolId: "school-1", grade: "高一" },
      { id: "student-3", name: "丙", classId: "class-3", schoolId: "school-1", grade: "高二" },
    ]);
    const ownDoneQuestion = makeQuestion("q-own-done", "本班已做题", ["chapter-1"], ["point-1"]);
    const siblingDoneQuestion = makeQuestion("q-sibling-done", "兄弟班已做题", ["chapter-1"], ["point-1"]);
    const freshQuestion = makeQuestion("q-fresh", "大家都未做题", ["chapter-1"], ["point-1"]);
    vi.mocked(questionService.listQuestions).mockResolvedValue([
      ownDoneQuestion, siblingDoneQuestion, freshQuestion,
    ]);
    vi.mocked(analyticsService.getStudentAnswerDetails).mockResolvedValue([
      {
        question: ownDoneQuestion,
        record: {
          id: "record-own", studentId: "student-1", questionId: ownDoneQuestion.id,
          lectureId: "lecture-1", isCorrect: true, score: "correct",
          answeredAt: "2026-08-20T00:00:00.000Z",
        },
      },
    ]);
    vi.mocked(analyticsService.getAnsweredQuestionIds).mockImplementation(async (ids) => (
      ids.includes("student-2") ? new Set(["q-sibling-done"]) : new Set(["q-own-done"])
    ));

    render(<StudentLearningPage />);
    fireEvent.click(await screen.findByRole("button", { name: "高一（1）班" }));
    fireEvent.click(await screen.findByRole("button", { name: "查看章节课目录 苏教必修第一册" }));
    fireEvent.click(await screen.findByRole("tab", { name: /未做题/ }));

    const checkbox = await screen.findByRole("checkbox", { name: "兄弟班级做过" });
    expect(checkbox).not.toBeChecked();
    // 未勾选：列出所教班级没做过的全部题目（兄弟班已做 + 大家都未做）。
    expect(screen.getByRole("tab", { name: /未做题（2）/ })).toBeInTheDocument();
    expect(screen.getByText("兄弟班已做题")).toBeInTheDocument();
    expect(screen.getByText("大家都未做题")).toBeInTheDocument();
    expect(analyticsService.getAnsweredQuestionIds).not.toHaveBeenCalled();

    fireEvent.click(checkbox);

    // 勾选：只保留“本班没做过 ∧ 兄弟班级做过”的题目，即白名单（交集）。
    await waitFor(() => {
      expect(analyticsService.getAnsweredQuestionIds).toHaveBeenCalledWith(["student-2"], undefined);
      expect(screen.getByRole("tab", { name: /未做题（1）/ })).toBeInTheDocument();
    });
    expect(screen.getByText("兄弟班已做题")).toBeInTheDocument();
    expect(screen.queryByText("大家都未做题")).not.toBeInTheDocument();

    // 取消勾选：回到全部未做题。
    fireEvent.click(screen.getByRole("checkbox", { name: "兄弟班级做过" }));
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /未做题（2）/ })).toBeInTheDocument();
    });
    expect(screen.getByText("兄弟班已做题")).toBeInTheDocument();
    expect(screen.getByText("大家都未做题")).toBeInTheDocument();
  });

  it("resets the sibling-class filter and reports a failure when the sibling roster cannot be loaded", async () => {
    vi.mocked(classService.listSchoolClasses).mockRejectedValue(new Error("boom"));
    const ownDoneQuestion = makeQuestion("q-own-done", "本班已做题", ["chapter-1"], ["point-1"]);
    const freshQuestion = makeQuestion("q-fresh", "大家都未做题", ["chapter-1"], ["point-1"]);
    vi.mocked(questionService.listQuestions).mockResolvedValue([ownDoneQuestion, freshQuestion]);
    vi.mocked(analyticsService.getStudentAnswerDetails).mockResolvedValue([
      {
        question: ownDoneQuestion,
        record: {
          id: "record-own", studentId: "student-1", questionId: ownDoneQuestion.id,
          lectureId: "lecture-1", isCorrect: true, score: "correct",
          answeredAt: "2026-08-20T00:00:00.000Z",
        },
      },
    ]);
    const classStudents = [{ id: "student-1", name: "甲", studentNo: "1", classId: "class-1", schoolId: "school-1", grade: "高一", status: "active" as const }];
    vi.mocked(classService.listStudentsByClass).mockResolvedValue(classStudents);
    vi.mocked(classService.listMyStudents).mockResolvedValue(classStudents);

    render(<StudentLearningPage />);
    fireEvent.click(await screen.findByRole("button", { name: "高一（1）班" }));
    fireEvent.click(await screen.findByRole("button", { name: "查看章节课目录 苏教必修第一册" }));
    fireEvent.click(await screen.findByRole("tab", { name: /未做题/ }));

    fireEvent.click(await screen.findByRole("checkbox", { name: "兄弟班级做过" }));

    // 加载失败：不做限制（回退为全部未做题）并明确提示，而不是误报“没有符合条件的题目”。
    await waitFor(() => {
      expect(screen.getByText("兄弟班级做题情况加载失败，已显示全部未做题")).toBeInTheDocument();
    });
    expect(screen.getByRole("tab", { name: /未做题（1）/ })).toBeInTheDocument();
    expect(screen.getByText("大家都未做题")).toBeInTheDocument();
    expect(analyticsService.getAnsweredQuestionIds).not.toHaveBeenCalled();
  });
});
