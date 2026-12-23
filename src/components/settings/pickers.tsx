"use client";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ImagePlus, Trash2 } from "lucide-react";
import { Button, Dots, Segmented, cx, flow, springy } from "@/components/ui";
import { useApp } from "@/lib/app";
import { AURAS, FORMS, type AuraForm, type AuraKey } from "@/lib/auras";
import { db } from "@/lib/db";
import { BlobError, explain } from "@/lib/errors";
import { shrink, upload } from "@/lib/images";
import type { Profile, Theme } from "@/lib/types";

/** undefined: keep the stored picture. null: no picture. Otherwise a new one, not uploaded yet. */
export type Picture = { blob: Blob; url: string } | null | undefined;

/** Holds a picture that was chosen but not saved, and lets go of its object URL when it is replaced. */
export function usePicture() {
  const [picture, setPicture] = useState<Picture>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = useRef<string | null>(null);
  const turn = useRef(0);

  const put = useCallback((next: Picture) => {
    turn.current++;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = next?.url ?? null;
    setPicture(next);
    setBusy(false);
    setError(null);
  }, []);
  useEffect(() => () => {
    turn.current++;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
  }, []);

  /** Resolves to true once the picture is ready to preview. */
  const choose = useCallback(async (file: File) => {
    const mine = ++turn.current;
    setBusy(true);
    setError(null);
    try {
      const blob = await shrink(file);
      if (mine !== turn.current) return false;
      put({ blob, url: URL.createObjectURL(blob) });
      return true;
    } catch (e) {
      if (mine !== turn.current) return false;
      setBusy(false);
      setError(e instanceof BlobError && e.code === "invalid" ? "That file can't be used. Choose a PNG, JPEG, WebP, GIF or AVIF under 15 MB." : explain(e));
      return false;
    }
  }, [put]);
  return { picture, busy, error, choose, put };
}
export type PictureState = ReturnType<typeof usePicture>;

// A retry after a failed save reuses the upload that already went through.
const sent = new WeakMap<Blob, string>();

/** Saves profile fields together with a pending picture. The old picture goes only after the new one is saved. */
export function useSaveLook() {
  const { me, saveProfile } = useApp();
  return async (patch: Partial<Profile>, picture: Picture, onPhase?: (p: "uploading" | "saving") => void) => {
    let avatar_path: string | null | undefined;
    if (picture) {
      avatar_path = sent.get(picture.blob);
      if (!avatar_path) {
        onPhase?.("uploading");
        avatar_path = await upload("avatars", me.id, picture.blob);
        sent.set(picture.blob, avatar_path);
      }
    } else avatar_path = picture;
    onPhase?.("saving");
    await saveProfile(avatar_path === undefined ? patch : { ...patch, avatar_path });
    if (avatar_path !== undefined && me.avatar_path && me.avatar_path !== avatar_path)
      void db().storage.from("avatars").remove([me.avatar_path]).catch(() => {});
  };
}

/** Choose, drop anywhere on the page, or paste. Shows no preview: the caller holds the picture somewhere better. */
export function PicturePicker({ state, has, disabled, onDrag, onChosen, children }: {
  state: PictureState; has: boolean; disabled?: boolean; onDrag?: (over: boolean) => void; onChosen?: () => void; children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef({ onDrag, take: (_: File | undefined) => {} });
  latest.current = {
    onDrag,
    take: (file) => { if (file) void state.choose(file).then((ok) => { if (ok) onChosen?.(); }); },
  };
  useEffect(() => {
    if (disabled) return;
    const files = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const over = (e: DragEvent) => { if (files(e)) { e.preventDefault(); latest.current.onDrag?.(true); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) latest.current.onDrag?.(false); };
    const drop = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      latest.current.onDrag?.(false);
      latest.current.take(e.dataTransfer!.files[0]);
    };
    const paste = (e: ClipboardEvent) => {
      const file = e.clipboardData?.files[0];
      if (file) { e.preventDefault(); latest.current.take(file); }
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
      window.removeEventListener("paste", paste);
      latest.current.onDrag?.(false);
    };
  }, [disabled]);

  return (
    <div className="grid justify-items-center gap-3 text-center">
      <div className="flex flex-wrap justify-center gap-2">
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" className="hidden" aria-hidden tabIndex={-1}
          onChange={(e) => { latest.current.take(e.target.files?.[0]); e.target.value = ""; }} />
        <Button look="quiet" className="w-auto!" busy={state.busy} disabled={disabled} onClick={() => input.current?.click()}>
          <ImagePlus className="size-5" />{has ? "Choose another" : "Choose a picture"}
        </Button>
        {has && <Button look="bare" className="w-auto!" disabled={disabled || state.busy} onClick={() => state.put(null)}><Trash2 className="size-5" />Remove</Button>}
      </div>
      {state.error ? <p role="alert" className="text-sm text-bad">{state.error}</p> : children && <p className="text-sm text-soft">{children}</p>}
    </div>
  );
}

