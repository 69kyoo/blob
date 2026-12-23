import { fetchFigure, modelOf, type Piece } from "./cast";
import { lin, type RGB } from "./paint";
import { limb } from "./figure";
import { place, times, type Mat } from "./shapes";

// The angel that hangs in the sky behind the slot machines (modelled in art/angel.py). It watches whoever plays, on each screen its
// own player, and opens up when somebody wins big. It only looks: it takes no part in any game or fight.
const TAU = Math.PI * 2, mix = (a: number, b: number, k: number) => a + (b - a) * k, clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const HIGH: readonly [number, number, number] = [-15.5, 15, -36];
const SIZE = 1.2, BALL = 4.3;
// gold, ivory and amber, in the order of art/parts.py; the fourth number is the gloss, or how bright a light is
const PAINTS: [string, number, number?][] = [["#f6d79a", 0.9], ["#8a4d12", 0.7], ["#4a2208", 0.6], ["#e6dcff", 0.35], ["#fff8ec", 0.4, 1.12], ["#ffd9b0", 0.3], ["#ff9420", 1.1], ["#ffcb66", 1], ["#ffab2b", 1.7], ["#fff0c4", 2], ["#050208", 3], ["#fffaf2", 0.7, 1.15]];
/** The wheels: how large, how they lean and to which side, how fast they turn, and how fast the lean goes round. It leans so far that the eye stays in sight. */
const WHEELS: readonly [part: "wheel" | "hoop", size: number, side: number, lean: number, spin: number, tumble: number][] = [
  ["wheel", 6.1, 0.12, 0.50, 0.16, 0.05], ["wheel", 5.6, 1.25, 0.56, -0.21, 0.07], ["wheel", 5.1, -0.95, 0.60, 0.26, -0.09], ["wheel", 4.6, 0.6, -0.66, -0.32, 0.11], ["hoop", 7.1, 0, Math.PI / 2, 0.06, 0],
];
export type Sight = { /** Whom it looks at. */ at: readonly [number, number, number]; /** A great win under way: 0…1 while the air is drawn in, then fading. */ joy: number; /** It has blown. */ open: boolean; still: boolean };

