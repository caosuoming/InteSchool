import { createHash } from "node:crypto";
import type {
  BoardDocument,
  ClassroomDevice,
  ClassroomDeviceAccessPolicy,
  ClassroomDeviceBindingEvent,
  ClassroomDeviceAccessRule,
  ClassroomDeviceControlState,
  ClassroomDeviceCurrentPage,
  ClassroomDevicePermissions,
  ClassroomDeviceSnapshot,
  ClassroomDeviceTimeRange,
  ClassroomHomework,
  ExamPaper,
  HomeworkClassOverviewRecord,
  ClassroomNotice,
  LessonCourseware,
  SchoolClass,
  Student,
  Teacher,
  TeacherAffiliation,
  TeacherTeachingActualRecord,
  TeacherTeachingPlan,
} from "../../src/types/index.js";
import { db } from "../runtime-db.js";
import { delay, genId, maybeThrowError } from "../domain-shared.js";
import { recordClassroomQuestionProgress, type ClassroomQuestionProgressInput } from "./classroomQuestionProgress.js";
import { isPlatformAdminAccount } from "../../src/lib/platform-admin.js";
import { attachHomeworkPapers } from "./classroomHomework.js";
import { classroomHomeworkAnswers } from "./classroomHomeworkAnswers.js";

interface ClassroomCoursewareSession {
  coursewareId: string;
  classId: string;
  teacherId: string;
  startedAt: string;
  lastSeenAt: string;
  creditedAt?: string;
}

interface StoredClassroomDevice extends Omit<ClassroomDevice, "effectiveState" | "scheduleAllowsUse" | "permissions"> {
  deviceTokenHash: string;
  activeCoursewareSession?: ClassroomCoursewareSession;
}

export interface ClassroomDeviceBindInput {
  schoolId: string;
  classId?: string;
  publicClassroom?: boolean;
  publicClassroomNumber?: number;
  deviceToken: string;
  installationId: string;
  deviceName?: string;
}

export interface ClassroomDeviceHeartbeatInput {
  path?: string;
  title?: string;
  screenshot?: string;
  coursewareId?: string;
  classId?: string;
}

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const SCREENSHOT_PATTERN = /^data:image\/(?:png|jpe?g|webp);base64,/i;
const MAX_SCREENSHOT_LENGTH = 350_000;
const PUBLIC_CLASSROOM_ID = "__public_classroom__";
const MAX_ACCESS_RULES = 100;
const MAX_ACCESS_TARGET_LENGTH = 500;
const COURSEWARE_CREDIT_MS = 30 * 60_000;
const COURSEWARE_HEARTBEAT_MAX_GAP_MS = 60_000;

const EMPTY_ACCESS_POLICY: ClassroomDeviceAccessPolicy = { blacklist: [], whitelist: [] };

function normalizedPublicClassroomNumber(value: unknown): number | undefined {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(number) || number <= 0) return undefined;
  return number;
}

function publicClassroomNumberMap(
  devices: StoredClassroomDevice[],
  schoolId: string,
): Map<string, number> {
  const publicDevices = devices
    .filter((item) => item.publicClassroom && item.schoolId === schoolId)
    .sort((a, b) => a.boundAt.localeCompare(b.boundAt) || a.id.localeCompare(b.id));
  const numbers = new Map<string, number>();
  const occupied = new Set<number>();

  for (const device of publicDevices) {
    const number = normalizedPublicClassroomNumber(device.publicClassroomNumber);
    if (number === undefined || occupied.has(number)) continue;
    numbers.set(device.id, number);
    occupied.add(number);
  }

  let candidate = 1;
  for (const device of publicDevices) {
    if (numbers.has(device.id)) continue;
    while (occupied.has(candidate)) candidate += 1;
    numbers.set(device.id, candidate);
    occupied.add(candidate);
  }
  return numbers;
}

function nextPublicClassroomNumber(occupied: Set<number>): number {
  let candidate = 1;
  while (occupied.has(candidate)) candidate += 1;
  return candidate;
}

function activeAffiliation(teacher: Teacher): TeacherAffiliation | null {
  return teacher.affiliations?.find((item) => item.id === teacher.currentAffiliationId)
    || teacher.affiliations?.find((item) => item.isCurrent)
    || null;
}

function accountRole(teacher: Teacher): "teacher" | "school_admin" | "platform_admin" {
  if (isPlatformAdminAccount(teacher)) return "platform_admin";
  return activeAffiliation(teacher)?.role || teacher.role;
}

function currentSchoolId(teacher: Teacher): string | null {
  return activeAffiliation(teacher)?.schoolId || teacher.schoolId || null;
}

