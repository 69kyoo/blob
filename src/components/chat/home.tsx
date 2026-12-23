"use client";
import type { CSSProperties, MouseEvent } from "react";
import { cx, Words } from "@/components/ui";
import { Figure } from "@/components/figures/figure";
import { useApp } from "@/lib/app";
import { feelOf } from "@/lib/chat/feel";
import { oneLine } from "@/lib/chat/format";
import { useMedia } from "@/lib/chat/media";
import { go, pathOf } from "@/lib/chat/nav";
import { useChat } from "@/lib/chat/store";
import { figureOf } from "@/lib/figures";
import { usePeople } from "@/lib/people";
import { useLive } from "@/lib/realtime";
import { toneOf } from "@/lib/tone";
import type { Conversation } from "@/lib/types";
import { otherOf, systemLine } from "./bits";

const open = (id: string) => (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return; e.preventDefault(); go(pathOf(id)); };
/** Fits a name of any length to the width of what holds it. */
const fitted = (name: string, most: number, share = 100): CSSProperties => ({ fontSize: `min(${most}rem, ${(share / (Math.max(3, Math.max(...name.split(" ").map((w) => w.length))) * 0.72)).toFixed(1)}cqi)` });

/** Nothing open: everyone you talk with stands in their own colour, and whoever wrote says so. Phones show only the list. */
export function Home() {
  const { me, community } = useApp();
  const status = useChat((s) => s.status), items = useChat((s) => s.items);
  const five = useMedia("(min-width: 1560px)"), four = useMedia("(min-width: 1280px)"), three = useMedia("(min-width: 1060px)");
  const some = items.slice(0, five ? 5 : four ? 4 : three ? 3 : 2), waiting = items.reduce((n, c) => n + (c.unread && !c.muted ? 1 : 0), 0);
  return (
    <div className="flex h-full min-w-0">
      <section aria-label="Welcome" className="room @container relative flex min-w-0 flex-[1.35] flex-col overflow-hidden bg-raised px-6 pt-8 lg:px-8" style={toneOf(me.aura)}>
        <Words as="h2" text={community?.welcome_message || "You made it in. Say something."} className="loud line-clamp-5 pb-2 text-[clamp(1.75rem,11cqi,3.25rem)] text-ink" />
        {status === "ready" && <p className="mt-1 max-w-[24ch] text-pretty text-soft">{!items.length ? "Search for someone to start talking." : waiting ? `${waiting === 1 ? "One conversation is" : `${waiting} conversations are`} waiting for you.` : "You've read everything."}</p>}
        <div className="relative mt-auto h-[min(58%,30rem)] w-full"><span aria-hidden className="blob absolute inset-x-[8%] bottom-[-14%] top-[18%]" /><Figure figure={figureOf(me)} aura={me.aura} doing="show" turn={0.35} className="absolute inset-0 size-full" /></div>
      </section>
      {some.map((c, i) => <Panel key={c.id} c={c} at={i} />)}
    </div>
  );
}

