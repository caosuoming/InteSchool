import { openPage } from "@/lib/navigation";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { AnswerSheetComposer } from "@/components/answer-sheet/AnswerSheetComposer";
import { getProjectSections } from "./project-sections";
import { getQuestionTypeSections } from "./question-type-sections";
import { Spinner } from "@/components/ui/Spinner";
import { examPaperService } from "@/services/examPaper";
import { toast } from "@/stores/ui";
import type { AnswerSheetSnapshot, ExamPaper } from "@/types";

export default function ExamPaperAnswerSheetPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [paper, setPaper] = useState<ExamPaper | null>(null);
  const [snapshot, setSnapshot] = useState<AnswerSheetSnapshot | null>(null);
  const [initialViewMode, setInitialViewMode] = useState<"edit" | "preview">("edit");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    const load = async () => {
      const existingPaper = await examPaperService.getPaper(id);
      if (!existingPaper) {
        toast.error("试卷不存在");
        navigate("/my-resources");
        return;
      }
      const wasCreated = Boolean(existingPaper.hasAnswerSheet);
      const loadedPaper = wasCreated
        ? existingPaper
        : await examPaperService.markAnswerSheetCreated(id);
      if (cancelled || !loadedPaper) return;
      const lockedSnapshot = loadedPaper.answerSheetExportedAt || loadedPaper.answerSheetScannedAt
        ? await examPaperService.getAnswerSheetSnapshot(id, loadedPaper.answerSheetRevisionId).catch(() => null)
        : null;
      if (cancelled) return;
      setInitialViewMode(wasCreated ? "preview" : "edit");
      setPaper(loadedPaper);
      setSnapshot(lockedSnapshot);
    };

    load().catch((error) => {
      if (!cancelled) {
        toast.error("加载答题卡失败", error instanceof Error ? error.message : "无法读取试卷");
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

  if (!paper) return null;

  const originalLabels = new Map(paper.contentBlocks?.filter((block) => block.type === "question" && block.examPaperQuestionId)
    .map((block) => [block.examPaperQuestionId!, block.customLabel]));
  const orderedQuestions = paper.layoutMode === "flat"
    ? getProjectSections(paper.questions, paper.projects || []).flatMap((section) => section.questions)
    : getQuestionTypeSections(paper.questions, {}, paper.questionTypeOrder).flatMap((section) => section.questions);
  const answerQuestions = orderedQuestions.map((question) => ({
    ...question,
    label: originalLabels.get(question.id),
  }));

  return (
    <AnswerSheetComposer
      title={paper.title}
      description={`${paper.grade} · ${paper.schoolYear} · ${paper.duration}分钟`}
      resourceType="exam-paper"
      resourceId={paper.id}
      answerSheetRevisionId={paper.answerSheetRevisionId}
      snapshot={snapshot}
      resourceLabel="试卷"
      questions={answerQuestions}
      sourceLayoutMode={paper.layoutMode}
      questionTypeLabels={paper.questionTypeLabels}
      projects={paper.projects}
      totalScore={paper.totalScore}
      initialSettings={paper.answerSheetSettings}
      initialViewMode={initialViewMode}
      published={Boolean(paper.answerSheetPublishedAt)}
      exported={Boolean(paper.answerSheetExportedAt)}
      locked={Boolean(paper.answerSheetExportedAt || paper.answerSheetScannedAt)}
      lockedReason={paper.answerSheetExportedAt && paper.answerSheetScannedAt
        ? "答题卡已下载并已扫描，不能调整答题卡版面；请先撤销下载或撤销扫描。"
        : paper.answerSheetScannedAt
          ? "答题卡已扫描，不能调整答题卡版面；请先撤销扫描。"
          : "答题卡已下载，不能调整答题卡版面；请先撤销下载。"}
      onRevokeDownload={async () => {
        if (!window.confirm("撤销下载后可以重新调整答题卡版面；已打印的答题卡仍按原版面识别。确定撤销吗？")) return;
        const updated = await examPaperService.revokeAnswerSheetDownload(paper.id);
        setPaper(updated);
        setSnapshot(updated.answerSheetScannedAt
          ? await examPaperService.getAnswerSheetSnapshot(paper.id, updated.answerSheetRevisionId) : null);
      }}
      onRevokeScan={async () => {
        if (!window.confirm("撤销扫描后可以重新调整答题卡版面；已扫描的答题卡仍按原版面识别。确定撤销吗？")) return;
        const updated = await examPaperService.revokeAnswerSheetScan(paper.id);
        setPaper(updated);
        setSnapshot(updated.answerSheetExportedAt
          ? await examPaperService.getAnswerSheetSnapshot(paper.id, updated.answerSheetRevisionId) : null);
      }}
      onExport={async (settings, recognition, layout) => {
        const updated = await examPaperService.markAnswerSheetExported(paper.id, settings, recognition || undefined, layout);
        setPaper(updated);
        setSnapshot(await examPaperService.getAnswerSheetSnapshot(paper.id, updated.answerSheetRevisionId));
      }}
      onInvalidate={async () => {
        if (!window.confirm("作废当前答题卡？需要重新制作并下载或打印。")) return;
        try {
          await examPaperService.invalidateAnswerSheet(paper.id);
          toast.success("答题卡已作废");
          navigate(`/exam-papers/${paper.id}/preview`);
        } catch (error) {
          toast.error("答题卡作废失败", error instanceof Error ? error.message : undefined);
        }
      }}
      onPublicationChange={async (publish, settings) => {
        const updated = publish
          ? await examPaperService.publishAnswerSheet(paper.id, settings)
          : await examPaperService.unpublishAnswerSheet(paper.id);
        setPaper(updated);
      }}
      onSettingsChange={(settings) => {
        setPaper((current) => current ? { ...current, answerSheetSettings: settings } : current);
        void examPaperService.markAnswerSheetCreated(paper.id, settings).catch((error) => {
          toast.error("保存答题卡设置失败", error instanceof Error ? error.message : undefined);
        });
      }}
      onBack={() => openPage(`/exam-papers/${paper.id}/preview`)}
    />
  );
}
