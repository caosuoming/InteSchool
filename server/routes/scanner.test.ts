// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp, type BuiltApp } from "../app.js";
import { withSerializedState } from "../rpc.js";

let built: BuiltApp;
let dir: string;
let cookie: string;
let csrf: string;
const schoolId = "sch-1";
const sheetId = "scanner-test-paper";
const qr = `intes://answer-sheet/v1/exam-paper/${sheetId}`;
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);

function payload(bytes: Buffer) {
  const boundary = "----inteschool-scanner-test";
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="scan.png"\r\nContent-Type: image/png\r\n\r\n`),
      bytes,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]),
  };
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "inteschool-scanner-api-"));
  built = await buildApp({
    databasePath: join(dir, "db"), legacyDatabasePath: join(dir, "none.sqlite"),
    uploadsDir: join(dir, "uploads"), seedStatePath: resolve("server/seed-state.json"),
    serveStatic: false, logger: false, enableDemoAccount: true, demoPassword: "demo123456", cookieSecure: false,
  });
  const login = await built.app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "li.zhang@bj04.edu.cn", password: "demo123456" } });
  expect(login.statusCode).toBe(200);
  cookie = String(login.headers["set-cookie"]).split(";")[0];
  csrf = login.json().csrfToken;
  await withSerializedState(built.store, (state) => {
    (state.examPapers as Array<Record<string, unknown>>).push({
      id: sheetId, schoolId, teacherId: "tch-1", title: "测试答题卡", grade: "高一",
      schoolYear: "2026-2027", hasAnswerSheet: true, answerSheetPublishedAt: new Date().toISOString(),
    });
  });
}, 60_000);
afterAll(async () => { if (built) await built.app.close(); if (dir) await rm(dir, { recursive: true, force: true }); });

describe("scanned page persistence and permissions", () => {
  it("requires teacher authentication and rejects cross-school/incorrect QR uploads", async () => {
    const data = payload(png);
    const query = new URLSearchParams({ schoolId, sheetId, sheetType: "paper", qrPayload: qr });
    const unauth = await built.app.inject({ method: "POST", url: `/api/scanner/pages?${query}`, headers: { "content-type": data.contentType }, payload: data.body });
    expect(unauth.statusCode).toBe(401);
    const foreign = await built.app.inject({ method: "POST", url: `/api/scanner/pages?${new URLSearchParams({ schoolId: "sch-2", sheetId, sheetType: "paper" })}`, headers: { cookie, "x-inteschool-csrf": csrf, "content-type": data.contentType }, payload: data.body });
    expect(foreign.statusCode).toBe(403);
    const mismatch = await built.app.inject({ method: "POST", url: `/api/scanner/pages?${new URLSearchParams({ schoolId, sheetId, sheetType: "paper", qrPayload: "intes://wrong" })}`, headers: { cookie, "x-inteschool-csrf": csrf, "content-type": data.contentType }, payload: data.body });
    expect(mismatch.statusCode).toBe(400);
  });

  it("stores verified and unresolved scans and permits manual student association", async () => {
    const data = payload(png);
    const upload = async (qrPayload?: string) => built.app.inject({ method: "POST", url: `/api/scanner/pages?${new URLSearchParams({ schoolId, sheetId, sheetType: "paper", ...(qrPayload ? { qrPayload } : {}) })}`, headers: { cookie, "x-inteschool-csrf": csrf, "content-type": data.contentType }, payload: data.body });
    const verified = await upload(qr);
    expect(verified.statusCode).toBe(200);
    expect(verified.json().verified).toBe(true);
    expect(verified.json().sheetTitle).toBe("测试答题卡");
    expect(verified.json().contentHash).toMatch(/^[a-f0-9]{64}$/);
    const exceptional = await upload();
    expect(exceptional.statusCode).toBe(200);
    expect(exceptional.json()).toMatchObject({ verified: false, status: "pending", studentId: null });
    const records = await built.app.inject({ method: "GET", url: `/api/scanner/pages?schoolId=${schoolId}`, headers: { cookie } });
    expect(records.statusCode).toBe(200);
    expect(records.json()).toHaveLength(2);
    const students = built.store.loadState().students as Array<{ id: string; schoolId: string }>;
    const student = students.find((item) => item.schoolId === schoolId)!;
    const change = await built.app.inject({ method: "PATCH", url: `/api/scanner/pages/${exceptional.json().id}`, headers: { cookie, "x-inteschool-csrf": csrf }, payload: { studentId: student.id } });
    expect(change.statusCode).toBe(200);
    expect(change.json()).toMatchObject({ studentId: student.id, status: "assigned" });
    const update = async (id: string, patch: Record<string, unknown>) => built.app.inject({
      method: "PATCH", url: `/api/scanner/pages/${id}`,
      headers: { cookie, "x-inteschool-csrf": csrf }, payload: patch,
    });
    const confirmed = await update(exceptional.json().id, { reviewed: true });
    expect(confirmed.statusCode).toBe(200);
    expect(confirmed.json()).toMatchObject({ studentId: student.id, reviewedBy: "tch-1" });
    expect(confirmed.json().reviewedAt).toBeTruthy();
    const reset = await update(exceptional.json().id, { studentId: null });
    expect(reset.json()).toMatchObject({ studentId: null, reviewedAt: null, reviewedBy: null });
    const denied = await update(exceptional.json().id, { reviewed: true });
    expect(denied.statusCode).toBe(400);
    const empty = await update(exceptional.json().id, {});
    expect(empty.statusCode).toBe(400);
    const same = await update(exceptional.json().id, { studentId: student.id, reviewed: true });
    expect(same.json().reviewedAt).toBeTruthy();
    const recordAfterReload = await built.app.inject({ method: "GET", url: `/api/scanner/pages?schoolId=${schoolId}`, headers: { cookie } });
    expect(recordAfterReload.json().find((row: { id: string }) => row.id === exceptional.json().id).reviewedAt).toBeTruthy();
    const image = await built.app.inject({ method: "GET", url: `/api/files/${verified.json().fileId}`, headers: { cookie } });
    expect(image.statusCode).toBe(200);
    expect(image.rawPayload.subarray(0, 8)).toEqual(png.subarray(0, 8));
  });

  it("records a recognized student identity at upload and rejects foreign students", async () => {
    const students = built.store.loadState().students as Array<{ id: string; schoolId: string }>;
    const student = students.find((item) => item.schoolId === schoolId)!;
    const data = payload(png);
    const post = (extra: Record<string, string>) => built.app.inject({
      method: "POST",
      url: `/api/scanner/pages?${new URLSearchParams({ schoolId, sheetId, sheetType: "paper", qrPayload: qr, ...extra })}`,
      headers: { cookie, "x-inteschool-csrf": csrf, "content-type": data.contentType },
      payload: data.body,
    });
    const matched = await post({ studentId: student.id });
    expect(matched.statusCode, JSON.stringify(matched.json())).toBe(200);
    expect(matched.json()).toMatchObject({ studentId: student.id, status: "assigned", verified: true });
    const foreign = await post({ studentId: "missing-student" });
    expect(foreign.statusCode).toBe(400);
    expect(foreign.json().error).toContain("学生不属于当前学校");
  });

  it("audits manual QR verification and derives students' current class", async () => {
    const data = payload(png);
    const uploaded = await built.app.inject({
      method: "POST",
      url: "/api/scanner/pages?" + new URLSearchParams({ schoolId, sheetId, sheetType: "paper" }),
      headers: { cookie, "x-inteschool-csrf": csrf, "content-type": data.contentType },
      payload: data.body,
    });
    expect(uploaded.statusCode).toBe(200);
    const id = uploaded.json().id as string;
    const patch = (body: Record<string, unknown>) => built.app.inject({
      method: "PATCH", url: "/api/scanner/pages/" + id,
      headers: { cookie, "x-inteschool-csrf": csrf }, payload: body,
    });
    const first = await patch({ manualVerified: true });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({ qrCurrent: true, manualVerifiedBy: "tch-1", manualVerifiedRevisionId: null });
    expect(first.json().manualVerifiedAt).toBeTruthy();

    const student = (built.store.loadState().students as Array<{ id: string; schoolId: string; classId: string }>)
      .find((entry) => entry.schoolId === schoolId && entry.classId)!;
    const assigned = await patch({ studentId: student.id, reviewed: true });
    expect(assigned.statusCode).toBe(200);
    expect(assigned.json()).toMatchObject({ studentId: student.id, studentClassId: student.classId, qrCurrent: true });
    const withdrawn = await patch({ manualVerified: false });
    expect(withdrawn.json()).toMatchObject({
      manualVerifiedAt: null, manualVerifiedBy: null, qrCurrent: false, reviewedAt: null,
    });
    const rescan = await patch({ manualVerified: true });
    expect(rescan.json().qrCurrent).toBe(true);
    await withSerializedState(built.store, (state) => {
      const sheet = (state.examPapers as Array<Record<string, unknown>>).find((item) => item.id === sheetId)!;
      sheet.answerSheetRevisionId = "manual-revision";
    });
    const latest = await built.app.inject({ method: "GET", url: "/api/scanner/pages?schoolId=" + schoolId, headers: { cookie } });
    expect(latest.json().find((row: { id: string }) => row.id === id).qrCurrent).toBe(false);
    await withSerializedState(built.store, (state) => {
      const sheet = (state.examPapers as Array<Record<string, unknown>>).find((item) => item.id === sheetId)!;
      delete sheet.answerSheetRevisionId;
    });
  });

  it("按快照识别旧二维码，并拒绝没有版面记录的过时二维码", async () => {
    const data = payload(png);
    const upload = async (qrPayload: string) => built.app.inject({
      method: "POST", url: `/api/scanner/pages?${new URLSearchParams({ schoolId, sheetId, sheetType: "paper", qrPayload })}`,
      headers: { cookie, "x-inteschool-csrf": csrf, "content-type": data.contentType }, payload: data.body,
    });
    // 首次扫描（无版本号的旧二维码）固化当前版面。
    const first = await upload(qr);
    expect(first.statusCode).toBe(200);
    expect(first.json().verified).toBe(true);
    await withSerializedState(built.store, (state) => {
      const sheet = (state.examPapers as Array<Record<string, unknown>>).find((item) => item.id === sheetId)!;
      sheet.answerSheetRevisionId = "revision-2";
    });
    // 旧二维码仍有自己的快照：按原结构识别，不再视为异常。
    const old = await upload(qr);
    expect(old.statusCode).toBe(200);
    expect(old.json().verified).toBe(false);
    expect(old.json().structureResolved).toBe(true);
    const currentQr = `intes://answer-sheet/v2/exam-paper/${sheetId}/revision-2`;
    const current = await upload(currentQr);
    expect(current.statusCode).toBe(200);
    expect(current.json().verified).toBe(true);
    // 从未固化过的版本号无法解析出版面：拒绝，而不是静默回退到当前版面。
    await withSerializedState(built.store, (state) => {
      const sheet = (state.examPapers as Array<Record<string, unknown>>).find((item) => item.id === sheetId)!;
      sheet.answerSheetRevisionId = "revision-3";
    });
    const unknown = await upload(`intes://answer-sheet/v2/exam-paper/${sheetId}/revision-4`);
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json().error).toContain("找不到该答题卡版本的版面记录");
    expect((await upload(`intes://answer-sheet/v2/exam-paper/${sheetId}/revision-3`)).statusCode).toBe(200);
  });

  it("按快照区分学号与研题号，在服务端唯一匹配本校学生并拒绝跨校号码", async () => {
    const revisionId = "recognized-revision";
    const students = built.store.loadState().students as Array<{ id: string; schoolId: string }>;
    const student = students.find((item) => item.schoolId === schoolId)!;
    await withSerializedState(built.store, (state) => {
      const paper = (state.examPapers as Array<Record<string, unknown>>).find((item) => item.id === sheetId)!;
      paper.answerSheetRevisionId = revisionId;
      paper.answerSheetSettings = { studentNumberMode: "yantiSchool", yantiSchoolCode: "01", studentNumberDigits: 8 };
      state.students = (state.students as Array<Record<string, unknown>>).map((item) => item.id === student.id ? { ...item, studentNo: "260001", yantiNumber: "YT01260001" } : item);
      const school = (state.schools as Array<Record<string, unknown>>).find((item) => item.id === schoolId);
      if (school) school.yantiSchoolCode = "01";
      const registry = (state.yantiNumberRegistry || []) as Array<{ id: string; number: string }>;
      state.yantiNumberRegistry = [...registry.filter((entry) => entry.id !== `student:${student.id}` && entry.id !== "alias:duplicate-student" && entry.id !== `school:${schoolId}`), { id: `school:${schoolId}`, number: "01" }, { id: `student:${student.id}`, number: "YT01260001" }];
      (state.answerSheetSnapshots as Array<Record<string, unknown>>).push({
        id: "recognized-snapshot", documentId: sheetId, documentType: "paper", schoolId, teacherId: "tch-1", revisionId,
        reason: "download", frozenAt: new Date().toISOString(), title: "识别卡", grade: "高一", schoolYear: "2026-2027", questions: [],
        settings: paper.answerSheetSettings,
        recognition: {
          documentId: sheetId, documentType: "paper", revisionId,
          identity: { mode: "yantiSchool", digits: 6, prefix: "YT01", region: { id: "number", type: "studentNumber", page: 0, x: 0.5, y: 0.1, width: 0.2, height: 0.06 } },
          regions: [
            { id: "choice", type: "choice", page: 0, questionId: "q1", optionCount: 4, direction: "horizontal", x: 0.1, y: 0.3, width: 0.3, height: 0.1 },
            { id: "fill", type: "fill", page: 0, questionId: "q2", x: 0.1, y: 0.5, width: 0.3, height: 0.1 },
            { id: "essay", type: "essay", page: 1, questionId: "q3", x: 0.1, y: 0.1, width: 0.8, height: 0.7 },
          ],
        },
      });
    });
    const data = payload(png);
    const post = (extra: Record<string, string>) => built.app.inject({
      method: "POST",
      url: `/api/scanner/pages?${new URLSearchParams({ schoolId, sheetId, sheetType: "paper", qrPayload: `intes://answer-sheet/v2/exam-paper/${sheetId}/${revisionId}`, ...extra })}`,
      headers: { cookie, "x-inteschool-csrf": csrf, "content-type": data.contentType }, payload: data.body,
    });
    const matched = await post({ recognizedNumber: "260001" });
    expect(matched.statusCode).toBe(200);
    expect(matched.json()).toMatchObject({ studentId: student.id, recognizedIdentity: { mode: "yantiSchool", value: "YT01260001" } });
    expect(matched.json().recognizedRegions.map((region: { type: string }) => region.type)).toEqual(["choice", "fill", "essay"]);
    expect((await post({ recognizedNumber: "26000" })).statusCode).toBe(400);
    await withSerializedState(built.store, (state) => {
      const snapshot = (state.answerSheetSnapshots as Array<Record<string, unknown>>).find((item) => item.id === "recognized-snapshot")!;
      (snapshot.recognition as { identity: { prefix: string } }).identity.prefix = "YT99";
    });
    const foreignPrefix = await post({ recognizedNumber: "260001" });
    expect(foreignPrefix.statusCode).toBe(400);
    expect(foreignPrefix.json().error).toContain("校内研题号");
    await withSerializedState(built.store, (state) => {
      const snapshot = (state.answerSheetSnapshots as Array<Record<string, unknown>>).find((item) => item.id === "recognized-snapshot")!;
      (snapshot.recognition as { identity: { prefix: string } }).identity.prefix = "YT01";
    });
    await withSerializedState(built.store, (state) => {
      (state.students as Array<Record<string, unknown>>).push({ ...(state.students as Array<Record<string, unknown>>).find((item) => item.id === student.id)!, id: "duplicate-student" });
    });
    const duplicate = await post({ recognizedNumber: "260001" });
    expect(duplicate.json()).toMatchObject({ studentId: student.id, status: "assigned" });
    expect((await post({ recognizedNumber: "260001", studentId: "missing-student" })).statusCode).toBe(400);
    await withSerializedState(built.store, (state) => {
      const paper = (state.examPapers as Array<Record<string, unknown>>).find((item) => item.id === sheetId)!;
      paper.answerSheetRevisionId = "student-number-revision";
      paper.answerSheetSettings = { studentNumberMode: "studentNo", studentNumberDigits: 8 };
      (state.answerSheetSnapshots as Array<Record<string, unknown>>).push({
        id: "student-number-snapshot", documentId: sheetId, documentType: "paper", schoolId, teacherId: "tch-1", revisionId: "student-number-revision",
        reason: "download", frozenAt: new Date().toISOString(), title: "学号卡", grade: "高一", schoolYear: "2026-2027", questions: [], settings: paper.answerSheetSettings,
        recognition: { documentId: sheetId, documentType: "paper", revisionId: "student-number-revision", identity: { mode: "studentNo", digits: 6, prefix: "", region: { id: "number", type: "studentNumber", page: 0, x: 0.5, y: 0.1, width: 0.2, height: 0.06 } }, regions: [] },
      });
    });
    const studentNumber = await post({ recognizedNumber: "260001" });
    expect(studentNumber.json()).toMatchObject({ structureResolved: true, recognizedIdentity: { mode: "yantiSchool" } });
    const currentQr = `intes://answer-sheet/v2/exam-paper/${sheetId}/student-number-revision`;
    const byStudentNo = await built.app.inject({
      method: "POST", url: `/api/scanner/pages?${new URLSearchParams({ schoolId, sheetId, sheetType: "paper", qrPayload: currentQr, recognizedNumber: "260001" })}`,
      headers: { cookie, "x-inteschool-csrf": csrf, "content-type": data.contentType }, payload: data.body,
    });
    expect(byStudentNo.statusCode).toBe(200);
    expect(byStudentNo.json().recognizedIdentity).toMatchObject({ mode: "studentNo", value: "260001" });
    // 相同学号重复时绝不猜测身份。
    expect(byStudentNo.json().studentId).toBeNull();
    const manualUpdate = await built.app.inject({
      method: "PATCH", url: `/api/scanner/pages/${matched.json().id}`,
      headers: { cookie, "x-inteschool-csrf": csrf },
      payload: { studentId: student.id, identityMode: "yantiSchool", recognizedNumber: "260001" },
    });
    expect(manualUpdate.statusCode).toBe(200);
    expect(manualUpdate.json()).toMatchObject({ studentId: student.id, recognizedIdentity: { mode: "yantiSchool", value: "YT01260001" } });
    const wrongStudent = (built.store.loadState().students as Array<{ id: string; schoolId: string }>)
      .find((item) => item.schoolId === schoolId && item.id !== student.id && item.id !== "duplicate-student")!;
    const rejectedManual = await built.app.inject({
      method: "PATCH", url: `/api/scanner/pages/${matched.json().id}`,
      headers: { cookie, "x-inteschool-csrf": csrf },
      payload: { studentId: wrongStudent.id, identityMode: "yantiSchool", recognizedNumber: "260001" },
    });
    expect(rejectedManual.statusCode).toBe(400);
    expect(rejectedManual.json().error).toContain("与所选学生不一致");
  });

  it("stores the scan kind of each entry and rejects an unknown kind", async () => {
    const data = payload(png);
    const upload = async (scanKind?: string) => built.app.inject({
      method: "POST",
      url: `/api/scanner/pages?${new URLSearchParams({
        schoolId, sheetId, sheetType: "paper", qrPayload: qr, ...(scanKind ? { scanKind } : {}),
      })}`,
      headers: { cookie, "x-inteschool-csrf": csrf, "content-type": data.contentType },
      payload: data.body,
    });
    const manual = await upload("manual");
    expect(manual.statusCode).toBe(200);
    expect(manual.json().scanKind).toBe("manual");
    const correction = await upload("correction");
    expect(correction.statusCode).toBe(200);
    expect(correction.json().scanKind).toBe("correction");
    // 缺省时按“未批扫描”处理，保证历史记录与网阅入口兼容。
    const ungraded = await upload();
    expect(ungraded.statusCode).toBe(200);
    expect(ungraded.json().scanKind).toBe("ungraded");
    const unknown = await upload("homework");
    expect(unknown.statusCode).toBe(400);
    const records = await built.app.inject({ method: "GET", url: `/api/scanner/pages?schoolId=${schoolId}`, headers: { cookie } });
    const kinds = records.json().map((row: { id: string; scanKind?: string }) => [row.id, row.scanKind]);
    expect(kinds).toEqual(expect.arrayContaining([
      [manual.json().id, "manual"], [correction.json().id, "correction"], [ungraded.json().id, "ungraded"],
    ]));
  });

  it("rejects scans of an answer sheet that belongs to another school", async () => {
    await withSerializedState(built.store, (state) => {
      (state.examPapers as Array<Record<string, unknown>>).push({
        id: "foreign-sheet", schoolId: "sch-2", teacherId: "tch-3", title: "外校答题卡", grade: "高一",
        schoolYear: "2026-2027", hasAnswerSheet: true, answerSheetPublishedAt: new Date().toISOString(),
      });
    });
    const data = payload(png);
    const response = await built.app.inject({
      method: "POST",
      url: `/api/scanner/pages?${new URLSearchParams({ schoolId, sheetId: "foreign-sheet", sheetType: "paper" })}`,
      headers: { cookie, "x-inteschool-csrf": csrf, "content-type": data.contentType },
      payload: data.body,
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().error).toContain("该校答题卡不存在或已撤回发布");
  });

  it("saves per-question review drafts with answer-key comparisons, version locks, and no gradebook side effects", async () => {
    const questions = [
      { id: "choice-1", type: "single", score: 5, answer: "B", options: ["A", "B", "C", "D", "E"] },
      { id: "fill-1", type: "short", score: 4, answer: "42" },
      { id: "essay-1", type: "essay", score: 10, answer: "" },
    ];
    await withSerializedState(built.store, (state) => {
      const sheet = (state.examPapers as Array<Record<string, unknown>>).find((item) => item.id === sheetId)!;
      sheet.questions = questions;
      sheet.answerSheetRevisionId = "grading-rev-1";
    });
    const data = payload(png);
    const scan = await built.app.inject({
      method: "POST",
      url: "/api/scanner/pages?" + new URLSearchParams({
        schoolId, sheetId, sheetType: "paper",
        qrPayload: `intes://answer-sheet/v2/exam-paper/${sheetId}/grading-rev-1`,
      }),
      headers: { cookie, "x-inteschool-csrf": csrf, "content-type": data.contentType },
      payload: data.body,
    });
    expect(scan.statusCode).toBe(200);
    const id = scan.json().id as string;
    const baseUrl = `/api/scanner/pages/${id}`;
    const grade = (entries: unknown, headers = { cookie, "x-inteschool-csrf": csrf }) =>
      built.app.inject({ method: "PATCH", url: baseUrl + "/grading-draft", headers, payload: { entries } });
    const rubric = await built.app.inject({ method: "GET", url: baseUrl + "/grading-questions", headers: { cookie } });
    expect(rubric.statusCode).toBe(200);
    expect(rubric.json()).toEqual([
      { id: "choice-1", number: 1, kind: "choice", fullScore: 5, optionCount: 5 },
      { id: "fill-1", number: 2, kind: "fill", fullScore: 4 },
      { id: "essay-1", number: 3, kind: "essay", fullScore: 10 },
    ]);
    expect((await built.app.inject({ method: "GET", url: baseUrl + "/grading-questions" })).statusCode).toBe(401);
    expect((await grade([{ questionId: "choice-1", observedMark: "B" }], { cookie } as any)).statusCode).toBe(400);
    expect((await grade([{ questionId: "unknown", observedMark: "B" }])).statusCode).toBe(404);
    expect((await grade([
      { questionId: "choice-1", observedMark: "B" },
      { questionId: "choice-1", observedMark: "A" },
    ])).statusCode).toBe(400);
    expect((await grade([{ questionId: "fill-1", observedMark: "×", confirmedScore: 5 }])).statusCode).toBe(400);
    const beforeGrades = structuredClone(built.store.loadState().gradeRecords);
    const saved = await grade([
      { questionId: "choice-1", observedMark: "B" },
      { questionId: "fill-1", observedMark: "×", confirmedScore: 0 },
      { questionId: "essay-1", observedMark: "-2", observedBox: "6", confirmedScore: 6 },
    ]);
    expect(saved.statusCode).toBe(200);
    expect(saved.json().gradingEntries).toMatchObject([
      { questionId: "choice-1", suggestedScore: 5, confirmedScore: null },
      { questionId: "fill-1", suggestedScore: 0, confirmedScore: 0 },
      { questionId: "essay-1", suggestedScore: 6, confirmedScore: 6 },
    ]);
    expect(saved.json()).toMatchObject({ gradingRevisionId: "grading-rev-1", gradingUpdatedBy: "tch-1" });
    expect(built.store.loadState().gradeRecords).toEqual(beforeGrades);
    const schoolStudent = (built.store.loadState().students as Array<{ id: string; schoolId: string }>)
      .find((student) => student.schoolId === schoolId)!;
    const reassigned = await built.app.inject({
      method: "PATCH", url: baseUrl, headers: { cookie, "x-inteschool-csrf": csrf },
      payload: { studentId: schoolStudent.id },
    });
    expect(reassigned.statusCode).toBe(200);
    expect(reassigned.json().gradingEntries).toMatchObject([
      { questionId: "choice-1", confirmedScore: null },
      { questionId: "fill-1", confirmedScore: null },
      { questionId: "essay-1", confirmedScore: null },
    ]);
    const afterReload = await built.app.inject({ method: "GET", url: `/api/scanner/pages?schoolId=${schoolId}`, headers: { cookie } });
    expect(afterReload.json().find((entry: { id: string }) => entry.id === id).gradingEntries).toHaveLength(3);
    // 版面后续调整：已扫描的答题卡仍按原快照识别与评分，不受当前题目影响。
    await withSerializedState(built.store, (state) => {
      const sheet = (state.examPapers as Array<Record<string, unknown>>).find((item) => item.id === sheetId)!;
      sheet.answerSheetRevisionId = "grading-rev-2";
      sheet.questions = [
        { id: "choice-1", type: "single", score: 9, answer: "C", options: ["A", "B", "C", "D"] },
        { id: "essay-2", type: "essay", score: 20, answer: "" },
      ];
    });
    const historicalRubric = await built.app.inject({ method: "GET", url: baseUrl + "/grading-questions", headers: { cookie } });
    expect(historicalRubric.statusCode).toBe(200);
    expect(historicalRubric.json()).toEqual([
      { id: "choice-1", number: 1, kind: "choice", fullScore: 5, optionCount: 5 },
      { id: "fill-1", number: 2, kind: "fill", fullScore: 4 },
      { id: "essay-1", number: 3, kind: "essay", fullScore: 10 },
    ]);
    const historical = await grade([
      { questionId: "choice-1", observedMark: "B" },
      { questionId: "fill-1", observedMark: "√" },
    ]);
    expect(historical.statusCode).toBe(200);
    // 评分始终按快照里的标准答案，而不是当前题目的答案（当前已改为 C）。
    expect(historical.json().gradingEntries).toMatchObject([
      { questionId: "choice-1", suggestedScore: 5 },
      { questionId: "fill-1", suggestedScore: 4 },
    ]);
    expect(historical.json().gradingRevisionId).toBe("grading-rev-1");
    // 快照里不存在的题目（当前版面新增的题）不得录入历史答题卡。
    expect((await grade([{ questionId: "essay-2", observedMark: "-" }])).statusCode).toBe(404);
  });

});
