import type {
  Courseware,
  LessonCourseware,
  LessonCoursewareFilter,
  LessonDocumentBlock,
  LessonQuestionContentSection,
  LessonSlide,
  LessonSlideElement,
  PptSlideImportElement,
  ExamPaper,
  Lecture,
  LectureSection,
  Question,
  ResourceSemester,
  Teacher,
  TeacherAffiliation,
  TeacherLessonSchedule,
  TeacherLessonScheduleDisplayOptions,
  TeacherLessonScheduleEntry,
  TeacherLessonSchedulePeriod,
  TeacherLessonScheduleTimeRange,
  TeacherLessonScheduleWeekParity,
  TeacherTeachingPlan,
  TeacherTeachingPlanEntry,
  TeacherTeachingPlanSemester,
} from "../../src/types/index.js";
import {
  TEACHER_SCHEDULE_COLUMN_KEYS,
  TEACHER_SCHEDULE_SLOTS,
  defaultTeacherScheduleDisplayOptions,
  teacherScheduleEntryParity,
  teacherScheduleSlotIndex,
  withDefaultTeacherScheduleTimeRanges,
} from "../../src/lib/teacher-schedule.js";
import { db } from "../runtime-db.js";
import { extractUnderlinedAnswers, renderKnowledgeInlineAnswers } from "../../src/lib/lesson-inline-answers.js";
import { delay, genId, maybeThrowError } from "../domain-shared.js";
import { assertResourceCapacity } from "./quota.js";
import { examPaperKnowledgePointIds, lectureKnowledgePointIds } from "./document-knowledge.js";
import { activeRecords } from "./resource-recycle-bin.js";

function matchFilter(c: LessonCourseware, filter: LessonCoursewareFilter): boolean {
  const lifecycleStatus = c.lifecycleStatus || "active";
  if (filter.lifecycleStatus) {
    if (lifecycleStatus !== filter.lifecycleStatus) return false;
  } else if (lifecycleStatus !== "active") {
    return false;
  }
  if (filter.keyword) {
    const kw = filter.keyword.toLowerCase();
    const haystack = `${c.title} ${c.description || ""}`.toLowerCase();
    if (!haystack.includes(kw)) return false;
  }
  if (filter.grade && c.grade !== filter.grade) return false;
  if (filter.schoolYear && c.schoolYear !== filter.schoolYear) return false;
  if (filter.semester && (c.semester || "上学期") !== filter.semester) return false;
  if (filter.sourceType && c.sourceType !== filter.sourceType) return false;
  if (filter.sourceId && c.sourceId !== filter.sourceId) return false;
  if (filter.status && c.status !== filter.status) return false;
  if (filter.classId && !c.classIds.includes(filter.classId)) return false;
  if (filter.teacherId && c.teacherId !== filter.teacherId) return false;
  if (filter.schoolId && c.schoolId !== filter.schoolId) return false;
  if (filter.chapterIds?.length) {
    if (!filter.chapterIds.some((ch) => c.chapterIds.includes(ch))) return false;
  }
  if (filter.knowledgePointIds?.length) {
    if (!filter.knowledgePointIds.some((k) => c.knowledgePointIds.includes(k))) return false;
  }
  return true;
}

function currentAffiliation(
  teacher: {
    affiliations?: TeacherAffiliation[];
    currentAffiliationId?: string | null;
  },
  schoolId: string,
): TeacherAffiliation | undefined {
  return teacher.affiliations?.find((item) => (
    item.schoolId === schoolId && item.id === teacher.currentAffiliationId
  )) || teacher.affiliations?.find((item) => (
    item.schoolId === schoolId && item.isCurrent
  )) || teacher.affiliations?.find((item) => item.schoolId === schoolId);
}

function defaultClassIds(
  teacher: {
    teachingClassIds?: string[];
    homeroomClassIds?: string[];
    affiliations?: TeacherAffiliation[];
    currentAffiliationId?: string | null;
  } | undefined,
  schoolId: string,
): string[] {
  if (!teacher) return [];
  const affiliation = currentAffiliation(teacher, schoolId);
  const assignedIds = new Set([
    ...(affiliation?.teachingClassIds || teacher.teachingClassIds || []),
    ...(affiliation?.homeroomClassIds || teacher.homeroomClassIds || []),
  ]);
  return db.read("schoolClasses")
    .filter((item) => (
      item.schoolId === schoolId
      && item.status !== "graduated"
      && assignedIds.has(item.id)
    ))
    .map((item) => item.id);
}

const HTML_IMAGE_PATTERN = /<img\b[^>]*\bsrc=(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>/gi;
const MARKDOWN_IMAGE_PATTERN = /!\[([^\]]*)\]\(([^)]+)\)/g;

function safeImageSource(value: string): string | null {
  const source = value.trim();
  return /^(?:https?:\/\/|data:image\/[a-z0-9.+-]+;base64,|\/)/i.test(source)
    ? source
    : null;
}

