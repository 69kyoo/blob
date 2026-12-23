import type { AuraKey } from "@/lib/auras";
import type { HatKey, TrailKey } from "@/lib/casino/things";
import type { FigureKey } from "@/lib/figures";
import type { V3 } from "../world/engine";
import { stance, strikePose, WEAPONS, type WeaponKey } from "./arms";
import { adrift, air, blend, BONES, dash, dive, DOWN, FEELS, feel, flip, follow, HURT, idle, LANDED, limb, point, pose, REST, run, sit, skeleton, slide, smear, soar, thrown, walk, wallRun, type Frame, type Mood, type Pose } from "./figure";
import { colours, lin, type Colours, type RGB } from "./paint";
import { drawFigure, modelOf, type Company } from "./cast";
import type { StationKey } from "./floor";
import { airborne, FLIP, newGo, type Go } from "./moves";
import { STUFF } from "./shaders";
import { place, times, type Mat, type ShapeKey } from "./shapes";

// Somebody on the floor: what they are doing, the pose that follows from it, and the blocks it is drawn with.
export { colours, lin, type Colours, type RGB };
export type Look = { name: string; aura: AuraKey; figure?: FigureKey; hat: HatKey | null; trail: TrailKey | null };
/** A blow under way: which weapon, which move, how far along, and whom it has met. */
export type Strike = { w: WeaponKey; n: number; t: number; a: number; hit: boolean; more: boolean; from: { x: number; z: number } };
export type Body = {
  id: string; look: Look; x: number; z: number; y: number; vy: number; /** How high what is under the feet lies. */ base: number; go: Go; a: number; vx: number; vz: number; tx: number; tz: number; heard: number;
  seat: { key: StationKey; i: number; high: boolean } | null; hop: { from: V3; to: V3; t: number; for: number; high: number } | null;
  squash: number; spring: number; phase: number; blink: number; born: number; gone: number; trailed: number; seed: number; heavy: number; sunk: number;
  mood: { k: Mood; t: number; for: number } | null;
  pose: Pose; frame: Frame | null; root: Mat | null; scarf: V3[];
  // the play fights
  arms: WeaponKey; ready: number; peace: boolean; hp: number; since: number; safe: number; dash: number; stop: number; doll: boolean;
  strike: Strike | null; chain: { n: number; left: number }; hurt: { t: number; k: number } | null; pushX: number; pushZ: number;
  down: { t: number; out: boolean; lies: number } | null; held: "adrift" | "still" | "lifted" | null;
  /** What they do outside the casino, instead of standing about. */ act?: (t: number, seed: number) => Pose;
};
export const newBody = (id: string, look: Look, x: number, z: number): Body => ({
  id, look, x, z, y: 0, vy: 0, base: 0, go: newGo(), a: Math.PI, vx: 0, vz: 0, tx: x, tz: z, heard: 0, seat: null, hop: null, squash: 0, spring: 0, phase: Math.random(), blink: 2 + Math.random() * 3, born: 0, gone: 0, trailed: 0, seed: Math.random() * 60, heavy: 0, sunk: 0,
  mood: null, pose: { ...REST }, frame: null, root: null, scarf: [],
  arms: "katana", ready: 0, peace: false, hp: 100, since: 9, safe: 0, dash: 0, stop: 0, doll: false, strike: null, chain: { n: 0, left: 0 }, hurt: null, pushX: 0, pushZ: 0, down: null, held: null,
});
/** One stride of a run covers so much ground; with the speed on the floor that makes 0.4 s. */
export const STRIDE = 2.16, STROLL = 1.35, RUNS = 2.9, DASH = 0.32, RISE = 0.6;
export const feels = (b: Body, k: Mood) => { b.mood = { k, t: 0, for: FEELS[k] }; };
const grounded = (b: Body) => !airborne(b);
export const speed = (b: Body) => Math.hypot(b.vx, b.vz);

