import { AURAS, type AuraKey } from "./auras";
import type { FigureKey } from "./figures";
import type { Place, Sky } from "@/components/world/places";

// Everything a member can do with their profile. The database checks the same lists: private.valid_decor.
export const RINGS = { halo: "Halo", orbit: "Orbit", petals: "Petals", flame: "Flame", crown: "Crown", ice: "Ice", bubbles: "Bubbles", stars: "Stars" } as const;
export const LETTERS = { glow: "Glow", blend: "Blend", carved: "Carved", round: "Round", wave: "Wave", chrome: "Chrome" } as const;
export const EFFECTS = { stars: "Shooting stars", fireflies: "Fireflies", petals: "Petals", snow: "Snow", bubbles: "Bubbles", hearts: "Hearts" } as const;
export const BUDDIES = { jelly: "Jelly", ghost: "Boo", cat: "Mochi", star: "Twinkle", moon: "Luna", shroom: "Morel", dragon: "Pebble", comet: "Zip" } as const;
/** Second colour: `light` is for letters, `mid` for what glows. */
export const TINTS = {
  violet: { name: "Violet", mid: AURAS.violet.mid, light: "#E9C2FF" }, orchid: { name: "Orchid", mid: AURAS.orchid.mid, light: "#FAC6FF" },
  magenta: { name: "Magenta", mid: AURAS.magenta.mid, light: "#FFC0EE" }, rose: { name: "Rose", mid: AURAS.rose.mid, light: "#FFC6DD" },
  indigo: { name: "Indigo", mid: "#8E6BFF", light: "#D3C6FF" }, dusk: { name: "Dusk", mid: "#FF8A7A", light: "#FFCFC2" },
  gold: { name: "Gold", mid: "#FFB733", light: "#FFE6A3" }, mint: { name: "Mint", mid: "#2FE6B5", light: "#BFFFE9" }, ice: { name: "Ice", mid: "#63BEFF", light: "#CDEBFF" },
} as const;
export type Ring = keyof typeof RINGS; export type Letters = keyof typeof LETTERS; export type Effect = keyof typeof EFFECTS; export type Buddy = keyof typeof BUDDIES; export type Tint = keyof typeof TINTS;
export type Decor = {
  status?: string; pronouns?: string; place?: string; link?: string;
  scene?: Place; sky?: Sky; ring?: Ring; letters?: Letters; effect?: Effect; buddy?: Buddy; tint?: Tint;
  /** Who they play as. */ figure?: FigureKey;
};
export const LIMITS = { status: 60, pronouns: 24, place: 40, link: 120 } as const;

/** Their second colour, or a light one from their aura. */
export function tintOf(p: { aura: AuraKey; decor?: Decor } | undefined): { mid: string; light: string } {
  const t = p?.decor?.tint;
  if (t && t in TINTS) return TINTS[t];
  const a = p?.aura ?? "violet";
  return a in TINTS ? TINTS[a as Tint] : a === "prism" ? { mid: "#FF7AC8", light: "#FFD9C2" } : { mid: "#B04DFF", light: "#F2C4FF" };
}
/** Trims, drops what is empty and lets a bare address start with https. */
export function tidy(d: Decor): Decor {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(d)) if (typeof v === "string" && v.trim()) out[k] = v.trim();
  if (out.link && !/^[a-z][a-z0-9+.-]*:/i.test(out.link)) out.link = `https://${out.link}`;
  return out as Decor;
}
export const goodLink = (link: string) => link.length <= LIMITS.link && /^https:\/\/[^\s/@:]+\.[^\s/@:]+(\/\S*)?$/.test(link);
export const sameDecor = (a: Decor, b: Decor) => { const x = tidy(a), y = tidy(b), keys = new Set([...Object.keys(x), ...Object.keys(y)]) as Set<keyof Decor>; return [...keys].every((k) => x[k] === y[k]); };
