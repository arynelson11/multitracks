// O desenho da régua no canvas: os riscos dos compassos e dos tempos, os números e, com espaço, o relógio.
// As marcas saem de `rulerMarks`; aqui só se pinta o que está à vista.
import { rulerMarks, type TimelineGrid } from '../../../lib/separation/timeline'

/** Onde os riscos começam: os do número descem até a base; os outros são só uma marca embaixo. */
const STRONG_TOP = 16
const WEAK = 9
const TICK = 5
/** O relógio fica depois do número: a folga e a largura de cada algarismo. */
const CLOCK_GAP = 11
const DIGIT = 7

export interface DrawRulerInput {
  grid: TimelineGrid | null
  pps: number
  duration: number
  width: number
  height: number
  /** Pixel da linha do tempo na borda esquerda do canvas. */
  fromPx: number
  /** Cores (números e relógio) e a família da letra, lidas dos tokens. */
  ink: string
  soft: string
  mono: string
}

export function drawRuler(g: CanvasRenderingContext2D, i: DrawRulerInput): void {
  const { height, fromPx } = i
  g.clearRect(0, 0, i.width, height)
  g.textBaseline = 'alphabetic'
  for (const m of rulerMarks({ grid: i.grid, pps: i.pps, from: fromPx, to: fromPx + i.width, duration: i.duration })) {
    const x = Math.round(m.x - fromPx)
    g.fillStyle = i.ink
    g.globalAlpha = m.kind === 'forte' ? 0.45 : m.kind === 'fraco' ? 0.22 : 0.17
    const top = m.kind === 'forte' ? STRONG_TOP : height - (m.kind === 'fraco' ? WEAK : TICK)
    g.fillRect(x, top, 1, height - top)
    if (!m.label) continue
    g.globalAlpha = 0.92
    g.font = `700 11.5px ${i.mono}`
    g.fillText(m.label, x + 5, height - WEAK)
    if (!m.clock) continue
    g.globalAlpha = 0.8
    g.fillStyle = i.soft
    g.font = `500 10px ${i.mono}`
    g.fillText(m.clock, x + CLOCK_GAP + DIGIT * m.label.length, height - WEAK)
  }
  g.globalAlpha = 1
}
