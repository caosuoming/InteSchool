import { useEffect, useRef, useState } from "react";
import { buildWebpageCoverDocument, hasWebpageScripts, readWebpageCoverSnapshot } from "@/lib/webpage-cover";

const WIDTH = 960;
const HEIGHT = 540;

export default function WebpageCover({ fileUrl }: { fileUrl: string }) {
  const [documentSource, setDocumentSource] = useState("");
  const [dynamicSource, setDynamicSource] = useState("");
  const [image, setImage] = useState("");
  const [failed, setFailed] = useState(false);
  const iframe = useRef<HTMLIFrameElement>(null);
  const dynamicIframe = useRef<HTMLIFrameElement>(null);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let initialMarkup = "";
    const accept = (event: MessageEvent) => {
      if (event.source !== dynamicIframe.current?.contentWindow || event.origin !== "null") return;
      const markup = readWebpageCoverSnapshot(event.data);
      if (markup === undefined) return;
      clearTimeout(timer);
      setDynamicSource("");
      setDocumentSource(buildWebpageCoverDocument(markup));
    };
    window.addEventListener("message", accept);
    void fetch(fileUrl, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("无法读取网页");
      initialMarkup = await response.text();
      if (controller.signal.aborted) return;
      if (hasWebpageScripts(initialMarkup)) {
        setDynamicSource(`${fileUrl}/cover-document`);
        timer = setTimeout(() => {
          setDynamicSource("");
          setDocumentSource(buildWebpageCoverDocument(initialMarkup));
        }, 2200);
      } else {
        setDocumentSource(buildWebpageCoverDocument(initialMarkup));
      }
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => {
      live.current = false;
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener("message", accept);
    };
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

  const hiddenFrameStyle = { position: "absolute" as const, left: 0, top: 0, width: WIDTH, height: HEIGHT, opacity: 0, pointerEvents: "none" as const, border: 0 };
  return image ? <img src={image} alt="网页首页截图" className="h-full w-full object-contain" /> : (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden text-xs text-ink-500">
      {failed ? "暂无网页首页截图，请手动更换封面" : "正在生成网页首页截图…"}
      {dynamicSource && <iframe ref={dynamicIframe} title="动态网页截图" sandbox="allow-scripts" src={dynamicSource}
        referrerPolicy="no-referrer" tabIndex={-1} aria-hidden="true" style={hiddenFrameStyle} />}
      {documentSource && !failed && <iframe ref={iframe} title="静态网页截图" sandbox="allow-same-origin" srcDoc={documentSource}
        tabIndex={-1} aria-hidden="true" onLoad={() => void capture()} style={hiddenFrameStyle} />}
    </div>
  );
}
