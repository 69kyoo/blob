import type { Program, V3 } from "../world/engine";
import { ISLAND } from "../world/places";
import { FULL, GREAT, heal, moveOf, RANGE, reached, strikePose, WEAPON_KEYS, WEAPONS, type Blow, type Move, type WeaponKey } from "./arms";
import { colours, DASH, lin, newBody, RISE, type Body, type RGB } from "./body";
import { ease, point, skeleton } from "./figure";
import { TRAIL_FRAG, TRAIL_VERT, VOID_FRAG, VOID_VERT } from "./fight-shaders";
import { airborne, DASHES, mayDash, under } from "./moves";
import { place } from "./shapes";

// Play fights on the floor. Whoever strikes says so; whoever is struck decides whether it met them and says how they are.
// Nobody is hurt for long, no coins are at stake, and those who sit at a game or don't want to fight can't be touched.
const TAU = Math.PI * 2, WHITE: RGB = [1, 1, 1], GOLD: RGB = lin("#ffc65c");
const mix = (a: number, b: number, k: number) => a + (b - a) * k, clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export type Sounds = { swing: (w: WeaponKey, last: boolean) => void; blow: (w: WeaponKey, hard: boolean) => void; dash: () => void; out: () => void; great: (w: WeaponKey) => void; draw: () => void };
type Context = {
  self: Body; people: Map<string, Body>; time: () => number; still: () => boolean; tame: () => boolean;
  spark: (b: { x: number; y: number; z: number; vx?: number; vy?: number; vz?: number; for?: number; size?: number; c: RGB; kind?: number; spin?: number; fall?: number; floor?: boolean }) => void;
  some: (n: number) => number; wave: (x: number, y: number, z: number, r: number, long: number, c: RGB, tilt?: number) => void; ring: (x: number, z: number, c: RGB, n?: number, v?: number) => void;
  jolt: (hard: number, x?: number, y?: number) => void; stir: (x: number, y: number, z: number, power: number) => void; punch: (hard: number) => void; clear: (b: { x: number; z: number }) => void;
  /** The own dash set off that way. */
  dashed: (a: number) => void; ready: () => boolean; send: (b: Blow) => void; sound: Sounds;
  /** Someone was knocked out: by whom, with what. */
  out: (who: string, by: string, w: WeaponKey) => void;
  /** My blow met so many, one after the other. */
  met: (n: number) => void;
};
/** When a great move takes hold of those around, for each weapon; before that one can still run. */
const HOLD: Record<WeaponKey, number> = { fists: 2.85, katana: 1.05, hammer: 2.5, scythe: 1.9 };
type Finale = { by: Body; w: WeaponKey; t: number; at: V3; from: V3; a: number; caught: Map<Body, { r: number; a: number; y: number }>; blown: boolean; seen: Set<number>; tint: RGB; tint2: RGB };
type Trail = { pts: { a: V3; b: V3; at: number; u: number }[]; c: RGB; long: number; seed: number };
const MOSTV = 7000, RANGE_CAUGHT = RANGE;
/** Partners to try things out on. Everyone has their own; they always stand where they stood. */
const DOLLS: [number, number, number][] = [[-5.2, 4.7, 0.75], [-6.9, 6.0, 1.15], [-4.2, 6.6, 0.4]];
export const RING: [number, number, number] = [-5.4, 5.8, 2.75];

