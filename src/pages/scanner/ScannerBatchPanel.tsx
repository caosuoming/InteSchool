import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { readAnswerSheetQr } from "@/lib/scanner-qr";
import { parseAnswerSheetQrPayload } from "@/lib/answer-sheet-qr";
import { matchPublishedSheet, hashImageContent } from "@/lib/scanner-match";
import { assertScanBatchSize, validateScanImages } from "@/lib/scanner-import";
import { type ScanViewport } from "@/lib/scanner-omr";
import { recognizePlatformIdentity } from "@/lib/scanner-platform-recognition";
import { scannerService, type PublishedScannerSheet, type ScannerPageRecord } from "@/services/scanner";
import {
  DEFAULT_SCAN_KIND,
  SCAN_KINDS,
  SCAN_KIND_META,
  type ScanKind,
} from "@/types/scanner";
import type { Student } from "@/types";

interface Props {
  schoolId: string;
  sheets: PublishedScannerSheet[];
  students: Student[];
  deviceId: string;
  duplex: boolean;
  disabled: boolean;
  /** 面板暂时不可用的原因（正在检测设备、加载答题卡等）；为空表示没有外部阻塞。 */
  disabledReason?: string;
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
  /** 该图片属于哪一类扫描；重试时沿用采集时选定的分类。 */
  kind?: ScanKind;
  recognizedNumber?: string;
  error?: string;
}

type RunMode = "scan" | "upload" | "retry";

const LOGIN_HINT = "上传到平台需要先登录本校教师账号；本机扫描并保存到文件夹无需登录";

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

