import type {
  ClassroomHomework,
  ClassroomHomeworkAttachment,
  ClassroomHomeworkFilter,
  ExamPaper,
  TeacherAffiliation,
} from "../../src/types/index.js";
import { delay, genId, maybeThrowError } from "../domain-shared.js";
import { db } from "../runtime-db.js";
import { activeRecords } from "./resource-recycle-bin.js";
import { classroomHomeworkAnswers } from "./classroomHomeworkAnswers.js";
import { homeworkPlainText, validateHomeworkContent } from "../../src/lib/homework-rich-text.js";

export function attachHomeworkPapers(homework: ClassroomHomework, papers: ExamPaper[], classId?: string): ClassroomHomework {
  if (!homework.examPaperIds?.length) return homework;
  const linkedPapers = homework.examPaperIds.flatMap((id) => {
    const paper = papers.find((entry) => entry.id === id);
    if (!paper || paper.schoolId !== homework.schoolId
      || (classId && !paper.classIds?.includes(classId))) return [];
    return [{ id: paper.id, title: paper.title, originalFileUrl: paper.originalFileUrl,
      ...(classId && paper.questions?.length ? { questions: paper.questions.map(({ id, stem, options }) => ({ id, stem, options })) } : {}) }];
  });
  return { ...homework, ...(classId ? { examPaperIds: linkedPapers.map((paper) => paper.id) } : {}), linkedPapers };
}

