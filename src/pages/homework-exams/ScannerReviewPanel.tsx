import { ScannerYantiImageAssistant } from "./ScannerYantiImageAssistant";
import { matchYantiNumber, matchScannedStudentIdentity, normalizeScannedStudentIdentity } from "@/lib/yanti-number";
import { matchScannedStudent } from "@/lib/scanner-match";
import { ScannerAnswerRegions } from "./ScannerAnswerRegions";
import { parseAnswerSheetQrPayload } from "@/lib/answer-sheet-qr";
import type { AnswerSheetScanStructure } from "@/types/scanner";
import { useYantiSchoolCode } from "@/hooks/useYantiSchoolCode";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { scannerService, type ScannerPageRecord } from "@/services/scanner";
import { SCAN_KINDS, SCAN_KIND_META, scanKindOf, type ScanKind } from "@/types/scanner";
import type { Student } from "@/types";
import { ScannerGradeDraftEditor } from "./ScannerGradeDraftEditor";
import { ScannerIdentityCrops } from "./ScannerIdentityCrops";

function scannerRecordTitle(record: ScannerPageRecord): string {
  return record.sheetTitle || `${record.sheetType === "paper" ? "未命名试卷" : "未命名讲义"}（ID：${record.sheetId}）`;
}

interface ScannerReviewPanelProps {
  schoolId: string;
  students: Student[];
  sheetId?: string;
  /** 只展示这些扫描分类；不传时展示全部分类。 */
  kinds?: ScanKind[];
  onRecordsChange?: (records: ScannerPageRecord[]) => void;
}

