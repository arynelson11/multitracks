import type { ToolPanelProps } from './contracts'
import { ClickPanel } from './panels/ClickPanel'
import { DownloadPanel } from './panels/DownloadPanel'
import { GuidePanel } from './panels/GuidePanel'

/** O painel das ferramentas (VOZ GUIA, BPM E CLICK, BAIXAR). Quem monta a tela diz onde ele fica e o tamanho. */
export function ToolPanel(p: ToolPanelProps) {
  if (p.tool === 'guia') return <GuidePanel {...p} />
  if (p.tool === 'bpm') return <ClickPanel {...p} />
  return <DownloadPanel {...p} />
}
