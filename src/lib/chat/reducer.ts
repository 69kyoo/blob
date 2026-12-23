import type { Conversation, Message, Reaction } from "../types";

// Pure state of every conversation. The store does the talking to the server; this file decides what wins.

/** Sent from here, not yet confirmed. `message.id` is negative until the server gives a real one. */
export type Pending = { message: Message & { nonce: string }; status: "sending" | "failed"; error?: string; /** Local link of the photo it carries. */ photo?: string };
/** A change shown before the server confirms it. Dropping it is the rollback. */
export type Overlay = { token: number; body?: string; deleted?: true; pinned?: boolean; /** My reactions being added or taken back. */ react?: Record<string, boolean> };
export type Thread = {
  /** idle: nothing loaded, live messages are not kept because they would leave a gap. */
  status: "idle" | "loading" | "ready" | "error";
  messages: Message[]; // oldest first, no gaps
  pending: Pending[];
  overlays: Record<number, Overlay>;
  hasMore: boolean;
  older: "idle" | "loading" | "error";
  /** Quoted messages outside the loaded range. null: gone. */
  originals: Record<number, Message | null>;
  /** Changes that arrived for rows a running request may still deliver in their old form. */
  late: Message[];
};
/** `loose`: opened by link but not part of the server's list, for example a chat nobody has written in yet. */
export type Item = Conversation & { loose?: true };
export type ChatState = {
  me: string;
  status: "loading" | "ready" | "error";
  items: Item[];
  threads: Record<string, Thread>;
  missing: Record<string, true>;
  /** A message to scroll to once its conversation is on screen. */
  target: { id: string; message: number } | null;
};

export type Action =
  | { type: "listing" }
  | { type: "listed"; items: Conversation[] }
  | { type: "list-failed" }
  | { type: "loose"; item: Conversation }
  | { type: "missing"; id: string }
  | { type: "look-again"; id: string }
  | { type: "gone"; id: string }
  | { type: "target"; target: ChatState["target"] }
  | { type: "prefs"; id: string; pinned: boolean; muted: boolean }
  | { type: "message"; op: "insert" | "update"; message: Message; reading?: boolean; replay?: boolean }
  | { type: "read"; id: string; upTo: number }
  | { type: "loading"; id: string }
  | { type: "loaded"; id: string; messages: Message[]; hasMore: boolean }
  | { type: "load-failed"; id: string }
  | { type: "older-loading"; id: string }
  | { type: "older"; id: string; messages: Message[]; hasMore: boolean }
  | { type: "older-failed"; id: string }
  | { type: "caught-up"; id: string; messages: Message[] }
  | { type: "refreshed"; id: string; messages: Message[] }
  | { type: "reset"; except: string | null }
  | { type: "originals"; id: string; found: Record<number, Message | null> }
  | { type: "queue"; id: string; pending: Pending }
  | { type: "send-failed"; id: string; nonce: string; error: string }
  | { type: "retry"; id: string; nonce: string }
  | { type: "discard"; id: string; nonce: string }
  | { type: "overlay"; id: string; message: number; overlay: Overlay }
  | { type: "settle"; id: string; message: number; token: number };

export const initial = (me: string): ChatState => ({ me, status: "loading", items: [], threads: {}, missing: {}, target: null });
export const emptyThread: Thread = {
  status: "idle", messages: [], pending: [], overlays: {}, hasMore: false, older: "idle", originals: {}, late: [],
};

/** The later version of one message. Deletion is final; otherwise the higher count of changes wins, then the last edit. Ties keep `a`. */
export function newer(a: Message, b: Message): Message {
  if (a.deleted_at) return a;
  if (b.deleted_at) return b;
  if ((a.rev ?? 0) !== (b.rev ?? 0)) return (b.rev ?? 0) > (a.rev ?? 0) ? b : a;
  const at = (m: Message) => (m.edited_at ? Date.parse(m.edited_at) : 0);
  return at(b) > at(a) ? b : a;
}

/** Merges rows by id, in id order. With `insert: false` unknown rows are ignored. Keeps the array when nothing changed. */
export function merge(into: Message[], rows: Message[], insert = true): Message[] {
  if (!rows.length) return into;
  const byId = new Map(into.map((m) => [m.id, m]));
  let changed = false;
  for (const m of rows) {
    const have = byId.get(m.id);
    if (!have && !insert) continue;
    const win = have ? newer(have, m) : m;
    if (win !== have) { byId.set(m.id, win); changed = true; }
  }
  return changed ? [...byId.values()].sort((a, b) => a.id - b.id) : into;
}

const lastId = (c: Conversation) => c.last_message?.id ?? 0;
const byRecency = (a: Item, b: Item) => Number(!!b.pinned) - Number(!!a.pinned) || Date.parse(b.last_message_at) - Date.parse(a.last_message_at) || lastId(b) - lastId(a);

