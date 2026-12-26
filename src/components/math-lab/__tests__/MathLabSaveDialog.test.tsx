import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MathLabSaveDialog, type MathLabSavePayload } from "@/components/math-lab/MathLabSaveDialog";
import { useAuthStore } from "@/stores/auth";
import { knowledgeService } from "@/services/knowledge";
import type { Teacher, TreeNode } from "@/types";

vi.mock("@/services/knowledge", () => ({
  knowledgeService: {
    getChapterTree: vi.fn(),
    getKnowledgeTree: vi.fn(),
  },
}));

const chapterTree: TreeNode = {
  id: "root",
  name: "章节课",
  type: "chapter",
  count: 0,
  children: [
    { id: "chapter-1", name: "第一章 集合与函数", type: "chapter", count: 0, children: [] },
    { id: "chapter-2", name: "第二章 几何", type: "chapter", count: 0, children: [] },
  ],
};

const knowledgeTree: TreeNode = {
  id: "root",
  name: "知识点",
  type: "knowledge",
  count: 0,
  children: [
    { id: "point-1", name: "单调性", type: "knowledge", count: 0, children: [] },
    { id: "point-2", name: "奇偶性", type: "knowledge", count: 0, children: [] },
  ],
};

const teacher = {
  id: "teacher-1",
  name: "数学老师",
  avatar: "数",
  subject: "数学",
  schoolId: "school-1",
  roles: ["teacher"],
  affiliations: [],
  currentAffiliationId: null,
} as unknown as Teacher;

const baseProps = {
  open: true,
  gradeOptions: [{ value: "高一", label: "高一" }],
  schoolYearOptions: [{ value: "2026-2027", label: "2026-2027" }],
  defaultGrade: "高一",
  defaultSchoolYear: "2026-2027",
  defaultSemester: "上学期" as const,
  directoryScopeId: "teacher-1",
  onClose: vi.fn(),
};

function renderDialog(overrides: Partial<React.ComponentProps<typeof MathLabSaveDialog>> = {}) {
  const onSubmit = vi.fn<(payload: MathLabSavePayload) => void>();
  const utils = render(<MathLabSaveDialog {...baseProps} onSubmit={onSubmit} {...overrides} />);
  return { ...utils, onSubmit };
}

describe("MathLabSaveDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useAuthStore.setState({ teacher, loading: false });
    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue(chapterTree);
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue(knowledgeTree);
  });

  it("renders the directory selector below the textbook attributes", async () => {
    renderDialog();
    expect(await screen.findByText("第一章 集合与函数")).toBeInTheDocument();

    const region = screen.getByRole("region", { name: "所属章节课与知识点" });
    const semester = screen.getByLabelText("学期");
    expect(region.compareDocumentPosition(semester) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(within(region).getByRole("tab", { name: /章节课/ })).toBeInTheDocument();
    expect(within(region).getByRole("tab", { name: /知识点/ })).toBeInTheDocument();
  });

  it("submits the checked chapters and knowledge points", async () => {
    const { onSubmit } = renderDialog();
    await screen.findByText("第一章 集合与函数");

    fireEvent.click(screen.getByRole("button", { name: "勾选第一章 集合与函数" }));
    fireEvent.click(screen.getByRole("tab", { name: /知识点/ }));
    fireEvent.click(await screen.findByRole("button", { name: "勾选单调性" }));
    fireEvent.click(screen.getByRole("button", { name: "勾选奇偶性" }));

    fireEvent.change(screen.getByLabelText("素材标题"), { target: { value: "中位线探究" } });
    fireEvent.click(screen.getByTestId("math-lab-save-submit"));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      title: "中位线探究",
      description: "",
      grade: "高一",
      schoolYear: "2026-2027",
      semester: "上学期",
      chapterIds: ["chapter-1"],
      knowledgePointIds: ["point-1", "point-2"],
    });
  });

  it("prefills the selection from an existing material", async () => {
    const { onSubmit } = renderDialog({
      initialTitle: "已有实验",
      initialChapterIds: ["chapter-2"],
      initialKnowledgePointIds: ["point-2"],
    });

    expect(await screen.findByRole("button", { name: "取消勾选第二章 几何" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /章节课/ })).toHaveTextContent("已选 1");
    expect(screen.getByRole("tab", { name: /知识点/ })).toHaveTextContent("已选 1");

    fireEvent.click(screen.getByRole("button", { name: "取消勾选第二章 几何" }));
    fireEvent.click(screen.getByTestId("math-lab-save-submit"));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      title: "已有实验",
      chapterIds: [],
      knowledgePointIds: ["point-2"],
    });
  });

  it("resets the selection when the dialog is reopened", async () => {
    const { onSubmit, rerender } = renderDialog({ initialChapterIds: ["chapter-1"] });
    await screen.findByRole("button", { name: "取消勾选第一章 集合与函数" });

    rerender(<MathLabSaveDialog {...baseProps} open={false} onSubmit={onSubmit} initialChapterIds={["chapter-1"]} />);
    expect(screen.queryByLabelText("素材标题")).not.toBeInTheDocument();

    rerender(<MathLabSaveDialog {...baseProps} open onSubmit={onSubmit} initialChapterIds={["chapter-2"]} />);
    expect(await screen.findByRole("button", { name: "取消勾选第二章 几何" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "取消勾选第一章 集合与函数" })).not.toBeInTheDocument();
  });

  it("keeps the title validation before submitting", async () => {
    const { onSubmit } = renderDialog();
    await screen.findByText("第一章 集合与函数");

    fireEvent.change(screen.getByLabelText("素材标题"), { target: { value: "   " } });
    fireEvent.click(screen.getByTestId("math-lab-save-submit"));

    expect(await screen.findByRole("alert")).toHaveTextContent("请输入素材标题");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("does not load directories when the dialog is closed", async () => {
    renderDialog({ open: false });
    await waitFor(() => expect(knowledgeService.getChapterTree).not.toHaveBeenCalled());
    expect(knowledgeService.getKnowledgeTree).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("素材标题")).not.toBeInTheDocument();
  });

  it("warns instead of loading directories when there is no teacher session", async () => {
    const { onSubmit } = renderDialog({ directoryScopeId: undefined });
    expect(screen.getByText("未获取到当前教师信息，无法加载目录")).toBeInTheDocument();
    expect(knowledgeService.getChapterTree).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("素材标题"), { target: { value: "匿名实验" } });
    fireEvent.click(screen.getByTestId("math-lab-save-submit"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ chapterIds: [], knowledgePointIds: [] });
  });
});
