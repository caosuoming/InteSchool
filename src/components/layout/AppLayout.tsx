import { openPage } from "@/lib/navigation";
import { preloadNavigationPage } from "@/lib/page-preload";
import { lazy, Suspense, type ReactNode, useState, useRef, useEffect } from "react";
import { Link, useLocation, useNavigate, Navigate } from "react-router";
import {
  LayoutDashboard, LogOut,
  ChevronLeft, School, User, Settings, Users,
  FolderOpen, Download,
  ChevronDown, ChevronRight, Building2, Cloud,
  BookOpen, BookCheck, Check, Crown, ClipboardCheck, ClipboardList, MapPinned, FileSpreadsheet, CalendarRange,
  CircleHelp, Monitor, GraduationCap, FilePlus2, Files, Presentation,
} from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { useUIStore, toast } from "@/stores/ui";
import { shareService } from "@/services/share";
import { classService } from "@/services/class";
import { cn } from "@/lib/utils";
import { ToastContainer } from "@/components/ui/Toast";
import { canManageSchoolExams } from "@/lib/exam-permissions";
import { isPlatformAdminAccount } from "@/lib/platform-admin";
import { SUBJECT_OPTIONS } from "@/lib/education";
import { schoolService } from "@/services/school";
import type { School as SchoolRecord } from "@/types";
import { BrandMark } from "@/components/brand/BrandMark";
const ExtractTaskCenter = lazy(() => import("@/components/extract/ExtractTaskCenter"));
import { useExtractTasksStore } from "@/stores/extractTasks";
import { CommunicationCenter } from "@/components/chat/CommunicationCenter";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { LessonScheduleReminder } from "@/components/layout/LessonScheduleReminder";

interface NavItem {
  path: string;
  label: string;
  icon: typeof LayoutDashboard;
  /** 是否仅学校身份可见（个人身份隐藏） */
  schoolOnly?: boolean;
  examManagerOnly?: boolean;
  examViewerOnly?: boolean;
  children?: { path: string; label: string; icon: typeof LayoutDashboard }[];
}

const allNavItems: NavItem[] = [
  { path: "/dashboard", label: "工作台", icon: LayoutDashboard },
  {
    path: "/my-resources",
    label: "我的资源",
    icon: FolderOpen,
  },
  {
    path: "/my-lessons",
    label: "我的教学",
    icon: BookOpen,
  },
  {
    path: "/homework-exams",
    label: "作业考试",
    icon: BookCheck,
    children: [
      { path: "/homework-exams/homework", label: "作业管理", icon: BookCheck },
      { path: "/homework-exams/exams", label: "考试管理", icon: ClipboardList },
    ],
  },
  { path: "/my-students", label: "我的学生", icon: Users },
  {
    path: "/individual-tutoring",
    label: "个别辅导",
    icon: GraduationCap,
    children: [
      { path: "/individual-tutoring/classes", label: "个人教学班管理", icon: Users },
      { path: "/individual-tutoring/prepare", label: "根据学情编讲义", icon: FilePlus2 },
      { path: "/individual-tutoring/materials", label: "讲义作业管理", icon: Files },
      { path: "/individual-tutoring/coursewares", label: "个别辅导课件", icon: Presentation },
    ],
  },
  { path: "/my-classrooms", label: "我的教室", icon: Monitor },
  { path: "/school-resources", label: "校本资源", icon: Building2, schoolOnly: true },
  { path: "/platform-resources", label: "平台资源", icon: Cloud },
  { path: "/prep", label: "集智教研", icon: Users, schoolOnly: true },
  { path: "/my-exams/grades", label: "成绩统计", icon: FileSpreadsheet, schoolOnly: true, examViewerOnly: true },
  {
    path: "/my-exams",
    label: "我的教务",
    icon: ClipboardList,
    schoolOnly: true,
    examManagerOnly: true,
    children: [
      { path: "/my-exams/rooms", label: "考场布置", icon: MapPinned },
      { path: "/my-exams/invigilation", label: "监考表", icon: ClipboardCheck },
      { path: "/my-exams/grades", label: "成绩统计", icon: FileSpreadsheet },
      { path: "/my-exams/schedule", label: "排课表", icon: CalendarRange },
    ],
  },
  { path: "/admin", label: "后台设置", icon: Settings },
];

