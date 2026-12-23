"use client";
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { api, PAGE } from "../api";
import { useApp } from "../app";
import { ask, db } from "../db";
import { BlobError, explain } from "../errors";
import { discardImage, keepUrl, upload, type Photo } from "../images";
import { useLiveEvent } from "../realtime";
import type { Conversation, Message } from "../types";
import { initial, reduce, type Action, type ChatState, type Overlay } from "./reducer";

type Live = { op: "insert" | "update"; message: Message };
/** A photo on its way. It uploads once, however often sending is tried. */
type Load = Photo & { path?: Promise<string> };
type Heard = Live | { gone: string };
const BATCH = 200; // what api.messagesSince returns at most
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const quiet = () => {};
const FAR = 10; // pages of BATCH to go back for one message

/** Holds the conversations and does the talking to the server. One per member and tab; outlives page changes so sends finish. */
export class ChatStore {
  state: ChatState;
  /** Called with failures that have no place of their own in the UI. */
  onError: (e: unknown) => void = quiet;
  private listeners = new Set<() => void>();
  private open: string | null = null;
  /** The thread whose newest message is in view. Its own effect may run before the one that opens it, so this is kept by id. */
  private seen: string | null = null;
  private active = false;
  private started = false;
  private listing: Promise<void> | null = null;
  private again = false;
  /** Events heard while the list is being fetched, replayed on top of the answer. */
  private heard: Heard[] = [];
  private epochs = new Map<string, number>(); // a newer load of a thread makes older answers void
  private syncs = new Map<string, number>();
  private gaps = new Map<string, number>(); // everything up to this id is known, after it something may be missing
  private olders = new Map<string, Promise<boolean>>();
  private lanes = new Map<string, Promise<void>>(); // one send at a time per conversation keeps their order
  private asked = new Set<string>();
  private photos = new Map<string, Load>();
  private reads = new Map<string, number>();
  private readTimer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private tick = 0;

  constructor(readonly me: string) { this.state = initial(me); }

  subscribe = (l: () => void) => { this.listeners.add(l); return () => void this.listeners.delete(l); };
  private dispatch(a: Action) {
    const next = reduce(this.state, a);
    if (next === this.state) return;
    this.state = next;
    this.listeners.forEach((l) => l());
  }
  item = (id: string) => this.state.items.find((c) => c.id === id);
  private thread = (id: string) => this.state.threads[id];
  private bump(map: Map<string, number>, id: string) { const n = (map.get(id) ?? 0) + 1; map.set(id, n); return n; }

  // ───────────── coming and going
  start() {
    this.active = true;
    if (this.started) this.resync(); // events were missed while no one listened
    else { this.started = true; if (!this.listing) void this.refresh(); }
    return () => {
      this.active = false;
      clearTimeout(this.retryTimer);
      this.flushReads();
    };
  }
  private retrySoon() {
    clearTimeout(this.retryTimer);
    if (this.active && navigator.onLine) this.retryTimer = setTimeout(() => this.resync(), 6000);
  }

  resync = () => {
    for (const id of Object.keys(this.state.threads)) if (id !== this.open) { this.bump(this.epochs, id); this.olders.delete(id); this.gaps.delete(id); }
    this.dispatch({ type: "reset", except: this.open });
    void this.refresh();
    if (this.open) {
      if (this.thread(this.open)?.status === "ready") void this.catchUp(this.open);
      else void this.load(this.open);
    }
    this.flushReads();
  };

