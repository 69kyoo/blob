import { rpc } from "../api";
import { BlobError } from "../errors";
import type { Bets, Duel, Entry, Floor, Item, Look, Proofs, Purse, RouletteRound, Spin, Table, Trade } from "./types";

/** Two games that settle at the same moment can trip over each other; the one that lost out simply asks again. */
async function ask<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  try { return await rpc<T>(name, args); } catch (e) {
    if (!(e instanceof BlobError) || e.code !== "busy") throw e;
    await new Promise((r) => setTimeout(r, 120 + Math.random() * 200));
    return rpc<T>(name, args);
  }
}
type AtTable = { table: Table | null; now: number; purse: Purse };
export const casino = {
  enter: (adult = false) => ask<Floor | { status: "age" }>("casino_enter", { p_adult: adult }),
  spin: (bet: number) => ask<Spin>("casino_spin", { p_bet: bet }),
  reseed: (client: string) => ask<{ old: { seed: string; hash: string; client: string; nonce: number }; now: { hash: string; client: string; nonce: number } }>("casino_reseed", { p_client: client }),
  roulette: (round?: number) => ask<RouletteRound & { now: number; purse: Purse }>("casino_roulette", { p_round: round ?? null }),
  bet: (round: number, bets: Bets) => ask<Purse>("casino_roulette_bet", { p_round: round, p_bets: bets }),
  table: () => ask<AtTable>("casino_blackjack"),
  stake: (seat: number, bet: number) => ask<AtTable>("casino_blackjack_bet", { p_seat: seat, p_bet: bet }),
  deal: () => ask<AtTable>("casino_blackjack_deal"),
  act: (round: number, hand: number, act: "hit" | "stand" | "double" | "split") => ask<AtTable>("casino_blackjack_act", { p_round: round, p_hand: hand, p_act: act }),
  challenge: (stake: number, against: string | null) => ask<{ duel: Duel; purse: Purse }>("casino_duel_open", { p_stake: stake, p_against: against }),
  take: (id: number) => ask<{ duel: Duel; purse: Purse }>("casino_duel_take", { p_id: id }),
  drop: (id: number) => ask<Purse>("casino_duel_close", { p_id: id }),
  buy: (key: string) => ask<{ item: Item; purse: Purse }>("casino_buy", { p_key: key }),
  wear: (hat: number | null, trail: number | null) => ask<Purse>("casino_wear", { p_hat: hat, p_trail: trail }),
  looks: (users: string[]) => ask<Look[]>("casino_looks", { p_users: users }),
  things: (user: string) => ask<Item[]>("casino_things", { p_user: user }),
  fountain: () => ask<{ got: number; purse: Purse }>("casino_fountain"),
  limit: (n: number) => ask<Purse>("casino_set_limit", { p_limit: n }),
  rest: (hours: number) => ask<Purse>("casino_take_break", { p_hours: hours }),
  offer: (to: string, give: { coins: number; items: number[] }, want: { coins: number; items: number[] }) =>
    ask<{ trade: Trade; purse: Purse }>("casino_offer", { p_to: to, p_give_coins: give.coins, p_give_items: give.items, p_want_coins: want.coins, p_want_items: want.items }),
  answer: (id: number, yes: boolean) => ask<Purse>("casino_answer", { p_id: id, p_yes: yes }),
  history: (before?: number) => ask<Entry[]>("casino_history", { p_before: before ?? null }),
  proofs: () => ask<Proofs>("casino_proofs"),
};
