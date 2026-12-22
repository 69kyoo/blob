import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PGlite, type Transaction } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { expect, inject } from 'vitest'

const here = import.meta.dirname
const migrations = join(here, '../../supabase/migrations')

/** A fresh Postgres with the hosted Supabase stub and every migration applied. */
export async function build() {
  const pg = await PGlite.create({ extensions: { pgcrypto } })
  await pg.exec(await readFile(join(here, 'hosted.sql'), 'utf8'))
  for (const file of (await readdir(migrations)).filter((f) => f.endsWith('.sql')).sort()) {
    try {
      await pg.exec(`set role project_owner;\n${await readFile(join(migrations, file), 'utf8')}`)
    } catch (cause) {
      throw new Error(`migration ${file} failed: ${(cause as Error).message}`, { cause })
    }
    await pg.exec('reset role')
  }
  return pg
}

/** A private copy of the migrated database for one test file. */
export async function boot() {
  const image = new Blob([await readFile(inject('dbImage'))])
  return new Db(await PGlite.create({ extensions: { pgcrypto }, loadDataDir: image }))
}

type Row = Record<string, any>
export type Runner = {
  q: (sql: string, params?: unknown[]) => Promise<Row[]>
  /** Calls a public function: every column of every row it returns. */
  rows: (fn: string, ...args: unknown[]) => Promise<Row[]>
  /** Calls a public function: the single value it returns. */
  rpc: (fn: string, ...args: unknown[]) => Promise<any>
}

function runner(tx: Pick<Transaction, 'query'>): Runner {
  const q: Runner['q'] = async (sql, params) => (await tx.query<Row>(sql, params)).rows
  const rows: Runner['rows'] = (fn, ...args) =>
    q(`select * from public.${fn}(${args.map((_, i) => `$${i + 1}`).join(',')})`, args)
  const rpc: Runner['rpc'] = async (fn, ...args) => Object.values((await rows(fn, ...args))[0] ?? {})[0]
  return { q, rows, rpc }
}

export const ROLES = ['user', 'vip', 'moderator', 'admin', 'owner'] as const
export type RoleKey = (typeof ROLES)[number]

export class Db {
  private n = 0
  /** Superuser access, for arranging and inspecting. */
  readonly q: Runner['q']
  constructor(readonly pg: PGlite) {
    this.q = runner(pg).q
  }

  async one(sql: string, params?: unknown[]) {
    return Object.values((await this.q(sql, params))[0] ?? {})[0]
  }

  private async session<T>(role: string, sub: string | null, fn: (r: Runner) => Promise<T>, keep: boolean): Promise<T> {
    return (await this.pg.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [sub ? JSON.stringify({ sub, role }) : ''])
      await tx.exec(`set local role ${role}`)
      const out = await fn(runner(tx))
      if (!keep) {
        await tx.exec('set constraints all immediate') // deferred checks would otherwise never run
        await tx.rollback()
      }
      return out
    })) as T
  }

  /** Runs as a signed-in member, exactly like a PostgREST request. Commits. */
  as<T>(id: string, fn: (r: Runner) => Promise<T>) {
    return this.session('authenticated', id, fn, true)
  }
  /** Same, but leaves nothing behind. */
  dry<T>(id: string, fn: (r: Runner) => Promise<T>) {
    return this.session('authenticated', id, fn, false)
  }
  asAnon<T>(fn: (r: Runner) => Promise<T>) {
    return this.session('anon', null, fn, true)
  }
  asService<T>(fn: (r: Runner) => Promise<T>) {
    return this.session('service_role', null, fn, true)
  }

  begin(username: string, code: string, ip = `10.0.0.${++this.n}`) {
    return this.asService((r) => r.rpc('auth_begin_registration', username, code, ip))
  }
  /** What Supabase Auth does when an account is created. */
  createAuthUser(email: string | null): Promise<string> {
    return this.session(
      'supabase_auth_admin', null,
      async (r) => (await r.q('insert into auth.users (email) values ($1) returning id', [email]))[0].id,
      true,
    )
  }
  /** The whole gateway flow: ticket, then account. */
  async register(username: string, code: string) {
    const ticket = await this.begin(username, code)
    if (ticket.status !== 'ok') throw new Error(ticket.status)
    return this.createAuthUser(ticket.email)
  }

  async bootstrapOwner(username = 'owner') {
    return this.register(username, (await this.one('select private.bootstrap_owner_invitation()')) as string)
  }

  async roleId(key: string) {
    return (await this.one('select id from public.roles where key = $1', [key])) as string
  }

  /** An owner plus members with the given names; a name that is a built-in role also gets that role. */
  async cast<const N extends string>(...names: N[]) {
    const owner = await this.bootstrapOwner()
    const { code } = await this.as(owner, (r) => r.rpc('create_invitation', 'cast', 500))
    const out: Record<string, string> = { owner }
    for (const name of names) {
      const id = (out[name] = await this.register(name, code))
      if ((ROLES as readonly string[]).includes(name) && name !== 'user') {
        const role = await this.roleId(name)
        await this.as(owner, (r) => r.rpc('set_member_role', id, role, true))
      }
    }
    return { ...out, code } as Record<N | 'owner' | 'code', string>
  }

  /** Forget counters so one test's traffic does not throttle the next. */
  calm() {
    return this.q('delete from private.rate_limits')
  }

  async send(from: string, conversation: string, body: string, replyTo: number | null = null, nonce = crypto.randomUUID()) {
    return (await this.as(from, (r) => r.rows('send_message', conversation, body, nonce, replyTo)))[0]
  }
}

/** The operation fails with exactly this Blob error code (or matches this pattern). */
export async function refused(p: Promise<unknown>, why: string | RegExp) {
  const error = await p.then(
    (v) => { throw new Error(`expected a refusal (${why}) but it succeeded: ${JSON.stringify(v)}`) },
    (e: Error) => e,
  )
  if (typeof why === 'string') expect(error.message).toBe(why)
  else expect(error.message).toMatch(why)
}
export const DENIED = /permission denied/
export const RLS = /row-level security/
