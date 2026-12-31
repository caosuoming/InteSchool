import { createStateDraft } from "./state-draft.js";
import type { DuplicateSchedule } from "./domain/scheduledDuplicate.js";
import { DuplicateScanQueue } from "./duplicate-scan-queue.js";
import type { AppState, SessionUser, TeacherRecord } from "./types.js";
import { highestTeacherRoleLevel, isTeacherRole, TEACHER_ROLE_LEVEL } from "../src/lib/teacher-roles.js";
import { isPlatformAdminAccount } from "../src/lib/platform-admin.js";
import { runWithState } from "./runtime-db.js";
import { serviceRegistry, type ServiceName } from "./service-registry.js";
import { serviceParameters } from "./service-metadata.js";
import type { DatabaseStore } from "./database.js";
import { EXAM_MANAGER_ROLES } from "../src/lib/exam-permissions.js";
import { personalResourceScopeId } from "../src/lib/personal-resource-scope.js";
import {
  captureResourceIds,
  filterPersonalResources,
  isSubjectScopedResource,
  selectedSubject,
  tagNewPersonalResources,
} from "./lib/resource-subject.js";
import {
  canHomeroomUpdateStudentStatus,
  canManageStudentArchive,
  isHomeroomStudent,
} from "./student-archive-permissions.js";

const PUBLIC_CALLS = new Set([
  "school.listSchools",
  "school.searchSchools",
  "school.getSchool",
  "scanner.listPublishedAnswerSheets",
  "class.listClassroomChoices",
  "classroomDevice.listPublicClassroomNumbers",
  "classroomDevice.clearInstallationBinding",
  "classroomDevice.bindDevice",
  "classroomDevice.getDeviceSession",
  "classroomDevice.getClassroomSnapshot",
  "classroomDevice.getHomeworkAnswers",
  "classroomDevice.getLinkedBoards",
  "classroomDevice.reportHeartbeat",
  "classroomDevice.recordClassroomQuestionProgress",
  "grade.getPublishedReportByToken",
  "help.getSharedChangelog",
]);

export function isPublicRpcCall(service: string, method: string): boolean {
  return PUBLIC_CALLS.has(`${service}.${method}`);
}

const EXAM_MANAGER_MUTATIONS = new Set([
  "importExam",
  "saveCohortTemplateProfile",
  "saveCohortSettings",
  "copyCohortSettings",
  "updateExamSettings",
  "saveExamStatistics",
  "updateExamMetadata",
  "setExamAccess",
  "createExamOneTimePassword",
  "adjustExamScore",
  "publishExamResults",
  "unpublishExamResults",
  "deleteExam",
]);
const SCHOOL_ROSTER_MUTATIONS = new Set([
  "createSchoolGrade",
  "updateSchoolGrade",
  "advanceSchoolGrade",
  "decreaseSchoolGrade",
  "graduateSchoolGrade",
  "bulkCreateSchoolClasses",
  "bulkImportStudents",
  "createSchoolClass",
  "addStudent",
  "deleteClass",
  "updateSchoolClass",
  "updateStudent",
  "transferStudent",
  "suspendStudent",
  "graduateStudent",
  "transferOutStudent",
  "graduateClass",
  "resumeStudent",
  "deleteStudent",
  "restoreStudent",
  "restoreSchoolClass",
]);
const SCHOOL_ROSTER_MANAGER_ROLES = new Set(["gradeLeader", "vicePrincipal", "principal"]);
const RECYCLE_BIN_LIST_CALLS = new Set([
  "examPaper.listPaperRecycleBin",
  "lecture.listLectureRecycleBin",
  "courseware.listCoursewareRecycleBin",
  "material.listMaterialRecycleBin",
]);
/** 答题卡版面快照：含标准答案，仅资源所有者或本校教师可读取。 */
const ANSWER_SHEET_SNAPSHOT_CALLS = new Set([
  "examPaper.listAnswerSheetSnapshots",
  "examPaper.getAnswerSheetSnapshot",
  "lecture.listAnswerSheetSnapshots",
  "lecture.getAnswerSheetSnapshot",
]);
const READ_PREFIXES = ["list", "get", "search", "check", "is", "verify", "annotate"];
const READ_METHODS = new Set([
  "webAnalyzeQuestion",
  "generateKnowledgePoint",
]);
const MUTATING_READ_PREFIX_CALLS = new Set([
  "courseware.listCoursewarePage",
  "examPublish.checkExpiry",
  "knowledge.listChapters",
  "knowledge.listKnowledgePoints",
  "knowledge.getAliasIds",
  "knowledge.listDirectoryCatalogs",
  "settings.listSettings",
  "settings.listClassTypes",
  "settings.listExamPaperTypes",
  "settings.listLectureTypes",
]);
const PERSONAL_DIRECTORY_SCOPE_ARG_INDEX: Partial<Record<string, number>> = {
  listChapters: 0,
  listKnowledgePoints: 0,
  listThoughtMethods: 0,
  getAliasIds: 1,
  getChapterTree: 0,
  getKnowledgeTree: 0,
  getMethodTree: 0,
  getErrorReasonTree: 0,
  addChapter: 0,
  addKnowledgePoint: 0,
  addThoughtMethod: 0,
};
const PERSONAL_SETTINGS_SCOPE_ARG_INDEX: Partial<Record<string, number>> = {
  listSettings: 0,
  createSetting: 0,
  listClassTypes: 0,
  createClassType: 0,
  listExamPaperTypes: 0,
  createExamPaperType: 0,
  listLectureTypes: 0,
  createLectureType: 0,
};
const PERSONAL_SETTINGS_ID_MUTATIONS = new Set([
  "updateSetting",
  "deleteSetting",
  "toggleSetting",
  "batchUpdateSortOrder",
  "updateClassType",
  "deleteClassType",
  "toggleClassType",
  "batchUpdateClassTypeSortOrder",
  "updateExamPaperType",
  "deleteExamPaperType",
  "toggleExamPaperType",
  "batchUpdateExamPaperTypeSortOrder",
  "updateLectureType",
  "deleteLectureType",
  "toggleLectureType",
  "batchUpdateLectureTypeSortOrder",
]);

