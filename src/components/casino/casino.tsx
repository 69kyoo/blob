"use client";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointer } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Dela_Gothic_One } from "next/font/google";
import { Gift, Handshake, Menu as Lines, SmilePlus, Users, Volume2, VolumeX } from "lucide-react";
import { Trouble } from "@/components/chat/bits";
import { Button, cx, Dialog, Dots, flow, IconButton, Menu, MenuItem, Slider, Switch } from "@/components/ui";
import { world } from "@/components/world/world";
import { figureOf } from "@/lib/figures";
import { useApp } from "@/lib/app";
import { back } from "@/lib/chat/nav";
import { useMedia } from "@/lib/chat/media";
import { usePeople } from "@/lib/people";
import { useLiveEvent } from "@/lib/realtime";
import { setVolume, useVolume } from "@/lib/volume";
import { BETS_CLOSE, colourOf, heightAt, ROUND, times } from "@/lib/casino/rules";
import { Coin, Counting, n, useTick } from "./bits";
import { EMOTES, STATIONS, type Emote, type StationKey } from "./floor";
import { Aim, Arm, Fighter, Row, Thumbs } from "./hud";
import type { WeaponKey } from "./arms";
import { GameMenu } from "./menu";
import { music, setMusic, useMusic } from "./music";
import { Up } from "./games";
import { Game, GameContext, now, useFloor, useGame } from "./game";
import { Panel } from "./panels";
import { setSound, sound, soundOn, useSound } from "./sound";
import { People, useWaiting, Wallet, type Tab } from "./wallet";

// The way there: the veil over the valley lifts, and a drop flies up through the night with the camera, leaps out of
// the picture and falls onto the island as the player. The way back is the same film backwards.
type Stage = "drop" | "leap" | "floor" | "going";
const FLIGHT = 4200;
const letters = Dela_Gothic_One({ weight: "400", subsets: ["latin", "latin-ext"], variable: "--font-game", display: "swap" });

export default function Casino() {
  const { me, calm, fail } = useApp();
  const [game, setGame] = useState<Game | null>(null), [stage, setStage] = useState<Stage>("drop");
  const first = useRef({ me, calm, fail }), skip = useRef<() => void>(() => {});
  useEffect(() => {
    const { me, calm } = first.current, less = calm || !world.there;
    const g = new Game({ id: me.id, name: me.display_name, aura: me.aura, figure: figureOf(me) }), later: ReturnType<typeof setTimeout>[] = [];
    g.fail = (e) => first.current.fail(e); g.still(calm);
    const off = world.host(g.scene), away = world.visit("casino");
    const landed = () => { setStage("floor"); sound.arrive(); music.land(); later.forEach(clearTimeout); };
    setGame(g); void g.enter(); music.enter();
    if (less) { g.scene.land(); setStage("floor"); music.land(); }
    else {
      setStage("drop"); sound.fly(FLIGHT / 1000);
      g.onLand = landed; g.scene.land((FLIGHT - 1150) / 1000); world.meteor(9);
      later.push(setTimeout(() => setStage("leap"), FLIGHT - 1500), setTimeout(() => world.meteor(6), 1600), setTimeout(landed, FLIGHT + 1500));
      skip.current = () => { skip.current = () => {}; later.forEach(clearTimeout); world.hurry(); g.scene.land(0.15); setStage("leap"); later.push(setTimeout(landed, 2200)); };
    }
    // the island keeps living while the camera draws back
    return () => { later.forEach(clearTimeout); music.leave(); away(); g.leave(); setTimeout(off, calm ? 0 : 1800); };
  }, []);
  useEffect(() => { first.current = { me, calm, fail }; game?.still(calm); }, [me, calm, fail, game]);

  const leaving = useRef(false);
  const home = () => {
    if (leaving.current) return; leaving.current = true;
    if (calm || !world.there) { back(); return; }
    setStage("going"); game?.rise(); game?.scene.leap(); sound.fly(2.6); world.meteor(5);
    setTimeout(back, 720);
  };
  if (game) game.onHome = home;
  // the whole page puts on the look of a game while someone is on the floor
  useLayoutEffect(() => { if (stage !== "floor") return; const h = document.documentElement; h.dataset.game = ""; h.classList.add(letters.variable); return () => { delete h.dataset.game; h.classList.remove(letters.variable); }; }, [stage]);
  useTouches();
  const flying = stage === "drop" || stage === "leap";
  useEffect(() => {
    if (!flying) return;
    const go = (e: KeyboardEvent) => { if (["Escape", "Enter", " "].includes(e.key)) { e.preventDefault(); skip.current(); } };
    addEventListener("keydown", go); return () => removeEventListener("keydown", go);
  }, [flying]);

  return (
    <div role="region" aria-label="Casino" className="fixed inset-0 select-none overflow-hidden" onPointerDown={flying ? () => skip.current() : undefined}>
      {game && <GameContext value={game}><Inside stage={stage} onHome={home} /></GameContext>}
      {!game && <div className="absolute inset-0 grid place-items-center"><Drop /></div>}
    </div>
  );
}
const Drop = () => (
  <motion.div className="lifted relative grid size-36 place-content-center justify-items-center gap-1 rounded-full bg-raised text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ delay: 0.45, duration: 0.4 }}>
    <span className="[perspective:400px]"><motion.span className="block" animate={{ rotateY: 360 }} transition={{ duration: 1.3, repeat: Infinity, ease: "linear" }}><Coin className="size-13!" /></motion.span></span>
    <span role="status" className="text-sm text-soft">Going up</span>
  </motion.div>
);

