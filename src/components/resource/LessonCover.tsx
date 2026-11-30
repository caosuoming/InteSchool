import { useEffect, useState } from "react";
import { lessonCoursewareService } from "@/services/lessonCourseware";
import { LessonSlideCanvas } from "@/components/lessons/LessonSlideCanvas";
import { LessonSlideContent } from "@/components/lessons/LessonSlideContent";
import type { LessonSlide } from "@/types";
import PdfCover from "./PdfCover";
import PptCover from "./PptCover";

export default function LessonCover({ id }: { id: string }) {
  const [slide, setSlide] = useState<LessonSlide>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void lessonCoursewareService.getCourseware(id).then((lesson) => {
      if (!active) return;
      if (lesson?.slides[0]) setSlide(lesson.slides[0]);
      else setFailed(true);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [id]);
  if (!slide) return <div className="flex h-full items-center justify-center text-xs text-ink-400">{failed ? "暂无课件首页" : "加载课件首页…"}</div>;
  if (slide.type === "courseware" && slide.fileUrl) {
    if (slide.coursewareType === "pdf") return <PdfCover fileUrl={slide.fileUrl} />;
    if (slide.coursewareType === "ppt") return <PptCover fileUrl={slide.fileUrl} />;
    if (slide.coursewareType === "image") return <img src={slide.fileUrl} alt={slide.title} className="h-full w-full object-contain" />;
    if (slide.coursewareType === "video") return <video src={slide.fileUrl} preload="metadata" muted playsInline className="h-full w-full object-contain" />;
  }
  return (
    <div className="h-full w-full pointer-events-none" aria-label="课件首页">
      <LessonSlideCanvas elements={slide.elements?.filter((element) => element.kind === "text" || element.kind === "image")}
        referenceSize={{ width: 960, height: 540 }} disableAnimations showAnimationOrder={false}
        className="h-full w-full rounded-none shadow-none" canvasStyle={{ backgroundColor: slide.backgroundColor || "#ffffff" }}>
        <LessonSlideContent slide={slide} questionVisibility={{ options: true }} />
      </LessonSlideCanvas>
    </div>
  );
}
