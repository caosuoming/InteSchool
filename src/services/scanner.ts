import { apiRequest, rpcCall, uploadFile } from "./api";
import type { AnswerSheetScanIdentity, AnswerSheetScanStructure, CardRegion, ScanKind, ScannerSchoolTeacher, ThirdPartyCard } from "../types/scanner";
import type { ScannedStudentIdentity } from "../lib/yanti-number";
import type { ScannerGradingEntry, ScannerGradingInput, ScannerGradingQuestion } from "../lib/scanner-grading";
export type { CardRegion, CardRegionType, ScanKind, ScannerSchoolTeacher, ThirdPartyCard } from "../types/scanner";

export interface PublishedScannerSheet {
  id: string;
  type: "paper" | "lecture";
  title: string;
  grade: string;
  schoolYear: string;
  publishedAt: string;
  answerSheetRevisionId?: string;
  subject: string;
  classes: { id: string; name: string }[];
}

export interface ScannerDevice {
  id: string;
  name: string;
  driver: string;
  duplex: boolean;
}

export interface ScannerPageRecord {
  id: string;
  schoolId: string;
  teacherId: string;
  sheetType: "paper" | "lecture";
  sheetId: string;
  /** 历史快照中的试卷/讲义名称；老记录可通过快照结构补齐。 */
  sheetTitle?: string;
  fileId: string;
  contentHash?: string;
  qrPayload: string | null;
  verified: boolean;
  studentId: string | null;
  status: "pending" | "assigned";
  /** Current school enrollment, derived at read time; never supplied by the scanner. */
  studentClassId?: string | null;
  studentClassName?: string | null;
  qrCurrent?: boolean;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  manualVerifiedAt?: string | null;
  manualVerifiedBy?: string | null;
  manualVerifiedRevisionId?: string | null;
  /** 扫描分类；历史记录没有该字段时按“未批扫描”处理。 */
  scanKind?: ScanKind;
  createdAt: string;
  gradingEntries?: ScannerGradingEntry[];
  gradingUpdatedAt?: string | null;
  gradingUpdatedBy?: string | null;
  gradingRevisionId?: string | null;
  gradingRevisionCurrent?: boolean;
  recognizedIdentity?: ScannedStudentIdentity;
  recognizedRegions?: AnswerSheetScanStructure["regions"];
  recognitionIdentity?: AnswerSheetScanIdentity;
  structureResolved?: boolean;
}

export const SCANNER_SCHOOL_KEY = "inteschool-scanner-school";
export const SCANNER_DEVICE_KEY = "inteschool-scanner-device";
const SCANNER_BRIDGE = "http://127.0.0.1:17380";

