import { Fragment, type ReactNode } from "react";
import type { Student } from "@/types";
import {
  ChevronDown,
  ChevronRight,
  Clock,
  GraduationCap,
  Search,
  EyeOff,
  Star,
} from "lucide-react";
import type { StudentRosterGroup } from "./student-roster";
import { buildGradeRosterSections } from "./grade-roster";
import { Card } from "@/components/ui/Card";
import { cn } from "@/lib/utils";

function timeAgo(dateStr: string): string {
  const now = Date.now();
  const diff = now - new Date(dateStr).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return `${min}分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}小时前`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}天前`;
  return new Date(dateStr).toLocaleDateString("zh-CN");
}

type SidebarProps = {
  groups: StudentRosterGroup[];
  showFollowActions?: boolean;
  showInteractionTime?: boolean;
  renderStudentMeta?: (student: Student) => ReactNode;
  className?: string;
  listClassName?: string;
  emptyMessage?: string;
  /** 仅成绩查询启用：年级标题下显示班级，学生默认折叠。 */
  groupSchoolClassesByGrade?: boolean;
  collapsedGradeIds?: ReadonlySet<string>;
  onToggleGrade?: (gradeId: string) => void;
  loading: boolean;
  keyword: string;
  selectedStudentId: string | null;
  selectedGroupId?: string | null;
  expandedGroupIds: ReadonlySet<string>;
  followedStudentIds: ReadonlySet<string>;
  ignoredStudentIds: ReadonlySet<string>;
  followPendingStudentIds: ReadonlySet<string>;
  ignorePendingStudentIds: ReadonlySet<string>;
  lastInteractionMap: Readonly<Record<string, string>>;
  onKeywordChange: (value: string) => void;
  onToggleGroup: (groupId: string) => void;
  onSelectGroup?: (groupId: string) => void;
  onSelectStudent: (studentId: string) => void;
  onToggleFollow?: (studentId: string) => void;
  onToggleIgnore?: (studentId: string) => void;
};

export function StudentRosterSidebar({
  groups,
  loading,
  keyword,
  showFollowActions = true,
  showInteractionTime = true,
  renderStudentMeta,
  className,
  listClassName,
  emptyMessage,
  groupSchoolClassesByGrade = false,
  collapsedGradeIds = new Set<string>(),
  onToggleGrade,
  selectedStudentId,
  selectedGroupId,
  expandedGroupIds,
  followedStudentIds,
  ignoredStudentIds,
  followPendingStudentIds,
  ignorePendingStudentIds,
  lastInteractionMap,
  onKeywordChange,
  onToggleGroup,
  onSelectGroup,
  onSelectStudent,
  onToggleFollow,
  onToggleIgnore,
}: SidebarProps) {
  const visibleGroups = keyword.trim()
    ? groups.filter((group) => group.students.length > 0)
    : groups;
  const gradeSections = groupSchoolClassesByGrade ? buildGradeRosterSections(visibleGroups) : [];
  const renderItems: Array<StudentRosterGroup | (typeof gradeSections)[number]> = groupSchoolClassesByGrade
    ? [...gradeSections, ...visibleGroups.filter((group) => group.classType !== "school")]
    : visibleGroups;

  const renderGroup = (group: StudentRosterGroup, showCategoryHeading: boolean, nested = false) => {
    const expanded = expandedGroupIds.has(group.id);
    const groupSelected = selectedGroupId === group.id;
    const groupContentId = `student-group-${encodeURIComponent(group.id)}`;
    return (
      <Fragment key={group.id}>
        {showCategoryHeading && (
          <div className="px-1 pt-1 text-[10px] font-medium text-ink-400">
            {group.classType === "school" ? "学校班级" : "个人班级"}
          </div>
        )}
        <section className={nested ? "ml-2" : undefined}>
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={group.name}
            aria-controls={groupContentId}
            aria-pressed={onSelectGroup ? groupSelected : undefined}
            onClick={() => {
              onToggleGroup(group.id);
              onSelectGroup?.(group.id);
            }}
            className={cn(
              "flex w-full items-center gap-1.5 rounded-md px-1 py-1 text-left text-[11px] font-semibold text-gold-700 tracking-wide transition-colors hover:bg-gold-400/10",
              groupSelected && "bg-gold-50 ring-1 ring-gold-300",
            )}
          >
            {expanded ? <ChevronDown className="w-3 h-3 flex-shrink-0" /> : <ChevronRight className="w-3 h-3 flex-shrink-0" />}
            <GraduationCap className="w-3 h-3 flex-shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="truncate">{group.name}</span>
                <span className="shrink-0 text-ink-400 font-normal">（{group.students.length}）</span>
              </span>
              {group.classType === "school" && (
                <span className="mt-0.5 block truncate text-[10px] font-normal text-ink-400" title={`${group.cohortLabel} · ${group.gradeLabel} · ${group.classTypeName}`}>
                  {group.cohortLabel} · {group.gradeLabel} · {group.classTypeName}
                </span>
              )}
            </span>
          </button>
          {expanded && (
            <div id={groupContentId} className="mt-1 space-y-0.5">
              {group.students.length === 0 && <div className="px-2 py-2 text-xs text-ink-400">暂无学生</div>}
              {group.students.map((student) => {
                const selected = selectedStudentId === student.id;
                const followed = followedStudentIds.has(student.id);
                const ignored = ignoredStudentIds.has(student.id);
                return (
                  <div key={`${group.id}-${student.id}`} className={cn(
                    "w-full flex items-center gap-2.5 px-2 py-2 rounded-md text-left transition-colors",
                    selected ? "bg-gold-50 ring-1 ring-gold-300" : "hover:bg-mist",
                    ignored && "border border-red-300 bg-red-50/90",
                  )}>
                    <button type="button" onClick={() => onSelectStudent(student.id)} aria-label={student.name} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                      <div className={cn(
                        "w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium flex-shrink-0",
                        ignored ? "bg-red-100 text-red-700" : selected ? "bg-gold-200 text-gold-800" : "bg-mist text-ink-600",
                      )}>{student.name.slice(0, 1)}</div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={cn("text-sm font-medium truncate", ignored ? "text-red-700" : "text-ink-900")}>{student.name}</span>
                          {ignored && <span className="shrink-0 rounded bg-red-100 px-1 py-0.5 text-[10px] font-semibold text-red-700">不关注</span>}
                        </div>
                        <div className="text-[10px] text-ink-400 flex items-center gap-1">
                          {renderStudentMeta ? renderStudentMeta(student) : showInteractionTime && (lastInteractionMap[student.id] ? (
                            <><Clock className="w-2.5 h-2.5" />{timeAgo(lastInteractionMap[student.id])}</>
                          ) : <span className="text-amber-500">未互动</span>)}
                        </div>
                      </div>
                    </button>
                    {showFollowActions && <>
                      <button type="button" onClick={() => onToggleFollow?.(student.id)} disabled={followPendingStudentIds.has(student.id) || ignorePendingStudentIds.has(student.id)} aria-label={followed ? `取消关注${student.name}` : `关注${student.name}`} title={followed ? "取消关注" : "关注"} className={cn("flex-shrink-0 rounded p-1 transition-colors disabled:opacity-50", followed ? "text-gold-600" : "text-ink-300 hover:text-gold-500")}>
                        <Star className={cn("h-4 w-4", followed && "fill-current")} />
                      </button>
                      <button type="button" onClick={() => onToggleIgnore?.(student.id)} disabled={followPendingStudentIds.has(student.id) || ignorePendingStudentIds.has(student.id)} aria-label={ignored ? `取消不关注${student.name}` : `标记${student.name}为不关注`} title={ignored ? "取消不关注" : "不关注"} className={cn("flex-shrink-0 rounded p-1 transition-colors disabled:opacity-50", ignored ? "bg-red-100 text-red-700" : "text-ink-300 hover:text-red-600")}>
                        <EyeOff className="h-4 w-4" />
                      </button>
                    </>}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </Fragment>
    );
  };

  return (
    <Card className={cn("h-full flex flex-col lg:h-auto lg:min-h-[calc(100vh-12rem)]", className)}>
      <div className="p-3 border-b border-ink-100">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-400" />
          <input type="text" value={keyword} onChange={(event) => onKeywordChange(event.target.value)} placeholder="搜索学生..." aria-label="搜索学生" className="w-full pl-9 pr-3 py-2 rounded-lg border border-ink-200 bg-paper text-sm focus:outline-none focus:border-gold-400" />
        </div>
      </div>
      <div className={cn("flex-1 overflow-auto lg:overflow-visible", listClassName)}>
        {loading ? (
          <div className="p-6 text-center text-xs text-ink-400"><div className="inline-block w-6 h-6 border-2 border-gold-400 border-t-transparent rounded-full animate-spin mb-2" /><div>加载中...</div></div>
        ) : visibleGroups.length === 0 ? (
          <div className="p-6 text-center text-xs text-ink-400">{emptyMessage || (keyword.trim() ? "没有找到匹配的学生" : "暂无学生")}</div>
        ) : (
          <div className="px-3 py-2 space-y-3">
            {renderItems.map((item, index) => {
              if (!("groups" in item)) {
                const previous = renderItems[index - 1];
                return renderGroup(item, item.classType !== "other"
                  && (!previous || "groups" in previous || previous.classType !== item.classType));
              }
              const section = item;
              const expanded = !collapsedGradeIds.has(section.id) || Boolean(keyword.trim());
              const contentId = `student-grade-${encodeURIComponent(section.id)}`;
              const studentCount = section.groups.reduce((sum, group) => sum + group.students.length, 0);
              return (
                <section key={section.id}>
                  {index === 0 && <div className="px-1 pt-1 text-[10px] font-medium text-ink-400">学校班级</div>}
                  <button type="button" aria-expanded={expanded} aria-label={`年级：${section.label}`} aria-controls={contentId} onClick={() => onToggleGrade?.(section.id)} className="flex w-full items-center gap-1.5 rounded-md bg-mist px-2 py-1.5 text-left text-xs font-semibold text-ink-700 hover:bg-gold-50">
                    {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                    <span className="flex-1">{section.label}</span>
                    <span className="text-[10px] font-normal text-ink-400">{section.groups.length} 个班 · {studentCount} 人</span>
                  </button>
                  <div id={contentId} hidden={!expanded} className="mt-1 space-y-2">
                    {section.groups.map((group) => renderGroup(group, false, true))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}
