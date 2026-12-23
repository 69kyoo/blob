import { useSyncExternalStore } from "react";
import { loudness, onVolume } from "../../lib/volume";
import { onSound, soundOn } from "./sound";

// The casino's own theme: a dark phonk loop, written as notes and played by a few waves. Nothing is downloaded and nothing is sampled.
// A minor with a flat second, 132 to the minute: cowbells carry the tune, a distorted 808 slides under them, and everything ducks for the kick.
export const TEMPO = 132, STEP = 60 / TEMPO / 4;
export type Hit = { at: number; what: "bell" | "bass" | "kick" | "clap" | "hat" | "open" | "pad" | "rise" | "crash"; note?: number; loud: number; long?: number; to?: number };
/** Where the drop is, how long the whole piece is, and where it goes back to. All in bars. */
export const DROP = 8, LENGTH = 48, AGAIN = 4;
// midi notes: 57 is A below middle C
type Line = [number, number][];
const TUNE: Line[] = [[[0, 69], [3, 69], [6, 72], [8, 69], [10, 76], [12, 74], [14, 72]], [[0, 69], [3, 69], [6, 67], [8, 69], [10, 70], [12, 69], [14, 64]], [[0, 69], [3, 69], [6, 72], [8, 69], [10, 77], [12, 76], [14, 72]], [[0, 70], [3, 70], [6, 69], [8, 67], [10, 64], [12, 67], [14, 68]]];
const OTHER: Line[] = [[[0, 76], [2, 76], [5, 74], [8, 72], [11, 74], [12, 72], [14, 69]], [[0, 77], [3, 69], [6, 72], [8, 70], [10, 69], [12, 67], [14, 64]], [[0, 76], [2, 76], [5, 79], [8, 77], [11, 76], [12, 74], [14, 72]], [[0, 70], [3, 69], [6, 67], [8, 64], [10, 64], [11, 67], [12, 70], [14, 69]]];
const ROOT = [33, 33, 29, 28];
/** Everything that sounds in one bar, by sixteenths. */
export function bar(n: number): Hit[] {
  const at = n < LENGTH ? n : AGAIN + ((n - LENGTH) % (LENGTH - AGAIN)), q = at % 4, root = ROOT[q]!, hits: Hit[] = [], add = (...h: Hit[]) => void hits.push(...h);
  const part = at < 4 ? "dark" : at < DROP ? "build" : at < 24 ? "drop" : at < 32 ? "breath" : "second", loudest = part === "drop" || part === "second", last = q === 3;
  const line = (part === "second" ? OTHER : TUNE)[q]!;
  if (part !== "breath" || q % 2 === 0) for (const [s, note] of line) add({ at: s, what: "bell", note, loud: part === "dark" ? 0.5 : part === "breath" ? 0.55 : 0.9 });
  if (part === "second" && at >= 40) for (const [s, note] of line) if (s % 4 === 0) add({ at: s + 1.5, what: "bell", note: note + 12, loud: 0.3 });
  if (!loudest || q === 0) add({ at: 0, what: "pad", note: root + 24, loud: loudest ? 0.35 : 0.8, long: loudest ? 60 : 15.5 });
  if (loudest) {
    for (const s of last ? [0, 4, 8, 10, 12] : [0, 4, 8, 12, ...(q === 1 ? [14] : [])]) add({ at: s, what: "kick", loud: s % 4 ? 0.75 : 1 });
    add({ at: 4, what: "clap", loud: 1 }, { at: 12, what: "clap", loud: 1 }); if (last) add({ at: 15, what: "clap", loud: 0.5 });
    for (let s = 0; s < 16; s += 2) add(s % 4 === 2 ? { at: s, what: "open", loud: 0.8 } : { at: s, what: "hat", loud: 0.55 });
    if (q % 2) for (const s of [13, 13.67, 14.33, 15, 15.5]) add({ at: s, what: "hat", loud: 0.35 });
    add({ at: 0, what: "bass", note: root, loud: 1, long: 3 }, { at: 3, what: "bass", note: root, loud: 0.85, long: 3 }, { at: 6, what: "bass", note: root + 12, loud: 0.8, long: 1.8, to: root }, { at: 8, what: "bass", note: root, loud: 1, long: 2 }, { at: 10.5, what: "bass", note: root + (last ? 1 : 3), loud: 0.85, long: 3, to: root }, { at: 14, what: "bass", note: root + 12, loud: 0.8, long: 2, to: root + 7 });
    if (at === DROP || at === 32 || at === 16 || at === 40) add({ at: 0, what: "crash", loud: 1 });
  } else if (part === "breath") {
    add({ at: 0, what: "bass", note: root, loud: 0.8, long: 12 }, { at: 0, what: "kick", loud: 0.8 }, { at: 8, what: "clap", loud: 0.6 }); for (let s = 0; s < 16; s += 4) add({ at: s + 2, what: "hat", loud: 0.4 });
  } else if (part === "build") {
    for (let s = 0; s < 16; s += at < 6 ? 4 : 2) add({ at: s, what: at === 7 && s >= 12 ? "clap" : "kick", loud: at === 7 ? 0.45 + s * 0.03 : 0.6 }); for (let s = 2; s < 16; s += 4) add({ at: s, what: "hat", loud: 0.5 });
  }
  if (at === DROP - 1 || at === 31) add({ at: 0, what: "rise", loud: 1, long: 15 });
  return hits.sort((a, b) => a.at - b.at);
}
export const pitch = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// ───── the switch
const KEY = "blob:casino-music", heard = new Set<() => void>(); let on: boolean | null = null;
export const musicOn = () => { if (on === null) try { on = localStorage.getItem(KEY) !== "off"; } catch { on = true; } return on; };
export const useMusic = () => useSyncExternalStore((l) => { heard.add(l); return () => void heard.delete(l); }, musicOn, () => true);
export function setMusic(v: boolean) { on = v; heard.forEach((l) => l()); try { localStorage.setItem(KEY, v ? "on" : "off"); } catch { /* lasts until the tab closes */ } level(); }