export function AppLayout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const isLessonEditor = /^\/my-lessons\/[^/]+\/edit\/?$/.test(location.pathname);
  const navigate = useNavigate();
  const { teacher, loading, logout, switchAffiliation, switchSubject, switchPlatformSchool, getAffiliations, getCurrentAffiliation } = useAuthStore();
  const { sidebarCollapsed, toggleSidebar } = useUIStore();
  const extractTaskCount = useExtractTasksStore((state) => state.tasks.length);
  const [expandedMenus, setExpandedMenus] = useState<Set<string>>(new Set());
  const [affiliationDropdownOpen, setAffiliationDropdownOpen] = useState(false);
  const [donationRank, setDonationRank] = useState<number | null>(null);
  const [hasPersonalClass, setHasPersonalClass] = useState(false);
  const [platformSchools, setPlatformSchools] = useState<SchoolRecord[]>([]);
  const [schoolFilter, setSchoolFilter] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const preloadTimerRef = useRef<number | null>(null);
  const schedulePreload = (path: string) => {
    if (preloadTimerRef.current !== null) window.clearTimeout(preloadTimerRef.current);
    preloadTimerRef.current = window.setTimeout(() => preloadNavigationPage(path), 150);
  };
  const cancelPreload = () => {
    if (preloadTimerRef.current !== null) window.clearTimeout(preloadTimerRef.current);
    preloadTimerRef.current = null;
  };

  const affiliations = teacher ? getAffiliations().filter((item) => item.status === "active") : [];
  const currentAffiliation = teacher ? getCurrentAffiliation() : null;
  const platformAdmin = isPlatformAdminAccount(teacher);
  const availableSubjects = currentAffiliation?.schoolId
    ? (platformAdmin
      ? [...new Set([...SUBJECT_OPTIONS, currentAffiliation.subject])]
      : (currentAffiliation.subjects?.length ? currentAffiliation.subjects : [currentAffiliation.subject]))
    : [];
  const visiblePlatformSchools = platformSchools.filter((school) =>
    `${school.name} ${school.code} ${school.city}`.toLowerCase().includes(schoolFilter.trim().toLowerCase()),
  );
  const currentSchoolId = currentAffiliation ? currentAffiliation.schoolId : teacher?.schoolId || null;
  const isPersonalIdentity = !currentAffiliation?.schoolId;
  const canManageExams = teacher ? canManageSchoolExams(teacher, currentAffiliation) : false;

  // 根据当前身份过滤导航菜单
  const navItems = allNavItems.filter((item) => {
    if (item.path === "/individual-tutoring" && !hasPersonalClass) return false;
    if (item.schoolOnly && isPersonalIdentity) return false;
    if (item.examManagerOnly && !canManageExams) return false;
    if (item.examViewerOnly && canManageExams) return false;
    return true;
  });

  useEffect(() => {
    if (!teacher?.id) {
      setHasPersonalClass(false);
      return;
    }
    let active = true;
    classService.listPersonalClasses(teacher.id)
      .then((classes) => { if (active) setHasPersonalClass(classes.length > 0); })
      .catch(() => { if (active) setHasPersonalClass(false); });
    return () => { active = false; };
  }, [teacher?.id]);

  useEffect(() => () => {
    if (preloadTimerRef.current !== null) window.clearTimeout(preloadTimerRef.current);
  }, []);

  useEffect(() => {
    const openSubjectPicker = () => { if (sidebarCollapsed) toggleSidebar(); setAffiliationDropdownOpen(true); };
    window.addEventListener("inteschool:open-subject-picker", openSubjectPicker);
    return () => window.removeEventListener("inteschool:open-subject-picker", openSubjectPicker);
  }, [sidebarCollapsed, toggleSidebar]);

  // 点击外部关闭下拉菜单
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setAffiliationDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!platformAdmin || !affiliationDropdownOpen) return;
    let active = true;
    schoolService.listSchools()
      .then((schools) => { if (active) setPlatformSchools(schools); })
      .catch((error) => {
        if (active) toast.error("学校列表加载失败", error instanceof Error ? error.message : undefined);
      });
    return () => { active = false; };
  }, [platformAdmin, affiliationDropdownOpen]);

  useEffect(() => {
    if (!teacher) {
      setDonationRank(null);
      return;
    }
    let active = true;
    shareService.getDonationPrivileges(teacher.id)
      .then((privileges) => {
        if (active) setDonationRank(privileges.isTopContributor ? privileges.rank : null);
      })
      .catch(() => {
        if (active) setDonationRank(null);
      });
    return () => {
      active = false;
    };
  }, [teacher]);

  const handleSwitchAffiliation = async (affId: string) => {
    const ok = await switchAffiliation(affId);
    if (!ok) {
      toast.error("切换身份失败", useAuthStore.getState().error || undefined);
      return;
    }
    useExtractTasksStore.getState().reset();
    setAffiliationDropdownOpen(false);
    navigate("/dashboard");
  };

  const handleSwitchPlatformSchool = async (schoolId: string) => {
    const ok = await switchPlatformSchool(schoolId);
    if (!ok) {
      toast.error("切换学校失败", useAuthStore.getState().error || undefined);
      return;
    }
    useExtractTasksStore.getState().reset();
    setAffiliationDropdownOpen(false);
    setSchoolFilter("");
    navigate("/dashboard");
  };

  const handleSwitchSubject = async (subject: string) => {
    if (subject === currentAffiliation?.subject) return;
    const ok = await switchSubject(subject);
    if (!ok) {
      toast.error("切换学科失败", useAuthStore.getState().error || undefined);
      return;
    }
    useExtractTasksStore.getState().reset();
    setAffiliationDropdownOpen(false);
    navigate("/dashboard");
  };

  const handleLogout = async () => {
    useExtractTasksStore.getState().reset();
    await logout();
    navigate("/login");
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-mist">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-gold-400 animate-spin" />
          <span className="text-sm text-ink-500">加载中...</span>
        </div>
      </div>
    );
  }

  if (!teacher) {
    return <Navigate to="/login" replace />;
  }

  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(path + "/");

  const toggleMenu = (path: string) => {
    setExpandedMenus((prev) => {
      const next = new Set(prev);
      const expanded = prev.has(path) || (isActive(path) && !prev.has(`closed:${path}`));
      if (expanded) {
        next.delete(path);
        next.add(`closed:${path}`);
      } else {
        next.add(path);
        next.delete(`closed:${path}`);
      }
      return next;
    });
  };

  return (
    <div className="min-h-screen bg-mist flex">
      <LessonScheduleReminder teacherId={teacher.id} schoolId={currentSchoolId} />
      {/* 侧栏 */}
      <aside
        className={cn(
          "no-print fixed left-0 top-0 bottom-0 bg-ink-900 text-ink-100 flex flex-col z-30 transition-all duration-300",
          sidebarCollapsed ? "w-16" : "w-60",
        )}
      >
        {/* Logo */}
        <div className="relative h-20 flex items-center justify-between px-4 border-b border-ink-800">
          <Link to="/dashboard" className="flex items-center gap-2.5 min-w-0">
            <BrandMark className="w-9 h-9" />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="font-serif font-semibold text-base text-paper truncate">研题台</div>
                <div className="text-[10px] text-ink-400 -mt-0.5">ItemLab</div>
              </div>
            )}
          </Link>
          <div className={cn(!sidebarCollapsed && "flex flex-col items-center gap-0.5")}>
            <NotificationBell teacherId={teacher.id} collapsed={sidebarCollapsed} />
            <Link
              to="/help"
              className={cn(
                "flex items-center justify-center rounded-md text-ink-400 hover:bg-ink-800 hover:text-paper transition-colors",
                sidebarCollapsed ? "absolute right-1 top-9 w-6 h-6" : "w-8 h-6",
                isActive("/help") && "bg-gold-400/15 text-gold-300",
              )}
              title="帮助与许愿"
              aria-label="帮助与许愿"
            >
              <CircleHelp className={sidebarCollapsed ? "w-3.5 h-3.5" : "w-4 h-4"} />
            </Link>
          </div>
        </div>

        {/* 身份切换（所属单位） */}
        {!sidebarCollapsed && affiliations.length > 0 && (
          <div className="px-3 py-3 border-b border-ink-800 relative" ref={dropdownRef}>
            <button
              onClick={() => setAffiliationDropdownOpen(!affiliationDropdownOpen)}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md bg-ink-800/50 hover:bg-ink-800 transition-colors text-left"
            >
              {isPersonalIdentity ? (
                <User className="w-4 h-4 text-teal-400 flex-shrink-0" />
              ) : (
                <School className="w-4 h-4 text-gold-400 flex-shrink-0" />
              )}
              <div className="flex-1 min-w-0">
                <div className="text-xs text-ink-200 truncate">
                  {isPersonalIdentity ? "个人身份" : currentAffiliation?.schoolName}
                </div>
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <span className="text-[10px] text-ink-400 truncate">
                    {platformAdmin ? "平台管理员" : isPersonalIdentity ? `${currentAffiliation?.subject}教师` : "教师"}
                  </span>
                  {!isPersonalIdentity && currentAffiliation?.subject && (
                    <span
                      className="shrink-0 rounded bg-gold-400/10 px-1.5 py-0.5 text-[10px] leading-none text-gold-300"
                      aria-label={`当前学科：${currentAffiliation.subject}`}
                      title={`当前学科：${currentAffiliation.subject}`}
                    >
                      学科：{currentAffiliation.subject}
                    </span>
                  )}
                </div>
              </div>
              <ChevronDown className={cn(
                "w-3.5 h-3.5 text-ink-400 flex-shrink-0 transition-transform",
                affiliationDropdownOpen && "rotate-180",
              )} />
            </button>

            {/* 下拉菜单 */}
            {affiliationDropdownOpen && (
              <div className="absolute left-3 right-3 top-full mt-1 bg-ink-800 border border-ink-700 rounded-md shadow-lg z-50 overflow-hidden max-h-[70vh] overflow-y-auto">
                <div className="text-[10px] text-ink-400 px-3 py-1.5 border-b border-ink-700/50">
                  切换所属单位
                </div>
                {affiliations.map((aff) => (
                  <button
                    key={aff.id}
                    onClick={() => handleSwitchAffiliation(aff.id)}
                    className={cn(
                      "w-full flex items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-ink-700/50",
                      aff.isCurrent ? "bg-gold-400/10 text-gold-300" : "text-ink-200",
                    )}
                  >
                    {aff.schoolId ? (
                      <School className="w-3.5 h-3.5 text-gold-400 flex-shrink-0" />
                    ) : (
                      <User className="w-3.5 h-3.5 text-teal-400 flex-shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="truncate">
                        {aff.schoolName || "个人身份"}
                      </div>
                      <div className="text-[10px] text-ink-400 truncate">
                        {aff.subject}教师
                      </div>
                    </div>
                    {aff.isCurrent && (
                      <Check className="w-3.5 h-3.5 text-gold-400 flex-shrink-0" />
                    )}
                  </button>
                ))}
                {platformAdmin && (
                  <div className="border-t border-ink-700/50">
                    <div className="text-[10px] text-ink-400 px-3 py-1.5">平台管理 · 选择学校</div>
                    <input
                      aria-label="搜索学校"
                      value={schoolFilter}
                      onChange={(event) => setSchoolFilter(event.target.value)}
                      placeholder="搜索学校名称或代码"
                      className="mx-2 mb-1 w-[calc(100%-1rem)] rounded bg-ink-900 border border-ink-600 px-2 py-1.5 text-xs text-ink-100"
                    />
                    {visiblePlatformSchools.slice(0, 40).map((school) => (
                      <button
                        key={school.id}
                        type="button"
                        onClick={() => void handleSwitchPlatformSchool(school.id)}
                        className={cn(
                          "w-full flex items-center gap-2 px-3 py-2 text-left text-xs hover:bg-ink-700/50",
                          school.id === currentSchoolId ? "text-gold-300 bg-gold-400/10" : "text-ink-200",
                        )}
                      >
                        <School className="w-3.5 h-3.5 flex-shrink-0" />
                        <span className="flex-1 truncate">{school.name}</span>
                        {school.id === currentSchoolId && <Check className="w-3.5 h-3.5" />}
                      </button>
                    ))}
                    {visiblePlatformSchools.length === 0 && (
                      <div className="px-3 py-2 text-xs text-ink-400">没有匹配的学校</div>
                    )}
                  </div>
                )}
                {currentAffiliation?.schoolId && availableSubjects.length > 1 && (
                  <>
                    <div className="text-[10px] text-ink-400 px-3 py-1.5 border-t border-ink-700/50">当前学校 · 切换学科</div>
                    {availableSubjects.map((subject) => (
                      <button
                        key={subject}
                        onClick={() => void handleSwitchSubject(subject)}
                        className={cn(
                          "w-full flex items-center gap-2 px-3 py-2 text-left text-xs hover:bg-ink-700/50",
                          subject === currentAffiliation.subject ? "text-gold-300 bg-gold-400/10" : "text-ink-200",
                        )}
                      >
                        <BookOpen className="w-3.5 h-3.5 flex-shrink-0" />
                        <span className="flex-1">{subject}</span>
                        {subject === currentAffiliation.subject && <Check className="w-3.5 h-3.5" />}
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* 获取资源按钮 */}
        {!sidebarCollapsed && (
          <div className="px-3 py-2">
            <Link
              to="/upload"
              className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-md bg-gold-400 text-ink-900 text-sm font-medium hover:bg-gold-500 transition-colors"
            >
              <Download className="w-4 h-4" />
              获取资源
            </Link>
          </div>
        )}
        {sidebarCollapsed && (
          <div className="px-2 py-2">
            <Link
              to="/upload"
              className="flex items-center justify-center w-10 h-10 mx-auto rounded-md bg-gold-400 text-ink-900 hover:bg-gold-500 transition-colors"
              title="获取资源"
            >
              <Download className="w-4 h-4" />
            </Link>
          </div>
        )}

        {/* 导航 */}
        <nav className="flex-1 overflow-y-auto py-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path);
            const hasChildren = !!item.children;
            const expanded = expandedMenus.has(item.path) || (active && !expandedMenus.has(`closed:${item.path}`));

            if (hasChildren && !sidebarCollapsed) {
              return (
                <div key={item.path}>
                  <div
                    className={cn(
                      "flex items-center gap-3 mx-2 px-3 py-2.5 rounded-md text-sm transition-all relative w-[calc(100%-1rem)]",
                      active
                        ? "bg-gold-400/15 text-gold-300"
                        : "text-ink-300 hover:bg-ink-800 hover:text-paper",
                    )}
                  >
                    {active && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-gold-400 rounded-r" />
                    )}
                    <button
                      onClick={() => openPage(item.path)}
                      onMouseEnter={() => schedulePreload(item.path)}
                      onMouseLeave={cancelPreload}
                      onFocus={() => preloadNavigationPage(item.path)}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left"
                    >
                      <Icon className={cn("w-4 h-4 flex-shrink-0", active && "text-gold-400")} />
                      <span className="truncate flex-1 text-left">{item.label}</span>
                    </button>
                    <button
                      onClick={() => toggleMenu(item.path)}
                      className="flex-shrink-0 p-0.5 rounded hover:bg-ink-700/50"
                      title={expanded ? "收起" : "展开"}
                    >
                      {expanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-ink-400" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-ink-400" />
                      )}
                    </button>
                  </div>
                  {expanded && (
                    <div className="mt-0.5 mb-1">
                      {item.children!.map((child) => {
                        const ChildIcon = child.icon;
                        const childActive = isActive(child.path);
                        return (
                          <Link
                            key={child.path}
                            to={child.path}
                            onMouseEnter={() => schedulePreload(child.path)}
                            onMouseLeave={cancelPreload}
                            onFocus={() => preloadNavigationPage(child.path)}
                            className={cn(
                              "flex items-center gap-3 mx-2 px-3 py-2 pl-8 rounded-md text-sm transition-all relative",
                              childActive
                                ? "bg-gold-400/10 text-gold-300"
                                : "text-ink-400 hover:bg-ink-800 hover:text-paper",
                            )}
                          >
                            {childActive && (
                              <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-4 bg-gold-400 rounded-r" />
                            )}
                            <ChildIcon className={cn("w-3.5 h-3.5 flex-shrink-0", childActive && "text-gold-400")} />
                            <span className="truncate">{child.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <Link
                key={item.path}
                to={item.path}
                onMouseEnter={() => schedulePreload(item.path)}
                onMouseLeave={cancelPreload}
                onFocus={() => preloadNavigationPage(item.path)}
                className={cn(
                  "flex items-center gap-3 mx-2 px-3 py-2.5 rounded-md text-sm transition-all relative group",
                  active
                    ? "bg-gold-400/15 text-gold-300"
                    : "text-ink-300 hover:bg-ink-800 hover:text-paper",
                  sidebarCollapsed && "justify-center",
                )}
                title={sidebarCollapsed ? item.label : undefined}
              >
                {active && (
                  <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-gold-400 rounded-r" />
                )}
                <Icon className={cn("w-4 h-4 flex-shrink-0", active && "text-gold-400")} />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* 用户区 */}
        <div className="border-t border-ink-800 p-3">
          <div className={cn("flex items-center gap-2", sidebarCollapsed && "justify-center")}>
            <div className="w-8 h-8 rounded-full bg-gold-400 text-ink-900 flex items-center justify-center font-medium text-sm flex-shrink-0">
              {teacher.avatar}
            </div>
            {!sidebarCollapsed && (
              <div className="flex-1 min-w-0">
                <div className="text-sm text-paper truncate flex items-center gap-1.5">
                  <span className="truncate">{teacher.name}</span>
                  {donationRank !== null && (
                    <Crown
                      className="w-3.5 h-3.5 text-gold-400 flex-shrink-0"
                      aria-label={`平台资源贡献榜第 ${donationRank} 名`}
                    />
                  )}
                </div>
                {donationRank !== null && (
                  <div className="text-[10px] text-gold-400 truncate">
                    平台资源贡献榜第 {donationRank} 名
                  </div>
                )}
                <div className="text-[10px] text-ink-400 truncate">
                  {teacher.roles && teacher.roles.length > 0
                    ? teacher.roles
                        .map((r) => {
                          const labels: Record<string, string> = {
                            teacher: "教师",
                            headTeacher: "班主任",
                            gradeLeader: "年级组长",
                            subjectLeader: "学科组长",
                            prepLeader: "备课组长",
                            dean: "教务主任",
                            vicePrincipal: "副校长",
                            principal: "校长",
                          };
                          return labels[r] || r;
                        })
                        .join("·")
                    : teacher.subject + "教师"}
                </div>
              </div>
            )}
            {!sidebarCollapsed && (
              <div className="flex items-center gap-1">
                <Link
                  to="/profile"
                  className="p-1.5 rounded text-ink-400 hover:bg-ink-800 hover:text-paper transition-colors"
                  title="个人中心"
                >
                  <User className="w-3.5 h-3.5" />
                </Link>
                <button
                  onClick={handleLogout}
                  className="p-1.5 rounded text-ink-400 hover:bg-ink-800 hover:text-red-300 transition-colors"
                  title="退出登录"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* 侧栏切换按钮 */}
      <button
        onClick={toggleSidebar}
        className={cn(
          "no-print fixed top-20 z-30 w-5 h-10 bg-paper border border-ink-200 rounded-r-md shadow-sm flex items-center justify-center text-ink-500 hover:text-ink-900 hover:bg-mist transition-all",
          sidebarCollapsed ? "left-16" : "left-60",
        )}
      >
        <ChevronLeft className={cn("w-3.5 h-3.5 transition-transform", sidebarCollapsed && "rotate-180")} />
      </button>

      {/* 主区域 */}
      <div
        className={cn(
          "print-content-shell flex-1 min-w-0 transition-all duration-300",
          sidebarCollapsed ? "ml-16" : "ml-60",
        )}
      >
        <main className="min-h-screen">
          <div className="no-print flex justify-end px-6 lg:px-8 pt-3">
            <CommunicationCenter key={teacher.id} teacherId={teacher.id} />
          </div>
          <div className={cn("print-content animate-fade-in", isLessonEditor ? "p-0" : "p-6 lg:p-8")}>{children}</div>
        </main>
      </div>

      <ToastContainer />
      {extractTaskCount > 0 && (
        <Suspense fallback={null}>
          <ExtractTaskCenter />
        </Suspense>
      )}
    </div>
  );
}

export default AppLayout;
