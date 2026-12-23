"use client";
import { useCallback, useEffect, useState } from "react";
import { Pin, PinOff, Search } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { Button, Dialog, Dots, Field, IconButton } from "@/components/ui";
import { api, PHOTOS } from "@/lib/api";
import { useApp } from "@/lib/app";
import { around, oneLine } from "@/lib/chat/format";
import { useMessageSearch } from "@/lib/chat/search";
import { useStore } from "@/lib/chat/store";
import { usePeople } from "@/lib/people";
import { useLiveEvent } from "@/lib/realtime";
import { brief, full } from "@/lib/time";
import type { Conversation, Message } from "@/lib/types";
import { Trouble } from "./bits";
import { Lightbox, Photo } from "./photo";

export type Panel = "search" | "pinned" | "photos" | null;

/** The pinned messages of a conversation, newest pin first, kept up to date. Null until known. */
export function usePinned(id: string) {
  const [pins, setPins] = useState<Message[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => { setFailed(false); api.pinned(id).then(setPins, () => setFailed(true)); }, [id]);
  useEffect(load, [load]);
  useLiveEvent("resync", load);
  useLiveEvent("message", ({ op, message: m }) => {
    if (op !== "update" || m.conversation_id !== id) return;
    setPins((was) => {
      const old = was?.find((x) => x.id === m.id);
      if (!was || (!old && !m.pinned_at) || (old && old.rev > m.rev)) return was;
      const rest = was.filter((x) => x.id !== m.id);
      return m.pinned_at ? [...rest, m].sort((a, b) => Date.parse(b.pinned_at!) - Date.parse(a.pinned_at!)) : rest;
    });
  });
  return { pins, failed, load };
}
type Pins = ReturnType<typeof usePinned>;

export function Finder({ c, name, panel, pins, canPin, onClose }: { c: Conversation; name: string; panel: Panel; pins: Pins; canPin: boolean; onClose: () => void }) {
  const store = useStore();
  const [view, setView] = useState<Message | null>(null);
  // after the dialog has given focus back
  const jump = (m: Message) => { onClose(); setTimeout(() => store.jumpTo(c.id, m.id), 60); };
  return (
    <>
      <Dialog open={panel === "search"} onClose={onClose} title={`Search with ${name}`}><SearchIn id={c.id} onJump={jump} /></Dialog>
      <Dialog open={panel === "pinned"} onClose={onClose} title="Pinned messages">
        {pins.failed && !pins.pins ? <Trouble className="py-10" onRetry={pins.load}>The pinned messages didn't load.</Trouble>
          : !pins.pins ? <p className="grid place-items-center py-10 text-faint"><Dots label="Loading pinned messages" /></p>
          : !pins.pins.length ? <p className="py-8 text-center text-soft">Nothing is pinned here yet.</p>
          : <ul className="-mx-3 grid gap-1">{pins.pins.map((m) => <Hit key={m.id} m={m} onOpen={() => jump(m)}
              end={canPin && <IconButton label="Unpin" onClick={() => void store.pin(m, false)}><PinOff /></IconButton>} />)}</ul>}
      </Dialog>
      <Dialog open={panel === "photos"} onClose={onClose} title="Photos" wide><Gallery id={c.id} onOpen={setView} /></Dialog>
      <Lightbox m={view} onClose={() => setView(null)} />
    </>
  );
}

/** The newest pin above the conversation. */
export function PinnedLine({ pins, onOpen }: { pins: Message[]; onOpen: () => void }) {
  const store = useStore();
  const m = pins[0];
  if (!m) return null;
  return (
    <div className="mx-auto w-full max-w-[44rem] px-5 sm:px-8">
      <div className="well flex min-h-11 items-center gap-1 rounded-full bg-veil pl-5 pr-1 text-sm">
        <Pin aria-hidden className="size-4 shrink-0 text-accent" />
        <button type="button" onClick={() => store.jumpTo(m.conversation_id, m.id)} className="min-h-11 min-w-0 flex-1 truncate rounded-full px-2 text-left" aria-label={`Pinned: ${oneLine(m)}. Go to it.`}>{oneLine(m)}</button>
        {pins.length > 1 && <button type="button" onClick={onOpen} className="min-h-9 shrink-0 rounded-full px-3 text-soft hover:bg-press hover:text-ink">All {pins.length}</button>}
      </div>
    </div>
  );
}

