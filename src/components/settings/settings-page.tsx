"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, Eye, EyeOff } from "lucide-react";
import { changePassword, signOut } from "@/app/enter/actions";
import { Avatar, RoleBadge } from "@/components/avatar";
import { Tour } from "@/components/tour/tour";
import { Button, Field, IconButton, Segmented, Slider, Switch, TextArea, Words, cx, flow } from "@/components/ui";
import { Effect } from "@/components/profile/effect";
import { Portrait } from "@/components/profile/portrait";
import { Figure } from "@/components/figures/figure";
import { AboutParts, FigureParts, LightParts, StyleParts, Surprise, WorldParts } from "@/components/profile/studio";
import { usePlace, useTint } from "@/components/world/world";
import { goodLink, sameDecor, tidy, tintOf, type Decor } from "@/lib/decor";
import { setVolume, useVolume } from "@/lib/volume";
import { canPopUp, plop, setAlerts, useAlerts } from "@/lib/alerts";
import { useApp } from "@/lib/app";
import { useBlocks } from "@/lib/blocks";
import { usePeople } from "@/lib/people";
import { signedOut } from "@/lib/tabs";
import { figureOf } from "@/lib/figures";
import { toneOf } from "@/lib/tone";
import { explain, wait } from "@/lib/errors";
import { useBadge } from "@/lib/people";
import { full } from "@/lib/time";
import type { Restriction } from "@/lib/types";
import { AuraPicker, FormPicker, PicturePicker, SavePhase, ThemePicker, usePicture, useSaveLook, type Picture } from "./pickers";

function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const q = matchMedia("(min-width: 64rem)");
    const read = () => setWide(q.matches);
    read();
    q.addEventListener("change", read);
    return () => q.removeEventListener("change", read);
  }, []);
  return wide;
}

type PartKey = "about" | "figure" | "light" | "style" | "world" | "app";
const PARTS: { value: PartKey; label: string }[] = [{ value: "about", label: "About" }, { value: "figure", label: "Figure" }, { value: "light", label: "Light" }, { value: "style", label: "Style" }, { value: "world", label: "World" }, { value: "app", label: "App" }];