const PERSONAL_RESOURCE_SERVICES = new Set<ServiceName>([
  "courseware",
  "ai",
  "dashboard",
  "basket",
  "scheduledDuplicate",
  "board",
  "donation",
  "examPaper",
  "extract",
  "lecture",
  "material",
  "question",
  "quota",
  "resourceReclassification",
  "resourceFolder",
  "settings",
  "share",
  "uploadDuplicate",
]);

const TARGET_COLLECTION: Partial<Record<ServiceName, string>> = {
  ai: "documents",
  basket: "baskets",
  board: "boards",
  class: "schoolClasses",
  classroomHomework: "classroomHomeworks",
  classroomNotice: "classroomNotices",
  courseware: "coursewares",
  examArrangement: "examArrangements",
  examPaper: "examPapers",
  examPublish: "examPublications",
  grade: "gradeExams",
  knowledge: "knowledgePoints",
  lecture: "lectures",
  lessonCourseware: "lessonCoursewares",
  material: "materials",
  organization: "subjectGroups",
  prep: "prepTasks",
  question: "questions",
  reflection: "reflections",
  resourceFolder: "resourceFolders",
  schoolBackup: "schoolBackups",
  settings: "schoolSettings",
  share: "shareRecords",
};

const SHARE_RESOURCE_COLLECTIONS: Record<string, string> = {
  question: "questions",
  examPaper: "examPapers",
  lecture: "lectures",
  courseware: "coursewares",
  material: "materials",
};

const OWNER_KEYS = ["teacherId", "ownerId", "createdBy", "fromTeacherId", "publisherId"];
const SCHOOL_KEYS = ["schoolId", "publisherSchoolId", "fromSchoolId"];
const SENSITIVE_KEYS = new Set([
  "password",
  "passwordHash",
  "password_hash",
  "viewPassword",
  "viewPasswordHash",
  "deviceTokenHash",
  "wechatOpenId",
  "wechatUnionId",
  "wecomUserId",
  "wecomCorpId",
]);

const ADMIN_TARGET_TEACHER_CALLS = new Set([
  "organization.addMember",
  "organization.removeMember",
  "organization.addPrepMember",
  "organization.removePrepMember",
  "organization.updateTeacherRoles",
  "organization.setTeacherSchoolRole",
]);

const ORGANIZATION_ADMIN_ONLY_METHODS = new Set([
  "createDepartment",
  "updateDepartment",
  "deleteDepartment",
]);


class SerialExecutor {
  private tail = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task, task);
    this.tail = result.then(() => undefined, () => undefined);
    return result;
  }
}

const executor = new SerialExecutor();

function sharedStateReader(store: DatabaseStore): (() => AppState) | null {
  const readState = (store as DatabaseStore & { readState?: () => AppState }).readState;
  return typeof readState === "function" ? readState.bind(store) : null;
}

export function withSerializedState<T>(
  store: DatabaseStore,
  task: (state: AppState) => Promise<T> | T,
): Promise<T> {
  return executor.run(async () => {
    const readSharedState = sharedStateReader(store);
    if (readSharedState) {
      const before = readSharedState();
      const draft = createStateDraft(before);
      const result = await task(draft.state);
      await store.saveState(before, draft.finish(), true);
      return result;
    }

    // Compatibility for lightweight test/custom stores that only implement the
    // original loadState/saveState contract. Production DatabaseStore always
    // takes the optimized shared-snapshot branch above.
    const state = store.loadState();
    const before = structuredClone(state);
    const result = await task(state);
    await store.saveState(before, state);
    return result;
  });
}

export async function withReadOnlyState<T>(
  store: DatabaseStore,
  task: (state: AppState) => Promise<T> | T,
): Promise<T> {
  const readSharedState = sharedStateReader(store);
  return task(readSharedState ? readSharedState() : store.loadState());
}

const duplicateQueues = new WeakMap<DatabaseStore, DuplicateScanQueue>();
function duplicateQueue(store: DatabaseStore): DuplicateScanQueue {
  let queue = duplicateQueues.get(store);
  if (!queue) {
    queue = new DuplicateScanQueue(store, { read: withReadOnlyState, write: withSerializedState });
    duplicateQueues.set(store, queue);
  }
  return queue;
}

export async function enqueueDueDuplicateSchedules(store: DatabaseStore, onError: (error: unknown) => void): Promise<void> {
  const now = new Date().toISOString();
  const due = await withReadOnlyState(store, (state) => ((state.duplicateSchedules || []) as DuplicateSchedule[])
    .filter((schedule) => schedule.enabled && schedule.nextRunAt && schedule.nextRunAt <= now));
  const queue = duplicateQueue(store);
  for (const schedule of due) {
    if (queue.status(schedule.id) === "queued" || queue.status(schedule.id) === "running") continue;
    void queue.enqueue(schedule, now).catch(onError);
  }
}

function isReadOnly(service: ServiceName, method: string): boolean {
  if (MUTATING_READ_PREFIX_CALLS.has(`${service}.${method}`)) return false;
  return READ_METHODS.has(method) || READ_PREFIXES.some((prefix) => method.startsWith(prefix));
}

function activeRole(teacher: TeacherRecord): string {
  const affiliation = teacher.affiliations?.find((item) => item.id === teacher.currentAffiliationId)
    || teacher.affiliations?.find((item) => item.isCurrent);
  return typeof affiliation?.role === "string" ? affiliation.role : teacher.role;
}

function isAdmin(teacher: TeacherRecord): boolean {
  return activeRole(teacher) === "school_admin" || isPlatformAdminAccount(teacher);
}

function isPlatformAdmin(teacher: TeacherRecord): boolean {
  return isPlatformAdminAccount(teacher);
}

function activeAffiliation(teacher: TeacherRecord): Record<string, unknown> | null {
  return teacher.affiliations?.find((item) => item.id === teacher.currentAffiliationId)
    || teacher.affiliations?.find((item) => item.isCurrent)
    || null;
}

function schoolAffiliation(teacher: TeacherRecord, schoolId: string): Record<string, unknown> | null {
  return teacher.affiliations?.find((item) => item.schoolId === schoolId) || null;
}

function affiliationRoles(affiliation: Record<string, unknown> | null, teacher: TeacherRecord) {
  return Array.isArray(affiliation?.roles)
    ? affiliation.roles.filter(isTeacherRole)
    : teacher.roles.filter(isTeacherRole);
}

