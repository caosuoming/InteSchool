import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, MessagesSquare, Pin, Plus, Send, Trash2, Users } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { chatService } from "@/services/chat";
import type { ChatContact, ChatConversation, ChatMessage, ChatOverview } from "@/types/chat";

type Tab = "messages" | "contacts" | "topics";
type Editor = "group" | "topic" | "personal";
const tabs: { id: Tab; label: string }[] = [
  { id: "messages", label: "信息" }, { id: "contacts", label: "联系人" }, { id: "topics", label: "话题" },
];

function ChatPanel({ teacherId }: { teacherId: string }) {
  const [tab, setTab] = useState<Tab>("messages");
  const [overview, setOverview] = useState<ChatOverview | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [name, setName] = useState("");
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [hasOlder, setHasOlder] = useState(true);
  const [search, setSearch] = useState("");
  const current = useRef<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const refresh = useCallback(async () => setOverview(await chatService.getOverview()), []);
  const fail = (err: unknown) => setError(err instanceof Error ? err.message : "操作失败");
  useEffect(() => {
    let live = true;
    const load = () => chatService.getOverview().then(v => { if (live) setOverview(v); }).catch(e => { if (live) fail(e); });
    void load();
    const timer = window.setInterval(load, 10000);
    return () => { live = false; window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (!selected) return;
    let live = true;
    const load = () => chatService.listMessages(selected).then(v => {
      if (live) setMessages(v);
    }).catch(e => { if (live) fail(e); });
    void load();
    const timer = window.setInterval(load, 4000);
    return () => { live = false; window.clearInterval(timer); };
  }, [selected]);
  const lastId = messages.at(-1)?.id;
  useEffect(() => { bottom.current?.scrollIntoView?.({ block: "nearest" }); }, [lastId]);
  const choose = (id: string, kind: ChatConversation["kind"]) => {
    setTab(kind === "topic" ? "topics" : "messages");
    setEditor(null);
    if (current.current === id) return;
    current.current = id;
    setSelected(id);
    setMessages([]);
    setOlder([]);
    setHasOlder(true);
    setDraft("");
  };
  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await fn(); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const create = (input: Parameters<typeof chatService.createConversation>[0]) => run(async () => {
    const c = await chatService.createConversation(input);
    await refresh();
    choose(c.id, c.kind);
  });
  const openEditor = (kind: Editor) => {
    setEditor(kind); setName(""); setMemberIds([]); setSearch("");
  };
  const active = overview?.conversations.find(c => c.id === selected);
  const visibleContacts = overview?.contacts.filter(c => c.name.includes(search.trim())) || [];
  const contactRow = (contact: ChatContact) => (
    <div key={contact.id} className="flex items-center gap-2 px-2 py-1">
      <button className="flex-1 min-w-0 text-left truncate hover:text-teal-700" onClick={() => void create({ kind: "direct", memberIds: [contact.id] })}>{contact.name}</button>
      <button aria-label={overview?.pinnedIds.includes(contact.id) ? "取消置顶" : "置顶联系人"} title="置顶联系人"
        className={overview?.pinnedIds.includes(contact.id) ? "text-teal-700" : "text-ink-400"}
        onClick={() => void run(async () => { await chatService.setPinned(contact.id, !overview?.pinnedIds.includes(contact.id)); await refresh(); })}>
        <Pin className="w-4 h-4" />
      </button>
    </div>
  );
  return (
    <div className="space-y-3">
      {error && <div role="alert" className="rounded bg-red-50 text-red-700 px-3 py-2 text-sm">{error}</div>}
      <div className="flex gap-2 border-b border-ink-100">
        {tabs.map(t => <button key={t.id} onClick={() => { setTab(t.id); setEditor(null); setSearch(""); }}
          className={"px-4 py-2 text-sm " + (tab === t.id ? "border-b-2 border-teal-600 text-teal-700 font-medium" : "text-ink-500")}>{t.label}</button>)}
      </div>
      {!overview ? <p className="text-sm text-ink-500">正在加载通信中心…</p> : (
        <div className="grid grid-cols-1 sm:grid-cols-[220px_minmax(0,1fr)] gap-3 min-h-[420px]">
          <div className="border border-ink-100 rounded-lg p-2 overflow-auto max-h-[480px] space-y-2">
            {tab === "contacts" ? <>
              <Button size="sm" variant="ghost" onClick={() => openEditor("personal")}><Plus className="w-4 h-4" />个人分组</Button>
              <input aria-label="搜索联系人" placeholder="搜索联系人" value={search} onChange={e => setSearch(e.target.value)} className="w-full border border-ink-200 rounded px-2 py-1 text-sm" />
              {overview.pinnedIds.length > 0 && <div>
                <p className="text-xs font-medium text-ink-500 px-2">置顶联系人</p>
                {visibleContacts.filter(c => overview.pinnedIds.includes(c.id)).map(contactRow)}
              </div>}
              {overview.groups.map(g => <details key={g.id} open={g.personal || undefined}>
                <summary className="cursor-pointer text-sm font-medium px-2 py-1">{g.name}（{g.memberIds.length}）</summary>
                <div className="flex gap-1 px-2">
                  <Button size="sm" variant="ghost" disabled={busy || !g.memberIds.length || g.memberIds.length > 200} onClick={() => void create({ kind: "group", groupId: g.id })}>创建群聊</Button>
                  {g.personal && <button title="删除个人分组" aria-label="删除个人分组" onClick={() => void run(async () => { await chatService.deletePersonalGroup(g.id); await refresh(); })}><Trash2 className="w-4 h-4 text-ink-400" /></button>}
                </div>
                {visibleContacts.filter(c => g.memberIds.includes(c.id) && !overview.pinnedIds.includes(c.id)).map(contactRow)}
              </details>)}
              {!overview.contacts.length && <p className="text-sm text-ink-500 p-2">暂无可联系的教师</p>}
            </> : <>
              <Button size="sm" variant="ghost" onClick={() => openEditor(tab === "topics" ? "topic" : "group")}>
                <Plus className="w-4 h-4" />{tab === "topics" ? "新建话题" : "新建群聊"}
              </Button>
              {overview.conversations.filter(c => (tab === "topics") === (c.kind === "topic")).map(c =>
                <button key={c.id} onClick={() => choose(c.id, c.kind)} className={"block w-full text-left rounded p-2 " + (selected === c.id ? "bg-teal-50 text-teal-800" : "hover:bg-mist")}>
                  <div className="font-medium truncate text-sm">{c.name}</div>
                  <div className="truncate text-xs text-ink-500">{c.lastMessage?.text || "暂无信息"}</div>
                </button>
              )}
              {!overview.conversations.some(c => (tab === "topics") === (c.kind === "topic")) && <p className="text-sm text-ink-500 p-2">暂无会话</p>}
            </>}
          </div>
          <div className="min-w-0 border border-ink-100 rounded-lg p-3 flex flex-col">
            {editor ? <form className="flex flex-col gap-3" onSubmit={e => {
              e.preventDefault();
              if (editor === "personal") void run(async () => { await chatService.createPersonalGroup(name, memberIds); await refresh(); setEditor(null); });
              else void create({ kind: editor, name, memberIds });
            }}>
              <h4 className="font-medium">{editor === "personal" ? "新建个人分组" : editor === "topic" ? "新建话题" : "新建群聊"}</h4>
              <input aria-label="名称" required maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="输入名称" className="border border-ink-200 rounded px-3 py-2" />
              <input aria-label="筛选成员" placeholder="筛选成员" value={search} onChange={e => setSearch(e.target.value)} className="border border-ink-200 rounded px-3 py-2" />
              <div className="overflow-auto max-h-56 space-y-2">
                {visibleContacts.map(c => <label key={c.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={memberIds.includes(c.id)} onChange={e => setMemberIds(ids => e.target.checked ? [...ids, c.id] : ids.filter(id => id !== c.id))} />{c.name}
                </label>)}
              </div>
              <div className="flex gap-2"><Button type="submit" variant="gold" disabled={busy || !name.trim() || !memberIds.length || memberIds.length > 200}>创建（{memberIds.length}）</Button>
                <Button type="button" variant="ghost" onClick={() => setEditor(null)}>取消</Button></div>
            </form> : active && tab !== "contacts" && ((tab === "topics") === (active.kind === "topic")) ? <>
              <h4 className="font-medium border-b border-ink-100 pb-2">{active.name}{active.kind !== "direct" && <span className="ml-2 text-xs text-ink-400">{active.memberIds.length} 人</span>}</h4>
              <div className="flex-1 overflow-auto h-80 max-h-80 space-y-3 py-3">
                {hasOlder && messages.length === 100 && <button className="w-full text-xs text-teal-700" onClick={() => void run(async () => {
                  const first = older[0]?.id || messages[0]?.id;
                  const more = await chatService.listMessages(active.id, first);
                  if (current.current !== active.id) return;
                  setOlder(items => [...more, ...items]); setHasOlder(more.length === 100);
                })}>加载更早的信息</button>}
                {Array.from(new Map([...older, ...messages].map(m => [m.id, m])).values()).map(m =>
                  <div key={m.id} className={"flex flex-col " + (m.senderId === teacherId ? "items-end" : "items-start")}>
                    <span className="text-xs text-ink-400">{m.senderName} · {new Date(m.createdAt).toLocaleString()}</span>
                    <div className={"whitespace-pre-wrap break-words max-w-[90%] px-3 py-2 rounded-lg text-sm " + (m.senderId === teacherId ? "bg-teal-100 text-teal-900" : "bg-mist text-ink-900")}>{m.text}</div>
                  </div>
                )}
                {!messages.length && <p className="text-sm text-ink-400 text-center">暂无信息，开始交流吧</p>}
                <div ref={bottom} />
              </div>
              <form className="flex gap-2 items-end" onSubmit={e => {
                e.preventDefault();
                void run(async () => {
                  const message = await chatService.sendMessage(active.id, draft);
                  if (current.current === active.id) { setDraft(""); setMessages(items => [...items.filter(m => m.id !== message.id), message]); }
                  await refresh();
                });
              }}>
                <textarea rows={2} maxLength={4000} aria-label="输入信息" value={draft} onChange={e => setDraft(e.target.value)} placeholder="输入信息…" className="flex-1 min-w-0 border border-ink-200 rounded px-2 py-1 resize-none text-sm" />
                <Button type="submit" variant="gold" disabled={busy || !draft.trim()}><Send className="w-4 h-4" />发送</Button>
              </form>
            </> : <div className="flex-1 flex flex-col items-center justify-center text-ink-400 gap-2"><Users className="w-8 h-8" /><p className="text-sm">选择联系人或会话，开始交流</p></div>}
          </div>
        </div>
      )}
    </div>
  );
}

export function CommunicationCenter({ teacherId }: { teacherId: string }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <>
    <button type="button" aria-label="通信中心" title="通信中心" onClick={() => setOpen(true)} className="relative inline-flex items-center gap-2 rounded-lg px-3 py-2 bg-ink-900 text-gold-400 hover:bg-ink-800">
      <MessageCircle className="w-5 h-5" /><MessagesSquare className="absolute left-5 top-1 w-3 h-3 bg-ink-900 rounded" />
      <span className="text-sm text-paper">通信中心</span>
    </button>
    <Modal open={open} onClose={close} title="通信中心" size="xl">
      {open && <ChatPanel key={teacherId} teacherId={teacherId} />}
    </Modal>
  </>;
}
