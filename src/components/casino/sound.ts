// Every sound is made here, from a few waves and some noise; nothing is downloaded.
const KEY = "blob:casino-sound";
let audio: AudioContext | null = null, out: GainNode | null = null, hiss: AudioBuffer | null = null, on: boolean | null = null;
export const soundOn = () => { if (on === null) try { on = localStorage.getItem(KEY) !== "off"; } catch { on = true; } return on; };
export function setSound(v: boolean) { on = v; try { localStorage.setItem(KEY, v ? "on" : "off"); } catch { /* lasts until the tab closes */ } }
function ready() {
  if (!soundOn() || document.hidden) return null;
  try {
    if (!audio) {
      audio = new AudioContext(); out = audio.createGain(); out.gain.value = 0.5;
      const c = audio.createDynamicsCompressor(); out.connect(c).connect(audio.destination);
      hiss = audio.createBuffer(1, audio.sampleRate, audio.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (audio.state === "suspended") void audio.resume();
    return audio;
  } catch { return null; }
}
function tone(at: number, from: number, to: number, long: number, loud: number, type: OscillatorType = "sine") {
  const a = ready(); if (!a) return; const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + long);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + long);
  o.connect(g).connect(out!); o.start(t); o.stop(t + long + 0.02);
}
function wind(at: number, long: number, loud: number, from: number, to = from, q = 1, soft = 0.01) {
  const a = ready(); if (!a) return; const t = a.currentTime + at, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = hiss; s.loop = true; f.type = "bandpass"; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + long);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + Math.min(long * 0.6, soft)); g.gain.exponentialRampToValueAtTime(0.0001, t + long);
  s.connect(f).connect(g).connect(out!); s.start(t, Math.random() * 0.5); s.stop(t + long + 0.02);
}
const bell = (at: number, f: number, loud = 0.16, long = 0.7) => { tone(at, f, f, long, loud); tone(at, f * 2.01, f * 2.01, long * 0.5, loud * 0.35); };
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093];
export const sound = {
  step: () => tone(0, 190 + Math.random() * 60, 95, 0.07, 0.05),
  jump: () => tone(0, 220, 640, 0.18, 0.12),
  land: () => { tone(0, 170, 60, 0.16, 0.2); wind(0, 0.09, 0.05, 700); },
  tick: () => tone(0, 1500, 900, 0.03, 0.05, "square"),
  stop: () => { tone(0, 240, 110, 0.09, 0.22, "triangle"); wind(0, 0.05, 0.1, 2400); },
  card: () => wind(0, 0.09, 0.16, 3800, 1600, 0.8),
  chip: () => { for (const t of [0, 0.045]) { tone(t, 2900 + Math.random() * 500, 2300, 0.05, 0.06, "triangle"); wind(t, 0.03, 0.05, 6000); } },
  dice: () => { for (let i = 0; i < 9; i++) { const t = i * 0.09 + Math.random() * 0.05 + i * i * 0.006; tone(t, 900 + Math.random() * 500, 400, 0.04, 0.09 / (1 + i * 0.14), "triangle"); wind(t, 0.03, 0.1 / (1 + i * 0.2), 2600); } },
  ball: () => { wind(0, 4.2, 0.045, 2600, 1500, 4, 0.3); for (let i = 0; i < 13; i++) { const t = 4.1 + i * 0.13 + i * i * 0.004; tone(t, 2300 - i * 60, 1500, 0.035, 0.07, "triangle"); } },
  drop: () => { tone(0, 700, 260, 0.1, 0.16, "triangle"); bell(0.08, 988, 0.09); },
  pull: () => { tone(0, 160, 320, 0.13, 0.14, "sawtooth"); wind(0.05, 0.2, 0.05, 900, 2200); },
  press: () => tone(0, 620, 840, 0.06, 0.07),
  no: () => { tone(0, 260, 180, 0.13, 0.12, "triangle"); tone(0.11, 200, 130, 0.18, 0.12, "triangle"); },
  /** Longer and higher the better it was. */
  win(times: number) { const n = Math.min(SCALE.length, 3 + Math.floor(Math.log2(Math.max(1, times)) * 1.6)); for (let i = 0; i < n; i++) bell(i * 0.075, SCALE[i]!, 0.13); if (times >= 5) sound.coins(Math.min(26, 6 + times)); },
  coins(n: number) { for (let i = 0; i < n; i++) { const t = 0.12 + i * 0.055 + Math.random() * 0.04; tone(t, 2600 + Math.random() * 1500, 2500, 0.09, 0.045, "triangle"); } },
  jackpot() { for (let k = 0; k < 5; k++) SCALE.forEach((f, i) => { if (i < 8) bell(k * 0.68 + i * 0.07, f * (k % 2 ? 1.122 : 1), 0.13, 0.5); }); sound.coins(60); },
  /** The flight there: wind that rises and falls, and a chord opening under it. */
  fly(long: number) { wind(0, long, 0.3, 240, 1500, 0.9, long * 0.55); [131, 196, 262, 330, 494].forEach((f, i) => tone(0.2 + i * long * 0.15, f, f * 1.005, long * (1 - i * 0.12), 0.07)); },
  arrive() { tone(0, 130, 38, 0.6, 0.5); wind(0, 0.5, 0.25, 900, 200, 0.6); [523, 784, 1047, 1319, 1568].forEach((f, i) => bell(0.05 + i * 0.07, f, 0.1, 1.3)); },
};