export function createAngel() {
  const skin = new Float32Array(48), bright = new Float32Array(48);
  PAINTS.forEach(([c, a, more = 1], i) => { const q = lin(c); skin.set([q[0] * more, q[1] * more, q[2] * more, a], i * 4); });
  let time = 0, turned = 0, heading = 0, yaw = 0, pitch = 0, joy = 0, blink = 3, lidded = 1, beat = 0, sees: Sight["at"] = [0, 1, 9], still = false;
  const spun = WHEELS.map((_, i) => i * 1.7), fell = WHEELS.map(() => 0);
  const middle = (): RGB => [HIGH[0], HIGH[1] + (still ? 0 : Math.sin(time * 0.45) * 0.55), HIGH[2]];
  return {
    middle, facing: () => heading, /** Comes for the first time with the first look at the casino. */ here: () => { if (modelOf("angel")) return true; fetchFigure("angel"); return false; },
    joy: () => joy,
    step(dt: number, s: Sight) {
      still = s.still; sees = s.at; joy += (s.joy - joy) * (1 - Math.exp(-dt * (s.joy > joy ? 5 : 0.9))); const pace = still ? 0 : dt; time += pace; turned += pace;
      WHEELS.forEach(([, , , , spin, tumble], i) => { spun[i]! += pace * spin * (1 + joy * 9); fell[i]! += pace * tumble * (1 + joy * 5); });
      beat += pace * (0.62 + joy * 1.5);
      // the body turns slowly, the eye at once
      const m = middle(), dx = s.at[0] - m[0], dy = s.at[1] - m[1], dz = s.at[2] - m[2], to = Math.atan2(dx, dz); heading += (clamp(to, -0.6, 0.6) * 0.6 - heading) * (1 - Math.exp(-dt * 0.8));
      const k = 1 - Math.exp(-dt * 5); yaw += (clamp(to - heading, -0.62, 0.62) - yaw) * k; pitch += (clamp(Math.atan2(-dy, Math.hypot(dx, dz)), -0.2, 0.5) - pitch) * k;
      if ((blink -= dt) < -0.34) blink = 3.5 + ((turned * 7.3) % 5); const shut = blink < 0 && joy < 0.3 && !still ? Math.sin((-blink / 0.34) * Math.PI) : 0; lidded = 1 - shut;
    },
    draw(piece: Piece, light: (m: Mat, c: RGB, a: number) => void) {
      if (!modelOf("angel")) return;
      const how = 1 + joy * 1.3; bright.set(skin); for (const i of [8, 9]) bright[i * 4 + 3] = skin[i * 4 + 3]! * how; const on = (part: string, m: Mat, s = bright) => piece("angel", part, m, s);
      const at = times(place(...middle(), heading, SIZE), place(0, 0, 0, 0, 1, 1, 1, 0.16)), breath = Math.sin(time * 0.9) * 0.02, eye = times(at, place(0, 0, 0, 0, BALL)), open = (0.50 + breath + joy * 0.24) * lidded;
      // it looks with the ball; the lids follow a little
      const ball = times(eye, place(0, 0, 0, yaw, 1, 1, 1, pitch)); on("ball", ball); on("slit", times(ball, place(0, 0, 0, 0, 1 + joy * 1.3 + Math.sin(time * 1.7) * 0.12, 1, 1)));
      on("upper", times(eye, place(0, 0, 0, 0, 1, 1, 1, -open + pitch * 0.28))); on("lower", times(eye, place(0, 0, 0, 0, 1, 1, 1, open * 0.8 + pitch * 0.28))); on("frame", eye);
      WHEELS.forEach(([part, size, side, lean], i) => on(part, times(times(times(at, place(0, 0, part === "hoop" ? -1.6 : 0, 0, 1, 1, 1, 0, side + fell[i]!)), place(0, 0, 0, 0, 1, 1, 1, lean)), place(0, 0, 0, spun[i]!, size * (1 + joy * 0.06)))));
      for (const s of [-1, 1]) {
        const flap = Math.sin(beat * TAU * 0.5), late = Math.sin(beat * TAU * 0.5 - 0.7), later = Math.sin(beat * TAU * 0.5 - 1.3), root = times(at, place(s * 1.7, 0.7, -2.6, 0, s, 1, 1));
        const wing = times(root, place(0, 0, 0, 0.18 - flap * 0.10 - joy * 0.12, 1, 1, 1, 0, flap * 0.10 - joy * 0.16 - 0.20)); const inner = times(wing, place(0, 0, 0, 0, 10.6)); on("inner", inner);
        on("outer", times(inner, place(0.46, 0.4, 0, 0.12 - late * 0.12, 0.98, 0.98, 0.98, 0, late * 0.13 - joy * 0.2 - 0.06)));
        on("fan", times(times(root, place(0.1, -0.7, -0.35, 0.12 + later * 0.07, 1, 1, 1, 0, later * 0.07 + joy * 0.16)), place(0, 0, 0, 0, 8.6)));
        // the third pair, small and folded forwards under the eye
        on("fan", times(times(root, place(-0.5, -2.2, 0.5, 0.05, 1, 1, 1, 0, -0.62 + later * 0.05 + joy * 0.2)), place(0, 0, 0, 0, 5.4)));
      }
      for (const s of [-1, 1]) on("spire", times(at, place(0, s * (5.9 + joy * 0.6 + Math.sin(time * 0.7 + s) * 0.18), 0, time * 0.4 * s, 4.1, s * 4.1, 4.1)));
      // while a great win gathers, it points at the winner
      if (joy > 0.55) { const p = middle(), g = (joy - 0.55) / 0.45, l = Math.hypot(sees[0] - p[0], sees[1] - p[1], sees[2] - p[2]), beam = limb(p, [sees[0], sees[1], sees[2]], [0, 0, 1]); for (const [r, a] of [[0.16, 3], [0.42, 0.9]] as const) light(times(beam, place(0, -l, 0, 0, r * g, l, r * g)), a > 1 ? lin("#fff6da") : lin("#ffb647"), a); }
    },
  };
}
