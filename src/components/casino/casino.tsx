"use client";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointer } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpFromLine, CircleHelp, DoorOpen, Handshake, MapPin, SmilePlus, Users, Volume2, VolumeX } from "lucide-react";
import { Cell, useBlob } from "@/components/blob/stage";
import { Trouble } from "@/components/chat/bits";
import { Button, cx, Dialog, Dots, flow, IconButton, Menu, MenuItem } from "@/components/ui";
import { world } from "@/components/world/world";
import { useApp } from "@/lib/app";
import { back } from "@/lib/chat/nav";
import { useMedia } from "@/lib/chat/media";
import { usePeople } from "@/lib/people";
import { useLiveEvent } from "@/lib/realtime";
import { BETS_CLOSE, colourOf, ROUND } from "@/lib/casino/rules";
import { Coin, Counting, n, useTick } from "./bits";
import { EMOTES, STATIONS, type Emote, type StationKey } from "./floor";
import { Game, GameContext, now, useFloor, useGame } from "./game";
import { Panel } from "./panels";
import { setSound, sound, soundOn } from "./sound";
import { People, useWaiting, Wallet, type Tab } from "./wallet";

// The way there: the chat's chambers flow into one drop, the drop flies up through the night with the camera, leaps out of
// the picture and falls onto the island as the player. The way back is the same film backwards.
type Stage = "drop" | "leap" | "floor" | "going";
const FLIGHT = 4200;

export default function Casino() {
  const { me, calm, fail } = useApp();
  const blob = useBlob();
  const [game, setGame] = useState<Game | null>(null), [stage, setStage] = useState<Stage>("drop");
  const first = useRef({ me, calm, fail }), skip = useRef<() => void>(() => {});
  useEffect(() => {
    const { me, calm } = first.current, less = calm || !world.there;
    const g = new Game({ id: me.id, name: me.display_name, aura: me.aura }), later: ReturnType<typeof setTimeout>[] = [];
    g.fail = (e) => first.current.fail(e); g.scene.calm(calm);
    const off = world.host(g.scene), away = world.visit("casino");
    const landed = () => { setStage("floor"); sound.arrive(); blob.pulse(1); later.forEach(clearTimeout); };
    setGame(g); void g.enter();
    if (less) { g.scene.land(); setStage("floor"); }
    else {
      setStage("drop"); sound.fly(FLIGHT / 1000);
      g.onLand = landed; g.scene.land((FLIGHT - 1150) / 1000); world.meteor(9);
      later.push(setTimeout(() => setStage("leap"), FLIGHT - 1500), setTimeout(() => world.meteor(6), 1600), setTimeout(landed, FLIGHT + 1500));
      skip.current = () => { skip.current = () => {}; later.forEach(clearTimeout); world.hurry(); g.scene.land(0.15); setStage("leap"); later.push(setTimeout(landed, 2200)); };
    }
    // the island keeps living while the camera draws back
    return () => { later.forEach(clearTimeout); away(); g.leave(); setTimeout(off, calm ? 0 : 1800); };
  }, [blob]);
  useEffect(() => { first.current = { me, calm, fail }; game?.scene.calm(calm); }, [me, calm, fail, game]);

  const leaving = useRef(false);
  const home = () => {
    if (leaving.current) return; leaving.current = true;
    if (calm || !world.there) { back(); return; }
    setStage("going"); game?.rise(); game?.scene.leap(); sound.fly(2.6); world.meteor(5);
    setTimeout(back, 720);
  };
  if (game) game.onHome = home;
  const flying = stage === "drop" || stage === "leap";
  useEffect(() => {
    if (!flying) return;
    const go = (e: KeyboardEvent) => { if (["Escape", "Enter", " "].includes(e.key)) { e.preventDefault(); skip.current(); } };
    addEventListener("keydown", go); return () => removeEventListener("keydown", go);
  }, [flying]);

  return (
    <div role="region" aria-label="Casino" className="fixed inset-0 select-none overflow-hidden" onPointerDown={flying ? () => skip.current() : undefined}>
      {game && <GameContext value={game}><Inside stage={stage} onHome={home} /></GameContext>}
      {!game && <Cell name="main" round className="absolute left-1/2 top-1/2 size-36 -translate-1/2"><Drop /></Cell>}
    </div>
  );
}
const Drop = () => (
  <motion.div className="absolute inset-0 grid place-content-center justify-items-center gap-1 text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ delay: 0.45, duration: 0.4 }}>
    <span className="[perspective:400px]"><motion.span className="block" animate={{ rotateY: 360 }} transition={{ duration: 1.3, repeat: Infinity, ease: "linear" }}><Coin className="size-13!" /></motion.span></span>
    <span role="status" className="text-sm text-soft">Going up</span>
  </motion.div>
);

