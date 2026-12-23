import { describe, expect, it } from "vitest";
import { fitsBlow, FULL, GREAT, heal, moveOf, reached, stance, strikePose, WEAPON_KEYS, WEAPONS } from "../../src/components/casino/arms";
import { JOINTS, run, skeleton, smear, TALL, walk } from "../../src/components/casino/figure";
import { AGAIN, bar, DROP, LENGTH, pitch } from "../../src/components/casino/music";

const flat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] as unknown as Parameters<typeof skeleton>[0];
const sound = (x: object) => Object.values(x).flat(3).every((v) => typeof v !== "number" || Number.isFinite(v));

describe("the figure", () => {
  it("never tears a joint, whatever it does", () => {
    for (let i = 0; i < 60; i++) {
      for (const p of [run(i / 60), walk(i / 60)]) { expect(JOINTS.every((j) => Number.isFinite(p[j]))).toBe(true); expect(sound(skeleton(flat, p))).toBe(true); }
      for (const w of WEAPON_KEYS) { expect(sound(skeleton(flat, stance(w, 1), WEAPONS[w].grip))).toBe(true); for (const n of [...WEAPONS[w].moves.keys(), GREAT]) expect(sound(skeleton(flat, strikePose(w, n, (i / 60) * moveOf(w, n)!.long), WEAPONS[w].grip))).toBe(true); }
    }
    expect(TALL).toBeGreaterThan(1.2);
  });
  it("runs in two held poses with a torn moment before each", () => {
    const torn = Array.from({ length: 100 }, (_, i) => smear(i / 100)); expect(Math.max(...torn)).toBeGreaterThan(0.95);
    expect(torn.filter((v) => v === 0).length).toBeGreaterThan(70); // most of the time the pose is clear to see
  });
});

describe("the weapons", () => {
  it("strikes within its own time and ends each row with a throw", () => {
    for (const w of WEAPON_KEYS) { const { moves, finale } = WEAPONS[w]; for (const m of [...moves, finale]) { expect(m.hit).toBeGreaterThan(0); expect(m.hit).toBeLessThan(m.long); expect(m.dmg).toBeGreaterThan(0); } expect(moves.at(-1)!.launch).toBeTruthy(); expect(moves.reduce((s, m) => s + m.dmg, 0)).toBeLessThan(FULL); }
  });
  it("meets who stands in front, not who stands behind or far away", () => {
    for (const w of WEAPON_KEYS) { const m = WEAPONS[w].moves[0]!, me = { x: 0, z: 0, a: 0 }; expect(reached(m, me, { x: 0, z: 0.9 })).toBe(true); expect(reached(m, me, { x: 0, z: 9 })).toBe(false); }
    expect(reached(WEAPONS.fists.moves[0]!, { x: 0, z: 0, a: 0 }, { x: 0, z: -1.2 })).toBe(false);
  });
  it("gives life back slowly, never too much, and never to someone who is down", () => {
    expect(heal(50, 1, 1)).toBe(50); expect(heal(50, 9, 1)).toBeGreaterThan(50); expect(heal(99.9, 9, 1)).toBe(FULL); expect(heal(0, 9, 1)).toBe(0);
  });
});

describe("what other browsers say about a fight", () => {
  it("takes what a game can send and nothing else", () => {
    expect(fitsBlow({ k: "s", w: 1, n: 0, x: 1, z: 2, a: 0.5 })).toBe(true); expect(fitsBlow({ k: "s", w: 3, n: GREAT, x: 1, z: 2, a: 0.5 })).toBe(true); expect(fitsBlow({ k: "d", a: 1 })).toBe(true);
    for (const bad of [null, 4, "s", {}, { k: "x" }, { k: "s", w: 9, n: 0, x: 0, z: 0, a: 0 }, { k: "s", w: 1, n: 7, x: 0, z: 0, a: 0 }, { k: "s", w: 1, n: 0, x: NaN, z: 0, a: 0 }, { k: "s", w: 1, n: 0, x: 0, z: 0 }, { k: "h", by: 4, hp: 10, a: 0 }, { k: "h", by: "u", hp: 1e9, a: 0 }, { k: "h", by: "u", hp: -5, a: 0 }, { k: "d", a: "1" }]) expect(fitsBlow(bad), JSON.stringify(bad)).toBe(false);
  });
});

describe("the theme", () => {
  it("has something to play in every bar, forever, within the bar and in hearing range", () => {
    for (let n = 0; n < LENGTH * 3; n++) { const b = bar(n); expect(b.length).toBeGreaterThan(0); for (const h of b) { expect(h.at).toBeGreaterThanOrEqual(0); expect(h.at).toBeLessThan(16); expect(h.loud).toBeGreaterThan(0); expect(h.loud).toBeLessThanOrEqual(1); if (h.note) { expect(pitch(h.note)).toBeGreaterThan(30); expect(pitch(h.note)).toBeLessThan(5000); } } }
  });
  it("goes round without a jump, and the drum comes with the drop", () => {
    expect(bar(LENGTH)).toEqual(bar(AGAIN)); const drum = (n: number) => bar(n).filter((h) => h.what === "kick").length; expect(drum(0)).toBe(0); expect(drum(DROP)).toBeGreaterThan(3);
  });
});
