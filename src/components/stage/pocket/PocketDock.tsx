import { useLayoutEffect, useRef, useState } from 'react'
import { dbText } from '../../../lib/faderScale'
import { isSelfLoop } from '../../../lib/sectionArm'
import type { StageActions, StageClock, StageView } from '../../../lib/stageContracts'
import { DeskFrame } from '../../separation/studio/deskFrame'
import { VolumeRail } from '../../separation/studio/VolumeRail'
import { cx } from '../../ui'
import { PlayButton } from '../PlayButton'
import type { StagePulse } from '../PlayButton'
import { setText } from '../stageDom'
import { StartButton, TransportButton } from '../TransportButtons'
import { useFrame } from '../useFrame'

export interface PocketDockProps {
  view: Pick<StageView, 'song' | 'sections' | 'isPlaying' | 'isCountingIn' | 'precount' | 'click' | 'intent' | 'currentSection' | 'gates' | 'master'>
  actions: Pick<StageActions, 'togglePlay' | 'goToStart' | 'toggleClick' | 'toggleLoop' | 'togglePrecount' | 'prevSong' | 'nextSong' | 'setMasterVolume' | 'toggleMasterMute'>
  clock: StageClock
  pulse: StagePulse | null
  className?: string
}

const NO_CLICK = 'Esta música não tem canal de click'
const NO_SECTIONS = 'Esta música ainda não tem seções. Marque no EDITAR.'

