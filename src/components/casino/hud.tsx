"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, ChevronsDown, ChevronsRight, Eye, Sparkles } from "lucide-react";
import { cx } from "@/components/ui";
import { useMedia } from "@/lib/chat/media";
import { WEAPONS, type WeaponKey } from "./arms";
import { useFloor, useGame } from "./game";

// ───── the weapons, drawn
const SHAPES: Record<WeaponKey, ReactNode> = {
  fists: <><path d="M10 20c0-5 3-7 7-7h12c5 0 8 3 8 8v6c0 6-4 10-10 10h-6c-7 0-11-4-11-10Z" /><path d="M17 13v9m7-9v9m7-8v8M10 24h12c3 0 3 5 0 5h-6" fill="none" stroke="var(--cut)" strokeWidth="2.6" strokeLinecap="round" /><path d="m39 6 1.6 4 4 1.6-4 1.6L39 17l-1.6-3.8-4-1.6 4-1.6Z" /></>,
  katana: <><path d="M43 4C38 16 27 28 16 35l-3-3C22 24 34 14 43 4Z" /><path d="m9 30 9 9" stroke="currentColor" strokeWidth="4" strokeLinecap="round" /><path d="M12 36 5 43" stroke="currentColor" strokeWidth="5" strokeLinecap="round" /></>,
  hammer: <><path d="m24 5 19 19-9 9-19-19Z" /><path d="m22 26-15 16" stroke="currentColor" strokeWidth="5" strokeLinecap="round" /><path d="m21 8-9 9m28 10-9 9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></>,
  scythe: <><path d="M12 9C24 1 40 6 44 22c-7-8-18-9-28-5Z" /><path d="M13 7 30 44" stroke="currentColor" strokeWidth="4" strokeLinecap="round" /><path d="m21 27 6-3" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" /></>,
};
export const Arm = ({ of, className }: { of: WeaponKey; className?: string }) => <svg viewBox="0 0 48 48" aria-hidden fill="currentColor" className={cx("size-8 shrink-0", className)}>{SHAPES[of]}</svg>;

/** Life, power and the weapon in hand. */
export function Fighter() {
  const g = useGame(), f = useFloor((s) => s.fight), outs = useFloor((s) => s.outs), touch = useMedia("(pointer: coarse)"), full = f.power >= 1, low = f.hp <= 0.3;
  if (f.peace) return null;
  return (
    <section aria-label="Play fights" className={cx("fighter pointer-events-auto grid gap-2", low && "fighter-low")}>
      <div className="flex items-end gap-3">
        <button type="button" onClick={() => g.nextArm()} aria-label={`${WEAPONS[f.arms].name}. Take the next weapon`} title="Next weapon" className="slot size-17 shrink-0">
          <motion.span key={f.arms} initial={{ rotate: -50, scale: 0.4 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: "spring", stiffness: 420, damping: 18 }} className="grid place-items-center"><Arm of={f.arms} className="size-10" /></motion.span>{!touch && <kbd className="hint absolute -right-1.5 -top-1.5">Q</kbd>}
        </button>
        <div className="grid w-52 gap-1.5 max-md:w-32">
          <p className="flex items-baseline justify-between gap-2 leading-none"><span className="title text-base max-md:text-sm">{WEAPONS[f.arms].name}</span>{!!outs && <span className="text-sm font-semibold tabular-nums text-soft max-md:hidden">{outs} out</span>}</p>
          <div role="meter" aria-label="Life" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(f.hp * 100)} className="bar h-4"><i className="bar-ghost" style={{ transform: `scaleX(${f.hp})` }} /><i className="bar-life" style={{ transform: `scaleX(${f.hp})` }} /></div>
          <div role="meter" aria-label="Power" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(f.power * 100)} className={cx("bar h-2", full && "bar-full")}><i className="bar-power" style={{ transform: `scaleX(${f.power})` }} /></div>
        </div>
      </div>
      {!touch && <AnimatePresence>{full && <motion.p initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="flex items-center gap-2 font-semibold text-[var(--ice)] [text-shadow:0_1px_6px_#000]"><kbd className="hint">R</kbd>{WEAPONS[f.arms].great} is ready</motion.p>}</AnimatePresence>}
    </section>
  );
}

