import { describe, expect, it } from "vitest";
import { MATH_MODEL_PRESETS, buildMathModel } from "@/lib/math-lab-models";
import { isFace3D, isPoint3D, type SolidDocument } from "@/lib/geometry3d";

describe("常见数学模型预设", () => {
  it("覆盖 issue 要求的全部立体模型", () => {
    expect(MATH_MODEL_PRESETS.map((preset) => preset.label)).toEqual([
      "正方体",
      "长方体",
      "平行六面体",
      "三棱柱",
      "棱柱",
      "棱锥",
      "三棱锥",
      "圆柱",
      "圆锥",
    ]);
  });

  it("每个预设都能在空文档上插入顶点、棱与面", () => {
    for (const preset of MATH_MODEL_PRESETS) {
      const { document, pointIds } = preset.build({ objects: [] });
      expect(pointIds.length).toBeGreaterThanOrEqual(4);
      expect(document.objects.filter((object) => isPoint3D(object)).length).toBe(pointIds.length);
      expect(document.objects.filter((object) => isFace3D(object)).length).toBeGreaterThanOrEqual(4);
      for (const pointId of pointIds) {
        expect(document.objects.some((object) => object.id === pointId)).toBe(true);
      }
    }
  });

  it("插入模型会追加到已有文档之后", () => {
    const base: SolidDocument = { objects: [] };
    const first = buildMathModel("cube", base);
    const second = buildMathModel("cone", first.document);
    expect(second.pointIds.length).toBeGreaterThan(0);
    expect(second.document.objects.length).toBeGreaterThan(first.document.objects.length);
  });

  it("未知模型标识不会改动文档", () => {
    const base: SolidDocument = { objects: [] };
    const result = buildMathModel("unknown" as never, base);
    expect(result.document).toBe(base);
    expect(result.pointIds).toEqual([]);
  });
});
