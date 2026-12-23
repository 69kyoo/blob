type V3 = [number, number, number];
export type Place = "pier" | "lake" | "shore" | "tree" | "camp" | "observatory" | "isles" | "valley";
/** The casino's island, high over the lake, and where the camera first looks at it. */
export const ISLAND: V3 = [-34, 40, -34];
export const CASINO: { eye: V3; look: V3 } = { eye: [-34, 48, -14], look: [-34, 42, -34] };
export type Stop = Place | "casino";
/** Where the camera stands and what it looks at. Named after what is there. */
export const PLACES: Record<Place, { name: string; eye: V3; look: V3 }> = {
  pier: { name: "The pier", eye: [0, 5.5, 48], look: [0, 11, -6] },
  lake: { name: "The lake", eye: [-7, 9, 37], look: [3, 14.5, -14] },
  shore: { name: "Mushroom shore", eye: [15, 3.4, 22], look: [-15, 9.5, -22] },
  tree: { name: "The great tree", eye: [-10, 5, 19], look: [0, 10.5, -6] },
  camp: { name: "The camp", eye: [-27, 4.6, 4], look: [-49, 7.5, -11] },
  observatory: { name: "The observatory", eye: [15, 8.5, -3], look: [43, 17, -31] },
  isles: { name: "Between the islands", eye: [-4, 25, 24], look: [2, 26, -34] },
  valley: { name: "Above the valley", eye: [-18, 27, 58], look: [2, 12, -10] },
};

export type Sky = "starlight" | "aurora" | "meteors" | "moonrise" | "dusk" | "day";
/** `every`: seconds between shooting stars. `size`: the moon's radius in radians. */
export const SKIES: Record<Sky, { name: string; night: number; dusk: number; aurora: number; milky: number; every: number; size: number; moon: V3 }> = {
  starlight: { name: "Starlight", night: 1, dusk: 0, aurora: 0.5, milky: 1, every: 3.6, size: 0.055, moon: [0.42, 0.42, -0.8] },
  aurora: { name: "Northern lights", night: 1, dusk: 0, aurora: 1.5, milky: 0.55, every: 7, size: 0.04, moon: [0.6, 0.55, -0.7] },
  meteors: { name: "Meteor shower", night: 1, dusk: 0, aurora: 0.12, milky: 1.25, every: 0.55, size: 0.03, moon: [-0.7, 0.4, -0.5] },
  moonrise: { name: "Moonrise", night: 1, dusk: 0, aurora: 0.1, milky: 0.7, every: 6, size: 0.17, moon: [0.42, 0.3, -0.84] },
  dusk: { name: "Dusk", night: 0.3, dusk: 1, aurora: 0, milky: 0.4, every: 9, size: 0.045, moon: [0.52, 0.42, -0.74] },
  day: { name: "Daylight", night: 0, dusk: 0, aurora: 0, milky: 0, every: 9, size: 0.045, moon: [0.52, 0.46, -0.74] },
};
