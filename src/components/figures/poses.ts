import { idle, pose, type Pose } from "../casino/figure";

// What the figures do in the forum, beside the feelings they have everywhere.
export type Doing = "stand" | "type" | "listen" | "rest" | "show";
const s = Math.sin;
export const DOES: Record<Exclude<Doing, "stand">, (t: number, seed: number) => Pose> = {
  /** Both hands on keys that aren't there. */
  type: (t, seed) => { const a = s(t * 17 + seed), b = s(t * 14.3 + seed * 2), stop = s(t * 1.7 + seed) > 0.72 ? 0 : 1; return pose({ y: -0.03 + s(t * 2) * 0.006, tx: 0.16, hx: 0.24, hy: s(t * 0.9 + seed) * 0.12, rs: 0.62 + a * 0.05 * stop, ls: 0.62 + b * 0.05 * stop, ro: 0.12, lo: 0.12, re: 1.12 + a * 0.12 * stop, le: 1.12 - b * 0.12 * stop, rg: 0.1, lg: -0.06, rgo: 0.1, lgo: 0.1, rk: 0.12, lk: 0.1 }); },
  /** Leans in, head to one side. */
  listen: (t, seed) => pose({ y: -0.01 + s(t * 1.9 + seed) * 0.006, tx: 0.1, ty: 0.1, hx: 0.02, hz: 0.2 + s(t * 0.8 + seed) * 0.05, rs: 0.1, ls: 0.1, ro: 0.2, lo: 0.2, re: 0.35, le: 0.35, rgo: 0.12, lgo: 0.12 }),
  /** Not here: sits on the floor with the head down. */
  rest: (t, seed) => pose({ y: -0.545, tx: 0.42 + s(t * 0.9 + seed) * 0.025, hx: 0.5 + s(t * 0.9 + seed - 0.5) * 0.05, hz: 0.1, rg: 1.75, lg: 1.6, rk: 1.15, lk: 0.55, rgo: 0.22, lgo: 0.2, rs: 0.95, ls: 0.75, ro: 0.2, lo: 0.2, re: 0.45, le: 0.55 }),
  /** Weight on one leg, a hand on the hip. */
  show: (t, seed) => ({ ...idle(t, seed), sx: 0.03, tz: 0.05, ty: -0.16, rgo: 0.2, lgo: 0.1, lg: 0.14, lk: 0.2, ls: -0.3, lo: 0.72, lt: -1.35, le: 1.5, rs: 0.05, ro: 0.2, re: 0.25 }),
};
