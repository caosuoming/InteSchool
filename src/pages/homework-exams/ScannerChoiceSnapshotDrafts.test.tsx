import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ScannerChoiceSnapshotDrafts } from "./ScannerChoiceSnapshotDrafts";
import { scanImageToViewport } from "@/lib/scanner-image";
import { scannerService } from "@/services/scanner";
import type { AnswerSheetScanRegion } from "@/types/scanner";

vi.mock("@/lib/scanner-image", () => ({ scanImageToViewport: vi.fn() }));
vi.mock("@/services/scanner", () => ({ scannerService: { saveGradingDraft: vi.fn() } }));

const image = { width: 400, height: 200, data: new Uint8ClampedArray(400 * 200 * 4).fill(255) };
function mark(x: number, y: number) {
  for (let dy = 2; dy < 18; dy++) for (let dx = 2; dx < 16; dx++) {
    const offset = ((y + dy) * 400 + x + dx) * 4;
    image.data[offset] = image.data[offset + 1] = image.data[offset + 2] = 0;
  }
}
const questions = [
  { id: "q1", number: 1, kind: "choice" as const, fullScore: 5, optionCount: 4 },
  { id: "q5", number: 5, kind: "choice" as const, fullScore: 5, optionCount: 4 },
];
const regions: AnswerSheetScanRegion[] = [
  { id: "q1", questionId: "q1", type: "choice", page: 0, x: 0, y: 0, width: 0.4, height: 0.2, optionCount: 4, direction: "horizontal" },
  ...(["A", "B", "C", "D"] as const).map((option, index): AnswerSheetScanRegion => ({
    id: `q5-${option}`, questionId: "q5", type: "choice", page: 0, option, optionCount: 4,
    x: (index % 2 ? 200 : 20) / 400, y: (index > 1 ? 140 : 60) / 200, width: 32 / 400, height: 32 / 200,
  })),
];

describe("快照选择题自动草稿", () => {
  beforeEach(() => {
    image.data.fill(255);
    for (let y = 17; y < 29; y++) for (let x = 53; x < 67; x++) {
      const offset = (y * 400 + x) * 4;
      image.data[offset] = image.data[offset + 1] = image.data[offset + 2] = 0;
    }
    mark(213, 151);
    mark(27, 151);
    vi.mocked(scanImageToViewport).mockReturnValue(image);
  });

  it("自动显示 B / CD 候选，只有人工采用才回填且不自动保存", async () => {
    const user = userEvent.setup();
    const onAdopt = vi.fn();
    render(<ScannerChoiceSnapshotDrafts fileId="file-1" questions={questions} regions={regions} onAdopt={onAdopt} />);
    fireEvent.load(screen.getByAltText("用于核对选择题填涂的扫描原图"));
    expect(await screen.findByTestId("choice-draft-1")).toHaveTextContent("候选 B");
    expect(screen.getByTestId("choice-draft-5")).toHaveTextContent("候选 CD");
    expect(onAdopt).not.toHaveBeenCalled();
    expect(scannerService.saveGradingDraft).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "第 5 题人工核对后采用" }));
    expect(onAdopt).toHaveBeenCalledWith("q5", "CD");
    expect(scannerService.saveGradingDraft).not.toHaveBeenCalled();
  });

  it("图像不可读或快照不完整时不生成答案", async () => {
    vi.mocked(scanImageToViewport).mockImplementation(() => { throw new Error("图像无法分析"); });
    render(<ScannerChoiceSnapshotDrafts fileId="file-1" questions={questions} regions={regions} onAdopt={vi.fn()} />);
    fireEvent.load(screen.getByAltText("用于核对选择题填涂的扫描原图"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("图像无法分析"));
    expect(screen.queryByText(/候选/)).not.toBeInTheDocument();
  });
});
