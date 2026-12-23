import { AURAS, type AuraForm, type AuraKey } from "@/lib/auras";
import { CELLS, DROPS, FRAGMENT, VERTEX } from "./shader";

export type Look = { aura: AuraKey; form: AuraForm };
export type Hold = {
  name: string;
  el: HTMLElement;
  /** Bows into a pill or a circle instead of keeping soft corners. */
  round: boolean;
  /** The chamber this one divides from and stays tied to. */
  from?: string;
};
export type Engine = {
  hold: (h: Hold) => () => void;
  look: (l: Look) => void;
  pulse: (strength: number, x?: number, y?: number) => void;
  ripple: (on: boolean) => void;
  still: (on: boolean) => void;
  /** true: the body fills the whole page. `now` skips the way there. */
  flood: (on: boolean, now?: boolean) => void;
  stop: () => void;
};

// Fixed-size buffers with known indices: spares the hot loop a hundred undefined checks.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Known<T> = T & Record<number, any>;
const floats = (n: number): Known<Float64Array> => new Float64Array(n);

const FORM: Record<AuraForm, { warp: number; pace: number; breath: number }> = {
  calm: { warp: 0.15, pace: 0.62, breath: 0.03 },
  drift: { warp: 0.24, pace: 1.15, breath: 0.04 },
  pulse: { warp: 0.17, pace: 0.85, breath: 0.12 },
};
const UNIFORMS = ["uRes", "uTouch", "uPx", "uTime", "uWarp", "uRim", "uFlood", "uSwell", "uNear", "uDark", "uRipple", "uCell", "uNeck", "uShape", "uDrop", "uWave",
  "uCore", "uMid", "uEdge", "uDeep"] as const;

/** One chamber. Its four sides are springs of their own: the one that leads runs ahead, the others are dragged along. */
type Chamber = { name: string; hold: Hold | null; x: Known<Float64Array>; v: Known<Float64Array>; t: Known<Float64Array>; r: number; neck: number; tie: Known<Float64Array>; full: number };

const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] as const; };
/** What lies deep inside the body. Dark enough for white text in every aura. */
export function deep(aura: AuraKey, dark: boolean): [number, number, number] {
  const [r, g, b] = rgb(AURAS[aura].core), k = dark ? 0.24 : 0.58, lift = aura === "eclipse" ? (dark ? 0.03 : 0.09) : dark ? 0.015 : 0;
  return [r * k + lift, g * k, b * k + lift * 1.6];
}

