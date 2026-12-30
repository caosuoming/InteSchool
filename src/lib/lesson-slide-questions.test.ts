import { describe, expect, it, vi } from "vitest";
import type { LessonSlide, Question } from "@/types";
import {
  createLessonQuestionSlides,
  getLessonSlideQuestions,
  mergeLessonQuestionSlides,
  moveLessonSlideQuestion,
  setLessonQuestionLayout,
  updateLessonSlideQuestion,
} from "./lesson-slide-questions";

function question(id: string): Question {
  return {
    id, type: "short", stem: `${id}题干`, answer: `${id}答案`, analysis: `${id}解析`,
  } as Question;
}

describe("多题页与多页合并", () => {
  it("一题一页保留原单题结构，多题一页保存全部有序快照", () => {
    const single = createLessonQuestionSlides([question("q1"), question("q2")], "single");
    expect(single).toHaveLength(2);
    expect(single.map((slide) => slide.questionId)).toEqual(["q1", "q2"]);
    const multiple = createLessonQuestionSlides([question("q1"), question("q2")], "multiple");
    expect(multiple).toHaveLength(1);
    expect(multiple[0].questionItems?.map((item) => item.questionId)).toEqual(["q1", "q2"]);
    expect(getLessonSlideQuestions(multiple[0]).map((item) => item.snapshot.answer)).toEqual(["q1答案", "q2答案"]);
    expect(multiple[0].questionSnapshot?.stem).toBe("q1题干");
  });

  it("只合并勾选的多个题目页，保留未选页及题目顺序", () => {
    const source = createLessonQuestionSlides([question("q1"), question("q2")], "multiple")[0];
    const second = createLessonQuestionSlides([question("q3")], "single")[0];
    const untouched = createLessonQuestionSlides([question("q4")], "single")[0];
    const slides = [source, { id: "knowledge", type: "knowledge", title: "知识页" } as LessonSlide, second, untouched];
    const withImages = source.questionItems!.map((item, index) => ({
      ...item,
      snapshot: { ...item.snapshot, stem: `${item.snapshot.stem}<img src="/image-${index}.png" alt="题图${index}">` },
    }));
    const imageSource = { ...source, questionItems: withImages };
    slides[0] = imageSource;
    const merged = mergeLessonQuestionSlides(slides, new Set([source.id, second.id]));
    expect(merged.questionCount).toBe(3);
    expect(merged.mergedSlideId).not.toBeNull();
    expect(merged.slides.map((slide) => slide.id)).toEqual([merged.mergedSlideId, "knowledge", untouched.id]);
    expect(getLessonSlideQuestions(merged.slides[0]).map((item) => item.questionId)).toEqual(["q1", "q2", "q3"]);
    expect(merged.slides[0].mergedFromSlideIds).toEqual([source.id, second.id]);
    expect(mergedLessonRejectsKnowledge(slides)).toBe(true);
  });

  it("多题创建保留清理后的题目快照与可独立移动的图片元素", () => {
    const source = question("q1");
    source.stem = '观察图像<img src="/api/files/q1.png" alt="题图">后作答';
    source.answer = "答案图片![答案图](/api/files/answer.png)";
    const [created] = createLessonQuestionSlides([source, question("q2")], "multiple");

    expect(created.questionItems?.[0].snapshot.stem).toBe("观察图像后作答");
    expect(created.questionItems?.[0].snapshot.answer).toBe("答案图片");
    expect(created.questionSnapshot).toEqual(created.questionItems?.[0].snapshot);
    expect(created.elements?.map((element) => element.kind === "image" && element.src))
      .toEqual(["/api/files/q1.png", "/api/files/answer.png"]);
    expect(created.elements?.map((element) => element.questionIndex)).toEqual([0, 0]);
  });

  it("编辑任意题目、调整顺序时都同步首题兼容快照", () => {
    const [created] = createLessonQuestionSlides([question("q1"), question("q2"), question("q3")], "multiple");
    const edited = updateLessonSlideQuestion(created, 1, { stem: "第二题新题干", answer: "新答案" });
    expect(edited.questionItems?.[1].snapshot).toMatchObject({ stem: "第二题新题干", answer: "新答案", analysis: "q2解析" });
    expect(edited.questionSnapshot?.stem).toBe("q1题干");

    const reordered = { ...created, ...moveLessonSlideQuestion(created, 2, 0) };
    expect(reordered.questionItems?.map((item) => item.questionId)).toEqual(["q3", "q1", "q2"]);
    expect(reordered.questionId).toBe("q3");
    expect(reordered.questionSnapshot?.stem).toBe("q3题干");
  });

  it("单题和多题页的选项与位置可保存，排序保持位置与图片归属", () => {
    const [single] = createLessonQuestionSlides([question("q1")], "single");
    const editedSingle = updateLessonSlideQuestion(single, 0, { options: ["新 A", "新 B"] });
    expect(editedSingle.questionSnapshot?.options).toEqual(["新 A", "新 B"]);
    const positionedSingle = { ...editedSingle, ...setLessonQuestionLayout(editedSingle, 0, { x: 12, y: 20, width: 70 }) };
    expect(positionedSingle.questionItems?.[0].layout).toEqual({ x: 12, y: 20, width: 70 });

    const [multi] = createLessonQuestionSlides([question("q1"), question("q2")], "multiple");
    multi.elements = [{ id: "image-q2", kind: "image", src: "/q2.png", x: 60, y: 20, width: 25, height: 20, questionSection: "stem", questionIndex: 1 }];
    const positioned = { ...multi, ...setLessonQuestionLayout(multi, 1, { x: 20, y: 30, width: 65 }) };
    const optionEdited = updateLessonSlideQuestion(positioned, 1, { options: ["修改后的第二题 A", "第二题 B"] });
    const moved = { ...optionEdited, ...moveLessonSlideQuestion(optionEdited, 1, 0) };
    expect(moved.questionItems?.[0].snapshot.options?.[0]).toBe("修改后的第二题 A");
    expect(moved.questionId).toBe("q2");
    expect(moved.questionItems?.[0].layout).toEqual({ x: 20, y: 30, width: 65 });
    expect(moved.questionSnapshot).toEqual(moved.questionItems?.[0].snapshot);
    expect(moved.elements?.[0]).toMatchObject({ src: "/q2.png", questionIndex: 0 });
  });

  it("从题目指定区域移出图片并保留其他文字、公式与图片", () => {
    const [created] = createLessonQuestionSlides([question("q1"), question("q2")], "multiple");
    created.questionItems![1].snapshot.stem = '第二题<img src="/second.png" alt="第二题图" />';
    const root = document.createElement("div");
    root.innerHTML = '<p>第二题 $x^2$</p><p><img src="/second.png" alt="第二题图" /></p>';
    const canvas = document.createElement("div");
    vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 1000, height: 500 } as DOMRect);
    vi.spyOn(root.querySelector("img")!, "getBoundingClientRect").mockReturnValue({ left: 600, top: 100, width: 200, height: 100 } as DOMRect);

    const updated = updateLessonSlideQuestion(created, 1, {}, {
      root,
      image: root.querySelector("img")!,
      canvas,
      elementId: "extracted-image",
      section: "stem",
    });

    expect(updated.questionItems?.[1].snapshot.stem).toContain("$x^2$");
    expect(updated.questionItems?.[1].snapshot.stem).not.toContain("second.png");
    expect(updated.elements?.at(-1)).toMatchObject({
      id: "extracted-image", kind: "image", src: "/second.png", alt: "第二题图",
      questionSection: "stem", questionIndex: 1, x: 60, y: 20, width: 20, height: 20,
    });
  });

  it("合并多题页时保留已移出的独立图片而不重复写回题干", () => {
    const first = createLessonQuestionSlides([question("q1"), question("q2")], "multiple")[0];
    first.elements = [{ id: "free-image", kind: "image", src: "/free.png", x: 60, y: 10, width: 30, height: 30, questionSection: "stem" }];
    const second = createLessonQuestionSlides([question("q3")], "single")[0];
    const merged = mergeLessonQuestionSlides([first, second], new Set([first.id, second.id]));

    expect(merged.slides[0].elements).toEqual(first.elements.map((element) => ({ ...element, questionIndex: 0 })));
    expect(merged.slides[0].questionItems?.[0].snapshot.stem).not.toContain("/free.png");
  });
});

describe("合页独立图片", () => {
  it("合并含图单题页与多题页时保留独立图片及其题目归属", () => {
    const source = question("q1");
    source.stem = '题干<img src="/single.png" alt="单题图">';
    const single = createLessonQuestionSlides([source], "single")[0];
    const multiple = createLessonQuestionSlides([question("q2"), question("q3")], "multiple")[0];
    const merged = mergeLessonQuestionSlides([single, multiple], new Set([single.id, multiple.id]));

    expect(merged.slides[0].questionItems?.[0].snapshot.stem).not.toContain("/single.png");
    expect(merged.slides[0].elements).toHaveLength(1);
    expect(merged.slides[0].elements?.[0]).toMatchObject({ src: "/single.png", questionIndex: 0 });
    const reversed = mergeLessonQuestionSlides([multiple, single], new Set([single.id, multiple.id]));
    expect(reversed.slides[0].elements?.[0]).toMatchObject({ src: "/single.png", questionIndex: 2 });
  });
});

function mergedLessonRejectsKnowledge(slides: LessonSlide[]): boolean {
  return mergeLessonQuestionSlides(slides, new Set(slides.map((slide) => slide.id))).mergedSlideId === null;
}
