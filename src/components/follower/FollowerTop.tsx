import type React from 'react'
import { Repeat } from 'lucide-react'
import type { FollowerState } from '../../hooks/useLiveSync'
import { cx } from '../ui'
import { Icon } from '../stage/icons'
import { ArmedStrip } from './ArmedStrip'
import { FitText } from './FitText'
import { loopsNow, playedKey, sectionColor, songLabel } from './format'
import type { SendCommand } from './types'

export interface FollowerTopProps {
  state: FollowerState; isConnected: boolean; sendCommand: SendCommand
  /** A faixa da seção; a visão SEÇÃO mostra a mesma coisa em tamanho grande, então lá ela sai. */
  showSection: boolean
  className?: string
}

const NAME_PX = [18, 16, 14, 12.5] as const
const SECTION_PX = [17, 15, 13] as const

const STEP =
  'grid size-11 shrink-0 place-items-center text-ps-bone transition-colors duration-150 active:bg-ps-s3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or'

/**
 * Topo fino do celular da banda: o PlayMark com o LED da conexão, o nome da música (até 2 linhas, sem
 * reticências) e o TOM que o palco toca (com − e + pra quem controla), e a faixa da seção embaixo. Com o
 * celular deitado, tudo numa linha só.
 */
export function FollowerTop({ state, isConnected, sendCommand, showSection, className }: FollowerTopProps) {
  const title = state.songName ? songLabel(state.songName).title : null
  return (
    <header
      className={cx(
        'flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-ps-line bg-ps-ink-0 pt-[max(8px,env(safe-area-inset-top))] pr-[max(12px,env(safe-area-inset-right))] pb-2 pl-[max(12px,env(safe-area-inset-left))] short:flex-nowrap short:py-1 short:pr-3',
        className,
      )}
    >
      <span className="relative shrink-0">
        <Icon name="mark" className="size-6 text-ps-or" />
        <span
          role="img"
          aria-label={isConnected ? 'Sincronizado' : 'Sem conexão'}
          className={cx(
            'absolute -right-1.5 -bottom-1 size-3 rounded-full border-2 border-ps-ink-0',
            isConnected ? 'bg-ps-moss-hi' : 'animate-ps-blink bg-ps-alert motion-reduce:animate-none',
          )}
        />
      </span>
      <div className="flex min-h-11 min-w-[104px] flex-1 flex-col justify-center gap-0.5">
        <FitText text={title ?? 'Modo Ao Vivo'} sizes={NAME_PX} className={cx('w-full leading-[1.15] font-bold tracking-[-0.01em]', title ? 'text-ps-bone' : 'text-ps-mut')} />
        <span role="status" className="text-ps-sm leading-tight font-bold text-ps-alert empty:hidden">{isConnected ? '' : 'Reconectando'}</span>
      </div>
      {showSection && <SectionStrip state={state} className="order-last basis-full short:order-none short:max-w-[52%] short:basis-auto" />}
      {title && <KeyStepper state={state} sendCommand={sendCommand} />}
    </header>
  )
}