function boundedNumber(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function importedPptElements(elements: PptSlideImportElement[] | undefined): LessonSlideElement[] {
  if (!Array.isArray(elements)) return [];
  return elements.slice(0, 300).flatMap((candidate): LessonSlideElement[] => {
    if (!candidate || typeof candidate !== "object") return [];
    const x = boundedNumber(candidate.x, 5, 0, 99.5);
    const y = boundedNumber(candidate.y, 5, 0, 99.5);
    const width = boundedNumber(candidate.width, 30, 0.5, 100 - x);
    const height = boundedNumber(candidate.height, 15, 0.5, 100 - y);

    if (candidate.kind === "image") {
      const src = typeof candidate.src === "string" ? safeImageSource(candidate.src) : null;
      if (!src) return [];
      return [{
        id: genId("element"),
        kind: "image",
        src,
        alt: typeof candidate.alt === "string" ? candidate.alt.slice(0, 300) : "PPT 图片",
        x,
        y,
        width,
        height,
      }];
    }

    if (candidate.kind !== "text" || typeof candidate.content !== "string") return [];
    const fontSize = boundedNumber(candidate.fontSize, 24, 6, 240);
    const padding = boundedNumber(candidate.padding, 0, 0, 48);
    const textAlign = candidate.textAlign === "center" || candidate.textAlign === "right"
      ? candidate.textAlign
      : "left";
    return [{
      id: genId("element"),
      kind: "text",
      content: candidate.content.slice(0, 100_000),
      x,
      y,
      width,
      height,
      fontSize,
      fontFamily: typeof candidate.fontFamily === "string"
        ? candidate.fontFamily.slice(0, 120)
        : undefined,
      fontWeight: candidate.fontWeight === "bold" ? "bold" : undefined,
      fontStyle: candidate.fontStyle === "italic" ? "italic" : undefined,
      textDecoration: candidate.textDecoration === "underline" || candidate.textDecoration === "line-through"
        ? candidate.textDecoration
        : undefined,
      color: typeof candidate.color === "string" ? candidate.color.slice(0, 64) : undefined,
      backgroundColor: typeof candidate.backgroundColor === "string"
        ? candidate.backgroundColor.slice(0, 64)
        : "transparent",
      padding,
      textAlign,
    }];
  });
}

function imageAlt(html: string): string {
  const match = html.match(/\balt=(?:"([^"]*)"|'([^']*)')/i);
  return (match?.[1] || match?.[2] || "题目图片").trim() || "题目图片";
}

function createImageElement(
  src: string,
  alt: string,
  index: number,
  questionSection: LessonQuestionContentSection,
): LessonSlideElement {
  const row = index % 3;
  const column = Math.floor(index / 3);
  return {
    id: genId("element"),
    kind: "image",
    src,
    alt,
    x: Math.max(4, 64 - column * 8),
    y: 18 + row * 24,
    width: 30,
    height: 20,
    questionSection,
  };
}

function createTextElement(
  content: string,
  position: Pick<LessonSlideElement, "x" | "y" | "width" | "height">,
  options: {
    fontSize?: number;
    textAlign?: "left" | "center" | "right";
    questionSection?: LessonQuestionContentSection;
  } = {},
): LessonSlideElement {
  return {
    id: genId("element"),
    kind: "text",
    content,
    ...position,
    fontSize: options.fontSize || 24,
    autoHeight: true,
    textAlign: options.textAlign || "left",
    questionSection: options.questionSection,
  };
}

const DEFAULT_GENERATED_LESSON_FONT_SIZE = 38;
const QUESTION_LABEL_X = 5;
const QUESTION_LABEL_Y = 5;
const QUESTION_LABEL_HEIGHT = 6;
const QUESTION_CONTENT_RIGHT = 95;
const QUESTION_FULL_WIDTH = QUESTION_CONTENT_RIGHT - QUESTION_LABEL_X;
const QUESTION_ROW_STEM_Y = 13;
const QUESTION_ROW_OPTIONS_Y = 38;
const LEGACY_QUESTION_LABEL_WIDTH = 14;
const LEGACY_QUESTION_LABEL_HEIGHT = 10;
const LEGACY_QUESTION_STEM_X = 20;
const LEGACY_QUESTION_STEM_WIDTH = 75;

type QuestionLabelMode = "inline" | "row" | "hidden";

function questionLabelLayout(label: string): {
  labelWidth: number;
  stemX: number;
  stemWidth: number;
} {
  const labelLength = Array.from(label.trim()).length;
  const labelWidth = Math.min(LEGACY_QUESTION_LABEL_WIDTH, Math.max(4, 2 + labelLength));
  const stemX = QUESTION_LABEL_X + labelWidth + 1;
  return {
    labelWidth,
    stemX,
    stemWidth: QUESTION_CONTENT_RIGHT - stemX,
  };
}

function normalizeLegacyQuestionSlideLayout(slide: LessonSlide): LessonSlide {
  if (slide.type !== "question" || !slide.freeformLayout || !slide.elements?.length) return slide;

  const legacyLabel = slide.elements.find((element) => (
    element.kind === "text"
    && element.questionSection === "stem"
    && element.content === slide.title
    && element.x === QUESTION_LABEL_X
    && element.y === QUESTION_LABEL_Y
    && element.width === LEGACY_QUESTION_LABEL_WIDTH
    && element.height === LEGACY_QUESTION_LABEL_HEIGHT
  ));
  if (!legacyLabel) return slide;

  const { labelWidth, stemX, stemWidth } = questionLabelLayout(slide.title);
  const elements = slide.elements.map((element) => {
    if (element.id === legacyLabel.id) {
      return {
        ...element,
        width: labelWidth,
        height: QUESTION_LABEL_HEIGHT,
      };
    }
    if (
      element.kind === "text"
      && element.questionSection === "stem"
      && element.x === LEGACY_QUESTION_STEM_X
      && element.y === QUESTION_LABEL_Y
      && element.width === LEGACY_QUESTION_STEM_WIDTH
    ) {
      return {
        ...element,
        x: stemX,
        width: stemWidth,
      };
    }
    return element;
  });

  return { ...slide, elements };
}

function normalizeLegacyCoursewareLayout(courseware: LessonCourseware): LessonCourseware {
  const slides = courseware.slides.map(normalizeLegacyQuestionSlideLayout);
  const normalized = slides.some((slide, index) => slide !== courseware.slides[index])
    ? { ...courseware, slides }
    : courseware;
  if (normalized.sourceType !== "lecture" || !normalized.sourceId) return normalized;

  const lecture = activeRecords<Lecture>("lectures").find((item) => item.id === normalized.sourceId);
  if (!lecture) return normalized;
  const sourceQuestions = flattenLectureSections(lecture.sections)
    .filter((section) => section.type === "question");
  const remainingSourceQuestions = [...sourceQuestions];

  const lectureSlides = normalized.slides.map((slide) => {
    if (slide.type !== "question" || !slide.freeformLayout) return slide;

    let sourceIndex = slide.questionId
      ? remainingSourceQuestions.findIndex((section) => section.questionId === slide.questionId)
      : -1;
    if (sourceIndex < 0) sourceIndex = remainingSourceQuestions.length > 0 ? 0 : -1;
    const sourceQuestion = sourceIndex >= 0
      ? remainingSourceQuestions.splice(sourceIndex, 1)[0]
      : undefined;
    const sourceLabel = sourceQuestion?.customLabel?.trim();

    const labelElement = slide.elements?.find((element) => (
      element.kind === "text"
      && element.questionSection === "stem"
      && element.content === slide.title
      && element.x === QUESTION_LABEL_X
      && element.y === QUESTION_LABEL_Y
    ));
    const stemElement = slide.elements?.find((element) => (
      element.kind === "text"
      && element.questionSection === "stem"
      && element.id !== labelElement?.id
      && element.content === slide.questionSnapshot?.stem
    ));
    if (!labelElement) return slide;

    if (sourceLabel) {
      return {
        ...slide,
        elements: slide.elements?.map((element) => {
          if (element.id === labelElement.id) {
            return {
              ...element,
              x: QUESTION_LABEL_X,
              y: QUESTION_LABEL_Y,
              width: QUESTION_FULL_WIDTH,
              height: QUESTION_LABEL_HEIGHT,
            };
          }
          if (stemElement && element.id === stemElement.id) {
            return {
              ...element,
              x: QUESTION_LABEL_X,
              y: QUESTION_ROW_STEM_Y,
              width: QUESTION_FULL_WIDTH,
            };
          }
          return element;
        }),
      };
    }

    if (!/^\d+[.．、)]?$/.test(slide.title.trim())) return slide;
    return {
      ...slide,
      title: "题目",
      elements: slide.elements
        ?.filter((element) => element.id !== labelElement.id)
        .map((element) => stemElement && element.id === stemElement.id
          ? {
            ...element,
            x: QUESTION_LABEL_X,
            y: QUESTION_LABEL_Y,
            width: QUESTION_FULL_WIDTH,
          }
          : element),
    };
  });

  return lectureSlides.some((slide, index) => slide !== normalized.slides[index])
    ? { ...normalized, slides: lectureSlides }
    : normalized;
}

function extractFloatingImages(
  content: string,
  questionSection: LessonQuestionContentSection,
  offset = 0,
): {
  content: string;
  elements: LessonSlideElement[];
} {
  const elements: LessonSlideElement[] = [];
  let cleaned = content || "";

  cleaned = cleaned.replace(HTML_IMAGE_PATTERN, (match, doubleQuoted, singleQuoted, unquoted) => {
    const src = safeImageSource(doubleQuoted || singleQuoted || unquoted || "");
    if (!src) return match;
    elements.push(createImageElement(
      src,
      imageAlt(match),
      offset + elements.length,
      questionSection,
    ));
    return "";
  });

  cleaned = cleaned.replace(MARKDOWN_IMAGE_PATTERN, (match, alt, rawSource) => {
    const src = safeImageSource(rawSource);
    if (!src) return match;
    elements.push(createImageElement(
      src,
      alt || "题目图片",
      offset + elements.length,
      questionSection,
    ));
    return "";
  });

  return { content: cleaned.trim(), elements };
}

