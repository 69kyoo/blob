"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Avatar, useImage } from "@/components/avatar";
import { Button, cx } from "@/components/ui";
import { useApp } from "@/lib/app";
import { usePeople } from "@/lib/people";
import { useLive } from "@/lib/realtime";
import { full } from "@/lib/time";
import type { Conversation, Message, Profile } from "@/lib/types";

export const otherOf = (c: Conversation, me: string) => (c.kind === "direct" ? c.member_ids.find((id) => id !== me) ?? null : null);

/** What a conversation is called for me, and who is on the other side of a direct one. */
export function useTitle(c: Conversation): { name: string; other: Profile | undefined; otherId: string | null } {
  const { me } = useApp();
  const otherId = otherOf(c, me.id);
  const other = usePeople([otherId])(otherId);
  return { name: c.kind === "group" ? c.name ?? "Group" : otherId ? other?.display_name ?? "…" : "Former member", other, otherId };
}

/** Picture of a group, or up to three of its members' lights run together. `preview` works as in Avatar. */
export function GroupFace({ c, size, preview }: { c: Pick<Conversation, "image_path" | "member_ids">; size: number; preview?: string | null }) {
  const { me } = useApp();
  const stored = useImage("group-images", preview === undefined ? c.image_path : null);
  const src = preview === undefined ? stored : preview;
  const some = c.member_ids.filter((id) => id !== me.id).sort().slice(0, 3) /* the server promises no order */;
  const who = usePeople(some);
  if (src) return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      <span aria-hidden className="absolute inset-[-14%] rounded-full" style={{ background: "radial-gradient(closest-side, #B400FF 48%, #C22BFF 62%, #E08CFF88 78%, transparent)" }} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" draggable={false} className="absolute inset-[4%] size-[92%] rounded-full object-cover [mask-image:radial-gradient(closest-side,#000_84%,transparent)]" />
    </span>
  );
  if (some.length < 2) return <Avatar of={some[0] ? who(some[0]) : me} size={size} />;
  const spots = some.length === 2 ? [[0, 0], [38, 38]] : [[19, 0], [0, 40], [40, 40]];
  const part = some.length === 2 ? 0.62 : 0.56;
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      {some.map((id, i) => <span key={id} className="absolute" style={{ left: `${spots[i]![0]}%`, top: `${spots[i]![1]}%` }}><Avatar of={who(id)} size={Math.round(size * part)} className="block!" /></span>)}
    </span>
  );
}
export function Face({ c, size, presence = true }: { c: Conversation; size: number; presence?: boolean }) {
  const { other, otherId } = useTitle(c);
  const { online } = useLive();
  return c.kind === "group" ? <GroupFace c={c} size={size} /> : <Avatar of={other} size={size} online={presence && !!otherId && online.has(otherId)} />;
}

/** "Ana created the group" from the sender and the stored predicate. */
export function systemLine(m: Message, me: string, name: string | undefined) {
  return `${m.sender_id === me ? "You" : m.sender_id ? name ?? "Someone" : "A former member"} ${m.body}`;
}

export const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Why I can't write, or null. Looks again by itself when a timed mute runs out. */
export function useSilence(): string | null {
  const { access, can, refreshAccess } = useApp();
  const mute = access.restrictions.find((r) => r.type === "mute" && (!r.expires_at || Date.parse(r.expires_at) > Date.now()));
  const [, again] = useState(0);
  const end = mute?.expires_at;
  useEffect(() => {
    if (!end) return;
    const t = setTimeout(() => { again((n) => n + 1); void refreshAccess().catch(() => {}); }, Math.min(Date.parse(end) - Date.now() + 1000, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [end, refreshAccess]);
  if (mute) return `You're muted${end ? ` until ${full(end)}` : ""}. ${mute.reason ? `Reason: ${mute.reason}` : "You can still read."}`;
  return can("chat.send") ? null : "Your role can read here, but not write.";
}

export function Trouble({ children, onRetry, className }: { children: ReactNode; onRetry: () => void; className?: string }) {
  return (
    <div role="alert" className={cx("grid place-items-center gap-4 px-6 text-center text-soft", className)}>
      <p className="max-w-xs">{children}</p>
      <Button look="quiet" size="sm" className="w-auto!" onClick={onRetry}>Try again</Button>
    </div>
  );
}

/** Loading shapes are small lights that breathe, not boxes. */
const light = "block rounded-full animate-pulse bg-[radial-gradient(closest-side,rgb(var(--glow)/0.3),rgb(var(--glow)/0.1)_60%,transparent)]";
export function ListLoading() {
  return (
    <div role="status" className="grid gap-3 px-5 pt-2">
      <span className="sr-only">Loading conversations</span>
      {[62, 44, 70, 52, 38].map((w, i) => (
        <span key={i} aria-hidden className="flex items-center gap-3" style={{ opacity: 1 - i * 0.17 }}>
          <span className={cx(light, "size-14 shrink-0")} style={{ animationDelay: `${i * 140}ms` }} />
          <span className="grid flex-1 gap-1"><span className={cx(light, "h-5")} style={{ width: `${w}%`, animationDelay: `${i * 140}ms` }} /><span className={cx(light, "h-4")} style={{ width: `${w + 22}%`, animationDelay: `${i * 140 + 80}ms` }} /></span>
        </span>
      ))}
    </div>
  );
}
export function ThreadLoading() {
  return (
    <div role="status" className="mx-auto flex h-full w-full max-w-[44rem] flex-col justify-end gap-3 px-5 pb-6">
      <span className="sr-only">Loading messages</span>
      {[[46, 0], [62, 0], [38, 1], [54, 1], [30, 0]].map(([w, mine], i) => (
        <span key={i} aria-hidden className={cx(light, "h-16", mine && "self-end")} style={{ width: `${w}%`, opacity: 0.35 + i * 0.16, animationDelay: `${i * 130}ms` }} />
      ))}
    </div>
  );
}

export function Offline() {
  const { connected } = useLive();
  if (connected) return null;
  return <p role="status" className="px-6 py-1.5 text-center text-sm text-soft"><span aria-hidden className="mr-2 inline-block size-2 animate-pulse rounded-full bg-accent" />Reconnecting. New messages will show once you're back.</p>;
}
