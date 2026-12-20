import { useEffect, useLayoutEffect, useRef } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { dragPan, panText, stepPan } from '../../../lib/faderScale'
import { cx } from '../../ui'
import { DESK_COPY } from './studioCopy'

export interface PanDialProps { label: string; /** De −1 (esquerda) a 1 (direita). */ pan: number; onChange(pan: number): void; className?: string }

/** Giro pra cada lado, o passo das setas e quanto a roda precisa andar pra dar um passo. */
const SWEEP = 135
const STEP = 0.05
const WHEEL_STEP_PX = 50
const KEYS: Partial<Record<string, number>> = { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP }

/** Ponto do círculo de raio `r`, `deg` graus a partir do topo. */
const at = (deg: number, r: number): string => {
  const a = ((deg - 90) * Math.PI) / 180
  return `${(14 + r * Math.cos(a)).toFixed(2)} ${(14 + r * Math.sin(a)).toFixed(2)}`
}
const ROOT =
  'group/pan relative grid shrink-0 cursor-ns-resize touch-none place-items-center rounded-full select-none before:absolute before:-inset-1.5 before:content-[""] focus-visible:outline-2 focus-visible:outline-ps-or'

/**
 * O pan no cabeçalho da faixa: o botão giratório do palco (PanKnob), sem o valor do lado (ele aparece no
 * lugar do volume enquanto muda). Arrasta na vertical, sobe pra direita; dois cliques centralizam.
 */
export function PanDial({ label, pan, onChange, className }: PanDialProps) {
  const root = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; y0: number; p0: number } | null>(null)
  const turned = useRef(0)
  const live = useRef({ pan, onChange })
  useLayoutEffect(() => { live.current = { pan, onChange } })

  // O React registra a roda como passiva, e aqui ela não pode rolar a lista.
  useEffect(() => {
    const el = root.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return
      e.preventDefault()
      turned.current -= e.deltaY
      const steps = Math.trunc(turned.current / WHEEL_STEP_PX)
      if (steps === 0) return
      turned.current -= steps * WHEEL_STEP_PX
      live.current.onChange(stepPan(live.current.pan, steps * STEP))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return
    try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch { /* sem captura, vale enquanto o ponteiro estiver em cima */ }
    drag.current = { id: e.pointerId, y0: e.clientY, p0: pan }
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const next = dragPan(d.p0, d.y0 - e.clientY)
    if (next !== pan) onChange(next)
  }
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = KEYS[e.key]
    if (step === undefined || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    onChange(stepPan(pan, step))
  }

  const a = pan * SWEEP
  const text = panText(pan)
  return (
    <div
      ref={root} role="slider" tabIndex={0} aria-label={label} title={DESK_COPY.panTitle}
      aria-valuemin={-100} aria-valuemax={100} aria-valuenow={Math.round(pan * 100)} aria-valuetext={text}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
      onDoubleClick={() => onChange(0)} onKeyDown={onKeyDown}
      className={cx(ROOT, className)}
    >
      <svg viewBox="0 0 28 28" aria-hidden="true" focusable="false" className="size-full overflow-visible" fill="none" strokeLinecap="round">
        <circle cx="14" cy="14" r="7.2" strokeWidth="1" className="fill-ps-s3 stroke-ps-line-2 group-hover/pan:stroke-ps-line-3" />
        <path d={`M${at(-SWEEP, 10.5)} A10.5 10.5 0 1 1 ${at(SWEEP, 10.5)}`} strokeWidth="2.5" className="stroke-ps-line-2" />
        {Math.abs(a) >= 1 && <path data-pan-arc="" d={`M${at(0, 10.5)} A10.5 10.5 0 0 ${a > 0 ? 1 : 0} ${at(a, 10.5)}`} strokeWidth="2.5" className="stroke-(--c)" />}
        <path d={`M${at(a, 1.5)} L${at(a, 6)}`} strokeWidth="2" className="stroke-ps-bone" />
      </svg>
    </div>
  )
}
