import type { CSSProperties } from "react";
import { AURAS, type AuraKey } from "./auras";
/** Hands somebody's colour to everything inside; what it becomes there is decided in globals.css. */
export function toneOf(aura: AuraKey | undefined): CSSProperties { const a = AURAS[aura ?? "violet"] ?? AURAS.violet; return { "--core": a.core, "--edge": aura === "prism" ? "#F29BFF" : a.edge } as CSSProperties; }
