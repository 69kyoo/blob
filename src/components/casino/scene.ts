import { AURAS, type AuraKey } from "@/lib/auras";
import { ROUND, BETS_CLOSE, WHEEL, winningLines, LINES } from "@/lib/casino/rules";
import type { HatKey, TrailKey } from "@/lib/casino/things";
import type { Duel, RouletteRound, Table } from "@/lib/casino/types";
import type { Guest, Program, V3 } from "../world/engine";
import { ISLAND } from "../world/places";
import { cards, dice, reels, sign, wheel } from "./art";
import { BJ, bjPoint, DICE, FLOOR, FOUNTAIN, HOME, SHOP, SOLID, SPAWN, STATION_KEYS, STATIONS, WHEEL_AT, type StationKey, type XZ } from "./floor";
import { BIT_FRAG, BIT_VERT, STAIN_FRAG, STAIN_VERT, STUFF, THING_FRAG, THING_VERT } from "./shaders";
import { makeShapes, place, times, type Mat, type ShapeKey } from "./shapes";

// Everything in the casino that moves: people, camera, wheel, reels, cards, dice, coins. Nothing here decides a game;
// it plays back what the database said. Positions are on the floor's own axes (see floor.ts) and move to the island when drawn.
const TAU = Math.PI * 2, SPEED = 5.4, SIZE = 0.55, UP = SIZE * 0.86;
type RGB = [number, number, number];
const lin = (hex: string): RGB => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((x) => x ** 2.2) as RGB; };
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const turnTo = (a: number, b: number, k: number) => a + (((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI) * k;
const GOLD: RGB = lin("#ffc65c"), WHITE: RGB = [1, 1, 1], INK: RGB = lin("#1d0a33");
const PAINT = { pink: lin("#ff3da5"), red: lin("#f0304f"), cream: lin("#fff0dc"), green: lin("#27c58a"), blue: lin("#4c7dff"), purple: lin("#7a2bff"), night: lin("#2a1360"), ice: lin("#9fe8ff"), black: lin("#1b1026") };
const CHIP = [lin("#b400ff"), lin("#ff3d8b"), lin("#2fb7ff"), lin("#2fd08a"), lin("#ffb13d"), lin("#f4f0ff")];

export type Look = { name: string; aura: AuraKey; hat: HatKey | null; trail: TrailKey | null };
/** What travels between players: where someone is, where they are heading, and the seat they took. */
export type Step = { x: number; z: number; a: number; vx: number; vz: number; s?: string | null };
type Body = {
  id: string; look: Look; x: number; z: number; y: number; vy: number; a: number; vx: number; vz: number; tx: number; tz: number; heard: number;
  seat: { key: StationKey; i: number } | null; hop: { from: V3; to: V3; t: number; for: number; high: number } | null;
  squash: number; spring: number; phase: number; blink: number; wave: number; joy: number; born: number; gone: number; trailed: number; seed: number;
};
type Bit = { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; for: number; size: number; c: RGB; kind: number; turn: number; spin: number; fall: number; floor: boolean };
type Reel = { at: number; v: number; to: number | null; stopAt: number };
type Machine = { reels: Reel[]; lever: number; pulled: number; lit: number; glow: number; stops: number[] | null; done: (() => void) | null; t: number };
type Card = { key: string; face: number; hidden: boolean; from: V3; to: V3; ry: number; t: number; wait: number; flip: number };
type Throw = { duel: Duel; t: number; round: number; done: () => void; dice: { x: number; z: number; ry: number; sx: number; sz: number; spin: number }[]; told: boolean };

export type Scene = Guest & {
  /** Where the player wants to go, seen from the camera: x to the right, y ahead. */
  push: (x: number, y: number) => void;
  jump: () => void;
  turn: (yaw: number, pitch: number) => void;
  zoom: (by: number) => void;
  /** Walks to the point of the floor under this spot of the screen (−1…1), or to the station standing there. */
  tap: (x: number, y: number) => void;
  travel: (key: StationKey) => void;
  sit: (key: StationKey, seat: number) => void;
  rise: () => void;
  seated: () => { key: StationKey; i: number } | null;
  freeSeat: (key: StationKey) => number;
  /** Falls out of the sky onto the floor. */
  land: (after?: number) => void;
  leap: () => void;
  person: (id: string, look: Look, at?: Partial<Step>) => void;
  gone: (id: string) => void;
  moved: (id: string, s: Step) => void;
  mine: () => Step;
  wave: (id: string, joy?: boolean) => void;
  burst: (id: string, coins: number) => void;
  jackpot: (id: string) => void;
  /** Tries things on without owning them. */
  fitting: (hat: HatKey | null | undefined, trail: TrailKey | null | undefined) => void;
  clock: (offset: number) => void;
  roulette: (r: RouletteRound | null) => void;
  table: (t: Table | null) => void;
  duel: (d: Duel, done: () => void) => void;
  pull: (machine: number) => void;
  halt: (machine: number, stops: number[], quick: boolean, done?: () => void) => void;
  slack: (machine: number) => void;
  pot: (n: number) => void;
  /** How much of the screen's right and bottom the controls cover. */
  room: (right: number, bottom: number) => void;
  calm: (on: boolean) => void;
  /** Where someone's head is on the screen in pixels, or null when out of sight. */
  head: (id: string) => { x: number; y: number; near: number } | null;
  people: () => string[];
};
export type Listeners = { near: (key: StationKey | null) => void; heading: () => void; arrived: (key: StationKey) => void; sound: (name: "step" | "jump" | "land" | "tick" | "stop" | "card" | "dice" | "ball" | "drop") => void; frame: () => void };

export function createScene(me: string, mine: Look, on: Listeners): Scene {
  const shapes = makeShapes(), people = new Map<string, Body>(), bits: Bit[] = [], MOST = 1400;
  const born = (id: string, look: Look, x: number, z: number): Body => ({ id, look, x, z, y: 0, vy: 0, a: Math.PI, vx: 0, vz: 0, tx: x, tz: z, heard: 0, seat: null, hop: null, squash: 0, spring: 0, phase: Math.random() * 9, blink: 2 + Math.random() * 3, wave: 0, joy: 0, born: 0, gone: 0, trailed: 0, seed: Math.random() * 60 });
  const self = born(me, mine, ...SPAWN); people.set(me, self);
  const dealer = born("dealer", { name: "Dealer", aura: "eclipse", hat: "tophat", trail: null }, BJ[0], BJ[1] - 1.35); dealer.a = 0; dealer.born = 1; dealer.y = 0.62;
  let gl: WebGL2RenderingContext | null = null, thing: Program, stain: Program, bit: Program, vao: WebGLVertexArrayObject | null = null, bitsVao: WebGLVertexArrayObject | null = null, bitsBuffer: WebGLBuffer | null = null;
  let art = {} as Record<"reels" | "wheel" | "cards" | "dice" | "sign", WebGLTexture | null>, pot = 0, painted = -1;
  const cloud = new Float32Array(MOST * 10);
  let time = 0, still = false, offset = 0, pushX = 0, pushY = 0, yaw = 0, pitch = 0.24, reach = 7.6, reachTo = 7.6, handled = 0, goal: { x: number; z: number; key: StationKey | null; t: number; stuck: number } | null = null;
  let near: StationKey | null = null, stepped = 0, shape = { tanX: 1, tanY: 0.577, width: 1, height: 1 }, roomX = 0, roomY = 0, wantX = 0, wantY = 0, shake = 0, falling = -1, here = 0;
  const eye: V3 = [0, 3.8, 15.8], look: V3 = [0, 1, 9];
  const guestEye: V3 = [0, 0, 0], guestLook: V3 = [0, 0, 0];

  // ───── the games
  let round: RouletteRound | null = null, table: Table | null = null, spin = { angle: 0, ball: 0, out: 1.33, up: 1.03, known: -1, from: 0, d: 0, t0: 0, rolling: false }, thrown: Throw | null = null;
  const laid: Card[] = [];
  const machines: Machine[] = [0, 1, 2, 3, 4].map((m) => ({ reels: [0, 1, 2].map((r) => ({ at: (m * 7 + r * 5) % 24, v: 0, to: null, stopAt: 0 })), lever: 0, pulled: 0, lit: 0, glow: 0, stops: null, done: null, t: 0 }));
  const faces = [0, 1, 2, 3, 4].map((m) => { const [x, z] = STATIONS[`slots${m}` as StationKey].at, l = Math.hypot(x, z); return { x, z, fx: -x / l, fz: -z / l, h: Math.atan2(-x, -z) }; });

  // ───── bits of light and gold
  function spark(b: Partial<Bit> & { x: number; y: number; z: number; c: RGB }) {
    if (bits.length >= MOST) bits.shift();
    bits.push({ vx: 0, vy: 0, vz: 0, t: 0, for: 1, size: 0.12, kind: 0, turn: Math.random() * 9, spin: 4, fall: 0, floor: false, ...b });
  }
  const some = (n: number) => (still ? Math.ceil(n / 5) : n);
  function fountain(x: number, y: number, z: number, n: number, up = 5, wide = 2.4) {
    for (let i = 0; i < some(n); i++) { const a = Math.random() * TAU, w = Math.random() * wide; spark({ x, y, z, vx: Math.cos(a) * w, vy: up * (0.6 + Math.random() * 0.7), vz: Math.sin(a) * w, for: 1.5 + Math.random() * 1.1, size: 0.13 + Math.random() * 0.05, c: GOLD, kind: 1, spin: 6 + Math.random() * 10, fall: 11, floor: true }); }
  }
  function ring(x: number, z: number, c: RGB, n = 46, v = 5.5) { for (let i = 0; i < some(n); i++) { const a = (i / some(n)) * TAU; spark({ x, y: 0.12, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 0.5 + Math.random() * 0.6, for: 0.7 + Math.random() * 0.4, size: 0.3, c }); } }
  function thump(b: Body, hard: number) { b.squash = -hard; b.spring = 0; }

  // ───── people
  const seatOf = (key: StationKey, i: number) => STATIONS[key].seats[i % STATIONS[key].seats.length]!;
  function hopTo(b: Body, x: number, y: number, z: number, high = 0.9) {
    const d = Math.hypot(x - b.x, z - b.z);
    b.hop = { from: [b.x, b.y, b.z], to: [x, y, z], t: 0, for: clamp(0.34 + d * 0.05, 0.36, 0.9), high: high + d * 0.08 }; b.vx = b.vz = b.vy = 0; b.squash = 0.12;
  }
  function takeSeat(b: Body, key: StationKey, i: number) { const s = seatOf(key, i); b.seat = { key, i }; hopTo(b, s.at[0], s.y, s.at[1]); }
  function leaveSeat(b: Body) {
    if (!b.seat) return;
    const s = seatOf(b.seat.key, b.seat.i), c = STATIONS[b.seat.key].at; let dx = s.at[0] - c[0], dz = s.at[1] - c[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    b.seat = null; hopTo(b, s.at[0] + dx * 1.05, 0, s.at[1] + dz * 1.05, 0.5); b.tx = s.at[0] + dx * 1.05; b.tz = s.at[1] + dz * 1.05;
  }
  function clear(b: { x: number; z: number }) {
    for (const [x, z, r] of SOLID) { const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz), m = r + 0.42; if (d < m) { b.x = x + (dx / (d || 1)) * m; b.z = z + ((dz || 0.01) / (d || 1)) * m; } }
    const d = Math.hypot(b.x, b.z); if (d > FLOOR - 0.5) { b.x *= (FLOOR - 0.5) / d; b.z *= (FLOOR - 0.5) / d; }
  }
  function walk(dt: number) {
    const b = self; let x = 0, z = 0;
    if (b.seat || falling >= 0) { pushX = b.seat ? pushX : 0; return; }
    const l = Math.hypot(pushX, pushY);
    if (l > 0.08) {
      goal = null; const k = Math.min(1, l) / l, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      x = (fx * pushY - fz * pushX) * k; z = (fz * pushY + fx * pushX) * k;
    } else if (goal) {
      goal.t += dt; const dx = goal.x - b.x, dz = goal.z - b.z, d = Math.hypot(dx, dz);
      if (goal.key ? d < 0.5 || (near === goal.key && d < STATIONS[goal.key].near * 0.8) : d < 0.2) { const k = goal.key; goal = null; if (k) on.arrived(k); }
      else {
        x = dx / d; z = dz / d;
        // round what stands in the way, on the shorter side
        for (const [sx, sz, r] of SOLID) {
          const cx = sx - b.x, cz = sz - b.z, ahead = cx * x + cz * z, off = cx * -z + cz * x, m = r + 0.65;
          if (ahead > 0 && ahead < m + 1.6 && Math.abs(off) < m && Math.hypot(sx - goal.x, sz - goal.z) > r + 0.2) { const s = off > 0 ? -1 : 1, c = Math.hypot(cx, cz), tx = (-cz / c) * -s, tz = (cx / c) * -s, side = tx * -z + tz * x; const q = Math.sign(side) === s ? 1 : -1; x = tx * q + (dx / d) * 0.12; z = tz * q + (dz / d) * 0.12; break; }
        }
        const w = Math.hypot(x, z) || 1; x /= w; z /= w; if (d < 1) { x *= 0.35 + d * 0.65; z *= 0.35 + d * 0.65; }
        if (Math.hypot(b.vx, b.vz) < 0.7) goal.stuck += dt;
        if (goal.t > 7 || goal.stuck > 1.2) { const g = goal; goal = null; hopTo(b, g.x, 0, g.z, 2); if (g.key) setTimeout(() => on.arrived(g.key!), 900); }
      }
    }
    if (b.hop) return;
    const k = 1 - Math.exp(-dt * (x || z ? 11 : 14)); b.vx += (x * SPEED - b.vx) * k; b.vz += (z * SPEED - b.vz) * k;
    if (!x && !z && Math.hypot(b.vx, b.vz) < 0.05) b.vx = b.vz = 0;
    b.x += b.vx * dt; b.z += b.vz * dt; clear(b);
  }
  function live(b: Body, dt: number) {
    const own = b === self;
    b.born = Math.min(1, b.born + dt * 2.2); if (b.gone) b.gone += dt;
    if (!own && b !== dealer && !b.seat && !b.hop) {
      // where they should be by now, had they kept their course
      if (time - b.heard > 3.2) b.vx = b.vz = 0;
      const p = { x: b.tx + b.vx * dt, z: b.tz + b.vz * dt }; clear(p); b.tx = p.x; b.tz = p.z;
      const k = 1 - Math.exp(-dt * 9); if (Math.hypot(b.tx - b.x, b.tz - b.z) > 7) hopTo(b, b.tx, 0, b.tz, 2); else { b.x += (b.tx - b.x) * k; b.z += (b.tz - b.z) * k; }
    }
    const v = Math.hypot(b.vx, b.vz);
    if (b.hop) {
      const h = b.hop; h.t += dt; const k = Math.min(1, h.t / h.for), e = ease(k); b.x = mix(h.from[0], h.to[0], e); b.z = mix(h.from[2], h.to[2], e); b.y = mix(h.from[1], h.to[1], e) + Math.sin(Math.PI * k) * h.high;
      if (h.to[0] !== h.from[0] && !b.seat) b.a = turnTo(b.a, Math.atan2(h.to[0] - h.from[0], h.to[2] - h.from[2]), 0.2);
      if (k >= 1) { b.hop = null; b.y = h.to[1]; thump(b, 0.22); if (own) on.sound("land"); }
    } else if (falling >= 0 && own) { /* the fall moves it */ }
    else if (b.y > 0 && !b.seat && b !== dealer || b.vy > 0) { b.vy -= 19 * dt; b.y += b.vy * dt; if (b.y <= 0) { b.y = 0; thump(b, clamp(-b.vy * 0.045, 0.1, 0.5)); b.vy = 0; if (own) on.sound("land"); } }
    if (b.seat && !b.hop) { const c = STATIONS[b.seat.key].at; const away = b.seat.key === "shop" ? Math.PI : 0; b.a = turnTo(b.a, Math.atan2(c[0] - b.x, c[1] - b.z) + away + (away ? Math.sin(time * 0.9 + b.seed) * 0.35 : 0), 1 - Math.exp(-dt * 8)); }
    else if (v > 0.4) b.a = turnTo(b.a, Math.atan2(b.vx, b.vz), 1 - Math.exp(-dt * 12));
    b.spring += (-b.squash * 210 - b.spring * 13) * dt; b.squash += b.spring * dt;
    const was = b.phase; if (v > 0.4 && b.y <= 0.01) { b.phase += dt * v * 1.75; if (own && Math.floor(b.phase / Math.PI) !== Math.floor(was / Math.PI)) on.sound("step"); }
    if ((b.blink -= dt) < -0.13) b.blink = 1.8 + Math.random() * 4;
    b.wave = Math.max(0, b.wave - dt); b.joy = Math.max(0, b.joy - dt);
    if (b.joy > 0 && b.y <= 0.01 && !b.seat && !b.hop) { b.vy = 4.4; b.y = 0.011; }
    // what they leave behind
    const t = own && tried.trail !== undefined ? tried.trail : b.look.trail;
    if (t && (v > 1 || b.hop) && !b.gone) {
      b.trailed += dt * (still ? 6 : 26); const c = AURAS[b.look.aura] ?? AURAS.violet, back = 0.35, x = b.x - Math.sin(b.a) * back, z = b.z - Math.cos(b.a) * back, r = () => (Math.random() - 0.5) * 0.5;
      while (b.trailed > 1) {
        b.trailed--;
        if (t === "sparks") spark({ x: x + r(), y: b.y + 0.2 + Math.random() * 0.7, z: z + r(), vy: 0.5, for: 0.9, size: 0.26, c: lin(Math.random() < 0.5 ? c.edge : "#fff0c0") });
        else if (t === "bubbles") { if (Math.random() < 0.5) spark({ x: x + r(), y: b.y + 0.3, z: z + r(), vx: r(), vy: 0.8 + Math.random(), vz: r(), for: 1.5, size: 0.1 + Math.random() * 0.13, c: lin(c.edge), kind: 3 }); }
        else if (t === "petals") spark({ x: x + r(), y: b.y + 0.7, z: z + r(), vx: r() * 2, vy: 0.8, vz: r() * 2, for: 1.7, size: 0.13, c: lin(Math.random() < 0.5 ? "#ffb3d6" : "#ff7ab8"), kind: 2, fall: 1.6, spin: 5 });
        else if (t === "coins") { if (Math.random() < 0.4) spark({ x: x + r(), y: b.y + 0.4, z: z + r(), vx: r(), vy: 2.2, vz: r(), for: 1.2, size: 0.11, c: GOLD, kind: 1, fall: 9, spin: 9, floor: true }); }
        else spark({ x: x + r() * 0.3, y: b.y + 0.5 + r() * 0.3, z: z + r() * 0.3, for: 0.75, size: 0.62, c: lin(Math.random() < 0.6 ? c.mid : c.edge) });
      }
    }
  }
  let tried: { hat?: HatKey | null; trail?: TrailKey | null } = {};

  // ───── the camera
  function film(dt: number) {
    const s = self.seat ? STATIONS[self.seat.key] : null, k = still ? 1 : 1 - Math.exp(-dt * (s || self.hop ? 3.4 : 7));
    roomX += ((s ? wantX : 0) - roomX) * k; roomY += (wantY * (s ? 1 : 0.55) - roomY) * k; reach += (reachTo - reach) * k; handled += dt;
    let e: V3, l: V3;
    if (s) {
      const back = clamp(0.62 / shape.tanX, 1, 1.7) * (1 + roomX * 0.5 + roomY * 0.18); l = s.look; e = [0, 1, 2].map((i) => mix(s.look[i]!, s.eye[i]!, back)) as V3;
      // at the fountain, you and the water share the picture
      if (self.seat!.key === "fountain") { const mx = (self.x - l[0]) * 0.55, mz = (self.z - l[2]) * 0.55; l = [l[0] + mx, l[1], l[2] + mz]; e = [e[0] + mx * 1.7, e[1] + 0.3, e[2] + mz * 1.7]; }
      // the shop is a mirror: you see yourself, the stall behind you
      if (self.seat!.key === "shop") { const h = Math.hypot(SHOP[0], SHOP[1]), dx = -SHOP[0] / h, dz = -SHOP[1] / h, m = 4.1 * clamp(0.55 / shape.tanX, 1, 1.5); l = [self.x, 1.25, self.z]; e = [self.x + dx * m, 1.95, self.z + dz * m]; }
      // everyone leans in while the ball rolls
      const at = (Date.now() + offset) % ROUND; if (self.seat!.key === "roulette" && at > BETS_CLOSE && at < ROUND - 900 && !still) { l = [0, 0.95, 0]; e = [0, 0.95 + 3.3 * back, 1.75 * back]; }
    } else {
      const v = Math.hypot(self.vx, self.vz);
      // it drifts round behind those who walk, unless they just turned it themselves
      if (v > 1 && handled > 1.2 && !still) { const to = Math.atan2(-self.vx, -self.vz), d = turnTo(0, to - yaw, 1); if (Math.abs(d) < 2.5) yaw += d * (1 - Math.exp(-dt * 0.85)); }
      const y = falling >= 0 ? 0.9 : self.y * 0.5 + 0.95; l = [self.x, y + reach * 0.135 * clamp(1.2 - pitch, 0, 1), self.z]; // the player stands in the lower third
      let d = reach * (shape.tanX < 0.6 ? 1.18 : 1); const dx = Math.sin(yaw), dz = Math.cos(yaw), c = Math.cos(pitch);
      // the camera stays on the island
      for (let i = 0; i < 12 && Math.hypot(self.x + dx * d * c, self.z + dz * d * c) > 15.9; i++) d *= 0.93;
      const lift = pitch + (1 - d / (reach || 1)) * 0.35; e = [self.x + dx * d * Math.cos(lift), y + 0.35 + Math.sin(lift) * Math.max(d, 4), self.z + dz * d * Math.cos(lift)];
    }
    for (let i = 0; i < 3; i++) { eye[i]! += (e[i]! - eye[i]!) * k; look[i]! += (l[i]! - look[i]!) * k; }
    shake = Math.max(0, shake - dt * 1.6);
    // leave the middle of what is not covered by controls to the game
    const f = [look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]], d = Math.hypot(...f), h = Math.hypot(f[0]!, f[2]!) || 1, rx = -f[2]! / h, rz = f[0]! / h, a = roomX * shape.tanX * d, b = -roomY * shape.tanY * d, j = still ? 0 : shake * shake * 0.16;
    const wob = (n: number) => Math.sin(time * 47 + n * 9) * j;
    // it slides aside instead of turning, so tables stay straight
    for (let i = 0; i < 3; i++) { const aside = i === 0 ? rx * a : i === 2 ? rz * a : 0; guestEye[i] = eye[i]! + ISLAND[i]! + aside + wob(i); guestLook[i] = look[i]! + ISLAND[i]! + aside + (i === 1 ? b : 0) + wob(i); }
  }
  function project(x: number, y: number, z: number) {
    const e = guestEye, f = [0, 1, 2].map((i) => guestLook[i]! - e[i]!), l = Math.hypot(...f), n = f.map((v) => v / l), h = Math.hypot(n[0]!, n[2]!) || 1, r = [-n[2]! / h, 0, n[0]! / h], u = [-r[2]! * n[1]! * -1 * -1, 0, 0];
    u[0] = r[1]! * n[2]! - r[2]! * n[1]!; u[1] = r[2]! * n[0]! - r[0]! * n[2]!; u[2] = r[0]! * n[1]! - r[1]! * n[0]!;
    const p = [x + ISLAND[0] - e[0], y + ISLAND[1] - e[1], z + ISLAND[2] - e[2]], d = p[0]! * n[0]! + p[1]! * n[1]! + p[2]! * n[2]!;
    return { d, x: (p[0]! * r[0]! + p[1]! * r[1]! + p[2]! * r[2]!) / (d * shape.tanX), y: (p[0]! * u[0] + p[1]! * u[1]! + p[2]! * u[2]!) / (d * shape.tanY), n, r, u };
  }

  // ───── the games move
  function turnWheel(dt: number) {
    const now = Date.now() + offset, k = Math.floor(now / ROUND), at = now - k * ROUND; spin.angle = (now / 1000 * 0.62) % TAU;
    const known = round && round.round === k && round.number !== null, T = 6500; // the ball rests 6.5 s after bets close
    if (at < BETS_CLOSE) { if (spin.rolling) { spin.rolling = false; } if (at > 3000 && spin.known >= 0 && spin.known !== k) { spin.out = Math.min(1.33, spin.out + dt); spin.up = 1.03; } return; }
    const s = at - BETS_CLOSE;
    if (known && spin.known !== k) {
      const pocket = (WHEEL.indexOf(round!.number as never) / 37) * TAU - TAU / 4; spin.known = k; spin.from = pocket; spin.t0 = s;
      const left = Math.max(0, T - s) / 1000; let d = spin.ball - pocket; const want = 9.5 * left / 2.1; d += Math.round((-want - d) / TAU) * TAU; spin.d = left > 0.6 ? d : 0;
    }
    if (spin.known === k) {
      const u = clamp((s - spin.t0) / Math.max(1, T - spin.t0), 0, 1); spin.ball = spin.from + spin.d * (1 - u) ** 2.1;
      const drop = ease((u - 0.66) / 0.3), bounce = Math.abs(Math.sin(u * 40)) * (1 - u) * (u > 0.7 ? 1.1 : 0); spin.out = mix(1.33, 0.69, drop) + bounce * 0.12; spin.up = mix(1.03, 0.955, drop) + bounce * 0.32;
      if (u < 1 && !spin.rolling) { spin.rolling = true; on.sound("ball"); } if (u >= 1 && spin.rolling) { spin.rolling = false; on.sound("drop"); }
    } else { spin.ball -= dt * 9.5; spin.out = Math.min(1.33, spin.out + dt * 2); spin.up = 1.03; }
  }
  function turnReels(dt: number) {
    machines.forEach((m) => {
      m.t += dt; m.glow = Math.max(0, m.glow - dt); m.pulled = Math.max(0, m.pulled - dt * 1.9); m.lever += (m.pulled - m.lever) * (1 - Math.exp(-dt * 16));
      m.reels.forEach((r, i) => {
        if (r.to !== null && m.t >= r.stopAt) {
          // the last bit is pulled in by a spring and swings past a little
          const d = r.to - r.at; if (r.v > 0) r.v = Math.min(r.v, 24); r.v += (d * 260 - r.v * 21) * dt; r.at += r.v * dt;
          if (Math.abs(d) < 0.004 && Math.abs(r.v) < 0.05) { r.at = r.to % 24; r.to = null; r.v = 0; }
          if (!m.reels[i]!.to && i === 2 && m.stops) {
            for (const w of winningLines(m.stops)) LINES[w.line]!.forEach((row, k) => { m.lit |= 1 << (k * 3 + row); });
            if (m.lit) m.glow = 3; m.stops = null; const f = m.done; m.done = null; f?.();
          }
        } else if (r.v > 0) { const v = r.v; r.at += v * dt; r.v = Math.min(30, v + dt * 70); if (r.to === null) r.at %= 24; }
      });
    });
  }
  function deal(dt: number) { for (const c of laid) { if (c.wait > 0) { c.wait -= dt; if (c.wait <= 0) on.sound("card"); continue; } c.t = Math.min(1, c.t + dt * 2.9); if (!c.hidden) c.flip = Math.min(1, c.flip + dt * (c.t > 0.55 ? 4 : 0)); } }
  const LONG = 1.7, REST = 1.3;
  function roll(dt: number) {
    if (!thrown) return;
    const was = thrown.t; thrown.t += dt; if (was < 0.35 && thrown.t >= 0.35) on.sound("dice");
    const sets = thrown.duel.rolls!.length / 4;
    if (thrown.t > LONG && !thrown.told && thrown.round === sets - 1) { thrown.told = true; thrown.done(); }
    if (thrown.t > LONG + REST) { if (thrown.round < sets - 1) toss(thrown.duel, thrown.round + 1, thrown.done); else if (thrown.t > 7) thrown = null; }
  }
  function toss(duel: Duel, n: number, done: () => void) {
    thrown = { duel, t: 0, round: n, done, told: false, dice: [0, 1, 2, 3].map((i) => { const side = i < 2 ? -1 : 1; return { x: side * (0.62 + (i % 2) * 0.82), z: (i % 2 ? 0.5 : -0.45) + (Math.random() - 0.5) * 0.3, ry: Math.random() * TAU, sx: side * 3.2, sz: (Math.random() - 0.5) * 0.8, spin: 9 + Math.random() * 6 }; }) };
  }

  function step(dt: number, arrived: number, s: typeof shape) {
    shape = s; here = arrived; time += dt;
    if (falling >= 0) {
      falling -= dt;
      if (falling < 0) { self.y = 0; falling = -1; thump(self, 0.62); shake = 1; const c = AURAS[self.look.aura]; ring(self.x, self.z, lin(c.edge)); ring(self.x, self.z, GOLD, 30, 3.4); fountain(self.x, 0.3, self.z, 26, 5.5, 3); on.sound("land"); on.heading(); }
      else self.y = falling * falling * 9 + falling * 11;
    }
    walk(dt); live(dealer, dt);
    for (const b of people.values()) { live(b, dt); if (b.gone > 0.5) people.delete(b.id); }
    turnWheel(dt); turnReels(dt); deal(dt); roll(dt); film(dt);
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]!; b.t += dt; if (b.t > b.for) { bits.splice(i, 1); continue; }
      b.vy -= b.fall * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.turn += b.spin * dt;
      if (b.floor && b.y < 0.09 && b.vy < 0) { b.y = 0.09; b.vy *= -0.42; b.vx *= 0.6; b.vz *= 0.6; b.spin *= 0.6; }
    }
    // the fountain tosses a coin now and then; motes hang in the air
    if (!still && Math.random() < dt * 5) spark({ x: FOUNTAIN[0], y: 2.7, z: FOUNTAIN[1], vx: (Math.random() - 0.5) * 1.6, vy: 3 + Math.random(), vz: (Math.random() - 0.5) * 1.6, for: 1.15, size: 0.12, c: GOLD, kind: 1, fall: 9, spin: 9 });
    if (!still && Math.random() < dt * 9) { const a = Math.random() * TAU, r = Math.random() * 16; spark({ x: Math.cos(a) * r, y: Math.random() * 5, z: Math.sin(a) * r, vy: 0.22, for: 3.5, size: 0.13, c: lin("#ffd9ff") }); }
    if (!still && Math.random() < dt * 14) { const a = Math.random() * TAU; spark({ x: HOME[0] + Math.cos(a) * 1.8, y: 2.1 + Math.sin(a) * 1.8, z: HOME[1], vx: -Math.cos(a) * 1.5, vy: -Math.sin(a) * 1.5, vz: -0.3, for: 1, size: 0.17, c: lin("#e08cff") }); }

    let best: StationKey | null = null, close = 1;
    if (!self.seat && falling < 0) for (const k of STATION_KEYS) { const q = STATIONS[k], d = Math.hypot(self.x - q.at[0], self.z - q.at[1]) / q.near; if (d < close) { close = d; best = k; } }
    if (best !== near) { near = best; on.near(near); }
    if ((stepped += dt) > 0.05) { stepped = 0; on.heading(); }
    on.frame();
  }

  // ───── drawing
  function build(g: WebGL2RenderingContext, program: (vs: string, fs: string) => Program) {
    gl = g; thing = program(THING_VERT, THING_FRAG); stain = program(STAIN_VERT, STAIN_FRAG); bit = program(BIT_VERT, BIT_FRAG);
    g.bindVertexArray((vao = g.createVertexArray())); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, shapes.data, g.STATIC_DRAW);
    for (const [i, n, at] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]] as const) { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, n, g.FLOAT, false, 32, at); }
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, shapes.index, g.STATIC_DRAW);
    g.bindVertexArray((bitsVao = g.createVertexArray())); g.bindBuffer(g.ARRAY_BUFFER, (bitsBuffer = g.createBuffer())); g.bufferData(g.ARRAY_BUFFER, cloud.byteLength, g.DYNAMIC_DRAW);
    for (const [i, n, at] of [[0, 4, 0], [1, 4, 16], [2, 2, 32]] as const) { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, n, g.FLOAT, false, 40, at); }
    g.bindVertexArray(null);
    const paint = (source: HTMLCanvasElement, tall = false) => {
      const t = g.createTexture(); g.activeTexture(g.TEXTURE2); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, source); g.generateMipmap(g.TEXTURE_2D);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, tall ? g.REPEAT : g.CLAMP_TO_EDGE);
      const x = g.getExtension("EXT_texture_filter_anisotropic"); if (x) g.texParameterf(g.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, 4); return t;
    };
    art = { reels: paint(reels(), true), wheel: paint(wheel()), cards: paint(cards()), dice: paint(dice()), sign: paint(sign(pot)) }; painted = pot; g.activeTexture(g.TEXTURE0);
  }
  const NONE = [0, 0, 0, 0] as const;
  type Stuff = { kind?: number; c?: RGB; a?: number; made?: readonly number[]; mid?: RGB; edge?: RGB; art?: WebGLTexture | null; cut?: readonly number[] };
  function show(key: ShapeKey, m: Mat, { kind = 0, c = WHITE, a = 0, made = NONE, mid, edge, art: t, cut }: Stuff) {
    const g = gl!, r = shapes.ranges[key]; m = m.slice(); m[12]! += ISLAND[0]; m[13]! += ISLAND[1]; m[14]! += ISLAND[2];
    g.uniformMatrix4fv(thing.at("uModel"), false, m); g.uniform4f(thing.at("uColor"), c[0], c[1], c[2], a); g.uniform4f(thing.at("uMade"), kind, made[0]!, made[1]!, made[2]!);
    if (mid) g.uniform3fv(thing.at("uMid"), mid); if (edge) g.uniform3fv(thing.at("uEdge"), edge); if (cut) g.uniform4fv(thing.at("uCut"), cut as number[]); if (t) g.bindTexture(g.TEXTURE_2D, t);
    g.drawElements(g.TRIANGLES, r.count, g.UNSIGNED_SHORT, r.from * 2);
  }
  const plain = (c: RGB, gloss = 0.5): Stuff => ({ kind: STUFF.plain, c, made: [gloss, 0, 0] }), gold: Stuff = { kind: STUFF.gold, c: GOLD }, glowing = (c: RGB, a = 2): Stuff => ({ kind: STUFF.light, c, a });

  /** A hat on top of a body of size 1; `m` is that body. */
  function wear(hat: HatKey, m: Mat, seed: number, c: { core: RGB; mid: RGB; edge: RGB }) {
    const on = (key: ShapeKey, x: number, y: number, z: number, s: number | V3, stuff: Stuff, ry = 0, rx = 0, rz = 0) => { const [a, b, d] = typeof s === "number" ? [s, s, s] : s; show(key, times(m, place(x, y, z, ry, a, b, d, rx, rz)), stuff); };
    const bob = Math.sin(time * 2.2 + seed) * 0.04;
    switch (hat) {
      case "party": on("cone", 0, 0.84, 0, [0.44, 0.98, 0.44], plain(PAINT.pink, 0.8), 0, 0, 0.12); on("band", -0.03, 1.1, 0, 0.32, plain(PAINT.cream), 0, 0, 0.12); on("band", -0.07, 1.4, 0, 0.19, plain(PAINT.blue), 0, 0, 0.12); on("bead", -0.12, 1.83, 0, 0.12, glowing(lin("#ffe27a"))); break;
      case "cap": on("cap", 0, 0.72, 0, 0.86, plain(PAINT.red, 1)); for (const [x, y, z, s] of [[0, 1.48, 0, 0.17], [0.52, 1.24, 0.3, 0.14], [-0.5, 1.22, 0.36, 0.16], [0.1, 1.16, 0.68, 0.13], [-0.2, 1.24, -0.6, 0.15], [0.55, 1.2, -0.4, 0.12]] as const) on("bead", x, y, z, s, plain(PAINT.cream)); break;
      case "bow": for (const s of [-1, 1]) on("ball", s * 0.36, 1.02, 0.1, [0.36, 0.24, 0.13], plain(PAINT.pink, 1), 0, 0, s * 0.42); on("bead", 0, 1, 0.13, 0.15, plain(lin("#ff8ccb"), 1)); break;
      case "flower": for (let i = 0; i < 6; i++) on("blade", 0.42, 0.93, 0.28, 0.42, plain(i % 2 ? lin("#ffd9f0") : lin("#ff9ed2"), 0.6), (i / 6) * TAU, 0, 0.32); on("bead", 0.42, 1.0, 0.28, 0.12, glowing(lin("#ffd86a"), 1.2)); break;
      case "horns": for (const s of [-1, 1]) on("horn", s * 0.42, 0.83, 0.12, [s * 0.72, 0.72, 0.72], plain(PAINT.red, 1.4), 0, 0, -s * 0.34); break;
      case "propeller": on("cap", 0, 0.74, 0, [0.72, 0.62, 0.72], plain(PAINT.blue, 0.7)); on("band", 0, 0.79, 0, 0.74, plain(PAINT.cream)); on("tube", 0, 1.25, 0, [0.035, 0.24, 0.035], gold); for (let i = 0; i < 2; i++) on("blade", 0, 1.48, 0, 0.6, plain(i ? PAINT.red : PAINT.cream, 1), time * 13 + i * Math.PI); on("bead", 0, 1.5, 0, 0.08, gold); break;
      case "wizard": on("wizard", 0, 0.8, 0, 0.8, plain(PAINT.night, 0.7), -0.5); on("band", 0, 0.95, 0, 0.5, gold); for (const [x, y, z] of [[0.3, 1.28, 0.36], [-0.22, 1.46, 0.27], [0.1, 1.72, 0.2]] as const) on("bead", x, y, z, 0.055, glowing(lin("#fff0a0"), 2.4)); break;
      case "tophat": on("tophat", 0, 0.82, 0, 0.72, plain(PAINT.black, 1.6), 0, 0, 0.07); on("band", -0.01, 0.98, 0, [0.44, 1.1, 0.44], plain(lin("#c02a8c"), 1), 0, 0, 0.07); break;
      case "antlers": for (const s of [-1, 1]) on("antler", s * 0.32, 0.82, 0, [s * 0.86, 0.86, 0.86], { kind: STUFF.light, c: PAINT.ice, a: 0.75 }, 0, 0, 0); break;
      case "halo": on("ring", 0, 1.38 + bob, 0, [0.48, 0.42, 0.48], glowing(lin("#ffe9a0"), 1.9), 0, 0.14); break;
      case "saturn": on("ring", 0, 0.22, 0, [1.42, 0.22, 1.42], { kind: STUFF.jelly, c: c.mid, a: 0.3, made: [seed, 0, 0], mid: c.edge, edge: WHITE }, time * 0.5, 0.3, 0.16); on("band", 0, 0.22, 0, 1.75, gold, time * 0.5, 0.3, 0.16); break;
      case "crown": on("crown", 0, 0.76, 0, [0.6, 0.8, 0.6], gold); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + Math.PI / 5 * 0; on("bead", Math.cos(a) * 0.67, 1.35, Math.sin(a) * 0.67, 0.075, glowing(i % 2 ? lin("#ff5cb8") : lin("#8fe4ff"), 1.1)); } break;
    }
  }
  function body(b: Body) {
    const a = AURAS[b.look.aura] ?? AURAS.violet, c = { core: lin(a.core), mid: lin(a.mid), edge: lin(a.edge) }, v = Math.hypot(b.vx, b.vz), walking = v > 0.4 && b.y <= 0.01 && !b.hop;
    const grow = b.gone ? Math.max(0, 1 - b.gone * 2) : b.born < 1 ? 1 + 2.7 * (b.born - 1) ** 3 + 1.7 * (b.born - 1) ** 2 : 1, air = clamp(Math.abs(b.hop ? 0.12 : b.vy * 0.022), 0, 0.2), fall = falling >= 0 && b === self ? 0.38 : 0;
    const step = walking ? Math.abs(Math.sin(b.phase)) : 0, q = b.squash + (walking ? (step - 0.55) * 0.1 : Math.sin(time * 2.1 + b.seed) * 0.018) + air + fall, sy = SIZE * (1 + q) * grow, sw = (SIZE * grow) / Math.sqrt(Math.max(0.3, 1 + q));
    const y = b.y + sy * 0.86 + step * 0.1, m = place(b.x, y, b.z, b.a, sw, sy, sw, clamp(v * 0.022, 0, 0.13), walking ? Math.sin(b.phase) * 0.06 : 0);
    show("ball", m, { kind: STUFF.jelly, c: c.core, a: b === self ? 0.1 : 0.04, made: [b.seed, 0.016 + (b.joy ? 0.02 : 0), 0], mid: c.mid, edge: c.edge });
    const shut = b.blink < 0 && !still ? 0.12 : 1, on = (key: ShapeKey, x: number, y2: number, z: number, s: V3, stuff: Stuff) => show(key, times(m, place(x, y2, z, 0, ...s)), stuff), side = Math.sin(time * 0.6 + b.seed * 3) * 0.02, happy = b.joy > 0;
    for (const s of [-1, 1]) { on("bead", s * 0.3, 0.24, 0.86, [0.155, 0.215 * shut, 0.12], plain(WHITE, 1)); on("bead", s * 0.29 + side, 0.225, 0.95, [0.085, 0.135 * shut, 0.06], plain(INK, 2)); if (shut === 1) on("bead", s * 0.29 + side + 0.03, 0.29, 1.0, [0.026, 0.036, 0.02], glowing(WHITE, 1)); }
    on("bead", 0, -0.06, 0.965, happy ? [0.13, 0.12, 0.06] : [0.075, 0.03, 0.04], plain(INK, 0.4));
    for (const s of [-1, 1]) { const w = walking ? Math.sin(b.phase + (s > 0 ? 0 : Math.PI)) * 0.4 : 0, up = happy ? 0.8 + Math.sin(time * 14 + s) * 0.12 : b.wave > 0 && s > 0 ? 0.72 : 0; show("bead", times(m, place(s * (1.03 + (b.wave > 0 && s > 0 ? 0.1 + Math.sin(time * 13) * 0.16 : 0)), -0.18 + up, 0.16 + w, 0, 0.2)), { kind: STUFF.jelly, c: c.core, made: [b.seed + s, 0, 0], mid: c.mid, edge: c.edge }); }
    const hat = b === self && tried.hat !== undefined ? tried.hat : b.look.hat; if (hat) wear(hat, m, b.seed, c);
  }
  /** A stack of chips worth about `coins`. */
  function chips(x: number, y: number, z: number, coins: number, hue: number) { const n = clamp(Math.ceil(Math.log2(coins / 5 + 1) * 1.3), 1, 11); for (let i = 0; i < n; i++) { const j = ((i * 37) % 7 - 3) * 0.003; show("tube", place(x + j, y + i * 0.042, z - j, i, 0.115, 0.036, 0.115), plain(i % 3 === 2 ? CHIP[5]! : CHIP[(hue + (i >> 2)) % 5]!, 0.7)); } }
  const hueOf = (id: string) => [...id].reduce((n, c) => n + c.charCodeAt(0), 0);

  function solid(common: (p: Program) => void) {
    if (!gl || !vao) return;
    const g = gl; common(thing); g.activeTexture(g.TEXTURE2); g.uniform1i(thing.at("uArt"), 2); g.bindVertexArray(vao); g.uniform3fv(thing.at("uMid"), WHITE); g.uniform3fv(thing.at("uEdge"), WHITE);
    if (painted !== pot && art.sign) { painted = pot; g.bindTexture(g.TEXTURE_2D, art.sign); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, sign(pot)); g.generateMipmap(g.TEXTURE_2D); }
    // the wheel
    const [wx, wz] = WHEEL_AT, W = 1.2; show("disc", place(wx, 0.905, wz, -spin.angle, W, 1, W), { kind: STUFF.picture, art: art.wheel, cut: [0, 0, 1, 1], made: [0.6, 0.35, 0] });
    show("cone", place(wx, 0.905, wz, -spin.angle, 0.5, 0.17, 0.5), gold); show("tube", place(wx, 1, wz, 0, 0.055, 0.26, 0.055), gold); show("bead", place(wx, 1.3, wz, 0, 0.1), gold);
    for (let i = 0; i < 4; i++) { const a = spin.angle + (i * TAU) / 4; show("bead", place(wx + Math.cos(a) * 0.24, 1.12, wz + Math.sin(a) * 0.24, 0, 0.05), gold); show("tube", place(wx, 1.12, wz, -a, 0.02, 0.24, 0.02, 0, -Math.PI / 2), gold); }
    const ba = spin.angle + spin.ball; if (spin.known >= 0 || (Date.now() + offset) % ROUND > BETS_CLOSE) show("bead", place(wx + Math.cos(ba) * spin.out, spin.up, wz + Math.sin(ba) * spin.out, 0, 0.055), plain(WHITE, 3));
    round?.bets.forEach((b, n) => { const p = people.get(b.user), a = p?.seat?.key === "roulette" ? Math.atan2(p.z - wz, p.x - wx) : ((22.5 + n * 45) * Math.PI) / 180; chips(wx + Math.cos(a) * 2.08, 1.005, wz + Math.sin(a) * 2.08, b.total, hueOf(b.user)); if (b.won) chips(wx + Math.cos(a + 0.13) * 2.3, 1.005, wz + Math.sin(a + 0.13) * 2.3, b.won, hueOf(b.user) + 2); });
    // blackjack
    for (const c of laid) { if (c.wait > 0) continue; const k = ease(c.t), f = c.flip, up = Math.sin(Math.PI * k) * 0.55 + Math.sin(Math.PI * f) * 0.2; show("card", place(mix(c.from[0], c.to[0], k), mix(c.from[1], c.to[1], k) + up, mix(c.from[2], c.to[2], k), c.ry + (1 - k) * 2.4, 0.4, 1, 0.56, 0, Math.PI * (1 - f)), { kind: STUFF.card, art: art.cards, cut: [c.face % 13, Math.floor(c.face / 13), 1, 1] }); }
    table?.hands.forEach((h) => { const [x, z] = bjPoint(h.seat, 1.92, h.hand ? 0.34 : 0); chips(x, 1.015, z, h.bet, hueOf(h.user)); if (h.won) { const [a, b] = bjPoint(h.seat, 2.12, h.hand ? 0.6 : 0.28); chips(a, 1.015, b, h.won, hueOf(h.user) + 2); } });
    // dice
    if (thrown) {
      const t = clamp(thrown.t / LONG, 0, 1), rolls = thrown.duel.rolls!.slice(thrown.round * 4, thrown.round * 4 + 4), face: Record<number, [number, number]> = { 1: [0, 0], 6: [Math.PI, 0], 2: [0, Math.PI / 2], 5: [0, -Math.PI / 2], 3: [-Math.PI / 2, 0], 4: [Math.PI / 2, 0] };
      thrown.dice.forEach((d, i) => { const e = 1 - (1 - t) ** 2.4, left = (1 - t) ** 2, [rx, rz] = face[rolls[i]!]!, y = 0.47 + Math.abs(Math.cos(t * Math.PI * 2.5)) * 1.7 * (1 - t) ** 1.6; show("box", place(DICE[0] + mix(d.sx, d.x, e), y, DICE[1] + mix(d.sz, d.z, e), d.ry + left * d.spin * 0.5, 0.64, 0.64, 0.64, rx + left * d.spin * 1.3, rz + left * d.spin), { kind: STUFF.picture, art: art.dice, cut: [0, 0, 1, 1], c: i < 2 ? [1, 0.55, 0.82] : [0.5, 0.86, 1], made: [1.2, 0.1, 0] }); });
    }
    // slot machines
    machines.forEach((m, i) => {
      const { x, z, fx, fz, h } = faces[i]!, r = m.reels;
      g.uniform3f(thing.at("uReel"), r[0]!.at, r[1]!.at, r[2]!.at); g.uniform3f(thing.at("uReelFast"), ...(r.map((q) => clamp(Math.abs(q.v) / 26, 0, 1)) as RGB));
      show("quad", place(x + fx * 0.165, 1.84, z + fz * 0.165, h, 1.46, 1.2, 1), { kind: STUFF.reels, art: art.reels, made: [m.glow > 0 ? m.lit : 0, 0, 0] });
      show("quad", place(x + fx * 0.2, 2.87, z + fz * 0.2, h, 1.2, 0.375, 1), { kind: STUFF.picture, art: art.sign, cut: [0, 0, 1, 1], made: [0, 0.4, 0] });
      const l = times(place(x + fx * 0.05 + fz * 1.02, 1.35, z + fz * 0.05 - fx * 1.02, h), place(0, 0, 0, 0, 1, 1, 1, m.lever * 1.75 - 0.15)); show("tube", times(l, place(0, 0, 0, 0, 0.035, 0.78, 0.035)), gold); show("bead", times(l, place(0, 0.84, 0, 0, 0.115)), plain(PAINT.red, 2));
    });
    // hats on the shop's counter, the way home
    const [sx, sz] = SHOP, sl = Math.hypot(sx, sz), dx = -sx / sl, dz = -sz / sl, plainAura = { core: lin("#8a3dff"), mid: lin("#c22bff"), edge: lin("#ffc0ff") };
    (["wizard", "crown", "cap"] as const).forEach((k, i) => { const s = (i - 1) * 1.05, w = 0.36; wear(k, times(place(sx + dx * 2.35 + dz * s, 1.39 + Math.sin(time * 1.6 + i) * 0.035, sz + dz * 2.35 - dx * s, time * 0.7 + i, w), place(0, -0.72, 0)), i, plainAura); });
    show("quad", place(HOME[0], 2.1, HOME[1], Math.PI, 3.66, 3.66, 1), { kind: STUFF.swirl });
    if (here > 0.15) { for (const b of people.values()) body(b); body(dealer); }
    g.activeTexture(g.TEXTURE0); g.bindVertexArray(null);
  }

  function light(common: (p: Program) => void, tall: number) {
    if (!gl || !vao) return;
    const g = gl; g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.depthMask(false);
    common(stain); g.bindVertexArray(vao); g.enable(g.POLYGON_OFFSET_FILL); g.polygonOffset(-2, -2);
    const lay = (x: number, y: number, z: number, r: number, c: RGB, a: number, made: [number, number, number, number]) => { const m = place(x + ISLAND[0], y + ISLAND[1], z + ISLAND[2], 0, r, 1, r); g.uniformMatrix4fv(stain.at("uModel"), false, m); g.uniform4f(stain.at("uColor"), c[0], c[1], c[2], a); g.uniform4f(stain.at("uMade"), ...made); const q = shapes.ranges.disc; g.drawElements(g.TRIANGLES, q.count, g.UNSIGNED_SHORT, q.from * 2); };
    for (const b of [...people.values(), dealer]) {
      const lift = b.seat && !b.hop ? seatOf(b.seat.key, b.seat.i).y : 0, up = Math.max(0, b.y - lift), s = 1 / (1 + up * 0.35), c = lin((AURAS[b.look.aura] ?? AURAS.violet).mid);
      lay(b.x, lift + 0.025, b.z, (lift ? 0.5 : 0.95) * (1 + up * 0.12), [0, 0, 0], 0.62 * s, [0, 0, 0, 1]);
      if (!lift) lay(b.x, 0.03, b.z, 1.7, c, 0.3 * s, [0, 0, 0, 0]);
      if (b === self && !lift) lay(b.x, 0.035, b.z, 0.95, lin((AURAS[b.look.aura] ?? AURAS.violet).edge), 0.5 * s, [1, 0.8, 0.05, 0]);
    }
    if (near && !self.seat) { const [x, z] = STATIONS[near].at; lay(x, 0.04, z, near.startsWith("slots") ? 1.75 : near === "home" ? 2.2 : 3.4, GOLD, 0.55 + Math.sin(time * 4) * 0.2, [1, 0.93, 0.022, 0]); }
    if (goal && !goal.key) lay(goal.x, 0.04, goal.z, 0.5 + Math.sin(time * 7) * 0.05, WHITE, 0.8, [1, 0.78, 0.08, 0]);
    g.disable(g.POLYGON_OFFSET_FILL);
    let n = 0; for (const b of bits) { const k = b.t / b.for, a = Math.min(1, k * 9) * (1 - Math.max(0, k - 0.55) / 0.45); cloud.set([b.x + ISLAND[0], b.y + ISLAND[1], b.z + ISLAND[2], b.size, ...b.c, a, b.kind, b.turn], n++ * 10); }
    if (n) { common(bit); g.uniform1f(bit.at("uHeight"), tall); g.bindVertexArray(bitsVao); g.bindBuffer(g.ARRAY_BUFFER, bitsBuffer); g.bufferSubData(g.ARRAY_BUFFER, 0, cloud.subarray(0, n * 10)); g.drawArrays(g.POINTS, 0, n); }
    g.depthMask(true); g.disable(g.BLEND); g.bindVertexArray(null);
  }

  const shoe: V3 = [BJ[0] - 2.1, 1.25, BJ[1] + 0.35];
  const scene: Scene = {
    eye: guestEye, look: guestLook, build, step, solid, light,
    push(x, y) { pushX = x; pushY = y; },
    jump() { if (self.y <= 0.01 && !self.hop && !self.seat && falling < 0) { self.vy = 7; self.y = 0.011; self.squash = 0.2; on.sound("jump"); } },
    turn(dx, dy) { yaw += dx; pitch = clamp(pitch + dy, 0.08, 1.15); handled = 0; },
    zoom(by) { reachTo = clamp(reachTo * by, 4, 11); },
    tap(x, y) {
      if (self.seat || falling >= 0) return;
      const { n, r, u } = project(0, 0, 0), d = [0, 1, 2].map((i) => n[i]! + r[i]! * x * shape.tanX + u[i]! * y * shape.tanY), h = guestEye[1] - ISLAND[1];
      if (d[1]! > -0.01) return;
      const at = { x: guestEye[0] - ISLAND[0] - (d[0]! * h) / d[1]!, z: guestEye[2] - ISLAND[2] - (d[2]! * h) / d[1]! };
      // tables are tall, so the point where the ray passes table height counts too
      const lift = 1.1, up = { x: guestEye[0] - ISLAND[0] - (d[0]! * (h - lift)) / d[1]!, z: guestEye[2] - ISLAND[2] - (d[2]! * (h - lift)) / d[1]! };
      for (const [sx, sz, sr] of SOLID) if (Math.hypot(at.x - sx, at.z - sz) < sr || Math.hypot(up.x - sx, up.z - sz) < sr) { const key = STATION_KEYS.find((k) => Math.hypot(STATIONS[k].at[0] - sx, STATIONS[k].at[1] - sz) < 1.2); if (key) return scene.travel(key); }
      if (Math.hypot(at.x, at.z) > FLOOR + 3) return;
      clear(at); goal = { ...at, key: null, t: 0, stuck: 0 };
    },
    travel(key) { if (self.seat) leaveSeat(self); const s = STATIONS[key].seats[Math.max(0, scene.freeSeat(key))]!; const c = STATIONS[key].at, dx = s.at[0] - c[0], dz = s.at[1] - c[1], l = Math.hypot(dx, dz) || 1; const at = { x: s.at[0] + (dx / l) * 0.5, z: s.at[1] + (dz / l) * 0.5 }; clear(at); goal = { ...at, key, t: 0, stuck: 0 }; },
    sit(key, i) { goal = null; takeSeat(self, key, i); near = null; on.near(null); on.heading(); },
    rise() { leaveSeat(self); yaw = Math.atan2(eye[0] - self.x, eye[2] - self.z); handled = 0; on.heading(); },
    seated: () => self.seat,
    freeSeat(key) { const taken = new Set([...people.values()].filter((b) => b !== self && b.seat?.key === key).map((b) => b.seat!.i)); const all = STATIONS[key].seats.map((s, i) => ({ i, d: Math.hypot(s.at[0] - self.x, s.at[1] - self.z) })).filter((s) => !taken.has(s.i)).sort((a, b) => (key === "blackjack" ? Math.abs(a.i - 2) - Math.abs(b.i - 2) : 0) || a.d - b.d); return all[0]?.i ?? -1; },
    land(after = 0) { [self.x, self.z] = SPAWN; self.vx = self.vz = 0; self.seat = null; self.hop = null; self.a = 0; yaw = 0; pitch = 0.24; self.born = 1; if (still) { self.y = 0; falling = -1; } else { falling = 1.05 + after; self.y = 30; } eye.splice(0, 3, 0, 3.9, 15.6); look.splice(0, 3, 0, 1, SPAWN[1]); on.heading(); },
    leap() { if (self.seat) leaveSeat(self); goal = null; self.hop = null; self.squash = 0.4; hopTo(self, self.x, 26, self.z, 0); self.hop!.for = 0.9; ring(self.x, self.z, lin(AURAS[self.look.aura].edge)); },
    person(id, l, at) {
      const b = people.get(id); if (b) { b.look = l; b.gone = 0; return; }
      const n = born(id, l, at?.x ?? SPAWN[0], at?.z ?? SPAWN[1]); n.heard = time; if (at?.a !== undefined) n.a = at.a; people.set(id, n); if (at?.s) scene.moved(id, { x: n.x, z: n.z, a: n.a, vx: 0, vz: 0, s: at.s }); ring(n.x, n.z, lin((AURAS[l.aura] ?? AURAS.violet).edge), 22, 2.4);
    },
    gone(id) { const b = people.get(id); if (b && b !== self && !b.gone) { b.gone = 0.001; ring(b.x, b.z, lin((AURAS[b.look.aura] ?? AURAS.violet).edge), 22, 2); } },
    moved(id, s) {
      const b = people.get(id); if (!b || b === self) return;
      b.heard = time; const [key, i] = (s.s ?? "").split(":"), seat = key && key in STATIONS ? { key: key as StationKey, i: Math.abs(Number(i) || 0) % STATIONS[key as StationKey].seats.length } : null;
      if (seat) { if (b.seat?.key !== seat.key || b.seat.i !== seat.i) takeSeat(b, seat.key, seat.i); return; }
      if (b.seat) leaveSeat(b);
      const v = Math.hypot(s.vx, s.vz), k = v > SPEED ? SPEED / v : 1, at = { x: s.x, z: s.z }; clear(at); b.tx = at.x; b.tz = at.z; b.vx = s.vx * k; b.vz = s.vz * k; if (!v) b.a = s.a;
    },
    mine: () => ({ x: self.x, z: self.z, a: self.a, vx: self.vx, vz: self.vz, s: self.seat ? `${self.seat.key}:${self.seat.i}` : null }),
    wave(id, joy) { const b = people.get(id); if (!b) return; if (joy) b.joy = 1.6; else b.wave = 1.8; b.squash = 0.14; },
    burst(id, coins) { const b = people.get(id); if (!b) return; b.joy = 1.4; fountain(b.x, b.y + 1.1, b.z, clamp(Math.round(6 + Math.sqrt(coins) * 1.3), 8, 90), 5 + Math.min(3, coins / 1500)); },
    jackpot(id) { const b = people.get(id); if (!b) return; b.joy = 6; shake = 1.2; for (let i = 0; i < 7; i++) setTimeout(() => fountain(b.x, b.y + 1.1, b.z, 90, 7.5, 4.5), i * 420); for (let i = 0; i < some(260); i++) spark({ x: (Math.random() - 0.5) * 30, y: 7 + Math.random() * 9, z: (Math.random() - 0.5) * 30, vy: -1, for: 4 + Math.random() * 2, size: 0.16, c: GOLD, kind: 1, fall: 1.4, spin: 7, floor: true }); },
    fitting(hat, trail) { tried = { hat, trail }; self.squash = 0.16; },
    clock(o) { offset = o; },
    roulette(r) { round = r; },
    table(t) {
      const was = table; table = t; if (!t) { laid.length = 0; return; }
      if (was?.round !== t.round) laid.length = 0;
      const seen = new Set<string>(); let late = laid.length ? 0 : 0.1;
      const lay = (key: string, face: number, to: V3, ry: number, hidden = false) => {
        seen.add(key); const c = laid.find((x) => x.key === key);
        if (c) { c.face = face; c.hidden = hidden; if (c.to[0] !== to[0] || c.to[2] !== to[2]) { c.from = [...c.to]; c.to = to; c.t = 0.3; } return; }
        laid.push({ key, face, hidden, from: shoe, to, ry, t: still ? 1 : 0, wait: still ? 0 : late, flip: still && !hidden ? 1 : 0 }); late += 0.24;
      };
      const wide = Math.max(2, t.dealer.length), hole = t.phase === "play" && t.dealer.length === 1;
      for (let i = 0; i < 2; i++) {
        for (const h of t.hands) if (h.cards[i] !== undefined) putCard(h, i);
        if (t.dealer[i] !== undefined) lay(`d${i}`, t.dealer[i]!, [BJ[0] + (i - (wide - 1) / 2) * 0.45, 1.03, BJ[1] + 0.5], 0); else if (i === 1 && hole) lay("d1", 0, [BJ[0] + 0.225, 1.03, BJ[1] + 0.5], 0, true);
      }
      for (const h of t.hands) for (let i = 2; i < h.cards.length; i++) putCard(h, i);
      for (let i = 2; i < t.dealer.length; i++) { late += 0.18; lay(`d${i}`, t.dealer[i]!, [BJ[0] + (i - (wide - 1) / 2) * 0.45, 1.03, BJ[1] + 0.5], 0); }
      function putCard(h: Table["hands"][number], i: number) {
        const split = t!.hands.some((x) => x.seat === h.seat && x.hand !== h.hand), side = (split ? (h.hand ? 0.36 : -0.36) : 0) + (i - (h.cards.length - 1) / 2) * (split ? 0.13 : 0.19), [x, z] = bjPoint(h.seat, 1.38 - i * 0.05, side), [ox, oz] = bjPoint(h.seat, 1);
        lay(`${h.seat}.${h.hand}.${i}`, h.cards[i]!, [x, 1.03 + i * 0.009, z], Math.atan2(ox - BJ[0], oz - BJ[1]));
      }
      for (let i = laid.length - 1; i >= 0; i--) if (!seen.has(laid[i]!.key)) laid.splice(i, 1);
    },
    duel(d, done) { if (d.rolls?.length) { if (still) { toss(d, d.rolls.length / 4 - 1, done); thrown!.t = LONG; } else toss(d, 0, done); } },
    pull(i) { const m = machines[i]!; m.pulled = 1; m.lit = 0; m.glow = 0; m.t = 0; m.stops = null; m.done = null; m.reels.forEach((r) => { r.to = null; r.v = still ? 0 : 12; }); },
    halt(i, stops, quick, done) {
      const m = machines[i]!; m.stops = stops; m.done = done ?? null; const t = Math.max(m.t + 0.12, quick ? 0.3 : 0.75);
      m.reels.forEach((r, k) => {
        const to = stops[k]! + 1; if (still) { r.at = to; r.v = 0; r.to = to; r.stopAt = 0; return; }
        r.stopAt = t + k * (quick ? 0.12 : 0.42); setTimeout(() => { if (m.stops === stops && i !== 5) on.sound("stop"); }, Math.max(0, (r.stopAt - m.t) * 1000 + 90));
        // aim a little ahead of where the reel will be when it starts to brake
        const then = r.at + 27 * (r.stopAt - m.t) + 1.2; r.to = to + Math.ceil((then - to) / 24) * 24; r.at = r.to - 27 * (r.stopAt - m.t) - 1.2; r.v = 27;
      });
    },
    slack(i) { const m = machines[i]!; m.stops = null; m.done = null; m.reels.forEach((r) => { r.stopAt = 0; r.to = Math.ceil(r.at + 1); }); },
    pot(n) { pot = n; },
    room(x, y) { wantX = x; wantY = y; },
    calm(v) { still = v; },
    head(id) { if (id === "wheel") { const p = project(WHEEL_AT[0], 1.75, WHEEL_AT[1]); return p.d < 0.6 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05 ? null : { x: ((p.x + 1) / 2) * shape.width, y: ((1 - p.y) / 2) * shape.height, near: clamp(7 / p.d, 0.4, 1.2) }; } const b = id === "dealer" ? dealer : people.get(id); if (!b || b.gone) return null; const p = project(b.x, b.y + SIZE * 2.05 + (b.look.hat ? 0.42 : 0), b.z); return p.d < 0.6 || Math.abs(p.x) > 1.15 || Math.abs(p.y) > 1.15 ? null : { x: ((p.x + 1) / 2) * shape.width, y: ((1 - p.y) / 2) * shape.height, near: clamp(9 / p.d, 0.5, 1.2) }; },
    people: () => [...people.keys()],
  };
  return scene;
}
export { UP };
export type { StationKey, XZ };
