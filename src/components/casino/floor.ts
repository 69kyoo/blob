// Where everything stands on the casino's floor. The same places are modelled in art/casino.py (there, z points the other way).
// x runs to the right, z towards the way in; a heading of 0 looks along z.
export type XZ = [number, number];
export type StationKey = "roulette" | "blackjack" | "dice" | "slots0" | "slots1" | "slots2" | "slots3" | "slots4" | "rocket" | "wheel" | "plinko" | "mines" | "shop" | "fountain" | "home";
export type Station = {
  name: string; act: string; at: XZ;
  /** How close one has to be. */
  near: number;
  /** Places to stand or sit, with the height of the seat. */
  seats: { at: XZ; y: number }[];
  /** The camera while one is here. */
  eye: [number, number, number]; look: [number, number, number];
};
export const FLOOR = 17.1, SPAWN: XZ = [0, 10.8];
const rad = Math.PI / 180, STOOL = 0.79;
const towards = (x: number, z: number, d: number): XZ => { const l = Math.hypot(x, z); return [x - (x / l) * d, z - (z / l) * d]; };

const slot = (i: number): Station => {
  const a = (90 + (2 - i) * 17) * rad, x = Math.cos(a) * 14, z = -Math.sin(a) * 14, [sx, sz] = towards(x, z, 1.5), [ex, ez] = towards(x, z, 4.3), [lx, lz] = towards(x, z, 0.2);
  return { name: "Slot machine", act: "Play the slots", at: [x, z], near: 2.5, seats: [{ at: [sx, sz], y: STOOL }], eye: [ex, 4.3, ez], look: [lx, 1.62, lz] };
};
export const BJ: XZ = [-10, -3.5], DICE: XZ = [10, -3.5], WHEEL_AT: XZ = [0, -1], SHOP: XZ = [11.4, 8.4], FOUNTAIN: XZ = [-11.4, 8.4], HOME: XZ = [0, 16.6], ROCKET: XZ = [-14.1, 2.6], LUCKY: XZ = [14.1, 2.6], STARS: XZ = [5.7, 12.6], CAVE: XZ = [-5.7, 12.6];
export const seatAngle = (i: number) => (206 + i * 32) * rad;
/** A point of the blackjack table: seat, and how far from the dealer. */
export const bjPoint = (seat: number, r: number, side = 0): XZ => { const a = seatAngle(seat); return [BJ[0] + Math.cos(a) * r - Math.sin(a) * side, BJ[1] - Math.sin(a) * r - Math.cos(a) * side]; };
const facing = ([x, z]: XZ, out: number, eye: number, look: number): Pick<Station, "seats" | "eye" | "look"> => {
  const s = towards(x, z, out), e = towards(x, z, out + 3.4), l = towards(x, z, 1.2);
  return { seats: [0, 1, 2, 3].map((i) => { const k = (i % 2 ? 1 : -1) * Math.ceil(i / 2 + 0.01) * 0.75, d = Math.hypot(x, z); return { at: [s[0] - (z / d) * k, s[1] + (x / d) * k] as XZ, y: 0 }; }), eye: [e[0], eye, e[1]], look: [l[0], look, l[1]] };
};
/** A point near something that faces the middle: so far in front of it, and so far to its left. */
export const before = ([x, z]: XZ, out: number, side = 0): XZ => { const l = Math.hypot(x, z), fx = -x / l, fz = -z / l; return [x + fx * out + fz * side, z + fz * out - fx * side]; };
const shown = (at: XZ, out: number, sides: number[], back: number, eye: number, look: number): Pick<Station, "seats" | "eye" | "look"> => {
  const e = before(at, back), l = before(at, 0.2); return { seats: sides.map((s) => ({ at: before(at, out, s), y: 0 })), eye: [e[0], eye, e[1]], look: [l[0], look, l[1]] };
};
export const STATIONS: Record<StationKey, Station> = {
  roulette: { name: "Roulette", act: "Play roulette", at: WHEEL_AT, near: 4.9, eye: [0, 6.6, 4.6], look: [0, 0.9, -1.3],
    seats: Array.from({ length: 8 }, (_, i) => { const a = (22.5 + i * 45) * rad; return { at: [Math.cos(a) * 3.75, -1 - Math.sin(a) * 3.75] as XZ, y: STOOL }; }) },
  blackjack: { name: "Blackjack", act: "Play blackjack", at: BJ, near: 4.7, eye: [-10, 5.3, 1.7], look: [-10, 1, -2.7], seats: [0, 1, 2, 3, 4].map((i) => ({ at: bjPoint(i, 3.45), y: STOOL })) },
  dice: { name: "Dice arena", act: "Roll for coins", at: DICE, near: 4.8, eye: [10, 5.7, 3.3], look: [10, 0.5, -3.3], seats: [{ at: [6.25, -3.5], y: 0.08 }, { at: [13.75, -3.5], y: 0.08 }] },
  slots0: slot(0), slots1: slot(1), slots2: slot(2), slots3: slot(3), slots4: slot(4),
  rocket: { name: "Comet", act: "Ride the comet", at: ROCKET, near: 4.2, ...shown(ROCKET, 3, [-1.3, 1.3, -2.6, 2.6, 0], 9.2, 3.4, 2.4) },
  wheel: { name: "Lucky wheel", act: "Spin the lucky wheel", at: LUCKY, near: 4, ...shown(LUCKY, 2.4, [-2, 2, -3, 3], 6.6, 3.1, 2.5) },
  plinko: { name: "Star drop", act: "Drop a star", at: STARS, near: 3.8, ...shown(STARS, 2.2, [-2.1, 2.1, -3, 3], 6.2, 3, 2.55) },
  mines: { name: "Crystal cave", act: "Look for crystals", at: CAVE, near: 3.7, ...shown(CAVE, 2, [-1.9, 1.9, -2.8, 2.8], 4.4, 4.6, 0.9) },
  shop: { name: "Hat shop", act: "Look around the shop", at: SHOP, near: 4.4, ...facing(SHOP, 3.5, 2.9, 1.75) },
  fountain: { name: "Coin fountain", act: "Reach into the fountain", at: FOUNTAIN, near: 4.0, ...facing(FOUNTAIN, 2.9, 3.6, 1.2) },
  home: { name: "Way home", act: "Back to the chat", at: HOME, near: 2.6, seats: [{ at: [0, 15.4], y: 0 }], eye: [0, 3.4, 9], look: [0, 2, 17] },
};
export const STATION_KEYS = Object.keys(STATIONS) as StationKey[];
/** What nobody walks through. */
export const SOLID: [number, number, number][] = [
  [...WHEEL_AT, 3.0], [BJ[0], BJ[1] + 0.5, 2.75], [...DICE, 2.9], [...SHOP, 2.6], [...FOUNTAIN, 2.3], [...ROCKET, 1.9], [...LUCKY, 1.35], [...STARS, 1.35], [...CAVE, 1.4], [-2.3, 16.6, 0.8], [2.3, 16.6, 0.8],
  ...[0, 1, 2, 3, 4].map((i): [number, number, number] => [...STATIONS[`slots${i}` as StationKey].at, 1.05]),
];
export const EMOTES = { wave: "👋", laugh: "😂", heart: "💜", wow: "😮", cry: "😭", party: "🎉" } as const;
export type Emote = keyof typeof EMOTES;