function Inside({ stage, onHome }: { stage: Stage; onHome: () => void }) {
  const g = useGame(), { me, toast } = useApp(), phone = useMedia("(max-width: 767.98px)"), touch = useMedia("(pointer: coarse)"), low = useMedia("(max-height: 519.98px)");
  const status = useFloor((s) => s.status), seat = useFloor((s) => s.seat), near = useFloor((s) => s.near), here = useFloor((s) => s.people);
  const [tab, setTab] = useState<Tab | null>(null), [withWhom, setWithWhom] = useState<string | null>(null), [people, setPeople] = useState(false); const menu = useFloor((s) => s.menu), film = useFloor((s) => s.fight.busy), [moved, setMoved] = useState(false), [long, setLong] = useState(false);
  const floor = stage === "floor", ok = floor && status === "ok", panel = ok && !!seat, side = !phone || low;
  const show = (t: Tab, who: string | null = null) => { setWithWhom(who); setTab(t); };

  const who = usePeople(here), known = here.map((id) => who(id)).filter((p) => !!p);
  const key = known.map((p) => p.id + p.display_name + p.aura + figureOf(p)).join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => g.meet([{ id: me.id, name: me.display_name, aura: me.aura, figure: figureOf(me) }, ...known.map((p) => ({ id: p.id, name: p.display_name, aura: p.aura, figure: figureOf(p) }))]), [g, key, me.aura, me.display_name, me.decor?.figure]);
  useLiveEvent("casino", ({ trade }) => {
    g.traded(trade); const mine = trade.from === me.id;
    if (trade.status === "open" && !mine) toast("You've been offered a trade"); else if (mine && trade.status === "accepted") toast("Your trade was accepted"); else if (mine && trade.status === "declined") toast("Your trade was declined");
  });
  // Whoever plays for long hears about it, as in any licensed place.
  useEffect(() => { const t = setInterval(() => setLong(true), 45 * 60_000); return () => clearInterval(t); }, []);

  // the camera leaves room for the panel
  const box = useRef<HTMLDivElement>(null), [taken, setTaken] = useState<[number, number]>([0, 0]); // what the panel covers, right and bottom
  useLayoutEffect(() => {
    if (!panel) { g.scene.room(0, 0); setTaken([0, 0]); return; }
    const fit = () => { const r = box.current?.getBoundingClientRect(); if (r) { g.scene.room(...(side ? [(innerWidth - r.left) / innerWidth, 0] : [0, (innerHeight - r.top) / innerHeight]) as [number, number]); setTaken(side ? [innerWidth - r.left, 0] : [0, innerHeight - r.top]); } };
    const watch = new ResizeObserver(fit); watch.observe(box.current!); addEventListener("resize", fit); fit();
    return () => { watch.disconnect(); removeEventListener("resize", fit); };
  }, [g, panel, side]);

  useKeys(g, ok && !menu, () => setMoved(true));
  useEffect(() => { if (seat) setMoved(true); }, [seat]);
  const over = !!tab || people || !!menu || long, was = useRef(over);
  useEffect(() => { if (was.current !== over) (over ? sound.open : sound.close)(); was.current = over; }, [over]);
  const act = near && ok && !seat ? STATIONS[near] : null;
  return (
    <>
      <Surface on={ok} busy={over || panel} onMove={() => setMoved(true)} />
      <Names on={floor && !menu && !film} taken={taken} />
      {/* the drop that flew; once it has landed, it is out of the picture and the game takes over */}
      <motion.div className="pointer-events-none absolute inset-0 z-10 grid place-items-center" initial={false} animate={{ y: stage === "leap" || floor ? "-75vh" : 0 }} transition={{ duration: 0.8, ease: [0.6, 0, 0.8, 0.3] }}>{!floor && <Drop />}</motion.div>

      {ok && !menu && !film && (
        <motion.div initial={{ opacity: 0, y: -40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: flow }} className="pointer-events-none absolute inset-x-0 top-0 z-[15] flex items-start justify-between gap-3 px-[max(1rem,env(safe-area-inset-left))] pt-[max(1rem,env(safe-area-inset-top))] md:px-7 md:pt-6">
          <div className="pointer-events-auto grid justify-items-start gap-2.5">
            <button type="button" onClick={() => show("coins")} aria-label="Open your purse" className="plate flex h-14 items-center gap-2.5 pl-3 pr-6 text-ink max-md:gap-2 max-md:pr-4 transition-[filter] hover:brightness-125"><Coin className="size-8!" /><Purse /></button>
            <Prize />
          </div>
          <Bar phone={phone} onWallet={show} onPeople={() => setPeople(true)} />
        </motion.div>
      )}

      {ok && !menu && !film && !(panel && !side) && (
        <div className={cx("pointer-events-none absolute inset-x-0 z-[11] flex justify-center bottom-[max(1.2rem,env(safe-area-inset-bottom))] md:bottom-8", panel && "pr-[24rem]")}>
          <AnimatePresence>
            {act ? (
              <motion.button key={near} type="button" onClick={() => g.sit(near!)} initial={{ opacity: 0, scale: 0.6, y: 30 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ type: "spring", stiffness: 420, damping: 22 }} className={cx("plate title pointer-events-auto flex min-h-14 items-center gap-3 whitespace-nowrap px-7 text-xl", touch ? !low && "mb-[23rem] max-md:text-base" : "max-md:mb-28")}>{!touch && <kbd className="hint">E</kbd>}{act.act}</motion.button>
            ) : !moved && !panel ? (
              <motion.p key="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ delay: 0.6 }} className={cx(touch ? "mb-[23rem] max-w-[70vw]" : "max-w-[34vw] max-md:mb-28 max-md:max-w-[80vw]", "text-balance text-center font-semibold text-white [text-shadow:0_1px_8px_rgb(20_0_50/0.9),0_0_2px_rgb(20_0_50)]")}>{touch ? "Drag on the left to run, on the right to look. Or tap where you want to go." : "Run with W A S D, jump with space, and once more in the air. Shift dashes, V looks through your own eyes. Tab opens the menu."}</motion.p>
            ) : null}
          </AnimatePresence>
        </div>
      )}
      {ok && !menu && !film && !panel && <div className="pointer-events-none absolute bottom-[max(1.2rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] z-[12] md:bottom-8 md:left-8"><Fighter /></div>}
      {ok && !menu && !panel && <Row />}
      {ok && !menu && !film && touch && !panel && <Thumbs />}

      {panel && !menu && (
        <div className={cx("pointer-events-none absolute z-20 flex", side ? "bottom-0 right-0 top-24 w-[25.5rem] max-w-[48vw] items-center p-7 max-lg:p-4" : "inset-x-0 bottom-0 p-2")}>
          <motion.div ref={box} initial={side ? { x: 120, opacity: 0 } : { y: 120, opacity: 0 }} animate={{ x: 0, y: 0, opacity: 1 }} transition={{ duration: 0.45, ease: flow }} className={cx("plate pointer-events-auto flex w-full", side ? "max-h-[calc(100dvh-9rem)]" : "max-h-[58dvh]")}><Panel onWallet={(t) => show(t as Tab)} /></motion.div>
        </div>
      )}
      <News />
      <Great taken={taken} />

      {floor && status !== "ok" && (
        <div className="absolute inset-0 z-10 grid place-items-center p-6"><div className="plate w-full max-w-md p-8"><Gate onHome={onHome} /></div></div>
      )}
      <Wallet tab={tab} onTab={(t) => { setWithWhom(null); setTab(t); }} withWhom={withWhom} onClose={() => setTab(null)} />
      <People open={people} onClose={() => setPeople(false)} onTrade={(id) => { setPeople(false); show("trades", id); }} onDice={() => { setPeople(false); g.travel("dice"); }} />
      <AnimatePresence>{ok && menu && <GameMenu settings={<Tune />} onWallet={show} onPeople={() => setPeople(true)} onHome={onHome} />}</AnimatePresence>
      <Dialog open={long} onClose={() => setLong(false)} title="You've been here a while"><LongStay onBreak={() => { setLong(false); show("limits"); }} onStay={() => setLong(false)} onHome={() => { setLong(false); onHome(); }} /></Dialog>
    </>
  );
}
function LongStay({ onBreak, onStay, onHome }: { onBreak: () => void; onStay: () => void; onHome: () => void }) {
  const net = useFloor((s) => s.purse?.net ?? 0);
  return <div className="grid gap-5"><p>Another 45 minutes have passed. Today you're {net === 0 ? "exactly even" : `${n(Math.abs(net))} coins ${net > 0 ? "ahead" : "behind"}`}.</p><div className="flex flex-wrap gap-2"><Button className="w-auto!" onClick={onHome}>Back to the chat</Button><Button look="quiet" className="w-auto!" onClick={onBreak}>Take a break</Button><Button look="bare" className="w-auto!" onClick={onStay}>Stay</Button></div></div>;
}

