import { clip, type Key, type Part, pose, type Pose, REST } from "./figure";

// The play weapons: how each is held, how it strikes, and what its great move does. Only numbers and rules live here.
export type WeaponKey = "fists" | "katana" | "hammer" | "scythe";
export type Move = {
  /** How long it takes, when it lands, and from when to when the weapon leaves a trail. */
  long: number; hit: number; trail: [number, number];
  /** How far it reaches, how wide (half an angle), what it takes, how far it carries the one who strikes. */
  reach: number; wide: number; dmg: number; lunge: number;
  /** The last of a row: it throws people off their feet. */
  launch?: boolean; slam?: boolean;
  keys: Key[];
};
export type Weapon = { name: string; great: string; /** Where the left hand holds on, along the weapon from the right hand. */ grip: number; /** From where to where the edge runs. */ edge: [number, number]; stance: Part; moves: Move[]; finale: Move; keep: Part };
export const FULL = 100, RANGE = 8;

const guard: Part = { y: -0.07, tx: 0.16, ty: -0.42, hx: -0.12, hy: 0.36, lg: 0.42, lk: 0.42, rg: -0.32, rk: 0.4, rgo: 0.12, lgo: 0.06 };
const lunge: Part = { y: -0.17, lg: 0.92, lk: 0.7, rg: -0.72, rk: 0.22, tx: 0.3, hx: -0.22 };
const cut = (x: number, y: number, z: number, bx: number, by: number, bz: number, two = 1): Part => ({ rh: 1, rhx: x, rhy: y, rhz: z, bx, by, bz, two });
const fist = (r: [number, number, number], l: [number, number, number]): Part => ({ rh: 1, lh: 1, rhx: r[0], rhy: r[1], rhz: r[2], lhx: l[0], lhy: l[1], lhz: l[2] });

const boxer: Part = { ...guard, ty: -0.3, hy: 0.25, ...fist([-0.17, -0.06, 0.27], [0.15, -0.03, 0.36]) };
const swordsman: Part = { ...guard, ...cut(-0.15, -0.3, 0.27, 0.12, 0.72, 0.62) };
const smith: Part = { ...guard, ty: -0.5, hy: 0.45, ...cut(-0.2, -0.26, 0.16, -0.5, 0.62, -0.5) };
const reaper: Part = { ...guard, ty: -0.55, hy: 0.5, ...cut(-0.16, -0.24, 0.3, 0.72, 0.42, 0.4) };

