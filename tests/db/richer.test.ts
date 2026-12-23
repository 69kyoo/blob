import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { boot, type Db, refused, RLS } from './harness'

let db: Db
let p: Record<'owner' | 'moderator' | 'ana' | 'ben' | 'eve', string>
let dm: string
let group: string
beforeAll(async () => {
  db = await boot()
  p = await db.cast('moderator', 'ana', 'ben', 'eve')
  dm = await db.as(p.ana, (r) => r.rpc('start_direct', p.ben))
  group = await db.as(p.ana, (r) => r.rpc('create_group', 'Room', '', [p.ben, p.eve]))
})
beforeEach(async () => {
  await db.calm()
  await db.q('delete from blocks')
  await db.q('delete from storage.objects')
  await db.q('update moderation_actions set lifted_at = now()')
  await db.q('update user_settings set share_reads = true')
})
const react = (who: string, id: number, emoji: string, on = true) => db.as(who, async (r) => (await r.rows('react', id, emoji, on))[0]!)
const pin = (who: string, id: number, on = true) => db.as(who, async (r) => (await r.rows('pin_message', id, on))[0]!)
const block = (who: string, whom: string, on = true) => db.as(who, (r) => r.rpc('set_block', whom, on))
const mute = (who: string) => db.as(p.owner, (r) => r.rpc('moderate_user', who, 'mute', 'x'))
const heard = (who: string, event: string) => db.q(`select payload from realtime.messages where topic = $1 and event = $2 order by inserted_at, (payload->'message'->>'rev')::int`, [`user:${who}`, event])
const forgetEvents = () => db.q('delete from realtime.messages')

describe('reactions', () => {
  it('are counted per picture, in the order they came, and reach everyone', async () => {
    const m = await db.send(p.ana, dm, 'react to me')
    expect(m).toMatchObject({ reactions: [], rev: 0 })
    await forgetEvents()
    await react(p.ben, m.id, '❤️')
    await react(p.ana, m.id, '🎉')
    const now = await react(p.ana, m.id, '❤️')
    expect(now.reactions).toEqual([{ e: '❤️', u: [p.ben, p.ana] }, { e: '🎉', u: [p.ana] }])
    expect(now.rev).toBe(3)
    const events = await heard(p.ben, 'message')
    expect(events.at(-1)!.payload).toMatchObject({ op: 'update', message: { id: m.id, rev: 3, reactions: now.reactions } })
    expect((await react(p.ben, m.id, '❤️', false)).reactions).toEqual([{ e: '🎉', u: [p.ana] }, { e: '❤️', u: [p.ana] }])
  })
  it('the same one twice is one, and does not touch the message again', async () => {
    const m = await db.send(p.ana, dm, 'twice')
    const a = await react(p.ben, m.id, '👍')
    expect(await react(p.ben, m.id, '👍')).toEqual(a)
  })
  it('takes emoji only', async () => {
    const m = await db.send(p.ana, dm, 'strict')
    for (const ok of ['👍🏽', '👩‍👩‍👧', '🇭🇺', '☕', '⭐️', '🏴󠁧󠁢󠁳󠁣󠁴󠁿']) await react(p.ben, m.id, ok).then(() => react(p.ben, m.id, ok, false))
    for (const bad of ['a', '', ' ', '<b>', '1', '👍a', '\u200d', '\ufe0f', 'ő', '👍'.repeat(17), null]) await refused(react(p.ben, m.id, bad as string), 'invalid')
    await refused(db.as(p.ben, (r) => r.rpc('react', m.id, 'x', null)).then((x) => { if (x) throw new Error('nothing happened') }), 'nothing happened')
    expect(await db.one('select count(*)::int from message_reactions where message_id = $1', [m.id])).toBe(0)
  })
  it('three each', async () => {
    const m = await db.send(p.ana, dm, 'three')
    for (const e of ['👍', '🎉', '🔥']) await react(p.ben, m.id, e)
    await refused(react(p.ben, m.id, '😀'), 'too_many_reactions')
  })
  it('not from outside, not on what is gone, not while muted, though taking one back is fine', async () => {
    const m = await db.send(p.ana, dm, 'private')
    await refused(react(p.eve, m.id, '👍'), 'not_found')
    await refused(react(p.owner, m.id, '👍'), 'not_found')
    await react(p.ben, m.id, '👍')
    await mute(p.ben)
    await refused(react(p.ben, m.id, '🎉'), 'muted')
    expect((await react(p.ben, m.id, '👍', false)).reactions).toEqual([])
    await db.as(p.ana, (r) => r.rpc('delete_message', m.id))
    await refused(react(p.ana, m.id, '👍'), 'not_found')
  })
  it('vanish with the message and with the person', async () => {
    const m = await db.send(p.ana, group, 'short life'), other = await db.send(p.ana, group, 'stays')
    const code = await db.as(p.owner, (r) => r.rpc('create_invitation', 'x', 1))
    const guest = await db.register('guest', code.code)
    await db.as(p.ana, (r) => r.rpc('add_group_members', group, [guest]))
    await react(guest, m.id, '👍')
    await react(guest, other.id, '👍')
    await react(p.ben, other.id, '👍')
    const [gone] = await db.as(p.ana, (r) => r.rows('delete_message', m.id))
    expect(gone).toMatchObject({ body: '', reactions: [] })
    expect(await db.one('select count(*)::int from message_reactions where message_id = $1', [m.id])).toBe(0)
    await db.q('delete from auth.users where id = $1', [guest])
    expect(await db.one('select reactions from messages where id = $1', [other.id])).toEqual([{ e: '👍', u: [p.ben] }])
  })
})

