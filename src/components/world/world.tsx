"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { AURAS, type AuraKey } from "@/lib/auras";
import { cx } from "@/components/ui";
import type { Guest, WorldEngine } from "./engine";
import type { Sky, Stop } from "./places";

let engine: WorldEngine | null = null, own: AuraKey = "violet", guest: Guest | null = null, failed = false;
type Visit = { place: Stop; sky: Sky | null };
const visits: Visit[] = [];
const lookers = new Set<() => void>();
const arrive = () => { const v = visits.at(-1); if (v) engine?.visit(v.place, v.sky); lookers.forEach((l) => l()); };
const worn: AuraKey[] = [];
const paint = () => { const a = AURAS[worn.at(-1) ?? own]; engine?.tint(a.core === "#2A0050" ? a.mid : a.core, a.mid); };

export const world = {
  /** Lifts the veil and goes somewhere, until the returned function is called. The latest visit counts. */
  visit(place: Stop, sky: Sky | null = null) {
    const v = { place, sky };
    visits.push(v); arrive();
    return () => { visits.splice(visits.indexOf(v), 1); arrive(); };
  },
  /** Everything that glows out there takes the colours of this aura. */
  tint(aura: AuraKey) { own = aura; paint(); },
  /** Lets a game play out there until the returned function is called. */
  host(g: Guest) { guest = g; engine?.host(g); return () => { if (guest !== g) return; guest = null; engine?.host(null); }; },
  /** Cuts a long flight short. */
  hurry() { engine?.hurry(); },
  /** False where there is no world to play in. */
  get there() { return !failed; },
  meteor(n?: number) { engine?.meteor(n); },
  /** A blast of light that rolls over the whole valley. */
  boom(at: [number, number, number], power: number) { engine?.boom(at, power); },
};
/** The camera flies here while the calling component is mounted. */
export function usePlace(place: Stop, sky: Sky | null = null, on = true) {
  useEffect(() => (on ? world.visit(place, sky) : undefined), [place, sky, on]);
}

/** Tries an aura on out there while the calling component is mounted. */
export function useTint(aura: AuraKey) {
  useEffect(() => { worn.push(aura); paint(); return () => { worn.splice(worn.lastIndexOf(aura), 1); paint(); }; }, [aura]);
}

const look = (l: () => void) => { lookers.add(l); return () => { lookers.delete(l); }; };
/**
 * The valley behind everything, modelled in Blender (art/world.py). Mounted once, so it outlives every page.
 * The pages themselves are plain paper: a veil covers the valley, which then rests, until someone goes there.
 */
export function World() {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const open = useSyncExternalStore(look, () => visits.length > 0, () => false);
  const load = useRef(() => {});
  useEffect(() => {
    let gone = false, mine: WorldEngine | null = null;
    const root = document.documentElement, less = matchMedia("(prefers-reduced-motion: reduce)");
    const calm = () => mine?.still(less.matches || root.hasAttribute("data-calm"));
    const watch = new MutationObserver(calm);
    let begun = false;
    const start = () => { if (begun) return; begun = true; void import("./engine").then(({ createWorld }) => gone ? null : createWorld(canvas.current!, () => canvas.current?.classList.remove("opacity-0"))).then((made) => {
      if (!made) { if (!gone) failed = true; return; }
      if (gone) return made.stop();
      engine = mine = made;
      made.rest(!visits.length); paint();
      if (guest) made.host(guest);
      arrive(); calm();
      watch.observe(root, { attributeFilter: ["data-calm"] });
      less.addEventListener("change", calm);
    }).catch((e) => { failed = true; console.warn("World:", e); }); };
    load.current = start;
    // Nobody waits for it: the page comes first, and the valley is there by the time someone asks for it.
    const soon = setTimeout(start, 2500);
    return () => { gone = true; clearTimeout(soon); watch.disconnect(); less.removeEventListener("change", calm); mine?.stop(); if (engine === mine) engine = null; };
  }, []);
  useEffect(() => {
    if (open) { load.current(); engine?.rest(false); return; }
    const t = setTimeout(() => engine?.rest(true), 900);
    return () => clearTimeout(t);
  }, [open]);
  return (
    <div ref={box} aria-hidden className="sky pointer-events-none fixed inset-0 -z-20 overflow-hidden">
      <canvas ref={canvas} className="block size-full opacity-0 transition-opacity duration-1000" />
      <div className={cx("absolute inset-0 bg-paper transition-opacity duration-700 ease-flow", open && "opacity-0")} />
    </div>
  );
}