function questionSlide(
  question: Pick<Question, "id" | "stem" | "type" | "options" | "answer" | "analysis">
    & Partial<Pick<Question, "summary" | "board" | "boardImages" | "links" | "explanationVideo" | "demonstrations">>,
  title: string,
  labelMode: QuestionLabelMode = "inline",
  headings: readonly string[] = [],
): LessonSlide {
  const slideHeadings = headings.map((heading) => heading.trim()).filter(Boolean);
  const hasHeading = slideHeadings.length > 0;
  const stem = extractFloatingImages(question.stem, "stem");
  let imageOffset = stem.elements.length;
  const options = question.options?.map((option) => {
    const extracted = extractFloatingImages(option, "options", imageOffset);
    imageOffset += extracted.elements.length;
    return extracted;
  });
  const optionImageCount = options?.reduce((sum, item) => sum + item.elements.length, 0) || 0;
  const answer = extractFloatingImages(
    question.answer,
    "answer",
    stem.elements.length + optionImageCount,
  );
  const analysis = extractFloatingImages(
    question.analysis,
    "analysis",
    stem.elements.length + optionImageCount + answer.elements.length,
  );
  const { labelWidth, stemX, stemWidth } = questionLabelLayout(title);
  const hasVisibleLabel = labelMode !== "hidden" && Boolean(title.trim());
  const stemPosition = labelMode === "inline"
    ? {
      x: stemX,
      y: hasHeading ? 16 : QUESTION_LABEL_Y,
      width: stemWidth,
      height: options?.length ? (hasHeading ? 18 : 24) : (hasHeading ? 40 : 42),
    }
    : {
      x: QUESTION_LABEL_X,
      y: labelMode === "row"
        ? (hasHeading ? 24 : QUESTION_ROW_STEM_Y)
        : (hasHeading ? 16 : QUESTION_LABEL_Y),
      width: QUESTION_FULL_WIDTH,
      height: options?.length
        ? (labelMode === "row" ? (hasHeading ? 14 : 18) : (hasHeading ? 18 : 24))
        : (hasHeading ? 40 : 42),
    };
  const optionsY = labelMode === "row"
    ? (hasHeading ? 42 : QUESTION_ROW_OPTIONS_Y)
    : (hasHeading ? 40 : 34);

  const textElements: LessonSlideElement[] = [
    ...(hasHeading ? [createTextElement(slideHeadings.join("\n"), {
      x: 5,
      y: 3,
      width: 90,
      height: 10,
    }, {
      fontSize: 28,
    })] : []),
    ...(hasVisibleLabel ? [createTextElement(title, {
      x: QUESTION_LABEL_X,
      y: hasHeading ? 16 : QUESTION_LABEL_Y,
      width: labelMode === "row" ? QUESTION_FULL_WIDTH : labelWidth,
      height: QUESTION_LABEL_HEIGHT,
    }, {
      fontSize: DEFAULT_GENERATED_LESSON_FONT_SIZE,
      questionSection: "stem",
    })] : []),
  ];
  if (stem.content) {
    textElements.push(createTextElement(stem.content, stemPosition, {
      fontSize: DEFAULT_GENERATED_LESSON_FONT_SIZE,
      questionSection: "stem",
    }));
  }
  options?.forEach((option, index) => {
    if (!option.content) return;
    const label = String.fromCharCode(65 + index);
    const content = new RegExp(`^${label}[.、:：)]\\s*`, "i").test(option.content)
      ? option.content
      : `${label}. ${option.content}`;
    textElements.push(createTextElement(
      content,
      {
        x: index % 2 === 0 ? 6 : 52,
        y: optionsY + Math.floor(index / 2) * (hasHeading ? 13 : 15),
        width: 42,
        height: 12,
      },
      {
        fontSize: DEFAULT_GENERATED_LESSON_FONT_SIZE,
        questionSection: "options",
      },
    ));
  });
  if (answer.content) {
    textElements.push(createTextElement(`参考答案\n${answer.content}`, {
      x: 5,
      y: 68,
      width: 42,
      height: 24,
    }, {
      fontSize: DEFAULT_GENERATED_LESSON_FONT_SIZE,
      questionSection: "answer",
    }));
  }
  if (analysis.content || question.summary) {
    textElements.push(createTextElement(
      ["解析", analysis.content, question.summary ? `总结：${question.summary}` : ""]
        .filter(Boolean)
        .join("\n"),
      {
        x: 53,
        y: 68,
        width: 42,
        height: 24,
      },
      {
        fontSize: DEFAULT_GENERATED_LESSON_FONT_SIZE,
        questionSection: "analysis",
      },
    ));
  }

  const boardElements: LessonSlideElement[] = question.board ? [{
    id: genId("element"),
    kind: "image",
    src: question.board,
    alt: "题目板书",
    x: 58,
    y: 38,
    width: 34,
    height: 26,
    questionSection: "analysis",
  }] : [];

  return {
    id: genId("slide"),
    type: "question",
    title,
    freeformLayout: true,
    questionId: question.id,
    questionSnapshot: {
      stem: stem.content,
      type: question.type,
      options: options?.map((item) => item.content),
      answer: answer.content,
      analysis: analysis.content,
      summary: question.summary,
      board: question.board,
      boardImages: question.boardImages ? [...question.boardImages] : [],
      links: question.links?.map((link) => ({ ...link })),
      demonstrations: question.demonstrations?.map((item) => ({ ...item })),
      explanationVideo: question.explanationVideo ? { ...question.explanationVideo } : null,
    },
    elements: [
      ...textElements,
      ...stem.elements,
      ...(options?.flatMap((item) => item.elements) || []),
      ...answer.elements,
      ...analysis.elements,
      ...boardElements,
    ],
    relatedQuestionIds: [],
    askableStudentIds: [],
  };
}

function titleSlide(title: string, subtitle: string): LessonSlide {
  return {
    id: genId("slide"),
    type: "section",
    title,
    content: subtitle,
    freeformLayout: true,
    elements: [
      createTextElement(title, {
        x: 10,
        y: 24,
        width: 80,
        height: 18,
      }, {
        fontSize: 42,
        textAlign: "center",
      }),
      ...(subtitle ? [createTextElement(subtitle, {
        x: 15,
        y: 50,
        width: 70,
        height: 10,
      }, {
        fontSize: 22,
        textAlign: "center",
      })] : []),
    ],
    relatedQuestionIds: [],
    askableStudentIds: [],
  };
}

function knowledgeSlide(
  title: string,
  content: string,
  headings: readonly string[] = [],
  inlineAnswers?: string[],
): LessonSlide {
  const extracted = inlineAnswers?.length ? { content, answers: inlineAnswers } : extractUnderlinedAnswers(content, true);
  const renderedContent = renderKnowledgeInlineAnswers(extracted.content, extracted.answers);
  const slideHeadings = headings.map((heading) => heading.trim()).filter(Boolean);
  const hasHeading = slideHeadings.length > 0;
  return {
    id: genId("slide"),
    type: "knowledge",
    title,
    content: renderedContent,
    freeformLayout: true,
    elements: [
      ...(hasHeading ? [createTextElement(slideHeadings.join("\n"), {
        x: 6,
        y: 4,
        width: 88,
        height: 10,
      }, {
        fontSize: 28,
      })] : []),
      ...(content ? [createTextElement(renderedContent, {
        x: 6,
        y: hasHeading ? 18 : 6,
        width: 88,
        height: hasHeading ? 76 : 88,
      }, {
        fontSize: DEFAULT_GENERATED_LESSON_FONT_SIZE,
      })] : []),
    ],
    relatedQuestionIds: [],
    askableStudentIds: [],
  };
}

