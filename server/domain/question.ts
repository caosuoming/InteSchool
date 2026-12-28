import { questionCategories } from "../../src/lib/question-category-detection.js";
import type {
  ExamPaper,
  Lecture,
  LectureSection,
  Question,
  QuestionAdaptationInput,
  QuestionFilter,
  QuestionPageCriteria,
  QuestionPageDirectoryNames,
  QuestionDirectoryFacet,
  QuestionDirectoryKind,
  QuestionLink,
  QuestionType,
  QuestionRemark,
  QuestionVideoReference,
  QuestionAudioReference,
  ResourceSemester,
  SimilarQuestionCandidate,
} from "../../src/types/index.js";
import type { TeacherRecord } from "../types.js";
import { db, computeDuplicateHash, type QuestionSortKey } from "../runtime-db.js";
import { delay, genId, maybeThrowError } from "../domain-shared.js";
import { isSubjectScopedResource, resourceSubject, selectedSubject } from "../lib/resource-subject.js";
import { knowledgeService, questionDirectoryNames } from "./knowledge.js";
import { assertResourceCapacity } from "./quota.js";
import { linkSameQuestions } from "./sameQuestion.js";
import { activeRecords } from "./resource-recycle-bin.js";
import { assertQuestionBankItemEditable } from "./answer-sheet-question-lock.js";
import {
  HIGH_SIMILARITY_THRESHOLD,
  questionContentSimilarity,
  type QuestionSimilarityContent,
  normalizeQuestionStem,
} from "../../src/lib/question-similarity.js";

export interface QuestionInput {
  type: QuestionType;
  stem: string;
  options?: string[];
  answer: string;
  analysis: string;
  summary?: string;
  /** 语文文言文题的参考译文（issue #1773）；历史数据无此字段视为空。 */
  referenceTranslation?: string;
  board?: string;
  boardImages?: string[];
  links?: QuestionLink[];
  explanationVideo?: QuestionVideoReference | null;
  listeningAudios?: QuestionAudioReference[];
  chapterIds: string[];
  knowledgePointIds: string[];
  grade?: string;
  schoolYear?: string;
  semester?: ResourceSemester;
  sourceType?: string;
  category?: string;
  categories?: string[];
  difficulty: 1 | 2 | 3 | 4 | 5;
  recommendation: 1 | 2 | 3 | 4 | 5;
  remark?: string;
  isShared?: boolean;
  /** 用户发现高度相似题后仍明确选择新增。 */
  duplicateDecision?: "add";
}

function collectLectureQuestionIds(sections: readonly LectureSection[]): string[] {
  const ids: string[] = [];
  for (const section of sections) {
    if (section.questionId) ids.push(section.questionId);
    if (section.children?.length) ids.push(...collectLectureQuestionIds(section.children));
  }
  return ids;
}

const usageCountsCache = new WeakMap<Lecture[], WeakMap<ExamPaper[], Map<string, number>>>();

function currentQuestionUsageCounts(): Map<string, number> {
  // 回收站中的文档不再计入题目使用次数。
  const lectures = activeRecords<Lecture>("lectures");
  const papers = activeRecords<ExamPaper>("examPapers");
  const immutable = Object.isFrozen(lectures) && Object.isFrozen(papers);
  const cached = immutable ? usageCountsCache.get(lectures)?.get(papers) : undefined;
  if (cached) return cached;
  const counts = new Map<string, number>();
  const addDocumentReferences = (questionIds: readonly string[]) => {
    for (const questionId of new Set(questionIds)) {
      counts.set(questionId, (counts.get(questionId) || 0) + 1);
    }
  };

  for (const lecture of lectures) {
    addDocumentReferences(collectLectureQuestionIds(lecture.sections || []));
  }
  for (const paper of papers) {
    addDocumentReferences(
      paper.questions.flatMap((question) => question.questionId ? [question.questionId] : []),
    );
  }
  if (immutable) {
    let byPaper = usageCountsCache.get(lectures);
    if (!byPaper) usageCountsCache.set(lectures, byPaper = new WeakMap());
    byPaper.set(papers, counts);
  }
  return counts;
}

function withCurrentUsageCount(
  question: Question,
  counts: ReadonlyMap<string, number>,
): Question {
  const usageCount = counts.get(question.id) || 0;
  return question.usageCount === usageCount ? question : { ...question, usageCount };
}

function withCurrentUsageCounts(questions: Question[]): Question[] {
  const counts = currentQuestionUsageCounts();
  return questions.map((question) => withCurrentUsageCount(question, counts));
}

