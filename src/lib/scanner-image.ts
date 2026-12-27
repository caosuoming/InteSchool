import type { ScanViewport } from "./scanner-omr";

/** 读取已加载的扫描原图；不下载外部图片，也不在服务端得出成绩。 */
export function scanImageToViewport(image: HTMLImageElement): ScanViewport {
  if (!image.complete || !image.naturalWidth || !image.naturalHeight) throw new Error("扫描图像尚未加载完成");
  const scale = Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("浏览器不支持像素分析");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  return { width: pixels.width, height: pixels.height, data: pixels.data };
}
