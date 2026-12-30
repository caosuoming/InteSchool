import { describe, expect, it } from "vitest";
import type { AppState } from "../types.js";
import { runWithState } from "../runtime-db.js";
import { examPaperService } from "./examPaper.js";
import { lectureService } from "./lecture.js";
import { buildAnswerSheetQrPayload, parseAnswerSheetQrPayload } from "../../src/lib/answer-sheet-qr.js";
import type { AnswerSheetSnapshot, ExamPaper, Lecture, LectureSection } from "../../src/types/index.js";
import { sanitizeAnswerSheetRecognition, snapshotRecognition } from "./answer-sheet-snapshot.js";

function state(): AppState {
  return {
    teachers: [], currentTeacherId: null,
    examPapers: [], lectures: [], answerRecords: [],
    questions: [{
      id: "bank-1", teacherId: "teacher-1", schoolId: "school-1", type: "single",
      stem: "题库题干", answer: "A", analysis: "", options: ["1", "2", "3", "4"],
      chapterIds: [], knowledgePointIds: [], difficulty: 3, recommendation: 3,
      usageCount: 0, remark: "", isShared: false, createdAt: "2026-10-01T00:00:00.000Z",
    }],
    answerSheetSnapshots: [],
  } as unknown as AppState;
}

async function paper(): Promise<ExamPaper> {
  return examPaperService.createPaper("teacher-1", "school-1", {
    title: "函数单元卷", chapterIds: [], knowledgePointIds: [], grade: "高一",
    schoolYear: "2026-2027", duration: 60, totalScore: 10,
    questions: [
      { id: "item-1", questionId: "bank-1", type: "single", stem: "第一题", answer: "A", analysis: "", score: 5 },
      { id: "item-2", type: "short", stem: "第二题", answer: "42", analysis: "", score: 5 },
    ],
  });
}

const sections: LectureSection[] = [{
  id: "sec-1", title: "第一章", type: "chapter", content: "",
  children: [{
    id: "sec-2", title: "题目", type: "question", content: "讲义题干",
    questionId: "bank-1", children: [],
  }],
}];

async function lecture(): Promise<Lecture> {
  return lectureService.createLecture("teacher-1", "school-1", {
    title: "函数讲义", chapterIds: [], knowledgePointIds: [], grade: "高一",
    schoolYear: "2026-2027", classIds: [], studentIds: [], sections,
  });
}

function snapshots(state: AppState): AnswerSheetSnapshot[] {
  return (state.answerSheetSnapshots || []) as AnswerSheetSnapshot[];
}

