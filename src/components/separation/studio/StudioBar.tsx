import type { SeparationSession } from '../../../hooks/useSeparationSession'
import { BEATS_PER_BAR } from '../../../lib/separation/separatorClick'
import type { SectionSpan } from '../../../lib/separation/timeline'
import { Button, cx } from '../../ui'
import { Icon } from '../../stage/icons'
import { DeskDisplay } from './DeskDisplay'
import type { DeskFrame } from './deskFrame'
import { Master } from './Master'
import { DESK_COPY } from './studioCopy'
import { SendIcon } from './studioIcons'
import { StudioTitle } from './StudioTitle'
import { DeskPlay, TransportButton } from './TransportButtons'
import type { DeskTransport } from './useDeskTransport'

export interface StudioBarProps {
  session: SeparationSession
  transport: DeskTransport
  spans: readonly SectionSpan[]
  frame: DeskFrame
  keyOpen: boolean
  /** Nulo: não há Multitracks pra onde levar. Verdadeiro: já está no repertório. */
  sent: boolean | null
  onBack(): void
  onBpm(): void
  onKey(): void
  onSend(): void
}

// Nada some em tamanho nenhum: a barra muda de desenho. Numa linha só; abaixo de 1280 px, o transporte e o
// visor descem pra segunda, e sobra lugar pra tudo; no celular em pé o transporte e o MASTER ficam no pé.
// Deitado (`short`) o nome vira uma linha fina no alto, com a largura toda; embaixo ficam os botões, sem as
// legendas, e o MASTER vai pra linha das lentes.
const BAR =
  'grid min-h-[74px] grid-cols-[minmax(0,1fr)_auto_minmax(min-content,1fr)] items-center gap-3.5 border-b border-ps-line bg-ps-ink-0 py-[9px] pt-[max(9px,env(safe-area-inset-top))] pr-[max(16px,env(safe-area-inset-right))] pl-[max(16px,env(safe-area-inset-left))] ' +
  'max-[1440px]:grid-cols-[minmax(0,1fr)_auto_auto] max-[1280px]:grid-cols-[minmax(0,1fr)_auto] max-[1280px]:gap-x-4 max-[1280px]:gap-y-2 max-[1280px]:pt-[max(7px,env(safe-area-inset-top))] max-[1280px]:pb-2 max-[900px]:px-3 ' +
  'compact:min-h-0 compact:gap-x-3 compact:px-2.5 compact:pt-[max(6px,env(safe-area-inset-top))] compact:pb-2 short:min-h-0 short:grid-cols-[auto_minmax(0,1fr)_auto] short:gap-x-2 short:gap-y-1 short:py-[5px] short:pr-[max(12px,env(safe-area-inset-right))] short:pl-[max(12px,env(safe-area-inset-left))]'
// Deitado, os botões ficam por cima da folga de toque do "Salvo", que está na linha fina.
const MIDDLE = 'flex items-center gap-3.5 max-[1280px]:col-span-full max-[1280px]:row-start-2 short:relative short:z-[1] short:col-span-1 short:col-start-2 short:justify-between short:gap-2'
const LONG = 'max-[1420px]:hidden max-[1280px]:inline compact:hidden short:hidden'
const SHORT = 'hidden max-[1420px]:inline max-[1280px]:hidden compact:inline short:inline'

/** A barra de cima: voltar e o nome, o transporte e o visor, o MASTER e o botão de levar. */
export function StudioBar(p: StudioBarProps) {
  const { session, transport, frame } = p
  const { tracks, click, meta, save } = session
  const { engine, audio } = tracks
  const sent = p.sent === true
  return (
    <header data-studio-bar="" className={BAR}>
      <div className="flex min-w-0 items-center gap-2.5 max-[1440px]:gap-1 short:contents">
        <Button tone="ghost" aria-label={DESK_COPY.backTitle} title={DESK_COPY.backTitle} onClick={p.onBack} icon={<Icon name="chl" className="size-[17px]" />} className="-ml-1.5 gap-1 max-[1440px]:-ml-2 max-[1440px]:px-2.5 short:relative short:z-[1] short:col-start-1 short:row-start-2">
          <span className="max-[1560px]:hidden max-[1280px]:inline max-[900px]:hidden short:hidden">{DESK_COPY.back}</span>
        </Button>
        <StudioTitle songName={meta.songName} artist={meta.artist} save={save.state} onSave={() => { void save.now() }} />
      </div>

      <div className={MIDDLE}>
        <div role="group" aria-label={DESK_COPY.transport} data-studio-transport="" className="flex items-center gap-1.5 compact:hidden">
          <TransportButton place="barra" icon="start" text={DESK_COPY.start} label={DESK_COPY.startTitle} title={DESK_COPY.startTitle} onPress={transport.toStart} />
          <DeskPlay place="barra" playing={audio.playing} waiting={audio.waiting} progress={audio.progress} onToggle={transport.toggle} />
          <TransportButton place="barra" icon="end" text={DESK_COPY.end} label={DESK_COPY.endTitle} title={DESK_COPY.endTitle} disabled={audio.duration === 0} onPress={transport.toEnd} />
          <TransportButton place="barra" icon="loop" text={DESK_COPY.loop} label="Loop" title={DESK_COPY.loopTitle} pressed={transport.loopOn} disabled={audio.duration === 0} onPress={transport.toggleLoop} />
          <TransportButton place="barra" icon="metro" text={DESK_COPY.click} label="Click" title={DESK_COPY.clickTitle} pressed={transport.clickOn} busy={click.busy === 'click'} disabled={audio.duration === 0} onPress={transport.toggleClick} />
        </div>
        <DeskDisplay
          grid={click.grid} spans={p.spans} beats={BEATS_PER_BAR[click.meter]} bpm={click.bpmKnown ? click.bpm.replace('.', ',') : null} meter={click.meter}
          songKey={meta.songKey} keyOpen={p.keyOpen} frame={frame} onBpm={p.onBpm} onKey={p.onKey}
        />
      </div>

      <div className="flex items-center justify-end gap-4 short:relative short:z-[1] short:col-start-3 short:row-start-2">
        <Master place="barra" gain={tracks.master} readLevel={() => engine.masterLevel()} frame={frame} onChange={tracks.setMaster} className="flex w-[112px] max-[1440px]:w-[104px] max-[1280px]:w-[clamp(112px,18vw,190px)] compact:hidden short:hidden" />
        {p.sent !== null && (
          <Button
            data-send-button="" data-sent={sent} tone={sent ? 'default' : 'primary'} onClick={p.onSend} title={sent ? DESK_COPY.sentTitle : DESK_COPY.sendTitle}
            icon={sent ? <Icon name="check" className="size-[17px] text-ps-moss-hi" /> : <SendIcon className="size-[17px]" />} className={cx('px-3.5', sent && 'inset-ring-ps-line-2')}
          >
            <span className={LONG}>{sent ? DESK_COPY.sent : DESK_COPY.send}</span>
            <span className={SHORT}>{sent ? DESK_COPY.sentShort : DESK_COPY.sendShort}</span>
          </Button>
        )}
      </div>
    </header>
  )
}
