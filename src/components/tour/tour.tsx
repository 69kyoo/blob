"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { SendHorizontal, X } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { AuraPicker, FormPicker, ThemePicker } from "@/components/settings/pickers";
import { Button, Dots, Field, IconButton, Words, cx, flow, springy } from "@/components/ui";
import { useApp } from "@/lib/app";
import { AURAS, type AuraForm, type AuraKey } from "@/lib/auras";

type Person = { name: string; look: { display_name: string; avatar_path: null; aura: AuraKey; aura_form: AuraForm } };
const person = (name: string, aura: AuraKey): Person => ({ name, look: { display_name: name, avatar_path: null, aura, aura_form: "calm" } });
const cast = [person("Echo", "indigo"), person("Ember", "rose"), person("Tide", "dusk")] as const;
const echo = cast[0];

/** `light`: where the glow behind the scene rests, as fractions of the viewport from its centre. */
const steps = [
  { title: "Say something", body: "Write to Echo and press Enter. Echo is a practice partner, not a member.", done: "Sent, and answered.", light: { x: -0.1, y: 0.3, w: 1.5 } },
  { title: "Answer one message", body: "Press Reply under something Echo said. Your answer keeps a piece of it.", done: "Now it's clear what you're answering.", light: { x: -0.25, y: 0, w: 1 } },
  { title: "Fix a mistake", body: "Press Edit under a message of yours. People can see that it was edited.", done: "Fixed.", light: { x: 0.25, y: 0, w: 1 } },
  { title: "Take it back", body: "Delete one of your messages. The words are erased for everyone, and a note stays where they were.", done: "Those words are gone.", light: { x: 0.3, y: 0.15, w: 0.8 } },
  { title: "Bring people together", body: "Choose at least two people. They join your light, and then the group needs a name.", done: "That's a group.", light: { x: 0.1, y: -0.05, w: 1.2 } },
  { title: "Light or dark", body: "This one is real: it changes Blob right now, and you can change it again in settings.", done: "That's your theme now.", light: { x: 0, y: 0.1, w: 1.8 } },
  { title: "Pick your light", body: "Try them on. Nothing changes on your profile unless you keep one.", done: "It's on your profile.", light: { x: 0, y: 0, w: 1.3 } },
] as const;

/** Opens once after onboarding and remembers that it was finished or skipped. */
export function AutoTour() {
  const { me, settings, saveSettings } = useApp();
  const [open, setOpen] = useState(false);
  const wanted = useRef(!!me.onboarded_at && !settings.tour_completed_at);
  useEffect(() => {
    if (!wanted.current) return;
    const t = setTimeout(() => { wanted.current = false; setOpen(true); }, 1400); // the Blob arrives first
    return () => clearTimeout(t);
  }, []);
  return <Tour open={open} onClose={() => { setOpen(false); saveSettings({ tour_completed_at: new Date().toISOString() }); }} />;
}

