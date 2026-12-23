/** Everything the shop sells. Names, prices and how many exist come from the database. */
export const HATS = ["party", "cap", "bow", "flower", "horns", "propeller", "wizard", "tophat", "antlers", "halo", "saturn", "crown"] as const;
export const TRAILS = ["sparks", "bubbles", "petals", "coins", "comet"] as const;
export type HatKey = (typeof HATS)[number];
export type TrailKey = (typeof TRAILS)[number];
export const THING_NAMES: Record<HatKey | TrailKey, string> = {
  party: "Party hat", cap: "Mushroom cap", bow: "Big bow", flower: "Lily", horns: "Little horns", propeller: "Propeller cap", wizard: "Star wizard", tophat: "High roller",
  antlers: "Crystal antlers", halo: "Halo", saturn: "Saturn ring", crown: "The crown", sparks: "Sparks", bubbles: "Bubbles", petals: "Petals", coins: "Golden trail", comet: "Comet tail",
};
export const isHat = (k: string): k is HatKey => (HATS as readonly string[]).includes(k);
