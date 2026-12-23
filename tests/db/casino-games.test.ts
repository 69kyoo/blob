import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { boot, type Db, refused } from './harness'
import { draw, duelRolls, hashOf, rouletteNumber, shoe, spinStops } from '../../src/lib/casino/fair'
import { canSplit, covers, handValue, linePays, LINES, symbolAt } from '../../src/lib/casino/rules'

let db: Db
let p: Record<'owner' | 'ana' | 'ben' | 'cleo' | 'dan' | 'eve' | 'finn' | 'code', string>
const all = ['ana', 'ben', 'cleo', 'dan', 'eve', 'finn'] as const
const enter = (u: string, adult = true) => db.as(u, (r) => r.rpc('casino_enter', adult))
const call = (u: string, fn: string, ...a: unknown[]) => db.as(u, (r) => r.rpc(fn, ...a))
const coins = (u: string) => db.one('select coins from private.casino_players where user_id = $1', [u]).then(Number)
const rich = async (u: string, n = 100000) => {
  await db.q(`select private.casino_move(user_id, $2::bigint - coins, 'test') from private.casino_players where user_id = $1`, [u, n])
  await db.q('update private.casino_players set day_net = 0, loss_limit = 100000, break_until = null where user_id = $1', [u])
}
const told = (event: string) => db.q(`select payload from realtime.messages where topic = 'casino:tables' and event = $1 order by inserted_at desc, ctid desc`, [event]).then((r) => r.map((x) => x.payload))
/** Every coin in the world has a line in the ledger. */
const balanced = () => db.q(`select p.user_id from private.casino_players p where coins <> (select balance from private.casino_ledger where user_id = p.user_id order by id desc limit 1)`)

beforeAll(async () => {
  db = await boot()
  p = await db.cast(...all)
  for (const n of all) await enter(p[n])
})
beforeEach(() => db.calm())
const total = () => db.one('select sum(coins) from private.casino_players').then(Number)

describe('chance', () => {
  const seed = 'ab'.repeat(32)
  it('comes out the same in the browser', async () => {
    const q = async (m: string, sizes: number[]) => db.one(`select private.casino_draw(decode($1, 'hex'), $2, $3)`, [seed, m, sizes])
    const sizes = [37, 24, 6, 312, 1, 2, 52, 1000003, 2147483647, 1500000000, 1500000000, 1500000000, 1500000000]
    for (const m of ['a', 'roulette:7', 'żó']) expect(await q(m, sizes)).toEqual(await draw(seed, m, sizes))
    expect(await db.one(`select private.casino_shuffle(decode($1, 'hex'), $2)`, [seed, 'blackjack:12'])).toEqual(await shoe(seed, 12))
    expect(await db.one(`select private.casino_hash(decode($1, 'hex'))`, [seed])).toBe(await hashOf(seed))
  })
  it('shuffles six whole packs', async () => {
    const n = new Map<number, number>()
    for (const c of await shoe(seed, 3)) n.set(c, (n.get(c) ?? 0) + 1)
    expect(n.size).toBe(52)
    expect([...n.values()].every((x) => x === 6)).toBe(true)
  })
  it('agrees with the browser for hundreds of games', async () => {
    const rows = await db.q(`select s, private.casino_draw(sha256(('seed' || s)::bytea), 'slots:me:' || s, array[24,24,24]) stops, (private.casino_draw(sha256(('seed' || s)::bytea), 'roulette:' || s, array[37]))[1] number, encode(sha256(('seed' || s)::bytea), 'hex') seed from generate_series(1, 300) s`)
    for (const r of rows) { expect(await spinStops(r.seed, 'me', r.s)).toEqual(r.stops); expect(await rouletteNumber(r.seed, r.s)).toBe(r.number) }
  })
})

