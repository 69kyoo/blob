import { useEffect, useState } from "react";

/** Renders again when the day changes, so "Today" stays true in a window that is left open. */
export function useToday() {
  const [today, setToday] = useState(() => new Date().toDateString());
  useEffect(() => {
    const look = () => setToday(new Date().toDateString());
    const t = setInterval(look, 60_000);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", look); };
  }, []);
  return today;
}
const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const since = (d: Date) => Math.round((day(new Date()) - day(d)) / 864e5);

export const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
/** Today, Yesterday, Monday, 4 March */
export function dayName(iso: string) {
  const d = new Date(iso), n = since(d);
  if (n === 0) return "Today";
  if (n === 1) return "Yesterday";
  if (n < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}
/** Short form for lists: 14:05, Yesterday, Mon, 4 Mar */
export function brief(iso: string) {
  const d = new Date(iso), n = since(d);
  if (n === 0) return clock(iso);
  if (n === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, n < 7 ? { weekday: "short" } : { day: "numeric", month: "short" });
}
export const full = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
export const sameDay = (a: string, b: string) => day(new Date(a)) === day(new Date(b));
