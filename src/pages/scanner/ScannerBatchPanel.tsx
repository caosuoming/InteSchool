import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { matchPublishedSheet } from "@/lib/scanner-routing";
import { readAnswerSheetQr } from "@/lib/scanner-qr";
import { assertScanBatchSize, validateScanImages } from "@/lib/scanner-import";
import { scannerService, type PublishedScannerSheet, type ScannerPageRecord } from "@/services/scanner";

interface Props {
  schoolId: string;
  sheets: PublishedScannerSheet[];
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
interface Pending {
  image: Blob;
  name: string;
  qr: string | null;
  sheet?: PublishedScannerSheet;
  error?: string;
}
async function hashImage(image: Blob) {
  const bytes = await crypto.subtle.digest("SHA-256", await image.arrayBuffer());
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export default function ScannerBatchPanel({ schoolId, sheets, deviceId, duplex, disabled, canUpload, onSaved, onBusy }: Props) {
  const [directory, setDirectory] = useState<FileSystemDirectoryHandle | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const duplicateResolver = useRef<((skip: boolean) => void) | null>(null);
  const [duplicateName, setDuplicateName] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const running = useRef(false);
  const pickDirectory = async () => {
    try {
      const picker = (window as DirectoryWindow).showDirectoryPicker;
      if (!picker) throw new Error("当前浏览器不支持直接保存到本地文件夹，请使用 Chrome 或 Edge。");
      setDirectory(await picker.call(window, { id: "inteschool-scan-output", mode: "readwrite" }));
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === "AbortError")) setMessage(cause instanceof Error ? cause.message : "无法选择文件夹");
    }
  };
  const process = async (items: Pending[]) => {
    const previous = await scannerService.listPages(schoolId);
    const known = new Set(previous.map((record) => record.contentHash).filter(Boolean));
    const failed: Pending[] = [];
    let saved = 0;
    let skipped = 0;
    for (const item of items) {
      if (!item.sheet) { failed.push({ ...item, error: "二维码未匹配当前发布版本，请手动指定无二维码图片的试卷；旧版本需要重新扫描。" }); continue; }
      try {
        const hash = await hashImage(item.image);
        if (known.has(hash)) {
          const skip = await new Promise<boolean>((resolve) => {
            duplicateResolver.current = resolve;
            setDuplicateName(item.name);
          });
          setDuplicateName("");
          if (skip) { skipped++; continue; }
        }
        const record = await scannerService.uploadPage(item.image, schoolId, item.sheet, item.qr);
        known.add(hash);
        onSaved(record);
        saved++;
      } catch (cause) {
        failed.push({ ...item, error: cause instanceof Error ? cause.message : "上传失败" });
      }
    }
    setPending(failed);
    setMessage(`已上传 ${saved} 张，跳过重复 ${skipped} 张，待处理 ${failed.length} 张。`);
  };
  const run = async (mode: "scan" | "upload" | "retry") => {
    if (running.current || disabled || !canUpload) return;
    running.current = true;
    setBusy(true);
    onBusy(true);
    setMessage("");
    try {
      if (mode === "retry") { await process(pending); return; }
      const images = mode === "scan" ? await scannerService.scan(deviceId, duplex) : await validateScanImages(files);
      assertScanBatchSize(images);
      const items: Pending[] = [];
      for (const image of images) {
        const name = image instanceof File ? image.name : `scan-${crypto.randomUUID()}.${image.type === "image/jpeg" ? "jpg" : "png"}`;
        let qr: string | null = null;
        try { qr = await readAnswerSheetQr(image); } catch { /* retain unreadable image for review */ }
        items.push({ image, name, qr, sheet: matchPublishedSheet(qr, sheets) });
      }
      const combined = [...pending, ...items];
      setPending(combined);
      if (mode === "scan") {
        if (!directory) throw new Error("请先选择扫描保存文件夹");
        for (const item of items) {
          const handle = await directory.getFileHandle(item.name, { create: true });
          const writer = await handle.createWritable();
          try { await writer.write(item.image); await writer.close(); }
          catch (cause) { await writer.abort().catch(() => undefined); throw cause; }
        }
      } else setFiles([]);
      await process(combined);
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "批量处理失败"); }
    finally { running.current = false; setBusy(false); onBusy(false); }
  };
  const finishDuplicate = (skip: boolean) => {
    duplicateResolver.current?.(skip);
    duplicateResolver.current = null;
  };
  return <section className="space-y-4 rounded-xl border border-ink-100 bg-paper p-5" aria-label="批量扫描与上传">
    <h2 className="font-semibold">批量扫描与上传</h2>
    <p className="text-xs text-ink-500">无需预选试卷，按当前发布答题卡二维码自动归档；无法匹配的图片保留在本页供处理。</p>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Button onClick={() => void run("scan")} disabled={disabled || busy || !canUpload || !deviceId || !directory || !!pending.length} className="w-full">扫描</Button>
        <p className="text-xs text-ink-500">使用上方所选扫描仪，先保存本机再上传。</p>
        <Button variant="outline" size="sm" disabled={busy || disabled} onClick={() => void pickDirectory()}>{directory ? `保存位置：${directory.name}` : "选择扫描保存文件夹"}</Button>
      </div>
      <div className="space-y-2">
        <Button onClick={() => void run("upload")} disabled={disabled || busy || !canUpload || !files.length || !!pending.length} className="w-full">上传</Button>
        <input ref={folderInput} type="file" multiple {...{ webkitdirectory: "" }} hidden onChange={(event) => {
          setFiles(Array.from(event.currentTarget.files || []).filter((file) => /\.(png|jpe?g)$/i.test(file.name)));
          event.currentTarget.value = "";
        }} />
        <input ref={input} type="file" multiple accept="image/png,image/jpeg" hidden onChange={(event) => {
          setFiles(Array.from(event.currentTarget.files || [])); event.currentTarget.value = "";
        }} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={busy || disabled} onClick={() => folderInput.current?.click()}>选择本地文件夹</Button>
          <Button variant="outline" size="sm" disabled={busy || disabled} onClick={() => input.current?.click()}>选择图片</Button>
        </div>
        <p className="text-xs text-ink-500">已选择 {files.length} 张图片</p>
      </div>
    </div>
    {duplicateName && <div role="alert" className="space-y-2 rounded-lg border border-amber-300 p-3">
      <p>图片「{duplicateName}」已上传过，是否继续？</p>
      <div className="flex gap-2"><Button onClick={() => finishDuplicate(true)}>跳过重复图片</Button><Button variant="outline" onClick={() => finishDuplicate(false)}>继续上传</Button></div>
    </div>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {!!pending.length && <div className="space-y-2">
      <h3 className="font-medium">待处理图片（{pending.length}）</h3>
      {pending.map((item, index) => <div key={index} className="space-y-1 rounded border border-ink-100 p-2 text-sm">
        <p>{item.name} · {item.error || "待上传"}</p>
        {!item.qr && <select aria-label={`指定试卷 ${item.name}`} value={item.sheet ? `${item.sheet.type}:${item.sheet.id}` : ""} disabled={busy} onChange={(event) => {
          const sheet = sheets.find((candidate) => `${candidate.type}:${candidate.id}` === event.target.value);
          setPending((current) => current.map((entry, i) => i === index ? { ...entry, sheet } : entry));
        }}><option value="">请选择试卷</option>{sheets.map((sheet) => <option key={`${sheet.type}:${sheet.id}`} value={`${sheet.type}:${sheet.id}`}>{sheet.title}</option>)}</select>}
      </div>)}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={busy || disabled || !canUpload} onClick={() => void run("retry")}>重试待处理图片</Button>
        <Button size="sm" variant="outline" disabled={busy || disabled} onClick={() => { if (window.confirm("确定清空所有尚未上传的图片？")) setPending([]); }}>清空待处理图片</Button>
      </div>
      <p className="text-xs text-ink-500">未上传图片不会跨页面保存，请处理后再离开。</p>
    </div>}
  </section>;
}
