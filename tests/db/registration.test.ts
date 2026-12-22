import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { boot, type Db, refused } from './harness'

let db: Db
let owner: string
beforeAll(async () => { db = await boot() })
beforeEach(() => db.calm())

const invite = (uses = 1, expires: string | null = null) =>
  db.as(owner, (r) => r.rpc('create_invitation', 'test', uses, expires)) as Promise<{ id: string; code: string }>

describe('founding owner', () => {
  it('can be bootstrapped again until used, and only the newest code works', async () => {
    const first = (await db.one('select private.bootstrap_owner_invitation()')) as string
    const second = (await db.one('select private.bootstrap_owner_invitation()')) as string
    expect((await db.begin('early', first)).status).toBe('invalid_invitation')
    owner = await db.register('owner', second)
    const access = await db.as(owner, (r) => r.rpc('my_access'))
    expect(access).toMatchObject({ active: true, rank: 100, restrictions: [] })
    expect(access.permissions).toHaveLength(14)
  })
  it('works once only', async () => {
    await refused(db.q('select private.bootstrap_owner_invitation()'), 'Blob already has an owner')
  })
})

describe('accounts need a ticket', () => {
  it('rejects inserts into auth.users without one', async () => {
    await refused(db.createAuthUser('someone@example.com'), 'blob_invitation_required')
    await refused(db.createAuthUser(null), 'blob_invitation_required') // anonymous sign-in
  })
  it('creates profile, settings, base role and redemption, and the ticket works once', async () => {
    const { id, code } = await invite(5)
    const { email } = await db.begin('nora', code)
    expect(email).toMatch(/^[0-9a-f-]{36}@members\.blob\.invalid$/)
    const nora = await db.createAuthUser(email)
    expect(await db.as(nora, (r) => r.rpc('my_access'))).toMatchObject({ rank: 0, active: true })
    expect(await db.one('select count(*)::int from user_settings where user_id = $1', [nora])).toBe(1)
    expect(await db.one('select invitation_id from invitation_redemptions where user_id = $1', [nora])).toBe(id)
    expect(await db.one('select use_count from invitations where id = $1', [id])).toBe(1)
    await refused(db.createAuthUser(email), /blob_invitation_required/)
  })
  it('refuses a ticket older than ten minutes', async () => {
    const { code } = await invite()
    const { email } = await db.begin('late', code)
    await db.q(`update private.registration_tickets set created_at = now() - interval '11 minutes' where email = $1`, [email])
    await refused(db.createAuthUser(email), 'blob_invitation_required')
  })
  it('keeps the auth identity fixed', async () => {
    for (const change of [`email = 'x@example.com'`, `email_change = 'x@example.com'`, `phone_change = '123'`]) {
      await refused(db.q(`update auth.users set ${change} where id = $1`, [owner]), 'blob_identity_is_fixed')
    }
    await db.q('update auth.users set last_sign_in_at = now() where id = $1', [owner])
  })
})

