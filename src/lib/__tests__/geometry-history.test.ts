import { describe, expect, it } from "vitest";
import {
  commitHistory,
  commitHistoryFrom,
  createHistory,
  redoHistory,
  resetHistory,
  undoHistory,
} from "@/lib/geometry-history";
import { activeTeacherAffiliation, isMathSubjectTeacher } from "@/lib/math-subject";
import type { Teacher } from "@/types";

describe("geometry history", () => {
  it("commits, undoes and redoes states", () => {
    let state = createHistory(1);
    state = commitHistory(state, 2);
    state = commitHistory(state, 3);
    expect(state.present).toBe(3);
    expect(state.past).toEqual([1, 2]);
    state = undoHistory(state);
    expect(state.present).toBe(2);
    expect(state.future).toEqual([3]);
    state = redoHistory(state);
    expect(state.present).toBe(3);
    expect(undoHistory(createHistory(1)).present).toBe(1);
    expect(redoHistory(createHistory(1)).present).toBe(1);
    expect(commitHistory(state, state.present)).toBe(state);
  });

  it("replaces the top of the past stack after a drag", () => {
    let state = createHistory("a");
    state = commitHistory(state, "b");
    state = commitHistory(state, "c");
    const replaced = commitHistoryFrom(state, "d", "c");
    expect(replaced.present).toBe("c");
    expect(replaced.past).toEqual(["a", "b", "d"]);
    expect(replaced.future).toEqual([]);
    expect(commitHistoryFrom(state, "x", "c").past.at(-1)).toBe("x");
  });

  it("caps the undo history length and resets", () => {
    let state = createHistory(0);
    for (let index = 1; index <= 100; index += 1) state = commitHistory(state, index);
    expect(state.past).toHaveLength(80);
    expect(state.past[0]).toBe(20);
    const reset = resetHistory("fresh");
    expect(reset).toEqual({ past: [], present: "fresh", future: [] });
  });
});

describe("math subject helper", () => {
  const affiliation = (overrides: Record<string, unknown> = {}) => ({
    id: "a1", teacherId: "t1", schoolId: "s1", schoolName: "学校", subject: "数学",
    status: "active", role: "teacher", roles: ["teacher"],
    subjectGroupIds: [], prepGroupIds: [], isCurrent: true, joinedAt: "2026-01-01",
    ...overrides,
  });

  it("determines the active affiliation by id before isCurrent", () => {
    const first = affiliation({ id: "a1", subject: "物理", isCurrent: true });
    const second = affiliation({ id: "a2", subject: "数学", isCurrent: false });
    const teacher = {
      id: "t1", subject: "数学", currentAffiliationId: "a2", affiliations: [first, second],
    } as unknown as Teacher;
    expect(activeTeacherAffiliation(teacher)?.id).toBe("a2");
    expect(isMathSubjectTeacher(teacher)).toBe(true);
  });

  it("returns false without an active math affiliation", () => {
    const teacher = {
      id: "t1", subject: "数学", currentAffiliationId: "missing", affiliations: [],
    } as unknown as Teacher;
    expect(activeTeacherAffiliation(teacher)).toBeNull();
    expect(isMathSubjectTeacher(teacher)).toBe(false);
    expect(isMathSubjectTeacher(null)).toBe(false);
  });

  it("trims subject whitespace", () => {
    const teacher = {
      id: "t1", subject: "数学", currentAffiliationId: "a1",
      affiliations: [affiliation({ subject: " 数学 " })],
    } as unknown as Teacher;
    expect(isMathSubjectTeacher(teacher)).toBe(true);
  });
});
