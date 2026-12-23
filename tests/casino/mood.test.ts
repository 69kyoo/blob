import { describe, expect, it } from "vitest";
import { force, GAME_LIGHT, mood, settle, tremble, type Feeling } from "../../src/components/casino/mood";
import { PLAIN, strength } from "../../src/components/world/lens";

const calm: Feeling = { at: null, height: 0, drawn: 0, blaze: 0, glow: 0, gloom: 0 };
const bright = (g: ReturnType<typeof mood>) => g.exp * (g.hi[0] + g.hi[1] + g.hi[2]);

describe("the casino's light", () => {
  it("gives every kind of game a look of its own", () => {
    const looks = (["roulette", "blackjack", "dice", "slots0", "wheel", "plinko", "mines", "rocket"] as const).map((at) => JSON.stringify(mood({ ...calm, at })));
    expect(new Set([...looks, JSON.stringify(mood(calm))]).size).toBe(9);
    expect(strength(PLAIN)).toBe(0);
  });
  it("keeps the games readable", () => {
    for (const g of [mood(calm), ...Object.values(GAME_LIGHT)]) { expect(g.exp).toBeGreaterThan(0.9); expect(g.exp).toBeLessThan(1.1); expect(g.vig).toBeLessThan(0.5); expect(g.con).toBeLessThan(0.3); }
  });
  it("never makes a loss look like a win", () => {
    for (const at of [null, "mines", "rocket"] as const) {
      const before = mood({ ...calm, at }), lost = mood({ ...calm, at, gloom: 1 }), won = mood({ ...calm, at, glow: 1 });
      expect(bright(lost)).toBeLessThan(bright(before)); expect(lost.sat).toBeLessThan(before.sat); expect(won.sat).toBeGreaterThan(before.sat); expect(won.exp).toBeGreaterThan(before.exp);
    }
  });
});

describe("the shaking camera", () => {
  it("trembles within bounds and around the middle", () => {
    let sum = 0; for (let i = 0; i < 20000; i++) { const x = tremble(i / 60, 3); expect(Math.abs(x)).toBeLessThanOrEqual(1); sum += x; }
    expect(Math.abs(sum / 20000)).toBeLessThan(0.02);
  });
  it("keeps small hits small and great ones bounded", () => { expect(force(0)).toBe(0); expect(force(-1)).toBe(0); expect(force(0.3)).toBeLessThan(0.1); expect(force(50)).toBe(2.2); });
  it("comes back to rest after a blow, also on a slow machine", () => {
    for (const dt of [1 / 144, 1 / 60, 0.1]) { const k = { x: 0, y: 0, vx: 5, vy: 9 }; let most = 0; for (let t = 0; t < 2; t += dt) { settle(k, dt); most = Math.max(most, Math.abs(k.y)); } expect(most).toBeLessThan(0.6); expect(Math.abs(k.x) + Math.abs(k.y)).toBeLessThan(0.001); }
  });
});
