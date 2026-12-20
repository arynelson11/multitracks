import { useEffect, useRef, useState } from 'react'
import { Download, Loader2, Lock } from 'lucide-react'
import { panText } from '../../../lib/faderScale'
import type { MixState } from '../../../lib/separation/mixEngine'
import type { TrackKind } from '../../../lib/separation/tracks'
import { cx } from '../../ui'
import type { DeskFrame } from './deskFrame'
import { useFit } from './fit'
import { PanDial } from './PanDial'
import { DESK_COPY, dbLabel } from './studioCopy'
import { TrackIcon } from './studioIcons'
import { VolumeRail } from './VolumeRail'

export interface TrackHeaderProps {
  id: string
  label: string
  kind: TrackKind
  mix: MixState
  selected: boolean
  /** Calada: pelo mudo dela ou pelo solo de outra. */
  silenced: boolean
  /** Faixa baixa: tudo continua à mão, em duas linhas justas. */
  low: boolean
  downloadLocked: boolean
  downloading: boolean
  frame: DeskFrame
  readLevel(id: string): number
  onSelect(id: string): void
  onMix(id: string, patch: Partial<MixState>): void
  onDownload(id: string): void
}

/** Quanto tempo o valor do pan fica no lugar do volume. */
const PAN_SHOWN_MS = 900
/** Passos pra caber o nome: menor, sem o desenho, sem o desenho e menor, em duas linhas. */
const NAME_STEPS = 4

// No celular em pé as duas linhas viram uma grade de três: nome e valor; M, S e pan; volume e baixar.
const ROOT =
  'group/head sticky left-0 z-[3] flex w-(--head) shrink-0 flex-col justify-center border-b border-ps-ink-0 pr-3 pl-4 shadow-[inset_-1px_0_var(--color-ps-ink-0),inset_0_1px_0_var(--color-ps-line)] transition-colors duration-100 before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-(--c) before:content-[""] ' +
  'compact:grid compact:grid-cols-[1fr_1fr_32px] compact:content-center compact:items-center compact:gap-x-1.5 compact:pr-2 compact:pl-3'
const NAME =
  'pointer-events-none relative min-w-0 flex-1 overflow-hidden font-bold tracking-[-0.005em] text-ps-bone group-data-[fit=4]/head:whitespace-normal group-data-[fit=4]/head:leading-[1.1] not-group-data-[fit=4]/head:whitespace-nowrap ' +
  'text-[14px] compact:text-[12.5px] group-data-[fit=1]/head:text-[12px] group-data-[fit=3]/head:text-[12px] group-data-[fit=4]/head:text-ps-sm'
const ICON =
  'pointer-events-none relative grid shrink-0 place-items-center bg-[color-mix(in_oklab,var(--c)_15%,var(--color-ps-ink-0))] text-(--c) group-data-[fit=2]/head:hidden group-data-[fit=3]/head:hidden group-data-[fit=4]/head:hidden'
/** O botão tem 33 x 30 px (a exceção do M e S); na faixa baixa o desenho encolhe dentro dele. */
const MS =
  'group/ms pointer-events-auto relative -my-px grid h-8 w-[33px] shrink-0 place-items-center rounded-ps-sm text-[11.5px] font-extrabold select-none focus-visible:outline-2 focus-visible:outline-ps-or compact:row-start-2 compact:my-0 compact:w-full'
const MS_FACE = 'grid w-full place-items-center rounded-ps-sm transition-colors duration-100 compact:h-8'
const MS_OFF = 'bg-ps-s3 text-ps-mut inset-ring inset-ring-ps-line group-hover/ms:text-ps-bone group-data-[selected=true]/head:bg-[color-mix(in_srgb,var(--color-ps-s3)_92%,var(--color-ps-bone))]'
const M_ON = 'bg-ps-mute text-ps-ink shadow-[0_0_12px_color-mix(in_srgb,var(--color-ps-mute)_35%,transparent)]'
const S_ON = 'bg-ps-solo text-ps-ink shadow-[0_0_12px_color-mix(in_srgb,var(--color-ps-solo)_30%,transparent)]'

/**
 * O cabeçalho da faixa, preso à esquerda: desenho, nome, mudo e solo em cima; volume com o nível dentro,
 * o valor, o pan e baixar embaixo. Tudo aparece em qualquer tela. Tocar em qualquer outro lugar dele escolhe
 * a faixa (os atalhos M e S valem pra ela).
 */
