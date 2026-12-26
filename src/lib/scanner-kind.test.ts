import { describe, expect, it } from "vitest";
import { DEFAULT_SCAN_KIND, SCAN_KINDS, SCAN_KIND_META, isScanKind, scanKindOf } from "@/types/scanner";

describe("扫描分类归类", () => {
  it("把三类扫描分别归入指定的库与分类", () => {
    expect(SCAN_KINDS).toEqual(["ungraded", "manual", "correction"]);
    expect(SCAN_KIND_META.ungraded).toMatchObject({
      button: "未批扫描",
      description: "还没批改直接扫描，通常课代表执行，网阅也是这个入口",
      library: "作业和答题卡",
      category: "答题原图",
    });
    expect(SCAN_KIND_META.manual).toMatchObject({
      button: "手阅扫描",
      description: "老师手动批阅后扫描",
      library: "试卷和答题卡",
      category: "手阅原图",
    });
    expect(SCAN_KIND_META.correction).toMatchObject({
      button: "订正扫描",
      description: "学生作业订正后扫描检查订正效果，通常课代表执行",
      library: "试卷和答题卡",
      category: "订正图象",
    });
  });

  it("历史记录与非法值一律按未批扫描处理", () => {
    expect(DEFAULT_SCAN_KIND).toBe("ungraded");
    expect(scanKindOf(undefined)).toBe("ungraded");
    expect(scanKindOf(null)).toBe("ungraded");
    expect(scanKindOf("unknown")).toBe("ungraded");
    expect(scanKindOf("manual")).toBe("manual");
    expect(isScanKind("correction")).toBe(true);
    expect(isScanKind("other")).toBe(false);
    expect(isScanKind(1)).toBe(false);
  });
});
