import { useSyncExternalStore } from 'react'
import { stageLayoutFor } from './stageKeys'
import type { StageLayout } from './stageKeys'

function subscribe(onChange: () => void): () => void {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

const layoutNow = () => stageLayoutFor(window.innerWidth, window.innerHeight)

/**
 * O desenho do palco novo que cabe na janela agora (`stageLayoutFor`), e muda quando ela é redimensionada ou o
 * aparelho gira. A mesa e o palco de bolso leem a mesma vista e mandam as mesmas ações, então a troca vale na
 * hora, também com a música tocando. A chave Novo ou Antigo, com a trava da R-25, fica no App.
 */
export function useStageViewport(): { layout: StageLayout } {
  return { layout: useSyncExternalStore(subscribe, layoutNow, () => 'mesa' as const) }
}
