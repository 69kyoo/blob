import { place, times, type Mat } from "./shapes";

// The body everybody wears in the casino: a skeleton of blocks, and the poses it moves through. Nothing here draws anything.
// Lengths are the world's own. The figure looks along z, so its left hand is on the side of positive x.
export type P3 = [number, number, number];
const TAU = Math.PI * 2, D = Math.PI / 180;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const ease = (k: number) => { k = clamp(k); return k * k * (3 - 2 * k); };
const out = (k: number) => 1 - (1 - clamp(k)) ** 3, fract = (x: number) => x - Math.floor(x);

export const BONES = { hip: 0.66, thigh: 0.33, shin: 0.33, wide: 0.125, chest: 0.47, shoulder: 0.31, upper: 0.26, fore: 0.28, neck: 0.035, skull: 0.38 } as const;
/** From the ground to the top of the head. */
export const TALL = BONES.hip + BONES.chest + 0.05 + BONES.neck + BONES.skull;

/**
 * Every joint, in radians. Swings are positive to the front.
 * y, sx, sz: how far the hips have moved. rx, ry, rz: the whole body about its hips. t: chest, h: head.
 * r and l: right and left. s: arm swing, o: out to the side, t: turned about itself, e: elbow. g: leg swing, go: out, k: knee.
 * rh, lh: how much a hand goes to a point instead (x, y, z from the middle of the shoulders). b: where the weapon points.
 * two: how much the left hand holds on to the weapon as well. w: the wrist, while the hand just hangs.
 */
