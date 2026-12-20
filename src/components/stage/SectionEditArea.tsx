import { useEffect, useRef, useState } from 'react'
import type React from 'react'
import { gridHasPhase } from '../../lib/stageContracts'
import type { StageActions, StageSection, StageView } from '../../lib/stageContracts'
import { SectionEditBar } from './SectionEditBar'

/** Folga do conteúdo da barra de edição até a botoeira acima (o pt-2.5 da SectionPads). */
const EDIT_TOP = 10

export interface SectionEditAreaProps {
  view: StageView; actions: StageActions; adminTools: React.ReactNode
  /** Sem as folgas da mesa: quem monta (o palco de bolso) já tem as dele, e lá nada fica parado embaixo. */
  flush?: boolean
}

/** Mesmas seções, com o mesmo índice, nome e início (a lista pode chegar num objeto novo a cada renderização). */
function sameSections(a: readonly StageSection[], b: readonly StageSection[]): boolean {
  return a.length === b.length && a.every((s, i) => s.index === b[i].index && s.label === b[i].label && s.start === b[i].start)
}

/**
 * Seleção do EDITAR quando a lista de seções muda: ela segue a SEÇÃO, nunca a posição. Com a mesma
 * quantidade (o ajuste mexe no início da selecionada, nunca na ordem), fica no mesmo índice se ali
 * continua a mesma seção. Com outra quantidade (MARCAR antes dela empurra os índices), acha de novo
 * pelo início e pelo nome. Se não achar uma só, a seleção sai: ajustar a seção errada sem perceber
 * é pior do que tocar nela de novo.
 */
function followSelection(prev: readonly StageSection[], next: readonly StageSection[], selected: number): number | null {
  const was = prev.find((s) => s.index === selected)
  if (!was) return null
  if (prev.length === next.length) {
    const now = next.find((s) => s.index === selected)
    if (now && now.label === was.label) return selected
  }
  const same = next.filter((s) => s.start === was.start && s.label === was.label)
  return same.length === 1 ? same[0].index : null
}

/**
 * Modo EDITAR no lugar da botoeira: a barra de edição das seções e, embaixo, as ferramentas do
 * admin. Monta só no EDITAR e com a chave da música, então a seleção começa vazia a cada entrada
 * e a cada música; quando as seções mudam, ela segue a seção (`followSelection`). `hasPhase` é a
 * grade COM FASE (o ajuste anda compasso); só com o BPM salvo, 1 s.
 *
 * A altura fica reservada pela maior que a barra já teve nesta entrada (112 a 216 px, quebrando
 * linha): apagar uma seção não puxa a faixa do meio e o mixer pra cima; uma linha a mais só
 * cresce pra baixo (a onda em cima fica parada, ver `StageShell`). Janela redimensionada mede de novo.
 */
export function SectionEditArea({ view, actions, adminTools, flush = false }: SectionEditAreaProps) {
  const [selected, setSelected] = useState<number | null>(null)
  // Seções da última renderização (padrão "valor anterior"): mudou a lista, a seleção segue a seção.
  const [shown, setShown] = useState(view.sections)
  if (!sameSections(shown, view.sections)) {
    if (selected !== null) setSelected(followSelection(shown, view.sections, selected))
    setShown(view.sections)
  }
  const boxRef = useRef<HTMLDivElement>(null)
  const [reserve, setReserve] = useState(0)
  useEffect(() => {
    const box = boxRef.current
    if (!box || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      const h = box.getBoundingClientRect().height
      setReserve((r) => (h > r ? h : r))
    })
    ro.observe(box)
    const onResize = () => setReserve(box.getBoundingClientRect().height)
    window.addEventListener('resize', onResize)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', onResize)
    }
  }, [])
  const hasPhase = view.grid !== null && gridHasPhase(view.grid)
  return (
    <div data-stage-sections="" className={flush ? 'min-w-0' : 'shrink-0 px-ps-gutter pt-2.5'} style={!flush && reserve > 0 ? { minHeight: reserve + EDIT_TOP } : undefined}>
      <div ref={boxRef}>
        <SectionEditBar
          sections={view.sections} selected={selected} hasPhase={hasPhase}
          onSelect={(i) => setSelected(i)} onMark={(label) => actions.markSection(label)}
          onNudge={(i, dir) => actions.nudgeSection(i, dir)}
          onRemove={(i) => { setSelected(null); actions.removeSection(i) }}
        />
        {adminTools && <div data-stage-admin="" className="pt-2">{adminTools}</div>}
      </div>
    </div>
  )
}
