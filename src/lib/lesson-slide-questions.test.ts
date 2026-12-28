import { describe, expect, it } from "vitest";
import type { LessonSlide, Question } from "@/types";
import { createLessonQuestionSlides, getLessonSlideQuestions, mergeLessonQuestionSlides } from "./lesson-slide-questions";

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
});

function mergedLessonRejectsKnowledge(slides: LessonSlide[]): boolean {
  return mergeLessonQuestionSlides(slides, new Set(slides.map((slide) => slide.id))).mergedSlideId === null;
}
