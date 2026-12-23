"use client";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown } from "lucide-react";
import { Button, Confirm, Dialog, Field, Switch, cx, flow } from "@/components/ui";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import { forgetRoles } from "@/lib/people";
import type { Permission, Role } from "@/lib/types";
import { Loaded, Section, count, useKept, useLoad } from "./bits";

type Row = { key: Permission; category: string; description: string };
const ORDER = ["Messaging", "Profile", "Community", "Moderation", "Administration", "Ownership"];
const place = (c: string) => (ORDER.indexOf(c) + 1 || 99);

export function Roles() {
  const { toast, fail } = useApp();
  const load = useLoad(() => Promise.all([api.roles(), api.permissions(), api.rolePermissions()] as const));
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Role | null>(null);
  const kept = useKept(deleting);
  async function remove(r: Role) {
    try { await api.deleteRole(r.id); forgetRoles(); toast(`Deleted the ${r.name} role`); } catch (e) { fail(e); }
    await load.reload();
    setDeleting(null);
  }
  return (
    <Section title="Roles" lead="Highest rank first. People can only change roles and members that rank below them." action={<Button className="w-auto!" onClick={() => setCreating(true)}>Create role</Button>}>
      <Loaded of={load} what="roles">{([roles, permissions, given]) => (
        <>
          <ul className="grid gap-1">
            {roles.map((r) => (
              <Item key={r.id} r={r} permissions={permissions} has={given.filter((g) => g.role_id === r.id).map((g) => g.permission_key)}
                open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} onDelete={() => setDeleting(r)} reload={load.reload} />
            ))}
          </ul>
          <Dialog open={creating} onClose={() => setCreating(false)} title="Create role">
            <Create roles={roles} onDone={(id) => { setCreating(false); setOpen(id); void load.reload(); }} />
          </Dialog>
        </>
      )}</Loaded>
      <Confirm open={!!deleting} onClose={() => setDeleting(null)} title={`Delete the ${kept?.name ?? ""} role?`} action="Delete role"
        body="Everyone who has it loses it, along with the permissions it gave them. This can't be undone." onConfirm={() => (kept ? remove(kept) : undefined)} />
    </Section>
  );
}

function Item({ r, permissions, has, open, onToggle, onDelete, reload }: {
  r: Role; permissions: Row[]; has: Permission[]; open: boolean; onToggle: () => void; onDelete: () => void; reload: () => Promise<void>;
}) {
  const { access, can, toast, fail, refreshAccess } = useApp();
  const [pending, setPending] = useState<Partial<Record<Permission, boolean>>>({});
  const locked = r.rank >= access.rank;
  const all = r.rank === 100;
  const groups = [...new Set(permissions.map((p) => p.category))].sort((a, b) => place(a) - place(b));

  async function set(p: Row, on: boolean) {
    setPending((x) => ({ ...x, [p.key]: on }));
    try {
      await api.setRolePermission(r.id, p.key, on);
      toast(on ? `Allowed for ${r.name}` : `No longer allowed for ${r.name}`);
      await Promise.all([reload(), refreshAccess().catch(() => {})]); // it may be a role you hold yourself
    } catch (e) { fail(e); }
    setPending(({ [p.key]: _, ...rest }) => rest);
  }
  return (
    <li>
      <h2>
        <button type="button" aria-expanded={open} aria-controls={`role-${r.id}`} onClick={onToggle}
          className="-mx-4 flex w-[calc(100%+2rem)] items-center justify-between gap-4 rounded-lg px-4 py-2.5 text-left transition-colors duration-300 hover:bg-veil">
          <span className="min-w-0">
            <span className="block break-words font-semibold">{r.name}</span>
            <span className="text-sm text-soft">Rank {r.rank}. {r.is_system ? "Built in" : "Custom"}. {all ? "Every permission" : count(has.length, "permission")}</span>
          </span>
          <ChevronDown aria-hidden className={cx("size-5 shrink-0 text-soft transition-transform duration-500 ease-flow", open && "rotate-180")} />
        </button>
      </h2>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div id={`role-${r.id}`} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.45, ease: flow }} className="-mx-3 overflow-hidden px-3">
            <div className="grid max-w-2xl gap-8 pb-10 pt-4">
              {locked && <p className="text-soft">{all ? "The owner always has every permission." : "This role ranks level with you or above, so you can only look."}</p>}
              {groups.map((g) => (
                <section key={g} aria-label={g} className="grid gap-2">
                  <h3 className="text-sm text-soft">{g}</h3>
                  {permissions.filter((p) => p.category === g).map((p) => (
                    <Switch key={p.key} label={p.description} hint={!locked && !can(p.key) ? "You don't have this yourself" : undefined}
                      disabled={locked || !can(p.key) || p.key in pending} checked={pending[p.key] ?? (all || has.includes(p.key))} onChange={(v) => void set(p, v)} />
                  ))}
                </section>
              ))}
              {!r.is_system && !locked && <Button look="quiet" className="w-auto! justify-self-start text-bad!" onClick={onDelete}>Delete role</Button>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function Create({ roles, onDone }: { roles: Role[]; onDone: (id: string) => void }) {
  const { access, toast, fail } = useApp();
  const top = access.rank - 1;
  const [name, setName] = useState("");
  const [rank, setRank] = useState(String(Math.min(30, top)));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = Number(rank);
  const badName = name.trim().length < 2 ? "Use 2 to 32 characters." : null;
  const badRank = !Number.isInteger(n) || n < 1 || n > top ? `Choose a whole number from 1 to ${top}.` : null;
  const above = roles.filter((r) => r.rank > n).at(-1), level = roles.find((r) => r.rank === n), under = roles.find((r) => r.rank < n);
  const spot = level ? `Ranks level with ${level.name}. Neither can change the other.` : above && under ? `Ranks between ${under.name} and ${above.name}.` : undefined;

  async function submit() {
    setTried(true);
    if (badName || badRank) return;
    setBusy(true);
    try { const id = await api.createRole(name.trim(), n); forgetRoles(); toast(`Created the ${name.trim()} role`); onDone(id); } catch (e) { fail(e); setBusy(false); }
  }
  return (
    <form noValidate className="grid gap-6 pt-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Field data-autofocus label="Name" maxLength={32} required value={name} onChange={(e) => setName(e.target.value)} error={tried ? badName : null} />
      <Field label="Rank" type="number" inputMode="numeric" min={1} max={top} step={1} required value={rank} onChange={(e) => setRank(e.target.value)} error={tried || rank ? badRank : null} hint={spot} />
      <p className="text-sm text-soft">It starts without permissions. Choose them after you create it.</p>
      <Button type="submit" busy={busy} className="w-full">Create role</Button>
    </form>
  );
}
