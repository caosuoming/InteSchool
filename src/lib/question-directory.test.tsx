import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearQuestionDirectoryMemory, loadQuestionDirectory, QUESTION_DIRECTORY_TTL_MS, useQuestionDirectory } from "./question-directory";
import { clearResourceCache } from "./resource-cache";
import { knowledgeService } from "@/services/knowledge";
import type { TreeNode } from "@/types";

vi.mock("@/services/knowledge", () => ({ knowledgeService: { getChapterTree: vi.fn(), getKnowledgeTree: vi.fn(), getMethodTree: vi.fn(), getErrorReasonTree: vi.fn() } }));
const scope = { teacherId: "teacher-1", schoolId: "school-1", subject: "数学" };
const tree: TreeNode = { id: "root", name: "章节", type: "chapter", count: 0, children: [] };
function Directory({ label }: { label: string }) {
  const { tree: value } = useQuestionDirectory(scope, "chapter");
  return <span>{label}:{value?.name || "加载中"}</span>;
}

describe("shared question directories", () => {
  beforeEach(() => { clearResourceCache(); clearQuestionDirectoryMemory(); vi.mocked(knowledgeService.getChapterTree).mockResolvedValue(tree); });
  afterEach(() => vi.clearAllMocks());
  it("deduplicates concurrent requests and reuses the tree after unmounting", async () => {
    const page = render(<><Directory label="题库" /><Directory label="题卡库" /></>);
    expect(await screen.findByText("题库:章节")).toBeInTheDocument();
    expect(await screen.findByText("题卡库:章节")).toBeInTheDocument();
    expect(knowledgeService.getChapterTree).toHaveBeenCalledTimes(1);
    page.unmount();
    render(<Directory label="重新挂载" />);
    expect(screen.getByText("重新挂载:章节")).toBeInTheDocument();
    expect(knowledgeService.getChapterTree).toHaveBeenCalledTimes(1);
    expect(QUESTION_DIRECTORY_TTL_MS).toBe(30 * 60 * 1000);
  });

  it("deduplicates an in-flight request outside React and isolates subjects", async () => {
    let resolve: (value: TreeNode) => void = () => {};
    vi.mocked(knowledgeService.getChapterTree).mockImplementation(() => new Promise((done) => { resolve = done; }));
    const first = loadQuestionDirectory(scope, "chapter");
    const second = loadQuestionDirectory(scope, "chapter");
    resolve(tree);
    expect(await first).toBe(tree);
    expect(await second).toBe(tree);
    expect(knowledgeService.getChapterTree).toHaveBeenCalledTimes(1);
    vi.mocked(knowledgeService.getChapterTree).mockResolvedValue(tree);
    await expect(loadQuestionDirectory({ ...scope, subject: "英语" }, "chapter")).resolves.toBe(tree);
    expect(knowledgeService.getChapterTree).toHaveBeenCalledTimes(2);
  });
});