  // ───────────── live events
  onMessage = (e: Live) => {
    if (this.listing) this.heard.push(e);
    this.apply(e);
    if (e.op === "insert" && !this.item(e.message.conversation_id)) void this.refresh();
  };
  private apply({ op, message }: Live, replay = false) {
    const id = message.conversation_id;
    const reading = op === "insert" && this.seen === id && this.open === id;
    this.dispatch({ type: "message", op, message, reading, replay });
    if (reading) this.tellRead(id, message.id);
    if (message.reply_to_id) this.fetchOriginals(id);
  }
  onConversation = (e: { id: string; removed?: boolean }) => {
    if (e.removed) this.dropConversation(e.id);
    else void this.refresh();
  };
  private dropConversation(id: string) {
    if (this.listing) this.heard.push({ gone: id });
    this.bump(this.epochs, id);
    this.olders.delete(id);
    this.gaps.delete(id);
    this.dispatch({ type: "gone", id });
  }

  // ───────────── the list
  refresh = (): Promise<void> => {
    if (this.listing) { this.again = true; return this.listing; }
    this.dispatch({ type: "listing" });
    this.listing = (async () => {
      do {
        this.again = false;
        this.heard = [];
        try {
          const items = await api.conversations();
          this.dispatch({ type: "listed", items });
          for (const h of this.heard) if ("gone" in h) this.dispatch({ type: "gone", id: h.gone }); else this.apply(h, true);
        } catch {
          this.dispatch({ type: "list-failed" });
          if (this.state.status === "ready") this.retrySoon();
        }
      } while (this.again);
      this.heard = [];
      this.listing = null;
      this.findOpen();
    })();
    return this.listing;
  };
  /** The open conversation may exist without being in the list. */
  private findOpen() {
    const id = this.open;
    if (!id || this.state.status !== "ready" || this.item(id) || this.state.missing[id]) return;
    if (!UUID.test(id)) return this.dispatch({ type: "missing", id });
    void (async () => {
      try {
        type Raw = Pick<Conversation, "id" | "kind" | "name" | "description" | "image_path" | "members_can_invite" | "last_message_at"> & { last_message_id: number | null };
        const [found, members] = await Promise.all([ask<Raw[]>(db().from("conversations").select("*").eq("id", id)), api.members(id)]);
        const c = found[0], mine = members.find((m) => m.user_id === this.me);
        if (!c || !mine) return this.dispatch({ type: "missing", id });
        const last = c.last_message_id ? (await api.messagesById([c.last_message_id]))[0] ?? null : null;
        this.dispatch({ type: "loose", item: {
          id: c.id, kind: c.kind, name: c.name, description: c.description, image_path: c.image_path, members_can_invite: c.members_can_invite,
          my_role: mine.role, last_read_id: c.last_message_id ?? 0, last_message_at: c.last_message_at, last_message: last, unread: 0,
          member_ids: members.map((m) => m.user_id), pinned: false, muted: false,
        } });
      } catch { this.dispatch({ type: "missing", id }); }
    })();
  }

