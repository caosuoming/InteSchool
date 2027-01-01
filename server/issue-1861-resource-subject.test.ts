// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";
import type { ExamPaper, Lecture } from "../src/types/index.js";
import { DatabaseStore } from "./database.js";
import { invokeRpc } from "./rpc.js";
import { runWithState } from "./runtime-db.js";
import { approvedResourceSubjects, resourceReclassificationService, reclassifyResourceSubjects } from "./domain/resource-reclassification.js";
import { backfillResourceSubjectsByInference } from "./lib/resource-subject.js";
import { searchResourcePageInMemory, searchResourcePageSql } from "./resource-page.js";
import type { SqlClient } from "./sql-client.js";
import type { AppState, SessionUser, TeacherRecord } from "./types.js";

const old = "2026-01-01T00:00:00.000Z";
function teacher(): TeacherRecord {
  return {
    id: "teacher-1", schoolId: "school-1", subject: "数学", currentAffiliationId: "aff-1",
    affiliations: [{ id: "aff-1", schoolId: "school-1", subject: "数学", subjects: ["数学", "语文"], status: "active", isCurrent: true }],
  } as unknown as TeacherRecord;
}
const session: SessionUser = { userId: "user-1", teacherId: "teacher-1", email: "", csrfToken: "csrf", expiresAt: "2099-01-01" };
function paper(id: string, subject = "数学", review = false): ExamPaper {
  return { id, teacherId: "teacher-1", schoolId: "school-1", subject, subjectReviewRequired: review || undefined,
    title: id, chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027", duration: 60,
    totalScore: 0, questions: [], status: "draft", createdAt: old, updatedAt: old } as ExamPaper;
}
function lecture(id: string, sourceId?: string): Lecture {
  return { ...paper(id, "数学", !sourceId), id, sourceResourceId: sourceId, isExtractCopy: Boolean(sourceId), sections: [],
    version: 1, classIds: [], studentIds: [] } as unknown as Lecture;
}
function state(): AppState {
  return { teachers: [teacher()], currentTeacherId: "teacher-1", questions: [paper("question", "数学", true)],
    examPapers: [paper("source", "数学", true), paper("copy", "数学", true)],
    lectures: [lecture("source-lecture"), lecture("copy-lecture", "source-lecture")], materials: [], coursewares: [], baskets: [],
    resourceFolders: [], chapters: [], knowledgePoints: [], thoughtMethods: [], errorReasons: [], schoolBackups: [], documents: [],
  } as unknown as AppState;
}
function selected(owner: TeacherRecord, subject: string): TeacherRecord {
  const next = structuredClone(owner);
  next.subject = subject;
  next.affiliations[0].subject = subject;
  return next;
}