/** How many blows met in a row. */
export function Row() {
  const row = useFloor((s) => s.row), busy = useFloor((s) => s.fight.busy), [shown, show] = useState(row), last = useRef(row.key);
  useEffect(() => { if (last.current !== row.key) { last.current = row.key; show(row); } }, [row]);
  return (
    <div aria-hidden className="pointer-events-none absolute right-[7vw] top-[34%] z-[12] max-md:right-5 max-md:top-[24%]">
      <AnimatePresence>{shown.n > 1 && !busy && <motion.div key="row" exit={{ opacity: 0, x: 60 }} className="grid justify-items-end"><motion.p key={shown.key} initial={{ scale: 2.1, rotate: -9 }} animate={{ scale: 1, rotate: -5 }} transition={{ type: "spring", stiffness: 620, damping: 20 }} className="count text-7xl max-md:text-5xl">{shown.n}</motion.p><p className="title -mt-1 -rotate-5 text-xl text-[var(--gold)]">hits</p></motion.div>}</AnimatePresence>
    </div>
  );
}

/** Where one looks, through the own eyes. The arc round it fills up again after a dash. */
export function Aim() {
  const g = useGame(), arc = useRef<SVGCircleElement>(null);
  useEffect(() => { let on = 0; const tick = () => { const r = g.scene.rest(), el = arc.current; if (el) { el.style.strokeDasharray = `${1 - r} 1`; el.style.opacity = r > 0 ? "0.9" : "0"; } on = requestAnimationFrame(tick); }; tick(); return () => cancelAnimationFrame(on); }, [g]);
  return <svg aria-hidden viewBox="-20 -20 40 40" className="pointer-events-none absolute left-1/2 top-1/2 z-[9] size-10 -translate-1/2 fill-none stroke-white [filter:drop-shadow(0_0_2px_rgb(20_0_50/0.9))]"><circle r="1.7" className="fill-white stroke-none" /><circle ref={arc} r="11" pathLength="1" strokeWidth="2" strokeLinecap="round" className="-rotate-90 transition-opacity duration-150" /></svg>;
}

/** For thumbs. */
export function Thumbs() {
  const g = useGame(), f = useFloor((s) => s.fight), first = useFloor((s) => s.first), full = f.power >= 1;
  const B = ({ label, act, end, on, className, children }: { label: string; act: () => void; end?: () => void; on?: boolean; className?: string; children: ReactNode }) => <button type="button" aria-label={label} aria-pressed={on} onPointerDown={(e) => { e.preventDefault(); act(); }} onPointerUp={end} onPointerCancel={end} onPointerLeave={end} onClick={(e) => { if (!e.detail) act(); }} className={cx("thumb absolute", className)}>{children}</button>;
  return (
    <div className="absolute bottom-[max(6.5rem,calc(env(safe-area-inset-bottom)+5.5rem))] right-4 z-10 size-44">
      {!f.peace && <><B label="Strike" act={() => g.strike()} className="thumb-hot bottom-0 right-0 size-21"><Arm of={f.arms} className="size-11" /></B>
        <B label={full ? WEAPONS[f.arms].great : "Great move, not ready"} act={() => g.great()} className={cx("left-7 top-5 size-15", full ? "thumb-full" : "opacity-60")}><Sparkles aria-hidden className="size-7" /></B></>}
      <B label="Dash" act={() => g.scene.dodge()} className="bottom-1 left-2 size-15"><ChevronsRight aria-hidden className="size-7" /></B>
      <B label="Slide" act={() => g.scene.crouch(true)} end={() => g.scene.crouch(false)} className="-left-14 bottom-1 size-13"><ChevronsDown aria-hidden className="size-6" /></B>
      <B label="First person" on={first} act={() => g.view(!first)} className={cx("-left-9 top-6 size-13", first && "thumb-full")}><Eye aria-hidden className="size-6" /></B>
      <B label="Jump" act={() => g.scene.jump()} end={() => g.scene.jump(false)} className={cx("size-15", f.peace ? "bottom-0 right-0" : "right-1 top-1")}><ArrowUp aria-hidden className="size-7" /></B>
    </div>
  );
}
