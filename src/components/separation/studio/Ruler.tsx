import { useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { cycleFromDrag, moveCycle, resizeCycle, type Cycle, type TimelineGrid } from '../../../lib/separation/timeline'
import { canvasAt } from '../../../lib/separation/waveform'
import { cx } from '../../ui'
import { usePainter, type DeskFrame } from './deskFrame'
import { drawRuler } from './drawRuler'
import { OVERSCAN, pixelRatio, token } from './paint'
import { DESK_COPY } from './studioCopy'

export interface RulerProps {
  grid: TimelineGrid | null
  duration: number
  pps: number
  /** Largura à vista. */
  width: number
  /** O trecho do loop; nulo antes do primeiro. */
  cycle: Cycle | null
  loopOn: boolean
  playing: boolean
  frame: DeskFrame
  /** As fontes chegaram: o canvas é desenhado de novo com elas. */
  fonts: boolean
  timeAt(clientX: number): number
  /** Um trecho novo ou mudado, e se o loop fica ligado. */
  onCycle(cycle: Cycle, on: boolean): void
  onToggleLoop(): void
  onSeek(t: number): void
  /** Durante o gesto a tela não vira sozinha. */
  onHold(on: boolean): void
}

type Mode = 'needle' | 'new' | 'move' | 'start' | 'end'
interface Draft { cycle: Cycle; on: boolean }
interface Drag { mode: Mode; id: number; touch: boolean; x0: number; t0: number; from: Cycle | null; at: number; moved: boolean; made: Draft | null }

/** Andar menos que isso é clique. */
const CLICK_PX = 4

// A ponta tem 12 px no mouse; no dedo ela pega a altura da régua (encostar sem arrastar leva a agulha).
const EDGE =
  'absolute top-0 bottom-0 z-[1] w-3 cursor-ew-resize after:absolute after:inset-y-[3px] after:w-0.5 after:rounded-full after:bg-ps-bone/40 after:content-[""] group-data-[on=true]/cycle:after:bg-ps-on-or/60 pointer-coarse:bottom-auto pointer-coarse:h-(--ruler) pointer-coarse:w-9 pointer-coarse:after:top-[3px] pointer-coarse:after:bottom-auto pointer-coarse:after:h-[7px]'

/**
 * A régua. Arrastar nela leva a agulha (tocando, só ao soltar). Em cima fica o ciclo, o trecho que o LOOP
 * repete: no mouse, arrastar na tira marca um trecho novo; as pontas mudam o tamanho e o meio leva ele pra
 * outro lugar, sempre colando no tempo da música. Clicar nele liga e desliga o loop.
 */
export function Ruler(p: RulerProps) {
  const { grid, duration, pps, width, fonts } = p
  const [draft, setDraft] = useState<Draft | null>(null)
  const drag = useRef<Drag | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawn = useRef<number | null>(null)
  useLayoutEffect(() => { drawn.current = null }, [grid, duration, pps, width, fonts])

  usePainter(p.frame, ({ left }) => {
    const c = canvas.current
    if (!c || width <= 0 || drawn.current === left) return
    const w = width + 2 * OVERSCAN
    const h = Math.max(1, (c.parentElement?.offsetHeight ?? 38) - 1)
    const g = canvasAt(c, w, h, pixelRatio())
    if (!g) return
    drawn.current = left
    c.style.transform = `translateX(${left - OVERSCAN}px)`
    drawRuler(g, { grid, duration, pps, width: w, height: h, fromPx: left - OVERSCAN, ink: token('--color-ps-bone'), soft: token('--color-ps-mut'), mono: token('--font-ps-mono') })
  })

  const shown = draft ?? (p.cycle ? { cycle: p.cycle, on: p.loopOn } : null)

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button > 0 || drag.current) return
    const touch = e.pointerType !== 'mouse'
    const el = e.target as Element
    const edge = el.closest('[data-cycle-edge]')?.getAttribute('data-cycle-edge')
    const mode: Mode = edge === 'start' || edge === 'end' ? edge : el.closest('[data-cycle]') ? 'move' : !touch && el.closest('[data-cycle-strip]') ? 'new' : 'needle'
    try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch { /* sem captura, vale enquanto o ponteiro estiver em cima */ }
    const t0 = p.timeAt(e.clientX)
    drag.current = { mode, id: e.pointerId, touch, x0: e.clientX, t0, from: p.cycle, at: t0, moved: false, made: null }
    p.onHold(true)
    if (mode === 'needle' && !p.playing) p.onSeek(t0)
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId || (!d.moved && Math.abs(e.clientX - d.x0) < CLICK_PX)) return
    d.moved = true
    d.at = p.timeAt(e.clientX)
    if (d.mode === 'needle') { if (!p.playing) p.onSeek(d.at); return }
    if (d.mode === 'new') d.made = { cycle: cycleFromDrag(d.t0, d.at, grid, duration), on: true }
    else if (d.from) d.made = { cycle: d.mode === 'move' ? moveCycle(d.from, d.at - d.t0, grid, duration) : resizeCycle(d.from, d.mode, d.at, grid, duration), on: p.loopOn }
    setDraft(d.made)
  }
  const end = (): Drag | null => {
    const d = drag.current
    drag.current = null
    setDraft(null)
    if (d) p.onHold(false)
    return d
  }
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== e.pointerId) return
    const d = end()
    if (!d) return
    if (d.mode === 'needle') { if (p.playing) p.onSeek(d.at); return }
    if (d.made) p.onCycle(d.made.cycle, d.made.on)
    else if (d.mode === 'new' || d.mode === 'move') p.onToggleLoop()
    else if (d.touch) p.onSeek(d.t0)
  }

  return (
    <div
      data-studio-ruler="" className="relative h-(--ruler) cursor-pointer touch-none overflow-hidden border-b border-ps-ink-0 bg-ps-raised"
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={(e) => { if (drag.current?.id === e.pointerId) end() }}
    >
      <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute top-0 left-0" />
      <div data-cycle-strip="" title={DESK_COPY.cycleStrip} className="absolute inset-x-0 top-0 h-3.5 pointer-coarse:pointer-events-none" />
      {shown && (
        <div
          data-cycle="" data-on={shown.on} title={DESK_COPY.cycle}
          style={{ left: `${shown.cycle.start * pps}px`, width: `${Math.max(6, (shown.cycle.end - shown.cycle.start) * pps)}px` }}
          className={cx('group/cycle absolute top-0 h-[13px] cursor-grab rounded-[4px] active:cursor-grabbing', shown.on ? 'bg-ps-or shadow-[0_0_14px_color-mix(in_srgb,var(--color-ps-or)_35%,transparent)]' : 'bg-[color-mix(in_srgb,var(--color-ps-s3)_90%,var(--color-ps-bone))]')}
        >
          <i data-cycle-edge="start" title={DESK_COPY.cycleEdge} className={cx(EDGE, '-left-[3px] after:left-1.5 pointer-coarse:-left-[18px] pointer-coarse:after:left-[21px]')} />
          <i data-cycle-edge="end" title={DESK_COPY.cycleEdge} className={cx(EDGE, '-right-[3px] after:right-1.5 pointer-coarse:-right-[18px] pointer-coarse:after:right-[21px]')} />
        </div>
      )}
    </div>
  )
}
