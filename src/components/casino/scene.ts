import { AURAS } from "@/lib/auras";
import { ROUND, BETS_CLOSE, heightAt, WHEEL, winningLines, LINES } from "@/lib/casino/rules";
import type { HatKey, TrailKey } from "@/lib/casino/things";
import type { Cave, Duel, Rocket, RouletteRound, Table } from "@/lib/casino/types";
import type { Guest, Program, V3 } from "../world/engine";
import { ISLAND } from "../world/places";
import { cards, CUP_COLOURS, dice, FIELD_COLOURS, lucky, PEG, reels, sign, stars, wheel } from "./art";
import { before, BJ, bjPoint, CAVE, DICE, FLOOR, FOUNTAIN, HOME, LUCKY, ROCKET, SHOP, SOLID, SPAWN, STARS, STATION_KEYS, STATIONS, WHEEL_AT, type StationKey, type XZ } from "./floor";
import { WEAPON_KEYS, type WeaponKey } from "./arms";
import { colours, drawBody, feels, lin, moveBody, newBody, RUNS, speed, type Body, type Colours, type Look, type RGB, type Stuff } from "./body";
import { fitsBlow, stance, strikePose, WEAPONS, type Blow } from "./arms";
import { createFight, RING, type Sounds } from "./fight";
import { BONES, dash as dashing, follow, point, pose as posed, REST as RESTING, skeleton, type Mood, type Pose } from "./figure";
import { airborne, clear, DISCS, EDGE, fall, FLIP, move, PACE, PEAK, press, told, turn as nearer, under, WALL, WALLS, wallAt, type High } from "./moves";
import { force, mood, settle, tremble, type Recoil } from "./mood";
import { createAngel } from "./angel";
import { company, type Company } from "./cast";
import { BIT_FRAG, BIT_VERT, STAIN_FRAG, STAIN_VERT, STUFF, THING_FRAG, THING_VERT } from "./shaders";
import { makeShapes, place, times, type Mat, type ShapeKey } from "./shapes";

