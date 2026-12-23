import { beforeEach, describe, expect, it, vi } from 'vitest'

// A pretend sound card: it only counts what is connected and how loud it is.
type Param = { value: number; calls: [string, number][] }
const param = (value = 1): Param & Record<string, unknown> => { const p = { value, calls: [] as [string, number][] } as Param & Record<string, unknown>; for (const f of ['setValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime']) p[f] = (v: number) => void p.calls.push([f, v]); p.cancelScheduledValues = () => {}; return p }
type Node = { gain: ReturnType<typeof param>; to: unknown; cut: boolean }
let gains: Node[] = [], waves = 0, clock = 0
class Card {
  currentTime = 0; sampleRate = 100; state = 'running'; destination = {}
  createGain() { const n: Node & Record<string, unknown> = { gain: param(), to: null, cut: false, connect(x: unknown) { n.to = x; return x }, disconnect() { n.cut = true } }; gains.push(n); return n }
  createDynamicsCompressor() { return { connect: (x: unknown) => x } }
  createBuffer() { return { getChannelData: () => new Float32Array(100) } }
  createOscillator() { waves++; return { frequency: param(), connect: (x: unknown) => x, start() {}, stop() {} } }
  createBufferSource() { waves++; return { connect: (x: unknown) => x, start() {}, stop() {} } }
  createBiquadFilter() { return { Q: param(), frequency: param(), connect: (x: unknown) => x } }
}
const load = async () => { vi.resetModules(); gains = []; waves = 0; return { ...(await import('../../src/components/casino/sound')), ...(await import('../../src/lib/volume')) } }
/** The voices of all lanes: gains that lead into a lane. The first gain is the volume, the next six are the lanes. */
const voices = () => gains.slice(7).filter((g) => gains.slice(1, 7).includes(g.to as Node))
const faded = (g: Node) => g.gain.calls.some(([f, v]) => f === 'setTargetAtTime' && v === 0)
const alive = () => voices().filter((g) => !faded(g) && !g.cut)

beforeEach(() => {
  const kept = new Map<string, string>(); clock = 1000
  vi.useFakeTimers(); vi.stubGlobal('AudioContext', Card); vi.stubGlobal('document', { hidden: false }); vi.spyOn(performance, 'now').mockImplementation(() => clock)
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
})

describe('the casino’s sounds', () => {
  it('never pile up: the interface has one voice, the games four', async () => {
    const { sound } = await load()
    for (let i = 0; i < 40; i++) { clock += 5; sound.hover(); sound.press(); sound.open(); sound.close() }
    expect(alive()).toHaveLength(1)
    for (let i = 0; i < 40; i++) { clock += 5; sound.tick(); sound.chip(); sound.card(); sound.stop(); sound.peg(i % 12); sound.crystal(i) }
    expect(alive().length).toBeLessThanOrEqual(4)
  })
  it('do not repeat faster than an ear can follow', async () => {
    const { sound } = await load()
    for (let i = 0; i < 10; i++) { clock += 5; sound.hover() }
    expect(voices()).toHaveLength(1)
  })
  it('let a great win finish, and make the rest step back', async () => {
    const { sound } = await load()
    sound.win(50); clock += 100; sound.success(); sound.lose(); sound.no()
    expect(voices()).toHaveLength(1)
    sound.nova(1, true)
    const lanes = gains.slice(1, 7); expect(lanes.filter((l) => l.gain.calls.some(([, v]) => v === 0.3))).toHaveLength(4)
    clock += 2000; sound.nova(1, false); expect(alive()).toHaveLength(2) // the greater one goes on, with the win under it
  })
  it('follow the volume, and make nothing at all when it is off', async () => {
    const { sound, setVolume, setSound, loudness } = await load()
    sound.press(); const all = gains[0]!; expect(all.gain.value).toBeCloseTo(loudness() * 0.8)
    setVolume(0.3); expect(all.gain.calls.at(-1)![1]).toBeCloseTo(0.3 ** 1.7 * 0.8)
    setVolume(0); const n = waves; clock += 1000; sound.press(); sound.win(10); expect(waves).toBe(n)
    setVolume(1); setSound(false); clock += 1000; sound.press(); sound.gift(); expect(waves).toBe(n)
    setSound(true); clock += 1000; sound.press(); expect(waves).toBeGreaterThan(n)
  })
  it('goes quiet at once when switched off', async () => {
    const { sound, setSound } = await load()
    sound.rise(); sound.tick(); setSound(false); expect(alive()).toHaveLength(0)
  })
})