/** Before the first game, and when the floor doesn't answer. */
function Gate({ onHome }: { onHome: () => void }) {
  const g = useGame(), status = useFloor((s) => s.status);
  if (status === "loading") return <p className="grid h-20 place-items-center text-accent"><Dots label="Opening the casino" /></p>;
  if (status === "error") return <div className="grid justify-items-center gap-3"><Trouble onRetry={() => void g.enter()}>The casino didn't open.</Trouble><Button look="bare" className="w-auto!" onClick={onHome}>Back to the chat</Button></div>;
  return (
    <div className="grid justify-items-center gap-5 text-center">
      <h2 className="wide text-3xl">Are you 18 or older?</h2>
      <p className="text-balance text-soft">The games here are the ones from a real casino. The coins are play money: they can't be bought, and they're worth nothing outside.</p>
      <div className="flex flex-wrap justify-center gap-3"><Button look="quiet" className="w-auto!" onClick={onHome}>No, go back</Button><Button className="w-auto!" onClick={() => void g.enter(true)}>I'm 18 or older</Button></div>
    </div>
  );
}

const Purse = () => { const coins = useFloor((s) => s.coins); return <span className="title text-2xl max-md:text-xl"><Counting to={coins} /><span className="sr-only">{n(coins)} coins</span></span>; };
function Bar({ phone, onWallet, onPeople }: { phone: boolean; onWallet: (t: Tab) => void; onPeople: () => void }) {
  const g = useGame(), seat = useFloor((s) => s.seat), here = useFloor((s) => s.people.length), live = useFloor((s) => s.live), waiting = useWaiting(), on = useSound(), level = useVolume(), touch = useMedia("(pointer: coarse)");
  return (
    <div className="plate pointer-events-auto flex h-14 items-center gap-0.5 px-2">
      <span className="relative"><IconButton label={waiting ? `Trades, ${waiting} waiting` : "Trades"} title="Trades" onClick={() => onWallet("trades")}><Handshake /></IconButton>{!!waiting && <span aria-hidden className="pointer-events-none absolute right-0 top-0 grid size-5 place-items-center rounded-full bg-[var(--hot)] text-[0.7rem] font-bold text-white">{waiting}</span>}</span>
      {!phone && <button type="button" onClick={onPeople} aria-label={live ? `${here + 1} here` : "Connecting"} title="Who's here" className="flex h-11 items-center gap-1.5 px-2.5 text-soft transition-colors hover:bg-press hover:text-ink"><Users aria-hidden className="size-5" /><span className="font-semibold tabular-nums">{live ? here + 1 : "…"}</span></button>}
      <Menu trigger={(p) => <IconButton label="Show how you feel" {...p}><SmilePlus /></IconButton>}>
        <div className="flex">{(Object.keys(EMOTES) as Emote[]).map((e, i) => <button key={e} type="button" role="menuitem" aria-label={e} title={`${i + 1}`} onClick={() => g.emote(e)} className="grid size-11 place-items-center text-2xl transition-[scale] hover:bg-press active:scale-75">{EMOTES[e]}</button>)}</div>
      </Menu>
      {!phone && <IconButton label={on ? "Sound off" : "Sound on"} onClick={() => setSound(!on)}>{on && level ? <Volume2 /> : <VolumeX />}</IconButton>}
      <button type="button" onClick={() => g.menu("games")} className="title ml-1 flex h-10 items-center gap-2 bg-[var(--gold)] px-4 text-base text-[#3d1c00] transition-[filter] hover:brightness-110">{phone ? <Lines aria-hidden className="size-5" /> : "Menu"}{phone && <span className="sr-only">Menu</span>}{!touch && !seat && <kbd className="hint h-6 text-xs">Tab</kbd>}</button>
    </div>
  );
}