describe("答题卡版面快照：下载即固化", () => {
  it("下载后固化结构，且重复下载不覆盖既有快照", async () => {
    await runWithState(state(), async () => {
      const created = await paper();
      await examPaperService.markAnswerSheetCreated(created.id);
      const exported = await examPaperService.markAnswerSheetExported(created.id);
      expect(exported.answerSheetExportedAt).toBeTruthy();
      const first = await examPaperService.getAnswerSheetSnapshot(created.id, exported.answerSheetRevisionId);
      expect(first).toMatchObject({ documentType: "paper", reason: "download", title: "函数单元卷" });
      expect(first?.questions.map((question) => question.id)).toEqual(["item-1", "item-2"]);
      // 快照与文档隔离：后续写入不会污染已固化的结构。
      expect(first?.questions[0]).toMatchObject({ type: "single", score: 5, answer: "A" });
      await examPaperService.markAnswerSheetExported(created.id);
      const all = await examPaperService.listAnswerSheetSnapshots(created.id);
      expect(all).toHaveLength(1);
      expect(all[0].frozenAt).toBe(first!.frozenAt);
    });
  });

  it("下载后冻结版面：标题、题目、编排一律拒绝修改", async () => {
    await runWithState(state(), async () => {
      const created = await paper();
      await examPaperService.markAnswerSheetCreated(created.id);
      await examPaperService.markAnswerSheetExported(created.id);
      await expect(examPaperService.updatePaper(created.id, { title: "改名" }))
        .rejects.toThrow("不能调整答题卡版面");
      await expect(examPaperService.updatePaper(created.id, {
        questions: [{ ...created.questions[0], score: 9 }, created.questions[1]],
      })).rejects.toThrow("不能调整答题卡版面");
      await expect(examPaperService.updatePaper(created.id, { layoutMode: "flat" }))
        .rejects.toThrow();
      await expect(examPaperService.markAnswerSheetCreated(created.id, {
        paperSize: "A3", mode: "blank", studentNumberDigits: 8, choiceLayout: "concentrated",
      })).rejects.toThrow("不能调整答题卡版面");
    });
  });

  it("下载或扫描后不能绕过冻结改设置或清除锁定；完全撤销后才轮换版本", async () => {
    await runWithState(state(), async () => {
      const created = await paper();
      const marked = (await examPaperService.markAnswerSheetCreated(created.id))!;
      const exported = await examPaperService.markAnswerSheetExported(created.id, undefined, undefined, {
        version: 1, flowKeys: ["question-item-1", "question-item-2"], columnKeys: [["question-item-1"], ["question-item-2"]],
      });
      const scanned = await examPaperService.markAnswerSheetScanned(created.id, exported.answerSheetRevisionId);
      const revision = scanned.answerSheetRevisionId;
      const snapshot = await examPaperService.getAnswerSheetSnapshot(created.id, revision);
      expect(snapshot?.layout?.columnKeys).toEqual([["question-item-1"], ["question-item-2"]]);
      expect(snapshot?.layout?.templateVersion).toBeUndefined();
      const preservedLayout = structuredClone(snapshot?.layout);
      await examPaperService.markAnswerSheetExported(created.id, undefined, undefined, {
        version: 1, templateVersion: 3, flowKeys: ["question-item-1", "question-item-2"], columnKeys: [["question-item-1", "question-item-2"]],
      });
      expect((await examPaperService.getAnswerSheetSnapshot(created.id, revision))?.layout).toEqual(preservedLayout);
      await expect(examPaperService.updatePaper(created.id, { answerSheetSettings: { ...created.answerSheetSettings, paperSize: "A3" } })).rejects.toThrow("不能调整答题卡版面");
      await expect(examPaperService.updatePaper(created.id, { answerSheetScannedAt: undefined })).resolves.toMatchObject({
        answerSheetScannedAt: scanned.answerSheetScannedAt,
      });
      await examPaperService.revokeAnswerSheetDownload(created.id);
      expect((await examPaperService.getPaper(created.id))?.answerSheetRevisionId).toBe(revision);
      await expect(examPaperService.updatePaper(created.id, { title: "仍锁定" })).rejects.toThrow("扫描");
      const revoked = await examPaperService.revokeAnswerSheetScan(created.id);
      expect(revoked.answerSheetRevisionId).not.toBe(revision);
      expect((await examPaperService.getAnswerSheetSnapshot(created.id, revision))?.layout).toEqual(snapshot?.layout);
      expect(marked.answerSheetRevisionId).toBe(revision);
    });
  });

  it("讲义引用的题库题目不能在下载/扫描后绕过冻结", async () => {
    const shared = state();
    await runWithState(shared, async () => {
      const created = await lecture();
      const marked = (await lectureService.markAnswerSheetCreated(created.id))!;
      await lectureService.markAnswerSheetExported(created.id);
      const { questionService } = await import("./question.js");
      await expect(questionService.updateQuestion("bank-1", { stem: "新题干" })).rejects.toThrow("已下载或已扫描的答题卡");
      await expect(questionService.updateQuestion("bank-1", { remark: "仅修改备注" })).resolves.toMatchObject({ remark: "仅修改备注" });
      await lectureService.revokeAnswerSheetDownload(created.id);
      await expect(questionService.updateQuestion("bank-1", { stem: "撤销后新题干" }, "add")).resolves.toMatchObject({ stem: "撤销后新题干" });
      expect((await lectureService.getAnswerSheetSnapshot(created.id, marked.answerSheetRevisionId))?.questions[0].stem).toBe("题库题干");
    });
  });

  it("历史快照没有分栏时不伪造新坐标，且非法分栏不写入", async () => {
    await runWithState(state(), async () => {
      const created = await paper();
      await examPaperService.markAnswerSheetCreated(created.id);
      const exported = await examPaperService.markAnswerSheetExported(created.id, undefined, undefined, {
        version: 1, flowKeys: ["a"], columnKeys: [["b"]],
      });
      const snapshot = await examPaperService.getAnswerSheetSnapshot(created.id, exported.answerSheetRevisionId);
      expect(snapshot?.layout).toBeUndefined();
      expect(snapshotRecognition(snapshot!).regions).toEqual([]);
    });
  });

  it("撤销下载后可继续调整，并轮换版本号；旧二维码仍解析旧快照", async () => {
    await runWithState(state(), async () => {
      const created = await paper();
      await examPaperService.markAnswerSheetCreated(created.id);
      const exported = await examPaperService.markAnswerSheetExported(created.id);
      const oldRevision = exported.answerSheetRevisionId!;
      const oldQr = buildAnswerSheetQrPayload("exam-paper", created.id, oldRevision);

      const revoked = await examPaperService.revokeAnswerSheetDownload(created.id);
      expect(revoked.answerSheetExportedAt).toBeUndefined();
      expect(revoked.answerSheetRevisionId).not.toBe(oldRevision);

      const edited = await examPaperService.updatePaper(created.id, { title: "改名后的卷子" });
      expect(edited.title).toBe("改名后的卷子");
      const newQr = buildAnswerSheetQrPayload("exam-paper", created.id, edited.answerSheetRevisionId);
      expect(newQr).not.toBe(oldQr);

      const parsedOld = parseAnswerSheetQrPayload(oldQr);
      expect(parsedOld).toEqual({ resourceType: "exam-paper", resourceId: created.id, revisionId: oldRevision });
      const oldSnapshot = await examPaperService.getAnswerSheetSnapshot(created.id, parsedOld!.revisionId);
      expect(oldSnapshot?.title).toBe("函数单元卷");
      expect(oldSnapshot?.revokedAt).toBeTruthy();
      // 新版本尚未固化：没有快照，扫描时应回退到当前版面。
      expect(await examPaperService.getAnswerSheetSnapshot(created.id, edited.answerSheetRevisionId)).toBeNull();
    });
  });
});

