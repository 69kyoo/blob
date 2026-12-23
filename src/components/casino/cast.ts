import { FIGURE_KEYS, type FigureKey } from "@/lib/figures";
import type { Program } from "../world/engine";
import { size, type Body, type Stuff } from "./body";
import { BONES, limb, point, type Frame } from "./figure";
import { colours, lin, type Colours, type RGB } from "./paint";
import { STUFF } from "./shaders";
import { place, times, type Mat, type ShapeKey } from "./shapes";

// The six modelled figures (art/cast.py): one small file each, fetched when somebody first wears it.
type Head = {
  count: number; parts: Record<string, [from: number, count: number]>;
  /** Where the left eye is: x, y, z, how far it turns outwards, its height. */ eye: [number, number, number, number, number]; lip?: [number, number, number];
  /** The eyes are light on a screen. */ screen?: boolean; cloth: Cloth | null;
};
export type Cloth = { kind: "scarf" | "cape" | "tail"; w: number; at: [number, number, number] };
export type Model = { head: Head; points: ArrayBuffer; index: Uint16Array };
/** What comes as a file of its own: the figures, and the angel in the sky. */
export type Modelled = FigureKey | "angel";
const models = new Map<Modelled, Model>(), asked = new Set<Modelled>(), waiting = new Set<() => void>();
export const modelOf = (k: Modelled | undefined) => (k ? models.get(k) : undefined);
export function fetchFigure(k: Modelled) {
  if (asked.has(k) || typeof fetch === "undefined") return; asked.add(k);
  fetch(`/cast/${k}.bin`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then((b) => {
    const long = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, long))) as Head, at = 4 + long;
    models.set(k, { head, points: b.slice(at, at + head.count * 12), index: new Uint16Array(b.slice(at + head.count * 12)) }); waiting.forEach((f) => f());
  }).catch(() => setTimeout(() => asked.delete(k), 8000)); // the plain body stands in; whoever draws asks again
}
/** Tells when another figure has arrived. */
export const onFigure = (f: () => void) => { waiting.add(f); return () => void waiting.delete(f); };

// What each is made of: twelve materials, in the order of art/cast.py. The fourth number is the gloss, or how bright a light is.
type Paint = string | "core" | "mid" | "edge";
const SKINS: Record<FigureKey, { deep?: number; paints: [Paint, number][] }> = {
  //        coat           trim            dark             cloth            pale             skin             hair             metal           light          light 2        glass          white
  kage: { paints: [["core", 0.5], ["#efe6f6", 0.4], ["#1b1526", 0.7], ["#2c2540", 0.25], ["#d9cdbd", 0.2], ["#e8ab88", 0.35], ["#e9e4ff", 0.7], ["#ffc872", 1], ["edge", 2.2], ["mid", 1.6], ["#0b0614", 3], ["#ffffff", 1]], deep: 0.62 },
  vex: { paints: [["core", 0.9], ["edge", 0.8], ["#1a1524", 0.6], ["#3b3448", 0.2], ["#f4efe6", 0.5], ["#8a5238", 0.35], ["#1a1220", 0.6], ["#e8ecff", 1], ["#7dffe0", 2], ["edge", 1.9], ["#07040d", 3.4], ["#ffffff", 0.6]] },
  nova: { paints: [["core", 0.9], ["#ff9f2e", 0.8], ["#2a2536", 0.5], ["#3b3650", 0.2], ["#f1eefb", 1], ["#e8ab88", 0.3], ["#ffffff", 0.5], ["#cfd6f2", 1], ["#ffd27a", 2.2], ["mid", 2], ["#0a0a20", 4], ["#ffffff", 0.8]] },
  hex: { paints: [["core", 0.6], ["edge", 0.6], ["#21162e", 0.8], ["#2d2340", 0.3], ["#fbf3ee", 0.3], ["#ffd2bd", 0.4], ["#64d8c4", 0.9], ["#ffcf78", 1], ["edge", 2.2], ["#8dffe6", 1.8], ["#150a1e", 3], ["#ffffff", 1]], deep: 0.7 },
  fang: { paints: [["core", 0.7], ["mid", 0.6], ["#231a26", 0.6], ["#37405c", 0.2], ["#f6ebdf", 0.2], ["#e8ab88", 0.3], ["#8d93b8", 0.3], ["#f0d9a6", 1], ["#ffe27a", 2.2], ["edge", 1.8], ["#120b16", 3], ["#fffdf4", 0.9]] },
  rook: { paints: [["core", 0.5], ["#f0b54a", 1.2], ["#1d1a28", 0.6], ["#2b2838", 0.3], ["#e9e6f5", 0.5], ["#e8ab88", 0.3], ["mid", 0.6], ["#a9b2d6", 1], ["edge", 2.4], ["mid", 2], ["#06040c", 3], ["#ffffff", 0.8]], deep: 0.8 },
};
const skins = new Map<string, Float32Array>(), GOLDEN: RGB = lin("#ffc65c");
/** `how`: 1 while nobody can hurt them yet (all light), 2 for golden fists. */
export function skinOf(k: FigureKey, c: Colours, how = 0): Float32Array {
  const key = `${k}${c.core.join()}${how}`; let s = skins.get(key); if (s) return s;
  s = new Float32Array(48); SKINS[k].paints.forEach(([p, more], i) => { const own = p === "core" || p === "mid" || p === "edge", d = p === "core" ? SKINS[k].deep ?? 0.85 : 1, q = how === 2 ? GOLDEN : own ? c[p] : lin(p); s!.set([q[0] * d, q[1] * d, q[2] * d, more], i * 4); });
  if (skins.size > 90) skins.clear(); skins.set(key, s); return s;
}

