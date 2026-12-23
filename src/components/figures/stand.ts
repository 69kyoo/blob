import type { AuraKey } from "@/lib/auras";
import type { FigureKey } from "@/lib/figures";
import { colours, drawBody, moveBody, newBody, feels, type Body, type RGB, type Stuff } from "../casino/body";
import { company, type Company } from "../casino/cast";
import type { Mood } from "../casino/figure";
import { STUFF, THING_FRAG, THING_VERT } from "../casino/shaders";
import { makeShapes, type Mat, type ShapeKey } from "../casino/shapes";
import type { Program } from "../world/engine";
import { DOES, type Doing } from "./poses";

// Draws the figures of the forum. There is one graphics context for all of them, out of sight; every figure on the page is
// a plain canvas that gets its picture copied from there, so a page can hold as many as it likes.
export type Shot = "full" | "bust" | "half";
export type Seen = { canvas: HTMLCanvasElement; figure: FigureKey; aura: AuraKey; doing: Doing; shot: Shot; turn: number; still: boolean; night: boolean; watch: boolean };
type Actor = Seen & { b: Body; w: number; h: number; ready: boolean; turned: number; hy: number; hx: number; age: number };
const actors = new Set<Actor>(), SHOTS: Record<Shot, { y: number; tall: number }> = { full: { y: 0.86, tall: 2.02 }, half: { y: 1.12, tall: 1.34 }, bust: { y: 1.4, tall: 0.86 } };
let gl: WebGL2RenderingContext | null | undefined, sheet: HTMLCanvasElement, thing: Program, vao: WebGLVertexArrayObject | null, cast: Company, frame = 0, last = 0, clock = 0, lost = false;
const shapes = typeof document === "undefined" ? null : makeShapes(), pointer = { x: 0, y: 0, moved: -9 }, NONE = [0, 0, 0, 0] as const, WHITE: RGB = [1, 1, 1];

