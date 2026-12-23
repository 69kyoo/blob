import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { boot, type Db, refused } from './harness'

let db: Db
let p: Record<'owner' | 'admin' | 'moderator' | 'vip' | 'ana' | 'ben', string>
let dm: string
beforeAll(async () => {
  db = await boot()
  p = await db.cast('admin', 'moderator', 'vip', 'ana', 'ben')
  dm = await db.as(p.ana, (r) => r.rpc('start_direct', p.ben))
})
beforeEach(async () => {
  await db.calm()
  await db.q('update moderation_actions set lifted_at = now() where lifted_at is null')
})

const act = (by: string, who: string, type: string | null, minutes: number | null = null, reason: string | null = 'because') =>
  db.as(by, (r) => r.rpc('moderate_user', who, type, reason, minutes))
const active = (who: string) => db.q(`select id, type from moderation_actions where target_id = $1 and lifted_at is null and type <> 'warn'`, [who])

describe('mute', () => {
  it('stops everything that puts text in front of others', async () => {
    const m = await db.send(p.ana, dm, 'typo')
    const g = await db.as(p.ana, (r) => r.rpc('create_group', 'Room', '', [p.ben]))
    await act(p.moderator, p.ana, 'mute')
    await refused(db.send(p.ana, dm, 'hi'), 'muted')
    await refused(db.as(p.ana, (r) => r.rpc('edit_message', m.id, 'new text')), 'muted')
    await refused(db.as(p.ana, (r) => r.rpc('start_direct', p.vip)), 'muted')
    await refused(db.as(p.ana, (r) => r.rpc('create_group', 'x', '', [])), 'muted')
    await refused(db.as(p.ana, (r) => r.rpc('update_group', g, 'shouting by renaming', '', null, false)), 'muted')
    await refused(db.as(p.ana, (r) => r.rpc('add_group_members', g, [p.vip])), 'muted')
    expect((await db.as(p.ana, (r) => r.q('select id from messages where id = $1', [m.id]))).length).toBe(1) // still reads
    await db.as(p.ana, (r) => r.rpc('delete_message', m.id)) // and may take words back
  })
  it('expires by itself', async () => {
    await act(p.moderator, p.ana, 'mute', 5)
    await refused(db.send(p.ana, dm, 'hi'), 'muted')
    await db.q(`update moderation_actions set expires_at = now() - interval '1 second' where target_id = $1`, [p.ana])
    await db.send(p.ana, dm, 'free again')
  })
})

