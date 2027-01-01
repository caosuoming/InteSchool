import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AnswerSheetComposer } from "./AnswerSheetComposer";

const yantiSchoolCodeMock = vi.hoisted(() => vi.fn<() => string | undefined>(() => "01"));
vi.mock("@/hooks/useYantiSchoolCode", () => ({ useYantiSchoolCode: yantiSchoolCodeMock }));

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
  it("v4 历史选项保持旧宽度回退、对齐与编号设置，不进入 v5 探针布局", () => {
    const widths = [135, 40, 30, 40];
    const measurement = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return { width: this.dataset.testid === "choice-option-layout" ? 150
        : this.dataset.testid === "choice-option" ? widths[Number(this.dataset.optionLayoutIndex)] : 0, height: 0 } as DOMRect;
    });
    try {
      const { container } = renderComposer({
        locked: true,
        sourceLayoutMode: "grouped",
        snapshot: {
          title: "v4 编号与选项历史",
          sourceLayoutMode: "grouped",
          settings: { paperSize: "A4", a4Columns: 1, mode: "with-questions", studentNumberDigits: 8, studentNumberMode: "studentNo", choiceLayout: "inline" },
          questions: [{ id: "old-choice", type: "single", stem: "旧题干", options: ["很长甲", "乙", "丙", "丁"] }],
          layout: { version: 1, templateVersion: 4, flowKeys: ["group-heading-0", "question-old-choice"], columnKeys: [["group-heading-0", "question-old-choice"]], sheetColumnCounts: [1] },
        },
      });
      const rows = screen.getAllByTestId("choice-option-row");
      expect(rows.map((row) => Array.from(row.querySelectorAll("[data-testid='choice-option']"), (item) => item.getAttribute("data-option-layout-index"))))
        .toEqual([["0"], ["1", "2"], ["3"]]);
      expect(screen.getByTestId("choice-option-layout").parentElement).toHaveClass("grid");
      expect(container.querySelector(".answer-sheet-choice-option-probe")).toBeNull();
      expect(container.querySelector("[data-answer-sheet-template-version='4']")).toBeInTheDocument();
      expect(container.querySelector("[data-testid='answer-sheet-student-number-column']")).toHaveTextContent("学号");
      expect(container.querySelector("[data-testid='answer-sheet-student-number-column']")).not.toHaveTextContent("YT01");
    } finally {
      measurement.mockRestore();
    }
  });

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

  it("锁定预览使用快照题目、设置和真实分栏，不随当前文档重排", () => {
    const snapshot = {
      title: "当时标题",
      settings: { paperSize: "A3" as const, mode: "blank" as const, studentNumberDigits: 8, choiceLayout: "concentrated" as const, widePaperColumns: 2 as const },
      questions: [
        { id: "old-1", type: "essay" as const, stem: "旧第一题", score: 15 },
        { id: "old-2", type: "essay" as const, stem: "旧第二题", score: 15 },
      ],
      layout: { version: 1 as const, flowKeys: ["group-heading-0", "question-old-1", "question-old-2", "footer"], columnKeys: [["group-heading-0", "question-old-1"], ["question-old-2", "footer"]] },
    };
    const { container } = renderComposer({
      locked: true,
      snapshot,
      title: "新标题",
      answerSheetRevisionId: "new-revision",
      initialSettings: { paperSize: "A4", a4Columns: 1, mode: "with-questions" },
      questions: [{ id: "new-question", type: "essay", stem: "不应出现", score: 1 }],
    });
    const columns = container.querySelectorAll(".answer-sheet-preview-column");
    expect(columns).toHaveLength(2);
    expect(columns[0].querySelector("[data-question-id='old-1']")).toBeInTheDocument();
    expect(columns[1].querySelector("[data-question-id='old-2']")).toBeInTheDocument();
    expect(container.querySelector("[data-question-id='new-question']")).toBeNull();
    expect(container.querySelector("[data-paper-size='A3']")).toBeInTheDocument();
    expect(screen.getAllByText("当时标题").length).toBeGreaterThan(0);
    expect(screen.getAllByTestId("essay-full-score")[0]).toHaveTextContent("（本题满分15分）");
  });

  it("旧快照没有新分栏数据时保留原题目且不冒充新定位打印版", () => {
    const { container } = renderComposer({
      locked: true,
      snapshot: { title: "历史考试", questions: [{ id: "legacy", type: "essay", stem: "历史题干", score: 15 }] },
      questions: [{ id: "new", type: "essay", stem: "新题干" }],
    });
    expect(container.querySelector("[data-question-id='legacy']")).toBeInTheDocument();
    expect(container.querySelector("[data-question-id='new']")).toBeNull();
    expect(container.querySelectorAll("[data-answer-sheet-fiducial]")).toHaveLength(0);
    expect(container.querySelectorAll("[data-testid='essay-full-score']")).toHaveLength(0);
  });

  it("保持 #1853 旧快照的模板几何、灰点和满分排版不被新版重排", () => {
    const { container } = renderComposer({
      locked: true,
      snapshot: {
        title: "#1853 历史快照",
        settings: { paperSize: "A4", a4Columns: 1, mode: "with-questions", studentNumberDigits: 8, choiceLayout: "concentrated" },
        questions: [{ id: "legacy", type: "essay", stem: "历史题干", score: 15 }],
        layout: {
          version: 1, flowKeys: ["group-heading-0", "question-legacy", "footer"],
          columnKeys: [["group-heading-0", "question-legacy", "footer"]], sheetColumnCounts: [1],
        },
      },
    });
    const paper = container.querySelector<HTMLElement>(".answer-sheet-paper")!;
    expect(paper).toHaveAttribute("data-answer-sheet-template-version", "2");
    expect(paper.style.padding).toBe("15mm");
    expect(container.querySelector(".answer-sheet-preview-column")).toHaveStyle({ width: "194mm" });
    expect(container.querySelector("[data-answer-sheet-flow-item='footer']")).toHaveTextContent("答题结束后请检查学号与作答内容");
    expect(container.querySelector("[data-legacy-template='2'] [data-answer-sheet-calibration='light']")).toHaveStyle({ left: "2mm", top: "3mm" });
    const score = screen.getByTestId("essay-full-score");
    expect(score.parentElement).toHaveClass("answer-sheet-question-number");
    expect(container.querySelector("[data-testid='essay-question-stem'] .answer-sheet-question-stem")).not.toContainElement(score);
  });

  it("新模板冻结快照使用 v3 几何且无末尾提示", () => {
    const { container } = renderComposer({
      locked: true,
      snapshot: {
        title: "v3 冻结快照",
        settings: { paperSize: "A4", a4Columns: 1, mode: "with-questions", studentNumberDigits: 8, choiceLayout: "concentrated" },
        questions: [{ id: "current", type: "essay", stem: "证明", score: 15 }],
        layout: {
          version: 1, templateVersion: 3, flowKeys: ["group-heading-0", "question-current"],
          columnKeys: [["group-heading-0", "question-current"]], sheetColumnCounts: [1],
        },
      },
    });
    expect(container.querySelector(".answer-sheet-paper")).toHaveAttribute("data-answer-sheet-template-version", "3");
    expect(container.querySelector(".answer-sheet-preview-column")).toHaveStyle({ width: "180mm" });
    expect(container.querySelector("[data-answer-sheet-flow-item='footer']")).not.toBeInTheDocument();
    expect(container.querySelector("[data-legacy-template]")).not.toBeInTheDocument();
    const score = screen.getByTestId("essay-full-score");
    expect(container.querySelector("[data-testid='essay-question-stem'] .answer-sheet-question-stem")).toContainElement(score);
  });

  it("v3 冻结选择题和图片仍按旧几何回放，不套用 v4 对齐与裁剪", () => {
    const { container } = renderComposer({
      locked: true,
      sourceLayoutMode: "grouped",
      snapshot: {
        title: "v3 选项与图片冻结",
        sourceLayoutMode: "grouped",
        settings: { paperSize: "A4", a4Columns: 1, mode: "with-questions", studentNumberDigits: 8, choiceLayout: "inline" },
        questions: [
          { id: "old-choice", type: "single", stem: '旧题干<img src="/old-stem.png" alt="旧题干图">', options: ["甲", "乙"] },
          { id: "old-essay", type: "essay", stem: '<p>旧解答</p><img src="/old-essay.png" alt="旧解答图">', score: 10 },
        ],
        layout: {
          version: 1, templateVersion: 3,
          flowKeys: ["group-heading-0", "question-old-choice", "group-heading-1", "question-old-essay"],
          columnKeys: [["group-heading-0", "question-old-choice", "group-heading-1", "question-old-essay"]], sheetColumnCounts: [1],
        },
      },
    });
    expect(screen.getByTestId("choice-option-layout").parentElement).toHaveClass("pl-7");
    expect(screen.getByTestId("choice-option-layout").parentElement).not.toHaveClass("grid");
    expect(screen.getByTestId("answer-box")).toHaveStyle({ overflow: "visible" });
    expect(screen.getByAltText("旧解答图").closest("[data-answer-sheet-content-frame]")).toBeNull();
    expect(container.querySelector(".answer-sheet-paper")).toHaveAttribute("data-answer-sheet-template-version", "3");
    expect(container.querySelectorAll("[data-answer-sheet-fiducial]")).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "第2题评分框" })).not.toBeInTheDocument();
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
