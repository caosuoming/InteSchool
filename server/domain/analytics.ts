import type {
  AnswerRecord,
  AnswerScore,
  AnswerSource,
  ExamPaper,
  HomeworkKnowledgeRecord,
  KnowledgePoint,
  Lecture,
  LectureSection,
  PersonalClass,
  Question,
  QuestionStudentUsage,
  SchoolClass,
  Student,
  Teacher,
  TreeNode,
} from "../../src/types/index.js";
import type { TeacherRecord } from "../types.js";
import { db, computeDuplicateHash } from "../runtime-db.js";
import { delay, genId } from "../domain-shared.js";
import { publishAnswerSheetsForUsage } from "./document-resource-lock.js";
import { annotateTreeWithQuestionCounts } from "./tree-counts.js";
import { recordClassroomQuestionProgress, type ClassroomQuestionProgressInput } from "./classroomQuestionProgress.js";
import { similarTrainingExclusions } from "./similarQuestion.js";
import { sameQuestionIds, sameQuestionKey } from "./sameQuestion.js";
import { activeRecords } from "./resource-recycle-bin.js";

/** 知识点掌握情况统计项 */
export interface KnowledgeMastery {
  knowledgePointId: string;
  knowledgePointName: string;
  knowledgePointPath: string[];
  totalAttempts: number;
  correctCount: number;
  partialCount: number;
  wrongCount: number;
  /** 仅确认“已做”、尚未录入对错的次数。 */
  doneCount: number;
  correctRate: number;
  masteryLevel: "mastered" | "basic" | "weak" | "untrained";
}

/** 学生做题记录（含题目信息） */
export interface StudentAnswerDetail {
  record: AnswerRecord;
  question: Question | null;
  lectureTitle?: string;
}

export interface SchoolQuestionStat {
  questionId: string;
  scoreRate: number | null;
  studentCount: number;
}

/** 根据 isCorrect 推断 score（兼容旧数据） */
export function inferScore(record: AnswerRecord): AnswerScore {
  if (record.score) return record.score;
  return record.isCorrect ? "correct" : "wrong";
}

export interface DateRange {
  start?: string;
  end?: string;
}

function filterByDateRange(records: AnswerRecord[], range?: DateRange): AnswerRecord[] {
  if (!range || (!range.start && !range.end)) return records;
  return records.filter((r) => {
    const t = new Date(r.answeredAt).getTime();
    if (range.start && t < new Date(range.start).getTime()) return false;
    if (range.end && t > new Date(range.end).getTime()) return false;
    return true;
  });
}

export interface PendingQuestionAssignment {
  studentId: string;
  questionId: string;
}

function collectLectureQuestionIds(sections: LectureSection[], ids = new Set<string>()): Set<string> {
  for (const section of sections) {
    if (section.questionId) ids.add(section.questionId);
    if (section.children?.length) collectLectureQuestionIds(section.children, ids);
  }
  return ids;
}

function collectDocumentQuestionIds(document: Lecture | ExamPaper): Set<string> {
  const contentBlocks = document.contentBlocks || [];
  if ("questions" in document) {
    const linkedQuestionIds = new Map(
      contentBlocks
        .filter((block) => block.type === "question" && block.examPaperQuestionId && block.questionId)
        .map((block) => [block.examPaperQuestionId!, block.questionId!]),
    );
    const ids = new Set(document.questions
      .map((question) => question.questionId || linkedQuestionIds.get(question.id) || `exam-item:${document.id}:${question.id}`));
    if (ids.size) return ids;
  } else {
    const ids = collectLectureQuestionIds(document.sections || []);
    if (ids.size) return ids;
  }
  return new Set(contentBlocks
    .filter((block) => block.type === "question" && block.questionId)
    .map((block) => block.questionId!));
}

function selectedAudienceStudentIds(
  classIds: string[] | undefined,
  directStudentIds: string[] | undefined,
  students: Student[],
  personalClassIdsByStudent: Map<string, Set<string>>,
): string[] {
  const audienceClassIds = new Set(classIds || []);
  const directIds = new Set(directStudentIds || []);
  return students
    .filter((student) => {
      if (directIds.has(student.id)) return true;
      if (student.classId && audienceClassIds.has(student.classId)) return true;
      const personalClassIds = personalClassIdsByStudent.get(student.id);
      return personalClassIds ? Array.from(personalClassIds).some((id) => audienceClassIds.has(id)) : false;
    })
    .map((student) => student.id);
}

