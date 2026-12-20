import { useLayoutEffect, useRef } from 'react'
import { rulerMarks, type TimelineGrid } from '../../../lib/separation/timeline'
import type { TrackStatus } from '../../../lib/separation/trackLoader'
import { canvasAt, drawWave, type WavePeaks } from '../../../lib/separation/waveform'
import { Button, ProgressBar, cx } from '../../ui'
import { usePainter, type DeskFrame } from './deskFrame'
import { textWidth } from './fit'
import { OVERSCAN, pixelRatio, token } from './paint'
import { DESK_COPY } from './studioCopy'

export interface LaneCue { id: string; time: number; label: string }

export interface TrackLaneProps {
  id: string
  label: string
  /** Cor da faixa em hexadecimal (o canvas não lê variável do CSS). */
  color: string
  status: TrackStatus
  /** Quanto desta faixa já chegou, de 0 a 1. */
  progress: number
  peaks: WavePeaks | null
  selected: boolean
  silenced: boolean
  pps: number
  /** Largura à vista e a altura da faixa. */
  width: number
  height: number
  /** Da música, em segundos; zero antes da primeira faixa chegar. */
  duration: number
  grid: TimelineGrid | null
  /** As falas da voz guia, escritas em cima da onda dela. */
  cues: readonly LaneCue[] | null
  frame: DeskFrame
  /** As fontes chegaram: muda uma vez, e as larguras das falas são medidas de novo. */
  fonts: boolean
  timeAt(clientX: number): number
  /** Toque na faixa: escolhe ela e leva a agulha pra lá. */
  onPick(id: string, t: number): void
  onRetry(id: string): void
}

/** A tira com o nome e a folga da região dentro da faixa (4 em cima, 5 embaixo). */
const STRIP = 19
const GAPS = 9
/** Menos que isso não é onda, é risco. */
const MIN_WAVE = 8

const REGION = 'absolute top-1 bottom-[5px] left-0 overflow-clip rounded-[9px] bg-[color-mix(in_oklab,var(--c)_26%,var(--color-ps-ink-0))] transition-[background-color] duration-150'
const STRIP_FACE = 'relative z-[1] h-[19px] text-ps-sm leading-[19px] font-bold whitespace-nowrap transition-[background-color] duration-150'
const CUE = 'absolute top-0 z-[2] h-[19px] rounded-r-[5px] bg-(--c) text-[10.5px] leading-[19px] font-bold whitespace-nowrap text-ps-ink'

/**
 * A pista da faixa: uma região do tamanho da música, com a tira do nome e a onda. A onda é desenhada só
 * no que está à vista, quando a rolagem, o zoom, a altura ou a cor mudam. Enquanto o áudio não chega, a
 * região conta o andamento; se ele falhar, a frase e o Tentar de novo aparecem aqui, e as outras tocam.
 */
export function TrackLane(p: TrackLaneProps) {
  const { id, status, peaks, silenced, color, pps, width, duration, grid } = p
  const wave = p.height - GAPS - STRIP
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawn = useRef<number | null>(null)
  useLayoutEffect(() => { drawn.current = null }, [peaks, silenced, color, pps, width, wave, duration, grid, status])

  usePainter(p.frame, ({ left }) => {
    const c = canvas.current
    if (!c || width <= 0 || wave < MIN_WAVE || drawn.current === left) return
    const w = width + 2 * OVERSCAN
    const g = canvasAt(c, w, wave, pixelRatio())
    if (!g) return
    drawn.current = left
    const fromPx = left - OVERSCAN
    c.style.transform = `translateX(${fromPx}px)`
    const lines = rulerMarks({ grid, pps, from: fromPx, to: fromPx + w, duration }).filter((m) => m.kind !== 'tempo').map((m) => m.x)
    drawWave(g, { peaks, width: w, height: wave, fromPx, pps, color, silenced, lines })
  })

  const song = duration > 0 ? duration * pps : width
  const failed = status === 'falhou'
  const font = `700 10.5px ${token('--font-ps-sans')}`
  const inside = (p.cues ?? []).filter((c) => c.time < duration)
  const talks = inside.map((c, i) => {
    const room = ((inside[i + 1]?.time ?? duration) - c.time) * pps - 2
    return { id: c.id, left: c.time * pps, text: textWidth(c.label, font) + 15 <= room ? c.label : '' }
  })

  return (
    <div
      data-track-lane={id} data-state={status} onClick={(e) => p.onPick(id, p.timeAt(e.clientX))}
      className={cx('relative flex-1 border-b border-ps-ink-0', p.selected && 'bg-[color-mix(in_srgb,var(--color-ps-bone)_2.5%,transparent)]')}
    >
      <div data-track-region="" style={{ width: `${song}px` }} className={cx(REGION, p.selected ? 'inset-ring-[1.5px] inset-ring-(--c)' : 'inset-ring inset-ring-[color-mix(in_oklab,var(--c)_38%,transparent)]', status !== 'pronta' && 'opacity-80')}>
        {!failed && (
          <div className={cx(STRIP_FACE, p.selected ? 'bg-(--c) text-ps-ink' : 'bg-[color-mix(in_oklab,var(--c)_42%,var(--color-ps-ink-0))] text-[color-mix(in_oklab,var(--c)_30%,var(--color-ps-arm))]')}>
            {talks.length === 0 && <span className="sticky left-[calc(var(--head)+2px)] inline-block px-2.5">{p.label}</span>}
          </div>
        )}
        {!failed && <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute top-[19px] left-0" />}
        {talks.map((t) => <span key={t.id} data-cue="" className={cx(CUE, t.text ? 'px-[7px]' : 'w-0.5')} style={{ left: `${t.left}px` }}>{t.text}</span>)}
        {status !== 'pronta' && (
          <div className={cx('sticky left-(--head) z-[1] flex items-center gap-x-3 px-2.5 text-ps-base font-semibold text-ps-bone', failed ? 'h-full flex-wrap content-center' : 'h-[calc(100%-19px)]')} style={{ width: `${width}px` }}>
            {failed ? (
              <>
                <span>{DESK_COPY.failed}</span>
                <Button aria-label={`${DESK_COPY.retry}: ${p.label}`} onClick={(e) => { e.stopPropagation(); p.onRetry(id) }}>{DESK_COPY.retry}</Button>
              </>
            ) : status === 'carregando' ? (
              <>
                <span>{DESK_COPY.loading}</span>
                <ProgressBar hideLabel label={`${DESK_COPY.loading} ${p.label}`} value={Math.round(p.progress * 100)} className="w-28" />
              </>
            ) : <span className="text-ps-mut">{DESK_COPY.queued}</span>}
          </div>
        )}
      </div>
    </div>
  )
}