function patchItem(s: ChatState, id: string, fn: (c: Item) => Item): ChatState {
  const i = s.items.findIndex((c) => c.id === id);
  if (i < 0) return s;
  const now = fn(s.items[i]!);
  if (now === s.items[i]) return s;
  const items = [...s.items];
  items[i] = now;
  return { ...s, items: now.last_message_at === s.items[i]!.last_message_at && now.pinned === s.items[i]!.pinned ? items : items.sort(byRecency) };
}
function patchThread(s: ChatState, id: string, fn: (t: Thread) => Thread): ChatState {
  const was = s.threads[id] ?? emptyThread;
  const now = fn(was);
  return now === was ? s : { ...s, threads: { ...s.threads, [id]: now } };
}

/** Drops pending sends the server has confirmed, whichever way the confirmation came. */
function confirm(pending: Pending[], rows: Message[], me: string): Pending[] {
  if (!pending.length) return pending;
  const done = new Set(rows.filter((m) => m.sender_id === me && m.nonce).map((m) => m.nonce));
  const left = pending.filter((p) => !done.has(p.message.nonce));
  return left.length === pending.length ? pending : left;
}

function onMessage(s: ChatState, a: Extract<Action, { type: "message" }>): ChatState {
  const m = a.message;
  const mine = m.sender_id === s.me;
  s = patchItem(s, m.conversation_id, (c) => {
    if (a.op === "update") {
      const last = c.last_message?.id === m.id ? newer(c.last_message, m) : c.last_message;
      // a counted unread message was deleted; a replayed one was already left out of the server's count
      const uncount = !a.replay && m.deleted_at && !mine && m.kind === "text" && m.id > c.last_read_id && c.unread > 0;
      return last === c.last_message && !uncount ? c : { ...c, last_message: last, unread: uncount ? c.unread - 1 : c.unread };
    }
    if (m.id <= lastId(c)) return c; // the list already knew, or the echo and the response both came
    const next: Item = { ...c, last_message: m, last_message_at: m.created_at };
    if ((mine && m.kind === "text") || a.reading) return { ...next, unread: 0, last_read_id: Math.max(c.last_read_id, m.id) };
    if (m.kind === "text" && !mine && !m.deleted_at && m.id > c.last_read_id) next.unread = Math.min(100, c.unread + 1);
    return next;
  });
  if (!s.threads[m.conversation_id]) return s;
  return patchThread(s, m.conversation_id, (t) => {
    const pending = confirm(t.pending, [m], s.me);
    const open = t.status === "ready" || t.status === "loading";
    const messages = open ? merge(t.messages, [m], a.op === "insert") : t.messages;
    const known = t.originals[m.id];
    const originals = known && newer(known, m) !== known ? { ...t.originals, [m.id]: m } : t.originals;
    const waiting = t.status === "loading" || t.older === "loading";
    const late = a.op === "update" && waiting && !t.messages.some((x) => x.id === m.id) ? [...t.late, m] : t.late;
    return pending === t.pending && messages === t.messages && originals === t.originals && late === t.late ? t
      : { ...t, pending, messages, originals, late };
  });
}

