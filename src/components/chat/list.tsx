"use client";
import { memo, useDeferredValue, useMemo, useState, type MouseEvent } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { Search, Settings, Shield, Users, X } from "lucide-react";
import { Avatar, BadgeOf } from "@/components/avatar";
import { ProfileButton } from "@/components/profile/stage";
import { cx, Dots, IconButton, springy } from "@/components/ui";
import { useApp } from "@/lib/app";
import { go, pathOf } from "@/lib/chat/nav";
import { useChat, useStore } from "@/lib/chat/store";
import { usePeople, usePeopleSearch } from "@/lib/people";
import { useLive } from "@/lib/realtime";
import { brief, full } from "@/lib/time";
import type { Conversation, Profile } from "@/lib/types";
import { Face, ListLoading, Offline, otherOf, systemLine, Trouble, useSilence, useTitle } from "./bits";
import { GroupDialog } from "./group-form";

export function ConversationList({ openId, phone }: { openId: string | null; phone: boolean }) {
  const { me, can, fail } = useApp();
  const store = useStore();
  const status = useChat((s) => s.status);
  const items = useChat((s) => s.items);
  const [term, setTerm] = useState("");
  const [creating, setCreating] = useState(false);
  const [starting, setStarting] = useState<string | null>(null);
  const silent = useSilence();
  const q = useDeferredValue(term.trim().toLowerCase());
  const others = useMemo(() => items.map((c) => otherOf(c, me.id)), [items, me.id]);
  const who = usePeople(others);
  const shown = q ? items.filter((c, i) => {
    const p = who(others[i]);
    return (c.kind === "group" ? c.name ?? "" : `${p?.display_name ?? ""} ${p?.username ?? ""}`).toLowerCase().includes(q.replace(/^@/, ""));
  }) : items;
  const found = usePeopleSearch(term.trim().replace(/^@/, ""), !!term.trim());
  const known = new Set(others);
  const strangers = q ? found?.filter((p) => p.id !== me.id && !known.has(p.id)) : [];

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
      <header className="grid gap-4 px-5 pb-3 pt-[max(1.4rem,env(safe-area-inset-top))]">
        <div className="flex min-h-11 items-center justify-between pl-2">
          <h1 className="wide text-3xl">blob</h1>
          {can("groups.create") && !silent && <button type="button" onClick={() => setCreating(true)} className="flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-medium text-soft transition-colors duration-300 hover:bg-press hover:text-ink"><Users aria-hidden className="size-4.5" />New group</button>}
        </div>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-4.5 top-1/2 size-4.5 -translate-y-1/2 text-faint" />
          <input type="search" aria-label="Search conversations and people" placeholder="Find a chat or a person" value={term} onChange={(e) => setTerm(e.target.value)} autoComplete="off" spellCheck={false} enterKeyHint="search"
            onKeyDown={(e) => { if (e.key === "Escape" && term) { e.stopPropagation(); setTerm(""); } }}
            className="well h-12 w-full rounded-full bg-veil pl-12 pr-12 outline-none transition-shadow duration-500 ease-flow placeholder:text-faint focus:shadow-[0_0_0_2px_var(--accent),0_0_44px_-6px_rgb(var(--glow)/0.6)] [&::-webkit-search-cancel-button]:hidden" />
          {term && <IconButton label="Clear search" className="absolute! right-0.5 top-0.5" onClick={() => setTerm("")}><X /></IconButton>}
        </div>
      </header>
      {!openId && <Offline />}

      <motion.nav layoutScroll aria-label="Conversations" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-36 pt-2 [mask-image:linear-gradient(transparent,#000_1rem,#000_calc(100%-8rem),transparent_calc(100%-2.5rem))]">
        {status === "loading" ? <ListLoading />
          : status === "error" ? <Trouble className="pt-16" onRetry={() => void store.refresh()}>Your conversations didn't load.</Trouble>
          : !items.length && !q ? <p className="px-6 pt-14 text-center text-soft">No conversations yet. Search for someone by name to start one.</p>
          : (
            <>
              {q && shown.length > 0 && <h2 className="px-4 pb-1 pt-2 text-sm text-faint">Conversations</h2>}
              <ul>{shown.map((c) => <Row key={c.id} c={c} active={c.id === openId} phone={phone} />)}</ul>
              {q && (
                <>
                  {(!strangers || strangers.length > 0) && <h2 className="px-4 pb-1 pt-5 text-sm text-faint">People</h2>}
                  {!strangers ? <p className="px-4 py-3 text-faint"><Dots label="Searching people" /></p> : (
                    <ul>{strangers.map((p) => (
                      <li key={p.id} className="flex items-center rounded-[2rem] pl-3 transition-colors duration-300 hover:bg-press">
                        <ProfileButton id={p.id} name={p.display_name} className="shrink-0"><Avatar of={p} size={44} /></ProfileButton>
                        <button type="button" disabled={!!silent || !!starting} onClick={() => void start(p)} aria-label={`Message ${p.display_name}`} className="flex min-w-0 flex-1 items-center gap-4 rounded-[2rem] py-2.5 pl-4 pr-3 text-left disabled:opacity-50">
                          <span className="grid min-w-0 flex-1 grid-cols-1"><span className="flex items-center gap-2"><span className="truncate">{p.display_name}</span><BadgeOf id={p.id} /></span><span className="truncate text-sm text-faint">@{p.username}</span></span>
                          {starting === p.id && <span className="text-accent"><Dots label="Opening" /></span>}
                        </button>
                      </li>
                    ))}</ul>
                  )}
                  {strangers && !strangers.length && !shown.length && <p className="px-6 pt-10 text-center text-soft [overflow-wrap:anywhere]">Nothing found for “{term.trim()}”.</p>}
                </>
              )}
            </>
          )}
      </motion.nav>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center px-6 pb-[max(1.4rem,env(safe-area-inset-bottom))]">
        <div className="lifted pointer-events-auto flex max-w-full items-center gap-1 rounded-full bg-raised p-1.5">
          <ProfileButton id={me.id} name={`${me.display_name}, you`} className="flex min-h-11 min-w-0 items-center gap-3 py-1 pl-2 pr-4 hover:scale-100! hover:bg-press">
            <Avatar of={me} size={32} /><span className="truncate font-medium">{me.display_name}</span>
          </ProfileButton>
          <Link href="/settings" aria-label="Settings" title="Settings" className="grid size-11 shrink-0 place-items-center rounded-full text-soft transition-colors duration-300 hover:bg-press hover:text-ink"><Settings aria-hidden className="size-5" /></Link>
          {control && <Link href="/control" aria-label="Control room" title="Control room" className="grid size-11 shrink-0 place-items-center rounded-full text-soft transition-colors duration-300 hover:bg-press hover:text-ink"><Shield aria-hidden className="size-5" /></Link>}
        </div>
      </div>
      <GroupDialog open={creating} onClose={() => setCreating(false)} onDone={(id) => go(pathOf(id))} />
    </div>
  );
}

const Row = memo(function Row({ c, active, phone }: { c: Conversation; active: boolean; phone: boolean }) {
  const { me } = useApp();
  const { online } = useLive();
  const { name, otherId } = useTitle(c);
  const unread = c.unread > 0;
  const click = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    e.preventDefault();
    go(pathOf(c.id));
  };
  return (
    <li className="relative" data-tether={active ? "" : undefined}>
      {active && !phone && <motion.span aria-hidden layoutId="held" transition={springy} className="absolute inset-0 rounded-[2rem] bg-press solid" />}
      <a href={pathOf(c.id)} data-row={c.id} aria-current={active ? "page" : undefined} onClick={click}
        className={cx("relative flex items-center gap-4 rounded-[2rem] px-3 py-2.5 transition-colors duration-300", !active && "hover:bg-veil")}>
        <motion.span layoutId={phone ? `face-${c.id}` : undefined} transition={springy} className="shrink-0"><Face c={c} size={48} /></motion.span>
        <span className="grid min-w-0 flex-1 grid-cols-1">
          <span className="flex items-baseline gap-2">
            <span className={cx("truncate transition-[font-stretch,font-weight] duration-500 ease-flow", unread ? "font-semibold [font-stretch:112%]" : "font-medium")}>{name}</span>
            {otherId && <span className="shrink-0 self-center"><BadgeOf id={otherId} /></span>}
            <time dateTime={c.last_message_at} title={full(c.last_message_at)} className={cx("ml-auto shrink-0 text-xs", unread ? "text-accent" : active ? "text-soft" : "text-faint")}>{brief(c.last_message_at)}</time>
          </span>
          <span className="flex items-center gap-3">
            <span className={cx("min-w-0 flex-1 truncate text-sm", unread ? "text-ink" : active ? "text-soft" : "text-faint")}><Preview c={c} me={me.id} /></span>
            {unread && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={springy} className="lit glow grid h-5.5 min-w-5.5 shrink-0 place-items-center rounded-full px-1.5 text-xs font-semibold">
              {c.unread > 99 ? "99+" : c.unread}<span className="sr-only"> unread</span>
            </motion.span>}
          </span>
        </span>
        {c.kind === "group" && c.member_ids.some((id) => id !== me.id && online.has(id)) && <span className="sr-only">Someone here is online</span>}
      </a>
    </li>
  );
});

function Preview({ c, me }: { c: Conversation; me: string }) {
  const m = c.last_message;
  const sender = usePeople([m?.sender_id])(m?.sender_id);
  if (!m) return c.kind === "group" ? "New group" : "Nothing written yet";
  if (m.kind === "system") return systemLine(m, me, sender?.display_name);
  if (m.deleted_at) return "Message deleted";
  const text = m.body.slice(0, 160).replace(/\s+/g, " ");
  if (m.sender_id === me) return `You: ${text}`;
  return c.kind === "group" ? `${sender?.display_name.split(" ")[0] ?? "Someone"}: ${text}` : text;
}
