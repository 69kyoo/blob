"use client";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Button, Field, Switch, TextArea, flow } from "@/components/ui";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import type { CommunitySettings } from "@/lib/types";
import { Loaded, Section, useLoad, when } from "./bits";

export function CommunityForm() {
  const load = useLoad(api.community);
  return (
    <Section title="Settings" lead="These apply to everyone in Blob.">
      <Loaded of={load} what="settings">{(saved) => <div className="grid gap-12"><Form saved={saved} reload={load.reload} /><Announce saved={saved} reload={load.reload} /></div>}</Loaded>
    </Section>
  );
}

function Announce({ saved, reload }: { saved: CommunitySettings; reload: () => Promise<void> }) {
  const { toast, fail, refreshAccess } = useApp();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState<"post" | "clear" | null>(null);
  const text = draft ?? saved.announcement, up = !!saved.announcement;
  async function send(next: string) {
    setBusy(next ? "post" : "clear");
    try {
      await api.announce(next);
      await Promise.all([reload(), refreshAccess().catch(() => {})]);
      setDraft(null);
      toast(next ? "Everyone can see it now" : "Took down the announcement");
    } catch (e) { fail(e); } finally { setBusy(null); }
  }
  return (
    <form className="grid max-w-xl gap-5" onSubmit={(e) => { e.preventDefault(); if (text.trim() && text.trim() !== saved.announcement) void send(text.trim()); }}>
      <div><h2 className="font-semibold">Announcement</h2><p className="mt-1 text-soft">{up && saved.announced_at ? `Posted ${when(saved.announced_at)}. It stays above everyone's conversations until they close it.` : "Appears above everyone's conversations until they close it."}</p></div>
      <TextArea label="Announcement" rows={3} maxLength={280} value={text} disabled={!!busy} onChange={(e) => setDraft(e.target.value)} hint={`${text.length} of 280 characters.`} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" className="w-auto!" busy={busy === "post"} disabled={!!busy || !text.trim() || text.trim() === saved.announcement}>{up ? "Replace" : "Post"}</Button>
        {up && <Button look="quiet" className="w-auto!" busy={busy === "clear"} disabled={!!busy} onClick={() => void send("")}>Take down</Button>}
      </div>
    </form>
  );
}

// Only what was touched is kept as a draft, so a refresh in the background never overwrites typing.
type Draft = { messages_per_minute?: string; max_group_size?: string; welcome_message?: string; registration_open?: boolean };
const range = (v: string, min: number, max: number) => {
  const n = Number(v);
  return v.trim() && Number.isInteger(n) && n >= min && n <= max ? null : `Choose a whole number from ${min} to ${max}.`;
};

function Form({ saved, reload }: { saved: CommunitySettings; reload: () => Promise<void> }) {
  const { can, toast, fail, setCommunity } = useApp();
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const rate = draft.messages_per_minute ?? String(saved.messages_per_minute);
  const group = draft.max_group_size ?? String(saved.max_group_size);
  const welcome = draft.welcome_message ?? saved.welcome_message;
  const open = draft.registration_open ?? saved.registration_open;
  const badRate = range(rate, 5, 200), badGroup = range(group, 3, 100);
  const changed = rate !== String(saved.messages_per_minute) || group !== String(saved.max_group_size) || welcome !== saved.welcome_message || open !== saved.registration_open;
  const edit = (d: Draft) => setDraft((x) => ({ ...x, ...d }));

  async function save() {
    if (!changed || badRate || badGroup) return;
    const next: CommunitySettings = { ...saved, messages_per_minute: Number(rate), max_group_size: Number(group), welcome_message: welcome.trim(), registration_open: open };
    setBusy(true);
    try {
      await api.saveCommunity(next);
      setCommunity(next);
      await reload();
      setDraft({});
      toast("Saved the changes");
    } catch (e) { fail(e); } finally { setBusy(false); }
  }
  return (
    <form noValidate className="grid max-w-xl gap-8" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Field label="Messages one person can send per minute" type="number" inputMode="numeric" min={5} max={200} step={1} value={rate} disabled={busy} onChange={(e) => edit({ messages_per_minute: e.target.value })} error={badRate} hint="From 5 to 200. It keeps one person from flooding a conversation." />
      <Field label="Most people in a group" type="number" inputMode="numeric" min={3} max={100} step={1} value={group} disabled={busy} onChange={(e) => edit({ max_group_size: e.target.value })} error={badGroup} hint="From 3 to 100. Groups that are already larger stay as they are." />
      <TextArea label="Welcome message" rows={3} maxLength={160} value={welcome} disabled={busy} onChange={(e) => edit({ welcome_message: e.target.value })} hint={`New members read this when they arrive. ${welcome.length} of 160 characters.`} />
      <div >
        {can("owner.settings")
          ? <Switch label="Open registration" hint="When it's off, invitations don't work until you turn it back on." checked={open} disabled={busy} onChange={(v) => edit({ registration_open: v })} />
          : <><p>Registration is {saved.registration_open ? "open" : "closed"}</p><p className="text-sm text-soft">{saved.registration_open ? "People with an invitation can join." : "Invitations don't work at the moment."} Only the owner can change this.</p></>}
      </div>
      <AnimatePresence>
        {changed && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={{ duration: 0.35, ease: flow }} className="flex flex-wrap gap-3">
            <Button type="submit" className="w-auto! justify-self-start" busy={busy} disabled={!!badRate || !!badGroup}>Save changes</Button>
            <Button look="bare" className="w-auto!" disabled={busy} onClick={() => setDraft({})}>Discard</Button>
          </motion.div>
        )}
      </AnimatePresence>
    </form>
  );
}
