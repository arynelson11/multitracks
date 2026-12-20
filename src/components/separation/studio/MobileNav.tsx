import { Download, Lock, Megaphone } from 'lucide-react'
import type { EngineSnapshot } from '../../../lib/separation/mixEngine'
import type { StudioTool } from './contracts'
import { DESK_COPY } from './studioCopy'
import { DeskPlay, TransportButton } from './TransportButtons'
import type { DeskTransport } from './useDeskTransport'

export interface MobileNavProps {
  transport: DeskTransport
  audio: EngineSnapshot
  clickBusy: boolean
  tool: StudioTool | null
  locked: Readonly<Record<StudioTool, boolean>>
  onTool(tool: StudioTool): void
}

/** A barra de baixo do celular em pé: o transporte e as duas ferramentas mais usadas (o BPM abre no visor). */
export function MobileNav({ transport, audio, clickBusy, tool, locked, onTool }: MobileNavProps) {
  const empty = audio.duration === 0
  return (
    <nav
      aria-label={DESK_COPY.bar} data-studio-nav=""
      className="hidden items-center justify-between gap-0.5 border-t border-ps-ink-0 bg-ps-ink-0 px-2 pt-1.5 pb-[max(6px,env(safe-area-inset-bottom))] compact:flex"
    >
      <TransportButton place="baixo" icon="start" text={DESK_COPY.start} label={DESK_COPY.startTitle} title={DESK_COPY.startTitle} onPress={transport.toStart} />
      <TransportButton place="baixo" icon="loop" text={DESK_COPY.loop} label="Loop" title={DESK_COPY.loopTitle} pressed={transport.loopOn} disabled={empty} onPress={transport.toggleLoop} />
      <DeskPlay place="baixo" playing={audio.playing} waiting={audio.waiting} progress={audio.progress} onToggle={transport.toggle} />
      <TransportButton place="baixo" icon="metro" text={DESK_COPY.click} label="Click" title={DESK_COPY.clickTitle} pressed={transport.clickOn} busy={clickBusy} disabled={empty} onPress={transport.toggleClick} />
      <TransportButton place="baixo" tool="guia" icon={locked.guia ? <Lock aria-hidden="true" className="size-5" /> : <Megaphone aria-hidden="true" className="size-5" />} text={DESK_COPY.guideShort} label="Voz guia" title={locked.guia ? DESK_COPY.guideLocked : 'Voz guia'} pressed={tool === 'guia'} onPress={() => onTool('guia')} />
      <TransportButton place="baixo" tool="baixar" icon={locked.baixar ? <Lock aria-hidden="true" className="size-5" /> : <Download aria-hidden="true" className="size-5" />} text={DESK_COPY.download} label="Baixar" title={locked.baixar ? DESK_COPY.downloadLocked : 'Baixar'} pressed={tool === 'baixar'} onPress={() => onTool('baixar')} />
    </nav>
  )
}
