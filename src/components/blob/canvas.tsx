"use client";
import { useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type Ref } from "react";
import { AURAS } from "@/lib/auras";
import { createEngine, type Engine, type Look } from "./engine";
import type { BlobApi, Station } from "./stage";

export type BlobHandle = BlobApi & {
  /** Plays the arrival and calls `bloom` when light fills the page. false when it cannot be played. */
  enter: (bloom: () => void) => boolean;
  skip: () => void;
};

/** The light itself. Knows nothing about members or pages; `look` fills in what a station leaves open. */
export function BlobCanvas({ ref, look, calm }: { ref: Ref<BlobHandle>; look: Look; calm: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const station = useRef<Station | null>(null);
  const own = useRef(look);
  own.current = look;
  const [plain, setPlain] = useState<{ station: Station | null } | null>(null);

  const [handle] = useState<BlobHandle>(() => ({
    go(s) {
      station.current = s;
      if (engine.current) engine.current.go(s, { aura: s.aura ?? own.current.aura, form: s.form ?? own.current.form });
      else setPlain((p) => p && { station: s });
    },
    pulse(strength = 0.6) { engine.current?.pulse(Math.min(1, Math.max(0, strength))); },
    ripple(on) { engine.current?.ripple(on); },
    enter(bloom) { engine.current?.enter(bloom); return !!engine.current; },
    skip() { engine.current?.skip(); },
  }));
  useImperativeHandle(ref, () => handle, [handle]);

  useLayoutEffect(() => {
    const made = createEngine(canvas.current!);
    engine.current = made;
    if (!made) { setPlain({ station: station.current }); return; }
    const device = matchMedia("(prefers-color-scheme: dark)");
    const theme = () => made.dark(getComputedStyle(document.documentElement).colorScheme.includes("dark"));
    theme();
    const watch = new MutationObserver(theme);
    watch.observe(document.documentElement, { attributeFilter: ["data-theme"] });
    device.addEventListener("change", theme);
    if (station.current) handle.go(station.current);
    return () => { watch.disconnect(); device.removeEventListener("change", theme); made.stop(); engine.current = null; };
  }, [handle]);
  useLayoutEffect(() => { engine.current?.still(calm); }, [calm]);
  useLayoutEffect(() => { if (station.current) handle.go(station.current); }, [handle, look.aura, look.form]);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {plain ? plain.station && <Plain station={plain.station} look={look} /> : <canvas ref={canvas} className="block size-full" />}
    </div>
  );
}

/** How the light thins from centre to edge, in percent, measured from the brand reference. */
const FADE = [[0, 100], [14, 98], [22, 92], [32, 80], [43, 62], [53, 42], [64, 24], [75, 11], [86, 4], [100, 0]] as const;

/** Without WebGL: the same light as a gradient, with a lamp mirrored in it. */
function Plain({ station: s, look }: { station: Station; look: Look }) {
  const a = AURAS[s.aura ?? look.aura], stretch = Math.sqrt(s.stretch ?? 1);
  const style: CSSProperties = {
    left: `${s.x * 100}%`, top: `${s.y * 100}%`, opacity: s.intensity ?? 1,
    width: `${s.size * stretch * 200}vmin`, height: `${(s.size / stretch) * 200}vmin`,
    background: `radial-gradient(12% 8% at 42% 36%, rgb(255 255 255 / 0.75), transparent), radial-gradient(closest-side, ${FADE.map(([at, light]) => `color-mix(in srgb, ${at < 40 ? a.core : a.mid} ${light}%, transparent) ${at}%`).join(", ")})`,
    transition: "left 1.1s, top 1.1s, width 1.1s, height 1.1s, opacity 0.8s", transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
  };
  return <div className="absolute -translate-x-1/2 -translate-y-1/2" style={style} />;
}
