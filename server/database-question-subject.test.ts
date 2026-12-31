// @vitest-environment node

import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { DatabaseStore } from "./database.js";
import type { AppState, TeacherRecord } from "./types.js";

describe("subject-filtered indexed question pages", () => {
  it("matches every keyword literally across selected fields before pagination", async () => {
    const sql = new PGlite();
    try {
      await sql.exec("CREATE TABLE app_records (collection text, id text, school_id text, owner_id text, data_json jsonb, created_at timestamptz)");
      for (const [id, stem, analysis] of [
        ["both", "函数 ABC", "求最值"],
        ["one", "函数 ABC", ""],
        ["same-field", "求最值的函数 abc", ""],
        ["literal", "函数 100%", "求最值"],
      ]) {
        await sql.query("INSERT INTO app_records VALUES ('questions', $1, 'school-a', 'teacher-1', $2::jsonb, now())",
          [id, JSON.stringify({ id, stem, analysis })]);
      }
      const store = Object.assign(Object.create(DatabaseStore.prototype), { sql }) as DatabaseStore;
      const filter = { keyword: " 最值　ABC " };
      expect((await store.searchQuestions(filter)).map((item) => item.id).sort()).toEqual(["both", "same-field"]);
      const page = await store.searchQuestionPage(filter, 1, 1, "newest", "teacher-1");
      expect(page.total).toBe(2);
      expect(page.items).toHaveLength(1);
      expect((await store.searchQuestions({ ...filter, searchFields: ["stem"] })).map((item) => item.id)).toEqual(["same-field"]);
      expect((await store.searchQuestions({ keyword: "最值 %" })).map((item) => item.id)).toEqual(["literal"]);
    } finally {
      await sql.close();
    }
  });

  it("preserves explicit subjects and current-affiliation inheritance", async () => {
    const sql = new PGlite();
    try {
      await sql.exec(`
        CREATE TABLE app_records (
          collection text NOT NULL,
          id text NOT NULL,
          school_id text,
          owner_id text,
          data_json jsonb NOT NULL,
          created_at timestamptz NOT NULL
        )
      `);
      const record = async (id: string, schoolId: string | null, subject?: string) => {
        const data = { id, teacherId: "teacher-1", schoolId, createdAt: "2026-01-01T00:00:00Z", ...(subject ? { subject } : {}) };
        await sql.query(
          "INSERT INTO app_records VALUES ('questions', $1, $2, $3, $4::jsonb, $5)",
          [id, schoolId, "teacher-1", JSON.stringify(data), "2026-01-01T00:00:00Z"],
        );
      };
      await record("math-explicit", "school-a", "数学");
      await record("physics-explicit", "school-a", "物理");
      await record("math-legacy", "school-a");
      await record("history-legacy", "school-b");
      await record("unknown-legacy", "school-old");
      await record("empty-subject", "school-a", " ");
      const owner = {
        id: "teacher-1",
        schoolId: "school-a",
        subject: "物理",
        currentAffiliationId: "aff-a",
        affiliations: [
          { id: "aff-a", schoolId: "school-a", subject: "物理", subjects: ["数学", "物理", "英语"] },
          { id: "aff-b", schoolId: "school-b", subject: "历史", subjects: ["历史"] },
        ],
      } as unknown as TeacherRecord;
      const store = Object.assign(Object.create(DatabaseStore.prototype), {
        sql,
        stateCache: { teachers: [owner] } as AppState,
      }) as DatabaseStore;
      const getPage = (subject: string) => store.searchQuestionPage(
        { teacherId: owner.id, subject }, 1, 20, "newest", owner.id,
      );

      await sql.query("INSERT INTO app_records VALUES ('questions', 'foreign-review', 'school-a', 'teacher-1', $1::jsonb, '2026-01-01T00:00:00Z')", [JSON.stringify({ id: "foreign-review", teacherId: owner.id, schoolId: "school-a", subject: "英语", subjectReviewRequired: true, createdAt: "2026-01-01T00:00:00Z" })]);
      const crossSchool = await store.searchQuestionPage({
        teacherId: owner.id, subject: "物理", ownerSubjectSchoolId: "school-a",
      }, 1, 20, "newest", owner.id);
      const personalReview = await getPage("英语");
      expect(personalReview.items.map((item) => item.id)).toContain("foreign-review");
      expect(crossSchool.items.map((item) => item.id).sort()).toEqual([
        "empty-subject", "history-legacy", "math-legacy", "physics-explicit", "unknown-legacy",
      ]);
      const math = await getPage("数学");
      expect(math.total).toBe(2);
      expect(math.items.map((item) => item.id).sort()).toEqual(["foreign-review", "math-explicit"]);
      const physics = await getPage("物理");
      expect(physics.items.map((item) => item.id).sort()).toEqual([
        "empty-subject", "foreign-review", "math-legacy", "physics-explicit", "unknown-legacy",
      ]);
      const history = await getPage("历史");
      expect(history.items.map((item) => item.id)).toEqual(["history-legacy"]);
      await sql.query("INSERT INTO app_records VALUES ('questions', 'reviewed-history', 'school-b', 'teacher-1', $1::jsonb, '2026-01-01T00:00:00Z')", [JSON.stringify({
        id: "reviewed-history", teacherId: owner.id, schoolId: "school-b", subject: "历史",
        subjectReviewedAt: "2026-12-30T00:00:00Z", createdAt: "2026-01-01T00:00:00Z",
      })]);
      expect((await getPage("历史")).items.map((item) => item.id)).toEqual(["history-legacy", "reviewed-history"]);
      const crossSchoolReviewed = await store.searchQuestionPage({
        teacherId: owner.id, subject: "物理", ownerSubjectSchoolId: "school-a",
      }, 1, 20, "newest", owner.id);
      expect(crossSchoolReviewed.items.some((item) => item.id === "reviewed-history")).toBe(false);
      await sql.query("INSERT INTO app_records VALUES ('questions', 'reviewed-chinese', 'school-a', 'teacher-1', $1::jsonb, '2026-01-01T00:00:00Z')", [JSON.stringify({
        id: "reviewed-chinese", teacherId: owner.id, schoolId: "school-a", subject: "语文",
        subjectReviewRequired: true, subjectReviewedAt: "2026-12-30T00:00:00Z", createdAt: "2026-01-01T00:00:00Z",
      })]);
      const chinese = await getPage("语文");
      expect(chinese.items.map((item) => item.id)).toEqual(["reviewed-chinese"]);
      expect((await getPage("数学")).items.some((item) => item.id === "reviewed-chinese")).toBe(false);
      expect((await getPage("英语")).items.some((item) => item.id === "reviewed-chinese")).toBe(false);
    } finally {
      await sql.close();
    }
  });
});
