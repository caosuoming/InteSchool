import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MathLabPage from "@/pages/math-lab/MathLabPage";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { materialService } from "@/services/material";
import { knowledgeService } from "@/services/knowledge";
import { toast } from "@/stores/ui";
import type { Material, Teacher, TreeNode } from "@/types";

vi.mock("@/services/material", () => ({
  materialService: {
    listMaterials: vi.fn(),
    getMaterial: vi.fn(),
    createMaterial: vi.fn(),
    updateMaterial: vi.fn(),
    deleteMaterial: vi.fn(),
  },
}));
vi.mock("@/services/knowledge", () => ({
  knowledgeService: {
    getChapterTree: vi.fn(),
    getKnowledgeTree: vi.fn(),
  },
}));
vi.mock("@/stores/ui", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  useUIStore: () => ({ toasts: [] }),
}));
vi.mock("@/hooks/useSchoolResourceOptions", () => ({
  useSchoolResourceOptions: () => ({
    gradeOptions: [{ value: "高一", label: "高一" }],
    schoolYearOptions: [{ value: "2026-2027", label: "2026-2027" }],
    semesterOptions: [
      { value: "上学期", label: "上学期" },
      { value: "下学期", label: "下学期" },
    ],
    defaultGrade: "高一",
    defaultSchoolYear: "2026-2027",
    defaultSemester: "上学期",
    ready: true,
  }),
}));

function createFakeContext() {
  const noop = vi.fn();
  const context: Record<string, unknown> = {
    setTransform: noop, clearRect: noop, fillRect: noop, strokeRect: noop,
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, arc: noop,
    fill: noop, stroke: noop, setLineDash: noop, fillText: noop,
    measureText: vi.fn(() => ({ width: 24 })), save: noop, restore: noop,
  };
  return new Proxy(context, {
    get(target, property) {
      if (property in target) return target[property as string];
      return noop;
    },
    set(target, property, value) {
      target[property as string] = value;
      return true;
    },
  });
}

function installPointerEventPolyfill() {
  if (typeof window.PointerEvent === "function") return;
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 0;
    }
  }
  Object.defineProperty(window, "PointerEvent", {
    value: PointerEventPolyfill, configurable: true, writable: true,
  });
}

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

const CENTER = { x: 480, y: 290 };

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
  children: [{ id: "point-1", name: "单调性", type: "knowledge", count: 0, children: [] }],
};

function clickCanvas(canvas: HTMLElement, x = CENTER.x, y = CENTER.y) {
  fireEvent.pointerDown(canvas, { clientX: x, clientY: y, pointerId: 1, button: 0 });
  fireEvent.pointerUp(canvas, { clientX: x, clientY: y, pointerId: 1, button: 0 });
}

function renderPage(entry = "/math-lab") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <MathLabPage />
    </MemoryRouter>,
  );
}

let fullscreenElement: Element | null;

