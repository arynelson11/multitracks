import { useRef } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { DRAG_START_PX, FADER_MAX_DB, FADER_MAX_GAIN, FADER_MIN_DB, faderToGain, gainToFader, stepGainDb } from '../../../lib/faderScale'
import { cx } from '../../ui'
import { usePainter, type DeskFrame } from './deskFrame'
import { DESK_COPY, dbLabel } from './studioCopy'

export interface VolumeRailProps {
  /** Nome acessível ("Volume, Voz"). */
  label: string
  /** Ganho linear, como o palco grava (1 = 0 dB). */
  gain: number
  /** Nível de 0 a 1 agora, lido a cada quadro com a música tocando. */
  readLevel(): number
  frame: DeskFrame
  onChange(gain: number): void
  className?: string
}

/** Raio do puxador: o centro dele vai de 9 px da esquerda a 9 px da direita. */
const KNOB_R = 9
/** O nível sobe rápido e desce devagar; abaixo disso é silêncio. */
const RISE = 0.8
const FALL = 0.14
const SILENCE = 0.004
/** Teclado, como no fader do palco: setas 1 dB, PageUp e PageDown 6 dB. */
const KEY_DB: Partial<Record<string, number>> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 6, PageDown: -6 }

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

const ROOT =
  'relative cursor-pointer touch-pan-y rounded-ps-pill select-none before:absolute before:inset-x-0 before:-inset-y-2 before:content-[""] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ps-or'
const RAIL = 'pointer-events-none absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 overflow-hidden rounded-ps-pill bg-ps-ink-0 inset-ring inset-ring-ps-line-2'
// As cores e os pontos do medidor do palco (FaderVU), deitados.
const LEVEL =
  'absolute inset-0.5 rounded-ps-pill bg-[image:linear-gradient(to_right,var(--color-ps-moss)_0%,var(--color-ps-moss-hi)_52%,var(--color-ps-alert)_80%,var(--color-ps-mute)_97%)] [clip-path:inset(0_calc((1-var(--v,0))*100%)_0_0)]'
const KNOB =
  'pointer-events-none absolute top-1/2 left-[calc(9px+(100%-18px)*var(--f))] size-[18px] -translate-1/2 rounded-full bg-linear-to-b from-ps-arm to-[color-mix(in_srgb,var(--color-ps-bone)_76%,var(--color-ps-ink))] shadow-[0_2px_5px_color-mix(in_srgb,var(--color-ps-ink-0)_75%,transparent)] inset-ring inset-ring-ps-arm/50'

interface Drag { id: number; mouse: boolean; x0: number; y0: number; f0: number; gain0: number; moving: boolean }

/**
 * O volume da faixa (e o geral), com o nível dentro do trilho. Escala do palco: 0 dB em três quartos do
 * curso, +6 dB no topo. No mouse vai pro lugar do clique; no dedo só anda arrastando de lado, a partir de
 * onde estava (encostar, ou descer a lista por cima dele, não muda nada). Dois cliques voltam a 0 dB.
 */
export function VolumeRail({ label, gain, readLevel, frame, onChange, className }: VolumeRailProps) {
  const drag = useRef<Drag | null>(null)
  const meter = useRef<HTMLElement>(null)
  const level = useRef(0)
  const f = gainToFader(gain)

  usePainter(frame, ({ playing }) => {
    const el = meter.current
    if (!el || (!playing && level.current === 0)) return
    const target = playing ? readLevel() : 0
    const next = level.current + (target - level.current) * (target > level.current ? RISE : FALL)
    level.current = next < SILENCE ? 0 : next
    el.style.setProperty('--v', level.current.toFixed(3))
  })

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return
    try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch { /* sem captura, vale enquanto o ponteiro estiver em cima */ }
    const mouse = e.pointerType === 'mouse'
    drag.current = { id: e.pointerId, mouse, x0: e.clientX, y0: e.clientY, f0: f, gain0: gain, moving: mouse }
    if (mouse) onPointerMove(e)
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    const box = e.currentTarget.getBoundingClientRect()
    const travel = Math.max(1, box.width - 2 * KNOB_R)
    if (d.mouse) { onChange(faderToGain(clamp01((e.clientX - box.left - KNOB_R) / travel))); return }
    const dx = e.clientX - d.x0
    const dy = Math.abs(e.clientY - d.y0)
    if (!d.moving) {
      if (Math.max(Math.abs(dx), dy) < DRAG_START_PX) return
      if (dy >= Math.abs(dx)) { drag.current = null; return }
      d.moving = true
    }
    onChange(faderToGain(clamp01(d.f0 + dx / travel)))
  }
  const onPointerCancel = () => {
    const d = drag.current
    drag.current = null
    if (d?.moving) onChange(d.gain0)
  }
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const db = KEY_DB[e.key]
    const next = db !== undefined ? stepGainDb(gain, db) : e.key === 'Home' ? 0 : e.key === 'End' ? FADER_MAX_GAIN : null
    if (next === null) return
    e.preventDefault()
    onChange(next)
  }

  const min = Math.round(FADER_MIN_DB)
  return (
    <div
      role="slider" tabIndex={0} aria-label={label} title={DESK_COPY.volumeTitle}
      aria-valuemin={min} aria-valuemax={FADER_MAX_DB} aria-valuetext={`${dbLabel(gain)} dB`}
      aria-valuenow={gain > 0 ? Math.max(min, Math.round(200 * Math.log10(gain)) / 10) : min}
      style={{ '--f': f.toFixed(4) } as CSSProperties}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => { drag.current = null }} onPointerCancel={onPointerCancel}
      onDoubleClick={() => onChange(1)} onKeyDown={onKeyDown}
      className={cx(ROOT, className)}
    >
      <span aria-hidden="true" className={RAIL}><i ref={meter} data-level="" className={LEVEL} /></span>
      <i aria-hidden="true" className={KNOB} />
    </div>
  )
}