/** What the body wants to look like now, and how fast it gets there. */
export function wanted(b: Body, time: number, diving: boolean): { p: Pose; haste: number } {
  const v = speed(b), t = time + b.seed;
  if (b.held === "adrift") return { p: adrift(time, b.seed), haste: 7 };
  if (b.held === "lifted") return { p: { ...pose({ tx: -0.35, hx: -0.5, rs: -0.4, ls: -0.4, ro: 0.7, lo: 0.7, rg: 0.2, lg: -0.1, rk: 0.6, lk: 0.3 }), rx: 0.2 }, haste: 6 };
  if (b.held === "still") return { p: { ...pose(HURT[2]!) }, haste: 9 };
  if (b.down) {
    const d = b.down; if (b.y > b.base + 0.03 && d.lies < 0) return { p: thrown(d.t, b.seed), haste: 30 };
    const left = d.lies - (d.out ? 1.9 : 0.35); return left < 0 ? { p: DOWN, haste: 16 } : { p: left < RISE * 0.5 ? LANDED : pose({}), haste: 11 };
  }
  if (b.strike) return { p: strikePose(b.strike.w, b.strike.n, b.strike.t), haste: 60 };
  if (diving) return { p: dive(time), haste: 14 };
  if (b.hop && b.hop.to[1] > 9) return { p: soar(time), haste: 14 };
  if (b.seat && !b.hop) { if (b.seat.high) return { p: withMood(b, sit(t, b.seed)), haste: 9 }; return { p: withMood(b, idle(t, b.seed)), haste: 9 }; }
  if (b.hop) return { p: air(b.hop.t < b.hop.for * 0.45 ? 5 : -5, time), haste: 13 };
  if (b.dash > 0) return { p: dash(1 - b.dash / DASH), haste: 32 };
  if (b.go.wall) return { p: wallRun(b.phase, b.go.wall.side), haste: 40 };
  if (b.go.flip > 0) return { p: flip(1 - b.go.flip / FLIP), haste: 60 };
  if (b.y > b.base + 0.02) return { p: air(b.vy, time), haste: 15 };
  if (b.go.slide > 0) return { p: slide(time), haste: 26 };
  if (b.hurt) { const k = b.hurt.t / 0.34, p = blend(v > 1 ? run(b.phase) : pose({}), pose(HURT[b.hurt.k % HURT.length]!), Math.min(1, k * 1.7)); return { p, haste: 38 }; }
  if (b.heavy > 0) return { p: LANDED, haste: 26 };
  if (v > RUNS) return { p: run(b.phase), haste: 48 };
  if (v > 0.4) return { p: walk(b.phase), haste: 20 };
  if (b.act) return { p: withMood(b, b.act(t, b.seed)), haste: 9 };
  if (b.ready > 0) return { p: stance(b.arms, Math.sin(t * 3.2)), haste: 15 };
  return { p: withMood(b, idle(t, b.seed)), haste: 11 };
}
function withMood(b: Body, p: Pose): Pose { if (!b.mood) return p; const m = feel(b.mood.k, b.mood.t); if (b.seat?.high) for (const j of ["y", "sx", "rx", "ry", "rg", "rgo", "rk", "lg", "lgo", "lk"] as const) delete m[j]; return { ...p, ...m }; }