export const analyticsService = {
  async recordClassroomQuestionProgress(input: ClassroomQuestionProgressInput, teacher: Teacher): Promise<AnswerRecord[]> {
    const courseware = db.read("lessonCoursewares").find((item) => item.id === input?.coursewareId);
    if (courseware && teacher?.id === courseware.teacherId && ((db.read("personalClasses") || []) as PersonalClass[]).some(
      (item) => item.id === input.classId && item.teacherId === teacher.id,
    )) return recordClassroomQuestionProgress(input, courseware.schoolId, teacher.id);
    if (!teacher?.schoolId || courseware?.schoolId !== teacher.schoolId) throw new Error("无权访问该学校课件");
    const currentAffiliation = teacher.affiliations?.find((item) => item.id === teacher.currentAffiliationId);
    const assignedClasses = new Set([
      ...(currentAffiliation?.teachingClassIds || teacher.teachingClassIds || []),
      ...(currentAffiliation?.homeroomClassIds || teacher.homeroomClassIds || []),
    ]);
    if (courseware.teacherId !== teacher.id && !assignedClasses.has(input.classId)) {
      throw new Error("无权记录该班级的课堂答题情况");
    }
    return recordClassroomQuestionProgress(input, teacher.schoolId);
  },
  async listAnswerRecordsByQuestion(questionId: string, range?: DateRange): Promise<AnswerRecord[]> {
    await delay(200);
    const records = db.read("answerRecords").filter((a) => a.questionId === questionId);
    return filterByDateRange(records, range);
  },

  async listQuestionStudentUsage(questionId: string, teacher: TeacherRecord): Promise<QuestionStudentUsage[]> {
    const questions = db.read("questions") as Question[];
    const question = questions.find((item) => item.id === questionId);
    if (!question || (question.teacherId !== teacher.id && !question.isShared)) throw new Error("无权访问该资源");

    const ids = sameQuestionIds([questionId], questions);
    const personalStudentIds = new Set((db.read("personalClasses") || [])
      .filter((item) => item.teacherId === teacher.id).flatMap((item) => item.studentIds));
    const ownDocumentIds = new Set([
      ...activeRecords<Lecture>("lectures"), ...activeRecords<ExamPaper>("examPapers"),
    ].filter((item) => item.teacherId === teacher.id).map((item) => item.id));
    const students = new Map<string, Student>(((db.read("students") || []) as Student[]).map((student) => [student.id, student]));
    return (db.read("answerRecords") || []).flatMap((record) => {
      if (!ids.has(record.questionId)) return [];
      const student = students.get(record.studentId);
      if (!student || !(
        (teacher.schoolId && student.schoolId === teacher.schoolId)
        || personalStudentIds.has(student.id)
        || ownDocumentIds.has(record.lectureId)
      )) return [];
      const score = inferScore(record);
      const scoreRate = record.earnedScore !== undefined && record.maxScore !== undefined && record.maxScore > 0
        ? record.earnedScore / record.maxScore
        : score === "done" ? null : score === "correct" ? 1 : score === "partial" ? 0.5 : 0;
      return [{ id: record.id, studentName: student.name, answeredAt: record.answeredAt, scoreRate }];
    }).sort((a, b) => Date.parse(b.answeredAt) - Date.parse(a.answeredAt));
  },

  async listAnswerRecordsByStudent(studentId: string, range?: DateRange): Promise<AnswerRecord[]> {
    await delay(200);
    const records = db.read("answerRecords").filter((a) => a.studentId === studentId);
    return filterByDateRange(records, range);
  },

  async listAnswerRecordsByLecture(lectureId: string, range?: DateRange): Promise<AnswerRecord[]> {
    await delay(200);
    const records = db.read("answerRecords").filter((a) => a.lectureId === lectureId);
    return filterByDateRange(records, range);
  },

  /** 批量判断讲义/试卷是否已经录入过学生答题情况。 */
  async listUsedDocumentIds(documentIds: string[]): Promise<string[]> {
    await delay(150);
    if (documentIds.length === 0) return [];
    const requestedIds = Array.from(new Set(documentIds));
    const requested = new Set(requestedIds);
    const used = new Set(
      db.read("answerRecords")
        .filter((record) => requested.has(record.lectureId))
        .map((record) => record.lectureId),
    );
    return requestedIds.filter((id) => used.has(id));
  },

  /** 查询与当前题目内容完全相同的题目，用于合并学生的历史作答。 */
  async listSameQuestionIds(questionIds: string[], teacher: TeacherRecord): Promise<Record<string, string[]>> {
    if (questionIds.length === 0) return {};
    const questions = db.read("questions") as Question[];
    const requested = new Set(questionIds);
    const visible = questions.filter((q) =>
      requested.has(q.id) && (q.teacherId === teacher.id || q.isShared),
    );
    const keyOf = (q: Question) =>
      q.duplicateHash || computeDuplicateHash(q.stem, q.answer, q.options);
    const schoolIdsByHash = new Map<string, string[]>();
    const sharedIdsByHash = new Map<string, string[]>();
    for (const candidate of questions) {
      const hash = keyOf(candidate);
      const schoolKey = JSON.stringify([candidate.schoolId, hash]);
      schoolIdsByHash.set(schoolKey, [...(schoolIdsByHash.get(schoolKey) || []), candidate.id]);
      if (candidate.isShared) {
        sharedIdsByHash.set(hash, [...(sharedIdsByHash.get(hash) || []), candidate.id]);
      }
    }
    const result: Record<string, string[]> = {};
    for (const question of visible) {
      const hash = keyOf(question);
      const schoolKey = JSON.stringify([question.schoolId, hash]);
      result[question.id] = [...new Set([
        ...(schoolIdsByHash.get(schoolKey) || []),
        ...(sharedIdsByHash.get(hash) || []),
      ])].filter((id) => id !== question.id);
    }
    return result;
  },

  /** 批量获取多个学生在所有题目上的答题记录 */
  async listAnswerRecordsByStudents(studentIds: string[], range?: DateRange): Promise<AnswerRecord[]> {
    await delay(200);
    if (studentIds.length === 0) return [];
    const records = db.read("answerRecords").filter((a) => studentIds.includes(a.studentId));
    return filterByDateRange(records, range);
  },

  /**
   * 获取选中学生当前被讲义/试卷使用对象覆盖的题目。
   * 这是派生的“待做”关系，不写入答题记录；调用方应让真实答题/使用记录优先展示。
   */
  async listPendingQuestionAssignments(studentIds: string[]): Promise<PendingQuestionAssignment[]> {
    await delay(150);
    if (studentIds.length === 0) return [];

    const selectedIds = new Set(studentIds);
    const students = (db.read("students") as Student[])
      .filter((student) => selectedIds.has(student.id) && student.status === "active");
    if (students.length === 0) return [];

    const personalClassIdsByStudent = new Map<string, Set<string>>();
    for (const personalClass of (db.read("personalClasses") || []) as PersonalClass[]) {
      for (const studentId of personalClass.studentIds) {
        if (!selectedIds.has(studentId)) continue;
        const ids = personalClassIdsByStudent.get(studentId) || new Set<string>();
        ids.add(personalClass.id);
        personalClassIdsByStudent.set(studentId, ids);
      }
    }

    const pendingByStudent = new Map<string, Set<string>>();
    const addDocumentAssignments = (
      classIds: string[] | undefined,
      directStudentIds: string[] | undefined,
      questionIds: Iterable<string>,
    ) => {
      const audienceStudentIds = selectedAudienceStudentIds(
        classIds,
        directStudentIds,
        students,
        personalClassIdsByStudent,
      );
      if (audienceStudentIds.length === 0) return;
      const ids = Array.from(sameQuestionIds(questionIds, db.read("questions") as Question[]));
      if (ids.length === 0) return;
      for (const studentId of audienceStudentIds) {
        const assigned = pendingByStudent.get(studentId) || new Set<string>();
        ids.forEach((questionId) => assigned.add(questionId));
        pendingByStudent.set(studentId, assigned);
      }
    };

    for (const lecture of activeRecords<Lecture>("lectures")) {
      addDocumentAssignments(
        lecture.classIds,
        lecture.studentIds,
        Array.from(collectDocumentQuestionIds(lecture))
          .filter((questionId) => !lecture.excludedPendingQuestionIds?.includes(questionId)),
      );
    }

    for (const paper of activeRecords<ExamPaper>("examPapers")) {
      addDocumentAssignments(
        paper.classIds,
        paper.studentIds,
        Array.from(collectDocumentQuestionIds(paper))
          .filter((questionId) => !paper.excludedPendingQuestionIds?.includes(questionId)),
      );
    }

    return Array.from(pendingByStudent.entries()).flatMap(([studentId, questionIds]) =>
      Array.from(questionIds).map((questionId) => ({ studentId, questionId })),
    );
  },

  /** 更新文档的待做范围，以及所选题目对使用对象的完成状态。 */
  async batchSetDocumentQuestionStatus(
    documentId: string,
    selectedQuestionIds: string[],
    mode: "done" | "pending" | "undone",
  ): Promise<{ created: number; cleared: number; excluded: number }> {
    await delay(200);
    if (mode !== "done" && mode !== "pending" && mode !== "undone") throw new Error("不支持的答题状态");
    const lecture = activeRecords<Lecture>("lectures").find((item) => item.id === documentId);
    const paper = activeRecords<ExamPaper>("examPapers").find((item) => item.id === documentId);
    if (Boolean(lecture) === Boolean(paper)) throw new Error("文档不存在或编号冲突");
    const document = (lecture || paper)!;
    const available = collectDocumentQuestionIds(document);
    const selected = new Set(selectedQuestionIds);
    if (selected.size !== selectedQuestionIds.length || Array.from(selected).some((id) => !available.has(id))) {
      throw new Error("所选题目不属于当前文档");
    }

    const students = (db.read("students") as Student[]).filter((student) => student.status === "active");
    const personalClassIdsByStudent = new Map<string, Set<string>>();
    for (const personalClass of (db.read("personalClasses") || []) as PersonalClass[]) {
      for (const studentId of personalClass.studentIds) {
        const ids = personalClassIdsByStudent.get(studentId) || new Set<string>();
        ids.add(personalClass.id);
        personalClassIdsByStudent.set(studentId, ids);
      }
    }
    const audience = selectedAudienceStudentIds(document.classIds, document.studentIds, students, personalClassIdsByStudent);
    if (audience.length === 0) throw new Error("请先设置文档使用对象");
    const audienceIds = new Set(audience);
    const now = new Date().toISOString();
    const records = db.read("answerRecords") as AnswerRecord[];
    const existing = new Set(records
      .filter((record) => record.lectureId === documentId && audienceIds.has(record.studentId))
      .map((record) => `${record.studentId}:${record.questionId}`));
    const created: AnswerRecord[] = [];
    for (const studentId of audience) {
      for (const questionId of selected) {
        if (mode !== "done" || existing.has(`${studentId}:${questionId}`)) continue;
        created.push({
          id: genId("ar"), studentId, questionId, lectureId: documentId,
          isCorrect: false, score: "done", source: "manual", answeredAt: now,
        });
      }
    }
    const clearsDone = mode === "pending" || mode === "undone";
    const cleared = clearsDone
      ? records.filter((record) => record.lectureId === documentId
        && audienceIds.has(record.studentId) && selected.has(record.questionId)
        && record.score === "done").length
      : 0;
    const remaining = clearsDone
      ? records.filter((record) => !(record.lectureId === documentId
        && audienceIds.has(record.studentId) && selected.has(record.questionId)
        && record.score === "done"))
      : records;
    if (created.length || cleared) db.update("answerRecords", () => [...remaining, ...created]);
    if (created.length) {
      db.update("questions", (items) => items.map((question) => selected.has(question.id)
        ? { ...question, lastUsedAt: now } : question));
    }
    const excludedPendingQuestionIds = mode === "undone"
      ? Array.from(new Set([
        ...(document.excludedPendingQuestionIds || []),
        ...Array.from(selected),
      ])).filter((id) => available.has(id))
      : Array.from(available).filter((id) => !selected.has(id));
    if (lecture) db.update("lectures", (items) => items.map((item) => item.id === documentId
      ? { ...item, excludedPendingQuestionIds, updatedAt: now } : item));
    else db.update("examPapers", (items) => items.map((item) => item.id === documentId
      ? { ...item, excludedPendingQuestionIds, updatedAt: now } : item));
    return { created: created.length, cleared, excluded: excludedPendingQuestionIds.length };
  },

  /** 获取一道题的所有答题记录（含其他学生，供参考） */
  async listAllAnswerRecordsByQuestion(questionId: string): Promise<AnswerRecord[]> {
    await delay(150);
    return db.read("answerRecords").filter((a) => a.questionId === questionId);
  },

  /** 保存/更新答题记录（全对/半对/做错） */
  async saveAnswerRecord(input: {
    studentId: string;
    questionId: string;
    lectureId: string;
    score?: AnswerScore | null;
    source?: AnswerSource;
  }): Promise<AnswerRecord | null> {
    await delay(200);
    const existing = db
      .read("answerRecords")
      .find(
        (a) =>
          a.studentId === input.studentId &&
          a.questionId === input.questionId &&
          a.lectureId === input.lectureId,
      );

    // score 为 null/undefined 时表示清除答题记录
    if (!input.score) {
      if (existing) {
        db.update("answerRecords", (list) => list.filter((a) => a.id !== existing.id));
      }
      return null;
    }

    const isCorrect = input.score === "correct";
    const now = new Date().toISOString();

    // 更新题目的最近使用时间
    db.update("questions", (list) =>
      list.map((q) =>
        q.id === input.questionId ? { ...q, lastUsedAt: now } : q,
      ),
    );

    if (existing) {
      const updated: AnswerRecord = {
        ...existing,
        score: input.score,
        isCorrect,
        source: input.source ?? existing.source,
        ...(input.source === "manual" || !input.source ? {
          earnedScore: undefined, maxScore: undefined, subScores: undefined,
        } : {}),
        answeredAt: new Date().toISOString(),
      };
      db.update("answerRecords", (list) =>
        list.map((a) => (a.id === existing.id ? updated : a)),
      );
      publishAnswerSheetsForUsage([input.lectureId], now);
      return updated;
    }

    const record: AnswerRecord = {
      id: genId("ar"),
      studentId: input.studentId,
      questionId: input.questionId,
      lectureId: input.lectureId,
      isCorrect,
      score: input.score,
      source: input.source ?? "manual",
      answeredAt: new Date().toISOString(),
    };
    db.update("answerRecords", (list) => [...list, record]);
    publishAnswerSheetsForUsage([input.lectureId], now);
    return record;
  },

  /**
   * 批量保存/更新答题记录（支持一次编辑多个学生的同一道题，
   * 或未来扫描仪批量导入多学生×多题目答题数据）
   */
  async batchSaveAnswerRecords(items: Array<{
    studentId: string;
    questionId: string;
    lectureId: string;
    score: AnswerScore;
    source?: AnswerSource;
  }>): Promise<AnswerRecord[]> {
    await delay(300);
    if (items.length === 0) return [];

    const now = new Date().toISOString();
    const current: AnswerRecord[] = db.read("answerRecords");
    const byKey = new Map<string, AnswerRecord>(
      current.map((record) => [
        `${record.studentId}:${record.questionId}:${record.lectureId}`,
        record,
      ] as const),
    );
    const changed = new Map<string, AnswerRecord>();

    for (const item of items) {
      const key = `${item.studentId}:${item.questionId}:${item.lectureId}`;
      const existing = byKey.get(key);
      const record: AnswerRecord = existing
        ? {
            ...existing,
            score: item.score,
            isCorrect: item.score === "correct",
            source: item.source ?? existing.source,
            ...(item.source === "manual" || !item.source ? {
              earnedScore: undefined, maxScore: undefined, subScores: undefined,
            } : {}),
            answeredAt: now,
          }
        : {
            id: genId("ar"),
            studentId: item.studentId,
            questionId: item.questionId,
            lectureId: item.lectureId,
            isCorrect: item.score === "correct",
            score: item.score,
            source: item.source ?? "manual",
            answeredAt: now,
          };
      byKey.set(key, record);
      changed.set(record.id, record);
    }

    db.update("answerRecords", () => Array.from(byKey.values()));
    publishAnswerSheetsForUsage(items.map((item) => item.lectureId), now);
    const touchedQuestionIds = new Set(items.map((item) => item.questionId));
    db.update("questions", (list) =>
      list.map((question) =>
        touchedQuestionIds.has(question.id) ? { ...question, lastUsedAt: now } : question,
      ),
    );
    return Array.from(changed.values());
  },

  // 获取指定学生列表做过的题目 ID 集合
  async getAnsweredQuestionIds(studentIds: string[], range?: DateRange, includeSimilar = false): Promise<Set<string>> {
    await delay(150);
    const records = db.read("answerRecords").filter((a) => studentIds.includes(a.studentId));
    const questions = db.read("questions") as Question[];
    const ids = sameQuestionIds(filterByDateRange(records, range).map((r) => r.questionId), questions);
    if (includeSimilar) {
      for (const id of similarTrainingExclusions(records.map((r) => r.questionId), questions)) ids.add(id);
    }
    return ids;
  },

  // 获取指定学生列表在每道题上的平均正确率（用于推荐排序）
  async getQuestionWeaknessScore(schoolId: string, studentIds: string[], range?: DateRange): Promise<Map<string, number>> {
    await delay(200);
    const questions = db.read("questions").filter((q) => q.schoolId === schoolId);
    let records = db.read("answerRecords").filter((a) => studentIds.includes(a.studentId));
    records = filterByDateRange(records, range);
    const scoreMap = new Map<string, number>();
    const identities = new Map((db.read("questions") as Question[]).map((item) => [item.id, sameQuestionKey(item)]));
    for (const q of questions) {
      const qRecords = records.filter((r) => (identities.get(r.questionId) || r.questionId) === sameQuestionKey(q));
      const scoredRecords = qRecords.filter((r) => r.score !== "done");
      if (scoredRecords.length === 0) {
        scoreMap.set(q.id, 0.5);
      } else {
        const correct = scoredRecords.filter((r) => r.isCorrect).length;
        const wrongRate = 1 - correct / scoredRecords.length;
        scoreMap.set(q.id, wrongRate * 0.7 + scoredRecords.length / 20 * 0.3);
      }
    }
    return scoreMap;
  },

  // 按需为目录树注入已做、待做与资源篮题数及得分率
  async annotateTreeWithStudentProgress(
    tree: TreeNode,
    studentIds: string[],
    type: "chapter" | "knowledge" | "method" | "error",
    range?: DateRange,
    options: {
      includeDone?: boolean;
      includePending?: boolean;
      basketQuestionIds?: string[];
    } = {},
  ): Promise<TreeNode> {
    await delay(100);
    const treeNodeIds = new Set<string>();
    const collectTreeNodeIds = (node: TreeNode) => {
      if (node.id !== "root") treeNodeIds.add(node.id);
      node.children.forEach(collectTreeNodeIds);
    };
    collectTreeNodeIds(tree);

    const allQuestions = db.read("questions").filter((question: Question) => {
      const ids = type === "chapter" ? question.chapterIds
        : type === "knowledge" ? question.knowledgePointIds : type === "method" ? question.thoughtMethodIds || [] : question.errorReasonIds || [];
      return ids.some((id) => treeNodeIds.has(id));
    });
    const knowledgePoints = type === "knowledge"
      ? db.read("knowledgePoints").filter((point: { id: string }) => treeNodeIds.has(point.id))
      : [];
    const selectedStudents = new Set(studentIds);
    const needAnswers = options.includeDone !== false || options.includePending;
    const allAnswerRecords: AnswerRecord[] = needAnswers
      ? db.read("answerRecords").filter((record: AnswerRecord) => selectedStudents.has(record.studentId))
      : [];
    const answeredRecords = options.includeDone === false ? [] : filterByDateRange(allAnswerRecords, range);
    const answeredIds = options.includeDone === false ? undefined
      : new Set<string>(answeredRecords.map((record) => record.questionId));
    let pendingIds: Set<string> | undefined;
    if (options.includePending && studentIds.length > 0) {
      const alreadyAnswered = new Set(allAnswerRecords.map((record) => `${record.studentId}:${record.questionId}`));
      const pending = await analyticsService.listPendingQuestionAssignments(studentIds);
      pendingIds = new Set(pending
        .filter((item) => !alreadyAnswered.has(`${item.studentId}:${item.questionId}`))
        .map((item) => item.questionId));
    }
    const scoredProgressByQuestionId = new Map<string, { correct: number; total: number }>();
    for (const record of answeredRecords) {
      const score = inferScore(record);
      if (score === "done") continue;
      const progress = scoredProgressByQuestionId.get(record.questionId) ?? { correct: 0, total: 0 };
      progress.total += 1;
      if (score === "correct") progress.correct += 1;
      else if (score === "partial") progress.correct += 0.5;
      scoredProgressByQuestionId.set(record.questionId, progress);
    }
    return annotateTreeWithQuestionCounts(
      tree,
      allQuestions,
      type,
      knowledgePoints,
      answeredIds,
      options.includeDone === false ? undefined : scoredProgressByQuestionId,
      pendingIds,
      options.basketQuestionIds ? new Set(options.basketQuestionIds) : undefined,
    );
  },

  // 题目使用情况统计
  async getQuestionStats(schoolId: string, range?: DateRange) {
    await delay(300);
    const questions = db.read("questions").filter((q) => q.schoolId === schoolId);
    let records = db.read("answerRecords");
    records = filterByDateRange(records, range);
    return questions
      .map((q) => {
        const qRecords = records.filter((r) => r.questionId === q.id);
        const scoredRecords = qRecords.filter((r) => r.score !== "done");
        const correct = scoredRecords.filter((r) => r.isCorrect).length;
        return {
          question: q,
          answerCount: qRecords.length,
          correctRate: scoredRecords.length ? correct / scoredRecords.length : 0,
          studentIds: Array.from(new Set(qRecords.map((r) => r.studentId))),
        };
      })
      .sort((a, b) => b.question.usageCount - a.question.usageCount);
  },

  /**
   * 获取当前学校在指定题目上的校级得分率和作答学生数。
   *
   * 作答人数按学生去重；得分率对每名学生取该题最新的已评分记录，避免重复作答被重复计权。
   * 全对记 1 分、半对记 0.5 分、做错记 0 分；“已做”只计作答人数，不进入得分率分母。
   * 共享题按当前学校学生的答题记录统计，因此切换学校后会得到对应学校的数据。
   */
  async getSchoolQuestionStats(
    schoolId: string,
    questionIds: string[],
    teacher: TeacherRecord,
  ): Promise<SchoolQuestionStat[]> {
    await delay(150);
    const requestedIds = Array.from(new Set(questionIds));
    if (requestedIds.length === 0) return [];

    const indexed = await db.getSchoolQuestionStats(schoolId, requestedIds, teacher.id);
    if (indexed) return indexed;

    // 内存态回退仅用于无 SQL 后端的工具与单元测试；生产 PostgreSQL 不再扫描全部答题记录。
    const requested = new Set(requestedIds);
    const readableQuestionIds = new Set(
      db.read("questions")
        .filter((question) => requested.has(question.id) && (question.teacherId === teacher.id || question.isShared))
        .map((question) => question.id),
    );
    const schoolStudentIds = new Set(
      db.read("students")
        .filter((student) => student.schoolId === schoolId)
        .map((student) => student.id),
    );

    const studentsByQuestion = new Map<string, Set<string>>();
    const latestScoredByStudentAndQuestion = new Map<string, AnswerRecord>();
    for (const record of db.read("answerRecords")) {
      if (!readableQuestionIds.has(record.questionId) || !schoolStudentIds.has(record.studentId)) continue;

      const studentIds = studentsByQuestion.get(record.questionId) || new Set<string>();
      studentIds.add(record.studentId);
      studentsByQuestion.set(record.questionId, studentIds);

      if (inferScore(record) === "done") continue;
      const key = `${record.studentId}:${record.questionId}`;
      const current = latestScoredByStudentAndQuestion.get(key);
      if (!current || new Date(record.answeredAt).getTime() >= new Date(current.answeredAt).getTime()) {
        latestScoredByStudentAndQuestion.set(key, record);
      }
    }

    const aggregates = new Map<string, { earned: number; scoredCount: number }>();
    for (const record of latestScoredByStudentAndQuestion.values()) {
      const aggregate = aggregates.get(record.questionId) || { earned: 0, scoredCount: 0 };
      const score = inferScore(record);
      aggregate.earned += score === "correct" ? 1 : score === "partial" ? 0.5 : 0;
      aggregate.scoredCount += 1;
      aggregates.set(record.questionId, aggregate);
    }

    return requestedIds
      .filter((questionId) => readableQuestionIds.has(questionId))
      .map((questionId) => {
        const aggregate = aggregates.get(questionId) || { earned: 0, scoredCount: 0 };
        return {
          questionId,
          scoreRate: aggregate.scoredCount > 0 ? aggregate.earned / aggregate.scoredCount : null,
          studentCount: studentsByQuestion.get(questionId)?.size || 0,
        };
      });
  },

  // 学生答题统计
  async getStudentStats(schoolId: string, range?: DateRange) {
    await delay(300);
    const students = db.read("students").filter((s) => s.schoolId === schoolId);
    let records = db.read("answerRecords");
    records = filterByDateRange(records, range);
    return students
      .map((s) => {
        const sRecords = records.filter((r) => r.studentId === s.id);
        const scoredRecords = sRecords.filter((r) => r.score !== "done");
        const correct = scoredRecords.filter((r) => r.isCorrect).length;
        return {
          student: s,
          answerCount: sRecords.length,
          correctRate: scoredRecords.length ? correct / scoredRecords.length : 0,
        };
      })
      .filter((s) => s.answerCount > 0)
      .sort((a, b) => b.answerCount - a.answerCount);
  },

  /** 获取指定学生在各知识点上的训练和掌握情况 */
  async getKnowledgeMastery(
    studentIds: string[],
    schoolId: string,
    range?: DateRange,
    teacher?: Teacher,
  ): Promise<KnowledgeMastery[]> {
    await delay(300);
    let records = db
      .read("answerRecords")
      .filter((a) => studentIds.includes(a.studentId));
    records = filterByDateRange(records, range);
    const questions = db.read("questions").filter((q) => q.schoolId === schoolId);
    const allKnowledgePoints = db.read("knowledgePoints") as KnowledgePoint[];
    const hasPersonalKnowledgeDirectory = teacher
      ? allKnowledgePoints.some((point) => point.teacherId === teacher.id)
        || ((db.read("directoryCatalogs") || []) as Array<{ teacherId?: string; type?: string }>)
          .some((catalog) => catalog.teacherId === teacher.id && catalog.type === "knowledge")
      : false;
    const knowledgePoints = teacher && hasPersonalKnowledgeDirectory
      ? allKnowledgePoints.filter((point) => point.teacherId === teacher.id)
      : allKnowledgePoints.filter((point) => !point.teacherId && point.schoolId === schoolId);
    const knowledgePointMap = new Map(knowledgePoints.map((point) => [point.id, point] as const));

    const expandKnowledgePointIdsWithAncestors = (knowledgePointIds: readonly string[]): Set<string> => {
      const expanded = new Set<string>();
      for (const knowledgePointId of knowledgePointIds) {
        const visited = new Set<string>();
        let current = knowledgePointMap.get(knowledgePointId);
        while (current && !visited.has(current.id)) {
          visited.add(current.id);
          expanded.add(current.id);
          current = current.parentId ? knowledgePointMap.get(current.parentId) : undefined;
        }
      }
      return expanded;
    };

    const getKnowledgePointPath = (knowledgePointId: string): string[] => {
      const path: string[] = [];
      const visited = new Set<string>();
      let current = knowledgePointMap.get(knowledgePointId);
      while (current && !visited.has(current.id)) {
        visited.add(current.id);
        path.unshift(current.name);
        current = current.parentId ? knowledgePointMap.get(current.parentId) : undefined;
      }
      return path;
    };

    const questionMap = new Map<string, Question>(
      questions.map((q: Question) => [q.id, q] as const),
    );

    // 按知识点聚合答题记录和知识点级作业记录。
    const kpStats = new Map<
      string,
      { total: number; correct: number; partial: number; wrong: number; done: number }
    >();

    for (const record of records) {
      const question = questionMap.get(record.questionId);
      if (!question || !question.knowledgePointIds) continue;
      // Directory nodes summarize their whole subtree. De-duplicate ancestor
      // IDs so a question tagged with both parent and child is counted once.
      for (const kpId of expandKnowledgePointIdsWithAncestors(question.knowledgePointIds)) {
        const stat = kpStats.get(kpId) || { total: 0, correct: 0, partial: 0, wrong: 0, done: 0 };
        const score = record.score || (record.isCorrect ? "correct" : "wrong");
        if (score === "done") {
          stat.done++;
        } else {
          stat.total++;
          if (score === "correct") stat.correct++;
          else if (score === "partial") stat.partial++;
          else stat.wrong++;
        }
        kpStats.set(kpId, stat);
      }
    }

    let homeworkRecords = ((db.read("homeworkKnowledgeRecords") || []) as HomeworkKnowledgeRecord[])
      .filter((record) => studentIds.includes(record.studentId));
    if (teacher) homeworkRecords = homeworkRecords.filter((record) => record.teacherId === teacher.id);
    if (range?.start || range?.end) {
      homeworkRecords = homeworkRecords.filter((record) => {
        const timestamp = new Date(record.updatedAt).getTime();
        if (range.start && timestamp < new Date(range.start).getTime()) return false;
        if (range.end && timestamp > new Date(range.end).getTime()) return false;
        return true;
      });
    }
    for (const record of homeworkRecords) {
      if (!knowledgePointMap.has(record.knowledgePointId)) continue;
      for (const kpId of expandKnowledgePointIdsWithAncestors([record.knowledgePointId])) {
        const stat = kpStats.get(kpId)
          || { total: 0, correct: 0, partial: 0, wrong: 0, done: 0 };
        if (record.status === "done") {
          stat.done++;
        } else {
          stat.total++;
          if (record.status === "correct") stat.correct++;
          else if (record.status === "partial") stat.partial++;
          else stat.wrong++;
        }
        kpStats.set(kpId, stat);
      }
    }

    // 构建结果：包含所有知识点（未训练的也列出）。
    return knowledgePoints.map((kp) => {
      const stat = kpStats.get(kp.id) || { total: 0, correct: 0, partial: 0, wrong: 0, done: 0 };
      const correctRate = stat.total > 0 ? stat.correct / stat.total : 0;
      let masteryLevel: KnowledgeMastery["masteryLevel"];
      if (stat.total === 0) masteryLevel = "untrained";
      else if (correctRate >= 0.8) masteryLevel = "mastered";
      else if (correctRate >= 0.6) masteryLevel = "basic";
      else masteryLevel = "weak";

      return {
        knowledgePointId: kp.id,
        knowledgePointName: kp.name,
        knowledgePointPath: getKnowledgePointPath(kp.id),
        totalAttempts: stat.total,
        correctCount: stat.correct,
        partialCount: stat.partial,
        wrongCount: stat.wrong,
        doneCount: stat.done,
        correctRate,
        masteryLevel,
      };
    });
  },

  /** Aggregate only: no individual students' answer records are returned. */
  async getSchoolTutoringWeakness(anchorClassId: string, wholeGrade: boolean, schoolId: string, teacher: Teacher) {
    if (!teacher?.schoolId || teacher.schoolId !== schoolId) throw new Error("无权访问该学校的学情");
    const classes = db.read("schoolClasses").filter((cls) => cls.schoolId === schoolId && (!cls.status || cls.status === "active"));
    const anchor = classes.find((cls) => cls.id === anchorClassId);
    if (!anchor) throw new Error("班级不存在");
    const gradeKey = (cls: SchoolClass) => cls.gradeId || (cls.gradeYear ? String(cls.gradeYear) : cls.grade);
    const gradeClassIds = new Set(classes.filter((cls) => gradeKey(cls) === gradeKey(anchor)).map((cls) => cls.id));
    const roster = db.read("students").filter((student) => student.schoolId === schoolId
      && gradeClassIds.has(student.classId) && student.status === "active" && student.includeInStatistics !== false);
    const gradeStudents = new Set(roster.map((student) => student.id));
    const targetStudents = new Set(roster.filter((student) => wholeGrade || student.classId === anchor.id).map((student) => student.id));
    const directory = await this.getKnowledgeMastery([], schoolId, undefined, teacher);
    const pointIds = new Set(directory.map((point) => point.knowledgePointId));
    const parentById = new Map((db.read("knowledgePoints") as KnowledgePoint[]).filter((point) => pointIds.has(point.id)).map((point) => [point.id, point.parentId] as const));
    const questions = new Map((db.read("questions") as Question[]).filter((q) => q.schoolId === schoolId).map((q) => [q.id, q] as const));
    const stats = new Map<string, Map<string, { earned: number; count: number }>>();
    const accumulate = (studentId: string, ids: string[], rate: number) => {
      const expanded = new Set<string>();
      for (const id of ids) {
        let current: string | null | undefined = id;
        while (current && pointIds.has(current) && !expanded.has(current)) {
          expanded.add(current);
          current = parentById.get(current);
        }
      }
      for (const id of expanded) {
        let students = stats.get(id);
        if (!students) stats.set(id, students = new Map());
        const stat = students.get(studentId) || { earned: 0, count: 0 };
        stat.earned += rate;
        stat.count++;
        students.set(studentId, stat);
      }
    };
    for (const record of db.read("answerRecords")) {
      if (!gradeStudents.has(record.studentId)) continue;
      const question = questions.get(record.questionId);
      if (!question) continue;
      const score = inferScore(record);
      if (score === "done") continue;
      const rate = typeof record.earnedScore === "number" && typeof record.maxScore === "number" && record.maxScore > 0
        ? Math.max(0, Math.min(1, record.earnedScore / record.maxScore))
        : score === "correct" ? 1 : score === "partial" ? 0.5 : 0;
      accumulate(record.studentId, question.knowledgePointIds || [], rate);
    }
    for (const record of (db.read("homeworkKnowledgeRecords") || []) as HomeworkKnowledgeRecord[]) {
      if (record.teacherId !== teacher.id || !gradeStudents.has(record.studentId) || record.status === "done") continue;
      accumulate(record.studentId, [record.knowledgePointId], record.status === "correct" ? 1 : record.status === "partial" ? 0.5 : 0);
    }
    return [...stats].flatMap(([knowledgePointId, students]) => {
      const rates = [...students].map(([id, stat]) => ({ id, rate: stat.earned / stat.count }));
      const gradeRate = rates.reduce((sum, item) => sum + item.rate, 0) / rates.length;
      const target = rates.filter((item) => targetStudents.has(item.id));
      if (!target.length) return [];
      const weak = target.filter((item) => item.rate < gradeRate - 1e-10);
      if (!weak.length) return [];
      const targetRate = target.reduce((sum, item) => sum + item.rate, 0) / target.length;
      // Whole-grade analysis uses the mean deficit of below-average students;
      // comparing the grade average against itself would always yield zero.
      const weakness = wholeGrade
        ? weak.reduce((sum, item) => sum + gradeRate - item.rate, 0) / weak.length
        : gradeRate - targetRate;
      if (weakness <= 1e-10) return [];
      return [{ knowledgePointId, gradeRate, targetRate, weakness, weakStudentCount: weak.length, trainedStudentCount: target.length }];
    }).sort((a, b) => b.weakness - a.weakness || b.weakStudentCount - a.weakStudentCount || a.knowledgePointId.localeCompare(b.knowledgePointId));
  },

  /**
   * 获取同年级同班型所有班级的知识点平均正确率
   * 用于整班模式下的横向对比
   */
  async getSameGradeTypeAverage(
    classId: string,
    schoolId: string,
    range?: DateRange,
    teacher?: Teacher,
  ): Promise<KnowledgeMastery[]> {
    await delay(250);
    const allClasses = db.read("schoolClasses").filter((c) => c.schoolId === schoolId);
    const targetClass = allClasses.find((c) => c.id === classId);
    if (!targetClass || !targetClass.classTypeId) {
      return this.getKnowledgeMastery([], schoolId, range, teacher);
    }

    const sameTypeClasses = allClasses.filter(
      (c) =>
        c.grade === targetClass.grade &&
        c.classTypeId === targetClass.classTypeId &&
        c.id !== classId,
    );

    if (sameTypeClasses.length === 0) {
      return this.getKnowledgeMastery([], schoolId, range, teacher);
    }

    const allStudents = db.read("students").filter((s) => s.schoolId === schoolId);
    const classStudentIds = new Set<string>();
    for (const cls of sameTypeClasses) {
      allStudents
        .filter((s) => s.classId === cls.id)
        .forEach((s) => classStudentIds.add(s.id));
    }

    const mastery = await this.getKnowledgeMastery(Array.from(classStudentIds), schoolId, range, teacher);
    return mastery;
  },

  /**
   * 获取上一届同班型最好班级的知识点正确率
   * 用于整班模式下的纵向对比
   */
  async getPrevGradeBestClass(
    classId: string,
    schoolId: string,
    range?: DateRange,
    teacher?: Teacher,
  ): Promise<{ mastery: KnowledgeMastery[]; className: string } | null> {
    await delay(250);
    const allClasses = db.read("schoolClasses").filter((c) => c.schoolId === schoolId);
    const targetClass = allClasses.find((c) => c.id === classId);
    if (!targetClass || !targetClass.classTypeId || !targetClass.gradeYear) {
      return null;
    }

    const prevGradeYear = targetClass.gradeYear - 1;
    const prevClasses = allClasses.filter(
      (c) =>
        c.classTypeId === targetClass.classTypeId &&
        c.gradeYear === prevGradeYear,
    );

    if (prevClasses.length === 0) return null;

    const allStudents = db.read("students").filter((s) => s.schoolId === schoolId);

    let bestClass: SchoolClass | null = null;
    let bestAvgRate = -1;

    for (const cls of prevClasses) {
      const studentIds = allStudents
        .filter((s) => s.classId === cls.id)
        .map((s) => s.id);
      if (studentIds.length === 0) continue;

      const mastery = await this.getKnowledgeMastery(studentIds, schoolId, range, teacher);
      const trained = mastery.filter((m) => m.totalAttempts > 0);
      const totalAttempts = trained.reduce((sum, m) => sum + m.totalAttempts, 0);
      const totalCorrect = trained.reduce((sum, m) => sum + m.correctCount, 0);
      const avgRate = totalAttempts > 0 ? totalCorrect / totalAttempts : 0;

      if (avgRate > bestAvgRate) {
        bestAvgRate = avgRate;
        bestClass = cls;
      }
    }

    if (!bestClass) return null;

    const bestStudentIds = allStudents
      .filter((s) => s.classId === bestClass!.id)
      .map((s) => s.id);
    const mastery = await this.getKnowledgeMastery(bestStudentIds, schoolId, range, teacher);
    return { mastery, className: bestClass.name };
  },

  /**
   * 获取班级平均知识点掌握情况
   * 用于个别学生模式下的对比
   */
  async getClassAverageMastery(
    classId: string,
    schoolId: string,
    range?: DateRange,
    teacher?: Teacher,
  ): Promise<KnowledgeMastery[]> {
    await delay(200);
    const allStudents = db.read("students").filter((s) => s.schoolId === schoolId);
    const studentIds = allStudents
      .filter((s) => s.classId === classId)
      .map((s) => s.id);
    return this.getKnowledgeMastery(studentIds, schoolId, range, teacher);
  },

  /** 获取指定学生做过的题目列表（含题目信息和答题结果） */
  async getStudentAnswerDetails(
    studentIds: string[],
    range?: DateRange,
  ): Promise<StudentAnswerDetail[]> {
    await delay(300);
    let records = db
      .read("answerRecords")
      .filter((a) => studentIds.includes(a.studentId))
      .sort((a, b) => new Date(b.answeredAt).getTime() - new Date(a.answeredAt).getTime());
    records = filterByDateRange(records, range);

    const questions = db.read("questions");
    const questionMap = new Map(questions.map((q) => [q.id, q]));
    const lectures = activeRecords<Lecture>("lectures");
    const lectureMap = new Map(lectures.map((l) => [l.id, l.title]));

    return records.map((record) => ({
      record,
      question: questionMap.get(record.questionId) || null,
      lectureTitle: lectureMap.get(record.lectureId),
    }));
  },
};
