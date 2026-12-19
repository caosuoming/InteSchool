import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { readAnswerSheetQr } from "@/lib/scanner-qr";
import { matchPublishedSheet, matchScannedStudent, hashImageContent } from "@/lib/scanner-match";
import { assertScanBatchSize, validateScanImages } from "@/lib/scanner-import";
import { readNumberGrid, type ScanViewport } from "@/lib/scanner-omr";
import { scannerService, type PublishedScannerSheet, type ScannerPageRecord } from "@/services/scanner";
import type { Student } from "@/types";

interface Props {
  schoolId: string;
  sheets: PublishedScannerSheet[];
  students: Student[];
  deviceId: string;
  duplex: boolean;
  disabled: boolean;
  canUpload: boolean;
  onSaved: (record: ScannerPageRecord) => void;
  onBusy: (busy: boolean) => void;
}

interface DirectoryWindow extends Window {
  showDirectoryPicker?: (options: { id: string; mode: "readwrite" }) => Promise<FileSystemDirectoryHandle>;
}

interface PendingImage {
  image: Blob;
  name: string;
  qr: string | null;
  sheet?: PublishedScannerSheet;
  hash?: string;
  studentId?: string | null;
  error?: string;
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

async function imageToViewport(blob: Blob): Promise<ScanViewport | null> {
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    return { width: pixels.width, height: pixels.height, data: pixels.data };
  } finally {
    bitmap.close();
  }
}

