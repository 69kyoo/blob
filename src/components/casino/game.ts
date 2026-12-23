"use client";
import { createContext, useContext, useSyncExternalStore } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { joinChannel } from "@/lib/channel";
import { casino } from "@/lib/casino/api";
import { BETS_CLOSE, PLAY_BETS, ROUND, SLOT_BETS } from "@/lib/casino/rules";
import type { HatKey, TrailKey } from "@/lib/casino/things";
import type { Bets, Cave, Duel, Floor, Item, Look as Worn, Purse, Rocket, RouletteRound, Spin, Table, Trade, Ware } from "@/lib/casino/types";
import { BlobError } from "@/lib/errors";
import type { AuraKey } from "@/lib/auras";
import { figureOf, type FigureKey } from "@/lib/figures";
import { world } from "../world/world";
import { WEAPON_KEYS, type WeaponKey } from "./arms";
import type { Blow } from "./arms";
import { music } from "./music";
import { EMOTES, STATIONS, type Emote, type StationKey } from "./floor";
import { fitsHigh } from "./moves";
import { createScene, type Scene, type Step } from "./scene";
import { sound } from "./sound";

// One visit to the casino: what the database says, what the others do, and the scene that shows both.
export type State = {
  status: "loading" | "age" | "ok" | "error"; error: unknown;
  purse: Purse | null;
  /** What the purse shows. It waits for the reels, the ball and the cards. */
  coins: number;
  items: Item[]; shop: Ware[]; roulette: RouletteRound | null; last: number[]; table: Table | null; duels: Duel[]; trades: Trade[]; pot: number;
  fair: Floor["fair"] | null;
  near: StationKey | null; seat: { key: StationKey; i: number } | null; people: string[]; live: boolean;
  spinning: boolean; spin: (Spin & { bet: number }) | null; slotBet: number;
  bets: Bets; betting: boolean; lastBets: Bets; duel: { duel: Duel; shown: boolean } | null;
  /** Good news about anyone, newest last. */
  news: { id: number; user: string; what: string; won: number; by?: string }[];
  /** How the play fights stand for me: life and power from 0 to 1, and how many blows met in a row. */
  fight: { hp: number; power: number; arms: WeaponKey; peace: boolean; down: boolean; busy: boolean }; row: { n: number; key: number }; outs: number; menu: Page | null;
  /** A great win, mine or someone else's, for the whole picture. */
  big: { key: number; user: string; what: string; won: number; staked: number; tier: 2 | 3 } | null;
  /** What the newer games have in common, and what each remembers. */
  playBet: number; busy: boolean; risk: number; pick: number; mines: number; cave: Cave | null; rocket: Rocket | null; bursts: number[]; past: Record<"plinko" | "wheel" | "mines", number[]>;
  wild: boolean; /** Through the own eyes instead of from behind. */ first: boolean; prize: { key: number; got: number } | null;
  /** What the last game brought me; key changes each time. */
  result: { key: number; won: number; staked: number; game: string } | null;
};
/** What the game menu shows. */
export type Page = "games" | "weapons" | "settings" | "help";
type Person = { id: string; name: string; aura: AuraKey; figure: FigureKey };
const sum = (b: Bets) => Object.values(b).reduce((n, x) => n + x, 0);
/** How far a win shakes the world: 0 a normal win, 1 a fine one, 2 the valley hears it, 3 a supernova. */
export function power(won: number, staked: number, what = ""): 0 | 1 | 2 | 3 {
  if (what === "jackpot") return 3;
  const x = won / Math.max(1, staked); if (x < 2) return 0;
  return (x >= 100 && won >= 1000) || won >= 10000 ? 3 : (x >= 25 && won >= 250) || won >= 2500 ? 2 : x >= 10 ? 1 : 0;
}
/** When a comet has got so high, in ms after it took off. */
export const climb = (h: number) => (Math.log(h / 100) / 0.16) * 1000;
const FILM: Record<string, number> = { slots: 2800, jackpot: 2800, plinko: 2900, wheel: 5000 };
export const now = (g: Game) => Date.now() + g.offset;

export class Game {
  state: State = { status: "loading", error: null, purse: null, coins: 0, items: [], shop: [], roulette: null, last: [], table: null, duels: [], trades: [], pot: 0, fair: null, near: null, seat: null, people: [], live: false,
    spinning: false, spin: null, slotBet: 10, bets: {}, betting: false, lastBets: {}, duel: null, news: [], result: null,
    big: null, playBet: 10, busy: false, risk: 0, pick: 6, mines: 4, cave: null, rocket: null, bursts: [], past: { plinko: [], wheel: [], mines: [] }, wild: true, first: false, prize: null, fight: { hp: 1, power: 0, arms: "katana", peace: false, down: false, busy: false }, row: { n: 0, key: 0 }, outs: 0, menu: null };
  scene: Scene; offset = 0;
  /** Set by the interface: names and colours, a place for troubles, and what to do at the door home. */
  fail: (e: unknown) => void = () => {}; onHome: () => void = () => {}; onStation: (k: StationKey) => void = () => {}; onEmote: (id: string, e: Emote) => void = () => {}; onFrame: () => void = () => {}; onLand: (() => void) | null = null;
  private listeners = new Set<() => void>(); private known = new Map<string, Person>(); private worn = new Map<string, Worn>(); private floor: RealtimeChannel | null = null; private ends: (() => void)[] = []; private gone = false;
  private held = 0; private sent: Step & { at: number } = { x: 0, z: 0, a: 0, vx: 0, vz: 0, s: null, at: 0 }; private waved = 0; private timer: ReturnType<typeof setInterval> | null = null; private betTimer: ReturnType<typeof setTimeout> | null = null;
  private asked = { roulette: 0, table: "" }; private frames = 0; private count = 0; private looksDue = new Set<string>(); private confirmed: Bets = {}; private present = new Set<string>(); private laterSteps = new Map<string, Step>();

