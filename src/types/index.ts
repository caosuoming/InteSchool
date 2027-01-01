import type { GradeClassStatisticsOptions } from "../lib/grade-class-statistics.js";

// ============ 核心实体类型 ============

export type TeacherStatus = "pending" | "active" | "rejected";

/** 教师身份角色 */
export type TeacherRole =
  | "teacher"       // 普通教师
  | "headTeacher"   // 班主任
  | "gradeLeader"   // 年级组长
  | "subjectLeader" // 学科组长
  | "prepLeader"    // 备课组长
  | "dean"          // 教务主任
  | "vicePrincipal" // 副校长
  | "principal";    // 校长

/** 教师所属单位（学校或个人） */
export interface TeacherAffiliation {
  id: string;
  teacherId: string;
  /** 学校ID，null 表示个人身份 */
  schoolId: string | null;
  /** 学校名称（冗余，用于快速展示） */
  schoolName: string | null;
  subject: string;
  subjects?: string[];
  /** 当前单位任教年级 */
  teachingGrades?: string[];
  /** 当前单位任教班级 ID */
  teachingClassIds?: string[];
  /** 当前单位担任班主任的班级 ID */
  homeroomClassIds?: string[];
  employeeNo?: string;
  position?: string;
  status: TeacherStatus;
  role: "teacher" | "school_admin" | "platform_admin";
  /** 由上级直接授予的角色；roles 还会包含所负责部门继承的角色。 */
  assignedRoles?: TeacherRole[];
  /** 教师在该单位担任的身份（可多个） */
  roles: TeacherRole[];
  /** 所属学科组ID列表 */
  subjectGroupIds: string[];
  /** 所属备课组ID列表 */
  prepGroupIds: string[];
  /** 是否为当前激活的身份 */
  isCurrent: boolean;
  /** 平台管理员临时选择的学校上下文，不表示真实入校任职。 */
  platformContext?: boolean;
  joinedAt: string;
}

export type SubjectReviewState = {
  /** 历史资源无法确定学科；仅在本人获批学科下暂时可见。 */
  subjectReviewRequired?: boolean;
  /** 用户明确确认后，启动迁移不再覆盖其选择。 */
  subjectReviewedAt?: string;
};

export type ResourceQuotaKey = "question" | "examPaper" | "lecture" | "courseware" | "material";
export type ExamUsageQuotaKey = "examRoom" | "invigilation" | "gradeStatistics";

export interface UserQuotaOverrides {
  /** 平台管理员直接设置的资源库基础容量。 */
  resourceBaseCapacities?: Partial<Record<ResourceQuotaKey, number>>;
  /** “我的考试”各功能剩余可使用次数。 */
  examRemainingUses?: Partial<Record<ExamUsageQuotaKey, number>>;
}

export interface PlatformCreditSettings {
  /** 每捐赠 1 份对应资源获得的积分；0 表示该类资源暂不奖励积分。 */
  donationCredits: Record<ResourceQuotaKey, number>;
  /** 每消耗 1 积分可永久增加的对应资源库容量。 */
  capacityPerCredit: Record<ResourceQuotaKey, number>;
}

export type CreditTransactionKind = "donation" | "admin_grant" | "redemption";

export interface CreditTransaction {
  id: string;
  teacherId: string;
  amount: number;
  kind: CreditTransactionKind;
  resourceType?: ResourceQuotaKey;
  /** 原始个人资源 ID；同一用户重复捐赠同一资源时不会重复奖励积分。 */
  sourceId?: string;
  /** 兑换发生时实际获得的容量，规则之后调整也不会追溯改变。 */
  capacityGranted?: number;
  createdByTeacherId?: string;
  createdAt: string;
}

export interface ResourceQuotaStatus {
  key: ResourceQuotaKey;
  used: number;
  baseCapacity: number;
  /** 通过积分兑换获得的永久扩容。 */
  creditCapacityBonus: number;
  /** @deprecated 兼容旧客户端；积分制启用后固定为 0。 */
  effectiveDonations: number;
  /** @deprecated 兼容旧客户端；等同 creditCapacityBonus。 */
  donationBonus: number;
  capacity: number;
  remaining: number;
}

export interface ExamUsageQuotaStatus {
  key: ExamUsageQuotaKey;
  remaining: number;
}

export interface UserQuotaSnapshot {
  teacherId: string;
  /** 当前可用于兑换资源容量的积分余额。 */
  creditBalance: number;
  creditSettings: PlatformCreditSettings;
  resources: Record<ResourceQuotaKey, ResourceQuotaStatus>;
  exam: Record<ExamUsageQuotaKey, ExamUsageQuotaStatus>;
}

export type RegistrationAuthorizationKind = "admin" | "guarantee";

export type UserRegistrationMode = "open" | "authorized";
export type SchoolCreationMode = "open" | "review";

export interface PlatformAccessSettings {
  registrationMode: UserRegistrationMode;
  schoolCreationMode: SchoolCreationMode;
}

export interface RegistrationAuthorization {
  id: string;
  phone: string;
  kind: RegistrationAuthorizationKind;
  schoolId: string;
  createdByTeacherId: string;
  createdByName?: string;
  createdAt: string;
  consumedByTeacherId: string | null;
  consumedByName?: string | null;
  consumedAt: string | null;
  revokedAt: string | null;
}

export interface Teacher {
  id: string;
  email: string;
  name: string;
  /** 平台公开展示昵称；未设置时对外显示为匿名用户。 */
  nickname?: string;
  avatar: string;
  wechatOpenId?: string;
  wechatUnionId?: string;
  wecomUserId?: string;
  wecomCorpId?: string;
  /** @deprecated 使用 affiliations 代替 */
  schoolId: string | null;
  /** @deprecated 使用 affiliations 代替 */
  subject: string;
  /** @deprecated 使用 affiliations 代替 */
  subjects?: string[];
  /** @deprecated 使用 affiliations 代替 */
  teachingGrades?: string[];
  /** @deprecated 使用 affiliations 代替 */
  teachingClassIds?: string[];
  /** @deprecated 使用 affiliations 代替 */
  homeroomClassIds?: string[];
  /** @deprecated 使用 affiliations 代替 */
  employeeNo?: string;
  /** @deprecated 使用 affiliations 代替 */
  position?: string;
  /** @deprecated 使用 affiliations 代替 */
  status: TeacherStatus;
  /** @deprecated 使用 affiliations 代替 */
  role: "teacher" | "school_admin" | "platform_admin";
  /** @deprecated 使用 affiliations 代替 */
  roles: TeacherRole[];
  /** @deprecated 使用 affiliations 代替 */
  subjectGroupIds: string[];
  /** @deprecated 使用 affiliations 代替 */
  prepGroupIds: string[];
  /** 所属单位列表（多身份） */
  affiliations: TeacherAffiliation[];
  /** 当前激活的所属单位ID */
  currentAffiliationId: string | null;
  /** 是否在作业点名与上课历史作业中凸显关注学生，未设置时默认开启。 */
  highlightFollowedHomeworkStudents?: boolean;
  /** 旧版知识树显示开关；保留用于兼容旧账号的原任教学科设置。 */
  knowledgeTreeEnabled?: Partial<Record<TreeNodeType, boolean>>;
  /** 按学科保存的个人知识树显示开关，不随学校身份变化。 */
  knowledgeTreeEnabledBySubject?: Record<string, Partial<Record<TreeNodeType, boolean>>>;
  /** 教师在“我的上课”中维护的周课表。 */
  lessonSchedule?: TeacherLessonSchedule;
  /** 教师按学期维护的教学计划与一体机自动采集的实际教学记录。 */
  teachingPlan?: TeacherTeachingPlan;
  /** 可管理的平台资源学科；仅平台超级管理员可以授予或撤销。 */
  platformModeratorSubjects?: string[];
  /** 平台管理员停用整个登录账号；停用后所有会话立即失效。 */
  accountDisabled?: boolean;
  /** 平台超级管理员针对该用户设置的容量/次数覆盖值。 */
  quotaOverrides?: UserQuotaOverrides;
  createdAt: string;
}

export interface School {
  id: string;
  /** Permanent numeric prefix used by 研题号, distinct from the invitation code. */
  yantiSchoolCode?: string;
  name: string;
  code: string;
  logo: string;
  description: string;
  teacherCount: number;
  studentCount: number;
  city: string;
  /** 停用该学校的学校身份；用户仍可使用个人身份登录。 */
  accountsDisabled?: boolean;
}

/** 学科组（如：数学组、语文组） */
export interface SubjectGroup {
  id: string;
  schoolId: string;
  name: string;
  subject: string;
  leaderId: string | null;
  memberIds: string[];
  description?: string;
  createdAt: string;
}

/** 备课组（如：高一数学备课组） */
export interface PrepGroup {
  id: string;
  schoolId: string;
  subjectGroupId: string;
  name: string;
  grade: string;
  leaderId: string | null;
  memberIds: string[];
  description?: string;
  createdAt: string;
}

/** 学校自定义部门。部门名称、层级和负责人权限均由学校管理员配置。 */
export interface OrganizationDepartment {
  id: string;
  schoolId: string;
  name: string;
  parentId: string | null;
  /** 可选年级范围；用于表达“高一年级组”等年级部门。 */
  grade?: string;
  leaderId: string | null;
  /** 负责人因担任该部门负责人而获得的角色权限。 */
  roles: TeacherRole[];
  description?: string;
  createdAt: string;
}


export interface RegistrationContext {
  authorization: {
    kind: RegistrationAuthorizationKind;
    schoolId: string;
    schoolName: string;
  };
  schools: School[];
}

