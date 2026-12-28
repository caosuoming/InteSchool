import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuthStore } from "@/stores/auth";
import { classService } from "@/services/class";
import { settingsService } from "@/services/settings";
import { studentInteractionService } from "@/services/studentInteraction";
import { toast } from "@/stores/ui";
import type { AnyClass, ClassTypeCategory, Student, StudentInteractionView } from "@/types";
import {
  buildStudentRosterGroups,
  filterStudentsByKeyword,
  orderClassesForRoster,
  toggleExpandedGroup,
  type StudentRosterGroup,
} from "@/pages/students/student-roster";
import { findClassTypeByReference } from "@/lib/class-type";

export interface StudentRosterState {
  students: Student[];
  classes: AnyClass[];
  classTypes: ClassTypeCategory[];
  groups: StudentRosterGroup[];
  loading: boolean;
  keyword: string;
  expandedGroupIds: ReadonlySet<string>;
  followedStudentIds: ReadonlySet<string>;
  ignoredStudentIds: ReadonlySet<string>;
  followPendingStudentIds: ReadonlySet<string>;
  ignorePendingStudentIds: ReadonlySet<string>;
  lastInteractionMap: Readonly<Record<string, string>>;
  selectedStudentId: string | null;
  setKeyword: (keyword: string) => void;
  toggleGroup: (groupId: string) => void;
  expandGroup: (groupId: string) => void;
  setSelectedStudentId: (studentId: string | null) => void;
  recordInteraction: (studentId: string, createdAt: string) => void;
  toggleFollow: (studentId: string) => Promise<void>;
  toggleIgnore: (studentId: string) => Promise<void>;
  classTypeName: (classId: string) => string | undefined;
}

function latestInteractionMap(interactions: StudentInteractionView[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const interaction of interactions) {
    const previous = result[interaction.studentId];
    if (!previous || new Date(interaction.createdAt) > new Date(previous)) {
      result[interaction.studentId] = interaction.createdAt;
    }
  }
  return result;
}