export type Piece = (figure: Modelled, part: string, m: Mat, skin: Float32Array, how?: number) => void;
/** Loose cloth: eight numbers a corner (where, which way it faces, material, light), three corners a triangle. */
export type Sew = (corners: Float32Array, count: number, skin: Float32Array, how?: number) => void;
export type Company = { piece: Piece; sew: Sew; ready: (k: Modelled) => boolean };
/** Puts figures on one graphics card. `own` is the vertex array that has to be bound again after each piece. */
export function company(g: WebGL2RenderingContext, thing: Program, own: () => WebGLVertexArrayObject | null, lay: (m: Mat) => Mat): Company {
  const loose = g.createVertexArray()!, thread = g.createBuffer(); g.bindVertexArray(loose); g.bindBuffer(g.ARRAY_BUFFER, thread); for (const [i, n, at] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]] as const) { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, n, g.FLOAT, false, 32, at); } g.bindVertexArray(own());
  const there = new Map<Modelled, { vao: WebGLVertexArrayObject; parts: Head["parts"] }>();
  function ready(k: Modelled) {
    if (there.has(k)) return true; const model = models.get(k); if (!model) { fetchFigure(k); return false; }
    const vao = g.createVertexArray()!; g.bindVertexArray(vao); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, model.points, g.STATIC_DRAW);
    g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 3, g.SHORT, true, 12, 0); g.enableVertexAttribArray(1); g.vertexAttribPointer(1, 3, g.BYTE, true, 12, 8); g.enableVertexAttribArray(2); g.vertexAttribPointer(2, 2, g.UNSIGNED_BYTE, false, 12, 6);
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, model.index, g.STATIC_DRAW); g.bindVertexArray(own()); there.set(k, { vao, parts: model.head.parts }); return true;
  }
  return { ready, sew(corners, count, skin, how = 0) {
    g.bindVertexArray(loose); g.bindBuffer(g.ARRAY_BUFFER, thread); g.bufferData(g.ARRAY_BUFFER, corners.subarray(0, count * 8), g.DYNAMIC_DRAW);
    g.uniformMatrix4fv(thing.at("uModel"), false, lay(place(0, 0, 0))); g.uniform4fv(thing.at("uPal[0]"), skin); g.uniform4f(thing.at("uColor"), 1, 1, 1, 0); g.uniform4f(thing.at("uMade"), STUFF.cast, how, 0, 0); g.drawArrays(g.TRIANGLES, 0, count); g.bindVertexArray(own());
  }, piece(k, part, m, skin, how = 0) {
    const f = there.get(k), r = f?.parts[part]; if (!f || !r) return;
    g.bindVertexArray(f.vao); g.uniformMatrix4fv(thing.at("uModel"), false, lay(m)); g.uniform4fv(thing.at("uPal[0]"), skin); g.uniform4f(thing.at("uColor"), 1, 1, 1, 0); g.uniform4f(thing.at("uMade"), STUFF.cast, how, 0, 0);
    g.drawElements(g.TRIANGLES, r[1], g.UNSIGNED_SHORT, r[0] * 2); g.bindVertexArray(own());
  } };
}

