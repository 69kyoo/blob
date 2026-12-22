"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { useBlob } from "@/components/blob/stage";
import { Button, Confirm, Copied, Dialog, Field, flow } from "@/components/ui";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import { full } from "@/lib/time";
import type { Invitation } from "@/lib/types";
import { Choices, Empty, Loaded, Section, count, isOver, useKept, useLoad, useNames, when } from "./bits";

type State = "active" | "used" | "expired" | "revoked";
const stateOf = (i: Invitation): State => (i.revoked_at ? "revoked" : i.use_count >= i.max_uses ? "used" : isOver(i.expires_at) ? "expired" : "active");
const LABEL: Record<State, string> = { active: "Active", used: "Used up", expired: "Expired", revoked: "Revoked" };
const NONE: Record<State, string> = {
  active: "No active invitations", used: "None are used up", expired: "None have expired", revoked: "None have been revoked",
};

export function Invitations() {
  const { toast, fail } = useApp();
  const load = useLoad(api.invitations);
  const [show, setShow] = useState<State>("active");
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<Invitation | null>(null);
  const kept = useKept(revoking);
  const name = useNames((load.data ?? []).flatMap((i) => [i.created_by, ...i.invitation_redemptions.map((r) => r.user_id)]));

  async function revoke(i: Invitation) {
    try { await api.revokeInvitation(i.id); toast("Revoked the invitation"); } catch (e) { fail(e); }
    await load.reload();
    setRevoking(null);
  }
  return (
    <Section title="Invitations" lead="The only way in. A code works until it's used up, expires or you revoke it." action={<Button onClick={() => setCreating(true)}>Create invitation</Button>}>
      <Loaded of={load} what="invitations">{(all) => {
        const rows = all.filter((i) => stateOf(i) === show);
        return (
          <>
            <Choices label="Which invitations" value={show} onChange={setShow}
              options={(Object.keys(LABEL) as State[]).map((s) => ({ value: s, label: `${LABEL[s]} (${all.filter((i) => stateOf(i) === s).length})` }))} />
            {rows.length ? <ul className="mt-8 grid gap-10">{rows.map((i) => <Item key={i.id} i={i} name={name} onRevoke={() => setRevoking(i)} />)}</ul>
              : <div className="mt-4"><Empty title={NONE[show]}>{show === "active" && "Create one to let someone in."}</Empty></div>}
            {all.length >= 200 && <p className="mt-10 text-sm text-soft">Showing the 200 newest invitations.</p>}
          </>
        );
      }}</Loaded>
      <Create open={creating} onClose={() => setCreating(false)} onCreated={() => { setShow("active"); void load.reload(); }} />
      <Confirm open={!!revoking} onClose={() => setRevoking(null)} title="Revoke this invitation?" action="Revoke"
        body={`The code ending in ${kept?.code_hint ?? ""} stops working at once and can't be turned back on. People who already joined with it stay.`}
        onConfirm={() => (kept ? revoke(kept) : undefined)} />
    </Section>
  );
}

function Item({ i, name, onRevoke }: { i: Invitation; name: (id: string | null, first?: boolean) => string; onRevoke: () => void }) {
  const state = stateOf(i);
  const joined = [...i.invitation_redemptions].sort((a, b) => b.redeemed_at.localeCompare(a.redeemed_at));
  const [all, setAll] = useState(false);
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
      <div className="grid min-w-0 flex-1 basis-60 gap-1">
        <h2 className="break-words text-xl font-medium">{i.note || "No note"}</h2>
        <p className="text-soft">Ends in <span className="font-medium tracking-wider text-ink">{i.code_hint}</span></p>
        <p className="text-sm text-soft">
          Used {i.use_count} of {count(i.max_uses, "time")}. {state === "revoked" ? `Revoked ${when(i.revoked_at!)}.` : i.expires_at ? `${isOver(i.expires_at) ? "Expired" : "Expires"} ${full(i.expires_at)}.` : "Never expires."}{" "}
          Created {when(i.created_at)}{i.created_by && ` by ${name(i.created_by)}`}.
        </p>
        {!!joined.length && (
          <ul aria-label="Who joined with it" className="mt-2 grid gap-0.5 text-sm">
            {(all ? joined : joined.slice(0, 5)).map((r) => <li key={r.user_id} className="break-words">{name(r.user_id)} <span className="text-soft">joined {when(r.redeemed_at)}</span></li>)}
            {joined.length > 5 && !all && <li><button type="button" className="min-h-11 rounded-full text-accent underline underline-offset-4" onClick={() => setAll(true)}>Show all {joined.length}</button></li>}
          </ul>
        )}
      </div>
      {state === "active" && <Button look="quiet" className="w-auto!" aria-label={`Revoke the invitation ending in ${i.code_hint}`} onClick={onRevoke}>Revoke</Button>}
    </li>
  );
}

