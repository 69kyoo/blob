"use client";
import { useEffect, useState } from "react";
import { AURAS, type AuraForm, type AuraKey } from "@/lib/auras";
import { tintOf, type Decor } from "@/lib/decor";
import { imageUrl, knownUrl, type Bucket } from "@/lib/images";
import { useBadge } from "@/lib/people";
import type { Role } from "@/lib/types";
import { Ring } from "./profile/ring";
import { cx } from "./ui";

type Look = { display_name: string; avatar_path: string | null; aura: AuraKey; aura_form: AuraForm; decor?: Decor };

export function useImage(bucket: Bucket, path: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(() => (path ? knownUrl(bucket, path) : null));
  useEffect(() => {
    let live = true;
    if (!path) setUrl(null);
    else void imageUrl(bucket, path).then((u) => live && setUrl(u));
    return () => { live = false; };
  }, [bucket, path]);
  return url;
}

/** An aura as a plain, quiet colour. */
export const flat = (k: AuraKey) => `color-mix(in oklab, ${AURAS[k].core} 58%, #6a6278)`;

/**
 * A person: their picture, or an initial on their aura's colour. Only a large one, on a profile, shows the light and the ring around it.
 * `preview` shows a local image instead of the stored one. `online` adds the presence light.
 */
export function Avatar({ of, size = 48, online, preview, className }: { of: Look | undefined; size?: number; online?: boolean; preview?: string | null; className?: string }) {
  const stored = useImage("avatars", preview === undefined ? of?.avatar_path : null);
  const src = preview === undefined ? stored : preview;
  const a = AURAS[of?.aura ?? "violet"];
  const ring = (half: "back" | "front") => of?.decor?.ring && size >= 72 ? <Ring kind={of.decor.ring} half={half} {...tintOf(of)} still={size < 90} /> : null;
  const large = size >= 72;
  return (
    <span className={cx("relative inline-block shrink-0", className)} style={{ width: size, height: size }}>
      {large && of && <span aria-hidden className={cx("aura absolute inset-[-16%] rounded-full", `aura-${of.aura_form}`)}
        style={{ background: `radial-gradient(closest-side, ${a.mid} 74%, ${a.edge}66 82%, transparent)` }} />}
      {!src && <span aria-hidden className={cx("absolute inset-0 rounded-full", !of && "bg-press")} style={of && { background: flat(of.aura) }} />}
      {ring("back")}
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={size} height={size} draggable={false} className="absolute inset-0 size-full rounded-full object-cover" />
      ) : (
        <span aria-hidden className="absolute inset-0 grid place-items-center font-medium text-white" style={{ fontSize: size * 0.4 }}>{of?.display_name.trim().slice(0, 1).toUpperCase()}</span>
      )}
      {ring("front")}
      {online && <span className="absolute bottom-0 right-0 size-[26%] max-h-4 max-w-4 rounded-full bg-[#2faa7c] shadow-[0_0_0_2px_var(--raised)]"><span className="sr-only">Online</span></span>}
    </span>
  );
}

export function RoleBadge({ role }: { role: Role | null }) {
  if (!role) return null;
  return <span className={cx("inline-flex items-center rounded-md px-1.5 text-xs font-medium leading-5", role.key === "vip" ? "lit" : "bg-press text-soft")}>{role.name}</span>;
}
export const BadgeOf = ({ id }: { id: string | null | undefined }) => <RoleBadge role={useBadge(id)} />;
