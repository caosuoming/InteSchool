export interface FileNameCandidate {
  id: string;
  title: string;
  fileName?: string;
  description?: string;
  fileSize?: number;
  fileUrl?: string;
  updatedAt?: string;
}

export interface IncomingFile {
  fileName: string;
  fileSize?: number;
}

export interface FileNameDuplicateMatch<T extends FileNameCandidate = FileNameCandidate> {
  candidate: T;
  /** 文件名相似度与大小接近度按 7:3 加权后的综合分，仅作展示与并列时的次要参考。 */
  similarity: number;
  /** 文件名相似度（0~1），判定与排序的主口径。 */
  nameSimilarity: number;
  /** 文件大小接近度（min/max，0~1）；任一侧大小未知时为 undefined。 */
  sizeSimilarity?: number;
}

export interface FileNameDifferenceParts {
  prefix: string;
  changed: string;
  suffix: string;
  missing: string;
}

export interface FileNameDuplicateOptions {
  /** 文件名相似度下限，含等于（默认 0.8，即“相似 80% 以上”）。 */
  nameThreshold?: number;
  /** 文件大小接近度下限，含等于（默认 0.9，即“大小接近 90% 以上”）。 */
  sizeThreshold?: number;
}

const FILE_NAME_WEIGHT = 0.7;
const FILE_SIZE_WEIGHT = 0.3;

/**
 * 上传查重的两个硬门槛（#1802）：
 * 1. 文件名相似度 ≥ 80%；
 * 2. 文件大小接近度 ≥ 90%。
 * 两个条件必须同时满足才列为疑似重复文件，任一侧大小未知时不算满足。
 */
export const FILE_NAME_SIMILARITY_THRESHOLD = 0.8;
export const FILE_SIZE_SIMILARITY_THRESHOLD = 0.9;

/** 每个待上传文件默认只展示相似度最高的两个，其余折叠。 */
export const VISIBLE_DUPLICATE_MATCH_COUNT = 2;

/**
 * 单条候选是否满足查重门槛（服务端筛选与前端展示共用同一判定）：
 * 文件名相似度 ≥ nameThreshold 且 文件大小接近度 ≥ sizeThreshold。
 */
export function passesDuplicateThresholds(
  match: { nameSimilarity: number; sizeSimilarity?: number },
  options: FileNameDuplicateOptions = {},
): boolean {
  const nameThreshold = options.nameThreshold ?? FILE_NAME_SIMILARITY_THRESHOLD;
  const sizeThreshold = options.sizeThreshold ?? FILE_SIZE_SIMILARITY_THRESHOLD;
  return match.nameSimilarity >= nameThreshold
    && match.sizeSimilarity !== undefined
    && match.sizeSimilarity >= sizeThreshold;
}

function withoutExtension(value: string): string {
  return value.replace(/\.[^./\\]+$/, "");
}

/**
 * 归一化文件名：去掉扩展名、NFKC 归一、统一小写，并删除空白、标点与符号。
 * 例如 “  高一数学-期中试卷 (1).PDF ” → “高一数学期中试卷1”。
 */
export function normalizeFileName(value: string): string {
  return withoutExtension(value)
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[\s\p{P}\p{S}_]+/gu, "");
}

function bigrams(value: string): string[] {
  const chars = Array.from(value);
  if (chars.length < 2) return chars;
  return chars.slice(0, -1).map((char, index) => `${char}${chars[index + 1]}`);
}

/** Sørensen–Dice 系数：2 × 共有二元组数量 / 两侧二元组总数。 */
function diceCoefficient(left: string, right: string): number {
  if (left === right) return 1;
  if (!left || !right) return 0;

  const leftBigrams = bigrams(left);
  const rightCounts = new Map<string, number>();
  for (const pair of bigrams(right)) {
    rightCounts.set(pair, (rightCounts.get(pair) || 0) + 1);
  }

  let overlap = 0;
  for (const pair of leftBigrams) {
    const count = rightCounts.get(pair) || 0;
    if (count > 0) {
      overlap += 1;
      rightCounts.set(pair, count - 1);
    }
  }

  return (2 * overlap) / (leftBigrams.length + bigrams(right).length);
}

/**
 * 文件名相似度（0~1）。
 * 先归一化，再取「包含关系占比」与「Dice 系数」两者的较大值：
 * - 完全同名（含仅扩展名不同）为 1；
 * - 一方包含另一方时为 短名长度 / 长名长度；
 * - 其余情况为二元组 Dice 系数。
 */
export function fileNameSimilarity(leftName: string, rightName: string): number {
  const left = normalizeFileName(leftName);
  const right = normalizeFileName(rightName);
  if (!left || !right) return 0;
  if (left === right) return 1;

  const shorterLength = Math.min(Array.from(left).length, Array.from(right).length);
  const longerLength = Math.max(Array.from(left).length, Array.from(right).length);
  const containment = left.includes(right) || right.includes(left)
    ? shorterLength / longerLength
    : 0;

  return Math.max(containment, diceCoefficient(left, right));
}