  // ───────────── one conversation
  setOpen(id: string | null) {
    this.open = id;
    if (!id) return;
    this.dispatch({ type: "look-again", id });
    const status = this.thread(id)?.status ?? "idle";
    if (status === "idle" || status === "error") void this.load(id);
    this.findOpen();
    if (this.seen === id) this.markRead(id);
  }
  load = async (id: string) => {
    const epoch = this.bump(this.epochs, id);
    this.bump(this.syncs, id);
    this.gaps.delete(id);
    this.olders.delete(id);
    this.dispatch({ type: "loading", id });
    try {
      const [first] = await Promise.all([api.messages(id), this.state.status === "ready" ? this.listing : this.listing ?? this.refresh()]);
      const c = this.item(id);
      let all = first, more = first.length === PAGE;
      // reach back to the first unread message, at most the 100 the server counts
      for (let n = 0; n < 3 && more && c?.unread && all.at(-1)!.id > c.last_read_id; n++) {
        const page = await api.messages(id, all.at(-1)!.id);
        all = [...all, ...page];
        more = page.length === PAGE;
      }
      if (this.epochs.get(id) !== epoch) return;
      this.dispatch({ type: "loaded", id, messages: all, hasMore: more });
      this.fetchOriginals(id);
    } catch {
      if (this.epochs.get(id) === epoch) this.dispatch({ type: "load-failed", id });
    }
  };
  /** True when another page arrived. */
  loadOlder = (id: string, size = PAGE): Promise<boolean> => {
    const running = this.olders.get(id);
    if (running) return running;
    const t = this.thread(id);
    if (t?.status !== "ready" || !t.hasMore || !t.messages[0]) return Promise.resolve(false);
    const epoch = this.epochs.get(id), before = t.messages[0].id;
    this.dispatch({ type: "older-loading", id });
    const run = (async () => {
      try {
        const page = await api.messages(id, before, size);
        if (this.epochs.get(id) !== epoch) return false;
        this.olders.delete(id);
        this.dispatch({ type: "older", id, messages: page, hasMore: page.length === size });
        this.fetchOriginals(id);
        return page.length > 0;
      } catch {
        if (this.epochs.get(id) === epoch) { this.olders.delete(id); this.dispatch({ type: "older-failed", id }); }
        return false;
      }
    })();
    this.olders.set(id, run);
    return run;
  };
  /** Loads back to a message, within reason. */
  async reach(id: string, message: number): Promise<boolean> {
    const has = () => this.thread(id)?.messages.some((m) => m.id === message) ?? false;
    for (let n = 0; n < FAR && !has(); n++) {
      const oldest = this.thread(id)?.messages[0]?.id ?? 0;
      if (oldest < message || !(await this.loadOlder(id, BATCH))) break;
    }
    return has();
  }
  /** Opens the way to one message, wherever it was found. */
  jumpTo(id: string, message: number) { this.dispatch({ type: "target", target: { id, message } }); }
  arrived() { if (this.state.target) this.dispatch({ type: "target", target: null }); }
  private async catchUp(id: string) {
    const run = this.bump(this.syncs, id);
    const current = () => this.syncs.get(id) === run && this.thread(id)?.status === "ready";
    let after = this.gaps.get(id) ?? this.thread(id)?.messages.at(-1)?.id ?? 0;
    this.gaps.set(id, after);
    try {
      for (let n = 0; ; n++) {
        if (n === 5) { // away for very long: start over from the newest page
          this.bump(this.epochs, id);
          this.dispatch({ type: "load-failed", id });
          return void this.load(id);
        }
        const rows = await api.messagesSince(id, after);
        if (!current()) return;
        this.dispatch({ type: "caught-up", id, messages: rows });
        if (rows.length < BATCH) break;
        after = rows.at(-1)!.id;
        this.gaps.set(id, after);
      }
      this.gaps.delete(id);
      this.fetchOriginals(id);
      // edits and deletions of what is already on screen
      const ids = this.thread(id)!.messages.slice(-BATCH).map((m) => m.id);
      if (ids.length) this.dispatch({ type: "refreshed", id, messages: await api.messagesById(ids) });
      if (this.seen === id && this.open === id) this.markRead(id);
    } catch { if (current()) this.retrySoon(); }
  }
  private fetchOriginals(id: string) {
    const t = this.thread(id);
    if (!t) return;
    const loaded = new Set(t.messages.map((m) => m.id));
    const ids = [...new Set(t.messages.map((m) => m.reply_to_id))]
      .filter((r): r is number => r !== null && !loaded.has(r) && !(r in t.originals) && !this.asked.has(`${id}/${r}`));
    for (let i = 0; i < ids.length; i += 100) {
      const some = ids.slice(i, i + 100);
      some.forEach((r) => this.asked.add(`${id}/${r}`));
      api.messagesById(some)
        .then((rows) => this.dispatch({ type: "originals", id, found: Object.fromEntries(some.map((r) => [r, rows.find((m) => m.id === r) ?? null])) }))
        .catch(quiet).finally(() => some.forEach((r) => this.asked.delete(`${id}/${r}`)));
    }
  }