function reviewedDocumentTitle(
  blocks: Array<{ type: string; content: string }> | undefined,
): string | undefined {
  return blocks
    ?.find((block) => block.type === "documentTitle")
    ?.content.trim() || undefined;
}

function examPaperSlides(examPaper: ExamPaper, canonicalQuestions: Question[]): LessonSlide[] {
  let questionNumber = 0;
  let knowledgeNumber = 0;
  const usedQuestionIds = new Set<string>();
  let pendingHeadings: string[] = [];
  const structuredSlides = (examPaper.contentBlocks || []).flatMap((block) => {
    if (block.type === "groupTitle" || block.type === "heading") {
      if (block.content.trim()) pendingHeadings.push(block.content.trim());
      return [];
    }
    if (block.type === "knowledge") {
      knowledgeNumber += 1;
      const headings = pendingHeadings;
      pendingHeadings = [];
      return [knowledgeSlide(block.title || `知识块 ${knowledgeNumber}`, block.content, headings, block.inlineAnswers)];
    }
    if (block.type !== "question") return [];

    questionNumber += 1;
    const headings = pendingHeadings;
    pendingHeadings = [];
    const sourceQuestion = examPaper.questions.find((question) =>
      question.id === block.examPaperQuestionId
      || question.questionId === block.questionId
      || question.id === block.questionId
      || question.stem === block.content,
    );
    const canonicalQuestion = canonicalQuestions.find((question) =>
      question.id === sourceQuestion?.questionId || question.id === block.questionId,
    );
    if (sourceQuestion) usedQuestionIds.add(sourceQuestion.id);
    return [questionSlide({
      id: canonicalQuestion?.id || sourceQuestion?.questionId || sourceQuestion?.id || block.questionId || block.id,
      stem: canonicalQuestion?.stem || sourceQuestion?.stem || block.content,
      type: canonicalQuestion?.type || sourceQuestion?.type || block.questionType || "essay",
      options: canonicalQuestion?.options || sourceQuestion?.options,
      answer: canonicalQuestion?.answer || sourceQuestion?.answer || "",
      analysis: canonicalQuestion?.analysis || sourceQuestion?.analysis || "",
      summary: canonicalQuestion?.summary,
      board: canonicalQuestion?.board,
      boardImages: canonicalQuestion?.boardImages,
      links: canonicalQuestion?.links,
      demonstrations: canonicalQuestion?.demonstrations,
      explanationVideo: canonicalQuestion?.explanationVideo,
    }, `${questionNumber}.`, "inline", headings)];
  });

  if (structuredSlides.length > 0) {
    const remainingQuestions = examPaper.questions
      .filter((question) => !usedQuestionIds.has(question.id))
      .map((question) => {
        questionNumber += 1;
        const canonicalQuestion = canonicalQuestions.find((item) => item.id === question.questionId);
        return questionSlide({
          id: canonicalQuestion?.id || question.questionId || question.id,
          stem: canonicalQuestion?.stem || question.stem,
          type: canonicalQuestion?.type || question.type,
          options: canonicalQuestion?.options || question.options,
          answer: canonicalQuestion?.answer || question.answer,
          analysis: canonicalQuestion?.analysis || question.analysis,
          summary: canonicalQuestion?.summary,
          board: canonicalQuestion?.board,
          links: canonicalQuestion?.links,
      demonstrations: canonicalQuestion?.demonstrations,
          explanationVideo: canonicalQuestion?.explanationVideo,
        }, `${questionNumber}.`);
      });
    return [...structuredSlides, ...remainingQuestions];
  }
  return examPaper.questions.map((question, index) => {
    const canonicalQuestion = canonicalQuestions.find((item) => item.id === question.questionId);
    return questionSlide({
      id: canonicalQuestion?.id || question.questionId || question.id,
      stem: canonicalQuestion?.stem || question.stem,
      type: canonicalQuestion?.type || question.type,
      options: canonicalQuestion?.options || question.options,
      answer: canonicalQuestion?.answer || question.answer,
      analysis: canonicalQuestion?.analysis || question.analysis,
      summary: canonicalQuestion?.summary,
      board: canonicalQuestion?.board,
      boardImages: canonicalQuestion?.boardImages,
      links: canonicalQuestion?.links,
      demonstrations: canonicalQuestion?.demonstrations,
      explanationVideo: canonicalQuestion?.explanationVideo,
    }, `${index + 1}.`);
  });
}

function documentBlockSlides(
  blocks: LessonDocumentBlock[],
  options: { showQuestionNumbers?: boolean } = {},
): LessonSlide[] {
  let questionNumber = 0;
  let knowledgeNumber = 0;
  const showQuestionNumbers = options.showQuestionNumbers !== false;
  let pendingHeadings: string[] = [];
  return blocks.flatMap((block) => {
    if (block.type === "groupTitle") {
      if (block.content.trim()) pendingHeadings.push(block.content.trim());
      return [];
    }
    if (block.type === "knowledge") {
      knowledgeNumber += 1;
      const headings = pendingHeadings;
      pendingHeadings = [];
      return [knowledgeSlide(block.title || `知识块 ${knowledgeNumber}`, block.content, headings, block.inlineAnswers)];
    }
    if (block.type !== "question") return [];

    questionNumber += 1;
    const headings = pendingHeadings;
    pendingHeadings = [];
    return [questionSlide({
      id: block.id,
      stem: block.content,
      type: block.questionType || "essay",
      options: block.options,
      answer: block.answer || "",
      analysis: block.analysis || "",
    }, showQuestionNumbers ? `${questionNumber}.` : "题目", showQuestionNumbers ? "inline" : "hidden", headings)];
  });
}

function flattenLectureSections(sections: LectureSection[] | null | undefined): LectureSection[] {
  return (sections || []).flatMap((section) => [section, ...flattenLectureSections(section.children)]);
}

export interface LessonCoursewareInput {
  title: string;
  description?: string;
  chapterIds: string[];
  knowledgePointIds: string[];
  grade: string;
  schoolYear: string;
  semester?: ResourceSemester;
  sourceType: "examPaper" | "lecture" | "courseware" | "manual";
  sourceId?: string;
  sourceTitle?: string;
  libraryCoursewareId?: string;
  coursewareMode?: "editable" | "direct";
  slides: LessonSlide[];
  classIds: string[];
}

function generatedCoursewareContent(
  sourceType: "examPaper" | "lecture",
  sourceTitle: string,
  slideCount: number,
): string {
  const sourceLabel = sourceType === "examPaper" ? "试卷" : "讲义";
  return `由${sourceLabel}《${sourceTitle}》生成的上课课件，共 ${slideCount} 页。`;
}

function saveGeneratedCoursewareToLibrary(
  lesson: LessonCourseware,
  libraryCoursewareId: string,
  sourceType: "examPaper" | "lecture",
  sourceId: string,
  sourceTitle: string,
): void {
  assertResourceCapacity(lesson.teacherId, "courseware");
  const now = lesson.createdAt;
  const courseware: Courseware = {
    id: libraryCoursewareId,
    teacherId: lesson.teacherId,
    schoolId: lesson.schoolId,
    title: lesson.title,
    description: lesson.description,
    chapterIds: lesson.chapterIds,
    knowledgePointIds: lesson.knowledgePointIds,
    grade: lesson.grade,
    schoolYear: lesson.schoolYear,
    semester: lesson.semester || "上学期",
    type: "other",
    content: generatedCoursewareContent(sourceType, sourceTitle, lesson.slides.length),
    lessonCoursewareId: lesson.id,
    sourceResourceType: sourceType,
    sourceResourceId: sourceId,
    sourceResourceTitle: sourceTitle,
    tags: ["上课课件"],
    createdAt: now,
    updatedAt: now,
  };
  db.update("coursewares", (list) => [courseware, ...list]);
}

