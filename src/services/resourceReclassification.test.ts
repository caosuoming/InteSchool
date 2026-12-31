import { beforeEach, describe, expect, it, vi } from "vitest";
import { resourceReclassificationService } from "./resourceReclassification";
import { rpcCall } from "./api";

vi.mock("./api", () => ({ rpcCall: vi.fn() }));

describe("resource reclassification refresh notification", () => {
  beforeEach(() => vi.clearAllMocks());

  it("notifies list and album views only after a successful assignment", async () => {
    const listener = vi.fn();
    window.addEventListener("inteschool:resources-reclassified", listener);
    vi.mocked(rpcCall).mockResolvedValue({ updated: 1, resources: [] });
    await resourceReclassificationService.assignSubjects([{ resourceType: "material", resourceId: "material-1", subject: "语文" }]);
    expect(listener).toHaveBeenCalledOnce();
    vi.mocked(rpcCall).mockRejectedValue(new Error("failed"));
    await expect(resourceReclassificationService.assignSubjects([{ resourceType: "material", resourceId: "material-1", subject: "语文" }])).rejects.toThrow("failed");
    expect(listener).toHaveBeenCalledOnce();
    window.removeEventListener("inteschool:resources-reclassified", listener);
  });
});
