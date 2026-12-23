"use client";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { Ban, Flag, MessageCircle, Palette, X } from "lucide-react";
import { BadgeOf } from "@/components/avatar";
import { ReportDialog, type ReportTarget } from "@/components/chat/report";
import { GroupFace, useSilence } from "@/components/chat/bits";
import { Button, Confirm, cx, Dots, flow, IconButton } from "@/components/ui";
import { usePlace, useTint, world } from "@/components/world/world";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import { BLOCK, useBlocks } from "@/lib/blocks";
import { go, pathOf } from "@/lib/chat/nav";
import { conversationsNow } from "@/lib/chat/store";
import { tintOf } from "@/lib/decor";
import { forget, usePerson } from "@/lib/people";
import { useLive } from "@/lib/realtime";
import type { Conversation, Profile } from "@/lib/types";
import { Figure } from "@/components/figures/figure";
import { figureOf } from "@/lib/figures";
import { toneOf } from "@/lib/tone";
import { Effect } from "./effect";
import { Portrait } from "./portrait";

const Context = createContext<(id: string) => void>(() => {});
/** Opens someone's profile over whatever is on screen. */
export const useProfile = () => useContext(Context);

/** Someone's picture or name as the way to their profile. */
export function ProfileButton({ id, name, className, onOpen, children }: { id: string | null | undefined; name?: string; /** Closes whatever would cover the profile. */ onOpen?: () => void; className?: string; children: ReactNode }) {
  const open = useProfile();
  if (!id) return children;
  return <button type="button" aria-haspopup="dialog" aria-label={name ? `${name}, profile` : "Open profile"} onClick={(e) => { e.stopPropagation(); onOpen?.(); open(id); }} className={cx("rounded-full", className)}>{children}</button>;
}

