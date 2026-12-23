import { AURAS, type AuraKey } from "@/lib/auras";

// Colours as light: what the shaders count with.
export type RGB = [number, number, number];
export const lin = (hex: string): RGB => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((x) => x ** 2.2) as RGB; };
export type Colours = { core: RGB; mid: RGB; edge: RGB };
const known = new Map<AuraKey, Colours>();
export const colours = (k: AuraKey): Colours => { let c = known.get(k); if (!c) { const a = AURAS[k] ?? AURAS.violet; known.set(k, (c = { core: lin(a.core), mid: lin(a.mid), edge: lin(a.edge) })); } return c; };
