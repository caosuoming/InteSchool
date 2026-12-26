import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  ArrowRight,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Copy,
  FileSpreadsheet,
  GraduationCap,
  MapPinned,
  RotateCcw,
  Save,
  Settings2,
  Trash2,
  TableProperties,
  Upload,
  UsersRound,
} from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { toast } from "@/stores/ui";
import { gradeService } from "@/services/grade";
import { quotaService } from "@/services/quota";
import type {
  GradeCohort,
  GradeCohortSettings,
  GradeExam,
  GradeExamSettings,
  GradeImportContext,
  UserQuotaSnapshot,
} from "@/types";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/utils";
import { canManageSchoolExams, isSchoolExamAdmin } from "@/lib/exam-permissions";
import {
  ASSIGNMENT_GRADE_SUBJECTS,
  buildDefaultGradeSettings,
  DEFAULT_ASSIGNMENT_RULES,
  normalizeGradeSettings,
} from "@/lib/grade-statistics";
import { GradeSettingsEditor } from "@/pages/students/GradeSettingsEditor";
import { previewGradeExam } from "@/lib/grade-exam-preview";
import { GradeImportWizard } from "@/pages/students/GradeImportWizard";
import { GradeClassAverageTable } from "@/pages/students/GradeClassAverageTable";
import { GradeTotalScoreSegmentTable } from "@/pages/students/GradeTotalScoreSegmentTable";
import { GradeSubjectScoreSegmentTable } from "@/pages/students/GradeSubjectScoreSegmentTable";
import { GradeElectiveScoreSegmentTable } from "@/pages/students/GradeElectiveScoreSegmentTable";
import { GradeTotalScoreRankingTable } from "@/pages/students/GradeTotalScoreRankingTable";
import { GradeClassStatisticsTable } from "@/pages/students/GradeClassStatisticsTable";
import { GradeExamAdjustmentPanel } from "@/pages/students/GradeExamAdjustmentPanel";
import ExamRoomArrangementPage from "@/pages/students/ExamRoomArrangementPage";
import { InvigilationTableSection } from "@/pages/exams/InvigilationTableSection";
import { TeachingScheduleSection } from "@/pages/exams/TeachingScheduleSection";
import {
  exportGradeClassStatisticsReport,
  exportGradeClassStatisticsByClassZip,
  exportGradeTablesOneToFive,
  GRADE_SUBJECT_OPTIONS,
} from "@/lib/grade-spreadsheet";
import {
  buildGradeClassStatisticsReport,
  DEFAULT_GRADE_CLASS_STATISTICS_OPTIONS,
  type GradeClassStatisticsOptions,
  type GradeClassStatisticsSort,
  sortGradeClassStatisticsReport,
} from "@/lib/grade-class-statistics";

export type MyExamsSection = "rooms" | "invigilation" | "grades" | "schedule";

const DEFAULT_COHORT_SUBJECTS = ["语文", "数学", "英语", "物理", "化学", "生物", "政治", "历史", "地理"];

/** 兼容旧缓存：后端始终返回 graduated，旧数据可按标签后缀回退识别。 */
function isGraduatedCohort(cohort: GradeCohort): boolean {
  return cohort.graduated === true
    || (cohort.graduated === undefined && cohort.label.includes("（已毕业）"));
}