describe("答题卡版面快照：扫描即固化", () => {
  it("保存实际识别位置且不覆盖旧快照，无坐标的历史版本保留身份规则", async () => {
    await runWithState(state(), async () => {
      const created = await paper();
      await examPaperService.markAnswerSheetCreated(created.id, {
        paperSize: "A4", mode: "blank", studentNumberDigits: 8, studentNumberMode: "studentNo", choiceLayout: "inline",
        widePaperColumns: 2, a4Columns: 1, answerBoxStyle: "solid", stemFontSize: 12,
      });
      const current = (await examPaperService.getPaper(created.id))!;
      const recognition = {
        documentId: created.id, documentType: "paper" as const, revisionId: current.answerSheetRevisionId!,
        identity: { mode: "studentNo" as const, digits: 8, prefix: "", region: { id: "number", type: "studentNumber" as const, page: 0, x: 0.5, y: 0.1, width: 0.2, height: 0.05 } },
        regions: [{ id: "item-1", type: "choice" as const, questionId: "item-1", page: 0, optionCount: 4, direction: "horizontal" as const, x: 0.1, y: 0.3, width: 0.3, height: 0.05 }],
      };
      await examPaperService.markAnswerSheetExported(created.id, current.answerSheetSettings, recognition);
      const saved = await examPaperService.getAnswerSheetSnapshot(created.id, current.answerSheetRevisionId);
      expect(saved?.recognition).toEqual({ ...recognition, title: "函数单元卷" });
      expect(snapshotRecognition(saved!).title).toBe("函数单元卷");
      await examPaperService.markAnswerSheetExported(created.id, current.answerSheetSettings, { ...recognition, regions: [] });
      expect((await examPaperService.getAnswerSheetSnapshot(created.id, current.answerSheetRevisionId))?.recognition).toEqual({ ...recognition, title: "函数单元卷" });
      expect(sanitizeAnswerSheetRecognition({ ...recognition, title: "伪造标题" }, current, "paper")).toMatchObject({ title: "函数单元卷" });
      expect(sanitizeAnswerSheetRecognition({ ...recognition, regions: [{
        id: "only-a", type: "choice", questionId: "item-1", page: 0, option: "A", optionCount: 4, x: 0.1, y: 0.3, width: 0.1, height: 0.05,
      }] }, current, "paper")).toBeUndefined();
      const history = saved ? snapshotRecognition({ ...saved, recognition: undefined }) : null;
      expect(history).toMatchObject({ identity: { mode: "studentNo", digits: 8 }, regions: [] });
    });
  });

  it("首次扫描当前版本即固化并锁定，重复扫描不改变快照", async () => {
    await runWithState(state(), async () => {
      const created = await paper();
      const marked = (await examPaperService.markAnswerSheetCreated(created.id))!;
      const scanned = await examPaperService.markAnswerSheetScanned(created.id, marked.answerSheetRevisionId);
      expect(scanned.answerSheetScannedAt).toBeTruthy();
      const snapshot = await examPaperService.getAnswerSheetSnapshot(created.id, marked.answerSheetRevisionId);
      expect(snapshot?.reason).toBe("scan");
      await expect(examPaperService.updatePaper(created.id, { title: "扫描后改名" }))
        .rejects.toThrow("不能调整答题卡版面");
      await examPaperService.markAnswerSheetScanned(created.id, marked.answerSheetRevisionId);
      expect(await examPaperService.listAnswerSheetSnapshots(created.id)).toHaveLength(1);
    });
  });

  it("扫描历史版本不会固化或锁定当前版面", async () => {
    await runWithState(state(), async () => {
      const created = await paper();
      await examPaperService.markAnswerSheetCreated(created.id);
      const exported = await examPaperService.markAnswerSheetExported(created.id);
      const oldRevision = exported.answerSheetRevisionId!;
      await examPaperService.revokeAnswerSheetDownload(created.id);
      const current = (await examPaperService.getPaper(created.id))!;

      const scanned = await examPaperService.markAnswerSheetScanned(created.id, oldRevision);
      expect(scanned.answerSheetScannedAt).toBeUndefined();
      expect(await examPaperService.listAnswerSheetSnapshots(created.id)).toHaveLength(1);
      expect(current.answerSheetRevisionId).not.toBe(oldRevision);
      // 当前版面没有被历史扫描件锁定。
      await examPaperService.updatePaper(created.id, { title: "仍可调整" });
    });
  });

  it("撤销扫描后解除锁定并轮换版本号，历史扫描件仍按原快照识别", async () => {
    await runWithState(state(), async () => {
      const created = await paper();
      const marked = (await examPaperService.markAnswerSheetCreated(created.id))!;
      const scanned = await examPaperService.markAnswerSheetScanned(created.id, marked.answerSheetRevisionId);
      const oldRevision = scanned.answerSheetRevisionId!;
      const revoked = await examPaperService.revokeAnswerSheetScan(created.id);
      expect(revoked.answerSheetScannedAt).toBeUndefined();
      expect(revoked.answerSheetRevisionId).not.toBe(oldRevision);
      await examPaperService.updatePaper(created.id, { title: "撤销扫描后改名" });
      const snapshot = await examPaperService.getAnswerSheetSnapshot(created.id, oldRevision);
      expect(snapshot?.title).toBe("函数单元卷");
      expect(snapshot?.questions.map((question) => question.id)).toEqual(["item-1", "item-2"]);
    });
  });
});

