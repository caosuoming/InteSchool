import { MathHtml } from "@/components/ui/MathHtml";
import { alignGeographyQuestionAnswer } from "@/lib/geography-paper-layout";
import { cn } from "@/lib/utils";
import type { Question } from "@/types";
import { QuestionSupplementaryDetails } from "@/components/question/QuestionSupplementaryDetails";

type QuestionExpandedDetailsProps = {
  question: Pick<Question, "id" | "answer" | "analysis" | "summary" | "board" | "boardImages" | "links" | "explanationVideo" | "listeningAudios">
    & Partial<Pick<Question, "stem" | "type" | "subject" | "referenceTranslation">>;
  wideLayout?: boolean;
};

export function QuestionExpandedDetails({
  question,
  wideLayout = false,
}: QuestionExpandedDetailsProps) {  const contentClassName = wideLayout ? "text-base" : "text-sm";
  const displayAnswer = alignGeographyQuestionAnswer(question.stem || "", question.answer, question.type || "", question.subject);
  const displayAnalysis = alignGeographyQuestionAnswer(question.stem || "", question.analysis, question.type || "", question.subject);

  return (
    <div className="space-y-3 mb-3 animate-fade-in">
      <div className="flex items-center gap-2 text-xs text-ink-500">
        <span className="font-medium">题目唯一 ID</span>
        <code className="rounded bg-mist px-2 py-1 font-mono text-ink-700">{question.id}</code>
      </div>
      <div>
        <div className="text-xs font-medium text-ink-500 mb-1">答案</div>
        <div
          className={cn(
            "p-2.5 rounded-md bg-emerald-50/40 border border-emerald-200 text-emerald-900 font-medium whitespace-pre-wrap",
            contentClassName,
          )}
        >
          <MathHtml className="question-answer-content">{displayAnswer}</MathHtml>
        </div>
      </div>

      <div>
        <div className="text-xs font-medium text-ink-500 mb-1">解析</div>
        <div
          className={cn(
            "p-2.5 rounded-md bg-gold-50/30 border border-gold-200 text-ink-900 leading-relaxed whitespace-pre-wrap",
            contentClassName,
          )}
        >
          <MathHtml>{displayAnalysis}</MathHtml>
        </div>
      </div>

      {question.summary && (
        <div>
          <div className="text-xs font-medium text-ink-500 mb-1">总结</div>
          <div
            className={cn(
              "p-2.5 rounded-md bg-amber-50/40 border border-amber-200 text-amber-900 leading-relaxed whitespace-pre-wrap",
              contentClassName,
            )}
          >
            <MathHtml>{question.summary}</MathHtml>
          </div>
        </div>
      )}

      {question.referenceTranslation && (
        <div>
          <div className="text-xs font-medium text-ink-500 mb-1">参考译文</div>
          <div
            className={cn(
              "p-2.5 rounded-md bg-violet-50/40 border border-violet-200 text-violet-900 leading-relaxed whitespace-pre-wrap",
              contentClassName,
            )}
          >
            <MathHtml>{question.referenceTranslation}</MathHtml>
          </div>
        </div>
      )}

      <QuestionSupplementaryDetails
        board={question.board}
        boardImages={question.boardImages}
        links={question.links}
        explanationVideo={question.explanationVideo}
        listeningAudios={question.listeningAudios}
      />
    </div>
  );
}
