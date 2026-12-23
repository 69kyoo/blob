import { GLOW_FRAG, GLOW_VERT, LAND_FRAG, LAND_VERT, METEORS, SKY_FRAG, SKY_VERT, SPARKS, SPARK_FRAG, SPARK_VERT, WATER_FRAG, WATER_VERT } from "./shaders";
import { blend, LENS_FRAG, LENS_VERT, PLAIN, strength, type Grade, type Lens } from "./lens";
import { CASINO, ISLAND, PLACES, SKIES, type Sky, type Stop } from "./places";

export type Program = { id: WebGLProgram; at: (name: string) => WebGLUniformLocation | null };
/** Something that plays out there. While the camera is at the casino, it says where the camera stands. */
export type Guest = {
  eye: V3; look: V3;
  /** Again after the graphics card dropped everything. */
  build: (gl: WebGL2RenderingContext, program: (vs: string, fs: string) => Program) => void;
  /** `arrived`: 0 far away, 1 once the camera is there. */
  step: (dt: number, arrived: number, shape: { tanX: number; tanY: number; width: number; height: number }) => void;
  solid: (common: (p: Program) => void) => void;
  light: (common: (p: Program) => void, tall: number) => void;
  /** Opens the lens wider, 0 to 1. */
  lens?: number;
  /** Degrees of view on top of the usual, and how near something may come before it is cut away. */
  wide?: number; near?: number;
  /** Colours, warps and streaks over the finished picture. */
  glass?: Lens;
};
export type WorldEngine = { host: (g: Guest | null) => void; hurry: () => void; visit: (p: Stop, s: Sky | null) => void; tint: (own: string, own2: string) => void; rest: (on: boolean) => void; meteor: (n?: number) => void; boom: (at: V3, power: number) => void; still: (on: boolean) => void; stop: () => void };
export type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const linear = (hex: string): V3 => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((x) => x ** 2.2) as V3; };
const smooth = (k: number) => k * k * k * (k * (k * 6 - 15) + 10);

/** Four sheets of soft noise that repeat without a seam. */
function noise(size: number) {
  const out = new Uint8Array(size * size * 4);
  for (let ch = 0; ch < 4; ch++) {
    const f = new Float32Array(size * size);
    for (let oct = 0, cells = 8, amp = 1; oct < 4; oct++, cells *= 2, amp *= 0.5) {
      const grid = Float32Array.from({ length: cells * cells }, () => Math.random());
      for (let y = 0; y < size; y++) {
        const fy = (y / size) * cells, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), r0 = (y0 % cells) * cells, r1 = ((y0 + 1) % cells) * cells;
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * cells, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), a = x0 % cells, b = (x0 + 1) % cells;
          const top = grid[r0 + a]! + (grid[r0 + b]! - grid[r0 + a]!) * sx, low = grid[r1 + a]! + (grid[r1 + b]! - grid[r1 + a]!) * sx;
          f[y * size + x]! += (top + (low - top) * sy) * amp;
        }
      }
    }
    for (let i = 0; i < f.length; i++) out[i * 4 + ch] = Math.min(255, Math.max(0, ((f[i]! / 1.875 - 0.5) * 1.5 + 0.5) * 255));
  }
  return out;
}

