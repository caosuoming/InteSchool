import { describe, expect, it, vi } from "vitest";
import type { AppState, TeacherRecord } from "../types.js";
import type { BoardDocument, KnowledgePoint, LessonCourseware } from "../../src/types/index.js";
import { runWithState } from "../runtime-db.js";
import { boardService } from "./board.js";
import { knowledgeService } from "./knowledge.js";

function teacher(id: string): TeacherRecord {
  return {
    id, email: `${id}@example.com`, name: id, avatar: "", schoolId: "school-a",
    subject: "数学", subjects: ["数学", "物理"], role: "teacher", status: "active",
    roles: ["teacher"], subjectGroupIds: [], prepGroupIds: [],
    affiliations: [{ id: `aff-${id}`, schoolId: "school-a", subject: "数学", subjects: ["数学", "物理"], isCurrent: true }],
    currentAffiliationId: `aff-${id}`, createdAt: "2026-01-01T00:00:00.000Z",
  };
}

function fixture(): AppState {
  const points: KnowledgePoint[] = [
    { id: "a", teacherId: "alice", schoolId: "personal-directory:alice", subject: "数学", name: "代数", parentId: null, order: 1, level: 0, questionCount: 0 },
    { id: "b", teacherId: "alice", schoolId: "personal-directory:alice", subject: "数学", name: "函数", parentId: "a", order: 1, level: 1, questionCount: 0 },
    { id: "c", teacherId: "alice", schoolId: "personal-directory:alice", subject: "数学", name: "导数", parentId: "b", order: 1, level: 2, questionCount: 0 },
  ];
  return {
    teachers: [teacher("alice"), teacher("bob")], currentTeacherId: "alice",
    boards: [], knowledgePoints: points, chapters: [], thoughtMethods: [], errorReasons: [],
    directoryCatalogs: [], directoryDonations: [], directoryNodeAssociations: [], questions: [],
    lessonCoursewares: [],
  } as AppState;
}

function patch(board: BoardDocument) {
  return { nodes: board.nodes, edges: board.edges, expectedUpdatedAt: board.updatedAt };
}