/** The same row of motions for every blade: from the right down, back across, up from below, and round. */
export const WEAPONS: Record<WeaponKey, Weapon> = {
  fists: {
    name: "Star fists", great: "Big bang", grip: 0, edge: [0.02, 0.16], stance: boxer, keep: {},
    moves: [
      { long: 0.3, hit: 0.1, trail: [0.03, 0.14], reach: 1.9, wide: 0.9, dmg: 8, lunge: 0.5, keys: [[0, boxer], [0.045, { ...boxer, ty: 0.25, ...fist([-0.2, -0.06, 0.2], [0.2, -0.05, 0.1]) }, 1], [0.1, { ...lunge, ty: -0.75, hy: 0.6, ...fist([-0.2, -0.04, 0.2], [0.1, -0.02, 0.6]) }, 2], [0.17, { ...lunge, ty: -0.75, hy: 0.6, ...fist([-0.2, -0.04, 0.2], [0.1, -0.02, 0.6]) }], [0.3, boxer]] },
      { long: 0.32, hit: 0.11, trail: [0.04, 0.16], reach: 1.9, wide: 0.9, dmg: 9, lunge: 0.5, keys: [[0, boxer], [0.05, { ...boxer, ty: -0.8, hy: 0.7, ...fist([-0.28, -0.08, 0.02], [0.14, -0.02, 0.32]) }, 1], [0.11, { ...lunge, ty: 0.85, hy: -0.7, ...fist([-0.08, 0, 0.6], [0.2, -0.04, 0.2]) }, 2], [0.19, { ...lunge, ty: 0.85, hy: -0.7, ...fist([-0.08, 0, 0.6], [0.2, -0.04, 0.2]) }], [0.32, boxer]] },
      { long: 0.36, hit: 0.13, trail: [0.05, 0.2], reach: 1.9, wide: 1.1, dmg: 10, lunge: 0.4, keys: [[0, boxer], [0.06, { ...boxer, ty: 0.95, hy: -0.7, ...fist([-0.18, -0.02, 0.24], [0.42, -0.02, 0.0]) }, 1], [0.13, { ...lunge, ty: -0.95, hy: 0.7, tz: 0.12, ...fist([-0.2, -0.02, 0.2], [-0.12, 0.02, 0.5]) }, 2], [0.22, { ...lunge, ty: -1.1, hy: 0.8, tz: 0.12, ...fist([-0.2, -0.02, 0.2], [-0.2, 0.02, 0.44]) }], [0.36, boxer]] },
      { long: 0.62, hit: 0.24, trail: [0.12, 0.34], reach: 2.1, wide: 1.2, dmg: 18, lunge: 0.7, launch: true, keys: [[0, boxer], [0.14, { ...guard, y: -0.32, ty: -0.95, hy: 0.8, lk: 1.15, rk: 1.15, lg: 0.85, rg: 0.35, tx: 0.45, ...fist([-0.3, -0.5, 0.05], [0.15, 0.0, 0.3]) }, 1], [0.24, { y: 0.16, ty: 0.7, tx: -0.2, hx: -0.3, hy: -0.4, lg: 1.0, lk: 1.4, rg: -0.12, rk: 0.05, ...fist([-0.06, 0.5, 0.26], [0.26, -0.3, 0.1]) }, 2], [0.38, { y: 0.2, ty: 0.8, tx: -0.24, hx: -0.3, hy: -0.4, lg: 0.9, lk: 1.3, rg: -0.2, rk: 0.1, ...fist([-0.06, 0.52, 0.22], [0.26, -0.3, 0.1]) }], [0.62, boxer]] },
    ],
    finale: { long: 6.6, hit: 4.75, trail: [9, 9], reach: RANGE, wide: 4, dmg: 100, lunge: 0, launch: true, keys: [
      [0, boxer], [0.45, { y: -0.16, tx: 0.2, hx: -0.1, lg: 0.5, lk: 0.6, rg: -0.4, rk: 0.6, rs: -0.4, ls: -0.4, ro: 0.75, lo: 0.75, re: 0.3, le: 0.3 }, 2], [1.25, { y: -0.12, tx: 0.1, ty: -0.4, hx: -0.35, hy: 0.3, lg: 0.45, lk: 0.5, rg: -0.35, rk: 0.4, ls: -0.3, lo: 0.6, le: 0.4, rh: 1, rhx: -0.26, rhy: 0.1, rhz: 0.44 }, 1],
      [1.9, { y: 0.01, tx: -0.14, ty: -0.25, hx: -0.4, hy: 0.15, lg: 0.12, rg: -0.1, ls: -0.35, lo: 0.5, le: 0.35, rh: 1, rhx: -0.3, rhy: 0.49, rhz: 0.1 }, 1], [2.3, { y: 0.02, tx: -0.2, ty: -0.3, hx: -0.42, hy: 0.2, lg: 0.14, rg: -0.14, ls: -0.4, lo: 0.6, le: 0.3, rh: 1, rhx: -0.3, rhy: 0.5, rhz: 0.04 }, 0], [2.42, { ...lunge, ty: 0.75, hy: -0.6, ls: -0.7, lo: 0.6, le: 0.4, rh: 1, rhx: -0.06, rhy: 0.02, rhz: 0.6 }, 2],
      [2.85, { ...lunge, ty: 0.75, hy: -0.6, ls: -0.7, lo: 0.6, le: 0.4, rh: 1, rhx: -0.06, rhy: 0.02, rhz: 0.6 }], [3.2, { rs: 0.1, ls: 0.1, ro: 1.5, lo: 1.5, re: 0.08, le: 0.08, hx: -0.3, tx: -0.08, rgo: 0.16, lgo: 0.16, y: -0.01 }, 1], [4.25, { rs: 0.1, ls: 0.1, ro: 1.62, lo: 1.62, re: 0.05, le: 0.05, hx: -0.36, tx: -0.14, rgo: 0.18, lgo: 0.18, y: 0 }, 0],
      [4.6, { rs: 0.3, ro: 1.15, re: 0.3, ls: 0.1, lo: 0.4, le: 0.4, ty: 0.25, hx: -0.15, rgo: 0.18, lgo: 0.18, y: -0.03, rh: 1, rhx: -0.3, rhy: 0.04, rhz: 0.44 }, 1], [4.74, { rs: 0.3, ls: 0.1, lo: 0.4, le: 0.4, ty: -0.15, tx: 0.12, rgo: 0.2, lgo: 0.2, y: -0.07, rk: 0.2, lk: 0.2, rh: 1, rhx: -0.2, rhy: -0.12, rhz: 0.24 }, 2], [6.0, { hx: 0.05, rgo: 0.1, lgo: 0.1, lo: 0.2, ro: 0.2 }], [6.6, boxer]] },
  },
  katana: {
    name: "Night blade", great: "A thousand cuts", grip: -0.15, edge: [0.22, 1.12], stance: swordsman, keep: { w: 1.9 },
    moves: [
      { long: 0.4, hit: 0.14, trail: [0.08, 0.22], reach: 2.4, wide: 1.1, dmg: 11, lunge: 0.7, keys: [[0, swordsman], [0.08, { ...guard, y: -0.03, ty: -1.0, hy: 0.9, ...cut(-0.34, 0.2, 0.02, -0.35, 0.62, -0.7) }, 1], [0.135, { ...lunge, ty: -0.1, ...cut(-0.06, 0.02, 0.46, -0.12, 0.35, 0.93) }, 0], [0.2, { ...lunge, ty: 0.85, hy: -0.6, ...cut(0.24, -0.28, 0.3, 0.86, -0.42, 0.1) }, 2], [0.28, { ...lunge, ty: 0.92, hy: -0.65, ...cut(0.25, -0.3, 0.27, 0.86, -0.46, 0.0) }], [0.4, swordsman]] },
      { long: 0.4, hit: 0.14, trail: [0.08, 0.22], reach: 2.4, wide: 1.1, dmg: 11, lunge: 0.7, keys: [[0, swordsman], [0.08, { ...lunge, y: -0.12, ty: 1.0, hy: -0.75, ...cut(0.25, -0.12, 0.22, 0.8, 0.1, -0.5) }, 1], [0.135, { ...lunge, ty: 0.1, ...cut(-0.02, -0.08, 0.48, 0.2, 0.0, 1) }, 0], [0.2, { ...lunge, ty: -0.9, hy: 0.75, ...cut(-0.38, -0.06, 0.24, -0.95, 0.1, 0.0) }, 2], [0.28, { ...lunge, ty: -0.98, hy: 0.8, ...cut(-0.4, -0.06, 0.2, -0.93, 0.12, -0.12) }], [0.4, swordsman]] },
      { long: 0.42, hit: 0.15, trail: [0.09, 0.24], reach: 2.4, wide: 1.0, dmg: 13, lunge: 0.6, keys: [[0, swordsman], [0.09, { ...guard, y: -0.24, ty: -0.85, hy: 0.7, lk: 0.9, rk: 0.85, lg: 0.75, tx: 0.42, ...cut(-0.34, -0.42, 0.02, -0.4, -0.72, -0.4) }, 1], [0.15, { ...lunge, ty: -0.05, ...cut(-0.06, -0.24, 0.46, 0, -0.25, 1) }, 0], [0.22, { y: 0.03, tx: -0.16, ty: 0.55, hx: -0.2, hy: -0.35, lg: 0.45, lk: 0.2, rg: -0.45, rk: 0.1, ...cut(0.14, 0.4, 0.26, 0.42, 0.95, -0.1) }, 2], [0.31, { y: 0.03, tx: -0.18, ty: 0.6, hx: -0.2, hy: -0.35, lg: 0.45, lk: 0.2, rg: -0.45, rk: 0.1, ...cut(0.15, 0.42, 0.22, 0.45, 0.95, -0.25) }], [0.42, swordsman]] },
      { long: 0.72, hit: 0.3, trail: [0.12, 0.42], reach: 2.7, wide: 3.2, dmg: 20, lunge: 0.9, launch: true, keys: [[0, swordsman], [0.12, { ...guard, y: -0.22, ty: -1.1, hy: 0.9, lk: 0.9, rk: 0.8, lg: 0.7, ...cut(-0.4, -0.1, 0.1, -0.95, 0.05, -0.25) }, 1], [0.42, { y: 0.16, ry: Math.PI * 2, tx: 0.12, ty: 0.25, lg: 0.5, lk: 1.15, rg: -0.3, rk: 0.9, ...cut(-0.16, -0.08, 0.46, -0.72, -0.05, 0.7) }, 1], [0.54, { ...lunge, y: -0.24, ry: Math.PI * 2, ty: 0.7, hy: -0.5, ...cut(0.2, -0.2, 0.34, 0.95, -0.12, 0.2) }, 2], [0.72, { ...swordsman, ry: Math.PI * 2 }]] },
    ],
    finale: { long: 5.0, hit: 3.35, trail: [0.98, 1.2], reach: RANGE, wide: 4, dmg: 100, lunge: 0, launch: true, keys: [
      [0, swordsman], [0.4, { ...guard, y: -0.26, tx: 0.55, ty: 0.75, hx: -0.4, hy: -0.7, lk: 1.05, lg: 0.95, rk: 0.7, rg: -0.55, ...cut(0.26, -0.36, 0.2, 0.55, -0.3, -0.85, 0), lh: 1, lhx: 0.26, lhy: -0.42, lhz: 0.08 }, 2], [1.0, { ...guard, y: -0.29, tx: 0.6, ty: 0.85, hx: -0.42, hy: -0.75, lk: 1.1, lg: 1.0, rk: 0.7, rg: -0.6, ...cut(0.26, -0.36, 0.18, 0.55, -0.3, -0.85, 0), lh: 1, lhx: 0.26, lhy: -0.42, lhz: 0.08 }, 0], [1.1, { ...lunge, ty: -1.0, hy: 0.8, ...cut(-0.42, 0.06, 0.24, -0.95, 0.2, 0.2, 0), ls: -0.8, lo: 0.5 }, 2],
      [2.75, { y: -0.2, tx: 0.24, ty: 0.3, hx: 0.12, lg: 0.75, lk: 0.8, rg: -0.5, rk: 0.5, ...cut(0.2, -0.16, 0.3, -0.5, 0.3, 0.8, 0), lh: 1, lhx: 0.27, lhy: -0.4, lhz: 0.1 }, 0], [3.2, { y: -0.2, tx: 0.24, ty: 0.42, hx: 0.16, lg: 0.75, lk: 0.8, rg: -0.5, rk: 0.5, ...cut(0.25, -0.3, 0.24, 0.5, -0.25, -0.85, 0), lh: 1, lhx: 0.27, lhy: -0.4, lhz: 0.1 }, 1], [3.32, { y: -0.21, tx: 0.26, ty: 0.44, hx: 0.24, lg: 0.75, lk: 0.8, rg: -0.5, rk: 0.5, ...cut(0.24, -0.35, 0.14, 0.5, -0.25, -0.85, 0), lh: 1, lhx: 0.27, lhy: -0.4, lhz: 0.1 }, 2], [4.4, { y: -0.21, tx: 0.26, ty: 0.44, hx: 0.24, lg: 0.75, lk: 0.8, rg: -0.5, rk: 0.5, ...cut(0.24, -0.35, 0.14, 0.5, -0.25, -0.85, 0), lh: 1, lhx: 0.27, lhy: -0.4, lhz: 0.1 }], [5.0, swordsman]] },
  },
  hammer: {
    name: "Meteor hammer", great: "Falling star", grip: 0.42, edge: [0.78, 1.18], stance: smith, keep: { w: 1.7 },
    moves: [
      { long: 0.62, hit: 0.26, trail: [0.17, 0.36], reach: 2.5, wide: 1.3, dmg: 17, lunge: 0.7, keys: [[0, smith], [0.17, { ...guard, ty: -1.15, hy: 1.0, y: -0.12, ...cut(-0.36, -0.14, -0.02, -0.5, 0.35, -0.85) }, 1], [0.26, { ...lunge, ty: 0.0, ...cut(-0.05, -0.2, 0.42, -0.1, -0.05, 1) }, 0], [0.35, { ...lunge, ty: 1.0, hy: -0.7, tz: -0.1, ...cut(0.22, -0.18, 0.3, 0.95, 0.12, -0.05) }, 2], [0.43, { ...lunge, ty: 1.08, hy: -0.75, ...cut(0.22, -0.16, 0.26, 0.9, 0.16, -0.25) }], [0.62, smith]] },
      { long: 0.62, hit: 0.26, trail: [0.17, 0.36], reach: 2.5, wide: 1.3, dmg: 17, lunge: 0.7, keys: [[0, smith], [0.17, { ...lunge, y: -0.12, ty: 1.1, hy: -0.8, ...cut(0.2, -0.16, 0.22, 0.75, 0.25, -0.6) }, 1], [0.26, { ...lunge, ty: 0.05, ...cut(-0.05, -0.16, 0.44, 0.1, 0.0, 1) }, 0], [0.35, { ...lunge, ty: -1.0, hy: 0.8, ...cut(-0.34, -0.1, 0.26, -0.95, 0.2, 0.0) }, 2], [0.43, { ...lunge, ty: -1.1, hy: 0.85, ...cut(-0.36, -0.08, 0.2, -0.9, 0.25, -0.25) }], [0.62, smith]] },
      { long: 0.95, hit: 0.46, trail: [0.34, 0.5], reach: 3.0, wide: 1.5, dmg: 28, lunge: 1.0, launch: true, slam: true, keys: [[0, smith], [0.22, { y: 0.06, tx: -0.36, hx: 0.1, lg: 0.5, lk: 1.0, rg: -0.35, rk: 0.7, ...cut(-0.08, 0.44, 0.0, 0.02, 0.35, -0.95) }, 1], [0.36, { y: 0.24, tx: -0.42, hx: 0.1, lg: 0.75, lk: 1.25, rg: -0.2, rk: 1.0, ...cut(-0.06, 0.46, -0.04, 0.02, 0.1, -1) }, 1], [0.42, { y: 0.06, tx: 0.2, lg: 0.75, lk: 0.9, rg: -0.4, rk: 0.6, ...cut(-0.05, 0.26, 0.42, 0, 0.75, 0.65) }, 0], [0.46, { y: -0.32, tx: 0.82, hx: -0.5, lg: 1.1, lk: 1.2, rg: -0.65, rk: 0.7, ...cut(-0.05, -0.26, 0.42, 0, 0.12, 1) }, 0], [0.7, { y: -0.32, tx: 0.84, hx: -0.5, lg: 1.1, lk: 1.2, rg: -0.65, rk: 0.7, ...cut(-0.05, -0.26, 0.42, 0, 0.12, 1) }], [0.95, smith]] },
    ],
    finale: { long: 5.6, hit: 3.2, trail: [2.95, 3.25], reach: RANGE, wide: 4, dmg: 100, lunge: 0, launch: true, slam: true, keys: [
      [0, smith], [0.4, { ...guard, y: -0.34, tx: 0.6, hx: -0.5, lk: 1.25, rk: 1.25, lg: 0.95, rg: 0.4, ...cut(-0.2, -0.3, 0.2, -0.3, -0.2, -0.95) }, 1], [0.6, { y: 0.05, tx: -0.1, hx: -0.4, rg: -0.1, lg: 0.8, lk: 1.4, ...cut(-0.1, 0.46, 0.12, 0, 1, 0.05) }, 2], [2.7, { y: 0.05, tx: -0.2, hx: -0.35, rg: -0.05, lg: 0.8, lk: 1.4, rk: 0.3, ...cut(-0.08, 0.48, 0.05, 0, 1, -0.05) }, 0], [2.95, { y: 0.05, tx: -0.5, hx: 0.3, rg: 0.5, rk: 1.4, lg: 0.8, lk: 1.4, ...cut(-0.06, 0.46, -0.1, 0, 0.2, -1) }, 1],
      [3.2, { y: -0.34, tx: 0.86, hx: -0.5, lg: 1.15, lk: 1.25, rg: -0.65, rk: 0.7, ...cut(-0.05, -0.28, 0.42, 0, 0.1, 1) }, 0], [4.7, { y: -0.34, tx: 0.86, hx: -0.4, lg: 1.15, lk: 1.25, rg: -0.65, rk: 0.7, ...cut(-0.05, -0.28, 0.42, 0, 0.1, 1) }], [5.6, smith]] },
  },
  scythe: {
    name: "Moon scythe", great: "Eclipse", grip: -0.44, edge: [0.55, 1.12], stance: reaper, keep: { w: 1.6 },
    moves: [
      { long: 0.5, hit: 0.2, trail: [0.12, 0.3], reach: 2.7, wide: 1.6, dmg: 13, lunge: 0.6, keys: [[0, reaper], [0.12, { ...guard, ty: -1.2, hy: 1.0, y: -0.12, ...cut(-0.32, -0.12, 0.12, -0.85, 0.2, -0.5) }, 1], [0.2, { ...lunge, ty: -0.1, ...cut(-0.1, -0.16, 0.44, -0.2, -0.05, 1) }, 0], [0.3, { ...lunge, ty: 1.05, hy: -0.75, ...cut(0.12, -0.2, 0.36, 0.95, -0.12, 0.05) }, 2], [0.36, { ...lunge, ty: 1.1, hy: -0.8, ...cut(0.12, -0.2, 0.34, 0.93, -0.1, -0.1) }], [0.5, reaper]] },
      { long: 0.5, hit: 0.2, trail: [0.12, 0.3], reach: 2.7, wide: 1.6, dmg: 13, lunge: 0.6, keys: [[0, reaper], [0.12, { ...lunge, y: -0.1, ty: 1.15, hy: -0.85, ...cut(0.1, 0.1, 0.3, 0.8, 0.4, -0.4) }, 1], [0.2, { ...lunge, ty: 0.05, ...cut(-0.06, 0.04, 0.44, 0.15, 0.25, 1) }, 0], [0.3, { ...lunge, y: -0.24, ty: -1.0, hy: 0.85, ...cut(-0.34, -0.3, 0.26, -0.9, -0.35, 0.1) }, 2], [0.36, { ...lunge, y: -0.24, ty: -1.05, hy: 0.85, ...cut(-0.35, -0.3, 0.24, -0.9, -0.35, -0.05) }], [0.5, reaper]] },
      { long: 0.95, hit: 0.34, trail: [0.12, 0.66], reach: 3.0, wide: 3.2, dmg: 24, lunge: 0.8, launch: true, keys: [[0, reaper], [0.13, { ...guard, y: -0.26, ty: -1.1, hy: 0.9, lk: 1, rk: 0.9, lg: 0.8, ...cut(-0.32, -0.12, 0.16, -0.95, 0.1, -0.2) }, 1], [0.4, { y: 0.2, ry: Math.PI * 2, tx: 0.1, ty: 0.1, lg: 0.45, lk: 1.2, rg: 0.1, rk: 1.2, ...cut(-0.2, -0.05, 0.44, -0.85, 0.02, 0.55) }, 0], [0.66, { ...lunge, y: -0.26, ry: Math.PI * 4, ty: 0.9, hy: -0.6, ...cut(0.1, -0.2, 0.38, 0.95, -0.15, 0.15) }, 1], [0.95, { ...reaper, ry: Math.PI * 4 }]] },
    ],
    finale: { long: 5.4, hit: 3.0, trail: [2.2, 2.65], reach: RANGE, wide: 4, dmg: 100, lunge: 0, launch: true, keys: [
      [0, reaper], [0.45, { y: 0.0, tx: -0.12, hx: -0.3, rgo: 0.18, lgo: 0.18, ...cut(-0.1, 0.44, 0.16, 0.2, 1, 0) }, 2], [1.95, { y: 0.03, tx: -0.2, hx: -0.4, rgo: 0.18, lgo: 0.18, ...cut(-0.08, 0.46, 0.1, 0, 1, 0) }, 0], [2.2, { ...guard, y: -0.3, ty: -1.25, hy: 1.0, lk: 1.1, rk: 1.0, lg: 0.9, ...cut(-0.34, -0.12, 0.06, -0.8, 0.12, -0.6) }, 1], [2.55, { ...lunge, y: -0.24, ry: Math.PI * 2, ty: 1.1, hy: -0.75, ...cut(0.12, -0.18, 0.34, 0.95, -0.08, -0.05) }, 2], [2.95, { ...lunge, y: -0.24, ry: Math.PI * 2, ty: 1.15, hy: -0.8, ...cut(0.12, -0.18, 0.32, 0.95, -0.06, -0.12) }],
      [3.6, { ry: Math.PI * 2, tx: 0.05, hx: 0.15, rgo: 0.12, lgo: 0.12, ...cut(-0.28, -0.12, 0.3, 0, 1, 0.05, 0), ls: 0, lo: 0.2 }, 1], [4.7, { ry: Math.PI * 2, tx: 0.05, hx: 0.15, rgo: 0.12, lgo: 0.12, ...cut(-0.28, -0.12, 0.3, 0, 1, 0.05, 0), ls: 0, lo: 0.2 }], [5.4, { ...reaper, ry: Math.PI * 2 }]] },
  },
};
export const WEAPON_KEYS = Object.keys(WEAPONS) as WeaponKey[];
/** The number of the great move in messages. */
export const GREAT = 9;
export const moveOf = (w: WeaponKey, n: number): Move | null => (n === GREAT ? WEAPONS[w].finale : WEAPONS[w].moves[n] ?? null);
export const strikePose = (w: WeaponKey, n: number, t: number): Pose => clip(moveOf(w, n)!.keys, REST, t);
export const stance = (w: WeaponKey, breath: number): Pose => { const p = pose(WEAPONS[w].stance); p.y += breath * 0.012; p.tx += breath * 0.02; p.rhy += breath * 0.014; p.lhy += breath * 0.012; return p; };

