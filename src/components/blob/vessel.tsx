"use client";
import { createContext, useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode, type Ref } from "react";
import { cx } from "@/components/ui";
import { AURAS } from "@/lib/auras";
import { world } from "@/components/world/world";
import { createEngine, type Engine, type Hold, type Look } from "./engine";

export type BlobApi = {
  /** A ring runs through the body and it swells, 0..1. For sending, success, arrival. */
  pulse: (strength?: number) => void;
  /** Keep the skin trembling, for example while someone types. */
  ripple: (on: boolean) => void;
};
export type VesselHandle = BlobApi & {
  /** The body swallows the page, or draws back to what it holds. */
  flood: (on: boolean, now?: boolean) => void;
};
type Inside = BlobApi & { hold: (h: Hold) => () => void; wear: (l: Look | null) => void };
const none = () => {};
const page = "fixed inset-0 -z-10";
const Context = createContext<Inside>({ pulse: none, ripple: none, hold: () => none, wear: none });
/** Which layer of the page the body holds right now. Chambers of the others let go. */
export const Front = createContext("page");
export const useBlob = (): BlobApi => useContext(Context);

/**
 * The Blob, and everything in it. It takes the shape of the <Cell>s inside: they are its chambers.
 * With no cell mounted, or without WebGL, the body simply fills the page.
 */
export function Vessel({ ref, look, calm, flooded, layer = page, children }: {
  ref?: Ref<VesselHandle>; look: Look; calm: boolean; flooded?: boolean; layer?: string; children: ReactNode;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const holds = useRef(new Map<Hold, () => void>());
  const [worn, wear] = useState<Look | null>(null);
  const [inside] = useState<Inside & VesselHandle>(() => ({
    pulse(strength = 0.6) { engine.current?.pulse(Math.min(1, Math.max(0, strength))); },
    ripple(on) { engine.current?.ripple(on); },
    flood(on, now) { engine.current?.flood(on, now); },
    wear,
    hold(h) {
      holds.current.set(h, engine.current?.hold(h) ?? none);
      return () => { holds.current.get(h)?.(); holds.current.delete(h); };
    },
  }));
  useImperativeHandle(ref, () => inside, [inside]);
  const start = useRef({ calm, flooded });

  // Children register before this runs, so whatever they hold is handed over here.
  useLayoutEffect(() => {
    const made = createEngine(canvas.current!, layer === page ? document.documentElement : canvas.current!);
    engine.current = made;
    if (!made) return;
    made.flood(!!start.current.flooded, true);
    for (const h of holds.current.keys()) holds.current.set(h, made.hold(h));
    return () => { made.stop(); engine.current = null; };
  }, []);
  const { aura, form } = worn ?? look;
  useLayoutEffect(() => { engine.current?.look({ aura, form }); }, [aura, form]);
  useEffect(() => { if (layer === page) world.tint(AURAS[aura].core === "#2A0050" ? AURAS[aura].mid : AURAS[aura].core, AURAS[aura].mid); }, [aura, layer]);
  useLayoutEffect(() => { engine.current?.still(calm); }, [calm]);

  return (
    <Context value={inside}>
      <div aria-hidden data-page={layer === page ? "" : undefined} className={cx("pointer-events-none overflow-hidden", layer)}><canvas ref={canvas} className="block size-full" /></div>
      {children}
    </Context>
  );
}

/** Tries a look on while the calling component is mounted. */
export function useWear(aura: Look["aura"], form: Look["form"]) {
  const { wear } = useContext(Context);
  useEffect(() => { wear({ aura, form }); }, [wear, aura, form]);
  useEffect(() => () => wear(null), [wear]);
}

/**
 * A chamber of the body. Give the same `name` to whatever takes its place and it changes shape instead of dying.
 * Mark one row inside with `data-tether` and the chambers that grow `from` here are tied to that row.
 */
export function Cell({ name, from, round = false, off, layer = "page", className, children, ...rest }: { name: string; from?: string; round?: boolean; off?: boolean; layer?: string } & HTMLAttributes<HTMLDivElement>) {
  const el = useRef<HTMLDivElement>(null);
  const { hold } = useContext(Context);
  const front = useContext(Front), idle = off || front !== layer;
  useLayoutEffect(() => (idle ? undefined : hold({ name, el: el.current!, round, from })), [hold, name, round, from, idle]);
  return <div ref={el} data-cell="" className={cx("relative min-h-0 min-w-0", className)} {...rest}>{children}</div>;
}
