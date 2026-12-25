import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { DatabaseStore } from "../database.js";
import type { ServerConfig } from "../config.js";
import type { AppState, SessionUser, TeacherRecord } from "../types.js";
import { withSerializedState } from "../rpc.js";
import { generateSchoolCode } from "../lib/school-code.js";
import { backfillResourceSubjects } from "../lib/resource-subject.js";
import { canManageTeachingProfiles } from "../../src/lib/teaching-profile-permissions.js";
import { isPlatformAdminAccount } from "../../src/lib/platform-admin.js";
import { SUBJECT_OPTIONS } from "../../src/lib/education.js";
import { normalizeTeacherRoles, TEACHER_ROLES } from "../../src/lib/teacher-roles.js";
import type { PlatformAccessSettings, TeacherRole } from "../../src/types/index.js";
import {
  createNotificationInState,
  createNotificationsInState,
  platformAdminTeacherIds,
  schoolReviewTeacherIds,
} from "../domain/notification.js";

export const SESSION_COOKIE = "inteschool_session";

function normalizePhone(value: string): string {
  return value.trim().replace(/[\s()-]/g, "").replace(/^\+86/, "");
}

const loginIdentifierSchema = z.string().trim().min(1).max(254).refine((value) => (
  z.string().email().safeParse(value).success || /^1[3-9]\d{9}$/.test(normalizePhone(value))
), "请输入有效的邮箱或手机号");

const loginSchema = z.object({
  identifier: loginIdentifierSchema.optional(),
  email: loginIdentifierSchema.optional(),
  phone: loginIdentifierSchema.optional(),
  password: z.string().min(1).max(128),
}).superRefine((input, context) => {
  if (!input.identifier && !input.email && !input.phone) {
    context.addIssue({
      code: "custom",
      path: ["identifier"],
      message: "请输入邮箱或手机号",
    });
  }
}).transform((input) => ({
  identifier: input.identifier || input.email || input.phone || "",
  password: input.password,
}));

const phoneSchema = z.string().transform(normalizePhone).refine(
  (value) => /^1[3-9]\d{9}$/.test(value),
  "请输入有效的中国大陆手机号",
);

const optionalEmailSchema = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().trim().email().max(254).optional(),
);

const schoolDraftSchema = z.object({
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().min(2).max(24).regex(/^[A-Za-z0-9_-]+$/).optional(),
  city: z.string().trim().min(2).max(50),
  description: z.string().trim().max(300).optional().default(""),
});

const teachingFieldsSchema = z.object({
  subject: z.string().trim().min(1).max(50),
  teachingGrades: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
  teachingClassIds: z.array(z.string().min(1).max(100)).max(100).default([]),
  homeroomClassIds: z.array(z.string().min(1).max(100)).max(20).default([]),
});

const registerSchema = z.object({
  email: optionalEmailSchema,
  password: z.string().min(10).max(128),
  name: z.string().trim().min(2).max(50),
  phone: phoneSchema,
  schoolId: z.string().min(1).max(100).optional(),
  newSchool: schoolDraftSchema.optional(),
  subject: teachingFieldsSchema.shape.subject,
  teachingGrades: teachingFieldsSchema.shape.teachingGrades,
  teachingClassIds: teachingFieldsSchema.shape.teachingClassIds,
  roles: z.array(z.enum(TEACHER_ROLES)).min(1).max(TEACHER_ROLES.length).optional().default(["teacher"]),
  requestSchoolAdmin: z.boolean().optional().default(false),
}).refine((input) => !(input.schoolId && input.newSchool), {
  message: "不能同时选择已有学校和创建新学校",
}).transform((input) => ({ ...input, roles: normalizeTeacherRoles(input.roles) }));

const registrationAuthorizationSchema = z.object({
  phone: phoneSchema,
  kind: z.enum(["admin", "guarantee"]),
  schoolId: z.string().min(1).max(100).optional(),
});

const emailBindingSchema = z.object({
  email: z.string().trim().email().max(254),
});

const applicationSchema = z.object({
  schoolId: z.string().min(1).max(100),
  employeeNo: z.string().trim().max(100).optional().default(""),
  subjects: z.array(z.string().trim().min(1).max(50)).min(1).max(20).optional(),
  subject: z.string().trim().min(1).max(50).optional(),
  teachingGrades: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
  teachingClassIds: z.array(z.string().min(1).max(100)).max(100).default([]),
  position: z.string().trim().max(50).optional().default(""),
  roles: z.array(z.enum(TEACHER_ROLES)).min(1).max(TEACHER_ROLES.length).optional().default(["teacher"]),
  proofFileId: z.string().uuid().optional(),
  requestSchoolAdmin: z.boolean().optional().default(false),
}).superRefine((input, context) => {
  if (!input.subjects?.length && !input.subject) {
    context.addIssue({
      code: "custom",
      path: ["subjects"],
      message: "请至少选择一个任教学科",
    });
  }
}).transform((input) => {
  const subjects = [...new Set(input.subjects?.length ? input.subjects : [input.subject!])];
  return {
    ...input,
    subjects,
    subject: subjects[0],
    roles: normalizeTeacherRoles(input.roles),
  };
});

const profileSchema = z.object({
  nickname: z.string().trim().min(1).max(20).optional(),
  subject: z.string().trim().min(1).max(50).optional(),
  teachingGrades: z.array(z.string().trim().min(1).max(30)).max(20).optional(),
  teachingClassIds: z.array(z.string().min(1).max(100)).max(100).optional(),
  knowledgeTreeEnabled: z.object({
    chapter: z.boolean().optional(),
    knowledge: z.boolean().optional(),
    method: z.boolean().optional(),
    error: z.boolean().optional(),
  }).strict().optional(),
}).refine((input) => Object.values(input).some((value) => value !== undefined), {
  message: "至少需要修改一项资料",
});

const adminApplicationSchema = z.object({
  reason: z.string().trim().min(5).max(300),
});

const roleApplicationSchema = z.object({
  roles: z.array(z.enum(TEACHER_ROLES)).min(1).max(TEACHER_ROLES.length),
  reason: z.string().trim().min(5).max(300),
}).transform((input) => ({ ...input, roles: normalizeTeacherRoles(input.roles) }));

const roleReviewSchema = z.object({
  approved: z.boolean(),
  approvedRoles: z.array(z.enum(TEACHER_ROLES)).min(1).max(TEACHER_ROLES.length - 1)
    .refine((roles) => roles.every((role) => role !== "teacher"), "基础教师角色无需申请").optional(),
}).refine((input) => input.approved || input.approvedRoles === undefined, {
  message: "拒绝申请时不能修改审核内容",
});

const permissionFieldsBaseSchema = z.object({
  roles: z.array(z.enum(TEACHER_ROLES)).min(1).max(TEACHER_ROLES.length),
  subjects: z.array(z.string().trim().min(1).max(50)).min(1).max(20).optional(),
  teachingClassIds: z.array(z.string().min(1).max(100)).max(100),
  homeroomClassIds: z.array(z.string().min(1).max(100)).max(20),
  position: z.string().trim().max(50),
});

const permissionFieldsSchema = permissionFieldsBaseSchema.transform((input) => ({ ...input, roles: normalizeTeacherRoles(input.roles) }));

const permissionApplicationSchema = permissionFieldsBaseSchema.extend({
  reason: z.string().trim().min(5).max(300),
}).transform((input) => ({ ...input, roles: normalizeTeacherRoles(input.roles) }));

const permissionReviewSchema = z.object({
  approved: z.boolean(),
  adjustments: permissionFieldsSchema.optional(),
});

type PermissionFields = z.infer<typeof permissionFieldsSchema>;

function permissionFieldsFor(teacher: TeacherRecord, schoolId: string): PermissionFields {
  const affiliation = teacher.affiliations.find((item) => item.schoolId === schoolId);
  if (!affiliation) throw new Error("教师已不属于该学校");
  const roles = Array.isArray(affiliation.assignedRoles) && affiliation.assignedRoles.length
    ? affiliation.assignedRoles : affiliation.roles;
  return {
    roles: normalizeTeacherRoles((Array.isArray(roles) ? roles : ["teacher"])
      .filter((role): role is TeacherRole => TEACHER_ROLES.includes(role as TeacherRole))),
    subjects: Array.isArray(affiliation.subjects) && affiliation.subjects.length
      ? affiliation.subjects.filter((subject): subject is string => typeof subject === "string")
      : [String(affiliation.subject || teacher.subject)],
    teachingClassIds: Array.isArray(affiliation.teachingClassIds) ? affiliation.teachingClassIds as string[] : [],
    homeroomClassIds: Array.isArray(affiliation.homeroomClassIds) ? affiliation.homeroomClassIds as string[] : [],
    position: typeof affiliation.position === "string" ? affiliation.position : "",
  };
}

function normalizedPermissionFields(fields: PermissionFields): PermissionFields {
  return {
    ...fields,
    subjects: fields.subjects ? [...new Set(fields.subjects)] : undefined,
    roles: normalizeTeacherRoles([
      ...fields.roles,
      ...(fields.homeroomClassIds.length > 0 ? ["headTeacher" as TeacherRole] : []),
    ]),
    teachingClassIds: [...new Set(fields.teachingClassIds)],
    homeroomClassIds: [...new Set(fields.homeroomClassIds)],
  };
}

function applyPermissionFields(state: AppState, teacherIndex: number, schoolId: string, fields: PermissionFields): void {
  const teacher = state.teachers[teacherIndex];
  const inheritedRoles = (state.organizationDepartments as Array<{
    schoolId: string; leaderId?: string; roles?: TeacherRole[];
  }> || []).filter((item) => item.schoolId === schoolId && item.leaderId === teacher.id)
    .flatMap((item) => item.roles || []);
  const roles = normalizeTeacherRoles([...fields.roles, ...inheritedRoles]);
  const affiliations = teacher.affiliations.map((item) => item.schoolId === schoolId
    ? {
      ...item, assignedRoles: fields.roles, roles,
      ...(fields.subjects ? { subjects: fields.subjects, subject: fields.subjects.includes(String(item.subject))
        ? item.subject : fields.subjects[0] } : {}),
      teachingClassIds: fields.teachingClassIds,
      homeroomClassIds: fields.homeroomClassIds,
      position: fields.position,
    } : item);
  const active = affiliations.find((item) => item.id === teacher.currentAffiliationId)
    || affiliations.find((item) => item.isCurrent);
  state.teachers[teacherIndex] = {
    ...teacher, affiliations,
    ...(active?.schoolId === schoolId ? {
      roles,
      ...(fields.subjects ? { subjects: fields.subjects, subject: String(active?.subject || fields.subjects[0]) } : {}),
      teachingClassIds: fields.teachingClassIds,
      homeroomClassIds: fields.homeroomClassIds,
      position: fields.position,
    } : {}),
  };
}

