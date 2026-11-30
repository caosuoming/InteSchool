import { GradeReportNotes } from "./GradeReportNotes";
import { buildGradeReportNotes } from "@/lib/grade-report-notes";
import { useMemo, useRef, useState } from "react";
import { Download, RotateCcw, SlidersHorizontal, Table2 } from "lucide-react";
import type {
  GradeAcademicTrack,
  GradeExam,
  GradeExamSettings,
  GradeImportContext,
  GradeStatisticsTemplate,
  GradeTotalScoreTargetKey,
  GradeTotalScoreAggregateKey,
  GradeTotalScoreSubtotal,
} from "@/types";
import {
  buildGradeTotalScoreSegmentReport,
  DEFAULT_TOTAL_SCORE_SEGMENT_MAX,
  DEFAULT_TOTAL_SCORE_SEGMENT_MIN,
  DEFAULT_TOTAL_SCORE_SEGMENT_SIZE,
} from "@/lib/grade-total-score-segment";
import { parseScoreLineNumbers } from "@/lib/grade-score-segment-range";
import { gradeCustomTotals } from "@/lib/grade-custom-totals";
import { resolveClassAverageOptions } from "@/lib/grade-class-average";
import { exportGradeTotalScoreSegmentReport } from "@/lib/grade-spreadsheet";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/EmptyState";
import { toast } from "@/stores/ui";
import { useAuthStore } from "@/stores/auth";
import { quotaService } from "@/services/quota";

interface GradeTotalScoreSegmentTableProps {
  exam: GradeExam;
  settings: GradeExamSettings;
  template: GradeStatisticsTemplate;
  classAverageTemplate?: GradeStatisticsTemplate;
  context: GradeImportContext;
  onChange: (settings: GradeExamSettings) => void;
  onAutoSave?: (settings: GradeExamSettings) => Promise<void> | void;
}

const TOTAL_SCORE_STANDARD_LABELS: Array<[GradeTotalScoreTargetKey, string]> = [
  ["highScore1", "高分1"],
  ["highScore2", "高分2"],
  ["firstTier", "一本"],
  ["undergraduate", "本科"],
];

