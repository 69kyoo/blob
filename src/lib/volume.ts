"use client";
import { useSyncExternalStore } from "react";

// One volume for everything Blob plays on this device: messages and the casino. It lives here and not in the account, like the other sound settings.
const KEY = "blob:volume", listeners = new Set<() => void>();
let now: number | null = null;
export function volume(): number {
  if (now !== null) return now;
  try { const v = Number(localStorage.getItem(KEY) ?? "0.7"); now = v >= 0 && v <= 1 ? v : 0.7; } catch { now = 0.7; }
  return now;
}
export function setVolume(v: number) {
  now = Math.min(1, Math.max(0, v));
  try { localStorage.setItem(KEY, String(now)); } catch { /* lasts until the tab closes */ }
  listeners.forEach((l) => l());
}
export const onVolume = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l); };
/** How loud that is. Ears hear steps, not amounts. */
export const loudness = () => volume() ** 1.7;
export const useVolume = () => useSyncExternalStore(onVolume, volume, () => 0.7);
