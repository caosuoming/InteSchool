// @vitest-environment node

import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { DatabaseStore } from "./database.js";
import type { AppState, TeacherRecord } from "./types.js";
import type { ExamPaper, Lecture } from "../src/types/index.js";

function storeWith(sql: PGlite, stateCache: AppState): DatabaseStore {
  return Object.assign(Object.create(DatabaseStore.prototype), {
    sql, stateCache, questionPageCursors: new Map(),
  }) as DatabaseStore;
}

const teacher = {
  id: "teacher-1", schoolId: "school-1", subject: "数学", affiliations: [],
} as TeacherRecord;

async function schema(sql: PGlite): Promise<void> {
  await sql.exec(`CREATE TABLE app_records (
    collection text NOT NULL, id text NOT NULL, school_id text, owner_id text,
    data_json jsonb NOT NULL, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
  )`);
}

async function insertDocuments(sql: PGlite, collection: "examPapers" | "lectures", count: number): Promise<void> {
  for (let index = 0; index < count; index++) {
    const id = `${collection}-${index}`;
    const common = {
      id, teacherId: teacher.id, schoolId: teacher.schoolId, title: `资源 ${index}`,
      description: "摘要", chapterIds: ["chapter-1"], knowledgePointIds: [], grade: "高一",
      schoolYear: "2026-2027", createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
      updatedAt: new Date(Date.UTC(2026, 0, 2, 0, 0, index)).toISOString(),
    };
    const record = collection === "examPapers" ? {
      ...common, duration: 90, totalScore: 100, status: "draft",
      questions: [{ id: `${id}-q`, questionId: "question-1", stem: "x".repeat(2000), answer: "答案", analysis: "y".repeat(1000), score: 5, type: "short" }],
    } : {
      ...common, classIds: [], studentIds: [], version: 1, status: "draft",
      sections: [{ id: "section-1", title: "正文", type: "text", content: "z".repeat(20000), children: [] }],
      contentBlocks: [{ id: "block-1", type: "text", content: "b".repeat(20000) }],
    };
    await sql.query(`INSERT INTO app_records VALUES ($1, $2, 'school-1', $3, $4::jsonb, $5, $5)`, [
      collection, id, teacher.id, JSON.stringify(record), record.updatedAt,
    ]);
  }
}

