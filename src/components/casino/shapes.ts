// The few shapes everything that moves in the casino is put together from: one buffer, drawn piece by piece.
type P = [number, number, number];
const TAU = Math.PI * 2;
export type ShapeKey = "ball" | "bead" | "box" | "quad" | "disc" | "tube" | "cone" | "ring" | "band" | "cap" | "tophat" | "wizard" | "horn" | "antler" | "crown" | "blade" | "card" | "chest" | "skull" | "visor" | "arm" | "fist" | "leg" | "foot" | "hood" | "slab" | "shell" | "edge" | "moon" | "rod";
export type Range = { from: number; count: number };

export function makeShapes() {
  const data: number[] = [], index: number[] = [], ranges = {} as Record<ShapeKey, Range>;
  /** Normals are smoothed over shared points. */
  function add(key: ShapeKey, pts: P[], uv: [number, number][], tris: number[]) {
    const n = pts.map((): P => [0, 0, 0]);
    // points in the same place share a normal, unless they were given apart on purpose (boxes)
    const same = new Map<string, number>(), rep = pts.map((p, i) => { if (key === "box" || key === "card") return i; const k = p.map((x) => x.toFixed(4)).join(); const f = same.get(k); if (f !== undefined) return f; same.set(k, i); return i; });
    for (let i = 0; i < tris.length; i += 3) {
      const [a, b, c] = [pts[tris[i]!]!, pts[tris[i + 1]!]!, pts[tris[i + 2]!]!], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as P, v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as P;
      const f: P = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (const k of [tris[i]!, tris[i + 1]!, tris[i + 2]!]) for (let d = 0; d < 3; d++) n[rep[k]!]![d]! += f[d]!;
    }
    const base = data.length / 8; ranges[key] = { from: index.length, count: tris.length };
    pts.forEach((p, i) => { const m = n[rep[i]!]!, l = Math.hypot(...m) || 1; data.push(...p, m[0] / l, m[1] / l, m[2] / l, ...uv[i]!); });
    index.push(...tris.map((t) => t + base));
  }
  type Mesh = { pts: P[]; uv: [number, number][]; tris: number[] };
  const mesh = (): Mesh => ({ pts: [], uv: [], tris: [] });
  /** Turns a profile of [radius, height], bottom to top, round the y axis. */
  function lathe(m: Mesh, profile: [number, number][], sides = 24, at: (p: P) => P = (p) => p) {
    const base = m.pts.length, row = sides + 1;
    profile.forEach(([r, y], j) => { for (let s = 0; s <= sides; s++) { const t = (s / sides) * TAU; m.pts.push(at([Math.cos(t) * r, y, Math.sin(t) * r])); m.uv.push([s / sides, j / (profile.length - 1)]); } });
    for (let j = 0; j < profile.length - 1; j++) for (let s = 0; s < sides; s++) { const a = base + j * row + s, b = a + row; m.tris.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  function tube(m: Mesh, path: P[], radii: number[], sides = 10) {
    const base = m.pts.length, row = sides + 1;
    path.forEach((p, j) => {
      const q = path[Math.min(j + 1, path.length - 1)]!, o = path[Math.max(j - 1, 0)]!, d: P = [q[0] - o[0], q[1] - o[1], q[2] - o[2]], l = Math.hypot(...d) || 1, t = d.map((x) => x / l) as P;
      const up: P = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], c = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      let a = c(t, up); const la = Math.hypot(...a); a = a.map((x) => x / la) as P; const b = c(t, a);
      for (let s = 0; s <= sides; s++) { const k = (s / sides) * TAU, r = radii[j]!; m.pts.push([0, 1, 2].map((i) => p[i]! + (a[i]! * Math.cos(k) + b[i]! * Math.sin(k)) * r) as P); m.uv.push([s / sides, j / (path.length - 1)]); }
    });
    for (let j = 0; j < path.length - 1; j++) for (let s = 0; s < sides; s++) { const a = base + j * row + s, b = a + row; m.tris.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  const put = (key: ShapeKey, f: (m: Mesh) => void) => { const m = mesh(); f(m); add(key, m.pts, m.uv, m.tris); };
  const round = (rows: number): [number, number][] => Array.from({ length: rows + 1 }, (_, i) => { const a = (i / rows) * Math.PI; return [Math.sin(a), -Math.cos(a)]; });
  const torus = (m: Mesh, r: number, wide: number, tall = wide, sides = 40) => lathe(m, Array.from({ length: 11 }, (_, i): [number, number] => { const a = (-i / 10) * TAU; return [r + Math.cos(a) * wide, Math.sin(a) * tall]; }).reverse(), sides);

  put("ball", (m) => lathe(m, round(20), 32));
  put("bead", (m) => lathe(m, round(8), 12));
  put("tube", (m) => lathe(m, [[0, 0], [1, 0], [1, 0.0001], [1, 0.9999], [1, 1], [0, 1]], 28));
  put("cone", (m) => lathe(m, [[0, 0], [1, 0], [1, 0.001], [0, 1]], 24));
  put("ring", (m) => torus(m, 1, 0.16));
  put("band", (m) => torus(m, 1, 0.05));
  put("cap", (m) => { lathe(m, [[0.2, 0.02], [0.8, -0.1], [1.02, -0.02], [1.04, 0.12], [0.94, 0.42], [0.7, 0.7], [0.36, 0.86], [0, 0.9]], 28); });
  put("tophat", (m) => lathe(m, [[0, 0], [0.98, 0], [1.02, 0.04], [0.98, 0.09], [0.66, 0.1], [0.6, 0.14], [0.58, 0.7], [0.66, 1.16], [0.64, 1.2], [0, 1.2]], 30));
  put("wizard", (m) => lathe(m, [[0, 0], [1.12, -0.06], [1.16, 0], [0.72, 0.1], [0.62, 0.16], [0.42, 0.72], [0.2, 1.2], [0, 1.62]], 28, ([x, y, z]) => { const k = Math.max(0, y - 0.6); return [x + k * k * 0.42, y - k * k * 0.12, z]; }));
  put("horn", (m) => tube(m, [[0, -0.05, 0], [0.12, 0.14, 0], [0.19, 0.32, 0], [0.16, 0.5, 0], [0.06, 0.64, 0]], [0.13, 0.115, 0.085, 0.05, 0.004]));
  put("antler", (m) => {
    tube(m, [[0, -0.05, 0], [0.2, 0.3, 0], [0.5, 0.56, 0.02], [0.62, 1.0, 0.04]], [0.075, 0.065, 0.05, 0.005], 7);
    tube(m, [[0.2, 0.3, 0], [0.16, 0.56, 0.08], [0.22, 0.78, 0.1]], [0.05, 0.038, 0.004], 7);
    tube(m, [[0.5, 0.56, 0.02], [0.78, 0.7, -0.04], [0.92, 0.94, -0.05]], [0.045, 0.034, 0.004], 7);
  });
  put("crown", (m) => {
    const n = 40, h = (s: number) => 0.34 + 0.36 * Math.pow(Math.abs(Math.cos((s / n) * Math.PI * 5)), 2.2);
    for (const [r, flip] of [[1, false], [0.92, true]] as const) {
      const b = m.pts.length;
      for (let s = 0; s <= n; s++) { const t = (s / n) * TAU, flare = 1 + 0.13; m.pts.push([Math.cos(t) * r, 0, Math.sin(t) * r], [Math.cos(t) * r * flare, h(s), Math.sin(t) * r * flare]); m.uv.push([s / n, 0], [s / n, 1]); }
      for (let s = 0; s < n; s++) { const a = b + s * 2; if (flip) m.tris.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); else m.tris.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    }
  });
  put("blade", (m) => lathe(m, round(8), 14, ([x, y, z]) => [x * 0.5 + 0.5, y * 0.07 + x * 0.05 * Math.sign(z), z * 0.16]));
  put("disc", (m) => { lathe(m, [[1, 0], [0.75, 0], [0.5, 0], [0.25, 0], [0, 0]], 72); m.uv = m.pts.map((p) => [0.5 + p[0] / 2, 0.5 + p[2] / 2]); });
  put("quad", (m) => { m.pts = [[-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0]]; m.uv = [[0, 1], [1, 1], [1, 0], [0, 0]]; m.tris = [0, 1, 2, 0, 2, 3]; });
  // Each side of the box carries its number in the uv: 1 on top, opposite sides add up to seven.
  put("box", (m) => {
    const side = (o: P, u: P, v: P, n: number) => { const b = m.pts.length; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { m.pts.push([0, 1, 2].map((k) => (o[k]! + u[k]! * i + v[k]! * j) / 2) as P); m.uv.push([(n - 1 + (i + 1) / 2) / 6, (1 - j) / 2]); } m.tris.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    side([0, 1, 0], [1, 0, 0], [0, 0, -1], 1); side([0, -1, 0], [1, 0, 0], [0, 0, 1], 6);
    side([1, 0, 0], [0, 0, -1], [0, 1, 0], 2); side([-1, 0, 0], [0, 0, 1], [0, 1, 0], 5);
    side([0, 0, 1], [1, 0, 0], [0, 1, 0], 3); side([0, 0, -1], [-1, 0, 0], [0, 1, 0], 4);
  });
  // Lies flat, its face up; the back has uv beyond 1.
  put("card", (m) => {
    const b: P[] = [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5]], t: [number, number][] = [[0, 1], [1, 1], [1, 0], [0, 0]];
    m.pts = [...b.map((p): P => [p[0], 0.004, p[2]]), ...b.map((p): P => [p[0], -0.004, p[2]])]; m.uv = [...t, ...t.map((x): [number, number] => [2 + x[0], x[1]])]; m.tris = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6];
  });
  // The blocks people are made of. Soft corners of the same size wherever they are; `low` narrows the bottom.
  function block(m: Mesh, h: P, r: number, low = 1, at: (p: P) => P = (p) => p) {
    const line = (l: number) => [-l, -(l - r) - 0.414 * r, -(l - r), l - r, l - r + 0.414 * r, l];
    for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
      const u = (axis + 1) % 3, v = (axis + 2) % 3, base = m.pts.length;
      for (const a of line(h[u]!)) for (const b of line(h[v]!)) {
        const q: P = [0, 0, 0]; q[axis] = sign * h[axis]!; q[u] = a; q[v] = b;
        const c = q.map((x, i) => Math.min(h[i]! - r, Math.max(r - h[i]!, x))), n = q.map((x, i) => x - c[i]!), l = Math.hypot(...n) || 1, p = c.map((x, i) => x + (n[i]! / l) * r);
        const k = low + (1 - low) * (p[1]! / h[1] / 2 + 0.5); m.pts.push(at([p[0]! * k, p[1]!, p[2]! * (0.4 * k + 0.6)])); m.uv.push([a / h[u]! / 2 + 0.5, b / h[v]! / 2 + 0.5]);
      }
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { const a = base + i * 6 + j, b = a + 6; if (sign > 0) m.tris.push(a, b, a + 1, b, b + 1, a + 1); else m.tris.push(a, a + 1, b, b, a + 1, b + 1); }
    }
  }
  const up = (y: number) => (p: P): P => [p[0], p[1] + y, p[2]];
  put("chest", (m) => block(m, [0.235, 0.245, 0.135], 0.05, 0.8, up(0.235)));
  put("skull", (m) => block(m, [0.175, 0.18, 0.17], 0.068, 0.95, up(0.18)));
  put("visor", (m) => block(m, [0.152, 0.092, 0.06], 0.045, 1, ([x, y, z]) => [x, y, z - x * x * 1.1]));
  put("arm", (m) => block(m, [0.082, 0.15, 0.088], 0.032, 0.92, up(-0.118)));
  put("fist", (m) => block(m, [0.075, 0.075, 0.082], 0.034));
  put("leg", (m) => block(m, [0.102, 0.19, 0.108], 0.036, 0.9, up(-0.15)));
  put("foot", (m) => block(m, [0.1, 0.062, 0.165], 0.04, 1, ([x, y, z]) => [x * (z > 0 ? 1.06 : 0.94), y * (z > 0.02 ? 0.92 : 1), z]));
  put("hood", (m) => block(m, [0.19, 0.075, 0.115], 0.05, 1.12));
  put("slab", (m) => block(m, [0.5, 0.5, 0.5], 0.09));
  put("rod", (m) => lathe(m, [[0, 0], [0.9, 0], [1, 0.012], [1, 0.988], [0.9, 1], [0, 1]], 12));
  // A blade with a slight bend and a slanted tip. It runs along minus y with its edge to the front.
  put("edge", (m) => {
    const n = 14, rows: P[][] = [];
    for (let i = 0; i <= n; i++) { const u = i / n, bend = u * u * 0.09, w = 0.036 * (u > 0.9 ? 1 - (u - 0.9) * 8 : 1), y = -u; rows.push([[0, y, w - bend + 0.012], [0.011, y, 0.004 - bend], [0.008, y, -w - bend], [-0.008, y, -w - bend], [-0.011, y, 0.004 - bend]]); }
    rows.push([0, 1, 2, 3, 4].map((): P => [0, -1.045, -0.135]));
    rows.forEach((r) => r.forEach((p, i) => { m.pts.push(p); m.uv.push([i / 4, -p[1]]); }));
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < 5; j++) { const a = i * 5 + j, b = i * 5 + ((j + 1) % 5), c = a + 5, d = b + 5; m.tris.push(a, c, b, b, c, d); }
  });
  // The sickle of the scythe: a crescent that bows forwards and down.
  put("moon", (m) => {
    const n = 18;
    for (let i = 0; i <= n; i++) {
      const u = i / n, a = u * 1.75 - 0.35, w = Math.sin(Math.PI * Math.min(1, 0.16 + u * 0.84)) * 0.1 + 0.002, y = Math.cos(a) * 0.62 - 0.62, z = Math.sin(a) * 0.62;
      for (const [k, x] of [[w * 0.45, 0], [0, 0.017], [-w, 0], [0, -0.017]] as const) { m.pts.push([x * (1 - u * 0.7), y + Math.cos(a) * k, z + Math.sin(a) * k]); m.uv.push([k > 0 ? 1 : k < 0 ? 0 : 0.5, u]); }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const a = i * 4 + j, b = i * 4 + ((j + 1) % 4), c = a + 4, d = b + 4; m.tris.push(a, c, b, b, c, d); }
  });
  // What is left of limbs that move too fast to see.
  put("shell", (m) => lathe(m, [[0.62, 0], [0.7, 0.1], [0.66, 0.3], [0.5, 0.55], [0.42, 0.75], [0.56, 0.95], [0.66, 1.05]], 40));
  return { data: new Float32Array(data), index: new Uint16Array(index), ranges };
}

// ───── placing things
export type Mat = Float32Array;
/** Moves, then turns about y, x and z, then sizes. */
export function place(x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0): Mat {
  const a = Math.cos(ry), b = Math.sin(ry), c = Math.cos(rx), d = Math.sin(rx), e = Math.cos(rz), f = Math.sin(rz);
  return new Float32Array([(a * e + b * d * f) * sx, c * f * sx, (-b * e + a * d * f) * sx, 0, (-a * f + b * d * e) * sy, c * e * sy, (b * f + a * d * e) * sy, 0, b * c * sz, -d * sz, a * c * sz, 0, x, y, z, 1]);
}
export function times(a: Mat, b: Mat): Mat {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
  return o;
}
