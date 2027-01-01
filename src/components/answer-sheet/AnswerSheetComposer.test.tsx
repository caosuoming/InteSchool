import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AnswerSheetComposer } from "./AnswerSheetComposer";
import { measureNaturalChoiceOptionWidth } from "@/lib/answer-sheet-choice-option-measure";

const yantiSchoolCodeMock = vi.hoisted(() => vi.fn<() => string | undefined>(() => undefined));
vi.mock("@/hooks/useYantiSchoolCode", () => ({ useYantiSchoolCode: yantiSchoolCodeMock }));

const downloadPdfMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("@/lib/answer-sheet-export", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/answer-sheet-export")>()),
  downloadAnswerSheetPdf: downloadPdfMock,
}));

const questions = [
  { id: "q1", type: "single" as const, stem: "1+1 等于？", options: ["1", "2", "3", "4"], score: 5 },
  { id: "q2", type: "multiple" as const, stem: "选择偶数", options: ["1", "2", "3", "4"], score: 5 },
  { id: "q3", type: "short" as const, stem: "填写结果", score: 5 },
];

function renderComposer(props: Partial<React.ComponentProps<typeof AnswerSheetComposer>> = {}) {
  return render(
    <AnswerSheetComposer
      title="高一数学期中考试"
      description="高一 · 2026-2027学年 · 90分钟"
      resourceType="exam-paper"
      resourceId="paper-1"
      resourceLabel="试卷"
      totalScore={100}
      questions={questions}
      onBack={vi.fn()}
      {...props}
    />,
  );
}

