"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import { clock, dayName, full, sameDay } from "@/lib/time";
import type { AuditLog } from "@/lib/types";
import { Empty, Loaded, Section, count, forHowLong, useLoad, useNames } from "./bits";

const PAGE = 50; // what api.auditLogs returns at most
type Words = { name: (id: string | null, first?: boolean) => string; permission: (key: string) => string | undefined };

/** One entry as a sentence, with details underneath when there are any. */
function tell(l: AuditLog, { name, permission }: Words): [string, string?] {
  const m = l.metadata ?? {};
  const text = (k: string) => (typeof m[k] === "string" ? (m[k] as string) : "");
  const num = (k: string) => (typeof m[k] === "number" ? (m[k] as number) : null);
  const who = name(l.actor_id, true), whom = name(l.target_id);
  const role = text("role") || text("name") || "unnamed";
  const right = permission(text("permission"));
  switch (l.action) {
    case "invitation.create": return [`${who} created an invitation for ${count(num("max_uses") ?? 1, "person", "people")}`, text("expires_at") ? `Valid until ${full(text("expires_at"))}` : "Never expires"];
    case "invitation.revoke": return [`${who} revoked an invitation`];
    case "invitation.redeem": return [`${l.actor_id ? who : `@${text("username") || "someone"}`} joined with an invitation`];
    case "role.grant": return [`${who} gave ${whom} the ${role} role`];
    case "role.remove": return [`${who} took the ${role} role from ${whom}`];
    case "role.create": return [`${who} created the ${role} role`, num("rank") === null ? undefined : `Rank ${num("rank")}`];
    case "role.delete": return [`${who} deleted the ${role} role`];
    case "permission.grant": return [`${who} gave the ${role} role a permission`, right ?? text("permission")];
    case "permission.remove": return [`${who} took a permission from the ${role} role`, right ?? text("permission")];
    case "member.warn": return [`${who} warned ${whom}`, text("reason")];
    case "member.mute": return [`${who} muted ${whom} ${forHowLong(num("minutes"))}`, text("reason")];
    case "member.suspend": return [`${who} suspended ${whom} ${forHowLong(num("minutes"))}`, text("reason")];
    case "member.restriction_lifted": return [`${who} lifted a restriction for ${whom}`];
    case "report.resolved": return [`${who} resolved a report`];
    case "report.dismissed": return [`${who} dismissed a report`];
    case "message.remove": return [`${who} removed a reported message`];
    case "settings.update": return [`${who} changed the community settings`, [
      num("messages_per_minute") !== null && `${num("messages_per_minute")} messages per minute`,
      num("max_group_size") !== null && `groups of up to ${num("max_group_size")}`,
      typeof m.registration_open === "boolean" && `registration ${m.registration_open ? "open" : "closed"}`,
    ].filter(Boolean).join(", ")];
    case "ownership.transfer": return [`${who} transferred ownership to ${whom}`];
    default: return [`${who} did something this page has no words for yet`, l.action.replace(/[._]/g, " ")];
  }
}

export function Log() {
  const { can, fail } = useApp();
  const load = useLoad(() => api.auditLogs());
  const describes = can("roles.manage");
  const rights = useLoad(async () => (describes ? api.permissions() : []), String(describes));
  const [rows, setRows] = useState<AuditLog[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);

  // A refresh brings the newest page. It joins what is on screen, unless so much happened that there is a gap.
  useEffect(() => {
    const fresh = load.data;
    if (!fresh) return;
    setRows((old) => {
      const ids = new Set(fresh.map((l) => l.id));
      return old?.some((l) => ids.has(l.id)) ? [...fresh, ...old.filter((l) => !ids.has(l.id))] : fresh;
    });
    setMore((m) => m || fresh.length === PAGE);
  }, [load.data]);

  async function older() {
    const from = rows?.at(-1)?.id;
    if (!from) return;
    setBusy(true);
    try {
      const next = await api.auditLogs(from);
      setRows((old) => [...(old ?? []), ...next.filter((l) => !old?.some((x) => x.id === l.id))]);
      setMore(next.length === PAGE);
    } catch (e) { fail(e); } finally { setBusy(false); }
  }

  const list = rows ?? [];
  const name = useNames(list.flatMap((l) => [l.actor_id, l.target_type === "user" ? l.target_id : null]));
  const permission = (key: string) => rights.data?.find((p) => p.key === key)?.description;
  const days: AuditLog[][] = [];
  for (const l of list) {
    const day = days.at(-1);
    if (day && sameDay(day[0]!.created_at, l.created_at)) day.push(l); else days.push([l]);
  }
  return (
    <Section title="Log" lead="Every administrative change. Nobody can edit it.">
      <Loaded of={load} what="the log">{(first) => first.length ? (
        <>
          <div className="grid gap-12">
            {days.map((day) => (
              <section key={day[0]!.id} aria-label={dayName(day[0]!.created_at)} className="grid gap-5">
                <h2 className="wide text-2xl">{dayName(day[0]!.created_at)}</h2>
                <ol className="grid gap-5">
                  {day.map((l) => {
                    const [line, detail] = tell(l, { name, permission });
                    return (
                      <li key={l.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2 [overflow-wrap:anywhere]">
                        <time dateTime={l.created_at} title={full(l.created_at)} className="text-sm leading-6 text-soft tabular-nums">{clock(l.created_at)}</time>
                        <div><p>{line}</p>{detail && <p className="text-sm text-soft">{detail}</p>}</div>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </div>
          {more && <Button look="quiet" className="mt-12 w-auto!" busy={busy} onClick={() => void older()}>Load more</Button>}
        </>
      ) : <Empty title="Nothing logged yet">Invitations, roles, moderation and settings changes appear here.</Empty>}</Loaded>
    </Section>
  );
}