/** Half way between two bones, at the place of the second: skirts and coats swing with the legs, but less. */
function between(a: Mat, b: Mat, k: number): Mat {
  const y: RGB = [0, 1, 2].map((i) => a[4 + i]! * (1 - k) + b[4 + i]! * k) as RGB, z: RGB = [0, 1, 2].map((i) => a[8 + i]! * (1 - k) + b[8 + i]! * k) as RGB, l = Math.hypot(...y) || 1, at: [number, number, number] = [b[12]!, b[13]!, b[14]!], n = Math.hypot(b[4]!, b[5]!, b[6]!);
  const m = limb(at, [at[0] - y[0] / l, at[1] - y[1] / l, at[2] - y[2] / l], z); return n > 0.99 && n < 1.01 ? m : times(m, place(0, 0, 0, 0, n));
}
const TAU = Math.PI * 2, glowing = (c: RGB, a = 2): Stuff => ({ kind: STUFF.light, c, a }), WHITE: RGB = [1, 1, 1];
type Draw = { piece: Piece; sew: Sew; show: (key: ShapeKey, m: Mat, s: Stuff) => void; time: number; still: boolean; ghost: boolean; torn: number; own?: boolean; hat: boolean; fists: boolean };
/** Everything about a modelled figure but its weapon, its hat and the streaks of a run. */
export function drawFigure(b: Body, k: FigureKey, model: Model, { piece, sew, show, time, still, ghost, torn, own, hat, fists }: Draw) {
  const f = b.frame as Frame, c = colours(b.look.aura), skin = skinOf(k, c), how = ghost ? 1 : 0, put = (part: string, m: Mat) => piece(k, part, m, skin, how), z = size(b);
  if (!own) {
    put("hips", f.hips); put("chest", f.chest); put("head", f.head); if (!hat) put("crest", f.head); looks(b, model.head, f.head, put, show, c, time, still);
    if (torn <= 0.35) { put("lSkirt", between(f.hips, f.lThigh, 0.62)); put("rSkirt", between(f.hips, f.rThigh, 0.62)); }
    if (model.head.cloth) cloths(b, model.head.cloth, skin, sew, how);
  }
  if (torn > 0.35) return;
  for (const [s, up, low, thigh, shin] of [["r", f.rUp, f.rLow, f.rThigh, f.rShin], ["l", f.lUp, f.lLow, f.lThigh, f.lShin]] as const) {
    if (!own) put(`${s}Up`, up); put(`${s}Low`, low);
    piece(k, `${s}Hand`, times(low, place(0, -BONES.fore, 0, 0, fists ? 1.45 : 1)), fists ? skinOf(k, c, 2) : skin, fists ? 2 : how);
    if (own) continue; put(`${s}Thigh`, thigh); put(`${s}Shin`, shin);
    // near the floor a foot lies flat, in the air it follows the leg
    const ankle = point(shin, 0, -BONES.shin, 0), flat = b.down || b.held ? 0 : Math.min(1, Math.max(0, 1 - (ankle[1] - b.y - 0.1) / 0.16)), g = f.hips, mixed = (i: number, y: number) => shin[i]! * (1 - flat) + y * flat;
    put(`${s}Foot`, times(limb(ankle, [ankle[0] - mixed(4, 0), ankle[1] - mixed(5, 1), ankle[2] - mixed(6, 0)], [mixed(8, g[8]!), mixed(9, 0), mixed(10, g[10]!)]), place(0, 0, 0, 0, z)));
  }
}
/** Eyes, brows and mouth: they blink, look about and follow the mood. */
function looks(b: Body, h: Head, head: Mat, put: (part: string, m: Mat) => void, show: Draw["show"], c: Colours, time: number, still: boolean) {
  const m = b.mood?.k, shut = b.blink < 0 && !still ? 0.08 : 1, out = !!b.down?.out || b.held === "adrift", angry = !!b.strike || b.ready > 0, happy = m === "laugh" || m === "party" || m === "cheer" || m === "heart", sad = m === "cry", wow = m === "wow" ? 1.25 : 1;
  const [x, y, z, turn, tall] = h.eye, side = still ? 0 : Math.sin(time * 0.6 + b.seed * 3) * 0.12 * tall, light = glowing(b.strike?.n === 9 ? WHITE : c.edge, 2.3);
  for (const s of [-1, 1]) {
    const k = s > 0 ? "l" : "r", at = times(head, place(s * x, y, z, s * turn)), on = (key: ShapeKey, q: Mat) => show(key, times(at, q), light);
    if (out) { for (const r of [-1, 1]) show("slab", times(at, place(0, 0, 0.012, 0, tall * 1.9, tall * 0.42, 0.014, 0, r * 0.78)), h.screen ? light : { kind: STUFF.plain, c: [0.02, 0.01, 0.03], made: [0.4, 0, 0] }); continue; }
    if (h.screen) {
      if (happy) for (const r of [-1, 1]) on("slab", place(r * tall * 0.4, 0, 0.004, 0, tall * 1.15, tall * 0.4, 0.012, 0, -r * 0.7));
      else on("bead", place(side, 0, 0.002, 0, tall * 0.62 * wow, tall * shut * wow * (angry ? 0.62 : 1), 0.012, 0, angry ? s * 0.34 : sad ? -s * 0.4 : 0));
      continue;
    }
    if (!happy) put(`${k}Eye`, times(at, place(side * 0.5, 0, 0, 0, wow, shut * wow * (angry ? 0.8 : 1), 1)));
    put(`${k}Lash`, times(at, place(0, happy ? -tall * 0.6 : angry ? -tall * 0.12 : 0, happy ? 0.004 : 0, 0, 1, happy ? 1 : shut, 1)));
    put(`${k}Brow`, times(at, place(0, tall * (1.5 + (m === "wow" ? 0.35 : angry ? -0.22 : 0)), 0.004, 0, 1, 1, 1, 0, angry ? s * 0.36 : sad ? -s * 0.4 : 0)));
  }
  if (h.lip) { const open = m === "wow" ? 2.6 : m === "laugh" || m === "party" || m === "cheer" ? 2.1 : b.strike ? 1.7 : 1; put("mouth", times(head, place(h.lip[0], h.lip[1], h.lip[2], 0, open > 2.5 ? 0.7 : 1, open, 1))); }
}
const sheet = new Float32Array(3600 * 8); let used = 0;
/** One patch of cloth between two heights and two sides; `at` says where a point of it is. */
function patch(at: (t: number, u: number) => RGB, t0: number, t1: number, n: number, u0: number, u1: number, m: number, slot: number, light: (t: number) => number) {
  const p: RGB[][] = [], nor: RGB[][] = []; for (let i = 0; i <= n; i++) p.push(Array.from({ length: m + 1 }, (_, j) => at(t0 + ((t1 - t0) * i) / n, u0 + ((u1 - u0) * j) / m)));
  for (let i = 0; i <= n; i++) nor.push(Array.from({ length: m + 1 }, (_, j) => { const a = p[Math.min(i + 1, n)]![j]!, b = p[Math.max(i - 1, 0)]![j]!, c = p[i]![Math.min(j + 1, m)]!, d = p[i]![Math.max(j - 1, 0)]!, x: RGB = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], y: RGB = [c[0] - d[0], c[1] - d[1], c[2] - d[2]], q: RGB = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = Math.hypot(...q) || 1; return [q[0] / l, q[1] / l, q[2] / l] as RGB; }));
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) { if (used >= 3600) return; sheet.set(p[i + a]![j + b]!, used * 8); sheet.set(nor[i + a]![j + b]!, used * 8 + 3); sheet[used * 8 + 6] = slot; sheet[used * 8 + 7] = light(t0 + ((t1 - t0) * (i + a)) / n) * 255; used++; }
}
/** What hangs from them, laid over the chain in body.ts: a scarf, a cape or a tail. */
function cloths(b: Body, how: Cloth, skin: Float32Array, sew: Sew, ghost: number) {
  const s = b.scarf, n = s.length - 1, z = size(b); if (n < 1) return; const f = how.kind === "tail" ? b.frame!.hips : b.frame!.chest, l = Math.hypot(f[0]!, f[1]!, f[2]!) || 1, x: RGB = [f[0]! / l, f[1]! / l, f[2]! / l], front: RGB = [f[8]! / l, f[9]! / l, f[10]! / l];
  const on = (t: number, i: number) => { const k = Math.min(n - 1, Math.floor(t * n)), q = t * n - k, [a, b1, c, d] = [s[Math.max(k - 1, 0)]!, s[k]!, s[k + 1]!, s[Math.min(k + 2, n)]!] as const; return 0.5 * (2 * b1[i]! + (c[i]! - a[i]!) * q + (2 * a[i]! - 5 * b1[i]! + 4 * c[i]! - d[i]!) * q * q + (3 * b1[i]! - a[i]! - 3 * c[i]! + d[i]!) * q ** 3); };
  used = 0;
  if (how.kind === "tail") {
    const round = (t: number, u: number): RGB => { const p: RGB = [on(t, 0), on(t, 1), on(t, 2)], e = Math.min(1, t + 0.02), o = Math.max(0, t - 0.02), g: RGB = [on(e, 0) - on(o, 0), on(e, 1) - on(o, 1), on(e, 2) - on(o, 2)], m = Math.hypot(...g) || 1, y: RGB = [(g[1] * x[2] - g[2] * x[1]) / m, (g[2] * x[0] - g[0] * x[2]) / m, (g[0] * x[1] - g[1] * x[0]) / m], r = how.w * z * (0.34 + 0.72 * Math.sin(Math.min(1, t * 1.02) * Math.PI * 0.8)) * (t > 0.86 ? Math.sqrt(Math.max(0, 1 - ((t - 0.86) / 0.14) ** 2)) : 1) * (1 + 0.07 * Math.sin(u * TAU * 5 + t * 9)); return [0, 1, 2].map((i) => p[i]! + (x[i]! * Math.cos(u * TAU) + y[i]! * Math.sin(u * TAU)) * r) as RGB; };
    patch(round, 0, 0.68, 11, 0, 1, 16, 6, (t) => 0.55 + t * 0.65); patch(round, 0.68, 1, 9, 0, 1, 16, 4, () => 1);
  } else {
    const cape = how.kind === "cape", wide = (t: number) => (cape ? how.w * (0.74 + 0.5 * t) : how.w * (0.8 + t * 0.3)) * 0.5 * z;
    const flat = (t: number, u: number): RGB => { const w = wide(t), fold = cape ? Math.sin(u * 7.5 + b.seed) * 0.018 * t : 0, round = cape ? u * u * 0.075 * (1 - t * 0.55) : u * u * 0.012; return [0, 1, 2].map((i) => on(t, i) + x[i]! * u * w + front[i]! * (round + fold) * z) as RGB; };
    if (cape) { patch(flat, 0, 0.95, 12, -0.88, 0.88, 8, 0, (t) => 0.6 + t * 0.4); for (const e of [-1, 1]) patch(flat, 0, 0.95, 12, e * 0.88, e, 1, 1, () => 1); patch(flat, 0.95, 1, 1, -1, 1, 10, 1, () => 1); }
    else for (let i = 0; i < 7; i++) patch(flat, i / 7, (i + 1) / 7, 2, -1, 1, 3, i === 6 ? 1 : i % 2 ? 1 : 0, () => 1);
  }
  sew(sheet, used, skin, ghost);
}
export const allFigures = () => FIGURE_KEYS.forEach(fetchFigure);
