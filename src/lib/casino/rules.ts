// What the games know without asking. The database has the same lists and decides; tests/db/casino.test.ts holds the two together.
export const REELS = ["064536254615364256346524", "056346526416534625463564", "045624365146523645632546"] as const;
export const SYMBOLS = ["Blob", "Moon", "Star", "Crystal", "Mushroom", "Lantern", "Leaf"] as const;
export const LINE_PAYS = [250, 100, 40, 25, 15, 10, 6] as const;
export const LINES = [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]] as const;
export const symbolAt = (reel: number, stop: number) => Number(REELS[reel]![((stop % 24) + 24) % 24]);
/** What one line wins, in coins for each coin on it. */
export function linePays(a: number, b: number, c: number) {
  const real = [a, b, c].filter(Boolean);
  if (real.every((x) => x === real[0])) return LINE_PAYS[real[0] ?? 0]!;
  return a === 6 && b === 6 ? 2 : 0;
}
export const winningLines = (stops: readonly number[]) =>
  LINES.map((l, i) => ({ line: i, pays: linePays(symbolAt(0, stops[0]! + l[0]), symbolAt(1, stops[1]! + l[1]), symbolAt(2, stops[2]! + l[2])) })).filter((l) => l.pays);
export const SLOT_BETS = [5, 10, 25, 50, 100, 250, 500] as const;

/** Around the wheel, clockwise from zero. */
export const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26] as const;
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const colourOf = (n: number) => (n === 0 ? "zero" : RED.has(n) ? "red" : "black");
export const covers = (key: string, n: number): boolean => ({
  red: RED.has(n), black: n > 0 && !RED.has(n), even: n > 0 && n % 2 === 0, odd: n % 2 === 1, low: n > 0 && n < 19, high: n > 18,
  d1: n > 0 && n < 13, d2: n > 12 && n < 25, d3: n > 24, c1: n % 3 === 1, c2: n % 3 === 2, c3: n > 0 && n % 3 === 0,
} as Record<string, boolean>)[key] ?? key === String(n);
export const betName = (key: string) => ({ red: "Red", black: "Black", even: "Even", odd: "Odd", low: "1 to 18", high: "19 to 36", d1: "First dozen", d2: "Second dozen", d3: "Third dozen", c1: "Bottom column", c2: "Middle column", c3: "Top column" } as Record<string, string>)[key] ?? key;
export const ROUND = 30_000, BETS_CLOSE = 20_000;

export const SUITS = ["♠", "♥", "♣", "♦"] as const, RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
export const cardName = (c: number) => RANKS[c % 13]! + SUITS[Math.floor(c / 13)]!;
export const isRed = (c: number) => Math.floor(c / 13) % 2 === 1;
/** The best sum, and whether an ace still counts eleven in it. */
export function handValue(cards: readonly number[]) {
  const low = cards.reduce((n, c) => n + Math.min((c % 13) + 1, 10), 0), soft = low <= 11 && cards.some((c) => c % 13 === 0);
  return { value: soft ? low + 10 : low, soft };
}
export const canSplit = (cards: readonly number[]) => cards.length === 2 && Math.min(cards[0]! % 13, 9) === Math.min(cards[1]! % 13, 9);

/** What comes back, in the long run, out of every hundred coins. Worked out in the tests, shown in the casino. */
export const RETURNS = { slots: "98.05", roulette: "97.30", blackjack: "99.5", duel: "100", wheel: "97.96", mines: "98", rocket: "98" } as const;

export const PLAY_BETS = [10, 25, 50, 100, 250, 500] as const;
/** Star drop: what the thirteen cups pay, in hundredths of the stake. */
export const CUPS = [[1000, 300, 200, 160, 100, 100, 40], [3200, 1000, 400, 200, 120, 60, 20], [20000, 2400, 800, 200, 60, 20, 20]] as const;
export const RISKS = ["Gentle", "Lively", "Wild"] as const;
export const CUP_RETURNS = ["97.7", "98.5", "97.8"] as const;
export const cupPays = (risk: number, cup: number) => CUPS[risk]![Math.min(cup, 12 - cup)]!;

/** Lucky wheel, clockwise: 6 leaf, 1 moon, 2 star, 3 crystal, 0 blob, 9 nothing. */
export const FIELDS = "6162616361696162616261636160616961626162616362691";
export const FIELD_PAYS: Record<number, number> = { 6: 2, 1: 4, 2: 8, 3: 16, 0: 48 };
export const PICKS = [6, 1, 2, 3, 0] as const;
export const fieldAt = (i: number) => Number(FIELDS[i]);

/** Crystal cave: what so many crystals are worth, in hundredths, or null when there are not that many. */
export function cavePays(bombs: number, found: number) {
  const choose = (n: number, k: number) => { let v = 1; for (let i = 1; i <= k; i++) v = (v * (n - k + i)) / i; return Math.round(v); };
  return found === 0 ? 100 : found > 25 - bombs ? null : Math.min(2e9, Math.floor((98 * choose(25, found)) / choose(25 - bombs, found)));
}
export const BOMBS = [2, 4, 7, 12] as const;

/** Comet: how high it is after so many milliseconds, in hundredths. */
export const heightAt = (ms: number) => Math.min(10000, Math.max(100, Math.floor(100 * Math.exp((0.16 * ms) / 1000))));
export const times = (hundredths: number) => `${(hundredths / 100).toFixed(hundredths < 1000 ? 2 : hundredths % 100 ? 1 : 0)}×`;
