import { useEffect, useRef, useState } from "react";
import { FileImage } from "lucide-react";
import { MathHtml } from "@/components/ui/MathHtml";
import type { PptSlideImportElement } from "@/types";

type Cover = { image: string } | { elements: PptSlideImportElement[]; content: string };

export default function PptCover({ fileUrl }: { fileUrl: string }) {
  const [cover, setCover] = useState<Cover>();
  const [failed, setFailed] = useState(false);
  const [scale, setScale] = useState(0);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const measure = () => setScale(Math.min(node.clientWidth / 960, node.clientHeight / 540));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [cover]);

  useEffect(() => {
    const controller = new AbortController();
    const urls: string[] = [];
    const imageUrl = (data: Uint8Array, type: string) => {
      if (controller.signal.aborted) return undefined;
      const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type }));
      urls.push(url);
      return url;
    };
    void (async () => {
      const response = await fetch(fileUrl, { signal: controller.signal });
      if (!response.ok) throw new Error("无法读取课件");
      const data = await response.arrayBuffer();
      const { default: JSZip } = await import("jszip");
      const zip = await JSZip.loadAsync(data);
      const thumbnail = zip.file(/^docProps\/thumbnail\.(?:jpeg|jpg|png)$/i)[0];
      if (thumbnail) {
        const image = imageUrl(await thumbnail.async("uint8array"), thumbnail.name.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg");
        if (image) setCover({ image });
        return;
      }
      const { extractPptxSlideOutlines } = await import("@/lib/pptx");
      const [first] = await extractPptxSlideOutlines(data, {
        maxSlides: 1,
        imageUrl: (_number, _relationship, image) => image && imageUrl(image.data, image.contentType),
      });
      if (!first) throw new Error("课件没有可预览页面");
      if (!controller.signal.aborted) setCover({ elements: first.elements || [], content: first.content });
    })().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => {
      controller.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [fileUrl]);

  if (cover && "image" in cover) return <img src={cover.image} alt="课件首页" className="h-full w-full object-contain" />;
  return (
    <div ref={container} className="relative flex h-full w-full items-center justify-center overflow-hidden">
      {cover && "elements" in cover && scale > 0 ? (
        <div aria-label="课件首页" className="absolute overflow-hidden bg-white text-black" style={{
          width: 960, height: 540, left: "50%", top: "50%",
          transform: `translate(-50%, -50%) scale(${scale})`,
        }}>
          {cover.elements.length ? cover.elements.map((element, index) => (
            <div key={index} className="absolute overflow-hidden" style={{
              left: `${element.x}%`, top: `${element.y}%`, width: `${element.width}%`, height: `${element.height}%`,
            }}>
              {element.kind === "image" ? <img src={element.src} alt={element.alt || ""} className="h-full w-full object-contain" />
                : <div className="h-full whitespace-pre-wrap" style={{
                  fontSize: element.fontSize || 24, fontFamily: element.fontFamily,
                  fontWeight: element.fontWeight, fontStyle: element.fontStyle, textDecoration: element.textDecoration,
                  color: element.color, backgroundColor: element.backgroundColor, textAlign: element.textAlign,
                  padding: element.padding,
                }}><MathHtml>{element.content}</MathHtml></div>}
            </div>
          )) : <div className="p-10 whitespace-pre-wrap text-3xl"><MathHtml>{cover.content}</MathHtml></div>}
        </div>
      ) : <div className="flex flex-col items-center gap-1 text-xs text-ink-400"><FileImage className="h-8 w-8" />{failed ? "暂无首页预览" : "加载课件首页…"}</div>}
    </div>
  );
}