export interface SchoolAdminApplication {
  id: string;
  teacherId: string;
  teacherName: string;
  schoolId: string;
  schoolName: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface TeacherRoleApplication {
  id: string;
  teacherId: string;
  teacherName: string;
  schoolId: string;
  schoolName: string;
  requestedRoles: TeacherRole[];
  approvedRoles?: TeacherRole[];
  reason: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface TeacherPermissionFields {
  subjects?: string[];
  roles: TeacherRole[];
  teachingClassIds: string[];
  homeroomClassIds: string[];
  position: string;
}

export interface TeacherPermissionApplication {
  id: string;
  teacherId: string;
  teacherName: string;
  schoolId: string;
  schoolName: string;
  requestedRoles: TeacherRole[];
  requestedSubjects?: string[];
  requestedTeachingClassIds: string[];
  requestedHomeroomClassIds: string[];
  requestedPosition: string;
  previous: TeacherPermissionFields;
  approvedPermissions?: TeacherPermissionFields;
  reason: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface SchoolCreationApplication {
  id: string;
  requesterId: string;
  requesterName: string;
  name: string;
  code: string;
  city: string;
  description: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  /** 注册时预留的学校 ID；审核通过后使用同一 ID 创建学校。 */
  schoolId?: string;
  /** 新用户注册时同步创建的学校身份申请。 */
  registrationApplicationId?: string;
}

export interface SchoolApplication {
  id: string;
  teacherId: string;
  teacherName?: string;
  schoolId: string;
  schoolName?: string;
  employeeNo?: string;
  subject: string;
  subjects: string[];
  teachingGrades?: string[];
  position?: string;
  /** 申请加入学校时希望获得的教师身份；旧申请可能缺少该字段 */
  roles?: TeacherRole[];
  proofFileId?: string | null;
  proofFileName?: string;
  requestSchoolAdmin?: boolean;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export type ClassType = "school" | "personal";

export interface ClassTypeCategory {
  id: string;
  schoolId: string;
  /** Personal system-setting owner. Legacy school-scoped records omit this field. */
  teacherId?: string;
  /** Legacy school-scoped IDs represented by this personal category. */
  legacyIds?: string[];
  name: string;
  description?: string;
  color?: string;
  sortOrder: number;
  enabled: boolean;
  createdAt: string;
}

/** 试卷类型格式 */
export type ExamPaperFormat = "simple" | "gaokao";

export interface ExamPaperType {
  id: string;
  schoolId: string;
  /** Personal system-setting owner. Legacy school-scoped records omit this field. */
  teacherId?: string;
  name: string;
  description?: string;
  /** 上级类型ID；为空时为一级类型。仅支持两级。 */
  parentId?: string | null;
  /** 格式类型：simple=无题型分组（午间练/晚间作业），gaokao=高考格式（考试） */
  format: ExamPaperFormat;
  sortOrder: number;
  enabled: boolean;
  createdAt: string;
}

/** 讲义类型格式 */
export type LectureFormat = "table" | "mixed";

export interface LectureType {
  id: string;
  schoolId: string;
  /** Personal system-setting owner. Legacy school-scoped records omit this field. */
  teacherId?: string;
  name: string;
  description?: string;
  /** 上级类型ID；为空时为一级类型。仅支持两级。 */
  parentId?: string | null;
  /** 格式类型：table=表格形式（教案），mixed=知识块+题目混合（学案/辅导训练） */
  format: LectureFormat;
  sortOrder: number;
  enabled: boolean;
  createdAt: string;
}

export interface SchoolGrade {
  id: string;
  schoolId: string;
  /** 展示名称，例如“2027届高二”。 */
  name: string;
  /** 当前学段年级，例如“高一”“高二”“高三”。 */
  grade: string;
  /** 毕业年份届，例如 2027。 */
  gradYear: number;
  status: "active" | "graduated";
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SchoolClass {
  id: string;
  type: "school";
  schoolId: string;
  /** 所属年级实体；旧数据可能暂时缺失，由迁移自动补齐。 */
  gradeId?: string;
  name: string;
  grade: string;
  /** 入学年份级（如2026级） */
  gradeYear?: number;
  /** 毕业年份届（如2029届），由gradeYear+3自动计算 */
  gradYear?: number;
  classTypeId?: string | null;
  studentCount: number;
  /** 班级状态；旧数据未设置时按在读班级处理。 */
  status?: "active" | "graduated" | "deleted";
  /** 整班毕业时间 */
  graduatedAt?: string;
  /** 移入回收站时间。 */
  deletedAt?: string;
  /** 从回收站恢复时使用的原状态。 */
  deletedFromStatus?: "active" | "graduated";
  createdBy: string;
  createdAt: string;
}

export interface PersonalClass {
  id: string;
  type: "personal";
  teacherId: string;
  name: string;
  description: string;
  studentIds: string[];
  /** 个别辅导编讲义时保存的章节课目录勾选；旧班级缺省为空。 */
  tutoringChapterIds?: string[];
  createdAt: string;
}

export type AnyClass = SchoolClass | PersonalClass;

export interface ClassroomChoice {
  id: string;
  schoolId: string;
  schoolName: string;
  name: string;
  grade: string;
}

export type ClassroomDeviceControlState = "active" | "locked" | "closed";

/** 教室一体机允许使用的固定周时间段。weekdays 使用 0-6 表示周日到周六。 */
export interface ClassroomDeviceTimeRange {
  id: string;
  weekdays: number[];
  start: string;
  end: string;
}

export interface ClassroomDeviceCurrentPage {
  path: string;
  title: string;
  updatedAt?: string;
}

export type ClassroomDeviceAccessRuleKind = "app" | "website";

export interface ClassroomDeviceAccessRule {
  id: string;
  kind: ClassroomDeviceAccessRuleKind;
  target: string;
  label?: string;
}

export interface ClassroomDeviceAccessPolicy {
  blacklist: ClassroomDeviceAccessRule[];
  whitelist: ClassroomDeviceAccessRule[];
}

export interface ClassroomDevicePermissions {
  canView: boolean;
  canUnlock: boolean;
  canLock: boolean;
  canClose: boolean;
  canUnbind: boolean;
  canEditSchedule: boolean;
  canEditAccessPolicy?: boolean;
}

/** 已绑定到班级的教室一体机；deviceTokenHash 仅保存在服务端，不会下发。 */
export interface ClassroomDevice {
  id: string;
  schoolId: string;
  classId: string;
  schoolName: string;
  className: string;
  grade: string;
  /** 公共班级设备可在本校所有有效班级间切换。 */
  publicClassroom?: boolean;
  /** 公共教室编号；同一学校内唯一，用于区分多间公共教室。 */
  publicClassroomNumber?: number;
  deviceName: string;
  installationId: string;
  boundByTeacherId: string;
  boundByTeacherName: string;
  boundAt: string;
  controlState: ClassroomDeviceControlState;
  allowedTimeRanges: ClassroomDeviceTimeRange[];
  accessPolicy?: ClassroomDeviceAccessPolicy;
  /** 任课教师在时段外手动解锁时，临时放行至下一段管理员配置的允许时段开始。 */
  manualUnlockUntil?: string;
  lastSeenAt?: string;
  currentPage?: ClassroomDeviceCurrentPage;
  updatedAt: string;
  effectiveState: ClassroomDeviceControlState;
  scheduleAllowsUse: boolean;
  permissions?: ClassroomDevicePermissions;
}

/** 设备绑定与解绑操作审计记录。历史记录不包含设备令牌。 */
export interface ClassroomDeviceBindingEvent {
  id: string;
  schoolId: string;
  deviceId: string;
  installationId: string;
  deviceName: string;
  classId: string;
  className: string;
  grade: string;
  publicClassroom?: boolean;
  publicClassroomNumber?: number;
  action: "bind" | "unbind";
  boundByTeacherName: string;
  actorId: string;
  actorName: string;
  occurredAt: string;
  createdAt: string;
}

export interface ClassroomDeviceSession {
  device: ClassroomDevice;
  classroom: SchoolClass;
  availableClassrooms?: SchoolClass[];
}

export interface ClassroomDeviceSnapshot extends ClassroomDeviceSession {
  lessons: LessonCourseware[];
  homeworks: ClassroomHomework[];
  homeworkHistory: ClassroomHomework[];
  homeworkRecords: HomeworkClassOverviewRecord[];
  /** 设备快照不携带答案正文，进入“作业答案”时由专用接口按需读取。 */
  homeworkAnswers?: ClassroomHomeworkAnswer[];
  notices: ClassroomNotice[];
  students: Array<Pick<Student, "id" | "name">>;
  studentAttentionByTeacherId?: Record<string, {
    followedStudentIds: string[];
    ignoredStudentIds: string[];
    highlightFollowedHomeworkStudents?: boolean;
  }>;
}

export type StudentStatus = "active" | "suspended" | "graduated" | "transferred" | "deleted";

export type StudentArchiveStatus =
  | "attending"
  | "studyAway"
  | "visiting"
  | "leave"
  | "suspended"
  | "transferred"
  | "graduated";

export interface StudentContactInfo {
  studentPhone?: string;
  guardian1Name?: string;
  guardian1Phone?: string;
  guardian2Name?: string;
  guardian2Phone?: string;
  /** @deprecated 兼容旧版单监护人字段。 */
  guardianName?: string;
  /** @deprecated 兼容旧版单监护人字段。 */
  guardianPhone?: string;
  emergencyContact?: string;
  emergencyPhone?: string;
}

export interface StudentArchiveRecord {
  id: string;
  studentId: string;
  schoolId: string;
  classId: string;
  type: "contact" | "status";
  previousStatus?: StudentArchiveStatus;
  status?: StudentArchiveStatus;
  contacts?: StudentContactInfo;
  externalSchool?: string;
  startDate?: string;
  endDate?: string;
  note?: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
}

export interface StudentArchiveStatusInput {
  status: Exclude<StudentArchiveStatus, "graduated">;
  externalSchool?: string;
  startDate?: string;
  endDate?: string;
  note?: string;
}

export interface StudentArchiveOverview {
  classes: AnyClass[];
  students: Student[];
  records: StudentArchiveRecord[];
}

export type StudentType = "regular" | "visiting" | "resumed";

export interface Student {
  id: string;
  /** Permanent platform-wide 研题号; absent until school enrollment is established. */
  yantiNumber?: string;
  name: string;
  studentNo: string;
  classId: string;
  schoolId: string;
  grade: string;
  gender?: "male" | "female";
  /** 学生的选科组合，例如“物化生”。 */
  subjectSelection?: string;
  isExternal?: boolean;
  /** 在校类型，旧记录根据 isExternal 推导。 */
  studentType?: StudentType;
  /** 是否参与成绩汇总、赋分及排名；旧记录默认参与。 */
  includeInStatistics?: boolean;
  externalSchool?: string;
  /** 学生状态：在读 / 挂起 / 已毕业 / 已转校 */
  status: StudentStatus;
  /** “我的学生-档案记录”中的当前状态；旧数据会由 status/isExternal 推导。 */
  archiveStatus?: StudentArchiveStatus;
  /** 请假前的就读状态，用于结束请假时准确恢复借读关系。 */
  archiveStatusBeforeLeave?: Exclude<StudentArchiveStatus, "leave">;
  /** 学生及监护人联系方式。 */
  contacts?: StudentContactInfo;
  /** 挂起时间 */
  suspendedAt?: string;
  /** 恢复时间 */
  resumedAt?: string;
  /** 毕业时间 */
  graduatedAt?: string;
  /** 毕业类型：正常毕业 / 提前毕业 */
  graduationType?: "regular" | "early";
  /** 转校时间 */
  transferredAt?: string;
  /** 移入回收站时间。 */
  deletedAt?: string;
  /** 从回收站恢复时使用的原状态。 */
  deletedFromStatus?: Exclude<StudentStatus, "deleted">;
  /** 历史班级记录（换班时追加） */
  classHistory?: Array<{
    fromClassId: string;
    toClassId: string;
    changedAt: string;
    studentNoChanged: boolean;
  }>;
}

/**
 * 个人教学班按姓名查找校外学生时返回的最小候选信息。
 * 不包含学号、联系方式等跨校不应暴露的学生档案字段。
 */
/** Resource audience selection only: never includes contacts, status or archive details. */
export type ResourceStudentChoice = Pick<Student, "id" | "name" | "classId" | "schoolId" | "grade"> & {
  /** Available only for students at the teacher's own school or in personal classes. */
  studentNo?: string;
};

export interface PersonalClassStudentCandidate {
  id: string;
  name: string;
  schoolName: string;
  grade: string;
}

export interface StudentRosterImportRow {
  className: string;
  name: string;
  studentNo?: string;
  subjectSelection?: string;
  isExternal?: boolean;
  gender?: "male" | "female";
  guardian1Name?: string;
  guardian1Phone?: string;
  guardian2Name?: string;
  guardian2Phone?: string;
}

export interface StudentRosterImportOptions {
  missingStudents?: "keep" | "delete";
  /**
   * 需要人工确认的导入行到原学生的显式对应关系。key 为导入数据的 0-based 行号；
   * value 为原学生 id，null 表示明确新增为同名/改名后的另一名学生。
   */
  matchStudentIds?: Record<string, string | null>;
}

export interface StudentRosterImportResult {
  createdClasses: number;
  createdStudents: number;
  updatedStudents: number;
  deletedStudents: number;
  skippedStudents: number;
}

export interface SchoolRosterRecycleBin {
  classes: SchoolClass[];
  students: Student[];
}

// ============ 学生成绩 ============

export interface GradeCohort {
  /** 稳定标识：优先使用毕业年份，旧班级数据则退化为年级名称。 */
  key: string;
  label: string;
  grade: string;
  gradYear?: number;
  classIds: string[];
  studentCount: number;
  /** 该届所有班级均已毕业；已毕业年级仍可展开选择并查看历史成绩统计。 */
  graduated?: boolean;
}

// ============ 考场安排 ============

export type ExamArrangementMode = "combination" | "subject";
export type ExamSubjectSetupMode = "all" | "selection" | "academicNonSelection";
export type ExamSeatOrder = "random" | "previousRank";
export type ExamStudentSeatPreference = "first" | "last";
export type ExamInvigilationPeriod = "morning" | "afternoon" | "evening";
export type ExamInvigilationSameDayRequirement = "yes" | "no" | "any";
export type ExamInvigilationAutoArrangePriority = "subject" | "duration";

export interface ExamInvigilationTeacher {
  id: string;
  name: string;
  subject: string;
  /** 备课组长优先安排场外监考。 */
  isPrepLeader?: boolean;
  /** 年级/学校领导优先安排巡回。 */
  isLeader?: boolean;
}

export interface ExamInvigilationTeacherRequirement {
  /** 是否希望该教师的多场监考集中在同一天。 */
  sameDay?: ExamInvigilationSameDayRequirement;
  /** 请假教师不参与监考及本次时长统计。 */
  isOnLeave?: boolean;
  /** 免监教师不参与监考及本次时长统计。 */
  isExempt?: boolean;
}

export interface ExamSubjectExamTime {
  subject: string;
  date: string;
  period: ExamInvigilationPeriod;
  /** HH:mm，本地考试时间。 */
  time: string;
  /** 用于监考时长实时统计；默认 120 分钟。 */
  durationMinutes: number;
}

export interface ExamInvigilationSlotOverride {
  /** null 表示显式留空；缺少键表示继续使用自动排表结果。 */
  roomTeacherIds: Record<string, string | null>;
  /** 人工微调场外监考；设置后会覆盖该场次按“场外”标记自动生成的多人安排。 */
  outsideTeacherId?: string | null;
  /** @deprecated 旧版逐场巡回配置；新版使用 ExamInvigilationConfig.patrolTeacherIds。 */
  patrolTeacherId?: string | null;
}

export interface ExamInvigilationConfig {
  teachers: ExamInvigilationTeacher[];
  subjectTimes: ExamSubjectExamTime[];
  /** 自动排监考的首要目标；旧数据缺省为累计时长优先。 */
  autoArrangePriority?: ExamInvigilationAutoArrangePriority;
  /** 全部场次共用的巡回教师；缺省时由领导教师自动补全。 */
  patrolTeacherIds?: string[];
  overrides?: Record<string, ExamInvigilationSlotOverride>;
  /** 监考时长统计表中的人工备注，按当前监考教师 ID 保存。 */
  teacherNotes?: Record<string, string>;
  /** 自动排表时使用的教师级基本要求；人工调整始终优先。 */
  teacherRequirements?: Record<string, ExamInvigilationTeacherRequirement>;
  /** 表二底部的年级共用说明，可换行。 */
  footerNote?: string;
}

/** 同一年级复用的监考老师名单和配置一字段。 */
export interface ExamInvigilationProfile {
  id: string;
  schoolId: string;
  cohortKey: string;
  cohortLabel: string;
  teachers: ExamInvigilationTeacher[];
  patrolTeacherIds?: string[];
  teacherNotes?: Record<string, string>;
  teacherRequirements?: Record<string, ExamInvigilationTeacherRequirement>;
  footerNote?: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExamRoomConfig {
  id: string;
  /** 兼容旧方案；新方案中与 number 保持一致。 */
  name: string;
  /** 展示在座位表和桌贴上的考场号。 */
  number?: string;
  /** 实际考试地点，例如教学楼与教室。 */
  location?: string;
  /** 由班级自动生成的考场所对应的班级；教室外考场不填写。 */
  classroomClassId?: string;
  capacity: number;
}

export interface ExamClassRoomRule {
  classId: string;
  /** 该班默认参加的科目，可按学生继续微调。 */
  defaultSubjects: string[];
  /** 每个科目允许使用的考场 ID。 */
  subjectRoomIds: Record<string, string[]>;
  /** 各科目固定允许使用的考场；空或未设置时自动分配。兼容旧方案的单考场字符串。 */
  fixedSubjectRoomIds?: Record<string, string[] | string>;
}

export interface ExamStudentSubjectSelection {
  studentId: string;
  subjects: string[];
  /** 弃考学生不生成任何座位。 */
  absent?: boolean;
  /** 特殊学生可要求排在场次首部或尾部。 */
  seatPreference?: ExamStudentSeatPreference;
}

/** 指定一名学生的若干考试科目只能安排在对应考场。 */
export interface ExamSpecialStudentRoomRule {
  classId: string;
  studentId: string;
  subjects: string[];
  roomId: string;
}

export interface ExamSeatAssignment {
  id: string;
  studentId: string;
  studentName: string;
  studentNo: string;
  classId: string;
  className: string;
  /** 单科模式为科目，选科模式为科目组合。 */
  subjectLabel: string;
  /** 同一 sessionKey 内考场容量不能重复使用。 */
  sessionKey: string;
  /** 拆分混合考场时指向实体考场；未拆分时省略。 */
  physicalRoomId?: string;
  roomId: string;
  roomName: string;
  roomNumber?: string;
  roomLocation?: string;
  seatNo: number;
  admissionNo: string;
}

export interface ExamArrangementInput {
  id?: string;
  cohortKey: string;
  name: string;
  examDate?: string;
  /** 旧方案兼容字段；新方案使用 separateSubjects 表达混合编排。 */
  mode: ExamArrangementMode;
  /** 全部学科、高考六门（语数外加选科），或学测科目中的非选科。 */
  subjectSetupMode?: ExamSubjectSetupMode;
  subjects: string[];
  /** 学生选科名称对应的实际考试科目。 */
  selectionSubjects?: Record<string, string[]>;
  /** 勾选的科目单独排考场，其余科目合并为一个场次。 */
  separateSubjects?: string[];
  /** 每个科目恰属一个组合；同组科目复用一套考生座位。未设置时沿用旧版 separateSubjects 规则。 */
  sameSeatSubjectGroups?: string[][];
  /** 同一组科目在同一时间考试；同组单独排考科目共享考场容量。 */
  simultaneousSubjectGroups?: string[][];
  /** 随机排座或按最近一次考试年级名次排座。 */
  seatOrder?: ExamSeatOrder;
  rooms: ExamRoomConfig[];
  /** 每个实际考试组合允许使用的考场 ID，未配置时默认使用全部考场。 */
  groupRoomIds?: Record<string, string[]>;
  /** 每个实际考试组合在各实体考场最多布置的人数；未配置的考场沿用实体考场容量。 */
  groupRoomCapacities?: Record<string, Record<string, number>>;
  /** 每个场次中需要按实际考试组合拆成“混1/混2…”的实体考场 ID。 */
  splitRoomIdsBySession?: Record<string, string[]>;
  classRules: ExamClassRoomRule[];
  studentSubjects: ExamStudentSubjectSelection[];
  specialStudentRoomRules?: ExamSpecialStudentRoomRule[];
}

export interface ExamArrangement extends Omit<ExamArrangementInput, "id"> {
  id: string;
  schoolId: string;
  teacherId: string;
  cohortLabel: string;
  assignments: ExamSeatAssignment[];
  /** 当前考试对应的监考名单、考试时间和人工调整。 */
  invigilation?: ExamInvigilationConfig;
  /** 监考表独立软删除时间；考场布置仍保持可用。 */
  invigilationDeletedAt?: string;
  /** 考场安排软删除时间；存在时仅学校管理员可在回收站中恢复。 */
  deletedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExamArrangementContext {
  cohort: GradeCohort;
  classes: SchoolClass[];
  students: Student[];
  teachers?: GradeTeacherOption[];
  /** 最近一次同年级考试的年级名次。 */
  previousGradeRanks?: Record<string, number>;
}

// ============ 年级排课 ============

export type TeachingScheduleHalfDay = "morning" | "afternoon";
export type TeachingScheduleSubjectRequirement = "required" | "forbidden" | "any";
export type TeachingScheduleSemester = "上学期" | "下学期";

/** 排课按学校和学年学期统一管理；年级仅用于区分班级及其标准课时。 */
export interface TeachingScheduleContext extends ExamArrangementContext {
  cohorts: GradeCohort[];
  /** 班级所属届别，用于读取对应年级的标准课时。 */
  classCohortKeys: Record<string, string>;
}

export interface TeachingScheduleTeacherAssignment {
  id: string;
  classId: string;
  /** 班级所属届别；旧数据可由 classId 自动补齐。 */
  cohortKey?: string;
  subject: string;
  teacherName: string;
  /** 能与学校教师清单匹配时保存稳定 ID；Excel 中的临时姓名允许暂时没有 ID。 */
  teacherId?: string;
}

export interface TeachingScheduleSubjectConfig {
  subject: string;
  /** 旧版统一标准课时；新数据以 weeklyPeriodsByCohort 为准。 */
  weeklyPeriods: number;
  /** 各届年级每个班每周安排的标准课时数。 */
  weeklyPeriodsByCohort?: Record<string, number>;
}

export interface TeachingScheduleSlotAssignment {
  subject: string;
  teacherName: string;
  teacherId?: string;
  source?: "auto" | "manual";
}

export interface TeachingScheduleConfig {
  assignments: TeachingScheduleTeacherAssignment[];
  subjects: TeachingScheduleSubjectConfig[];
  /** key 格式为 `${weekday}-${halfDay}`，weekday 为 1—5。 */
  subjectRequirements: Record<string, Record<string, TeachingScheduleSubjectRequirement>>;
  /** 配置四中的教师特殊要求/备注，key 优先使用 teacherId，否则使用规范化姓名。 */
  teacherNotes: Record<string, string>;
  /** key 格式为 `${classId}:${weekday}:${period}`，weekday 为 1—5，period 为 1—7。 */
  slots: Record<string, TeachingScheduleSlotAssignment>;
}

export interface TeachingScheduleProfile {
  id: string;
  schoolId: string;
  /** 排课配置所属学年，例如 2026-2027。 */
  schoolYear: string;
  semester: TeachingScheduleSemester;
  /** @deprecated 旧版按年级保存时使用。 */
  cohortKey?: string;
  /** @deprecated 旧版按年级保存时使用。 */
  cohortLabel?: string;
  config: TeachingScheduleConfig;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface GradeTeacherOption {
  id: string;
  name: string;
  subject: string;
  teachingClassIds?: string[];
  homeroomClassIds?: string[];
  roles?: TeacherRole[];
}

export interface GradeImportContext {
  cohort: GradeCohort;
  classes: SchoolClass[];
  students: Student[];
  teachers: GradeTeacherOption[];
  /** 班级在成绩统计页面展示的班型、选科与最近一次完整成绩科目。 */
  classProfiles?: Record<string, {
    classTypeName?: string;
    subjectSelections: string[];
    scoreSubjects: string[];
    hasImportedScores: boolean;
  }>;
  /** 最近一次已导入考试的少量记录，用于在线公式表实时预览。 */
  sampleRecords?: GradeScoreRecord[];
  /** 年级管理员发布的默认输出模板；新导入考试会自动继承。 */
  templateProfile?: GradeTemplateProfile;
}

/**
 * 赋分区间。percentileFrom/percentileTo 表示从高分到低分的累计百分位，
 * 例如 A 档 0-15、B 档 15-50。
 */
export interface GradeBandRule {
  label: string;
  percentileFrom: number;
  percentileTo: number;
  assignedMin: number;
  assignedMax: number;
}

export interface GradeClassSubjectSetting {
  classId: string;
  /** 该班实际参加考试的科目。 */
  examSubjects: string[];
  /** 参与总分、排名和班级统计的科目。 */
  statisticSubjects: string[];
  /** 该班参与单独排名组的科目；选择同一科目的班级合并排名。 */
  separateRankSubjects?: string[];
  /** 考试门数；有成绩的科目数达到该值即视为未缺考，缺省时取统一排名与单独排名科目数之和。 */
  examSubjectCount?: number;
}

export type GradeSubjectRankScope = "cohort" | "class" | "separate";

export type GradeTemplateKind =
  | "studentRanking"
  | "classAverage"
  | "totalScoreSegment"
  | "coreAndBestElectiveSegment"
  | "electiveGradeSegment"
  | "customTable";

export type GradeScoreMode = "raw" | "assigned";
export type GradeClassAverageSubjectScoreMode = GradeScoreMode | "both";

export interface GradeTemplateColumn {
  id: string;
  /** 输出列名。 */
  name: string;
  /**
   * 安全公式表达式。支持字段、四则运算、IF，以及 RAW/SCORE/SCORES、
   * SUM/AVERAGE/MAX/MIN/BEST/ROUND 等函数，不执行任意 JavaScript。
   */
  formula: string;
  width?: number;
}

/** One independently configured total, calculated only for students with all selected scores. */
export interface GradeCustomTotalScore {
  id: string;
  name: string;
  subjects: string[];
  scoreMode: GradeScoreMode;
}

/** 自定义分差：可跨类别选择班级，插入指定班级后或表格末尾。 */
export interface GradeCustomClassDifference {
  id: string;
  classIds: string[];
  /** null 表示放在表格末尾；未知或隐藏的锚点也回退到末尾。 */
  afterClassId: string | null;
}

export interface GradeClassAverageOptions {
  /** Additional totals configured in 表一 and reused by 表二、表五、表六. */
  customTotals?: GradeCustomTotalScore[];
  /** 表一可独立配置多条、跨班级类别的分差行。 */
  customDifferences?: GradeCustomClassDifference[];
  /** 表一的学科、总分及个性化总分列排序；新增列会自动追加。 */
  scoreColumnOrder?: string[];
  /** 报表标题；为空时根据考试名称自动生成。 */
  title?: string;
  /** 报表日期，格式为 YYYY-MM-DD。 */
  reportDate?: string;
  /** 班级展示顺序。未列出的新班级会自动追加。 */
  classOrder?: string[];
  /** 不在报表中展示的班级。 */
  hiddenClassIds?: string[];
  /** 可由用户调整的班级类别。 */
  classCategories?: Record<string, string>;
  /** 可由用户调整的班级简称。 */
  classLabels?: Record<string, string>;
  /** 每个班级、每个学科在班级平均分表中的分数显示方式。 */
  subjectScoreModes?: Record<string, Record<string, GradeClassAverageSubjectScoreMode>>;
  /** 班级总分平均显示原始总分还是赋分总分。 */
  totalScoreMode?: GradeScoreMode;
  showTeacherRows?: boolean;
  showGroupDifference?: boolean;
  showGroupAverage?: boolean;
  showOverallAverage?: boolean;
}

export type GradeTotalScoreTargetKey = "highScore1" | "highScore2" | "firstTier" | "undergraduate";
export type GradeAcademicTrack = "science" | "arts";

export interface GradeTotalScoreClassTargets {
  highScore1?: number;
  highScore2?: number;
  firstTier?: number;
  undergraduate?: number;
}

export interface GradeTotalScoreTrackThresholds {
  highScore1?: number;
  highScore2?: number;
  firstTier?: number;
  undergraduate?: number;
}

export type GradeTotalScoreAggregateKey = "segment" | GradeTotalScoreTargetKey;

export interface GradeTotalScoreSubtotal {
  id: string;
  name: string;
  classIds: string[];
  position: number;
}

export interface GradeTotalScoreSegmentOptions {
  /** 缺省为全部班级；空数组表示不纳入任何班级。 */
  totalClassIds?: Partial<Record<GradeTotalScoreAggregateKey, string[]>>;
  /** 按显示位置插入的自定义小计。 */
  subtotals?: GradeTotalScoreSubtotal[];
  /** 通用总分达线标准，适用于全部班级。 */
  generalThresholds?: GradeTotalScoreTrackThresholds;
  /** 通用标准是否展示；旧数据默认关闭。 */
  generalStandardVisibility?: Partial<Record<GradeTotalScoreTargetKey, boolean>>;
  /** 文理科标准是否展示；旧数据默认开启。 */
  trackStandardVisibility?: Partial<Record<GradeAcademicTrack, Partial<Record<GradeTotalScoreTargetKey, boolean>>>>;
  /** 旧数据使用的统一高分 1 达线标准；新数据优先使用 trackThresholds。 */
  highScore1Threshold?: number;
  /** 旧数据使用的统一高分 2 达线标准；新数据优先使用 trackThresholds。 */
  highScore2Threshold?: number;
  /** 旧数据使用的统一一本达线标准；新数据优先使用 trackThresholds。 */
  firstTierThreshold?: number;
  /** 旧数据使用的统一二本达线标准；新数据优先使用 trackThresholds。 */
  undergraduateThreshold?: number;
  /** 物理类（理科）和历史类（文科）分别使用的总分达线标准。 */
  trackThresholds?: Partial<Record<GradeAcademicTrack, GradeTotalScoreTrackThresholds>>;
  /** 单独排名科目组合对应的达线标准；未设置项继续沿用文理科标准。 */
  separateRankThresholds?: Record<string, GradeTotalScoreTrackThresholds>;
  /** 表二普通总分的额外分数线，插入区间并重点标记。 */
  specialThresholds?: number[];
  /** 表二每个个性化总分独立的区间和特别分数线。 */
  customTotalRanges?: Record<string, { segmentMax?: number; segmentMin?: number; segmentSize?: number }>;
  customTotalSpecialThresholds?: Record<string, number[]>;
  /** 表二每个个性化总分独立的通用达线标准及显示开关。 */
  customTotalGeneralThresholds?: Record<string, GradeTotalScoreTrackThresholds>;
  customTotalGeneralVisibility?: Record<string, Partial<Record<GradeTotalScoreTargetKey, boolean>>>;
  /** 表三、表四各学科独立的最高、最低与分数间隔。 */
  subjectScoreSegmentRanges?: Record<string, { max?: number; min?: number; step?: number }>;
  /** 各学科单独标黑的特别分数线。 */
  subjectScoreSegmentSpecialThresholds?: Record<string, number[]>;
  /** 表三、表四各单科累计分数段，可按学科独立调整。 */
  subjectScoreSegmentThresholds?: Record<string, number[]>;
  /** 各班级随届保存的高分、一本和本科目标人数。 */
  classTargets?: Record<string, GradeTotalScoreClassTargets>;
  /** 表五展示的总分前 N 名人数。 */
  totalScoreTopN?: number;
  /** 表五单独排名组展示的前 N 名人数；旧数据沿用统一排名人数。 */
  totalScoreSeparateTopN?: number;
  /** 表五在各学科成绩旁展示该学生的单科排名。 */
  showSubjectRanks?: boolean;
  /** 表五为每个学生排名最末的学科成绩加淡色背景；并列时均标记。 */
  highlightLowestRankSubject?: boolean;
}

export interface GradeStatisticsTemplate {
  id: string;
  kind: GradeTemplateKind;
  name: string;
  enabled: boolean;
  scoreMode: GradeScoreMode;
  subjects: string[];
  /** 分数段宽度，仅分数段模板使用。 */
  segmentSize?: number;
  /** 总分分数段汇总表的最高统计阈值。 */
  segmentMax?: number;
  /** 总分分数段汇总表的最低统计阈值。 */
  segmentMin?: number;
  /** 选取最高分的选修科目数量。 */
  bestElectiveCount?: number;
  /** 自定义在线表格列，仅 customTable 模板使用。 */
  columns?: GradeTemplateColumn[];
  /** 班级平均分表的布局和汇总选项。 */
  classAverageOptions?: GradeClassAverageOptions;
  /** 总分分数段表的达线标准和班级目标。 */
  totalScoreSegmentOptions?: GradeTotalScoreSegmentOptions;
}

export interface GradeTemplateProfile {
  id: string;
  schoolId: string;
  cohortKey: string;
  templates: GradeStatisticsTemplate[];
  updatedByTeacherId: string;
  createdAt: string;
  updatedAt: string;
}

export interface GradeExamSettings {
  /** 学科对应的任课教师，可配置多人。 */
  subjectTeacherIds: Record<string, string[]>;
  /** 班级和学科对应的任课教师；旧数据缺失时从 subjectTeacherIds 迁移。 */
  classSubjectTeacherIds?: Record<string, Record<string, string[]>>;
  /** 无平台账号或尚未维护教学关系的任课教师姓名，可按班级和学科手动补录。 */
  classSubjectTeacherNames?: Record<string, Record<string, string[]>>;
  /** 成绩统计使用的班主任姓名，按班级随年级配置保存；缺失时回退到组织架构中的班主任。 */
  classHomeroomTeacherNames?: Record<string, string[]>;
  /** 仅需要赋分的学科配置规则；未配置的科目沿用原始分。 */
  assignmentRules: Record<string, GradeBandRule[]>;
  classSubjects: GradeClassSubjectSetting[];
  templates: GradeStatisticsTemplate[];
}

/** 同一年级的成绩预处理配置，导入不同考试时复用。 */
export interface GradeCohortSettings {
  id: string;
  schoolId: string;
  cohortKey: string;
  cohortLabel: string;
  subjects: string[];
  settings: GradeExamSettings;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface GradeScoreRecord {
  id: string;
  studentId: string;
  studentName: string;
  studentNo: string;
  classId: string;
  className: string;
  /** 成绩表中的学生选科组合或科类。 */
  subjectSelection?: string;
  /** 不参与汇总的学生仍保留在班级成绩记录中。 */
  includeInStatistics?: boolean;
  /** 成绩表中的班型描述。 */
  classType?: string;
  scores: Record<string, number | null>;
  /** 成绩表直接提供的赋分；重算设置时继续保留，不由规则覆盖。 */
  sourceAssignedScores?: Record<string, number | null>;
  assignedScores: Record<string, number | null>;
  rawTotal: number | null;
  assignedTotal: number | null;
  gradeRank: number;
  classRank: number;
  /** 每个科目的名次；统一排名班级与单独排名班级分别形成排名组。 */
  subjectRanks?: Record<string, number | null>;
  subjectRankScopes?: Record<string, GradeSubjectRankScope>;
}

export type GradeScoreAdjustmentKind = "raw" | "assigned";

export interface GradeScoreAdjustment {
  id: string;
  studentId: string;
  studentName: string;
  studentNo: string;
  classId: string;
  className: string;
  subject: string;
  kind: GradeScoreAdjustmentKind;
  previousValue: number | null;
  nextValue: number | null;
  changedByTeacherId: string;
  changedByName: string;
  changedAt: string;
}

export interface GradeExamMetadataPatch {
  name: string;
  examDate?: string;
  /** 该次考试的备注，最多 2000 字。 */
  examRemark?: string;
}

export interface GradeExamPublication {
  shareToken: string;
  publishedAt: string;
  publishedByTeacherId: string;
  publishedByName: string;
  /** 是否同步向已授权家长账号开放学生个人成绩。 */
  publishToParents?: boolean;
}

export interface GradeExam {
  id: string;
  schoolId: string;
  teacherId: string;
  cohortKey: string;
  cohortLabel: string;
  name: string;
  examDate?: string;
  examRemark?: string;
  sourceFileName: string;
  sourceSheetName: string;
  subjects: string[];
  records: GradeScoreRecord[];
  /** 成绩统计页手工微调的审计记录，按修改时间追加。 */
  scoreAdjustments?: GradeScoreAdjustment[];
  /** 只包含公开的访问控制状态，不包含密码或验证凭据。 */
  accessControl?: { passwordProtected: boolean; locked: boolean; exemptTeacherIds?: string[] };
  /** 当前有效的成绩发布；撤回后清空，重新发布会生成新链接。 */
  publication?: GradeExamPublication;
  settings: GradeExamSettings;
  /** 保存本次成绩统计后，配置与同届公共配置独立。 */
  statisticsSavedAt?: string;
  /** 本次统计表六的独立显示与比较选项。 */
  classStatisticsOptions?: GradeClassStatisticsOptions;
  /** 软删除时间；存在时仅学校管理员可在回收站中恢复。 */
  deletedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type GradeQueryScope = "teacher" | "homeroom" | "grade" | "school";

export interface GradeQueryClass {
  id: string;
  name: string;
  grade: string;
  cohortKey: string;
  /** 仅用于列表标识，不改变 access 已限定的成绩明细范围。 */
  gradYear?: number;
  classTypeId?: string | null;
  graduated?: boolean;
  access: "subject" | "all" | "aggregate";
}

export interface GradeQueryClassSummary {
  classId: string;
  className: string;
  studentCount: number;
  subjectAverages: Record<string, number | null>;
  rawTotalAverage: number | null;
  assignedTotalAverage: number | null;
}

export interface GradeQueryRecord {
  id: string;
  studentId: string;
  studentName: string;
  studentNo: string;
  classId: string;
  className: string;
  subjectSelection?: string;
  classType?: string;
  scores: Record<string, number | null>;
  assignedScores: Record<string, number | null>;
  rawTotal: number | null;
  assignedTotal: number | null;
  gradeRank: number;
  classRank: number;
  subjectRanks?: Record<string, number | null>;
  subjectRankScopes?: Record<string, GradeSubjectRankScope>;
}

export interface GradeQueryExam {
  id: string;
  cohortKey: string;
  cohortLabel: string;
  name: string;
  examDate?: string;
  subjects: string[];
  subjectAverages: Record<string, number | null>;
  classSummaries: GradeQueryClassSummary[];
  records: GradeQueryRecord[];
  /** 已发布统计表的只读分享令牌，仅对有权查看该考试的登录教师返回。 */
  reportToken?: string;
  createdAt: string;
}

export interface GradeQueryData {
  scope: GradeQueryScope;
  scopeLabel: string;
  subject: string;
  roles: TeacherRole[];
  teachingClassIds: string[];
  homeroomClassIds: string[];
  fullClassIds: string[];
  grades: string[];
  classes: GradeQueryClass[];
  exams: GradeQueryExam[];
}

export interface GradeImportRow {
  rowKey: string;
  sourceRowNumber: number;
  sourceName: string;
  sourceStudentNo: string;
  sourceClassName: string;
  subjectSelection?: string;
  classType?: string;
  scores: Record<string, number | null>;
  /** 原始表格直接提供的赋分列。 */
  assignedScores?: Record<string, number | null>;
  /** 已有学生匹配。 */
  studentId?: string;
  /** 表格姓名为学生改名后的姓名时，同步更新学生档案。 */
  updateStudentName?: boolean;
  /** 新增学生；classId 必须属于所选年级。 */
  createStudent?: {
    name: string;
    studentNo: string;
    classId: string;
  };
}

export interface GradeExamImportInput {
  cohortKey: string;
  name: string;
  examDate?: string;
  sourceFileName: string;
  sourceSheetName: string;
  subjects: string[];
  rows: GradeImportRow[];
  settings?: GradeExamSettings;
}

export type TreeNodeType = "chapter" | "knowledge" | "method" | "error";
export type PrerequisiteNodeType = "chapter" | "knowledge";
export interface NodePrerequisite {
  type: PrerequisiteNodeType;
  id: string;
}

export interface Chapter {
  id: string;
  schoolId: string;
  /** 个人目录节点的所有者；旧数据未设置时仍按 schoolId 解释。 */
  teacherId?: string;
  /** 教师目录所属学科；历史节点缺省时归于首次登记学科。 */
  subject?: string;
  parentId: string | null;
  name: string;
  order: number;
  level: number;
  questionCount?: number;
  prerequisites?: NodePrerequisite[];
}

export interface KnowledgePoint {
  id: string;
  schoolId: string;
  /** 个人目录节点的所有者；旧数据未设置时仍按 schoolId 解释。 */
  teacherId?: string;
  subject?: string;
  parentId: string | null;
  /** 旧数据可能保留该字段；知识点目录本身不依赖章节目录。 */
  chapterId?: string;
  name: string;
  description?: string;
  order: number;
  level: number;
  questionCount?: number;
  prerequisites?: NodePrerequisite[];
}

export type ThoughtMethod = Omit<KnowledgePoint, "chapterId">;
export type ErrorReason = Omit<KnowledgePoint, "chapterId">;

export interface TreeNode {
  id: string;
  name: string;
  type: TreeNodeType;
  count: number;
  /** 仅直接关联本节点（不含子节点）的题目数。 */
  directCount?: number;
  doneCount?: number;
  directDoneCount?: number;
  pendingCount?: number;
  directPendingCount?: number;
  basketCount?: number;
  directBasketCount?: number;
  /** 选中学生在该目录已评分答题中的正确率，范围 0~1。 */
  masteryRate?: number;
  directMasteryRate?: number;
  children: TreeNode[];
  prerequisites?: NodePrerequisite[];
  expanded?: boolean;
  description?: string;
  /** 同级排序号 */
  order?: number;
  /** 父节点 ID（null 表示顶级） */
  parentId?: string | null;
  /** 兼容旧数据的章节 ID；知识点树不使用该字段建立关系。 */
  chapterId?: string;
  /** 层级深度（根=0） */
  level?: number;
}

/** 目录捐赠与本地目录体系共用的结构快照；不携带学校或资源关联。 */
export interface DirectoryCatalogNode {
  id: string;
  parentId: string | null;
  name: string;
  order: number;
  level: number;
  description?: string;
  prerequisites?: NodePrerequisite[];
}

/** 教师个人保存的一套章节课/知识点目录；schoolId 仅保留旧数据兼容。 */
export interface DirectoryCatalog {
  id: string;
  schoolId: string;
  teacherId?: string;
  subject?: string;
  type: TreeNodeType;
  name: string;
  /** 树根节点显示名；旧数据缺省时仍显示“全部章节/全部知识点”。 */
  rootName?: string;
  nodes: DirectoryCatalogNode[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DirectoryCatalogSummary {
  id: string;
  schoolId: string;
  teacherId?: string;
  subject?: string;
  type: TreeNodeType;
  name: string;
  rootName?: string;
  nodeCount: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** 同一教师的两套目录中两个语义对应节点之间的无向关联。 */
export interface DirectoryNodeAssociation {
  id: string;
  teacherId: string;
  type: TreeNodeType;
  sourceCatalogId: string;
  sourceNodeId: string;
  targetCatalogId: string;
  targetNodeId: string;
  createdAt: string;
}

/** 面向同学科用户公开的目录捐赠快照。 */
export interface DirectoryDonation {
  id: string;
  donorTeacherId: string;
  donorSchoolId: string | null;
  donorNickname: string;
  subject: string;
  type: TreeNodeType;
  nodes: DirectoryCatalogNode[];
  createdAt: string;
  updatedAt: string;
}

export type DirectoryDonationAcceptMode = "merge" | "new";

export interface DirectoryDonationUpsertResult {
  donation: DirectoryDonation;
  replaced: boolean;
}

export type BuiltInQuestionType =
  | "single"
  | "multiple"
  | "short"
  | "essay"
  | "judge"
  | "conceptFill"
  | "comprehensive";

/** 学校可在后台增加自定义题型；内置题型保留字面量提示。 */
export type QuestionType = BuiltInQuestionType | (string & {});

export const DEFAULT_QUESTION_TYPES = [
  { value: "single", label: "单选题" },
  { value: "multiple", label: "多选题" },
  { value: "short", label: "填空题" },
  { value: "essay", label: "解答题" },
  { value: "judge", label: "判断题" },
  { value: "conceptFill", label: "概念填空" },
  { value: "comprehensive", label: "综合题" },
] as const satisfies ReadonlyArray<{ value: BuiltInQuestionType; label: string }>;

export type ResourceSemester = "上学期" | "下学期" | "寒假" | "暑假";

export interface QuestionRemark {
  id: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionLink {
  id: string;
  name: string;
  url: string;
}

export interface QuestionDemonstration {
  materialId: string;
  title: string;
  remark: string;
  type: MaterialType;
  fileUrl?: string;
  fileName?: string;
  content: string;
}

export interface QuestionVideoReference {
  materialId: string;
  title: string;
  fileUrl?: string;
  content?: string;
}

/** Audio materials used by a listening question; several passages may share a recording. */
export interface QuestionAudioReference {
  materialId: string;
  title: string;
  fileUrl: string;
}

export interface QuestionAdaptationInput {
  stem: string;
  answer: string;
  analysis: string;
  summary: string;
}

export interface Question extends SubjectReviewState {
  /** 教师创建资源时所属学科；历史记录未设置时归入原任教学科。 */
  subject?: string;
  id: string;
  teacherId: string;
  schoolId: string;
  type: QuestionType;
  stem: string;
  options?: string[];
  answer: string;
  analysis: string;
  summary?: string;
  /** 语文文言文题的参考译文（issue #1773）；历史数据无此字段视为空。 */
  referenceTranslation?: string;
  /** 板书内容；课堂手写板书保存后为图片文件地址，也可保存为文本。 */
  board?: string;
  /** 课堂板书中各书写区保存的截图，按书写区顺序排列。 */
  boardImages?: string[];
  /** 课堂中可直接调用的相关链接。 */
  links?: QuestionLink[];
  demonstrations?: QuestionDemonstration[];
  /** 关联到素材库中的讲解视频。 */
  explanationVideo?: QuestionVideoReference | null;
  listeningAudios?: QuestionAudioReference[];
  chapterIds: string[];
  knowledgePointIds: string[];
  thoughtMethodIds?: string[];
  errorReasonIds?: string[];
  difficulty: 1 | 2 | 3 | 4 | 5;
  recommendation: 1 | 2 | 3 | 4 | 5;
  usageCount: number;
  lastUsedAt?: string;
  remark: string;
  remarks?: QuestionRemark[];
  /** 属性区块显示顺序：chapter=章节目录，knowledge=知识点目录，remark=备注 */
  sectionOrder?: string[];
  sourceDocId?: string;
  /** 合并题目时保留多个来源文档的关联。 */
  sourceDocIds?: string[];
  /** 学校“来源”设置中的值。 */
  sourceType?: string;
  /** 从平台资源创建副本时记录来源；此类副本不可再次捐赠。 */
  platformSourceDonationIds?: string[];
  /** 从校本资源另存时记录备份来源，用于阻止重复创建副本。 */
  schoolSourceBackupIds?: string[];
  grade?: string;
  schoolYear?: string;
  semester?: ResourceSemester;
  /** 学校“题类”设置中的值（旧版单值，兼容已有题目）。 */
  category?: string;
  /** 可叠加的题类，包括拆解时自动识别并经人工确认的题类。 */
  categories?: string[];
  isShared: boolean;
  /** 人工确认的同一题身份组；题号和内容均保持独立。 */
  sameQuestionGroupId?: string;
  /** 与平台题目建立身份关联（不等同于从平台创建副本）。 */
  sameQuestionDonationIds?: string[];
  /** 查重哈希：基于题干+选项+答案计算，用于入库查重 */
  duplicateHash?: string;
  /** 被哪些已发布的考试隐藏（考试到期前题库中不展示） */
  hiddenByExamIds?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SimilarQuestionCandidate {
  question: Question;
  similarity: number;
}

export interface SchoolSetting {
  id: string;
  schoolId: string;
  /** Personal system-setting owner. Legacy school-scoped records omit this field. */
  teacherId?: string;
  type: "grade" | "schoolYear" | "source" | "questionType" | "category";
  name: string;
  value: string;
  sortOrder: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

// ============ 资源库 ============

/** 试卷状态 */
export type ExamPaperStatus = "draft" | "published";

/** 按项目编排试卷时的项目，允许先创建空项目。 */
export interface ExamPaperProject {
  id: string;
  name: string;
}

/** 试卷题目项 */
export interface ExamPaperQuestion {
  /** 按项目编排时所属项目；未指定表示未分组。 */
  projectId?: string;
  id: string;
  questionId?: string; // 关联题库中的题目（拆解后填入）
  listeningAudios?: QuestionAudioReference[];
  stem: string;
  options?: string[];
  answer: string;
  analysis: string;
  score: number;
  type: QuestionType;
}

/** 拆解正稿中的有序文档块，用于保留原文标题、知识块和题目位置。 */
export interface ExtractedDocumentBlock {
  id: string;
  type:
    | "question"
    | "knowledge"
    | "documentTitle"
    | "documentInfo"
    | "groupTitle"
    | "heading"
    | "text";
  content: string;
  title?: string;
  /** 原稿中的题目前缀（如“例1”“练习1”“拓展题1”），用于拆解稿沿袭原结构。 */
  customLabel?: string;
  questionType?: QuestionType;
  questionId?: string;
  materialId?: string;
  inlineAnswers?: string[];
  examPaperQuestionId?: string;
}

/** 试卷 */
export interface QuestionAnnotationSummary {
  totalQuestions: number;
  missingChapterCount: number;
  missingKnowledgePointCount: number;
  missingThoughtMethodCount: number;
}

export interface ExamPaper extends SubjectReviewState {
  /** 批量标注专用接口提供的题目属性缺失统计。 */
  annotationSummary?: QuestionAnnotationSummary;
  /** 摘要列表中的数量；完整正文只在详情接口返回。 */
  questionCount?: number;
  sectionCount?: number;
  /** 教师创建资源时所属学科；历史记录未设置时归入原任教学科。 */
  subject?: string;
  id: string;
  teacherId: string;
  schoolId: string;
  title: string;
  description?: string;
  chapterIds: string[];
  knowledgePointIds: string[];
  thoughtMethodIds?: string[];
  errorReasonIds?: string[];
  grade: string;
  schoolYear: string;
  semester?: ResourceSemester;
  duration: number; // 考试时长（分钟）
  totalScore: number;
  questions: ExamPaperQuestion[];
  /** 文档拆解生成的有序正文结构。普通组卷可不设置。 */
  contentBlocks?: ExtractedDocumentBlock[];
  status: ExamPaperStatus;
  /** 试卷类型ID */
  typeId?: string;
  /** 上传文档拆解为题目时使用的来源。 */
  questionSourceType?: string;
  /** 上传文档拆解为题目时使用的题类。 */
  questionCategory?: string;
  /** 题目编排方式：按题型分组或按项目（允许不分组）。 */
  layoutMode?: "grouped" | "flat";
  /** 按题型编排时的题型显示顺序。 */
  questionTypeOrder?: string[];
  /** 题型标题文字覆盖，仅用于显示，不改变题目类型或编号。 */
  questionTypeLabels?: Record<string, string>;
  /** 按项目模式中用户创建的有序项目，支持空项目。 */
  projects?: ExamPaperProject[];
  /** 作业/考试管理中的归属；旧试卷按作业处理。 */
  managementCategory?: "homework" | "exam";
  /** 作业展示区间，未设置时表示尚未布置。 */
  assignedDate?: string;
  assignedEndDate?: string;
  /** 使用班级 ID；文档级使用对象只精确到班级。 */
  classIds?: string[];
  /** 旧数据兼容字段；新的文档级使用对象以 classIds 为准。 */
  studentIds?: string[];
  /** 不再分配为待做的题目；不影响已有实际作答记录。 */
  excludedPendingQuestionIds?: string[];
  /** 原稿文件信息（Word/PDF上传的原件） */
  originalFileUrl?: string;
  originalFileName?: string;
  originalFileType?: "word" | "pdf";
  originalFileSize?: number;
  /** 是否为拆解副本（从源文件文档拆解生成，保持原结构） */
  isExtractCopy?: boolean;
  /** 源资源ID（拆解副本关联的源试卷ID） */
  sourceResourceId?: string;
  /** 从平台资源创建副本时记录来源；此类副本不可再次捐赠。 */
  platformSourceDonationIds?: string[];
  /** 从校本资源另存时记录备份来源，用于阻止重复创建副本。 */
  schoolSourceBackupIds?: string[];
  /** 拆解状态：pending=待拆解，extracting=拆解中，done=已拆解 */
  extractStatus?: "pending" | "extracting" | "done";
  /** 最近一次试卷文档下载时间；未作废时锁定试卷编排。 */
  paperDownloadedAt?: string;
  /** 最近一次答题卡下载或打印时间；未作废时锁定试卷编排。 */
  answerSheetExportedAt?: string;
  /** 首次扫描该答题卡的时间；撤销扫描前锁定答题卡版面。 */
  answerSheetScannedAt?: string;
  /** 是否已制作答题卡。 */
  hasAnswerSheet?: boolean;
  /** 首次制作答题卡的时间。 */
  answerSheetCreatedAt?: string;
  /** 本次制作的答题卡唯一版本；旧数据无版本时使用 v1 二维码。 */
  answerSheetRevisionId?: string;
  /** 题卡库封面，不改变答题卡版式。 */
  answerSheetCoverUrl?: string;
  /** 移入回收站的时间；历史数据无此字段时视为未删除。 */
  deletedAt?: string;
  /** 答题卡发布时间；撤回后清除，独立于资源本身的发布状态。 */
  answerSheetPublishedAt?: string;
  /** 答题卡的版式设置，用于题卡库和后续预览保持一致。 */
  answerSheetSettings?: {
    paperSize: "A4" | "16K" | "A3" | "8K";
    mode: "blank" | "with-questions";
    studentNumberDigits: number;
    studentNumberMode?: "studentNo" | "yantiSchool" | "yantiJoint";
    yantiSchoolCode?: string;
    choiceLayout: "inline" | "concentrated";
    concentratedChoiceDirection?: "horizontal" | "vertical";
    widePaperColumns?: 2 | 3;
    a4Columns?: 1 | 2;
    answerBoxStyle?: "solid" | "dashed";
    stemFontSize?: number;
    questionGapPx?: number;
    questionGapOverrides?: Record<string, number>;
    answerBoxHeights?: Record<string, number>;
    answerBoxWidths?: Record<string, number>;
    answerBoxPositions?: Record<string, { x: number; y: number }>;
    choiceOptionBreaks?: Record<string, Record<number, "new-line" | "same-line">>;
    essayImageLayouts?: Record<string, { x: number; y: number; width: number; wrap?: "left" | "right" | "none"; caption?: string }[]>;
    questionImageLayouts?: Record<string, Record<string, { x: number; y: number; wrap: "left" | "right" | "none"; caption?: string }[]>>;
    inlineBlankLayouts?: Record<string, Record<string, { x: number; y: number; width?: number; height?: number }[]>>;
  };
  createdAt: string;
  updatedAt: string;
}

/** 课件类型 */
export type CoursewareType = "ppt" | "ggb" | "pdf" | "video" | "image" | "other";

/** 课件 */
export interface Courseware extends SubjectReviewState {
  /** 列表卡片使用的受限长度摘要，不替代详情正文。 */
  contentPreview?: string;
  /** 用户上传的资源卡片封面。 */
  coverUrl?: string;
  /** 教师创建资源时所属学科；历史记录未设置时归入原任教学科。 */
  subject?: string;
  id: string;
  teacherId: string;
  schoolId: string;
  title: string;
  description?: string;
  chapterIds: string[];
  knowledgePointIds: string[];
  thoughtMethodIds?: string[];
  errorReasonIds?: string[];
  grade: string;
  schoolYear: string;
  semester?: ResourceSemester;
  type: CoursewareType;
  content: string; // 课件内容摘要或文本内容
  fileUrl?: string; // 文件地址（如有上传）
  fileName?: string;
  fileSize?: number;
  /** PPT/PPTX 的页面数；上传时解析，旧数据可在首次推送时补齐。 */
  pageCount?: number;
  /** 可公开访问的高熵文件令牌，供外部在线预览器读取。 */
  onlineAccessToken?: string;
  /** 绑定后的在线编辑地址，例如 WPS 在线文档共享链接。 */
  editorUrl?: string;
  /** 从试卷或讲义生成的上课课件所对应的“我的上课”课件。 */
  lessonCoursewareId?: string;
  /** 旧版数学媒体已归入素材库；保留原记录仅兼容外部引用。 */
  migratedToMaterial?: boolean;
  /** 生成该课件的源文档类型。 */
  sourceResourceType?: "examPaper" | "lecture";
  /** 生成该课件的源文档 ID；拆解文档指向正稿。 */
  sourceResourceId?: string;
  /** 源文档标题冗余，便于课件库直接展示原稿链接。 */
  sourceResourceTitle?: string;
  tags: string[];
  /** 从平台资源创建副本时记录来源；此类副本不可再次捐赠。 */
  platformSourceDonationIds?: string[];
  /** 从校本资源另存时记录备份来源，用于阻止重复创建副本。 */
  schoolSourceBackupIds?: string[];
  /** 移入回收站的时间；历史数据无此字段时视为未删除。 */
  deletedAt?: string;
  createdAt: string;
  updatedAt: string;
}

/** 素材类型 */
export type MaterialType = "text" | "image" | "audio" | "video" | "webpage" | "pdf" | "link" | "file" | "knowledgeBlock" | "mathLab";

/** 素材 */
export interface Material extends SubjectReviewState {
  /** 列表卡片使用的受限长度摘要，不替代详情正文。 */
  contentPreview?: string;
  /** 用户上传的资源卡片封面。 */
  coverUrl?: string;
  /** 教师创建资源时所属学科；历史记录未设置时归入原任教学科。 */
  subject?: string;
  id: string;
  teacherId: string;
  schoolId: string;
  title: string;
  description?: string;
  chapterIds: string[];
  knowledgePointIds: string[];
  thoughtMethodIds?: string[];
  errorReasonIds?: string[];
  grade: string;
  schoolYear: string;
  semester?: ResourceSemester;
  type: MaterialType;
  content: string; // 素材内容
  inlineAnswers?: string[]; // 知识块中的逐空答案，顺序与正文占位符对应
  fileUrl?: string;
  fileName?: string;
  fileSize?: number;
  /** 知识块可关联素材库中的讲解视频。 */
  explanationVideo?: QuestionVideoReference | null;
  tags: string[];
  /** 查重哈希：用于知识块查重 */
  duplicateHash?: string;
  /** 移入回收站的时间；历史数据无此字段时视为未删除。 */
  deletedAt?: string;
  /** 源资源ID（从哪个试卷/讲义拆解而来） */
  sourceResourceId?: string;
  /** 从平台资源创建副本时记录来源；此类副本不可再次捐赠。 */
  platformSourceDonationIds?: string[];
  /** 从校本资源另存时记录备份来源，用于阻止重复创建副本。 */
  schoolSourceBackupIds?: string[];
  createdAt: string;
  updatedAt: string;
}

/** 资源库统一筛选器 */
export interface ResourceFilter {
  keyword?: string;
  chapterIds?: string[];
  chapterLogic?: FilterLogic;
  knowledgePointIds?: string[];
  knowledgeLogic?: FilterLogic;
  thoughtMethodIds?: string[];
  errorReasonIds?: string[];
  methodLogic?: FilterLogic;
  errorReasonLogic?: FilterLogic;
  grade?: string;
  schoolYear?: string;
  semester?: ResourceSemester;
  teacherId?: string;
  schoolId?: string;
  /** 试卷等资源的学校配置类型 ID。 */
  typeId?: string;
  /** 按ID列表筛选 */
  ids?: string[];
  /** 资源库服务端分页使用的附加条件。 */
  type?: string;
  onlyUncategorized?: boolean;
  onlyUnused?: boolean;
  documentCategory?: "uploaded" | "extracted" | "authored";
  publishedAnswerSheetOnly?: boolean;
  /** 仅服务端内部：统一题卡查询时限定文档集合。 */
  documentCollection?: "examPapers" | "lectures";
  /** 展开专辑时只查询该专辑成员；成员独立分页，不占外层列表名额。 */
  albumId?: string;
}

export type ResourceSortKey = "updated" | "created" | "title";

export interface ResourcePage<T> {
  items: T[];
  total: number;
  /** 当前页原稿关联的拆解副本，不额外计入分页总数。 */
  relatedItems?: T[];
  /** 当前筛选下各章节的资源数，用于目录徽标。 */
  directoryCounts?: Record<string, string[]>;
  /** 当前页包含的专辑；专辑在外层列表中只计一个列表项。 */
  albums?: ResourceFolder[];
  /** 当前筛选条件下各专辑的完整成员数，不能从当前页文档推断。 */
  albumTotals?: Record<string, number>;
  /** 仅 ID 与创建时间，供专辑按完整顺序调整成员，不返回正文。 */
  albumResourceDates?: Record<string, string>;
  /** \u5f53\u524d\u7b5b\u9009\u4e0b\u7684\u5b8c\u6574 ID \u96c6\u5408\uff08\u4ec5\u76ee\u5f55\u7edf\u8ba1\u65f6\u8fd4\u56de\uff09\u3002 */
  filteredIds?: string[];
}

// ============ 资源分享 ============

/** 资源类型（用于分享/发布） */
export type ShareableResourceType = "question" | "examPaper" | "lecture" | "courseware" | "material";

/** 我的资源中支持专辑整理的资源类型。 */
export type ResourceFolderType = "examPaper" | "lecture" | "courseware";

export interface ResourceFolder extends SubjectReviewState {
  /** 教师创建资源时所属学科；历史记录未设置时归入原任教学科。 */
  subject?: string;
  id: string;
  teacherId: string;
  schoolId: string;
  resourceType: ResourceFolderType;
  name: string;
  resourceIds: string[];
  pinned: boolean;
  sortOrder?: number;
  manualResourceOrder?: boolean;
  /** 从平台专辑创建副本时记录平台专辑 ID，用于阻止重复创建。 */
  platformSourceAlbumId?: string;
  /** 平台专辑所属学科；与 album ID 一起唯一标识平台专辑。 */
  platformSourceSubject?: string;
  createdAt: string;
  updatedAt: string;
}

/** 捐赠到平台时保存的专辑快照。 */
export interface DonationAlbumSnapshot {
  id: string;
  name: string;
  resourceType: ResourceFolderType;
  libraryLabel: "试卷库" | "讲义库" | "课件库";
  /** 原始专辑捐赠者；用于专辑级权限判断。旧数据可缺省。 */
  ownerTeacherId?: string;
  /** 平台资源库中的置顶状态；旧数据缺省为未置顶。 */
  pinned?: boolean;
}

/** 分享目标范围 */
export type ShareScope = "school" | "friends" | "public";

/** 分享状态 */
export type ShareStatus = "pending" | "accepted" | "rejected" | "expired";

export type DonationMergeField = "stem" | "answer" | "analysis" | "summary";
export type DonationMergeChoice = "source" | "existing" | "both";

export interface DonationDirectoryEntry {
  id: string;
  name: string;
  path: string;
  parentId: string | null;
  selected: boolean;
  chapterId?: string;
  chapterPath?: string;
}

export interface DonationDirectorySnapshot {
  chapters: DonationDirectoryEntry[];
  knowledgePoints: DonationDirectoryEntry[];
}

export interface DonationRequest {
  resourceType: ShareableResourceType;
  resourceId: string;
  /** 从专辑发起捐赠时携带专辑 ID；服务端会校验并补全快照。 */
  albumId?: string;
  duplicateAction?: "add" | "same" | "merge";
  duplicateTargetDonationId?: string;
  mergeFields?: Partial<Record<DonationMergeField, DonationMergeChoice>>;
}

export interface DonationDuplicateCandidate {
  donationId: string;
  similarity: number;
  question: Question;
  contributorNickname: string;
}

export interface DonationPreview {
  resourceType: ShareableResourceType;
  resourceId: string;
  resourceTitle: string;
  alreadyDonated: boolean;
  duplicates: DonationDuplicateCandidate[];
}

export interface DonationContributor {
  teacherId: string;
  nickname: string;
  donationCount: number;
  rank: number;
  isTopContributor: boolean;
  /** 该教师实际捐赠过资源的学科。 */
  subjects: string[];
  /** 该教师担任平台资源版主的学科。 */
  moderatorSubjects: string[];
}

export interface DonationPrivileges {
  donationCount: number;
  rank: number | null;
  isTopContributor: boolean;
  canManagePlatformSettings: boolean;
  canManageAllSubjects: boolean;
  moderatedSubjects: string[];
}

export type PlatformResourceSettingType =
  | "grade"
  | "schoolYear"
  | "source"
  | "questionType"
  | "category";

export interface PlatformResourceSetting {
  id: string;
  type: PlatformResourceSettingType;
  values: string[];
  updatedAt: string;
  updatedByTeacherId?: string;
}

export interface PlatformResourceCorrectionAttachment {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  size: number;
}

export type PlatformResourceCorrectionStatus = "pending" | "resolved";

/** 教师针对平台资源提交的纠错反馈。 */
export interface PlatformResourceCorrection {
  id: string;
  donationId: string;
  resourceType: ShareableResourceType;
  resourceTitle: string;
  reporterTeacherId: string;
  reporterNickname: string;
  recipientTeacherId: string;
  message?: string;
  attachments: PlatformResourceCorrectionAttachment[];
  status: PlatformResourceCorrectionStatus;
  createdAt: string;
  resolvedAt?: string;
  resolvedByTeacherId?: string;
}

export interface PlatformResourceCorrectionInput {
  donationId: string;
  message?: string;
  attachments?: PlatformResourceCorrectionAttachment[];
}

/** 资源分享记录 */
export interface ShareRecord {
  id: string;
  /** 批量分享批次 ID；用于通过一个链接聚合多个普通分享记录 */
  batchId?: string;
  fromTeacherId: string;
  fromSchoolId: string;
  /** 接收者教师ID（好友时指定，不确定对象时为空） */
  toTeacherId?: string;
  /** 接收者学校ID（校际分享时指定） */
  toSchoolId?: string;
  scope: ShareScope;
  /** 普通分享或面向平台的资源捐赠 */
  kind?: "share" | "donation";
  resourceType: ShareableResourceType;
  resourceId: string;
  /** 捐赠时原始私人资源 ID；平台资源使用独立快照，不反向修改原件 */
  sourceResourceId?: string;
  /** 资源快照（分享时的标题等元数据） */
  resourceTitle: string;
  /** 捐赠资源快照 */
  resourceSnapshot?: Question | ExamPaper | Lecture | Courseware | Material;
  /** 文档中引用的题目快照；保证拆解文档另存时不依赖捐赠者后续题库状态。 */
  embeddedQuestionSnapshots?: Question[];
  /** 捐赠时同步的章节与知识点路径 */
  directorySnapshot?: DonationDirectorySnapshot;
  /** 捐赠时所属学科；平台资源按该字段隔离和管理。 */
  platformSubject?: string;
  /** 同一学科内的平台展示顺序。 */
  platformOrder?: number;
  /** 合并贡献指向的主捐赠记录；该记录只计贡献，不重复展示资源 */
  mergedIntoDonationId?: string;
  /** 已将该平台资源创建为个人副本的不同用户，用于下载去重与统计。 */
  downloadedByTeacherIds?: string[];
  /** 专辑捐赠时保存专辑名称、来源资源库等信息。 */
  donationAlbum?: DonationAlbumSnapshot;
  /** 分享附言 */
  message?: string;
  status: ShareStatus;
  /** 接受分享后生成的新资源ID */
  acceptedResourceId?: string;
  createdAt: string;
  acceptedAt?: string;
  /** 过期时间（可选） */
  expiresAt?: string;
}

// ============ 平台资源捐赠 ============

/** 可被捐赠到平台资源库的完整资源快照。 */
export type PlatformResourceSnapshot = Question | ExamPaper | Lecture | Courseware | Material;

export interface DonationItem {
  resourceType: ShareableResourceType;
  resourceId: string;
  /** 从专辑发起捐赠时携带专辑 ID。 */
  albumId?: string;
}

export type DonationMergeFieldSource = "source" | "target" | "both";

export interface DonationDecision {
  sourceResourceId: string;
  action: "new" | "same" | "merge";
  targetDonationId?: string;
  fields: {
    stem: DonationMergeFieldSource;
    answer: DonationMergeFieldSource;
    analysis: DonationMergeFieldSource;
    summary: DonationMergeFieldSource;
  };
}

export interface PlatformDonation {
  id: string;
  donorTeacherId: string;
  donorSchoolId: string;
  donorNickname: string;
  resourceType: ShareableResourceType;
  sourceResourceId: string;
  subject: string;
  order: number;
  status: "active" | "merged";
  mergedIntoDonationId?: string;
  snapshot: PlatformResourceSnapshot;
  donationAlbum?: DonationAlbumSnapshot;
  contributorTeacherIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface DonationConflict {
  item: DonationItem;
  similarity: number;
  sourceQuestion: Question;
  targetDonationId: string;
  targetQuestion: Question;
  targetDonorNickname: string;
}

export interface DonationCheckResult {
  alreadyDonated: DonationItem[];
  conflicts: DonationConflict[];
}

export interface PlatformSaveConflict {
  similarity: number;
  sourceQuestion: Question;
  targetResourceId: string;
  targetQuestion: Question;
}

export interface PlatformSaveCheckResult {
  donationId: string;
  resourceType: ShareableResourceType;
  canSave: boolean;
  reason?: string;
  alreadySaved: boolean;
  /** 已另存时对应的个人资源 ID，供批量另存/专辑重建复用。 */
  existingResourceId?: string;
  conflict?: PlatformSaveConflict;
}

export interface PlatformSaveDecision {
  action: "new" | "same" | "merge";
  targetResourceId?: string;
  fields: {
    stem: DonationMergeFieldSource;
    answer: DonationMergeFieldSource;
    analysis: DonationMergeFieldSource;
    summary: DonationMergeFieldSource;
  };
}

export interface PlatformSaveResult {
  resourceType: ShareableResourceType;
  resourceId: string;
  merged: boolean;
  linked?: boolean;
}

export interface PlatformSaveStatus {
  savedDonationIds: string[];
  savedAlbumKeys: string[];
}

export interface PlatformAlbumSaveResult {
  albumKey: string;
  folderId: string;
  resourceIds: string[];
  alreadySaved: boolean;
}

export interface DonorStatus {
  donationCount: number;
  rank: number | null;
  isTopTen: boolean;
}

export type PlatformAttributeOptionType =
  | "grade"
  | "schoolYear"
  | "questionType"
  | "coursewareType"
  | "materialType";

export interface PlatformAttributeOption {
  id: string;
  type: PlatformAttributeOptionType;
  values: string[];
  updatedByTeacherId: string;
  createdAt: string;
  updatedAt: string;
}

// ============ 试卷发布（校际统一考试） ============

/** 试卷发布范围 */
export type ExamPublishTarget = "schoolClass" | "otherSchool";

/** 试卷发布记录 */
export interface ExamPublication {
  id: string;
  examPaperId: string;
  publisherId: string;
  publisherSchoolId: string;
  title: string;
  /** 发布目标类型 */
  targetType: ExamPublishTarget;
  /** 目标班级ID列表（targetType=schoolClass时） */
  targetClassIds: string[];
  /** 直接发布到的学生 ID 列表 */
  targetStudentIds?: string[];
  /** 目标学校ID列表（targetType=otherSchool时） */
  targetSchoolIds: string[];
  /** 是否为正规考试（正规考试支持密码保护和到期日期） */
  isFormalExam: boolean;
  /** 查看密码（正规考试可设置） */
  viewPassword?: string;
  /** 服务端返回值：正式考试是否已设置查看密码。 */
  hasViewPassword?: boolean;
  /** 到期日期（此日期前其他老师无法查看试卷内容和题目） */
  unlockAt?: string;
  /** 关联的题目ID列表（发布时这些题目会被隐藏） */
  questionIds: string[];
  status: "active" | "expired" | "revoked";
  createdAt: string;
  updatedAt: string;
}

// ============ 资源分类（未分类支持） ============

/** 资源可见范围 */
export type ResourceVisibility = "private" | "school" | "platform";

/** 扩展资源基础字段：支持未分类和可见范围 */
export interface ResourceBase {
  /** 是否未分类（未关联任何章节/知识点） */
  uncategorized?: boolean;
  /** 可见范围 */
  visibility?: ResourceVisibility;
}

export type FilterLogic = "or" | "and";
export type QuestionSearchField = "stem" | "analysis" | "summary" | "referenceTranslation" | "remark";

export interface QuestionPageDirectoryNames {
  chapter: Record<string, string>;
  knowledge: Record<string, string>;
  method: Record<string, string>;
}

/** Additional use-mode filters/sort keys, computed from already authorized student analytics. */
export type QuestionDirectoryKind = "chapter" | "knowledge" | "method";
export interface QuestionDirectoryFacet { id: string; count: number; }

export interface QuestionPageCriteria {
  directory?: {
    kind: QuestionDirectoryKind;
    requiredIds: string[];
    preferFewer: boolean;
  };
  answeredOnlyIds?: string[];
  /**
   * 白名单：仅保留这些题目（空数组表示没有任何符合条件的题目）。
   * “兄弟班级做过的题”（#1768）= 所选班级没做过、但同校同年级其它班级做过的题，
   * 由前端算好后传入；与 `answeredOnlyIds` 同时给出时取交集。
   */
  onlyQuestionIds?: string[];
  trainingStatus?: "trained" | "untrained";
  mastery?: { knowledgePointId: string; totalAttempts: number; doneCount?: number; correctRate: number }[];
  weakness?: [string, number][];
}

export interface QuestionFilter {
  subject?: string;
  /** RPC internal: include the owner's questions from other school identities. */
  ownerSubjectSchoolId?: string | null;
  keyword?: string;
  /** 关键词搜索范围；未设置或为空时搜索全部支持字段 */
  searchFields?: QuestionSearchField[];
  chapterIds?: string[];
  chapterLogic?: FilterLogic;
  knowledgePointIds?: string[];
  knowledgeLogic?: FilterLogic;
  thoughtMethodIds?: string[];
  errorReasonIds?: string[];
  methodLogic?: FilterLogic;
  errorReasonLogic?: FilterLogic;
  noChapter?: boolean;
  noKnowledge?: boolean;
  noMethod?: boolean;
  difficulty?: number[];
  recommendation?: number[];
  type?: QuestionType[];
  teacherId?: string;
  schoolId?: string;
  grade?: string;
  schoolYear?: string;
  semester?: ResourceSemester;
  sourceType?: string[];
  category?: string[];
  excludeQuestionIds?: string[];
  /** 按ID列表筛选 */
  ids?: string[];
}

export type LectureSectionType = "chapter" | "knowledge" | "question" | "text";

export interface LectureSection {
  id: string;
  title: string;
  type: LectureSectionType;
  content: string;
  questionId?: string;
  inlineAnswers?: string[];
  children: LectureSection[];
  /** 个性化编号标签（如"例1""变式2"），为空时使用默认序号 */
  customLabel?: string;
  /** 拆解正稿只展示题干，答案、解析和选项仍保留在题库中。 */
  displayMode?: "stem-only";
}

export interface LectureColumnTemplateItem {
  title: string;
  content: string;
}

/** 教师保存的讲义栏目模板，可在不同讲义间复用。 */
export interface LectureColumnTemplate {
  id: string;
  teacherId: string;
  schoolId: string;
  name: string;
  description?: string;
  columns: LectureColumnTemplateItem[];
  createdAt: string;
  updatedAt: string;
}

export type LectureStatus = "draft" | "published";

export interface Lecture extends SubjectReviewState {
  /** 批量标注专用接口提供的题目属性缺失统计。 */
  annotationSummary?: QuestionAnnotationSummary;
  /** 摘要列表中的顶层章节数；完整章节只在详情接口返回。 */
  sectionCount?: number;
  /** 教师创建资源时所属学科；历史记录未设置时归入原任教学科。 */
  subject?: string;
  id: string;
  teacherId: string;
  schoolId: string;
  title: string;
  description?: string;
  chapterIds: string[];
  knowledgePointIds: string[];
  thoughtMethodIds?: string[];
  errorReasonIds?: string[];
  grade: string;
  schoolYear: string;
  semester?: ResourceSemester;
  classIds: string[];
  studentIds: string[];
  /** 不再分配为待做的题目；不影响已有实际作答记录。 */
  excludedPendingQuestionIds?: string[];
  sections: LectureSection[];
  /** 文档拆解生成的有序正文结构，供正稿预览和上课课件生成使用。 */
  contentBlocks?: ExtractedDocumentBlock[];
  version: number;
  status: LectureStatus;
  /** 讲义类型ID */
  typeId?: string;
  /** 上传文档拆解为题目时使用的来源。 */
  questionSourceType?: string;
  /** 上传文档拆解为题目时使用的题类。 */
  questionCategory?: string;
  /** 原稿文件信息（Word/PDF上传的原件） */
  originalFileUrl?: string;
  originalFileName?: string;
  originalFileType?: "word" | "pdf";
  originalFileSize?: number;
  /** 是否为拆解副本（从源文件文档拆解生成，保持原结构） */
  isExtractCopy?: boolean;
  /** 源资源ID（拆解副本关联的源讲义ID） */
  sourceResourceId?: string;
  /** 从平台资源创建副本时记录来源；此类副本不可再次捐赠。 */
  platformSourceDonationIds?: string[];
  /** 从校本资源另存时记录备份来源，用于阻止重复创建副本。 */
  schoolSourceBackupIds?: string[];
  /** 拆解状态：pending=待拆解，extracting=拆解中，done=已拆解 */
  extractStatus?: "pending" | "extracting" | "done";
  /** 版本类型：
   * - origin: 原稿（未拆解的上传文件）
   * - extract: 正稿/解析稿（文档拆解后可编辑的版本）
   * - preview: 预览稿（排版后的版本）
   * - answer-sheet: 答题卡版
   */
  versionType?: "origin" | "extract" | "preview" | "answer-sheet";
  /** 是否有原稿（用于判断是否显示原稿入口） */
  hasOrigin?: boolean;
  /** 是否有预览稿 */
  hasPreview?: boolean;
  /** 是否有答题卡 */
  hasAnswerSheet?: boolean;
  /** 最近一次答题卡下载或打印时间；未撤销时锁定答题卡版面。 */
  answerSheetExportedAt?: string;
  /** 首次扫描该答题卡的时间；撤销扫描前锁定答题卡版面。 */
  answerSheetScannedAt?: string;
  /** 首次制作答题卡的时间。 */
  answerSheetCreatedAt?: string;
  /** 本次制作的答题卡唯一版本；旧数据无版本时使用 v1 二维码。 */
  answerSheetRevisionId?: string;
  /** 题卡库封面，不改变答题卡版式。 */
  answerSheetCoverUrl?: string;
  /** 移入回收站的时间；历史数据无此字段时视为未删除。 */
  deletedAt?: string;
  /** 答题卡发布时间；撤回后清除，独立于资源本身的发布状态。 */
  answerSheetPublishedAt?: string;
  /** 答题卡的版式设置，用于题卡库和后续预览保持一致。 */
  answerSheetSettings?: {
    paperSize: "A4" | "16K" | "A3" | "8K";
    mode: "blank" | "with-questions";
    studentNumberDigits: number;
    studentNumberMode?: "studentNo" | "yantiSchool" | "yantiJoint";
    yantiSchoolCode?: string;
    choiceLayout: "inline" | "concentrated";
    concentratedChoiceDirection?: "horizontal" | "vertical";
    widePaperColumns?: 2 | 3;
    a4Columns?: 1 | 2;
    answerBoxStyle?: "solid" | "dashed";
    stemFontSize?: number;
    questionGapPx?: number;
    questionGapOverrides?: Record<string, number>;
    answerBoxHeights?: Record<string, number>;
    answerBoxWidths?: Record<string, number>;
    answerBoxPositions?: Record<string, { x: number; y: number }>;
    choiceOptionBreaks?: Record<string, Record<number, "new-line" | "same-line">>;
    essayImageLayouts?: Record<string, { x: number; y: number; width: number; wrap?: "left" | "right" | "none"; caption?: string }[]>;
    questionImageLayouts?: Record<string, Record<string, { x: number; y: number; wrap: "left" | "right" | "none"; caption?: string }[]>>;
    inlineBlankLayouts?: Record<string, Record<string, { x: number; y: number; width?: number; height?: number }[]>>;
  };
  /** 排版设置 */
  layoutSettings?: {
    paperSize: "A4" | "8K";
    showSummary: boolean;
    questionSpacing: number;
    knowledgeSpacing: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface LectureFilter {
  keyword?: string;
  chapterIds?: string[];
  chapterLogic?: FilterLogic;
  knowledgePointIds?: string[];
  knowledgeLogic?: FilterLogic;
  thoughtMethodIds?: string[];
  errorReasonIds?: string[];
  methodLogic?: FilterLogic;
  errorReasonLogic?: FilterLogic;
  grade?: string;
  schoolYear?: string;
  semester?: ResourceSemester;
  status?: LectureStatus;
  teacherId?: string;
  schoolId?: string;
  typeId?: string;
}

export interface Basket extends SubjectReviewState {
  /** 教师创建资源时所属学科；历史记录未设置时归入原任教学科。 */
  subject?: string;
  id: string;
  teacherId: string;
  name: string;
  description?: string;
  questionIds: string[];
  /** 素材ID列表 */
  materialIds: string[];
  /** 整班使用对象 */
  classIds?: string[];
  /** 额外指定的学生使用对象 */
  studentIds?: string[];
  /** 是否为默认试题篮 */
  isDefault?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type DocumentFileType = "word" | "pdf" | "markdown";
export type DocumentStatus = "uploaded" | "recognizing" | "recognized" | "confirmed";

export interface DocumentSection {
  id: string;
  title: string;
  content: string;
  level: number;
  children: DocumentSection[];
}

/** Small dashboard payloads deliberately omit potentially large body/section data. */
export interface DashboardLectureSummary {
  total: number;
  weekly: number;
  drafts: Array<Pick<Lecture, "id" | "title" | "updatedAt">>;
  recent: Array<Pick<Lecture, "id" | "title" | "grade" | "schoolYear" | "status" | "updatedAt"> & { sectionCount: number }>;
}

export interface DashboardDocumentSummary {
  weekly: number;
  recognized: Array<Pick<DocumentRecord, "id" | "fileName">>;
}

export interface DashboardSummary {
  questions: { total: number; weekly: number };
  lectures: DashboardLectureSummary;
  baskets: Basket[];
  documents: DashboardDocumentSummary;
  schoolClassCount: number;
  personalClassCount: number;
  corrections: PlatformResourceCorrection[];
}

export interface DashboardPendingTodos {
  coursewares: Array<Pick<LessonCourseware, "id" | "title" | "updatedAt" | "status">>;
  unscannedPapers: Array<Pick<ExamPaper, "id" | "title" | "updatedAt"> & { hasAnswerSheet: boolean }>;
}

export interface DocumentRecord extends SubjectReviewState {
  id: string;
  teacherId: string;
  schoolId: string;
  fileId?: string;
  fileUrl?: string;
  fileName: string;
  fileType: DocumentFileType;
  fileSize: number;
  sections: DocumentSection[];
  sectionCount?: number;
  status: DocumentStatus;
  createdAt: string;
}

export type RecognitionStatus = "pending" | "confirmed" | "rejected";

export interface WebAnnotationStats {
  totalSources: number;
  topChapters: { chapter: string; count: number }[];
  topKnowledgePoints: { point: string; count: number }[];
}

export interface RecognitionResult {
  id: string;
  documentId: string;
  sectionId?: string;
  question: Omit<Question, "id" | "teacherId" | "schoolId" | "createdAt" | "updatedAt">;
  confidence: number;
  webAnnotations: WebAnnotationStats;
  status: RecognitionStatus;
  feedback?: string;
}

export type AnswerScore = "correct" | "partial" | "wrong" | "done";

/** 答题记录来源：manual=手动录入，scanner=扫描仪识别（预留），import=批量导入 */
export type AnswerSource = "manual" | "scanner" | "import";

export interface AnswerRecord {
  id: string;
  studentId: string;
  questionId: string;
  lectureId: string;
  isCorrect: boolean;
  /** 得分情况：全对 / 半对 / 做错（兼容旧数据，未设置时根据 isCorrect 推断） */
  score?: AnswerScore;
  /** 答题记录来源（预留扫描仪等未来扩展） */
  source?: AnswerSource;
  /** 本题实得分及卷面满分（导入的精确分数）。 */
  earnedScore?: number;
  maxScore?: number;
  /** 小题编号到得分的映射。 */
  subScores?: Record<string, number>;
  /** 学生在表格中的作答内容（含选择题选项）。 */
  studentAnswer?: string;
  answeredAt: string;
}

export interface QuestionStudentUsage {
  id: string;
  studentName: string;
  answeredAt: string;
  scoreRate: number | null;
}

// ============ AI 拆解类型 ============

export type DuplicateQuestionFieldChoice = "existing" | "incoming" | "both";

export interface DuplicateQuestionMergeFields {
  stem: Exclude<DuplicateQuestionFieldChoice, "both">;
  answer: DuplicateQuestionFieldChoice;
  analysis: DuplicateQuestionFieldChoice;
  summary: DuplicateQuestionFieldChoice;
}

/** 拆解出的题目项（用于审阅确认） */
export interface ExtractedQuestionItem {
  id: string;
  type: QuestionType;
  listeningAudios?: QuestionAudioReference[];
  categories?: string[];
  stem: string;
  options?: string[];
  answer: string;
  analysis: string;
  summary?: string;
  /** 语文文言文题的参考译文（issue #1773）；历史数据无此字段视为空。 */
  referenceTranslation?: string;
  difficulty: number;
  status: "new" | "duplicate" | "confirmed" | "edited";
  duplicateOf?: Question;
  duplicateAction?: "merge" | "add" | "similar";
  duplicateTargetId?: string;
  duplicateFields?: DuplicateQuestionMergeFields;
  createdQuestion?: Question;
}

/** 拆解出的知识块项（用于审阅确认） */
export interface ExtractedKnowledgeItem {
  id: string;
  title: string;
  content: string;
  inlineAnswers?: string[];
  status: "new" | "duplicate" | "confirmed" | "edited";
  duplicateOf?: Material;
  createdMaterial?: Material;
}

/** AI 拆解结果 */
export interface ExtractResult {
  questions: ExtractedQuestionItem[];
  knowledgeBlocks: ExtractedKnowledgeItem[];
}

// ============ UI 类型 ============

export type ToastType = "success" | "error" | "info" | "warning";

export interface Toast {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
}

export interface ModalConfig {
  open: boolean;
  title?: string;
  description?: string;
}

// ============ 在线资源类型 ============

/** 在线资源类型 */
export type OnlineResourceType = "paper" | "lecture" | "exercise";

/** 在线资源状态 */
export type OnlineResourceStatus = "pending" | "parsing" | "parsed" | "imported" | "failed";

/** 在线试卷/讲义资源（来自网络搜索） */
export interface OnlineResource {
  id: string;
  title: string;
  type: OnlineResourceType;
  source: string;
  sourceUrl: string;
  subject: string;
  grade: string;
  year: string;
  region: string;
  description: string;
  /** 试卷包含的题目数量（解析后） */
  questionCount: number;
  /** 热度（搜索排名/下载量） */
  hotness: number;
  /** 发布时间 */
  publishedAt: string;
  /** 解析状态 */
  status: OnlineResourceStatus;
  /** AI 解析后的题目预览 */
  parsedQuestions?: OnlineParsedQuestion[];
  /** 标签 */
  tags: string[];
}

/** 在线资源解析后的题目 */
export interface OnlineParsedQuestion {
  id: string;
  resourceId: string;
  type: QuestionType;
  stem: string;
  options?: string[];
  answer: string;
  analysis: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  chapterNames: string[];
  knowledgePointNames: string[];
  confidence: number;
  selected: boolean;
}

/** 在线资源搜索参数 */
export interface OnlineResourceSearchParams {
  keyword?: string;
  subject?: string;
  grade?: string;
  year?: string;
  region?: string;
  type?: OnlineResourceType;
}

// ============ 集体备课任务类型 ============

/** 备课任务流程类型 */
export type PrepTaskType =
  | "paper"
  | "lecture"
  | "exercise"
  | "review"
  | "literatureReview"
  | "examAnalysis"
  | "research"
  | "gradeAnalysis";

/** 任务状态 */
export type PrepTaskStatus = "created" | "in_progress" | "completed" | "cancelled";

/** 任务分配状态 */
export type AssignmentStatus = "pending" | "accepted" | "in_progress" | "completed" | "rejected";

/** 集体备课任务成果类型 */
export type PrepSubmissionKind = "document" | "resource" | "images";

/** 可关联的“我的资源”类型 */
export type PrepSubmissionResourceType = "lecture" | "examPaper";

/** 上传成果中的单个文件 */
export interface PrepSubmissionAsset {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  size: number;
}

/** 批注点坐标使用相对预览容器的 0-1 比例。 */
export interface PrepAnnotationPoint {
  x: number;
  y: number;
}

/** 集体备课成果批注笔迹 */
export interface PrepAnnotationStroke {
  id: string;
  targetId: string;
  tool: "pen" | "highlighter";
  color: "black" | "red" | "blue" | "yellow" | "green";
  points: PrepAnnotationPoint[];
  createdBy: string;
  createdAt: string;
}

/** 集体备课直接协作编辑的资源。 */
export interface PrepLinkedResource {
  type: PrepSubmissionResourceType;
  id: string;
  title: string;
}

/** 试卷题目、正文块或讲义栏目旁的文字批注。 */
export interface PrepResourceComment {
  id: string;
  targetId: string;
  content: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/** 从试卷库或讲义库创建协作任务时提交的参数。 */
export interface PrepResourceTaskInput {
  resourceType: PrepSubmissionResourceType;
  resourceId: string;
  collaboratorIds: string[];
  password?: string;
  passwordExpiresAt?: string;
}

/** 已提交的任务成果。资源关联会保存标题、原稿地址和文本快照，避免源资源后续变更影响看板。 */
export interface PrepSubmission {
  id: string;
  kind: PrepSubmissionKind;
  title: string;
  submittedBy: string;
  submittedAt: string;
  updatedAt: string;
  assets: PrepSubmissionAsset[];
  resourceType?: PrepSubmissionResourceType;
  resourceId?: string;
  resourceTitle?: string;
  resourceFileUrl?: string;
  resourceFileName?: string;
  resourcePreviewText?: string;
  annotations: PrepAnnotationStroke[];
}

/** 提交成果时由前端传给服务端的输入。 */
export type PrepSubmissionInput =
  | {
      kind: "document";
      assets: PrepSubmissionAsset[];
    }
  | {
      kind: "images";
      assets: PrepSubmissionAsset[];
    }
  | {
      kind: "resource";
      resourceType: PrepSubmissionResourceType;
      resourceId: string;
    };

/** 备课流程节点 */
export interface PrepWorkflow {
  id: string;
  type: PrepTaskType;
  name: string;
  description?: string;
  order: number;
  status: PrepTaskStatus;
  assigneeIds: string[];
  createdAt: string;
  updatedAt: string;
}

/** 备课任务分配 */
export interface PrepAssignment {
  id: string;
  taskId: string;
  workflowId: string;
  teacherId: string;
  status: AssignmentStatus;
  submission?: PrepSubmission;
  createdAt: string;
  updatedAt: string;
}

/** 备课任务 */
export interface PrepTask {
  id: string;
  schoolId: string;
  subjectGroupId: string;
  prepGroupId?: string;
  title: string;
  description?: string;
  grade: string;
  subject: string;
  workflows: PrepWorkflow[];
  assignments: PrepAssignment[];
  status: PrepTaskStatus;
  createdBy: string;
  /** 由试卷库或讲义库直接发起的协作任务。 */
  linkedResource?: PrepLinkedResource;
  /** 仅用于前端展示，真实密码哈希由 RPC 层过滤。 */
  accessProtected?: boolean;
  passwordExpiresAt?: string;
  resourceComments?: PrepResourceComment[];
  /** 服务端持久化字段；RPC 响应会移除。 */
  viewPasswordHash?: string;
  createdAt: string;
  updatedAt: string;
}

/** 题目引用记录（用于查重和合并） */
export interface QuestionReference {
  id: string;
  questionId: string;
  teacherId: string;
  sourceTaskId?: string;
  sourceType: "personal" | "prep" | "subject";
  usedInStudentIds: string[];
  usageCount: number;
  markedAsUsed: boolean;
}

// ============ 导图库 / 结构板书 ============
export type BoardLineStyle = "solid" | "double" | "dashed";
export type BoardArrow = "none" | "forward" | "reverse" | "both";
export type BoardLineRoute = "straight" | "elbow" | "curve";
export type BoardPort = "top-left" | "top-right" | "bottom-left" | "bottom-right" | "left" | "right";

export interface BoardNode {
  /** 独立于层级连线的可书写节点，仅用于结构板书。 */
  free?: boolean;
  freeScale?: number;
  freeWidth?: number;
  freeHeight?: number;
  /** Local content origin relative to the clipping rectangle (unscaled pixels). */
  freeContentOffsetX?: number;
  freeContentOffsetY?: number;
  freeQuestion?: NonNullable<LessonSlide["questionSnapshot"]>;
  id: string;
  label: string;
  parentId: string | null;
  /** 原知识树节点 ID。总导图以实时知识树为准，禁止更改来源。 */
  sourceKnowledgeId?: string;
  /** 结构板书画布坐标，0—100。 */
  x: number;
  y: number;
  pinned?: boolean;
  hidden?: boolean;
  /** 仅隐藏画布上的节点名称，仍保留节点内容及搜索/编辑能力。 */
  hideLabel?: boolean;
  /** 作为节点标题下方附加说明的安全富文本。 */
  richText?: string;
  imageUrl?: string;
  fontSize?: number;
  /** 隐藏节点边框，连接点仍可使用。 */
  borderVisible?: boolean;
  borderColor?: string;
}

export interface BoardEdge {
  id: string;
  from: string;
  to: string;
  style: BoardLineStyle;
  arrow: BoardArrow;
  route: BoardLineRoute;
  fromPort?: BoardPort;
  toPort?: BoardPort;
  richText?: string;
  fontSize?: number;
}

export interface BoardDocument {
  id: string;
  kind: "master" | "structure";
  teacherId: string;
  schoolId: string;
  subject: string;
  title: string;
  rootNodeId: string;
  /** 关联到教师当前章节课目录的节点 ID（仅结构板书）。 */
  chapterId?: string;
  nodes: BoardNode[];
  edges: BoardEdge[];
  createdAt: string;
  updatedAt: string;
}

// ============ 上课课件 ============

/** 课件页类型 */
export type LessonSlideType = "question" | "knowledge" | "section" | "courseware";

/** 从尚未入库的原始文档直接生成上课页面时使用的有序内容块。 */
export interface LessonDocumentBlock {
  id: string;
  type: "documentTitle" | "documentInfo" | "knowledge" | "groupTitle" | "question";
  title?: string;
  content: string;
  inlineAnswers?: string[];
  questionType?: QuestionType;
  options?: string[];
  answer?: string;
  analysis?: string;
}

/** 课件元素入场动画 */
export type LessonElementAnimation = "none" | "fade" | "rise" | "zoom";

/** 课件元素强调动画 */
export type LessonElementActionAnimation = "none" | "pulse" | "sway" | "spin";

/** 课件元素退场动画 */
export type LessonElementExitAnimation = "none" | "fade" | "shrink" | "drop";

/** 课件内置文本区域。 */
export type LessonSlideTextRegion = "title" | "content" | "stem" | "options";

/** 题目页中可在上课时按需显示的内容区域。 */
export type LessonQuestionContentSection = "stem" | "options" | "answer" | "analysis" | "supplementary";

interface LessonSlideElementBase {
  id: string;
  /** 坐标和尺寸均使用相对课件画布的百分比，便于不同屏幕等比展示。 */
  x: number;
  y: number;
  width: number;
  height: number;
  /** 兼容旧课件的入场动画字段。 */
  animation?: LessonElementAnimation;
  enterAnimation?: LessonElementAnimation;
  actionAnimation?: LessonElementActionAnimation;
  exitAnimation?: LessonElementExitAnimation;
  animationOrder?: number;
  /** 从题目内容抽取出的元素所属区域；手工添加的元素不设置该字段。 */
  questionSection?: LessonQuestionContentSection;
  /** 多题页中图片所属题目的当前顺序；排序时随题目同步更新。 */
  questionIndex?: number;
}

export interface LessonSlideTextElement extends LessonSlideElementBase {
  kind: "text";
  content: string;
  fontSize?: number;
  /** 文本内容超过初始高度时允许文本框随内容向下扩展。 */
  autoHeight?: boolean;
  fontFamily?: string;
  fontWeight?: "normal" | "bold";
  fontStyle?: "normal" | "italic";
  textDecoration?: "none" | "underline" | "line-through";
  color?: string;
  backgroundColor?: string;
  padding?: number;
  textAlign?: "left" | "center" | "right";
  href?: string;
}

export interface LessonSlideImageElement extends LessonSlideElementBase {
  kind: "image";
  src: string;
  alt?: string;
  /** 素材来自资源篮时保留来源，便于后续追溯。 */
  materialId?: string;
}

interface LessonSlideMediaElementBase extends LessonSlideElementBase {
  src: string;
  title?: string;
  /** 素材来自资源篮时保留来源，便于后续追溯。 */
  materialId?: string;
  /** 预约自动播放的本地时刻，格式 HH:mm；为空时仅手动播放。 */
  scheduledPlayAt?: string;
}

export interface LessonSlideAudioElement extends LessonSlideMediaElementBase {
  kind: "audio";
}

export interface LessonSlideVideoElement extends LessonSlideMediaElementBase {
  kind: "video";
}

export type LessonSlideMediaElement = LessonSlideAudioElement | LessonSlideVideoElement;

export interface LessonSlideGeoGebraElement extends LessonSlideElementBase {
  kind: "geogebra";
  src: string;
  title: string;
  coursewareId?: string;
  materialId?: string;
}

/** 上传的 HTML 网页素材。使用沙箱嵌入或按钮在新标签页打开。 */
export interface LessonSlideWebpageElement extends LessonSlideElementBase {
  kind: "webpage";
  src: string;
  title: string;
  materialId?: string;
  displayMode: "embed" | "button";
  backgroundColor?: string;
}

/** 嵌入课件的数学实验素材，content 为 mathLab 快照 JSON。 */
export interface LessonSlideMathLabElement extends LessonSlideElementBase {
  kind: "mathLab";
  content: string;
  title: string;
  materialId?: string;
}

/** 可在课件画布中自由移动、缩放的元素。 */
export type LessonSlideElement = LessonSlideTextElement | LessonSlideImageElement | LessonSlideMediaElement | LessonSlideGeoGebraElement | LessonSlideWebpageElement | LessonSlideMathLabElement;

/** 导入外部课件时尚未分配本地 ID 的自由画布元素。 */
export type PptSlideImportElement =
  | Omit<LessonSlideTextElement, "id">
  | Omit<LessonSlideImageElement, "id">;

export interface LessonSlideQuestionSnapshot {
  stem: string;
  type: QuestionType;
  options?: string[];
  answer: string;
  analysis: string;
  summary?: string;
  board?: string;
  boardImages?: string[];
  links?: QuestionLink[];
  demonstrations?: QuestionDemonstration[];
  explanationVideo?: QuestionVideoReference | null;
}

/** 单题页和多题页共用的逐题画布布局；未设置时保持历史流式排版。 */
export interface LessonSlideQuestionLayout {
  x: number;
  y: number;
  width: number;
}

/** 多题页中的一道有序题目；题目快照独立，编辑其中一题不会影响其他题。 */
export interface LessonSlideQuestionItem {
  questionId?: string;
  snapshot: LessonSlideQuestionSnapshot;
  /** 在设计页拖动题目正文后保存的位置；上课与脱机课件复用同一坐标。 */
  layout?: LessonSlideQuestionLayout;
}

/** 课件页 - 每一页内容 */
export interface LessonSlide {
  id: string;
  type: LessonSlideType;
  title: string;
  /** 不向这些授课班级展示本页。 */
  hiddenClassIds?: string[];
  /** 页面设计背景色；未设置时使用上课端默认背景。 */
  backgroundColor?: string;
  /** 使用自由画布布局时，页面正文完全由 elements 渲染。 */
  freeformLayout?: boolean;
  /** 题目ID（type=question时） */
  questionId?: string;
  /** 题目快照（保存时的题目内容，防止后续题目修改影响课件） */
  questionSnapshot?: LessonSlideQuestionSnapshot;
  /** 多题页的有序题目；未设置时由 questionId/questionSnapshot 兼容生成。 */
  questionItems?: LessonSlideQuestionItem[];
  /** 多页合并来源，便于设计页识别和追溯；不影响旧课件。 */
  mergedFromSlideIds?: string[];
  /** 知识块内容（type=knowledge时） */
  content?: string;
  /** 相关题ID列表 */
  relatedQuestionIds?: string[];
  /** 可提问的学生ID列表 */
  askableStudentIds?: string[];
  /** 备注 */
  note?: string;
  /** 外部课件信息（type=courseware 时） */
  coursewareType?: CoursewareType;
  fileUrl?: string;
  fileName?: string;
  onlineAccessToken?: string;
  editorUrl?: string;
  /** 从 PPT 拆页生成的原始页码（从 1 开始）。 */
  pptSlideNumber?: number;
  /** 该页应交由本机 WPS 打开，而不是在网页中嵌入。 */
  openInWps?: boolean;
  /** 页面上额外添加的文本框、题图等自由布局元素。 */
  elements?: LessonSlideElement[];
  /** 内置标题、正文、题干和选项的展示样式。 */
  textStyles?: Partial<Record<LessonSlideTextRegion, { fontSize?: number }>>;
}

/** 课件来源类型 */
export type LessonSourceType = "examPaper" | "lecture" | "courseware" | "manual";

/** 上课课件在“我的上课”中的生命周期状态。 */
export type LessonCoursewareLifecycleStatus = "active" | "completed" | "trashed";

/** 周课表中的星期，1 表示星期一，7 表示星期日。 */
export type TeacherLessonScheduleDay = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** 周课表的周次范围；工作日使用 all，周末按单双周分别维护。 */
export type TeacherLessonScheduleWeekParity = "all" | "odd" | "even";

/**
 * 周课表时段编码。
 * -2/-1 分别表示早早读、早读，0 表示午间练；
 * 1—8 表示正常课时，9—12 表示晚一至晚四。
 */
export type TeacherLessonSchedulePeriod =
  | -2 | -1 | 0
  | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
  | 9 | 10 | 11 | 12;

/** 教师周课表中的一个上课时段。 */
export interface TeacherLessonScheduleEntry {
  day: TeacherLessonScheduleDay;
  period: TeacherLessonSchedulePeriod;
  /** 工作日固定为 all；周六、周日分别使用 odd/even。旧数据缺失时按工作日 all 兼容。 */
  weekParity?: TeacherLessonScheduleWeekParity;
  classId: string;
}

/** 教师课表中一个时段的起止时间。 */
export interface TeacherLessonScheduleTimeRange {
  period: TeacherLessonSchedulePeriod;
  /** 24 小时制 HH:mm。 */
  startTime: string;
  /** 24 小时制 HH:mm。 */
  endTime: string;
}

/** 教师课表的显示偏好。 */
export interface TeacherLessonScheduleDisplayOptions {
  /** 查看课表时隐藏的时段。 */
  hiddenPeriods: TeacherLessonSchedulePeriod[];
  /** 查看课表时隐藏的列，键格式与课表列定义一致，例如 1:all、6:odd。 */
  hiddenColumns: string[];
  /** 在指定时段之后使用加粗横向分隔线。 */
  boldAfterPeriods: TeacherLessonSchedulePeriod[];
  /** 在指定列之后使用加粗纵向分隔线。 */
  boldAfterColumns: string[];
}

/** 教师个人周课表。 */
export interface TeacherLessonSchedule {
  entries: TeacherLessonScheduleEntry[];
  /** 旧课表可能缺失，读取时会补齐默认作息。 */
  timeRanges?: TeacherLessonScheduleTimeRange[];
  /** 旧课表可能缺失，读取时使用默认显示设置。 */
  displayOptions?: TeacherLessonScheduleDisplayOptions;
  updatedAt?: string;
}

/** 教学计划中的一条按日计划。 */
export interface TeacherTeachingPlanEntry {
  date: string;
  note: string;
  plan: string;
  /** 教师当天记录的教学心得；旧数据可能缺失。 */
  teachingLog?: string;
}

/** 一个学期的教学计划。 */
export interface TeacherTeachingPlanSemester {
  id: string;
  startDate: string;
  endDate: string;
  entries: TeacherTeachingPlanEntry[];
  createdAt: string;
  updatedAt: string;
}

/** 教室一体机连续展示课件达到阈值后生成的实际教学记录。 */
export interface TeacherTeachingActualRecord {
  date: string;
  coursewareId: string;
  coursewareTitle: string;
  classId: string;
  startedAt: string;
  completedAt: string;
}

/** 教师教学计划；current 缺失时服务端会按当前日期生成默认学期范围。 */
export interface TeacherTeachingPlan {
  current?: TeacherTeachingPlanSemester;
  history: TeacherTeachingPlanSemester[];
  actualRecords: TeacherTeachingActualRecord[];
}

/** 上课课件 */
export interface LessonCourseware {
  id: string;
  teacherId: string;
  schoolId: string;
  title: string;
  description?: string;
  chapterIds: string[];
  knowledgePointIds: string[];
  grade: string;
  schoolYear: string;
  semester?: ResourceSemester;
  /** 课件来源 */
  sourceType: LessonSourceType;
  /** 来源资源ID */
  sourceId?: string;
  /** 来源资源标题（冗余） */
  sourceTitle?: string;
  /** 同步保存在课件库中的资源 ID。 */
  libraryCoursewareId?: string;
  /** 课件库 PPT 的导入方式。 */
  coursewareMode?: "editable" | "direct";
  /** 课件页面列表 */
  slides: LessonSlide[];
  /** 按 ID 关联的共享结构板书；展示时读取最新版本。 */
  boardIds?: string[];
  /** 班级ID */
  classIds: string[];
  /** 发布时展示的学科与教师信息 */
  subject?: string;
  teacherName?: string;
  /** 发布状态 */
  status: "draft" | "published";
  /** 列表生命周期；旧数据未设置时按 active 处理。 */
  lifecycleStatus?: LessonCoursewareLifecycleStatus;
  /** 发布时间 */
  publishedAt?: string;
  /** 标记“已上完”的时间。 */
  completedAt?: string | null;
  /** 移入课件回收站的时间。 */
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** 课件筛选条件 */
export interface LessonCoursewareFilter {
  keyword?: string;
  grade?: string;
  schoolYear?: string;
  semester?: ResourceSemester;
  sourceType?: LessonSourceType;
  sourceId?: string;
  chapterIds?: string[];
  knowledgePointIds?: string[];
  status?: "draft" | "published";
  lifecycleStatus?: LessonCoursewareLifecycleStatus;
  classId?: string;
  teacherId?: string;
  schoolId?: string;
}

// ============ 班级作业 ============

/** 班级作业中附带的图片或文档。 */
export interface ClassroomHomeworkAttachment {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  size: number;
}

/** 教师发布到“我要上课”教室屏的作业。 */
export interface ClassroomHomework {
  id: string;
  /** 可选作业名称；历史记录以内容首行展示。 */
  title?: string;
  teacherId: string;
  teacherName: string;
  schoolId: string;
  subject: string;
  /** 作业/考试管理中的归属；历史记录默认归作业。 */
  managementCategory?: "homework" | "exam";
  content: string;
  attachments?: ClassroomHomeworkAttachment[];
  /** 与本次作业合并布置的试卷 ID。 */
  examPaperIds?: string[];
  /** 服务器按班级过滤后的试卷展示信息。 */
  linkedPapers?: { id: string; title: string; originalFileUrl?: string; questions?: Pick<ExamPaperQuestion, "id" | "stem" | "options">[] }[];
  classIds: string[];
  /** 作业展示开始日期，格式为 YYYY-MM-DD。 */
  assignedDate: string;
  /** 作业展示结束日期，格式为 YYYY-MM-DD；旧数据缺省时视为与 assignedDate 相同。 */
  assignedEndDate?: string;
  /** 到达该时间后才会在教室屏显示。 */
  publishAt: string;
  createdAt: string;
  updatedAt: string;
}

/** 已关联完成记录的班级作业试卷参考答案；历史独立扫描件保持兼容。 */
export interface ClassroomHomeworkAnswer {
  id: string;
  title: string;
  /** 试卷与文字作业合并布置时的作业标题。 */
  homeworkTitle?: string;
  subject: string;
  assignedDate: string;
  questions: Array<{
    id: string;
    number: number;
    answer: string;
    /** 题目解析；历史试卷可能没有解析。 */
    analysis?: string;
    /** 题型，用于“只显示选择题答案”筛选；历史试卷可能缺失。 */
    type?: QuestionType;
    /** 是否为选择题；历史试卷没有题型记录时按是否带选项推断。 */
    isChoice?: boolean;
  }>;
}

export interface ClassroomHomeworkFilter {
  schoolId?: string;
  teacherId?: string;
  classId?: string;
  /** 返回展示周期包含该日期的作业。 */
  assignedDate?: string;
  /** 为 true 时仅返回已经到达发布时间的作业。 */
  publishedOnly?: boolean;
}

// ============ 教室通知 ============

/** 教师发布到“我要上课”页面顶部的滚动通知。 */
export interface ClassroomNotice {
  id: string;
  teacherId: string;
  teacherName: string;
  schoolId: string;
  content: string;
  classIds: string[];
  startsAt: string;
  endsAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClassroomNoticeFilter {
  schoolId?: string;
  teacherId?: string;
  classId?: string;
  /** 为 true 时仅返回当前处于起止时间范围内的通知。 */
  activeOnly?: boolean;
}

// ============ 消息中心 ============

export type AppNotificationType = "system" | "admin" | "approval" | "reward" | "mention";

/** 面向单个教师账号的持久化站内消息。 */
export interface AppNotification {
  id: string;
  recipientTeacherId: string;
  type: AppNotificationType;
  title: string;
  content: string;
  actionUrl?: string;
  createdAt: string;
  readAt: string | null;
}

// ============ 帮助与许愿 ============

export type HelpTopicType = "question" | "suggestion" | "wish";
export type HelpReplyType = "follow_up" | "answer";

export interface HelpAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
}

export interface HelpCategory {
  id: string;
  name: string;
  sortOrder: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface HelpReply {
  id: string;
  topicId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  type: HelpReplyType;
  content: string;
  attachments: HelpAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface HelpTopic {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  type: HelpTopicType;
  title: string;
  content: string;
  categoryId: string | null;
  attachments: HelpAttachment[];
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface HelpTopicView extends HelpTopic {
  replies: HelpReply[];
}

export interface HelpChangelogEntry {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface HelpBoardSnapshot {
  topics: HelpTopicView[];
  categories: HelpCategory[];
  canManage: boolean;
  changelog: HelpChangelogEntry[];
  canManageChangelog: boolean;
  changelogShareToken: string | null;
}

// ============ 课后反思 ============

/** 反思关联的资源类型 */
export type ReflectionTargetType = "lessonCourseware" | "examPaper" | "lecture" | "courseware";

/** 课后反思 */
export interface Reflection {
  id: string;
  teacherId: string;
  schoolId: string;
  /** 关联的课件ID */
  lessonCoursewareId: string;
  /** 关联的源资源ID（试卷/讲义/课件） */
  targetId: string;
  /** 关联的源资源类型 */
  targetType: ReflectionTargetType;
  /** 反思内容 */
  content: string;
  /** 课堂效果评分（1-5） */
  rating?: number;
  createdAt: string;
  updatedAt: string;
}

/** 学生互动记录类型 */
export type InteractionType = "chat" | "attitude" | "status";

/** 学生互动记录中的图片附件 */
export interface StudentInteractionAttachment {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  size: number;
}

/** 学生互动记录 */
export interface StudentInteraction {
  id: string;
  teacherId: string;
  schoolId: string;
  studentId: string;
  /** 记录类型 */
  type: InteractionType;
  /** 内容 */
  content: string;
  /** 记录中的图片附件 */
  attachments?: StudentInteractionAttachment[];
  /** 学习态度评分（1-5），type=attitude 时使用 */
  attitude?: number;
  /** 学习状态标签 */
  statusTag?: string;
  /** 是否匿名分享给该学生所在班级的班主任。旧记录默认不分享。 */
  sharedWithHomeroom?: boolean;
  createdAt: string;
}

/** 师生互动页面使用的可见记录；匿名分享不会暴露来源教师 ID。 */
export interface StudentInteractionView extends Omit<StudentInteraction, "teacherId"> {
  teacherId?: string;
  isAnonymous: boolean;
  canDelete: boolean;
}

/** 作业记录页面对知识点的标记状态。 */
export type HomeworkKnowledgeStatus = AnswerScore;

/** 作业记录页面提供的作业态度候选关键词。 */
export const HOMEWORK_ATTITUDE_KEYWORDS = [
  "按时完成",
  "独立完成",
  "书写认真",
  "步骤完整",
  "主动订正",
  "检查仔细",
  "粗心",
  "敷衍",
  "拖欠",
] as const;

export type HomeworkAttitudeKeyword = (typeof HOMEWORK_ATTITUDE_KEYWORDS)[number];

/** 教师针对单个学生保存的作业态度关键词。 */
export interface HomeworkAttitudeRecord {
  id: string;
  teacherId: string;
  schoolId: string;
  studentId: string;
  /** 作业日期；旧记录可能没有该字段。 */
  homeworkDate?: string;
  keywords: HomeworkAttitudeKeyword[];
  /** 教师对本次作业的文字评价。 */
  evaluation?: string;
  createdAt: string;
  updatedAt: string;
}

/** 教师针对单个学生、单个知识点保存的作业完成/正确情况。 */
export interface HomeworkKnowledgeRecord {
  id: string;
  teacherId: string;
  schoolId: string;
  studentId: string;
  knowledgePointId: string;
  status: HomeworkKnowledgeStatus;
  createdAt: string;
  updatedAt: string;
}

/** 作业记录页的教师级固定知识点设置。 */
export interface HomeworkRecordPreference {
  id: string;
  teacherId: string;
  schoolId: string;
  knowledgePointIds: string[];
  updatedAt: string;
}

/** 班级作业展示图片的分组；历史图片缺少 category 时归入优秀作业。 */
export type HomeworkImageCategory = "excellent" | "poor";

export interface HomeworkOverviewImage extends StudentInteractionAttachment {
  category?: HomeworkImageCategory;
  note?: string;
}

/** 教师针对整个班级、某次作业保存的作业概况与点名结果。 */
export interface HomeworkClassOverviewRecord {
  id: string;
  teacherId: string;
  schoolId: string;
  classId: string;
  homeworkDate: string;
  /** 当天整班作业的总体情况；允许仅做点名而不填写概况。 */
  summary: string;
  /** 点名保存时的学生快照，用于后续稳定判断未交作业记录。 */
  studentIds: string[];
  /** 已提交作业的学生。 */
  submittedStudentIds: string[];
  /** 当天请假的学生；请假学生不会被视为未交作业。 */
  absentStudentIds: string[];
  /** 点名时的学生姓名快照，用于历史记录。 */
  studentNames?: Record<string, string>;
  /** 当天按质量分类、附有备注的作业图片。 */
  images?: HomeworkOverviewImage[];
  /** 是否已经保存过本次作业点名。 */
  attendanceTaken: boolean;
  createdAt: string;
  updatedAt: string;
}

/** “师生互动”时间线中由整班作业点名派生出的未交作业记录。 */
export interface StudentMissingHomeworkRecord {
  id: string;
  classOverviewId: string;
  teacherId: string;
  schoolId: string;
  classId: string;
  studentId: string;
  homeworkDate: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
}

// ============ 校本资源备份 ============

/** 校本资源备份类型 */
export type SchoolBackupResourceType =
  | "question"
  | "examPaper"
  | "lecture"
  | "courseware"
  | "material";

/**
 * 校本资源备份记录
 *
 * 当教师将资源（试卷/讲义/课件等）发布或分享给非自己所教班级时，
 * 系统自动在校本资源库中创建一份快照备份。
 * 备份是只读的，仅备课组长（prepLeader）及以上权限可修改其属性（章节/知识点/年级等）。
 */
export interface SchoolResourceBackup {
  id: string;
  /** 学校ID */
  schoolId: string;
  /** 来源学科；历史备份缺省时按发布人第一任教学科兼容。 */
  subject?: string;
  /** 资源类型 */
  resourceType: SchoolBackupResourceType;
  /** 源资源ID（原始资源的 ID） */
  sourceResourceId: string;
  /** 源资源标题/题干 */
  title: string;
  /** 源资源描述 */
  description?: string;
  /** 资源内容快照（题目内容、讲义 sections 序列化、课件文本等） */
  contentSnapshot: string;
  /** 原始提供教师ID */
  fromTeacherId: string;
  /** 触发备份的发布/分享场景描述 */
  backupReason: string;
  /** 发布到的班级ID列表（用于追溯） */
  targetClassIds: string[];
  /** 发布到的学生ID列表（用于追溯） */
  targetStudentIds?: string[];
  /** 关联的章节ID */
  chapterIds: string[];
  /** 关联的知识点ID */
  knowledgePointIds: string[];
  /** 年级 */
  grade?: string;
  /** 学年 */
  schoolYear?: string;
  /** 学期 */
  semester?: ResourceSemester;
  /** 元数据（题型/总分/时长等） */
  meta: Record<string, string>;
  /** 题目查重哈希（仅题目备份使用） */
  duplicateHash?: string;
  /** 备份时间 */
  createdAt: string;
  /** 最后更新时间（备课组长修改属性时更新） */
  updatedAt: string;
}

/** 打印时稳定的流程键与实际分栏；旧快照无此字段。 */
export interface AnswerSheetLayoutSnapshot {
  version: 1;
  /** 物理打印模板；缺失表示 #1853 的 v2，不能与流程结构 version 混用。 */
  templateVersion?: 2 | 3 | 4 | 5;
  flowKeys: string[];
  columnKeys: string[][];
  /** 每张物理纸包含的栏数；与识别坐标 page 一致，不把横向栏当作独立纸页。 */
  sheetColumnCounts?: number[];
}

export type AnswerSheetSnapshotReason = "download" | "scan";

/** 固化后的答题卡版面：已下载或已扫描的答题卡按快照识别，不再跟随文档编辑。 */
export interface AnswerSheetSnapshotQuestion {
  id: string;
  questionId?: string;
  projectId?: string;
  label?: string;
  type: QuestionType;
  stem: string;
  options?: string[];
  score?: number;
  answer?: string;
}

export interface AnswerSheetSnapshot {
  id: string;
  schoolId: string;
  teacherId: string;
  documentType: "paper" | "lecture";
  documentId: string;
  /** 绑定二维码的版本号；旧数据无版本时为空。 */
  revisionId?: string;
  /** 固化原因：下载/打印或首次扫描。 */
  reason: AnswerSheetSnapshotReason;
  frozenAt: string;
  /** 固化时的标题，用于历史答题卡归档显示。 */
  title: string;
  grade: string;
  schoolYear: string;
  /** 固化时的版面设置。 */
  settings?: ExamPaper["answerSheetSettings"];
  /** 固化时的题目顺序与结构。 */
  questions: AnswerSheetSnapshotQuestion[];
  /** 讲义答题卡的栏目（项目）结构。 */
  projects?: ExamPaperProject[];
  sourceLayoutMode?: "grouped" | "flat";
  questionTypeLabels?: Record<string, string>;
  questionTypeOrder?: string[];
  totalScore?: number;
  /** 撤销下载/撤销扫描的时间；撤销后该版本不再锁定版面，但历史扫描件仍按此快照识别。 */
  revokedAt?: string;
  /** 下载/打印时从实际页面采集的识别坐标；旧快照为空，保持人工框选流程。 */
  recognition?: import("./scanner.js").AnswerSheetScanStructure;
  /** 实际打印分栏；旧快照可空，不伪造历史坐标或重排规则。 */
  layout?: AnswerSheetLayoutSnapshot;
}

// ============ 工作台待办状态 ============
export type DashboardTodoType = "correction" | "document" | "courseware" | "scan" | "lecture" | "manual";
export type DashboardTodoStatus = "completed" | "cancelled";

export interface ManualDashboardTodoInput {
  title: string;
  detail: string;
  dueDate?: string;
}

export interface DashboardTodoInput {
  type: DashboardTodoType;
  resourceId: string;
  title: string;
  detail: string;
  href: string;
  status: DashboardTodoStatus;
  dueDate?: string;
}

export interface DashboardTodoRecord extends Omit<DashboardTodoInput, "status"> {
  status: DashboardTodoStatus | "pending";
  id: string;
  teacherId: string;
  updatedAt: string;
}
