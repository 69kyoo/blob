"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { CircleDot, Dices, DoorOpen, Droplets, FerrisWheel, Gem, Rocket, ShoppingBag, Spade, Star, X } from "lucide-react";
import { cx, flow, IconButton } from "@/components/ui";
import { useMedia } from "@/lib/chat/media";
import { WEAPON_KEYS, WEAPONS, type WeaponKey } from "./arms";
import { Coin, n, Symbol } from "./bits";
import { STATIONS, type StationKey } from "./floor";
import { useFloor, useGame, type Page } from "./game";
import { Arm } from "./hud";
import { sound } from "./sound";
import type { Tab } from "./wallet";

const PLACES: { k: StationKey; of: ReactNode; say: string; tint: string }[] = [
  { k: "slots2", of: <Symbol kind={0} size={44} />, say: "Five lines and the pot", tint: "#ff4f9a" }, { k: "rocket", of: <Rocket />, say: "Get off before it bursts", tint: "#ff8a3d" }, { k: "wheel", of: <FerrisWheel />, say: "One turn, many prizes", tint: "#ffc53d" }, { k: "plinko", of: <Star />, say: "Drop a star on the pegs", tint: "#b98bff" }, { k: "mines", of: <Gem />, say: "Crystals, and some bombs", tint: "#6fe3ff" },
  { k: "roulette", of: <CircleDot />, say: "One wheel for everyone", tint: "#ff4060" }, { k: "blackjack", of: <Spade />, say: "Closer to 21", tint: "#5fe0a6" }, { k: "dice", of: <Dices />, say: "One against one", tint: "#ff9ad5" }, { k: "shop", of: <ShoppingBag />, say: "Hats and trails", tint: "#8fa6ff" }, { k: "fountain", of: <Droplets />, say: "Free coins every day", tint: "#7ff0ff" },
];
const WAYS: Record<WeaponKey, { say: string; great: string }> = {
  fists: { say: "The quickest. Four punches, the last one lifts them off the floor.", great: "A star grows over your hand, becomes a galaxy, and blows up." },
  katana: { say: "Quick and long. Three cuts and a spinning one.", great: "One step through everybody. The cuts come when the blade is back." },
  hammer: { say: "Slow and heavy. The third blow cracks the floor.", great: "Up into the sky, and down with a burning star on the end." },
  scythe: { say: "Reaches all around you, twice in one turn.", great: "The moon goes dark, and you cut it in half." },
};
const top = (f: (w: WeaponKey) => number) => Math.max(...WEAPON_KEYS.map(f));
const quick = (w: WeaponKey) => WEAPONS[w].moves.length / WEAPONS[w].moves.reduce((s, x) => s + x.long, 0), hard = (w: WeaponKey) => WEAPONS[w].moves.reduce((s, x) => s + x.dmg, 0) / WEAPONS[w].moves.length, far = (w: WeaponKey) => Math.max(...WEAPONS[w].moves.map((x) => x.reach));
const most = (w: WeaponKey) => ({ Speed: quick(w) / top(quick), Force: hard(w) / top(hard), Reach: far(w) / top(far) });