/** A practice area over the whole screen. Escape or Skip leaves it. */
export function Tour({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return null;
  return createPortal(<AnimatePresence>{open && <Scene onClose={onClose} />}</AnimatePresence>, document.body);
}

function Scene({ onClose }: { onClose: () => void }) {
  const { me, calm } = useApp();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [did, setDid] = useState<ReadonlySet<number>>(new Set());
  const [beat, setBeat] = useState(0);
  const [aura, setAura] = useState<AuraKey>(me.aura);
  const [form, setForm] = useState<AuraForm>(me.aura_form);
  const chat = usePractice((i) => finish(i));
  const step = steps[at]!;
  const last = at === steps.length - 1;
  const color = AURAS[aura];

  function finish(i: number) {
    setBeat((b) => b + 1);
    setDid((d) => new Set(d).add(i));
  }
  function go(to: number) {
    chat.settle(to);
    setAt(to);
  }

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const page = document.documentElement.style;
    const overflow = page.overflow;
    page.overflow = "hidden";
    return () => { page.overflow = overflow; before?.focus?.(); };
  }, []);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [at]);

  // On the document, so it still works after the focused button has disappeared.
  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (e) => {
    if (e.key === "Escape" && !e.defaultPrevented) onClose();
    if (e.key !== "Tab") return;
    const all = [...root.current!.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled)")].filter((n) => n.offsetParent && !(n instanceof HTMLInputElement && n.type === "radio" && !n.checked));
    const first = all[0], end = all.at(-1), on = document.activeElement;
    if (e.shiftKey && (on === first || !root.current!.contains(on))) { e.preventDefault(); end?.focus(); }
    else if (!e.shiftKey && (on === end || !root.current!.contains(on))) { e.preventDefault(); first?.focus(); }
  };
  useEffect(() => {
    const press = (e: KeyboardEvent) => keys.current(e);
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  }, []);

  return (
    <motion.div ref={root} role="dialog" aria-modal="true" aria-labelledby={id}
      className="fixed inset-0 z-50 flex h-dvh flex-col overflow-hidden bg-paper"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45, ease: flow }}>
      <motion.div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -ml-[60vmin] -mt-[60vmin] size-[120vmin]" initial={false}
        animate={{ x: `${step.light.x * 100}vw`, y: `${step.light.y * 100}dvh`, scaleX: step.light.w }} transition={{ type: "spring", stiffness: 40, damping: 14 }}>
        <motion.div key={beat} className="size-full" initial={beat ? { scale: 1.22, opacity: 0.4 } : { scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 0.22 }} transition={{ duration: 1.4, ease: flow }}
          style={{ background: `radial-gradient(closest-side, ${color.core}, ${color.mid} 38%, ${color.mid}40 66%, transparent)` }} />
      </motion.div>

      <header className="relative z-10 grid gap-2 pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-8">
        <div className="flex items-center justify-between gap-4">
          <p id={id} className="text-sm font-medium"><span className="sr-only">Tour. </span>Practice area. Nothing here is sent.</p>
          <Button look="bare" className="min-h-11! w-auto! shrink-0" onClick={onClose}>Skip tour</Button>
        </div>
        <div role="progressbar" aria-label="Tour" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at + 1} aria-valuetext={`Part ${at + 1} of ${steps.length}`} className="relative mr-2 h-2 sm:mr-0">
          <span className="absolute inset-x-1 top-1/2 h-1 -translate-y-1/2 rounded-full bg-press" />
          <motion.span className="absolute inset-y-0 left-0 rounded-full" initial={false} style={{ background: `linear-gradient(90deg, ${color.edge}, ${color.core})`, boxShadow: `0 0 18px ${color.mid}` }}
            animate={{ width: `${((at + 1) / steps.length) * 100}%` }} transition={calm ? { duration: 0 } : { type: "spring", stiffness: 90, damping: 15 }} />
        </div>
      </header>

      <div ref={scroller} className="relative flex-1 overflow-y-auto overscroll-contain px-5 sm:px-8">
        <div className="mx-auto grid min-h-full max-w-5xl content-start gap-6 py-6 lg:grid-cols-[2fr_3fr] lg:content-center lg:items-center lg:gap-16">
          <div ref={heading} tabIndex={-1} className="grid gap-2 outline-none">
            <Words as="h2" text={step.title} className="wide text-[clamp(1.75rem,7vw,3rem)]" />
            <p className="text-soft lg:text-lg">{step.body}</p>
            <p aria-live="polite" className="min-h-6 font-medium">
              {did.has(at) && <motion.span className="inline-block" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: flow }}>{step.done}</motion.span>}
            </p>
          </div>
          <motion.div key={at < 4 ? "chat" : at} className="min-w-0" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: flow }}>
            {at < 4 && <Practice chat={chat} at={at} />}
            {at === 4 && <Gather mine={{ display_name: me.display_name, avatar_path: me.avatar_path, aura, aura_form: form }} onDone={() => finish(4)} />}
            {at === 5 && <div className="max-w-sm"><ThemePicker onChanged={() => finish(5)} /></div>}
            {at === 6 && <Light {...{ aura, form, setAura, setForm }} onKept={() => finish(6)} />}
          </motion.div>
        </div>
      </div>

      <footer className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-8">
        <Button look="bare" className="w-auto!" disabled={at === 0} onClick={() => go(at - 1)}>Back</Button>
        <Button look={did.has(at) || last ? "lit" : "quiet"} className="w-auto! min-w-32" onClick={() => (last ? onClose() : go(at + 1))}>{last ? "Finish" : "Next"}</Button>
      </footer>
    </motion.div>
  );
}

