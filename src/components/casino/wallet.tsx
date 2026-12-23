"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Check, Dices, Handshake, X } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { ProfileButton } from "@/components/profile/stage";
import { Button, Confirm, cx, Dialog, Dots, Field, IconButton, Segmented } from "@/components/ui";
import { useApp } from "@/lib/app";
import { casino } from "@/lib/casino/api";
import { bombs, crashOf, duelRolls, hashOf, rouletteNumber, shoe, spinStops, starWay, wheelField } from "@/lib/casino/fair";
import { CUP_RETURNS, RETURNS, times } from "@/lib/casino/rules";
import type { Entry, Item, Proofs, Trade } from "@/lib/casino/types";
import { explain } from "@/lib/errors";
import { usePeople, usePeopleSearch } from "@/lib/people";
import { full } from "@/lib/time";
import { Coins, n, Note, thing } from "./bits";
import { useFloor, useGame } from "./game";

export type Tab = "coins" | "trades" | "limits" | "fair";
export function Wallet({ tab, onTab, onClose, withWhom }: { tab: Tab | null; onTab: (t: Tab) => void; onClose: () => void; withWhom: string | null }) {
  const [last, setLast] = useState<Tab>("coins");
  useEffect(() => { if (tab) setLast(tab); }, [tab]);
  const t = tab ?? last, waiting = useWaiting();
  return (
    <Dialog open={!!tab} onClose={onClose} title="Your purse" wide>
      <div className="grid gap-5">
        <Segmented label="Section" value={t} onChange={onTab} options={[{ value: "coins", label: "Coins" }, { value: "trades", label: waiting ? <>Trades <span className="tabular-nums">{waiting}</span></> : "Trades" }, { value: "limits", label: "Limits" }, { value: "fair", label: "Fairness" }]} />
        {t === "coins" ? <History /> : t === "trades" ? <Trades start={withWhom} onProfile={onClose} /> : t === "limits" ? <Limits /> : <Fairness />}
      </div>
    </Dialog>
  );
}
/** Offers that wait for my answer. */
export function useWaiting() { const g = useGame(); return useFloor((s) => s.trades.filter((t) => t.to === g.me.id).length); }