async function bridgeRequest(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${SCANNER_BRIDGE}${path}`, {
      ...init,
      headers: { "X-InteSchool-Scanner": "scanner-v1", ...init.headers },
      signal: AbortSignal.timeout(path === "/scan" ? 300_000 : 20_000),
    });
  } catch {
    throw new Error("无法连接本机扫描服务。请检查扫描桥接程序是否运行、网站是否已授权，以及浏览器是否允许本地网络访问，然后重试。");
  }
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(detail.slice(0, 300) || "扫描失败，请检查扫描仪连接");
  }
  return response;
}

export const scannerService = {
  async listPublishedAnswerSheets(schoolId: string): Promise<PublishedScannerSheet[]> {
    return rpcCall("scanner", "listPublishedAnswerSheets", [schoolId]);
  },

  async listDevices(): Promise<{ devices: ScannerDevice[]; diagnostics: string[] }> {
    return (await bridgeRequest("/devices")).json();
  },

  async scan(deviceId: string, duplex: boolean): Promise<Blob[]> {
    const response = await bridgeRequest("/scan", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId, duplex }),
    });
    const { pages } = await response.json() as { pages: Array<{ data: string; mime: string }> };
    if (!Array.isArray(pages) || !pages.length || pages.length > 40) throw new Error("扫描仪未返回有效图像");
    return pages.map((page) => {
      if (!["image/png", "image/jpeg"].includes(page.mime) || typeof page.data !== "string" || page.data.length > 34_952_536) {
        throw new Error("扫描仪返回了不支持的图像格式或图像过大");
      }
      const binary = atob(page.data);
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      return new Blob([bytes], { type: page.mime });
    });
  },

  async uploadPage(image: Blob, schoolId: string, sheet: PublishedScannerSheet, qrPayload: string | null, studentId?: string | null, scanKind?: ScanKind, recognizedNumber?: string): Promise<ScannerPageRecord> {
    const form = new FormData();
    form.append("file", image, `scan.${image.type === "image/jpeg" ? "jpg" : "png"}`);
    const query = new URLSearchParams({ schoolId, sheetId: sheet.id, sheetType: sheet.type });
    if (qrPayload) query.set("qrPayload", qrPayload);
    if (studentId) query.set("studentId", studentId);
    if (scanKind) query.set("scanKind", scanKind);
    if (recognizedNumber) query.set("recognizedNumber", recognizedNumber);
    return apiRequest<ScannerPageRecord>(`/api/scanner/pages?${query.toString()}`, { method: "POST", body: form }, true);
  },

  async listPages(schoolId: string): Promise<ScannerPageRecord[]> {
    return apiRequest<ScannerPageRecord[]>(`/api/scanner/pages?${new URLSearchParams({ schoolId })}`);
  },

  async assignPage(pageId: string, studentId: string | null): Promise<ScannerPageRecord> {
    return scannerService.updatePage(pageId, { studentId });
  },

  async updatePage(pageId: string, patch: { studentId?: string | null; reviewed?: boolean; manualVerified?: boolean; identityMode?: "studentNo" | "yantiSchool" | "yantiJoint"; recognizedNumber?: string }): Promise<ScannerPageRecord> {
    return apiRequest<ScannerPageRecord>(`/api/scanner/pages/${encodeURIComponent(pageId)}`, {
      method: "PATCH", body: JSON.stringify(patch),
    }, true);
  },

  async gradingQuestions(pageId: string): Promise<ScannerGradingQuestion[]> {
    return apiRequest<ScannerGradingQuestion[]>(`/api/scanner/pages/${encodeURIComponent(pageId)}/grading-questions`);
  },

  async saveGradingDraft(pageId: string, entries: ScannerGradingInput[]): Promise<ScannerPageRecord> {
    return apiRequest<ScannerPageRecord>(`/api/scanner/pages/${encodeURIComponent(pageId)}/grading-draft`, {
      method: "PATCH", body: JSON.stringify({ entries }),
    }, true);
  },

  async getAnswerSheetScanStructure(schoolId: string, sheetType: "paper" | "lecture", sheetId: string, revisionId?: string): Promise<AnswerSheetScanStructure | null> {
    return rpcCall("scanner", "getAnswerSheetScanStructure", [schoolId, sheetType, sheetId, revisionId]);
  },

  async listThirdPartyCards(schoolId: string): Promise<ThirdPartyCard[]> {
    return rpcCall("scanner", "listThirdPartyCards", [schoolId]);
  },

  async saveThirdPartyCard(image: Blob, fileName: string, targetTeacherId?: string): Promise<ThirdPartyCard> {
    if (!fileName.trim() || fileName.trim().length > 160) throw new Error("请填写有效的文件名");
    const extension = image.type === "image/jpeg" ? ".jpg" : image.type === "image/bmp" ? ".bmp" : ".png";
    const name = `${fileName.trim().replace(/\.(png|jpe?g|bmp)$/i, "")}${extension}`;
    const uploaded = await uploadFile(new File([image], name, { type: image.type }));
    const response = await apiRequest<{ result: ThirdPartyCard }>("/api/scanner/third-party", {
      method: "POST",
      body: JSON.stringify({ fileId: uploaded.id, fileName: name, ...(targetTeacherId ? { targetTeacherId } : {}) }),
    }, true);
    return response.result;
  },

  /** 扫描端“选择用户”窗口的候选名单：仅本校在职教师。 */
  async listSchoolTeachers(schoolId: string): Promise<ScannerSchoolTeacher[]> {
    return rpcCall("scanner", "listSchoolTeachers", [schoolId]);
  },

  async updateThirdPartyCard(id: string, patch: { fileName?: string; paperId?: string | null; regions?: CardRegion[] }): Promise<ThirdPartyCard> {
    return rpcCall("scanner", "updateThirdPartyCard", [id, patch]);
  },
};
