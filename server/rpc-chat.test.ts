// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { DatabaseStore } from "./database.js";
import { invokeRpc } from "./rpc.js";
import type { AppState, SessionUser, TeacherRecord } from "./types.js";
import type { ChatConversation, ChatMessage, ChatOverview } from "../src/types/chat.js";

function teacher(id: string, schoolId: string | null, subject: string, extra: Partial<TeacherRecord> = {}): TeacherRecord {
  return { id, schoolId, subject, name: id, status: "active", role: "teacher", roles: [],
    affiliations: [], currentAffiliationId: null, email: id + "@example.com", ...extra } as TeacherRecord;
}
function fixture() {
  const state: AppState = {
    teachers: [
      teacher("a", "s1", "数学"), teacher("b", "s1", "语文"), teacher("c", "s2", "数学"),
      teacher("d", "s2", "语文"), teacher("e", "s1", "数学", { accountDisabled: true }),
      teacher("f", null, "数学"),
    ],
    currentTeacherId: null,
    schools: [{ id: "s1", name: "第一中学" }],
    prepGroups: [{ id: "g1", name: "备课组", schoolId: "s1", memberIds: ["a", "b", "e"] }],
  };
  let persisted = state;
  const store = {
    loadState: vi.fn(() => persisted),
    saveState: vi.fn((_before: AppState, next: AppState) => { persisted = next; }),
  } as unknown as DatabaseStore;
  const call = <T>(id: string | null, method: string, args: unknown[] = []) =>
    invokeRpc(store, id ? { teacherId: id, userId: id, csrfToken: "csrf" } as SessionUser : null, "chat", method, args) as Promise<T>;
  return { call, state: () => persisted };
}
describe("communication RPC", () => {
  it("limits contact directory and returns no private teacher fields", async () => {
    const { call } = fixture();
    const result = await call<ChatOverview>("a", "getOverview", [{ id: "d" }]);
    expect(result.contacts.map(c => c.id).sort()).toEqual(["b", "c", "f"]);
    expect(result.contacts[0]).toEqual({ id: "b", name: "b" });
    expect(result.groups.map(g => g.id)).toContain("prepGroups:g1");
    await expect(call(null, "getOverview")).rejects.toThrow("请先登录");
    await expect(call("e", "getOverview")).rejects.toThrow("不可使用");
    expect((await call<ChatOverview>("f", "getOverview")).contacts.map(c => c.id)).toContain("a");
  });

  it("persists both directions of a private chat and rejects unrelated access", async () => {
    const { call } = fixture();
    await expect(call("a", "createConversation", [{ kind: "direct", memberIds: ["d"] }])).rejects.toThrow("有效联系人");
    const conversation = await call<ChatConversation>("a", "createConversation", [{ kind: "direct", memberIds: ["b"] }]);
    expect((await call<ChatConversation>("b", "createConversation", [{ kind: "direct", memberIds: ["a"] }])).id).toBe(conversation.id);
    await call("a", "sendMessage", [conversation.id, " 你好 ", { id: "c" }]);
    await call("b", "sendMessage", [conversation.id, "你好"]);
    const messages = await call<ChatMessage[]>("b", "listMessages", [conversation.id]);
    expect(messages.map(m => [m.senderId, m.text])).toEqual([["a", "你好"], ["b", "你好"]]);
    expect((await call<ChatOverview>("b", "getOverview")).conversations[0].name).toBe("a");
    expect((await call<ChatOverview>("c", "getOverview")).conversations).toHaveLength(0);
    await expect(call("c", "listMessages", [conversation.id])).rejects.toThrow("无权访问");
    await expect(call("c", "sendMessage", [conversation.id, "hi"])).rejects.toThrow("无权访问");
    await expect(call("a", "sendMessage", [conversation.id, "   "])).rejects.toThrow();
  });

  it("supports automatic groups, personal folders, pinning and private topics", async () => {
    const { call, state } = fixture();
    const group = await call<ChatConversation>("a", "createConversation", [{ kind: "group", groupId: "prepGroups:g1" }]);
    expect(group.memberIds).toEqual(["a", "b"]);
    expect((await call<ChatConversation>("b", "createConversation", [{ kind: "group", groupId: "prepGroups:g1" }])).id).toBe(group.id);
    await call("a", "setPinned", ["b", true]);
    await call("a", "createPersonalGroup", ["我的分组", ["b", "c"]]);
    const overview = await call<ChatOverview>("a", "getOverview");
    expect(overview.pinnedIds).toEqual(["b"]);
    expect(overview.groups[0]).toMatchObject({ personal: true, name: "我的分组", memberIds: ["b", "c"] });
    const topic = await call<ChatConversation>("a", "createConversation", [{ kind: "topic", name: "教研讨论", memberIds: ["c"] }]);
    expect(topic.kind).toBe("topic");
    await expect(call("b", "listMessages", [topic.id])).rejects.toThrow("无权访问");
    await call("b", "deletePersonalGroup", [overview.groups[0].id]);
    expect((await call<ChatOverview>("a", "getOverview")).groups[0].personal).toBe(true);
    await call("a", "deletePersonalGroup", [overview.groups[0].id]);
    expect((await call<ChatOverview>("a", "getOverview")).groups.some(g => g.personal)).toBe(false);
    await call("a", "setPinned", ["b", false]);
    expect((await call<ChatOverview>("a", "getOverview")).pinnedIds).toEqual([]);
    state().prepGroups = [{ id: "g1", name: "备课组", schoolId: "s1", memberIds: ["a"] }];
    await expect(call("b", "listMessages", [group.id])).rejects.toThrow("无权访问");
  });
});