function useLoad<T>(ask: () => Promise<T>) {
  const [got, set] = useState<{ value?: T; error?: string }>({}), [turn, again] = useState(0);
  useEffect(() => { let live = true; ask().then((value) => live && set({ value }), (e) => live && set({ error: explain(e) })); return () => { live = false; }; /* asked once for each try */ /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [turn]);
  return { ...got, again: () => { set({}); again((x) => x + 1); }, set };
}
const Loading = ({ error, again }: { error?: string; again: () => void }) => error ? <div className="grid justify-items-center gap-3 py-6"><Note>{error}</Note><Button size="sm" look="quiet" className="w-auto!" onClick={again}>Try again</Button></div> : <p className="py-8 text-center text-accent"><Dots label="Loading" /></p>;

// ───────── coins
const WHY: Record<string, string> = { welcome: "Welcome gift", fountain: "Fountain", slots: "Slots", roulette: "Roulette", blackjack: "Blackjack", duel: "Dice", shop: "Shop", trade: "Trade", gift: "Prize", plinko: "Star drop", wheel: "Lucky wheel", mines: "Crystal cave", rocket: "Comet" };
function History() {
  const coins = useFloor((s) => s.coins), { value: list, error, again, set } = useLoad<Entry[]>(() => casino.history()), [busy, setBusy] = useState(false), [end, setEnd] = useState(false), { fail } = useApp();
  const older = async () => { setBusy(true); try { const more = await casino.history(list!.at(-1)!.id); if (more.length < 40) setEnd(true); set({ value: [...list!, ...more] }); } catch (e) { fail(e); } setBusy(false); };
  return (
    <div className="grid gap-4">
      <p className="wide text-center text-4xl"><Coins>{coins}</Coins></p>
      <Note>Coins are play money. They can't be bought, and they can't be paid out.</Note>
      {!list ? <Loading error={error} again={again} /> : (
        <ul className="grid">{list.map((e) => <li key={e.id} className="flex min-h-11 items-center justify-between gap-4 border-b border-line py-1.5 last:border-0"><span>{WHY[e.reason] ?? "Coins"}<time dateTime={new Date(e.at).toISOString()} className="block text-sm text-soft">{full(new Date(e.at).toISOString())}</time></span><span className="text-right tabular-nums"><span className={e.amount > 0 ? "text-good" : ""}>{e.amount > 0 ? "+" : "−"}{n(Math.abs(e.amount))}</span><span className="block text-sm text-soft">{n(e.balance)}</span></span></li>)}</ul>
      )}
      {list && !end && list.length >= 40 && <Button look="quiet" className="mx-auto w-auto!" busy={busy} onClick={() => void older()}>Older</Button>}
    </div>
  );
}

// ───────── trades
const side = (coins: number, items: Item[]) => <ul className="grid gap-0.5">{!!coins && <li><Coins>{coins}</Coins></li>}{items.map((i) => <li key={i.id}>{thing(i)}</li>)}{!coins && !items.length && <li className="text-soft">Nothing</li>}</ul>;
function Trades({ start, onProfile }: { start: string | null; onProfile: () => void }) {
  const g = useGame(), trades = useFloor((s) => s.trades), who = usePeople(trades.flatMap((t) => [t.from, t.to])), [making, setMaking] = useState<string | null>(start), [open, setOpen] = useState(!!start), [busy, setBusy] = useState<number | null>(null), [sure, setSure] = useState<Trade | null>(null);
  if (open) return <Offer to={making} onTo={setMaking} onDone={() => { setOpen(false); setMaking(null); }} />;
  const answer = async (id: number, yes: boolean) => { setBusy(id); await g.answer(id, yes); setBusy(null); };
  return (
    <div className="grid gap-4">
      {trades.map((t) => { const mine = t.from === g.me.id, other = mine ? t.to : t.from, p = who(other); return (
        <article key={t.id} className="well grid gap-3 rounded-[1.75rem] bg-veil p-4">
          <header className="flex items-center gap-3"><ProfileButton id={other} name={p?.display_name} onOpen={onProfile}><Avatar of={p} size={36} /></ProfileButton><h3>{mine ? `Your offer to ${p?.display_name ?? "a former member"}` : `${p?.display_name ?? "Someone"} offers you a trade`}</h3></header>
          <div className="grid grid-cols-2 gap-4"><div><p className="text-sm text-soft">You get</p>{side(mine ? t.want_coins : t.give_coins, mine ? t.want : t.give)}</div><div><p className="text-sm text-soft">You give</p>{side(mine ? t.give_coins : t.want_coins, mine ? t.give : t.want)}</div></div>
          <footer className="flex items-center justify-between gap-2"><span className="text-sm text-soft">Until {new Date(t.expires).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" })}</span>
            <span className="flex gap-2">{mine ? <Button size="sm" look="quiet" className="w-auto!" busy={busy === t.id} onClick={() => void answer(t.id, false)}>Take back</Button> : <><Button size="sm" look="quiet" className="w-auto!" disabled={busy === t.id} onClick={() => void answer(t.id, false)}>Decline</Button><Button size="sm" className="w-auto!" busy={busy === t.id} onClick={() => setSure(t)}>Accept</Button></>}</span></footer>
        </article>); })}
      {!trades.length && <Note className="py-3">No open trades. Offer someone coins, hats or trails for something of theirs.</Note>}
      <Button className="mx-auto w-auto!" onClick={() => { setMaking(null); setOpen(true); }}>New trade</Button>
      <Confirm open={!!sure} onClose={() => setSure(null)} title="Accept this trade?" action="Accept" look="lit" onConfirm={async () => { await answer(sure!.id, true); setSure(null); }}
        body={sure && <span className="grid grid-cols-2 gap-4 text-ink"><span><span className="block text-sm text-soft">You get</span>{[sure.give_coins ? `${n(sure.give_coins)} coins` : "", ...sure.give.map(thing)].filter(Boolean).join(", ") || "Nothing"}</span><span><span className="block text-sm text-soft">You give</span>{[sure.want_coins ? `${n(sure.want_coins)} coins` : "", ...sure.want.map(thing)].filter(Boolean).join(", ") || "Nothing"}</span></span>} />
    </div>
  );
}
function Pick({ items, on, toggle, empty }: { items: Item[]; on: Set<number>; toggle: (id: number) => void; empty: string }) {
  return items.length ? <ul className="flex flex-wrap gap-1.5">{items.map((i) => <li key={i.id}><button type="button" aria-pressed={on.has(i.id)} disabled={i.held} title={i.held ? "Set aside for another trade" : undefined} onClick={() => toggle(i.id)} className={cx("min-h-10 rounded-full px-4 text-sm transition-colors disabled:opacity-45", on.has(i.id) ? "lit glow" : "bg-press hover:brightness-110")}>{thing(i)}</button></li>)}</ul> : <p className="text-sm text-soft">{empty}</p>;
}
function Offer({ to, onTo, onDone }: { to: string | null; onTo: (id: string | null) => void; onDone: () => void }) {
  const g = useGame(), { me, toast } = useApp(), here = useFloor((s) => s.people), own = useFloor((s) => s.items), coins = useFloor((s) => s.coins), [term, setTerm] = useState("");
  const who = usePeople([to, ...here]), found = usePeopleSearch(term.trim().replace(/^@/, ""), !to && !!term.trim());
  const [theirs, setTheirs] = useState<Item[] | null>(null), [failed, setFailed] = useState(""), [give, setGive] = useState(new Set<number>()), [want, setWant] = useState(new Set<number>()), [plus, setPlus] = useState(""), [minus, setMinus] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { setTheirs(null); setWant(new Set()); setFailed(""); if (!to) return; let live = true; casino.things(to).then((x) => live && setTheirs(x), (e) => live && setFailed(explain(e))); return () => { live = false; }; }, [to]);
  const flip = (set: (f: (s: Set<number>) => Set<number>) => void) => (id: number) => set((s) => { const x = new Set(s); if (!x.delete(id)) x.add(id); return x; });
  const num = (s: string) => Math.max(0, Math.floor(Number(s.replace(/\D/g, "")) || 0)), p = who(to), any = num(plus) + num(minus) + give.size + want.size > 0;
  if (!to) return (
    <div className="grid gap-3">
      <Field label="With whom?" type="search" placeholder="Name or username" autoFocus value={term} onChange={(e) => setTerm(e.target.value)} maxLength={80} autoComplete="off" />
      <ul className="grid">{(term.trim() ? (found.people ?? []).filter((x) => x.id !== me.id) : here.map((id) => who(id)).filter((x) => !!x)).map((x) => <li key={x.id}><button type="button" onClick={() => onTo(x.id)} className="flex min-h-13 w-full items-center gap-3 rounded-full px-3 text-left hover:bg-press"><Avatar of={x} size={36} /><span className="truncate">{x.display_name}</span><span className="truncate text-sm text-soft">{here.includes(x.id) ? "here now" : `@${x.username}`}</span></button></li>)}</ul>
      {term.trim() && found.people && !found.people.some((x) => x.id !== me.id) && <Note>Nobody by that name.</Note>}{found.failed && <Note>The people didn't load.</Note>}
      <Button look="quiet" className="mx-auto w-auto!" onClick={onDone}>Back</Button>
    </div>
  );
  return (
    <div className="grid gap-5">
      <p className="flex items-center gap-3"><Avatar of={p} size={40} /><span className="min-w-0 flex-1 truncate">Trade with {p?.display_name ?? "…"}</span><Button size="sm" look="bare" className="w-auto!" onClick={() => onTo(null)}>Someone else</Button></p>
      <div className="grid gap-5 sm:grid-cols-2">
        <section className="grid content-start gap-3"><h3 className="font-medium">You give</h3>
          <Field label="Coins" inputMode="numeric" value={plus} disabled={!!num(minus)} onChange={(e) => setPlus(e.target.value.replace(/\D/g, "").slice(0, 7))} placeholder="0" error={num(plus) > coins ? `You have ${n(coins)}` : undefined} />
          <Pick items={own} on={give} toggle={flip(setGive)} empty="You own no hats or trails yet." /></section>
        <section className="grid content-start gap-3"><h3 className="font-medium">You ask for</h3>
          <Field label="Coins" inputMode="numeric" value={minus} disabled={!!num(plus)} onChange={(e) => setMinus(e.target.value.replace(/\D/g, "").slice(0, 7))} placeholder="0" />
          {failed ? <p className="text-sm text-bad">{failed}</p> : theirs ? <Pick items={theirs} on={want} toggle={flip(setWant)} empty="They own no hats or trails yet." /> : <span className="text-accent"><Dots label="Loading what they own" /></span>}</section>
      </div>
      <Note>What you give is set aside until they answer, for three days at most. You can take it back any time.</Note>
      <div className="flex gap-3"><Button look="quiet" className="flex-1" onClick={onDone}>Cancel</Button>
        <Button className="flex-1" busy={busy} disabled={!any || num(plus) > coins} onClick={async () => { setBusy(true); if (await g.offer(to, { coins: num(plus), items: [...give] }, { coins: num(minus), items: [...want] })) { toast("Offer sent"); onDone(); } setBusy(false); }}>Send offer</Button></div>
    </div>
  );
}

// ───────── limits
const RESTS: [number, string][] = [[1, "An hour"], [24, "A day"], [168, "A week"], [720, "A month"]];
function Limits() {
  const g = useGame(), purse = useFloor((s) => s.purse)!, [value, setValue] = useState(String(purse.limit)), [busy, setBusy] = useState(false), [rest, setRest] = useState<number | null>(null), { toast } = useApp();
  const lost = Math.max(0, -purse.net), v = Number(value), ok = Number.isInteger(v) && v >= 0 && v <= 100000, on = purse.break_until && purse.break_until > Date.now() + g.offset;
  return (
    <div className="grid gap-6">
      <section className="grid gap-3">
        <h3 className="font-medium">Most you can lose in a day</h3>
        <div className="grid gap-1.5"><p className="flex justify-between text-sm text-soft"><span>{purse.net > 0 ? `You're ${n(purse.net)} ahead today` : `${n(lost)} lost today`}</span><span>{n(purse.limit)}</span></p><div className="well h-2 overflow-hidden rounded-full bg-veil"><div className="h-full rounded-full bg-accent" style={{ width: `${purse.limit ? Math.min(100, (lost / purse.limit) * 100) : 100}%` }} /></div></div>
        <div className="flex items-end gap-3"><div className="flex-1"><Field label="New limit" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 6))} /></div><Button className="w-auto!" busy={busy} disabled={!ok || !value || v === purse.limit} onClick={async () => { setBusy(true); if (await g.limit(v)) toast(v < purse.limit ? "Limit lowered" : "The higher limit starts tomorrow"); setBusy(false); }}>Save</Button></div>
        <p className="text-sm text-soft">{purse.next_limit !== null ? `From tomorrow your limit is ${n(purse.next_limit)}. ` : ""}A lower limit counts at once, a higher one from tomorrow.</p>
      </section>
      <section className="grid gap-3">
        <h3 className="font-medium">Take a break</h3>
        {on ? <p className="text-soft">You're on a break until {full(new Date(purse.break_until!).toISOString())}. It can be made longer, not shorter.</p> : <p className="text-soft">The games stay closed for you. Walking around, the shop and trades stay open.</p>}
        <div className="flex flex-wrap gap-2">{RESTS.map(([h, label]) => <Button key={h} size="sm" look="quiet" className="w-auto!" onClick={() => setRest(h)}>{label}</Button>)}</div>
      </section>
      <Note>If playing stops being fun, here or anywhere, talking to someone helps. gamblingtherapy.org is free and in many languages.</Note>
      <Confirm open={rest !== null} onClose={() => setRest(null)} title="Take a break?" action="Start the break" body={`You won't be able to play for ${RESTS.find((r) => r[0] === rest)?.[1].toLowerCase()}. This can't be undone early.`} onConfirm={async () => { await g.pause(rest!); setRest(null); }} />
    </div>
  );
}