describe('slots', () => {
  it('pays the published share: every one of the 13,824 positions, counted', async () => {
    const { avg, jackpots } = (await db.q(`select avg(private.casino_slot_pays(array[a,b,c]))::float / 5 * 100 avg, count(*) filter (where private.casino_symbol(1,a+1) + private.casino_symbol(2,b+1) + private.casino_symbol(3,c+1) = 0)::int jackpots
      from generate_series(0,23) a, generate_series(0,23) b, generate_series(0,23) c`))[0]!
    expect(avg).toBeCloseTo(98.047, 2)
    expect(jackpots).toBe(1)
  }, 60_000)
  it('reads the reels as the browser does', async () => {
    const mine: number[] = []
    for (let a = 0; a < 24; a += 5) for (let b = 0; b < 24; b++) for (let c = 0; c < 24; c++)
      mine.push(LINES.reduce((n, l) => n + linePays(symbolAt(0, a + l[0]), symbolAt(1, b + l[1]), symbolAt(2, c + l[2])), 0))
    const rows = await db.q(`select private.casino_slot_pays(array[a,b,c]) w from generate_series(0,23,5) a, generate_series(0,23) b, generate_series(0,23) c order by a, b, c`)
    expect(rows.map((r) => r.w)).toEqual(mine)
  })
  it('can be checked afterwards', async () => {
    await rich(p.ana)
    const { fair } = await enter(p.ana)
    const spins = []
    for (let i = 0; i < 4; i++) { const c = await coins(p.ana), s = await call(p.ana, 'casino_spin', 50); expect(s.purse.coins).toBe(c - 50 + s.won); spins.push(s) }
    expect((await call(p.ana, 'casino_proofs')).slots[0].seed).toBeNull() // still in use
    const { old, now } = await call(p.ana, 'casino_reseed', 'my-own-words')
    expect(old).toMatchObject({ hash: fair.hash, client: fair.client, nonce: 4 })
    expect(await hashOf(old.seed)).toBe(fair.hash)
    for (const s of spins) expect(await spinStops(old.seed, old.client, s.nonce)).toEqual(s.stops)
    expect(now).toMatchObject({ client: 'my-own-words', nonce: 0 })
    expect((await call(p.ana, 'casino_proofs')).slots[0].seed).toBe(old.seed)
  })
  it('hands out the pot by the size of the bet', async () => {
    await rich(p.ana)
    // stops with three blobs in the middle: 23, 23, 23
    let nonce = 0
    const seed = '11'.repeat(32)
    for (;; nonce++) if ((await spinStops(seed, 'x', nonce + 1)).every((s) => s === 23)) break
    const set = () => db.q(`update private.casino_seeds set seed = decode($2, 'hex'), client = 'x', nonce = $3 where user_id = $1 and ended_at is null`, [p.ana, seed, nonce])
    await set()
    await db.q('update private.casino_pot set hundredths = 1000000')
    expect(await call(p.ana, 'casino_spin', 50)).toMatchObject({ stops: [23, 23, 23], jackpot: 1000 })
    await set()
    await db.q('update private.casino_pot set hundredths = 1000000')
    expect(await call(p.ana, 'casino_spin', 500)).toMatchObject({ jackpot: 10005, pot: 2000 })
    expect((await told('win'))[0]).toMatchObject({ user: p.ana, game: 'jackpot' })
    await call(p.ana, 'casino_reseed', 'x')
  }, 60_000)
  it.each([[0], [4], [7], [505], [-5], [null]])('refuses a bet of %s', (bet) => refused(call(p.ana, 'casino_spin', bet), 'invalid'))
})

