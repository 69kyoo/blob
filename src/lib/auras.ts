export type AuraKey = "violet" | "orchid" | "magenta" | "rose" | "indigo" | "dusk" | "prism" | "eclipse";
export type AuraForm = "calm" | "drift" | "pulse";

/** core: the saturated heart. mid: where it turns. edge: the colour it dissolves through. */
export type Aura = { name: string; core: string; mid: string; edge: string; vip?: true };

export const AURAS: Record<AuraKey, Aura> = {
  violet: { name: "Violet", core: "#B400FF", mid: "#C22BFF", edge: "#E08CFF" },
  orchid: { name: "Orchid", core: "#C800E8", mid: "#E03DFF", edge: "#F5A3FF" },
  magenta: { name: "Magenta", core: "#E600B8", mid: "#FF3DCB", edge: "#FFA6E8" },
  rose: { name: "Rose", core: "#F0047F", mid: "#FF4DA0", edge: "#FFB3D6" },
  indigo: { name: "Indigo", core: "#5B1BFF", mid: "#7D4DFF", edge: "#BCA6FF" },
  dusk: { name: "Dusk", core: "#6A00B8", mid: "#B0189E", edge: "#F58CC8" },
  prism: { name: "Prism", core: "#7A1BFF", mid: "#FF2FD0", edge: "#FFB56B", vip: true },
  eclipse: { name: "Eclipse", core: "#2A0050", mid: "#8A00D4", edge: "#FF7AE0", vip: true },
};
export const FORMS: Record<AuraForm, string> = { calm: "Calm", drift: "Drifting", pulse: "Pulsing" };
