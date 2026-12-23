import { describe, expect, it } from 'vitest'
import { draw } from '../../src/lib/casino/fair'
import { canSplit, handValue, linePays, LINES, symbolAt, WHEEL, winningLines } from '../../src/lib/casino/rules'

// This is the browser's copy of the database's arithmetic; tests/db/casino-games.test.ts proves the two agree.
// Seeds are fixed, so the statistics below never flicker. The bounds are the 99.99 % points of chi-square.
const seed = (n: number) => n.toString(16).padStart(64, '0')

describe('chance', () => {
  it.each([[2, 15.1], [6, 25.7], [24, 57.4], [37, 77.4], [312, 414]])('favours none of %i results in 200,000 draws', async (n, bound) => {
    const seen = new Array<number>(n).fill(0)
    for (let s = 1; s <= 20; s++) for (const v of await draw(seed(s), `test:${n}`, Array<number>(10_000).fill(n))) seen[v]!++
    const each = 200_000 / n
    expect(seen.reduce((x, c) => x + (c - each) ** 2 / each, 0)).toBeLessThan(bound)
  })
  it('has no memory: one result says nothing about the next', async () => {
    const seen = new Array<number>(144).fill(0)
    for (let i = 0; i < 28_800; i++) { const [a, b] = await draw(seed(7), `n${i}`, [12, 12]); seen[a! * 12 + b!]!++ }
    expect(seen.reduce((x, c) => x + (c - 200) ** 2 / 200, 0)).toBeLessThan(215)
  })
  it('throws away what would favour small numbers', async () => {
    // with 3 × 2^30 possible results a plain remainder would give the first third of them twice as often
    const n = 3 * 2 ** 30 / 1, low = (await draw(seed(3), 'x', Array<number>(20_000).fill(n))).filter((v) => v < 2 ** 30).length
    expect(Math.abs(low - 20_000 / 3)).toBeLessThan(4 * Math.sqrt(20_000 * 2 / 9))
  })
  it('treats both sides of a duel alike', async () => {
    let lead = 0
    for (let i = 0; i < 20_000; i++) { const [a, b, c, d] = await draw(seed(9), `duel:${i}`, [6, 6, 6, 6]); lead += Math.sign(a! + b! - c! - d!) }
    expect(Math.abs(lead)).toBeLessThan(4 * Math.sqrt(20_000))
  })
})

describe('rules', () => {
  it('returns 98.05 % at the slots over every position of the reels', () => {
    let won = 0
    for (let a = 0; a < 24; a++) for (let b = 0; b < 24; b++) for (let c = 0; c < 24; c++) for (const l of LINES) won += linePays(symbolAt(0, a + l[0]), symbolAt(1, b + l[1]), symbolAt(2, c + l[2]))
    expect((won / 5 / 13824) * 100).toBeCloseTo(98.05, 1)
  })
  it('lights the lines that won', () => {
    expect(winningLines([23, 23, 23])[0]).toEqual({ line: 0, pays: 250 })
    expect(linePays(0, 0, 3)).toBe(25)
    expect(linePays(6, 6, 1)).toBe(2)
    expect(linePays(6, 1, 6)).toBe(0)
  })
  it('has every number once on the wheel', () => expect(new Set(WHEEL).size).toBe(37))
  it('counts aces as eleven while it can', () => {
    expect(handValue([0, 5])).toEqual({ value: 17, soft: true })
    expect(handValue([0, 5, 9])).toEqual({ value: 17, soft: false })
    expect(canSplit([9, 12])).toBe(true)
    expect(canSplit([8, 9])).toBe(false)
  })
})