export function GradeTotalScoreSegmentTable({
  exam,
  settings,
  template,
  classAverageTemplate,
  context,
  onChange,
  onAutoSave,
}: GradeTotalScoreSegmentTableProps) {
  const [adjusting, setAdjusting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const latestSettings = useRef(settings);
  latestSettings.current = settings;
  const effectiveTemplate = useMemo(
    () => settings.templates.find((item) => item.id === template.id) || template,
    [settings.templates, template],
  );
  const effectiveClassAverageTemplate = useMemo(() => (
    classAverageTemplate
      ? settings.templates.find((item) => item.id === classAverageTemplate.id) || classAverageTemplate
      : undefined
  ), [classAverageTemplate, settings.templates]);
  const report = useMemo(
    () => buildGradeTotalScoreSegmentReport(
      exam,
      effectiveTemplate,
      context,
      effectiveClassAverageTemplate,
      settings,
    ),
    [context, effectiveClassAverageTemplate, effectiveTemplate, exam, settings],
  );
  const customReports = useMemo(() => gradeCustomTotals(effectiveClassAverageTemplate, exam.subjects).map((total) =>
    buildGradeTotalScoreSegmentReport(exam, effectiveTemplate, context, effectiveClassAverageTemplate, settings, total),
  ), [effectiveClassAverageTemplate, exam, effectiveTemplate, context, settings]);
  const classOrder = useMemo(() => resolveClassAverageOptions(
    exam, context, effectiveClassAverageTemplate?.classAverageOptions,
    effectiveClassAverageTemplate?.scoreMode || "assigned",
  ).classOrder || [], [exam, context, effectiveClassAverageTemplate]);
  const classLabels = new Map(context.classes.map((item) => [item.id, item.name]));
  const visibleClassIds = classOrder.filter((id) =>
    report.classes.some((item) => item.classId === id));
  const moveClassTo = (classId: string, position: number) => {
    if (!effectiveClassAverageTemplate) return;
    const currentSettings = latestSettings.current;
    const nextOrder = [...classOrder];
    const sourceIndex = nextOrder.indexOf(classId);
    if (sourceIndex < 0 || !Number.isInteger(position) || position < 0 || position >= nextOrder.length) return;
    nextOrder.splice(sourceIndex, 1);
    nextOrder.splice(position, 0, classId);
    const nextSettings = {
      ...currentSettings,
      templates: currentSettings.templates.map((item) => item.id === effectiveClassAverageTemplate.id
        ? { ...item, classAverageOptions: { ...item.classAverageOptions, classOrder: nextOrder } }
        : item),
    };
    latestSettings.current = nextSettings;
    onChange(nextSettings);
    void (async () => {
      if (!onAutoSave) return;
      setAutoSaving(true);
      try { await onAutoSave(nextSettings); } finally { setAutoSaving(false); }
    })();
  };
  const scoreModeLabel = effectiveTemplate.scoreMode === "raw" ? "原始分" : "赋分";
  const standardStats = (track: GradeAcademicTrack, targetKey: GradeTotalScoreTargetKey) => {
    const column = report.columns.find((item) => item.kind === "subtotal" && item.track === track);
    if (!column) return "—人（—）";
    const count = report.summaryRows.find((row) => row.key === `${targetKey}Count`)?.values[column.key];
    const candidates = report.unifiedValidTotalCounts[column.key];
    if (typeof count !== "number") return "—人（—）";
    return `${count}人（${typeof candidates === "number" && candidates > 0
      ? `${((count / candidates) * 100).toFixed(1)}%`
      : "—"}）`;
  };
  const generalStandardStats = (targetKey: GradeTotalScoreTargetKey) => {
    const row = report.summaryRows.find((item) => item.key === `general-${targetKey}Count`)
      || report.summaryRows.find((item) => item.key === `${targetKey}Count`);
    const count = row?.values.__total__;
    const total = report.totalStandardValidCounts[targetKey];
    return typeof count === "number" ? `${count}人（${total > 0 ? `${((count / total) * 100).toFixed(1)}%` : "—"}）` : "—人（—）";
  };
  const separateStandardStats = (classIds: string[], targetKey: GradeTotalScoreTargetKey) => {
    const counts = report.summaryRows.find((row) => row.key === `${targetKey}Count`)?.values;
    const candidates = report.validTotalCounts;
    const count = classIds.reduce((sum, classId) => sum + (typeof counts?.[classId] === "number" ? counts[classId] as number : 0), 0);
    const total = classIds.reduce((sum, classId) => sum + (candidates[classId] || 0), 0);
    return total > 0 ? `${count}人（${((count / total) * 100).toFixed(1)}%）` : "—人（—）";
  };

  const updateTemplate = (patch: Partial<GradeStatisticsTemplate>) => {
    const nextSettings = {
      ...settings,
      templates: settings.templates.map((item) => item.id === effectiveTemplate.id
        ? { ...item, ...patch }
        : item),
    };
    latestSettings.current = nextSettings;
    onChange(nextSettings);
    return nextSettings;
  };

  const autoSave = async () => {
    if (!onAutoSave) return;
    setAutoSaving(true);
    try {
      await onAutoSave(latestSettings.current);
    } finally {
      setAutoSaving(false);
    }
  };

  const optionalNumber = (value: string, max = 2000, integer = false): number | undefined => {
    if (value.trim() === "") return undefined;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return undefined;
    const bounded = Math.max(0, Math.min(max, parsed));
    return integer ? Math.round(bounded) : bounded;
  };

  const updateSegmentOptions = (
    patch: Partial<NonNullable<GradeStatisticsTemplate["totalScoreSegmentOptions"]>>,
  ) => updateTemplate({
    totalScoreSegmentOptions: {
      ...effectiveTemplate.totalScoreSegmentOptions,
      ...patch,
    },
  });

  const updateAggregateClasses = (key: GradeTotalScoreAggregateKey, classIds: string[] | undefined) => {
    updateSegmentOptions({
      totalClassIds: { ...effectiveTemplate.totalScoreSegmentOptions?.totalClassIds, [key]: classIds },
    });
    void autoSave();
  };

  const subtotals = effectiveTemplate.totalScoreSegmentOptions?.subtotals || [];
  const saveSubtotals = (next: GradeTotalScoreSubtotal[]) => {
    updateSegmentOptions({ subtotals: next });
    void autoSave();
  };
  const subtotalColumnKey = (id: string) => `__custom_subtotal__${id}`;
  const updateSubtotal = (id: string, patch: Partial<GradeTotalScoreSubtotal>) => {
    const columns = report.columns.map((column) => column.key);
    if (patch.position !== undefined) {
      const current = columns.indexOf(subtotalColumnKey(id));
      if (current >= 0) {
        columns.splice(current, 1);
        columns.splice(patch.position, 0, subtotalColumnKey(id));
      }
    }
    saveSubtotals(subtotals.map((item) => ({
      ...item,
      ...(item.id === id ? patch : {}),
      position: columns.indexOf(subtotalColumnKey(item.id)),
    })));
  };
  const toggleClass = (ids: string[], id: string, checked: boolean) =>
    checked ? [...new Set([...ids, id])] : ids.filter((entry) => entry !== id);

  const updateGeneralThreshold = (targetKey: GradeTotalScoreTargetKey, value: string) => {
    const options = effectiveTemplate.totalScoreSegmentOptions || {};
    updateSegmentOptions({ generalThresholds: {
      ...options.generalThresholds,
      [targetKey]: optionalNumber(value),
    } });
  };
  const toggleGeneralVisibility = (targetKey: GradeTotalScoreTargetKey, visible: boolean) => {
    const options = effectiveTemplate.totalScoreSegmentOptions || {};
    updateSegmentOptions({ generalStandardVisibility: {
      ...options.generalStandardVisibility,
      [targetKey]: visible,
    } });
    void autoSave();
  };
  const toggleTrackVisibility = (track: GradeAcademicTrack, targetKey: GradeTotalScoreTargetKey, visible: boolean) => {
    const options = effectiveTemplate.totalScoreSegmentOptions || {};
    updateSegmentOptions({ trackStandardVisibility: {
      ...options.trackStandardVisibility,
      [track]: { ...options.trackStandardVisibility?.[track], [targetKey]: visible },
    } });
    void autoSave();
  };

  const updateTrackThreshold = (
    track: GradeAcademicTrack,
    targetKey: GradeTotalScoreTargetKey,
    value: string,
  ) => {
    const options = effectiveTemplate.totalScoreSegmentOptions || {};
    updateSegmentOptions({
      trackThresholds: {
        ...options.trackThresholds,
        [track]: {
          ...options.trackThresholds?.[track],
          [targetKey]: optionalNumber(value),
        },
      },
    });
  };

  const updateSeparateThreshold = (groupKey: string, targetKey: GradeTotalScoreTargetKey, value: string) => {
    const options = effectiveTemplate.totalScoreSegmentOptions || {};
    updateSegmentOptions({
      separateRankThresholds: {
        ...options.separateRankThresholds,
        [groupKey]: {
          ...options.separateRankThresholds?.[groupKey],
          [targetKey]: optionalNumber(value),
        },
      },
    });
  };

  const parseScoreLines = (value: string) => [...new Set(parseScoreLineNumbers(value)
    .filter((number) => number >= 0 && number <= 2000))]
    .sort((a, b) => b - a).slice(0, 40);
  const updateCustomRange = (id: string, field: "segmentMax" | "segmentMin" | "segmentSize", value: string) => {
    const options = effectiveTemplate.totalScoreSegmentOptions || {};
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || value.trim() === "") return;
    updateSegmentOptions({
      customTotalRanges: {
        ...options.customTotalRanges,
        [id]: { ...options.customTotalRanges?.[id], [field]: Math.max(0, Math.min(2000, Math.round(parsed))) },
      },
    });
  };
  const updateCustomStandard = (id: string, key: GradeTotalScoreTargetKey, value: string) => {
    const options = effectiveTemplate.totalScoreSegmentOptions || {};
    updateSegmentOptions({
      customTotalGeneralThresholds: {
        ...options.customTotalGeneralThresholds,
        [id]: { ...options.customTotalGeneralThresholds?.[id], [key]: optionalNumber(value) },
      },
    });
  };
  const updateCustomVisibility = (id: string, key: GradeTotalScoreTargetKey, checked: boolean) => {
    const options = effectiveTemplate.totalScoreSegmentOptions || {};
    updateSegmentOptions({
      customTotalGeneralVisibility: {
        ...options.customTotalGeneralVisibility,
        [id]: { ...options.customTotalGeneralVisibility?.[id], [key]: checked },
      },
    });
    void autoSave();
  };

  const trackThresholdValue = (track: GradeAcademicTrack, targetKey: GradeTotalScoreTargetKey) => {
    const options = effectiveTemplate.totalScoreSegmentOptions || {};
    const legacy = {
      highScore1: options.highScore1Threshold,
      highScore2: options.highScore2Threshold,
      firstTier: options.firstTierThreshold,
      undergraduate: options.undergraduateThreshold,
    }[targetKey];
    return options.trackThresholds?.[track]?.[targetKey] ?? legacy ?? "";
  };

  const updateTarget = (
    classId: string,
    targetKey: GradeTotalScoreTargetKey,
    value: string,
  ) => {
    const options = effectiveTemplate.totalScoreSegmentOptions || {};
    updateSegmentOptions({
      classTargets: {
        ...options.classTargets,
        [classId]: {
          ...options.classTargets?.[classId],
          [targetKey]: optionalNumber(value, 10000, true),
        },
      },
    });
  };

  const reset = () => {
    updateTemplate({
      segmentMax: DEFAULT_TOTAL_SCORE_SEGMENT_MAX,
      segmentMin: DEFAULT_TOTAL_SCORE_SEGMENT_MIN,
      segmentSize: DEFAULT_TOTAL_SCORE_SEGMENT_SIZE,
    });
    toast.success("已恢复默认分数段");
  };

  const exportReport = async () => {
    setExporting(true);
    try {
      const teacherId = useAuthStore.getState().teacher?.id;
      if (!teacherId) throw new Error("请先登录");
      await quotaService.consumeExamUsage(teacherId, "gradeStatistics");
      await exportGradeTotalScoreSegmentReport(report, exam.name, buildGradeReportNotes(exam, settings), customReports);
      toast.success("总分分数段汇总表已导出");
    } catch (error) {
      toast.error("导出失败", error instanceof Error ? error.message : undefined);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-col gap-3 border-b border-ink-100 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-emerald-50 p-2 text-emerald-700">
            <Table2 className="h-4 w-4" />
          </div>
          <div>
            <div className="font-medium text-ink-900">表二、总分分数段汇总表（{scoreModeLabel}）</div>
            <div className="mt-0.5 text-xs text-ink-500">
              按选定的通用、理科和文科标准统计统一排名班级达线人数；单独排名班级按各自标准单列统计。班级位置可在调整面板统一设置，文理科小计显示在对应班级之后。
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-32">
            <Select
              aria-label="表二总分类型"
              value={effectiveTemplate.scoreMode}
              onChange={(event) => {
                updateTemplate({ scoreMode: event.target.value as GradeStatisticsTemplate["scoreMode"] });
                void autoSave();
              }}
              options={[
                { value: "raw", label: "原始分" },
                { value: "assigned", label: "赋分" },
              ]}
            />
          </div>
          <Button variant="outline" size="sm" onClick={() => setAdjusting((value) => !value)}>
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {adjusting ? "收起调整" : "调整分数段"}
          </Button>
          <Button variant="outline" size="sm" onClick={exportReport} loading={exporting} disabled={report.classes.length === 0}>
            <Download className="h-3.5 w-3.5" />导出 Excel
          </Button>
        </div>
      </div>

      {adjusting && (
        <div
          data-testid="total-score-settings"
          className="sticky top-0 z-30 border-b border-ink-200 bg-paper/95 px-5 py-3 shadow-sm backdrop-blur"
        >
          <div className="overflow-x-auto pb-1">
            <div data-testid="total-score-settings-row" className="flex min-w-max items-end gap-3">
              <div className="w-28">
                <Input
                  label="最高分值"
                  type="number"
                  min={0}
                  max={2000}
                  value={effectiveTemplate.segmentMax ?? DEFAULT_TOTAL_SCORE_SEGMENT_MAX}
                  onChange={(event) => updateTemplate({ segmentMax: Number(event.target.value) })}
                />
              </div>
              <div className="w-28">
                <Input
                  label="最低分值"
                  type="number"
                  min={0}
                  max={2000}
                  value={effectiveTemplate.segmentMin ?? DEFAULT_TOTAL_SCORE_SEGMENT_MIN}
                  onChange={(event) => updateTemplate({ segmentMin: Number(event.target.value) })}
                />
              </div>
              <div className="w-28">
                <Input
                  label="分数间隔"
                  type="number"
                  min={1}
                  max={500}
                  value={effectiveTemplate.segmentSize ?? DEFAULT_TOTAL_SCORE_SEGMENT_SIZE}
                  onChange={(event) => updateTemplate({ segmentSize: Number(event.target.value) })}
                />
              </div>
              <div className="w-44">
                <Input label="特别分数线（逗号分隔）"
                  defaultValue={(effectiveTemplate.totalScoreSegmentOptions?.specialThresholds || []).join("，")}
                  onBlur={(event) => {
                    updateSegmentOptions({ specialThresholds: parseScoreLines(event.target.value) });
                    void autoSave();
                  }} placeholder="例如 625，585" />
              </div>
              <span className="mb-1 h-9 w-px bg-ink-200" aria-hidden="true" />
              {(["science", "arts"] as const).flatMap((track) => ([
                ["highScore1", "高分1"],
                ["highScore2", "高分2"],
                ["firstTier", "一本"],
                ["undergraduate", "本科"],
              ] as const).map(([targetKey, label]) => (
                <div key={`${track}-${targetKey}`} className="flex items-end gap-2">
                  <label className="mb-3 flex items-center gap-1 text-[11px] text-ink-600">
                    <input type="checkbox" aria-label={`显示${track === "science" ? "理科" : "文科"}${label}标准`}
                      checked={report.trackVisibility[track][targetKey]}
                      onChange={(event) => toggleTrackVisibility(track, targetKey, event.target.checked)} />显示
                  </label>
                  <div className="w-32">
                    <Input
                      label={`${track === "science" ? "理科" : "文科"}${label}标准`}
                      type="number"
                      min={0}
                      max={2000}
                      value={trackThresholdValue(track, targetKey)}
                      onChange={(event) => updateTrackThreshold(track, targetKey, event.target.value)}
                      onBlur={() => void autoSave()}
                    />
                  </div>
                  <output
                    aria-label={`${track === "science" ? "理科" : "文科"}${label}达线统计`}
                    className="mb-2 whitespace-nowrap text-xs tabular-nums text-ink-600"
                  >
                    {standardStats(track, targetKey)}
                  </output>
                </div>
              )))}
              <Button variant="ghost" size="sm" onClick={reset}>
                <RotateCcw className="h-3.5 w-3.5" />恢复默认
              </Button>
            </div>
          </div>
          {effectiveClassAverageTemplate && visibleClassIds.length > 1 && (
            <div className="mt-3 border-t border-ink-200 pt-3" data-testid="shared-class-order-settings">
              <div className="mb-2 text-xs font-semibold text-ink-800">班级位置</div>
              <p className="mb-2 text-xs text-ink-500">调整班级的排列位置，统一应用到表一至表四以及相应 Excel 汇总表。</p>
              <div className="flex flex-wrap gap-2">
                {visibleClassIds.map((classId) => (
                  <label key={classId} className="flex items-center gap-2 rounded border border-ink-200 bg-paper px-2 py-1 text-xs text-ink-800">
                    {report.classes.find((item) => item.classId === classId)?.classLabel || classLabels.get(classId) || classId}
                    <select
                      aria-label={`${classLabels.get(classId) || classId}班级位置`}
                      value={classOrder.indexOf(classId)}
                      onChange={(event) => moveClassTo(classId, Number(event.target.value))}
                      className="rounded border border-ink-200 bg-paper px-1.5 py-1 text-xs"
                    >
                      {classOrder.map((id, index) => (
                        <option key={id} value={index}>第 {index + 1} 列</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="mt-3 space-y-3 border-t border-ink-200 pt-3" data-testid="total-aggregate-settings">
            <div className="text-xs font-semibold text-ink-800">总计及个性化小计</div>
            <p className="text-xs text-ink-500">各总计独立选择班级。达线总计仍遵循单独排名规则；个性化小计可按所选班级统计并调整列位置。</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {([["segment", "总分分数段"], ...TOTAL_SCORE_STANDARD_LABELS] as Array<[GradeTotalScoreAggregateKey, string]>).map(([key, label]) => {
                const selected = effectiveTemplate.totalScoreSegmentOptions?.totalClassIds?.[key];
                return (
                  <fieldset key={key} className="rounded border border-ink-200 p-2">
                    <legend className="px-1 text-xs font-semibold">{label}总计</legend>
                    <div className="mb-2 flex gap-2">
                      <Button size="sm" variant="ghost" onClick={() => updateAggregateClasses(key, undefined)}>全部班级</Button>
                      <Button size="sm" variant="ghost" onClick={() => updateAggregateClasses(key, [])}>清空</Button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {report.classes.map((item) => (
                        <label key={item.classId} className="flex items-center gap-1 text-xs">
                          <input type="checkbox" checked={selected?.includes(item.classId) ?? true}
                            aria-label={`${label}总计包含${item.classLabel}`}
                            onChange={(event) => updateAggregateClasses(key, toggleClass(selected ?? visibleClassIds, item.classId, event.target.checked))} />
                          {item.classLabel}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                );
              })}
            </div>
            {subtotals.map((subtotal, index) => (
              <fieldset key={subtotal.id} className="space-y-2 rounded border border-ink-200 p-2">
                <legend className="px-1 text-xs font-semibold">个性化小计 {index + 1}</legend>
                <div className="flex flex-wrap items-end gap-2">
                  <Input label={`小计 ${index + 1} 名称`} value={subtotal.name}
                    onChange={(event) => updateSegmentOptions({ subtotals: subtotals.map((item) => item.id === subtotal.id ? { ...item, name: event.target.value } : item) })}
                    onBlur={() => void autoSave()} />
                  <label className="text-xs">列位置
                    <select className="ml-2 rounded border border-ink-200 bg-paper p-1"
                      aria-label={`小计 ${index + 1} 列位置`}
                      value={report.columns.findIndex((column) => column.key === subtotalColumnKey(subtotal.id))}
                      onChange={(event) => updateSubtotal(subtotal.id, { position: Number(event.target.value) })}>
                      {report.columns.map((_, position) => <option key={position} value={position}>第 {position + 1} 列</option>)}
                    </select>
                  </label>
                  <Button size="sm" variant="ghost" onClick={() => {
                    const columns = report.columns.filter((column) => column.key !== subtotalColumnKey(subtotal.id));
                    saveSubtotals(subtotals.filter((item) => item.id !== subtotal.id)
                      .map((item) => ({ ...item, position: columns.findIndex((column) => column.key === subtotalColumnKey(item.id)) })));
                  }}>删除小计</Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {report.classes.map((item) => (
                    <label key={item.classId} className="flex items-center gap-1 text-xs">
                      <input type="checkbox" checked={subtotal.classIds.includes(item.classId)}
                        aria-label={`小计 ${index + 1} 包含${item.classLabel}`}
                        onChange={(event) => updateSubtotal(subtotal.id, { classIds: toggleClass(subtotal.classIds, item.classId, event.target.checked) })} />
                      {item.classLabel}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <Button size="sm" variant="outline" onClick={() => {
              const position = report.columns.findIndex((column) => column.kind === "total");
              saveSubtotals([...subtotals.map((item) => {
                const current = report.columns.findIndex((column) => column.key === subtotalColumnKey(item.id));
                return { ...item, position: current >= position ? current + 1 : current };
              }), {
                id: crypto.randomUUID(), name: `小计${subtotals.length + 1}`,
                classIds: [...visibleClassIds], position,
              }]);
            }}>新增小计</Button>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-ink-200 pt-3" data-testid="general-standard-settings">
            <span className="mb-2 text-xs font-semibold text-ink-800">通用总分标准</span>
            {TOTAL_SCORE_STANDARD_LABELS.map(([targetKey, label]) => (
              <div key={targetKey} className="flex items-end gap-2">
                <label className="mb-3 flex items-center gap-1 text-[11px] text-ink-600">
                  <input type="checkbox" aria-label={`显示通用${label}标准`}
                    checked={report.generalVisibility[targetKey]}
                    onChange={(event) => toggleGeneralVisibility(targetKey, event.target.checked)} />显示
                </label>
                <div className="w-32">
                  <Input label={`通用${label}标准`} type="number" min={0} max={2000}
                    value={effectiveTemplate.totalScoreSegmentOptions?.generalThresholds?.[targetKey] ?? ""}
                    onChange={(event) => updateGeneralThreshold(targetKey, event.target.value)}
                    onBlur={() => void autoSave()} />
                </div>
                <output aria-label={`通用${label}达线统计`} className="mb-2 whitespace-nowrap text-xs tabular-nums text-ink-600">
                  {report.generalVisibility[targetKey] ? generalStandardStats(targetKey) : "未显示"}
                </output>
              </div>
            ))}
          </div>
          {report.separateStandards.length > 0 && (
            <div data-testid="separate-standard-groups" className="mt-3 space-y-3 border-t border-ink-200 pt-3">
              {report.separateStandards.map((group) => (
                <div key={group.key} className="flex flex-wrap items-end gap-3">
                  <div className="w-44 shrink-0 text-xs text-ink-700">
                    <div className="font-semibold">{group.label}</div>
                    <div className="mt-1 text-ink-500">{group.classLabels.join("、")}</div>
                  </div>
                  {TOTAL_SCORE_STANDARD_LABELS.map(([targetKey, label]) => (
                    <div key={targetKey} className="flex items-end gap-2">
                      <div className="w-32">
                        <Input
                          label={`${group.label}${label}标准`}
                          type="number"
                          min={0}
                          max={2000}
                          placeholder="沿用文理科标准"
                          value={group.thresholds[targetKey] ?? ""}
                          onChange={(event) => updateSeparateThreshold(group.key, targetKey, event.target.value)}
                          onBlur={() => void autoSave()}
                        />
                      </div>
                      <output aria-label={`${group.label}${label}达线统计`} className="mb-2 whitespace-nowrap text-xs tabular-nums text-ink-600">
                        {separateStandardStats(group.classIds, targetKey)}
                      </output>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[11px] text-ink-400">
            <span>显示勾选控制标准；理科/文科优先适用本类标准，未启用时采用通用标准。单独排名组可另设标准。修改保存到当前届年级。</span>
            {autoSaving && <span className="text-emerald-700">正在自动保存…</span>}
          </div>
        </div>
      )}

      {report.classes.length === 0 ? (
        <EmptyState
          icon={<Table2 className="h-8 w-8" />}
          title="当前考试没有可统计的班级成绩"
          description="请检查上传成绩中的班级匹配，或在上方班级平均分表中重新显示班级。"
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
                <th className="sticky left-0 z-10 whitespace-nowrap border border-ink-300 bg-ink-50 px-2 py-1.5 text-center font-semibold">
                  总分分数段
                </th>
                {report.columns.map((column) => (
                  <th key={column.key} className={`whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-semibold ${column.kind === "class" ? "" : "bg-emerald-50 text-emerald-900"}`}>
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row) => (
                <tr key={row.threshold} className="bg-paper">
                  <th className={`sticky left-0 z-[5] whitespace-nowrap border border-ink-300 bg-paper px-2 py-1.5 text-center text-ink-800 ${row.isSpecial ? "font-black" : "font-semibold"}`}>
                    {row.threshold}分以上{row.isSpecial ? "（特别）" : ""}
                  </th>
                  {report.columns.map((column) => (
                    <td
                      key={column.key}
                      className={`whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-semibold tabular-nums text-ink-900 ${column.kind === "class" ? "" : "bg-emerald-50/50"} ${row.isSpecial ? "font-black" : ""}`}
                    >
                      {row.counts[column.key] || ""}
                    </td>
                  ))}
                </tr>
              ))}
              <tr data-testid="track-standard-summary" className="bg-amber-50/40">
                <td
                  colSpan={report.columns.length + 1}
                  className="border border-ink-300 px-3 py-2 text-center text-[11px] text-ink-700"
                >
                  <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-1">
                    {TOTAL_SCORE_STANDARD_LABELS.some(([key]) => report.generalVisibility[key]) && (
                      <span className="whitespace-nowrap">
                        <span className="font-semibold text-ink-900">通用标准：</span>
                        {TOTAL_SCORE_STANDARD_LABELS.filter(([key]) => report.generalVisibility[key]).map(([key, label], index) => (
                          <span key={key}>
                            {index > 0 && <span className="mx-1.5 text-ink-300">|</span>}
                            {label} {report.generalStandards[key] === null ? "未设置" : `${report.generalStandards[key]}分`}
                          </span>
                        ))}
                      </span>
                    )}
                    {(["science", "arts"] as const).filter((track) => TOTAL_SCORE_STANDARD_LABELS.some(([key]) => report.trackVisibility[track][key])).map((track) => (
                      <span key={track} className="whitespace-nowrap">
                        <span className="font-semibold text-ink-900">
                          {track === "science" ? "理科标准" : "文科标准"}：
                        </span>
                        {TOTAL_SCORE_STANDARD_LABELS.filter(([key]) => report.trackVisibility[track][key]).map(([key, label], index) => (
                          <span key={key}>
                            {index > 0 && <span className="mx-1.5 text-ink-300">|</span>}
                            {label} {report.trackStandards[track][key] === null
                              ? "未设置"
                              : `${report.trackStandards[track][key]}分`}
                          </span>
                        ))}
                      </span>
                    ))}
                    {report.separateStandards.map((group) => (
                      <span key={group.key} className="whitespace-nowrap">
                        <span className="font-semibold text-ink-900">{group.label}：</span>
                        {TOTAL_SCORE_STANDARD_LABELS.map(([key, label], index) => (
                          <span key={key}>
                            {index > 0 && <span className="mx-1.5 text-ink-300">|</span>}
                            {label} {group.thresholds[key] === null ? "沿用文理科标准" : `${group.thresholds[key]}分`}
                          </span>
                        ))}
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
              {report.summaryRows.map((row) => (
                <tr key={row.key} className="bg-paper">
                  <th className="sticky left-0 z-[5] whitespace-nowrap border border-ink-300 bg-paper px-2 py-1.5 text-center font-semibold text-ink-800">
                    {row.label}
                  </th>
                  {report.columns.map((column) => {
                    const value = row.values[column.key];
                    if (row.kind === "target" && row.targetKey && column.kind === "class" && column.classId) {
                      return (
                        <td key={column.key} className="whitespace-nowrap border border-ink-300 px-1.5 py-1 text-center">
                          <input
                            type="number"
                            min={0}
                            max={10000}
                            step={1}
                            aria-label={`${column.label}${row.label}`}
                            value={typeof value === "number" ? value : ""}
                            onChange={(event) => updateTarget(column.classId!, row.targetKey!, event.target.value)}
                            onBlur={() => void autoSave()}
                            className="w-14 rounded border border-ink-200 bg-paper px-1.5 py-1 text-center font-semibold tabular-nums text-ink-900 outline-none focus:border-gold-400"
                          />
                        </td>
                      );
                    }
                    return (
                      <td
                        key={column.key}
                        className={`whitespace-nowrap border border-ink-300 px-2 py-1.5 text-center font-semibold tabular-nums text-ink-900 ${column.kind === "class" ? "" : "bg-emerald-50/50"}`}
                      >
                        {row.kind === "count" && row.key !== "attendedCount" && value === 0 ? "" : value ?? "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2 text-xs text-ink-400">
            本科人数和本科率按选中的本科达线标准统计；达线比例以有有效总分的学生为分母；目标人数修改后自动保存到当前届年级。
          </div>
        </div>
      )}
      {customReports.map((custom) => (
        <section key={custom.customId} className="overflow-x-auto border-t border-ink-100 p-5">
          <div className="mb-3 flex min-w-max items-center justify-between gap-4">
            <h3 className="font-serif text-lg font-semibold text-ink-900">{custom.title}</h3>
            <div className="text-xs text-ink-500">统计学科：{gradeCustomTotals(effectiveClassAverageTemplate, exam.subjects).find((total) => total.id === custom.customId)?.subjects.join("、")}</div>
          </div>
          {adjusting && custom.customId && (
            <div className="mb-3 flex flex-wrap items-end gap-3 rounded border border-ink-200 bg-ink-50/50 p-3">
              {(["segmentMax", "segmentMin", "segmentSize"] as const).map((field) => (
                <div key={field} className="w-28">
                  <Input label={{ segmentMax: "最高分值", segmentMin: "最低分值", segmentSize: "分数间隔" }[field]}
                    type="number" min={field === "segmentSize" ? 1 : 0} max={2000}
                    value={effectiveTemplate.totalScoreSegmentOptions?.customTotalRanges?.[custom.customId!]?.[field]
                      ?? custom[field]}
                    onChange={(event) => updateCustomRange(custom.customId!, field, event.target.value)}
                    onBlur={() => void autoSave()} />
                </div>
              ))}
              <div className="w-48">
                <Input label="特别分数线（逗号分隔）"
                  defaultValue={(effectiveTemplate.totalScoreSegmentOptions?.customTotalSpecialThresholds?.[custom.customId] || []).join("，")}
                  onBlur={(event) => {
                    updateSegmentOptions({
                      customTotalSpecialThresholds: {
                        ...effectiveTemplate.totalScoreSegmentOptions?.customTotalSpecialThresholds,
                        [custom.customId!]: parseScoreLines(event.target.value),
                      },
                    });
                    void autoSave();
                  }} />
              </div>
              {TOTAL_SCORE_STANDARD_LABELS.map(([key, label]) => (
                <div key={key} className="flex items-end gap-2">
                  <label className="mb-3 flex items-center gap-1 text-[11px]">
                    <input type="checkbox" checked={custom.generalVisibility[key]}
                      aria-label={`${custom.customName}显示通用${label}标准`}
                      onChange={(event) => updateCustomVisibility(custom.customId!, key, event.target.checked)} />显示
                  </label>
                  <div className="w-28">
                    <Input label={`${custom.customName}通用${label}标准`} type="number" min={0} max={2000}
                      value={custom.generalStandards[key] ?? ""}
                      onChange={(event) => updateCustomStandard(custom.customId!, key, event.target.value)}
                      onBlur={() => void autoSave()} />
                  </div>
                </div>
              ))}
            </div>
          )}
          <table className="w-max min-w-full table-auto border-collapse text-[11px]">
            <thead><tr className="bg-ink-50">
              <th className="border border-ink-300 px-2 py-1.5">分数段</th>
              {custom.columns.map((column) => <th key={column.key} className="border border-ink-300 px-2 py-1.5">{column.label}</th>)}
            </tr></thead>
            <tbody>
              {custom.rows.map((row) => <tr key={row.threshold}>
                <th className={`border border-ink-300 px-2 py-1.5 ${row.isSpecial ? "font-black" : ""}`}>
                  {row.threshold}分以上{row.isSpecial ? "（特别）" : ""}
                </th>
                {custom.columns.map((column) => <td key={column.key} className={`border border-ink-300 px-2 py-1.5 text-center ${row.isSpecial ? "font-black" : ""}`}>{row.counts[column.key] || ""}</td>)}
              </tr>)}
              {custom.summaryRows.map((row) => <tr key={row.key} className="bg-ink-50">
                <th className="border border-ink-300 px-2 py-1.5">{row.label}</th>
                {custom.columns.map((column) => <td key={column.key} className="border border-ink-300 px-2 py-1.5 text-center">{row.values[column.key] ?? "—"}</td>)}
              </tr>)}
            </tbody>
          </table>
        </section>
      ))}
      <GradeReportNotes notes={buildGradeReportNotes(exam, settings)} />
    </Card>
  );
}