/** The game menu: a list on one side, what it opens beside it, and the player standing in the light next to both. */
export function GameMenu({ settings, onWallet, onPeople, onHome }: { settings: ReactNode; onWallet: (t: Tab) => void; onPeople: () => void; onHome: () => void }) {
  const g = useGame(), page = useFloor((s) => s.menu)!, seat = useFloor((s) => s.seat), here = useFloor((s) => s.people.length), side = useMedia("(min-width: 760px) and (min-height: 480px)"), wide = useMedia("(min-width: 1240px) and (min-height: 480px)"), box = useRef<HTMLDivElement>(null);
  const shut = () => g.menu(null);
  useEffect(() => { box.current!.querySelector<HTMLElement>("[aria-current]")?.focus({ preventScroll: true }); g.scene.room(side ? (wide ? 0.6 : 0.52) : 0, side ? 0 : 0.5); return () => g.scene.room(0, 0); }, [g, side, wide]);
  const list: { name: string; page?: Page; act?: () => void; note?: ReactNode }[] = [
    { name: "Games", page: "games" }, { name: "Weapons", page: "weapons" }, { name: "Purse", act: () => { shut(); onWallet("coins"); } }, { name: "Players", act: () => { shut(); onPeople(); }, note: here + 1 }, { name: "Settings", page: "settings" }, { name: "How to play", page: "help" },
  ];
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); shut(); return; }
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key], items = [...e.currentTarget.querySelectorAll<HTMLElement>("nav button")], i = items.indexOf(document.activeElement as HTMLElement); if (by && i >= 0) { e.preventDefault(); items.at((i + by) % items.length)?.focus(); sound.hover(); }
    if (e.key === "Tab") { const all = [...e.currentTarget.querySelectorAll<HTMLElement>("button, input, [tabindex='0']")].filter((x) => !x.hasAttribute("disabled") && x.offsetParent), first = all[0], last = all.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); } }
  };
  return (
    <motion.div ref={box} role="dialog" aria-modal="true" aria-label="Menu" onKeyDown={keys} className={cx("absolute inset-0 z-30", side ? "flex justify-end" : "flex flex-col justify-end")} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.18 } }}>
      <button type="button" tabIndex={-1} aria-hidden onClick={shut} className="absolute inset-0 cursor-default" />
      <motion.div aria-hidden className={cx("slash", !side ? "slash-low" : !wide && "slash-mid")} initial={side ? { x: "60%" } : { y: "60%" }} animate={{ x: 0, y: 0 }} exit={side ? { x: "70%" } : { y: "70%" }} transition={{ duration: 0.42, ease: flow }} />
      <div className={cx("relative", wide ? "grid h-full w-[58rem] grid-cols-[15.5rem_minmax(0,1fr)] gap-8 py-16 pl-28 pr-10" : side ? "flex h-full w-[33rem] flex-col justify-center gap-4 py-16 pl-8 pr-6" : "grid h-[68dvh] grid-rows-[auto_minmax(0,1fr)] gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-9")}>
        <nav aria-label="Menu" className={cx(wide ? "grid content-center justify-items-start gap-1" : side ? "flex flex-wrap gap-1" : "-mx-4 flex gap-1 overflow-x-auto px-4 pb-2 [scrollbar-width:none]")}>
          {list.map((x, i) => { const on = x.page === page; return (
            <motion.button key={x.name} type="button" aria-current={on ? "page" : undefined} onClick={() => (x.page ? g.menu(x.page) : x.act!())} initial={wide ? { opacity: 0, x: 90 } : false} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.06 + i * 0.045, duration: 0.4, ease: flow }}
              className={cx("entry title", on && "entry-on", wide ? "text-3xl" : "shrink-0 whitespace-nowrap text-lg")}>{x.name}{x.note !== undefined && <span className="ml-2 text-base tabular-nums opacity-70">{x.note}</span>}</motion.button>); })}
          <motion.button type="button" onClick={() => { shut(); onHome(); }} initial={wide ? { opacity: 0, x: 90 } : false} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.36, duration: 0.4, ease: flow }} className={cx("flex items-center gap-2 font-semibold text-soft hover:text-ink", wide ? "mt-6 min-h-11 px-4" : "min-h-11 shrink-0 whitespace-nowrap px-3")}><DoorOpen aria-hidden className="size-5" />Back to the chat</motion.button>
        </nav>
        <motion.section key={page} aria-label={list.find((x) => x.page === page)?.name} initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, ease: flow }} className={cx("min-h-0 overflow-y-auto overscroll-contain", wide && "my-auto max-h-full py-4 pr-2")}>
          {page === "games" ? <Games /> : page === "weapons" ? <Weapons seated={!!seat} /> : page === "settings" ? <div className="max-w-md">{settings}</div> : <Help onWallet={(t) => { shut(); onWallet(t); }} />}
        </motion.section>
      </div>
      <IconButton label="Close the menu" onClick={shut} className="absolute! right-5 top-5 z-10"><X /></IconButton>
    </motion.div>
  );
}

