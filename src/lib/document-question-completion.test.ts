import { describe, expect, it } from "vitest";
import { nextExcludedPendingQuestionIds } from "./document-question-completion";

describe("nextExcludedPendingQuestionIds", () => {
  it("keeps only selected questions pending for done mode", () => {
    expect(nextExcludedPendingQuestionIds(undefined, ["q-1", "q-2", "q-3"], ["q-2"], "done"))
      .toEqual(["q-1", "q-3"]);
  });

  it("restores selected questions to pending in pending mode", () => {
    expect(nextExcludedPendingQuestionIds(["q-1"], ["q-1", "q-2"], ["q-1", "q-2"], "pending"))
      .toEqual([]);
  });

  it("excludes only selected questions without dropping existing exclusions for undone mode", () => {
    expect(nextExcludedPendingQuestionIds(["q-1"], ["q-1", "q-2", "q-3"], ["q-2"], "undone"))
      .toEqual(["q-1", "q-2"]);
  });
});
