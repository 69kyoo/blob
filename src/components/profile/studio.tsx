"use client";
import { useId, type CSSProperties, type ReactNode } from "react";
import { motion } from "motion/react";
import { Dices } from "lucide-react";
import { Button, Field, cx, springy } from "@/components/ui";
import { PLACES, SKIES, type Place, type Sky } from "@/components/world/places";
import { BUDDIES, EFFECTS, LETTERS, LIMITS, RINGS, TINTS, goodLink, tidy, tintOf, type Decor } from "@/lib/decor";
import { Name, type Shown } from "./portrait";
import { Ring } from "./ring";

type Props = { value: Decor; onChange: (patch: Decor) => void; of: Shown; disabled?: boolean };
const keysOf = <T extends object>(o: T) => Object.keys(o) as (keyof T & string)[];

/** A set of things to put on. The first one takes it off again. */
function Options<T extends string>({ label, value, all, onChange, disabled, wide, none = "None", children }: {
  label: string; value: T | undefined; all: Record<T, string | { name: string }>; onChange: (v: T | undefined) => void; disabled?: boolean; wide?: boolean; none?: string; children: (v: T | undefined) => ReactNode;
}) {
  const name = useId();
  return (
    <fieldset className="grid min-w-0 gap-2" disabled={disabled}>
      <legend className="mb-2 w-full text-center text-sm text-soft">{label}</legend>
      <div className={cx("grid gap-1.5", wide ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-3 sm:grid-cols-5")}>
        {[undefined, ...keysOf(all)].map((k) => {
          const on = value === k, o = k && all[k];
          return (
            <label key={k ?? ""} className={cx("relative grid cursor-pointer select-none content-between justify-items-center gap-2 rounded-3xl px-1.5 pb-2.5 pt-3 text-center text-sm transition-colors duration-300 has-focus-visible:outline-2 has-focus-visible:outline-accent has-disabled:cursor-default has-disabled:opacity-50", on ? "font-medium text-ink" : "text-soft hover:bg-veil hover:text-ink")}>
              <input type="radio" name={name} className="sr-only" checked={on} onChange={() => onChange(k)} />
              {on && <motion.span aria-hidden layoutId={name} transition={springy} className="solid absolute inset-0 rounded-3xl bg-press" />}
              <span aria-hidden className={cx("relative grid w-full place-items-center", wide ? "min-h-10" : "min-h-16")}>{children(k)}</span>
              <span className="relative">{typeof o === "object" ? o.name : o || none}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
const Off = () => <span className="block size-9 rounded-full border-2 border-dashed border-line" />;

export function AboutParts({ value, onChange, disabled }: Omit<Props, "of">) {
  const bad = !!value.link?.trim() && !goodLink(tidy(value).link ?? "");
  const text = (k: keyof typeof LIMITS) => ({ value: value[k] ?? "", maxLength: LIMITS[k], disabled, onChange: (e: { target: { value: string } }) => onChange({ [k]: e.target.value }) });
  return (
    <>
      <Field label="Status" placeholder="What are you up to?" autoComplete="off" {...text("status")} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Pronouns" autoComplete="off" {...text("pronouns")} />
        <Field label="Where you are" autoComplete="off" {...text("place")} />
      </div>
      <Field label="Link" type="url" inputMode="url" placeholder="https://" autoComplete="off" autoCapitalize="none" spellCheck={false} error={bad ? "Use a web address that starts with https://" : null} {...text("link")} />
    </>
  );
}

export function LightParts({ value, onChange, disabled }: Omit<Props, "of">) {
  return (
    <Options label="Second colour, for your name and what surrounds you" none="Match" value={value.tint} all={TINTS} disabled={disabled} onChange={(tint) => onChange({ tint })}>
      {(k) => k ? <span className="block size-11 rounded-full shadow-[inset_0_-4px_8px_rgb(40_0_70/0.35),inset_0_3px_4px_rgb(255_255_255/0.6)]" style={{ background: `radial-gradient(circle at 35% 28%, ${TINTS[k].light}, ${TINTS[k].mid} 62%)` }} /> : <Off />}
    </Options>
  );
}

export function StyleParts({ value, onChange, of, disabled }: Props) {
  const { mid, light } = tintOf({ aura: of.aura, decor: value });
  const word = of.display_name.trim().split(/\s+/)[0]!.slice(0, 9);
  return (
    <>
      <Options label="Around your picture" value={value.ring} all={RINGS} disabled={disabled} onChange={(ring) => onChange({ ring })}>
        {(k) => k ? <span className="relative my-2 block size-9"><Ring kind={k} half="back" mid={mid} light={light} still={value.ring !== k} /><span className="absolute inset-[8%] rounded-full" style={{ background: `radial-gradient(circle at 40% 30%, ${light}, ${mid})` }} /><Ring kind={k} half="front" mid={mid} light={light} still={value.ring !== k} /></span> : <Off />}
      </Options>
      <Options label="Companion" value={value.buddy} all={BUDDIES} disabled={disabled} onChange={(buddy) => onChange({ buddy })}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {(k) => k ? <img src={`/buddies/${k}.webp`} alt="" loading="lazy" draggable={false} className={cx("size-16", value.buddy === k && "buddy")} /> : <Off />}
      </Options>
      <Options wide label="Name" none="Plain" value={value.letters} all={LETTERS} disabled={disabled} onChange={(letters) => onChange({ letters })}>
        {(k) => <Name letters={k} mid={mid} light={light} className="max-w-full overflow-visible whitespace-nowrap px-1 text-xl text-ink">{word}</Name>}
      </Options>
    </>
  );
}

const scenes: Record<Sky, string> = {
  starlight: "radial-gradient(circle at 30% 30%, #fff 0 1px, transparent 1.6px), radial-gradient(circle at 70% 22%, #fff 0 1px, transparent 1.6px), radial-gradient(circle at 55% 55%, #fff 0 1px, transparent 1.6px), linear-gradient(#0a0325, #3b1a78)",
  aurora: "radial-gradient(80% 60% at 35% 40%, #3df0c0aa, transparent), radial-gradient(60% 60% at 75% 30%, #b45cffaa, transparent), linear-gradient(#0a0325, #241055)",
  meteors: "linear-gradient(125deg, transparent 46%, #fff 49%, transparent 52%), linear-gradient(125deg, transparent 66%, #e2b8ff 68%, transparent 70%), linear-gradient(#0a0325, #2c1262)",
  moonrise: "radial-gradient(circle at 60% 55%, #fdf3ff 0 26%, #c9a6ff55 30%, transparent 62%), linear-gradient(#0a0325, #43207f)",
  dusk: "linear-gradient(#4a2a94, #d95c8f 62%, #ffa678)", day: "linear-gradient(#7d78f0, #e9c1f6 70%, #ffd3e4)",
};
export function WorldParts({ value, onChange, disabled }: Omit<Props, "of">) {
  return (
    <>
      <Options<Place> wide label="Where people meet you" none="Anywhere" value={value.scene} all={PLACES} disabled={disabled} onChange={(scene) => onChange({ scene })}>
        {(k) => k ? <span className="block h-14 w-full rounded-2xl bg-cover bg-center" style={{ backgroundImage: `url(/world/${k}.webp)` }} /> : <Off />}
      </Options>
      <Options<Sky> wide label="Sky" none="Their own" value={value.sky} all={SKIES} disabled={disabled} onChange={(sky) => onChange({ sky })}>
        {(k) => k ? <span className="block h-10 w-full rounded-2xl" style={{ background: scenes[k] } as CSSProperties} /> : <Off />}
      </Options>
      <Options wide label="In the air" none="Nothing" value={value.effect} all={EFFECTS} disabled={disabled} onChange={(effect) => onChange({ effect })}>
        {(k) => <span className="text-xl leading-none">{k ? { stars: "✦", fireflies: "✺", petals: "❀", snow: "❄", bubbles: "◌", hearts: "♥" }[k] : "–"}</span>}
      </Options>
    </>
  );
}

const any = <T extends object>(o: T) => { const k = keysOf(o); return k[Math.floor(Math.random() * k.length)] as keyof T; };
/** Keeps the words and rolls everything else. */
export function Surprise({ onChange, disabled }: { onChange: (patch: Decor) => void; disabled?: boolean }) {
  return (
    <Button look="quiet" size="sm" className="w-auto!" disabled={disabled} onClick={() => onChange({ tint: any(TINTS), ring: any(RINGS), buddy: any(BUDDIES), letters: any(LETTERS), scene: any(PLACES), sky: any(SKIES), effect: any(EFFECTS) })}>
      <Dices aria-hidden className="size-4.5" />Surprise me
    </Button>
  );
}
