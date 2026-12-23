"use client";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Search } from "lucide-react";
import { cx } from "@/components/ui";
import { EMOJI, findEmoji, QUICK, recent, used, type Emoji } from "@/lib/chat/emoji";

const COLUMNS = 8;
/** Emoji by group or by word. Arrow keys move in the grid. */
export function EmojiPicker({ onPick, className }: { onPick: (e: string) => void; className?: string }) {
  const [term, setTerm] = useState("");
  const [group, setGroup] = useState(-1);
  const grid = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [mine] = useState<Emoji[]>(() => {
    const all = findEmoji("");
    return [...new Set([...recent(), ...QUICK, "🎉", "🙏", "👏", "😍", "🤔", "😭", "💜", "👀", "✨", "😅"])].slice(0, 24).map((e) => all.find((x) => x.e === e) ?? { e, words: "emoji" });
  });
  const list = useMemo(() => (term.trim() ? findEmoji(term) : group < 0 ? mine : EMOJI[group]!.all), [term, group, mine]);
  // on touch the keyboard would cover what the picker shows
  useEffect(() => { if (matchMedia("(pointer: fine)").matches) search.current?.focus({ preventScroll: true }); }, []);
  const pick = (e: string) => { used(e); onPick(e); };
  const move = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }[e.key];
    if (!by) return;
    const all = [...grid.current!.querySelectorAll<HTMLElement>("button")], at = all.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    if (at + by < 0) return search.current?.focus();
    all[Math.min(all.length - 1, at + by)]?.focus();
  };
  return (
    <div className={cx("grid grid-rows-[auto_auto_minmax(0,1fr)] gap-2", className)}>
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-faint" />
        <input ref={search} type="search" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Search emoji" placeholder="Search emoji" autoComplete="off" spellCheck={false}
          onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); grid.current?.querySelector<HTMLElement>("button")?.focus(); } if (e.key === "Enter") { e.preventDefault(); if (term.trim() && list[0]) pick(list[0].e); } }}
          className="well h-11 w-full rounded-full bg-veil pl-11 pr-4 text-base outline-none placeholder:text-faint focus:shadow-[0_0_0_2px_var(--accent)]" />
      </div>
      <div role="group" aria-label="Kinds of emoji" className="grid grid-cols-8">
        {[{ name: "Recent", icon: "🕘" }, ...EMOJI].map((s, i) => (
          <button key={s.name} type="button" aria-label={s.name} title={s.name} aria-pressed={!term.trim() && group === i - 1} onClick={() => { setTerm(""); setGroup(i - 1); grid.current?.scrollTo(0, 0); }}
            className={cx("grid h-10 place-items-center rounded-2xl text-lg transition-[background-color,opacity]", !term.trim() && group === i - 1 ? "bg-press" : "opacity-60 hover:opacity-100")}>{s.icon}</button>
        ))}
      </div>
      <div ref={grid} onKeyDown={move} className="grid auto-rows-min grid-cols-8 content-start overflow-y-auto overscroll-contain">
        {list.map(({ e, words }, i) => (
          <button key={e} type="button" tabIndex={i ? -1 : 0} aria-label={words} title={words} onClick={() => pick(e)} className="grid aspect-square place-items-center rounded-2xl text-2xl transition-[background-color,scale] duration-200 hover:scale-115 hover:bg-press focus-visible:bg-press">{e}</button>
        ))}
        {!list.length && <p className="col-span-8 py-8 text-center text-sm text-soft">No emoji for “{term.trim()}”.</p>}
      </div>
    </div>
  );
}