/**
 * 文件大小接近度：min(左, 右) / max(左, 右)，即「较小者占较大者的比例」。
 * 900KB 与 1000KB 记为 0.9（刚好达标）；任一侧大小缺失或为负时返回 undefined。
 */
export function fileSizeSimilarity(leftSize?: number, rightSize?: number): number | undefined {
  if (leftSize === undefined || rightSize === undefined || leftSize < 0 || rightSize < 0) {
    return undefined;
  }
  if (leftSize === rightSize) return 1;
  if (leftSize === 0 || rightSize === 0) return 0;
  return Math.min(leftSize, rightSize) / Math.max(leftSize, rightSize);
}

export function combinedFileSimilarity(nameSimilarity: number, sizeSimilarity?: number): number {
  if (sizeSimilarity === undefined) return nameSimilarity;
  return FILE_NAME_WEIGHT * nameSimilarity + FILE_SIZE_WEIGHT * sizeSimilarity;
}

/**
 * 统一排序口径（前端展示与服务端返回一致）：
 * 文件名相似度降序 → 文件大小接近度降序 → 候选 id 升序（保证稳定）。
 */
export function sortFileDuplicateMatches<T extends FileNameCandidate>(
  matches: FileNameDuplicateMatch<T>[],
): FileNameDuplicateMatch<T>[] {
  return [...matches].sort((left, right) =>
    right.nameSimilarity - left.nameSimilarity
    || (right.sizeSimilarity ?? 0) - (left.sizeSimilarity ?? 0)
    || left.candidate.id.localeCompare(right.candidate.id),
  );
}

/**
 * 默认展示的相似文件（相似度最高的两个）与被折叠的其余部分。
 */
export function splitVisibleDuplicateMatches<T extends FileNameCandidate>(
  matches: FileNameDuplicateMatch<T>[],
  visibleCount = VISIBLE_DUPLICATE_MATCH_COUNT,
): { visible: FileNameDuplicateMatch<T>[]; collapsed: FileNameDuplicateMatch<T>[] } {
  const sorted = sortFileDuplicateMatches(matches);
  return { visible: sorted.slice(0, visibleCount), collapsed: sorted.slice(visibleCount) };
}

function toIncomingFile(incoming: IncomingFile | string): IncomingFile {
  return typeof incoming === "string" ? { fileName: incoming } : incoming;
}

/**
 * 查找疑似重复文件。
 * 只有「文件名相似度 ≥ nameThreshold」且「文件大小接近度 ≥ sizeThreshold」
 * 同时成立的候选才会返回；大小未知（历史数据未记录文件大小）不满足第二个条件，
 * 因此不会被列出。返回结果按 sortFileDuplicateMatches 的口径排序。
 */
export function findFileNameDuplicates<T extends FileNameCandidate>(
  incomingInput: IncomingFile | string,
  candidates: T[],
  options: FileNameDuplicateOptions = {},
): FileNameDuplicateMatch<T>[] {
  const incoming = toIncomingFile(incomingInput);
  const nameThreshold = options.nameThreshold ?? FILE_NAME_SIMILARITY_THRESHOLD;
  const sizeThreshold = options.sizeThreshold ?? FILE_SIZE_SIMILARITY_THRESHOLD;
  const matches = candidates
    .map((candidate) => {
      const names = [candidate.fileName, candidate.title].filter((value): value is string => Boolean(value));
      const nameSimilarity = names.reduce(
        (best, name) => Math.max(best, fileNameSimilarity(incoming.fileName, name)),
        0,
      );
      const sizeSimilarity = fileSizeSimilarity(incoming.fileSize, candidate.fileSize);
      return {
        candidate,
        nameSimilarity,
        sizeSimilarity,
        similarity: combinedFileSimilarity(nameSimilarity, sizeSimilarity),
      };
    })
    // 两个硬门槛必须同时满足：文件名相似 80% 以上 且 文件大小接近 90% 以上。
    .filter((match) => passesDuplicateThresholds(match, { nameThreshold, sizeThreshold }));
  return sortFileDuplicateMatches(matches);
}

export function fileNameDifferenceParts(value: string, peer: string): FileNameDifferenceParts {
  const chars = Array.from(value);
  const peerChars = Array.from(peer);
  let prefixLength = 0;
  while (
    prefixLength < chars.length
    && prefixLength < peerChars.length
    && chars[prefixLength] === peerChars[prefixLength]
  ) {
    prefixLength += 1;
  }

  let suffixLength = 0;
  while (
    suffixLength < chars.length - prefixLength
    && suffixLength < peerChars.length - prefixLength
    && chars[chars.length - suffixLength - 1] === peerChars[peerChars.length - suffixLength - 1]
  ) {
    suffixLength += 1;
  }

  return {
    prefix: chars.slice(0, prefixLength).join(""),
    changed: chars.slice(prefixLength, chars.length - suffixLength).join(""),
    suffix: chars.slice(chars.length - suffixLength).join(""),
    missing: peerChars.slice(prefixLength, peerChars.length - suffixLength).join(""),
  };
}
