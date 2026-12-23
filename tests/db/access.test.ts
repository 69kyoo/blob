import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { boot, type Db, DENIED, refused } from './harness'

let db: Db
let p: Record<'owner' | 'vip' | 'ana' | 'ben', string>
let tables: string[]
beforeAll(async () => {
  db = await boot()
  p = await db.cast('vip', 'ana', 'ben')
  tables = (await db.q(`select tablename from pg_tables where schemaname = 'public' order by 1`)).map((t) => t.tablename)
})
beforeEach(() => db.calm())

const editable: Record<string, string[]> = {
  profiles: ['aura', 'aura_form', 'avatar_path', 'bio', 'decor', 'display_name', 'onboarded_at'],
  user_settings: ['reduce_motion', 'share_presence', 'share_reads', 'theme', 'tour_completed_at'],
}

describe('the hosted defaults really were a threat', () => {
  it('gives a table made by a careless role to everyone', async () => {
    // sanity check of the stub: before the policies migration the API roles held ALL on every table
    await db.q(`create role careless; `)
    await db.pg.exec(`grant create on schema public to careless; alter default privileges for role careless in schema public grant all on tables to anon;
      set role careless; create table public.leak (x int); reset role;`)
    expect(await db.one(`select has_table_privilege('anon', 'public.leak', 'TRUNCATE')`)).toBe(true)
    await db.q('drop table public.leak')
  })
  it('later migrations start closed: tables, sequences and functions', async () => {
    await db.pg.exec(`set role project_owner; create table public.later (id serial); create function public.later_fn() returns int language sql as 'select 1'; reset role;`)
    for (const role of ['anon', 'authenticated']) {
      expect(await db.one(`select has_table_privilege($1, 'public.later', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')`, [role])).toBe(false)
      expect(await db.one(`select has_sequence_privilege($1, 'public.later_id_seq', 'USAGE,SELECT,UPDATE')`, [role])).toBe(false)
      expect(await db.one(`select has_function_privilege($1, 'public.later_fn()', 'EXECUTE')`, [role])).toBe(false)
    }
    await db.pg.exec('drop table public.later; drop function public.later_fn()')
  })
})

