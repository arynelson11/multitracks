import type React from 'react'
import type { FollowerState } from '../../hooks/useLiveSync'
import { formatBpm } from '../../lib/beatGrid'
import { Led, cx } from '../ui'
import { Icon } from '../stage/icons'
import { PlayButton } from '../stage/PlayButton'
import { FitText } from './FitText'
import { clockText, playedKey, songLabel } from './format'
import type { SendCommand } from './types'

export interface FollowerFooterProps {
  state: FollowerState; sendCommand: SendCommand
  onOpenMixer(): void; onOpenPads(): void
  className?: string
}

const NEXT_PX = [15, 14, 12.5] as const
/** O Play do palco sem o anel do pulso: o click é do computador, e a rede atrasaria o anel. */
const NO_CLOCK = { heardNow: () => 0, position: () => 0 }
const NO_PRECOUNT: number[] = []

// Os botões do transporte do palco: ícone em cima e rótulo embaixo, 56 px de altura.
const TOOL =
  'relative flex min-h-14 shrink-0 flex-col items-center justify-center gap-1.5 rounded-ps-lg bg-ps-s1 text-ps-bone inset-ring inset-ring-ps-line select-none transition-[background-color,transform] duration-150 active:scale-[0.96] active:bg-ps-s2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or short:min-h-12'
const TOOL_LABEL = 'text-ps-label leading-none font-bold tracking-[0.1em] text-ps-mut'
// Abaixo de 360 px (iPhone SE antigo) os cinco botões estreitam, senão o PADS passava da borda.
const SKIP = cx(TOOL, 'min-w-[54px] max-[359px]:min-w-[46px]')

/**
 * Rodapé do celular da banda: o estado, o tempo e a próxima música pra todo mundo; pra quem controla, o
 * transporte do palco (anterior, play e próxima) com o MIXER e os PADS. Deitado, tudo numa linha.
 */
export function FollowerFooter({ state, sendCommand, onOpenMixer, onOpenPads, className }: FollowerFooterProps) {
  const isLast = state.songName !== null && state.setlist.length > 0 && state.activeIndex >= state.setlist.length - 1
  return (
    <footer
      className={cx(
        'flex flex-col gap-2 border-t border-ps-line bg-ps-ink-0 pt-2 pr-[max(12px,env(safe-area-inset-right))] pb-[max(8px,env(safe-area-inset-bottom))] pl-[max(12px,env(safe-area-inset-left))] short:flex-row short:items-center short:gap-4 short:pt-1 short:pb-[max(4px,env(safe-area-inset-bottom))]',
        className,
      )}
    >
      <div className="mx-auto flex min-h-11 w-full max-w-3xl min-w-0 flex-1 items-center gap-3 short:mx-0 short:max-w-none">
        <div className="flex min-w-[76px] shrink-0 flex-col gap-1.5">
          <span className={cx('flex items-center gap-1.5 text-ps-micro leading-none font-extrabold tracking-[0.12em]', state.isPlaying ? 'text-ps-or' : 'text-ps-mut')}>
            <Led state={state.isPlaying ? 'on' : 'off'} size="sm" />
            {state.isPlaying ? 'TOCANDO' : 'PAUSADO'}
          </span>
          <span className="ps-num text-[20px] leading-none font-bold text-ps-bone">{clockText(state.currentTime)}</span>
        </div>
        {(state.nextSong || isLast) && (
          <>
            <span aria-hidden="true" className="h-8 w-px shrink-0 bg-ps-line" />
            {state.nextSong
              ? <NextSong next={state.nextSong} />
              : <span className="text-ps-base leading-tight font-semibold text-ps-mut">Fim do repertório</span>}
          </>
        )}
      </div>
      {state.controlEnabled && (
        <div className="mx-auto flex w-full max-w-md shrink-0 items-center justify-between gap-2 max-[359px]:gap-1 short:mx-0 short:w-auto">
          {state.channels.length > 0 ? (
            <ToolButton title="Mixer" label="MIXER" icon="sliders" onClick={onOpenMixer} />
          ) : (
            // Sem canais não há mixer: o lugar fica, pra o Play não sair do meio.
            <span aria-hidden="true" className="w-[62px] short:hidden" />
          )}
          <button type="button" title="Música anterior" aria-label="Música anterior" onClick={() => sendCommand('prev')} className={SKIP}><Icon name="prev" className="size-6" /></button>
          <span className="flex shrink-0 max-[359px]:[&>button]:size-[58px] short:[&>button]:size-[54px]">
            <PlayButton isPlaying={state.isPlaying} isCountingIn={false} precountTimes={NO_PRECOUNT} pulse={null} clock={NO_CLOCK} onToggle={() => sendCommand('toggle-play')} />
          </span>
          <button type="button" title="Próxima música" aria-label="Próxima música" onClick={() => sendCommand('next')} className={SKIP}><Icon name="next" className="size-6" /></button>
          <ToolButton title="Pads" label="PADS" icon="pad" onClick={onOpenPads}>
            {state.activePad && <Led state="live" size="sm" label={`Pad ${state.activePad} tocando`} className="absolute top-1.5 right-1.5" />}
          </ToolButton>
        </div>
      )}
    </footer>
  )
}

function ToolButton({ title, label, icon, onClick, children }: { title: string; label: string; icon: 'sliders' | 'pad'; onClick(): void; children?: React.ReactNode }) {
  return (
    <button type="button" title={title} aria-haspopup="dialog" onClick={onClick} className={cx(TOOL, 'min-w-[62px] px-2 max-[359px]:min-w-[52px] max-[359px]:px-1')}>
      <Icon name={icon} className="size-[22px]" />
      <span className={TOOL_LABEL}>{label}</span>
      {children}
    </button>
  )
}

/** A próxima música, com o tom em que ela toca e o BPM. */
function NextSong({ next }: { next: NonNullable<FollowerState['nextSong']> }) {
  const { key, shift } = playedKey(next.originalKey, next.pitch)
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <small className="text-ps-micro leading-none font-extrabold tracking-[0.14em] text-ps-mut">A SEGUIR</small>
        <FitText text={songLabel(next.name).title} sizes={NEXT_PX} className="w-full leading-[1.15] font-semibold text-ps-bone" />
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {(key || shift) && <b className="text-ps-md leading-none font-extrabold text-ps-bone">{key ?? shift}</b>}
        {next.bpm != null && Number.isFinite(next.bpm) && next.bpm > 0 && <span className="ps-num text-ps-sm leading-none whitespace-nowrap text-ps-mut">{formatBpm(next.bpm)} BPM</span>}
      </div>
    </div>
  )
}
