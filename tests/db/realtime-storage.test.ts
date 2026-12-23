import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { boot, type Db, refused, RLS } from './harness'

let db: Db
let p: Record<'owner' | 'ana' | 'ben' | 'eve', string>
let dm: string
let group: string
beforeAll(async () => {
  db = await boot()
  p = await db.cast('ana', 'ben', 'eve')
  dm = await db.as(p.ana, (r) => r.rpc('start_direct', p.ben))
  group = await db.as(p.ana, (r) => r.rpc('create_group', 'Room', '', [p.ben]))
})
beforeEach(async () => {
  await db.calm()
  await db.q('update moderation_actions set lifted_at = now()')
})
const suspend = (id: string) => db.as(p.owner, (r) => r.rpc('moderate_user', id, 'suspend', 'x'))

describe('realtime', () => {
  // The Realtime server decides exactly like this: set the topic, then try a select and an insert under RLS.
  const listen = (id: string, topic: string, extension = 'broadcast') => db.dry(id, async (r) => {
    await r.q(`select set_config('realtime.topic', $1, true)`, [topic])
    return (await r.q('select 1 from realtime.messages where topic = $1 and extension = $2', [topic, extension])).length > 0
  })
  const speak = (id: string, topic: string, extension = 'broadcast') => db.dry(id, async (r) => {
    await r.q(`select set_config('realtime.topic', $1, true)`, [topic])
    await r.q('insert into realtime.messages (topic, extension) values ($1, $2)', [topic, extension])
    return true
  }).catch((e: Error) => { expect(e.message).toMatch(RLS); return false })
  const topics = () => [`user:${p.ana}`, `user:${p.ben}`, `conv:${dm}`, 'presence:community', 'presence:other', '', 'conv:', 'conv:garbage',
    `conv:${dm}x`, `conv:%`, 'user:', `user:${p.ana}:x`, 'anything']
  beforeAll(async () => {
    for (const t of topics()) for (const e of ['broadcast', 'presence']) await db.q('insert into realtime.messages (topic, extension) values ($1, $2)', [t, e])
  })
  const allowed = async (fn: typeof listen, id: string, extension: string) => {
    const out = []
    for (const t of topics()) if (await fn(id, t, extension)) out.push(t)
    return out
  }

  it('a member hears their own feed, their conversations and the community presence', async () => {
    expect(await allowed(listen, p.ana, 'broadcast')).toEqual([`user:${p.ana}`, `conv:${dm}`])
    expect(await allowed(listen, p.ana, 'presence')).toEqual([`user:${p.ana}`, 'presence:community'])
    expect(await allowed(listen, p.eve, 'broadcast')).toEqual([])
    expect(await allowed(listen, p.eve, 'presence')).toEqual(['presence:community'])
  })
  it('and may only signal typing and presence, never write to a feed', async () => {
    expect(await allowed(speak, p.ana, 'broadcast')).toEqual([`conv:${dm}`])
    expect(await allowed(speak, p.ana, 'presence')).toEqual(['presence:community'])
    expect(await allowed(speak, p.eve, 'broadcast')).toEqual([])
  })
  it('suspension and anon silence everything', async () => {
    await suspend(p.ana)
    for (const e of ['broadcast', 'presence']) {
      expect(await allowed(listen, p.ana, e)).toEqual([])
      expect(await allowed(speak, p.ana, e)).toEqual([])
    }
    expect(await db.asAnon((r) => r.q('select 1 from realtime.messages'))).toEqual([])
    await refused(db.asAnon((r) => r.q(`insert into realtime.messages (topic, extension) values ('presence:community','presence')`)), RLS)
  })
  it('leaving a group closes its topic', async () => {
    const g = await db.as(p.ana, (r) => r.rpc('create_group', 'Brief', '', [p.eve]))
    expect(await speak(p.eve, `conv:${g}`)).toBe(true)
    await db.as(p.eve, (r) => r.rpc('leave_group', g))
    expect(await speak(p.eve, `conv:${g}`)).toBe(false)
  })
  it('role and moderation changes nudge the member without saying why', async () => {
    await suspend(p.eve)
    const [last] = await db.q(`select payload, private from realtime.messages where topic = $1 and event = 'access' order by inserted_at desc limit 1`, [`user:${p.eve}`])
    expect(last).toEqual({ payload: {}, private: true })
  })
})

