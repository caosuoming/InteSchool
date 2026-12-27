import { useLayoutEffect, type RefObject } from "react";
import {
  parseOfficeMetafileDisplaySize,
  type OfficeMetafileDisplaySize,
  type OfficeMetafileFormat,
} from "@/lib/office-metafile";

const MAX_RENDER_WIDTH = 2_400;
const MAX_RENDER_HEIGHT = 1_600;
const MIN_RENDER_DIMENSION = 64;
const RENDER_SCALE = 2;

export const officeMetafilePreviewClassName =
  "[&_img]:max-w-full [&_img]:h-auto [&_img]:object-contain [&_.office-metafile-fallback]:my-1 [&_.office-metafile-fallback]:inline-flex [&_.office-metafile-fallback]:rounded-md [&_.office-metafile-fallback]:border [&_.office-metafile-fallback]:border-amber-200 [&_.office-metafile-fallback]:bg-amber-50 [&_.office-metafile-fallback]:px-2 [&_.office-metafile-fallback]:py-1 [&_.office-metafile-fallback]:text-xs [&_.office-metafile-fallback]:text-amber-800";

function readDisplaySize(image: HTMLImageElement): OfficeMetafileDisplaySize | null {
  return parseOfficeMetafileDisplaySize(
    image.dataset.officeWidth,
    image.dataset.officeHeight,
  );
}

function applyDisplaySize(
  image: HTMLImageElement,
  displaySize: OfficeMetafileDisplaySize | null,
): void {
  image.style.maxWidth = "100%";
  image.style.objectFit = "contain";
  image.style.verticalAlign = "middle";
  if (displaySize) {
    image.style.width = `${displaySize.width}px`;
    image.style.height = "auto";
    image.style.aspectRatio = `${displaySize.width} / ${displaySize.height}`;
    image.style.maxHeight = "none";
    return;
  }
  image.style.width = "auto";
  image.style.height = "auto";
  image.style.maxHeight = "12rem";
}

function converterOptions(displaySize: OfficeMetafileDisplaySize | null): {
  maxWidth: number;
  maxHeight: number;
  dpiScale: number;
} {
  if (!displaySize) {
    return { maxWidth: 1_200, maxHeight: 800, dpiScale: RENDER_SCALE };
  }
  return {
    maxWidth: Math.min(
      MAX_RENDER_WIDTH,
      Math.max(
        MIN_RENDER_DIMENSION,
        Math.ceil(displaySize.width * RENDER_SCALE),
      ),
    ),
    maxHeight: Math.min(
      MAX_RENDER_HEIGHT,
      Math.max(
        MIN_RENDER_DIMENSION,
        Math.ceil(displaySize.height * RENDER_SCALE),
      ),
    ),
    dpiScale: RENDER_SCALE,
  };
}

function metafilePlaceholder(
  image: HTMLImageElement,
  message: string,
): HTMLSpanElement {
  const placeholder = document.createElement("span");
  placeholder.className = "office-metafile-fallback";
  placeholder.setAttribute("role", "img");
  placeholder.setAttribute("aria-label", image.alt || "公式预览不可用");
  placeholder.textContent = message;
  return placeholder;
}

async function convertMetafileImage(
  image: HTMLImageElement,
  format: OfficeMetafileFormat,
  signal: AbortSignal,
  objectUrls: Set<string>,
): Promise<void> {
  const displaySize = readDisplaySize(image);
  applyDisplaySize(image, displaySize);
  image.dataset.officeMetafileState = "loading";
  image.hidden = true;
  image.setAttribute("aria-busy", "true");

  try {
    const response = await fetch(image.currentSrc || image.src, {
      credentials: "same-origin",
      cache: "force-cache",
      signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const serverState = response.headers.get("x-office-metafile");
    if (response.headers.get("content-type")?.startsWith("image/png") && serverState) {
      if (signal.aborted || !image.isConnected) return;
      const objectUrl = URL.createObjectURL(await response.blob());
      objectUrls.add(objectUrl);
      image.src = objectUrl;
      image.alt = serverState === "placeholder"
        ? "该公式为 MathType 格式且无法转换，请在 Word 中转换为 Office 数学公式后重新上传"
        : image.alt;
      image.hidden = false;
      image.removeAttribute("aria-busy");
      image.removeAttribute("data-office-metafile");
      image.removeAttribute("data-office-metafile-state");
      return;
    }

    const [{ convertEmfToDataUrl, convertWmfToDataUrl }, data] =
      await Promise.all([import("emf-converter"), response.arrayBuffer()]);
    if (signal.aborted || !image.isConnected) return;

    const options = converterOptions(displaySize);
    const dataUrl =
      format === "wmf"
        ? await convertWmfToDataUrl(data, options)
        : await convertEmfToDataUrl(data, options);
    if (signal.aborted || !image.isConnected) return;
    if (!dataUrl) throw new Error("浏览器无法渲染该图元文件");

    image.src = dataUrl;
    image.hidden = false;
    image.removeAttribute("aria-busy");
    image.removeAttribute("data-office-metafile");
    image.removeAttribute("data-office-metafile-state");
    image.removeAttribute("data-office-width");
    image.removeAttribute("data-office-height");
  } catch (error) {
    if (signal.aborted || !image.isConnected) return;
    const detail = error instanceof Error ? error.message : "未知错误";
    image.replaceWith(metafilePlaceholder(image, `公式预览不可用：${detail}`));
  }
}

function convertMetafilesIn(
  root: ParentNode,
  signal: AbortSignal,
  objectUrls: Set<string>,
): void {
  const images = root.querySelectorAll<HTMLImageElement>(
    "img[data-office-metafile]",
  );
  for (const image of images) {
    if (image.dataset.officeMetafileState) continue;
    if (image.src.startsWith("blob:")) {
      image.removeAttribute("data-office-metafile");
      continue;
    }
    const format = image.dataset.officeMetafile;
    if (format === "wmf" || format === "emf") {
      void convertMetafileImage(image, format, signal, objectUrls);
    }
  }
}

export function useOfficeMetafileImages(
  rootRef: RefObject<HTMLElement | null>,
): void {
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const controller = new AbortController();
    const objectUrls = new Set<string>();
    convertMetafilesIn(root, controller.signal, objectUrls);
    const observer = new MutationObserver(() =>
      convertMetafilesIn(root, controller.signal, objectUrls),
    );
    observer.observe(root, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      controller.abort();
      for (const url of objectUrls) URL.revokeObjectURL(url);
    };
  }, [rootRef]);
}