const AT: Record<string, string> = { slots: "the slots", roulette: "roulette", blackjack: "blackjack", duel: "dice", plinko: "the star drop", wheel: "the lucky wheel", mines: "the crystal cave", rocket: "the comet" };
/** The prize that comes every five minutes: how long still, and then a button to take it. */
function Prize() {
  const g = useGame(), gift = useFloor((s) => s.purse?.gift), got = useFloor((s) => s.prize), [busy, setBusy] = useState(false); useTick(500);
  if (!gift) return null;
  const left = Math.max(0, gift.at - now(g)), s = Math.min(300, Math.ceil(left / 1000)), ready = left <= 0, clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return (
    <div className="relative">
      <button type="button" aria-disabled={!ready || busy || undefined} aria-label={ready ? `Take your prize of ${gift.coins} coins` : `Next prize, ${gift.coins} coins, in ${clock}`} onClick={async () => { if (!ready || busy) return; setBusy(true); await g.gift(); setBusy(false); }}
        className={cx("flex h-13 items-center gap-2.5 pl-2 pr-5 text-left transition-[scale,filter] duration-200", ready ? "lit glow active:scale-90 hover:brightness-110" : "plate cursor-default")}>
        <span className="relative grid size-10 place-items-center">
          <svg viewBox="0 0 40 40" aria-hidden className="absolute inset-0 -rotate-90"><circle cx="20" cy="20" r="17.5" fill="none" stroke="currentColor" strokeWidth="3.5" opacity="0.18" /><circle cx="20" cy="20" r="17.5" fill="none" stroke={ready ? "#ffe07a" : "var(--accent)"} strokeWidth="3.5" strokeLinecap="round" pathLength="1" strokeDasharray={`${1 - left / 300000} 1`} className="transition-[stroke-dasharray] duration-500 ease-linear" /></svg>
          <Gift aria-hidden className={cx("size-5", ready && "ready")} />
        </span>
        <span className="grid leading-tight"><b className="font-semibold tabular-nums">{ready ? "Take it" : clock}</b><span className="flex items-center gap-1 text-sm tabular-nums opacity-85"><Coin />{gift.coins}</span></span>
      </button>
      <AnimatePresence>{got && <motion.p key={got.key} role="status" initial={{ opacity: 0, y: 20, scale: 0.5 }} animate={{ opacity: 1, y: 62, scale: 1 }} exit={{ opacity: 0, y: 84 }} transition={{ type: "spring", stiffness: 260, damping: 14 }} className="wide pointer-events-none absolute left-4 top-0 whitespace-nowrap text-3xl text-white [text-shadow:0_2px_14px_rgb(20_0_50/0.9),0_0_3px_rgb(20_0_50)]">+{got.got} <Coin /></motion.p>}</AnimatePresence>
    </div>
  );
}
/** A great win, across the picture. */
function Great({ taken }: { taken: [number, number] }) {
  const g = useGame(), big = useFloor((s) => s.big), who = usePeople(big ? [big.user] : []), x = big ? big.won / big.staked : 0;
  return (
    <div className="pointer-events-none absolute inset-0 z-[13] grid place-items-center overflow-hidden max-md:top-36" style={{ right: taken[0], bottom: taken[1] }}>
      <AnimatePresence>{big && (
        <motion.div key={big.key} className="relative col-start-1 row-start-1 grid justify-items-center gap-1 px-4 text-center text-white [text-shadow:0_4px_30px_rgb(40_0_80/0.9),0_0_4px_rgb(40_0_80/0.9)]" initial={{ scale: 0.1, opacity: 0, rotate: -8 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} exit={{ opacity: 0, scale: 1.25, transition: { duration: 0.4 } }} transition={{ type: "spring", stiffness: 210, damping: 11 }}>
          <span aria-hidden className="blast absolute left-1/2 top-1/2 -z-10 size-[130vmax] -translate-1/2" />
          <p role="status" className="wide text-balance text-2xl md:text-4xl">{big.user === g.me.id ? "You" : who(big.user)?.display_name ?? "Someone"} {big.what === "jackpot" ? "hit the jackpot" : `won at ${AT[big.what] ?? "the casino"}`}<span className="sr-only"> {n(big.won)} coins</span></p>
          <p aria-hidden className={cx("wide flex items-center gap-[0.18em] leading-none text-[#ffe28a]", big.tier === 3 ? "text-[clamp(3.6rem,13vmin,9rem)]" : "text-[clamp(2.8rem,9vmin,6rem)]")}><Coin className="size-[0.8em]!" /><Up to={big.won} /></p>
          {big.what !== "jackpot" && <p className="wide text-2xl tabular-nums">{x >= 10 ? Math.floor(x) : Math.floor(x * 10) / 10}× the bet</p>}
        </motion.div>)}</AnimatePresence>
    </div>
  );
}
function Tune() {
  const g = useGame(), on = useSound(), level = useVolume(), wild = useFloor((s) => s.wild), first = useFloor((s) => s.first), touch = useMedia("(pointer: coarse)"), peace = useFloor((s) => s.fight.peace), tunes = useMusic(), { calm } = useApp();
  return (
    <div className="grid gap-4">
      <Switch label="Sound" checked={on} onChange={(v) => { setSound(v); if (v) sound.success(); }} />
      <div className="flex min-h-12 items-center justify-between gap-6"><span className="flex-1">Volume</span><span className="w-48"><Slider label="Volume" value={level} disabled={!on} onChange={setVolume} onDone={sound.success} /></span></div>
      <Switch label="Music" hint="The casino's own theme." checked={tunes && on} disabled={!on} onChange={setMusic} />
      <Switch label="First person" hint={touch ? "See the floor through your own eyes." : "See the floor through your own eyes. V switches, and so does the wheel."} checked={first} onChange={(v) => g.view(v)} />
      <Switch label="Play fights" hint="Others can strike you, and you them. Off, nobody can touch you." checked={!peace} onChange={(v) => g.peace(!v)} />
      <Switch label="Wild camera" hint={calm ? "Off while Blob keeps still for you." : "Flights, shaking and warps during games, great moves and great wins. Turn it off if it makes you dizzy."} checked={wild && !calm} disabled={calm} onChange={(v) => g.wild(v)} />
    </div>
  );
}
/** Hovering, pressing, and small menus opening and closing: heard the same everywhere in here. */
function useTouches() {
  useEffect(() => {
    const live = (t: EventTarget | null) => { const b = t instanceof Element ? t.closest<HTMLButtonElement>("button, a[href], [role=switch], select") : null; return b && !b.disabled && b.getAttribute("aria-disabled") !== "true" ? b : null; };
    let over: Element | null = null; const hover = (e: PointerEvent) => { const b = e.pointerType === "mouse" ? live(e.target) : null; if (b && b !== over) sound.hover(); over = b; };
    const down = (e: PointerEvent) => { if (live(e.target)) sound.press(); }, click = (e: MouseEvent) => { if (!e.detail && live(e.target)) sound.press(); };
    const menus = new MutationObserver((all) => { const m = all.at(-1)!.target as Element; (m.getAttribute("aria-expanded") === "true" ? sound.open : sound.close)(); });
    menus.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["aria-expanded"] });
    document.addEventListener("pointerover", hover); document.addEventListener("pointerdown", down, true); document.addEventListener("click", click, true);
    return () => { menus.disconnect(); document.removeEventListener("pointerover", hover); document.removeEventListener("pointerdown", down, true); document.removeEventListener("click", click, true); };
  }, []);
}

