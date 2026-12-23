import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { boot, type Db, refused, type RoleKey, ROLES } from './harness'

let db: Db
let p: Record<RoleKey | 'target' | 'second' | 'admin2', string>
let role: Record<RoleKey, string>
let ctx: Record<'report' | 'mute' | 'invitation' | 'custom', string>

const grant = (by: string, who: string, r: string, on = true) => db.as(by, (x) => x.rpc('set_member_role', who, r, on))
const permit = (by: string, r: string, key: string, on = true) => db.as(by, (x) => x.rpc('set_role_permission', r, key, on))
const newRole = (by: string, name: string, rank: number | null) => db.as(by, (x) => x.rpc('create_role', name, rank)) as Promise<string>
const rank = async (id: string) => (await db.as(id, (r) => r.rpc('my_access'))).rank

beforeAll(async () => {
  db = await boot()
  p = await db.cast('user', 'vip', 'moderator', 'admin', 'target', 'second', 'admin2')
  role = Object.fromEntries(await Promise.all(ROLES.map(async (k) => [k, await db.roleId(k)]))) as typeof role
  await grant(p.owner, p.admin2, role.admin)
  const dm = await db.as(p.target, (r) => r.rpc('start_direct', p.second))
  const m = await db.send(p.target, dm, 'reported words')
  await db.as(p.second, (r) => r.rpc('submit_report', 'spam', '', m.id))
  await db.as(p.owner, (r) => r.rpc('moderate_user', p.target, 'mute', 'x', 60))
  ctx = {
    report: (await db.one('select id from reports')) as string,
    mute: (await db.one('select id from moderation_actions')) as string,
    invitation: (await db.as(p.owner, (r) => r.rpc('create_invitation', '', 1))).id,
    custom: await newRole(p.owner, 'Helper', 10),
  }
})
beforeEach(() => db.calm())

describe('who may do what', () => {
  const staff: RoleKey[] = ['moderator', 'admin', 'owner'], admins: RoleKey[] = ['admin', 'owner'], owner: RoleKey[] = ['owner']
  const matrix: [name: string, allowed: RoleKey[], args: () => unknown[]][] = [
    ['admin_overview', staff, () => []],
    ['admin_members', staff, () => ['', 30, 0]],
    ['resolve_report', staff, () => [ctx.report, 'resolved', 'ok']],
    ['moderate_user', staff, () => [p.target, 'suspend', 'reason', 60]],
    ['lift_moderation', staff, () => [ctx.mute]],
    ['remove_reported_message', staff, () => [ctx.report, 'reason']],
    ['create_invitation', admins, () => ['note', 3]],
    ['revoke_invitation', admins, () => [ctx.invitation]],
    ['set_member_role', admins, () => [p.target, role.vip, true]],
    ['create_role', admins, () => ['New role', 5]],
    ['delete_role', admins, () => [ctx.custom]],
    ['set_role_permission', admins, () => [ctx.custom, 'chat.send', true]],
    ['update_community_settings', admins, () => [30, 20, 'hello', true]],
    ['set_announcement', admins, () => ['Hello everyone']],
    ['transfer_ownership', owner, () => [p.target]],
  ]
  const forEveryMember = ['add_group_members', 'create_group', 'delete_message', 'edit_message', 'leave_group', 'list_conversations', 'mark_read',
    'my_access', 'remove_group_member', 'send_message', 'set_group_role', 'start_direct', 'submit_report', 'update_group',
    'conversation_reads', 'pin_message', 'react', 'search_messages', 'set_block', 'set_conversation_prefs']
  // open to members whose role has casino.play
  const forPlayers = ['answer', 'blackjack', 'blackjack_act', 'blackjack_bet', 'blackjack_deal', 'buy', 'duel_close', 'duel_open', 'duel_take', 'enter', 'fountain',
    'gift', 'history', 'looks', 'mines_open', 'mines_start', 'mines_take', 'offer', 'plinko', 'proofs', 'reseed', 'rocket', 'rocket_bet', 'rocket_out', 'roulette', 'roulette_bet', 'set_limit', 'spin', 'take_break', 'things', 'wear', 'wheel'].map((n) => `casino_${n}`)

  for (const [name, allowed, args] of matrix) for (const who of ROLES) {
    const ok = allowed.includes(who)
    it(`${name}: ${who} ${ok ? 'may' : 'may not'}`, async () => {
      const attempt = db.dry(p[who], (r) => r.rpc(name, ...args()))
      if (ok) await attempt
      else await refused(attempt, 'forbidden')
    })
  }
  it('opening or closing registration is for the owner alone', async () => {
    await refused(db.dry(p.admin, (r) => r.rpc('update_community_settings', 30, 20, 'hello', false)), 'forbidden')
    await db.dry(p.owner, (r) => r.rpc('update_community_settings', 30, 20, 'hello', false))
  })
  it('covers every function members can call', async () => {
    const fns = await db.q(`select proname from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', oid, 'EXECUTE') order by 1`)
    expect(fns.map((f) => f.proname)).toEqual([...matrix.map((m) => m[0]), ...forEveryMember, ...forPlayers].sort())
  })
  it('every casino function asks for casino.play before anything else', async () => {
    const fns = await db.q(`select proname, prosrc from pg_proc where pronamespace = 'public'::regnamespace and proname like 'casino\\_%' order by 1`)
    expect(fns.map((f) => f.proname)).toEqual(forPlayers)
    expect(fns.filter((f) => !/private\.casino_me\(\)|private\.require\('casino\.play'\)/.test(f.prosrc)).map((f) => f.proname)).toEqual([])
  })
  it.each([
    ['reports', staff], ['moderation_actions', staff], ['invitation_redemptions', admins], ['permissions', admins],
    ['role_permissions', admins], ['audit_logs', admins], ['user_roles', [...ROLES]],
  ] as [string, RoleKey[]][])('reading %s', async (table, allowed) => {
    const can = []
    for (const who of ROLES) if ((await db.as(p[who], (r) => r.q(`select 1 from public.${table}`))).length) can.push(who)
    expect(can).toEqual(allowed)
  })
})

