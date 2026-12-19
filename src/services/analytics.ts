import { rpcCall } from "./api";

import type { AnswerRecord, AnswerScore, AnswerSource, Question, QuestionStudentUsage, Student, TreeNode } from "@/types";

export interface KnowledgeMastery {
  knowledgePointId: string;
  knowledgePointName: string;
  knowledgePointPath?: string[];
  totalAttempts: number;
  correctCount: number;
  partialCount: number;
  wrongCount: number;
  doneCount?: number;
  correctRate: number;
  masteryLevel: "mastered" | "basic" | "weak" | "untrained";
}

export interface SchoolTutoringWeakness {
  knowledgePointId: string;
  gradeRate: number;
  targetRate: number;
  weakness: number;
  weakStudentCount: number;
  trainedStudentCount: number;
}

export interface StudentAnswerDetail {
  record: AnswerRecord;
  question: Question | null;
  lectureTitle?: string;
}

export interface DateRange {
  start?: string;
  end?: string;
}

export interface QuestionStat {
  question: Question;
  answerCount: number;
  correctRate: number;
  studentIds: string[];
}

export interface SchoolQuestionStat {
  questionId: string;
  scoreRate: number | null;
  studentCount: number;
}

export interface StudentStat {
  student: Student;
  answerCount: number;
  correctRate: number;
}

export function inferScore(record: AnswerRecord): AnswerScore {
  if (record.score) return record.score;
  return record.isCorrect ? "correct" : "wrong";
}