function affiliationGrades(affiliation: Record<string, unknown> | null, teacher: TeacherRecord): string[] {
  return Array.isArray(affiliation?.teachingGrades)
    ? affiliation.teachingGrades.filter((grade): grade is string => typeof grade === "string")
    : Array.isArray(teacher.teachingGrades)
      ? teacher.teachingGrades.filter((grade): grade is string => typeof grade === "string")
      : [];
}

function sharesManagedGrade(manager: TeacherRecord, target: TeacherRecord, schoolId: string): boolean {
  const managerGrades = new Set(affiliationGrades(schoolAffiliation(manager, schoolId), manager));
  if (managerGrades.size === 0) return false;
  return affiliationGrades(schoolAffiliation(target, schoolId), target).some((grade) => managerGrades.has(grade));
}

function canUpdateTeacherRoles(
  state: AppState,
  manager: TeacherRecord,
  teacherId: unknown,
  schoolId: unknown,
  roles: unknown,
): boolean {
  if (typeof teacherId !== "string" || typeof schoolId !== "string" || !Array.isArray(roles) || !roles.every(isTeacherRole)) return false;
  const target = state.teachers.find((item) => item.id === teacherId);
  if (!target || !schoolAffiliation(target, schoolId)) return false;
  if (isPlatformAdmin(manager)) return manager.schoolId === schoolId;
  if (manager.schoolId !== schoolId) return false;
  if (isAdmin(manager)) return true;
  if (target.id === manager.id) return false;

  const managerRoles = affiliationRoles(schoolAffiliation(manager, schoolId), manager);
  const managerLevel = highestTeacherRoleLevel(managerRoles);
  if (managerLevel < TEACHER_ROLE_LEVEL.gradeLeader) return false;
  if (managerLevel === TEACHER_ROLE_LEVEL.gradeLeader && !sharesManagedGrade(manager, target, schoolId)) return false;

  const targetLevel = highestTeacherRoleLevel(affiliationRoles(schoolAffiliation(target, schoolId), target));
  if (targetLevel >= managerLevel) return false;

  const requestedRoles = roles.filter((role) => role !== "teacher");
  return requestedRoles.every((role) => TEACHER_ROLE_LEVEL[role] < managerLevel);
}

function canMutateOrganization(
  state: AppState,
  teacher: TeacherRecord,
  method: string,
  args: unknown[],
): boolean {
  if (method === "setTeacherSchoolRole") return isPlatformAdmin(teacher);
  if (ORGANIZATION_ADMIN_ONLY_METHODS.has(method)) return isAdmin(teacher);
  if (method === "updateTeacherRoles") {
    return canUpdateTeacherRoles(state, teacher, args[0], args[1], args[2]);
  }
  if (isAdmin(teacher)) return true;

  const roles = affiliationRoles(activeAffiliation(teacher), teacher);
  const level = highestTeacherRoleLevel(roles);
  if (["createSubjectGroup", "updateSubjectGroup", "deleteSubjectGroup", "addMember", "removeMember"].includes(method)) {
    return level >= TEACHER_ROLE_LEVEL.subjectLeader;
  }
  if (["createPrepGroup", "updatePrepGroup", "deletePrepGroup", "addPrepMember", "removePrepMember"].includes(method)) {
    return level >= TEACHER_ROLE_LEVEL.prepLeader;
  }
  return false;
}

function canManageExams(teacher: TeacherRecord): boolean {
  if (isAdmin(teacher)) return true;
  const affiliation = teacher.affiliations?.find((item) => item.id === teacher.currentAffiliationId)
    || teacher.affiliations?.find((item) => item.isCurrent);
  const roles = Array.isArray(affiliation?.roles) && affiliation.roles.length > 0
    ? affiliation.roles
    : teacher.roles;
  return roles.some((role) => EXAM_MANAGER_ROLES.includes(role as (typeof EXAM_MANAGER_ROLES)[number]));
}

function canManageSchoolRoster(teacher: TeacherRecord): boolean {
  if (isAdmin(teacher)) return true;
  const affiliation = teacher.affiliations?.find((item) => item.id === teacher.currentAffiliationId)
    || teacher.affiliations?.find((item) => item.isCurrent);
  const roles = Array.isArray(affiliation?.roles) ? affiliation.roles : teacher.roles;
  return roles.some((role) => SCHOOL_ROSTER_MANAGER_ROLES.has(String(role)));
}

function canManagePersonalExternalStudent(
  state: AppState,
  teacher: TeacherRecord,
  studentId: unknown,
): boolean {
  if (typeof studentId !== "string") return false;
  const students = state.students as Array<{ id: string; isExternal?: boolean }>;
  const personalClasses = state.personalClasses as Array<{
    teacherId: string;
    studentIds: string[];
  }>;
  const student = students.find((item) => item.id === studentId);
  if (!student?.isExternal) return false;
  return personalClasses.some((personalClass) =>
    personalClass.teacherId === teacher.id && personalClass.studentIds.includes(studentId),
  );
}

function findRecord(state: AppState, id: string): Record<string, unknown> | null {
  for (const value of Object.values(state)) {
    if (!Array.isArray(value)) continue;
    const found = value.find((item) => item && typeof item === "object" && (item as { id?: unknown }).id === id);
    if (found) return found as Record<string, unknown>;
  }
  return null;
}

function recordOwner(record: Record<string, unknown>): string | null {
  for (const key of OWNER_KEYS) {
    if (typeof record[key] === "string") return record[key] as string;
  }
  return null;
}

function recordSchool(record: Record<string, unknown>): string | null {
  for (const key of SCHOOL_KEYS) {
    if (typeof record[key] === "string") return record[key] as string;
  }
  return null;
}

function canReadQuestion(record: Record<string, unknown>, teacher: TeacherRecord): boolean {
  return recordOwner(record) === teacher.id || record.isShared === true;
}

function isShareRecipient(record: Record<string, unknown>, teacher: TeacherRecord): boolean {
  if (typeof record.toTeacherId === "string") return record.toTeacherId === teacher.id;
  if (record.scope === "public") return true;
  if (record.scope === "school") {
    const targetSchoolId = typeof record.toSchoolId === "string"
      ? record.toSchoolId
      : record.fromSchoolId;
    return targetSchoolId === teacher.schoolId;
  }
  return false;
}