export function recordQuestionUsage(questionIds: readonly string[]): void {
  const uniqueQuestionIds = new Set(questionIds);
  if (uniqueQuestionIds.size === 0) return;
  const now = new Date().toISOString();
  const usageCounts = currentQuestionUsageCounts();
  db.update("questions", (list) =>
    list.map((question) =>
      uniqueQuestionIds.has(question.id)
        ? { ...question, usageCount: usageCounts.get(question.id) || 0, lastUsedAt: now }
        : question,
    ),
  );
}

/** Build the candidate index once per batch rather than normalizing and comparing
 * the entire school question bank for every uploaded question. A pair of stems
 * with >= 0.8 overall similarity must still share stem bigrams because choices
 * contribute at most 0.4; the inverted index therefore preserves matches. Exact normalized matches of length
 * one are handled separately. */
function batchSimilarQuestionCandidates(
  inputs: readonly (string | QuestionSimilarityContent)[],
  schoolId: string,
  excludedIds: readonly string[] = [],
): SimilarQuestionCandidate[][] {
  const excluded = new Set(excludedIds);
  const questions = (db.read("questions") as Question[]).filter((question) =>
    !excluded.has(question.id) && (question.schoolId === schoolId || question.isShared),
  );
  const normalized = questions.map((question) => normalizeQuestionStem(question.stem));
  const postings = new Map<string, Set<number>>();
  const exact = new Map<string, number[]>();
  normalized.forEach((stem, index) => {
    if (!stem) return;
    if (stem.length < 2) {
      const matches = exact.get(stem) || [];
      matches.push(index);
      exact.set(stem, matches);
      return;
    }
    for (let i = 0; i < stem.length - 1; i += 1) {
      const pair = stem.slice(i, i + 2);
      if (!postings.has(pair)) postings.set(pair, new Set());
      postings.get(pair)!.add(index);
    }
  });

  return inputs.map((input) => {
    const source = typeof input === "string" ? { stem: input } : input;
    const value = normalizeQuestionStem(source.stem);
    if (!value) return [];
    const candidates = new Set<number>(exact.get(value) || []);
    for (let i = 0; i < value.length - 1; i += 1) {
      for (const index of postings.get(value.slice(i, i + 2)) || []) candidates.add(index);
    }
    return [...candidates]
      .filter((index) => Math.min(value.length, normalized[index].length)
        / Math.max(value.length, normalized[index].length) >= HIGH_SIMILARITY_THRESHOLD)
      .map((index) => ({
        question: questions[index],
        similarity: questionContentSimilarity(source, questions[index]),
        index,
      }))
      .filter(({ similarity }) => similarity >= HIGH_SIMILARITY_THRESHOLD)
      .sort((left, right) => right.similarity - left.similarity || left.index - right.index)
      .slice(0, 5)
      .map(({ question, similarity }) => ({ question, similarity }));
  });
}

function similarQuestionCandidates(
  input: string | QuestionSimilarityContent,
  schoolId: string,
  excludeQuestionIds: readonly string[] = [],
): SimilarQuestionCandidate[] {
  return batchSimilarQuestionCandidates([input], schoolId, excludeQuestionIds)[0];
}

export function createDuplicateConfirmationError(candidate: SimilarQuestionCandidate): Error {
  return new Error(
    `发现高度相似题目（相似度 ${(candidate.similarity * 100).toFixed(1)}%，ID：${candidate.question.id}），请先确认使用已有题目或仍然新增`,
  );
}

// 扩展知识点ID列表，将每个知识点替换为其所有同名分身ID
function expandKnowledgePointAliases(
  ids: string[],
  schoolId: string,
  teacherId?: string,
): string[] {
  const expanded = new Set<string>();
  const scopeId = teacherId || schoolId;
  for (const id of ids) {
    for (const aliasId of knowledgeService.getAliasIds(id, scopeId)) {
      expanded.add(aliasId);
    }
  }
  return Array.from(expanded);
}

