import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AnswerSheetComposer } from "./AnswerSheetComposer";

const downloadPdfMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("@/lib/answer-sheet-export", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/answer-sheet-export")>()),
  downloadAnswerSheetPdf: downloadPdfMock,
}));

const questions = [
  { id: "q1", type: "single" as const, stem: "1+1 等于？", options: ["1", "2", "3", "4"], score: 5 },
  { id: "q2", type: "short" as const, stem: "填写结果", score: 5 },
];

function renderComposer(props: Partial<React.ComponentProps<typeof AnswerSheetComposer>> = {}) {
  return render(
    <AnswerSheetComposer
      title="高一数学期中考试"
      resourceType="exam-paper"
      resourceId="paper-1"
      resourceLabel="试卷"
      questions={questions}
      onBack={vi.fn()}
      {...props}
    />,
  );
}

describe("AnswerSheetComposer 版面锁定", () => {
  it("下载或扫描后禁用版面编辑并说明原因", () => {
    renderComposer({ locked: true, lockedReason: "答题卡已下载，不能调整答题卡版面；请先撤销下载。" });
    expect(screen.getByRole("button", { name: "编辑答题卡" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("答题卡已下载，不能调整答题卡版面");
    expect(screen.getByText(/已打印或已扫描的答题卡仍按下载时的版面识别/)).toBeInTheDocument();
    // 锁定时不再提供编辑面板。
    expect(screen.queryByLabelText("显题干答题区布局")).not.toBeInTheDocument();
  });

  it("锁定期间修改设置不会回调保存", () => {
    const onSettingsChange = vi.fn();
    const { container } = renderComposer({ locked: true, onSettingsChange });
    // 预览模式下没有任何可编辑控件，容器内也不存在可编辑区域。
    expect(container.querySelectorAll('[data-answer-sheet-editable="true"]')).toHaveLength(0);
    expect(onSettingsChange).not.toHaveBeenCalled();
  });

  it("提供撤销下载与撤销扫描入口", async () => {
    const onRevokeDownload = vi.fn().mockResolvedValue(undefined);
    const onRevokeScan = vi.fn().mockResolvedValue(undefined);
    renderComposer({ locked: true, onRevokeDownload, onRevokeScan });
    fireEvent.click(screen.getByRole("button", { name: "撤销下载" }));
    await waitFor(() => expect(onRevokeDownload).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole("button", { name: "撤销扫描" }));
    await waitFor(() => expect(onRevokeScan).toHaveBeenCalledOnce());
  });

  it("未锁定时保持原有编辑能力", () => {
    const onSettingsChange = vi.fn();
    renderComposer({ onSettingsChange });
    expect(screen.getByRole("button", { name: "预览答题卡" })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("显题干"));
    expect(onSettingsChange).toHaveBeenCalled();
  });

  it("锁定时仍可下载与打印同一版面", async () => {
    const onExport = vi.fn().mockResolvedValue(undefined);
    renderComposer({ locked: true, initialViewMode: "preview", onExport });
    fireEvent.click(screen.getByRole("button", { name: "下载答题卡" }));
    await waitFor(() => expect(onExport).toHaveBeenCalledOnce());
    expect(downloadPdfMock).toHaveBeenCalled();
  });

  it("锁定时不提供答题卡作废入口", () => {
    renderComposer({ locked: true, exported: true, onInvalidate: vi.fn() });
    expect(screen.queryByRole("button", { name: "答题卡作废" })).not.toBeInTheDocument();
  });
});
