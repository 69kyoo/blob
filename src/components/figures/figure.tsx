"use client";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/components/ui";
import { useApp } from "@/lib/app";
import type { AuraKey } from "@/lib/auras";
import type { FigureKey } from "@/lib/figures";
import type { Mood } from "../casino/figure";
import type { Doing } from "./poses";
import type { Hold, Shot } from "./stand";

/** Somebody's figure, alive, on a clear ground. Without WebGL2 there is simply nothing: it never carries information by itself. */
export function Figure({ figure, aura, doing = "stand", shot = "full", turn = 0, watch = true, mood, className }: {
  figure: FigureKey; aura: AuraKey; doing?: Doing; shot?: Shot; turn?: number; /** Follows the pointer with the head. */ watch?: boolean; /** A feeling, shown whenever `at` changes. */ mood?: { k: Mood; at: number | string } | null; className?: string;
}) {
  const { calm } = useApp(), ref = useRef<HTMLCanvasElement>(null), hold = useRef<Hold | null>(null), [off, setOff] = useState(false);
  const now = { figure, aura, doing, shot, turn, watch, still: calm }, latest = useRef(now); latest.current = now;
  useEffect(() => {
    const canvas = ref.current!; let gone = false, size: ResizeObserver | undefined, seen: IntersectionObserver | undefined; const night = () => { const t = document.documentElement.dataset.theme; return t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme: dark)").matches); };
    const theme = new MutationObserver(() => hold.current?.set({ night: night() })); theme.observe(document.documentElement, { attributes: true });
    void import("./stand").then(({ able, enter }) => {
      if (gone) return; if (!able()) return setOff(true); let visible = true; const h = (hold.current = enter({ canvas, ...latest.current, night: night() }));
      const fit = () => h.size(visible ? canvas.clientWidth : 0, visible ? canvas.clientHeight : 0); size = new ResizeObserver(fit); size.observe(canvas); seen = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; fit(); }); seen.observe(canvas);
    }).catch(() => setOff(true));
    return () => { gone = true; theme.disconnect(); size?.disconnect(); seen?.disconnect(); hold.current?.end(); hold.current = null; };
  }, []);
  useEffect(() => hold.current?.set({ figure, aura, doing, shot, turn, watch, still: calm }), [figure, aura, doing, shot, turn, watch, calm]);
  const at = mood?.at, k = mood?.k; useEffect(() => { if (k && at) hold.current?.feel(k); }, [k, at]);
  return off ? null : <canvas ref={ref} aria-hidden className={cx("figure", className)} />;
}
