"use client";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import { full } from "@/lib/time";
import type { ModerationAction } from "@/lib/types";
import { Empty, Loaded, Section, capital, isOver, useLoad, useNames, useRanks, when } from "./bits";
import { Lift } from "./moderate";

function what(a: ModerationAction, name: (id: string | null, first?: boolean) => string) {
  const who = name(a.actor_id, true), whom = name(a.target_id);
  switch (a.type) {
    case "warn": return `${who} warned ${whom}`;
    case "mute": return `${who} muted ${whom}`;
    case "suspend": return `${who} suspended ${whom}`;
    default: return `${who} removed a message from ${whom}`;
  }
}

export function Activity() {
  const { me, access } = useApp();
  const load = useLoad(api.moderationActions);
  const rows = load.data ?? [];
  const name = useNames(rows.flatMap((a) => [a.actor_id, a.target_id, a.lifted_by]));
  const rank = useRanks(rows.map((a) => a.target_id));
  return (
    <Section title="Activity" lead="What moderators have done, newest first.">
      <Loaded of={load} what="moderation activity">{(list) => list.length ? (
        <>
          <ul className="grid gap-9">
            {list.map((a) => {
              const limits = a.type === "mute" || a.type === "suspend";
              const active = limits && !a.lifted_at && !isOver(a.expires_at);
              return (
                <li key={a.id} className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
                  <div className="grid min-w-0 flex-1 basis-60 gap-0.5 [overflow-wrap:anywhere]">
                    <h2 className="text-lg font-medium">{what(a, name)}</h2>
                    <p>{a.reason}</p>
                    <p className="text-sm text-soft">
                      {capital(when(a.created_at))}.{limits && (a.lifted_at ? ` Lifted by ${name(a.lifted_by)} ${when(a.lifted_at)}.` : active ? (a.expires_at ? ` Ends ${full(a.expires_at)}.` : " No end date.") : ` Ended ${full(a.expires_at!)}.`)}
                    </p>
                  </div>
                  {active && a.target_id !== me.id && (rank(a.target_id) ?? Infinity) < access.rank && <Lift action={a.id} type={a.type as "mute" | "suspend"} name={name(a.target_id)} onDone={load.reload} />}
                </li>
              );
            })}
          </ul>
          {list.length >= 100 && <p className="mt-12 text-sm text-soft">Showing the 100 newest actions.</p>}
        </>
      ) : <Empty title="Nothing has happened yet">Warnings, mutes, suspensions and removed messages appear here.</Empty>}</Loaded>
    </Section>
  );
}
