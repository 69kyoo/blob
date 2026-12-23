"use client";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown } from "lucide-react";
import { Dots, flow } from "@/components/ui";
import { useApp } from "@/lib/app";
import { emptyThread } from "@/lib/chat/reducer";
import { rows } from "@/lib/chat/rows";
import { useChat, useStore } from "@/lib/chat/store";
import { usePerson } from "@/lib/people";
import { oneLine } from "@/lib/chat/format";
import { seenBy } from "@/lib/chat/reads";
import { dayName, useToday } from "@/lib/time";
import type { Message } from "@/lib/types";
import { systemLine, ThreadLoading, Trouble } from "./bits";
import { Bubble, type Actions } from "./message";

type Props = { id: string; name: string; group: boolean; unread: number; newAfter: number | null; silent: boolean; present: boolean; actions: Actions; people: ReadonlyMap<string, string>; canPin: boolean; reads: ReadonlyMap<string, number> };

export const Messages = memo(function Messages(props: Props) {
  const store = useStore();
  const status = useChat((s) => s.threads[props.id]?.status ?? "idle");
  if (status === "error") return <div className="grid min-h-0 flex-1 place-items-center"><Trouble onRetry={() => void store.load(props.id)}>These messages didn't load.</Trouble></div>;
  if (status !== "ready") return <div className="min-h-0 flex-1"><ThreadLoading /></div>;
  return <Log {...props} />;
});

