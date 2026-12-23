import { FLOOR, SOLID } from "./floor";

// How somebody gets about: running, jumping twice, dashing, sliding, and running along the walls of light. No drawing and
// no sound in here; every step says what happened, and whoever asked makes it seen and heard.
const TAU = Math.PI * 2, clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// ───── what there is to stand on and run along
/** Discs that hang in the air. One jumps through them from below and stands on top. */
export type Disc = { x: number; z: number; y: number; r: number };
export const DISCS: readonly Disc[] = [
  { x: -4.7, z: -6.1, y: 1.5, r: 1.15 }, { x: -1.9, z: -7.5, y: 3.0, r: 1.05 }, { x: 1.5, z: -7.4, y: 4.6, r: 1.0 }, { x: 4.4, z: -6.0, y: 6.2, r: 1.0 }, { x: 0, z: -6.4, y: 8.3, r: 2.0 },
];
/** The highest disc: reaching it is the end of the climb. */
export const PEAK = DISCS.length - 1;
/** The walls stand along the back edge, as pieces of one circle; angles go from the right over the back to the left. */
export const WALL = { r: 17.02, h: 4.6, low: 0.12 } as const;
const D = Math.PI / 180;
export const WALLS: readonly [from: number, to: number][] = [[3 * D, 42 * D], [52 * D, 128 * D], [138 * D, 177 * D]];
export const wallAt = (x: number, z: number): number => { const a = Math.atan2(-z, x); return WALLS.findIndex(([p, q]) => a >= p && a <= q); };

/** How far the middle of a body stays from what it bumps into. */
export const GIRTH = 0.42, EDGE = FLOOR - 0.5;
/** Keeps a body out of what is solid, and on the island. */
export function clear(b: { x: number; z: number }) {
  for (const [x, z, r] of SOLID) { const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz), m = r + GIRTH; if (d < m) { b.x = x + (dx / (d || 1)) * m; b.z = z + ((dz || 0.01) / (d || 1)) * m; } }
  const d = Math.hypot(b.x, b.z); if (d > EDGE) { b.x *= EDGE / d; b.z *= EDGE / d; }
}
/** The height of what is under somebody's feet. */
export function under(x: number, z: number, y: number): number { let h = 0; for (const d of DISCS) if (d.y <= y + 0.12 && d.y > h && Math.hypot(x - d.x, z - d.z) < d.r + 0.12) h = d.y; return h; }

// ───── the rules
export const PACE = { run: 5.7, flow: 7.4, walk: 2.2, most: 13 } as const;
const JUMP = 7.7, TWICE = 7.3, COYOTE = 0.12, EARLY = 0.15, KICK = 6.2;
export const DASHES = { v: 12.5, keep: 8.6, rest: 0.55 } as const, FLIP = 0.44;
/** Everything about getting about that isn't a place or a speed. */
export type Go = {
  /** Jumps and dashes left in the air. */
  jumps: number; dashes: number;
  /** Still allowed to jump after walking off an edge; a jump asked for a moment too early. */
  coyote: number; early: number; held: boolean;
  /** 0 to 1: how much a steady run has built up. */
  flow: number;
  slide: number; slid: number; low: boolean; slow: boolean;
  /** Along which wall, which way round, since when; and for how long none may be caught. `side`: 1 when it is on the left. */
  wall: { way: 1 | -1; t: number; side: 1 | -1 } | null; off: number;
  /** What is left of a turn in the air. */
  flip: number;
};
export const newGo = (): Go => ({ jumps: 1, dashes: 1, coyote: 0, early: 0, held: false, flow: 0, slide: 0, slid: 0, low: false, slow: false, wall: null, off: 0, flip: 0 });
export type Mover = { x: number; y: number; z: number; vx: number; vy: number; vz: number; base: number; go: Go };
export type Did = "jump" | "double" | "kick" | "wall" | "drop" | "slide" | "land";
export const airborne = (b: { y: number; base: number; vy: number }) => b.y > b.base + 0.02 || b.vy > 0.01 || b.vy < -0.5;

/** Falls until something is underneath; true when it just landed. */
export function fall(b: Mover, dt: number, pull: number): boolean {
  if (!airborne(b)) { b.base = under(b.x, b.z, b.y); if (b.y <= b.base + 0.02) { b.y = b.base; b.vy = 0; return false; } }
  b.vy = Math.max(-24, b.vy - pull * dt); b.base = under(b.x, b.z, b.y); b.y += b.vy * dt;
  if (b.vy <= 0 && b.y <= b.base) { b.y = b.base; return true; }
  return false;
}
/** Asks for a jump, or lets the key go: a short press makes a low jump. */
export function press(b: Mover, down: boolean) { b.go.held = down; if (down) b.go.early = EARLY; }

