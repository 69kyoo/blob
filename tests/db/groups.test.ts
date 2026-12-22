import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { boot, type Db, refused } from './harness'

let db: Db
let p: Record<'owner' | 'ana' | 'ben' | 'cai' | 'dov' | 'eve', string>
beforeAll(async () => {
  db = await boot()
  p = await db.cast('ana', 'ben', 'cai', 'dov', 'eve')
})
beforeEach(() => db.calm())

const make = (members: string[] = [p.ben, p.cai], by = p.ana) =>
  db.as(by, (r) => r.rpc('create_group', 'Room', '', members)) as Promise<string>
const roleOf = (g: string, u: string) => db.one('select role from conversation_members where conversation_id = $1 and user_id = $2', [g, u])
const add = (by: string, g: string, ...who: string[]) => db.as(by, (r) => r.rpc('add_group_members', g, who))
const remove = (by: string, g: string, who: string) => db.as(by, (r) => r.rpc('remove_group_member', g, who))
const setRole = (by: string, g: string, who: string, role: string | null) => db.as(by, (r) => r.rpc('set_group_role', g, who, role))
const leave = (by: string, g: string) => db.as(by, (r) => r.rpc('leave_group', g))

describe('creating', () => {
  it('makes the creator owner and everyone else a member, ignoring unknown ids', async () => {
    const g = await make([p.ben, p.ana, crypto.randomUUID()])
    expect([await roleOf(g, p.ana), await roleOf(g, p.ben)]).toEqual(['owner', 'member'])
    expect(await db.one('select count(*)::int from conversation_members where conversation_id = $1', [g])).toBe(2)
  })
  it('validates name and description', async () => {
    for (const [name, about] of [['', ''], ['   ', ''], ['x'.repeat(61), ''], ['ok', 'x'.repeat(281)], [null, '']]) {
      await refused(db.as(p.ana, (r) => r.rpc('create_group', name, about, [])), 'invalid_group')
    }
  })
  it('respects the size cap on creation and on adding', async () => {
    await db.as(p.owner, (r) => r.rpc('update_community_settings', 40, 3, 'hi', true))
    await refused(make([p.ben, p.cai, p.dov]), 'group_full')
    const g = await make()
    await refused(add(p.ana, g, p.dov), 'group_full')
    expect(await roleOf(g, p.dov)).toBeUndefined()
    await db.as(p.owner, (r) => r.rpc('update_community_settings', 40, 50, 'hi', true))
  })
})

describe('inviting', () => {
  it('belongs to managers unless the group opens it to members', async () => {
    const g = await make([p.ben])
    await refused(add(p.ben, g, p.cai), 'forbidden')
    await add(p.ana, g, p.cai)
    await db.as(p.ana, (r) => r.rpc('update_group', g, 'Room', '', null, true))
    await add(p.ben, g, p.dov)
    expect(await roleOf(g, p.dov)).toBe('member')
    await refused(add(p.eve, g, p.eve), 'forbidden') // open to members is not open to outsiders
  })
})

describe('roles', () => {
  it('are given by the group owner only, and never as owner', async () => {
    const g = await make([p.ben, p.cai])
    await refused(setRole(p.ben, g, p.ben, 'admin'), 'forbidden')
    await refused(setRole(p.ben, g, p.cai, 'admin'), 'forbidden')
    await refused(setRole(p.ana, g, p.ben, 'owner'), 'forbidden')
    await refused(setRole(p.ana, g, p.ana, 'member'), 'forbidden')
    await refused(setRole(p.ana, g, p.ben, null), /null value/)
    await refused(setRole(p.ana, g, p.eve, 'admin'), 'not_found')
    await setRole(p.ana, g, p.ben, 'admin')
    await refused(setRole(p.ben, g, p.cai, 'admin'), 'forbidden')
    await refused(setRole(p.ben, g, p.ana, 'member'), 'forbidden')
  })
})

