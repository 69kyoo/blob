"use client";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { Flag, MessageCircle, Palette, X } from "lucide-react";
import { BadgeOf } from "@/components/avatar";
import { ReportDialog, type ReportTarget } from "@/components/chat/report";
import { useSilence } from "@/components/chat/bits";
import { Button, cx, Dots, flow, IconButton } from "@/components/ui";
import { usePlace, world } from "@/components/world/world";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import { go, pathOf } from "@/lib/chat/nav";
import { tintOf } from "@/lib/decor";
import { forget, usePerson } from "@/lib/people";
import { useLive } from "@/lib/realtime";
import { Cell, Front, useWear } from "../blob/vessel";
import { Effect } from "./effect";
import { Portrait } from "./portrait";

const Context = createContext<(id: string) => void>(() => {});
/** Opens someone's profile over whatever is on screen. */
export const useProfile = () => useContext(Context);

/** Someone's picture or name as the way to their profile. */
export function ProfileButton({ id, name, className, onOpen, children }: { id: string | null | undefined; name?: string; /** Closes whatever would cover the profile. */ onOpen?: () => void; className?: string; children: ReactNode }) {
  const open = useProfile();
  if (!id) return children;
  return <button type="button" aria-haspopup="dialog" aria-label={name ? `${name}, profile` : "Open profile"} onClick={(e) => { e.stopPropagation(); onOpen?.(); open(id); }} className={cx("rounded-full transition-[scale] duration-300 ease-flow hover:scale-105 active:scale-95", className)}>{children}</button>;
}

/** While a profile is open the page steps back and its chambers flow together into one. */
export function ProfileStage({ children }: { children: ReactNode }) {
  const [id, setId] = useState<string | null>(null);
  const path = usePathname();
  const opener = useRef<HTMLElement | null>(null);
  const open = useCallback((who: string) => { opener.current = document.activeElement as HTMLElement | null; setId(who); }, []);
  const close = useCallback(() => { setId(null); setTimeout(() => opener.current?.isConnected && opener.current.focus({ preventScroll: true })); }, []);
  useEffect(() => setId(null), [path]);
  const front = id ? "profile" : "page";
  return (
    <Context value={open}>
      <Front value={front}>
        {/* only opacity: a transform would move everything inside that is fixed to the window */}
        <motion.div inert={!!id} initial={false} animate={{ opacity: id ? 0 : 1 }} transition={{ duration: id ? 0.25 : 0.5, delay: id ? 0 : 0.15, ease: flow }}>{children}</motion.div>
        {id && <Open key={id} id={id} onClose={close} />}
      </Front>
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
  const d = p?.decor, own = id === me.id, colours = tintOf(p);
  useWear(p?.aura ?? me.aura, p?.aura_form ?? me.aura_form);
  usePlace(d?.scene ?? "tree", d?.sky ?? null);
  useEffect(() => { if (id !== me.id) forget(id); root.current?.focus(); const t = setTimeout(() => world.meteor(3), 700); return () => clearTimeout(t); }, [id, me.id]);

  const latest = useRef({ onClose, report });
  latest.current = { onClose, report };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (latest.current.report) return;
      if (e.key === "Escape") { e.stopPropagation(); latest.current.onClose(); }
      if (e.key !== "Tab") return;
      const all = [...root.current!.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]")], first = all[0], end = all.at(-1), on = document.activeElement;
      if (e.shiftKey ? on === first || on === root.current : on === end) { e.preventDefault(); (e.shiftKey ? end : first)?.focus(); }
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, []);

  async function message() {
    setBusy(true);
    try {
      const path = pathOf(await api.startDirect(id));
      onClose();
      if (location.pathname === "/" || location.pathname.startsWith("/c/")) go(path); else router.push(path);
    } catch (e) { fail(e); setBusy(false); }
  }
  return (
    <div ref={root} role="dialog" aria-modal="true" aria-labelledby={title} tabIndex={-1} className="fixed inset-0 z-40 overflow-y-auto overscroll-contain outline-none">
      <div className="grid min-h-full place-items-center p-6 md:p-12" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <Cell name="main" layer="profile" className="w-full max-w-[28rem]">
          {p && d?.effect && <Effect kind={d.effect} {...colours} calm={calm} />}
          <motion.div initial={{ opacity: 0, scale: 0.86 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.55, delay: 0.16, ease: flow }} className="relative px-6 pb-7 pt-10 sm:px-10">
            <IconButton label="Close profile" className="absolute! right-3 top-3 z-20" onClick={onClose}><X /></IconButton>
            {!p ? <p id={title} className="grid min-h-80 place-items-center text-soft"><Dots label="Loading profile" /></p> : (
              <Portrait of={p} online={online.has(id)} badge={<BadgeOf id={id} />} joined={p.created_at} heading="h2" id={title}>
                <div className="mt-6 grid w-full max-w-xs gap-2">
                  {own ? can("profile.edit") && <Button className="w-full" onClick={() => router.push("/settings")}><Palette aria-hidden className="size-5" />Customise your profile</Button>
                    : <Button className="w-full" busy={busy} disabled={!!silent} onClick={() => void message()}><MessageCircle aria-hidden className="size-5" />Message</Button>}
                  {!own && silent && <p className="text-sm text-soft">{silent}</p>}
                  {!own && <Button look="bare" size="sm" onClick={() => setReport({ user: id, name: p.display_name })}><Flag aria-hidden className="size-4" />Report</Button>}
                </div>
              </Portrait>
            )}
          </motion.div>
        </Cell>
      </div>
      <ReportDialog target={report} onClose={() => setReport(null)} />
    </div>
  );
}