function matchFilter(q: Question, filter: QuestionFilter, viewerTeacherId?: string): boolean {
  const state = { teachers: db.read("teachers"), currentTeacherId: viewerTeacherId || filter.teacherId || null } as import("../types.js").AppState;
  const viewerId = viewerTeacherId || filter.teacherId;
  const viewer = viewerId ? state.teachers.find((teacher) => teacher.id === viewerId) : undefined;
  if (filter.subject && !(viewer
    ? isSubjectScopedResource(state, viewer, q as unknown as Record<string, unknown>)
    : resourceSubject(state, q as unknown as Record<string, unknown>) === filter.subject)
    && !(filter.ownerSubjectSchoolId !== undefined && q.teacherId === filter.teacherId
      && q.schoolId !== filter.ownerSubjectSchoolId)) return false;
  if (filter.keyword) {
    const keywords = filter.keyword.toLowerCase().split(/\s+/).filter(Boolean);
    const searchFields = filter.searchFields?.length
      ? filter.searchFields
      : ["stem", "analysis", "summary", "referenceTranslation", "remark"] as const;
    const remarkText = [
      q.remark,
      ...(q.remarks?.map((remark) => remark.content) ?? []),
    ].filter(Boolean).join(" ");
    const fieldText = {
      stem: q.stem,
      analysis: q.analysis,
      summary: q.summary ?? "",
      referenceTranslation: q.referenceTranslation ?? "",
      remark: remarkText,
    };
    if (!keywords.every((kw) => searchFields.some((field) => fieldText[field].toLowerCase().includes(kw)))) {
      return false;
    }
  }
  if (filter.ids?.length && !filter.ids.includes(q.id)) return false;
  if (filter.noChapter && (q.chapterIds?.length || 0) > 0) return false;
  if (filter.chapterIds?.length) {
    const logic = filter.chapterLogic || "or";
    if (logic === "and") {
      if (!filter.chapterIds.every((c) => q.chapterIds.includes(c))) return false;
    } else {
      if (!filter.chapterIds.some((c) => q.chapterIds.includes(c))) return false;
    }
  }
  if (filter.noKnowledge && (q.knowledgePointIds?.length || 0) > 0) return false;
  if (filter.knowledgePointIds?.length) {
    const logic = filter.knowledgeLogic || "or";
    if (logic === "and") {
      if (!filter.knowledgePointIds.every((k) => q.knowledgePointIds.includes(k))) return false;
    } else {
      if (!filter.knowledgePointIds.some((k) => q.knowledgePointIds.includes(k))) return false;
    }
  }
  if (filter.noMethod && (q.thoughtMethodIds?.length || 0) > 0) return false;
  if (filter.thoughtMethodIds?.length) {
    const ids = q.thoughtMethodIds || [];
    if ((filter.methodLogic || "or") === "and") {
      if (!filter.thoughtMethodIds.every((id) => ids.includes(id))) return false;
    } else if (!filter.thoughtMethodIds.some((id) => ids.includes(id))) return false;
  }
  if (filter.errorReasonIds?.length) {
    const ids = q.errorReasonIds || [];
    if ((filter.errorReasonLogic || "or") === "and") {
      if (!filter.errorReasonIds.every((id) => ids.includes(id))) return false;
    } else if (!filter.errorReasonIds.some((id) => ids.includes(id))) return false;
  }
  if (filter.difficulty?.length) {
    if (!filter.difficulty.includes(q.difficulty)) return false;
  }
  if (filter.recommendation?.length) {
    if (!filter.recommendation.includes(q.recommendation)) return false;
  }
  if (filter.type?.length) {
    if (!filter.type.includes(q.type)) return false;
  }
  if (filter.teacherId && q.teacherId !== filter.teacherId) return false;
  if (filter.schoolId && q.schoolId !== filter.schoolId) return false;
  if (filter.grade && q.grade !== filter.grade) return false;
  if (filter.schoolYear && q.schoolYear !== filter.schoolYear) return false;
  if (filter.semester && (q.semester || "上学期") !== filter.semester) return false;
  if (filter.sourceType?.length) {
    if (!q.sourceType || !filter.sourceType.includes(q.sourceType)) return false;
  }
  if (filter.category?.length) {
    if (!questionCategories(q).some((category) => filter.category!.includes(category))) return false;
  }
  if (filter.excludeQuestionIds?.length) {
    if (filter.excludeQuestionIds.includes(q.id)) return false;
  }
  return true;
}

function sortQuestions(questions: Question[], sortKey: QuestionSortKey): Question[] {
  const sorted = [...questions];
  switch (sortKey) {
    case "usage":
    case "weakness":
      sorted.sort((a, b) => b.usageCount - a.usageCount);
      break;
    case "recentUse":
      sorted.sort((a, b) => {
        const ta = a.lastUsedAt ? new Date(a.lastUsedAt).getTime() : 0;
        const tb = b.lastUsedAt ? new Date(b.lastUsedAt).getTime() : 0;
        return tb - ta || b.usageCount - a.usageCount;
      });
      break;
    case "recommendation":
      sorted.sort((a, b) => b.recommendation - a.recommendation || b.usageCount - a.usageCount);
      break;
    case "newest":
    default:
      sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      break;
  }
  return sorted;
}