// ───── the band
type Desk = { a: AudioContext; out: GainNode; duck: GainNode; tone: BiquadFilterNode; drums: GainNode; pump: GainNode; echo: GainNode; fuzz: WaveShaperNode; bell: WaveShaperNode; hiss: AudioBuffer };
let desk: Desk | null = null, here = false, at = 0, next = 0, jump = -1, timer: ReturnType<typeof setInterval> | null = null, resting: ReturnType<typeof setTimeout> | null = null;
const curve = (k: number) => { const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = (i / 511.5 - 1) * k; c[i] = Math.tanh(x) / Math.tanh(k); } return c; };
function build(): Desk {
  const a = new AudioContext(), gain = (v: number, to: AudioNode) => { const g = a.createGain(); g.gain.value = v; g.connect(to); return g; }, shape = (k: number, to: AudioNode) => { const w = a.createWaveShaper(); w.curve = curve(k); w.oversample = "2x"; w.connect(to); return w; };
  const press = a.createDynamicsCompressor(); press.threshold.value = -14; press.ratio.value = 5; press.attack.value = 0.004; press.release.value = 0.14; press.connect(a.destination);
  const out = gain(0, press), duck = gain(1, out), tone = a.createBiquadFilter(); tone.type = "lowpass"; tone.frequency.value = 900; tone.Q.value = 0.8; tone.connect(shape(1.3, duck));
  const drums = gain(0.9, tone), pump = gain(1, tone), hiss = a.createBuffer(1, a.sampleRate, a.sampleRate), d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // a dark hall for the bells
  const hall = a.createConvolver(), room = a.createBuffer(2, a.sampleRate * 1.8, a.sampleRate); for (let c = 0; c < 2; c++) { const r = room.getChannelData(c); let low = 0; for (let i = 0; i < r.length; i++) { low += ((Math.random() * 2 - 1) - low) * 0.34; r[i] = low * (1 - i / r.length) ** 2.8; } } hall.buffer = room; hall.connect(gain(0.5, pump));
  const echo = gain(1, hall), late = a.createDelay(1), again = gain(0.34, late); late.delayTime.value = STEP * 3; echo.connect(late); late.connect(again); late.connect(gain(0.32, pump));
  return { a, out, duck, tone, drums, pump, echo, fuzz: shape(5, gain(0.5, tone)), bell: shape(2.4, gain(0.34, pump)), hiss };
}
function level() { if (!desk) return; const loud = here && musicOn() && soundOn() ? loudness() * 0.5 : 0; desk.out.gain.setTargetAtTime(loud, desk.a.currentTime, here ? 0.25 : 0.35); if (loud) wake(); }
const wake = () => { if (desk && here && !document.hidden && musicOn() && soundOn() && desk.a.state === "suspended") void desk.a.resume(); };
const seen = () => { if (!desk) return; if (document.hidden) void desk.a.suspend(); else wake(); };