const EXPIRY = [{ value: "1", label: "1 day" }, { value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "never", label: "Never" }] as const;

function Create({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [code, setCode] = useState<string | null>(null);
  const [safe, setSafe] = useState(false);
  const [asked, setAsked] = useState(false);
  function close() {
    // A stray tap outside must not lose a code that can never be shown again.
    if (code && !safe && !asked) return setAsked(true);
    onClose();
  }
  return (
    <Dialog wide open={open} onClose={close} title={code ? "Your invitation" : "Create invitation"}>
      <Fresh onGone={() => { setCode(null); setSafe(false); setAsked(false); }}>
        {code ? <Reveal code={code} asked={asked} onCopied={() => { setSafe(true); setAsked(false); }} onDone={close} />
          : <Form onCreated={(c) => { setCode(c); onCreated(); }} />}
      </Fresh>
    </Dialog>
  );
}

/** Runs `onGone` once the dialog has finished closing, so the words don't change while it fades. */
function Fresh({ children, onGone }: { children: ReactNode; onGone: () => void }) {
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => () => gone.current(), []);
  return children;
}

function Form({ onCreated }: { onCreated: (code: string) => void }) {
  const { fail, toast } = useApp();
  const blob = useBlob();
  const [note, setNote] = useState("");
  const [uses, setUses] = useState("1");
  const [expiry, setExpiry] = useState<(typeof EXPIRY)[number]["value"]>("7");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit() {
    const n = Number(uses);
    if (!Number.isInteger(n) || n < 1 || n > 500) return setError("Choose a whole number from 1 to 500.");
    setBusy(true);
    try {
      const made = await api.createInvitation(note.trim(), n, expiry === "never" ? null : new Date(Date.now() + Number(expiry) * 864e5).toISOString());
      blob.pulse(0.8);
      toast("Created the invitation");
      onCreated(made.code);
    } catch (e) { fail(e); setBusy(false); }
  }
  return (
    <form noValidate className="grid gap-6 pt-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Field data-autofocus label="Note" maxLength={120} placeholder="Who is it for?" hint="Only people who manage invitations see this." value={note} onChange={(e) => setNote(e.target.value)} />
      <Field label="How many people can use it" type="number" inputMode="numeric" min={1} max={500} step={1} required value={uses} error={error} onChange={(e) => { setUses(e.target.value); setError(null); }} />
      <Choices showLabel label="Expires after" value={expiry} onChange={setExpiry} options={EXPIRY} />
      <Button type="submit" busy={busy} className="w-full">Create invitation</Button>
    </form>
  );
}

function Reveal({ code, asked, onCopied, onDone }: { code: string; asked: boolean; onCopied: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  const parts = code.split("-");
  async function copy(what: "code" | "link") {
    try {
      await navigator.clipboard.writeText(what === "code" ? code : `${location.origin}/enter?invite=${encodeURIComponent(code)}`);
      setCopied(what);
      onCopied();
      toast(what === "code" ? "Copied the code" : "Copied the link");
    } catch { toast("Couldn't copy. Select the code and copy it yourself.", "bad"); }
  }
  return (
    <div className="grid gap-7 pt-4">
      <div ref={first} tabIndex={-1} className="relative isolate grid place-items-center px-4 py-14 outline-none">
        <motion.span aria-hidden initial={{ scale: 0.2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 1.3, ease: flow }} className="absolute inset-0 -z-10">
          <span className="absolute inset-1 rounded-[5rem] bg-[#C22BFF] opacity-70 blur-xl" />
          <span className="absolute inset-4 rounded-[4rem] bg-[#A800EE] blur-lg" />
        </motion.span>
        <p className="sr-only">Invitation code: {code}</p>
        <p aria-hidden className="wide max-w-full select-all text-center text-3xl leading-snug! tracking-normal! text-white tabular-nums sm:text-[2.1rem]">
          {parts.map((p, i) => (
            <motion.span key={i} className="inline-block" initial={{ opacity: 0, filter: "blur(16px)", scale: 1.3 }} animate={{ opacity: 1, filter: "blur(0px)", scale: 1 }} transition={{ duration: 0.9, delay: 0.35 + i * 0.16, ease: flow }}>
              {p}{i < parts.length - 1 && "-"}
            </motion.span>
          ))}
        </p>
      </div>
      <p>This is the only time Blob can show you this code. Copy it now. If it gets lost, revoke it and create another.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Button className="w-full" onClick={() => void copy("link")}>Copy link<Copied show={copied === "link"} /></Button>
        <Button look="quiet" onClick={() => void copy("code")}>Copy code<Copied show={copied === "code"} /></Button>
      </div>
      {asked && <p role="alert" className="text-bad">You haven&apos;t copied it yet. Close again to leave without it.</p>}
      <Button look="bare" onClick={onDone}>Close</Button>
    </div>
  );
}
