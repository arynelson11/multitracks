import { useLayoutEffect, useRef } from 'react'
import type { ArmIntent, Plays, StageClock, StageGates, StageSection } from '../../lib/stageContracts'
import { cx } from '../ui'
import { RepeatControls } from './RepeatControls'
import { padProgress } from './sectionPadMeta'
import { setText } from './stageDom'
import { useFrame } from './useFrame'

export interface CurrentSectionCellProps {
  sections: StageSection[]; currentSection: number; intent: ArmIntent | null; gates: StageGates; clock: Pick<StageClock, 'position'>
  onArmRepeat(plays: Plays): void; onToggleLoop(): void; onUpgrade(): void
}

/** "m:ss" sem arredondar pra cima; negativo ou inválido é "0:00". */
function clockMSS(t: number): string {
  const s = Number.isFinite(t) && t > 0 ? Math.floor(t) : 0
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** "comp. N de M" quando a seção sabe quantos compassos tem, senão "m:ss de m:ss" (dentro dela / duração). */
function barText(s: StageSection, position: number): string {
  if (s.bars !== null && s.bars >= 1) {
    const bars = Math.floor(s.bars)
    return `comp. ${Math.min(bars, Math.floor(padProgress(s, position) * bars) + 1)} de ${bars}`
  }
  return `${clockMSS(padProgress(s, position) * (s.end - s.start))} de ${clockMSS(s.end - s.start)}`
}

function setScale(el: HTMLElement, p: number): void {
  const v = `scaleX(${Math.round(p * 1000) / 1000})`
  if (el.style.transform !== v) el.style.transform = v
}

// v5 .cell (12 px de lado abaixo de 1280). A faixa mede a célula (data-fit-height) e o nome
// (data-fit-lines): passou de 2 linhas ou da altura útil, o nome desce aos poucos (--ps-fit) do tamanho
// do v5 até 12 px; nome de seção nunca é cortado (Ruling T8-4, Ruling T13-texto). @container: o ícone do
// REPETIR só aparece quando a célula tem largura pra ele (a fileira de 44 px não cabe com ele em 1280).
const CELL = '@container relative flex min-w-0 flex-col justify-center gap-2 px-4 py-3 max-xl:px-3'
const NAME =
  'text-[length:calc(12px_+_(clamp(22px,3vh,30px)_-_12px)_*_var(--ps-fit,1))] leading-[1.05] font-extrabold tracking-[0.02em] break-words'

/**
 * Seção atual da faixa do meio (mockup v5): "comp. N de M" (ou "m:ss de m:ss"), nome na cor da
 * seção, progresso, REPETIR com o seletor − Nx + e o ∞. Linha de cima e progresso saem do relógio
 * a cada quadro, direto no DOM. REPETIR arma N passagens da atual (`onArmRepeat`; a regra da T4
 * decide, inclusive o pedido de plano); mudar N com o REPETIR armado arma de novo com o N novo.
 * ∞ liga e desliga o loop da atual; sem o portão do infinito pede os planos. Sem seções, tudo
 * desabilitado; antes da primeira seção, diz qual vem.
 */
export function CurrentSectionCell({ sections, currentSection, intent, gates, clock, onArmRepeat, onToggleLoop, onUpgrade }: CurrentSectionCellProps) {
  const barRef = useRef<HTMLSpanElement>(null)
  const progressRef = useRef<HTMLElement>(null)
  const section = sections.find((s) => s.index === currentSection) ?? null

  const paint = () => {
    const bar = barRef.current
    const progress = progressRef.current
    if (!bar || !progress) return
    const position = clock.position()
    setText(bar, section ? barText(section, position) : '')
    setScale(progress, section ? padProgress(section, position) : 0)
  }
  // Pinta logo depois de cada renderização e a cada quadro (parado também: uma busca muda a posição).
  useLayoutEffect(paint)
  useFrame(paint)

  let nameText = section ? section.label : 'Sem seções'
  if (!section && sections.length > 0) nameText = `Antes de ${sections[0].label}`

  return (
    <div data-cell="secao" data-fit-height="" className={CELL}>
      <div className="flex min-h-4 items-center justify-between gap-2">
        <span className="ps-label leading-none">Seção atual</span>
        <span ref={barRef} data-section-bar="" className="ps-num text-ps-sm leading-none whitespace-nowrap text-ps-mut" />
      </div>
      <strong data-section-name="" data-fit-lines="2" className={cx(NAME, !section && 'text-ps-dim')} style={section ? { color: section.color } : undefined}>
        {nameText}
      </strong>
      <div className="h-1 overflow-hidden rounded-[2px] bg-ps-s3">
        <i ref={progressRef} data-section-progress="" className="block h-full origin-left rounded-[2px]" style={section ? { backgroundColor: section.color } : undefined} />
      </div>
      <RepeatControls
        sections={sections} currentSection={currentSection} intent={intent} gates={gates}
        onArmRepeat={onArmRepeat} onToggleLoop={onToggleLoop} onUpgrade={onUpgrade}
      />
    </div>
  )
}