describe('suspension', () => {
  it('takes away all reading except your own profile and settings', async () => {
    await db.send(p.ben, dm, 'can you see this')
    await act(p.moderator, p.ana, 'suspend', null, 'enough')
    const tables = (await db.q(`select tablename from pg_tables where schemaname = 'public' and tablename not in ('invitations', 'blocks', 'conversation_prefs')`)).map((t) => t.tablename as string)
    const visible = await db.as(p.ana, async (r) => {
      const seen: Record<string, number> = {}
      for (const t of tables) {
        const n = (await r.q(`select 1 from public.${t}`)).length
        if (n) seen[t] = n
      }
      return seen
    })
    expect(visible).toEqual({ profiles: 1, user_settings: 1 })
    expect(await db.as(p.ana, (r) => r.rows('list_conversations'))).toEqual([])
    expect(await db.as(p.ana, (r) => r.rpc('my_access'))).toMatchObject({ active: false, permissions: [], restrictions: [{ type: 'suspend', reason: 'enough' }] })
  })
  it('stops every write', async () => {
    const m = await db.send(p.ana, dm, 'before')
    const g = await db.as(p.ana, (r) => r.rpc('create_group', 'Room', '', [p.ben]))
    await act(p.moderator, p.ana, 'suspend')
    for (const [fn, why, ...args] of [
      ['send_message', 'forbidden', dm, 'x', crypto.randomUUID()], ['edit_message', 'forbidden', m.id, 'x'],
      ['delete_message', 'not_found', m.id], ['start_direct', 'forbidden', p.vip], ['create_group', 'forbidden', 'x', '', []],
      ['update_group', 'forbidden', g, 'x', '', null, false], ['add_group_members', 'forbidden', g, [p.vip]],
      ['remove_group_member', 'forbidden', g, p.ben], ['set_group_role', 'forbidden', g, p.ben, 'admin'],
      ['leave_group', 'not_found', g], ['submit_report', 'forbidden', 'spam', '', null, p.ben],
    ] as [string, string, ...unknown[]][]) await refused(db.as(p.ana, (r) => r.rpc(fn, ...args)), why)
    const later = await db.send(p.ben, dm, 'later')
    await db.as(p.ana, (r) => r.rpc('mark_read', dm, later.id))
    expect(await db.one('select last_read_id from conversation_members where conversation_id = $1 and user_id = $2', [dm, p.ana])).toBe(m.id)
    expect(await db.as(p.ana, (r) => r.q(`update profiles set bio = 'x' where id = $1 returning id`, [p.ana]))).toEqual([])
  })
  it('strips a moderator of their powers', async () => {
    await act(p.admin, p.moderator, 'suspend')
    await refused(act(p.moderator, p.ana, 'mute'), 'forbidden')
    await refused(db.as(p.moderator, (r) => r.rpc('admin_overview')), 'forbidden')
    const [a] = await active(p.moderator)
    await refused(db.as(p.moderator, (r) => r.rpc('lift_moderation', a.id)), 'forbidden')
  })
  it('is reported to the gateway, lifts, and expires', async () => {
    const suspended = async () => (await db.asService((r) => r.rpc('auth_finish_login', p.ana, 'ana', 'x'))).suspended
    await act(p.moderator, p.ana, 'suspend')
    expect(await suspended()).toBe(true)
    const [a] = await active(p.ana)
    await db.as(p.moderator, (r) => r.rpc('lift_moderation', a.id))
    expect(await suspended()).toBe(false)
    await refused(db.as(p.moderator, (r) => r.rpc('lift_moderation', a.id)), 'not_found')
    await act(p.moderator, p.ana, 'suspend', 10)
    await db.q(`update moderation_actions set expires_at = now() - interval '1 second' where target_id = $1 and lifted_at is null`, [p.ana])
    expect(await suspended()).toBe(false)
    expect(await db.as(p.ana, (r) => r.rpc('my_access'))).toMatchObject({ active: true, restrictions: [] })
  })
})

describe('moderate_user', () => {
  it('replaces the running restriction of the same type', async () => {
    await act(p.moderator, p.ana, 'mute', 5)
    await act(p.moderator, p.ana, 'mute', 50)
    expect(await active(p.ana)).toHaveLength(1)
  })
  it('respects rank and refuses yourself', async () => {
    for (const who of [p.moderator, p.admin, p.owner, crypto.randomUUID(), null]) await refused(act(p.moderator, who as string, 'mute'), 'outranked')
    await refused(act(p.owner, p.owner, 'suspend'), 'outranked')
  })
  it('validates its input', async () => {
    await refused(act(p.moderator, p.ana, 'remove_message'), 'invalid')
    await refused(act(p.moderator, p.ana, 'mute', 0), 'invalid')
    await refused(act(p.moderator, p.ana, 'mute', 525601), 'invalid')
    await refused(act(p.moderator, p.ana, 'mute', null, '  '), 'invalid')
    await refused(act(p.moderator, p.ana, 'mute', null, null), 'invalid')
    await refused(act(p.moderator, p.ana, null), /null value/)
    expect(await active(p.ana)).toEqual([])
  })
})