const TEACHER_SCHEDULE_PERIODS = new Set<number>(
  TEACHER_SCHEDULE_SLOTS.map((slot) => slot.period),
);
const SCHEDULE_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function sortTeacherScheduleEntries(
  entries: TeacherLessonScheduleEntry[],
): TeacherLessonScheduleEntry[] {
  return entries.sort((left, right) => (
    left.day - right.day
    || (teacherScheduleEntryParity(left) === "even" ? 1 : 0)
      - (teacherScheduleEntryParity(right) === "even" ? 1 : 0)
    || teacherScheduleSlotIndex(left.period) - teacherScheduleSlotIndex(right.period)
  ));
}

function normalizeStoredScheduleEntries(
  entries: readonly TeacherLessonScheduleEntry[] | undefined,
): TeacherLessonScheduleEntry[] {
  const normalized = new Map<string, TeacherLessonScheduleEntry>();
  for (const rawEntry of entries || []) {
    const entry = rawEntry as TeacherLessonScheduleEntry & {
      day?: number;
      period?: number;
      weekParity?: unknown;
      classId?: unknown;
    };
    if (!Number.isInteger(entry.day) || entry.day! < 1 || entry.day! > 7) continue;
    if (!TEACHER_SCHEDULE_PERIODS.has(entry.period!)) continue;
    if (typeof entry.classId !== "string" || !entry.classId) continue;
    const day = entry.day as TeacherLessonScheduleEntry["day"];
    const period = entry.period as TeacherLessonSchedulePeriod;
    const weekParity: TeacherLessonScheduleWeekParity = day <= 5
      ? "all"
      : entry.weekParity === "even" ? "even" : "odd";
    normalized.set(`${day}:${weekParity}:${period}`, {
      day,
      period,
      weekParity,
      classId: entry.classId,
    });
  }
  return sortTeacherScheduleEntries([...normalized.values()]);
}

function normalizeScheduleDisplayOptions(
  options: Partial<TeacherLessonScheduleDisplayOptions> | undefined,
  strict: boolean,
): TeacherLessonScheduleDisplayOptions {
  const defaults = defaultTeacherScheduleDisplayOptions();
  if (!options || typeof options !== "object") return defaults;

  const normalizePeriods = (value: unknown): TeacherLessonSchedulePeriod[] => {
    if (!Array.isArray(value)) {
      if (strict && value !== undefined) throw new Error("课表显示设置不合法");
      return [];
    }
    const periods = value.filter((period): period is TeacherLessonSchedulePeriod => (
      typeof period === "number" && TEACHER_SCHEDULE_PERIODS.has(period as TeacherLessonSchedulePeriod)
    ));
    if (strict && periods.length !== value.length) throw new Error("课表显示设置不合法");
    return [...new Set(periods)].sort((left, right) => teacherScheduleSlotIndex(left) - teacherScheduleSlotIndex(right));
  };

  const normalizeColumns = (value: unknown): string[] => {
    if (!Array.isArray(value)) {
      if (strict && value !== undefined) throw new Error("课表显示设置不合法");
      return [];
    }
    const columns = value.filter((column): column is string => (
      typeof column === "string" && TEACHER_SCHEDULE_COLUMN_KEYS.has(column)
    ));
    if (strict && columns.length !== value.length) throw new Error("课表显示设置不合法");
    return [...new Set(columns)];
  };

  return {
    hiddenPeriods: normalizePeriods(options.hiddenPeriods),
    hiddenColumns: normalizeColumns(options.hiddenColumns),
    boldAfterPeriods: normalizePeriods(options.boldAfterPeriods),
    boldAfterColumns: normalizeColumns(options.boldAfterColumns),
  };
}

function normalizeScheduleTimeRanges(
  timeRanges: readonly TeacherLessonScheduleTimeRange[] | undefined,
  strict: boolean,
): TeacherLessonScheduleTimeRange[] {
  const normalized = new Map<TeacherLessonSchedulePeriod, TeacherLessonScheduleTimeRange>();
  for (const rawRange of timeRanges || []) {
    const range = rawRange as TeacherLessonScheduleTimeRange & {
      period?: number;
      startTime?: unknown;
      endTime?: unknown;
    };
    const periodValid = TEACHER_SCHEDULE_PERIODS.has(range.period!);
    const startValid = typeof range.startTime === "string" && SCHEDULE_TIME_PATTERN.test(range.startTime);
    const endValid = typeof range.endTime === "string" && SCHEDULE_TIME_PATTERN.test(range.endTime);
    const orderValid = startValid && endValid && range.startTime < range.endTime;
    if (!periodValid || !startValid || !endValid || !orderValid) {
      if (strict) throw new Error("课表时间区间设置不合法");
      continue;
    }
    const period = range.period as TeacherLessonSchedulePeriod;
    normalized.set(period, {
      period,
      startTime: range.startTime as string,
      endTime: range.endTime as string,
    });
  }
  return withDefaultTeacherScheduleTimeRanges([...normalized.values()]);
}


const DATE_VALUE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TEACHING_PLAN_DAYS = 550;
const MAX_TEACHING_PLAN_HISTORY = 12;

function defaultTeachingPlanRange(now = new Date()): { startDate: string; endDate: string } {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  if (month === 1) {
    return {
      startDate: `${year - 1}-08-01`,
      endDate: `${year}-01-31`,
    };
  }
  if (month >= 8) {
    return {
      startDate: `${year}-08-01`,
      endDate: `${year + 1}-01-31`,
    };
  }
  return {
    startDate: `${year}-02-01`,
    endDate: `${year}-07-31`,
  };
}

function parseDateValue(value: string): Date | null {
  if (!DATE_VALUE_PATTERN.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year
    || date.getMonth() !== month - 1
    || date.getDate() !== day
  ) return null;
  date.setHours(0, 0, 0, 0);
  return date;
}

function validateTeachingPlanRange(startDate: string, endDate: string): void {
  const start = parseDateValue(startDate);
  const end = parseDateValue(endDate);
  if (!start || !end || start > end) throw new Error("教学计划学期起止日期不合法");
  const days = Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if (days > MAX_TEACHING_PLAN_DAYS) throw new Error("教学计划学期跨度不能超过 550 天");
}

function normalizeTeachingPlanEntries(
  entries: TeacherTeachingPlanEntry[] | undefined,
  startDate: string,
  endDate: string,
  strict: boolean,
): TeacherTeachingPlanEntry[] {
  const normalized = new Map<string, TeacherTeachingPlanEntry>();
  for (const raw of Array.isArray(entries) ? entries : []) {
    const date = String(raw?.date || "").trim();
    const note = String(raw?.note || "").trim().slice(0, 500);
    const plan = String(raw?.plan || "").trim().slice(0, 2000);
    const teachingLog = String(raw?.teachingLog || "").trim().slice(0, 2000);
    const valid = Boolean(parseDateValue(date)) && date >= startDate && date <= endDate;
    if (!valid) {
      if (strict) throw new Error("教学计划包含学期范围外的日期");
      continue;
    }
    if (note || plan || teachingLog) {
      normalized.set(date, {
        date,
        note,
        plan,
        ...(teachingLog ? { teachingLog } : {}),
      });
    }
  }
  return [...normalized.values()].sort((left, right) => left.date.localeCompare(right.date));
}

