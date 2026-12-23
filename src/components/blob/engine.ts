import { AURAS, type AuraForm, type AuraKey } from "@/lib/auras";
import { FRAGMENT, SATELLITES, VERTEX } from "./shader";
import type { Station } from "./stage";

export type Look = { aura: AuraKey; form: AuraForm };
export type Engine = {
  go: (s: Station, look: Look) => void;
  pulse: (strength: number) => void;
  ripple: (on: boolean) => void;
  dark: (on: boolean) => void;
  still: (on: boolean) => void;
  /** Plays the arrival from an empty page. `bloom` runs when light fills the viewport. */
  enter: (bloom: () => void) => void;
  skip: () => void;
  stop: () => void;
};

// Fixed-size buffers with known indices: spares the hot loop a hundred undefined checks.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Known<T> = T & Record<number, any>;
const floats = (n: number): Known<Float64Array> => new Float64Array(n);

// Every animated number is a spring. x: now, v: speed, t: where it is going.
const X = 0, Y = 1, SIZE = 2, STRETCH = 3, LIGHT = 4, COLOR = 5, DARK = 14, PULSE = 15, RIPPLE = 16, CX = 17, CY = 18, WARP = 19, PACE = 20,
  BREATH = 21, ORBIT = 22, PRESENCE = 23, NEAR = 24, COUNT = 25;
const STIFF: Known<Float64Array> = floats(COUNT).fill(3.4);
STIFF[X] = STIFF[Y] = 3.3; STIFF[SIZE] = 3.8; STIFF[STRETCH] = 4.4; STIFF[PULSE] = 7; STIFF[CX] = STIFF[CY] = 5; STIFF[PRESENCE] = 1.6;
const FORM: Record<AuraForm, { warp: number; pace: number; breath: number; orbit: number }> = {
  calm: { warp: 0.1, pace: 0.7, breath: 0.018, orbit: 0.86 },
  drift: { warp: 0.17, pace: 1.25, breath: 0.025, orbit: 1.12 },
  pulse: { warp: 0.12, pace: 0.95, breath: 0.075, orbit: 0.94 },
};
type Orbit = { angle: number; turn: number; reach: number; size: number; lag: number };
const ORBITS: Orbit[] = Array.from({ length: SATELLITES }, (_, i) => ({
  angle: i * 2.4, turn: (i % 2 ? -1 : 1) * (0.19 + i * 0.035), reach: 0.33 + i * 0.045, size: 0.46 - i * 0.06, lag: 3.1 - i * 0.28,
}));
const UNIFORMS = ["uRes", "uPos", "uLean", "uInv", "uSat", "uCore", "uMid", "uEdge", "uAmbient", "uTime", "uWarp", "uUnit", "uLight", "uPulse",
  "uRipple", "uRippleTime", "uDark", "uPresence"] as const;
const GATHER = 1.15, BLOOM = 1.7;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** `hex` as light: on paper the white is taken out of it, so thin light stays saturated instead of turning milky. */
function light(hex: string, dark: boolean, out: Float64Array, at: number) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const white = Math.min(r, g, b) * (dark ? 0.85 : 1);
  out[at] = (r - white) / (1 - white); out[at + 1] = (g - white) / (1 - white); out[at + 2] = (b - white) / (1 - white);
}

