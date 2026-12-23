import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { boot, type Db, DENIED, refused } from './harness'
import { bombs, crashOf, hashOf, starWay, wheelField } from '../../src/lib/casino/fair'
import { cavePays, cupPays, FIELD_PAYS, fieldAt, heightAt } from '../../src/lib/casino/rules'

let db: Db
let p: Record<'owner' | 'ana' | 'ben' | 'cleo' | 'code', string>
const all = ['ana', 'ben', 'cleo'] as const
const call = (u: string, fn: string, ...a: unknown[]) => db.as(u, (r) => r.rpc(fn, ...a))
const coins = (u: string) => db.one('select coins from private.casino_players where user_id = $1', [u]).then(Number)
const rich = async (u: string, n = 100000) => {
  await db.q(`select private.casino_move(user_id, $2::bigint - coins, 'test') from private.casino_players where user_id = $1`, [u, n])
  await db.q('update private.casino_players set day_net = 0, loss_limit = 100000, break_until = null where user_id = $1', [u])
}
const told = (event: string) => db.q(`select payload from realtime.messages where topic = 'casino:tables' and event = $1 order by inserted_at desc, ctid desc`, [event]).then((r) => r.map((x) => x.payload))

beforeAll(async () => {
  db = await boot()
  p = await db.cast(...all)
  for (const n of all) await call(p[n], 'casino_enter', true)
})
beforeEach(async () => { await db.calm(); for (const n of all) await rich(p[n]) })
afterEach(async () => {
  expect(await db.q(`select p.user_id from private.casino_players p where coins <> (select balance from private.casino_ledger where user_id = p.user_id order by id desc limit 1)`)).toEqual([])
})

describe('the prize every five minutes', () => {
  const ready = () => db.q(`update private.casino_players set gift_at = now() where user_id = $1`, [p.ana])
  it('waits five minutes, and each one is larger than the last', async () => {
    await refused(call(p.ana, 'casino_gift'), 'casino_early')
    let last = 0
    for (let i = 0; i < 9; i++) {
      await ready()
      const c = await coins(p.ana), { gift } = (await call(p.ana, 'casino_enter')).purse, r = await call(p.ana, 'casino_gift')
      expect(r.got).toBeGreaterThan(last)
      expect(r.got).toBe(gift.coins)
      expect(r.purse.coins).toBe(c + r.got)
      expect(r.purse.gift.at - Date.now()).toBeGreaterThan(290_000)
      last = r.got
      await refused(call(p.ana, 'casino_gift'), 'casino_early')
      await db.calm()
    }
  })
  it('starts again with a new day, not because somebody was away', async () => {
    await db.q(`update private.casino_players set gift_at = now() - interval '3 hours' where user_id = $1`, [p.ana])
    expect((await call(p.ana, 'casino_gift')).got).toBe(65)
    await db.q(`update private.casino_players set gift_on = current_date - 1, gift_at = now() where user_id = $1`, [p.ana])
    expect((await call(p.ana, 'casino_gift')).got).toBe(20)
  })
  it('is a gift: today’s wins and losses stay as they are', async () => {
    await ready()
    expect((await call(p.ana, 'casino_gift')).purse.net).toBe(0)
  })
})