/**
 * One step. `x` and `z` say where to, with a length of up to 1. Turning is quick on the ground and slow in the air, what a dash
 * or a wall gave stays for a while, and a jump asked for a little too early or too late still counts.
 */
export function move(b: Mover, x: number, z: number, dt: number): { did: Did[]; hard: number } {
  const g = b.go, did: Did[] = []; let hard = 0;
  g.early = Math.max(0, g.early - dt); g.coyote = Math.max(0, g.coyote - dt); g.off = Math.max(0, g.off - dt); g.flip = Math.max(0, g.flip - dt); g.slid = Math.max(0, g.slid - dt);
  const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; } const want = Math.min(1, l);
  let air = airborne(b), v = Math.hypot(b.vx, b.vz);

  // ── along a wall
  if (g.wall) {
    const w = g.wall; w.t += dt; const a = Math.atan2(-b.z, b.x), nx = -Math.cos(a), nz = Math.sin(a), tx = -Math.sin(a) * w.way, tz = -Math.cos(a) * w.way;
    if (g.early > 0) {
      g.early = 0; g.wall = null; g.off = 0.32; g.jumps = 1; g.dashes = 1; g.held = true; b.vy = JUMP; b.vx = tx * Math.max(6, v * 0.85) + nx * KICK; b.vz = tz * Math.max(6, v * 0.85) + nz * KICK; did.push("kick"); air = true;
    } else {
      const s = Math.max(6.6, v - dt * 0.7); b.vx = tx * s; b.vz = tz * s; b.vy -= (w.t < 0.5 ? 5 : w.t < 1.25 ? 4 : 13) * dt; b.x += b.vx * dt; b.z += b.vz * dt; const d = Math.hypot(b.x, b.z) || 1; b.x *= EDGE / d; b.z *= EDGE / d; clear(b);
      b.base = under(b.x, b.z, b.y); b.y = Math.min(b.y + b.vy * dt, WALL.h - 1.3); if (b.y >= WALL.h - 1.3) b.vy = Math.min(b.vy, 0);
      const away = want > 0.3 && x * nx + z * nz > 0.72 * want; if (b.y <= b.base) { b.y = b.base; b.vy = 0; g.wall = null; g.off = 0.2; did.push("land"); }
      else if (wallAt(b.x, b.z) < 0 || want < 0.2 || away || w.t > 2.6 || Math.hypot(b.x, b.z) < EDGE - 0.12) { g.wall = null; g.off = 0.3; g.jumps = 1; g.coyote = COYOTE; did.push("drop"); }
      return { did, hard };
    }
  }

  // ── on the ground
  if (!air) {
    g.jumps = 1; g.dashes = 1; g.coyote = COYOTE;
    if (g.low && !g.slide && g.slid <= 0 && v > 4.4) { g.slide = 0.9; const s = Math.min(10.5, v + 2.8); b.vx *= s / v; b.vz *= s / v; v = s; did.push("slide"); }
    if (g.slide > 0) {
      g.slide -= dt; const s = Math.max(0, v - dt * 5.2), k = 1 - Math.exp(-dt * 2.2); if (v) { b.vx *= s / v; b.vz *= s / v; } if (want) { b.vx += (x * s - b.vx) * k; b.vz += (z * s - b.vz) * k; }
      if (g.slide <= 0 || !g.low || s < 3) { g.slide = 0; g.slid = 0.35; }
    } else {
      // whoever keeps running straight gets faster
      const straight = want > 0.9 && v > 4.4 && !g.slow && (b.vx * x + b.vz * z) / (v * want) > 0.86; g.flow = clamp(g.flow + (straight ? dt / 1.5 : -dt * 2.4));
      const top = (g.slow || (g.low && v < 4.4) ? PACE.walk : PACE.run + (PACE.flow - PACE.run) * g.flow) * want, along = want ? (b.vx * x + b.vz * z) / want : 0;
      const aim = want && along > top ? along - (along - top) * (1 - Math.exp(-dt * 3)) : top, k = 1 - Math.exp(-dt * (want ? 13 : 12)), q = want ? aim / want : 0;
      b.vx += (x * q - b.vx) * k; b.vz += (z * q - b.vz) * k; if (!want && Math.hypot(b.vx, b.vz) < 0.05) b.vx = b.vz = 0;
    }
  } else if (want) { // ── in the air one can steer, but not turn on the spot
    const along = (b.vx * x + b.vz * z) / want, aim = Math.max(along, PACE.run * want), k = 1 - Math.exp(-dt * 4.2); b.vx += ((x / want) * aim - b.vx) * k; b.vz += ((z / want) * aim - b.vz) * k;
  } else { const k = Math.exp(-dt * 0.9); b.vx *= k; b.vz *= k; }

  // ── jumping
  if (g.early > 0 && !did.length) {
    if (!air || g.coyote > 0) { g.early = 0; g.coyote = 0; if (g.slide) { g.slide = 0; g.slid = 0.35; } b.vy = JUMP; b.y += 0.021; did.push("jump"); air = true; }
    else if (g.jumps > 0) {
      g.early = 0; g.jumps--; b.vy = TWICE; g.flip = FLIP; did.push("double");
      if (want) { const s = Math.max(PACE.run, Math.hypot(b.vx, b.vz)); b.vx = b.vx * 0.35 + (x / want) * s * 0.65; b.vz = b.vz * 0.35 + (z / want) * s * 0.65; } // the second one may turn
    }
  }
  v = Math.hypot(b.vx, b.vz); if (v > PACE.most) { b.vx *= PACE.most / v; b.vz *= PACE.most / v; }
  b.x += b.vx * dt; b.z += b.vz * dt; const px = b.x, pz = b.z; clear(b);
  // what runs into something loses what went that way
  const ox = b.x - px, oz = b.z - pz, o = Math.hypot(ox, oz); if (o > 1e-5) { const nx = ox / o, nz = oz / o, into = b.vx * nx + b.vz * nz; if (into < 0 && !(air && g.off <= 0 && wallAt(b.x, b.z) >= 0)) { b.vx -= nx * into; b.vz -= nz * into; } }
  // ── catching a wall
  if (air && g.off <= 0 && want > 0.2 && Math.hypot(b.x, b.z) > EDGE - 0.06 && wallAt(b.x, b.z) >= 0 && b.y > b.base + 0.35 && b.y < WALL.h - 1 && b.vy > -11) {
    const a = Math.atan2(-b.z, b.x), tx = -Math.sin(a), tz = -Math.cos(a), t = b.vx * tx + b.vz * tz, w = x * tx + z * tz, way = Math.abs(w) > 0.25 ? w : t;
    if (Math.abs(way) > 0.2 && t * way > -1) { const s = way > 0 ? 1 : -1, sp = Math.max(7.6, Math.min(10.5, Math.hypot(b.vx, b.vz))); g.wall = { way: s as 1 | -1, t: 0, side: s > 0 ? -1 : 1 }; b.vx = tx * s * sp; b.vz = tz * s * sp; b.vy = clamp(b.vy * 0.45 + 2.4, 1.6, 4.6); g.jumps = 1; g.dashes = 1; g.flip = 0; g.flow = 1; did.push("wall"); return { did, hard }; }
  }
  // it goes up lightly while the key is held, and comes down with weight
  const was = b.vy; if (fall(b, dt, b.vy > 0 ? (g.held ? 17 : 36) : 25)) { hard = -was; b.vy = 0; did.push("land"); g.flip = 0; }
  return { did, hard };
}
/** A dash through the air uses up the one there is. */
export function mayDash(b: Mover): boolean { return !airborne(b) || b.go.dashes > 0 || !!b.go.wall; }

/** What others are told about it: how high, how fast up, and in which way: 0 on foot, 1 in the air, 2 a wall on the left, 3 on the right, 4 sliding, 5 turning over. */
export type High = [y: number, vy: number, way: 0 | 1 | 2 | 3 | 4 | 5];
const cut = (x: number) => Math.round(x * 100) / 100;
export const told = (b: Mover): High => { const g = b.go; return [cut(b.y), cut(b.vy), g.wall ? (g.wall.side > 0 ? 2 : 3) : g.slide > 0 ? 4 : g.flip > 0 ? 5 : airborne(b) ? 1 : 0]; };
export const fitsHigh = (h: unknown): h is High => Array.isArray(h) && h.length === 3 && h.every((n) => typeof n === "number" && Number.isFinite(n)) && h[0] >= 0 && h[0] <= 14 && Math.abs(h[1]) <= 25 && Number.isInteger(h[2]) && h[2] >= 0 && h[2] <= 5;
export const turn = (a: number) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
