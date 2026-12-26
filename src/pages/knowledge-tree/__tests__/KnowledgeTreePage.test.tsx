import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import KnowledgeTreePage from "@/pages/knowledge-tree/KnowledgeTreePage";
import { useAuthStore } from "@/stores/auth";
import { knowledgeService } from "@/services/knowledge";
import { questionService } from "@/services/question";
import { basketService } from "@/services/basket";
import type { Teacher, TreeNode } from "@/types";

vi.mock("@/services/knowledge", () => ({
  knowledgeService: {
    getChapterTree: vi.fn(),
    getKnowledgeTree: vi.fn(),
    getMethodTree: vi.fn(),
    getErrorReasonTree: vi.fn(),
    listErrorReasons: vi.fn(),
    addErrorReason: vi.fn(),
    listThoughtMethods: vi.fn(),
    addThoughtMethod: vi.fn(),
    listDirectoryCatalogs: vi.fn(),
    getDirectoryCatalog: vi.fn(),
    createDirectoryCatalog: vi.fn(),
    renameDirectoryCatalog: vi.fn(),
    listDirectoryNodeAssociations: vi.fn(),
    createDirectoryNodeAssociation: vi.fn(),
    deleteDirectoryNodeAssociation: vi.fn(),
    listDirectoryDonations: vi.fn(),
    donateDirectory: vi.fn(),
    acceptDirectoryDonation: vi.fn(),
    activateDirectoryCatalog: vi.fn(),
    getAliasIds: vi.fn(),
    listChapters: vi.fn(),
    listKnowledgePoints: vi.fn(),
    addChapter: vi.fn(),
    addKnowledgePoint: vi.fn(),
    renameNode: vi.fn(),
    deleteNode: vi.fn(),
    mergeNodes: vi.fn(),
    moveNode: vi.fn(),
    setNodePrerequisites: vi.fn(),
    reorderSiblings: vi.fn(),
  },
}));

vi.mock("@/services/question", () => ({
  questionService: {
    listQuestions: vi.fn(),
  },
}));

vi.mock("@/components/question/QuestionCard", () => ({
  QuestionCard: () => <div data-testid="question-card" />,
}));

vi.mock("@/services/basket", () => ({
  basketService: {
    listBaskets: vi.fn(),
    addQuestion: vi.fn(),
  },
}));

const chapterTree: TreeNode = {
  id: "root",
  name: "全部章节",
  type: "chapter",
  count: 0,
  children: [
    {
      id: "chapter-course",
      name: "章节课",
      type: "chapter",
      count: 0,
      children: [],
    },
    {
      id: "chapter-target",
      name: "目标章节",
      type: "chapter",
      count: 2,
      children: [],
    },
  ],
};

const knowledgeTree: TreeNode = {
  id: "root",
  name: "全部知识点",
  type: "knowledge",
  count: 0,
  children: [],
};