export const analyticsService = {
  async listQuestionStudentUsage(questionId: string): Promise<QuestionStudentUsage[]> {
    return rpcCall("analytics", "listQuestionStudentUsage", [questionId]);
  },

  async listAnswerRecordsByQuestion(questionId: string, range?: DateRange): Promise<AnswerRecord[]> {
    return rpcCall("analytics", "listAnswerRecordsByQuestion", [questionId, range]) as any;
  },

  async listAnswerRecordsByStudent(studentId: string, range?: DateRange): Promise<AnswerRecord[]> {
    return rpcCall("analytics", "listAnswerRecordsByStudent", [studentId, range]) as any;
  },

  async listAnswerRecordsByLecture(lectureId: string, range?: DateRange): Promise<AnswerRecord[]> {
    return rpcCall("analytics", "listAnswerRecordsByLecture", [lectureId, range]) as any;
  },

  async listUsedDocumentIds(documentIds: string[]): Promise<string[]> {
    return rpcCall("analytics", "listUsedDocumentIds", [documentIds]) as any;
  },

  async listSameQuestionIds(questionIds: string[]): Promise<Record<string, string[]>> {
    return rpcCall("analytics", "listSameQuestionIds", [questionIds]) as any;
  },

  async listAnswerRecordsByStudents(studentIds: string[], range?: DateRange): Promise<AnswerRecord[]> {
    return rpcCall("analytics", "listAnswerRecordsByStudents", [studentIds, range]) as any;
  },

  async batchSetDocumentQuestionStatus(
    documentId: string,
    selectedQuestionIds: string[],
    mode: "done" | "pending" | "undone",
  ): Promise<{ created: number; cleared: number; excluded: number }> {
    return rpcCall("analytics", "batchSetDocumentQuestionStatus", [documentId, selectedQuestionIds, mode]) as any;
  },

  async listPendingQuestionAssignments(studentIds: string[]): Promise<Array<{ studentId: string; questionId: string }>> {
    return rpcCall("analytics", "listPendingQuestionAssignments", [studentIds]) as any;
  },

  async listAllAnswerRecordsByQuestion(questionId: string): Promise<AnswerRecord[]> {
    return rpcCall("analytics", "listAllAnswerRecordsByQuestion", [questionId]) as any;
  },

  async recordClassroomQuestionProgress(input: {
    coursewareId: string; classId: string; questionId: string;
    studentId?: string; score?: "correct" | "partial" | "wrong";
  }): Promise<AnswerRecord[]> {
    return rpcCall("analytics", "recordClassroomQuestionProgress", [input]) as any;
  },

  async saveAnswerRecord(input: {
    studentId: string;
    questionId: string;
    lectureId: string;
    score?: AnswerScore | null;
    source?: AnswerSource;
  }): Promise<AnswerRecord | null> {
    return rpcCall("analytics", "saveAnswerRecord", [input]) as any;
  },

  async batchSaveAnswerRecords(items: Array<{
    studentId: string;
    questionId: string;
    lectureId: string;
    score: AnswerScore;
    source?: AnswerSource;
  }>): Promise<AnswerRecord[]> {
    return rpcCall("analytics", "batchSaveAnswerRecords", [items]) as any;
  },

  async getAnsweredQuestionIds(studentIds: string[], range?: DateRange, includeSimilar = false): Promise<Set<string>> {
    return rpcCall("analytics", "getAnsweredQuestionIds", includeSimilar ? [studentIds, range, true] : [studentIds, range]) as any;
  },

  async getQuestionWeaknessScore(schoolId: string, studentIds: string[], range?: DateRange): Promise<Map<string, number>> {
    return rpcCall("analytics", "getQuestionWeaknessScore", [schoolId, studentIds, range]) as any;
  },

  async annotateTreeWithStudentProgress(
    tree: TreeNode,
    studentIds: string[],
    type: "chapter" | "knowledge" | "method" | "error",
    range?: DateRange,
    options?: { includeDone?: boolean; includePending?: boolean; basketQuestionIds?: string[] },
  ): Promise<TreeNode> {
    return rpcCall("analytics", "annotateTreeWithStudentProgress", [tree, studentIds, type, range, options]) as any;
  },

  async getQuestionStats(schoolId: string, range?: DateRange): Promise<QuestionStat[]> {
    return rpcCall("analytics", "getQuestionStats", [schoolId, range]) as any;
  },

  async getSchoolQuestionStats(schoolId: string, questionIds: string[]): Promise<SchoolQuestionStat[]> {
    return rpcCall("analytics", "getSchoolQuestionStats", [schoolId, questionIds]) as any;
  },

  async getStudentStats(schoolId: string, range?: DateRange): Promise<StudentStat[]> {
    return rpcCall("analytics", "getStudentStats", [schoolId, range]) as any;
  },

  async getKnowledgeMastery(studentIds: string[], schoolId: string, range?: DateRange): Promise<KnowledgeMastery[]> {
    return rpcCall("analytics", "getKnowledgeMastery", [studentIds, schoolId, range]) as any;
  },

  async getSchoolTutoringWeakness(anchorClassId: string, wholeGrade: boolean, schoolId: string): Promise<SchoolTutoringWeakness[]> {
    return rpcCall("analytics", "getSchoolTutoringWeakness", [anchorClassId, wholeGrade, schoolId]);
  },

  async getSameGradeTypeAverage(classId: string, schoolId: string, range?: DateRange): Promise<KnowledgeMastery[]> {
    return rpcCall("analytics", "getSameGradeTypeAverage", [classId, schoolId, range]) as any;
  },

  async getPrevGradeBestClass(classId: string, schoolId: string, range?: DateRange): Promise<{ mastery: KnowledgeMastery[]; className: string } | null> {
    return rpcCall("analytics", "getPrevGradeBestClass", [classId, schoolId, range]) as any;
  },

  async getClassAverageMastery(classId: string, schoolId: string, range?: DateRange): Promise<KnowledgeMastery[]> {
    return rpcCall("analytics", "getClassAverageMastery", [classId, schoolId, range]) as any;
  },

  async getStudentAnswerDetails(studentIds: string[], range?: DateRange): Promise<StudentAnswerDetail[]> {
    return rpcCall("analytics", "getStudentAnswerDetails", [studentIds, range]) as any;
  }
};