export function reduce(s: ChatState, a: Action): ChatState {
  switch (a.type) {
    case "listing": return s.status === "error" ? { ...s, status: "loading" } : s;
    case "list-failed": return s.status === "ready" ? s : { ...s, status: "error" };
    case "listed": {
      const local = new Map(s.items.map((c) => [c.id, c]));
      const items: Item[] = a.items.map((c) => {
        const had = local.get(c.id);
        local.delete(c.id);
        if (!had || had.last_read_id <= c.last_read_id) return c;
        // read here, but the server had not heard of it when it answered
        const unread = had.last_read_id >= lastId(c) ? 0 : lastId(had) === lastId(c) ? had.unread : c.unread;
        return { ...c, last_read_id: had.last_read_id, unread };
      });
      for (const c of local.values()) if (c.loose) items.push(c);
      return { ...s, status: "ready", items: items.sort(byRecency), missing: Object.fromEntries(Object.entries(s.missing).filter(([id]) => !items.some((c) => c.id === id))) };
    }
    case "loose": return s.items.some((c) => c.id === a.item.id) ? s : { ...s, items: [...s.items, { ...a.item, loose: true as const }].sort(byRecency) };
    case "missing": return { ...s, missing: { ...s.missing, [a.id]: true } };
    case "look-again": {
      if (!s.missing[a.id]) return s;
      const { [a.id]: _, ...missing } = s.missing;
      return { ...s, missing };
    }
    case "gone": {
      const { [a.id]: _, ...threads } = s.threads;
      return { ...s, items: s.items.filter((c) => c.id !== a.id), threads };
    }
    case "target": return { ...s, target: a.target };
    case "prefs": return patchItem(s, a.id, (c) => (c.pinned === a.pinned && c.muted === a.muted ? c : { ...c, pinned: a.pinned, muted: a.muted }));
    case "message": return onMessage(s, a);
    case "read": return patchItem(s, a.id, (c) => a.upTo <= c.last_read_id && !c.unread ? c
      : { ...c, last_read_id: Math.max(c.last_read_id, a.upTo), unread: a.upTo >= lastId(c) ? 0 : c.unread });

    case "loading": return patchThread(s, a.id, (t) => ({ ...t, status: "loading", older: "idle", late: [] }));
    case "loaded": return patchThread(s, a.id, (t) => ({
      ...t, status: "ready", hasMore: a.hasMore, late: [],
      messages: merge(merge(t.messages, a.messages), t.late, false), pending: confirm(t.pending, a.messages, s.me),
    }));
    // what arrived live during the failed request is dropped too: keeping it would hide a gap
    case "load-failed": return patchThread(s, a.id, (t) => ({ ...t, status: "error", messages: [], late: [] }));
    case "older-loading": return patchThread(s, a.id, (t) => ({ ...t, older: "loading" }));
    case "older": return patchThread(s, a.id, (t) => ({
      ...t, older: "idle", hasMore: a.hasMore, late: [], messages: merge(merge(t.messages, a.messages), t.late, false),
    }));
    case "older-failed": return patchThread(s, a.id, (t) => ({ ...t, older: "error", late: [] }));
    case "caught-up": return patchThread(s, a.id, (t) => t.status !== "ready" ? t
      : { ...t, messages: merge(t.messages, a.messages), pending: confirm(t.pending, a.messages, s.me) });
    case "refreshed": return patchThread(s, a.id, (t) => {
      const messages = merge(t.messages, a.messages, false);
      return messages === t.messages ? t : { ...t, messages };
    });
    case "reset": {
      const threads: Record<string, Thread> = {};
      for (const [id, t] of Object.entries(s.threads)) {
        if (id === a.except) threads[id] = t;
        else if (t.pending.length) threads[id] = { ...emptyThread, pending: t.pending };
      }
      return { ...s, threads };
    }
    case "originals": return patchThread(s, a.id, (t) => {
      const originals = { ...t.originals };
      for (const [k, m] of Object.entries(a.found)) {
        const had = originals[Number(k)];
        originals[Number(k)] = had && m ? newer(had, m) : m;
      }
      return { ...t, originals };
    });

    case "queue": return patchThread(s, a.id, (t) => ({ ...t, pending: [...t.pending, a.pending] }));
    case "send-failed": return patchThread(s, a.id, (t) => t.pending.some((p) => p.message.nonce === a.nonce)
      ? { ...t, pending: t.pending.map((p) => p.message.nonce === a.nonce ? { ...p, status: "failed", error: a.error } : p) } : t);
    case "retry": return patchThread(s, a.id, (t) => ({
      ...t, pending: t.pending.map((p) => p.message.nonce === a.nonce ? { message: p.message, status: "sending" } : p) }));
    case "discard": return patchThread(s, a.id, (t) => ({ ...t, pending: t.pending.filter((p) => p.message.nonce !== a.nonce) }));

    case "overlay": return patchThread(s, a.id, (t) => ({ ...t, overlays: { ...t.overlays, [a.message]: a.overlay } }));
    case "settle": return patchThread(s, a.id, (t) => {
      if (t.overlays[a.message]?.token !== a.token) return t; // a later change took over
      const { [a.message]: _, ...overlays } = t.overlays;
      return { ...t, overlays };
    });
  }
}

/** A message as it should look now, with unconfirmed changes applied. */
export function shown(m: Message, o: Overlay | undefined, me = ""): Message {
  if (!o || m.deleted_at) return m;
  if (o.deleted) return { ...m, body: "", deleted_at: m.created_at, image_path: null, reactions: [] };
  const now = { ...m };
  if (o.body !== undefined) { now.body = o.body; now.edited_at = m.edited_at ?? m.created_at; }
  if (o.pinned !== undefined) now.pinned_at = o.pinned ? m.pinned_at ?? m.created_at : null;
  for (const [e, on] of Object.entries(o.react ?? {})) now.reactions = reacted(now.reactions, e, me, on);
  return now;
}
/** The reactions after one person added or took back an emoji. */
export function reacted(all: Reaction[], emoji: string, me: string, on: boolean): Reaction[] {
  const has = all.find((r) => r.e === emoji);
  if (!!has?.u.includes(me) === on) return all;
  if (on) return has ? all.map((r) => (r === has ? { e: emoji, u: [...r.u, me] } : r)) : [...all, { e: emoji, u: [me] }];
  return all.map((r) => (r === has ? { e: emoji, u: r.u.filter((x) => x !== me) } : r)).filter((r) => r.u.length);
}