describe('photos', () => {
  const put = (who: string, name: string) => db.as(who, (r) => r.q(`insert into storage.objects (bucket_id, name, owner_id) values ('message-images', $1, $2)`, [name, who]))
  const sees = async (who: string, name: string) => (await db.as(who, (r) => r.q('select 1 from storage.objects where name = $1', [name]))).length > 0
  const drop = async (who: string, name: string) => (await db.as(who, (r) => r.q('delete from storage.objects where name = $1 returning 1 as x', [name]))).length > 0
  const fresh = (c = dm, who = p.ana) => `${c}/${who}/${crypto.randomUUID()}.webp`
  const show = (who: string, c: string, path: string, body = '', size: object = { width: 800, height: 600 }) =>
    db.as(who, async (r) => (await r.rows('send_message', c, body, crypto.randomUUID(), null, { path, ...size }))[0]!)

  it('go up only into your own folder of a conversation you are in', async () => {
    await put(p.ana, fresh())
    for (const name of [fresh(dm, p.ben), fresh(dm, p.eve), 'a.webp', `${dm}/a.webp`, `x/${p.ana}/a.webp`]) await refused(put(p.ana, name), RLS)
    await refused(put(p.eve, fresh(dm, p.eve)), RLS)
    await mute(p.ana)
    await refused(put(p.ana, fresh()), RLS)
  })
  it('are seen through their message by the people in it', async () => {
    const path = fresh()
    await put(p.ana, path)
    expect([await sees(p.ana, path), await sees(p.ben, path)]).toEqual([true, false]) // not sent yet
    const m = await show(p.ana, dm, path)
    expect(m).toMatchObject({ body: '', image_path: path, image_width: 800, image_height: 600 })
    expect([await sees(p.ben, path), await sees(p.eve, path), await sees(p.owner, path), await sees(p.moderator, path)]).toEqual([true, false, false, false])
    expect(await drop(p.ana, path)).toBe(false) // not under a message that shows it
    await db.as(p.ana, (r) => r.rpc('delete_message', m.id))
    expect(await sees(p.ben, path)).toBe(false)
    expect((await db.q('select image_path, image_width from messages where id = $1', [m.id]))[0]).toEqual({ image_path: null, image_width: null })
    expect(await drop(p.ben, path)).toBe(false)
    expect(await drop(p.ana, path)).toBe(true)
  })
  it('refuses a file that is missing, someone else’s, already used or of no size', async () => {
    const mine = fresh(), theirs = fresh(dm, p.ben), elsewhere = fresh(group)
    await put(p.ana, mine); await put(p.ben, theirs); await put(p.ana, elsewhere)
    for (const path of [fresh(), theirs, elsewhere, `${mine}x`]) await refused(show(p.ana, dm, path), 'invalid')
    for (const size of [{}, { width: 0, height: 5 }, { width: '5;', height: 5 }, { width: 5 }]) await refused(show(p.ana, dm, mine, '', size), 'invalid')
    await show(p.ana, dm, mine, 'look')
    await refused(show(p.ana, dm, mine), 'invalid')
    await refused(show(p.ana, dm, null as unknown as string), 'invalid_body')
  })
  it('may lose their words but not become empty text', async () => {
    const path = fresh()
    await put(p.ana, path)
    const m = await show(p.ana, dm, path, 'words'), plain = await db.send(p.ana, dm, 'only words')
    expect((await db.as(p.ana, (r) => r.rows('edit_message', m.id, ' ')))[0]).toMatchObject({ body: '', image_path: path })
    await refused(db.as(p.ana, (r) => r.rpc('edit_message', plain.id, ' ')), 'invalid_body')
  })
  it('stay for the moderators while a report is open, and can go when it is closed', async () => {
    const path = fresh()
    await put(p.ana, path)
    const m = await show(p.ana, dm, path)
    await db.as(p.ben, (r) => r.rpc('submit_report', 'inappropriate', '', m.id))
    expect([await sees(p.moderator, path), await sees(p.eve, path)]).toEqual([true, false])
    await db.as(p.ana, (r) => r.rpc('delete_message', m.id))
    expect([await sees(p.moderator, path), await sees(p.ben, path), await drop(p.ana, path), await drop(p.moderator, path)]).toEqual([true, false, false, false])
    const id = await db.one('select id from reports where image_path = $1', [path])
    await db.as(p.moderator, (r) => r.rpc('resolve_report', id, 'resolved', ''))
    expect(await drop(p.moderator, path)).toBe(true)
  })
  it('forty a day, apart from profile pictures', async () => {
    for (let i = 0; i < 40; i++) await put(p.ana, fresh())
    await refused(put(p.ana, fresh()), RLS)
    await db.as(p.ana, (r) => r.q(`insert into storage.objects (bucket_id, name, owner_id) values ('avatars', $1, $2)`, [`${p.ana}/a.webp`, p.ana]))
  })
})