// ───────────── the practice conversation

type Line = { id: number; mine: boolean; text: string; quote?: string; edited?: boolean; gone?: boolean };
type Mode = { kind: "new" } | { kind: "reply" | "edit"; line: Line };

function usePractice(finish: (step: number) => void) {
  const [lines, setLines] = useState<Line[]>([{ id: 1, mine: false, text: "Hi, I'm Echo. Try things out on me." }]);
  const [mode, setMode] = useState<Mode>({ kind: "new" });
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const next = useRef(1);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const add = (line: Omit<Line, "id">) => setLines((l) => [...l, { ...line, id: ++next.current }]);
  const answer = (say: string) => {
    timers.current.forEach(clearTimeout);
    setTyping(true);
    timers.current = [setTimeout(() => { setTyping(false); add({ mine: false, text: say }); }, 1500)];
  };
  return {
    lines, mode, text, typing, setText,
    start(m: Mode) { setMode(m); setText(m.kind === "edit" ? m.line.text : ""); },
    cancel() { setMode({ kind: "new" }); setText(""); },
    send() {
      const body = text.trim();
      if (!body) return false;
      if (mode.kind === "edit") {
        const { id } = mode.line;
        if (body !== mode.line.text) { setLines((l) => l.map((x) => (x.id === id ? { ...x, text: body, edited: true } : x))); finish(2); }
      } else {
        add({ mine: true, text: body, quote: mode.kind === "reply" ? mode.line.text : undefined });
        answer(mode.kind === "reply" ? "That helps. I know exactly which message you mean." : "Got it. In a real conversation, your message shows up right away.");
        finish(mode.kind === "reply" ? 1 : 0);
      }
      setMode({ kind: "new" });
      setText("");
      return true;
    },
    remove(id: number) {
      setLines((l) => l.map((x) => (x.id === id ? { ...x, text: "", quote: undefined, edited: false, gone: true } : x)));
      setMode({ kind: "new" });
      setText("");
      finish(3);
    },
    /** Gives a step something to work on when the person skipped ahead. */
    settle(step: number) {
      setMode({ kind: "new" });
      setText("");
      if ((step === 2 || step === 3) && !lines.some((l) => l.mine && !l.gone)) add({ mine: true, text: step === 2 ? "See you at sevn" : "This was meant for someone else" });
    },
  };
}