/** Their figure on their colour. Drag it round, or use the arrow keys. */
function Turning({ p }: { p: Profile }) {
  const [turn, setTurn] = useState(0.3), from = useRef<{ x: number; turn: number } | null>(null);
  return (
    <div role="slider" tabIndex={0} aria-label={`${p.display_name}'s figure, turned`} aria-valuemin={-180} aria-valuemax={180} aria-valuenow={Math.round((((turn / Math.PI) * 180 + 180) % 360 + 360) % 360 - 180)} style={toneOf(p.aura)} className="toned relative h-64 overflow-hidden cursor-grab touch-pan-y select-none outline-offset-[-6px] focus-visible:outline-white active:cursor-grabbing md:h-auto md:min-h-[34rem]"
      onPointerDown={(e) => { from.current = { x: e.clientX, turn }; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { if (from.current) setTurn(from.current.turn + (e.clientX - from.current.x) / 90); }} onPointerUp={() => { from.current = null; }} onPointerCancel={() => { from.current = null; }}
      onKeyDown={(e) => { const by = { ArrowLeft: -0.4, ArrowRight: 0.4 }[e.key]; if (by) { e.preventDefault(); setTurn((t) => t + by); } }}>
      <span aria-hidden className="blob absolute inset-x-[7%] bottom-[-8%] top-[24%] [--blob:color-mix(in_oklab,var(--edge)_34%,var(--tone))]" />
      <Figure figure={figureOf(p)} aura={p.aura} doing="show" turn={turn} watch={false} mood={{ k: "wave", at: p.id }} className="absolute inset-x-0 bottom-2 h-[94%] w-full" />
    </div>
  );
}

/** While a profile is open the page steps back and shows the place its owner chose. */
export function ProfileStage({ children }: { children: ReactNode }) {
  const [id, setId] = useState<string | null>(null);
  const path = usePathname();
  const opener = useRef<HTMLElement | null>(null);
  const open = useCallback((who: string) => { opener.current = document.activeElement as HTMLElement | null; setId(who); }, []);
  const close = useCallback(() => { setId(null); setTimeout(() => opener.current?.isConnected && opener.current.focus({ preventScroll: true })); }, []);
  useEffect(() => setId(null), [path]);
  const { aura } = useApp().me;
  useEffect(() => world.tint(aura), [aura]);
  return (
    <Context value={open}>
        {/* only opacity: a transform would move everything inside that is fixed to the window */}
        <motion.div inert={!!id} initial={false} animate={{ opacity: id ? 0 : 1 }} transition={{ duration: id ? 0.25 : 0.5, delay: id ? 0 : 0.15, ease: flow }}>{children}</motion.div>
        {id && <Open key={id} id={id} onClose={close} />}
    </Context>
  );
}

function Open({ id, onClose }: { id: string; onClose: () => void }) {
  const { me, can, calm, fail } = useApp();
  const { online } = useLive();
  const p = usePerson(id), router = useRouter(), silent = useSilence();
  const title = useId(), root = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [groups, setGroups] = useState<Conversation[]>([]);
  const blocks = useBlocks(), blocked = blocks.has(id);
  useEffect(() => {
    if (id === me.id) return;
    let live = true;
    conversationsNow(me.id).then((all) => { if (live) setGroups(all.filter((c) => c.kind === "group" && c.member_ids.includes(id))); }).catch(() => {});
    return () => { live = false; };
  }, [id, me.id]);
  const d = p?.decor, own = id === me.id, colours = tintOf(p);
  useTint(p?.aura ?? me.aura);
  usePlace(d?.scene ?? "tree", d?.sky ?? null);
  useEffect(() => { if (id !== me.id) forget(id); root.current?.focus(); const t = setTimeout(() => world.meteor(3), 700); return () => clearTimeout(t); }, [id, me.id]);

  const latest = useRef({ onClose, covered: false });
  latest.current = { onClose, covered: !!report || blocking };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (latest.current.covered) return;
      if (e.key === "Escape") { e.stopPropagation(); latest.current.onClose(); }
      if (e.key !== "Tab") return;
      const all = [...root.current!.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], [tabindex='0']")], first = all[0], end = all.at(-1), on = document.activeElement;
      if (e.shiftKey ? on === first || on === root.current : on === end) { e.preventDefault(); (e.shiftKey ? end : first)?.focus(); }
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, []);

  const visit = (path: string) => {
    onClose();
    if (location.pathname === "/" || location.pathname.startsWith("/c/")) go(path); else router.push(path);
  };
  async function message() {
    setBusy(true);
    try { visit(pathOf(await api.startDirect(id))); } catch (e) { fail(e); setBusy(false); }
  }
  return (
    <div ref={root} role="dialog" aria-modal="true" aria-labelledby={title} tabIndex={-1} className="fixed inset-0 z-40 overflow-y-auto overscroll-contain outline-none">
      <div className="grid min-h-full place-items-center p-6 md:p-12" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div data-sheet="" className="lifted relative w-full max-w-[26rem] overflow-hidden rounded-[1.75rem] bg-raised md:grid md:max-w-[50rem] md:grid-cols-[21rem_minmax(0,1fr)]">
          {p && <Turning p={p} />}
          {p && d?.effect && <Effect kind={d.effect} {...colours} calm={calm} />}
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }} className="relative px-6 pb-7 pt-10 sm:px-10">
            <IconButton label="Close profile" className="absolute! right-3 top-3 z-20" onClick={onClose}><X /></IconButton>
            {!p ? <p id={title} className="grid min-h-80 place-items-center text-soft"><Dots label="Loading profile" /></p> : (
              <Portrait of={p} online={online.has(id)} badge={<BadgeOf id={id} />} joined={p.created_at} heading="h2" id={title}>
                {groups.length > 0 && (
                  <section aria-label="Groups you share" className="mt-5 grid w-full max-w-xs gap-1.5">
                    <h3 className="text-sm text-faint">{groups.length === 1 ? "A group you share" : `${groups.length} groups you share`}</h3>
                    <ul className="flex flex-wrap justify-center gap-1.5">{groups.slice(0, 6).map((c) => (
                      <li key={c.id} className="max-w-full"><button type="button" onClick={() => visit(pathOf(c.id))} className="flex min-h-10 max-w-full items-center gap-2 rounded-lg bg-veil pl-2 pr-3.5 text-sm transition-colors hover:bg-press"><GroupFace c={c} size={26} /><span className="truncate">{c.name}</span></button></li>
                    ))}</ul>
                  </section>
                )}
                <div className="mt-6 grid w-full max-w-xs gap-2">
                  {own ? can("profile.edit") && <Button className="w-full" onClick={() => router.push("/settings")}><Palette aria-hidden className="size-5" />Customise your profile</Button>
                    : <Button className="w-full" busy={busy} disabled={!!silent || blocked} onClick={() => void message()}><MessageCircle aria-hidden className="size-5" />Message</Button>}
                  {!own && (blocked || silent) && <p className="text-sm text-soft">{blocked ? "You blocked this person." : silent}</p>}
                  {!own && <div className="flex justify-center gap-1">
                    <Button look="bare" size="sm" onClick={() => setReport({ user: id, name: p.display_name })}><Flag aria-hidden className="size-4" />Report</Button>
                    <Button look="bare" size="sm" onClick={() => (blocked ? void blocks.set(id, p.display_name, false) : setBlocking(true))}><Ban aria-hidden className="size-4" />{blocked ? "Unblock" : "Block"}</Button>
                  </div>}
                </div>
              </Portrait>
            )}
          </motion.div>
        </div>
      </div>
      <ReportDialog target={report} onClose={() => setReport(null)} />
      <Confirm open={blocking} onClose={() => setBlocking(false)} title={`Block ${p?.display_name ?? "this person"}?`} action="Block" body={BLOCK} onConfirm={async () => { await blocks.set(id, p?.display_name ?? "them", true); setBlocking(false); }} />
    </div>
  );
}