  // ───────────── reading
  /** Whether the newest message of the open conversation is really in front of someone. */
  setReading(id: string, on: boolean) {
    if (on) { this.seen = id; if (this.open === id) this.markRead(id); }
    else if (this.seen === id) this.seen = null;
  }
  /** Reads it without opening it. */
  readAll(id: string) { this.markRead(id); }
  isReading = (id: string) => this.seen === id && this.open === id;
  private markRead(id: string) {
    const c = this.item(id);
    const upTo = Math.max(c?.last_message?.id ?? 0, this.thread(id)?.messages.at(-1)?.id ?? 0);
    if (!c || !upTo || (upTo <= c.last_read_id && !c.unread)) return;
    this.dispatch({ type: "read", id, upTo });
    this.tellRead(id, upTo);
  }
  private tellRead(id: string, upTo: number) {
    this.reads.set(id, Math.max(upTo, this.reads.get(id) ?? 0));
    this.readTimer ??= setTimeout(this.flushReads, 1000);
  }
  private flushReads = () => {
    clearTimeout(this.readTimer);
    this.readTimer = undefined;
    const all = [...this.reads];
    this.reads.clear();
    // a failed one waits for the next flush
    for (const [id, upTo] of all) api.markRead(id, upTo).catch(() => this.reads.set(id, Math.max(upTo, this.reads.get(id) ?? 0)));
  };

  // ───────────── writing
  send(id: string, body: string, replyTo: number | null, photo?: Photo | null) {
    const nonce = crypto.randomUUID();
    if (photo) this.photos.set(nonce, photo);
    this.dispatch({ type: "queue", id, pending: { status: "sending", photo: photo?.url, message: {
      id: -++this.tick, conversation_id: id, sender_id: this.me, kind: "text", body, reply_to_id: replyTo, nonce,
      created_at: new Date().toISOString(), edited_at: null, deleted_at: null, rev: 0, reactions: [],
      image_path: null, image_width: photo?.width ?? null, image_height: photo?.height ?? null, pinned_at: null, pinned_by: null,
    } } });
    this.line(id, nonce);
  }
  /** The same nonce again: if the first try did arrive, the server answers with that message. */
  retry(id: string, nonce: string) {
    this.dispatch({ type: "retry", id, nonce });
    this.line(id, nonce);
  }
  discard(id: string, nonce: string) {
    this.dispatch({ type: "discard", id, nonce });
    const photo = this.photos.get(nonce);
    if (!photo) return;
    this.photos.delete(nonce);
    URL.revokeObjectURL(photo.url);
    photo.path?.then((p) => discardImage("message-images", p), quiet);
  }
  private line(id: string, nonce: string) {
    this.lanes.set(id, (this.lanes.get(id) ?? Promise.resolve()).then(() => this.deliver(id, nonce)));
  }
  private async deliver(id: string, nonce: string) {
    const p = this.thread(id)?.pending.find((x) => x.message.nonce === nonce);
    if (!p || p.status !== "sending") return;
    const photo = this.photos.get(nonce);
    const sent = (async () => {
      let image = null;
      if (photo) {
        photo.path ??= upload("message-images", `${id}/${this.me}`, photo.blob).catch((e) => {
          photo.path = undefined;
          throw e instanceof BlobError && e.code !== "unknown" ? e : new BlobError("upload_failed");
        });
        image = { path: await photo.path, width: photo.width, height: photo.height };
        keepUrl("message-images", image.path, photo.url);
      }
      const message = await api.send(id, p.message.body, nonce, p.message.reply_to_id, image);
      this.photos.delete(nonce);
      this.onMessage({ op: "insert", message });
    })();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // a stuck request must not hold up the ones behind it; if it lands later it still counts
      await Promise.race([sent, new Promise((_, no) => { timer = setTimeout(() => no(new BlobError("offline")), photo ? 90_000 : 20_000); })]);
    } catch (e) {
      sent.catch(quiet);
      this.dispatch({ type: "send-failed", id, nonce, error: explain(e) });
    } finally { clearTimeout(timer); }
  }
  edit = (m: Message, body: string) => this.change(m, { body }, () => api.edit(m.id, body));
  remove = (m: Message) => this.change(m, { deleted: true }, async () => {
    const gone = await api.remove(m.id);
    if (m.image_path) discardImage("message-images", m.image_path);
    return gone;
  });
  react = (m: Message, emoji: string, on: boolean) =>
    this.change(m, { react: { ...this.thread(m.conversation_id)?.overlays[m.id]?.react, [emoji]: on } }, () => api.react(m.id, emoji, on));
  pin = (m: Message, on: boolean) => this.change(m, { pinned: on }, () => api.pin(m.id, on));
  private async change(m: Message, look: Omit<Overlay, "token">, call: () => Promise<Message>) {
    const token = ++this.tick, id = m.conversation_id;
    // changes on their way at the same time are shown together
    this.dispatch({ type: "overlay", id, message: m.id, overlay: { ...this.thread(id)?.overlays[m.id], ...look, token } });
    try {
      this.onMessage({ op: "update", message: await call() });
    } catch (e) { this.onError(e); }
    this.dispatch({ type: "settle", id, message: m.id, token });
  }

  /** Pinned to the top or muted, for me alone. */
  async setPrefs(id: string, patch: { pinned?: boolean; muted?: boolean }) {
    const c = this.item(id);
    if (!c) return;
    const next = { pinned: c.pinned, muted: c.muted, ...patch };
    this.dispatch({ type: "prefs", id, ...next });
    try { await api.setPrefs(id, next.pinned, next.muted); } catch (e) {
      this.dispatch({ type: "prefs", id, pinned: c.pinned, muted: c.muted });
      this.onError(e);
    }
  }

  // ───────────── people and groups
  async startDirect(user: string): Promise<string> {
    const have = this.state.items.find((c) => c.kind === "direct" && c.member_ids.includes(user));
    if (have) return have.id;
    const id = await api.startDirect(user);
    void this.refresh();
    return id;
  }
  async leaveGroup(id: string) {
    await api.leaveGroup(id);
    this.dropConversation(id);
  }
}