function program(g: WebGL2RenderingContext, vs: string, fs: string): Program {
  const id = g.createProgram()!; for (const [type, source] of [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]] as const) { const s = g.createShader(type)!; g.shaderSource(s, source); g.compileShader(s); g.attachShader(id, s); g.deleteShader(s); }
  g.linkProgram(id); if (!g.getProgramParameter(id, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(id) ?? "shader");
  const known = new Map<string, WebGLUniformLocation | null>(); return { id, at: (n) => { let u = known.get(n); if (u === undefined) known.set(n, (u = g.getUniformLocation(id, n))); return u; } };
}
function show(key: ShapeKey, m: Mat, { kind = 0, c = WHITE, a = 0, made = NONE, mid, edge, cut }: Stuff) {
  const g = gl!, r = shapes!.ranges[key]; g.uniformMatrix4fv(thing.at("uModel"), false, m); g.uniform4f(thing.at("uColor"), c[0], c[1], c[2], a); g.uniform4f(thing.at("uMade"), kind, made[0]!, made[1]!, made[2]!);
  if (mid) g.uniform3fv(thing.at("uMid"), mid); if (edge) g.uniform3fv(thing.at("uEdge"), edge); if (cut) g.uniform4f(thing.at("uCut"), cut[0]!, cut[1]!, cut[2]!, cut[3]!);
  g.drawElements(g.TRIANGLES, r.count, g.UNSIGNED_SHORT, r.from * 2);
}
function build() {
  const g = gl!; thing = program(g, THING_VERT, THING_FRAG); g.bindVertexArray((vao = g.createVertexArray())); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, shapes!.data, g.STATIC_DRAW);
  for (const [i, n, at] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]] as const) { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, n, g.FLOAT, false, 32, at); }
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, shapes!.index, g.STATIC_DRAW); cast = company(g, thing, () => vao, (m) => m); g.enable(g.DEPTH_TEST); g.enable(g.SCISSOR_TEST); g.clearColor(0, 0, 0, 0);
}
/** Whether this browser can draw them at all. */
export function able(): boolean {
  if (gl !== undefined) return !!gl;
  try {
    sheet = document.createElement("canvas"); gl = sheet.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "low-power" }); if (!gl) return false; build();
    sheet.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; }); sheet.addEventListener("webglcontextrestored", () => { lost = false; build(); });
    addEventListener("pointermove", (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.moved = clock; }, { passive: true });
  } catch { gl = null; }
  return !!gl;
}
function draw(now: number) {
  frame = actors.size ? requestAnimationFrame(draw) : 0; if (now - last < (actors.size > 6 ? 30 : 21) || lost) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
  const g = gl!, ratio = Math.min(2, devicePixelRatio || 1), on: [Actor, number][] = []; let wide = 0, tall = 0;
  for (const a of actors) { a.age += dt; if (!a.w || !a.h || (a.still && a.ready && a.age < 0.5)) continue; a.age = 0; on.push([a, wide]); wide += Math.ceil(a.w * ratio); tall = Math.max(tall, Math.ceil(a.h * ratio)); }
  if (!on.length) return; if (sheet.width < wide || sheet.height < tall) { sheet.width = Math.max(sheet.width, wide); sheet.height = Math.max(sheet.height, tall); }
  g.useProgram(thing.id); g.uniform1f(thing.at("uTime"), clock); g.uniform3fv(thing.at("uMid"), WHITE); g.uniform3fv(thing.at("uEdge"), WHITE); g.bindVertexArray(vao);
  for (const [a, x] of on) {
    const w = Math.ceil(a.w * ratio), h = Math.ceil(a.h * ratio), b = a.b, c = colours(a.aura), known = cast.ready(a.figure); g.viewport(x, 0, w, h); g.scissor(x, 0, w, h); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    b.look = { name: "", aura: a.aura, figure: a.figure, hat: null, trail: null }; b.act = a.doing === "stand" ? undefined : DOES[a.doing]; a.turned += (a.turn - a.turned) * (a.still ? 1 : 1 - Math.exp(-dt * 9)); b.a = a.turned; if (a.doing === "rest") b.blink = -0.06; else if (!a.still && (b.blink -= dt) < -0.12) b.blink = 2 + Math.random() * 4;
    moveBody(b, a.still && !a.ready ? 5 : a.still ? 0 : dt, a.still ? b.seed : clock, false);
    if (a.watch && !a.still && a.doing !== "rest") { // they notice the pointer
      const r = a.canvas.getBoundingClientRect(), near = clock - pointer.moved < 4 ? 1 : 0, dx = (pointer.x - r.left - r.width / 2) / 420, dy = (pointer.y - r.top - r.height * 0.25) / 420, k = 1 - Math.exp(-dt * 7); a.hy += (Math.max(-0.95, Math.min(0.95, dx)) * near - a.hy) * k; a.hx += (Math.max(-0.4, Math.min(0.5, dy)) * near - a.hx) * k; b.pose.hy += (a.hy - b.pose.hy * near) * 0.5; b.pose.hx += (a.hx - b.pose.hx * near) * 0.35;
    }
    const s = SHOTS[a.shot], far = 7.2, view = Math.max(s.tall, (h / w) * (a.shot === "full" ? 1.12 : s.tall * 0.62)), low = s.y - s.tall / 2 + view / 2, f = far / (view / 2), up = 0.09, cs = Math.cos(up), sn = Math.sin(up), eye = [0, low + sn * far, cs * far] as const;
    const v = new Float32Array([1, 0, 0, 0, 0, cs, sn, 0, 0, -sn, cs, 0, 0, -(eye[1] * cs - eye[2] * sn), -(eye[1] * sn + eye[2] * cs), 1]), near = 3, end = 14;
    const p = new Float32Array([f * h / w, 0, 0, 0, 0, f, 0, 0, 0, 0, (end + near) / (near - end), -1, 0, 0, (2 * end * near) / (near - end), 0]);
    g.uniformMatrix4fv(thing.at("uView"), false, v); g.uniformMatrix4fv(thing.at("uProj"), false, p); g.uniform3f(thing.at("uEye"), ...eye); g.uniform1f(thing.at("uNight"), a.night ? 0.72 : 0.12); g.uniform3fv(thing.at("uOwn"), c.core); g.uniform3fv(thing.at("uOwn2"), c.mid);
    if (known) drawBody(b, { show, time: clock, still: a.still, wear: () => {}, hat: null, armed: false, cast });
    const to = a.canvas.getContext("2d")!; if (a.canvas.width !== w || a.canvas.height !== h) { a.canvas.width = w; a.canvas.height = h; } to.clearRect(0, 0, w, h);
    to.drawImage(sheet, x, sheet.height - h, w, h, 0, 0, w, h); if (known && !a.ready) { a.ready = true; a.canvas.dataset.ready = ""; }
  }
}
export type Hold = { set: (s: Partial<Seen>) => void; size: (w: number, h: number) => void; feel: (m: Mood) => void; end: () => void };
export function enter(s: Seen): Hold {
  const b = newBody("", { name: "", aura: s.aura, figure: s.figure, hat: null, trail: null }, 0, 0); b.born = 1; b.peace = true; const a: Actor = { ...s, b, w: 0, h: 0, ready: false, turned: s.turn, hy: 0, hx: 0, age: 9 };
  actors.add(a); if (!frame) { last = performance.now(); frame = requestAnimationFrame(draw); }
  return { set: (n) => { Object.assign(a, n); a.age = 9; }, size: (w, h) => { a.w = w; a.h = h; a.age = 9; }, feel: (m) => { if (!a.still) feels(b, m); }, end: () => { actors.delete(a); } };
}
