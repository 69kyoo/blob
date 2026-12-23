import { describe, expect, it } from "vitest";
import { airborne, clear, DISCS, EDGE, fitsHigh, mayDash, move, newGo, PACE, PEAK, press, told, under, WALL, wallAt, type Did, type Mover } from "../../src/components/casino/moves";
import { SOLID } from "../../src/components/casino/floor";

const at = (x: number, z: number, y = 0): Mover => ({ x, z, y, vx: 0, vy: 0, vz: 0, base: y, go: newGo() });
const DT = 1 / 60;
/** Lets time pass; `way` says where to at each moment. */
function pass(b: Mover, s: number, way: (b: Mover, t: number) => [number, number] = () => [0, 0], dt = DT) { const did: Did[] = []; let top = b.y; for (let t = 0; t < s; t += dt) { did.push(...move(b, ...way(b, t), dt).did); top = Math.max(top, b.y); } return { did, top }; }
const speed = (b: Mover) => Math.hypot(b.vx, b.vz), jump = (b: Mover) => press(b, true);
/** Just in front of the wall at the back, running to the right of the island. */
const atWall = () => { const b = at(-3, -Math.sqrt(EDGE ** 2 - 9) + 0.3); b.vx = 6; jump(b); return b; }, along = (b: Mover): [number, number] => { const l = Math.hypot(b.x, b.z); return [-b.z / l * 0.95 + b.x / l * 0.3, b.x / l * 0.95 + b.z / l * 0.3]; };

describe("running", () => {
  it("is quick to start and to stop, and gets faster while it goes straight on", () => {
    const b = at(-3, 7); pass(b, 0.25, () => [1, 0]); const soon = speed(b); expect(soon).toBeGreaterThan(5); pass(b, 1.1, () => [1, 0]); expect(speed(b)).toBeGreaterThan(soon + 0.6); expect(speed(b)).toBeLessThanOrEqual(PACE.flow + 0.01); pass(b, 0.5); expect(speed(b)).toBe(0);
  });
  it("goes the same way at any frame rate", () => {
    const end = [30, 60, 144].map((f) => { const b = at(0, 7); jump(b); pass(b, 1.2, () => [0.6, 0.8], 1 / f); return b; }); for (const b of end) { expect(Math.abs(b.x - end[1]!.x)).toBeLessThan(0.35); expect(Math.abs(b.z - end[1]!.z)).toBeLessThan(0.35); }
  });
  it("never ends up inside something, off the island or nowhere", () => {
    let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 40; n++) {
      const b = at((r() - 0.5) * 20, (r() - 0.5) * 20); clear(b); let x = 0, z = 0;
      for (let i = 0; i < 900; i++) {
        if (r() < 0.05) { x = r() * 2 - 1; z = r() * 2 - 1; } if (r() < 0.06) press(b, true); if (r() < 0.06) press(b, false); if (r() < 0.02) b.go.low = !b.go.low; move(b, x, z, 0.004 + r() * 0.05);
        const fine = [b.x, b.y, b.z, b.vx, b.vy, b.vz].every(Number.isFinite) && Math.hypot(b.x, b.z) <= EDGE + 1e-6 && b.y >= 0 && b.y < 13 && speed(b) <= PACE.most + 0.01 && fitsHigh(told(b)) && (i < 6 || SOLID.every(([sx, sz, sr]) => Math.hypot(b.x - sx, b.z - sz) > sr - 0.35));
        if (!fine) expect({ n, i, ...b }).toBeNull();
      }
    }
  });
});

