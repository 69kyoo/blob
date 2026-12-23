import type { Message } from "../types";
import { sameDay } from "../time";
import { shown, type Pending, type Thread } from "./reducer";

export type Row =
  | { type: "day"; key: string; at: string }
  | { type: "new"; key: string }
  | { type: "system"; key: string; m: Message }
  | { type: "text"; key: string; m: Message; first: boolean; last: boolean; pending?: Pending };

const RUN = 5 * 60_000;
/** Own messages keep their key when the server's id replaces the temporary one. Others' nonces are not trusted to be unique. */
export const keyOf = (m: Message, me: string) => (m.sender_id === me && m.nonce) || `m${m.id}`;

/** Day markers, the "New" marker and runs of one sender within five minutes. */
export function rows(t: Pick<Thread, "messages" | "pending" | "overlays" | "hasMore">, me: string, newAfter: number | null): Row[] {
  const all: { m: Message; pending?: Pending }[] = [
    ...t.messages.map((m) => ({ m: shown(m, t.overlays[m.id], me) })), ...t.pending.map((p) => ({ m: p.message, pending: p })),
  ];
  const out: Row[] = [];
  let prev: Message | null = null, marked = newAfter === null, run: Extract<Row, { type: "text" }> | null = null;
  for (const { m, pending } of all) {
    const newDay = !prev || !sameDay(prev.created_at, m.created_at);
    if (newDay) { out.push({ type: "day", key: `d${keyOf(m, me)}`, at: m.created_at }); run = null; }
    // only when everything read before it is loaded, otherwise the first unread one may be further up
    if (!marked && m.id > newAfter! && m.sender_id !== me && m.kind === "text") {
      if (prev || !t.hasMore) { out.push({ type: "new", key: "new" }); run = null; }
      marked = true;
    }
    if (m.kind === "system") { out.push({ type: "system", key: keyOf(m, me), m }); run = null; }
    else {
      const joins: boolean = !!run && run.m.sender_id === m.sender_id && Date.parse(m.created_at) - Date.parse(run.m.created_at) < RUN;
      if (joins) run!.last = false;
      run = { type: "text", key: keyOf(m, me), m, first: !joins, last: true, pending };
      out.push(run);
    }
    prev = m;
  }
  return out;
}
