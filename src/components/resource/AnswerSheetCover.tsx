import { useEffect, useState, useRef } from "react";
import { ANSWER_SHEET_COVER_TIMEOUT_MS, cacheAnswerSheetCover, readAnswerSheetCover, type AnswerSheetCoverData, type AnswerSheetCoverSource } from "@/lib/answer-sheet-cover-cache";
import { AnswerSheetComposer } from "@/components/answer-sheet/AnswerSheetComposer";
import { examPaperService } from "@/services/examPaper";
import { lectureService } from "@/services/lecture";
import { questionService } from "@/services/question";
import { getProjectSections } from "@/pages/exam-papers/project-sections";
import { getQuestionTypeSections } from "@/pages/exam-papers/question-type-sections";
import { ANSWER_SHEET_PAPER_MM } from "@/lib/answer-sheet";
import { flattenLectureQuestionSections, lectureAnswerSheetQuestions } from "@/lib/answer-sheet-structure";

type SheetProps = AnswerSheetCoverData;
const noop = () => {};

async function loadSheet(type: AnswerSheetCoverSource["type"], id: string, revisionId: string | undefined, signal: AbortSignal | undefined): Promise<SheetProps> {
  const options = { signal };
  if (type === "examPaper") {
    const paper = await examPaperService.getPaper(id, options);
    if (!paper) throw new Error("试卷不存在");
    const snapshot = revisionId || paper.answerSheetExportedAt || paper.answerSheetScannedAt
      ? await examPaperService.getAnswerSheetSnapshot(id, revisionId || paper.answerSheetRevisionId, options).catch(() => null) : null;
    const labels = new Map(paper.contentBlocks?.filter((block) => block.type === "question" && block.examPaperQuestionId)
      .map((block) => [block.examPaperQuestionId!, block.customLabel]));
    const questions = paper.layoutMode === "flat"
      ? getProjectSections(paper.questions, paper.projects || []).flatMap((section) => section.questions)
      : getQuestionTypeSections(paper.questions, {}, paper.questionTypeOrder).flatMap((section) => section.questions);
    return {
      title: snapshot?.title || paper.title, resourceType: "exam-paper", resourceId: id, resourceLabel: "试卷",
      locked: Boolean(snapshot), snapshot,
      answerSheetRevisionId: snapshot?.revisionId || paper.answerSheetRevisionId, questions: snapshot?.questions || questions.map((question) => ({ ...question, label: labels.get(question.id) })),
      sourceLayoutMode: snapshot?.sourceLayoutMode || paper.layoutMode, questionTypeLabels: snapshot?.questionTypeLabels || paper.questionTypeLabels,
      projects: snapshot?.projects || paper.projects,
      totalScore: snapshot?.totalScore ?? paper.totalScore, initialSettings: snapshot?.settings || paper.answerSheetSettings, onBack: noop,
    };
  }
  const lecture = await lectureService.getLecture(id, options);
  if (!lecture) throw new Error("讲义不存在");
  const snapshot = revisionId || lecture.answerSheetExportedAt || lecture.answerSheetScannedAt
    ? await lectureService.getAnswerSheetSnapshot(id, revisionId || lecture.answerSheetRevisionId, options).catch(() => null) : null;
  const ids = [...new Set(flattenLectureQuestionSections(lecture.sections)
    .flatMap(({ section }) => section.questionId ? [section.questionId] : []))];
  const bankQuestions = snapshot ? [] : await questionService.getQuestionsByIds(ids, options);
  const questionsById = new Map(bankQuestions.map((question) => [question.id, question]));
  return {
    title: snapshot?.title || lecture.title, resourceType: "lecture", resourceId: id, resourceLabel: "讲义",
    locked: Boolean(snapshot), snapshot,
    answerSheetRevisionId: snapshot?.revisionId || lecture.answerSheetRevisionId,
    questions: snapshot?.questions || lectureAnswerSheetQuestions(lecture.sections, questionsById),
    sourceLayoutMode: lecture.sections.some((section) => section.type === "chapter") ? "flat" : "grouped",
    projects: lecture.sections.filter((section) => section.type === "chapter").map((section) => ({ id: section.id, name: section.title })),
    initialSettings: snapshot?.settings || lecture.answerSheetSettings, onBack: noop,
  };
}

export default function AnswerSheetCover({ type, id, revisionId }: AnswerSheetCoverSource) {
  const [sheet, setSheet] = useState<SheetProps | null>(() => readAnswerSheetCover({ type, id, revisionId }) || null);
  const [failed, setFailed] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    if (readAnswerSheetCover({ type, id, revisionId })) return;
    const controller = new AbortController();
    const deadline = setTimeout(() => { controller.abort(); if (active) setFailed(true); }, ANSWER_SHEET_COVER_TIMEOUT_MS);
    setFailed(false);
    cacheAnswerSheetCover({ type, id, revisionId }, () => loadSheet(type, id, revisionId, controller.signal)).then((value) => {
      if (active && !controller.signal.aborted) setSheet(value);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; controller.abort(); clearTimeout(deadline); };
  }, [type, id, revisionId]);
  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const measure = () => setSize({ width: node.clientWidth, height: node.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const paper = ANSWER_SHEET_PAPER_MM[sheet?.initialSettings?.paperSize || "A4"];
  const width = paper.width * 96 / 25.4;
  const height = paper.height * 96 / 25.4;
  const scale = Math.min(size.width / width, size.height / height);
  return (
    <div ref={container} className="relative h-full w-full overflow-hidden pointer-events-none">
      {sheet && scale > 0 ? (
        <div style={{ position: "absolute", width, height, left: (size.width - width * scale) / 2,
          top: (size.height - height * scale) / 2, transform: `scale(${scale})`, transformOrigin: "top left" }}>
          <AnswerSheetComposer {...sheet} thumbnail initialViewMode="preview" />
        </div>
      ) : <div className="flex h-full items-center justify-center text-xs text-ink-500">{failed ? "暂无答题卡预览" : "加载答题卡…"}</div>}
    </div>
  );
}
