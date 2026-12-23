"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LogOut, Undo2 } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { Button, cx, flow, IconButton } from "@/components/ui";
import { useApp } from "@/lib/app";
import { BETS_CLOSE, betName, cardName, canSplit, colourOf, handValue, isRed, LINE_PAYS, RETURNS, ROUND, SLOT_BETS, SYMBOLS } from "@/lib/casino/rules";
import { THING_NAMES, isHat, type HatKey, type TrailKey } from "@/lib/casino/things";
import { usePeople } from "@/lib/people";
import { ChipRow, Coins, n, Note, STAKES, Symbol, useTick } from "./bits";
import { nameOf, now, useFloor, useGame } from "./game";

/** What the place one sits at has to offer. */
export function Panel({ onWallet }: { onWallet: (tab: string) => void }) {
  const g = useGame(), seat = useFloor((s) => s.seat)!, box = useRef<HTMLElement>(null), k = seat.key, until = useFloor((s) => s.purse?.break_until ?? 0), resting = until > now(g) ? until : 0;
  useEffect(() => { const el = box.current!; (el.querySelector<HTMLElement>("[data-autofocus]") ?? el).focus({ preventScroll: true }); }, [k]);
  return (
    <section ref={box} tabIndex={-1} aria-label={nameOf(k)} className="flex max-h-[inherit] min-h-0 w-full flex-col outline-none">
      <header className="flex shrink-0 items-center justify-between gap-3 pb-1 pl-6 pr-3 pt-3 md:pl-7 md:pt-4">
        <h2 className="text-xl font-medium">{nameOf(k)}</h2>
        <button type="button" onClick={() => g.rise()} className="flex min-h-11 items-center gap-2 rounded-full px-4 text-soft transition-colors hover:bg-press hover:text-ink"><LogOut aria-hidden className="size-4.5" />Leave<kbd className="hidden rounded-md bg-press px-1.5 text-xs md:pointer-fine:inline">Esc</kbd></button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:px-6 md:pb-6">
        {resting && k !== "shop" && k !== "fountain" ? <Resting until={resting} /> : k === "roulette" ? <Roulette /> : k === "blackjack" ? <Blackjack /> : k === "dice" ? <Dice /> : k === "shop" ? <Shop /> : k === "fountain" ? <Fountain onWallet={onWallet} /> : <Slots />}
      </div>
    </section>
  );
}

const Resting = ({ until }: { until: number }) => (
  <div className="grid justify-items-center gap-3 py-6 text-center"><p className="wide text-2xl">You're taking a break</p><Note>The games open for you again {new Date(until).toLocaleString(undefined, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}. You can still walk around, dress up and trade.</Note></div>
);

