"use client";
import { useState } from "react";
import { Lightbox, Photo } from "@/components/chat/photo";
import { Button, Dialog, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import { BlobError } from "@/lib/errors";
import type { Message, ModerationAction, Report } from "@/lib/types";
import { CATEGORIES, Choices, Empty, Loaded, Section, useKept, useLoad, useNames, useRanks, when } from "./bits";
import { Moderate } from "./moderate";

type Status = Report["status"];
type Kind = "remove" | "moderate" | "resolved" | "dismissed";
const TABS = [{ value: "open", label: "Open" }, { value: "resolved", label: "Resolved" }, { value: "dismissed", label: "Dismissed" }] as const;
const NONE: Record<Status, string> = { open: "No open reports", resolved: "No resolved reports", dismissed: "No dismissed reports" };
const DID = { warn: "warned them", mute: "muted them", suspend: "suspended them", remove_message: "removed the message" };

export function Reports() {
  const { me, access, can } = useApp();
  const [status, setStatus] = useState<Status>("open");
  const [task, setTask] = useState<{ kind: Kind; report: Report } | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const history = can("moderation.restrict");
  const load = useLoad(() => Promise.all([api.reports(status), history ? api.moderationActions() : []] as const), `${status}/${history}`);
  const kept = useKept(task);
  const [rows, actions] = load.data ?? [[], []];
  const name = useNames([...rows.flatMap((r) => [r.reporter_id, r.target_id, r.handled_by]), ...actions.map((a) => a.actor_id)]);
  const rank = useRanks(rows.map((r) => r.target_id));

  const done = () => { setTask(null); void load.reload(); };
  return (
    <Section title="Reports" lead="You see a copy of the one message that was reported, never the conversation around it.">
      <Choices label="Which reports" value={status} onChange={setStatus} options={TABS} />
      <div className="mt-10">
        <Loaded of={load} what="reports">{([list, acts]) => list.length ? (
          <>
            <ul className="grid gap-16">
              {list.map((r) => {
                const did = acts.filter((a) => a.report_id === r.id);
                return (
                  <Item key={r.id} r={r} name={name} did={did}
                    removed={gone.includes(r.id) || did.some((a) => a.type === "remove_message")}
                    self={r.target_id === me.id} below={!!r.target_id && r.target_id !== me.id && (rank(r.target_id) ?? Infinity) < access.rank} ranked={!r.target_id || rank(r.target_id) !== undefined}
                    act={(kind) => setTask({ kind, report: r })} />
                );
              })}
            </ul>
            {list.length >= 100 && <p className="mt-12 text-sm text-soft">Showing the 100 newest.</p>}
          </>
        ) : <Empty title={NONE[status]}>{status === "open" && "When someone reports a message or a person, it appears here."}</Empty>}</Loaded>
      </div>
      <Dialog open={!!task} onClose={() => setTask(null)} title={kept ? TITLE[kept.kind] : "Report"}>
        {kept && (kept.kind === "moderate"
          ? <div className="pt-2"><Moderate key={kept.report.id} id={kept.report.target_id!} name={name(kept.report.target_id)} report={kept.report.id} onDone={done} /></div>
          : <Handle key={kept.report.id + kept.kind} kind={kept.kind} report={kept.report} onDone={done} onGone={() => { setGone((g) => [...g, kept.report.id]); setTask(null); }} />)}
      </Dialog>
    </Section>
  );
}

function Item({ r, name, did, removed, self, below, ranked, act }: {
  r: Report; name: (id: string | null, first?: boolean) => string; did: ModerationAction[]; removed: boolean; self: boolean; below: boolean; ranked: boolean; act: (k: Kind) => void;
}) {
  const { can } = useApp();
  const small = "min-h-11! w-auto!";
  const [big, setBig] = useState(false);
  // what the photo needs of a message; its measures aren't kept in a report
  const shot = r.image_path ? ({ id: r.message_id ?? 0, image_path: r.image_path, image_width: null, image_height: null, sender_id: r.target_id, created_at: r.created_at } as Message) : null;
  const acts = can("moderation.restrict") || (can("moderation.remove") && r.message_id !== null);
  return (
    <li>
      <article className="grid gap-4">
        <header>
          <h2 className="wide text-2xl">{CATEGORIES[r.category]}</h2>
          <p className="mt-1 break-words text-soft">{name(r.reporter_id, true)} reported {self ? "you" : name(r.target_id)} {when(r.created_at)}</p>
        </header>
        {r.message_snapshot !== null || shot
          ? <figure className="grid justify-items-start gap-1.5">
              <figcaption className="px-5 text-sm text-soft">The message, as it was when reported</figcaption>
              {shot && <Photo m={shot} square onOpen={() => setBig(true)} className="w-48 rounded-3xl" />}
              {shot && <Lightbox m={big ? shot : null} onClose={() => setBig(false)} />}
              {r.message_snapshot && <blockquote className="max-h-72 max-w-xl overflow-y-auto well whitespace-pre-wrap rounded-3xl bg-veil px-5 py-3 [overflow-wrap:anywhere]" tabIndex={r.message_snapshot.length > 400 ? 0 : undefined}>{r.message_snapshot}</blockquote>}
            </figure>
          : <p className="text-soft">About the person, not one message.</p>}
        {r.details && <p className="max-w-xl whitespace-pre-wrap [overflow-wrap:anywhere]"><span className="text-soft">What {name(r.reporter_id)} added: </span>{r.details}</p>}
        {!!did.length && <ul className="grid gap-0.5 text-sm text-soft">{did.map((a) => <li key={a.id}>{name(a.actor_id, true)} {DID[a.type]} {when(a.created_at)}{a.lifted_at && ", since lifted"}</li>)}</ul>}
        {r.status !== "open" && (
          <p className="max-w-xl text-soft [overflow-wrap:anywhere]">{r.status === "resolved" ? "Resolved" : "Dismissed"} by {name(r.handled_by)}{r.handled_at && ` ${when(r.handled_at)}`}.{r.resolution_note && <span className="text-ink"> {r.resolution_note}</span>}</p>
        )}
        {r.status === "open" && (self ? <p className="text-soft">This report is about you, so another moderator has to handle it.</p> : (
          <div className="grid gap-2">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" className={small} onClick={() => act("resolved")}>Resolve</Button>
              <Button size="sm" look="quiet" className={small} onClick={() => act("dismissed")}>Dismiss</Button>
              {below && can("moderation.remove") && r.message_id !== null && !removed && <Button size="sm" look="quiet" className={small} onClick={() => act("remove")}>Remove message</Button>}
              {below && can("moderation.restrict") && <Button size="sm" look="quiet" className={small} onClick={() => act("moderate")}>Warn or restrict</Button>}
            </div>
            {removed && !did.some((a) => a.type === "remove_message") && <p className="text-sm text-soft">The message is gone from the conversation.</p>}
            {acts && ranked && !below && <p className="text-sm text-soft">{r.target_id ? `${name(r.target_id)} ranks level with you or above, so you can't restrict them or remove their message.` : "The reported account no longer exists."}</p>}
          </div>
        ))}
      </article>
    </li>
  );
}

const TITLE: Record<Kind, string> = { remove: "Remove message", moderate: "Warn or restrict", resolved: "Resolve report", dismissed: "Dismiss report" };
const ASK: Record<Exclude<Kind, "moderate">, { body: string; label: string; button: string; done: string }> = {
  remove: { body: "The message and its photo disappear for everyone in the conversation and can't be brought back. The copy in this report stays.", label: "Reason (optional)", button: "Remove message", done: "Removed the message" },
  resolved: { body: "Use this when you've dealt with it. A closed report can't be opened again.", label: "Note (optional)", button: "Resolve", done: "Resolved the report" },
  dismissed: { body: "Use this when nothing needs to happen. A closed report can't be opened again.", label: "Note (optional)", button: "Dismiss", done: "Dismissed the report" },
};
function Handle({ kind, report, onDone, onGone }: { kind: Exclude<Kind, "moderate">; report: Report; onDone: () => void; onGone: () => void }) {
  const { toast, fail } = useApp();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const a = ASK[kind];
  async function submit() {
    setBusy(true);
    try {
      if (kind === "remove") { await api.removeReportedMessage(report.id, note.trim()); onGone(); }
      else await api.resolveReport(report.id, kind, note.trim());
      toast(a.done);
      onDone();
    } catch (e) {
      // Its author can delete a message before a moderator gets to it.
      if (e instanceof BlobError && e.code === "not_found") {
        toast(kind === "remove" ? "That message is already gone." : "Someone else has already handled this report.");
        if (kind === "remove") onGone(); else onDone();
      } else { fail(e); setBusy(false); }
    }
  }
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <p className="text-soft">{a.body}</p>
      <TextArea label={a.label} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} hint="Moderators can read this." />
      <Button type="submit" look={kind === "remove" ? "bad" : "lit"} className="w-full" busy={busy}>{a.button}</Button>
    </form>
  );
}