describe('storage', () => {
  const put = (id: string, bucket: string, name: string) => db.as(id, (r) =>
    r.q('insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3)', [bucket, name, id]))
  const see = async (id: string, name: string) => (await db.as(id, (r) => r.q('select 1 from storage.objects where name = $1', [name]))).length > 0
  const del = async (id: string, name: string) => (await db.as(id, (r) => r.q('delete from storage.objects where name = $1 returning 1 as x', [name]))).length > 0
  beforeEach(() => db.q('delete from storage.objects'))

  it('buckets are private, small and images only', async () => {
    const b = await db.q('select id, public, file_size_limit, allowed_mime_types from storage.buckets order by id')
    expect(b.map((x) => x.id)).toEqual(['avatars', 'group-images', 'message-images'])
    for (const x of b) {
      expect(x.public).toBe(false)
      expect(x.file_size_limit).toBe(x.id === 'message-images' ? 1048576 : 262144)
      expect(x.allowed_mime_types).not.toContain('image/svg+xml')
    }
    expect(await db.as(p.ana, (r) => r.q('select 1 from storage.buckets'))).toEqual([])
  })
  it('avatars: write in your own folder, everyone signed in can look', async () => {
    const mine = `${p.ana}/a.webp`
    await put(p.ana, 'avatars', mine)
    for (const name of [`${p.ben}/a.webp`, 'a.webp', `x/${p.ana}/a.webp`, `/${p.ana}/a.webp`]) await refused(put(p.ana, 'avatars', name), RLS)
    expect(await see(p.eve, mine)).toBe(true)
    expect(await del(p.ben, mine)).toBe(false)
    expect((await db.as(p.ana, (r) => r.q(`update storage.objects set name = '${p.ben}/a.webp' returning 1 as x`))).length).toBe(0)
    expect(await db.asAnon((r) => r.q('select 1 from storage.objects'))).toEqual([])
    await suspend(p.eve)
    expect(await see(p.eve, mine)).toBe(false)
    await refused(put(p.eve, 'avatars', `${p.eve}/a.webp`), RLS)
    expect(await del(p.ana, mine)).toBe(true)
  })
  it('group images: managers write, participants look, nobody else', async () => {
    const image = `${group}/a.webp`
    await refused(put(p.ben, 'group-images', image), RLS)
    await refused(put(p.eve, 'group-images', image), RLS)
    for (const name of [`${dm}/a.webp`, 'garbage/a.webp', 'a.webp', `${p.ana}/a.webp`]) await refused(put(p.ana, 'group-images', name), RLS)
    await put(p.ana, 'group-images', image)
    expect([await see(p.ana, image), await see(p.ben, image), await see(p.eve, image), await see(p.owner, image)]).toEqual([true, true, false, false])
    expect([await del(p.ben, image), await del(p.eve, image), await del(p.ana, image)]).toEqual([false, false, true])
  })
  it('no other bucket is writable, and uploads are limited to twenty a day', async () => {
    await db.q(`insert into storage.buckets (id, name) values ('other','other') on conflict do nothing`)
    await refused(put(p.ana, 'other', `${p.ana}/a.webp`), RLS)
    for (let i = 0; i < 20; i++) await put(p.ana, 'avatars', `${p.ana}/n${i}.webp`)
    await refused(put(p.ana, 'avatars', `${p.ana}/n20.webp`), RLS)
    await refused(put(p.ana, 'group-images', `${group}/n20.webp`), RLS)
    await put(p.ben, 'avatars', `${p.ben}/a.webp`)
    await db.q(`update storage.objects set created_at = now() - interval '25 hours'`)
    await put(p.ana, 'avatars', `${p.ana}/n21.webp`)
  })
})
