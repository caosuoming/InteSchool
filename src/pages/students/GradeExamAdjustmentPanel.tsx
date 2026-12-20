import { useEffect, useMemo, useState } from "react";
import { Copy, Download, History, Printer, Save, Search, Send, SlidersHorizontal, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { isAssignableGradeSubject } from "@/lib/grade-subjects";
import { gradeAttendance } from "@/lib/grade-statistics";
import { gradeService } from "@/services/grade";
import { toast } from "@/stores/ui";
import type {
  GradeExam,
  GradeScoreAdjustmentKind,
  GradeScoreRecord,
  GradeTeacherOption,
} from "@/types";

interface GradeExamAdjustmentPanelProps {
  exam: GradeExam;
  onExamUpdated: (exam: GradeExam) => void;
  onSaveStatistics?: () => Promise<void>;
  statisticsSavedAt?: string;
  statisticsSaving?: boolean;
  onDownloadTablesOneToFive?: () => Promise<void>;
  onPrintTablesOneToFive?: () => void;
  readOnly?: boolean;
  teachers?: GradeTeacherOption[];
  canManageAccess?: boolean;
}

function scoreText(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "";
}

function displayScore(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "—";
}

function ScoreEditor({
  label,
  value,
  disabled,
  hint,
  onCommit,
}: {
  label: string;
  value: number | null | undefined;
  disabled: boolean;
  hint?: string;
  onCommit: (value: number | null) => Promise<void>;
}) {
  const [draft, setDraft] = useState(scoreText(value));

  useEffect(() => {
    setDraft(scoreText(value));
  }, [value]);

  const commit = async () => {
    const trimmed = draft.trim();
    const next = trimmed === "" ? null : Number(trimmed);
    if (next !== null && !Number.isFinite(next)) {
      toast.error("请输入有效成绩");
      setDraft(scoreText(value));
      return;
    }
    const current = typeof value === "number" ? value : null;
    if (current === next) return;
    try {
      await onCommit(next);
    } catch {
      setDraft(scoreText(value));
    }
  };

  const editorWidth = Math.min(9, Math.max(5.5, 3.75 + draft.length * 0.55));

  return (
    <div className="shrink-0" style={{ width: `${editorWidth}rem` }}>
      <Input
        label={label}
        type="number"
        step="0.01"
        min={-1000}
        max={1000}
        value={draft}
        disabled={disabled}
        hint={hint}
        className="px-2 py-1.5 text-sm tabular-nums"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
    </div>
  );
}

function studentLabel(record: GradeScoreRecord): string {
  const suffix = [record.className, record.studentNo].filter(Boolean).join(" · ");
  return suffix ? `${record.studentName} · ${suffix}` : record.studentName;
}

function hasNumericScore(record: GradeScoreRecord, subject: string): boolean {
  return [
    record.scores[subject],
    record.sourceAssignedScores?.[subject],
    record.assignedScores[subject],
  ].some((value) => typeof value === "number" && Number.isFinite(value));
}

function inferSelectedSubjects(subjectSelection: string | undefined): Set<string> {
  const selected = new Set(["语文", "数学", "英语"]);
  if (!subjectSelection) return selected;
  const aliases: Array<[string, string]> = [
    ["物", "物理"],
    ["化", "化学"],
    ["生", "生物"],
    ["政", "政治"],
    ["史", "历史"],
    ["地", "地理"],
  ];
  aliases.forEach(([alias, subject]) => {
    if (subjectSelection.includes(alias) || subjectSelection.includes(subject)) selected.add(subject);
  });
  return selected;
}

function visibleSubjectsForRecord(exam: GradeExam, record: GradeScoreRecord): string[] {
  const subjectSelection = record.subjectSelection?.trim();
  if (!subjectSelection) return exam.subjects;
  const selected = inferSelectedSubjects(subjectSelection);
  return exam.subjects.filter((subject) =>
    selected.has(subject) || hasNumericScore(record, subject),
  );
}

export function GradeExamAdjustmentPanel({
  exam,
  onExamUpdated,
  onSaveStatistics,
  statisticsSavedAt,
  statisticsSaving = false,
  onDownloadTablesOneToFive,
  onPrintTablesOneToFive,
  readOnly = false,
  teachers = [],
  canManageAccess = false,
}: GradeExamAdjustmentPanelProps) {
  const [examName, setExamName] = useState(exam.name);
  const [examDate, setExamDate] = useState(exam.examDate || "");
  const [examRemark, setExamRemark] = useState(exam.examRemark || "");
  const [metadataSaving, setMetadataSaving] = useState(false);
  const [accessPassword, setAccessPassword] = useState("");
  const [accessSaving, setAccessSaving] = useState(false);
  const [oneTimePassword, setOneTimePassword] = useState("");
  const [exemptTeacherId, setExemptTeacherId] = useState("");
  const [exemptTeacherIds, setExemptTeacherIds] = useState<string[]>(exam.accessControl?.exemptTeacherIds || []);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [savingScore, setSavingScore] = useState<string | null>(null);
  const [publicationSaving, setPublicationSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [publishToParents, setPublishToParents] = useState(Boolean(exam.publication?.publishToParents));
  const published = Boolean(exam.publication);
  const shareUrl = exam.publication
    ? `${window.location.origin}/grade-reports/${exam.publication.shareToken}`
    : "";
  const savedExemptTeacherIds = exam.accessControl?.exemptTeacherIds || [];
  const exemptChanged = exemptTeacherIds.length !== savedExemptTeacherIds.length
    || exemptTeacherIds.some((id) => !savedExemptTeacherIds.includes(id));

  useEffect(() => {
    setExemptTeacherIds([...(exam.accessControl?.exemptTeacherIds || [])]);
    setExemptTeacherId("");
  }, [exam.id, exam.accessControl?.exemptTeacherIds]);

  useEffect(() => {
    setExamName(exam.name);
    setExamDate(exam.examDate || "");
    setExamRemark(exam.examRemark || "");
    setPublishToParents(Boolean(exam.publication?.publishToParents));
    setAccessPassword("");
    setOneTimePassword("");
  }, [exam.id, exam.name, exam.examDate, exam.examRemark, exam.publication?.publishToParents]);

  useEffect(() => {
    if (selectedStudentId && !exam.records.some((record) => record.studentId === selectedStudentId)) {
      setSelectedStudentId("");
    }
  }, [exam.records, selectedStudentId]);

  useEffect(() => {
    setSelectedStudentId("");
    setStudentSearch("");
  }, [exam.id]);

  const records = useMemo(
    () => [...exam.records].sort((left, right) =>
      left.className.localeCompare(right.className, "zh-CN", { numeric: true })
      || left.studentName.localeCompare(right.studentName, "zh-CN")
      || left.studentNo.localeCompare(right.studentNo, "zh-CN")),
    [exam.records],
  );
  const absentStudents = useMemo(() => records.flatMap((record) => {
    if (record.includeInStatistics === false) return [];
    const attendance = gradeAttendance(record, exam.subjects, exam.settings);
    if (attendance.complete) return [];
    const subjects = [...attendance.missingSubjects];
    if (attendance.missingElectiveCount > 0) {
      subjects.push(`选考科目待确认（${attendance.missingElectiveCount} 科）`);
    }
    return [{ record, subjects }];
  }), [records, exam.subjects, exam.settings]);
  const selectedRecord = records.find((record) => record.studentId === selectedStudentId) || null;
  const searchResults = useMemo(() => {
    const keyword = studentSearch.trim().toLowerCase();
    if (!keyword) return [];
    return records.filter((record) =>
      record.studentName.toLowerCase().includes(keyword)
      || record.studentNo.toLowerCase().includes(keyword)
      || record.className.toLowerCase().includes(keyword),
    ).slice(0, 20);
  }, [records, studentSearch]);
  const history = useMemo(
    () => [...(exam.scoreAdjustments || [])].reverse(),
    [exam.scoreAdjustments],
  );
  const visibleSubjects = useMemo(
    () => selectedRecord ? visibleSubjectsForRecord(exam, selectedRecord) : [],
    [exam, selectedRecord],
  );

  const saveMetadata = async () => {
    if (readOnly) return;
    if (!examName.trim()) {
      toast.error("请填写考试名称");
      return;
    }
    setMetadataSaving(true);
    try {
      const updated = await gradeService.updateExamMetadata(exam.id, {
        name: examName,
        examDate: examDate || undefined,
        examRemark,
      });
      onExamUpdated(updated);
      toast.success("考试信息已保存", "后续统计表表头已同步更新");
    } catch (error) {
      toast.error("保存考试信息失败", error instanceof Error ? error.message : undefined);
    } finally {
      setMetadataSaving(false);
    }
  };

  const saveAccess = async (patch: { password?: string | null; exemptTeacherIds?: string[] }) => {
    setAccessSaving(true);
    try {
      const updated = await gradeService.setExamAccess(exam.id, patch);
      onExamUpdated(updated);
      setAccessPassword("");
      setOneTimePassword("");
      toast.success("访问控制已保存");
    } catch (error) {
      toast.error("访问控制保存失败", error instanceof Error ? error.message : undefined);
    } finally {
      setAccessSaving(false);
    }
  };

  const generateOneTime = async () => {
    setAccessSaving(true);
    try {
      setOneTimePassword(await gradeService.createExamOneTimePassword(exam.id));
    } catch (error) {
      toast.error("生成一次性密码失败", error instanceof Error ? error.message : undefined);
    } finally {
      setAccessSaving(false);
    }
  };

  const publishResults = async () => {
    if (readOnly) return;
    setPublicationSaving(true);
    try {
      const updated = publishToParents
        ? await gradeService.publishExamResults(exam.id, { publishToParents: true })
        : await gradeService.publishExamResults(exam.id);
      onExamUpdated(updated);
      toast.success(
        "成绩已发布",
        publishToParents ? "已同步开放给已授权家长账号" : "任课教师和班主任可按权限查看，分享链接已生成",
      );
    } catch (error) {
      toast.error("发布成绩失败", error instanceof Error ? error.message : undefined);
    } finally {
      setPublicationSaving(false);
    }
  };

  const unpublishResults = async () => {
    if (readOnly) return;
    setPublicationSaving(true);
    try {
      const updated = await gradeService.unpublishExamResults(exam.id);
      onExamUpdated(updated);
      toast.success("已撤回发布", "原分享链接已失效，可以继续修改后重新发布");
    } catch (error) {
      toast.error("撤回发布失败", error instanceof Error ? error.message : undefined);
    } finally {
      setPublicationSaving(false);
    }
  };

  const copyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("分享链接已复制");
    } catch {
      toast.error("复制失败", "请手动复制分享链接");
    }
  };

  const download = async () => {
    if (!onDownloadTablesOneToFive) return;
    setDownloading(true);
    try {
      await onDownloadTablesOneToFive();
      toast.success("表一至表五已下载");
    } catch (error) {
      toast.error("下载失败", error instanceof Error ? error.message : undefined);
    } finally {
      setDownloading(false);
    }
  };

  const saveScore = async (
    subject: string,
    kind: GradeScoreAdjustmentKind,
    value: number | null,
  ) => {
    if (!selectedRecord || readOnly) return;
    const key = `${selectedRecord.studentId}:${subject}:${kind}`;
    setSavingScore(key);
    try {
      const updated = await gradeService.adjustExamScore(
        exam.id,
        selectedRecord.studentId,
        subject,
        kind,
        value,
      );
      onExamUpdated(updated);
      toast.success("成绩微调已保存", `${selectedRecord.studentName} · ${subject}`);
    } catch (error) {
      toast.error("成绩修改失败", error instanceof Error ? error.message : undefined);
      throw error;
    } finally {
      setSavingScore(null);
    }
  };

  return (
    <>
      <Card className="overflow-hidden p-0">
        <div className="border-b border-ink-100 p-5">
          <h2 className="font-medium text-ink-900">考试信息</h2>
          <p className="mt-1 text-xs text-ink-500">管理考试基本信息与成绩访问权限。</p>
        </div>
      <div className="grid gap-3 border-b border-ink-100 p-5 md:grid-cols-[minmax(0,1fr)_13rem_auto] md:items-end">
        <Input
          label="考试名称"
          value={examName}
          disabled={published || readOnly}
          onChange={(event) => setExamName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void saveMetadata();
          }}
        />
        <Input
          label="考试时间"
          type="date"
          value={examDate}
          disabled={published || readOnly}
          onChange={(event) => setExamDate(event.target.value)}
        />
        <Button variant="outline" onClick={() => void saveMetadata()} loading={metadataSaving} disabled={published || readOnly}>
          保存考试信息
        </Button>
        <div className="md:col-span-3">
          <Textarea
            label="考试备注"
            value={examRemark}
            maxLength={2000}
            rows={3}
            disabled={published || readOnly}
            placeholder="例如：部分班级或学科使用了不同试卷"
            hint="最多 2000 字，保存后显示在成绩统计各表下方及导出表格中。"
            onChange={(event) => setExamRemark(event.target.value)}
          />
        </div>
      </div>

        <div className="space-y-4 border-t border-ink-100 p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-ink-900">访问控制</h3>
            <span className="text-xs text-ink-500">{exam.accessControl?.passwordProtected ? "已启用密码" : "未设置密码"}</span>
          </div>
          {canManageAccess ? (
            <>
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-56 flex-1"><Input label="访问密码（设置或修改）" type="password" autoComplete="new-password" value={accessPassword}
                  placeholder="至少 6 个字符" onChange={(event) => setAccessPassword(event.target.value)} /></div>
                <Button variant="outline" disabled={accessSaving || accessPassword.length < 6}
                  onClick={() => void saveAccess({ password: accessPassword })}>保存密码</Button>
                {exam.accessControl?.passwordProtected && <Button variant="ghost" disabled={accessSaving}
                  onClick={() => void saveAccess({ password: null })}>删除密码</Button>}
              </div>
              {exam.accessControl?.passwordProtected && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" disabled={accessSaving} onClick={() => void generateOneTime()}>生成一次性密码</Button>
                  {oneTimePassword && <code className="rounded bg-ink-50 px-3 py-2 font-mono text-sm select-all">{oneTimePassword}</code>}
                  <p className="w-full text-xs text-ink-500">每个一次性密码只能验证一次。关闭网页后重新打开，需要输入新密码。</p>
                </div>
              )}
              <label className="block text-sm font-medium text-ink-700">免密访问用户</label>
              <p className="text-xs text-ink-500">名单中的本校教师可以直接查看该成绩统计，无需输入访问密码。修改名单后请保存。</p>
              <div className="flex items-end gap-2">
                <div className="min-w-56 flex-1"><Select aria-label="选择免密用户" value={exemptTeacherId} placeholder="选择本校教师" options={teachers
                  .filter((teacher) => teacher.id !== exam.teacherId && !exemptTeacherIds.includes(teacher.id))
                  .map((teacher) => ({ value: teacher.id, label: `${teacher.name} · ${teacher.subject}` }))}
                  onChange={(event) => setExemptTeacherId(event.target.value)} /></div>
                <Button variant="outline" disabled={!exemptTeacherId || accessSaving} onClick={() => {
                  setExemptTeacherIds((ids) => [...ids, exemptTeacherId]);
                  setExemptTeacherId("");
                }}>添加</Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {exemptTeacherIds.map((id) => (
                  <span key={id} className="inline-flex items-center gap-2 rounded border border-ink-100 px-2 py-1 text-xs">
                    {teachers.find((teacher) => teacher.id === id)?.name || id}
                    <button type="button" aria-label={`移除免密用户 ${id}`} disabled={accessSaving}
                      onClick={() => setExemptTeacherIds((ids) => ids.filter((value) => value !== id))}>×</button>
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" disabled={!exemptChanged || accessSaving} loading={accessSaving}
                  onClick={() => void saveAccess({ exemptTeacherIds })}>保存免密用户</Button>
                {exemptChanged && <span className="text-xs text-amber-700">有未保存的修改</span>}
              </div>
            </>
          ) : <p className="text-sm text-ink-500">仅上传者可以修改访问控制。</p>}
        </div>
      </Card>
      <Card className="overflow-hidden p-0">
      <div className="border-b border-ink-100 px-5 py-4">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-amber-50 p-2 text-amber-700">
            <SlidersHorizontal className="h-4 w-4" />
          </div>
          <div>
            <div className="font-medium text-ink-900">学生成绩微调与发布</div>
            <div className="mt-0.5 text-xs text-ink-500">
              {readOnly
                ? "当前成绩统计为只读；仅创建者或学校管理员可以修改。"
                : "考试名称和时间会同步到后续统计表；成绩修改后自动重算赋分、总分与排名。"}
            </div>
          </div>
        </div>
      </div>

      <div className="border-b border-ink-100 bg-ink-50/40 p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-medium text-ink-900">
              {published ? "成绩已发布" : "成绩尚未发布"}
              {exam.publication && (
                <span className="text-xs font-normal text-ink-400">
                  {new Date(exam.publication.publishedAt).toLocaleString("zh-CN")} · {exam.publication.publishedByName}
                </span>
              )}
            </div>
            <div className="mt-1 text-xs text-ink-500">
              发布后，任课教师仅查看任教学科和学生，班主任可查看本班全科；公开链接只展示四张聚合统计表。
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {statisticsSavedAt && <span className="self-center text-xs text-emerald-700">已独立保存：{new Date(statisticsSavedAt).toLocaleString("zh-CN")}</span>}
            {onSaveStatistics && (
              <Button variant="gold" disabled={statisticsSaving || readOnly} loading={statisticsSaving} onClick={() => void onSaveStatistics()}>
                <Save className="h-4 w-4" />保存本次成绩统计
              </Button>
            )}
            {onDownloadTablesOneToFive && (
              <Button
                variant="outline"
                onClick={() => void download()}
                loading={downloading}
                disabled={downloading}
              >
                <Download className="h-4 w-4" />一键下载表一-表五
              </Button>
            )}
            {onPrintTablesOneToFive && (
              <Button variant="outline" onClick={onPrintTablesOneToFive}>
                <Printer className="h-4 w-4" />一键打印表一-表五
              </Button>
            )}
            <Button
              variant={published ? "outline" : "gold"}
              onClick={() => void (published ? unpublishResults() : publishResults())}
              loading={publicationSaving}
              disabled={readOnly}
            >
              {published ? <Undo2 className="h-4 w-4" /> : <Send className="h-4 w-4" />}
              {published ? "撤回发布" : "发布"}
            </Button>
          </div>
        </div>
        {!published && (
          <label className="mt-3 inline-flex items-center gap-2 text-sm text-ink-700">
            <input
              type="checkbox"
              checked={publishToParents}
              disabled={readOnly}
              onChange={(event) => setPublishToParents(event.target.checked)}
            />
            同步发布给家长
          </label>
        )}
        {published && exam.publication?.publishToParents && (
          <div className="mt-2 text-xs text-emerald-700">本次成绩已同步开放给家长账号。</div>
        )}
        {published && (
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Input aria-label="成绩分享链接" value={shareUrl} readOnly className="font-mono text-xs" />
            <Button variant="outline" onClick={() => void copyShareUrl()}>
              <Copy className="h-4 w-4" />复制链接
            </Button>
          </div>
        )}
      </div>

      <div className="border-b border-ink-100 p-5" aria-label="缺考学生与学科">
        <div className="flex items-center justify-between gap-3">
          <div className="font-medium text-ink-900">缺考学生与学科</div>
          <span className="text-xs text-ink-500">{absentStudents.length} 人</span>
        </div>
        <p className="mt-1 text-xs text-ink-500">
          未选考的选修科目不算缺考；零分视为已参考；按配置3 的考试门数，有成绩科目数达到门数即视为已参考。缺考学生不参与总分、总分排名和班级总分平均。
        </p>
        {absentStudents.length === 0 ? (
          <p className="mt-3 text-sm text-ink-500">未发现缺考学生</p>
        ) : (
          <div className="mt-3 max-h-64 overflow-y-auto rounded-lg border border-ink-100">
            <table className="w-full min-w-[460px] text-sm">
              <thead className="sticky top-0 bg-ink-50 text-xs text-ink-600">
                <tr><th className="px-3 py-2 text-left font-medium">学生</th><th className="px-3 py-2 text-left font-medium">缺考学科</th></tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {absentStudents.map(({ record, subjects }) => (
                  <tr key={record.studentId}>
                    <td className="px-3 py-2">
                      <button type="button" className="text-left font-medium text-ink-800 hover:underline"
                        onClick={() => setSelectedStudentId(record.studentId)}>
                        {record.studentName}
                      </button>
                      <div className="text-xs text-ink-500">{record.className} · {record.studentNo || "无学号"}</div>
                    </td>
                    <td className="px-3 py-2 text-ink-700">{subjects.join("、")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="space-y-4 border-b border-ink-100 p-5">
        <div>
          <div className="font-medium text-ink-900">学生成绩微调</div>
          <div className="mt-0.5 text-xs text-ink-500">
            {readOnly
              ? "当前成绩统计为只读；可查看学生成绩和修改记录。"
              : published
                ? "当前成绩已发布；请先撤回发布，再继续修改学生成绩。"
                : "可下拉选择或搜索学生。缺考科目留空，填 0 表示实际得 0 分；修改后失焦即保存。系统按规则计算的赋分不显示，导入表中已有的赋分可直接调整。"}
          </div>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <Select
            label="选择学生"
            value={selectedStudentId}
            onChange={(event) => setSelectedStudentId(event.target.value)}
            placeholder="选择学生"
            options={records.map((record) => ({ value: record.studentId, label: studentLabel(record) }))}
          />
          <div className="relative">
            <Input
              label="搜索学生"
              value={studentSearch}
              onChange={(event) => setStudentSearch(event.target.value)}
              placeholder="输入姓名、学号或班级"
              className="pl-9"
            />
            <Search className="pointer-events-none absolute left-3 top-[2.65rem] h-4 w-4 text-ink-400" />
            {studentSearch.trim() && (
              <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-auto rounded-lg border border-ink-200 bg-paper p-1 shadow-lg">
                {searchResults.map((record) => (
                  <button
                    key={record.studentId}
                    type="button"
                    onClick={() => {
                      setSelectedStudentId(record.studentId);
                      setStudentSearch("");
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left hover:bg-ink-50"
                  >
                    <span className="text-sm font-medium text-ink-800">{record.studentName}</span>
                    <span className="text-xs text-ink-400">{record.className} · {record.studentNo || "无学号"}</span>
                  </button>
                ))}
                {searchResults.length === 0 && (
                  <div className="px-3 py-4 text-center text-xs text-ink-400">未找到学生</div>
                )}
              </div>
            )}
          </div>
        </div>

        {selectedRecord ? (
          <div
            aria-label="各科成绩"
            className="flex gap-2 overflow-x-auto pb-1"
          >
            {visibleSubjects.map((subject) => {
              const hasImportedAssignedScore = typeof selectedRecord.sourceAssignedScores?.[subject] === "number";
              const usesAssignedScore = hasImportedAssignedScore || (
                isAssignableGradeSubject(subject)
                && Object.prototype.hasOwnProperty.call(exam.settings.assignmentRules, subject)
              );
              const rawKey = `${selectedRecord.studentId}:${subject}:raw`;
              const assignedKey = `${selectedRecord.studentId}:${subject}:assigned`;
              return (
                <div
                  key={subject}
                  aria-label={`${subject}成绩`}
                  className="w-fit shrink-0 rounded-lg border border-ink-200 bg-ink-50/30 p-2"
                >
                  <div className="mb-1.5 text-xs font-medium text-ink-800">{subject}</div>
                  <div className="flex gap-2">
                    <ScoreEditor
                      label={usesAssignedScore ? "原始分" : "成绩"}
                      value={selectedRecord.scores[subject]}
                      disabled={published || readOnly || savingScore !== null}
                      onCommit={(value) => saveScore(subject, "raw", value)}
                    />
                    {hasImportedAssignedScore && (
                      <ScoreEditor
                        label="赋分"
                        value={selectedRecord.assignedScores[subject]}
                        disabled={published || readOnly || savingScore !== null}
                        hint="导入赋分"
                        onCommit={(value) => saveScore(subject, "assigned", value)}
                      />
                    )}
                  </div>
                  {(savingScore === rawKey || savingScore === assignedKey) && (
                    <div className="mt-2 text-[11px] text-ink-400">正在保存并重新计算…</div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-ink-200 py-8 text-center text-sm text-ink-400">
            {records.length > 0 ? "请选择学生查看并微调成绩" : "当前考试没有可修改的学生成绩"}
          </div>
        )}
      </div>

      <div>
        <div className="flex items-center gap-2 border-b border-ink-100 px-5 py-3 text-sm font-medium text-ink-900">
          <History className="h-4 w-4 text-ink-500" />
          修改记录
        </div>
        {history.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-ink-400">暂无成绩微调记录</div>
        ) : (
          <div className="max-h-72 overflow-auto">
            <table className="min-w-[760px] w-full text-xs">
              <thead className="sticky top-0 bg-ink-50 text-ink-500">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">修改时间</th>
                  <th className="px-4 py-2.5 text-left font-medium">学生</th>
                  <th className="px-4 py-2.5 text-left font-medium">科目</th>
                  <th className="px-4 py-2.5 text-left font-medium">口径</th>
                  <th className="px-4 py-2.5 text-right font-medium">修改前成绩</th>
                  <th className="px-4 py-2.5 text-right font-medium">修改后成绩</th>
                  <th className="px-4 py-2.5 text-left font-medium">修改人</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {history.map((item) => (
                  <tr key={item.id}>
                    <td className="whitespace-nowrap px-4 py-2.5 text-ink-500">{new Date(item.changedAt).toLocaleString("zh-CN")}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-ink-800">{item.studentName}</div>
                      <div className="text-[11px] text-ink-400">{item.className} · {item.studentNo || "无学号"}</div>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-ink-700">{item.subject}</td>
                    <td className="px-4 py-2.5 text-ink-500">{item.kind === "raw" ? "原始分" : "赋分"}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-ink-500">{displayScore(item.previousValue)}</td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums text-ink-800">{displayScore(item.nextValue)}</td>
                    <td className="px-4 py-2.5 text-ink-600">{item.changedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
    </>
  );
}
