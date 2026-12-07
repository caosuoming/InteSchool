import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
  Library, FileText, GraduationCap, ShoppingBasket, Plus,
  Clock, ArrowRight, TrendingUp, BookOpen, CheckCircle2, FileQuestion,
  Users, Calendar, X, AlertTriangle, ScanLine, Presentation,
} from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { questionService } from "@/services/question";
import { lectureService } from "@/services/lecture";
import { classService } from "@/services/class";
import { basketService } from "@/services/basket";
import { aiService } from "@/services/ai";
import { prepService, taskTypeLabels, taskStatusLabels } from "@/services/prep";
import { shareService } from "@/services/share";
import { toast } from "@/stores/ui";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { Modal } from "@/components/ui/Modal";
import { timeAgo } from "@/lib/service-utils";
import type {
  DashboardLectureSummary, DashboardDocumentSummary,
  Basket,
  PlatformResourceCorrection,
  PrepTask,
  PrepTaskType, LessonCourseware, ExamPaper, DashboardTodoInput, DashboardTodoRecord, DashboardTodoType,
} from "@/types";
import { cn } from "@/lib/utils";
import { lessonCoursewareService } from "@/services/lessonCourseware";
import { examPaperService } from "@/services/examPaper";
import { scannerService } from "@/services/scanner";
import { ScheduledDuplicatePanel } from "./ScheduledDuplicatePanel";
import { DashboardQuickActions } from "./DashboardQuickActions";
import { dashboardTodoService } from "@/services/dashboardTodo";
import { pendingCoursewares, pendingScanPapers } from "./dashboard-todos";
import { useSchoolResourceOptions } from "@/hooks/useSchoolResourceOptions";
import { canManageSchoolRoster } from "@/lib/roster-permissions";

interface Stats {
  questions: { total: number; weekly: number };
  lectures: DashboardLectureSummary;
  baskets: Basket[];
  documents: DashboardDocumentSummary;
  schoolClassCount: number;
  personalClassCount: number;
}

type DashboardTodoItem = Omit<DashboardTodoInput, "status">;

const todoIcons = {
  manual: { icon: Calendar, style: "bg-gold-50 text-gold-600" },
  correction: { icon: AlertTriangle, style: "bg-red-50 text-red-600" },
  document: { icon: Clock, style: "bg-amber-50 text-amber-600" },
  courseware: { icon: Presentation, style: "bg-teal-50 text-teal-600" },
  scan: { icon: ScanLine, style: "bg-amber-50 text-amber-600" },
  lecture: { icon: FileText, style: "bg-teal-50 text-teal-600" },
} satisfies Record<DashboardTodoType, { icon: typeof Clock; style: string }>;

function todoKey(todo: DashboardTodoItem): string {
  return `${todo.type}:${todo.resourceId}`;
}

