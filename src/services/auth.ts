import type {
  RegistrationAuthorization,
  RegistrationAuthorizationKind,
  RegistrationContext,
  PlatformAccessSettings,
  SchoolAdminApplication,
  SchoolApplication,
  Teacher,
  TeacherAffiliation,
  TeacherRoleApplication,
  TeacherPermissionApplication,
  TeacherPermissionFields,
  TeacherRole,
} from "@/types";
import { apiRequest, setCsrfToken } from "./api";

interface AuthPayload {
  teacher: Teacher | null;
  csrfToken: string | null;
  pending?: boolean;
}

let currentTeacher: Teacher | null = null;
let teacherCache: Teacher[] = [];

function storeAuth(payload: { teacher: Teacher; csrfToken: string }): Teacher {
  currentTeacher = payload.teacher;
  setCsrfToken(payload.csrfToken);
  return payload.teacher;
}

export const authService = {
  async init(): Promise<Teacher | null> {
    const payload = await apiRequest<AuthPayload>("/api/auth/current");
    if (!payload.teacher || !payload.csrfToken) {
      currentTeacher = null;
      setCsrfToken(null);
      return null;
    }
    return storeAuth({ teacher: payload.teacher, csrfToken: payload.csrfToken });
  },

  async getRegistrationContext(phone: string): Promise<RegistrationContext> {
    return apiRequest<RegistrationContext>(`/api/auth/registration-context?phone=${encodeURIComponent(phone)}`);
  },

  async getAccessSettings(): Promise<PlatformAccessSettings> {
    return apiRequest<PlatformAccessSettings>("/api/auth/access-settings");
  },

  async updateAccessSettings(settings: PlatformAccessSettings): Promise<PlatformAccessSettings> {
    return apiRequest<PlatformAccessSettings>("/api/auth/access-settings", {
      method: "PUT",
      body: JSON.stringify(settings),
    }, true);
  },

  async getIdentityContext(phone: string): Promise<{ phone: string; teacher: boolean; parent: boolean }> {
    return apiRequest<{ phone: string; teacher: boolean; parent: boolean }>(
      `/api/auth/identity-context?phone=${encodeURIComponent(phone)}`,
    );
  },

  async register(
    input: {
      email?: string;
      password: string;
      name: string;
      phone: string;
      schoolId?: string;
      newSchool?: { name: string; code?: string; city: string; description?: string };
      subject: string;
      teachingGrades?: string[];
      roles?: TeacherRole[];
      requestSchoolAdmin?: boolean;
    } | string,
    password?: string,
    name?: string,
    phone?: string,
  ): Promise<Teacher | null> {
    const payload = typeof input === "string"
      ? { email: input, password: password || "", name: name || "", phone: phone || "" }
      : input;
    const result = await apiRequest<AuthPayload>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (!result.teacher || !result.csrfToken) {
      currentTeacher = null;
      setCsrfToken(null);
      return null;
    }
    return storeAuth({ teacher: result.teacher, csrfToken: result.csrfToken });
  },

  async login(identifier: string, password: string): Promise<Teacher> {
    return storeAuth(await apiRequest<AuthPayload>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    }));
  },

  /**
   * 扫描端“本校任一老师登录认证”。与普通登录共用同一套密码校验与会话，
   * 服务端会校验账号必须在所绑定学校有在职身份，并自动切换到该校身份。
   */
  async scannerLogin(schoolId: string, identifier: string, password: string): Promise<Teacher> {
    return storeAuth(await apiRequest<AuthPayload>("/api/auth/scanner-login", {
      method: "POST",
      body: JSON.stringify({ schoolId, identifier, password }),
    }));
  },

  async logout(): Promise<void> {
    await apiRequest("/api/auth/logout", { method: "POST" }, true);
    currentTeacher = null;
    teacherCache = [];
    setCsrfToken(null);
  },

  async listRegistrationAuthorizations(): Promise<RegistrationAuthorization[]> {
    return apiRequest<RegistrationAuthorization[]>("/api/auth/registration-authorizations");
  },

  async createRegistrationAuthorization(
    phone: string,
    kind: RegistrationAuthorizationKind,
    schoolId?: string,
  ): Promise<RegistrationAuthorization> {
    return apiRequest<RegistrationAuthorization>("/api/auth/registration-authorizations", {
      method: "POST",
      body: JSON.stringify({ phone, kind, ...(schoolId ? { schoolId } : {}) }),
    }, true);
  },

  async revokeRegistrationAuthorization(id: string): Promise<void> {
    await apiRequest(`/api/auth/registration-authorizations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }, true);
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await apiRequest("/api/auth/password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    }, true);
  },

  async resetTeacherPassword(teacherId: string, newPassword?: string): Promise<{ password: string }> {
    return apiRequest<{ password: string }>(`/api/auth/teachers/${encodeURIComponent(teacherId)}/password-reset`, {
      method: "POST",
      body: JSON.stringify(newPassword ? { newPassword } : {}),
    }, true);
  },

  async setTeacherDisabled(teacherId: string, disabled: boolean): Promise<void> {
    await apiRequest(`/api/auth/teachers/${encodeURIComponent(teacherId)}/disabled`, {
      method: "PATCH",
      body: JSON.stringify({ disabled }),
    }, true);
  },

  async setSchoolAccountsDisabled(schoolId: string, disabled: boolean): Promise<void> {
    await apiRequest(`/api/auth/schools/${encodeURIComponent(schoolId)}/accounts-disabled`, {
      method: "PATCH",
      body: JSON.stringify({ disabled }),
    }, true);
  },

  async bindEmail(email: string): Promise<Teacher> {
    const teacher = await apiRequest<Teacher>("/api/auth/email", {
      method: "PATCH",
      body: JSON.stringify({ email }),
    }, true);
    currentTeacher = teacher;
    return teacher;
  },

  async updateProfile(patch: {
    nickname?: string;
    subject?: string;
    teachingGrades?: string[];
    knowledgeTreeEnabled?: Partial<Record<"chapter" | "knowledge" | "method" | "error", boolean>>;
  }): Promise<Teacher> {
    const teacher = await apiRequest<Teacher>("/api/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(patch),
    }, true);
    currentTeacher = teacher;
    return teacher;
  },

  getCurrentTeacher(): Teacher | null {
    return currentTeacher;
  },

  async refreshCurrentTeacher(): Promise<Teacher | null> {
    return this.init();
  },

  async listTeachers(): Promise<Teacher[]> {
    teacherCache = await apiRequest<Teacher[]>("/api/auth/teachers");
    return teacherCache;
  },

  getTeacherById(id: string): Teacher | null {
    if (currentTeacher?.id === id) return currentTeacher;
    return teacherCache.find((teacher) => teacher.id === id) || null;
  },

  async applySchool(
    _teacherId: string,
    schoolId: string,
    employeeNo: string,
    subjects: string[] | string,
    proofFileId?: string,
    teachingGrades: string[] = [],
    position = "",
    requestSchoolAdmin = false,
    roles: TeacherRole[] = ["teacher"],
  ): Promise<SchoolApplication> {
    const normalizedSubjects = Array.isArray(subjects) ? subjects : [subjects];
    return apiRequest<SchoolApplication>("/api/auth/applications", {
      method: "POST",
      body: JSON.stringify({
        schoolId,
        employeeNo,
        subjects: normalizedSubjects,
        proofFileId,
        teachingGrades,
        position,
        requestSchoolAdmin,
        roles,
      }),
    }, true);
  },

  async getApplicationsByTeacher(_teacherId: string): Promise<SchoolApplication[]> {
    return apiRequest<SchoolApplication[]>("/api/auth/applications/mine");
  },

  async getPendingApplications(_schoolId: string): Promise<SchoolApplication[]> {
    return apiRequest<SchoolApplication[]>("/api/auth/applications/pending");
  },

  async reviewApplication(applicationId: string, approved: boolean): Promise<void> {
    await apiRequest(`/api/auth/applications/${encodeURIComponent(applicationId)}/review`, {
      method: "POST",
      body: JSON.stringify({ approved }),
    }, true);
  },


  async applySchoolAdmin(reason: string): Promise<SchoolAdminApplication> {
    return apiRequest<SchoolAdminApplication>("/api/auth/admin-applications", {
      method: "POST",
      body: JSON.stringify({ reason }),
    }, true);
  },

  async getMySchoolAdminApplications(): Promise<SchoolAdminApplication[]> {
    return apiRequest<SchoolAdminApplication[]>("/api/auth/admin-applications/mine");
  },

  async getPendingSchoolAdminApplications(): Promise<SchoolAdminApplication[]> {
    return apiRequest<SchoolAdminApplication[]>("/api/auth/admin-applications/pending");
  },

  async reviewSchoolAdminApplication(id: string, approved: boolean): Promise<void> {
    await apiRequest(`/api/auth/admin-applications/${encodeURIComponent(id)}/review`, {
      method: "POST",
      body: JSON.stringify({ approved }),
    }, true);
  },

  async applyTeacherPermissions(fields: TeacherPermissionFields, reason: string): Promise<TeacherPermissionApplication> {
    return apiRequest<TeacherPermissionApplication>("/api/auth/permission-applications", {
      method: "POST", body: JSON.stringify({ ...fields, reason }),
    }, true);
  },

  async getMyTeacherPermissionApplications(): Promise<TeacherPermissionApplication[]> {
    return apiRequest<TeacherPermissionApplication[]>("/api/auth/permission-applications/mine");
  },

  async getPendingTeacherPermissionApplications(): Promise<TeacherPermissionApplication[]> {
    return apiRequest<TeacherPermissionApplication[]>("/api/auth/permission-applications/pending");
  },

  async reviewTeacherPermissionApplication(id: string, approved: boolean, adjustments?: TeacherPermissionFields): Promise<void> {
    await apiRequest(`/api/auth/permission-applications/${encodeURIComponent(id)}/review`, {
      method: "POST", body: JSON.stringify({ approved, ...(adjustments ? { adjustments } : {}) }),
    }, true);
  },

  async applyTeacherRoles(roles: TeacherRole[], reason: string): Promise<TeacherRoleApplication> {
    return apiRequest<TeacherRoleApplication>("/api/auth/role-applications", {
      method: "POST",
      body: JSON.stringify({ roles, reason }),
    }, true);
  },

  async getMyTeacherRoleApplications(): Promise<TeacherRoleApplication[]> {
    return apiRequest<TeacherRoleApplication[]>("/api/auth/role-applications/mine");
  },

  async getPendingTeacherRoleApplications(): Promise<TeacherRoleApplication[]> {
    return apiRequest<TeacherRoleApplication[]>("/api/auth/role-applications/pending");
  },

  async reviewTeacherRoleApplication(id: string, approved: boolean, approvedRoles?: TeacherRole[]): Promise<void> {
    await apiRequest(`/api/auth/role-applications/${encodeURIComponent(id)}/review`, {
      method: "POST",
      body: JSON.stringify({ approved, ...(approvedRoles ? { approvedRoles } : {}) }),
    }, true);
  },

  async updateTeacherTeachingProfile(
    teacherId: string,
    patch: {
      subject?: string;
      subjects?: string[];
      teachingGrades?: string[];
      teachingClassIds?: string[];
      homeroomClassIds?: string[];
    },
  ): Promise<Teacher> {
    return apiRequest<Teacher>(`/api/auth/teachers/${encodeURIComponent(teacherId)}/teaching-profile`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }, true);
  },

  getAffiliations(teacherId: string): TeacherAffiliation[] {
    if (!currentTeacher || currentTeacher.id !== teacherId) return [];
    return currentTeacher.affiliations || [];
  },

  getCurrentAffiliation(teacherId: string): TeacherAffiliation | null {
    const affiliations = this.getAffiliations(teacherId);
    return affiliations.find((item) => item.id === currentTeacher?.currentAffiliationId)
      || affiliations.find((item) => item.isCurrent)
      || affiliations[0]
      || null;
  },

  async switchPlatformSchool(schoolId: string): Promise<Teacher> {
    const teacher = await apiRequest<Teacher>("/api/auth/platform-school/activate", {
      method: "POST", body: JSON.stringify({ schoolId }),
    }, true);
    currentTeacher = teacher;
    return teacher;
  },

  async switchSubject(affiliationId: string, subject: string): Promise<Teacher> {
    const teacher = await apiRequest<Teacher>(`/api/auth/affiliations/${encodeURIComponent(affiliationId)}/subject`, {
      method: "POST", body: JSON.stringify({ subject }),
    }, true);
    currentTeacher = teacher;
    return teacher;
  },

  async switchAffiliation(_teacherId: string, affiliationId: string): Promise<TeacherAffiliation> {
    const teacher = await apiRequest<Teacher>(`/api/auth/affiliations/${encodeURIComponent(affiliationId)}/activate`, {
      method: "POST",
    }, true);
    currentTeacher = teacher;
    const affiliation = this.getCurrentAffiliation(teacher.id);
    if (!affiliation) throw new Error("身份切换失败");
    return affiliation;
  },
};
