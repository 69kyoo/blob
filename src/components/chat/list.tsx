"use client";
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { Bell, BellOff, CheckCheck, Dices, Ellipsis, Pin, PinOff, Search, Settings, Shield, Users, X } from "lucide-react";
import { Announcement } from "@/components/announcement";
import { Avatar, BadgeOf } from "@/components/avatar";
import { Figure } from "@/components/figures/figure";
import { ProfileButton } from "@/components/profile/stage";
import { cx, Dialog, Dots, IconButton, Menu, MenuItem, Segmented, springy } from "@/components/ui";
import { useApp } from "@/lib/app";
import { useDraft } from "@/lib/chat/drafts";
import { mentionsUser, oneLine } from "@/lib/chat/format";
import { go, pathOf } from "@/lib/chat/nav";
import { useMessageSearch } from "@/lib/chat/search";
import { useChat, useStore } from "@/lib/chat/store";
import { figureOf } from "@/lib/figures";
import { usePeople, usePeopleSearch } from "@/lib/people";
import { useLive } from "@/lib/realtime";
import { toneOf } from "@/lib/tone";
import { brief, full, useToday } from "@/lib/time";
import type { Conversation, Message, Profile } from "@/lib/types";
import { Face, ListLoading, Offline, otherOf, systemLine, Trouble, useSilence, useTitle } from "./bits";
import { Hits } from "./finder";
import { Strip } from "./home";
import { GroupDialog } from "./group-form";

type Show = "all" | "unread" | "groups";

