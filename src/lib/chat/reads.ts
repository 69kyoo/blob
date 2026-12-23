"use client";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { useApp } from "../app";
import { useLiveEvent } from "../realtime";
import type { Conversation, Message } from "../types";

/** The largest group in which the database tells live who has read. */
const CIRCLE = 12;

/** How far everyone who shares it has read, by person. Empty when I keep mine to myself. */
export function useReads(c: Conversation): ReadonlyMap<string, number> {
  const { me, settings } = useApp();
  const on = settings.share_reads && c.member_ids.length <= CIRCLE;
  const [reads, setReads] = useState<ReadonlyMap<string, number>>(new Map());
  const [turn, setTurn] = useState(0);
  const people = c.member_ids.length;
  useEffect(() => {
    if (!on) return;
    let live = true;
    api.reads(c.id).then((rows) => {
      if (live) setReads((was) => new Map(rows.filter((r) => r.user_id !== me.id).map((r) => [r.user_id, Math.max(r.last_read_id, was.get(r.user_id) ?? 0)])));
    }).catch(() => {});
    return () => { live = false; };
  }, [c.id, me.id, on, people, turn]);
  useLiveEvent("resync", () => setTurn((n) => n + 1));
  const upTo = (user: string, id: number) => setReads((was) => (was.get(user) ?? 0) >= id ? was : new Map(was).set(user, id));
  useLiveEvent("read", (e) => { if (e.id === c.id && e.user !== me.id) upTo(e.user, e.upTo); });
  // whoever answers has read what came before
  useLiveEvent("message", ({ op, message: m }) => { if (op === "insert" && m.conversation_id === c.id && m.sender_id && reads.has(m.sender_id)) upTo(m.sender_id, m.id); });
  return useMemo(() => (on ? new Map([...reads].filter(([id]) => c.member_ids.includes(id))) : new Map()), [on, reads, c.member_ids]);
}

/** The latest of my messages that someone has seen, and who. */
export function seenBy(messages: Message[], me: string, reads: ReadonlyMap<string, number>): { id: number; who: string[] } | null {
  if (!reads.size) return null;
  const furthest = Math.max(...reads.values());
  const m = messages.findLast((x) => x.sender_id === me && x.kind === "text" && !x.deleted_at && x.id <= furthest);
  return m ? { id: m.id, who: [...reads].filter(([, upTo]) => upTo >= m.id).map(([id]) => id) } : null;
}
