// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { invokeRpc } from "./rpc.js";
import { backfillResourceSubjects, backfillResourceSubjectsByInference } from "./lib/resource-subject.js";
import { searchResourcePageSql } from "./resource-page.js";
import type { SqlClient, SqlConnection } from "./sql-client.js";
import { DatabaseStore } from "./database.js";
import type { AppState, SessionUser, TeacherRecord } from "./types.js";

const now = "2026-01-01T00:00:00Z";
const teacher = {
  id: "teacher-1", email: "teacher@example.com", name: "多学科教师", avatar: "", schoolId: "school-1",
  subject: "英语", subjects: ["数学", "英语"], status: "active", role: "teacher", roles: ["teacher"],
  subjectGroupIds: [], prepGroupIds: [], currentAffiliationId: "aff-1", createdAt: now,
  affiliations: [{ id: "aff-1", schoolId: "school-1", subject: "英语", subjects: ["数学", "英语"], isCurrent: true }],
} as TeacherRecord;
const session = { userId: "u", teacherId: teacher.id, email: teacher.email, csrfToken: "csrf", expiresAt: "2099-01-01" } as SessionUser;
function state(): AppState {
  return { teachers: [structuredClone(teacher)], currentTeacherId: teacher.id, questions: [], examPapers: [], lectures: [], coursewares: [], resourceFolders: [], baskets: [],
    chapters: [{ id: "math-chapter", teacherId: teacher.id, schoolId: "school-1", name: "函数", subject: "数学" }],
    materials: [{ id: "math-material", teacherId: teacher.id, schoolId: "school-1", title: "数学素材", chapterIds: ["math-chapter"], knowledgePointIds: [], type: "text", content: "数学", tags: [], createdAt: now, updatedAt: now },
      { id: "english-material", teacherId: teacher.id, schoolId: "school-1", title: "英语素材", chapterIds: [], knowledgePointIds: [], type: "text", content: "英语", tags: [], createdAt: now, updatedAt: now }],
  } as AppState;
}

describe("issue 1837 reproduction", () => {
  it("infers each old resource instead of assigning every record the previous subject", () => {
    const data = state();
    backfillResourceSubjects(data, teacher.id, "英语");
    const records = data.materials as Array<Record<string, unknown>>;
    expect(records.find((record) => record.id === "math-material")?.subject).toBe("数学");
    expect(records.find((record) => record.id === "english-material")?.subject).toBe("英语");
  });

  it("backfills missing subjects at startup and repairs legacy bulk tags via preview and confirmation", async () => {
    const data = state();
    expect(backfillResourceSubjectsByInference(data)).toBe(2);
    (data.materials as Array<Record<string, unknown>>).forEach((record) => { record.subject = "英语"; });
    const store = { loadState: vi.fn(() => structuredClone(data)), saveState: vi.fn((_before: AppState, after: AppState) => { Object.assign(data, after); }) } as unknown as DatabaseStore;
    const preview = await invokeRpc(store, session, "quota", "previewHistoricalResourceReclassification", [null]) as { total: number; token: string };
    expect(preview.total).toBe(1);
    (data.chapters as Array<Record<string, unknown>>)[0].subject = "语文";
    await expect(invokeRpc(store, session, "quota", "reclassifyHistoricalResources", [preview.token, null])).rejects.toThrow("请重新预览");
    (data.chapters as Array<Record<string, unknown>>)[0].subject = "数学";
    await invokeRpc(store, session, "quota", "reclassifyHistoricalResources", [preview.token, null]);
    expect((data.materials as Array<Record<string, unknown>>).find((record) => record.id === "math-material")?.subject).toBe("数学");
    expect((data.materials as Array<Record<string, unknown>>).find((record) => record.id === "english-material")?.subject).toBe("英语");
  });

  it("keeps both subjects discoverable after switching in the real RPC and SQL resource paths", async () => {
    const data = state();
    backfillResourceSubjects(data, teacher.id, "英语");
    data.teachers[0].subject = "数学";
    data.teachers[0].affiliations[0].subject = "数学";
    const store = { loadState: vi.fn(() => data), saveState: vi.fn() } as unknown as DatabaseStore;
    const rpc = await invokeRpc(store, session, "material", "listMaterials", [{ teacherId: teacher.id }]) as Array<{ id: string }>;
    expect(rpc.map((record) => record.id).sort()).toEqual(["english-material", "math-material"]);
    const pglite = new PGlite();
    const sql: SqlClient = { kind: "pglite", query: <T,>(text: string, params?: unknown[]) => pglite.query<T>(text, params).then((result) => ({ rows: result.rows, rowCount: result.affectedRows ?? result.rows.length })),
      transaction: (task) => task(pglite as unknown as SqlConnection), close: () => pglite.close() };
    try {
      await pglite.exec("CREATE TABLE app_records (collection text, id text, school_id text, owner_id text, data_json jsonb, created_at timestamptz, updated_at timestamptz)");
      for (const record of data.materials as Array<Record<string, unknown>>) {
        await sql.query("INSERT INTO app_records VALUES ('materials', $1, 'school-1', $2, $3::jsonb, now(), now())", [record.id, teacher.id, JSON.stringify(record)]);
      }
      const result = await searchResourcePageSql(sql, data, "materials", {}, 1, 20, "updated", data.teachers[0]);
      expect(result.items.map((record) => record.id).sort()).toEqual(["english-material", "math-material"]);
    } finally { await pglite.close(); }
  });
});
