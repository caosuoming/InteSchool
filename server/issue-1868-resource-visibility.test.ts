// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import type { ExamPaper, ResourceFolder } from "../src/types/index.js";
import { reclassifyResourceSubjects } from "./domain/resource-reclassification.js";
import { DatabaseStore } from "./database.js";
import { invokeRpc } from "./rpc.js";
import { isSubjectScopedResource } from "./lib/resource-subject.js";
import { runWithState } from "./runtime-db.js";
import { searchResourcePageInMemory, searchResourcePageSql } from "./resource-page.js";
import type { SqlClient } from "./sql-client.js";
import type { AppState, SessionUser, TeacherRecord } from "./types.js";

const session: SessionUser = { userId: "user-1", teacherId: "teacher-1", email: "", csrfToken: "csrf", expiresAt: "2099-01-01" };

const old = "2026-08-01T00:00:00.000Z";
const reviewed = "2026-12-31T00:00:00.000Z";

function teacher(subject = "数学"): TeacherRecord {
  return {
    id: "teacher-1", schoolId: "school-current", subject, currentAffiliationId: "aff-current",
    affiliations: [
      { id: "aff-current", schoolId: "school-current", subject, subjects: ["数学", "语文"], status: "active", isCurrent: true },
      { id: "aff-old", schoolId: "school-old", subject: "数学", subjects: ["数学"], status: "active", isCurrent: false },
    ],
  } as unknown as TeacherRecord;
}

function paper(id: string, schoolId: string, subject = "数学", pending = false): ExamPaper {
  return {
    id, teacherId: "teacher-1", schoolId, subject, title: id, subjectReviewRequired: pending || undefined,
    chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027",
    duration: 60, totalScore: 0, questions: [], status: "draft", createdAt: old, updatedAt: old,
  } as ExamPaper;
}

/** 与 issue #1868 截图对应的真实数据形状：16 当前身份 + 9 原身份 + 17 原身份待确认。 */
function fixture(): { state: AppState; folder: ResourceFolder; owner: TeacherRecord } {
  const current = Array.from({ length: 16 }, (_, index) => paper(`current-${index + 1}`, "school-current"));
  const inherited = Array.from({ length: 9 }, (_, index) => paper(`inherited-${index + 1}`, "school-old"));
  const pending = Array.from({ length: 17 }, (_, index) => paper(`pending-${index + 1}`, "school-old", "数学", true));
  const owner = teacher();
  const folder = {
    id: "album-42", teacherId: owner.id, schoolId: owner.schoolId, subject: "数学", resourceType: "examPaper",
    name: "42 个文档", resourceIds: [...current, ...inherited, ...pending].map((item) => item.id),
    pinned: false, sortOrder: 0, createdAt: old, updatedAt: old,
  } as ResourceFolder;
  return {
    owner, folder,
    state: {
      teachers: [owner], currentTeacherId: owner.id, examPapers: [...current, ...inherited, ...pending],
      lectures: [], coursewares: [], materials: [], questions: [], documents: [], baskets: [],
      resourceFolders: [folder], chapters: [], knowledgePoints: [], thoughtMethods: [], errorReasons: [], schoolBackups: [],
    } as unknown as AppState,
  };
}

async function withDatabase(state: AppState, task: (sql: SqlClient) => Promise<void>): Promise<void> {
  const pglite = new PGlite();
  const sql: SqlClient = {
    kind: "pglite",
    query: <T,>(text: string, params?: unknown[]) => pglite.query<T>(text, params)
      .then((result) => ({ rows: result.rows, rowCount: result.affectedRows ?? result.rows.length })),
    transaction: <T,>(work: (client: never) => Promise<T>) => pglite.transaction(work as never) as Promise<T>, close: () => pglite.close(),
  };
  try {
    await pglite.exec("CREATE TABLE app_records (collection text, id text, school_id text, owner_id text, data_json jsonb, created_at timestamptz, updated_at timestamptz)");
    for (const collection of ["examPapers", "resourceFolders"] as const) {
      for (const record of state[collection] as Array<ExamPaper | ResourceFolder>) {
        await pglite.query("INSERT INTO app_records VALUES ($1, $2, $3, 'teacher-1', $4::jsonb, now(), now())",
          [collection, record.id, record.schoolId, JSON.stringify(record)]);
      }
    }
    await task(sql);
  } finally { await pglite.close(); }
}