function assignedClassIds(teacher: Teacher): { teaching: Set<string>; homeroom: Set<string> } {
  const affiliation = activeAffiliation(teacher);
  return {
    teaching: new Set(affiliation?.teachingClassIds || teacher.teachingClassIds || []),
    homeroom: new Set(affiliation?.homeroomClassIds || teacher.homeroomClassIds || []),
  };
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function normalizeToken(token: string): string {
  const value = String(token || "").trim();
  if (value.length < 24 || value.length > 256) throw new Error("教室设备凭证无效");
  return value;
}

function normalizeInstallationId(value: unknown): string {
  const installationId = String(value || "").trim();
  if (installationId.length < 8 || installationId.length > 160) throw new Error("设备安装标识无效");
  return installationId;
}

function deviceBindingNotFoundError(): Error & { statusCode: number } {
  const error = new Error("教室一体机尚未绑定或已解绑") as Error & { statusCode: number };
  error.statusCode = 404;
  return error;
}

function findStoredByToken(token: string): StoredClassroomDevice {
  let normalized: string;
  try {
    normalized = normalizeToken(token);
  } catch {
    throw deviceBindingNotFoundError();
  }
  const hashed = tokenHash(normalized);
  const device = (db.read("classroomDevices") as StoredClassroomDevice[])
    .find((item) => item.deviceTokenHash === hashed);
  if (!device) throw deviceBindingNotFoundError();
  return device;
}

function normalizeTimeRanges(input: ClassroomDeviceTimeRange[]): ClassroomDeviceTimeRange[] {
  if (!Array.isArray(input)) throw new Error("可使用时间段格式不正确");
  if (input.length > 20) throw new Error("可使用时间段不能超过 20 个");
  return input.map((range, index) => {
    const start = String(range.start || "").trim();
    const end = String(range.end || "").trim();
    if (!TIME_PATTERN.test(start) || !TIME_PATTERN.test(end) || start >= end) {
      throw new Error("可使用时间段的起止时间不正确");
    }
    const weekdays = [...new Set((range.weekdays || []).map(Number))]
      .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
      .sort((a, b) => a - b);
    if (weekdays.length === 0) throw new Error("每个时间段至少选择一天");
    return {
      id: String(range.id || `range-${index + 1}`).slice(0, 80),
      weekdays,
      start,
      end,
    };
  });
}

function normalizeAccessRules(input: ClassroomDeviceAccessRule[], listName: string): ClassroomDeviceAccessRule[] {
  if (!Array.isArray(input)) throw new Error(`${listName}格式不正确`);
  if (input.length > MAX_ACCESS_RULES) throw new Error(`${listName}不能超过 ${MAX_ACCESS_RULES} 项`);
  const seen = new Set<string>();
  return input.map((rule, index) => {
    const kind = rule?.kind === "app" || rule?.kind === "website" ? rule.kind : null;
    if (!kind) throw new Error(`${listName}第 ${index + 1} 项类型不正确`);
    let target = String(rule?.target || "").trim();
    if (!target || target.length > MAX_ACCESS_TARGET_LENGTH) throw new Error(`${listName}第 ${index + 1} 项内容不正确`);
    if (kind === "website") {
      try {
        const url = new URL(target.includes("://") ? target : `https://${target}`);
        if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("invalid protocol");
        target = url.toString();
      } catch {
        throw new Error(`${listName}第 ${index + 1} 项网页地址不正确`);
      }
    }
    const key = `${kind}:${target.toLocaleLowerCase()}`;
    if (seen.has(key)) throw new Error(`${listName}存在重复项`);
    seen.add(key);
    const label = String(rule?.label || "").trim().slice(0, 80);
    return {
      id: String(rule?.id || `access-${index + 1}`).trim().slice(0, 80) || `access-${index + 1}`,
      kind,
      target,
      ...(label ? { label } : {}),
    };
  });
}

function normalizeAccessPolicy(input: ClassroomDeviceAccessPolicy): ClassroomDeviceAccessPolicy {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("黑白名单格式不正确");
  const blacklist = normalizeAccessRules(input.blacklist, "黑名单");
  const whitelist = normalizeAccessRules(input.whitelist, "白名单");
  const blocked = new Set(blacklist.map((rule) => `${rule.kind}:${rule.target.toLocaleLowerCase()}`));
  if (whitelist.some((rule) => blocked.has(`${rule.kind}:${rule.target.toLocaleLowerCase()}`))) {
    throw new Error("同一应用或网页不能同时加入黑名单和白名单");
  }
  return { blacklist, whitelist };
}

function scheduleAllowsUse(ranges: ClassroomDeviceTimeRange[], now = new Date()): boolean {
  if (!ranges.length) return true;
  const weekday = now.getDay();
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return ranges.some((range) => range.weekdays.includes(weekday) && range.start <= time && time < range.end);
}

function nextScheduledStart(ranges: ClassroomDeviceTimeRange[], now = new Date()): string | undefined {
  if (!ranges.length) return undefined;
  let next: Date | undefined;
  for (let offset = 0; offset <= 7; offset += 1) {
    for (const range of ranges) {
      const candidate = new Date(now);
      candidate.setDate(now.getDate() + offset);
      if (!range.weekdays.includes(candidate.getDay())) continue;
      const [hour, minute] = range.start.split(":").map(Number);
      candidate.setHours(hour, minute, 0, 0);
      if (candidate <= now) continue;
      if (!next || candidate < next) next = candidate;
    }
  }
  return next?.toISOString();
}

function publicDevice(
  stored: StoredClassroomDevice,
  permissions?: ClassroomDevicePermissions,
  now = new Date(),
): ClassroomDevice {
  const scheduled = scheduleAllowsUse(stored.allowedTimeRanges || [], now);
  const manualOverride = Boolean(stored.manualUnlockUntil && new Date(stored.manualUnlockUntil).getTime() > now.getTime());
  const allowed = scheduled || manualOverride;
  const effectiveState: ClassroomDeviceControlState = stored.controlState === "active" && !allowed
    ? "locked"
    : stored.controlState;
  const { deviceTokenHash: _deviceTokenHash, activeCoursewareSession: _activeCoursewareSession, ...safe } = stored;
  const publicClassroomNumber = stored.publicClassroom
    ? publicClassroomNumberMap(db.read("classroomDevices") as StoredClassroomDevice[], stored.schoolId).get(stored.id)
    : undefined;
  return {
    ...safe,
    publicClassroom: Boolean(stored.publicClassroom),
    ...(publicClassroomNumber !== undefined ? { publicClassroomNumber } : {}),
    allowedTimeRanges: stored.allowedTimeRanges || [],
    accessPolicy: stored.accessPolicy || EMPTY_ACCESS_POLICY,
    effectiveState,
    scheduleAllowsUse: allowed,
    ...(permissions ? { permissions } : {}),
  };
}

function managerPermissions(teacher: Teacher, device: StoredClassroomDevice): ClassroomDevicePermissions {
  const role = accountRole(teacher);
  const schoolId = currentSchoolId(teacher);
  const { teaching, homeroom } = assignedClassIds(teacher);
  const platform = role === "platform_admin";
  const schoolAdmin = role === "school_admin" && schoolId === device.schoolId;
  const homeroomTeacher = schoolId === device.schoolId && homeroom.has(device.classId);
  const subjectTeacher = schoolId === device.schoolId && teaching.has(device.classId);
  const canView = platform || schoolAdmin || homeroomTeacher || subjectTeacher;
  return {
    canView,
    canUnlock: canView,
    canLock: schoolAdmin || homeroomTeacher,
    canClose: schoolAdmin || homeroomTeacher,
    canUnbind: platform || schoolAdmin || homeroomTeacher || subjectTeacher,
    canEditSchedule: schoolAdmin,
    canEditAccessPolicy: schoolAdmin,
  };
}

function appendBindingEvent(
  device: StoredClassroomDevice,
  action: ClassroomDeviceBindingEvent["action"],
  actorId: string,
  actorName: string,
): void {
  const events = (db.read("classroomDeviceEvents") || []) as ClassroomDeviceBindingEvent[];
  const latestTime = events.reduce((latest, event) => Math.max(latest, Date.parse(event.occurredAt) || 0), 0);
  // Preserve operation order even if two actions happen within the same millisecond.
  const occurredAt = new Date(Math.max(Date.now(), latestTime + 1)).toISOString();
  const record: ClassroomDeviceBindingEvent = {
    id: genId("classroom-device-event"),
    schoolId: device.schoolId,
    deviceId: device.id,
    installationId: device.installationId,
    deviceName: device.deviceName,
    classId: device.classId,
    className: device.className,
    grade: device.grade,
    ...(device.publicClassroom ? { publicClassroom: true } : {}),
    ...(device.publicClassroomNumber !== undefined ? { publicClassroomNumber: device.publicClassroomNumber } : {}),
    action,
    boundByTeacherName: device.boundByTeacherName,
    actorId,
    actorName,
    occurredAt,
    createdAt: occurredAt,
  };
  db.update("classroomDeviceEvents", (items: ClassroomDeviceBindingEvent[] = []) => [...items, record]);
}

function requireDevicePermission(
  teacher: Teacher,
  deviceId: string,
  permission: keyof ClassroomDevicePermissions,
): StoredClassroomDevice {
  const device = (db.read("classroomDevices") as StoredClassroomDevice[]).find((item) => item.id === deviceId);
  if (!device) throw new Error("教室一体机不存在或已解绑");
  if (!managerPermissions(teacher, device)[permission]) throw new Error("无权执行该教室一体机操作");
  return device;
}

function currentClassroomContent(
  device: StoredClassroomDevice,
  classId: string,
): Omit<ClassroomDeviceSnapshot, "device" | "classroom" | "availableClassrooms"> {
  const now = new Date();
  const nowMs = now.getTime();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const lessons = (db.read("lessonCoursewares") as LessonCourseware[])
    .filter((item) => (
      item.schoolId === device.schoolId
      && item.classIds.includes(classId)
      && item.status === "published"
      && (item.lifecycleStatus || "active") === "active"
    ))
    .sort((a, b) => new Date(b.publishedAt || b.updatedAt).getTime() - new Date(a.publishedAt || a.updatedAt).getTime());
  const papers = (db.read("examPapers") || []) as ExamPaper[];
  const allHomeworks = (db.read("classroomHomeworks") as ClassroomHomework[])
    .filter((item) => (
      item.schoolId === device.schoolId
      && item.managementCategory !== "exam"
      && item.classIds.includes(classId)
      && new Date(item.publishAt).getTime() <= nowMs
    ))
    .sort((a, b) => b.assignedDate.localeCompare(a.assignedDate)
      || new Date(b.publishAt).getTime() - new Date(a.publishAt).getTime());
  const linkedHomeworks = allHomeworks.map((item) => attachHomeworkPapers(item, papers, classId));
  const homeworks = linkedHomeworks.filter((item) => (
    item.assignedDate <= today && (item.assignedEndDate || item.assignedDate) >= today
  ));
  const homeworkHistory = linkedHomeworks.filter((item) => (item.assignedEndDate || item.assignedDate) < today);
  const homeworkRecords = ((db.read("homeworkClassOverviewRecords") || []) as HomeworkClassOverviewRecord[])
    .filter((item) => item.schoolId === device.schoolId && item.classId === classId
      && (item.attendanceTaken || Boolean(item.summary?.trim()) || Boolean(item.images?.length)))
    .sort((a, b) => b.homeworkDate.localeCompare(a.homeworkDate));
  const notices = (db.read("classroomNotices") as ClassroomNotice[])
    .filter((item) => (
      item.schoolId === device.schoolId
      && item.classIds.includes(classId)
      && new Date(item.startsAt).getTime() <= nowMs
      && new Date(item.endsAt).getTime() >= nowMs
    ))
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  const students = (db.read("students") as Student[])
    .filter((item) => item.schoolId === device.schoolId && item.classId === classId && item.status === "active")
    .map((item) => ({ id: item.id, name: item.name }));
  const studentIds = new Set(students.map((student) => student.id));
  const teacherIds = new Set(lessons.map((lesson) => lesson.teacherId));
  const followedByTeacherId = new Map<string, string[]>();
  const ignoredByTeacherId = new Map<string, string[]>();
  for (const follow of db.read("studentInteractionFollows") as Array<{ teacherId: string; studentId: string }>) {
    if (!teacherIds.has(follow.teacherId) || !studentIds.has(follow.studentId)) continue;
    followedByTeacherId.set(follow.teacherId, [...(followedByTeacherId.get(follow.teacherId) || []), follow.studentId]);
  }
  for (const ignore of db.read("studentInteractionIgnores") as Array<{ teacherId: string; studentId: string }>) {
    if (!teacherIds.has(ignore.teacherId) || !studentIds.has(ignore.studentId)) continue;
    ignoredByTeacherId.set(ignore.teacherId, [...(ignoredByTeacherId.get(ignore.teacherId) || []), ignore.studentId]);
  }
  const studentAttentionByTeacherId = Object.fromEntries([...teacherIds].map((teacherId) => [teacherId, {
    followedStudentIds: followedByTeacherId.get(teacherId) || [],
    ignoredStudentIds: ignoredByTeacherId.get(teacherId) || [],
    highlightFollowedHomeworkStudents: (db.read("teachers") as Teacher[]).find((item) => item.id === teacherId)
      ?.highlightFollowedHomeworkStudents !== false,
  }]));
  return { lessons, homeworks, homeworkHistory, homeworkRecords, homeworkAnswers: classroomHomeworkAnswers(device.schoolId, classId), notices, students, studentAttentionByTeacherId };
}

function availableClassroomsForDevice(device: StoredClassroomDevice): SchoolClass[] {
  const classes = (db.read("schoolClasses") as SchoolClass[])
    .filter((item) => item.schoolId === device.schoolId && item.status !== "deleted" && item.status !== "graduated")
    .sort((a, b) => `${a.grade}${a.name}`.localeCompare(`${b.grade}${b.name}`, "zh-CN"));
  if (device.publicClassroom) return classes;
  return classes.filter((item) => item.id === device.classId);
}

function classroomForDevice(device: StoredClassroomDevice, requestedClassId?: string): SchoolClass {
  const available = availableClassroomsForDevice(device);
  const classroom = device.publicClassroom
    ? available.find((item) => item.id === requestedClassId) || available[0]
    : available[0];
  if (!classroom) {
    throw new Error(device.publicClassroom
      ? "该校暂无可用于公共教室的班级"
      : "绑定的班级已不可用，请联系管理员重新绑定");
  }
  if (device.publicClassroom && requestedClassId && classroom.id !== requestedClassId) {
    throw new Error("所选班级不属于当前公共教室学校");
  }
  return classroom;
}


function localDateValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function recordActualTeaching(
  courseware: LessonCourseware,
  classId: string,
  startedAt: string,
  completedAt: string,
): void {
  const date = localDateValue(new Date(startedAt));
  db.update("teachers", (items: Teacher[]) => items.map((teacher) => {
    if (teacher.id !== courseware.teacherId) return teacher;
    const stored = teacher.teachingPlan;
    const actualRecords = Array.isArray(stored?.actualRecords) ? stored.actualRecords : [];
    if (actualRecords.some((record) => (
      record.date === date
      && record.coursewareId === courseware.id
      && record.classId === classId
    ))) return teacher;
    const record: TeacherTeachingActualRecord = {
      date,
      coursewareId: courseware.id,
      coursewareTitle: courseware.title,
      classId,
      startedAt,
      completedAt,
    };
    const teachingPlan: TeacherTeachingPlan = {
      ...(stored || {}),
      history: stored?.history || [],
      actualRecords: [...actualRecords, record],
    };
    return { ...teacher, teachingPlan };
  }));
}

function nextCoursewareSession(
  device: StoredClassroomDevice,
  input: ClassroomDeviceHeartbeatInput,
  now: Date,
): ClassroomCoursewareSession | undefined {
  const coursewareId = String(input.coursewareId || "").trim();
  const classId = String(input.classId || "").trim();
  if (!coursewareId || !classId) return undefined;
  if (!availableClassroomsForDevice(device).some((item) => item.id === classId)) return undefined;
  const courseware = (db.read("lessonCoursewares") as LessonCourseware[]).find((item) => (
    item.id === coursewareId
    && item.schoolId === device.schoolId
    && item.classIds.includes(classId)
    && item.status === "published"
    && (item.lifecycleStatus || "active") === "active"
  ));
  if (!courseware) return undefined;
  const nowIso = now.toISOString();
  const previous = device.activeCoursewareSession;
  const continues = previous?.coursewareId === courseware.id
    && previous.classId === classId
    && previous.teacherId === courseware.teacherId
    && now.getTime() - new Date(previous.lastSeenAt).getTime() <= COURSEWARE_HEARTBEAT_MAX_GAP_MS;
  const session: ClassroomCoursewareSession = continues
    ? { ...previous, lastSeenAt: nowIso }
    : {
        coursewareId: courseware.id,
        classId,
        teacherId: courseware.teacherId,
        startedAt: nowIso,
        lastSeenAt: nowIso,
      };
  if (
    !session.creditedAt
    && now.getTime() - new Date(session.startedAt).getTime() >= COURSEWARE_CREDIT_MS
  ) {
    recordActualTeaching(courseware, classId, session.startedAt, nowIso);
    session.creditedAt = nowIso;
  }
  return session;
}

export const classroomDeviceService = {
  async recordClassroomQuestionProgress(deviceToken: string, input: ClassroomQuestionProgressInput) {
    const device = findStoredByToken(deviceToken);
    const classroom = classroomForDevice(device, input?.classId);
    if (classroom.id !== input?.classId) throw new Error("无权记录其他班级的答题情况");
    return recordClassroomQuestionProgress(input, device.schoolId);
  },
  async listPublicClassroomNumbers(schoolIdInput: string): Promise<number[]> {
    await delay(20);
    const schoolId = String(schoolIdInput || "").trim();
    if (!schoolId) throw new Error("请选择学校");
    const schoolExists = (db.read("schools") as Array<{ id: string }>).some((item) => item.id === schoolId);
    if (!schoolExists) throw new Error("学校不存在或已不可用");
    const numbers = publicClassroomNumberMap(db.read("classroomDevices") as StoredClassroomDevice[], schoolId);
    return [...numbers.values()].sort((a, b) => a - b);
  },

  async getDeviceSession(deviceToken: string) {
    await delay(30);
    const device = findStoredByToken(deviceToken);
    const classroom = classroomForDevice(device);
    return {
      device: publicDevice(device),
      classroom,
      availableClassrooms: availableClassroomsForDevice(device),
    };
  },

  async getClassroomSnapshot(deviceToken: string, requestedClassId?: string): Promise<ClassroomDeviceSnapshot> {
    await delay(40);
    const device = findStoredByToken(deviceToken);
    const classroom = classroomForDevice(device, requestedClassId);
    return {
      device: publicDevice(device),
      classroom,
      availableClassrooms: availableClassroomsForDevice(device),
      ...currentClassroomContent(device, classroom.id),
    };
  },

  /** 设备令牌只可读取所在班级已发布课件明确关联的结构板书。 */
  async getLinkedBoards(deviceToken: string, classId: string, coursewareId: string): Promise<BoardDocument[]> {
    const device = findStoredByToken(deviceToken);
    const classroom = classroomForDevice(device, classId);
    if (classroom.id !== classId) throw new Error("当前设备无权访问该班级");
    const lesson = (db.read("lessonCoursewares") as LessonCourseware[])
      .find((item) => item.id === coursewareId
        && item.schoolId === device.schoolId
        && item.classIds.includes(classroom.id)
        && item.status === "published"
        && (item.lifecycleStatus || "active") === "active");
    if (!lesson) throw new Error("当前教室无权访问该课件板书");
    const ids = new Set(lesson.boardIds || []);
    return (db.read("boards") as BoardDocument[])
      .filter((item) => ids.has(item.id) && item.kind === "structure"
        && item.teacherId === lesson.teacherId && item.schoolId === lesson.schoolId);
  },

  async reportHeartbeat(deviceToken: string, input: ClassroomDeviceHeartbeatInput = {}) {
    const device = findStoredByToken(deviceToken);
    const nowDate = new Date();
    const now = nowDate.toISOString();
    const activeCoursewareSession = nextCoursewareSession(device, input, nowDate);
    const path = String(input.path || device.currentPage?.path || "/classroom").slice(0, 500);
    const title = String(input.title || device.currentPage?.title || "教室首页").slice(0, 200);
    const screenshot = typeof input.screenshot === "string"
      && input.screenshot.length <= MAX_SCREENSHOT_LENGTH
      && SCREENSHOT_PATTERN.test(input.screenshot)
      ? input.screenshot
      : device.currentPage?.screenshot;
    const currentPage: ClassroomDeviceCurrentPage = {
      path,
      title,
      ...(screenshot ? { screenshot } : {}),
      updatedAt: now,
    };
    db.update("classroomDevices", (items: StoredClassroomDevice[]) => items.map((item) => (
      item.id === device.id
        ? { ...item, lastSeenAt: now, currentPage, activeCoursewareSession, updatedAt: now }
        : item
    )));
    const updated = { ...device, lastSeenAt: now, currentPage, activeCoursewareSession, updatedAt: now };
    return publicDevice(updated);
  },

  async clearInstallationBinding(installationIdInput: string): Promise<boolean> {
    await delay(30);
    const installationId = normalizeInstallationId(installationIdInput);
    const devices = db.read("classroomDevices") as StoredClassroomDevice[];
    const exists = devices.some((item) => item.installationId === installationId);
    if (!exists) return false;
    // The installation self-service flow also counts as an unbinding operation.
    for (const device of devices.filter((item) => item.installationId === installationId)) {
      appendBindingEvent(device, "unbind", "self-service", "设备自助解绑");
    }
    db.update("classroomDevices", (items: StoredClassroomDevice[]) => (
      items.filter((item) => item.installationId !== installationId)
    ));
    return true;
  },

  async bindDevice(input: ClassroomDeviceBindInput): Promise<ClassroomDevice> {
    await delay(80);
    maybeThrowError();
    const requestedSchoolId = String(input.schoolId || "").trim();
    if (!requestedSchoolId) throw new Error("请选择学校");
    const school = (db.read("schools") as Array<{ id: string; name: string }>).find((item) => item.id === requestedSchoolId);
    if (!school) throw new Error("学校不存在或已不可用");
    const publicClassroom = Boolean(input.publicClassroom);
    let classroom: SchoolClass | undefined;
    let bindingSchoolId = requestedSchoolId;
    if (publicClassroom) {
      classroom = (db.read("schoolClasses") as SchoolClass[])
        .find((item) => item.schoolId === bindingSchoolId && item.status !== "deleted" && item.status !== "graduated");
      if (!classroom) throw new Error("该校暂无可用于公共教室的班级");
    } else {
      classroom = (db.read("schoolClasses") as SchoolClass[]).find((item) => item.id === input.classId);
      if (!classroom || classroom.status === "deleted" || classroom.status === "graduated") {
        throw new Error("班级不存在或已不可用");
      }
      bindingSchoolId = classroom.schoolId;
      if (bindingSchoolId !== requestedSchoolId) {
        throw new Error("所选班级不属于所选学校");
      }
    }

    const token = normalizeToken(input.deviceToken);
    const installationId = normalizeInstallationId(input.installationId);
    const devices = db.read("classroomDevices") as StoredClassroomDevice[];
    const existing = devices.find((item) => item.installationId === installationId);
    if (existing) throw new Error("本机已绑定，请联系学校管理员解绑后重新绑定");
    if (!publicClassroom) {
      const occupied = devices.find((item) => (
        !item.publicClassroom
        && item.classId === classroom?.id
      ));
      if (occupied) throw new Error("该班级教室已绑定其他一体机，请先在“我的教室”中解绑");
    }

    const occupiedPublicNumbers = new Set(publicClassroomNumberMap(devices, bindingSchoolId).values());
    let publicClassroomNumber: number | undefined;
    if (publicClassroom) {
      if (input.publicClassroomNumber !== undefined) {
        publicClassroomNumber = normalizedPublicClassroomNumber(input.publicClassroomNumber);
        if (publicClassroomNumber === undefined) throw new Error("公共教室编号必须为正整数");
      } else {
        publicClassroomNumber = nextPublicClassroomNumber(occupiedPublicNumbers);
      }
      if (occupiedPublicNumbers.has(publicClassroomNumber)) {
        throw new Error(`公共教室 ${publicClassroomNumber} 号已绑定，请选择其他编号`);
      }
    }

    const now = new Date().toISOString();
    const classId = publicClassroom ? PUBLIC_CLASSROOM_ID : classroom.id;
    const className = publicClassroom ? "公共班级" : classroom.name;
    const grade = publicClassroom ? "公共教室" : classroom.grade;
    const defaultDeviceName = publicClassroom
      ? `公共教室 ${publicClassroomNumber} 号一体机`
      : `${classroom.grade}${classroom.name}一体机`;
    const record: StoredClassroomDevice = {
      id: genId("classroom-device"),
      schoolId: bindingSchoolId,
      classId,
      schoolName: school?.name || "学校",
      className,
      grade,
      publicClassroom,
      ...(publicClassroomNumber !== undefined ? { publicClassroomNumber } : {}),
      deviceName: String(input.deviceName || defaultDeviceName).trim().slice(0, 80) || defaultDeviceName,
      installationId,
      deviceTokenHash: tokenHash(token),
      boundByTeacherId: "self-service",
      boundByTeacherName: "设备自助绑定",
      boundAt: now,
      controlState: "active",
      allowedTimeRanges: [],
      accessPolicy: EMPTY_ACCESS_POLICY,
      lastSeenAt: now,
      updatedAt: now,
    };
    db.update("classroomDevices", (items: StoredClassroomDevice[]) => [
      ...items.filter((item) => item.id !== record.id),
      record,
    ]);
    appendBindingEvent(record, "bind", record.boundByTeacherId, record.boundByTeacherName);
    return publicDevice(record);
  },

  async listManagedDevices(targetSchoolId: string | undefined, teacher: Teacher): Promise<ClassroomDevice[]> {
    await delay(50);
    const role = accountRole(teacher);
    const schoolId = currentSchoolId(teacher);
    if (!schoolId && role !== "platform_admin") return [];
    if (role !== "platform_admin" && targetSchoolId && targetSchoolId !== schoolId) {
      throw new Error("无权查看其他学校的一体机");
    }
    const requestedSchoolId = role === "platform_admin" ? targetSchoolId : schoolId || undefined;
    return (db.read("classroomDevices") as StoredClassroomDevice[])
      .filter((device) => !requestedSchoolId || device.schoolId === requestedSchoolId)
      .map((device) => ({ device, permissions: managerPermissions(teacher, device) }))
      .filter(({ permissions }) => permissions.canView)
      .map(({ device, permissions }) => publicDevice(device, permissions))
      .sort((a, b) => `${a.grade}${a.className}`.localeCompare(`${b.grade}${b.className}`, "zh-CN"));
  },

  async listBindingHistory(targetSchoolId: string | undefined, teacher: Teacher): Promise<ClassroomDeviceBindingEvent[]> {
    const role = accountRole(teacher);
    const schoolId = currentSchoolId(teacher);
    if (role !== "platform_admin" && role !== "school_admin") {
      throw new Error("仅学校管理员可以查看一体机绑定记录");
    }
    if (role !== "platform_admin" && targetSchoolId && targetSchoolId !== schoolId) {
      throw new Error("无权查看其他学校的绑定记录");
    }
    const requestedSchoolId = role === "platform_admin" ? targetSchoolId : schoolId;
    if (!requestedSchoolId) return [];
    return ((db.read("classroomDeviceEvents") || []) as ClassroomDeviceBindingEvent[])
      .filter((event) => event.schoolId === requestedSchoolId)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.id.localeCompare(a.id))
      .slice(0, 100);
  },

  async unlockDevice(deviceId: string, teacher: Teacher): Promise<ClassroomDevice> {
    const device = requireDevicePermission(teacher, deviceId, "canUnlock");
    const now = new Date().toISOString();
    const nowDate = new Date();
    const manualUnlockUntil = scheduleAllowsUse(device.allowedTimeRanges || [], nowDate)
      ? undefined
      : nextScheduledStart(device.allowedTimeRanges || [], nowDate);
    const updated = { ...device, controlState: "active" as const, manualUnlockUntil, updatedAt: now };
    db.update("classroomDevices", (items: StoredClassroomDevice[]) => items.map((item) => item.id === deviceId ? updated : item));
    return publicDevice(updated, managerPermissions(teacher, updated));
  },

  async lockDevice(deviceId: string, teacher: Teacher): Promise<ClassroomDevice> {
    const device = requireDevicePermission(teacher, deviceId, "canLock");
    const now = new Date().toISOString();
    const updated = { ...device, controlState: "locked" as const, manualUnlockUntil: undefined, updatedAt: now };
    db.update("classroomDevices", (items: StoredClassroomDevice[]) => items.map((item) => item.id === deviceId ? updated : item));
    return publicDevice(updated, managerPermissions(teacher, updated));
  },

  async closeDevice(deviceId: string, teacher: Teacher): Promise<ClassroomDevice> {
    const device = requireDevicePermission(teacher, deviceId, "canClose");
    const now = new Date().toISOString();
    const updated = { ...device, controlState: "closed" as const, manualUnlockUntil: undefined, updatedAt: now };
    db.update("classroomDevices", (items: StoredClassroomDevice[]) => items.map((item) => item.id === deviceId ? updated : item));
    return publicDevice(updated, managerPermissions(teacher, updated));
  },

  async updateDeviceSchedule(
    deviceId: string,
    ranges: ClassroomDeviceTimeRange[],
    teacher: Teacher,
  ): Promise<ClassroomDevice> {
    const device = requireDevicePermission(teacher, deviceId, "canEditSchedule");
    const allowedTimeRanges = normalizeTimeRanges(ranges);
    const now = new Date().toISOString();
    const updated = { ...device, allowedTimeRanges, manualUnlockUntil: undefined, updatedAt: now };
    db.update("classroomDevices", (items: StoredClassroomDevice[]) => items.map((item) => item.id === deviceId ? updated : item));
    return publicDevice(updated, managerPermissions(teacher, updated));
  },

  async updateDeviceAccessPolicy(
    deviceId: string,
    policy: ClassroomDeviceAccessPolicy,
    teacher: Teacher,
  ): Promise<ClassroomDevice> {
    const device = requireDevicePermission(teacher, deviceId, "canEditAccessPolicy");
    const accessPolicy = normalizeAccessPolicy(policy);
    const now = new Date().toISOString();
    const updated = { ...device, accessPolicy, updatedAt: now };
    db.update("classroomDevices", (items: StoredClassroomDevice[]) => items.map((item) => item.id === deviceId ? updated : item));
    return publicDevice(updated, managerPermissions(teacher, updated));
  },

  async unbindDevice(deviceId: string, teacher: Teacher): Promise<void> {
    const device = requireDevicePermission(teacher, deviceId, "canUnbind");
    appendBindingEvent(device, "unbind", teacher.id, teacher.name);
    db.update("classroomDevices", (items: StoredClassroomDevice[]) => items.filter((item) => item.id !== deviceId));
  },
};