describe('reports', () => {
  it('carry only the reported message; the moderator cannot open the conversation', async () => {
    const context = await db.send(p.ben, dm, 'private context')
    const m = await db.send(p.ben, dm, 'something awful')
    await db.as(p.ana, (r) => r.rpc('submit_report', 'harassment', 'please help', m.id))
    await refused(db.as(p.ana, (r) => r.rpc('submit_report', 'harassment', '', m.id)), 'already_reported')
    const seen = await db.as(p.moderator, (r) => r.q('select id, target_id, message_snapshot from reports where message_id = $1', [m.id]))
    expect(seen).toMatchObject([{ target_id: p.ben, message_snapshot: 'something awful' }])
    for (const staff of [p.moderator, p.admin, p.owner]) {
      expect(await db.as(staff, (r) => r.q('select 1 from messages where id = any($1)', [[context.id, m.id]]))).toEqual([])
      expect(await db.as(staff, (r) => r.q('select 1 from conversations where id = $1', [dm]))).toEqual([])
    }
    for (const member of [p.ana, p.ben, p.vip]) expect(await db.as(member, (r) => r.q('select 1 from reports'))).toEqual([])
    // removal works through the report, and erases
    await db.as(p.moderator, (r) => r.rpc('remove_reported_message', seen[0].id, null))
    expect(await db.one('select body from messages where id = $1', [m.id])).toBe('')
    expect(await db.one('select body from messages where id = $1', [context.id])).toBe('private context')
    await refused(db.as(p.moderator, (r) => r.rpc('remove_reported_message', seen[0].id, null)), 'not_found')
    await db.as(p.moderator, (r) => r.rpc('resolve_report', seen[0].id, 'resolved', 'done'))
    await refused(db.as(p.moderator, (r) => r.rpc('resolve_report', seen[0].id, 'dismissed', '')), 'not_found')
  })
  it('name the real author, whoever the reporter claims', async () => {
    const m = await db.send(p.ben, dm, 'from ben')
    await db.as(p.ana, (r) => r.rpc('submit_report', 'spam', '', m.id, p.vip))
    expect(await db.one('select target_id from reports where message_id = $1', [m.id])).toBe(p.ben)
  })
  it('cannot target yourself, nobody, or a deleted message', async () => {
    const own = await db.send(p.ana, dm, 'my own')
    const gone = await db.send(p.ben, dm, 'gone')
    await db.as(p.ben, (r) => r.rpc('delete_message', gone.id))
    for (const args of [[own.id], [gone.id], [null, p.ana], [null, null], [null, crypto.randomUUID()]]) {
      await refused(db.as(p.ana, (r) => r.rpc('submit_report', 'spam', '', ...args)), 'not_found')
    }
  })
  it('about a reviewer cannot be closed or erased by that reviewer or a peer', async () => {
    const c = await db.as(p.ana, (r) => r.rpc('start_direct', p.moderator))
    const m = await db.send(p.moderator, c, 'abusing my position')
    await db.as(p.ana, (r) => r.rpc('submit_report', 'harassment', '', m.id))
    const id = await db.one('select id from reports where message_id = $1', [m.id])
    await refused(db.as(p.moderator, (r) => r.rpc('resolve_report', id, 'dismissed', '')), 'forbidden')
    await refused(db.as(p.moderator, (r) => r.rpc('remove_reported_message', id, '')), 'outranked')
    await db.as(p.admin, (r) => r.rpc('remove_reported_message', id, ''))
    await db.as(p.admin, (r) => r.rpc('resolve_report', id, 'resolved', null))
  })
  it('removal needs a report about a message', async () => {
    await db.as(p.ana, (r) => r.rpc('submit_report', 'other', '', null, p.ben))
    const id = await db.one('select id from reports where message_id is null and target_id = $1', [p.ben])
    await refused(db.as(p.moderator, (r) => r.rpc('remove_reported_message', id, '')), 'not_found')
  })
})

describe('what people learn about themselves', () => {
  it('shows a warning to the member it is for, and to no other member', async () => {
    await act(p.moderator, p.ben, 'warn', null, 'mind the tone')
    expect((await db.as(p.ben, (r) => r.rpc('my_access'))).warnings.map((w: { reason: string }) => w.reason)).toContain('mind the tone')
    expect((await db.as(p.ana, (r) => r.rpc('my_access'))).warnings).toEqual([])
  })
  it('hides reports about a moderator from that moderator only', async () => {
    await db.as(p.ana, (r) => r.rpc('submit_report', 'other', 'abuse of power', null, p.moderator))
    const about = (who: string) => db.as(who, (r) => r.q('select id from reports where target_id = $1', [p.moderator]))
    expect((await about(p.moderator)).length).toBe(0)
    expect((await about(p.admin)).length).toBeGreaterThan(0)
  })
})
