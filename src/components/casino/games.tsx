"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bomb, Gem } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { cx, flow, IconButton, Segmented } from "@/components/ui";
import { BOMBS, cavePays, CUP_RETURNS, CUPS, FIELD_PAYS, heightAt, PICKS, PLAY_BETS, RETURNS, RISKS, SYMBOLS, times } from "@/lib/casino/rules";
import { usePeople } from "@/lib/people";
import { CUP_COLOURS, FIELD_COLOURS } from "./art";
import { Coins, Counting, n, Note, Symbol, useTick } from "./bits";
import { now, useFloor, useGame } from "./game";

// ───────── what all games share
/** How the last game ended. A return smaller than the stake is never dressed up as a win. */
export function Outcome({ game, idle }: { game: string[]; idle: ReactNode }) {
  const r = useFloor((s) => s.result), on = r && game.includes(r.game) ? r : null, net = on ? on.won - on.staked : 0, x = on ? on.won / on.staked : 0;
  return (
    <div role="status" className="grid min-h-17 place-items-center text-center">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={on?.key ?? "idle"} initial={{ opacity: 0, scale: 0.6, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.12 } }} transition={net > 0 ? { type: "spring", stiffness: 380, damping: 14 } : { duration: 0.35, ease: flow }}>
          {!on ? <div className="text-soft">{idle}</div>
            : net > 0 ? <p className="flex items-center gap-3"><span className="wide text-3xl text-good"><span aria-hidden>+</span><Up to={net} /><span className="sr-only">You won {n(net)} coins</span></span>{x >= 2 && <span className="lit rounded-full px-3 py-0.5 font-semibold tabular-nums">{x >= 10 ? Math.floor(x) : Math.floor(x * 10) / 10}×</span>}</p>
            : net === 0 ? <p className="text-lg">Your {n(on.staked)} came back</p>
            : <p className="text-soft">{on.won ? `${n(on.won)} back, ${n(-net)} lost` : `${n(on.staked)} lost`}</p>}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
/** Counts up from nothing. */
export function Up({ to }: { to: number }) { const [v, set] = useState(0); useEffect(() => set(to), [to]); return <Counting to={v} />; }
export function Bar({ left, of, label, hurry }: { left: number; of: number; label: string; hurry?: boolean }) {
  return (
    <div className="grid gap-1.5"><p className="flex justify-between text-sm text-soft"><span>{label}</span><span className="tabular-nums">{Math.max(0, Math.ceil(left / 1000))} s</span></p>
      <div className="well h-2.5 overflow-hidden rounded-full bg-veil"><div className={cx("h-full origin-left rounded-full transition-transform duration-300 ease-linear", hurry && left < 5000 ? "bg-bad" : "lit")} style={{ transform: `scaleX(${Math.min(1, Math.max(0, left / of))})` }} /></div></div>
  );
}
/** The one button a game is about. */
export function Go({ children, onClick, off, waiting, hot, className }: { children: ReactNode; onClick: () => void; off?: boolean; waiting?: boolean; hot?: boolean; className?: string }) {
  return <button type="button" data-autofocus disabled={off} aria-disabled={waiting || undefined} onClick={() => { if (!waiting) onClick(); }} className={cx("go w-full max-md:enabled:sticky! max-md:bottom-0 max-md:z-10", hot && "go-hot", waiting && "go-down", className)}><span className="relative">{children}</span></button>;
}
export function Stepper({ value, of, onChange, disabled }: { value: number; of: readonly number[]; onChange: (n: number) => void; disabled?: boolean }) {
  const i = of.indexOf(value);
  return (
    <div className="well flex items-center justify-between rounded-full bg-veil p-1.5">
      <IconButton label="Smaller bet" disabled={disabled || i <= 0} onClick={() => onChange(of[i - 1]!)}><span aria-hidden className="text-2xl leading-none">−</span></IconButton>
      <p className="flex items-center justify-center gap-2"><span className="text-soft">Bet</span><motion.span key={value} initial={{ scale: 1.35 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 16 }}><Coins className="text-xl font-semibold">{value}</Coins></motion.span></p>
      <IconButton label="Bigger bet" disabled={disabled || i >= of.length - 1} onClick={() => onChange(of[i + 1]!)}><span aria-hidden className="text-2xl leading-none">+</span></IconButton>
    </div>
  );
}
/** What the last games paid. Only what beat the stake shines. */
function Past({ of, label }: { of: number[]; label: string }) {
  if (!of.length) return null;
  return <ol aria-label={label} className="flex h-7 items-center justify-center gap-1 overflow-hidden">{of.slice(0, 7).map((x, i) => <motion.li layout key={of.length - i + ":" + x} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} className={cx("rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums", x > 100 ? x >= 1000 ? "lit" : "bg-good/20 text-good" : "bg-press text-soft")}>{x ? times(x) : "0"}</motion.li>)}</ol>;
}
const Bet = ({ disabled }: { disabled?: boolean }) => { const g = useGame(), bet = useFloor((s) => s.playBet); return <Stepper value={bet} of={PLAY_BETS} onChange={(x) => g.playBet(x)} disabled={disabled} />; };

