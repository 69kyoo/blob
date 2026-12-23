"use client";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Pencil } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { useBlob, useStation } from "@/components/blob/stage";
import { AuraPicker, FormPicker, PicturePicker, SavePhase, usePicture, useSaveLook } from "@/components/settings/pickers";
import { Button, Field, TextArea, Words, cx, flow } from "@/components/ui";
import { useApp } from "@/lib/app";
import { AURAS, FORMS, type AuraForm, type AuraKey } from "@/lib/auras";
import { explain } from "@/lib/errors";
import { useBox } from "./hold";

type Draft = { step: number; display_name: string; bio: string; aura: AuraKey; aura_form: AuraForm };
const steps = ["name", "picture", "bio", "light", "review"] as const;
type Step = (typeof steps)[number];

const words: Record<Step, { title: string; body: string }> = {
  name: { title: "What should people call you?", body: "This is the name people see in conversations." },
  picture: { title: "Put a face to the light", body: "A photo or a drawing. Without one, people see your initial." },
  bio: { title: "What should people know about you?", body: "Optional. Anyone in Blob can read it." },
  light: { title: "Choose your light", body: "It surrounds your picture everywhere in Blob." },
  review: { title: "This is how people will see you", body: "Choose any part to change it. You can also change it later in settings." },
};

/** Where the Blob goes for each question. x and y are fractions of the anchor's height, away from its centre. size is the Blob's height, also in anchor heights. */
const poses: Record<Step, { x: number; y: number; size: number; stretch: number; held: number }> = {
  name: { x: 0, y: 0, size: 1.16, stretch: 2.1, held: 1 },
  picture: { x: 0, y: -0.02, size: 1.12, stretch: 1, held: 0.62 },
  bio: { x: -0.1, y: 0.05, size: 0.86, stretch: 1.25, held: 0.44 },
  light: { x: 0.04, y: 0, size: 1.18, stretch: 1, held: 0.5 },
  review: { x: 0, y: 0, size: 1.12, stretch: 1.1, held: 0.62 },
};

function read(key: string): Partial<Draft> {
  try { return JSON.parse(sessionStorage.getItem(key) ?? "{}") as Partial<Draft>; } catch { return {}; }
}