describe("答题卡版面快照：讲义对称实现", () => {
  it("讲义下载后固化并冻结 sections 与标题", async () => {
    await runWithState(state(), async () => {
      const created = await lecture();
      await lectureService.markAnswerSheetCreated(created.id);
      const exported = await lectureService.markAnswerSheetExported(created.id);
      expect(exported.answerSheetExportedAt).toBeTruthy();
      const snapshot = await lectureService.getAnswerSheetSnapshot(created.id, exported.answerSheetRevisionId);
      expect(snapshot).toMatchObject({ documentType: "lecture", reason: "download" });
      expect(snapshot?.questions.map((question) => question.id)).toEqual(["sec-2"]);
      expect(snapshot?.projects).toEqual([{ id: "sec-1", name: "第一章" }]);

      await expect(lectureService.updateLecture(created.id, { title: "改名" }))
        .rejects.toThrow("不能调整答题卡版面");
      await expect(lectureService.updateLecture(created.id, { sections: [] }))
        .rejects.toThrow("不能调整答题卡版面");
    });
  });

  it("讲义撤销下载后可调整，扫描按原快照识别", async () => {
    await runWithState(state(), async () => {
      const created = await lecture();
      await lectureService.markAnswerSheetCreated(created.id);
      const exported = await lectureService.markAnswerSheetExported(created.id);
      const oldRevision = exported.answerSheetRevisionId!;
      const revoked = await lectureService.revokeAnswerSheetDownload(created.id);
      expect(revoked.answerSheetRevisionId).not.toBe(oldRevision);
      await lectureService.updateLecture(created.id, { title: "改名的讲义" });
      const snapshot = await lectureService.getAnswerSheetSnapshot(created.id, oldRevision);
      expect(snapshot?.title).toBe("函数讲义");
      expect(snapshot?.questions).toHaveLength(1);
    });
  });

  it("讲义扫描当前版本即固化并锁定", async () => {
    await runWithState(state(), async () => {
      const created = await lecture();
      const marked = (await lectureService.markAnswerSheetCreated(created.id))!;
      const scanned = await lectureService.markAnswerSheetScanned(created.id, marked.answerSheetRevisionId);
      expect(scanned.answerSheetScannedAt).toBeTruthy();
      await expect(lectureService.updateLecture(created.id, { title: "扫描后改名" }))
        .rejects.toThrow("不能调整答题卡版面");
      await lectureService.revokeAnswerSheetScan(created.id);
      await lectureService.updateLecture(created.id, { title: "撤销后改名" });
    });
  });
});

