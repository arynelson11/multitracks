// @vitest-environment jsdom
// As contas pesadas da Separação pelo Worker: os mesmos números da função chamada direto, com as
// amostras copiadas (o áudio que toca nunca viaja). Sem Worker (aqui), a conta roda na própria thread.
import { describe, expect, it, vi } from 'vitest'
import { FakeAudioBuffer } from '../../test/fakeAudio'
import { tempoCase } from '../../test/tempoCases'
import { handleSeparationRequest } from '../../workers/separationWorker'
import { copySamples, createAnalyst } from './analysis'
import { measureGrid } from './separatorClick'
import { detectVoiceCues } from './voiceGuide'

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