describe('roulette', () => {
  const now = async () => Number(await db.one('select floor(extract(epoch from clock_timestamp()) / 30)'))
  /** A round in the past with these bets on it. */
  async function past(bets: Record<string, Record<string, number>>) {
    const k = (await now()) - 1 - Math.floor(Math.random() * 15)
    await db.q('delete from private.casino_roulette where round = $1', [k])
    await db.q('select private.casino_round($1)', [k])
    for (const [u, b] of Object.entries(bets)) await db.q('insert into private.casino_roulette_bets (round, user_id, bets, total) values ($1, $2, $3, $4)', [k, u, b, Object.values(b).reduce((x, y) => x + y, 0)])
    return k
  }
  it('agrees with the browser about every bet, and each pays what it should', async () => {
    const keys = ['red', 'black', 'even', 'odd', 'low', 'high', 'd1', 'd2', 'd3', 'c1', 'c2', 'c3', '0', '17', '36']
    const rows = await db.q('select k, n, private.casino_covers(k, n) hit, private.casino_pays(k) pays from unnest($1::text[]) k, generate_series(0, 36) n', [keys])
    for (const r of rows) expect(r.hit, `${r.k} ${r.n}`).toBe(covers(r.k, r.n))
    for (const k of keys) { const mine = rows.filter((r) => r.k === k); expect(mine.filter((r) => r.hit).length * mine[0]!.pays).toBe(36) } // 36 of 37 come back: 97.30 %
  })
  it('keeps the number secret until bets are closed, then shows how it came about', async () => {
    const k = await past({ [p.ana]: { red: 10 } })
    const before = await db.one('select private.casino_roulette_json($1)', [k])
    expect(before).toMatchObject({ number: null, seed: null })
    const after = await call(p.ana, 'casino_roulette', k)
    expect(await hashOf(after.seed)).toBe(before.hash)
    expect(after.number).toBe(await rouletteNumber(after.seed, k))
  })
  it('pays everyone once', async () => {
    await rich(p.ana); await rich(p.ben)
    const k = await past({ [p.ana]: { red: 100, black: 100, '0': 10 }, [p.ben]: { d1: 30, d2: 30, d3: 30 } })
    const { number } = await call(p.cleo, 'casino_roulette', k)
    await call(p.ana, 'casino_roulette', k)
    expect(await coins(p.ana)).toBe(100000 + (number ? 200 : 360))
    expect(await coins(p.ben)).toBe(100000 + (number ? 90 : 0))
    expect((await told('roulette'))[0]).toMatchObject({ round: k, number })
  })
  it('settles what someone left behind when they come back', async () => {
    const k = await past({ [p.finn]: { red: 10 } })
    await enter(p.finn)
    expect(await db.one('select won is not null from private.casino_roulette_bets where round = $1', [k])).toBe(true)
  })
  it('takes bets, changes them and gives them back while the round is open', async () => {
    await rich(p.ana)
    for (;;) { // the clock is real, so wait for an open moment
      const t = Number(await db.one('select extract(epoch from clock_timestamp())')) % 30
      if (t < 17) break
      await new Promise((r) => setTimeout(r, (30.05 - t) * 1000))
    }
    const k = await now()
    expect((await call(p.ana, 'casino_roulette_bet', k, { red: 100, '17': 20 })).coins).toBe(99880)
    expect((await call(p.ana, 'casino_roulette_bet', k, { red: 50 })).coins).toBe(99950)
    await refused(call(p.ana, 'casino_roulette_bet', k, { red: 1001 }), 'casino_table_limit')
    expect(await call(p.ana, 'casino_roulette', k)).toMatchObject({ number: null, bets: [{ user: p.ana, bets: { red: 50 }, total: 50 }] })
    expect((await call(p.ana, 'casino_roulette_bet', k, {})).coins).toBe(100000)
    for (const bad of [{ purple: 5 }, { '37': 5 }, { red: -5 }, { red: 1.5 }, { red: '5' }, { red: 0 }, [1], { '01': 5 }]) await refused(call(p.ana, 'casino_roulette_bet', k, JSON.stringify(bad)), 'invalid')
    await refused(call(p.ana, 'casino_roulette_bet', k - 1, { red: 5 }), 'casino_closed')
    await refused(call(p.ana, 'casino_roulette_bet', k + 1, { red: 5 }), 'casino_closed')
    await refused(call(p.ana, 'casino_roulette', k + 1), 'not_found')
  }, 40_000)
  it('is closed after 20 seconds', async () => {
    const def = String(await db.one(`select pg_get_functiondef('public.casino_roulette_bet(bigint,jsonb)'::regprocedure)`))
    expect(def).toContain('p_round * 30 + 20')
  })
})

