import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { extractStoredFile } from "@/services/api";

vi.mock("@/services/api", () => ({ extractStoredFile: vi.fn() }));
import { HomeworkAttachments } from "./HomeworkAttachments";
import type { ClassroomHomeworkAttachment } from "@/types";

/** jsdom 没有 PointerEvent，拖动测试需要补一个带坐标的最小实现。 */
class TestPointerEvent extends MouseEvent {
  pointerId: number;

  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}

beforeAll(() => {
  vi.stubGlobal("PointerEvent", TestPointerEvent);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

const image: ClassroomHomeworkAttachment = {
  id: "image-1",
  name: "函数图像.png",
  url: "/api/files/image-1",
  mimeType: "image/png",
  size: 4096,
};

function mockRect(element: Element, rect: Partial<DOMRect>) {
  const full = {
    x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0,
    width: 0, height: 0, toJSON: () => ({}),
    ...rect,
  } as DOMRect;
  element.getBoundingClientRect = () => full;
}

function openViewer() {
  render(<HomeworkAttachments attachments={[image]} fullscreenImages />);
  fireEvent.click(screen.getByRole("button", { name: /函数图像\.png/ }));
  return {
    dialog: screen.getByRole("dialog", { name: "全屏预览 函数图像.png" }),
    toolbar: screen.getByRole("toolbar", { name: "图片批注工具栏" }),
    img: screen.getByRole("img", { name: "函数图像.png" }),
  };
}

describe("作业图片全屏批注工具栏", () => {
  it("keeps one copy of each annotation tool", () => {
    const { toolbar } = openViewer();
    for (const name of ["移动图片", "批注图片", "批注橡皮擦", "调整批注笔颜色和粗细", "调整橡皮大小", "撤销批注", "清空图片批注", "关闭图片", "全屏"]) {
      expect(within(toolbar).getAllByLabelText(name)).toHaveLength(1);
    }
    expect(within(toolbar).queryByLabelText("批注画笔")).not.toBeInTheDocument();
    // #1825：颜色与粗细不再常驻工具栏，只在右下角弹层中设置。
    expect(toolbar.querySelectorAll("input[type='color']")).toHaveLength(0);
    expect(within(toolbar).queryByLabelText("批注笔画粗细")).not.toBeInTheDocument();
  });

  it("opens pen and eraser settings and applies color and both widths", async () => {
    const { toolbar } = openViewer();
    fireEvent.click(within(toolbar).getByLabelText("调整批注笔颜色和粗细"));
    const penDialog = within(toolbar).getByRole("dialog", { name: "调整批注笔颜色和粗细" });
    fireEvent.change(within(penDialog).getByLabelText("批注笔颜色"), { target: { value: "#0000ff" } });
    fireEvent.change(within(penDialog).getByLabelText("批注笔画粗细"), { target: { value: "8" } });
    expect(within(penDialog).getByLabelText("批注笔画粗细")).toHaveValue("8");
    fireEvent.click(within(toolbar).getByLabelText("批注图片"));
    fireEvent.pointerDown(screen.getByLabelText("图片批注画布"), { button: 0, pointerId: 12, clientX: 30, clientY: 40 });
    fireEvent.pointerUp(screen.getByLabelText("图片批注画布"), { pointerId: 12 });
    expect(screen.getByLabelText("图片批注画布").querySelector("[data-stroke-index='0']"))
      .toHaveAttribute("fill", "#0000ff");

    fireEvent.click(within(toolbar).getByLabelText("调整橡皮大小"));
    const eraserDialog = within(toolbar).getByRole("dialog", { name: "调整橡皮大小" });
    fireEvent.change(within(eraserDialog).getByLabelText("橡皮大小"), { target: { value: "40" } });
    fireEvent.click(within(toolbar).getByLabelText("批注橡皮擦"));
    fireEvent.pointerDown(screen.getByLabelText("图片批注画布"), { button: 0, pointerId: 13, clientX: 30, clientY: 40 });
    fireEvent.pointerUp(screen.getByLabelText("图片批注画布"), { pointerId: 13 });
    expect(screen.getByLabelText("图片批注画布").querySelector("[data-eraser='true']")).toHaveAttribute("r", "20");
  });

  it("supports browser-fullscreen fallback from the shared toolbar", () => {
    const { toolbar } = openViewer();
    fireEvent.click(within(toolbar).getByLabelText("全屏"));
    expect(within(toolbar).getByLabelText("退出全屏")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(toolbar).getByLabelText("退出全屏"));
    expect(within(toolbar).getByLabelText("全屏")).toHaveAttribute("aria-pressed", "false");
  });

  it("still offers zoom and reset beside the annotation tools", () => {
    const { toolbar } = openViewer();
    expect(within(toolbar).getByLabelText("放大图片")).toBeInTheDocument();
    expect(within(toolbar).getByLabelText("缩小图片")).toBeInTheDocument();
    expect(within(toolbar).getByLabelText("重置图片位置")).toBeInTheDocument();
  });

  it("can be dragged around the screen", () => {
    const { toolbar } = openViewer();
    mockRect(toolbar, { left: 500, top: 20, width: 400, height: 48 });
    fireEvent.pointerDown(toolbar, { button: 0, pointerId: 1, clientX: 600, clientY: 30 });
    fireEvent.pointerMove(toolbar, { pointerId: 1, clientX: 520, clientY: 100 });
    expect(toolbar.style.translate).toBe("-80px 70px");
    fireEvent.pointerUp(toolbar, { pointerId: 1 });
  });

  it("does not drag when pressing a tool button", () => {
    const { toolbar } = openViewer();
    mockRect(toolbar, { left: 500, top: 20, width: 400, height: 48 });
    fireEvent.pointerDown(within(toolbar).getByLabelText("批注图片"), { button: 0, pointerId: 2, clientX: 600, clientY: 30 });
    fireEvent.pointerMove(toolbar, { pointerId: 2, clientX: 520, clientY: 100 });
    expect(toolbar.style.translate).toBe("0px 0px");
  });
});

describe("课堂文档作业批注", () => {
  it("uses the same toolbar, shows document images and supports fullscreen", async () => {
    vi.mocked(extractStoredFile).mockResolvedValue({
      text: "作业图", html: '<p>计算图 <img src="/api/files/doc-1/assets/rId5" alt="作业图"></p>', format: "docx", warnings: [],
    });
    render(<HomeworkAttachments fullscreenImages attachments={[{
      id: "doc-1", name: "作业.docx", url: "/api/files/doc-1", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 100,
    }]} />);
    fireEvent.click(screen.getByRole("button", { name: /作业\.docx/ }));
    const toolbar = await screen.findByRole("toolbar", { name: "试卷批注工具栏" });
    expect(await screen.findByRole("img", { name: "作业图" })).toBeInTheDocument();
    expect(within(toolbar).getByLabelText("调整批注笔颜色和粗细")).toBeInTheDocument();
    expect(within(toolbar).getByLabelText("调整橡皮大小")).toBeInTheDocument();
    fireEvent.click(within(toolbar).getByLabelText("全屏"));
    expect(within(toolbar).getByLabelText("退出全屏")).toBeInTheDocument();
  });
});

describe("作业图片平移", () => {
  it("moves the picture until it almost leaves the screen", () => {
    const { img } = openViewer();
    mockRect(img, { width: 800, height: 600 });
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1000 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });

    fireEvent.pointerDown(img, { button: 0, pointerId: 3, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(img, { pointerId: 3, clientX: 150, clientY: 80 });
    expect(img.style.transform).toBe("translate(50px, -20px) scale(1)");

    fireEvent.pointerMove(img, { pointerId: 3, clientX: 100000, clientY: -100000 });
    // (1000 + 800) / 2 - 48 = 852；(800 + 600) / 2 - 48 = 652
    expect(img.style.transform).toBe("translate(852px, -652px) scale(1)");
    fireEvent.pointerUp(img, { pointerId: 3 });
  });

  it("keeps the picture still while annotating", () => {
    const { toolbar, img } = openViewer();
    mockRect(img, { width: 800, height: 600 });
    fireEvent.click(within(toolbar).getByLabelText("批注图片"));
    fireEvent.pointerDown(img, { button: 0, pointerId: 4, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(img, { pointerId: 4, clientX: 400, clientY: 400 });
    expect(img.style.transform).toBe("translate(0px, 0px) scale(1)");
  });

  it("moves the annotation layer together with the picture", () => {
    const { toolbar, img } = openViewer();
    mockRect(img, { width: 800, height: 600 });
    fireEvent.click(within(toolbar).getByLabelText("批注图片"));
    fireEvent.pointerDown(screen.getByLabelText("图片批注画布"), { button: 0, pointerId: 6, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(screen.getByLabelText("图片批注画布"), { pointerId: 6, clientX: 100, clientY: 100 });
    expect(screen.getByTestId("homework-image-ink").style.transform)
      .toBe("translate(0px, 0px) scale(1)");

    fireEvent.click(within(toolbar).getByLabelText("移动图片"));
    fireEvent.pointerDown(img, { button: 0, pointerId: 7, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(img, { pointerId: 7, clientX: 160, clientY: 120 });
    fireEvent.pointerUp(img, { pointerId: 7 });
    expect(screen.getByTestId("homework-image-ink").style.transform)
      .toBe("translate(60px, 20px) scale(1)");
  });

  it("resets position and zoom from the toolbar", () => {
    const { toolbar, img } = openViewer();
    mockRect(img, { width: 800, height: 600 });
    fireEvent.pointerDown(img, { button: 0, pointerId: 5, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(img, { pointerId: 5, clientX: 300, clientY: 300 });
    fireEvent.pointerUp(img, { pointerId: 5 });
    fireEvent.click(within(toolbar).getByLabelText("放大图片"));
    expect(img.style.transform).toBe("translate(200px, 200px) scale(1.25)");

    fireEvent.click(within(toolbar).getByLabelText("重置图片位置"));
    expect(img.style.transform).toBe("translate(0px, 0px) scale(1)");
  });
});
