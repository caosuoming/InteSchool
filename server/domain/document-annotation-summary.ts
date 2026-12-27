import type { ExamPaper, Lecture, LectureSection, Question, QuestionAnnotationSummary } from "../../src/types/index.js";
import { db } from "../runtime-db.js";
import { activeRecords } from "./resource-recycle-bin.js";

function lectureQuestionIds(sections: LectureSection[]): (string | undefined)[] {
  return sections.flatMap((section) => [
    ...(section.type === "question" ? [section.questionId] : []),
    ...lectureQuestionIds(section.children || []),
  ]);
}

function paperQuestionIds(paper: ExamPaper): (string | undefined)[] {
  if (paper.questions.length > 0) return paper.questions.map((question) => question.questionId);
  return paper.contentBlocks?.filter((block) => block.type === "question").map((block) => block.questionId) || [];
}

function getLectureQuestionIds(lecture: Lecture): (string | undefined)[] {
  const ids = lectureQuestionIds(lecture.sections);
  return ids.length > 0 ? ids : lecture.contentBlocks?.filter((block) => block.type === "question").map((block) => block.questionId) || [];
}

function countMissing(
  questionIds: (string | undefined)[],
  questions: Map<string, Pick<Question, "chapterIds" | "knowledgePointIds" | "thoughtMethodIds">>,
): QuestionAnnotationSummary {
  let missingChapterCount = 0;
  let missingKnowledgePointCount = 0;
  let missingThoughtMethodCount = 0;
  for (const id of questionIds) {
    const question = id ? questions.get(id) : undefined;
    if (!question?.chapterIds?.length) missingChapterCount++;
    if (!question?.knowledgePointIds?.length) missingKnowledgePointCount++;
    if (!question?.thoughtMethodIds?.length) missingThoughtMethodCount++;
  }
  return { totalQuestions: questionIds.length, missingChapterCount, missingKnowledgePointCount, missingThoughtMethodCount };
}

const questionIndexes = new WeakMap<readonly Question[], Map<string, Question>>();
let questionIndexBuildCount = 0;

export function getQuestionIndexBuildCountForTest(): number {
  return questionIndexBuildCount;
}

function questionIndex(): Map<string, Question> {
  const questions = (db.read("questions") || []) as Question[];
  if (!Object.isFrozen(questions)) {
    questionIndexBuildCount++;
    return new Map(questions.map((question) => [question.id, question]));
  }
  let index = questionIndexes.get(questions);
  if (!index) {
    questionIndexBuildCount++;
    index = new Map(questions.map((question) => [question.id, question]));
    questionIndexes.set(questions, index);
  }
  return index;
}

function paperExtracts(): Map<string, ExamPaper> {
  const extracts = new Map<string, ExamPaper>();
  for (const paper of activeRecords<ExamPaper>("examPapers")) {
    if (paper.isExtractCopy && paper.sourceResourceId) {
      const previous = extracts.get(paper.sourceResourceId);
      if (!previous || previous.updatedAt < paper.updatedAt) extracts.set(paper.sourceResourceId, paper);
    }
  }
  return extracts;
}

function lectureExtracts(): Map<string, Lecture> {
  const extracts = new Map<string, Lecture>();
  for (const lecture of activeRecords<Lecture>("lectures")) {
    if (lecture.isExtractCopy && lecture.sourceResourceId) {
      const previous = extracts.get(lecture.sourceResourceId);
      if (!previous || previous.updatedAt < lecture.updatedAt) extracts.set(lecture.sourceResourceId, lecture);
    }
  }
  return extracts;
}

export function getPaperAnnotationSummary(paper: ExamPaper): QuestionAnnotationSummary {
  const content = !paper.isExtractCopy ? paperExtracts().get(paper.id) || paper : paper;
  return countMissing(paperQuestionIds(content), questionIndex());
}

export function getLectureAnnotationSummary(lecture: Lecture): QuestionAnnotationSummary {
  const content = !lecture.isExtractCopy ? lectureExtracts().get(lecture.id) || lecture : lecture;
  return countMissing(getLectureQuestionIds(content), questionIndex());
}

export function withPaperAnnotationSummary(papers: ExamPaper[]): ExamPaper[] {
  const questions = questionIndex();
  const extracts = new Map<string, ExamPaper>();
  for (const paper of activeRecords<ExamPaper>("examPapers")) {
    if (paper.isExtractCopy && paper.sourceResourceId) {
      const previous = extracts.get(paper.sourceResourceId);
      if (!previous || previous.updatedAt < paper.updatedAt) extracts.set(paper.sourceResourceId, paper);
    }
  }
  return papers.map((paper) => {
    const content = !paper.isExtractCopy ? extracts.get(paper.id) || paper : paper;
    return { ...paper, annotationSummary: countMissing(paperQuestionIds(content), questions) };
  });
}

export function withLectureAnnotationSummary(lectures: Lecture[]): Lecture[] {
  const questions = questionIndex();
  const extracts = new Map<string, Lecture>();
  for (const lecture of activeRecords<Lecture>("lectures")) {
    if (lecture.isExtractCopy && lecture.sourceResourceId) {
      const previous = extracts.get(lecture.sourceResourceId);
      if (!previous || previous.updatedAt < lecture.updatedAt) extracts.set(lecture.sourceResourceId, lecture);
    }
  }
  return lectures.map((lecture) => {
    const content = !lecture.isExtractCopy ? extracts.get(lecture.id) || lecture : lecture;
    return { ...lecture, annotationSummary: countMissing(getLectureQuestionIds(content), questions) };
  });
}
