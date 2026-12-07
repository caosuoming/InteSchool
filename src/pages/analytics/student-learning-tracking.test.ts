import { describe, expect, it } from "vitest";
import type { Chapter, KnowledgePoint, Question, HomeworkKnowledgeRecord } from "@/types";
import type { StudentAnswerDetail } from "@/services/analytics";
import { buildTrackingEvents, buildTrackingNetwork, trackingSeries, trackingStats } from "./student-learning-tracking";

const chapter = { id: "c", name: "章节", parentId: null } as Chapter;
const root = { id: "root", name: "集合", parentId: null, prerequisites: [{ type: "knowledge", id: "pre" }] } as KnowledgePoint;
const child = { id: "child", name: "子节点", parentId: "root" } as KnowledgePoint;
const pre = { id: "pre", name: "前置", parentId: null } as KnowledgePoint;
const peer = { id: "peer", name: "相关", parentId: null } as KnowledgePoint;
const center = { view: "knowledge" as const, id: "root", name: "集合" };
const points = [root, child, pre, peer];
const q = { id: "q", chapterIds: ["c"], knowledgePointIds: ["root", "child", "peer"] } as Question;
const answer = (score: string, day: string) => ({
  question: q, record: { score, answeredAt: day + "T12:00:00" },
}) as StudentAnswerDetail;

describe("learning tracking", () => {
  it("uses subtree questions and explicit prerequisite links without inventing nodes", () => {
    const nodes = buildTrackingNetwork(center, [chapter], points, [q]);
    expect(nodes[0]).toEqual({ view: "knowledge", id: "pre", name: "前置", prerequisite: true, shared: 0 });
    expect(nodes).toEqual(expect.arrayContaining([
      { view: "knowledge", id: "pre", name: "前置", prerequisite: true, shared: 0 },
      expect.objectContaining({ id: "peer", shared: 1, prerequisite: false }),
      expect.objectContaining({ id: "c", shared: 1, prerequisite: false }),
    ]));
    expect(nodes).toHaveLength(3);
  });
  it("counts each attempt once per subtree and excludes pending from accuracy", () => {
    const events = buildTrackingEvents([center], [chapter], points, [
      answer("wrong", "2026-12-01"), answer("correct", "2026-12-02"), answer("done", "2026-12-02"),
    ], [{ knowledgePointId: "child", status: "correct", updatedAt: "2026-12-03T12:00:00" } as HomeworkKnowledgeRecord]);
    const records = events.get("knowledge:root")!;
    expect(trackingStats(records, "2026-12-01")).toEqual({ total: 1, correct: 0, pending: 0, rate: 0 });
    expect(trackingStats(records, "2026-12-02")).toEqual({ total: 2, correct: 1, pending: 1, rate: .5 });
    expect(trackingSeries(records, ["2026-12-01", "2026-12-03"]).map((stat) => stat.rate)).toEqual([0, 2 / 3]);
  });
  it("respects range and distinguishes missing scores from zero accuracy", () => {
    const events = buildTrackingEvents([center], [chapter], points, [answer("wrong", "2026-12-01")], [], { start: "2026-12-02T00:00:00" });
    expect(trackingStats(events.get("knowledge:root")!, "2026-12-03").rate).toBeNull();
  });
});