function Practice({ chat, at }: { chat: ReturnType<typeof usePractice>; at: number }) {
  const log = useRef<HTMLOListElement>(null);
  const box = useRef<HTMLFormElement>(null);
  const { lines, mode, typing } = chat;
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [lines.length, typing]);
  const focus = () => requestAnimationFrame(() => box.current?.querySelector("input")?.focus());
  const act = (m: Mode) => { chat.start(m); focus(); };

  return (
    <div className="grid gap-3">
      <ol ref={log} role="log" aria-label="Practice conversation with Echo" className="flex max-h-[44dvh] min-h-52 flex-col gap-2 overflow-y-auto overscroll-contain px-1 py-2 [&>li:first-child]:mt-auto">
        <AnimatePresence initial={false}>
          {lines.map((l) => (
            <motion.li key={l.id} className={cx("flex items-end gap-3", l.mine && "justify-end")} style={{ transformOrigin: l.mine ? "bottom right" : "bottom left" }}
              initial={{ opacity: 0, y: 24, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={springy}>
              {!l.mine && <Avatar of={echo.look} size={36} className="mb-1.5 ml-1" />}
              <div className={cx("grid min-w-0 max-w-[80%] gap-0.5", l.mine ? "justify-items-end" : "justify-items-start")}>
                <span className="sr-only">{l.mine ? "You" : "Echo"}:</span>
                {l.gone ? (
                  <motion.p initial={{ opacity: 0, filter: "blur(10px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} transition={{ duration: 0.6 }} className="rounded-3xl bg-veil px-5 py-3 text-soft">Message deleted</motion.p>
                ) : (
                  <div className={cx("max-w-full rounded-3xl px-5 py-3 [overflow-wrap:anywhere]", l.mine ? "lit" : "bg-veil", mode.kind !== "new" && mode.line.id === l.id && "glow")}>
                    {l.quote && <p className="mb-1.5 line-clamp-2 rounded-2xl bg-black/20 px-3 py-1.5 text-sm">{l.quote}</p>}
                    <p>{l.text}{l.edited && <span className="ml-2 text-sm">(edited)</span>}</p>
                  </div>
                )}
                {!l.gone && ((!l.mine && at === 1) || (l.mine && at >= 2)) && (
                  <Small bad={at === 3} label={`${at === 1 ? "Reply to" : at === 2 ? "Edit" : "Delete"}: ${l.text}`}
                    onClick={() => (at === 3 ? chat.remove(l.id) : act({ kind: at === 1 ? "reply" : "edit", line: l }))}>
                    {at === 1 ? "Reply" : at === 2 ? "Edit" : "Delete"}
                  </Small>
                )}
              </div>
            </motion.li>
          ))}
          {typing && (
            <motion.li key="typing" className="flex items-center gap-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
              <Avatar of={echo.look} size={36} className="ml-1" />
              <span className="grid min-h-12 place-items-center rounded-3xl bg-veil px-5 text-accent"><Dots label="Echo is typing" /></span>
            </motion.li>
          )}
        </AnimatePresence>
      </ol>
      <form ref={box} className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (chat.send()) focus(); }}
        onKeyDown={(e) => { if (e.key === "Escape" && mode.kind !== "new") { e.preventDefault(); chat.cancel(); focus(); } }}>
        {mode.kind !== "new" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-2 pl-5 text-sm text-soft">
            <p className="min-w-0 flex-1 truncate">{mode.kind === "reply" ? `Replying to “${mode.line.text}”` : "Editing your message"}</p>
            <IconButton label={mode.kind === "reply" ? "Stop replying" : "Stop editing"} onClick={() => { chat.cancel(); focus(); }}><X /></IconButton>
          </motion.div>
        )}
        <Field label="Practice message" hideLabel placeholder={mode.kind === "edit" ? "Edit your message" : "Message Echo"} value={chat.text} maxLength={400} autoComplete="off" enterKeyHint="send"
          onChange={(e) => chat.setText(e.target.value)}
          end={<IconButton type="submit" label={mode.kind === "edit" ? "Save the edit" : "Send"} disabled={!chat.text.trim()} className="text-accent"><SendHorizontal /></IconButton>} />
      </form>
    </div>
  );
}

function Small({ children, label, bad, onClick }: { children: ReactNode; label: string; bad?: boolean; onClick: () => void }) {
  return (
    <motion.button type="button" aria-label={label} onClick={onClick} initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      className={cx("min-h-11 rounded-full bg-paper/80 px-4 text-sm font-medium transition-colors hover:bg-press", bad ? "text-bad" : "text-accent")}>
      {children}
    </motion.button>
  );
}

// ───────────── a group: people move into one light