// ───────── star drop
export function StarDrop() {
  const g = useGame(), { busy, playBet, coins, risk, past } = useFloor((s) => s), pays = CUPS[risk]!;
  return (
    <div className="grid gap-4">
      <Outcome game={["plinko"]} idle={busy ? "Down it goes…" : "Twelve pegs, left or right at each one."} />
      <Segmented label="Risk" value={String(risk)} onChange={(v) => { if (!busy) g.risk(Number(v)); }} options={RISKS.map((r, i) => ({ value: String(i), label: r }))} />
      <ol aria-label="What the cups pay, from the edge to the middle" className="grid grid-cols-7 gap-1">{pays.map((p, i) => <li key={i} className="grid place-items-center rounded-xl py-1.5 text-xs font-bold tabular-nums" style={{ background: CUP_COLOURS[i], color: i < 2 ? "#4a2100" : "#fff" }}>{p / 100}×</li>)}</ol>
      <Bet disabled={busy} />
      <Go waiting={busy} onClick={() => void g.drop1()}>{coins < playBet ? "Not enough coins" : "Drop a star"}</Go>
      <Past of={past.plinko} label="Your last stars" />
      <Note>The best cups are at the very edges, one star in 2,048 finds one. {CUP_RETURNS[risk]} of 100 coins come back over time.</Note>
    </div>
  );
}

// ───────── lucky wheel
const HOW_MANY: Record<number, number> = { 6: 24, 1: 12, 2: 6, 3: 3, 0: 1 };
export function LuckyWheel() {
  const g = useGame(), { busy, playBet, coins, pick, past } = useFloor((s) => s);
  return (
    <div className="grid gap-4">
      <Outcome game={["wheel"]} idle={busy ? "Round it goes…" : "Which one will it stop on?"} />
      <div role="radiogroup" aria-label="Your symbol" className="grid grid-cols-5 gap-1.5">
        {PICKS.map((s) => <button key={s} type="button" role="radio" aria-checked={pick === s} aria-label={`${SYMBOLS[s]}, pays ${FIELD_PAYS[s]} times, ${HOW_MANY[s]} of 49 fields`} disabled={busy} onClick={() => g.set({ pick: s })} style={{ background: `linear-gradient(${FIELD_COLOURS[s]![0]}, ${FIELD_COLOURS[s]![1]})` }}
          className={cx("grid justify-items-center gap-0.5 rounded-2xl px-1 pb-1.5 pt-2 text-white transition-[scale,translate,box-shadow,opacity] duration-300 ease-flow active:scale-90", pick === s ? "-translate-y-1.5 scale-105 shadow-[0_0_0_3px_#fff,0_12px_24px_-6px_rgb(var(--glow)/0.9)]" : "opacity-75 hover:opacity-100")}><Symbol kind={s} size={34} /><b className="tabular-nums">{FIELD_PAYS[s]}×</b><span className="text-[0.68rem] tabular-nums opacity-85">{HOW_MANY[s]} in 49</span></button>)}
      </div>
      <Bet disabled={busy} />
      <Go waiting={busy} onClick={() => void g.turn()}>{coins < playBet ? "Not enough coins" : "Spin the wheel"}</Go>
      <Past of={past.wheel} label="Your last spins" />
      <Note>Three fields are empty. {RETURNS.wheel} of 100 coins come back over time, whatever you pick.</Note>
    </div>
  );
}

