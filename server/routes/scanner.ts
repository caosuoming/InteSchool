import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { readFile, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { DatabaseStore } from "../database.js";
import type { ServerConfig } from "../config.js";
import type { StoredFile } from "../types.js";
import { requireCsrf, requireSession } from "./auth.js";
import { withReadOnlyState, withSerializedState } from "../rpc.js";
import { buildAnswerSheetQrPayload, parseAnswerSheetQrPayload } from "../../src/lib/answer-sheet-qr.js";
import { scoreScanMark } from "../../src/lib/scanner-grading.js";
import { isScanKind, type ScanKind } from "../../src/types/scanner.js";
import type { ScannerGradingEntry, ScannerGradingQuestion } from "../../src/lib/scanner-grading.js";
import type { ExamPaperQuestion } from "../../src/types/index.js";
import { isTrashed } from "../domain/resource-recycle-bin.js";
import { runWithState } from "../runtime-db.js";
import type { AppState } from "../types.js";
import {
  resolveAnswerSheetSnapshot,
  snapshotGradingQuestions,
  snapshotRecognition,
} from "../domain/answer-sheet-snapshot.js";
import { examPaperService } from "../domain/examPaper.js";
import { lectureService } from "../domain/lecture.js";
import {
  matchScannedStudentIdentity,
  normalizeScannedStudentIdentity,
  type ScannedStudentIdentity,
} from "../../src/lib/yanti-number.js";
import type { AnswerSheetScanRegion, AnswerSheetScanStructure, AnswerSheetScanIdentity } from "../../src/types/scanner.js";
import { yantiNumberLayout } from "../../src/lib/yanti-number.js";

interface ScannerPageRecord {
  id: string;
  schoolId: string;
  teacherId: string;
  sheetType: "paper" | "lecture";
  sheetId: string;
  /** 读取时按历史快照补充，不写入扫描记录覆盖历史。 */
  sheetTitle?: string;
  fileId: string;
  contentHash?: string;
  qrPayload: string | null;
  verified: boolean;
  studentId: string | null;
  status: "pending" | "assigned";
  studentClassId?: string | null;
  studentClassName?: string | null;
  qrCurrent?: boolean;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  manualVerifiedAt?: string | null;
  manualVerifiedBy?: string | null;
  manualVerifiedRevisionId?: string | null;
  /** 二维码绑定的版面版本；旧 v1 二维码与无二维码扫描件为空。 */
  scanRevisionId?: string | null;
  /**
   * 扫描分类：ungraded 未批扫描、manual 手阅扫描、correction 订正扫描。
   * 历史记录没有该字段时按“未批扫描”处理。
   */
  scanKind?: ScanKind;
  /** 是否已绑定版面版本；历史记录没有该字段时按文档当前版本处理。 */
  scanRevisionBound?: boolean;
  /** 该扫描件能否按绑定的版本解析出识别结构。 */
  structureResolved?: boolean;
  createdAt: string;
  gradingEntries?: ScannerGradingEntry[];
  gradingUpdatedAt?: string | null;
  gradingUpdatedBy?: string | null;
  gradingRevisionId?: string | null;
  gradingRevisionCurrent?: boolean;
  /** 按历史快照识别的原始号码；学生关联仍由服务端唯一匹配决定。 */
  recognizedIdentity?: ScannedStudentIdentity;
  /** 已按扫描件绑定的历史版本固化的题目区域；不覆盖快照。 */
  recognizedRegions?: AnswerSheetScanRegion[];
  recognitionIdentity?: AnswerSheetScanIdentity;
}

const querySchema = z.object({ schoolId: z.string().min(1).max(160) });
const scanSchema = z.object({
  schoolId: z.string().min(1).max(160),
  sheetType: z.enum(["paper", "lecture"]),
  sheetId: z.string().min(1).max(160),
  qrPayload: z.string().max(500).optional(),
  studentId: z.string().min(1).max(160).optional(),
  scanKind: z.enum(["ungraded", "manual", "correction"]).optional(),
  recognizedNumber: z.string().regex(/^\d{1,12}$/).optional(),
});
const assignmentSchema = z.object({
  studentId: z.string().min(1).max(160).nullable().optional(),
  reviewed: z.boolean().optional(),
  manualVerified: z.boolean().optional(),
  identityMode: z.enum(["studentNo", "yantiSchool", "yantiJoint"]).optional(),
  recognizedNumber: z.string().regex(/^\d{1,12}$/).optional(),
}).refine((value) => value.studentId !== undefined || value.reviewed !== undefined || value.manualVerified !== undefined, {
  message: "至少需要修改一项扫描记录信息",
});
const gradingInputSchema = z.object({
  entries: z.array(z.object({
    questionId: z.string().min(1).max(160),
    observedMark: z.string().max(100).default(""),
    observedBox: z.string().max(100).default(""),
    confirmedScore: z.number().finite().min(0).max(1000).multipleOf(0.01).nullable().default(null),
  })).max(200),
});
const RECORD_MIME = new Map([["image/png", ".png"], ["image/jpeg", ".jpg"]]);

function sheetFor(state: Record<string, unknown>, type: "paper" | "lecture", id: string) {
  const key = type === "paper" ? "examPapers" : "lectures";
  return (state[key] as Array<{ id: string; schoolId: string; title: string; deletedAt?: string; hasAnswerSheet?: boolean; answerSheetPublishedAt?: string; answerSheetRevisionId?: string }> || [])
    .find((item) => item.id === id && !isTrashed(item) && ((item.hasAnswerSheet && item.answerSheetPublishedAt)
      || (state.answerRecords as Array<{ lectureId: string }> || []).some((record) => record.lectureId === id)));
}
function qrFor(type: "paper" | "lecture", id: string, revisionId?: string) {
  return buildAnswerSheetQrPayload(type === "paper" ? "exam-paper" : "lecture", id, revisionId);
}

/**
 * 二维码是版面版本的唯一凭证：解析失败或指向其他资源一律视为不可信，
 * 绝不退回到文档当前版本。
 */
function scanRevisionFor(
  qrPayload: string | null | undefined,
  type: "paper" | "lecture",
  sheetId: string,
): { ok: true; revisionId?: string } | { ok: false } {
  const parsed = parseAnswerSheetQrPayload(qrPayload);
  if (!parsed) return { ok: false };
  if (parsed.resourceId !== sheetId) return { ok: false };
  if (parsed.resourceType !== (type === "paper" ? "exam-paper" : "lecture")) return { ok: false };
  return { ok: true, revisionId: parsed.revisionId };
}

/**
 * 扫描件的结构来源：优先按二维码版本取快照；没有快照时，只有版本号与文档当前
 * 版本一致才允许回退到当前内容（历史数据兼容），否则拒绝识别。
 */
function scanStructure(
  state: Record<string, unknown>,
  type: "paper" | "lecture",
  sheetId: string,
  scannedRevisionId: string | undefined,
): { revisionId: string | null; questions: ReturnType<typeof snapshotGradingQuestions>; recognition: AnswerSheetScanStructure | null } | null {
  const key = type === "paper" ? "examPapers" : "lectures";
  const sheet = (state[key] as Array<{ id: string; title: string; answerSheetRevisionId?: string; answerSheetSettings?: { studentNumberMode?: "studentNo" | "yantiSchool" | "yantiJoint"; studentNumberDigits?: number; yantiSchoolCode?: string } }> || [])
    .find((item) => item.id === sheetId);
  if (!sheet) return null;
  const snapshot = resolveAnswerSheetSnapshot(sheetId, scannedRevisionId, state as AppState);
  if (snapshot) {
    return { revisionId: snapshot.revisionId ?? null, questions: snapshotGradingQuestions(snapshot), recognition: snapshotRecognition(snapshot) };
  }
  if ((scannedRevisionId || undefined) !== (sheet.answerSheetRevisionId || undefined)) return null;
  const numberLayout = yantiNumberLayout(sheet.answerSheetSettings?.studentNumberMode, sheet.answerSheetSettings?.yantiSchoolCode, sheet.answerSheetSettings?.studentNumberDigits || 8);
  const currentRecognition: AnswerSheetScanStructure = {
    documentId: sheetId, documentType: type, revisionId: sheet.answerSheetRevisionId || null, title: sheet.title,
    identity: { mode: numberLayout.mode, digits: numberLayout.digits, prefix: numberLayout.prefix }, regions: [],
  };
  if (type !== "paper") return { revisionId: sheet.answerSheetRevisionId || null, questions: [], recognition: currentRecognition };
  return {
    revisionId: sheet.answerSheetRevisionId || null,
    recognition: currentRecognition,
    questions: ((state.examPapers as Array<{ id: string; questions?: ExamPaperQuestion[] }> || [])
      .find((item) => item.id === sheetId)?.questions || [])
      .map((question, number) => ({
        id: question.id,
        number: number + 1,
        kind: (question.type === "single" || question.type === "multiple") ? "choice" as const
          : (question.type === "short" || question.type === "conceptFill") ? "fill" as const : "essay" as const,
        fullScore: question.score,
        ...((question.type === "single" || question.type === "multiple")
          ? { optionCount: Math.min(8, Math.max(2, question.options?.length || 4)) } : {}),
        answer: question.answer,
      })),
  };
}

function recognizedIdentity(
  state: Record<string, unknown>,
  schoolId: string,
  structure: { recognition: AnswerSheetScanStructure | null },
  digits: string | undefined,
): ScannedStudentIdentity | undefined {
  const layout = structure.recognition?.identity;
  if (!digits || !layout) return undefined;
  const identity = normalizeScannedStudentIdentity(digits, layout as AnswerSheetScanIdentity);
  if (!identity) throw new Error("识别号码与答题卡的学号或研题号位数不一致");
  if (layout.mode === "yantiSchool") {
    const schoolCode = registeredSchoolCode(state, schoolId);
    if (!schoolCode || layout.prefix !== `YT${schoolCode}` || identity.value !== `YT${schoolCode}${digits}`) {
      throw new Error("校内研题号与扫描学校的注册编号不一致");
    }
  }
  return identity;
}

function registeredSchoolCode(state: Record<string, unknown>, schoolId: string): string | undefined {
  const registry = (state.yantiNumberRegistry as Array<{ id: string; number: string }> || []);
  const registered = registry.find((entry) => entry.id === `school:${schoolId}`)?.number;
  if (registered) return registered;
  return (state.schools as Array<{ id: string; yantiSchoolCode?: string }> || []).find((item) => item.id === schoolId)?.yantiSchoolCode;
}

function studentForIdentity(state: Record<string, unknown>, schoolId: string, identity: ScannedStudentIdentity | undefined) {
  const students = (state.students as Array<{ id: string; schoolId: string; studentNo: string; yantiNumber?: string; deletedAt?: string }> || [])
    .filter((student) => student.schoolId === schoolId && !isTrashed(student));
  if (!identity) return undefined;
  if (identity.mode !== "studentNo") {
    // 研题号永久归属以注册表为准：转校不改号，也不允许伪造学生字段冒充。
    const registrations = (state.yantiNumberRegistry as Array<{ id: string; number: string }> || []);
    const registered = registrations.filter((entry) => entry.number === identity.value
      && (entry.id.startsWith("student:") || entry.id.startsWith("alias:")));
    const registeredIds = new Set(registered.map((entry) => entry.id.slice("student:".length)));
    const owner = matchScannedStudentIdentity(students, identity);
    return owner && registeredIds.has(owner.id) ? owner : undefined;
  }
  return matchScannedStudentIdentity(students, identity);
}

/** 上传前确认该扫描件能按原结构识别，避免静默按当前版面误识别。 */
function assertScanStructureAvailable(
  state: Record<string, unknown>,
  type: "paper" | "lecture",
  sheetId: string,
  scannedRevisionId: string | undefined,
): void {
  if (!scanStructure(state, type, sheetId, scannedRevisionId)) {
    throw new Error("找不到该答题卡版本的版面记录，无法按原结构识别；请重新打印答题卡");
  }
}
/** 扫描件绑定的版面版本；历史记录（未绑定）按文档当前版本识别。 */
function boundRevisionFor(record: ScannerPageRecord, sheetRevisionId: string | undefined): string | undefined {
  return record.scanRevisionBound ? record.scanRevisionId ?? undefined : sheetRevisionId;
}

function withStudentClass(record: ScannerPageRecord, state: Record<string, unknown>): ScannerPageRecord {
  const student = record.studentId && (state.students as Array<{
    id: string; schoolId: string; classId: string;
  }> || []).find((item) => item.id === record.studentId && item.schoolId === record.schoolId);
  const schoolClass = student && (state.schoolClasses as Array<{
    id: string; schoolId: string; name: string; grade: string;
  }> || []).find((item) => item.id === student.classId && item.schoolId === record.schoolId);
  const sheet = sheetFor(state, record.sheetType, record.sheetId);
  const qrCurrent = Boolean(sheet && sheet.schoolId === record.schoolId
    && ((record.verified && record.qrPayload === qrFor(record.sheetType, record.sheetId, sheet.answerSheetRevisionId))
      || (record.manualVerifiedAt
        && (record.manualVerifiedRevisionId || null) === (sheet.answerSheetRevisionId || null))));
  const structure = scanStructure(
    state, record.sheetType, record.sheetId, boundRevisionFor(record, sheet?.answerSheetRevisionId),
  );
  return {
    ...record,
    sheetTitle: structure?.recognition?.title || sheet?.title,
    qrCurrent,
    structureResolved: Boolean(scanStructure(
      state, record.sheetType, record.sheetId, boundRevisionFor(record, sheet?.answerSheetRevisionId),
    )),
    gradingRevisionCurrent: Boolean(record.gradingUpdatedAt
      && record.gradingRevisionId === (sheet?.answerSheetRevisionId || null) && qrCurrent),
    studentClassId: schoolClass?.id || null,
    studentClassName: schoolClass ? [schoolClass.grade, schoolClass.name].filter(Boolean).join(" · ") : null,
  };
}

function gradingQuestions(state: Record<string, unknown>, record: ScannerPageRecord, schoolId: string) {
  const paper = (state.examPapers as Array<{
    id: string; schoolId: string; deletedAt?: string; questions?: ExamPaperQuestion[];
    answerSheetRevisionId?: string; answerSheetPublishedAt?: string;
  }> || []).find((item) => item.id === record.sheetId && item.schoolId === schoolId
    && !isTrashed(item) && item.answerSheetPublishedAt);
  if (!paper) throw new Error("已发布试卷不存在或无权访问");
  const structure = scanStructure(state, "paper", record.sheetId, boundRevisionFor(record, paper.answerSheetRevisionId));
  if (!structure) {
    throw new Error("找不到该答题卡版本的版面记录，无法按原结构识别；请重新打印答题卡");
  }
  return {
    revisionId: structure.revisionId,
    questions: structure.questions,
  };
}

function signatureMime(data: Buffer) {
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (data.length >= 3 && data[0] === 255 && data[1] === 216 && data[2] === 255) return "image/jpeg";
  return null;
}

export async function registerScannerRoutes(app: FastifyInstance, store: DatabaseStore, config: ServerConfig) {
  app.get("/api/scanner/pages", async (request) => {
    const session = await requireSession(request, store);
    const { schoolId } = querySchema.parse(request.query);
    const teacher = store.getTeacherById(session.teacherId);
    if (!teacher || teacher.schoolId !== schoolId) throw new Error("无权查看该校扫描记录");
    return withReadOnlyState(store, (state) => (state.scannerPages as ScannerPageRecord[] || [])
      .filter((item) => item.schoolId === schoolId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((item) => withStudentClass(item, state)));
  });

  app.post("/api/scanner/pages", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const teacher = store.getTeacherById(session.teacherId);
    if (!teacher?.schoolId) throw new Error("仅已登录的学校教师可上传扫描件");
    // Context travels in query, independently of multipart field ordering.
    const input = scanSchema.parse(request.query);
    if (input.schoolId !== teacher.schoolId) throw new Error("无权上传其他学校的扫描件");
    const canUpload = await withReadOnlyState(store, (state) => {
      const sheet = sheetFor(state, input.sheetType, input.sheetId);
      if (!sheet || sheet.schoolId !== teacher.schoolId) return false;
      if (input.qrPayload) {
        const parsed = scanRevisionFor(input.qrPayload, input.sheetType, input.sheetId);
        if (!parsed.ok) throw new Error("二维码与所选答题卡不一致，请重新确认");
        // 历史答题卡按自己的快照识别；找不到快照且版本已过时则拒绝上传。
        assertScanStructureAvailable(state, input.sheetType, input.sheetId, parsed.revisionId);
      }
      if (input.studentId && !(state.students as Array<{ id: string; schoolId: string }>)
        .some((student) => student.id === input.studentId && student.schoolId === teacher.schoolId)) {
        throw new Error("学生不属于当前学校");
      }
      return true;
    });
    if (!canUpload) throw new Error("该校答题卡不存在或已撤回发布");
    const part = await request.file();
    if (!part || !RECORD_MIME.has(part.mimetype)) throw new Error("扫描件须为 PNG 或 JPEG 图像");
    const id = randomUUID();
    const extension = RECORD_MIME.get(part.mimetype)!;
    const filename = `${id}${extension}`;
    const path = join(config.uploadsDir, filename);
    const tmp = `${path}.uploading`;
    let contentHash: string;
    try {
      await pipeline(part.file, createWriteStream(tmp, { flags: "wx", mode: 0o600 }));
      if (part.file.truncated) throw new Error("扫描件超过上传大小限制");
      const data = await readFile(tmp);
      if (!data.length || data.length > 25 * 1024 * 1024 || signatureMime(data) !== part.mimetype) throw new Error("扫描图像无效或超过 25 MB");
      contentHash = createHash("sha256").update(data).digest("hex");
      await rename(tmp, path);
    } catch (error) {
      await rm(tmp, { force: true });
      throw error;
    }
    const file: StoredFile = {
      id, ownerId: teacher.id, schoolId: teacher.schoolId,
      originalName: `scan-${input.sheetId}-${id}${extension}`, mimeType: part.mimetype,
      size: (await stat(path)).size, storageName: filename, createdAt: new Date().toISOString(),
    };
    const scanKind: ScanKind = isScanKind(input.scanKind) ? input.scanKind : "ungraded";
    const record: ScannerPageRecord = {
      id: randomUUID(), schoolId: teacher.schoolId, teacherId: teacher.id,
      sheetId: input.sheetId, sheetType: input.sheetType, fileId: id, contentHash,
      qrPayload: input.qrPayload ?? null, verified: false, scanKind,
      studentId: input.studentId ?? null, status: input.studentId ? "assigned" : "pending",
      reviewedAt: null, reviewedBy: null, createdAt: file.createdAt,
    };
    try {
      await store.saveFile(file);
      await withSerializedState(store, async (state) => {
        // Recheck publication to avoid a race with withdrawal during upload.
        const sheet = sheetFor(state, input.sheetType, input.sheetId);
        if (sheet?.schoolId !== teacher.schoolId) throw new Error("答题卡已撤回发布");
        const expectedQr = qrFor(input.sheetType, input.sheetId, sheet.answerSheetRevisionId);
        let scannedRevisionId: string | undefined;
        if (input.qrPayload) {
          const parsed = scanRevisionFor(input.qrPayload, input.sheetType, input.sheetId);
          if (!parsed.ok) throw new Error("二维码与所选答题卡不一致，请重新确认");
          scannedRevisionId = parsed.revisionId;
          assertScanStructureAvailable(state, input.sheetType, input.sheetId, scannedRevisionId);
        } else {
          // 无二维码的扫描件由教师人工指定答题卡：绑定到该答题卡的当前版本。
          scannedRevisionId = sheet.answerSheetRevisionId;
        }
        const structure = scanStructure(state, input.sheetType, input.sheetId, scannedRevisionId);
        const identity = structure && input.qrPayload ? recognizedIdentity(state, teacher.schoolId!, structure, input.recognizedNumber) : undefined;
        const matched = studentForIdentity(state, teacher.schoolId!, identity);
        if (identity && input.studentId && input.studentId !== matched?.id) {
          throw new Error("识别号码与所选学生不一致，请核对原卷");
        }
        if (identity) {
          record.recognizedIdentity = identity;
          if (!input.studentId && matched) {
            record.studentId = matched.id;
            record.status = "assigned";
          }
        }
        record.recognizedRegions = structure?.recognition?.regions;
        record.recognitionIdentity = structure?.recognition?.identity;
        record.verified = Boolean(input.qrPayload) && input.qrPayload === expectedQr;
        record.scanRevisionId = scannedRevisionId ?? null;
        record.scanRevisionBound = true;
        (state.scannerPages as ScannerPageRecord[]).push(record);
        // 首次扫描即固化：只有扫描的版本就是当前版本时才锁定当前版面；历史版本的
        // 扫描件复用它自己的快照，不影响当前版面的可编辑性。
        const service = input.sheetType === "paper" ? examPaperService : lectureService;
        await runWithState(state as AppState, () => service.markAnswerSheetScanned(input.sheetId, scannedRevisionId), store);
      });
    } catch (error) {
      await rm(path, { force: true });
      throw error;
    }
    return withReadOnlyState(store, (state) => withStudentClass(record, state));
  });

  app.get("/api/scanner/pages/:id/grading-questions", async (request) => {
    const session = await requireSession(request, store);
    const teacher = store.getTeacherById(session.teacherId);
    if (!teacher?.schoolId) throw new Error("无权查看试卷评分信息");
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    return withReadOnlyState(store, (state) => {
      const record = (state.scannerPages as ScannerPageRecord[]).find(
        (item) => item.id === id && item.schoolId === teacher.schoolId,
      );
      if (!record) throw new Error("扫描记录不存在");
      if (record.sheetType !== "paper") throw new Error("仅试卷扫描件支持逐题评分草稿");
      const rubric = gradingQuestions(state, record, teacher.schoolId!);
      return rubric.questions.map(({ answer: _answer, ...question }) => question) as ScannerGradingQuestion[];
    });
  });

  app.patch("/api/scanner/pages/:id/grading-draft", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const teacher = store.getTeacherById(session.teacherId);
    if (!teacher?.schoolId) throw new Error("无权编辑扫描件评分草稿");
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const { entries } = gradingInputSchema.parse(request.body);
    if (new Set(entries.map((entry) => entry.questionId)).size !== entries.length) {
      throw new Error("不能重复录入同一题目");
    }
    return withSerializedState(store, (state) => {
      const record = (state.scannerPages as ScannerPageRecord[]).find(
        (item) => item.id === id && item.schoolId === teacher.schoolId,
      );
      if (!record) throw new Error("扫描记录不存在");
      if (record.sheetType !== "paper") throw new Error("仅试卷扫描件支持逐题评分草稿");
      const sheet = sheetFor(state, record.sheetType, record.sheetId);
      if (!sheet || sheet.schoolId !== teacher.schoolId) {
        throw new Error("答题卡已撤回发布，无法编辑评分草稿");
      }
      // 历史答题卡按二维码绑定的快照识别；找不到快照且版本已过时时拒绝，避免按当前版面误评分。
      const rubric = gradingQuestions(state, record, teacher.schoolId!);
      const questions = new Map(rubric.questions.map((question) => [question.id, question]));
      const next: ScannerGradingEntry[] = entries.map((entry) => {
        const question = questions.get(entry.questionId);
        if (!question || !(question.fullScore > 0)) throw new Error("题目不存在或满分不合法");
        if (entry.confirmedScore !== null && entry.confirmedScore > question.fullScore) {
          throw new Error("人工复核分数不能超过题目满分");
        }
        const scored = scoreScanMark(question.kind as "choice" | "fill" | "essay",
          entry.observedMark, entry.observedBox, question.fullScore, question.answer);
        return {
          questionId: entry.questionId,
          observedMark: entry.observedMark,
          observedBox: entry.observedBox,
          confirmedScore: entry.confirmedScore,
          ...scored,
        };
      });
      // Purely an audit/review draft. The student gradebook is never modified here.
      record.gradingEntries = next;
      record.gradingRevisionId = rubric.revisionId;
      record.gradingUpdatedBy = teacher.id;
      record.gradingUpdatedAt = new Date().toISOString();
      return withStudentClass(record, state);
    });
  });

  app.patch("/api/scanner/pages/:id", async (request) => {
    const session = await requireSession(request, store);
    requireCsrf(request, session);
    const teacher = store.getTeacherById(session.teacherId);
    if (!teacher?.schoolId) throw new Error("无权修改扫描记录");
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const { studentId, reviewed, manualVerified, identityMode, recognizedNumber } = assignmentSchema.parse(request.body);
    return withSerializedState(store, (state) => {
      const record = (state.scannerPages as ScannerPageRecord[]).find((item) => item.id === id && item.schoolId === teacher.schoolId);
      if (!record) throw new Error("扫描记录不存在");
      if (studentId !== undefined) {
        if (studentId && !(state.students as Array<{ id: string; schoolId: string }>).some((item) => item.id === studentId && item.schoolId === teacher.schoolId)) {
          throw new Error("学生不属于当前学校");
        }
        if (record.studentId !== studentId) {
          record.reviewedAt = null;
          record.reviewedBy = null;
          record.gradingEntries = record.gradingEntries?.map((entry) => ({ ...entry, confirmedScore: null }));
        }
        if (identityMode && recognizedNumber && studentId) {
          const sheet = sheetFor(state, record.sheetType, record.sheetId);
          const structure = sheet && scanStructure(state, record.sheetType, record.sheetId, boundRevisionFor(record, sheet.answerSheetRevisionId));
          const layout = structure?.recognition?.identity;
          if (!layout) throw new Error("该历史扫描件缺少号码类型，请重新核对答题卡后上传");
          const schoolCode = registeredSchoolCode(state, teacher.schoolId!);
          const mode = layout?.mode || identityMode;
          if (mode !== identityMode) throw new Error("号码类型与二维码绑定的答题卡不一致");
          const prefix = identityMode === "yantiSchool" ? `YT${layout?.prefix.slice(2) || schoolCode || ""}` : identityMode === "yantiJoint" ? "YT" : "";
          const normalized: ScannedStudentIdentity = { mode, digits: recognizedNumber, value: prefix + recognizedNumber };
          if (layout && (!normalizeScannedStudentIdentity(recognizedNumber, layout) || normalized.value !== normalizeScannedStudentIdentity(recognizedNumber, layout)?.value)) {
            throw new Error("号码位数或学校前缀与答题卡不一致");
          }
          if (identityMode === "yantiSchool" && (!schoolCode || prefix !== `YT${schoolCode}`)) {
            throw new Error("校内研题号与扫描学校的注册编号不一致");
          }
          if ((identityMode === "studentNo" && !/^\d{1,12}$/.test(normalized.value)) || (identityMode !== "studentNo" && !/^YT\d{8,12}$/.test(normalized.value))) {
            throw new Error("研题号格式或学校前缀无效");
          }
          const matched = studentForIdentity(state, teacher.schoolId!, normalized);
          if (!matched || matched.id !== studentId) throw new Error("学号或研题号与所选学生不一致，请核对原卷");
          record.recognizedIdentity = normalized;
        } else if (recognizedNumber) throw new Error("请同时提供号码类型和匹配学生");
        record.studentId = studentId;
        record.status = studentId ? "assigned" : "pending";
      }
      if (manualVerified !== undefined) {
        const sheet = sheetFor(state, record.sheetType, record.sheetId);
        if (manualVerified && (!sheet || sheet.schoolId !== teacher.schoolId)) {
          throw new Error("答题卡已撤回，无法人工确认");
        }
        record.manualVerifiedAt = manualVerified ? new Date().toISOString() : null;
        record.manualVerifiedBy = manualVerified ? teacher.id : null;
        record.manualVerifiedRevisionId = manualVerified ? (sheet?.answerSheetRevisionId || null) : null;
        if (!manualVerified) {
          record.reviewedAt = null;
          record.reviewedBy = null;
          record.gradingEntries = record.gradingEntries?.map((entry) => ({ ...entry, confirmedScore: null }));
        }
      }
      if (reviewed !== undefined) {
        if (reviewed && !record.studentId) throw new Error("请先匹配学生再确认复查");
        record.reviewedAt = reviewed ? new Date().toISOString() : null;
        record.reviewedBy = reviewed ? teacher.id : null;
      }
      return withStudentClass(record, state);
    });
  });
}