function buildQuestion(teacherId: string, schoolId: string, input: QuestionInput): Question {
  const now = new Date().toISOString();
  const duplicateHash = computeDuplicateHash(input.stem, input.answer, input.options);
  // 扩展知识点ID，关联所有同名分身
  const expandedKpIds = expandKnowledgePointAliases(input.knowledgePointIds, schoolId, teacherId);
  const question: Question = {
    id: genId("q"),
    teacherId,
    schoolId,
    type: input.type,
    stem: input.stem,
    options: input.options,
    answer: input.answer,
    analysis: input.analysis,
    summary: input.summary || "",
    referenceTranslation: input.referenceTranslation?.trim() || undefined,
    board: input.board || "",
    boardImages: input.boardImages ? [...input.boardImages] : [],
    links: input.links?.map((link) => ({ ...link })) || [],
    explanationVideo: input.explanationVideo ? { ...input.explanationVideo } : null,
    listeningAudios: input.listeningAudios?.map((audio) => ({ ...audio })) || [],
    chapterIds: input.chapterIds,
    knowledgePointIds: expandedKpIds,
    grade: input.grade,
    schoolYear: input.schoolYear,
    semester: input.semester || "上学期",
    sourceType: input.sourceType,
    category: input.category,
    categories: input.categories,
    difficulty: input.difficulty,
    recommendation: input.recommendation,
    usageCount: 0,
    remark: input.remark || "",
    isShared: input.isShared ?? false,
    duplicateHash,
    hiddenByExamIds: [],
    createdAt: now,
    updatedAt: now,
  };
  return question;
}

/** Only called by extractService after checking the complete reviewed batch
 * against a consistent library snapshot in the same RPC transaction. */
export function createVerifiedExtractQuestions(
  teacherId: string,
  schoolId: string,
  inputs: readonly QuestionInput[],
): Question[] {
  assertResourceCapacity(teacherId, "question", inputs.length);
  const created = inputs.map((input) => buildQuestion(teacherId, schoolId, input));
  if (created.length) db.update("questions", (list) => [...created.slice().reverse(), ...list]);
  return created;
}