function Gather({ mine, onDone }: { mine: Person["look"] | { display_name: string; avatar_path: string | null; aura: AuraKey; aura_form: AuraForm }; onDone: () => void }) {
  const [inside, setInside] = useState<number[]>([]);
  const [name, setName] = useState("");
  const [made, setMade] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const count = inside.length + 1;
  const spot = (order: number) => {
    const r = count === 1 ? 0 : made ? 24 : 36;
    const turn = (order / count) * Math.PI * 2 - Math.PI / 2;
    return { x: Math.cos(turn) * r, y: Math.sin(turn) * r - 56 };
  };
  const names = ["You", ...inside.map((i) => cast[i]!.name)];
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

  return (
    <div className="grid justify-items-center gap-4">
      <div role="group" aria-label="People to choose" className="relative h-64 w-full max-w-sm">
        <motion.span aria-hidden className="pool absolute left-1/2 top-1/2 -ml-32 -mt-46 size-64" initial={false} animate={{ scale: 0.55 + count * 0.17 + (made ? 0.15 : 0) }} transition={{ type: "spring", stiffness: 90, damping: 11 }} />
        <motion.span className="absolute left-1/2 top-1/2 -ml-8 -mt-8" initial={false} animate={spot(0)} transition={{ type: "spring", stiffness: 130, damping: 15 }}><Avatar of={mine} size={64} /></motion.span>
        {cast.map((p, i) => {
          const order = inside.indexOf(i);
          const on = order >= 0;
          return (
            <motion.button key={p.name} type="button" aria-pressed={on} aria-label={p.name} disabled={!!made}
              onClick={() => { setError(null); setInside((g) => (on ? g.filter((x) => x !== i) : [...g, i])); }}
              className={cx("absolute left-1/2 top-1/2 -ml-8 -mt-8 size-16 rounded-full", made && !on && "pointer-events-none")} initial={false}
              animate={{ ...(on ? spot(order + 1) : { x: (i - 1) * 96, y: 64 }), opacity: made && !on ? 0 : 1 }} transition={{ type: "spring", stiffness: 130, damping: 15 }}>
              <Avatar of={p.look} size={64} />
              {!on && <span className="absolute inset-x-0 top-full pt-1.5 text-center text-sm">{p.name}</span>}
            </motion.button>
          );
        })}
      </div>
      {made ? (
        <motion.div className="grid justify-items-center gap-1 text-center" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: flow }}>
          <p className="wide max-w-full text-2xl [overflow-wrap:anywhere]">{made}</p>
          <p className="text-soft">{list}</p>
          <Button look="bare" className="w-auto!" onClick={() => { setMade(null); setInside([]); setName(""); }}>Start over</Button>
        </motion.div>
      ) : (
        <form className="grid w-full max-w-sm gap-3" noValidate onSubmit={(e) => {
          e.preventDefault();
          if (inside.length < 2) return setError("Choose at least two people first.");
          if (!name.trim()) return setError("Give the group a name.");
          setMade(name.trim());
          onDone();
        }}>
          <p role="status" className="sr-only">{inside.length ? `In the group: ${list}` : "Only you so far"}</p>
          <Field label="Group name" value={name} maxLength={60} autoComplete="off" placeholder="Sunday dinner" error={error} onChange={(e) => { setName(e.target.value); setError(null); }} />
          <Button type="submit" look={inside.length >= 2 && name.trim() ? "lit" : "quiet"} className="w-full">Create group</Button>
        </form>
      )}
    </div>
  );
}

// ───────────── the real profile, only when kept

function Light({ aura, form, setAura, setForm, onKept }: { aura: AuraKey; form: AuraForm; setAura: (a: AuraKey) => void; setForm: (f: AuraForm) => void; onKept: () => void }) {
  const { me, can, saveProfile, fail } = useApp();
  const [busy, setBusy] = useState(false);
  const changed = aura !== me.aura || form !== me.aura_form;
  return (
    <div className="grid gap-5">
      <div className="grid justify-items-center py-3"><Avatar of={{ ...me, aura, aura_form: form }} size={128} /></div>
      <AuraPicker value={aura} onChange={setAura} disabled={busy} />
      <FormPicker value={form} aura={aura} onChange={setForm} disabled={busy} />
      {can("profile.edit") && (
        <Button look="quiet" className="w-full" disabled={!changed} busy={busy} onClick={async () => {
          setBusy(true);
          try { await saveProfile({ aura, aura_form: form }); onKept(); } catch (e) { fail(e); } finally { setBusy(false); }
        }}>{changed ? "Keep this light" : "This is your light"}</Button>
      )}
    </div>
  );
}
