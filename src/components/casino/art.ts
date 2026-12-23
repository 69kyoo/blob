import { colourOf, CUPS, FIELDS, REELS, times, WHEEL } from "@/lib/casino/rules";
// Pictures for the wheel, the reels, the cards, the dice and the sign, painted once when the casino opens.
type C = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
function sheet(w: number, h: number): [HTMLCanvasElement, C] { const el = document.createElement("canvas"); el.width = w; el.height = h; return [el, el.getContext("2d")!]; }
const font = (px: number, weight = 760) => `${weight} ${px}px ${getComputedStyle(document.body).fontFamily || "system-ui"}`;
const path = (c: C, pts: [number, number][]) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
const star = (c: C, x: number, y: number, r: number, inner = 0.46, n = 5) => path(c, Array.from({ length: n * 2 }, (_, i) => { const a = (i / (n * 2)) * TAU - TAU / 4, k = i % 2 ? r * inner : r; return [x + Math.cos(a) * k, y + Math.sin(a) * k]; }));
function ball(c: C, x: number, y: number, r: number, stops: string[]) { const g = c.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.05, x, y, r * 1.08); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; }

/** One symbol, centred, about 2 × r tall. The page draws its pay table with the same function. */
export function symbol(c: C, kind: number, x: number, y: number, r: number) {
  c.save(); c.translate(x, y); c.lineJoin = "round"; c.shadowColor = "rgba(30,0,60,.55)"; c.shadowBlur = r * 0.18; c.shadowOffsetY = r * 0.08;
  const shine = (sx: number, sy: number, w: number, h: number, a = -0.5) => { c.shadowColor = "transparent"; c.fillStyle = "rgba(255,255,255,.85)"; c.beginPath(); c.ellipse(sx * r, sy * r, w * r, h * r, a, 0, TAU); c.fill(); };
  if (kind === 0) {
    c.fillStyle = ball(c, 0, 0, r, ["#ffc8ff", "#e23dff", "#8a00d4", "#c85cff"]); c.beginPath();
    for (let i = 0; i <= 40; i++) { const a = (i / 40) * TAU, k = r * (0.88 + 0.05 * Math.sin(a * 3 + 0.6)); c.lineTo(Math.cos(a) * k * 1.06, Math.sin(a) * k * 0.96); } c.fill();
    shine(-0.36, -0.5, 0.24, 0.11); for (const s of [-1, 1]) { c.fillStyle = "#fff"; c.beginPath(); c.ellipse(s * 0.27 * r, 0, 0.16 * r, 0.22 * r, 0, 0, TAU); c.fill(); c.fillStyle = "#25003f"; c.beginPath(); c.ellipse(s * 0.25 * r, 0.03 * r, 0.09 * r, 0.14 * r, 0, 0, TAU); c.fill(); }
    c.strokeStyle = "#25003f"; c.lineWidth = r * 0.06; c.lineCap = "round"; c.beginPath(); c.arc(0, 0.26 * r, 0.16 * r, 0.3, Math.PI - 0.3); c.stroke();
  } else if (kind === 1) {
    c.fillStyle = ball(c, 0.1 * r, 0, r, ["#fffdf0", "#ffe9a8", "#ffb73d"]); c.beginPath(); c.arc(0, 0, r * 0.92, TAU * 0.11, TAU * 0.83); c.arc(r * 0.42, -r * 0.16, r * 0.74, TAU * 0.80, TAU * 0.145, true); c.fill(); c.fillStyle = "#fff6cf"; star(c, r * 0.44, -r * 0.18, r * 0.24); c.fill();
  } else if (kind === 2) { c.fillStyle = ball(c, 0, 0, r, ["#fffbe0", "#ffd84d", "#ff9d1f"]); c.strokeStyle = "#ffc23d"; c.lineWidth = r * 0.2; star(c, 0, r * 0.05, r * 0.88, 0.52); c.stroke(); c.fill(); shine(-0.14, -0.4, 0.08, 0.2, 0.3); }
  else if (kind === 3) {
    const pts: [number, number][] = [[0, -1], [0.56, -0.3], [0.34, 0.95], [-0.34, 0.95], [-0.56, -0.3]].map(([a, b]) => [a! * r * 0.95, b! * r * 0.95]);
    c.fillStyle = "#35c6ff"; path(c, pts); c.fill(); c.shadowColor = "transparent"; c.fillStyle = "#a8f1ff"; path(c, [pts[0]!, pts[4]!, [-0.08 * r, -0.08 * r]]); c.fill(); c.fillStyle = "#e6fdff"; path(c, [pts[0]!, pts[1]!, [-0.08 * r, -0.08 * r]]); c.fill(); c.fillStyle = "#1688e6"; path(c, [pts[1]!, pts[2]!, [-0.08 * r, -0.08 * r]]); c.fill(); c.fillStyle = "#5fdcff"; path(c, [pts[4]!, pts[3]!, [-0.08 * r, -0.08 * r]]); c.fill();
  } else if (kind === 4) {
    c.fillStyle = "#fff0dc"; c.beginPath(); c.roundRect(-0.22 * r, 0, 0.44 * r, 0.9 * r, 0.2 * r); c.fill(); c.fillStyle = ball(c, 0, -0.1 * r, r, ["#ff9ac0", "#ff3d74", "#c80d58"]); c.beginPath(); c.ellipse(0, 0.1 * r, 0.92 * r, 0.98 * r, 0, Math.PI, TAU); c.quadraticCurveTo(0.5 * r, 0.32 * r, 0, 0.3 * r); c.quadraticCurveTo(-0.5 * r, 0.32 * r, -0.92 * r, 0.1 * r); c.fill();
    c.shadowColor = "transparent"; c.fillStyle = "#fff6ee"; for (const [a, b, k] of [[-0.4, -0.2, 0.15], [0.14, -0.52, 0.17], [0.5, -0.06, 0.12]] as const) { c.beginPath(); c.arc(a * r, b * r, k * r, 0, TAU); c.fill(); }
  } else if (kind === 5) {
    c.strokeStyle = "#7a2ba8"; c.lineWidth = r * 0.1; c.beginPath(); c.arc(0, -0.72 * r, 0.24 * r, Math.PI, TAU); c.stroke(); c.fillStyle = ball(c, 0, 0.1 * r, r, ["#fff7c4", "#ffb545", "#ff6a2b"]); c.beginPath(); c.roundRect(-0.62 * r, -0.6 * r, 1.24 * r, 1.4 * r, 0.5 * r); c.fill(); c.shadowColor = "transparent"; c.fillStyle = "#7a2ba8"; c.fillRect(-0.44 * r, -0.7 * r, 0.88 * r, 0.17 * r); c.fillRect(-0.44 * r, 0.72 * r, 0.88 * r, 0.17 * r); c.strokeStyle = "rgba(160,50,20,.35)"; c.lineWidth = r * 0.05; for (const k of [-0.24, 0.24]) { c.beginPath(); c.ellipse(0, 0.1 * r, Math.abs(k) * r, 0.68 * r, 0, 0, TAU); c.stroke(); } shine(-0.36, -0.24, 0.08, 0.2, 0.2);
  } else { c.rotate(0.5); c.fillStyle = ball(c, 0, 0, r, ["#d4ffd8", "#3fe39a", "#0c9c7c"]); c.beginPath(); c.moveTo(0, -0.98 * r); c.bezierCurveTo(0.95 * r, -0.4 * r, 0.62 * r, 0.62 * r, 0, 0.8 * r); c.bezierCurveTo(-0.62 * r, 0.62 * r, -0.95 * r, -0.4 * r, 0, -0.98 * r); c.fill(); c.shadowColor = "transparent"; c.strokeStyle = "#067a60"; c.lineCap = "round"; c.lineWidth = 0.07 * r; c.beginPath(); c.moveTo(0, -0.62 * r); c.lineTo(0, 1.0 * r); for (const k of [-0.25, 0.1, 0.42]) { c.moveTo(0, (k + 0.12) * r); c.lineTo(0.34 * r, (k - 0.14) * r); c.moveTo(0, (k + 0.12) * r); c.lineTo(-0.34 * r, (k - 0.14) * r); } c.stroke(); }
  c.restore();
}