// ───────── fairness
type Row = { key: string; what: string; won: number; bet: number; check: (() => Promise<boolean>) | null };
const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const KINDS = { slots: "Slots", roulette: "Roulette", blackjack: "Blackjack", duels: "Dice", plinko: "Star drop", wheel: "Lucky wheel", mines: "Crystal cave", rocket: "Comet" } as const;
type Kind = keyof typeof KINDS;
const SEEDED: Kind[] = ["slots", "plinko", "wheel", "mines"];
const played = (p: Proofs, game: "plinko" | "wheel" | "mines"): Row[] => p.plays.filter((x) => x.game === game).map((x) => ({ key: `p${x.id}`, what: `Game ${x.nonce}`, won: x.won, bet: x.bet, check: x.seed ? async () => (await hashOf(x.seed!)) === x.hash && (game === "plinko" ? same(await starWay(x.seed!, x.client, x.nonce), x.result) : game === "wheel" ? (await wheelField(x.seed!, x.client, x.nonce)) === x.result[0] : await cave(x)) : null }));
/** Every tile that was opened has to agree with where the bombs lay: no bomb until the last one, and one there only if the game was lost. */
const cave = async (x: Proofs["plays"][number]) => { const b = await bombs(x.seed!, x.client, x.nonce, x.pick); return x.result.every((t, i) => b.includes(t) === (x.won === 0 && i === x.result.length - 1)); };
const rows = (p: Proofs, me: string): Record<Kind, Row[]> => ({
  plinko: played(p, "plinko"), wheel: played(p, "wheel"), mines: played(p, "mines"),
  rocket: p.rockets.map((r) => ({ key: `c${r.round}`, what: `Burst at ${times(r.crash)}`, won: r.won, bet: r.bet, check: async () => (await hashOf(r.seed)) === r.hash && (await crashOf(r.seed, r.round)) === r.crash })),
  slots: p.slots.map((s) => ({ key: `s${s.id}`, what: `Spin ${s.nonce}`, won: s.won, bet: s.bet, check: s.seed ? async () => (await hashOf(s.seed!)) === s.hash && same(await spinStops(s.seed!, s.client, s.nonce), s.stops) : null })),
  roulette: p.roulette.map((r) => ({ key: `r${r.round}`, what: `Number ${r.number}`, won: r.won, bet: r.total, check: async () => (await hashOf(r.seed)) === r.hash && (await rouletteNumber(r.seed, r.round)) === r.number })),
  blackjack: p.blackjack.map((b) => ({ key: `b${b.round}`, what: `Round ${b.round}`, won: b.won, bet: b.bet, check: async () => (await hashOf(b.seed)) === b.hash && same((await shoe(b.seed, b.round)).slice(0, b.first.length), b.first) })),
  duels: p.duels.map((d) => ({ key: `d${d.id}`, what: `Dice ${d.rolls!.slice(-4, -2).join("+")} : ${d.rolls!.slice(-2).join("+")}`, won: d.winner === me ? d.stake * 2 : 0, bet: d.stake, check: async () => (await hashOf(d.seed!)) === d.hash && same(await duelRolls(d.seed!, d.id), d.rolls!) })),
});
function Fairness() {
  const g = useGame(), { fail, toast } = useApp(), fair = useFloor((s) => s.fair), { value: proofs, error, again } = useLoad<Proofs>(casino.proofs), [kind, setKind] = useState<Kind>("slots"), [seen, setSeen] = useState<Record<string, boolean>>({}), [words, setWords] = useState(""), [busy, setBusy] = useState(false);
  const list = proofs ? rows(proofs, g.me.id)[kind] : [];
  const reseed = async () => { setBusy(true); try { const r = await casino.reseed(words || Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("")); g.fairly(r.now); setWords(""); setSeen({}); again(); toast("Old seed shown, a new one is in use"); } catch (e) { fail(e); } setBusy(false); };
  const line = (label: string, value: ReactNode) => <div className="grid gap-0.5"><dt className="text-sm text-soft">{label}</dt><dd className="select-all break-all text-sm tabular-nums">{value}</dd></div>;
  return (
    <div className="grid gap-6">
      <p className="text-soft">Every result comes from a secret number, a seed, that exists before you bet. You see its fingerprint first and the seed itself afterwards. Nobody can swap it without the fingerprint changing, and your browser can work the result out again from it.</p>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">{([["Slots", RETURNS.slots], ["Roulette", RETURNS.roulette], ["Blackjack", RETURNS.blackjack], ["Dice", RETURNS.duel], ["Star drop", `${CUP_RETURNS[0]} to ${CUP_RETURNS[1]}`], ["Lucky wheel", RETURNS.wheel], ["Crystal cave", RETURNS.mines], ["Comet", RETURNS.rocket]] as const).map(([k, v]) => <div key={k}><dt className="text-sm text-soft">{k}</dt><dd className="tabular-nums">{v} %</dd></div>)}</dl>
      <p className="-mt-4 text-sm text-soft">What comes back over a very long time. Blackjack assumes good play, and the slots' pot comes on top. The star drop gives {CUP_RETURNS[0]} % on gentle, {CUP_RETURNS[1]} % on lively and {CUP_RETURNS[2]} % on wild. Parts of a coin are rounded down. This is a game among members: no testing lab has certified it.</p>
      <section className="grid gap-3">
        <div role="radiogroup" aria-label="Game" className="flex flex-wrap gap-1.5">{(Object.keys(KINDS) as Kind[]).map((k) => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={cx("min-h-10 rounded-full px-4 text-sm", kind === k ? "lit glow" : "bg-press text-soft hover:text-ink")}>{KINDS[k]}</button>)}</div>
        {!proofs ? <Loading error={error} again={again} /> : !list.length ? <Note className="py-3">You haven't played this yet.</Note> : (
          <>
            <ul className="max-h-60 overflow-y-auto overscroll-contain">{list.map((r) => <li key={r.key} className="flex min-h-11 items-center justify-between gap-3 border-b border-line last:border-0"><span>{r.what}<span className="text-sm text-soft"> {n(r.bet)} in, {n(r.won)} out</span></span>{!r.check ? <span className="text-sm text-soft">Seed still in use</span> : r.key in seen ? <span className={cx("flex items-center gap-1.5 text-sm", seen[r.key] ? "text-good" : "text-bad")}>{seen[r.key] ? <Check aria-hidden className="size-4" /> : <X aria-hidden className="size-4" />}{seen[r.key] ? "It matches" : "Doesn't match"}</span> : null}</li>)}</ul>
            {list.some((r) => r.check) && <Button look="quiet" className="mx-auto w-auto!" onClick={async () => { const out: Record<string, boolean> = {}; for (const r of list) if (r.check) out[r.key] = await r.check().catch(() => false); setSeen((s) => ({ ...s, ...out })); }}>Check these games</Button>}
          </>
        )}
      </section>
      {fair && SEEDED.includes(kind) && (
        <section className="grid gap-3"><h3 className="font-medium">Your seed for slots, star drop, wheel and cave</h3>
          <dl className="grid gap-2">{line("Fingerprint (SHA-256)", fair.hash)}{line("Your words in it", fair.client)}{line("Games so far", fair.nonce)}</dl>
          <div className="flex items-end gap-3"><div className="flex-1"><Field label="Words for the next seed" placeholder="Random" value={words} maxLength={64} onChange={(e) => setWords(e.target.value.replace(/[^A-Za-z0-9_-]/g, ""))} /></div><Button className="w-auto!" look="quiet" busy={busy} onClick={() => void reseed()}>Show and renew</Button></div>
        </section>
      )}
    </div>
  );
}

// ───────── who is here
export function People({ open, onClose, onTrade, onDice }: { open: boolean; onClose: () => void; onTrade: (id: string) => void; onDice: () => void }) {
  const here = useFloor((s) => s.people), who = usePeople(here);
  return (
    <Dialog open={open} onClose={onClose} title={here.length ? `${here.length + 1} here` : "Only you here"}>
      {here.length ? <ul className="grid gap-1">{here.map((id) => { const p = who(id); return <li key={id} className="flex min-h-14 items-center gap-3"><ProfileButton id={id} name={p?.display_name} onOpen={onClose}><Avatar of={p} size={40} /></ProfileButton><span className="min-w-0 flex-1 truncate">{p?.display_name ?? "…"}</span><IconButton label={`Trade with ${p?.display_name ?? "them"}`} title="Trade" onClick={() => onTrade(id)}><Handshake /></IconButton><IconButton label="Go to the dice" title="Dice" onClick={onDice}><Dices /></IconButton></li>; })}</ul>
        : <Note className="py-4">Tell someone in the chat to come up. Everyone who enters stands on the same floor.</Note>}
    </Dialog>
  );
}
