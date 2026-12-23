"use client";
import type { CSSProperties, ReactNode } from "react";
import { Link2, MapPin } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { cx } from "@/components/ui";
import type { AuraForm, AuraKey } from "@/lib/auras";
import { goodLink, tintOf, type Decor, type Letters } from "@/lib/decor";

export type Shown = { display_name: string; username: string; bio: string; avatar_path: string | null; aura: AuraKey; aura_form: AuraForm; decor?: Decor };

/** A name in the letters its owner chose. */
export function Name({ children, letters, mid, light, className }: { children: string; letters?: Letters; mid: string; light: string; className?: string }) {
  const style = { "--mid": mid, "--light": light } as CSSProperties;
  if (letters === "wave") {
    let i = 0;
    return (
      <span style={style} className={cx("wide", className)}>
        <span className="sr-only">{children}</span>
        <span aria-hidden>{children.split(" ").map((word, w) => <span key={w}>{w > 0 && " "}<span className="inline-block whitespace-nowrap max-w-full">{[...word].map((ch, k) => <span key={k} className="letters-wave inline-block" style={{ animationDelay: `${i++ * -0.13}s` }}>{ch}</span>)}</span></span>)}</span>
      </span>
    );
  }
  return <span style={style} className={cx("wide", letters && `letters-${letters}`, className)}>{children}</span>;
}

/** Someone as they want to be seen: picture, companion, name and words, all on one axis. */
export function Portrait({ of, preview, size = 148, online, badge, joined, heading: H = "p", id, children }: {
  of: Shown; preview?: string | null; size?: number; online?: boolean; badge?: ReactNode; joined?: string; heading?: "h2" | "p"; id?: string; children?: ReactNode;
}) {
  const d = of.decor ?? {}, { mid, light } = tintOf(of);
  const link = d.link && goodLink(d.link) ? d.link : null;
  return (
    <div className="relative grid w-full justify-items-center text-center">
      {d.status && (
        <p className="solid relative mb-5 max-w-[17rem] rounded-[1.4rem] bg-veil px-5 py-2.5 text-balance [overflow-wrap:anywhere]">
          {d.status}
          <span aria-hidden className="absolute -bottom-2.5 left-1/2 size-3.5 rounded-full bg-veil" /><span aria-hidden className="absolute -bottom-5 left-[calc(50%+0.7rem)] size-2 rounded-full bg-veil" />
        </p>
      )}
      <span className="relative" style={{ marginBlock: size * (d.ring ? 0.17 : 0.08) }}>
        <Avatar of={of} preview={preview} size={size} online={online} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {d.buddy && <img src={`/buddies/${d.buddy}.webp`} alt="" draggable={false} className="buddy absolute -bottom-[16%] -right-[42%] z-10 w-[74%] max-w-none drop-shadow-[0_10px_14px_rgb(20_0_40/0.55)]" />}
      </span>
      <H id={id} className="mt-3 max-w-full text-[clamp(1.75rem,6vw,2.6rem)] leading-tight [overflow-wrap:anywhere]"><Name letters={d.letters} mid={mid} light={light}>{of.display_name}</Name></H>
      <p className="mt-2 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-soft"><span>@{of.username}</span>{d.pronouns && <span className="rounded-full bg-press px-2.5 text-sm leading-6 text-ink">{d.pronouns}</span>}{badge}</p>
      {of.bio && <p className="mt-4 max-w-[34ch] whitespace-pre-wrap text-pretty [overflow-wrap:anywhere]">{of.bio}</p>}
      {(d.place || link) && (
        <ul className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-1 text-soft">
          {d.place && <li className="flex items-center gap-1.5"><MapPin aria-hidden className="size-4 shrink-0" /><span className="[overflow-wrap:anywhere]">{d.place}</span></li>}
          {link && <li className="min-w-0"><a href={link} target="_blank" rel="noopener noreferrer nofollow" className="flex min-w-0 items-center gap-1.5 rounded-full text-accent underline decoration-current/40 underline-offset-4 hover:decoration-current"><Link2 aria-hidden className="size-4 shrink-0" /><span className="max-w-[15rem] truncate">{link.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")}</span></a></li>}
        </ul>
      )}
      {joined && <p className="mt-4 text-sm text-faint" suppressHydrationWarning>Here since {new Date(joined).toLocaleDateString(undefined, { month: "long", year: "numeric" })}{online ? ", and online now" : ""}</p>}
      {children}
    </div>
  );
}
