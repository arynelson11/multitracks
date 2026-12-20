// @vitest-environment jsdom
// As contas pesadas da Separação pelo Worker: os mesmos números da função chamada direto, com as
// amostras copiadas (o áudio que toca nunca viaja). Sem Worker (aqui), a conta roda na própria thread.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeAudioBuffer } from '../../test/fakeAudio'
import { tempoCase } from '../../test/tempoCases'
import { handleSeparationRequest, type SeparationRequest, type SeparationResponse } from '../../workers/separationWorker'
import { copySamples, createAnalyst } from './analysis'
import { measureGrid } from './separatorClick'
import { detectVoiceCues } from './voiceGuide'

// O Worker de mentira: guarda os pedidos, e o teste responde. `ligado` falso é o navegador sem ele.
const fake = vi.hoisted(() => {
  class FakeWorker {
    static all: FakeWorker[] = []
    readonly asked: SeparationRequest[] = []
    onmessage: ((e: { data: SeparationResponse }) => void) | null = null
    onerror: (() => void) | null = null
    terminated = false
    constructor() { FakeWorker.all.push(this) }
    postMessage(r: SeparationRequest) { this.asked.push(r) }
    terminate() { this.terminated = true }
    answer(r: SeparationResponse) { this.onmessage?.({ data: r }) }
  }
  return { FakeWorker }
})
vi.mock('../../workers/separationWorker?worker&inline', () => ({ default: fake.FakeWorker }))

function bufferOf(channels: readonly Float32Array[], sampleRate: number): AudioBuffer {
  const b = new FakeAudioBuffer(channels.length, channels[0].length, sampleRate)
  channels.forEach((c, i) => b.copyToChannel(c, i))
  return b as unknown as AudioBuffer
}

describe('createAnalyst', () => {
  it('mede a mesma grade que a conta direta, com e sem o BPM de perto', async () => {
    const song = tempoCase('b').song({ duration: 30 })
    const drums = bufferOf(song.tracks.drums, song.sr)
    const a = createAnalyst({ mono: false })
    for (const nearBpm of [undefined, 120]) {
      expect(await a.grid(drums, { nearBpm, beatsPerBar: 4 })).toEqual(measureGrid(song.tracks.drums, song.sr, { nearBpm, beatsPerBar: 4 }))
    }
    a.dispose()
  }, 30_000)

  it('acha as mesmas seções', async () => {
    const sr = 1000
    const d = new Float32Array(120 * sr)
    for (let i = 0; i < d.length; i++) d[i] = (Math.floor(i / (30 * sr)) % 2 ? 0.8 : 0.1) * Math.sin(i)
    const b = bufferOf([d], sr)
    const strip = (cues: { time: number; label: string }[]) => cues.map((c) => [c.time, c.label])
    expect(strip(await createAnalyst({ mono: false }).cues(b, '72'))).toEqual(strip(detectVoiceCues(b, '72')))
  })

  it('erro da conta vira erro de quem pediu', async () => {
    const quebrado = { numberOfChannels: 1, length: 4, sampleRate: Number.NaN, getChannelData: () => new Float32Array(4) } as unknown as AudioBuffer
    expect(handleSeparationRequest({ id: 1, kind: 'x' } as never)).toMatchObject({ id: 1, kind: 'erro' })
    await expect(createAnalyst({ mono: false }).cues(quebrado, '72').then((c) => { if (c.length < 2) throw new Error('vazio') })).rejects.toThrow()
  })
})

describe('com o Worker', () => {
  const { FakeWorker } = fake
  const GRID = { bpm: 98, firstBeat: 0.1, downbeat: 0, confidence: 0.9 }
  const ask = { nearBpm: 98, beatsPerBar: 4 }
  const song = bufferOf([Float32Array.from([1, 0, 0.5])], 1000)
  const tick = () => new Promise((r) => setTimeout(r, 5))
  const alive = () => FakeWorker.all.filter((w) => !w.terminated)
  beforeEach(() => { FakeWorker.all.length = 0; vi.stubGlobal('Worker', FakeWorker) })
  afterEach(() => { vi.unstubAllGlobals() })

  it('um Worker só, criado no primeiro pedido; cada resposta vai pra quem pediu, em qualquer ordem', async () => {
    const a = createAnalyst({ mono: false })
    expect(FakeWorker.all).toHaveLength(0)
    const grid = a.grid(song, ask)
    const cues = a.cues(song, '98')
    await tick()
    expect(FakeWorker.all).toHaveLength(1)
    const [w] = FakeWorker.all
    expect(w.asked).toMatchObject([{ kind: 'grade', sampleRate: 1000, nearBpm: 98, beatsPerBar: 4 }, { kind: 'secoes', bpm: '98' }])
    w.answer({ id: w.asked[1].id, kind: 'secoes', cues: [] })
    w.answer({ id: w.asked[0].id, kind: 'grade', grid: GRID })
    expect(await cues).toEqual([])
    expect(await grid).toEqual(GRID)
  })

  it('fechar encerra o Worker e solta quem esperava; abrir de novo (StrictMode) funciona com outro', async () => {
    const a = createAnalyst({ mono: false })
    const waiting = a.grid(song, ask)
    const failed = expect(waiting).rejects.toThrow()
    await tick()
    a.dispose()
    await failed
    expect(alive()).toHaveLength(0)
    const again = a.grid(song, ask)
    await tick()
    const [w] = alive()
    w.answer({ id: w.asked[0].id, kind: 'grade', grid: GRID })
    expect(await again).toEqual(GRID)
    a.dispose()
    expect(alive()).toHaveLength(0)
  })

  it('fechar enquanto o áudio ainda está sendo copiado não deixa um Worker pra trás', async () => {
    const a = createAnalyst({ mono: false })
    const failed = expect(a.grid(song, ask)).rejects.toThrow()
    a.dispose()
    await failed
    await tick()
    expect(alive()).toHaveLength(0)
  })

  it('o Worker que quebra solta quem esperava, e o próximo pedido usa outro', async () => {
    const a = createAnalyst({ mono: false })
    const failed = expect(a.grid(song, ask)).rejects.toThrow()
    await tick()
    FakeWorker.all[0].onerror!()
    await failed
    void a.cues(song, '98').catch(() => {})
    await tick()
    expect(alive()).toEqual([FakeWorker.all[1]])
    a.dispose()
  })
})

describe('copySamples', () => {
  const b = bufferOf([Float32Array.from([1, 0, 0.5]), Float32Array.from([0, 1, 0.5])], 1000)
  it('copia cada lado, ou a média deles no aparelho com pouca memória, cedendo a vez', async () => {
    const pausa = vi.fn(() => Promise.resolve())
    const two = await copySamples(b, false, pausa)
    expect(two.map((d) => [...d])).toEqual([[1, 0, 0.5], [0, 1, 0.5]])
    expect(two[0]).not.toBe(b.getChannelData(0))
    expect([...(await copySamples(b, true, pausa))[0]]).toEqual([0.5, 0.5, 0.5])
    expect(pausa).toHaveBeenCalled()
  })
})
