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
  similarity: number;
  nameSimilarity: number;
  sizeSimilarity?: number;
}

export interface FileNameDifferenceParts {
  prefix: string;
  changed: string;
  suffix: string;
  missing: string;
}

const FILE_NAME_WEIGHT = 0.7;
const FILE_SIZE_WEIGHT = 0.3;

function withoutExtension(value: string): string {
  return value.replace(/\.[^./\\]+$/, "");
}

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

export function sortFileDuplicateMatches<T extends FileNameCandidate>(
  matches: FileNameDuplicateMatch<T>[],
): FileNameDuplicateMatch<T>[] {
  return [...matches].sort((left, right) =>
    right.similarity - left.similarity
    || right.nameSimilarity - left.nameSimilarity
    || left.candidate.id.localeCompare(right.candidate.id),
  );
}

function toIncomingFile(incoming: IncomingFile | string): IncomingFile {
  return typeof incoming === "string" ? { fileName: incoming } : incoming;
}

export function findFileNameDuplicates<T extends FileNameCandidate>(
  incomingInput: IncomingFile | string,
  candidates: T[],
  threshold = 0.72,
): FileNameDuplicateMatch<T>[] {
  const incoming = toIncomingFile(incomingInput);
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
    // 名称相似、或综合文件名与大小后够相似都列为候选；两个维度都参与打分。
    .filter((match) => match.similarity >= threshold || match.nameSimilarity >= threshold);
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
