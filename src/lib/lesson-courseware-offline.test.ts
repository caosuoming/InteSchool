import { describe, expect, it, vi } from "vitest";
import type { Courseware, LessonCourseware } from "@/types";
import {
  buildOfflineLessonCoursewareHtml,
  offlineLessonFromLibraryCourseware,
} from "./lesson-courseware-offline";
import { moveLessonSlideQuestion } from "./lesson-slide-questions";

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

  it("prepares every question snapshot on a multi-question offline page", async () => {
    const { html } = await buildOfflineLessonCoursewareHtml(lesson({
      slides: [{
        id: "multi", type: "question", title: "多题页",
        questionId: "q1",
        questionSnapshot: { stem: "第一题干", type: "short", answer: "第一答案", analysis: "第一解析" },
        questionItems: [
          { questionId: "q1", snapshot: { stem: "第一题干", type: "short", answer: "第一答案", analysis: "第一解析" } },
          { questionId: "q2", snapshot: { stem: "第二题干", type: "short", answer: "第二答案", analysis: "第二解析" } },
        ],
      }],
    }));
    for (const value of ["第一题干", "第二题干", "第一答案", "第二答案", "第二解析"]) expect(html).toContain(value);
    expect(html).toContain("slide.questionItems&&slide.questionItems.length");
  });

  it("keeps edited question order and detached images movable in offline lessons", async () => {
    const original = lesson().slides[0];
    const questionSlide = {
      ...original,
      id: "multi-edited", type: "question" as const, title: "多题页",
      questionId: "q1",
      questionSnapshot: { stem: "第一题干", type: "short" as const, answer: "第一答案", analysis: "" },
      questionItems: [
        { questionId: "q1", snapshot: { stem: "第一题干", type: "short" as const, answer: "第一答案", analysis: "" } },
        { questionId: "q2", snapshot: { stem: "第二题干", type: "short" as const, answer: "第二答案", analysis: "" } },
      ],
      elements: [{ id: "detached-image", kind: "image" as const, src: "data:image/png;base64,aW1hZ2U=", alt: "移出的题图", questionSection: "stem" as const, x: 60, y: 10, width: 30, height: 30 }],
    };
    const reordered = { ...questionSlide, ...moveLessonSlideQuestion(questionSlide, 1, 0) };
    const { html } = await buildOfflineLessonCoursewareHtml(lesson({ slides: [reordered] }));
    const serialized = html.match(/var deck=(.*?);\nvar mathLabSubject=/s)?.[1];
    expect(serialized).toBeTruthy();
    const deck = JSON.parse(serialized!) as LessonCourseware;
    expect(deck.slides[0].questionItems?.map((item) => item.questionId)).toEqual(["q2", "q1"]);
    expect(deck.slides[0].questionId).toBe("q2");
    expect(deck.slides[0].elements?.[0]).toMatchObject({ id: "detached-image", src: "data:image/png;base64,aW1hZ2U=" });

    const noop = vi.fn();
    const context = new Proxy({}, {
      get: () => noop,
      set: () => true,
    });
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    try {
      document.body.innerHTML = html.match(/<body>([\s\S]*)<script>/)?.[1] ?? "";
      new Function(html.match(/<script>([\s\S]*)<\/script>/)?.[1] ?? "")();
      const image = document.querySelector<HTMLElement>('[data-element-id="detached-image"]');
      expect(image).not.toBeNull();
      expect(image?.style.position).not.toBe("relative");
      expect(image?.style.left).toBe("60%");
      expect(document.querySelector("#slide")?.textContent?.indexOf("第二题干"))
        .toBeLessThan(document.querySelector("#slide")?.textContent?.indexOf("第一题干") ?? -1);
    } finally {
      getContext.mockRestore();
    }
  });

  it("preserves per-question content and custom positions in offline presentation", async () => {
    const original = lesson().slides[0];
    const custom = {
      ...original, id: "custom-layout", type: "question" as const, title: "可编辑多题页", questionId: "q1",
      questionSnapshot: { stem: "新第一题", type: "single" as const, options: ["新 A", "新 B"], answer: "答案一", analysis: "解析一" },
      questionItems: [
        { questionId: "q1", snapshot: { stem: "新第一题", type: "single" as const, options: ["新 A", "新 B"], answer: "答案一", analysis: "解析一" }, layout: { x: 14, y: 18, width: 68 } },
        { questionId: "q2", snapshot: { stem: "第二题新位置", type: "short" as const, answer: "答案二", analysis: "解析二" }, layout: { x: 22, y: 52, width: 62 } },
      ], elements: [],
    };
    const { html } = await buildOfflineLessonCoursewareHtml(lesson({ slides: [custom] }));
    const deck = JSON.parse(html.match(/var deck=(.*?);\nvar mathLabSubject=/s)?.[1] ?? "") as LessonCourseware;
    expect(deck.slides[0].questionItems?.map((item) => item.layout)).toEqual([{ x: 14, y: 18, width: 68 }, { x: 22, y: 52, width: 62 }]);
    const noop = vi.fn();
    const context = new Proxy({}, { get: () => noop, set: () => true });
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    try {
      document.body.innerHTML = html.match(/<body>([\s\S]*)<script>/)?.[1] ?? "";
      new Function(html.match(/<script>([\s\S]*)<\/script>/)?.[1] ?? "")();
      expect(document.querySelector('[data-element-id="built-stem-0"]')).toHaveStyle({ left: "14%", top: "18%", width: "68%" });
      expect(document.querySelector('[data-element-id="built-option-0-0"]')).toHaveStyle({ left: "14%", top: "18%", width: "68%" });
      expect(document.querySelector('[data-element-id="built-stem-1"]')).toHaveStyle({ left: "22%", top: "52%", width: "62%" });
      expect(document.body.textContent).toContain("新 A");
      expect(document.body.textContent).toContain("第二题新位置");
    } finally { getContext.mockRestore(); }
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
    expect(html).toContain('button("△ 3D","3D"');
    expect(html).toContain('button("╱ 2D","2D"');
    expect(html).toContain("添加新实验");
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

      const launcher3d = dock?.querySelector('button[aria-label="3D"]');
      expect(launcher3d).not.toBeNull();
      expect(dock?.querySelector('button[aria-label="2D"]')).not.toBeNull();
      launcher3d?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(document.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe("3D工具");
      const componentGroup = Array.from(document.querySelectorAll('[role="dialog"] button')).find((button) => button.getAttribute("aria-label") === "组件");
      componentGroup?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(document.querySelector('button[aria-label="添加立体几何展示区"]')).toBeNull();
      document.querySelector('button[aria-label="隐藏坐标系"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(document.querySelector('button[aria-label="显示坐标系"]')).not.toBeNull();
      document.querySelector('button[aria-label="折叠"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(document.querySelector('[aria-label="工具组"]')).toBeNull();
      document.querySelector('button[aria-label="展开其他工具"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

      const auxiliary = Array.from(document.querySelectorAll('[role="dialog"] button')).find((button) => button.getAttribute("aria-label") === "辅助");
      if (auxiliary?.getAttribute("aria-expanded") !== "true") auxiliary?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      for (const axis of ["x", "y", "z"]) expect(document.querySelector(`input[aria-label="${axis}轴"]`)).not.toBeNull();
      const zAxis = document.querySelector<HTMLInputElement>('input[aria-label="z轴"]');
      expect(zAxis?.checked).toBe(true);
      zAxis?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(document.querySelector<HTMLInputElement>('input[aria-label="z轴"]')?.checked).toBe(false);
      expect(Array.from(document.querySelectorAll('[role="toolbar"] button')).some((button) => button.getAttribute("aria-label") === "z轴")).toBe(false);
      document.querySelector('input[aria-label="z轴"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(document.querySelector<HTMLInputElement>('input[aria-label="z轴"]')?.checked).toBe(true);
      expect(Array.from(document.querySelectorAll('[role="toolbar"] button')).some((button) => button.getAttribute("aria-label") === "z轴")).toBe(true);

      for (const dimension of ["2D", "3D"]) {
        dock?.querySelector(`button[aria-label="${dimension}"]`)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        const group = Array.from(document.querySelectorAll('[role="dialog"] button')).find((button) => button.getAttribute("aria-label") === "辅助");
        if (group?.getAttribute("aria-expanded") !== "true") group?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        document.querySelector('button[aria-label="添加新实验"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      }
      const addedExperiments = document.querySelectorAll(".mathlab-embed");
      expect(addedExperiments).toHaveLength(3);
      expect(addedExperiments[1].getAttribute("data-math-lab-tab")).toBe("2d");
      expect(addedExperiments[2].getAttribute("data-math-lab-tab")).toBe("3d");
      // 画布支持滚轮缩放与指针操作
      expect(getContext).toHaveBeenCalled();
      expect(raf).toHaveBeenCalled();
    } finally {
      getContext.mockRestore();
      raf.mockRestore();
    }
  });

  it("creates 2D and 3D axes from two actual canvas point selections", async () => {
    const fillText = vi.fn();
    const context = new Proxy({ measureText: () => ({ width: 10 }), fillText } as Record<string, unknown>, {
      get: (target, property) => (property in target ? target[property as string] : vi.fn()),
      set: (target, property, value) => {
        target[property as string] = value;
        return true;
      },
    });
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 0);
    const rect = vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({
      width: 320, height: 180, left: 0, top: 0, right: 320, bottom: 180, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
    const clickPoint = (canvas: Element, clientX: number, clientY: number) => {
      for (const type of ["pointerdown", "pointerup"]) {
        const event = new MouseEvent(type, { bubbles: true, clientX, clientY, button: 0 });
        Object.defineProperty(event, "pointerId", { value: 1 });
        canvas.dispatchEvent(event);
      }
    };
    try {
      for (const dimension of ["2d", "3d"] as const) {
        const is3d = dimension === "3d";
        const content = JSON.stringify({
          version: 1,
          kind: "mathLab",
          tab: dimension,
          geometry2d: { objects: is3d ? [] : [
            { id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true },
            { id: "p2", type: "point", label: "B", kind: "free", x: 2, y: 0, parents: [], visible: true },
          ] },
          geometry3d: { objects: is3d ? [
            { id: "a", type: "point3d", label: "A", kind: "free", x: 0, y: 0, z: 0, parents: [], visible: true },
            { id: "b", type: "point3d", label: "B", kind: "free", x: 2, y: 0, z: 0, parents: [], visible: true },
          ] : [] },
        });
        const { html } = await buildOfflineLessonCoursewareHtml(lesson({
          subject: "数学",
          slides: [{
            id: `slide-axis-${dimension}`,
            type: "knowledge",
            title: "坐标轴实验",
            elements: [{ id: `lab-${dimension}`, kind: "mathLab", content, title: "坐标轴实验", x: 10, y: 10, width: 70, height: 70 }],
          }],
        }));
        document.body.innerHTML = html.match(/<body>([\s\S]*)<script>/)?.[1] ?? "";
        new Function(html.match(/<script>([\s\S]*)<\/script>/)?.[1] ?? "")();
        document.querySelector(`#mathLabDock button[aria-label="${dimension.toUpperCase()}"]`)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        const axis = is3d ? "z" : "x";
        if (!is3d) {
          Array.from(document.querySelectorAll('[role="dialog"] button')).find((button) => button.getAttribute("aria-label") === "辅助")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
          document.querySelector('input[aria-label="x轴"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        }
        Array.from(document.querySelectorAll('[role="toolbar"] button')).find((button) => button.getAttribute("aria-label") === `${axis}轴`)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        const canvas = document.querySelector(".mathlab-embed canvas");
        expect(canvas).not.toBeNull();
        if (is3d) {
          const yaw = -0.62;
          const pitch = 0.48;
          const scale = 44 * 22 / (22 + 2 * Math.sin(yaw) * Math.cos(pitch));
          clickPoint(canvas!, 160, 90);
          clickPoint(canvas!, 160 + 2 * Math.cos(yaw) * scale, 90 - 2 * Math.sin(yaw) * Math.sin(pitch) * scale);
          expect(canvas?.getAttribute("data-axis-objects")).toBe("z:a,b");
        } else {
          clickPoint(canvas!, 160, 90);
          clickPoint(canvas!, 205, 90);
          expect(canvas?.getAttribute("data-axis-objects")).toBe("x:p1,p2");
        }
        expect(fillText.mock.calls.some((call) => call[0] === axis)).toBe(true);
      }
    } finally {
      getContext.mockRestore();
      raf.mockRestore();
      rect.mockRestore();
    }
  });

  it("selects native axes, creates persisted axis constraints and toggles the 2D coordinate system", async () => {
    const context = new Proxy({ measureText: () => ({ width: 10 }) } as Record<string, unknown>, {
      get: (target, property) => (property in target ? target[property as string] : vi.fn()),
      set: (target, property, value) => { target[property as string] = value; return true; },
    });
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 0);
    const rect = vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({
      width: 320, height: 180, left: 0, top: 0, right: 320, bottom: 180, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
    const click = (target: Element, x?: number, y?: number) => {
      if (x === undefined || y === undefined) {
        target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        return;
      }
      for (const type of ["pointerdown", "pointerup"]) {
        const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
        Object.defineProperty(event, "pointerId", { value: 1 });
        target.dispatchEvent(event);
      }
    };
    const toolbarButton = (label: string) => Array.from(document.querySelectorAll("button")).find((button) => button.getAttribute("aria-label") === label);
    try {
      const content = JSON.stringify({
        version: 1, kind: "mathLab", tab: "2d",
        geometry2d: { objects: [{ id: "free", type: "point", label: "P", kind: "free", x: 4, y: 2, parents: [], visible: true }] },
        geometry3d: { objects: [] },
      });
      const { html } = await buildOfflineLessonCoursewareHtml(lesson({
        subject: "数学",
        slides: [{ id: "slide-native-axis", type: "knowledge", title: "原坐标轴实验", elements: [
          { id: "lab-native-axis", kind: "mathLab", content, title: "原坐标轴实验", x: 10, y: 10, width: 70, height: 70 },
        ] }],
      }));
      document.body.innerHTML = html.match(/<body>([\s\S]*)<script>/)?.[1] ?? "";
      new Function(html.match(/<script>([\s\S]*)<\/script>/)?.[1] ?? "")();
      click(toolbarButton("2D")!);
      const canvas = document.querySelector(".mathlab-embed canvas")!;
      const wrap = document.querySelector(".mathlab-embed")!;
      click(canvas, 300, 90);
      expect(wrap.getAttribute("data-selected-id")).toBe("coordinate-axis-x");
      click(canvas, 20, 20);
      expect(wrap.getAttribute("data-selected-ids")).toBe("");
      click(canvas, 160, 45);
      expect(wrap.getAttribute("data-selected-ids")).toBe("coordinate-axis-y");
      click(toolbarButton("点")!);
      click(canvas, 250, 88);
      expect(canvas.getAttribute("data-point-constraints")).toContain(":on-curve:coordinate-axis-x:4,0");
      const createdId = wrap.getAttribute("data-selected-id")!;
      click(toolbarButton("移动/选择")!);
      click(canvas, 20, 20);
      click(canvas, 250, 45);
      click(canvas, 295, 90);
      expect(wrap.getAttribute("data-selected-ids")).toBe("free,coordinate-axis-x");
      click(toolbarButton("辅助")!);
      click(document.querySelector('input[aria-label="吸附"]')!);
      click(toolbarButton("吸附")!);
      expect(canvas.getAttribute("data-point-constraints")).toContain(`free:on-curve:coordinate-axis-x:4,0`);
      click(toolbarButton("点")!);
      click(canvas, 162, 45);
      const yPointId = wrap.getAttribute("data-selected-id")!;
      expect(canvas.getAttribute("data-point-constraints")).toContain(`${yPointId}:on-curve:coordinate-axis-y:0,2`);
      click(toolbarButton("移动/选择")!);
      click(canvas, 20, 20);
      click(canvas, 250, 90);
      click(canvas, 160, 45);
      click(toolbarButton("吸附")!);
      expect(canvas.getAttribute("data-point-constraints")).toContain(`${createdId}:intersection:coordinate-axis-x,coordinate-axis-y:0,0`);
      click(toolbarButton("隐藏坐标系")!);
      expect(canvas.getAttribute("data-show-axes")).toBe("false");
      click(toolbarButton("显示坐标系")!);
      expect(canvas.getAttribute("data-show-axes")).toBe("true");
    } finally {
      getContext.mockRestore();
      raf.mockRestore();
      rect.mockRestore();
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
