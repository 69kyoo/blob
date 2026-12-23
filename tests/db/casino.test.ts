import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { boot, type Db, DENIED, refused } from './harness'
import { draw } from '../../src/lib/casino/fair'

import { THING_NAMES } from '../../src/lib/casino/things'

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
/** Every coin in the world has a line in the ledger. */
const balanced = () => db.q(`select p.user_id from private.casino_players p where coins <> (select balance from private.casino_ledger where user_id = p.user_id order by id desc limit 1)`)

beforeAll(async () => {
  db = await boot()
  p = await db.cast(...all)
  for (const n of all) await enter(p[n])
})
beforeEach(() => db.calm())
const total = () => db.one('select sum(coins) from private.casino_players').then(Number)

describe('the door', () => {
  it('asks for the age first, and gives a purse once', async () => {
    expect(await enter(p.owner, false)).toEqual({ status: 'age' })
    await refused(call(p.owner, 'casino_spin', 5), 'casino_age')
    const s = await enter(p.owner)
    expect(s).toMatchObject({ status: 'ok', purse: { coins: 1000, daily: true, limit: 1000, net: 0 }, items: [], pot: 2000 })
    expect((await enter(p.owner)).purse.coins).toBe(1000)
  })
  it('sells what the browser can draw', async () => {
    const { shop } = await enter(p.ana)
    expect(Object.fromEntries(shop.map((w: { key: string; name: string }) => [w.key, w.name]))).toEqual(THING_NAMES)
  })
  it('keeps tables, seeds and helpers out of reach', async () => {
    for (const t of ['players', 'ledger', 'seeds', 'roulette', 'blackjack', 'duels', 'items'])
      await refused(db.as(p.ana, (r) => r.q(`select * from private.casino_${t}`)), DENIED)
    await refused(db.as(p.ana, (r) => r.q('select private.casino_move($1, 500, $2)', [p.ana, 'gift'])), DENIED)
    const open = await db.q(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'casino%' and (has_function_privilege('anon', p.oid, 'execute') or (n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute')))`)
    expect(open).toEqual([])
    await refused(db.asAnon((r) => r.rpc('casino_enter', true)), DENIED)
  })
  it('closes when the permission is taken away or the member is suspended', async () => {
    await db.q(`delete from public.role_permissions where permission_key = 'casino.play'`)
    await refused(call(p.ana, 'casino_spin', 5), 'forbidden')
    await db.q(`insert into public.role_permissions select id, 'casino.play' from public.roles`)
    await db.as(p.owner, (r) => r.rpc('moderate_user', p.finn, 'suspend', 'test', 5, null))
    await refused(call(p.finn, 'casino_spin', 5), 'forbidden')
    await db.q(`update public.moderation_actions set lifted_at = now()`)
  })
  it('lets members walk on the floor, but only the database speaks at the tables', async () => {
    const may = (u: string, topic: string, write: boolean) => db.as(u, async (r) => Object.values((await r.q('select private.can_use_topic($1, $2, $3)', [topic, 'broadcast', write]))[0]!)[0])
    expect(await may(p.ana, 'casino:floor', true)).toBe(true)
    expect(await may(p.ana, 'casino:tables', false)).toBe(true)
    expect(await may(p.ana, 'casino:tables', true)).toBe(false)
    expect(await may(p.ana, 'casino:other', false)).toBe(false)
  })
})

describe('coins', () => {
  it('cannot go below nothing, and every move is written down', async () => {
    await rich(p.ben, 7)
    await refused(call(p.ben, 'casino_spin', 10), 'casino_poor')
    await rich(p.ben, 1000)
    expect(await coins(p.ben)).toBe(1000)
  })
  it('come from the fountain once a day, more every day in a row', async () => {
    const c = await coins(p.cleo)
    expect(await call(p.cleo, 'casino_fountain')).toMatchObject({ got: 200, purse: { coins: c + 200, streak: 1, daily: false } })
    await refused(call(p.cleo, 'casino_fountain'), 'casino_dry')
    await db.q(`update private.casino_players set daily_on = current_date - 1, streak = 3 where user_id = $1`, [p.cleo])
    expect(await call(p.cleo, 'casino_fountain')).toMatchObject({ got: 350, purse: { streak: 4 } })
    await db.q(`update private.casino_players set daily_on = current_date - 1, streak = 40 where user_id = $1`, [p.cleo])
    expect((await call(p.cleo, 'casino_fountain')).got).toBe(500)
    await db.q(`update private.casino_players set daily_on = current_date - 2 where user_id = $1`, [p.cleo])
    expect((await call(p.cleo, 'casino_fountain')).got).toBe(200)
    await rich(p.cleo, 20)
    expect((await call(p.cleo, 'casino_fountain')).got).toBe(50)
    await refused(call(p.cleo, 'casino_fountain'), 'casino_dry')
  })
})

describe('looking after yourself', () => {
  it('stops at the limit before a loss could pass it', async () => {
    await rich(p.dan)
    await db.q('update private.casino_players set loss_limit = 1000 where user_id = $1', [p.dan])
    expect((await call(p.dan, 'casino_set_limit', 60)).limit).toBe(60)
    await refused(call(p.dan, 'casino_spin', 100), 'casino_limit')
    await db.q('update private.casino_players set day_net = -50 where user_id = $1', [p.dan])
    await call(p.dan, 'casino_spin', 10)
    await db.q('update private.casino_players set day_net = -55 where user_id = $1', [p.dan])
    await refused(call(p.dan, 'casino_spin', 10), 'casino_limit')
    await refused(call(p.dan, 'casino_duel_open', 10), 'casino_limit')
  })
  it('starts afresh the next day', async () => {
    await db.q(`update private.casino_players set day = current_date - 1 where user_id = $1`, [p.dan])
    await call(p.dan, 'casino_spin', 10)
    expect(Number(await db.one('select day_net from private.casino_players where user_id = $1', [p.dan]))).toBeGreaterThanOrEqual(-10)
  })
  it('lowers a limit at once and raises it tomorrow', async () => {
    expect(await call(p.dan, 'casino_set_limit', 5000)).toMatchObject({ limit: 60, next_limit: 5000 })
    await refused(call(p.dan, 'casino_spin', 500), 'casino_limit')
    await db.q('update private.casino_players set next_limit_on = current_date where user_id = $1', [p.dan])
    expect(await call(p.dan, 'casino_spin', 500)).toMatchObject({ purse: { limit: 5000, next_limit: null } })
    expect(await call(p.dan, 'casino_set_limit', 100)).toMatchObject({ limit: 100, next_limit: null })
  })
  it('takes a break that cannot be cut short', async () => {
    await rich(p.dan)
    const until = (await call(p.dan, 'casino_take_break', 24)).break_until
    expect((await call(p.dan, 'casino_take_break', 1)).break_until).toBe(until)
    for (const [fn, ...a] of [['casino_spin', 5], ['casino_duel_open', 10], ['casino_blackjack_bet', 0, 10]] as [string, ...unknown[]][]) await refused(call(p.dan, fn, ...a), 'casino_break')
    await rich(p.dan)
  })
})

describe('shop and trades', () => {
  const own = (u: string) => enter(u).then((s) => s.items as { id: number; key: string; serial: number; held: boolean }[])
  const offer = (from: string, to: string, gc: number, gi: number[], wc: number, wi: number[]) => call(from, 'casino_offer', to, gc, gi, wc, wi).then((x) => x.trade)
  beforeEach(async () => { await db.q('delete from private.casino_trades'); await db.q('delete from private.casino_items'); for (const n of all) await rich(p[n], 20000) })
  const buy = (u: string, key: string) => call(u, 'casino_buy', key).then((x) => x.item.id as number)

  it('sells until none are left', async () => {
    await db.q(`update private.casino_catalogue set made = supply - 1 where key = 'crown'`)
    expect((await call(p.ana, 'casino_buy', 'crown'))).toMatchObject({ item: { key: 'crown', serial: 10 }, purse: { coins: 10000 } })
    await refused(call(p.ben, 'casino_buy', 'crown'), 'casino_sold_out')
    await refused(call(p.ben, 'casino_buy', 'moon'), 'not_found')
    await rich(p.ben, 10)
    await refused(call(p.ben, 'casino_buy', 'cap'), 'casino_poor')
  })
  it('lets you wear only what is yours', async () => {
    const hat = await buy(p.ana, 'cap'), trail = await buy(p.ana, 'sparks')
    expect(await call(p.ana, 'casino_wear', hat, trail)).toMatchObject({ hat, trail })
    expect(await call(p.ben, 'casino_looks', [p.ana])).toEqual([{ id: p.ana, hat: 'cap', trail: 'sparks' }])
    await refused(call(p.ben, 'casino_wear', hat, null), 'not_found')
    await refused(call(p.ana, 'casino_wear', trail, null), 'not_found')
  })
  it('swaps things and coins in one step', async () => {
    const a = await buy(p.ana, 'halo'), b = await buy(p.ben, 'cap')
    await call(p.ana, 'casino_wear', a, null); await call(p.ben, 'casino_wear', b, null)
    const before = await total()
    const t = await offer(p.ana, p.ben, 0, [a], 700, [b])
    expect(t).toMatchObject({ status: 'open', give: [{ key: 'halo' }], want: [{ key: 'cap' }], want_coins: 700 })
    expect((await own(p.ana))[0]).toMatchObject({ held: true })
    expect((await enter(p.ana)).purse.hat).toBeNull()
    await refused(call(p.ana, 'casino_wear', a, null), 'not_found')
    await refused(offer(p.ana, p.cleo, 0, [a], 0, []), 'casino_gone') // already promised
    await refused(call(p.cleo, 'casino_answer', t.id, true), 'casino_gone')
    await refused(call(p.ana, 'casino_answer', t.id, true), 'casino_gone')
    await call(p.ben, 'casino_answer', t.id, true)
    expect((await own(p.ana)).map((i) => i.key)).toEqual(['cap'])
    expect((await own(p.ben)).map((i) => i.key)).toEqual(['halo'])
    expect((await enter(p.ben)).purse).toMatchObject({ hat: null, coins: 19750 - 700 })
    expect(await total()).toBe(before)
    await refused(call(p.ben, 'casino_answer', t.id, true), 'casino_gone')
  })
  it('sets offered coins aside and gives them back', async () => {
    const t = await offer(p.ana, p.ben, 5000, [], 0, [])
    expect(await coins(p.ana)).toBe(15000)
    await call(p.ben, 'casino_answer', t.id, false)
    expect(await coins(p.ana)).toBe(20000)
    const u = await offer(p.ana, p.ben, 5000, [], 0, [])
    await call(p.ana, 'casino_answer', u.id, false)
    expect(await coins(p.ana)).toBe(20000)
    const v = await offer(p.ana, p.ben, 5000, [], 0, [])
    await db.q(`update private.casino_trades set expires_at = now() - interval '1 second' where id = $1`, [v.id])
    await refused(call(p.ben, 'casino_answer', v.id, true), 'casino_gone')
    await enter(p.ben)
    expect(await coins(p.ana)).toBe(20000)
    await refused(offer(p.ana, p.ben, 20001, [], 0, []), 'casino_poor')
  })
  it('falls through when the other side changed meanwhile', async () => {
    const b = await buy(p.ben, 'cap')
    const t = await offer(p.ana, p.ben, 100, [], 0, [b])
    const u = await offer(p.ben, p.cleo, 0, [b], 0, [])
    await refused(call(p.ben, 'casino_answer', t.id, true), 'casino_gone')
    await call(p.cleo, 'casino_answer', u.id, true)
    await refused(call(p.ben, 'casino_answer', t.id, true), 'casino_gone')
    await rich(p.ben, 0)
    const v = await offer(p.ana, p.ben, 0, [], 50, [])
    await refused(call(p.ben, 'casino_answer', v.id, true), 'casino_poor')
  })
  it('refuses nonsense and blocked people, and tells the other one', async () => {
    const a = await buy(p.ana, 'cap')
    await refused(offer(p.ana, p.ben, 0, [], 0, []), 'invalid')
    await refused(offer(p.ana, p.ben, -5, [], 0, [a]), 'invalid')
    await refused(offer(p.ana, p.ben, 5, [], 5, []), 'invalid')
    await refused(offer(p.ana, p.ana, 5, [], 0, []), 'not_found')
    await refused(offer(p.ana, p.ben, 0, [], 0, [a]), 'casino_gone')
    await offer(p.ana, p.ben, 0, [a, a], 0, [])
    expect(await db.one(`select payload->'trade'->>'from' from realtime.messages where topic = $1 and event = 'casino' order by inserted_at desc limit 1`, [`user:${p.ben}`])).toBe(p.ana)
    await db.as(p.ben, (r) => r.rpc('set_block', p.ana, true))
    await refused(offer(p.ana, p.ben, 5, [], 0, []), 'casino_blocked')
    await refused(call(p.ana, 'casino_duel_open', 10, p.ben), 'casino_blocked')
    expect(await call(p.ana, 'casino_things', p.ben)).toEqual([])
    await db.as(p.ben, (r) => r.rpc('set_block', p.ana, false))
  })
})

afterEach(async () => { expect(await balanced()).toEqual([]) })
