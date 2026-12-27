import { useEffect, useMemo, useRef, useState } from "react";
import type { ScannerGradingQuestion } from "@/lib/scanner-grading";
import { scanImageToViewport } from "@/lib/scanner-image";
import { recognizePlatformChoiceDrafts, type RecognizedChoiceDraft } from "@/lib/scanner-platform-recognition";
import type { AnswerSheetScanRegion } from "@/types/scanner";
import { Button } from "@/components/ui/Button";

interface Props {
  fileId: string;
  questions: readonly ScannerGradingQuestion[];
  regions: readonly AnswerSheetScanRegion[];
  onAdopt: (questionId: string, candidate: string) => void;
}

/** 原图加载后按快照读取候选；仅显示草稿，不调用评分/保存接口。 */
export function ScannerChoiceSnapshotDrafts({ fileId, questions, regions, onAdopt }: Props) {
  const imageRef = useRef<HTMLImageElement>(null);
  const [drafts, setDrafts] = useState<RecognizedChoiceDraft[]>([]);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const questionRegions = useMemo(() => regions.filter((region) => region.type === "choice" && region.page === 0
    && questions.some((question) => question.id === region.questionId)), [questions, regions]);
  const incomplete = questions.filter((question) => question.kind === "choice"
    && !questionRegions.some((region) => region.questionId === question.id));

  useEffect(() => {
    if (!ready) return;
    const image = imageRef.current;
    if (!image) return;
    try {
      setDrafts(recognizePlatformChoiceDrafts(scanImageToViewport(image), { regions: questionRegions }));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "图像无法分析，请人工录入选项");
    }
  }, [ready, questionRegions]);

  return <section className="space-y-2 rounded-md border border-sky-200 bg-sky-50/60 p-3" aria-label="选择题自动识别草稿">
    <h4 className="text-sm font-semibold">选择题填涂识别草稿</h4>
    <p className="text-xs text-ink-600">已按扫描件的历史快照定位。请逐题对照原图，点击“人工核对后采用”后才填入复核项；不会自动保存或写入成绩。</p>
    <img ref={imageRef} src={`/api/files/${encodeURIComponent(fileId)}`} alt="用于核对选择题填涂的扫描原图"
      className="max-h-80 w-auto max-w-full border border-ink-100 object-contain" onLoad={() => setReady(true)}
      onError={() => setError("扫描原图加载失败，请人工录入选项")} />
    {!ready && !error && <p className="text-xs">加载原图并读取快照填涂位置…</p>}
    {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    {incomplete.length > 0 && <p className="text-xs text-amber-700">第 {incomplete.map((question) => question.number).join("、")} 题在当前扫描页的位置尚无快照记录，请人工转录。</p>}
    {drafts.map((draft) => {
      const question = questions.find((item) => item.id === draft.questionId);
      if (!question) return null;
      return <div key={draft.questionId} className="space-y-1 rounded border border-ink-100 bg-paper p-2 text-xs" data-testid={`choice-draft-${question.number}`}>
        <p>第 {question.number} 题：{draft.candidate ? <strong className="text-base text-teal-800">候选 {draft.candidate}</strong> : <span className="text-amber-700">待人工确认</span>}</p>
        <p className="text-ink-600">{draft.reason}</p>
        {draft.inkRatios.length > 0 && <p className="text-ink-500">选项墨迹比例：{draft.inkRatios.map((ratio, index) => `${String.fromCharCode(65 + index)} ${Math.round(ratio * 100)}%`).join("，")}</p>}
        {draft.candidate && <Button size="sm" variant="outline" onClick={() => onAdopt(draft.questionId, draft.candidate!)}>第 {question.number} 题人工核对后采用</Button>}
      </div>;
    })}
  </section>;
}