export function createEngine(canvas: HTMLCanvasElement): Engine | null {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl) return null;

  let program: WebGLProgram | null = null, buffer: WebGLBuffer | null = null;
  const at = {} as Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
  function build() {
    program = gl!.createProgram();
    for (const [type, source] of [[gl!.VERTEX_SHADER, VERTEX], [gl!.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl!.createShader(type);
      if (!shader || !program) return false;
      gl!.shaderSource(shader, source);
      gl!.compileShader(shader);
      gl!.attachShader(program, shader);
      gl!.deleteShader(shader);
    }
    gl!.linkProgram(program!);
    if (!gl!.getProgramParameter(program!, gl!.LINK_STATUS)) return false;
    gl!.useProgram(program);
    buffer = gl!.createBuffer();
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer);
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl!.STATIC_DRAW);
    const a = gl!.getAttribLocation(program!, "a");
    gl!.enableVertexAttribArray(a);
    gl!.vertexAttribPointer(a, 2, gl!.FLOAT, false, 0, 0);
    for (const name of UNIFORMS)
      at[name] = gl!.getUniformLocation(program!, name);
    return true;
  }
  if (!gl.isContextLost() && !build()) return null;

  const x = floats(COUNT), v = floats(COUNT), t = floats(COUNT);
  const sat: Known<Float32Array> = new Float32Array(SATELLITES * 4), satV = floats(SATELLITES * 2), inverse = new Float32Array(4);
  let station: Station | null = null, look: Look = { aura: "violet", form: "calm" };
  let still = false, frame = 0, last = 0, active = 0, fps = 60, slow = 0, quality = 0.8;
  let time = Math.random() * 60, rippleTime = 0, entering = -1, bloomed: (() => void) | null = null;
  let width = 1, height = 1;
  t[PRESENCE] = 1;

  function aim() {
    if (!station) return;
    const min = Math.min(width, height), form = FORM[look.form], aura = AURAS[look.aura];
    t[X] = (station.x - 0.5) * width / min;
    t[Y] = (0.5 - station.y) * height / min;
    t[SIZE] = Math.log(Math.max(station.size, 0.01));
    t[STRETCH] = Math.log(station.stretch ?? 1);
    t[LIGHT] = station.intensity ?? 1;
    t[WARP] = form.warp; t[PACE] = form.pace; t[BREATH] = form.breath; t[ORBIT] = form.orbit;
    light(aura.core, t[DARK] === 1, t, COLOR); light(aura.mid, t[DARK] === 1, t, COLOR + 3); light(aura.edge, t[DARK] === 1, t, COLOR + 6);
  }
  function arrive() {
    x.set(t); v.fill(0);
    placeSatellites(0, true);
  }

  function placeSatellites(dt: number, now: boolean) {
    const r = Math.exp(x[SIZE]) / 2, wide = r * Math.exp(x[STRETCH] / 2), tall = r / Math.exp(x[STRETCH] / 2);
    for (let i = 0; i < SATELLITES; i++) {
      const o = ORBITS[i]!, angle = o.angle + time * o.turn;
      let far = (0.82 + 0.5 * Math.sin(time * o.reach + i * 1.9)) * x[ORBIT], size = o.size * (1 + 0.15 * Math.sin(time * 0.5 + i));
      let tx = x[X] + Math.cos(angle) * far * wide, ty = x[Y] + Math.sin(angle) * far * tall, tr = Math.sqrt(wide * tall) * size;
      if (entering >= 0 && entering < GATHER) {
        // Motes of light fall inwards on a spiral and are swallowed one after another.
        const fall = smooth(0.12 + i * 0.05, GATHER - 0.12 + i * 0.025, entering), turn = o.angle * 1.7 + fall * 3.2;
        far = (0.62 - i * 0.05) * (1 - fall * fall);
        tx = Math.cos(turn) * far; ty = Math.sin(turn) * far; tr = 0.0001 + (0.006 + 0.014 * fall) * smooth(0.26, 0.62, entering);
        now = true;
      }
      const j = i * 2, k = i * 4;
      if (now) { sat[k] = tx; sat[k + 1] = ty; satV[j] = satV[j + 1] = 0; }
      else {
        satV[j] += ((tx - sat[k]) * o.lag * o.lag - satV[j] * 1.6 * o.lag) * dt; sat[k] += satV[j] * dt;
        satV[j + 1] += ((ty - sat[k + 1]) * o.lag * o.lag - satV[j + 1] * 1.6 * o.lag) * dt; sat[k + 1] += satV[j + 1] * dt;
      }
      // In front of the body, then behind it: every drop circles through the depth of the page.
      sat[k + 2] = entering >= 0 && entering < GATHER ? 0 : Math.sin(angle * 1.3 + i * 1.7) * Math.sqrt(wide * tall) * 0.95;
      sat[k + 3] = Math.max(tr * 0.8, 0.0001);
    }
  }

  function step(dt: number) {
    for (let i = 0; i < COUNT; i++) {
      const w = STIFF[i], damping = i === PULSE ? 0.42 : i === SIZE || i === STRETCH ? 0.86 : 1;
      v[i] += ((t[i] - x[i]) * w * w - 2 * damping * w * v[i]) * dt;
      x[i] += v[i] * dt;
    }
    time += dt * x[PACE];
    rippleTime = (rippleTime + dt * 5.2) % (Math.PI * 2);
    if (entering >= 0) {
      entering += dt;
      const min = Math.min(width, height), flood = Math.hypot(width, height) / min * 2.9;
      const birth = smooth(0, 0.28, entering), gather = smooth(0.35, GATHER, entering), bloom = Math.max(0, entering - GATHER) / (BLOOM - GATHER);
      x[X] = x[Y] = v[X] = v[Y] = 0;
      x[STRETCH] = v[STRETCH] = 0;
      x[LIGHT] = birth; v[LIGHT] = 0;
      x[PRESENCE] = v[PRESENCE] = 0;
      // Drawing breath just before it opens makes the bloom feel larger.
      const seed = 0.012 + 0.15 * gather * gather - 0.045 * smooth(GATHER - 0.22, GATHER, entering);
      x[SIZE] = Math.log(seed) + (Math.log(flood) - Math.log(seed)) * bloom * bloom * (3 - 2 * bloom);
      v[SIZE] = 0;
      if (entering >= BLOOM) land();
    }
    placeSatellites(dt, false);
  }
  function land() {
    if (entering < 0) return;
    entering = -1;
    v[PULSE] = 5;
    const done = bloomed;
    bloomed = null;
    done?.();
  }

  function draw() {
    if (!station || !program || gl!.isContextLost()) return;
    const min = Math.min(width, height);
    const beat = look.form === "pulse" ? Math.pow(0.5 + 0.5 * Math.sin(time * 1.96), 2) * 2 - 0.75 : Math.sin(time * 0.9);
    const r = Math.exp(x[SIZE]) / 2 * (1 + (entering < 0 && !still ? x[BREATH] * beat : 0) + 0.2 * x[PULSE]);
    const wide = r * Math.exp(x[STRETCH] / 2), tall = r / Math.exp(x[STRETCH] / 2);
    // Squash and stretch along the direction of travel.
    const speed = Math.hypot(v[X], v[Y]), pull = 0.55 * (1 - Math.exp(-speed * 0.16 / (r + 0.12)));
    const dx = speed > 1e-4 ? v[X] / speed : 1, dy = speed > 1e-4 ? v[Y] / speed : 0;
    const along = 1 / (1 + pull), across = Math.sqrt(1 + pull) - along;
    const base = Math.sqrt(1 + pull), bend = -across;
    inverse[0] = (base + bend * dx * dx) / wide; inverse[1] = bend * dx * dy / tall;
    inverse[2] = bend * dx * dy / wide; inverse[3] = (base + bend * dy * dy) / tall;

    const lx = x[CX] - x[X], ly = x[CY] - x[Y], distance = Math.hypot(lx, ly) + 1e-4;
    const near = entering < 0 ? x[NEAR] * Math.exp(-Math.pow(distance / (r * 1.6 + 0.35), 2)) : 0, reach = Math.min(1, distance / (r * 0.7));
    const px = x[X] + lx / distance * near * reach * 0.03, py = x[Y] + ly / distance * near * reach * 0.03;

    gl!.uniform2f(at.uRes, canvas.width, canvas.height);
    gl!.uniform2f(at.uPos, px, py);
    gl!.uniform2f(at.uLean, lx / distance * near * reach * 0.34, ly / distance * near * reach * 0.34);
    gl!.uniformMatrix2fv(at.uInv, false, inverse);
    gl!.uniform4fv(at.uSat, sat);
    gl!.uniform3f(at.uCore, x[COLOR], x[COLOR + 1], x[COLOR + 2]);
    gl!.uniform3f(at.uMid, x[COLOR + 3], x[COLOR + 4], x[COLOR + 5]);
    gl!.uniform3f(at.uEdge, x[COLOR + 6], x[COLOR + 7], x[COLOR + 8]);
    gl!.uniform4f(at.uAmbient, -x[X] * 0.7 + x[CX] * 0.22 + 0.25 * Math.cos(time * 0.11), -x[Y] * 0.7 + 0.3 + x[CY] * 0.22,
      width / min * -0.4 + x[CX] * 0.12, height / min * -0.42 + 0.12 * Math.sin(time * 0.13) + x[CY] * 0.12);
    gl!.uniform1f(at.uTime, time);
    gl!.uniform1f(at.uWarp, x[WARP] * (entering >= 0 ? 0.6 : 1));
    gl!.uniform1f(at.uUnit, 1 / Math.sqrt(wide * tall));
    gl!.uniform1f(at.uLight, Math.max(0, x[LIGHT]) * (1 + Math.max(0, x[PULSE]) * 0.25 * (1 - Math.min(1, x[LIGHT]))));
    gl!.uniform1f(at.uPulse, Math.max(0, x[PULSE]));
    gl!.uniform1f(at.uRipple, x[RIPPLE]);
    gl!.uniform1f(at.uRippleTime, rippleTime);
    gl!.uniform1f(at.uDark, x[DARK]);
    gl!.uniform1f(at.uPresence, x[PRESENCE]);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  function resize() {
    width = Math.max(1, canvas.clientWidth); height = Math.max(1, canvas.clientHeight);
    const scale = Math.min(quality, 1100 / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl!.viewport(0, 0, w, h); }
    aim();
    if (still) arrive();
    draw();
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const gap = now - last;
    if (gap < (fps === 60 ? 12.5 : 29)) return;
    last = now;
    const dt = Math.min(gap / 1000, 0.1);
    // A device that cannot keep up gets fewer pixels: a softer outline, the same solid.
    if (fps === 60 && gap < 200) slow = slow * 0.98 + (gap > 24 ? 0.02 : 0);
    if (slow > 0.8 && quality > 0.2) { quality = Math.max(0.2, quality * 0.7); slow = 0; resize(); }
    const steps = Math.ceil(dt / 0.012);
    for (let i = 0; i < steps; i++) step(dt / steps);
    let moving = entering >= 0 || t[RIPPLE] > 0;
    for (let i = 0; i < COUNT && !moving; i++) moving = Math.abs(t[i] - x[i]) > 0.004 || Math.abs(v[i]) > 0.01;
    if (moving) active = now;
    fps = now - active > 3000 ? 30 : 60;
    draw();
  }
  function run() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (still || document.hidden || !station || gl!.isContextLost()) return;
    last = active = performance.now();
    fps = 60;
    frame = requestAnimationFrame(tick);
  }
  function wake() { active = performance.now(); fps = 60; }
  let fade: Animation | undefined;
  /** One still picture, crossfaded from the previous one. */
  function pose() {
    fade?.cancel();
    fade = canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "forwards" });
    const out = fade;
    out.onfinish = () => { arrive(); draw(); fade = canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 }); out.cancel(); };
  }

  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === "touch" || still) return;
    const min = Math.min(width, height);
    const pointerX = (e.clientX - width / 2) / min, pointerY = (height / 2 - e.clientY) / min;
    if (t[NEAR] === 0 && x[NEAR] < 0.02) { x[CX] = pointerX; x[CY] = pointerY; }
    t[CX] = pointerX; t[CY] = pointerY; t[NEAR] = 1;
  };
  const onLeave = () => { t[NEAR] = 0; };
  const onVisible = () => run();
  const onLost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(frame); program = null; };
  const onRestored = () => { if (build()) { gl.viewport(0, 0, canvas.width, canvas.height); draw(); run(); } };
  addEventListener("pointermove", onPointer, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  document.addEventListener("visibilitychange", onVisible);
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  return {
    go(next, nextLook) {
      const first = !station;
      station = next; look = nextLook;
      aim();
      if (first) {
        // Appears where it belongs and brightens there, rather than flying in from nowhere.
        x.set(t); v.fill(0);
        if (!still) x[LIGHT] = x[PRESENCE] = 0;
        placeSatellites(0, true);
        draw();
        run();
      } else if (still) pose();
      else wake();
    },
    pulse(strength) { if (!still) { v[PULSE] = Math.min(v[PULSE] + 9 * strength, 11); wake(); } },
    ripple(on) { t[RIPPLE] = on && !still ? 1 : 0; wake(); },
    dark(on) {
      if ((t[DARK] === 1) === on) return;
      t[DARK] = on ? 1 : 0;
      aim();
      if (!station) x[DARK] = t[DARK];
      else if (still) pose();
      else wake();
    },
    still(on) {
      if (still === on) return;
      still = on;
      fade?.cancel();
      if (on) { land(); t[RIPPLE] = t[NEAR] = 0; if (station) { arrive(); draw(); } }
      run();
    },
    enter(bloom) { entering = 0; bloomed = bloom; x[LIGHT] = 0; run(); },
    skip: land,
    stop() {
      cancelAnimationFrame(frame);
      fade?.cancel();
      observer.disconnect();
      removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisible);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      // The context itself stays: React may mount this same canvas again.
      if (!gl.isContextLost()) { gl.deleteBuffer(buffer); gl.deleteProgram(program); }
    },
  };
}