export function reels() {
  const s = 128, [el, c] = sheet(s * 3, s * 24);
  REELS.forEach((strip, k) => { for (let i = 0; i < 24; i++) {
    const g = c.createLinearGradient(k * s, 0, (k + 1) * s, 0); g.addColorStop(0, "#e7d6ff"); g.addColorStop(0.5, "#fffaff"); g.addColorStop(1, "#e7d6ff"); c.fillStyle = g; c.fillRect(k * s, i * s, s, s);
    c.fillStyle = "rgba(120,40,190,.12)"; c.fillRect(k * s, i * s, s, 2); symbol(c, Number(strip[i]), (k + 0.5) * s, (i + 0.5) * s, s * 0.39);
  } });
  return el;
}
export function wheel() {
  const s = 1024, [el, c] = sheet(s, s), m = s / 2; c.translate(m, m);
  c.fillStyle = "#3a1030"; c.beginPath(); c.arc(0, 0, m, 0, TAU); c.fill();
  WHEEL.forEach((n, i) => {
    const a = (i / 37) * TAU - TAU / 4, w = TAU / 74, k = colourOf(n);
    for (const [r0, r1, dim] of [[0.70, 0.985, 0], [0.46, 0.70, 1]] as const) { c.fillStyle = k === "zero" ? (dim ? "#0a6b4c" : "#12a874") : k === "red" ? (dim ? "#8f1238" : "#e0214f") : dim ? "#140a26" : "#261544"; c.beginPath(); c.arc(0, 0, m * r1, a - w, a + w); c.arc(0, 0, m * r0, a + w, a - w, true); c.fill(); }
    c.save(); c.rotate(a + TAU / 4); c.fillStyle = "#fff"; c.font = font(50, 800); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(String(n), 0, -m * 0.85); c.restore();
    c.strokeStyle = "#ffcf73"; c.lineWidth = 5; c.beginPath(); c.moveTo(Math.cos(a - w) * m * 0.46, Math.sin(a - w) * m * 0.46); c.lineTo(Math.cos(a - w) * m * 0.985, Math.sin(a - w) * m * 0.985); c.stroke();
  });
  c.strokeStyle = "#ffcf73"; for (const [r, w] of [[0.985, 14], [0.70, 7], [0.46, 9]] as const) { c.lineWidth = w; c.beginPath(); c.arc(0, 0, m * r, 0, TAU); c.stroke(); }
  c.fillStyle = "#6e2f58"; c.beginPath(); c.arc(0, 0, m * 0.45, 0, TAU); c.fill(); for (let i = 0; i < 8; i++) { c.rotate(TAU / 8); c.fillStyle = i % 2 ? "#8a3f6e" : "#7a3662"; path(c, [[0, 0], [m * 0.13, -m * 0.43], [-m * 0.13, -m * 0.43]]); c.fill(); }
  return el;
}
const SUIT = ["♠", "♥", "♣", "♦"], RANK = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
/** Thirteen across, a row for each suit, the back in the last place of the fifth row. */
export function cards() {
  const w = 128, h = 180, [el, c] = sheet(w * 13, h * 5); c.textAlign = "center"; c.textBaseline = "middle";
  for (let i = 0; i < 52; i++) {
    const x = (i % 13) * w, y = Math.floor(i / 13) * h, s = Math.floor(i / 13), ink = s % 2 ? "#d3123f" : "#241040";
    c.fillStyle = "#fffdf8"; c.beginPath(); c.roundRect(x + 3, y + 3, w - 6, h - 6, 14); c.fill(); c.strokeStyle = "rgba(80,30,120,.35)"; c.lineWidth = 3; c.stroke(); c.fillStyle = ink;
    // big enough to read across the table
    c.font = font(62, 820); c.fillText(RANK[i % 13]!, x + w / 2 - (i % 13 === 9 ? 4 : 0), y + 50, w - 24); c.font = `84px "Segoe UI Symbol","Apple Symbols","Noto Sans Symbols 2",serif`; c.fillText(SUIT[s]! + "\uFE0E", x + w / 2, y + 126);
  }
  const x = 12 * w, y = 4 * h; c.save(); c.beginPath(); c.roundRect(x + 3, y + 3, w - 6, h - 6, 14); c.clip(); const g = c.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, "#b400ff"); g.addColorStop(1, "#5b1bff"); c.fillStyle = g; c.fillRect(x, y, w, h); c.strokeStyle = "rgba(255,220,255,.5)"; c.lineWidth = 3;
  for (let k = -h; k < w + h; k += 22) { c.beginPath(); c.moveTo(x + k, y); c.lineTo(x + k + h, y + h); c.moveTo(x + k + h, y); c.lineTo(x + k, y + h); c.stroke(); } symbol(c, 0, x + w / 2, y + h / 2, 34); c.restore(); c.strokeStyle = "#ffe9ff"; c.lineWidth = 7; c.beginPath(); c.roundRect(x + 7, y + 7, w - 14, h - 14, 11); c.stroke();
  return el;
}
export function dice() {
  const s = 128, [el, c] = sheet(s * 6, s), at: Record<number, [number, number][]> = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
  for (let n = 1; n <= 6; n++) { const x = (n - 1) * s; const g = c.createRadialGradient(x + s / 2, s / 2, 8, x + s / 2, s / 2, s * 0.75); g.addColorStop(0, "#ffffff"); g.addColorStop(1, "#c9c2d6"); c.fillStyle = g; c.fillRect(x, 0, s, s); c.fillStyle = "#2a1040"; for (const [a, b] of at[n]!) { c.beginPath(); c.arc(x + s / 2 + a * s * 0.27, s / 2 + b * s * 0.27, s * (n === 1 ? 0.15 : 0.105), 0, TAU); c.fill(); } }
  return el;
}
const board = typeof document === "undefined" ? null : sheet(512, 160);
export function sign(pot: number) {
  const [el, c] = board!; c.clearRect(0, 0, 512, 160); c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#5a0f4a"; c.font = font(50, 700); c.fillText("Jackpot", 256, 42); c.font = font(92, 860); c.fillText(pot.toLocaleString("en"), 256, 112, 480); return el;
}

