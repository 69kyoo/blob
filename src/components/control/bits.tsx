"use client";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { Button, cx, flow, springy } from "@/components/ui";
import { api } from "@/lib/api";
import { explain } from "@/lib/errors";
import { usePeople } from "@/lib/people";
import { clock, dayName, full } from "@/lib/time";
import type { ReportCategory } from "@/lib/types";

// ───────────── reading
export type Load<T> = { data: T | undefined; error: unknown; busy: boolean; stale: boolean; reload: () => Promise<void> };

/** Reads on mount, when `key` changes and when the window gets focus. A slow old answer never replaces a newer one. */
export function useLoad<T>(read: () => Promise<T>, key = ""): Load<T> {
  const [got, setGot] = useState<{ key: string; data: T } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(true);
  const reader = useRef(read);
  reader.current = read;
  const turn = useRef(0);
  const last = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    last.current = Date.now();
    setBusy(true);
    try {
      const data = await reader.current();
      if (mine === turn.current) { setGot({ key, data }); setError(null); }
    } catch (e) {
      if (mine === turn.current) setError(e);
    } finally {
      if (mine === turn.current) setBusy(false);
    }
  }, [key]);

  useEffect(() => {
    setError(null);
    void reload();
    const back = () => { if (document.visibilityState === "visible" && Date.now() - last.current > 3000) void reload(); };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => { turn.current++; window.removeEventListener("focus", back); document.removeEventListener("visibilitychange", back); };
  }, [reload]);

  return { data: got?.data, error, busy, stale: !!got && got.key !== key, reload };
}

/** Loading, failed and loaded. With `keep`, the previous answer stays, dimmed, while the next one is on its way. */
export function Loaded<T>({ of, what, keep, children }: { of: Load<T>; what: string; keep?: boolean; children: (data: T) => ReactNode }) {
  if (of.data === undefined || (of.stale && (!keep || !!of.error))) {
    return of.error ? <Retry of={of} text={`Couldn't load ${what}. ${explain(of.error)}`} /> : <Waiting what={what} />;
  }
  return (
    <div aria-busy={of.stale || undefined} className={cx("transition-opacity duration-300", of.stale && "opacity-50")}>
      {!!of.error && <div className="mb-6"><Retry of={of} text={`Couldn't refresh ${what}. This may be out of date.`} /></div>}
      {children(of.data)}
    </div>
  );
}
function Retry({ of, text }: { of: Load<unknown>; text: string }) {
  return (
    <div role="alert" className="grid justify-items-start gap-4 py-4">
      <p className="text-soft">{text}</p>
      <Button look="quiet" className="w-auto!" busy={of.busy} onClick={() => void of.reload()}>Try again</Button>
    </div>
  );
}
function Waiting({ what }: { what: string }) {
  return (
    <div role="status" aria-label={`Loading ${what}`} className="grid gap-8 py-4">
      {[70, 52, 61, 40].map((w, i) => (
        <div key={i} aria-hidden className="flex animate-pulse items-center gap-5" style={{ animationDelay: `${i * 160}ms` }}>
          <span className="pool size-14 shrink-0" />
          <span className="h-3 rounded-full bg-press" style={{ width: `${w}%` }} />
        </div>
      ))}
    </div>
  );
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="relative isolate grid max-w-md gap-2 py-12">
      <span aria-hidden className="pool absolute -left-16 top-0 -z-10 h-full w-72" />
      <p className="text-xl font-medium">{title}</p>
      {children && <p className="text-soft">{children}</p>}
    </div>
  );
}

// ───────────── layout
export function Section({ title, lead, action, children }: { title: string; lead?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: flow }}>
      <header className="mb-10 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div className="grid max-w-xl gap-3">
          <h1 className="wide text-4xl sm:text-5xl">{title}</h1>
          {lead && <p className="text-soft">{lead}</p>}
        </div>
        {action}
      </header>
      {children}
    </motion.div>
  );
}