function DashboardTodoRow({
  todo, onStatusChange, disabled,
}: {
  todo: DashboardTodoItem;
  onStatusChange?: (todo: DashboardTodoItem, status: DashboardTodoInput["status"]) => void;
  disabled?: boolean;
}) {
  const { icon: Icon, style } = todoIcons[todo.type];
  const content = (
    <>
      <div className={cn("w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0", style)}>
        <Icon className="w-4 h-4" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm text-ink-900 truncate">{todo.title}</div>
        <div className={cn("text-xs text-ink-500", todo.type === "manual" ? "whitespace-pre-wrap break-words" : "truncate")}>{todo.detail}</div>
        {todo.dueDate && <div className="text-xs text-ink-500 mt-1">截止日期：{todo.dueDate}</div>}
      </div>
    </>
  );
  return (
    <div className="flex items-center gap-2 rounded-md hover:bg-mist transition-colors">
      {todo.type === "manual" ? (
        <div className="flex flex-1 min-w-0 items-start gap-3 p-3">{content}</div>
      ) : (
        <Link to={todo.href} className="flex flex-1 min-w-0 items-center gap-3 p-3 group">
          {content}
          <ArrowRight className="w-4 h-4 text-ink-300 group-hover:text-gold-600 transition-colors flex-shrink-0" />
        </Link>
      )}
      {onStatusChange && (
        <div className="flex items-center gap-1 flex-shrink-0 pr-2">
          <button type="button" disabled={disabled}
            aria-label={`将${todo.title}标记为已完成`}
            onClick={() => onStatusChange(todo, "completed")}
            className="text-xs px-2 py-1.5 rounded text-emerald-700 hover:bg-emerald-50 disabled:opacity-50">
            已完成
          </button>
          <button type="button" disabled={disabled}
            aria-label={`取消${todo.title}`}
            onClick={() => onStatusChange(todo, "cancelled")}
            className="text-xs px-2 py-1.5 rounded text-ink-500 hover:bg-ink-100 disabled:opacity-50">
            取消
          </button>
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const { teacher } = useAuthStore();
  const { gradeOptions } = useSchoolResourceOptions(teacher?.schoolId);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [correctionTodos, setCorrectionTodos] = useState<PlatformResourceCorrection[]>([]);
  const [prepTasks, setPrepTasks] = useState<PrepTask[]>([]);
  const [todoRecords, setTodoRecords] = useState<DashboardTodoRecord[]>([]);
  const [todoRecordsLoading, setTodoRecordsLoading] = useState(true);
  const [savingTodoKey, setSavingTodoKey] = useState<string | null>(null);
  const [manualTodoOpen, setManualTodoOpen] = useState(false);
  const [manualTodo, setManualTodo] = useState({ title: "", detail: "", dueDate: "" });
  const [creatingTodo, setCreatingTodo] = useState(false);
  const [showAllCompleted, setShowAllCompleted] = useState(false);
  const [showAllCancelled, setShowAllCancelled] = useState(false);
  const [draftCoursewares, setDraftCoursewares] = useState<LessonCourseware[]>([]);
  const [unscannedPapers, setUnscannedPapers] = useState<ExamPaper[]>([]);
  const [extraTodosLoading, setExtraTodosLoading] = useState(false);
  const [scanTodosUnavailable, setScanTodosUnavailable] = useState(false);
  const [prepLoading, setPrepLoading] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    grade: "",
    subject: "",
    workflows: [] as { type: PrepTaskType; name: string; description?: string }[],
  });

  useEffect(() => {
    const load = async () => {
      if (!teacher) return;
      const weekStart = new Date();
      weekStart.setDate(weekStart.getDate() - (weekStart.getDay() + 6) % 7);
      weekStart.setHours(0, 0, 0, 0);
      const [questions, lectures, baskets, documents, schoolClasses, personalClasses, corrections] =
        await Promise.all([
          questionService.getDashboardQuestionCounts(weekStart.toISOString()),
          lectureService.getDashboardLectureSummary(weekStart.toISOString()),
          basketService.listBaskets(teacher.id),
          aiService.getDashboardDocumentSummary(teacher.id, weekStart.toISOString()),
          teacher.schoolId ? classService.listSchoolClasses(teacher.schoolId) : Promise.resolve([]),
          classService.listPersonalClasses(teacher.id),
          shareService.listCorrectionTodos(teacher.id),
        ]);
      setStats({
        questions,
        lectures,
        baskets,
        documents,
        schoolClassCount: schoolClasses.length,
        personalClassCount: personalClasses.length,
      });
      setCorrectionTodos(corrections);
      setLoading(false);
    };
    load();
  }, [teacher]);

  useEffect(() => {
    const loadPrepTasks = async () => {
      if (!teacher?.schoolId) return;
      setPrepLoading(true);
      try {
        const tasks = await prepService.listTasks(teacher.schoolId, teacher.id);
        setPrepTasks(tasks);
      } catch {
        toast.error("获取备课任务失败");
      } finally {
        setPrepLoading(false);
      }
    };
    loadPrepTasks();
  }, [teacher]);

  useEffect(() => {
    if (!teacher?.schoolId) {
      return;
    }
    let active = true;
    const { id, schoolId } = teacher;
    setExtraTodosLoading(true);
    const load = async () => {
      const [coursewareResult, paperResult, scanResult] = await Promise.allSettled([
        lessonCoursewareService.listCoursewares({ teacherId: id, schoolId, lifecycleStatus: "active" }),
        examPaperService.listPapers({ teacherId: id, schoolId }),
        scannerService.listPages(schoolId),
      ]);
      if (!active) return;
      if (coursewareResult.status === "fulfilled") {
        setDraftCoursewares(pendingCoursewares(coursewareResult.value, id, schoolId));
      } else {
        toast.error("待编辑课件加载失败");
      }
      if (paperResult.status === "fulfilled" && scanResult.status === "fulfilled") {
        setUnscannedPapers(pendingScanPapers(paperResult.value, scanResult.value, id, schoolId));
        setScanTodosUnavailable(false);
      } else {
        setScanTodosUnavailable(true);
      }
      setExtraTodosLoading(false);
    };
    void load();
    return () => { active = false; };
  }, [teacher]);

  useEffect(() => {
    if (!teacher) return;
    let active = true;
    setTodoRecordsLoading(true);
    dashboardTodoService.listTodoRecords(teacher.id)
      .then((records) => { if (active) setTodoRecords(records); })
      .catch(() => { if (active) toast.error("待办状态加载失败，请刷新重试"); })
      .finally(() => { if (active) setTodoRecordsLoading(false); });
    return () => { active = false; };
  }, [teacher]);

  const handleTodoStatus = async (todo: DashboardTodoItem, status: DashboardTodoInput["status"]) => {
    if (!teacher || savingTodoKey) return;
    const key = todoKey(todo);
    setSavingTodoKey(key);
    try {
      const record = await dashboardTodoService.setTodoStatus(teacher.id, { ...todo, status });
      setTodoRecords((prev) => [record, ...prev.filter((item) => todoKey(item) !== key)]);
    } catch {
      toast.error("更新待办状态失败");
    } finally {
      setSavingTodoKey(null);
    }
  };

  const createManualTodo = async () => {
    if (!teacher || creatingTodo || !manualTodo.title.trim()) return;
    setCreatingTodo(true);
    try {
      const record = await dashboardTodoService.createManualTodo(teacher.id, {
        title: manualTodo.title.trim(), detail: manualTodo.detail.trim(), dueDate: manualTodo.dueDate || undefined,
      });
      setTodoRecords((prev) => [record, ...prev]);
      setManualTodoOpen(false);
      setManualTodo({ title: "", detail: "", dueDate: "" });
    } catch {
      toast.error("添加待办失败");
    } finally {
      setCreatingTodo(false);
    }
  };

  const isGroupLeader = teacher?.roles.includes("prepLeader") || teacher?.roles.includes("subjectLeader");

  const subjectOptions = ["语文", "数学", "英语", "物理", "化学", "生物", "历史", "地理", "政治"];
  const workflowTypeOptions: { type: PrepTaskType; label: string }[] = [
    { type: "paper", label: "出试卷" },
    { type: "lecture", label: "编讲义" },
    { type: "exercise", label: "设计练习" },
    { type: "review", label: "复习计划" },
  ];

  const addWorkflow = (type: PrepTaskType) => {
    const existing = formData.workflows.find((w) => w.type === type);
    if (existing) {
      toast.warning("该流程已添加");
      return;
    }
    setFormData((prev) => ({
      ...prev,
      workflows: [...prev.workflows, { type, name: taskTypeLabels[type] }],
    }));
  };

  const removeWorkflow = (type: PrepTaskType) => {
    setFormData((prev) => ({
      ...prev,
      workflows: prev.workflows.filter((w) => w.type !== type),
    }));
  };

  const handleCreateTask = async () => {
    if (!formData.title || !formData.grade || !formData.subject || formData.workflows.length === 0) {
      toast.warning("请填写完整信息");
      return;
    }
    try {
      await prepService.createTask(
        teacher!.schoolId!,
        teacher!.subjectGroupIds[0] || "",
        {
          title: formData.title,
          description: formData.description || undefined,
          grade: formData.grade,
          subject: formData.subject,
          workflows: formData.workflows,
        },
        teacher!.id,
      );
      toast.success("创建备课任务成功");
      setShowCreateModal(false);
      setFormData({ title: "", description: "", grade: "", subject: "", workflows: [] });
      const tasks = await prepService.listTasks(teacher!.schoolId!, teacher!.id);
      setPrepTasks(tasks);
    } catch {
      toast.error("创建备课任务失败");
    }
  };

  if (!teacher) return null;

  const activeAffiliation = teacher.affiliations.find(
    (item) => item.id === teacher.currentAffiliationId,
  ) || teacher.affiliations.find((item) => item.isCurrent);
  const schoolName = activeAffiliation?.schoolName || "未认证学校";
  const canManageRoster = canManageSchoolRoster(teacher, activeAffiliation);
  const weekStart = new Date();
  const daysSinceMonday = (weekStart.getDay() + 6) % 7;
  weekStart.setDate(weekStart.getDate() - daysSinceMonday);
  weekStart.setHours(0, 0, 0, 0);
  const changedThisWeek = (timestamp?: string) =>
    Boolean(timestamp && new Date(timestamp).getTime() >= weekStart.getTime());
  const weeklyActivity = {
    questions: stats?.questions.weekly ?? 0,
    lectures: stats?.lectures.weekly ?? 0,
    documents: stats?.documents.weekly ?? 0,
    baskets: stats?.baskets.filter((item) => changedThisWeek(item.updatedAt || item.createdAt)).length ?? 0,
  };
  const activeTodos: DashboardTodoItem[] = [
    ...correctionTodos.map((correction) => ({
      type: "correction" as const, resourceId: correction.id, title: correction.resourceTitle,
      detail: `平台资源纠错 · ${correction.reporterNickname}：${correction.message || `上传了 ${correction.attachments.length} 张图片`}`,
      href: `/platform-resources?edit=${encodeURIComponent(correction.donationId)}&correction=${encodeURIComponent(correction.id)}`,
    })),
    ...(stats?.documents.recognized ?? []).map((doc) => ({
      type: "document" as const, resourceId: doc.id, title: doc.fileName,
      detail: "AI 识别完成，等待您确认入库", href: "/import",
    })),
    ...draftCoursewares.map((courseware) => ({
      type: "courseware" as const, resourceId: courseware.id, title: courseware.title,
      detail: `待编辑课件 · ${timeAgo(courseware.updatedAt)}更新`,
      href: `/my-lessons/${encodeURIComponent(courseware.id)}/edit`,
    })),
    ...unscannedPapers.map((paper) => ({
      type: "scan" as const, resourceId: paper.id, title: paper.title,
      detail: "待扫描作业 · 答题卡尚无扫描记录", href: "/homework-exams/homework",
    })),
    ...(stats?.lectures.drafts ?? []).map((lecture) => ({
      type: "lecture" as const, resourceId: lecture.id, title: lecture.title,
      detail: `草稿 · ${timeAgo(lecture.updatedAt)}更新`,
      href: `/lectures/${encodeURIComponent(lecture.id)}/edit`,
    })),
  ];
  const archivedKeys = new Set(todoRecords.map(todoKey));
  const pendingTodos = [...todoRecords.filter((todo) => todo.status === "pending"), ...activeTodos.filter((todo) => !archivedKeys.has(todoKey(todo)))];
  const completedTodos = todoRecords.filter((todo) => todo.status === "completed");
  const cancelledTodos = todoRecords.filter((todo) => todo.status === "cancelled");
  const todoCount = pendingTodos.length;

  const cards = [
    {
      label: "题库总量",
      value: stats?.questions.total ?? 0,
      icon: Library,
      color: "text-gold-600",
      bg: "bg-gold-50",
      link: "/my-resources/questions",
    },
    {
      label: "讲义数量",
      value: stats?.lectures.total ?? 0,
      icon: FileText,
      color: "text-teal-600",
      bg: "bg-teal-50",
      link: "/lectures",
    },
    {
      label: "试题篮",
      value: stats?.baskets.length ?? 0,
      icon: ShoppingBasket,
      color: "text-ink-700",
      bg: "bg-ink-100",
      link: "/baskets",
    },
    {
      label: "班级数量",
      value: (stats?.schoolClassCount ?? 0) + (stats?.personalClassCount ?? 0),
      icon: GraduationCap,
      color: "text-emerald-600",
      bg: "bg-emerald-50",
      link: canManageRoster ? "/admin/classes" : "/my-students",
    },
  ];


  return (
    <div>
      <PageHeader
        title={`欢迎回来，${teacher.name}老师`}
        description={`${teacher.subject}学科 · ${schoolName} · 工号 ${teacher.employeeNo || "未填写"}`}
        icon={<BookOpen className="w-5 h-5" />}
      />

      {loading || !stats ? (
        <div className="flex items-center justify-center py-20">
          <Spinner size={24} />
        </div>
      ) : (
        <div className="space-y-6 animate-slide-up">
          <ScheduledDuplicatePanel teacherId={teacher.id} />
          {/* 数据卡片 */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {cards.map((c) => {
              const Icon = c.icon;
              return (
                <Link key={c.label} to={c.link}>
                  <Card hoverable className="relative overflow-hidden">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="text-xs text-ink-500 mb-1">{c.label}</div>
                        <div className="font-serif text-3xl font-bold text-ink-900">{c.value}</div>
                      </div>
                      <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center", c.bg)}>
                        <Icon className={cn("w-5 h-5", c.color)} />
                      </div>
                    </div>
                    <div className="absolute right-0 bottom-0 opacity-5">
                      <Icon className="w-24 h-24" />
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>

          <div className="grid lg:grid-cols-3 gap-6">
            {/* 待办与最近讲义 */}
            <div className="lg:col-span-2 space-y-6">
              {/* 待办列表 */}
              <Card>
                <CardHeader
                  title="待办事项"
                  action={
                    <div className="flex items-center gap-2">
                      <span className="tag-red">
                        {extraTodosLoading || todoRecordsLoading ? "加载中…" : `${todoCount} 项待处理`}
                      </span>
                      <Button variant="outline" size="sm" disabled={todoRecordsLoading} onClick={() => setManualTodoOpen(true)}>
                        <Plus className="w-3.5 h-3.5" /> 添加待办
                      </Button>
                    </div>
                  }
                />
                <div className="space-y-2">
                  {!todoRecordsLoading && pendingTodos.map((todo) => (
                    <DashboardTodoRow key={todoKey(todo)} todo={todo}
                      onStatusChange={handleTodoStatus} disabled={savingTodoKey !== null} />
                  ))}
                  {todoCount === 0 && !extraTodosLoading && !todoRecordsLoading && !scanTodosUnavailable && (
                    <div className="flex items-center gap-3 p-3 text-sm text-ink-500">
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                      暂无待办事项，一切就绪
                    </div>
                  )}
                  {scanTodosUnavailable && (
                    <p role="status" className="text-xs text-amber-700 px-3">
                      扫描待办暂时无法加载，请刷新重试。
                    </p>
                  )}
                </div>
              </Card>

              {([
                { title: "已完成", todos: completedTodos, expanded: showAllCompleted, setExpanded: setShowAllCompleted },
                { title: "已取消", todos: cancelledTodos, expanded: showAllCancelled, setExpanded: setShowAllCancelled },
              ] as const).map(({ title, todos, expanded, setExpanded }) => (
                <Card key={title}>
                  <CardHeader title={title} action={<span className="text-xs text-ink-500">{todos.length} 项</span>} />
                  <div className="space-y-2">
                    {todos.slice(0, expanded ? undefined : 3).map((todo) => (
                      <DashboardTodoRow key={todo.id} todo={todo} />
                    ))}
                    {todos.length === 0 && (
                      <p className="text-xs text-ink-400 px-3 py-2">暂无{title}事项</p>
                    )}
                    {todos.length > 3 && (
                      <button type="button" onClick={() => setExpanded(!expanded)}
                        className="text-xs text-gold-700 hover:underline px-3 py-2">
                        {expanded ? "收起" : `更多（${todos.length - 3}）`}
                      </button>
                    )}
                  </div>
                </Card>
              ))}

              {/* 最近讲义 */}
              <Card>
                <CardHeader
                  title="最近讲义"
                  action={
                    <Link to="/lectures" target="_blank" rel="noreferrer">
                      <Button variant="ghost" size="sm">
                        查看全部
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Button>
                    </Link>
                  }
                />
                <div className="space-y-2">
                  {stats.lectures.recent.map((lec) => (
                    <Link
                      key={lec.id}
                      to={`/lectures/${lec.id}/preview`}
                      className="flex items-start gap-3 p-3 rounded-md hover:bg-mist transition-colors"
                    >
                      <div className="w-8 h-8 rounded-md bg-ink-100 text-ink-600 flex items-center justify-center flex-shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-ink-900 truncate">{lec.title}</span>
                          <span className={cn("tag-base", lec.status === "published" ? "tag-green" : "tag-ink")}>
                            {lec.status === "published" ? "已发布" : "草稿"}
                          </span>
                        </div>
                        <div className="text-xs text-ink-500 mt-0.5">
                          {lec.grade} · {lec.schoolYear} · {lec.sectionCount} 节 · {timeAgo(lec.updatedAt)}
                        </div>
                      </div>
                    </Link>
                  ))}
                  {stats.lectures.total === 0 && (
                    <div className="text-center py-8 text-sm text-ink-400">
                      <FileQuestion className="w-8 h-8 mx-auto mb-2 text-ink-200" />
                      暂无讲义，从快捷入口开始创建
                    </div>
                  )}
                </div>
              </Card>

              {/* 集体备课 */}
              <Card>
                <CardHeader
                  title="集体备课"
                  action={
                    <>
                      {prepLoading && <Spinner size={16} />}
                      {!prepLoading && isGroupLeader && (
                        <Button
                          variant="gold"
                          size="sm"
                          onClick={() => setShowCreateModal(true)}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          创建任务
                        </Button>
                      )}
                    </>
                  }
                />
                <div className="space-y-3">
                  {prepLoading ? (
                    <div className="flex items-center justify-center py-6">
                      <Spinner size={20} />
                    </div>
                  ) : prepTasks.length > 0 ? (
                    prepTasks.slice(0, 4).map((task) => {
                      const completedWorkflows = task.workflows.filter(
                        (w) => w.status === "completed",
                      ).length;
                      const totalWorkflows = task.workflows.length;
                      const progress = totalWorkflows > 0 ? (completedWorkflows / totalWorkflows) * 100 : 0;

                      return (
                        <div
                          key={task.id}
                          className="p-4 rounded-lg border border-ink-100 hover:border-gold-300 hover:bg-gold-50/20 transition-all"
                        >
                          <div className="flex items-start justify-between mb-2">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-ink-900">{task.title}</span>
                              <span
                                className={cn(
                                  "tag-base",
                                  task.status === "completed"
                                    ? "tag-green"
                                    : task.status === "in_progress"
                                    ? "tag-amber"
                                    : "tag-ink",
                                )}
                              >
                                {taskStatusLabels[task.status]}
                              </span>
                            </div>
                            <Link to={`/prep/tasks/${task.id}`} target="_blank" rel="noreferrer">
                              <Button variant="ghost" size="sm">
                                查看详情
                              </Button>
                            </Link>
                          </div>
                          <div className="flex items-center gap-3 text-xs text-ink-500 mb-3">
                            <span>{task.subject} · {task.grade}</span>
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              {timeAgo(task.createdAt)}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="flex-1 h-2 bg-ink-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-gold-500 rounded-full transition-all duration-300"
                                style={{ width: `${progress}%` }}
                              />
                            </div>
                            <span className="text-xs text-ink-500 font-medium">
                              {completedWorkflows}/{totalWorkflows}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="text-center py-8 text-sm text-ink-400">
                      <Users className="w-8 h-8 mx-auto mb-2 text-ink-200" />
                      暂无集体备课任务
                    </div>
                  )}
                </div>
              </Card>
            </div>

            {/* 右侧快捷入口 */}
            <div className="space-y-6">
              <DashboardQuickActions key={`${teacher.id}:${teacher.currentAffiliationId || teacher.schoolId || "personal"}`}
                storageKey={`inteschool:dashboard:quick-actions:v1:${teacher.id}:${teacher.currentAffiliationId || teacher.schoolId || "personal"}`}
                schoolAccess={!!teacher.schoolId} />

              <Card>
                <CardHeader title="本周动态" action={<TrendingUp className="w-4 h-4 text-emerald-500" />} />
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between items-center">
                    <span className="text-ink-600">新增题目</span>
                    <span className="font-mono font-semibold text-ink-900">+{weeklyActivity.questions}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-ink-600">讲义更新</span>
                    <span className="font-mono font-semibold text-ink-900">+{weeklyActivity.lectures}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-ink-600">导入文档</span>
                    <span className="font-mono font-semibold text-ink-900">+{weeklyActivity.documents}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-ink-600">试题篮活动</span>
                    <span className="font-mono font-semibold text-ink-900">+{weeklyActivity.baskets}</span>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* 创建备课任务模态框 */}
      <Modal open={manualTodoOpen} title="添加待办" size="sm"
        onClose={() => { if (!creatingTodo) setManualTodoOpen(false); }}
        footer={<>
          <Button variant="ghost" disabled={creatingTodo} onClick={() => setManualTodoOpen(false)}>取消</Button>
          <Button variant="gold" loading={creatingTodo} disabled={!manualTodo.title.trim()} onClick={createManualTodo}>保存待办</Button>
        </>}>
        <div className="space-y-4">
          <label className="block text-sm text-ink-700">
            标题 *
            <input className="input-base mt-1 w-full" value={manualTodo.title} maxLength={250}
              onChange={(e) => setManualTodo((prev) => ({ ...prev, title: e.target.value }))} />
          </label>
          <label className="block text-sm text-ink-700">
            内容
            <textarea className="input-base mt-1 w-full" rows={4} value={manualTodo.detail} maxLength={600}
              onChange={(e) => setManualTodo((prev) => ({ ...prev, detail: e.target.value }))} />
          </label>
          <label className="block text-sm text-ink-700">
            截止日期
            <input type="date" className="input-base mt-1 w-full" value={manualTodo.dueDate}
              onChange={(e) => setManualTodo((prev) => ({ ...prev, dueDate: e.target.value }))} />
          </label>
        </div>
      </Modal>

      <Modal
        open={showCreateModal}
        onClose={() => {
          setShowCreateModal(false);
          setFormData({ title: "", description: "", grade: "", subject: "", workflows: [] });
        }}
        title="创建集体备课任务"
        description="填写任务基本信息，添加备课流程"
        size="lg"
      >
        <div className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-ink-700 mb-1.5">任务标题 *</label>
            <input
              type="text"
              value={formData.title}
              onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-ink-200 bg-paper text-ink-900 placeholder:text-ink-400 focus:outline-none focus:border-gold-500 focus:ring-1 focus:ring-gold-500"
              placeholder="请输入任务标题"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-ink-700 mb-1.5">描述</label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-ink-200 bg-paper text-ink-900 placeholder:text-ink-400 focus:outline-none focus:border-gold-500 focus:ring-1 focus:ring-gold-500 resize-none"
              rows={3}
              placeholder="请输入任务描述（可选）"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-700 mb-1.5">年级 *</label>
              <select
                value={formData.grade}
                onChange={(e) => setFormData((prev) => ({ ...prev, grade: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-ink-200 bg-paper text-ink-900 focus:outline-none focus:border-gold-500 focus:ring-1 focus:ring-gold-500"
              >
                <option value="">请选择年级</option>
                {gradeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-700 mb-1.5">学科 *</label>
              <select
                value={formData.subject}
                onChange={(e) => setFormData((prev) => ({ ...prev, subject: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-ink-200 bg-paper text-ink-900 focus:outline-none focus:border-gold-500 focus:ring-1 focus:ring-gold-500"
              >
                <option value="">请选择学科</option>
                {subjectOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-ink-700 mb-2">添加流程 *</label>
            <div className="grid grid-cols-2 gap-2">
              {workflowTypeOptions.map((w) => {
                const isAdded = formData.workflows.some((f) => f.type === w.type);
                return (
                  <button
                    key={w.type}
                    onClick={() => (isAdded ? removeWorkflow(w.type) : addWorkflow(w.type))}
                    className={cn(
                      "flex items-center justify-center gap-2 px-3 py-2 rounded-lg border transition-all",
                      isAdded
                        ? "border-gold-500 bg-gold-50 text-gold-700"
                        : "border-ink-200 hover:border-gold-300 hover:bg-gold-50/50 text-ink-700",
                    )}
                  >
                    {isAdded ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                    {w.label}
                  </button>
                );
              })}
            </div>
            {formData.workflows.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {formData.workflows.map((w) => (
                  <span
                    key={w.type}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-gold-50 text-gold-700 text-xs"
                  >
                    {taskTypeLabels[w.type]}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-ink-700 mb-1.5">分配教师</label>
            <div className="flex items-center gap-2 p-3 rounded-lg border border-ink-200 bg-ink-50/50">
              <Users className="w-4 h-4 text-ink-400" />
              <span className="text-sm text-ink-500">任务创建后可在详情页分配教师</span>
            </div>
          </div>
        </div>
        <div slot="footer">
          <Button
            variant="ghost"
            onClick={() => {
              setShowCreateModal(false);
              setFormData({ title: "", description: "", grade: "", subject: "", workflows: [] });
            }}
          >
            取消
          </Button>
          <Button variant="gold" onClick={handleCreateTask}>
            创建任务
          </Button>
        </div>
      </Modal>
    </div>
  );
}