const SUBJECT_SCOPE_ERROR = "该资源不属于当前学科，请切换到对应学科后再操作";
/** 需要按当前学科校验写入权限的资源集合。 */
const SUBJECT_GUARDED_COLLECTIONS = new Set([
  "questions",
  "examPapers",
  "lectures",
  "coursewares",
  "materials",
  "resourceFolders",
  "baskets",
]);
/** 以教师 ID 为首参、需单独校验学科的资源篮与专辑写操作。 */
const TEACHER_SCOPED_MUTATIONS: Partial<Record<ServiceName, readonly string[]>> = {
  basket: ["addQuestionToDefault", "setDefaultBasket", "updateQuestionBaskets", "addQuestion", "addQuestionsToBasket", "addMaterial", "removeQuestion", "removeMaterial"],
  resourceFolder: ["removeResourceFromAll", "createFolder"],
};
/** 专辑可以容纳的资源库类型与其集合名。 */
const FOLDER_RESOURCE_COLLECTIONS: Record<string, string> = {
  examPaper: "examPapers",
  lecture: "lectures",
  courseware: "coursewares",
};
/** 会从本人资源库向外输出资源的接口；源资源必须属于当前学科。 */
const SUBJECT_EXPORT_CALLS = new Set([
  "share.createShare",
  "share.donateResources",
  "share.checkDonationCandidates",
  "donation.donateResources",
  "donation.checkDonation",
]);
const SHAREABLE_RESOURCE_COLLECTIONS: Record<string, string> = {
  question: "questions",
  examPaper: "examPapers",
  lecture: "lectures",
  courseware: "coursewares",
  material: "materials",
};

/** 按 ID 校验本人资源是否属于当前学科，不属于时抛出中文错误。 */
function assertSubjectScopedIds(
  state: AppState,
  teacher: TeacherRecord,
  collection: string,
  ids: readonly unknown[],
): void {
  const records = (state[collection] || []) as Array<Record<string, unknown>>;
  for (const id of ids) {
    if (typeof id !== "string" || !id) continue;
    const record = records.find((item) => item.id === id);
    if (!record || recordOwner(record) !== teacher.id) continue;
    if (!isSubjectScopedResource(state, teacher, record)) throw new Error(SUBJECT_SCOPE_ERROR);
  }
}

/** 按请求项校验待分享/捐赠的源资源是否属于当前学科。 */
function assertSubjectScopedRequests(
  state: AppState,
  teacher: TeacherRecord,
  requests: unknown,
): void {
  if (!Array.isArray(requests)) return;
  for (const request of requests) {
    if (!request || typeof request !== "object") continue;
    const { resourceType, resourceId } = request as { resourceType?: unknown; resourceId?: unknown };
    const collection = typeof resourceType === "string"
      ? SHAREABLE_RESOURCE_COLLECTIONS[resourceType]
      : undefined;
    if (collection) assertSubjectScopedIds(state, teacher, collection, [resourceId]);
  }
}

/**
 * 详情接口：其他学科的资源一律不可见，前端按“不存在”处理。
 */
const SUBJECT_DETAIL_CALLS = new Set([
  "examPaper.getPaper",
  "lecture.getLecture",
  "courseware.getCourseware",
  "material.getMaterial",
  "basket.getBasket",
  "basket.getDefaultBasket",
  "examPaper.getExtractCopy",
  "lecture.getExtractCopy",
]);
/**
 * 按当前学科过滤的列表接口。
 * 题库列表由 authorize 注入学科条件（显式 ID 引用除外），此处不再重复过滤。
 */
const SUBJECT_SCOPED_LIST_CALLS = new Set([
  "examPaper.listPapers",
  "lecture.listLectures",
  "courseware.listCoursewares",
  "material.listMaterials",
  "resourceFolder.listFolders",
  "basket.listBaskets",
  "basket.listBasketsForQuestion",
]);

function filterAuthorizedResult(
  state: AppState,
  service: ServiceName,
  method: string,
  result: unknown,
  teacher: TeacherRecord | null,
): unknown {
  if (teacher && (service === "examPaper" || service === "lecture") && method === "listPublishedAnswerSheets" && Array.isArray(result)) {
    const schoolId = teacher.schoolId || personalResourceScopeId(teacher.id);
    return result.filter((item) => item && typeof item === "object" && (item as { schoolId?: string }).schoolId === schoolId);
  }
  // 回收站条目只允许所有者本人查看，即使同校其他教师也不可见；其他学科的条目同样不可见。
  if (teacher && RECYCLE_BIN_LIST_CALLS.has(`${service}.${method}`) && Array.isArray(result)) {
    return result.filter((item) => item && typeof item === "object"
      && (item as { teacherId?: string }).teacherId === teacher.id
      && isSubjectScopedResource(state, teacher, item as Record<string, unknown>));
  }
  const call = `${service}.${method}`;
  if (teacher && SUBJECT_DETAIL_CALLS.has(call) && result && typeof result === "object" && !Array.isArray(result)) {
    return isSubjectScopedResource(state, teacher, result as Record<string, unknown>) ? result : null;
  }
  if (teacher && SUBJECT_SCOPED_LIST_CALLS.has(call) && Array.isArray(result)) {
    // Subject is persisted on new records; older records stay in the original subject.
    return filterPersonalResources(state, teacher, result as Record<string, unknown>[]);
  }
  if (
    teacher
    && service === "question"
    && ["listQuestions", "checkDuplicate"].includes(method)
    && Array.isArray(result)
  ) {
    return result.filter((item) =>
      Boolean(item)
      && typeof item === "object"
      && canReadQuestion(item as Record<string, unknown>, teacher));
  }
  return result;
}