// Everything in the casino that moves: people, camera, wheel, reels, cards, dice, coins. Nothing here decides a game;
// it plays back what the database said. Positions are on the floor's own axes (see floor.ts) and move to the island when drawn.
const TAU = Math.PI * 2;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const turnTo = (a: number, b: number, k: number) => a + (((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI) * k;
const GOLD: RGB = lin("#ffc65c"), WHITE: RGB = [1, 1, 1], INK: RGB = lin("#1d0a33");
const PAINT = { pink: lin("#ff3da5"), red: lin("#f0304f"), cream: lin("#fff0dc"), green: lin("#27c58a"), blue: lin("#4c7dff"), purple: lin("#7a2bff"), night: lin("#2a1360"), ice: lin("#9fe8ff"), black: lin("#1b1026") };
const CHIP = [lin("#b400ff"), lin("#ff3d8b"), lin("#2fb7ff"), lin("#2fd08a"), lin("#ffb13d"), lin("#f4f0ff")];

export type { Look };
/** What travels between players: where someone is, where they are heading, and the seat they took. */
export type Step = { x: number; z: number; a: number; vx: number; vz: number; s?: string | null; /** The weapon they carry, and whether they stay out of fights. */ w?: number; p?: 0 | 1; /** How high they are, and what their feet do there. */ h?: High };
type Bit = { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; for: number; size: number; c: RGB; kind: number; turn: number; spin: number; fall: number; floor: boolean };
type Reel = { at: number; v: number; to: number | null; stopAt: number };
type Machine = { reels: Reel[]; lever: number; pulled: number; lit: number; glow: number; stops: number[] | null; done: (() => void) | null; t: number };
type Card = { key: string; face: number; hidden: boolean; from: V3; to: V3; ry: number; t: number; wait: number; flip: number };
type Throw = { duel: Duel; t: number; round: number; done: () => void; dice: { x: number; z: number; ry: number; sx: number; sz: number; spin: number }[]; told: boolean };

type Star = { way: number[]; t: number; row: number; own: boolean; risk: number; done: (() => void) | null; c: RGB };
/** A great win: the air is drawn in for `wait` seconds, then it blows. */
type Nova = { id: string; tier: 2 | 3; t: number; wait: number; at: V3; blown: boolean };
const DROP = 0.19, DROPS = 0.3 + 12 * DROP + 0.16;
const HAZE = [lin("#ffd86a"), lin("#ff5cb8"), lin("#7fe0ff"), lin("#c58bff"), WHITE];

export type Scene = Guest & {
  /** Where the player wants to go, seen from the camera: x to the right, y ahead. */
  push: (x: number, y: number) => void;
  /** Space goes down or comes up again; how long it was held says how high. */
  jump: (down?: boolean) => void;
  /** Down low: a slide out of a run, slow steps otherwise. */
  crouch: (on: boolean) => void;
  /** Through the own eyes, or from behind. `inside` tells what is on the screen right now. */
  view: (first: boolean) => void; inside: () => boolean;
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
  feel: (id: string, mood: Mood) => void;
  /** For the menu: the camera comes round to the front, and the weapon may be shown. */
  pose: (on: boolean, armed?: boolean) => void;
  // the play fights
  strike: () => void; great: () => boolean; dodge: () => void; /** 1 right after a dash, 0 once the next one may come. */ rest: () => number; arm: (w: WeaponKey) => void; peace: (on: boolean) => void; heard: (id: string, b: unknown) => void;
  fighter: () => { hp: number; power: number; arms: WeaponKey; peace: boolean; down: boolean; busy: boolean };
  /** Life over somebody's head, or null while there is nothing to tell. */
  health: (id: string) => number | null;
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
  /** Lets a star fall this way through the pegs. */
  star: (way: number[], risk: number, own: boolean, done?: () => void) => void;
  risk: (risk: number) => void;
  /** Turns the lucky wheel to this field. */
  lucky: (field: number, own: boolean, done?: () => void) => void;
  cave: (c: Cave | null) => void;
  rocket: (r: Rocket | null) => void;
  /** The whole world celebrates this person. */
  nova: (id: string, tier: 2 | 3) => void;
  /** A knock against the camera. */
  punch: (hard: number) => void;
  /** Whether the camera may fly about. */
  wild: (on: boolean) => void;
  /** How much of the screen's right and bottom the controls cover. */
  room: (right: number, bottom: number) => void;
  calm: (on: boolean) => void;
  /** Where someone's head is on the screen in pixels, or null when out of sight. */
  head: (id: string) => { x: number; y: number; near: number } | null;
  people: () => string[];
};
export type Listeners = { near: (key: StationKey | null) => void; heading: () => void; arrived: (key: StationKey) => void; sound: (name: "step" | "jump" | "double" | "kick" | "wall" | "slide" | "peak" | "land" | "tick" | "stop" | "card" | "dice" | "ball" | "drop" | "peg", n?: number) => void; boom: (at: V3, power: number) => void; frame: () => void; /** The wheel went past the closest, or back out. */ view: (first: boolean) => void; fight: { send: (b: Blow) => void; sound: Sounds; out: (who: string, by: string, w: WeaponKey) => void; met: (n: number) => void } };

export function createScene(me: string, mine: Look, on: Listeners): Scene {
  const shapes = makeShapes(), people = new Map<string, Body>(), bits: Bit[] = [], MOST = 2400;
  const born = newBody;
  const self = born(me, mine, ...SPAWN); people.set(me, self);
  const dealer = born("dealer", { name: "Dealer", aura: "eclipse", hat: "tophat", trail: null }, BJ[0], BJ[1] - 1.35); dealer.a = 0; dealer.born = 1; dealer.peace = true;
  let gl: WebGL2RenderingContext | null = null, thing: Program, stain: Program, bit: Program, vao: WebGLVertexArrayObject | null = null, bitsVao: WebGLVertexArrayObject | null = null, bitsBuffer: WebGLBuffer | null = null;
  let art = {} as Record<"reels" | "wheel" | "cards" | "dice" | "sign" | "stars" | "lucky", WebGLTexture | null>, pot = 0, painted = -1;
  const cloud = new Float32Array(MOST * 10);
  let time = 0, still = false, offset = 0, pushX = 0, pushY = 0, yaw = 0, pitch = 0.24, reach = 7.6, reachTo = 7.6, handled = 0, goal: { x: number; z: number; key: StationKey | null; t: number; stuck: number } | null = null;
  let near: StationKey | null = null, stepped = 0, shape = { tanX: 1, tanY: 0.577, width: 1, height: 1 }, roomX = 0, roomY = 0, wantX = 0, wantY = 0, shake = 0, falling = -1, tilt = 0, posing = false, shows = false, lean = 0, glow = 0, gloom = 0, here = 0;
  // through the own eyes: wanted, how far in, looking up or down, the give of the knees, and what the hands do
  let first = false, inner = 0, inside = false, nod = 0, dip = 0, dipping = 0, wide = 0, bank = 0, level = 0, pinched = 0, pinched0 = 0, peaked = false; const hands: Pose = { ...RESTING }, litUp = WALLS.map(() => ({ glow: 0, at: 0 }));
  const eye: V3 = [0, 3.8, 15.8], look: V3 = [0, 1, 9];
  const guestEye: V3 = [0, 0, 0], guestLook: V3 = [0, 0, 0];

  // ───── what the lens does
  const recoil: Recoil = { x: 0, y: 0, vx: 0, vy: 0 };
  /** A hit: how hard it trembles, and where it throws the camera. */
  const jolt = (hard: number, x = 0, y = 0) => { shake = Math.max(shake, hard); recoil.vx += x; recoil.vy += y; };
  let ripple: { at: V3; t: number; power: number } | null = null;
  const stir = (x: number, y: number, z: number, power: number) => { ripple = { at: [x + ISLAND[0], y + ISLAND[1], z + ISLAND[2]], t: 0, power }; };

  // ───── the games
  let round: RouletteRound | null = null, table: Table | null = null, spin = { angle: 0, ball: 0, out: 1.33, up: 1.03, known: -1, from: 0, d: 0, t0: 0, rolling: false }, thrown: Throw | null = null;
  const laid: Card[] = [];
  const machines: Machine[] = [0, 1, 2, 3, 4].map((m) => ({ reels: [0, 1, 2].map((r) => ({ at: (m * 7 + r * 5) % 24, v: 0, to: null, stopAt: 0 })), lever: 0, pulled: 0, lit: 0, glow: 0, stops: null, done: null, t: 0 }));
  const faces = [0, 1, 2, 3, 4].map((m) => { const [x, z] = STATIONS[`slots${m}` as StationKey].at, l = Math.hypot(x, z); return { x, z, fx: -x / l, fz: -z / l, h: Math.atan2(-x, -z) }; });

  const stand = (at: XZ) => { const h = Math.atan2(-at[0], -at[1]); return { at, h, m: place(at[0], 0, at[1], h) }; };
  const pad = stand(ROCKET), fortune = stand(LUCKY), board = stand(STARS), cavern = stand(CAVE);
  /** A place near a stand, seen from its front: to the right, up, forwards. */
  const from = (s: { at: XZ }, x: number, y: number, z: number): V3 => { const [a, b] = before(s.at, z, -x); return [a, y, b]; };
  const fallen: Star[] = []; let risk = 1, paintedRisk = -1, cups = new Float32Array(13);
  const luck = { angle: 0, from: 0, to: 0, t: 0, for: 0, own: false, done: null as (() => void) | null };
  let cave: Cave | null = null, caveT = 0, ride: Rocket | null = null, flown = 0, wrecked = 0;
  const clock = () => Date.now() + offset;
  /** The comet's way through the sky, `ms` after it took off. */
  function cometAt(ms: number): V3 { const s = Math.max(0, ms / 1000), y = 0.3 + (3.1 * s * s) / (s + 1.3), r = Math.min(3.2, s * 0.32), a = s * 1.3; return [ROCKET[0] + Math.cos(a) * r - r, y, ROCKET[1] + Math.sin(a) * r]; }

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
  function takeSeat(b: Body, key: StationKey, i: number) { const s = seatOf(key, i); b.seat = { key, i, high: s.y > 0.5 }; b.ready = 0; b.strike = null; hopTo(b, s.at[0], s.y, s.at[1]); }
  function leaveSeat(b: Body) {
    if (!b.seat) return;
    const s = seatOf(b.seat.key, b.seat.i), c = STATIONS[b.seat.key].at; let dx = s.at[0] - c[0], dz = s.at[1] - c[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    b.seat = null; hopTo(b, s.at[0] + dx * 1.05, 0, s.at[1] + dz * 1.05, 0.5); b.tx = s.at[0] + dx * 1.05; b.tz = s.at[1] + dz * 1.05;
  }
  const fight = createFight({
    self, people, time: () => time, still: () => still, tame: () => tame, spark: (b) => spark(b), some: (n) => some(n), ring: (x, z, c, n, v) => ring(x, z, c, n, v), clear: (b) => clear(b), jolt, stir,
    wave: (x, y, z, r, long, c, tilt = 0) => void waves.push({ x, y, z, r, t: 0, for: long, c, tilt }), punch: (n) => { knock = Math.min(1, Math.max(knock, n)); },
    dashed: (a) => { const c = colours(self.look.aura); waves.push({ x: self.x, y: self.y + 0.8, z: self.z, r: 1.3, t: 0, for: 0.3, c: c.edge, tilt: Math.PI / 2 }); if (!still && !tame) lens = Math.max(lens, 0.3); for (let i = 0; i < some(18); i++) spark({ x: self.x, y: self.y + 0.2 + Math.random() * 1.1, z: self.z, vx: -Math.sin(a) * (3 + Math.random() * 7), vy: (Math.random() - 0.5) * 1.4, vz: -Math.cos(a) * (3 + Math.random() * 7), for: 0.4, size: 0.2, c: i % 2 ? c.edge : c.mid }); },
    ready: () => falling < 0 && !posing && !self.seat && here > 0.95 && !nova, ...on.fight,
  });
  function walk(dt: number) {
    const b = self; let x = 0, z = 0; b.go.flip = b.dash > 0 || b.strike ? 0 : b.go.flip;
    if (b.seat || falling >= 0) { pushX = b.seat ? pushX : 0; return; }
    if (fight.bound()) { goal = null; return; }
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
        if (goal.t > 7 || goal.stuck > 1.2) { const g = goal; goal = null; b.go.wall = null; hopTo(b, g.x, 0, g.z, 2); if (g.key) setTimeout(() => on.arrived(g.key!), 900); }
      }
    }
    if (b.hop) return;
    const { did, hard } = move(b, x, z, dt), c = colours(b.look.aura); if (b.go.flip) b.mood = null;
    for (const d of did) {
      if (d === "jump") { b.squash = 0.2; on.sound("jump"); for (let i = 0; i < some(8); i++) spark({ x: b.x, y: b.y + 0.05, z: b.z, vx: (Math.random() - 0.5) * 3, vy: 0.4, vz: (Math.random() - 0.5) * 3, for: 0.4, size: 0.2, c: c.edge }); }
      else if (d === "double") { b.squash = 0.16; on.sound("double"); waves.push({ x: b.x, y: b.y + 0.05, z: b.z, r: 1.5, t: 0, for: 0.38, c: c.edge, tilt: 0 }); for (let i = 0; i < some(20); i++) { const a = Math.random() * TAU; spark({ x: b.x, y: b.y + 0.1, z: b.z, vx: Math.cos(a) * 3, vy: -1.5 - Math.random() * 2, vz: Math.sin(a) * 3, for: 0.45, size: 0.22, c: i % 2 ? c.edge : c.mid }); } }
      else if (d === "kick" || d === "wall") { on.sound(d); const r = Math.hypot(b.x, b.z), ux = b.x / r, uz = b.z / r, hard = d === "kick"; jolt(hard ? 0.28 : 0.2, 0, hard ? 1.4 : -0.8); if (hard && !still && !tame) lens = Math.max(lens, 0.16); const n = wallAt(b.x, b.z); if (n >= 0) litUp[n] = { glow: 1, at: Math.atan2(-b.z, b.x) }; for (let i = 0; i < some(hard ? 24 : 12); i++) spark({ x: b.x + ux * 0.35, y: b.y + 0.2, z: b.z + uz * 0.35, vx: -ux * 3 * Math.random() + (Math.random() - 0.5) * 4, vy: Math.random() * 3 - 1, vz: -uz * 3 * Math.random() + (Math.random() - 0.5) * 4, for: 0.45, size: 0.2, c: i % 2 ? c.edge : WHITE }); }
      else if (d === "slide") { on.sound("slide"); b.ready = Math.min(b.ready, 0.2); if (!still && !tame) lens = Math.max(lens, 0.12); }
      else if (d === "land") { thump(b, clamp(hard * 0.045, 0.1, 0.5)); dipping -= Math.min(3.4, hard * 0.24); on.sound("land"); if (hard > 13) { b.heavy = still ? 0 : 0.28; jolt(0.5, 0, -2.4); ring(b.x, b.z, c.edge, 20, 4); } if (Math.abs(b.base - DISCS[PEAK]!.y) < 0.01) { if (!peaked) { peaked = true; summit(b); } } else if (b.base < 0.1) peaked = false; }
    }
    if (b.go.slide > 0 && !still) for (let i = 0; i < 2; i++) spark({ x: b.x, y: b.y + 0.06, z: b.z, vx: -b.vx * 0.2 + (Math.random() - 0.5) * 2, vy: 0.6 + Math.random() * 1.6, vz: -b.vz * 0.2 + (Math.random() - 0.5) * 2, for: 0.35, size: 0.16, c: i ? GOLD : c.edge, fall: 5 });
    if (b.go.wall) { const n = wallAt(b.x, b.z); if (n >= 0) litUp[n] = { glow: 1, at: Math.atan2(-b.z, b.x) }; }
  }
  /** Up on the highest disc: a small feast, for the climb alone. */
  function summit(b: Body) { feels(b, "cheer"); on.sound("peak"); for (let i = 0; i < 3; i++) setTimeout(() => { fountain(b.x, b.base + 0.4, b.z, 40, 6, 3); ring(b.x, b.z, GOLD, 30, 5); }, i * 260); waves.push({ x: b.x, y: b.base + 0.1, z: b.z, r: 7, t: 0, for: 0.9, c: GOLD, tilt: 0 }); jolt(0.4, 0, 3); }
  function live(b: Body, dt: number) {
    const own = b === self;
    b.born = Math.min(1, b.born + dt * 2.2); if (b.gone) b.gone += dt;
    const busy = !!b.down || !!b.held || !!b.strike || b.dash > 0; b.heavy = Math.max(0, b.heavy - dt); if (busy) { b.blink -= dt; b.spring += (-b.squash * 210 - b.spring * 13) * dt; b.squash += b.spring * dt; if (b.blink < -0.13) b.blink = 2; if (b.strike && b.strike.n !== 9 && airborne(b) && !b.stop && fall(b, dt, 7)) { b.vy = 0; thump(b, 0.14); if (own) on.sound("land"); } return; }
    if (!own && b !== dealer && !b.seat && !b.hop) {
      // where they should be by now, had they kept their course
      if (time - b.heard > 3.2) b.vx = b.vz = 0;
      const p = { x: b.tx + b.vx * dt, z: b.tz + b.vz * dt }; clear(p); b.tx = p.x; b.tz = p.z;
      const k = 1 - Math.exp(-dt * 9); if (Math.hypot(b.tx - b.x, b.tz - b.z) > 7) hopTo(b, b.tx, under(b.tx, b.tz, b.y), b.tz, 2); else { b.x += (b.tx - b.x) * k; b.z += (b.tz - b.z) * k; }
    }
    const v = speed(b);
    if (b.hop) {
      const h = b.hop; h.t += dt; const k = Math.min(1, h.t / h.for), e = ease(k); b.x = mix(h.from[0], h.to[0], e); b.z = mix(h.from[2], h.to[2], e); b.y = mix(h.from[1], h.to[1], e) + Math.sin(Math.PI * k) * h.high;
      if (h.to[0] !== h.from[0] && !b.seat) b.a = turnTo(b.a, Math.atan2(h.to[0] - h.from[0], h.to[2] - h.from[2]), 0.2);
      if (k >= 1) { b.hop = null; b.y = h.to[1]; b.base = b.seat ? 0 : under(b.x, b.z, b.y); thump(b, 0.22); if (own) on.sound("land"); }
    } else if (falling >= 0 && own) { /* the fall moves it */ }
    else if (own && !fight.bound()) { /* it moves itself, see walk */ }
    else if (!b.seat) {
      const g = b.go; if (!own) { g.flip = Math.max(0, g.flip - dt); g.slide = Math.max(0, g.slide - dt); }
      if (g.wall) { g.wall.t += dt; b.vy -= 4.4 * dt; b.y = clamp(b.y + b.vy * dt, 0, WALL.h - 1.3); const n = wallAt(b.x, b.z); if (n >= 0) litUp[n] = { glow: 1, at: Math.atan2(-b.z, b.x) }; if (g.wall.t > 2.8 || b.y <= 0 || Math.hypot(b.x, b.z) < EDGE - 1.5) g.wall = null; }
      else { const v = b.vy; if (fall(b, dt, 21)) { thump(b, clamp(-v * 0.045, 0.1, 0.5)); b.vy = 0; if (own) on.sound("land"); } }
    }
    if (b.seat && !b.hop) { const c = STATIONS[b.seat.key].at; const away = b.seat.key === "shop" ? Math.PI : 0; b.a = turnTo(b.a, Math.atan2(c[0] - b.x, c[1] - b.z) + away + (away ? Math.sin(time * 0.9 + b.seed) * 0.35 : 0), 1 - Math.exp(-dt * 8)); }
    else if (own && first && !posing && falling < 0 && !goal) b.a = turnTo(b.a, yaw + Math.PI, 1 - Math.exp(-dt * 30));
    else if (v > 0.4) b.a = turnTo(b.a, Math.atan2(b.vx, b.vz), 1 - Math.exp(-dt * 12));
    b.spring += (-b.squash * 210 - b.spring * 13) * dt; b.squash += b.spring * dt;
    if ((b.blink -= dt) < -0.13) b.blink = 1.8 + Math.random() * 4;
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
  /** Lays out the skeleton, and hears the own feet. */
  function pose(b: Body, dt: number) { const was = b.phase, runs = speed(b) > RUNS, beat = (p: number) => Math.floor(p * 2 - (runs ? 0.2 : 0)); moveBody(b, dt, time, b === self && falling >= 0); if (b === self && beat(b.phase) !== beat(was)) { on.sound("step"); if (runs && !still) for (let i = 0; i < 3; i++) spark({ x: b.x, y: b.y + 0.08, z: b.z, vx: (Math.random() - 0.5) * 1.6 - b.vx * 0.12, vy: 0.5 + Math.random() * 0.8, vz: (Math.random() - 0.5) * 1.6 - b.vz * 0.12, for: 0.35, size: 0.2, c: colours(b.look.aura).edge }); } }
  let tried: { hat?: HatKey | null; trail?: TrailKey | null } = {};

  // ───── great wins
  let nova: Nova | null = null, tame = false, lens = 0, knock = 0; const waves: { x: number; y: number; z: number; t: number; for: number; r: number; c: RGB; tilt: number }[] = [];
  let shot: { t: number; for: number; move: (k: number) => { turn?: number; zoom?: number; lift?: number } } | null = null;
  const film1 = (long: number, move: NonNullable<typeof shot>["move"]) => { if (!still && !tame) shot = { t: 0, for: long, move }; };
  function burstOut(n: Nova) {
    const [x, y, z] = n.at, great = n.tier === 3; n.blown = true; on.boom([x + ISLAND[0], y + ISLAND[1], z + ISLAND[2]], great ? 1 : 0.5); jolt(great ? 1.7 : 1.15, (Math.random() - 0.5) * 5, great ? 9 : 5); lens = great ? 1 : 0.55;
    for (let i = 0; i < (great ? 5 : 2); i++) waves.push({ x, y: 0.25 + i * 0.5, z, t: -i * 0.13, for: 1.25, r: 19 - i * 1.5, c: HAZE[i]!, tilt: i ? (Math.random() - 0.5) * 0.5 : 0 });
    // a ball of sparks in all directions, gold thrown high, and after that it rains
    for (let i = 0; i < some(great ? 620 : 240); i++) { const a = Math.random() * TAU, u = Math.random() * 2 - 0.75, h = Math.sqrt(Math.max(0.05, 1 - Math.min(1, u * u))), v = (great ? 15 : 10) * (0.35 + Math.random() * 0.75); spark({ x, y: y + 0.6, z, vx: Math.cos(a) * h * v, vy: u * v * 0.8, vz: Math.sin(a) * h * v, for: 0.9 + Math.random() * 1.3, size: 0.2 + Math.random() * 0.3, c: HAZE[i % 5]!, fall: 3 }); }
    fountain(x, y + 0.8, z, great ? 260 : 120, great ? 10 : 7.5, great ? 6 : 4);
    if (great) for (let i = 0; i < some(420); i++) spark({ x: (Math.random() - 0.5) * 32, y: 9 + Math.random() * 26, z: (Math.random() - 0.5) * 32, vy: -2, for: 5 + Math.random() * 2.5, size: 0.17, c: GOLD, kind: 1, fall: 1.5, spin: 7, floor: true });
    // it lifts everyone off their feet
    for (const b of people.values()) { feels(b, b.id === n.id ? "party" : "cheer"); if (!b.seat && !b.hop && !airborne(b) && !still) { b.vy = great ? 9 : 6; b.y += 0.011; b.go.held = true; } b.squash = 0.3; }
  }
  function glory(dt: number) {
    lens = Math.max(0, lens - dt * (0.35 + lens * 1.1)); knock = Math.max(0, knock - dt * (0.6 + knock * 5));
    for (let i = waves.length - 1; i >= 0; i--) if ((waves[i]!.t += dt) > waves[i]!.for) waves.splice(i, 1);
    if (shot && (shot.t += dt) > shot.for) shot = null;
    if (!nova) return;
    const n = nova, b = people.get(n.id); n.t += dt; if (b && !n.blown) n.at = [b.x, b.y + 1, b.z];
    if (!n.blown) {
      shake = Math.max(shake, 0.85 * (n.t / n.wait) ** 2);
      if (b) b.squash = 0.06 + Math.sin(time * 60) * 0.05 * (n.t / n.wait);
      for (let i = 0, m = still ? 1 : Math.ceil(dt * (200 + 500 * (n.t / n.wait))); i < m; i++) { const a = Math.random() * TAU, u = Math.random() * 1.6 - 0.5, r = 4 + Math.random() * 5, f = 0.35 + Math.random() * 0.2, x = Math.cos(a) * r, z = Math.sin(a) * r, y = u * r * 0.7; spark({ x: n.at[0] + x, y: n.at[1] + y, z: n.at[2] + z, vx: -x / f, vy: -y / f, vz: -z / f, for: f, size: 0.2, c: HAZE[i % 5]! }); }
      if (n.t >= n.wait) burstOut(n);
    } else if (n.t > n.wait + (n.tier === 3 ? 7 : 3.4)) nova = null;
  }

  // ───── the angel in the sky
  const angel = createAngel(); let shed = 0;
  function watch(dt: number) {
    const n = nova, b = (n && people.get(n.id)) || self, joy = !n ? 0 : !n.blown ? clamp(n.t / n.wait, 0, 1) * (n.tier === 3 ? 1 : 0.55) : n.t - n.wait < (n.tier === 3 ? 1.6 : 0.8) ? (n.tier === 3 ? 1 : 0.5) : 0.25;
    angel.step(dt, { at: [b.x, b.y + 1.1, b.z], joy, open: !!n?.blown, still }); if (still) return;
    for (shed += dt * (16 + angel.joy() * 70); shed > 1; shed--) { const [x, y, z] = angel.middle(), a = Math.random() * TAU, r = 3 + Math.random() * 10, big = Math.random() < 0.25; spark({ x: x + Math.cos(a) * r, y: y + (Math.random() - 0.5) * 15, z: z + Math.sin(a) * r * 0.55, vx: (Math.random() - 0.5) * 0.6, vy: 0.3 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 0.6, for: 3 + Math.random() * 2, size: big ? 0.7 : 0.3, c: big ? GOLD : lin("#fff0c4") }); }
    if (Math.random() < dt * 0.5) { const [x, y, z] = angel.middle(), s = Math.random() < 0.5 ? -1 : 1; spark({ x: x + s * (4 + Math.random() * 6), y: y + Math.random() * 5, z: z + 2, vx: s * 0.4, vy: -0.2, vz: 1.6 + Math.random(), for: 7, size: 0.42, c: lin("#fff8ec"), kind: 2, fall: 0.12, spin: 1.4 }); } // now and then a feather comes down
  }

  // ───── the newer games
  function starAt(s: Star): V3 {
    const at = (r: number) => { let n = 0; for (let i = 0; i < r; i++) n += s.way[i]!; return (n - r / 2) * PEG.wide; }, y = (r: number) => (r > 11 ? PEG.cups + 0.02 : PEG.top - r * PEG.tall + 0.075);
    const u = (s.t - 0.3) / DROP; if (u < 0) return [0, y(0) + (1 - (s.t / 0.3) ** 2) * 0.42, 0.24];
    const r = Math.min(11, Math.floor(u)), k = Math.min(1, u - r); return [mix(at(r), at(r + 1), k), mix(y(r), y(r + 1), k * k) + 0.32 * k * (1 - k), 0.24];
  }
  const aboard = () => !!ride?.rides.some((x) => x.user === self.id && x.out === null);
  function newer(dt: number) {
    for (let i = fallen.length - 1; i >= 0; i--) {
      const s = fallen[i]!; s.t += dt; const row = Math.min(12, Math.floor((s.t - 0.3) / DROP));
      if (row > s.row) { s.row = row; const [x, y] = starAt(s), p = from(board, x, y + 0.35, 0.3); if (row < 12) { if (s.own) on.sound("peg", row); if (!still) for (let j = 0; j < 3; j++) spark({ x: p[0], y: p[1], z: p[2], vx: (Math.random() - 0.5) * 1.6, vy: Math.random() * 1.2, vz: (Math.random() - 0.5) * 1.6, for: 0.35, size: 0.1, c: s.c }); } }
      if (s.t >= DROPS && s.done !== undefined && s.row < 99) { s.row = 99; const cup = s.way.reduce((a, b) => a + b, 0); cups[cup] = 1; if (s.own) { knock = Math.max(knock, 0.25); jolt(0.35, 0, -1.6); } const f = s.done; s.done = null; f?.(); }
      if (s.t > DROPS + 0.7) fallen.splice(i, 1);
    }
    for (let i = 0; i < 13; i++) cups[i] = Math.max(0, cups[i]! - dt * 1.1);
    if (luck.for) {
      luck.t += dt; const k = Math.min(1, luck.t / luck.for), was = Math.floor((luck.angle / TAU) * 49 + 0.5); luck.angle = mix(luck.from, luck.to, 1 - (1 - k) ** 3.4);
      if (luck.own && Math.floor((luck.angle / TAU) * 49 + 0.5) !== was) on.sound("tick");
      if (k >= 1) { luck.for = 0; const f = luck.done; luck.done = null; f?.(); }
    } else if (!still && self.seat?.key !== "wheel") luck.angle += dt * 0.12;
    caveT += dt;
    // the comet: flames while it flies, a wreck once we hear it has burst
    if (ride) {
      const t = clock() - ride.flies_at;
      if (ride.crash !== null) { wrecked += dt; }
      else if (t > 0 && t < 29500) {
        const p = cometAt(t); flown += dt * (still ? 20 : 95); if (self.seat?.key === "rocket") shake = Math.max(shake, t < 900 ? 0.95 : aboard() ? 0.3 + Math.min(0.32, p[1] * 0.012) : 0); // it rumbles for those on board
        while (flown > 1) { flown--; const r = () => Math.random() - 0.5; spark({ x: p[0] + r() * 0.3, y: p[1] + 0.1, z: p[2] + r() * 0.3, vx: r() * 2.4, vy: -5 - Math.random() * 3, vz: r() * 2.4, for: 0.7 + Math.random() * 0.7, size: 0.3 + Math.random() * 0.45, c: Math.random() < 0.3 ? WHITE : HAZE[Math.floor(Math.random() * 2)]! }); }
      }
    }
  }

  // ───── the lens: colours for what is played and what happens, and the warps that go with it
  function focus(dt: number) {
    const key = self.seat?.key ?? null, g = scene.glass!, mine = nova && falling < 0 && (nova.id === self.id || !self.seat) ? nova : null, u = mine && !mine.blown ? clamp(mine.t / mine.wait, 0, 1) : 0, after = mine?.blown ? mine.t - mine.wait : -1, great = mine?.tier === 3;
    glow = Math.max(0, glow - dt * 0.6); gloom = Math.max(0, gloom - dt * 0.42);
    if (ripple && (ripple.t += dt) > 0.9) ripple = null;
    const t = ride && key === "rocket" && ride.crash === null ? clock() - ride.flies_at : -1, high = t > 0 ? clamp(cometAt(t)[1] / 24, 0, 1) : 0, riding = high && aboard() ? high : 0;
    g.mood = mood({ at: key, height: high, drawn: u * u, blaze: after < 0 ? 0 : (great ? 1 : 0.75) * (1 - ease((after - 0.5) / (great ? 4.6 : 2.2))), glow, gloom });
    g.haste = after >= 0 && after < 0.4 ? 22 : u ? 9 : glow > 0.4 || gloom > 0.5 ? 10 : 2.6;
    g.free = !still && !tame; g.roll = tilt;
    // everything bends about the winner, or about what the camera looks at
    const c = mine ? mine.at : look; for (let i = 0; i < 3; i++) g.at[i] = c[i]! + ISLAND[i]!;
    const turning = key === "wheel" && luck.for ? luck.t / luck.for : 1, fall = falling > 0 ? clamp(falling * 0.6, 0.15, 0.6) : 0;
    g.pinch = u * u * 0.5 - (after >= 0 ? (great ? 0.42 : 0.26) * Math.exp(-after * 3.6) * Math.cos(after * 11) : 0);
    g.swirl = u * u * u * 0.9 + 0.34 * Math.min(1, turning * 9) * (1 - turning) ** 2.2;
    g.rush = clamp(lens * 0.9 + knock * 0.5 + fall + (self.seat ? 0 : clamp((speed(self) - 7.6) * 0.07, 0, 0.32)) + riding * 0.55 + u * 0.35, 0, 1.4); g.split = clamp(lens * 1.4 + force(shake) * 0.55 + knock * 0.6 + riding * 0.6 + u * 0.8, 0, 2.4);
    const m = fight.bend(); if (m) { for (let i = 0; i < 3; i++) g.at[i] = m.at[i]! + ISLAND[i]!; g.pinch += m.pinch; g.swirl += m.swirl; g.rush = Math.max(g.rush, m.rush); g.split = Math.max(g.split, m.split); }
    g.keep = self.seat || falling >= 0 || inside ? null : { at: [self.x + ISLAND[0], self.y + 0.85 + ISLAND[1], self.z + ISLAND[2]], r: 1.05 };
    g.ripple = ripple ? { at: ripple.at, r: ripple.t * 8, power: ripple.power * (1 - ripple.t / 0.9) ** 1.5 } : null;
  }

  // ───── the camera
  /** Turns the eye about what it looks at. */
  function about(e: V3, l: V3, turn = 0, zoom = 1, lift = 0): V3 { const x = e[0] - l[0], z = e[2] - l[2], c = Math.cos(turn), s = Math.sin(turn); return [l[0] + (x * c - z * s) * zoom, l[1] + (e[1] - l[1]) * zoom + lift, l[2] + (x * s + z * c) * zoom]; }
  function film(dt: number) {
    let quick = 0; const free = !still && !tame, s = self.seat ? STATIONS[self.seat.key] : null, k0 = still ? 1 : 1 - Math.exp(-dt * (s || self.hop ? 3.4 : 7));
    roomX += ((s || posing ? wantX : 0) - roomX) * k0; roomY += (wantY * (s || posing ? 1 : 0.55) - roomY) * k0; reach += (reachTo - reach) * k0; handled += dt;
    let e: V3, l: V3;
    if (s) {
      const back = clamp(0.62 / shape.tanX, 1, 1.7) * (1 + roomX * 0.5 + roomY * 0.18); l = s.look; e = [0, 1, 2].map((i) => mix(s.look[i]!, s.eye[i]!, back)) as V3;
      // at the fountain, you and the water share the picture
      if (self.seat!.key === "fountain") { const mx = (self.x - l[0]) * 0.55, mz = (self.z - l[2]) * 0.55; l = [l[0] + mx, l[1], l[2] + mz]; e = [e[0] + mx * 1.7, e[1] + 0.3, e[2] + mz * 1.7]; }
      // the shop is a mirror: you see yourself, the stall behind you
      if (self.seat!.key === "shop") { const h = Math.hypot(SHOP[0], SHOP[1]), dx = -SHOP[0] / h, dz = -SHOP[1] / h, m = 3.5 * clamp(0.55 / shape.tanX, 1, 1.5); l = [self.x, 1.12, self.z]; e = [self.x + dx * m, 1.55, self.z + dz * m]; }
      // everyone leans in while the ball rolls
      const at = clock() % ROUND, key = self.seat!.key; if (key === "roulette" && at > BETS_CLOSE && at < ROUND - 900 && !still) {
        l = [0, 0.95, 0]; e = [0, 0.95 + 3.3 * back, 1.75 * back];
        // it circles the wheel, sinks lower with the ball, and ends right over the pocket
        if (free) { const u = clamp((at - BETS_CLOSE) / 6500, 0, 1); if (u < 1) e = about([0, 0.95 + mix(3.4, 2.0, ease(u)) * back, mix(1.9, 2.5, ease(u)) * back], l, u * u * 3.6 + u * 1.2); else { const a = spin.angle + spin.ball; l = [Math.cos(a) * 0.5, 0.95, WHEEL_AT[1] + Math.sin(a) * 0.5]; e = [l[0] * 1.5, 0.95 + 2.1 * back, WHEEL_AT[1] + (l[2] - WHEEL_AT[1]) * 1.5 + 0.75 * back]; } }
      }
      if (free && key === "dice" && thrown && thrown.t < LONG + 0.5) { const u = ease(thrown.t / LONG); l = [DICE[0], 0.5, DICE[1]]; e = about([DICE[0], 0.5 + mix(1.5, 4.4, u) * back, DICE[1] + mix(4.6, 2.2, u) * back], l, (1 - u) * 1.7); quick = 6; }
      if (free && key === "plinko") { const f = fallen.findLast((x) => x.own && x.row < 99); if (f) { const [x, y] = starAt(f); l = from(board, x * 0.7, y + 0.35, 0.2); e = from(board, x * 0.7 + Math.sin(f.t * 1.3) * 0.7, y + 0.75, 3.1 * Math.max(1, back * 0.9)); quick = 9; } }
      if (free && key === "wheel" && luck.for) { const u = luck.t / luck.for, v = ease((u - 0.35) / 0.4); l = from(fortune, 0, mix(2.5, 3.6, v), 0.3); e = from(fortune, mix(Math.sin(u * 5) * 1.6, 0.25, v), mix(2.0, 3.75, v), mix(4.4, 2.3, v) * back); quick = 4; }
      if (key === "rocket" && ride) {
        const t = clock() - ride.flies_at, up = ride.crash !== null ? cometAt(climb(ride.crash)) : t > 0 ? cometAt(t) : null;
        if (up && !(ride.crash !== null && wrecked > 1.6)) { const u = Math.min(1, up[1] / 9), side = free ? up[1] * 0.012 : 0; l = [mix(l[0], up[0], u), mix(l[1], up[1] + 0.9, Math.min(1, u * 3)), mix(l[2], up[2], u)]; const [ex, ez] = before(ROCKET, 7.4, 2.4); e = about([ex, l[1] + mix(1, -1.6, u), ez], [up[0], l[1], up[2]], side, 1 + u * 0.15 * back); quick = 7; }
      }
      if (free && key === "blackjack" && table?.phase === "play" && table.hands.some((h) => h.user === self.id && h.state === "play")) e = about(e, l, Math.sin(time * 0.35) * 0.22, 0.86);
    } else if (posing && falling < 0) {
      const a = self.a + 0.42 + (still ? 0 : Math.sin(time * 0.35) * 0.16), m = 3.9 * clamp(0.62 / shape.tanX, 1, 1.35); l = [self.x, self.y + 0.86, self.z]; e = [self.x + Math.sin(a) * m, self.y + 0.92, self.z + Math.cos(a) * m]; quick = 4.5; if (shows) self.ready = Math.max(self.ready, 0.4);
    } else {
      const v = Math.hypot(self.vx, self.vz), wall = self.go.wall;
      // it drifts round behind those who walk, unless they just turned it themselves
      if (v > 1 && (wall ? handled > 0.3 : first && !posing ? !!goal : handled > 1.2) && !still) { const to = Math.atan2(-self.vx, -self.vz), d = turnTo(0, to - yaw, 1); if (Math.abs(d) < 2.5) yaw += d * (1 - Math.exp(-dt * (wall ? 3.2 : first ? 5 : 0.85))); }
      // a jump lifts it half as high; on a disc or a wall it comes along
      const stands = airborne(self) ? Math.min(level, self.y) : self.base; level += ((wall ? self.y * 0.8 : self.y - level > 2.2 ? self.y - 1 : stands) - level) * (1 - Math.exp(-dt * 6));
      const y = falling >= 0 ? 0.9 : level + (self.y - level) * 0.5 + 1.12; l = [self.x, y + reach * 0.135 * clamp(1.2 - pitch, 0, 1), self.z]; // the player stands in the lower third
      let d = reach * (shape.tanX < 0.6 ? 1.18 : 1); const dx = Math.sin(yaw), dz = Math.cos(yaw), c = Math.cos(pitch);
      // the camera stays on the island
      if (wall) d = Math.min(d, 6); else for (let i = 0; i < 12 && Math.hypot(self.x + dx * d * c, self.z + dz * d * c) > 15.9; i++) d *= 0.93;
      // and out of whatever stands taller than it
      if (falling < 0) for (let i = 0; i < 14 && SOLID.some(([x, z, r]) => Math.hypot(x, z) > 8 && Math.hypot(self.x + dx * d * c - x, self.z + dz * d * c - z) < r + 0.55); i++) d *= 0.9;
      const lift = pitch + (1 - d / (reach || 1)) * 0.35; e = [self.x + dx * d * Math.cos(lift), y + 0.35 + Math.sin(lift) * Math.max(d, 4), self.z + dz * d * Math.cos(lift)];
      // up high it keeps out of the jellyfish over the middle
      for (let i = 0; i < 14 && self.y > 2.5 && Math.hypot(e[0], (e[1] - 11) * 0.8, e[2] + 1) < 3.6; i++) for (let j = 0; j < 3; j++) e[j] = mix(e[j]!, l[j]!, 0.1);
      const far = Math.hypot(e[0], e[2]); if (wall && far > 13.6) { e[0] *= 13.6 / far; e[2] *= 13.6 / far; }
    }
    const winning = free && nova && (nova.id === self.id || !self.seat), act = fight.film(clamp(0.62 / shape.tanX, 1, 1.6));
    const own = first && !s && !posing && falling < 0 && !self.hop && !self.down && !self.held && !winning && !act;
    inner = own ? Math.min(1, inner + dt * 3.6) : 0; bank += (((self.go.wall ? -self.go.wall.side * 0.2 : own ? clamp((self.vx * Math.cos(yaw) - self.vz * Math.sin(yaw)) * -0.0035, -0.03, 0.03) : 0) * (own ? 1 : 0.5)) - bank) * (1 - Math.exp(-dt * 9));
    dipping += (-dip * 190 - dipping * 19) * dt; dip = clamp(dip + dipping * dt, -0.4, 0.15);
    if (own) {
      const v = speed(self), sway = free && !airborne(self) && !self.go.slide ? clamp(v / 6, 0, 1) : 0, p = self.phase * TAU * 2, low = self.go.slide > 0 ? 0.62 : self.go.low && v < 4 ? 0.3 : 0; pinched += (low - pinched) * (1 - Math.exp(-dt * 13));
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw), cn = Math.cos(nod), side = Math.sin(p / 2) * 0.022 * sway;
      e = [self.x + fx * 0.05 - fz * side, self.y + 1.4 - pinched + (free ? dip : 0) + Math.abs(Math.sin(p / 2)) * 0.036 * sway, self.z + fz * 0.05 + fx * side]; l = [e[0] + fx * cn * 6, e[1] - Math.sin(nod) * 6, e[2] + fz * cn * 6];
    }
    if (free && shot && !own) { const m = shot.move(clamp(shot.t / shot.for, 0, 1)); e = about(e, l, m.turn, m.zoom, m.lift); quick = Math.max(quick, 9); }
    if (free && knock && !own) e = about(e, l, 0, 1 - knock * 0.2);
    // a great win: in close while the air is drawn in, then flung out over the island, and back in a wide turn
    if (free && nova && (nova.id === self.id || !self.seat) && falling < 0) {
      const n = nova, [x, y, z] = n.at, great = n.tier === 3, long = great ? 6 : 2.8, from0 = Math.atan2(e[0] - x, e[2] - z);
      if (!n.blown) { const u = ease(n.t / n.wait), a = from0 + u * 2.6, d = mix(6, 2.5, u); l = [x, y + 0.1, z]; e = [x + Math.sin(a) * d, y + 0.5 + (1 - u) * 1.4, z + Math.cos(a) * d]; quick = 5; }
      else { const u = clamp((n.t - n.wait) / long, 0, 1), away = Math.sin(Math.PI * Math.min(1, u * 1.04) ** 0.62), w = 1 - ease((u - 0.66) / 0.34), a = from0 + 2.6 + ease(u) * (TAU - 2.6), d = 2.5 + (great ? 33 : 10) * away; if (w > 0) { const f: V3 = [x + Math.sin(a) * d, y + 1.2 + (great ? 19 : 6) * away, z + Math.cos(a) * d], g: V3 = [x * (1 - away * 0.6), y + (great ? 5 : 2) * away, z * (1 - away * 0.6)]; e = [0, 1, 2].map((i) => mix(e[i]!, f[i]!, w)) as V3; l = [0, 1, 2].map((i) => mix(l[i]!, g[i]!, w)) as V3; quick = u < 0.12 ? 14 : 6; } }
    }
    // a great move is a film of its own
    if (act) { e = act.e; l = act.l; quick = act.quick; } lean += ((act?.roll ?? 0) - lean) * (1 - Math.exp(-dt * 5));
    const k = own ? (still ? 1 : Math.max(k0, ease(inner) ** 2)) : quick && !still ? 1 - Math.exp(-dt * quick) : k0;
    for (let i = 0; i < 3; i++) { eye[i]! += (e[i]! - eye[i]!) * k; look[i]! += (l[i]! - look[i]!) * k; }
    inside = own && Math.hypot(eye[0] - self.x, eye[1] - self.y - 1.3, eye[2] - self.z) < 0.6; scene.near = inside ? 0.07 : 0.3;
    wide += ((own ? 13 : 0) + (free && !s ? clamp((speed(self) - 6) * 1.5, 0, 7) : 0) - wide) * (still ? 1 : 1 - Math.exp(-dt * 7)); scene.wide = wide;
    shake = Math.max(0, shake - dt * 1.6); settle(recoil, dt); const loose = still || tame ? 0 : own ? 0.4 : 1, hit = force(shake) * loose; tilt = hit * 0.019 * tremble(time, 7) - recoil.x * 0.05 * loose + lean + (still || tame ? 0 : bank);
    // leave the middle of what is not covered by controls to the game
    const f = [look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]], d = Math.hypot(...f), h = Math.hypot(f[0]!, f[2]!) || 1, rx = -f[2]! / h, rz = f[0]! / h, a = roomX * shape.tanX * d, b = -roomY * shape.tanY * d;
    // the hand that holds the camera: it moves, turns and tilts, each for itself
    const wob = (n: number) => tremble(time, n) * hit * 0.13, push = (i: number) => ((i === 0 ? rx : i === 2 ? rz : 0) * recoil.x + (i === 1 ? recoil.y : 0)) * loose;
    // it slides aside instead of turning, so tables stay straight
    for (let i = 0; i < 3; i++) { const aside = i === 0 ? rx * a : i === 2 ? rz * a : 0; guestEye[i] = eye[i]! + ISLAND[i]! + aside + wob(i) + push(i); guestLook[i] = look[i]! + ISLAND[i]! + aside + (i === 1 ? b : 0) + wob(i + 3) * 0.55 * Math.min(1.6, d / 6) + push(i) * 0.45; }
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
      if (u < 1 && !spin.rolling) { spin.rolling = true; on.sound("ball"); } if (u >= 1 && spin.rolling) { spin.rolling = false; on.sound("drop"); if (self.seat?.key === "roulette") jolt(0.5, 0, -2.2); }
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
    const was = thrown.t; thrown.t += dt; if (was < 0.35 && thrown.t >= 0.35) { on.sound("dice"); if (self.seat?.key === "dice") { jolt(0.55, 0, -2.6); stir(DICE[0], 0.4, DICE[1], 0.6); } }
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
      if (falling < 0) { self.y = 0; falling = -1; thump(self, 0.4); self.heavy = still ? 0 : 0.75; jolt(1.1, 0, -5); stir(self.x, 0.3, self.z, 1); const c = AURAS[self.look.aura]; ring(self.x, self.z, lin(c.edge)); ring(self.x, self.z, GOLD, 30, 3.4); fountain(self.x, 0.3, self.z, 26, 5.5, 3); on.sound("land"); on.heading(); }
      else self.y = falling * falling * 9 + falling * 11;
    }
    walk(dt); live(dealer, dt);
    fight.step(dt); for (const b of people.values()) { live(b, dt); pose(b, dt); if (b.gone > 0.5) { fight.leave(b); people.delete(b.id); } }
    pose(dealer, dt); for (const b of fight.dolls) pose(b, dt);
    turnWheel(dt); turnReels(dt); deal(dt); roll(dt); newer(dt); glory(dt); watch(dt); film(dt); scene.lens = still || tame ? 0 : lens; focus(dt);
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
    for (const w of litUp) w.glow = Math.max(0, w.glow - dt * 1.5);
    if (!self.seat && falling < 0 && self.y < 2.4) for (const k of STATION_KEYS) { const q = STATIONS[k], d = Math.hypot(self.x - q.at[0], self.z - q.at[1]) / q.near; if (d < close) { close = d; best = k; } }
    if (best !== near) { near = best; on.near(near); }
    if ((stepped += dt) > 0.05) { stepped = 0; on.heading(); }
    on.frame();
  }

  // ───── drawing
  function build(g: WebGL2RenderingContext, program: (vs: string, fs: string) => Program) {
    gl = g; thing = program(THING_VERT, THING_FRAG); stain = program(STAIN_VERT, STAIN_FRAG); bit = program(BIT_VERT, BIT_FRAG); fight.build(g, program); cast = company(g, thing, () => vao, put);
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
    art = { reels: paint(reels(), true), wheel: paint(wheel()), cards: paint(cards()), dice: paint(dice()), sign: paint(sign(pot)), stars: paint(stars(risk)), lucky: paint(lucky()) }; painted = pot; paintedRisk = risk; g.activeTexture(g.TEXTURE0);
  }
  const NONE = [0, 0, 0, 0] as const;
  /** Set while the shadows are drawn upside down, as the black floor shows them. */
  let mirrored = false;
  let cast: Company | null = null;
  function put(m: Mat): Mat { m = m.slice(); if (mirrored) for (const i of [1, 5, 9, 13]) m[i]! *= -1; m[12]! += ISLAND[0]; m[13]! += ISLAND[1]; m[14]! += ISLAND[2]; return m; }
  function show(key: ShapeKey, m: Mat, { kind = 0, c = WHITE, a = 0, made = NONE, mid, edge, art: t, cut }: Stuff) {
    const g = gl!, r = shapes.ranges[key]; m = put(m);
    g.uniformMatrix4fv(thing.at("uModel"), false, m); g.uniform4f(thing.at("uColor"), c[0], c[1], c[2], a); g.uniform4f(thing.at("uMade"), kind, made[0]!, made[1]!, made[2]!);
    if (mid) g.uniform3fv(thing.at("uMid"), mid); if (edge) g.uniform3fv(thing.at("uEdge"), edge); if (cut) g.uniform4fv(thing.at("uCut"), cut as number[]); if (t) g.bindTexture(g.TEXTURE_2D, t);
    g.drawElements(g.TRIANGLES, r.count, g.UNSIGNED_SHORT, r.from * 2);
  }
  const plain = (c: RGB, gloss = 0.5): Stuff => ({ kind: STUFF.plain, c, made: [gloss, 0, 0] }), gold: Stuff = { kind: STUFF.gold, c: GOLD }, glowing = (c: RGB, a = 2): Stuff => ({ kind: STUFF.light, c, a });

  /** A hat on top of a body of size 1; `m` is that body. */
  function wear(hat: HatKey, m: Mat, seed: number, c: Colours) {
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
  /** What one sees of oneself: arms, and whatever they hold. They hang from the camera instead of the hips. */
  function sleeves(b: Body) {
    const g = b.go, v = speed(b), out = !b.peace, p: Pose = b.strike ? { ...strikePose(b.strike.w, b.strike.n, b.strike.t) } : b.dash > 0 ? dashing(0.5) : out ? stance(b.arms, Math.sin(time * 2)) : posed({ rs: 0.75, ls: 0.75, re: 1.25, le: 1.25, ro: 0.1, lo: 0.1 });
    if (!b.strike) { const s = Math.sin(b.phase * TAU), m = clamp(v / 6, 0, 1); if (!out && !airborne(b)) { p.rs -= s * 0.6 * m; p.ls += s * 0.6 * m; } if (g.wall) { if (g.wall.side > 0) { p.two = p.lh = 0; p.ls = 1.25; p.lo = 0.95; p.le = 0.25; } else if (b.arms === "fists" || !out) { p.rh = 0; p.rs = 1.25; p.ro = 0.95; p.re = 0.25; } } }
    if (!b.strike && out && b.arms === "hammer") { p.ty = 0; p.rhx = 0.02; p.rhy = -0.27; p.rhz = 0.36; p.bx = -0.24; p.by = 0.86; p.bz = 0.44; } // from behind it rests on the shoulder, where the eyes can't see it
    p.tx *= 0.35; p.rx = p.rz = p.sx = p.sz = 0; follow(hands, p, b.strike ? 1 : 1 - Math.exp(-(1 / 60) * 14));
    const a = nearer(Math.atan2(look[0] - eye[0], look[2] - eye[2])), d = Math.hypot(look[0] - eye[0], look[2] - eye[2]), down = Math.atan2(eye[1] - look[1], d), sway = airborne(b) || still ? 0 : clamp(v / 6, 0, 1), bob = Math.sin(b.phase * TAU * 2) * 0.014 * sway, side = Math.sin(b.phase * TAU) * 0.018 * sway;
    const cam = place(eye[0], eye[1], eye[2], a, 1, 1, 1, down), at = b.strike ? [0, -0.16, 0.3] as const : [side, -0.13 + bob - clamp(b.vy * 0.008, -0.08, 0.08), 0.33] as const, bare = skeleton(place(0, 0, 0), hands, WEAPONS[b.arms].grip), top = point(bare.chest, 0, BONES.chest, 0);
    const frame = skeleton(times(cam, place(at[0] - top[0], at[1] - top[1], at[2] - top[2])), hands, WEAPONS[b.strike?.w ?? b.arms].grip);
    drawBody({ ...b, frame, ready: out ? 1 : 0, born: 1, gone: 0 }, { show, time, still, wear, hat: null, armed: out, own: true, cast });
  }
  const body = (b: Body) => (b === self && inside ? sleeves(b) : inside && Math.hypot(b.x - eye[0], b.y + 1 - eye[1], b.z - eye[2]) < 0.95 ? undefined : drawBody(b, { show, time, still, wear, hat: b === self && tried.hat !== undefined ? tried.hat : b.look.hat, armed: !b.peace, cast }));
  /** A stack of chips worth about `coins`. */
  function chips(x: number, y: number, z: number, coins: number, hue: number) { const n = clamp(Math.ceil(Math.log2(coins / 5 + 1) * 1.3), 1, 11); for (let i = 0; i < n; i++) { const j = ((i * 37) % 7 - 3) * 0.003; show("tube", place(x + j, y + i * 0.042, z - j, i, 0.115, 0.036, 0.115), plain(i % 3 === 2 ? CHIP[5]! : CHIP[(hue + (i >> 2)) % 5]!, 0.7)); } }
  const hueOf = (id: string) => [...id].reduce((n, c) => n + c.charCodeAt(0), 0);

  function solid(common: (p: Program) => void) {
    if (!gl || !vao) return;
    const g = gl; common(thing); g.uniform4f(thing.at("uShade"), 0, 0, 0, 0); g.activeTexture(g.TEXTURE2); g.uniform1i(thing.at("uArt"), 2); g.bindVertexArray(vao); g.uniform3fv(thing.at("uMid"), WHITE); g.uniform3fv(thing.at("uEdge"), WHITE);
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
    newGames();
    course();
    // hats on the shop's counter, the way home
    const [sx, sz] = SHOP, sl = Math.hypot(sx, sz), dx = -sx / sl, dz = -sz / sl, plainAura = { core: lin("#8a3dff"), mid: lin("#c22bff"), edge: lin("#ffc0ff") };
    (["wizard", "crown", "cap"] as const).forEach((k, i) => { const s = (i - 1) * 1.05, w = 0.36; wear(k, times(place(sx + dx * 2.35 + dz * s, 1.39 + Math.sin(time * 1.6 + i) * 0.035, sz + dz * 2.35 - dx * s, time * 0.7 + i, w), place(0, -0.72, 0)), i, plainAura); });
    show("quad", place(HOME[0], 2.1, HOME[1], Math.PI, 3.66, 3.66, 1), { kind: STUFF.swirl });
    if (here > 0.15) { for (const b of people.values()) body(b); for (const b of fight.dolls) body(b); body(dealer); }
    g.activeTexture(g.TEXTURE0); g.bindVertexArray(null);
  }

  /** What one climbs and runs along: walls of light round the back, and discs in the air. */
  function course() {
    const rail = glowing(lin("#c79bff"), 1.5), post = plain(lin("#3a2160"), 1.2);
    WALLS.forEach(([p, q], n) => {
      const parts = Math.round((q - p) / 0.105), w = litUp[n]!, long = ((q - p) / parts) * WALL.r * 1.01;
      for (let i = 0; i <= parts; i++) { const a = p + ((q - p) * i) / parts; if (i % 3 === 0 || i === parts) { show("box", place(Math.cos(a) * WALL.r, WALL.h / 2, -Math.sin(a) * WALL.r, a + Math.PI / 2, 0.09, WALL.h, 0.12), post); show("bead", place(Math.cos(a) * WALL.r, WALL.h + 0.08, -Math.sin(a) * WALL.r, 0, 0.1), gold); } if (i === parts) continue; const m = a + (q - p) / parts / 2; for (const y of [WALL.low, WALL.h]) show("box", place(Math.cos(m) * WALL.r, y, -Math.sin(m) * WALL.r, m + Math.PI / 2, long, 0.05, 0.07), w.glow > 0.02 ? glowing(lin("#c79bff"), 1.5 + w.glow * 1.6 * Math.exp(-(((m - w.at) * 7) ** 2))) : rail); }
    });
    DISCS.forEach((d, i) => {
      const top = i === PEAK, on = self.base === d.y && !airborne(self), c = top ? GOLD : lin(["#ff7ab8", "#c58bff", "#7fe0ff", "#8effc8"][i]!), y = d.y + (still ? 0 : Math.sin(time * 1.3 + i) * 0.012);
      show("tube", place(d.x, y - 0.14, d.z, 0, d.r, 0.13, d.r), plain(lin("#2c1a4c"), 1.3)); show("band", place(d.x, y - 0.06, d.z, 0, d.r * 1.01, 1.1, d.r * 1.01), glowing(c, on ? 2.6 : 1.5)); show("cone", place(d.x, y - 0.14, d.z, 0, d.r * 0.55, 0.5, d.r * 0.55, Math.PI), glowing(c, 0.5));
      if (top) { show("crown", place(d.x, y + 2.7 + Math.sin(time * 1.8) * 0.08, d.z, time * 0.9, 0.5, 0.7, 0.5), gold); }
    });
  }
  function newGames() {
    const g = gl!, at = (s: { m: Mat }, key: ShapeKey, x: number, y: number, z: number, size: number | V3, stuff: Stuff, ry = 0, rx = 0, rz = 0) => { const [a, b, c] = typeof size === "number" ? [size, size, size] : size; show(key, times(s.m, place(x, y, z, ry, a, b, c, rx, rz)), stuff); };
    const blink = (i: number, c = lin("#ffe2a0")) => glowing(c, 0.8 + 1.5 * Math.max(0, Math.sin(time * 3.2 + i * 1.3))), wood = plain(lin("#6e2f58"), 0.5), velvet = plain(lin("#8d1f7a"), 0.4), strip = glowing(lin("#e2b0ff"), 1.7);
    // star drop
    if (paintedRisk !== risk && art.stars) { paintedRisk = risk; g.bindTexture(g.TEXTURE_2D, art.stars); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, stars(risk)); g.generateMipmap(g.TEXTURE_2D); }
    at(board, "box", 0, 0.18, 0, [3.9, 0.36, 1.1], wood); at(board, "box", 0, 2.5, -0.05, [3.74, 4.5, 0.2], velvet); at(board, "quad", 0, 2.475, 0.07, [3.4, 4.25, 1], { kind: STUFF.picture, art: art.stars, cut: [0, 0, 1, 1], made: [0.3, 0.62, 0] });
    for (const s of [-1, 1]) { at(board, "tube", s * 1.8, 0.3, 0.05, [0.1, 4.45, 0.1], gold); at(board, "bead", s * 1.8, 4.85, 0.05, 0.17, blink(s)); for (let i = 0; i < 6; i++) at(board, "bead", s * 1.8, 0.8 + i * 0.7, 0.17, 0.06, blink(i + (s > 0 ? 3 : 0))); }
    at(board, "box", 0, 4.72, 0, [3.9, 0.14, 0.32], gold); at(board, "crown", 0, 4.78, 0, [0.42, 0.62, 0.42], gold);
    cups.forEach((v, i) => { if (v > 0) for (const y of [0.19, -0.23]) at(board, "box", (i - 6) * PEG.wide, 0.35 + PEG.cups + y, 0.1 + v * 0.05, [PEG.wide * (0.94 + v * 0.3), 0.07 + v * 0.05, 0.1], glowing(lin(CUP_COLOURS[Math.min(i, 12 - i)]!), 0.8 + v * 2.4)); });
    for (const s of fallen) { const [x, y, z] = starAt(s); at(board, "bead", x, y + 0.35, z, 0.085, glowing(s.c, 1.7)); at(board, "band", x, y + 0.35, z, 0.13, glowing(WHITE, 1.1), 0, Math.PI / 2 + s.t * 5, s.t * 3); }
    // lucky wheel
    at(fortune, "tube", 0, 0, 0, [1.25, 0.24, 1.25], wood); at(fortune, "ring", 0, 0.24, 0, [1.15, 0.5, 1.15], strip); for (const s of [-1, 1]) at(fortune, "tube", s * 0.95, 0.1, -0.12, [0.1, 2.7, 0.1], gold, 0, 0, s * 0.36);
    const up = times(fortune.m, place(0, 2.5, 0.1, 0, 1, 1, 1, Math.PI / 2)); show("tube", times(up, place(0, -0.18, 0, 0, 1.82, 0.15, 1.82)), wood); show("disc", times(up, place(0, 0.02, 0, luck.angle, 1.72, 1, 1.72)), { kind: STUFF.picture, art: art.lucky, cut: [0, 0, 1, 1], made: [0.9, 0.6, 0] }); show("band", times(up, place(0, 0, 0, 0, 1.79, 2.2, 1.79)), gold);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; at(fortune, "bead", Math.cos(a) * 1.83, 2.5 + Math.sin(a) * 1.83, 0.16, 0.07, luck.for ? glowing(HAZE[i % 5]!, (i + Math.floor(time * 12)) % 4 ? 0.6 : 2.4) : blink(i)); }
    at(fortune, "bead", 0, 2.5, 0.2, 0.16, gold); at(fortune, "cone", 0, 4.5, 0.26, [0.16, 0.5, 0.1], plain(PAINT.red, 2), 0, 0, Math.PI);
    // crystal cave
    at(cavern, "tube", 0, 0, 0, [1.0, 0.72, 1.0], wood); at(cavern, "band", 0, 0.1, 0, [1.05, 1, 1.05], strip); at(cavern, "box", 0, 0.78, 0, [2.46, 0.14, 2.46], plain(PAINT.night, 0.8)); at(cavern, "box", 0, 0.72, 0, [2.56, 0.08, 2.56], gold);
    for (let i = 0; i < 25; i++) {
      const x = ((i % 5) - 2) * 0.46, z = (Math.floor(i / 5) - 2) * 0.46, got = cave?.found.includes(i), bomb = cave?.lie?.includes(i), last = cave?.found.at(-1) === i, k = last ? ease(caveT * 4) : 1;
      if (got && !bomb) { at(cavern, "box", x, 0.86, z, [0.4, 0.04, 0.4], glowing(PAINT.ice, 0.5)); at(cavern, "cone", x, 0.9 + (last ? (1 - k) * 0.5 : 0) + Math.sin(time * 2 + i) * 0.02, z, [0.13 * k, 0.36 * k, 0.13 * k], glowing(PAINT.ice, 1.05 + (last ? Math.max(0, 1 - caveT) * 2 : 0)), time * 0.7 + i); }
      else if (bomb) { at(cavern, "box", x, 0.86, z, [0.4, 0.04, 0.4], plain(got ? PAINT.red : PAINT.black, 0.6)); at(cavern, "bead", x, 1.0, z, got ? 0.17 + Math.max(0, 0.6 - caveT) * 0.3 : 0.12, plain(PAINT.black, 2)); at(cavern, "bead", x + 0.06, 1.0 + (got ? 0.19 : 0.13), z, 0.035, glowing(lin("#ffb13d"), 2)); }
      else at(cavern, "box", x, 0.9 + (cave && !cave.lie ? Math.sin(time * 2.4 + x * 3 + z * 2) * 0.015 : 0), z, [0.4, 0.12, 0.4], plain(cave?.lie ? lin("#3a2a6e") : (i % 2 ? lin("#8a4be0") : lin("#7436cc")), 1.3));
    }
    // the comet on its pad
    at(pad, "tube", 0, 0, 0, [1.75, 0.2, 1.75], wood); at(pad, "ring", 0, 0.2, 0, [1.6, 0.5, 1.6], strip); at(pad, "tube", 0, 0.2, 0, [0.7, 0.06, 0.7], gold); for (const s of [-1, 1]) { at(pad, "tube", s * 1.45, 0.1, -0.7, [0.07, 3.6, 0.07], gold); at(pad, "bead", s * 1.45, 3.75, -0.7, 0.14, blink(s * 2, lin("#ff7ab8"))); } at(pad, "box", 0, 3.4, -0.7, [2.9, 0.1, 0.1], gold);
    const t = ride ? clock() - ride.flies_at : -9e9, gone = !!ride && ride.crash !== null, flying = !!ride && !gone && t > 0 && t < 29500, idle = !flying && !(gone && wrecked < 2.6);
    if (flying || idle) {
      const p = flying ? cometAt(t) : [ROCKET[0], 0.3, ROCKET[1]] as V3, w = idle && t > -1500 && t < 0 && !still ? Math.sin(time * 70) * 0.025 : 0, grow = gone ? ease((wrecked - 2.6) * 2.5) : 1, m = { m: place(p[0] + w, p[1], p[2], pad.h + (flying ? t / 900 : 0), grow, grow, grow, flying ? Math.sin(t / 700) * 0.12 : 0, flying ? Math.cos(t / 900) * 0.12 : 0) };
      at(m, "ball", 0, 1.15, 0, [0.46, 0.95, 0.46], { kind: STUFF.jelly, c: lin("#ff4fa3"), a: 0.12, made: [3, 0.012, 0], mid: lin("#ff8a4d"), edge: lin("#ffe0f4") }); at(m, "cone", 0, 1.78, 0, [0.27, 0.52, 0.27], gold); at(m, "band", 0, 1.78, 0, 0.29, gold);
      at(m, "ring", 0, 1.32, 0.4, [0.17, 0.16, 0.17], gold, 0, Math.PI / 2); at(m, "bead", 0, 1.32, 0.38, [0.16, 0.16, 0.09], glowing(PAINT.ice, 1)); for (let i = 0; i < 3; i++) at(m, "horn", Math.cos((i / 3) * TAU + 0.5) * 0.3, 0.75, Math.sin((i / 3) * TAU + 0.5) * 0.3, [0.9, -0.8, 1.2], plain(PAINT.purple, 1.2), -(i / 3) * TAU - 0.5);
      if (flying) { const f = 1 + Math.sin(time * 53) * 0.16; at(m, "cone", 0, 0.42, 0, [0.3, 1.5 * f, 0.3], glowing(lin("#ff9a3d"), 2), 0, Math.PI); at(m, "cone", 0, 0.42, 0, [0.17, 0.95 * f, 0.17], glowing(lin("#fff3c8"), 3), 0, Math.PI); }
    }
    if (angel.here() && cast?.ready("angel")) angel.draw(cast.piece, (m, c, a) => show("tube", m, glowing(c, a)));
    // the rings and the pillar of a great win
    for (const w of waves) { if (w.t < 0) continue; const k = w.t / w.for, r = 0.6 + w.r * (1 - (1 - k) ** 2.2); show("band", place(w.x, w.y, w.z, 0, r, (1 - k) * 5 + 0.3, r, w.tilt), glowing(w.c, 0.5 + 2.6 * (1 - k))); }
    if (nova?.blown && nova.tier === 3) { const u = nova.t - nova.wait, r = Math.max(0, 1.1 * Math.min(1, u * 9) * (1 - u / 2.6)) * (1 + Math.sin(time * 40) * 0.05); if (r > 0.01) { show("tube", place(nova.at[0], -0.2, nova.at[2], 0, r, 90, r), glowing(lin("#ffd9ff"), 2.6)); show("tube", place(nova.at[0], -0.2, nova.at[2], time * 3, r * 1.6, 1.4 * Math.max(0, 1 - u), r * 1.6), glowing(GOLD, 2.4)); } }
    else if (nova && !nova.blown) { const u = nova.t / nova.wait; for (let i = 0; i < 3; i++) show("band", place(nova.at[0], nova.at[1], nova.at[2], time * 5 + i, (1 - u) * 5 + 1.1, 0.5, (1 - u) * 5 + 1.1, i * 1.1 + time * 2, i), glowing(HAZE[i]!, 1.2 + u * 2)); }
  }

  function light(common: (p: Program) => void, tall: number) {
    if (!gl || !vao) return;
    const g = gl; g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.depthMask(false);
    common(stain); g.bindVertexArray(vao); g.enable(g.POLYGON_OFFSET_FILL); g.polygonOffset(-2, -2);
    const lay = (x: number, y: number, z: number, r: number, c: RGB, a: number, made: [number, number, number, number]) => { const m = place(x + ISLAND[0], y + ISLAND[1], z + ISLAND[2], 0, r, 1, r); g.uniformMatrix4fv(stain.at("uModel"), false, m); g.uniform4f(stain.at("uColor"), c[0], c[1], c[2], a); g.uniform4f(stain.at("uMade"), ...made); const q = shapes.ranges.disc; g.drawElements(g.TRIANGLES, q.count, g.UNSIGNED_SHORT, q.from * 2); };
    if (angel.here()) for (const [r, a] of [[30, 0.2], [13, 0.5]] as const) { // the glow behind the angel
      const [x, y, z] = angel.middle(), h = angel.facing(), q = shapes.ranges.disc, k = a * (1 + angel.joy() * 1.6); g.uniformMatrix4fv(stain.at("uModel"), false, place(x - Math.sin(h) * 6 + ISLAND[0], y + ISLAND[1], z - Math.cos(h) * 6 + ISLAND[2], h, r, 1, r, Math.PI / 2)); g.uniform4f(stain.at("uColor"), 1, 0.62, 0.24, k); g.uniform4f(stain.at("uMade"), 0, 0, 0, 0); g.drawElements(g.TRIANGLES, q.count, g.UNSIGNED_SHORT, q.from * 2);
    }
    for (const b of [...people.values(), ...fight.dolls, dealer]) {
      if (b.id === "dealer" || b.gone > 0.4) continue;
      const lift = b.seat && !b.hop ? seatOf(b.seat.key, b.seat.i).y : 0, up = Math.max(0, b.y - (lift || (b.seat || b.hop ? 0 : under(b.x, b.z, b.y)))), s = 1 / (1 + up * 0.35), c = lin((AURAS[b.look.aura] ?? AURAS.violet).mid);
      const on = lift || (b.seat || b.hop ? 0 : under(b.x, b.z, b.y)); lay(b.x, on + 0.025, b.z, (lift ? 0.45 : 0.72) * (1 + up * 0.12), [0, 0, 0], 0.62 * s, [0, 0, 0, 1]);
      if (!lift && !b.doll) lay(b.x, on + 0.03, b.z, 1.5, c, 0.26 * s, [0, 0, 0, 0]);
      if (b === self && !lift) lay(b.x, on + 0.035, b.z, 0.95, lin((AURAS[b.look.aura] ?? AURAS.violet).edge), 0.5 * s, [1, 0.8, 0.05, 0]);
    }
    for (const [x, z] of [STARS, LUCKY, CAVE, ROCKET]) lay(x, 0.022, z, 2.9, [0, 0, 0], 0.6, [0, 0, 0, 1]);
    for (const [n, [p, q]] of WALLS.entries()) { // the light between the rails
      const parts = Math.round((q - p) / 0.105), w = litUp[n]!, r = shapes.ranges.quad, long = ((q - p) / parts) * WALL.r * 1.01;
      for (let i = 0; i < parts; i++) { const a = p + ((q - p) * (i + 0.5)) / parts, near = w.glow * Math.exp(-(((a - w.at) * 5) ** 2)), m = place(Math.cos(a) * WALL.r + ISLAND[0], WALL.h / 2 + 0.06 + ISLAND[1], -Math.sin(a) * WALL.r + ISLAND[2], a + Math.PI / 2, long, WALL.h - 0.1, 1); g.uniformMatrix4fv(stain.at("uModel"), false, m); g.uniform4f(stain.at("uColor"), 0.55 + near * 0.4, 0.3 + near * 0.6, 1, 0.34 + near * 0.9); g.uniform4f(stain.at("uMade"), 3, i, still ? 0 : time, 0.12); g.drawElements(g.TRIANGLES, r.count, g.UNSIGNED_SHORT, r.from * 2); }
    }
    lay(RING[0], 0.024, RING[1], RING[2], lin("#ff4f8e"), 0.5, [1, 0.95, 0.018, 0]); lay(RING[0], 0.024, RING[1], RING[2] * 0.62, lin("#ff4f8e"), 0.3, [1, 0.95, 0.02, 0]);
    if (near && !self.seat) { const [x, z] = STATIONS[near].at; lay(x, 0.04, z, near.startsWith("slots") ? 1.75 : ["home", "wheel", "plinko", "mines", "rocket"].includes(near) ? 2.3 : 3.4, GOLD, 0.55 + Math.sin(time * 4) * 0.2, [1, 0.93, 0.022, 0]); }
    if (goal && !goal.key) lay(goal.x, 0.04, goal.z, 0.5 + Math.sin(time * 7) * 0.05, WHITE, 0.8, [1, 0.78, 0.08, 0]);
    g.disable(g.POLYGON_OFFSET_FILL);
    if (fight.dark > 0.003) {
      // the world goes out; what is left of people are shadows, and what the black floor shows of them
      fight.drawVoid(g, common, false); g.depthMask(true); g.clear(g.DEPTH_BUFFER_BIT); common(thing); const lamp = fight.lamp(), few = fight.everyone().filter((b) => !b.seat && !b.gone);
      g.uniform3f(thing.at("uLamp"), lamp.at[0] + ISLAND[0], lamp.at[1] + ISLAND[1], lamp.at[2] + ISLAND[2]); g.activeTexture(g.TEXTURE2); g.uniform1i(thing.at("uArt"), 2); g.uniform3fv(thing.at("uMid"), WHITE); g.uniform3fv(thing.at("uEdge"), WHITE); g.bindVertexArray(vao);
      g.uniform4f(thing.at("uShade"), lamp.c[0] * 0.4, lamp.c[1] * 0.4, lamp.c[2] * 0.4, fight.dark * 0.6); mirrored = true; for (const b of few) body(b); mirrored = false;
      g.uniform4f(thing.at("uShade"), ...lamp.c, fight.dark); for (const b of few) body(b);
      g.activeTexture(g.TEXTURE0); g.depthMask(false); fight.drawVoid(g, common, true);
    }
    fight.drawTrails(g, common);
    let n = 0; for (const b of bits) { const k = b.t / b.for, a = Math.min(1, k * 9) * (1 - Math.max(0, k - 0.55) / 0.45); cloud.set([b.x + ISLAND[0], b.y + ISLAND[1], b.z + ISLAND[2], b.size, ...b.c, a, b.kind, b.turn], n++ * 10); }
    if (n) { common(bit); g.uniform1f(bit.at("uHeight"), tall); g.bindVertexArray(bitsVao); g.bindBuffer(g.ARRAY_BUFFER, bitsBuffer); g.bufferSubData(g.ARRAY_BUFFER, 0, cloud.subarray(0, n * 10)); g.drawArrays(g.POINTS, 0, n); }
    g.depthMask(true); g.disable(g.BLEND); g.bindVertexArray(null);
  }

  const shoe: V3 = [BJ[0] - 2.1, 1.25, BJ[1] + 0.35];
  /** How long after take-off the comet reaches this height. */
  const climb = (h: number) => (Math.log(h / 100) / 0.16) * 1000;
  const scene: Scene = {
    glass: { mood: mood({ at: null, height: 0, drawn: 0, blaze: 0, glow: 0, gloom: 0 }), haste: 2.6, free: true, roll: 0, at: [...ISLAND], pinch: 0, swirl: 0, rush: 0, split: 0, ripple: null },
    lens: 0, eye: guestEye, look: guestLook, build, step, solid, light,
    push(x, y) { pushX = x; pushY = y; if ((x || y) && nova?.blown && nova.t > nova.wait + 1.2) nova = null; },
    near: 0.3, wide: 0,
    jump(down = true) { if (!down) self.go.held = false; else if (!self.hop && !self.seat && falling < 0) { press(self, true); if (goal) goal = null; } },
    crouch(on) { self.go.low = on; if (on && self.go.wall) { self.go.wall = null; self.go.off = 0.4; } },
    view(on) { first = on; pinched = 0; if (on) { yaw = self.seat ? yaw : self.a + Math.PI; nod = 0.04; } else { pitch = clamp(0.24 + nod * 0.4, 0.08, 0.7); reachTo = Math.max(reachTo, 6.4); } handled = 0; }, inside: () => inside,
    turn(dx, dy) { if (nova?.blown && nova.t > nova.wait + 1.2) nova = null; yaw += dx; if (first && !self.seat) { nod = clamp(nod + dy, -1.35, 1.35); handled = 0; return; } pitch = clamp(pitch + dy, 0.08, 1.15); handled = 0; },
    zoom(by) {
      if (self.seat || posing) { reachTo = clamp(reachTo * by, 4, 11); return; }
      // past the closest it goes in behind the eyes, and out again the same way
      const out = first ? by > 1 : reachTo <= 4.01 && by < 1; pinched0 = out ? pinched0 + Math.abs(Math.log(by)) : 0; if (pinched0 > 0.42) { pinched0 = 0; on.view(!first); return; }
      if (!first) reachTo = clamp(reachTo * by, 4, 11);
    },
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
    sit(key, i) { goal = null; self.down = null; self.hurt = null; takeSeat(self, key, i); film1(1.5, (k) => ({ turn: (1 - k) ** 3 * 1.7, zoom: 1 + (1 - k) ** 2 * 0.55, lift: (1 - k) ** 2 * 1.6 })); near = null; on.near(null); on.heading(); },
    rise() { leaveSeat(self); yaw = Math.atan2(eye[0] - self.x, eye[2] - self.z); handled = 0; on.heading(); },
    seated: () => self.seat,
    freeSeat(key) { const taken = new Set([...people.values()].filter((b) => b !== self && b.seat?.key === key).map((b) => b.seat!.i)); const all = STATIONS[key].seats.map((s, i) => ({ i, d: Math.hypot(s.at[0] - self.x, s.at[1] - self.z) })).filter((s) => !taken.has(s.i)).sort((a, b) => (key === "blackjack" ? Math.abs(a.i - 2) - Math.abs(b.i - 2) : 0) || a.d - b.d); return all[0]?.i ?? -1; },
    land(after = 0) { [self.x, self.z] = SPAWN; self.vx = self.vz = 0; self.seat = null; self.hop = null; self.a = 0; yaw = 0; pitch = 0.24; self.born = 1; if (still) { self.y = 0; falling = -1; } else { falling = 1.05 + after; self.y = 30; } self.base = 0; self.vy = 0; self.go.wall = null; level = 0; eye.splice(0, 3, 0, 3.9, 15.6); look.splice(0, 3, 0, 1, SPAWN[1]); on.heading(); },
    leap() { if (self.seat) leaveSeat(self); goal = null; self.hop = null; self.squash = 0.4; hopTo(self, self.x, 26, self.z, 0); self.hop!.for = 0.9; ring(self.x, self.z, lin(AURAS[self.look.aura].edge)); },
    person(id, l, at) {
      const b = people.get(id); if (b) { b.look = l; b.gone = 0; return; }
      const n = born(id, l, at?.x ?? SPAWN[0], at?.z ?? SPAWN[1]); n.arms = WEAPON_KEYS[at?.w ?? 1] ?? "katana"; n.peace = !!at?.p; n.heard = time; if (at?.a !== undefined) n.a = at.a; people.set(id, n); if (at?.s) scene.moved(id, { x: n.x, z: n.z, a: n.a, vx: 0, vz: 0, s: at.s }); ring(n.x, n.z, lin((AURAS[l.aura] ?? AURAS.violet).edge), 22, 2.4);
    },
    gone(id) { const b = people.get(id); if (b && b !== self && !b.gone) { b.gone = 0.001; ring(b.x, b.z, lin((AURAS[b.look.aura] ?? AURAS.violet).edge), 22, 2); } },
    moved(id, s) {
      const b = people.get(id); if (!b || b === self) return;
      b.heard = time; const [key, i] = (s.s ?? "").split(":"), seat = key && key in STATIONS ? { key: key as StationKey, i: Math.abs(Number(i) || 0) % STATIONS[key as StationKey].seats.length } : null;
      if (!b.strike) b.arms = WEAPON_KEYS[s.w ?? 1] ?? "katana"; b.peace = !!s.p;
      if (seat) { b.down = null; if (b.seat?.key !== seat.key || b.seat.i !== seat.i) takeSeat(b, seat.key, seat.i); return; }
      if (b.seat) leaveSeat(b); if (b.down || b.held) return;
      if (s.h) {
        const [y, vy, way] = s.h, g = b.go, feet = way === 0 || way === 4; b.vy = feet ? 0 : vy; b.y = feet && y < 0.05 ? (b.y > 0.05 ? b.y : 0) : Math.abs(b.y - y) < 0.6 ? b.y + (y - b.y) * 0.6 : y; if (feet && b.y > y + 0.02) b.vy = -6; b.base = under(s.x, s.z, b.y);
        g.wall = way === 2 || way === 3 ? { way: 1, t: g.wall?.t ?? 0, side: way === 2 ? 1 : -1 } : null; g.slide = way === 4 ? 0.5 : 0; if (way === 5 && g.flip <= 0) { g.flip = FLIP; waves.push({ x: b.x, y: b.y, z: b.z, r: 1.4, t: 0, for: 0.38, c: colours(b.look.aura).edge, tilt: 0 }); } else if (feet) g.flip = 0;
      }
      const v = Math.hypot(s.vx, s.vz), k = v > PACE.most ? PACE.most / v : 1, at = { x: s.x, z: s.z }; clear(at); b.tx = at.x; b.tz = at.z; b.vx = s.vx * k; b.vz = s.vz * k; if (!v) b.a = s.a;
    },
    mine: () => ({ x: self.x, z: self.z, a: self.a, vx: self.vx, vz: self.vz, s: self.seat ? `${self.seat.key}:${self.seat.i}` : null, w: WEAPON_KEYS.indexOf(self.arms), p: self.peace ? 1 : 0, h: self.seat || self.hop ? [0, 0, 0] : told(self) }),
    feel(id, k) { const b = people.get(id); if (b && !b.strike && !b.down) { feels(b, k); b.ready = 0; b.squash = 0.1; } },
    pose(on, armed = false) { posing = on; shows = armed; if (on) { goal = null; pushX = pushY = 0; } },
    strike: () => { goal = null; fight.strike(); }, great: () => { goal = null; return fight.great(); }, heard(id, b) { if (fitsBlow(b)) fight.heard(id, b); },
    dodge() { const l = Math.hypot(pushX, pushY), fx = -Math.sin(yaw), fz = -Math.cos(yaw); fight.dodge(l ? fx * pushY - fz * pushX : 0, l ? fz * pushY + fx * pushX : 0); },
    rest: () => fight.rest,
    arm(w) { fight.choose(w); on.heading(); }, peace(p) { self.peace = p; on.heading(); },
    fighter: () => ({ hp: self.hp, power: fight.power, arms: self.arms, peace: self.peace, down: !!self.down, busy: fight.busy() }),
    health(id) { const b = people.get(id) ?? fight.dolls.find((d) => d.id === id); return !b || b.gone || (b.hp >= 100 && b.since > 2) || b.seat ? null : b.hp / 100; },
    burst(id, coins) { const b = people.get(id); if (!b) return; feels(b, "cheer"); fountain(b.x, b.y + 1.1, b.z, clamp(Math.round(6 + Math.sqrt(coins) * 1.3), 8, 90), 5 + Math.min(3, coins / 1500)); },
    nova(id, tier) { const b = people.get(id); if (!b || (nova && nova.tier > tier)) return; shot = null; nova = { id, tier, t: 0, wait: still ? 0.1 : tier === 3 ? 1.15 : 0.6, at: [b.x, b.y + 1, b.z], blown: false }; },
    punch(n) { knock = Math.min(1, Math.max(knock, n)); jolt(n > 0.3 ? n : n * 1.6, 0, n * 3); if (n > 0.3) glow = Math.max(glow, Math.min(1, n + 0.35)); },
    wild(on) { tame = !on; if (tame) shot = null; },
    star(way, r, own, done) { fallen.push({ way, risk: r, own, t: still ? DROPS - 0.05 : 0, row: still ? 98 : -1, done: done ?? null, c: own ? lin(AURAS[self.look.aura].edge) : HAZE[fallen.length % 5]! }); },
    risk(r) { risk = r; },
    lucky(i, own, done) { luck.done?.(); luck.own = own; luck.from = luck.angle % TAU; const to = ((i + (Math.random() - 0.5) * 0.7) / 49) * TAU; luck.to = to + (Math.ceil((luck.from - to) / TAU) + 5) * TAU; luck.t = 0; luck.for = still ? 0.05 : 4.8; luck.done = done ?? null; },
    cave(c) { if (c && c.found.length !== cave?.found.length) { caveT = 0; const i = c.found.at(-1); if (i !== undefined) { const p = from(cavern, ((i % 5) - 2) * 0.46, 1.1, -(Math.floor(i / 5) - 2) * -0.46), bad = c.lie?.includes(i); for (let j = 0; j < some(bad ? 130 : 22); j++) spark({ x: p[0], y: p[1], z: p[2], vx: (Math.random() - 0.5) * (bad ? 9 : 3), vy: Math.random() * (bad ? 8 : 3.4), vz: (Math.random() - 0.5) * (bad ? 9 : 3), for: 0.5 + Math.random() * 0.6, size: bad ? 0.4 : 0.16, c: bad ? HAZE[j % 2]! : PAINT.ice, fall: 5 }); if (bad) { jolt(1.5, (Math.random() - 0.5) * 6, 5); stir(p[0], p[1], p[2], 1.3); gloom = 1; } } } cave = c; },
    rocket(r) {
      const burst = r && r.crash !== null && ride?.round === r.round && ride.crash === null; if (!r || r.crash === null) wrecked = 0; else if (ride?.round !== r.round) wrecked = 9; ride = r; if (!burst) return;
      wrecked = 0; const p = cometAt(climb(r.crash!)), mine = self.seat?.key === "rocket"; if (mine) { jolt(1.35, (Math.random() - 0.5) * 5, 4); lens = Math.max(lens, 0.45); if (r!.rides.some((x) => x.user === self.id && !x.won)) gloom = 0.9; } on.boom([p[0] + ISLAND[0], p[1] + ISLAND[1], p[2] + ISLAND[2]], 0.28);
      for (let i = 0; i < some(260); i++) { const a = Math.random() * TAU, u = Math.random() * 2 - 1, h = Math.sqrt(1 - u * u), v = 3 + Math.random() * 8; spark({ x: p[0], y: p[1] + 1, z: p[2], vx: Math.cos(a) * h * v, vy: u * v, vz: Math.sin(a) * h * v, for: 0.8 + Math.random() * 1.2, size: 0.3 + Math.random() * 0.4, c: HAZE[i % 5]!, fall: 3 }); }
    },
    jackpot(id) { const b = people.get(id); if (!b) return; feels(b, "party"); jolt(1.3, 0, 4); for (let i = 0; i < 7; i++) setTimeout(() => fountain(b.x, b.y + 1.1, b.z, 90, 7.5, 4.5), i * 420); for (let i = 0; i < some(260); i++) spark({ x: (Math.random() - 0.5) * 30, y: 7 + Math.random() * 9, z: (Math.random() - 0.5) * 30, vy: -1, for: 4 + Math.random() * 2, size: 0.16, c: GOLD, kind: 1, fall: 1.4, spin: 7, floor: true }); },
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
    pull(i) { const m = machines[i]!; if (self.seat?.key === `slots${i}`) jolt(0.3, 0, -2.4); if (self.seat?.key === `slots${i}`) film1(2.4, (k) => ({ zoom: 1 - 0.3 * Math.sin(Math.PI * k ** 0.7), turn: Math.sin(Math.PI * k) * 0.16 })); m.pulled = 1; m.lit = 0; m.glow = 0; m.t = 0; m.stops = null; m.done = null; m.reels.forEach((r) => { r.to = null; r.v = still ? 0 : 12; }); },
    halt(i, stops, quick, done) {
      const m = machines[i]!; m.stops = stops; m.done = done ?? null; const t = Math.max(m.t + 0.12, quick ? 0.3 : 0.75);
      m.reels.forEach((r, k) => {
        const to = stops[k]! + 1; if (still) { r.at = to; r.v = 0; r.to = to; r.stopAt = 0; return; }
        r.stopAt = t + k * (quick ? 0.12 : 0.42); setTimeout(() => { if (m.stops === stops) { on.sound("stop"); if (self.seat?.key === `slots${i}`) { knock = Math.max(knock, 0.22); jolt(0.34 + k * 0.08, 0, -1.7 - k * 0.5); } } }, Math.max(0, (r.stopAt - m.t) * 1000 + 90));
        // aim a little ahead of where the reel will be when it starts to brake
        const then = r.at + 27 * (r.stopAt - m.t) + 1.2; r.to = to + Math.ceil((then - to) / 24) * 24; r.at = r.to - 27 * (r.stopAt - m.t) - 1.2; r.v = 27;
      });
    },
    slack(i) { const m = machines[i]!; m.stops = null; m.done = null; m.reels.forEach((r) => { r.stopAt = 0; r.to = Math.ceil(r.at + 1); }); },
    pot(n) { pot = n; },
    room(x, y) { wantX = x; wantY = y; },
    calm(v) { still = v; },
    head(id) { if (id === self.id && inside) return { x: shape.width / 2, y: shape.height * 0.36, near: 1 }; if (id === "rocket") { if (!ride || clock() < ride.flies_at || (ride.crash !== null && wrecked > 2.6) || self.seat?.key === "rocket") return null; const c = cometAt(ride.crash !== null ? climb(ride.crash) : clock() - ride.flies_at), p = project(c[0], c[1] + 2.3, c[2]); return p.d < 0.6 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05 ? null : { x: ((p.x + 1) / 2) * shape.width, y: ((1 - p.y) / 2) * shape.height, near: clamp(14 / p.d, 0.5, 1.1) }; } if (id === "wheel") { const p = project(WHEEL_AT[0], 1.75, WHEEL_AT[1]); return p.d < 0.6 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05 ? null : { x: ((p.x + 1) / 2) * shape.width, y: ((1 - p.y) / 2) * shape.height, near: clamp(7 / p.d, 0.4, 1.2) }; } if (fight.dark > 0.4) return null; const b = id === "dealer" ? dealer : people.get(id) ?? fight.dolls.find((d) => d.id === id); if (!b?.frame || b.gone) return null; const top = point(b.frame.head, 0, 0.3, 0), p = project(top[0], top[1] + 0.2 + (b.look.hat ? 0.28 : 0), top[2]); return p.d < 0.6 || Math.abs(p.x) > 1.15 || Math.abs(p.y) > 1.15 ? null : { x: ((p.x + 1) / 2) * shape.width, y: ((1 - p.y) / 2) * shape.height, near: clamp(9 / p.d, 0.5, 1.2) }; },
    people: () => [...people.keys()],
  };
  return scene;
}
export type { StationKey, XZ };
