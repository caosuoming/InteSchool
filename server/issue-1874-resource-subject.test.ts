// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import type { ExamPaper, Material, Question, ResourcePage } from "../src/types/index.js";
import { DatabaseStore } from "./database.js";
import { invokeRpc } from "./rpc.js";
import { searchResourcePageInMemory, searchResourcePageSql } from "./resource-page.js";
import type { SqlClient } from "./sql-client.js";
import type { AppState, SessionUser, TeacherRecord } from "./types.js";

const createdAt = "2026-08-01T00:00:00.000Z";
const session: SessionUser = {
  userId: "user-1", teacherId: "teacher-1", email: "", csrfToken: "csrf", expiresAt: "2099-01-01",
};

function owner(subject = "数学", schoolId = "school-a"): TeacherRecord {
  return {
    id: "teacher-1", schoolId, subject, currentAffiliationId: schoolId === "school-a" ? "aff-a" : "aff-b",
    affiliations: [
      { id: "aff-a", schoolId: "school-a", subject, subjects: ["数学", "语文"], status: "active", isCurrent: schoolId === "school-a" },
      { id: "aff-b", schoolId: "school-b", subject: "数学", subjects: ["数学"], status: "active", isCurrent: schoolId === "school-b" },
    ],
  } as unknown as TeacherRecord;
}

function material(id: string, schoolId: string, subject: string, teacherId = "teacher-1"): Material {
  return {
    id, teacherId, schoolId, subject, title: id, chapterIds: [], knowledgePointIds: [],
    grade: "高一", schoolYear: "2026-2027", type: "text", content: "", tags: [], createdAt, updatedAt: createdAt,
  } as Material;
}

function question(id: string, schoolId: string, subject: string, teacherId = "teacher-1"): Question {
  return {
    id, teacherId, schoolId, subject, stem: id, type: "single", options: ["A"], answer: "A", analysis: "",
    chapterIds: [], knowledgePointIds: [], createdAt, updatedAt: createdAt,
  } as Question;
}

function fixture(): AppState {
  return {
    teachers: [owner()], currentTeacherId: "teacher-1",
    materials: [
      material("current-math", "school-a", "数学"),
      material("original-math", "school-b", "数学"),
      material("original-chinese", "school-b", "语文"),
      material("foreign-math", "school-b", "数学", "teacher-2"),
    ],
    questions: [
      question("current-math", "school-a", "数学"),
      question("original-math", "school-b", "数学"),
      question("original-chinese", "school-b", "语文"),
      question("foreign-math", "school-b", "数学", "teacher-2"),
    ],
    examPapers: [], lectures: [], coursewares: [], documents: [], resourceFolders: [], baskets: [],
    chapters: [], knowledgePoints: [], thoughtMethods: [], errorReasons: [], schoolBackups: [],
  } as unknown as AppState;
}

