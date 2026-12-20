import { useRef } from 'react'
import { barBeatAt, clockText, positionText, sectionAt, type SectionSpan, type TimelineGrid } from '../../../lib/separation/timeline'
import { sectionColor } from '../../../lib/separation/tracks'
import { cx } from '../../ui'
import { setFlag, setText } from '../../stage/stageDom'
import { usePainter, type DeskFrame } from './deskFrame'
import { DESK_COPY } from './studioCopy'

export interface DeskDisplayProps {
  grid: TimelineGrid | null
  spans: readonly SectionSpan[]
  /** Tempos do compasso escolhido (as luzes). */
  beats: number
  /** Nulo enquanto ninguém sabe o BPM. */
  bpm: string | null
  meter: string
  songKey: string
  keyOpen: boolean
  frame: DeskFrame
  onBpm(): void
  onKey(): void
}

const CELL = 'flex min-w-0 flex-col items-center justify-center gap-[5px] px-[13px] max-[1280px]:w-auto max-[1280px]:flex-1 max-[900px]:px-2 compact:px-1 short:flex-none short:px-2.5 short:max-[700px]:px-2'
const LINE = 'border-l border-ps-line'
const SMALL = 'text-ps-micro leading-none font-bold tracking-[0.08em] whitespace-nowrap text-ps-mut max-[380px]:tracking-[0.02em]'
const NUMBER = 'ps-num text-[17px] leading-none font-bold tracking-[-0.02em] text-ps-bone short:text-[15px]'
const BUTTON = 'min-w-ps-touch hover:bg-ps-line focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or'

/**
 * O visor: posição em compasso e tempo, o relógio, as luzes dos tempos com a seção, o BPM e o tom. Os três
 * primeiros são escritos a cada quadro, direto no DOM. Sem a grade da música a posição fica em traço. Com o
 * celular deitado o relógio vai pra baixo da posição, e sobra lugar pro tom.
 */
export function DeskDisplay(p: DeskDisplayProps) {
  const { grid, spans, beats } = p
  const position = useRef<HTMLElement>(null)
  const time = useRef<HTMLElement>(null)
  const under = useRef<HTMLElement>(null)
  const lights = useRef<HTMLSpanElement>(null)
  const section = useRef<HTMLElement>(null)

  usePainter(p.frame, ({ t }) => {
    if (!position.current || !time.current || !under.current || !lights.current || !section.current) return
    setText(position.current, positionText(t, grid))
    const clock = clockText(t)
    setText(time.current, clock)
    setText(under.current, clock)
    const beat = grid ? barBeatAt(t, grid).beat : 0
    ;[...lights.current.children].forEach((el, i) => {
      setFlag(el as HTMLElement, 'now', i + 1 === beat)
      setFlag(el as HTMLElement, 'past', i + 1 < beat)
    })
    const now = sectionAt(spans, t)
    setText(section.current, now ? now.label.toUpperCase() : DESK_COPY.noSection)
    const color = now ? sectionColor(now.label) : ''
    if (section.current.style.getPropertyValue('--s') !== color) section.current.style.setProperty('--s', color)
  })

  return (
    <div
      role="group" aria-label={DESK_COPY.display} data-studio-display=""
      className="flex h-14 items-stretch rounded-[13px] bg-ps-ink-0 shadow-[inset_0_3px_10px_color-mix(in_srgb,var(--color-ps-ink-0)_70%,transparent),0_1px_0_var(--color-ps-line)] inset-ring inset-ring-ps-line-2 max-[1280px]:flex-1 compact:h-12 short:h-ps-touch short:flex-none"
    >
      <div className={cx(CELL, 'w-[92px] short:w-[74px] short:gap-1')}>
        <b ref={position} data-display-position="" className="ps-num text-[25px] leading-none font-extrabold tracking-[-0.02em] text-ps-bone compact:text-[21px] max-[350px]:text-[17px] short:text-[19px]" />
        <small className={cx(SMALL, 'short:hidden')}>{DESK_COPY.position}</small>
        <small ref={under} data-display-time="deitado" className="ps-num hidden text-ps-sm leading-none font-semibold whitespace-nowrap text-ps-mut short:block" />
      </div>
      <div className={cx(CELL, LINE, 'w-[92px] short:hidden')}>
        <b ref={time} data-display-time="" className={cx(NUMBER, 'compact:text-[15px] max-[350px]:text-[13px]')} />
        <small className={SMALL}>{DESK_COPY.time}</small>
      </div>
      <div className={cx(CELL, LINE, 'w-28 max-[1280px]:flex-[1.3] compact:flex-[1.2] short:w-[92px] short:flex-none short:max-[730px]:hidden')}>
        <span ref={lights} data-display-lights="" aria-hidden="true" className="flex h-[17px] w-full items-center justify-center gap-1">
          {Array.from({ length: beats }, (_, i) => (
            <i key={i} className="h-[7px] max-w-[15px] min-w-0 flex-1 rounded-[2px] bg-ps-s3 data-[now=true]:bg-ps-bone data-[past=true]:bg-ps-dim first:data-[now=true]:bg-ps-or first:data-[now=true]:shadow-[0_0_10px_color-mix(in_srgb,var(--color-ps-or)_60%,transparent)]" />
          ))}
        </span>
        <small ref={section} data-display-section="" className="max-w-full text-center text-ps-micro leading-none font-bold tracking-[0.08em] text-balance text-[color-mix(in_srgb,var(--s,var(--color-ps-mut))_75%,var(--color-ps-arm))] max-[380px]:tracking-[0.02em]" />
      </div>
      <button type="button" data-display-bpm="" title={DESK_COPY.bpmTitle} aria-label={`${DESK_COPY.bpm} ${p.bpm ?? '–'} ${p.meter}. ${DESK_COPY.bpmTitle}`} onClick={p.onBpm} className={cx(CELL, LINE, BUTTON)}>
        <b className={NUMBER}>{p.bpm ?? '–'}</b>
        <small className={cx(SMALL, 'compact:tracking-[0.02em]')}>{DESK_COPY.bpm}<span data-display-meter="" className="ml-1.5 text-ps-bone compact:ml-1">{p.meter}</span></small>
      </button>
      {/* O KeyPicker abre ancorado neste botão. */}
      <button
        type="button" data-key-button="" aria-haspopup="dialog" aria-expanded={p.keyOpen} title={DESK_COPY.keyTitle} aria-label={`${DESK_COPY.key} ${p.songKey}. ${DESK_COPY.keyTitle}`} onClick={p.onKey}
        className={cx(CELL, LINE, BUTTON, 'rounded-r-[13px] compact:flex-[0.8]')}
      >
        <b className={NUMBER}>{p.songKey}</b>
        <small className={SMALL}>{DESK_COPY.key}</small>
      </button>
    </div>
  )
}