// The star drop, painted flat: 1024 pixels are 3.4 across, 1280 are 4.25 up. scene.ts knows the same places.
const star13 = typeof document === "undefined" ? null : sheet(1024, 1280);
export const PEG = { wide: 0.238, tall: 0.245, top: 3.62, cups: 0.5 } as const; // between two pegs, between two rows, the first row, the cups
export const CUP_COLOURS = ["#ffd35c", "#ff9a3d", "#ff5c8a", "#e23dff", "#8a5cff", "#4c7dff", "#3a4fb0"];
export function stars(risk: number) {
  const [el, c] = star13!, u = 1024 / 3.4, X = (x: number) => 512 + x * u, Y = (y: number) => 1280 - y * u; c.setTransform(1, 0, 0, 1, 0, 0);
  const g = c.createLinearGradient(0, 0, 0, 1280); g.addColorStop(0, "#1a0b4a"); g.addColorStop(0.6, "#3a1180"); g.addColorStop(1, "#5a1a94"); c.fillStyle = g; c.fillRect(0, 0, 1024, 1280);
  for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(255,235,255,${0.12 + ((i * 37) % 10) / 26})`; c.beginPath(); c.arc((i * 397) % 1024, (i * 631) % 1280, 1 + (i % 3), 0, TAU); c.fill(); }
  c.fillStyle = "#ffdf8a"; c.font = font(76, 840); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("Star drop", 512, 74);
  for (let r = 0; r < 12; r++) for (let i = 0; i <= r + 2; i++) { const x = X((i - (r + 2) / 2) * PEG.wide), y = Y(PEG.top - r * PEG.tall); c.fillStyle = "rgba(10,0,40,.5)"; c.beginPath(); c.arc(x + 4, y + 7, 12, 0, TAU); c.fill(); c.fillStyle = ball(c, x, y, 11, ["#ffffff", "#ffc9f6", "#c26bff"]); c.beginPath(); c.arc(x, y, 11, 0, TAU); c.fill(); }
  for (let i = 0; i <= 12; i++) {
    const x = X((i - 6) * PEG.wide), w = PEG.wide * u - 6, k = Math.min(i, 12 - i), p = CUPS[risk]![k]!; c.fillStyle = CUP_COLOURS[k]!; c.beginPath(); c.roundRect(x - w / 2, Y(PEG.cups + 0.14), w, 100, 16); c.fill();
    c.fillStyle = k < 2 ? "#4a2100" : "#fff"; c.font = font(p >= 10000 ? 30 : 34, 820); c.fillText(times(p).replace(".00", "").replace(/(\.\d)0×/, "$1×"), x, Y(PEG.cups + 0.14) + 52, w - 6);
  }
  return el;
}
export const FIELD_COLOURS: Record<number, [string, string]> = { 6: ["#1fae7e", "#168462"], 1: ["#5a49e0", "#4334b4"], 2: ["#ff9d2e", "#d97a14"], 3: ["#22b4e8", "#1688b8"], 0: ["#e23dff", "#b414d6"], 9: ["#221040", "#170a2e"] };
export function lucky() {
  const s = 1024, [el, c] = sheet(s, s), m = s / 2, w = TAU / 98; c.translate(m, m);
  [...FIELDS].forEach((f, i) => {
    const a = (i / 49) * TAU - TAU / 4, k = Number(f), g = c.createRadialGradient(0, 0, m * 0.3, 0, 0, m); g.addColorStop(0, FIELD_COLOURS[k]![1]); g.addColorStop(1, FIELD_COLOURS[k]![0]);
    c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, m * 0.985, a - w, a + w); c.fill(); c.strokeStyle = "rgba(255,226,150,.75)"; c.lineWidth = 3; c.stroke();
    if (k < 9) { c.save(); c.rotate(a + TAU / 4); symbol(c, k, 0, -m * 0.87, k === 6 ? 24 : 27); c.restore(); }
  });
  c.strokeStyle = "#ffcf73"; c.lineWidth = 16; c.beginPath(); c.arc(0, 0, m * 0.98, 0, TAU); c.stroke(); c.fillStyle = "#3a1180"; c.beginPath(); c.arc(0, 0, m * 0.34, 0, TAU); c.fill(); c.lineWidth = 10; c.stroke(); symbol(c, 0, 0, 0, m * 0.25);
  return el;
}