/** Moves the pose on and lays the skeleton out in the world. */
export function moveBody(b: Body, dt: number, time: number, diving: boolean) {
  if (b.stop > 0) dt *= 0.06;
  const v = speed(b), running = v > RUNS; if (v > 0.4 && (grounded(b) || b.go.wall) && !b.go.slide && !b.hop) b.phase += (dt * v) / (running ? STRIDE : STROLL);
  const { p, haste } = wanted(b, time, diving); follow(b.pose, p, 1 - Math.exp(-dt * haste));
  if (b.mood && (b.mood.t += dt) > b.mood.for) b.mood = null;
  b.sunk += ((b.seat?.high && !b.hop ? 1 : 0) - b.sunk) * (1 - Math.exp(-dt * 12));
  const s = size(b), q = 1 + b.squash * 0.6, w = 1 / Math.sqrt(Math.max(0.4, q)), lift = 0.07 - b.sunk * 0.6; // on a stool the hips are where the feet would be
  const lay = (y: number) => skeleton((b.root = place(b.x, y, b.z, b.a, s * w, s * q, s * w)), b.pose, b.strike ? WEAPONS[b.strike.w].grip : WEAPONS[b.arms].grip);
  let f = lay(b.y + lift * s);
  // feet stay on the floor, and never go through it
  if (b.sunk < 0.3 && !b.held) {
    const low = Math.min(point(f.rShin, 0, -BONES.shin, 0)[1], point(f.lShin, 0, -BONES.shin, 0)[1]) - 0.075 * s - b.y;
    const flat = grounded(b) && !b.hop && !b.down && !running && b.pose.y < 0.02 && !diving, shift = flat ? -low : Math.max(0, -low); if (Math.abs(shift) > 0.004 && !b.down) f = lay(b.y + lift * s + shift);
  }
  b.frame = f; cloth(b, dt, time);
}
export const size = (b: Body) => (b.gone ? Math.max(0, 1 - b.gone * 2) : b.born < 1 ? Math.max(0.01, 1 + 2.7 * (b.born - 1) ** 3 + 1.7 * (b.born - 1) ** 2) : 1);
const LINK = 0.125, LINKS = 6;
/** The scarf: a chain that is tied at the neck and otherwise does what wind and speed make of it. */
function cloth(b: Body, dt: number, time: number) {
  const how = b.doll ? undefined : modelOf(b.look.figure)?.head.cloth, tail = how?.kind === "tail", top = how ? point(tail ? b.frame!.hips : b.frame!.chest, ...how.at) : point(b.frame!.chest, 0, BONES.chest - 0.02, -0.13), s = b.scarf; if (s.length !== LINKS || Math.hypot(s[0]![0] - top[0], s[0]![1] - top[1], s[0]![2] - top[2]) > 2.5) { b.scarf = Array.from({ length: LINKS }, (_, i) => [top[0], top[1] - i * LINK, top[2]] as V3); return; }
  const bx = -Math.sin(b.a), bz = -Math.cos(b.a), v = speed(b) + Math.abs(b.vy) * 0.3, blow = Math.min(1, 0.22 + v * 0.16), k = 1 - Math.exp(-dt * 13); s[0] = top;
  for (let i = 1; i < LINKS; i++) {
    const p = s[i - 1]!, wave = Math.sin(time * (3 + v * 1.7) - i * 1.1 + b.seed) * (0.12 + v * 0.03), want: V3 = [p[0] + (bx * (tail ? 0.55 - i * 0.05 : blow) + bz * wave) * LINK * 2, p[1] - (tail ? 0.35 - i * 0.32 + blow * 0.3 : 1.15 - blow) * LINK + Math.cos(time * 4 - i + b.seed) * 0.012 - (b.vy > 0 ? 0.04 : b.vy < 0 ? -0.05 : 0), p[2] + (bz * (tail ? 0.55 - i * 0.05 : blow) - bx * wave) * LINK * 2], q = s[i]!;
    for (let j = 0; j < 3; j++) q[j] = q[j]! + (want[j]! - q[j]!) * k; const d: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d) || 1; for (let j = 0; j < 3; j++) q[j] = p[j]! + (d[j]! / l) * LINK; if (q[1] < 0.05) q[1] = 0.05;
  }
}

// ───── what it is drawn with
export type Stuff = { kind?: number; c?: RGB; a?: number; made?: readonly number[]; mid?: RGB; edge?: RGB; art?: WebGLTexture | null; cut?: readonly number[] };
export type Show = (key: ShapeKey, m: Mat, s: Stuff) => void;
const plain = (c: RGB, gloss = 0.5): Stuff => ({ kind: STUFF.plain, c, made: [gloss, 0, 0] }), glowing = (c: RGB, a = 2): Stuff => ({ kind: STUFF.light, c, a });
const SHELL = plain(lin("#f3edff"), 1.1), DARK = plain(lin("#231537"), 0.7), CLOTH = plain(lin("#33214e"), 0.35), GLASS = plain(lin("#0a0414"), 3), GOLD: Stuff = { kind: STUFF.gold, c: lin("#ffc65c") }, STEEL: Stuff = { kind: STUFF.gold, c: lin("#dfe4ff") }, SACK = plain(lin("#b98a5e"), 0.2), SEAM = plain(lin("#5d3b2a"), 0.2), WHITE: RGB = [1, 1, 1];

