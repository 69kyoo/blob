import { useSyncExternalStore } from "react";
import { loudness, onVolume } from "../../lib/volume";

// Every sound is made here, from a few waves and some noise; nothing is downloaded.
//
// One palette: drops of jelly (a sine that bends), glass bells, and wind, all in C major pentatonic. What goes well bends or climbs up, what
// ends or fails goes down. So that nothing piles up, every sound belongs to a lane with room for only so many at once; a new one
// takes the oldest one's place, an important one makes the others step back.
type Lane = "ui" | "feet" | "game" | "table" | "end" | "world";
const ROOM: Record<Lane, number> = { ui: 1, feet: 1, game: 4, table: 1, end: 1, world: 1 };
type Voice = { gain: GainNode; end: number; rank: number };
const KEY = "blob:casino-sound";
let audio: AudioContext | null = null, master: GainNode | null = null, hiss: AudioBuffer | null = null, on: boolean | null = null, into: AudioNode | null = null;
const bus = {} as Record<Lane, GainNode>, voices: Record<Lane, Voice[]> = { ui: [], feet: [], game: [], table: [], end: [], world: [] }, last = new Map<string, number>();

export const soundOn = () => { if (on === null) try { on = localStorage.getItem(KEY) !== "off"; } catch { on = true; } return on; };
const heard = new Set<() => void>();
export const onSound = (l: () => void) => { heard.add(l); return () => void heard.delete(l); };
export const useSound = () => useSyncExternalStore(onSound, soundOn, () => true);
export function setSound(v: boolean) { on = v; heard.forEach((l) => l()); try { localStorage.setItem(KEY, v ? "on" : "off"); } catch { /* lasts until the tab closes */ } if (!v) hush(); }
/** Fades out what is playing. */
export function hush(...lanes: Lane[]) { for (const l of lanes.length ? lanes : (Object.keys(ROOM) as Lane[])) voices[l].splice(0).forEach(fade); }
function fade(v: Voice) { const t = audio!.currentTime, g = v.gain.gain; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, 0.012); setTimeout(() => v.gain.disconnect(), 120); }
onVolume(() => { if (audio) master!.gain.setTargetAtTime(loudness() * 0.8, audio.currentTime, 0.03); });

function ready() {
  if (!soundOn() || !loudness() || typeof document === "undefined" || document.hidden) return null;
  try {
    if (!audio) {
      audio = new AudioContext(); master = audio.createGain(); master.gain.value = loudness() * 0.8;
      const c = audio.createDynamicsCompressor(); master.connect(c).connect(audio.destination);
      for (const l of Object.keys(ROOM) as Lane[]) { bus[l] = audio.createGain(); bus[l].connect(master); }
      hiss = audio.createBuffer(1, audio.sampleRate, audio.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (audio.state === "suspended") void audio.resume();
    return audio;
  } catch { return null; }
}
/** `gap`: the same sound not again within so many ms. `rank`: in its lane it never cuts off anything more important. */
function play(name: string, lane: Lane, long: number, make: () => void, { gap = 45, rank = 0 } = {}) {
  const a = ready(); if (!a) return;
  const t = performance.now(); if (t - (last.get(name) ?? -1e9) < gap) return;
  const here = (voices[lane] = voices[lane].filter((v) => v.end > t)); if (here.some((v) => v.rank > rank)) return;
  last.set(name, t);
  while (here.length >= ROOM[lane]) fade(here.shift()!);
  if (lane !== "ui" && lane !== "feet") hush("ui"); // the answer replaces the click that asked
  const g = a.createGain(); g.connect(bus[lane]); here.push({ gain: g, end: t + long * 1000, rank });
  setTimeout(() => g.disconnect(), long * 1000 + 400);
  if (lane === "end" || lane === "world") for (const l of ["game", "table", "feet", ...(lane === "world" ? ["end" as const] : [])] as Lane[]) {
    const b = bus[l].gain; b.cancelScheduledValues(a.currentTime); b.setTargetAtTime(0.3, a.currentTime, 0.03); b.setTargetAtTime(1, a.currentTime + long * 0.8, 0.25);
  }
  into = g; make(); into = null;
}

// ───── the material
function tone(at: number, from: number, to: number, long: number, loud: number, type: OscillatorType = "sine") {
  const a = audio!, t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + long);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + long);
  o.connect(g).connect(into!); o.start(t); o.stop(t + long + 0.02);
}
function wind(at: number, long: number, loud: number, from: number, to = from, q = 1, soft = 0.01) {
  const a = audio!, t = a.currentTime + at, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = hiss; s.loop = true; f.type = "bandpass"; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + long);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + Math.min(long * 0.6, soft)); g.gain.exponentialRampToValueAtTime(0.0001, t + long);
  s.connect(f).connect(g).connect(into!); s.start(t, Math.random() * 0.5); s.stop(t + long + 0.02);
}
const bell = (at: number, f: number, loud = 0.16, long = 0.7) => { tone(at, f, f, long, loud); tone(at, f * 2.01, f * 2.01, long * 0.5, loud * 0.35); };
const drop = (at: number, f: number, loud = 0.1) => tone(at, f * 0.66, f, 0.08, loud);
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093, 2349, 2637];
const rain = (n: number, at = 0.12) => { for (let i = 0; i < n; i++) tone(at + i * 0.055 + Math.random() * 0.04, 2600 + Math.random() * 1500, 2500, 0.09, 0.04, "triangle"); };
const note = (i: number) => SCALE[Math.min(SCALE.length - 1, Math.max(0, i))]!;

