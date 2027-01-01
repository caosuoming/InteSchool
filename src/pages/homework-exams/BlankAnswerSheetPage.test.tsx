import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import BlankAnswerSheetPage from "./BlankAnswerSheetPage";
import { useYantiSchoolCode } from "@/hooks/useYantiSchoolCode";
import { matchBlankAnswerSheetStudent } from "@/lib/blank-answer-sheet-identity";
import { DEFAULT_BLANK_ANSWER_SHEET } from "@/lib/blank-answer-sheet";
import type { Student } from "@/types";

vi.mock("@/hooks/useYantiSchoolCode", () => ({ useYantiSchoolCode: vi.fn() }));
const schoolCodeMock = vi.mocked(useYantiSchoolCode);

function mount() {
  return render(<MemoryRouter><BlankAnswerSheetPage /></MemoryRouter>);
}

describe("空白答题卡身份匹配", () => {
  const students = [
    { id: "s1", studentNo: "260001", yantiNumber: "YT01260001" },
    { id: "s2", studentNo: "260002", yantiNumber: "YT01260002" },
  ] as Student[];
  const config = { ...DEFAULT_BLANK_ANSWER_SHEET, identityMode: "examNumber" as const, examNumberDigits: 6 };
  it("区分学号、校内和联考研题号，拒绝位数不符或重复号码", () => {
    expect(matchBlankAnswerSheetStudent(config, "260001", students)?.id).toBe("s1");
    expect(matchBlankAnswerSheetStudent(config, "26001", students)).toBeUndefined();
    expect(matchBlankAnswerSheetStudent({ ...config, identityMode: "yantiSchool", yantiSchoolCode: "01" }, "260001", students)?.id).toBe("s1");
    expect(matchBlankAnswerSheetStudent({ ...config, identityMode: "yantiJoint", examNumberDigits: 8 }, "01260001", students)?.id).toBe("s1");
    expect(matchBlankAnswerSheetStudent(config, "260001", [students[0], { ...students[0], id: "s3" }])).toBeUndefined();
  });
});

