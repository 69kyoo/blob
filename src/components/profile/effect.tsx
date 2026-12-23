"use client";
import { useEffect, useRef } from "react";
import type { Effect as Kind } from "@/lib/decor";

type Bit = { x: number; y: number; s: number; v: number; p: number; k: number };
const COUNT: Record<Kind, number> = { stars: 46, fireflies: 24, petals: 22, snow: 70, bubbles: 20, hearts: 16 };
const heart = lazy("M0 3 C-7 -3 -4 -8 0 -4.5 C4 -8 7 -3 0 3Z"), petal = lazy("M0 -6 C5 -3 4 4 0 6 C-4 4 -5 -3 0 -6Z");
/** Path2D doesn't exist on the server. */
function lazy(d: string) { let made: Path2D | undefined; return { get: () => (made ??= new Path2D(d)) }; }

/** Weather inside a profile. Fills its parent, behind the words. */
export function Effect({ kind, mid, light, calm }: { kind: Kind; mid: string; light: string; calm: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!, c = el.getContext("2d");
    if (!c) return;
    let w = 1, h = 1, frame = 0, last = 0, t = 0;
    const bits: Bit[] = Array.from({ length: COUNT[kind] }, () => ({ x: Math.random(), y: Math.random(), s: Math.random(), v: 0.5 + Math.random(), p: Math.random() * 6.3, k: Math.random() }));
    let fall = { x: 0.8, y: 0.1, t: 2 };
    const dot = (x: number, y: number, r: number, color: string, a: number) => { c.globalAlpha = a; c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
    const glow = (x: number, y: number, r: number, color: string, a: number) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, color); g.addColorStop(1, color + "00"); c.globalAlpha = a; c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); };
    function draw(dt: number) {
      t += dt; c!.clearRect(0, 0, w, h);
      for (const b of bits) {
        const color = b.k > 0.5 ? mid : light;
        if (kind === "stars") {
          const a = 0.35 + 0.6 * Math.sin(t * (0.6 + b.v) + b.p) ** 2, x = b.x * w, y = b.y * h, r = 0.6 + b.s * b.s * 1.6;
          dot(x, y, r, b.k > 0.4 ? "#ffffff" : light, a);
          if (b.s > 0.86) { c!.globalAlpha = a * 0.6; c!.fillRect(x - r * 5, y - 0.4, r * 10, 0.8); c!.fillRect(x - 0.4, y - r * 5, 0.8, r * 10); }
        } else if (kind === "fireflies") {
          const x = (b.x + 0.05 * Math.sin(t * 0.4 * b.v + b.p)) * w, y = (b.y + 0.05 * Math.cos(t * 0.33 * b.v + b.p * 2)) * h, a = Math.sin(t * b.v + b.p) ** 4;
          glow(x, y, 9 + b.s * 12, b.k > 0.5 ? "#ffc24d" : light, a * 0.75); dot(x, y, 1.4, "#fffbe8", a);
        } else {
          const up = kind === "bubbles" || kind === "hearts", speed = { petals: 0.05, snow: 0.055, bubbles: 0.045, hearts: 0.05 }[kind];
          b.y += (up ? -1 : 1) * speed * b.v * dt;
          if (b.y > 1.08) { b.y = -0.08; b.x = Math.random(); } else if (b.y < -0.08) { b.y = 1.08; b.x = Math.random(); }
          const x = (b.x + 0.035 * Math.sin(t * 0.8 * b.v + b.p)) * w, y = b.y * h;
          if (kind === "snow") dot(x, y, 0.8 + b.s * 2.4, "#ffffff", 0.3 + b.s * 0.55);
          else if (kind === "bubbles") {
            const r = 4 + b.s * 13; dot(x, y, r, color, 0.16); c!.globalAlpha = 0.6; c!.strokeStyle = light; c!.lineWidth = 1.1; c!.beginPath(); c!.arc(x, y, r, 0, 7); c!.stroke(); dot(x - r * 0.35, y - r * 0.38, r * 0.17, "#ffffff", 0.9);
          } else {
            c!.save(); c!.translate(x, y); const z = 0.8 + b.s * 1.1;
            if (kind === "petals") { c!.rotate(t * 0.7 * b.v + b.p); c!.scale(z * (0.35 + 0.65 * Math.abs(Math.sin(t * b.v + b.p))), z); } else { c!.rotate(0.3 * Math.sin(t + b.p)); c!.scale(z * 1.2, z * 1.2); }
            c!.globalAlpha = kind === "hearts" ? Math.min(0.75, b.y * 1.6) : 0.75; c!.fillStyle = color; c!.fill((kind === "hearts" ? heart : petal).get()); c!.restore();
          }
        }
      }
      if (kind === "stars" && !calm) {
        fall.t -= dt;
        if (fall.t < -1) fall = { x: 0.35 + Math.random() * 0.75, y: Math.random() * 0.4, t: 1.4 + Math.random() * 3 };
        if (fall.t < 0) {
          const k = -fall.t, x = (fall.x - k * 0.5) * w, y = fall.y * h + k * 0.32 * w, long = 90 * Math.min(1, k * 4), g = c!.createLinearGradient(x, y, x + long, y - long * 0.64);
          g.addColorStop(0, "#ffffff"); g.addColorStop(0.3, light); g.addColorStop(1, mid + "00");
          c!.globalAlpha = Math.min(1, (1 - k) * 2.5); c!.strokeStyle = g; c!.lineWidth = 2; c!.lineCap = "round"; c!.beginPath(); c!.moveTo(x, y); c!.lineTo(x + long, y - long * 0.64); c!.stroke(); glow(x, y, 10, light, (1 - k) * 0.8);
        }
      }
      c!.globalAlpha = 1;
    }
    const size = new ResizeObserver(() => {
      const d = Math.min(devicePixelRatio || 1, 2);
      w = el.clientWidth || 1; h = el.clientHeight || 1; el.width = w * d; el.height = h * d; c.setTransform(d, 0, 0, d, 0, 0); draw(0);
    });
    size.observe(el);
    if (calm) t = 2;
    const tick = (now: number) => { frame = requestAnimationFrame(tick); if (now - last < 24) return; draw(Math.min(0.1, (now - last) / 1000)); last = now; };
    if (!calm) frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); size.disconnect(); };
  }, [kind, mid, light, calm]);
  return <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 size-full rounded-[2.5rem] [mask-image:radial-gradient(120%_110%_at_50%_45%,#000_60%,transparent_92%)]" />;
}