describe('pinned messages', () => {
  it('either person in a direct conversation, only managers in a group', async () => {
    const m = await db.send(p.ana, dm, 'keep'), g = await db.send(p.ben, group, 'rules')
    expect((await pin(p.ben, m.id)).pinned_by).toBe(p.ben)
    expect((await pin(p.ana, m.id, false)).pinned_at).toBeNull()
    await refused(pin(p.ben, g.id), 'forbidden')
    await refused(pin(p.owner, g.id), 'not_found')
    const first = await pin(p.ana, g.id)
    expect(first.pinned_at).not.toBeNull()
    expect(await pin(p.ana, g.id)).toEqual(first)
    const [gone] = await db.as(p.ben, (r) => r.rows('delete_message', g.id))
    expect(gone.pinned_at).toBeNull()
    await refused(pin(p.ana, g.id), 'not_found')
  })
  it('thirty at most', async () => {
    await db.q(`insert into messages (conversation_id, sender_id, body, pinned_at) select $1, $2, 'p' || i, now() from generate_series(1, 30) i`, [dm, p.ana])
    const m = await db.send(p.ana, dm, 'one more')
    await refused(pin(p.ana, m.id), 'too_many_pins')
    await db.q('update messages set pinned_at = null where conversation_id = $1', [dm])
  })
})