function gradeExamTimestamp(exam: GradeExam): number {
  const value = exam.examDate ? `${exam.examDate}T00:00:00` : exam.createdAt;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function ExamSectionTabs({
  section,
  quota,
  canManageExams,
}: {
  section: MyExamsSection;
  quota: UserQuotaSnapshot | null;
  canManageExams: boolean;
}) {
  return (
    <div className="mb-5 flex gap-1 rounded-xl border border-ink-100 bg-paper p-1.5 shadow-sm">
      {([
        ["rooms", "/my-exams/rooms", "考场布置", MapPinned, "examRoom"],
        ["invigilation", "/my-exams/invigilation", "监考表", ClipboardCheck, "invigilation"],
        ["grades", "/my-exams/grades", "成绩统计", FileSpreadsheet, "gradeStatistics"],
        ["schedule", "/my-exams/schedule", "排课表", CalendarRange, null],
      ] as const).filter(([value]) => canManageExams || value === "grades").map(([value, path, label, Icon, usageKey]) => (
        <Link
          key={value}
          to={path}
          className={cn(
            "flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors",
            section === value
              ? "bg-ink-900 text-paper shadow-sm"
              : "text-ink-500 hover:bg-ink-50 hover:text-ink-800",
          )}
        >
          <Icon className="h-4 w-4" />
          {label}
          {usageKey && (
            <span className={cn(
              "rounded px-1.5 py-0.5 text-[10px]",
              section === value ? "bg-white/15 text-paper" : "bg-ink-100 text-ink-500",
            )}>
              剩余 {quota?.exam[usageKey].remaining ?? "—"} 次
            </span>
          )}
        </Link>
      ))}
    </div>
  );
}

function addSubject(
  current: GradeExamSettings,
  subject: string,
  context: GradeImportContext,
): GradeExamSettings {
  const classSubjectTeacherIds = Object.fromEntries(context.classes.map((classItem) => [
    classItem.id,
    {
      ...current.classSubjectTeacherIds?.[classItem.id],
      [subject]: context.teachers
        .filter((teacher) => (
          teacher.subject === subject
          && teacher.teachingClassIds?.includes(classItem.id)
        ))
        .map((teacher) => teacher.id),
    },
  ]));
  const classSubjectTeacherNames = Object.fromEntries(context.classes.map((classItem) => [
    classItem.id,
    {
      ...current.classSubjectTeacherNames?.[classItem.id],
      [subject]: current.classSubjectTeacherNames?.[classItem.id]?.[subject] || [],
    },
  ]));
  const usesAssignment = ASSIGNMENT_GRADE_SUBJECTS.includes(
    subject as (typeof ASSIGNMENT_GRADE_SUBJECTS)[number],
  );
  return {
    ...current,
    subjectTeacherIds: {
      ...current.subjectTeacherIds,
      [subject]: [...new Set(Object.values(classSubjectTeacherIds)
        .flatMap((classTeachers) => classTeachers[subject] || []))],
    },
    classSubjectTeacherIds,
    classSubjectTeacherNames,
    assignmentRules: usesAssignment
      ? {
          ...current.assignmentRules,
          [subject]: DEFAULT_ASSIGNMENT_RULES.map((rule) => ({ ...rule })),
        }
      : current.assignmentRules,
    classSubjects: current.classSubjects.map((item) => ({
      ...item,
      examSubjects: item.examSubjects.includes(subject) ? item.examSubjects : [...item.examSubjects, subject],
      statisticSubjects: item.statisticSubjects.includes(subject)
        ? item.statisticSubjects
        : [...item.statisticSubjects, subject],
    })),
    templates: current.templates.map((item) => ({
      ...item,
      subjects: item.subjects.includes(subject) ? item.subjects : [...item.subjects, subject],
    })),
  };
}

function GradePreprocessing({
  schoolId,
  teacherId,
  cohorts,
  cohortKey,
  onCohortChange,
  isSchoolAdmin = false,
  canManageExams = true,
}: {
  schoolId: string;
  teacherId: string;
  cohorts: GradeCohort[];
  cohortKey: string;
  onCohortChange: (value: string) => void;
  isSchoolAdmin?: boolean;
  canManageExams?: boolean;
}) {
  const [context, setContext] = useState<GradeImportContext | null>(null);
  const [record, setRecord] = useState<GradeCohortSettings | null>(null);
  const [exams, setExams] = useState<GradeExam[]>([]);
  const [recycleBin, setRecycleBin] = useState<GradeExam[]>([]);
  const [selectedExamId, setSelectedExamId] = useState("");
  const [unlockPassword, setUnlockPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [cohortDraft, setCohortDraft] = useState<GradeExamSettings | null>(null);
  const [examDraft, setExamDraft] = useState<GradeExamSettings | null>(null);
  const [settingsScope, setSettingsScope] = useState<"cohort" | "exam">("cohort");
  const [copySource, setCopySource] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [showGraduatedCohorts, setShowGraduatedCohorts] = useState(false);
  const [classStatisticsOptions, setClassStatisticsOptions] = useState<GradeClassStatisticsOptions>({
    ...DEFAULT_GRADE_CLASS_STATISTICS_OPTIONS,
    comparisonExamIds: [],
  });
  const autoSaveQueue = useRef<Promise<void>>(Promise.resolve());
  const lastSelectedExam = useRef("");

  const load = useCallback(async () => {
    if (!cohortKey) {
      setContext(null);
      setRecord(null);
      setExams([]);
      setRecycleBin([]);
      setSelectedExamId("");
      setSubjects([]);
      setCohortDraft(null);
      setExamDraft(null);
      return;
    }
    setLoading(true);
    try {
      const [nextContext, nextRecord, nextExams, deletedExams] = await Promise.all([
        gradeService.getImportContext(schoolId, cohortKey),
        gradeService.getCohortSettings(schoolId, cohortKey),
        gradeService.listExams(schoolId, cohortKey),
        isSchoolAdmin ? gradeService.listExamRecycleBin(schoolId) : Promise.resolve([]),
      ]);
      const nextSubjects = nextRecord?.subjects?.length
        ? nextRecord.subjects
        : DEFAULT_COHORT_SUBJECTS;
      const classSubjectAvailability = Object.fromEntries(
        Object.entries(nextContext.classProfiles || {})
          .filter(([, profile]) => profile.hasImportedScores)
          .map(([classId, profile]) => [classId, profile.scoreSubjects]),
      );
      const baseSettings = nextRecord?.settings || buildDefaultGradeSettings(
        nextSubjects,
        nextContext.classes.map((item) => item.id),
        nextContext.teachers,
        classSubjectAvailability,
        Object.fromEntries(Object.entries(nextContext.classProfiles || {}).map(
          ([classId, profile]) => [classId, profile.subjectSelections],
        )),
      );
      const nextSettings = normalizeGradeSettings(
        nextContext.templateProfile
          ? { ...baseSettings, templates: structuredClone(nextContext.templateProfile.templates) }
          : baseSettings,
        nextSubjects,
        nextContext.classes.map((item) => item.id),
        nextContext.teachers.map((item) => item.id),
      );
      setContext(nextContext);
      setRecord(nextRecord);
      setExams(nextExams);
      setRecycleBin(deletedExams.filter((item) => item.cohortKey === cohortKey));
      setSelectedExamId((current) => (
        nextExams.some((item) => item.id === current) ? current : nextExams[0]?.id || ""
      ));
      setSubjects(nextSubjects);
      setCohortDraft(nextSettings);
      setCopySource("");
    } catch (error) {
      toast.error("加载年级预处理配置失败", error instanceof Error ? error.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [cohortKey, isSchoolAdmin, schoolId]);

  useEffect(() => {
    void load();
  }, [load]);

  const otherCohorts = useMemo(
    () => cohorts.filter((item) => item.key !== cohortKey),
    [cohortKey, cohorts],
  );
  const selectedCohort = useMemo(
    () => cohorts.find((item) => item.key === cohortKey) || null,
    [cohortKey, cohorts],
  );
  const activeCohorts = useMemo(
    () => cohorts.filter((item) => !isGraduatedCohort(item)),
    [cohorts],
  );
  const graduatedCohorts = useMemo(
    () => cohorts.filter(isGraduatedCohort),
    [cohorts],
  );
  useEffect(() => {
    if (selectedCohort && isGraduatedCohort(selectedCohort)) setShowGraduatedCohorts(true);
  }, [selectedCohort]);

  const cohortOptionLabel = (item: GradeCohort) => `${item.label}（${item.studentCount} 人）`;
  const renderCohortButton = (item: GradeCohort) => {
    const selected = item.key === cohortKey;
    return (
      <button
        key={item.key}
        type="button"
        aria-pressed={selected}
        aria-label={`选择年级 ${cohortOptionLabel(item)}`}
        onClick={() => onCohortChange(item.key)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
          selected
            ? "border-gold-400 bg-gold-50 text-ink-900"
            : "border-ink-200 bg-white text-ink-600 hover:border-ink-300 hover:bg-mist",
        )}
      >
        {isGraduatedCohort(item) && <GraduationCap className="h-3.5 w-3.5 text-gold-600" />}
        {item.label}
        <span className="text-[10px] text-ink-400">{item.studentCount} 人</span>
      </button>
    );
  };
  const selectedExam = useMemo(
    () => exams.find((item) => item.id === selectedExamId) || exams[0] || null,
    [exams, selectedExamId],
  );
  const useExamSettings = settingsScope === "exam" && Boolean(selectedExam?.statisticsSavedAt);
  const draft = useExamSettings ? (examDraft || selectedExam?.settings || null) : cohortDraft;
  const setDraft = (settings: GradeExamSettings) => {
    if (useExamSettings) setExamDraft(settings);
    else setCohortDraft(settings);
  };
  const canEditSelected = Boolean(
    canManageExams && selectedExam && (selectedExam.teacherId === teacherId || isSchoolAdmin),
  );
  const readOnly = !canManageExams || Boolean(selectedExam && !canEditSelected);
  const previewExam = useMemo(() => selectedExam && draft && context
    && !readOnly && !selectedExam.publication && !selectedExam.accessControl?.locked
    ? previewGradeExam(selectedExam, draft, context)
    : selectedExam, [selectedExam, draft, context, readOnly]);
  useEffect(() => {
    const key = `${cohortKey}:${selectedExam?.id || ""}:${Boolean(selectedExam?.accessControl?.locked)}`;
    if (lastSelectedExam.current === key) return;
    lastSelectedExam.current = key;
    setExamDraft(selectedExam && !selectedExam.accessControl?.locked
      ? structuredClone(selectedExam.settings) : null);
    setSettingsScope(selectedExam?.statisticsSavedAt && !selectedExam.accessControl?.locked ? "exam" : "cohort");
    setClassStatisticsOptions({
      ...DEFAULT_GRADE_CLASS_STATISTICS_OPTIONS,
      ...selectedExam?.classStatisticsOptions,
      comparisonExamIds: [...(selectedExam?.classStatisticsOptions?.comparisonExamIds || [])],
    });
  }, [cohortKey, selectedExam]);

  const previousExams = useMemo(() => {
    if (!selectedExam) return [];
    const selectedTimestamp = gradeExamTimestamp(selectedExam);
    return exams
      .filter((item) => item.id !== selectedExam.id && !item.accessControl?.locked && gradeExamTimestamp(item) < selectedTimestamp)
      .sort((left, right) => gradeExamTimestamp(right) - gradeExamTimestamp(left));
  }, [exams, selectedExam]);
  const classAverageTemplate = useMemo(
    () => draft?.templates.find((item) => item.kind === "classAverage") || null,
    [draft?.templates],
  );
  const totalScoreSegmentTemplate = useMemo(
    () => draft?.templates.find((item) => item.kind === "totalScoreSegment") || null,
    [draft?.templates],
  );

  useEffect(() => {
    const allowedIds = new Set(previousExams.map((item) => item.id));
    setClassStatisticsOptions((current) => {
      const comparisonExamIds = current.comparisonExamIds.filter((id) => allowedIds.has(id));
      return comparisonExamIds.length === current.comparisonExamIds.length
        ? current
        : { ...current, comparisonExamIds };
    });
  }, [previousExams]);

  useEffect(() => {
    if (!selectedExam?.accessControl?.locked) return;
    const token = sessionStorage.getItem(`grade-access:${teacherId}:${selectedExam.id}`);
    if (!token) return;
    let active = true;
    gradeService.getExam(selectedExam.id, token).then((exam) => {
      if (active && exam) setExams((items) => items.map((item) => item.id === exam.id ? exam : item));
    }).catch(() => sessionStorage.removeItem(`grade-access:${teacherId}:${selectedExam.id}`));
    return () => { active = false; };
  }, [selectedExam?.id, selectedExam?.accessControl?.locked, teacherId]);

  const unlockSelectedExam = async () => {
    if (!selectedExam || !unlockPassword.trim()) return;
    setUnlocking(true);
    try {
      const token = await gradeService.unlockExam(selectedExam.id, unlockPassword);
      const full = await gradeService.getExam(selectedExam.id, token);
      if (!full) throw new Error("成绩考试不存在");
      sessionStorage.setItem(`grade-access:${teacherId}:${selectedExam.id}`, token);
      setExams((items) => items.map((item) => item.id === full.id ? full : item));
      setUnlockPassword("");
    } catch (error) {
      toast.error("验证访问密码失败", error instanceof Error ? error.message : undefined);
    } finally {
      setUnlocking(false);
    }
  };

  const handleImported = (exam: GradeExam) => {
    setImportOpen(false);
    setExams((current) => [exam, ...current.filter((item) => item.id !== exam.id)]);
    setSelectedExamId(exam.id);
    setSubjects(exam.subjects);
    setCohortDraft(structuredClone(exam.settings));
    setContext((current) => current ? {
      ...current,
      classProfiles: Object.fromEntries(current.classes.map((classItem) => {
        const imported = exam.records.filter((record) => record.classId === classItem.id);
        const previous = current.classProfiles?.[classItem.id];
        return [classItem.id, {
          ...previous,
          subjectSelections: [...new Set([
            ...(previous?.subjectSelections || []),
            ...imported.map((record) => record.subjectSelection?.trim()).filter((value): value is string => Boolean(value)),
          ])],
          scoreSubjects: exam.subjects.filter((subject) => imported.some((record) =>
            typeof record.scores[subject] === "number" || typeof record.sourceAssignedScores?.[subject] === "number")),
          hasImportedScores: imported.length > 0,
        }];
      })),
      sampleRecords: exam.records.slice(0, 8),
    } : current);
  };

  const handleExamUpdated = useCallback((exam: GradeExam) => {
    setExams((current) => current.map((item) => item.id === exam.id ? exam : item));
    setContext((current) => current ? {
      ...current,
      sampleRecords: exam.records.slice(0, 8),
    } : current);
  }, []);

  const toggleSubject = (subject: string) => {
    if (!context || !cohortDraft || readOnly || settingsScope === "exam") return;
    const selected = subjects.includes(subject);
    const nextSubjects = selected
      ? subjects.filter((item) => item !== subject)
      : [...subjects, subject];
    if (nextSubjects.length === 0) {
      toast.error("至少保留一个成绩科目");
      return;
    }
    const expanded = selected ? cohortDraft : addSubject(cohortDraft, subject, context);
    setSubjects(nextSubjects);
    setCohortDraft(normalizeGradeSettings(
      expanded,
      nextSubjects,
      context.classes.map((item) => item.id),
      context.teachers.map((item) => item.id),
    ));
  };

  const save = async () => {
    if (!cohortDraft || !cohortKey || readOnly || settingsScope === "exam") return;
    setSaving(true);
    try {
      const saved = await gradeService.saveCohortSettings(
        schoolId,
        teacherId,
        cohortKey,
        subjects,
        cohortDraft,
      );
      const refreshedExams = await gradeService.listExams(schoolId, cohortKey);
      setRecord(saved);
      setExams(refreshedExams);
      setSelectedExamId((current) => (
        refreshedExams.some((item) => item.id === current) ? current : refreshedExams[0]?.id || ""
      ));
      setSubjects(saved.subjects);
      setCohortDraft(structuredClone(saved.settings));
      toast.success("同届配置已保存", "未单独保存配置的考试将使用新配置；已保存的统计保持不变");
    } catch (error) {
      toast.error("保存失败", error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const saveExamStatistics = useCallback(async (
    exam: GradeExam,
    nextDraft: GradeExamSettings,
    options: GradeClassStatisticsOptions,
  ): Promise<GradeExam> => {
    const updated = await gradeService.saveExamStatistics(exam.id, nextDraft, options);
    handleExamUpdated(updated);
    setExamDraft(structuredClone(updated.settings));
    setSettingsScope("exam");
    setClassStatisticsOptions(updated.classStatisticsOptions || options);
    return updated;
  }, [handleExamUpdated]);

  const saveCurrentStatistics = useCallback(async () => {
    if (!selectedExam || !draft || !canEditSelected || selectedExam.publication) return;
    setSaving(true);
    try {
      await autoSaveQueue.current;
      const saved = await gradeService.saveCohortSettings(schoolId, teacherId, cohortKey, subjects, draft);
      setRecord(saved);
      setCohortDraft(structuredClone(saved.settings));
      await saveExamStatistics(selectedExam, draft, classStatisticsOptions);
      toast.success("本次成绩统计配置已保存", "本次配置已独立保存，并更新同届复用配置");
    } catch (error) {
      toast.error("保存本次成绩统计失败", error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  }, [selectedExam, draft, canEditSelected, classStatisticsOptions, saveExamStatistics, schoolId, teacherId, cohortKey, subjects]);

  const saveTeacherImport = useCallback(async (nextDraft: GradeExamSettings): Promise<GradeExamSettings> => {
    if (!cohortKey || readOnly || selectedExam?.publication) return draft ? structuredClone(draft) : nextDraft;
    setSaving(true);
    try {
      if (useExamSettings && selectedExam) {
        const updated = await saveExamStatistics(selectedExam, nextDraft, classStatisticsOptions);
        return structuredClone(updated.settings);
      }
      const saved = await gradeService.saveCohortSettings(
        schoolId, teacherId, cohortKey, subjects, nextDraft,
      );
      const refreshedExams = await gradeService.listExams(schoolId, cohortKey);
      setRecord(saved);
      setExams(refreshedExams);
      setSubjects(saved.subjects);
      setCohortDraft(structuredClone(saved.settings));
      return structuredClone(saved.settings);
    } finally {
      setSaving(false);
    }
  }, [cohortKey, classStatisticsOptions, draft, readOnly, schoolId, selectedExam, subjects, teacherId, useExamSettings, saveExamStatistics]);

  const autoSaveSegmentSettings = useCallback((nextDraft: GradeExamSettings) => {
    if (!cohortKey || readOnly || selectedExam?.publication) return Promise.resolve();
    autoSaveQueue.current = autoSaveQueue.current.then(async () => {
      try {
        if (useExamSettings && selectedExam) {
          await saveExamStatistics(selectedExam, nextDraft, classStatisticsOptions);
        } else {
          const saved = await gradeService.saveCohortSettings(
            schoolId, teacherId, cohortKey, subjects, nextDraft,
          );
          setRecord(saved);
        }
      } catch (error) {
        toast.error("目标与达线标准自动保存失败", error instanceof Error ? error.message : undefined);
      }
    });
    return autoSaveQueue.current;
  }, [cohortKey, classStatisticsOptions, readOnly, schoolId, selectedExam, subjects, teacherId, useExamSettings, saveExamStatistics]);

  const autoSaveClassAverageSettings = useCallback((nextDraft: GradeExamSettings) => {
    if (!cohortKey || readOnly || selectedExam?.publication) return Promise.resolve();
    autoSaveQueue.current = autoSaveQueue.current.then(async () => {
      try {
        const saved = await gradeService.saveCohortSettings(
          schoolId, teacherId, cohortKey, subjects, nextDraft,
        );
        setRecord(saved);
        if (useExamSettings && selectedExam) {
          const updated = await gradeService.saveExamStatistics(selectedExam.id, nextDraft, classStatisticsOptions);
          handleExamUpdated(updated);
        }
      } catch (error) {
        toast.error("个性化分差自动保存失败", error instanceof Error ? error.message : undefined);
      }
    });
    return autoSaveQueue.current;
  }, [cohortKey, readOnly, selectedExam, schoolId, teacherId, subjects, useExamSettings, classStatisticsOptions, handleExamUpdated]);

  const downloadTablesOneToFive = useCallback(async () => {
    if (!selectedExam || !classAverageTemplate || !totalScoreSegmentTemplate) {
      throw new Error("当前考试缺少表一至表五所需的统计模板");
    }
    await quotaService.consumeExamUsage(teacherId, "gradeStatistics");
    await exportGradeTablesOneToFive({
      exam: previewExam!,
      settings: draft,
      context,
      classAverageTemplate,
      totalScoreSegmentTemplate,
    });
  }, [classAverageTemplate, context, draft, previewExam, selectedExam, teacherId, totalScoreSegmentTemplate]);

  const printTablesOneToFive = useCallback(() => {
    document.body.classList.add("grade-summary-printing");
    try {
      window.print();
    } finally {
      document.body.classList.remove("grade-summary-printing");
    }
  }, []);

  const downloadClassStatistics = useCallback(async (sort: GradeClassStatisticsSort | null, mode: "workbook" | "zip" = "workbook") => {
    if (!selectedExam) throw new Error("请选择需要导出的考试");
    const report = buildGradeClassStatisticsReport(
      previewExam!,
      previousExams,
      classStatisticsOptions,
    );
    await quotaService.consumeExamUsage(teacherId, "gradeStatistics");
    const sorted = sortGradeClassStatisticsReport(report, sort);
    if (mode === "zip") {
      await exportGradeClassStatisticsByClassZip(sorted, selectedExam.name, previewExam!);
    } else {
      await exportGradeClassStatisticsReport(sorted, selectedExam.name, previewExam!);
    }
  }, [classStatisticsOptions, previousExams, previewExam, selectedExam, teacherId]);

  const copy = async () => {
    if (!copySource || !cohortKey || readOnly || settingsScope === "exam") return;
    setCopying(true);
    try {
      const copied = await gradeService.copyCohortSettings(
        schoolId,
        teacherId,
        copySource,
        cohortKey,
      );
      setRecord(copied);
      setSubjects(copied.subjects);
      setCohortDraft(structuredClone(copied.settings));
      setCopySource("");
      toast.success("已复制年级配置", "班级配置已按目标年级重新对应，可继续修改后保存");
    } catch (error) {
      toast.error("复制失败", error instanceof Error ? error.message : undefined);
    } finally {
      setCopying(false);
    }
  };

  const deleteExam = async () => {
    if (!selectedExam || !canEditSelected) return;
    if (!window.confirm(`确定将「${selectedExam.name}」的成绩统计移入回收站吗？`)) return;
    try {
      await gradeService.deleteExam(selectedExam.id);
      toast.success("成绩统计已移入回收站");
      await load();
    } catch (error) {
      toast.error("删除失败", error instanceof Error ? error.message : undefined);
    }
  };

  const restoreExam = async (examId: string) => {
    if (!isSchoolAdmin) return;
    try {
      const restored = await gradeService.restoreExam(examId);
      toast.success("成绩统计已恢复");
      await load();
      setSelectedExamId(restored.id);
    } catch (error) {
      toast.error("恢复失败", error instanceof Error ? error.message : undefined);
    }
  };

  if (!cohortKey) {
    return <Card><EmptyState icon={<FileSpreadsheet className="h-8 w-8" />} title="请选择需要配置的年级" /></Card>;
  }
  if (loading || !context || !draft) {
    return <div className="flex justify-center py-24"><Spinner size={32} /></div>;
  }

  return (
    <div className="grade-preprocessing space-y-4">
      <Card className="p-5">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,28rem)_minmax(0,1fr)_auto] xl:items-end">
          <div className="lg:min-w-0">
            <div className="text-sm font-medium text-ink-700">所属年级</div>
            <div
              aria-label="当前所属年级"
              className="mt-1.5 flex items-center gap-2 rounded-lg border border-gold-400 bg-gold-50 px-3 py-2 shadow-sm"
            >
              <span className="text-sm font-semibold text-ink-900">
                {selectedCohort ? cohortOptionLabel(selectedCohort) : "未选择年级"}
              </span>
              <Badge variant={selectedCohort && isGraduatedCohort(selectedCohort) ? "amber" : "green"} className="ml-auto shrink-0">
                {selectedCohort && isGraduatedCohort(selectedCohort) ? "已毕业" : "当前在读"}
              </Badge>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {activeCohorts.map(renderCohortButton)}
              {!showGraduatedCohorts && selectedCohort && isGraduatedCohort(selectedCohort)
                && renderCohortButton(selectedCohort)}
              {graduatedCohorts.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  aria-expanded={showGraduatedCohorts}
                  onClick={() => setShowGraduatedCohorts((current) => !current)}
                >
                  {showGraduatedCohorts
                    ? <ChevronDown className="h-3.5 w-3.5" />
                    : <ChevronRight className="h-3.5 w-3.5" />}
                  已毕业年级 ({graduatedCohorts.length})
                </Button>
              )}
            </div>
            {graduatedCohorts.length > 0 && showGraduatedCohorts && (
              <div aria-label="已毕业年级" className="mt-2 flex flex-wrap items-center gap-1.5 rounded-md border border-dashed border-ink-200 bg-mist/40 p-2">
                {graduatedCohorts.map(renderCohortButton)}
                <span className="text-[11px] text-ink-400">已毕业年级仍可展开选择并查看历史成绩统计。</span>
              </div>
            )}
          </div>
          {canManageExams && <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
            <Select
              label="从其他年级复制"
              value={copySource}
              onChange={(event) => setCopySource(event.target.value)}
              placeholder="选择已有配置的年级"
              options={otherCohorts.map((item) => ({ value: item.key, label: item.label }))}
            />
            <Button variant="outline" onClick={copy} disabled={!copySource || readOnly || settingsScope === "exam"} loading={copying}>
              <Copy className="h-4 w-4" />复制并适配
            </Button>
          </div>}
          {canManageExams && <div className="flex gap-2">
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" />导入成绩
            </Button>
            <Button variant="gold" onClick={save} loading={saving} disabled={readOnly || settingsScope === "exam" || Boolean(selectedExam?.publication)}>
              <Save className="h-4 w-4" />保存同届配置以复用
            </Button>
          </div>}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-4 text-xs text-ink-500">
          <Badge variant={record ? "green" : "amber"}>{record ? "已保存" : "尚未保存"}</Badge>
          <span>按毕业届别复用配置，升入新年级仍可沿用；已保存的单次成绩统计不会被同届配置覆盖。</span>
          {record && <span>最后更新：{new Date(record.updatedAt).toLocaleString("zh-CN")}</span>}
          <Link to="/my-students/grades" className="ml-auto inline-flex items-center gap-1 text-gold-700 hover:text-gold-800">
            查看已导入成绩<ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </Card>

      <Card className="p-0 overflow-hidden">
        <div className="flex items-start gap-3 border-b border-ink-100 px-5 py-4">
          <div className="rounded-lg bg-emerald-50 p-2 text-emerald-700"><ClipboardList className="h-4 w-4" /></div>
          <div>
            <div className="font-medium text-ink-900">同届考试科目</div>
            <div className="mt-0.5 text-xs text-ink-500">导入具体考试时会按实际 Excel 科目自动裁剪；此处维护年级可复用的完整科目集合。</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 p-5">
          {GRADE_SUBJECT_OPTIONS.map((subject) => {
            const selected = subjects.includes(subject);
            return (
              <button
                key={subject}
                type="button"
                disabled={readOnly}
                onClick={() => toggleSubject(subject)}
                className={cn(
                  "rounded-md border px-3 py-1.5 text-xs transition-colors",
                  selected
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : "border-ink-200 bg-paper text-ink-500 hover:border-ink-300",
                )}
              >
                {selected ? "✓ " : "+ "}{subject}
              </button>
            );
          })}
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4"><UsersRound className="mb-2 h-5 w-5 text-teal-600" /><div className="font-medium text-sm">班级任课教师</div><div className="mt-1 text-xs text-ink-500">{Object.values(draft.classSubjectTeacherIds || {}).flatMap((item) => Object.values(item)).flat().length + Object.values(draft.classSubjectTeacherNames || {}).flatMap((item) => Object.values(item)).flat().length} 个教师关联</div></Card>
        <Card className="p-4"><Settings2 className="mb-2 h-5 w-5 text-gold-600" /><div className="font-medium text-sm">选修课赋分表</div><div className="mt-1 text-xs text-ink-500">{Object.keys(draft.assignmentRules).length} 个赋分科目</div></Card>
        <Card className="p-4"><TableProperties className="mb-2 h-5 w-5 text-purple-600" /><div className="font-medium text-sm">成绩模板</div><div className="mt-1 text-xs text-ink-500">{draft.templates.filter((item) => item.enabled).length} 个启用模板</div></Card>
      </div>

      {exams.length === 0 ? (
        <Card>
          <EmptyState
            icon={<TableProperties className="h-8 w-8" />}
            title="尚未上传该年级成绩"
            description="导入成绩后，系统会在这里自动生成可调整的班级平均分和总分分数段统计表。"
            action={canManageExams ? (
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <Upload className="h-4 w-4" />导入成绩
              </Button>
            ) : undefined}
          />
        </Card>
      ) : (
        <>
          <Card className="p-4 space-y-3">
            <div className="grid gap-3 md:grid-cols-[minmax(0,26rem)_minmax(0,18rem)] md:items-end">
              <Select
                label="统计数据来源"
                value={selectedExam?.id || ""}
                onChange={(event) => setSelectedExamId(event.target.value)}
                options={exams.map((exam) => ({
                  value: exam.id,
                  label: `${exam.name}${exam.examDate ? `（${exam.examDate}）` : ""}`,
                }))}
              />
              <Select
                label="配置编辑范围"
                value={settingsScope}
                onChange={(event) => setSettingsScope(event.target.value as "cohort" | "exam")}
                options={[
                  { value: "cohort", label: "同届复用配置" },
                  ...(selectedExam?.statisticsSavedAt && !selectedExam.accessControl?.locked
                    ? [{ value: "exam", label: "本次成绩统计独立配置" }] : []),
                ]}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-3 text-xs text-ink-500">
              <span data-testid="grade-source-hint">已上传 {exams.length} 次考试；未单独保存时沿用同届配置，保存后可独立调整本次统计。</span>
              <span className="flex items-center gap-2">
                {readOnly && <Badge variant="amber">只读</Badge>}
                {selectedExam && canEditSelected && (
                  <Button variant="ghost" size="sm" onClick={() => void deleteExam()}>
                    <Trash2 className="h-3.5 w-3.5 text-red-500" />移入回收站
                  </Button>
                )}
              </span>
            </div>
          </Card>
          {selectedExam?.accessControl?.locked ? (
            <Card className="p-5 space-y-4">
              <h2 className="font-medium text-ink-900">成绩统计已设置访问密码</h2>
              <p className="text-sm text-ink-500">请输入上传者设置的访问密码或一次性密码，验证后才能查看成绩。</p>
              <div className="flex items-end gap-3">
                <div className="max-w-sm flex-1"><Input label="访问密码" type="password" value={unlockPassword}
                  onChange={(event) => setUnlockPassword(event.target.value)}
                  onKeyDown={(event) => { if (event.key === "Enter") void unlockSelectedExam(); }} /></div>
                <Button variant="gold" disabled={!unlockPassword.trim()} loading={unlocking}
                  onClick={() => void unlockSelectedExam()}>解锁成绩统计</Button>
              </div>
            </Card>
          ) : (
            <>
          {selectedExam && (
            <GradeExamAdjustmentPanel
              exam={previewExam ?? selectedExam}
              onExamUpdated={handleExamUpdated}
              onSaveStatistics={canEditSelected && !selectedExam.publication && (!selectedExam.statisticsSavedAt || useExamSettings)
                ? saveCurrentStatistics : undefined}
              statisticsSavedAt={selectedExam.statisticsSavedAt}
              statisticsSaving={saving}
              onDownloadTablesOneToFive={canManageExams ? downloadTablesOneToFive : undefined}
              onPrintTablesOneToFive={classAverageTemplate && totalScoreSegmentTemplate
                ? printTablesOneToFive
                : undefined}
              readOnly={readOnly}
              canManageAccess={selectedExam.teacherId === teacherId}
              teachers={context?.teachers || []}
            />
          )}
          <div className="grade-summary-print-root space-y-4">
            {selectedExam && classAverageTemplate && (
              <GradeClassAverageTable
                exam={previewExam!}
                settings={draft}
                template={classAverageTemplate}
                context={context}
                onChange={readOnly || Boolean(selectedExam?.publication) ? () => {} : setDraft}
                onAutoSave={readOnly || selectedExam?.publication ? undefined : autoSaveClassAverageSettings}
              />
            )}
            {selectedExam && totalScoreSegmentTemplate && (
              <>
              <GradeTotalScoreSegmentTable
                exam={previewExam!}
                settings={draft}
                template={totalScoreSegmentTemplate}
                classAverageTemplate={classAverageTemplate || undefined}
                context={context}
                onChange={readOnly || Boolean(selectedExam?.publication) ? () => {} : setDraft}
                onAutoSave={readOnly || selectedExam?.publication ? undefined : autoSaveSegmentSettings}
              />
              <GradeSubjectScoreSegmentTable
                exam={previewExam!}
                settings={draft}
                template={totalScoreSegmentTemplate}
                classAverageTemplate={classAverageTemplate || undefined}
                context={context}
                onChange={readOnly || Boolean(selectedExam?.publication) ? () => {} : setDraft}
                onAutoSave={readOnly || selectedExam?.publication ? undefined : autoSaveSegmentSettings}
              />
              <GradeElectiveScoreSegmentTable
                exam={previewExam!}
                settings={draft}
                template={totalScoreSegmentTemplate}
                classAverageTemplate={classAverageTemplate || undefined}
                context={context}
                onChange={readOnly || Boolean(selectedExam?.publication) ? () => {} : setDraft}
                onAutoSave={readOnly || selectedExam?.publication ? undefined : autoSaveSegmentSettings}
              />
              <GradeTotalScoreRankingTable
                exam={previewExam!}
                settings={draft}
                template={totalScoreSegmentTemplate}
                classAverageTemplate={classAverageTemplate || undefined}
                context={context}
                onChange={readOnly || Boolean(selectedExam?.publication) ? () => {} : setDraft}
                onAutoSave={readOnly || selectedExam?.publication ? undefined : autoSaveSegmentSettings}
              />
              </>
            )}
          </div>
          {selectedExam && (
            <GradeClassStatisticsTable
              exam={previewExam!}
              comparisonExams={previousExams}
              options={classStatisticsOptions}
              onOptionsChange={setClassStatisticsOptions}
              onDownload={canManageExams ? downloadClassStatistics : undefined}
            />
          )}
            </>
          )}
        </>
      )}

      {isSchoolAdmin && (
        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="font-medium text-ink-900">成绩统计回收站</div>
              <div className="mt-1 text-xs text-ink-500">仅学校管理员可查看和恢复当前年级已删除的成绩统计。</div>
            </div>
            <Badge variant="ink">{recycleBin.length} 个</Badge>
          </div>
          {recycleBin.length > 0 && (
            <div className="mt-4 divide-y divide-ink-100 rounded-lg border border-ink-100">
              {recycleBin.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <div className="text-sm font-medium text-ink-800">{item.name}</div>
                    <div className="mt-0.5 text-xs text-ink-400">{item.examDate || "日期待定"} · 删除于 {item.deletedAt ? new Date(item.deletedAt).toLocaleString("zh-CN") : "—"}</div>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => void restoreExam(item.id)}>
                    <RotateCcw className="h-3.5 w-3.5" />恢复
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {canManageExams && !selectedExam?.accessControl?.locked && <GradeSettingsEditor
        settings={draft}
        subjects={subjects}
        context={context}
        onChange={readOnly || Boolean(selectedExam?.publication) ? () => {} : setDraft}
        onTeacherImport={selectedExam?.publication ? undefined : saveTeacherImport}
        section="settings"
        records={previewExam?.records || []}
      />}

      {canManageExams && <GradeImportWizard
        open={importOpen}
        schoolId={schoolId}
        teacherId={teacherId}
        cohorts={cohorts}
        onClose={() => setImportOpen(false)}
        onImported={handleImported}
      />}
    </div>
  );
}

export default function MyExamsPage({ section = "rooms" }: { section?: MyExamsSection }) {
  const { teacher, getCurrentAffiliation } = useAuthStore();
  const affiliation = getCurrentAffiliation();
  const schoolId = affiliation?.schoolId || null;
  const isAdmin = Boolean(teacher && isSchoolExamAdmin(teacher, affiliation));
  const canManageExams = Boolean(teacher && canManageSchoolExams(teacher, affiliation));
  const [searchParams, setSearchParams] = useSearchParams();
  const [cohorts, setCohorts] = useState<GradeCohort[]>([]);
  const [loading, setLoading] = useState(true);
  const [quota, setQuota] = useState<UserQuotaSnapshot | null>(null);
  const cohortKey = searchParams.get("cohort") || "";

  useEffect(() => {
    if (!schoolId) {
      setCohorts([]);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    gradeService.listCohorts(schoolId)
      .then((items) => {
        if (!active) return;
        setCohorts(items);
        const requested = searchParams.get("cohort");
        if ((!requested || !items.some((item) => item.key === requested)) && items[0]) {
          // 默认优先展示当前在读年级，已毕业年级折叠后仍可手动选择。
          const preferred = items.find((item) => !isGraduatedCohort(item)) || items[0];
          setSearchParams({ cohort: preferred.key }, { replace: true });
        }
      })
      .catch((error) => {
        if (active) toast.error("加载年级失败", error instanceof Error ? error.message : undefined);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [schoolId, searchParams, setSearchParams]);

  useEffect(() => {
    if (!teacher) {
      setQuota(null);
      return;
    }
    let active = true;
    const loadQuota = () => {
      void quotaService.getQuota(teacher.id)
        .then((snapshot) => { if (active) setQuota(snapshot); })
        .catch(() => { if (active) setQuota(null); });
    };
    loadQuota();
    window.addEventListener("inteschool:quota-updated", loadQuota);
    return () => {
      active = false;
      window.removeEventListener("inteschool:quota-updated", loadQuota);
    };
  }, [teacher]);

  const changeCohort = (value: string) => {
    setSearchParams(value ? { cohort: value } : {}, { replace: true });
  };

  return (
    <div className={cn(section === "grades" && "grade-summary-page")}>
      <PageHeader
        title="我的教务"
        description={canManageExams ? "统一管理考场布置、监考表、成绩统计和全校排课" : "查看本校成绩统计与已授权的考试成绩"}
        icon={<ClipboardList className="h-5 w-5" />}
      />
      <ExamSectionTabs section={section} quota={quota} canManageExams={canManageExams} />

      {!schoolId || !teacher ? (
        <Card><EmptyState title="请切换到学校身份" description="我的教务仅对已认证学校的管理身份开放。" /></Card>
      ) : loading ? (
        <div className="flex justify-center py-24"><Spinner size={32} /></div>
      ) : cohorts.length === 0 ? (
        <Card><EmptyState title="暂无可管理年级" description="请先在班级管理中创建学校班级并设置年级。" /></Card>
      ) : section === "rooms" ? (
        <ExamRoomArrangementPage embedded />
      ) : section === "invigilation" ? (
        <InvigilationTableSection
          schoolId={schoolId}
          teacherId={teacher.id}
          cohorts={cohorts}
          cohortKey={cohortKey}
          onCohortChange={changeCohort}
          isSchoolAdmin={isAdmin}
        />
      ) : section === "grades" ? (
        <GradePreprocessing
          schoolId={schoolId}
          teacherId={teacher.id}
          cohorts={cohorts}
          cohortKey={cohortKey}
          onCohortChange={changeCohort}
          isSchoolAdmin={isAdmin}
          canManageExams={canManageExams}
        />
      ) : (
        <TeachingScheduleSection
          schoolId={schoolId}
          schoolName={affiliation?.schoolName || "学校"}
          teacherId={teacher.id}
        />
      )}
    </div>
  );
}
