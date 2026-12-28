// @vitest-environment node
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DatabaseStore } from "./database.js";
import { questionService } from "./domain/question.js";
import { invokeRpc } from "./rpc.js";
import type { AppState, SessionUser, TeacherRecord } from "./types.js";
import type { Lecture } from "../src/types/index.js";
import { loadConfig } from "./config.js";
import { buildApp, type BuiltApp } from "./app.js";
import { runWithState } from "./runtime-db.js";

let workDir = "";
let built: BuiltApp | null = null;
afterEach(async () => { if (built) await built.app.close(); built = null; if (workDir) await rm(workDir, { recursive: true, force: true }); workDir = ""; vi.restoreAllMocks(); });

const teacher = { id: "teacher-1", email: "t@example.com", name: "多学科教师", avatar: "", schoolId: "school-1", subject: "英语", status: "active", role: "teacher", roles: ["teacher"], subjectGroupIds: [], prepGroupIds: [], affiliations: [{ id: "aff-1", schoolId: "school-1", subject: "英语", subjects: ["英语", "数学"], isCurrent: true }], currentAffiliationId: "aff-1", createdAt: "2026-01-01T00:00:00Z" } as TeacherRecord;
const session = { userId: "user", teacherId: teacher.id, email: teacher.email, csrfToken: "csrf", expiresAt: "2099-01-01" } as SessionUser;
function testConfig(directory: string, seed: string) {
  return loadConfig({ databasePath: join(directory, "db"), uploadsDir: join(directory, "uploads"), seedStatePath: seed,
    seedDemoData: false, enableDemoAccount: false, bootstrapAdminEmail: "admin@example.com", bootstrapAdminPassword: "temporary-test-password", logger: false, serveStatic: false });
}

describe("issue 1837 startup and issue 1838 publishing integration", () => {
  it("persists per-record inferred subjects and review fallback on a real startup", async () => {
    workDir = await mkdtemp(join(tmpdir(), "inteschool-1837-startup-"));
    const seed = join(workDir, "seed.json");
    const fixture = { currentTeacherId: null, teachers: [teacher],
      chapters: [{ id: "chapter-math", teacherId: teacher.id, schoolId: teacher.schoolId, subject: "数学", name: "函数" }],
      materials: [{ id: "math-material", teacherId: teacher.id, schoolId: teacher.schoolId, title: "数学素材", chapterIds: ["chapter-math"], createdAt: "2026-01-01T00:00:00Z" },
        { id: "ambiguous-material", teacherId: teacher.id, schoolId: teacher.schoolId, title: "旧素材", chapterIds: [], createdAt: "2026-01-01T00:00:00Z" }],
    };
    const config = testConfig(workDir, seed);
    const initial = await DatabaseStore.open(config);
    await initial.saveState({ teachers: [], currentTeacherId: null }, fixture as AppState);
    await initial.close();
    built = await buildApp(config);
    const store = built.store;
    try {
      const state = store.loadState();
      const materials = state.materials as Array<Record<string, unknown>>;
      expect(materials.find((item) => item.id === "math-material")).toMatchObject({ subject: "数学" });
      expect(materials.find((item) => item.id === "ambiguous-material")).toMatchObject({ subject: "英语", subjectReviewRequired: true });
      const second = structuredClone(state);
      const { backfillResourceSubjectsByInference } = await import("./lib/resource-subject.js");
      expect(backfillResourceSubjectsByInference(second)).toBe(0);
    } finally { await built.app.close(); built = null; }
  }, 30_000);

  it("stores a PNG cover on publication without blocking publishing when thumbnail generation fails", async () => {
    workDir = await mkdtemp(join(tmpdir(), "inteschool-1838-cover-"));
    const seed = join(workDir, "seed.json");
    const config = testConfig(workDir, seed);
    const initial = await DatabaseStore.open(config);
    await initial.saveState({ teachers: [], currentTeacherId: null }, { teachers: [teacher], currentTeacherId: null } as AppState);
    await initial.close();
    built = await buildApp(config);
    const store = built.store;
    try {
      const state = store.loadState();
      const lecture = { id: "lecture-1", teacherId: teacher.id, schoolId: teacher.schoolId, title: "答题卡封面", sections: [], chapterIds: [], knowledgePointIds: [], grade: "高一", schoolYear: "2026-2027", classIds: [], studentIds: [], hasAnswerSheet: true, answerSheetRevisionId: "rev-1", status: "draft", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" } as Lecture;
      state.lectures = [lecture];
      await store.saveState(store.loadState(), state);
      const published = await invokeRpc(store, session, "lecture", "publishAnswerSheet", [lecture.id]) as Lecture;
        expect(published.answerSheetPublishedAt).toBeTruthy();
        expect(published.answerSheetCoverUrl).toMatch(/^\/api\/files\//);
        const id = published.answerSheetCoverUrl!.split("/").pop()!;
        const png = await readFile(join(workDir, "uploads", `${id}.png`));
        expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        expect((await store.getFile(id))?.mimeType).toBe("image/png");

        const mutable = store.loadState();
        const current = (mutable.lectures as Lecture[]).find((item) => item.id === lecture.id)!;
        current.answerSheetCoverUrl = undefined;
        current.answerSheetPublishedAt = undefined;
        await store.saveState(store.loadState(), mutable);
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        vi.spyOn(store, "saveGeneratedCover").mockRejectedValue(new Error("disk full"));
        await expect(invokeRpc(store, session, "lecture", "publishAnswerSheet", [lecture.id])).resolves.toMatchObject({ answerSheetPublishedAt: expect.any(String) });
    } finally { await built.app.close(); built = null; }
  }, 30_000);

  it("batch-loads visible questions once and filters other owners and subjects at RPC", async () => {
    const state = { teachers: [teacher], currentTeacherId: teacher.id,
      questions: [{ id: "owned", teacherId: teacher.id, schoolId: teacher.schoolId, subject: "英语", stem: "owned", answer: "", analysis: "", chapterIds: [], knowledgePointIds: [] },
        { id: "math", teacherId: teacher.id, schoolId: teacher.schoolId, subject: "数学", stem: "math", answer: "", analysis: "", chapterIds: [], knowledgePointIds: [] },
        { id: "other", teacherId: "other", schoolId: teacher.schoolId, stem: "other", answer: "", analysis: "", chapterIds: [], knowledgePointIds: [] },
        { id: "shared", teacherId: "other", schoolId: teacher.schoolId, isShared: true, stem: "shared", answer: "", analysis: "", chapterIds: [], knowledgePointIds: [] }],
    } as AppState;
    const store = { loadState: () => state, saveState: vi.fn() } as unknown as DatabaseStore;
    const result = await invokeRpc(store, session, "question", "getQuestionsByIds", [["owned", "math", "other", "shared"], null]) as Array<{ id: string }>;
    expect(result.map((item) => item.id)).toEqual(["owned", "shared"]);
    await runWithState(state, async () => {
      await expect(questionService.getQuestionsByIds([], teacher)).resolves.toEqual([]);
      await expect(questionService.getQuestionsByIds(Array.from({ length: 201 }, (_, id) => String(id)), teacher)).rejects.toThrow("批量题目 ID 无效");
    });
  });
});