describe('the numbers', () => {
  it('are the same in the browser', async () => {
    const seed = 'cd'.repeat(32), q = (sql: string, ...a: unknown[]) => db.one(sql, a)
    for (let i = 1; i <= 25; i++) {
      expect(await q(`select private.casino_draw(decode($1, 'hex'), 'plinko:me:' || $2::int, array_fill(2, array[12]))`, seed, i)).toEqual(await starWay(seed, 'me', i))
      expect(await q(`select (private.casino_draw(decode($1, 'hex'), 'wheel:me:' || $2::int, array[49]))[1]`, seed, i)).toBe(await wheelField(seed, 'me', i))
      expect(await q(`select private.casino_bombs(decode($1, 'hex'), 'me', $2, $3)`, seed, i, 1 + (i % 20))).toEqual(await bombs(seed, 'me', i, 1 + (i % 20)))
      expect(await q(`select private.casino_crash(decode($1, 'hex'), $2)`, seed, i)).toBe(await crashOf(seed, i))
    }
  })
  it('and so is what they pay', async () => {
    for (const r of await db.q(`select r, c, private.casino_cup(r, c) v from generate_series(0, 2) r, generate_series(0, 12) c`)) expect(r.v).toBe(cupPays(r.r, r.c))
    for (const r of await db.q(`select i, private.casino_field(i) f, private.casino_field_pays(private.casino_field(i)) v from generate_series(0, 48) i`)) { expect(r.f).toBe(fieldAt(r.i)); expect(r.v ?? undefined).toBe(FIELD_PAYS[r.f]) }
    for (const r of await db.q(`select b, k, private.casino_cave_pays(b, k) v from generate_series(1, 20) b, generate_series(0, 25) k`)) expect(r.v).toBe(cavePays(r.b, r.k))
  })
})

describe('star drop and wheel', () => {
  it('pay what they landed on and can be checked', async () => {
    const drops = [], turns = []
    for (let i = 0; i < 12; i++) {
      await db.calm()
      const c = await coins(p.ana), r = await call(p.ana, 'casino_plinko', 50, i % 3)
      expect(r.won).toBe((50 * cupPays(i % 3, r.way.reduce((a: number, b: number) => a + b, 0))) / 100)
      expect(r.purse.coins).toBe(c - 50 + r.won); drops.push(r)
      const t = await call(p.ana, 'casino_wheel', 25, 6)
      expect(t.won).toBe(fieldAt(t.at) === 6 ? 50 : 0); turns.push(t)
    }
    expect((await call(p.ana, 'casino_proofs')).plays[0].seed).toBeNull()
    await call(p.ana, 'casino_reseed', 'mine')
    const { plays } = await call(p.ana, 'casino_proofs')
    for (const x of plays) {
      expect(await hashOf(x.seed)).toBe(x.hash)
      expect(x.result).toEqual(x.game === 'plinko' ? await starWay(x.seed, x.client, x.nonce) : [await wheelField(x.seed, x.client, x.nonce)])
    }
    expect(plays).toHaveLength(24)
  })
  it('refuse bets nobody can make', async () => {
    for (const b of [0, 5, 12, 505, null]) await refused(call(p.ana, 'casino_plinko', b, 0), 'invalid')
    await refused(call(p.ana, 'casino_plinko', 10, 3), 'invalid')
    await refused(call(p.ana, 'casino_wheel', 10, 9), 'invalid')
    await rich(p.ana, 5)
    await refused(call(p.ana, 'casino_wheel', 10, 6), 'casino_poor')
  })
  it('keep to limits and breaks', async () => {
    await db.q('update private.casino_players set loss_limit = 40 where user_id = $1', [p.ana])
    await refused(call(p.ana, 'casino_plinko', 50, 0), 'casino_limit')
    await db.q(`update private.casino_players set loss_limit = 1000, break_until = now() + interval '1 hour' where user_id = $1`, [p.ana])
    for (const [f, ...a] of [['casino_plinko', 10, 0], ['casino_wheel', 10, 6], ['casino_mines_start', 10, 3]] as const) await refused(call(p.ana, f, ...a), 'casino_break')
  })
})

