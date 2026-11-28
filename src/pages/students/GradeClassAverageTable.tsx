import { GradeReportNotes } from "./GradeReportNotes";
import { buildGradeReportNotes } from "@/lib/grade-report-notes";
import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Download,
  Plus,
  Trash2,
  RotateCcw,
  SlidersHorizontal,
  Table2,
} from "lucide-react";
import type {
  GradeClassAverageOptions,
  GradeClassAverageSubjectScoreMode,
  GradeCustomTotalScore,
  GradeCustomClassDifference,
  GradeExam,
  GradeExamSettings,
  GradeImportContext,
  GradeStatisticsTemplate,
} from "@/types";
import {
  buildDefaultClassAverageOptions,
  buildGradeClassAverageReport,
  classAverageScoreCellValue,
  classAverageOverallLabel,
  formatGradeClassRangeLabel,
  resolveClassAverageOptions,
} from "@/lib/grade-class-average";
import { exportGradeClassAverageReport } from "@/lib/grade-spreadsheet";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { toast } from "@/stores/ui";
import { useAuthStore } from "@/stores/auth";
import { quotaService } from "@/services/quota";
import { cn } from "@/lib/utils";
import { isAssignableGradeSubject } from "@/lib/grade-subjects";

interface GradeClassAverageTableProps {
  exam: GradeExam;
  settings: GradeExamSettings;
  template: GradeStatisticsTemplate;
  context: GradeImportContext;
  onChange: (settings: GradeExamSettings) => void;
  onAutoSave?: (settings: GradeExamSettings) => void | Promise<void>;
}

function displayScore(
  values: { raw: number | null; assigned: number | null },
  mode: GradeClassAverageSubjectScoreMode,
): string {
  const value = classAverageScoreCellValue(values, mode);
  return typeof value === "number" ? value.toFixed(2) : value || "—";
}