describe("issue #1861 user-confirmed resource subject classification", () => {
  it("lists ambiguous resources, assigns them, and preserves confirmed choices on restart", async () => {
    const appState = state();
    (appState.examPapers as ExamPaper[])[1] = { ...paper("copy", "数学", true), isExtractCopy: true, sourceResourceId: "source" };
    const owner = appState.teachers[0];
    const pending = await runWithState(appState, () => resourceReclassificationService.listPending(1, owner));
    expect(pending.items.map((item) => item.resourceId)).toEqual(expect.arrayContaining(["question", "source", "copy", "source-lecture", "copy-lecture"]));
    expect(pending.approvedSubjects).toEqual(["数学", "语文"]);

    const changed = await runWithState(appState, () => resourceReclassificationService.assignSubjects([
      { resourceType: "question", resourceId: "question", subject: "语文" },
      { resourceType: "examPaper", resourceId: "source", subject: "语文" },
      { resourceType: "lecture", resourceId: "copy-lecture", subject: "语文" },
    ], owner));
    expect(changed.updated).toBe(5);
    expect(appState.questions).toEqual([expect.objectContaining({ subject: "语文", subjectReviewedAt: expect.any(String) })]);
    expect((appState.questions[0] as Record<string, unknown>).subjectReviewRequired).toBeUndefined();
    expect((appState.examPapers as ExamPaper[]).map((item) => item.subject)).toEqual(["语文", "语文"]);
    expect((appState.lectures as Lecture[]).map((item) => item.subject)).toEqual(["语文", "语文"]);
    expect(backfillResourceSubjectsByInference(appState)).toBe(0);
    await expect(runWithState(appState, () => resourceReclassificationService.listPending(1, owner))).resolves.toMatchObject({ total: 0 });
  });

  it("rejects unapproved subjects, other owners and mixed atomic batches without partial writes", async () => {
    const appState = state();
    const owner = appState.teachers[0];
    expect(await runWithState(appState, () => reclassifyResourceSubjects(appState, owner, [
      { resourceType: "examPaper", resourceId: "source", subject: "语文" },
    ]))).toMatchObject({ updated: 1 });
    expect(() => runWithState(appState, () => reclassifyResourceSubjects(appState, owner, [
      { resourceType: "examPaper", resourceId: "source", subject: "英语" },
    ]))).toThrow("获批");
    expect((appState.examPapers[0] as ExamPaper).subject).toBe("语文");
    expect(() => runWithState(appState, () => reclassifyResourceSubjects(appState, owner, [
      { resourceType: "question", resourceId: "question", subject: "语文" },
      { resourceType: "examPaper", resourceId: "source", subject: "英语" },
    ]))).toThrow("获批");
    expect((appState.questions[0] as ExamPaper).subject).toBe("数学");
    (appState.examPapers as ExamPaper[]).push({ ...paper("other"), teacherId: "teacher-2" });
    expect(() => runWithState(appState, () => reclassifyResourceSubjects(appState, owner, [
      { resourceType: "examPaper", resourceId: "other", subject: "语文" },
    ]))).toThrow("当前教师身份");
  });

  it("uses the same new subject in memory and PGlite SQL lists, including personal and recycle-bin reads", async () => {
    const pglite = new PGlite();
    const sql: SqlClient = {
      kind: "pglite",
      query: <T,>(text: string, params?: unknown[]) => pglite.query<T>(text, params)
        .then((result) => ({ rows: result.rows, rowCount: result.affectedRows ?? result.rows.length })),
      transaction: (task) => task(pglite as never), close: () => pglite.close(),
    };
    const appState = state();
    const owner = appState.teachers[0];
    const initial = paper("source", "数学", true);
    (appState.examPapers as ExamPaper[]) = [initial, { ...paper("copy", "数学", true), isExtractCopy: true, sourceResourceId: "source", deletedAt: old }];
    const store = Object.assign(Object.create(DatabaseStore.prototype), {
      sql, stateCache: structuredClone(appState), recordJsonCache: new Map(), questionPageCursors: new Map(),
    }) as DatabaseStore;
    try {
      await pglite.exec("CREATE TABLE app_records (collection text, id text, school_id text, owner_id text, data_json jsonb, created_at timestamptz, updated_at timestamptz, PRIMARY KEY (collection, id))");
      for (const item of appState.examPapers as ExamPaper[]) await pglite.query(
        "INSERT INTO app_records VALUES ('examPapers', $1, 'school-1', 'teacher-1', $2::jsonb, now(), now())", [item.id, JSON.stringify(item)]);
      const assigned = await invokeRpc(store, session, "resourceReclassification", "assignSubjects", [[
        { resourceType: "examPaper", resourceId: "source", subject: "语文" },
      ], null]);
      expect(assigned).toMatchObject({ updated: 2 });
      const row = await pglite.query<{ data_json: ExamPaper }>("SELECT data_json FROM app_records WHERE id = 'copy'");
      expect(row.rows[0].data_json.subject).toBe("语文");
      expect(row.rows[0].data_json.subjectReviewRequired).toBeUndefined();
      for (const subject of ["数学", "语文"]) {
        const viewer = selected(owner, subject);
        const scopedState = { ...store.readState(), teachers: [structuredClone(viewer)] };
        const viewerStore = Object.assign(Object.create(DatabaseStore.prototype), {
          sql, stateCache: scopedState, recordJsonCache: new Map(), questionPageCursors: new Map(),
        }) as DatabaseStore;
        const memory = searchResourcePageInMemory(scopedState, "examPapers", {}, 1, 20, "updated", viewer);
        const persisted = await searchResourcePageSql(sql, scopedState, "examPapers", {}, 1, 20, "updated", viewer);
        expect(memory.items.map((item) => item.id)).toEqual(subject === "语文" ? ["source"] : []);
        expect(persisted.items.map((item) => item.id)).toEqual(subject === "语文" ? ["source"] : []);
        if (subject === "语文") {
          const recycled = await invokeRpc(viewerStore, session, "examPaper", "listPaperRecycleBin", [null]);
          expect(recycled).toEqual([expect.objectContaining({ id: "copy", subject: "语文" })]);
        }
      }
    } finally { await pglite.close(); }
  });

  it("keeps personal and original-school resources owned by their teacher and returns only approved options", async () => {
    const owner = teacher();
    owner.schoolId = null;
    owner.affiliations[0].schoolId = null;
    const appState = state();
    appState.teachers = [owner];
    (appState.examPapers as ExamPaper[])[0].schoolId = "personal-directory:teacher-1";
    const result = await invokeRpc({ loadState: vi.fn(() => appState), saveState: vi.fn() } as unknown as DatabaseStore,
      session, "resourceReclassification", "listPending", [1, null]) as { approvedSubjects: string[]; items: Array<{ resourceId: string }> };
    expect(result.approvedSubjects).toEqual(["数学", "语文"]);
    expect(result.items.map((item) => item.resourceId)).toContain("source");
    expect(result.items.some((item) => item.resourceId === "copy")).toBe(true);
  });

  it("does not expose other scopes, unapproved affiliations, or the full subject catalog", async () => {
    const appState = state();
    const owner = appState.teachers[0];
    (appState.examPapers as ExamPaper[]).push(
      { ...paper("other-owner"), teacherId: "teacher-2" },
      { ...paper("other-school"), schoolId: "school-2" },
    );
    expect(await runWithState(appState, () => resourceReclassificationService.listPending(1, owner)))
      .toMatchObject({ approvedSubjects: ["数学", "语文"] });
    expect((await runWithState(appState, () => resourceReclassificationService.listPending(1, owner))).items
      .map((item) => item.resourceId)).not.toEqual(expect.arrayContaining(["other-owner", "other-school"]));
    await expect(invokeRpc({ loadState: vi.fn(() => appState), saveState: vi.fn() } as unknown as DatabaseStore,
      session, "resourceReclassification", "assignSubjects", [[{ resourceType: "examPaper", resourceId: "source", subject: "英语" }], null]))
      .rejects.toThrow("获批");

    owner.affiliations[0].status = "pending";
    expect(approvedResourceSubjects(owner)).toEqual([]);
    await expect(runWithState(appState, () => resourceReclassificationService.listPending(1, owner)))
      .resolves.toMatchObject({ approvedSubjects: [] });
    await expect(runWithState(appState, () => resourceReclassificationService.assignSubjects([
      { resourceType: "examPaper", resourceId: "source", subject: "数学" },
    ], owner))).rejects.toThrow("获批");
    const personal = teacher();
    personal.schoolId = null;
    personal.affiliations[0] = { ...personal.affiliations[0], schoolId: null, subject: "", subjects: [] };
    expect(approvedResourceSubjects(personal)).toEqual([]);
  });
});
