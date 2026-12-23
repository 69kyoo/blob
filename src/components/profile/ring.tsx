import type { CSSProperties } from "react";
import type { Ring as Kind } from "@/lib/decor";

const many = (n: number) => Array.from({ length: n }, (_, i) => i);
const FLAME = "M0 -47 C5 -56 3 -61 0 -70 C-1 -62 -8 -58 -6 -50 C-5 -46 -2 -45 0 -47Z";
const STAR = "M0 -5 L1.3 -1.3 L5 0 L1.3 1.3 L0 5 L-1.3 1.3 L-5 0 L-1.3 -1.3Z";

/** What surrounds a picture. Drawn in a square of 100 with the picture inside a circle of 45. */
export function Ring({ kind, mid, light, still, half }: { kind: Kind; mid: string; light: string; still?: boolean; /** An orbit passes behind the picture and in front of it. */ half?: "back" | "front" }) {
  const paint = { "--mid": mid, "--light": light } as CSSProperties;
  if (half === "back" && kind !== "orbit") return null;
  if (kind === "halo") return <span aria-hidden data-still={still || undefined} style={paint} className="ring-halo absolute inset-[-13%] rounded-full" />;
  if (kind === "orbit") return (
    <span aria-hidden data-still={still || undefined} style={paint} className="absolute inset-[-28%]">
      {[-17, 42].map((tilt, i) => (
        <span key={tilt} className="absolute inset-0" style={{ rotate: `${tilt}deg`, clipPath: half === "front" ? "inset(50% -20% -20%)" : "inset(-20% -20% 50%)" }}>
          <span className={`ring-orbit absolute rounded-full ${i ? "ring-orbit-2 inset-[9%]" : "inset-0"}`}><i /></span>
        </span>
      ))}
    </span>
  );
  return (
    <svg aria-hidden data-still={still || undefined} viewBox="-72 -72 144 144" style={paint} className={`ring-svg ring-${kind} pointer-events-none absolute inset-[-22%] size-[144%] overflow-visible`}>
      {kind === "petals" && <g className="ring-turn">{many(12).map((i) => <g key={i} transform={`rotate(${i * 30})`}><ellipse cy={-52} rx={i % 2 ? 7 : 9} ry={i % 2 ? 11 : 14} fill={i % 2 ? light : mid} opacity={0.94} /><path d="M0 -42 V-60" stroke={i % 2 ? mid : light} strokeWidth={1} opacity={0.6} /></g>)}</g>}
      {kind === "flame" && many(18).map((i) => <g key={i} transform={`rotate(${i * 20})`}><path className="ring-lick" style={{ animationDelay: `${-(i * 0.37) % 1.3}s` }} d={FLAME} fill={i % 3 ? mid : light} /></g>)}
      {kind === "ice" && many(16).map((i) => <g key={i} transform={`rotate(${i * 22.5})`}><path className="ring-gleam" style={{ animationDelay: `${-i * 0.3}s` }} d={i % 2 ? "M-3.5 -44 L0 -58 L3.5 -44Z" : "M-5 -44 L0 -68 L5 -44Z"} fill={i % 2 ? mid : light} /><path d={i % 2 ? "M0 -44 V-58" : "M0 -44 V-68"} stroke="#fff" strokeWidth={0.9} opacity={0.75} /></g>)}
      {kind === "bubbles" && many(11).map((i) => { const r = 3 + ((i * 7) % 5) * 1.35; return <g key={i} className="ring-turn" style={{ animationDuration: `${14 + ((i * 5) % 7) * 3}s`, animationDelay: `${-i * 3.1}s`, animationDirection: i % 3 ? "normal" : "reverse" }}><g transform={`rotate(${i * 33})`}><circle cy={-51 - (i % 3) * 4} r={r} fill={i % 2 ? mid : light} opacity={0.75} /><circle cx={-r * 0.3} cy={-51 - (i % 3) * 4 - r * 0.35} r={r * 0.28} fill="#fff" opacity={0.95} /></g></g>; })}
      {kind === "stars" && <g className="ring-turn" style={{ animationDuration: "46s" }}><circle r={52} fill="none" stroke={mid} strokeWidth={1.2} strokeDasharray="1 7" strokeLinecap="round" />{many(9).map((i) => <g key={i} transform={`rotate(${i * 40}) translate(0 -52) scale(${i % 3 ? 1.1 : 2.1})`}><path className="ring-gleam" style={{ animationDelay: `${-i * 0.45}s` }} d={STAR} fill={i % 3 ? light : "#fff"} /></g>)}</g>}
      {kind === "crown" && (
        <g transform="rotate(-9) translate(0 -45)">
          <path d="M-29 3 L-33 -22 L-16 -9 L0 -30 L16 -9 L33 -22 L29 3 Q0 11 -29 3Z" fill={mid} stroke="rgb(40 0 60 / 0.45)" strokeWidth={1.2} strokeLinejoin="round" />
          <path d="M-29 3 L-33 -22 L-16 -9 L0 -30 L0 7 Q-16 7 -29 3Z" fill="#fff" opacity={0.28} />
          <path d="M-28 -1 Q0 7 28 -1" fill="none" stroke="#fff" strokeWidth={2} opacity={0.6} />
          {[[-33, -23, 3.6], [0, -32, 4.8], [33, -23, 3.6]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill={light} />)}
          <path className="ring-gleam" transform="translate(17 -16) scale(1.7)" d={STAR} fill="#fff" />
        </g>
      )}
    </svg>
  );
}