export interface ClassroomHomeworkInput {
  managementCategory?: "homework" | "exam";
  title?: string;
  content: string;
  attachments?: ClassroomHomeworkAttachment[];
  examPaperIds?: string[];
  classIds: string[];
  assignedDate: string;
  assignedEndDate?: string;
  publishAt: string;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const FILE_URL_PATTERN = /^\/api\/files\/([A-Za-z0-9-]+)$/;
const MAX_ATTACHMENTS = 8;

function normalizeAttachments(
  attachments: ClassroomHomeworkAttachment[] | undefined,
): ClassroomHomeworkAttachment[] {
  if (!attachments) return [];
  if (!Array.isArray(attachments)) throw new Error("作业附件格式不正确");
  if (attachments.length > MAX_ATTACHMENTS) throw new Error(`作业附件不能超过 ${MAX_ATTACHMENTS} 个`);

  const ids = new Set<string>();
  return attachments.map((attachment) => {
    const id = String(attachment.id || "").trim();
    const name = String(attachment.name || "").trim().slice(0, 200);
    const url = String(attachment.url || "").trim();
    const mimeType = String(attachment.mimeType || "application/octet-stream").trim().slice(0, 120);
    const size = Number(attachment.size);
    const match = url.match(FILE_URL_PATTERN);
    if (!id || !name || !match || match[1] !== id) throw new Error("作业附件信息不完整");
    if (ids.has(id)) throw new Error("作业附件不能重复");
    if (!Number.isFinite(size) || size < 0) throw new Error("作业附件大小不正确");
    ids.add(id);
    return { id, name, url, mimeType, size };
  });
}

function currentAffiliation(teacher: {
  affiliations?: TeacherAffiliation[];
  currentAffiliationId?: string | null;
}): TeacherAffiliation | undefined {
  return teacher.affiliations?.find((item) => item.id === teacher.currentAffiliationId)
    || teacher.affiliations?.find((item) => item.isCurrent);
}

function allowedClassIds(teacher: {
  teachingClassIds?: string[];
  homeroomClassIds?: string[];
  affiliations?: TeacherAffiliation[];
  currentAffiliationId?: string | null;
}): Set<string> {
  const affiliation = currentAffiliation(teacher);
  return new Set([
    ...(affiliation?.teachingClassIds || teacher.teachingClassIds || []),
    ...(affiliation?.homeroomClassIds || teacher.homeroomClassIds || []),
  ]);
}

function assignedEndDate(item: Pick<ClassroomHomework, "assignedDate" | "assignedEndDate">): string {
  return item.assignedEndDate || item.assignedDate;
}

function matchesFilter(item: ClassroomHomework, filter: ClassroomHomeworkFilter): boolean {
  if (filter.schoolId && item.schoolId !== filter.schoolId) return false;
  if (filter.teacherId && item.teacherId !== filter.teacherId) return false;
  if (filter.classId && !item.classIds.includes(filter.classId)) return false;
  if (filter.assignedDate
    && (item.assignedDate > filter.assignedDate || assignedEndDate(item) < filter.assignedDate)) return false;
  if (filter.publishedOnly && new Date(item.publishAt).getTime() > Date.now()) return false;
  return true;
}

function normalizePaperIds(paperIds: string[] | undefined): string[] {
  if (paperIds === undefined) return [];
  if (!Array.isArray(paperIds) || paperIds.some((id) => typeof id !== "string" || !id.trim())) {
    throw new Error("所选试卷格式不正确");
  }
  return [...new Set(paperIds)];
}

function validatePapers(paperIds: string[], schoolId: string): void {
  const papers = activeRecords<ExamPaper>("examPapers");
  for (const id of paperIds) {
    const paper = papers.find((item) => item.id === id);
    if (!paper || paper.schoolId !== schoolId) {
      throw new Error("所选试卷不存在或不属于当前学校");
    }
  }
}

function addPaperUsageClasses(paperIds: string[], classIds: string[]): void {
  if (paperIds.length === 0) return;
  const selectedIds = new Set(paperIds);
  const now = new Date().toISOString();
  db.update("examPapers", (papers: ExamPaper[]) => papers.map((paper) => {
    if (!selectedIds.has(paper.id)) return paper;
    const current = paper.classIds || [];
    const added = classIds.filter((id) => !current.includes(id));
    return added.length > 0
      ? { ...paper, classIds: [...current, ...added], updatedAt: now }
      : paper;
  }));
}

function validateInput(input: ClassroomHomeworkInput, paperIds: string[]): ClassroomHomeworkAttachment[] {
  if (input.title !== undefined && (typeof input.title !== "string" || input.title.trim().length > 120)) {
    throw new Error("作业名称不能超过 120 字");
  }
  if (input.managementCategory && input.managementCategory !== "homework" && input.managementCategory !== "exam") {
    throw new Error("作业分类不正确");
  }
  const attachments = normalizeAttachments(input.attachments);
  const safeContent = validateHomeworkContent(input.content);
  if (!homeworkPlainText(safeContent).trim() && attachments.length === 0 && paperIds.length === 0) {
    throw new Error("请输入作业内容、添加附件或选择试卷");
  }
  if (input.classIds.length === 0) throw new Error("请选择至少一个发布班级");
  if (!DATE_PATTERN.test(input.assignedDate)) throw new Error("作业日期格式不正确");
  const endDate = input.assignedEndDate || input.assignedDate;
  if (!DATE_PATTERN.test(endDate)) throw new Error("作业结束日期格式不正确");
  if (endDate < input.assignedDate) throw new Error("作业结束日期不能早于开始日期");
  const publishAt = new Date(input.publishAt);
  if (Number.isNaN(publishAt.getTime())) throw new Error("发布时间格式不正确");
  return attachments;
}

export const classroomHomeworkService = {
  async listHomeworkAnswers(schoolId: string, classId: string) {
    return classroomHomeworkAnswers(schoolId, classId);
  },

  async listHomeworks(filter: ClassroomHomeworkFilter = {}): Promise<ClassroomHomework[]> {
    await delay(150);
    const papers = activeRecords<ExamPaper>("examPapers");
    return db
      .read("classroomHomeworks")
      .filter((item: ClassroomHomework) => matchesFilter(item, filter))
      .map((item: ClassroomHomework) => attachHomeworkPapers(item, papers, filter.classId))
      .sort((a: ClassroomHomework, b: ClassroomHomework) => {
        const dateDiff = b.assignedDate.localeCompare(a.assignedDate);
        if (dateDiff !== 0) return dateDiff;
        return new Date(b.publishAt).getTime() - new Date(a.publishAt).getTime();
      });
  },

  async createHomework(
    teacherId: string,
    schoolId: string,
    input: ClassroomHomeworkInput,
  ): Promise<ClassroomHomework> {
    await delay(200);
    maybeThrowError();
    const paperIds = normalizePaperIds(input.examPaperIds);
    const attachments = validateInput(input, paperIds);

    const teacher = db.read("teachers").find((item: { id: string }) => item.id === teacherId);
    if (!teacher || teacher.schoolId !== schoolId) throw new Error("教师或学校信息不存在");

    const uniqueClassIds = [...new Set(input.classIds)];
    const schoolClasses = db.read("schoolClasses") as Array<{
      id: string;
      schoolId: string;
      status?: "active" | "graduated";
    }>;
    const validSchoolClassIds = new Set(
      schoolClasses
        .filter((item) => item.schoolId === schoolId && item.status !== "graduated")
        .map((item) => item.id),
    );
    if (uniqueClassIds.some((classId) => !validSchoolClassIds.has(classId))) {
      throw new Error("发布班级不存在或已毕业");
    }

    const teacherClassIds = allowedClassIds(teacher);
    if (teacherClassIds.size > 0 && uniqueClassIds.some((classId) => !teacherClassIds.has(classId))) {
      throw new Error("只能向自己的任教班级发布作业");
    }

    validatePapers(paperIds, schoolId);
    const affiliation = currentAffiliation(teacher);
    const now = new Date().toISOString();
    const homework: ClassroomHomework = {
      id: genId("homework"),
      teacherId,
      teacherName: teacher.name,
      schoolId,
      subject: affiliation?.subject || teacher.subject || "其他学科",
      managementCategory: input.managementCategory || "homework",
      title: input.title?.trim() || undefined,
      content: validateHomeworkContent(input.content),
      attachments,
      examPaperIds: paperIds,
      classIds: uniqueClassIds,
      assignedDate: input.assignedDate,
      assignedEndDate: input.assignedEndDate || input.assignedDate,
      publishAt: new Date(input.publishAt).toISOString(),
      createdAt: now,
      updatedAt: now,
    };

    db.update("classroomHomeworks", (items: ClassroomHomework[]) => [homework, ...items]);
    addPaperUsageClasses(paperIds, uniqueClassIds);
    return homework;
  },

  async updateHomework(
    id: string,
    teacherId: string,
    schoolId: string,
    input: ClassroomHomeworkInput,
  ): Promise<ClassroomHomework> {
    await delay(200);
    maybeThrowError();
    const existing = db.read("classroomHomeworks")
      .find((item: ClassroomHomework) => item.id === id) as ClassroomHomework | undefined;
    if (!existing) throw new Error("作业不存在");
    const paperIds = normalizePaperIds(input.examPaperIds ?? existing.examPaperIds);
    const attachments = validateInput(input, paperIds);
    if (existing.teacherId !== teacherId || existing.schoolId !== schoolId) {
      throw new Error("无权修改该作业");
    }

    const teacher = db.read("teachers").find((item: { id: string }) => item.id === teacherId);
    if (!teacher || teacher.schoolId !== schoolId) throw new Error("教师或学校信息不存在");

    const uniqueClassIds = [...new Set(input.classIds)];
    const schoolClasses = db.read("schoolClasses") as Array<{
      id: string;
      schoolId: string;
      status?: "active" | "graduated";
    }>;
    const validSchoolClassIds = new Set(
      schoolClasses
        .filter((item) => item.schoolId === schoolId && item.status !== "graduated")
        .map((item) => item.id),
    );
    if (uniqueClassIds.some((classId) => !validSchoolClassIds.has(classId))) {
      throw new Error("发布班级不存在或已毕业");
    }
    const teacherClassIds = allowedClassIds(teacher);
    if (teacherClassIds.size > 0 && uniqueClassIds.some((classId) => !teacherClassIds.has(classId))) {
      throw new Error("只能向自己的任教班级发布作业");
    }

    validatePapers(paperIds, schoolId);
    const affiliation = currentAffiliation(teacher);
    const updated: ClassroomHomework = {
      ...existing,
      subject: affiliation?.subject || teacher.subject || "其他学科",
      managementCategory: input.managementCategory || existing.managementCategory || "homework",
      title: input.title?.trim() || undefined,
      content: validateHomeworkContent(input.content),
      attachments,
      examPaperIds: paperIds,
      classIds: uniqueClassIds,
      assignedDate: input.assignedDate,
      assignedEndDate: input.assignedEndDate || input.assignedDate,
      publishAt: new Date(input.publishAt).toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.update("classroomHomeworks", (items: ClassroomHomework[]) => items.map((item) => (
      item.id === id ? updated : item
    )));
    addPaperUsageClasses(paperIds, uniqueClassIds);
    return updated;
  },

  async deleteHomework(id: string): Promise<void> {
    await delay(150);
    maybeThrowError();
    const exists = db.read("classroomHomeworks").some((item: ClassroomHomework) => item.id === id);
    if (!exists) throw new Error("作业不存在");
    db.update("classroomHomeworks", (items: ClassroomHomework[]) => items.filter((item) => item.id !== id));
  },
};
