import { createCanvas, Image, ImageData, type Canvas } from "@napi-rs/canvas";
import { convertEmfToDataUrl, convertWmfToDataUrl } from "emf-converter";

const PNG_PREFIX = "data:image/png;base64,";
const MAX_METAFILE_BYTES = 16 * 1024 * 1024;

export interface OfficeMetafilePreview {
  data: Buffer;
  converted: boolean;
  fileName: string;
}

type ImageWithCleanup = Image & { close: () => void };
type CanvasContext = ReturnType<Canvas["getContext"]>;

class ServerCanvas {
  readonly width: number;
  readonly height: number;
  private readonly canvas: Canvas;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.canvas = createCanvas(width, height);
  }

  getContext(type: "2d"): CanvasContext {
    return this.canvas.getContext(type);
  }

  async convertToBlob(): Promise<Blob> {
    return new Blob([new Uint8Array(this.canvas.toBuffer("image/png"))], { type: "image/png" });
  }
}

class ServerFileReader {
  result: string | null = null;
  error: Error | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  readAsDataURL(blob: Blob): void {
    void blob.arrayBuffer().then((buffer) => {
      this.result = `data:${blob.type || "application/octet-stream"};base64,${Buffer.from(buffer).toString("base64")}`;
      this.onload?.();
    }, (error: unknown) => {
      this.error = error instanceof Error ? error : new Error("读取图片失败");
      this.onerror?.();
    });
  }
}

/** emf-converter 使用浏览器 Canvas 接口；在服务端以原生 Skia Canvas 提供同一接口。 */
function installCanvasGlobals(): void {
  Object.assign(globalThis, {
    OffscreenCanvas: ServerCanvas,
    ImageData,
    FileReader: ServerFileReader,
    createImageBitmap: async (blob: Blob): Promise<ImageWithCleanup> => {
      const image = new Image() as ImageWithCleanup;
      image.src = new Uint8Array(await blob.arrayBuffer());
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = (error) => reject(error);
      });
      image.close = () => undefined;
      return image;
    },
  });
}

function decodedPng(dataUrl: string | null): Buffer | null {
  if (!dataUrl?.startsWith(PNG_PREFIX)) return null;
  const data = Buffer.from(dataUrl.slice(PNG_PREFIX.length), "base64");
  return data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ? data
    : null;
}

/** 转换失败也返回浏览器可解码的图片，绝不把 WMF/EMF 原样交给 Chrome。 */
export function officeMetafileFailurePng(): Buffer {
  const canvas = createCanvas(760, 132);
  const context = canvas.getContext("2d");
  context.fillStyle = "#fffbeb";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = "#f59e0b";
  context.lineWidth = 3;
  context.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
  context.fillStyle = "#92400e";
  context.font = "26px \"Noto Sans CJK SC\", \"Microsoft YaHei\", sans-serif";
  context.fillText("该公式为 MathType 格式且无法转换", 28, 54);
  context.font = "20px \"Noto Sans CJK SC\", \"Microsoft YaHei\", sans-serif";
  context.fillText("请在 Word 中转换为 Office 数学公式后重新上传", 28, 96);
  return canvas.toBuffer("image/png");
}

export async function renderOfficeMetafilePreview(
  input: Buffer,
  format: "wmf" | "emf",
  sourceFileName: string,
): Promise<OfficeMetafilePreview> {
  const fileName = sourceFileName.replace(/\.(?:wmf|emf)$/i, "") + ".png";
  if (input.length === 0 || input.length > MAX_METAFILE_BYTES) {
    return { data: officeMetafileFailurePng(), converted: false, fileName };
  }
  installCanvasGlobals();
  try {
    const bytes = new Uint8Array(input.byteLength);
    bytes.set(input);
    const converter = format === "wmf" ? convertWmfToDataUrl : convertEmfToDataUrl;
    const dataUrl = await converter(bytes.buffer, {
      maxWidth: 2_400,
      maxHeight: 1_600,
      maxCanvasDimension: 4_096,
      maxRecords: 200_000,
      dpiScale: 2,
      fontFamilyMap: { "cambria math": "DejaVu Serif", symbol: "DejaVu Sans" },
    });
    const data = decodedPng(dataUrl);
    if (data) return { data, converted: true, fileName };
  } catch {
    // 统一使用明确占位图；此处不泄漏文件路径或原生转换器错误。
  }
  return { data: officeMetafileFailurePng(), converted: false, fileName };
}