/** How the last game ended. A return smaller than the stake is never dressed up as a win. */
function Outcome({ game, idle }: { game: string[]; idle: ReactNode }) {
  const r = useFloor((s) => s.result), on = r && game.includes(r.game) ? r : null, net = on ? on.won - on.staked : 0;
  return (
    <div role="status" className="grid min-h-14 place-items-center text-center">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={on?.key ?? "idle"} initial={{ opacity: 0, scale: 0.7, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.4, ease: flow }}>
          {!on ? <div className="text-soft">{idle}</div> : on.game === "jackpot" ? <p className="wide text-3xl">Jackpot! {n(on.won)}</p>
            : net > 0 ? <p className="wide text-2xl">You won <Coins className="text-good">{net}</Coins></p>
            : net === 0 ? <p className="text-lg">Your {n(on.staked)} came back</p>
            : <p className="text-soft">{on.won ? `${n(on.won)} back, ${n(-net)} lost` : `${n(on.staked)} lost`}</p>}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
function Bar({ left, of, label, hurry }: { left: number; of: number; label: string; hurry?: boolean }) {
  return (
    <div className="grid gap-1.5"><p className="flex justify-between text-sm text-soft"><span>{label}</span><span className="tabular-nums">{Math.max(0, Math.ceil(left / 1000))} s</span></p>
      <div className="well h-2 overflow-hidden rounded-full bg-veil"><div className={cx("h-full origin-left rounded-full transition-transform duration-300 ease-linear", hurry && left < 5000 ? "bg-bad" : "bg-accent")} style={{ transform: `scaleX(${Math.min(1, Math.max(0, left / of))})` }} /></div></div>
  );
}

// ───────── slots
function Slots() {
  const g = useGame(), { spinning, slotBet: bet, pot, coins } = useAll();
  const [pays, setPays] = useState(false), i = SLOT_BETS.indexOf(bet as never);
  return (
    <div className="grid gap-4">
      <Outcome game={["slots", "jackpot"]} idle={spinning ? "Round they go…" : "Five lines. Three of a kind pays."} />
      <div className="well flex items-center justify-between rounded-full bg-veil p-1.5">
        <IconButton label="Smaller bet" disabled={spinning || i <= 0} onClick={() => g.bet(SLOT_BETS[i - 1]!)}><span aria-hidden className="text-2xl leading-none">−</span></IconButton>
        <p className="flex items-center justify-center gap-2"><span className="text-soft">Bet</span><Coins className="text-lg font-medium">{bet}</Coins></p>
        <IconButton label="Bigger bet" disabled={spinning || i >= SLOT_BETS.length - 1} onClick={() => g.bet(SLOT_BETS[i + 1]!)}><span aria-hidden className="text-2xl leading-none">+</span></IconButton>
      </div>
      <Button data-autofocus aria-disabled={spinning} className={cx("w-full text-lg!", spinning && "opacity-60")} onClick={() => void g.spin()}>{coins < bet ? "Not enough coins" : "Spin"}</Button>
      <p className="text-center text-sm text-soft">The pot holds <Coins className="font-medium text-ink">{pot}</Coins>. Three blobs in the middle take {bet === 500 ? "all of it" : `${bet / 5} % of it`} at this bet.</p>
      <button type="button" aria-expanded={pays} onClick={() => setPays(!pays)} className="min-h-11 rounded-full text-sm text-accent hover:bg-press">{pays ? "Hide what pays" : "What pays"}</button>
      {pays && (
        <div className="grid gap-2 text-sm">
          {LINE_PAYS.map((p, k) => <p key={k} className="flex items-center justify-between"><span className="flex">{[0, 1, 2].map((x) => <Symbol key={x} kind={k} />)}</span><span className="tabular-nums">{n(p * (bet / 5))}{k === 0 && " + pot"}</span></p>)}
          <p className="flex items-center justify-between"><span className="flex"><Symbol kind={6} /><Symbol kind={6} /></span><span className="tabular-nums">{n(2 * (bet / 5))}</span></p>
          <p className="text-soft">For each of the five lines, from the left. A {SYMBOLS[0]!.toLowerCase()} stands in for anything. Over time {RETURNS.slots} of every 100 coins come back, plus the pot; one spin in 13,824 hits it at any bet.</p>
        </div>
      )}
    </div>
  );
}
const useAll = () => useFloor((s) => s);

// ───────── roulette
function Roulette() {
  const g = useGame(), { roulette: r, bets, last, lastBets, betting } = useAll(), [chip, setChip] = useState<number>(5);
  useTick();
  const t = now(g), at = t % ROUND, open = at < BETS_CLOSE - 900, total = Object.values(bets).reduce((a, b) => a + b, 0), shown = r?.number !== null && r?.number !== undefined && at > BETS_CLOSE + 6600 ? r.number : null;
  const others = useMemo(() => new Set((r?.bets ?? []).filter((b) => b.user !== g.me.id).flatMap((b) => Object.keys(b.bets))), [r, g]);
  const cell = (key: string, label: ReactNode, look: string, name = betName(key)) => (
    <button key={key} type="button" aria-disabled={!open} aria-label={`${name}${bets[key] ? `, ${bets[key]} coins on it` : ""}`} onClick={() => g.place(key, chip)}
      className={cx("relative grid min-h-9 place-items-center rounded-xl text-sm font-medium tabular-nums transition-[scale,filter,opacity] duration-200 active:scale-90 pointer-fine:hover:brightness-125", look, !open && "opacity-55", shown !== null && String(shown) === key && "opacity-100! ring-3 ring-white")}>
      {label}
      {others.has(key) && !bets[key] && <i aria-hidden className="absolute right-1 top-1 size-1.5 rounded-full bg-white/80" />}
      {!!bets[key] && <motion.span aria-hidden initial={{ scale: 1.8, y: -10 }} animate={{ scale: 1, y: 0 }} key={bets[key]} className="absolute -right-1 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#ffc94d] px-1 text-[0.7rem] font-bold text-[#4a2600] shadow">{bets[key]}</motion.span>}
    </button>
  );
  const ink = { red: "bg-[#c4184a] text-white", black: "bg-[#241640] text-white", zero: "bg-[#0a7d54] text-white" }, quiet = "bg-press text-ink";
  return (
    <div className="grid gap-3">
      {at < BETS_CLOSE ? <Bar label={open ? "Place your bets" : "No more bets"} left={BETS_CLOSE - at} of={BETS_CLOSE} hurry /> : <Bar label={shown !== null ? "Next round" : "The ball is rolling"} left={ROUND - at} of={ROUND - BETS_CLOSE} />}
      {shown !== null ? <Outcome game={["roulette"]} idle={<p className="wide text-2xl text-ink">{shown} {shown ? colourOf(shown) : ""}</p>} />
        : <div className="grid min-h-14 content-center justify-items-center gap-1"><p className="text-sm text-soft">Last numbers</p><ol className="flex flex-wrap justify-center gap-1">{last.slice(0, 9).map((x, i) => <li key={i + ":" + x} className={cx("grid h-6 min-w-7 place-items-center rounded-lg text-xs font-medium tabular-nums", ink[colourOf(x)])}>{x}</li>)}{!last.length && <li className="text-sm text-faint">None yet</li>}</ol></div>}
      <div className="grid gap-1">
        {cell("0", "0", ink.zero, "Zero")}
        <div className="grid grid-cols-6 gap-1">{Array.from({ length: 36 }, (_, i) => cell(String(i + 1), i + 1, ink[colourOf(i + 1)], `${i + 1} ${colourOf(i + 1)}`))}</div>
        <div className="grid grid-cols-6 gap-1">{cell("low", "1–18", quiet)}{cell("even", "Even", quiet)}{cell("red", "Red", ink.red)}{cell("black", "Black", ink.black)}{cell("odd", "Odd", quiet)}{cell("high", "19–36", quiet)}</div>
        <div className="grid grid-cols-3 gap-1">{cell("d1", "1–12", quiet)}{cell("d2", "13–24", quiet)}{cell("d3", "25–36", quiet)}{cell("c1", "1, 4 … 34", quiet)}{cell("c2", "2, 5 … 35", quiet)}{cell("c3", "3, 6 … 36", quiet)}</div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <ChipRow value={chip} onChange={setChip} of={STAKES} />
        {total ? <IconButton label="Take all bets back" disabled={!open} onClick={() => g.clear()}><Undo2 /></IconButton> : <Button size="sm" look="quiet" className="w-auto!" disabled={!open || !Object.keys(lastBets).length} onClick={() => g.repeat()}>Repeat</Button>}
      </div>
      <Note><span aria-live="polite">{total ? <>{n(total)} coins on the table{betting ? "…" : ""}</> : "Tap a field to put a chip on it"}</span>. A number pays 35 to 1, a dozen 2 to 1, the rest double. {RETURNS.roulette} of 100 come back over time.</Note>
    </div>
  );
}

// ───────── blackjack
function Cards({ cards, hidden }: { cards: number[]; hidden?: boolean }) {
  return <span className="flex gap-1">{cards.map((c, i) => <span key={i} className={cx("grid h-9 min-w-7 place-items-center rounded-lg bg-white px-1 text-sm font-semibold", isRed(c) ? "text-[#c50f3a]" : "text-[#241040]")}>{cardName(c)}</span>)}{hidden && <span aria-label="hidden card" role="img" className="lit h-9 w-7 rounded-lg" />}</span>;
}
function Blackjack() {
  const g = useGame(), { table: t, coins, result } = useAll(), [chip, setChip] = useState<number>(20), [busy, setBusy] = useState<string | null>(null), who = usePeople(t?.hands.map((h) => h.user) ?? []);
  useTick();
  const me = g.me.id, left = t ? t.until - now(g) : 0, mine = t?.hands.filter((h) => h.user === me) ?? [], others = t?.hands.filter((h) => h.user !== me) ?? [], turn = t?.phase === "play" ? mine.find((h) => h.state === "play") : undefined, bet = t?.phase === "bets" ? mine[0]?.bet ?? 0 : 0;
  const act = async (a: "hit" | "stand" | "double" | "split") => { setBusy(a); await g.act(turn!.hand, a); setBusy(null); };
  const score = (cards: number[]) => { const v = handValue(cards); return `${v.soft && v.value < 21 ? "soft " : ""}${v.value}`; };
  const box = useRef<HTMLDivElement>(null), hot = turn ? `${t!.round}` : "";
  useEffect(() => { if (hot && (document.activeElement === document.body || box.current?.contains(document.activeElement) || !document.activeElement?.isConnected)) box.current?.querySelector<HTMLElement>("[data-hit]")?.focus({ preventScroll: true }); }, [hot]);
  const waiting = t?.phase === "play" && !mine.length;
  return (
    <div ref={box} className="grid gap-4">
      {t && t.phase !== "done" && (t.phase === "play" || t.hands.length > 0) ? <Bar label={t.phase === "bets" ? "Cards come soon" : turn ? "Your move" : "Others are deciding"} left={left} of={t.phase === "bets" ? 12000 : 22000} hurry={!!turn} /> : <div className="h-7.5" />}
      {t && t.phase !== "bets" && (
        <div className="grid gap-2.5">
          <div className="flex items-center justify-between"><span className="text-soft">Dealer</span><span className="flex items-center gap-3"><Cards cards={t.dealer} hidden={t.phase === "play"} /><b className="w-14 text-right font-medium tabular-nums">{score(t.dealer)}</b></span></div>
          {mine.map((h) => <div key={h.hand} className={cx("flex items-center justify-between rounded-2xl py-1", turn?.hand === h.hand && "text-accent")}><span>{mine.length > 1 ? `Hand ${h.hand + 1}` : "You"} <span className="text-sm text-soft">{n(h.bet)}</span></span><span className="flex items-center gap-3"><Cards cards={h.cards} /><b className="w-14 text-right font-medium tabular-nums">{h.state === "bust" ? "bust" : h.state === "natural" ? "21!" : score(h.cards)}</b></span></div>)}
        </div>
      )}
      {turn ? (
        <div className="grid grid-cols-2 gap-2.5">
          <Button data-hit className="w-full" busy={busy === "hit"} disabled={!!busy} onClick={() => void act("hit")}>Hit</Button>
          <Button className="w-full" look="quiet" busy={busy === "stand"} disabled={!!busy} onClick={() => void act("stand")}>Stand</Button>
          {turn.cards.length === 2 && <Button className="w-full" look="quiet" busy={busy === "double"} disabled={!!busy || coins < turn.bet} onClick={() => void act("double")}>Double</Button>}
          {canSplit(turn.cards) && mine.length === 1 && <Button className="w-full" look="quiet" busy={busy === "split"} disabled={!!busy || coins < turn.bet} onClick={() => void act("split")}>Split</Button>}
        </div>
      ) : t?.phase === "play" ? <Note className="py-3">{waiting ? "A round is being played. You can bet as soon as it ends." : "Your cards are set."}</Note> : (
        <>
          <Outcome game={["blackjack"]} idle={bet ? <>Your bet is <Coins className="text-ink">{bet}</Coins></> : result ? "" : "Get closer to 21 than the dealer."} />
          <ChipRow value={chip} onChange={setChip} of={[10, 20, 50, 100, 200]} />
          <div className="flex gap-2.5">
            <Button data-autofocus className="w-full" busy={busy === "bet"} disabled={!!busy || coins < chip || bet + chip > 500} onClick={async () => { setBusy("bet"); await g.stake(chip); setBusy(null); }}>{bet ? `Add ${chip}` : `Bet ${chip}`}</Button>
            {!!bet && !others.length && <Button look="quiet" className="w-full" busy={busy === "deal"} disabled={!!busy} onClick={async () => { setBusy("deal"); await g.deal(); setBusy(null); }}>Deal now</Button>}
          </div>
        </>
      )}
      {!!others.length && <ul className="grid gap-1.5 text-sm">{others.map((h) => <li key={h.user + h.hand} className="flex items-center justify-between gap-3 text-soft"><span className="flex min-w-0 items-center gap-2"><Avatar of={who(h.user)} size={24} /><span className="truncate">{who(h.user)?.display_name ?? "…"}</span></span><span className="tabular-nums">{h.cards.length ? `${h.state === "bust" ? "bust" : handValue(h.cards).value}, bet ${n(h.bet)}` : `bet ${n(h.bet)}`}</span></li>)}</ul>}
      <Note>Six packs, shuffled for every round. The dealer stands on 17, a natural pays 3 to 2. With good play {RETURNS.blackjack} of 100 come back.</Note>
    </div>
  );
}

// ───────── dice
export function Dice() {
  const g = useGame(), { duels, duel, people, coins } = useAll(), [stake, setStake] = useState(50), [against, setAgainst] = useState(""), [busy, setBusy] = useState(false);
  const me = g.me.id, who = usePeople([...duels.flatMap((d) => [d.a, d.against]), ...(duel ? [duel.duel.a, duel.duel.b] : []), ...people]), name = (id: string | null) => (id === me ? "You" : who(id)?.display_name ?? "…");
  const mine = duels.find((d) => d.a === me), open = duels.filter((d) => d.a !== me).sort((a, b) => Number(b.against === me) - Number(a.against === me));
  const rolls = duel?.duel.rolls?.slice(-4);
  return (
    <div className="grid gap-4">
      {duel ? (
        <div role="status" className="grid min-h-24 content-center justify-items-center gap-1 text-center">
          <p className="text-soft">{name(duel.duel.a)} against {duel.duel.b === me ? "you" : name(duel.duel.b)} for {n(duel.duel.stake)}</p>
          {duel.shown && rolls ? <><p className="wide text-3xl tabular-nums">{rolls[0]! + rolls[1]!} : {rolls[2]! + rolls[3]!}</p><p className={duel.duel.winner === me ? "text-good" : ""}>{duel.duel.winner === me ? "You win " : `${name(duel.duel.winner)} wins `}{n(duel.duel.stake * 2)}</p></> : <p className="wide text-2xl">The dice are rolling</p>}
        </div>
      ) : <Note className="py-2">Two dice each, the higher sum takes both stakes. A tie rolls again. The house takes nothing.</Note>}
      {open.map((d) => <div key={d.id} className="well flex items-center gap-3 rounded-[1.75rem] bg-veil p-2.5 pl-3"><Avatar of={who(d.a)} size={36} /><p className="min-w-0 flex-1"><span className="block truncate">{name(d.a)}{d.against === me && " asks you"}</span><Coins className="text-sm text-soft">{d.stake}</Coins></p>{d.against === me && <Button size="sm" look="bare" className="w-auto!" onClick={() => void g.drop(d.id)}>No</Button>}<Button size="sm" className="w-auto!" disabled={busy || coins < d.stake || !!duel} onClick={async () => { setBusy(true); await g.take(d.id); setBusy(false); }}>Roll</Button></div>)}
      {mine ? (
        <div className="grid justify-items-center gap-3 py-2 text-center"><p>Waiting for {mine.against ? name(mine.against) : "someone"} to take your <Coins>{mine.stake}</Coins></p><Button look="quiet" className="w-auto!" onClick={() => void g.drop(mine.id)}>Take it back</Button><Note>It comes back by itself after three minutes.</Note></div>
      ) : (
        <div className="grid gap-4">
          <ChipRow label="Stake" value={stake} onChange={setStake} of={[10, 50, 200, 500, 2000]} />
          <label className="grid gap-1.5"><span className="px-5 text-sm text-soft">Against</span>
            <select value={people.includes(against) ? against : ""} onChange={(e) => setAgainst(e.target.value)} className="well h-12 w-full rounded-full bg-veil px-5 text-ink outline-none focus:shadow-[0_0_0_2px_var(--accent)]"><option value="">Anyone here</option>{people.map((id) => <option key={id} value={id}>{name(id)}</option>)}</select></label>
          <Button data-autofocus className="w-full" busy={busy} disabled={coins < stake} onClick={async () => { setBusy(true); await g.challenge(stake, people.includes(against) ? against : null); setBusy(false); }}>Offer a roll for {n(stake)}</Button>
        </div>
      )}
    </div>
  );
}

// ───────── shop
function Shop() {
  const g = useGame(), { shop, items, purse, coins } = useAll(), [kind, setKind] = useState<"hat" | "trail">("hat"), [tried, setTried] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const put = (key: string | null) => { setTried(key); g.scene.fitting(key && isHat(key) ? (key as HatKey) : undefined, key && !isHat(key) ? (key as TrailKey) : undefined); };
  useEffect(() => () => g.scene.fitting(undefined, undefined), [g]);
  const w = shop.find((x) => x.key === tried), own = items.find((i) => i.key === tried && !i.held), on = own && (purse?.hat === own.id || purse?.trail === own.id), gone = w && w.supply !== null && w.made >= w.supply;
  const wear = (id: number | null) => (kind === "hat" ? g.wear(id, purse?.trail ?? null) : g.wear(purse?.hat ?? null, id));
  return (
    <div className="grid gap-4">
      <div className="flex justify-center gap-2">{(["hat", "trail"] as const).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); put(null); }} className={cx("min-h-11 rounded-full px-5", kind === k ? "lit glow" : "text-soft hover:bg-press")}>{k === "hat" ? "Hats" : "Trails"}</button>)}</div>
      <ul className="grid grid-cols-2 gap-2">
        {shop.filter((x) => x.kind === kind).map((x) => { const left = x.supply === null ? null : x.supply - x.made; return (
          <li key={x.key}><button type="button" aria-pressed={tried === x.key} onClick={() => put(tried === x.key ? null : x.key)} className={cx("grid w-full gap-0.5 rounded-3xl px-4 py-2.5 text-left transition-colors", tried === x.key ? "bg-press shadow-[0_0_0_2px_var(--accent)]" : "bg-veil hover:bg-press")}>
            <span>{THING_NAMES[x.key]}</span><Coins className="text-sm text-soft">{x.price}</Coins><span className="text-xs text-soft">{items.some((i) => i.key === x.key) ? "Yours" : left === null ? "\u00a0" : left ? `${left} of ${x.supply} left` : "Sold out"}</span></button></li>); })}
      </ul>
      {w ? (
        <div className="sticky bottom-0 grid gap-2">
          {own ? <Button className="w-full" look={on ? "quiet" : "lit"} onClick={() => void wear(on ? null : own.id)}>{on ? "Take it off" : `Wear the ${THING_NAMES[own.key].toLowerCase()}`}</Button>
            : <Button className="w-full" busy={busy} disabled={gone || coins < w.price} onClick={async () => { setBusy(true); const got = await g.buy(w.key); setBusy(false); if (got) await wear(got.id); }}>{gone ? "Sold out" : coins < w.price ? `${n(w.price - coins)} more coins needed` : `Buy for ${n(w.price)}`}</Button>}
        </div>
      ) : <Note>{kind === "hat" ? "Pick one to try it on." : "Pick one to try it. It shows while you walk."} Every piece has a number, and you can trade it.</Note>}
    </div>
  );
}

