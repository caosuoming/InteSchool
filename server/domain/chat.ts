import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { ChatContactGroup, ChatConversation, ChatMessage, ChatOverview } from "../../src/types/chat.js";
import type { TeacherRecord } from "../types.js";
import { db } from "../runtime-db.js";

interface Preferences {
  id: string;
  pinnedIds: string[];
  groups: ChatContactGroup[];
}
const idSchema = z.string().min(1).max(200);
const nameSchema = z.string().trim().min(1).max(80);
const memberSchema = z.array(idSchema).min(1).max(200);
const records = <T>(key: string): T[] => db.read(key) || [];

function enabled(teacher: TeacherRecord) {
  return !teacher.accountDisabled && (teacher.status === "active" ||
    teacher.affiliations?.some(a => a.status === "active" && !a.platformContext));
}
function identities(teacher: TeacherRecord) {
  const affiliations = (teacher.affiliations || []).filter(a => a.status === "active" && !a.platformContext);
  return affiliations.length ? affiliations : teacher.status === "active" && !(teacher.affiliations || []).length
    ? [teacher] : [];
}
function subjects(teacher: TeacherRecord) {
  return new Set(identities(teacher).flatMap(a =>
    [a.subject, ...(Array.isArray(a.subjects) ? a.subjects : [])].filter((s): s is string => typeof s === "string" && !!s)));
}
function schools(teacher: TeacherRecord) {
  return new Set(identities(teacher).map(a => a.schoolId).filter((s): s is string => typeof s === "string" && !!s));
}
function preferences(teacher: TeacherRecord): Preferences {
  return records<Preferences>("chatPreferences").find(p => p.id === teacher.id) ||
    { id: teacher.id, pinnedIds: [], groups: [] };
}
function savePreferences(pref: Preferences) {
  db.update("chatPreferences", (items: Preferences[] = []) => [...items.filter(p => p.id !== pref.id), pref]);
}
function directory(teacher: TeacherRecord) {
  if (!enabled(teacher)) throw new Error("当前账号不可使用通信中心");
  const others = records<TeacherRecord>("teachers").filter(t => t.id !== teacher.id && enabled(t));
  const groups: ChatContactGroup[] = [];
  function add(id: string, name: string, memberIds: string[]) {
    const members = new Set(memberIds);
    const visible = others.filter(t => members.has(t.id)).map(t => t.id);
    if (visible.length) groups.push({ id, name, memberIds: visible });
  }
  for (const schoolId of schools(teacher)) {
    const school = records<{id: string; name: string}>("schools").find(s => s.id === schoolId);
    add("school:" + schoolId, "同校 · " + (school?.name || "学校"), others.filter(t => schools(t).has(schoolId)).map(t => t.id));
  }
  for (const subject of subjects(teacher)) {
    add("subject:" + subject, "同学科 · " + subject, others.filter(t => subjects(t).has(subject)).map(t => t.id));
  }
  for (const collection of ["subjectGroups", "prepGroups"]) {
    for (const group of records<{id: string; name: string; schoolId: string; memberIds: string[]; leaderId?: string}> (collection)) {
      const ids = [...(group.memberIds || []), ...(group.leaderId ? [group.leaderId] : [])];
      if (schools(teacher).has(group.schoolId) && ids.includes(teacher.id)) {
        add(collection + ":" + group.id, "同组 · " + group.name, ids.filter(id => others.some(t => t.id === id && schools(t).has(group.schoolId))));
      }
    }
  }
  const visible = new Set(groups.flatMap(g => g.memberIds));
  const contacts = others.filter(t => visible.has(t.id)).map(t => ({ id: t.id, name: t.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  const pref = preferences(teacher);
  return {
    contacts,
    groups: [...pref.groups.map(g => ({ ...g, memberIds: g.memberIds.filter(id => visible.has(id)) })), ...groups],
    pinnedIds: pref.pinnedIds.filter(id => visible.has(id)),
  };
}
function canAccess(conversation: ChatConversation, teacher: TeacherRecord, groups?: ChatContactGroup[]) {
  if (!enabled(teacher) || !conversation.memberIds.includes(teacher.id)) return false;
  if (!conversation.automaticGroupId) return true;
  return (groups || directory(teacher).groups).some(g => !g.personal && g.id === conversation.automaticGroupId);
}
function conversationFor(id: string, teacher: TeacherRecord) {
  const conversation = records<ChatConversation>("chatConversations").find(c => c.id === id);
  if (!conversation || !canAccess(conversation, teacher)) throw new Error("会话不存在或无权访问");
  return conversation;
}
export const chatService = {
  async getOverview(teacher: TeacherRecord): Promise<ChatOverview> {
    const info = directory(teacher);
    const conversations = records<ChatConversation>("chatConversations").filter(c => canAccess(c, teacher, info.groups));
    const allowedIds = new Set(conversations.map(c => c.id));
    const last = new Map<string, ChatMessage>();
    for (const msg of records<ChatMessage>("chatMessages")) {
      if (!allowedIds.has(msg.conversationId)) continue;
      if (!last.has(msg.conversationId) || last.get(msg.conversationId)!.createdAt <= msg.createdAt) last.set(msg.conversationId, msg);
    }
    return { ...info, conversations: conversations.map(c => ({
      ...c,
      name: c.kind === "direct" ? records<TeacherRecord>("teachers").find(t => t.id === c.memberIds.find(id => id !== teacher.id))?.name || "联系人" : c.name,
      lastMessage: last.get(c.id),
    })).sort((a, b) => (b.lastMessage?.createdAt || b.createdAt).localeCompare(a.lastMessage?.createdAt || a.createdAt)) };
  },
  async createConversation(input: unknown, teacher: TeacherRecord): Promise<ChatConversation> {
    const data = z.object({
      kind: z.enum(["direct", "group", "topic"]),
      name: nameSchema.optional(),
      memberIds: memberSchema.optional(),
      groupId: idSchema.optional(),
    }).parse(input);
    const info = directory(teacher);
    const group = data.groupId ? info.groups.find(g => g.id === data.groupId) : undefined;
    if (data.groupId && (!group || data.kind !== "group")) throw new Error("分组不存在");
    const ids = [...new Set(group?.memberIds || data.memberIds || [])];
    if (!ids.length || ids.length > 200 || ids.some(id => !info.contacts.some(c => c.id === id))) throw new Error("请选择有效联系人（最多200人）");
    if (data.kind === "direct" && ids.length !== 1) throw new Error("私聊只能选择一位联系人");
    const memberIds = [...ids, teacher.id].sort();
    const automaticGroupId = group && !group.personal ? group.id : undefined;
    const existing = records<ChatConversation>("chatConversations").find(c =>
      c.kind === data.kind && (data.kind === "direct" || (automaticGroupId && c.automaticGroupId === automaticGroupId))
      && JSON.stringify(c.memberIds) === JSON.stringify(memberIds));
    if (existing) return existing;
    const conversation: ChatConversation = {
      id: randomUUID(), kind: data.kind, name: group?.name || data.name || (data.kind === "direct" ? "私聊" : "群聊"),
      memberIds, automaticGroupId, createdAt: new Date().toISOString(),
    };
    db.update("chatConversations", (items: ChatConversation[] = []) => [...items, conversation]);
    return conversation;
  },
  async listMessages(conversationId: string, teacher: TeacherRecord, beforeId?: string): Promise<ChatMessage[]> {
    conversationFor(idSchema.parse(conversationId), teacher);
    const messages = records<ChatMessage>("chatMessages").filter(m => m.conversationId === conversationId);
    const end = beforeId ? messages.findIndex(m => m.id === beforeId) : messages.length;
    if (end < 0) throw new Error("消息不存在");
    return messages.slice(Math.max(0, end - 100), end);
  },
  async sendMessage(conversationId: string, text: string, teacher: TeacherRecord): Promise<ChatMessage> {
    conversationFor(idSchema.parse(conversationId), teacher);
    const previous = records<ChatMessage>("chatMessages").filter(m => m.conversationId === conversationId).at(-1);
    const createdAt = new Date(Math.max(Date.now(), previous ? Date.parse(previous.createdAt) + 1 : 0)).toISOString();
    const message: ChatMessage = { id: randomUUID(), conversationId, senderId: teacher.id, senderName: teacher.name,
      text: z.string().trim().min(1).max(4000).parse(text), createdAt };
    db.update("chatMessages", (items: ChatMessage[] = []) => [...items, message]);
    return message;
  },
  async setPinned(contactId: string, pinned: boolean, teacher: TeacherRecord) {
    if (!directory(teacher).contacts.some(c => c.id === idSchema.parse(contactId))) throw new Error("联系人不存在");
    const pref = preferences(teacher);
    const ids = pref.pinnedIds.filter(id => id !== contactId);
    if (z.boolean().parse(pinned)) ids.unshift(contactId);
    savePreferences({ ...pref, pinnedIds: ids });
  },
  async createPersonalGroup(name: string, memberIds: string[], teacher: TeacherRecord) {
    const info = directory(teacher);
    const ids = [...new Set(memberSchema.parse(memberIds))];
    if (ids.some(id => !info.contacts.some(c => c.id === id))) throw new Error("联系人不存在");
    const pref = preferences(teacher);
    savePreferences({ ...pref, groups: [{ id: randomUUID(), name: nameSchema.parse(name), memberIds: ids, personal: true }, ...pref.groups] });
  },
  async deletePersonalGroup(groupId: string, teacher: TeacherRecord) {
    directory(teacher);
    const pref = preferences(teacher);
    savePreferences({ ...pref, groups: pref.groups.filter(g => g.id !== idSchema.parse(groupId)) });
  },
};