describe('the crystal cave', () => {
  const lie = async (id: number): Promise<number[]> => db.one(`select private.casino_bombs(s.seed, s.client, m.nonce, m.pick) from private.casino_plays m join private.casino_seeds s on s.id = m.seed_id where m.id = $1`, [id])
  it('grows with every crystal and pays when one leaves', async () => {
    const c = await coins(p.ben), { game } = await call(p.ben, 'casino_mines_start', 100, 4), bad = await lie(game.id), good = Array.from({ length: 25 }, (_, i) => i).filter((i) => !bad.includes(i))
    expect(game).toMatchObject({ bet: 100, bombs: 4, found: [], won: null, lie: null })
    await refused(call(p.ben, 'casino_mines_take', game.id), 'casino_late')
    await refused(call(p.ben, 'casino_mines_start', 10, 4), 'casino_open')
    await refused(call(p.ben, 'casino_reseed', 'peek'), 'casino_open')
    for (const t of good.slice(0, 3)) expect((await call(p.ben, 'casino_mines_open', game.id, t)).game).toMatchObject({ won: null, lie: null })
    await refused(call(p.ben, 'casino_mines_open', game.id, good[0]), 'casino_late')
    await refused(call(p.ana, 'casino_mines_open', game.id, good[5]), 'not_found')
    expect((await call(p.ben, 'casino_enter')).mines).toMatchObject({ id: game.id, found: good.slice(0, 3), lie: null })
    expect((await call(p.ben, 'casino_proofs')).plays).toEqual([])
    const end = await call(p.ben, 'casino_mines_take', game.id)
    expect(end.game).toMatchObject({ won: cavePays(4, 3), lie: bad })
    expect(end.purse.coins).toBe(c - 100 + cavePays(4, 3)!)
    await refused(call(p.ben, 'casino_mines_take', game.id), 'casino_late')
  })
  it('ends with a bomb', async () => {
    const c = await coins(p.ben), { game } = await call(p.ben, 'casino_mines_start', 100, 7), bad = await lie(game.id)
    const end = await call(p.ben, 'casino_mines_open', game.id, bad[0])
    expect(end).toMatchObject({ game: { won: 0, lie: bad }, purse: { coins: c - 100 } })
  })
  it('pays by itself at the top', async () => {
    const { game } = await call(p.ben, 'casino_mines_start', 10, 20), bad = await lie(game.id), good = Array.from({ length: 25 }, (_, i) => i).filter((i) => !bad.includes(i))
    let g = game
    for (const t of good) { g = (await call(p.ben, 'casino_mines_open', game.id, t)).game; if (g.won !== null) break }
    expect(g.found.length).toBe(3) // four would be worth 2,479 stakes
    expect(g.won).toBe(Math.floor((10 * cavePays(20, 3)!) / 100))
    expect((await told('win'))[0]).toMatchObject({ user: p.ben, game: 'mines', bet: 10 })
  })
})