describe("issue #1874 resources belong to the teacher and are isolated only by subject", () => {
  it("keeps both school identities visible without crossing subjects in real RPC, SQL and memory", async () => {
    const state = fixture();
    const pglite = new PGlite();
    const sql: SqlClient = {
      kind: "pglite",
      query: <T,>(text: string, params?: unknown[]) => pglite.query<T>(text, params)
        .then((result) => ({ rows: result.rows, rowCount: result.affectedRows ?? result.rows.length })),
      transaction: (work) => work(pglite as never), close: () => pglite.close(),
    };
    const makeStore = (appState: AppState) => Object.assign(Object.create(DatabaseStore.prototype), {
      sql, stateCache: appState, recordJsonCache: new Map(), questionPageCursors: new Map(),
    }) as DatabaseStore;
    const store = makeStore(structuredClone(state));
    try {
      await pglite.exec("CREATE TABLE app_records (collection text, id text, school_id text, owner_id text, data_json jsonb, created_at timestamptz, updated_at timestamptz, PRIMARY KEY (collection, id))");
      for (const collection of ["materials", "questions"] as const) {
        for (const record of state[collection] as Array<Material | Question>) {
          await pglite.query("INSERT INTO app_records VALUES ($1, $2, $3, $4, $5::jsonb, $6, $6)",
            [collection, record.id, record.schoolId, record.teacherId, JSON.stringify(record), createdAt]);
        }
      }

      const expectVisible = async (subject: "数学" | "语文", schoolId: "school-a" | "school-b", reclassified = false) => {
        const viewer = owner(subject, schoolId);
        const viewerState = { ...store.readState(), teachers: [viewer] } as AppState;
        const viewerStore = makeStore(viewerState);
        const materialPage = await invokeRpc(viewerStore, session, "material", "listMaterialPage",
          [{}, 1, 50, "updated", null]) as ResourcePage<Material>;
        const materialList = await invokeRpc(viewerStore, session, "material", "listMaterials",
          [{ teacherId: viewer.id }]) as Material[];
        const questionPage = await invokeRpc(viewerStore, session, "question", "listQuestionPage",
          [{ teacherId: viewer.id }, 1, 50, "newest", null]) as { items: Question[]; total: number };
        const questionList = await invokeRpc(viewerStore, session, "question", "listQuestions",
          [{ teacherId: viewer.id }]) as Question[];
        const expected = subject === "数学"
          ? reclassified ? ["current-math"] : ["current-math", "original-math"]
          : reclassified ? ["original-chinese", "original-math"] : ["original-chinese"];
        if (!reclassified) expect(materialPage.items.map((item) => item.subject)).not.toContain(subject === "数学" ? "语文" : "数学");
        expect(materialPage.items.map((item) => item.id).sort()).toEqual(expected);
        expect(materialList.map((item) => item.id).sort()).toEqual(expected);
        expect(questionPage.items.map((item) => item.id).sort()).toEqual(expected);
        expect(questionPage.total).toBe(expected.length);
        expect(questionList.map((item) => item.id).sort()).toEqual(expected);
        const memory = searchResourcePageInMemory(viewerState, "materials", {}, 1, 50, "updated", viewer);
        const persisted = await searchResourcePageSql(sql, viewerState, "materials", {}, 1, 50, "updated", viewer);
        expect(memory.items.map((item) => item.id)).toEqual(materialPage.items.map((item) => item.id));
        expect(persisted.items.map((item) => item.id)).toEqual(materialPage.items.map((item) => item.id));
      };

      for (const schoolId of ["school-a", "school-b"] as const) {
        await expectVisible("数学", schoolId);
      }

      await expect(invokeRpc(store, session, "resourceReclassification", "assignSubjects", [[
        { resourceType: "material", resourceId: "original-math", subject: "英语" },
      ], null])).rejects.toThrow("获批");
      await expect(invokeRpc(store, session, "resourceReclassification", "assignSubjects", [[
        { resourceType: "material", resourceId: "foreign-math", subject: "语文" },
      ], null])).rejects.toThrow("当前教师");

      const assigned = await invokeRpc(store, session, "resourceReclassification", "assignSubjects", [[
        { resourceType: "material", resourceId: "original-math", subject: "语文" },
        { resourceType: "question", resourceId: "original-math", subject: "语文" },
      ], null]) as { updated: number };
      expect(assigned.updated).toBe(2);
      for (const collection of ["materials", "questions"]) {
        const saved = await pglite.query<{ data_json: Record<string, unknown> }>(
          "SELECT data_json FROM app_records WHERE collection = $1 AND id = 'original-math'", [collection]);
        expect(saved.rows[0].data_json).toMatchObject({ subject: "语文", subjectReviewedAt: expect.any(String) });
        expect(saved.rows[0].data_json.subjectReviewRequired).toBeUndefined();
      }
      const mathOwner = owner("数学");
      const mathState = { ...store.readState(), teachers: [mathOwner] } as AppState;
      const mathList = await invokeRpc(makeStore(mathState), session, "material", "listMaterials",
        [{ teacherId: mathOwner.id }]) as Material[];
      expect(mathList.map((item) => item.id)).toEqual(["current-math"]);
      for (const schoolId of ["school-a", "school-b"] as const) {
        await expectVisible("数学", schoolId, true);
      }
    } finally {
      await pglite.close();
    }
  }, 30_000);

  it("keeps album pagination while excluding an original-school document from another subject", async () => {
    const state = fixture();
    const teacher = state.teachers[0];
    const papers = Array.from({ length: 42 }, (_, index) => ({
      id: `paper-${index + 1}`, teacherId: teacher.id, schoolId: index < 21 ? "school-a" : "school-b",
      subject: index === 41 ? "语文" : "数学", title: `paper-${index + 1}`, chapterIds: [], knowledgePointIds: [],
      grade: "高一", schoolYear: "2026-2027", duration: 60, totalScore: 0, questions: [], status: "draft",
      createdAt: new Date(Date.parse(createdAt) + index * 1000).toISOString(),
      updatedAt: new Date(Date.parse(createdAt) + index * 1000).toISOString(),
    })) as ExamPaper[];
    state.examPapers = papers;
    state.resourceFolders = [{
      id: "album", teacherId: teacher.id, schoolId: "school-b", subject: "数学", resourceType: "examPaper",
      name: "跨学校专辑", resourceIds: papers.map((item) => item.id), pinned: false, sortOrder: 0, createdAt, updatedAt: createdAt,
    }];
    const pglite = new PGlite();
    const sql: SqlClient = {
      kind: "pglite", query: <T,>(text: string, params?: unknown[]) => pglite.query<T>(text, params)
        .then((result) => ({ rows: result.rows, rowCount: result.affectedRows ?? result.rows.length })),
      transaction: (work) => work(pglite as never), close: () => pglite.close(),
    };
    try {
      await pglite.exec("CREATE TABLE app_records (collection text, id text, school_id text, owner_id text, data_json jsonb, created_at timestamptz, updated_at timestamptz)");
      for (const collection of ["examPapers", "resourceFolders"] as const) {
        for (const record of state[collection] as Array<ExamPaper>) {
          await pglite.query("INSERT INTO app_records VALUES ($1, $2, $3, $4, $5::jsonb, $6, $6)",
            [collection, record.id, record.schoolId, record.teacherId, JSON.stringify(record), createdAt]);
        }
      }
      const memoryPages = [1, 2, 3].map((page) => searchResourcePageInMemory(state, "examPapers", { albumId: "album" }, page, 20, "updated", teacher));
      const sqlPages = [];
      for (const page of [1, 2, 3]) sqlPages.push(await searchResourcePageSql(sql, state, "examPapers", { albumId: "album" }, page, 20, "updated", teacher));
      expect(memoryPages.map((page) => page.total)).toEqual([41, 41, 41]);
      expect(memoryPages.map((page) => page.items.length)).toEqual([20, 20, 1]);
      expect(sqlPages.map((page) => page.total)).toEqual([41, 41, 41]);
      expect(sqlPages.map((page) => page.items.length)).toEqual([20, 20, 1]);
      expect(sqlPages.map((page) => page.items.map((item) => item.id))).toEqual(memoryPages.map((page) => page.items.map((item) => item.id)));
    } finally {
      await pglite.close();
    }
  }, 30_000);
});