// ───────── crystal cave
export function CrystalCave() {
  const g = useGame(), { busy, playBet, coins, mines, cave: c, past } = useFloor((s) => s), open = c && c.won === null, hit = c?.lie ? c.found.find((t) => c.lie!.includes(t)) : undefined;
  const found = c && open ? c.found.length : 0, worth = c && open ? Math.floor((c.bet * cavePays(c.bombs, found)!) / 100) : 0, next = open ? cavePays(c.bombs, found + 1) : cavePays(mines, 1), box = useRef<HTMLDivElement>(null);
  const key = (e: React.KeyboardEvent, i: number) => { const to = { ArrowLeft: i % 5 ? i - 1 : i, ArrowRight: i % 5 < 4 ? i + 1 : i, ArrowUp: i - 5, ArrowDown: i + 5 }[e.key]; if (to === undefined || to < 0 || to > 24) return; e.preventDefault(); box.current!.querySelectorAll<HTMLElement>("button")[to]?.focus(); };
  return (
    <div className="grid gap-3.5">
      {open ? <div role="status" className="flex min-h-17 items-center justify-between gap-3 px-1"><p className="grid"><span className="text-sm text-soft">Yours if you leave</span><motion.span key={found} initial={{ scale: 1.3 }} animate={{ scale: 1 }} className="origin-left"><Coins className="wide text-2xl">{found ? worth : 0}</Coins></motion.span></p><p className="grid text-right"><span className="text-sm text-soft">Next crystal</span><b className="text-xl font-semibold tabular-nums text-accent">{next ? times(next) : ""}</b></p></div>
        : <Outcome game={["mines"]} idle="Open tiles, find crystals, leave before a bomb." />}
      <div ref={box} role="group" aria-label="The cave" className="mx-auto grid w-full max-w-80 grid-cols-5 max-md:max-w-62 gap-1.5">
        {Array.from({ length: 25 }, (_, i) => {
          const got = c?.found.includes(i), bomb = c?.lie?.includes(i), shown = got || bomb;
          return (
            <button key={i} type="button" aria-label={`Tile ${i + 1}${bomb ? ", bomb" : got ? ", crystal" : ""}`} aria-disabled={!open || got || busy || undefined} tabIndex={i === 0 || open ? 0 : -1} onKeyDown={(e) => key(e, i)} onClick={() => { if (open && !busy) void g.dig(i); }}
              className={cx("tile grid aspect-square place-items-center rounded-2xl", shown ? bomb ? cx("tile-open", i === hit ? "tile-hit" : "tile-bomb") : "tile-open tile-gem" : !open && "opacity-60")}>
              {shown && <motion.span initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 420, damping: 14, delay: bomb && i !== hit ? 0.25 : 0 }}>{bomb ? <Bomb aria-hidden className="size-6" /> : <Gem aria-hidden className="size-6" />}</motion.span>}
            </button>);
        })}
      </div>
      {open ? <Go hot={found > 1} off={!found} waiting={busy} onClick={() => void g.leaveCave()}>{found ? `Leave with ${n(worth)}` : "Open a tile"}</Go> : (
        <>
          <div className="flex items-center justify-between gap-3"><span className="pl-2 text-soft">Bombs</span><div role="radiogroup" aria-label="Bombs" className="flex gap-1.5">{BOMBS.map((b) => <button key={b} type="button" role="radio" aria-checked={mines === b} onClick={() => g.set({ mines: b })} className={cx("size-11 rounded-2xl font-semibold tabular-nums transition-[scale,background-color] active:scale-90", mines === b ? "lit glow" : "bg-press text-soft hover:text-ink")}>{b}</button>)}</div></div>
          <Bet />
          <Go waiting={busy} onClick={() => void g.cave()}>{coins < playBet ? "Not enough coins" : "Enter the cave"}</Go>
          <Past of={past.mines} label="Your last visits" />
        </>
      )}
      <Note>{open ? `${c.bombs} bombs in ${25 - found} tiles. Your game stays open if you walk away.` : `The bombs lie before you open the first tile. About ${RETURNS.mines} of 100 coins come back over time; parts of a coin are rounded down.`}</Note>
    </div>
  );
}

