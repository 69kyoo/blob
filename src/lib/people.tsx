"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "./api";
import { useApp } from "./app";
import type { Profile, Role } from "./types";

// One cache of profiles and top roles for the whole app. Missing ones are fetched in batches.
const people = new Map<string, Profile>();
const badges = new Map<string, Role | null>();
const asked = new Set<string>();
const listeners = new Set<() => void>();
let queue: string[] = [];
let roles: Promise<Role[]> | null = null;
let version = 0;
const changed = () => { version++; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l); };

export function remember(list: Profile[]) {
  list.forEach((p) => people.set(p.id, p));
  changed();
  need(list.map((p) => p.id));
}
/** Drops what is known about someone so it is read again. */
export function forget(id: string) { asked.delete(id); need([id]); }
/** Call after roles were created, deleted or handed out. */
export function forgetRoles() { roles = null; const ids = [...asked]; asked.clear(); need(ids); }

function need(ids: string[]) {
  const fresh = ids.filter((id) => !asked.has(id));
  if (!fresh.length) return;
  fresh.forEach((id) => asked.add(id));
  if (!queue.length) setTimeout(() => void load(), 15);
  queue.push(...fresh);
}
async function load() {
  const all = queue;
  queue = [];
  for (let i = 0; i < all.length; i += 80) {
    const ids = all.slice(i, i + 80);
    try {
      roles ??= api.roles();
      const [found, given, known] = await Promise.all([api.people(ids), api.rolesOf(ids), roles]);
      found.forEach((p) => people.set(p.id, p));
      for (const id of ids) {
        const mine = new Set(given.filter((g) => g.user_id === id).map((g) => g.role_id));
        const top = known.find((r) => mine.has(r.id)); // roles arrive highest first
        badges.set(id, top && top.key !== "user" ? top : null);
      }
    } catch {
      ids.forEach((id) => asked.delete(id));
      roles = null;
    }
  }
  changed();
}

/** Profiles for these ids; undefined until they arrive. */
export function usePeople(ids: (string | null | undefined)[]): (id: string | null | undefined) => Profile | undefined {
  const { me } = useApp();
  useSyncExternalStore(subscribe, () => version, () => 0);
  const key = ids.filter(Boolean).join();
  useEffect(() => { if (key) need(key.split(",")); }, [key]);
  return (id) => (id === me.id ? me : id ? people.get(id) : undefined);
}
export const usePerson = (id: string | null | undefined) => usePeople([id])(id);
/** Highest role above User, or null. */
export function useBadge(id: string | null | undefined): Role | null {
  useSyncExternalStore(subscribe, () => version, () => 0);
  useEffect(() => { if (id) need([id]); }, [id]);
  return (id && badges.get(id)) || null;
}

/** Debounced directory search. `people` is null while the first answer for this term is on its way. */
export function usePeopleSearch(term: string, on = true): { people: Profile[] | null; failed: boolean; retry: () => void } {
  const [got, setGot] = useState<{ term: string; people: Profile[] | null } | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const t = setTimeout(() => {
      api.searchPeople(term).then((r) => { if (live) { remember(r); setGot({ term, people: r }); } }).catch(() => live && setGot({ term, people: null }));
    }, term ? 220 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [term, on, turn]);
  const failed = !!got && got.term === term && !got.people;
  // while typing on, the previous answer stays until the next one is there
  return { people: got?.people ?? null, failed, retry: () => { setGot(null); setTurn((n) => n + 1); } };
}