export function createEngine(canvas: HTMLCanvasElement, root: HTMLElement): Engine | null {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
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
    if (!gl!.getProgramParameter(program!, gl!.LINK_STATUS)) { console.warn("Blob:", gl!.getProgramInfoLog(program!)); return false; }
    gl!.useProgram(program);
    buffer = gl!.createBuffer();
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer);
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl!.STATIC_DRAW);
    const a = gl!.getAttribLocation(program!, "a");
    gl!.enableVertexAttribArray(a);
    gl!.vertexAttribPointer(a, 2, gl!.FLOAT, false, 0, 0);
    for (const name of UNIFORMS) at[name] = gl!.getUniformLocation(program!, name);
    return true;
  }
  if (!gl.isContextLost() && !build()) return null;

  const chambers: Chamber[] = [];
  const cell = new Float32Array(CELLS * 4), necks = new Float32Array(CELLS * 4), shape = new Float32Array(CELLS * 4), drops = new Float32Array(DROPS * 4);
  const color = floats(12), aimed = floats(12);
  let width = 1, height = 1, rim = 40, quality = 1, still = false, frame = 0, last = 0, active = 0, fps = 60, slow = 0;
  let time = Math.random() * 60, dark = false, look: Look = { aura: "violet", form: "calm" };
  let flood = 1, floodV = 0, floodT = 1, swell = 0, swellV = 0, ripple = 0, rippleT = 0, near = 0, nearT = 0, touchX = 0, touchY = 0, toX = 0, toY = 0;
  const wave = { x: 0, y: 0, r: 0, s: 0 };
  let born = false;

  function paint(now: boolean) {
    const a = AURAS[look.aura], inner = deep(look.aura, dark);
    // Outside, thin light needs its white taken out or it turns milky.
    const mid = rgb(a.mid), all = [...rgb(look.aura === "eclipse" ? a.mid : a.core), ...mid, ...rgb(a.edge), ...inner];
    all.forEach((n, i) => { aimed[i] = n; if (now) color[i] = n; });
    root.style.setProperty("--body", `rgb(${inner.map((n) => Math.round(n * 255)).join(" ")})`);
  }

  const parentOf = (c: Chamber) => chambers.find((p) => p !== c && p.name === c.hold?.from && p.hold) ?? chambers.find((p) => p !== c && p.hold);
  /** Where a chamber is tied to another: at the row that is open, if there is one. */
  function anchor(p: Chamber) {
    const row = p.hold?.el.querySelector<HTMLElement>("[data-tether]"), box = p.hold?.el.getBoundingClientRect();
    if (!row || !box) return null;
    const r = row.getBoundingClientRect(), y = r.top + r.height / 2;
    return Math.min(box.bottom - rim * 2, Math.max(box.top + rim * 2, y));
  }
  let scrolled = scrollY;
  function measure() {
    // Scrolling carries the body along at once; only real changes of shape are allowed to lag.
    const by = scrolled - scrollY;
    scrolled = scrollY;
    if (by) for (const c of chambers) { c.x[1] += by; c.x[3] += by; c.tie[1] += by; c.tie[3] += by; }
    for (let i = chambers.length - 1; i >= 0; i--) {
      const c = chambers[i]!;
      if (c.hold) {
        const b = c.hold.el.getBoundingClientRect(), w = Math.max(b.width, 2), h = Math.max(b.height, 2);
        // The wall stands mostly around the content, not on it.
        const wall = rim * 0.42;
        c.t[0] = b.left - wall; c.t[1] = b.top - wall; c.t[2] = b.left + w + wall; c.t[3] = b.top + h + wall;
        c.full = c.hold.round ? 1 : 0;
      } else {
        const p = parentOf(c);
        const cx = p ? Math.min(p.t[2] - rim, Math.max(p.t[0] + rim, (c.x[0] + c.x[2]) / 2)) : (c.x[0] + c.x[2]) / 2;
        const cy = p ? Math.min(p.t[3] - rim, Math.max(p.t[1] + rim, (c.x[1] + c.x[3]) / 2)) : (c.x[1] + c.x[3]) / 2;
        c.t[0] = cx - 1; c.t[2] = cx + 1; c.t[1] = cy - 1; c.t[3] = cy + 1;
        if (still || Math.max(c.x[2] - c.x[0], c.x[3] - c.x[1]) < 8) chambers.splice(i, 1);
      }
    }
  }
  const roundness = (c: Chamber) => (c.full ? Math.min(c.x[2] - c.x[0], c.x[3] - c.x[1]) / 2 : rim * 1.7);
  function settle() {
    for (const c of chambers) { c.x.set(c.t); c.v.fill(0); c.r = roundness(c); tie(c, 1); }
    flood = floodT; floodV = swell = swellV = wave.s = 0; ripple = near = 0; color.set(aimed);
  }
  /** The neck runs from the open row (or the nearest point) of the parent into this chamber. */
  function tie(c: Chamber, ease: number) {
    const p = c.hold?.from ? chambers.find((q) => q.name === c.hold!.from && q.hold) : undefined;
    const w = c.x[2] - c.x[0], h = c.x[3] - c.x[1];
    if (!p) { c.neck += (0 - c.neck) * ease; return; }
    const cx = (c.x[0] + c.x[2]) / 2, cy = (c.x[1] + c.x[3]) / 2;
    const clamp = (n: number, a: number, b: number) => (a > b ? (a + b) / 2 : Math.min(b, Math.max(a, n)));
    const ax = clamp(cx, p.x[0] + rim, p.x[2] - rim), ay = anchor(p) ?? clamp(cy, p.x[1] + rim * 1.6, p.x[3] - rim * 1.6);
    const inset = c.full ? Math.min(w, h) * 0.3 : rim;
    const to = [ax, ay, clamp(ax, c.x[0] + inset, c.x[2] - inset), clamp(ay, c.x[1] + inset * (c.full ? 1 : 1.6), c.x[3] - inset * (c.full ? 1 : 1.6))];
    const first = c.neck < 0.5;
    for (let i = 0; i < 4; i++) c.tie[i] = first ? to[i]! : c.tie[i] + (to[i]! - c.tie[i]) * ease;
    // pulled too far, the thread thins and pinches off
    const far = Math.hypot(Math.max(0, c.x[0] - p.x[2], p.x[0] - c.x[2]), Math.max(0, c.x[1] - p.x[3], p.x[1] - c.x[3])), hold = clamp((260 - far) / 120, 0, 1);
    c.neck += (Math.min(rim * 1.12, Math.min(w, h) * 0.35) * hold - c.neck) * (hold ? ease : 1 - (1 - ease) ** 4); // a stretched neck snaps, it doesn't linger
  }

  function step(dt: number) {
    for (const c of chambers) {
      for (let i = 0; i < 4; i++) {
        const gap = c.t[i] - c.x[i], outward = i < 2 ? gap < 0 : gap > 0;
        const w = outward ? 13 : 7.5;
        c.v[i] += (gap * w * w - 2 * 0.74 * w * c.v[i]) * dt;
        c.x[i] += c.v[i] * dt;
      }
      c.r += (roundness(c) - c.r) * (1 - Math.exp(-dt * 7));
      tie(c, 1 - Math.exp(-dt * 8));
    }
    const pace = FORM[look.form].pace;
    time += dt * pace * (1 + ripple * 0.6);
    const fw = floodT ? 3.6 : 3.1;
    floodV += ((floodT - flood) * fw * fw - 2 * fw * floodV) * dt; flood += floodV * dt;
    swellV += (-swell * 150 - swellV * 9) * dt; swell += swellV * dt;
    const soft = 1 - Math.exp(-dt * 7);
    ripple += (rippleT - ripple) * soft; near += (nearT - near) * soft * 0.6;
    touchX += (toX - touchX) * soft; touchY += (toY - touchY) * soft;
    for (let i = 0; i < 12; i++) color[i] += (aimed[i] - color[i]) * (1 - Math.exp(-dt * 3.2));
    if (wave.s > 0.004) { wave.r += dt * 880; wave.s *= Math.exp(-dt * 1.9); } else wave.s = 0;
  }

  /** Drops wander along the skin, sink into it and come loose again. */
  function spill() {
    const live = chambers.filter((c) => c.hold && c.x[2] - c.x[0] > rim * 2);
    for (let i = 0; i < DROPS; i++) {
      const c = live[i % Math.max(1, live.length)], k = i * 4;
      if (!c) { drops[k + 2] = -1000; continue; }
      const w = c.x[2] - c.x[0], h = c.x[3] - c.x[1], a = i * 2.4 + time * (i % 2 ? -0.045 : 0.05) * (1 + i * 0.12);
      const ux = Math.cos(a), uy = Math.sin(a), size = rim * (0.24 + 0.1 * ((i * 7) % 4)) * (1 + 0.12 * Math.sin(time * 0.8 + i));
      const out = rim * (0.12 + 0.62 * Math.sin(time * 0.31 + i * 1.9));
      const r = c.full ? Math.min(w, h) / 2 : 0;
      let px, py;
      if (c.full) { px = ux * (w / 2 - r + r + out); py = uy * (h / 2 - r + r + out); }
      else { const m = Math.max(Math.abs(ux) / (w / 2), Math.abs(uy) / (h / 2)); px = ux / m; py = uy / m; const l = Math.hypot(px, py); px += px / l * out; py += py / l * out; }
      drops[k] = (c.x[0] + c.x[2]) / 2 + px; drops[k + 1] = (c.x[1] + c.x[3]) / 2 + py; drops[k + 2] = size;
    }
  }

  function draw() {
    if (!program || gl!.isContextLost()) return;
    cell.fill(0); necks.fill(0); shape.fill(0);
    chambers.slice(0, CELLS).forEach((c, i) => {
      const w = Math.max(c.x[2] - c.x[0], 1) / 2, h = Math.max(c.x[3] - c.x[1], 1) / 2, k = i * 4;
      cell[k] = c.x[0] + w; cell[k + 1] = c.x[1] + h; cell[k + 2] = w; cell[k + 3] = h;
      necks.set(c.tie, k);
      shape[k] = Math.min(c.r, w, h); shape[k + 1] = 1; shape[k + 2] = c.neck;
    });
    spill();
    const form = FORM[look.form], breath = still ? 0 : form.breath * rim * Math.sin(time * 1.5);
    gl!.uniform2f(at.uRes, canvas.width, canvas.height);
    gl!.uniform1f(at.uPx, width / canvas.width);
    gl!.uniform2f(at.uTouch, touchX, touchY);
    gl!.uniform1f(at.uTime, time);
    gl!.uniform1f(at.uWarp, form.warp * rim);
    gl!.uniform1f(at.uRim, rim);
    // With nothing to hold, the body is everywhere: words are never left outside it.
    gl!.uniform1f(at.uFlood, chambers.length ? Math.max(0, flood) ** 2 * Math.hypot(width, height) : 1e5);
    gl!.uniform1f(at.uSwell, swell * rim + breath);
    gl!.uniform1f(at.uNear, near);
    gl!.uniform1f(at.uDark, dark ? 1 : 0);
    gl!.uniform1f(at.uRipple, ripple);
    gl!.uniform4fv(at.uCell, cell); gl!.uniform4fv(at.uNeck, necks); gl!.uniform4fv(at.uShape, shape); gl!.uniform4fv(at.uDrop, drops);
    gl!.uniform4f(at.uWave, wave.x, wave.y, wave.r, wave.s);
    for (const [i, name] of (["uCore", "uMid", "uEdge", "uDeep"] as const).entries()) gl!.uniform3f(at[name], color[i * 3], color[i * 3 + 1], color[i * 3 + 2]);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  function resize() {
    width = Math.max(1, canvas.clientWidth); height = Math.max(1, canvas.clientHeight);
    rim = Math.min(42, Math.max(18, Math.min(width, height) * 0.047));
    const scale = Math.min(quality * Math.min(devicePixelRatio || 1, 1.5), 1800 / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl!.viewport(0, 0, w, h); }
    draw();
  }

  let shown = "";
  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const gap = now - last;
    if (still) {
      if (gap < 90) return;
      last = now;
      measure();
      const key = chambers.map((c) => c.t.join() + c.full).join("|") + [look.aura, look.form, dark, floodT, width, height].join();
      if (key !== shown) { shown = key; settle(); draw(); }
      return;
    }
    if (gap < (fps === 60 ? 7 : 29)) return;
    last = now;
    const dt = Math.min(gap / 1000, 0.1);
    // A device that cannot keep up gets fewer pixels: a softer outline, the same body.
    if (fps === 60 && gap < 200) slow = slow * 0.98 + (gap > 24 ? 0.02 : 0);
    if (slow > 0.8 && quality > 0.3) { quality = Math.max(0.3, quality * 0.7); slow = 0; resize(); }
    measure();
    if (!born && chambers.length) { born = true; for (const c of chambers) { c.x.set(c.t); c.r = roundness(c); } }
    const steps = Math.ceil(dt / 0.008);
    for (let i = 0; i < steps; i++) step(dt / steps);
    let moving = rippleT > 0 || nearT > 0 && Math.abs(toX - touchX) + Math.abs(toY - touchY) > 1 || wave.s > 0 || Math.abs(floodT - flood) > 0.003 || Math.abs(swellV) > 0.02;
    for (const c of chambers) for (let i = 0; i < 4 && !moving; i++) moving = Math.abs(c.t[i] - c.x[i]) > 0.4 || Math.abs(c.v[i]) > 1;
    if (moving) active = now;
    fps = now - active > 2500 ? 30 : 60;
    draw();
  }
  function run() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (document.hidden || gl!.isContextLost()) return;
    last = active = performance.now();
    fps = 60;
    frame = requestAnimationFrame(tick);
  }
  function wake() { active = performance.now(); fps = 60; }
  function theme() {
    const next = getComputedStyle(document.documentElement).colorScheme.includes("dark");
    dark = next;
    paint(still || !born);
    wake();
  }

  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === "touch" || still) return;
    if (near < 0.02) { touchX = e.clientX; touchY = e.clientY; }
    toX = e.clientX; toY = e.clientY; nearT = 1;
  };
  const onDown = (e: PointerEvent) => { if (!still) { wave.x = e.clientX; wave.y = e.clientY; wave.r = 0; wave.s = 0.4; wake(); } };
  const onLeave = () => { nearT = 0; };
  const onLost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(frame); program = null; };
  const onRestored = () => { if (build()) { gl.viewport(0, 0, canvas.width, canvas.height); draw(); run(); } };
  addEventListener("pointermove", onPointer, { passive: true });
  addEventListener("pointerdown", onDown, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  document.addEventListener("visibilitychange", run);
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  const device = matchMedia("(prefers-color-scheme: dark)"), themes = new MutationObserver(theme);
  themes.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  device.addEventListener("change", theme);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  theme();
  resize();
  run();

  return {
    hold(h) {
      let c = chambers.find((q) => q.name === h.name);
      if (c) c.hold = h; // the same chamber takes another shape
      else {
        c = { name: h.name, hold: h, x: floats(4), v: floats(4), t: floats(4), r: rim, neck: 0, tie: floats(4), full: h.round ? 1 : 0 };
        chambers.push(c);
        const b = h.el.getBoundingClientRect(), p = parentOf(c);
        if (born && p && !still) {
          // Divides from the parent at the point it will stay tied to.
          const y = anchor(p) ?? Math.min(p.x[3] - rim, Math.max(p.x[1] + rim, b.top + b.height / 2)), x = Math.min(p.x[2] - rim, Math.max(p.x[0] + rim, b.left + b.width / 2));
          c.x.set([x - rim / 2, y - rim / 2, x + rim / 2, y + rim / 2]);
        } else c.x.set([b.left, b.top, b.right, b.bottom]);
        c.t.set(c.x);
      }
      wake();
      const mine = c;
      return () => { if (mine.hold === h) mine.hold = null; wake(); };
    },
    look(l) { look = l; paint(still || !born); wake(); },
    pulse(strength, x, y) {
      if (still) return;
      swellV += 3.2 * strength;
      const main = chambers.find((c) => c.name === "main") ?? chambers[0];
      wave.x = x ?? (main ? (main.x[0] + main.x[2]) / 2 : width / 2); wave.y = y ?? (main ? main.x[3] : height); wave.r = 0; wave.s = Math.min(1, 0.35 + strength * 0.65);
      wake();
    },
    ripple(on) { rippleT = on && !still ? 1 : 0; wake(); },
    still(on) { still = on; shown = ""; paint(on); if (on) rippleT = nearT = 0; run(); },
    flood(on, now) { floodT = on ? 1 : 0; if (now) { flood = floodT; floodV = 0; } wake(); },
    stop() {
      cancelAnimationFrame(frame);
      observer.disconnect(); themes.disconnect();
      device.removeEventListener("change", theme);
      removeEventListener("pointermove", onPointer); removeEventListener("pointerdown", onDown);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", run);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      // The context itself stays: React may mount this same canvas again.
      if (!gl.isContextLost()) { gl.deleteBuffer(buffer); gl.deleteProgram(program); }
    },
  };
}
