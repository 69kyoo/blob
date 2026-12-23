import { useSyncExternalStore } from "react";

// Unsent text per conversation. Kept for this tab only, never sent anywhere.
const memory = new Map<string, string>();
const listeners = new Set<() => void>();
const key = (me: string, id: string) => `blob:draft:${me}:${id}`;

export function readDraft(me: string, id: string): string {
  const k = key(me, id);
  try { return memory.get(k) ?? sessionStorage.getItem(k) ?? ""; } catch { return memory.get(k) ?? ""; }
}
export function writeDraft(me: string, id: string, text: string) {
  const k = key(me, id);
  memory.set(k, text);
  try { if (text) sessionStorage.setItem(k, text); else sessionStorage.removeItem(k); } catch { /* storage may be full or blocked */ }
  listeners.forEach((l) => l());
}
const listen = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l); };
export const useDraft = (me: string, id: string) => useSyncExternalStore(listen, () => readDraft(me, id), () => "");