describe('the comet', () => {
  /** Sets where it bursts and how long ago it took off. */
  const fly = (round: number, crash: number, ago: number) => db.q(`update private.casino_rockets set crash = $2, flies_at = clock_timestamp() - make_interval(secs => $3) where round = $1`, [round, crash, ago])
  const fresh = async () => { await db.q(`update private.casino_rockets set over = true, flies_at = now() - interval '5 minutes'`); return (await call(p.ana, 'casino_rocket')).rocket }
  it('keeps its secret until it bursts, and draws it before anyone bets', async () => {
    const r = await fresh()
    expect(r).toMatchObject({ crash: null, seed: null, rides: [] })
    expect((await call(p.ben, 'casino_rocket')).rocket.round).toBe(r.round)
    expect((await call(p.ben, 'casino_enter')).rocket).toMatchObject({ round: r.round, crash: null, seed: null })
    const { seed, crash } = (await db.q(`select encode(seed, 'hex') seed, crash from private.casino_rockets where round = $1`, [r.round]))[0]!
    expect(await hashOf(seed)).toBe(r.hash)
    expect(await crashOf(seed, r.round)).toBe(crash)
    await call(p.ana, 'casino_rocket_bet', r.round, 50, 10000)
    expect(JSON.stringify(await told('rocket'))).not.toContain(seed)
    await refused(db.as(p.ana, (x) => x.q('select * from private.casino_rockets')), DENIED)
  })
  it('pays a jump by the clock of the database, and nobody after the burst', async () => {
    const r = await fresh(), a = await coins(p.ana), b = await coins(p.ben), c = await coins(p.cleo)
    await call(p.ana, 'casino_rocket_bet', r.round, 100, 10000)
    await call(p.ben, 'casino_rocket_bet', r.round, 100, 150)
    await call(p.cleo, 'casino_rocket_bet', r.round, 100, 10000)
    await refused(call(p.ana, 'casino_rocket_bet', r.round, 100, 10000), 'casino_late')
    await refused(call(p.ana, 'casino_rocket_out', r.round), 'casino_late')
    await fly(r.round, 900, 5)
    await refused(call(p.owner, 'casino_rocket_bet', r.round, 100, 10000), 'casino_age')
    const out = await call(p.ana, 'casino_rocket_out', r.round), x = out.rocket.rides.find((y: { user: string }) => y.user === p.ana)
    expect(x.out).toBeGreaterThanOrEqual(heightAt(5000)); expect(x.out).toBeLessThan(heightAt(6500))
    expect(out.purse.coins).toBe(a - 100 + x.won); expect(x.won).toBe(x.out)
    expect(out.rocket).toMatchObject({ crash: null, seed: null })
    await fly(r.round, 900, 14) // it burst a quarter of a second ago
    const late = await call(p.cleo, 'casino_rocket_out', r.round)
    expect(late.rocket.crash).toBe(900)
    expect(late.purse.coins).toBe(c - 100)
    expect(await coins(p.ben)).toBe(b - 100 + 150)
    expect((await told('rocket'))[0]).toMatchObject({ round: r.round, crash: 900 })
    expect((await call(p.ana, 'casino_rocket')).rocket.round).toBe(r.round) // the burst is shown for a while
    await fly(r.round, 900, 19)
    expect((await call(p.ana, 'casino_rocket')).rocket.round).toBeGreaterThan(r.round)
    expect((await call(p.cleo, 'casino_proofs')).rockets[0]).toMatchObject({ round: r.round, crash: 900, won: 0, out: null })
  })
  it('pays everyone still aboard at the top, and nobody when it never took off', async () => {
    let r = await fresh(); const a = await coins(p.ana)
    await call(p.ana, 'casino_rocket_bet', r.round, 10, 10000); await fly(r.round, 10000, 40)
    expect((await call(p.ana, 'casino_rocket_out', r.round)).purse.coins).toBe(a - 10 + 1000)
    r = await fresh()
    await call(p.ana, 'casino_rocket_bet', r.round, 10, 101); await fly(r.round, 100, 0.2)
    expect((await call(p.ana, 'casino_rocket_out', r.round)).purse.coins).toBe(a + 990 - 10)
  })
  it('lets off whoever chose a height as soon as it is reached', async () => {
    const r = await fresh(), a = await coins(p.ana)
    await call(p.ana, 'casino_rocket_bet', r.round, 100, 200); await fly(r.round, 5000, 3)
    expect((await call(p.ana, 'casino_rocket')).rocket.rides[0]).toMatchObject({ out: null, won: null })
    await fly(r.round, 5000, 6)
    const s = await call(p.ana, 'casino_rocket')
    expect(s.rocket).toMatchObject({ crash: null, rides: [{ out: 200, won: 200 }] })
    expect(s.purse.coins).toBe(a + 100)
  })
  it('settles what somebody left behind', async () => {
    const r = await fresh(), a = await coins(p.ana)
    await call(p.ana, 'casino_rocket_bet', r.round, 100, 200); await fly(r.round, 300, 600)
    expect((await call(p.ana, 'casino_enter')).purse.coins).toBe(a + 100)
  })
  it('takes no bets once it flies', async () => {
    const r = await fresh(); await fly(r.round, 900, 0.1)
    await refused(call(p.ana, 'casino_rocket_bet', r.round, 100, 10000), 'casino_closed')
    for (const auto of [100, 10001]) await refused(call(p.ana, 'casino_rocket_bet', r.round, 100, auto), 'invalid')
  })
})