describe("KnowledgeTreePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      teacher: {
        id: "teacher-1",
        schoolId: "school-1",
      } as Teacher,
      loading: false,
      error: null,
    });

    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue(chapterTree);
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue(knowledgeTree);
    vi.mocked(knowledgeService.getErrorReasonTree).mockResolvedValue({ id: "root", name: "全部错因", type: "error", count: 0, children: [] });
    vi.mocked(knowledgeService.listErrorReasons).mockResolvedValue([]);
    vi.mocked(knowledgeService.addErrorReason).mockResolvedValue({ id: "reason-new", schoolId: "school-1", parentId: null, name: "概念混淆", order: 1, level: 0 });
    vi.mocked(knowledgeService.getMethodTree).mockResolvedValue({
      id: "root", name: "全部思想方法", type: "method", count: 0, children: [],
    });
    vi.mocked(knowledgeService.listThoughtMethods).mockResolvedValue([]);
    vi.mocked(knowledgeService.addThoughtMethod).mockResolvedValue({
      id: "method-new", schoolId: "school-1", parentId: null, name: "数形结合", order: 1, level: 0,
    });
    vi.mocked(knowledgeService.listDirectoryCatalogs).mockImplementation(async (_teacherId, type) => [{
      id: `current-school-1-${type}`,
      schoolId: "school-1",
      type,
      name: type === "chapter" ? "默认章节课目录" : "默认知识点目录",
      nodeCount: type === "chapter" ? 2 : 0,
      isActive: true,
      createdAt: "2026-08-21T00:00:00.000Z",
      updatedAt: "2026-08-21T00:00:00.000Z",
    }]);
    vi.mocked(knowledgeService.listDirectoryDonations).mockResolvedValue([]);
    vi.mocked(knowledgeService.listDirectoryNodeAssociations).mockResolvedValue([]);
    vi.mocked(knowledgeService.getDirectoryCatalog).mockResolvedValue({
      id: "other-catalog",
      schoolId: "school-1",
      teacherId: "teacher-1",
      type: "chapter",
      name: "其他目录",
      rootName: "其他目录",
      nodes: [],
      isActive: false,
      createdAt: "2026-08-21T00:00:00.000Z",
      updatedAt: "2026-08-21T00:00:00.000Z",
    });
    vi.mocked(knowledgeService.createDirectoryCatalog).mockImplementation(async (_teacherId, type, name) => ({
      id: "catalog-new",
      schoolId: "school-1",
      teacherId: "teacher-1",
      type,
      name,
      rootName: name,
      nodeCount: 0,
      isActive: true,
      createdAt: "2026-08-21T00:00:00.000Z",
      updatedAt: "2026-08-21T00:00:00.000Z",
    }));
    vi.mocked(knowledgeService.renameDirectoryCatalog).mockImplementation(async (_teacherId, catalogId, name) => ({
      id: catalogId,
      schoolId: "school-1",
      teacherId: "teacher-1",
      type: "chapter",
      name,
      rootName: name,
      nodeCount: 2,
      isActive: true,
      createdAt: "2026-08-21T00:00:00.000Z",
      updatedAt: "2026-08-21T00:00:00.000Z",
    }));
    vi.mocked(knowledgeService.donateDirectory).mockResolvedValue({
      donation: {
        id: "donation-current",
        donorTeacherId: "teacher-1",
        donorSchoolId: "school-1",
        donorNickname: "本人",
        subject: "数学",
        type: "chapter",
        nodes: [],
        createdAt: "2026-08-21T00:00:00.000Z",
        updatedAt: "2026-08-21T00:00:00.000Z",
      },
      replaced: false,
    });
    vi.mocked(knowledgeService.activateDirectoryCatalog).mockImplementation(async (_teacherId, catalogId) => ({
      id: catalogId,
      schoolId: "school-1",
      type: "chapter",
      name: "目录",
      nodeCount: 0,
      isActive: true,
      createdAt: "2026-08-21T00:00:00.000Z",
      updatedAt: "2026-08-21T00:00:00.000Z",
    }));
    vi.mocked(knowledgeService.acceptDirectoryDonation).mockResolvedValue({
      id: "catalog-accepted",
      schoolId: "school-1",
      type: "chapter",
      name: "甲老师的章节课目录",
      nodeCount: 2,
      isActive: true,
      createdAt: "2026-08-21T00:00:00.000Z",
      updatedAt: "2026-08-21T00:00:00.000Z",
    });
    vi.mocked(knowledgeService.listKnowledgePoints).mockResolvedValue([]);
    vi.mocked(knowledgeService.addKnowledgePoint).mockResolvedValue({
      id: "point-new",
      schoolId: "school-1",
      parentId: null,
      name: "独立知识点",
      order: 1,
      level: 0,
    });
    vi.mocked(questionService.listQuestions).mockResolvedValue([]);
    vi.mocked(basketService.listBaskets).mockResolvedValue([]);
  });

  it("loads the personal directory without an active school", async () => {
    useAuthStore.setState({
      teacher: {
        id: "teacher-1",
        schoolId: null,
      } as Teacher,
      loading: false,
      error: null,
    });

    render(
      <MemoryRouter>
        <KnowledgeTreePage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("章节课")).toBeInTheDocument();
    expect(knowledgeService.getChapterTree).toHaveBeenCalledWith("teacher-1", true);
    expect(knowledgeService.listDirectoryCatalogs).toHaveBeenCalledWith("teacher-1", "chapter");
    expect(basketService.listBaskets).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("章节课"));
    await waitFor(() => {
      expect(questionService.listQuestions).not.toHaveBeenCalled();
    });
  });

  it("shows the current subject beside the page title after a subject switch", async () => {
    useAuthStore.setState({ teacher: {
      ...useAuthStore.getState().teacher!,
      subject: "数学",
      currentAffiliationId: "aff-1",
      affiliations: [{ id: "aff-1", schoolId: "school-1", subject: "数学", isCurrent: true }],
    } as Teacher });
    render(<MemoryRouter><KnowledgeTreePage /></MemoryRouter>);
    expect(screen.getByText("当前学科：数学")).toBeInTheDocument();
    const original = useAuthStore.getState().teacher!;
    useAuthStore.setState({ teacher: {
      ...original,
      subject: "英语",
      affiliations: original.affiliations.map((affiliation) => ({ ...affiliation, subject: "英语" })),
    } });
    await waitFor(() => expect(screen.getByText("当前学科：英语")).toBeInTheDocument());
  });

  it("starts with two knowledge-tree categories enabled and saves each user's switch", async () => {
    const updateProfile = vi.fn(async (patch: { knowledgeTreeEnabled?: Record<string, boolean> }) => {
      const old = useAuthStore.getState().teacher!;
      useAuthStore.setState({ teacher: {
        ...old,
        knowledgeTreeEnabled: { ...old.knowledgeTreeEnabled, ...patch.knowledgeTreeEnabled },
      } });
      return true;
    });
    useAuthStore.setState({ updateProfile });
    render(<MemoryRouter><KnowledgeTreePage /></MemoryRouter>);

    expect(screen.getByRole("checkbox", { name: "启用章节目录" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "启用知识点" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "启用思想方法" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "启用错因字典" })).not.toBeChecked();

    fireEvent.click(screen.getByRole("checkbox", { name: "启用思想方法" }));
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ knowledgeTreeEnabled: { method: true } }));
    expect(screen.getByRole("checkbox", { name: "启用思想方法" })).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "启用章节目录" }));
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ knowledgeTreeEnabled: { chapter: false } }));
    expect(screen.getByRole("checkbox", { name: "启用章节目录" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "启用知识点" })).toBeChecked();
  });

  it("uses the knowledge-tree root after switching from a selected chapter", async () => {
    render(
      <MemoryRouter>
        <KnowledgeTreePage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByText("章节课"));
    expect(screen.getByRole("button", { name: "添加节点到「章节课」" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "知识点" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "添加节点到「全部知识点」" })).toBeInTheDocument();
    });
    expect(screen.queryByText("章节课")).not.toBeInTheDocument();
  });

  it("switches to error dictionary and adds a nested error reason", async () => {
    render(<MemoryRouter><KnowledgeTreePage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "错因字典" }));
    expect(await screen.findByRole("button", { name: "添加节点到「全部错因」" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "添加节点到「全部错因」" }));
    fireEvent.change(screen.getByLabelText("节点名称"), { target: { value: "概念混淆" } });
    fireEvent.click(screen.getByRole("button", { name: /^添加$/ }));
    await waitFor(() => expect(knowledgeService.addErrorReason).toHaveBeenCalledWith("teacher-1", null, "概念混淆"));
  });

  it("switches to an independent thought-method tree and adds a node", async () => {
    render(
      <MemoryRouter>
        <KnowledgeTreePage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "思想方法" }));
    expect(await screen.findByRole("button", { name: "添加节点到「全部思想方法」" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "添加节点到「全部思想方法」" }));
    fireEvent.change(screen.getByLabelText("节点名称"), { target: { value: "数形结合" } });
    fireEvent.click(screen.getByRole("button", { name: "添加" }));
    await waitFor(() => expect(knowledgeService.addThoughtMethod)
      .toHaveBeenCalledWith("teacher-1", null, "数形结合"));
  });

  it("adds a knowledge point without loading or selecting a chapter", async () => {
    render(
      <MemoryRouter>
        <KnowledgeTreePage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "知识点" }));
    fireEvent.click(await screen.findByRole("button", { name: "添加节点到「全部知识点」" }));
    fireEvent.change(screen.getByLabelText("节点名称"), { target: { value: "独立知识点" } });
    fireEvent.click(screen.getByRole("button", { name: "添加" }));

    await waitFor(() => {
      expect(knowledgeService.addKnowledgePoint).toHaveBeenCalledWith(
        "school-1",
        null,
        "独立知识点",
        undefined,
      );
    });
    expect(knowledgeService.listChapters).not.toHaveBeenCalled();
  });

  it("adds a child chapter from the selected node's detail actions", async () => {
    vi.mocked(knowledgeService.listChapters).mockResolvedValue([]);
    vi.mocked(knowledgeService.addChapter).mockResolvedValue({
      id: "chapter-new",
      schoolId: "school-1",
      parentId: "chapter-course",
      name: "新的子章节",
      order: 1,
      level: 1,
    });

    render(
      <MemoryRouter>
        <KnowledgeTreePage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByText("章节课"));
    const addChild = screen.getByRole("button", { name: "增加子节点" });
    const rename = screen.getByRole("button", { name: "改名" });
    expect(addChild.compareDocumentPosition(rename) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(addChild);
    expect(screen.getByText("父节点：章节课")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("节点名称"), { target: { value: "新的子章节" } });
    fireEvent.click(screen.getByRole("button", { name: "添加" }));

    await waitFor(() => {
      expect(knowledgeService.addChapter).toHaveBeenCalledWith(
        "teacher-1", "chapter-course", "新的子章节",
      );
    });
  });

  it("adds a child knowledge point from the selected node's detail actions", async () => {
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue({
      ...knowledgeTree,
      children: [{
        id: "point-parent",
        name: "函数",
        type: "knowledge",
        count: 0,
        children: [],
      }],
    });
    vi.mocked(knowledgeService.listKnowledgePoints).mockResolvedValue([]);

    render(
      <MemoryRouter>
        <KnowledgeTreePage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "知识点" }));
    fireEvent.click(await screen.findByText("函数"));
    fireEvent.click(screen.getByRole("button", { name: "增加子节点" }));
    expect(screen.getByText("父节点：函数")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("节点名称"), { target: { value: "一次函数" } });
    fireEvent.click(screen.getByRole("button", { name: "添加" }));

    await waitFor(() => {
      expect(knowledgeService.addKnowledgePoint).toHaveBeenCalledWith(
        "school-1", "point-parent", "一次函数", undefined,
      );
    });
  });

  it("moves a chapter by dragging it onto the new parent", async () => {
    render(
      <MemoryRouter>
        <KnowledgeTreePage />
      </MemoryRouter>,
    );

    const sourceRow = (await screen.findByText("章节课")).parentElement!;
    const targetRow = screen.getByText("目标章节").parentElement!;
    const dataTransfer = {
      effectAllowed: "none",
      dropEffect: "none",
      setData: vi.fn(),
      getData: vi.fn(),
    };

    fireEvent.dragStart(sourceRow, { dataTransfer });
    fireEvent.dragOver(targetRow, { dataTransfer });
    fireEvent.drop(targetRow, { dataTransfer });

    await waitFor(() => {
      expect(knowledgeService.moveNode).toHaveBeenCalledWith(
        "chapter-course",
        "chapter",
        "chapter-target",
      );
    });
  });

  it("keeps expanded branches and the selected node while an edit refreshes the tree", async () => {
    const initialTree: TreeNode = {
      id: "root",
      name: "全部章节",
      type: "chapter",
      count: 0,
      children: [
        {
          id: "chapter-parent",
          name: "第一单元",
          type: "chapter",
          count: 0,
          children: [
            {
              id: "chapter-selected",
              name: "选中章节",
              type: "chapter",
              count: 0,
              children: [],
            },
            {
              id: "chapter-sibling",
              name: "同级章节",
              type: "chapter",
              count: 0,
              children: [],
            },
          ],
        },
      ],
    };
    const refreshedTree: TreeNode = {
      ...initialTree,
      children: initialTree.children.map((node) => ({
        ...node,
        children: node.children.map((child) =>
          child.id === "chapter-selected"
            ? { ...child, name: "选中章节（新）" }
            : child,
        ),
      })),
    };
    let resolveRefresh!: (tree: TreeNode) => void;
    const refreshPromise = new Promise<TreeNode>((resolve) => {
      resolveRefresh = resolve;
    });

    vi.mocked(knowledgeService.getChapterTree)
      .mockResolvedValueOnce(initialTree)
      .mockReturnValueOnce(refreshPromise);
    vi.mocked(knowledgeService.renameNode).mockResolvedValue();

    render(
      <MemoryRouter>
        <KnowledgeTreePage />
      </MemoryRouter>,
    );

    const parentLabel = await screen.findByText("第一单元");
    const parentRow = parentLabel.parentElement!;
    fireEvent.click(parentRow.querySelector("button")!);
    fireEvent.click(screen.getByText("选中章节"));
    expect(screen.getByText("同级章节")).toBeVisible();
    expect(screen.getByRole("button", { name: "添加节点到「选中章节」" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "改名" }));
    fireEvent.change(screen.getByLabelText("节点名称"), { target: { value: "选中章节（新）" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => {
      expect(knowledgeService.renameNode).toHaveBeenCalledWith(
        "chapter-selected",
        "chapter",
        "选中章节（新）",
      );
    });

    expect(screen.getByText("同级章节")).toBeVisible();
    expect(screen.getByRole("button", { name: "添加节点到「选中章节」" })).toBeInTheDocument();

    resolveRefresh(refreshedTree);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "添加节点到「选中章节（新）」" })).toBeInTheDocument();
    });
    expect(screen.getByText("同级章节")).toBeVisible();
  });

  it("merges a selected node into another child of the same parent", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);

    render(
      <MemoryRouter>
        <KnowledgeTreePage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByText("章节课"));
    fireEvent.click(screen.getByRole("button", { name: "合并" }));
    fireEvent.click(screen.getByRole("button", { name: /合并到.*目标章节/ }));

    await waitFor(() => {
      expect(knowledgeService.mergeNodes).toHaveBeenCalledWith(
        "chapter-course",
        "chapter-target",
        "chapter",
      );
    });
    expect(window.confirm).toHaveBeenCalledWith(
      "确定将「章节课」合并到「目标章节」吗？目标节点将保留，子节点和资源关联会一并迁移。",
    );
  });

  it("previews a same-subject donated directory before accepting it as a new catalog", async () => {
    vi.mocked(knowledgeService.listDirectoryDonations).mockResolvedValue([{
      id: "directory-donation-1",
      donorTeacherId: "teacher-2",
      donorSchoolId: "school-2",
      donorNickname: "甲老师",
      subject: "数学",
      type: "chapter",
      nodes: [
        {
          id: "donated-parent",
          parentId: null,
          name: "必修一",
          order: 1,
          level: 0,
        },
        {
          id: "donated-child",
          parentId: "donated-parent",
          name: "集合",
          order: 1,
          level: 1,
        },
      ],
      createdAt: "2026-08-20T00:00:00.000Z",
      updatedAt: "2026-08-21T00:00:00.000Z",
    }]);

    render(
      <MemoryRouter>
        <KnowledgeTreePage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /浏览同学科捐赠/ }));
    fireEvent.click(await screen.findByRole("button", { name: /甲老师/ }));

    expect(screen.getByText("甲老师捐赠的章节课目录")).toBeInTheDocument();
    expect(screen.getByText("必修一")).toBeInTheDocument();
    expect(screen.getByText("集合")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "新建目录体系" }));
    await waitFor(() => {
      expect(knowledgeService.acceptDirectoryDonation).toHaveBeenCalledWith(
        "teacher-1",
        "directory-donation-1",
        "new",
      );
    });
  });

  it("renames the active chapter catalog and root label", async () => {

    render(
      <MemoryRouter>
        <KnowledgeTreePage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "目录改名" }));
    fireEvent.change(screen.getByLabelText("节点名称"), { target: { value: "人教A版" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(knowledgeService.renameDirectoryCatalog).toHaveBeenCalledWith(
        "teacher-1",
        "current-school-1-chapter",
        "人教A版",
      );
    });
  });

  it("creates another chapter catalog and activates it", async () => {

    render(
      <MemoryRouter>
        <KnowledgeTreePage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "新建目录" }));
    fireEvent.change(screen.getByLabelText("节点名称"), { target: { value: "苏教版" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(knowledgeService.createDirectoryCatalog).toHaveBeenCalledWith(
        "teacher-1",
        "chapter",
        "苏教版",
      );
    });
  });

  it("associates a node with the corresponding node in another catalog", async () => {
    vi.mocked(knowledgeService.listDirectoryCatalogs).mockResolvedValue([
      {
        id: "catalog-a",
        schoolId: "school-1",
        teacherId: "teacher-1",
        type: "chapter",
        name: "人教A版",
        rootName: "人教A版",
        nodeCount: 2,
        isActive: true,
        createdAt: "2026-08-21T00:00:00.000Z",
        updatedAt: "2026-08-21T00:00:00.000Z",
      },
      {
        id: "catalog-b",
        schoolId: "school-1",
        teacherId: "teacher-1",
        type: "chapter",
        name: "苏教版",
        rootName: "苏教版",
        nodeCount: 1,
        isActive: false,
        createdAt: "2026-08-21T00:00:00.000Z",
        updatedAt: "2026-08-21T00:00:00.000Z",
      },
    ]);
    vi.mocked(knowledgeService.getDirectoryCatalog).mockResolvedValue({
      id: "catalog-b",
      schoolId: "school-1",
      teacherId: "teacher-1",
      type: "chapter",
      name: "苏教版",
      rootName: "苏教版",
      nodes: [{
        id: "chapter-su",
        parentId: null,
        name: "集合",
        order: 1,
        level: 0,
      }],
      isActive: false,
      createdAt: "2026-08-21T00:00:00.000Z",
      updatedAt: "2026-08-21T00:00:00.000Z",
    });
    vi.mocked(knowledgeService.createDirectoryNodeAssociation).mockResolvedValue({
      id: "association-1",
      teacherId: "teacher-1",
      type: "chapter",
      sourceCatalogId: "catalog-a",
      sourceNodeId: "chapter-course",
      targetCatalogId: "catalog-b",
      targetNodeId: "chapter-su",
      createdAt: "2026-08-21T00:00:00.000Z",
    });

    render(
      <MemoryRouter>
        <KnowledgeTreePage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByText("章节课"));
    fireEvent.click(screen.getByRole("button", { name: "关联目录节点" }));
    fireEvent.change(await screen.findByLabelText("目标节点"), {
      target: { value: "chapter-su" },
    });
    fireEvent.click(screen.getByRole("button", { name: "建立关联" }));

    await waitFor(() => {
      expect(knowledgeService.createDirectoryNodeAssociation).toHaveBeenCalledWith(
        "teacher-1",
        "catalog-a",
        "chapter-course",
        "catalog-b",
        "chapter-su",
      );
    });
  });
  it("lets teachers add a chapter or knowledge prerequisite to a tree node", async () => {
    vi.mocked(knowledgeService.listChapters).mockResolvedValue([
      { id: "chapter-course", teacherId: "teacher-1", schoolId: "school-1", parentId: null, name: "章节课", order: 1, level: 0 },
      { id: "chapter-target", teacherId: "teacher-1", schoolId: "school-1", parentId: null, name: "目标章节", order: 2, level: 0 },
    ]);
    vi.mocked(knowledgeService.listKnowledgePoints).mockResolvedValue([
      { id: "knowledge-first", teacherId: "teacher-1", schoolId: "school-1", parentId: null, name: "集合知识点", order: 1, level: 0 },
    ]);
    vi.mocked(knowledgeService.setNodePrerequisites).mockResolvedValue();

    render(<MemoryRouter><KnowledgeTreePage /></MemoryRouter>);
    fireEvent.click(await screen.findByText("章节课"));
    fireEvent.click(screen.getByRole("button", { name: "添加前置节点" }));
    fireEvent.click(await screen.findByRole("button", { name: "前置知识点" }));
    fireEvent.click(screen.getByRole("button", { name: "集合知识点" }));
    await waitFor(() => expect(knowledgeService.setNodePrerequisites).toHaveBeenCalledWith(
      "teacher-1", "chapter", "chapter-course", [{ type: "knowledge", id: "knowledge-first" }],
    ));
  });

  it("renders dashed prerequisites and navigates to their referenced nodes", async () => {
    const relatedTree: TreeNode = {
      ...chapterTree,
      children: chapterTree.children.map((node) => node.id === "chapter-target"
        ? { ...node, prerequisites: [{ type: "chapter", id: "chapter-course" }] }
        : node),
    };
    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue(relatedTree);
    vi.mocked(knowledgeService.listChapters).mockResolvedValue([
      { id: "chapter-course", teacherId: "teacher-1", schoolId: "school-1", parentId: null, name: "章节课", order: 1, level: 0 },
      { id: "chapter-target", teacherId: "teacher-1", schoolId: "school-1", parentId: null, name: "目标章节", order: 2, level: 0 },
    ]);
    render(<MemoryRouter><KnowledgeTreePage /></MemoryRouter>);
    const links = await screen.findAllByRole("button", { name: "前置章节课 章节课" });
    expect(links[0]).toHaveClass("border-dashed");
    fireEvent.click(links[0]);
    expect(await screen.findByRole("heading", { name: "章节课" })).toBeInTheDocument();
  });

});