describe('reading', () => {
  const reads = async (who: string, c = dm) => Object.fromEntries((await db.as(who, (r) => r.rows('conversation_reads', c))).map((x) => [x.user_id, x.last_read_id]))
  it('is told live and can be looked up', async () => {
    const m = await db.send(p.ana, dm, 'seen?')
    await forgetEvents()
    await db.as(p.ben, (r) => r.rpc('mark_read', dm, m.id))
    await db.as(p.ben, (r) => r.rpc('mark_read', dm, m.id))
    expect((await heard(p.ana, 'read')).map((e) => e.payload)).toEqual([{ id: dm, user: p.ben, upTo: m.id }])
    expect(await heard(p.ben, 'read')).toEqual([])
    expect((await reads(p.ana))[p.ben]).toBe(m.id)
    expect(await reads(p.eve)).toEqual({})
  })
  it('works both ways or not at all', async () => {
    await db.as(p.ben, (r) => r.q('update user_settings set share_reads = false'))
    const m = await db.send(p.ana, dm, 'quietly')
    await forgetEvents()
    await db.as(p.ben, (r) => r.rpc('mark_read', dm, m.id))
    expect(await heard(p.ana, 'read')).toEqual([])
    expect(Object.keys(await reads(p.ana))).toEqual([p.ana])
    expect(Object.keys(await reads(p.ben))).toEqual([p.ben])
    const back = await db.send(p.ben, dm, 'hi')
    await db.as(p.ana, (r) => r.rpc('mark_read', dm, back.id))
    expect(await heard(p.ben, 'read')).toEqual([])
  })
})

describe('search', () => {
  const find = async (who: string, q: string, c: string | null = null, before: number | null = null) => (await db.as(who, (r) => r.rows('search_messages', q, c, before))).map((m) => m.body)
  it('finds words in your own conversations only', async () => {
    await db.send(p.ana, dm, 'The Zebra crossing'); await db.send(p.ana, group, 'zebra in the group'); await db.send(p.ana, dm, '100% zebra_done')
    expect(await find(p.ben, 'zebra')).toEqual(['100% zebra_done', 'zebra in the group', 'The Zebra crossing'])
    expect(await find(p.ben, 'ZEBRA', dm)).toEqual(['100% zebra_done', 'The Zebra crossing'])
    expect(await find(p.eve, 'zebra')).toEqual(['zebra in the group'])
    expect(await find(p.eve, 'zebra', dm)).toEqual([])
    expect(await find(p.owner, 'zebra')).toEqual([])
  })
  it('takes signs literally, skips what is deleted, and needs two characters', async () => {
    const m = await db.send(p.ana, dm, 'walrus 50%_x')
    expect(await find(p.ben, '%_')).toEqual(['walrus 50%_x'])
    expect(await find(p.ben, 'wal%')).toEqual([])
    expect(await find(p.ben, 'walrus', dm, m.id)).toEqual([])
    await db.as(p.ana, (r) => r.rpc('delete_message', m.id))
    expect(await find(p.ben, 'walrus')).toEqual([])
    for (const q of ['', ' x ', null, 'x'.repeat(81)]) await refused(find(p.ben, q as string), 'invalid')
  })
})

