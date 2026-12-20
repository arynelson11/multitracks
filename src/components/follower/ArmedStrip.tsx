import type React from 'react'
import type { LiveArmed } from '../../types'
import { cx } from '../ui'
import { FitText } from './FitText'
import { NEUTRAL_COLOR } from './format'

export interface ArmedStripProps {
  armed: LiveArmed; countBeat: number | null; countTotal: number | null
  /** Na visão SEÇÃO: nome e bolinhas grandes, pra ler de longe. */
  large?: boolean
  /** No palco de bolso: as bolinhas na linha da etiqueta, e o nome com a largura toda. */
  stacked?: boolean
  className?: string
}

// Maior contagem possível: 12/8 contando todos os pulsos. Protege a tela de um número absurdo vindo da rede.
const MAX_COUNT_DOTS = 12
/** Até 4 bolinhas numa linha; mais que isso, duas linhas. */
const DOTS_PER_ROW = 4

const NAME_PX = [17, 15, 13, 11.5] as const
const NAME_LARGE_PX = [34, 30, 26, 22, 19] as const

// O armado do palco (Ruling T1): borda branca pulsando por cima das listras; com movimento reduzido fica a borda.
const BOX =
  'relative isolate flex items-center overflow-clip rounded-ps-lg bg-ps-s1 inset-ring-2 inset-ring-ps-arm bg-[image:repeating-linear-gradient(-45deg,color-mix(in_srgb,var(--color-ps-arm)_7.5%,transparent)_0_7px,transparent_7px_14px)] animate-[var(--animate-ps-stripes),var(--animate-ps-armglow)]'
const TAG = 'inline-flex shrink-0 items-center rounded-[5px] bg-ps-arm font-extrabold leading-none text-ps-ink'
const DOT = 'ps-num grid place-items-center rounded-full leading-none font-extrabold'
const DOT_ON = 'bg-ps-arm text-ps-ink shadow-[0_0_10px_color-mix(in_srgb,var(--color-ps-arm)_55%,transparent)]'
const DOT_OFF = 'text-ps-mut inset-ring-[1.5px] inset-ring-ps-line-3'

/**
 * Pulo armado no computador: "PRÓXIMA: <seção>" ou "REPETE: <seção>" no branco do armado, com a faixa
 * lateral na cor da seção (em tamanho grande, o nome também) e as bolinhas da contagem. A contagem é
 * aproximada (a rede atrasa; o tempo exato é o click no ouvido). O palco de bolso usa o mesmo aviso, com a
 * contagem dele, que é exata.
 */
export function ArmedStrip({ armed, countBeat, countTotal, large = false, stacked = false, className }: ArmedStripProps) {
  const color = armed.color || NEUTRAL_COLOR
  const total = countTotal ? Math.min(MAX_COUNT_DOTS, Math.max(0, Math.floor(countTotal))) : 0
  const lit = Math.floor(countBeat ?? 0)
  const label = armed.label.trim()
  const columns = total > DOTS_PER_ROW ? Math.ceil(total / 2) : total
  // Duas fileiras de bolinhas: menores, e sem o número (ele não caberia legível).
  const numbered = large || total <= DOTS_PER_ROW
  const dots = total > 0 && (
    <span
      role="img"
      aria-label={lit > 0 ? `Contagem ${Math.min(lit, total)} de ${total}` : `Contagem de ${total} tempos`}
      className={cx('grid shrink-0', large ? 'gap-2.5' : numbered && !stacked ? 'gap-1' : 'gap-[3px]')}
      style={{ gridTemplateColumns: `repeat(${columns}, auto)` }}
    >
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          data-testid="bolinha-contagem"
          data-acesa={i < lit ? 'true' : 'false'}
          className={cx(DOT, large ? (total <= DOTS_PER_ROW ? 'size-12 text-[22px] short:size-11' : 'size-8 text-ps-md short:size-7 short:text-ps-base') : numbered ? cx(stacked ? 'size-4' : 'size-[18px]', 'text-ps-micro') : 'size-2', i < lit ? DOT_ON : DOT_OFF)}
        >
          {numbered && i + 1}
        </span>
      ))}
    </span>
  )
  return (
    <div
      data-testid="faixa-armada"
      style={{ '--ps-c': color } as React.CSSProperties}
      className={cx(BOX, large ? 'flex-col gap-4 px-6 py-5 text-center' : 'gap-2.5 py-1.5 pr-2.5 pl-4', className)}
    >
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-1.5 bg-(--ps-c)" />
      <span className={cx('flex min-w-0 flex-col', large ? 'w-full items-center gap-2.5' : 'flex-1 items-start gap-1', stacked && 'short:flex-row short:items-center short:gap-2.5')}>
        <span className={cx('flex items-center', stacked ? 'gap-1.5' : 'gap-2')}>
          {/* No palco de bolso em 320 px de largura as bolinhas ocupam o lugar da etiqueta (as listras já dizem "armado"). */}
          <span className={cx(TAG, large ? 'px-2.5 py-1.5 text-ps-base' : 'px-1.5 py-[3px] text-ps-micro', stacked ? 'tracking-[0.04em]' : 'tracking-[0.1em]', stacked && total > 0 && 'max-[349px]:sr-only')}>
            {armed.kind === 'repete' ? 'REPETE' : 'PRÓXIMA'}{label && <span className="sr-only">: </span>}
          </span>
          {stacked && dots}
        </span>
        {label && (
          <FitText text={label} sizes={large ? NAME_LARGE_PX : NAME_PX} data-armada-nome="" className={cx('w-full leading-[1.1] font-extrabold tracking-[0.02em]', stacked && 'short:w-auto short:min-w-0 short:flex-1')} style={large ? { color } : undefined} />
        )}
      </span>
      {!stacked && dots}
    </div>
  )
}
