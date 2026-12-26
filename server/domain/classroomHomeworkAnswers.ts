import { homeworkPlainText } from "../../src/lib/homework-rich-text.js";
import {
  inferChoiceFromOptions,
  isChoiceAnswerType,
} from "../../src/lib/homework-answer-questions.js";
import type {
  AnswerRecord,
  ClassroomHomework,
  ClassroomHomeworkAnswer,
  ExamPaper,
  HomeworkAttitudeRecord,
  HomeworkClassOverviewRecord,
  Student,
  Teacher,
} from "../../src/types/index.js";
import { db } from "../runtime-db.js";
import { activeRecords } from "./resource-recycle-bin.js";

interface ScannedPaper {
  schoolId: string;
  sheetType: string;
  sheetId: string;
  createdAt: string;
  reviewedAt?: string | null;
  studentId?: string | null;
}

interface HomeworkAssignment {
  date: string;
  endDate: string;
  teacherId: string;
  homeworkTitle: string;
  published: boolean;
}

export function classroomHomeworkAnswers(schoolId: string, classId: string): ClassroomHomeworkAnswer[] {
  const classExists = (db.read("schoolClasses") as Array<{ id: string; schoolId: string }>)
    .some((item) => item.id === classId && item.schoolId === schoolId);
  if (!classExists) return [];

  // Only actual corrections release answers; merely recording attendance does not.
  const correctedDays = new Set(
    ((db.read("homeworkClassOverviewRecords") || []) as HomeworkClassOverviewRecord[])
      .filter((item) => item.schoolId === schoolId && item.classId === classId
        && (Boolean(item.summary?.trim()) || Boolean(item.images?.length)))
      .map((item) => `${item.teacherId}: ${item.homeworkDate}`),
  );

  const classStudentIds = new Set(
    ((db.read("students") || []) as Student[])
      .filter((student) => student.schoolId === schoolId && student.classId === classId)
      .map((student) => student.id),
  );
  for (const record of ((db.read("homeworkAttitudeRecords") || []) as HomeworkAttitudeRecord[])) {
    if (record.schoolId === schoolId && classStudentIds.has(record.studentId)
      && (record.keywords?.length || record.evaluation?.trim())) {
      const date = record.homeworkDate || record.createdAt?.slice(0, 10);
      if (date) correctedDays.add(`${record.teacherId}: ${date}`);
    }
  }

  const reviewedScans = ((db.read("scannerPages") || []) as ScannedPaper[])
    .filter((scan) => scan.schoolId === schoolId && scan.sheetType === "paper" && !!scan.reviewedAt);

  // A linked paper uses the published classroom assignment's teacher and date,
  // even if the source paper belongs to another teacher or has a stale date.
  const linkedAssignments = new Map<string, HomeworkAssignment[]>();
  for (const homework of ((db.read("classroomHomeworks") || []) as ClassroomHomework[])) {
    if (homework.schoolId !== schoolId || homework.managementCategory === "exam"
      || !homework.classIds?.includes(classId) || !homework.examPaperIds?.length) continue;
    for (const paperId of homework.examPaperIds) {
      const assignments = linkedAssignments.get(paperId) || [];
      assignments.push({
        date: homework.assignedDate,
        endDate: homework.assignedEndDate || homework.assignedDate,
        teacherId: homework.teacherId,
        published: new Date(homework.publishAt).getTime() <= Date.now(),
        homeworkTitle: homework.title?.trim() || homeworkPlainText(homework.content || "").trim().split("\n")[0]?.slice(0, 80) || "",
      });
      linkedAssignments.set(paperId, assignments);
    }
  }

  // 试卷只要录入过本班学生的使用记录（学生答题情况 / 上传使用数据 / 课堂作答），
  // 同样视为已经批改过，可以查看参考答案；其他班级的作答记录不会解锁本班答案。
  const answerRecords = (db.read("answerRecords") || []) as AnswerRecord[];
  const singleClassPaperIds = new Set(
    activeRecords<ExamPaper>("examPapers")
      .filter((paper) => paper.classIds?.length === 1 && paper.classIds[0] === classId)
      .map((paper) => paper.id),
  );
  const usedPaperIds = new Set<string>();
  const usedPaperDates = new Map<string, string[]>();
  for (const record of answerRecords) {
    if (!record?.lectureId) continue;
    if (!classStudentIds.has(record.studentId) && !singleClassPaperIds.has(record.lectureId)) continue;
    usedPaperIds.add(record.lectureId);
    const date = String(record.answeredAt || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    usedPaperDates.set(record.lectureId, [...(usedPaperDates.get(record.lectureId) || []), date]);
  }

  const teachers = new Map(
    (db.read("teachers") as Teacher[]).map((teacher) => [teacher.id, teacher.subject]),
  );
  return activeRecords<ExamPaper>("examPapers")
    .flatMap((paper): ClassroomHomeworkAnswer[] => {
      if (paper.schoolId !== schoolId || paper.managementCategory === "exam"
        || paper.isExtractCopy || !(paper.classIds || []).includes(classId)
        || !paper.questions?.some((question) => question.answer?.trim())) return [];

      const assignments = linkedAssignments.get(paper.id);
      const usageDates = usedPaperDates.get(paper.id) || [];
      const latestUsageDate = usageDates.length ? [...usageDates].sort().at(-1) : undefined;
      let eligible: Array<{ date: string; homeworkTitle: string }>;
      if (assignments?.length) {
        // Linked papers cannot be unlocked by scans or unrelated records,
        // but their own recorded usage does release the answers.
        const corrected = assignments.filter((item) =>
          item.published && !!item.date && [...correctedDays].some((key) => {
            const prefix = `${item.teacherId}: `;
            const date = key.slice(prefix.length);
            return key.startsWith(prefix) && date >= item.date && date <= item.endDate;
          }));
        const used = assignments.filter((item) => item.published && !!item.date
          && usageDates.some((date) => date >= item.date && date <= item.endDate));
        eligible = [...corrected, ...used];
      } else {
        const reviewed = reviewedScans.find((scan) => scan.sheetId === paper.id
          && (scan.studentId ? classStudentIds.has(scan.studentId)
            : paper.classIds?.length === 1 && paper.classIds[0] === classId));
        const corrected = !!paper.assignedDate && correctedDays.has(`${paper.teacherId}: ${paper.assignedDate}`);
        const date = paper.assignedDate || reviewed?.createdAt.slice(0, 10) || latestUsageDate;
        eligible = (date && (corrected || !!reviewed || usedPaperIds.has(paper.id)))
          ? [{ date, homeworkTitle: "" }] : [];
      }

      const seenDates = new Set<string>();
      return eligible.flatMap((item) => {
        if (seenDates.has(item.date)) return [];
        seenDates.add(item.date);
        return [{
          id: `${paper.id}:${item.date}`,
          title: paper.title,
          homeworkTitle: item.homeworkTitle || undefined,
          subject: paper.subject?.trim() || teachers.get(paper.teacherId) || "其他学科",
          assignedDate: item.date,
          questions: paper.questions.map((question, index) => ({
            id: question.id,
            number: index + 1,
            answer: question.answer?.trim() || "",
            // 解析与题型随答案一起返回；解锁条件与答案完全一致，不额外放宽权限。
            analysis: question.analysis?.trim() || "",
            type: question.type || "",
            // 历史试卷可能没有题型记录，此时带选项的题目按选择题处理。
            isChoice: isChoiceAnswerType(question.type) || inferChoiceFromOptions(question.options),
          })),
        }];
      });
    })
    .sort((a, b) => b.assignedDate.localeCompare(a.assignedDate)
      || a.title.localeCompare(b.title, "zh-CN") || a.id.localeCompare(b.id));
}