function clockText(t: number): string {
  const s = Number.isFinite(t) && t > 0 ? Math.floor(t) : 0
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * O pé do palco de bolso, igual em toda aba: a linha da música com as cores das seções, o tempo, o PRINCIPAL com
 * o nível dentro e o mudo geral, e o transporte inteiro, com o Play no meio. Duas linhas no celular em pé; uma só
 * no deitado, no iPad e na janela larga.
 */
export function PocketDock({ view, actions, clock, pulse, className }: PocketDockProps) {
  const { song, sections, isPlaying, intent, currentSection, click, precount, gates, master } = view
  const duration = song?.duration ?? 0
  const time = useRef<HTMLSpanElement>(null)
  const rest = useRef<HTMLSpanElement>(null)
  const [frame] = useState(() => new DeskFrame())
  const paint = () => {
    const t = clock.position()
    if (time.current) setText(time.current, clockText(t))
    const f = duration > 0 ? Math.min(1, Math.max(0, t / duration)) : 0
    const v = `scaleX(${(1 - f).toFixed(4)})`
    if (rest.current && rest.current.style.transform !== v) rest.current.style.transform = v
    frame.run({ t, playing: isPlaying, left: 0 })
  }
  useLayoutEffect(paint)
  useFrame(paint)

  const hasClick = click.channelId !== null
  const noSections = gates.sections && sections.length === 0
  return (
    <footer
      data-pocket-dock="" aria-label="Transporte"
      className={cx('relative flex flex-col gap-1.5 bg-ps-ink-0 px-2 pt-2.5 pb-[max(8px,env(safe-area-inset-bottom))] low:gap-1 low:pt-2 low:pb-[max(6px,env(safe-area-inset-bottom))] max-[349px]:px-1 sm:flex-row sm:items-center sm:gap-3 sm:px-3 short:pt-2 short:pb-[max(4px,env(safe-area-inset-bottom))]', className)}
    >
      {/* A linha da música: cada seção na cor dela; o que falta ouvir fica escurecido. */}
      <span aria-hidden="true" data-pocket-line="" className="absolute inset-x-0 top-0 h-1 overflow-hidden bg-ps-line-3">
        {duration > 0 && sections.map((s) => (
          <i key={s.index} style={{ left: `${(s.start / duration) * 100}%`, width: `${((s.end - s.start) / duration) * 100}%`, backgroundColor: s.color }} className="absolute inset-y-0 border-r border-ps-ink-0" />
        ))}
        <span ref={rest} className="absolute inset-0 origin-right bg-ps-ink-0/75" />
      </span>

      <div className="flex min-w-0 items-center gap-3 px-1 sm:contents">
        <div data-pocket-time="" className="flex shrink-0 items-baseline gap-1.5 sm:w-[52px] sm:flex-col sm:gap-1">
          <span ref={time} className="ps-num text-[19px] leading-none font-bold text-ps-bone" />
          <span className="ps-num text-ps-sm leading-none text-ps-mut"><span className="sm:hidden">/ </span>{clockText(duration)}</span>
        </div>
        <div role="group" aria-label="PRINCIPAL" data-pocket-master="" className="flex min-w-0 flex-1 items-center gap-2.5 sm:order-last">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:flex-col sm:items-stretch sm:gap-1">
            <span className="flex shrink-0 items-baseline justify-between gap-2">
              <span className="text-ps-micro leading-none font-extrabold tracking-[0.08em] text-ps-or">PRINCIPAL</span>
              <span aria-hidden="true" className="ps-num hidden text-ps-sm leading-none text-ps-mut sm:inline">{dbText(master.volume)}</span>
            </span>
            <VolumeRail
              label="Volume principal" gain={master.volume} frame={frame} onChange={actions.setMasterVolume}
              readLevel={() => { const { l, r } = clock.masterLevels(); return master.muted ? 0 : Math.max(l, r) }}
              className={cx('h-7 min-w-0 flex-1 sm:w-full sm:flex-none', master.muted && 'opacity-50')}
            />
          </div>
          <button
            type="button" aria-label="Mudo geral" title="Mudo geral" aria-pressed={master.muted} onClick={actions.toggleMasterMute}
            className="-my-1 grid size-ps-touch shrink-0 low:-my-1.5 place-items-center rounded-ps-lg select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or"
          >
            <span className={cx('grid size-9 place-items-center rounded-ps-md text-ps-sm font-extrabold', master.muted ? 'bg-ps-mute text-ps-ink shadow-[0_0_12px_color-mix(in_srgb,var(--color-ps-mute)_45%,transparent)]' : 'bg-ps-s2 text-ps-mut inset-ring inset-ring-ps-line')}>M</span>
          </button>
        </div>
      </div>

      <div data-pocket-transport="" className="flex items-center gap-[3px] max-[369px]:gap-0.5 sm:shrink-0 sm:gap-1.5 sm:[&>button]:min-w-[50px] min-[1000px]:gap-2 min-[1000px]:[&>button]:min-w-[60px]">
        <TransportButton size="bolso" icon="metro" label="CLICK" toggle on={hasClick && click.on} disabled={!hasClick} title={hasClick ? 'Liga e desliga o canal de click' : NO_CLICK} onClick={actions.toggleClick} />
        <StartButton size="bolso" isPlaying={isPlaying} sectionCount={sections.length} gates={gates} onStart={actions.goToStart} />
        <TransportButton size="bolso" icon="prev" label="" aria-label="Música anterior" title={song?.prevName ? `Anterior: ${song.prevName}` : 'Volta pro começo da música'} disabled={song === null} onClick={actions.prevSong} />
        <span className="flex shrink-0 px-0.5 max-[369px]:px-0 [&>button]:size-[58px] low:[&>button]:size-[52px] max-[349px]:[&>button]:size-[50px] short:[&>button]:size-[50px]">
          <PlayButton isPlaying={isPlaying} isCountingIn={view.isCountingIn} precountTimes={precount.times} pulse={pulse} clock={clock} onToggle={actions.togglePlay} />
        </span>
        <TransportButton size="bolso" icon="next" label="" aria-label="Próxima música" title={song?.nextName ? `Próxima: ${song.nextName}` : 'Fim do repertório'} disabled={!song?.nextName} onClick={actions.nextSong} />
        <TransportButton size="bolso" icon="loop" label="LOOP" toggle on={isSelfLoop(intent, currentSection)} disabled={noSections} title={noSections ? NO_SECTIONS : 'Repete a seção atual sem parar'} onClick={actions.toggleLoop} />
        <TransportButton
          size="bolso" data-tour="precontagem" icon="count" label={`PRÉ ${precount.beats}`} aria-label={`Pré-contagem de ${precount.beats} ${precount.beats === 1 ? 'tempo' : 'tempos'}`} toggle on={precount.enabled}
          title="Pré-contagem antes de começar a tocar (os tempos ficam em SEÇÕES)" onClick={actions.togglePrecount}
        />
      </div>
    </footer>
  )
}