describe('escalation', () => {
  it('nobody grants or removes roles for themselves', async () => {
    for (const r of [role.owner, role.admin, role.vip, ctx.custom]) {
      await refused(grant(p.admin, p.admin, r), 'outranked')
      await refused(grant(p.owner, p.owner, r), 'outranked')
    }
    await refused(grant(p.owner, p.owner, role.owner, false), 'outranked')
  })
  it('an admin cannot make admins or owners, nor touch peers or the owner', async () => {
    await refused(grant(p.admin, p.target, role.admin), 'outranked')
    await refused(grant(p.admin, p.target, role.owner), 'outranked')
    for (const who of [p.owner, p.admin2]) {
      await refused(grant(p.admin, who, role.vip), 'outranked')
      await refused(grant(p.admin, who, role.admin, false), 'outranked')
      await refused(db.as(p.admin, (r) => r.rpc('moderate_user', who, 'suspend', 'coup')), 'outranked')
    }
    await refused(db.as(p.admin, (r) => r.rpc('transfer_ownership', p.admin)), 'forbidden')
  })
  it('the owner role cannot be handed out, only transferred; the base role stays', async () => {
    await refused(grant(p.owner, p.target, role.owner), 'outranked')
    await refused(grant(p.owner, p.target, role.user, false), 'outranked')
  })
  it('a role is only as strong as its creator', async () => {
    for (const n of [80, 81, 100, 0, -1, null]) await refused(newRole(p.admin, 'Sneaky', n), 'outranked')
    for (const n of [100, 101]) await refused(newRole(p.owner, 'Sneaky', n), 'outranked')
    await refused(newRole(p.admin, ' x ', 5), 'invalid')
  })
  it('an admin cannot edit or delete their own role, a peer rank, or the owner role', async () => {
    for (const r of [role.admin, role.owner]) {
      await refused(permit(p.admin, r, 'chat.send', false), 'outranked')
      await refused(db.as(p.admin, (x) => x.rpc('delete_role', r)), 'outranked')
    }
    await refused(permit(p.owner, role.owner, 'chat.send', false), 'outranked')
    await refused(db.as(p.owner, (r) => r.rpc('delete_role', role.admin)), 'system_role')
    await refused(db.as(p.admin, (r) => r.rpc('delete_role', role.user)), 'system_role')
  })
  it('an admin cannot put a permission they lack into a role, or hand out a role that has one', async () => {
    const r = await newRole(p.admin, 'Trojan', 5)
    await refused(permit(p.admin, r, 'owner.settings'), 'outranked')
    await refused(permit(p.admin, r, 'made.up'), 'outranked')
    await permit(p.owner, r, 'owner.settings')
    await refused(grant(p.admin, p.target, r), 'outranked')
    await refused(permit(p.admin, r, 'owner.settings', false), 'outranked')
    await grant(p.owner, p.target, r)
    // holding owner.settings is still not owning the place
    await refused(db.as(p.target, (x) => x.rpc('transfer_ownership', p.second)), 'forbidden')
    await grant(p.owner, p.target, r, false)
  })
  it('a custom role with roles.assign can only pass on what it holds, downwards', async () => {
    const lead = await newRole(p.owner, 'Lead', 50), weak = await newRole(p.owner, 'Weak', 5), strong = await newRole(p.owner, 'Strong', 5)
    const peer = await newRole(p.owner, 'Peer', 50)
    await permit(p.owner, lead, 'roles.assign')
    await permit(p.owner, lead, 'roles.manage')
    await permit(p.owner, strong, 'audit.read')
    await grant(p.owner, p.second, lead)
    await grant(p.second, p.target, weak)
    await grant(p.second, p.target, weak, false)
    await refused(grant(p.second, p.target, strong), 'outranked')
    await refused(grant(p.second, p.target, peer), 'outranked')
    await refused(grant(p.second, p.target, role.moderator), 'outranked') // lower rank, but powers the lead lacks
    await refused(grant(p.second, p.second, weak), 'outranked')
    // roles.manage on a role below Admin rank gives no control over roles
    await refused(newRole(p.second, 'Mine', 1), 'outranked')
    await refused(permit(p.second, weak, 'roles.assign'), 'outranked')
    await refused(db.as(p.second, (r) => r.rpc('delete_role', weak)), 'outranked')
    await grant(p.owner, p.second, lead, false)
  })
  it('losing a role takes effect at once', async () => {
    await grant(p.owner, p.target, role.moderator)
    await db.dry(p.target, (r) => r.rpc('admin_overview'))
    await grant(p.owner, p.target, role.moderator, false)
    await refused(db.as(p.target, (r) => r.rpc('admin_overview')), 'forbidden')
  })
  it('unknown roles and members are refused', async () => {
    await refused(grant(p.owner, p.target, crypto.randomUUID()), 'not_found')
    await refused(grant(p.owner, crypto.randomUUID(), role.vip), 'outranked')
    await refused(grant(p.owner, null as never, role.vip), 'outranked')
  })
})

