import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { FileImage, ImagePlus, RotateCcw } from "lucide-react";
import { toast } from "@/stores/ui";
import { MathHtml } from "@/components/ui/MathHtml";
import type { AnswerSheetCoverSource } from "@/lib/answer-sheet-cover-cache";

const AnswerSheetCover = lazy(() => import("./AnswerSheetCover"));
const WebpageCover = lazy(() => import("./WebpageCover"));
const PdfCover = lazy(() => import("./PdfCover"));
const PptCover = lazy(() => import("./PptCover"));
const LessonCover = lazy(() => import("./LessonCover"));

interface ResourceCoverProps {
  title: string;
  type: string;
  coverUrl?: string;
  fileUrl?: string;
  content?: string;
  answerSheet?: AnswerSheetCoverSource;
  lessonCoursewareId?: string;
  onSave: (file?: File) => Promise<void>;
}

const imageTypes = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp"];

function isUploadedFile(url?: string): url is string {
  return Boolean(url && /^\/api\/files\/[\w-]+$/.test(url));
}

function CoverPlaceholder() {
  return <div className="flex h-full flex-col items-center justify-center gap-1 text-ink-400"><FileImage className="h-8 w-8" /><span className="text-xs">暂无首页预览</span></div>;
}

export function ResourceCover({ title, type, coverUrl, fileUrl, content, answerSheet, lessonCoursewareId, onSave }: ResourceCoverProps) {
  const [saving, setSaving] = useState(false);
  const [brokenUrl, setBrokenUrl] = useState("");
  const [visible, setVisible] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = preview.current;
    if (!node || typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "150px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const save = async (file?: File) => {
    if (file && (!imageTypes.includes(file.type) || file.size > 5 * 1024 * 1024)) {
      toast.error("请选择不超过 5 MB 的 PNG、JPEG、GIF、WebP 或 BMP 图片");
      return;
    }
    setSaving(true);
    try {
      await onSave(file);
      setBrokenUrl("");
    } catch (error) {
      toast.error("封面保存失败", error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const imageUrl = coverUrl || (type === "image" ? fileUrl : undefined);
  return (
    <div className="mb-3 space-y-1">
      <div ref={preview} className="relative aspect-video overflow-hidden rounded-md border border-ink-100 bg-mist/50" aria-label={`${title}的封面`}>
        {visible && (imageUrl && brokenUrl !== imageUrl ? (
          <img src={imageUrl} alt={`${title}的封面`} loading="lazy" className="h-full w-full object-contain"
            onError={() => setBrokenUrl(imageUrl)} />
        ) : answerSheet ? (
          <Suspense fallback={<CoverPlaceholder />}><AnswerSheetCover key={`${answerSheet.id}:${answerSheet.revisionId}`} {...answerSheet} /></Suspense>
        ) : lessonCoursewareId ? (
          <Suspense fallback={<CoverPlaceholder />}><LessonCover key={lessonCoursewareId} id={lessonCoursewareId} /></Suspense>
        ) : type === "video" && fileUrl ? (
          <video src={fileUrl} preload="metadata" muted playsInline className="pointer-events-none h-full w-full object-contain" />
        ) : type === "webpage" && isUploadedFile(fileUrl) ? (
          <Suspense fallback={<CoverPlaceholder />}><WebpageCover key={fileUrl} fileUrl={fileUrl} /></Suspense>
        ) : type === "pdf" && isUploadedFile(fileUrl) ? (
          <Suspense fallback={<CoverPlaceholder />}><PdfCover key={fileUrl} fileUrl={fileUrl} /></Suspense>
        ) : type === "ppt" && isUploadedFile(fileUrl) ? (
          <Suspense fallback={<CoverPlaceholder />}><PptCover key={fileUrl} fileUrl={fileUrl} /></Suspense>
        ) : content && (type === "text" || type === "knowledgeBlock" || type === "mathLab") ? (
          <div className="h-full overflow-hidden bg-paper p-3 text-xs leading-relaxed text-ink-700">
            {type === "knowledgeBlock" ? <MathHtml>{content}</MathHtml> : content}
          </div>
        ) : <CoverPlaceholder />)}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <input ref={input} type="file" accept={imageTypes.join(",")} hidden onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void save(file);
        }} />
        <button type="button" disabled={saving} onClick={() => input.current?.click()} className="flex items-center gap-1 text-xs text-ink-500 hover:text-gold-700 disabled:opacity-50">
          <ImagePlus className="h-3.5 w-3.5" />更换封面
        </button>
        {coverUrl && <button type="button" disabled={saving} onClick={() => void save()} className="flex items-center gap-1 text-xs text-ink-500 hover:text-gold-700 disabled:opacity-50">
          <RotateCcw className="h-3.5 w-3.5" />恢复默认
        </button>}
      </div>
    </div>
  );
}