export function SettingsPage() {
  const { me, settings, saveSettings, can, toast, calm } = useApp();
  const save = useSaveLook();
  const pic = usePicture();
  const wide = useWide();
  const mayEdit = can("profile.edit");
  const stored = { display_name: me.display_name, bio: me.bio, aura: me.aura, aura_form: me.aura_form, decor: me.decor ?? {} };
  const [edit, setEdit] = useState<Partial<typeof stored>>({});
  const [saved, setSaved] = useState<Picture>(undefined); // keeps showing the local copy after it was uploaded
  const [phase, setPhase] = useState<"uploading" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [touring, setTouring] = useState(false);
  const [part, setPart] = useState<PartKey>("about");

  const now = { ...stored, ...edit };
  const look = { ...now, username: me.username, display_name: now.display_name.trim() || me.username, avatar_path: me.avatar_path, decor: tidy(now.decor) };
  const decor = look.decor;
  const preview = pic.picture === undefined ? undefined : pic.picture?.url ?? null;
  const has = pic.picture === undefined ? !!me.avatar_path : !!pic.picture;
  const newPicture = pic.picture !== saved && !(pic.picture === null && !me.avatar_path);
  const dirty = newPicture || now.display_name.trim() !== me.display_name || now.bio.trim() !== me.bio || now.aura !== me.aura || now.aura_form !== me.aura_form || !sameDecor(now.decor, stored.decor);
  const nameless = !now.display_name.trim(), badLink = !!decor.link && !goodLink(decor.link);

  useTint(now.aura);
  // the valley shows around the page while a place in it is being chosen
  usePlace(decor.scene ?? "camp", decor.sky ?? null, part === "world");

  const change = (patch: Partial<typeof stored>) => { setEdit((e) => ({ ...e, ...patch })); setError(null); };
  const parts = { value: now.decor, disabled: !mayEdit || !!phase, onChange: (patch: Decor) => { setEdit((e) => ({ ...e, decor: { ...(e.decor ?? stored.decor), ...patch } })); setError(null); } };
  async function submit() {
    if (nameless || badLink || phase || pic.busy || !dirty) return;
    const picture = pic.picture;
    setError(null);
    try {
      await save({ display_name: now.display_name.trim(), bio: now.bio.trim(), aura: now.aura, aura_form: now.aura_form, ...(sameDecor(decor, stored.decor) ? {} : { decor }) }, newPicture ? picture : undefined, setPhase);
      setSaved(picture);
      setEdit({});
      toast("Your profile is saved.");
    } catch (e) {
      setError(explain(e));
    } finally {
      setPhase(null);
    }
  }
  function undo() {
    setEdit({});
    setError(null);
    pic.put(undefined);
    setSaved(undefined);
  }
  const locked = !mayEdit || !!phase;

  const portrait = (size: number) => (
    <motion.div animate={{ scale: dragging ? 1.06 : 1, opacity: pic.busy ? 0.6 : 1 }} className="w-full"><Portrait of={look} preview={preview} size={size} /></motion.div>
  );
  const air = decor.effect && <Effect kind={decor.effect} {...tintOf(look)} calm={calm} />;

  return (
    <main className="fixed inset-0">
      <div data-sheet="" className="relative flex h-full overflow-hidden">
      {wide && (
        <aside aria-label="How people see you" className="relative flex h-full w-[25rem] shrink-0 flex-col overflow-hidden bg-side">
          <div style={toneOf(now.aura)} className="toned relative min-h-0 flex-1 overflow-hidden transition-colors duration-500">
            <span aria-hidden className="blob absolute inset-x-[10%] bottom-[-10%] top-[22%] [--blob:color-mix(in_oklab,var(--edge)_34%,var(--tone))]" />
            <Figure figure={figureOf({ id: me.id, decor })} aura={now.aura} doing="show" turn={0.3} className="absolute inset-x-0 bottom-2 h-[94%] w-full" />
          </div>
          <div className="relative max-h-[62%] shrink-0 overflow-y-auto overflow-x-hidden px-7 pb-8 pt-7 [scrollbar-width:none]">{air}{portrait(96)}</div>
        </aside>
      )}
      <div className={cx("relative h-full min-w-0 flex-1 bg-raised", part === "world" && "max-w-[44rem]")}>
      <div className="h-full overflow-y-auto overscroll-contain px-5 pb-36 pt-[max(1rem,env(safe-area-inset-top))] sm:px-10 lg:pt-6">
      <div className="mx-auto max-w-lg">
        <div className="relative flex min-h-11 items-center justify-center">
          <Link href="/" aria-label="Back to conversations" title="Back to conversations" className="absolute left-0 grid size-11 place-items-center rounded-lg text-soft transition-colors hover:bg-press hover:text-ink"><ChevronLeft className="size-5" /></Link>
          <Words as="h1" text={part === "app" ? "Settings" : "Your profile"} className="wide text-xl" />
        </div>
        {!wide && part !== "app" && <div className="relative mt-4 px-2 py-6">{air}{portrait(120)}</div>}
        <div className="sticky top-0 z-20 mt-4 rounded-lg bg-raised"><Segmented label="What to change" value={part} onChange={setPart} options={PARTS} /></div>

        {part !== "app" ? (
          <form id="profile" noValidate className="mt-8 grid gap-8" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
            {!mayEdit && <p className="text-center text-soft">Your role doesn't allow profile changes right now.</p>}
            {part === "about" && (
              <div className="grid gap-5">
                <PicturePicker state={pic} has={has} disabled={locked} onDrag={setDragging}><span className="pointer-coarse:hidden">You can also drop a picture on this page, or paste it.</span></PicturePicker>
                <Field label="Display name" value={now.display_name} maxLength={40} autoComplete="nickname" spellCheck={false} disabled={locked}
                  error={nameless ? "Enter a name so people know who is writing." : null} hint={`Your username is @${me.username}. It can't be changed.`}
                  onChange={(e) => change({ display_name: e.target.value })} />
                <TextArea label="Bio" rows={3} value={now.bio} maxLength={280} disabled={locked} onChange={(e) => change({ bio: e.target.value })}
                  hint={<><span aria-hidden>{now.bio.length} of 280</span><span className="sr-only">Up to 280 characters</span></>} />
                <AboutParts {...parts} />
              </div>
            )}
            {part === "light" && (
              <>
                <div className="grid gap-2">
                  <p className="text-sm font-medium text-soft">Aura</p>
                  <AuraPicker value={now.aura} disabled={locked} onChange={(aura) => change({ aura })} />
                  <FormPicker value={now.aura_form} aura={now.aura} disabled={locked} onChange={(aura_form) => change({ aura_form })} />
                </div>
                <LightParts {...parts} />
              </>
            )}
            {part === "figure" && <FigureParts {...parts} of={look} picked={figureOf({ id: me.id })} />}
            {part === "style" && <StyleParts {...parts} of={look} />}
            {part === "world" && <WorldParts {...parts} />}
            {part !== "about" && <div className="flex justify-center"><Surprise disabled={locked} onChange={parts.onChange} /></div>}
          </form>
        ) : (
          <div className="mt-8 grid gap-10">
            <Part title="Look">
              <ThemePicker />
              <Switch label="Reduce motion" hint="Blob also follows your device's own setting." checked={settings.reduce_motion} onChange={(reduce_motion) => saveSettings({ reduce_motion })} />
            </Part>
            <Alerting />
            <Part title="Privacy">
              <Switch label="Show when I'm here" hint="Adds a green light to your picture while you have Blob open." checked={settings.share_presence} onChange={(share_presence) => saveSettings({ share_presence })} />
              <Switch label="Show when I've read" hint="The other person sees “Seen” under their last message. Turned off, you don't see it either. It works in chats of up to 12 people." checked={settings.share_reads} onChange={(share_reads) => saveSettings({ share_reads })} />
            </Part>
            <Blocked />
            <Shortcuts />
            <Password username={me.username} />
            <Part title="Tour">
              <p className="text-soft">Try messages, groups and light in a practice area. Practice messages aren't sent to anyone.</p>
              <div><Button look="quiet" className="w-auto!" onClick={() => setTouring(true)}>Take the tour again</Button></div>
            </Part>
            <Standing />
            <SignOut />
          </div>
        )}
      </div>
      </div>
      <AnimatePresence>
        {dirty && mayEdit && (
          <motion.div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }} transition={{ duration: 0.45, ease: flow }}>
            <div className="lifted pointer-events-auto grid w-full max-w-md gap-2 rounded-xl bg-raised p-2">
              {error && <p role="alert" className="px-4 pt-2 text-sm text-bad">{error} Your changes are still here.</p>}
              {(nameless || badLink) && part !== "about" && <p className="px-4 pt-2 text-sm text-bad">{nameless ? "Your name is empty." : "Your link isn't a web address."} Fix it under About.</p>}
              {phase && <div className="px-4 pt-2"><SavePhase phase={phase} /></div>}
              <div className="flex gap-2">
                <Button look="bare" className="w-auto!" disabled={!!phase} onClick={undo}>Undo</Button>
                <div className="flex-1"><Button type="submit" form="profile" className="w-full" busy={!!phase} disabled={nameless || badLink || pic.busy}>Save changes</Button></div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
      </div>
      <Tour open={touring} onClose={() => setTouring(false)} />
    </main>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-4 border-t border-line pt-8 first:border-0 first:pt-0">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Alerting() {
  const { toast } = useApp();
  const { sound, popups } = useAlerts(), level = useVolume();
  const [state, setState] = useState<NotificationPermission | "none" | null>(null); // unknown until this runs in a browser
  useEffect(() => setState(canPopUp() ? Notification.permission : "none"), []);
  const on = popups && state === "granted";
  async function turn(want: boolean) {
    if (!want) return setAlerts({ popups: false });
    const answer = await Notification.requestPermission().catch(() => "denied" as const);
    setState(answer);
    setAlerts({ popups: answer === "granted" });
    if (answer !== "granted") toast("Your browser didn't allow notifications.", "bad");
  }
  return (
    <Part title="Alerts">
      <Switch label="Sound" hint="A soft drop when a message arrives. Muted chats stay quiet unless you're mentioned." checked={sound} onChange={(v) => { setAlerts({ sound: v }); if (v) plop(); }} />
      <div className="flex min-h-12 items-center justify-between gap-6"><span className="grid flex-1"><span>Volume</span><span className="text-sm text-faint">For messages and the casino.</span></span><span className="w-40 shrink-0"><Slider label="Volume" value={level} onChange={setVolume} onDone={plop} /></span></div>
      <Switch label="Notifications" checked={on} disabled={state === null || state === "none" || state === "denied"} onChange={(v) => void turn(v)}
        hint={state === "none" ? "This browser can't show them." : state === "denied" ? "Your browser blocks them for Blob. Allow them in the site settings next to the address, then reload." : "Shown while you're in another window. Blob has to stay open in a tab for them to arrive."} />
      <p className="text-sm text-faint">These are for this device only.</p>
    </Part>
  );
}

function Blocked() {
  const { ids, set } = useBlocks();
  const who = usePeople(ids);
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <Part title="Blocked people">
      {!ids.length ? <p className="text-soft">You haven't blocked anyone. You can do it from someone's profile.</p> : (
        <ul className="grid gap-1">{ids.map((id) => {
          const p = who(id), name = p?.display_name ?? "…";
          return (
            <li key={id} className="flex min-h-14 items-center gap-4 pl-2">
              <Avatar of={p} size={36} />
              <span className="grid min-w-0 flex-1 grid-cols-1"><span className="truncate">{name}</span><span className="truncate text-sm text-faint">@{p?.username ?? "…"}</span></span>
              <Button look="quiet" size="sm" className="w-auto!" busy={busy === id} disabled={!!busy} aria-label={`Unblock ${name}`} onClick={async () => { setBusy(id); await set(id, name, false); setBusy(null); }}>Unblock</Button>
            </li>
          );
        })}</ul>
      )}
    </Part>
  );
}

const KEYS: [string, string][] = [["Ctrl K", "Search everything"], ["Alt ↑ or ↓", "Go to the next chat"], ["↑ in an empty box", "Edit your last message"], ["Ctrl B, Ctrl I", "Bold, italic"], ["Shift Enter", "New line"], ["Esc", "Cancel a reply or an edit"]];
/** Only where there is a keyboard to speak of. */
function Shortcuts() {
  return (
    <div className="pointer-coarse:hidden">
      <Part title="Keys">
        <dl className="grid gap-2.5">{KEYS.map(([k, what]) => <div key={k} className="flex items-center justify-between gap-4"><dt className="order-2 shrink-0 text-right"><kbd className="rounded-md bg-veil px-2 py-0.5 font-sans text-sm">{k}</kbd></dt><dd className="text-soft">{what}</dd></div>)}</dl>
        <p className="text-sm text-soft">In a message, *stars* make words bold, _underscores_ italic, ~tildes~ strike them out and `backticks` keep code as it is.</p>
      </Part>
    </div>
  );
}

function Password({ username }: { username: string }) {
  const { toast } = useApp();
  const form = useRef<HTMLFormElement>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ at: "current" | "next" | "form"; text: string } | null>(null);

  function stop(at: "current" | "next" | "form", text: string) {
    setError({ at, text });
    if (at !== "form") form.current?.querySelector<HTMLElement>(`[name=${at === "current" ? "current-password" : "new-password"}]`)?.focus();
  }
  async function submit() {
    if (busy) return;
    if (!current) return stop("current", "Enter your current password.");
    if (next.length < 10) return stop("next", "Use at least 10 characters.");
    if (new TextEncoder().encode(next).length > 72) return stop("next", "That's too long. Use up to 72 characters.");
    if (next === current) return stop("next", "Choose a password that's different from your current one.");
    setBusy(true);
    setError(null);
    const result = await changePassword(current, next).catch(() => ({ status: "unavailable" as const, retryAfter: undefined }));
    setBusy(false);
    switch (result.status) {
      case "ok":
        setCurrent("");
        setNext("");
        setShown(false);
        return toast("Password changed. Your other devices are signed out.");
      case "wrong_credentials": return stop("current", "That isn't your current password.");
      case "weak_password": return stop("next", "That password is too easy to guess. Choose another one.");
      case "rate_limited": return stop("form", `Too many tries. Try again in ${wait(result.retryAfter ?? 60)}.`);
      case "signed_out": return stop("form", "You've been signed out. Sign in again, then change your password.");
      case "suspended": return stop("form", "Your account is suspended, so the password can't be changed.");
      default: return stop("form", "Your password wasn't changed. Check your connection and try again.");
    }
  }
  const type = shown ? "text" : "password";
  return (
    <Part title="Password">
      <form ref={form} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
        <Field label="Current password" name="current-password" type={type} autoComplete="current-password" value={current} readOnly={busy}
          error={error?.at === "current" ? error.text : null} onChange={(e) => { setCurrent(e.target.value); setError(null); }}
          end={<IconButton label={shown ? "Hide passwords" : "Show passwords"} onClick={() => setShown((s) => !s)}>{shown ? <EyeOff /> : <Eye />}</IconButton>} />
        <Field label="New password" name="new-password" type={type} autoComplete="new-password" value={next} readOnly={busy} hint="At least 10 characters."
          error={error?.at === "next" ? error.text : null} onChange={(e) => { setNext(e.target.value); setError(null); }} />
        {error?.at === "form" && <p role="alert" className="text-bad">{error.text}</p>}
        <p className="text-sm text-soft">Changing it signs you out everywhere else. You stay signed in here.</p>
        <div><Button type="submit" look="quiet" className="w-auto!" busy={busy}>Change password</Button></div>
      </form>
    </Part>
  );
}

