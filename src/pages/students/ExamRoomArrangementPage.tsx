import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  LayoutGrid,
  Move,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  Users,
} from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { toast } from "@/stores/ui";
import { examArrangementService } from "@/services/examArrangement";
import { quotaService } from "@/services/quota";
import type {
  ExamArrangement,
  ExamArrangementContext,
  ExamArrangementInput,
  ExamClassRoomRule,
  ExamRoomConfig,
  ExamSeatOrder,
  ExamStudentSeatPreference,
  ExamSpecialStudentRoomRule,
  ExamStudentSubjectSelection,
  ExamSubjectSetupMode,
  GradeCohort,
} from "@/types";
import { PageHeader } from "@/components/layout/PageHeader";
import { StudentSectionTabs } from "./StudentSectionTabs";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/utils";
import { canModifyExamRecord, isSchoolExamAdmin } from "@/lib/exam-permissions";
import {
  downloadClassArrangements,
  downloadDeskLabels,
  downloadExamPreviewPdf,
  groupDeskLabels,
  groupDeskLabelsByRoom,
  groupStudentArrangements,
} from "@/lib/exam-arrangement-export";
import { examGroupsShareExamTime, fixedRoomIdsForSubject, normalizeExamRoomSharing, resolveSameSeatSubjectGroups, summarizeExamGroups, type ExamGroupSummary } from "@/lib/exam-arrangement";

const DEFAULT_SUBJECTS = ["语文", "数学", "英语", "物理", "化学", "生物", "政治", "历史", "地理"];
const OPTIONAL_ALL_SUBJECTS = ["音乐", "美术", "通用"];
const ALL_SUBJECT_OPTIONS = [...DEFAULT_SUBJECTS, ...OPTIONAL_ALL_SUBJECTS];
const CORE_SUBJECTS = ["语文", "数学", "英语"];
const ACADEMIC_TEST_SUBJECTS = ["物理", "化学", "生物", "政治", "历史", "地理"];

type ViewMode = "settings" | "result";
type PreviewMode = "class" | "desk";
type PrintDensity = "normal" | "compact";

const DESK_LABEL_PAGE_HEIGHT_MM = 370;
const DESK_LABEL_PAGE_MARGIN_MM = 12.7;
const DESK_LABEL_COLUMNS = 5;

type DeskLabel = ReturnType<typeof groupDeskLabels>[number];
type DeskLabelRow = {
  key: string;
  roomId: string;
  labels: DeskLabel[];
};
type DeskLabelSpacing = "regular" | "condensed";
type DeskLabelPage = { rows: DeskLabelRow[]; spacing: DeskLabelSpacing };
type DeskRowHeights = { regular: number[]; condensed: number[] };

function getDeskLabelDensity(maxAssignments: number): PrintDensity {
  return Math.max(1, maxAssignments) <= 2 ? "normal" : "compact";
}

function estimateDeskLabelHeight(
  label: DeskLabel,
  density: PrintDensity,
): number {
  const assignmentCount = Math.max(1, label.assignments.length);
  const baseHeight = density === "normal" ? 29.2 : 24.6;
  const assignmentHeight = density === "normal" ? 12.6 : 10.8;
  const wrappedSubjectLineHeight = density === "normal" ? 3.4 : 2.9;
  const extraSubjectLines = label.assignments.reduce((total, assignment) => {
    const compactLength = [...assignment.subjectLabel.replace(/\s+/g, "")].length;
    return total + Math.max(0, Math.ceil(compactLength / 20) - 1);
  }, 0);
  return baseHeight
    + Math.max(0, assignmentCount - 1) * assignmentHeight
    + extraSubjectLines * wrappedSubjectLineHeight;
}

function buildDeskLabelRows(labels: DeskLabel[], columns = DESK_LABEL_COLUMNS): DeskLabelRow[] {
  const rows: DeskLabelRow[] = [];
  let currentRoomId = "";
  let currentLabels: DeskLabel[] = [];

  const flush = () => {
    if (currentLabels.length === 0) return;
    rows.push({
      key: `${currentRoomId}:${currentLabels[0].seatNo}`,
      roomId: currentRoomId,
      labels: currentLabels,
    });
    currentLabels = [];
  };

  for (const label of labels) {
    if (currentLabels.length > 0 && (label.roomId !== currentRoomId || currentLabels.length >= columns)) {
      flush();
    }
    if (currentLabels.length === 0) currentRoomId = label.roomId;
    currentLabels.push(label);
  }
  flush();
  return rows;
}

function paginateDeskLabels(
  rows: DeskLabelRow[],
  measuredRowHeights?: DeskRowHeights,
  startEachRoomOnNewPage = false,
): {
  columns: number;
  density: PrintDensity;
  pages: DeskLabelPage[];
} {
  const columns = DESK_LABEL_COLUMNS;
  const maxAssignments = Math.max(...rows.flatMap((row) => row.labels).map((label) => label.assignments.length), 1);
  const density = getDeskLabelDensity(maxAssignments);
  const gap = density === "normal" ? 1.4 : 1;
  const availableHeight = DESK_LABEL_PAGE_HEIGHT_MM - DESK_LABEL_PAGE_MARGIN_MM * 2;
  const pages: DeskLabelPage[] = [];

  const rowHeight = (row: DeskLabelRow, index: number, spacing: DeskLabelSpacing) => {
    const measuredHeight = measuredRowHeights?.[spacing][index];
    if (spacing === "condensed" && !(measuredHeight && measuredHeight > 0)) return Infinity;
    return measuredHeight && measuredHeight > 0
      ? measuredHeight
      : Math.max(...row.labels.map((label) => estimateDeskLabelHeight(label, density)));
  };

  const splitPages = (first: number, end: number): DeskLabelPage[] => {
    const result: DeskLabelPage[] = [];
    let page: DeskLabelRow[] = [];
    let usedHeight = 0;
    for (let index = first; index < end; index++) {
      const row = rows[index];
      const nextHeight = usedHeight + (page.length > 0 ? gap : 0) + rowHeight(row, index, "regular");
      if (page.length > 0 && nextHeight > availableHeight) {
        result.push({ rows: page, spacing: "regular" });
        page = [];
        usedHeight = 0;
      }
      if (page.length > 0) usedHeight += gap;
      page.push(row);
      usedHeight += rowHeight(row, index, "regular");
    }
    if (page.length > 0) result.push({ rows: page, spacing: "regular" });
    return result;
  };

  if (!startEachRoomOnNewPage) {
    pages.push(...splitPages(0, rows.length));
  } else {
    for (let first = 0; first < rows.length;) {
      let end = first + 1;
      while (end < rows.length && rows[end].roomId === rows[first].roomId) end++;
      const regularPages = splitPages(first, end);
      const overflowRows = end - first - (regularPages[0]?.rows.length || 0);
      // Only tighten the student-record spacing when an entire room narrowly
      // misses one sheet. A larger overflow keeps the original pagination.
      if (regularPages.length > 1 && overflowRows >= 1 && overflowRows <= 2) {
        let condensedHeight = 0;
        for (let index = first; index < end; index++) {
          condensedHeight += rowHeight(rows[index], index, "condensed") + (index > first ? gap : 0);
        }
        if (condensedHeight <= availableHeight - 0.25) {
          pages.push({ rows: rows.slice(first, end), spacing: "condensed" });
        } else {
          pages.push(...regularPages);
        }
      } else {
        pages.push(...regularPages);
      }
      first = end;
    }
  }

  return {
    columns,
    density,
    pages,
  };
}

function getClassPrintLayout(studentCount: number, maxAssignments: number): {
  columns: 4;
  density: PrintDensity;
  pageCapacity: number;
} {
  const count = Math.max(1, studentCount);
  const columns = 4;
  const assignmentCount = Math.max(1, maxAssignments);
  const availableHeight = 277;

  const rowsForDensity = (density: PrintDensity) => {
    const contentHeight = density === "normal"
      ? 8 + assignmentCount * 3.25
      : 7.2 + assignmentCount * 2.8;
    const gap = density === "normal" ? 1.35 : 1.4;
    return Math.max(1, Math.floor((availableHeight + gap) / (contentHeight + gap)));
  };

  const normalCapacity = columns * rowsForDensity("normal");
  const compactCapacity = columns * rowsForDensity("compact");
  const density: PrintDensity = count <= normalCapacity ? "normal" : "compact";

  return {
    columns,
    density,
    pageCapacity: density === "normal" ? normalCapacity : compactCapacity,
  };
}

function chunkForPrint<T>(items: T[], pageCapacity: number): T[][] {
  const capacity = Math.max(1, pageCapacity);
  const pages: T[][] = [];
  for (let index = 0; index < items.length; index += capacity) {
    pages.push(items.slice(index, index + capacity));
  }
  return pages;
}

function subjectLines(subjectLabel: string, subjectsPerLine = 3): string[] {
  const subjects = subjectLabel
    .split(" / ")
    .map((subject) => subject.trim())
    .filter(Boolean);
  const lines: string[] = [];
  for (let index = 0; index < subjects.length; index += subjectsPerLine) {
    lines.push(subjects.slice(index, index + subjectsPerLine).join("、"));
  }
  return lines;
}