export type Spot = { x: number; z: number; a: number };
/** Whether someone stands where this blow goes. */
export function reached(m: Move, me: Spot, you: { x: number; z: number }, more = 0): boolean {
  const dx = you.x - me.x, dz = you.z - me.z, d = Math.hypot(dx, dz); if (d > m.reach + more) return false; if (d < 0.5 || m.wide > Math.PI) return true;
  return Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - me.a), Math.cos(Math.atan2(dx, dz) - me.a))) <= m.wide + more * 0.3;
}
/** Life after `s` seconds: it comes back by itself once nobody has hit for four of them. */
export const heal = (hp: number, since: number, dt: number) => (since > 4 && hp > 0 ? Math.min(FULL, hp + dt * 14) : hp);

/** What travels: a blow, how somebody is after one, or a dash. */
export type Blow = { k: "s"; w: number; n: number; x: number; z: number; a: number } | { k: "h"; by: string; hp: number; a: number; l?: 1; c?: 1 } | { k: "d"; a: number };
export const fitsBlow = (p: unknown): p is Blow => {
  const b = p as Record<string, unknown>, num = (x: unknown, m: number) => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= m;
  if (!b || typeof b !== "object" || !num(b.a, 60)) return false;
  if (b.k === "s") return num(b.x, 30) && num(b.z, 30) && Number.isInteger(b.w) && !!WEAPON_KEYS[b.w as number] && Number.isInteger(b.n) && !!moveOf(WEAPON_KEYS[b.w as number]!, b.n as number);
  if (b.k === "h") return typeof b.by === "string" && num(b.hp, FULL) && (b.hp as number) >= 0;
  return b.k === "d";
};
