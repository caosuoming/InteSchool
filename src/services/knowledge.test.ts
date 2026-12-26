import { beforeEach, describe, expect, it, vi } from "vitest";
import { rpcCall } from "./api";
import { knowledgeService } from "./knowledge";

vi.mock("./api", () => ({ rpcCall: vi.fn() }));
vi.mock("@/lib/resource-cache", () => ({ clearResourceCache: vi.fn() }));

describe("knowledge directory defaults", () => {
  beforeEach(() => vi.mocked(rpcCall).mockResolvedValue({ id: "root", children: [] }));

  it.each([
    ["getChapterTree"],
    ["getKnowledgeTree"],
    ["getMethodTree"],
    ["getErrorReasonTree"],
  ] as const)("requests %s without counts by default", async (method) => {
    await knowledgeService[method]("teacher-1");
    expect(rpcCall).toHaveBeenCalledWith("knowledge", method, ["teacher-1", false]);
    await knowledgeService[method]("teacher-1", true);
    expect(rpcCall).toHaveBeenLastCalledWith("knowledge", method, ["teacher-1", true]);
  });
});