function Inside({ stage, onHome }: { stage: Stage; onHome: () => void }) {
  const g = useGame(), { me, toast } = useApp(), phone = useMedia("(max-width: 767.98px)"), touch = useMedia("(pointer: coarse)"), low = useMedia("(max-height: 519.98px)");
  const status = useFloor((s) => s.status), seat = useFloor((s) => s.seat), near = useFloor((s) => s.near), here = useFloor((s) => s.people);
  const [tab, setTab] = useState<Tab | null>(null), [withWhom, setWithWhom] = useState<string | null>(null), [people, setPeople] = useState(false), [help, setHelp] = useState(false), [moved, setMoved] = useState(false), [long, setLong] = useState(false);
  const floor = stage === "floor", ok = floor && status === "ok", panel = ok && !!seat, side = !phone || low;
  const show = (t: Tab, who: string | null = null) => { setWithWhom(who); setTab(t); };

  const who = usePeople(here), known = here.map((id) => who(id)).filter((p) => !!p);
  const key = known.map((p) => p.id + p.display_name + p.aura).join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => g.meet([{ id: me.id, name: me.display_name, aura: me.aura }, ...known.map((p) => ({ id: p.id, name: p.display_name, aura: p.aura }))]), [g, key, me.aura, me.display_name]);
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

  useKeys(g, ok, () => setMoved(true));
  useEffect(() => { if (seat) setMoved(true); }, [seat]);
  const act = near && ok && !seat ? STATIONS[near] : null;
  return (
    <>
      <Surface on={ok} onMove={() => setMoved(true)} />
      <Names on={floor} taken={taken} />
      {/* the drop that flew, and then the purse */}
      <div className={cx("pointer-events-none absolute inset-x-0 z-10 flex justify-center", stage === "drop" ? "inset-y-0 items-center" : stage === "leap" ? "-top-56" : stage === "going" ? "inset-y-0 items-center" : "top-[max(1.4rem,env(safe-area-inset-top))] md:top-8")}>
        <Cell name="main" round className={cx("pointer-events-auto", floor ? "h-12" : "size-36")}>
          <AnimatePresence mode="popLayout" initial={false}>{floor ? <TopBar key="bar" ok={ok} phone={phone} onWallet={show} onPeople={() => setPeople(true)} onHelp={() => setHelp(true)} onHome={onHome} /> : <Drop key="drop" />}</AnimatePresence>
        </Cell>
      </div>

      {ok && !(panel && !side) && (
        <div className={cx("pointer-events-none absolute inset-x-0 z-[11] flex flex-col items-center gap-9 bottom-[max(1.6rem,env(safe-area-inset-bottom))] md:bottom-9", panel && "pr-[24rem]")}>
          <AnimatePresence>
            {act ? (
              <motion.div key={near} initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.5 }} transition={{ duration: 0.35, ease: flow }} className="pointer-events-auto">
                <Cell name="act" from="dock" round><button type="button" onClick={() => g.sit(near!)} className="flex min-h-12 items-center gap-3 whitespace-nowrap rounded-full px-6 text-lg font-medium transition-[scale] duration-300 active:scale-95">{act.act}{!touch && <kbd className="grid size-7 place-items-center rounded-lg bg-press text-sm">E</kbd>}</button></Cell>
              </motion.div>
            ) : !moved && !panel ? (
              <motion.p key="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ delay: 0.6 }} className={cx(touch ? "max-w-[56vw]" : "max-w-[90vw]", "text-balance text-center font-medium text-white [text-shadow:0_1px_8px_rgb(20_0_50/0.9),0_0_2px_rgb(20_0_50)]")}>{touch ? "Drag on the left to walk, on the right to look. Or tap where you want to go." : "Walk with W A S D or the arrows, jump with space, drag to look. Or click where you want to go."}</motion.p>
            ) : null}
          </AnimatePresence>
          <div className="pointer-events-auto"><Cell name="dock" from="main" round className="flex items-center gap-1 px-1.5"><Dock /></Cell></div>
        </div>
      )}
      {ok && touch && !panel && <button type="button" aria-label="Jump" onPointerDown={(e) => { e.preventDefault(); g.scene.jump(); }} onClick={(e) => { if (!e.detail) g.scene.jump(); }} className="lifted absolute bottom-32 right-6 z-10 grid size-16 place-items-center rounded-full bg-raised/85 text-ink active:scale-90"><ArrowUpFromLine aria-hidden className="size-6" /></button>}

      {panel && (
        <div className={cx("pointer-events-none absolute z-20 flex", side ? "bottom-0 right-0 top-24 w-[25.5rem] max-w-[48vw] items-center p-8 max-lg:p-6" : "inset-x-0 bottom-0 p-3")}>
          <div ref={box} className={cx("pointer-events-auto w-full", side ? "max-h-full" : "")}>
            <Cell name="panel" from="main" className={cx("flex", side ? "max-h-[calc(100dvh-10rem)]" : "max-h-[56dvh]")}><Panel onWallet={(t) => show(t as Tab)} /></Cell>
          </div>
        </div>
      )}
      <News />

      {floor && status !== "ok" && (
        <div className="absolute inset-0 z-10 grid place-items-center p-6"><Cell name="panel" from="main" className="w-full max-w-md p-7"><Gate onHome={onHome} /></Cell></div>
      )}
      <Wallet tab={tab} onTab={(t) => { setWithWhom(null); setTab(t); }} withWhom={withWhom} onClose={() => setTab(null)} />
      <People open={people} onClose={() => setPeople(false)} onTrade={(id) => { setPeople(false); show("trades", id); }} onDice={() => { setPeople(false); g.travel("dice"); }} />
      <Dialog open={help} onClose={() => setHelp(false)} title="How this place works">
        <div className="grid gap-4 text-pretty">
          <p>Walk up to a game and sit down. Roulette and blackjack are shared tables: everyone here plays the same round. Dice are one against one.</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 text-sm">{[["W A S D, arrows", "Walk"], ["Space", "Jump"], ["Drag, wheel", "Look round, closer or further"], ["E", "Sit down"], ["Esc", "Stand up"], ["1 to 6", "Wave, laugh and the rest"]].map(([a, b]) => <div key={a} className="contents"><dt className="font-medium">{a}</dt><dd className="text-soft">{b}</dd></div>)}</dl>
          <p>Coins are play money. Everyone starts with 1,000, and the fountain gives more every day. They can't be bought or paid out, only won, spent in the shop, or traded.</p>
          <div className="flex flex-wrap gap-2"><Button size="sm" look="quiet" className="w-auto!" onClick={() => { setHelp(false); show("fair"); }}>Is it fair?</Button><Button size="sm" look="quiet" className="w-auto!" onClick={() => { setHelp(false); show("limits"); }}>Limits and breaks</Button></div>
        </div>
      </Dialog>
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

