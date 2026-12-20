import { useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { moveSectionStart, sectionAt, type SectionSpan, type TimelineGrid } from '../../../lib/separation/timeline'
import { sectionColor } from '../../../lib/separation/tracks'
import { cx } from '../../ui'
import { setFlag } from '../../stage/stageDom'
import { usePainter, type DeskFrame } from './deskFrame'
import { textWidth } from './fit'
import { token } from './paint'
import { DESK_COPY } from './studioCopy'

export interface SectionRowProps {
  spans: readonly SectionSpan[]
  grid: TimelineGrid | null
  duration: number
  pps: number
  frame: DeskFrame
  /** As fontes chegaram: as larguras dos nomes são medidas de novo. */
  fonts: boolean
  timeAt(clientX: number): number
  onGo(span: SectionSpan): void
  onMove(id: string, time: number): void
  onHold(on: boolean): void
}

const CLICK_PX = 4
/** Alvo de toque: bloco mais estreito que isso é exceção só na largura (`data-narrow`). */
const TOUCH = 44
/** Folga do nome dentro do bloco: a normal e a justa. */
const PADS = [12, 7] as const

interface Drag { id: string; pointer: number; x0: number; at: number | null }

// O botão tem 44 px de altura (6 px pra cima, por cima da régua, e 6 pra baixo); o bloco desenhado, 26.
const BUTTON = 'group/go absolute inset-x-0 top-1/2 h-ps-touch -translate-y-1/2 focus-visible:outline-none'
const FACE =
  'absolute inset-x-0 top-1/2 flex h-[26px] -translate-y-1/2 items-center overflow-clip rounded-[7px] bg-[color-mix(in_oklab,var(--s)_25%,var(--color-ps-ink-0))] text-left text-[11.5px] font-bold whitespace-nowrap text-[color-mix(in_oklab,var(--s)_62%,var(--color-ps-arm))] inset-ring inset-ring-[color-mix(in_oklab,var(--s)_40%,transparent)] short:h-5 ' +
  'group-hover/go:bg-[color-mix(in_oklab,var(--s)_36%,var(--color-ps-ink-0))] group-focus-visible/go:outline-2 group-focus-visible/go:outline-ps-or ' +
  'group-data-[now=true]/sec:bg-(--s) group-data-[now=true]/sec:text-ps-ink group-data-[now=true]/sec:inset-ring-transparent'
const GRIP =
  'absolute -top-0.5 -bottom-0.5 z-[1] w-3.5 cursor-ew-resize touch-none after:absolute after:inset-y-[9px] after:w-0.5 after:rounded-full after:bg-[color-mix(in_oklab,var(--s)_70%,var(--color-ps-arm))] after:opacity-55 after:content-[""] group-data-[now=true]/sec:after:bg-ps-ink pointer-coarse:w-9'
// No meio da borda com a vizinha; na que começa no zero, dentro do bloco (pra fora é o cabeçalho das faixas).
const GRIP_AT = { edge: '-left-[5px] after:left-2 pointer-coarse:-left-[18px] pointer-coarse:after:left-[21px]', zero: 'left-0 after:left-[3px]' } as const

/**
 * A linha das seções: as marcações da voz guia que dão nome a uma parte. Tocar vai pro começo da parte;
 * arrastar o risco da esquerda muda onde ela começa, colando no tempo e sem passar das vizinhas.
 */
export function SectionRow(p: SectionRowProps) {
  const { spans, grid, duration, pps } = p
  const [draft, setDraft] = useState<{ id: string; start: number } | null>(null)
  const drag = useRef<Drag | null>(null)
  const root = useRef<HTMLDivElement>(null)

  usePainter(p.frame, ({ t }) => {
    const now = sectionAt(spans, t)?.id
    for (const el of root.current?.querySelectorAll<HTMLElement>('[data-section]') ?? []) setFlag(el, 'now', el.dataset.section === now)
  })

  const shown = draft ? spans.map((s, i) => (s.id === draft.id ? { ...s, start: draft.start } : spans[i + 1]?.id === draft.id ? { ...s, end: draft.start } : s)) : spans
  const font = `700 11.5px ${token('--font-ps-sans')}`

  const onDown = (id: string) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button > 0 || drag.current) return
    e.preventDefault()
    try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch { /* sem captura, vale enquanto o ponteiro estiver em cima */ }
    drag.current = { id, pointer: e.pointerId, x0: e.clientX, at: null }
    p.onHold(true)
  }
  const onMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId || (d.at === null && Math.abs(e.clientX - d.x0) < CLICK_PX)) return
    const start = moveSectionStart(spans, d.id, p.timeAt(e.clientX), grid, duration)
    if (start === null) return
    d.at = start
    setDraft({ id: d.id, start })
  }
  const finish = (e: ReactPointerEvent<HTMLElement>, keep: boolean) => {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    drag.current = null
    setDraft(null)
    p.onHold(false)
    if (!keep) return
    const span = spans.find((s) => s.id === d.id)
    if (d.at !== null) p.onMove(d.id, d.at)
    else if (span) p.onGo(span)
  }

  return (
    <div ref={root} data-studio-sections="" className="relative h-(--sections) border-b border-ps-ink-0 bg-ps-ink">
      {shown.map((s) => {
        const width = Math.max(8, (s.end - s.start) * pps - 2)
        const text = textWidth(s.label, font) + 1
        const pad = PADS.find((x) => text + 2 * x <= width)
        return (
          <div key={s.id} data-section={s.id} className="group/sec absolute inset-y-0" style={{ left: `${s.start * pps + 1}px`, width: `${width}px`, '--s': sectionColor(s.label) } as CSSProperties}>
            <button type="button" aria-label={DESK_COPY.goSection(s.label)} title={DESK_COPY.goSection(s.label)} data-narrow={width < TOUCH ? '' : undefined} onClick={() => p.onGo(s)} className={BUTTON}>
              <span className={FACE}>
                {pad !== undefined && <span className="sticky left-(--head)" style={{ paddingInline: pad }}>{s.label}</span>}
              </span>
            </button>
            <i
              data-section-grip="" data-at-zero={s.start > 0 ? undefined : ''} aria-hidden="true" title={DESK_COPY.moveSection(s.label)} className={cx(GRIP, s.start > 0 ? GRIP_AT.edge : GRIP_AT.zero)}
              onPointerDown={onDown(s.id)} onPointerMove={onMove} onPointerUp={(e) => finish(e, true)} onPointerCancel={(e) => finish(e, false)}
            />
          </div>
        )
      })}
    </div>
  )
}