export const sound = {
  hush,
  // ───── the interface
  hover: () => play("hover", "ui", 0.05, () => tone(0, 1175, 1319, 0.045, 0.022), { gap: 70 }),
  press: () => play("press", "ui", 0.09, () => { drop(0, 659, 0.09); tone(0, 1319, 1047, 0.03, 0.03, "triangle"); }, { gap: 170, rank: 1 }),
  open: () => play("open", "ui", 0.4, () => { tone(0, 330, 784, 0.16, 0.08); bell(0.07, 784, 0.05, 0.3); bell(0.12, 1175, 0.04, 0.3); }, { gap: 120, rank: 2 }),
  close: () => play("close", "ui", 0.3, () => { tone(0, 784, 330, 0.15, 0.08); bell(0.05, 523, 0.04, 0.24); }, { gap: 120, rank: 2 }),
  success: () => play("success", "end", 0.7, () => [659, 784, 1047, 1319].forEach((f, i) => bell(i * 0.065, f, 0.1, 0.45)), { rank: 1 }),
  no: () => play("no", "end", 0.35, () => { tone(0, 294, 220, 0.14, 0.11, "triangle"); tone(0.12, 220, 147, 0.2, 0.11, "triangle"); }, { gap: 200, rank: 1 }),
  /** A game lost: short and soft, so that it never sounds like winning. */
  lose: () => play("lose", "end", 0.4, () => { bell(0, 440, 0.045, 0.25); bell(0.11, 330, 0.045, 0.3); }, { gap: 200 }),
  // ───── moving about
  step: () => play("step", "feet", 0.07, () => tone(0, 190 + Math.random() * 60, 95, 0.07, 0.05)),
  jump: () => play("jump", "feet", 0.18, () => tone(0, 220, 640, 0.18, 0.12)),
  /** The second jump: the same leap, a fifth higher and with air in it. */
  double: () => play("double", "feet", 0.24, () => { tone(0, 392, 988, 0.17, 0.11); tone(0.05, 784, 1568, 0.14, 0.05, "triangle"); wind(0, 0.18, 0.09, 1200, 4200, 1.2, 0.03); }, { rank: 1 }),
  wall: () => play("wall", "feet", 0.3, () => { tone(0, 262, 392, 0.12, 0.1, "triangle"); wind(0, 0.26, 0.09, 900, 3000, 2, 0.05); bell(0.02, 1175, 0.03, 0.25); }, { gap: 90, rank: 1 }),
  kick: () => play("kick", "feet", 0.24, () => { tone(0, 196, 784, 0.16, 0.13); wind(0, 0.12, 0.13, 2600, 900, 0.8); bell(0.02, 880, 0.04, 0.3); }, { gap: 60, rank: 1 }),
  slide: () => play("slide", "feet", 0.6, () => { wind(0, 0.55, 0.12, 2200, 380, 1.4, 0.04); tone(0, 150, 70, 0.4, 0.07, "triangle"); }, { gap: 120, rank: 1 }),
  /** Up on the highest disc. */
  peak: () => play("peak", "end", 1, () => [523, 784, 1047, 1568, 2093].forEach((f, i) => bell(i * 0.06, f, 0.1, 0.8)), { gap: 1500, rank: 1 }),
  land: () => play("land", "feet", 0.16, () => { tone(0, 170, 60, 0.16, 0.2); wind(0, 0.09, 0.05, 700); }),
  // ───── the games
  tick: () => play("tick", "game", 0.04, () => tone(0, 1568, 1047, 0.03, 0.05, "triangle"), { gap: 28 }),
  stop: () => play("stop", "game", 0.1, () => { tone(0, 262, 110, 0.09, 0.22, "triangle"); wind(0, 0.05, 0.1, 2400); }),
  card: () => play("card", "game", 0.1, () => wind(0, 0.09, 0.16, 3800, 1600, 0.8)),
  chip: () => play("chip", "game", 0.12, () => { for (const t of [0, 0.045]) { tone(t, 2637 + Math.random() * 300, 2349, 0.05, 0.06, "triangle"); wind(t, 0.03, 0.05, 6000); } }),
  dice: () => play("dice", "game", 1.3, () => { for (let i = 0; i < 9; i++) { const t = i * 0.09 + Math.random() * 0.05 + i * i * 0.006; tone(t, 900 + Math.random() * 500, 400, 0.04, 0.09 / (1 + i * 0.14), "triangle"); wind(t, 0.03, 0.1 / (1 + i * 0.2), 2600); } }),
  ball: () => play("ball", "table", 6.6, () => { wind(0, 4.2, 0.045, 2600, 1500, 4, 0.3); for (let i = 0; i < 13; i++) { const t = 4.1 + i * 0.13 + i * i * 0.004; tone(t, 2300 - i * 60, 1500, 0.035, 0.07, "triangle"); } }),
  drop: () => play("drop", "game", 0.8, () => { tone(0, 700, 260, 0.1, 0.16, "triangle"); bell(0.08, 1047, 0.09); }),
  pull: () => play("pull", "game", 0.3, () => { tone(0, 131, 330, 0.14, 0.14, "triangle"); wind(0.05, 0.2, 0.05, 900, 2200); }),
  /** A peg of the star drop; further down it rings lower. */
  peg: (row: number) => play("peg", "game", 0.12, () => tone(0, note(11 - row), note(11 - row) * 0.985, 0.11, 0.06, "triangle"), { gap: 24 }),
  /** The n-th crystal in a row. */
  crystal: (n: number) => play("crystal", "game", 0.6, () => { bell(0, note(n), 0.13, 0.55); bell(0.05, note(n + 2), 0.07, 0.5); }),
  bomb: () => play("bomb", "end", 0.9, () => { tone(0, 150, 32, 0.7, 0.42); wind(0, 0.5, 0.3, 700, 120, 0.7); }, { rank: 2 }),
  /** The comet's engine for a whole flight; it sings higher the higher it gets. */
  rise: () => play("rise", "table", 29, () => { wind(0, 1.4, 0.16, 300, 1400, 0.8, 0.2); tone(0, 98, 1568, 28.8, 0.045, "triangle"); tone(0, 147, 2349, 28.8, 0.022); }),
  burst: () => { hush("table"); play("burst", "end", 0.9, () => { tone(0, 330, 36, 0.6, 0.3); wind(0, 0.7, 0.24, 2400, 160, 0.6); }, { rank: 1 }); },
  /** The prize every five minutes. */
  gift: () => play("gift", "end", 1.1, () => { drop(0, 523); [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => bell(0.05 + i * 0.06, f, 0.1, 0.6)); rain(7, 0.3); }, { rank: 2 }),
  /** Longer and higher the better it was. */
  win(times: number) { const n = Math.min(11, 3 + Math.floor(Math.log2(Math.max(1, times)) * 1.6)); play("win", "end", n * 0.075 + 0.8, () => { for (let i = 0; i < n; i++) bell(i * 0.075, note(i), 0.12); if (times >= 5) rain(Math.min(26, 6 + times)); }, { rank: 3 }); },
  coins: (n: number) => play("coins", "game", 0.2 + n * 0.055, () => rain(n)),
  // ───── the play fights
  draw: () => play("draw", "ui", 0.35, () => { wind(0, 0.12, 0.1, 2400, 6000, 2); tone(0.05, 2093, 2349, 0.3, 0.05, "triangle"); }, { gap: 90, rank: 2 }),
  swing: (w: "fists" | "katana" | "hammer" | "scythe", last: boolean) => play("swing", "game", 0.4, () => { const [long, from, to, loud] = { fists: [0.13, 500, 1700, 0.13], katana: [0.2, 1500, 5200, 0.15], hammer: [0.36, 180, 900, 0.24], scythe: [0.3, 700, 3200, 0.16] }[w] as [number, number, number, number]; wind(0, long * (last ? 1.4 : 1), loud, from, to, 1.6, long * 0.6); if (w === "katana" || w === "scythe") tone(0.03, 2637, 3136, 0.24, 0.022); }, { gap: 60 }),
  blow: (w: "fists" | "katana" | "hammer" | "scythe", hard: boolean) => play("blow", "game", 0.5, () => { tone(0, hard ? 210 : 260, hard ? 34 : 60, hard ? 0.4 : 0.2, hard ? 0.5 : 0.32); wind(0, hard ? 0.22 : 0.1, 0.26, 2600, 300, 0.6); if (w === "katana" || w === "scythe") { tone(0, 3136, 2637, 0.16, 0.06, "triangle"); wind(0.01, 0.12, 0.12, 7000, 3500, 2); } if (w === "hammer") tone(0, 98, 26, 0.6, 0.4); }, { gap: 40, rank: 1 }),
  dash: () => play("dash", "feet", 0.24, () => { wind(0, 0.22, 0.17, 2600, 500, 1.1, 0.03); tone(0, 520, 180, 0.16, 0.05); }, { gap: 90, rank: 1 }),
  out: () => play("out", "end", 1.3, () => { tone(0, 262, 30, 0.9, 0.5); wind(0, 0.6, 0.24, 1800, 120, 0.6); [784, 587, 440].forEach((f, i) => bell(0.12 + i * 0.1, f, 0.08, 0.7)); }, { gap: 120, rank: 2 }),
  full: () => play("full", "end", 0.9, () => [392, 587, 784, 1175].forEach((f, i) => bell(i * 0.05, f, 0.1, 0.7)), { gap: 1000, rank: 1 }),
  /** A great move: the air goes out of the world until it lands. */
  great: (w: "fists" | "katana" | "hammer" | "scythe") => play("great", "world", { fists: 7, katana: 5.6, hammer: 5.8, scythe: 5.8 }[w], () => {
    const hit = { fists: 4.75, katana: 3.35, hammer: 3.2, scythe: 3.0 }[w]; tone(0, 98, 32, 1.4, 0.42); wind(0, 0.8, 0.2, 1600, 160, 0.7);
    if (w === "katana") { wind(0.96, 0.2, 0.32, 2400, 7500, 1.8, 0.05); for (let i = 0; i < 13; i++) { const t = 1.1 + i * 0.12 - i * i * 0.002; wind(t, 0.08, 0.1, 5200 + (i % 3) * 900, 2600, 2); tone(t, 2349 + (i % 5) * 180, 1900, 0.12, 0.035, "triangle"); } tone(3.24, 3136, 3136, 0.4, 0.09, "triangle"); }
    else { tone(0.6, 65, w === "hammer" ? 392 : 523, hit - 0.9, 0.14, "triangle"); wind(0.5, hit - 0.75, 0.2, 180, 2600, 1.2, hit - 1.1); }
    if (w === "fists") { wind(2.38, 0.5, 0.3, 700, 3600, 1, 0.08); [131, 196, 311, 466].forEach((f) => tone(2.9, f, f * 1.03, 1.5, 0.05)); }
    if (w === "scythe") { wind(2.3, 0.4, 0.34, 900, 5000, 1.4, 0.2); tone(2.46, 1760, 2349, 0.6, 0.07); }
    tone(hit, 140, 22, 2.2, 0.75); tone(hit, 70, 26, 1.4, 0.4, "triangle"); wind(hit, 2.4, 0.5, 2400, 80, 0.5); [220, 262, 330, 523].forEach((f, i) => bell(hit + 0.5 + i * 0.12, f, 0.07, 1.4));
  }, { gap: 1500, rank: 2 }),
  // ───── the whole world
  /** The air is drawn in, holds, and lets go. */
  nova: (wait: number, great: boolean) => play("nova", "world", wait + (great ? 6 : 3), () => {
    wind(0, wait, 0.22, 200, 3200, 1.2, wait * 0.9); tone(0, 65, 523, wait, 0.12, "triangle");
    tone(wait, 131, 24, great ? 1.8 : 1.1, 0.6); wind(wait, great ? 2.6 : 1.4, 0.4, 1800, 90, 0.5);
    for (let k = 0; k < (great ? 5 : 2); k++) for (let i = 0; i < 8; i++) bell(wait + 0.35 + k * 0.66 + i * 0.07, note(i) * (k % 2 ? 1.122 : 1), 0.1, 0.5);
    rain(great ? 60 : 24, wait + 0.6);
  }, { gap: 1500, rank: great ? 3 : 2 }),
  /** The flight there: wind that rises and falls, and a chord opening under it. */
  fly: (long: number) => play("fly", "world", long, () => { wind(0, long, 0.3, 240, 1500, 0.9, long * 0.55); [131, 196, 262, 330, 494].forEach((f, i) => tone(0.2 + i * long * 0.15, f, f * 1.005, long * (1 - i * 0.12), 0.07)); }),
  arrive: () => play("arrive", "world", 1.6, () => { tone(0, 130, 38, 0.6, 0.5); wind(0, 0.5, 0.25, 900, 200, 0.6); [523, 784, 1047, 1319, 1568].forEach((f, i) => bell(0.05 + i * 0.07, f, 0.1, 1.3)); }),
};
