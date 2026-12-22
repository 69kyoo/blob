import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyThread, initial, reduce, shown, type Action, type ChatState, type Pending } from "../../src/lib/chat/reducer";
import { rows } from "../../src/lib/chat/rows";
import { pieces } from "../../src/lib/chat/links";
import { ChatStore } from "../../src/lib/chat/store";
import { api } from "../../src/lib/api";
import { BlobError } from "../../src/lib/errors";
import type { Conversation, Message } from "../../src/lib/types";

vi.mock("../../src/lib/api", () => ({ PAGE: 40, api: Object.fromEntries(
  ["conversations", "messages", "messagesSince", "messagesById", "send", "edit", "remove", "markRead", "members"].map((k) => [k, vi.fn()])) }));
vi.mock("../../src/lib/db", () => ({ ask: vi.fn(), db: () => ({ getChannels: () => [{ topic: "realtime:user:me", state: "joined" }] }) }));
const server = vi.mocked(api);

const at = (n: number) => new Date(Date.UTC(2026, 0, 5, 12, 0, n)).toISOString();
const msg = (id: number, over: Partial<Message> = {}): Message => ({
  id, conversation_id: "c", sender_id: "ana", kind: "text", body: `m${id}`, reply_to_id: null, nonce: null,
  created_at: at(id), edited_at: null, deleted_at: null, ...over,
});
const conv = (over: Partial<Conversation> = {}): Conversation => ({
  id: "c", kind: "direct", name: null, description: "", image_path: null, members_can_invite: false, my_role: "member",
  last_read_id: 10, last_message_at: at(10), last_message: msg(10), unread: 0, member_ids: ["me", "ana"], ...over,
});
const run = (s: ChatState, ...actions: Action[]) => actions.reduce(reduce, s);
const listed = (...items: Conversation[]) => run(initial("me"), { type: "listed", items });
const open = () => run(listed(conv()), { type: "loading", id: "c" }, { type: "loaded", id: "c", messages: [msg(10), msg(9)], hasMore: false });
const pend = (nonce: string): Pending => ({ status: "sending", message: { ...msg(-1), sender_id: "me", nonce } });
const insert = (m: Message, over = {}): Action => ({ type: "message", op: "insert", message: m, ...over });
const update = (m: Message, over = {}): Action => ({ type: "message", op: "update", message: m, ...over });
const ids = (s: ChatState) => s.threads.c!.messages.map((m) => m.id);

describe("sending", () => {
  const real = msg(11, { sender_id: "me", nonce: "n1" });
  it("ends with one message whether the echo or the response comes first", () => {
    const s = run(open(), { type: "queue", id: "c", pending: pend("n1") }, insert(real));
    expect(s.threads.c!.pending).toEqual([]);
    expect(ids(s)).toEqual([9, 10, 11]);
    expect(run(s, insert({ ...real }))).toBe(s);
  });
  it("forgets a failure when the message turns out to have arrived", () => {
    const failed: Action = { type: "send-failed", id: "c", nonce: "n1", error: "x" };
    const s = run(open(), { type: "queue", id: "c", pending: pend("n1") }, failed);
    expect(s.threads.c!.pending[0]!.status).toBe("failed");
    expect(run(s, insert(real)).threads.c!.pending).toEqual([]);
    expect(run(s, insert(real), failed).threads.c!.pending).toEqual([]);
    expect(run(s, { type: "caught-up", id: "c", messages: [real] }).threads.c!.pending).toEqual([]);
  });
  it("ignores someone else's message that carries my nonce", () => {
    const s = run(open(), { type: "queue", id: "c", pending: pend("n1") }, insert(msg(11, { nonce: "n1" })));
    expect(s.threads.c!.pending).toHaveLength(1);
  });
  it("keeps unsent messages when a thread is dropped", () => {
    const s = run(open(), { type: "queue", id: "c", pending: pend("n1") }, { type: "reset", except: null });
    expect(s.threads.c).toMatchObject({ status: "idle", messages: [], pending: [{ status: "sending" }] });
  });
});

