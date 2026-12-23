"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, Eye, EyeOff } from "lucide-react";
import { changePassword, signOut } from "@/app/enter/actions";
import { Avatar, RoleBadge } from "@/components/avatar";
import { Cell, useBlob, useWear } from "@/components/blob/stage";
import { Tour } from "@/components/tour/tour";
import { Button, Field, IconButton, Switch, TextArea, Words, flow } from "@/components/ui";
import { Plane } from "@/components/depth";
import { useApp } from "@/lib/app";
import { signedOut } from "@/lib/tabs";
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

export function SettingsPage() {
  const { me, settings, saveSettings, can, toast } = useApp();
  const blob = useBlob();
  const save = useSaveLook();
  const pic = usePicture();
  const wide = useWide();
  const mayEdit = can("profile.edit");
  const stored = { display_name: me.display_name, bio: me.bio, aura: me.aura, aura_form: me.aura_form };
  const [edit, setEdit] = useState<Partial<typeof stored>>({});
  const [saved, setSaved] = useState<Picture>(undefined); // keeps showing the local copy after it was uploaded
  const [phase, setPhase] = useState<"uploading" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [touring, setTouring] = useState(false);

  const now = { ...stored, ...edit };
  const look = { ...now, display_name: now.display_name.trim() || me.username, avatar_path: me.avatar_path };
  const preview = pic.picture === undefined ? undefined : pic.picture?.url ?? null;
  const has = pic.picture === undefined ? !!me.avatar_path : !!pic.picture;
  const newPicture = pic.picture !== saved && !(pic.picture === null && !me.avatar_path);
  const dirty = newPicture || now.display_name.trim() !== me.display_name || now.bio.trim() !== me.bio || now.aura !== me.aura || now.aura_form !== me.aura_form;
  const nameless = !now.display_name.trim();

  useWear(now.aura, now.aura_form);

  const change = (patch: Partial<typeof stored>) => { setEdit((e) => ({ ...e, ...patch })); setError(null); };
  async function submit() {
    if (nameless || phase || pic.busy || !dirty) return;
    const picture = pic.picture;
    setError(null);
    try {
      await save({ display_name: now.display_name.trim(), bio: now.bio.trim(), aura: now.aura, aura_form: now.aura_form }, newPicture ? picture : undefined, setPhase);
      setSaved(picture);
      setEdit({});
      blob.pulse(0.6);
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

  return (
    <main className="fixed inset-0 flex p-3 md:p-[clamp(1.75rem,4.6vmin,3rem)] lg:gap-[clamp(3rem,4.6vw,4.5rem)]">
      {wide && (
        <div className="grid w-[min(27vw,24rem)] shrink-0 place-items-center">
          <Cell name="list" round className="grid aspect-[0.86] w-full content-center justify-items-center gap-5 px-8 text-center">
            <motion.span className="grid" animate={{ scale: dragging ? 1.1 : 1, opacity: pic.busy ? 0.6 : 1 }}><Plane follow={22}><Avatar of={look} preview={preview} size={148} /></Plane></motion.span>
            <div className="min-w-0 max-w-full">
              <p className="wide text-2xl [overflow-wrap:anywhere]">{look.display_name}</p>
              <p className="mt-1 text-soft">@{me.username}</p>
              {now.bio.trim() && <p className="mt-3 line-clamp-4 whitespace-pre-line text-sm [overflow-wrap:anywhere]">{now.bio.trim()}</p>}
            </div>
          </Cell>
        </div>
      )}
      <Cell name="main" from="list" className="h-full flex-1">
      <div className="fades h-full overflow-y-auto overscroll-contain px-6 pb-32 pt-[max(1.75rem,env(safe-area-inset-top))] sm:px-10 lg:pt-12">
      <div className="mx-auto max-w-xl">
      <Link href="/" className="-ml-3 inline-flex min-h-11 items-center gap-1 rounded-full pl-2 pr-4 text-soft transition-colors hover:bg-press hover:text-ink"><ChevronLeft className="size-5" />Conversations</Link>
      <Words as="h1" text="Settings" className="wide mt-3 text-[clamp(2.25rem,8vw,4rem)]" />
      {!wide && (
        <div className="mt-8 flex items-center gap-6">
          <motion.span className="grid shrink-0" animate={{ scale: dragging ? 1.1 : 1, opacity: pic.busy ? 0.6 : 1 }}><Avatar of={look} preview={preview} size={104} /></motion.span>
          <div className="min-w-0"><p className="text-2xl font-medium leading-tight [overflow-wrap:anywhere]">{look.display_name}</p><p className="text-soft">@{me.username}</p></div>
        </div>
      )}
        <div className="mt-12 grid gap-16">
          <form id="profile" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
            <Part title="Profile">
              {!mayEdit && <p className="text-soft">Your role doesn't allow profile changes right now.</p>}
              <PicturePicker state={pic} has={has} disabled={locked} onDrag={setDragging} onChosen={() => blob.pulse(0.5)}><span className="pointer-coarse:hidden">You can also drop a picture on this page, or paste it.</span></PicturePicker>
              <Field label="Display name" value={now.display_name} maxLength={40} autoComplete="nickname" spellCheck={false} disabled={locked}
                error={nameless ? "Enter a name so people know who is writing." : null} hint={`Your username is @${me.username}. It can't be changed.`}
                onChange={(e) => change({ display_name: e.target.value })} />
              <TextArea label="Bio" rows={4} value={now.bio} maxLength={280} disabled={locked} onChange={(e) => change({ bio: e.target.value })}
                hint={<><span aria-hidden>{now.bio.length} of 280</span><span className="sr-only">Up to 280 characters</span></>} />
              <div className="grid gap-2">
                <p className="text-sm text-soft">Aura</p>
                <AuraPicker value={now.aura} disabled={locked} onChange={(aura) => { change({ aura }); blob.pulse(0.3); }} />
                <FormPicker value={now.aura_form} aura={now.aura} disabled={locked} onChange={(aura_form) => change({ aura_form })} />
              </div>
            </Part>
          </form>

          <Part title="Look">
            <div className="max-w-sm"><ThemePicker /></div>
            <Switch label="Reduce motion" hint="Blob also follows your device's own setting." checked={settings.reduce_motion} onChange={(reduce_motion) => saveSettings({ reduce_motion })} />
          </Part>

          <Part title="Presence">
            <Switch label="Show when I'm here" hint="Adds a green light to your picture while you have Blob open." checked={settings.share_presence} onChange={(share_presence) => saveSettings({ share_presence })} />
          </Part>

          <Password username={me.username} />

          <Part title="Tour">
            <p className="text-soft">Try messages, groups and light in a practice area. Practice messages aren't sent to anyone.</p>
            <div><Button look="quiet" className="w-auto!" onClick={() => setTouring(true)}>Take the tour again</Button></div>
          </Part>

          <Standing />
          <SignOut />
        </div>
      </div>
      </div>
      <AnimatePresence>
        {dirty && mayEdit && (
          <motion.div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }} transition={{ duration: 0.45, ease: flow }}>
            <div className="gel pointer-events-auto grid w-full max-w-md gap-2 rounded-[2rem] bg-raised p-2">
              {error && <p role="alert" className="px-4 pt-2 text-sm text-bad">{error} Your changes are still here.</p>}
              {phase && <div className="px-4 pt-2"><SavePhase phase={phase} /></div>}
              <div className="flex gap-2">
                <Button look="bare" className="w-auto!" disabled={!!phase} onClick={undo}>Undo</Button>
                <div className="flex-1"><Button type="submit" form="profile" className="w-full" busy={!!phase} disabled={nameless || pic.busy}>Save changes</Button></div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </Cell>
      <Tour open={touring} onClose={() => setTouring(false)} />
    </main>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-5">
      <h2 className="wide text-2xl">{title}</h2>
      {children}
    </section>
  );
}

function Password({ username }: { username: string }) {
  const { toast } = useApp();
  const blob = useBlob();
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
        blob.pulse(0.5);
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
    <li className="solid rounded-3xl bg-veil px-5 py-4">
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