/** 五个“我的学生”入口共享的基础名单；页面私有数据仍由各自权限接口提供。 */
export function useStudentRoster(errorMessage = "加载学生列表失败"): StudentRosterState {
  const { teacher } = useAuthStore();
  const teacherId = teacher?.id;
  const schoolId = teacher?.schoolId;
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<AnyClass[]>([]);
  const [classTypes, setClassTypes] = useState<ClassTypeCategory[]>([]);
  const [loading, setLoading] = useState(Boolean(teacherId && schoolId));
  const [keyword, setKeyword] = useState("");
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<string>>(new Set());
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [followedStudentIds, setFollowedStudentIds] = useState<Set<string>>(new Set());
  const [ignoredStudentIds, setIgnoredStudentIds] = useState<Set<string>>(new Set());
  const [followPendingStudentIds, setFollowPendingStudentIds] = useState<Set<string>>(new Set());
  const [ignorePendingStudentIds, setIgnorePendingStudentIds] = useState<Set<string>>(new Set());
  const [lastInteractionMap, setLastInteractionMap] = useState<Record<string, string>>({});
  const requestId = useRef(0);
  const followPendingRef = useRef<Set<string>>(new Set());
  const ignorePendingRef = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    const id = ++requestId.current;
    if (!teacherId || !schoolId) {
      setStudents([]);
      setClasses([]);
      setClassTypes([]);
      setFollowedStudentIds(new Set());
      setIgnoredStudentIds(new Set());
      setLastInteractionMap({});
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [studentList, classList, followed, ignored, interactions, types] = await Promise.all([
        classService.listMyStudents(schoolId, teacherId),
        classService.listMyClasses(schoolId, teacherId),
        studentInteractionService.listFollowedStudentIds(),
        studentInteractionService.listIgnoredStudentIds(),
        studentInteractionService.listByTeacher(teacherId),
        settingsService.listClassTypes(schoolId).catch(() => []),
      ]);
      if (requestId.current !== id) return;
      setStudents(studentList);
      setClasses(orderClassesForRoster(classList));
      setClassTypes(types);
      setFollowedStudentIds(new Set(followed));
      setIgnoredStudentIds(new Set(ignored));
      setLastInteractionMap(latestInteractionMap(interactions));
      setSelectedStudentId((current) => current && studentList.some((student) => student.id === current)
        ? current
        : studentList[0]?.id ?? null);
    } catch (error) {
      if (requestId.current !== id) return;
      toast.error(errorMessage, error instanceof Error ? error.message : undefined);
      setStudents([]);
      setClasses([]);
      setSelectedStudentId(null);
    } finally {
      if (requestId.current === id) setLoading(false);
    }
  }, [errorMessage, schoolId, teacherId]);

  useEffect(() => {
    void load();
    return () => { requestId.current += 1; };
  }, [load]);

  const filteredStudents = useMemo(
    () => filterStudentsByKeyword(students, keyword),
    [keyword, students],
  );
  const groups = useMemo(() => buildStudentRosterGroups(
    filteredStudents,
    classes,
    followedStudentIds,
    ignoredStudentIds,
    lastInteractionMap,
    classTypes,
  ), [classes, classTypes, filteredStudents, followedStudentIds, ignoredStudentIds, lastInteractionMap]);

  // 搜索时展开含匹配学生的班级，使结果无需再逐班点开。
  useEffect(() => {
    if (!keyword.trim()) return;
    setExpandedGroupIds((current) => {
      const next = new Set(current);
      groups.forEach((group) => next.add(group.id));
      return next;
    });
  }, [groups, keyword]);

  const toggleGroup = useCallback((groupId: string) => {
    setExpandedGroupIds((current) => toggleExpandedGroup(current, groupId));
  }, []);
  const expandGroup = useCallback((groupId: string) => {
    setExpandedGroupIds((current) => new Set(current).add(groupId));
  }, []);

  const toggleFollow = useCallback(async (studentId: string) => {
    if (followPendingRef.current.has(studentId) || ignorePendingRef.current.has(studentId)) return;
    const wasFollowed = followedStudentIds.has(studentId);
    const wasIgnored = ignoredStudentIds.has(studentId);
    const nextFollowed = !wasFollowed;
    followPendingRef.current = new Set(followPendingRef.current).add(studentId);
    setFollowPendingStudentIds(followPendingRef.current);
    setFollowedStudentIds((current) => {
      const next = new Set(current);
      if (nextFollowed) next.add(studentId);
      else next.delete(studentId);
      return next;
    });
    if (nextFollowed) {
      setIgnoredStudentIds((current) => {
        const next = new Set(current);
        next.delete(studentId);
        return next;
      });
    }
    try {
      await studentInteractionService.setStudentFollowed(studentId, nextFollowed);
    } catch (error) {
      setFollowedStudentIds((current) => {
        const next = new Set(current);
        if (wasFollowed) next.add(studentId);
        else next.delete(studentId);
        return next;
      });
      setIgnoredStudentIds((current) => {
        const next = new Set(current);
        if (wasIgnored) next.add(studentId);
        return next;
      });
      toast.error("更新关注状态失败", error instanceof Error ? error.message : undefined);
    } finally {
      const next = new Set(followPendingRef.current);
      next.delete(studentId);
      followPendingRef.current = next;
      setFollowPendingStudentIds(next);
    }
  }, [followedStudentIds, ignoredStudentIds]);

  const toggleIgnore = useCallback(async (studentId: string) => {
    if (followPendingRef.current.has(studentId) || ignorePendingRef.current.has(studentId)) return;
    const wasFollowed = followedStudentIds.has(studentId);
    const wasIgnored = ignoredStudentIds.has(studentId);
    const nextIgnored = !wasIgnored;
    ignorePendingRef.current = new Set(ignorePendingRef.current).add(studentId);
    setIgnorePendingStudentIds(ignorePendingRef.current);
    setIgnoredStudentIds((current) => {
      const next = new Set(current);
      if (nextIgnored) next.add(studentId);
      else next.delete(studentId);
      return next;
    });
    if (nextIgnored) {
      setFollowedStudentIds((current) => {
        const next = new Set(current);
        next.delete(studentId);
        return next;
      });
    }
    try {
      await studentInteractionService.setStudentIgnored(studentId, nextIgnored);
    } catch (error) {
      setIgnoredStudentIds((current) => {
        const next = new Set(current);
        if (wasIgnored) next.add(studentId);
        else next.delete(studentId);
        return next;
      });
      setFollowedStudentIds((current) => {
        const next = new Set(current);
        if (wasFollowed) next.add(studentId);
        return next;
      });
      toast.error("更新不关注状态失败", error instanceof Error ? error.message : undefined);
    } finally {
      const next = new Set(ignorePendingRef.current);
      next.delete(studentId);
      ignorePendingRef.current = next;
      setIgnorePendingStudentIds(next);
    }
  }, [followedStudentIds, ignoredStudentIds]);

  const recordInteraction = useCallback((studentId: string, createdAt: string) => {
    setLastInteractionMap((current) => {
      const previous = current[studentId];
      if (previous && new Date(previous) >= new Date(createdAt)) return current;
      return { ...current, [studentId]: createdAt };
    });
  }, []);

  const classTypeName = useCallback((classId: string): string | undefined => {
    const classInfo = classes.find((item) => item.id === classId);
    if (classInfo?.type !== "school") return undefined;
    return findClassTypeByReference(classTypes, classInfo.classTypeId)?.name;
  }, [classes, classTypes]);

  return {
    students,
    classes,
    classTypes,
    groups,
    loading,
    keyword,
    expandedGroupIds,
    followedStudentIds,
    ignoredStudentIds,
    followPendingStudentIds,
    ignorePendingStudentIds,
    lastInteractionMap,
    selectedStudentId,
    setKeyword,
    toggleGroup,
    expandGroup,
    setSelectedStudentId,
    recordInteraction,
    toggleFollow,
    toggleIgnore,
    classTypeName,
  };
}
