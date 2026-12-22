"use client";
import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import { Crown, Ellipsis, Flag, LogOut, MessageCircle, Pencil, UserMinus, UserPlus } from "lucide-react";
import { Avatar, BadgeOf } from "@/components/avatar";
import { Button, Confirm, Dialog, Dots, IconButton, Menu, MenuItem } from "@/components/ui";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import { go, pathOf, replace } from "@/lib/chat/nav";
import { useStore } from "@/lib/chat/store";
import { usePeople } from "@/lib/people";
import { useLive, useLiveEvent } from "@/lib/realtime";
import type { Conversation, Member } from "@/lib/types";
import { GroupFace, Trouble, useSilence, useTitle } from "./bits";
import { GroupDialog } from "./group-form";
import { PeoplePicker } from "./people-picker";
import type { ReportTarget } from "./report";

export function Details({ c, onReport, onClose }: { c: Conversation; onReport: (t: ReportTarget) => void; onClose: () => void }) {
  return c.kind === "group" ? <Group c={c} onReport={onReport} onClose={onClose} /> : <Person c={c} onReport={onReport} />;
}

function Person({ c, onReport }: { c: Conversation; onReport: (t: ReportTarget) => void }) {
  const { name, other, otherId } = useTitle(c);
  const { online } = useLive();
  if (!otherId) return <p className="py-10 text-center text-soft">This person is no longer a member.</p>;
  return (
    <div className="grid justify-items-center gap-1 pt-6 text-center">
      <motion.div initial={{ scale: 0.7, filter: "blur(16px)" }} animate={{ scale: 1, filter: "blur(0px)" }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }} className="mb-6"><Avatar of={other} size={132} /></motion.div>
      <h3 className="wide text-2xl [overflow-wrap:anywhere]">{name}</h3>
      <p className="text-soft">@{other?.username}</p>
      <BadgeOf id={otherId} />
      {online.has(otherId) && <p className="text-sm text-good">Online</p>}
      {other?.bio && <p className="mt-5 max-w-xs whitespace-pre-wrap [overflow-wrap:anywhere]">{other.bio}</p>}
      {other && <p className="mt-5 text-sm text-faint">Joined {new Date(other.created_at).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</p>}
      <Button look="bare" size="sm" className="mt-6 w-auto!" onClick={() => onReport({ user: otherId, name })}><Flag aria-hidden className="size-4" />Report {name}</Button>
    </div>
  );
}