function TopBar({ ok, phone, onWallet, onPeople, onHelp, onHome }: { ok: boolean; phone: boolean; onWallet: (t: Tab) => void; onPeople: () => void; onHelp: () => void; onHome: () => void }) {
  const coins = useFloor((s) => s.coins), here = useFloor((s) => s.people.length), live = useFloor((s) => s.live), waiting = useWaiting(), [on, setOn] = useState(soundOn);
  return (
    <motion.div className="flex h-12 items-center gap-0.5 px-1.5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, delay: 0.1 }}>
      {ok && (
        <>
          <button type="button" onClick={() => onWallet("coins")} aria-label={`${n(coins)} coins, open your purse`} className="flex h-11 min-w-24 items-center gap-2 rounded-full px-4 text-lg font-medium transition-colors hover:bg-press"><Coin /><Counting to={coins} /></button>
          <span className="relative"><IconButton label={waiting ? `Trades, ${waiting} waiting` : "Trades"} title="Trades" onClick={() => onWallet("trades")}><Handshake /></IconButton>{!!waiting && <span aria-hidden className="lit pointer-events-none absolute right-0.5 top-0.5 grid size-4.5 place-items-center rounded-full text-[0.65rem] font-bold">{waiting}</span>}</span>
          <button type="button" onClick={onPeople} aria-label={live ? `${here + 1} here` : "Connecting"} title="Who's here" className="flex h-11 items-center gap-1.5 rounded-full px-3 text-soft transition-colors hover:bg-press hover:text-ink"><Users aria-hidden className="size-5" /><span className="tabular-nums">{live ? here + 1 : "…"}</span></button>
          <IconButton label={on ? "Turn the sound off" : "Turn the sound on"} onClick={() => { setSound(!on); setOn(!on); if (!on) sound.press(); }}>{on ? <Volume2 /> : <VolumeX />}</IconButton>
          {!phone && <IconButton label="How this place works" onClick={onHelp}><CircleHelp /></IconButton>}
        </>
      )}
      <button type="button" onClick={onHome} aria-label="Back to the chat" className="flex h-11 items-center gap-2 rounded-full px-3 text-soft transition-colors hover:bg-press hover:text-ink md:pr-4"><DoorOpen aria-hidden className="size-5" />{!phone && "Back to the chat"}</button>
    </motion.div>
  );
}