export function Onboarding() {
  const { me, can, calm } = useApp();
  const router = useRouter();
  const blob = useBlob();
  const save = useSaveLook();
  const pic = usePicture();
  const key = `blob-welcome-${me.id}`;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [fromReview, setFromReview] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState<"uploading" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const box = useBox(anchor);
  const typing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // The draft is only known in the browser, so the first question appears after mounting.
  useEffect(() => {
    const d = read(key);
    const aura = d.aura && d.aura in AURAS && (!AURAS[d.aura].vip || can("vip.auras")) ? d.aura : me.aura;
    setDraft({
      step: Math.min(Math.max(Math.trunc(Number(d.step)) || 0, 0), steps.length - 1),
      display_name: String(d.display_name ?? me.display_name).slice(0, 40), bio: String(d.bio ?? me.bio).slice(0, 280),
      aura, aura_form: d.aura_form && d.aura_form in FORMS ? d.aura_form : me.aura_form,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!draft || done) return;
    try { sessionStorage.setItem(key, JSON.stringify(draft)); } catch { /* private mode: only a reload would lose it */ }
  }, [draft, done, key]);
  useEffect(() => () => { clearTimeout(typing.current); blob.ripple(false); }, [blob]);

  const at = draft?.step ?? 0;
  const step = steps[at]!;
  const look = {
    display_name: draft?.display_name.trim() || me.username, avatar_path: me.avatar_path,
    aura: draft?.aura ?? me.aura, aura_form: draft?.aura_form ?? me.aura_form,
  };
  const has = pic.picture === undefined ? !!me.avatar_path : !!pic.picture;

  // The Blob always sits exactly behind what it holds, whatever the layout.
  const pose = poses[step];
  const wide = !!box && box.vw >= 1024;
  const h = box?.height ?? 0;
  const dx = pose.x * h * (wide ? 1.4 : 0.8), dy = pose.y * h;
  const stretch = box && h ? Math.max(1, Math.min(pose.stretch, (box.width * 1.12) / (pose.size * h))) : pose.stretch;
  useStation(
    done ? { x: 0.5, y: 0.5, size: 1.9, stretch: 1.15, intensity: 1, aura: look.aura, form: "pulse" }
    : box && draft ? {
      x: +((box.left + box.width / 2 + dx) / box.vw).toFixed(3), y: +((box.top + h / 2 + dy) / box.vh).toFixed(3),
      size: +((pose.size * h * Math.sqrt(stretch) * (dragging ? 1.3 : 1)) / Math.min(box.vw, box.vh)).toFixed(3), stretch: +stretch.toFixed(2),
      intensity: 1, aura: look.aura, form: look.aura_form,
    } : { x: 0.5, y: 0.25, size: 0.2, intensity: 0.4, aura: look.aura, form: look.aura_form },
  );

  // Every new question takes the focus: its field where there is a real keyboard, its headline elsewhere.
  const settled = draft !== null;
  useEffect(() => {
    if (!settled) return;
    const field = matchMedia("(pointer: fine)").matches ? form.current?.querySelector<HTMLElement>("[data-first]") : null;
    (field ?? heading.current)?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [at, settled]);

  const set = useCallback((patch: Partial<Draft>) => setDraft((d) => d && { ...d, ...patch }), []);
  const typed = (patch: Partial<Draft>) => {
    set(patch);
    setError(null);
    blob.ripple(true);
    clearTimeout(typing.current);
    typing.current = setTimeout(() => blob.ripple(false), 700);
  };
  const go = (to: number, returning = false) => {
    setError(null);
    setFromReview(returning);
    set({ step: to });
    blob.pulse(0.3);
  };

  async function finish(d: Draft) {
    setError(null);
    try {
      await save({ display_name: d.display_name.trim(), bio: d.bio.trim(), aura: d.aura, aura_form: d.aura_form, onboarded_at: new Date().toISOString() }, pic.picture, setPhase);
    } catch (e) {
      setPhase(null);
      setError(explain(e));
      return;
    }
    setPhase(null);
    setDone(true);
    try { sessionStorage.removeItem(key); } catch { /* nothing was kept */ }
    blob.pulse(1);
    setTimeout(() => { router.replace("/"); router.refresh(); }, calm ? 700 : 1700);
  }
  function next() {
    if (!draft || phase || done || pic.busy) return;
    if (step === "name" && !draft.display_name.trim()) {
      setError("Enter a name so people know who is writing.");
      form.current?.querySelector<HTMLElement>("[data-first]")?.focus();
      return;
    }
    if (step === "review") return void finish(draft);
    go(fromReview ? steps.length - 1 : at + 1);
  }
  const keys = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    const on = (e.target as HTMLElement).tagName;
    if (on === "BUTTON" || on === "INPUT") return; // buttons act for themselves, inputs submit the form
    if (on === "TEXTAREA" && (e.shiftKey || !matchMedia("(pointer: fine)").matches)) return;
    e.preventDefault();
    next();
  };

  const name = look.display_name;
  const core = AURAS[look.aura].core;
  const side = Math.max(72, Math.min(h * 0.62, 300));
  const room = Math.min(box?.width ?? 0, h * 2.1) * 0.58;

  if (done) {
    return (
      <main className="grid min-h-dvh place-items-center overflow-hidden px-6">
        <div role="status" className="relative max-w-[min(58vw,40rem)] text-center text-white">
          <Backing core={core} />
          <Words as="h1" text={`Welcome, ${name}`} delay={0.15} className="wide relative text-[clamp(2rem,8vw,5rem)] [overflow-wrap:anywhere]" />
        </div>
      </main>
    );
  }
  return (
    <main className="relative mx-auto flex min-h-dvh max-w-6xl flex-col overflow-x-clip pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-10">
      <Stretch at={at} aura={look.aura} calm={calm} />
      <form ref={form} noValidate onKeyDown={keys} onSubmit={(e) => { e.preventDefault(); next(); }}
        className="flex flex-1 flex-col lg:grid lg:grid-cols-[1.15fr_1fr] lg:items-center lg:gap-16">
        <div ref={anchor} className={cx("relative shrink-0 transition-[height] duration-700 ease-flow lg:h-[min(62dvh,34rem)]", step === "light" ? "h-[clamp(7rem,24dvh,15rem)]" : "h-[clamp(8rem,34dvh,22rem)]")}>
          {draft && h > 0 && (
            <motion.div className="absolute inset-0" initial={false} animate={{ x: dx, y: dy }} transition={{ type: "spring", stiffness: 60, damping: 16 }}>
              <AnimatePresence initial={false}>
                {step === "name" ? (
                  <Held key="name">
                    <span aria-hidden className="relative text-center text-white" style={{ maxWidth: room, fontSize: fit(name, room) }}>
                      <Backing core={core} />
                      <span className="wide relative block [overflow-wrap:anywhere]">{name}</span>
                    </span>
                  </Held>
                ) : (
                  <Held key="picture">
                    {step === "review" ? (
                      <button type="button" onClick={() => go(1, true)} aria-label="Change your picture" className="group relative rounded-full">
                        <Avatar of={look} preview={pic.picture === undefined ? undefined : pic.picture?.url ?? null} size={side} />
                        <span className="absolute bottom-0 right-0 grid size-11 place-items-center key rounded-full bg-raised text-accent transition-transform duration-300 group-hover:scale-110"><Pencil className="size-4.5" /></span>
                      </button>
                    ) : (
                      <motion.span className="grid" initial={false} transition={{ type: "spring", stiffness: 90, damping: 16 }}
                        animate={{ scale: (pose.held / 0.62) * (dragging ? 1.12 : 1), opacity: pic.busy ? 0.6 : 1 }}>
                        <Avatar of={look} preview={pic.picture === undefined ? undefined : pic.picture?.url ?? null} size={side} />
                      </motion.span>
                    )}
                  </Held>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </div>

        <div className="flex flex-1 flex-col justify-between gap-8 pt-4 lg:flex-none lg:justify-center lg:pt-0">
          {draft && (
            <motion.div key={step} className="grid gap-5" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: flow }}>
              <div ref={heading} tabIndex={-1} className="grid gap-2 outline-none">
                <Words as="h1" text={words[step].title} className="wide text-[clamp(1.75rem,7vw,2.75rem)]" />
                <p className="text-soft">{words[step].body}</p>
              </div>

              {step === "name" && (
                <Field data-first label="Display name" hideLabel value={draft.display_name} maxLength={40} autoComplete="nickname" autoCapitalize="words" spellCheck={false} enterKeyHint="next"
                  className="text-lg" onChange={(e) => typed({ display_name: e.target.value })} error={error} hint={`Your username stays @${me.username}.`} />
              )}
              {step === "picture" && (
                <PicturePicker state={pic} has={has} onDrag={setDragging} onChosen={() => blob.pulse(0.7)}>
                  {has ? "It's cropped to a square and saved when you finish." : <span className="pointer-coarse:hidden">You can also drop one anywhere here, or paste it.</span>}
                </PicturePicker>
              )}
              {step === "bio" && (
                <TextArea data-first label="Bio" hideLabel rows={4} value={draft.bio} maxLength={280} placeholder="What you make, where you are, what you want to talk about"
                  onChange={(e) => typed({ bio: e.target.value })} hint={<Count of={draft.bio.length} />} />
              )}
              {step === "light" && (
                <div className="grid gap-3">
                  <AuraPicker value={draft.aura} onChange={(aura) => { set({ aura }); blob.pulse(0.4); }} />
                  <FormPicker value={draft.aura_form} aura={draft.aura} onChange={(aura_form) => { set({ aura_form }); blob.pulse(0.25); }} />
                </div>
              )}
              {step === "review" && (
                <div className="-mx-4 grid">
                  <Part label="Change your name" onClick={() => go(0, true)}>
                    <span className="block text-2xl font-medium leading-tight [overflow-wrap:anywhere]">{name}</span>
                    <span className="text-soft">@{me.username}</span>
                  </Part>
                  <Part label="Change your bio" onClick={() => go(2, true)}>
                    {draft.bio.trim() ? <span className="whitespace-pre-line [overflow-wrap:anywhere]">{draft.bio.trim()}</span> : <span className="text-soft">No bio yet</span>}
                  </Part>
                  <Part label="Change your light" onClick={() => go(3, true)}>{AURAS[draft.aura].name} light, {FORMS[draft.aura_form].toLowerCase()}</Part>
                </div>
              )}
            </motion.div>
          )}

          {draft && (
            <div className="grid gap-3">
              {step === "review" && <SavePhase phase={phase} />}
              {step === "review" && error && <p role="alert" className="text-bad">{error} Your answers are still here.</p>}
              <div className="flex items-center gap-3">
                {at > 0 && !fromReview && <Button look="bare" className="w-auto!" disabled={!!phase} onClick={() => go(at - 1)}>Back</Button>}
                <div className="flex-1 lg:flex-none"><Button type="submit" busy={!!phase} disabled={pic.busy} className="w-full lg:min-w-48">
                  {step === "review" ? "Save and enter" : fromReview ? "Back to your profile" : "Continue"}
                </Button></div>
              </div>
            </div>
          )}
        </div>
      </form>
    </main>
  );
}

/** One continuous light that reaches as far as the person has come. */
function Stretch({ at, aura, calm }: { at: number; aura: AuraKey; calm: boolean }) {
  const a = AURAS[aura];
  return (
    <div role="progressbar" aria-label="Your profile" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at + 1} aria-valuetext={`Question ${at + 1} of ${steps.length}`}
      className="relative h-3 w-full shrink-0 lg:mx-auto lg:max-w-md">
      <span className="absolute inset-x-1 top-1/2 h-1 -translate-y-1/2 rounded-full bg-press" />
      <motion.span className="absolute inset-y-0 left-0 rounded-full" initial={false}
        style={{ background: `linear-gradient(90deg, ${a.edge}, ${a.mid} 40%, ${a.core})`, boxShadow: `0 0 22px ${a.mid}` }}
        animate={{ width: `${((at + 1) / steps.length) * 100}%` }} transition={calm ? { duration: 0 } : { type: "spring", stiffness: 90, damping: 15 }} />
    </div>
  );
}

function Held({ children }: { children: ReactNode }) {
  return (
    <motion.div className="absolute inset-0 grid place-items-center" initial={{ opacity: 0, scale: 0.7, filter: "blur(16px)" }} animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0, scale: 1.2, filter: "blur(16px)" }} transition={{ duration: 0.6, ease: flow }}>
      {children}
    </motion.div>
  );
}
/** Keeps white words readable even where the Blob is thin or could not be drawn. Large enough to cover the corners of its parent. */
function Backing({ core }: { core: string }) {
  return <span aria-hidden className="absolute -inset-x-[12%] -inset-y-[22%]" style={{ background: `radial-gradient(closest-side, ${core} 45%, ${core}99 72%, transparent)` }} />;
}
function fit(name: string, width: number) {
  const longest = Math.max(...name.split(/\s+/).map((w) => w.length), Math.ceil(name.length / 3), 4);
  return Math.max(18, Math.min(width / (longest * 0.82), 84));
}

function Count({ of }: { of: number }) {
  return <><span aria-hidden>{of} of 280</span><span className="sr-only">Up to 280 characters</span></>;
}

function Part({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="group flex min-h-12 items-center gap-4 rounded-3xl px-4 py-2.5 text-left transition-colors duration-300 hover:bg-press">
      <span className="min-w-0 flex-1">{children}</span>
      <span className="sr-only">{label}</span>
      <Pencil aria-hidden className="size-4.5 shrink-0 text-accent opacity-60 transition-opacity group-hover:opacity-100" />
    </button>
  );
}
