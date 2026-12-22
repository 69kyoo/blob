"use client";
import { useState } from "react";
import { Button, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import { Choices, DURATIONS, forHowLong, type Duration } from "./bits";

type Kind = "warn" | "mute" | "suspend";
const KINDS = [{ value: "warn", label: "Warn" }, { value: "mute", label: "Mute" }, { value: "suspend", label: "Suspend" }] as const;
const DOES: Record<Kind, string> = {
  warn: "They see your reason for 30 days. Nothing is restricted.",
  mute: "They can read, but not write.",
  suspend: "They can't open anything in Blob. They see your reason and when it ends.",
};
const DONE: Record<Kind, string> = { warn: "Warned", mute: "Muted", suspend: "Suspended" };

/** Warn, mute or suspend one person. Used for members and from reports. */
export function Moderate({ id, name, active = [], report, onDone }: { id: string; name: string; active?: string[]; report?: string; onDone: () => void }) {
  const { toast, fail } = useApp();
  const [kind, setKind] = useState<Kind>("warn");
  const [reason, setReason] = useState("");
  const [length, setLength] = useState<Duration>("1440");
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);

  async function submit() {
    if (!reason.trim()) return setMissing(true);
    const minutes = kind === "warn" || length === "none" ? null : Number(length);
    setBusy(true);
    try {
      await api.moderate(id, kind, reason.trim(), minutes, report);
      toast(kind === "warn" ? `Warned ${name}` : `${DONE[kind]} ${name} ${forHowLong(minutes)}`);
      setReason("");
      onDone();
    } catch (e) { fail(e); } finally { setBusy(false); }
  }
  return (
    <form noValidate className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="grid gap-2">
        <Choices label="What to do" value={kind} onChange={setKind} options={KINDS} />
        <p className="px-1 text-sm text-soft">{DOES[kind]}{active.includes(kind) && ` This replaces the current ${kind === "mute" ? "mute" : "suspension"}.`}</p>
      </div>
      {kind !== "warn" && <Choices showLabel label="For how long" value={length} onChange={setLength} options={DURATIONS} />}
      <TextArea label="Reason" rows={3} maxLength={500} required value={reason} onChange={(e) => { setReason(e.target.value); setMissing(false); }}
        error={missing ? "Write a reason first." : null} hint={`${name} and moderators can read this.`} />
      <Button type="submit" look={kind === "suspend" ? "bad" : "lit"} busy={busy} className="w-full">
        <span className="max-w-[14rem] truncate">{KINDS.find((k) => k.value === kind)!.label} {name}</span>
      </Button>
    </form>
  );
}

export function Lift({ action, type, name, onDone }: { action: string; type: "mute" | "suspend"; name: string; onDone: () => void | Promise<void> }) {
  const { toast, fail } = useApp();
  const [busy, setBusy] = useState(false);
  const word = type === "mute" ? "mute" : "suspension";
  return (
    <Button look="quiet" size="sm" className="min-h-11! w-auto!" busy={busy} aria-label={`Lift ${word} for ${name}`} onClick={async () => {
      setBusy(true);
      try { await api.liftModeration(action); toast(`Lifted the ${word} for ${name}`); } catch (e) { fail(e); }
      await onDone();
      setBusy(false);
    }}>Lift {word}</Button>
  );
}