function validateEmbeddedIdentity(
  value: unknown,
  teacher: TeacherRecord,
  admin: boolean,
  allowedSchoolId: string | null,
  key?: string,
): void {
  if (Array.isArray(value)) {
    for (const item of value) validateEmbeddedIdentity(item, teacher, admin, allowedSchoolId, key);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [childKey, childValue] of Object.entries(value as Record<string, unknown>)) {
    if (OWNER_KEYS.includes(childKey) && typeof childValue === "string" && childValue !== teacher.id) {
      throw new Error("无权以其他教师身份执行操作");
    }
    if (SCHOOL_KEYS.includes(childKey) && typeof childValue === "string" && childValue !== allowedSchoolId) {
      throw new Error("无权访问其他学校的数据");
    }
    validateEmbeddedIdentity(childValue, teacher, admin, allowedSchoolId, childKey);
  }
}

// Snapshot identity changes whenever question records change. Mutable test/write
// snapshots are not cached, so authorization cannot observe stale scope flags.
type QuestionScopeIndex = Map<string, { subjects: Set<string>; schools: Set<string> }>;
const questionScopeIndexes = new WeakMap<object, QuestionScopeIndex>();

function questionScopeIndex(questions: AppState["questions"]): QuestionScopeIndex {
  if (!Array.isArray(questions)) return new Map();
  const cached = questionScopeIndexes.get(questions);
  if (cached) return cached;
  const index: QuestionScopeIndex = new Map();
  for (const item of questions) {
    let entry = index.get(item.teacherId);
    if (!entry) {
      entry = { subjects: new Set(), schools: new Set() };
      index.set(item.teacherId, entry);
    }
    if (item.subject) entry.subjects.add(item.subject);
    entry.schools.add(item.schoolId);
  }
  if (Object.isFrozen(questions)) questionScopeIndexes.set(questions, index);
  return index;
}

