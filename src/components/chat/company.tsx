"use client";
import { useMemo } from "react";
import { Figure } from "@/components/figures/figure";
import { useApp } from "@/lib/app";
import { useDraft } from "@/lib/chat/drafts";
import { feelOf } from "@/lib/chat/feel";
import { useChat } from "@/lib/chat/store";
import { figureOf } from "@/lib/figures";
import { usePeople } from "@/lib/people";
import { useLive } from "@/lib/realtime";
import { otherOf } from "./bits";
import type { Conversation } from "@/lib/types";

/** Who you are talking with, standing in the room: they type when they type, listen while you do, and take messages to heart. */
export function Company({ c, typers, small }: { c: Conversation; typers: string[]; small?: boolean }) {
  const { me } = useApp(), { online } = useLive(), other = otherOf(c, me.id), group = c.kind === "group", mine = !!useDraft(me.id, c.id).trim();
  const last = useChat((s) => s.threads[c.id]?.messages.at(-1));
  const ids = useMemo(() => { if (!group) return other ? [other] : []; const first = [last?.sender_id, ...typers]; return [...c.member_ids].filter((id) => id !== me.id).sort((a, b) => Number(first.includes(b)) - Number(first.includes(a)) || (a < b ? -1 : 1)).slice(0, small ? 1 : 3).sort(); }, [group, other, last?.sender_id, typers, c.member_ids, me.id, small]);
  const who = usePeople(ids), k = last && !last.deleted_at && last.kind === "text" ? feelOf(last.body) : null;
  if (!ids.length) return null;
  return (
    <div aria-hidden className="absolute inset-0">
      {!small && <span className="blob absolute inset-x-[2%] bottom-[-6%] top-[30%]" />}
      {ids.map((id, i) => {
        const p = who(id); if (!p) return null; const n = ids.length, awake = online.has(id) || typers.includes(id), said = last?.sender_id === id;
        return (
          <span key={id} className="absolute bottom-0" style={n === 1 ? { inset: 0 } : { left: `${n === 2 ? [-6, 34][i] : [-13, 14, 38][i]}%`, width: "68%", height: n === 3 && i !== 1 ? "78%" : "88%", zIndex: i === 1 ? 1 : 0 }}>
            <Figure figure={figureOf(p)} aura={p.aura} shot={small ? "bust" : "full"} turn={!awake && !small ? 0.12 : n > 1 ? [0.1, -0.3, -0.55][i]! : small ? -0.2 : -0.42} doing={typers.includes(id) ? "type" : !awake && !small ? "rest" : mine ? "listen" : "stand"}
              mood={k && (said || !group) ? { k, at: last!.id } : null} className="size-full" />
          </span>
        );
      })}
    </div>
  );
}
