// Baixar e decodificar as faixas da separação (plano de 2026-12-20, passo 3): uma por vez, numa taxa
// que cabe na memória do aparelho, e uma faixa que falha não segura as outras.
import { describe, expect, it, vi } from 'vitest'
import { asAudioContext, FakeAudioBuffer, FakeAudioContext } from '../../test/fakeAudio'
import { decodeRate, TrackLoader, type LoaderTrack, type TrackStatus } from './trackLoader'

const track = (id: string, over: Partial<LoaderTrack> = {}): LoaderTrack => ({ id, key: `k-${id}`, url: `https://r2/${id}.mp3`, ...over })
const flush = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)) }

function setup(over: { memory?: 'ipad' | 'celular' | null; seconds?: number; fetchImpl?: typeof fetch; decode?: (d: ArrayBuffer) => FakeAudioBuffer | Promise<FakeAudioBuffer> } = {}) {
  const seconds = over.seconds ?? 2
  const ctx = new FakeAudioContext({ sampleRate: 48000, decode: over.decode ?? (() => new FakeAudioBuffer(2, Math.round(seconds * 48000), 48000)) })
  const rates: number[] = []
  const status: [string, TrackStatus][] = []
  const ready: [string, string, number][] = []
  const progress: number[] = []
  const loader = new TrackLoader({
    context: () => asAudioContext(ctx),
    decoderFor: (rate) => { rates.push(rate); return asAudioContext(new FakeAudioContext({ sampleRate: rate, decode: () => new FakeAudioBuffer(2, Math.round(seconds * rate), rate) })) },
    fetchImpl: over.fetchImpl ?? (vi.fn(async () => new Response(new Uint8Array(8))) as unknown as typeof fetch),
    memory: over.memory ?? null,
    onStatus: (id, s) => status.push([id, s]),
    onReady: (id, key, b) => ready.push([id, key, b.sampleRate]),
    onProgress: (p) => progress.push(p),
  })
  return { ctx, loader, rates, status, ready, progress }
}

describe('decodeRate: a taxa que cabe na memória', () => {
  it('no computador (sem teto), sempre a do aparelho', () => {
    expect(decodeRate({ seconds: 3600, sides: 16, contextRate: 48000, memory: null, fileBytes: 0 })).toBe(48000)
  })

  it('no iPad, 6 faixas de 5 minutos cabem inteiras; no celular, descem de taxa', () => {
    const song = { seconds: 300, sides: 12, contextRate: 48000, fileBytes: 12_000_000 }
    expect(decodeRate({ ...song, memory: 'ipad' })).toBe(48000)
    const rate = decodeRate({ ...song, memory: 'celular' })
    expect(rate).toBeLessThan(48000)
    expect(300 * rate * 12 * 4 + 12_000_000).toBeLessThanOrEqual(700_000_000)
  })

  it('música que não cabe nem na menor taxa usa a menor', () => {
    expect(decodeRate({ seconds: 3600, sides: 16, contextRate: 48000, memory: 'celular', fileBytes: 0 })).toBe(16000)
  })
})