function authorize(
  state: AppState,
  session: SessionUser | null,
  service: ServiceName,
  method: string,
  args: unknown[],
): { teacher: TeacherRecord | null; args: unknown[] } {
  const call = `${service}.${method}`;
  if (isPublicRpcCall(service, method)) return { teacher: null, args };
  if (!session) throw new Error("请先登录");

  const teacher = state.teachers.find((item) => item.id === session.teacherId) || null;
  if (!teacher) throw new Error("账号关联的教师资料不存在");
  const admin = isAdmin(teacher);
  const personalResourceAccess = !teacher.schoolId && PERSONAL_RESOURCE_SERVICES.has(service);
  const allowedSchoolId = teacher.schoolId || (personalResourceAccess ? personalResourceScopeId(teacher.id) : null);
  if (service === "question" && ["listQuestions", "listQuestionPage"].includes(method)) {
    const subject = selectedSubject(teacher);
    const affiliation = teacher.affiliations?.find((item) => item.id === teacher.currentAffiliationId);
    const multipleSubjects = Array.isArray(affiliation?.subjects) && affiliation.subjects.length > 1;
    const scope = questionScopeIndex(state.questions).get(teacher.id);
    const hasOtherSubjectRecords = !!scope && [...scope.subjects].some((value) => value !== subject);
    // Keep indexed queries available for single-subject teachers without historical cross-subject records.
    const filter = args[0] as Record<string, unknown> || {};
    // Explicit document question references are owned resources, even when their
    // originating subject differs from the currently selected affiliation.
    const referencesById = Array.isArray(filter.ids) && filter.ids.length > 0;
    if (!referencesById && subject && (multipleSubjects || hasOtherSubjectRecords)) {
      const hasCrossSchoolResources = filter.teacherId === teacher.id
        && !!scope && [...scope.schools].some((schoolId) => schoolId !== teacher.schoolId);
      args = [{
        ...filter,
        subject,
        ...(hasCrossSchoolResources ? { ownerSubjectSchoolId: teacher.schoolId } : {}),
      }, ...args.slice(1)];
    }
  }
  // 资源分页/题卡库的持久化查询在服务端绑定当前教师，不接受伪造的查询身份。
  const RESOURCE_PAGED_CALLS = new Set([
    "examPaper.listPaperPage", "lecture.listLecturePage", "courseware.listCoursewarePage",
    "material.listMaterialPage", "examPaper.listAnswerSheetPapers", "lecture.listAnswerSheetLectures", "lecture.listAnswerSheetPage",
  ]);
  if (teacher.schoolId && RESOURCE_PAGED_CALLS.has(call)) {
    const input = (args[0] && typeof args[0] === "object" && !Array.isArray(args[0]))
      ? args[0] as Record<string, unknown> : {};
    // 文档归属教师而不是当前任职学校；注入当前 schoolId 会漏掉原身份资源。
    // 具体服务的分页查询再绑定 owner_id 与当前学科，不能由客户端伪造教师。
    if ((input.teacherId !== undefined && input.teacherId !== teacher.id)
      || (input.schoolId !== undefined && input.schoolId !== teacher.schoolId)) {
      throw new Error("无权以其他教师身份或学校范围查询");
    }
    const { schoolId: _schoolId, ...withoutSchool } = input;
    args = [{ ...withoutSchool, teacherId: teacher.id }, ...args.slice(1)];
  }
  const params = (serviceParameters as Record<string, Record<string, readonly string[]>>)[service]?.[method] || [];
  const normalizedArgs = [...args];
  // A document belongs to its teacher, not to the active affiliation. A
  // review may have been opened under its original school. Resolve that
  // particular owned source before normalizing the destination to the session.
  if (call === "extract.confirmExtract" && allowedSchoolId && Array.isArray(args[12])) {
    const collection = args[11] === "lecture" ? state.lectures
      : args[11] === "examPaper" ? state.examPapers : undefined;
    const source = (collection as Array<{ id: string; teacherId: string; schoolId: string }> | undefined)
      ?.find((item) => item.id === args[8]);
    if (source?.teacherId === teacher.id && args[1] === source.schoolId) {
      normalizedArgs[1] = allowedSchoolId;
    }
  }
  const personalDirectoryScopeIndex = service === "knowledge"
    ? PERSONAL_DIRECTORY_SCOPE_ARG_INDEX[method]
    : undefined;
  const personalSettingsScopeIndex = service === "settings"
    ? PERSONAL_SETTINGS_SCOPE_ARG_INDEX[method]
    : undefined;
  if (personalDirectoryScopeIndex !== undefined) {
    normalizedArgs[personalDirectoryScopeIndex] = teacher.id;
  }
  if (personalSettingsScopeIndex !== undefined) {
    normalizedArgs[personalSettingsScopeIndex] = teacher.id;
  }

  params.forEach((name, index) => {
    const value = normalizedArgs[index];
    if (personalDirectoryScopeIndex === index || personalSettingsScopeIndex === index) return;
    if (name === "teacher") {
      normalizedArgs[index] = teacher;
      return;
    }
    if (name === "onProgress") {
      normalizedArgs[index] = undefined;
      return;
    }
    if (SCHOOL_KEYS.includes(name) && personalResourceAccess) {
      normalizedArgs[index] = allowedSchoolId;
      return;
    }
    if (
      OWNER_KEYS.includes(name)
      && typeof value === "string"
      && value !== teacher.id
      && !(admin && ADMIN_TARGET_TEACHER_CALLS.has(call))
      && call !== "organization.updateTeacherRoles"
    ) {
      throw new Error("无权以其他教师身份执行操作");
    }
    if (
      SCHOOL_KEYS.includes(name)
      && typeof value === "string"
      && value !== allowedSchoolId
      && !(service === "organization" && isPlatformAdmin(teacher))
    ) {
      throw new Error("无权访问其他学校的数据");
    }
    if (name === "schoolIdOrTeacherId" && value !== teacher.id && value !== teacher.schoolId) {
      throw new Error("无权访问该范围的数据");
    }
    validateEmbeddedIdentity(value, teacher, admin, allowedSchoolId, name);
  });

  if (service === "settings" && PERSONAL_SETTINGS_ID_MUTATIONS.has(method)) {
    normalizedArgs.push(teacher.id);
  }

  // 以教师 ID 为首参的资源篮/专辑写操作：目标记录必须属于当前学科。
  if (TEACHER_SCOPED_MUTATIONS[service]?.includes(method)) {
    if (service === "basket" && method === "addQuestionsToBasket") {
      assertSubjectScopedIds(state, teacher, "baskets", [normalizedArgs[1]]);
      assertSubjectScopedIds(state, teacher, "questions",
        Array.isArray(normalizedArgs[2]) ? normalizedArgs[2] : []);
    } else if (service === "basket" && method === "updateQuestionBaskets") {
      assertSubjectScopedIds(state, teacher, "questions", [normalizedArgs[1]]);
      assertSubjectScopedIds(state, teacher, "baskets", [
        ...(Array.isArray(normalizedArgs[2]) ? normalizedArgs[2] : []),
        ...(Array.isArray(normalizedArgs[3]) ? normalizedArgs[3] : []),
      ]);
    } else if (service === "basket" && method === "addQuestionToDefault") {
      assertSubjectScopedIds(state, teacher, "questions", [normalizedArgs[1]]);
    } else if (service === "basket" && method === "setDefaultBasket") {
      assertSubjectScopedIds(state, teacher, "baskets", [normalizedArgs[1]]);
    } else if (service === "basket" && method === "addQuestion") {
      assertSubjectScopedIds(state, teacher, "baskets", [normalizedArgs[0]]);
      assertSubjectScopedIds(state, teacher, "questions", [normalizedArgs[1]]);
    } else if (service === "basket" && method === "addMaterial") {
      assertSubjectScopedIds(state, teacher, "baskets", [normalizedArgs[0]]);
      assertSubjectScopedIds(state, teacher, "materials", [normalizedArgs[1]]);
    } else if (service === "basket" && (method === "removeQuestion" || method === "removeMaterial")) {
      assertSubjectScopedIds(state, teacher, "baskets", [normalizedArgs[0]]);
    } else if (service === "resourceFolder" && method === "removeResourceFromAll") {
      const collection = typeof normalizedArgs[1] === "string"
        ? FOLDER_RESOURCE_COLLECTIONS[normalizedArgs[1]]
        : undefined;
      if (collection) assertSubjectScopedIds(state, teacher, collection, [normalizedArgs[2]]);
    } else if (service === "resourceFolder" && method === "createFolder") {
      const collection = typeof normalizedArgs[2] === "string"
        ? FOLDER_RESOURCE_COLLECTIONS[normalizedArgs[2]]
        : undefined;
      if (collection) {
        assertSubjectScopedIds(state, teacher, collection,
          Array.isArray(normalizedArgs[4]) ? normalizedArgs[4] : []);
      }
    }
  }

  // 专辑移动资源：只能归入当前学科的专辑。
  if (service === "resourceFolder" && method === "moveResources") {
    const folder = ((state.resourceFolders || []) as Array<Record<string, unknown>>)
      .find((item) => item.id === normalizedArgs[0]);
    if (folder && recordOwner(folder) === teacher.id) {
      const collection = typeof folder.resourceType === "string"
        ? FOLDER_RESOURCE_COLLECTIONS[folder.resourceType]
        : undefined;
      if (collection) {
        assertSubjectScopedIds(state, teacher, collection,
          Array.isArray(normalizedArgs[1]) ? normalizedArgs[1] : []);
      }
    }
  }

  // 对外分享/捐赠：源资源必须属于当前学科。
  if (SUBJECT_EXPORT_CALLS.has(call)) {
    if (call === "share.createShare") {
      const input = normalizedArgs[0];
      if (input && typeof input === "object" && !Array.isArray(input)) {
        const params = input as Record<string, unknown>;
        const collection = typeof params.resourceType === "string"
          ? SHAREABLE_RESOURCE_COLLECTIONS[params.resourceType]
          : undefined;
        if (collection) assertSubjectScopedIds(state, teacher, collection, [params.resourceId]);
      }
    } else if (call === "share.donateResources" || call === "share.checkDonationCandidates") {
      assertSubjectScopedRequests(state, teacher, normalizedArgs[1]);
    } else {
      assertSubjectScopedRequests(state, teacher, normalizedArgs[2]);
    }
  }

  if (
    !teacher.schoolId
    && service !== "school"
    && service !== "help"
    && service !== "chat"
    && service !== "knowledge"
    && !personalResourceAccess
    && !(isPlatformAdmin(teacher) && (service === "organization" || service === "quota"))
  ) {
    throw new Error("请先完成学校认证");
  }

  if (service === "share" && method === "createShare") {
    const input = normalizedArgs[0];
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new Error("分享参数不合法");
    }
    const params = input as Record<string, unknown>;
    const collection = typeof params.resourceType === "string"
      ? SHARE_RESOURCE_COLLECTIONS[params.resourceType]
      : undefined;
    const resource = collection && typeof params.resourceId === "string"
      ? ((state[collection] || []) as Array<Record<string, unknown>>)
        .find((item) => item.id === params.resourceId)
      : undefined;
    if (!resource) throw new Error("分享资源不存在");
    if (recordOwner(resource) !== teacher.id) {
      throw new Error("无权分享不属于自己的资源");
    }
    normalizedArgs[0] = {
      ...params,
      fromTeacherId: teacher.id,
      fromSchoolId: allowedSchoolId,
    };
  }

  if (service === "organization" && !isReadOnly(service, method) && !canMutateOrganization(state, teacher, method, normalizedArgs)) {
    throw new Error("无权执行该组织或教师权限操作");
  }
  if (ANSWER_SHEET_SNAPSHOT_CALLS.has(call)) {
    const documentId = normalizedArgs[0];
    const collection = service === "examPaper" ? state.examPapers : state.lectures;
    const document = typeof documentId === "string"
      ? ((collection || []) as Array<Record<string, unknown>>).find((item) => item.id === documentId)
      : undefined;
    if (!document) throw new Error("答题卡所属的文档不存在");
    if (recordOwner(document) !== teacher.id && recordSchool(document) !== teacher.schoolId) {
      throw new Error("无权查看其他学校答题卡的版面记录");
    }
  }
  if (service === "grade" && EXAM_MANAGER_MUTATIONS.has(method) && !canManageExams(teacher)) {
    throw new Error("该操作需要年级组长或学校管理员权限");
  }
  if (service === "examArrangement" && !canManageExams(teacher)) {
    throw new Error("该操作需要年级组长或学校管理员权限");
  }
  if (service === "quota" && method === "consumeExamUsage" && !canManageExams(teacher)) {
    throw new Error("该操作需要年级组长或学校管理员权限");
  }
  if (
    service === "class"
    && SCHOOL_ROSTER_MUTATIONS.has(method)
    && !(method === "deleteClass" && normalizedArgs[1] === true)
    && !(method === "updateStudent" && canManagePersonalExternalStudent(state, teacher, normalizedArgs[0]))
    && !canManageSchoolRoster(teacher)
  ) {
    throw new Error("该操作需要年级组长、副校长、校长或学校管理员权限");
  }
  if (service === "class" && method === "listSchoolRosterRecycleBin" && !canManageSchoolRoster(teacher)) {
    throw new Error("该操作需要年级组长、副校长、校长或学校管理员权限");
  }
  if (service === "class" && method === "updateStudentContacts") {
    if (!canManageStudentArchive(teacher) && !isHomeroomStudent(state, teacher, normalizedArgs[0])) {
      throw new Error("仅班主任、年级组长及以上权限可补充学生联系方式");
    }
  }
  if (service === "class" && method === "updateStudentArchiveStatus") {
    if (
      !canManageStudentArchive(teacher)
      && !canHomeroomUpdateStudentStatus(state, teacher, normalizedArgs[0], normalizedArgs[1])
    ) {
      throw new Error("班主任仅可登记本班请假，借读、休学和转学需年级组长及以上权限");
    }
  }
  if (service === "ai" && typeof normalizedArgs[0] === "string") {
    const firstId = normalizedArgs[0];
    const recognition = (state.recognitions as Array<Record<string, unknown>>)
      .find((item) => item.id === firstId);
    const documentId = recognition && typeof recognition.documentId === "string"
      ? recognition.documentId
      : firstId;
    const document = (state.documents as Array<Record<string, unknown>>)
      .find((item) => item.id === documentId);
    if (document && document.teacherId !== teacher.id) {
      throw new Error("无权访问其他教师的文档识别记录");
    }
  }

  const targetCollection = TARGET_COLLECTION[service];
  const firstArg = normalizedArgs[0];
  if (targetCollection && typeof firstArg === "string") {
    const targetRecord = ((state[targetCollection] || []) as Array<Record<string, unknown>>)
      .find((item) => item.id === firstArg);
    const record = targetRecord || findRecord(state, firstArg);
    if (record) {
      let authorizedShareMutation = false;
      let authorizedPrepMutation = false;
      if (service === "share" && ["acceptShare", "rejectShare", "revokeShare"].includes(method)) {
        if (record.status !== "pending") throw new Error("该分享已处理");
        if (typeof record.expiresAt === "string" && new Date(record.expiresAt) <= new Date()) {
          throw new Error("该分享已过期");
        }
        if (method === "revokeShare") {
          if (record.fromTeacherId !== teacher.id) throw new Error("无权撤回该分享");
        } else if (!isShareRecipient(record, teacher)) {
          throw new Error("无权处理该分享");
        }
        if (method === "acceptShare") {
          normalizedArgs[1] = teacher.id;
          normalizedArgs[2] = allowedSchoolId;
        }
        authorizedShareMutation = true;
      }
      if (
        service === "prep"
        && ["updateAssignment", "submitAssignment", "saveSubmissionAnnotations"].includes(method)
      ) {
        const assignments = Array.isArray(record.assignments)
          ? record.assignments as Array<Record<string, unknown>>
          : [];
        const assignmentId = normalizedArgs[1];
        const assignment = assignments.find((item) => item.id === assignmentId);
        if (!assignment) throw new Error("任务分配不存在");
        const owner = recordOwner(record);
        if (method === "saveSubmissionAnnotations") {
          if (recordSchool(record) !== teacher.schoolId) throw new Error("无权批注其他学校的成果");
          if (record.status !== "completed") throw new Error("看板全部完成后才可以批注");
        } else if (assignment.teacherId !== teacher.id && owner !== teacher.id && !admin) {
          throw new Error("只能操作分配给自己的任务");
        }
        authorizedPrepMutation = true;
      }
      if (
        service === "prep"
        && ["updateLinkedResource", "addResourceComment", "deleteResourceComment"].includes(method)
      ) {
        const assignments = Array.isArray(record.assignments)
          ? record.assignments as Array<Record<string, unknown>>
          : [];
        const participant = recordOwner(record) === teacher.id
          || assignments.some((assignment) => assignment.teacherId === teacher.id);
        if (!participant || recordSchool(record) !== teacher.schoolId) {
          throw new Error("无权修改该协作文档");
        }
        authorizedPrepMutation = true;
      }
      const owner = recordOwner(record);
      const school = recordSchool(record);
      const shared = record.isShared === true || record.scope === "platform" || record.scope === "school";
      if (
        (service === "examPaper" || service === "lecture")
        && owner !== teacher.id
        && ((state.prepTasks || []) as Array<Record<string, unknown>>).some((task) => {
          const linked = task.linkedResource as Record<string, unknown> | undefined;
          return linked?.id === record.id && Boolean(task.viewPasswordHash);
        })
      ) {
        throw new Error("请从集体备课任务打开该受保护文档");
      }
      if (service === "question" && targetRecord && !canReadQuestion(record, teacher)) {
        throw new Error("无权访问该资源");
      }
      // 自己的资源必须属于当前学科；跨学科写入一律拒绝，不能只靠前端不展示。
      if (
        !authorizedShareMutation
        && !authorizedPrepMutation
        && !isReadOnly(service, method)
        && owner === teacher.id
        && SUBJECT_GUARDED_COLLECTIONS.has(targetCollection)
        && !isSubjectScopedResource(state, teacher, record)
      ) {
        throw new Error(SUBJECT_SCOPE_ERROR);
      }
      if (
        !authorizedShareMutation
        && !authorizedPrepMutation
        && school
        && school !== teacher.schoolId
        && owner !== teacher.id
        && !shared
        && !(service === "organization" && isPlatformAdmin(teacher))
      ) {
        throw new Error("无权访问该资源");
      }
      if (
        !authorizedShareMutation
        && !authorizedPrepMutation
        && !isReadOnly(service, method)
        && owner
        && owner !== teacher.id
        && !admin
      ) {
        const allowedSharedMutation = service === "question" && method === "incrementUsage";
        if (!allowedSharedMutation) throw new Error("无权修改其他教师的资源");
      }
    }
  }

  return { teacher, args: normalizedArgs };
}