export function ScannerReviewPanel({ schoolId, students, sheetId, kinds, onRecordsChange }: ScannerReviewPanelProps) {
  const yantiSchoolCode = useYantiSchoolCode();
  const [assistedId, setAssistedId] = useState<string | null>(null);
  const [numberInputs, setNumberInputs] = useState<Record<string, string>>({});
  const [records, setRecords] = useState<ScannerPageRecord[]>([]);
  const [matchedIdentities, setMatchedIdentities] = useState<Record<string, { mode: "studentNo" | "yantiSchool" | "yantiJoint"; digits: string }>>({});
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [studentQueries, setStudentQueries] = useState<Record<string, string>>({});
  const loadedStructures = useRef(new Set<string>());
  const [exceptionsOnly, setExceptionsOnly] = useState(false);
  const [gradingId, setGradingId] = useState<string | null>(null);
  const [structures, setStructures] = useState<Record<string, AnswerSheetScanStructure | null>>({});
  const [regionsId, setRegionsId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const loadStructure = useCallback(async (record: ScannerPageRecord) => {
    const structure = await scannerService.getAnswerSheetScanStructure(
      schoolId, record.sheetType, record.sheetId, parseAnswerSheetQrPayload(record.qrPayload)?.revisionId,
    );
    setStructures((current) => ({ ...current, [record.id]: structure }));
    return structure;
  }, [schoolId]);
  // 历史记录按扫描件自己的 revision 读取，不读当前试卷版面。
  useEffect(() => {
    const pending = records.filter((record) => !loadedStructures.current.has(record.id)
      && (record.structureResolved !== false || record.recognizedRegions?.length || record.recognitionIdentity));
    for (const record of pending) {
      loadedStructures.current.add(record.id);
      void loadStructure(record).catch(() => {
        setStructures((current) => ({ ...current, [record.id]: null }));
      });
    }
  }, [records, loadStructure]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const next = await scannerService.listPages(schoolId);
      setRecords(next);
      onRecordsChange?.(next);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "扫描记录加载失败"); }
    finally { setLoading(false); }
  }, [schoolId, onRecordsChange]);
  useEffect(() => { void refresh(); }, [refresh]);

  const apply = (updated: ScannerPageRecord) => {
    if (updated.recognizedIdentity) {
      setSelections((current) => ({ ...current, [updated.id]: updated.studentId || "" }));
      setNumberInputs((current) => ({ ...current, [updated.id]: updated.recognizedIdentity?.value || "" }));
    }
    setStudentQueries((current) => {
      const next = { ...current };
      delete next[updated.id];
      return next;
    });
    const next = records.map((item) => item.id === updated.id ? updated : item);
    setRecords(next);
    onRecordsChange?.(next);
  };

  const assign = async (record: ScannerPageRecord) => {
    setSavingId(record.id);
    setError("");
    try {
      apply(await scannerService.updatePage(record.id, { studentId: (selections[record.id] ?? record.studentId) || null, ...(matchedIdentities[record.id] ? { identityMode: matchedIdentities[record.id].mode, recognizedNumber: matchedIdentities[record.id].digits } : {}) }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "匹配失败"); }
    finally { setSavingId(null); }
  };

  const review = async (record: ScannerPageRecord) => {
    setSavingId(record.id);
    setError("");
    try {
      const studentId = (selections[record.id] ?? record.studentId) || null;
      apply(await scannerService.updatePage(record.id, { studentId, reviewed: !record.reviewedAt, ...(matchedIdentities[record.id] ? { identityMode: matchedIdentities[record.id].mode, recognizedNumber: matchedIdentities[record.id].digits } : {}) }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "复查状态保存失败"); }
    finally { setSavingId(null); }
  };

  const matchIdentity = async (record: ScannerPageRecord) => {
    const value = numberInputs[record.id];
    if (!value.trim()) return;
    setSavingId(record.id);
    setError("");
    try {
      const structure = record.recognitionIdentity
        ? { identity: record.recognitionIdentity }
        : await loadStructure(record);
      const mode = structure?.identity.mode || (value.trim().toUpperCase().startsWith("YT") ? "yantiJoint" : "studentNo");
      const layout = structure?.identity;
      const identity = mode && layout ? normalizeScannedStudentIdentity(value, layout) : null;
      const scoped = students.filter((student) => student.schoolId === schoolId && !student.deletedAt);
      const matched = layout
        ? identity ? matchScannedStudentIdentity(scoped, identity) : undefined
        : matchScannedStudent(value, scoped) || matchYantiNumber(scoped, value, yantiSchoolCode);
      const savedDigits = identity?.digits || (mode !== "studentNo" && value.toUpperCase().startsWith("YT")
        ? matchYantiNumber(scoped, value, yantiSchoolCode)?.yantiNumber?.slice(2).replace(/^\d{2,6}(?=\d{6}$)/, "") || value.replace(/^YT/i, "")
        : value);
      if (!matched) { setError("学号或研题号无法唯一匹配当前学校可选学生，请核对原卷；保存时会再次校验。"); return; }
      setSelections((current) => ({ ...current, [record.id]: matched.id }));
      setMatchedIdentities((current) => ({ ...current, [record.id]: { mode, digits: savedDigits } }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "号码匹配失败"); }
    finally { setSavingId(null); }
  };

  const matchingRecords = (kinds?.length
    ? records.filter((record) => kinds.includes(scanKindOf(record.scanKind)))
    : records)
    .filter((record) => !sheetId || (record.sheetType === "paper" && record.sheetId === sheetId));
  const isException = (record: ScannerPageRecord) => !(record.qrCurrent ?? record.verified) || !record.studentId;
  const exceptions = matchingRecords.filter(isException).length;
  const visibleRecords = exceptionsOnly ? matchingRecords.filter(isException) : matchingRecords;
  // 按归类分组展示：未批扫描→作业和答题卡·答题原图，手阅扫描/订正扫描→试卷和答题卡。
  const groupedRecords = (kinds?.length ? SCAN_KINDS.filter((kind) => kinds.includes(kind)) : SCAN_KINDS)
    .map((kind) => ({ kind, meta: SCAN_KIND_META[kind], records: visibleRecords.filter((record) => scanKindOf(record.scanKind) === kind) }))
    .filter((group) => group.records.length > 0);
  const assist = async (record: ScannerPageRecord) => {
    if (assistedId === record.id) { setAssistedId(null); return; }
    setAssistedId(record.id);
    if (structures[record.id] !== undefined) return;
    try {
      await loadStructure(record);
    } catch (cause) {
      setStructures((current) => ({ ...current, [record.id]: null }));
      setError(cause instanceof Error ? cause.message : "答题卡识别结构加载失败");
    }
  };

  const verify = async (record: ScannerPageRecord) => {
    const confirm = !record.manualVerifiedAt;
    if (confirm && !window.confirm("请先查看原图，确认与当前发布的答题卡版本一致，再进行人工核对。")) return;
    setSavingId(record.id);
    setError("");
    try {
      apply(await scannerService.updatePage(record.id, { manualVerified: confirm }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "人工核对失败"); }
    finally { setSavingId(null); }
  };
  return (
    <section className="rounded-xl border border-ink-100 bg-paper p-5" aria-label={sheetId ? "试卷扫描件详情" : "扫描件处理"}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div><h2 className="font-semibold">扫描件处理（{matchingRecords.length} 张，异常 {exceptions} 张）</h2><p className="text-xs text-ink-500">查看原始图像并核对答题卡版本，匹配学生后确认复查。修改匹配会撤销原复查确认。</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1 text-xs text-ink-600"><input type="checkbox" checked={exceptionsOnly} onChange={(event) => setExceptionsOnly(event.target.checked)} />只看异常</label>
          <Button variant="outline" size="sm" loading={loading} onClick={() => void refresh()}>刷新扫描件</Button>
        </div>
      </div>
      {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
      {!loading && !error && visibleRecords.length === 0 && <p className="py-4 text-sm text-ink-500">{exceptionsOnly ? "没有异常扫描记录" : sheetId ? "这份试卷暂无答题卡扫描记录" : "暂无扫描记录"}</p>}
      {groupedRecords.map((group) => <div key={group.kind} className="mb-4 space-y-3">
        <h3 className="text-sm font-semibold text-ink-800">{group.meta.library} · {group.meta.category}（{group.records.length} 张）</h3>
        <div className="max-h-[42rem] space-y-3 overflow-y-auto">{group.records.map((record) => {
        const structure = structures[record.id];
        const selectedStudentId = selections[record.id] ?? record.studentId ?? "";
        const studentQuery = studentQueries[record.id] ?? (selectedStudentId ? students.find((student) => student.id === selectedStudentId)?.name || "" : "");
        return <div key={record.id} className="grid grid-cols-1 gap-4 rounded-lg border border-ink-100 p-3 lg:grid-cols-[6rem_minmax(15rem,1fr)_minmax(15rem,auto)]">
          <a href={`/api/files/${encodeURIComponent(record.fileId)}`} target="_blank" rel="noreferrer" className="shrink-0"><img src={`/api/files/${encodeURIComponent(record.fileId)}`} alt="扫描卷原图" loading="lazy" className="h-28 w-24 object-contain bg-mist" /></a>
          <div className="min-w-0 flex-1 space-y-1 text-xs text-ink-600">
            <p className="text-sm font-semibold text-ink-900" data-testid={`sheet-title-${record.id}`}>{record.sheetType === "paper" ? "试卷：" : "讲义："}{structure?.title || scannerRecordTitle(record)}</p>
            <p>归类：{SCAN_KIND_META[scanKindOf(record.scanKind)].library} · {SCAN_KIND_META[scanKindOf(record.scanKind)].category}</p>
            <p>{record.qrCurrent ?? record.verified ? (record.manualVerifiedAt ? "已人工确认答题卡版本" : "二维码已核对") : record.qrPayload ? "二维码版本已变化（异常）" : "二维码缺失，待核对"}</p>
            <p>{new Date(record.createdAt).toLocaleString("zh-CN")}</p>
            <p>{record.studentId ? `已关联：${students.find((student) => student.id === record.studentId)?.name || record.studentId}${record.studentClassName ? ` · ${record.studentClassName}` : ""}` : "尚未匹配学生（异常卷）"}</p>
            <p>{record.reviewedAt ? `扫描已复查 · ${new Date(record.reviewedAt).toLocaleString("zh-CN")}` : "已扫描未复查"}</p>
            {record.recognizedIdentity && <p data-testid={`recognized-identity-${record.id}`}>识别{record.recognizedIdentity.mode === "studentNo" ? "学号" : "研题号"}：{record.recognizedIdentity.value} · 请在原图核对位置</p>}
          </div>
          <ScannerIdentityCrops fileId={record.fileId} nameRegion={structure?.nameRegion} numberRegion={structure?.identity.region} />
          <div className="flex flex-wrap items-center gap-2 lg:col-span-full">
            <input className="w-36 rounded-lg border border-ink-200 px-2 py-2 text-sm"
              aria-label={`学号或研题号 ${record.id}`} placeholder="输入学号或研题号" value={numberInputs[record.id] || ""}
              onChange={(event) => setNumberInputs((current) => ({ ...current, [record.id]: event.target.value }))} />
            <Button size="sm" variant="outline" disabled={savingId !== null || !numberInputs[record.id]?.trim()}
              onClick={() => {
                void matchIdentity(record);
              }}>按学号/研题号匹配</Button>
            <Button size="sm" variant="outline" onClick={() => void assist(record)}>
              {assistedId === record.id ? "收起识别" : "图像识别学号/研题号"}
            </Button>
            {record.recognizedRegions?.length ? <Button size="sm" variant="outline" onClick={() => { setRegionsId((id) => id === record.id ? null : record.id); void loadStructure(record).catch((cause) => setError(cause instanceof Error ? cause.message : "答题区域加载失败")); }}>{regionsId === record.id ? "收起答题区域" : "查看答题区域"}</Button> : null}
            <div className="w-full max-w-md sm:w-80">
              <label className="sr-only" htmlFor={`student-combobox-${record.id}`}>匹配学生 {record.id}</label>
              <input id={`student-combobox-${record.id}`} aria-label={`匹配学生 ${record.id}`} list={`student-options-${record.id}`}
                className="w-full rounded-lg border border-ink-200 px-2 py-2 text-sm" placeholder="保留为异常卷：输入或选择学生姓名"
                autoComplete="off" value={studentQuery} onChange={(event) => {
                  const value = event.target.value;
                  const matches = students.filter((student) => student.name.trim() === value.trim());
                  setStudentQueries((current) => ({ ...current, [record.id]: value }));
                  setSelections((current) => ({ ...current, [record.id]: matches.length === 1 ? matches[0].id : "" }));
                  setMatchedIdentities((current) => { const next = { ...current }; delete next[record.id]; return next; });
                }} />
              <datalist id={`student-options-${record.id}`}>{students.map((student) => <option key={student.id} value={student.name}>{student.yantiNumber || student.studentNo || "无学号"}</option>)}</datalist>
              {studentQuery && !selectedStudentId && <p role="status" className="mt-1 text-xs text-amber-700">未唯一匹配到学生，保存后仍为异常卷；请核对原卷后选择正确学生。</p>}
            </div>
            <Button size="sm" onClick={() => void assign(record)} disabled={savingId !== null} loading={savingId === record.id}>保存匹配</Button>
            {(record.manualVerifiedAt || !(record.qrCurrent ?? record.verified)) && <Button size="sm" variant="outline" disabled={savingId !== null} onClick={() => void verify(record)}>{record.manualVerifiedAt ? "撤销人工核对" : "人工核对答题卡"}</Button>}
            <Button size="sm" variant="outline" disabled={savingId !== null || !(selections[record.id] ?? record.studentId)} onClick={() => void review(record)}>{record.reviewedAt ? "撤销复查" : "确认复查"}</Button>
            {record.sheetType === "paper" && <Button size="sm" variant="outline" onClick={() => setGradingId((id) => id === record.id ? null : record.id)}>{gradingId === record.id ? "收起评分草稿" : `评分复核草稿${record.gradingEntries?.length ? `（${record.gradingEntries.length}题）` : ""}`}</Button>}
          </div>
          {assistedId === record.id && <div className="lg:col-span-full"><ScannerYantiImageAssistant fileId={record.fileId} schoolCode={yantiSchoolCode}
            structure={structures[record.id]}
            onAdopt={(number) => {
              setNumberInputs((current) => ({ ...current, [record.id]: number }));
              setAssistedId(null);
            }} /></div>}
          {gradingId === record.id && <div className="lg:col-span-full"><ScannerGradeDraftEditor record={record} onUpdated={apply} /></div>}
          {regionsId === record.id && structures[record.id] && <div className="lg:col-span-full"><ScannerAnswerRegions fileId={record.fileId} structure={structures[record.id]!} /></div>}
        </div>;
        })}</div>
      </div>)}
    </section>
  );
}
