// @vitest-environment node

import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { DatabaseStore } from "./database.js";
import type { AppState } from "./types.js";

function storeWith(sql: PGlite): DatabaseStore {
  return Object.assign(Object.create(DatabaseStore.prototype), {
    sql,
    stateCache: { teachers: [] } as AppState,
    questionPageCursors: new Map(),
  }) as DatabaseStore;
}

async function schema(sql: PGlite): Promise<void> {
  await sql.exec(`CREATE TABLE app_records (
    collection text NOT NULL, id text NOT NULL, school_id text, owner_id text,
    data_json jsonb NOT NULL, created_at timestamptz NOT NULL, updated_at timestamptz
  )`);
}

describe("resource SQL performance paths", () => {
  it("aggregates school stats without scanning answers in JavaScript", async () => {
    const sql = new PGlite();
    try {
      await schema(sql);
      const question = async (id: string, owner = "teacher-1", shared = false) => {
        await sql.query("INSERT INTO app_records VALUES ('questions', $1, 'school-2', $2, $3::jsonb, now(), now())",
          [id, owner, JSON.stringify({ id, isShared: shared })]);
      };
      await question("private"); await question("shared", "teacher-2", true); await question("hidden", "teacher-2");
      for (const [id, schoolId] of [["student-1", "school-1"], ["student-2", "school-1"], ["outside", "school-2"]]) {
        await sql.query("INSERT INTO app_records VALUES ('students', $1, $2, NULL, $3::jsonb, now(), now())",
          [id, schoolId, JSON.stringify({ id, schoolId })]);
      }
      const answers = [
        ["old", "student-1", "shared", "wrong", "2026-01-01"],
        ["new", "student-1", "shared", "correct", "2026-01-03"],
        ["partial", "student-2", "shared", "partial", "2026-01-02"],
        ["done", "student-2", "shared", "done", "2026-01-04"],
        ["outside", "outside", "shared", "wrong", "2026-01-05"],
        ["private", "student-1", "private", "correct", "2026-01-01"],
        ["forbidden", "student-1", "hidden", "correct", "2026-01-01"],
      ];
      for (const [id, studentId, questionId, score, answeredAt] of answers) {
        await sql.query("INSERT INTO app_records VALUES ('answerRecords', $1, 'school-1', NULL, $2::jsonb, $3, $3)",
          [id, JSON.stringify({ id, studentId, questionId, score, answeredAt }), answeredAt]);
      }
      const stats = await storeWith(sql).getSchoolQuestionStats("school-1", ["private", "shared", "hidden"], "teacher-1");
      expect(stats).toEqual(expect.arrayContaining([
        { questionId: "private", scoreRate: 1, studentCount: 1 },
        { questionId: "shared", scoreRate: 0.75, studentCount: 2 },
      ]));
      expect(stats).toHaveLength(2);
      await sql.query("INSERT INTO app_records VALUES ('answerRecords', 'old-inserted-last', 'school-1', NULL, $1::jsonb, now(), now())",
        [JSON.stringify({ id: "old-inserted-last", studentId: "student-1", questionId: "private", score: "wrong", answeredAt: "2025-01-01T00:00:00Z" })]);
      expect((await storeWith(sql).getSchoolQuestionStats("school-1", ["private"], "teacher-1"))[0].scoreRate).toBe(1);
    } finally { await sql.close(); }
  });

  it("returns directory facets and prefer-fewer ordering on indexed pages", async () => {
    const sql = new PGlite();
    try {
      await schema(sql);
      for (const [id, chapterIds] of [["many", ["a", "b", "c", "b"]], ["few", ["a"]], ["middle", ["a", "b"]], ["unrelated", ["b"]]]) {
        await sql.query("INSERT INTO app_records VALUES ('questions', $1, 'school-1', 'teacher-1', $2::jsonb, $3, $3)",
          [id, JSON.stringify({ id, chapterIds, isShared: false }), `2026-01-0${id === "many" ? 4 : id === "few" ? 3 : id === "middle" ? 2 : 1}`]);
      }
      const store = storeWith(sql);
      const first = await store.searchQuestionPage({ chapterIds: ["a"] }, 1, 1, "newest", "teacher-1", { kind: "chapter", requiredIds: [], preferFewer: true });
      expect(first.total).toBe(3);
      expect(first.items.map((item) => item.id)).toEqual(["few"]);
      expect(first.directoryFacets).toEqual([{ id: "b", count: 2 }, { id: "c", count: 1 }]);
      const refined = await store.searchQuestionPage({ chapterIds: ["a"] }, 1, 2, "newest", "teacher-1", { kind: "chapter", requiredIds: ["b"], preferFewer: false });
      expect(refined.total).toBe(2);
      expect(refined.directoryFacets).toEqual([{ id: "c", count: 1 }]);
      for (const [kind, field] of [["knowledge", "knowledgePointIds"], ["method", "thoughtMethodIds"]] as const) {
        await sql.query("UPDATE app_records SET data_json = jsonb_set(data_json, $1::text[], data_json->'chapterIds') WHERE collection = 'questions'", [[field]]);
        const other = await store.searchQuestionPage({ [field]: ["a"] }, 1, 1, "newest", "teacher-1", { kind, requiredIds: [], preferFewer: true });
        expect(other.items.map((item) => item.id)).toEqual(["few"]);
        expect(other.directoryFacets).toEqual([{ id: "b", count: 2 }, { id: "c", count: 1 }]);
      }
    } finally { await sql.close(); }
  });

  it("uses a bounded keyset cursor for sequential page 50 and offset for direct jumps", async () => {
    const sql = new PGlite();
    try {
      await schema(sql);
      for (let index = 0; index < 55; index += 1) {
        const id = `question-${String(index).padStart(3, "0")}`;
        await sql.query("INSERT INTO app_records VALUES ('questions', $1, 'school-1', 'teacher-1', $2::jsonb, $3, $3)",
          [id, JSON.stringify({ id }), new Date(Date.UTC(2026, 0, 1, 0, 0, Math.floor(index / 3))).toISOString()]);
      }
      const ordered = await sql.query<{ id: string }>("SELECT id FROM app_records ORDER BY created_at DESC, id");
      const expectedIds = ordered.rows.map((row) => row.id);
      const queries: string[] = [];
      const original = sql.query.bind(sql);
      sql.query = ((text: string, params?: unknown[]) => {
        if (text.includes("AS cursor_time")) queries.push(text);
        return original(text, params);
      }) as typeof sql.query;
      const store = storeWith(sql);
      const snapshot: unknown[] = [];
      Object.assign(store, { stateCache: { teachers: [], questions: snapshot } });
      const page49 = await store.searchQuestionPage({ teacherId: "teacher-1" }, 49, 1, "newest", "teacher-1");
      const page50 = await store.searchQuestionPage({ teacherId: "teacher-1" }, 50, 1, "newest", "teacher-1");
      expect(page49.items.map((item) => item.id)).toEqual([expectedIds[48]]);
      expect(page50.items.map((item) => item.id)).toEqual([expectedIds[49]]);
      expect(queries.at(-1)).toContain("OR id >");
      const page51 = await store.searchQuestionPage({ teacherId: "teacher-1" }, 51, 1, "newest", "teacher-1");
      expect(page51.items.map((item) => item.id)).toEqual([expectedIds[50]]);
      expect(queries.at(-1)).not.toContain("OFFSET");
      const direct20 = await store.searchQuestionPage({ teacherId: "teacher-1" }, 20, 1, "newest", "teacher-1");
      expect(direct20.items.map((item) => item.id)).toEqual([expectedIds[19]]);
      expect(queries.at(-1)).toContain("OFFSET");
      const bounded = (store as unknown as { questionPageCursors: Map<string, unknown> }).questionPageCursors;
      for (let page = 1; page < 140; page += 1) await store.searchQuestionPage({ teacherId: "teacher-1" }, page, 1, "newest", "teacher-1");
      expect(bounded.size).toBeLessThanOrEqual(128);
    } finally { await sql.close(); }
  });
});