function sanitize(value: unknown): unknown {
  if (value instanceof Set) {
    return { __rpcType: "Set", values: [...value].map(sanitize) };
  }
  if (value instanceof Map) {
    return { __rpcType: "Map", entries: [...value.entries()].map(([key, child]) => [sanitize(key), sanitize(child)]) };
  }
  if (Array.isArray(value)) return value.map(sanitize);
  if (!value || typeof value !== "object") return value;
  const input = value as Record<string, unknown>;
  const output: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(input)) {
    if (SENSITIVE_KEYS.has(key)) {
      if (key === "viewPassword" && child) output.hasViewPassword = true;
      continue;
    }
    output[key] = sanitize(child);
  }
  return output;
}

/** 会向资源集合写入新记录的服务，需要在写入后补齐当前学科。 */
const SUBJECT_TAGGED_SERVICES = new Set<string>([
  "question", "examPaper", "lecture", "courseware", "material", "resourceFolder",
  "basket", "extract", "donation", "share", "lessonCourseware", "onlineResource",
  "ai", "schoolBackup", "scheduledDuplicate", "prep", "classroomHomework",
]);
const SUBJECT_TAGGED_COLLECTIONS = [
  "questions", "examPapers", "lectures", "coursewares", "materials", "resourceFolders", "baskets",
] as const;

