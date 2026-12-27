// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { DatabaseStore } from "./database.js";
import type { TeacherRecord } from "./types.js";

it("keeps dashboard SQL totals and recent lectures inside the selected subject", async () => {
  const teacher = {
    id: "teacher-1", email: "teacher@example.com", name: "测试", avatar: "",
    schoolId: "school-1", subject: "数学", status: "active", role: "teacher",
    roles: [], subjectGroupIds: [], prepGroupIds: [], createdAt: "2026-01-01T00:00:00Z",
    currentAffiliationId: "aff-1",
    affiliations: [{ id: "aff-1", schoolId: "school-1", subject: "数学", isCurrent: true }],
  } as TeacherRecord;
  const sql = new PGlite();
  try {
    await sql.exec(`CREATE TABLE app_records (
      collection text NOT NULL, id text NOT NULL, school_id text, owner_id text,
      data_json jsonb NOT NULL, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL)`);
    for (const [index, subject] of ["数学", "语文", "数学"].entries()) {
      const timestamp = `2026-01-0${index + 2}T00:00:00Z`;
      const common = { id: `record-${index}`, teacherId: teacher.id, schoolId: teacher.schoolId,
        subject, title: subject, grade: "高一", schoolYear: "2025-2026", status: "draft",
        chapterIds: [], knowledgePointIds: [], createdAt: timestamp, updatedAt: timestamp };
      await sql.query(`INSERT INTO app_records VALUES ('questions', $1, 'school-1', $2, $3::jsonb, $4, $4)`, [
        common.id, teacher.id, JSON.stringify(common), timestamp,
      ]);
      await sql.query(`INSERT INTO app_records VALUES ('lectures', $1, 'school-1', $2, $3::jsonb, $4, $4)`, [
        common.id, teacher.id, JSON.stringify({ ...common, sections: [] }), timestamp,
      ]);
    }
    const store = Object.assign(Object.create(DatabaseStore.prototype), {
      sql, stateCache: { teachers: [teacher], currentTeacherId: teacher.id }, questionPageCursors: new Map(),
    }) as DatabaseStore;
    expect(await store.getDashboardQuestionCounts(teacher, "2025-12-01T00:00:00Z")).toEqual({ total: 2, weekly: 2 });
    const summary = await store.getDashboardLectureSummary(teacher, "2025-12-01T00:00:00Z");
    expect(summary.total).toBe(2);
    expect(summary.weekly).toBe(2);
    expect(summary.recent.map((item) => item.id)).toEqual(["record-2", "record-0"]);
  } finally { await sql.close(); }
});