export default function ScannerBatchPanel({ schoolId, sheets, students, deviceId, duplex, disabled, canUpload, onSaved, onBusy }: Props) {
  const [directory, setDirectory] = useState<FileSystemDirectoryHandle | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [pending, setPending] = useState<PendingImage[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [duplicateName, setDuplicateName] = useState("");
  const [duplicateExisting, setDuplicateExisting] = useState<ScannerPageRecord | undefined>();
  const duplicateResolver = useRef<((continueUpload: boolean) => void) | null>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const running = useRef(false);

  useEffect(() => () => {
    duplicateResolver.current?.(false);
    duplicateResolver.current = null;
  }, []);

  const pickDirectory = async () => {
    try {
      const picker = (window as DirectoryWindow).showDirectoryPicker;
      if (!picker) throw new Error("当前浏览器不支持直接保存到本地文件夹，请使用 Chrome 或 Edge。");
      setDirectory(await picker.call(window, { id: "inteschool-scan-output", mode: "readwrite" }));
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === "AbortError")) {
        setMessage(cause instanceof Error ? cause.message : "无法选择文件夹");
      }
    }
  };

  const resolveDuplicate = (continueUpload: boolean) => {
    duplicateResolver.current?.(continueUpload);
    duplicateResolver.current = null;
    setDuplicateName("");
    setDuplicateExisting(undefined);
  };

  /**
   * Locate the printed student-number grid and decode the filled number.
   * The page layout is printed by AnswerSheetComposer; these normalized
   * margins are a best-effort start and always need teacher confirmation.
   */
  const identifyNumber = async (image: Blob): Promise<{ digits: string; confidence: number } | null> => {
    try {
      const viewport = await imageToViewport(image);
      if (!viewport) return null;
      const digits = 8;
      const candidate = readNumberGrid(viewport, { x: 0.46, y: 0.05, width: 0.18, height: 0.13 }, digits);
      return candidate.digits ? { digits: candidate.digits, confidence: candidate.confidence } : null;
    } catch { return null; }
  };

  const process = async (items: PendingImage[]) => {
    const previous = await scannerService.listPages(schoolId);
    const known = new Map(previous.filter((record) => record.contentHash).map((record) => [record.contentHash as string, record]));
    const failed: PendingImage[] = [];
    let saved = 0;
    let skipped = 0;
    for (const item of items) {
      const sheet = item.sheet || matchPublishedSheet(item.qr, sheets);
      if (!sheet) {
        failed.push({ ...item, error: "二维码未匹配当前发布的试卷，请人工指定试卷或重新扫描。" });
        continue;
      }
      try {
        const hash = item.hash || await hashImageContent(item.image);
        const existing = known.get(hash);
        if (existing) {
          const continueUpload = await new Promise<boolean>((resolve) => {
            duplicateResolver.current = resolve;
            setDuplicateName(item.name);
            setDuplicateExisting(existing);
          });
          if (!continueUpload) { skipped++; continue; }
        }
        let identity = item.studentId;
        if (identity === undefined) {
          const number = await identifyNumber(item.image);
          identity = matchScannedStudent(number?.digits, students)?.id || null;
        }
        const record = await scannerService.uploadPage(item.image, schoolId, sheet, item.qr, identity);
        known.set(hash, record);
        onSaved(record);
        saved++;
      } catch (cause) {
        failed.push({ ...item, error: cause instanceof Error ? cause.message : "上传失败" });
      }
    }
    setPending(failed);
    setMessage(`已上传 ${saved} 张，跳过重复 ${skipped} 张，异常 ${failed.length} 张。`);
  };

  const run = async (mode: "scan" | "upload" | "retry") => {
    if (running.current || disabled || !canUpload) return;
    running.current = true;
    setBusy(true);
    onBusy(true);
    setMessage("");
    try {
      if (mode === "retry") { await process(pending); return; }
      if (mode === "scan" && !directory) throw new Error("请先选择扫描图片保存位置");
      if (mode === "upload" && !files.length) throw new Error("请先选择本地文件夹");
      const images = mode === "scan"
        ? await scannerService.scan(deviceId, duplex)
        : await validateScanImages(files);
      assertScanBatchSize(images);
      const items: PendingImage[] = [];
      for (const image of images) {
        const name = image instanceof File ? image.name : `scan-${crypto.randomUUID()}.${image.type === "image/jpeg" ? "jpg" : "png"}`;
        let qr: string | null = null;
        try { qr = await readAnswerSheetQr(image); } catch { /* unreadable code stays in the exception list */ }
        items.push({ image, name, qr, sheet: matchPublishedSheet(qr, sheets) });
      }
      if (mode === "scan") {
        for (const item of items) {
          const handle = await directory!.getFileHandle(item.name, { create: true });
          const writer = await handle.createWritable();
          try { await writer.write(item.image); await writer.close(); }
          catch (cause) { await writer.abort().catch(() => undefined); throw cause; }
        }
      }
      const combined = [...pending, ...items];
      setPending(combined);
      if (mode === "upload") setFiles([]);
      await process(combined);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "批量处理失败");
    } finally {
      running.current = false;
      setBusy(false);
      onBusy(false);
    }
  };

  const setPendingSheet = (index: number, sheet?: PublishedScannerSheet) => {
    setPending((current) => current.map((entry, i) => i === index ? { ...entry, sheet, error: undefined } : entry));
  };

  const pendingKey = useMemo(() => pending.length, [pending]);

  return <section className="space-y-4 rounded-xl border border-ink-100 bg-paper p-5" aria-label="批量扫描与上传">
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="space-y-3">
        <Button onClick={() => void run("scan")} disabled={disabled || busy || !canUpload || !deviceId || !directory}
          loading={busy && !files.length} className="w-full">扫描</Button>
        <p className="text-xs text-ink-500">使用本机扫描仪采集，并自动保存到下方本地文件夹，随后上传至平台图片池。</p>
        <Button variant="outline" size="sm" disabled={busy || disabled} onClick={() => void pickDirectory()}>
          {directory ? `扫描保存位置：${directory.name}` : "选择扫描保存位置"}
        </Button>
        {directory && <Button variant="outline" size="sm" disabled={disabled} onClick={() => setDirectory(null)}>清除保存位置</Button>}
      </div>
      <div className="space-y-3">
        <Button onClick={() => void run("upload")} disabled={disabled || busy || !canUpload || !files.length} className="w-full">上传</Button>
        <p className="text-xs text-ink-500">选择本地文件夹，将其中的 PNG/JPEG 图片按二维码与学号上传至平台图片池。</p>
        <input ref={folderInput} type="file" multiple {...{ webkitdirectory: "" }} hidden onChange={(event) => {
          setFiles(Array.from(event.currentTarget.files || []).filter((file) => /\.(png|jpe?g)$/i.test(file.name)));
          event.currentTarget.value = "";
        }} />
        <Button variant="outline" size="sm" disabled={busy || disabled} onClick={() => folderInput.current?.click()}>
          {files.length ? `本地文件夹：${files.length} 张图片` : "选择本地文件夹"}
        </Button>
      </div>
    </div>
    {duplicateName && <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
      <p>图片「{duplicateName}」已上传过{duplicateExisting ? `（${duplicateExisting.sheetType === "paper" ? "试卷" : "讲义"} ${duplicateExisting.sheetId}）` : ""}，请选择处理方式：</p>
      <div className="flex gap-2">
        <Button onClick={() => resolveDuplicate(false)}>跳过重复图片</Button>
        <Button variant="outline" onClick={() => resolveDuplicate(true)}>继续上传</Button>
      </div>
    </div>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {pendingKey > 0 && <div className="space-y-2">
      <h3 className="font-medium">待处理图片（{pending.length}）</h3>
      <p className="text-xs text-ink-500">无法识别二维码或学号的图片保留在此处，不匹配任何学生；可人工指定试卷后重试上传。</p>
      {pending.map((item, index) => <div key={`${item.name}-${index}`} className="space-y-1 rounded border border-ink-100 p-2 text-sm">
        <p>{item.name} · {item.error || "待上传"}</p>
        {!item.sheet && sheets.length > 0 && <select aria-label={`指定试卷 ${item.name}`} value="" disabled={busy}
          onChange={(event) => setPendingSheet(index, sheets.find((candidate) =>
            `${candidate.type}:${candidate.id}` === event.target.value))}>
          <option value="">请选择试卷</option>
          {sheets.map((sheet) => <option key={`${sheet.type}:${sheet.id}`} value={`${sheet.type}:${sheet.id}`}>{sheet.title}</option>)}
        </select>}
        <Button size="sm" variant="outline" disabled={busy} onClick={() => downloadBlob(item.image, item.name)}>下载原图</Button>
      </div>)}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={busy || disabled || !canUpload} onClick={() => void run("retry")}>重试待处理图片</Button>
        <Button size="sm" variant="outline" disabled={busy || disabled} onClick={() => {
          if (window.confirm("确定清空所有尚未上传的图片？")) setPending([]);
        }}>清空待处理图片</Button>
      </div>
    </div>}
  </section>;
}