/** My conversations for places outside the chat, from the open store when there is one. */
let asking: Promise<Conversation[]> | null = null;
export function conversationsNow(me: string): Promise<Conversation[]> {
  if (kept?.me === me && kept.store.state.status === "ready") return Promise.resolve(kept.store.state.items);
  asking ??= api.conversations().finally(() => { setTimeout(() => { asking = null; }, 30_000); });
  return asking;
}
/** Whether this conversation's newest message is being looked at in this window. */
export const isInView = (id: string) => !!kept?.store.isReading(id);

// Never filled on the server, where it would be shared between members.
let kept: { me: string; store: ChatStore } | null = null;
function storeFor(me: string) {
  if (typeof window === "undefined") return new ChatStore(me);
  if (kept?.me !== me) kept = { me, store: new ChatStore(me) };
  return kept.store;
}

const Context = createContext<ChatStore | null>(null);
export function useStore(): ChatStore {
  const s = useContext(Context);
  if (!s) throw new Error("useStore outside ChatProvider");
  return s;
}
/** `pick` must return something that stays identical while nothing relevant changed. */
export function useChat<T>(pick: (s: ChatState) => T): T {
  const store = useStore();
  const read = () => pick(store.state);
  return useSyncExternalStore(store.subscribe, read, read);
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const { me, fail } = useApp();
  const [store] = useState(() => storeFor(me.id));
  useLiveEvent("message", store.onMessage);
  useLiveEvent("conversation", store.onConversation);
  useLiveEvent("resync", store.resync);
  useEffect(() => {
    store.onError = fail;
    return store.start();
  }, [store, fail]);
  return <Context value={store}>{children}</Context>;
}
