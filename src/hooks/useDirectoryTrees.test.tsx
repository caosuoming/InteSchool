import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { knowledgeService } from "@/services/knowledge";
import { useDirectoryTrees } from "./useDirectoryTrees";
import type { TreeNode } from "@/types";

vi.mock("@/services/knowledge", () => ({
  knowledgeService: {
    getChapterTree: vi.fn(),
    getKnowledgeTree: vi.fn(),
  },
}));

const chapterTree: TreeNode = {
  id: "root",
  name: "章节课",
  type: "chapter",
  count: 0,
  children: [{ id: "chapter-1", name: "第一章", type: "chapter", count: 0, children: [] }],
};

const knowledgeTree: TreeNode = {
  id: "root",
  name: "知识点",
  type: "knowledge",
  count: 0,
  children: [{ id: "point-1", name: "单调性", type: "knowledge", count: 0, children: [] }],
};

describe("useDirectoryTrees", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue(chapterTree);
    vi.mocked(knowledgeService.getKnowledgeTree).mockResolvedValue(knowledgeTree);
  });

  it("loads both directories for the scope without counting questions", async () => {
    const { result } = renderHook(() => useDirectoryTrees("teacher-1"));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.chapterTree).toEqual(chapterTree);
    expect(result.current.knowledgeTree).toEqual(knowledgeTree);
    expect(result.current.failed).toBe(false);
    expect(knowledgeService.getChapterTree).toHaveBeenCalledWith("teacher-1", false);
    expect(knowledgeService.getKnowledgeTree).toHaveBeenCalledWith("teacher-1", false);
  });

  it("reuses the cached directories when the dialog is reopened", async () => {
    const first = renderHook(() => useDirectoryTrees("teacher-1"));
    await waitFor(() => expect(first.result.current.loading).toBe(false));
    first.unmount();

    const second = renderHook(() => useDirectoryTrees("teacher-1"));
    await waitFor(() => expect(second.result.current.chapterTree).toEqual(chapterTree));
    expect(second.result.current.knowledgeTree).toEqual(knowledgeTree);
    expect(knowledgeService.getChapterTree).toHaveBeenCalledTimes(1);
    expect(knowledgeService.getKnowledgeTree).toHaveBeenCalledTimes(1);
  });

  it("reports failures without caching them and refetches after reload", async () => {
    vi.mocked(knowledgeService.getChapterTree).mockRejectedValueOnce(new Error("网络异常"));
    const { result } = renderHook(() => useDirectoryTrees("teacher-1"));

    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.chapterTree).toBeNull();
    expect(result.current.knowledgeTree).toBeNull();
    expect(result.current.loading).toBe(false);

    result.current.reload();
    await waitFor(() => expect(result.current.chapterTree).toEqual(chapterTree));
    expect(result.current.failed).toBe(false);
    expect(knowledgeService.getChapterTree).toHaveBeenCalledTimes(2);
  });

  it("skips loading when disabled or when there is no scope", async () => {
    const disabled = renderHook(() => useDirectoryTrees("teacher-1", false));
    await waitFor(() => expect(disabled.result.current.loading).toBe(false));
    expect(knowledgeService.getChapterTree).not.toHaveBeenCalled();

    const anonymous = renderHook(() => useDirectoryTrees(undefined));
    await waitFor(() => expect(anonymous.result.current.loading).toBe(false));
    expect(anonymous.result.current.chapterTree).toBeNull();
    expect(knowledgeService.getKnowledgeTree).not.toHaveBeenCalled();
  });

  it("reloads the directories for a different scope", async () => {
    const { result, rerender } = renderHook(({ scope }: { scope: string }) => useDirectoryTrees(scope), {
      initialProps: { scope: "teacher-1" },
    });
    await waitFor(() => expect(result.current.chapterTree).toEqual(chapterTree));

    rerender({ scope: "teacher-2" });
    await waitFor(() => expect(knowledgeService.getChapterTree).toHaveBeenCalledWith("teacher-2", false));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(knowledgeService.getChapterTree).toHaveBeenCalledTimes(2);
  });
});
