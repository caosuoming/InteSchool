import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommunicationCenter } from "./CommunicationCenter";
import { chatService } from "@/services/chat";
import type { ChatOverview } from "@/types/chat";

vi.mock("@/services/chat", () => ({
  chatService: {
    getOverview: vi.fn(), listMessages: vi.fn(), sendMessage: vi.fn(),
    createConversation: vi.fn(), setPinned: vi.fn(), createPersonalGroup: vi.fn(), deletePersonalGroup: vi.fn(),
  },
}));

const conversation = { id: "chat-1", kind: "direct" as const, name: "张老师", memberIds: ["a", "b"], createdAt: "2026-11-30T00:00:00Z" };
const overview: ChatOverview = {
  contacts: [{ id: "b", name: "张老师" }],
  groups: [{ id: "school:s", name: "同校 · 学校", memberIds: ["b"] }],
  pinnedIds: ["b"], conversations: [conversation],
};

describe("CommunicationCenter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(chatService.getOverview).mockResolvedValue(overview);
    vi.mocked(chatService.listMessages).mockResolvedValue([]);
  });

  it("opens the global chat and sends a message", async () => {
    const user = userEvent.setup();
    vi.mocked(chatService.sendMessage).mockResolvedValue({
      id: "m1", conversationId: "chat-1", senderId: "a", senderName: "李老师",
      text: "你好", createdAt: "2026-11-30T00:00:00Z",
    });
    render(<CommunicationCenter teacherId="a" />);
    await user.click(screen.getByRole("button", { name: "通信中心" }));
    await user.click(await screen.findByRole("button", { name: /张老师.*暂无信息/ }));
    await user.type(screen.getByRole("textbox", { name: "输入信息" }), "你好");
    await user.click(screen.getByRole("button", { name: "发送" }));
    await waitFor(() => expect(chatService.sendMessage).toHaveBeenCalledWith("chat-1", "你好"));
    expect(await screen.findByText("你好")).toBeInTheDocument();
  });

  it("shows pinned contacts and opens a direct chat", async () => {
    const user = userEvent.setup();
    vi.mocked(chatService.createConversation).mockResolvedValue(conversation);
    render(<CommunicationCenter teacherId="a" />);
    await user.click(screen.getByRole("button", { name: "通信中心" }));
    await user.click(screen.getByRole("button", { name: "联系人" }));
    expect(await screen.findByText("置顶联系人")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "张老师" }));
    await waitFor(() => expect(chatService.createConversation).toHaveBeenCalledWith({ kind: "direct", memberIds: ["b"] }));
    expect(await screen.findByRole("textbox", { name: "输入信息" })).toBeInTheDocument();
  });
});