export default function ScannerBatchPanel({ schoolId, sheets, students, deviceId, duplex, disabled, disabledReason = "", canUpload, onSaved, onBusy }: Props) {
  const [directory, setDirectory] = useState<FileSystemDirectoryHandle | null>(null);
  // 无目录选择接口的浏览器仍可扫描：图片保留在待处理列表，可逐张下载。
  const pickerSupported = typeof (window as DirectoryWindow).showDirectoryPicker === "function";
  const [files, setFiles] = useState<File[]>([]);
  const [pending, setPending] = useState<PendingImage[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyMode, setBusyMode] = useState<RunMode | null>(null);
  const [busyKind, setBusyKind] = useState<ScanKind | null>(null);
  const [scanKind, setScanKind] = useState<ScanKind>(DEFAULT_SCAN_KIND);
  const [duplicateName, setDuplicateName] = useState("");
  const [duplicateExisting, setDuplicateExisting] = useState<ScannerPageRecord | undefined>();
  // #1805：待处理图片的放大预览；index 为 null 时不显示。
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const duplicateResolver = useRef<((continueUpload: boolean) => void) | null>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const running = useRef(false);
  const hintId = useId();

  useEffect(() => () => {
    duplicateResolver.current?.(false);
    duplicateResolver.current = null;
  }, []);

  // #1805：缩略图与放大预览共用同一批 object URL；pending 变化时重建，卸载时释放。
  const previewUrls = useMemo(
    () => pending.map((item) => (typeof URL.createObjectURL === "function" ? URL.createObjectURL(item.image) : "")),
    [pending],
  );
  useEffect(() => () => {
    previewUrls.forEach((url) => { if (url) URL.revokeObjectURL(url); });
  }, [previewUrls]);
  // 列表变化后若预览下标越界，关闭预览，避免展示错误图片。
  useEffect(() => {
    setPreviewIndex((current) => (current !== null && current >= pending.length ? null : current));
  }, [pending.length]);
  const previewItem = previewIndex === null ? null : pending[previewIndex] ?? null;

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

  const identifyNumber = async (image: Blob, sheet: PublishedScannerSheet, qr: string | null) => {
    try {
      const revisionId = parseAnswerSheetQrPayload(qr)?.revisionId;
      const structure = await scannerService.getAnswerSheetScanStructure(schoolId, sheet.type, sheet.id, revisionId);
      if (!structure?.identity.region) return null;
      const viewport = await imageToViewport(image);
      if (!viewport) return null;
      return recognizePlatformIdentity(viewport, structure, students);
    } catch { return null; }
  };

  const process = async (items: PendingImage[]) => {
    // 未经登录的调用方只会停留在本机归类，不会进入上传流程。
    if (!canUpload) { setPending(items); return; }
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
        let recognizedNumber = item.recognizedNumber;
        if (identity === undefined) {
          const number = await identifyNumber(item.image, sheet, item.qr);
          recognizedNumber = number?.digits;
          identity = null;
        }
        // 每张图片按采集时选定的分类入库；历史待处理图片按“未批扫描”处理。
        const record = await scannerService.uploadPage(
          item.image, schoolId, sheet, item.qr, identity, item.kind || DEFAULT_SCAN_KIND, ...(recognizedNumber ? [recognizedNumber] : []),
        );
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

  // 三个扫描入口都需要先完成“本校任一老师登录认证”；应急上传仍可本机识别。
  const externalBlocker = busy ? "" : (disabledReason || (disabled ? "页面正忙，请稍候" : ""));
  const scanBlockers = [
    ...(busy ? ["正在处理上一批图片，请稍候"] : []),
    ...(externalBlocker ? [externalBlocker] : []),
    ...(canUpload ? [] : ["请先完成“本校任一老师登录认证”"]),
    ...(deviceId ? [] : ["未选择扫描仪，请先连接扫描仪并点击“刷新设备”"]),
    ...(directory || !pickerSupported ? [] : ["未选择扫描保存位置，请点击“选择扫描保存位置”"]),
  ];
  const uploadBlockers = [
    ...(busy ? ["正在处理上一批图片，请稍候"] : []),
    ...(externalBlocker ? [externalBlocker] : []),
    ...(files.length ? [] : ["未选择本地文件夹，请点击“选择本地文件夹”"]),
  ];
  const retryBlockers = [
    ...(busy ? ["正在处理上一批图片，请稍候"] : []),
    ...(externalBlocker ? [externalBlocker] : []),
    ...(canUpload ? [] : [LOGIN_HINT]),
    ...(pending.length ? [] : ["没有待处理的图片"]),
  ];
  const scanHint = scanBlockers.length
    ? `暂不可扫描：${scanBlockers.join("；")}。`
    : directory
      ? "扫描仪与保存位置已就绪，点击上方任一扫描入口即可采集并自动归类。"
      : "扫描仪已就绪，点击上方任一扫描入口即可采集；当前浏览器无法选择文件夹，图片将保留在待处理列表供下载。";
  const uploadHint = uploadBlockers.length
    ? `暂不可上传：${uploadBlockers.join("；")}。`
    : canUpload
      ? `已选择 ${files.length} 张图片，点击“上传”将按二维码与学号归类上传。`
      : `已选择 ${files.length} 张图片，点击“上传”将先按二维码识别并归类；${LOGIN_HINT}。`;

  const run = async (mode: RunMode, kind: ScanKind = DEFAULT_SCAN_KIND) => {
    if (running.current) return;
    const blockers = mode === "scan" ? scanBlockers : mode === "upload" ? uploadBlockers : retryBlockers;
    if (blockers.length) {
      setMessage(`暂不可${mode === "scan" ? "扫描" : mode === "upload" ? "上传" : "重试"}：${blockers.join("；")}。`);
      return;
    }
    running.current = true;
    setBusyMode(mode);
    setBusyKind(mode === "scan" ? kind : null);
    setBusy(true);
    onBusy(true);
    setMessage("");
    try {
      if (mode === "retry") { await process(pending); return; }
      const images = mode === "scan"
        ? await scannerService.scan(deviceId, duplex)
        : await validateScanImages(files);
      assertScanBatchSize(images);
      const items: PendingImage[] = [];
      for (const image of images) {
        const name = image instanceof File ? image.name : `scan-${crypto.randomUUID()}.${image.type === "image/jpeg" ? "jpg" : "png"}`;
        let qr: string | null = null;
        try { qr = await readAnswerSheetQr(image); } catch { /* unreadable code stays in the exception list */ }
        items.push({ image, name, qr, sheet: matchPublishedSheet(qr, sheets), kind });
      }
      if (mode === "scan" && directory) {
        for (const item of items) {
          const handle = await directory.getFileHandle(item.name, { create: true });
          const writer = await handle.createWritable();
          try { await writer.write(item.image); await writer.close(); }
          catch (cause) { await writer.abort().catch(() => undefined); throw cause; }
        }
      }
      const combined = [...pending, ...items];
      setPending(combined);
      if (mode === "upload") setFiles([]);
      if (!canUpload) {
        // 未登录时只做本机采集与二维码归类，不调用任何需要鉴权的接口。
        const matched = items.filter((item) => item.sheet).length;
        const saved = mode === "scan" && directory ? "并保存到本地文件夹" : "";
        setMessage(`已采集 ${items.length} 张${saved}，按二维码识别出 ${matched} 张对应试卷，暂存在下方待处理列表（关闭页面后会丢失）。${LOGIN_HINT}，登录后请重新采集或选择文件夹上传。`);
        return;
      }
      await process(combined);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "批量处理失败");
    } finally {
      running.current = false;
      setBusyMode(null);
      setBusyKind(null);
      setBusy(false);
      onBusy(false);
    }
  };

  const setPendingSheet = (index: number, sheet?: PublishedScannerSheet) => {
    setPending((current) => current.map((entry, i) => i === index ? { ...entry, sheet, error: undefined } : entry));
  };

  const setPendingKind = (index: number, kind: ScanKind) => {
    setPending((current) => current.map((entry, i) => i === index ? { ...entry, kind } : entry));
  };

  return <section className="space-y-4 rounded-xl border border-ink-100 bg-paper p-5" aria-label="批量扫描与上传">
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {SCAN_KINDS.map((kind) => {
          const meta = SCAN_KIND_META[kind];
          return <div key={kind} className="space-y-1.5">
            <Button size="lg" onClick={() => void run("scan", kind)} disabled={scanBlockers.length > 0}
              aria-describedby={`${hintId}-${kind}`}
              loading={busy && busyMode === "scan" && busyKind === kind}
              className="w-full py-4 text-base font-semibold">{meta.button}</Button>
            <p id={`${hintId}-${kind}`} className="text-xs leading-5 text-ink-600">{meta.description}</p>
            <p className="text-xs text-ink-500">归入{meta.library} · {meta.category}</p>
          </div>;
        })}
      </div>
      {/* #1805：应急上传紧贴三个扫描按钮右侧，不占独立一行。 */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-ink-500">应急备用：</span>
        <button type="button" onClick={() => void run("upload", scanKind)} disabled={uploadBlockers.length > 0}
          aria-describedby={`${hintId}-upload`}
          className="rounded border border-ink-200 px-1.5 py-0.5 text-[11px] leading-4 text-ink-500 hover:bg-mist disabled:cursor-not-allowed disabled:opacity-50">
          {busy && busyMode === "upload" ? "上传中…" : "上传"}
        </button>
        <span className="text-[11px] text-ink-400">上传本地文件夹图片，仅在扫描仪不可用时应急使用</span>
      </div>
      <p id={`${hintId}-scan`} className={`text-xs ${scanBlockers.length ? "text-amber-700" : "text-ink-500"}`}>{scanHint}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={busy || disabled} onClick={() => void pickDirectory()}>
          {directory ? `扫描保存位置：${directory.name}` : pickerSupported ? "选择扫描保存位置" : "当前浏览器不支持选择文件夹"}
        </Button>
        {directory && <Button variant="outline" size="sm" disabled={disabled} onClick={() => setDirectory(null)}>清除保存位置</Button>}
      </div>
    </div>
    <div className="space-y-1 border-t border-ink-100 pt-3">
      <p id={`${hintId}-upload`} className={`text-[11px] ${uploadBlockers.length ? "text-amber-700" : "text-ink-400"}`}>{uploadHint}</p>
      <input ref={folderInput} type="file" multiple {...{ webkitdirectory: "" }} hidden onChange={(event) => {
        setFiles(Array.from(event.currentTarget.files || []).filter((file) => /\.(png|jpe?g)$/i.test(file.name)));
        event.currentTarget.value = "";
      }} />
      <button type="button" disabled={busy || disabled} onClick={() => folderInput.current?.click()}
        className="rounded border border-ink-200 px-1.5 py-0.5 text-[11px] leading-4 text-ink-500 hover:bg-mist disabled:cursor-not-allowed disabled:opacity-50">
        {files.length ? `本地文件夹：${files.length} 张图片` : "选择本地文件夹"}
      </button>
      {files.length > 0 && <label className="block text-[11px] text-ink-500">上传归入
        <select aria-label="应急上传归入分类" className="ml-1 rounded border border-ink-200 px-1 py-0.5 text-[11px]"
          value={scanKind} onChange={(event) => setScanKind(event.target.value as ScanKind)}>
          {SCAN_KINDS.map((kind) => <option key={kind} value={kind}>
            {SCAN_KIND_META[kind].library} · {SCAN_KIND_META[kind].category}
          </option>)}
        </select>
      </label>}
    </div>
    {duplicateName && <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
      <p>图片「{duplicateName}」已上传过{duplicateExisting ? `（${duplicateExisting.sheetType === "paper" ? "试卷" : "讲义"} ${duplicateExisting.sheetId}）` : ""}，请选择处理方式：</p>
      <div className="flex gap-2">
        <Button onClick={() => resolveDuplicate(false)}>跳过重复图片</Button>
        <Button variant="outline" onClick={() => resolveDuplicate(true)}>继续上传</Button>
      </div>
    </div>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {pending.length > 0 && <div className="space-y-2">
      <h3 className="font-medium">待处理图片（{pending.length}）</h3>
      <p className="text-xs text-ink-500">无法识别二维码或学号的图片保留在此处，不匹配任何学生；可人工指定试卷或归类后重试上传。未登录时这里仅用于查看识别结果，图片不会上传。</p>
      {pending.map((item, index) => <div key={`${item.name}-${index}`} className="space-y-1 rounded border border-ink-100 p-2 text-sm">
        <div className="flex items-start gap-2">
          {/* #1805：缩略图 + 点击放大预览。 */}
          {previewUrls[index] && <button type="button" onClick={() => setPreviewIndex(index)}
            aria-label={`放大预览 ${item.name}`} title="点击放大预览"
            className="shrink-0 overflow-hidden rounded border border-ink-200 hover:border-gold-400">
            <img src={previewUrls[index]} alt={`待处理图片 ${item.name}`} className="h-16 w-12 object-cover" />
          </button>}
          <div className="min-w-0 flex-1 space-y-1">
            <p className="truncate">{item.name}</p>
            <p className="text-xs text-ink-500">
              {item.sheet ? `已按二维码识别为「${item.sheet.title}」` : item.qr ? "二维码未匹配本校已发布的答题卡" : "未识别到答题卡二维码"}
            </p>
          </div>
        </div>
        <p className="text-xs text-ink-500">
          归入 {SCAN_KIND_META[item.kind || DEFAULT_SCAN_KIND].library} · {SCAN_KIND_META[item.kind || DEFAULT_SCAN_KIND].category}
        </p>
        {item.error && <p className="text-xs text-amber-700">{item.error}</p>}
        {!item.sheet && sheets.length > 0 && <select aria-label={`指定试卷 ${item.name}`} value="" disabled={busy}
          onChange={(event) => setPendingSheet(index, sheets.find((candidate) =>
            `${candidate.type}:${candidate.id}` === event.target.value))}>
          <option value="">请选择试卷</option>
          {sheets.map((sheet) => <option key={`${sheet.type}:${sheet.id}`} value={`${sheet.type}:${sheet.id}`}>{sheet.title}</option>)}
        </select>}
        <select aria-label={`指定归类 ${item.name}`} value={item.kind || DEFAULT_SCAN_KIND} disabled={busy}
          onChange={(event) => setPendingKind(index, event.target.value as ScanKind)}>
          {SCAN_KINDS.map((kind) => <option key={kind} value={kind}>
            {SCAN_KIND_META[kind].library} · {SCAN_KIND_META[kind].category}
          </option>)}
        </select>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => downloadBlob(item.image, item.name)}>下载原图</Button>
        {previewUrls[index] && <Button size="sm" variant="outline" onClick={() => setPreviewIndex(index)}>放大预览</Button>}
      </div>)}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={retryBlockers.length > 0} onClick={() => void run("retry")}>重试待处理图片</Button>
        <Button size="sm" variant="outline" disabled={busy || disabled} onClick={() => {
          if (window.confirm("确定清空所有尚未上传的图片？")) setPending([]);
        }}>清空待处理图片</Button>
      </div>
      {retryBlockers.length > 0 && <p className="text-xs text-amber-700">暂不可重试：{retryBlockers.join("；")}。</p>}
    </div>}
    {/* #1805：扫描一场的答题卡可放大预览，看清具体是哪张图片。 */}
    <Modal open={previewItem !== null} onClose={() => setPreviewIndex(null)}
      title={previewItem?.name ?? "图片预览"} size="full"
      footer={<>
        <Button variant="outline" disabled={previewIndex === null || previewIndex <= 0}
          onClick={() => setPreviewIndex((current) => (current === null ? null : Math.max(0, current - 1)))}>上一张</Button>
        <Button variant="outline" disabled={previewIndex === null || previewIndex >= pending.length - 1}
          onClick={() => setPreviewIndex((current) => (current === null ? null : Math.min(pending.length - 1, current + 1)))}>下一张</Button>
        {previewItem && <Button variant="outline" onClick={() => downloadBlob(previewItem.image, previewItem.name)}>下载原图</Button>}
        <Button onClick={() => setPreviewIndex(null)}>关闭</Button>
      </>}>
      {previewItem && previewIndex !== null && previewUrls[previewIndex] && (
        <img src={previewUrls[previewIndex]} alt={`放大预览 ${previewItem.name}`}
          className="mx-auto max-h-[75vh] w-auto object-contain" />
      )}
    </Modal>
  </section>;
}
