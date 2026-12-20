import type { ToolPanelProps } from './contracts'

/** Lugar do painel das ferramentas, trocado pela peça de verdade no passo 6 do plano. */
export function ToolPanel(p: ToolPanelProps) {
  return <aside data-tool-panel={p.tool} />
}
