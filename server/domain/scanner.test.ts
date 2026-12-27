import { describe, expect, it } from "vitest";
import { runWithState } from "../runtime-db.js";
import type { AppState } from "../types.js";
import { isPublicRpcCall } from "../rpc.js";
import { createThirdPartyCard, scannerService } from "./scanner.js";
import type { TeacherRecord } from "../types.js";

const sheet = (id: string, schoolId: string, published = true) => ({
  id, title: `资源 ${id}`, grade: "高一", schoolYear: "2026-2027", schoolId,
  teacherId: "secret-owner", questions: [{ answer: "secret" }],
  hasAnswerSheet: true, answerSheetPublishedAt: published ? "2026-10-18T00:00:00Z" : undefined,
});

describe("scanner device resource list", () => {
  it("exposes only published sheet metadata from the selected school", async () => {
    const state: AppState = {
      teachers: [{ id: "secret-owner", schoolId: "school-1", subject: "数学" } as TeacherRecord], currentTeacherId: null,
      schoolClasses: [{ id: "class-1", schoolId: "school-1", grade: "高一", name: "一班" }],
      schools: [{ id: "school-1" }, { id: "school-2" }],
      examPapers: [{ ...sheet("a", "school-1"), classIds: ["class-1"] }, sheet("draft", "school-1", false), sheet("foreign", "school-2")],
      lectures: [{ ...sheet("b", "school-1"), answerSheetRevisionId: "rev-b", answerSheetPublishedAt: "2026-10-19T00:00:00Z" }],
    };
    await runWithState(state, async () => {
      const items = await scannerService.listPublishedAnswerSheets("school-1");
      expect(items).toEqual([
        { id: "b", type: "lecture", title: "资源 b", grade: "高一", schoolYear: "2026-2027", answerSheetRevisionId: "rev-b", publishedAt: "2026-10-19T00:00:00Z", subject: "数学", classes: [] },
        { id: "a", type: "paper", title: "资源 a", grade: "高一", schoolYear: "2026-2027", publishedAt: "2026-10-18T00:00:00Z", subject: "数学", classes: [{ id: "class-1", name: "高一 · 一班" }] },
      ]);
      expect(JSON.stringify(items)).not.toContain("secret");
      await expect(scannerService.listPublishedAnswerSheets("missing")).rejects.toThrow("学校不存在");
      await expect(scannerService.listPublishedAnswerSheets("")).rejects.toThrow("请选择有效的学校");
    });
  });

  it("includes legacy sheets with student records even without an explicit publish flag", async () => {
    const state = {
      teachers: [{ id: "owner", schoolId: "school-1" }],
      schools: [{ id: "school-1" }],
      examPapers: [{ ...sheet("used", "school-1", false), teacherId: "owner", hasAnswerSheet: false }],
      lectures: [],
      answerRecords: [{ id: "record", studentId: "s1", questionId: "q1", lectureId: "used", score: "done", answeredAt: "2026-10-19T12:00:00Z" }],
    } as unknown as AppState;
    await runWithState(state, async () => {
      const items = await scannerService.listPublishedAnswerSheets("school-1");
      expect(items).toEqual([expect.objectContaining({ id: "used", type: "paper", publishedAt: "2026-10-19T12:00:00Z" })]);
    });
  });

  it("persists annotations and rejects cross-school and invalid paper associations", async () => {
    const owner = { id: "teacher-1", schoolId: "school-1" } as TeacherRecord;
    const other = { id: "teacher-2", schoolId: "school-2" } as TeacherRecord;
    const state: AppState = {
      teachers: [owner, other], currentTeacherId: null, schools: [{ id: "school-1" }],
      examPapers: [{ id: "paper-1", teacherId: "teacher-1", schoolId: "school-1" }, { id: "paper-2", teacherId: "teacher-2", schoolId: "school-2" }],
      thirdPartyCards: [],
    };
    await runWithState(state, async () => {
      const card = await createThirdPartyCard({ fileId: "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa", fileName: "scan.png" }, owner);
      expect(await scannerService.listThirdPartyCards("school-1", owner)).toHaveLength(1);
      await expect(scannerService.listThirdPartyCards("school-1", other)).rejects.toThrow("无权");
      await expect(scannerService.updateThirdPartyCard(card.id, { fileName: "forged" }, other)).rejects.toThrow("无权");
      await expect(scannerService.updateThirdPartyCard(card.id, { paperId: "paper-2" }, owner)).rejects.toThrow("无权");
      await expect(scannerService.updateThirdPartyCard(card.id, { regions: [{ id: "r1", type: "choice", x: 0.9, y: 0, width: 0.2, height: 0.5 }] }, owner)).rejects.toThrow("边界");
      const updated = await scannerService.updateThirdPartyCard(card.id, {
        paperId: "paper-1", regions: [{ id: "r1", type: "choice", x: 0.1, y: 0.2, width: 0.3, height: 0.4 }],
      }, owner);
      expect(updated.paperId).toBe("paper-1");
      expect((await scannerService.listThirdPartyCards("school-1", owner))[0].regions).toEqual(updated.regions);
    });
  });

  it("only exposes the scanner read endpoint publicly", () => {
    expect(isPublicRpcCall("scanner", "listPublishedAnswerSheets")).toBe(true);
    expect(isPublicRpcCall("scanner", "scan")).toBe(false);
    expect(isPublicRpcCall("scanner", "listThirdPartyCards")).toBe(false);
    expect(isPublicRpcCall("scanner", "updateThirdPartyCard")).toBe(false);
    // 扫描端“选择用户”窗口的教师名单必须登录后才能读取。
    expect(isPublicRpcCall("scanner", "listSchoolTeachers")).toBe(false);
    expect(isPublicRpcCall("scanner", "getAnswerSheetScanStructure")).toBe(false);
  });

  it("按版本读取不含答案的识别结构并校验学校归属", async () => {
    const owner = { id: "owner", schoolId: "school-1" } as TeacherRecord;
    const foreign = { id: "foreign", schoolId: "school-2" } as TeacherRecord;
    const state = {
      teachers: [owner, foreign], currentTeacherId: null, schools: [{ id: "school-1" }, { id: "school-2" }],
      examPapers: [{
        id: "paper-1", title: "当前卷", teacherId: "owner", schoolId: "school-1", answerSheetRevisionId: "current", answerSheetPublishedAt: "2026-01-01T00:00:00Z",
        answerSheetSettings: { studentNumberMode: "yantiSchool", yantiSchoolCode: "02", studentNumberDigits: 8 },
      }],
      answerSheetSnapshots: [{
        id: "snapshot", documentId: "paper-1", documentType: "paper", schoolId: "school-1", teacherId: "owner", revisionId: "old",
        reason: "download", frozenAt: "2026-01-01T00:00:00Z", title: "历史卷", grade: "高一", schoolYear: "2026",
        settings: { studentNumberMode: "yantiJoint", studentNumberDigits: 8 },
        questions: [{ id: "q1", type: "single", stem: "秘密答案", answer: "A" }],
        recognition: { documentId: "paper-1", documentType: "paper", revisionId: "old", identity: { mode: "yantiJoint", digits: 8, prefix: "YT" }, regions: [] },
      }],
    } as unknown as AppState;
    await runWithState(state, () => {
      const history = scannerService.getAnswerSheetScanStructure("school-1", "paper", "paper-1", "old", owner);
      expect(history?.identity).toMatchObject({ mode: "yantiJoint", digits: 8, prefix: "YT" });
      expect(history?.title).toBe("历史卷");
      expect(JSON.stringify(history)).not.toContain("秘密答案");
      expect(scannerService.getAnswerSheetScanStructure("school-1", "paper", "paper-1", "current", owner)?.identity.mode).toBe("yantiSchool");
      expect(() => scannerService.getAnswerSheetScanStructure("school-1", "paper", "paper-1", "unknown", owner)).toThrow("找不到");
      expect(() => scannerService.getAnswerSheetScanStructure("school-2", "paper", "paper-1", "old", owner)).toThrow("无权");
      expect(() => scannerService.getAnswerSheetScanStructure("school-2", "paper", "paper-1", "old", foreign)).toThrow("答题卡不存在");
    });
  });

  it("lists only active teachers of the caller's own school for the user picker", async () => {
    const owner = {
      id: "teacher-1", schoolId: "school-1", name: "张老师", subject: "数学",
      email: "owner@example.com", phone: "13800000000",
      affiliations: [{ id: "aff-1", schoolId: "school-1", status: "active", subject: "数学" }],
    } as unknown as TeacherRecord;
    const colleague = {
      id: "teacher-2", schoolId: "school-1", name: "王老师", subject: "语文",
      email: "colleague@example.com",
      affiliations: [{ id: "aff-2", schoolId: "school-1", status: "active", subject: "语文" }],
    } as unknown as TeacherRecord;
    const outsider = {
      id: "teacher-3", schoolId: "school-2", name: "外校老师", subject: "英语",
      affiliations: [{ id: "aff-3", schoolId: "school-2", status: "active", subject: "英语" }],
    } as unknown as TeacherRecord;
    const pending = {
      id: "teacher-4", schoolId: null, name: "待审核老师", subject: "物理",
      affiliations: [{ id: "aff-4", schoolId: "school-1", status: "pending", subject: "物理" }],
    } as unknown as TeacherRecord;
    const disabled = {
      id: "teacher-5", schoolId: "school-1", name: "已停用老师", subject: "化学",
      accountDisabled: true,
      affiliations: [{ id: "aff-5", schoolId: "school-1", status: "active", subject: "化学" }],
    } as unknown as TeacherRecord;
    const state: AppState = {
      teachers: [owner, colleague, outsider, pending, disabled], currentTeacherId: null,
      schools: [{ id: "school-1" }, { id: "school-2" }],
    };
    await runWithState(state, async () => {
      expect(await scannerService.listSchoolTeachers("school-1", owner)).toEqual([
        { id: "teacher-2", name: "王老师", subject: "语文" },
        { id: "teacher-1", name: "张老师", subject: "数学" },
      ]);
      // 不暴露邮箱、手机号等账号信息。
      expect(JSON.stringify(await scannerService.listSchoolTeachers("school-1", owner))).not.toContain("@");
      await expect(scannerService.listSchoolTeachers("school-2", owner)).rejects.toThrow("无权");
    });
  });

  it("adds a third-party card to the selected school teacher and refuses anyone else", async () => {
    const owner = {
      id: "teacher-1", schoolId: "school-1",
      affiliations: [{ id: "aff-1", schoolId: "school-1", status: "active" }],
    } as unknown as TeacherRecord;
    const colleague = {
      id: "teacher-2", schoolId: "school-1",
      affiliations: [{ id: "aff-2", schoolId: "school-1", status: "active" }],
    } as unknown as TeacherRecord;
    const outsider = {
      id: "teacher-3", schoolId: "school-2",
      affiliations: [{ id: "aff-3", schoolId: "school-2", status: "active" }],
    } as unknown as TeacherRecord;
    const state: AppState = {
      teachers: [owner, colleague, outsider], currentTeacherId: null,
      schools: [{ id: "school-1" }, { id: "school-2" }],
      examPapers: [], thirdPartyCards: [],
    };
    await runWithState(state, async () => {
      const fileId = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
      const card = await createThirdPartyCard({ fileId, fileName: "给同事.png" }, owner, "teacher-2");
      expect(card).toMatchObject({ teacherId: "teacher-2", schoolId: "school-1" });
      // 卡片归被选择的教师：登录者本人不再看到，同事可以看到。
      expect(await scannerService.listThirdPartyCards("school-1", owner)).toHaveLength(0);
      expect(await scannerService.listThirdPartyCards("school-1", colleague)).toHaveLength(1);
      await expect(createThirdPartyCard({ fileId, fileName: "外校.png" }, owner, "teacher-3")).rejects.toThrow("本校教师");
      await expect(createThirdPartyCard({ fileId, fileName: "未知.png" }, owner, "missing")).rejects.toThrow("本校教师");
      // 不指定归属人时保持原有行为：归当前登录的教师本人。
      const own = await createThirdPartyCard({ fileId, fileName: "自己的.png" }, owner);
      expect(own.teacherId).toBe("teacher-1");
    });
  });
});
