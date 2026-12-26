import { describe, expect, it } from "vitest";
import {
  combinedFileSimilarity,
  FILE_NAME_SIMILARITY_THRESHOLD,
  FILE_SIZE_SIMILARITY_THRESHOLD,
  fileNameDifferenceParts,
  fileNameSimilarity,
  fileSizeSimilarity,
  findFileNameDuplicates,
  normalizeFileName,
  passesDuplicateThresholds,
  splitVisibleDuplicateMatches,
  VISIBLE_DUPLICATE_MATCH_COUNT,
} from "@/lib/file-name-duplicate";

const BASE_NAME = "高中数学必修第一册函数专题讲义";

/** 在基础文件名末尾追加 n 个“附”，相似度随 n 递减。 */
function withSuffix(count: number): string {
  return `${BASE_NAME}${"附".repeat(count)}`;
}

describe("file name duplicate detection", () => {
  it("normalizes case, punctuation, whitespace and extensions", () => {
    expect(normalizeFileName("  高一数学-期中试卷 (1).PDF ")).toBe("高一数学期中试卷1");
    expect(normalizeFileName("Functions_Review.PPTX")).toBe("functionsreview");
  });

  it("treats the same base file name with a different extension as an exact match", () => {
    expect(fileNameSimilarity("函数专题讲义.docx", "函数专题讲义.pdf")).toBe(1);
  });

  it("exposes the 80% name and 90% size thresholds", () => {
    expect(FILE_NAME_SIMILARITY_THRESHOLD).toBe(0.8);
    expect(FILE_SIZE_SIMILARITY_THRESHOLD).toBe(0.9);
    expect(VISIBLE_DUPLICATE_MATCH_COUNT).toBe(2);
  });

  it("scores file size similarity from the smaller to the larger size", () => {
    expect(fileSizeSimilarity(1024, 1024)).toBe(1);
    expect(fileSizeSimilarity(512, 1024)).toBe(0.5);
    expect(fileSizeSimilarity(0, 1024)).toBe(0);
    expect(fileSizeSimilarity(undefined, 1024)).toBeUndefined();
  });

  it("requires both thresholds before listing a candidate", () => {
    const matches = findFileNameDuplicates(
      { fileName: "函数专题讲义.pdf", fileSize: 1000 },
      [
        // 同名且大小一致：列出。
        { id: "same", title: "函数专题讲义", fileName: "函数专题讲义.docx", fileSize: 1000 },
        // 同名但大小相差太多：不列出。
        { id: "far-size", title: "函数专题讲义", fileName: "函数专题讲义.docx", fileSize: 5000 },
        // 大小一致但文件名完全不同：不列出。
        { id: "far-name", title: "三角函数单元复习", fileName: "三角函数单元复习.docx", fileSize: 1000 },
      ],
    );

    expect(matches.map((match) => match.candidate.id)).toEqual(["same"]);
  });

  it("skips candidates whose recorded file size is unknown", () => {
    const matches = findFileNameDuplicates(
      { fileName: "函数专题讲义.pdf", fileSize: 1000 },
      [{ id: "legacy", title: "函数专题讲义", fileName: "函数专题讲义.docx" }],
    );

    expect(matches).toEqual([]);
  });

  it("keeps the name threshold inclusive at exactly 80% and excludes just below", () => {
    // 追加 7 个字后相似度恰为 0.8，追加 8 个字后降到 0.78 以下。
    const atThreshold = findFileNameDuplicates(
      { fileName: `${BASE_NAME}.docx`, fileSize: 1000 },
      [{ id: "at", title: withSuffix(7), fileName: `${withSuffix(7)}.docx`, fileSize: 1000 }],
    );
    const belowThreshold = findFileNameDuplicates(
      { fileName: `${BASE_NAME}.docx`, fileSize: 1000 },
      [{ id: "below", title: withSuffix(8), fileName: `${withSuffix(8)}.docx`, fileSize: 1000 }],
    );

    expect(atThreshold).toHaveLength(1);
    expect(atThreshold[0].nameSimilarity).toBeCloseTo(0.8, 10);
    expect(belowThreshold).toEqual([]);
  });

  it("keeps the size threshold inclusive at exactly 90% and excludes just below", () => {
    const atThreshold = findFileNameDuplicates(
      { fileName: "函数专题讲义.pdf", fileSize: 1000 },
      [{ id: "at", title: "函数专题讲义", fileName: "函数专题讲义.docx", fileSize: 900 }],
    );
    const belowThreshold = findFileNameDuplicates(
      { fileName: "函数专题讲义.pdf", fileSize: 1000 },
      [{ id: "below", title: "函数专题讲义", fileName: "函数专题讲义.docx", fileSize: 899 }],
    );

    expect(atThreshold).toHaveLength(1);
    expect(atThreshold[0].sizeSimilarity).toBeCloseTo(0.9, 10);
    expect(belowThreshold).toEqual([]);
  });

  it("ranks by file name similarity first, then by size closeness", () => {
    const matches = findFileNameDuplicates(
      { fileName: `${BASE_NAME}.docx`, fileSize: 1000 },
      [
        { id: "name-lower", title: withSuffix(7), fileName: `${withSuffix(7)}.docx`, fileSize: 1000 },
        { id: "name-higher", title: BASE_NAME, fileName: `${BASE_NAME}.docx`, fileSize: 900 },
        { id: "name-higher-near", title: BASE_NAME, fileName: `${BASE_NAME}.docx`, fileSize: 1000 },
      ],
    );

    expect(matches.map((match) => match.candidate.id))
      .toEqual(["name-higher-near", "name-higher", "name-lower"]);
  });

  it("splits the top two visible matches from the collapsed remainder", () => {
    const matches = findFileNameDuplicates(
      { fileName: `${BASE_NAME}.docx`, fileSize: 1000 },
      [
        { id: "a", title: withSuffix(7), fileName: `${withSuffix(7)}.docx`, fileSize: 1000 },
        { id: "b", title: withSuffix(6), fileName: `${withSuffix(6)}.docx`, fileSize: 1000 },
        { id: "c", title: withSuffix(5), fileName: `${withSuffix(5)}.docx`, fileSize: 1000 },
        { id: "d", title: BASE_NAME, fileName: `${BASE_NAME}.docx`, fileSize: 1000 },
      ],
    );

    const { visible, collapsed } = splitVisibleDuplicateMatches(matches);
    expect(matches).toHaveLength(4);
    expect(visible.map((match) => match.candidate.id)).toEqual(["d", "c"]);
    expect(collapsed.map((match) => match.candidate.id)).toEqual(["b", "a"]);
  });

  it("reuses one threshold predicate for filtering and display", () => {
    expect(passesDuplicateThresholds({ nameSimilarity: 0.8, sizeSimilarity: 0.9 })).toBe(true);
    expect(passesDuplicateThresholds({ nameSimilarity: 0.79, sizeSimilarity: 1 })).toBe(false);
    expect(passesDuplicateThresholds({ nameSimilarity: 1, sizeSimilarity: 0.89 })).toBe(false);
    expect(passesDuplicateThresholds({ nameSimilarity: 1 })).toBe(false);
  });

  it("keeps the combined score as a display helper only", () => {
    expect(combinedFileSimilarity(0.9, 0.5)).toBeCloseTo(0.78);
    expect(combinedFileSimilarity(0.9)).toBe(0.9);
  });

  it("marks only the differing part of two file names", () => {
    expect(fileNameDifferenceParts("2026年12月18日高中数学作业", "2026年12月8日高中数学作业")).toEqual({
      prefix: "2026年12月",
      changed: "1",
      suffix: "8日高中数学作业",
      missing: "",
    });
    expect(fileNameDifferenceParts("作业", "数学作业")).toEqual({
      prefix: "",
      changed: "",
      suffix: "作业",
      missing: "数学",
    });
  });
});