/** Draws the valley around the Blob. Resolves to null where it can't run; the page then keeps a painted sky. */
export async function createWorld(canvas: HTMLCanvasElement, onReady: () => void): Promise<WorldEngine | null> {
  const got = canvas.getContext("webgl2", { alpha: false, antialias: true, depth: true, stencil: false, powerPreference: "high-performance" });
  if (!got) return null;
  const gl = got;
  type Land = { file: ArrayBuffer; verts: number; count: number; scale: number; tail: number; lights: number; shift: V3; body: WebGLVertexArrayObject | null; lamps: WebGLVertexArrayObject | null };
  async function load(name: string, shift: V3): Promise<Land | null> {
    try {
      const res = await fetch(`/world/${name}.bin`);
      if (!res.ok || !res.body) return null;
      const file = await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
      const info = new DataView(file), verts = info.getUint32(0, true), count = info.getUint32(4, true), tail = 12 + verts * 16 + Math.ceil(count / 2) * 4;
      return { file, verts, count, scale: info.getFloat32(8, true), tail, lights: (file.byteLength - tail) / 24, shift, body: null, lamps: null };
    } catch { return null; }
  }
  const valley = await load("world", [0, 0, 0]);
  if (!valley) return null;
  const lands = [valley], grain = noise(256);

  let sky: Program, land: Program, water: Program, spark: Program, glow: Program, glass: Program, bare: WebGLVertexArrayObject | null;
  let mirror: WebGLFramebuffer | null = null, mirrorTex: WebGLTexture | null = null, mirrorDepth: WebGLRenderbuffer | null = null, mw = 0, mh = 0, ok = false;
  // The picture before the lens: drawn with soft edges, then laid flat into a texture.
  let film: { edge: WebGLFramebuffer; flat: WebGLFramebuffer; pic: WebGLTexture; w: number; h: number; drop: () => void } | null = null, blind = false;
  function program(vs: string, fs: string): Program {
    const id = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(id, s); gl.deleteShader(s);
    }
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(id) ?? "shader");
    const known = new Map<string, WebGLUniformLocation | null>();
    return { id, at: (n) => { let u = known.get(n); if (u === undefined) known.set(n, (u = gl.getUniformLocation(id, n))); return u; } };
  }
  function build() {
    try {
      sky = program(SKY_VERT, SKY_FRAG); land = program(LAND_VERT, LAND_FRAG); water = program(WATER_VERT, WATER_FRAG); spark = program(SPARK_VERT, SPARK_FRAG); glow = program(GLOW_VERT, GLOW_FRAG); glass = program(LENS_VERT, LENS_FRAG);
    } catch (e) { if (!gl.isContextLost()) console.warn("World:", e); return false; }
    bare = gl.createVertexArray();
    lands.forEach(lay);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, grain); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    mirror = null; mw = mh = 0; film = null; blind = false; ok = true;
    guest?.build(gl, program);
    return true;
  }
  function lay(l: Land) {
    const { file: mesh, verts, count, tail } = l;
    gl.bindVertexArray((l.body = gl.createVertexArray()));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(mesh, 12, verts * 16), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.SHORT, false, 16, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 16, 8);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 16, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(mesh, 12 + verts * 16, count * 2), gl.STATIC_DRAW);
    gl.bindVertexArray((l.lamps = gl.createVertexArray()));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(mesh, tail), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
    gl.bindVertexArray(null);
  }
  let guest: Guest | null = null;
  if (!build()) return null;

  // ───── state
  let width = 1, height = 1, quality = 1, still = false, resting = false, frame = 0, last = 0, slow = 0, seen = false, time = 40 + Math.random() * 200, busy = 0;
  let place: Stop = "pier", wish: Sky | null = null, dark = false;
  const eye: V3 = [...PLACES.pier.eye], look: V3 = [...PLACES.pier.look];
  let from = { eye: [...eye] as V3, look: [...look] as V3 }, flight = 1, length = 1;
  let leanX = 0, leanY = 0, toX = 0, toY = 0;
  const own = linear("#B400FF"), own2 = linear("#C22BFF"), ownTo = [...own] as V3, own2To = [...own2] as V3;
  const heading: V3 = sub(PLACES.pier.look, PLACES.pier.eye);
  const now = { night: 1, dusk: 0, aurora: 0.5, milky: 1, size: 0.05, moon: [0.52, 0.42, -0.74] as V3 };
  type Meteor = { a: V3; b: V3; t: number; for: number; long: number; bright: number };
  const meteors: Meteor[] = [];
  let due = 1.5;

  // The casino's island hangs over the lake for everyone to see. It comes when everything else is there, or at once for those on their way.
  let island: Promise<void> | null = null;
  const raise = () => (island ??= load("casino", ISLAND).then((l) => { if (!l) { island = null; return; } lands.push(l); if (ok && !gl.isContextLost()) lay(l); wake(); }));
  const later = setTimeout(() => { if (!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) void raise(); }, 2500);
  const spot = (p: Stop): { eye: V3; look: V3 } => (p === "casino" ? guest ?? CASINO : PLACES[p]);
  let warp = 0;
  let grade: Grade = PLAIN, frameTime = 1 / 60;
  const past = { eye: [0, 0, 0] as V3, r: [1, 0, 0] as V3, u: [0, 1, 0] as V3, f: [0, 0, -1] as V3 };
  // One blast at a time; a stronger one takes over.
  const boom = { at: [0, 0, 0] as V3, t: 9, power: 0 }, LASTS = 3.6;

  const mode = () => SKIES[wish ?? (dark ? "starlight" : "day")];
  function shoot() {
    if (meteors.length >= METEORS) return;
    // Somewhere in front of the camera, falling to one side.
    const f = norm(sub(look, eye)), r = norm(cross(f, [0, 1, 0])), side = Math.random() < 0.75 ? -1 : 1;
    const x = (Math.random() * 2 - 1) * 0.9 - side * 0.25, y = 0.28 + Math.random() * 0.5, dx = side * (0.5 + Math.random() * 0.5), dy = -(0.18 + Math.random() * 0.28);
    const point = (u: number, v: number) => norm([f[0] + r[0] * u, v, f[2] + r[2] * u]);
    meteors.push({ a: point(x, y), b: point(x + dx, Math.max(0.04, y + dy)), t: 0, for: 0.75 + Math.random() * 0.8, long: 0.32 + Math.random() * 0.25, bright: 0.65 + Math.random() * 0.6 });
  }

  function step(dt: number) {
    time += dt;
    const m = mode(), soft = 1 - Math.exp(-dt * 1.7);
    now.night += (m.night - now.night) * soft; now.dusk += (m.dusk - now.dusk) * soft; now.aurora += (m.aurora - now.aurora) * soft; now.milky += (m.milky - now.milky) * soft; now.size += (m.size - now.size) * soft;
    for (let i = 0; i < 3; i++) { now.moon[i]! += (m.moon[i]! - now.moon[i]!) * soft; own[i]! += (ownTo[i]! - own[i]!) * soft * 1.4; own2[i]! += (own2To[i]! - own2[i]!) * soft * 1.4; }
    if (flight < 1) flight = Math.min(1, flight + dt / length);
    boom.t += dt; if (boom.t > LASTS) boom.power = 0;
    const lag = 1 - Math.exp(-dt * 2.4);
    leanX += (toX - leanX) * lag; leanY += (toY - leanY) * lag;
    if (now.night > 0.5) { due -= dt; if (due < 0) { shoot(); due = m.every * (0.35 + Math.random() * 1.3); } }
    for (let i = meteors.length - 1; i >= 0; i--) if ((meteors[i]!.t += dt / meteors[i]!.for) > 1.35) meteors.splice(i, 1);
    guest?.step(dt, place === "casino" ? flight : 1 - flight, { tanX, tanY, width, height });
    const g = guest?.glass, on = place === "casino" ? smooth(flight) : 0;
    grade = blend(grade, g ? blend(PLAIN, g.mood, on * (0.6 + 0.4 * now.night)) : PLAIN, 1 - Math.exp(-dt * (g ? g.haste : 2.2))); frameTime = dt;
    settleCamera();
  }
  function settleCamera() {
    const p = spot(place), k = smooth(flight), rise = Math.sin(Math.PI * k) * Math.hypot(...sub(p.eye, from.eye)) * (length > 3.5 ? 0.24 : 0.14);
    const a = sub(from.look, from.eye), b = sub(p.look, p.eye), h = norm([a[0], 0, a[2]]), g = norm([b[0], 0, b[2]]);
    heading[0] = h[0] + (g[0] - h[0]) * k; heading[2] = h[2] + (g[2] - h[2]) * k + (Math.abs(k - 0.5) < 0.01 ? 1e-3 : 0);
    const right = norm(cross(sub(p.look, p.eye), [0, 1, 0]));
    // On the way to the casino or back the lens opens wide: speed.
    const far = flight < 1 && length > 3.5; warp = far && !still ? Math.sin(Math.PI * k) : 0;
    const playing = place === "casino" && guest, dx = still || playing ? 0 : leanX * 1.5 + Math.sin(time * 0.11) * 0.8, dy = still || playing ? 0 : -leanY * 0.7 + Math.sin(time * 0.083 + 1) * 0.35;
    for (let i = 0; i < 3; i++) {
      eye[i] = from.eye[i]! + (p.eye[i]! - from.eye[i]!) * k + right[i]! * (dx + warp * 9) + (i === 1 ? rise + dy : 0);
      look[i] = from.look[i]! + (p.look[i]! - from.look[i]!) * k + right[i]! * dx * 0.25 + (i === 1 ? rise * 0.4 : 0);
    }
  }

  // ───── drawing
  const view = new Float32Array(16), proj = new Float32Array(16), ray = new Float32Array(9), heads = new Float32Array(METEORS * 4), tails = new Float32Array(METEORS * 4);
  let tanX = 1, tanY = 1;
  function common(p: Program) {
    gl.useProgram(p.id);
    const k = boom.power && Math.min(1, boom.t * 14) * Math.max(0, 1 - boom.t / LASTS) ** 1.6 * boom.power;
    gl.uniform4f(p.at("uBoom"), ...boom.at, boom.t * 34 + boom.t * boom.t * 12); gl.uniform1f(p.at("uBoomPow"), k); gl.uniform1f(p.at("uLift"), still ? 0 : k);
    gl.uniform1f(p.at("uTime"), time); gl.uniform1f(p.at("uNight"), now.night); gl.uniform1f(p.at("uDusk"), now.dusk); gl.uniform1f(p.at("uAurora"), now.aurora + k * 1.6); gl.uniform1f(p.at("uMilky"), now.milky);
    gl.uniform3fv(p.at("uOwn"), own); gl.uniform3fv(p.at("uOwn2"), own2); gl.uniform3fv(p.at("uMoon"), ahead(now.moon)); gl.uniform3fv(p.at("uSun"), ahead([-0.5, 0.3, -0.8])); gl.uniform1f(p.at("uMoonSize"), now.size);
    gl.uniform4fv(p.at("uHead"), heads); gl.uniform4fv(p.at("uTail"), tails);
    gl.uniformMatrix4fv(p.at("uView"), false, view); gl.uniformMatrix4fv(p.at("uProj"), false, proj); gl.uniform3fv(p.at("uEye"), eye); gl.uniform1i(p.at("uNoise"), 0);
  }
  /** Turns a direction seen from the pier so it stands the same way in front of any place. */
  function ahead(d: V3): V3 {
    const f = norm([heading[0], 0, heading[2]]), r = cross(f, [0, 1, 0]);
    return norm([r[0] * d[0] - f[0] * d[2], d[1], r[2] * d[0] - f[2] * d[2]]);
  }
  function scene(flip: number, tall: number) {
    common(sky); gl.depthMask(false); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(bare);
    gl.uniformMatrix3fv(sky.at("uRay"), false, ray); gl.uniform2f(sky.at("uTan"), tanX, tanY); gl.uniform1f(sky.at("uFlip"), 1); gl.uniform1f(sky.at("uPixel"), (2 * tanY) / tall);
    if (flip < 0) gl.uniform1f(sky.at("uFlip"), -1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
    common(land); gl.uniform1f(land.at("uFlip"), flip);
    for (const l of lands) { if (flip < 0 && l !== valley) continue; gl.uniform1f(land.at("uScale"), l.scale); gl.uniform3fv(land.at("uShift"), l.shift); gl.bindVertexArray(l.body); gl.drawElements(gl.TRIANGLES, l.count, gl.UNSIGNED_SHORT, 0); }
    if (flip > 0 && guest) guest.solid(common);
    if (flip < 0) halos(flip, tall);
  }
  function halos(flip: number, tall: number) {
    common(glow); gl.uniform1f(glow.at("uFlip"), flip); gl.uniform1f(glow.at("uHeight"), tall * 0.5);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    for (const l of lands) { if (flip < 0 && l !== valley) continue; gl.uniform3fv(glow.at("uShift"), l.shift); gl.bindVertexArray(l.lamps); gl.drawArrays(gl.POINTS, 0, l.lights); }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  function draw() {
    if (!ok || gl.isContextLost()) return;
    const w = canvas.width, h = canvas.height, aspect = w / h, near = (guest && place === "casino" && guest.near) || 0.3, far = 420;
    tanY = Math.tan((((aspect < 1 ? 74 : 60) + warp * 34 + (guest && place === "casino" ? (guest.lens ?? 0) * 34 + (guest.wide ?? 0) : 0)) * Math.PI) / 360); tanX = tanY * aspect;
    const f = norm(sub(look, eye)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
    view.set([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]);
    proj.set([1 / tanX, 0, 0, 0, 0, 1 / tanY, 0, 0, 0, 0, -(far + near) / (far - near), -1, 0, 0, (-2 * far * near) / (far - near), 0]);
    ray.set([...r, ...u, -f[0], -f[1], -f[2]]);
    heads.fill(0); tails.fill(0);
    meteors.forEach((m, i) => {
      const at = (k: number) => norm([m.a[0] + (m.b[0] - m.a[0]) * k, m.a[1] + (m.b[1] - m.a[1]) * k, m.a[2] + (m.b[2] - m.a[2]) * k]);
      const t = Math.min(1, m.t); heads.set(at(t), i * 4);
      tails.set(at(Math.max(0, Math.max(t - m.long, m.t - 1))), i * 4);
      tails[i * 4 + 3] = m.bright * Math.min(1, m.t * 7) * Math.max(0, 1 - Math.max(0, m.t - 0.75) / 0.6) * now.night;
    });
    const mirrored = quality > 0.45;
    if (mirrored) {
      const tw = Math.max(1, Math.round(w * 0.5)), th = Math.max(1, Math.round(h * 0.5));
      if (!mirror || mw !== tw || mh !== th) {
        mw = tw; mh = th;
        if (mirrorTex) gl.deleteTexture(mirrorTex); if (mirrorDepth) gl.deleteRenderbuffer(mirrorDepth); mirror ??= gl.createFramebuffer();
        gl.activeTexture(gl.TEXTURE1); mirrorTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, mirrorTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
        mirrorDepth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, mirrorDepth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, tw, th);
        gl.bindFramebuffer(gl.FRAMEBUFFER, mirror); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mirrorTex, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, mirrorDepth);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, mirror); gl.viewport(0, 0, tw, th); gl.clear(gl.DEPTH_BUFFER_BIT); scene(-1, th);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mirrorTex); gl.activeTexture(gl.TEXTURE0);
    }
    // The lens only stands there when it has something to do; the quiet valley is drawn straight to the screen.
    const reeled = strength(grade) > 0.004 || (!still && (warp > 0.001 || !!guest)) ? reel(w, h) : null;
    if (reeled) gl.bindFramebuffer(gl.FRAMEBUFFER, reeled.edge);
    gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT); scene(1, h);
    common(water); gl.uniform2f(water.at("uSize"), w, h); gl.uniform1i(water.at("uMirror"), 1); gl.uniform1f(water.at("uHasMirror"), mirrored ? 1 : 0);
    gl.bindVertexArray(bare); gl.drawArrays(gl.TRIANGLES, 0, 6);
    halos(1, h);
    if (!still) {
      common(spark); gl.uniform1f(spark.at("uHeight"), h); gl.bindVertexArray(bare);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.drawArrays(gl.POINTS, 0, now.night > 0.5 ? SPARKS : 110);
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    guest?.light(common, h);
    if (reeled) develop(reeled, w, h, aspect, r, u, f);
    past.eye = [...eye]; past.r = r; past.u = u; past.f = f;
    if (!seen) { seen = true; onReady(); }
  }
  function reel(w: number, h: number) {
    if (blind) return null;
    if (film && film.w === w && film.h === h) return film;
    film?.drop();
    const edge = gl.createFramebuffer()!, flat = gl.createFramebuffer()!, pic = gl.createTexture()!, colour = gl.createRenderbuffer()!, depth = gl.createRenderbuffer()!, soft = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number);
    gl.bindFramebuffer(gl.FRAMEBUFFER, edge);
    gl.bindRenderbuffer(gl.RENDERBUFFER, colour); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, soft, gl.RGBA8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, soft, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    let fine = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, pic); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, flat); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pic, 0);
    fine &&= gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const drop = () => { gl.deleteFramebuffer(edge); gl.deleteFramebuffer(flat); gl.deleteTexture(pic); gl.deleteRenderbuffer(colour); gl.deleteRenderbuffer(depth); };
    if (!fine) { drop(); film = null; blind = true; return null; } // then it goes on without a lens
    return (film = { edge, flat, pic, w, h, drop });
  }
  /** Lays the picture flat and looks at it through the lens. */
  function develop(p: NonNullable<typeof film>, w: number, h: number, aspect: number, r: V3, u: V3, f: V3) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, p.edge); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, p.flat);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const g = guest?.glass, on = place === "casino" ? flight : 0, free = !still && (g?.free ?? true), k = free && g ? on : 0, id = glass.at;
    /** Where a point of the world stands on the screen, or null behind the camera. */
    const seenAt = (q: V3): { x: number; y: number; d: number } | null => { const v = sub(q, eye), d = dot(v, f); return d < 0.2 ? null : { x: dot(v, r) / d / tanY, y: dot(v, u) / d / tanY, d }; };
    gl.useProgram(glass.id); gl.disable(gl.DEPTH_TEST); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, p.pic); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(id("uPic"), 3); gl.uniform2f(id("uSize"), w, h); gl.uniform1f(id("uTan"), tanY);
    // from this camera to the last one
    const a = [r, u, [-f[0], -f[1], -f[2]] as V3], b = [past.r, past.u, [-past.f[0], -past.f[1], -past.f[2]] as V3], far = Math.max(1, Math.hypot(...sub(look, eye))), gone = sub(eye, past.eye), cut = Math.hypot(...gone) > 6;
    gl.uniformMatrix3fv(id("uTurn"), false, a.flatMap((x) => b.map((y) => dot(x, y)))); gl.uniform3f(id("uMove"), dot(gone, b[0]!) / far, dot(gone, b[1]!) / far, dot(gone, b[2]!) / far);
    gl.uniform1f(id("uBlur"), free && !cut ? 1 / 85 / Math.max(frameTime, 1 / 240) : 0);
    const mid = (k && g && seenAt(g.at)) || { x: 0, y: 0 }, inside = (x: number, m: number) => Math.min(m, Math.max(-m, x));
    gl.uniform2f(id("uMid"), inside(mid.x, aspect), inside(mid.y, 1)); gl.uniform1f(id("uRoll"), (g?.roll ?? 0) * k); gl.uniform1f(id("uPinch"), (g?.pinch ?? 0) * k); gl.uniform1f(id("uSwirl"), (g?.swirl ?? 0) * k);
    gl.uniform1f(id("uRush"), (g?.rush ?? 0) * k + (free ? warp * 0.55 : 0)); gl.uniform1f(id("uSplit"), (g?.split ?? 0) * k + (free ? warp * 0.7 : 0));
    const waves = new Float32Array(8), blast = free && boom.power ? seenAt(boom.at) : null, s = g?.ripple && k ? seenAt(g.ripple.at) : null;
    if (blast) waves.set([blast.x, blast.y, (boom.t * 34 + boom.t * boom.t * 12) / blast.d / tanY * 0.55, 0.2 * boom.power * Math.max(0, 1 - boom.t / 1.5) ** 1.5]);
    if (s) waves.set([s.x, s.y, g!.ripple!.r / s.d / tanY, g!.ripple!.power * 0.1 * Math.min(1, 9 / s.d)], 4);
    gl.uniform4fv(id("uWave"), waves); const own = g?.keep ? seenAt(g.keep.at) : null; gl.uniform3f(id("uKeep"), own?.x ?? 0, own?.y ?? 0, own ? g!.keep!.r / own.d / tanY : 0);
    gl.uniform4f(id("uLook"), grade.exp, grade.sat, grade.con, grade.vig); gl.uniform3fv(id("uLow"), grade.lo); gl.uniform3fv(id("uHigh"), grade.hi);
    gl.bindVertexArray(bare); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
  }
  function resize() {
    width = Math.max(1, canvas.clientWidth); height = Math.max(1, canvas.clientHeight);
    const s = Math.min(quality * Math.min(devicePixelRatio || 1, 1.25), 1920 / Math.max(width, height));
    const w = Math.max(1, Math.round(width * s)), h = Math.max(1, Math.round(height * s));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    draw();
  }
  function jump() {
    const m = mode(), p = spot(place);
    Object.assign(now, { night: m.night, dusk: m.dusk, aurora: m.aurora, milky: m.milky, size: m.size }); now.moon = [...m.moon];
    for (let i = 0; i < 3; i++) { own[i] = ownTo[i]!; own2[i] = own2To[i]!; }
    from = { eye: [...p.eye], look: [...p.look] }; flight = 1; settleCamera();
  }
  function tick(at: number) {
    frame = 0;
    // Without motion the world holds still, but a game goes on; only the flights are left out.
    if (still && !guest) { jump(); draw(); return; }
    if (still) flight = 1;
    frame = requestAnimationFrame(tick);
    const gap = at - last, lively = flight < 1 || at < busy || !!guest;
    if (gap < (lively ? 7 : 24)) return;
    last = at;
    // A machine that can't keep up gets fewer pixels, then no reflection.
    if (gap < 250) slow = slow * 0.97 + (gap > (lively ? 30 : 52) ? 0.03 : 0);
    if (slow > 0.7 && quality > 0.35) { quality *= 0.72; slow = 0; resize(); }
    step(Math.min(gap / 1000, 0.1)); draw();
  }
  function run() {
    cancelAnimationFrame(frame); frame = 0;
    if (document.hidden || resting || gl.isContextLost()) return;
    last = performance.now(); frame = requestAnimationFrame(tick);
  }
  const wake = () => { busy = performance.now() + 1600; if (still) run(); };
  function theme() { dark = getComputedStyle(document.documentElement).colorScheme.includes("dark"); wake(); }

  const onPointer = (e: PointerEvent) => { if (e.pointerType === "touch") return; toX = (e.clientX / innerWidth) * 2 - 1; toY = (e.clientY / innerHeight) * 2 - 1; };
  // A touch of the open sky lets a star fall.
  const onDown = (e: PointerEvent) => { if (!still && !resting && !guest && !(e.target as Element | null)?.closest?.("[data-sheet], [role=dialog]")) shoot(); };
  const onLost = (e: Event) => { e.preventDefault(); ok = false; cancelAnimationFrame(frame); };
  const onBack = () => { if (build()) { resize(); run(); } };
  const device = matchMedia("(prefers-color-scheme: dark)"), themes = new MutationObserver(theme), sizes = new ResizeObserver(resize);
  addEventListener("pointermove", onPointer, { passive: true }); addEventListener("pointerdown", onDown, { passive: true });
  document.addEventListener("visibilitychange", run); canvas.addEventListener("webglcontextlost", onLost); canvas.addEventListener("webglcontextrestored", onBack);
  device.addEventListener("change", theme); themes.observe(document.documentElement, { attributeFilter: ["data-theme"] }); sizes.observe(canvas);
  theme(); jump(); resize(); run();

  return {
    host(g) { if (g && g !== guest && ok && !gl.isContextLost()) g.build(gl, program); guest = g; if (g) void raise(); run(); wake(); },
    hurry() { if (flight < 1) length = Math.max(0.9, length * 0.3); },
    visit(p, s) {
      wish = s;
      if (p !== place) {
        from = { eye: [...eye], look: [...look] }; place = p; flight = 0;
        const way = Math.hypot(...sub(spot(p).eye, eye));
        length = p === "casino" || way > 70 ? 4.2 : Math.min(3.4, 1.5 + way / 34);
        if (p === "casino") void raise();
      }
      wake();
    },
    tint(a, b) { ownTo.splice(0, 3, ...linear(a)); own2To.splice(0, 3, ...linear(b)); wake(); },
    /** Nobody can see it: nothing is drawn until it is woken. */
    rest(on) { if (on !== resting) { resting = on; run(); } },
    meteor(n = 1) { if (!still && !resting && now.night > 0.5) for (let i = 0; i < n; i++) setTimeout(shoot, i * 130); },
    boom(at, power) { if (power < boom.power * Math.max(0, 1 - boom.t / LASTS)) return; Object.assign(boom, { at: [...at], t: 0, power: still ? power * 0.2 : power }); wake(); },
    still(on) { still = on; run(); },
    stop() {
      clearTimeout(later); cancelAnimationFrame(frame); sizes.disconnect(); themes.disconnect(); device.removeEventListener("change", theme);
      removeEventListener("pointermove", onPointer); removeEventListener("pointerdown", onDown);
      document.removeEventListener("visibilitychange", run); canvas.removeEventListener("webglcontextlost", onLost); canvas.removeEventListener("webglcontextrestored", onBack);
    },
  };
}
