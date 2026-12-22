"use client";
import { useLayoutEffect, useState, type RefObject } from "react";

export type Box = { left: number; top: number; width: number; height: number; vw: number; vh: number };

/** Where an element sits in the viewport, kept current while it moves, resizes or scrolls. */
export function useBox(ref: RefObject<HTMLElement | null>): Box | null {
  const [box, setBox] = useState<Box | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const next = { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height), vw: innerWidth, vh: innerHeight };
      setBox((was) => (was && (Object.keys(next) as (keyof Box)[]).every((k) => was[k] === next[k]) ? was : next));
    };
    const soon = () => { frame ||= requestAnimationFrame(read); };
    read();
    const watch = new ResizeObserver(soon);
    watch.observe(el);
    watch.observe(document.body);
    window.addEventListener("resize", soon);
    window.addEventListener("scroll", soon, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      window.removeEventListener("resize", soon);
      window.removeEventListener("scroll", soon);
    };
  }, [ref]);
  return box;
}