function Log({ id, name, group, unread, newAfter, silent, present, actions, people, canPin, reads }: Props) {
  const { me, calm, toast } = useApp();
  const store = useStore();
  const t = useChat((s) => s.threads[id]) ?? emptyThread;
  const lines = useMemo(() => rows(t, me.id, newAfter), [t, me.id, newAfter]);
  const seen = useMemo(() => seenBy(t.messages, me.id, reads), [t.messages, me.id, reads]);
  useToday();
  const byId = useMemo(() => new Map(t.messages.map((m) => [m.id, m])), [t.messages]);
  const first = t.messages[0]?.id, newest = t.messages.at(-1);
  const [since] = useState(newest?.id ?? 0); // later ones arrive with a movement, history does not
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const height = useRef(0);
  const was = useRef<{ first?: number; pending: number } | null>(null);
  const [away, setAway] = useState(false);

  // ───────────── where the scroll stays
  useLayoutEffect(() => {
    const el = scroller.current!;
    const before = was.current;
    if (!before) {
      const mark = el.querySelector<HTMLElement>("[data-new]");
      el.scrollTop = mark ? mark.offsetTop - el.clientHeight * 0.25 : el.scrollHeight;
      stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      setAway(!stick.current);
    } else {
      if (t.pending.length > before.pending) stick.current = true;
      if (stick.current) el.scrollTop = el.scrollHeight;
      else if (first !== undefined && before.first !== undefined && first < before.first) el.scrollTop += el.scrollHeight - height.current;
    }
    was.current = { first, pending: t.pending.length };
    height.current = el.scrollHeight;
  }, [lines, first, t.pending.length, t.older]);
  useEffect(() => {
    const el = scroller.current!;
    const watch = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight;
      height.current = el.scrollHeight;
    });
    watch.observe(el);
    watch.observe(content.current!);
    return () => watch.disconnect();
  }, []);
  const scrolled = () => {
    const el = scroller.current!;
    const low = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stick.current = low;
    setAway(!low);
  };

  // ───────────── reading
  useEffect(() => {
    const tell = () => store.setReading(id, present && !away && document.visibilityState === "visible");
    tell();
    document.addEventListener("visibilitychange", tell);
    return () => { document.removeEventListener("visibilitychange", tell); store.setReading(id, false); };
  }, [store, id, present, away]);

  // ───────────── older pages; observing again after each one keeps going while the top is still in view
  useEffect(() => {
    if (!t.hasMore || t.older !== "idle") return;
    const watch = new IntersectionObserver(([e]) => { if (e?.isIntersecting) void store.loadOlder(id); }, { root: scroller.current, rootMargin: "500px 0px 0px" });
    watch.observe(top.current!);
    return () => watch.disconnect();
  }, [store, id, t.hasMore, t.older, first]);

  // someone asked for one message: from a quote, a search, or the pinned ones
  const target = useChat((s) => (s.target?.id === id ? s.target.message : null));
  useEffect(() => {
    if (target === null || !present) return;
    store.arrived();
    stick.current = false;
    void store.reach(id, target).then((ok) => {
      if (!ok) return toast("That message couldn't be reached. It may be gone or very far back.");
      requestAnimationFrame(() => {
        const el = scroller.current?.querySelector<HTMLElement>(`[data-mid="${target}"]`);
        if (!el) return;
        stick.current = false;
        el.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
        el.focus({ preventScroll: true });
        el.setAttribute("data-lit", "");
        setTimeout(() => el.removeAttribute("data-lit"), 2200);
      });
    });
  }, [store, id, target, present, calm, toast]);

  const keys = (e: KeyboardEvent) => {
    if (!scroller.current?.contains(e.target as Node)) return; // the action sheet is a portal
    if (e.key === "Escape" && !(e.target as Element).closest("[role=menu]")) return scroller.current.closest("section")?.querySelector("textarea")?.focus();
    if ((e.key !== "ArrowUp" && e.key !== "ArrowDown") || (e.target as Element).closest("[role=menu]")) return;
    const all = [...content.current!.querySelectorAll<HTMLElement>("[data-mid]")];
    const at = all.findIndex((n) => n.contains(document.activeElement));
    const next = at < 0 ? all.at(-1) : all[at + (e.key === "ArrowUp" ? -1 : 1)];
    if (!next) return;
    e.preventDefault();
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: "nearest" });
  };
  const down = () => { stick.current = true; scroller.current!.scrollTo({ top: scroller.current!.scrollHeight, behavior: calm ? "auto" : "smooth" }); };

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scroller} onScroll={scrolled} onKeyDown={keys} role="log" aria-live="off" aria-label={`Messages with ${name}. Arrow keys move between messages.`} tabIndex={0}
        className="relative h-full overflow-y-auto overflow-x-hidden overscroll-contain outline-none [mask-image:linear-gradient(transparent,#000_2rem,#000_calc(100%-1.25rem),transparent)] [overflow-anchor:none] focus-visible:shadow-[inset_0_0_60px_-10px_rgb(var(--glow)/0.5)]">
        <div ref={content} className="mx-auto flex min-h-full w-full max-w-[44rem] flex-col justify-end pb-5 pt-10">
          <div ref={top} aria-hidden />
          {t.hasMore && <div className="grid min-h-12 place-items-center text-faint">
            {t.older === "error" ? <button type="button" className="min-h-10 rounded-full px-4 text-sm text-accent hover:bg-press" onClick={() => void store.loadOlder(id)}>Older messages didn't load. Try again</button> : t.older === "loading" && <Dots label="Loading older messages" />}
          </div>}
          {!lines.length && <p className="px-6 pb-16 text-center text-lg text-soft">{group ? "Nothing written yet. Say the first thing." : `This is the start of you and ${name}. Say hello.`}</p>}
          <ol>
            {lines.map((r) => {
              if (r.type === "day") return <li key={r.key} className="pb-1 pt-7 text-center text-xs text-faint"><time dateTime={r.at}>{dayName(r.at)}</time></li>;
              if (r.type === "new") return <li key={r.key} data-new className="grid place-items-center pb-1 pt-6"><span className="lit glow rounded-full px-3.5 py-0.5 text-xs font-semibold">New</span></li>;
              if (r.type === "system") return <System key={r.key} m={r.m} />;
              const mine = r.m.sender_id === me.id;
              return <Bubble key={r.key} m={r.m} mine={mine} first={r.first} last={r.last} group={group} fresh={!!r.pending || r.m.id > since} silent={silent} pending={r.pending} actions={actions} people={people} canPin={canPin} seen={seen?.id === r.m.id ? seen.who : undefined}
                original={r.m.reply_to_id ? byId.get(r.m.reply_to_id) ?? t.originals[r.m.reply_to_id] : undefined} />;
            })}
          </ol>
        </div>
      </div>
      <AnimatePresence>
        {away && (
          <motion.button type="button" onClick={down} aria-label={unread ? `Go to the latest messages, ${unread} new` : "Go to the latest messages"}
            initial={{ opacity: 0, scale: 0.6, x: "-50%" }} animate={{ opacity: 1, scale: 1, x: "-50%" }} exit={{ opacity: 0, scale: 0.6, x: "-50%" }} transition={{ duration: 0.3, ease: flow }}
            className={`absolute bottom-3 left-1/2 flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 text-sm font-medium ${unread ? "lit glow" : "lifted bg-raised text-soft"}`}>
            {unread > 0 && <span>{unread} new</span>}<ArrowDown aria-hidden className="size-4.5" />
          </motion.button>
        )}
      </AnimatePresence>
      <Announcer m={newest && newest.id > since && newest.sender_id !== me.id && !newest.deleted_at ? newest : null} />
    </div>
  );
}

const System = memo(function System({ m }: { m: Message }) {
  const { me } = useApp();
  const p = usePerson(m.sender_id);
  return <li className="px-8 pb-1 pt-4 text-center text-sm text-faint [overflow-wrap:anywhere]">{systemLine(m, me.id, p?.display_name)}</li>;
});
/** Reads out only what just arrived, not older pages. */
function Announcer({ m }: { m: Message | null }) {
  const { me } = useApp();
  const p = usePerson(m?.sender_id);
  return <p aria-live="polite" className="sr-only">{m && (m.kind === "system" ? systemLine(m, me.id, p?.display_name) : `${p?.display_name ?? "New message"}: ${oneLine(m, 300)}`)}</p>;
}
