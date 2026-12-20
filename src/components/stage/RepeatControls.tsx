import { useState } from 'react'
import { isSelfLoop } from '../../lib/sectionArm'
import type { ArmIntent, Plays, StageGates, StageSection } from '../../lib/stageContracts'
import { Chip, cx } from '../ui'
import { Icon } from './icons'

export interface RepeatControlsProps {
  sections: StageSection[]; currentSection: number; intent: ArmIntent | null; gates: StageGates
  onArmRepeat(plays: Plays): void; onToggleLoop(): void; onUpgrade(): void
  className?: string
}

const NO_SECTIONS = 'Esta música ainda não tem seções. Marque no EDITAR.'
const NO_SECTIONS_FREE = 'Seções e repetição são dos planos pagos.'
const BEFORE_FIRST = 'A VS ainda não chegou na primeira seção.'
/** Teto do seletor quando o plano não tem teto (maxRepeats infinito): cabe na largura reservada. */
const MAX_SHOWN = 99

/** Passagens que o plano deixa escolher (regra do clampPlays da T4): no mínimo 1. */
function repeatCap(maxRepeats: number): number {
  if (!(maxRepeats >= 1)) return 1
  return Math.min(MAX_SHOWN, Math.floor(maxRepeats))
}

// v5 .chip.sm.rep: branco de armado (cheio) quando o REPETIR está armado na atual.
const REPEAT =
  'inline-flex shrink-0 items-center justify-center gap-1.5 min-w-ps-touch min-h-ps-touch px-2.5 rounded-ps-md text-ps-sm font-extrabold tracking-[0.08em] whitespace-nowrap select-none transition-[background-color,box-shadow,color,transform] duration-150 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or disabled:opacity-35 disabled:pointer-events-none'
const REPEAT_OFF = 'bg-ps-s2 text-ps-bone inset-ring inset-ring-ps-line hover:inset-ring-ps-line-2'
const REPEAT_ARMED = 'bg-ps-arm text-ps-ink'
// v5 .stepper: − Nx + num grupo; os dois botões com 44 px (o v5 tem 32 de largura).
const STEP =
  'inline-flex min-h-ps-touch min-w-ps-touch shrink-0 items-center justify-center rounded-ps-md text-ps-bone transition-colors duration-150 hover:bg-ps-s3 active:scale-[0.96] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or disabled:opacity-35 disabled:pointer-events-none'
const CHIP_EXTRA = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or disabled:opacity-35 disabled:pointer-events-none'

/**
 * REPETIR a seção atual: o botão arma N passagens (`onArmRepeat`; a regra da T4 decide, inclusive o pedido
 * de plano), − Nx + escolhe quantas (com o REPETIR armado, arma de novo com o N novo) e o ∞ liga e desliga o
 * loop dela; sem o portão do infinito, pede os planos. Sem seções, ou antes da primeira, tudo desabilitado. Os
 * ícones do REPETIR só aparecem com largura pra eles (a caixa em volta é o contêiner da medida).
 */
export function RepeatControls({ sections, currentSection, intent, gates, onArmRepeat, onToggleLoop, onUpgrade, className }: RepeatControlsProps) {
  const [chosen, setChosen] = useState(1)
  const section = sections.find((s) => s.index === currentSection) ?? null
  const cap = repeatCap(gates.maxRepeats)
  const repeatArmed = section !== null && intent !== null && intent.target === section.index && intent.plays !== 'infinite'
  // Armado na atual, o seletor mostra o N armado (desce a cada passagem); senão, a escolha pro próximo REPETIR.
  const n = Math.min(Math.max(1, repeatArmed ? Number(intent.plays) || 1 : chosen), cap)
  const loopOn = section !== null && isSelfLoop(intent, section.index)
  const disabled = section === null
  const disabledHint = sections.length === 0 ? (gates.sections ? NO_SECTIONS : NO_SECTIONS_FREE) : BEFORE_FIRST

  const changeN = (dir: -1 | 1) => {
    const next = Math.min(cap, Math.max(1, n + dir))
    setChosen(next)
    if (repeatArmed && next !== n) onArmRepeat(next)
  }

  return (
    <div className={cx('flex items-center gap-1.5 max-xl:gap-1', className)} title={disabled ? disabledHint : undefined}>
      <button
        type="button" data-armed={repeatArmed ? 'true' : 'false'} aria-pressed={repeatArmed} disabled={disabled} onClick={() => onArmRepeat(n)}
        title={repeatArmed ? 'Repetição armada: ao fim da seção conta no click e volta pro começo dela' : 'Repete a seção atual: termina, conta no click e volta pro começo dela'}
        className={cx(REPEAT, repeatArmed ? REPEAT_ARMED : REPEAT_OFF)}
      >
        <Icon name="loop" className="hidden size-4 @min-[272px]:block" />
        REPETIR
      </button>
      <div role="group" aria-label="Quantas vezes repetir" title="Quantas vezes repetir" className="flex shrink-0 items-center rounded-ps-md bg-ps-s2 inset-ring inset-ring-ps-line">
        <button type="button" aria-label="Menos vezes" disabled={disabled || n <= 1} onClick={() => changeN(-1)} className={STEP}>
          <Icon name="minus" className="size-4" />
        </button>
        <span data-repeat-count="" className={cx('ps-num min-w-[30px] text-center text-ps-base font-bold', disabled && 'opacity-35')}>{n}x</span>
        <button type="button" aria-label="Mais vezes" disabled={disabled || n >= cap} onClick={() => changeN(1)} className={STEP}>
          <Icon name="plus" className="size-4" />
        </button>
      </div>
      <Chip
        on={loopOn} aria-label="Repetir sem parar" aria-pressed={loopOn} disabled={disabled}
        title={gates.infinite ? 'Repetir sem parar (o mesmo que LOOP)' : 'Repetir sem parar é dos planos pagos'}
        onClick={() => (gates.infinite ? onToggleLoop() : onUpgrade())} className={CHIP_EXTRA}
      >
        <Icon name="inf" className="size-4" />
      </Chip>
    </div>
  )
}