function normalizeTeachingPlanSemester(
  semester: TeacherTeachingPlanSemester | undefined,
): TeacherTeachingPlanSemester | undefined {
  if (!semester) return undefined;
  const startDate = String(semester.startDate || "");
  const endDate = String(semester.endDate || "");
  try {
    validateTeachingPlanRange(startDate, endDate);
  } catch {
    return undefined;
  }
  return {
    id: String(semester.id || genId("teaching-plan")),
    startDate,
    endDate,
    entries: normalizeTeachingPlanEntries(semester.entries, startDate, endDate, false),
    createdAt: String(semester.createdAt || new Date().toISOString()),
    updatedAt: String(semester.updatedAt || semester.createdAt || new Date().toISOString()),
  };
}

function normalizedTeachingPlan(teacher: Teacher, now = new Date()): TeacherTeachingPlan {
  const stored = teacher.teachingPlan;
  const current = normalizeTeachingPlanSemester(stored?.current);
  const history = (stored?.history || [])
    .map((item) => normalizeTeachingPlanSemester(item))
    .filter((item): item is TeacherTeachingPlanSemester => Boolean(item))
    .slice(0, MAX_TEACHING_PLAN_HISTORY);
  const actualRecords = Array.isArray(stored?.actualRecords)
    ? stored.actualRecords.filter((record) => (
      Boolean(parseDateValue(String(record?.date || "")))
      && typeof record?.coursewareId === "string"
      && typeof record?.coursewareTitle === "string"
      && typeof record?.classId === "string"
      && typeof record?.startedAt === "string"
      && typeof record?.completedAt === "string"
    ))
    : [];
  if (current) return { current, history, actualRecords };
  const range = defaultTeachingPlanRange(now);
  const timestamp = now.toISOString();
  return {
    current: {
      id: "default-current-semester",
      ...range,
      entries: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    history,
    actualRecords,
  };
}

function resolveGeneratedDocumentClassIds(
  teacherId: string,
  schoolId: string,
  personalClassIds?: string[],
  schoolClassIds?: string[],
  documentKind: "作业" | "讲义" = "讲义",
): string[] {
  // RPC JSON serializes omitted array entries as null.
  // Normalize both omitted forms before enforcing the mutually exclusive targets.
  personalClassIds = personalClassIds ?? undefined;
  schoolClassIds = schoolClassIds ?? undefined;
  if (personalClassIds !== undefined && schoolClassIds !== undefined) {
    throw new Error("不能混合学校班级与个人教学班生成课件");
  }
  if (personalClassIds !== undefined) {
    const owned = new Set(db.read("personalClasses")
      .filter((item) => item.teacherId === teacherId)
      .map((item) => item.id));
    if (!Array.isArray(personalClassIds) || !personalClassIds.length || personalClassIds.some((id) => !owned.has(id))) {
      throw new Error(`只能将${documentKind}推送到本人所属的个人教学班`);
    }
    return [...new Set(personalClassIds)];
  }
  if (schoolClassIds !== undefined) {
    const available = new Set(db.read("schoolClasses")
      .filter((item) => item.schoolId === schoolId && item.status !== "deleted")
      .map((item) => item.id));
    if (!Array.isArray(schoolClassIds) || !schoolClassIds.length || schoolClassIds.some((id) => !available.has(id))) {
      throw new Error("只能添加到当前学校的有效班级");
    }
    return [...new Set(schoolClassIds)];
  }
  return [];
}

export const lessonCoursewareService = {
  async getTeachingPlan(teacher: Teacher): Promise<TeacherTeachingPlan> {
    await delay(80);
    return normalizedTeachingPlan(teacher);
  },

  async saveTeachingPlan(
    startDateInput: string,
    endDateInput: string,
    entries: TeacherTeachingPlanEntry[],
    teacher: Teacher,
  ): Promise<TeacherTeachingPlan> {
    await delay(150);
    maybeThrowError();
    if (!teacher.schoolId) throw new Error("请先完成学校认证");
    const startDate = String(startDateInput || "").trim();
    const endDate = String(endDateInput || "").trim();
    validateTeachingPlanRange(startDate, endDate);
    const normalizedEntries = normalizeTeachingPlanEntries(entries, startDate, endDate, true);
    const now = new Date();
    const timestamp = now.toISOString();
    const existing = normalizedTeachingPlan(teacher, now);
    const storedCurrent = normalizeTeachingPlanSemester(teacher.teachingPlan?.current);
    const sameRange = storedCurrent?.startDate === startDate && storedCurrent?.endDate === endDate;
    const current: TeacherTeachingPlanSemester = {
      id: sameRange && storedCurrent ? storedCurrent.id : genId("teaching-plan"),
      startDate,
      endDate,
      entries: normalizedEntries,
      createdAt: sameRange && storedCurrent ? storedCurrent.createdAt : timestamp,
      updatedAt: timestamp,
    };
    const history = sameRange || !storedCurrent
      ? existing.history
      : [storedCurrent, ...existing.history.filter((item) => item.id !== storedCurrent.id)]
        .slice(0, MAX_TEACHING_PLAN_HISTORY);
    const teachingPlan: TeacherTeachingPlan = {
      current,
      history,
      actualRecords: existing.actualRecords,
    };
    db.update("teachers", (items: Teacher[]) => items.map((item) => (
      item.id === teacher.id ? { ...item, teachingPlan } : item
    )));
    return teachingPlan;
  },

  async getLessonSchedule(teacher: Teacher): Promise<TeacherLessonSchedule> {
    await delay(100);
    return {
      entries: normalizeStoredScheduleEntries(teacher.lessonSchedule?.entries),
      timeRanges: normalizeScheduleTimeRanges(teacher.lessonSchedule?.timeRanges, false),
      displayOptions: normalizeScheduleDisplayOptions(teacher.lessonSchedule?.displayOptions, false),
      updatedAt: teacher.lessonSchedule?.updatedAt,
    };
  },

  async saveLessonSchedule(
    entries: TeacherLessonScheduleEntry[],
    timeRanges: TeacherLessonScheduleTimeRange[] | undefined,
    displayOptions: TeacherLessonScheduleDisplayOptions | undefined,
    teacher: Teacher,
  ): Promise<TeacherLessonSchedule> {
    await delay(200);
    maybeThrowError();
    if (!teacher.schoolId) throw new Error("请先完成学校认证");

    const allowedClassIds = new Set(defaultClassIds(teacher, teacher.schoolId));
    const uniqueEntries = new Map<string, TeacherLessonScheduleEntry>();
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (!Number.isInteger(entry.day) || entry.day < 1 || entry.day > 7) {
        throw new Error("课表星期设置不合法");
      }
      if (!TEACHER_SCHEDULE_PERIODS.has(entry.period)) {
        throw new Error("课表节次设置不合法");
      }
      let weekParity: TeacherLessonScheduleWeekParity;
      if (entry.day <= 5) {
        if (entry.weekParity !== undefined && entry.weekParity !== "all") {
          throw new Error("工作日课表不区分单双周");
        }
        weekParity = "all";
      } else {
        if (entry.weekParity !== "odd" && entry.weekParity !== "even") {
          throw new Error("周末课表必须设置单周或双周");
        }
        weekParity = entry.weekParity;
      }
      if (!allowedClassIds.has(entry.classId)) {
        throw new Error("课表中包含非本人任教班级");
      }
      uniqueEntries.set(`${entry.day}:${weekParity}:${entry.period}`, {
        day: entry.day,
        period: entry.period,
        weekParity,
        classId: entry.classId,
      });
    }

    const schedule: TeacherLessonSchedule = {
      entries: sortTeacherScheduleEntries([...uniqueEntries.values()]),
      timeRanges: normalizeScheduleTimeRanges(timeRanges, true),
      displayOptions: normalizeScheduleDisplayOptions(displayOptions, true),
      updatedAt: new Date().toISOString(),
    };
    db.update("teachers", (items: Teacher[]) => items.map((item) => (
      item.id === teacher.id ? { ...item, lessonSchedule: schedule } : item
    )));
    return schedule;
  },

  async listCoursewares(filter: LessonCoursewareFilter = {}): Promise<LessonCourseware[]> {
    await delay(300);
    return db
      .read("lessonCoursewares")
      .filter((c) => matchFilter(c, filter))
      .map(normalizeLegacyCoursewareLayout)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  },

  async getCourseware(id: string): Promise<LessonCourseware | null> {
    await delay(200);
    const courseware = db.read("lessonCoursewares").find((c) => c.id === id);
    return courseware ? normalizeLegacyCoursewareLayout(courseware) : null;
  },

  async createCourseware(
    teacherId: string,
    schoolId: string,
    input: LessonCoursewareInput,
  ): Promise<LessonCourseware> {
    await delay(400);
    maybeThrowError();
    const now = new Date().toISOString();
    const teacher = db.read("teachers").find((item) => item.id === teacherId);
    const classIds = input.classIds.length > 0
      ? [...new Set(input.classIds)]
      : defaultClassIds(teacher, schoolId);
    const courseware: LessonCourseware = {
      id: genId("lc"),
      teacherId,
      schoolId,
      title: input.title,
      description: input.description,
      chapterIds: input.chapterIds,
      knowledgePointIds: input.knowledgePointIds,
      grade: input.grade,
      schoolYear: input.schoolYear,
      semester: input.semester || "上学期",
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      sourceTitle: input.sourceTitle,
      libraryCoursewareId: input.libraryCoursewareId,
      coursewareMode: input.coursewareMode,
      slides: input.slides,
      classIds,
      subject: teacher?.subject,
      teacherName: teacher?.name,
      status: "draft",
      lifecycleStatus: "active",
      createdAt: now,
      updatedAt: now,
    };
    db.update("lessonCoursewares", (list) => [courseware, ...list]);
    return courseware;
  },

  async updateCourseware(id: string, patch: Partial<LessonCourseware>): Promise<LessonCourseware> {
    await delay(300);
    maybeThrowError();
    if (patch.boardIds !== undefined) {
      const courseware = db.read("lessonCoursewares").find((item) => item.id === id);
      if (!courseware) throw new Error("课件不存在");
      if (!Array.isArray(patch.boardIds) || patch.boardIds.length > 100 ||
        new Set(patch.boardIds).size !== patch.boardIds.length ||
        patch.boardIds.some((item) => typeof item !== "string")) {
        throw new Error("关联板书列表不合法");
      }
      const boards = db.read("boards") as Array<{ id: string; teacherId: string; kind: string }>;
      for (const boardId of patch.boardIds) {
        if (!boards.some((board) => board.id === boardId && board.teacherId === courseware.teacherId && board.kind === "structure")) {
          throw new Error("不能关联不属于本人的结构板书");
        }
      }
    }
    let updated: LessonCourseware | null = null;
    db.update("lessonCoursewares", (list) =>
      list.map((c) => {
        if (c.id === id) {
          updated = {
            ...c,
            ...patch,
            updatedAt: new Date().toISOString(),
          };
          return updated;
        }
        return c;
      }),
    );
    if (!updated) throw new Error("课件不存在");
    const linkedSourceType = updated.sourceType;
    if (updated.libraryCoursewareId
      && (linkedSourceType === "examPaper" || linkedSourceType === "lecture")) {
      const linkedLesson = updated;
      db.update("coursewares", (list) => list.map((courseware) => (
        courseware.id === linkedLesson.libraryCoursewareId
          ? {
            ...courseware,
            title: linkedLesson.title,
            description: linkedLesson.description,
            chapterIds: linkedLesson.chapterIds,
            knowledgePointIds: linkedLesson.knowledgePointIds,
            grade: linkedLesson.grade,
            schoolYear: linkedLesson.schoolYear,
            semester: linkedLesson.semester || "上学期",
            content: generatedCoursewareContent(
              linkedSourceType,
              linkedLesson.sourceTitle || courseware.sourceResourceTitle || linkedLesson.title,
              linkedLesson.slides.length,
            ),
            updatedAt: linkedLesson.updatedAt,
          }
          : courseware
      )));
    }
    return updated;
  },

  async deleteCourseware(id: string): Promise<void> {
    await delay(300);
    const courseware = db.read("lessonCoursewares").find((item) => item.id === id);
    if (!courseware) throw new Error("课件不存在");
    await this.updateCourseware(id, {
      lifecycleStatus: "trashed",
      deletedAt: new Date().toISOString(),
      completedAt: null,
      status: "draft",
      publishedAt: undefined,
    });
  },

  async completeCourseware(id: string): Promise<LessonCourseware> {
    await delay(300);
    const courseware = db.read("lessonCoursewares").find((item) => item.id === id);
    if (!courseware) throw new Error("课件不存在");
    return this.updateCourseware(id, {
      lifecycleStatus: "completed",
      completedAt: new Date().toISOString(),
      deletedAt: null,
      status: "draft",
      publishedAt: undefined,
    });
  },

  async restoreCourseware(id: string): Promise<LessonCourseware> {
    await delay(300);
    const courseware = db.read("lessonCoursewares").find((item) => item.id === id);
    if (!courseware) throw new Error("课件不存在");
    const restoringCompleted = (courseware.lifecycleStatus || "active") === "completed";
    return this.updateCourseware(id, {
      lifecycleStatus: "active",
      completedAt: null,
      deletedAt: null,
      status: restoringCompleted ? "published" : "draft",
      publishedAt: restoringCompleted ? new Date().toISOString() : undefined,
    });
  },

  async publishCourseware(id: string): Promise<LessonCourseware> {
    await delay(400);
    const courseware = db.read("lessonCoursewares").find((item) => item.id === id);
    if (!courseware) throw new Error("课件不存在");
    if (courseware.classIds.length === 0) throw new Error("请先选择至少一个授课班级");
    const teacher = db.read("teachers").find((item) => item.id === courseware.teacherId);
    return this.updateCourseware(id, {
      subject: teacher?.subject || courseware.subject,
      teacherName: teacher?.name || courseware.teacherName,
      status: "published",
      publishedAt: new Date().toISOString(),
    });
  },

  async unpublishCourseware(id: string): Promise<LessonCourseware> {
    await delay(300);
    return this.updateCourseware(id, {
      status: "draft",
      publishedAt: undefined,
    });
  },

  /**
   * 从试卷创建课件（每页一道题）
   */
  async createFromExamPaper(
    teacherId: string,
    schoolId: string,
    source: string | Pick<ExamPaper, "id">,
    documentBlocks: LessonDocumentBlock[] = [],
    personalClassIds?: string[],
    schoolClassIds?: string[],
  ): Promise<LessonCourseware> {
    const sourceId = typeof source === "string" ? source : source.id;
    const examPaper = activeRecords<ExamPaper>("examPapers").find((item) =>
      item.id === sourceId && item.teacherId === teacherId);
    if (!examPaper) throw new Error("试卷不存在或无权访问");

    const targetClassIds = resolveGeneratedDocumentClassIds(teacherId, schoolId, personalClassIds, schoolClassIds, "作业");
    const bodySlides = examPaperSlides(examPaper, db.read("questions"));
    const coverTitle = reviewedDocumentTitle(examPaper.contentBlocks)
      || reviewedDocumentTitle(documentBlocks)
      || examPaper.title;
    const slides: LessonSlide[] = [
      titleSlide(coverTitle, `${examPaper.grade} · ${examPaper.schoolYear}`),
      ...(bodySlides.length > 0 ? bodySlides : documentBlockSlides(documentBlocks)),
    ];

    // Also creates a library record: check its quota before persisting a lesson.
    assertResourceCapacity(teacherId, "courseware");
    const libraryCoursewareId = genId("cw");
    const lesson = await this.createCourseware(teacherId, schoolId, {
      title: `${examPaper.title}（上课课件）`,
      chapterIds: examPaper.chapterIds,
      knowledgePointIds: examPaperKnowledgePointIds(examPaper),
      grade: examPaper.grade,
      schoolYear: examPaper.schoolYear,
      semester: examPaper.semester || "上学期",
      sourceType: "examPaper",
      sourceId: examPaper.id,
      sourceTitle: examPaper.title,
      libraryCoursewareId,
      slides,
      classIds: targetClassIds,
    });
    saveGeneratedCoursewareToLibrary(
      lesson,
      libraryCoursewareId,
      "examPaper",
      examPaper.id,
      examPaper.title,
    );
    return lesson;
  },

  /**
   * 从讲义创建课件（知识块+题目分开成页）
   */
  async createFromLecture(
    teacherId: string,
    schoolId: string,
    source: string | Pick<Lecture, "id">,
    documentBlocks: LessonDocumentBlock[] = [],
    personalClassIds?: string[],
    schoolClassIds?: string[],
  ): Promise<LessonCourseware> {
    const sourceId = typeof source === "string" ? source : source.id;
    const lecture = activeRecords<Lecture>("lectures").find((item) =>
      item.id === sourceId && item.teacherId === teacherId);
    if (!lecture) throw new Error("讲义不存在或无权访问");

    const targetClassIds = resolveGeneratedDocumentClassIds(teacherId, schoolId, personalClassIds, schoolClassIds, "讲义");
    const questions = db.read("questions");
    const coverTitle = reviewedDocumentTitle(lecture.contentBlocks)
      || reviewedDocumentTitle(documentBlocks)
      || lecture.title;
    const slides: LessonSlide[] = [
      titleSlide(coverTitle, lecture.description || `${lecture.grade} · ${lecture.schoolYear}`),
    ];

    let pendingHeadings: string[] = [];
    let sawChapter = false;
    flattenLectureSections(lecture.sections).forEach((sec) => {
      if (sec.type === "chapter") {
        const heading = sec.title.trim();
        const isFirstChapter = !sawChapter;
        sawChapter = true;
        if (heading && !(isFirstChapter && heading === coverTitle.trim())) {
          pendingHeadings.push(heading);
        }
        return;
      }
      if (sec.type === "question") {
        const headings = pendingHeadings;
        pendingHeadings = [];
        const questionLabel = sec.customLabel?.trim();
        const question = sec.questionId
          ? questions.find((item) => item.id === sec.questionId)
          : undefined;
        if (question) {
          slides.push(questionSlide(
            question,
            questionLabel || "题目",
            questionLabel ? "row" : "hidden",
            headings,
          ));
        } else {
          slides.push(questionSlide({
            id: sec.questionId || sec.id,
            stem: sec.content,
            type: "essay",
            answer: "",
            analysis: "",
          }, questionLabel || "题目", questionLabel ? "row" : "hidden", headings));
        }
      } else if (sec.type === "knowledge") {
        const headings = pendingHeadings;
        pendingHeadings = [];
        slides.push(knowledgeSlide(sec.title, sec.content, headings, sec.inlineAnswers));
      }
    });
    if (slides.length === 1) {
      slides.push(...documentBlockSlides(documentBlocks, { showQuestionNumbers: false }));
    }

    assertResourceCapacity(teacherId, "courseware");
    const libraryCoursewareId = genId("cw");
    const lesson = await this.createCourseware(teacherId, schoolId, {
      title: `${lecture.title}（上课课件）`,
      chapterIds: lecture.chapterIds || [],
      knowledgePointIds: lectureKnowledgePointIds(lecture),
      grade: lecture.grade,
      schoolYear: lecture.schoolYear,
      semester: lecture.semester || "上学期",
      sourceType: "lecture",
      sourceId: lecture.id,
      sourceTitle: lecture.title,
      libraryCoursewareId,
      slides,
      classIds: targetClassIds,
    });
    saveGeneratedCoursewareToLibrary(
      lesson,
      libraryCoursewareId,
      "lecture",
      lecture.id,
      lecture.title,
    );
    return lesson;
  },

  async createFromCourseware(
    teacherId: string,
    schoolId: string,
    sourceId: string,
    options: {
      mode?: "editable" | "direct";
      pageCount?: number;
      pptSlides?: Array<{
        title?: string;
        content?: string;
        elements?: PptSlideImportElement[];
      }>;
    } = {},
  ): Promise<LessonCourseware> {
    const source = activeRecords<Courseware>("coursewares").find((item) =>
      item.id === sourceId && item.teacherId === teacherId);
    if (!source) throw new Error("课件不存在或无权访问");
    const mode = options.mode === "direct" ? "direct" : "editable";
    const baseExternalFields = {
      coursewareType: source.type,
      fileUrl: source.fileUrl,
      fileName: source.fileName,
      onlineAccessToken: source.onlineAccessToken,
      editorUrl: source.editorUrl,
      relatedQuestionIds: [] as string[],
      askableStudentIds: [] as string[],
    };

    let slides: LessonSlide[];
    if (source.type === "ppt" && mode === "editable") {
      const suppliedSlides = Array.isArray(options.pptSlides)
        ? options.pptSlides.slice(0, 500)
        : [];
      const requestedCount = Number.isFinite(options.pageCount)
        ? Math.floor(options.pageCount as number)
        : source.pageCount;
      const pageCount = suppliedSlides.length > 0
        ? suppliedSlides.length
        : Math.min(Math.max(requestedCount || 1, 1), 500);
      slides = Array.from({ length: pageCount }, (_, index) => {
        const page = suppliedSlides[index];
        const pageNumber = index + 1;
        const importedElements = importedPptElements(page?.elements);
        const title = importedElements.length > 0
          ? `${source.title} · 第 ${pageNumber} 页`
          : page?.title?.trim().slice(0, 300) || `${source.title} · 第 ${pageNumber} 页`;
        const content = page?.content?.trim().slice(0, 20_000)
          || `原 PPT 第 ${pageNumber} 页。可在此页继续编辑文字与课堂内容。`;
        return {
          id: genId("slide"),
          type: "knowledge",
          title,
          content,
          ...(importedElements.length > 0
            ? { freeformLayout: true, elements: importedElements }
            : undefined),
          pptSlideNumber: pageNumber,
          ...baseExternalFields,
        };
      });
    } else {
      slides = [{
        id: genId("slide"),
        type: "courseware",
        title: source.title,
        content: source.description || source.content,
        openInWps: source.type === "ppt" && mode === "direct",
        ...baseExternalFields,
      }];
    }
    return this.createCourseware(teacherId, schoolId, {
      title: `${source.title}（上课课件）`,
      description: source.description,
      chapterIds: source.chapterIds,
      knowledgePointIds: source.knowledgePointIds,
      grade: source.grade,
      schoolYear: source.schoolYear,
      semester: source.semester || "上学期",
      sourceType: "courseware",
      sourceId: source.id,
      sourceTitle: source.title,
      coursewareMode: mode,
      slides,
      classIds: [],
    });
  },
};
