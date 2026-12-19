import type { PublishedScannerSheet, ScannerPageRecord } from "@/services/scanner";
import type { Student } from "@/types";
import { buildAnswerSheetQrPayload } from "./answer-sheet-qr";

/** Resolve the published sheet whose current QR revision exactly matches the scan. */
export function matchPublishedSheet(qr: string | null, sheets: readonly PublishedScannerSheet[]): PublishedScannerSheet | undefined {
  if (!qr) return undefined;
  return sheets.find((sheet) => qr === buildAnswerSheetQrPayload(
    sheet.type === "paper" ? "exam-paper" : "lecture",
    sheet.id,
    sheet.answerSheetRevisionId,
  ));
}

/**
 * Match a filled student number to exactly one current student. Never guess
 * between duplicate student numbers or between platforms' numbering schemes.
 */
export function matchScannedStudent(raw: string | null | undefined, students: readonly Student[]): Student | undefined {
  const value = (raw || "").trim().toUpperCase();
  if (!value) return undefined;
  const byNumber = new Map<string, Student[]>();
  for (const student of students) {
    if (!student.studentNo) continue;
    const key = student.studentNo.trim().toUpperCase();
    const list = byNumber.get(key) || [];
    list.push(student);
    byNumber.set(key, list);
  }
  const direct = byNumber.get(value);
  if (direct?.length === 1) return direct[0];
  if (direct?.length) return undefined;
  if (/^YT\d{8,12}$/.test(value)) {
    const yanti = students.filter((student) => (student.yantiNumber || "").toUpperCase() === value);
    return yanti.length === 1 ? yanti[0] : undefined;
  }
  return undefined;
}

export interface ImportedImage {
  blob: Blob;
  name: string;
  qr: string | null;
  hash: string;
}

export interface DuplicatePrompt {
  name: string;
  existing?: ScannerPageRecord;
}

/** SHA-256 over the exact uploaded bytes, matching the server's contentHash. */
export async function hashImageContent(blob: Blob): Promise<string> {
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error("无法读取图片内容"));
    reader.readAsArrayBuffer(blob);
  });
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Valid PNG or JPEG signature check shared by file pickers and folder imports. */
export async function detectImageMime(blob: Blob): Promise<"image/png" | "image/jpeg" | null> {
  const head = await new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(new Error("无法读取图片"));
    reader.readAsArrayBuffer(blob.slice(0, 8));
  });
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => head[index] === byte);
  if (png) return "image/png";
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image/jpeg";
  return null;
}