describe('TrackLoader', () => {
  it('baixa e decodifica uma faixa por vez, na ordem pedida', async () => {
    let inFlight = 0
    let max = 0
    const order: string[] = []
    const fetchImpl = vi.fn(async (url: string) => {
      order.push(url)
      max = Math.max(max, ++inFlight)
      await new Promise((r) => setTimeout(r, 1))
      return new Response(new Uint8Array(4))
    }) as unknown as typeof fetch
    const t = setup({ fetchImpl, decode: async () => { await new Promise((r) => setTimeout(r, 1)); inFlight--; return new FakeAudioBuffer(1, 480, 48000) } })
    for (const id of ['drums', 'bass', 'vocals']) t.loader.add(track(id))
    await flush(40)
    expect(max).toBe(1)
    expect(order).toEqual(['https://r2/drums.mp3', 'https://r2/bass.mp3', 'https://r2/vocals.mp3'])
    expect(t.ready.map((r) => r[0])).toEqual(['drums', 'bass', 'vocals'])
    const of = (id: string) => t.status.filter((s) => s[0] === id).map((s) => s[1])
    for (const id of ['drums', 'bass', 'vocals']) expect(of(id)).toEqual(['esperando', 'carregando', 'pronta'])
    expect(t.progress.at(-1)).toBe(1)
  })

  it('a faixa que falha (rede, servidor ou arquivo estragado) avisa e as outras seguem; tentar de novo carrega', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    let quebrado = true
    const fetchImpl = vi.fn(async (url: string) => {
      if (quebrado && url.includes('drums')) return new Response('nao', { status: 404 })
      if (quebrado && url.includes('bass')) throw new TypeError('Failed to fetch')
      return new Response(new Uint8Array(4))
    }) as unknown as typeof fetch
    const t = setup({ fetchImpl })
    for (const id of ['drums', 'bass', 'vocals']) t.loader.add(track(id))
    await flush()
    expect(t.status.filter((s) => s[1] === 'falhou').map((s) => s[0])).toEqual(['drums', 'bass'])
    expect(t.ready.map((r) => r[0])).toEqual(['vocals'])
    expect(t.progress.at(-1)).toBe(1)
    quebrado = false
    t.loader.add(track('drums'))
    await flush()
    expect(t.ready.map((r) => r[0])).toEqual(['vocals', 'drums'])
    err.mockRestore()
  })

  it('faixa tirada ou trocada no meio do caminho nunca chega', async () => {
    let soltar!: () => void
    const preso = new Promise<void>((r) => { soltar = r })
    const fetchImpl = vi.fn(async (url: string) => { if (url.includes('velho')) await preso; return new Response(new Uint8Array(4)) }) as unknown as typeof fetch
    const t = setup({ fetchImpl })
    t.loader.add(track('click', { key: 'velho', url: 'blob:velho' }))
    t.loader.add(track('drums'))
    await flush(3)
    t.loader.add(track('click', { key: 'novo', url: 'blob:novo' }))
    t.loader.remove('drums')
    soltar()
    await flush()
    expect(t.ready.map((r) => [r[0], r[1]])).toEqual([['click', 'novo']])
  })

  it('o canal gerado no aparelho passa na frente do que ainda vai descer; mudou de endereço na fila, desce do novo', async () => {
    let soltar!: () => void
    const preso = new Promise<void>((r) => { soltar = r })
    const order: string[] = []
    const fetchImpl = vi.fn(async (url: string) => { order.push(url); if (url.includes('drums')) await preso; return new Response(new Uint8Array(4)) }) as unknown as typeof fetch
    const t = setup({ fetchImpl })
    t.loader.add(track('drums'))
    t.loader.add(track('bass'))
    t.loader.add(track('click', { key: 'c1', url: 'blob:c1' }))
    t.loader.add(track('guia', { key: 'g1', url: 'blob:g1' }))
    t.loader.moved(track('click', { key: 'c1', url: 'https://r2/c1.wav' }))
    // Outro áudio não é mudança de endereço.
    t.loader.moved(track('guia', { key: 'g0', url: 'https://r2/g0.wav' }))
    soltar()
    await flush(20)
    expect(order).toEqual(['https://r2/drums.mp3', 'blob:g1', 'https://r2/c1.wav', 'https://r2/bass.mp3'])
    expect(t.ready.map((r) => r[0])).toEqual(['drums', 'guia', 'click', 'bass'])
  })

  it('clear cancela o que está no ar e esvazia a fila, sem avisar falha', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchImpl = vi.fn((_: string, o?: RequestInit) => new Promise((_ok, no) => { o?.signal?.addEventListener('abort', () => no(new DOMException('x', 'AbortError'))) })) as unknown as typeof fetch
    const t = setup({ fetchImpl })
    t.loader.add(track('drums'))
    t.loader.add(track('bass'))
    await flush(3)
    t.loader.clear()
    await flush()
    expect(t.ready).toEqual([])
    expect(t.status.some((s) => s[1] === 'falhou')).toBe(false)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(err).not.toHaveBeenCalled()
    err.mockRestore()
  })

  it('no celular, a música grande desce de taxa depois da primeira faixa, que é decodificada de novo', async () => {
    const t = setup({ memory: 'celular', seconds: 330 })
    for (const id of ['drums', 'bass', 'guitar', 'piano', 'vocals', 'other']) t.loader.add(track(id))
    await flush(60)
    const rate = t.ready[0][2]
    expect(rate).toBeLessThan(48000)
    // Todas na mesma taxa: o ciclo volta na mesma amostra em todas.
    expect(new Set(t.ready.map((r) => r[2]))).toEqual(new Set([rate]))
    expect(t.rates.every((r) => r === rate)).toBe(true)
    expect(t.loader.rate).toBe(rate)
  })

  it('no celular, soltar o áudio no meio da primeira decodificação não prende a taxa cheia pra quando ele voltar', async () => {
    let soltar!: () => void
    const preso = new Promise<void>((r) => { soltar = r })
    let primeira = true
    const t = setup({ memory: 'celular', decode: async () => { if (primeira) { primeira = false; await preso } return new FakeAudioBuffer(2, 330 * 48000, 48000) } })
    const ids = ['drums', 'bass', 'guitar', 'piano', 'vocals', 'other']
    for (const id of ids) t.loader.add(track(id))
    await flush(3)
    t.loader.clear()
    soltar()
    await flush(3)
    for (const id of ids) t.loader.add(track(id))
    await flush(60)
    expect(t.ready).toHaveLength(6)
    expect(t.ready.every((r) => r[2] < 48000)).toBe(true)
  })

  it('no celular, a música curta fica na taxa do aparelho', async () => {
    const t = setup({ memory: 'celular', seconds: 60 })
    for (const id of ['drums', 'bass']) t.loader.add(track(id))
    await flush()
    expect(t.ready.map((r) => r[2])).toEqual([48000, 48000])
    expect(t.rates).toEqual([])
  })

  it('o andamento conta os bytes da faixa que está descendo', async () => {
    const pedacos = [new Uint8Array(50), new Uint8Array(50)]
    const fetchImpl = vi.fn(async () => new Response(new ReadableStream({
      async pull(c) { const p = pedacos.shift(); if (p) c.enqueue(p); else c.close() },
    }), { headers: { 'content-length': '100' } })) as unknown as typeof fetch
    const t = setup({ fetchImpl })
    t.loader.add(track('drums'))
    t.loader.add(track('bass'))
    await flush(20)
    // Metade da primeira de duas faixas: um quarto (a decodificação é o fim de cada uma).
    expect(t.progress.some((p) => p > 0.1 && p < 0.4)).toBe(true)
  })
})
