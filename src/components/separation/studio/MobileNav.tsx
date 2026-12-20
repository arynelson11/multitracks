import type { ReactNode } from 'react'
import type { EngineSnapshot } from '../../../lib/separation/mixEngine'
import { Lenses } from './Lens'
import { DESK_COPY } from './studioCopy'
import { DeskPlay, TransportButton } from './TransportButtons'
import type { DeskTransport } from './useDeskTransport'
import type { DeskView } from './useDeskView'

export interface MobileNavProps {
  transport: DeskTransport
  audio: EngineSnapshot
  clickBusy: boolean
  view: DeskView
  /** O MASTER daqui. */
  master: ReactNode
}

/**
 * O pé do celular em pé, na mão do dedão: o MASTER com os dois zooms e, embaixo, o transporte inteiro, com o
 * Play no meio. As ferramentas ficam na linha de cima, como nas outras telas.
 */
export function MobileNav({ transport, audio, clickBusy, view, master }: MobileNavProps) {
  const empty = audio.duration === 0
  return (
    <div data-studio-nav="" className="hidden flex-col border-t border-ps-ink-0 bg-ps-ink-0 pb-[max(6px,env(safe-area-inset-bottom))] compact:flex">
      <div data-studio-sliders="" className="flex h-[50px] items-center gap-3.5 [@media(max-height:600px)]:h-11 border-b border-ps-ink bg-ps-s1 px-3 max-[350px]:gap-2.5 max-[350px]:px-2.5">
        {master}
        <Lenses view={view} className={['flex-[1_1_0]', 'flex-[0.8_1_0]']} />
      </div>
      <nav aria-label={DESK_COPY.transport} className="flex items-center justify-around px-2 pt-1.5 [@media(max-height:600px)]:pt-0.5">
        <TransportButton place="baixo" icon="loop" text={DESK_COPY.loop} label="Loop" title={DESK_COPY.loopTitle} pressed={transport.loopOn} disabled={empty} onPress={transport.toggleLoop} />
        <TransportButton place="baixo" icon="start" text={DESK_COPY.start} label={DESK_COPY.startTitle} title={DESK_COPY.startTitle} onPress={transport.toStart} />
        <DeskPlay place="baixo" playing={audio.playing} waiting={audio.waiting} progress={audio.progress} onToggle={transport.toggle} />
        <TransportButton place="baixo" icon="end" text={DESK_COPY.end} label={DESK_COPY.endTitle} title={DESK_COPY.endTitle} disabled={empty} onPress={transport.toEnd} />
        <TransportButton place="baixo" icon="metro" text={DESK_COPY.click} label="Click" title={DESK_COPY.clickTitle} pressed={transport.clickOn} busy={clickBusy} disabled={empty} onPress={transport.toggleClick} />
      </nav>
    </div>
  )
}