describe('blocking', () => {
  it('silences a direct conversation both ways, and says so without a name', async () => {
    const m = await db.send(p.ben, dm, 'before')
    await block(p.ana, p.ben)
    for (const [who, body] of [[p.ana, 'a'], [p.ben, 'b']] as const) {
      await refused(db.send(who, dm, body), 'blocked')
      await refused(react(who, m.id, '👍'), 'blocked')
      await refused(pin(who, m.id), 'blocked')
    }
    await refused(db.as(p.ben, (r) => r.rpc('edit_message', m.id, 'still here')), 'blocked')
    await db.send(p.ben, group, 'groups go on')
    await db.as(p.ben, (r) => r.rpc('delete_message', m.id)) // taking your own words back always works
    await block(p.ana, p.ben, false)
    await db.send(p.ben, dm, 'after')
  })
  it('keeps the other person from starting over', async () => {
    await block(p.eve, p.ben)
    await refused(db.as(p.ben, (r) => r.rpc('start_direct', p.eve)), 'blocked')
    await refused(db.as(p.ben, (r) => r.rpc('create_group', 'Trap', '', [p.eve])), 'blocked')
    const g = await db.as(p.ben, (r) => r.rpc('create_group', 'Ours', '', [p.ana]))
    await refused(db.as(p.ben, (r) => r.rpc('add_group_members', g, [p.eve])), 'blocked')
  })
  it('is known only to the one who did it', async () => {
    await forgetEvents()
    await block(p.ana, p.ben)
    expect((await db.as(p.ana, (r) => r.rpc('my_access'))).blocked).toEqual([p.ben])
    expect((await db.as(p.ben, (r) => r.rpc('my_access'))).blocked).toEqual([])
    expect((await heard(p.ana, 'access')).length).toBe(1)
    expect(await heard(p.ben, 'access')).toEqual([])
    await refused(block(p.ana, p.ana), 'not_found')
  })
})

describe('my own order of things', () => {
  const list = (who: string) => db.as(who, (r) => r.rows('list_conversations'))
  it('pins and mutes for me alone', async () => {
    await db.send(p.ana, group, 'newest')
    await db.as(p.ben, (r) => r.rpc('set_conversation_prefs', dm, true, true))
    const mine = await list(p.ben), theirs = await list(p.ana)
    expect(mine[0]).toMatchObject({ id: dm, pinned: true, muted: true })
    expect(theirs.find((c) => c.id === dm)).toMatchObject({ pinned: false, muted: false })
    expect(theirs[0]!.id).toBe(group)
    await refused(db.as(p.eve, (r) => r.rpc('set_conversation_prefs', dm, true, false)), 'not_found')
    await db.as(p.ben, (r) => r.rpc('set_conversation_prefs', dm, false, false))
    expect((await list(p.ben)).find((c) => c.id === dm)).toMatchObject({ pinned: false, muted: false })
  })
  it('is forgotten when I leave', async () => {
    const g = await db.as(p.ana, (r) => r.rpc('create_group', 'Brief', '', [p.eve]))
    await db.as(p.eve, (r) => r.rpc('set_conversation_prefs', g, true, true))
    await db.as(p.eve, (r) => r.rpc('leave_group', g))
    expect(await db.one('select count(*)::int from conversation_prefs where conversation_id = $1', [g])).toBe(0)
  })
})

describe('a note to everyone', () => {
  it('reaches every member and can be taken down', async () => {
    await forgetEvents()
    await db.as(p.owner, (r) => r.rpc('set_announcement', '  Party on Friday '))
    expect((await db.as(p.ben, (r) => r.rpc('my_access'))).announcement).toMatchObject({ text: 'Party on Friday' })
    expect((await heard(p.eve, 'access')).length).toBe(1)
    await refused(db.as(p.owner, (r) => r.rpc('set_announcement', 'x'.repeat(281))), 'invalid')
    await db.as(p.owner, (r) => r.rpc('set_announcement', ''))
    expect((await db.as(p.ben, (r) => r.rpc('my_access'))).announcement).toBeNull()
  })
})

describe('member filters', () => {
  it('narrow the list', async () => {
    const names = async (filter: string) => (await db.as(p.owner, (r) => r.rows('admin_members', '', 30, 0, filter))).map((m) => m.username).sort()
    expect(await names('team')).toEqual(['moderator', 'owner'])
    expect(await names('restricted')).toEqual([])
    await mute(p.ben)
    expect(await names('restricted')).toEqual(['ben'])
    expect((await names('all')).length).toBe(5)
    expect((await names('new')).length).toBe(5)
  })
})
