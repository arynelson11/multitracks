// As ondas da tela da Separação (plano de 2026-12-20, passo 2): os picos calculados em fatias que
// cedem a vez, as colunas do que está à vista, o desenho no canvas e a miniatura do cartão.
import { describe, expect, it, vi } from 'vitest'
import { FakeAudioBuffer } from '../../test/fakeAudio'
import {
  computeWavePeaks, drawThumbs, drawWave, mixColor, PEAKS_PER_SECOND, THUMB_BARS, thumbOf, thumbValues, waveColumns, type WavePeaks,
} from './waveform'

const SR = 1000 // 10 amostras por pico: conta fácil de conferir
function buffer(seconds: number, fill: (t: number, c: number) => number, channels = 1, sampleRate = SR): FakeAudioBuffer {
  const b = new FakeAudioBuffer(channels, Math.round(seconds * sampleRate), sampleRate)
  for (let c = 0; c < channels; c++) {
    const d = b.getChannelData(c)
    for (let i = 0; i < d.length; i++) d[i] = fill(i / sampleRate, c)
  }
  return b
}

describe('computeWavePeaks', () => {
  it('100 picos por segundo, com o maior, o menor e o RMS, no tamanho do maior pico da faixa', async () => {
    // Meio segundo em silêncio e meio alternando +0,5 e -0,25.
    const p = (await computeWavePeaks(buffer(1, (t) => (t < 0.5 ? 0 : Math.round(t * SR) % 2 ? 0.5 : -0.25))))!
    expect(PEAKS_PER_SECOND).toBe(100)
    expect(p.max).toHaveLength(100)
    expect(p.max).toBeInstanceOf(Int8Array)
    expect([p.max[10], p.min[10], p.rms[10]]).toEqual([0, 0, 0])
    expect(p.max[80]).toBe(127)
    expect(p.min[80]).toBeCloseTo(-64, -1)
    const rms = Math.sqrt((0.25 + 0.0625) / 2) / 0.5
    expect(p.rms[80] / 127).toBeCloseTo(rms, 1)
  })

  it('junta os lados: o que só soa num deles aparece', async () => {
    const p = (await computeWavePeaks(buffer(0.5, (_, c) => (c === 1 ? 0.8 : 0), 2)))!
    expect(p.max[20]).toBe(127)
    expect(p.rms[20] / 127).toBeCloseTo(Math.SQRT1_2, 1)
  })

  it('faixa quase muda não vira uma onda cheia de ruído', async () => {
    const p = (await computeWavePeaks(buffer(0.5, () => 0.001)))!
    expect(Math.max(...p.max)).toBeLessThan(10)
  })

  it('taxa quebrada (44.100) não perde nem repete amostra no fim', async () => {
    const p = (await computeWavePeaks(buffer(2.005, () => 0.5, 1, 44100)))!
    expect(p.max).toHaveLength(201)
    expect(p.max[200]).toBe(127)
  })

  it('cede a vez à tela no meio e para quando é cancelado', async () => {
    const pausa = vi.fn(() => Promise.resolve())
    await computeWavePeaks(buffer(1, () => 0.5), { yieldIfDue: pausa })
    expect(pausa.mock.calls.length).toBeGreaterThan(50)
    const ctrl = new AbortController()
    let n = 0
    const cortado = await computeWavePeaks(buffer(1, () => 0.5), { signal: ctrl.signal, yieldIfDue: () => { if (++n === 3) ctrl.abort(); return null } })
    expect(cortado).toBeNull()
    expect(n).toBeLessThan(10)
  })
})

/** Picos prontos: uma rampa de 0 a 127 em `n` pontos. */
const ramp = (n: number): WavePeaks => ({
  max: Int8Array.from({ length: n }, (_, i) => Math.round((i / (n - 1)) * 127)),
  min: Int8Array.from({ length: n }, (_, i) => -Math.round((i / (n - 1)) * 64)),
  rms: Int8Array.from({ length: n }, (_, i) => Math.round((i / (n - 1)) * 40)),
})

describe('waveColumns: uma coluna por pixel à vista', () => {
  const peaks = ramp(1000) // 10 s

  it('de longe, cada pixel leva o maior pico do trecho dele', () => {
    const c = waveColumns(peaks, { fromPx: 0, width: 100, pps: 10, half: 50 })!
    expect(c.start).toBe(0)
    expect(c.top).toHaveLength(100)
    expect(c.top[99]).toBeCloseTo(50, 0)
    expect(c.top[99]).toBeGreaterThan(c.top[50])
    expect(c.bottom[99]).toBeLessThan(c.top[99])
    // O corpo nunca passa do contorno.
    for (let i = 0; i < 100; i++) expect(c.body[i]).toBeLessThanOrEqual(Math.min(c.top[i], c.bottom[i]) + 1e-6)
  })

  it('de perto, interpola entre os picos (sem degrau)', () => {
    const c = waveColumns(peaks, { fromPx: 850, width: 60, pps: 170, half: 50 })!
    for (let i = 1; i < 60; i++) expect(Math.abs(c.top[i] - c.top[i - 1])).toBeLessThan(1)
  })

  it('nada antes do começo nem depois do fim da faixa', () => {
    const c = waveColumns(peaks, { fromPx: -40, width: 100, pps: 10, half: 50 })!
    expect(c.start).toBe(40)
    expect(c.top).toHaveLength(60)
    const fim = waveColumns(peaks, { fromPx: 60, width: 100, pps: 10, half: 50 })!
    expect(fim.top).toHaveLength(40)
    expect(waveColumns(peaks, { fromPx: 500, width: 100, pps: 10, half: 50 })).toBeNull()
    expect(waveColumns({ max: new Int8Array(), min: new Int8Array(), rms: new Int8Array() }, { fromPx: 0, width: 100, pps: 10, half: 50 })).toBeNull()
  })

  it('o silêncio ainda tem um fio de meio pixel', () => {
    const mudo = { max: new Int8Array(100), min: new Int8Array(100), rms: new Int8Array(100) }
    expect(waveColumns(mudo, { fromPx: 0, width: 10, pps: 10, half: 30 })!.top[3]).toBe(0.5)
  })
})

