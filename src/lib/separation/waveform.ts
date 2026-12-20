// As ondas da tela da Separação (plano de 2026-12-20): os picos de cada faixa, o desenho só do que
// está à vista e a miniatura do cartão de "Minhas separações". Sem React; o canvas entra por parâmetro.
//
// Os picos são calculados uma vez por faixa, aos pedaços que cedem a vez à tela (o `makeSliceYield` da
// onda do palco): uma música de 5 minutos tem 14 milhões de amostras por lado e nada disso pode travar
// o play nem o toque. Cada pico guarda o maior, o menor e o RMS de 10 ms em um byte cada: 90 KB por
// faixa de 5 minutos, e o áudio pode sair da memória sem a onda sumir.
import { makeSliceYield } from '../../components/stage/wavePeaks'

export const PEAKS_PER_SECOND = 100
/** Picos de uma faixa, de -127 a 127, no tamanho do maior pico dela. */
export interface WavePeaks { max: Int8Array; min: Int8Array; rms: Int8Array }
/** O pouco de AudioBuffer que a conta lê. */
export type PeakSource = Pick<AudioBuffer, 'numberOfChannels' | 'length' | 'sampleRate' | 'getChannelData'>

/** Abaixo disso (-34 dB) a faixa é quase muda: a onda fica pequena em vez de mostrar o ruído cheio. */
const QUIET_PEAK = 0.02

export async function computeWavePeaks(
  buffer: PeakSource,
  opts: { signal?: AbortSignal; yieldIfDue?: () => Promise<void> | null } = {},
): Promise<WavePeaks | null> {
  const yieldIfDue = opts.yieldIfDue ?? makeSliceYield()
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c))
  const step = buffer.sampleRate / PEAKS_PER_SECOND
  const n = Math.max(0, Math.ceil(buffer.length / step - 1e-6))
  const hi = new Float32Array(n)
  const lo = new Float32Array(n)
  const body = new Float32Array(n)
  let top = QUIET_PEAK
  for (let k = 0; k < n; k++) {
    if (opts.signal?.aborted) return null
    const from = Math.round(k * step)
    const to = Math.min(buffer.length, Math.round((k + 1) * step))
    let mx = 0
    let mn = 0
    let sum = 0
    for (const d of channels) {
      for (let i = from; i < to; i++) {
        const v = d[i]
        if (v > mx) mx = v
        else if (v < mn) mn = v
        sum += v * v
      }
    }
    hi[k] = mx
    lo[k] = mn
    body[k] = Math.sqrt(sum / Math.max(1, (to - from) * channels.length))
    top = Math.max(top, mx, -mn)
    const pause = yieldIfDue()
    if (pause) await pause
  }
  if (opts.signal?.aborted) return null
  const scale = 127 / top
  return { max: Int8Array.from(hi, (v) => Math.round(v * scale)), min: Int8Array.from(lo, (v) => Math.round(v * scale)), rms: Int8Array.from(body, (v) => Math.round(v * scale)) }
}

/** Um pouco de curva levanta o que é baixo, sem achatar os ataques. */
const CURVE = 0.68

/** As colunas da onda: `start` é o primeiro pixel com som; as alturas são contadas do meio da faixa. */
export interface WaveColumns { start: number; top: Float32Array; bottom: Float32Array; body: Float32Array }

/** Uma coluna por pixel de `fromPx` a `fromPx + width` (px a partir do começo da música). Nulo sem nada à vista. */
export function waveColumns(p: WavePeaks, i: { fromPx: number; width: number; pps: number; half: number }): WaveColumns | null {
  const n = p.max.length
  const step = PEAKS_PER_SECOND / i.pps
  const start = Math.max(0, Math.ceil(-i.fromPx))
  const count = Math.floor(Math.min(i.width, n / step - i.fromPx) - start)
  if (!(count >= 2)) return null
  const top = new Float32Array(count)
  const bottom = new Float32Array(count)
  const body = new Float32Array(count)
  const y = (v: number) => Math.max(0.5, (Math.abs(v) / 127) ** CURVE * i.half)
  for (let k = 0; k < count; k++) {
    const at = (start + k + i.fromPx) * step
    if (step >= 1) {
      const a = Math.min(n - 1, Math.floor(at))
      const b = Math.max(a + 1, Math.min(n, Math.floor(at + step)))
      let mx = 0
      let mn = 0
      let sum = 0
      for (let j = a; j < b; j++) {
        if (p.max[j] > mx) mx = p.max[j]
        if (p.min[j] < mn) mn = p.min[j]
        sum += p.rms[j] * p.rms[j]
      }
      top[k] = y(mx)
      bottom[k] = y(mn)
      body[k] = y(Math.sqrt(sum / (b - a)))
    } else {
      // De perto há mais pixel que pico: anda de um pico ao outro em vez de fazer degrau.
      const a = Math.min(n - 1, Math.floor(at))
      const b = Math.min(n - 1, a + 1)
      const f = at - a
      const mid = (q: Int8Array) => q[a] * (1 - f) + q[b] * f
      top[k] = y(mid(p.max))
      bottom[k] = y(mid(p.min))
      body[k] = y(mid(p.rms))
    }
    body[k] = Math.min(body[k], top[k], bottom[k])
  }
  return { start, top, bottom, body }
}