const managedTeachingProfileSchema = z.object({
  subjects: z.array(z.string().trim().min(1).max(50)).min(1).max(20).optional(),
  subject: z.string().trim().min(1).max(50).optional(),
  teachingGrades: z.array(z.string().trim().min(1).max(30)).max(20).optional(),
  teachingClassIds: z.array(z.string().min(1).max(100)).max(100).optional(),
  homeroomClassIds: z.array(z.string().min(1).max(100)).max(20).optional(),
}).refine((input) => Object.values(input).some((value) => value !== undefined), {
  message: "至少需要修改一项教学资料",
});

function migrateKnowledgeTreePreferences(teacher: TeacherRecord): TeacherRecord {
  const legacy = teacher.knowledgeTreeEnabled as Record<string, boolean> | undefined;
  if (!legacy || teacher.knowledgeTreeEnabledBySubject) return teacher;
  const active = teacher.affiliations.find((item) => item.id === teacher.currentAffiliationId)
    || teacher.affiliations.find((item) => item.isCurrent);
  const subject = String(active?.subject || teacher.subject || "").trim();
  return { ...teacher, knowledgeTreeEnabledBySubject: { [subject]: { ...legacy } } };
}

export function publicTeacher(teacher: TeacherRecord): TeacherRecord {
  const copy = structuredClone(teacher);
  delete copy.password;
  delete copy.wechatOpenId;
  delete copy.wechatUnionId;
  delete copy.wecomUserId;
  delete copy.wecomCorpId;
  return copy;
}

function activeRole(teacher: TeacherRecord): string {
  const affiliation = teacher.affiliations?.find((item) => item.id === teacher.currentAffiliationId)
    || teacher.affiliations?.find((item) => item.isCurrent);
  return typeof affiliation?.role === "string" ? affiliation.role : teacher.role;
}

function platformAccessSettings(state: AppState): PlatformAccessSettings {
  const record = (state.platformAccessSettings as Array<Record<string, unknown>> | undefined)?.[0];
  return {
    registrationMode: record?.registrationMode === "authorized" ? "authorized" : "open",
    schoolCreationMode: record?.schoolCreationMode === "open" ? "open" : "review",
  };
}

function requireAdmin(teacher: TeacherRecord): void {
  if (activeRole(teacher) !== "school_admin" && !isPlatformAdminAccount(teacher)) {
    throw new Error("该操作需要学校管理员权限");
  }
}

function requireTeachingProfileManager(teacher: TeacherRecord): void {
  const affiliation = teacher.affiliations?.find((item) => item.id === teacher.currentAffiliationId)
    || teacher.affiliations?.find((item) => item.isCurrent)
    || null;
  if (!canManageTeachingProfiles(teacher, affiliation)) {
    throw new Error("该操作需要年级组长、教务主任、副校长、校长或学校管理员权限");
  }
}

function activeAffiliation(teacher: TeacherRecord): Record<string, unknown> | null {
  return teacher.affiliations?.find((item) => item.id === teacher.currentAffiliationId)
    || teacher.affiliations?.find((item) => item.isCurrent)
    || null;
}

function activeTeacherRoles(teacher: TeacherRecord): string[] {
  const affiliation = activeAffiliation(teacher);
  return Array.isArray(affiliation?.roles)
    ? affiliation.roles.filter((role): role is string => typeof role === "string")
    : teacher.roles;
}

function notifySchoolReviewers(
  state: AppState,
  schoolId: string,
  applicantTeacherId: string,
  input: {
    title: string;
    content: string;
    actionUrl: string;
  },
  includePlatformAdmins = true,
): void {
  const recipients = schoolReviewTeacherIds(state.teachers, schoolId, includePlatformAdmins)
    .filter((teacherId) => teacherId !== applicantTeacherId);
  createNotificationsInState(state, recipients, {
    type: "admin",
    ...input,
  });
}

function notifyPlatformReviewers(
  state: AppState,
  applicantTeacherId: string,
  input: {
    title: string;
    content: string;
    actionUrl: string;
  },
): void {
  const recipients = platformAdminTeacherIds(state.teachers)
    .filter((teacherId) => teacherId !== applicantTeacherId);
  createNotificationsInState(state, recipients, {
    type: "admin",
    ...input,
  });
}

function requireTeachingProfileTargetScope(
  state: AppState,
  manager: TeacherRecord,
  target: TeacherRecord,
  patch: {
    teachingGrades?: string[];
    teachingClassIds?: string[];
    homeroomClassIds?: string[];
  },
): void {
  if (activeRole(manager) === "school_admin" || isPlatformAdminAccount(manager)) return;
  const roles = activeTeacherRoles(manager);
  if (roles.some((role) => ["dean", "vicePrincipal", "principal"].includes(role))) return;
  if (!roles.includes("gradeLeader")) throw new Error("无权管理该教师的教学资料");
  if (!manager.schoolId) throw new Error("当前账号没有学校身份");

  const managerAffiliation = activeAffiliation(manager);
  const managerGrades = new Set(
    Array.isArray(managerAffiliation?.teachingGrades)
      ? managerAffiliation.teachingGrades.filter((grade): grade is string => typeof grade === "string")
      : manager.teachingGrades || [],
  );
  if (managerGrades.size === 0) throw new Error("请先为年级负责人配置可管理年级");

  const targetAffiliation = target.affiliations.find((item) => item.schoolId === manager.schoolId) || null;
  const affiliationGrades = Array.isArray(targetAffiliation?.teachingGrades)
    ? targetAffiliation.teachingGrades.filter((grade): grade is string => typeof grade === "string")
    : [];
  const nextGrades = patch.teachingGrades
    ?? (affiliationGrades.length > 0 ? affiliationGrades : target.teachingGrades || []);
  if (nextGrades.length === 0 || nextGrades.some((grade) => !managerGrades.has(grade))) {
    throw new Error("年级负责人只能管理本人负责年级的教师");
  }

  const classIds = [...(patch.teachingClassIds || []), ...(patch.homeroomClassIds || [])];
  if (classIds.length > 0) {
    const classes = state.schoolClasses as Array<{ id: string; schoolId: string; grade?: string }>;
    const invalid = classIds.some((classId) => {
      const schoolClass = classes.find((item) => item.id === classId && item.schoolId === manager.schoolId);
      return !schoolClass?.grade || !managerGrades.has(schoolClass.grade);
    });
    if (invalid) throw new Error("年级负责人只能分配本人负责年级的班级");
  }
}

const TEACHING_CLASS_ASSIGNMENT_ERROR = "任教班级只能由年级组长、教务主任、副校长、校长或学校管理员设置";

function requirePlatformAdmin(teacher: TeacherRecord): void {
  if (!isPlatformAdminAccount(teacher)) {
    throw new Error("该操作需要平台管理员权限");
  }
}

function requireSchoolAdmin(teacher: TeacherRecord): void {
  if (activeRole(teacher) !== "school_admin" && !isPlatformAdminAccount(teacher)) {
    throw new Error("该操作需要本校管理员权限");
  }
}

function validateTeachingClassIds(
  state: AppState,
  schoolId: string | null,
  classIds: string[],
): void {
  if (classIds.length === 0) return;
  if (!schoolId) throw new Error("个人身份不能关联本校班级");
  const classes = state.schoolClasses as Array<{ id: string; schoolId: string }>;
  const validIds = new Set(classes.filter((item) => item.schoolId === schoolId).map((item) => item.id));
  if (classIds.some((id) => !validIds.has(id))) throw new Error("任教班级不属于当前学校");
}

function updateTeacherTeachingProfile(
  teacher: TeacherRecord,
  schoolId: string | null,
  patch: {
    subject?: string;
    subjects?: string[];
    teachingGrades?: string[];
    teachingClassIds?: string[];
    homeroomClassIds?: string[];
  },
): TeacherRecord {
  const affiliationIndex = teacher.affiliations.findIndex((item) => item.schoolId === schoolId);
  if (affiliationIndex < 0) throw new Error("所属单位不存在");
  const affiliations = teacher.affiliations.map((item, index) => {
    if (index !== affiliationIndex) return item;
    const currentRoles = Array.isArray(item.roles) ? item.roles.filter((role): role is string => typeof role === "string") : [];
    const nextRoles = patch.homeroomClassIds === undefined
      ? currentRoles
      : patch.homeroomClassIds.length > 0
        ? [...new Set([...currentRoles, "headTeacher"])]
        : currentRoles.filter((role) => role !== "headTeacher");
    const subjects = patch.subjects ?? (Array.isArray(item.subjects) && item.subjects.length ? item.subjects as string[] : [String(item.subject)]);
    const subject = patch.subject ?? (subjects.includes(String(item.subject)) ? String(item.subject) : subjects[0]);
    if (!subjects.includes(subject)) throw new Error("当前学科不在授权任教学科中");
    return {
      ...item,
      ...(patch.subjects !== undefined ? { subjects } : {}),
      ...(patch.subject !== undefined || patch.subjects !== undefined ? { subject } : {}),
      ...(patch.teachingGrades !== undefined ? { teachingGrades: patch.teachingGrades } : {}),
      ...(patch.teachingClassIds !== undefined ? { teachingClassIds: patch.teachingClassIds } : {}),
      ...(patch.homeroomClassIds !== undefined ? { homeroomClassIds: patch.homeroomClassIds } : {}),
      roles: nextRoles,
    };
  });
  const target = affiliations[affiliationIndex];
  const isCurrent = target.id === teacher.currentAffiliationId || target.isCurrent === true;
  return {
    ...teacher,
    ...(isCurrent && (patch.subject !== undefined || patch.subjects !== undefined) ? { subject: String(target.subject || ""), subjects: Array.isArray(target.subjects) ? target.subjects as string[] : undefined } : {}),
    ...(isCurrent && patch.teachingGrades !== undefined ? { teachingGrades: patch.teachingGrades } : {}),
    ...(isCurrent && patch.teachingClassIds !== undefined ? { teachingClassIds: patch.teachingClassIds } : {}),
    ...(isCurrent && patch.homeroomClassIds !== undefined ? { homeroomClassIds: patch.homeroomClassIds } : {}),
    ...(isCurrent ? { roles: target.roles as string[] } : {}),
    affiliations,
  };
}