function News() {
  const news = useFloor((s) => s.news), who = usePeople(news.flatMap((x) => [x.user, ...(x.by ? [x.by] : [])]).filter((id) => !id.startsWith("doll"))), g = useGame();
  const name = (id: string, whom = false) => (id === g.me.id ? (whom ? "you" : "You") : id.startsWith("doll") ? "a dummy" : who(id)?.display_name ?? "Someone");
  return (
    <div role="status" className="pointer-events-none absolute right-4 top-24 z-10 grid justify-items-end gap-2 md:right-7">
      <AnimatePresence>{news.map((x) => <motion.p layout key={x.id} initial={{ opacity: 0, x: 80 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.4, ease: flow }} className={cx("flex items-center gap-2 px-5 py-2 font-semibold", x.what === "jackpot" ? "lit glow title text-xl" : "plate")}>{x.by ? <>{name(x.by)}<Arm of={x.what as WeaponKey} className="size-6 text-[var(--hot)]" /><span className="sr-only"> knocked out </span>{name(x.user, true)}</> : <span>{name(x.user)} {x.what === "jackpot" ? "hit the jackpot:" : "won"} {n(x.won)}{x.what === "jackpot" ? "!" : ` at ${AT[x.what] ?? "the casino"}`}</span>}</motion.p>)}</AnimatePresence>
    </div>
  );
}