describe("issue #1868 unfiltered album visibility and confirmed subjects", () => {
  it("returns all 42 through the real RPC instead of filtering the original school away", async () => {
    const { state, folder } = fixture();
    const pglite = new PGlite();
    const sql: SqlClient = {
      kind: "pglite", query: <T,>(text: string, params?: unknown[]) => pglite.query<T>(text, params)
        .then((result) => ({ rows: result.rows, rowCount: result.affectedRows ?? result.rows.length })),
      transaction: (work) => work(pglite as never), close: () => pglite.close(),
    };
    const store = Object.assign(Object.create(DatabaseStore.prototype), {
      sql, stateCache: state, recordJsonCache: new Map(), questionPageCursors: new Map(),
    }) as DatabaseStore;
    try {
      await pglite.exec("CREATE TABLE app_records (collection text, id text, school_id text, owner_id text, data_json jsonb, created_at timestamptz, updated_at timestamptz, PRIMARY KEY (collection, id))");
      for (const collection of ["examPapers", "resourceFolders"] as const) {
        for (const record of state[collection] as Array<ExamPaper | ResourceFolder>) {
          await pglite.query("INSERT INTO app_records VALUES ($1, $2, $3, 'teacher-1', $4::jsonb, now(), now())", [collection, record.id, record.schoolId, JSON.stringify(record)]);
        }
      }
      const counts: number[] = [];
      for (const page of [1, 2, 3]) {
        const result = await invokeRpc(store, session, "examPaper", "listPaperPage", [{ albumId: folder.id }, page, 20, "updated", null]) as { total: number; items: ExamPaper[] };
        expect(result.total).toBe(42);
        counts.push(result.items.length);
      }
      expect(counts).toEqual([20, 20, 2]);
      await expect(invokeRpc(store, session, "examPaper", "listPaperPage", [
        { teacherId: "teacher-2" }, 1, 20, "updated", null,
      ])).rejects.toThrow("无权");
      await expect(invokeRpc(store, session, "examPaper", "listPaperPage", [
        { schoolId: "school-old" }, 1, 20, "updated", null,
      ])).rejects.toThrow("无权");
      const classified = await invokeRpc(store, session, "resourceReclassification", "assignSubjects", [[
        { resourceType: "examPaper", resourceId: "current-1", subject: "语文" },
      ], null]) as { updated: number };
      expect(classified.updated).toBe(1);
      const math = await invokeRpc(store, session, "examPaper", "listPaperPage", [{ albumId: folder.id }, 1, 100, "updated", null]) as { total: number; items: ExamPaper[] };
      expect(math.total).toBe(41);
      expect(math.items.some((item) => item.id === "current-1")).toBe(false);
      state.teachers = [teacher("语文")];
      (store as unknown as { stateCache: AppState }).stateCache = { ...state, teachers: [teacher("语文")] };
      const chinese = await invokeRpc(store, session, "examPaper", "listPaperPage", [{}, 1, 100, "updated", null]) as { total: number; items: ExamPaper[] };


      const saved = await pglite.query<{ data_json: ExamPaper }>("SELECT data_json FROM app_records WHERE collection='examPapers' AND id='current-1'");
      expect(saved.rows[0].data_json.subject).toBe("语文");
      expect(chinese.items.some((item) => item.id === "current-1")).toBe(true);
    } finally { await pglite.close(); }
  }, 30_000);

  it("returns all 42 currently visible documents and keeps legacy multi-subject compatibility", async () => {
    const { state, folder, owner } = fixture();
    const filter = { albumId: folder.id };
    const memory = searchResourcePageInMemory(state, "examPapers", filter, 1, 20, "updated", owner);
    expect(memory.total).toBe(42);
    expect(memory.items).toHaveLength(20);
    expect(searchResourcePageInMemory(state, "examPapers", filter, 3, 20, "updated", owner).items).toHaveLength(2);
    // 未明确归类的旧资源仍保留 #1533 的跨身份兼容。
    expect(isSubjectScopedResource(state, teacher("语文"), paper("legacy-other", "school-old", "语文") as unknown as Record<string, unknown>)).toBe(true);

    await withDatabase(state, async (sql) => {
      for (const page of [1, 2, 3]) {
        const result = await searchResourcePageSql(sql, state, "examPapers", filter, page, 20, "updated", owner);
        expect(result.total).toBe(42);
        expect(result.items).toHaveLength(page === 3 ? 2 : 20);
      }
      const outer = await searchResourcePageSql(sql, state, "examPapers", {}, 1, 20, "updated", owner);
      expect(outer.total).toBe(1);
      expect(outer.albumTotals).toEqual({ [folder.id]: 42 });
      expect(outer.albums).toHaveLength(1);
      expect(outer.items).toHaveLength(0);
      // 专辑作为外层一项的既有行为不回滚，内层可独立翻页。
      expect(memory.albums).toBeUndefined();
    });
  }, 30_000);

  it("keeps confirmed-subject and visible-member rules consistent in memory and SQL", async () => {
    const { state, folder, owner } = fixture();
    const confirmed = { ...paper("confirmed-old", "school-old", "语文"), subjectReviewedAt: reviewed, subjectReviewRequired: true } as ExamPaper;
    const blank = { ...paper("blank-review", "school-old", "数学"), subjectReviewedAt: "   ", subjectReviewRequired: true } as ExamPaper;
    const removed = { ...paper("deleted", "school-current", "数学"), deletedAt: old } as ExamPaper;
    (state.examPapers as ExamPaper[]).push(confirmed, blank, removed);
    folder.resourceIds.push(confirmed.id, blank.id, removed.id);
    expect(isSubjectScopedResource(state, owner, confirmed as unknown as Record<string, unknown>)).toBe(false);
    // 残留待确认标记时，已明确学科仍不能被旧归类分支放回其他学科。
    expect(isSubjectScopedResource(state, teacher("语文"), confirmed as unknown as Record<string, unknown>)).toBe(true);
    expect(isSubjectScopedResource(state, owner, blank as unknown as Record<string, unknown>)).toBe(true);
    const memory = searchResourcePageInMemory(state, "examPapers", {}, 1, 20, "updated", owner);
    expect(memory.albumTotals?.[folder.id]).toBe(43);
    await withDatabase(state, async (sql) => {
      const result = await searchResourcePageSql(sql, state, "examPapers", {}, 1, 20, "updated", owner);
      expect(result.albumTotals).toEqual(memory.albumTotals);
      expect(result.albumTotals?.[folder.id]).toBe(43);
      expect(result.total).toBe(memory.total);
      const chinese = await searchResourcePageSql(sql, { ...state, teachers: [teacher("语文")] }, "examPapers", {}, 1, 200, "updated", teacher("语文"));
      expect(chinese.items.some((item) => item.id === confirmed.id)).toBe(true);
      expect(chinese.items.some((item) => item.id === removed.id)).toBe(false);
    });
  }, 30_000);

  it("keeps unconfirmed original-school resources visible but excludes reviewed other subjects in SQL and memory", async () => {
    const { state, owner } = fixture();
    const legacy = paper("unconfirmed-other-subject", "school-old", "数学", true);
    const confirmed = { ...paper("confirmed-other-subject", "school-old", "数学"), subjectReviewedAt: reviewed } as ExamPaper;
    (state.examPapers as ExamPaper[]).push(legacy, confirmed);
    const chineseOwner = teacher("语文");
    state.teachers = [chineseOwner];
    const memory = searchResourcePageInMemory(state, "examPapers", {}, 1, 200, "updated", chineseOwner);
    expect(memory.items.some((item) => item.id === legacy.id)).toBe(true);
    expect(memory.items.some((item) => item.id === confirmed.id)).toBe(false);
    await withDatabase(state, async (sql) => {
      const chinese = await searchResourcePageSql(sql, state, "examPapers", {}, 1, 200, "updated", chineseOwner);
      expect(chinese.items.map((item) => item.id)).toEqual(memory.items.map((item) => item.id));
      expect(chinese.items.some((item) => item.id === legacy.id)).toBe(true);
      expect(chinese.items.some((item) => item.id === confirmed.id)).toBe(false);
      state.teachers = [owner];
      const math = await searchResourcePageSql(sql, state, "examPapers", {}, 1, 200, "updated", owner);
      expect(math.items.some((item) => item.id === confirmed.id)).toBe(true);
    });
  }, 30_000);

  it("moves only confirmed documents out of the old subject in memory and SQL", async () => {
    const { state, folder, owner } = fixture();
    // #1861 归类入口也允许当前身份的资源暂记原学校 ID。
    const targetId = "inherited-1";
    const target = (state.examPapers as ExamPaper[]).find((item) => item.id === targetId)!;
    target.schoolId = owner.schoolId;
    folder.schoolId = target.schoolId;
    const result = await runWithState(state, () => reclassifyResourceSubjects(state, owner, [
      { resourceType: "examPaper", resourceId: targetId, subject: "语文" },
    ]));
    expect(result.resources).toEqual([{ resourceType: "examPaper", resourceId: targetId, subject: "语文" }]);
    const moved = (state.examPapers as ExamPaper[]).find((item) => item.id === targetId)!;
    const movedFolder = (state.resourceFolders as ResourceFolder[]).find((item) => item.id === folder.id)!;
    expect(moved.subjectReviewedAt).toBeTruthy();
    expect(moved.subjectReviewRequired).toBeUndefined();
    expect(movedFolder.subject).toBe("数学");
    expect(isSubjectScopedResource(state, owner, moved as unknown as Record<string, unknown>)).toBe(false);
    expect(isSubjectScopedResource(state, teacher("语文"), moved as unknown as Record<string, unknown>)).toBe(true);
    // 其余 41 个未归类文档仍在数学下；已迁移的专辑不再占外层项。
    expect(searchResourcePageInMemory(state, "examPapers", { albumId: folder.id }, 1, 20, "updated", owner).total).toBe(41);

    const chineseOwner = teacher("语文");
    state.teachers = [chineseOwner];
    // 单个文档归类不修改专辑或其余文档；原身份历史兼容仍按旧规则。
    const chineseAlbum = searchResourcePageInMemory(state, "examPapers", {}, 1, 20, "updated", chineseOwner);
    expect(chineseAlbum.items.some((item) => item.id === targetId)).toBe(true);
    // 显式语文归属优先于原学校历史继承，不能继续留在数学。
    expect(isSubjectScopedResource(state, teacher("数学"), moved as unknown as Record<string, unknown>)).toBe(false);
    const confirmedLegacy = { ...moved, schoolId: "school-old" };
    expect(isSubjectScopedResource(state, teacher("数学"), confirmedLegacy)).toBe(false);
    expect(isSubjectScopedResource(state, chineseOwner, confirmedLegacy)).toBe(true);
    await withDatabase(state, async (sql) => {
      const chinese = await searchResourcePageSql(sql, state, "examPapers", {}, 1, 20, "updated", chineseOwner);
      expect(chinese.items.some((item) => item.id === targetId)).toBe(true);
      const oldSubject = await searchResourcePageSql(sql, state, "examPapers", { albumId: folder.id }, 1, 20, "updated", owner);
      expect(oldSubject.total).toBe(41);
    });
  }, 30_000);
});
