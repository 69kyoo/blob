/** Who people play as. The database checks the same list: private.valid_decor. */
export const FIGURES = { kage: "Kage", vex: "Vex", nova: "Nova", hex: "Hex", fang: "Fang", rook: "Rook" } as const;
export type FigureKey = keyof typeof FIGURES;
export const FIGURE_KEYS = Object.keys(FIGURES) as FigureKey[];
export const ABOUT_FIGURE: Record<FigureKey, string> = { kage: "Masked swordsman", vex: "Screen for a face", nova: "Pilot from far up", hex: "Witch with horns", fang: "Half wolf", rook: "Knight in full plate" };
/** Whoever hasn't picked one gets the same one everywhere, by their id. */
export function figureOf(p: { id: string; decor?: { figure?: string } } | undefined | null): FigureKey {
  const own = p?.decor?.figure; if (own && own in FIGURES) return own as FigureKey;
  let h = 7; for (const ch of p?.id ?? "") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FIGURE_KEYS[((h ^ (h >>> 11)) >>> 0) % FIGURE_KEYS.length]!;
}