const PLACES: StationKey[] = ["slots2", "roulette", "blackjack", "dice", "shop", "fountain"];
function Dock() {
  const g = useGame(), daily = useFloor((s) => s.purse?.daily);
  const go = (k: StationKey) => { if (k !== "slots2") return g.travel(k); const free = ([2, 1, 3, 0, 4] as const).map((i) => `slots${i}` as StationKey).find((s) => g.scene.freeSeat(s) >= 0); g.travel(free ?? k); };
  return (
    <>
      <Menu align="start" trigger={(p) => <button type="button" {...p} className="flex min-h-11 items-center gap-2 rounded-full px-4 transition-colors hover:bg-press"><MapPin aria-hidden className="size-5 text-soft" />Go to</button>}>
        {PLACES.map((k) => <MenuItem key={k} onSelect={() => go(k)}>{k === "slots2" ? "Slot machines" : STATIONS[k].name}{k === "fountain" && daily && <span className="ml-auto pl-4 text-sm text-accent">free coins</span>}</MenuItem>)}
      </Menu>
      <Menu trigger={(p) => <IconButton label="Show how you feel" {...p}><SmilePlus /></IconButton>}>
        <div className="flex">{(Object.keys(EMOTES) as Emote[]).map((e, i) => <button key={e} type="button" role="menuitem" aria-label={e} title={`${i + 1}`} onClick={() => g.emote(e)} className="grid size-11 place-items-center rounded-full text-2xl transition-[scale] hover:bg-press active:scale-75">{EMOTES[e]}</button>)}</div>
      </Menu>
    </>
  );
}

function News() {
  const news = useFloor((s) => s.news), who = usePeople(news.map((x) => x.user)), g = useGame();
  return (
    <div role="status" className="pointer-events-none absolute inset-x-0 top-28 z-10 grid justify-items-center gap-2 px-4">
      <AnimatePresence>{news.map((x) => <motion.p layout key={x.id} initial={{ opacity: 0, y: -14, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.5, ease: flow }} className={cx("rounded-full px-5 py-2", x.what === "jackpot" ? "lit glow wide text-xl" : "lifted bg-raised")}>{x.user === g.me.id ? "You" : who(x.user)?.display_name ?? "Someone"} {x.what === "jackpot" ? "hit the jackpot:" : "won"} {n(x.won)}{x.what === "jackpot" ? "!" : ` at ${x.what === "duel" ? "dice" : x.what}`}</motion.p>)}</AnimatePresence>
    </div>
  );
}