/** Dois hexadecimais misturados: `k` é quanto do segundo. */
export function mixColor(a: string, b: string, k: number): string {
  const parts = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
  const x = parts(a)
  const y = parts(b)
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('')}`
}

const WHITE = '#ffffff'
/** Faixa calada (mudo dela ou solo de outra): cinza, nunca a cor da família. */
const SILENCED = '#7b7b86'
const BAR_LINE = 'rgba(255,255,255,.06)'
/** Folga em cima e embaixo da onda. */
const PAD = 4

export interface DrawWaveInput {
  peaks: WavePeaks | null
  width: number
  height: number
  /** Pixel da linha do tempo na borda esquerda do canvas. */
  fromPx: number
  pps: number
  color: string
  silenced: boolean
  /** Linhas de compasso, em px da linha do tempo. */
  lines: readonly number[]
}

/** Desenha a janela à vista de uma faixa: as linhas de compasso, o contorno e o corpo (RMS) mais claro. */
export function drawWave(g: CanvasRenderingContext2D, i: DrawWaveInput): void {
  g.clearRect(0, 0, i.width, i.height)
  g.fillStyle = BAR_LINE
  for (const x of i.lines) if (x >= i.fromPx && x <= i.fromPx + i.width) g.fillRect(Math.round(x - i.fromPx), 0, 1, i.height)
  const half = i.height / 2 - PAD
  const c = i.peaks && half > 2 ? waveColumns(i.peaks, { fromPx: i.fromPx, width: i.width, pps: i.pps, half }) : null
  if (!c) return
  const middle = i.height / 2
  const shape = (up: Float32Array, down: Float32Array, color: string) => {
    g.fillStyle = color
    g.beginPath()
    g.moveTo(c.start, middle - up[0])
    for (let k = 1; k < up.length; k++) g.lineTo(c.start + k, middle - up[k])
    for (let k = down.length - 1; k >= 0; k--) g.lineTo(c.start + k, middle + down[k])
    g.closePath()
    g.fill()
  }
  const color = i.silenced ? SILENCED : i.color
  g.globalAlpha = 0.72
  shape(c.top, c.bottom, mixColor(color, WHITE, 0.12))
  g.globalAlpha = 1
  shape(c.body, c.body, mixColor(color, WHITE, i.silenced ? 0.12 : 0.5))
}

/** Acerta o tamanho do canvas pro desenho sair nítido e devolve o contexto na escala da página. Nulo sem 2d. */
export function canvasAt(canvas: HTMLCanvasElement, width: number, height: number, ratio: number): CanvasRenderingContext2D | null {
  const w = Math.max(1, Math.round(width * ratio))
  const h = Math.max(1, Math.round(height * ratio))
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
  }
  const g = canvas.getContext('2d')
  g?.setTransform(ratio, 0, 0, ratio, 0, 0)
  return g
}

// ───────── Miniatura do cartão ─────────

/** Quantos valores a miniatura guarda por faixa. */
export const THUMB_BARS = 120

/** A miniatura da faixa: 120 bytes (0 a 127) em base64, pra caber no registro da separação. */
export function thumbOf(p: WavePeaks): string {
  const n = p.max.length
  let text = ''
  for (let k = 0; k < THUMB_BARS; k++) {
    const to = Math.max(Math.floor((k * n) / THUMB_BARS) + 1, Math.floor(((k + 1) * n) / THUMB_BARS))
    let v = 0
    for (let i = Math.floor((k * n) / THUMB_BARS); i < to && i < n; i++) v = Math.max(v, p.max[i], -p.min[i])
    text += String.fromCharCode(Math.min(127, v))
  }
  return btoa(text)
}

/** A miniatura de volta; nula sem ela ou com o texto estragado (o cartão mostra só a tira). */
export function thumbValues(thumb: string | null | undefined): Uint8Array | null {
  if (typeof thumb !== 'string' || thumb === '') return null
  try {
    const text = atob(thumb)
    return text.length > 0 ? Uint8Array.from(text, (c) => Math.min(127, c.charCodeAt(0))) : null
  } catch {
    return null
  }
}

/** O fundo do cartão (ps-ink-0), de onde sai a cor escura de cada tira. */
const INK = '#0b0b0d'

/** As faixas do cartão, uma tira por faixa na cor dela, com a miniatura da onda quando há. */
export function drawThumbs(g: CanvasRenderingContext2D, i: { width: number; height: number; tracks: readonly { color: string; values: Uint8Array | null }[] }): void {
  g.clearRect(0, 0, i.width, i.height)
  const lane = (i.height - 16) / Math.max(1, i.tracks.length)
  const inner = i.width - 28
  i.tracks.forEach((t, k) => {
    const y = 8 + k * lane
    const h = lane - 2.5
    g.fillStyle = mixColor(INK, t.color, 0.28)
    g.beginPath()
    if (typeof g.roundRect === 'function') g.roundRect(10, y, i.width - 20, h, 4)
    else g.rect(10, y, i.width - 20, h)
    g.fill()
    if (!t.values) return
    g.fillStyle = mixColor(t.color, WHITE, 0.25)
    const bars = Math.max(1, Math.floor(inner / 2.5))
    for (let b = 0; b < bars; b++) {
      const v = t.values[Math.min(t.values.length - 1, Math.floor((b / bars) * t.values.length))]
      const size = Math.max(0.8, (v / 127) ** 0.72 * (h - 4))
      g.fillRect(14 + b * 2.5, y + (h - size) / 2, 1.6, size)
    }
  })
}
