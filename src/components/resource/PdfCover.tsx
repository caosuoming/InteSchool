import { useEffect, useState } from "react";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

export default function PdfCover({ fileUrl }: { fileUrl: string }) {
  const [image, setImage] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let destroy: (() => Promise<void>) | undefined;
    void (async () => {
      const pdfjs = await import("pdfjs-dist");
      if (!active) return;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      const task = pdfjs.getDocument({ url: fileUrl, isEvalSupported: false } as { url: string; isEvalSupported: boolean });
      destroy = () => task.destroy();
      const document = await task.promise;
      if (!active) return;
      const page = await document.getPage(1);
      if (!active) return;
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(640 / base.width, 480 / base.height) });
      const canvas = window.document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("无法创建 PDF 封面");
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      if (active) setImage(canvas.toDataURL("image/png"));
    })().catch((error) => { if (active) { console.warn("PDF cover failed", error); setFailed(true); } });
    return () => { active = false; void destroy?.().catch(() => {}); };
  }, [fileUrl]);
  return image ? <img src={image} alt="PDF 首页" className="h-full w-full object-contain" />
    : <div className="flex h-full items-center justify-center text-xs text-ink-500">{failed ? "暂无 PDF 首页预览" : "加载 PDF 首页…"}</div>;
}
