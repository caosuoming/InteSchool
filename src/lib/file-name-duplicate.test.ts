import { describe, expect, it } from "vitest";
import {
  combinedFileSimilarity,
  fileNameDifferenceParts,
  fileNameSimilarity,
  fileSizeSimilarity,
  findFileNameDuplicates,
  normalizeFileName,
} from "@/lib/file-name-duplicate";

describe("file name duplicate detection", () => {
  it("normalizes case, punctuation, whitespace and extensions", () => {
    expect(normalizeFileName("  高一数学-期中试卷 (1).PDF ")).toBe("高一数学期中试卷1");
    expect(normalizeFileName("Functions_Review.PPTX")).toBe("functionsreview");
  });

  it("treats the same base file name with a different extension as an exact match", () => {
    expect(fileNameSimilarity("函数专题讲义.docx", "函数专题讲义.pdf")).toBe(1);
  });

  it("finds similar names but ignores unrelated files", () => {
    const matches = findFileNameDuplicates("高一数学期中考试试卷.pdf", [
      { id: "same", title: "高一数学期中考试试卷", fileName: "高一数学期中考试试卷.docx" },
      { id: "similar", title: "高一数学期中考试试卷（答案版）" },
      { id: "other", title: "三角函数单元复习" },
    ]);

    expect(matches.map((match) => match.candidate.id)).toEqual(["same", "similar"]);
    expect(matches[0].similarity).toBe(1);
    expect(matches[1].similarity).toBeGreaterThanOrEqual(0.72);
  });

  it("scores file size similarity from the smaller to the larger size", () => {
    expect(fileSizeSimilarity(1024, 1024)).toBe(1);
    expect(fileSizeSimilarity(512, 1024)).toBe(0.5);
    expect(fileSizeSimilarity(0, 1024)).toBe(0);
    expect(fileSizeSimilarity(undefined, 1024)).toBeUndefined();
  });

  it("combines file name and size scores so closer sizes rank higher", () => {
    const matches = findFileNameDuplicates(
      { fileName: "2026年12月18日高中数学作业.docx", fileSize: 1_100_000 },
      [
        { id: "far-size", title: "a", fileName: "2026年12月8日高中数学作业.docx", fileSize: 5_200_000 },
        { id: "near-size", title: "b", fileName: "2026年12月15日高中数学作业.docx", fileSize: 1_050_000 },
      ],
    );

    expect(matches.map((match) => match.candidate.id)).toEqual(["near-size", "far-size"]);
    expect(matches[0].similarity).toBeGreaterThan(matches[1].similarity);
    expect(matches[0].sizeSimilarity).toBeGreaterThan(matches[1].sizeSimilarity!);
    expect(combinedFileSimilarity(0.9, 0.5)).toBeCloseTo(0.78);
    expect(combinedFileSimilarity(0.9)).toBe(0.9);
  });

  it("keeps the same name with a different size in the sorted list", () => {
    const matches = findFileNameDuplicates(
      { fileName: "函数专题讲义.pdf", fileSize: 1024 },
      [
        { id: "same-size", title: "函数专题讲义", fileName: "函数专题讲义.docx", fileSize: 1024 },
        { id: "other-size", title: "函数专题讲义", fileName: "函数专题讲义.docx", fileSize: 2048 },
      ],
    );

    expect(matches.map((match) => match.candidate.id)).toEqual(["same-size", "other-size"]);
    expect(matches[1].nameSimilarity).toBe(1);
    expect(matches[1].similarity).toBeLessThan(1);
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