const RANK = { owner: 0, admin: 1, member: 2 } as const;
function Group({ c, onReport, onClose }: { c: Conversation; onReport: (t: ReportTarget) => void; onClose: () => void }) {
  const { me, community, fail, toast } = useApp();
  const store = useStore();
  const { online } = useLive();
  const silent = !!useSilence();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<"edit" | "add" | "leave" | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  useEffect(() => {
    let live = true;
    api.members(c.id).then((m) => { if (live) { setMembers(m); setFailed(false); } }).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [c.id, turn]);
  useLiveEvent("conversation", (e) => { if (e.id === c.id && !e.removed) reload(); });
  useLiveEvent("resync", reload);
  const who = usePeople(members?.map((m) => m.user_id) ?? []);
  const mine = members?.find((m) => m.user_id === me.id)?.role ?? c.my_role;
  const manages = mine !== "member";
  const cap = community?.max_group_size ?? 50;
  const sorted = members && [...members].sort((a, b) => RANK[a.role] - RANK[b.role] || (who(a.user_id)?.display_name ?? "").localeCompare(who(b.user_id)?.display_name ?? ""));
  const act = (p: Promise<unknown>, done?: string) => p.then(() => { if (done) toast(done); reload(); }).catch(fail);
  const label = (id: string) => who(id)?.display_name ?? "this person";

  return (
    <div className="grid gap-6 pt-6">
      <div className="grid justify-items-center gap-2 text-center">
        <div className="mb-4"><GroupFace c={c} size={112} /></div>
        <h3 className="wide text-2xl [overflow-wrap:anywhere]">{c.name}</h3>
        {c.description && <p className="max-w-xs whitespace-pre-wrap text-soft [overflow-wrap:anywhere]">{c.description}</p>}
        {manages && !silent && <Button look="bare" size="sm" className="w-auto!" onClick={() => setOpen("edit")}><Pencil aria-hidden className="size-4" />Edit group</Button>}
      </div>
      <section aria-label="Members">
        <div className="flex min-h-11 items-center justify-between pl-3">
          <h4 className="text-sm text-soft">{(members ?? c.member_ids).length} {(members ?? c.member_ids).length === 1 ? "person" : "people"}</h4>
          {(manages || c.members_can_invite) && !silent && <IconButton label="Add people" onClick={() => setOpen("add")}><UserPlus /></IconButton>}
        </div>
        {failed && !members ? <Trouble className="py-6" onRetry={reload}>The members didn't load.</Trouble>
          : !sorted ? <p className="grid place-items-center py-8 text-faint"><Dots label="Loading members" /></p>
          : <ul>{sorted.map((m) => {
            const self = m.user_id === me.id;
            const removable = manages && !self && m.role !== "owner" && (m.role !== "admin" || mine === "owner");
            return (
              <li key={m.user_id} className="flex min-h-14 items-center gap-4 rounded-3xl pl-3">
                <Avatar of={who(m.user_id)} size={36} online={online.has(m.user_id)} />
                <span className="grid min-w-0 flex-1 grid-cols-1">
                  <span className="flex items-center gap-2"><span className="truncate">{self ? "You" : who(m.user_id)?.display_name ?? "…"}</span><BadgeOf id={m.user_id} /></span>
                  <span className="truncate text-sm text-faint">{m.role === "owner" ? "Owner" : m.role === "admin" ? "Admin" : `@${who(m.user_id)?.username ?? "…"}`}</span>
                </span>
                {!self && (
                  <Menu trigger={(p) => <IconButton label={`Actions for ${label(m.user_id)}`} {...p}><Ellipsis /></IconButton>}>
                    <MenuItem icon={<MessageCircle />} onSelect={() => void store.startDirect(m.user_id).then((id) => { onClose(); go(pathOf(id)); }).catch(fail)}>Message</MenuItem>
                    {mine === "owner" && <MenuItem icon={<Crown />} onSelect={() => void act(api.setGroupRole(c.id, m.user_id, m.role === "admin" ? "member" : "admin"), m.role === "admin" ? `${label(m.user_id)} is no longer an admin` : `${label(m.user_id)} is now an admin`)}>{m.role === "admin" ? "Remove as admin" : "Make admin"}</MenuItem>}
                    <MenuItem icon={<Flag />} onSelect={() => onReport({ user: m.user_id, name: label(m.user_id) })}>Report</MenuItem>
                    {removable && <MenuItem bad icon={<UserMinus />} onSelect={() => setRemoving(m.user_id)}>Remove from group</MenuItem>}
                  </Menu>
                )}
              </li>
            );
          })}</ul>}
      </section>
      <Button look="bare" size="sm" className="mx-auto w-auto! text-bad!" onClick={() => setOpen("leave")}><LogOut aria-hidden className="size-4" />Leave group</Button>

      <GroupDialog open={open === "edit"} onClose={() => setOpen(null)} group={c} />
      <Dialog open={open === "add"} onClose={() => setOpen(null)} title="Add people">
        <AddPeople id={c.id} have={members?.map((m) => m.user_id) ?? c.member_ids} cap={cap} onDone={() => { setOpen(null); reload(); }} />
      </Dialog>
      <Confirm open={!!removing} onClose={() => setRemoving(null)} title={`Remove ${removing ? label(removing) : ""}?`} body="They lose access to this group and its messages. They can be added again later." action="Remove"
        onConfirm={async () => { await act(api.removeMember(c.id, removing!)); setRemoving(null); }} />
      <Confirm open={open === "leave"} onClose={() => setOpen(null)} title={`Leave ${c.name}?`} action="Leave"
        body={(members ?? c.member_ids).length === 1 ? "You're the only one here, so the group and its messages will be deleted."
          : mine === "owner" ? "You stop getting its messages and need to be added to come back. You own this group, so ownership passes to an admin, or to whoever has been here longest."
          : "You stop getting its messages and need to be added to come back."}
        onConfirm={async () => { try { await store.leaveGroup(c.id); toast(`You left ${c.name}`); replace("/"); } catch (e) { fail(e); setOpen(null); } }} />
    </div>
  );
}

function AddPeople({ id, have, cap, onDone }: { id: string; have: string[]; cap: number; onDone: () => void }) {
  const { fail } = useApp();
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-5">
      <PeoplePicker chosen={chosen} onChange={setChosen} exclude={have} room={Math.max(0, cap - have.length)} />
      <Button className="w-full" busy={busy} disabled={!chosen.length} onClick={async () => { setBusy(true); try { await api.addMembers(id, chosen); onDone(); } catch (e) { fail(e); } finally { setBusy(false); } }}>
        {chosen.length > 1 ? `Add ${chosen.length} people` : "Add"}
      </Button>
    </div>
  );
}
