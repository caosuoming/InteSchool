import { useState } from "react";
import { CoursewareEmbed } from "@/components/courseware/CoursewareEmbed";
import { MathHtml } from "@/components/ui/MathHtml";
import type { QuestionDemonstration } from "@/types";

function safeUrl(value?: string): string | undefined {
  if (!value || !/^(?:https?:\/\/|\/(?!\/))/i.test(value)) return undefined;
  return value;
}

function DemonstrationPreview({ item }: { item: QuestionDemonstration }) {
  const title = item.remark || item.title;
  const url = safeUrl(item.fileUrl || (item.type === "link" ? item.content : undefined));
  const filename = item.fileName || item.title;
  if (item.type === "knowledgeBlock" || item.type === "text") return <MathHtml>{item.content}</MathHtml>;
  if (!url) return <p className="p-3 text-sm text-ink-500">素材文件暂不可用</p>;
  if (item.type === "audio") return <audio aria-label={title} controls src={url} className="w-full" />;
  if (item.type === "webpage" || item.type === "link" || /\.html?$/i.test(filename)) {
    return <iframe title={title} src={url} sandbox="allow-scripts" referrerPolicy="no-referrer" allowFullScreen className="h-full min-h-48 w-full border-0" />;
  }
  const coursewareType = /\.ggb$/i.test(filename) ? "ggb"
    : item.type === "image" || item.type === "video" || item.type === "pdf" ? item.type : "other";
  return <CoursewareEmbed courseware={{ id: item.materialId, type: "courseware", title, coursewareType, fileUrl: url, fileName: filename }} title={title} className="h-full min-h-48" />;
}

export function QuestionDemonstrations({ items }: { items: QuestionDemonstration[] }) {
  const [selected, setSelected] = useState<string>();
  const active = items.find((item) => item.materialId === selected) || items[0];
  if (!active) return null;
  return (
    <section aria-label="题目演示" className="flex h-full min-h-0 flex-col gap-2 overflow-hidden rounded border border-ink-200 bg-paper p-2">
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-xs font-medium text-ink-600">演示</span>
        {items.map((item) => (
          <button type="button" key={item.materialId} aria-pressed={item.materialId === active.materialId}
            className={`rounded border px-2 py-1 text-xs ${item.materialId === active.materialId ? "border-gold-500 bg-gold-50" : "border-ink-100"}`}
            onClick={() => setSelected(item.materialId)}>{item.remark || item.title}</button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto" key={active.materialId}><DemonstrationPreview item={active} /></div>
    </section>
  );
}
