// The same arithmetic as private.casino_draw and friends in the database, so anyone can work a result out again here.
const bytes = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (b) => parseInt(b, 16));
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

export async function hashOf(seed: string) { return hex(await crypto.subtle.digest("SHA-256", bytes(seed))); }

/** One whole number below each size, in order, out of HMAC-SHA256(seed, message:0), (seed, message:1), … */
export async function draw(seed: string, message: string, sizes: number[]): Promise<number[]> {
  const key = await crypto.subtle.importKey("raw", bytes(seed), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const out: number[] = [];
  let block = new DataView(new ArrayBuffer(32)), i = 0;
  for (const n of sizes) for (;;) {
    if (i % 8 === 0) block = new DataView(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${message}:${i / 8}`)));
    const v = block.getUint32((i++ % 8) * 4);
    // past the last full multiple some results would be likelier than others
    if (v < Math.floor(2 ** 32 / n) * n) { out.push(v % n); break; }
  }
  return out;
}

export const spinStops = (seed: string, client: string, nonce: number) => draw(seed, `slots:${client}:${nonce}`, [24, 24, 24]);
export const rouletteNumber = async (seed: string, round: number) => (await draw(seed, `roulette:${round}`, [37]))[0]!;
/** Six packs in the order they leave the shoe. */
export async function shoe(seed: string, round: number) {
  const cards = Array.from({ length: 312 }, (_, i) => i % 52), d = await draw(seed, `blackjack:${round}`, Array.from({ length: 311 }, (_, i) => 312 - i));
  d.forEach((by, i) => { const x = cards[i]!; cards[i] = cards[i + by]!; cards[i + by] = x; });
  return cards;
}
const own = (game: string, client: string, nonce: number) => `${game}:${client}:${nonce}`;
/** Left or right at each of twelve pegs. */
export const starWay = (seed: string, client: string, nonce: number) => draw(seed, own("plinko", client, nonce), Array<number>(12).fill(2));
export const wheelField = async (seed: string, client: string, nonce: number) => (await draw(seed, own("wheel", client, nonce), [49]))[0]!;
export async function bombs(seed: string, client: string, nonce: number, n: number) {
  const t = Array.from({ length: 25 }, (_, i) => i), d = await draw(seed, own("mines", client, nonce), Array.from({ length: n }, (_, i) => 25 - i));
  d.forEach((by, i) => { const x = t[i]!; t[i] = t[i + by]!; t[i + by] = x; });
  return t.slice(0, n);
}
/** Where the comet bursts, in hundredths of the stake. */
export const crashOf = async (seed: string, round: number) => Math.min(10000, Math.max(100, Math.floor(98_000_000 / (1_000_000 - (await draw(seed, `rocket:${round}`, [1_000_000]))[0]!))));
/** Two dice for each; equal sums roll again. */
export async function duelRolls(seed: string, id: number) {
  const r = await draw(seed, `duel:${id}`, Array<number>(80).fill(6));
  let i = 0;
  while (i < 76 && r[i]! + r[i + 1]! === r[i + 2]! + r[i + 3]!) i += 4;
  return r.slice(0, i + 4).map((x) => x + 1);
}