  constructor(readonly me: Person) {
    this.scene = createScene(me.id, { name: me.name, aura: me.aura, figure: me.figure, hat: null, trail: null }, {
      near: (near) => this.set({ near }),
      heading: () => this.tell(),
      arrived: (k) => { if (k === "home") this.onHome(); else this.sit(k); },
      sound: (n, row) => { const f = this.onLand; if (n === "land" && f) { this.onLand = null; f(); } else if (this.gone) return; else if (n === "peg") sound.peg(row ?? 0); else sound[n](); },
      boom: (at, force) => world.boom(at, force),
      view: (first) => this.view(first),
      frame: () => { this.frames = performance.now(); this.onFrame(); this.fighting(); },
      fight: {
        send: (b) => { if (this.present.size) void this.floor?.send({ type: "broadcast", event: "f", payload: { u: this.me.id, ...b } satisfies Blow & { u: string } }); },
        sound: { ...sound, great: (w) => { sound.great(w); music.dive({ fists: 4.75, katana: 3.35, hammer: 3.2, scythe: 3.0 }[w]); } },
        met: (n) => this.set({ row: { n, key: this.state.row.key + 1 } }),
        out: (who, by, w) => { if (by === this.me.id) this.set({ outs: this.state.outs + 1 }); if (!who.startsWith("doll") || by === this.me.id) this.newsOf(who, w, 0, by); },
      },
    });
    this.known.set(me.id, me);
    try { const b = Number(localStorage.getItem("blob:casino-bet")); if ((SLOT_BETS as readonly number[]).includes(b)) this.state.slotBet = b; const p = Number(localStorage.getItem("blob:casino-play")); if ((PLAY_BETS as readonly number[]).includes(p)) this.state.playBet = p; this.state.wild = localStorage.getItem("blob:casino-camera") !== "calm"; this.scene.wild(this.state.wild); if (localStorage.getItem("blob:casino-view") === "eyes") { this.state.first = true; this.scene.view(true); } const w = localStorage.getItem("blob:casino-weapon") as WeaponKey; if (WEAPON_KEYS.includes(w)) this.scene.arm(w); this.scene.peace(localStorage.getItem("blob:casino-fights") === "off"); } catch { /* starts at ten */ }
  }
  subscribe = (l: () => void) => { this.listeners.add(l); return () => void this.listeners.delete(l); };
  set(patch: Partial<State>) { this.state = { ...this.state, ...patch }; this.listeners.forEach((l) => l()); }

