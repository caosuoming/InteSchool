import { genId } from "@/lib/service-utils";
import type {
  LessonQuestionContentSection,
  LessonSlide,
  LessonSlideQuestionItem,
  LessonSlideQuestionLayout,
  LessonSlideQuestionSnapshot,
  Question,
} from "@/types";
import { createLessonQuestionSlide } from "@/lib/lesson-courseware-create";
import { detachLessonInlineImage } from "@/lib/lesson-inline-image";

export type LessonQuestionPageMode = "single" | "multiple";

/** 同时兼容历史单题页与新的有序多题页。 */
export function getLessonSlideQuestions(slide: LessonSlide | null | undefined): LessonSlideQuestionItem[] {
  if (!slide || slide.type !== "question") return [];
  if (slide.questionItems?.length) return slide.questionItems;
  return slide.questionSnapshot
    ? [{ questionId: slide.questionId, snapshot: slide.questionSnapshot, layout: slide.questionItems?.[0]?.layout }]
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
  const questionItems = created.map((slide) => ({
    questionId: slide.questionId,
    // createLessonQuestionSlide 已把图片抽成自由元素；保留清理后的快照，避免重复显示。
    snapshot: { ...slide.questionSnapshot! },
  }));
  return [{
    ...first,
    title: questions.length > 1 ? `多题页（${questions.length}题）` : first.title,
    questionItems,
    questionSnapshot: questionItems[0].snapshot,
    elements: created.flatMap((slide, index) => (slide.elements || []).map((element) => ({
      ...element,
      questionIndex: element.questionSection ? index : element.questionIndex,
    }))),
  }];
}

function firstQuestionCompatibility(items: LessonSlideQuestionItem[]): Pick<LessonSlide, "questionId" | "questionSnapshot" | "questionItems"> {
  return {
    questionId: items[0]?.questionId,
    questionSnapshot: items[0]?.snapshot,
    questionItems: items,
  };
}

export function setLessonQuestionLayout(slide: LessonSlide, index: number, layout?: LessonSlideQuestionLayout): Partial<LessonSlide> {
  return firstQuestionCompatibility(getLessonSlideQuestions(slide).map((item, position) =>
    position === index ? { ...item, layout } : item));
}

/** 更新同页任意一道题，并始终保持旧客户端使用的首题字段与 questionItems 一致。 */
export function updateLessonSlideQuestion(
  slide: LessonSlide,
  index: number,
  patch: Partial<LessonSlideQuestionSnapshot>,
  extraction?: {
    root: HTMLElement;
    image: HTMLImageElement;
    canvas: HTMLElement;
    elementId: string;
    section: Exclude<LessonQuestionContentSection, "supplementary">;
    optionIndex?: number;
  },
): LessonSlide {
  const items = getLessonSlideQuestions(slide).map((item) => ({
    ...item,
    snapshot: { ...item.snapshot, options: item.snapshot.options ? [...item.snapshot.options] : undefined },
  }));
  if (!items[index]) return slide;
  let nextPatch = patch;
  const elements = [...(slide.elements || [])];
  if (extraction) {
    const extracted = detachLessonInlineImage(
      extraction.image,
      extraction.root,
      extraction.canvas,
      extraction.elementId,
    );
    if (!extracted) return slide;
    if (extraction.section === "options") {
      const options = [...(items[index].snapshot.options || [])];
      const optionIndex = extraction.optionIndex ?? 0;
      if (!options[optionIndex]) return slide;
      options[optionIndex] = extracted.content;
      nextPatch = { ...patch, options };
    } else {
      nextPatch = { ...patch, [extraction.section]: extracted.content };
    }
    elements.push({
      ...extracted.element,
      questionSection: extraction.section,
      questionIndex: index,
    });
  }
  items[index] = { ...items[index], snapshot: { ...items[index].snapshot, ...nextPatch } };
  return { ...slide, ...firstQuestionCompatibility(items), elements };
}

/** 多题拖拽或按钮排序的统一纯函数；图片题目归属也随顺序迁移。 */
export function moveLessonSlideQuestion(
  slide: LessonSlide,
  fromIndex: number,
  toIndex: number,
): Pick<LessonSlide, "questionId" | "questionSnapshot" | "questionItems" | "elements"> {
  const items = getLessonSlideQuestions(slide);
  if (fromIndex === toIndex || !items[fromIndex] || !items[toIndex]) {
    return { ...firstQuestionCompatibility([...items]), elements: slide.elements };
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  const order = new Map(next.map((item, index) => [item, index]));
  const elements = slide.elements?.map((element) => {
    if (element.questionIndex === undefined) return element;
    const original = items[element.questionIndex];
    const questionIndex = original ? order.get(original) : undefined;
    return questionIndex === undefined ? element : { ...element, questionIndex };
  });
  return { ...firstQuestionCompatibility(next), elements };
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
  const items = questionSlides.flatMap(getLessonSlideQuestions);
  let questionOffset = 0;
  const elements = questionSlides.flatMap((slide) => {
    const offset = questionOffset;
    questionOffset += getLessonSlideQuestions(slide).length;
    // 已移出的图片继续作为独立元素，不能再次内嵌题干造成重复。
    return (slide.elements || []).filter((element) => element.kind === "image").map((element) => ({
      ...element,
      questionIndex: element.questionSection ? (element.questionIndex ?? 0) + offset : element.questionIndex,
    }));
  });
  const merged: LessonSlide = {
    ...questionSlides[0],
    id: genId("slide"),
    title: `多页合并（${items.length}题）`,
    ...firstQuestionCompatibility(items),
    mergedFromSlideIds: questionSlides.map((slide) => slide.id),
    hiddenClassIds: [...new Set(questionSlides.flatMap((slide) => slide.hiddenClassIds || []))],
    // 主体题目由 questionItems 统一排版；已移出的图片仍是可独立移动的元素。
    freeformLayout: false,
    elements,
  };
  merged.relatedQuestionIds = [...new Set(questionSlides.flatMap((slide) => slide.relatedQuestionIds || []))];
  merged.askableStudentIds = [...new Set(questionSlides.flatMap((slide) => slide.askableStudentIds || []))];
  const insertAt = slides.findIndex((slide) => slide.id === questionSlides[0].id);
  const next = slides.filter((slide) => !selectedIds.has(slide.id));
  next.splice(insertAt, 0, merged);
  return { slides: next, mergedSlideId: merged.id, questionCount: items.length };
}
