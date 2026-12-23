"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { animate } from "motion/react";
import { cx } from "@/components/ui";
import { useApp } from "@/lib/app";
import { SYMBOLS } from "@/lib/casino/rules";
import { THING_NAMES } from "@/lib/casino/things";
import type { Item } from "@/lib/casino/types";
import { symbol } from "./art";

export const n = (x: number) => x.toLocaleString("en");
/** One coin, drawn. */
export const Coin = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden className={cx("inline-block size-[1.1em] shrink-0 align-[-0.18em]", className)}>
    <circle cx="12" cy="12" r="11" fill="#c97a12" /><circle cx="12" cy="11.2" r="10.4" fill="#ffc94d" /><circle cx="12" cy="11.4" r="7.6" fill="#f0a52a" /><path d="M8.6 12.9c0-3.4 1.7-5.6 3.5-5.6s3.4 2.1 3.4 5.2c0 1.9-1.4 3-3.4 3s-3.5-.9-3.5-2.6Z" fill="#fff1c2" />
  </svg>
);
export const Coins = ({ children, className }: { children: number; className?: string }) => <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums", className)}><Coin />{n(children)}<span className="sr-only"> coins</span></span>;

/** A number that counts to its new value. */
export function Counting({ to }: { to: number }) {
  const { calm } = useApp();
  const el = useRef<HTMLSpanElement>(null), at = useRef(to);
  useEffect(() => {
    if (calm || at.current === to) { at.current = to; el.current!.textContent = n(to); return; }
    const run = animate(at.current, to, { duration: Math.min(1.4, 0.35 + Math.abs(to - at.current) / 2500), ease: "easeOut", onUpdate: (v) => { at.current = v; if (el.current) el.current.textContent = n(Math.round(v)); } });
    return () => run.stop();
  }, [to, calm]);
  return <span ref={el} aria-hidden className="tabular-nums">{n(to)}</span>;
}
export function Symbol({ kind, size = 28 }: { kind: number; size?: number }) {
  const el = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = el.current!, d = c.getContext("2d")!; c.width = c.height = size * 2; symbol(d, kind, size, size, size * 0.8); }, [kind, size]);
  return <canvas ref={el} role="img" aria-label={SYMBOLS[kind]} style={{ width: size, height: size }} />;
}
/** Renders again every quarter of a second, for clocks. */
export function useTick(ms = 250, on = true) { const [, set] = useState(0); useEffect(() => { if (!on) return; const t = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [ms, on]); }

export const STAKES = [5, 25, 100, 500] as const;
/** The chip that every tap puts down. */
export function ChipRow({ value, onChange, of, label = "Chip" }: { value: number; onChange: (n: number) => void; of: readonly number[]; label?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center justify-center gap-1.5">
      {of.map((x, i) => (
        <button key={x} type="button" role="radio" aria-checked={value === x} aria-label={`${n(x)} coins`} onClick={() => onChange(x)}
          className={cx("grid size-11 place-items-center rounded-full border-[3px] border-dashed border-white/75 text-sm font-semibold tabular-nums text-white transition-[scale,box-shadow] duration-300 ease-flow active:scale-90", value === x ? "scale-110 shadow-[0_0_0_3px_var(--accent),0_8px_20px_-6px_rgb(var(--glow)/0.8)]" : "opacity-80 hover:opacity-100")}
          style={{ background: ["#7a2bff", "#d61f73", "#0d7fc2", "#0b8a5c", "#b86a00", "#40306b", "#111"][i % 7] }}>{x >= 1000 ? `${x / 1000}k` : x}</button>
      ))}
    </div>
  );
}
export const thing = (i: Pick<Item, "key" | "serial">) => `${THING_NAMES[i.key]} no. ${i.serial}`;
/** A quiet notice inside a panel. */
export const Note = ({ children, className }: { children: ReactNode; className?: string }) => <p className={cx("text-balance text-center text-sm text-soft", className)}>{children}</p>;
