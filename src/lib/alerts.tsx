"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "./app";
import { mentionsUser, oneLine } from "./chat/format";
import { go, pathOf } from "./chat/nav";
import { conversationsNow, isInView } from "./chat/store";
import { usePeople } from "./people";
import { useLiveEvent } from "./realtime";
import { loudness } from "./volume";

// Sound and pop-ups are a choice for each device, so they live there and not in the account.
export type Alerts = { sound: boolean; popups: boolean };
const KEY = "blob:alerts";
const OFF: Alerts = { sound: true, popups: false };
const listeners = new Set<() => void>();
let now: Alerts | null = null;
function read(): Alerts {
  if (now) return now;
  try { now = { ...OFF, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { now = OFF; }
  return now!;
}
export function setAlerts(patch: Partial<Alerts>) {
  now = { ...read(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* lasts until the tab closes */ }
  listeners.forEach((l) => l());
}
export const useAlerts = () => useSyncExternalStore((l) => { listeners.add(l); return () => void listeners.delete(l); }, read, () => OFF);
export const canPopUp = () => typeof window !== "undefined" && "Notification" in window;

let audio: AudioContext | null = null;
/** Two soft drops. Browsers allow sound only after the page was touched once. */
export function plop() {
  const loud = loudness();
  if (!loud) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    const t = audio.currentTime;
    for (const [at, from, to] of [[0, 420, 760], [0.09, 620, 1040]] as const) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.setValueAtTime(from, t + at);
      o.frequency.exponentialRampToValueAtTime(to, t + at + 0.07);
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(0.16 * loud, t + at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.2);
      o.connect(g).connect(audio.destination);
      o.start(t + at);
      o.stop(t + at + 0.22);
    }
  } catch { /* no sound here */ }
}

/** One tab speaks for all of them, and a tab where the message is being read keeps the others quiet. */
async function mine(id: number, seen: boolean): Promise<boolean> {
  if (!navigator.locks) return !seen;
  if (!seen) await new Promise((r) => setTimeout(r, 180));
  return new Promise((done) => {
    void navigator.locks.request(`blob:alert:${id}`, { ifAvailable: true }, async (lock) => {
      done(!!lock && !seen);
      if (lock) await new Promise((r) => setTimeout(r, 3000));
    }).catch(() => done(!seen));
  });
}

/** Tells about new messages while Blob is open somewhere in this browser. */
export function AlertsHere() {
  const { me } = useApp();
  const router = useRouter();
  const nameOf = usePeople([]);
  const names = useRef(nameOf);
  names.current = nameOf;
  useEffect(() => { // unlocks sound with the first touch
    const wake = () => { if (read().sound) { try { audio ??= new AudioContext(); void audio.resume(); } catch { /* no sound here */ } } };
    addEventListener("pointerdown", wake, { once: true });
    return () => removeEventListener("pointerdown", wake);
  }, []);
  useLiveEvent("message", ({ op, message: m }) => {
    if (op !== "insert" || m.kind !== "text" || !m.sender_id || m.sender_id === me.id) return;
    const { sound, popups } = read();
    void (async () => {
      const seen = isInView(m.conversation_id) && document.visibilityState === "visible";
      if (!(await mine(m.id, seen)) || (!sound && !popups)) return;
      const c = (await conversationsNow(me.id).catch(() => [])).find((x) => x.id === m.conversation_id);
      if (c?.muted && !mentionsUser(m.body, me.username)) return;
      if (sound) plop();
      if (!popups || document.hasFocus() || !canPopUp() || Notification.permission !== "granted") return;
      const who = names.current(m.sender_id)?.display_name ?? "Someone";
      try {
        const n = new Notification(c?.kind === "group" ? `${who} in ${c.name}` : who, { body: oneLine(m), tag: `blob-${m.conversation_id}`, icon: "/icon.svg", silent: true });
        n.onclick = () => {
          window.focus();
          n.close();
          const path = pathOf(m.conversation_id);
          if (location.pathname === "/" || location.pathname.startsWith("/c/")) go(path); else router.push(path);
        };
      } catch { /* phones allow these only from a background worker */ }
    })();
  });
  return null;
}
