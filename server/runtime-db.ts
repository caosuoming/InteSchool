import { AsyncLocalStorage } from "node:async_hooks";
import type { Question, QuestionDirectoryFacet, QuestionFilter, QuestionPageCriteria, ResourceFilter, ResourceSortKey } from "../src/types/index.js";
import type { ResourceCollection, ResourcePageResult } from "./resource-page.js";
import type { TeacherRecord } from "./types.js";
import type { AppState, StoredFile } from "./types.js";

export type QuestionSortKey = "usage" | "weakness" | "recommendation" | "newest" | "recentUse";

export interface QuestionPage {
  items: Question[];
  total: number;
  directoryFacets?: QuestionDirectoryFacet[];
}

export interface SchoolQuestionStat {
  questionId: string;
  scoreRate: number | null;
  studentCount: number;
}

interface DatabaseQueryBackend {
  searchQuestions?(filter?: QuestionFilter): Promise<Question[]>;
  searchQuestionPage?(
    filter: QuestionFilter,
    page: number,
    pageSize: number,
    sortKey: QuestionSortKey,
    teacherId: string,
    directory?: QuestionPageCriteria["directory"],
  ): Promise<QuestionPage>;
  searchResourcePage?(
    collection: ResourceCollection,
    filter: ResourceFilter,
    page: number,
    pageSize: number,
    sortKey: ResourceSortKey,
    teacher: TeacherRecord,
  ): Promise<ResourcePageResult>;
  getDashboardQuestionCounts?(teacher: TeacherRecord, weekStartIso: string): Promise<{ total: number; weekly: number }>;
  getDashboardLectureSummary?(teacher: TeacherRecord, weekStartIso: string): Promise<import("../src/types/index.js").DashboardLectureSummary>;
  saveGeneratedCover?(file: StoredFile, png: Buffer): Promise<void>;
  getSchoolQuestionStats?(
    schoolId: string,
    questionIds: string[],
    teacherId: string,
  ): Promise<SchoolQuestionStat[]>;
}

interface RuntimeDatabaseContext {
  state: AppState;
  backend?: DatabaseQueryBackend;
}

const stateStorage = new AsyncLocalStorage<RuntimeDatabaseContext>();

function currentContext(): RuntimeDatabaseContext {
  const context = stateStorage.getStore();
  if (!context) throw new Error("业务数据库上下文未初始化");
  return context;
}

function currentState(): AppState {
  return currentContext().state;
}

export function runWithState<T>(state: AppState, fn: () => T, backend?: DatabaseQueryBackend): T {
  return stateStorage.run({ state, backend }, fn);
}

export function computeDuplicateHash(stem: string, answer: string, options?: string[]): string {
  const normalize = (value: string) => value
    .replace(/\s+/g, "")
    .replace(/[，。、；：！？“”"'（）()【】]/g, "")
    .replaceAll("[", "")
    .replaceAll("]", "")
    .toLowerCase();
  const content = [normalize(stem), options?.map(normalize).join("|") || "", normalize(answer)].join("::");
  let hash = 5381;
  for (let index = 0; index < content.length; index += 1) {
    hash = ((hash << 5) + hash + content.charCodeAt(index)) & 0xffffffff;
  }
  return `qh${Math.abs(hash).toString(36)}`;
}

export const db = {
  init(): void {},
  read(key: string): any {
    return currentState()[key];
  },
  write(key: string, value: any): void {
    currentState()[key] = value;
  },
  update(key: string, updater: (value: any) => any): void {
    const state = currentState();
    state[key] = updater(state[key]);
  },
  reset(): void {
    throw new Error("生产环境不支持通过业务服务重置数据库");
  },
  /** Mutable state only for domain mutations inside runWithState; queries use backend indexes. */
  readState(): AppState {
    return currentState();
  },
  snapshot(): AppState {
    return structuredClone(currentState());
  },
  async searchQuestions(filter: QuestionFilter = {}): Promise<Question[] | null> {
    const backend = currentContext().backend;
    return backend?.searchQuestions ? backend.searchQuestions(filter) : null;
  },
  async searchQuestionPage(
    filter: QuestionFilter,
    page: number,
    pageSize: number,
    sortKey: QuestionSortKey,
    teacherId: string,
    directory?: QuestionPageCriteria["directory"],
  ): Promise<QuestionPage | null> {
    const backend = currentContext().backend;
    return backend?.searchQuestionPage
      ? backend.searchQuestionPage(filter, page, pageSize, sortKey, teacherId, directory)
      : null;
  },
  async searchResourcePage(
    collection: ResourceCollection,
    filter: ResourceFilter,
    page: number,
    pageSize: number,
    sortKey: ResourceSortKey,
    teacher: TeacherRecord,
  ): Promise<ResourcePageResult | null> {
    const backend = currentContext().backend;
    return backend?.searchResourcePage
      ? backend.searchResourcePage(collection, filter, page, pageSize, sortKey, teacher)
      : null;
  },
  async getDashboardQuestionCounts(teacher: TeacherRecord, weekStartIso: string): Promise<{ total: number; weekly: number } | null> {
    return currentContext().backend?.getDashboardQuestionCounts?.(teacher, weekStartIso) || null;
  },
  async getDashboardLectureSummary(teacher: TeacherRecord, weekStartIso: string): Promise<import("../src/types/index.js").DashboardLectureSummary | null> {
    return currentContext().backend?.getDashboardLectureSummary?.(teacher, weekStartIso) || null;
  },
  async saveGeneratedCover(file: StoredFile, png: Buffer): Promise<void> {
    const backend = currentContext().backend;
    if (!backend?.saveGeneratedCover) throw new Error("封面存储未配置");
    return backend.saveGeneratedCover(file, png);
  },

  async getSchoolQuestionStats(
    schoolId: string,
    questionIds: string[],
    teacherId: string,
  ): Promise<SchoolQuestionStat[] | null> {
    const backend = currentContext().backend;
    return backend?.getSchoolQuestionStats
      ? backend.getSchoolQuestionStats(schoolId, questionIds, teacherId)
      : null;
  },
};