  // ───── coming and going
  async enter(adult = false) {
    this.set({ status: "loading" });
    try {
      const f = await casino.enter(adult);
      if (this.gone) return;
      if (f.status === "age") { this.set({ status: "age" }); return; }
      this.offset = f.now - Date.now(); this.scene.clock(this.offset); this.scene.pot(f.pot); this.scene.roulette(f.roulette); this.scene.table(f.blackjack);
      const mine = f.roulette.bets.find((b) => b.user === this.me.id)?.bets ?? {}; this.confirmed = mine;
      this.set({ status: "ok", error: null, purse: f.purse, coins: f.purse.coins, items: f.items, shop: f.shop, roulette: f.roulette, last: f.last, table: f.blackjack, duels: f.duels, trades: f.trades, pot: f.pot, fair: f.fair, bets: mine, cave: f.mines, rocket: f.rocket, bursts: f.bursts });
      this.scene.cave(f.mines); this.scene.rocket(f.rocket); this.scene.risk(this.state.risk);
      this.dress(); this.join();
    } catch (error) { if (!this.gone) this.set({ status: "error", error }); }
  }
  /** After the connection was away for a while. */
  private async again() {
    try { const f = await casino.enter(); if (this.gone || f.status === "age") return; this.offset = f.now - Date.now(); this.scene.clock(this.offset); this.scene.roulette(f.roulette); this.scene.table(f.blackjack); this.scene.pot(f.pot); this.set({ purse: f.purse, ...(this.held ? {} : { coins: f.purse.coins }), items: f.items, shop: f.shop, roulette: f.roulette, last: f.last, table: f.blackjack, duels: f.duels, trades: f.trades, pot: f.pot, bursts: f.bursts }); if (!this.state.busy && (f.mines || this.state.cave?.won === null)) { this.scene.cave(f.mines); this.set({ cave: f.mines }); } if (f.rocket) this.flown(f.rocket, true); this.dress(); } catch { /* the next round asks again */ }
  }
  private join() {
    if (this.ends.length) return;
    const me = this.me.id; let first = true;
    this.ends.push(joinChannel("casino:floor", { presence: { key: me }, broadcast: { self: false } }, (c) => {
      c.on("broadcast", { event: "m" }, ({ payload }) => { const p = payload as Step & { u: string }; if (this.fits(p)) this.heard(p.u, p); })
        .on("broadcast", { event: "e" }, ({ payload }) => { const p = payload as { u: string; e: Emote }; if (this.present.has(p.u) && p.e in EMOTES) this.emoted(p.u, p.e); })
        .on("broadcast", { event: "f" }, ({ payload }) => { const p = payload as { u: string }; if (this.present.has(p.u) && p.u !== me) this.scene.heard(p.u, p); })
        .on("broadcast", { event: "s" }, ({ payload }) => { const p = payload as { u: string; m: number; stops?: number[]; way?: number[]; risk?: number; at?: number }; if (!this.present.has(p.u)) return;
          if (Array.isArray(p.way)) { if (p.way.length === 12 && p.way.every((x) => x === 0 || x === 1)) this.scene.star(p.way, 0, false); return; }
          if (typeof p.at === "number") { if (Number.isInteger(p.at) && p.at >= 0 && p.at < 49 && !(this.state.busy && this.state.seat?.key === "wheel")) this.scene.lucky(p.at, false); return; }
          if ( !(p.m >= 0 && p.m < 5) || (this.state.seat?.key === `slots${p.m}`)) return; if (Array.isArray(p.stops) && p.stops.length === 3 && p.stops.every((n) => Number.isInteger(n) && n >= 0 && n < 24)) this.scene.halt(p.m, p.stops, false); else this.scene.pull(p.m); })
        .on("presence", { event: "sync" }, () => {
          const all = c.presenceState<Partial<Step>>(), ids = new Set(Object.keys(all).filter((id) => id !== me));
          for (const id of this.present) if (!ids.has(id)) this.scene.gone(id);
          for (const id of ids) if (!this.present.has(id)) { const p = all[id]![0]!; const at = this.fits(p) ? p : undefined; if (at) this.laterSteps.set(id, at as Step); this.show(id); setTimeout(() => this.tell(true), 200 + Math.random() * 1200); }
          this.present = ids; this.set({ people: [...ids] });
        });
    }, (s, c) => {
      if (s === "SUBSCRIBED") { this.floor = c; this.set({ live: true }); void c.track(this.scene.mine()); if (!first) void this.again(); first = false; }
      else { this.floor = null; this.set({ live: false }); }
    }));
    this.ends.push(joinChannel("casino:tables", {}, (c) => {
      c.on("broadcast", { event: "win" }, ({ payload }) => { const p = payload as { user: string; game: string; won: number; bet?: number; pot: number }; this.pot(p.pot); if (p.user !== me) setTimeout(() => { if (!this.gone) this.cheer(p.user, p.game, p.won, p.bet ?? p.won / 10); }, FILM[p.game] ?? 0); })
        .on("broadcast", { event: "rocket" }, ({ payload }) => this.flown(payload as Rocket))
        .on("broadcast", { event: "roulette" }, ({ payload }) => this.settled(payload as RouletteRound))
        .on("broadcast", { event: "bets" }, ({ payload }) => {
          const p = payload as { round: number; user: string; bets: Bets; total: number }, r = this.state.roulette; if (!r || p.round < r.round) return;
          const base = r.round === p.round ? r : { round: p.round, hash: "", number: null, seed: null, bets: [] }, bets = [...base.bets.filter((b) => b.user !== p.user), ...(p.total ? [{ user: p.user, bets: p.bets, total: p.total, won: null }] : [])];
          this.round({ ...base, bets }); if (p.user !== me) sound.chip();
        })
        .on("broadcast", { event: "blackjack" }, ({ payload }) => this.atTable(payload as Table))
        .on("broadcast", { event: "duel" }, ({ payload }) => this.duelled(payload as Duel))
        .on("broadcast", { event: "look" }, ({ payload }) => { const p = payload as Worn; this.worn.set(p.id, p); this.show(p.id); });
    }, () => {}));
    let i = 0; this.timer = setInterval(() => { this.beat(); if (++i % 20 === 0) this.fetchLooks(); }, 100);
    this.ends.push(() => clearInterval(this.timer!));
    this.looksDue.add(me);
  }
  leave() {
    this.gone = true; if (this.betTimer) { clearTimeout(this.betTimer); void this.sendBets(); }
    this.ends.forEach((f) => f()); this.ends = []; this.floor = null; this.listeners.clear(); clearTimeout(this.rest);
    this.onFrame = this.onHome = this.fail = () => {}; this.onLand = null;
  }
  private fits = (p: Partial<Step> | undefined): p is Step => !!p && [p.x, p.z, p.a, p.vx, p.vz].every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 60) && (p.s == null || typeof p.s === "string") && (p.w == null || (Number.isInteger(p.w) && !!WEAPON_KEYS[p.w])) && (p.h == null || fitsHigh(p.h));
  private heard(id: string, p: Step) { if (!this.present.has(id)) this.laterSteps.set(id, p); else this.scene.moved(id, p); }

  // ───── people
  /** Names and colours, as soon as they are known. */
  meet(list: Person[]) { for (const p of list) { const was = this.known.get(p.id); if (was && was.name === p.name && was.aura === p.aura && was.figure === p.figure) continue; this.known.set(p.id, p); this.show(p.id); } }
  private show(id: string) {
    if (id !== this.me.id && !this.present.has(id) && !this.laterSteps.has(id)) return;
    const p = this.known.get(id), w = this.worn.get(id); if (!w) this.looksDue.add(id);
    this.scene.person(id, { name: p?.name ?? "", aura: p?.aura ?? "violet", figure: p?.figure ?? figureOf({ id }), hat: id === this.me.id ? this.hat() : w?.hat ?? null, trail: id === this.me.id ? this.trail() : w?.trail ?? null }, this.laterSteps.get(id)); this.laterSteps.delete(id);
  }
  private fetchLooks() { const ids = [...this.looksDue].filter((id) => id !== this.me.id).slice(0, 60); this.looksDue.clear(); if (ids.length) casino.looks(ids).then((all) => all.forEach((w) => { this.worn.set(w.id, w); this.show(w.id); })).catch(() => {}); }
  private hat = () => (this.state.items.find((i) => i.id === this.state.purse?.hat)?.key as HatKey | undefined) ?? null;
  private trail = () => (this.state.items.find((i) => i.id === this.state.purse?.trail)?.key as TrailKey | undefined) ?? null;
  dress() { this.scene.person(this.me.id, { name: this.me.name, aura: this.me.aura, figure: this.me.figure, hat: this.hat(), trail: this.trail() }); }
  /**
   * Movement travels only when it changes, and rarer the more people there are: every message goes to everyone here,
   * and the plan allows a hundred a second for the whole community.
   */
  private tell(force = false) {
    const c = this.floor; if (!c || this.gone) return;
    const m = this.scene.mine(), s = this.sent, at = performance.now(), moving = Math.hypot(m.vx, m.vz) > 0.3, moved = Math.hypot(s.vx, s.vz) > 0.3;
    const turned = moving && moved && Math.abs(Math.atan2(Math.sin(Math.atan2(m.vx, m.vz) - Math.atan2(s.vx, s.vz)), Math.cos(Math.atan2(m.vx, m.vz) - Math.atan2(s.vx, s.vz)))) > 0.16;
    // leaving the ground, landing, a second jump or a wall: the others can't guess those
    const h = m.h ?? [0, 0, 0], was = s.h ?? [0, 0, 0], feet = h[2] !== was[2] || (h[2] === 1 && h[1] > was[1] + 3), odd = h[2] !== 0 && at - s.at > 420;
    const off = Math.hypot(s.x + (moved ? s.vx * (at - s.at) / 1000 : 0) - m.x, s.z + (moved ? s.vz * (at - s.at) / 1000 : 0) - m.z) > 0.7;
    if (!force && m.s === s.s && m.w === s.w && m.p === s.p && moving === moved && !turned && !off && !feet && !odd && !(moving && at - s.at > 2400)) return;
    const n = this.present.size + 1, gap = n < 2 ? 1500 : Math.min(2500, Math.max(130, (n * Math.max(2, n * 0.6) * 1000) / 60));
    if (at - s.at < (moving !== moved || feet || m.s !== s.s ? gap * 0.5 : gap)) return;
    const r = (x: number) => Math.round(x * 100) / 100, step: Step = { x: r(m.x), z: r(m.z), a: r(m.a), vx: moving ? r(m.vx) : 0, vz: moving ? r(m.vz) : 0, s: m.s, w: m.w, p: m.p, ...(h[0] || h[1] || h[2] || was[0] || was[2] ? { h } : {}) };
    this.sent = { ...step, at }; if (n > 1) void c.send({ type: "broadcast", event: "m", payload: { u: this.me.id, ...step } });
    // whoever comes later finds everyone where they rest
    if (!moving) { clearTimeout(this.rest); this.rest = setTimeout(() => { if (this.floor === c && !this.gone) void c.track(step); }, 2500); }
  }
  private rest: ReturnType<typeof setTimeout> | undefined;
  emote(e: Emote) { const t = performance.now(); if (t - this.waved < 900) return; this.waved = t; this.emoted(this.me.id, e); if (this.present.size) void this.floor?.send({ type: "broadcast", event: "e", payload: { u: this.me.id, e } }); }
  private emoted(id: string, e: Emote) { this.scene.feel(id, e); this.onEmote(id, e); }
  private newsOf(user: string, what: string, won: number, by?: string) { const id = ++this.count; this.set({ news: [...this.state.news.slice(-2), { id, user, what, won, by }] }); setTimeout(() => { if (!this.gone) this.set({ news: this.state.news.filter((n) => n.id !== id) }); }, 6500); }

  // ───── the purse
  /** Money I win stays out of sight until the game has shown it. */
  private purse(p: Purse) { this.set({ purse: p, ...(this.held ? {} : { coins: p.coins }) }); }
  /** An animation is over: what the purse holds by now may be seen. The newest balance is kept as it comes, so an older one never covers it. */
  private reveal = () => { this.held--; if (!this.gone && !this.held && this.state.purse) this.set({ coins: this.state.purse.coins }); };
  private pay = (n: number) => this.set({ coins: Math.max(0, this.state.coins - n) });
  private pot(n: number) { this.scene.pot(n); this.set({ pot: n }); }
  private outcome(game: string, won: number, staked: number) {
    this.set({ result: { key: ++this.count, won, staked, game } });
    if (won > staked) this.cheer(this.me.id, game, won, staked); else if (won < staked && game !== "mines" && game !== "rocket") sound.lose();
  }
  /** Everyone sees a win; how much of the world takes part depends on how good it was. */
  private cheer(user: string, what: string, won: number, staked: number) {
    const tier = power(won, staked, what), mine = user === this.me.id;
    if (tier < 2) { this.scene.burst(user, won); if (mine) { sound.win(won / staked); this.scene.punch(0.35 + tier * 0.5); } if (tier) world.meteor(3); if (!mine) this.newsOf(user, what, won); return; }
    const big = { key: ++this.count, user, what, won, staked, tier: tier as 2 | 3 }, wait = this.calm ? 0.1 : tier === 3 ? 1.15 : 0.6;
    if (this.state.big && this.state.big.tier > tier) { this.newsOf(user, what, won); return; }
    this.scene.nova(user, big.tier); sound.nova(wait, tier === 3); music.dive(wait); if (tier === 3) music.duck(0.5, 5);
    setTimeout(() => { if (this.gone) return; world.meteor(tier === 3 ? 16 : 7); if (what === "jackpot") this.scene.jackpot(user); this.set({ big }); setTimeout(() => { if (!this.gone && this.state.big?.key === big.key) this.set({ big: null }); }, tier === 3 ? 6500 : 3600); }, wait * 1000);
  }
  calm = false;
  still(on: boolean) { this.calm = on; this.scene.calm(on); }
  view(first: boolean) { if (first === this.state.first) return; this.scene.view(first); this.set({ first }); try { localStorage.setItem("blob:casino-view", first ? "eyes" : "behind"); } catch { /* lasts until the tab closes */ } }
  wild(on: boolean) { this.scene.wild(on); this.set({ wild: on }); try { localStorage.setItem("blob:casino-camera", on ? "wild" : "calm"); } catch { /* lasts until the tab closes */ } }
  private guard = async <T,>(f: () => Promise<T>): Promise<T | null> => { try { return await f(); } catch (e) { sound.no(); this.fail(e); return null; } };

  // ───── the play fights
  private fighting() {
    const f = this.scene.fighter(), was = this.state.fight, hp = Math.ceil(f.hp) / 100, power = Math.round(f.power * 100) / 100;
    if (hp !== was.hp || power !== was.power || f.arms !== was.arms || f.peace !== was.peace || f.down !== was.down || f.busy !== was.busy) { if (power >= 1 && was.power < 1) sound.full(); this.set({ fight: { ...f, hp, power } }); }
  }
  arm(w: WeaponKey) { if (w === this.state.fight.arms) return; this.scene.arm(w); try { localStorage.setItem("blob:casino-weapon", w); } catch { /* lasts until the tab closes */ } }
  nextArm(by = 1) { const i = WEAPON_KEYS.indexOf(this.state.fight.arms); this.arm(WEAPON_KEYS[(i + by + WEAPON_KEYS.length) % WEAPON_KEYS.length]!); }
  peace(on: boolean) { this.scene.peace(on); try { localStorage.setItem("blob:casino-fights", on ? "off" : "on"); } catch { /* fine */ } }
  strike() { if (this.state.fight.peace) return; this.scene.strike(); }
  great() { if (!this.state.fight.peace && !this.scene.great() && this.state.fight.power < 1) sound.no(); }
  /** The game menu: the camera turns to the player meanwhile. */
  menu(page: Page | null) { this.set({ menu: page }); this.scene.pose(!!page && !this.state.seat, page === "weapons"); }

  // ───── walking up to things
  sit(key: StationKey) {
    if (key === "home") return this.onHome();
    const at = this.scene.seated(); if (at?.key === key) return;
    let i = this.scene.freeSeat(key); const hand = key === "blackjack" ? this.state.table?.hands.find((h) => h.user === this.me.id && h.won === null) : undefined; if (hand) i = hand.seat;
    if (i < 0) { sound.no(); this.fail(new BlobError(key === "blackjack" ? "casino_full" : "casino_taken")); return; }
    if (key !== "rocket") sound.hush("table"); sound.open();
    this.scene.sit(key, i); this.set({ seat: { key, i }, result: null }); this.onStation(key);
    if (key === "roulette") void this.look(); if (key === "rocket") void this.askRocket();
  }
  rise() { if (!this.state.seat) return; sound.hush("table"); sound.close(); this.set({ seat: null, result: null }); this.scene.fitting(undefined, undefined); this.scene.rise(); }
  travel(key: StationKey) { this.menu(null); this.rise(); if (this.frames && performance.now() - this.frames < 600) this.scene.travel(key); else this.sit(key); }

  // ───── slots
  bet(n: number) { this.set({ slotBet: n }); sound.press(); try { localStorage.setItem("blob:casino-bet", String(n)); } catch { /* fine */ } }
  async spin() {
    const { seat, spinning, slotBet: bet, coins } = this.state; if (spinning || !seat?.key.startsWith("slots")) return;
    if (coins < bet) { sound.no(); this.fail(new BlobError("casino_poor")); return; }
    const m = Number(seat.key.slice(5)), began = performance.now(); this.set({ spinning: true, spin: null, result: null }); this.pay(bet); this.scene.pull(m); sound.pull();
    const seen = this.present.size > 0 && this.present.size < 10; if (seen) void this.floor?.send({ type: "broadcast", event: "s", payload: { u: this.me.id, m } });
    this.held++;
    try {
      const r = await casino.spin(bet); if (this.gone) return; this.purse(r.purse);
      if (seen) void this.floor?.send({ type: "broadcast", event: "s", payload: { u: this.me.id, m, stops: r.stops } });
      await new Promise<void>((done) => { let once = false; const end = () => { if (!once) { once = true; done(); } }; this.scene.halt(m, r.stops, false, end); setTimeout(end, 5200); });
      if (this.gone) return;
      this.reveal(); this.pot(r.pot); this.set({ spin: { ...r, bet }, fair: this.state.fair && { ...this.state.fair, nonce: r.nonce } });
      this.outcome(r.jackpot ? "jackpot" : "slots", r.won, bet);
    } catch (e) { this.held--; this.scene.slack(m); if (!this.gone) { this.set({ coins: this.held ? this.state.coins + bet : this.state.purse?.coins ?? 0 }); sound.no(); this.fail(e); } }
    // Never faster than once in 2.5 seconds, and never by itself: what strict regulators ask of real machines.
    finally { await new Promise((f) => setTimeout(f, Math.max(0, 2500 - (performance.now() - began)))); if (!this.gone) this.set({ spinning: false }); }
  }

  // ───── roulette
  private round(r: RouletteRound) { this.scene.roulette(r); this.set({ roulette: r }); }
  private async look() { const k = Math.floor(now(this) / ROUND); try { const r = await casino.roulette(k); if (this.gone) return; this.offset = r.now - Date.now(); this.scene.clock(this.offset); if (this.state.roulette?.round !== k || !this.state.roulette.hash) this.round({ ...r, bets: r.bets }); if (r.number !== null) this.settled(r); } catch { /* the clock asks again */ } }
  /** Puts coins on a field; the whole bet goes to the server a moment later. */
  place(key: string, n: number) {
    const at = now(this) % ROUND; if (at > BETS_CLOSE - 900) { sound.no(); this.fail(new BlobError("casino_closed")); return; }
    if (n > this.state.coins) { sound.no(); this.fail(new BlobError("casino_poor")); return; }
    if (sum(this.state.bets) + n > 1000) { sound.no(); this.fail(new BlobError("casino_table_limit", "1000")); return; }
    sound.chip(); this.pay(n); this.wish({ ...this.state.bets, [key]: (this.state.bets[key] ?? 0) + n });
  }
  clear() { if (now(this) % ROUND > BETS_CLOSE - 900) return; sound.press(); this.set({ coins: this.state.coins + sum(this.state.bets) }); this.wish({}); }
  repeat() { const t = sum(this.state.lastBets); if (!t || sum(this.state.bets) || t > this.state.coins || now(this) % ROUND > BETS_CLOSE - 900) return; sound.chip(); this.pay(t); this.wish(this.state.lastBets); }
  private wish(bets: Bets) { this.set({ bets, betting: true }); if (this.betTimer) clearTimeout(this.betTimer); const left = BETS_CLOSE - 700 - (now(this) % ROUND); this.betTimer = setTimeout(() => void this.sendBets(), Math.max(0, Math.min(600, left))); }
  private async sendBets() {
    this.betTimer = null; const bets = this.state.bets, k = Math.floor(now(this) / ROUND);
    try { const p = await casino.bet(k, bets); this.confirmed = bets; if (this.gone) return; if (this.state.bets === bets) { this.purse(p); this.set({ betting: false }); } }
    catch (e) { if (this.gone) return; const back = sum(this.state.bets) - sum(this.confirmed); sound.no(); this.set({ bets: this.confirmed, betting: false, coins: Math.max(0, this.state.coins + back) }); this.fail(e); }
  }
  private settled(r: RouletteRound) {
    const was = this.state.roulette; if (was && (r.round < was.round || (was.round === r.round && was.number !== null))) return;
    this.round(r); const mine = r.bets.find((b) => b.user === this.me.id), wait = Math.max(0, r.round * ROUND + BETS_CLOSE + 6600 - now(this)), shown = new Promise<void>((f) => setTimeout(f, wait));
    void shown.then(() => {
      if (this.gone) return; this.set({ last: [r.number!, ...this.state.last].slice(0, 12) });
      if (mine) { this.set({ lastBets: mine.bets }); this.outcome("roulette", mine.won ?? 0, mine.total); }
      for (const b of r.bets) if (b.user !== this.me.id && (b.won ?? 0) > b.total) { if (b.won! >= b.total * 5) this.cheer(b.user, "roulette", b.won!, b.total); else this.scene.burst(b.user, b.won!); }
    });
    if (mine) { this.held++; const again = casino.roulette(r.round).then((a) => { if (!this.gone) this.purse(a.purse); }, () => { const p = this.state.purse; if (p && !this.gone) this.purse({ ...p, coins: p.coins + (mine.won ?? 0) }); }); void Promise.all([shown, again]).then(this.reveal); }
  }

  // ───── blackjack
  private atTable(t: Table, p?: Purse) {
    const was = this.state.table;
    // messages can overtake each other
    const age = (x: Table) => x.round * 1000 + (x.phase === "bets" ? 0 : x.phase === "play" ? 300 : 900) + x.hands.reduce((n, h) => n + h.cards.length + (h.state !== "play" ? 1 : 0), 0);
    if (was && age(t) < age(was)) { if (p) this.purse(p); return; }
    const over = t.phase === "done" && !(was?.round === t.round && was.phase === "done"), mine = t.hands.filter((h) => h.user === this.me.id);
    this.scene.table(t); this.set({ table: t }); if (t.phase === "bets" && t.hands.length > (was?.round === t.round ? was.hands.length : 0)) sound.chip();
    if (!over) { if (p) this.purse(p); return; }
    const wait = new Promise<void>((f) => setTimeout(f, was?.phase === "bets" ? 700 + t.hands.length * 480 + 900 : 900 + Math.max(0, t.dealer.length - 1) * 480));
    void wait.then(() => { if (this.gone) return; if (mine.length) this.outcome("blackjack", mine.reduce((n, h) => n + (h.won ?? 0), 0), mine.reduce((n, h) => n + h.bet, 0)); for (const h of t.hands) if (h.user !== this.me.id && (h.won ?? 0) > h.bet) this.scene.burst(h.user, h.won!); });
    if (mine.length) { this.held++; const fresh = p ? this.purse(p) : casino.table().then((r) => { if (!this.gone) this.purse(r.purse); }, () => {}); void Promise.all([wait, fresh]).then(this.reveal); }
  }
  private took = (r: { table: Table | null; now: number; purse: Purse } | null) => { if (!r || this.gone) return; this.offset = r.now - Date.now(); if (r.table) this.atTable(r.table, r.purse); else this.purse(r.purse); };
  async stake(n: number) { const s = this.state.seat; if (s?.key !== "blackjack") return; this.set({ result: null }); this.took(await this.guard(() => casino.stake(s.i, n))); const mine = this.state.table?.hands.find((h) => h.user === this.me.id); if (mine && this.state.seat?.key === "blackjack" && this.state.seat.i !== mine.seat && this.state.table?.phase === "bets") { this.scene.sit("blackjack", mine.seat); this.set({ seat: { key: "blackjack", i: mine.seat } }); } }
  async deal() { this.took(await this.guard(casino.deal)); }
  async act(hand: number, act: "hit" | "stand" | "double" | "split") { const t = this.state.table; if (t) this.took(await this.guard(() => casino.act(t.round, hand, act))); }

  // ───── dice
  private duelled(d: Duel) {
    const others = this.state.duels.filter((x) => x.id !== d.id), mine = d.a === this.me.id || d.b === this.me.id;
    this.set({ duels: d.status === "open" && (!d.against || mine || d.against === this.me.id) ? [...others, d] : others });
    if (d.status !== "done" || this.state.duel?.duel.id === d.id) { if (d.status === "closed" && d.a === this.me.id) void this.refresh(); return; }
    this.set({ duel: { duel: d, shown: false } });
    if (mine) this.held++;
    let once = false; const end = () => {
      if (once) return; once = true; if (mine) this.held--; if (this.gone) return; this.set({ duel: { duel: d, shown: true } });
      if (mine) { this.outcome("duel", d.winner === this.me.id ? d.stake * 2 : 0, d.stake); void this.refresh(); } else if (d.winner) this.scene.burst(d.winner, d.stake);
      setTimeout(() => { if (!this.gone && this.state.duel?.duel.id === d.id) this.set({ duel: null }); }, 7000);
    };
    this.scene.duel(d, end); setTimeout(end, (d.rolls!.length / 4) * 3100 + 1500);
  }
  private async refresh() { try { const r = await casino.table(); if (!this.gone) { this.purse(r.purse); if (r.table) this.atTable(r.table, r.purse); } } catch { /* the next game brings it */ } }
  async challenge(stake: number, against: string | null) { const r = await this.guard(() => casino.challenge(stake, against)); if (r) { sound.chip(); this.purse(r.purse); this.duelled(r.duel); } return !!r; }
  async take(id: number) { const r = await this.guard(() => casino.take(id)); if (!r) { this.set({ duels: this.state.duels.filter((d) => d.id !== id) }); return; } this.set({ purse: r.purse }); if (!this.held) this.pay(r.duel.stake); this.duelled(r.duel); }
  async drop(id: number) { const p = await this.guard(() => casino.drop(id)); if (p) { this.purse(p); this.set({ duels: this.state.duels.filter((d) => d.id !== id) }); } }

  // ───── star drop and lucky wheel
  playBet(n: number) { this.set({ playBet: n }); try { localStorage.setItem("blob:casino-play", String(n)); } catch { /* fine */ } }
  risk(n: number) { this.scene.risk(n); this.set({ risk: n }); }
  private remember(game: "plinko" | "wheel" | "mines", won: number, bet: number) { this.set({ past: { ...this.state.past, [game]: [Math.round((won / bet) * 100), ...this.state.past[game]].slice(0, 10) } }); }
  private async solo<T extends { won: number; nonce: number; purse: Purse }>(game: "plinko" | "wheel", ask: (bet: number) => Promise<T>, tell: (r: T) => object, show: (r: T, done: () => void) => void) {
    const bet = this.state.playBet; if (this.state.busy) return; if (this.state.coins < bet) { sound.no(); this.fail(new BlobError("casino_poor")); return; }
    const began = performance.now(); this.set({ busy: true, result: null }); this.pay(bet); this.held++;
    try {
      const r = await ask(bet); if (this.gone) return; this.purse(r.purse);
      if (this.present.size && this.present.size < 10) void this.floor?.send({ type: "broadcast", event: "s", payload: { u: this.me.id, ...tell(r) } });
      await new Promise<void>((done) => { show(r, done); setTimeout(done, 6500); }); if (this.gone) return;
      this.reveal(); this.set({ fair: this.state.fair && { ...this.state.fair, nonce: r.nonce } }); this.remember(game, r.won, bet); this.outcome(game, r.won, bet);
    } catch (e) { this.held--; if (!this.gone) { this.set({ coins: this.held ? this.state.coins + bet : this.state.purse?.coins ?? 0 }); sound.no(); this.fail(e); } }
    finally { await new Promise((f) => setTimeout(f, Math.max(0, 2500 - (performance.now() - began)))); if (!this.gone) this.set({ busy: false }); }
  }
  drop1() { const risk = this.state.risk; return this.solo("plinko", (b) => casino.plinko(b, risk), (r) => ({ way: r.way }), (r, done) => this.scene.star(r.way, risk, true, done)); }
  turn() { const pick = this.state.pick; return this.solo("wheel", (b) => { sound.pull(); return casino.wheel(b, pick); }, (r) => ({ at: r.at }), (r, done) => this.scene.lucky(r.at, true, done)); }

  // ───── crystal cave
  private inCave(r: { game: Cave; purse: Purse } | null) {
    if (!r || this.gone) return; const c = r.game, more = c.found.length > (this.state.cave?.id === c.id ? this.state.cave.found.length : 0), hit = c.lie?.includes(c.found.at(-1) ?? -1);
    this.scene.cave(c); this.purse(r.purse); this.set({ cave: c, fair: this.state.fair && { ...this.state.fair, nonce: Math.max(this.state.fair.nonce, c.nonce) } });
    if (hit) sound.bomb(); else if (more) { sound.crystal(c.found.length); this.scene.punch(0.12); }
    if (c.won !== null) { this.remember("mines", c.won, c.bet); this.outcome("mines", c.won, c.bet); }
  }
  private async dive(f: () => Promise<{ game: Cave; purse: Purse }>) { if (this.state.busy) return; this.set({ busy: true }); const r = await this.guard(f); if (this.gone) return; this.set({ busy: false }); if (r) this.inCave(r); else void this.again(); }
  cave() { const { playBet, mines, coins } = this.state; if (coins < playBet) { sound.no(); this.fail(new BlobError("casino_poor")); return; } this.set({ result: null }); sound.pull(); return this.dive(() => casino.cave(playBet, mines)); }
  dig(tile: number) { const c = this.state.cave; if (c && c.won === null && !c.found.includes(tile)) return this.dive(() => casino.dig(c.id, tile)); }
  leaveCave() { const c = this.state.cave; if (c && c.won === null && c.found.length) return this.dive(() => casino.leaveCave(c.id)); }

  // ───── the comet
  private turns = 0; private asking = 0; private risen = 0;
  /** News of the flight, from an answer or for everyone; messages can overtake each other. */
  private flown(r: Rocket, quiet = false) {
    const was = this.state.rocket, same = was?.round === r.round; if (was && (r.round < was.round || (same && was.crash !== null && r.crash === null))) return;
    if (same) r = { ...r, rides: r.rides.map((x) => { const o = was.rides.find((y) => y.user === x.user); return x.won === null && o && o.won !== null ? o : x; }).concat(was.rides.filter((o) => !r.rides.some((x) => x.user === o.user))) };
    const mine = r.rides.find((x) => x.user === this.me.id), before = same ? was.rides.find((x) => x.user === this.me.id) : undefined, burst = r.crash !== null && !(same && was.crash !== null), here = this.state.seat?.key === "rocket";
    this.scene.rocket(r); this.set({ rocket: r, ...(burst && !quiet ? { bursts: [r.crash!, ...this.state.bursts].slice(0, 12) } : {}) }); if (quiet) return;
    if (burst && (here || mine)) sound.burst();
    if (mine && mine.won !== null && before?.won === null) this.outcome("rocket", mine.won, mine.bet);
    if (!same && r.rides.length === 0) this.set({ result: this.state.result?.game === "rocket" ? null : this.state.result });
  }
  private aboard(r: { rocket: Rocket; now: number; purse: Purse } | null, turn = this.turns) { if (!r || this.gone) return; this.offset = r.now - Date.now(); this.scene.clock(this.offset); if (turn === this.turns && !this.state.betting) this.purse(r.purse); this.flown(r.rocket); }
  private async askRocket() { const turn = this.turns; this.asking = performance.now() + 4000; try { this.aboard(await casino.rocket(), turn); this.asking = performance.now(); } catch { this.asking = performance.now() + 1500; } }
  async board(auto: number) { const r = this.state.rocket; if (!r || this.state.busy) return; if (this.state.coins < this.state.playBet) { sound.no(); this.fail(new BlobError("casino_poor")); return; } this.set({ busy: true, result: null }); this.turns++; const a = await this.guard(() => casino.board(r.round, this.state.playBet, auto)); this.turns++; if (a) sound.chip(); this.aboard(a); if (!this.gone) this.set({ busy: false }); }
  async jump() { const r = this.state.rocket; if (!r || this.state.busy) return; this.set({ busy: true }); this.turns++; const a = await this.guard(() => casino.jump(r.round)); this.turns++; this.aboard(a); if (!this.gone) this.set({ busy: false }); }
  private watch(t: number) {
    const r = this.state.rocket, here = this.state.seat?.key === "rocket", rides = r?.rides.some((x) => x.user === this.me.id && x.won === null); if (!here && !rides) return;
    if (r && r.crash === null && t >= r.flies_at && this.risen !== r.round) { this.risen = r.round; if (here && t - r.flies_at < 1500) sound.rise(); }
    // Whoever rides asks twice a second, so that the burst is known at once; those who only watch, less.
    const due = !r ? true : r.crash === null ? t > r.flies_at + 120 : t > r.flies_at + climb(r.crash) + 4200 + this.jitter * 500;
    if (due && performance.now() - this.asking > (rides ? 500 : r?.crash === null ? 1200 : 900)) void this.askRocket();
  }

  // ───── a prize every five minutes
  async gift() { const r = await this.guard(casino.gift); if (!r) { void this.again(); return; } if (this.gone) return; const key = ++this.count; this.purse(r.purse); sound.gift(); this.scene.burst(this.me.id, 120 + r.got * 3); world.meteor(2); this.set({ prize: { key, got: r.got } }); setTimeout(() => { if (!this.gone && this.state.prize?.key === key) this.set({ prize: null }); }, 2600); }

  // ───── shop, fountain, trades, limits
  async buy(key: string) { const r = await this.guard(() => casino.buy(key)); if (!r) return null; this.purse(r.purse); this.set({ items: [...this.state.items, r.item], shop: this.state.shop.map((w) => (w.key === key ? { ...w, made: Math.max(w.made + 1, r.item.serial) } : w)) }); sound.success(); this.scene.burst(this.me.id, 100); return r.item; }
  async wear(hat: number | null, trail: number | null) { const p = await this.guard(() => casino.wear(hat, trail)); if (p) { this.purse(p); this.scene.fitting(undefined, undefined); this.dress(); sound.press(); } }
  async drink() { const r = await this.guard(casino.fountain); if (!r) return 0; this.purse(r.purse); sound.gift(); this.scene.burst(this.me.id, r.got * 4); return r.got; }
  async offer(...a: Parameters<typeof casino.offer>) { const r = await this.guard(() => casino.offer(...a)); if (!r) return false; this.purse(r.purse); this.traded(r.trade); return true; }
  async answer(id: number, yes: boolean) { const p = await this.guard(() => casino.answer(id, yes)); if (p) { this.purse(p); if (yes) { sound.success(); this.scene.burst(this.me.id, 300); } } void this.again(); return !!p; }
  /** A trade changed: from my own call or from the other side. */
  traded(t: Trade) {
    const others = this.state.trades.filter((x) => x.id !== t.id); this.set({ trades: t.status === "open" ? [t, ...others] : others });
    if (t.status === "open" && t.from === this.me.id) { const held = new Set(t.give.map((i) => i.id)); const p = this.state.purse; this.set({ items: this.state.items.map((i) => (held.has(i.id) ? { ...i, held: true } : i)), purse: p && { ...p, hat: p.hat !== null && held.has(p.hat) ? null : p.hat, trail: p.trail !== null && held.has(p.trail) ? null : p.trail } }); this.dress(); }
    else if (t.status !== "open") void this.again();
  }
  async limit(n: number) { const p = await this.guard(() => casino.limit(n)); if (p) this.purse(p); return !!p; }
  async pause(hours: number) { const p = await this.guard(() => casino.rest(hours)); if (p) { this.purse(p); } return !!p; }
  fairly(fair: Floor["fair"]) { this.set({ fair }); }

  // ───── the clock
  private beat() {
    if (this.gone || document.hidden) return;
    // without a world to draw, or before it is there, the games still have to run
    if (performance.now() - this.frames > 700) for (let i = 0; i < 4; i++) { const f = this.frames; this.scene.step(0.025, 1, { tanX: 1, tanY: 0.577, width: innerWidth, height: innerHeight }); this.frames = f; }
    this.watch(now(this));
    const t = now(this), k = Math.floor(t / ROUND), at = t - k * ROUND, r = this.state.roulette;
    if (r && r.round < k && at < BETS_CLOSE) {
      if (this.state.betting) return; this.confirmed = {}; this.set({ bets: {} }); this.round({ round: k, hash: "", number: null, seed: null, bets: [] }); if (this.state.seat?.key === "roulette") void this.look();
    }
    // Somebody has to say that time is up. Those who play ask first; if their answer comes in time, nobody else does.
    const playing = r?.bets.some((b) => b.user === this.me.id) || this.state.seat?.key === "roulette", due = k * ROUND + BETS_CLOSE + 250 + this.jitter * (playing ? 350 : 1600) + (playing ? 0 : 500);
    if (r?.round === k && r.number === null && t > due && this.asked.roulette !== k) { this.asked.roulette = k; casino.roulette(k).then((x) => { if (!this.gone && x.number !== null) this.settled(x); else this.asked.roulette = 0; }).catch(() => setTimeout(() => { this.asked.roulette = 0; }, 1200)); }
    const b = this.state.table, key = b ? `${b.round}:${b.phase}:${b.until}` : "";
    if (b && b.phase !== "done" && this.asked.table !== key && t > b.until + 150 + this.jitter * 400 + (b.hands.some((h) => h.user === this.me.id) ? 0 : 2200)) { this.asked.table = key; casino.table().then(this.took).catch(() => setTimeout(() => { this.asked.table = ""; }, 1200)); }
  }
  private jitter = Math.random();
}

export const GameContext = createContext<Game | null>(null);
export function useGame(): Game { const g = useContext(GameContext); if (!g) throw new Error("useGame outside the casino"); return g; }
export function useFloor<T>(pick: (s: State) => T): T { const g = useGame(); return useSyncExternalStore(g.subscribe, () => pick(g.state), () => pick(g.state)); }
export const nameOf = (k: StationKey) => STATIONS[k].name;