/** Names and feelings over everyone's head, moved with the picture and not with React. */
function Names({ on, taken }: { on: boolean; taken: [number, number] }) {
  const g = useGame(), here = useFloor((s) => s.people), who = usePeople(here), tags = useRef(new Map<string, HTMLDivElement>()), [says, setSays] = useState<Record<string, { e: Emote; at: number }>>({});
  useEffect(() => {
    g.onFrame = () => { for (const [id, el] of tags.current) { const p = g.scene.head(id); el.style.visibility = p ? "visible" : "hidden"; if (p) { el.style.transform = `translate(${p.x}px,${p.y}px) scale(${p.near})`; el.style.zIndex = String(Math.round(p.near * 100)); } } };
    g.onEmote = (id, e) => { const at = performance.now(); setSays((s) => ({ ...s, [id]: { e, at } })); setTimeout(() => setSays((s) => { if (s[id]?.at !== at) return s; const { [id]: _, ...rest } = s; return rest; }), 2400); };
    return () => { g.onFrame = () => {}; g.onEmote = () => {}; };
  }, [g]);
  if (!on) return null;
  return (
    <div className="pointer-events-none absolute inset-0 isolate" style={{ clipPath: `inset(0 ${taken[0]}px ${taken[1]}px 0)` }}>
      {[g.me.id, ...here].map((id) => (
        <div key={id} ref={(el) => { if (el) tags.current.set(id, el); else tags.current.delete(id); }} className="invisible absolute left-0 top-0 w-0">
          <div className="absolute bottom-0 left-0 grid -translate-x-1/2 justify-items-center gap-1">
            <AnimatePresence>{says[id] && <motion.span key={says[id].at} aria-hidden initial={{ scale: 0, y: 26, rotate: -20 }} animate={{ scale: 1, y: 0, rotate: 0 }} exit={{ scale: 0.4, y: -24, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 17 }} className="text-5xl drop-shadow-[0_4px_10px_rgb(30_0_60/0.6)]">{EMOTES[says[id].e]}</motion.span>}</AnimatePresence>
            {id !== g.me.id && <span className="max-w-40 truncate whitespace-nowrap font-medium text-white [text-shadow:0_1px_6px_rgb(20_0_50/0.95),0_0_2px_rgb(20_0_50)]">{who(id)?.display_name}</span>}
          </div>
        </div>
      ))}
      <div ref={(el) => { if (el) tags.current.set("wheel", el); else tags.current.delete("wheel"); }} aria-hidden className="invisible absolute left-0 top-0 w-0"><Winner /></div>
    </div>
  );
}
/** The number the ball chose, over the wheel for all to see. */
function Winner() {
  const g = useGame(), r = useFloor((s) => s.roulette); useTick();
  const at = now(g) % ROUND, n = r && r.number !== null && r.round === Math.floor(now(g) / ROUND) && at > BETS_CLOSE + 6600 ? r.number : null;
  return <AnimatePresence>{n !== null && <motion.span key={r!.round} initial={{ scale: 0, y: 40, rotate: -14 }} animate={{ scale: 1, y: 0, rotate: 0 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ type: "spring", stiffness: 300, damping: 14 }} className="wide absolute bottom-0 left-0 -ml-12 grid h-20 w-24 place-items-center rounded-[1.6rem] text-5xl text-white shadow-[0_0_0_4px_#ffd87a,0_18px_50px_rgb(20_0_60/0.7)]" style={{ background: n === 0 ? "#0a7d54" : colourOf(n) === "red" ? "#c4184a" : "#241640" }}>{n}</motion.span>}</AnimatePresence>;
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
      else if (e.code === "Space" && !sits && !button) { e.preventDefault(); g.scene.jump(); }
      else if (e.code === "KeyE" && !e.repeat && g.state.near && !sits) { e.preventDefault(); g.sit(g.state.near); }
      else if (e.key === "Escape" && sits && !menu) { e.preventDefault(); g.rise(); }
      else if (/^Digit[1-6]$/.test(e.code) && !e.repeat) g.emote(Object.keys(EMOTES)[Number(e.code[5]) - 1] as Emote);
    };
    const lift = (e: KeyboardEvent) => { if (down.delete(e.code)) push(); }, stop = () => { down.clear(); push(); };
    addEventListener("keydown", press); addEventListener("keyup", lift); addEventListener("blur", stop);
    return () => { stop(); removeEventListener("keydown", press); removeEventListener("keyup", lift); removeEventListener("blur", stop); };
  }, [g, on]);
}

/** The open floor: a thumb on the left walks, anything else turns the view, a short touch walks to that spot. */
function Surface({ on, onMove }: { on: boolean; onMove: () => void }) {
  const g = useGame(), hands = useRef(new Map<number, { x: number; y: number; x0: number; y0: number; t: number; far: boolean; stick: boolean }>()), stick = useRef<HTMLDivElement>(null), knob = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = box.current!; const wheel = (e: WheelEvent) => { e.preventDefault(); g.scene.zoom(Math.exp(Math.max(-80, Math.min(80, e.deltaY)) * 0.0022)); }; el.addEventListener("wheel", wheel, { passive: false }); return () => el.removeEventListener("wheel", wheel); }, [g]);
  const down = (e: RPointer) => {
    if (!on || (e.pointerType === "mouse" && e.button > 1)) return;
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
    if (e.type === "pointerup" && !h.far && e.timeStamp - h.t < 400) { onMove(); g.scene.tap((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); }
  };
  return (
    <div ref={box} aria-hidden className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div ref={stick} className="pointer-events-none absolute left-0 top-0 opacity-0 transition-opacity duration-200"><div className="absolute -left-16 -top-16 size-32 rounded-full border-2 border-white/45 bg-white/10" /><div ref={knob} className="absolute -left-7 -top-7 size-14 rounded-full bg-white/80 shadow-[0_6px_20px_rgb(30_0_60/0.5)]" /></div>
    </div>
  );
}