describe("loading", () => {
  it("keeps what arrived while the page was on its way", () => {
    const s = run(listed(conv()), { type: "loading", id: "c" }, insert(msg(11)), { type: "loaded", id: "c", messages: [msg(10)], hasMore: true });
    expect(ids(s)).toEqual([10, 11]);
  });
  it("applies a deletion heard before the old row arrived", () => {
    const gone = msg(10, { body: "", deleted_at: at(20) });
    const s = run(listed(conv()), { type: "loading", id: "c" }, update(gone), { type: "loaded", id: "c", messages: [msg(10)], hasMore: false });
    expect(s.threads.c!.messages[0]!.deleted_at).toBeTruthy();
    const o = run(open(), { type: "older-loading", id: "c" }, update(msg(5, { body: "new", edited_at: at(21) })), { type: "older", id: "c", messages: [msg(5)], hasMore: false });
    expect(o.threads.c!.messages[0]!.body).toBe("new");
  });
  it("never lets an old copy undo an edit or a deletion", () => {
    const s = run(open(), update(msg(10, { body: "b", edited_at: at(30) })), { type: "refreshed", id: "c", messages: [msg(10), msg(99)] });
    expect(s.threads.c!.messages.at(-1)).toMatchObject({ id: 10, body: "b" });
  });
  it("does not keep live messages in a thread that is not loaded", () => {
    const s = run(open(), { type: "queue", id: "c", pending: pend("n1") }, { type: "reset", except: null }, insert(msg(11)));
    expect(ids(s)).toEqual([]);
  });
  it("does not insert an update to an unknown row", () => expect(ids(run(open(), update(msg(3))))).toEqual([9, 10]));
});

describe("unread", () => {
  const unread = (s: ChatState) => s.items[0]!.unread;
  it("counts others, not me, not system lines, not twice", () => {
    let s = run(listed(conv()), insert(msg(11)), insert(msg(11)), insert(msg(12, { kind: "system" })));
    expect(unread(s)).toBe(1);
    s = run(s, insert(msg(13, { sender_id: "me" })));
    expect(s.items[0]).toMatchObject({ unread: 0, last_read_id: 13 });
  });
  it("stays at zero while reading", () => expect(run(listed(conv()), insert(msg(11), { reading: true })).items[0]).toMatchObject({ unread: 0, last_read_id: 11 }));
  it("drops when an unread message is deleted, but not when the event is replayed", () => {
    const s = run(listed(conv()), insert(msg(11)));
    const del = msg(11, { deleted_at: at(12), body: "" });
    expect(unread(run(s, update(del)))).toBe(0);
    expect(unread(run(s, update(del, { replay: true })))).toBe(1);
  });
  it("replays events on a list that already contains them without counting again", () => {
    const s = run(listed(conv({ last_message: msg(11), unread: 1 })), insert(msg(11), { replay: true }), insert(msg(12), { replay: true }));
    expect(unread(s)).toBe(2);
  });
  it("does not bring back unread when the server has not heard of the reading yet", () => {
    const s = run(listed(conv()), insert(msg(11)), { type: "read", id: "c", upTo: 11 }, { type: "listed", items: [conv({ last_message: msg(11), unread: 1 })] });
    expect(unread(s)).toBe(0);
  });
  it("moves the conversation to the top", () => {
    const s = run(listed(conv({ id: "d", last_message_at: at(20) }), conv()), insert(msg(30)));
    expect(s.items.map((c) => c.id)).toEqual(["c", "d"]);
  });
});

describe("optimistic changes", () => {
  it("only the latest change settles its overlay", () => {
    const s = run(open(), { type: "overlay", id: "c", message: 10, overlay: { token: 1, body: "a" } }, { type: "overlay", id: "c", message: 10, overlay: { token: 2, body: "b" } });
    expect(run(s, { type: "settle", id: "c", message: 10, token: 1 }).threads.c!.overlays[10]!.body).toBe("b");
    expect(run(s, { type: "settle", id: "c", message: 10, token: 2 }).threads.c!.overlays).toEqual({});
  });
  it("shows a deletion at once", () => expect(shown(msg(1), { token: 1, deleted: true })).toMatchObject({ body: "" }));
});

describe("rows", () => {
  const t = (messages: Message[], hasMore = false) => ({ ...emptyThread, messages, hasMore });
  it("groups runs and marks the first unread", () => {
    const r = rows(t([msg(1), msg(2), msg(3, { sender_id: "me" }), msg(4), msg(500)]), "me", 3);
    expect(r.map((x) => (x.type === "text" ? [x.m.id, x.first, x.last] : x.type))).toEqual(
      ["day", [1, true, false], [2, false, true], [3, true, true], "new", [4, true, true], [500, true, true]]);
  });
  it("does not mark when the first unread may be further up", () => expect(rows(t([msg(9)], true), "me", 3).some((r) => r.type === "new")).toBe(false));
});

