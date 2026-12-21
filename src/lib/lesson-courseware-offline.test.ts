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

  it("renders embedded math lab experiments as readonly offline previews", async () => {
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
    const script = html.match(/<script>([\s\S]*)<\/script>/)?.[1];
    expect(script).toBeTruthy();
    expect(() => new Function(script!)).not.toThrow();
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