/** O TOM: o que o palco toca agora e, em laranja, o quanto ele mudou do original. */
function KeyStepper({ state, sendCommand }: { state: FollowerState; sendCommand: SendCommand }) {
  const { key, shift } = playedKey(state.originalKey, state.pitch)
  const minor = key?.endsWith('m') ?? false
  return (
    // Só quem controla tem a caixa: pra quem segue, o TOM é um texto, sem cara de botão.
    <div className={cx('flex shrink-0 items-center', state.controlEnabled && 'overflow-hidden rounded-ps-lg bg-ps-s2 inset-ring inset-ring-ps-line')}>
      {state.controlEnabled && (
        <button type="button" title="Descer meio tom" aria-label="Descer meio tom" onClick={() => sendCommand('set-pitch', { value: Math.max(-12, state.pitch - 1) })} className={STEP}>
          <Icon name="minus" className="size-[18px]" />
        </button>
      )}
      <div
        data-tom="" title={key ? undefined : 'Tom original desconhecido'}
        className={cx('flex h-11 flex-col justify-center gap-[3px]', state.controlEnabled ? 'min-w-[52px] items-center px-1' : 'items-end pr-1')}
      >
        <span className="flex items-center gap-1 text-ps-micro leading-none font-bold tracking-[0.12em] text-ps-mut">
          TOM{key && shift && <span className="ps-num font-extrabold tracking-normal text-ps-or">{shift}</span>}
        </span>
        {/* O "m" do menor menor, como no palco. */}
        <b className="text-[22px] leading-none font-extrabold tracking-[-0.02em] whitespace-nowrap">
          {key ? <><span>{minor ? key.slice(0, -1) : key}</span>{minor && <small className="text-[0.65em]">m</small>}</> : <span>{shift || '?'}</span>}
        </b>
      </div>
      {state.controlEnabled && (
        <button type="button" title="Subir meio tom" aria-label="Subir meio tom" onClick={() => sendCommand('set-pitch', { value: Math.min(12, state.pitch + 1) })} className={STEP}>
          <Icon name="plus" className="size-[18px]" />
        </button>
      )}
    </div>
  )
}

// A atual como o botão AGORA da botoeira do palco; a próxima, só o texto com a faixa da cor (aqui nada
// disso é botão).
const PAD = 'relative isolate flex min-h-12 min-w-0 flex-col justify-center gap-1 py-1.5 pr-3 pl-4 short:min-h-11 short:py-1'
const STRIP = 'pointer-events-none absolute inset-y-0 left-0 w-1.5 bg-(--ps-c)'
const PAD_NAME = 'w-full leading-[1.1] font-extrabold tracking-[0.02em]'

/** A faixa da seção: a atual na cor dela e a próxima; com pulo armado, o aviso branco no lugar da próxima. */
function SectionStrip({ state, className }: { state: FollowerState; className?: string }) {
  const now = state.currentMarker?.label.trim() || null
  const next = state.nextMarkerLabel?.trim() || null
  if (!now && !next && !state.armed) return null
  return (
    <div className={cx('grid min-w-0 grid-flow-col items-stretch gap-2', now && 'grid-cols-[minmax(0,4fr)_minmax(0,6fr)]', className)}>
      {now && (
        <div
          key={state.currentMarker?.id}
          style={{ '--ps-c': sectionColor(state.sections, now, state.currentMarker?.color) } as React.CSSProperties}
          className={cx(PAD, 'animate-ps-land overflow-clip rounded-ps-lg bg-[color-mix(in_srgb,var(--ps-c)_20%,var(--color-ps-s1))] inset-ring-2 inset-ring-(--ps-c)')}
        >
          <span aria-hidden="true" className={STRIP} />
          <span className="inline-flex items-center gap-1 self-start rounded-[5px] bg-(--ps-c) px-1.5 py-[3px] text-ps-micro leading-none font-extrabold tracking-[0.1em] text-ps-ink-0">
            AGORA{loopsNow(state) && <Repeat aria-label="repetindo sem parar" className="size-2.5" strokeWidth={3} />}
          </span>
          <FitText text={now} sizes={SECTION_PX} className={PAD_NAME} />
        </div>
      )}
      {state.armed ? (
        <ArmedStrip armed={state.armed} countBeat={state.countBeat} countTotal={state.countTotal} className="min-h-12 min-w-0 short:min-h-11" />
      ) : next ? (
        <div style={{ '--ps-c': sectionColor(state.sections, next) } as React.CSSProperties} className={PAD}>
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-1.5 left-0 w-1 rounded-full bg-(--ps-c)" />
          <span className="py-[3px] text-ps-micro leading-none font-bold tracking-[0.1em] text-ps-mut">PRÓXIMA</span>
          <FitText text={next} sizes={SECTION_PX} className={cx(PAD_NAME, 'text-ps-bone/80')} />
        </div>
      ) : null}
    </div>
  )
}
