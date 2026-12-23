"use client";
import { memo, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { motion, useMotionValue, useTransform } from "motion/react";
import { Copy, CornerUpLeft, Ellipsis, Flag, Pencil, Pin, PinOff, Plus, SmilePlus, Trash2 } from "lucide-react";
import { Avatar, BadgeOf } from "@/components/avatar";
import { ProfileButton } from "@/components/profile/stage";
import { cx, Dialog, flow, IconButton, Menu, MenuItem, springy, useMenuClose } from "@/components/ui";
import { useApp } from "@/lib/app";
import { QUICK, used } from "@/lib/chat/emoji";
import { oneLine, onlyEmoji } from "@/lib/chat/format";
import type { Pending } from "@/lib/chat/reducer";
import { usePeople, usePerson } from "@/lib/people";
import { clock, full } from "@/lib/time";
import type { Message } from "@/lib/types";
import { list } from "./bits";
import { Photo } from "./photo";
import { Text } from "./text";

export type Actions = {
  reply: (m: Message) => void; edit: (m: Message) => void; remove: (m: Message) => void; copy: (m: Message) => void; report: (m: Message) => void;
  /** Without an emoji the full picker opens. */
  react: (m: Message, emoji: string | null, on: boolean) => void; pin: (m: Message, on: boolean) => void; view: (m: Message) => void;
  jump: (id: number) => void; retry: (nonce: string) => void; discard: (nonce: string) => void;
};
type Props = {
  m: Message; mine: boolean; first: boolean; last: boolean; group: boolean; fresh: boolean; silent: boolean; pending?: Pending;
  /** The quoted message; null when it is gone, undefined while it loads. */
  original?: Message | null; actions: Actions;
  /** Who can be mentioned here, by username. */
  people: ReadonlyMap<string, string>; canPin: boolean; seen?: string[];
};

// Only one row shows its tools at a time, so nothing stays behind when focus or the pointer jumps.
let hide: (() => void) | null = null;

export const Bubble = memo(function Bubble({ m, mine, first, last, group, fresh, silent, pending, original, actions, people, canPin, seen }: Props) {
  const [active, setActive] = useState(false);
  const [sheet, setSheet] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  const press = useRef<{ x: number; y: number; id: number; timer: ReturnType<typeof setTimeout>; swiping: boolean } | null>(null);
  const held = useRef(false);
  const x = useMotionValue(0);
  const hint = useTransform(x, [0, 56], [0, 1]);
  const { me } = useApp();
  const deleted = !!m.deleted_at;
  const usable = !deleted && !pending;
  const canReply = usable && !silent;

  const off = useRef(() => setActive(false)).current;
  const show = () => {
    if (!usable) return;
    if (hide !== off) hide?.();
    hide = off;
    setActive(true);
  };
  const leave = () => { if (!row.current?.contains(document.activeElement)) off(); };
  const blur = (e: FocusEvent) => { if (!row.current?.contains(e.relatedTarget as Node | null) && !row.current?.matches(":hover")) off(); };

  // touch: hold for the menu, pull to the right to reply
  const down = (e: PointerEvent) => {
    if (!row.current?.contains(e.target as Node)) return; // events from the sheet bubble here too
    held.current = false;
    if (e.pointerType === "mouse" || !usable || !e.isPrimary || e.clientX < 28) return; // the edge belongs to the browser's back gesture
    press.current = { x: e.clientX, y: e.clientY, id: e.pointerId, swiping: false, timer: setTimeout(() => {
      if (!press.current || press.current.swiping) return;
      press.current = null;
      held.current = true;
      navigator.vibrate?.(8);
      setSheet(true);
    }, 430) };
  };
  const move = (e: PointerEvent) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x, dy = Math.abs(e.clientY - p.y);
    if (Math.abs(dx) > 8 || dy > 8) clearTimeout(p.timer);
    if (!p.swiping) {
      if (!canReply || dx < 12 || dx < dy * 1.6) return;
      p.swiping = true;
      row.current?.setPointerCapture(p.id);
    }
    x.set(Math.max(0, Math.min(72, (dx - 12) * 0.7)));
  };
  const up = (e: PointerEvent) => {
    const p = press.current;
    if (!p) return;
    clearTimeout(p.timer);
    press.current = null;
    if (p.swiping && x.get() > 44 && e.type === "pointerup") actions.reply(m);
    if (x.get()) settle();
  };
  const settle = () => {
    const from = x.get(), at = performance.now();
    const step = (now: number) => { const k = Math.min(1, (now - at) / 220); x.set(from * (1 - k) ** 3); if (k < 1 && !press.current) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };

  const picture = !deleted && (!!m.image_path || !!pending?.photo);
  const large = !deleted && !picture && !m.reply_to_id && onlyEmoji(m.body);
  const reacting = (e: string | null) => { if (e) used(e); actions.react(m, e, !(e && m.reactions.some((r) => r.e === e && r.u.includes(me.id)))); };
  const items = (
    <>
      {m.body && <MenuItem icon={<Copy />} onSelect={() => actions.copy(m)}>Copy text</MenuItem>}
      {canPin && !silent && <MenuItem icon={m.pinned_at ? <PinOff /> : <Pin />} onSelect={() => actions.pin(m, !m.pinned_at)}>{m.pinned_at ? "Unpin" : "Pin"}</MenuItem>}
      {mine && !silent && <MenuItem icon={<Pencil />} onSelect={() => actions.edit(m)}>Edit</MenuItem>}
      {mine ? <MenuItem bad icon={<Trash2 />} onSelect={() => actions.remove(m)}>Delete</MenuItem>
        : m.sender_id && <MenuItem bad icon={<Flag />} onSelect={() => actions.report(m)}>Report</MenuItem>}
    </>
  );
  return (
    <li ref={row} data-mid={m.id} tabIndex={-1} onPointerEnter={(e) => { if (e.pointerType === "mouse") show(); }} onPointerLeave={leave} onFocus={show} onBlur={blur}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onClickCapture={(e) => { if (held.current && row.current?.contains(e.target as Node)) { held.current = false; e.preventDefault(); e.stopPropagation(); } }}
      onContextMenu={(e) => { if (matchMedia("(pointer: coarse)").matches && !(e.target as Element).closest("a")) e.preventDefault(); }}
      className={cx("group/row relative flex w-full touch-pan-y items-end gap-3 px-3 outline-none pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none] sm:px-5",
        mine ? "justify-end" : "justify-start", first ? "pt-4" : "pt-1.5", !active && "drum", active && "z-10")}>
      {canReply && <motion.span aria-hidden style={{ opacity: hint, scale: hint }} className="pointer-events-none absolute left-3 top-1/2 text-accent pointer-fine:hidden"><CornerUpLeft className="size-5" /></motion.span>}
      {!mine && group && <span className="w-8 shrink-0 self-end pb-6">{last && <Sender id={m.sender_id} />}</span>}
      <motion.div style={{ x }} className={cx("grid min-w-0 grid-cols-[minmax(0,auto)] max-w-[82%] sm:max-w-[min(74%,34rem)]", mine ? "justify-items-end" : "justify-items-start")}>
        {first && !mine && group && <Name id={m.sender_id} />}
        <motion.div initial={fresh ? { opacity: 0, scale: 0.7, y: 34, z: -220, rotateX: -50, filter: "blur(10px)" } : false} animate={{ opacity: pending?.status === "failed" ? 0.6 : 1, scale: 1, y: 0, z: 0, rotateX: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
          transition={{ duration: 0.55, ease: flow }} style={{ transformPerspective: 800, transformOrigin: mine ? "100% 100%" : "0% 100%" }} className="relative max-w-full">
          <div data-bubble title={`${full(m.created_at)}${m.edited_at ? `, edited ${full(m.edited_at)}` : ""}`}
            className={cx("max-w-full transition-shadow duration-700 ease-flow [overflow-wrap:anywhere] group-focus-visible/row:outline-2 group-focus-visible/row:outline-offset-2 group-focus-visible/row:outline-accent",
              "in-data-lit:shadow-[0_0_0_3px_rgb(var(--glow)/0.35),0_0_60px_4px_rgb(var(--glow)/0.75)]",
              large ? "rounded-3xl px-1 text-[3.25rem] leading-[1.15]" : "rounded-[1.6rem] px-4.5 py-2.5",
              large ? "" : deleted ? "well bg-veil text-faint" : mine ? "lit glow" : "solid bg-veil",
              mine ? [!first && "rounded-tr-lg", !last && "rounded-br-lg"].filter(Boolean).join(" ") : [!first && "rounded-tl-lg", !last && "rounded-bl-lg"].filter(Boolean).join(" "))}>
            {m.reply_to_id && !deleted && <Quote mine={mine} original={original} onJump={() => actions.jump(m.reply_to_id!)} />}
            {picture && <Photo m={m} local={pending?.photo} onOpen={pending ? undefined : () => actions.view(m)} className={cx("-mx-2.5 max-w-[calc(100%+1.25rem)]! rounded-[1.15rem]", m.body ? "mb-2" : "-mb-0.5", !m.reply_to_id && "-mt-0.5")} />}
            {deleted ? "Message deleted" : m.body && <p className="whitespace-pre-wrap"><Text body={m.body} people={people} /></p>}
            {m.edited_at && !deleted && <span className={cx("mt-0.5 block text-xs", mine ? "text-on-fill/80" : "text-faint")}>edited</span>}
          </div>
          {active && usable && (
            <div className={cx("absolute top-1/2 flex -translate-y-1/2 items-center px-1.5 pointer-coarse:hidden", mine ? "right-full flex-row-reverse" : "left-full")}>
              {canReply && <IconButton label="Reply" className="hidden! size-9! @xl:grid!" onClick={() => actions.reply(m)}><CornerUpLeft /></IconButton>}
              {canReply && <div className="hidden @xl:block"><Menu align={mine ? "end" : "start"} trigger={(p) => <IconButton label="React" className="size-9!" {...p}><SmilePlus /></IconButton>}><Quick onPick={reacting} /></Menu></div>}
              <Menu align={mine ? "start" : "end"} trigger={(p) => <IconButton label="More actions" className="size-9!" {...p}><Ellipsis /></IconButton>}>
                {canReply && <div className="@xl:hidden"><Quick onPick={reacting} /><MenuItem icon={<CornerUpLeft />} onSelect={() => actions.reply(m)}>Reply</MenuItem></div>}
                {items}
              </Menu>
            </div>
          )}
        </motion.div>
        {!!m.reactions.length && !deleted && <Reactions m={m} me={me.id} mine={mine} silent={silent} onToggle={(e, on) => actions.react(m, e, on)} />}
        {pending?.status === "failed" ? (
          <div role="alert" className="flex flex-wrap items-center justify-end gap-x-1 pt-1 text-sm">
            <span className="px-1 text-bad">Not sent. {pending.error}</span>
            <button type="button" onClick={() => actions.retry(pending.message.nonce)} className="min-h-9 rounded-full px-3 font-medium text-accent hover:bg-press">Retry</button>
            <button type="button" onClick={() => actions.discard(pending.message.nonce)} className="min-h-9 rounded-full px-3 text-soft hover:bg-press">Discard</button>
          </div>
        ) : (last || !!m.pinned_at || !!seen) && <span className="flex items-center gap-1.5 px-3 pt-0.5 text-xs text-faint">{!!m.pinned_at && !deleted && <><Pin aria-hidden className="size-3" /><span className="sr-only">Pinned</span></>}{pending ? pending.photo ? "Sending photo" : "Sending" : <time dateTime={m.created_at}>{clock(m.created_at)}</time>}{seen && <Seen who={seen} group={group} />}</span>}
      </motion.div>
      {usable && (
        <Dialog open={sheet} onClose={() => setSheet(false)} title="Message">
          <p className="mb-3 line-clamp-3 px-4 text-soft [overflow-wrap:anywhere]">{m.body || "Photo"}</p>
          {canReply && <div className="mb-2 flex justify-center" onClickCapture={() => setTimeout(() => setSheet(false))}><Quick onPick={(e) => setTimeout(() => reacting(e), 60)} /></div>}
          {/* closes first so focus is free for what the choice opens */}
          <div role="menu" aria-label="Actions" onClickCapture={() => setTimeout(() => setSheet(false))}>
            {canReply && <MenuItem icon={<CornerUpLeft />} onSelect={() => setTimeout(() => actions.reply(m), 60)}>Reply</MenuItem>}
            {items}
          </div>
        </Dialog>
      )}
    </li>
  );
});

function Sender({ id }: { id: string | null }) {
  const p = usePerson(id);
  return <ProfileButton id={id} name={p?.display_name} className="block"><Avatar of={p} size={32} className="block!" /></ProfileButton>;
}
function Name({ id }: { id: string | null }) {
  const p = usePerson(id);
  return <span className="flex items-center gap-2 px-4 pb-1 text-sm font-medium text-soft"><ProfileButton id={id} className="hover:scale-100! hover:text-ink hover:underline">{p?.display_name ?? (id ? "…" : "Former member")}</ProfileButton><BadgeOf id={id} /></span>;
}
function Quote({ original, mine, onJump }: { original?: Message | null; mine: boolean; onJump: () => void }) {
  const { me } = useApp();
  const p = usePerson(original?.sender_id);
  const name = original?.sender_id === me.id ? "You" : original?.sender_id ? p?.display_name ?? "…" : "Former member";
  return (
    <button type="button" disabled={!original} onClick={onJump} title={original ? "Go to the original message" : undefined}
      className={cx("-mx-2.5 -mt-0.5 mb-1.5 block max-w-[calc(100%+1.25rem)] rounded-[1.1rem] px-3.5 py-1.5 text-left text-sm transition-[background-color]", mine ? "bg-on-fill/12 enabled:hover:bg-on-fill/20" : "bg-press enabled:hover:bg-line")}>
      {original ? <><span className="block font-medium">{name}</span><span className="line-clamp-2">{original.deleted_at ? "Message deleted" : oneLine(original, 300)}</span></> : original === null ? "Original message isn't available" : <span className="animate-pulse">Loading the original</span>}
    </button>
  );
}
/** The six at hand, and a way to all others. */
function Quick({ onPick }: { onPick: (e: string | null) => void }) {
  const close = useMenuClose();
  const look = "grid size-10 place-items-center rounded-full text-2xl transition-[background-color,scale] duration-200 ease-flow hover:scale-120 hover:bg-press focus:bg-press focus:outline-none";
  return (
    <div className="flex">
      {QUICK.map((e) => <button key={e} type="button" role="menuitem" tabIndex={-1} aria-label={`React with ${e}`} onClick={() => { close(); onPick(e); }} className={look}>{e}</button>)}
      <button type="button" role="menuitem" tabIndex={-1} aria-label="More emoji" title="More emoji" onClick={() => { close(); onPick(null); }} className={cx(look, "text-soft")}><Plus aria-hidden className="size-5" /></button>
    </div>
  );
}
function Reactions({ m, me, mine, silent, onToggle }: { m: Message; me: string; mine: boolean; silent: boolean; onToggle: (e: string, on: boolean) => void }) {
  const who = usePeople(m.reactions.flatMap((r) => r.u));
  const names = (ids: string[]) => list([...(ids.includes(me) ? ["You"] : []), ...ids.filter((id) => id !== me).map((id) => who(id)?.display_name ?? "Someone")]);
  return (
    <ul aria-label="Reactions" className={cx("relative z-1 -mt-1.5 flex flex-wrap gap-1 px-2", mine && "justify-end")}>
      {m.reactions.map((r) => {
        const on = r.u.includes(me);
        return (
          <motion.li key={r.e} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={springy}>
            <button type="button" aria-pressed={on} disabled={silent && !on} title={names(r.u)} aria-label={`${r.e} from ${names(r.u)}`} onClick={() => onToggle(r.e, !on)}
              className={cx("solid flex h-7.5 items-center gap-1.5 rounded-full bg-raised px-2.5 text-sm transition-[scale,box-shadow] duration-200 enabled:hover:scale-108 enabled:active:scale-95", on && "ring-2 ring-accent")}>
              <span className="text-base leading-none">{r.e}</span>{r.u.length > 1 && <span className="tabular-nums">{r.u.length}</span>}
            </button>
          </motion.li>
        );
      })}
    </ul>
  );
}
function Seen({ who, group }: { who: string[]; group: boolean }) {
  const person = usePeople(who);
  if (!group) return <span>Seen</span>;
  const names = who.map((id) => person(id)?.display_name.split(" ")[0] ?? "Someone");
  return <span title={list(names)}>Seen by {names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} others` : list(names)}</span>;
}