describe('blackjack', () => {
  const card = (rank: string, suit = 0) => ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'].indexOf(rank) + suit * 13
  const view = (u: string) => call(u, 'casino_blackjack').then((x) => x.table)
  beforeEach(async () => { await db.q('delete from private.casino_blackjack'); for (const n of all) await rich(p[n]) })
  /** Seats these people with 100 each and stacks the shoe, in dealing order. */
  async function deal(who: string[], cards: string, bet = 100) {
    for (const [i, u] of who.entries()) await call(u, 'casino_blackjack_bet', i, bet)
    await db.q(`update private.casino_blackjack set shoe = $1::int[] || shoe, until = clock_timestamp()`, [`{${cards.split(' ').map((c) => card(c))}}`])
    return view(who[0]!)
  }
  const act = (u: string, round: number, what: string, hand = 0) => call(u, 'casino_blackjack_act', round, hand, what).then((x) => x.table)

  it('counts like the browser', async () => {
    for (let i = 0; i < 40; i++) { const c = Array.from({ length: 2 + (i % 5) }, (_, k) => (i * 17 + k * 29) % 52); expect(await db.one('select private.casino_value($1)', [c])).toBe(handValue(c).value) }
    expect(handValue([card('A'), card('A'), card('9')])).toEqual({ value: 21, soft: true })
    expect(canSplit([card('K'), card('10')])).toBe(true)
  })
  it('hides the second card and the seed until the end', async () => {
    const t = await deal([p.ana], '10 6 9 10') // ana 10 9, dealer 6 10
    expect(t).toMatchObject({ phase: 'play', dealer: [card('6')], seed: null, hands: [{ cards: [card('10'), card('9')], state: 'play' }] })
    expect(JSON.stringify(await told('blackjack'))).not.toContain('shoe')
  })
  it('draws to 17, pays the winner double and returns a tie', async () => {
    const t = await deal([p.ana, p.ben], '10 10 6 9 7 10 K') // ana 10 9, ben 10 7, dealer 6 10 K: bust
    await act(p.ana, t.round, 'stand')
    const end = await act(p.ben, t.round, 'stand')
    expect(end).toMatchObject({ phase: 'done', dealer: [card('6'), card('10'), card('K')] })
    expect([await coins(p.ana), await coins(p.ben)]).toEqual([100100, 100100])
    await db.q('delete from private.casino_blackjack')
    const u = await deal([p.ana], '10 10 7 7')
    expect((await act(p.ana, u.round, 'stand')).hands[0].won).toBe(100)
  })
  it('pays a natural three to two, and ends at once', async () => {
    const t = await deal([p.ana], 'A 9 K 9')
    expect(t).toMatchObject({ phase: 'done', hands: [{ state: 'natural', won: 250 }] })
  })
  it('ends at once when the dealer has one; only another natural keeps its stake', async () => {
    const t = await deal([p.ana, p.ben], 'A 10 A K 9 K')
    expect(t.phase).toBe('done')
    expect(t.hands.map((h: { won: number }) => h.won)).toEqual([100, 0])
  })
  it('busts past 21 and the dealer then draws nothing', async () => {
    const t = await deal([p.ana], '10 6 6 10 K')
    const end = await act(p.ana, t.round, 'hit')
    expect(end).toMatchObject({ phase: 'done', dealer: [card('6'), card('10')], hands: [{ state: 'bust', won: 0 }] })
    expect(await coins(p.ana)).toBe(99900)
  })
  it('doubles for one card', async () => {
    const t = await deal([p.ana], '6 10 5 7 10')
    expect(await act(p.ana, t.round, 'double')).toMatchObject({ phase: 'done', hands: [{ bet: 200, doubled: true, won: 400 }] })
    expect(await coins(p.ana)).toBe(100200)
  })
  it('splits a pair into two hands, once', async () => {
    const t = await deal([p.ana], '8 6 8 10 3 8 10 9')  // hands 8 3 and 8 8, dealer 6 10
    const s = await act(p.ana, t.round, 'split')
    expect(s.hands.map((h: { cards: number[] }) => h.cards)).toEqual([[card('8'), card('3')], [card('8'), card('8')]])
    await refused(act(p.ana, t.round, 'split', 1), 'invalid')
    expect((await act(p.ana, t.round, 'hit')).hands[0].state).toBe('stand') // 21
    const end = await act(p.ana, t.round, 'stand', 1)
    expect(end.hands.map((h: { won: number }) => h.won)).toEqual([200, 200]) // the dealer goes to 25
    expect(await coins(p.ana)).toBe(100200)
  })
  it('gives split aces one card each, and 21 there is no natural', async () => {
    const t = await deal([p.ana], 'A 9 A 9 K 5')
    expect((await act(p.ana, t.round, 'split')).hands.map((h: { won: number }) => h.won)).toEqual([200, 0])
  })
  it('refuses moves that are not yours, not now or not possible', async () => {
    const t = await deal([p.ana, p.ben], '10 10 6 4 7 10')
    await refused(act(p.cleo, t.round, 'hit'), 'casino_late')
    await refused(act(p.ana, t.round, 'split'), 'invalid')
    await refused(act(p.ana, t.round, 'peek'), 'invalid')
    await refused(call(p.cleo, 'casino_blackjack_bet', 3, 50), 'casino_wait')
    await act(p.ana, t.round, 'stand')
    await refused(act(p.ana, t.round, 'hit'), 'casino_late')
    await rich(p.ben, 50)
    await refused(act(p.ben, t.round, 'double'), 'casino_poor')
  })
  it('stands for whoever takes too long', async () => {
    const t = await deal([p.ana], '10 6 9 10 K')
    await db.q('update private.casino_blackjack set until = clock_timestamp()')
    expect(await view(p.ben)).toMatchObject({ round: t.round, phase: 'done', hands: [{ state: 'stand', won: 200 }] })
  })
  it('finds everyone a seat until the table is full, then deals sooner', async () => {
    await call(p.ana, 'casino_blackjack_bet', 2, 50)
    await call(p.ana, 'casino_blackjack_bet', 2, 50)
    await call(p.ben, 'casino_blackjack_bet', 2, 50)
    for (const n of ['cleo', 'dan', 'eve'] as const) await call(p[n], 'casino_blackjack_bet', 0, 50)
    await refused(call(p.finn, 'casino_blackjack_bet', 0, 50), 'casino_full')
    const t = await view(p.ana)
    expect(new Set(t.hands.map((h: { seat: number }) => h.seat)).size).toBe(5)
    expect(t.hands.find((h: { user: string }) => h.user === p.ana)).toMatchObject({ seat: 2, bet: 100 })
  })
  it('deals at once for someone alone, and only then', async () => {
    await call(p.ana, 'casino_blackjack_bet', 2, 50)
    expect((await call(p.ben, 'casino_blackjack_deal')).table.phase).toBe('bets')
    expect((await call(p.ana, 'casino_blackjack_deal')).table.phase).not.toBe('bets')
  })
  it('can be checked afterwards', async () => {
    await call(p.ana, 'casino_blackjack_bet', 0, 50)
    let { table: t } = await call(p.ana, 'casino_blackjack_deal')
    if (t.phase === 'play') t = await act(p.ana, t.round, 'stand')
    expect(await hashOf(t.seed)).toBe(t.hash)
    const s = await shoe(t.seed, t.round), mine = (await call(p.ana, 'casino_proofs')).blackjack[0]
    expect([t.hands[0].cards[0], t.dealer[0], t.hands[0].cards[1], t.dealer[1]]).toEqual(s.slice(0, 4))
    expect(mine.first).toEqual(s.slice(0, mine.first.length))
  })
})