const light = (k: AuraKey) => {
  const a = AURAS[k];
  return `radial-gradient(24% 18% at 41% 34%, rgb(255 255 255 / 0.75), transparent), radial-gradient(closest-side, ${a.core} 40%, ${a.mid} 58%, ${a.edge}88 76%, transparent)`;
};
const choice = "group relative grid min-h-24 select-none content-center justify-items-center gap-1 rounded-3xl py-2 text-sm transition-colors duration-300 has-focus-visible:outline-2 has-focus-visible:outline-accent";

/** Aura colours as small lights. The two VIP ones only show for people who can use them. */
export function AuraPicker({ value, onChange, disabled }: { value: AuraKey; onChange: (a: AuraKey) => void; disabled?: boolean }) {
  const { can } = useApp();
  const name = useId();
  const shown = (Object.keys(AURAS) as AuraKey[]).filter((k) => !AURAS[k].vip || can("vip.auras") || k === value);
  return (
    <div role="radiogroup" aria-label="Aura colour" className="grid grid-cols-3 gap-1 sm:grid-cols-4">
      {shown.map((k) => (
        <label key={k} className={cx(choice, value === k ? "font-medium text-ink" : "text-soft hover:text-ink", disabled && "opacity-50")}>
          <input type="radio" name={name} className="sr-only" checked={value === k} disabled={disabled} onChange={() => onChange(k)} />
          <motion.span aria-hidden className="grid size-14 place-items-center rounded-full" initial={false} style={{ background: light(k) }}
            animate={{ scale: value === k ? 1.12 : 0.74 }} transition={springy}>
            {value === k && <Check className="size-5 text-white" strokeWidth={2.5} />}
          </motion.span>
          {AURAS[k].name}
        </label>
      ))}
    </div>
  );
}

/** How the light moves, each one shown moving that way. */
export function FormPicker({ value, onChange, aura, disabled }: { value: AuraForm; onChange: (f: AuraForm) => void; aura: AuraKey; disabled?: boolean }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label="Aura movement" className="grid grid-cols-3 gap-1">
      {(Object.keys(FORMS) as AuraForm[]).map((f) => (
        <label key={f} className={cx(choice, value === f ? "bg-press font-medium text-ink" : "text-soft hover:text-ink", disabled && "opacity-50")}>
          <input type="radio" name={name} className="sr-only" checked={value === f} disabled={disabled} onChange={() => onChange(f)} />
          <span aria-hidden className={cx("aura block size-12 rounded-full", `aura-${f}`)} style={{ background: light(aura) }} />
          {FORMS[f]}
        </label>
      ))}
    </div>
  );
}

const themes: { value: Theme; label: string }[] = [{ value: "system", label: "System" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }];
/** Changes the real theme at once. */
export function ThemePicker({ onChanged }: { onChanged?: () => void }) {
  const { settings, saveSettings } = useApp();
  return (
    <Segmented label="Theme" value={settings.theme} onChange={(theme) => { saveSettings({ theme }); onChanged?.(); }}
      options={themes.map((t) => ({ value: t.value, label: <span className="flex min-h-11 items-center">{t.label}</span> }))} />
  );
}

/** What is happening while a profile is being saved. */
export function SavePhase({ phase }: { phase: "uploading" | "saving" | null }) {
  return (
    <AnimatePresence>
      {phase && (
        <motion.p role="status" className="flex items-center gap-3 text-sm text-soft" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: flow }}>
          <Dots label="" />{phase === "uploading" ? "Uploading your picture" : "Saving your profile"}
        </motion.p>
      )}
    </AnimatePresence>
  );
}