function hit(h: Hit, t: number) {
  const { a, drums, pump, echo, fuzz, bell, hiss } = desk!, wave = (type: OscillatorType, f: number, long: number, to: AudioNode) => { const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(to); o.start(t); o.stop(t + long); return o; };
  const fall = (loud: number, long: number, to: AudioNode, soft = 0.002) => { const g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + soft); g.gain.exponentialRampToValueAtTime(0.0001, t + long); g.connect(to); return g; };
  const noise = (type: BiquadFilterType, f: number, q: number, long: number, to: AudioNode) => { const s = a.createBufferSource(), b = a.createBiquadFilter(); s.buffer = hiss; s.loop = true; b.type = type; b.frequency.setValueAtTime(f, t); b.Q.value = q; s.connect(b).connect(to); s.start(t, Math.random() * 0.8); s.stop(t + long); return b; };
  if (h.what === "kick") {
    const g = fall(h.loud, 0.3, drums), o = wave("sine", 170, 0.32, g); o.frequency.exponentialRampToValueAtTime(44, t + 0.09); wave("triangle", 1100, 0.02, fall(h.loud * 0.3, 0.015, drums));
    pump.gain.cancelScheduledValues(t); pump.gain.setValueAtTime(1 - h.loud * 0.62, t); pump.gain.linearRampToValueAtTime(1, t + 0.2);
  } else if (h.what === "clap") { for (const d of [0, 0.011, 0.024]) { const g = a.createGain(); g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(h.loud * 0.5, t + d + 0.001); g.gain.exponentialRampToValueAtTime(0.0001, t + d + (d > 0.02 ? 0.17 : 0.012)); g.connect(drums); noise("bandpass", 1700, 0.9, 0.24, g); } }
  else if (h.what === "hat" || h.what === "open") { const long = h.what === "open" ? 0.17 : 0.045; noise("highpass", 8200, 0.7, long + 0.02, fall(h.loud * 0.24, long, drums)); }
  else if (h.what === "bell") {
    // two squares a rough fifth apart, as in the old drum machines, tuned to the note
    const f = pitch(h.note!), long = 0.34, g = fall(h.loud * 0.85, long, bell), b = a.createBiquadFilter(); b.type = "bandpass"; b.frequency.value = Math.min(5200, f * 2.4); b.Q.value = 0.7; b.connect(g); g.connect(echo); wave("square", f, long, b); wave("square", f * 1.504, long, b);
  } else if (h.what === "bass") {
    const long = h.long! * STEP, g = a.createGain(), o = wave("sine", pitch(h.note!), long + 0.06, g); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(h.loud, t + 0.006); g.gain.setValueAtTime(h.loud, t + long * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + long + 0.04); g.connect(fuzz);
    if (h.to) { o.frequency.setValueAtTime(pitch(h.note!), t + long * 0.35); o.frequency.exponentialRampToValueAtTime(pitch(h.to), t + long * 0.85); }
  } else if (h.what === "pad") {
    const long = h.long! * STEP, g = a.createGain(), b = a.createBiquadFilter(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(h.loud * 0.075, t + long * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + long); b.type = "lowpass"; b.frequency.value = 620; b.connect(g).connect(pump); g.connect(echo);
    for (const [n, d] of [[0, -7], [0, 7], [7, -5], [12, 4], [15, 6]] as const) { const o = wave("sawtooth", pitch(h.note! + n), long, b); o.detune.setValueAtTime(d, t); }
  } else if (h.what === "rise") { const long = h.long! * STEP, g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + long); g.gain.linearRampToValueAtTime(0.0001, t + long + 0.03); g.connect(drums); noise("bandpass", 300, 1.4, long + 0.04, g).frequency.exponentialRampToValueAtTime(6500, t + long); }
  else noise("highpass", 5200, 0.5, 1.7, fall(0.3 * h.loud, 1.6, drums));
}
/** Writes the notes of the next moments down in time. The clock of the sound card keeps the beat, not this timer. */
function play() {
  const { a } = desk!; if (a.state !== "running") return; if (next < a.currentTime - 0.3) next = a.currentTime + 0.06; // slept
  while (next < a.currentTime + 0.35) { if (jump >= 0) { at = jump; jump = -1; } for (const h of bar(at)) hit(h, next + h.at * STEP); at++; next += 16 * STEP; }
}
const touch = () => wake();
let off: (() => void)[] = [];
export const music = {
  /** Starts far away and dull; `land` opens it up. */
  enter() {
    if (here || typeof AudioContext === "undefined") return; here = true; if (resting) clearTimeout(resting);
    try { desk ??= build(); } catch { here = false; return; }
    at = 0; jump = -1; next = desk.a.currentTime + 0.1; const f = desk.tone.frequency; f.cancelScheduledValues(0); f.setValueAtTime(420, desk.a.currentTime); f.exponentialRampToValueAtTime(1500, desk.a.currentTime + 5);
    level(); wake(); timer = setInterval(play, 90); off = [onVolume(level), onSound(level)]; document.addEventListener("visibilitychange", seen); addEventListener("pointerdown", touch, true); addEventListener("keydown", touch, true);
  },
  /** Both feet on the floor: the beat comes in. */
  land() { if (!desk || !here) return; jump = DROP; const f = desk.tone.frequency, t = desk.a.currentTime, now = f.value; f.cancelScheduledValues(t); f.setValueAtTime(now, t); f.exponentialRampToValueAtTime(15000, Math.max(t + 0.05, next)); },
  leave() {
    if (!here) return; here = false; if (timer) clearInterval(timer); off.forEach((f) => f()); document.removeEventListener("visibilitychange", seen); removeEventListener("pointerdown", touch, true); removeEventListener("keydown", touch, true); level();
    resting = setTimeout(() => { if (!here) void desk?.a.suspend(); }, 2400);
  },
  /** Steps back for something louder. */
  duck(to: number, seconds: number) { if (!desk) return; const g = desk.duck.gain, t = desk.a.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(to, t, 0.05); g.setTargetAtTime(1, t + seconds, 0.4); },
  /** Goes under water for so long, and comes back at once. */
  dive(seconds: number) { if (!desk || !here) return; const f = desk.tone.frequency, t = desk.a.currentTime; f.cancelScheduledValues(t); f.setTargetAtTime(260, t, 0.16); f.setValueAtTime(260, t + seconds); f.exponentialRampToValueAtTime(15000, t + seconds + 0.12); },
};