describe('ownership', () => {
  it('the last owner cannot disappear, not even by deleting the account', async () => {
    await refused(db.q('delete from user_roles where role_id = $1', [role.owner]), 'last_owner')
    await refused(db.q('update user_roles set role_id = $1 where role_id = $2', [ctx.custom, role.owner]), 'last_owner')
    await refused(db.q('delete from auth.users where id = $1', [p.owner]), 'last_owner')
    expect(await rank(p.owner)).toBe(100)
  })
  it('cannot go to yourself, a stranger or a suspended member', async () => {
    const give = (to: string) => db.as(p.owner, (r) => r.rpc('transfer_ownership', to))
    await refused(give(p.owner), 'outranked')
    await refused(give(crypto.randomUUID()), 'outranked')
    await db.as(p.owner, (r) => r.rpc('moderate_user', p.second, 'suspend', 'x', 5))
    await refused(give(p.second), 'invalid')
  })
  it('moves in one step and leaves the old owner an admin', async () => {
    await db.as(p.owner, (r) => r.rpc('transfer_ownership', p.admin2))
    expect([await rank(p.owner), await rank(p.admin2)]).toEqual([80, 100])
    expect(await db.one('select count(*)::int from user_roles where role_id = $1', [role.owner])).toBe(1)
    await refused(db.as(p.owner, (r) => r.rpc('transfer_ownership', p.owner)), 'forbidden')
    await refused(db.q('select private.bootstrap_owner_invitation()'), 'Blob already has an owner')
  })
  it('leaves a trail', async () => {
    const actions = await db.as(p.admin, (r) => r.q('select distinct action from audit_logs'))
    expect(actions.map((a) => a.action)).toEqual(expect.arrayContaining(['ownership.transfer', 'role.grant', 'role.create', 'permission.grant', 'member.mute', 'invitation.redeem']))
    expect(JSON.stringify(await db.q('select * from audit_logs'))).not.toContain('reported words')
  })
})
