import { describe, expect, it } from "vitest";
import type { AnswerSheetScanStructure } from "@/types/scanner";
import type { Student } from "@/types";
import { recognizePlatformAnswerRegions, recognizePlatformChoiceDrafts, recognizePlatformIdentity } from "./scanner-platform-recognition";
import { readNumberGrid } from "./scanner-omr";

function identityGrid(digits: string) {
  const cell = 40;
  const width = digits.length * cell;
  const data = new Uint8ClampedArray(width * cell * 4).fill(255);
  for (const [index, digit] of [...digits].entries()) {
    for (let bit = 0; bit < 4; bit++) {
      if (!(Number(digit) & (8 >> bit))) continue;
      for (let y = (bit > 1 ? 22 : 5); y < (bit > 1 ? 36 : 19); y++) {
        for (let x = index * cell + (bit % 2 ? 22 : 5); x < index * cell + (bit % 2 ? 36 : 19); x++) {
          const offset = (y * width + x) * 4;
          data[offset] = data[offset + 1] = data[offset + 2] = 0;
        }
      }
    }
  }
  return { width, height: cell, data };
}

const structure: AnswerSheetScanStructure = {
  documentId: "paper-1", documentType: "paper", revisionId: "revision-1",
  identity: { mode: "yantiSchool", digits: 6, prefix: "YT02", region: { id: "number", type: "studentNumber", page: 0, x: 0, y: 0, width: 1, height: 1 } },
  regions: [
    { id: "choice", type: "choice", questionId: "choice", page: 0, x: 0, y: 0, width: 1, height: 1, optionCount: 4, direction: "horizontal" },
    { id: "fill", type: "fill", questionId: "fill", page: 0, x: 0, y: 0.2, width: 0.4, height: 0.2 },
    { id: "essay", type: "essay", questionId: "essay", page: 1, x: 0.1, y: 0.1, width: 0.8, height: 0.7 },
  ],
};
const student = { id: "s1", schoolId: "school-1", studentNo: "260001", yantiNumber: "YT02260001" } as Student;

describe("按历史快照识别答题卡", () => {
  it("明确区分研题号并精确匹配唯一学生", () => {
    expect(readNumberGrid(identityGrid("260001"), { x: 0, y: 0, width: 1, height: 1 }, 6)).toMatchObject({ digits: "260001" });
    const result = recognizePlatformIdentity(identityGrid("260001"), structure, [student]);
    expect(result).toMatchObject({ digits: "260001", value: "YT02260001", student });
    expect(recognizePlatformIdentity(identityGrid("260001"), structure, [student, { ...student, id: "s2" }])?.student).toBeUndefined();
    expect(recognizePlatformIdentity(identityGrid("260001"), structure, [student], 1)).toBeNull();
    expect(recognizePlatformIdentity(identityGrid("260001"), { ...structure, identity: { ...structure.identity, digits: 8 } }, [student])).toMatchObject({ digits: "21800001", student: undefined });
    expect(recognizePlatformIdentity(identityGrid("260001"), { ...structure, identity: { mode: "studentNo", digits: 6, prefix: "", region: structure.identity.region } }, [student])).toMatchObject({ value: "260001", student });
  });

  it("按历史快照识别集中填涂 B 与分布在题干中的 CD，始终要求复核", () => {
    const image = { width: 400, height: 200, data: new Uint8ClampedArray(400 * 200 * 4).fill(255) };
    const fill = (x: number, y: number, width = 12, height = 12) => {
      for (let dy = 2; dy < height - 2; dy++) for (let dx = 2; dx < width - 2; dx++) {
        const offset = ((y + dy) * 400 + x + dx) * 4;
        image.data[offset] = image.data[offset + 1] = image.data[offset + 2] = 0;
      }
    };
    fill(51, 15, 18, 16); // 第一题集中填涂 B，与其它选项保持高对比度。
    const centralized = { ...structure, regions: [{ id: "q1", questionId: "q1", type: "choice" as const, page: 0, x: 0, y: 0, width: 0.4, height: 0.2, optionCount: 4, direction: "horizontal" as const }] };
    expect(recognizePlatformChoiceDrafts(image, centralized)[0]).toMatchObject({ questionId: "q1", candidate: "B", requiresReview: true });
    const distributedRegions = ["A", "B", "C", "D"].map((option, index) => ({
      id: option, questionId: "q5", type: "choice" as const, page: 0,
      x: (index % 2 ? 200 : 20) / 400, y: (index > 1 ? 140 : 60) / 200,
      width: 32 / 400, height: 32 / 200, option: option as "A" | "B" | "C" | "D", optionCount: 4,
    }));
    fill(213, 151, 18, 20); fill(27, 151, 18, 20); // 第五题 C、D 各自独立的位置填黑。
    const drafts = recognizePlatformChoiceDrafts(image, { ...structure, regions: distributedRegions });
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ questionId: "q5", candidate: "CD", requiresReview: true, regionIds: ["A", "B", "C", "D"] });
    expect(recognizePlatformChoiceDrafts(image, { ...structure, regions: distributedRegions.slice(0, 3) })[0].candidate).toBeNull();
  });

  it("识别选择题填涂位置，并定位填空和解答题而不自动评分", () => {
    const image = { width: 400, height: 40, data: new Uint8ClampedArray(400 * 40 * 4).fill(255) };
    for (let y = 8; y < 32; y++) for (let x = 24; x < 124; x++) {
      const offset = (y * 400 + x) * 4;
      image.data[offset] = image.data[offset + 1] = image.data[offset + 2] = 0;
      image.data[offset + 3] = 255;
    }
    const regions = recognizePlatformAnswerRegions(image, structure);
    expect(regions[0]).toMatchObject({ candidate: "A", requiresReview: true });
    expect(regions[1]).toMatchObject({ region: { type: "fill", questionId: "fill" }, requiresReview: true });
    expect(recognizePlatformAnswerRegions(image, structure, 1)[0].region.type).toBe("essay");
  });
});