describe("答题卡版面快照：历史数据兼容与二维码解析", () => {
  it("无版本号、无快照的旧答题卡保持原有行为", async () => {
    await runWithState(state(), async () => {
      const created = await paper();
      await examPaperService.markAnswerSheetCreated(created.id);
      const current = (await examPaperService.getPaper(created.id))!;
      // 没有任何快照：解析返回 null，由调用方按“版本一致”回退到当前版面。
      expect(await examPaperService.getAnswerSheetSnapshot(created.id, current.answerSheetRevisionId)).toBeNull();
      expect(await examPaperService.listAnswerSheetSnapshots(created.id)).toEqual([]);
      // 未固化过的文档不轮换版本号。
      const revoked = await examPaperService.revokeAnswerSheetDownload(created.id);
      expect(revoked.answerSheetRevisionId).toBe(current.answerSheetRevisionId);
    });
  });

  it("二维码解析区分 v1/v2 并拒绝不可信载荷", () => {
    expect(parseAnswerSheetQrPayload("intes://answer-sheet/v1/exam-paper/paper-1"))
      .toEqual({ resourceType: "exam-paper", resourceId: "paper-1" });
    expect(parseAnswerSheetQrPayload("intes://answer-sheet/v2/lecture/lec%201/rev%2F1"))
      .toEqual({ resourceType: "lecture", resourceId: "lec 1", revisionId: "rev/1" });
    expect(parseAnswerSheetQrPayload("intes://answer-sheet/v1/exam-paper/paper-1/rev")).toBeNull();
    expect(parseAnswerSheetQrPayload("intes://answer-sheet/v2/exam-paper/paper-1")).toBeNull();
    expect(parseAnswerSheetQrPayload("intes://answer-sheet/v3/exam-paper/paper-1")).toBeNull();
    expect(parseAnswerSheetQrPayload("intes://answer-sheet/v2/exam-paper/paper-1/%E0%A4%A")).toBeNull();
    expect(parseAnswerSheetQrPayload(null)).toBeNull();
  });

  it("快照写入后与文档完全隔离", async () => {
    const shared = state();
    await runWithState(shared, async () => {
      const created = await paper();
      const marked = (await examPaperService.markAnswerSheetCreated(created.id))!;
      await examPaperService.markAnswerSheetExported(created.id);
      const snapshot = (await examPaperService.getAnswerSheetSnapshot(created.id, marked.answerSheetRevisionId))!;
      expect(snapshot).toBeTruthy();
      const before = JSON.stringify({ ...snapshot, revokedAt: undefined });
      // 撤销并调整文档，快照的版面内容不得变化（仅追加撤销时间）。
      await examPaperService.revokeAnswerSheetDownload(created.id);
      await examPaperService.updatePaper(created.id, { title: "新标题", questions: [] });
      const stored = snapshots(shared)[0];
      expect(JSON.stringify({ ...stored, revokedAt: undefined })).toBe(before);
      expect(stored.revokedAt).toBeTruthy();
      expect(stored.questions).toHaveLength(2);
    });
  });
});
