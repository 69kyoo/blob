"use client";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { ProfileButton } from "@/components/profile/stage";
import { useBlob } from "@/components/blob/stage";
import { Button, Dialog, Field, Switch } from "@/components/ui";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import { forget } from "@/lib/people";
import type { AdminMember, Permission, Role } from "@/lib/types";
import { Choices, Empty, Loaded, Section, count, restrictionText, useKept, useLoad, when } from "./bits";
import { Lift, Moderate } from "./moderate";

const SIZE = 30;
const FILTERS = [{ value: "all", label: "Everyone" }, { value: "team", label: "Team" }, { value: "new", label: "New this week" }, { value: "restricted", label: "Restricted" }] as const;
type Filter = (typeof FILTERS)[number]["value"];
const NOBODY: Record<Filter, string> = { all: "Nobody here", team: "Nobody is on the team yet", new: "Nobody joined this week", restricted: "Nobody is muted or suspended" };
type Given = { role_id: string; permission_key: Permission }[] | null;

export function Members() {
  const { can } = useApp();
  const [typed, setTyped] = useState("");
  const [{ term, page, filter }, setView] = useState<{ term: string; page: number; filter: Filter }>({ term: "", page: 0, filter: "all" });
  const [open, setOpen] = useState<AdminMember | null>(null);
  const seesPermissions = can("roles.manage");
  const about = useLoad(() => Promise.all([api.roles(), seesPermissions ? api.rolePermissions() : null] as const), String(seesPermissions));
  const list = useLoad(() => api.adminMembers(term, page * SIZE, SIZE, filter), `${filter}/${page}/${term}`);

  useEffect(() => {
    const t = setTimeout(() => setView((v) => (v.term === typed.trim() ? v : { ...v, term: typed.trim(), page: 0 })), 250);
    return () => clearTimeout(t);
  }, [typed]);
  // The last person on a page can leave while it is open.
  useEffect(() => {
    if (list.data && !list.data.length && !list.stale && page > 0) setView((v) => ({ ...v, page: v.page - 1 }));
  }, [list.data, list.stale, page]);

  const current = open && (list.data?.find((m) => m.id === open.id) ?? open);
  const kept = useKept(current);
  return (
    <Section title="Members" lead="Everyone in Blob, newest first. Open someone to see their roles and restrictions.">
      <div className="mb-5 max-w-md">
        <Field label="Search by name or username" type="search" autoComplete="off" spellCheck={false} maxLength={40} value={typed} onChange={(e) => setTyped(e.target.value)}
          end={<Search aria-hidden className="mr-3 size-5 text-faint" />} />
      </div>
      <div className="mb-8"><Choices label="Which members" value={filter} onChange={(f) => setView((v) => ({ ...v, filter: f, page: 0 }))} options={FILTERS} /></div>
      <Loaded of={about} what="roles">{([roles, given]) => (
        <>
          <Loaded of={list} what="members" keep>{(rows) => {
            const total = rows[0]?.total ?? 0;
            return rows.length ? (
              <>
                <p role="status" className="mb-3 text-sm text-soft">{count(total, "member")}{term && ` matching "${term}"`}</p>
                <ul className="-mx-3 grid gap-1">
                  {rows.map((m) => <li key={m.id}><Row m={m} roles={roles} onOpen={() => setOpen(m)} /></li>)}
                </ul>
                {total > SIZE && (
                  <nav aria-label="Pages of members" className="mt-8 flex flex-wrap items-center gap-3">
                    <Button look="quiet" className="w-auto!" disabled={page === 0} onClick={() => setView((v) => ({ ...v, page: page - 1 }))}>Previous</Button>
                    <Button look="quiet" className="w-auto!" disabled={(page + 1) * SIZE >= total} onClick={() => setView((v) => ({ ...v, page: page + 1 }))}>Next</Button>
                    <span className="px-2 text-sm text-soft">{(page * SIZE + 1).toLocaleString()} to {(page * SIZE + rows.length).toLocaleString()} of {total.toLocaleString()}</span>
                  </nav>
                )}
              </>
            ) : <Empty title={term ? `Nobody matches "${term}"` : NOBODY[filter]}>{term && "Try part of the name, or the username without the @."}</Empty>;
          }}</Loaded>
          <Dialog wide open={!!open} onClose={() => setOpen(null)} title={kept?.display_name ?? "Member"}>
            {kept && <Panel key={kept.id} m={kept} roles={roles} given={given} reload={list.reload} onClose={() => setOpen(null)} />}
          </Dialog>
        </>
      )}</Loaded>
    </Section>
  );
}

const rolesOf = (m: AdminMember, roles: Role[]) => roles.filter((r) => m.role_ids?.includes(r.id));
const seen = (m: AdminMember) => (m.last_sign_in_at ? `Last signed in ${when(m.last_sign_in_at)}` : "Hasn't signed in");

function Row({ m, roles, onOpen }: { m: AdminMember; roles: Role[]; onOpen: () => void }) {
  const named = rolesOf(m, roles).filter((r) => r.key !== "user");
  return (
    <button type="button" aria-haspopup="dialog" onClick={onOpen}
      className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-x-5 gap-y-1 rounded-3xl px-3 py-3 text-left transition-colors duration-300 hover:bg-veil md:grid-cols-[auto_minmax(0,1.2fr)_minmax(0,1fr)]">
      <Avatar of={m} size={48} />
      <span className="grid min-w-0 grid-cols-1">
        <span className="truncate text-lg font-medium leading-snug">{m.display_name}</span>
        <span className="truncate text-sm text-soft">@{m.username}</span>
        {!!named.length && <span className="text-sm text-accent">{named.map((r) => r.name).join(", ")}</span>}
      </span>
      <span className="col-start-2 grid text-sm text-soft md:col-start-3">
        {m.restrictions.map((r) => <span key={r.id} className="text-bad">{restrictionText(r)}</span>)}
        <span>Joined {when(m.created_at)}</span>
        <span>{seen(m)}</span>
      </span>
    </button>
  );
}

