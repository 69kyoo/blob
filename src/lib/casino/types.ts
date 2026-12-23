import type { HatKey, TrailKey } from "./things";
export type Purse = {
  coins: number; hat: number | null; trail: number | null; streak: number; daily: boolean; sip_at: number | null;
  /** What today's games did so far. */
  /** The prize that comes every five minutes: when, and how much. */
  gift: { at: number; coins: number };
  net: number; limit: number; next_limit: number | null; break_until: number | null;
};
export type Item = { id: number; key: HatKey | TrailKey; serial: number; held?: boolean };
export type Ware = { key: HatKey | TrailKey; kind: "hat" | "trail"; name: string; price: number; supply: number | null; made: number };
export type Bets = Record<string, number>;
export type RouletteRound = { round: number; hash: string; number: number | null; seed: string | null; bets: { user: string; bets: Bets; total: number; won: number | null }[] };
export type Hand = { seat: number; hand: number; user: string; cards: number[]; bet: number; state: "wait" | "play" | "stand" | "bust" | "natural"; doubled: boolean; won: number | null };
export type Table = { round: number; phase: "bets" | "play" | "done"; hash: string; until: number; dealer: number[]; seed: string | null; hands: Hand[] };
export type Duel = { id: number; a: string; b: string | null; against: string | null; stake: number; hash: string; rolls: number[] | null; winner: string | null; status: "open" | "done" | "closed"; seed: string | null; at: number };
export type Trade = { id: number; from: string; to: string | null; give_coins: number; want_coins: number; give: Item[]; want: Item[]; status: "open" | "accepted" | "declined" | "withdrawn" | "expired"; at: number; expires: number };
export type Look = { id: string; hat: HatKey | null; trail: TrailKey | null };
export type Spin = { stops: number[]; won: number; jackpot: number; nonce: number; pot: number; purse: Purse };
export type Drop = { way: number[]; won: number; nonce: number; purse: Purse };
export type Turn = { at: number; won: number; nonce: number; purse: Purse };
/** `lie`: where the bombs are, once it is over. */
export type Cave = { id: number; bet: number; bombs: number; found: number[]; nonce: number; won: number | null; lie: number[] | null };
export type Rocket = { round: number; hash: string; flies_at: number; crash: number | null; seed: string | null; rides: { user: string; bet: number; out: number | null; won: number | null }[] };
export type Floor = {
  status: "ok"; now: number; purse: Purse; items: Item[]; shop: Ware[]; roulette: RouletteRound; last: number[]; blackjack: Table | null;
  mines: Cave | null; rocket: Rocket | null; bursts: number[];
  duels: Duel[]; trades: Trade[]; pot: number; fair: { hash: string; client: string; nonce: number };
};
export type Entry = { id: number; amount: number; balance: number; reason: string; ref: string; at: number };
export type Proofs = {
  slots: { id: number; nonce: number; bet: number; stops: number[]; won: number; client: string; hash: string; seed: string | null; at: number }[];
  roulette: { round: number; number: number; total: number; won: number; hash: string; seed: string }[];
  blackjack: { round: number; dealer: number[]; first: number[]; bet: number; won: number; hash: string; seed: string }[];
  duels: Duel[];
  plays: { id: number; game: "plinko" | "wheel" | "mines"; nonce: number; bet: number; pick: number; result: number[]; won: number; client: string; hash: string; seed: string | null }[];
  rockets: { round: number; crash: number; bet: number; out: number | null; won: number; hash: string; seed: string }[];
};