describe("独立空白答题卡制作", () => {
  beforeEach(() => schoolCodeMock.mockReset().mockReturnValue(undefined));

  it("defaults a fresh sheet to school yanti number when a school code exists", async () => {
    schoolCodeMock.mockReturnValue("01");
    mount();
    expect(await screen.findByRole("radio", { name: "校内研题号（YT01）" })).toBeChecked();
    expect(screen.getAllByLabelText("6位研题号填涂区").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("radio", { name: "学号填涂区" }));
    expect(screen.getByRole("radio", { name: "学号填涂区" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "联考研题号" }));
    expect(screen.getByRole("radio", { name: "联考研题号" })).toBeChecked();
    expect(screen.getAllByLabelText("8位研题号填涂区").length).toBeGreaterThan(0);
  });

  it("generates a printable sheet without any exam record", () => {
    const { container } = mount();
    expect(screen.getByRole("heading", { name: "制作空白答题卡" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "返回考试管理" })).toHaveAttribute("href", "/homework-exams/exams");
    expect(screen.getByText(/17 题 · 满分 106 分/)).toBeInTheDocument();
    expect(screen.getAllByLabelText("条形码粘贴区").length).toBeGreaterThan(0);
    expect(container.querySelectorAll("[data-question-number]")).toHaveLength(17);
    expect(screen.getAllByTestId("blank-sheet-page").length).toBeGreaterThanOrEqual(1);
  });

  it("prints four fiducials and two calibration dots without option fiducials", () => {
    const { container } = mount();
    for (const page of screen.getAllByTestId("blank-sheet-page")) {
      expect(page.querySelectorAll("[data-answer-sheet-fiducial]")).toHaveLength(4);
      expect(page.querySelector("[data-fiducial-variant='plain']")).not.toBeNull();
    }
    expect(container.querySelectorAll(".blank-sheet-choice [data-answer-sheet-option-fiducial]")).toHaveLength(0);
    expect(container.querySelectorAll("[data-answer-sheet-calibration]")).toHaveLength(2);
  });

  it("keeps calibration dots printable at mid-page and removes trailing instructions", () => {
    mount();
    for (const page of screen.getAllByTestId("blank-sheet-page")) {
      expect(page.style.padding).toBe("20mm 15mm");
      expect(page.querySelector(".blank-sheet-column-footer")).not.toBeInTheDocument();
      expect(within(page).queryByText("请在各题目的答题区域作答，超出答题区域的答案无效")).not.toBeInTheDocument();
      for (const dot of page.querySelectorAll<HTMLElement>("[data-answer-sheet-calibration]")) {
        expect(dot.style.top).toContain("50%");
        expect(dot.style.left === "6mm" || dot.style.right === "6mm").toBe(true);
      }
    }
    // 页首可配置的注意事项不是末尾提示。
    fireEvent.click(screen.getByRole("checkbox", { name: "显示注意事项" }));
    expect(screen.queryByLabelText("注意事项内容")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "显示注意事项" }));
    expect(screen.getAllByText("注意事项").length).toBeGreaterThan(0);
    for (const page of screen.getAllByTestId("blank-sheet-page")) {
      expect(page.querySelector(".blank-sheet-column-footer")).not.toBeInTheDocument();
      expect(within(page).queryByText("请在各题目的答题区域作答，超出答题区域的答案无效")).not.toBeInTheDocument();
    }
  });

  it("prints each essay full score even though blank sheets do not show stems", () => {
    mount();
    for (const number of [15, 16, 17]) {
      expect(screen.getByText(`${number}.（本题满分12分）`)).toBeInTheDocument();
    }
  });

  it("updates counts, total score, and section numbering", () => {
    const { container } = mount();
    fireEvent.change(screen.getByRole("spinbutton", { name: "单项选择题题量" }), { target: { value: "3" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "单项选择题每题分值" }), { target: { value: "2" } });
    expect(screen.getByText(/9 题 · 满分 57 分/)).toBeInTheDocument();
    const numbers = Array.from(container.querySelectorAll("[data-question-number]")).map((node) => node.getAttribute("data-question-number"));
    expect(numbers).toEqual(Array.from({ length: 9 }, (_, i) => String(i + 1)));
  });

  it("switches barcode to exam-number bubbles, toggles instructions and A3", () => {
    mount();
    fireEvent.click(screen.getByRole("radio", { name: "学号填涂区" }));
    expect(screen.getAllByLabelText("8位学号填涂区").length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("学号位数"), { target: { value: "6" } });
    expect(screen.getAllByLabelText("6位学号填涂区").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("checkbox", { name: "显示注意事项" }));
    expect(screen.queryByLabelText("注意事项内容")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("纸张规格"), { target: { value: "A3-3" } });
    expect(screen.getAllByTestId("blank-sheet-page")[0]).toHaveClass("blank-sheet-paper-a3");
    expect(within(screen.getAllByTestId("blank-sheet-page")[0]).queryByText("注意事项")).not.toBeInTheDocument();
  });

  it("supports 8K three columns, vertical choice groups, and per-question essay sizes", () => {
    const { container } = mount();
    fireEvent.change(screen.getByLabelText("纸张规格"), { target: { value: "8K-3" } });
    expect(screen.getAllByTestId("blank-sheet-page")[0].querySelectorAll(".blank-sheet-column")).toHaveLength(3);
    fireEvent.change(screen.getByLabelText("选择题排列方向"), { target: { value: "vertical" } });
    expect(container.querySelector(".blank-sheet-choice-groups.vertical")).toBeInTheDocument();
    fireEvent.click(screen.getByText("逐题设置解答题书写区域"));
    fireEvent.change(screen.getByRole("spinbutton", { name: "第 15 题（毫米）" }), { target: { value: "125" } });
    expect(container.querySelector('[data-question-number="15"].blank-sheet-essay-box')).toHaveStyle({ height: "125mm" });
    expect(container.querySelector('[data-question-number="16"].blank-sheet-essay-box')).toHaveStyle({ height: "65mm" });
  });

  it("renders vertical choices in compact five-question groups with numbers above the options", () => {
    const { container } = mount();
    fireEvent.change(screen.getByLabelText("选择题排列方向"), { target: { value: "vertical" } });
    const groups = Array.from(container.querySelectorAll(".blank-sheet-choice-groups.vertical .blank-sheet-choice-group"));
    expect(groups.map((group) => group.querySelectorAll(".blank-sheet-choice-row").length)).toEqual([5, 5, 1]);
    const firstQuestion = groups[0].querySelector(".blank-sheet-choice-row")!;
    expect(firstQuestion.firstElementChild).toHaveClass("blank-sheet-number");
    expect(Array.from(firstQuestion.children).slice(1).map((option) => option.textContent)).toEqual(["A", "B", "C", "D"]);
  });

  it("keeps multiple fill questions together instead of creating a box every three questions", () => {
    const { container } = mount();
    fireEvent.change(screen.getByRole("spinbutton", { name: "填空题题量" }), { target: { value: "8" } });
    const fillBlocks = container.querySelectorAll('.blank-sheet-question-block[data-question-type="fill"]');
    expect(fillBlocks).toHaveLength(1);
    expect(fillBlocks[0].querySelectorAll(".blank-sheet-fill-row")).toHaveLength(8);
  });

  it("omits front-matter and instructional notices on the reverse side", () => {
    const { container } = mount();
    fireEvent.change(screen.getByLabelText("解答题默认答题区高度（毫米）"), { target: { value: "150" } });
    fireEvent.change(screen.getByLabelText("解答题题量"), { target: { value: "9" } });
    const pages = screen.getAllByTestId("blank-sheet-page");
    expect(pages.length).toBeGreaterThanOrEqual(2);
    expect(pages[0]).toHaveAttribute("data-side", "front");
    expect(pages[1]).toHaveAttribute("data-side", "back");
    expect(within(pages[0]).getByTestId("blank-sheet-identity")).toBeInTheDocument();
    expect(within(pages[1]).queryByTestId("blank-sheet-identity")).not.toBeInTheDocument();
    expect(within(pages[1]).queryByText("注意事项")).not.toBeInTheDocument();
    expect(pages[1].querySelector(".blank-sheet-column-warning")).not.toBeInTheDocument();
    expect(pages[1].querySelector(".blank-sheet-column-footer")).not.toBeInTheDocument();
    expect(container.querySelectorAll(".blank-sheet-essay-box")).toHaveLength(9);
  });

  it("prints and restores defaults", () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    mount();
    fireEvent.click(screen.getByRole("button", { name: "打印" }));
    expect(print).toHaveBeenCalledOnce();
    fireEvent.change(screen.getByLabelText("单项选择题题量"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "恢复默认" }));
    expect(screen.getByLabelText("单项选择题题量")).toHaveValue(11);
  });
});