export function createFight(x: Context) {
  const { self, people } = x, dolls = DOLLS.map(([px, pz, a], i) => { const b = newBody(`doll${i}`, { name: "", aura: "eclipse", hat: null, trail: null }, px, pz); b.a = a; b.doll = true; b.born = 1; return b; });
  const trails: Trail[] = []; let finale: Finale | null = null, dark = 0, last = new Map<string, { at: number; great: number }>(), streak = 0, streakLeft = 0, power = 0, spent = -1, wait = 0, rest = 0, way = 0, flash = 0;
  const everyone = () => [...people.values(), ...dolls], still = x.still;
  const open = (b: Body) => !b.seat && !b.down && !b.held && b.safe <= 0 && b.dash <= 0 && !b.peace && !b.gone && b.born >= 1 && !b.hop && !(b === self && !x.ready());
  const loose = (b: Body) => !b.seat && !b.down && !b.held && !b.hop && !b.gone && b.dash <= 0, free = (b: Body) => loose(b) && !b.peace, level = (a: Body, b: Body) => Math.abs(a.y - b.y) < 1.5;
  const chest = (b: Body): V3 => (b.frame ? point(b.frame.chest, 0, 0.22, 0) : [b.x, b.y + 1, b.z]);

  // ───── striking
  function begin(b: Body, w: WeaponKey, n: number, a: number) { b.go.wall = null; b.go.slide = b.go.flip = 0; b.vy = Math.max(b.vy * 0.3, -1); b.arms = w; b.strike = { w, n, t: 0, a, hit: false, more: false, from: { x: b.x, z: b.z } }; b.a = a; b.ready = 5; b.mood = null; b.hurt = null; b.vx = b.vz = 0; if (b === self || near(b)) (n === GREAT ? x.sound.great(w) : x.sound.swing(w, !!moveOf(w, n)!.launch)); }
  const near = (b: Body) => Math.hypot(b.x - self.x, b.z - self.z) < 14;
  /** The one a blow would go for: close, and roughly where one looks. */
  function aim(far: number): Body | null { let best: Body | null = null, least = 9; for (const b of everyone()) if (b !== self && open(b) && level(b, self)) { const dx = b.x - self.x, dz = b.z - self.z, d = Math.hypot(dx, dz); if (d > far) continue; const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - self.a), Math.cos(Math.atan2(dx, dz) - self.a))), s = d * 0.5 + off * (d < 1.6 ? 0.5 : 1.5); if (off < 2.2 && s < least) { least = s; best = b; } } return best; }
  function strike() {
    const s = self.strike; if (s) { const m = moveOf(s.w, s.n)!; if (s.n !== GREAT && s.t > m.hit * 0.5) s.more = true; return; }
    if (!free(self) || !x.ready() || wait > 0) return;
    const w = self.arms, n = self.chain.left > 0 ? self.chain.n % WEAPONS[w].moves.length : 0; go(w, n);
  }
  function go(w: WeaponKey, n: number) {
    const m = moveOf(w, n)!, t = aim(m.reach + 1.6), a = t ? Math.atan2(t.x - self.x, t.z - self.z) : self.a; begin(self, w, n, a);
    // the fuller the floor, the more a message costs; then the rows come slower
    wait = Math.max(0, people.size - 4) * 0.12; const r = (v: number) => Math.round(v * 100) / 100; x.send({ k: "s", w: WEAPON_KEYS.indexOf(w), n, x: r(self.x), z: r(self.z), a: r(a) });
  }
  const canGreat = () => power >= 1 && !finale && !self.strike && free(self) && x.ready() && self.y < 0.1 && self.vy <= 0;
  /** A great move fills nothing, and the others only see the next one 11 seconds after the last. */
  const gain = (n: number) => { if (x.time() > spent) power = Math.min(1, power + n); };
  function great() { if (!canGreat()) return false; power = 0; spent = x.time() + 11.2; self.vx = self.vz = 0; go(self.arms, GREAT); return true; }
  function dodge(dx: number, dz: number) {
    if (!loose(self) || !x.ready() || self.strike?.n === GREAT || rest > 0 || !mayDash(self)) return; const l = Math.hypot(dx, dz), a = l > 0.1 ? Math.atan2(dx, dz) : self.a; self.strike = null; if (airborne(self)) self.go.dashes = 0; way = a; hop(self, a); rest = DASHES.rest; x.dashed(a); x.sound.dash(); x.send({ k: "d", a: Math.round(a * 100) / 100 });
  }
  function hop(b: Body, a: number) { b.go.wall = null; b.go.slide = b.go.flip = 0; b.vy = 0; b.dash = DASH; b.a = a; b.safe = Math.max(b.safe, DASH + 0.08); b.ready = Math.max(b.ready, 2); const c = colours(b.look.aura); for (let i = 0; i < x.some(14); i++) x.spark({ x: b.x + (Math.random() - 0.5) * 0.5, y: b.y + 0.2 + Math.random() * 1.1, z: b.z + (Math.random() - 0.5) * 0.5, vx: Math.sin(a) * 4 * Math.random(), vz: Math.cos(a) * 4 * Math.random(), for: 0.35, size: 0.24, c: c.edge }); }

  // ───── being struck
  function sparks(b: Body, w: WeaponKey, a: number, hard: boolean, c: RGB) {
    const [px, py, pz] = chest(b), n = x.some(hard ? 70 : 30);
    for (let i = 0; i < n; i++) { const s = a + (Math.random() - 0.5) * 1.7, v = (hard ? 11 : 7) * (0.25 + Math.random()); x.spark({ x: px, y: py, z: pz, vx: Math.sin(s) * v, vy: (Math.random() - 0.35) * v * 0.7, vz: Math.cos(s) * v, for: 0.22 + Math.random() * 0.35, size: 0.1 + Math.random() * 0.2, c: i % 3 ? c : WHITE, fall: 7 }); }
    x.spark({ x: px, y: py, z: pz, for: 0.16, size: hard ? 2.6 : 1.5, c: WHITE }); x.spark({ x: px, y: py, z: pz, for: 0.3, size: hard ? 3.4 : 1.9, c }); x.wave(px, py, pz, hard ? 3.4 : 1.7, hard ? 0.42 : 0.26, c, 0.5 + Math.random()); if (hard && w === "hammer") x.ring(px, pz, c, 40, 8);
  }
  /** What everyone sees at once when a blow lands; how it ends is for the one who was struck to say. */
  function flinch(b: Body, by: Body, w: WeaponKey, m: Move, a: number) {
    const hard = !!m.launch, c = colours(by.look.aura).edge; sparks(b, w, a, hard, c); b.hurt = { t: 0.34, k: hard ? 2 : by.strike?.n ?? 0 }; b.squash = -0.12; b.since = 0; b.mood = null;
    if (!still()) { by.stop = b.stop = hard ? 0.11 : 0.06; }
    if (by === self || b === self) { x.jolt(hard ? 0.95 : 0.6, Math.cos(a) * (hard ? 4 : 2) * (Math.random() < 0.5 ? 1 : -1), hard ? 3 : 1.2); x.punch(hard ? 0.3 : 0.12); if (hard) x.stir(b.x, 1, b.z, 0.8); }
    if (near(b)) x.sound.blow(w, hard);
  }
  function throwDown(b: Body, a: number, out: boolean, far = 7) { b.strike = null; b.hurt = null; b.held = null; b.mood = null; b.a = a + Math.PI; b.down = { t: 0, out, lies: -1 }; b.vy = out ? 7.6 : 5.2; b.y = Math.max(b.y, b.base + 0.05); b.go.wall = null; b.go.slide = b.go.flip = 0; b.pushX = Math.sin(a) * far; b.pushZ = Math.cos(a) * far; b.vx = b.vz = 0; b.stop = still() ? 0 : out ? 0.16 : 0.08; }
  function knocked(b: Body, by: Body, w: WeaponKey, a: number) { throwDown(b, a, true, w === "hammer" ? 9 : 7); b.hp = 0; if (near(b)) x.sound.out(); if (b === self || by === self) { x.punch(0.55); x.jolt(1.15, 0, 5); } x.out(b.id, by.id, w); if (by === self) gain(0.34); }
  /** I, or a doll of mine, was struck. */
  function take(b: Body, by: Body, w: WeaponKey, m: Move, a: number) {
    b.hp = Math.max(0, b.hp - m.dmg); b.since = 0; const out = b.hp <= 0; if (b === self) { gain(m.dmg / 260); streak = 0; }
    if (out) knocked(b, by, w, a); else if (m.launch) throwDown(b, a, false, 5); else { b.pushX = Math.sin(a) * 3; b.pushZ = Math.cos(a) * 3; if (b.strike && b.strike.n !== GREAT) b.strike = null; }
    if (b === self) x.send({ k: "h", by: by.id, hp: Math.round(b.hp), a: Math.round(a * 100) / 100, ...(m.launch ? { l: 1 as const } : {}) });
  }
  function land(b: Body) {
    const s = b.strike!, m = moveOf(s.w, s.n)!; if (s.n === GREAT) return; const own = b === self, seen = { x: b.x, z: b.z, a: s.a }; let n = 0;
    for (const t of everyone()) { if (t === b || !open(t) || !level(t, b) || !reached(m, seen, t, t === self && !own ? 0.25 : 0)) continue; const a = Math.atan2(t.x - b.x, t.z - b.z); n++; flinch(t, b, s.w, m, a); if (t === self || (t.doll && (own || near(b)))) take(t, b, s.w, m, a); }
    if (own && n) { streak += n; streakLeft = 2.2; gain((n * m.dmg) / 190); x.met(streak); }
    if (m.slam && b.y < 0.5) { const px = b.x + Math.sin(s.a) * 1.5, pz = b.z + Math.cos(s.a) * 1.5, c = colours(b.look.aura); x.ring(px, pz, c.edge, 60, 9); x.wave(px, 0.12, pz, 5, 0.5, c.mid); x.wave(px, 0.3, pz, 3, 0.35, WHITE); for (let i = 0; i < x.some(34); i++) x.spark({ x: px, y: 0.1, z: pz, vx: (Math.random() - 0.5) * 7, vy: 3 + Math.random() * 6, vz: (Math.random() - 0.5) * 7, for: 0.9, size: 0.14, c: i % 2 ? GOLD : c.edge, fall: 14, floor: true }); if (near(b)) { x.jolt(own ? 1.1 : 0.6, 0, -4); x.stir(px, 0.2, pz, 1.1); if (!n) x.sound.blow("hammer", true); } }
  }

  // ───── the great moves
  function raise(b: Body) {
    const s = b.strike!, a = s.a, far = s.w === "katana" ? 3.4 : s.w === "scythe" ? 3 : 3.8, at = { x: b.x + Math.sin(a) * far, z: b.z + Math.cos(a) * far }; x.clear(at); const c = colours(b.look.aura);
    finale = { by: b, w: s.w, t: 0, at: [at.x, s.w === "hammer" ? 0.25 : s.w === "katana" ? 1.05 : 1.45, at.z], from: [b.x, 0, b.z], a, caught: new Map(), blown: false, seen: new Set(), tint: s.w === "fists" ? lin("#7f9dff") : s.w === "hammer" ? lin("#ff6a2a") : c.mid, tint2: s.w === "fists" ? lin("#4a35d8") : s.w === "hammer" ? lin("#7a1030") : s.w === "katana" ? lin("#7fe8ff") : lin("#5a2bd8") };
  }
  /** So many seconds into it, once. */
  const once = (f: Finale, at: number, n: number, act: () => void) => { if (f.t >= at && !f.seen.has(n)) { f.seen.add(n); act(); } };
  function play(dt: number) {
    const f = finale; if (!f) { dark = Math.max(0, dark - dt * 1.5); return; }
    f.t += dt; const m = WEAPONS[f.w].finale, t = f.t, b = f.by, watching = near(b) || f.caught.has(self); b.safe = Math.max(b.safe, 0.4);
    if (f.w === "hammer") { b.y = t < 0.5 ? 0 : t < 1.1 ? ease((t - 0.5) / 0.6) * 4.4 : t < 2.95 ? 4.4 + Math.sin(t * 3) * 0.08 : 4.4 * (1 - clamp((t - 2.95) / 0.25)) ** 1; b.vy = 0; if (t > 2.95 && t < 3.22) { const k = clamp((t - 2.95) / 0.25); b.x = mix(f.from[0], f.at[0] - Math.sin(f.a) * 1.3, k); b.z = mix(f.from[2], f.at[2] - Math.cos(f.a) * 1.3, k); } }
    if (f.w === "katana" && t > 1.0 && t < 1.2) { const k = ease((t - 1.0) / 0.16), to = { x: f.at[0] + Math.sin(f.a) * 3.6, z: f.at[2] + Math.cos(f.a) * 3.6 }; x.clear(to); b.x = mix(f.from[0], to.x, k); b.z = mix(f.from[2], to.z, k); }
    once(f, 0.12, 1, () => { if (watching) x.jolt(0.5, 0, -2); });
    once(f, HOLD[f.w], 2, () => {
      const mid = { x: f.at[0], z: f.at[2] }; for (const p of everyone()) if (p !== b && open(p) && p.y < 2.4 && Math.hypot(p.x - mid.x, p.z - mid.z) < RANGE_CAUGHT * 0.86) { f.caught.set(p, { r: Math.max(0.7, Math.hypot(p.x - mid.x, p.z - mid.z)), a: Math.atan2(p.x - mid.x, p.z - mid.z), y: p.seed % 1 }); p.strike = null; p.mood = null; p.vx = p.vz = 0; p.ready = 0; if (p === self) x.send({ k: "h", by: b.id, hp: Math.round(p.hp), a: 0, c: 1 }); }
      if (watching) { x.jolt(0.9, 3, 2); x.stir(f.at[0], 1, f.at[2], 1.2); }
    });
    // what becomes of those it caught
    if (!f.blown) for (const [p, o] of f.caught) {
      if (f.w === "fists") { p.held = "adrift"; const k = ease((t - HOLD.fists) / 0.8), end = ease((t - 4.25) / 0.4); o.a += dt * (1.2 + k * 2.2 + end * 9); const r = mix(mix(o.r, 1.9 + o.y * 0.9, k), 0.25, end); p.x = f.at[0] + Math.sin(o.a) * r; p.z = f.at[2] + Math.cos(o.a) * r; p.y = mix(0, 1.0 + o.y * 0.8 + Math.sin(t * 2 + o.y * 9) * 0.2, k); }
      else if (f.w === "scythe") { p.held = "lifted"; p.y = ease((t - 1.9) / 0.8) * (0.45 + o.y * 0.4); }
      else { p.held = "still"; if (f.w === "katana") p.stop = 0.1; }
      p.vy = 0; p.tx = p.x; p.tz = p.z;
    }
    if (f.w === "hammer") once(f, 3.2, 3, () => { if (watching) { x.jolt(1.8, 0, -9); x.stir(f.at[0], 0.2, f.at[2], 1.6); } });
    if (f.w === "katana") once(f, 1.04, 3, () => { if (watching) x.jolt(0.8, 6, 0); });
    if (f.w === "scythe") once(f, 2.4, 3, () => { if (watching) x.jolt(1, -7, 1); });
    if (t >= m.hit && !f.blown) {
      f.blown = true; flash = still() ? 0 : 1; if (watching) { x.jolt(1.9, (Math.random() - 0.5) * 6, 8); x.stir(...f.at, 1.7); }
      for (const [p] of f.caught) { const a = Math.atan2(p.x - f.at[0], p.z - f.at[2]); p.held = null; if (p === self || p.doll) { p.safe = 0; take(p, b, f.w, m, a); } else throwDown(p, a, true, 8); }
      if (b === self && f.caught.size) { streak += f.caught.size; streakLeft = 2.5; x.met(streak); }
      const c = colours(b.look.aura), n = x.some(260); for (let i = 0; i < n; i++) { const a = Math.random() * TAU, u = Math.random(), v = 6 + Math.random() * 13; x.spark({ x: f.at[0], y: 0.6, z: f.at[2], vx: Math.cos(a) * v * (1 - u * 0.6), vy: u * v, vz: Math.sin(a) * v * (1 - u * 0.6), for: 0.8 + Math.random() * 1.4, size: 0.14 + Math.random() * 0.26, c: i % 3 === 0 ? WHITE : i % 3 === 1 ? GOLD : c.edge, fall: 5, floor: i % 2 === 0 }); }
    }
    flash = Math.max(0, flash - dt * 3.4);
    const rise = clamp((t - 0.35) / 0.55), fall = clamp((m.long - t) / 1.2); dark = still() ? 0 : ease(rise) * ease(fall);
    // they left, fell out of the net, or it is over
    if (t > m.long || (!people.has(b.id) && !b.doll)) { for (const [p] of f.caught) { p.held = null; if (!f.blown && p.y > 0) p.vy = 0; } b.y = Math.min(b.y, 0.5); finale = null; }
  }

  // ───── every frame
  function edge(b: Body, w: WeaponKey, n: number, t: number, a: number): { a: V3; b: V3 } {
    const p = strikePose(w, n, t), f = skeleton(place(b.x, b.y + 0.07 + 0.075, b.z, a), p, WEAPONS[w].grip), [e0, e1] = WEAPONS[w].edge;
    if (w === "fists") { const left = n === 0 || n === 2, h = point(left ? f.lLow : f.rLow, 0, -0.28, 0), k = point(left ? f.lLow : f.rLow, 0, -0.42, 0); return { a: [h[0], h[1] - 0.09, h[2]], b: [k[0], k[1] + 0.13, k[2]] }; }
    if (w === "scythe") return { a: point(f.hand, 0, e1 * 0.95, 0.1), b: point(f.hand, 0, e1 * 0.62, 0.92) };
    return { a: point(f.hand, 0, e0, 0), b: point(f.hand, 0, e1, w === "hammer" ? 0.2 : 0) };
  }
  function advance(b: Body, dt: number) {
    b.stop = Math.max(0, b.stop - dt); const d = b.stop > 0 ? dt * 0.06 : dt; b.ready = Math.max(0, b.ready - d); b.safe = Math.max(0, b.safe - d); b.since += dt; b.hp = b.down ? b.hp : heal(b.hp, b.since, dt); b.chain.left = Math.max(0, b.chain.left - d);
    if (b.hurt && (b.hurt.t -= d) <= 0) b.hurt = null;
    const s = b.strike;
    if (s) {
      const m = moveOf(s.w, s.n)!, was = s.t; s.t += d; b.a = s.a; b.ready = 5;
      if (s.n === GREAT && !finale && was === 0) raise(b);
      // it carries the one who strikes forward, but not through the other
      if (s.n !== GREAT && was < m.hit) { let v = m.lunge / m.hit; for (const t of everyone()) if (t !== b && !t.down && !t.gone && Math.hypot(t.x - b.x - Math.sin(s.a) * 0.4, t.z - b.z - Math.cos(s.a) * 0.4) < 0.85) v = 0; b.x += Math.sin(s.a) * v * d; b.z += Math.cos(s.a) * v * d; x.clear(b); b.tx = b.x; b.tz = b.z; }
      if (s.t > m.trail[0] && was < m.trail[1] && !still()) {
        let tr = trails.find((q) => q.seed === seedOf(b, s.n) && x.time() - (q.pts.at(-1)?.at ?? -9) < 0.09); if (!tr) trails.push((tr = { pts: [], c: s.n === GREAT ? WHITE : colours(b.look.aura).edge, long: s.n === GREAT ? 0.6 : m.launch ? 0.38 : 0.27, seed: seedOf(b, s.n) }));
        const t0 = Math.max(was, m.trail[0]), t1 = Math.min(s.t, m.trail[1]), steps = Math.max(1, Math.ceil((t1 - t0) / 0.006)); for (let i = 1; i <= steps && tr.pts.length < 220; i++) { const t = mix(t0, t1, i / steps); tr.pts.push({ ...edge(b, s.w, s.n, t, s.a), at: x.time() - (s.t - t) , u: (t - m.trail[0]) / (m.trail[1] - m.trail[0]) }); }
      }
      if (!s.hit && s.t >= m.hit) { s.hit = true; land(b); }
      if (b.strike === s) { const n = (s.n + 1) % WEAPONS[s.w].moves.length; if (b === self && s.more && s.n !== GREAT && s.t > m.hit + (m.long - m.hit) * (m.launch ? 0.8 : 0.42) && wait <= 0) { b.strike = null; go(s.w, n); } else if (s.t >= m.long) { b.strike = null; b.chain = { n, left: 0.7 }; } }
    }
    if (b.dash > 0) { b.dash = Math.max(0, b.dash - d); const a = b === self ? way : b.a; b.x += Math.sin(a) * DASHES.v * d; b.z += Math.cos(a) * DASHES.v * d; x.clear(b); b.tx = b.x; b.tz = b.z; b.vx = Math.sin(a) * DASHES.keep; b.vz = Math.cos(a) * DASHES.keep; if (b.dash <= 0 && b === self) b.go.flow = 1; }
    if (b.pushX || b.pushZ) { const k = Math.exp(-d * (b.y > b.base + 0.03 ? 0.9 : 8)); b.x += b.pushX * d; b.z += b.pushZ * d; b.pushX *= k; b.pushZ *= k; if (Math.hypot(b.pushX, b.pushZ) < 0.15) b.pushX = b.pushZ = 0; x.clear(b); b.tx = b.x; b.tz = b.z; }
    if (b.down) {
      const o = b.down; o.t += d; b.vx = b.vz = 0; if (o.lies < 0) { b.vy -= 19 * d; b.base = under(b.x, b.z, b.y); b.y += b.vy * d; if (b.y <= b.base && b.vy < 0) { b.y = b.base; if (o.out && o.t < 1.1 && b.vy < -5) { b.vy = 2.6; b.y += 0.04; if (near(b)) x.jolt(0.35, 0, -1.5); x.ring(b.x, b.z, colours(b.look.aura).edge, 16, 3); } else { o.lies = 0; b.vy = 0; } } }
      else { o.lies += d; if (o.lies > (o.out ? 1.9 : 0.35) + RISE) { b.down = null; if (o.out) { b.hp = FULL; b.safe = 2.2; } else b.safe = 0.5; } }
    }
  }
  const seedOf = (b: Body, n: number) => (b.seed * 7.3 + n * 1.9 + Math.floor((b.strike?.from.x ?? 0) * 10) * 0.13) % 50;
  function step(dt: number) {
    wait = Math.max(0, wait - dt); rest = Math.max(0, rest - dt); if ((streakLeft -= dt) <= 0 && streak) { streak = 0; x.met(0); }
    for (const b of everyone()) advance(b, dt);
    dolls.forEach((b, i) => { const [px, pz, a] = DOLLS[i]!; b.squash *= Math.exp(-dt * 8); if (b.blink-- < 0) b.blink = 200; if (b.down || b.held || b.strike || b.y > 0) return; const dx = px - b.x, dz = pz - b.z, d = Math.hypot(dx, dz); if (d > 0.12 && !b.hurt && b.since > 1.2) { const v = Math.min(2.2, d * 3); b.vx = (dx / d) * v; b.vz = (dz / d) * v; b.x += b.vx * dt; b.z += b.vz * dt; b.a += near1(Math.atan2(dx, dz) - b.a) * (1 - Math.exp(-dt * 9)); } else { b.vx = b.vz = 0; if (b.since > 1.2) b.a += near1(a - b.a) * (1 - Math.exp(-dt * 5)); } });
    play(dt); const now = x.time(); for (let i = trails.length - 1; i >= 0; i--) if (now - (trails[i]!.pts.at(-1)?.at ?? -9) > trails[i]!.long) trails.splice(i, 1);
  }
  const near1 = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));

  // ───── what the others say
  function heard(id: string, m: Blow) {
    const b = people.get(id); if (!b || b === self) return; const now = performance.now(), l = last.get(id) ?? { at: 0, great: -1e9 };
    if (m.k === "d") { if (!b.down && !b.seat && now - l.at > 200) { b.strike = null; hop(b, m.a); } return; }
    if (m.k === "s") {
      // not faster than a hand can, not from the other end of the floor, and a great move only now and then
      if (now - l.at < 140 || (m.n === GREAT && now - l.great < 11000) || Math.hypot(m.x - b.x, m.z - b.z) > 5 || (m.n === GREAT && finale)) return; last.set(id, { at: now, great: m.n === GREAT ? now : l.great });
      if (b.seat || b.held) return; b.down = null; b.hop = null; b.x = b.tx = m.x; b.z = b.tz = m.z; begin(b, WEAPON_KEYS[m.w]!, m.n, m.a); return;
    }
    const by = people.get(m.by); b.since = 0; if (m.c) { if (finale && !finale.blown) finale.caught.has(b) || finale.caught.set(b, { r: 2, a: Math.random() * TAU, y: Math.random() }); return; }
    const out = m.hp <= 0; b.hp = m.hp; if (by === self) gain(0.03);
    if (out) { if (!by) return; const w = by.arms; if (b.down?.out && b.down.lies < 1.9) { x.out(b.id, by.id, w); if (by === self) gain(0.34); } else knocked(b, by, w, m.a); }
    else if (m.l && !b.down) throwDown(b, m.a, false, 5); else if (!m.l) { b.pushX = Math.sin(m.a) * 2; b.pushZ = Math.cos(m.a) * 2; if (b.strike?.n !== GREAT) b.strike = null; }
  }

  // ───── drawing
  let trailP: Program, voidP: Program, vao: WebGLVertexArrayObject | null = null, buffer: WebGLBuffer | null = null; const strip = new Float32Array(MOSTV * 10);
  function build(g: WebGL2RenderingContext, program: (vs: string, fs: string) => Program) {
    trailP = program(TRAIL_VERT, TRAIL_FRAG); voidP = program(VOID_VERT, VOID_FRAG);
    g.bindVertexArray((vao = g.createVertexArray())); g.bindBuffer(g.ARRAY_BUFFER, (buffer = g.createBuffer())); g.bufferData(g.ARRAY_BUFFER, strip.byteLength, g.DYNAMIC_DRAW);
    for (const [i, n, at] of [[0, 3, 0], [1, 4, 12], [2, 3, 28]] as const) { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, n, g.FLOAT, false, 40, at); } g.bindVertexArray(null);
  }
  function drawTrails(g: WebGL2RenderingContext, common: (p: Program) => void) {
    let n = 0; const now = x.time(), put = (p: V3, u: number, v: number, age: number, s: number, c: RGB) => { strip.set([p[0] + ISLAND[0], p[1] + ISLAND[1], p[2] + ISLAND[2], u, v, age, s, ...c], n++ * 10); };
    for (const t of trails) for (let i = 1; i < t.pts.length && n < MOSTV - 6; i++) { const p = t.pts[i - 1]!, q = t.pts[i]!, a = clamp((now - p.at) / t.long), b = clamp((now - q.at) / t.long); if (a >= 1 && b >= 1) continue; put(p.a, p.u, 0, a, t.seed, t.c); put(p.b, p.u, 1, a, t.seed, t.c); put(q.a, q.u, 0, b, t.seed, t.c); put(q.a, q.u, 0, b, t.seed, t.c); put(p.b, p.u, 1, a, t.seed, t.c); put(q.b, q.u, 1, b, t.seed, t.c); }
    if (!n) return; common(trailP); g.bindVertexArray(vao); g.bindBuffer(g.ARRAY_BUFFER, buffer); g.bufferSubData(g.ARRAY_BUFFER, 0, strip.subarray(0, n * 10)); g.drawArrays(g.TRIANGLES, 0, n);
  }
  /** Where the light stands that the shadows are lit by, and its colour. */
  function lamp(): { at: V3; c: RGB } {
    const f = finale; if (!f) return { at: [0, 5, 0], c: WHITE }; const t = f.t, hot: RGB = [1.6, 1.15, 0.62];
    if (f.w === "fists") { const s = sunAt(f); return t < 2.9 ? { at: s.at, c: s.r > 0.02 ? hot : mixed(f.tint, 0.8) } : t < 4.3 ? { at: f.at, c: [1.1, 1.1, 1.7] } : { at: f.at, c: hot }; }
    if (f.w === "hammer") { const s = sunAt(f); return { at: t < 3.2 ? s.at : f.at, c: [1.9, 0.75, 0.3] }; }
    if (f.w === "katana") return { at: [f.at[0], 1.6, f.at[2]], c: f.blown ? [1.6, 1.6, 1.9] : f.tint2 }; return { at: [f.at[0] + Math.sin(f.a) * 30, 14, f.at[2] + Math.cos(f.a) * 30], c: mixed(f.tint, 1.4) };
  }
  const mixed = (c: RGB, k: number): RGB => [c[0] * k + 0.15, c[1] * k + 0.15, c[2] * k + 0.15];
  function sunAt(f: Finale): { at: V3; r: number; bright: number } {
    const t = f.t, h = f.by.frame ? point(f.by.frame.hand, 0, 0, 0) : f.at;
    if (f.w === "fists") { if (t < 2.4) { const k = ease((t - 0.7) / 1.3); return { at: [h[0], h[1] + 0.1 + k * 0.24, h[2]], r: 0.03 + 0.24 * k + Math.sin(t * 31) * 0.008, bright: clamp((t - 0.6) * 1.4) }; } const k = clamp((t - 2.4) / 0.45); return k < 1 ? { at: [mix(h[0], f.at[0], k), mix(h[1], f.at[1], k) + Math.sin(Math.PI * k) * 0.8, mix(h[2], f.at[2], k)], r: 0.16, bright: 1.2 } : { at: f.at, r: 0.001, bright: 0 }; }
    if (f.w === "hammer") { const k = ease((t - 1.1) / 1.4), m = f.by.frame ? point(f.by.frame.hand, 0, 1, 0) : h; return t < 3.2 ? { at: [m[0], m[1] + k * 0.9, m[2]], r: 0.1 + k * 1.15, bright: clamp((t - 0.9) * 1.2) } : { at: f.at, r: 0.001, bright: 0 }; }
    return { at: f.at, r: 0, bright: 0 };
  }
  /** The dark world. `front` lays the light over the shadows that were drawn since. */
  function drawVoid(g: WebGL2RenderingContext, common: (p: Program) => void, front: boolean) {
    const f = finale; if (!f || dark <= 0.003) return; common(voidP); const u = voidP.at, t = f.t, m = WEAPONS[f.w].finale, after = t - m.hit, on = (p: V3) => [p[0] + ISLAND[0], p[1] + ISLAND[1], p[2] + ISLAND[2]] as const, sun = sunAt(f), w = f.w;
    const orb = w === "fists", grow = orb ? ease((t - 2.85) / 1.1) * (1 - ease((t - 4.25) / 0.38)) : 0, fire = after >= 0 && (orb || w === "hammer") ? 1 - (1 - clamp(after / 0.55)) ** 3 : 0, burnt = after < 0 ? 0 : 1 - ease((after - 0.35) / (orb ? 1.0 : 0.9));
    g.uniform1f(u("uFloor"), ISLAND[1] + 0.02); g.uniform1f(u("uPass"), front ? 1 : 0); g.uniform3fv(u("uTint"), f.tint); g.uniform3fv(u("uTint2"), f.tint2); g.uniform2f(u("uMoonWay"), Math.sin(f.a), Math.cos(f.a));
    const starry = clamp((t - 0.9) / 0.8) * (orb ? 1 - 0.8 * clamp((t - 2) / 0.4) * (1 - clamp((t - 2.9) / 0.6)) : 1), pause = orb ? 1 - clamp((t - 4.45) / 0.15) * (after < 0 ? 1 : 0) : 1;
    g.uniform4f(u("uA"), dark, starry * pause, clamp((t - 0.45) * 2) * 0.8 * pause, clamp((t - 0.8) / 1.2) * (after > 0 ? 1.3 : 0.7) * pause);
    g.uniform4f(u("uB"), Math.max(0, t - 0.25) ** 1.5 * 11, clamp(1.5 - t * 0.75) * 1.3 + (after > 0 ? 0 : 0), 0, t);
    g.uniform4f(u("uStar"), ...on(sun.at), sun.r); g.uniform4f(u("uC"), sun.bright, grow * 1.15, t * (2 + grow) + Math.max(0, t - 4.25) * 14, grow * 0.42); g.uniform4f(u("uMid"), ...on(f.at), Math.max(0.05, 6.4 * grow));
    const beam = orb ? clamp((t - 4.52) * 9) * (1 - clamp(after / 0.8)) : w === "hammer" ? clamp(after * 12) * (after > 0 ? 1 - clamp(after / 0.7) : 0) : 0;
    g.uniform4f(u("uD"), beam, 0.3 + fire * (orb ? 6.2 : 4.4), burnt * (after >= 0 && fire > 0 ? 1 : 0), flash * (orb ? 0.7 : 0.5));
    const cuts = w === "katana" && t > 1.05 ? (after < 0 ? ease((t - 1.1) / 1.7) * 23 : 23 * (after < 0.55 ? 1 : 0)) : 0, moon = w === "scythe" ? clamp((t - 0.6) / 1.1) : 0;
    g.uniform4f(u("uE"), cuts, 0.1 + ease((t - 0.6) / 1.4) * 0.27, moon * (1 - clamp((after - 1) / 1.1)), w === "katana" ? (after > 0 ? 1 - clamp(after / 0.55) : 0) : ease((t - 2.45) / 0.5) * (w === "scythe" ? 1 : 0));
    g.uniform4f(u("uF"), after > 0 && w === "hammer" ? (1 - (1 - clamp(after / 0.6)) ** 2) * 8 : 0, w === "hammer" && after > 0 ? 1 - ease((after - 1.1) / 1.1) : 0, f.from[0] + ISLAND[0], f.from[2] + ISLAND[2]);
    g.disable(g.DEPTH_TEST); g.drawArrays(g.TRIANGLES, 0, 3); g.enable(g.DEPTH_TEST);
  }
  /** Where the camera flies during a great move, or null when it stays with the player. */
  function film(narrow: number): { e: V3; l: V3; quick: number; roll: number } | null {
    const f = finale; if (!f || still() || x.tame() || (self.seat && f.by !== self) || !(near(f.by) || f.caught.has(self)) || f.t > WEAPONS[f.w].finale.long - 0.5) return null;
    const t = f.t, k = Math.max(1, narrow), s = Math.sin(f.a), c = Math.cos(f.a), [bx, , bz] = [f.by.x, 0, f.by.z], hx = f.from[0], hz = f.from[2], y = f.by.y;
    /** A place seen from the one who strikes: ahead, to the left, up. */
    const at = (ahead: number, side: number, up: number, ox = hx, oz = hz): V3 => [ox + s * ahead + c * side, up, oz + c * ahead - s * side], go = (e: V3, l: V3, quick = 5, roll = 0) => ({ e, l, quick, roll });
    if (f.w === "fists") {
      if (t < 1.25) return go(at(3.0 * k, 1.5 - t * 0.7, 0.75 + t * 0.3), at(0, 0, 1.15), t < 0.15 ? 9 : 4); if (t < 2.4) { const u = ease((t - 1.25) / 1.15); return go(at(mix(2.1, 1.2, u) * k, mix(1.6, 2.2, u), mix(1.3, 0.95, u)), at(0.1, 0, 1.55), 4.5); }
      if (t < 4.55) { const u = ease((t - 2.4) / 2); return go(at(mix(-2.6, -3.6, u) * k, mix(1.9, -1.4, u), mix(1.5, 2.9, u)), at(3.4, 0, mix(1.4, 1.1, u)), 5.5); } const u = clamp((t - 4.55) / 1.6); return go(at(-mix(4.2, 10.5, 1 - (1 - u) ** 3) * k, mix(-1.4, 2.4, u), mix(2.2, 4.6, u)), at(3.2, 0, 1.6), 7); }
    if (f.w === "katana") {
      if (t < 1.0) return go(at(2.3 * k, 1.5 - t * 0.5, 0.7), at(0, 0, 1.0), 5); if (t < 1.35) return go(at(4.6, -5.4 * k, 1.2), at(3.8, 0, 1.0), 16); if (t < 2.7) { const u = (t - 1.35) / 1.35; return go(at(mix(4.4, 1.0, u), -mix(6.2, 5.6, u) * k, mix(1.4, 2.7, u)), at(3.6, 0, 1.1), 4, 0.05); }
      if (t < 3.35) return go(at(2.5 * k, 1.0, 0.95, bx, bz), at(-1.2, 0, 1.12, bx, bz), 9); return go(at(mix(4.2, 5.4, clamp((t - 3.35) / 1.2)) * k, 1.9, 1.15, bx, bz), at(-2.4, 0, 1.15, bx, bz), 6); }
    if (f.w === "hammer") {
      if (t < 0.55) return go(at(3 * k, 1.8, 0.8), at(0, 0, 1), 6); if (t < 2.9) { const u = ease((t - 0.55) / 2.2); return go(at(mix(4.6, 5.6, u) * k, mix(2.6, -2.2, u), mix(0.7, 0.5, u)), at(0.6, 0, y * 0.72 + 1.4), 5); } if (t < 3.28) return go(at(8.4 * k, -2.4, 0.9), at(2.4, 0, 1.2), 12); const u = clamp((t - 3.28) / 1.6); return go(at(mix(-3, -5.5, u) * k, mix(-4, -6, u), mix(2.6, 6.2, u)), at(3.8, 0, 0.6), 5); }
    if (t < 1.9) { const u = ease(t / 1.9); return go(at(mix(-2.4, -4.4, u) * k, mix(1.7, 0.5, u), mix(1.0, 0.7, u)), at(3, 0, mix(1.4, 2.8, u)), 4); } if (t < 2.95) return go(at(-4.6 * k, -0.9, 0.85), at(4, 0, 2.4), 8, -0.07); const u = clamp((t - 2.95) / 1.7); return go(at(mix(-5, -7.5, u) * k, mix(-0.9, 1.4, u), mix(1, 2.2, u)), at(4, 0, 2.3), 4);
  }

  const near0 = near;
  return {
    dolls, build, step, strike, great, dodge, heard, drawTrails, drawVoid, lamp, film, everyone,
    /** Whether my own legs and arms belong to me at the moment. */
    bound: () => !!(self.strike || self.down || self.held || self.dash > 0 || (self.pushX || self.pushZ)),
    busy: () => !!finale, get rest() { return rest / DASHES.rest; }, get dark() { return dark; }, get power() { return power; }, fill: () => { power = 1; }, get finale() { return finale; },
    /** Bends the picture about the middle of a great move: drawn in before, pushed out after. */
    bend(): { at: V3; pinch: number; swirl: number; rush: number; split: number } | null {
      const f = finale; if (!f || !(near0(f.by) || f.caught.has(self)) || self.seat) return null; const hit = WEAPONS[f.w].finale.hit, after = f.t - hit, pull = f.w === "fists" ? ease((f.t - 2.9) / 1.4) : f.w === "hammer" ? 0 : 0, blast = after > 0 ? Math.exp(-after * 3.4) : 0;
      return { at: f.at, pinch: pull * 0.3 * (after < 0 ? 1 : 0) - blast * 0.4 * Math.cos(after * 9), swirl: pull * 0.35 * (after < 0 ? 1 : 0), rush: blast * 1.1 + (f.w === "katana" && f.t > 0.98 && f.t < 1.3 ? 0.9 : 0) + (f.w === "hammer" && f.t > 2.9 && f.t < 3.2 ? 1 : 0), split: blast * 1.8 + dark * 0.25 + (f.w === "katana" && f.t > 1 && f.t < 1.4 ? 1.2 : 0) };
    },
    choose(w: WeaponKey) { if (self.strike) return; self.arms = w; self.ready = 3; self.chain = { n: 0, left: 0 }; x.sound.draw(); },
    leave(b: Body) { if (finale?.by === b) { for (const [p] of finale.caught) p.held = null; finale = null; } finale?.caught.delete(b); last.delete(b.id); },
  };
}
export type Fight = ReturnType<typeof createFight>;
