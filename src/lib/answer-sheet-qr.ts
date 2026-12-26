export function buildAnswerSheetQrPayload(
  resourceType: "exam-paper" | "lecture",
  resourceId: string,
  revisionId?: string,
): string {
  const resource = encodeURIComponent(resourceId);
  return revisionId
    ? `intes://answer-sheet/v2/${resourceType}/${resource}/${encodeURIComponent(revisionId)}`
    : `intes://answer-sheet/v1/${resourceType}/${resource}`;
}

export interface ParsedAnswerSheetQr {
  resourceType: "exam-paper" | "lecture";
  resourceId: string;
  /** 旧数据与 v1 二维码没有版本号，按无版本处理。 */
  revisionId?: string;
}

const QR_PATTERN = /^intes:\/\/answer-sheet\/v([12])\/(exam-paper|lecture)\/([^/]+)(?:\/([^/]+))?$/;

function decodeSegment(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

/**
 * 解析答题卡二维码。二维码是版面版本的唯一凭证：扫描件必须按二维码绑定的版本
 * 解析结构，因此任何无法解析的载荷都视为不可信，而不是退回到当前版本。
 */
export function parseAnswerSheetQrPayload(payload: string | null | undefined): ParsedAnswerSheetQr | null {
  if (typeof payload !== "string") return null;
  const match = QR_PATTERN.exec(payload.trim());
  if (!match) return null;
  const [, version, resourceType, rawResourceId, rawRevisionId] = match;
  if (version === "1" && rawRevisionId) return null;
  if (version === "2" && !rawRevisionId) return null;
  const resourceId = decodeSegment(rawResourceId);
  if (!resourceId) return null;
  if (!rawRevisionId) {
    return { resourceType: resourceType as ParsedAnswerSheetQr["resourceType"], resourceId };
  }
  const revisionId = decodeSegment(rawRevisionId);
  if (!revisionId) return null;
  return { resourceType: resourceType as ParsedAnswerSheetQr["resourceType"], resourceId, revisionId };
}
