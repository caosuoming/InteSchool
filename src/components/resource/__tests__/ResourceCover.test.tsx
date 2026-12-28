import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResourceCover } from "../ResourceCover";
import { clearAnswerSheetCoverCache } from "@/lib/answer-sheet-cover-cache";
import { lectureService } from "@/services/lecture";

vi.mock("@/services/lecture", () => ({ lectureService: { getLecture: vi.fn(), getAnswerSheetSnapshot: vi.fn() } }));
vi.mock("@/services/examPaper", () => ({ examPaperService: { getPaper: vi.fn(), getAnswerSheetSnapshot: vi.fn() } }));
vi.mock("@/services/question", () => ({ questionService: { getQuestionsByIds: vi.fn(), getQuestion: vi.fn() } }));
import { buildWebpageCoverDocument, buildDynamicWebpageCoverDocument, readWebpageCoverSnapshot } from "@/lib/webpage-cover";

describe("resource covers", () => {
  afterEach(() => clearAnswerSheetCoverCache());

  it("never starts answer-sheet rendering when a stored cover URL exists", async () => {
    render(<ResourceCover title="已发布答题卡" type="answerSheet" coverUrl="/api/files/cover"
      answerSheet={{ type: "lecture", id: "lecture-1" }} onSave={vi.fn()} />);
    expect(screen.getByRole("img", { name: "已发布答题卡的封面" })).toHaveAttribute("src", "/api/files/cover");
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(lectureService.getLecture).not.toHaveBeenCalled();
  });
  it("uses a custom cover and allows restoring the default", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<ResourceCover title="教学图片" type="image" fileUrl="/api/files/original" coverUrl="/api/files/cover" onSave={onSave} />);
    expect(screen.getByRole("img", { name: "教学图片的封面" })).toHaveAttribute("src", "/api/files/cover");
    fireEvent.click(screen.getByRole("button", { name: "恢复默认" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(undefined));
  });

  it("uploads a selected image as a replacement", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const { container } = render(<ResourceCover title="网页" type="webpage" onSave={onSave} />);
    const image = new File(["image"], "cover.png", { type: "image/png" });
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [image] } });
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(image));
  });

  it("keeps static webpage content while excluding active markup", () => {
    const result = buildWebpageCoverDocument('<style>h1{color:red}</style><h1 onclick="alert(1)">标题</h1><script>alert(1)</script><iframe src="https://example.org"></iframe><meta http-equiv="refresh" content="0;url=https://example.org"><img src="https://example.org/image.png">');
    expect(result).toContain("标题");
    expect(result).toContain("h1{color:red}");
    expect(result).not.toContain("alert(1)");
    expect(result).not.toContain("https://example.org");
    expect(result).toContain("default-src 'none'");
  });

  it("restricts dynamic initialization to inline scripts and validates snapshot messages", () => {
    const result = buildDynamicWebpageCoverDocument('<script src="https://example.org/evil.js"></script><script>document.body.textContent="Ready"</script><iframe src="https://example.org"></iframe>');
    expect(result).toContain("document.body.textContent");
    expect(result).toContain("script-src 'unsafe-inline'");
    expect(result).toContain("default-src 'none'");
    expect(result).not.toContain("https://example.org");
    expect(readWebpageCoverSnapshot({ kind: "inteschool-webpage-cover", markup: "<b>Ready</b>" })).toBe("<b>Ready</b>");
    expect(readWebpageCoverSnapshot({ kind: "unknown", markup: "<b>Ready</b>" })).toBeUndefined();
  });

});
