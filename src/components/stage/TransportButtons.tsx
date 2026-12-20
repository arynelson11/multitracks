import { useId } from 'react'
import type React from 'react'
import { useTwoTapConfirm } from '../../hooks/useTwoTapConfirm'
import { startAction } from '../../lib/sectionArm'
import type { StageView } from '../../lib/stageContracts'
import { Led, cx } from '../ui'
import { Icon } from './icons'
import type { IconName } from './iconNames'
import { useExclusiveArm } from './panelDismiss'

/** Na mesa, a fileira do mockup v5; no palco de bolso, os sete botões dividem a largura do pé. */
export type TransportSize = 'mesa' | 'bolso'

const START_SEEK = 'Volta a VS pro 0:00'
const START_ARM = 'Arma a volta pro começo: a seção termina, conta e entra no 1 da primeira seção. Toque de novo, no X do aviso ou Esc cancela.'
const START_CONFIRM = 'Tocando: toque duas vezes pra voltar a VS pro 0:00'
const START_ARMED = 'Toque de novo pra voltar a VS pro 0:00'

// v5 .tb: ícone em cima e rótulo embaixo, 56px de altura, largura pelo texto (no mínimo 72px).
// O Button da Parte 1 é em linha (ícone ao lado do texto, 44 ou 56px, padding de 12px), por isso a classe própria.
const TB_MESA =
  'relative inline-flex shrink-0 flex-col items-center justify-center gap-1.5 min-w-[72px] h-14 px-4 max-xl:min-w-[56px] max-xl:px-2 whitespace-nowrap select-none transition-[background-color,box-shadow,color,transform] duration-150 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or disabled:opacity-35 disabled:pointer-events-none'
const TB_OFF = 'bg-ps-s1 text-ps-bone inset-ring inset-ring-ps-line hover:inset-ring-ps-line-2'
const TB_ON = 'bg-ps-or-soft text-ps-or inset-ring inset-ring-ps-or-line'
const LABEL_MESA = 'text-ps-micro leading-none font-bold tracking-[0.1em]'
// No palco de bolso os sete dividem a largura do celular: cada um com a do rótulo, no mínimo 44 px (40 em 320 px de
// largura, com 48 de altura: os sete não cabem maiores, e nenhum pode sumir).
const TB_BOLSO =
  'relative inline-flex min-w-ps-touch shrink-0 grow basis-auto flex-col items-center justify-center gap-[5px] h-[52px] px-1 low:h-12 max-[349px]:min-w-10 whitespace-nowrap select-none transition-[background-color,box-shadow,color,transform] duration-150 active:scale-[0.96] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or disabled:opacity-35 disabled:pointer-events-none'
const LABEL_BOLSO = 'text-ps-micro leading-none font-bold max-[349px]:text-[9px]'
// COMEÇO armado pro segundo toque: o âmbar das ações de dois toques do palco.
const TB_ARMED = 'bg-ps-alert text-ps-ink'
// Sozinho, ou a metade esquerda de um par colado (v5 .combo).
const ROUND_SOLO = 'rounded-ps-lg'
const ROUND_LEFT = 'rounded-l-ps-lg rounded-r-[4px]'

export interface TransportButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName
  label: string
  /** Botão de liga e desliga: LED no canto e aria-pressed. */
  toggle?: boolean
  on?: boolean
  joined?: boolean
  size?: TransportSize
}

export function TransportButton({ icon, label, toggle = false, on = false, joined = false, size = 'mesa', ...rest }: TransportButtonProps) {
  return (
    <button
      {...rest}
      type="button"
      aria-pressed={toggle ? on : undefined}
      className={cx(size === 'mesa' ? TB_MESA : TB_BOLSO, on ? TB_ON : TB_OFF, joined ? ROUND_LEFT : ROUND_SOLO)}
    >
      {toggle && <Led state={on ? 'on' : 'off'} size="sm" className={cx('absolute', size === 'mesa' ? 'top-[7px] right-2' : 'top-[5px] right-[5px]')} />}
      <Icon name={icon} />
      {label && <span className={cx(size === 'mesa' ? LABEL_MESA : LABEL_BOLSO, on ? 'text-ps-or' : 'text-ps-mut')}>{label}</span>}
    </button>
  )
}

/**
 * COMEÇO (Ruling I3-comeco): parado, um toque volta pro 0:00; tocando com seções, um toque arma a
 * primeira seção como um pulo (o App arma; cancela como qualquer armada); tocando sem nada pra armar,
 * o primeiro toque arma o "VOLTAR?" (3 s, desarma com Esc, quando a música para ou quando outra ação
 * de dois toques do palco arma) e o segundo volta. Os dois rótulos ocupam a mesma célula, então o
 * botão nunca muda de largura e o Play ao lado não anda.
 */
export function StartButton({ isPlaying, sectionCount, gates, onStart, size = 'mesa' }: { isPlaying: boolean; sectionCount: number; gates: StageView['gates']; onStart(): void; size?: TransportSize }) {
  const id = useId()
  const action = startAction(isPlaying, sectionCount, gates)
  const { armedId, press, disarm } = useTwoTapConfirm(() => onStart(), { resetKey: action })
  const armed = action === 'confirm' && armedId === id
  useExclusiveArm(armed, id, disarm)
  const title = armed ? START_ARMED : action === 'arm' ? START_ARM : action === 'confirm' ? START_CONFIRM : START_SEEK
  return (
    <button
      type="button" aria-label={armed ? START_ARMED : undefined} title={title} data-armed={armed ? 'true' : 'false'}
      onClick={() => { if (action === 'confirm') press(id); else onStart() }}
      // Tecla segurada repete o clique: só o primeiro vale (o segundo toque é uma decisão nova).
      onKeyDown={(e) => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault() }}
      className={cx(size === 'mesa' ? TB_MESA : TB_BOLSO, armed ? TB_ARMED : TB_OFF, ROUND_SOLO)}
    >
      <Icon name="start" />
      <span className={cx('grid', size === 'mesa' ? LABEL_MESA : LABEL_BOLSO, armed ? 'text-ps-ink' : 'text-ps-mut')}>
        <span data-start-label="" aria-hidden={armed ? 'true' : undefined} className={cx('[grid-area:1/1] text-center', armed && 'invisible')}>COMEÇO</span>
        <span data-start-label="" aria-hidden={armed ? undefined : 'true'} className={cx('[grid-area:1/1] text-center', !armed && 'invisible')}>VOLTAR?</span>
      </span>
    </button>
  )
}