/** Names and feelings over everyone's head, moved with the picture and not with React. */
function Names({ on, taken }: { on: boolean; taken: [number, number] }) {
  const g = useGame(), here = useFloor((s) => s.people), who = usePeople(here), tags = useRef(new Map<string, HTMLDivElement>()), [says, setSays] = useState<Record<string, { e: Emote; at: number }>>({});
  useEffect(() => {
    g.onFrame = () => { for (const [id, el] of tags.current) { const p = g.scene.head(id), life = el.querySelector<HTMLElement>("[data-life]"); if (life) { const h = g.scene.health(id); life.style.opacity = h === null ? "0" : "1"; if (h !== null) (life.firstElementChild as HTMLElement).style.transform = `scaleX(${h})`; } el.style.visibility = p ? "visible" : "hidden"; if (p) { el.style.transform = `translate(${p.x}px,${p.y}px) scale(${p.near})`; el.style.zIndex = String(Math.round(p.near * 100)); } } };
    g.onEmote = (id, e) => { const at = performance.now(); setSays((s) => ({ ...s, [id]: { e, at } })); setTimeout(() => setSays((s) => { if (s[id]?.at !== at) return s; const { [id]: _, ...rest } = s; return rest; }), 2400); };
    return () => { g.onFrame = () => {}; g.onEmote = () => {}; };
  }, [g]);
  if (!on) return null;
  return (
    <div className="pointer-events-none absolute inset-0 isolate" style={{ clipPath: `inset(0 ${taken[0]}px ${taken[1]}px 0)` }}>
      {[g.me.id, ...here, "doll0", "doll1", "doll2"].map((id) => (
        <div key={id} ref={(el) => { if (el) tags.current.set(id, el); else tags.current.delete(id); }} className="invisible absolute left-0 top-0 w-0">
          <div className="absolute bottom-0 left-0 grid -translate-x-1/2 justify-items-center gap-1">
            <AnimatePresence>{says[id] && <motion.span key={says[id].at} aria-hidden initial={{ scale: 0, y: 26, rotate: -20 }} animate={{ scale: 1, y: 0, rotate: 0 }} exit={{ scale: 0.4, y: -24, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 17 }} className="text-5xl drop-shadow-[0_4px_10px_rgb(30_0_60/0.6)]">{EMOTES[says[id].e]}</motion.span>}</AnimatePresence>
            {id !== g.me.id && <span aria-hidden data-life className="bar h-2 w-20 opacity-0 transition-opacity"><i className="bar-life" /></span>}
            {id !== g.me.id && !id.startsWith("doll") && <span className="max-w-40 truncate whitespace-nowrap font-medium text-white [text-shadow:0_1px_6px_rgb(20_0_50/0.95),0_0_2px_rgb(20_0_50)]">{who(id)?.display_name}</span>}
          </div>
        </div>
      ))}
      <div ref={(el) => { if (el) tags.current.set("wheel", el); else tags.current.delete("wheel"); }} aria-hidden className="invisible absolute left-0 top-0 w-0"><Winner /></div>
      <div ref={(el) => { if (el) tags.current.set("rocket", el); else tags.current.delete("rocket"); }} aria-hidden className="invisible absolute left-0 top-0 w-0"><Height /></div>
    </div>
  );
}
/** The number the ball chose, over the wheel for all to see. */
function Winner() {
  const g = useGame(), r = useFloor((s) => s.roulette); useTick();
  const at = now(g) % ROUND, n = r && r.number !== null && r.round === Math.floor(now(g) / ROUND) && at > BETS_CLOSE + 6600 ? r.number : null;
  return <AnimatePresence>{n !== null && <motion.span key={r!.round} initial={{ scale: 0, y: 40, rotate: -14 }} animate={{ scale: 1, y: 0, rotate: 0 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ type: "spring", stiffness: 300, damping: 14 }} className="wide absolute bottom-0 left-0 -ml-12 grid h-20 w-24 place-items-center rounded-[1.6rem] text-5xl text-white shadow-[0_0_0_4px_#ffd87a,0_18px_50px_rgb(20_0_60/0.7)]" style={{ background: n === 0 ? "#0a7d54" : colourOf(n) === "red" ? "#c4184a" : "#241640" }}>{n}</motion.span>}</AnimatePresence>;
}