describe("board library", () => {
  it("generates and continuously synchronizes the knowledge master board", async () => {
    const state = fixture();
    await runWithState(state, async () => {
      const master = (await boardService.listBoards("alice"))[0];
      expect(master.kind).toBe("master");
      expect(master.nodes.map((item) => item.label)).toEqual(["总导图", "代数", "函数", "导数"]);
      expect(master.edges).toContainEqual(expect.objectContaining({ from: "a", to: "b", arrow: "forward" }));
      const custom = { id: "note", parentId: "b", label: "公式提示", x: 25, y: 48 };
      await boardService.saveBoard(master.id, "alice", {
        ...patch(master), nodes: [...master.nodes, custom],
        edges: [...master.edges, { id: "parent:note", from: "b", to: "note", arrow: "forward", route: "straight", style: "solid" }],
      });
      await knowledgeService.renameNode("b", "knowledge", "函数与图像");
      const updated = await boardService.getBoard(master.id, "alice");
      expect(updated.nodes.find((item) => item.id === "b")?.label).toBe("函数与图像");
      expect(updated.nodes.find((item) => item.id === "note")?.label).toBe("公式提示");
      await knowledgeService.addKnowledgePoint("alice", "b", "三角函数");
      const refreshed = await boardService.getBoard(master.id, "alice");
      expect(refreshed.nodes.some((item) => item.label === "三角函数")).toBe(true);
      expect((await boardService.listBoards("alice"))[0].id).toBe(master.id);
    });
  });

  it("persists visual options and sanitizes rich text and image URLs", async () => {
    await runWithState(fixture(), async () => {
      const master = (await boardService.listBoards("alice"))[0];
      const nodes = master.nodes.map((node) => node.id === "b" ? { ...node,
        hidden: true, pinned: true, fontSize: 30,
        richText: '<b>重点</b><img src=x onerror=alert(1)><script>alert(1)</script>',
        imageUrl: "https://example.com/pic.png",
      } : node);
      const edges = master.edges.map((edge) => edge.to === "b" ? { ...edge,
        route: "curve" as const, fromPort: "bottom-left" as const, toPort: "top-right" as const,
        fontSize: 20, richText: "<i>重要关系</i><script>alert(2)</script>",
      } : edge);
      await boardService.saveBoard(master.id, "alice", { ...patch(master), nodes, edges });
      const updated = await boardService.getBoard(master.id, "alice");
      expect(updated.nodes.find((n) => n.id === "b")).toMatchObject({
        hidden: true, pinned: true, fontSize: 30, richText: "<b>重点</b>", imageUrl: "https://example.com/pic.png",
      });
      expect(updated.edges.find((e) => e.to === "b")).toMatchObject({
        route: "curve", fromPort: "bottom-left", toPort: "top-right", fontSize: 20,
        richText: "<i>重要关系</i>",
      });
      await expect(boardService.saveBoard(master.id, "alice", {
        ...patch(updated), nodes: updated.nodes.map((n) => n.id === "b" ? { ...n, imageUrl: "javascript:alert(1)" } : n),
      })).rejects.toThrow(/图片地址/);
    });
  });

  it("links structure boards to an owned chapter node and supports clearing it", async () => {
    await runWithState(fixture(), async () => {
      const chapter = await knowledgeService.addChapter("alice", null, "第一章");
      const foreign = await knowledgeService.addChapter("bob", null, "其他教师章节");
      const board = await boardService.createBoard("alice", "a");
      const linked = await boardService.saveBoard(board.id, "alice", { ...patch(board), chapterId: chapter.id });
      expect(linked.chapterId).toBe(chapter.id);
      expect((await boardService.listBoards("alice")).find((item) => item.id === board.id)?.chapterId).toBe(chapter.id);
      await expect(boardService.saveBoard(linked.id, "alice", { ...patch(linked), chapterId: foreign.id }))
        .rejects.toThrow(/章节课目录节点不存在/);
      await expect(boardService.saveBoard(linked.id, "alice", { ...patch(linked), chapterId: "root" }))
        .rejects.toThrow(/章节课目录节点不存在/);
      const unlinked = await boardService.saveBoard(linked.id, "alice", { ...patch(linked), chapterId: null });
      expect(unlinked.chapterId).toBeUndefined();
      const master = (await boardService.listBoards("alice"))[0];
      const masterUpdated = await boardService.saveBoard(master.id, "alice", { ...patch(master), chapterId: chapter.id });
      expect(masterUpdated.chapterId).toBeUndefined();
    });
  });

  it("keeps a hidden label and pasted inline images while rejecting active HTML", async () => {
    await runWithState(fixture(), async () => {
      const board = await boardService.createBoard("alice", "a");
      const image = "data:image/png;base64," + Buffer.from("sample").toString("base64");
      const richText = `<p>文字<img src="${image}" onerror="alert(1)" alt="说明"><img src="javascript:alert(1)"><script>alert(2)</script></p>`;
      const saved = await boardService.saveBoard(board.id, "alice", { ...patch(board),
        nodes: board.nodes.map((node) => node.id === "b" ? { ...node, hideLabel: true, richText } : node),
      });
      const node = saved.nodes.find((entry) => entry.id === "b")!;
      expect(node.hideLabel).toBe(true);
      expect(node.richText).toContain(image);
      expect(node.richText).not.toMatch(/onerror|script|javascript|alert/);
      const loaded = await boardService.getBoard(board.id, "alice");
      expect(loaded.nodes.find((entry) => entry.id === "b")?.hideLabel).toBe(true);
      await expect(boardService.saveBoard(board.id, "alice", { ...patch(saved),
        nodes: saved.nodes.map((entry) => entry.id === "b" ? { ...entry, richText: "a".repeat(1000001) } : entry),
      })).rejects.toThrow(/内容过大/);
    });
  });

  it("persists independent free nodes with question markup and bounded scale", async () => {
    await runWithState(fixture(), async () => {
      const board = await boardService.createBoard("alice", "a");
      const saved = await boardService.saveBoard(board.id, "alice", {
        ...patch(board), nodes: [...board.nodes, {
          id: "free", parentId: board.rootNodeId, label: "自由节点", x: 40, y: 50, free: true,
          freeScale: 5, freeWidth: 320, freeHeight: 200, freeContentOffsetX: 80, freeContentOffsetY: 40, freeQuestion: { type: "single", stem: '<p>计算 x<sup>2</sup><img src="/uploads/sample.png" onerror="alert(1)"></p>', options: ["1", "2"], answer: "1", analysis: "说明" },
        }],
      });
      const node = (await boardService.getBoard(saved.id, "alice")).nodes.find((item) => item.id === "free")!;
      expect(node).toMatchObject({ free: true, freeScale: 3, freeWidth: 320, freeHeight: 200, freeContentOffsetX: 80, freeContentOffsetY: 40, freeQuestion: { options: ["1", "2"] } });
      expect(node.freeQuestion?.stem).toContain("<sup>2</sup>");
      expect(node.freeQuestion?.stem).toContain("/uploads/sample.png");
      expect(node.freeQuestion?.stem).not.toContain("onerror");
      expect(saved.edges.some((edge) => edge.to === "free")).toBe(false);
      const master = (await boardService.listBoards("alice"))[0];
      await expect(boardService.saveBoard(master.id, "alice", { ...patch(master), nodes: [...master.nodes,
        { ...node, parentId: master.rootNodeId }],
      })).rejects.toThrow("总导图不支持自由节点");
    });
  });

  it("persists border settings and validates chapter associations", async () => {
    const state = fixture();
    state.chapters = [
      { id: "chapter-a", teacherId: "alice", schoolId: "personal-directory:alice",
        subject: "数学", name: "第一章", parentId: null, order: 1, level: 0 },
      { id: "chapter-b", teacherId: "bob", schoolId: "personal-directory:bob",
        subject: "数学", name: "其他教师章节", parentId: null, order: 1, level: 0 },
    ];
    await runWithState(state, async () => {
      const master = (await boardService.listBoards("alice"))[0];
      const modified = master.nodes.map((node) => node.id === "b"
        ? { ...node, borderVisible: false, borderColor: "#123abc" } : node);
      const saved = await boardService.saveBoard(master.id, "alice", { ...patch(master), nodes: modified });
      expect(saved.nodes.find((node) => node.id === "b")).toMatchObject({
        borderVisible: false, borderColor: "#123abc",
      });
      expect((await boardService.getBoard(master.id, "alice")).nodes.find((node) => node.id === "b"))
        .toMatchObject({ borderVisible: false, borderColor: "#123abc" });
      await expect(boardService.saveBoard(saved.id, "alice", { ...patch(saved),
        nodes: saved.nodes.map((node) => node.id === "b"
          ? { ...node, borderColor: "javascript:alert(1)" } : node) }))
        .rejects.toThrow(/边框颜色/);

      const board = await boardService.createBoard("alice", "b", "chapter-a");
      expect(board.chapterId).toBe("chapter-a");
      expect((await boardService.getBoard(board.id, "alice")).chapterId).toBe("chapter-a");
      await expect(boardService.createBoard("alice", "b", "chapter-b"))
        .rejects.toThrow(/章节课目录/);
      await expect(boardService.saveBoard(board.id, "alice", { ...patch(board),
        chapterId: "chapter-b" })).rejects.toThrow(/章节课目录/);
      const uncategorized = await boardService.saveBoard(board.id, "alice", {
        ...patch(board), chapterId: null,
      });
      expect(uncategorized.chapterId).toBeUndefined();
    });
  });

  it("creates independent structures and rejects cross-owner access and invalid graphs", async () => {
    await runWithState(fixture(), async () => {
      const board = await boardService.createBoard("alice", "b");
      expect(board.kind).toBe("structure");
      expect(board.rootNodeId).toBe("b");
      expect(board.nodes.map((item) => item.id)).toEqual(["b", "c"]);
      await expect(boardService.getBoard(board.id, "bob")).rejects.toThrow();
      await expect(boardService.deleteBoard(board.id, "bob")).rejects.toThrow();
      await expect(boardService.saveBoard(board.id, "alice", {
        ...patch(board), nodes: board.nodes.map((node) => node.id === "c" ? { ...node, parentId: "c" } : node),
      })).rejects.toThrow(/循环/);
      const updated = await boardService.saveBoard(board.id, "alice", {
        ...patch(board), title: "导数基础",
        edges: board.edges.map((edge) => ({ ...edge, style: "dashed", route: "elbow", arrow: "both" })),
      });
      expect(updated.title).toBe("导数基础");
      expect(Date.parse(updated.updatedAt)).toBeGreaterThan(Date.parse(board.updatedAt));
      expect(updated.edges[0]).toEqual(expect.objectContaining({ style: "dashed", route: "elbow", arrow: "both" }));
      await expect(boardService.saveBoard(board.id, "alice", { ...patch(board), title: "冲突覆盖" }))
        .rejects.toThrow(/已在其他位置修改/);
    });
  });

  it("advances the optimistic-lock revision even when the clock does not tick", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-11T12:00:00.000Z"));
    try {
      await runWithState(fixture(), async () => {
        const board = await boardService.createBoard("alice", "b");
        const first = await boardService.saveBoard(board.id, "alice", { ...patch(board), title: "第一次" });
        expect(Date.parse(first.updatedAt)).toBeGreaterThan(Date.parse(board.updatedAt));
        await expect(boardService.saveBoard(board.id, "alice", { ...patch(board), title: "过期写入" }))
          .rejects.toThrow(/已在其他位置修改/);
        const second = await boardService.saveBoard(board.id, "alice", { ...patch(first), title: "第二次" });
        expect(Date.parse(second.updatedAt)).toBeGreaterThan(Date.parse(first.updatedAt));
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("deletes associations without touching other board IDs", async () => {
    const state = fixture();
    await runWithState(state, async () => {
      const first = await boardService.createBoard("alice", "a");
      const second = await boardService.createBoard("alice", "b");
      state.lessonCoursewares = [{ id: "lesson-1", teacherId: "alice", schoolId: "school-a", boardIds: [first.id, second.id] }] as LessonCourseware[];
      await boardService.deleteBoard(first.id, "alice");
      expect((state.lessonCoursewares as LessonCourseware[])[0].boardIds).toEqual([second.id]);
      expect((await boardService.listBoards("alice")).map((item) => item.id)).not.toContain(first.id);
      await expect(boardService.deleteBoard((await boardService.listBoards("alice"))[0].id, "alice")).rejects.toThrow();
    });
  });

  it("only exposes linked lesson boards to the owner or the published lesson's school", async () => {
    const state = fixture();
    await runWithState(state, async () => {
      const board = await boardService.createBoard("alice", "a");
      state.lessonCoursewares = [{ id: "lesson-1", teacherId: "alice", schoolId: "school-a", status: "draft",
        boardIds: [board.id] }] as LessonCourseware[];
      await expect(boardService.getLessonBoards("lesson-1", state.teachers[0])).resolves.toHaveLength(1);
      await expect(boardService.getLessonBoards("lesson-1", state.teachers[1])).rejects.toThrow(/无权/);
      (state.lessonCoursewares as LessonCourseware[])[0].status = "published";
      await expect(boardService.getLessonBoards("lesson-1", state.teachers[1])).resolves.toEqual([board]);
      await expect(boardService.getLessonBoards("lesson-1", {
        ...state.teachers[1], id: "foreign", schoolId: "school-other",
      })).rejects.toThrow(/无权/);
    });
  });

  it("segregates boards by subject and account", async () => {
    const state = fixture();
    await runWithState(state, async () => {
      const mathBoard = await boardService.createBoard("alice", "a");
      const bob = await boardService.listBoards("bob");
      expect(bob).toHaveLength(1);
      state.teachers[0].subject = "物理";
      state.teachers[0].affiliations[0].subject = "物理";
      expect(await boardService.listBoards("alice")).toHaveLength(1);
      state.teachers[0].subject = "数学";
      state.teachers[0].affiliations[0].subject = "数学";
      expect((await boardService.listBoards("alice")).map((item) => item.id)).toContain(mathBoard.id);
    });
  });
});
