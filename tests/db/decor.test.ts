import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { boot, type Db } from './harness'
import { BUDDIES, EFFECTS, LETTERS, RINGS, TINTS, goodLink, sameDecor, tidy } from '../../src/lib/decor'
import { FIGURES, figureOf } from '../../src/lib/figures'
import { PLACES, SKIES } from '../../src/components/world/places'

let db: Db
let p: Record<'owner' | 'ana' | 'ben', string>
beforeAll(async () => {
  db = await boot()
  p = await db.cast('ana', 'ben')
})
beforeEach(() => db.calm())

const save = (who: string, id: string, decor: unknown) =>
  db.as(who, (r) => r.q('update public.profiles set decor = $2 where id = $1 returning decor', [id, JSON.stringify(decor)]))

describe('profile decor', () => {
  const full = {
    status: 'Up too late', pronouns: 'they/them', place: 'By the lake', link: 'https://example.com/me?x=1', scene: 'tree', sky: 'meteors',
    ring: 'orbit', letters: 'carved', effect: 'petals', buddy: 'dragon', tint: 'gold', figure: 'hex',
  }
  it('starts empty and keeps everything a member picks', async () => {
    expect(await db.one('select decor from public.profiles where id = $1', [p.ana])).toEqual({})
    expect(await save(p.ana, p.ana, full)).toEqual([{ decor: full }])
    expect((await db.as(p.ben, (r) => r.q('select decor from public.profiles where id = $1', [p.ana])))[0]!.decor).toEqual(full)
    expect(await save(p.ana, p.ana, {})).toEqual([{ decor: {} }])
  })
  it('knows every choice the app offers', async () => {
    const offered = { ring: RINGS, letters: LETTERS, effect: EFFECTS, buddy: BUDDIES, tint: TINTS, scene: PLACES, sky: SKIES, figure: FIGURES }
    for (const [key, all] of Object.entries(offered)) for (const choice of Object.keys(all))
      expect(await db.one('select private.valid_decor($1)', [JSON.stringify({ [key]: choice })]), `${key}: ${choice}`).toBe(true)
  })
  it('agrees with the app about links', async () => {
    for (const link of ['https://example.com', 'https://example.com/me?x=1#a', 'https://example', 'http://example.com', 'https://bank.com@evil.com', 'https://a.b/c d', 'https://example.com?x=1', 'example.com'])
      expect(await db.one('select private.valid_decor($1)', [JSON.stringify({ link })]), link).toBe(goodLink(link))
  })
  it('gives everyone a figure, and always the same one', () => {
    const ids = Array.from({ length: 300 }, (_, i) => `${i}f3b-${i * 7919}`), got = ids.map((id) => figureOf({ id }))
    expect(new Set(got).size).toBe(Object.keys(FIGURES).length)
    expect(got.every((f) => f in FIGURES)).toBe(true)
    expect(ids.map((id) => figureOf({ id }))).toEqual(got)
    expect(figureOf({ id: ids[0]!, decor: { figure: 'rook' } })).toBe('rook')
    expect(figureOf({ id: ids[0]!, decor: { figure: 'nobody' } })).toBe(got[0])
  })
  it('is tidied before it is saved', () => {
    expect(tidy({ status: '  hi ', pronouns: ' ', link: 'example.com', ring: undefined })).toEqual({ status: 'hi', link: 'https://example.com' })
    expect(sameDecor({ status: '' }, {})).toBe(true)
    expect(sameDecor({ ring: 'halo' }, { ring: 'ice' })).toBe(false)
  })
  it("never touches someone else's", async () => {
    expect(await save(p.ben, p.ana, full)).toEqual([])
  })
  it.each([
    ['an unknown key', { script: 'x' }], ['an unknown look', { ring: 'spikes' }], ['a long status', { status: 'x'.repeat(61) }],
    ['something that is not text', { status: { a: 1 } }], ['null', { status: null }], ['a list', ['status']], ['plain text', 'status'],
    ['a script link', { link: 'javascript:alert(1)' }], ['an insecure link', { link: 'http://example.com' }], ['a link with a sign-in', { link: 'https://bank.com@evil.com' }],
    ['a link with spaces', { link: 'https://example.com/a b' }], ['a VIP colour', { tint: 'prism' }], ['a figure nobody made', { figure: 'blob' }],
  ])('refuses %s', async (_, decor) => {
    await expect(save(p.ana, p.ana, decor)).rejects.toThrow(/profiles_decor_check/)
  })
})