describe("links", () => {
  it("leaves punctuation out and other schemes alone", () => {
    expect(pieces("see https://a.b/c_(d), or (https://x.y).")).toEqual(["see ", { href: "https://a.b/c_(d)", text: "https://a.b/c_(d)" }, ", or (", { href: "https://x.y/", text: "https://x.y" }, ")."]);
    expect(pieces("javascript:alert(1) data:x")).toEqual(["javascript:alert(1) data:x"]);
  });
});

describe("store", () => {
  const later = <T,>() => { let done!: (v: T) => void, fail!: (e: unknown) => void; const promise = new Promise<T>((a, b) => { done = a; fail = b; }); return { promise, done, fail }; };
  const calm = () => new Promise((r) => setTimeout(r, 5));
  let store: ChatStore;
  const thread = () => store.state.threads.c!;
  beforeEach(async () => {
    vi.resetAllMocks();
    server.conversations.mockResolvedValue([conv()]);
    server.messages.mockResolvedValue([msg(10), msg(9)]);
    server.messagesById.mockResolvedValue([]);
    server.markRead.mockResolvedValue(undefined);
    store = new ChatStore("me");
    store.setOpen("c");
    const stop = store.start();
    await calm();
    return stop;
  });

  it("sends in order, one at a time, and survives the echo coming first", async () => {
    const a = later<Message>(), b = later<Message>();
    server.send.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    store.send("c", "one", null);
    store.send("c", "two", null);
    await calm();
    expect(server.send).toHaveBeenCalledTimes(1);
    const real = msg(11, { sender_id: "me", body: "one", nonce: server.send.mock.calls[0]![2] });
    store.onMessage({ op: "insert", message: real });
    a.done(real);
    await calm();
    expect(server.send).toHaveBeenCalledTimes(2);
    expect(thread().messages.map((m) => m.id)).toEqual([9, 10, 11]);
    expect(thread().pending.map((p) => p.message.body)).toEqual(["two"]);
  });
  it("retries with the same nonce", async () => {
    server.send.mockRejectedValueOnce(new BlobError("offline")).mockImplementationOnce(async (_c, body, nonce) => msg(11, { sender_id: "me", body, nonce }));
    store.send("c", "one", null);
    await calm();
    expect(thread().pending[0]).toMatchObject({ status: "failed" });
    store.retry("c", thread().pending[0]!.message.nonce);
    await calm();
    expect(server.send.mock.calls[0]![2]).toBe(server.send.mock.calls[1]![2]);
    expect(thread().pending).toEqual([]);
  });
  it("rolls a failed edit back", async () => {
    const e = later<Message>();
    store.onError = vi.fn();
    server.edit.mockReturnValueOnce(e.promise);
    void store.edit(msg(10), "changed");
    expect(thread().overlays[10]!.body).toBe("changed");
    e.fail(new BlobError("unknown"));
    await calm();
    expect(thread().overlays).toEqual({});
    expect(store.onError).toHaveBeenCalledOnce();
  });
  it("closes the gap after a reconnect even when a live message lands first", async () => {
    const missed = later<Message[]>();
    server.messagesSince.mockReturnValueOnce(missed.promise);
    store.resync();
    store.onMessage({ op: "insert", message: msg(20) });
    store.resync(); // a second reconnect must still start from what is certain
    server.messagesSince.mockResolvedValue([msg(11), msg(12), msg(20)]);
    missed.done([]);
    await calm();
    store.resync();
    await calm();
    expect(server.messagesSince.mock.calls[1]![1]).toBe(10);
    expect(thread().messages.map((m) => m.id)).toEqual([9, 10, 11, 12, 20]);
  });
  it("counts a message that arrives while the list is being fetched once", async () => {
    store.setOpen(null);
    const l = later<Conversation[]>();
    server.conversations.mockReturnValueOnce(l.promise);
    void store.refresh();
    store.onMessage({ op: "insert", message: msg(11) });
    l.done([conv()]);
    await calm();
    expect(store.state.items[0]).toMatchObject({ unread: 1, last_message: { id: 11 } });
  });
  it("does not resurrect a group I was removed from", async () => {
    const l = later<Conversation[]>();
    server.conversations.mockReturnValueOnce(l.promise);
    void store.refresh();
    store.onConversation({ id: "c", removed: true });
    l.done([conv()]);
    await calm();
    expect(store.state.items).toEqual([]);
  });
  it("reads only the open thread in view", async () => {
    store.onMessage({ op: "insert", message: msg(11) });
    expect(store.state.items[0]!.unread).toBe(1);
    store.setReading("c", true);
    expect(store.state.items[0]!.unread).toBe(0);
    store.onMessage({ op: "insert", message: msg(12) });
    expect(store.state.items[0]).toMatchObject({ unread: 0, last_read_id: 12 });
  });
});