describe("resource list SQL pagination and projections", () => {
  it("pages 500 papers without question bodies, with related copies and SQL counts", async () => {
    const sql = new PGlite();
    try {
      await schema(sql);
      await insertDocuments(sql, "examPapers", 500);
      await sql.query(`INSERT INTO app_records VALUES ('examPapers', 'copy-1', 'school-1', $1, $2::jsonb, now(), now())`, [
        teacher.id, JSON.stringify({
          id: "copy-1", teacherId: teacher.id, schoolId: teacher.schoolId, title: "拆解稿",
          isExtractCopy: true, sourceResourceId: "examPapers-499", chapterIds: [], knowledgePointIds: [],
          questions: [{ id: "q", stem: "x".repeat(10000), answer: "secret", analysis: "secret" }],
          createdAt: "2026-01-01", updatedAt: "2026-01-01",
        }),
      ]);
      const store = storeWith(sql, { teachers: [teacher], currentTeacherId: null });
      const started = performance.now();
      const page = await store.searchResourcePage("examPapers", { teacherId: teacher.id }, 1, 20, "updated", teacher);
      const elapsed = performance.now() - started;
      expect(page.total).toBe(500);
      expect(page.items).toHaveLength(20);
      expect(page.items[0].id).toBe("examPapers-499");
      expect((page.items[0] as ExamPaper).questions).toEqual([]);
      expect((page.items[0] as ExamPaper).questionCount).toBe(1);
      expect(page.relatedItems?.map((item) => item.id)).toEqual(["copy-1"]);
      expect(page.directoryCounts?.["chapter-1"]).toHaveLength(500);
      const bytes = Buffer.byteLength(JSON.stringify(page));
      expect(bytes).toBeLessThan(50_000);
      expect(JSON.stringify(page)).not.toContain("secret");
      expect(elapsed).toBeLessThan(1000);
      console.info(`500 份试卷分页响应：${bytes} bytes，${elapsed.toFixed(1)}ms`);
      expect((await store.searchResourcePage("examPapers", {}, 2, 20, "updated", teacher)).items.map((item) => item.id)).toContain("examPapers-479");
      await expect(store.searchResourcePage("examPapers", {}, 1.5, 20, "updated", teacher)).rejects.toThrow("分页参数无效");
    } finally { await sql.close(); }
  });

  it("pages 1492 lectures and 459 documents without bodies, and keeps recent four drafts bounded", async () => {
    const sql = new PGlite();
    try {
      await schema(sql);
      await insertDocuments(sql, "lectures", 1492);
      for (let index = 0; index < 459; index++) {
        const id = `doc-${index}`;
        await sql.query(`INSERT INTO app_records VALUES ('documents', $1, 'school-1', $2, $3::jsonb, now(), now())`, [
          id, teacher.id, JSON.stringify({ id, teacherId: teacher.id, schoolId: teacher.schoolId, fileName: `${id}.pdf`,
            fileType: "pdf", fileSize: 100, status: "recognized", createdAt: "2026-01-01",
            sections: [{ id: "s", title: "正文", content: "x".repeat(20000), level: 1, children: [] }] }),
        ]);
      }
      const store = storeWith(sql, { teachers: [teacher], currentTeacherId: null });
      const started = performance.now();
      const page = await store.searchResourcePage("lectures", {}, 1, 20, "updated", teacher);
      const bytes = Buffer.byteLength(JSON.stringify(page));
      expect(page.total).toBe(1492);
      expect(page.items).toHaveLength(20);
      expect((page.items[0] as Lecture).sections).toEqual([]);
      expect((page.items[0] as Lecture).contentBlocks).toBeUndefined();
      expect((page.items[0] as Lecture).sectionCount).toBe(1);
      expect(bytes).toBeLessThan(50_000);
      expect(performance.now() - started).toBeLessThan(1000);
      const documents = await store.searchResourcePage("documents", {}, 1, 20, "created", teacher);
      expect(documents.total).toBe(459);
      expect((documents.items[0] as import("../src/types/index.js").DocumentRecord).sections).toEqual([]);
      expect(Buffer.byteLength(JSON.stringify(documents))).toBeLessThan(30_000);
      const summary = await store.getDashboardLectureSummary(teacher, "2025-12-31T00:00:00Z");
      expect(summary.total).toBe(1492);
      expect(summary.recent).toHaveLength(4);
      expect(Buffer.byteLength(JSON.stringify(summary))).toBeLessThan(10_000);
      console.info(`1492 份讲义分页响应：${bytes} bytes，${(performance.now() - started).toFixed(1)}ms；recent=${summary.recent.length}`);
    } finally { await sql.close(); }
  });

  it("filters answer sheets by revision, publication and recycle bin in SQL", async () => {
    const sql = new PGlite();
    try {
      await schema(sql);
      for (const [id, published, revision, deleted] of [
        ["published", true, true, false], ["unpublished", false, true, false],
        ["missing-revision", true, false, false], ["recycled", true, true, true],
      ] as const) {
        const timestamp = new Date().toISOString();
        await sql.query(`INSERT INTO app_records VALUES ('examPapers', $1, 'school-1', $2, $3::jsonb, now(), now())`, [
          id, teacher.id, JSON.stringify({ id, teacherId: teacher.id, schoolId: teacher.schoolId, title: id,
            chapterIds: [], knowledgePointIds: [], questions: [{ stem: "x".repeat(10000) }],
            hasAnswerSheet: true, answerSheetRevisionId: revision ? "rev-1" : undefined,
            answerSheetPublishedAt: published ? timestamp : undefined, deletedAt: deleted ? timestamp : undefined,
            createdAt: timestamp, updatedAt: timestamp }),
        ]);
      }
      const store = storeWith(sql, { teachers: [teacher], currentTeacherId: null });
      const started = performance.now();
      const result = await store.searchResourcePage("answerSheets", {}, 1, 20, "updated", teacher);
      expect(result.items.map((item) => item.id)).toEqual(["published"]);
      expect(result.total).toBe(1);
      expect(performance.now() - started).toBeLessThan(100);
      expect(JSON.stringify(result)).not.toContain("x".repeat(1000));
    } finally { await sql.close(); }
  });

  it("aggregates dashboard question counts in SQL without reading question bodies", async () => {
    const sql = new PGlite();
    try {
      await schema(sql);
      for (let index = 0; index < 25000; index++) {
        await sql.query(`INSERT INTO app_records VALUES ('questions', $1, 'school-1', $2, $3::jsonb, $4, now())`, [
          `question-${index}`, teacher.id, JSON.stringify({ id: `question-${index}`, stem: "x".repeat(1000) }),
          index < 100 ? "2026-01-02T00:00:00Z" : "2025-01-01T00:00:00Z",
        ]);
      }
      const store = storeWith(sql, { teachers: [teacher], currentTeacherId: null });
      expect(await store.getDashboardQuestionCounts(teacher, "2026-01-01T00:00:00Z")).toEqual({ total: 25000, weekly: 100 });
    } finally { await sql.close(); }
  });
});