function DeskLabelPrintCard({
  label,
  arrangement,
  showStudentNo,
  showAdmissionNo,
  startRow = false,
}: {
  label: DeskLabel;
  arrangement: ExamArrangement;
  showStudentNo: boolean;
  showAdmissionNo: boolean;
  startRow?: boolean;
}) {
  return (
    <section
      className="exam-desk-label"
      style={startRow ? { gridColumnStart: 1 } : undefined}
    >
      <div className="exam-desk-label-title">{arrangement.name}</div>
      <div className="exam-desk-label-meta"><span>{label.roomLocation}</span><span>{arrangement.examDate || "考试日期待定"}</span></div>
      <div className="exam-desk-label-seat"><span>{label.roomNumber}</span><strong>{label.seatNo} 号</strong></div>
      <div className="exam-desk-label-assignments">
        {label.assignments.map((assignment) => (
          <div key={assignment.id} className="exam-desk-label-assignment">
            <div className="exam-desk-label-assignment-main">
              <span className="exam-desk-label-name">{assignment.studentName}</span>
              <span className="exam-desk-label-subject">
                {subjectLines(assignment.subjectLabel).map((line, lineIndex) => (
                  <span key={`${lineIndex}-${line}`}>{line}</span>
                ))}
              </span>
              <span className="exam-desk-label-class">{assignment.className}</span>
            </div>
            <div className="exam-desk-label-assignment-meta">
              {showStudentNo && <span>学号 {assignment.studentNo}</span>}
              {showAdmissionNo && <span className="exam-desk-label-admission">准考证号 {assignment.admissionNo}</span>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function uniqueSubjects(values: string[]): string[] {
  const selected = new Set(values.map((item) => item.trim()).filter(Boolean));
  return [
    ...ALL_SUBJECT_OPTIONS.filter((subject) => selected.has(subject)),
    ...[...selected].filter((subject) => !ALL_SUBJECT_OPTIONS.includes(subject)),
  ];
}

type StudentArrangementGroup = ReturnType<typeof groupStudentArrangements>[number];

function studentPrintSubjectLabel(student: StudentArrangementGroup): string {
  return uniqueSubjects(student.assignments.flatMap((assignment) => assignment.subjectLabel.split(" / "))).join(" / ");
}

function hasSingleExamPosition(student: StudentArrangementGroup): boolean {
  return new Set(student.assignments.map((assignment) => `${assignment.roomId}:${assignment.seatNo}`)).size === 1;
}

function classPrintMajoritySubjectLabel(students: StudentArrangementGroup[]): string | null {
  if (students.length === 0 || students.some((student) => !hasSingleExamPosition(student))) return null;

  const counts = new Map<string, number>();
  for (const student of students) {
    const label = studentPrintSubjectLabel(student);
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  const [majority] = [...counts.entries()].sort((left, right) => right[1] - left[1]);
  return majority && majority[1] > students.length / 2 ? majority[0] : null;
}

function subjectSelectionNames(context: ExamArrangementContext): string[] {
  return [...new Set(context.students.map((student) => student.subjectSelection?.trim()).filter((value): value is string => Boolean(value)))]
    .sort((left, right) => left.localeCompare(right, "zh-CN"));
}

function classSubjectSelectionLabel(classId: string, context: ExamArrangementContext): string {
  const counts = new Map<string, number>();
  for (const student of context.students) {
    if (student.classId !== classId) continue;
    const selection = student.subjectSelection?.trim();
    if (!selection) continue;
    counts.set(selection, (counts.get(selection) || 0) + 1);
  }
  const ordered = [...counts.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "zh-CN"));
  if (ordered.length === 0) return "";
  if (ordered.length === 1) return ordered[0][0];
  return ordered.length === 2 ? ordered.map(([name]) => name).join("/") : `${ordered[0][0]}等${ordered.length}种`;
}

function roomChoiceLabel(room: ExamRoomConfig, context: ExamArrangementContext): string {
  const selection = room.classroomClassId ? classSubjectSelectionLabel(room.classroomClassId, context) : "";
  const roomName = `${room.number || room.name}${selection ? `（${selection}）` : ""}`;
  return `${roomName} · ${room.location || "位置待填写"}`;
}

function roomCapacityTotal(rooms: ExamRoomConfig[], roomIds?: Iterable<string>): number {
  const selected = roomIds ? new Set(roomIds) : null;
  return rooms.reduce((total, room) => (
    !selected || selected.has(room.id)
      ? total + (Number.isFinite(room.capacity) && room.capacity > 0 ? room.capacity : 0)
      : total
  ), 0);
}

function groupRoomCapacity(
  draft: ExamArrangementInput,
  group: ExamGroupSummary,
  room: ExamRoomConfig,
): number {
  return draft.groupRoomCapacities?.[group.key]?.[room.id]
    ?? Math.min(room.capacity, group.studentCount);
}

function groupRoomCapacityTotal(
  draft: ExamArrangementInput,
  group: ExamGroupSummary,
): number {
  const selected = new Set(draft.groupRoomIds?.[group.key] || []);
  return draft.rooms.reduce((total, room) => (
    selected.has(room.id) ? total + groupRoomCapacity(draft, group, room) : total
  ), 0);
}

function inferSelectedAcademicSubjects(name: string): string[] {
  const aliases: Array<[string, string]> = [
    ["物", "物理"],
    ["化", "化学"],
    ["生", "生物"],
    ["政", "政治"],
    ["史", "历史"],
    ["地", "地理"],
  ];
  return aliases
    .filter(([alias, subject]) => name.includes(alias) || name.includes(subject))
    .map(([, subject]) => subject);
}

function inferSelectionSubjects(name: string): string[] {
  return uniqueSubjects([...CORE_SUBJECTS, ...inferSelectedAcademicSubjects(name)]);
}

function inferAcademicNonSelectionSubjects(name: string): string[] {
  const selected = new Set(inferSelectedAcademicSubjects(name));
  return ACADEMIC_TEST_SUBJECTS.filter((subject) => !selected.has(subject));
}

function subjectsForSetupMode(mode: ExamSubjectSetupMode, selectionName: string | undefined, enabledSubjects: string[]): string[] {
  if (!selectionName || mode === "all") return [...enabledSubjects];
  const inferred = mode === "academicNonSelection"
    ? inferAcademicNonSelectionSubjects(selectionName)
    : inferSelectionSubjects(selectionName);
  return inferred.filter((subject) => enabledSubjects.includes(subject));
}

function sameSubjects(left: string[], right: string[]): boolean {
  return uniqueSubjects(left).join("\0") === uniqueSubjects(right).join("\0");
}

function normalizeSimultaneousSubjectGroupsForDraft(groups: string[][] | undefined, subjects: string[]): string[][] {
  const subjectSet = new Set(subjects);
  const claimed = new Set<string>();
  return (groups || []).map((group) => uniqueSubjects(group || []).filter((subject) => {
    if (!subjectSet.has(subject) || claimed.has(subject)) return false;
    claimed.add(subject);
    return true;
  }));
}

function defaultSimultaneousSubjectGroups(
  subjects: string[],
  studentSubjects: ExamStudentSubjectSelection[],
): string[][] {
  const defaultGroup = ["物理", "历史"].filter((subject) => subjects.includes(subject));
  if (defaultGroup.length < 2) return [];
  const hasConflict = studentSubjects.some((selection) => (
    !selection.absent && defaultGroup.filter((subject) => selection.subjects.includes(subject)).length > 1
  ));
  return hasConflict ? [] : [defaultGroup];
}

function mostCommonClassSubjects(
  classId: string,
  context: ExamArrangementContext,
  selections: ExamStudentSubjectSelection[],
  fallback: string[],
): string[] {
  const counts = new Map<string, { subjects: string[]; count: number }>();
  const selectionMap = new Map(selections.map((item) => [item.studentId, item.subjects]));
  for (const student of context.students.filter((item) => item.classId === classId)) {
    const selected = uniqueSubjects(selectionMap.get(student.id) || fallback);
    const key = selected.join("\0");
    const current = counts.get(key);
    if (current) current.count += 1;
    else counts.set(key, { subjects: selected, count: 1 });
  }
  return [...counts.values()].sort((left, right) => right.count - left.count)[0]?.subjects || [...fallback];
}

function createRules(
  context: ExamArrangementContext,
  subjects: string[],
  rooms: ExamRoomConfig[],
  selections: ExamStudentSubjectSelection[] = [],
): ExamClassRoomRule[] {
  return context.classes.map((classItem) => ({
    classId: classItem.id,
    defaultSubjects: mostCommonClassSubjects(classItem.id, context, selections, subjects),
    subjectRoomIds: Object.fromEntries(subjects.map((subject) => [subject, []])),
  }));
}

function normalizeClassRules(
  current: ExamClassRoomRule[],
  context: ExamArrangementContext,
  subjects: string[],
  rooms: ExamRoomConfig[],
): ExamClassRoomRule[] {
  const currentRules = new Map((current || []).map((rule) => [rule.classId, rule]));
  const validRoomIds = new Set(rooms.map((room) => room.id));
  return context.classes.map((classItem) => {
    const existing = currentRules.get(classItem.id);
    const defaultSubjects = uniqueSubjects(existing?.defaultSubjects || subjects).filter((subject) => subjects.includes(subject));
    const fixedSubjectRoomIds = Object.fromEntries(subjects
      .map((subject) => [subject, fixedRoomIdsForSubject(existing, subject).filter((roomId) => validRoomIds.has(roomId))] as const)
      .filter(([, roomIds]) => roomIds.length > 0));
    return {
      classId: classItem.id,
      defaultSubjects,
      subjectRoomIds: Object.fromEntries(subjects.map((subject) => {
        const configured = (existing?.subjectRoomIds?.[subject] || []).filter((roomId) => validRoomIds.has(roomId));
        const isAutomatic = !existing || configured.length === 0;
        return [subject, isAutomatic ? [] : configured];
      })),
      fixedSubjectRoomIds,
    };
  });
}

function classNumber(name: string, fallback: number): string {
  const matches = [...name.matchAll(/\d+/g)];
  return matches.at(-1)?.[0] || String(fallback);
}

function defaultRoomIdsForGroup(group: ExamGroupSummary, rooms: ExamRoomConfig[]): string[] {
  const roomIds = rooms
    .filter((room) => !room.classroomClassId || group.classIds.includes(room.classroomClassId))
    .map((room) => room.id);
  return roomIds.length > 0 ? roomIds : rooms.map((room) => room.id);
}

function normalizeGroupRoomIds(
  draft: ExamArrangementInput,
  context: ExamArrangementContext,
): Record<string, string[]> {
  const validRoomIds = new Set(draft.rooms.map((room) => room.id));
  const separateSubjects = new Set(draft.separateSubjects || []);
  const combinedSubjects = draft.subjects.filter((subject) => !separateSubjects.has(subject));
  const legacyCombinedRoomIds = draft.groupRoomIds?.[`combined:${combinedSubjects.join("|")}`] || [];
  return Object.fromEntries(summarizeExamGroups(draft, context).map((group) => {
    const sourceRoomIds = draft.groupRoomIds?.[group.key]
      || (group.sessionKey === "combined" ? legacyCombinedRoomIds : []);
    const configured = [...new Set(sourceRoomIds.filter((roomId) => validRoomIds.has(roomId)))];
    return [group.key, configured.length > 0 ? configured : defaultRoomIdsForGroup(group, draft.rooms)];
  }));
}

function normalizeGroupRoomCapacities(
  draft: ExamArrangementInput,
  context: ExamArrangementContext,
): Record<string, Record<string, number>> {
  const groups = new Map(summarizeExamGroups(draft, context).map((group) => [group.key, group]));
  const roomMap = new Map(draft.rooms.map((room) => [room.id, room]));
  const normalized: Record<string, Record<string, number>> = {};
  for (const [groupKey, capacities] of Object.entries(draft.groupRoomCapacities || {})) {
    if (!groups.has(groupKey)) continue;
    const selectedRooms = new Set(draft.groupRoomIds?.[groupKey] || []);
    const entries = Object.entries(capacities || {}).flatMap(([roomId, rawCapacity]) => {
      const room = roomMap.get(roomId);
      const capacity = Math.floor(Number(rawCapacity));
      if (!room || !selectedRooms.has(roomId) || !Number.isFinite(capacity) || capacity < 1) return [];
      return [[roomId, Math.min(capacity, room.capacity)] as const];
    });
    if (entries.length > 0) normalized[groupKey] = Object.fromEntries(entries);
  }
  return normalized;
}

function createDefaultRooms(context: ExamArrangementContext): ExamRoomConfig[] {
  if (context.classes.length === 0) {
    return [{ id: "room-1", name: "1考场", number: "1考场", location: "待填写", capacity: 30 }];
  }
  return context.classes.map((classItem, index) => {
    const number = classNumber(classItem.name, index + 1);
    const studentCount = context.students.filter((student) => student.classId === classItem.id).length;
    return {
      id: `room-${classItem.id}`,
      name: `${number}考场`,
      number: `${number}考场`,
      location: `${classItem.grade || context.cohort.grade}${number}班教室`,
      classroomClassId: classItem.id,
      capacity: Math.max(1, studentCount),
    };
  });
}

function createDefaultDraft(context: ExamArrangementContext): ExamArrangementInput {
  const rooms = createDefaultRooms(context);
  const selectionNames = subjectSelectionNames(context);
  const selectionSubjects = Object.fromEntries(selectionNames.map((name) => [name, inferSelectionSubjects(name)]));
  const subjectSetupMode: ExamSubjectSetupMode = selectionNames.length > 0 ? "selection" : "all";
  const studentSubjects = context.students.map((student) => ({
    studentId: student.id,
    subjects: subjectSetupMode === "selection" && student.subjectSelection
      ? [...(selectionSubjects[student.subjectSelection] || DEFAULT_SUBJECTS)]
      : [...DEFAULT_SUBJECTS],
    absent: false,
  }));
  const draft: ExamArrangementInput = {
    cohortKey: context.cohort.key,
    name: `${context.cohort.label}考试`,
    examDate: new Date().toISOString().slice(0, 10),
    mode: "combination",
    subjectSetupMode,
    subjects: [...DEFAULT_SUBJECTS],
    selectionSubjects,
    separateSubjects: [],
    sameSeatSubjectGroups: [[...DEFAULT_SUBJECTS]],
    simultaneousSubjectGroups: defaultSimultaneousSubjectGroups(DEFAULT_SUBJECTS, studentSubjects),
    seatOrder: "random",
    rooms,
    groupRoomIds: {},
    groupRoomCapacities: {},
    splitRoomIdsBySession: {},
    classRules: createRules(context, DEFAULT_SUBJECTS, rooms, studentSubjects),
    studentSubjects,
    specialStudentRoomRules: [],
  };
  const withRoomGroups = { ...draft, groupRoomIds: normalizeGroupRoomIds(draft, context) };
  return normalizeExamRoomSharing(withRoomGroups, context);
}

function normalizeSameSeatGroupsForDraft(current: ExamArrangementInput, subjects: string[]): string[][] {
  if (current.sameSeatSubjectGroups === undefined) return resolveSameSeatSubjectGroups(current, subjects);
  const claimed = new Set<string>();
  const groups = current.sameSeatSubjectGroups.map((source) => subjects.filter((subject) => {
    if (!source.includes(subject) || claimed.has(subject)) return false;
    claimed.add(subject);
    return true;
  }));
  const missing = subjects.filter((subject) => !claimed.has(subject));
  if (groups.length === 0) return [missing];
  groups[0].push(...missing);
  return groups;
}

function normalizeDraft(current: ExamArrangementInput, context: ExamArrangementContext): ExamArrangementInput {
  const subjects = uniqueSubjects(current.subjects);
  const subjectSetupMode = current.subjectSetupMode || "all";
  const rooms = current.rooms.map((room) => ({
    ...room,
    name: room.number || room.name,
    number: room.number || room.name,
    location: room.location || room.name,
    classroomClassId: room.classroomClassId
      || context.classes.find((classItem) => room.id === `room-${classItem.id}`)?.id,
  }));
  const selectionSubjects = Object.fromEntries(subjectSelectionNames(context).map((name) => {
    const existing = current.selectionSubjects?.[name];
    return [
      name,
      existing
        ? uniqueSubjects(existing).filter((subject) => subjects.includes(subject))
        : subjectsForSetupMode(subjectSetupMode, name, subjects),
    ];
  }));
  const normalized: ExamArrangementInput = {
    ...current,
    mode: current.mode || "combination",
    subjectSetupMode,
    subjects,
    selectionSubjects,
    separateSubjects: uniqueSubjects(current.separateSubjects || []).filter((subject) => subjects.includes(subject)),
    sameSeatSubjectGroups: normalizeSameSeatGroupsForDraft(current, subjects),
    simultaneousSubjectGroups: normalizeSimultaneousSubjectGroupsForDraft(current.simultaneousSubjectGroups, subjects),
    seatOrder: current.seatOrder || "random",
    rooms,
    classRules: normalizeClassRules(current.classRules, context, subjects, rooms),
    studentSubjects: context.students.map((student) => {
      const existing = current.studentSubjects.find((item) => item.studentId === student.id);
      const defaults = subjectSetupMode !== "all" && student.subjectSelection
        ? selectionSubjects[student.subjectSelection] || subjectsForSetupMode(subjectSetupMode, student.subjectSelection, subjects)
        : subjects;
      const selected = uniqueSubjects(existing?.subjects || defaults).filter((subject) => subjects.includes(subject));
      return {
        studentId: student.id,
        subjects: selected.length > 0 || existing?.absent ? selected : [...defaults],
        absent: Boolean(existing?.absent),
        seatPreference: existing?.seatPreference,
      };
    }),
  };
  // Convert saved room choices when opening a plan created before same-seat groups existed.
  if (current.sameSeatSubjectGroups === undefined) {
    const legacyGroups = summarizeExamGroups(current, context);
    const newGroups = summarizeExamGroups(normalized, context);
    const groupRoomIds = { ...(current.groupRoomIds || {}) };
    const groupRoomCapacities = { ...(current.groupRoomCapacities || {}) };
    for (const group of legacyGroups) {
      const corresponding = newGroups.find((candidate) => candidate.subjectLabel === group.subjectLabel);
      if (!corresponding) continue;
      if (!groupRoomIds[corresponding.key] && current.groupRoomIds?.[group.key]) {
        groupRoomIds[corresponding.key] = current.groupRoomIds[group.key];
      }
      if (!groupRoomCapacities[corresponding.key] && current.groupRoomCapacities?.[group.key]) {
        groupRoomCapacities[corresponding.key] = current.groupRoomCapacities[group.key];
      }
    }
    normalized.groupRoomIds = groupRoomIds;
    normalized.groupRoomCapacities = groupRoomCapacities;
  }
  const groupRoomIds = normalizeGroupRoomIds(normalized, context);
  const withRoomGroups = { ...normalized, groupRoomIds };
  const groupRoomCapacities = normalizeGroupRoomCapacities(withRoomGroups, context);
  const withCapacities = { ...withRoomGroups, groupRoomCapacities };
  return normalizeExamRoomSharing(withCapacities, context);
}

function cloneDraft(arrangement: ExamArrangement, context: ExamArrangementContext): ExamArrangementInput {
  return normalizeDraft({
    id: arrangement.id,
    cohortKey: arrangement.cohortKey,
    name: arrangement.name,
    examDate: arrangement.examDate,
    mode: arrangement.mode,
    subjectSetupMode: arrangement.subjectSetupMode,
    subjects: structuredClone(arrangement.subjects),
    selectionSubjects: structuredClone(arrangement.selectionSubjects || {}),
    separateSubjects: structuredClone(arrangement.separateSubjects || []),
    sameSeatSubjectGroups: arrangement.sameSeatSubjectGroups === undefined ? undefined : structuredClone(arrangement.sameSeatSubjectGroups),
    simultaneousSubjectGroups: structuredClone(arrangement.simultaneousSubjectGroups || []),
    seatOrder: arrangement.seatOrder,
    rooms: structuredClone(arrangement.rooms),
    groupRoomIds: structuredClone(arrangement.groupRoomIds || {}),
    groupRoomCapacities: structuredClone(arrangement.groupRoomCapacities || {}),
    splitRoomIdsBySession: structuredClone(arrangement.splitRoomIdsBySession || {}),
    classRules: structuredClone(arrangement.classRules),
    studentSubjects: structuredClone(arrangement.studentSubjects),
    specialStudentRoomRules: structuredClone(arrangement.specialStudentRoomRules || []),
  }, context);
}

function CheckboxPill({ checked, label, onClick, disabled = false }: {
  checked: boolean;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={checked}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        checked
          ? "border-gold-300 bg-gold-50 text-gold-800"
          : "border-ink-200 bg-paper text-ink-500 hover:border-ink-300",
      )}
    >
      <span className={cn(
        "flex h-3.5 w-3.5 items-center justify-center rounded border",
        checked ? "border-gold-500 bg-gold-500 text-white" : "border-ink-300",
      )}>
        {checked && <Check className="h-2.5 w-2.5" />}
      </span>
      {label}
    </button>
  );
}

function ChoiceCard({ checked, title, description, onClick }: {
  checked: boolean;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onClick}
      className={cn(
        "rounded-lg border p-3 text-left transition-colors",
        checked ? "border-gold-400 bg-gold-50" : "border-ink-200 bg-paper hover:border-ink-300",
      )}
    >
      <div className="flex items-center gap-2 text-sm font-medium text-ink-900">
        <span className={cn("flex h-4 w-4 items-center justify-center rounded-full border", checked ? "border-gold-500" : "border-ink-300")}>
          {checked && <span className="h-2 w-2 rounded-full bg-gold-500" />}
        </span>
        {title}
      </div>
      <div className="mt-1 pl-6 text-xs text-ink-500">{description}</div>
    </button>
  );
}


function ExamGroupCapacityFloatingPanel({
  draft,
  groups,
}: {
  draft: ExamArrangementInput;
  groups: ExamGroupSummary[];
}) {
  const [position, setPosition] = useState({ x: 16, y: 96 });
  const [collapsed, setCollapsed] = useState(false);
  const dragOffsetRef = useRef<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const width = 336;
    setPosition({
      x: Math.max(16, window.innerWidth - width - 24),
      y: 96,
    });
  }, []);

  const clampPosition = (x: number, y: number) => ({
    x: Math.max(8, Math.min(x, Math.max(8, window.innerWidth - 344))),
    y: Math.max(8, Math.min(y, Math.max(8, window.innerHeight - 160))),
  });

  return (
    <aside
      role="dialog"
      aria-label="考试组合人数与位置"
      className="fixed z-40 w-[336px] max-w-[calc(100vw-16px)] rounded-xl border border-ink-200 bg-paper/95 shadow-xl backdrop-blur"
      style={{ left: position.x, top: position.y }}
    >
      <div
        aria-label="拖动考试组合概览"
        className="flex touch-none cursor-move select-none items-center justify-between gap-3 border-b border-ink-100 px-3 py-2.5"
        onPointerDown={(event) => {
          dragOffsetRef.current = {
            x: event.clientX - position.x,
            y: event.clientY - position.y,
          };
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }}
        onPointerMove={(event) => {
          const offset = dragOffsetRef.current;
          if (!offset) return;
          setPosition(clampPosition(event.clientX - offset.x, event.clientY - offset.y));
        }}
        onPointerUp={(event) => {
          dragOffsetRef.current = null;
          event.currentTarget.releasePointerCapture?.(event.pointerId);
        }}
        onPointerCancel={() => {
          dragOffsetRef.current = null;
        }}
      >
        <div>
          <div className="text-sm font-medium text-ink-900">考试组合人数与位置</div>
          <div className="text-[11px] text-ink-400">拖动此处可移动；座位数随考场设置实时更新</div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label={collapsed ? "展开考试组合人数与位置" : "折叠考试组合人数与位置"}
            aria-expanded={!collapsed}
            aria-controls="exam-group-capacity-panel-content"
            className="rounded-md p-1 text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-700"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => setCollapsed((value) => !value)}
          >
            {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
          <Move className="h-4 w-4 text-ink-400" />
        </div>
      </div>
      {!collapsed && (
        <div id="exam-group-capacity-panel-content" className="max-h-[min(55vh,420px)] space-y-2 overflow-y-auto p-3">
          {groups.map((group) => {
            const positions = groupRoomCapacityTotal(draft, group);
            const delta = positions - group.studentCount;
            return (
              <div key={group.key} className="rounded-lg border border-ink-100 bg-ink-50/70 px-2.5 py-2">
                <div className="truncate text-xs font-medium text-ink-800" title={group.subjectLabel.split(" / ").join("、")}>
                  {group.subjectLabel.split(" / ").join("、")}
                </div>
                <div className="mt-1 text-xs text-ink-500">
                  本组合需要 {group.studentCount} 个座位，当前已安排 {positions} 个座位
                </div>
                <div
                  className={cn("mt-1 text-[11px]", delta < 0 ? "text-red-600" : "text-ink-500")}
                  aria-live="polite"
                >
                  {delta < 0
                    ? `当前还缺 ${Math.abs(delta)} 个位置`
                    : delta > 0
                      ? `当前多 ${delta} 个位置`
                      : "当前位置数刚好"}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}

function ClassSwitchTabs({
  classes,
  activeClassId,
  onChange,
  ariaLabel,
}: {
  classes: ExamArrangementContext["classes"];
  activeClassId: string;
  onChange: (classId: string) => void;
  ariaLabel: string;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="tablist" aria-label={ariaLabel}>
      {classes.map((classItem) => {
        const active = classItem.id === activeClassId;
        return (
          <button
            key={classItem.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(classItem.id)}
            className={cn(
              "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
              active
                ? "border-gold-300 bg-gold-50 text-gold-800"
                : "border-ink-200 bg-paper text-ink-500 hover:border-ink-300 hover:text-ink-700",
            )}
          >
            {classItem.name}
          </button>
        );
      })}
    </div>
  );
}

function PreviewSwitchTabs({
  items,
  activeId,
  onChange,
  ariaLabel,
}: {
  items: Array<{ id: string; label: string; detail?: string }>;
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel: string;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="tablist" aria-label={ariaLabel}>
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-label={item.label}
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              "rounded-md border px-3 py-1.5 text-left transition-colors",
              active
                ? "border-gold-300 bg-gold-50 text-gold-800"
                : "border-ink-200 bg-paper text-ink-500 hover:border-ink-300 hover:text-ink-700",
            )}
          >
            <span className="block text-sm font-medium">{item.label}</span>
            {item.detail && (
              <span className={cn("mt-0.5 block text-[11px]", active ? "text-gold-700" : "text-ink-400")}>{item.detail}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default function ExamRoomArrangementPage({ embedded = false }: { embedded?: boolean }) {
  const { teacher, getCurrentAffiliation } = useAuthStore();
  const affiliation = getCurrentAffiliation();
  const schoolId = affiliation?.schoolId || null;
  const isAdmin = Boolean(teacher && isSchoolExamAdmin(teacher, affiliation));
  const [cohorts, setCohorts] = useState<GradeCohort[]>([]);
  const [cohortKey, setCohortKey] = useState("");
  const [context, setContext] = useState<ExamArrangementContext | null>(null);
  const [arrangements, setArrangements] = useState<ExamArrangement[]>([]);
  const [recycleBin, setRecycleBin] = useState<ExamArrangement[]>([]);
  const [selectedArrangementId, setSelectedArrangementId] = useState("");
  const [draft, setDraft] = useState<ExamArrangementInput | null>(null);
  const [view, setView] = useState<ViewMode>("settings");
  const [previewMode, setPreviewMode] = useState<PreviewMode>("class");
  const [selectedClassIds, setSelectedClassIds] = useState<Set<string>>(new Set());
  const [selectedRoomIds, setSelectedRoomIds] = useState<Set<string>>(new Set());
  const [previewClassId, setPreviewClassId] = useState("");
  const [previewRoomId, setPreviewRoomId] = useState("");
  const [showDeskStudentNo, setShowDeskStudentNo] = useState(true);
  const [showDeskAdmissionNo, setShowDeskAdmissionNo] = useState(true);
  const [startEachDeskRoomOnNewPage, setStartEachDeskRoomOnNewPage] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [studentKeyword, setStudentKeyword] = useState("");
  const [fixedRoomClassId, setFixedRoomClassId] = useState("");
  const [studentSettingsClassId, setStudentSettingsClassId] = useState("");
  const [bulkCapacity, setBulkCapacity] = useState(30);
  const [newPlanOpen, setNewPlanOpen] = useState(false);
  const [classPdfOverflow, setClassPdfOverflow] = useState<string[]>([]);
  const [classPdfLayoutChoices, setClassPdfLayoutChoices] = useState<Record<string, "compress" | "split">>({});
  const [checkingClassPdf, setCheckingClassPdf] = useState(false);
  const [newPlanName, setNewPlanName] = useState("");
  const classPrintRef = useRef<HTMLDivElement>(null);
  const deskPrintRef = useRef<HTMLDivElement>(null);
  const deskMeasureRef = useRef<HTMLDivElement>(null);
  const examGroupRoomSectionRef = useRef<HTMLDivElement>(null);
  const [examGroupRoomSectionVisible, setExamGroupRoomSectionVisible] = useState(false);
  const [deskRowMeasurement, setDeskRowMeasurement] = useState<{ signature: string; heights: DeskRowHeights } | null>(null);

  const selectedArrangement = arrangements.find((item) => item.id === selectedArrangementId) || null;
  const canEditSelected = Boolean(
    !selectedArrangement || (teacher && canModifyExamRecord(teacher, selectedArrangement.teacherId, affiliation)),
  );
  const assignments = useMemo(() => (
    selectedArrangement && selectedArrangement.id === draft?.id
      ? selectedArrangement.assignments
      : []
  ), [draft?.id, selectedArrangement]);
  const deskLabels = useMemo(() => groupDeskLabels(assignments), [assignments]);
  const deskRoomGroups = useMemo(() => groupDeskLabelsByRoom(assignments), [assignments]);
  const selectedDeskLabels = useMemo(
    () => deskLabels.filter((label) => selectedRoomIds.has(label.roomId)),
    [deskLabels, selectedRoomIds],
  );
  const selectedDeskRoomGroups = useMemo(
    () => deskRoomGroups.filter((group) => selectedRoomIds.has(group.roomId)),
    [deskRoomGroups, selectedRoomIds],
  );
  const deskLabelRows = useMemo(
    () => buildDeskLabelRows(selectedDeskRoomGroups.flatMap((group) => group.labels)),
    [selectedDeskRoomGroups],
  );
  const deskMeasurementSignature = useMemo(() => [
    showDeskStudentNo ? "student-no" : "no-student-no",
    showDeskAdmissionNo ? "admission-no" : "no-admission-no",
    selectedArrangement?.id || "",
    selectedArrangement?.name || "",
    selectedArrangement?.examDate || "",
    ...deskLabelRows.map((row) => `${row.key}:${row.labels.map((label) => `${label.key}:${label.assignments.map((assignment) => `${assignment.id}:${assignment.studentName}:${assignment.className}:${assignment.subjectLabel}:${assignment.studentNo}:${assignment.admissionNo}`).join(";")}`).join(",")}`),
  ].join("|"), [deskLabelRows, selectedArrangement, showDeskAdmissionNo, showDeskStudentNo]);
  const deskPrintLayout = useMemo(() => paginateDeskLabels(
    deskLabelRows,
    deskRowMeasurement?.signature === deskMeasurementSignature ? deskRowMeasurement.heights : undefined,
    startEachDeskRoomOnNewPage,
  ), [deskLabelRows, deskMeasurementSignature, deskRowMeasurement, startEachDeskRoomOnNewPage]);

  useLayoutEffect(() => {
    const host = deskMeasureRef.current;
    if (!host || deskLabelRows.length === 0 || previewMode !== "desk") return;

    let cancelled = false;
    let frame = 0;
    const measure = () => {
      if (cancelled) return;
      const hostWidth = host.getBoundingClientRect().width;
      if (hostWidth <= 0) return;
      const contentWidthMm = 260 - DESK_LABEL_PAGE_MARGIN_MM * 2;
      const mmPerPx = contentWidthMm / hostWidth;
      const measureSpacing = (spacing: DeskLabelSpacing) => {
        const rowElements = [...host.querySelectorAll<HTMLElement>(`[data-desk-measure-row][data-spacing="${spacing}"]`)];
        if (rowElements.length !== deskLabelRows.length) return null;
        const heights = rowElements.map((row) => Math.round(row.getBoundingClientRect().height * mmPerPx * 100) / 100);
        return heights.every((height) => height > 0) ? heights : null;
      };
      const regular = measureSpacing("regular");
      const condensed = measureSpacing("condensed");
      if (!regular || !condensed) return;
      const heights = { regular, condensed };
      setDeskRowMeasurement((current) => {
        if (current?.signature === deskMeasurementSignature
          && (Object.keys(heights) as DeskLabelSpacing[]).every((spacing) => (
            current.heights[spacing].length === heights[spacing].length
            && current.heights[spacing].every((height, index) => Math.abs(height - heights[spacing][index]) < 0.05)
          ))) {
          return current;
        }
        return { signature: deskMeasurementSignature, heights };
      });
    };

    measure();
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) frame = window.requestAnimationFrame(measure);
      });
    }
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    resizeObserver?.observe(host);
    return () => {
      cancelled = true;
      if (frame) window.cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
    };
  }, [deskLabelRows, deskMeasurementSignature, previewMode]);
  const examGroups = useMemo(() => (
    draft && context ? summarizeExamGroups(draft, context) : []
  ), [context, draft]);
  const examSessions = useMemo(() => {
    const sessions = new Map<string, ExamGroupSummary[]>();
    for (const group of examGroups) {
      const groups = sessions.get(group.sessionKey) || [];
      groups.push(group);
      sessions.set(group.sessionKey, groups);
    }
    return [...sessions.entries()].map(([key, groups]) => ({ key, groups }));
  }, [examGroups]);

  useEffect(() => {
    const section = examGroupRoomSectionRef.current;
    if (!section || view !== "settings" || examGroups.length === 0) {
      setExamGroupRoomSectionVisible(false);
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      setExamGroupRoomSectionVisible(true);
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      setExamGroupRoomSectionVisible(Boolean(entry?.isIntersecting));
    }, {
      rootMargin: "-72px 0px -15% 0px",
      threshold: 0,
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, [examGroups.length, view]);

  const totalRoomCapacity = useMemo(() => draft ? roomCapacityTotal(draft.rooms) : 0, [draft]);
  const activeFixedRoomClassId = context?.classes.some((classItem) => classItem.id === fixedRoomClassId)
    ? fixedRoomClassId
    : context?.classes[0]?.id || "";
  const activeFixedRoomClass = context?.classes.find((classItem) => classItem.id === activeFixedRoomClassId) || null;
  const activeFixedRoomClassRule = draft?.classRules.find((rule) => rule.classId === activeFixedRoomClassId) || null;
  const activeStudentSettingsClassId = context?.classes.some((classItem) => classItem.id === studentSettingsClassId)
    ? studentSettingsClassId
    : context?.classes[0]?.id || "";
  const activeStudentSettingsClass = context?.classes.find((classItem) => classItem.id === activeStudentSettingsClassId) || null;
  const activeStudentSettingsClassRule = draft?.classRules.find((rule) => rule.classId === activeStudentSettingsClassId) || null;
  const activeClassMajoritySubjects = useMemo(() => (
    context && draft && activeStudentSettingsClass
      ? mostCommonClassSubjects(
        activeStudentSettingsClass.id,
        context,
        draft.studentSubjects,
        activeStudentSettingsClassRule?.defaultSubjects || draft.subjects,
      )
      : []
  ), [activeStudentSettingsClass, activeStudentSettingsClassRule, context, draft]);

  useEffect(() => {
    if (!schoolId) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    examArrangementService.listCohorts(schoolId)
      .then((next) => {
        if (!active) return;
        setCohorts(next);
        setCohortKey((current) => next.some((item) => item.key === current)
          ? current
          : next.find((item) => item.studentCount > 0)?.key || next[0]?.key || "");
      })
      .catch((error) => toast.error("加载年级失败", error instanceof Error ? error.message : undefined))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [isAdmin, schoolId]);

  const loadCohort = useCallback(async (key: string, preferredId?: string) => {
    if (!schoolId || !key) return;
    setLoading(true);
    try {
      const [nextContext, nextArrangements] = await Promise.all([
        examArrangementService.getContext(schoolId, key),
        examArrangementService.listArrangements(schoolId, key),
      ]);
      setContext(nextContext);
      setArrangements(nextArrangements);
      if (isAdmin) {
        const deleted = await examArrangementService.listArrangementRecycleBin(schoolId);
        setRecycleBin(deleted.filter((item) => item.cohortKey === key));
      } else {
        setRecycleBin([]);
      }
      const selected = preferredId ? nextArrangements.find((item) => item.id === preferredId) || null : null;
      if (selected) {
        setSelectedArrangementId(selected.id);
        setDraft(cloneDraft(selected, nextContext));
        setView("result");
      } else {
        setSelectedArrangementId("");
        setDraft(createDefaultDraft(nextContext));
        setView("settings");
      }
    } catch (error) {
      toast.error("加载考场安排失败", error instanceof Error ? error.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, schoolId]);

  useEffect(() => {
    void loadCohort(cohortKey);
  }, [cohortKey, loadCohort]);

  const updateDraft = (updater: (current: ExamArrangementInput) => ExamArrangementInput) => {
    setDraft((current) => current && context ? normalizeDraft(updater(current), context) : current);
  };

  const handleNew = () => {
    if (!context) return;
    setNewPlanName(createDefaultDraft(context).name);
    setNewPlanOpen(true);
  };

  const createNewPlan = () => {
    if (!context) return;
    const name = newPlanName.trim();
    if (!name) return;
    setSelectedArrangementId("");
    setDraft({ ...createDefaultDraft(context), name });
    setView("settings");
    setNewPlanOpen(false);
  };

  const handleSelectArrangement = (id: string) => {
    if (id === "new") {
      handleNew();
      return;
    }
    if (!context) return;
    const arrangement = arrangements.find((item) => item.id === id);
    if (!arrangement) return;
    setSelectedArrangementId(id);
    setDraft(cloneDraft(arrangement, context));
    setView("result");
  };

  const handleReuse = () => {
    if (!selectedArrangement || !context) return;
    const next = cloneDraft(selectedArrangement, context);
    delete next.id;
    next.name = `${selectedArrangement.name}（复用）`;
    setSelectedArrangementId("");
    setDraft(next);
    setView("settings");
    toast.success("已复用考场安排", "修改考试名称和时间后即可重新生成");
  };

  const handleSave = async () => {
    if (!draft || !context || !schoolId || !teacher) return;
    if (selectedArrangement && !canEditSelected) {
      toast.error("当前考场安排为只读", "仅创建者或学校管理员可以修改。");
      return;
    }
    const preparedDraft = normalizeDraft({
      ...draft,
      mode: (draft.sameSeatSubjectGroups || []).length === draft.subjects.length ? "subject" : "combination",
    }, context);
    setSaving(true);
    try {
      const saved = await examArrangementService.saveArrangement(schoolId, teacher.id, preparedDraft);
      setArrangements((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
      setSelectedArrangementId(saved.id);
      setDraft(cloneDraft(saved, context));
      setView("result");
      toast.success("考场安排已生成", `共安排 ${saved.assignments.length} 个考试座位，生成 ${groupDeskLabels(saved.assignments).length} 张桌贴`);
    } catch (error) {
      toast.error("生成考场安排失败", error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedArrangement || !canEditSelected || !window.confirm(`确定将「${selectedArrangement.name}」移入回收站吗？`)) return;
    try {
      await examArrangementService.deleteArrangement(selectedArrangement.id);
      toast.success("考场安排已移入回收站");
      await loadCohort(cohortKey);
    } catch (error) {
      toast.error("删除失败", error instanceof Error ? error.message : undefined);
    }
  };

  const handleRestore = async (arrangementId: string) => {
    if (!isAdmin) return;
    try {
      const restored = await examArrangementService.restoreArrangement(arrangementId);
      toast.success("考场安排已恢复");
      await loadCohort(restored.cohortKey, restored.id);
    } catch (error) {
      toast.error("恢复失败", error instanceof Error ? error.message : undefined);
    }
  };

  const setSubjectSetupMode = (mode: ExamSubjectSetupMode) => {
    if (!context) return;
    updateDraft((current) => {
      const enabledSubjects = mode === "all"
        ? current.subjects
        : current.subjects.filter((subject) => !OPTIONAL_ALL_SUBJECTS.includes(subject));
      const selectionSubjects = mode === "all"
        ? current.selectionSubjects
        : Object.fromEntries(subjectSelectionNames(context).map((selectionName) => [
          selectionName,
          subjectsForSetupMode(mode, selectionName, enabledSubjects),
        ]));
      const studentSubjects = context.students.map((student) => {
        const existing = current.studentSubjects.find((item) => item.studentId === student.id);
        const subjects = mode === "all"
          ? enabledSubjects
          : student.subjectSelection
            ? selectionSubjects?.[student.subjectSelection] || enabledSubjects
            : enabledSubjects;
        return { studentId: student.id, subjects: [...subjects], absent: Boolean(existing?.absent) };
      });
      return {
        ...current,
        subjectSetupMode: mode,
        subjects: enabledSubjects,
        selectionSubjects,
        classRules: current.classRules.map((rule) => ({
          ...rule,
          defaultSubjects: mostCommonClassSubjects(rule.classId, context, studentSubjects, enabledSubjects),
        })),
        studentSubjects,
      };
    });
  };

  const toggleSubject = (subject: string) => {
    updateDraft((current) => {
      const enabled = current.subjects.includes(subject);
      const subjects = enabled
        ? current.subjects.filter((item) => item !== subject)
        : uniqueSubjects([...current.subjects, subject]);
      return {
        ...current,
        subjects,
        separateSubjects: current.separateSubjects?.filter((item) => item !== subject),
        sameSeatSubjectGroups: current.sameSeatSubjectGroups?.map((group) => group.filter((item) => item !== subject)),
        simultaneousSubjectGroups: current.simultaneousSubjectGroups?.map((group) => group.filter((item) => item !== subject)),
        selectionSubjects: Object.fromEntries(Object.entries(current.selectionSubjects || {}).map(([name, items]) => [
          name,
          enabled ? items.filter((item) => item !== subject) : items,
        ])),
        classRules: current.classRules.map((rule) => ({
          ...rule,
          defaultSubjects: enabled
            ? rule.defaultSubjects.filter((item) => item !== subject)
            : current.subjectSetupMode === "all"
              ? uniqueSubjects([...rule.defaultSubjects, subject])
              : rule.defaultSubjects,
        })),
        studentSubjects: current.studentSubjects.map((selection) => ({
          ...selection,
          subjects: enabled
            ? selection.subjects.filter((item) => item !== subject)
            : current.subjectSetupMode === "all"
              ? uniqueSubjects([...selection.subjects, subject])
              : selection.subjects,
        })),
      };
    });
  };

  const toggleSelectionSubject = (selectionName: string, subject: string) => {
    if (!context) return;
    updateDraft((current) => {
      const currentSubjects = current.selectionSubjects?.[selectionName] || [];
      const enabled = currentSubjects.includes(subject);
      const nextSubjects = enabled
        ? currentSubjects.filter((item) => item !== subject)
        : uniqueSubjects([...currentSubjects, subject]);
      const matchingStudentIds = new Set(context.students
        .filter((student) => student.subjectSelection === selectionName)
        .map((student) => student.id));
      return {
        ...current,
        selectionSubjects: { ...current.selectionSubjects, [selectionName]: nextSubjects },
        studentSubjects: current.studentSubjects.map((selection) => matchingStudentIds.has(selection.studentId)
          ? { ...selection, subjects: [...nextSubjects] }
          : selection),
      };
    });
  };

  const addSameSeatSubjectGroup = () => {
    updateDraft((current) => ({
      ...current,
      sameSeatSubjectGroups: [...(current.sameSeatSubjectGroups || []), []],
    }));
  };

  const moveSubjectToSameSeatGroup = (groupIndex: number, subject: string) => {
    updateDraft((current) => ({
      ...current,
      sameSeatSubjectGroups: (current.sameSeatSubjectGroups || []).map((group, index) => (
        index === groupIndex
          ? uniqueSubjects([...group, subject])
          : group.filter((item) => item !== subject)
      )),
    }));
  };

  const removeSameSeatSubjectGroup = (groupIndex: number) => {
    updateDraft((current) => {
      const groups = current.sameSeatSubjectGroups || [];
      if (groups.length < 2) return current;
      const destination = groupIndex === 0 ? 1 : 0;
      return {
        ...current,
        sameSeatSubjectGroups: groups
          .map((group, index) => index === destination
            ? uniqueSubjects([...group, ...groups[groupIndex]])
            : group)
          .filter((_, index) => index !== groupIndex),
      };
    });
  };

  const addSimultaneousSubjectGroup = () => {
    updateDraft((current) => ({
      ...current,
      simultaneousSubjectGroups: [...(current.simultaneousSubjectGroups || []), []],
    }));
  };

  const removeSimultaneousSubjectGroup = (groupIndex: number) => {
    updateDraft((current) => ({
      ...current,
      simultaneousSubjectGroups: (current.simultaneousSubjectGroups || []).filter((_, index) => index !== groupIndex),
    }));
  };

  const toggleSimultaneousSubject = (groupIndex: number, subject: string) => {
    updateDraft((current) => {
      const groups = current.simultaneousSubjectGroups || [];
      const group = groups[groupIndex] || [];
      const nextGroup = group.includes(subject)
        ? group.filter((item) => item !== subject)
        : uniqueSubjects([...group, subject]);
      return {
        ...current,
        simultaneousSubjectGroups: groups.map((items, index) => index === groupIndex ? nextGroup : items),
      };
    });
  };

  const addRoom = () => {
    updateDraft((current) => {
      const index = current.rooms.length + 1;
      const roomId = `room-${Date.now()}`;
      return {
        ...current,
        rooms: [...current.rooms, {
          id: roomId,
          name: `${index}考场`,
          number: `${index}考场`,
          location: "待填写",
          capacity: 30,
        }],
        groupRoomIds: Object.fromEntries(Object.entries(current.groupRoomIds || {}).map(([key, roomIds]) => [
          key,
          [...new Set([...roomIds, roomId])],
        ])),
      };
    });
  };

  const removeRoom = (roomId: string) => {
    updateDraft((current) => current.rooms.length <= 1
      ? current
      : { ...current, rooms: current.rooms.filter((room) => room.id !== roomId) });
  };

  const applyBulkCapacity = () => {
    const capacity = Math.floor(Number(bulkCapacity));
    if (!Number.isFinite(capacity) || capacity < 1 || capacity > 1000) {
      toast.error("考场容量应为 1 至 1000 人");
      return;
    }
    updateDraft((current) => ({
      ...current,
      rooms: current.rooms.map((room) => ({ ...room, capacity })),
    }));
    toast.success("已批量修改考场容量", `全部考场均设为 ${capacity} 人`);
  };

  const toggleGroupRoom = (groupKey: string, roomId: string) => {
    updateDraft((current) => {
      const selected = current.groupRoomIds?.[groupKey] || [];
      if (selected.includes(roomId) && selected.length === 1) {
        toast.error("每个考试组合至少需要一个考场");
        return current;
      }
      return {
        ...current,
        groupRoomIds: {
          ...current.groupRoomIds,
          [groupKey]: selected.includes(roomId)
            ? selected.filter((item) => item !== roomId)
            : [...selected, roomId],
        },
      };
    });
  };

  const setGroupRoomCapacity = (groupKey: string, roomId: string, rawCapacity: number) => {
    const capacity = Math.floor(Number(rawCapacity));
    updateDraft((current) => {
      const room = current.rooms.find((item) => item.id === roomId);
      if (!room || !Number.isFinite(capacity) || capacity < 1 || capacity > room.capacity) {
        toast.error("布置人数超出范围", room ? `请输入 1 至 ${room.capacity} 人` : undefined);
        return current;
      }
      return {
        ...current,
        groupRoomCapacities: {
          ...current.groupRoomCapacities,
          [groupKey]: {
            ...current.groupRoomCapacities?.[groupKey],
            [roomId]: capacity,
          },
        },
      };
    });
  };

  const resetGroupRooms = (group: ExamGroupSummary) => {
    updateDraft((current) => {
      const groupRoomCapacities = { ...(current.groupRoomCapacities || {}) };
      delete groupRoomCapacities[group.key];
      return {
        ...current,
        groupRoomCapacities,
        groupRoomIds: {
          ...current.groupRoomIds,
          [group.key]: defaultRoomIdsForGroup(group, current.rooms),
        },
      };
    });
  };

  const toggleClassSubject = (classId: string, subject: string) => {
    if (!context) return;
    const classStudentIds = new Set(context.students.filter((student) => student.classId === classId).map((student) => student.id));
    updateDraft((current) => {
      const rule = current.classRules.find((item) => item.classId === classId);
      const enabled = rule?.defaultSubjects.includes(subject) ?? current.subjects.includes(subject);
      const nextSubjects = enabled
        ? (rule?.defaultSubjects || current.subjects).filter((item) => item !== subject)
        : uniqueSubjects([...(rule?.defaultSubjects || []), subject]);
      return {
        ...current,
        classRules: current.classRules.map((item) => item.classId === classId ? { ...item, defaultSubjects: nextSubjects } : item),
        studentSubjects: current.studentSubjects.map((selection) => classStudentIds.has(selection.studentId)
          ? { ...selection, subjects: [...nextSubjects] }
          : selection),
      };
    });
  };

  const setClassSubjectRoom = (classId: string, subject: string, roomId: string, selected: boolean) => {
    if (!context) return;
    updateDraft((current) => {
      const affectedGroupKeys = selected
        ? summarizeExamGroups(current, context)
          .filter((group) => group.classIds.includes(classId) && group.subjectLabel.split(" / ").includes(subject))
          .map((group) => group.key)
        : [];
      return {
        ...current,
        classRules: current.classRules.map((rule) => {
          if (rule.classId !== classId) return rule;
          const previous = fixedRoomIdsForSubject(rule, subject);
          const next = selected
            ? [...new Set([...previous, roomId])]
            : previous.filter((id) => id !== roomId);
          return {
            ...rule,
            fixedSubjectRoomIds: {
              ...Object.fromEntries(Object.entries(rule.fixedSubjectRoomIds || {}).filter(([key]) => key !== subject)),
              ...(next.length > 0 ? { [subject]: next } : {}),
            },
          };
        }),
        groupRoomIds: selected
          ? Object.fromEntries(Object.entries(current.groupRoomIds || {}).map(([groupKey, roomIds]) => [
            groupKey,
            affectedGroupKeys.includes(groupKey) ? [...new Set([...roomIds, roomId])] : roomIds,
          ]))
          : current.groupRoomIds,
      };
    });
  };

  const updateSpecialStudentRoomRule = (index: number, changes: Partial<ExamSpecialStudentRoomRule>) => {
    updateDraft((current) => ({
      ...current,
      specialStudentRoomRules: (current.specialStudentRoomRules || []).map((rule, position) => (
        position === index ? { ...rule, ...changes } : rule
      )),
    }));
  };

  const addSpecialStudentRoomRule = () => {
    updateDraft((current) => ({
      ...current,
      specialStudentRoomRules: [
        ...(current.specialStudentRoomRules || []),
        { classId: context?.classes[0]?.id || "", studentId: "", subjects: [], roomId: "" },
      ],
    }));
  };

  const removeSpecialStudentRoomRule = (index: number) => {
    updateDraft((current) => ({
      ...current,
      specialStudentRoomRules: (current.specialStudentRoomRules || []).filter((_, position) => position !== index),
    }));
  };

  const toggleStudentSubject = (studentId: string, subject: string) => {
    updateDraft((current) => ({
      ...current,
      studentSubjects: current.studentSubjects.map((selection) => selection.studentId === studentId
        ? {
          ...selection,
          subjects: selection.subjects.includes(subject)
            ? selection.subjects.filter((item) => item !== subject)
            : uniqueSubjects([...selection.subjects, subject]),
        }
        : selection),
    }));
  };

  const setStudentSeatPreference = (studentId: string, seatPreference: ExamStudentSeatPreference | undefined) => {
    updateDraft((current) => ({
      ...current,
      studentSubjects: current.studentSubjects.map((selection) => selection.studentId === studentId
        ? { ...selection, seatPreference }
        : selection),
    }));
  };

  const toggleStudentAbsent = (studentId: string) => {
    updateDraft((current) => ({
      ...current,
      studentSubjects: current.studentSubjects.map((selection) => selection.studentId === studentId
        ? { ...selection, absent: !selection.absent }
        : selection),
    }));
  };

  const filteredStudents = useMemo(() => {
    if (!context) return [];
    const keyword = studentKeyword.trim().toLowerCase();
    return context.students.filter((student) => {
      if (student.classId !== activeStudentSettingsClassId) return false;
      return !keyword || student.name.toLowerCase().includes(keyword) || student.studentNo.toLowerCase().includes(keyword);
    });
  }, [activeStudentSettingsClassId, context, studentKeyword]);

  const classAssignmentGroups = useMemo(() => {
    if (!context) return [];
    return context.classes.map((classItem) => ({
      classItem,
      students: groupStudentArrangements(assignments.filter((item) => item.classId === classItem.id)),
    })).filter((group) => group.students.length > 0);
  }, [assignments, context]);
  const selectedClassAssignmentGroups = useMemo(
    () => classAssignmentGroups.filter(({ classItem }) => selectedClassIds.has(classItem.id)),
    [classAssignmentGroups, selectedClassIds],
  );
  const activeClassAssignmentGroup = classAssignmentGroups.find(({ classItem }) => classItem.id === previewClassId)
    || classAssignmentGroups[0]
    || null;
  const activeDeskRoomGroup = deskRoomGroups.find((group) => group.roomId === previewRoomId)
    || deskRoomGroups[0]
    || null;

  useEffect(() => {
    if (view !== "result") return;
    setPreviewMode("class");
    setSelectedClassIds(new Set(classAssignmentGroups.map(({ classItem }) => classItem.id)));
    setSelectedRoomIds(new Set(deskRoomGroups.map((group) => group.roomId)));
    setPreviewClassId(classAssignmentGroups[0]?.classItem.id || "");
    setPreviewRoomId(deskRoomGroups[0]?.roomId || "");
  }, [classAssignmentGroups, deskRoomGroups, selectedArrangementId, view]);

  const toggleClassSelection = (classId: string) => {
    setSelectedClassIds((current) => {
      const next = new Set(current);
      if (next.has(classId)) next.delete(classId);
      else next.add(classId);
      return next;
    });
  };

  const toggleRoomSelection = (roomId: string) => {
    setSelectedRoomIds((current) => {
      const next = new Set(current);
      if (next.has(roomId)) next.delete(roomId);
      else next.add(roomId);
      return next;
    });
  };

  const downloadSelectedClasses = async () => {
    if (!selectedArrangement || !teacher) return;
    try {
      await quotaService.consumeExamUsage(teacher.id, "examRoom");
      await downloadClassArrangements(
        selectedArrangement,
        classAssignmentGroups
          .filter(({ classItem }) => selectedClassIds.has(classItem.id))
          .map(({ classItem }) => ({ id: classItem.id, name: classItem.name })),
      );
    } catch (error) {
      toast.error("下载班级安排失败", error instanceof Error ? error.message : undefined);
    }
  };

  const downloadSelectedLabels = async () => {
    if (!selectedArrangement || !teacher) return;
    try {
      await quotaService.consumeExamUsage(teacher.id, "examRoom");
      await downloadDeskLabels(selectedArrangement, selectedRoomIds, {
        showStudentNo: showDeskStudentNo,
        showAdmissionNo: showDeskAdmissionNo,
      });
    } catch (error) {
      toast.error("下载桌贴失败", error instanceof Error ? error.message : undefined);
    }
  };

  const promptClassPdfDownload = async () => {
    if (!classPrintRef.current) return;
    setCheckingClassPdf(true);
    try {
      const { inspectClassExamPdfOverflow } = await import("@/lib/exam-vector-pdf");
      const pages = [...classPrintRef.current.querySelectorAll<HTMLElement>(".exam-class-arrangement-page")];
      const overflowingIds = await inspectClassExamPdfOverflow(pages);
      if (overflowingIds.length) {
        setClassPdfLayoutChoices(Object.fromEntries(overflowingIds.map((id) => [id, "split"])));
        setClassPdfOverflow(overflowingIds);
      }
      else await downloadSelectedClassPdf("compress");
    } catch (error) {
      toast.error("检查班级排版失败", error instanceof Error ? error.message : undefined);
    } finally {
      setCheckingClassPdf(false);
    }
  };

  const downloadSelectedClassPdf = async (layout: "compress" | "split" | Record<string, "compress" | "split">) => {
    if (!selectedArrangement || !classPrintRef.current || !teacher) return;
    try {
      await quotaService.consumeExamUsage(teacher.id, "examRoom");
      const pages = [...classPrintRef.current.querySelectorAll<HTMLElement>(".exam-class-arrangement-page")];
      await downloadExamPreviewPdf(
        pages,
        `${selectedArrangement.name}_${selectedClassIds.size}个班级_考场安排`,
        "A4",
        layout,
      );
    } catch (error) {
      toast.error("下载班级安排 PDF 失败", error instanceof Error ? error.message : undefined);
    }
  };

  const downloadSelectedDeskPdf = async () => {
    if (!selectedArrangement || !deskPrintRef.current || !teacher) return;
    try {
      await quotaService.consumeExamUsage(teacher.id, "examRoom");
      const pages = [...deskPrintRef.current.querySelectorAll<HTMLElement>(".exam-desk-label-page")];
      await downloadExamPreviewPdf(
        pages,
        `${selectedArrangement.name}_${selectedRoomIds.size}个考场_桌贴`,
        "8K",
      );
    } catch (error) {
      toast.error("下载桌贴 PDF 失败", error instanceof Error ? error.message : undefined);
    }
  };

  const pageActions = draft ? (
    <Button variant="outline" onClick={handleNew}><RotateCcw className="h-4 w-4" />新建方案</Button>
  ) : undefined;

  return (
    <div>
      {embedded ? (
        pageActions && <div className="no-print mb-5 flex flex-wrap justify-end gap-2">{pageActions}</div>
      ) : (
        <div className="no-print">
          <PageHeader
            title="考场布置"
            description="新建或复用考试方案，配置科目、考场、弃考学生和座位规则，再按班级预览与下载"
            icon={<LayoutGrid className="h-5 w-5" />}
            action={pageActions}
          />
          <StudentSectionTabs />
        </div>
      )}

      {!schoolId ? (
        <Card className="no-print"><EmptyState icon={<Users className="h-8 w-8" />} title="个人身份暂不支持考场布置" description="请切换到已认证学校身份后使用。" /></Card>
      ) : loading ? (
        <div className="flex justify-center py-24"><Spinner size={32} /></div>
      ) : !draft || !context ? (
        <Card className="no-print"><EmptyState icon={<Users className="h-8 w-8" />} title="暂无可安排的年级" description="请先在班级管理中建立班级和学生档案。" /></Card>
      ) : (
        <>
          <div className="no-print mb-5 grid gap-3 rounded-xl border border-ink-100 bg-paper p-4 shadow-sm lg:grid-cols-2 lg:items-end">
            <Select label="所属年级" value={cohortKey} onChange={(event) => setCohortKey(event.target.value)} options={cohorts.map((item) => ({ value: item.key, label: `${item.label} · ${item.studentCount} 人` }))} />
            <Select
              label="选择考场安排"
              value={selectedArrangementId || "new"}
              onChange={(event) => handleSelectArrangement(event.target.value)}
              options={[
                { value: "new", label: "新建考场安排" },
                ...arrangements.map((item) => ({ value: item.id, label: `${item.name} · ${item.examDate || "日期待定"}` })),
              ]}
            />
          </div>

          {selectedArrangement && (
            <Card className="no-print mb-5 border-gold-200 bg-gold-50/50">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="font-medium text-ink-900">{selectedArrangement.name}</div>
                    <Badge>{selectedArrangement.examDate || "日期待定"}</Badge>
                    <Badge>{selectedArrangement.seatOrder === "previousRank" ? "按上次名次排" : "随机排"}</Badge>
                    {!canEditSelected && <Badge variant="amber">只读</Badge>}
                  </div>
                  <div className="mt-2 text-sm text-ink-600">学生考试科目：{selectedArrangement.subjects.join("、")}</div>
                  <div className="mt-1 text-xs text-ink-500">
                    同座位组合：{resolveSameSeatSubjectGroups(selectedArrangement).map((group) => group.join("、")).join("；")}；弃考 {selectedArrangement.studentSubjects.filter((item) => item.absent).length} 人；{selectedArrangement.rooms.length} 个考场
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="gold" onClick={handleReuse}><Copy className="h-4 w-4" />复用此考场安排</Button>
                </div>
              </div>
            </Card>
          )}

          {view === "settings" ? (
            <div className="no-print space-y-5">
              <Card>
                <div className="grid gap-4 md:grid-cols-3">
                  <Input label="考试名称" value={draft.name} onChange={(event) => updateDraft((current) => ({ ...current, name: event.target.value }))} />
                  <Input label="考试时间" type="date" value={draft.examDate || ""} onChange={(event) => updateDraft((current) => ({ ...current, examDate: event.target.value }))} />
                  <Select
                    label="座位排列规则"
                    value={draft.seatOrder || "random"}
                    onChange={(event) => updateDraft((current) => ({ ...current, seatOrder: event.target.value as ExamSeatOrder }))}
                    options={[
                      { value: "random", label: "随机排" },
                      { value: "previousRank", label: "按上次名次排" },
                    ]}
                  />
                </div>
                {draft.seatOrder === "previousRank" && !context.previousGradeRanks && (
                  <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">该年级暂无历史成绩名次，将按班级和学号稳定排列。</div>
                )}
              </Card>

              <div className="grid gap-5">
                <Card>
                  <div className="font-medium text-ink-900">第一步：选择考试科目</div>
                  <div className="mt-1 text-xs text-ink-500">选择全部学科、高考六门，或学测科目中自己未选修的三门。</div>
                  <div className="mt-4 grid gap-3 md:grid-cols-3" role="radiogroup" aria-label="考试科目配置方式">
                    <ChoiceCard checked={draft.subjectSetupMode === "all"} title="所有学科" description="所有学生默认参加勾选的学科。" onClick={() => setSubjectSetupMode("all")} />
                    <ChoiceCard checked={draft.subjectSetupMode === "selection"} title="高考六门（语数外 + 选科）" description="语文、数学、英语，加上学生自己的三门选科。" onClick={() => setSubjectSetupMode("selection")} />
                    <ChoiceCard checked={draft.subjectSetupMode === "academicNonSelection"} title="学测科目中非选修科目" description="物化生史政地中，排除学生自己的三门选科。" onClick={() => setSubjectSetupMode("academicNonSelection")} />
                  </div>
                  <div className="mt-4">
                    <div className="mb-2 text-xs font-medium text-ink-500">勾选本次考试包含的学科</div>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="本次考试包含的学科">{(draft.subjectSetupMode === "all" ? ALL_SUBJECT_OPTIONS : DEFAULT_SUBJECTS).map((subject) => (
                      <CheckboxPill key={subject} checked={draft.subjects.includes(subject)} label={subject} onClick={() => toggleSubject(subject)} />
                    ))}</div>
                  </div>
                  {draft.subjectSetupMode !== "all" && (
                    <div className="mt-5 space-y-3 border-t border-ink-100 pt-4">
                      <div>
                        <div className="text-sm font-medium text-ink-800">各选科对应的考试科目确认</div>
                        <div className="mt-0.5 text-xs text-ink-500">修改后会同步到该选科下的学生，之后仍可逐个学生调整。</div>
                      </div>
                      {subjectSelectionNames(context).length === 0 ? (
                        <div className="rounded-lg bg-ink-50 px-3 py-2 text-xs text-ink-500">学生档案中暂无选科名称，暂按全部勾选科目处理。</div>
                      ) : subjectSelectionNames(context).map((selectionName) => (
                        <div key={selectionName} className="rounded-lg border border-ink-100 p-3">
                          <div className="mb-2 text-sm font-medium text-ink-800">{selectionName}</div>
                          <div className="flex flex-wrap gap-1.5">{draft.subjects.map((subject) => (
                            <CheckboxPill
                              key={subject}
                              checked={(draft.selectionSubjects?.[selectionName] || []).includes(subject)}
                              label={subject}
                              onClick={() => toggleSelectionSubject(selectionName, subject)}
                            />
                          ))}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card className="p-0 overflow-hidden">
                  <div className="border-b border-ink-100 px-5 py-4">
                    <div className="font-medium text-ink-900">第二步：学生考试科目</div>
                    <div className="mt-0.5 text-xs text-ink-500">先切换班级批量设置，再逐个学生微调；与本班多数学生选科不同的条目会加深背景。</div>
                    <div className="mt-3">
                      <ClassSwitchTabs
                        classes={context.classes}
                        activeClassId={activeStudentSettingsClassId}
                        onChange={setStudentSettingsClassId}
                        ariaLabel="学生考试科目班级"
                      />
                    </div>
                  </div>
                  <div className="border-b border-ink-100 p-4">
                    <Input value={studentKeyword} onChange={(event) => setStudentKeyword(event.target.value)} placeholder="搜索姓名或学号" aria-label="搜索学生" />
                  </div>
                  <div className="max-h-[640px] overflow-auto divide-y divide-ink-100">
                    {activeStudentSettingsClass && (
                      <section key={activeStudentSettingsClass.id}>
                          <div className="sticky top-0 z-10 border-b border-ink-100 bg-ink-50/95 px-5 py-3 backdrop-blur">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="text-sm font-medium text-ink-900">{activeStudentSettingsClass.name} · {filteredStudents.length} 人</div>
                                <div className="text-xs text-ink-500">批量设置会同步覆盖本班学生，之后仍可单独微调。</div>
                              </div>
                              <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${activeStudentSettingsClass.name}批量考试科目`}>
                                {draft.subjects.map((subject) => (
                                  <CheckboxPill
                                    key={subject}
                                    checked={activeStudentSettingsClassRule?.defaultSubjects.includes(subject) || false}
                                    label={subject}
                                    onClick={() => toggleClassSubject(activeStudentSettingsClass.id, subject)}
                                  />
                                ))}
                              </div>
                            </div>
                          </div>
                          <div className="divide-y divide-ink-100">
                            {filteredStudents.map((student) => {
                              const selection = draft.studentSubjects.find((item) => item.studentId === student.id);
                              const classSubjects = activeStudentSettingsClassRule?.defaultSubjects || activeClassMajoritySubjects;
                              const differsFromClass = Boolean(selection && !sameSubjects(selection.subjects, classSubjects));
                              return (
                                <div
                                  key={student.id}
                                  role="group"
                                  aria-label={`${student.name}考试设置`}
                                  title={differsFromClass ? "与本班多数学生的考试科目不同" : undefined}
                                  className={cn(
                                    "grid gap-3 px-5 py-3 lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-center",
                                    differsFromClass && "bg-amber-100/70",
                                    selection?.absent && "bg-red-50/80",
                                  )}
                                >
                                  <div>
                                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-ink-900">
                                      <span>{student.name}</span>
                                      <span className="font-normal text-ink-400">{student.studentNo}</span>
                                      {student.isExternal && <Badge>借读生</Badge>}
                                    </div>
                                    <div className="text-xs text-ink-400">{activeStudentSettingsClass.name}{student.subjectSelection ? ` · ${student.subjectSelection}` : ""}</div>
                                  </div>
                                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                                    <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">{draft.subjects.map((subject) => <CheckboxPill key={subject} checked={selection?.subjects.includes(subject) || false} label={subject} disabled={selection?.absent} onClick={() => toggleStudentSubject(student.id, subject)} />)}</div>
                                    <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-3">
                                      <select
                                        aria-label={`${student.name}特殊要求`}
                                        value={selection?.seatPreference || ""}
                                        disabled={selection?.absent}
                                        onChange={(event) => setStudentSeatPreference(student.id, (event.target.value || undefined) as ExamStudentSeatPreference | undefined)}
                                        className="w-36 rounded-md border border-ink-200 bg-paper px-2 py-2 text-xs text-ink-700 disabled:opacity-50"
                                      >
                                        <option value="">无特殊要求</option>
                                        <option value="first">排场次首</option>
                                        <option value="last">排场次尾</option>
                                      </select>
                                      <label className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap text-sm text-red-700">
                                        <input aria-label={`${student.name}弃考`} type="checkbox" checked={Boolean(selection?.absent)} onChange={() => toggleStudentAbsent(student.id)} />
                                        弃考
                                      </label>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                            {filteredStudents.length === 0 && (
                              <div className="px-5 py-10 text-center text-sm text-ink-400">当前班级没有匹配的学生</div>
                            )}
                          </div>
                        </section>
                    )}
                  </div>
                </Card>

                <Card className="p-0 overflow-hidden">
                  <div className="flex flex-col gap-3 border-b border-ink-100 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="font-medium text-ink-900">第三步：设置可用考场</div>
                        <Badge><span aria-live="polite">本届学生 {context.students.length} 人</span></Badge>
                        <Badge><span aria-live="polite">最多可安排 {totalRoomCapacity} 个位置</span></Badge>
                      </div>
                      <div className="mt-0.5 text-xs text-ink-500">班级教室默认生成“1考场”“2考场”等，可继续增加教室外考场。</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="w-28">
                        <Input aria-label="批量考场容量" type="number" min={1} max={1000} value={bulkCapacity} onChange={(event) => setBulkCapacity(Number(event.target.value))} />
                      </div>
                      <Button variant="outline" size="sm" onClick={applyBulkCapacity}>批量设置容量</Button>
                      <Button variant="outline" size="sm" onClick={addRoom}><Plus className="h-4 w-4" />增加考场</Button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-[680px] w-full text-sm">
                      <thead className="bg-ink-50 text-xs text-ink-500"><tr><th className="px-4 py-2.5 text-left font-medium">考场号</th><th className="px-4 py-2.5 text-left font-medium">考场位置</th><th className="px-4 py-2.5 text-left font-medium">可安排人数</th><th className="px-4 py-2.5 text-right font-medium">操作</th></tr></thead>
                      <tbody className="divide-y divide-ink-100">
                        {draft.rooms.map((room) => (
                          <tr key={room.id}>
                            <td className="px-4 py-3"><Input aria-label="考场号" value={room.number || room.name} onChange={(event) => updateDraft((current) => ({ ...current, rooms: current.rooms.map((item) => item.id === room.id ? { ...item, name: event.target.value, number: event.target.value } : item) }))} /></td>
                            <td className="px-4 py-3"><Input aria-label="考场位置" value={room.location || ""} onChange={(event) => updateDraft((current) => ({ ...current, rooms: current.rooms.map((item) => item.id === room.id ? { ...item, location: event.target.value } : item) }))} /></td>
                            <td className="px-4 py-3"><Input aria-label="考场可安排人数" type="number" min={1} max={1000} value={room.capacity} onChange={(event) => updateDraft((current) => ({ ...current, rooms: current.rooms.map((item) => item.id === room.id ? { ...item, capacity: Number(event.target.value) } : item) }))} /></td>
                            <td className="px-4 py-3 text-right"><Button variant="ghost" size="icon" aria-label={`删除${room.number || room.name}`} disabled={draft.rooms.length === 1} onClick={() => removeRoom(room.id)}><Trash2 className="h-4 w-4 text-red-500" /></Button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>

              <Card>
                <div className="font-medium text-ink-900">第四步：排考场规则</div>
                <div className="mt-1 text-xs text-ink-500">同一组合内的科目共用一套座位；默认全部学科位于同一组合。每个科目只能属于一个组合。</div>
                <div className="mt-4 flex items-center justify-between gap-3">
                  <div className="text-sm font-medium text-ink-800">同座位科目组合</div>
                  <Button variant="outline" size="sm" onClick={addSameSeatSubjectGroup}><Plus className="h-3.5 w-3.5" />增加组合</Button>
                </div>
                <div className="mt-2 text-xs text-ink-500">点击科目可将其移入当前组合；从其他组合移入时自动移除原来的归属。删除组合会将其科目并入第一个保留的组合。</div>
                <div className="mt-3 space-y-3">
                  {(draft.sameSeatSubjectGroups || []).map((group, groupIndex) => (
                    <div key={groupIndex} className="rounded-lg border border-ink-100 bg-paper p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="text-sm font-medium text-ink-800">同座位组合 {groupIndex + 1}</div>
                        <Button variant="ghost" size="sm" disabled={(draft.sameSeatSubjectGroups || []).length < 2} onClick={() => removeSameSeatSubjectGroup(groupIndex)}><Trash2 className="h-3.5 w-3.5" />删除组合</Button>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {draft.subjects.map((subject) => (
                          <CheckboxPill
                            key={subject}
                            checked={group.includes(subject)}
                            label={subject}
                            onClick={() => moveSubjectToSameSeatGroup(groupIndex, subject)}
                          />
                        ))}
                      </div>
                      <div className="mt-2 text-xs text-ink-500">{group.length > 0 ? `本组合：${group.join("、")}` : "暂无科目，可从其他组合移入学科"}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 border-t border-ink-100 pt-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-ink-800">同时考试组合</div>
                      <div className="mt-1 text-xs text-ink-500">同一组科目在同一时间考试。选科数据允许时自动预设物理、历史同场；混合考场会按选科（无选科信息时按学科）连续排座。</div>
                    </div>
                    <Button variant="outline" size="sm" onClick={addSimultaneousSubjectGroup}><Plus className="h-3.5 w-3.5" />增加组合</Button>
                  </div>
                  <div className="mt-3 space-y-3">
                    {(draft.simultaneousSubjectGroups || []).map((group, groupIndex) => {
                      const sameSeatGroupCount = new Set(group.map((subject) =>
                        (draft.sameSeatSubjectGroups || []).findIndex((items) => items.includes(subject)),
                      )).size;
                      const conflictCount = draft.studentSubjects.filter((selection) => (
                        !selection.absent && group.filter((subject) => selection.subjects.includes(subject)).length > 1
                      )).length;
                      return (
                        <div key={groupIndex} className="rounded-lg border border-ink-100 bg-paper p-4">
                          <div className="flex items-center justify-between gap-3">
                            <div className="text-xs font-medium text-ink-700">同时场次 {groupIndex + 1}</div>
                            <Button variant="ghost" size="sm" onClick={() => removeSimultaneousSubjectGroup(groupIndex)}><Trash2 className="h-3.5 w-3.5" />删除组合</Button>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {draft.subjects.map((subject) => {
                              const usedByOtherGroup = (draft.simultaneousSubjectGroups || []).some((items, index) => index !== groupIndex && items.includes(subject));
                              return (
                                <CheckboxPill
                                  key={subject}
                                  checked={group.includes(subject)}
                                  label={subject}
                                  disabled={usedByOtherGroup}
                                  onClick={() => toggleSimultaneousSubject(groupIndex, subject)}
                                />
                              );
                            })}
                          </div>
                          <div className={cn("mt-2 text-xs", conflictCount > 0 ? "text-red-600" : "text-ink-500")}>
                            {group.length < 2
                              ? "未启用；至少选择两个科目后才作为同时场次生效。"
                              : conflictCount > 0
                                  ? `有 ${conflictCount} 名学生同时参加本组中的多个科目，请先调整学生考试科目或同时考试组合。`
                                  : sameSeatGroupCount > 1
                                    ? "不同同座位组合中的同场科目共享实体考场容量。"
                                    : "同组科目共用同一套座位，按选科或学科相对集中。"}
                          </div>
                        </div>
                      );
                    })}
                    {(draft.simultaneousSubjectGroups || []).length === 0 && (
                      <div className="rounded-lg border border-dashed border-ink-200 px-4 py-5 text-center text-xs text-ink-400">未设置同时考试科目；不同同座位组合独立排座。</div>
                    )}
                  </div>
                </div>
                <div ref={examGroupRoomSectionRef} className="mt-4 border-t border-ink-100 pt-4">
                  <div className="text-sm font-medium text-ink-800">考试组合使用考场</div>
                  <div className="mt-1 text-xs text-ink-500">共享同一科目或约定同时考试的组合会自动共用实体考场容量；超过容量时自动拆成“混1、混2”等逻辑考场，无需手动设置共用考场。</div>
                  {examGroupRoomSectionVisible && examGroups.length > 0 && (
                    <ExamGroupCapacityFloatingPanel draft={draft} groups={examGroups} />
                  )}
                  <div className="mt-3 space-y-3">
                    {examSessions.map((session, sessionIndex) => {
                      const sessionTitle = session.key.startsWith("seat-session:")
                        ? `同场考试 · ${session.key.slice("seat-session:".length).split("|").join("、")}`
                        : session.key.startsWith("seat:")
                          ? `同座位场次 · ${session.key.slice("seat:".length).split("|").join("、")}`
                          : session.key === "combined"
                            ? "合并场次"
                            : session.key.startsWith("simultaneous:")
                              ? `同时场次 · ${session.key.slice("simultaneous:".length).split("|").join("、")}`
                              : `单独场次 · ${session.key.replace(/^subject:/, "")}`;
                      return (
                        <div key={session.key} data-testid={`exam-session-${sessionIndex + 1}`} className="rounded-xl border border-ink-200 bg-ink-50/60 p-3 sm:p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-sm font-medium text-ink-900">{sessionTitle}</div>
                              <div className="mt-0.5 text-xs text-ink-500">
                                {session.groups.length} 个考试组合并列 · 共 {session.groups.reduce((sum, group) => sum + group.studentCount, 0)} 人 · 同科目或同时考试组合共享实体容量
                              </div>
                            </div>
                            <Badge>{roomCapacityTotal(draft.rooms)} 个实体座位</Badge>
                          </div>

                          <div className={cn("mt-3 grid gap-3", session.groups.length > 1 && "lg:grid-cols-2 2xl:grid-cols-3")}>
                            {session.groups.map((group) => (
                              <div key={group.key} className="rounded-lg border border-ink-100 bg-paper p-3">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div>
                                    <div className="text-sm font-medium text-ink-900">{group.subjectLabel.split(" / ").join("、")}</div>
                                    <div className="mt-0.5 text-xs text-ink-500">
                                      {group.sessionKey === "combined" ? "合并场次" : "单独场次"} · {group.studentCount} 人 · {group.classIds.length} 个班级
                                      <span aria-live="polite"> · 所选考场最多可安排 {roomCapacityTotal(draft.rooms, draft.groupRoomIds?.[group.key] || [])} 个位置</span>
                                      <span aria-live="polite"> · 本组合布置上限 {groupRoomCapacityTotal(draft, group)} 人</span>
                                    </div>
                                  </div>
                                  <Button variant="ghost" size="sm" onClick={() => resetGroupRooms(group)}><RotateCcw className="h-3.5 w-3.5" />恢复自动分配</Button>
                                </div>
                                <div className="mt-3 space-y-2">
                                  {draft.rooms.map((room) => {
                                    const selected = (draft.groupRoomIds?.[group.key] || []).includes(room.id);
                                    const roomUsers = session.groups.filter((item) => (
                                      (draft.groupRoomIds?.[item.key] || []).includes(room.id)
                                    ));
                                    const mixedRoomUsers = roomUsers.filter((item) => roomUsers.some((other) => (
                                      other.key !== item.key && examGroupsShareExamTime(draft, item, other)
                                    )));
                                    const split = (draft.splitRoomIdsBySession?.[session.key] || []).includes(room.id) && mixedRoomUsers.length >= 2;
                                    const mixedIndex = split ? mixedRoomUsers.findIndex((item) => item.key === group.key) + 1 : 0;
                                    const baseNumber = room.number || room.name;
                                    const displayNumber = mixedIndex > 0 ? `${baseNumber}混${mixedIndex}` : baseNumber;
                                    return (
                                      <div key={room.id} className={cn("rounded-lg border px-2.5 py-2", selected ? "border-gold-200 bg-gold-50/40" : "border-ink-100 bg-ink-50/40")}>
                                        <div className="flex flex-wrap items-center gap-2">
                                          <CheckboxPill
                                            checked={selected}
                                            label={selected && displayNumber !== baseNumber
                                              ? `${displayNumber} · ${room.location || "位置待填写"}`
                                              : roomChoiceLabel(room, context)}
                                            onClick={() => toggleGroupRoom(group.key, room.id)}
                                          />
                                          {selected && (
                                            <label className="ml-auto flex items-center gap-1.5 text-xs text-ink-500">
                                              <span>布置人数</span>
                                              <Input
                                                aria-label={`${group.subjectLabel.split(" / ").join("、")}${displayNumber}布置人数`}
                                                className="h-8 w-20"
                                                type="number"
                                                min={1}
                                                max={room.capacity}
                                                value={groupRoomCapacity(draft, group, room)}
                                                onChange={(event) => setGroupRoomCapacity(group.key, room.id, Number(event.target.value))}
                                              />
                                              <span>/ {room.capacity}</span>
                                            </label>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>

                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="mt-4 border-t border-ink-100 pt-4">
                  <div className="text-sm font-medium text-ink-800">班级学科固定考场</div>
                  <div className="mt-1 text-xs text-ink-500">默认自动分配；每个班级的每门学科可固定选择多个考场，取消全部勾选即可恢复自动分配。</div>
                  <div className="mt-3 space-y-3">
                    <ClassSwitchTabs
                      classes={context.classes}
                      activeClassId={activeFixedRoomClassId}
                      onChange={setFixedRoomClassId}
                      ariaLabel="班级学科固定考场班级"
                    />
                    {activeFixedRoomClass && (
                      <div className="rounded-lg border border-ink-100 bg-paper p-4">
                        <div className="mb-3 text-sm font-medium text-ink-900">{activeFixedRoomClass.name}</div>
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {draft.subjects.map((subject) => {
                            const fixedRoomIds = fixedRoomIdsForSubject(activeFixedRoomClassRule, subject);
                            const selectedNames = draft.rooms
                              .filter((room) => fixedRoomIds.includes(room.id))
                              .map((room) => room.number || room.name);
                            return (
                              <div key={subject} className="flex min-w-0 items-start gap-2 text-xs text-ink-600">
                                <span className="w-10 shrink-0 pt-2">{subject}</span>
                                <details className="group relative min-w-0 flex-1">
                                  <summary
                                    aria-label={`${activeFixedRoomClass.name}${subject}固定考场`}
                                    className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-2 rounded-md border border-ink-200 bg-paper px-2 py-1.5 text-xs text-ink-700 [&::-webkit-details-marker]:hidden"
                                  >
                                    <span className="min-w-0 truncate" title={selectedNames.join("、")}>
                                      {selectedNames.length > 0 ? selectedNames.join("、") : "自动分配"}
                                    </span>
                                    <ChevronDown className="h-3.5 w-3.5 shrink-0 group-open:rotate-180" />
                                  </summary>
                                  <div className="absolute right-0 z-30 mt-1 max-h-56 w-full min-w-40 overflow-y-auto rounded-md border border-ink-200 bg-paper p-1 shadow-lg">
                                    {draft.rooms.map((room) => (
                                      <label key={room.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-ink-50">
                                        <input
                                          type="checkbox"
                                          aria-label={`${activeFixedRoomClass.name}${subject}固定考场：${room.number || room.name}`}
                                          checked={fixedRoomIds.includes(room.id)}
                                          onChange={(event) => setClassSubjectRoom(activeFixedRoomClass.id, subject, room.id, event.target.checked)}
                                        />
                                        <span className="min-w-0 truncate">{room.number || room.name}</span>
                                      </label>
                                    ))}
                                  </div>
                                </details>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <div className="mt-4 border-t border-ink-100 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-ink-800">特殊学生固定考场</div>
                      <p className="mt-1 text-xs text-ink-500">按班级、学生和科目指定考场，优先于班级学科固定考场；同座位组合的科目必须指定同一考场。</p>
                    </div>
                    <Button variant="outline" onClick={addSpecialStudentRoomRule}><Plus className="h-4 w-4" />增加特殊学生</Button>
                  </div>
                  <div className="mt-3 space-y-3">
                    {(draft.specialStudentRoomRules || []).map((rule, index) => {
                      const students = context.students.filter((student) => student.classId === rule.classId);
                      const student = students.find((item) => item.id === rule.studentId);
                      const selection = draft.studentSubjects.find((item) => item.studentId === rule.studentId);
                      const availableSubjects = draft.subjects.filter((subject) => !selection?.absent && selection?.subjects.includes(subject));
                      return (
                        <div key={index} className="rounded-lg border border-ink-100 bg-paper p-3" role="group" aria-label={`特殊学生固定考场${index + 1}`}>
                          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)_auto] md:items-end">
                            <label className="text-xs text-ink-600">
                              <span className="mb-1 block">班级</span>
                              <select aria-label={`特殊学生${index + 1}班级`} value={rule.classId} onChange={(event) => updateSpecialStudentRoomRule(index, { classId: event.target.value, studentId: "", subjects: [] })} className="h-9 w-full rounded-md border border-ink-200 bg-paper px-2 text-sm text-ink-800">
                                {context.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                              </select>
                            </label>
                            <label className="text-xs text-ink-600">
                              <span className="mb-1 block">学生</span>
                              <select aria-label={`特殊学生${index + 1}学生`} value={rule.studentId} onChange={(event) => updateSpecialStudentRoomRule(index, { studentId: event.target.value, subjects: [] })} className="h-9 w-full rounded-md border border-ink-200 bg-paper px-2 text-sm text-ink-800">
                                <option value="">选择学生</option>
                                {students.map((item) => <option key={item.id} value={item.id}>{item.name}（{item.studentNo}）</option>)}
                              </select>
                            </label>
                            <label className="text-xs text-ink-600">
                              <span className="mb-1 block">固定考场</span>
                              <select aria-label={`特殊学生${index + 1}固定考场`} value={rule.roomId} onChange={(event) => updateSpecialStudentRoomRule(index, { roomId: event.target.value })} className="h-9 w-full rounded-md border border-ink-200 bg-paper px-2 text-sm text-ink-800">
                                <option value="">选择考场</option>
                                {draft.rooms.map((room) => <option key={room.id} value={room.id}>{room.number || room.name}</option>)}
                              </select>
                            </label>
                            <Button variant="ghost" size="icon" aria-label={`删除特殊学生${index + 1}`} onClick={() => removeSpecialStudentRoomRule(index)}><Trash2 className="h-4 w-4 text-red-500" /></Button>
                          </div>
                          <div className="mt-3">
                            <div className="mb-2 text-xs text-ink-600">指定科目{student ? `（${student.name}）` : ""}</div>
                            <div className="flex flex-wrap gap-2" role="group" aria-label={`特殊学生${index + 1}科目`}>
                              {availableSubjects.length > 0 ? availableSubjects.map((subject) => (
                                <CheckboxPill key={subject} checked={rule.subjects.includes(subject)} label={subject} onClick={() => updateSpecialStudentRoomRule(index, {
                                  subjects: rule.subjects.includes(subject)
                                    ? rule.subjects.filter((item) => item !== subject)
                                    : [...rule.subjects, subject],
                                })} />
                              )) : <span className="text-xs text-ink-400">请先选择参加考试的学生</span>}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </Card>



              <div className="flex justify-end">
                <Button variant="gold" onClick={handleSave} loading={saving}><Save className="h-4 w-4" />预览</Button>
              </div>
            </div>
          ) : assignments.length === 0 ? (
            <Card className="no-print"><EmptyState icon={<LayoutGrid className="h-8 w-8" />} title="尚未生成安排" description="完成配置后点击页面底部的“预览”。" /></Card>
          ) : (
            <div className="no-print space-y-5">
              <div className="grid gap-4 sm:grid-cols-3">
                <Card><div className="text-xs text-ink-400">考试座位记录</div><div className="mt-1 text-2xl font-semibold text-ink-900">{assignments.length}</div></Card>
                <Card><div className="text-xs text-ink-400">实际桌贴</div><div className="mt-1 text-2xl font-semibold text-ink-900">{deskLabels.length}</div></Card>
                <Card><div className="text-xs text-ink-400">弃考学生</div><div className="mt-1 text-2xl font-semibold text-ink-900">{draft.studentSubjects.filter((item) => item.absent).length}</div></Card>
              </div>

              <Card className="p-0 overflow-hidden">
                <div className="flex flex-col gap-3 border-b border-ink-100 px-5 py-4 xl:flex-row xl:items-center xl:justify-between">
                  <div className="flex flex-wrap gap-2" role="tablist" aria-label="考场安排预览方式">
                    <Button
                      role="tab"
                      aria-selected={previewMode === "class"}
                      variant={previewMode === "class" ? "ink" : "ghost"}
                      onClick={() => setPreviewMode("class")}
                    >
                      班级考场安排预览
                    </Button>
                    <Button
                      role="tab"
                      aria-selected={previewMode === "desk"}
                      variant={previewMode === "desk" ? "ink" : "ghost"}
                      onClick={() => setPreviewMode("desk")}
                    >
                      桌贴预览
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canEditSelected && (
                      <Button variant="outline" onClick={() => setView("settings")}><RotateCcw className="h-4 w-4" />重新排考场</Button>
                    )}
                    {previewMode === "class" ? (
                      <>
                        <Button variant="outline" disabled={selectedClassIds.size === 0} onClick={() => window.print()}>
                          <Printer className="h-4 w-4" />打印已选班级
                        </Button>
                        <Button variant="outline" disabled={selectedClassIds.size === 0} onClick={() => void downloadSelectedClasses()}>
                          <Download className="h-4 w-4" />下载已选班级
                        </Button>
                        <Button variant="gold" disabled={selectedClassIds.size === 0} onClick={() => void promptClassPdfDownload()} loading={checkingClassPdf}>
                          <Download className="h-4 w-4" />下载班级 PDF
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button variant="outline" disabled={selectedDeskLabels.length === 0} onClick={() => window.print()}>
                          <Printer className="h-4 w-4" />打印已选桌贴
                        </Button>
                        <Button variant="outline" disabled={selectedDeskLabels.length === 0} onClick={() => void downloadSelectedLabels()}>
                          <Download className="h-4 w-4" />下载已选桌贴
                        </Button>
                        <Button variant="gold" disabled={selectedDeskLabels.length === 0} onClick={() => void downloadSelectedDeskPdf()}>
                          <Download className="h-4 w-4" />下载桌贴 PDF
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 bg-ink-50 px-5 py-3 text-sm text-ink-600">
                  {previewMode === "class" ? (
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        aria-label="选择全部班级"
                        checked={classAssignmentGroups.length > 0 && selectedClassIds.size === classAssignmentGroups.length}
                        onChange={(event) => setSelectedClassIds(event.target.checked
                          ? new Set(classAssignmentGroups.map(({ classItem }) => classItem.id))
                          : new Set())}
                      />
                      全选班级
                    </label>
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                      <label className="inline-flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          aria-label="选择全部考场"
                          checked={deskRoomGroups.length > 0 && selectedRoomIds.size === deskRoomGroups.length}
                          onChange={(event) => setSelectedRoomIds(event.target.checked
                            ? new Set(deskRoomGroups.map((group) => group.roomId))
                            : new Set())}
                        />
                        全选考场
                      </label>
                      <span className="h-4 w-px bg-ink-200" aria-hidden="true" />
                      <label className="inline-flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          aria-label="每个考场单独成页"
                          checked={startEachDeskRoomOnNewPage}
                          onChange={(event) => setStartEachDeskRoomOnNewPage(event.target.checked)}
                        />
                        每个考场单独成页
                      </label>
                      <span className="h-4 w-px bg-ink-200" aria-hidden="true" />
                      <label className="inline-flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          aria-label="桌贴显示学号"
                          checked={showDeskStudentNo}
                          onChange={(event) => setShowDeskStudentNo(event.target.checked)}
                        />
                        显示学号
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          aria-label="桌贴显示准考证号"
                          checked={showDeskAdmissionNo}
                          onChange={(event) => setShowDeskAdmissionNo(event.target.checked)}
                        />
                        显示准考证号
                      </label>
                    </div>
                  )}
                  <span>
                    {previewMode === "class"
                      ? `已选择 ${selectedClassIds.size} / ${classAssignmentGroups.length} 个班级`
                      : `已选择 ${selectedRoomIds.size} / ${deskRoomGroups.length} 个考场，共 ${selectedDeskLabels.length} 张桌贴`}
                  </span>
                </div>
              </Card>

              {previewMode === "class" && activeClassAssignmentGroup ? (
                <Card className="p-0 overflow-hidden">
                  <div className="border-b border-ink-100 bg-ink-50/60 px-5 py-4">
                    <div className="mb-2 text-xs font-medium text-ink-500">按班级切换预览</div>
                    <PreviewSwitchTabs
                      items={classAssignmentGroups.map(({ classItem, students }) => ({
                        id: classItem.id,
                        label: classItem.name,
                        detail: `${students.length} 名学生`,
                      }))}
                      activeId={activeClassAssignmentGroup.classItem.id}
                      onChange={setPreviewClassId}
                      ariaLabel="班级考场安排班级"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-5 py-4">
                    <label className="inline-flex cursor-pointer items-start gap-3">
                      <input
                        className="mt-1"
                        type="checkbox"
                        aria-label={`选择${activeClassAssignmentGroup.classItem.name}`}
                        checked={selectedClassIds.has(activeClassAssignmentGroup.classItem.id)}
                        onChange={() => toggleClassSelection(activeClassAssignmentGroup.classItem.id)}
                      />
                      <span>
                        <span className="block font-medium text-ink-900">{activeClassAssignmentGroup.classItem.name}</span>
                        <span className="mt-0.5 block text-xs text-ink-500">每名学生只显示一条记录，所有考试科目、考场号和位置集中列出。</span>
                      </span>
                    </label>
                    <Badge>{activeClassAssignmentGroup.students.length} 名学生</Badge>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-[700px] w-full text-xs">
                      <thead className="bg-ink-50 text-xs text-ink-500">
                        <tr>
                          <th className="w-28 px-3 py-2 text-left font-medium">姓名</th>
                          <th className="w-32 px-3 py-2 text-left font-medium">学号</th>
                          <th className="px-3 py-2 text-left font-medium">考试安排</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ink-100">{activeClassAssignmentGroup.students.map((student) => (
                        <tr key={student.key} className="align-top">
                          <td className="px-3 py-2 font-medium text-ink-900">{student.studentName}</td>
                          <td className="px-3 py-2 font-mono text-[11px] text-ink-700">{student.studentNo}</td>
                          <td className="px-3 py-1.5">
                            <div className="divide-y divide-ink-100 rounded-md border border-ink-100">{student.assignments.map((item) => (
                              <div key={item.id} className="grid gap-0.5 px-2 py-1.5 lg:grid-cols-[minmax(8rem,1fr)_minmax(7rem,0.7fr)_minmax(10rem,1.2fr)_auto] lg:items-center">
                                <div className="font-medium text-ink-900">{item.subjectLabel.split(" / ").join("、")}</div>
                                <div className="text-ink-700">{item.roomNumber || item.roomName}</div>
                                <div className="text-ink-600">{item.roomLocation || item.roomName}</div>
                                <div className="text-[11px] text-ink-400">{item.seatNo} 号 · {item.admissionNo}</div>
                              </div>
                            ))}</div>
                          </td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                </Card>
              ) : previewMode === "desk" && activeDeskRoomGroup ? (
                <Card className="p-0 overflow-hidden">
                  <div className="border-b border-ink-100 bg-ink-50/60 px-5 py-4">
                    <div className="mb-2 text-xs font-medium text-ink-500">按考场切换预览</div>
                    <PreviewSwitchTabs
                      items={deskRoomGroups.map((roomGroup) => ({
                        id: roomGroup.roomId,
                        label: roomGroup.roomNumber,
                        detail: `${roomGroup.roomLocation} · ${roomGroup.labels.length} 张桌贴`,
                      }))}
                      activeId={activeDeskRoomGroup.roomId}
                      onChange={setPreviewRoomId}
                      ariaLabel="桌贴预览考场"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-5 py-4">
                    <label className="inline-flex cursor-pointer items-start gap-3">
                      <input
                        className="mt-1"
                        type="checkbox"
                        aria-label={`选择${activeDeskRoomGroup.roomNumber}`}
                        checked={selectedRoomIds.has(activeDeskRoomGroup.roomId)}
                        onChange={() => toggleRoomSelection(activeDeskRoomGroup.roomId)}
                      />
                      <span>
                        <span className="block font-medium text-ink-900">{activeDeskRoomGroup.roomNumber}</span>
                        <span className="mt-0.5 block text-xs text-ink-500">{activeDeskRoomGroup.roomLocation}</span>
                      </span>
                    </label>
                    <Badge>{activeDeskRoomGroup.labels.length} 张桌贴</Badge>
                  </div>
                  <div className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                    {activeDeskRoomGroup.labels.map((label) => (
                      <article key={label.key} data-testid="desk-label-card" className="rounded-lg border border-ink-300 bg-paper p-3 shadow-sm">
                        <div className="truncate text-center font-serif text-xs font-semibold text-ink-900">{selectedArrangement?.name}</div>
                        <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-ink-500">
                          <span>{label.roomLocation}</span>
                          <span>{selectedArrangement?.examDate || "考试日期待定"}</span>
                        </div>
                        <div className="mt-1.5 flex items-end justify-between border-y border-ink-200 py-1 text-ink-900">
                          <span className="text-xs font-medium">{label.roomNumber}</span>
                          <strong className="text-base">{label.seatNo} 号</strong>
                        </div>
                        <div className="divide-y divide-ink-100">{label.assignments.map((assignment) => (
                          <div key={assignment.id} className="py-1.5">
                            <div className="flex flex-wrap items-baseline justify-start gap-x-2 gap-y-0.5">
                              <div className="text-sm font-medium text-ink-900">{assignment.studentName}</div>
                              <div className="text-[11px] font-medium text-ink-600">{assignment.subjectLabel.split(" / ").join("、")}</div>
                              <div className="text-[11px] text-ink-500">{assignment.className}</div>
                            </div>
                            <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-ink-500">
                              {showDeskStudentNo && <span>学号：{assignment.studentNo}</span>}
                              {showDeskAdmissionNo && <span className="font-mono text-[10px] text-ink-400">准考证号：{assignment.admissionNo}</span>}
                            </div>
                          </div>
                        ))}</div>
                      </article>
                    ))}
                  </div>
                </Card>
              ) : null}

              {selectedArrangement && canEditSelected && (
                <Button variant="ghost" onClick={handleDelete}><Trash2 className="h-4 w-4 text-red-500" />移入回收站</Button>
              )}
            </div>
          )}

          {previewMode === "class" && selectedClassAssignmentGroups.length > 0 && selectedArrangement && (
            <div ref={classPrintRef} className="print-only exam-class-arrangement-sheet" aria-hidden="true">
              {selectedClassAssignmentGroups.flatMap(({ classItem, students }) => {
                const maxAssignments = Math.max(...students.map((student) => student.assignments.length), 1);
                const majoritySubjectLabel = classPrintMajoritySubjectLabel(students);
                const baseLayout = getClassPrintLayout(
                  students.length,
                  majoritySubjectLabel ? 1 : maxAssignments,
                );
                const pages = chunkForPrint(students, baseLayout.pageCapacity);
                return pages.map((pageStudents, pageIndex) => {
                  const layout = getClassPrintLayout(pageStudents.length, majoritySubjectLabel ? 1 : maxAssignments);
                  return (
                  <section
                    key={`${classItem.id}-${pageIndex}`}
                    className="exam-class-arrangement-page"
                    data-density={layout.density}
                    data-columns={layout.columns}
                    data-class-id={classItem.id}
                    data-page-index={pageIndex + 1}
                    data-testid="class-arrangement-print-page"
                  >
                    <header className="exam-class-arrangement-header">
                      <h1>{selectedArrangement.name}</h1>
                      <div className="exam-class-arrangement-header-meta">
                        <strong>
                          {classItem.name} · {students.length} 名学生
                          {pages.length > 1 && ` · 第 ${pageIndex + 1}/${pages.length} 页`}
                        </strong>
                        {majoritySubjectLabel && (
                          <span className="exam-class-arrangement-header-subjects">
                            本班考试科目：{majoritySubjectLabel.split(" / ").join("、")}
                          </span>
                        )}
                        <span>{selectedArrangement.examDate || "考试日期待定"}</span>
                      </div>
                    </header>
                    <div
                      className="exam-class-arrangement-grid"
                      style={{
                        gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
                        gridAutoRows: "max-content",
                        alignItems: "start",
                      }}
                    >
                      {pageStudents.map((student) => {
                        const studentSubjectLabel = studentPrintSubjectLabel(student);
                        const showStudentSubject = !majoritySubjectLabel || studentSubjectLabel !== majoritySubjectLabel;
                        const printAssignments = majoritySubjectLabel ? student.assignments.slice(0, 1) : student.assignments;
                        return (
                        <article key={student.key} className="exam-class-arrangement-student">
                          <div className="exam-class-arrangement-student-header">
                            <strong>{student.studentName}</strong>
                            <span>{student.studentNo}</span>
                          </div>
                          <div className="exam-class-arrangement-items">
                            {printAssignments.map((item) => (
                              <div
                                key={item.id}
                                className="exam-class-arrangement-item"
                                data-subject-hidden={showStudentSubject ? undefined : "true"}
                                title={item.admissionNo}
                              >
                                {showStudentSubject && <strong className="exam-class-arrangement-subject">
                                  {(majoritySubjectLabel ? studentSubjectLabel : item.subjectLabel).split(" / ").join("、")}
                                </strong>}
                                <span>{item.roomNumber || item.roomName} · {item.seatNo}号</span>
                                <span>{item.roomLocation || item.roomName}</span>
                              </div>
                            ))}
                          </div>
                        </article>
                        );
                      })}
                    </div>
                  </section>
                  );
                });
              })}
            </div>
          )}

          {previewMode === "desk" && selectedDeskLabels.length > 0 && selectedArrangement && (
            <>
              <div ref={deskMeasureRef} className="exam-desk-label-measure" aria-hidden="true">
                {(["regular", "condensed"] as DeskLabelSpacing[]).flatMap((spacing) => deskLabelRows.map((row, rowIndex) => (
                  <div
                    key={`desk-label-measure-row-${spacing}-${row.key}`}
                    className="exam-desk-label-page exam-desk-label-measure-row"
                    data-density={deskPrintLayout.density}
                    data-spacing={spacing}
                    data-desk-measure-row={rowIndex}
                    style={{
                      gridTemplateColumns: `repeat(${deskPrintLayout.columns}, minmax(0, 1fr))`,
                      gridAutoRows: "max-content",
                      alignItems: "stretch",
                      alignContent: "start",
                    }}
                  >
                    {row.labels.map((label) => (
                      <DeskLabelPrintCard
                        key={`measure-${label.key}`}
                        label={label}
                        arrangement={selectedArrangement}
                        showStudentNo={showDeskStudentNo}
                        showAdmissionNo={showDeskAdmissionNo}
                      />
                    ))}
                  </div>
                )))}
              </div>
              <div ref={deskPrintRef} className="print-only exam-desk-label-sheet" aria-hidden="true">
                {deskPrintLayout.pages.map(({ rows: pageRows, spacing }, pageIndex) => (
                  <div
                    key={`desk-label-page-${pageIndex}`}
                    className="exam-desk-label-page"
                    data-density={deskPrintLayout.density}
                    data-spacing={spacing}
                    data-columns={deskPrintLayout.columns}
                    data-rows={pageRows.length}
                    data-page-index={pageIndex + 1}
                    data-testid="desk-label-print-page"
                    style={{
                      gridTemplateColumns: `repeat(${deskPrintLayout.columns}, minmax(0, 1fr))`,
                      gridAutoRows: "max-content",
                      alignItems: "stretch",
                      alignContent: "start",
                      padding: `${DESK_LABEL_PAGE_MARGIN_MM}mm`,
                    }}
                  >
                    {pageRows.flatMap((row) => row.labels.map((label, labelIndex) => (
                      <DeskLabelPrintCard
                        key={label.key}
                        label={label}
                        arrangement={selectedArrangement}
                        showStudentNo={showDeskStudentNo}
                        showAdmissionNo={showDeskAdmissionNo}
                        startRow={labelIndex === 0}
                      />
                    )))}
                  </div>
                ))}
              </div>
            </>
          )}

          {isAdmin && (
            <Card className="no-print mt-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="font-medium text-ink-900">考场布置回收站</div>
                  <div className="mt-1 text-xs text-ink-500">仅学校管理员可查看和恢复当前年级已删除的考场安排。</div>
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
                      <Button variant="outline" size="sm" onClick={() => void handleRestore(item.id)}>
                        <RotateCcw className="h-3.5 w-3.5" />恢复
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </>
      )}

      <Modal
        open={classPdfOverflow.length > 0}
        onClose={() => setClassPdfOverflow([])}
        title="班级考场安排分页"
        description="以下班级的学生卡片在正常字号下无法完整排入一张 A4 纸，请选择排版方式。"
        size="md"
        footer={(
          <>
            <Button variant="ghost" onClick={() => setClassPdfOverflow([])}>取消</Button>
            <Button variant="gold" onClick={() => { setClassPdfOverflow([]); void downloadSelectedClassPdf(classPdfLayoutChoices); }}>生成 PDF</Button>
          </>
        )}
      >
        <div className="space-y-3">
          {classPdfOverflow.map((id) => (
            <fieldset key={id} className="rounded-lg border border-ink-200 p-3">
              <legend className="px-1 text-sm font-medium text-ink-800">{classAssignmentGroups.find(({ classItem }) => classItem.id === id)?.classItem.name || id}</legend>
              <div className="mt-2 flex flex-wrap gap-5 text-sm text-ink-700">
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="radio" name={`class-pdf-layout-${id}`} checked={classPdfLayoutChoices[id] === "compress"}
                    onChange={() => setClassPdfLayoutChoices((choices) => ({ ...choices, [id]: "compress" }))} />
                  压缩到一页
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="radio" name={`class-pdf-layout-${id}`} checked={classPdfLayoutChoices[id] === "split"}
                    onChange={() => setClassPdfLayoutChoices((choices) => ({ ...choices, [id]: "split" }))} />
                  均分到两页
                </label>
              </div>
            </fieldset>
          ))}
        </div>
        <p className="mt-3 text-xs text-ink-500">根据实际内容高度调整卡片间距，铺满纸张且不裁剪文本；内容过多无法完整排入时会提示调整。</p>
      </Modal>

      <Modal
        open={newPlanOpen}
        onClose={() => setNewPlanOpen(false)}
        title="新建考场安排"
        description="输入考试名称后进入配置。"
        size="sm"
        footer={(
          <>
            <Button variant="ghost" onClick={() => setNewPlanOpen(false)}>取消</Button>
            <Button variant="gold" type="submit" form="new-exam-plan-form" disabled={!newPlanName.trim()}>创建方案</Button>
          </>
        )}
      >
        <form id="new-exam-plan-form" onSubmit={(event) => { event.preventDefault(); createNewPlan(); }}>
          <Input autoFocus label="考试名称" value={newPlanName} onChange={(event) => setNewPlanName(event.target.value)} placeholder="例如：高三第一次模拟考试" />
        </form>
      </Modal>
    </div>
  );
}
