export interface ChatContact {
  id: string;
  name: string;
}
export interface ChatContactGroup {
  id: string;
  name: string;
  memberIds: string[];
  personal?: boolean;
}
export interface ChatConversation {
  id: string;
  kind: "direct" | "group" | "topic";
  name: string;
  memberIds: string[];
  automaticGroupId?: string;
  createdAt: string;
}
export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
}
export interface ChatOverview {
  contacts: ChatContact[];
  groups: ChatContactGroup[];
  pinnedIds: string[];
  conversations: (ChatConversation & { lastMessage?: ChatMessage })[];
}
