"use client";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { cx } from "@/components/ui";

const LETTERS = ["b", "l", "o", "b"];
/** How much of the width each letter takes at rest. The o lies wide open. */
const REST = [0.3, 0.3, 1, 0.3];
const TOTAL = REST.reduce((a, b) => a + b);

/** Letters share one width: what one gains, the others give up. Attention also makes them heavier and rounder. */
function paint(el: HTMLElement, share: number, care: number) {
  const width = 25 + 126 * Math.min(1, Math.max(0, share));
  el.style.fontVariationSettings = `"wdth" ${width.toFixed(1)}, "wght" ${(430 + 420 * care).toFixed(0)}, "ROND" ${(100 * Math.min(1, care * 1.4)).toFixed(0)}`;
}
const initial = (i: number) => ({ fontVariationSettings: `"wdth" ${25 + 126 * REST[i]!}, "wght" 430, "ROND" 0` });

export type WordHandle = { /** A key was pressed: the next letter takes a breath. */ tap: () => void };

export function Word({ ref, busy, className }: { ref?: Ref<WordHandle>; busy: boolean; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const working = useRef(busy);
  const wake = useRef(() => {});
  const tap = useRef(() => {});
  useImperativeHandle(ref, () => ({ tap: () => tap.current() }), []);
  useEffect(() => { working.current = busy; wake.current(); }, [busy]);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const letters = [...root.current!.children] as HTMLElement[];
    const now = LETTERS.map(() => 0), speed = LETTERS.map(() => 0), aim = LETTERS.map(() => 0);
    let frame = 0, last = 0, next = 0, clock = 0, x = 0, y = 0, near = false;
    const step = (time: number) => {
      const dt = Math.min(0.032, (time - last) / 1000 || 0.016);
      last = time;
      clock += dt;
      if (near) {
        letters.forEach((el, i) => {
          const r = el.getBoundingClientRect();
          const dx = Math.max(0, Math.abs(x - r.left - r.width / 2) - r.width * 0.25) / r.height, dy = Math.max(0, Math.abs(y - r.top - r.height / 2) - r.height * 0.3) / r.height;
          aim[i] = Math.exp(-(dx * dx * 9 + dy * dy * 5));
        });
      }
      let moving = working.current, sum = 0;
      for (let i = 0; i < 4; i++) {
        const to = working.current ? 0.5 + 0.5 * Math.sin(clock * 5.5 - i * 1.25) : aim[i]!;
        speed[i]! += ((to - now[i]!) * 90 - speed[i]! * 13) * dt;
        now[i]! += speed[i]! * dt;
        if (Math.abs(to - now[i]!) > 0.002 || Math.abs(speed[i]!) > 0.01) moving = true;
        sum += REST[i]! + (1 - REST[i]!) * Math.max(0, now[i]!);
      }
      letters.forEach((el, i) => paint(el, (REST[i]! + (1 - REST[i]!) * Math.max(0, now[i]!)) * TOTAL / sum, Math.min(1, Math.max(0, now[i]!))));
      frame = moving ? requestAnimationFrame(step) : 0;
    };
    wake.current = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); } };
    tap.current = () => { speed[next]! += 7; next = (next + 1) % 4; wake.current(); };
    const move = (e: PointerEvent) => { if (e.pointerType === "touch") return; x = e.clientX; y = e.clientY; near = true; wake.current(); };
    const leave = () => { near = false; aim.fill(0); wake.current(); };
    const touch = (e: PointerEvent) => { if (e.pointerType === "touch") { speed[Math.max(0, letters.indexOf(e.target as HTMLElement))]! += 9; wake.current(); } };
    const el = root.current!;
    addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    el.addEventListener("pointerdown", touch);
    if (working.current) wake.current();
    return () => {
      cancelAnimationFrame(frame);
      frame = -1;
      removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointerdown", touch);
      wake.current = tap.current = () => {};
    };
  }, []);

  return (
    <div ref={root} aria-hidden className={cx("flex select-none whitespace-pre leading-[0.8] tracking-[-0.035em]", className)}>
      {LETTERS.map((l, i) => <span key={i} style={initial(i)}>{l}</span>)}
    </div>
  );
}
