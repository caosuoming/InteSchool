import { genId } from "@/lib/service-utils";
import type { LessonSlide, LessonSlideQuestionItem, LessonSlideQuestionSnapshot, Question } from "@/types";
import { createLessonQuestionSlide } from "@/lib/lesson-courseware-create";

export type LessonQuestionPageMode = "single" | "multiple";

/** 同时兼容历史单题页与新的有序多题页。 */
export function getLessonSlideQuestions(slide: LessonSlide | null | undefined): LessonSlideQuestionItem[] {
  if (!slide || slide.type !== "question") return [];
  if (slide.questionItems?.length) return slide.questionItems;
  return slide.questionSnapshot
    ? [{ questionId: slide.questionId, snapshot: slide.questionSnapshot }]
    : [];
}

export function getLessonSlideQuestionIds(slide: LessonSlide | null | undefined): string[] {
  if (slide?.type !== "question") return [];
  const ids = slide.questionItems?.length ? slide.questionItems.map((item) => item.questionId) : [slide.questionId];
  return [...new Set(ids.filter((id): id is string => Boolean(id)))];
}

/** 多题页保留首题的兼容字段，旧导出与旧客户端仍能读到至少一道题。 */
export function createLessonQuestionSlides(questions: Question[], mode: LessonQuestionPageMode): LessonSlide[] {
  if (mode === "single" || questions.length <= 1) return questions.map(createLessonQuestionSlide);
  const created = questions.map(createLessonQuestionSlide);
  const first = created[0];
  return [{
    ...first,
    title: questions.length > 1 ? `多题页（${questions.length}题）` : first.title,
    questionItems: created.map((slide, index) => ({
      questionId: slide.questionId!,
      snapshot: {
        ...slide.questionSnapshot!,
        stem: questions[index].stem,
        options: questions[index].options,
        answer: questions[index].answer || "",
        analysis: questions[index].analysis || "",
        summary: questions[index].summary,
      },
    })),
    elements: [],
  }];
}

function snapshotWithImages(slide: LessonSlide, snapshot: LessonSlideQuestionSnapshot): LessonSlideQuestionSnapshot {
  const result = { ...snapshot, options: snapshot.options ? [...snapshot.options] : undefined };
  const escapeAttribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  for (const element of slide.elements || []) {
    if (element.kind !== "image" || !element.questionSection) continue;
    const image = `<img src="${escapeAttribute(element.src)}" alt="${escapeAttribute(element.alt || "题图")}" />`;
    const section = element.questionSection;
    if (section === "options") (result.options ??= []).push(image);
    else result[section] = `${result[section] || ""}\n${image}`;
  }
  return result;
}

/** 按页面顺序合并题目，课堂记录时再对题库 ID 去重。 */
export function mergeLessonQuestionSlides(slides: LessonSlide[], selectedIds: ReadonlySet<string>): {
  slides: LessonSlide[];
  mergedSlideId: string | null;
  questionCount: number;
} {
  const selected = slides.filter((slide) => selectedIds.has(slide.id));
  const questionSlides = selected.filter((slide) => getLessonSlideQuestions(slide).length > 0);
  if (selected.length < 2 || selected.length !== selectedIds.size || questionSlides.length !== selected.length) {
    return { slides, mergedSlideId: null, questionCount: 0 };
  }
  const items = questionSlides.flatMap((slide) => slide.questionItems?.length
    ? slide.questionItems
    : getLessonSlideQuestions(slide).map((item) => ({ ...item, snapshot: snapshotWithImages(slide, item.snapshot) })));
  const merged: LessonSlide = {
    ...questionSlides[0],
    id: genId("slide"),
    title: `多页合并（${items.length}题）`,
    questionId: items[0].questionId,
    questionSnapshot: items[0].snapshot,
    questionItems: items,
    mergedFromSlideIds: questionSlides.map((slide) => slide.id),
    hiddenClassIds: [...new Set(questionSlides.flatMap((slide) => slide.hiddenClassIds || []))],
    // 合并后的主体题目由 questionItems 统一排版，原页自由元素不再叠加。
    freeformLayout: false,
    elements: [],
  };
  merged.relatedQuestionIds = [...new Set(questionSlides.flatMap((slide) => slide.relatedQuestionIds || []))];
  merged.askableStudentIds = [...new Set(questionSlides.flatMap((slide) => slide.askableStudentIds || []))];
  const insertAt = slides.findIndex((slide) => slide.id === questionSlides[0].id);
  const next = slides.filter((slide) => !selectedIds.has(slide.id));
  next.splice(insertAt, 0, merged);
  return { slides: next, mergedSlideId: merged.id, questionCount: items.length };
}