function sessionTeacher(store: DatabaseStore, session: SessionUser): TeacherRecord {
  const teacher = store.getTeacherById(session.teacherId);
  if (!teacher) throw new Error("账号关联的教师资料不存在");
  return teacher;
}

export function setSessionCookie(reply: FastifyReply, token: string, config: ServerConfig): void {
  reply.setCookie(SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    maxAge: config.sessionDays * 86400,
  });
}

export async function getSession(request: FastifyRequest, store: DatabaseStore): Promise<SessionUser | null> {
  return store.getSession(request.cookies[SESSION_COOKIE]);
}

export async function requireSession(request: FastifyRequest, store: DatabaseStore): Promise<SessionUser> {
  const session = await getSession(request, store);
  if (!session) throw new Error("请先登录");
  return session;
}

export function requireCsrf(request: FastifyRequest, session: SessionUser): void {
  const token = request.headers["x-inteschool-csrf"];
  if (typeof token !== "string" || token !== session.csrfToken) {
    throw new Error("请求校验失败，请刷新页面后重试");
  }
}

function activateAffiliation(
  state: AppState,
  teacher: TeacherRecord,
  schoolId: string,
  employeeNo: string,
  subjects: string[],
  teachingGrades: string[] = [],
  teachingClassIds: string[] = [],
  position = "",
  requestSchoolAdmin = false,
  roles: TeacherRole[] = ["teacher"],
): TeacherRecord {
  const subject = subjects[0];
  const schools = state.schools as Array<{ id: string; name: string }>;
  const schoolName = schools.find((school) => school.id === schoolId)?.name || null;
  const existing = teacher.affiliations.find((item) => item.schoolId === schoolId);
  const affiliationId = typeof existing?.id === "string" ? existing.id : randomUUID();
  const role = requestSchoolAdmin ? "school_admin" : existing?.role || "teacher";
  const active = {
    ...(existing || {}),
    id: affiliationId,
    teacherId: teacher.id,
    schoolId,
    schoolName,
    subject,
    subjects,
    teachingGrades,
    teachingClassIds,
    employeeNo,
    position,
    status: "active",
    role,
    roles: normalizeTeacherRoles(roles),
    subjectGroupIds: existing?.subjectGroupIds || [],
    prepGroupIds: existing?.prepGroupIds || [],
    isCurrent: true,
    joinedAt: existing?.joinedAt || new Date().toISOString(),
  };
  const affiliations = teacher.affiliations
    .filter((item) => item.id !== affiliationId)
    .map((item) => ({ ...item, isCurrent: false }));
  if (!existing || existing.status !== "active") {
    const school = schools.find((item) => item.id === schoolId) as ({ teacherCount?: number } & { id: string; name: string }) | undefined;
    if (school) school.teacherCount = Number(school.teacherCount || 0) + 1;
  }
  return {
    ...teacher,
    schoolId,
    subject,
    subjects,
    teachingGrades,
    teachingClassIds,
    employeeNo,
    position,
    status: "active",
    role: active.role as TeacherRecord["role"],
    roles: active.roles as string[],
    subjectGroupIds: active.subjectGroupIds as string[],
    prepGroupIds: active.prepGroupIds as string[],
    affiliations: [...affiliations, active],
    currentAffiliationId: affiliationId,
  };
}

const scannerLoginSchema = z.object({
  schoolId: z.string().min(1).max(160),
  identifier: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(128),
});

/**
 * 扫描端“本校任一老师登录认证”：账号必须在本校有在职身份。
 * 平台管理员的临时学校上下文（platformContext）不算本校任职，不予通过。
 */
export function teacherSchoolMembership(
  teacher: TeacherRecord,
  schoolId: string,
): { affiliationId: string } | null {
  const affiliation = teacher.affiliations?.find((item) => item.schoolId === schoolId
    && item.status === "active" && item.platformContext !== true);
  if (!affiliation) return null;
  return { affiliationId: String(affiliation.id) };
}

