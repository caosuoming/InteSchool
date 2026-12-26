import { createHash } from "node:crypto";
import type { AppState } from "./types.js";
import { isTrashed } from "./domain/resource-recycle-bin.js";

export const CLASSROOM_DEVICE_COOKIE = "inteschool_classroom_device";
export const CLASSROOM_DEVICE_COOKIE_MAX_AGE = 365 * 86400;

export interface ClassroomDeviceRpcInput {
  service: string;
  method: string;
  args: unknown[];
}

interface ClassroomDeviceIdentity {
  schoolId: string;
  classId: string;
  publicClassroom?: boolean;
}

export function classroomDeviceTokenFromRpc(input: ClassroomDeviceRpcInput): string | null {
  if (input.service !== "classroomDevice") return null;
  if (["getDeviceSession", "getClassroomSnapshot", "getHomeworkAnswers", "reportHeartbeat", "recordClassroomQuestionProgress"].includes(input.method)) {
    return typeof input.args[0] === "string" ? input.args[0] : null;
  }
  if (input.method !== "bindDevice") return null;
  const bindInput = input.args[0];
  if (!bindInput || typeof bindInput !== "object" || Array.isArray(bindInput)) return null;
  const deviceToken = (bindInput as Record<string, unknown>).deviceToken;
  return typeof deviceToken === "string" ? deviceToken : null;
}

function referencesStoredFile(value: unknown, fileId: string, depth = 0): boolean {
  if (depth > 12 || value === null || value === undefined) return false;
  const prefix = `/api/files/${fileId}`;
  if (typeof value === "string") return value.includes(prefix);
  if (Array.isArray(value)) return value.some((item) => referencesStoredFile(item, fileId, depth + 1));
  if (typeof value !== "object") return false;
  return Object.values(value as Record<string, unknown>)
    .some((item) => referencesStoredFile(item, fileId, depth + 1));
}

function classroomDeviceForToken(
  state: AppState,
  token: string | undefined,
): ClassroomDeviceIdentity | null {
  if (!token || token.length < 24 || token.length > 256) return null;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  return ((state.classroomDevices || []) as Array<ClassroomDeviceIdentity & { deviceTokenHash: string }>)
    .find((item) => item.deviceTokenHash === tokenHash) || null;
}

export function isClassroomDeviceTokenValid(state: AppState, token: string | undefined): boolean {
  return classroomDeviceForToken(state, token) !== null;
}

export function canClassroomDeviceReadFile(
  state: AppState,
  token: string | undefined,
  fileId: string,
): boolean {
  const device = classroomDeviceForToken(state, token);
  if (!device) return false;

  const now = Date.now();
  const publicClassIds = device.publicClassroom
    ? new Set(((state.schoolClasses || []) as Array<Record<string, unknown>>)
      .filter((item) => (
        item.schoolId === device.schoolId
        && (!item.status || item.status === "active")
        && typeof item.id === "string"
      ))
      .map((item) => item.id as string))
    : null;
  const assignedToDevice = (classIds: unknown) => Array.isArray(classIds)
    && (device.publicClassroom
      ? classIds.some((classId) => typeof classId === "string" && publicClassIds?.has(classId))
      : classIds.includes(device.classId));
  const lessons = ((state.lessonCoursewares || []) as Array<Record<string, unknown>>).filter((item) => (
    item.schoolId === device.schoolId
    && assignedToDevice(item.classIds)
    && item.status === "published"
    && (!item.lifecycleStatus || item.lifecycleStatus === "active")
  ));
  const homeworks = ((state.classroomHomeworks || []) as Array<Record<string, unknown>>).filter((item) => (
    item.schoolId === device.schoolId
    && assignedToDevice(item.classIds)
    && typeof item.publishAt === "string"
    && new Date(item.publishAt).getTime() <= now
  ));
  const homeworkImages = ((state.homeworkClassOverviewRecords || []) as Array<Record<string, unknown>>)
    .filter((item) => item.schoolId === device.schoolId && assignedToDevice([item.classId]))
    .flatMap((item) => Array.isArray(item.images) ? item.images : []);
  const linkedPapers = ((state.examPapers || []) as Array<Record<string, unknown>>).filter((paper) =>
    paper.schoolId === device.schoolId && !isTrashed(paper) && homeworks.some((homework) =>
      Array.isArray(homework.examPaperIds) && homework.examPaperIds.includes(paper.id)
      && Array.isArray(homework.classIds) && Array.isArray(paper.classIds)
      && homework.classIds.some((classId) => assignedToDevice([classId]) && (paper.classIds as unknown[]).includes(classId))));
  const paperQuestionFiles = linkedPapers.flatMap((paper) =>
    (Array.isArray(paper.questions) ? paper.questions : []).map((question) => ({
      stem: question?.stem, options: question?.options,
    })));
  return [...lessons, ...homeworks, ...paperQuestionFiles].some((record) => referencesStoredFile(record, fileId))
    || homeworkImages.some((image) => image && typeof image === "object"
      && (image as { id?: unknown }).id === fileId
      && (image as { url?: unknown }).url === `/api/files/${fileId}`);
}