/** How high the comet is, for those who only see it fly by. */
function Height() {
  const g = useGame(), r = useFloor((s) => s.rocket); useTick(100); if (!r) return null; const t = now(g) - r.flies_at;
  return t < 0 ? null : <span className={cx("wide absolute bottom-0 left-0 w-40 -translate-x-1/2 text-center text-4xl tabular-nums text-white [text-shadow:0_2px_14px_rgb(20_0_50/0.95),0_0_3px_rgb(20_0_50)]", r.crash !== null && "text-[#ff9db0]")}>{times(r.crash ?? heightAt(t))}</span>;
}

// ───────── hands
const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest("input, textarea, select, [contenteditable=true]");
function useKeys(g: Game, on: boolean, onMove: () => void) {
  const moved = useRef(onMove); moved.current = onMove;
  useEffect(() => {
    if (!on) return;
    const down = new Set<string>(), ways: Record<string, [number, number]> = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
    const push = () => { let x = 0, y = 0; for (const k of down) { x += ways[k]![0]; y += ways[k]![1]; } g.scene.push(Math.sign(x), Math.sign(y)); };
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector("[aria-modal=true]")) return;
      const el = e.target as HTMLElement | null, menu = !!el?.closest?.("[role=menu]"), button = !!el?.closest?.("button, a"), sits = !!g.state.seat;
      if (e.code in ways && !sits && !menu) { e.preventDefault(); if (!e.repeat) { down.add(e.code); push(); moved.current(); } }
      else if (e.code === "Space" && !sits && !button) { e.preventDefault(); if (!e.repeat) { g.scene.jump(); moved.current(); } }
      else if (e.code === "KeyE" && !e.repeat && g.state.near && !sits) { e.preventDefault(); g.sit(g.state.near); }
      else if (e.code === "KeyC") { if (!e.repeat) g.scene.crouch(true); }
      else if (e.code === "KeyV" && !sits) { if (!e.repeat) g.view(!g.state.first); }
      else if (e.code === "KeyF" && !sits) { if (!e.repeat) g.strike(); }
      else if (e.code === "KeyR" && !e.repeat && !sits) g.great();
      else if (e.code === "KeyQ" && !e.repeat && !sits) g.nextArm();
      else if (e.key === "Shift" && !e.repeat && !sits && !button) g.scene.dodge();
      else if (e.key === "Tab" && !e.shiftKey && !sits && !menu && document.activeElement === document.body) { e.preventDefault(); g.menu("games"); }
      else if (e.key === "Escape" && !sits && !menu && !button) { e.preventDefault(); g.menu("games"); }
      else if (e.key === "Escape" && sits && !menu) { e.preventDefault(); g.rise(); }
      else if (e.code === "KeyM" && !e.repeat) { setSound(!soundOn()); sound.press(); }
      else if (/^Digit[1-6]$/.test(e.code) && !e.repeat) g.emote(Object.keys(EMOTES)[Number(e.code[5]) - 1] as Emote);
    };
    const lift = (e: KeyboardEvent) => { if (e.code === "KeyC") g.scene.crouch(false); if (e.code === "Space") g.scene.jump(false); if (down.delete(e.code)) push(); }, stop = () => { down.clear(); push(); g.scene.crouch(false); g.scene.jump(false); };
    addEventListener("keydown", press); addEventListener("keyup", lift); addEventListener("blur", stop);
    return () => { stop(); removeEventListener("keydown", press); removeEventListener("keyup", lift); removeEventListener("blur", stop); };
  }, [g, on]);
}

