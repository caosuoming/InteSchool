import { rpcCall } from "./api";
import type { ChatConversation, ChatMessage, ChatOverview } from "@/types/chat";

export const chatService = {
  getOverview: () => rpcCall<ChatOverview>("chat", "getOverview", [null]),
  createConversation: (input: { kind: ChatConversation["kind"]; name?: string; memberIds?: string[]; groupId?: string }) =>
    rpcCall<ChatConversation>("chat", "createConversation", [input, null]),
  listMessages: (id: string, beforeId?: string) => rpcCall<ChatMessage[]>("chat", "listMessages", [id, null, beforeId]),
  sendMessage: (id: string, text: string) => rpcCall<ChatMessage>("chat", "sendMessage", [id, text, null]),
  setPinned: (id: string, pinned: boolean) => rpcCall<void>("chat", "setPinned", [id, pinned, null]),
  createPersonalGroup: (name: string, ids: string[]) => rpcCall<void>("chat", "createPersonalGroup", [name, ids, null]),
  deletePersonalGroup: (id: string) => rpcCall<void>("chat", "deletePersonalGroup", [id, null]),
};
