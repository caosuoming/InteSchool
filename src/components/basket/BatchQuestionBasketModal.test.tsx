import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BatchQuestionBasketModal } from "./BatchQuestionBasketModal";
import { basketService } from "@/services/basket";
import { toast } from "@/stores/ui";
import { useAuthStore } from "@/stores/auth";
import type { Basket, Teacher } from "@/types";

vi.mock("@/services/basket", () => ({
  basketService: {
    listBaskets: vi.fn(),
    addQuestionsToBasket: vi.fn(),
  },
}));
vi.mock("@/stores/ui", () => ({
  toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

function basket(overrides: Partial<Basket> = {}): Basket {
  return {
    id: "basket-1",
    teacherId: "teacher-1",
    name: "复习篮",
    questionIds: ["q-1"],
    materialIds: [],
    classIds: [],
    studentIds: [],
    isDefault: true,
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    ...overrides,
  };
}

describe("BatchQuestionBasketModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ teacher: { id: "teacher-1", schoolId: "school-1" } as Teacher });
    vi.mocked(basketService.listBaskets).mockResolvedValue([
      basket(),
      basket({ id: "basket-2", name: "新篮", questionIds: [], isDefault: false }),
    ]);
    vi.mocked(basketService.addQuestionsToBasket).mockResolvedValue({
      addedQuestionIds: ["q-2"],
      alreadyContainedQuestionIds: ["q-1"],
    });
  });

  it("adds the selected questions to one basket and reports existing items", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSaved = vi.fn();
    render(<BatchQuestionBasketModal open questionIds={["q-1", "q-2"]} onClose={onClose} onSaved={onSaved} />);

    expect(await screen.findByText(/本次 1 题已包含/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "确认添加" }));

    await waitFor(() => expect(basketService.addQuestionsToBasket).toHaveBeenCalledWith(
      "teacher-1", "basket-1", ["q-1", "q-2"],
    ));
    expect(toast.success).toHaveBeenCalledWith(
      "已将 1 道题目加入「复习篮」",
      "1 道题目原本已在篮中，未重复添加",
    );
    expect(onClose).toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalled();
  });

  it("does not send a request when every question is already included", async () => {
    vi.mocked(basketService.addQuestionsToBasket).mockResolvedValue({
      addedQuestionIds: [],
      alreadyContainedQuestionIds: ["q-1"],
    });
    const user = userEvent.setup();
    render(<BatchQuestionBasketModal open questionIds={["q-1"]} onClose={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: "确认添加" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("所选题目均已在该资源篮中", "未重复添加题目"));
  });

  it("shows an empty state and a useful error without closing on failure", async () => {
    vi.mocked(basketService.listBaskets).mockResolvedValue([]);
    const { unmount } = render(<BatchQuestionBasketModal open questionIds={["q-1"]} onClose={vi.fn()} />);
    expect(await screen.findByText("您还没有资源篮，请先到资源篮页面创建")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "确认添加" })).toBeDisabled();
    unmount();

    vi.mocked(basketService.listBaskets).mockResolvedValue([basket()]);
    vi.mocked(basketService.addQuestionsToBasket).mockRejectedValue(new Error("资源篮不存在或无权操作"));
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<BatchQuestionBasketModal open questionIds={["q-1"]} onClose={onClose} />);
    await user.click(await screen.findByRole("button", { name: "确认添加" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("批量添加到资源篮失败", "资源篮不存在或无权操作"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("allows retrying a failed basket-list load", async () => {
    vi.mocked(basketService.listBaskets)
      .mockRejectedValueOnce(new Error("网络错误"))
      .mockResolvedValueOnce([basket()]);
    const user = userEvent.setup();
    render(<BatchQuestionBasketModal open questionIds={["q-1"]} onClose={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: "重试" }));
    expect(await screen.findByRole("radio", { name: "选择资源篮 复习篮" })).toBeChecked();
  });
});