describe('dice duels', () => {
  beforeEach(async () => { for (const n of all) await rich(p[n], 1000) })
  it('moves the stake from one to the other and nothing to the house', async () => {
    const before = await total()
    const { duel } = await call(p.ana, 'casino_duel_open', 200)
    expect(duel).toMatchObject({ status: 'open', seed: null, rolls: null })
    const { duel: d } = await call(p.ben, 'casino_duel_take', duel.id)
    expect(d.hash).toBe(duel.hash)
    expect(await hashOf(d.seed)).toBe(d.hash)
    expect(d.rolls).toEqual(await duelRolls(d.seed, d.id))
    const [a, b, c, e] = d.rolls.slice(-4)
    expect(d.winner).toBe(a + b > c + e ? p.ana : p.ben)
    expect(await coins(d.winner)).toBe(1200)
    expect(await total()).toBe(before)
    await refused(call(p.cleo, 'casino_duel_take', duel.id), 'casino_gone')
  })
  it('can be meant for one person, declined or taken back', async () => {
    const { duel } = await call(p.ana, 'casino_duel_open', 100, p.ben)
    await refused(call(p.cleo, 'casino_duel_take', duel.id), 'casino_gone')
    await refused(call(p.cleo, 'casino_duel_close', duel.id), 'casino_gone')
    expect((await enter(p.cleo)).duels).toEqual([])
    await call(p.ben, 'casino_duel_close', duel.id)
    expect(await coins(p.ana)).toBe(1000)
    await refused(call(p.ana, 'casino_duel_close', duel.id), 'casino_gone')
  })
  it('keeps one open challenge each, and gives stakes back after three minutes', async () => {
    await call(p.ana, 'casino_duel_open', 100)
    const { duel } = await call(p.ana, 'casino_duel_open', 300)
    expect(await coins(p.ana)).toBe(700)
    await refused(call(p.ana, 'casino_duel_take', duel.id), 'casino_gone')
    await db.q(`update private.casino_duels set at = now() - interval '4 minutes' where id = $1`, [duel.id])
    await refused(call(p.ben, 'casino_duel_take', duel.id), 'casino_gone')
    await enter(p.ben)
    expect(await coins(p.ana)).toBe(1000)
  })
})

afterEach(async () => { expect(await balanced()).toEqual([]) })
