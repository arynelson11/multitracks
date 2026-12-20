import { useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { FAMILY_COLOR } from '../../../lib/channelNames'
import { moveCue, type TimelineGrid } from '../../../lib/separation/timeline'
import { textWidth } from './fit'
import { token } from './paint'
import { DESK_COPY } from './studioCopy'

export interface DynamicsRowProps {
  /** As falas que não são seção (dinâmicas e contagem), em ordem de tempo. */
  cues: readonly { id: string; time: number; label: string }[]
  grid: TimelineGrid | null
  duration: number
  pps: number
  /** As fontes chegaram: as larguras dos nomes são medidas de novo. */
  fonts: boolean
  timeAt(clientX: number): number
  onGo(time: number): void
  onMove(id: string, time: number): void
  onHold(on: boolean): void
}

const DRAG_PX = 4
/** Alvo de toque: mais estreito que isso é exceção só na largura (`data-narrow`). */
const TOUCH = 44
/** Folga do nome dos dois lados, e a marca de quem não tem lugar pro nome. */
const PAD = 8
const MARK = 10

interface Drag { id: string; pointer: number; x0: number; at: number | null }

// O `!` do toque: o index.css dá `manipulation` a todo botão, e a tela rolaria no lugar de arrastar.
const FLAG = 'group/dyn absolute top-1/2 h-ps-touch -translate-y-1/2 cursor-ew-resize touch-none! focus-visible:z-[1] focus-visible:outline-none'
const FACE =
  'absolute inset-x-0 top-1/2 flex h-[22px] -translate-y-1/2 items-center rounded-r-[6px] border-l-2 border-(--g) bg-[color-mix(in_oklab,var(--g)_24%,var(--color-ps-ink-0))] text-ps-sm leading-none font-bold whitespace-nowrap text-[color-mix(in_oklab,var(--g)_50%,var(--color-ps-arm))] ' +
  'group-hover/dyn:bg-[color-mix(in_oklab,var(--g)_38%,var(--color-ps-ink-0))] group-focus-visible/dyn:outline-2 group-focus-visible/dyn:outline-ps-or short:h-5'

/**
 * A linha das dinâmicas e da contagem: cada fala da voz guia que não é seção, no lugar dela. Tocar vai pra
 * lá; arrastar muda o tempo, colando no tempo da música. A que não tem lugar pro nome vira só a marca.
 */
export function DynamicsRow({ cues, grid, duration, pps, timeAt, onGo, onMove, onHold }: DynamicsRowProps) {
  const [draft, setDraft] = useState<{ id: string; time: number } | null>(null)
  const drag = useRef<Drag | null>(null)
  /** Arrastou: o clique que o navegador manda ao soltar não leva a agulha. */
  const dragged = useRef(false)

  const onDown = (id: string) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button > 0 || drag.current) return
    dragged.current = false
    try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch { /* sem captura, vale enquanto o ponteiro estiver em cima */ }
    drag.current = { id, pointer: e.pointerId, x0: e.clientX, at: null }
    onHold(true)
  }
  const onDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId || (d.at === null && Math.abs(e.clientX - d.x0) < DRAG_PX)) return
    d.at = moveCue(timeAt(e.clientX), grid, duration)
    setDraft({ id: d.id, time: d.at })
  }
  const finish = (e: ReactPointerEvent<HTMLElement>, keep: boolean) => {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    drag.current = null
    setDraft(null)
    onHold(false)
    dragged.current = d.at !== null
    if (keep && d.at !== null) onMove(d.id, d.at)
  }

  const shown = draft ? cues.map((c) => (c.id === draft.id ? { ...c, time: draft.time } : c)) : cues
  const font = `700 11px ${token('--font-ps-sans')}`
  return (
    <div data-studio-dynamics="" style={{ '--g': FAMILY_COLOR.guia } as CSSProperties} className="relative h-(--dyn) border-b border-ps-ink-0 bg-ps-ink">
      {shown.map((c) => {
        const next = shown.reduce((min, o) => (o !== c && o.time > c.time && o.time < min ? o.time : min), duration)
        const wide = Math.ceil(textWidth(c.label, font)) + 2 * PAD + 2
        const named = wide <= (next - c.time) * pps
        const width = named ? wide : MARK
        return (
          <button
            key={c.id} type="button" data-dynamic={c.id} data-narrow={width < TOUCH ? '' : undefined} aria-label={DESK_COPY.goSection(c.label)} title={DESK_COPY.dynamicTitle(c.label)}
            style={{ left: `${c.time * pps}px`, width: `${width}px` }} className={FLAG}
            onPointerDown={onDown(c.id)} onPointerMove={onDrag} onPointerUp={(e) => finish(e, true)} onPointerCancel={(e) => finish(e, false)}
            onClick={() => { if (dragged.current) dragged.current = false; else onGo(c.time) }}
          >
            <span className={FACE} style={named ? { paddingInline: PAD } : undefined}>{named ? c.label : ''}</span>
          </button>
        )
      })}
    </div>
  )
}