describe("AnswerSheetComposer", () => {
  beforeEach(() => {
    yantiSchoolCodeMock.mockReset().mockReturnValue(undefined);
  });

  it.each([undefined, "01"])("uses school yanti number only when a code is available: %s", async (code) => {
    yantiSchoolCodeMock.mockReturnValue(code);
    const onSettingsChange = vi.fn();
    renderComposer({ onSettingsChange });
    expect(screen.getByLabelText("考生编号")).toHaveValue(code ? "yantiSchool" : "studentNo");
    await waitFor(() => {
      if (code) expect(onSettingsChange).toHaveBeenCalledWith(expect.objectContaining({
        studentNumberMode: "yantiSchool", yantiSchoolCode: code,
      }));
      else expect(onSettingsChange).not.toHaveBeenCalled();
    });
  });

  it.each(["studentNo", "yantiJoint"] as const)("preserves explicit %s numbering after the school code loads", async (mode) => {
    yantiSchoolCodeMock.mockReturnValue("01");
    const onSettingsChange = vi.fn();
    renderComposer({ initialSettings: { studentNumberMode: mode }, onSettingsChange });
    expect(screen.getByLabelText("考生编号")).toHaveValue(mode);
    await waitFor(() => expect(onSettingsChange).not.toHaveBeenCalled());
  });

  it("measures rich choice content off-grid and removes every temporary probe", () => {
    const root = document.createElement("div");
    const option = document.createElement("div");
    option.innerHTML = '<span>[A]</span><div class="answer-sheet-question-content"><div class="question-rich-content"><p>长选项</p><span class="answer-sheet-inline-image" style="max-width: 45%"><img alt="选项图片"></span></div></div>';
    const sourceImage = option.querySelector("img")!;
    Object.defineProperties(sourceImage, { naturalWidth: { value: 640 }, naturalHeight: { value: 320 } });
    root.append(option);
    document.body.append(root);
    try {
      const measurement = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) {
        return this.classList.contains("answer-sheet-choice-option-probe") ? 360 : 50;
      });
      expect(measureNaturalChoiceOptionWidth(root, option)).toBe(360);
      expect(root.querySelector(".answer-sheet-choice-option-probe")).toBeNull();
      expect(root.children).toHaveLength(1);
      expect(option.querySelector<HTMLElement>(".answer-sheet-inline-image")?.style.maxWidth).toBe("45%");
      const cloneNode = HTMLElement.prototype.cloneNode;
      let clonedImage: HTMLImageElement | undefined;
      vi.spyOn(HTMLElement.prototype, "cloneNode").mockImplementation(function (this: HTMLElement, deep?: boolean) {
        const clone = cloneNode.call(this, deep) as HTMLElement;
        if (this === option) clonedImage = clone.querySelector("img") ?? undefined;
        return clone;
      });
      expect(measureNaturalChoiceOptionWidth(root, option)).toBe(360);
      expect(clonedImage).toMatchObject({ width: 640, height: 320 });
      expect(measureNaturalChoiceOptionWidth(root)).toBe(0);
      measurement.mockRestore();
    } finally {
      root.remove();
    }
  });

  it("splits only AB when its content wraps and keeps CD together", () => {
    const widths = [135, 40, 30, 40];
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return {
        width: this.dataset.testid === "choice-option-layout" ? 150
          : this.dataset.optionLayoutIndex !== undefined ? widths[Number(this.dataset.optionLayoutIndex)] : 0,
        height: 0,
      } as DOMRect;
    });
    renderComposer({ initialSettings: { mode: "with-questions" }, questions: [questions[0]] });
    expect(screen.getAllByTestId("choice-option-row").map((row) => row.children.length)).toEqual([1, 1, 2]);
    expect(screen.getAllByTestId("choice-option").map((option) => option.dataset.optionLayoutIndex)).toEqual(["0", "1", "2", "3"]);
  });

  it("records a successful PDF export and exposes explicit invalidation", async () => {
    const onExport = vi.fn().mockResolvedValue(undefined);
    const onInvalidate = vi.fn().mockResolvedValue(undefined);
    renderComposer({ initialViewMode: "preview", exported: true, onExport, onInvalidate });
    fireEvent.click(screen.getByRole("button", { name: "下载答题卡" }));
    await waitFor(() => expect(onExport).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole("button", { name: "答题卡作废" }));
    expect(onInvalidate).toHaveBeenCalledOnce();
  });

  it.each(["inline", "concentrated"] as const)("%s 布局固化姓名区与题干内逐选项位置", (choiceLayout) => {
    const { container } = renderComposer({ initialSettings: { mode: "with-questions", choiceLayout } });
    expect(screen.getByLabelText("姓名签名填写区")).toHaveAttribute("data-answer-sheet-name-region");
    for (const question of questions.slice(0, 2)) {
      const options = container.querySelectorAll(`[data-question-id="${question.id}"] .answer-sheet-choice-option [data-answer-sheet-choice-option]`);
      expect(options).toHaveLength(4);
      expect(Array.from(options).map((option) => option.textContent?.trim())).toEqual(
        choiceLayout === "inline" ? ["[A]", "[B]", "[C]", "[D]"] : ["A.", "B.", "C.", "D."],
      );
      expect(Array.from(options).map((option) => option.getAttribute("data-option-count"))).toEqual(["4", "4", "4", "4"]);
    }
  });

  it("prints four fiducials per page and distinguishes QR and ordinary pages", async () => {
    const { container } = renderComposer({
      initialViewMode: "preview",
      locked: true,
      snapshot: {
        title: "双页答题卡",
        questions: [{ id: "essay", type: "essay", stem: "证明", score: 15 }],
        settings: { paperSize: "A4", a4Columns: 1, mode: "with-questions", studentNumberDigits: 8, choiceLayout: "concentrated" },
        layout: { version: 1, flowKeys: ["group-heading-0", "question-essay", "footer"], columnKeys: [["group-heading-0", "question-essay"], ["footer"]], sheetColumnCounts: [1, 1] },
      },
    });
    const pages = Array.from(container.querySelectorAll<HTMLElement>(".answer-sheet-paper[data-paper-view='preview']"));
    expect(pages).toHaveLength(2);
    for (const page of pages) {
      expect(page.querySelectorAll("[data-answer-sheet-fiducial]")).toHaveLength(4);
      expect(page.querySelectorAll("[data-corner='top-left'], [data-corner='top-right'], [data-corner='bottom-left'], [data-corner='bottom-right']")).toHaveLength(4);
    }
    expect(pages[0].querySelector("[data-fiducial-variant='qr']")).not.toBeNull();
    expect(pages[0].querySelectorAll(".answer-sheet-fiducial-corner")).toHaveLength(4);
    expect(pages[1].querySelector("[data-fiducial-variant='plain']")).not.toBeNull();
    expect(pages[1].querySelectorAll(".answer-sheet-fiducial-block")).toHaveLength(4);
  });

  it.each(["inline", "concentrated"] as const)("%s 选择题选项与题干共用题号后的起始列", (choiceLayout) => {
    renderComposer({
      questions: [{ id: "align-choice", label: "10", type: "single", stem: "题干从这里开始", options: ["甲", "乙", "丙", "丁"] }],
      initialSettings: { mode: "with-questions", choiceLayout },
    });
    const stem = screen.getByTestId("choice-question-stem");
    const layout = screen.getByTestId("choice-option-layout");
    const spacer = layout.previousElementSibling;
    expect(spacer).toHaveTextContent("10.");
    expect(spacer).toHaveAttribute("aria-hidden", "true");
    expect(layout.parentElement).toHaveClass("grid", "grid-cols-[max-content_minmax(0,1fr)]");
    expect(stem.querySelector(".answer-sheet-question-number")).toHaveTextContent(/^10\.$/);
    expect(layout.parentElement).not.toHaveClass("pl-7");
    expect(spacer).toHaveClass("answer-sheet-option-number-spacer", "font-mono", "font-semibold");
  });

  it("题干、选项和解答题图片均归属于可约束的内容框", () => {
    renderComposer({
      questions: [{
        id: "contained", type: "single", stem: '<p>题干<img src="/stem.png" alt="题干图"></p>',
        options: ['<p>很长选项内容</p><img src="/option.png" alt="选项图">', "乙"],
      }, { id: "contained-essay", type: "essay", stem: '<p>解答</p><img src="/essay.png" alt="解答图">' }],
      initialSettings: { mode: "with-questions" },
    });
    for (const alt of ["题干图", "选项图"]) {
      expect(screen.getByAltText(alt).closest("[data-answer-sheet-content-frame]")).toHaveClass("answer-sheet-question-content");
    }
    expect(screen.getByAltText("解答图").closest("[data-answer-sheet-content-frame]")).toHaveClass("answer-sheet-answer-box");
    expect(screen.getByTestId("answer-box")).toHaveStyle({ overflow: "hidden" });
  });

  it("omits option fiducials and keeps two mid-page calibration dots clear of content", () => {
    const { container } = renderComposer({ initialSettings: { mode: "blank" } });
    for (const question of questions.slice(0, 2)) {
      const option = container.querySelector(`[data-question-id='${question.id}'] [data-answer-sheet-choice-option]`);
      expect(option).toHaveAttribute("data-option-index", "0");
      expect(option?.querySelectorAll("[data-answer-sheet-option-fiducial]")).toHaveLength(0);
    }
    expect(container.querySelectorAll("[data-answer-sheet-option-fiducial]")).toHaveLength(0);
    expect(container.querySelectorAll("[data-answer-sheet-calibration]")).toHaveLength(2);
    for (const dot of container.querySelectorAll<HTMLElement>("[data-answer-sheet-calibration]")) {
      expect(dot.style.top).toContain("50%");
      expect(dot.style.left === "6mm" || dot.style.right === "6mm").toBe(true);
    }
    const paper = container.querySelector<HTMLElement>(".answer-sheet-paper")!;
    expect(paper.style.padding).toBe("20mm 15mm");
    expect(paper).toHaveAttribute("data-answer-sheet-template-version", "5");
  });

  it.each(["blank", "with-questions"] as const)("prints the full score after every essay number in %s mode", (mode) => {
    const { container } = renderComposer({
      initialSettings: { mode },
      questions: [{ id: "essay", type: "essay", stem: "证明", score: 15 }],
    });
    expect(screen.getAllByTestId("essay-full-score")).toHaveLength(1);
    expect(screen.getByTestId("essay-full-score")).toHaveTextContent("（本题满分15分）");
    expect(container.querySelector("[data-question-id='essay']")).toHaveTextContent("1.（本题满分15分）");
    if (mode === "with-questions") {
      const score = screen.getByTestId("essay-full-score");
      const stem = container.querySelector<HTMLElement>("[data-testid='essay-question-stem'] .answer-sheet-question-stem > .question-rich-content")!;
      // 分值是题干的第一个内联片段，随正文一起换行，不再塞进不换行的题号块。
      expect(stem).toContainElement(score);
      expect(stem.firstElementChild).toBe(score);
      expect(stem).toHaveTextContent("（本题满分15分）证明");
      expect(container.querySelector("[data-testid='essay-question-stem'] .answer-sheet-question-number")).toHaveTextContent(/^1\.$/);
    }
  });

  it("keeps the full score inline with a rich-text first paragraph and preserves image indices", () => {
    const { container } = renderComposer({
      initialSettings: { mode: "with-questions" },
      questions: [{ id: "essay", type: "essay", stem: "<p>已知圆心为 $(1,2)$，求 $x^2+y^2=4$。</p><p>第二段描述。</p>", score: 15 }],
    });
    const stem = container.querySelector("[data-testid='essay-question-stem'] .question-rich-content")!;
    const score = screen.getByTestId("essay-full-score");
    expect(score.parentElement?.tagName).toBe("P");
    expect(score.parentElement).toHaveTextContent(/^（本题满分15分）已知圆心/);
    expect(stem.querySelectorAll(".katex-formula").length).toBeGreaterThan(0);
    expect(stem.querySelectorAll("[data-answer-sheet-choice-option]")).toHaveLength(0);
  });

  it("uses the same printable geometry for every paper size and aligns the last column to the QR right edge", () => {
    // Fresh previews keep every paper/column combination independent of jsdom's missing CSS layout.
    for (const [paperSize, columns, width, expectedWidth] of [
      ["A4", 1, 210, 180], ["A4", 2, 210, 87], ["16K", 2, 185, 74.5],
      ["A3", 2, 420, 192], ["A3", 3, 420, 126], ["8K", 2, 370, 167], ["8K", 3, 370, 109.33333333333333],
    ] as const) {
      const rendered = renderComposer({ initialViewMode: "preview", initialSettings: {
        paperSize, a4Columns: columns === 3 ? 1 : columns as 1 | 2, widePaperColumns: columns === 3 ? 3 : 2,
      } });
      const sheet = rendered.container.querySelector<HTMLElement>(".answer-sheet-paper")!;
      const renderedColumns = rendered.container.querySelectorAll<HTMLElement>(".answer-sheet-preview-column");
      expect(sheet.style.width).toBe(`${width}mm`);
      expect(sheet.style.padding).toBe("20mm 15mm");
      expect(renderedColumns[0].style.width).toBe(`${expectedWidth}mm`);
      const right = 15 + renderedColumns.length * expectedWidth + (renderedColumns.length - 1) * 6;
      expect(right).toBeCloseTo(width - 15, 8);
      expect(sheet).toContainElement(rendered.container.querySelector<HTMLElement>("[data-testid='answer-sheet-qr-position']")!);
      rendered.unmount();
    }
  });

  it("removes every trailing instruction instead of only removing the total score", () => {
    const { container } = renderComposer({ initialViewMode: "preview" });
    expect(container.querySelector('[data-answer-sheet-flow-item="footer"]')).not.toBeInTheDocument();
    expect(container.querySelector(".answer-sheet-paper")).not.toHaveTextContent("答题结束后请检查学号与作答内容");
    expect(container.querySelector(".answer-sheet-paper")).not.toHaveTextContent("总分：100分");
  });

  it("keeps the source order and question numbers even when concentrated answer areas move to the front", () => {
    const { container } = renderComposer({
      questions: [
        { id: "fill", label: "例1", type: "short", stem: "填空", score: 4 },
        { id: "choice1", type: "single", stem: "选择第一", score: 4 },
        { id: "essay", type: "essay", stem: "证明", score: 8 },
        { id: "choice2", type: "single", stem: "选择第二", score: 4 },
      ],
      initialSettings: { mode: "with-questions", choiceLayout: "concentrated" },
    });
    const originalRows = Array.from(container.querySelectorAll('[data-answer-sheet-flow-item="question"]'), (item) => item.textContent || "");
    expect(originalRows.map((row) => [row.includes("填空"), row.includes("选择第一"), row.includes("证明"), row.includes("选择第二")]))
      .toEqual([[true, false, false, false], [false, true, false, false], [false, false, true, false], [false, false, false, true]]);
    expect(originalRows[0]).toContain("例1.");
    expect(originalRows[1]).toContain("2.");
    expect(originalRows[2]).toContain("3.");
    expect(originalRows[3]).toContain("4.");
    const choices = Array.from(container.querySelectorAll('[data-answer-sheet-flow-item="zone-choice"]'), (item) => item.textContent || "");
    expect(choices).toHaveLength(1);
    expect(choices[0]).toContain("2.");
    expect(choices[0]).toContain("4.");
    expect(screen.getAllByTestId("choice-answer-group")).toHaveLength(1);
    expect(container.querySelector('[data-answer-sheet-flow-item="zone-fill"]')).toHaveTextContent("例1.");
  });

  it("renders custom type headings while keeping each answer aligned with source numbering", () => {
    const { container } = renderComposer({
      sourceLayoutMode: "grouped",
      questionTypeLabels: { essay: "计算与证明", single: "客观选择题" },
      questions: [
        { id: "essay-first", type: "essay", stem: "证明题", score: 8 },
        { id: "single-second", type: "single", stem: "选择题", options: ["A", "B"], score: 5 },
      ],
      initialSettings: { mode: "with-questions" },
    });
    const headings = Array.from(container.querySelectorAll('[data-answer-sheet-flow-item="group-heading"]'),
      (node) => node.textContent || "");
    expect(headings[0]).toContain("一、计算与证明");
    expect(headings[1]).toContain("二、客观选择题");
    const rows = Array.from(container.querySelectorAll('[data-answer-sheet-flow-item="question"]'),
      (node) => node.textContent || "");
    expect(rows[0]).toContain("1.");
    expect(rows[1]).toContain("2.");
    expect(rows[0]).toContain("证明题");
    expect(rows[1]).toContain("选择题");
  });

  it("shows project names instead of question types for a project-layout answer sheet", () => {
    const { container } = renderComposer({
      sourceLayoutMode: "flat",
      projects: [{ id: "algebra", name: "代数计算" }, { id: "geometry", name: "图形证明" }, { id: "empty", name: "空项目" }],
      questions: [
        { id: "fill1", projectId: "algebra", label: "例1", type: "short", stem: "填空一", score: 4 },
        { id: "multi", projectId: "geometry", type: "multiple", stem: "多选", score: 5 },
        { id: "essay", projectId: "geometry", type: "essay", stem: "证明", score: 8 },
        { id: "single1", projectId: "algebra", type: "single", stem: "单选一", score: 5 },
        { id: "fill2", projectId: "missing", type: "short", stem: "填空二", score: 4 },
        { id: "single2", projectId: "algebra", type: "single", stem: "单选二", score: 5 },
      ],
    });

    const headings = Array.from(container.querySelectorAll('[data-answer-sheet-flow-item="group-heading"]'),
      (node) => node.textContent || "");
    expect(headings.map((heading) => heading.match(/、([^（]+)/)?.[1])).toEqual(["未分组", "代数计算", "图形证明"]);
    expect(headings.join(" ")).not.toMatch(/单选题|多选题|填空题|解答题/);
    const rows = Array.from(container.querySelectorAll('[data-answer-sheet-flow-item="question"], [data-answer-sheet-flow-item="zone-choice"] [data-testid="choice-answer"]'),
      (node) => node.textContent || "");
    expect(rows).toHaveLength(6);
    expect(rows.map((row) => row.match(/(?:例1|[1-6])\./)?.[0])).toEqual(["5.", "例1.", "4.", "6.", "2.", "3."]);
  });

  it("does not render an ungrouped heading when a project-layout paper has no projects", () => {
    const { container } = renderComposer({ sourceLayoutMode: "flat", projects: [] });
    expect(container.querySelector('[data-answer-sheet-flow-item="group-heading"]')).not.toBeInTheDocument();
    expect(container.querySelectorAll('[data-answer-sheet-flow-item="question"], [data-answer-sheet-flow-item="zone-choice"] [data-testid="choice-answer"]')).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(container.querySelector('[data-answer-sheet-flow-item="group-heading"]')).not.toBeInTheDocument();
  });

  it("aligns class label and centers the student number title without a school field", () => {
    renderComposer();
    const classroom = screen.getByText("班级：").parentElement!;
    expect(classroom).toHaveClass("text-sm");
    expect(screen.queryByLabelText("学校填写区")).not.toBeInTheDocument();
    expect(screen.getByText("学号")).toHaveClass("text-center");

    fireEvent.change(screen.getByLabelText("纸张"), { target: { value: "8K" } });
    expect(screen.getByText("班级：").parentElement).toHaveClass("text-xs");
    expect(screen.getByText("学号")).toHaveClass("text-center");
  });

  it("hides the score cell for blank-mode fill areas but keeps essay scoring", () => {
    renderComposer({ questions: [
      { id: "fill", type: "short", stem: "填空", score: 5 },
      { id: "concept", type: "conceptFill", stem: "概念填空", score: 5 },
      { id: "essay", type: "essay", stem: "解答", score: 10 },
    ] });
    expect(screen.queryByLabelText("第1题评分框")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("第2题评分框")).not.toBeInTheDocument();
    expect(screen.getByLabelText("第3题评分框")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(screen.queryByLabelText("第1题评分框")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("第2题评分框")).not.toBeInTheDocument();
    expect(screen.getByLabelText("第3题评分框")).toBeInTheDocument();
  });

  it("preserves project sections and question order across inline and concentrated layouts", () => {
    const { container } = renderComposer({
      sourceLayoutMode: "flat",
      projects: [{ id: "practice", name: "综合训练" }],
      questions: [
        { id: "fill1", projectId: "practice", type: "short", stem: "填空第一", score: 4 },
        { id: "multi", projectId: "practice", type: "multiple", stem: "多选第二", score: 5 },
        { id: "essay", projectId: "practice", type: "essay", stem: "解答第三", score: 8 },
        { id: "single", projectId: "practice", type: "single", stem: "单选第四", score: 5 },
        { id: "fill2", projectId: "practice", type: "short", stem: "填空第五", score: 4 },
      ],
      initialSettings: { mode: "with-questions", choiceLayout: "inline" },
    });

    const questionRows = () => Array.from(container.querySelectorAll('[data-answer-sheet-flow-item="question"]'),
      (node) => node.textContent || "");
    const headings = () => Array.from(container.querySelectorAll('[data-answer-sheet-flow-item="group-heading"]'),
      (node) => node.textContent || "");
    expect(questionRows().map((row) => row.match(/(填空第一|多选第二|解答第三|单选第四|填空第五)/)?.[1]))
      .toEqual(["填空第一", "多选第二", "解答第三", "单选第四", "填空第五"]);

    fireEvent.change(screen.getByLabelText("显题干答题区布局"), { target: { value: "concentrated" } });
    expect(questionRows().map((row) => row.match(/(填空第一|多选第二|解答第三|单选第四|填空第五)/)?.[1]))
      .toEqual(["填空第一", "多选第二", "解答第三", "单选第四", "填空第五"]);
    expect(headings()).toHaveLength(1);
    expect(headings()[0]).toContain("综合训练");
    const choiceZones = Array.from(container.querySelectorAll('[data-answer-sheet-flow-item="zone-choice"]'),
      (node) => node.textContent || "");
    expect(choiceZones.join(" ")).toMatch(/2\.[\s\S]*4\./);
    const fillZones = Array.from(container.querySelectorAll('[data-answer-sheet-flow-item="zone-fill"]'),
      (node) => node.textContent || "");
    expect(fillZones).toHaveLength(1);
    expect(fillZones[0]).toContain("1.");
    expect(fillZones[0]).toContain("5.");

    fireEvent.change(screen.getByLabelText("显题干答题区布局"), { target: { value: "inline" } });
    expect(questionRows()[0]).toContain("填空第一");
    expect(headings()[0]).toContain("综合训练");
    expect(container.querySelector('[data-answer-sheet-flow-item="zone-choice"]')).toBeNull();
  });

  it("keeps question-type section titles for grouped papers", () => {
    const { container } = renderComposer({ sourceLayoutMode: "grouped" });
    const headings = Array.from(container.querySelectorAll('[data-answer-sheet-flow-item="group-heading"]'),
      (node) => node.textContent || "");
    expect(headings.map((heading) => heading.match(/、([^（]+)/)?.[1])).toEqual(["单选题", "多选题", "填空题"]);
  });

  it("auto-publishes a downloaded or printed answer sheet", async () => {
    downloadPdfMock.mockClear();
    const onPublicationChange = vi.fn().mockResolvedValue(undefined);
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    try {
      const { container, rerender } = renderComposer({
        initialViewMode: "preview",
        initialSettings: { paperSize: "8K" },
        onPublicationChange,
      });
      fireEvent.click(screen.getByRole("button", { name: "下载答题卡" }));
      await waitFor(() => expect(downloadPdfMock).toHaveBeenCalledTimes(1));
      const [pages, name, paperSize] = downloadPdfMock.mock.calls[0];
      expect(pages).toEqual(Array.from(container.querySelectorAll('[data-paper-view="preview"]')));
      expect(pages).toHaveLength(1);
      expect(name).toBe("高一数学期中考试_答题卡");
      expect(paperSize).toBe("8K");
      await waitFor(() => expect(onPublicationChange).toHaveBeenCalledWith(true, expect.anything()));
      onPublicationChange.mockClear();
      expect(print).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "打印答题卡" }));
      expect(print).toHaveBeenCalledTimes(1);
      window.dispatchEvent(new Event("afterprint"));
      await waitFor(() => expect(onPublicationChange).toHaveBeenCalledWith(true, expect.anything()));
      rerender(<AnswerSheetComposer title="期中" resourceType="exam-paper" resourceId="paper-1" resourceLabel="试卷"
        questions={questions} published initialViewMode="preview" onPublicationChange={onPublicationChange} onBack={vi.fn()} />);
      expect(screen.getByRole("button", { name: "撤回发布" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "编辑答题卡" })).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: "撤回发布" }));
      await waitFor(() => expect(onPublicationChange).toHaveBeenCalledWith(false, expect.anything()));
    } finally {
      print.mockRestore();
    }
  });

  it.each(["A4", "16K", "A3", "8K"] as const)(
    "exports %s sheets using the matching preview paper size", async (paperSize) => {
      downloadPdfMock.mockClear();
      renderComposer({ initialViewMode: "preview", initialSettings: { paperSize } });
      fireEvent.click(screen.getByRole("button", { name: "下载答题卡" }));
      await waitFor(() => expect(downloadPdfMock).toHaveBeenCalledWith(
        [expect.objectContaining({ dataset: expect.objectContaining({ paperSize }) })],
        "高一数学期中考试_答题卡",
        paperSize,
      ));
    },
  );

  it("uses an 8-digit student number by default and renders a real QR code", () => {
    const { container } = renderComposer();

    expect(screen.getByRole("heading", { name: "制作答题卡" })).toBeInTheDocument();
    expect(screen.getByLabelText("试卷答题卡二维码").tagName.toLowerCase()).toBe("svg");
    expect(screen.getAllByTestId("student-number-row")).toHaveLength(8);
    expect(screen.getByTestId("student-number-grid")).not.toHaveTextContent("学号");
    expect(container).toHaveTextContent("[A]");

    fireEvent.change(screen.getByLabelText("学号位数"), { target: { value: "10" } });
    expect(screen.getAllByTestId("student-number-row")).toHaveLength(10);
  });

  it("places class, signature, student number, and QR code in one identity row", () => {
    renderComposer();

    const identityArea = screen.getByTestId("answer-sheet-identity-area");
    const identityFields = screen.getByTestId("answer-sheet-identity-fields");
    const studentNumberColumn = screen.getByTestId("answer-sheet-student-number-column");
    const qrPosition = screen.getByTestId("answer-sheet-qr-position");

    expect(identityArea).toHaveClass("flex");
    expect(identityFields).toHaveClass("border", "border-ink-900", "w-[38mm]");
    expect(identityFields).not.toHaveClass("h-[54mm]");
    expect(identityFields).not.toHaveTextContent("学校：");
    expect(screen.queryByLabelText("学校填写区")).not.toBeInTheDocument();
    expect(identityFields.nextElementSibling).toBe(studentNumberColumn);
    expect(studentNumberColumn.nextElementSibling).toBe(qrPosition);
    expect(studentNumberColumn).toHaveClass("border", "border-ink-900");
    expect(qrPosition).toHaveClass("border", "border-ink-900");
    expect(identityFields).toContainElement(screen.getByLabelText("班级填写区"));
    expect(identityFields).toContainElement(screen.getByLabelText("姓名签名填写区"));
    expect(studentNumberColumn).toContainElement(screen.getByTestId("student-number-grid"));
    expect(identityArea).toContainElement(screen.getByLabelText("试卷答题卡二维码"));
    expect(identityFields).toHaveClass("w-[38mm]");
    expect(studentNumberColumn).toHaveClass("ml-auto", "flex-col");
    expect(studentNumberColumn).toHaveTextContent("学号");
    expect(qrPosition).toHaveClass("justify-start");
    expect(studentNumberColumn).toHaveClass("w-[52mm]");
    expect(qrPosition).toHaveClass("w-[24mm]");
    expect(screen.getByLabelText("姓名签名填写区")).toHaveClass("block", "w-[32mm]", "h-[13mm]", "shrink-0");
    expect(screen.getByTestId("student-number-grid")).toHaveClass("w-full");
    expect(screen.getAllByTestId("student-number-row")[0].querySelectorAll("rect")).toHaveLength(4);
    expect(screen.getAllByTestId("student-number-row")[0].querySelector("circle")).toHaveAttribute("fill", "#fff");
    expect(screen.getByLabelText("试卷答题卡二维码")).toHaveStyle({ width: "20mm", height: "20mm" });
    expect(screen.getByLabelText("姓名签名填写区").previousElementSibling).toHaveTextContent("姓名：");
  });

  it("fits the 8K three-column identity row and keeps signature width on every paper size", () => {
    const { container } = renderComposer({ initialSettings: { paperSize: "8K", widePaperColumns: 3 } });
    const paper = container.querySelector<HTMLElement>(".answer-sheet-paper")!;
    const area = screen.getByTestId("answer-sheet-identity-area");
    const fields = screen.getByTestId("answer-sheet-identity-fields");
    const student = screen.getByTestId("answer-sheet-student-number-column");
    const qr = screen.getByTestId("answer-sheet-qr-position");

    expect(Number.parseFloat(paper.style.width)).toBeCloseTo((370 - 30 - 12) / 3 + 30);
    expect(area).toHaveClass("flex", "items-stretch");
    expect(area).not.toHaveClass("flex-col");
    expect(fields).toHaveClass("w-[38mm]", "border");
    expect(student).toHaveClass("w-[49mm]", "border", "ml-auto");
    expect(qr).toHaveClass("w-[24mm]", "border");
    expect(fields.nextElementSibling).toBe(student);
    expect(student.nextElementSibling).toBe(qr);
    expect(screen.getByLabelText("姓名签名填写区")).toHaveClass("w-[32mm]");
    expect(screen.getByLabelText("姓名签名填写区").parentElement).toHaveClass("flex-col");
    // Both gaps and fixed student/QR regions leave at least 32 mm for the signature.
    expect((370 - 2 * 15 - 2 * 6) / 3 - 49 - 24 - 3).toBeGreaterThan(21);
    expect(screen.getByTestId("answer-sheet-page-header")).not.toHaveTextContent("高一 · 2026-2027学年");

    fireEvent.change(screen.getByLabelText("纸张"), { target: { value: "A4" } });
    expect(screen.getByLabelText("姓名签名填写区")).toHaveClass("w-[32mm]");
    fireEvent.change(screen.getByLabelText("纸张"), { target: { value: "16K" } });
    expect(screen.getByLabelText("姓名签名填写区")).toHaveClass("w-[32mm]");
    fireEvent.change(screen.getByLabelText("纸张"), { target: { value: "A3" } });
    expect(screen.getByLabelText("姓名签名填写区")).toHaveClass("w-[32mm]");
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(screen.getByLabelText("姓名签名填写区")).toHaveClass("w-[32mm]");
  });

  it("controls and persists question stem font size without spacing after question numbers", () => {
    const onSettingsChange = vi.fn();
    const { container } = renderComposer({
      initialSettings: { mode: "with-questions", paperSize: "8K", widePaperColumns: 3 },
      onSettingsChange,
    });
    const fontInput = screen.getByLabelText("题干字号（px）");
    expect(fontInput).toHaveValue(12);
    const stems = container.querySelectorAll(".answer-sheet-question-stem");
    expect(stems.length).toBeGreaterThan(0);
    stems.forEach((stem) => {
      expect(stem.parentElement).toHaveClass("gap-0", "items-start");
      expect(stem.previousElementSibling).toHaveClass("answer-sheet-question-number");
      expect(stem.previousElementSibling).not.toHaveClass("w-7");
    });

    fireEvent.change(fontInput, { target: { value: "16" } });
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({ stemFontSize: 16 }));
    expect(container.firstElementChild).toHaveStyle({ "--answer-sheet-stem-font-size": "16px" });
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(container.firstElementChild).toHaveStyle({ "--answer-sheet-stem-font-size": "16px" });
    expect(container.querySelectorAll(".answer-sheet-question-stem").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "编辑答题卡" }));
    expect(screen.getByLabelText("题干字号（px）")).toHaveValue(16);
    fireEvent.change(screen.getByLabelText("显题干答题区布局"), { target: { value: "concentrated" } });
    expect(screen.getAllByTestId("concentrated-choice-question")[0].querySelector(".answer-sheet-question-stem")?.parentElement).toHaveClass("gap-0");
  });

  it("normalizes legacy and out-of-range stem font settings", () => {
    const { unmount } = renderComposer({ initialSettings: { mode: "with-questions", stemFontSize: 80 } });
    expect(screen.getByLabelText("题干字号（px）")).toHaveValue(20);
    unmount();
    renderComposer({ initialSettings: { mode: "with-questions", stemFontSize: 9 } });
    expect(screen.getByLabelText("题干字号（px）")).toHaveValue(10);
  });

  it("keeps A4 editing at full width and uses single-column editing for 8K/A3", () => {
    const { container } = renderComposer();
    const paper = () => container.querySelector<HTMLElement>(".answer-sheet-paper")!;

    expect(paper()).toHaveAttribute("data-paper-columns", "1");
    expect(screen.getByLabelText("题目栏数")).toHaveValue("1");
    fireEvent.change(screen.getByLabelText("题目栏数"), { target: { value: "2" } });
    expect(paper()).toHaveAttribute("data-paper-columns", "2");
    expect(paper().style.width).toBe("210mm");
    expect(screen.getByTestId("answer-sheet-column-flow").children).toHaveLength(2);
    expect(screen.getByTestId("answer-sheet-column-flow")).not.toContainElement(screen.getByTestId("answer-sheet-page-header"));

    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(paper()).toHaveAttribute("data-paper-columns", "2");
    expect(paper().style.width).toBe("210mm");
    expect(screen.getByTestId("answer-sheet-page-header")).toContainElement(screen.getByLabelText("试卷答题卡二维码"));

    fireEvent.click(screen.getByRole("button", { name: "编辑答题卡" }));
    fireEvent.change(screen.getByLabelText("纸张"), { target: { value: "8K" } });
    expect(paper()).toHaveAttribute("data-paper-view", "edit");
    expect(paper()).toHaveAttribute("data-paper-columns", "1");
    expect(paper()).toHaveAttribute("data-layout-columns", "2");
    expect(paper().style.width).toBe("197mm");
    expect(paper().style.height).toBe("260mm");
    expect(paper()).toContainElement(screen.getByTestId("answer-sheet-page-header"));
    expect(paper()).toHaveClass("overflow-hidden");
    expect(paper().querySelectorAll(".answer-sheet-preview-column")).toHaveLength(1);
    expect(paper()).toContainElement(screen.getByTestId("answer-sheet-page-header"));

    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(screen.getByRole("heading", { name: "预览答题卡" })).toBeInTheDocument();
    expect(screen.queryByLabelText("纸张")).not.toBeInTheDocument();
    expect(paper()).toHaveAttribute("data-paper-view", "preview");
    expect(paper()).toHaveAttribute("data-paper-columns", "2");
    expect(paper().style.width).toBe("370mm");
    expect(screen.getByRole("button", { name: "打印答题卡" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "编辑答题卡" }));
    fireEvent.change(screen.getByLabelText("纸张"), { target: { value: "A3" } });
    expect(paper()).toHaveAttribute("data-paper-columns", "1");
    expect(paper()).toHaveAttribute("data-layout-columns", "2");
    expect(paper().style.width).toBe("222mm");
    expect(paper().style.height).toBe("297mm");
    expect(paper()).toContainElement(screen.getByTestId("answer-sheet-page-header"));

    fireEvent.change(screen.getByLabelText("纸张"), { target: { value: "A4" } });
    expect(screen.getByLabelText("题目栏数")).toHaveValue("2");
    expect(paper()).toHaveAttribute("data-paper-columns", "2");

    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(paper()).toHaveAttribute("data-paper-columns", "2");
    expect(paper().style.width).toBe("210mm");
  });

  it("uses the A4 layout for 16K with correctly sized portrait pages and persistent columns", () => {
    const onSettingsChange = vi.fn();
    const { container } = renderComposer({ onSettingsChange });
    const paper = () => container.querySelector<HTMLElement>(".answer-sheet-paper")!;

    fireEvent.change(screen.getByLabelText("纸张"), { target: { value: "16K" } });
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({ paperSize: "16K" }));
    expect(paper()).toHaveAttribute("data-paper-size", "16K");
    expect(paper()).toHaveClass("answer-sheet-paper-16k");
    expect(paper().style.width).toBe("185mm");
    expect(paper().style.height).toBe("260mm");
    expect(paper()).toHaveAttribute("data-paper-columns", "1");
    expect(screen.getByLabelText("题目栏数")).toHaveValue("1");
    expect(screen.getByTestId("answer-sheet-page-header")).toContainElement(screen.getByLabelText("试卷答题卡二维码"));
    expect(screen.getByTestId("answer-sheet-identity-fields")).toHaveClass("pt-[1mm]");
    expect(screen.getByLabelText("姓名签名填写区")).toHaveClass("w-[32mm]");

    fireEvent.change(screen.getByLabelText("题目栏数"), { target: { value: "2" } });
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({ a4Columns: 2 }));
    expect(paper()).toHaveAttribute("data-paper-columns", "2");
    expect(screen.getByTestId("answer-sheet-column-flow").children).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(paper().style.width).toBe("185mm");
    expect(paper()).toHaveAttribute("data-paper-columns", "2");
    fireEvent.click(screen.getByRole("button", { name: "编辑答题卡" }));

    fireEvent.change(screen.getByLabelText("纸张"), { target: { value: "A4" } });
    expect(screen.getByLabelText("题目栏数")).toHaveValue("2");
    expect(paper().style.width).toBe("210mm");
    fireEvent.change(screen.getByLabelText("纸张"), { target: { value: "16K" } });
    expect(screen.getByLabelText("题目栏数")).toHaveValue("2");
  });

  it("flows the A4 content left to right without mixing it with the identity header", () => {
    const measurement = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const height = this.dataset.testid === "answer-sheet-page-header" ? 200
        : this.dataset.answerSheetFlowItem === "question" ? 300
        : this.dataset.answerSheetFlowItem ? 20 : 0;
      return { height } as DOMRect;
    });

    try {
      const { container } = renderComposer({
        initialSettings: { paperSize: "A4", a4Columns: 2, mode: "with-questions" },
        questions: [
          { id: "a", type: "single", stem: "A" },
          { id: "b", type: "single", stem: "B" },
          { id: "c", type: "single", stem: "C" },
          { id: "d", type: "single", stem: "D" },
        ],
      });
      const columns = container.querySelectorAll(".answer-sheet-preview-column");
      expect(columns).toHaveLength(2);
      expect(Array.from(columns[0].querySelectorAll('[data-answer-sheet-flow-item="question"]'))).toHaveLength(2);
      expect(Array.from(columns[1].querySelectorAll('[data-answer-sheet-flow-item="question"]'))).toHaveLength(2);
      expect(columns[0].textContent).toContain("1.");
      expect(columns[0].textContent).toContain("2.");
      expect(columns[0].textContent).not.toContain("3.");
      expect(columns[1].textContent).toContain("3.");
      expect(columns[1].textContent).toContain("4.");
      expect(columns[0]).not.toContainElement(screen.getByTestId("answer-sheet-page-header"));
    } finally {
      measurement.mockRestore();
    }
  });

  it("stitches three separately edited wide-paper columns into one physical preview", () => {
    const measurement = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const height = this.dataset.testid === "answer-sheet-page-header" ? 200
        : this.dataset.answerSheetFlowItem === "question" ? 600
        : this.dataset.answerSheetFlowItem ? 20 : 0;
      return { height } as DOMRect;
    });

    try {
      const { container } = renderComposer({
        initialSettings: { paperSize: "A3", widePaperColumns: 3, mode: "with-questions" },
      });
      const editor = screen.getByTestId("answer-sheet-editor-pages");
      const editedColumns = container.querySelectorAll<HTMLElement>(".answer-sheet-editor-page");
      expect(editedColumns).toHaveLength(3);
      expect(editedColumns[0]).toContainElement(screen.getByTestId("answer-sheet-page-header"));
      expect(editedColumns[1].querySelector("header")).toBeNull();
      expect(editedColumns[0].style.height).toBe("297mm");
      expect(editedColumns[2].style.height).toBe("297mm");
      expect(Number.parseFloat(editedColumns[0].style.width)).toBeCloseTo((420 - 30 - 12) / 3 + 30);
      expect(editor.querySelectorAll(".answer-sheet-preview-column")).toHaveLength(3);
      expect(Array.from(screen.getAllByTestId("answer-sheet-column-page-number"), (node) => node.textContent)).toEqual(["1", "2", "3"]);
      editedColumns.forEach((column, index) => {
        expect(column).toHaveAttribute("data-paper-columns", "1");
        expect(column).toHaveAttribute("data-editor-page", String(index + 1));
        expect(column.querySelectorAll('[data-answer-sheet-flow-item="question"]')).toHaveLength(1);
      });

      fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
      const previewSheets = container.querySelectorAll<HTMLElement>(".answer-sheet-preview-sheet");
      expect(previewSheets).toHaveLength(1);
      expect(previewSheets[0]).toHaveAttribute("data-paper-columns", "3");
      expect(previewSheets[0].style.width).toBe("420mm");
      expect(previewSheets[0].querySelectorAll(".answer-sheet-preview-column")).toHaveLength(3);
      expect(screen.getByTestId("answer-sheet-preview-pages").querySelectorAll('[data-answer-sheet-flow-item="question"]')).toHaveLength(3);
      expect(screen.getAllByTestId("answer-sheet-page-header")).toHaveLength(1);
      expect(Array.from(screen.getAllByTestId("answer-sheet-column-page-number"), (node) => node.textContent)).toEqual(["1", "2", "3"]);

      fireEvent.click(screen.getByRole("button", { name: "编辑答题卡" }));
      expect(container.querySelectorAll(".answer-sheet-editor-page")).toHaveLength(3);
    } finally {
      measurement.mockRestore();
    }
  });

  it("supports inline and concentrated choice fill areas while keeping choice options visible", () => {
    renderComposer();

    fireEvent.click(screen.getByLabelText("显题干"));
    expect(screen.getAllByTestId("inline-choice-question")).toHaveLength(2);
    expect(screen.queryByTestId("concentrated-choice-area")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("显题干答题区布局"), {
      target: { value: "concentrated" },
    });
    expect(screen.getByTestId("concentrated-choice-area")).toBeInTheDocument();
    expect(screen.queryByTestId("inline-choice-question")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("concentrated-choice-question")).toHaveLength(2);
    expect(screen.getByText("选择题填涂区")).toBeInTheDocument();
    expect(screen.getByText("填空题答题区")).toBeInTheDocument();
    expect(screen.getByTestId("concentrated-fill-area")).toBeInTheDocument();
    expect(screen.getAllByText("4").length).toBeGreaterThan(0);
  });

  it("keeps fill blanks inline with inferred underlines and resizable dashed boxes", () => {
    const { container } = renderComposer({
      questions: [
        { id: "fill-existing", type: "short", stem: "结果为____。", score: 5 },
        { id: "fill-missing", type: "short", stem: "方程的根为。", score: 5 },
      ],
      initialSettings: { mode: "with-questions", choiceLayout: "inline" },
    });

    expect(screen.getAllByTestId("inline-fill-question")).toHaveLength(2);
    expect(screen.queryByTestId("concentrated-fill-area")).not.toBeInTheDocument();
    const blanks = container.querySelectorAll<HTMLElement>(".answer-sheet-inline-blank");
    expect(blanks).toHaveLength(2);
    expect(blanks[0]).toHaveTextContent("____");
    expect(blanks[0]).toHaveAttribute("data-answer-sheet-editable", "true");
    expect(blanks[0].style.resize).toBe("both");
    expect(screen.queryByTestId("fill-answer-region")).not.toBeInTheDocument();
  });

  it("puts the title and QR in a full-width header whose right edge matches the last wide-paper column", () => {
    const { container } = renderComposer({
      initialViewMode: "preview",
      initialSettings: { paperSize: "A3", widePaperColumns: 3 },
    });

    expect(screen.getByRole("heading", { name: "预览答题卡" })).toBeInTheDocument();
    expect(screen.queryByLabelText("纸张")).not.toBeInTheDocument();
    const paper = container.querySelector<HTMLElement>(".answer-sheet-paper")!;
    expect(paper).toHaveAttribute("data-paper-columns", "3");
    expect(paper.style.width).toBe("420mm");
    const columnFlow = screen.getByTestId("answer-sheet-column-flow");
    expect(columnFlow.style.gridTemplateColumns).toBe("repeat(3, minmax(0, 1fr))");
    expect(columnFlow).toHaveClass("grid");
    expect(columnFlow.querySelectorAll(".answer-sheet-preview-column")).toHaveLength(3);

    const pageHeader = screen.getByTestId("answer-sheet-page-header");
    expect(paper).toContainElement(pageHeader);
    expect(columnFlow).not.toContainElement(pageHeader);
    expect(paper).toContainElement(pageHeader);
    expect(columnFlow.children[1].querySelector("header")).toBeNull();
    expect(columnFlow.children[2].querySelector("header")).toBeNull();
    expect(Array.from(screen.getAllByTestId("answer-sheet-column-page-number"), (node) => node.textContent)).toEqual(["1", "2", "3"]);
    expect(pageHeader).toContainElement(screen.getByLabelText("试卷答题卡二维码"));
    expect(pageHeader).toContainElement(screen.getByLabelText("姓名签名填写区"));
    expect(screen.getByTestId("answer-sheet-identity-fields")).toHaveClass("w-[38mm]", "border");
    expect(screen.getByTestId("answer-sheet-identity-area")).not.toHaveClass("flex-col");
    expect(screen.getByTestId("answer-sheet-student-number-column")).toHaveClass("w-[49mm]", "border");
    expect(screen.getByTestId("answer-sheet-student-number-column")).toHaveClass("shrink-0");
    expect(screen.getByTestId("answer-sheet-qr-position")).toHaveClass("w-[24mm]");
    expect(screen.getByLabelText("姓名签名填写区")).toHaveAttribute("data-signature-history-limit", "10");
  });

  it("reserves header height across the first sheet and flows questions onto later sheets", () => {
    const measurement = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const height = this.dataset.testid === "answer-sheet-page-header" ? 200
        : this.dataset.answerSheetFlowItem === "question" ? 600
        : this.dataset.answerSheetFlowItem ? 20 : 0;
      return { height } as DOMRect;
    });

    try {
      const { container } = renderComposer({ initialSettings: { a4Columns: 2, mode: "with-questions" } });
      const sheets = container.querySelectorAll<HTMLElement>(".answer-sheet-paper");
      expect(sheets).toHaveLength(2);
      expect(screen.getAllByTestId("answer-sheet-page-header")).toHaveLength(1);
      const firstColumns = sheets[0].querySelectorAll(".answer-sheet-preview-column");
      const secondColumns = sheets[1].querySelectorAll(".answer-sheet-preview-column");
      expect(firstColumns).toHaveLength(2);
      expect(firstColumns[0].querySelectorAll('[data-answer-sheet-flow-item="question"]')).toHaveLength(1);
      expect(firstColumns[1].querySelectorAll('[data-answer-sheet-flow-item="question"]')).toHaveLength(1);
      expect(secondColumns[0].querySelectorAll('[data-answer-sheet-flow-item="question"]')).toHaveLength(1);
      expect(sheets[1].querySelector("header")).toBeNull();
    } finally {
      measurement.mockRestore();
    }
  });

  it("reserves the wide header only on the first column and numbers across sheets", () => {
    const measurement = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const height = this.dataset.testid === "answer-sheet-page-header" ? 200
        : this.dataset.answerSheetFlowItem === "question" ? 420
        : this.dataset.answerSheetFlowItem ? 20 : 0;
      return { height } as DOMRect;
    });

    try {
      const { container } = renderComposer({
        initialViewMode: "preview",
        initialSettings: { paperSize: "8K", widePaperColumns: 2, mode: "with-questions" },
        questions: Array.from({ length: 5 }, (_, index) => ({
          id: `q${index}`, type: "single" as const, stem: String(index),
        })),
      });
      const columns = container.querySelectorAll(".answer-sheet-preview-column");
      // 五题占三张双栏纸；第三张的第二栏留空，但不再生成第四张空白纸。
      expect(container.querySelectorAll(".answer-sheet-paper")).toHaveLength(3);
      expect(columns).toHaveLength(6);
      for (let index = 0; index < 5; index += 1) {
        expect(columns[index].querySelectorAll('[data-answer-sheet-flow-item="question"]')).toHaveLength(1);
        expect(columns[index].querySelector(`[data-question-id='q${index}']`)).not.toBeNull();
      }
      expect(columns[5].querySelectorAll('[data-answer-sheet-flow-item="question"]')).toHaveLength(0);
      expect(container.querySelector(".answer-sheet-paper")).toContainElement(screen.getByTestId("answer-sheet-page-header"));
      expect(columns[0].querySelector("header")).toBeNull();
      expect(columns[1].querySelector("header")).toBeNull();
      expect(Array.from(screen.getAllByTestId("answer-sheet-column-page-number"), (node) => node.textContent))
        .toEqual(["1", "2", "3", "4", "5", "6"]);
    } finally {
      measurement.mockRestore();
    }
  });

  it("edits shared and per-question spacing and retains it in preview and after reloading", () => {
    const onSettingsChange = vi.fn();
    const { container, unmount } = renderComposer({
      initialSettings: { mode: "with-questions" },
      onSettingsChange,
    });
    const row = (id: string) => container.querySelector<HTMLElement>(`[data-question-id="${id}"]`)!;
    expect(row("q1")).toHaveStyle({ paddingBottom: "12px" });
    fireEvent.change(screen.getByLabelText("统一题后间距（px）"), { target: { value: "14" } });
    expect(row("q1")).toHaveStyle({ paddingBottom: "26px" });
    expect(row("q2")).toHaveStyle({ paddingBottom: "26px" });
    expect(row("q3")).toHaveStyle({ paddingBottom: "26px" });

    fireEvent.change(screen.getByLabelText("调整题号"), { target: { value: "q2" } });
    fireEvent.change(screen.getByLabelText("该题后间距（px）"), { target: { value: "30" } });
    expect(row("q2")).toHaveStyle({ paddingBottom: "42px" });
    expect(row("q1")).toHaveStyle({ paddingBottom: "26px" });
    const saved = onSettingsChange.mock.lastCall?.[0];
    expect(saved).toMatchObject({ questionGapPx: 14, questionGapOverrides: { q2: 30 } });

    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(row("q2")).toHaveStyle({ paddingBottom: "42px" });
    expect(row("q3")).toHaveStyle({ paddingBottom: "26px" });
    unmount();
    const reloaded = renderComposer({ initialSettings: saved, initialViewMode: "preview" });
    expect(reloaded.container.querySelector('[data-question-id="q2"]')).toHaveStyle({ paddingBottom: "42px" });
    fireEvent.click(screen.getByRole("button", { name: "编辑答题卡" }));
    expect(screen.getByLabelText("统一题后间距（px）")).toHaveValue(14);
    fireEvent.change(screen.getByLabelText("调整题号"), { target: { value: "q2" } });
    expect(screen.getByLabelText("该题后间距（px）")).toHaveValue(30);
    fireEvent.click(screen.getByRole("button", { name: "跟随统一间距" }));
    expect(reloaded.container.querySelector('[data-question-id="q2"]')).toHaveStyle({ paddingBottom: "26px" });
  });

  it("keeps spacing controls exclusive to the show-stem layout and bounds invalid saved values", () => {
    const { container } = renderComposer({
      initialSettings: { mode: "with-questions", questionGapPx: -3, questionGapOverrides: { q2: 1000 } },
    });
    expect(container.querySelector('[data-question-id="q1"]')).toHaveStyle({ paddingBottom: "12px" });
    expect(container.querySelector('[data-question-id="q2"]')).toHaveStyle({ paddingBottom: "132px" });
    fireEvent.click(screen.getByLabelText("不显题干"));
    expect(screen.queryByTestId("answer-sheet-spacing-controls")).not.toBeInTheDocument();
    expect(container.querySelector('[data-question-id="q2"]')!).not.toHaveStyle({ paddingBottom: "132px" });
  });

  it("captures native resize gestures ending outside the fill and essay boxes", () => {
    vi.stubGlobal("PointerEvent", MouseEvent);
    const onSettingsChange = vi.fn();
    renderComposer({
      initialSettings: { mode: "with-questions", choiceLayout: "concentrated" },
      questions: [
        { id: "fill", type: "short", stem: "填空", score: 5 },
        { id: "essay", type: "essay", stem: "解答", score: 10 },
      ],
      onSettingsChange,
    });
    const [fill, essay] = screen.getAllByTestId("answer-box");
    let fillRect = { left: 0, top: 0, right: 200, bottom: 150, width: 200, height: 150 } as DOMRect;
    let essayRect = { left: 0, top: 0, right: 300, bottom: 180, width: 300, height: 180 } as DOMRect;
    vi.spyOn(fill, "getBoundingClientRect").mockImplementation(() => fillRect);
    vi.spyOn(essay, "getBoundingClientRect").mockImplementation(() => essayRect);
    fireEvent.pointerDown(fill, { button: 0, clientX: 195, clientY: 145 });
    fillRect = { ...fillRect, width: 180, height: 130, right: 180, bottom: 130 } as DOMRect;
    fireEvent.pointerUp(window);
    fireEvent.pointerDown(essay, { button: 0, clientX: 295, clientY: 175 });
    essayRect = { ...essayRect, height: 260, bottom: 260 } as DOMRect;
    fireEvent.pointerUp(window);
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({
      answerBoxHeights: { fill: 130, essay: 260 }, answerBoxWidths: { fill: 180 },
    }));
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    const [previewFill, previewEssay] = screen.getAllByTestId("answer-box");
    expect(previewFill).toHaveStyle({ width: "180px", height: "130px", resize: "none" });
    expect(previewEssay).toHaveStyle({ height: "260px", resize: "none" });
  });

  it("lets the essay score cell grow downward but never over the next question or page content edge", () => {
    vi.stubGlobal("PointerEvent", MouseEvent);
    const onSettingsChange = vi.fn();
    const { container, rerender } = renderComposer({
      questions: [
        { id: "resize-first", type: "essay", stem: "第一题", score: 10 },
        { id: "resize-next", type: "essay", stem: "下一题", score: 10 },
      ],
      initialSettings: { mode: "with-questions" },
      onSettingsChange,
    });
    const box = container.querySelector<HTMLElement>('[data-question-id="resize-first"] [data-testid="answer-box"]')!;
    const nextFlow = container.querySelector<HTMLElement>('[data-flow-key="question-resize-next"]')!;
    const column = box.closest<HTMLElement>(".answer-sheet-preview-column")!;
    const paper = box.closest<HTMLElement>(".answer-sheet-paper")!;
    const getRect = (left: number, top: number, width: number, height: number) => ({
      left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}),
    } as DOMRect);
    vi.spyOn(paper, "getBoundingClientRect").mockReturnValue(getRect(0, 0, 800, 1000));
    vi.spyOn(column, "getBoundingClientRect").mockReturnValue(getRect(30, 20, 700, 960));
    vi.spyOn(box, "getBoundingClientRect").mockImplementation(() => getRect(40, 300, 500, Number.parseFloat(box.style.height) || 100));
    vi.spyOn(nextFlow, "getBoundingClientRect").mockReturnValue(getRect(30, 440, 700, 100));
    box.parentElement!.style.paddingBottom = "20px";

    const score = screen.getByRole("button", { name: "第1题评分框" });
    fireEvent.pointerDown(score, { button: 0, pointerId: 41, clientX: 500, clientY: 395 });
    expect(box).toHaveStyle({ maxHeight: "120px" });
    fireEvent.pointerMove(box, { pointerId: 41, clientX: 500, clientY: 900 });
    expect(box).toHaveStyle({ height: "120px" });
    // Pagination/font measurements may render again during a live gesture.
    rerender(<AnswerSheetComposer title="高一数学期中考试" resourceType="exam-paper" resourceId="paper-1" resourceLabel="试卷"
      questions={[{ id: "resize-first", type: "essay", stem: "第一题", score: 10 }, { id: "resize-next", type: "essay", stem: "下一题", score: 10 }]}
      initialSettings={{ mode: "with-questions" }} onSettingsChange={onSettingsChange} onBack={vi.fn()} />);
    expect(box).toHaveStyle({ height: "120px" });
    fireEvent.pointerMove(box, { pointerId: 41, clientX: 500, clientY: 1200 });
    expect(box).toHaveStyle({ height: "120px" });
    fireEvent.pointerUp(box, { pointerId: 41, clientX: 500, clientY: 1200 });
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({ answerBoxHeights: { "resize-first": 120 } }));
    expect(onSettingsChange).not.toHaveBeenCalledWith(expect.objectContaining({ score: expect.anything() }));

    fireEvent.pointerDown(score, { button: 0, pointerId: 42, clientX: 500, clientY: 415 });
    fireEvent.keyDown(score, { key: "ArrowDown" });
    expect(box).toHaveStyle({ height: "120px" });
    fireEvent.pointerCancel(box, { pointerId: 42 });
    expect(onSettingsChange).toHaveBeenCalledTimes(1);
  });

  it("persists both width and height when resizing concentrated fill areas", () => {
    const onSettingsChange = vi.fn();
    renderComposer({
      initialSettings: { mode: "with-questions", choiceLayout: "concentrated" },
      onSettingsChange,
    });
    const fillZone = screen.getByTestId("concentrated-fill-area").closest('[data-answer-sheet-flow-item="zone-heading"]')!.nextElementSibling!;
    const box = fillZone.querySelector<HTMLElement>('[data-testid="answer-box"]')!;
    expect(box.style.resize).toBe("both");
    expect(box).toHaveStyle({ maxWidth: "173mm", minWidth: "32mm" });
    vi.spyOn(box, "getBoundingClientRect").mockReturnValue({ width: 220, height: 130 } as DOMRect);
    fireEvent.pointerUp(box);
    expect(onSettingsChange).toHaveBeenCalledWith(expect.objectContaining({
      answerBoxWidths: { q3: 220 },
      answerBoxHeights: { q3: 130 },
    }));

    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    const savedBox = screen.getByTestId("concentrated-fill-area").closest('[data-answer-sheet-flow-item="zone-heading"]')!.nextElementSibling!
      .querySelector<HTMLElement>('[data-testid="answer-box"]')!;
    expect(savedBox).toHaveStyle({ width: "220px", height: "130px", resize: "none" });
    expect(savedBox.querySelector('[aria-label="第3题评分框"]')).not.toBeInTheDocument();
  });

  it("positions, wraps, and captions images in choice stems, options, and fill questions", () => {
    vi.stubGlobal("PointerEvent", MouseEvent);
    const onSettingsChange = vi.fn();
    renderComposer({
      questions: [
        {
          id: "choice-image", type: "single", score: 5,
          stem: '观察图示 <img src="/stem.png" alt="题干图"> 然后选择',
          options: ['<img src="/option.png" alt="选项图">', "B", "C", "D"],
        },
        { id: "fill-image", type: "short", stem: '填空 ___ <img src="/fill.png" alt="填空图">' },
      ],
      initialSettings: { mode: "with-questions", choiceLayout: "inline" },
      onSettingsChange,
    });

    const stemWrap = screen.getByAltText("题干图").closest("[data-image-index]") as HTMLElement;
    expect(stemWrap).toHaveAttribute("data-wrap", "left");
    expect(stemWrap).toHaveStyle({ transform: "translate(0px, 0px)" });
    expect(stemWrap.style.left).toBe("");
    expect(stemWrap.style.top).toBe("");
    const stemImage = screen.getByAltText("题干图");
    fireEvent.pointerDown(stemImage, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(stemImage, { pointerId: 1, clientX: 36, clientY: 25 });
    fireEvent.pointerUp(stemImage, { pointerId: 1, clientX: 36, clientY: 25 });
    expect(screen.getByAltText("题干图").closest("[data-image-index]")).toHaveStyle({ transform: "translate(26px, 15px)" });

    const optionWrap = screen.getByAltText("选项图").closest("[data-image-index]")!;
    expect(optionWrap.querySelector("select")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "第1题题干第1张图片环绕模式" })).not.toBeInTheDocument();
    const fillQuestion = screen.getByAltText("填空图").closest("[data-answer-sheet-question]")!;
    expect(fillQuestion.querySelector(".answer-sheet-inline-blank")).toHaveAttribute("data-answer-sheet-editable", "true");
    const fillInput = screen.getByAltText("填空图").closest("[data-image-index]")!.querySelector("input")!;
    fireEvent.change(fillInput, { target: { value: "图1 函数示意图" } });
    fireEvent.blur(fillInput);
    expect(fillQuestion.querySelector(".answer-sheet-inline-blank")).toHaveAttribute("data-answer-sheet-editable", "true");

    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({
      questionImageLayouts: {
        "choice-image": {
          stem: [{ x: 26, y: 15, wrap: "left", caption: "" }],
        },
        "fill-image": {
          stem: [{ x: 0, y: 0, wrap: "left", caption: "图1 函数示意图" }],
        },
      },
    }));

    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(screen.getByAltText("题干图").closest("[data-image-index]")).toHaveAttribute("data-wrap", "left");
    expect(screen.getByAltText("选项图").closest("[data-image-index]")).toHaveAttribute("data-wrap", "left");
    expect(screen.getByText("图1 函数示意图")).toHaveClass("answer-sheet-image-caption");
    expect(screen.queryByRole("combobox", { name: "第1题题干第1张图片环绕模式" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "第2题题干第1张图片备注" })).not.toBeInTheDocument();
  });

  it("converts legacy non-wrapping image layouts into text-flow wrapping in editor and preview", () => {
    const { container } = renderComposer({
      questions: [
        { id: "choice", type: "single", stem: '题干 <img src="/inline.png" alt="旧题干图"> 后续文字' },
        { id: "essay", type: "essay", stem: '<p>解答题文字</p><img src="/figure.png" alt="旧解答图">' },
      ],
      initialSettings: {
        mode: "with-questions",
        questionImageLayouts: { choice: { stem: [{ x: 19, y: 14, wrap: "none", caption: "" }] } },
        essayImageLayouts: { essay: [{ x: 8, y: 10, width: 120, wrap: "none" }] },
      },
    });
    const assertFlow = () => {
      const inline = screen.getByAltText("旧题干图").closest<HTMLElement>("[data-image-index]")!;
      const essay = screen.getByAltText("旧解答图").closest<HTMLElement>(".answer-sheet-essay-image")!;
      expect(inline).toHaveAttribute("data-wrap", "left");
      expect(inline).toHaveStyle({ transform: "translate(19px, 14px)" });
      expect(inline.style.left).toBe("");
      expect(inline.style.top).toBe("");
      expect(essay).toHaveAttribute("data-wrap", "left");
      expect(essay).toHaveStyle({ position: "relative", float: "left", transform: "translate(8px, 10px)" });
    };
    assertFlow();
    expect(container.querySelectorAll('[data-wrap="none"]')).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    assertFlow();
  });

  it("permits negative offsets for right-wrapped images while preserving the wrap mode", () => {
    vi.stubGlobal("PointerEvent", MouseEvent);
    const onSettingsChange = vi.fn();
    renderComposer({
      questions: [{ id: "right-img", type: "short", stem: '图示 <img src="/right.png" alt="靠右图"> 后面的文字' }],
      initialSettings: {
        mode: "with-questions",
        questionImageLayouts: { "right-img": { stem: [{ x: 8, y: 0, wrap: "right", caption: "" }] } },
      },
      onSettingsChange,
    });
    const image = screen.getByAltText("靠右图");
    fireEvent.pointerDown(image, { button: 0, pointerId: 1, clientX: 100, clientY: 10 });
    fireEvent.pointerMove(image, { pointerId: 1, clientX: 80, clientY: -30 });
    const wrapper = image.closest<HTMLElement>("[data-image-index]")!;
    expect(wrapper).toHaveStyle({ transform: "translate(-12px, -40px)" });
    expect(wrapper.style.left).toBe("");
    fireEvent.pointerUp(image, { pointerId: 1, clientX: 80, clientY: -30 });
    expect(onSettingsChange).toHaveBeenCalledWith(expect.objectContaining({
      questionImageLayouts: { "right-img": { stem: [{ x: -12, y: -40, wrap: "right", caption: "" }] } },
    }));
  });

  it("loads saved image captions and wrap modes without editing", () => {
    renderComposer({
      questions: [{ id: "q-img", type: "short", stem: '文字 <img src="/saved.png" alt="存档图">' }],
      initialSettings: {
        mode: "with-questions",
        questionImageLayouts: { "q-img": { stem: [{ x: 11, y: 9, wrap: "right", caption: "存档备注" }] } },
      },
      initialViewMode: "preview",
    });
    const wrapper = screen.getByAltText("存档图").closest("[data-image-index]");
    expect(wrapper).toHaveStyle({ transform: "translate(11px, 9px)" });
    expect((wrapper as HTMLElement).style.left).toBe("");
    expect((wrapper as HTMLElement).style.top).toBe("");
    expect(wrapper).toHaveAttribute("data-wrap", "right");
    expect(screen.getByText("存档备注")).toHaveClass("answer-sheet-image-caption");
  });

  it("allows essay image wrapping and centered captions while preserving drag and resize", () => {
    const onSettingsChange = vi.fn();
    renderComposer({
      questions: [{ id: "essay-image", type: "essay", stem: '<img src="/essay.png" alt="解答图">' }],
      initialSettings: { mode: "with-questions" },
      onSettingsChange,
    });
    const caption = screen.getByRole("textbox", { name: "第1题第1张图片备注" });
    fireEvent.change(caption, { target: { value: "图2 结构图" } });
    fireEvent.blur(caption);
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({
      essayImageLayouts: { "essay-image": [{ x: 8, y: 10, width: 120, wrap: "left", caption: "图2 结构图" }] },
    }));
    expect(screen.getByTestId("essay-image")).toHaveStyle({ position: "relative", float: "left" });
    expect(screen.queryByRole("combobox", { name: "第1题第1张图片环绕模式" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(screen.getByTestId("essay-image")).toHaveAttribute("data-wrap", "left");
    expect(screen.getByText("图2 结构图")).toHaveClass("answer-sheet-image-caption");
    expect(screen.queryByRole("textbox", { name: "第1题第1张图片备注" })).not.toBeInTheDocument();
  });

  it("moves essay images into the answer box and removes empty stem lines", () => {
    renderComposer({
      questions: [{
        id: "essay-with-image",
        type: "essay",
        stem: '<p>证明下列结论。</p><p><br></p><img src="/figure.png" alt="几何图"><p>&nbsp;</p>',
        score: 12,
      }],
      initialSettings: { mode: "with-questions" },
    });

    const stem = screen.getByTestId("essay-question-stem");
    const answerBox = screen.getByTestId("answer-box");
    const movedImage = answerBox.querySelector<HTMLImageElement>('img[src="/figure.png"]');

    expect(stem).toHaveTextContent("证明下列结论。");
    expect(stem.querySelector("img")).toBeNull();
    expect(stem.querySelectorAll("p")).toHaveLength(1);
    expect(movedImage).not.toBeNull();
    expect(movedImage?.closest(".answer-sheet-essay-image")).toBeInTheDocument();
    expect(movedImage).toHaveAttribute("draggable", "false");
    expect(screen.getByRole("button", { name: "调整第1题第1张图片大小" })).toBeInTheDocument();
  });

  it("renders one resizable answer box with a score cell and lets the teacher choose dashed borders", () => {
    renderComposer({ questions: [...questions, { id: "essay", type: "essay", stem: "解答", score: 10 }] });

    const initialBoxes = screen.getAllByTestId("answer-box");
    expect(initialBoxes.length).toBeGreaterThan(0);
    expect(initialBoxes[0].style.resize).toBe("both");
    expect(screen.queryByLabelText("第3题评分框")).not.toBeInTheDocument();
    expect(screen.getByLabelText("第4题评分框")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("答题框边线"), { target: { value: "dashed" } });
    expect(screen.getAllByTestId("answer-box")[0]).toHaveAttribute("data-answer-box-style", "dashed");
  });

  it("uses Chinese section numbers and summarizes equal or differing question scores", () => {
    renderComposer({
      questions: [
        { id: "q1", type: "single", stem: "选择一", score: 4 },
        { id: "q2", type: "single", stem: "选择二", score: 4 },
        { id: "q3", type: "essay", stem: "解答一", score: 8 },
        { id: "q4", type: "essay", stem: "解答二", score: 12 },
      ],
    });

    expect(screen.getByText("一、单选题（2题，每题4分）")).toBeInTheDocument();
    expect(screen.getByText("二、解答题（第3题8分，第4题12分）")).toBeInTheDocument();
  });

  it("keeps essay answer boxes wide and saves image positions and sizes for preview", () => {
    vi.stubGlobal("PointerEvent", MouseEvent);
    const onSettingsChange = vi.fn();
    renderComposer({
      questions: [{
        id: "essay-1",
        type: "essay",
        stem: '<p>证明。</p><img src="/figure.png" alt="图">',
        score: 10,
      }],
      initialSettings: { mode: "with-questions" },
      onSettingsChange,
    });

    const answerBox = screen.getByTestId("answer-box");
    expect(answerBox.style.resize).toBe("vertical");
    expect(answerBox.parentElement).not.toHaveClass("pl-7");
    expect(answerBox.closest('[data-answer-sheet-flow-item="question"]')?.firstElementChild).toHaveClass("px-[1mm]");

    Object.defineProperties(answerBox, {
      clientWidth: { configurable: true, value: 480 },
      clientHeight: { configurable: true, value: 350 },
    });
    const image = screen.getByTestId("essay-image");
    Object.defineProperty(image, "offsetHeight", { configurable: true, value: 90 });

    fireEvent.pointerDown(image, { button: 0, pointerId: 1, clientX: 15, clientY: 15 });
    fireEvent.pointerMove(image, { pointerId: 1, clientX: 45, clientY: 55 });
    fireEvent.pointerUp(image, { pointerId: 1 });
    expect(image).toHaveStyle({ transform: "translate(38px, 50px)", position: "relative", float: "left" });

    const handle = screen.getByRole("button", { name: "调整第1题第1张图片大小" });
    fireEvent.pointerDown(handle, { button: 0, pointerId: 2, clientX: 40, clientY: 40 });
    fireEvent.pointerMove(image, { pointerId: 2, clientX: 100, clientY: 40 });
    fireEvent.pointerUp(image, { pointerId: 2 });
    expect(image).toHaveStyle({ width: "180px" });
    expect(onSettingsChange).toHaveBeenCalledWith(expect.objectContaining({
      essayImageLayouts: { "essay-1": [{ x: 38, y: 50, width: 180, wrap: "left" }] },
    }));

    vi.spyOn(answerBox, "getBoundingClientRect").mockReturnValue({ height: 240 } as DOMRect);
    fireEvent.pointerUp(answerBox, { pointerId: 3 });
    expect(onSettingsChange).toHaveBeenCalledWith(expect.objectContaining({
      answerBoxHeights: { "essay-1": 240 },
    }));

    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(screen.getByTestId("essay-image")).toHaveStyle({ transform: "translate(38px, 50px)", width: "180px", position: "relative", float: "left" });
    expect(screen.getByTestId("answer-box")).toHaveStyle({ height: "240px", resize: "none" });
    expect(screen.queryByRole("button", { name: "调整第1题第1张图片大小" })).not.toBeInTheDocument();
  });

  it("loads saved settings and reports subsequent changes", () => {
    const onSettingsChange = vi.fn();
    renderComposer({
      initialSettings: {
        paperSize: "A3",
        mode: "with-questions",
        studentNumberDigits: 9,
        choiceLayout: "concentrated",
      },
      onSettingsChange,
    });

    expect(screen.getByLabelText("纸张")).toHaveValue("A3");
    expect(screen.getByLabelText("学号位数")).toHaveValue(9);
    expect(screen.getByLabelText("显题干答题区布局")).toHaveValue("concentrated");

    fireEvent.change(screen.getByLabelText("纸张"), { target: { value: "8K" } });
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({
      paperSize: "8K",
      mode: "with-questions",
      studentNumberDigits: 9,
      choiceLayout: "concentrated",
    }));
  });


  it("keeps fill writing lines anchored to the bottom of resized answer boxes", () => {
    const onSettingsChange = vi.fn();
    const { container } = renderComposer({ onSettingsChange });

    const fillBox = screen.getByTestId("fill-answer-rule").closest('[data-testid="answer-box"]')!;
    expect(fillBox.querySelector('[aria-label="第3题评分框"]')).not.toBeInTheDocument();
    expect(fillBox.querySelector('[data-testid="fill-answer-rule"]')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-testid="fill-answer-rule"]')).toHaveLength(1);
    expect(fillBox.querySelector('[data-testid="fill-answer-rule"]')).toHaveClass("answer-sheet-fill-rule");

    vi.spyOn(fillBox, "getBoundingClientRect").mockReturnValue({ height: 200, width: 350 } as DOMRect);
    fireEvent.pointerUp(fillBox);
    expect(onSettingsChange).toHaveBeenCalledWith(expect.objectContaining({
      answerBoxHeights: { q3: 200 },
    }));

    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(screen.getByTestId("fill-answer-rule").closest('[data-testid="answer-box"]'))
      .toHaveStyle({ height: "200px" });
    fireEvent.click(screen.getByRole("button", { name: "编辑答题卡" }));
    fireEvent.click(screen.getByLabelText("显题干"));
    const inlineBlank = container.querySelector(".answer-sheet-inline-blank");
    expect(inlineBlank).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("显题干答题区布局"), {
      target: { value: "concentrated" },
    });
    expect(screen.getAllByTestId("fill-answer-rule")).toHaveLength(1);
  });

  it("adapts choice option rows to measured widths without wrapping each option", () => {
    const measurement = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return {
        width: this.dataset.testid === "choice-option-layout" ? 150
          : this.dataset.testid === "choice-option" || this.dataset.optionLayoutIndex !== undefined ? 60 : 0,
        height: 0,
      } as DOMRect;
    });
    try {
      const { container } = renderComposer({
        initialSettings: { mode: "with-questions" },
        questions: [questions[0]],
      });

      const rows = screen.getAllByTestId("choice-option-row");
      expect(rows).toHaveLength(2);
      expect(rows[0].querySelectorAll('[data-testid="choice-option"]')).toHaveLength(2);
      expect(rows[1].querySelectorAll('[data-testid="choice-option"]')).toHaveLength(2);
      expect(container.querySelectorAll(".answer-sheet-choice-option-content")).toHaveLength(4);
      expect(container.querySelector(".answer-sheet-choice-option-probe")).toBeNull();
      expect(screen.getByTestId("choice-option-layout").parentElement).toHaveClass("grid");
    } finally {
      measurement.mockRestore();
    }
  });

  it("keeps the signature below the name and identity sections aligned on all paper sizes", () => {
    const { container } = renderComposer();
    for (const paperSize of ["A4", "16K", "8K", "A3"] as const) {
      fireEvent.change(screen.getByLabelText("纸张"), { target: { value: paperSize } });
      const signature = screen.getByLabelText("姓名签名填写区");
      const nameLabel = signature.previousElementSibling;
      expect(nameLabel).toHaveTextContent("姓名：");
      expect(signature.parentElement).toHaveClass("flex-col", "items-start");
      expect(screen.getByTestId("answer-sheet-identity-area").firstElementChild)
        .toBe(screen.getByTestId("answer-sheet-identity-fields"));
      expect(screen.getByTestId("answer-sheet-identity-fields").nextElementSibling)
        .toBe(screen.getByTestId("answer-sheet-student-number-column"));
      expect(container.querySelector('[data-testid="answer-sheet-qr-position"]'))
        .toBe(screen.getByTestId("answer-sheet-student-number-column").nextElementSibling);
    }
  });

  it("moves option controls to the toolbar and preserves each selected question's layout", () => {
    const onSettingsChange = vi.fn();
    const { container } = renderComposer({
      initialSettings: { mode: "with-questions" },
      onSettingsChange,
    });
    const controls = screen.getByTestId("answer-sheet-choice-controls");
    expect(controls).toContainElement(screen.getByLabelText("选择题号"));
    expect(screen.getByLabelText("选择题号")).toHaveValue("q1");
    expect(controls.querySelectorAll("select")).toHaveLength(4);
    expect(screen.getAllByTestId("choice-option-row")[0]).toHaveClass("grid");
    expect(screen.getAllByTestId("choice-option-row")[0]).toHaveStyle({ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" });
    expect(container.querySelector('[data-testid="inline-choice-question"] select')).toBeNull();

    fireEvent.change(screen.getByLabelText("第1题选项B排列方式"), { target: { value: "new-line" } });
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({
      choiceOptionBreaks: { q1: { 1: "new-line" } },
    }));
    fireEvent.change(screen.getByLabelText("选择题号"), { target: { value: "q2" } });
    expect(screen.getByLabelText("第2题选项B排列方式")).toHaveValue("auto");
    fireEvent.change(screen.getByLabelText("第2题选项D排列方式"), { target: { value: "same-line" } });
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({
      choiceOptionBreaks: { q1: { 1: "new-line" }, q2: { 3: "same-line" } },
    }));
    fireEvent.change(screen.getByLabelText("选择题号"), { target: { value: "q1" } });
    expect(screen.getByLabelText("第1题选项B排列方式")).toHaveValue("new-line");
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(screen.queryByTestId("answer-sheet-choice-controls")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("choice-option-row").length).toBeGreaterThan(2);
  });

  it("defaults concentrated choice fills to horizontal and saves a vertical layout for preview", () => {
    const onSettingsChange = vi.fn();
    renderComposer({
      initialSettings: { mode: "with-questions", choiceLayout: "concentrated" },
      onSettingsChange,
    });
    const direction = screen.getByLabelText("选择题填涂方向");
    expect(direction).toHaveValue("horizontal");
    expect(screen.getAllByTestId("choice-answer-options")).toHaveLength(2);
    expect(screen.getAllByTestId("choice-answer-options")[0]).toHaveClass("flex-1");
    expect(screen.getAllByTestId("choice-answer-options")[0].children).toHaveLength(4);
    expect(screen.getAllByTestId("choice-answer-options")[0].firstElementChild).toHaveClass("flex-1", "text-center");

    fireEvent.change(direction, { target: { value: "vertical" } });
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({
      concentratedChoiceDirection: "vertical",
    }));
    expect(screen.getAllByTestId("choice-answer-options")[0]).toHaveClass("flex-col");
    expect(screen.getAllByTestId("choice-answer-group")[0]).toHaveClass("justify-between");
    expect(screen.getAllByTestId("choice-answer-group")[0]).toHaveStyle({ width: "16mm" });
    expect(screen.getByTestId("choice-answer-row")).toHaveClass("gap-x-[1mm]", "gap-y-[2mm]");
    expect(screen.getAllByTestId("choice-answer")[0]).toHaveClass("w-[8mm]", "shrink-0");
    expect(screen.getAllByTestId("choice-answer")[0].firstElementChild).toHaveTextContent("1.");
    expect(screen.getAllByTestId("choice-answer")[0].firstElementChild?.nextElementSibling)
      .toHaveAttribute("data-direction", "vertical");
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(screen.queryByLabelText("选择题填涂方向")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("choice-answer-options")[0]).toHaveAttribute("data-direction", "vertical");
    fireEvent.click(screen.getByRole("button", { name: "编辑答题卡" }));
    expect(screen.getByLabelText("选择题填涂方向")).toHaveValue("vertical");

    fireEvent.change(screen.getByLabelText("显题干答题区布局"), { target: { value: "inline" } });
    expect(screen.queryByLabelText("选择题填涂方向")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("显题干答题区布局"), { target: { value: "concentrated" } });
    expect(screen.getByLabelText("选择题填涂方向")).toHaveValue("vertical");
  });

  it("groups blank choices by five and persists the direction without showing stems", () => {
    const onSettingsChange = vi.fn();
    renderComposer({
      questions: Array.from({ length: 12 }, (_, index) => ({
        id: String(index), type: index < 7 ? "single" as const : "multiple" as const,
        stem: "隐藏题干", options: ["A", "B", "C", "D"],
      })),
      initialSettings: { mode: "blank" },
      sourceLayoutMode: "grouped",
      onSettingsChange,
    });
    expect(screen.queryByText("隐藏题干")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("choice-answer-group").map(group => group.children.length)).toEqual([5, 2, 5]);
    fireEvent.change(screen.getByLabelText("选择题填涂方向"), { target: { value: "vertical" } });
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({ concentratedChoiceDirection: "vertical" }));
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(screen.getAllByTestId("choice-answer-group").every(group => group.dataset.direction === "vertical")).toBe(true);
  });

  it("prints one normalized question number and leaves decimal stems intact", () => {
    const { container } = renderComposer({
      initialSettings: { mode: "with-questions", choiceLayout: "concentrated" },
      questions: [
        { id: "a", type: "single", label: "1. .", stem: "<p>1. 已知集合</p>" },
        { id: "b", type: "short", label: "2．", stem: "2.5 + 3 =" },
      ],
    });
    expect(container.querySelector('[data-question-id="a"] .answer-sheet-question-number')).toHaveTextContent(/^1\.$/);
    expect(container.querySelector('[data-question-id="a"] .answer-sheet-question-stem')).toHaveTextContent(/^已知集合$/);
    expect(container.querySelector('[data-question-id="b"] .answer-sheet-question-stem')).toHaveTextContent("2.5 + 3 =");
    expect(screen.getByTestId("choice-answer")).toHaveTextContent(/^1\.\[A\]/);
  });

  it("uses the reference four-bit encoding with odd parity for all ten legend digits", () => {
    renderComposer();
    const legend = screen.getByTestId("student-number-legend");
    expect(legend.children).toHaveLength(10);
    Array.from(legend.children).forEach((cell, value) => {
      const bits = Array.from(cell.querySelectorAll("rect"), rect => rect.getAttribute("fill") === "#111");
      expect(bits.reduce((number, bit) => number * 2 + Number(bit), 0)).toBe(value);
      const parity = cell.querySelector("circle")?.getAttribute("fill") === "#111";
      expect((bits.filter(Boolean).length + Number(parity)) % 2).toBe(1);
    });
  });

  it("groups choices by five, wraps groups to the next row and retains the order in both directions", () => {
    const manyChoices = Array.from({ length: 22 }, (_, index) => ({
      id: "choice-" + index,
      type: "single" as const,
      stem: "题目" + (index + 1),
      options: ["甲", "乙", "丙", "丁"],
      score: 2,
    }));
    const { container } = renderComposer({
      questions: manyChoices,
      initialSettings: { mode: "with-questions", choiceLayout: "concentrated" },
    });
    const groupNumbers = () => screen.getAllByTestId("choice-answer-group").map(
      (group) => Array.from(group.querySelectorAll('[data-testid="choice-answer"]'), (item) => item.firstElementChild?.textContent),
    );
    const rowGroups = () => Array.from(container.querySelectorAll('[data-testid="choice-answer-row"]'), (row) =>
      row.querySelectorAll('[data-testid="choice-answer-group"]').length,
    );

    expect(groupNumbers()).toEqual([
      ["1.", "2.", "3.", "4.", "5."],
      ["6.", "7.", "8.", "9.", "10."],
      ["11.", "12.", "13.", "14.", "15."],
      ["16.", "17.", "18.", "19.", "20."],
      ["21.", "22."],
    ]);
    // 单栏内容宽 180mm 可容纳四组，每组及间距按原有毫米尺寸。
    expect(rowGroups()).toEqual([4, 1]);

    fireEvent.change(screen.getByLabelText("选择题填涂方向"), { target: { value: "vertical" } });
    // 单栏内容宽 180mm 可容纳四组，每组及间距按原有毫米尺寸。
    expect(rowGroups()).toEqual([4, 1]);
    expect(screen.getAllByTestId("choice-answer-group")[0]).toHaveStyle({ width: "40mm" });
    expect(screen.getAllByTestId("choice-answer-group")[4]).toHaveStyle({ width: "16mm" });
    expect(groupNumbers()).toHaveLength(5);
    expect(screen.getAllByTestId("choice-answer-group")[0]).toHaveAttribute("data-direction", "vertical");
    expect(screen.getAllByTestId("choice-answer")[0]).toHaveClass("flex-col");

    fireEvent.change(screen.getByLabelText("题目栏数"), { target: { value: "2" } });
    // 双栏每栏 87mm，原毫米组宽与间隔按统一算法换行。
    expect(rowGroups()).toEqual([1, 1, 1, 2]);
    fireEvent.change(screen.getByLabelText("选择题填涂方向"), { target: { value: "horizontal" } });
    // 横向每组 32mm，按原组宽与间距比较后仍为两组一行。
    expect(rowGroups()).toEqual([2, 2, 1]);
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    // 横向每组 32mm，按原组宽与间距比较后仍为两组一行。
    expect(rowGroups()).toEqual([2, 2, 1]);
    expect(groupNumbers()[4]).toEqual(["21.", "22."]);
  });

  it("provides equal option columns without a score box for concentrated fill blanks", () => {
    const { container } = renderComposer({
      initialSettings: { mode: "with-questions", choiceLayout: "concentrated" },
    });
    const choices = screen.getAllByTestId("choice-option-row");
    expect(choices[0]).toHaveClass("grid");
    expect(choices[0]).toHaveStyle({ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" });

    const fillBox = container.querySelector('[data-answer-sheet-flow-item="zone-fill"] [data-testid="answer-box"]');
    expect(fillBox?.querySelector('[aria-label="第3题评分框"]')).not.toBeInTheDocument();
    expect(fillBox?.querySelector('[data-testid="fill-answer-rule"]')).toHaveStyle({ right: "2mm" });
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(container.querySelector('[data-answer-sheet-flow-item="zone-fill"] [aria-label="第3题评分框"]'))
      .not.toBeInTheDocument();
  });

  it("packs concentrated fill answers into available rows and repacks after resizing", () => {
    const fills = Array.from({ length: 5 }, (_, index) => ({
      id: `fill-${index}`, type: "short" as const, stem: `填空${index + 1}`, score: 4,
    }));
    const onSettingsChange = vi.fn();
    const { container } = renderComposer({
      questions: fills,
      initialSettings: { mode: "with-questions", choiceLayout: "concentrated" },
      onSettingsChange,
    });
    const rows = () => Array.from(container.querySelectorAll('[data-testid="concentrated-fill-row"]'));
    const sizes = () => rows().map((row) => row.querySelectorAll('[data-testid="answer-box"]').length);
    expect(sizes()).toEqual([4, 1]);
    expect(rows()[0].textContent).toMatch(/1\.[\s\S]*4\./);

    fireEvent.change(screen.getByLabelText("题目栏数"), { target: { value: "2" } });
    expect(sizes()).toEqual([1, 1, 1, 1, 1]);
    const firstBox = rows()[0].querySelector<HTMLElement>('[data-testid="answer-box"]')!;
    vi.spyOn(firstBox, "getBoundingClientRect").mockReturnValue({ width: 300, height: 90 } as DOMRect);
    fireEvent.pointerUp(firstBox);
    expect(onSettingsChange).toHaveBeenCalledWith(expect.objectContaining({ answerBoxWidths: { "fill-0": 300 } }));
    expect(sizes()).toEqual([1, 1, 1, 1, 1]);

    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(sizes()).toEqual([1, 1, 1, 1, 1]);
    expect(rows()[0].querySelector('[aria-label="第1题评分框"]')).not.toBeInTheDocument();
  });

  it("saves per-option line break choices and reproduces them in preview", () => {
    const onSettingsChange = vi.fn();
    renderComposer({
      initialSettings: { mode: "with-questions" },
      onSettingsChange,
      questions: [questions[0]],
    });

    expect(screen.getAllByTestId("choice-option-row")).toHaveLength(1);
    const select = screen.getByLabelText("第1题选项B排列方式");
    fireEvent.change(select, { target: { value: "new-line" } });
    expect(screen.getAllByTestId("choice-option-row")).toHaveLength(2);
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({
      choiceOptionBreaks: { q1: { 1: "new-line" } },
    }));

    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(screen.getAllByTestId("choice-option-row")).toHaveLength(2);
    expect(screen.queryByLabelText("第1题选项B排列方式")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "编辑答题卡" }));
    expect(screen.getByLabelText("第1题选项B排列方式")).toHaveValue("new-line");
    fireEvent.change(screen.getByLabelText("第1题选项B排列方式"), {
      target: { value: "auto" },
    });
    expect(screen.getAllByTestId("choice-option-row")).toHaveLength(1);
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({
      choiceOptionBreaks: {},
    }));
  });

  it("keeps inline fill blanks fixed while saving only bottom-right resize dimensions", () => {
    vi.stubGlobal("PointerEvent", MouseEvent);
    const onSettingsChange = vi.fn();
    const { container, unmount } = renderComposer({
      questions: [{ id: "blank1", type: "short", stem: "计算 ____ 并写出结果" }],
      initialSettings: {
        mode: "with-questions", choiceLayout: "inline",
        inlineBlankLayouts: { blank1: { stem: [{ x: 35, y: 22, width: 130, height: 72 }] } },
      },
      onSettingsChange,
    });
    let blank = container.querySelector<HTMLElement>(".answer-sheet-inline-blank")!;
    expect(blank).toHaveStyle({ transform: "none", resize: "both" });
    expect(blank.title).toContain("右下角");
    vi.spyOn(blank, "getBoundingClientRect").mockReturnValue({ right: 140, bottom: 80, width: 140, height: 80 } as DOMRect);
    fireEvent.pointerDown(blank, { button: 0, pointerId: 5, clientX: 40, clientY: 20 });
    fireEvent.pointerMove(blank, { pointerId: 5, clientX: 75, clientY: 42 });
    fireEvent.pointerUp(blank, { pointerId: 5, clientX: 75, clientY: 42 });
    expect(onSettingsChange).not.toHaveBeenCalled();

    blank = container.querySelector<HTMLElement>(".answer-sheet-inline-blank")!;
    vi.spyOn(blank, "getBoundingClientRect").mockReturnValue({ right: 140, bottom: 80, width: 170, height: 95 } as DOMRect);
    fireEvent.pointerDown(blank, { button: 0, pointerId: 6, clientX: 137, clientY: 77 });
    fireEvent.pointerUp(window, { pointerId: 6 });
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({
      inlineBlankLayouts: { blank1: { stem: [{ x: 0, y: 0, width: 170, height: 95 }] } },
    }));
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(container.querySelector(".answer-sheet-inline-blank")).toHaveStyle({
      transform: "none", width: "170px", height: "95px", resize: "none",
    });
    const saved = onSettingsChange.mock.lastCall![0];
    unmount();
    renderComposer({
      questions: [{ id: "blank1", type: "short", stem: "计算 ____ 并写出结果" }],
      initialSettings: saved, initialViewMode: "preview",
    });
    expect(document.querySelector(".answer-sheet-inline-blank")).toHaveStyle({
      transform: "none", width: "170px", height: "95px",
    });
  });

  it("keeps essay images inside their answer box and retains score-cell height resizing", () => {
    vi.stubGlobal("PointerEvent", MouseEvent);
    const onSettingsChange = vi.fn();
    renderComposer({
      questions: [{ id: "essay", type: "essay", stem: '<img src="/diagram.png" alt="插图">' }],
      initialSettings: { mode: "with-questions" },
      onSettingsChange,
    });
    const box = screen.getByTestId("answer-box");
    expect(box).toHaveStyle({ overflow: "hidden" });
    expect(box).toContainElement(screen.getByAltText("插图"));
    const resizeHandle = screen.getByRole("button", { name: "第1题评分框" });
    vi.spyOn(box, "getBoundingClientRect").mockImplementation(() => ({
      height: Number.parseInt(box.style.height, 10) || 150, width: 300,
    } as DOMRect));
    fireEvent.pointerDown(resizeHandle, { button: 0, pointerId: 30, clientX: 290, clientY: 145 });
    fireEvent.pointerMove(box, { pointerId: 30, clientX: 290, clientY: 205 });
    expect(box).toHaveStyle({ height: "210px" });
    fireEvent.pointerUp(box, { pointerId: 30, clientX: 290, clientY: 205 });
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({
      answerBoxHeights: { essay: 210 },
    }));
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(screen.getByTestId("answer-box")).toHaveStyle({ overflow: "hidden", height: "210px" });
    expect(screen.queryByRole("button", { name: "调整第1题答题框高度" })).not.toBeInTheDocument();
  });

  it("allows resizing but never moving fill writing boxes in blank and concentrated layouts", () => {
    const onSettingsChange = vi.fn();
    const { container } = renderComposer({
      questions: [{ id: "fill1", type: "short", stem: "完成填空" }],
      initialSettings: { mode: "blank" },
      onSettingsChange,
    });
    let box = screen.getByTestId("answer-box");
    expect(box).toHaveStyle({ resize: "both" });
    expect(screen.queryByRole("button", { name: "拖动第1题书写框" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("显题干"));
    fireEvent.change(screen.getByLabelText("显题干答题区布局"), { target: { value: "concentrated" } });
    box = screen.getByTestId("answer-box");
    expect(box).toHaveStyle({ resize: "both" });
    expect(box.style.transform).toBe("");
    expect(container.querySelector('[data-testid="concentrated-fill-row"]')).toContainElement(box);
    expect(screen.queryByRole("button", { name: "拖动第1题书写框" })).not.toBeInTheDocument();
    vi.spyOn(box, "getBoundingClientRect").mockReturnValue({ width: 190, height: 110 } as DOMRect);
    fireEvent.pointerUp(box);
    expect(onSettingsChange).toHaveBeenLastCalledWith(expect.objectContaining({
      answerBoxWidths: { fill1: 190 },
      answerBoxHeights: { fill1: 110 },
    }));
    fireEvent.click(screen.getByRole("button", { name: "预览答题卡" }));
    expect(screen.getByTestId("answer-box")).toHaveStyle({ width: "190px", height: "110px", resize: "none" });
  });
});
