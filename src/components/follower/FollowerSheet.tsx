import { useRef } from 'react'
import type React from 'react'
import { IconButton } from '../ui'
import { trapTab } from '../ui/focusables'
import { Icon } from '../stage/icons'
import { usePanelDismiss } from '../stage/panelDismiss'

/**
 * Painel que sobe por cima da tela da banda (MIXER e PADS): no celular em pé deixa o topo à vista (a
 * música e a seção continuam aparecendo); deitado, ocupa a altura toda. Fecha no X, no Esc e no toque
 * fora. O conteúdo rola dentro dele.
 */
export function FollowerSheet({ title, onClose, children, footer }: { title: string; onClose(): void; children: React.ReactNode; footer?: React.ReactNode }) {
  const panelRef = useRef<HTMLDivElement>(null)
  usePanelDismiss(true, onClose, panelRef)
  return (
    <div className="fixed inset-0 z-[70] flex flex-col justify-end bg-black/60 pt-[136px] short:pt-0" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => trapTab(e, e.currentTarget)}
        className="mx-auto flex max-h-full min-h-0 w-full max-w-3xl flex-col rounded-t-ps-2xl bg-ps-raised pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] shadow-ps-pop inset-ring inset-ring-ps-line-2 outline-none transition-[opacity,translate] duration-200 starting:translate-y-6 starting:opacity-0 motion-reduce:transition-none short:h-full short:max-w-none short:rounded-none short:inset-ring-0"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 py-2 pr-2 pl-ps-gutter">
          <h2 className="text-ps-md font-bold">{title}</h2>
          <IconButton tone="ghost" aria-label={`Fechar ${title}`} icon={<Icon name="x" />} onClick={onClose} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-ps-gutter pb-[max(12px,env(safe-area-inset-bottom))]">{children}</div>
        {footer && <div className="shrink-0 border-t border-ps-line px-ps-gutter pt-2 pb-[max(10px,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  )
}
