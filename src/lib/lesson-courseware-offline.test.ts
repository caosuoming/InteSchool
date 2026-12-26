import { describe, expect, it, vi } from "vitest";
import type { Courseware, LessonCourseware } from "@/types";
import {
  buildOfflineLessonCoursewareHtml,
  offlineLessonFromLibraryCourseware,
} from "./lesson-courseware-offline";

function lesson(overrides: Partial<LessonCourseware> = {}): LessonCourseware {
  return {
    id: "lesson-1",
    teacherId: "teacher-1",
    schoolId: "school-1",
    title: "函数课",
    chapterIds: [],
    knowledgePointIds: [],
    grade: "高一",
    schoolYear: "2026-2027",
    sourceType: "manual",
    slides: [{
      id: "slide-1",
      type: "knowledge",
      title: "函数",
      content: "一次函数 $y=kx+b$",
      relatedQuestionIds: [],
      askableStudentIds: [],
    }],
    classIds: [],
    status: "draft",
    createdAt: "2026-09-29T00:00:00.000Z",
    updatedAt: "2026-09-29T00:00:00.000Z",
    ...overrides,
  };
}

describe("offline lesson courseware export", () => {
  it("builds a self-contained classroom operation page", async () => {
    const { html, warnings } = await buildOfflineLessonCoursewareHtml(lesson());

    expect(warnings).toEqual([]);
    expect(html).toContain("研题台 · ItemLab 脱机课件");
    expect(html).toContain('id="toggleSidebar"');
    expect(html).toContain('id="fullscreen"');
    expect(html).toContain('id="prev"');
    expect(html).toContain('id="next"');
    expect(html).toContain('id="toggleAnswer"');
    expect(html).toContain('id="pen-red"');
    expect(html).toContain('id="pen-blue"');
    expect(html).toContain('id="pen-black"');
    expect(html).toContain('id="highlighter-yellow"');
    expect(html).toContain('id="highlighter-green"');
    expect(html).toContain('aria-label="设置红色画笔"');
    expect(html).toContain('id="eraser"');
    expect(html).toContain('id="undoEraser"');
    expect(html).toContain('id="toggleBoard"');
    expect(html).toContain('id="boardCanvas"');
    expect(html).toContain('id="addBoardArea"');
    expect(html).toContain('id="boardFullscreen"');
    expect(html).toContain('id="boardScreenshot"');
    expect(html).toContain('id="colorSettingsToggle"');
    expect(html).toContain('id="pageColor"');
    expect(html).toContain('id="textColor"');
    expect(html).toContain('id="boardColor"');
    expect(html).toContain('id="fontSize"');
    expect(html).toContain('id="shrinkSelectedText"');
    expect(html).toContain('id="growSelectedText"');
    expect(html).toContain("一次函数");

    const script = html.match(/<script>([\s\S]*)<\/script>/)?.[1];
    expect(script).toBeTruthy();
    expect(() => new Function(script!)).not.toThrow();
  });

  it("inlines slide media so it remains available offline", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      blob: async () => new Blob(["image-bytes"], { type: "image/png" }),
    } as Response);

    try {
      const { html, warnings } = await buildOfflineLessonCoursewareHtml(lesson({
        slides: [{
          id: "slide-image",
          type: "knowledge",
          title: "图片页",
          content: "",
          freeformLayout: true,
          elements: [{
            id: "image-1",
            kind: "image",
            src: "/api/files/example.png",
            x: 10,
            y: 10,
            width: 80,
            height: 80,
          }],
        }],
      }));

      expect(warnings).toEqual([]);
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(html).toContain("data:image/png;base64,aW1hZ2UtYnl0ZXM=");
      expect(html).not.toContain("/api/files/example.png");
    } finally {
      fetchMock.mockRestore();
    }
  });

  it("keeps inserted GeoGebra files downloadable in offline lessons", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      blob: async () => new Blob(["ggb"], { type: "application/vnd.geogebra.file" }),
    } as Response);

    try {
      const { html, warnings } = await buildOfflineLessonCoursewareHtml(lesson({
        slides: [{
          id: "slide-ggb",
          type: "knowledge",
          title: "几何演示",
          elements: [{ id: "ggb-1", kind: "geogebra", src: "/api/files/circle.ggb", title: "圆", x: 10, y: 10, width: 70, height: 60 }],
        }],
      }));
      expect(warnings).toEqual([]);
      expect(html).toContain("下载 GeoGebra 课件");
      expect(html).toContain("data:application/vnd.geogebra.file;base64,Z2di");
    } finally {
      fetchMock.mockRestore();
    }
  });

  it("renders embedded math lab experiments as interactive offline previews", async () => {
    const content = JSON.stringify({
      version: 1,
      kind: "mathLab",
      tab: "2d",
      geometry2d: {
        objects: [
          { id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true },
          { id: "p2", type: "point", label: "B", kind: "free", x: 3, y: 0, parents: [], visible: true },
          { id: "s1", type: "segment", label: "s1", kind: "two-point", parents: ["p1", "p2"], visible: true },
        ],
      },
      geometry3d: { objects: [] },
    });
    const { html, warnings } = await buildOfflineLessonCoursewareHtml(lesson({
      slides: [{
        id: "slide-math-lab",
        type: "knowledge",
        title: "数学实验",
        elements: [{
          id: "lab-1", kind: "mathLab", content, title: "中位线实验",
          x: 10, y: 10, width: 70, height: 70,
        }],
      }],
    }));

    expect(warnings).toEqual([]);
    expect(html).toContain("renderMathLabEmbed");
    expect(html).toContain("parseMathLabSnapshot");
    expect(html).toContain("data-toolbar-state");
    // 脱机课件中的数学实验同样可操作：左侧折叠工具栏、可选中与缩放
    expect(html).toContain("数学实验立体几何小组件");
    expect(html).toContain("数学实验编辑工具");
    expect(html).toContain("重置视图");
    expect(html).toContain("data-selected-id");
    expect(html).toContain("addEventListener(\"wheel\"");
    expect(html).toContain("addEventListener(\"pointerdown\"");
    const script = html.match(/<script>([\s\S]*)<\/script>/)?.[1];
    expect(script).toBeTruthy();
    expect(() => new Function(script!)).not.toThrow();
  });

  it("mounts the offline math lab dock collapsed on the left without showing the file name", async () => {
    const noop = vi.fn();
    const context = new Proxy({ measureText: () => ({ width: 10 }) } as Record<string, unknown>, {
      get: (target, property) => (property in target ? target[property as string] : noop),
      set: (target, property, value) => {
        target[property as string] = value;
        return true;
      },
    });
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(context as never);
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 0);
    const content = JSON.stringify({
      version: 1,
      kind: "mathLab",
      tab: "2d",
      geometry2d: {
        objects: [
          { id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true },
          { id: "p2", type: "point", label: "B", kind: "free", x: 3, y: 0, parents: [], visible: true },
        ],
      },
      geometry3d: { objects: [] },
    });
    try {
      const { html } = await buildOfflineLessonCoursewareHtml(lesson({
        subject: "数学",
        slides: [{
          id: "slide-math-lab",
          type: "knowledge",
          title: "数学实验",
          elements: [{
            id: "lab-1", kind: "mathLab", content, title: "中位线实验",
            x: 10, y: 10, width: 70, height: 70,
          }],
        }],
      }));
      const bodyHtml = html.match(/<body>([\s\S]*)<script>/)?.[1] ?? "";
      const script = html.match(/<script>([\s\S]*)<\/script>/)?.[1] ?? "";
      document.body.innerHTML = bodyHtml;
      new Function(script)();

      const wrap = document.querySelector(".mathlab-embed");
      expect(wrap).not.toBeNull();
      expect(wrap?.getAttribute("data-toolbar-state")).toBe("collapsed");
      // 嵌入内容里不再有左下角注释或内嵌工具栏
      expect(wrap?.querySelector(".mathlab-embed-toolbar")).toBeNull();
      expect(wrap?.textContent ?? "").not.toContain("中位线实验");
      expect(wrap?.textContent ?? "").not.toContain("拖动自由点");

      const dock = document.querySelector("#mathLabDock");
      expect(dock).not.toBeNull();
      expect(dock?.getAttribute("data-dock-state")).toBe("collapsed");
      // 数学课件在工具栏下方折叠常见数学模型
      expect(dock?.getAttribute("data-models-state")).toBe("collapsed");

      const widgetToggle = dock?.querySelector('button[aria-label="数学实验立体几何小组件"]');
      expect(widgetToggle).not.toBeNull();
      widgetToggle?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(document.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe("数学实验立体几何小组件");
      for (const expected of ["A", "B"]) {
        document.querySelector('button[aria-label="添加立体几何展示区"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        const displays = document.querySelectorAll(".mathlab-embed");
        expect(displays).toHaveLength(expected === "A" ? 2 : 3);
        expect(displays[displays.length - 1].getAttribute("data-math-lab-tab")).toBe("3d");
        document.querySelector('button[aria-label="数学实验立体几何小组件"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(document.querySelector(`button[aria-label="选择立体展示区 ${expected}"]`)).not.toBeNull();
      }
      document.querySelector('button[aria-label="数学实验编辑工具"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(document.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe("数学实验简易编辑");
      expect(document.querySelectorAll("[data-tool-dimension='3d']").length).toBeGreaterThan(5);
      for (const axis of ["x", "y", "z"]) expect(document.querySelector(`button[aria-label="建立 ${axis} 轴"]`)).not.toBeNull();
      document.querySelector('button[aria-label="建立 z 轴"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(document.querySelector("canvas[data-hidden-edges='true']")).not.toBeNull();
      // 画布支持滚轮缩放与指针操作
      expect(getContext).toHaveBeenCalled();
      expect(raf).toHaveBeenCalled();
    } finally {
      getContext.mockRestore();
      raf.mockRestore();
    }
  });

  it("keeps the offline math lab models hidden for non-math courseware", async () => {
    const noop = vi.fn();
    const context = new Proxy({ measureText: () => ({ width: 10 }) } as Record<string, unknown>, {
      get: (target, property) => (property in target ? target[property as string] : noop),
      set: (target, property, value) => {
        target[property as string] = value;
        return true;
      },
    });
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(context as never);
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 0);
    try {
      const { html } = await buildOfflineLessonCoursewareHtml(lesson({
        subject: "语文",
        slides: [{
          id: "slide-math-lab",
          type: "knowledge",
          title: "数学实验",
          elements: [{
            id: "lab-1",
            kind: "mathLab",
            content: JSON.stringify({
              version: 1,
              kind: "mathLab",
              tab: "2d",
              geometry2d: { objects: [] },
              geometry3d: { objects: [] },
            }),
            title: "空白实验",
            x: 10, y: 10, width: 70, height: 70,
          }],
        }],
      }));
      const bodyHtml = html.match(/<body>([\s\S]*)<script>/)?.[1] ?? "";
      const script = html.match(/<script>([\s\S]*)<\/script>/)?.[1] ?? "";
      document.body.innerHTML = bodyHtml;
      new Function(script)();

      expect(document.querySelector("#mathLabDock")?.getAttribute("data-models-state")).toBe("hidden");
    } finally {
      getContext.mockRestore();
      raf.mockRestore();
    }
  });

  it("falls back to an offline lesson wrapper for a raw library courseware", () => {
    const courseware: Courseware = {
      id: "courseware-1",
      teacherId: "teacher-1",
      schoolId: "school-1",
      title: "原始 PPT",
      chapterIds: [],
      knowledgePointIds: [],
      grade: "高一",
      schoolYear: "2026-2027",
      type: "ppt",
      content: "",
      fileUrl: "/api/files/courseware-1",
      fileName: "原始 PPT.pptx",
      tags: [],
      createdAt: "2026-09-29T00:00:00.000Z",
      updatedAt: "2026-09-29T00:00:00.000Z",
    };

    const wrapped = offlineLessonFromLibraryCourseware(courseware);

    expect(wrapped.libraryCoursewareId).toBe(courseware.id);
    expect(wrapped.slides).toHaveLength(1);
    expect(wrapped.slides[0]).toMatchObject({
      type: "courseware",
      coursewareType: "ppt",
      fileUrl: "/api/files/courseware-1",
      fileName: "原始 PPT.pptx",
      openInWps: true,
    });
  });

  it("escapes script delimiters from serialized courseware content", async () => {
    const { html } = await buildOfflineLessonCoursewareHtml(lesson({
      title: "</script><script>alert(1)</script>",
      slides: [{
        id: "slide-unsafe",
        type: "knowledge",
        title: "安全测试",
        content: "</script><script>alert(2)</script>",
      }],
    }));

    const script = html.match(/<script>([\s\S]*)<\/script>/)?.[1];
    expect(script).toBeTruthy();
    expect(script).not.toContain("</script><script>alert(2)");
    expect(() => new Function(script!)).not.toThrow();
  });
});
