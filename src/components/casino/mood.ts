import { blend, type Grade } from "../world/lens";
import type { StationKey } from "./floor";

// How the casino is coloured: every game has a light of its own, and what happens in it changes that light.
const look = (exp: number, sat: number, con: number, vig: number, lo: Grade["lo"], hi: Grade["hi"]): Grade => ({ exp, sat, con, vig, lo, hi });
const FLOOR = look(1, 1.07, 0.12, 0.2, [0.014, -0.004, 0.03], [1.04, 1, 0.97]);
const NEON = look(1.02, 1.18, 0.16, 0.26, [0.06, -0.016, 0.05], [0.97, 1, 1.1]);
export const GAME_LIGHT: Partial<Record<StationKey, Grade>> = {
  roulette: look(1.02, 1, 0.2, 0.32, [-0.03, 0.05, 0.008], [1.14, 1.05, 0.78]), // green cloth, brass lamps
  blackjack: look(1, 0.8, 0.22, 0.38, [-0.02, 0.034, 0.036], [1.13, 1.03, 0.8]), // a quiet back room
  dice: look(1.02, 1.04, 0.2, 0.3, [0.06, 0.012, -0.03], [1.18, 1.02, 0.73]), // amber
  slots0: NEON, slots1: NEON, slots2: NEON, slots3: NEON, slots4: NEON,
  wheel: look(1.04, 1.26, 0.08, 0.18, [0.05, 0.004, 0.03], [1.1, 0.99, 1.01]), // a fairground
  plinko: look(1.01, 1.04, 0.16, 0.3, [-0.03, 0.02, 0.08], [0.82, 1.01, 1.16]), // moonlight
  mines: look(0.98, 0.94, 0.24, 0.42, [-0.03, 0.048, 0.05], [0.8, 1.11, 1.08]), // under the ground
  rocket: look(1, 1, 0.16, 0.28, [-0.02, 0.012, 0.07], [0.88, 1.01, 1.13]), // cold air before the launch
};
const HOT = look(1.05, 1.22, 0.24, 0.4, [0.09, 0.004, 0.006], [1.2, 0.97, 0.74]);
const DRAWN_IN = look(0.72, 0.4, 0.34, 0.75, [-0.012, 0, 0.045], [0.94, 0.97, 1.08]);
const BLAZE = look(1.03, 1.16, 0.1, 0.12, [0.06, 0.014, 0.03], [1.12, 1.05, 0.84]);
const WARM = look(1.05, 1.22, 0.14, 0.2, [0.03, 0.008, 0.01], [1.11, 1.03, 0.87]);
const GREY = look(0.86, 0.38, 0.2, 0.5, [-0.004, 0.002, 0.014], [0.94, 0.98, 1.04]);

/** All from 0 to 1. `gloom` is a loss: it cools down, it never glows. */
export type Feeling = { at: StationKey | null; height: number; drawn: number; blaze: number; glow: number; gloom: number };
export function mood(f: Feeling): Grade {
  let g = (f.at && GAME_LIGHT[f.at]) || FLOOR;
  for (const [to, k] of [[HOT, f.height], [WARM, f.glow], [GREY, f.gloom], [DRAWN_IN, f.drawn], [BLAZE, f.blaze]] as const) if (k > 0) g = blend(g, to, Math.min(1, k));
  return g;
}

/** A trembling hand between -1 and 1: smooth, never the same twice, and nothing pulls it to one side. */
export const tremble = (t: number, seed: number) => (Math.sin(t * 33.7 + seed * 5.1) + Math.sin(t * 54.9 + seed * 2.3) * 0.62 + Math.sin(t * 20.3 + seed * 8.7) * 0.48) / 2.1;
/** How far the camera moves for a hit this hard. Small hits stay small; past a point more is not worse. */
export const force = (hit: number) => Math.min(2.2, Math.max(0, hit) ** 2);
/** A blow that throws the camera aside; a spring brings it back. */
export type Recoil = { x: number; y: number; vx: number; vy: number };
export function settle(k: Recoil, dt: number) {
  for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) { const d = Math.min(left, 1 / 120); k.vx += (-k.x * 300 - k.vx * 15) * d; k.vy += (-k.y * 300 - k.vy * 15) * d; k.x += k.vx * d; k.y += k.vy * d; }
}
