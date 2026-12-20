// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { audioBlobToWavBlob } from './audioExport'

afterEach(() => vi.unstubAllGlobals())

describe('audioBlobToWavBlob', () => {
  it('decodifica a 44,1 kHz e devolve um WAV de 16 bits com todas as amostras', async () => {
    const rates: number[] = []
    const left = new Float32Array([0, 0.5, -0.5, 1])
    vi.stubGlobal('OfflineAudioContext', class {
      constructor(_ch: number, _len: number, rate: number) { rates.push(rate) }
      decodeAudioData = async () => ({ numberOfChannels: 2, length: 4, sampleRate: 44100, getChannelData: () => left })
    })

    const out = await audioBlobToWavBlob(new Blob(['ID3']))
    const view = new DataView(await out.arrayBuffer())
    const text = (at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)))

    expect(rates).toEqual([44100])
    expect([text(0), text(8), out.type]).toEqual(['RIFF', 'WAVE', 'audio/wav'])
    expect([view.getUint16(22, true), view.getUint32(24, true), view.getUint16(34, true)]).toEqual([2, 44100, 16])
    expect(view.byteLength).toBe(44 + 4 * 2 * 2)
    expect(view.getInt16(44 + 3 * 4, true)).toBe(32767)
  })
})