describe('invitations', () => {
  it.each(['', 'nope', 'AAAA-BBBB-CCCC-DDDD', null])('rejects unknown code %j', async (code) => {
    expect((await db.begin('ghost', code as string)).status).toBe('invalid_invitation')
  })
  it('accepts sloppy typing of a real code', async () => {
    const { code } = await invite()
    expect((await db.begin('sloppy', ` ${code.toLowerCase().replaceAll('-', ' ')} `)).status).toBe('ok')
  })
  it('rejects expired, revoked and exhausted', async () => {
    const a = await invite(), b = await invite(), c = await invite()
    await db.q(`update invitations set expires_at = now() - interval '1 second' where id = $1`, [a.id])
    await db.as(owner, (r) => r.rpc('revoke_invitation', b.id))
    await db.register('onlyone', c.code)
    for (const { code } of [a, b, c]) expect((await db.begin('ghost', code)).status).toBe('invalid_invitation')
  })
  it('is checked again at account creation', async () => {
    const a = await invite(), b = await invite()
    const ta = await db.begin('ghost', a.code), tb = await db.begin('ghost', b.code)
    await db.as(owner, (r) => r.rpc('revoke_invitation', a.id))
    await db.q(`update invitations set expires_at = now() - interval '1 second' where id = $1`, [b.id])
    await refused(db.createAuthUser(ta.email), 'blob_invitation_spent')
    await refused(db.createAuthUser(tb.email), 'blob_invitation_spent')
  })
  it('one use and two tickets give one account; the second is rolled back whole', async () => {
    const { id, code } = await invite(1)
    const one = await db.begin('twin_a', code), two = await db.begin('twin_b', code)
    expect([one.status, two.status]).toEqual(['ok', 'ok'])
    await db.createAuthUser(one.email)
    await refused(db.createAuthUser(two.email), 'blob_invitation_spent')
    expect(await db.one('select count(*)::int from auth.users where email = any($1)', [[one.email, two.email]])).toBe(1)
    expect(await db.one(`select count(*)::int from profiles where username like 'twin%'`)).toBe(1)
    expect(await db.one('select use_count from invitations where id = $1', [id])).toBe(1)
  })
  it('two tickets for one name give one account and do not burn a use', async () => {
    const { id, code } = await invite(5)
    const one = await db.begin('samename', code), two = await db.begin('samename', code)
    await db.createAuthUser(one.email)
    await refused(db.createAuthUser(two.email), /unique/)
    expect(await db.one('select use_count from invitations where id = $1', [id])).toBe(1)
    expect((await db.begin('samename', code)).status).toBe('username_taken')
  })
  it('does not reveal usernames without a valid code', async () => {
    expect((await db.begin('owner', 'wrong')).status).toBe('invalid_invitation')
  })
  it.each(['ab', 'Upper', 'has space', 'x'.repeat(21), 'dot.dot', 'new\nline'])('rejects username %j', async (name) => {
    const { code } = await invite()
    expect((await db.begin(name, code)).status).toBe('invalid_username')
  })
  it('validates creation', async () => {
    for (const args of [['n', 0], ['n', 501], ['n', null], ['x'.repeat(121), 1], ['n', 1, '2020-01-01']]) {
      await refused(db.as(owner, (r) => r.rpc('create_invitation', ...args)), 'invalid')
    }
  })
  it('is closed when registration is closed', async () => {
    const { code } = await invite()
    await db.as(owner, (r) => r.rpc('update_community_settings', 40, 50, 'hi', false))
    expect((await db.begin('ghost', code)).status).toBe('closed')
    await db.as(owner, (r) => r.rpc('update_community_settings', 40, 50, 'hi', true))
  })
  it('limits guesses per address', async () => {
    for (let i = 0; i < 15; i++) expect((await db.begin('ghost', 'bad', 'same')).status).toBe('invalid_invitation')
    const res = await db.begin('ghost', 'bad', 'same')
    expect(res.status).toBe('rate_limited')
    expect(res.retry_after).toBeGreaterThan(0)
    expect((await db.begin('ghost', 'bad', 'other')).status).toBe('invalid_invitation')
  })
})

describe('login limiter', () => {
  const login = (name: string, ip: string) => db.asService((r) => r.rpc('auth_begin_login', name, ip))
  it('resolves the account, and answers alike for unknown names', async () => {
    expect((await login('owner', 'a')).email).toMatch(/@members\.blob\.invalid$/)
    expect((await login('OWNER', 'a')).email).toMatch(/@members\.blob\.invalid$/)
    expect(await login('nobody_here', 'a')).toEqual({ status: 'ok', email: null })
  })
  it('allows six tries per person and address, whatever the letter case', async () => {
    for (const name of ['owner', 'Owner', 'oWner', 'owNer', 'ownEr', 'owneR']) expect((await login(name, 'p')).status).toBe('ok')
    expect(await login('OWNER', 'p')).toMatchObject({ status: 'rate_limited' })
    expect((await login('owner', 'q')).status).toBe('ok')
  })
  it('a success clears the pair counter; the window also expires', async () => {
    for (let i = 0; i < 7; i++) await login('owner', 'p')
    expect((await login('owner', 'p')).status).toBe('rate_limited')
    expect(await db.asService((r) => r.rpc('auth_finish_login', owner, 'Owner', 'p'))).toEqual({ suspended: false })
    expect((await login('owner', 'p')).status).toBe('ok')
    for (let i = 0; i < 7; i++) await login('owner', 'p')
    await db.q(`update private.rate_limits set window_start = window_start - interval '1 hour'`)
    expect((await login('owner', 'p')).status).toBe('ok')
  })
  it('limits one address across many names, and one account across many addresses', async () => {
    for (let i = 0; i < 40; i++) await login(`name${i}`, 'spray')
    expect((await login('fresh', 'spray')).status).toBe('rate_limited')
    for (let i = 0; i < 60; i++) await login('victim', `ip${i}`)
    expect((await login('victim', 'another')).status).toBe('rate_limited')
  })
})

describe('gateway secret', () => {
  it('compares a hash and fails closed', async () => {
    const ok = (s: string | null) => db.asService((r) => r.rpc('auth_gateway_ok', s))
    expect(await ok('anything')).toBe(false)
    await db.q(`insert into private.gateway_secret (secret_hash) values (sha256(convert_to('s3cret', 'UTF8')))`)
    expect([await ok('s3cret'), await ok('S3cret'), await ok(''), await ok(null)]).toEqual([true, false, false, false])
  })
})
