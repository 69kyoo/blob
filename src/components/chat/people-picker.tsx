"use client";
import { useState } from "react";
import { motion } from "motion/react";
import { Check, X } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { cx, Dots, Field, springy } from "@/components/ui";
import { useBlocks } from "@/lib/blocks";
import { useApp } from "@/lib/app";
import { usePeople, usePeopleSearch } from "@/lib/people";
import { Trouble } from "./bits";

/** Search and tick people. `room` is how many more fit. */
export function PeoplePicker({ chosen, onChange, exclude, room }: { chosen: string[]; onChange: (ids: string[]) => void; exclude?: string[]; room: number }) {
  const { me } = useApp();
  const [term, setTerm] = useState("");
  const found = usePeopleSearch(term);
  const who = usePeople(chosen);
  const hidden = new Set([me.id, ...(exclude ?? []), ...useBlocks().ids]);
  const people = found.people?.filter((p) => !hidden.has(p.id));
  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const isFull = chosen.length >= room;
  return (
    <div className="grid gap-2">
      <Field label="People" placeholder="Name or username" value={term} onChange={(e) => setTerm(e.target.value)} autoComplete="off" spellCheck={false}
        hint={isFull ? "The group is full." : undefined} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
      {chosen.length > 0 && (
        <ul aria-label="Chosen people" className="flex flex-wrap gap-1.5 px-2">
          {chosen.map((id) => (
            <motion.li key={id} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={springy}>
              <button type="button" onClick={() => toggle(id)} aria-label={`Remove ${who(id)?.display_name ?? "person"}`} className="flex min-h-10 items-center gap-2 rounded-full bg-press pl-2 pr-3 text-sm">
                <Avatar of={who(id)} size={24} />{who(id)?.display_name}<X aria-hidden className="size-3.5 text-faint" />
              </button>
            </motion.li>
          ))}
        </ul>
      )}
      <div className="h-56 overflow-y-auto overscroll-contain">
        {found.failed ? <Trouble className="h-full content-center" onRetry={found.retry}>The people didn't load.</Trouble> : !people ? <div className="grid h-full place-items-center text-faint"><Dots label="Searching" /></div>
          : !people.length ? <p className="grid h-full place-items-center text-sm text-faint">{term ? `No one found for “${term}”.` : "There is no one else to add yet."}</p>
          : <ul>{people.map((p) => {
            const on = chosen.includes(p.id);
            return (
              <li key={p.id}>
                <button type="button" role="checkbox" aria-checked={on} disabled={!on && isFull} onClick={() => toggle(p.id)} className="flex min-h-14 w-full items-center gap-4 rounded-3xl px-3 text-left transition-colors hover:bg-press disabled:opacity-40">
                  <Avatar of={p} size={36} />
                  <span className="grid min-w-0 flex-1 grid-cols-1"><span className="truncate">{p.display_name}</span><span className="truncate text-sm text-faint">@{p.username}</span></span>
                  <span aria-hidden className={cx("grid size-7 place-items-center rounded-full transition-[background-color,scale] duration-300 ease-flow", on ? "lit glow" : "scale-75 bg-line")}>{on && <Check className="size-4" />}</span>
                </button>
              </li>
            );
          })}</ul>}
      </div>
    </div>
  );
}