function Standing() {
  const { me, access } = useApp();
  const role = useBadge(me.id);
  return (
    <Part title="Your role">
      <p className="flex flex-wrap items-center gap-2">{role ? <><RoleBadge role={role} /><span className="text-soft">is your highest role.</span></> : <span className="text-soft">You're a member, with no extra role.</span>}</p>
      {access.restrictions.length === 0
        ? <p className="text-soft">There are no restrictions on your account.</p>
        : <ul className="grid gap-3">{access.restrictions.map((r, i) => <Limit key={r.id ?? i} r={r} />)}</ul>}
    </Part>
  );
}
function Limit({ r }: { r: Restriction }) {
  const what = r.type === "mute" ? "You can read but not write" : "Your account is suspended";
  return (
    <li className="rounded-lg bg-veil px-4 py-3">
      {/* The date is written in the reader's own time zone, which the server doesn't know. */}
      <p className="font-medium" suppressHydrationWarning>{r.expires_at ? `${what} until ${full(r.expires_at)}.` : `${what}. There is no end date.`}</p>
      {r.reason && <p className="text-soft [overflow-wrap:anywhere]">Reason: {r.reason}</p>}
    </li>
  );
}

function SignOut() {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <Part title="Sign out">
      <p className="text-soft">You'll need your username and password to come back.</p>
      <div>
        <Button look="quiet" className="w-auto!" busy={busy} onClick={async () => {
          setBusy(true);
          try {
            await signOut();
            signedOut();
            location.assign("/enter");
          } catch {
            setBusy(false);
            toast("You're still signed in. Check your connection and try again.", "bad");
          }
        }}>Sign out</Button>
      </div>
    </Part>
  );
}
