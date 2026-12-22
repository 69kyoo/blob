import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { boot, type Db, refused } from './harness'

let db: Db
let p: Record<'owner' | 'ana' | 'ben' | 'eve', string>
let dm: string
beforeAll(async () => {
  db = await boot()
  p = await db.cast('ana', 'ben', 'eve')
  dm = await db.as(p.ana, (r) => r.rpc('start_direct', p.ben))
})
beforeEach(() => db.calm())

describe('direct conversations', () => {
  it('is one per pair, from either side', async () => {
    expect(await db.as(p.ben, (r) => r.rpc('start_direct', p.ana))).toBe(dm)
    expect(await db.one(`select count(*)::int from conversations where kind = 'direct'`)).toBe(1)
  })
  it('refuses yourself, strangers to the database and null', async () => {
    for (const who of [p.ana, crypto.randomUUID(), null]) await refused(db.as(p.ana, (r) => r.rpc('start_direct', who)), 'not_found')
  })
  it('stays hidden from the other person until something is said', async () => {
    const c = await db.as(p.eve, (r) => r.rpc('start_direct', p.ben))
    expect((await db.as(p.eve, (r) => r.rows('list_conversations'))).map((x) => x.id)).toContain(c)
    expect((await db.as(p.ben, (r) => r.rows('list_conversations'))).map((x) => x.id)).not.toContain(c)
  })
  it('has no group operations', async () => {
    await refused(db.as(p.ana, (r) => r.rpc('add_group_members', dm, [p.eve])), 'forbidden')
    await refused(db.as(p.ana, (r) => r.rpc('update_group', dm, 'x', '', null, true)), 'forbidden')
    await refused(db.as(p.ana, (r) => r.rpc('remove_group_member', dm, p.ben)), 'forbidden')
    await refused(db.as(p.ana, (r) => r.rpc('set_group_role', dm, p.ben, 'member')), 'forbidden')
    await refused(db.as(p.ana, (r) => r.rpc('leave_group', dm)), 'not_found')
  })
})

describe('messages', () => {
  it('reach both participants and count as unread for the other only', async () => {
    const m = await db.send(p.ana, dm, '  hello ben \n')
    expect(m).toMatchObject({ body: 'hello ben', sender_id: p.ana, kind: 'text' })
    const mine = (await db.as(p.ana, (r) => r.rows('list_conversations'))).find((c) => c.id === dm)!
    const theirs = (await db.as(p.ben, (r) => r.rows('list_conversations'))).find((c) => c.id === dm)!
    expect(mine.unread).toBe(0)
    expect(theirs).toMatchObject({ unread: 1, last_message: { body: 'hello ben' } })
    await db.as(p.ben, (r) => r.rpc('mark_read', dm, m.id))
    expect((await db.as(p.ben, (r) => r.rows('list_conversations'))).find((c) => c.id === dm)!.unread).toBe(0)
    const sent = await db.q(`select topic, private from realtime.messages where event = 'message' and (payload->'message'->>'id')::bigint = $1`, [m.id])
    expect(sent.map((s) => s.topic).sort()).toEqual([`user:${p.ana}`, `user:${p.ben}`].sort())
    expect(sent.every((s) => s.private)).toBe(true)
  })
  it('rejects empty and oversized bodies', async () => {
    for (const body of ['', '  \n\t ', 'x'.repeat(4001), null]) await refused(db.send(p.ana, dm, body as string), 'invalid_body')
    await db.send(p.ana, dm, 'x'.repeat(4000))
  })
  it('a retry with the same nonce delivers once', async () => {
    const nonce = crypto.randomUUID()
    const first = await db.send(p.ana, dm, 'only once', null, nonce)
    const again = await db.send(p.ana, dm, 'only once', null, nonce)
    expect(again.id).toBe(first.id)
    expect(await db.one('select count(*)::int from messages where nonce = $1', [nonce])).toBe(1)
    expect((await db.send(p.ben, dm, 'mine now', null, nonce)).id).not.toBe(first.id) // scoped to the sender
  })
  it('a reply stays inside its conversation', async () => {
    const m = await db.send(p.ana, dm, 'root')
    expect((await db.send(p.ben, dm, 'answer', m.id)).reply_to_id).toBe(m.id)
    const other = await db.as(p.ana, (r) => r.rpc('start_direct', p.eve))
    await refused(db.send(p.ana, other, 'cross', m.id), 'not_found')
    await refused(db.send(p.ana, dm, 'nothing', 999999), 'not_found')
    await refused(db.q('insert into messages (conversation_id, sender_id, body, reply_to_id) values ($1,$2,$3,$4)', [other, p.ana, 'x', m.id]), /foreign key/)
  })
  it('only the author edits, and deletion erases the text', async () => {
    const m = await db.send(p.ana, dm, 'draft')
    await refused(db.as(p.ben, (r) => r.rpc('edit_message', m.id, 'hacked')), 'not_found')
    await refused(db.as(p.ben, (r) => r.rpc('delete_message', m.id)), 'not_found')
    const [edited] = await db.as(p.ana, (r) => r.rows('edit_message', m.id, 'final'))
    expect(edited.body).toBe('final')
    expect(edited.edited_at).not.toBeNull()
    await db.as(p.ana, (r) => r.rpc('delete_message', m.id))
    expect((await db.q('select body, deleted_at is not null as gone from messages where id = $1', [m.id]))[0]).toEqual({ body: '', gone: true })
    await refused(db.as(p.ana, (r) => r.rpc('edit_message', m.id, 'back')), 'not_found')
    await refused(db.as(p.ana, (r) => r.rpc('delete_message', m.id)), 'not_found')
  })
  it('mark_read never moves backwards, past the end, or for a conversation with no messages', async () => {
    const m = await db.send(p.ana, dm, 'mark me')
    const at = () => db.one('select last_read_id from conversation_members where conversation_id = $1 and user_id = $2', [dm, p.ben])
    await db.as(p.ben, (r) => r.rpc('mark_read', dm, 999999999))
    expect(await at()).toBe(m.id)
    await db.as(p.ben, (r) => r.rpc('mark_read', dm, 1))
    expect(await at()).toBe(m.id)
    const empty = await db.as(p.owner, (r) => r.rpc('start_direct', p.ben))
    await db.as(p.ben, (r) => r.rpc('mark_read', empty, 999999999))
    expect(await db.one('select max(last_read_id) from conversation_members where conversation_id = $1', [empty])).toBe(0)
  })
})

