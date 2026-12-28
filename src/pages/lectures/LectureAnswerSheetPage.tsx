import { openPage } from "@/lib/navigation";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { AnswerSheetComposer } from "@/components/answer-sheet/AnswerSheetComposer";
import { Spinner } from "@/components/ui/Spinner";
import { lectureService } from "@/services/lecture";
import { questionService } from "@/services/question";
import { toast } from "@/stores/ui";
import type { AnswerSheetSnapshot, Lecture, LectureSection } from "@/types";
import { lectureAnswerSheetQuestions } from "@/lib/answer-sheet-structure";
import type { AnswerSheetQuestion } from "@/lib/answer-sheet";

function flattenQuestionSections(sections: LectureSection[], projectId?: string): { section: LectureSection; projectId?: string }[] {
  return sections.flatMap((section) => [
    ...(section.type === "question" ? [{ section, projectId }] : []),
    ...flattenQuestionSections(section.children || [], section.type === "chapter" && !projectId ? section.id : projectId),
  ]);
}

export default function LectureAnswerSheetPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [lecture, setLecture] = useState<Lecture | null>(null);
  const [snapshot, setSnapshot] = useState<AnswerSheetSnapshot | null>(null);
  const [initialViewMode, setInitialViewMode] = useState<"edit" | "preview">("edit");
  const [questions, setQuestions] = useState<AnswerSheetQuestion[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    const load = async () => {
      const existingLecture = await lectureService.getLecture(id);
      if (!existingLecture) {
        toast.error("讲义不存在");
        navigate("/my-resources");
        return;
      }
      const wasCreated = Boolean(existingLecture.hasAnswerSheet);
      const loadedLecture = wasCreated
        ? existingLecture
        : await lectureService.markAnswerSheetCreated(id);
      if (!loadedLecture) return;
      setInitialViewMode(wasCreated ? "preview" : "edit");

      const questionSections = flattenQuestionSections(loadedLecture.sections);
      const bankQuestions = await Promise.all(questionSections.map(({ section }) =>
        section.questionId ? questionService.getQuestion(section.questionId).catch(() => null) : Promise.resolve(null)));
      const questionsById = new Map(bankQuestions.flatMap((question) => question ? [[question.id, question] as const] : []));
      const lockedSnapshot = loadedLecture.answerSheetExportedAt || loadedLecture.answerSheetScannedAt
        ? await lectureService.getAnswerSheetSnapshot(id, loadedLecture.answerSheetRevisionId).catch(() => null)
        : null;
      if (cancelled) return;
      setLecture(loadedLecture);
      setQuestions(lockedSnapshot?.questions || lectureAnswerSheetQuestions(loadedLecture.sections, questionsById));
      setSnapshot(lockedSnapshot);
    };

    load().catch((error) => {
      if (!cancelled) {
        toast.error("加载答题卡失败", error instanceof Error ? error.message : "无法读取讲义");
      }
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [id, navigate]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner size={24} />
      </div>
    );
  }

  if (!lecture) return null;

  return (
    <AnswerSheetComposer
      title={lecture.title}
      description={`${lecture.grade} · ${lecture.schoolYear}`}
      resourceType="lecture"
      resourceId={lecture.id}
      answerSheetRevisionId={lecture.answerSheetRevisionId}
      snapshot={snapshot}
      resourceLabel="讲义"
      questions={questions}
      sourceLayoutMode={lecture.sections.some((section) => section.type === "chapter") ? "flat" : "grouped"}
      projects={lecture.sections.filter((section) => section.type === "chapter").map((section) => ({ id: section.id, name: section.title }))}
      initialSettings={lecture.answerSheetSettings}
      initialViewMode={initialViewMode}
      published={Boolean(lecture.answerSheetPublishedAt)}
      exported={Boolean(lecture.answerSheetExportedAt)}
      locked={Boolean(lecture.answerSheetExportedAt || lecture.answerSheetScannedAt)}
      lockedReason={lecture.answerSheetExportedAt && lecture.answerSheetScannedAt
        ? "答题卡已下载并已扫描，不能调整答题卡版面；请先撤销下载或撤销扫描。"
        : lecture.answerSheetScannedAt
          ? "答题卡已扫描，不能调整答题卡版面；请先撤销扫描。"
          : "答题卡已下载，不能调整答题卡版面；请先撤销下载。"}
      onRevokeDownload={async () => {
        if (!window.confirm("撤销下载后可以重新调整答题卡版面；已打印的答题卡仍按原版面识别。确定撤销吗？")) return;
        const updated = await lectureService.revokeAnswerSheetDownload(lecture.id);
        setLecture(updated);
        setSnapshot(updated.answerSheetScannedAt
          ? await lectureService.getAnswerSheetSnapshot(lecture.id, updated.answerSheetRevisionId) : null);
      }}
      onRevokeScan={async () => {
        if (!window.confirm("撤销扫描后可以重新调整答题卡版面；已扫描的答题卡仍按原版面识别。确定撤销吗？")) return;
        const updated = await lectureService.revokeAnswerSheetScan(lecture.id);
        setLecture(updated);
        setSnapshot(updated.answerSheetExportedAt
          ? await lectureService.getAnswerSheetSnapshot(lecture.id, updated.answerSheetRevisionId) : null);
      }}
      onExport={async (settings, recognition, layout) => {
        const updated = await lectureService.markAnswerSheetExported(lecture.id, settings, recognition || undefined, layout);
        setLecture(updated);
        setSnapshot(await lectureService.getAnswerSheetSnapshot(lecture.id, updated.answerSheetRevisionId));
      }}
      onPublicationChange={async (publish, settings) => {
        const updated = publish
          ? await lectureService.publishAnswerSheet(lecture.id, settings)
          : await lectureService.unpublishAnswerSheet(lecture.id);
        setLecture(updated);
      }}
      onSettingsChange={(settings) => {
        setLecture((current) => current ? { ...current, answerSheetSettings: settings } : current);
        void lectureService.markAnswerSheetCreated(lecture.id, settings).catch((error) => {
          toast.error("保存答题卡设置失败", error instanceof Error ? error.message : undefined);
        });
      }}
      onBack={() => openPage(`/lectures/${lecture.id}/preview`)}
    />
  );
}