export async function invokeRpc(
  store: DatabaseStore,
  session: SessionUser | null,
  serviceName: string,
  methodName: string,
  args: unknown[],
): Promise<unknown> {
  if (!(serviceName in serviceRegistry)) throw new Error("未知服务");
  if (serviceName === "scheduledDuplicate" && ["runSchedule", "startSchedule"].includes(methodName)) {
    const schedule = await withReadOnlyState(store, (state) => {
      const authorized = authorize(state, session, "scheduledDuplicate", methodName, args);
      const [teacherId, scheduleId] = authorized.args;
      const task = ((state.duplicateSchedules || []) as DuplicateSchedule[]).find((item) => item.id === scheduleId && item.teacherId === teacherId);
      if (!task) throw new Error("任务不存在");
      return task;
    });
    const promise = duplicateQueue(store).enqueue(schedule);
    if (methodName === "runSchedule") return promise;
    void promise.catch((error) => console.error("duplicate scan failed", error));
    return { accepted: true };
  }
  const service = serviceRegistry[serviceName as ServiceName] as Record<string, unknown>;
  const method = service[methodName];
  if (typeof method !== "function" || methodName.startsWith("_")) throw new Error("未知服务方法");

  const serviceKey = serviceName as ServiceName;
  const runWithDatabaseState = isReadOnly(serviceKey, methodName) ? withReadOnlyState : withSerializedState;
  return runWithDatabaseState(store, async (state) => {
    const authorized = authorize(state, session, serviceName as ServiceName, methodName, args);
    const trackNewResources = authorized.teacher && !isReadOnly(serviceKey, methodName)
      && SUBJECT_TAGGED_SERVICES.has(serviceName)
      ? captureResourceIds(state) : null;
    const result = await runWithState(state, () => Reflect.apply(
      method as (...values: unknown[]) => unknown,
      service,
      authorized.args,
    ), store);
    if (trackNewResources && authorized.teacher) {
      tagNewPersonalResources(state, authorized.teacher, trackNewResources);
      if (result && typeof result === "object" && !Array.isArray(result)) {
        const record = result as Record<string, unknown>;
        if (record.teacherId === authorized.teacher.id && typeof record.id === "string" && !record.subject) {
          const corresponding = SUBJECT_TAGGED_COLLECTIONS
            .flatMap((collection) => (state[collection] || []) as Array<Record<string, unknown>>)
            .find((item) => item.id === record.id);
          if (corresponding?.subject) record.subject = corresponding.subject;
        }
      }
    }
    if (serviceName === "scheduledDuplicate" && methodName === "listSchedules" && Array.isArray(result)) {
      return sanitize(result.map((schedule: DuplicateSchedule) => ({ ...schedule, runStatus: duplicateQueue(store).status(schedule.id) })));
    }
    return sanitize(filterAuthorizedResult(
      state,
      serviceName as ServiceName,
      methodName,
      result,
      authorized.teacher,
    ));
  });
}
