import { describe, expect, it } from "vitest";
import type { AppState } from "./types.js";
import { createStateDraft } from "./state-draft.js";

describe("serialized state drafts", () => {
  it("isolates nested writes and preserves untouched collection references", () => {
    const questions = Object.freeze([{ id: "q", stem: "unchanged" }]);
    const original = Object.freeze({ teachers: Object.freeze([]), currentTeacherId: null, questions,
      baskets: Object.freeze([Object.freeze({ id: "b", questionIds: Object.freeze(["q"]) })]) }) as unknown as AppState;
    const draft = createStateDraft(original);
    (draft.state.baskets as { questionIds: string[] }[])[0].questionIds.push("q2");
    draft.state.extra = [{ id: "new" }];
    const after = draft.finish();
    expect(after.questions).toBe(original.questions);
    expect(after.teachers).toBe(original.teachers);
    expect(after.baskets).toEqual([{ id: "b", questionIds: ["q", "q2"] }]);
    expect(original.baskets).toEqual([{ id: "b", questionIds: ["q"] }]);
    expect(after.extra).toEqual([{ id: "new" }]);
  });

  it("supports replacing and deleting collections and ordinary structuredClone", () => {
    const original = { teachers: [], currentTeacherId: null, questions: [{ id: "q" }], baskets: [] } as AppState;
    const draft = createStateDraft(original);
    draft.state.questions = [{ id: "replacement" }];
    delete draft.state.baskets;
    expect(structuredClone(draft.state)).toEqual(draft.finish());
    expect(draft.finish()).not.toHaveProperty("baskets");
    expect(original.questions).toEqual([{ id: "q" }]);
  });
});