describe('privileges in the catalog', () => {
  it('has RLS on every table', async () => {
    expect(await db.q(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public','private') and c.relkind in ('r','p') and not c.relrowsecurity`)).toEqual([])
    expect(await db.q(`select viewname from pg_views where schemaname in ('public','private')`)).toEqual([])
  })
  it('grants the API roles nothing beyond SELECT and the listed columns', async () => {
    const other = 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN'
    for (const t of tables) {
      expect(await db.one(`select has_table_privilege('anon', $1, $2)`, [`public.${t}`, `SELECT,${other}`]), t).toBe(false)
      expect(await db.one(`select has_any_column_privilege('anon', $1, 'SELECT,INSERT,UPDATE,REFERENCES')`, [`public.${t}`]), t).toBe(false)
      expect(await db.one(`select has_table_privilege('authenticated', $1, $2)`, [`public.${t}`, other]), t).toBe(false)
      expect(await db.one(`select has_any_column_privilege('authenticated', $1, 'INSERT,REFERENCES')`, [`public.${t}`]), t).toBe(false)
      const columns = await db.q(`select attname from pg_attribute where attrelid = $1::regclass and attnum > 0 and not attisdropped
        and has_column_privilege('authenticated', attrelid, attnum, 'UPDATE') order by 1`, [`public.${t}`])
      expect(columns.map((c) => c.attname), t).toEqual(editable[t] ?? [])
    }
  })
  it('keeps the private schema shut', async () => {
    expect(await db.one(`select has_schema_privilege('anon', 'private', 'USAGE')`)).toBe(false)
    expect(await db.one(`select has_schema_privilege('authenticated', 'private', 'CREATE')`)).toBe(false)
    for (const { t } of await db.q(`select oid::regclass::text as t from pg_class where relnamespace = 'private'::regnamespace and relkind = 'r'`)) {
      expect(await db.one(`select has_any_column_privilege('authenticated', $1, 'SELECT,INSERT,UPDATE,REFERENCES')
        or has_table_privilege('authenticated', $1, 'DELETE,TRUNCATE,TRIGGER')`, [t]), t).toBe(false)
    }
    const granted = await db.q(`select proname from pg_proc where pronamespace = 'private'::regnamespace and has_function_privilege('authenticated', oid, 'EXECUTE') order by 1`)
    expect(granted.map((f) => f.proname)).toEqual(['as_uuid', 'can_add_photo', 'can_drop_photo', 'can_see_photo', 'can_use_topic', 'has_permission', 'in_conversation', 'is_active', 'manages_group', 'upload_allowed', 'valid_decor'])
  })
  it('lets anon execute nothing, and members no gateway function', async () => {
    const can = (role: string) => db.q(`select proname from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and has_function_privilege($1, oid, 'EXECUTE')`, [role])
    expect(await can('anon')).toEqual([])
    expect((await can('authenticated')).filter((f) => /^auth_/.test(f.proname))).toEqual([])
  })
  it('pins search_path on every function', async () => {
    expect(await db.q(`select proname from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and not coalesce('search_path=""' = any(proconfig), false)`)).toEqual([])
  })
})

describe('direct writes, attempted', () => {
  it('fail on every table, even for the owner', async () => {
    for (const id of [p.ana, p.owner]) for (const t of tables) {
      const col = await db.one(`select attname from pg_attribute where attrelid = $1::regclass and attnum = 1`, [`public.${t}`])
      for (const sql of [`insert into public.${t} default values`, `update public.${t} set ${col} = default`, `delete from public.${t}`, `truncate public.${t} cascade`]) {
        await refused(db.as(id, (r) => r.q(sql)), DENIED)
      }
    }
  })
  it('anon reads nothing and calls nothing', async () => {
    for (const t of tables) await refused(db.asAnon((r) => r.q(`select * from public.${t}`)), DENIED)
    const fns = await db.q(`select p.oid::regprocedure::text as sig, proname, (select string_agg('null::' || format_type(t, null), ',') from unnest(proargtypes) t) as args
      from pg_proc p where pronamespace = 'public'::regnamespace`)
    expect(fns.length).toBeGreaterThan(30)
    for (const f of fns) await refused(db.asAnon((r) => r.q(`select public.${f.proname}(${f.args ?? ''})`)), DENIED)
  })
  it('members cannot call gateway or internal functions', async () => {
    for (const call of [
      `public.auth_gateway_ok('x')`, `public.auth_begin_login('owner','x')`, `public.auth_finish_login('${p.ana}','x','x')`,
      `public.auth_begin_registration('x','x','x')`, `private.bootstrap_owner_invitation()`, `private.say(null,'x')`,
      `private.notify('${p.ben}','message','{}')`, `private.log('x','x','x')`, `private.hit('x',1,1)`, `private.add_members(null,null)`,
      `private.is_restricted('${p.ben}','mute')`, `private.rank_of('${p.ben}')`, `private.new_code()`, `private.require('chat.send')`,
    ]) await refused(db.as(p.owner, (r) => r.q(`select ${call}`)), DENIED)
    for (const t of ['registration_tickets', 'rate_limits', 'gateway_secret']) await refused(db.as(p.owner, (r) => r.q(`select * from private.${t}`)), DENIED)
    await refused(db.as(p.owner, (r) => r.q('select * from auth.users')), DENIED)
  })
  it('never shows the invitation hash, even to the owner', async () => {
    await refused(db.as(p.owner, (r) => r.q('select code_hash from invitations')), DENIED)
    await refused(db.as(p.owner, (r) => r.q('select * from invitations')), DENIED)
    await refused(db.as(p.owner, (r) => r.q(`select id from invitations where code_hash = 'x'`)), DENIED)
    expect((await db.as(p.owner, (r) => r.q('select id, code_hint from invitations'))).length).toBeGreaterThan(0)
    expect(await db.as(p.ana, (r) => r.q('select id, code_hint from invitations'))).toEqual([])
  })
})

describe('what a plain member may read', () => {
  it('keeps blocks, preferences and how far others have read out of the API', async () => {
    for (const sql of ['select 1 from blocks', 'select 1 from conversation_prefs', 'select last_read_id from conversation_members', 'select * from conversation_members']) {
      await refused(db.as(p.owner, (r) => r.q(sql)), DENIED)
    }
  })
  it('is the directory and their own things', async () => {
    const seen = await db.as(p.ana, async (r) => {
      const out: string[] = []
      for (const t of tables.filter((t) => !['invitations', 'blocks', 'conversation_prefs'].includes(t))) if ((await r.q(`select 1 from public.${t}`)).length) out.push(t)
      return out
    })
    expect(seen).toEqual(['community_settings', 'profiles', 'roles', 'user_roles', 'user_settings'])
    expect(await db.as(p.ana, (r) => r.q('select user_id from user_settings'))).toEqual([{ user_id: p.ana }])
  })
})

describe('profile and settings', () => {
  const edit = (id: string, set: string, who = id) => db.as(id, (r) => r.q(`update profiles set ${set} where id = '${who}' returning id`))
  it('edits your own row only', async () => {
    expect(await edit(p.ana, `display_name = ' Ana ', bio = 'hi', aura = 'rose', onboarded_at = now()`)).toHaveLength(1)
    expect(await db.one('select display_name from profiles where id = $1', [p.ana])).toBe('Ana')
    expect(await edit(p.ana, `bio = 'hacked'`, p.ben)).toEqual([])
    expect(await db.as(p.ana, (r) => r.q(`update user_settings set theme = 'dark' returning user_id`))).toEqual([{ user_id: p.ana }])
    for (const col of [`username = 'root'`, `id = '${p.ben}'`, 'created_at = now()']) await refused(edit(p.ana, col), DENIED)
  })
  it('gates the special auras', async () => {
    for (const aura of ['prism', 'eclipse']) {
      await refused(edit(p.ana, `aura = '${aura}'`), 'vip_only')
      expect(await edit(p.vip, `aura = '${aura}'`)).toHaveLength(1)
    }
    await refused(edit(p.vip, `aura = 'gold'`), /check constraint/)
  })
  it('accepts an avatar only inside your own folder', async () => {
    for (const path of [`${p.ben}/a.webp`, `a.webp`, `${p.ana}/../${p.ben}/a.webp`, `${p.ana}/a.svg`, `${p.ana}/b/a.webp`, `x/${p.ana}/a.webp`, `https://evil/${p.ana}/a.webp`]) {
      await refused(edit(p.ana, `avatar_path = '${path}'`), /check constraint/)
    }
    expect(await edit(p.ana, `avatar_path = '${p.ana}/a-1.webp'`)).toHaveLength(1)
  })
  it('needs the profile.edit permission', async () => {
    const user = await db.roleId('user')
    await db.as(p.owner, (r) => r.rpc('set_role_permission', user, 'profile.edit', false))
    expect(await edit(p.ana, `bio = 'x'`)).toEqual([])
    await db.as(p.owner, (r) => r.rpc('set_role_permission', user, 'profile.edit', true))
  })
})