export async function registerAuthRoutes(
  app: FastifyInstance,
  store: DatabaseStore,
  config: ServerConfig,
): Promise<void> {
  app.get("/api/auth/identity-context", { config: { rateLimit: { max: 30, timeWindow: "15 minutes" } } }, async (request) => {
    const phone = phoneSchema.parse((request.query as { phone?: string }).phone);
    return {
      phone,
      teacher: Boolean(await store.getUserByPhone(phone)),
      parent: Boolean(await store.getParentUserByPhone(phone)),
    };
  });

  app.get("/api/auth/access-settings", async () => platformAccessSettings(store.loadState()));

  app.put("/api/auth/access-settings", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const teacher = sessionTeacher(store, session);
    requirePlatformAdmin(teacher);
    const input = z.object({
      registrationMode: z.enum(["open", "authorized"]),
      schoolCreationMode: z.enum(["open", "review"]),
    }).parse(request.body);
    return withSerializedState(store, (state) => {
      const records = state.platformAccessSettings as Array<Record<string, unknown>>;
      records.splice(0, records.length, { id: "platform-access-settings", ...input });
      return input;
    });
  });

  app.get("/api/auth/registration-context", { config: { rateLimit: { max: 20, timeWindow: "15 minutes" } } }, async (request) => {
    const phone = phoneSchema.parse((request.query as { phone?: string }).phone);
    const authorization = await store.getAvailableRegistrationAuthorization(phone);
    if (!authorization) {
      const error = new Error("该手机号尚未获得注册授权，请联系学校管理员或现有教师担保") as Error & { statusCode: number };
      error.statusCode = 403;
      throw error;
    }
    const state = store.loadState();
    const schools = state.schools as Array<Record<string, unknown>>;
    const authorizedSchool = schools.find((school) => school.id === authorization.schoolId);
    if (!authorizedSchool) throw new Error("注册授权关联的学校不存在");
    return {
      authorization: {
        kind: authorization.kind,
        schoolId: authorization.schoolId,
        schoolName: String(authorizedSchool.name),
      },
      schools,
    };
  });

  app.post("/api/auth/register", { config: { rateLimit: { max: 8, timeWindow: "15 minutes" } } }, async (request, reply) => {
    const input = registerSchema.parse(request.body);
    if (input.teachingClassIds.length > 0) throw new Error(TEACHING_CLASS_ASSIGNMENT_ERROR);
    if (await store.getUserByPhone(input.phone)) {
      const error = new Error("该手机号已注册") as Error & { statusCode: number };
      error.statusCode = 409;
      throw error;
    }

    const state = store.loadState();
    const settings = platformAccessSettings(state);
    const now = new Date().toISOString();
    const teacherId = randomUUID();
    const personalAffiliationId = randomUUID();
    const schoolAffiliationId = randomUUID();
    let schoolId: string | null = null;
    let schoolName: string | null = null;
    let newSchoolCode: string | null = null;
    let directNewSchool: {
      id: string;
      name: string;
      code: string;
      logo: string;
      description: string;
      teacherCount: number;
      studentCount: number;
      city: string;
    } | undefined;
    const pendingSchoolCreation = Boolean(input.newSchool && settings.schoolCreationMode === "review");

    if (input.newSchool) {
      const normalizedName = input.newSchool.name.toLowerCase();
      newSchoolCode = input.newSchool.code?.toUpperCase() || generateSchoolCode(
        state.schools as Array<{ code: string }>,
        state.schoolCreationApplications as Array<{ code: string; status: string }>,
      );
      const normalizedCode = newSchoolCode.toLowerCase();
      const schoolConflict = (state.schools as Array<{ name: string; code: string }>).some((school) =>
        school.name.trim().toLowerCase() === normalizedName
        || school.code.trim().toLowerCase() === normalizedCode);
      if (schoolConflict) throw new Error("学校名称或代码已存在，请搜索并选择该学校");
      const pendingConflict = (state.schoolCreationApplications as Array<Record<string, unknown>>).some((application) =>
        application.status === "pending"
        && (String(application.name || "").trim().toLowerCase() === normalizedName
          || String(application.code || "").trim().toLowerCase() === normalizedCode));
      if (pendingConflict) throw new Error("该学校已有待审核申请，请等待平台管理员处理");
      schoolId = randomUUID();
      schoolName = input.newSchool.name;
      if (!pendingSchoolCreation) {
        directNewSchool = {
          id: schoolId,
          name: schoolName,
          code: newSchoolCode,
          logo: schoolName.charAt(0) || "校",
          description: input.newSchool.description || "由新用户注册时创建",
          teacherCount: 1,
          studentCount: 0,
          city: input.newSchool.city,
        };
      }
    } else if (input.schoolId) {
      const school = (state.schools as Array<{ id: string; name: string; accountsDisabled?: boolean }>)
        .find((item) => item.id === input.schoolId);
      if (!school) throw new Error("学校不存在");
      if (school.accountsDisabled) throw new Error("该学校账号已停用，暂不能加入");
      schoolId = school.id;
      schoolName = school.name;
      if (settings.registrationMode === "authorized") {
        const authorization = await store.getAvailableRegistrationAuthorization(input.phone, schoolId);
        if (!authorization) {
          const error = new Error("该手机号尚未获得老用户担保或平台管理员授权") as Error & { statusCode: number };
          error.statusCode = 403;
          throw error;
        }
        if (authorization.schoolId !== schoolId) {
          const error = new Error("该手机号的注册授权不属于所选学校") as Error & { statusCode: number };
          error.statusCode = 403;
          throw error;
        }
      }
    }

    validateTeachingClassIds(state, schoolId, input.teachingClassIds);
    const schoolActive = Boolean(schoolId && !pendingSchoolCreation);
    const requestedRoles = input.roles.filter((role) => role !== "teacher");
    const personalAffiliation = {
      id: personalAffiliationId,
      teacherId,
      schoolId: null,
      schoolName: null,
      subject: input.subject,
      teachingGrades: [],
      teachingClassIds: [],
      status: "active",
      role: "teacher",
      roles: ["teacher"],
      subjectGroupIds: [],
      prepGroupIds: [],
      isCurrent: !schoolActive,
      joinedAt: now,
    };
    const affiliations: Array<Record<string, unknown>> = [];
    if (schoolId && schoolName) {
      affiliations.push({
        id: schoolAffiliationId,
        teacherId,
        schoolId,
        schoolName,
        subject: input.subject,
        teachingGrades: input.teachingGrades,
        teachingClassIds: [],
        status: schoolActive ? "active" : "pending",
        role: "teacher",
        roles: schoolActive ? ["teacher"] : input.roles,
        subjectGroupIds: [],
        prepGroupIds: [],
        isCurrent: schoolActive,
        joinedAt: now,
      });
    }
    affiliations.push(personalAffiliation);

    const teacher: TeacherRecord = {
      id: teacherId,
      email: input.email?.toLowerCase() || "",
      name: input.name,
      nickname: "",
      avatar: input.name.charAt(0),
      schoolId: schoolActive ? schoolId : null,
      subject: input.subject,
      teachingGrades: schoolActive ? input.teachingGrades : [],
      teachingClassIds: [],
      status: "active",
      role: "teacher",
      roles: ["teacher"],
      subjectGroupIds: [],
      prepGroupIds: [],
      affiliations,
      currentAffiliationId: schoolActive ? schoolAffiliationId : personalAffiliationId,
      createdAt: now,
    };

    await store.createAuthorizedAccount(teacher, input.password, input.phone, {
      requireAuthorization: Boolean(input.schoolId && settings.registrationMode === "authorized"),
      consumeAuthorization: Boolean(input.schoolId),
      ...(input.schoolId ? { authorizationSchoolId: input.schoolId } : {}),
      ...(directNewSchool ? { newSchool: directNewSchool } : {}),
    });

    if (schoolId && schoolName) {
      await withSerializedState(store, (latestState) => {
        if (pendingSchoolCreation && input.newSchool) {
          const applicationId = randomUUID();
          const applications = latestState.applications as Array<Record<string, unknown>>;
          applications.push({
            id: applicationId,
            teacherId,
            teacherName: input.name,
            schoolId,
            schoolName,
            employeeNo: "",
            subject: input.subject,
            subjects: [input.subject],
            teachingGrades: input.teachingGrades,
            teachingClassIds: [],
            position: "",
            roles: input.roles,
            proofFileId: null,
            proofFileName: "",
            requestSchoolAdmin: input.requestSchoolAdmin,
            registrationApplication: true,
            awaitingSchoolCreation: true,
            status: "pending",
            createdAt: now,
          });
          const schoolCreationApplications = latestState.schoolCreationApplications as Array<Record<string, unknown>>;
          schoolCreationApplications.push({
            id: randomUUID(),
            requesterId: teacherId,
            requesterName: input.name,
            name: input.newSchool.name,
            code: newSchoolCode,
            city: input.newSchool.city,
            description: input.newSchool.description || "由新用户注册时申请新增",
            schoolId,
            registrationApplicationId: applicationId,
            status: "pending",
            createdAt: now,
          });
          notifyPlatformReviewers(latestState, teacherId, {
            title: "新的学校新增申请",
            content: `${input.name} 注册时申请新增“${schoolName}”，通过后将自动加入该学校。`,
            actionUrl: "/admin/registration-review",
          });
          return;
        }

        const adminApplications = latestState.schoolAdminApplications as Array<Record<string, unknown>>;
        if (requestedRoles.length > 0) {
          adminApplications.push({
            id: randomUUID(),
            kind: "teacher_roles",
            teacherId,
            teacherName: input.name,
            schoolId,
            schoolName,
            requestedRoles,
            reason: "注册时申请职务权限",
            status: "pending",
            createdAt: now,
          });
          notifySchoolReviewers(latestState, schoolId, teacherId, {
            title: "新的教师权限申请",
            content: `${input.name} 注册时申请了额外职务权限，请及时审核。`,
            actionUrl: "/admin/registration-review",
          });
        }
        if (input.requestSchoolAdmin) {
          adminApplications.push({
            id: randomUUID(),
            teacherId,
            teacherName: input.name,
            schoolId,
            schoolName,
            reason: "注册时申请学校管理员权限",
            status: "pending",
            createdAt: now,
          });
          notifyPlatformReviewers(latestState, teacherId, {
            title: "新的学校管理员申请",
            content: `${input.name} 申请成为 ${schoolName} 的学校管理员，请及时审核。`,
            actionUrl: "/admin/registration-review",
          });
        }
      });
    }

    const user = await store.authenticate(input.phone, input.password);
    if (!user) throw new Error("账号创建失败");
    const registeredTeacher = store.getTeacherById(teacherId) || teacher;
    const { token, session } = await store.createSession(user);
    setSessionCookie(reply, token, config);
    return {
      teacher: publicTeacher(registeredTeacher),
      csrfToken: session.csrfToken,
      pendingSchoolCreation,
    };
  });

  app.post("/api/auth/login", { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } }, async (request, reply) => {
    const input = loginSchema.parse(request.body);
    const user = await store.authenticate(input.identifier, input.password);
    if (!user) {
      reply.code(401);
      throw new Error("邮箱、手机号或密码错误");
    }
    const teacher = store.getTeacherById(user.teacher_id);
    if (!teacher) throw new Error("账号关联的教师资料不存在");
    if (teacher.accountDisabled) {
      const error = new Error("账号已被平台管理员停用") as Error & { statusCode: number };
      error.statusCode = 403;
      throw error;
    }
    const { token, session } = await store.createSession(user);
    setSessionCookie(reply, token, config);
    return { teacher: publicTeacher(teacher), csrfToken: session.csrfToken };
  });

  /**
   * 扫描端“本校任一老师登录认证”。
   *
   * 与普通登录共用同一套密码校验（scrypt + 常量时间比较）与会话机制，
   * 差别只有两点：必须指定扫描页绑定的学校，且账号必须在该校有在职身份。
   * 认证成功后会自动切换到该校身份，并返回只属于该校的会话。
   */
  app.post("/api/auth/scanner-login", { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } }, async (request, reply) => {
    // 先做结构校验：密码长度等错误直接返回 400，不进入下方任何日志分支。
    const input = scannerLoginSchema.parse(request.body);
    // 账号不存在、密码错误、账号不属于本校：一律返回同一个 401，避免泄露账号归属。
    const unauthorized = () => {
      const error = new Error("用户名或密码错误") as Error & { statusCode: number };
      error.statusCode = 401;
      throw error;
    };
    const user = await store.authenticate(input.identifier, input.password);
    if (!user) unauthorized();
    const teacher = store.getTeacherById(user!.teacher_id);
    if (!teacher) throw new Error("账号关联的教师资料不存在");
    if (teacher.accountDisabled) {
      const error = new Error("账号已被平台管理员停用") as Error & { statusCode: number };
      error.statusCode = 403;
      throw error;
    }
    const school = (store.loadState().schools as Array<{ id: string; accountsDisabled?: boolean }> | undefined)
      ?.find((item) => item.id === input.schoolId);
    if (!school) throw new Error("绑定的学校不存在");
    if (school.accountsDisabled) {
      const error = new Error("该学校账号已停用") as Error & { statusCode: number };
      error.statusCode = 403;
      throw error;
    }
    const membership = teacherSchoolMembership(teacher, input.schoolId);
    if (!membership) unauthorized();
    // 切换到本校身份，使后续所有按教师当前单位生效的接口都能正确鉴权。
    // 字段与 /api/auth/affiliations/:id/activate 保持一致，避免出现“半切换”身份。
    await withSerializedState(store, (state) => {
      const index = state.teachers.findIndex((item) => item.id === teacher.id);
      if (index < 0) throw new Error("教师不存在");
      const current = state.teachers[index];
      const target = current.affiliations.find((item) => item.id === membership!.affiliationId);
      if (!target) throw new Error("所属单位不存在或不可用");
      state.teachers[index] = {
        ...migrateKnowledgeTreePreferences(current),
        schoolId: (target.schoolId as string | null) || null,
        subject: String(target.subject || ""),
        subjects: Array.isArray(target.subjects) && target.subjects.length ? target.subjects as string[] : [String(target.subject || "")],
        teachingGrades: Array.isArray(target.teachingGrades) ? target.teachingGrades as string[] : [],
        teachingClassIds: Array.isArray(target.teachingClassIds) ? target.teachingClassIds as string[] : [],
        homeroomClassIds: Array.isArray(target.homeroomClassIds) ? target.homeroomClassIds as string[] : [],
        employeeNo: typeof target.employeeNo === "string" ? target.employeeNo : undefined,
        status: target.status as TeacherRecord["status"],
        role: target.role as TeacherRecord["role"],
        roles: target.roles as string[],
        subjectGroupIds: target.subjectGroupIds as string[],
        prepGroupIds: target.prepGroupIds as string[],
        affiliations: current.affiliations.map((item) => ({ ...item, isCurrent: item.id === membership!.affiliationId })),
        currentAffiliationId: membership!.affiliationId,
      };
    });
    const refreshed = store.getTeacherById(teacher.id) || teacher;
    const { token, session } = await store.createSession(user!);
    setSessionCookie(reply, token, config);
    return { teacher: publicTeacher(refreshed), csrfToken: session.csrfToken };
  });

  app.get("/api/auth/current", async (request) => {
    const session = await getSession(request, store);
    if (!session) return { teacher: null, csrfToken: null };
    const teacher = sessionTeacher(store, session);
    return { teacher: publicTeacher(teacher), csrfToken: session.csrfToken };
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    await store.deleteSession(request.cookies[SESSION_COOKIE]);
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });

  app.get("/api/auth/registration-authorizations", async (request) => {
    const session = await requireSession(request, store);
    const teacher = sessionTeacher(store, session);
    if (!teacher.schoolId || teacher.status !== "active") throw new Error("仅已加入学校的教师可以管理注册授权");
    const canManageSchool = activeRole(teacher) === "school_admin" || isPlatformAdminAccount(teacher);
    return store.listRegistrationAuthorizations({
      schoolId: teacher.schoolId,
      requesterTeacherId: teacher.id,
      canManageSchool,
    });
  });

  app.post("/api/auth/registration-authorizations", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const teacher = sessionTeacher(store, session);
    const input = registrationAuthorizationSchema.parse(request.body);
    const platformAdmin = isPlatformAdminAccount(teacher);
    const targetSchoolId = platformAdmin && input.schoolId ? input.schoolId : teacher.schoolId;
    if (!targetSchoolId || (!platformAdmin && teacher.status !== "active")) throw new Error("请先选择可管理的学校");
    if (input.kind === "admin" && !platformAdmin) {
      const error = new Error("平台注册授权仅可由平台管理员添加") as Error & { statusCode: number };
      error.statusCode = 403;
      throw error;
    }
    const schoolExists = (store.loadState().schools as Array<{ id: string; accountsDisabled?: boolean }>)
      .some((school) => school.id === targetSchoolId && !school.accountsDisabled);
    if (!schoolExists) throw new Error("目标学校不存在或已停用");
    return store.createRegistrationAuthorization({
      id: randomUUID(),
      phone: input.phone,
      kind: input.kind,
      schoolId: targetSchoolId,
      createdByTeacherId: teacher.id,
      createdAt: new Date().toISOString(),
      consumedByTeacherId: null,
      consumedAt: null,
      revokedAt: null,
    });
  });

  app.delete("/api/auth/registration-authorizations/:id", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const teacher = sessionTeacher(store, session);
    if (!teacher.schoolId || teacher.status !== "active") throw new Error("仅已加入学校的教师可以撤销注册授权");
    const id = z.string().uuid().parse((request.params as { id?: string }).id);
    const canManageSchool = activeRole(teacher) === "school_admin" || isPlatformAdminAccount(teacher);
    await store.revokeRegistrationAuthorization({
      id,
      schoolId: teacher.schoolId,
      requesterTeacherId: teacher.id,
      canManageSchool,
    });
    return { ok: true };
  });

  app.post("/api/auth/password", { config: { rateLimit: { max: 5, timeWindow: "15 minutes" } } }, async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const input = z.object({
      currentPassword: z.string().min(1).max(128),
      newPassword: z.string().min(10).max(128),
    }).parse(request.body);
    await store.changePassword(session.userId, input.currentPassword, input.newPassword);
    return { ok: true };
  });

  app.post("/api/auth/teachers/:id/password-reset", { config: { rateLimit: { max: 20, timeWindow: "15 minutes" } } }, async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const manager = sessionTeacher(store, session);
    requireAdmin(manager);
    const teacherId = z.string().min(1).max(100).parse((request.params as { id?: string }).id);
    if (teacherId === manager.id) throw new Error("请在个人设置中修改自己的密码");
    const input = z.object({
      newPassword: z.string().min(10).max(128).optional(),
    }).parse(request.body ?? {});
    const target = store.getTeacherById(teacherId);
    if (!target) throw new Error("教师不存在");

    if (activeRole(manager) === "school_admin" && !isPlatformAdminAccount(manager)) {
      const affiliation = activeAffiliation(manager);
      const schoolId = typeof affiliation?.schoolId === "string" ? affiliation.schoolId : manager.schoolId;
      const targetAffiliation = target.affiliations.find((item) => item.schoolId === schoolId && item.status === "active");
      if (!schoolId || !targetAffiliation) throw new Error("无权重置其他学校教师的密码");
      if (targetAffiliation.role === "platform_admin") throw new Error("无权重置平台管理员的密码");
    }

    const password = input.newPassword || randomBytes(12).toString("base64url");
    await store.resetPasswordByTeacherId(teacherId, password);
    return { password };
  });

  app.patch("/api/auth/teachers/:id/disabled", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const manager = sessionTeacher(store, session);
    requirePlatformAdmin(manager);
    const teacherId = z.string().min(1).max(100).parse((request.params as { id?: string }).id);
    const disabled = z.object({ disabled: z.boolean() }).parse(request.body).disabled;
    if (teacherId === manager.id && disabled) throw new Error("不能停用当前登录的平台管理员账号");
    await withSerializedState(store, (state) => {
      const index = state.teachers.findIndex((teacher) => teacher.id === teacherId);
      if (index < 0) throw new Error("用户不存在");
      state.teachers[index] = { ...state.teachers[index], accountDisabled: disabled };
    });
    if (disabled) await store.deleteSessionsByTeacherId(teacherId);
    return { ok: true, disabled };
  });

  app.patch("/api/auth/schools/:id/accounts-disabled", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const manager = sessionTeacher(store, session);
    requirePlatformAdmin(manager);
    const schoolId = z.string().min(1).max(100).parse((request.params as { id?: string }).id);
    const disabled = z.object({ disabled: z.boolean() }).parse(request.body).disabled;
    await withSerializedState(store, (state) => {
      const schools = state.schools as Array<Record<string, unknown>>;
      const school = schools.find((item) => item.id === schoolId);
      if (!school) throw new Error("学校不存在");
      school.accountsDisabled = disabled;
      if (!disabled) return;
      state.teachers = state.teachers.map((teacher) => {
        const current = teacher.affiliations.find((item) => item.id === teacher.currentAffiliationId)
          || teacher.affiliations.find((item) => item.isCurrent);
        if (current?.schoolId !== schoolId) return teacher;
        const personal = teacher.affiliations.find((item) => item.schoolId === null && item.status === "active");
        if (!personal) return teacher;
        const affiliations = teacher.affiliations.map((item) => ({ ...item, isCurrent: item.id === personal.id }));
        return {
          ...teacher,
          schoolId: null,
          subject: String(personal.subject || ""),
          teachingGrades: Array.isArray(personal.teachingGrades) ? personal.teachingGrades as string[] : [],
          teachingClassIds: Array.isArray(personal.teachingClassIds) ? personal.teachingClassIds as string[] : [],
          homeroomClassIds: Array.isArray(personal.homeroomClassIds) ? personal.homeroomClassIds as string[] : [],
          status: "active",
          role: "teacher",
          roles: Array.isArray(personal.roles) ? personal.roles as string[] : ["teacher"],
          subjectGroupIds: [],
          prepGroupIds: [],
          affiliations,
          currentAffiliationId: String(personal.id),
        };
      });
    });
    return { ok: true, disabled };
  });

  app.patch("/api/auth/email", { config: { rateLimit: { max: 5, timeWindow: "15 minutes" } } }, async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const input = emailBindingSchema.parse(request.body);
    return store.bindAccountEmail(session.userId, session.teacherId, input.email);
  });

  app.patch("/api/auth/profile", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const input = profileSchema.parse(request.body);
    if (input.teachingClassIds !== undefined) throw new Error(TEACHING_CLASS_ASSIGNMENT_ERROR);
    return withSerializedState(store, (state) => {
      const index = state.teachers.findIndex((teacher) => teacher.id === session.teacherId);
      if (index < 0) throw new Error("教师不存在");
      let teacher = state.teachers[index];
      if (input.subject !== undefined || input.knowledgeTreeEnabled !== undefined) {
        teacher = migrateKnowledgeTreePreferences(teacher);
      }
      const current = teacher.affiliations.find((item) => item.id === teacher.currentAffiliationId)
        || teacher.affiliations.find((item) => item.isCurrent);
      if (input.subject !== undefined && typeof current?.schoolId === "string") {
        const allowed = Array.isArray(current.subjects) && current.subjects.length ? current.subjects : [current.subject];
        if (!allowed.includes(input.subject)) throw new Error("只能选择已批准的任教学科，请先提交权限申请");
      }
      if (input.subject !== undefined || input.teachingGrades !== undefined) {
        teacher = updateTeacherTeachingProfile(
          teacher,
          (current?.schoolId as string | null | undefined) ?? null,
          { subject: input.subject, teachingGrades: input.teachingGrades },
        );
      }
      if (input.nickname !== undefined) teacher = { ...teacher, nickname: input.nickname };
      if (input.knowledgeTreeEnabled !== undefined) {
        const active = teacher.affiliations.find((item) => item.id === teacher.currentAffiliationId)
          || teacher.affiliations.find((item) => item.isCurrent);
        const subject = String(active?.subject || teacher.subject || "").trim();
        const bySubject = (teacher.knowledgeTreeEnabledBySubject || {}) as Record<string, Record<string, boolean>>;
        teacher = {
          ...teacher,
          knowledgeTreeEnabledBySubject: {
            ...bySubject,
            [subject]: { ...(Object.prototype.hasOwnProperty.call(bySubject, subject) ? bySubject[subject] : {}), ...input.knowledgeTreeEnabled },
          },
        };
      }
      state.teachers[index] = teacher;
      return publicTeacher(teacher);
    });
  });

  app.post("/api/auth/admin-applications", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const teacher = sessionTeacher(store, session);
    const input = adminApplicationSchema.parse(request.body);
    if (!teacher.schoolId || teacher.status !== "active") throw new Error("请先加入学校");
    if (activeRole(teacher) === "school_admin" || isPlatformAdminAccount(teacher)) throw new Error("当前账号已经是管理员");
    return withSerializedState(store, (state) => {
      const applications = state.schoolAdminApplications as Array<Record<string, unknown>>;
      if (applications.some((item) => item.kind !== "teacher_roles" && item.teacherId === teacher.id && item.schoolId === teacher.schoolId && item.status === "pending")) {
        throw new Error("已有待审核的学校管理员申请");
      }
      const school = (state.schools as Array<{ id: string; name: string }>).find((item) => item.id === teacher.schoolId);
      if (!school) throw new Error("学校不存在");
      const application = {
        id: randomUUID(),
        teacherId: teacher.id,
        teacherName: teacher.name,
        schoolId: school.id,
        schoolName: school.name,
        reason: input.reason,
        status: "pending",
        createdAt: new Date().toISOString(),
      };
      applications.push(application);
      notifyPlatformReviewers(state, teacher.id, {
        title: "新的学校管理员申请",
        content: `${teacher.name} 申请成为 ${school.name} 的学校管理员，请及时审核。`,
        actionUrl: "/admin/school-admin-applications",
      });
      return application;
    });
  });

  app.get("/api/auth/admin-applications/mine", async (request) => {
    const session = await requireSession(request, store);
    const state = store.loadState();
    return (state.schoolAdminApplications as Array<Record<string, unknown>>)
      .filter((item) => item.kind !== "teacher_roles" && item.teacherId === session.teacherId)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  });

  app.get("/api/auth/admin-applications/pending", async (request) => {
    const session = await requireSession(request, store);
    const reviewer = sessionTeacher(store, session);
    requirePlatformAdmin(reviewer);
    const state = store.loadState();
    return (state.schoolAdminApplications as Array<Record<string, unknown>>)
      .filter((item) => item.kind !== "teacher_roles" && item.status === "pending")
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  });

  app.post("/api/auth/admin-applications/:id/review", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const reviewer = sessionTeacher(store, session);
    requirePlatformAdmin(reviewer);
    const id = z.string().uuid().parse((request.params as { id?: string }).id);
    const approved = z.object({ approved: z.boolean() }).parse(request.body).approved;
    return withSerializedState(store, (state) => {
      const applications = state.schoolAdminApplications as Array<Record<string, unknown>>;
      const application = applications.find((item) => item.id === id);
      if (!application || application.status !== "pending") throw new Error("管理员申请不存在或已处理");
      application.status = approved ? "approved" : "rejected";
      application.reviewedAt = new Date().toISOString();
      application.reviewedBy = reviewer.id;
      if (approved) {
        const teacherIndex = state.teachers.findIndex((item) => item.id === application.teacherId);
        if (teacherIndex < 0) throw new Error("申请教师不存在");
        const target = state.teachers[teacherIndex];
        const affiliations = target.affiliations.map((item) => item.schoolId === application.schoolId
          ? { ...item, role: "school_admin" }
          : item);
        const current = affiliations.find((item) => item.id === target.currentAffiliationId)
          || affiliations.find((item) => item.isCurrent);
        state.teachers[teacherIndex] = {
          ...target,
          affiliations,
          role: (current?.role || target.role) as TeacherRecord["role"],
        };
      }
      createNotificationInState(state, {
        recipientTeacherId: String(application.teacherId),
        type: "approval",
        title: approved ? "学校管理员申请已通过" : "学校管理员申请未通过",
        content: approved
          ? `你在 ${String(application.schoolName || "当前学校")} 的学校管理员申请已通过。`
          : `你在 ${String(application.schoolName || "当前学校")} 的学校管理员申请未通过。`,
        actionUrl: approved ? "/admin" : "/profile",
      });
      return { ok: true };
    });
  });

  app.post("/api/auth/permission-applications", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const input = permissionApplicationSchema.parse(request.body);
    return withSerializedState(store, (state) => {
      const teacher = state.teachers.find((item) => item.id === session.teacherId);
      if (!teacher || teacher.status !== "active" || isPlatformAdminAccount(teacher)) {
        throw new Error("请使用已认证的学校身份申请权限");
      }
      const affiliation = activeAffiliation(teacher);
      const schoolId = typeof affiliation?.schoolId === "string" ? affiliation.schoolId : null;
      if (!schoolId || affiliation?.status !== "active") throw new Error("请先切换到有效的学校身份");
      const school = (state.schools as Array<{ id: string; name: string }>).find((item) => item.id === schoolId);
      if (!school) throw new Error("学校不存在");
      const requested = normalizedPermissionFields({ ...input, subjects: input.subjects || permissionFieldsFor(teacher, schoolId).subjects });
      validateTeachingClassIds(state, schoolId, [...requested.teachingClassIds, ...requested.homeroomClassIds]);
      const current = normalizedPermissionFields(permissionFieldsFor(teacher, schoolId));
      const same = (left: PermissionFields, right: PermissionFields) =>
        left.position === right.position
        && left.roles.length === right.roles.length && left.roles.every((role) => right.roles.includes(role))
        && (left.subjects || []).length === (right.subjects || []).length
        && (left.subjects || []).every((subject) => right.subjects?.includes(subject))
        && left.teachingClassIds.length === right.teachingClassIds.length
        && left.teachingClassIds.every((id) => right.teachingClassIds.includes(id))
        && left.homeroomClassIds.length === right.homeroomClassIds.length
        && left.homeroomClassIds.every((id) => right.homeroomClassIds.includes(id));
      if (same(current, requested)) throw new Error("申请内容与当前权限相同");
      const applications = state.schoolAdminApplications as Array<Record<string, unknown>>;
      if (applications.some((item) => item.kind === "teacher_permissions"
        && item.teacherId === teacher.id && item.schoolId === schoolId && item.status === "pending")) {
        throw new Error("已有待审核的权限调整申请");
      }
      const application = {
        id: randomUUID(), kind: "teacher_permissions",
        teacherId: teacher.id, teacherName: teacher.name,
        schoolId, schoolName: school.name,
        requestedRoles: requested.roles,
        requestedSubjects: requested.subjects,
        requestedTeachingClassIds: requested.teachingClassIds,
        requestedHomeroomClassIds: requested.homeroomClassIds,
        requestedPosition: requested.position,
        previous: current,
        reason: input.reason, status: "pending", createdAt: new Date().toISOString(),
      };
      applications.push(application);
      notifySchoolReviewers(state, schoolId, teacher.id, {
        title: "新的权限调整申请",
        content: `${teacher.name} 提交了校内权限调整申请，请及时审核。`,
        actionUrl: "/admin/permission-applications#review",
      }, false);
      return application;
    });
  });

  app.get("/api/auth/permission-applications/mine", async (request) => {
    const session = await requireSession(request, store);
    return (store.loadState().schoolAdminApplications as Array<Record<string, unknown>>)
      .filter((item) => item.kind === "teacher_permissions" && item.teacherId === session.teacherId)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  });

  app.get("/api/auth/permission-applications/pending", async (request) => {
    const session = await requireSession(request, store);
    const reviewer = sessionTeacher(store, session);
    if (activeRole(reviewer) !== "school_admin" && !isPlatformAdminAccount(reviewer)) {
      throw new Error("仅本校管理员可审核权限申请");
    }
    const schoolId = activeAffiliation(reviewer)?.schoolId;
    return (store.loadState().schoolAdminApplications as Array<Record<string, unknown>>)
      .filter((item) => item.kind === "teacher_permissions"
        && item.status === "pending" && item.schoolId === schoolId
        && item.teacherId !== reviewer.id)
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  });

  app.post("/api/auth/permission-applications/:id/review", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const id = z.string().uuid().parse((request.params as { id?: string }).id);
    const input = permissionReviewSchema.parse(request.body);
    return withSerializedState(store, (state) => {
      const reviewer = state.teachers.find((item) => item.id === session.teacherId);
      const schoolId = reviewer && activeAffiliation(reviewer)?.schoolId;
      if (!reviewer || (activeRole(reviewer) !== "school_admin" && !isPlatformAdminAccount(reviewer))
        || typeof schoolId !== "string") {
        throw new Error("仅本校管理员可审核权限申请");
      }
      const applications = state.schoolAdminApplications as Array<Record<string, unknown>>;
      const application = applications.find((item) => item.id === id && item.kind === "teacher_permissions");
      if (!application || application.status !== "pending" || application.schoolId !== schoolId
        || application.teacherId === reviewer.id) {
        throw new Error("权限申请不存在或无权审核");
      }
      if (!input.approved && input.adjustments) throw new Error("拒绝申请时不能修改审核内容");
      if (input.approved) {
        const teacherIndex = state.teachers.findIndex((item) => item.id === application.teacherId);
        if (teacherIndex < 0 || !state.teachers[teacherIndex].affiliations.some(
          (item) => item.schoolId === schoolId && item.status === "active",
        )) throw new Error("申请教师已不属于该学校");
        const requested = input.adjustments ?? {
          roles: application.requestedRoles,
          subjects: application.requestedSubjects || (application.previous as { subjects?: string[] } | undefined)?.subjects,
          teachingClassIds: application.requestedTeachingClassIds,
          homeroomClassIds: application.requestedHomeroomClassIds,
          position: application.requestedPosition,
        };
        const fields = normalizedPermissionFields(permissionFieldsSchema.parse(requested));
        validateTeachingClassIds(state, schoolId, [...fields.teachingClassIds, ...fields.homeroomClassIds]);
        applyPermissionFields(state, teacherIndex, schoolId, fields);
        application.approvedPermissions = fields;
      }
      application.status = input.approved ? "approved" : "rejected";
      application.reviewedAt = new Date().toISOString();
      application.reviewedBy = reviewer.id;
      createNotificationInState(state, {
        recipientTeacherId: String(application.teacherId),
        type: "approval",
        title: input.approved ? "权限调整申请已通过" : "权限调整申请未通过",
        content: input.approved ? "本校管理员已审核并更新你的权限，请查看审核结果。" : "本校管理员未通过你的权限调整申请。",
        actionUrl: "/admin/permission-applications",
      });
      return { ok: true };
    });
  });

  app.post("/api/auth/role-applications", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const teacher = sessionTeacher(store, session);
    const input = roleApplicationSchema.parse(request.body);
    if (!teacher.schoolId || teacher.status !== "active") throw new Error("请先加入学校");
    if (isPlatformAdminAccount(teacher)) throw new Error("平台超级管理员不能申请校内教师权限");
    const currentRoles = new Set(activeTeacherRoles(teacher));
    const requestedRoles = input.roles.filter((role) => role !== "teacher" && !currentRoles.has(role));
    if (requestedRoles.length === 0) throw new Error("请选择尚未拥有的职务权限");
    return withSerializedState(store, (state) => {
      const applications = state.schoolAdminApplications as Array<Record<string, unknown>>;
      if (applications.some((item) => (
        item.kind === "teacher_roles"
        && item.teacherId === teacher.id
        && item.schoolId === teacher.schoolId
        && item.status === "pending"
      ))) {
        throw new Error("已有待审核的教师权限申请");
      }
      const school = (state.schools as Array<{ id: string; name: string }>).find((item) => item.id === teacher.schoolId);
      if (!school) throw new Error("学校不存在");
      const application = {
        id: randomUUID(),
        kind: "teacher_roles",
        teacherId: teacher.id,
        teacherName: teacher.name,
        schoolId: school.id,
        schoolName: school.name,
        requestedRoles,
        reason: input.reason,
        status: "pending",
        createdAt: new Date().toISOString(),
      };
      applications.push(application);
      notifySchoolReviewers(state, school.id, teacher.id, {
        title: "新的教师权限申请",
        content: `${teacher.name} 提交了新的校内职务权限申请，请及时审核。`,
        actionUrl: "/admin/permission-applications#review",
      }, false);
      return application;
    });
  });

  app.get("/api/auth/role-applications/mine", async (request) => {
    const session = await requireSession(request, store);
    const state = store.loadState();
    return (state.schoolAdminApplications as Array<Record<string, unknown>>)
      .filter((item) => item.kind === "teacher_roles" && item.teacherId === session.teacherId)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  });

  app.get("/api/auth/role-applications/pending", async (request) => {
    const session = await requireSession(request, store);
    const reviewer = sessionTeacher(store, session);
    requireSchoolAdmin(reviewer);
    const platformAdmin = isPlatformAdminAccount(reviewer);
    if (!platformAdmin && !reviewer.schoolId) throw new Error("当前管理员没有学校身份");
    const state = store.loadState();
    return (state.schoolAdminApplications as Array<Record<string, unknown>>)
      .filter((item) => item.kind === "teacher_roles"
        && item.status === "pending"
        && (platformAdmin || item.schoolId === reviewer.schoolId))
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  });

  app.post("/api/auth/role-applications/:id/review", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const reviewer = sessionTeacher(store, session);
    requireSchoolAdmin(reviewer);
    const platformAdmin = isPlatformAdminAccount(reviewer);
    if (!platformAdmin && !reviewer.schoolId) throw new Error("当前管理员没有学校身份");
    const id = z.string().uuid().parse((request.params as { id?: string }).id);
    const { approved, approvedRoles } = roleReviewSchema.parse(request.body);
    return withSerializedState(store, (state) => {
      const applications = state.schoolAdminApplications as Array<Record<string, unknown>>;
      const application = applications.find((item) => item.id === id && item.kind === "teacher_roles");
      if (!application || application.status !== "pending" || application.teacherId === reviewer.id
        || (!platformAdmin && application.schoolId !== reviewer.schoolId)) {
        throw new Error("教师权限申请不存在或无权审核");
      }
      const targetSchoolId = String(application.schoolId);
      if (approved) {
        const teacherIndex = state.teachers.findIndex((item) => item.id === application.teacherId);
        if (teacherIndex < 0) throw new Error("申请教师不存在");
        const target = state.teachers[teacherIndex];
        if (!target.affiliations.some((item) => item.schoolId === targetSchoolId && item.status === "active")) {
          throw new Error("申请教师已不属于该学校");
        }
        const requestedRoles = approvedRoles ?? (Array.isArray(application.requestedRoles)
          ? application.requestedRoles.filter((role): role is TeacherRole => TEACHER_ROLES.includes(role as TeacherRole) && role !== "teacher")
          : []);
        application.approvedRoles = [...new Set(requestedRoles)];
        const affiliations = target.affiliations.map((item) => {
          if (item.schoolId !== targetSchoolId) return item;
          const directRoles = Array.isArray(item.assignedRoles) && item.assignedRoles.length > 0
            ? item.assignedRoles.filter((role): role is TeacherRole => TEACHER_ROLES.includes(role as TeacherRole))
            : Array.isArray(item.roles)
              ? item.roles.filter((role): role is TeacherRole => TEACHER_ROLES.includes(role as TeacherRole))
              : ["teacher" as TeacherRole];
          const assignedRoles = normalizeTeacherRoles([...directRoles, ...requestedRoles]);
          const effectiveRoles = normalizeTeacherRoles([
            ...(Array.isArray(item.roles)
              ? item.roles.filter((role): role is TeacherRole => TEACHER_ROLES.includes(role as TeacherRole))
              : directRoles),
            ...requestedRoles,
          ]);
          return { ...item, assignedRoles, roles: effectiveRoles };
        });
        const current = affiliations.find((item) => item.id === target.currentAffiliationId)
          || affiliations.find((item) => item.isCurrent);
        state.teachers[teacherIndex] = {
          ...target,
          affiliations,
          roles: Array.isArray(current?.roles) ? current.roles as string[] : target.roles,
        };
      }
      application.status = approved ? "approved" : "rejected";
      application.reviewedAt = new Date().toISOString();
      application.reviewedBy = reviewer.id;
      createNotificationInState(state, {
        recipientTeacherId: String(application.teacherId),
        type: "approval",
        title: approved ? "教师权限申请已通过" : "教师权限申请未通过",
        content: approved
          ? "你申请的校内职务权限已由本校管理员通过。"
          : "你申请的校内职务权限未通过。",
        actionUrl: "/admin/permission-applications",
      });
      return { ok: true };
    });
  });

  app.patch("/api/auth/teachers/:id/teaching-profile", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const manager = sessionTeacher(store, session);
    requireTeachingProfileManager(manager);
    if (!manager.schoolId) throw new Error("当前管理员没有学校身份");
    const teacherId = z.string().min(1).max(100).parse((request.params as { id?: string }).id);
    const input = managedTeachingProfileSchema.parse(request.body);
    return withSerializedState(store, (state) => {
      const index = state.teachers.findIndex((item) => item.id === teacherId);
      if (index < 0) throw new Error("教师不存在");
      const target = state.teachers[index];
      if (!target.affiliations.some((item) => item.schoolId === manager.schoolId)) throw new Error("无权管理其他学校的教师");
      requireTeachingProfileTargetScope(state, manager, target, input);
      const classIds = input.teachingClassIds
        ?? (target.affiliations.find((item) => item.schoolId === manager.schoolId)?.teachingClassIds as string[] | undefined)
        ?? [];
      const homeroomClassIds = input.homeroomClassIds
        ?? (target.affiliations.find((item) => item.schoolId === manager.schoolId)?.homeroomClassIds as string[] | undefined)
        ?? [];
      validateTeachingClassIds(state, manager.schoolId, classIds);
      validateTeachingClassIds(state, manager.schoolId, homeroomClassIds);
      if (input.subjects && input.subject && !input.subjects.includes(input.subject)) {
        throw new Error("当前学科必须包含在任教学科列表中");
      }
      state.teachers[index] = updateTeacherTeachingProfile(target, manager.schoolId, input);
      return publicTeacher(state.teachers[index]);
    });
  });

  app.post("/api/auth/applications", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const input = applicationSchema.parse(request.body);
    if (input.teachingClassIds.length > 0) throw new Error(TEACHING_CLASS_ASSIGNMENT_ERROR);
    const file = input.proofFileId ? await store.getFile(input.proofFileId) : null;
    if (input.proofFileId && (!file || file.ownerId !== session.teacherId)) {
      throw new Error("证明文件不存在或无权使用");
    }

    return withSerializedState(store, (state) => {
      const schools = state.schools as Array<{ id: string; name: string }>;
      const school = schools.find((item) => item.id === input.schoolId);
      if (!school) throw new Error("学校不存在");
      const applications = state.applications as Array<Record<string, unknown>>;
      const currentTeacher = state.teachers.find((teacher) => teacher.id === session.teacherId);
      if (!currentTeacher) throw new Error("申请教师不存在");
      if (currentTeacher?.affiliations.some((affiliation) => affiliation.schoolId === input.schoolId && affiliation.status === "active")) {
        throw new Error("已加入该学校，无需重复申请");
      }
      if (applications.some((item) => item.teacherId === session.teacherId && item.schoolId === input.schoolId)) {
        throw new Error("已提交过该学校的认证申请，不能重复申请；后续权限调整请在后台设置中提交");
      }
      const now = new Date().toISOString();
      const application: Record<string, unknown> = {
        id: randomUUID(),
        teacherId: session.teacherId,
        teacherName: currentTeacher.name,
        schoolId: input.schoolId,
        schoolName: school.name,
        employeeNo: input.employeeNo,
        subject: input.subject,
        subjects: input.subjects,
        teachingGrades: input.teachingGrades,
        teachingClassIds: input.teachingClassIds,
        position: input.position,
        roles: input.roles,
        proofFileId: input.proofFileId || null,
        proofFileName: file?.originalName || "",
        requestSchoolAdmin: input.requestSchoolAdmin,
        status: config.autoApproveApplications ? "approved" : "pending",
        createdAt: now,
      };
      applications.push(application);
      if (config.autoApproveApplications) {
        const teachers = state.teachers;
        const index = teachers.findIndex((teacher) => teacher.id === session.teacherId);
        validateTeachingClassIds(state, input.schoolId, input.teachingClassIds);
        teachers[index] = activateAffiliation(
          state,
          teachers[index],
          input.schoolId,
          input.employeeNo,
          input.subjects,
          input.teachingGrades,
          input.teachingClassIds,
          input.position,
          input.requestSchoolAdmin,
          input.roles,
        );
        createNotificationInState(state, {
          recipientTeacherId: session.teacherId,
          type: "approval",
          title: "学校认证已通过",
          content: `你加入 ${school.name} 的认证已自动通过。`,
          actionUrl: "/dashboard",
        });
      } else {
        notifySchoolReviewers(state, input.schoolId, session.teacherId, {
          title: "新的教师入校申请",
          content: `${currentTeacher.name} 申请加入 ${school.name}，请及时审核。`,
          actionUrl: "/admin/teacher-school-applications",
        });
      }
      return application;
    });
  });

  app.get("/api/auth/applications/mine", async (request) => {
    const session = await requireSession(request, store);
    const state = store.loadState();
    return (state.applications as Array<Record<string, unknown>>)
      .filter((item) => item.teacherId === session.teacherId);
  });

  app.get("/api/auth/applications/pending", async (request) => {
    const session = await requireSession(request, store);
    const teacher = sessionTeacher(store, session);
    requireAdmin(teacher);
    const state = store.loadState();
    const platformAdmin = isPlatformAdminAccount(teacher);
    const schools = state.schools as Array<{ id: string; name: string }>;
    return (state.applications as Array<Record<string, unknown>>)
      .filter((item) => item.status === "pending"
        && item.awaitingSchoolCreation !== true
        && (platformAdmin || item.schoolId === teacher.schoolId))
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
      .map((item) => ({
        ...item,
        teacherName: item.teacherName
          || state.teachers.find((candidate) => candidate.id === item.teacherId)?.name
          || "未知教师",
        schoolName: item.schoolName
          || schools.find((school) => school.id === item.schoolId)?.name
          || "未知学校",
      }));
  });

  app.post("/api/auth/applications/:id/review", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const reviewer = sessionTeacher(store, session);
    requireAdmin(reviewer);
    const id = z.string().min(1).parse((request.params as { id?: string }).id);
    const approved = z.object({ approved: z.boolean() }).parse(request.body).approved;
    return withSerializedState(store, (state) => {
      const applications = state.applications as Array<Record<string, unknown>>;
      const application = applications.find((item) => item.id === id);
      const platformAdmin = isPlatformAdminAccount(reviewer);
      if (!application || (!platformAdmin && application.schoolId !== reviewer.schoolId)) {
        throw new Error("申请记录不存在");
      }
      if (application.status !== "pending") throw new Error("申请记录不存在或已处理");
      if (application.awaitingSchoolCreation === true) {
        throw new Error("请先审核对应的新建学校申请");
      }
      application.status = approved ? "approved" : "rejected";
      application.reviewedAt = new Date().toISOString();
      application.reviewedBy = reviewer.id;
      if (approved) {
        const teachers = state.teachers;
        const index = teachers.findIndex((teacher) => teacher.id === application.teacherId);
        if (index < 0) throw new Error("申请教师不存在");
        teachers[index] = activateAffiliation(
          state,
          teachers[index],
          String(application.schoolId),
          typeof application.employeeNo === "string" ? application.employeeNo : "",
          Array.isArray(application.subjects)
            ? application.subjects.filter((item): item is string => typeof item === "string")
            : [String(application.subject)],
          Array.isArray(application.teachingGrades) ? application.teachingGrades as string[] : [],
          Array.isArray(application.teachingClassIds) ? application.teachingClassIds as string[] : [],
          typeof application.position === "string" ? application.position : "",
          application.requestSchoolAdmin === true && platformAdmin,
          Array.isArray(application.roles)
            ? normalizeTeacherRoles(application.roles.filter(
              (item): item is TeacherRole => TEACHER_ROLES.includes(item as TeacherRole),
            ))
            : ["teacher"],
        );
        if (application.requestSchoolAdmin === true && !platformAdmin) {
          const adminApplications = state.schoolAdminApplications as Array<Record<string, unknown>>;
          const alreadyPending = adminApplications.some((item) =>
            item.kind !== "teacher_roles"
            && item.teacherId === application.teacherId
            && item.schoolId === application.schoolId
            && item.status === "pending",
          );
          if (!alreadyPending) {
            adminApplications.push({
              id: randomUUID(),
              teacherId: application.teacherId,
              teacherName: application.teacherName,
              schoolId: application.schoolId,
              schoolName: application.schoolName,
              reason: "注册或入校时申请学校管理员权限",
              status: "pending",
              createdAt: new Date().toISOString(),
            });
            notifyPlatformReviewers(state, String(application.teacherId), {
              title: "新的学校管理员申请",
              content: `${String(application.teacherName || "教师")} 申请成为 ${String(application.schoolName || "当前学校")} 的学校管理员，请及时审核。`,
              actionUrl: "/admin/school-admin-applications",
            });
          }
        }
      } else if (application.registrationApplication === true) {
        const teacherIndex = state.teachers.findIndex((teacher) => teacher.id === application.teacherId);
        if (teacherIndex >= 0) {
          const target = state.teachers[teacherIndex];
          state.teachers[teacherIndex] = {
            ...target,
            affiliations: target.affiliations.map((item) => item.schoolId === application.schoolId
              ? { ...item, status: "rejected" }
              : item),
          };
        }
      }
      createNotificationInState(state, {
        recipientTeacherId: String(application.teacherId),
        type: "approval",
        title: approved ? "学校认证已通过" : "学校认证未通过",
        content: approved
          ? `你加入 ${String(application.schoolName || "学校")} 的认证已通过。`
          : `你加入 ${String(application.schoolName || "学校")} 的认证未通过。`,
        actionUrl: approved ? "/dashboard" : "/school-auth",
      });
      return { ok: true };
    });
  });

  app.post("/api/auth/platform-school/activate", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const { schoolId } = z.object({ schoolId: z.string().min(1).max(100) }).parse(request.body);
    return withSerializedState(store, (state) => {
      const index = state.teachers.findIndex((item) => item.id === session.teacherId);
      if (index < 0) throw new Error("教师不存在");
      const teacher = state.teachers[index];
      requirePlatformAdmin(teacher);
      const school = (state.schools as Array<{ id: string; name: string; accountsDisabled?: boolean }>)
        .find((item) => item.id === schoolId);
      if (!school || school.accountsDisabled) throw new Error("学校不存在或不可用");

      const contextId = `platform-school-${teacher.id}`;
      const subject = SUBJECT_OPTIONS.includes(teacher.subject) ? teacher.subject : SUBJECT_OPTIONS[0];
      const affiliations = teacher.affiliations
        .filter((item) => item.id !== contextId)
        .map((item) => ({ ...item, isCurrent: false }));
      const platformContext = {
        id: contextId,
        teacherId: teacher.id,
        schoolId: school.id,
        schoolName: school.name,
        subject,
        subjects: [...SUBJECT_OPTIONS],
        teachingGrades: [],
        teachingClassIds: [],
        homeroomClassIds: [],
        status: "active",
        role: "teacher",
        roles: ["teacher"],
        subjectGroupIds: [],
        prepGroupIds: [],
        isCurrent: true,
        joinedAt: teacher.createdAt,
        platformContext: true,
      };
      state.teachers[index] = {
        ...migrateKnowledgeTreePreferences(teacher),
        schoolId: school.id,
        subject,
        subjects: [...SUBJECT_OPTIONS],
        teachingGrades: [],
        teachingClassIds: [],
        homeroomClassIds: [],
        role: "teacher",
        roles: ["teacher"],
        subjectGroupIds: [],
        prepGroupIds: [],
        affiliations: [...affiliations, platformContext],
        currentAffiliationId: contextId,
      };
      return publicTeacher(state.teachers[index]);
    });
  });

  app.post("/api/auth/affiliations/:id/subject", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const affiliationId = z.string().min(1).parse((request.params as { id?: string }).id);
    const { subject } = z.object({ subject: z.string().trim().min(1).max(50) }).parse(request.body);
    return withSerializedState(store, (state) => {
      const index = state.teachers.findIndex((item) => item.id === session.teacherId);
      if (index < 0) throw new Error("教师不存在");
      const teacher = state.teachers[index];
      if (teacher.currentAffiliationId !== affiliationId && !teacher.affiliations.some((item) => item.id === affiliationId && item.isCurrent)) throw new Error("请先切换到所属学校");
      const target = teacher.affiliations.find((item) => item.id === affiliationId);
      if (!target || target.status !== "active" || !target.schoolId) throw new Error("当前学校身份不可用");
      const school = (state.schools as Array<{ id: string; accountsDisabled?: boolean }>).find((item) => item.id === target.schoolId);
      if (!school || school.accountsDisabled) throw new Error("当前学校身份不可用");
      const subjects = Array.isArray(target.subjects) && target.subjects.length ? target.subjects : [target.subject];
      if (!isPlatformAdminAccount(teacher) && !subjects.includes(subject)) {
        throw new Error("不能切换到未经学校批准的学科");
      }
      // Preserve the original subject of old, unlabelled directories before switching.
      const previousSubject = typeof target.subject === "string" ? target.subject : teacher.subject;
      for (const collection of ["chapters", "knowledgePoints", "thoughtMethods", "errorReasons", "directoryCatalogs"]) {
        const records = (state[collection] || []) as Array<{ teacherId?: string; subject?: string }>;
        state[collection] = records.map((record) =>
          record.teacherId === teacher.id && !record.subject
            ? { ...record, subject: previousSubject }
            : record,
        );
      }
      const backups = (state.schoolBackups || []) as Array<{ fromTeacherId: string; subject?: string }>;
      state.schoolBackups = backups.map((backup) =>
        backup.fromTeacherId === teacher.id && !backup.subject
          ? { ...backup, subject: previousSubject }
          : backup,
      );
      // 未记录学科的历史资源同样归入切换前的学科，避免切换后整库“消失”。
      backfillResourceSubjects(state, teacher.id, previousSubject);
      state.teachers[index] = {
        ...migrateKnowledgeTreePreferences(teacher), subject, subjects, currentAffiliationId: affiliationId,
        affiliations: teacher.affiliations.map((item) => item.id === affiliationId ? { ...item, subject, subjects } : item),
      };
      return publicTeacher(state.teachers[index]);
    });
  });

  app.post("/api/auth/affiliations/:id/activate", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const affiliationId = z.string().min(1).parse((request.params as { id?: string }).id);
    return withSerializedState(store, (state) => {
      const index = state.teachers.findIndex((teacher) => teacher.id === session.teacherId);
      if (index < 0) throw new Error("教师不存在");
      const teacher = state.teachers[index];
      const target = teacher.affiliations.find((item) => item.id === affiliationId);
      if (!target || target.status !== "active") throw new Error("所属单位不存在或不可用");
      if (target.platformContext && !isPlatformAdminAccount(teacher)) {
        throw new Error("当前账号无平台管理员权限");
      }
      if (typeof target.schoolId === "string") {
        const school = (state.schools as Array<{ id: string; accountsDisabled?: boolean }>).find((item) => item.id === target.schoolId);
        if (school?.accountsDisabled) {
          throw new Error("该学校账号已停用，请使用个人身份");
        }
      }
      const affiliations = teacher.affiliations.map((item) => ({ ...item, isCurrent: item.id === affiliationId }));
      state.teachers[index] = {
        ...migrateKnowledgeTreePreferences(teacher),
        schoolId: (target.schoolId as string | null) || null,
        subject: String(target.subject || ""),
        subjects: Array.isArray(target.subjects) && target.subjects.length ? target.subjects as string[] : [String(target.subject || "")],
        teachingGrades: Array.isArray(target.teachingGrades) ? target.teachingGrades as string[] : [],
        teachingClassIds: Array.isArray(target.teachingClassIds) ? target.teachingClassIds as string[] : [],
        homeroomClassIds: Array.isArray(target.homeroomClassIds) ? target.homeroomClassIds as string[] : [],
        employeeNo: typeof target.employeeNo === "string" ? target.employeeNo : undefined,
        status: target.status as TeacherRecord["status"],
        role: target.role as TeacherRecord["role"],
        roles: target.roles as string[],
        subjectGroupIds: target.subjectGroupIds as string[],
        prepGroupIds: target.prepGroupIds as string[],
        affiliations,
        currentAffiliationId: affiliationId,
      };
      return publicTeacher(state.teachers[index]);
    });
  });

  app.get("/api/auth/teachers", async (request) => {
    const session = await requireSession(request, store);
    const teacher = sessionTeacher(store, session);
    const state = store.loadState();
    return state.teachers
      .filter((item) => item.schoolId === teacher.schoolId)
      .map(publicTeacher);
  });
}