// ───────── the comet
/** The curve behind the number, drawn frame by frame. */
function Flight() {
  const g = useGame(), line = useRef<SVGPathElement>(null), under = useRef<SVGPathElement>(null), star = useRef<SVGGElement>(null), text = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    let id = 0; const draw = () => {
      id = requestAnimationFrame(draw); const r = g.state.rocket; if (!r || !line.current) return;
      const ms = now(g) - r.flies_at, h = r.crash ?? heightAt(ms), top = Math.max(1, Math.log(h / 100)), pts: [number, number][] = [], end = Math.log(h / 100);
      for (let i = 0; i <= 24; i++) { const u = (i / 24) * end; pts.push([8 + (u / top) * 262, 118 - ((Math.exp(u) - 1) / (Math.exp(top) - 1)) * 96]); }
      const d = "M" + pts.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L"), last = pts.at(-1)!; line.current.setAttribute("d", d); under.current!.setAttribute("d", `${d}L${last[0].toFixed(1)} 130L8 130Z`);
      star.current!.setAttribute("transform", `translate(${last[0]} ${last[1]})`); star.current!.style.opacity = r.crash === null ? "1" : "0"; text.current!.textContent = ms < 0 && r.crash === null ? "" : times(h);
    }; draw(); return () => cancelAnimationFrame(id);
  }, [g]);
  const r = useFloor((s) => s.rocket), over = r?.crash != null, mine = r?.rides.find((x) => x.user === g.me.id); useTick(250);
  const wait = r && !over ? r.flies_at - now(g) : -1;
  return (
    <div className={cx("well relative h-36 overflow-hidden max-md:h-28 rounded-[1.75rem] transition-colors duration-300", over ? "bg-bad/20" : "bg-veil")}>
      <svg viewBox="0 0 300 130" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full"><path ref={under} fill={over ? "var(--bad)" : "var(--accent)"} opacity="0.2" /><path ref={line} fill="none" stroke={over ? "var(--bad)" : "var(--accent)"} strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke" /><g ref={star}><circle r="11" fill="#ffd35c" opacity="0.35" /><circle r="5.5" fill="#fff3c8" /></g></svg>
      <div className="absolute inset-0 grid content-center justify-items-center">
        {wait > 0 ? <><p className="text-sm text-soft">Lift-off in</p><p className="wide text-5xl tabular-nums">{Math.ceil(wait / 1000)}</p></> : null}
        <p ref={text} className={cx("wide text-5xl tabular-nums", wait > 0 && "hidden", over && "text-bad")} />
        {over && <p role="status" className="text-sm text-soft">{mine?.won ? `Burst. You were off at ${times(mine.out!)}` : "It burst"}</p>}
      </div>
    </div>
  );
}
const OFF = [10000, 150, 200, 300, 500, 1000];
export function Comet() {
  const g = useGame(), { rocket: r, bursts, busy, playBet, coins } = useFloor((s) => s), [auto, setAuto] = useState(10000), who = usePeople(r?.rides.map((x) => x.user) ?? []); useTick(100);
  const t = now(g), mine = r?.rides.find((x) => x.user === g.me.id), before = r && r.crash === null && t < r.flies_at - 150, flies = r && r.crash === null && t >= r.flies_at, h = r ? heightAt(t - r.flies_at) : 100, rides = mine && mine.won === null;
  return (
    <div className="grid gap-3.5">
      <Flight />
      {!!bursts.length && <ol aria-label="Where the last comets burst" className="flex h-6 flex-wrap justify-center gap-1 overflow-hidden">{bursts.slice(0, 7).map((x, i) => <li key={i + ":" + x} className={cx("rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums", x >= 1000 ? "lit" : x >= 200 ? "bg-good/20 text-good" : "bg-press text-soft")}>{times(x)}</li>)}</ol>}
      <Outcome game={["rocket"]} idle={mine ? mine.won === null ? <>You ride with <Coins className="text-ink">{mine.bet}</Coins>{mine.won === null && auto < 10000 && ` and get off at ${times(auto)}`}</> : "" : before ? "Get on before it lifts off." : flies ? "It's in the air. You can ride the next one." : "The next one is being fuelled."} />
      {flies && rides ? <Go hot waiting={busy} onClick={() => void g.jump()}><span className="tabular-nums">Jump off with {n(Math.floor((mine.bet * h) / 100))}</span></Go> : (
        <>
          <Bet disabled={busy || !!rides} />
          <div className="grid gap-1.5"><span className="px-2 text-sm text-soft">Jump off by itself at</span><div role="radiogroup" aria-label="Jump off by itself at" className="grid grid-cols-6 gap-1">{OFF.map((x) => <button key={x} type="button" role="radio" aria-checked={auto === x} disabled={!!rides} onClick={() => setAuto(x)} className={cx("min-h-10 rounded-xl text-sm font-medium tabular-nums transition-[scale] active:scale-90 disabled:opacity-50", auto === x ? "lit" : "bg-press text-soft hover:text-ink")}>{x === 10000 ? "Never" : `${x / 100}×`}</button>)}</div></div>
          <Go off={!before || !!mine} waiting={busy} onClick={() => void g.board(auto)}>{mine ? (mine.won === null ? "You're aboard" : mine.won ? "You're off" : "Wait for the next one") : !before ? "Wait for the next one" : coins < playBet ? "Not enough coins" : `Get on for ${n(playBet)}`}</Go>
        </>
      )}
      {!!r?.rides.length && <ul aria-label="Aboard" className="grid max-h-32 gap-1.5 overflow-y-auto text-sm">{r.rides.map((x) => <li key={x.user} className="flex items-center justify-between gap-3"><span className="flex min-w-0 items-center gap-2"><Avatar of={who(x.user)} size={24} /><span className="truncate">{x.user === g.me.id ? "You" : who(x.user)?.display_name ?? "…"}</span></span><span className={cx("tabular-nums", x.won ? "text-good" : "text-soft")}>{x.won ? `${times(x.out!)}, ${n(x.won)}` : x.won === 0 ? `${n(x.bet)} lost` : n(x.bet)}</span></li>)}</ul>}
      <Note>Everyone rides the same comet. Its end is fixed before anyone gets on. What counts is when your jump reaches the server, so a late tap can miss it. {RETURNS.rocket} of 100 coins come back over time.</Note>
    </div>
  );
}