function Panel({ m, roles, given, reload, onClose }: { m: AdminMember; roles: Role[]; given: Given; reload: () => Promise<void>; onClose: () => void }) {
  const { me, access, can } = useApp();
  const rank = Math.max(-1, ...rolesOf(m, roles).map((r) => r.rank));
  const self = m.id === me.id;
  const below = !self && rank < access.rank;
  const limits = can("moderation.restrict");
  const h = "text-lg font-medium";
  return (
    <div className="grid gap-10 pt-2">
      <div className="flex items-center gap-6">
        <ProfileButton id={m.id} onOpen={onClose} name={m.display_name} className="ml-2"><Avatar of={m} size={76} /></ProfileButton>
        <div className="grid min-w-0 grid-cols-1 text-sm text-soft"><span className="truncate text-base text-ink">@{m.username}</span><span>Joined {when(m.created_at)}</span><span>{seen(m)}</span></div>
      </div>
      {!below && <p className="text-soft">{self ? "This is you. Someone with a higher role has to change your roles or restrictions." : `${m.display_name} ranks level with you or above, so you can't change anything here.`}</p>}

      {!!m.restrictions.length && (
        <section className="grid gap-4">
          <h3 className={h}>Active restrictions</h3>
          <ul className="grid gap-5">
            {m.restrictions.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <div className="min-w-0 flex-1 basis-52"><p>{restrictionText(r)}</p><p className="break-words text-sm text-soft">{r.reason}</p></div>
                {below && limits && <Lift action={r.id} type={r.type} name={m.display_name} onDone={reload} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Roles {...{ m, roles, given, below, reload }} />
      {below && limits && (
        <section className="grid gap-4">
          <h3 className={h}>Warn or restrict</h3>
          <Moderate id={m.id} name={m.display_name} active={m.restrictions.map((r) => r.type)} onDone={() => void reload()} />
        </section>
      )}
      {below && access.rank === 100 && can("owner.settings") && <Transfer m={m} reload={reload} onClose={onClose} />}
    </div>
  );
}

function Roles({ m, roles, given, below, reload }: { m: AdminMember; roles: Role[]; given: Given; below: boolean; reload: () => Promise<void> }) {
  const { access, can, toast, fail } = useApp();
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const edits = below && can("roles.assign");
  const has = (r: Role) => pending[r.id] ?? !!m.role_ids?.includes(r.id);

  async function set(r: Role, on: boolean) {
    setPending((p) => ({ ...p, [r.id]: on }));
    try {
      await api.setMemberRole(m.id, r.id, on);
      toast(on ? `Gave ${m.display_name} the ${r.name} role` : `Took the ${r.name} role from ${m.display_name}`);
      forget(m.id);
      await reload();
    } catch (e) { fail(e); }
    setPending(({ [r.id]: _, ...rest }) => rest);
  }
  const why = (r: Role) => {
    if (r.key === "user") return "Everyone has this role";
    if (r.key === "owner") return "Only moves by transferring ownership";
    if (r.rank >= access.rank) return "Ranks level with you or above";
    if (given?.some((g) => g.role_id === r.id && !can(g.permission_key))) return "Includes a permission you don't have";
    return null;
  };
  return (
    <section className="grid gap-3">
      <h3 className="text-lg font-medium">Roles</h3>
      {edits
        ? roles.map((r) => <Switch key={r.id} label={r.name} hint={why(r) ?? undefined} disabled={!!why(r) || r.id in pending} checked={has(r)} onChange={(v) => void set(r, v)} />)
        : <p className="text-soft">{rolesOf(m, roles).map((r) => r.name).join(", ") || "None"}</p>}
    </section>
  );
}

function Transfer({ m, reload, onClose }: { m: AdminMember; reload: () => Promise<void>; onClose: () => void }) {
  const { toast, fail, refreshAccess, me } = useApp();
  const blob = useBlob();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const suspended = m.restrictions.some((r) => r.type === "suspend");
  const matches = typed.trim().replace(/^@/, "").toLowerCase() === m.username;

  async function transfer() {
    if (!matches) return;
    setBusy(true);
    try {
      await api.transferOwnership(m.id);
      toast(`Transferred ownership to ${m.display_name}`);
      blob.pulse(1);
      forget(m.id);
      forget(me.id);
      await refreshAccess().catch(() => {});
      void reload();
      onClose();
    } catch (e) { fail(e); setBusy(false); }
  }
  return (
    <section className="grid gap-3">
      <h3 className="text-lg font-medium">Ownership</h3>
      <p className="text-soft">{suspended ? "Lift the suspension before you can transfer ownership." : `Make ${m.display_name} the owner of Blob. There is one owner at a time.`}</p>
      {!open ? <Button look="quiet" className="w-auto! justify-self-start" disabled={suspended} onClick={() => setOpen(true)}>Transfer ownership</Button> : (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void transfer(); }}>
          <p>{m.display_name} becomes Owner and you become Admin, at once. You can&apos;t take it back: only {m.display_name} could return it to you.</p>
          <Field autoFocus label={`Type ${m.username} to confirm`} autoComplete="off" autoCapitalize="none" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} />
          <div className="flex flex-wrap gap-3">
            <Button look="quiet" className="w-auto!" onClick={() => { setOpen(false); setTyped(""); }}>Cancel</Button>
            <Button type="submit" look="bad" className="w-auto!" busy={busy} disabled={!matches || suspended}>Transfer ownership</Button>
          </div>
        </form>
      )}
    </section>
  );
}