// ───────── fountain
function Fountain({ onWallet }: { onWallet: (tab: string) => void }) {
  const g = useGame(), { purse, coins } = useAll(), [got, setGot] = useState(0), [busy, setBusy] = useState(false);
  useTick(1000);
  if (!purse) return null;
  const next = 200 + 50 * Math.min(purse.streak, 6), wait = (purse.sip_at ?? 0) - now(g), sip = !purse.daily && coins < 100 && wait <= 0;
  return (
    <div className="grid justify-items-center gap-4 py-2 text-center">
      <p className="wide text-2xl">{purse.daily ? <>Today's coins are waiting</> : got ? `${n(got)} coins for you` : "You've had today's coins"}</p>
      <p className="max-w-xs text-soft">{purse.daily ? (purse.streak ? `Day ${purse.streak + 1} in a row brings ${next}.` : `It gives ${next} today, and more for every day in a row, up to 500.`) : `Come back tomorrow for ${next}. That will be day ${purse.streak + 1} in a row.`}</p>
      {purse.daily || sip ? <Button data-autofocus className="w-auto!" busy={busy} onClick={async () => { setBusy(true); setGot(await g.drink()); setBusy(false); }}>{purse.daily ? `Take ${next} coins` : "Take a sip of 50"}</Button>
        : coins < 100 ? <p className="tabular-nums text-soft">Nearly out of coins? Another sip in {Math.ceil(wait / 60000)} min.</p> : null}
      <Note>Coins are only for playing here. They can't be bought, and they can't be turned into money.</Note>
      <button type="button" onClick={() => onWallet("limits")} className="min-h-11 rounded-full px-4 text-sm text-accent hover:bg-press">Set a limit or take a break</button>
    </div>
  );
}