export function GradeClassAverageTable({
  exam,
  settings,
  template,
  context,
  onChange,
  onAutoSave,
}: GradeClassAverageTableProps) {
  const [adjusting, setAdjusting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const effectiveTemplate = useMemo(
    () => settings.templates.find((item) => item.id === template.id) || template,
    [settings.templates, template],
  );
  const resolvedOptions = useMemo(
    () => resolveClassAverageOptions(
      exam,
      context,
      effectiveTemplate.classAverageOptions,
      effectiveTemplate.scoreMode,
    ),
    [context, effectiveTemplate.classAverageOptions, effectiveTemplate.scoreMode, exam],
  );
  const report = useMemo(
    () => buildGradeClassAverageReport(exam, effectiveTemplate, context, settings),
    [context, effectiveTemplate, exam, settings],
  );

  const updateOptions = (patch: Partial<GradeClassAverageOptions>) => {
    const nextOptions: GradeClassAverageOptions = {
      ...resolvedOptions,
      ...patch,
      classCategories: {
        ...resolvedOptions.classCategories,
        ...patch.classCategories,
      },
      classLabels: {
        ...resolvedOptions.classLabels,
        ...patch.classLabels,
      },
      subjectScoreModes: {
        ...resolvedOptions.subjectScoreModes,
        ...Object.fromEntries(Object.entries(patch.subjectScoreModes || {}).map(([classId, modes]) => [
          classId,
          {
            ...resolvedOptions.subjectScoreModes?.[classId],
            ...modes,
          },
        ])),
      },
    };
    const nextSettings = {
      ...settings,
      templates: settings.templates.map((item) => item.id === effectiveTemplate.id
        ? { ...item, classAverageOptions: nextOptions }
        : item),
    };
    onChange(nextSettings);
    if (patch.customDifferences !== undefined) void onAutoSave?.(nextSettings);
  };

  const updateCustomTotals = (totals: GradeCustomTotalScore[]) => updateOptions({ customTotals: totals });
  const addCustomTotal = () => {
    if ((resolvedOptions.customTotals?.length || 0) >= 12 || exam.subjects.length === 0) return;
    updateCustomTotals([
      ...(resolvedOptions.customTotals || []),
      {
        id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        name: `个性化总分${(resolvedOptions.customTotals?.length || 0) + 1}`,
        subjects: [...exam.subjects],
        scoreMode: resolvedOptions.totalScoreMode || effectiveTemplate.scoreMode,
      },
    ]);
  };
  const patchCustomTotal = (id: string, patch: Partial<GradeCustomTotalScore>) => {
    updateCustomTotals((resolvedOptions.customTotals || []).map((total) => total.id === id ? { ...total, ...patch } : total));
  };

  const updateCustomDifferences = (items: GradeCustomClassDifference[]) =>
    updateOptions({ customDifferences: items });

  const addCustomDifference = () => {
    const available = classRows.filter((row) => !(resolvedOptions.hiddenClassIds || []).includes(row.classId));
    if (available.length < 2 || (resolvedOptions.customDifferences?.length || 0) >= 12) return;
    updateCustomDifferences([
      ...(resolvedOptions.customDifferences || []),
      {
        id: `difference-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        classIds: available.slice(0, 2).map((row) => row.classId),
        afterClassId: available[1].classId,
      },
    ]);
  };

  const patchCustomDifference = (id: string, patch: Partial<GradeCustomClassDifference>) => {
    updateCustomDifferences((resolvedOptions.customDifferences || []).map((item) =>
      item.id === id ? { ...item, ...patch } : item
    ));
  };

  const moveScoreColumn = (key: string, delta: -1 | 1) => {
    const order = report.columns.map((column) => column.key);
    const index = order.indexOf(key);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    updateOptions({ scoreColumnOrder: order });
  };

  const moveClass = (classId: string, delta: -1 | 1) => {
    const order = [...(resolvedOptions.classOrder || [])];
    const index = order.indexOf(classId);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    updateOptions({ classOrder: order });
  };

  const toggleClass = (classId: string) => {
    const hidden = new Set(resolvedOptions.hiddenClassIds || []);
    if (hidden.has(classId)) hidden.delete(classId);
    else hidden.add(classId);
    updateOptions({ hiddenClassIds: [...hidden] });
  };

  const reset = () => {
    updateOptions(buildDefaultClassAverageOptions(exam, context, effectiveTemplate.scoreMode));
    toast.success("已恢复默认表格布局");
  };

  const toggleSubjectScoreMode = (
    classId: string,
    subject: string,
    scoreMode: "raw" | "assigned",
    checked: boolean,
  ) => {
    const current = resolvedOptions.subjectScoreModes?.[classId]?.[subject] || effectiveTemplate.scoreMode;
    let showRaw = current === "raw" || current === "both";
    let showAssigned = current === "assigned" || current === "both";
    if (scoreMode === "raw") showRaw = checked;
    else showAssigned = checked;
    if (!showRaw && !showAssigned) return;
    const nextMode: GradeClassAverageSubjectScoreMode = showRaw && showAssigned
      ? "both"
      : showRaw
        ? "raw"
        : "assigned";
    updateOptions({ subjectScoreModes: { [classId]: { [subject]: nextMode } } });
  };

  const exportReport = async () => {
    setExporting(true);
    try {
      const teacherId = useAuthStore.getState().teacher?.id;
      if (!teacherId) throw new Error("请先登录");
      await quotaService.consumeExamUsage(teacherId, "gradeStatistics");
      await exportGradeClassAverageReport(report, exam.name, buildGradeReportNotes(exam, settings));
      toast.success("班级平均分表已导出");
    } catch (error) {
      toast.error("导出失败", error instanceof Error ? error.message : undefined);
    } finally {
      setExporting(false);
    }
  };

  const classRows = useMemo(() => {
    const byClass = new Map(report.groups.flatMap((group) => group.rows.map((row) => [row.classId, row])));
    return (resolvedOptions.classOrder || [])
      .map((classId) => byClass.get(classId) || {
        classId,
        className: context.classes.find((item) => item.id === classId)?.name || classId,
      })
      .filter(Boolean);
  }, [context.classes, report.groups, resolvedOptions.classOrder]);

  const configurableSubjects = useMemo(
    () => report.subjects.filter(isAssignableGradeSubject),
    [report.subjects],
  );

  const setSubjectScoreModeForAllClasses = (
    subject: string,
    mode: GradeClassAverageSubjectScoreMode,
  ) => {
    updateOptions({
      subjectScoreModes: Object.fromEntries(classRows.map((row) => [
        row.classId,
        { [subject]: mode },
      ])),
    });
  };

  const bulkSubjectScoreMode = (subject: string): GradeClassAverageSubjectScoreMode | "" => {
    const modes = classRows.map((row) => (
      resolvedOptions.subjectScoreModes?.[row.classId]?.[subject] || effectiveTemplate.scoreMode
    ));
    if (modes.length === 0) return "";
    return modes.every((mode) => mode === modes[0]) ? modes[0] : "";
  };

  const renderCustomDifferenceRow = (
    item: (typeof report.customDifferences)[number],
    outsideGroup = false,
  ) => (
    <tr key={item.id} className="bg-amber-100/60" data-testid="custom-class-difference-row">
      {outsideGroup && <td className="border border-ink-300 bg-amber-100/40" />}
      <td className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-medium">{item.label}</td>
      <td className="border border-ink-300 px-3 py-2" />
      {report.columns.map((column) => (
        <td key={column.key} className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center tabular-nums">
          {column.kind === "subject"
            ? displayScore(item.difference.subjectValues[column.subject!], item.subjectScoreModes[column.subject!])
            : column.kind === "total"
              ? displayScore(item.difference.totalValues, report.options.totalScoreMode || effectiveTemplate.scoreMode)
              : item.difference.customValues[column.customId!]?.toFixed(2) ?? "—"}
        </td>
      ))}
    </tr>
  );

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-col gap-3 border-b border-ink-100 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-blue-50 p-2 text-blue-700">
            <Table2 className="h-4 w-4" />
          </div>
          <div>
            <div className="font-medium text-ink-900">表一、班级平均分统计表</div>
            <div className="mt-0.5 text-xs text-ink-500">
              数据来自“{exam.name}”已上传成绩；平均分自动计算，表格布局可调整后随年级配置保存。
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setAdjusting((value) => !value)}>
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {adjusting ? "收起调整" : "调整表格"}
          </Button>
          <Button variant="outline" size="sm" onClick={exportReport} loading={exporting}>
            <Download className="h-3.5 w-3.5" />导出 Excel
          </Button>
        </div>
      </div>

      {adjusting && (
        <div className="space-y-4 border-b border-ink-100 bg-ink-50/40 p-5">
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={reset}>
              <RotateCcw className="h-3.5 w-3.5" />恢复默认
            </Button>
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-ink-600">
            {([
              ["showTeacherRows", "显示班主任和任课教师"],
              ["showGroupDifference", "显示同类班级分差"],
              ["showGroupAverage", "显示同类班级平均"],
              ["showOverallAverage", "显示全校平均"],
            ] as const).map(([key, label]) => (
              <label key={key} className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(resolvedOptions[key])}
                  onChange={(event) => updateOptions({ [key]: event.target.checked })}
                  className="rounded border-ink-300 text-gold-600 focus:ring-gold-500"
                />
                {label}
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-600">
            <span className="font-medium text-ink-700">总分平均</span>
            {([
              ["raw", "原始总分"],
              ["assigned", "赋分总分"],
            ] as const).map(([mode, label]) => (
              <label key={mode} className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name={`${effectiveTemplate.id}-class-average-total-mode`}
                  checked={resolvedOptions.totalScoreMode === mode}
                  onChange={() => updateOptions({ totalScoreMode: mode })}
                />
                {label}
              </label>
            ))}
          </div>

          <div className="space-y-3 rounded-lg border border-ink-200 bg-paper p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-medium text-ink-800">个性化总分</div>
                <p className="mt-1 text-xs text-ink-500">每项勾选的学科均有有效成绩时才计入总分。自动同步到表二、表五和表六。</p>
              </div>
              <Button size="sm" variant="outline" onClick={addCustomTotal} disabled={(resolvedOptions.customTotals?.length || 0) >= 12}>
                <Plus className="h-3.5 w-3.5" />新增总分
              </Button>
            </div>
            {(resolvedOptions.customTotals || []).map((total) => (
              <div key={total.id} className="space-y-2 rounded border border-ink-100 p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    aria-label={`${total.name}名称`}
                    value={total.name}
                    maxLength={30}
                    onChange={(event) => patchCustomTotal(total.id, { name: event.target.value })}
                    className="w-44 rounded border border-ink-200 bg-paper px-2 py-1.5 text-xs"
                  />
                  <select
                    aria-label={`${total.name}计分类型`}
                    value={total.scoreMode}
                    onChange={(event) => patchCustomTotal(total.id, { scoreMode: event.target.value as GradeCustomTotalScore["scoreMode"] })}
                    className="rounded border border-ink-200 bg-paper px-2 py-1.5 text-xs"
                  >
                    <option value="raw">原始分</option>
                    <option value="assigned">赋分</option>
                  </select>
                  <button type="button" aria-label={`删除${total.name}`} onClick={() => updateCustomTotals((resolvedOptions.customTotals || []).filter((item) => item.id !== total.id))} className="text-red-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
                  {exam.subjects.map((subject) => (
                    <label key={subject} className="flex items-center gap-1.5">
                      <input type="checkbox" aria-label={`${total.name}${subject}`} checked={total.subjects.includes(subject)} onChange={(event) => {
                        const subjects = event.target.checked
                          ? [...total.subjects, subject] : total.subjects.filter((item) => item !== subject);
                        if (subjects.length > 0) patchCustomTotal(total.id, { subjects });
                      }} />
                      {subject}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-3 rounded-lg border border-ink-200 bg-paper p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-medium text-ink-800">个性化分差</div>
                <p className="mt-1 text-xs text-ink-500">选择至少两个班级比较各科及总分平均分的最大差值，可跨类别并指定插入位置。</p>
              </div>
              <Button size="sm" variant="outline" onClick={addCustomDifference}
                disabled={(resolvedOptions.customDifferences?.length || 0) >= 12
                  || classRows.filter((row) => !(resolvedOptions.hiddenClassIds || []).includes(row.classId)).length < 2}>
                <Plus className="h-3.5 w-3.5" />新增分差
              </Button>
            </div>
            {(resolvedOptions.customDifferences || []).map((item, index) => (
              <div key={item.id} className="space-y-3 rounded border border-ink-100 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink-800">个性化分差 {index + 1}</span>
                  <button type="button" aria-label={`删除个性化分差${index + 1}`}
                    onClick={() => updateCustomDifferences((resolvedOptions.customDifferences || []).filter((entry) => entry.id !== item.id))}
                    className="text-red-600"><Trash2 className="h-4 w-4" /></button>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
                  {classRows.map((row) => (
                    <label key={row.classId} className="inline-flex items-center gap-1.5">
                      <input type="checkbox" aria-label={`个性化分差${index + 1}选择${row.className}`}
                        checked={item.classIds.includes(row.classId)}
                        disabled={item.classIds.includes(row.classId) && item.classIds.length <= 2}
                        onChange={(event) => {
                          const classIds = event.target.checked
                            ? [...item.classIds, row.classId]
                            : item.classIds.filter((classId) => classId !== row.classId);
                          if (classIds.length >= 2) patchCustomDifference(item.id, { classIds });
                        }} />
                      {resolvedOptions.classLabels?.[row.classId] || row.className}
                    </label>
                  ))}
                </div>
                <label className="flex flex-wrap items-center gap-2 text-xs text-ink-600">
                  显示位置
                  <select aria-label={`个性化分差${index + 1}显示位置`}
                    value={item.afterClassId || ""}
                    onChange={(event) => patchCustomDifference(item.id, { afterClassId: event.target.value || null })}
                    className="rounded border border-ink-200 bg-paper px-2 py-1.5 text-xs">
                    <option value="">表格末尾</option>
                    {classRows.map((row) => (
                      <option key={row.classId} value={row.classId}>{row.className}之后</option>
                    ))}
                  </select>
                </label>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-ink-700">平均分列顺序</div>
            <div className="flex flex-wrap gap-2">
              {report.columns.map((column, index) => (
                <div key={column.key} className="inline-flex items-center gap-1 rounded border border-ink-200 bg-paper px-2 py-1 text-xs">
                  <span>{column.label}</span>
                  <button type="button" aria-label={`左移${column.label}`} disabled={index === 0}
                    onClick={() => moveScoreColumn(column.key, -1)} className="disabled:opacity-30"><ChevronUp className="h-3 w-3 -rotate-90" /></button>
                  <button type="button" aria-label={`右移${column.label}`} disabled={index === report.columns.length - 1}
                    onClick={() => moveScoreColumn(column.key, 1)} className="disabled:opacity-30"><ChevronDown className="h-3 w-3 -rotate-90" /></button>
                </div>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-ink-200 bg-paper">
            <table className="min-w-[760px] w-full text-xs">
              <thead className="bg-ink-50 text-ink-500">
                <tr>
                  <th className="w-24 px-3 py-2 text-left font-medium">显示</th>
                  <th className="w-28 px-3 py-2 text-left font-medium">顺序</th>
                  <th className="px-3 py-2 text-left font-medium">实际班级</th>
                  <th className="w-40 px-3 py-2 text-left font-medium">表内简称</th>
                  <th className="w-48 px-3 py-2 text-left font-medium">类别</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {classRows.map((row, index) => {
                  const hidden = (resolvedOptions.hiddenClassIds || []).includes(row.classId);
                  return (
                    <tr key={row.classId} className={cn(hidden && "bg-ink-50/60 text-ink-400")}>
                      <td className="px-3 py-2">
                        <label className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={!hidden}
                            onChange={() => toggleClass(row.classId)}
                            aria-label={`显示${row.className}`}
                          />
                          {hidden ? "隐藏" : "显示"}
                        </label>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex gap-1">
                          <button
                            type="button"
                            aria-label={`上移${row.className}`}
                            disabled={index === 0}
                            onClick={() => moveClass(row.classId, -1)}
                            className="rounded border border-ink-200 p-1 text-ink-500 hover:bg-ink-50 disabled:opacity-30"
                          >
                            <ChevronUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`下移${row.className}`}
                            disabled={index === classRows.length - 1}
                            onClick={() => moveClass(row.classId, 1)}
                            className="rounded border border-ink-200 p-1 text-ink-500 hover:bg-ink-50 disabled:opacity-30"
                          >
                            <ChevronDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-2 font-medium text-ink-700">{row.className}</td>
                      <td className="px-3 py-2">
                        <input
                          aria-label={`${row.className}表内简称`}
                          value={resolvedOptions.classLabels?.[row.classId] || ""}
                          onChange={(event) => updateOptions({
                            classLabels: { [row.classId]: event.target.value },
                          })}
                          className="w-full rounded border border-ink-200 bg-paper px-2 py-1.5 text-ink-800 outline-none focus:border-gold-400"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          aria-label={`${row.className}类别`}
                          value={resolvedOptions.classCategories?.[row.classId] || ""}
                          onChange={(event) => updateOptions({
                            classCategories: { [row.classId]: event.target.value },
                          })}
                          className="w-full rounded border border-ink-200 bg-paper px-2 py-1.5 text-ink-800 outline-none focus:border-gold-400"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {configurableSubjects.length > 0 && (
            <div className="space-y-2">
              <div>
                <div className="text-xs font-medium text-ink-700">学科分数显示</div>
                <div className="mt-0.5 text-xs text-ink-500">
                  仅列出可赋分学科；语文、数学、英语、物理、历史固定使用原始分。可按学科批量设置全部班级，也可逐班微调。
                </div>
              </div>
              <div className="overflow-x-auto rounded-lg border border-ink-200 bg-paper">
                <table className="min-w-[640px] w-full text-xs">
                  <thead className="bg-ink-50 text-ink-500">
                    <tr>
                      <th className="sticky left-0 z-10 min-w-28 border-r border-ink-200 bg-ink-50 px-3 py-2 text-left font-medium">
                        班级
                      </th>
                      {configurableSubjects.map((subject) => (
                        <th key={subject} className="min-w-40 px-3 py-2 text-center font-medium">{subject}</th>
                      ))}
                    </tr>
                    <tr className="border-t border-ink-200 bg-paper">
                      <th className="sticky left-0 z-10 border-r border-ink-200 bg-paper px-3 py-2 text-left font-medium text-ink-500">
                        批量设置
                      </th>
                      {configurableSubjects.map((subject) => (
                        <th key={subject} className="px-3 py-2 text-center font-normal">
                          <select
                            aria-label={`${subject}批量设置`}
                            value={bulkSubjectScoreMode(subject)}
                            onChange={(event) => {
                              const mode = event.target.value as GradeClassAverageSubjectScoreMode;
                              if (mode) setSubjectScoreModeForAllClasses(subject, mode);
                            }}
                            className="w-full rounded border border-ink-200 bg-paper px-2 py-1.5 text-xs text-ink-700 outline-none focus:border-gold-400"
                          >
                            <option value="">混合设置</option>
                            <option value="raw">全部原始分</option>
                            <option value="assigned">全部赋分</option>
                            <option value="both">全部显示两者</option>
                          </select>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {classRows.map((row) => {
                      const hidden = (resolvedOptions.hiddenClassIds || []).includes(row.classId);
                      return (
                        <tr key={row.classId} className={cn(hidden && "bg-ink-50/60 text-ink-400")}>
                          <td className="sticky left-0 z-10 border-r border-ink-100 bg-paper px-3 py-2 font-medium text-ink-700">
                            {row.className}
                          </td>
                          {configurableSubjects.map((subject) => {
                            const mode = resolvedOptions.subjectScoreModes?.[row.classId]?.[subject]
                              || effectiveTemplate.scoreMode;
                            const showRaw = mode === "raw" || mode === "both";
                            const showAssigned = mode === "assigned" || mode === "both";
                            return (
                              <td key={subject} className="px-3 py-2">
                                <div className="flex items-center justify-center gap-3">
                                  <label className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                    <input
                                      type="checkbox"
                                      aria-label={`${row.className}${subject}原始分`}
                                      checked={showRaw}
                                      onChange={(event) => toggleSubjectScoreMode(
                                        row.classId,
                                        subject,
                                        "raw",
                                        event.target.checked,
                                      )}
                                    />
                                    原始
                                  </label>
                                  <label className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                    <input
                                      type="checkbox"
                                      aria-label={`${row.className}${subject}赋分`}
                                      checked={showAssigned}
                                      onChange={(event) => toggleSubjectScoreMode(
                                        row.classId,
                                        subject,
                                        "assigned",
                                        event.target.checked,
                                      )}
                                    />
                                    赋分
                                  </label>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {report.groups.length === 0 ? (
        <EmptyState
          icon={<Table2 className="h-8 w-8" />}
          title="当前考试没有可统计的班级成绩"
          description="请检查上传成绩中的班级匹配，或在“调整表格”中重新显示班级。"
        />
      ) : (
        <div className="overflow-x-auto p-5">
          <div className="mb-3 flex min-w-max items-end justify-between gap-4 px-1">
            <h3 className="font-serif text-lg font-semibold text-ink-900">{report.title}</h3>
            <div className="shrink-0 text-sm font-medium text-ink-600">{report.reportDate.replace(/-/g, ".")}</div>
          </div>
          <table className="w-max min-w-full table-auto border-collapse text-[11px]">
            <thead>
              <tr className="bg-ink-50 text-ink-700">
                <th className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-semibold">类别</th>
                <th className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-semibold">班级</th>
                <th className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-semibold">班主任 / 人数</th>
                {report.columns.map((column) => (
                  <th key={column.key} className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-semibold">{column.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.groups.map((group) => {
                const summaryRows = group.rows.length > 1
                  ? Number(report.options.showGroupDifference) + Number(report.options.showGroupAverage)
                  : 0;
                const customRows = report.customDifferences.filter((item) =>
                  group.rows.some((row) => row.classId === item.afterClassId)
                ).length;
                const rowSpan = group.rows.length * (report.options.showTeacherRows ? 2 : 1) + summaryRows + customRows;
                let categoryRendered = false;
                return [
                  ...group.rows.flatMap((row) => {
                    const categoryCell = !categoryRendered ? (
                      <td
                        rowSpan={rowSpan}
                        className="whitespace-nowrap border border-ink-300 bg-ink-50/70 px-2 py-1.5 text-center align-middle font-medium text-ink-800"
                      >
                        {group.category}
                      </td>
                    ) : null;
                    categoryRendered = true;
                    const teacherRow = report.options.showTeacherRows ? (
                      <tr key={`${row.classId}-teachers`}>
                        {categoryCell}
                        <td rowSpan={2} className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-semibold text-ink-800">
                          {row.classLabel}
                        </td>
                        <td className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center text-ink-600">
                          {row.homeroomTeachers.join("、") || "—"}
                        </td>
                        {report.columns.map((column) => (
                          <td key={column.key} className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center text-ink-600">
                            {column.kind === "subject" ? row.subjectTeachers[column.subject!]?.join("、") || "—" : ""}
                          </td>
                        ))}
                      </tr>
                    ) : null;
                    const scoreRow = (
                      <tr key={`${row.classId}-scores`} className="bg-paper">
                        {!report.options.showTeacherRows && categoryCell}
                        {!report.options.showTeacherRows && (
                          <td className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-semibold text-ink-800">
                            {row.classLabel}
                          </td>
                        )}
                        <td className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center text-ink-500">{row.studentCount} 人</td>
                        {report.columns.map((column) => (
                          <td key={column.key} className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-semibold tabular-nums text-ink-900">
                            {column.kind === "subject"
                              ? displayScore(row.subjectAverages[column.subject!], row.subjectScoreModes[column.subject!])
                              : column.kind === "total"
                                ? displayScore(row.totalAverages, report.options.totalScoreMode || effectiveTemplate.scoreMode)
                                : row.customAverages[column.customId!]?.toFixed(2) ?? "—"}
                          </td>
                        ))}
                      </tr>
                    );
                    const inserted = report.customDifferences
                      .filter((item) => item.afterClassId === row.classId)
                      .map((item) => renderCustomDifferenceRow(item));
                    return teacherRow ? [teacherRow, scoreRow, ...inserted] : [scoreRow, ...inserted];
                  }),
                  ...(group.rows.length > 1 && report.options.showGroupDifference ? [(
                    <tr key={`${group.category}-difference`} className="bg-amber-50/40">
                      <td className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-medium">分差</td>
                      <td className="border border-ink-300 px-3 py-2" />
                      {report.columns.map((column) => (
                        <td key={column.key} className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center tabular-nums">
                          {column.kind === "subject"
                            ? displayScore(group.difference.subjectValues[column.subject!], group.subjectScoreModes[column.subject!])
                            : column.kind === "total"
                              ? displayScore(group.difference.totalValues, report.options.totalScoreMode || effectiveTemplate.scoreMode)
                              : group.difference.customValues[column.customId!]?.toFixed(2) ?? "—"}
                        </td>
                      ))}
                    </tr>
                  )] : []),
                  ...(group.rows.length > 1 && report.options.showGroupAverage ? [(
                    <tr key={`${group.category}-average`} className="bg-blue-50/40">
                      <td className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-medium">
                        平均（{formatGradeClassRangeLabel(group.rows.map((row) => row.classLabel))}）
                      </td>
                      <td className="border border-ink-300 px-3 py-2" />
                      {report.columns.map((column) => (
                        <td key={column.key} className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-semibold tabular-nums">
                          {column.kind === "subject"
                            ? displayScore(group.average.subjectValues[column.subject!], group.subjectScoreModes[column.subject!])
                            : column.kind === "total"
                              ? displayScore(group.average.totalValues, report.options.totalScoreMode || effectiveTemplate.scoreMode)
                              : group.average.customValues[column.customId!]?.toFixed(2) ?? "—"}
                        </td>
                      ))}
                    </tr>
                  )] : []),
                ];
              })}
              {report.options.showOverallAverage && (
                <tr className="bg-ink-100/70">
                  <td colSpan={3} className="border border-ink-300 px-2 py-1.5 text-center font-bold text-ink-900">{classAverageOverallLabel(report)}</td>
                  {report.columns.map((column) => (
                    <td key={column.key} className="whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-bold tabular-nums text-ink-900">
                      {column.kind === "subject"
                        ? displayScore(report.overallAverage.subjectValues[column.subject!], report.overallSubjectScoreModes[column.subject!])
                        : column.kind === "total"
                          ? displayScore(report.overallAverage.totalValues, report.options.totalScoreMode || effectiveTemplate.scoreMode)
                          : report.overallAverage.customValues[column.customId!]?.toFixed(2) ?? "—"}
                    </td>
                  ))}
                </tr>
              )}
              {report.customDifferences.filter((item) => !item.afterClassId)
                .map((item) => renderCustomDifferenceRow(item, true))}
            </tbody>
          </table>
          <div className="mt-2 text-xs text-ink-400">
            均分按实际有分数的学生计算；分组平均和全校平均按学生人数加权；全校平均仅计算各科或总分统一排名组的学生，分差为同类别班级均分的最大值减最小值。
          </div>
        </div>
      )}
      <GradeReportNotes notes={buildGradeReportNotes(exam, settings)} />
    </Card>
  );
}