describe('an outsider', () => {
  it('reads nothing of the conversation', async () => {
    const m = await db.send(p.ana, dm, 'secret')
    await db.q(`insert into message_reactions values ($1, $2, '*')`, [m.id, p.ben])
    const read = (id: string) => db.as(id, async (r) => [
      (await r.q('select 1 from conversations where id = $1', [dm])).length,
      (await r.q('select 1 from conversation_members where conversation_id = $1', [dm])).length,
      (await r.q('select 1 from messages where conversation_id = $1 and id = $2', [dm, m.id])).length,
      (await r.q('select 1 from message_reactions where message_id = $1', [m.id])).length,
      (await r.rows('list_conversations')).filter((c) => c.id === dm).length,
    ])
    expect(await read(p.ben)).toEqual([1, 2, 1, 1, 1])
    expect(await read(p.eve)).toEqual([0, 0, 0, 0, 0])
    expect(await read(p.owner)).toEqual([0, 0, 0, 0, 0]) // not even the owner
  })
  it('cannot send, edit, delete, report or mark read', async () => {
    const m = await db.send(p.ana, dm, 'still secret')
    await refused(db.send(p.eve, dm, 'hi'), 'not_found')
    await refused(db.as(p.eve, (r) => r.rpc('edit_message', m.id, 'x')), 'not_found')
    await refused(db.as(p.eve, (r) => r.rpc('delete_message', m.id)), 'not_found')
    await refused(db.as(p.eve, (r) => r.rpc('submit_report', 'spam', '', m.id)), 'not_found')
    const before = await db.q('select * from conversation_members where conversation_id = $1 order by user_id', [dm])
    await db.as(p.eve, (r) => r.rpc('mark_read', dm, m.id))
    expect(await db.q('select * from conversation_members where conversation_id = $1 order by user_id', [dm])).toEqual(before)
  })
})

describe('flood limits', () => {
  it('stops a burst of more than ten', async () => {
    for (let i = 0; i < 10; i++) await db.send(p.ana, dm, `burst ${i}`)
    await refused(db.send(p.ana, dm, 'burst 11'), 'rate_limited')
    await db.send(p.ben, dm, 'someone else is unaffected')
  })
  it('applies the community per-minute limit', async () => {
    await db.as(p.owner, (r) => r.rpc('update_community_settings', 5, 50, 'hi', true))
    for (let i = 0; i < 5; i++) await db.send(p.ana, dm, `minute ${i}`)
    await refused(db.send(p.ana, dm, 'minute 6'), 'rate_limited')
    await db.as(p.owner, (r) => r.rpc('update_community_settings', 40, 50, 'hi', true))
  })
  it('stops the same text a fourth time, but not short replies', async () => {
    for (let i = 0; i < 3; i++) await db.send(p.ana, dm, 'buy now')
    await refused(db.send(p.ana, dm, 'buy now'), 'duplicate')
    for (let i = 0; i < 4; i++) await db.send(p.ana, dm, 'ok')
  })
})
