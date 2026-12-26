import ScannerBatchPanel from "./ScannerBatchPanel";
import ScannerTeacherAuth from "./ScannerTeacherAuth";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowLeft, Download, RefreshCw, ScanLine, School as SchoolIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useAuthStore } from "@/stores/auth";
import { Modal } from "@/components/ui/Modal";
import { Input, Select } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { readAnswerSheetQr } from "@/lib/scanner-qr";
import { assertScanBatchSize, validateScanImages } from "@/lib/scanner-import";
import { buildAnswerSheetQrPayload } from "@/lib/answer-sheet";
import { openPage } from "@/lib/navigation";
import { schoolService } from "@/services/school";
import { SCANNER_DEVICE_KEY, SCANNER_SCHOOL_KEY, scannerService, type PublishedScannerSheet, type ScannerDevice, type ScannerSchoolTeacher } from "@/services/scanner";
import type { School, Student } from "@/types";
import { scannerSheetStatistics } from "@/lib/scanner-statistics";
import { classService } from "@/services/class";
import type { ScannerPageRecord } from "@/services/scanner";

interface ScannedImage {
  url: string;
  image: Blob;
  name: string;
  qrPayload: string | null;
  uploaded: boolean;
  uploading: boolean;
}

export default function ScannerPage() {
  const navigate = useNavigate();
  const teacher = useAuthStore((state) => state.teacher);
  const refreshSession = useAuthStore((state) => state.refresh);
  const [checkingSession, setCheckingSession] = useState(false);
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolId, setSchoolId] = useState(() => localStorage.getItem(SCANNER_SCHOOL_KEY) || "");
  const [selection, setSelection] = useState("");
  const [loadingSchools, setLoadingSchools] = useState(true);
  const [loadingSheets, setLoadingSheets] = useState(false);
  const [sheets, setSheets] = useState<PublishedScannerSheet[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [savedPages, setSavedPages] = useState<ScannerPageRecord[] | null>(null);
  const [savedPagesError, setSavedPagesError] = useState(false);
  const [devices, setDevices] = useState<ScannerDevice[]>([]);
  const [deviceId, setDeviceId] = useState(() => localStorage.getItem(SCANNER_DEVICE_KEY) || "");
  const deviceIdRef = useRef(deviceId);
  const configuredDeviceRef = useRef("");
  const [duplex, setDuplex] = useState(true);
  const [deviceStatus, setDeviceStatus] = useState("");
  const [bridgeUnavailable, setBridgeUnavailable] = useState(false);
  const [pairingHint, setPairingHint] = useState("");
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [selected, setSelected] = useState<PublishedScannerSheet | null>(null);
  const [scans, setScans] = useState<ScannedImage[]>([]);
  const [scanning, setScanning] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [gradeFilter, setGradeFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [thirdPartyImage, setThirdPartyImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [thirdPartyName, setThirdPartyName] = useState("");
  const [savingThirdParty, setSavingThirdParty] = useState(false);
  const [savedName, setSavedName] = useState("");
  const [schoolTeachers, setSchoolTeachers] = useState<ScannerSchoolTeacher[]>([]);
  const [teacherPickerOpen, setTeacherPickerOpen] = useState(false);
  const [targetTeacherId, setTargetTeacherId] = useState("");
  const [loadingTeachers, setLoadingTeachers] = useState(false);
  // #1804：区分“本校确实没有可选教师”与“名单加载失败（如权限/学校不一致）”，
  // 避免把接口报错误报成“本校没有老师”。
  const [teacherLoadFailed, setTeacherLoadFailed] = useState(false);
  const [teacherLoadError, setTeacherLoadError] = useState("");
  const [error, setError] = useState("");
  const [changingSchool, setChangingSchool] = useState(false);
  const imageUrls = useRef<string[]>([]);
  const answerImportRef = useRef<HTMLInputElement>(null);
  const thirdPartyImportRef = useRef<HTMLInputElement>(null);
  const pendingImportSheet = useRef<PublishedScannerSheet | null>(null);

  useEffect(() => {
    let active = true;
    schoolService.listSchools()
      .then((items) => {
        if (!active) return;
        setSchools(items);
        const stored = localStorage.getItem(SCANNER_SCHOOL_KEY);
        if (stored && !items.some((item) => item.id === stored)) {
          localStorage.removeItem(SCANNER_SCHOOL_KEY);
          setSchoolId("");
        }
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "学校列表加载失败"); })
      .finally(() => { if (active) setLoadingSchools(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!schoolId || loadingSchools) return;
    let active = true;
    setLoadingSheets(true);
    setError("");
    scannerService.listPublishedAnswerSheets(schoolId)
      .then((items) => { if (active) setSheets(items); })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "答题卡加载失败"); })
      .finally(() => { if (active) setLoadingSheets(false); });
    return () => { active = false; };
  }, [schoolId, loadingSchools]);

  const refreshDevices = async () => {
    setLoadingDevices(true);
    setDeviceStatus("");
    try {
      const { devices: items, diagnostics } = await scannerService.listDevices();
      setDevices(items);
      setBridgeUnavailable(false);
      const next = items.find((item) => item.id === deviceIdRef.current)?.id
        || items.find((item) => item.id === localStorage.getItem(SCANNER_DEVICE_KEY))?.id
        || items.find((item) => item.duplex)?.id || items[0]?.id || "";
      if (next) localStorage.setItem(SCANNER_DEVICE_KEY, next);
      else localStorage.removeItem(SCANNER_DEVICE_KEY);
      deviceIdRef.current = next;
      setDeviceId(next);
      if (configuredDeviceRef.current !== next) setDuplex(items.find((item) => item.id === next)?.duplex ?? false);
      configuredDeviceRef.current = next;
      if (!items.length) setDeviceStatus(`未发现可用扫描仪。${diagnostics.join("；") || "请检查驱动、设备连接及本机扫描服务。"}`);
    } catch (cause) {
      setDevices([]);
      // 设备列表不可用时清空选中项，避免按钮状态与下拉框显示不一致。
      deviceIdRef.current = "";
      configuredDeviceRef.current = "";
      setDeviceId("");
      localStorage.removeItem(SCANNER_DEVICE_KEY);
      setBridgeUnavailable(true);
      setDeviceStatus(cause instanceof Error ? cause.message : "无法查询扫描仪");
    } finally { setLoadingDevices(false); }
  };

  const copyScannerOrigin = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setPairingHint("已复制本站网址，请在 Windows 托盘图标的右键菜单中选择「授权网站」，粘贴后确认。");
    } catch {
      setPairingHint("无法自动复制，请手动复制下方网址，再在 Windows 托盘中授权。");
    }
  };

  useEffect(() => { if (schoolId) void refreshDevices(); }, [schoolId]);
  useEffect(() => () => { imageUrls.current.forEach((url) => URL.revokeObjectURL(url)); }, []);

  const selectedSchool = schools.find((school) => school.id === schoolId);
  const selectedDevice = devices.find((device) => device.id === deviceId);
  // 当前学校归属优先取教师当前激活的单位；旧字段 schoolId 可能滞后于身份切换。
  const currentAffiliation = teacher?.affiliations?.find((item) => item.id === teacher.currentAffiliationId)
    || teacher?.affiliations?.find((item) => item.isCurrent)
    || null;
  const teacherSchoolId = currentAffiliation?.schoolId ?? teacher?.schoolId ?? null;
  const canUpload = Boolean(teacherSchoolId && teacherSchoolId === schoolId);
  // 登录页会在新标签页打开，扫描页保留已采集的图片；登录后在此重新读取会话即可重试上传。
  const recheckSession = async () => {
    setCheckingSession(true);
    try {
      await refreshSession();
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法检测登录状态，请刷新页面后重试");
    } finally { setCheckingSession(false); }
  };
  useEffect(() => {
    if (!schoolId || !canUpload) { setStudents([]); return; }
    let active = true;
    classService.listStudentsBySchool(schoolId)
      .then((items) => { if (active) setStudents(items); })
      .catch(() => { if (active) setStudents([]); });
    return () => { active = false; };
  }, [schoolId, canUpload]);
  useEffect(() => {
    if (!canUpload) {
      setSavedPages(null);
      setSavedPagesError(false);
      return;
    }
    let active = true;
    setSavedPages(null);
    setSavedPagesError(false);
    scannerService.listPages(schoolId)
      .then((records) => { if (active) setSavedPages(records); })
      .catch(() => { if (active) setSavedPagesError(true); });
    return () => { active = false; };
  }, [schoolId, canUpload]);
  const selectedStats = selected && savedPages ? scannerSheetStatistics(savedPages, selected) : null;
  const schoolOptions = useMemo(() => schools.map((school) => ({
    value: school.id, label: school.city ? `${school.name} · ${school.city}` : school.name,
  })), [schools]);
  const deviceOptions = useMemo(() => devices.map((device) => ({
    value: device.id, label: `${device.name} · ${device.driver}`,
  })), [devices]);
  const expectedQr = selected ? buildAnswerSheetQrPayload(selected.type === "paper" ? "exam-paper" : "lecture", selected.id, selected.answerSheetRevisionId) : "";
  const pendingCount = scans.filter((image) => !image.uploaded && (!image.qrPayload || image.qrPayload === expectedQr)).length;

  const clearImages = () => {
    imageUrls.current.forEach((url) => URL.revokeObjectURL(url));
    imageUrls.current = [];
    setScans([]);
  };

  const filterOptions = useMemo(() => ({
    grades: [...new Set(sheets.map((sheet) => sheet.grade).filter(Boolean))].sort(),
    subjects: [...new Set(sheets.map((sheet) => sheet.subject).filter(Boolean))].sort(),
    classes: [...new Map(sheets.flatMap((sheet) => sheet.classes || []).map((item) => [item.id, item])).values()],
  }), [sheets]);
  const filteredSheets = sheets.filter((sheet) =>
    (!gradeFilter || sheet.grade === gradeFilter)
    && (!subjectFilter || sheet.subject === subjectFilter)
    && (!classFilter || sheet.classes?.some((item) => item.id === classFilter)));

  // 第三方卡：扫描或导入后先弹出“选择用户”窗口，选定后图片才写入该用户名下的题卡库。
  const openTeacherPicker = async () => {
    if (!canUpload) {
      setError("请先完成“本校任一老师登录认证”，才能扫描或导入第三方卡");
      return;
    }
    setError("");
    setSavedName("");
    setTeacherPickerOpen(true);
    setTargetTeacherId("");
    setLoadingTeachers(true);
    setTeacherLoadFailed(false);
    setTeacherLoadError("");
    try {
      const items = await scannerService.listSchoolTeachers(schoolId);
      setSchoolTeachers(items);
      // 默认预选当前认证的教师，仍需用户确认。
      setTargetTeacherId(items.some((item) => item.id === teacher?.id) ? String(teacher?.id) : "");
    } catch (cause) {
      // #1804：加载失败不是“本校没有老师”，必须保留错误原因并提供重试。
      setSchoolTeachers([]);
      setTeacherLoadFailed(true);
      const reason = cause instanceof Error ? cause.message : "本校教师名单加载失败";
      setTeacherLoadError(reason);
      // 详细原因在弹窗内展示；页面级只给一句提示，避免重复。
      setError("本校教师名单加载失败，请在“选择用户”窗口中查看原因并重试");
    } finally {
      setLoadingTeachers(false);
    }
  };

  const scanThirdParty = async () => {
    if (scanning) return;
    if (!canUpload) {
      setError("请先完成“本校任一老师登录认证”，才能将第三方卡保存到题卡库。");
      return;
    }
    setScanning(true);
    setError("");
    setSavedName("");
    try {
      if (!deviceId) throw new Error("请先选择扫描设备");
      const images = await scannerService.scan(deviceId, duplex);
      const blob = images[0];
      if (!blob) throw new Error("扫描仪未返回有效图像");
      const url = URL.createObjectURL(blob);
      imageUrls.current.push(url);
      setThirdPartyImage({ blob, url });
      setThirdPartyName(`第三方答题卡-${new Date().toISOString().slice(0, 10)}-${Date.now()}`);
      await openTeacherPicker();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "第三方卡扫描失败");
    } finally {
      setScanning(false);
    }
  };

  const importThirdPartyImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = "";
    if (!files.length || scanning || uploading) return;
    if (!canUpload) { setError("请先完成“本校任一老师登录认证”，才能导入第三方卡"); return; }
    setScanning(true);
    setError("");
    setSavedName("");
    try {
      const [image] = await validateScanImages(files);
      const url = URL.createObjectURL(image);
      imageUrls.current.push(url);
      setThirdPartyImage({ blob: image, url });
      setThirdPartyName(image.name.replace(/\.(png|jpe?g)$/i, "").slice(0, 150));
      await openTeacherPicker();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "导入第三方卡失败");
    } finally { setScanning(false); }
  };

  const saveThirdParty = async () => {
    if (!thirdPartyImage || savingThirdParty) return;
    if (!targetTeacherId) { setError("请先选择要添加到的用户"); return; }
    setSavingThirdParty(true);
    setError("");
    try {
      const saved = await scannerService.saveThirdPartyCard(thirdPartyImage.blob, thirdPartyName, targetTeacherId);
      setThirdPartyImage(null);
      setTeacherPickerOpen(false);
      setTargetTeacherId("");
      const owner = schoolTeachers.find((item) => item.id === saved.teacherId);
      setSavedName(owner ? `${saved.fileName}（已添加到 ${owner.name} 的题卡库）` : saved.fileName);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存第三方卡失败");
    } finally {
      setSavingThirdParty(false);
    }
  };

  const cancelTeacherPicker = () => {
    if (savingThirdParty) return;
    setTeacherPickerOpen(false);
    setThirdPartyImage(null);
    setTargetTeacherId("");
    setTeacherLoadFailed(false);
    setTeacherLoadError("");
  };

  const bindSchool = () => {
    if (!selection || !schools.some((school) => school.id === selection)) { setError("请选择学校"); return; }
    localStorage.setItem(SCANNER_SCHOOL_KEY, selection);
    setSchoolId(selection);
    setChangingSchool(false);
    setSelected(null);
    clearImages();
    setSheets([]);
    setSavedPages(null);
    setGradeFilter("");
    setSubjectFilter("");
    setClassFilter("");
    setThirdPartyImage(null);
    setSavedName("");
    setError("");
  };

  const addImages = async (sheet: PublishedScannerSheet, images: Blob[]) => {
    const existing = selected?.id === sheet.id && selected.type === sheet.type ? scans.map((scan) => scan.image) : [];
    assertScanBatchSize(images, existing);
    const results: ScannedImage[] = [];
    try {
      for (const image of images) {
        const url = URL.createObjectURL(image);
        results.push({ url, image, qrPayload: null, uploaded: false, uploading: false,
          name: `${sheet.type}-${sheet.id}-${Date.now()}-${results.length + 1}.${image.type === "image/jpeg" ? "jpg" : "png"}` });
        let qrPayload: string | null = null;
        try { qrPayload = await readAnswerSheetQr(image); } catch { /* Unreadable codes require manual review. */ }
        results[results.length - 1].qrPayload = qrPayload;
      }
    } catch (error) {
      results.forEach((result) => URL.revokeObjectURL(result.url));
      throw error;
    }
    if (selected?.id !== sheet.id || selected.type !== sheet.type) clearImages();
    imageUrls.current.push(...results.map((result) => result.url));
    setSelected(sheet);
    setScans((previous) => [...(selected?.id === sheet.id && selected.type === sheet.type ? previous : []), ...results]);
  };

  const chooseAnswerImages = (sheet: PublishedScannerSheet) => {
    if (scanning || uploading) return;
    pendingImportSheet.current = sheet;
    answerImportRef.current?.click();
  };

  const importAnswerImages = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = "";
    const sheet = pendingImportSheet.current;
    if (!sheet || !files.length || scanning || uploading) return;
    setScanning(true);
    setError("");
    try {
      const existing = selected?.id === sheet.id && selected.type === sheet.type ? scans.map((scan) => scan.image) : [];
      const images = await validateScanImages(files, existing);
      await addImages(sheet, images);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "导入扫描图片失败");
    } finally { setScanning(false); }
  };

  const scanSheet = async (sheet: PublishedScannerSheet) => {
    if (scanning || uploading || !deviceId) return;
    setScanning(true);
    setError("");
    try {
      const images = await scannerService.scan(deviceId, duplex);
      await addImages(sheet, images);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "扫描失败");
    } finally { setScanning(false); }
  };

  const uploadPending = async () => {
    if (!selected || uploading || !canUpload) return;
    setUploading(true);
    setError("");
    const queue = scans.filter((scan) => !scan.uploaded && (!scan.qrPayload || scan.qrPayload === expectedQr));
    for (const scan of queue) {
      setScans((current) => current.map((item) => item.url === scan.url ? { ...item, uploading: true } : item));
      try {
        const saved = await scannerService.uploadPage(scan.image, schoolId, selected, scan.qrPayload);
        setSavedPages((current) => current ? [saved, ...current] : current);
        setScans((current) => current.map((item) => item.url === scan.url ? { ...item, uploaded: true, uploading: false } : item));
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "上传失败，请重试");
        setScans((current) => current.map((item) => item.url === scan.url ? { ...item, uploading: false } : item));
        break;
      }
    }
    setUploading(false);
  };

  return (
    <div className="min-h-screen bg-mist p-4 sm:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <input ref={answerImportRef} type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" multiple hidden aria-label="选择扫描图片" onChange={(event) => void importAnswerImages(event)} />
        <input ref={thirdPartyImportRef} type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" hidden aria-label="选择第三方卡图片" onChange={(event) => void importThirdPartyImage(event)} />
        <div className="flex items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate("/login")}>
            <ArrowLeft className="h-4 w-4" />返回登录页
          </Button>
          {selectedSchool && !changingSchool && (
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={() => void scanThirdParty()} loading={scanning} disabled={uploading || !deviceId || !canUpload}>扫描第三方卡</Button>
              <Button size="sm" variant="outline" onClick={() => thirdPartyImportRef.current?.click()} disabled={scanning || uploading || !canUpload}>导入第三方卡图片</Button>
              <Button variant="outline" size="sm" disabled={scanning || uploading} onClick={() => { setSelection(schoolId); setChangingSchool(true); }}>
                切换学校
              </Button>
            </div>
          )}
        </div>
        <header className="rounded-2xl bg-ink-900 text-paper px-6 py-7 sm:px-9">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gold-400 text-ink-900"><ScanLine className="h-6 w-6" /></div>
            <div><h1 className="font-serif text-2xl font-semibold">我要扫描</h1><p className="mt-1 text-sm text-ink-300">选择扫描设备及答题卡，采集后核对二维码并上传</p></div>
          </div>
        </header>
        {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        {loadingSchools ? <div className="flex justify-center py-16"><Spinner size={30} /></div> : (!selectedSchool || changingSchool) ? (
          <section className="mx-auto max-w-md rounded-xl border border-ink-100 bg-paper p-6 shadow-sm space-y-5">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-ink-900"><SchoolIcon className="h-5 w-5" />绑定学校</h2>
            <p className="text-sm text-ink-500">首次使用请选择学校，绑定仅保存在本机浏览器，不代表账号登录。</p>
            <Select label="学校" value={selection} onChange={(event) => setSelection(event.target.value)} options={schoolOptions} placeholder="请选择学校" />
            <div className="flex gap-3"><Button onClick={bindSchool} disabled={!selection}>确认绑定</Button>{changingSchool && <Button variant="outline" onClick={() => setChangingSchool(false)}>取消</Button>}</div>
          </section>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-wrap items-start gap-4">
                <div>
                  <div className="text-xs text-ink-500">当前绑定学校</div>
                  <h2 className="text-lg font-semibold text-ink-900">{selectedSchool.name}</h2>
                </div>
                {/* 需求：在绑定学校名称后面添加“本校任一老师登录认证”。 */}
                <ScannerTeacherAuth schoolId={schoolId} schoolName={selectedSchool.name}
                  authenticated={canUpload} teacherName={teacher?.name} />
              </div>
              <div className="text-sm text-ink-500">已发布答题卡 {sheets.length} 份</div>
            </div>
            <section className="rounded-xl border border-ink-100 bg-paper p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">本机扫描设备</h2><Button size="sm" variant="outline" onClick={() => void refreshDevices()} loading={loadingDevices}><RefreshCw className="h-4 w-4" />刷新设备</Button></div>
              {deviceStatus && <p role="status" className="text-sm text-amber-700">{deviceStatus}</p>}
              {bridgeUnavailable && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-3 text-sm text-ink-800">
                  <p className="font-semibold">连接 Windows 扫描客户端</p>
                  <p>首次使用：下载安装包，在安装程序中勾选“授权研题台网站使用本机扫描仪”，安装完成后点击“刷新设备”，无需手动输入网址或配置 Node.js。其他学校网址可点击“授权连接本站”并确认。</p>
                  <div className="flex flex-wrap gap-3 items-center">
                    <a className="inline-flex items-center gap-1 text-teal-700 underline font-medium" href="https://github.com/caosuoming/InteSchool/releases/download/scanner-bridge-latest/InteSchool-Scanner-Setup.exe"><Download className="h-4 w-4" />下载 Windows 安装包</a>
                    <a className="inline-flex items-center gap-1 text-teal-700 underline font-medium" href={`inteschool-scanner://connect?origin=${encodeURIComponent(window.location.origin)}`}>授权连接本站</a>
                    <a className="text-ink-600 underline" href="https://github.com/caosuoming/InteSchool/blob/main/docs/scanner-bridge.md" target="_blank" rel="noopener noreferrer">安装说明及故障排查</a>
                  </div>
                  <div className="space-y-2 rounded-md border border-amber-200 bg-white/70 p-3">
                    <p className="font-medium">没有授权菜单或点击后没有弹窗？</p>
                    <p>先重新下载安装最新版客户端，并在安装程序中勾选本站授权（仅限研题台官方网站）。也可以右键研题台托盘图标（可能在「^」中），选择「授权网站」粘贴网址；没有该菜单说明客户端版本较旧。菜单顶部灰色的服务状态仅用于显示，不是授权按钮。</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => void copyScannerOrigin()}>复制本站网址</Button>
                      <code className="break-all text-xs text-ink-700">{window.location.origin}</code>
                    </div>
                    {pairingHint && <p role="status">{pairingHint}</p>}
                  </div>
                  <p className="text-xs text-ink-600">双击托盘图标打开扫描页面，右键还可查看运行状态和诊断日志。只对可信学校网址授权。扫描仪还需安装厂商驱动；TWAIN 设备可能需要 NAPS2。若已安装仍无法连接，请在浏览器网站权限中允许“本机设备/本地网络访问”。</p>
                </div>
              )}
              <Select label="扫描仪" value={deviceId} onChange={(event) => {
                const next = event.target.value;
                deviceIdRef.current = next;
                configuredDeviceRef.current = next;
                setDeviceId(next);
                setDuplex(devices.find((item) => item.id === next)?.duplex ?? false);
                localStorage.setItem(SCANNER_DEVICE_KEY, next);
              }} options={deviceOptions} placeholder="请连接扫描仪并刷新" />
              <label className="flex items-center gap-2 text-sm text-ink-700"><input type="checkbox" checked={duplex} disabled={!selectedDevice?.duplex} onChange={(event) => setDuplex(event.target.checked)} />双面自动进纸（需要设备支持）</label>
              {selectedDevice && !selectedDevice.duplex && <p className="text-sm text-amber-700">所选 WIA 通道仅支持单面扫描；双面采集请安装 TWAIN 驱动和 NAPS2 并选择相应设备。</p>}
            </section>
            <ScannerBatchPanel key={schoolId} schoolId={schoolId} sheets={sheets} students={students}
              deviceId={deviceId} duplex={duplex} canUpload={canUpload}
              disabled={scanning || uploading || batchBusy || loadingSheets || loadingDevices}
              disabledReason={loadingDevices ? "正在检测本机扫描仪，请稍候"
                : loadingSheets ? "正在加载已发布答题卡，请稍候"
                  : scanning || uploading || batchBusy ? "正在处理上一批图片，请稍候" : ""}
              onBusy={setBatchBusy}
              onSaved={(record) => setSavedPages((current) => current ? [record, ...current] : current)} />
            {!canUpload && <div className="space-y-3 rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
              <p>
                {teacherSchoolId
                  ? `当前教师账号属于其他学校，无法向「${selectedSchool.name}」扫描或上传；请在上方用本校教师账号完成认证，或切换到本校身份。`
                  : "尚未完成“本校任一老师登录认证”。认证后才能启动扫描并扫描本校任一学科任意年级的试卷答题卡。"}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm" variant="outline" onClick={() => openPage("/login")}>在新标签页登录教师账号</Button>
                <Button size="sm" variant="outline" loading={checkingSession} onClick={() => void recheckSession()}>已登录？重新检测</Button>
              </div>
              <p className="text-xs">登录或切换到本校身份后点击“重新检测”，下方待处理列表中的图片即可重试上传；未认证时扫描的图片不会上传到平台。</p>
            </div>}
            {savedName && <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm">已保存「{savedName}」。<Link className="ml-2 text-teal-700 underline" to="/homework-exams/homework">前往作业管理编辑标注</Link></div>}
            {canUpload && savedPagesError && <p role="alert" className="text-sm text-amber-700">扫描统计暂不可用，请刷新页面后重试；扫描上传仍可继续。</p>}
            <p className="text-xs leading-5 text-ink-500">扫描与上传按二维码自动归属到对应试卷，并按学号自动匹配学生；无需先选择试卷，识别到哪份答题卡就归到哪份。未匹配到试卷或学生的图片保留在上方待处理列表，可人工指定或重试。重复图片会先提示跳过或继续上传。不会未经审核自动生成成绩或签名。</p>
            {/* 第三方卡的“选择用户”窗口：扫描或导入后必须选定本校教师才能入库。 */}
            <Modal open={teacherPickerOpen} onClose={cancelTeacherPicker}
              title="选择用户"
              description="选择后，该第三方卡图片将添加到该用户名下的题卡库进行进一步识别处理（仅列出本校教师）。"
              footer={<>
                <Button variant="outline" disabled={savingThirdParty} onClick={cancelTeacherPicker}>取消</Button>
                <Button loading={savingThirdParty} disabled={!targetTeacherId || !thirdPartyImage}
                  onClick={() => void saveThirdParty()}>添加到该用户题卡库</Button>
              </>}>
              <div className="space-y-3">
                {thirdPartyImage && <img src={thirdPartyImage.url} alt="待添加的第三方卡" className="mx-auto max-h-48 object-contain" />}
                {loadingTeachers ? <div className="flex justify-center py-6"><Spinner size={24} /></div> : (
                  <Select label="用户" value={targetTeacherId} onChange={(event) => setTargetTeacherId(event.target.value)}
                    options={schoolTeachers.map((item) => ({ value: item.id, label: item.subject ? `${item.name}（${item.subject}）` : item.name }))}
                    placeholder="请选择用户" />
                )}
                {schoolTeachers.length === 0 && !loadingTeachers && !teacherLoadFailed
                  && <p role="alert" className="text-sm text-amber-700">本校暂无可选教师，请联系学校管理员。</p>}
                {teacherLoadFailed && !loadingTeachers && <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
                  <p className="text-amber-800">本校教师名单加载失败，并非“本校没有老师”。</p>
                  {teacherLoadError && <p className="text-xs text-amber-700">原因：{teacherLoadError}</p>}
                  <p className="text-xs text-amber-700">请确认已通过“本校任一老师登录认证”且当前绑定学校与认证学校一致，然后重试。</p>
                  <Button size="sm" variant="outline" onClick={() => void openTeacherPicker()}>重新加载教师名单</Button>
                </div>}
                <Input label="文件名" value={thirdPartyName} maxLength={160} onChange={(event) => setThirdPartyName(event.target.value)} />
              </div>
            </Modal>
          </>
        )}
      </div>
    </div>
  );
}