export const questionService = {
  /** A compact dashboard view: never send full question bodies just to render counts. */
  async getDashboardQuestionCounts(
    teacher: TeacherRecord,
    weekStartIso: string,
  ): Promise<{ total: number; weekly: number }> {
    const start = Date.parse(weekStartIso);
    if (!Number.isFinite(start)) throw new Error("无效的统计时间");
    const indexed = await db.getDashboardQuestionCounts(teacher, weekStartIso);
    if (indexed) return indexed;
    const questions = db.read("questions");
    const activeSubject = selectedSubject(teacher);
    const affiliation = teacher.affiliations?.find((item) => item.id === teacher.currentAffiliationId);
    const multiSubject = Array.isArray(affiliation?.subjects) && affiliation.subjects.length > 1;
    const hasOtherSubjects = questions.some((item) =>
      item.teacherId === teacher.id && item.subject && item.subject !== activeSubject);
    const restrictSubject = Boolean(activeSubject && (multiSubject || hasOtherSubjects));
    const state = { teachers: [teacher] } as import("../types.js").AppState;
    let total = 0;
    let weekly = 0;
    for (const question of questions) {
      if (question.teacherId !== teacher.id) continue;
      if (restrictSubject && resourceSubject(state, question as unknown as Record<string, unknown>) !== activeSubject) continue;
      total++;
      if (question.createdAt && Date.parse(question.createdAt) >= start) weekly++;
    }
    return { total, weekly };
  },

  async listQuestions(filter: QuestionFilter = {}): Promise<Question[]> {
    const indexed = filter.subject ? null : await db.searchQuestions(filter);
    if (indexed) return withCurrentUsageCounts(indexed);
    await delay(300);
    const all = db.read("questions");
    return withCurrentUsageCounts(all.filter((q) => matchFilter(q, filter)));
  },

  async listQuestionPage(
    filter: QuestionFilter = {},
    page = 1,
    pageSize = 20,
    sortKey: QuestionSortKey = "newest",
    teacher: TeacherRecord,
    criteria?: QuestionPageCriteria,
  ): Promise<{ items: Question[]; total: number; directoryNames: QuestionPageDirectoryNames; directoryFacets?: QuestionDirectoryFacet[] }> {
    const requiresCurrentUsageSort = sortKey === "usage" || sortKey === "weakness";
    const onlyIndexedCriteria = !criteria || (Object.keys(criteria).every((key) => key === "directory") && criteria.directory);
    if (onlyIndexedCriteria && !requiresCurrentUsageSort && (!filter.subject || filter.teacherId)) {
      const indexed = await db.searchQuestionPage(filter, page, pageSize, sortKey, teacher.id, criteria?.directory);
      if (indexed) {
        const facetNames = indexed.directoryFacets?.map((facet) => ({
          chapterIds: criteria?.directory?.kind === "chapter" ? [facet.id] : [],
          knowledgePointIds: criteria?.directory?.kind === "knowledge" ? [facet.id] : [],
          thoughtMethodIds: criteria?.directory?.kind === "method" ? [facet.id] : [],
        } as Question));
        return {
          ...indexed,
          items: withCurrentUsageCounts(indexed.items),
          directoryNames: questionDirectoryNames(teacher.id, [...indexed.items, ...(facetNames || [])]),
        };
      }
    }

    const data = filter.subject && !filter.ids?.length
      ? (db.read("questions") as Question[]).filter((question) => matchFilter(question, filter, teacher.id))
      : await this.listQuestions(filter);
    const answered = Array.isArray(criteria?.answeredOnlyIds) ? new Set(criteria.answeredOnlyIds) : null;
    const only = Array.isArray(criteria?.onlyQuestionIds) ? new Set(criteria.onlyQuestionIds) : null;
    let visible = data.filter((question) => (question.teacherId === teacher.id || question.isShared)
      && (!answered || answered.has(question.id))
      && (!only || only.has(question.id)));
    const directory = criteria?.directory;
    const kinds: QuestionDirectoryKind[] = ["chapter", "knowledge", "method"];
    const kind = directory && kinds.includes(directory.kind) ? directory.kind : undefined;
    const idsFor = (q: Question) =>
      kind === "chapter" ? q.chapterIds || [] : kind === "knowledge" ? q.knowledgePointIds || [] : q.thoughtMethodIds || [];
    const baseIds = kind === "chapter" ? filter.chapterIds : kind === "knowledge" ? filter.knowledgePointIds : filter.thoughtMethodIds;
    const active = Boolean(kind && baseIds?.length);
    const requiredIds = active && Array.isArray(directory?.requiredIds) ? directory.requiredIds : [];
    if (requiredIds.length) {
      visible = visible.filter((q) => requiredIds.every((id) => idsFor(q).includes(id)));
    }
    let sorted: Question[];
    if (criteria?.trainingStatus === "trained" || criteria?.trainingStatus === "untrained") {
      const mastery = new Map((criteria.mastery || []).map((item) => [item.knowledgePointId, item]));
      const trained = (item: NonNullable<QuestionPageCriteria["mastery"]>[number]) =>
        item.totalAttempts > 0 || (item.doneCount ?? 0) > 0;
      const rate = (question: Question) => Math.min(...question.knowledgePointIds.flatMap((id) => {
        const item = mastery.get(id);
        return item && trained(item) ? [item.totalAttempts > 0 ? item.correctRate : 2] : [];
      }));
      if (criteria.trainingStatus === "trained") {
        visible = visible.filter((question) => rate(question) !== Infinity);
        sorted = visible.sort((a, b) => rate(a) - rate(b) || a.difficulty - b.difficulty || b.recommendation - a.recommendation);
      } else {
        sorted = visible.filter((question) => question.knowledgePointIds.some((id) => {
          const item = mastery.get(id);
          return item && !trained(item);
        })).sort((a, b) => a.difficulty - b.difficulty || b.recommendation - a.recommendation);
      }
    } else if (criteria?.weakness && sortKey === "weakness") {
      const weakness = new Map(criteria.weakness);
      sorted = visible.sort((a, b) => (weakness.get(b.id) ?? 0) - (weakness.get(a.id) ?? 0) || b.recommendation - a.recommendation);
    } else {
      sorted = sortQuestions(visible, sortKey);
    }
    let directoryFacets: QuestionDirectoryFacet[] | undefined;
    if (active) {
      const selected = new Set([...(baseIds || []), ...requiredIds]);
      const counts = new Map<string, number>();
      const sizes = new Map<string, number>();
      for (const q of sorted) {
        const others = [...new Set(idsFor(q))].filter((id) => !selected.has(id));
        sizes.set(q.id, others.length);
        for (const id of others) counts.set(id, (counts.get(id) || 0) + 1);
      }
      directoryFacets = [...counts].map(([id, count]) => ({ id, count }))
        .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
      if (directory?.preferFewer) sorted.sort((a, b) => sizes.get(a.id)! - sizes.get(b.id)!);
    }
    const safePageSize = Math.max(1, Math.min(200, Math.floor(pageSize) || 20));
    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / safePageSize));
    const safePage = Math.max(1, Math.min(totalPages, Math.floor(page) || 1));
    const start = (safePage - 1) * safePageSize;
    const items = sorted.slice(start, start + safePageSize);
    return {
      items, total,
      directoryNames: questionDirectoryNames(teacher.id, directoryFacets ? sorted : items),
      ...(directoryFacets ? { directoryFacets } : {}),
    };
  },

  async getQuestionsByIds(ids: string[], teacher: TeacherRecord): Promise<Question[]> {
    if (!Array.isArray(ids) || ids.length > 200 || ids.some((id) => typeof id !== "string" || !id)) throw new Error("批量题目 ID 无效");
    const uniqueIds = [...new Set(ids)];
    if (!uniqueIds.length) return [];
    const indexed = await db.searchQuestions({ ids: uniqueIds });
    const questions = (indexed || db.read("questions").filter((question: Question) => uniqueIds.includes(question.id))) as Question[];
    const state = { teachers: db.read("teachers"), currentTeacherId: teacher.id } as import("../types.js").AppState;
    const byId = new Map(questions.filter((question) => (question.teacherId === teacher.id
      ? isSubjectScopedResource(state, teacher, question as unknown as Record<string, unknown>)
      : question.isShared === true)).map((question) => [question.id, question]));
    return withCurrentUsageCounts(uniqueIds.flatMap((id) => {
      const question = byId.get(id);
      return question ? [question] : [];
    }));
  },

  async getQuestion(id: string): Promise<Question | null> {
    await delay(150);
    const question = db.read("questions").find((q) => q.id === id);
    if (!question) return null;
    return withCurrentUsageCount(question, currentQuestionUsageCounts());
  },

  /**
   * 查重：检测题库中是否已存在相同题目（基于题干+选项+答案的哈希）
   * 返回匹配的已有题目列表
   */
  async checkDuplicate(
    stem: string,
    answer: string,
    options?: string[],
    schoolId?: string,
  ): Promise<Question[]> {
    const hash = computeDuplicateHash(stem, answer, options);
    return db
      .read("questions")
      .filter((q) => {
        if (q.duplicateHash !== hash) return false;
        // 如果指定了学校，只查本校和共享题目
        if (schoolId && q.schoolId !== schoolId && !q.isShared) return false;
        return true;
      });
  },

  async findSimilarQuestionsBatch(
    inputs: Array<string | QuestionSimilarityContent>,
    schoolId: string,
  ): Promise<SimilarQuestionCandidate[][]> {
    return batchSimilarQuestionCandidates(inputs, schoolId);
  },

  async findSimilarQuestions(
    stem: string,
    schoolId: string,
    excludeQuestionId?: string,
    options?: string[],
  ): Promise<SimilarQuestionCandidate[]> {
    await delay(100);
    return similarQuestionCandidates(
      { stem, options },
      schoolId,
      excludeQuestionId ? [excludeQuestionId] : [],
    );
  },

  async createQuestion(
    teacherId: string,
    schoolId: string,
    input: QuestionInput,
    excludeDuplicateQuestionIds: readonly string[] = [],
  ): Promise<Question> {
    await delay(400);
    maybeThrowError();
    assertResourceCapacity(teacherId, "question");
    const similar = similarQuestionCandidates(
      input,
      schoolId,
      excludeDuplicateQuestionIds,
    );
    if (similar.length > 0 && input.duplicateDecision !== "add") {
      throw createDuplicateConfirmationError(similar[0]);
    }
    const question = buildQuestion(teacherId, schoolId, input);
    db.update("questions", (list) => [question, ...list]);
    return question;
  },

  async adaptQuestion(id: string, input: QuestionAdaptationInput): Promise<Question> {
    await delay(300);
    maybeThrowError();
    const source = db.read("questions").find((question) => question.id === id);
    if (!source) throw new Error("题目不存在");
    assertResourceCapacity(source.teacherId, "question");

    const adaptedFields: QuestionAdaptationInput = {
      stem: input.stem.trim(),
      answer: input.answer.trim(),
      analysis: input.analysis.trim(),
      summary: input.summary.trim(),
    };
    const fieldLabels: Record<keyof QuestionAdaptationInput, string> = {
      stem: "题干",
      answer: "答案",
      analysis: "解析",
      summary: "总结",
    };
    const emptyField = (Object.keys(adaptedFields) as Array<keyof QuestionAdaptationInput>)
      .find((field) => !adaptedFields[field]);
    if (emptyField) throw new Error(`${fieldLabels[emptyField]}不能为空`);

    const unchangedFields = (Object.keys(adaptedFields) as Array<keyof QuestionAdaptationInput>)
      .filter((field) => adaptedFields[field] === String(source[field] ?? "").trim());
    if (unchangedFields.length > 0) {
      throw new Error(`请同步修改${unchangedFields.map((field) => fieldLabels[field]).join("、")}`);
    }

    const now = new Date().toISOString();
    const adapted: Question = {
      ...structuredClone(source),
      id: genId("q"),
      ...adaptedFields,
      usageCount: 0,
      lastUsedAt: undefined,
      duplicateHash: computeDuplicateHash(
        adaptedFields.stem,
        adaptedFields.answer,
        source.options,
      ),
      hiddenByExamIds: [],
      sameQuestionGroupId: undefined,
      sameQuestionDonationIds: undefined,
      createdAt: now,
      updatedAt: now,
    };
    db.update("questions", (list) => [adapted, ...list]);
    return adapted;
  },

  async updateQuestion(
    id: string,
    patch: Partial<Question>,
    duplicateDecision?: "add",
  ): Promise<Question> {
    await delay(300);
    maybeThrowError();
    const existing = db.read("questions").find((question) => question.id === id);
    if (!existing) throw new Error("题目不存在");
    assertQuestionBankItemEditable(id, patch);
    if ((patch.stem !== undefined && patch.stem !== existing.stem)
      || (patch.options !== undefined && JSON.stringify(patch.options) !== JSON.stringify(existing.options))) {
      const similar = similarQuestionCandidates({ stem: patch.stem ?? existing.stem, options: patch.options ?? existing.options }, existing.schoolId, [id]);
      if (similar.length > 0 && duplicateDecision !== "add") {
        throw createDuplicateConfirmationError(similar[0]);
      }
    }
    let updated: Question | null = null;
    db.update("questions", (list) =>
      list.map((q) => {
        if (q.id === id) {
          // 如果更新了知识点ID，扩展为所有同名分身
          const finalPatch = { ...patch };
          delete finalPatch.sameQuestionGroupId;
          delete finalPatch.sameQuestionDonationIds;
          if (finalPatch.knowledgePointIds) {
            finalPatch.knowledgePointIds = expandKnowledgePointAliases(
              finalPatch.knowledgePointIds,
              q.schoolId,
              q.teacherId,
            );
          }
          if (
            finalPatch.stem !== undefined
            || finalPatch.answer !== undefined
            || finalPatch.options !== undefined
          ) {
            finalPatch.duplicateHash = computeDuplicateHash(
              finalPatch.stem ?? q.stem,
              finalPatch.answer ?? q.answer,
              finalPatch.options ?? q.options,
            );
          }
          updated = { ...q, ...finalPatch, updatedAt: new Date().toISOString() };
          return updated;
        }
        return q;
      }),
    );
    if (!updated) throw new Error("题目不存在");
    return updated;
  },

  async markSameQuestion(questionId: string, otherQuestionId: string, teacherId: string): Promise<Question> {
    const all = db.read("questions") as Question[];
    const owned = all.find((q) => q.id === questionId && q.teacherId === teacherId);
    if (!owned) throw new Error("无权标记此题目");
    const other = all.find((q) => q.id === otherQuestionId &&
      (q.schoolId === owned.schoolId || q.isShared));
    if (!other || other.id === owned.id) throw new Error("要关联的题目不存在或无权访问");
    if (questionContentSimilarity(owned, other) < HIGH_SIMILARITY_THRESHOLD) {
      throw new Error("仅高度相似的题目可以标记为同一题");
    }
    linkSameQuestions(owned, other);
    return (db.read("questions") as Question[]).find((q) => q.id === questionId)!;
  },

  async getSameQuestionKnowledgeSuggestions(questionId: string, teacherId: string): Promise<Array<{ id: string; name: string }>> {
    const questions = db.read("questions") as Question[];
    const question = questions.find((q) => q.id === questionId && q.teacherId === teacherId);
    if (!question || !question.sameQuestionGroupId) return [];
    const relatives = questions.filter((q) => q.id !== question.id
      && q.sameQuestionGroupId === question.sameQuestionGroupId
      && (q.schoolId === question.schoolId || q.isShared));
    const donations = ((db.read("shareRecords") || []) as Array<{
      resourceType: string; resourceSnapshot?: Question;
      directorySnapshot?: { knowledgePoints: Array<{ name: string; selected: boolean }> };
    }>).filter((record) => record.resourceType === "question" &&
      record.resourceSnapshot?.sameQuestionGroupId === question.sameQuestionGroupId);
    const donatedNames = new Set(donations.flatMap((record) =>
      record.directorySnapshot?.knowledgePoints.filter((entry) => entry.selected).map((entry) => entry.name.trim()) || []));
    const allPoints = [...(db.read("knowledgePoints") || []), ...(db.read("schoolKnowledgePoints") || [])] as Array<{
      id: string; name: string; schoolId: string;
    }>;
    const names = new Set(allPoints.filter((point) =>
      relatives.some((relative) => relative.knowledgePointIds.includes(point.id)))
      .map((point) => point.name.trim()).filter(Boolean));
    for (const name of donatedNames) names.add(name);
    return allPoints.filter((point) =>
      point.schoolId === question.schoolId && names.has(point.name.trim())
      && !question.knowledgePointIds.includes(point.id))
      .map(({ id, name }) => ({ id, name }));
  },

  async deleteQuestion(id: string): Promise<void> {
    await delay(200);
    db.update("questions", (list) => list.filter((q) => q.id !== id));
  },

  async addRemark(questionId: string, content: string): Promise<QuestionRemark> {
    await delay(200);
    const now = new Date().toISOString();
    const remark: QuestionRemark = {
      id: genId("rm"),
      content,
      createdAt: now,
      updatedAt: now,
    };
    let added: QuestionRemark | null = null;
    db.update("questions", (list) =>
      list.map((q) => {
        if (q.id === questionId) {
          const existingRemarks = q.remarks?.length
            ? q.remarks
            : q.remark.trim()
              ? [{
                  id: genId("rm"),
                  content: q.remark,
                  createdAt: q.updatedAt || q.createdAt || now,
                  updatedAt: q.updatedAt || q.createdAt || now,
                }]
              : [];
          const remarks = [...existingRemarks, remark];
          added = remark;
          return { ...q, remarks, remark: content, updatedAt: now };
        }
        return q;
      }),
    );
    if (!added) throw new Error("题目不存在");
    return added;
  },

  async updateRemark(questionId: string, remarkId: string, content: string): Promise<QuestionRemark> {
    await delay(200);
    const now = new Date().toISOString();
    let updated: QuestionRemark | null = null;
    db.update("questions", (list) =>
      list.map((q) => {
        if (q.id === questionId) {
          const remarks = (q.remarks || []).map((r) => {
            if (r.id === remarkId) {
              updated = { ...r, content, updatedAt: now };
              return updated;
            }
            return r;
          });
          return {
            ...q,
            remarks,
            remark: remarks[remarks.length - 1]?.content || "",
            updatedAt: now,
          };
        }
        return q;
      }),
    );
    if (!updated) throw new Error("备注不存在");
    return updated;
  },

  async deleteRemark(questionId: string, remarkId: string): Promise<void> {
    await delay(200);
    db.update("questions", (list) =>
      list.map((q) => {
        if (q.id === questionId) {
          const remarks = (q.remarks || []).filter((r) => r.id !== remarkId);
          const latestRemark = remarks[remarks.length - 1];
          return {
            ...q,
            remarks,
            remark: latestRemark?.content || "",
            updatedAt: new Date().toISOString(),
          };
        }
        return q;
      }),
    );
  },

  async batchImport(
    teacherId: string,
    schoolId: string,
    questions: QuestionInput[],
  ): Promise<Question[]> {
    await delay(800);
    maybeThrowError();
    assertResourceCapacity(teacherId, "question", questions.length);
    const acceptedQuestions: QuestionInput[] = [];
    for (const input of questions) {
      const existingSimilar = similarQuestionCandidates(input, schoolId)[0];
      const batchSimilar = acceptedQuestions.find(
        (accepted) => questionContentSimilarity(input, accepted) >= HIGH_SIMILARITY_THRESHOLD,
      );
      if ((existingSimilar || batchSimilar) && input.duplicateDecision !== "add") {
        if (existingSimilar) throw createDuplicateConfirmationError(existingSimilar);
        throw new Error("本次导入中存在高度相似题目，请先确认是否仍然新增");
      }
      acceptedQuestions.push(input);
    }
    const now = new Date().toISOString();
    const created: Question[] = questions.map((input) => ({
      id: genId("q"),
      teacherId,
      schoolId,
      type: input.type,
      stem: input.stem,
      options: input.options,
      answer: input.answer,
      analysis: input.analysis,
      summary: input.summary || "",
      board: input.board || "",
      boardImages: input.boardImages ? [...input.boardImages] : [],
      links: input.links?.map((link) => ({ ...link })) || [],
      explanationVideo: input.explanationVideo ? { ...input.explanationVideo } : null,
      listeningAudios: input.listeningAudios?.map((audio) => ({ ...audio })) || [],
      chapterIds: input.chapterIds,
      knowledgePointIds: expandKnowledgePointAliases(input.knowledgePointIds, schoolId, teacherId),
      grade: input.grade,
      schoolYear: input.schoolYear,
      semester: input.semester || "上学期",
      sourceType: input.sourceType,
      category: input.category,
      categories: input.categories,
      difficulty: input.difficulty,
      recommendation: input.recommendation,
      usageCount: 0,
      remark: input.remark || "",
      isShared: input.isShared ?? false,
      duplicateHash: computeDuplicateHash(input.stem, input.answer, input.options),
      hiddenByExamIds: [],
      createdAt: now,
      updatedAt: now,
    }));
    db.update("questions", (list) => [...created, ...list]);
    return created;
  },

  async incrementUsage(questionId: string): Promise<void> {
    recordQuestionUsage([questionId]);
  },
};
