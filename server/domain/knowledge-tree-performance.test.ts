import { describe, expect, it } from "vitest";
import type { AppState } from "../types.js";
import { runWithState } from "../runtime-db.js";
import { knowledgeService, questionDirectoryNames } from "./knowledge.js";

describe("directory tree snapshots", () => {
  it("builds 5000 nodes, reuses the frozen snapshot, and isolates mutations", async () => {
    let reads = 0;
    let parentReads = 0;
    const points = Object.freeze(Array.from({ length: 5000 }, (_, i) => Object.freeze({
      id: `p${i}`, teacherId: "teacher", schoolId: "school", subject: "数学",
      get parentId() { parentReads++; return i < 100 ? null : `p${i % 100}`; },
      order: i, level: i < 100 ? 0 : 1,
      get name() { reads++; return `node ${i}`; },
    })));
    const state = {
      teachers: Object.freeze([Object.freeze({ id: "teacher", schoolId: "school", subject: "数学" })]),
      directoryCatalogs: Object.freeze([]),
      questions: Object.freeze([]),
      knowledgePoints: points,
    } as unknown as AppState;
    await runWithState(state, async () => {
      const first = await knowledgeService.getKnowledgeTree("teacher", false);
      expect(first.children).toHaveLength(100);
      expect(first.children[0].children).toHaveLength(49);
      // Bound structural work instead of timing a shared, instrumented CI runner.
      // Repeated full scans for every parent would exceed this linear bound.
      expect(parentReads).toBeLessThanOrEqual(points.length * 4);
      first.children[0].name = "changed by caller";
      const before = reads;
      const beforeParents = parentReads;
      const second = await knowledgeService.getKnowledgeTree("teacher", false);
      expect(reads).toBe(before);
      expect(parentReads).toBe(beforeParents);
      expect(second.children[0].name).toBe("node 0");
      const counted = await knowledgeService.getKnowledgeTree("teacher", true);
      expect(counted.count).toBe(0);
      const beforeCountedAgain = reads;
      const beforeCountedParents = parentReads;
      expect((await knowledgeService.getKnowledgeTree("teacher", true)).count).toBe(0);
      expect(reads).toBe(beforeCountedAgain);
      expect(parentReads).toBe(beforeCountedParents);
      const lightweight = await knowledgeService.getKnowledgeTree("teacher");
      expect(lightweight.count).toBe(0);
      const names = questionDirectoryNames("teacher", [{ knowledgePointIds: ["p0"] }] as never);
      expect(names.knowledge).toEqual({ p0: "node 0" });
      const nameReads = reads;
      questionDirectoryNames("teacher", [{ knowledgePointIds: ["p1"] }] as never);
      expect(reads).toBe(nameReads);
      state.knowledgePoints = [{ ...points[0], name: "renamed" }] as never;
      expect((await knowledgeService.getKnowledgeTree("teacher", false)).children[0].name).toBe("renamed");
    });
  });
});
