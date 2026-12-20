import { useId, type PointerEvent, type ReactNode } from 'react'
import { Icon } from '../../../stage/icons'
import { TOOL_PANEL_COPY } from '../../toolsCopy'
import type { StudioTool } from '../contracts'

export interface PanelFrameProps {
  tool: StudioTool
  title: string
  /** A ação principal, presa embaixo, fora da rolagem. */
  foot?: ReactNode
  onClose(): void
  children: ReactNode
}

// Altura menor com a tela baixa (celular deitado), como no protótipo.
const HEAD = 'flex min-h-[52px] shrink-0 items-center justify-between gap-2 border-b border-ps-line pl-[18px] pr-1.5 [@media(max-height:600px)]:min-h-ps-touch'
const CLOSE =
  'inline-flex size-ps-touch shrink-0 items-center justify-center rounded-ps-md text-ps-mut transition-colors duration-150 hover:bg-ps-s2 hover:text-ps-bone focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or'
const BODY =
  'flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto overscroll-contain px-[18px] pt-4 pb-[22px] [scrollbar-width:thin] [scrollbar-color:var(--color-ps-s3)_transparent] *:shrink-0'
const FOOT = 'flex shrink-0 flex-col gap-2.5 border-t border-ps-line bg-ps-raised px-[18px] pt-3.5 pb-4 shadow-[0_-14px_24px_-8px_rgb(0_0_0/.45)] [@media(max-height:600px)]:pt-2 [@media(max-height:600px)]:pb-2.5'

/** No celular, tocar num botão não tira o foco do campo: o número digitado vale antes da ação do botão. (De um campo pro outro, o navegador já cuida.) */
function commitField(e: PointerEvent<HTMLElement>): void {
  const now = document.activeElement
  if (now instanceof HTMLInputElement && !(e.target instanceof HTMLInputElement) && e.currentTarget.contains(now)) now.blur()
}

/** A moldura das três ferramentas: título e fechar, corpo que rola e pé fixo. Ocupa o espaço que recebe. */
export function PanelFrame({ tool, title, foot, onClose, children }: PanelFrameProps) {
  const titleId = useId()
  return (
    <aside
      data-tool-panel={tool} aria-labelledby={titleId} tabIndex={-1} onPointerDownCapture={commitField}
      className="flex h-full min-h-0 w-full min-w-0 flex-col bg-ps-raised font-ps-sans text-ps-base leading-[1.45] text-ps-bone outline-none"
    >
      <header className={HEAD}>
        <h2 id={titleId} className="min-w-0 text-[15px] font-extrabold">{title}</h2>
        <button type="button" aria-label={TOOL_PANEL_COPY.close} title={TOOL_PANEL_COPY.closeTitle} onClick={onClose} className={CLOSE}><Icon name="x" /></button>
      </header>
      <div data-panel-body="" className={BODY}>{children}</div>
      {foot && <div data-panel-foot="" className={FOOT}>{foot}</div>}
    </aside>
  )
}