/** Canvas de mentira: guarda as cores de cada preenchimento e os retângulos. */
function fakeCanvas() {
  const fills: string[] = []
  const rects: [string, number, number, number, number][] = []
  const g = {
    fillStyle: '', globalAlpha: 1,
    clearRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), rect: vi.fn(), roundRect: vi.fn(),
    fill() { fills.push(String(this.fillStyle)) },
    fillRect(x: number, y: number, w: number, h: number) { rects.push([String(this.fillStyle), x, y, w, h]) },
  }
  return { g: g as unknown as CanvasRenderingContext2D, fills, rects, raw: g }
}

describe('drawWave', () => {
  it('desenha o contorno e o corpo na cor da faixa, com as linhas de compasso atrás', () => {
    const c = fakeCanvas()
    drawWave(c.g, { peaks: ramp(1000), width: 100, height: 60, fromPx: 0, pps: 10, color: '#22c55e', silenced: false, lines: [10, 50, 400] })
    expect(c.raw.clearRect).toHaveBeenCalledWith(0, 0, 100, 60)
    expect(c.rects.filter((r) => r[3] === 1).map((r) => r[1])).toEqual([10, 50])
    expect(c.fills).toEqual([mixColor('#22c55e', '#ffffff', 0.12), mixColor('#22c55e', '#ffffff', 0.5)])
    expect(c.raw.globalAlpha).toBe(1)
  })

  it('faixa calada fica cinza, sem a cor dela', () => {
    const c = fakeCanvas()
    drawWave(c.g, { peaks: ramp(1000), width: 100, height: 60, fromPx: 0, pps: 10, color: '#22c55e', silenced: true, lines: [] })
    expect(c.fills).toHaveLength(2)
    for (const f of c.fills) expect(f).not.toBe(mixColor('#22c55e', '#ffffff', 0.5))
    expect(c.fills[0]).toBe(c.fills[1])
  })

  it('sem picos (ainda carregando) ou baixa demais, só as linhas', () => {
    const c = fakeCanvas()
    drawWave(c.g, { peaks: null, width: 100, height: 60, fromPx: 0, pps: 10, color: '#22c55e', silenced: false, lines: [10] })
    expect(c.fills).toEqual([])
    expect(c.rects).toHaveLength(1)
  })
})

describe('miniatura do cartão', () => {
  it('guarda 120 valores em base64 e volta igual', () => {
    const t = thumbOf(ramp(1000))
    expect(THUMB_BARS).toBe(120)
    expect(t).toMatch(/^[A-Za-z0-9+/]+=*$/)
    expect(t.length).toBeLessThanOrEqual(160)
    const v = thumbValues(t)!
    expect(v).toHaveLength(120)
    expect(v[119]).toBe(127)
    expect(v[0]).toBeLessThan(5)
  })

  it('texto estragado ou ausente vira nulo: o cartão mostra só a tira', () => {
    expect(thumbValues(undefined)).toBeNull()
    expect(thumbValues('')).toBeNull()
    expect(thumbValues('%%%')).toBeNull()
    expect(thumbValues(42 as unknown as string)).toBeNull()
  })

  it('uma tira por faixa; a que não tem miniatura fica sem onda inventada', () => {
    const c = fakeCanvas()
    drawThumbs(c.g, { width: 200, height: 100, tracks: [{ color: '#22c55e', values: thumbValues(thumbOf(ramp(1000))) }, { color: '#06b6d4', values: null }] })
    expect(c.raw.roundRect).toHaveBeenCalledTimes(2)
    const barras = c.rects.filter((r) => r[0] === mixColor('#22c55e', '#ffffff', 0.25))
    expect(barras.length).toBeGreaterThan(40)
    expect(c.rects.filter((r) => r[0] === mixColor('#06b6d4', '#ffffff', 0.25))).toEqual([])
  })
})

describe('mixColor', () => {
  it('mistura dois hexadecimais', () => {
    expect(mixColor('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(mixColor('#22c55e', '#ffffff', 0)).toBe('#22c55e')
  })
})
