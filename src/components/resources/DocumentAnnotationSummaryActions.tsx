import { useEffect, useState } from "react";
import { DocumentQuestionBatchActions } from "@/components/editor/DocumentQuestionBatchActions";
import type { DirectoryBatchMode } from "@/components/editor/document-question-batch";
import { QuestionAnnotationSummary } from "./QuestionAnnotationSummary";
import { questionService } from "@/services/question";
import { lectureService } from "@/services/lecture";
import { examPaperService } from "@/services/examPaper";
import { getQuestionTypeSections } from "@/pages/exam-papers/question-type-sections";
import { getProjectSections } from "@/pages/exam-papers/project-sections";
import { geographyPaperNumberMap } from "@/lib/geography-paper-layout";
import type { ExamPaper, Lecture, LectureSection, Question } from "@/types";

function lectureEntries(lecture: Lecture) {
  const sections: LectureSection[] = [];
  const visit = (items: LectureSection[]) => {
    for (const section of items) {
      if (section.type === "question") sections.push(section);
      visit(section.children || []);
    }
  };
  visit(lecture.sections);
  const entries = sections.length ? sections : (lecture.contentBlocks || []).filter((block) => block.type === "question");
  return entries.flatMap((entry, index) => entry.questionId
    ? [{ id: entry.questionId, number: index + 1, label: entry.customLabel }] : []);
}

function paperEntries(paper: ExamPaper, questions: Record<string, Question>) {
  const ordered = (paper.isExtractCopy || !paper.questions.length) && paper.contentBlocks?.length
    ? paper.contentBlocks.filter((block) => block.type === "question").map((block) => {
        const entry = paper.questions.find((item) => item.id === block.examPaperQuestionId)
          || paper.questions.find((item) => item.questionId && item.questionId === block.questionId);
        return { id: block.id, linkedId: entry?.questionId || block.questionId, stem: block.content || entry?.stem || "", type: entry?.type || block.questionType || "short" };
      })
    : (paper.layoutMode === "flat"
      ? getProjectSections(paper.questions, paper.projects || []).flatMap((section) => section.questions)
      : getQuestionTypeSections(paper.questions, questions, paper.questionTypeOrder).flatMap((section) => section.questions))
      .map((entry) => ({ ...entry, linkedId: entry.questionId }));
  const numbers = geographyPaperNumberMap(ordered, paper.subject);
  return ordered.flatMap((entry, index) => entry.linkedId
    ? [{ id: entry.linkedId, number: numbers.get(entry.id) ?? index + 1 }] : []);
}

async function loadMissingDocumentQuestions(resource: Lecture | ExamPaper, kind: "lecture" | "examPaper", mode: DirectoryBatchMode) {
  const document = kind === "lecture" ? await lectureService.getLecture(resource.id) : await examPaperService.getPaper(resource.id);
  if (!document) throw new Error("文档不存在");
  const ids = "sections" in document ? lectureEntries(document).map((entry) => entry.id)
    : [...document.questions.map((entry) => entry.questionId), ...(document.contentBlocks || []).map((block) => block.questionId)];
  const questions = Object.fromEntries(await Promise.all([...new Set(ids.filter((id): id is string => Boolean(id)))].map(async (id) =>
    [id, await questionService.getQuestion(id)] as const)));
  const entries = "sections" in document ? lectureEntries(document) : paperEntries(document, Object.fromEntries(Object.entries(questions).filter((entry): entry is [string, Question] => Boolean(entry[1]))));
  return entries.filter(({ id }) => {
    const question = questions[id];
    if (!question) return false;
    return !(mode === "chapter" ? question.chapterIds : mode === "knowledge" ? question.knowledgePointIds : question.thoughtMethodIds)?.length;
  });
}

export function DocumentAnnotationSummaryActions({ resource, kind, schoolId, onUpdated }: {
  resource: Lecture | ExamPaper;
  kind: "lecture" | "examPaper";
  schoolId: string;
  onUpdated: () => void;
}) {
  const [summary, setSummary] = useState(resource.annotationSummary);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    const request = kind === "lecture" ? lectureService.getAnnotationSummary(resource.id)
      : examPaperService.getAnnotationSummary(resource.id);
    void request.then((result) => { if (active) setSummary(result); })
      .catch(() => { if (active) setSummary(undefined); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [resource.id, kind]);
  return <DocumentQuestionBatchActions schoolId={schoolId} questions={[]} onUpdated={onUpdated}
    loadQuestions={(mode) => loadMissingDocumentQuestions(resource, kind, mode)}
    renderTrigger={(open, disabled) => loading ? <span className="text-xs text-ink-400">标注统计加载中…</span>
      : <QuestionAnnotationSummary summary={summary} onSelect={open} disabled={disabled} />} />;
}
