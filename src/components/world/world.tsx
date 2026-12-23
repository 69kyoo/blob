"use client";
import { useEffect, useRef } from "react";
import type { Guest, WorldEngine } from "./engine";
import type { Sky, Stop } from "./places";

let engine: WorldEngine | null = null, colours: [string, string] | null = null, guest: Guest | null = null, failed = false;
type Visit = { place: Stop; sky: Sky | null };
const visits: Visit[] = [];
const arrive = () => { const v = visits.at(-1); if (v) engine?.visit(v.place, v.sky); };

export const world = {
  /** Goes somewhere until the returned function is called. The latest visit counts. */
  visit(place: Stop, sky: Sky | null = null) {
    const v = { place, sky };
    visits.push(v); arrive();
    return () => { visits.splice(visits.indexOf(v), 1); arrive(); };
  },
  /** Everything that glows out there takes these colours. */
  tint(a: string, b: string) { colours = [a, b]; engine?.tint(a, b); },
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

/** The valley behind everything, modelled in Blender (art/world.py). Mounted once, so it outlives every page. */
export function World() {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let gone = false, mine: WorldEngine | null = null;
    const root = document.documentElement, less = matchMedia("(prefers-reduced-motion: reduce)");
    const calm = () => mine?.still(less.matches || root.hasAttribute("data-calm"));
    const watch = new MutationObserver(calm);
    void import("./engine").then(({ createWorld }) => gone ? null : createWorld(canvas.current!, () => canvas.current?.classList.remove("opacity-0"))).then((made) => {
      if (!made) { if (!gone) failed = true; return; }
      if (gone) return made.stop();
      engine = mine = made;
      if (colours) made.tint(...colours);
      if (guest) made.host(guest);
      arrive(); calm();
      watch.observe(root, { attributeFilter: ["data-calm"] });
      less.addEventListener("change", calm);
    }).catch((e) => { failed = true; console.warn("World:", e); });
    return () => { gone = true; watch.disconnect(); less.removeEventListener("change", calm); mine?.stop(); if (engine === mine) engine = null; };
  }, []);
  return (
    <div ref={box} aria-hidden className="sky pointer-events-none fixed inset-0 -z-20 overflow-hidden">
      <canvas ref={canvas} className="block size-full opacity-0 transition-opacity duration-1000" />
    </div>
  );
}