function Panel({ c, at }: { c: Conversation; at: number }) {
  const { me } = useApp(), { online } = useLive(), other = otherOf(c, me.id), group = c.kind === "group";
  const ids = group ? [...c.member_ids].filter((id) => id !== me.id).sort((a, b) => Number(online.has(b)) - Number(online.has(a)) || (a < b ? -1 : 1)).slice(0, 3) : other ? [other] : [];
  const m = c.last_message, who = usePeople([...ids, m?.sender_id]), first = who(ids[0]), name = group ? c.name ?? "Group" : other ? first?.display_name ?? "…" : "Former member";
  const sender = who(m?.sender_id), theirs = !!m && m.sender_id !== me.id, text = !m ? "" : m.kind === "system" ? systemLine(m, me.id, sender?.display_name) : m.deleted_at ? "Message deleted" : oneLine(m);
  const fresh = c.unread > 0 && theirs, k = fresh ? feelOf(m.body) ?? "wave" : null;
  return (
    <a href={pathOf(c.id)} onClick={open(c.id)} aria-label={`${name}${c.unread ? `, ${c.unread} unread: ${text}` : ""}`} style={toneOf(first?.aura)}
      className={cx("toned @container group/panel relative flex min-w-0 flex-1 flex-col overflow-hidden outline-offset-[-6px] transition-[flex-grow] duration-500 ease-flow hover:flex-[1.55] focus-visible:flex-[1.55] focus-visible:outline-white", at % 2 === 1 && "toned-deep")}>
      <div className="relative z-10 px-4 pt-8">
        {fresh ? <p className="speech w-fit max-w-full text-pretty rounded-2xl bg-white px-4 py-2.5 font-medium leading-snug text-[#1d1624] [overflow-wrap:anywhere]"><span className="line-clamp-4">{group && sender ? `${sender.display_name.split(" ")[0]}: ` : ""}{text}</span></p>
          : text && <p className="line-clamp-3 px-1 text-pretty text-sm text-white/80 [overflow-wrap:anywhere]">{theirs || m?.kind === "system" ? "" : "You: "}{text}</p>}
      </div>
      <div aria-hidden className="relative mb-2 min-h-0 flex-1 transition-transform duration-500 ease-flow group-hover/panel:scale-[1.04]" style={{ transformOrigin: "50% 100%" }}>
        {ids.map((id, i) => { const p = who(id); return p && (
          <span key={id} className="absolute bottom-0 h-full" style={ids.length === 1 ? { inset: 0 } : { left: `${[14, -16, 38][i]! + (ids.length === 2 ? 8 : 0)}%`, width: "72%", height: i ? "84%" : "100%", zIndex: i ? 0 : 1 }}>
            <Figure figure={figureOf(p)} aura={p.aura} doing={online.has(id) || fresh ? "stand" : "rest"} turn={i === 1 ? 0.3 : i === 2 ? -0.3 : at % 2 ? -0.2 : 0.2} mood={k && !i ? { k, at: m!.id } : null} className="size-full" />
          </span>
        ); })}
      </div>
      <div className="relative z-10 flex items-end gap-2 px-4 pb-4 text-white">
        <p className="loud line-clamp-2 min-w-0 flex-1 pb-1 leading-[0.95] [overflow-wrap:anywhere]" style={fitted(name, 3.25, c.unread ? 66 : 84)}>{name}</p>
        {c.unread > 0 && <span className="mb-0.5 grid h-7 min-w-7 shrink-0 place-items-center rounded-full bg-white px-2 text-sm font-bold tabular-nums text-(--tone)">{c.unread > 99 ? "99+" : c.unread}</span>}
      </div>
    </a>
  );
}

/** The same people above the list on a phone. */
export function Strip() {
  const { me } = useApp(), { online } = useLive(), items = useChat((s) => s.items), all = items.map((c) => ({ c, id: otherOf(c, me.id) })).filter((x) => x.id).slice(0, 6), who = usePeople(all.map((x) => x.id));
  if (all.length < 2) return null;
  return (
    <ul aria-label="People you talk with" className="flex snap-x gap-2 overflow-x-auto px-4 pb-3 pt-1 [scrollbar-width:none]">
      {all.map(({ c, id }) => { const p = who(id); return p && (
        <li key={c.id} className="shrink-0 snap-start"><a href={pathOf(c.id)} onClick={open(c.id)} aria-label={`${p.display_name}${c.unread ? `, ${c.unread} unread` : ""}`} style={toneOf(p.aura)} className="toned relative block h-32 w-24 overflow-hidden rounded-2xl">
          <Figure figure={figureOf(p)} aura={p.aura} shot="bust" doing={online.has(id!) || c.unread ? "stand" : "listen"} turn={0.15} watch={false} mood={c.unread ? { k: "wave", at: c.last_message?.id ?? 1 } : null} className="absolute inset-x-0 bottom-3 h-[88%] w-full" />
          <span className="absolute inset-x-0 bottom-0 truncate bg-(--tone) px-2 pb-1.5 pt-1 text-center text-sm font-semibold text-white">{p.display_name.split(" ")[0]}</span>
          {c.unread > 0 && <span className="absolute right-1.5 top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-white px-1.5 text-xs font-bold tabular-nums text-(--tone)">{c.unread > 99 ? "99+" : c.unread}</span>}
        </a></li>
      ); })}
    </ul>
  );
}