describe("MathLabPage", () => {
  beforeEach(() => {
    window.localStorage.removeItem("inteschool:math-lab:quick-tools:v1");
    vi.clearAllMocks();
    installPointerEventPolyfill();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(createFakeContext() as never);
    useSettingsStore.setState({ appearanceMode: "light" });
    useAuthStore.setState({ teacher, loading: false });
    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue(chapterTree);
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue(knowledgeTree);
    fullscreenElement = null;
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => fullscreenElement,
    });
    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true,
      value: vi.fn(async () => {
        fullscreenElement = document.documentElement;
        document.dispatchEvent(new Event("fullscreenchange"));
      }),
    });
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true,
      value: vi.fn(async () => {
        fullscreenElement = null;
        document.dispatchEvent(new Event("fullscreenchange"));
      }),
    });
    vi.mocked(materialService.createMaterial).mockImplementation(async (_teacherId, _schoolId, input) => ({
      id: "mat-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      title: input.title,
      description: input.description,
      chapterIds: input.chapterIds,
      knowledgePointIds: input.knowledgePointIds,
      grade: input.grade,
      schoolYear: input.schoolYear,
      semester: input.semester,
      type: input.type,
      content: input.content,
      tags: input.tags,
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    }) as Material);
    vi.mocked(materialService.updateMaterial).mockImplementation(async (id, patch) => ({
      id,
      teacherId: "teacher-1",
      schoolId: "school-1",
      title: patch.title || "",
      description: patch.description,
      chapterIds: [],
      knowledgePointIds: [],
      grade: patch.grade || "高一",
      schoolYear: patch.schoolYear || "2026-2027",
      semester: patch.semester || "上学期",
      type: "mathLab",
      content: patch.content || "",
      tags: ["数学实验"],
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-02T00:00:00.000Z",
    }) as Material);
  });

  it("toggles fullscreen from the toolbar and keeps the button state in sync", async () => {
    renderPage();
    const button = screen.getByRole("button", { name: "全屏" });
    expect(screen.getByTestId("math-lab-page")).toHaveAttribute("data-fullscreen", "false");
    expect(screen.getByRole("heading", { name: "数学实验" })).toBeInTheDocument();

    fireEvent.click(button);
    expect(document.documentElement.requestFullscreen).toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "退出全屏" })).toBeInTheDocument();
    });
    expect(screen.getByTestId("math-lab-page")).toHaveAttribute("data-fullscreen", "true");
    expect(screen.getByText("全屏演示中")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "退出全屏" }));
    expect(document.exitFullscreen).toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("math-lab-page")).toHaveAttribute("data-fullscreen", "false");
    });
    expect(screen.getByRole("button", { name: "全屏" })).toBeInTheDocument();
  });

  it("falls back to in-page maximize when fullscreen API is unavailable", async () => {
    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true,
      value: undefined,
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "全屏" }));
    expect(screen.getByTestId("math-lab-page")).toHaveAttribute("data-fullscreen", "true");
    expect(screen.getByRole("button", { name: "退出全屏" })).toBeInTheDocument();

    // Esc 退出页面内最大化
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => {
      expect(screen.getByTestId("math-lab-page")).toHaveAttribute("data-fullscreen", "false");
    });
  });

  it("syncs with browser fullscreenchange when the user leaves fullscreen with Esc", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "全屏" }));
    await waitFor(() => expect(fullscreenElement).toBe(document.documentElement));
    fullscreenElement = null;
    document.dispatchEvent(new Event("fullscreenchange"));
    await waitFor(() => {
      expect(screen.getByTestId("math-lab-page")).toHaveAttribute("data-fullscreen", "false");
    });
    expect(screen.getByRole("button", { name: "全屏" })).toBeInTheDocument();
  });

  it("aligns compact page actions with the title and embeds 2D/3D tabs in the primary toolbar", async () => {
    renderPage();
    const header = screen.getByTestId("math-lab-header");
    const title = within(header).getByRole("heading", { name: "数学实验" });
    const actions = within(header).getByTestId("math-lab-page-actions");
    expect(title).toBeInTheDocument();
    expect(within(actions).getByTestId("math-lab-page-save")).toBeInTheDocument();
    expect(within(actions).getByRole("button", { name: "全屏" })).toBeInTheDocument();
    expect(within(actions).getByRole("button", { name: /撤销/ })).toBeInTheDocument();
    expect(within(actions).getByRole("button", { name: /重做/ })).toBeInTheDocument();
    expect(within(actions).getByRole("button", { name: /清空/ })).toBeInTheDocument();
    expect(actions.className).toContain("flex-nowrap");
    expect(actions.className).toContain("gap-0.5");

    const primary = screen.getByTestId("math-lab-2d-primary-toolbar");
    const tabRow = within(primary).getByTestId("math-lab-tab-row");
    const labels = within(tabRow).getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"));
    expect(labels).toEqual(["2D", "3D"]);
    expect(screen.queryByRole("tab", { name: "平面几何" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "立体几何" })).not.toBeInTheDocument();
    expect(primary).toHaveAttribute("role", "toolbar");
    expect(primary).toHaveAttribute("aria-label", "2D 数学实验一级工具栏");

    fireEvent.click(screen.getByRole("tab", { name: "3D" }));
    const primary3d = screen.getByTestId("math-lab-3d-primary-toolbar");
    expect(within(primary3d).getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"))).toEqual(["2D", "3D"]);
    expect(within(header).getByTestId("math-lab-page-actions")).toBe(actions);

    const panel3d = screen.getByTestId("math-lab-3d-panel");
    for (const name of [/保存到素材库/, /全屏/, /退出全屏/, /^撤销$/, /^重做$/, /^清空$/]) {
      expect(within(panel3d).queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("drives undo/redo/clear from the top action bar with disabled states for both panels", () => {
    renderPage();
    const undo = screen.getByRole("button", { name: /撤销/ });
    const redo = screen.getByRole("button", { name: /重做/ });
    const clear = screen.getByRole("button", { name: /清空/ });
    expect(undo).toBeDisabled();
    expect(redo).toBeDisabled();
    expect(clear).toBeDisabled();

    const canvas = screen.getByTestId("geo-canvas-2d") as HTMLCanvasElement;
    fireEvent.click(screen.getByRole("button", { name: "点" }));
    clickCanvas(canvas, CENTER.x, CENTER.y);
    expect(screen.getAllByText(/1 个对象/).length).toBeGreaterThan(0);
    expect(undo).toBeEnabled();
    expect(redo).toBeDisabled();
    expect(clear).toBeEnabled();

    fireEvent.click(undo);
    expect(screen.getAllByText(/0 个对象/).length).toBeGreaterThan(0);
    expect(redo).toBeEnabled();
    expect(clear).toBeDisabled();

    fireEvent.click(redo);
    expect(screen.getAllByText(/1 个对象/).length).toBeGreaterThan(0);
    fireEvent.click(clear);
    expect(screen.getAllByText(/0 个对象/).length).toBeGreaterThan(0);

    // 3D 面板共用同一标题行全局操作
    fireEvent.click(screen.getByRole("tab", { name: "3D" }));
    const panel3d = screen.getByTestId("math-lab-3d-panel");
    for (const name of [/保存到素材库/, /全屏/, /退出全屏/, /^撤销$/, /^重做$/, /^清空$/]) {
      expect(within(panel3d).queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: /撤销/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "常用模型" }));
    fireEvent.click(screen.getByRole("button", { name: "添加长方体" }));
    expect(screen.getByRole("button", { name: /撤销/ })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: /撤销/ }));
    expect(screen.getByRole("button", { name: /重做/ })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: /重做/ }));
    expect(screen.getByText(/8 顶点/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /清空/ }));
    expect(screen.getByText(/暂无立体对象/)).toBeInTheDocument();
  });

  it("keeps the same action bar available in fullscreen mode and preserves save state", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "全屏" }));
    await waitFor(() => {
      expect(screen.getByTestId("math-lab-page")).toHaveAttribute("data-fullscreen", "true");
    });
    const actions = screen.getByTestId("math-lab-page-actions");
    expect(within(actions).getByRole("button", { name: "退出全屏" })).toBeInTheDocument();
    expect(within(actions).getByTestId("math-lab-page-save")).toBeInTheDocument();
    expect(within(actions).getByRole("button", { name: /撤销/ })).toBeDisabled();

    fireEvent.click(screen.getByTestId("math-lab-page-save"));
    expect(await screen.findByLabelText("素材标题")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "退出全屏" }));
    await waitFor(() => {
      expect(screen.getByTestId("math-lab-page")).toHaveAttribute("data-fullscreen", "false");
    });
    expect(within(screen.getByTestId("math-lab-header")).getByTestId("math-lab-page-actions"))
      .toBeInTheDocument();
  });

  it("saves the current experiment to the material library with validation", async () => {
    renderPage();
    const canvas = screen.getByTestId("geo-canvas-2d") as HTMLCanvasElement;
    fireEvent.click(screen.getByRole("button", { name: "点" }));
    clickCanvas(canvas, CENTER.x, CENTER.y);
    expect(screen.getAllByText(/1 个对象/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByTestId("math-lab-page-save"));
    const titleInput = await screen.findByLabelText("素材标题");

    // 标题必填校验
    fireEvent.change(titleInput, { target: { value: "   " } });
    fireEvent.click(screen.getByTestId("math-lab-save-submit"));
    expect(await screen.findByRole("alert")).toHaveTextContent("请输入素材标题");
    expect(materialService.createMaterial).not.toHaveBeenCalled();

    fireEvent.change(titleInput, { target: { value: " 三角形中位线探究 " } });
    fireEvent.change(screen.getByLabelText("素材说明"), { target: { value: "课堂演示用" } });
    fireEvent.click(screen.getByTestId("math-lab-save-submit"));

    await waitFor(() => expect(materialService.createMaterial).toHaveBeenCalled());
    const [teacherId, schoolId, input] = vi.mocked(materialService.createMaterial).mock.calls[0];
    expect(teacherId).toBe("teacher-1");
    expect(schoolId).toBe("school-1");
    expect(input).toMatchObject({
      title: "三角形中位线探究",
      description: "课堂演示用",
      type: "mathLab",
      tags: ["数学实验"],
      grade: "高一",
      schoolYear: "2026-2027",
      semester: "上学期",
      chapterIds: [],
      knowledgePointIds: [],
    });
    const snapshot = JSON.parse(input.content);
    expect(snapshot.kind).toBe("mathLab");
    expect(snapshot.tab).toBe("2d");
    expect(snapshot.geometry2d.objects).toHaveLength(1);
    expect(toast.success).toHaveBeenCalledWith(
      "已保存到素材库",
      "可在“我的资源 → 素材库”中打开继续编辑",
    );

    // 保存后按钮变为更新素材，再次保存走更新接口
    expect(screen.getByTestId("math-lab-page-save")).toHaveTextContent("更新素材");
    fireEvent.click(screen.getByTestId("math-lab-page-save"));
    expect(await screen.findByLabelText("素材标题")).toHaveValue("三角形中位线探究");
    fireEvent.click(screen.getByTestId("math-lab-save-submit"));
    await waitFor(() => expect(materialService.updateMaterial).toHaveBeenCalled());
    expect(vi.mocked(materialService.updateMaterial).mock.calls[0][0]).toBe("mat-1");
  });

  it("refuses to save an empty experiment and reports failures", async () => {
    renderPage();
    fireEvent.click(screen.getByTestId("math-lab-page-save"));
    fireEvent.change(await screen.findByLabelText("素材标题"), { target: { value: "空素材" } });
    fireEvent.click(screen.getByTestId("math-lab-save-submit"));
    await waitFor(() => {
      expect(toast.warning).toHaveBeenCalledWith("当前实验为空", "请先在画布上添加对象再保存");
    });
    expect(materialService.createMaterial).not.toHaveBeenCalled();

    // 添加对象后模拟创建失败
    const canvas = screen.getByTestId("geo-canvas-2d") as HTMLCanvasElement;
    fireEvent.click(screen.getByRole("button", { name: "点" }));
    clickCanvas(canvas, CENTER.x, CENTER.y);
    vi.mocked(materialService.createMaterial).mockRejectedValueOnce(new Error("配额已满"));
    fireEvent.click(screen.getByTestId("math-lab-save-submit"));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("保存失败", "配额已满");
    });
    // 弹窗保持打开，便于重试
    expect(screen.getByLabelText("素材标题")).toBeInTheDocument();
  });

  it("loads a saved math lab material for editing", async () => {
    const content = JSON.stringify({
      version: 1,
      kind: "mathLab",
      tab: "3d",
      geometry2d: { objects: [] },
      geometry3d: {
        objects: [
          { id: "p1", type: "point3d", label: "A", kind: "free", x: 0, y: 0, z: 0, parents: [], visible: true },
          { id: "p2", type: "point3d", label: "B", kind: "free", x: 2, y: 0, z: 0, parents: [], visible: true },
        ],
      },
    });
    vi.mocked(materialService.getMaterial).mockResolvedValue({
      id: "mat-9",
      teacherId: "teacher-1",
      schoolId: "school-1",
      title: "立体几何实验",
      description: "两点模型",
      chapterIds: [],
      knowledgePointIds: [],
      grade: "高一",
      schoolYear: "2026-2027",
      semester: "上学期",
      type: "mathLab",
      content,
      tags: ["数学实验"],
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    } as Material);

    renderPage("/math-lab?material=mat-9");
    expect(await screen.findByTestId("math-lab-3d-panel")).toBeInTheDocument();
    expect(screen.getByText(/2 顶点/)).toBeInTheDocument();
    expect(screen.getByText("正在编辑素材：立体几何实验")).toBeInTheDocument();
    expect(screen.getByTestId("math-lab-page-save")).toHaveTextContent("更新素材");
  });

  it("reports load failures for missing or invalid materials", async () => {
    vi.mocked(materialService.getMaterial).mockResolvedValue({
      id: "mat-x",
      type: "text",
      content: "",
    } as Material);
    renderPage("/math-lab?material=mat-x");
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("加载数学实验失败", "数学实验素材不存在或已删除");
    });

    vi.mocked(materialService.getMaterial).mockResolvedValue({
      id: "mat-y",
      type: "mathLab",
      content: "not-json",
    } as Material);
    renderPage("/math-lab?material=mat-y");
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("加载数学实验失败", "数学实验素材内容无法解析");
    });
  });

  it("edits selected object properties with undo support on the 2D canvas", () => {
    renderPage();
    const canvas = screen.getByTestId("geo-canvas-2d") as HTMLCanvasElement;
    fireEvent.click(screen.getByRole("button", { name: "点" }));
    clickCanvas(canvas, CENTER.x, CENTER.y);

    const panel = screen.getByTestId("math-lab-properties");
    expect(panel).toHaveTextContent("已选对象：A");

    // 颜色
    fireEvent.click(within(panel).getByLabelText("使用颜色 #c0392b"));
    expect(within(panel).getByLabelText("使用颜色 #c0392b")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(panel).getByTitle("恢复默认颜色"));

    // 点大小
    fireEvent.change(within(panel).getByLabelText("点大小"), { target: { value: "9" } });
    expect(within(panel).getByLabelText("点大小")).toHaveValue("9");

    // 标签显隐
    fireEvent.click(within(panel).getByLabelText("隐藏标签"));
    expect(within(panel).getByLabelText("显示标签")).toBeInTheDocument();

    // 重命名
    const nameInput = within(panel).getByLabelText("对象名称");
    fireEvent.change(nameInput, { target: { value: " 圆心O " } });
    fireEvent.keyDown(nameInput, { key: "Enter" });
    expect(screen.getByTestId("math-lab-properties")).toHaveTextContent("已选对象：圆心O");

    // 空名称被拒绝
    fireEvent.change(screen.getByLabelText("对象名称"), { target: { value: "  " } });
    fireEvent.blur(screen.getByLabelText("对象名称"));
    expect(within(screen.getByTestId("math-lab-properties")).getByRole("alert")).toHaveTextContent("标签不能为空");

    // 属性修改进入撤销历史
    fireEvent.click(screen.getByRole("button", { name: /撤销/ }));
    expect(screen.getByTestId("math-lab-properties")).toHaveTextContent("已选对象：A");
  });

  it("renames conflicting labels with a warning on the 2D panel", () => {
    renderPage();
    const canvas = screen.getByTestId("geo-canvas-2d") as HTMLCanvasElement;
    fireEvent.click(screen.getByRole("button", { name: "点" }));
    clickCanvas(canvas, CENTER.x, CENTER.y);
    clickCanvas(canvas, CENTER.x + 40, CENTER.y);
    const rows = screen.getAllByTestId(/^algebra-row-/);
    // 新建第二个点后它处于选中状态，重新选中第一个点再尝试重名
    fireEvent.click(within(rows[0]).getByTitle("选中对象"));
    const nameInput = screen.getByLabelText("对象名称");
    fireEvent.change(nameInput, { target: { value: "B" } });
    fireEvent.keyDown(nameInput, { key: "Enter" });
    expect(toast.warning).toHaveBeenCalledWith("名称已存在或无效，请换一个名称");
    expect(screen.getByTestId("math-lab-properties")).toHaveTextContent("已选对象：A");
  });

  it("edits selected solid properties including face opacity and rename", () => {
    renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "3D" }));
    fireEvent.click(screen.getByRole("button", { name: "常用模型" }));
    fireEvent.click(screen.getByRole("button", { name: "添加长方体" }));
    const faceRow = screen.getAllByTestId(/^solid-row-/).find((row) => row.textContent?.includes("面"));
    expect(faceRow).toBeTruthy();
    fireEvent.click(within(faceRow!).getByTitle("选中对象"));

    const panel = screen.getByTestId("math-lab-properties");
    expect(within(panel).getByText("面")).toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText("填充透明度"), { target: { value: "0.6" } });
    expect(within(panel).getByLabelText("填充透明度")).toHaveValue("0.6");
    fireEvent.change(within(panel).getByLabelText("线宽"), { target: { value: "4" } });
    expect(within(panel).getByLabelText("线宽")).toHaveValue("4");
    fireEvent.click(within(panel).getByLabelText("使用颜色 #2f855a"));

    const nameInput = within(panel).getByLabelText("对象名称");
    fireEvent.change(nameInput, { target: { value: "底面" } });
    fireEvent.blur(nameInput);
    expect(screen.getByTestId("math-lab-properties")).toHaveTextContent("已选对象：底面");
  });

  it("saves the 3D document snapshot with the selected tab", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "3D" }));
    fireEvent.click(screen.getByRole("button", { name: "常用模型" }));
    fireEvent.click(screen.getByRole("button", { name: "添加长方体" }));
    fireEvent.click(screen.getByTestId("math-lab-page-save"));
    fireEvent.change(await screen.findByLabelText("素材标题"), { target: { value: "长方体模型" } });
    fireEvent.click(screen.getByTestId("math-lab-save-submit"));
    await waitFor(() => expect(materialService.createMaterial).toHaveBeenCalled());
    const input = vi.mocked(materialService.createMaterial).mock.calls[0][2];
    const snapshot = JSON.parse(input.content);
    expect(snapshot.tab).toBe("3d");
    expect(snapshot.geometry3d.objects.length).toBeGreaterThan(0);
  });

  it("shows a hint instead of saving when there is no teacher session", async () => {
    useAuthStore.setState({ teacher: null, loading: false });
    renderPage();
    const canvas = screen.getByTestId("geo-canvas-2d") as HTMLCanvasElement;
    fireEvent.click(screen.getByRole("button", { name: "点" }));
    clickCanvas(canvas, CENTER.x, CENTER.y);
    fireEvent.click(screen.getByTestId("math-lab-page-save"));
    fireEvent.change(await screen.findByLabelText("素材标题"), { target: { value: "无会话" } });
    fireEvent.click(screen.getByTestId("math-lab-save-submit"));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("无法保存", "未获取到当前教师信息，请重新登录");
    });
    expect(materialService.createMaterial).not.toHaveBeenCalled();
  });

  it("saves the checked chapters and knowledge points with a new material", async () => {
    renderPage();
    const canvas = screen.getByTestId("geo-canvas-2d") as HTMLCanvasElement;
    fireEvent.click(screen.getByRole("button", { name: "点" }));
    clickCanvas(canvas, CENTER.x, CENTER.y);

    fireEvent.click(screen.getByTestId("math-lab-page-save"));
    fireEvent.change(await screen.findByLabelText("素材标题"), { target: { value: "带目录的实验" } });

    // 目录随弹窗打开时加载
    await waitFor(() => expect(knowledgeService.getChapterTree).toHaveBeenCalledWith("teacher-1", false));
    fireEvent.click(await screen.findByRole("button", { name: "勾选第一章 集合与函数" }));
    fireEvent.click(screen.getByRole("tab", { name: /知识点/ }));
    fireEvent.click(await screen.findByRole("button", { name: "勾选单调性" }));

    fireEvent.click(screen.getByTestId("math-lab-save-submit"));
    await waitFor(() => expect(materialService.createMaterial).toHaveBeenCalled());
    expect(vi.mocked(materialService.createMaterial).mock.calls[0][2]).toMatchObject({
      title: "带目录的实验",
      chapterIds: ["chapter-1"],
      knowledgePointIds: ["point-1"],
    });

    // 再次打开弹窗时保留上次的勾选，并走更新接口
    fireEvent.click(screen.getByTestId("math-lab-page-save"));
    fireEvent.click(await screen.findByRole("button", { name: "取消勾选第一章 集合与函数" }));
    fireEvent.click(screen.getByTestId("math-lab-save-submit"));

    await waitFor(() => expect(materialService.updateMaterial).toHaveBeenCalled());
    expect(vi.mocked(materialService.updateMaterial).mock.calls[0][0]).toBe("mat-1");
    expect(vi.mocked(materialService.updateMaterial).mock.calls[0][1]).toMatchObject({
      chapterIds: [],
      knowledgePointIds: ["point-1"],
    });
  });

  it("prefills the directory selection when loading a saved material", async () => {
    const content = JSON.stringify({
      version: 1,
      kind: "mathLab",
      tab: "2d",
      geometry2d: { objects: [] },
      geometry3d: { objects: [] },
    });
    vi.mocked(materialService.getMaterial).mockResolvedValue({
      id: "mat-7",
      teacherId: "teacher-1",
      schoolId: "school-1",
      title: "已关联目录的实验",
      description: "",
      chapterIds: ["chapter-2"],
      knowledgePointIds: ["point-1"],
      grade: "高一",
      schoolYear: "2026-2027",
      semester: "上学期",
      type: "mathLab",
      content,
      tags: ["数学实验"],
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
    } as Material);

    renderPage("/math-lab?material=mat-7");
    fireEvent.click(await screen.findByTestId("math-lab-page-save"));

    expect(await screen.findByRole("button", { name: "取消勾选第二章 几何" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /章节课/ })).toHaveTextContent("已选 1");
    expect(screen.getByRole("tab", { name: /知识点/ })).toHaveTextContent("已选 1");
  });

  it("does not load directories until the save dialog opens", async () => {
    renderPage();
    expect(screen.getByTestId("math-lab-page")).toBeInTheDocument();
    expect(knowledgeService.getChapterTree).not.toHaveBeenCalled();
    expect(knowledgeService.getKnowledgeTree).not.toHaveBeenCalled();
  });
});
