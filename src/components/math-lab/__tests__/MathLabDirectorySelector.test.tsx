import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MathLabDirectorySelector } from "@/components/math-lab/MathLabDirectorySelector";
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
    {
      id: "chapter-1",
      name: "第一章 集合与函数",
      type: "chapter",
      count: 0,
      children: [
        { id: "lesson-1", name: "第一节 函数性质", type: "chapter", count: 0, children: [] },
      ],
    },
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

const emptyTree: TreeNode = { id: "root", name: "空目录", type: "chapter", count: 0, children: [] };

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

function renderSelector(overrides: Partial<React.ComponentProps<typeof MathLabDirectorySelector>> = {}) {
  const onChapterIdsChange = vi.fn();
  const onKnowledgePointIdsChange = vi.fn();
  const utils = render(
    <MathLabDirectorySelector
      scopeId="teacher-1"
      chapterIds={[]}
      knowledgePointIds={[]}
      onChapterIdsChange={onChapterIdsChange}
      onKnowledgePointIdsChange={onKnowledgePointIdsChange}
      {...overrides}
    />,
  );
  return { ...utils, onChapterIdsChange, onKnowledgePointIdsChange };
}

describe("MathLabDirectorySelector", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useAuthStore.setState({ teacher, loading: false });
    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue(chapterTree);
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue(knowledgeTree);
  });

  it("shows chapter and knowledge tabs with selection counts", async () => {
    renderSelector({ chapterIds: ["chapter-2"], knowledgePointIds: ["point-1", "point-2"] });

    expect(await screen.findByRole("tab", { name: /章节课/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /章节课/ })).toHaveTextContent("已选 1");
    expect(screen.getByRole("tab", { name: /知识点/ })).toHaveTextContent("已选 2");
    expect(await screen.findByText("第一章 集合与函数")).toBeInTheDocument();
    expect(knowledgeService.getChapterTree).toHaveBeenCalledWith("teacher-1", false);
    expect(knowledgeService.getKnowledgeTree).toHaveBeenCalledWith("teacher-1", false);
  });

  it("checks chapters and knowledge points independently", async () => {
    const { onChapterIdsChange, onKnowledgePointIdsChange } = renderSelector();
    await screen.findByText("第一章 集合与函数");

    fireEvent.click(screen.getByRole("button", { name: "勾选第一章 集合与函数" }));
    expect(onChapterIdsChange).toHaveBeenCalledWith(["chapter-1", "lesson-1"]);
    expect(onKnowledgePointIdsChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("tab", { name: /知识点/ }));
    fireEvent.click(await screen.findByRole("button", { name: "勾选单调性" }));
    expect(onKnowledgePointIdsChange).toHaveBeenCalledWith(["point-1"]);
  });

  it("marks already selected directories as checked and unchecks them", async () => {
    const { onKnowledgePointIdsChange } = renderSelector({ knowledgePointIds: ["point-1"] });
    fireEvent.click(screen.getByRole("tab", { name: /知识点/ }));

    const checked = await screen.findByRole("button", { name: "取消勾选单调性" });
    expect(checked).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(checked);
    expect(onKnowledgePointIdsChange).toHaveBeenCalledWith([]);
  });

  it("supports searching inside the active directory", async () => {
    renderSelector();
    await screen.findByText("第一章 集合与函数");

    fireEvent.change(screen.getByPlaceholderText("搜索章节课..."), { target: { value: "几何" } });
    expect(screen.getByText("第二章 几何")).toBeInTheDocument();
    expect(screen.queryByText("第一章 集合与函数")).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("搜索章节课..."), { target: { value: "不存在" } });
    expect(screen.getByText("未匹配到节点")).toBeInTheDocument();
  });

  it("shows a retry action when loading fails and reloads on demand", async () => {
    vi.mocked(knowledgeService.getChapterTree).mockRejectedValueOnce(new Error("网络异常"));
    renderSelector();

    expect(await screen.findByTestId("math-lab-directory-error")).toHaveTextContent("章节课目录加载失败");
    fireEvent.click(screen.getByRole("button", { name: "重试" }));

    expect(await screen.findByText("第一章 集合与函数")).toBeInTheDocument();
    expect(knowledgeService.getChapterTree).toHaveBeenCalledTimes(2);
  });

  it("explains empty directories and missing teacher sessions", async () => {
    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue(emptyTree);
    const { unmount } = renderSelector();
    expect(await screen.findByText("暂无章节课目录")).toBeInTheDocument();
    unmount();

    renderSelector({ scopeId: undefined });
    expect(screen.getByText("未获取到当前教师信息，无法加载目录")).toBeInTheDocument();
    expect(knowledgeService.getKnowledgeTree).toHaveBeenCalledTimes(1);
  });

  it("hides directory kinds disabled for the current subject", async () => {
    useAuthStore.setState({
      teacher: { ...teacher, knowledgeTreeEnabled: { chapter: false, knowledge: false } } as Teacher,
      loading: false,
    });
    renderSelector();

    expect(await screen.findByText("当前学科未启用章节课与知识点目录")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /章节课/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /知识点/ })).not.toBeInTheDocument();
  });

  it("shows only the enabled directory tab when one kind is disabled", async () => {
    useAuthStore.setState({
      teacher: { ...teacher, knowledgeTreeEnabled: { chapter: true, knowledge: false } } as Teacher,
      loading: false,
    });
    const { onChapterIdsChange } = renderSelector();
    await screen.findByText("第一章 集合与函数");

    expect(screen.queryByRole("tab", { name: /知识点/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "勾选第二章 几何" }));
    expect(onChapterIdsChange).toHaveBeenCalledWith(["chapter-2"]);
  });

  it("keeps the tree region labelled for assistive technology", async () => {
    renderSelector();
    const panel = await screen.findByRole("tabpanel", { name: "章节课目录" });
    expect(within(panel).getByPlaceholderText("搜索章节课...")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /知识点/ }));
    await waitFor(() => {
      expect(screen.getByRole("tabpanel", { name: "知识点目录" })).toBeInTheDocument();
    });
  });
});