export const JOINTS = ["y", "sx", "sz", "rx", "ry", "rz", "tx", "ty", "tz", "hx", "hy", "hz", "rs", "ro", "rt", "re", "ls", "lo", "lt", "le", "rg", "rgo", "rk", "lg", "lgo", "lk", "rh", "rhx", "rhy", "rhz", "bx", "by", "bz", "lh", "lhx", "lhy", "lhz", "two", "w"] as const;
export type Joint = (typeof JOINTS)[number];
export type Pose = Record<Joint, number>;
export type Part = Partial<Pose>;
export const REST: Pose = { ...(Object.fromEntries(JOINTS.map((j) => [j, 0])) as Pose), ro: 0.13, lo: 0.13, re: 0.2, le: 0.2, rhx: -0.24, rhy: -0.3, rhz: 0.25, lhx: 0.24, lhy: -0.3, lhz: 0.25, by: 0.5, bz: 0.86, w: 0.2 };
export const pose = (p: Part): Pose => ({ ...REST, ...p });
/** Whole turns: the shorter way round counts. */
const ROUND = new Set<Joint>(["rx", "ry", "rz"]);
const near = (d: number) => ((((d + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
export function blend(a: Pose, b: Pose, k: number): Pose { const o = {} as Pose; for (const j of JOINTS) o[j] = a[j] + (b[j] - a[j]) * k; return o; }
/** Moves a pose towards another one, in place. */
export function follow(a: Pose, b: Pose, k: number) { for (const j of JOINTS) { const d = b[j] - a[j]; a[j] += (ROUND.has(j) ? near(d) : d) * k; } }
/** The same pose seen in a mirror. */
export function mirror(p: Part): Part {
  const o: Part = {}; for (const j of Object.keys(p) as Joint[]) {
    const v = p[j]!, flip = ["sx", "ry", "rz", "ty", "tz", "hy", "hz", "bx"].includes(j) || j === "rhx" || j === "lhx" ? -v : j === "rt" || j === "lt" ? -v : v;
    const to = /^r[sotegkh]|^rgo$/.test(j) ? "l" + j.slice(1) : /^l[sotegkh]|^lgo$/.test(j) ? "r" + j.slice(1) : j; o[to as Joint] = flip;
  } return o;
}

// ───── getting about
/** How far the limbs dissolve into streaks at this moment of a run, 0 to 1. */
export const smear = (ph: number) => { const v = fract(ph * 2) / 0.2; return v < 1 ? Math.sin(Math.PI * v) : 0; };
/**
 * The run: the body lies far forward and hangs in the air with everything stretched out, then the limbs change places
 * within a blink, and hang again. `ph` counts whole strides.
 */
export function run(ph: number): Pose {
  const leg = (u: number) => { const f = u < 0.5, v = fract(u * 2), q = ease(v / 0.2), late = clamp((v - 0.2) / 0.8); return { front: f, swing: (f ? (v < 0.2 ? mix(-112, 22, q) : mix(22, 48, late)) : v < 0.2 ? mix(48, -84, q) : mix(-84, -112, late)) * D, knee: f ? (v < 0.2 ? Math.sin(Math.PI * q) * 1.5 + 0.12 : 0.12 - late * 0.1) : 0.2 + late * 0.22 }; };
  const u = fract(ph), r = leg(u), l = leg(fract(u + 0.5)), v = fract(u * 2), q = ease(v / 0.2), late = clamp((v - 0.2) / 0.8), lean = 0.8, side = r.front ? 1 : -1; // right leg in front: left arm in front
  const was = -side, turn = v < 0.2 ? mix(was, side, q) : side, arm = (s: number) => (s * turn > 0 ? mix(96, 76, late) : -mix(92, 74, late)) * D * Math.abs(turn);
  return pose({
    y: v < 0.2 ? mix(-0.2, -0.03, q) : mix(-0.03, -0.2, late * late), tx: lean + 0.05 * late, ty: -0.3 * turn, hx: -0.62, hy: 0.24 * turn,
    ls: arm(1) + lean, rs: arm(-1) + lean, lo: 0.1, ro: 0.1, le: 0.16, re: 0.16, rg: r.swing, rk: r.knee, lg: l.swing, lk: l.knee, w: 0.5,
  });
}
export function walk(ph: number): Pose {
  const a = ph * TAU, s = Math.sin(a), c = Math.cos(a), knee = (x: number, y: number) => 0.1 + Math.max(0, y) * 0.85 + Math.max(0, -x) * 0.12;
  return pose({ y: -0.035 + Math.abs(c) * 0.035, sx: s * 0.012, tx: 0.07, ty: -s * 0.16, tz: c * 0.045, hx: -0.02, hy: s * 0.12, rs: -s * 0.55, ls: s * 0.55, re: 0.28 + Math.max(0, -s) * 0.3, le: 0.28 + Math.max(0, s) * 0.3, ro: 0.14, lo: 0.14, rg: s * 0.52, lg: -s * 0.52, rk: knee(s, c), lk: knee(-s, -c) });
}

// ───── standing about
const breath = (t: number) => Math.sin(t * 1.9);
/** Standing: it breathes, shifts its weight, and now and then looks round, rolls its shoulders or stretches. */
export function idle(t: number, seed: number): Pose {
  const b = breath(t + seed), way = Math.sin(t * 0.37 + seed), p = pose({ y: -0.012 + b * 0.008, sx: way * 0.03, tz: -way * 0.05, tx: 0.03 + b * 0.012, hx: -0.03 - b * 0.015, hy: Math.sin(t * 0.53 + seed * 2) * 0.3 * (Math.sin(t * 0.21 + seed) > 0 ? 1 : 0.15), hz: way * 0.06, rs: 0.05 + b * 0.03, ls: 0.05 - b * 0.02, ro: 0.15 + b * 0.02, lo: 0.15 + b * 0.02, rgo: 0.07 + way * 0.04, lgo: 0.07 - way * 0.04, rk: 0.05 + Math.max(0, way) * 0.12, lk: 0.05 + Math.max(0, -way) * 0.12, rg: 0.03, lg: 0.03 });
  const turn = 11, n = Math.floor(t / turn + seed), u = fract(t / turn + seed) * turn - (turn - 3.4), k = u < 0 ? 0 : Math.min(ease(u / 0.5), ease((3.4 - u) / 0.5));
  if (!k) return p;
  const w = Math.sin(u * 5), kind = ((n % 4) + 4) % 4, more: Part = kind === 0 ? { rs: 2.75, ls: 2.75, ro: 0.35, lo: 0.35, re: 0.5 + w * 0.1, le: 0.5 - w * 0.1, tx: -0.22, hx: -0.35, y: 0.02 } // a stretch
    : kind === 1 ? { rs: 1.15, re: 1.9, ro: -0.25, hx: 0.35, hy: -0.35, ls: 0.1 } // a look at the watch
    : kind === 2 ? { tx: 0.12, rs: 0.9, ls: 0.9, re: 2.1 + w * 0.12, le: 2.1 - w * 0.12, ro: 0.1, lo: 0.1, hx: 0.12, rk: 0.28, lk: 0.28, y: -0.03 - Math.abs(w) * 0.02 } // hands together, ready
    : { hy: w * 0.7, ty: w * 0.22, rs: 0.2, ro: 0.6, re: 1.7, rt: 1.3 }; // a hand on the hip, a look round
  return blend(p, { ...p, ...more }, k);
}
export function sit(t: number, seed: number, busy = 0): Pose {
  const b = breath(t + seed), look = Math.sin(t * 0.43 + seed * 3) * 0.28;
  return pose({ tx: 0.14 + b * 0.012 + busy * 0.12, hx: -0.02 + busy * 0.05, hy: look * (1 - busy), rg: 1.5, lg: 1.46, rgo: 0.12, lgo: 0.12, rk: 1.42 + Math.sin(t * 2.6 + seed) * 0.05, lk: 1.5, rs: 0.95 + b * 0.02, ls: 0.9, re: 1.0 + busy * Math.abs(Math.sin(t * 9)) * 0.14, le: 1.1, ro: 0.12, lo: 0.14 });
}
/** In the air. `v` is the speed upwards. */
export function air(v: number, t: number): Pose {
  const up = clamp(v / 6), down = clamp(-v / 7), w = Math.sin(t * 15) * 0.16 * down;
  return pose({ y: 0.02, tx: 0.12 + up * 0.12, hx: -0.12 - up * 0.2 + down * 0.4, rs: 0.5 + up * 0.7 + down * 1.4 + w, ls: 0.5 + up * 0.7 + down * 1.4 - w, ro: 0.5 + down * 0.6, lo: 0.5 + down * 0.6, re: 0.7, le: 0.7, rg: 0.95 - down * 0.5, rk: 1.35 - down * 0.9, lg: -0.25 + down * 0.3, lk: 0.9 - down * 0.5 });
}
/** Head first out of the sky. */
export const dive = (t: number): Pose => pose({ rx: 1.25, hx: -0.75, rs: -0.75 + Math.sin(t * 21) * 0.05, ls: -0.75 - Math.sin(t * 23) * 0.05, ro: 0.55, lo: 0.55, re: 0.1, le: 0.1, rg: -0.12 + Math.sin(t * 17) * 0.05, lg: -0.12 - Math.sin(t * 19) * 0.05, rk: 0.25, lk: 0.12, rgo: 0.14, lgo: 0.14 });
/** Up and away, one fist first. */
export const soar = (t: number): Pose => pose({ tx: 0.08, hx: -0.45, rs: 3.05, re: 0.05, ro: 0.05, ls: -0.35, le: 0.35, rg: -0.1, lg: 0.65, lk: 1.4, rk: 0.1 + Math.sin(t * 18) * 0.04 });
/** Heels over head, rolled up tight: `k` from 0 to 1. */
export const flip = (k: number): Pose => { const r = Math.sin(Math.PI * clamp(k * 1.1)); return pose({ rx: ease(k) * TAU, y: 0.05 * r, tx: 0.2 + 0.6 * r, hx: 0.35 * r, rs: 0.7 + r * 0.6, ls: 0.7 + r * 0.6, re: 0.5 + r * 1.2, le: 0.5 + r * 1.2, ro: 0.2, lo: 0.2, rg: 0.5 + 1.4 * r, lg: 0.5 + 1.4 * r, rk: 0.8 + 1.4 * r, lk: 0.8 + 1.4 * r }); };
/** Feet on the wall, the body leaning out into the room, the near hand along the wall. `side`: 1 when the wall is on the left. */
export function wallRun(ph: number, side: 1 | -1): Pose {
  const p = run(ph); p.rz = side * 0.52; p.sx = -side * 0.05; p.tx *= 0.72; p.hx *= 0.7; p.hz = -side * 0.34; p.ty = -side * 0.22;
  if (side > 0) { p.ls = 1.15; p.lo = 1.35; p.le = 0.35; } else { p.rs = 1.15; p.ro = 1.35; p.re = 0.35; } return p;
}
/** Down on one hip with a leg ahead, a hand brushing the floor. */
export const slide = (t: number): Pose => pose({ y: -0.43, rx: -0.42, tx: -0.12, ty: 0.3, hx: 0.42, hy: -0.2, rg: 1.12, rk: 0.12, lg: 1.0, lk: 1.75, lgo: 0.3, rs: 1.0 + Math.sin(t * 17) * 0.05, ro: 0.5, re: 0.7, ls: -0.75, lo: 0.6, le: 0.15 });
/** One knee, one fist on the ground. */
export const LANDED: Pose = pose({ y: -0.33, tx: 0.78, ty: 0.25, hx: -0.15, rg: 0.2, rk: 1.65, lg: 1.35, lk: 1.55, lgo: 0.2, rs: 1.05, re: 0.1, ro: 0.05, ls: -0.85, lo: 0.75, le: 0.25 });

// ───── feelings
export type Mood = "wave" | "laugh" | "heart" | "wow" | "cry" | "party" | "cheer";
export const FEELS: Record<Mood, number> = { wave: 2, laugh: 2.4, heart: 2.4, wow: 2, cry: 2.8, party: 4.2, cheer: 2 };
export function feel(k: Mood, t: number): Part {
  const s = Math.sin(t * 9), q = Math.sin(t * 13);
  switch (k) {
    case "wave": return { rs: 2.7, ro: 0.55 + q * 0.28, re: 0.5 + q * 0.2, tz: 0.08, hz: -0.14, hy: -0.1 };
    case "laugh": return { tx: 0.28 + s * 0.16, hx: -0.42 + s * 0.12, y: -0.05 + s * 0.02, rs: 0.95, re: 1.95, ro: -0.18, ls: 0.95, le: 1.9, lo: -0.15, rk: 0.35, lk: 0.35, rg: 0.18, lg: 0.18, tz: Math.sin(t * 5) * 0.08 };
    case "heart": return { rs: 2.75, ls: 2.75, ro: 0.62, lo: 0.62, re: 1.25, le: 1.25, rt: -1.45, lt: 1.45, tz: Math.sin(t * 4) * 0.12, hz: -Math.sin(t * 4) * 0.12, y: -0.02 + Math.abs(Math.sin(t * 4)) * 0.03 };
    case "wow": return { tx: -0.2, hx: -0.12, rs: 1.9, ls: 1.9, ro: 0.42, lo: 0.42, re: 2.15, le: 2.15, rg: -0.2, lg: 0.15, rk: 0.25, y: 0.01 + s * 0.006 };
    case "cry": return { tx: 0.42, hx: 0.38, y: -0.07, rs: 1.45, ls: 1.45, ro: -0.14, lo: -0.14, re: 2.15, le: 2.15, rk: 0.4, lk: 0.4, rg: 0.22, lg: 0.22, tz: q * 0.025 };
    case "cheer": return { rs: 2.9 + s * 0.12, ls: 2.9 - s * 0.12, ro: 0.4, lo: 0.4, re: 0.25, le: 0.25, tx: -0.12, hx: -0.28 };
    case "party": { // four beats: down and side to side, arms over the head, and once round
      const beat = t * 2.17, h = fract(beat), n = Math.floor(beat) % 8, d = Math.sin(Math.PI * h), side = n % 2 ? 1 : -1, base: Part = { y: -0.1 * d, sx: side * 0.07 * d, rk: 0.3 + d * 0.35, lk: 0.3 + d * 0.35, rg: 0.16 + d * 0.16, lg: 0.16 + d * 0.16, rgo: 0.16, lgo: 0.16, tz: side * -0.16 * d, hx: d * 0.22 };
      if (n < 4) return { ...base, rs: side > 0 ? 2.8 : 0.9, ls: side > 0 ? 0.9 : 2.8, re: 0.8 + d * 0.5, le: 0.8 + d * 0.5, ro: 0.3, lo: 0.3, ty: side * 0.35 };
      if (n < 6) return { ...base, rs: 2.7, ls: 2.7, ro: 0.45 + d * 0.3, lo: 0.45 + d * 0.3, re: 0.9 - d * 0.6, le: 0.9 - d * 0.6, hx: -0.25 };
      return { ...base, ry: ease((n - 6 + h) / 2) * TAU, rs: 1.4, ls: 1.4, ro: 1.1, lo: 1.1, re: 0.3, le: 0.3 };
    }
  }
}

// ───── hurt
/** A knock that goes through the body; `k` runs from 1 to 0. */
export const HURT: Part[] = [{ tx: -0.42, hx: 0.3, ty: 0.5, rs: 0.9, ls: -0.5, ro: 0.7, lo: 0.8, rg: 0.3, lg: -0.35, rk: 0.4, lk: 0.3, y: -0.05 }, { tx: -0.3, hx: 0.45, ty: -0.6, tz: 0.25, rs: -0.4, ls: 1.1, ro: 0.9, lo: 0.6, rg: -0.4, lg: 0.25, rk: 0.35, lk: 0.5, y: -0.06 }, { tx: 0.62, hx: 0.3, rs: 0.7, ls: 0.7, ro: 0.4, lo: 0.4, re: 1.2, le: 1.2, rk: 0.6, lk: 0.6, rg: 0.35, lg: 0.35, y: -0.12 }];
/** Thrown through the air like a doll. */
export const thrown = (t: number, seed: number): Pose => pose({ rx: -t * 8.5, tx: -0.35, hx: 0.3, rs: 1.4 + Math.sin(t * 17 + seed) * 0.7, ls: 1.1 + Math.sin(t * 14 + seed * 2) * 0.7, ro: 1.0, lo: 1.0, re: 0.3, le: 0.5, rg: 0.6 + Math.sin(t * 13) * 0.4, lg: -0.3 + Math.sin(t * 15) * 0.4, rk: 0.6, lk: 0.9, rgo: 0.3, lgo: 0.25 });
/** Flat on the back, all fours out. */
export const DOWN: Pose = pose({ y: -0.52, rx: -Math.PI / 2, rs: 1.7, ls: 2.2, ro: 1.25, lo: 1.05, re: 0.2, le: 0.4, rg: 0.12, lg: 0.3, lk: 0.55, rk: 0.05, rgo: 0.32, lgo: 0.36, hy: 0.45 });
/** Hanging in the pull of something far stronger. */
export const adrift = (t: number, seed: number): Pose => pose({ rx: t * 1.3 + seed, rz: t * 0.9 + seed * 2, rs: 1.9 + Math.sin(t * 3 + seed) * 0.5, ls: 1.5 + Math.cos(t * 2.7 + seed) * 0.5, ro: 1.1, lo: 1.1, re: 0.4, le: 0.4, rg: 0.4 + Math.sin(t * 2.4) * 0.4, lg: -0.3, rgo: 0.45, lgo: 0.45, rk: 0.7, lk: 0.6, hx: -0.4 });
/** A low dash: `k` from 0 to 1. */
export const dash = (k: number): Pose => pose({ y: -0.24 + Math.sin(Math.PI * k) * 0.06, tx: 1.0, hx: -0.75, rs: 0.1, ls: 0.1, ro: 0.28, lo: 0.28, re: 0.1, le: 0.1, rg: -1.1, rk: 0.3, lg: 0.95 - k * 0.5, lk: 1.25 });

// ───── clips: a few poses and the moments they are reached
/** Moment, pose, and how it gets there: 0 even, 1 soft, 2 explosive. */
export type Key = [at: number, pose: Part, how?: 0 | 1 | 2];
export function clip(keys: Key[], base: Pose, t: number): Pose {
  let i = 0; while (i < keys.length - 1 && keys[i + 1]![0] <= t) i++;
  const a = keys[i]!, b = keys[i + 1]; if (!b) return { ...base, ...a[1] };
  const k = clamp((t - a[0]) / (b[0] - a[0])), h = b[2] ?? 1; return blend({ ...base, ...a[1] }, { ...base, ...b[1] }, h === 0 ? k : h === 1 ? ease(k) : out(k));
}

// ───── the skeleton
const at = (m: Mat, x: number, y: number, z: number): P3 => [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!];
export const point = at;
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a: P3): P3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** A limb that hangs from `a` towards `b`; its front looks as much as it can along `front`. */
export function limb(a: P3, b: P3, front: P3): Mat {
  const y = norm(sub(a, b)); let x = cross(y, front); if (dot(x, x) < 1e-6) x = cross(y, [0.3, 0.1, 1]); x = norm(x); const z = cross(x, y);
  return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...a, 1]);
}
/** Where the elbow goes when the hand is there; it bends towards `hint`. */
export function elbow(s: P3, hand: P3, hint: P3, up: number, low: number): { mid: P3; end: P3 } {
  const d = sub(hand, s), l = clamp(Math.hypot(...d), Math.abs(up - low) + 0.001, up + low - 0.002), n = norm(d), c = (l * l + up * up - low * low) / (2 * l), h = Math.sqrt(Math.max(0, up * up - c * c));
  let side = sub(hint, s); side = add(side, n, -dot(side, n)); if (dot(side, side) < 1e-8) side = [0, -1, 0]; side = norm(side);
  return { mid: add(add(s, n, c), side, h), end: add(s, n, l) };
}
export type Frame = { hips: Mat; chest: Mat; head: Mat; rUp: Mat; rLow: Mat; lUp: Mat; lLow: Mat; rThigh: Mat; rShin: Mat; lThigh: Mat; lShin: Mat; hand: Mat; other: Mat };
/** Lays the skeleton out. `root` stands on the ground and looks where the figure looks; `grip` is where on the weapon the left hand holds on. */
export function skeleton(root: Mat, p: Pose, grip = 0): Frame {
  const B = BONES, hips = times(root, place(p.sx, B.hip + p.y, p.sz, p.ry, 1, 1, 1, p.rx, p.rz)), chest = times(hips, place(0, 0.05, 0, p.ty, 1, 1, 1, p.tx, p.tz)), top = times(chest, place(0, B.chest, 0)), head = times(top, place(0, B.neck, 0, p.hy, 1, 1, 1, p.hx, p.hz));
  const leg = (s: number, g: number, o: number, k: number) => { const a = times(hips, place(s * B.wide, 0, 0, 0, 1, 1, 1, -g, s * o)); return [a, times(a, place(0, -B.thigh, 0, 0, 1, 1, 1, k))] as const; };
  const down = -0.06, front = norm(sub(at(top, 0, 0, 1), at(top, 0, 0, 0)));
  const arm = (s: number, sw: number, o: number, tw: number, e: number) => { let a = times(top, place(s * B.shoulder, down, 0, 0, 1, 1, 1, -sw, s * o)); if (tw) a = times(a, place(0, 0, 0, tw)); return [a, times(a, place(0, -B.upper, 0, 0, 1, 1, 1, -e))] as const; };
  const reach = (s: number, bones: readonly [Mat, Mat], k: number, want: P3): [Mat, Mat, P3] => {
    const free = at(bones[1], 0, -B.fore, 0); if (k < 0.004) return [bones[0], bones[1], free];
    const from = at(bones[0], 0, 0, 0), el = at(bones[1], 0, 0, 0), aim = add(free, sub(want, free), k), hint = add(el, sub(at(top, s * 0.75, -0.55, -0.15), el), k), q = elbow(from, aim, hint, B.upper, B.fore);
    const fwd = norm(sub(q.end, q.mid)); return [limb(from, q.mid, fwd), limb(q.mid, q.end, k > 0.5 ? add([0, 1, 0], front, 0.2) : [bones[1][8]!, bones[1][9]!, bones[1][10]!]), q.end];
  };
  const [rThigh, rShin] = leg(-1, p.rg, p.rgo, p.rk), [lThigh, lShin] = leg(1, p.lg, p.lgo, p.lk);
  const r0 = arm(-1, p.rs, p.ro, p.rt, p.re), [rUp, rLow, rHand] = reach(-1, r0, p.rh, at(top, p.rhx, p.rhy, p.rhz));
  // the weapon: it hangs from the wrist, or points where the pose says
  const loose: P3 = norm(sub(at(rLow, 0, -Math.sin(p.w), Math.cos(p.w)), at(rLow, 0, 0, 0))), said = norm(sub(at(top, p.bx, p.by, p.bz), at(top, 0, 0, 0))), points = norm(add(loose, sub(said, loose), p.rh));
  const hand = limb(rHand, sub(rHand, points), norm(sub(at(top, 0, 0.6, 1), at(top, 0, 0, 0))));
  const l0 = arm(1, p.ls, p.lo, p.lt, p.le), own = at(top, p.lhx, p.lhy, p.lhz), held = add(rHand, points, grip), [lUp, lLow, lHand] = reach(1, l0, Math.max(p.lh, p.two), p.two > 0 && grip ? add(own, sub(held, own), p.two / Math.max(p.lh, p.two)) : own);
  return { hips, chest, head, rUp, rLow, lUp, lLow, rThigh, rShin, lThigh, lShin, hand, other: limb(lHand, add(lHand, sub(lHand, at(lLow, 0, 0, 0))), front) };
}
