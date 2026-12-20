import type { CSSProperties } from 'react'
import { Loader2 } from 'lucide-react'
import { cx } from '../../ui'
import { Icon } from '../../stage/icons'
import type { IconName } from '../../stage/iconNames'
import type { StudioTool } from './contracts'
import { DESK_COPY } from './studioCopy'

export interface TransportButtonProps {
  icon: IconName | React.ReactNode
  /** O que está escrito embaixo do desenho. */
  text: string
  label: string
  title: string
  pressed?: boolean
  busy?: boolean
  disabled?: boolean
  /** `barra`: em cima, com caixa. `baixo`: a barra do celular, sem caixa. */
  place: 'barra' | 'baixo'
  /** Abre uma ferramenta: o foco volta pra ele quando ela fecha. */
  tool?: StudioTool
  onPress(): void
}

const BASE =
  'flex flex-col items-center justify-center gap-[5px] rounded-ps-lg select-none transition-[background-color,box-shadow,color,scale] duration-150 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or disabled:pointer-events-none disabled:opacity-35'
const PLACES = {
  barra: 'h-[54px] min-w-[58px] px-2 max-[1100px]:min-w-[50px] short:size-ps-touch short:min-w-ps-touch short:px-0',
  baixo: 'h-[50px] min-w-ps-touch px-1',
} as const
const ON = 'bg-ps-or-soft text-ps-or inset-ring inset-ring-ps-or-line'
const OFF = { barra: 'bg-ps-s1 text-ps-bone inset-ring inset-ring-ps-line hover:inset-ring-ps-line-2', baixo: 'text-ps-bone' } as const

/** COMEÇO, LOOP, CLICK e, no celular, GUIA e BAIXAR: desenho em cima, nome embaixo. */
export function TransportButton({ icon, text, label, title, pressed, busy = false, disabled, place, tool, onPress }: TransportButtonProps) {
  return (
    <button type="button" data-tool-button={tool} aria-label={label} title={title} aria-pressed={pressed} aria-busy={busy || undefined} disabled={disabled} onClick={onPress} className={cx(BASE, PLACES[place], pressed ? ON : OFF[place])}>
      {busy ? <Loader2 aria-hidden="true" className="size-5 animate-spin motion-reduce:animate-none" /> : typeof icon === 'string' ? <Icon name={icon as IconName} /> : icon}
      <span aria-hidden="true" className={cx('text-ps-micro leading-none font-bold tracking-[0.08em] max-[380px]:tracking-[0.02em]', pressed ? 'text-ps-or' : 'text-ps-mut', place === 'barra' && 'short:hidden')}>{text}</span>
    </button>
  )
}

export interface DeskPlayProps {
  playing: boolean
  /** Tocar foi pedido e nenhuma faixa chegou ainda. */
  waiting: boolean
  /** Quanto do áudio já chegou, de 0 a 1: enquanto falta, o anel do Play enche. */
  progress: number
  place: 'barra' | 'baixo'
  onToggle(): void
}

const PLAY =
  'relative grid shrink-0 place-items-center rounded-full select-none transition-[background-color,box-shadow,color,scale] duration-100 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or'
const PLAYING = 'bg-ps-or text-ps-on-or shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-ps-or)_14%,transparent),0_0_24px_color-mix(in_srgb,var(--color-ps-or)_28%,transparent)]'
const RING =
  'before:absolute before:inset-0 before:rounded-full before:bg-[conic-gradient(var(--color-ps-or)_calc(var(--p)*1%),transparent_0)] before:[mask:radial-gradient(farthest-side,transparent_calc(100%-2px),var(--color-ps-ink)_calc(100%-2px))] before:content-[""]'

/** Tocar e pausar: vazado parado, cheio tocando, como no palco. */
export function DeskPlay({ playing, waiting, progress, place, onToggle }: DeskPlayProps) {
  const loading = progress < 1 && !playing
  return (
    <button
      type="button" data-studio-play={place} aria-label={playing || waiting ? DESK_COPY.pause : DESK_COPY.play} title={DESK_COPY.playTitle} aria-busy={waiting || undefined} onClick={onToggle}
      style={{ '--p': Math.round(progress * 100) } as CSSProperties}
      className={cx(PLAY, place === 'barra' ? 'mx-1 size-14 short:mx-0.5 short:size-ps-touch' : 'size-[52px]', playing ? PLAYING : cx('bg-ps-or/8 text-ps-or inset-ring-2', loading ? cx('inset-ring-ps-s3', RING) : 'inset-ring-ps-or'))}
    >
      <Icon name={playing ? 'pause' : 'mark'} className={cx('size-[26px]', place === 'barra' && 'short:size-[21px]', waiting && 'animate-ps-blink motion-reduce:animate-none')} />
    </button>
  )
}