export function ConversationList({ openId, phone }: { openId: string | null; phone: boolean }) {
  const { me, can, fail } = useApp();
  const store = useStore();
  const status = useChat((s) => s.status);
  const items = useChat((s) => s.items);
  const [term, setTerm] = useState("");
  const [creating, setCreating] = useState(false);
  const [starting, setStarting] = useState<string | null>(null);
  const [show, setShow] = useState<Show>("all");
  const silent = useSilence();
  useToday();
  // Ctrl+K from anywhere in the chat
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k" || document.querySelector("[aria-modal=true]")) return;
      e.preventDefault();
      search.current?.focus();
      search.current?.select();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  const q = useDeferredValue(term.trim().toLowerCase());
  const others = useMemo(() => items.map((c) => otherOf(c, me.id)), [items, me.id]);
  const who = usePeople(others);
  const unread = items.reduce((n, c) => n + (c.unread ? 1 : 0), 0);
  // the open one stays in its place while it is being read
  const kept = show === "unread" ? items.filter((c) => c.unread || c.id === openId) : show === "groups" ? items.filter((c) => c.kind === "group") : items;
  const shown = q ? items.filter((c, i) => {
    const p = who(others[i]);
    return (c.kind === "group" ? c.name ?? "" : `${p?.display_name ?? ""} ${p?.username ?? ""}`).toLowerCase().includes(q.replace(/^@/, ""));
  }) : kept;
  const written = useMessageSearch(term);
  const inside = (m: Message) => {
    const at = items.findIndex((c) => c.id === m.conversation_id), c = items[at];
    return c ? (c.kind === "group" ? c.name ?? "a group" : `your chat with ${who(others[at])?.display_name ?? "a former member"}`) : "a conversation";
  };
  const found = usePeopleSearch(term.trim().replace(/^@/, ""), !!term.trim());
  const known = new Set(others);
  const strangers = q ? found.people?.filter((p) => p.id !== me.id && !known.has(p.id)) : [];

  const start = async (p: Profile) => {
    if (starting) return;
    setStarting(p.id);
    try {
      go(pathOf(await store.startDirect(p.id)));
      setTerm("");
    } catch (e) { fail(e); } finally { setStarting(null); }
  };
  const control = can("users.read") || can("reports.review") || can("invitations.manage");

  return (
    <div className="relative flex h-full flex-col">
      <header className="grid gap-3 px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex min-h-11 items-center justify-between pl-1">
          <h1 className="loud text-[2.1rem] text-accent">blob</h1>
          {can("groups.create") && !silent && <button type="button" onClick={() => setCreating(true)} className="flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium text-soft transition-colors hover:bg-press hover:text-ink pointer-coarse:min-h-11"><Users aria-hidden className="size-4.5" />New group</button>}
        </div>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <input ref={search} type="search" aria-label="Search conversations, people and messages" aria-keyshortcuts="Control+K" title="Ctrl+K" placeholder="Find people or messages" maxLength={80} value={term} onChange={(e) => setTerm(e.target.value)} autoComplete="off" spellCheck={false} enterKeyHint="search"
            onKeyDown={(e) => { if (e.key === "Escape" && term) { e.stopPropagation(); setTerm(""); } }}
            className="h-11 w-full rounded-full bg-veil pl-10 pr-11 outline-none transition-shadow duration-200 placeholder:text-faint focus:shadow-[inset_0_0_0_1px_var(--accent)] pointer-coarse:h-11" />
          {term && <IconButton label="Clear search" className="absolute! inset-y-0 right-0 h-full!" onClick={() => setTerm("")}><X /></IconButton>}
        </div>
        {!q && (items.length > 4 || show !== "all") && <Segmented label="Which conversations" value={show} onChange={setShow} options={[{ value: "all", label: "All" }, { value: "unread", label: unread ? <>Unread <span className="tabular-nums">{unread > 99 ? "99+" : unread}</span></> : "Unread" }, { value: "groups", label: "Groups" }]} />}
      </header>
      {!q && <Announcement />}
      {!openId && <Offline />}
      {phone && !q && show === "all" && <Strip />}

      <motion.nav layoutScroll aria-label="Conversations" className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-3 pl-3 pt-1">
        {status === "loading" ? <ListLoading />
          : status === "error" ? <Trouble className="pt-16" onRetry={() => void store.refresh()}>Your conversations didn't load.</Trouble>
          : !items.length && !q ? <p className="px-6 pt-14 text-center text-soft">No conversations yet. Search for someone by name to start one.</p>
          : (
            <>
              {q && shown.length > 0 && <h2 className="px-2.5 pb-1 pt-2 text-sm text-faint">Conversations</h2>}
              {!q && !shown.length && <p className="px-6 pt-14 text-center text-soft">{show === "unread" ? "You've read everything." : "You're not in a group yet."}</p>}
              <ul className="grid grid-cols-1 gap-1">{shown.map((c, i) => <Row key={c.id} c={c} active={c.id === openId} phone={phone} lively={!phone && !!openId && i < 4} />)}</ul>
              {q && (
                <>
                  {(!strangers || strangers.length > 0) && <h2 className="px-2.5 pb-1 pt-5 text-sm text-faint">People</h2>}
                  {found.failed ? <Trouble className="py-4" onRetry={found.retry}>The people didn't load.</Trouble> : !strangers ? <p className="px-4 py-3 text-faint"><Dots label="Searching people" /></p> : (
                    <ul>{strangers.map((p) => (
                      <li key={p.id} className="flex items-center rounded-lg pl-2.5 transition-colors hover:bg-veil">
                        <ProfileButton id={p.id} name={p.display_name} className="shrink-0"><Avatar of={p} size={40} /></ProfileButton>
                        <button type="button" disabled={!!silent || !!starting} onClick={() => void start(p)} aria-label={`Message ${p.display_name}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-2 pl-3 pr-3 text-left disabled:opacity-50">
                          <span className="grid min-w-0 flex-1 grid-cols-1"><span className="flex items-center gap-2"><span className="truncate">{p.display_name}</span><BadgeOf id={p.id} /></span><span className="truncate text-sm text-faint">@{p.username}</span></span>
                          {starting === p.id && <span className="text-accent"><Dots label="Opening" /></span>}
                        </button>
                      </li>
                    ))}</ul>
                  )}
                  {written.on && (!written.hits || written.hits.length > 0 || written.error) && <h2 className="px-2.5 pb-1 pt-5 text-sm text-faint">Messages</h2>}
                  {written.on && (written.error ? <Trouble className="py-4" onRetry={written.retry}>{written.error}</Trouble>
                    : !written.hits ? <p className="px-4 py-3 text-faint"><Dots label="Searching messages" /></p>
                    : !!written.hits.length && <Hits hits={written.hits} term={term.trim()} more={written.more} busy={written.busy} onOlder={() => void written.older()} where={inside}
                        onOpen={(m) => { go(pathOf(m.conversation_id)); store.jumpTo(m.conversation_id, m.id); if (phone) setTerm(""); }} />)}
                  {strangers && !found.failed && !strangers.length && !shown.length && (!written.on || (written.hits && !written.hits.length && !written.error)) && <p className="px-6 pt-10 text-center text-soft [overflow-wrap:anywhere]">Nothing found for “{term.trim()}”.</p>}
                </>
              )}
            </>
          )}
      </motion.nav>

      {can("casino.play") && !q && <a href="/casino" onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go("/casino"); }} onPointerEnter={() => void import("@/components/casino/casino")} className="casino-way group/up mx-3 mt-1 flex min-h-14 shrink-0 items-center gap-3 overflow-hidden rounded-2xl px-4 text-white"><Dices aria-hidden className="size-6 transition-transform duration-500 ease-flow group-hover/up:rotate-[200deg]" /><span className="loud text-xl">Casino</span><span className="ml-auto text-sm text-white/80">Play coins only</span></a>}
      <div className="relative flex shrink-0 items-center gap-0.5 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2">
          <ProfileButton id={me.id} name={`${me.display_name}, you`} className="mr-auto flex min-h-11 min-w-0 items-center gap-3 rounded-lg! py-1 pl-2.5 pr-3 hover:scale-100! hover:bg-press">
            <Avatar of={me} size={36} /><span className="truncate font-semibold">{me.display_name}</span>
          </ProfileButton>
          <Link href="/settings" aria-label="Settings" title="Settings" className="grid size-10 shrink-0 place-items-center rounded-lg text-soft transition-colors pointer-coarse:size-11 hover:bg-press hover:text-ink"><Settings aria-hidden className="size-5" /></Link>
          {control && <Link href="/control" aria-label="Control room" title="Control room" className="grid size-10 shrink-0 place-items-center rounded-lg text-soft transition-colors pointer-coarse:size-11 hover:bg-press hover:text-ink"><Shield aria-hidden className="size-5" /></Link>}
      </div>
      <GroupDialog open={creating} onClose={() => setCreating(false)} onDone={(id) => go(pathOf(id))} />
    </div>
  );
}

const Row = memo(function Row({ c, active, phone, lively }: { c: Conversation; active: boolean; phone: boolean; /** Whoever wrote shows up in person. */ lively: boolean }) {
  const { me } = useApp();
  const { online } = useLive();
  const store = useStore();
  const { name, other, otherId } = useTitle(c);
  const [sheet, setSheet] = useState(false);
  const unread = c.unread > 0, loud = unread && !active && !c.muted, lead = usePeople([otherId ? null : c.last_message?.sender_id])(c.last_message?.sender_id), face = other ?? (lead?.id === me.id ? undefined : lead);
  const named = unread && c.kind === "group" && c.last_message?.kind === "text" && c.last_message.sender_id !== me.id && mentionsUser(c.last_message.body, me.username);
  const items: ReactNode = (
    <>
      {unread && <MenuItem icon={<CheckCheck />} onSelect={() => store.readAll(c.id)}>Mark as read</MenuItem>}
      <MenuItem icon={c.pinned ? <PinOff /> : <Pin />} onSelect={() => void store.setPrefs(c.id, { pinned: !c.pinned })}>{c.pinned ? "Take off the top" : "Keep at the top"}</MenuItem>
      <MenuItem icon={c.muted ? <Bell /> : <BellOff />} onSelect={() => void store.setPrefs(c.id, { muted: !c.muted })}>{c.muted ? "Unmute" : "Mute"}</MenuItem>
    </>
  );
  const click = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    e.preventDefault();
    go(pathOf(c.id));
  };
  return (
    <li style={toneOf(face?.aura)} className="group/chat relative has-[[aria-expanded=true]]:z-20" onContextMenu={(e) => { if (e.shiftKey) return; e.preventDefault(); setSheet(true); }} >
      {active && !phone && <motion.span aria-hidden layoutId="held" transition={springy} className="room absolute inset-0 rounded-l-2xl bg-raised" />}
      <a href={pathOf(c.id)} data-row={c.id} aria-current={active ? "page" : undefined} onClick={click}
        className={cx("relative flex items-center gap-3 px-2.5 py-2 transition-[background-color,filter] pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]", loud ? "toned mr-3 overflow-hidden rounded-2xl py-3 hover:brightness-110" : "mr-3 rounded-xl", !active && !loud && "hover:bg-veil")}>
        <motion.span layoutId={phone ? `face-${c.id}` : undefined} transition={springy} className={cx("shrink-0", loud && "self-start")}><Face c={c} size={40} /></motion.span>
        <span className={cx("relative z-1 grid min-w-0 flex-1 grid-cols-1", loud && "self-start", loud && lively && face && "min-h-18 pr-24")}>
          <span className="flex items-baseline gap-2">
            <span className={cx("truncate", loud ? "text-lg font-extrabold leading-6 tracking-tight [font-stretch:118%]" : unread ? "font-semibold" : "font-medium")}>{name}</span>
            {otherId && <span className="shrink-0 self-center"><BadgeOf id={otherId} /></span>}
            <time dateTime={c.last_message_at} title={full(c.last_message_at)} className={cx("ml-auto shrink-0 text-xs transition-opacity duration-200 pointer-fine:group-hover/chat:opacity-0 pointer-fine:group-focus-within/chat:opacity-0", loud ? "hidden" : unread && !c.muted ? "text-accent" : active ? "text-soft" : "text-faint")}>{brief(c.last_message_at)}</time>
          </span>
          <span className={cx("flex gap-3", loud ? "items-start" : "items-center")}>
            <span className={cx("min-w-0 flex-1 text-sm", loud ? "line-clamp-2 leading-5 text-white" : "truncate", loud ? "" : unread ? "text-ink" : active ? "text-soft" : "text-faint")}><Preview c={c} me={me.id} open={active} /></span>
            {c.pinned && <><Pin aria-hidden className="size-3.5 shrink-0 text-faint" /><span className="sr-only">Kept at the top</span></>}
            {c.muted && <><BellOff aria-hidden className="size-3.5 shrink-0 text-faint" /><span className="sr-only">Muted</span></>}
            {unread && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={springy} className={cx("grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-xs font-semibold tabular-nums", loud ? "bg-white text-(--tone)" : c.muted && !named ? "bg-press text-soft" : "lit")}>
              {named && "@ "}{c.unread > 99 ? "99+" : c.unread}<span className="sr-only"> unread</span>
            </motion.span>}
          </span>
        </span>
        {loud && lively && face && <Figure figure={figureOf(face)} aura={face.aura} shot="bust" turn={-0.3} mood={{ k: "wave", at: c.last_message?.id ?? 1 }} className="absolute -bottom-2 right-0 h-[112%] w-28" />}
        {c.kind === "group" && c.member_ids.some((id) => id !== me.id && online.has(id)) && <span className="sr-only">Someone here is online</span>}
      </a>
      <div className="absolute right-4 top-1 opacity-0 transition-opacity duration-200 focus-within:opacity-100 group-hover/chat:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:hidden">
        <Menu trigger={(p) => <IconButton label={`Options for ${name}`} className={cx("size-7!", loud && "bg-black/25! text-white!")} {...p}><Ellipsis /></IconButton>}>{items}</Menu>
      </div>
      <Dialog open={sheet} onClose={() => setSheet(false)} title={name}><div role="menu" aria-label="Options" onClick={() => setSheet(false)}>{items}</div></Dialog>
    </li>
  );
});

function Preview({ c, me, open }: { c: Conversation; me: string; open: boolean }) {
  const draft = useDraft(me, c.id).trim();
  const m = c.last_message;
  const sender = usePeople([m?.sender_id])(m?.sender_id);
  if (draft && !open) return <><span className="text-accent">Draft:</span> {oneLine({ body: draft })}</>;
  if (!m) return c.kind === "group" ? "New group" : "Nothing written yet";
  if (m.kind === "system") return systemLine(m, me, sender?.display_name);
  if (m.deleted_at) return "Message deleted";
  const text = oneLine(m);
  if (m.sender_id === me) return `You: ${text}`;
  return c.kind === "group" ? `${sender?.display_name.split(" ")[0] ?? "Someone"}: ${text}` : text;
}