function Games() {
  const g = useGame(), daily = useFloor((s) => s.purse?.daily), pot = useFloor((s) => s.pot);
  const go = (k: StationKey) => { if (k !== "slots2") return g.travel(k); const free = ([2, 1, 3, 0, 4] as const).map((i) => `slots${i}` as StationKey).find((s) => g.scene.freeSeat(s) >= 0); g.travel(free ?? k); };
  return (
    <ul className="grid grid-cols-2 gap-3 p-1.5">
      {PLACES.map(({ k, of, say, tint }) => (
        <li key={k}><button type="button" onClick={() => go(k)} className="place w-full" style={{ "--tint": tint } as React.CSSProperties}>
          <span aria-hidden className="place-mark">{of}</span>
          <span className="min-w-0"><span className="title block text-lg leading-tight max-md:text-[0.9rem]">{k === "slots2" ? "Slot machines" : STATIONS[k].name}</span><span className="block text-sm text-soft max-md:hidden">{k === "slots2" ? <>The pot holds {n(pot)} <Coin /></> : k === "fountain" && !daily ? "You've had today's coins" : say}</span></span>
        </button></li>))}
    </ul>
  );
}
function Weapons({ seated }: { seated: boolean }) {
  const g = useGame(), f = useFloor((s) => s.fight), [over, setOver] = useState<WeaponKey | null>(null), w = over ?? f.arms, stats = most(w);
  return (
    <div className="grid gap-5 p-1.5">
      <div role="radiogroup" aria-label="Weapon" className="grid grid-cols-4 gap-2.5">{WEAPON_KEYS.map((k) => <button key={k} type="button" role="radio" aria-checked={f.arms === k} aria-label={WEAPONS[k].name} onPointerEnter={(e) => { if (e.pointerType === "mouse") setOver(k); }} onPointerLeave={() => setOver(null)} onClick={() => g.arm(k)} className={cx("slot aspect-square w-full", f.arms === k && "slot-on")}><Arm of={k} className="size-[58%]" /></button>)}</div>
      <div className="grid gap-3">
        <h3 className="title text-3xl">{WEAPONS[w].name}</h3><p className="max-w-md text-soft">{WAYS[w].say}</p>
        <dl className="grid max-w-md grid-cols-[4.5rem_1fr] items-center gap-x-4 gap-y-2">{Object.entries(stats).map(([name, v]) => <div key={name} className="contents"><dt className="text-sm font-semibold">{name}</dt><dd className="bar h-3"><i className="bar-gold" style={{ transform: `scaleX(${Math.min(1, v)})` }} /><span className="sr-only">{Math.round(Math.min(1, v) * 10)} of 10</span></dd></div>)}</dl>
        <p className="max-w-md"><b className="title mr-2 text-lg text-[var(--ice)]">{WEAPONS[w].great}</b>{WAYS[w].great}</p>
      </div>
      <p className="max-w-md text-sm text-soft">{f.peace ? "Play fights are off for you. Turn them on in Settings." : seated ? "Stand up to fight. Nobody can touch you while you sit at a game." : "It's only play: no coins are at stake, and whoever goes down is up again in a moment. Three dummies stand in the pink ring to practise on."}</p>
    </div>
  );
}
const KEYS: [string, string][] = [["W A S D", "Run"], ["Space", "Jump, longer for higher. Again in the air for a second jump"], ["Shift", "Dash, once in the air too. Nothing can hit you meanwhile"], ["C while running", "Slide. Standing, hold it to walk"], ["V", "First person and back"], ["Mouse", "Look round, wheel for closer"], ["F or right click", "Strike, again and again for a row. In first person a left click does it too"], ["R", "Great move, once your power is full"], ["Q", "Next weapon"], ["E", "Sit down at a game"], ["Tab", "This menu"], ["Esc", "Stand up"], ["1 to 6", "Wave, laugh and the rest"], ["M", "Sound on or off"]];
function Help({ onWallet }: { onWallet: (t: Tab) => void }) {
  const touch = useMedia("(pointer: coarse)");
  return (
    <div className="grid max-w-lg gap-5 text-pretty p-1.5">
      {touch ? <p>Drag on the left to run, on the right to look, or tap where you want to go. The big button strikes, the arrows dash, the stars let your great move loose. Jump again in the air, hold the lower arrows to slide, and the eye takes you into first person.</p>
        : <dl className="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-1.5">{KEYS.map(([a, b]) => <div key={a} className="contents"><dt><kbd className="hint h-auto min-h-7 w-auto px-2 py-0.5">{a}</kbd></dt><dd className="text-soft">{b}</dd></div>)}</dl>}
      <p>Jump against the wall of light at the back and keep running: you'll run along it. Jump again to kick off. The discs behind the roulette table lead up to the crown.</p>
      <p>Walk up to a game and sit down. Roulette, blackjack and the comet are shared: everyone here plays the same round. Dice are one against one.</p>
      <p>Every blow you land or take fills your power. When it's full, let the great move go.</p>
      <p>Every five minutes there's a small prize for you, each one bigger than the last. It waits until you take it, and starts small again each day.</p>
      <p>Coins are play money. Everyone starts with 1,000, and the fountain gives more every day. They can't be bought or paid out, only won, spent in the shop, or traded.</p>
      <p className="flex flex-wrap gap-2"><button type="button" onClick={() => onWallet("fair")} className="key min-h-11 rounded-full bg-press px-5 font-semibold">Is it fair?</button><button type="button" onClick={() => onWallet("limits")} className="key min-h-11 rounded-full bg-press px-5 font-semibold">Limits and breaks</button></p>
    </div>
  );
}