/** Exclusive choices that wrap instead of scrolling. */
export function Choices<T extends string>({ label, value, onChange, options, showLabel }: { label: string; value: T; onChange: (v: T) => void; options: readonly { value: T; label: ReactNode }[]; showLabel?: boolean }) {
  const id = useId();
  return (
    <fieldset className="grid min-w-0 gap-1.5">
      <legend className={showLabel ? "mb-1.5 px-5 text-sm text-soft" : "sr-only"}>{label}</legend>
      <div className="flex flex-wrap gap-1">
        {options.map((o) => (
          <label key={o.value} className={cx("relative isolate grid min-h-11 min-w-11 place-items-center rounded-full px-4 text-sm font-medium transition-colors duration-300 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent", value === o.value ? "text-on-fill" : "text-soft hover:bg-press hover:text-ink")}>
            <input type="radio" name={id} className="sr-only" checked={value === o.value} onChange={() => onChange(o.value)} />
            {value === o.value && <motion.span aria-hidden layoutId={id} transition={springy} className="lit glow absolute inset-0 -z-10 rounded-full" />}
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The last real value, so a dialog still has its words while it fades out. */
export function useKept<T>(value: T | null): T | null {
  const [kept, setKept] = useState(value);
  if (value !== null && value !== kept) setKept(value);
  return value ?? kept;
}

// ───────────── words
export const count = (n: number, one: string, many = one + "s") => `${n.toLocaleString()} ${n === 1 ? one : many}`;
/** For the middle of a sentence: today at 14:05, yesterday, on Monday, on 4 March */
export function when(iso: string) {
  const d = dayName(iso);
  return d === "Today" ? `today at ${clock(iso)}` : d === "Yesterday" ? "yesterday" : `on ${d}`;
}
export const capital = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);
export const isOver = (iso: string | null) => !!iso && new Date(iso).getTime() <= Date.now();
export const restrictionText = (r: { type: string; expires_at: string | null }) =>
  `${r.type === "mute" ? "Muted" : "Suspended"} ${r.expires_at ? `until ${full(r.expires_at)}` : "with no end date"}`;

export const CATEGORIES: Record<ReportCategory, string> = {
  spam: "Spam", harassment: "Harassment", inappropriate: "Inappropriate content", impersonation: "Impersonation", other: "Something else",
};
export const DURATIONS = [
  { value: "15", label: "15 minutes" }, { value: "60", label: "1 hour" }, { value: "1440", label: "1 day" },
  { value: "10080", label: "7 days" }, { value: "43200", label: "30 days" }, { value: "none", label: "No end" },
] as const;
export type Duration = (typeof DURATIONS)[number]["value"];
export const forHowLong = (minutes: number | null) =>
  minutes === null ? "with no end date" : `for ${DURATIONS.find((d) => d.value === String(minutes))?.label ?? count(minutes, "minute")}`;

/** Display names for ids, with words for accounts that are gone or still loading. `first` starts a sentence. */
export function useNames(ids: (string | null | undefined)[]) {
  const person = usePeople(ids);
  return (id: string | null | undefined, first?: boolean) => {
    const known = person(id)?.display_name;
    if (known) return known; // never recased: it's how they write their own name
    const words = id ? "someone" : "a deleted account";
    return first ? capital(words) : words;
  };
}

/** Ranks of these people as the database sees them: highest role, or -1 without any. Undefined until known. */
export function useRanks(ids: (string | null | undefined)[]) {
  const key = [...new Set(ids.filter((x): x is string => !!x))].sort().join();
  const load = useLoad(async () => {
    const all = key ? key.split(",") : [];
    const ranks = new Map(all.map((id) => [id, -1]));
    if (!all.length) return ranks;
    const roles = new Map((await api.roles()).map((r) => [r.id, r.rank]));
    for (let i = 0; i < all.length; i += 80) {
      for (const g of await api.rolesOf(all.slice(i, i + 80))) ranks.set(g.user_id, Math.max(ranks.get(g.user_id) ?? -1, roles.get(g.role_id) ?? -1));
    }
    return ranks;
  }, key);
  return (id: string | null | undefined) => (id ? load.data?.get(id) : undefined);
}