/** A weapon in a hand, running along y. */
export function weapon(show: Show, w: WeaponKey, m: Mat, c: Colours) {
  const on = (key: ShapeKey, at: Mat, s: Stuff) => show(key, times(m, at), s), up = Math.PI;
  if (w === "katana") {
    on("rod", place(0, -0.25, 0, 0, 0.02, 0.37, 0.024), DARK); for (let i = 0; i < 3; i++) on("rod", place(0, -0.17 + i * 0.1, 0, 0, 0.0225, 0.03, 0.0265), plain(c.mid, 0.8)); on("bead", place(0, -0.25, 0, 0, 0.028), GOLD); on("tube", place(0, 0.115, 0, 0, 0.066, 0.018, 0.066), GOLD);
    on("edge", place(0, 0.13, 0, 0, 1, 0.98, 1, 0, up), STEEL); on("edge", place(0, 0.13, 0.017, 0, 1.25, 0.975, 0.3, 0, up), glowing(c.edge, 1.7));
  } else if (w === "hammer") {
    on("rod", place(0, -0.32, 0, 0, 0.027, 1.2, 0.027), DARK); on("rod", place(0, -0.12, 0, 0, 0.033, 0.24, 0.033), plain(c.core, 0.6)); on("bead", place(0, -0.33, 0, 0, 0.045), GOLD);
    on("slab", place(0, 0.98, 0, 0, 0.3, 0.32, 0.5), DARK); for (const s of [-1, 1]) { on("slab", place(0, 0.98, s * 0.27, 0, 0.36, 0.38, 0.12), GOLD); on("slab", place(0, 0.98, s * 0.325, 0, 0.25, 0.27, 0.05), glowing(c.edge, 1.4)); on("slab", place(s * 0.147, 0.98, 0, 0, 0.03, 0.1, 0.34), glowing(c.mid, 2)); } on("bead", place(0, 1.17, 0, 0, 0.06), GOLD);
  } else if (w === "scythe") {
    on("rod", place(0, -0.6, 0, 0, 0.022, 1.72, 0.022), DARK); on("rod", place(0, -0.08, 0, 0, 0.028, 0.2, 0.028), plain(c.core, 0.6)); on("rod", place(0, -0.52, 0, 0, 0.028, 0.16, 0.028), plain(c.core, 0.6)); on("cone", place(0, -0.6, 0, 0, 0.026, 0.1, 0.026, up), GOLD); on("bead", place(0, 1.1, 0, 0, 0.055), GOLD);
    on("moon", place(0, 1.12, 0, 0, 1.3, 1.25, 1.35), STEEL); on("moon", place(0, 1.105, 0, 0, 1.5, 1.22, 1.33), glowing(c.edge, 1.25));
  }
}
export type Dress = { /** Seen from its own eyes: then only arms, legs and what the hands hold are drawn. */ own?: boolean; show: Show; time: number; still: boolean; wear: (hat: HatKey, m: Mat, seed: number, c: Colours) => void; hat: HatKey | null; armed: boolean; /** The modelled figures, where they are drawn. */ cast?: Company | null };
/** Draws a body the way its skeleton lies. */
export function drawBody(b: Body, { show, time, still, wear, hat, armed, own, cast }: Dress) {
  const f = b.frame; if (!f) return;
  const c = colours(b.look.aura), doll = b.doll, on = (key: ShapeKey, m: Mat, at: Mat, s: Stuff) => show(key, times(m, at), s), ghost = b.safe > 0 && !b.strike && !still && Math.sin(time * 22) > 0.2;
  const coat = doll ? SACK : ghost ? glowing(c.edge, 0.9) : plain(c.core, 0.8), trim = doll ? SEAM : plain(c.mid, 0.8), shell = doll ? SACK : SHELL, dark = doll ? SEAM : DARK, cloth = doll ? SACK : CLOTH;
  // running, the limbs are gone for a blink and leave torn streaks behind
  const torn = !still && !b.strike && !b.down && (grounded(b) || b.go.wall) && !b.go.slide && b.dash <= 0 && speed(b) > RUNS && !b.seat && !own ? smear(b.phase) : 0;
  const model = !doll && cast && b.look.figure && cast.ready(b.look.figure) ? modelOf(b.look.figure) : undefined, golden = b.arms === "fists" && armed && (b.ready > 0 || !!b.strike);
  if (model) drawFigure(b, b.look.figure!, model, { piece: cast!.piece, sew: cast!.sew, show, time, still, ghost, torn, own, hat: !!hat, fists: golden });
  if (!own && !model) {
  on("slab", f.hips, place(0, 0.02, 0, 0, 0.31, 0.17, 0.215), cloth); on("slab", f.hips, place(0, 0.085, 0, 0, 0.325, 0.045, 0.232), doll ? SEAM : glowing(c.mid, 1.1));
  on("chest", f.chest, place(0, 0, 0), coat);
  if (doll) { for (const s of [-1, 1]) on("slab", f.chest, place(0, 0.26, 0.137, 0, 0.2, 0.035, 0.012, 0, s * 0.78), plain(lin("#e0457b"), 0.3)); }
  else {
    on("slab", f.chest, place(0, 0.2, 0.133, 0, 0.028, 0.4, 0.014), glowing(c.edge, 1.3)); for (const s of [-1, 1]) on("slab", f.chest, place(s * 0.115, 0.33, 0.134, 0, 0.1, 0.055, 0.016, 0, s * 0.2), dark); on("bead", f.chest, place(0, 0.36, 0.14, 0, 0.034, 0.034, 0.016), glowing(WHITE, 1.5));
    on("hood", f.chest, place(0, 0.47, -0.025, 0, 1.02, 0.95, 1.12), trim);
  }
  // the head
  on("skull", f.head, place(0, 0, 0), shell); for (const s of [-1, 1]) { on("tube", f.head, place(s * 0.168, 0.17, -0.005, 0, 0.062, 0.03, 0.062, 0, -s * Math.PI / 2), trim); if (!doll) on("tube", f.head, place(s * 0.19, 0.17, -0.005, 0, 0.034, 0.014, 0.034, 0, -s * Math.PI / 2), glowing(c.edge, 1.6)); }
  if (doll) for (const s of [-1, 1]) for (const r of [-1, 1]) on("slab", f.head, place(s * 0.07, 0.2, 0.172, 0, 0.075, 0.02, 0.012, 0, r * 0.78), b.down ? plain(lin("#e0457b"), 0.3) : SEAM);
  else {
    on("visor", f.head, place(0, 0.17, 0.133), GLASS);
    const shut = b.blink < 0 && !still ? 0.1 : 1, out = !!b.down?.out || b.held === "adrift", cross = b.strike || b.ready > 0 ? 0.32 : 0, m = b.mood?.k, happy = m === "laugh" || m === "party" || m === "cheer" || m === "heart", sad = m === "cry", wide = m === "wow" ? 1.35 : 1, side = Math.sin(time * 0.6 + b.seed * 3) * 0.01, eye = glowing(b.strike?.n === 9 ? WHITE : c.edge, 2.1);
    for (const s of [-1, 1]) {
      const x = s * 0.066 + side, z = 0.19;
      if (out) for (const r of [-1, 1]) on("slab", f.head, place(x, 0.175, z, 0, 0.075, 0.018, 0.012, 0, r * 0.78), eye);
      else if (happy) for (const r of [-1, 1]) on("slab", f.head, place(x + r * 0.019, 0.176, z, 0, 0.05, 0.018, 0.012, 0, -r * 0.75), eye);
      else on("slab", f.head, place(x, 0.176, z, 0, 0.05 * wide, 0.074 * shut * wide * (cross ? 0.62 : 1), 0.014, 0, cross ? s * cross : sad ? -s * 0.35 : 0), eye);
    }
  }
  }
  // arms and legs
  if (torn > 0.35) {
    const streak = (n: number): Stuff => ({ kind: STUFF.torn, c: n % 2 ? c.edge : WHITE, a: 1, made: [Math.floor(b.phase * 2) * 0.37 + n * 0.21, torn, 0] }), turn = b.phase * 9;
    on("shell", f.hips, place(0, -0.55, 0, turn, 0.82, 0.72, 0.95, 0.35), streak(0)); on("shell", f.hips, place(0, -0.28, 0.02, turn + 2, 0.66, 0.5, 0.86, 0.6), streak(1)); on("shell", f.chest, place(0, 0.02, 0, turn + 4, 0.7, 0.42, 0.8, 0.1), streak(2)); show("shell", place(b.x, b.y + 0.03, b.z, b.a + turn, 1.15, 0.09, 1.35), streak(3));
  } else if (!model) for (const [up, low, thigh, shin, s] of [[f.rUp, f.rLow, f.rThigh, f.rShin, -1], [f.lUp, f.lLow, f.lThigh, f.lShin, 1]] as const) {
    if (!own) on("arm", up, place(0, 0, 0), dark); if (!own) on("slab", up, place(0, 0.0, 0, 0, 0.18, 0.09, 0.19), coat); on("arm", low, place(0, 0, 0, 0, 1.04, 0.86, 1.04), shell); if (!doll) on("slab", low, place(0, -0.2, 0, 0, 0.182, 0.028, 0.192), glowing(c.mid, 1.4));
    if (own) continue;
    on("leg", thigh, place(0, 0, 0), cloth); on("leg", shin, place(0, 0, 0, 0, 0.97, 0.88, 0.97), cloth); if (!doll) on("slab", shin, place(s * 0.09, -0.12, 0, 0, 0.02, 0.2, 0.05), glowing(c.mid, 1.1));
    // near the floor a foot lies flat, in the air it follows the leg
    const ankle = point(shin, 0, -BONES.shin, 0), k = b.down || b.held ? 0 : Math.min(1, Math.max(0, 1 - (ankle[1] - b.y - 0.1) / 0.16)), g = f.hips, mixed = (i: number, y: number) => shin[i]! * (1 - k) + y * k;
    const foot = limb(ankle, [ankle[0] - mixed(4, 0), ankle[1] - mixed(5, 1), ankle[2] - mixed(6, 0)], [mixed(8, g[8]!), mixed(9, 0), mixed(10, g[10]!)]), z = size(b);
    const small = times(foot, place(0, 0, 0, 0, z)); on("foot", small, place(0, -0.008, 0.045), shell); on("slab", small, place(0, -0.062, 0.05, 0, 0.215, 0.03, 0.335), doll ? SEAM : glowing(c.edge, 1.2)); on("slab", small, place(0, 0.02, 0.17, 0, 0.16, 0.05, 0.07), trim);
  }
  if (torn <= 0.35 && !model) for (const low of [f.rLow, f.lLow]) { const s = b.arms === "fists" && armed && (b.ready > 0 || b.strike) ? 1.5 : 1, m = times(low, place(0, -BONES.fore, 0, 0, s)); on("fist", m, place(0, 0, 0), s > 1 ? GOLD : dark); if (s > 1) on("slab", m, place(0, -0.03, 0, 0, 0.165, 0.02, 0.176), glowing(c.edge, 2.4)); }
  // the scarf
  if (!doll && !own && !model) for (let i = 1; i < b.scarf.length; i++) { const p = b.scarf[i - 1]!, q = b.scarf[i]!, z = size(b), m = limb(p, q, [Math.sin(b.a), 0.2, Math.cos(b.a)]); show("slab", times(m, place(0, -LINK / 2, 0, 0, (0.17 - i * 0.012) * z, LINK * 1.22 * z, 0.035 * z)), i === b.scarf.length - 1 ? glowing(c.edge, 1.1) : plain(i % 2 ? c.mid : c.core, 0.5)); }
  // the weapon: in the hand while it is needed, on the back otherwise
  if (armed && !doll && b.arms !== "fists") { const w = b.strike?.w ?? b.arms, out = b.ready > 0 || b.strike; if (out) { if (torn <= 0.35) weapon(show, w, times(f.hand, place(0, 0, 0, 0, size(b))), c); } else if (!own) weapon(show, w, times(times(f.chest, place(w === "katana" ? 0.24 : 0.2, w === "scythe" ? 0.42 : 0.5, -0.19, 0, 0.9, 0.9, 0.9, 0, 2.5)), place(0, w === "scythe" ? -0.1 : 0, 0, w === "katana" ? 0 : -Math.PI / 2)), c); }
  if (own) return;
  if (hat) wear(hat, times(f.head, place(0, 0.13, -0.005, 0, 0.265)), b.seed, c);
  // out cold: stars go round
  if (b.down?.out && b.down.lies > 0) { const h = point(f.head, 0, 0.2, 0); for (let i = 0; i < 4; i++) { const a = time * 5 + (i / 4) * Math.PI * 2; show("bead", place(h[0] + Math.cos(a) * 0.36, h[1] + 0.32 + Math.sin(a * 2) * 0.04, h[2] + Math.sin(a) * 0.36, 0, 0.05), i % 2 ? GOLD : glowing(c.edge, 2)); } }
}