/** The open floor: a thumb on the left walks, anything else turns the view, a short touch walks to that spot. */
function Surface({ on, busy, onMove }: { on: boolean; /** Something else needs the pointer. */ busy: boolean; onMove: () => void }) {
  const g = useGame(), hands = useRef(new Map<number, { x: number; y: number; x0: number; y0: number; t: number; far: boolean; stick: boolean }>()), stick = useRef<HTMLDivElement>(null), knob = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = box.current!; const wheel = (e: WheelEvent) => { e.preventDefault(); g.scene.zoom(Math.exp(Math.max(-80, Math.min(80, e.deltaY)) * 0.0022)); }; el.addEventListener("wheel", wheel, { passive: false }); return () => el.removeEventListener("wheel", wheel); }, [g]);
  // through the own eyes the mouse is held and only turns the head; Esc lets it go
  const first = useFloor((s) => s.first), fine = useMedia("(pointer: fine)"), eyes = on && first && fine && !busy, [held, setHeld] = useState(false);
  const hold = () => { try { void (box.current?.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* dragging turns it too */ } };
  useEffect(() => {
    if (!eyes) return; const el = box.current!; hold();
    const change = () => setHeld(document.pointerLockElement === el), look = (e: MouseEvent) => { if (document.pointerLockElement === el && Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) g.scene.turn(-e.movementX * 0.0023, e.movementY * 0.0023); };
    document.addEventListener("pointerlockchange", change); document.addEventListener("mousemove", look); change();
    return () => { document.removeEventListener("pointerlockchange", change); document.removeEventListener("mousemove", look); if (document.pointerLockElement === el) document.exitPointerLock(); setHeld(false); };
  }, [g, eyes]);
  const down = (e: RPointer) => {
    if (!on) return; if (held && e.pointerType === "mouse") { if (e.button === 0 || e.button === 2) { onMove(); g.strike(); } return; } if (eyes && e.pointerType === "mouse" && e.button === 0) { (document.activeElement as HTMLElement | null)?.blur?.(); hold(); }
    if (e.pointerType === "mouse" && e.button === 2) { onMove(); g.strike(); return; } if (e.pointerType === "mouse" && e.button > 1) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    e.currentTarget.setPointerCapture(e.pointerId);
    const walks = e.pointerType !== "mouse" && e.clientX < innerWidth * 0.45 && e.clientY > innerHeight * 0.4 && !g.state.seat && ![...hands.current.values()].some((h) => h.stick);
    hands.current.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp, far: false, stick: walks });
  };
  const move = (e: RPointer) => {
    const h = hands.current.get(e.pointerId); if (!h) return;
    if (Math.hypot(e.clientX - h.x0, e.clientY - h.y0) > 9) h.far = true;
    if (h.stick) {
      const dx = e.clientX - h.x0, dy = e.clientY - h.y0, l = Math.hypot(dx, dy), k = l > 56 ? 56 / l : 1;
      if (h.far) { g.scene.push((dx * k) / 56, (-dy * k) / 56); onMove(); const s = stick.current!; s.style.opacity = "1"; s.style.transform = `translate(${h.x0}px,${h.y0}px)`; knob.current!.style.transform = `translate(${dx * k}px,${dy * k}px)`; }
    } else {
      const looks = [...hands.current.entries()].filter(([, x]) => !x.stick), other = looks.find(([id]) => id !== e.pointerId)?.[1];
      if (other) { const a = Math.hypot(h.x - other.x, h.y - other.y), b = Math.hypot(e.clientX - other.x, e.clientY - other.y); if (b > 20) g.scene.zoom(a / b); }
      else if (h.far) g.scene.turn(-(e.clientX - h.x) * 0.0055, (e.clientY - h.y) * 0.004);
    }
    h.x = e.clientX; h.y = e.clientY;
  };
  const up = (e: RPointer) => {
    const h = hands.current.get(e.pointerId); if (!h) return; hands.current.delete(e.pointerId);
    if (h.stick) { g.scene.push(0, 0); stick.current!.style.opacity = "0"; }
    if (e.type === "pointerup" && !(eyes && e.pointerType === "mouse") && !h.far && e.timeStamp - h.t < 400) { onMove(); g.scene.tap((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); }
  };
  return (
    <>
    <div ref={box} aria-hidden className={cx("absolute inset-0 touch-none", eyes ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing")} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}>
      <div ref={stick} className="pointer-events-none absolute left-0 top-0 opacity-0 transition-opacity duration-200"><div className="absolute -left-16 -top-16 size-32 rounded-full border-2 border-white/45 bg-white/10" /><div ref={knob} className="absolute -left-7 -top-7 size-14 rounded-full bg-white/80 shadow-[0_6px_20px_rgb(30_0_60/0.5)]" /></div>
    </div>
    {on && first && !busy && <Aim />}
    {eyes && !held && <p className="pointer-events-none absolute inset-x-0 top-[58%] z-[11] text-center font-semibold text-white [text-shadow:0_1px_8px_rgb(20_0_50/0.9),0_0_2px_rgb(20_0_50)]">Click to look round with the mouse</p>}
    </>
  );
}
