"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, HITS } from "../api";
import { explain } from "../errors";
import type { Message } from "../types";

type Got = { key: string; hits: Message[]; more: boolean; error: string | null };
/** Debounced search in what was written, everywhere or in one conversation. `hits` is null while the first answer is on its way. */
export function useMessageSearch(term: string, conversation?: string) {
  const q = term.trim(), on = [...q].length >= 2;
  const [got, setGot] = useState<Got | null>(null);
  const [turn, setTurn] = useState(0);
  const [busy, setBusy] = useState(false);
  const key = `${conversation ?? ""}/${q}/${turn}`;
  const latest = useRef(key);
  latest.current = key;
  useEffect(() => {
    if (!on) return;
    let live = true;
    const t = setTimeout(() => {
      api.searchMessages(q, conversation)
        .then((hits) => { if (live) setGot({ key, hits, more: hits.length === HITS, error: null }); })
        .catch((e) => { if (live) setGot({ key, hits: [], more: false, error: explain(e) }); });
    }, 320);
    return () => { live = false; clearTimeout(t); };
  }, [q, conversation, on, key]);
  const last = got?.hits.at(-1)?.id;
  const older = useCallback(async () => {
    if (!last || busy) return;
    setBusy(true);
    const asked = latest.current;
    try {
      const next = await api.searchMessages(q, conversation, last);
      if (latest.current === asked) setGot((g) => g && { ...g, hits: [...g.hits, ...next], more: next.length === HITS });
    } catch (e) { setGot((g) => g && { ...g, error: explain(e) }); } finally { setBusy(false); }
  }, [q, conversation, last, busy]);
  const mine = on && got?.key === key ? got : null;
  return { on, hits: mine?.hits ?? null, more: !!mine?.more, error: mine?.error ?? null, busy, older, retry: () => setTurn((n) => n + 1) };
}
