"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { ChevronLeft, PanelRight } from "lucide-react";
import { BadgeOf } from "@/components/avatar";
import { Cell, useBlob } from "@/components/blob/stage";
import { Confirm, Dialog, Dots, flow, IconButton, springy } from "@/components/ui";
import { useProfile } from "@/components/profile/stage";
import { usePlace, world } from "@/components/world/world";
import { useApp } from "@/lib/app";
import { leave } from "@/lib/chat/nav";
import { shown } from "@/lib/chat/reducer";
import { useStore } from "@/lib/chat/store";
import { useTyping } from "@/lib/chat/typing";
import { usePeople } from "@/lib/people";
import { useLive, useLiveEvent } from "@/lib/realtime";
import type { Conversation, Message } from "@/lib/types";
import { Face, list, Offline, useSilence, useTitle } from "./bits";
import { Composer, type Mode } from "./composer";
import { Details } from "./details";
import type { Actions } from "./message";
import { Messages, type LogHandle } from "./messages";
import { ReportDialog, type ReportTarget } from "./report";

/** One open conversation. Mounted with the conversation's id as key. */
export function Thread({ c, phone, wide, details, onDetails }: { c: Conversation; phone: boolean; wide: boolean; details: boolean; onDetails: (on: boolean) => void }) {
  const { me, toast } = useApp();
  const store = useStore();
  const blob = useBlob();
  const { online } = useLive();
  const present = useIsPresent();
  const { name, other, otherId } = useTitle(c);
  const silent = useSilence();
  const log = useRef<LogHandle>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [deleting, setDeleting] = useState<Message | null>(null);
  const group = c.kind === "group";
  const profile = useProfile();
  usePlace(other?.decor?.scene ?? "shore", null, present); // you meet people where they like to be

  // the "New" marker stays where it was while the thread is open, and moves when a new batch goes unread
  const [newAfter, setNewAfter] = useState<number | null>(c.unread ? c.last_read_id : null);
  const lastUnread = useRef(c.unread);
  useEffect(() => {
    if (c.unread && !lastUnread.current) setNewAfter(c.last_read_id);
    lastUnread.current = c.unread;
  }, [c.unread, c.last_read_id]);

  const { typers, signal } = useTyping(c.id, c.member_ids, present);
  const who = usePeople(typers);
  const someone = typers.length > 0;
  useEffect(() => {
    if (!someone || !present) return;
    blob.ripple(true);
    return () => blob.ripple(false);
  }, [someone, present, blob]);
  useLiveEvent("message", ({ op, message }) => {
    if (present && op === "insert" && message.conversation_id === c.id && message.sender_id !== me.id) blob.pulse(0.25);
  });

  const nameOf = usePeople(group ? c.member_ids : [otherId]);
  const names = useRef(nameOf);
  names.current = nameOf;
  const actions = useMemo<Actions>(() => {
    const called = (m: Message) => (m.sender_id === me.id ? "yourself" : names.current(m.sender_id)?.display_name ?? "a former member");
    return {
      reply: (m) => setMode({ kind: "reply", message: m, name: called(m) }),
      edit: (m) => setMode({ kind: "edit", message: m, name: "" }),
      remove: setDeleting,
      copy: (m) => void navigator.clipboard.writeText(m.body).then(() => toast("Copied"), () => toast("Your browser didn't allow copying.", "bad")),
      report: (m) => setReport({ user: m.sender_id!, name: called(m), message: m }),
      jump: (id) => log.current?.jump(id),
      retry: (nonce) => store.retry(c.id, nonce),
      discard: (nonce) => store.discard(c.id, nonce),
    };
  }, [store, c.id, me.id, toast]);
  const send = useCallback((body: string, replyTo: number | null) => {
    store.send(c.id, body, replyTo);
    setNewAfter(null);
    blob.pulse(0.8);
    world.meteor();
  }, [store, c.id, blob]);
  const editLast = useCallback(() => {
    const t = store.state.threads[c.id];
    const last = t?.messages.findLast((m) => m.sender_id === me.id && m.kind === "text" && !m.deleted_at && !t.overlays[m.id]?.deleted);
    if (last) actions.edit(shown(last, t!.overlays[last.id]));
  }, [store, c.id, me.id, actions]);

  const here = otherId ? online.has(otherId) : false;
  const about = someone
    ? <span className="flex items-center gap-2 text-accent"><span className="truncate">{group ? `${list(typers.slice(0, 2).map((id) => who(id)?.display_name.split(" ")[0] ?? "Someone"))}${typers.length > 2 ? " and others are" : typers.length > 1 ? " are" : " is"} typing` : "Typing"}</span><Dots label="" /></span>
    : group ? `${c.member_ids.length} ${c.member_ids.length === 1 ? "person" : "people"}` : here ? "Online" : other ? `@${other.username}` : "";

  return (
    <section aria-label={group ? name : `Conversation with ${name}`} className="flex h-full min-h-0 flex-col">
      <header className="mx-auto flex w-full max-w-[52rem] shrink-0 items-center gap-2 px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 md:pt-6">
        {phone && <IconButton label="Back to conversations" onClick={leave}><ChevronLeft /></IconButton>}
        <button type="button" disabled={!group && !otherId} aria-haspopup={group ? undefined : "dialog"} onClick={() => (group ? onDetails(!details) : profile(otherId!))} aria-label={`${name}, ${group ? "details" : "profile"}`} className="flex min-w-0 flex-1 items-center gap-4 rounded-full py-1.5 pl-2 pr-4 text-left transition-colors duration-300 hover:bg-veil md:flex-initial">
          <motion.span layoutId={phone ? `face-${c.id}` : undefined} transition={springy} className="shrink-0"><Face c={c} size={40} /></motion.span>
          <span className="grid min-w-0 grid-cols-1">
            <span className="flex items-center gap-2"><span className="truncate text-lg font-medium leading-6 [font-stretch:112%]">{name}</span><BadgeOf id={otherId} /></span>
            <span className="truncate text-sm leading-5 text-faint">{about}</span>
          </span>
        </button>
        {group && <IconButton label={details ? "Hide details" : "Show details"} aria-expanded={details} active={details && wide} className="ml-auto" onClick={() => onDetails(!details)}><PanelRight /></IconButton>}
      </header>
      <Offline />
      <Messages ref={log} id={c.id} name={name} group={group} unread={c.unread} newAfter={newAfter} silent={!!silent} present={present} actions={actions} />
      <Composer id={c.id} name={name} silent={!otherId && !group ? "This person is no longer a member." : silent} mode={mode} onMode={setMode} onSend={send} onEdit={store.edit} onEditLast={editLast} onTyping={signal} />

      {group && !wide && <Dialog open={details} onClose={() => onDetails(false)} title="Details"><Details c={c} onReport={setReport} onClose={() => onDetails(false)} /></Dialog>}
      <ReportDialog target={report} onClose={() => setReport(null)} />
      <Confirm open={!!deleting} onClose={() => setDeleting(null)} title="Delete this message?" body="Its text is erased for everyone. People will see that a message was deleted." action="Delete"
        onConfirm={() => { void store.remove(deleting!); if (mode?.message.id === deleting!.id) setMode(null); setDeleting(null); }} />
    </section>
  );
}

/** The details beside the thread on large screens. */
export function DetailsPanel({ c, open, onClose }: { c: Conversation; open: boolean; onClose: () => void }) {
  const [report, setReport] = useState<ReportTarget | null>(null);
  return (
    <>
      <AnimatePresence initial={false}>
        {open && (
          <motion.aside key="details" aria-label="Details" initial={{ width: 0, opacity: 0 }} animate={{ width: 320, opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={{ duration: 0.5, ease: flow }} className="h-full shrink-0">
            <Cell name="details" from="main" className="h-full overflow-hidden"><div className="fades h-full w-[320px] overflow-y-auto overscroll-contain px-6 pb-12 pt-10"><Details key={c.id} c={c} onReport={setReport} onClose={onClose} /></div></Cell>
          </motion.aside>
        )}
      </AnimatePresence>
      <ReportDialog target={report} onClose={() => setReport(null)} />
    </>
  );
}