function SearchIn({ id, onJump }: { id: string; onJump: (m: Message) => void }) {
  const [term, setTerm] = useState("");
  const s = useMessageSearch(term, id);
  return (
    <div className="grid gap-3 pt-1">
      <Field label="Words in a message" hideLabel type="search" placeholder="Words in a message" data-autofocus maxLength={80} autoComplete="off" spellCheck={false} value={term} onChange={(e) => setTerm(e.target.value)} end={<Search aria-hidden className="mr-3 size-5 text-faint" />} />
      <div className="h-80 overflow-y-auto overscroll-contain">
        {!s.on ? <p className="grid h-full place-items-center text-center text-soft">Type at least two letters.</p>
          : s.error ? <Trouble className="h-full content-center" onRetry={s.retry}>{s.error}</Trouble>
          : !s.hits ? <p className="grid h-full place-items-center text-faint"><Dots label="Searching" /></p>
          : !s.hits.length ? <p className="grid h-full place-items-center text-center text-soft [overflow-wrap:anywhere]">Nobody wrote “{term.trim()}” here.</p>
          : <Hits hits={s.hits} term={term.trim()} more={s.more} busy={s.busy} onOlder={() => void s.older()} onOpen={onJump} />}
      </div>
    </div>
  );
}
export function Hits({ hits, term, more, busy, onOlder, onOpen, where }: { hits: Message[]; term: string; more: boolean; busy: boolean; onOlder: () => void; onOpen: (m: Message) => void; where?: (m: Message) => string }) {
  return (
    <>
      <ul className="grid gap-0.5">{hits.map((m) => <Hit key={m.id} m={m} term={term} where={where?.(m)} onOpen={() => onOpen(m)} />)}</ul>
      {more && <Button look="bare" size="sm" busy={busy} onClick={onOlder}>Show older ones</Button>}
    </>
  );
}
function Hit({ m, term, where, onOpen, end }: { m: Message; term?: string; where?: string; onOpen: () => void; end?: React.ReactNode }) {
  const { me } = useApp();
  const p = usePeople([m.sender_id])(m.sender_id);
  const who = m.sender_id === me.id ? "You" : p?.display_name ?? (m.sender_id ? "…" : "Former member");
  const [before, hit, after] = term ? around(m.body, term) : [oneLine(m, 200), "", ""];
  return (
    <li className="flex items-center rounded-3xl transition-colors duration-300 hover:bg-press">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-3.5 rounded-3xl px-3 py-2.5 text-left">
        <Avatar of={p} size={34} className="mt-1" />
        <span className="grid min-w-0 flex-1 grid-cols-1">
          <span className="flex items-baseline gap-2 text-sm"><span className="truncate font-medium">{who}{where && <span className="font-normal text-faint"> in {where}</span>}</span><time dateTime={m.created_at} title={full(m.created_at)} className="ml-auto shrink-0 text-xs text-faint">{brief(m.created_at)}</time></span>
          <span className="line-clamp-2 text-sm text-soft [overflow-wrap:anywhere]">{before}{hit && <mark className="rounded bg-accent px-0.5 text-[#4a0070]">{hit}</mark>}{after}</span>
        </span>
      </button>
      {end}
    </li>
  );
}

function Gallery({ id, onOpen }: { id: string; onOpen: (m: Message) => void }) {
  const [all, setAll] = useState<Message[] | null>(null);
  const [more, setMore] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "failed">("busy");
  const load = useCallback(async (before?: number) => {
    setState("busy");
    try {
      const next = await api.photos(id, before);
      setAll((was) => (before ? [...(was ?? []), ...next] : next));
      setMore(next.length === PHOTOS);
      setState("idle");
    } catch { setState("failed"); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  useLiveEvent("message", ({ message: m }) => {
    if (m.conversation_id !== id) return;
    setAll((was) => m.deleted_at ? was && was.filter((x) => x.id !== m.id) : was && m.image_path && !was.some((x) => x.id === m.id) && m.id > (was[0]?.id ?? 0) ? [m, ...was] : was);
  });
  if (!all) return state === "failed" ? <Trouble className="py-10" onRetry={() => void load()}>The photos didn't load.</Trouble> : <p className="grid place-items-center py-10 text-faint"><Dots label="Loading photos" /></p>;
  if (!all.length) return <p className="py-8 text-center text-soft">Photos sent here will be collected in this place.</p>;
  return (
    <div className="grid gap-4">
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">{all.map((m) => <li key={m.id}><Photo m={m} square onOpen={() => onOpen(m)} className="w-full rounded-3xl" /></li>)}</ul>
      {state === "failed" && <p role="alert" className="text-center text-sm text-bad">Older photos didn't load. Try again.</p>}
      {more && <Button look="bare" size="sm" busy={state === "busy"} onClick={() => void load(all.at(-1)!.id)}>Show older photos</Button>}
    </div>
  );
}
