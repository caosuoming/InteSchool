import { describe, expect, it } from "vitest";
import type { AppState, SessionUser, TeacherRecord } from "../types.js";
import { invokeRpc } from "../rpc.js";
import { serviceParameters } from "../service-metadata.js";
import type { DatabaseStore } from "../database.js";
import type { ExamPaper, Lecture } from "../../src/types/index.js";

const now = "2026-10-01T00:00:00.000Z";

function teacher(id: string, schoolId: string): TeacherRecord {
  return {
    id, email: `${id}@example.com`, name: id, avatar: "", schoolId, subject: "数学",
    status: "active", role: "teacher", roles: ["teacher"], subjectGroupIds: [], prepGroupIds: [],
    affiliations: [], currentAffiliationId: null, createdAt: now,
  };
}

function session(teacherId: string): SessionUser {
  return { userId: `user-${teacherId}`, teacherId, email: null, csrfToken: "csrf", expiresAt: now };
}

function paper(): ExamPaper {
  return {
    id: "paper-1", teacherId: "owner", schoolId: "school-1", title: "试卷", grade: "高一",
    schoolYear: "2026-2027", duration: 60, totalScore: 5, chapterIds: [], knowledgePointIds: [],
    questions: [{ id: "item-1", type: "single", stem: "题干", answer: "A", analysis: "", score: 5 }],
    classIds: [], studentIds: [], status: "draft", createdAt: now, updatedAt: now,
    hasAnswerSheet: true, answerSheetRevisionId: "rev-1",
  };
}

function lecture(): Lecture {
  return {
    id: "lecture-1", teacherId: "owner", schoolId: "school-1", title: "讲义", grade: "高一",
    schoolYear: "2026-2027", chapterIds: [], knowledgePointIds: [], classIds: [], studentIds: [],
    sections: [], status: "draft", version: 1, createdAt: now, updatedAt: now,
    hasAnswerSheet: true, answerSheetRevisionId: "rev-1",
  };
}

function state(): AppState {
  return {
    teachers: [
      teacher("owner", "school-1"),
      teacher("colleague", "school-1"),
      teacher("outsider", "school-2"),
    ],
    currentTeacherId: null,
    examPapers: [paper()],
    lectures: [lecture()],
    answerSheetSnapshots: [{
      id: "snapshot-1", schoolId: "school-1", teacherId: "owner", documentType: "paper",
      documentId: "paper-1", revisionId: "rev-1", reason: "download", frozenAt: now,
      title: "试卷", grade: "高一", schoolYear: "2026-2027",
      questions: [{ id: "item-1", type: "single", stem: "题干", score: 5, answer: "A" }],
    }],
    answerRecords: [],
    questions: [],
  } as unknown as AppState;
}

function storeFor(appState: AppState): DatabaseStore {
  // 与生产一致的共享快照模式：withSerializedState 会基于 readState 创建草稿，
  // 写入只落到草稿上，测试通过草稿结果验证。
  return {
    loadState: () => appState,
    readState: () => appState,
    saveState: async (_before: AppState, after: AppState) => {
      Object.assign(appState, after);
    },
  } as unknown as DatabaseStore;
}

describe("答题卡版面版本 RPC 权限", () => {
  it("注册了撤销与快照查询方法", () => {
    const parameters = serviceParameters as Record<string, Record<string, readonly string[]>>;
    for (const service of ["examPaper", "lecture"]) {
      for (const method of [
        "markAnswerSheetExported", "revokeAnswerSheetDownload", "revokeAnswerSheetScan",
        "listAnswerSheetSnapshots", "getAnswerSheetSnapshot",
      ]) {
        expect(parameters[service]?.[method], `${service}.${method}`).toBeTruthy();
      }
    }
  });

  it("资源所有者与本校教师可读取快照", async () => {
    const appState = state();
    const store = storeFor(appState);
    const byOwner = await invokeRpc(store, session("owner"), "examPaper", "getAnswerSheetSnapshot", ["paper-1", "rev-1"]);
    expect(byOwner).toMatchObject({ id: "snapshot-1", documentId: "paper-1" });
    const byColleague = await invokeRpc(store, session("colleague"), "examPaper", "listAnswerSheetSnapshots", ["paper-1"]);
    expect(byColleague).toHaveLength(1);
  });

  it("其他学校教师无权读取快照", async () => {
    const store = storeFor(state());
    await expect(invokeRpc(store, session("outsider"), "examPaper", "getAnswerSheetSnapshot", ["paper-1", "rev-1"]))
      .rejects.toThrow("无权");
    await expect(invokeRpc(store, session("outsider"), "lecture", "listAnswerSheetSnapshots", ["lecture-1"]))
      .rejects.toThrow("无权");
  });

  it("未登录调用被拒绝", async () => {
    const store = storeFor(state());
    await expect(invokeRpc(store, null, "examPaper", "listAnswerSheetSnapshots", ["paper-1"]))
      .rejects.toThrow("请先登录");
  });

  it("撤销下载/撤销扫描仅资源所有者可执行", async () => {
    const appState = state();
    const store = storeFor(appState);
    await expect(invokeRpc(store, session("colleague"), "examPaper", "revokeAnswerSheetDownload", ["paper-1"]))
      .rejects.toThrow("无权");
    await expect(invokeRpc(store, session("colleague"), "lecture", "revokeAnswerSheetScan", ["lecture-1"]))
      .rejects.toThrow("无权");
    const revoked = await invokeRpc(store, session("owner"), "examPaper", "revokeAnswerSheetDownload", ["paper-1"]);
    expect(revoked).toMatchObject({ id: "paper-1" });
    // 已固化的版本被撤销后必须轮换版本号，旧二维码继续解析旧快照。
    expect((revoked as ExamPaper).answerSheetRevisionId).not.toBe("rev-1");
    expect((revoked as ExamPaper).answerSheetExportedAt).toBeUndefined();
    const snapshot = await invokeRpc(store, session("owner"), "examPaper", "getAnswerSheetSnapshot", ["paper-1", "rev-1"]);
    expect(snapshot).toMatchObject({ id: "snapshot-1" });
  });

  it("下载即固化并写入快照", async () => {
    const appState = state();
    delete (appState.examPapers as ExamPaper[])[0].answerSheetRevisionId;
    (appState.answerSheetSnapshots as Array<{ documentId: string }>)[0].documentId = "other-document";
    const store = storeFor(appState);
    const exported = await invokeRpc(store, session("owner"), "examPaper", "markAnswerSheetExported", ["paper-1"]);
    expect((exported as ExamPaper).answerSheetExportedAt).toBeTruthy();
    // 无版本号的历史数据同样固化，生成无版本快照，旧 v1 二维码仍可解析。
    const listed = await invokeRpc(store, session("owner"), "examPaper", "listAnswerSheetSnapshots", ["paper-1"]) as Array<{
      reason: string; revisionId?: string; questions: unknown[];
    }>;
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ reason: "download" });
    expect(listed[0].revisionId).toBeUndefined();
    expect(listed[0].questions).toHaveLength(1);
  });
});