describe('removing', () => {
  it('follows owner > admin > member', async () => {
    const g = await make([p.ben, p.cai, p.dov])
    await setRole(p.ana, g, p.ben, 'admin')
    await setRole(p.ana, g, p.cai, 'admin')
    await refused(remove(p.dov, g, p.cai), 'forbidden')
    await refused(remove(p.ben, g, p.cai), 'forbidden')
    await refused(remove(p.ben, g, p.ana), 'forbidden')
    await refused(remove(p.ben, g, p.ben), 'forbidden')
    await remove(p.ben, g, p.dov)
    await remove(p.ana, g, p.ben)
    expect([await roleOf(g, p.dov), await roleOf(g, p.ben)]).toEqual([undefined, undefined])
  })
  it('ends access at once, including to your own old messages', async () => {
    const g = await make([p.ben])
    const m = await db.send(p.ben, g, 'before')
    await remove(p.ana, g, p.ben)
    expect(await db.as(p.ben, (r) => r.q('select 1 from messages where conversation_id = $1', [g]))).toEqual([])
    expect(await db.as(p.ben, (r) => r.q('select 1 from conversations where id = $1', [g]))).toEqual([])
    await refused(db.send(p.ben, g, 'after'), 'not_found')
    await refused(db.as(p.ben, (r) => r.rpc('edit_message', m.id, 'x')), 'not_found')
    await refused(db.as(p.ben, (r) => r.rpc('delete_message', m.id)), 'not_found')
    const after = await db.send(p.ana, g, 'without ben')
    expect(await db.one(`select count(*)::int from realtime.messages where topic = $1 and (payload->'message'->>'id')::bigint = $2`, [`user:${p.ben}`, after.id])).toBe(0)
  })
})

describe('leaving', () => {
  it('hands ownership to an admin first, then to the longest-standing member', async () => {
    const g = await make([p.ben])
    await add(p.ana, g, p.cai)
    await setRole(p.ana, g, p.cai, 'admin')
    await leave(p.ana, g)
    expect([await roleOf(g, p.cai), await roleOf(g, p.ben)]).toEqual(['owner', 'member'])
    await leave(p.cai, g)
    expect(await roleOf(g, p.ben)).toBe('owner')
  })
  it('the last one out deletes the group, replies and all', async () => {
    const g = await make([])
    const m = await db.send(p.ana, g, 'talking to myself')
    await db.send(p.ana, g, 'indeed', m.id)
    await leave(p.ana, g)
    expect(await db.one('select count(*)::int from conversations where id = $1', [g])).toBe(0)
    expect(await db.one('select count(*)::int from messages where conversation_id = $1', [g])).toBe(0)
  })
})

describe('an outsider', () => {
  it('sees and changes nothing', async () => {
    const g = await make()
    for (const id of [p.eve, p.owner]) {
      expect(await db.as(id, (r) => r.q('select 1 from messages where conversation_id = $1', [g]))).toEqual([])
      expect(await db.as(id, (r) => r.q('select 1 from conversation_members where conversation_id = $1', [g]))).toEqual([])
      await refused(db.send(id, g, 'hi'), 'not_found')
      await refused(add(id, g, id), 'forbidden')
      await refused(remove(id, g, p.ben), 'forbidden')
      await refused(setRole(id, g, p.ben, 'admin'), 'forbidden')
      await refused(leave(id, g), 'not_found')
      await refused(db.as(id, (r) => r.rpc('update_group', g, 'Mine', '', null, true)), 'forbidden')
    }
  })
})

describe('editing', () => {
  it('is for managers, and the image must live in the group folder', async () => {
    const g = await make()
    const edit = (by: string, image: string | null) => db.as(by, (r) => r.rpc('update_group', g, 'New', 'about', image, false))
    await refused(edit(p.ben, null), 'forbidden')
    await refused(edit(p.ana, `${crypto.randomUUID()}/a.webp`), /check constraint/)
    await refused(edit(p.ana, `${g}/../x/a.webp`), /check constraint/)
    await edit(p.ana, `${g}/a-1.webp`)
    expect((await db.q('select name, image_path from conversations where id = $1', [g]))[0]).toEqual({ name: 'New', image_path: `${g}/a-1.webp` })
  })
})
