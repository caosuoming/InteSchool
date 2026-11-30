import { useEffect, useRef, useState } from "react";
import { buildWebpageCoverDocument } from "@/lib/webpage-cover";

const WIDTH = 960;
const HEIGHT = 540;

export default function WebpageCover({ fileUrl }: { fileUrl: string }) {
  const [documentSource, setDocumentSource] = useState("");
  const [image, setImage] = useState("");
  const [failed, setFailed] = useState(false);
  const iframe = useRef<HTMLIFrameElement>(null);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    const controller = new AbortController();
    void fetch(fileUrl, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("无法读取网页");
      const markup = await response.text();
      if (!controller.signal.aborted) setDocumentSource(buildWebpageCoverDocument(markup));
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { live.current = false; controller.abort(); };
  }, [fileUrl]);

  const capture = async () => {
    const doc = iframe.current?.contentDocument;
    if (!doc?.body || !documentSource) return;
    try {
      const { default: html2canvas } = await import("html2canvas");
      await doc.fonts?.ready;
      const canvas = await html2canvas(doc.documentElement, {
        width: WIDTH, height: HEIGHT, windowWidth: WIDTH, windowHeight: HEIGHT,
        scale: 0.7, backgroundColor: "#ffffff", logging: false, imageTimeout: 1000,
      });
      if (live.current) setImage(canvas.toDataURL("image/png"));
    } catch {
      if (live.current) setFailed(true);
    }
  };

  return image ? <img src={image} alt="网页首页截图" className="h-full w-full object-contain" /> : (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden text-xs text-ink-500">
      {failed ? "暂无网页首页截图，请手动更换封面" : "正在生成网页首页截图…"}
      {documentSource && !failed && <iframe ref={iframe} title="静态网页截图" sandbox="allow-same-origin" srcDoc={documentSource}
        tabIndex={-1} aria-hidden="true" onLoad={() => void capture()}
        style={{ position: "absolute", left: 0, top: 0, width: WIDTH, height: HEIGHT, opacity: 0, pointerEvents: "none", border: 0 }} />}
    </div>
  );
}