export function TrackHeader(p: TrackHeaderProps) {
  const { id, label, mix, low } = p
  const root = useRef<HTMLDivElement>(null)
  useFit(root, NAME_STEPS, `${label}|${low}`)
  const [panShown, setPanShown] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const setPan = (pan: number) => {
    p.onMix(id, { pan })
    setPanShown(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setPanShown(false), PAN_SHOWN_MS)
  }
  const face = low ? 'h-[25px]' : 'h-[30px]'
  const dim = p.silenced && 'opacity-50'
  return (
    <div ref={root} data-track-header={id} data-selected={p.selected} className={cx(ROOT, p.selected ? 'bg-ps-s3' : 'bg-ps-s1', low ? 'gap-[3px]' : 'gap-[9px] compact:gap-[7px]')}>
      <button
        type="button" data-track-pick="" aria-label={DESK_COPY.pick(label)} aria-pressed={p.selected} onClick={() => p.onSelect(id)}
        className="absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or"
      />
      <div className="pointer-events-none relative flex items-center gap-2.5 compact:contents">
        <span className="flex min-w-0 flex-1 items-center gap-2.5 compact:col-span-2 compact:gap-1.5">
          <span className={cx(ICON, low ? 'size-[26px] rounded-[7px]' : 'size-[34px] rounded-[9px] compact:size-[22px] compact:rounded-ps-xs')}>
            <TrackIcon kind={p.kind} className={low ? 'size-4' : 'size-5 compact:size-3.5'} />
          </span>
          <span data-fit-text="" className={cx(NAME, low ? 'max-h-[26px] text-[13px]' : 'max-h-[34px] compact:max-h-[22px]', dim)}>{label}</span>
        </span>
        <span className="flex shrink-0 gap-1 compact:contents">
          <button type="button" data-touch-exception="ms" aria-pressed={mix.muted} aria-label={DESK_COPY.mute(label)} title={DESK_COPY.muteTitle} onClick={() => p.onMix(id, { muted: !mix.muted })} className={MS}>
            <span className={cx(MS_FACE, face, mix.muted ? M_ON : MS_OFF)}>M</span>
          </button>
          <button type="button" data-touch-exception="ms" aria-pressed={mix.soloed} aria-label={DESK_COPY.solo(label)} title={DESK_COPY.soloTitle} onClick={() => p.onMix(id, { soloed: !mix.soloed })} className={MS}>
            <span className={cx(MS_FACE, face, mix.soloed ? S_ON : MS_OFF)}>S</span>
          </button>
        </span>
      </div>
      <div className="pointer-events-none relative flex items-center gap-2 *:pointer-events-auto compact:contents">
        <VolumeRail label={DESK_COPY.volume(label)} gain={mix.volume} readLevel={() => p.readLevel(id)} frame={p.frame} onChange={(volume) => p.onMix(id, { volume })} className={cx('min-w-0 flex-1 compact:col-span-2 compact:row-start-3', low ? 'h-[25px]' : 'h-7', dim)} />
        <span data-track-value="" aria-hidden="true" className={cx('ps-num pointer-events-none! relative w-[34px] shrink-0 text-right text-ps-sm leading-none font-medium text-ps-mut compact:col-start-3 compact:row-start-1 compact:w-auto compact:text-center', dim)}>{panShown ? panText(mix.pan) : dbLabel(mix.volume)}</span>
        <PanDial label={DESK_COPY.pan(label)} pan={mix.pan} onChange={setPan} className={cx('compact:col-start-3 compact:row-start-2', low ? 'size-[25px]' : 'size-8 p-0.5', dim)} />
        <button
          type="button" data-track-download="" aria-label={p.downloading ? DESK_COPY.downloading(label) : DESK_COPY.downloadTrack(label)} aria-busy={p.downloading || undefined}
          title={p.downloadLocked ? DESK_COPY.downloadLocked : DESK_COPY.downloadTrack(label)} disabled={p.downloading} onClick={() => p.onDownload(id)}
          className={cx('group/dl relative -mx-2 grid size-ps-touch shrink-0 place-items-center text-ps-mut focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ps-or compact:col-start-3 compact:row-start-3 compact:-mx-1.5', low ? '-my-[9.5px]' : '-my-2')}
        >
          <span className={cx('grid w-7 place-items-center rounded-[7px] group-hover/dl:bg-ps-s3 group-hover/dl:text-ps-bone', low ? 'h-[25px]' : 'h-7')}>
            {p.downloading ? <Loader2 aria-hidden="true" className="size-[15px] animate-spin motion-reduce:animate-none" />
              : p.downloadLocked ? <Lock aria-hidden="true" className="size-3.5" /> : <Download aria-hidden="true" className="size-[15px]" />}
          </span>
        </button>
      </div>
    </div>
  )
}
