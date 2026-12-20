import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuestionBasketModal } from "@/components/basket/QuestionBasketModal";
import { BasketCountBadge } from "@/components/basket/BasketCountBadge";
import { basketService } from "@/services/basket";
import { useAuthStore } from "@/stores/auth";
import { toast } from "@/stores/ui";
import type { Question, Teacher } from "@/types";

vi.mock("@/services/basket", () => ({
  basketService: {
    listBasketsForQuestion: vi.fn(),
    updateQuestionBaskets: vi.fn(),
  },
}));

vi.mock("@/stores/ui", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock("@/hooks/useQuestionTypeOptions", () => ({
  useQuestionTypeOptions: () => ({
    options: [],
    getLabel: (value: string) => ({ single: "单选题", short: "填空题" }[value] || value),
  }),
}));

vi.mock("@/components/ui/MathHtml", () => ({
  MathHtml: ({ children, className }: { children: string; className?: string }) => (
    <span className={className} data-testid="math-html">{children}</span>
  ),
}));

const question: Question = {
  id: "question-1",
  teacherId: "teacher-1",
  schoolId: "school-1",
  type: "single",
  stem: "关于数列的测试题",
  options: ["选项一", "选项二", "选项三", "选项四"],
  answer: "A",
  analysis: "由递推公式可得",
  summary: "总结内容",
  chapterIds: [],
  knowledgePointIds: [],
  difficulty: 3,
  recommendation: 3,
  usageCount: 0,
  remark: "",
  isShared: false,
  hiddenByExamIds: [],
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

const baskets = [
  { id: "basket-default", name: "默认资源篮", isDefault: true, questionIds: ["question-1"] },
  { id: "basket-other", name: "其他资源篮", isDefault: false, questionIds: [] },
  { id: "basket-third", name: "第三个资源篮", isDefault: false, questionIds: [] },
];

describe("QuestionBasketModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      teacher: { id: "teacher-1", schoolId: "school-1", subject: "数学" } as Teacher,
      loading: false,
      error: null,
    });
    vi.mocked(basketService.listBasketsForQuestion).mockResolvedValue([
      { ...baskets[0], teacherId: "teacher-1", materialIds: [], createdAt: "", updatedAt: "" },
    ]);
    vi.mocked(basketService.updateQuestionBaskets).mockResolvedValue({
      addedBasketIds: ["basket-other", "basket-third"],
      removedBasketIds: ["basket-default"],
    });
  });

  it("shows the full question on the left and pre-checks baskets already containing it", async () => {
    render(
      <QuestionBasketModal
        open
        question={question}
        baskets={baskets}
        onClose={() => undefined}
      />,
    );

    expect(await screen.findByText("关于数列的测试题")).toBeInTheDocument();
    expect(screen.getByText("由递推公式可得")).toBeInTheDocument();
    expect(screen.getByText("总结内容")).toBeInTheDocument();
    expect(screen.getByText("选项四")).toBeInTheDocument();

    const defaultCheckbox = await screen.findByRole("checkbox", { name: "选择资源篮 默认资源篮" });
    await waitFor(() => expect(defaultCheckbox).toBeChecked());
    expect(screen.getByRole("checkbox", { name: "选择资源篮 其他资源篮" })).not.toBeChecked();
    expect(basketService.listBasketsForQuestion).toHaveBeenCalledWith("teacher-1", "question-1");
    expect(screen.getByRole("button", { name: "确认" })).toBeEnabled();
  });

  it("batch adds and removes baskets only when confirm is clicked", async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    render(
      <QuestionBasketModal
        open
        question={question}
        baskets={baskets}
        onClose={onClose}
        onSaved={onSaved}
      />,
    );

    const defaultCheckbox = await screen.findByRole("checkbox", { name: "选择资源篮 默认资源篮" });
    await waitFor(() => expect(defaultCheckbox).toBeChecked());
    fireEvent.click(defaultCheckbox);
    fireEvent.click(screen.getByRole("checkbox", { name: "选择资源篮 其他资源篮" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "选择资源篮 第三个资源篮" }));

    expect(basketService.updateQuestionBaskets).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "确认" }));

    await waitFor(() => expect(basketService.updateQuestionBaskets).toHaveBeenCalledWith(
      "teacher-1",
      "question-1",
      ["basket-other", "basket-third"],
      ["basket-default"],
    ));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("已加入 2 个资源篮，并从 1 个资源篮移出");
  });

  it("closes without calling the batch endpoint when nothing changed", async () => {
    const onClose = vi.fn();
    render(
      <QuestionBasketModal
        open
        question={question}
        baskets={baskets}
        onClose={onClose}
      />,
    );

    const defaultCheckbox = await screen.findByRole("checkbox", { name: "选择资源篮 默认资源篮" });
    await waitFor(() => expect(defaultCheckbox).toBeChecked());
    fireEvent.click(screen.getByRole("button", { name: "确认" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(basketService.updateQuestionBaskets).not.toHaveBeenCalled();
  });

  it("shows an empty state when no baskets exist", async () => {
    render(
      <QuestionBasketModal
        open
        question={question}
        baskets={[]}
        onClose={() => undefined}
      />,
    );
    expect(await screen.findByText("您还没有资源篮，请先到资源篮页面创建")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "确认" })).toBeDisabled();
  });

  it("surfaces membership load failures with a retry action", async () => {
    vi.mocked(basketService.listBasketsForQuestion)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce([
        { ...baskets[0], teacherId: "teacher-1", materialIds: [], createdAt: "", updatedAt: "" },
      ]);

    render(
      <QuestionBasketModal
        open
        question={question}
        baskets={baskets}
        onClose={() => undefined}
      />,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("加载资源篮包含情况失败");
    expect(screen.getByRole("button", { name: "确认" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /重试/ }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "选择资源篮 默认资源篮" })).toBeChecked());
    expect(screen.getByRole("button", { name: "确认" })).toBeEnabled();
  });

  it("reports update failures without closing", async () => {
    const onClose = vi.fn();
    vi.mocked(basketService.updateQuestionBaskets).mockRejectedValueOnce(new Error("保存失败原因"));
    render(
      <QuestionBasketModal
        open
        question={question}
        baskets={baskets}
        onClose={onClose}
      />,
    );

    const other = await screen.findByRole("checkbox", { name: "选择资源篮 其他资源篮" });
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "选择资源篮 默认资源篮" })).toBeChecked());
    fireEvent.click(other);
    fireEvent.click(screen.getByRole("button", { name: "确认" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("更新资源篮失败", "保存失败原因"));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("BasketCountBadge", () => {
  it("shows the containing basket count and lists basket names on hover and focus", () => {
    render(<BasketCountBadge baskets={["默认资源篮", "函数训练"]} />);
    const badge = screen.getByLabelText("包含该题的资源篮（2）：默认资源篮、函数训练");
    expect(badge).toHaveTextContent("2");
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    fireEvent.mouseEnter(badge);
    expect(screen.getByRole("tooltip")).toHaveTextContent("默认资源篮、函数训练");
    fireEvent.mouseLeave(badge);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    fireEvent.focus(badge);
    expect(screen.getByRole("tooltip")).toHaveTextContent("包含该题的资源篮：默认资源篮、函数训练");
    fireEvent.blur(badge);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("explains when no basket contains the question", () => {
    render(<BasketCountBadge baskets={[]} />);
    const badge = screen.getByLabelText("暂无资源篮包含该题");
    expect(badge).toHaveTextContent("0");
    fireEvent.mouseEnter(badge);
    expect(screen.getByRole("tooltip")).toHaveTextContent("暂无资源篮包含该题");
  });
});