describe("jumping", () => {
  it("goes higher the longer the key is held", () => {
    const a = at(0, 7), b = at(0, 7); jump(a); const high = pass(a, 1).top; jump(b); pass(b, 0.06); press(b, false); const low = pass(b, 1).top; expect(high).toBeGreaterThan(1.6); expect(low).toBeLessThan(high * 0.75); expect(low).toBeGreaterThan(0.4);
  });
  it("allows one more in the air, and no third", () => {
    const b = at(0, 7); jump(b); const one = pass(b, 0.4); jump(b); const two = pass(b, 0.4); jump(b); const three = pass(b, 1.2); expect(one.did).toEqual(["jump"]); expect(two.did).toEqual(["double"]); expect(two.top).toBeGreaterThan(2.6); expect(three.did).toEqual(["land"]); jump(b); expect(pass(b, 0.1).did).toEqual(["jump"]);
  });
  it("still counts a jump asked for just before landing or just after an edge", () => {
    const b = at(0, 7); jump(b); pass(b, 0.3); b.go.jumps = 0; while (b.y > 0.35 || b.vy > 0) move(b, 0, 0, DT); jump(b); expect(pass(b, 0.2).did).toEqual(["land", "jump"]);
    const d = DISCS[0]!, e = at(d.x + d.r + 0.08, d.z, d.y); while (!airborne(e)) move(e, 1, 0, DT); jump(e); expect(pass(e, DT).did).toEqual(["jump"]);
  });
  it("leads from the floor over every disc to the crown", () => {
    const b = at(-6.6, -6.4);
    DISCS.forEach((d, i) => { for (let n = 0; n < 3 && b.base !== d.y; n++) { jump(b); pass(b, 1.5, (m, t) => { if (t > 0.36 && t < 0.36 + DT) jump(m); const dx = d.x - m.x, dz = d.z - m.z, l = Math.hypot(dx, dz); return l < 0.25 ? [0, 0] : [dx / Math.max(1, l), dz / Math.max(1, l)]; }); } expect(b.base, `disc ${i}`).toBe(d.y); });
    expect(b.y).toBe(DISCS[PEAK]!.y); expect(under(b.x, b.z, 1)).toBe(0); // from below there is nothing to stand on
  });
});

describe("the wall", () => {
  it("carries whoever jumps against it, then lets go", () => {
    const b = atWall(), { did, top } = pass(b, 1.1, along); expect(did).toContain("wall"); expect(b.go.wall).not.toBeNull(); expect(top).toBeGreaterThan(0.9); expect(speed(b)).toBeGreaterThan(6.5); expect(told(b)[2]).toBe(2);
    expect(pass(b, 3, along).did.some((d) => d === "drop" || d === "land")).toBe(true); expect(b.go.wall === null || b.y > 0).toBe(true);
  });
  it("can be kicked off, away into the room, with a second jump to spare", () => {
    const b = atWall(); pass(b, 0.6, along); expect(b.go.wall).not.toBeNull(); const r = Math.hypot(b.x, b.z); jump(b); expect(pass(b, 0.25, along).did).toContain("kick"); expect(Math.hypot(b.x, b.z)).toBeLessThan(r - 0.6); expect(b.vy).toBeGreaterThan(2); jump(b); expect(pass(b, 0.05, along).did).toEqual(["double"]);
  });
  it("is only there where one sees it, and only in the air", () => {
    expect(wallAt(0, -EDGE)).toBe(1); expect(wallAt(0, EDGE)).toBe(-1); const b = at(0.5, -EDGE + 0.1); pass(b, 0.6, along); expect(b.go.wall).toBeNull(); expect(b.y).toBe(0);
    const c = atWall(); for (let i = 0; i < 30; i++) { jump(c); pass(c, 0.2, along); } expect(c.y).toBeLessThan(WALL.h + 3.5);
  });
});

describe("sliding and dashing", () => {
  it("slides out of a run, faster at first, and jumps out of it", () => {
    const b = at(-4, 7); pass(b, 0.5, () => [1, 0]); const v = speed(b); b.go.low = true; expect(pass(b, 0.05, () => [1, 0]).did).toEqual(["slide"]); expect(speed(b)).toBeGreaterThan(v + 1.5); jump(b); expect(pass(b, 0.05, () => [1, 0]).did).toEqual(["jump"]); expect(b.go.slide).toBe(0);
    const c = at(0, 7); c.go.low = true; pass(c, 0.5, () => [1, 0]); expect(speed(c)).toBeLessThanOrEqual(PACE.walk + 0.01); expect(c.go.slide).toBe(0);
  });
  it("has one dash in the air until the feet touch something", () => {
    const b = at(0, 7); expect(mayDash(b)).toBe(true); jump(b); pass(b, 0.1); expect(mayDash(b)).toBe(true); b.go.dashes = 0; expect(mayDash(b)).toBe(false); pass(b, 1.5); expect(mayDash(b)).toBe(true);
  });
});

describe("what other browsers say about it", () => {
  it("takes what a body can do and nothing else", () => {
    expect(fitsHigh([1.2, 3, 2])).toBe(true); for (const bad of [null, 3, [], [1, 2], [NaN, 0, 0], [99, 0, 0], [-1, 0, 0], [1, 99, 1], [1, 1, 9], [1, 1, 1.5], ["1", 0, 0]]) expect(fitsHigh(bad)).toBe(false);
  });
});
