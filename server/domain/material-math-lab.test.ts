import { describe, expect, it } from "vitest";
import type { AppState, TeacherRecord } from "../types.js";
import { runWithState } from "../runtime-db.js";
import { assertMathLabContent, materialService } from "./material.js";

function teacher(id: string): TeacherRecord {
  return {
    id, email: `${id}@example.com`, name: id, avatar: "", schoolId: "school-a",
    subject: "数学", subjects: ["数学"], role: "teacher", status: "active",
    roles: ["teacher"], subjectGroupIds: [], prepGroupIds: [],
    affiliations: [{ id: `aff-${id}`, schoolId: "school-a", subject: "数学", subjects: ["数学"], isCurrent: true }],
    currentAffiliationId: `aff-${id}`, createdAt: "2026-01-01T00:00:00.000Z",
  };
}

function fixture(): AppState {
  return {
    teachers: [teacher("alice")],
    currentTeacherId: "alice",
    questions: [], materials: [], coursewares: [], lectures: [], examPapers: [],
    baskets: [], resourceFolders: [], chapters: [], knowledgePoints: [],
  } as unknown as AppState;
}

const validContent = JSON.stringify({
  version: 1,
  kind: "mathLab",
  tab: "2d",
  geometry2d: { objects: [{ id: "p1", type: "point", label: "A", kind: "free", x: 0, y: 0, parents: [], visible: true }] },
  geometry3d: { objects: [] },
});

function baseInput(content: string) {
  return {
    title: "数学实验素材",
    description: "课堂演示",
    chapterIds: [],
    knowledgePointIds: [],
    grade: "高一",
    schoolYear: "2026-2027",
    semester: "上学期" as const,
    type: "mathLab" as const,
    content,
    tags: ["数学实验"],
  };
}

describe("math lab material validation", () => {
  it("accepts a well-formed experiment snapshot", () => {
    expect(() => assertMathLabContent(validContent)).not.toThrow();
  });

  it("rejects empty, oversized, malformed and unexpected payloads", () => {
    expect(() => assertMathLabContent("")).toThrowError("数学实验素材缺少实验内容");
    expect(() => assertMathLabContent(undefined)).toThrowError("数学实验素材缺少实验内容");
    expect(() => assertMathLabContent("x".repeat(2_000_001))).toThrowError("数学实验素材内容过大");
    expect(() => assertMathLabContent("not-json")).toThrowError("数学实验素材内容不合法");
    expect(() => assertMathLabContent("[]")).toThrowError("数学实验素材内容不合法");
    expect(() => assertMathLabContent(JSON.stringify({ kind: "text", version: 1 })))
      .toThrowError("数学实验素材内容不合法");
    expect(() => assertMathLabContent(JSON.stringify({ kind: "mathLab", version: 99 })))
      .toThrowError("数学实验素材内容不合法");
    expect(() => assertMathLabContent(JSON.stringify({ kind: "mathLab", version: 1, geometry2d: { objects: [] } })))
      .toThrowError("数学实验素材内容不合法");
    expect(() => assertMathLabContent(JSON.stringify({
      kind: "mathLab", version: 1, geometry2d: { objects: [] }, geometry3d: { objects: "oops" },
    }))).toThrowError("数学实验素材内容不合法");
  });

  it("stores valid math lab materials and rejects invalid updates", async () => {
    const state = fixture();
    await runWithState(state, async () => {
      const created = await materialService.createMaterial("alice", "school-a", baseInput(validContent));
      expect(created.type).toBe("mathLab");
      expect(created.content).toBe(validContent);
      expect(created.tags).toEqual(["数学实验"]);

      const listed = await materialService.listMaterials({ teacherId: "alice" });
      expect(listed.map((item) => item.id)).toEqual([created.id]);

      // 更新为合法内容成功
      const updated = await materialService.updateMaterial(created.id, { content: validContent, title: "更新后的素材" });
      expect(updated.title).toBe("更新后的素材");

      // 更新为非法内容被拒绝
      await expect(materialService.updateMaterial(created.id, { content: "{}" }))
        .rejects.toThrowError("数学实验素材内容不合法");

      // 非数学实验素材的更新不受该校验限制
      const plain = await materialService.createMaterial("alice", "school-a", {
        ...baseInput(""),
        type: "text",
        content: "普通文本",
      });
      const plainUpdated = await materialService.updateMaterial(plain.id, { content: "仍为普通文本" });
      expect(plainUpdated.content).toBe("仍为普通文本");

      // 创建非法数学实验素材被拒绝
      await expect(materialService.createMaterial("alice", "school-a", baseInput("{}")))
        .rejects.toThrowError("数学实验素材内容不合法");
    });
  });
});
