import { useId, useMemo, useState } from 'react'
import type React from 'react'
import type { OutputWarning } from '../../../lib/outputPlan'
import type { StageClock, StageView } from '../../../lib/stageContracts'
import { cx } from '../../ui'
import { ChannelEditToggle } from '../ChannelEditToggle'
import { PadPanel } from '../PadPanel'
import type { PadPanelProps } from '../PadPanel'
import { keepPointerFocusOff } from '../pointerFocus'
import { barLinesOf, outputAlertText, pulseOf } from '../shellMath'
import type { StageLayout } from '../stageKeys'
import { StageMixer } from '../StageMixer'
import type { StageShellActions } from '../StageShell'
import { useStageShortcuts } from '../useStageShortcuts'
import { PocketBar } from './PocketBar'
import { PocketDeck } from './PocketDeck'
import { PocketDock } from './PocketDock'
import { PocketNow } from './PocketNow'
import { PocketSong } from './PocketSong'
import { PocketTabs } from './PocketTabs'
import { readPocketTab, savePocketTab, shownTab, tabsFor } from './pocketParts'
import type { PocketTab } from './pocketParts'
import { PocketWords } from './PocketWords'
import type { SongWords } from './PocketWords'
import { useScrollMore } from './useScrollMore'

export type PocketLayout = Exclude<StageLayout, 'mesa'>
export interface StagePocketProps {
  layout: PocketLayout
  view: StageView; actions: StageShellActions; clock: StageClock; peaks: Float32Array | null
  pads: Omit<PadPanelProps, 'open' | 'onClose' | 'place'>
  /** `repertoire`: o painel REPERTÓRIOS no modo de aba. */
  slots: { repertoire: React.ReactNode; tracksMenu?: React.ReactNode; adminTools?: React.ReactNode; channelEditPanel?: React.ReactNode }
  words: SongWords | null
  /** Tutorial aberto: no celular aparecem as seções, que é onde ficam quase todos os passos dele. */
  touring?: boolean
  keyboardEnabled: boolean
  outputWarning: OutputWarning | null
}

const noop = () => {}

// Cada desenho numa grade de áreas; a ordem no código é a mesma em todos (leitor de tela e Tab). Na `pilha` as
// seções encolhem e rolam antes de o mixer ficar com menos de 220 px. No `deitado` as abas vão pra lateral
// direita, ao alcance do polegar; no `lado`, a música divide a linha de cima com a barra.
const GRID: Record<PocketLayout, string> = {
  bolso: "grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_auto_minmax(0,1fr)_auto_auto] [grid-template-areas:'bar''song''now''main''tabs''dock']",
  deitado: "grid-cols-[auto_minmax(0,1fr)_auto] grid-rows-[auto_auto_minmax(0,1fr)_auto] [grid-template-areas:'bar_song_tabs''now_now_tabs''main_main_tabs''dock_dock_dock']",
  pilha: "grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_auto_minmax(0,auto)_auto_minmax(220px,1fr)_auto] [grid-template-areas:'bar''song''now''deck''tabs''main''dock']",
  lado: "grid-cols-[minmax(0,1fr)_minmax(0,1fr)] grid-rows-[auto_auto_minmax(0,1fr)_auto] [grid-template-areas:'song_bar''now_tabs''deck_main''dock_dock']",
}
// As folgas de cada área em cada desenho (só aqui: as peças não sabem em que tela estão).
const SONG: Record<PocketLayout, string> = {
  bolso: 'px-3 pt-2 low:pt-1.5', deitado: 'bg-ps-ink-0 py-1 pr-2 pl-1', pilha: 'px-3 pt-2.5', lado: 'border-r border-b border-ps-line bg-ps-ink-0 px-3 py-1',
}
const NOW: Record<PocketLayout, string> = {
  bolso: 'border-b border-ps-line px-3 pt-2 pb-2 low:pt-1.5 low:pb-1.5', deitado: 'px-2 pt-1', pilha: 'px-3 pt-2.5', lado: 'border-r border-ps-line px-3 pt-2.5',
}
const TABS: Record<PocketLayout, string> = {
  bolso: 'px-2 pt-1 pb-1.5 low:pt-0 low:pb-1', deitado: 'border-l border-ps-line bg-ps-ink-0 p-1', pilha: 'px-3 pt-2.5', lado: 'px-3 pt-2.5',
}
const MAIN: Record<PocketLayout, string> = {
  bolso: 'px-3 pt-2 pb-1 low:pt-1.5', deitado: 'px-2 pt-1 pb-0.5', pilha: 'px-3 pt-2 pb-2.5', lado: 'px-3 pt-2 pb-2.5',
}

// Rola quando não cabe, e o pé se apaga enquanto há mais embaixo (useScrollMore).
const SCROLL = 'min-h-0 overflow-y-auto overscroll-contain data-[more=true]:[mask-image:linear-gradient(to_bottom,#000_calc(100%-18px),transparent)]'

/**
 * O palco novo nas telas em que a mesa não cabe: celular em pé e deitado, iPad em pé e janela larga e baixa. A
 * mesma vista, as mesmas ações e as mesmas peças da mesa (StageShell), arrumadas em partes. Em toda tela ficam
 * sempre à vista a música com o TOM, a seção de agora e a próxima, o PRINCIPAL e o transporte inteiro; o resto
 * são abas (no celular, as seções também). Trocar de desenho girando o aparelho não mexe no som.
 */
export function StagePocket({ layout, view, actions, clock, peaks, pads, slots, words, touring = false, keyboardEnabled, outputWarning }: StagePocketProps) {
  const id = useId()
  const phone = layout === 'bolso' || layout === 'deitado'
  const [chosen, setChosen] = useState<PocketTab>(readPocketTab)
  const choose = (tab: PocketTab) => { setChosen(tab); savePocketTab(tab) }
  // EDITAR marca seções: no celular, ligar ele abre a aba delas (ajuste na renderização, sem efeito).
  const [wasEditing, setWasEditing] = useState(view.editMode)
  if (wasEditing !== view.editMode) {
    setWasEditing(view.editMode)
    if (view.editMode && phone) setChosen('secoes')
  }
  const tab = touring && phone ? 'secoes' : shownTab(chosen, phone)
  const more = useScrollMore<HTMLDivElement>()

  useStageShortcuts(view, actions, { enabled: keyboardEnabled })

  const duration = view.song?.duration ?? 0
  const barLines = useMemo(() => barLinesOf(view.grid, duration), [view.grid, duration])
  const pulse = useMemo(() => pulseOf(view.grid), [view.grid])
  const deck = (
    <PocketDeck view={view} actions={actions} clock={clock} peaks={peaks} barLines={barLines} adminTools={view.app.isAdmin ? slots.adminTools : null} layout={layout} />
  )
  // No celular o EDITAR vale pro que está na tela: no MIXER, os canais; no resto, as seções.
  const channels = phone && tab === 'mixer'

  function part() {
    switch (tab) {
      case 'secoes': return <div ref={more} className={cx('h-full', SCROLL)}>{deck}</div>
      // Numa tela baixa demais o mixer para de encolher e a parte rola (nada fica fora de alcance).
      case 'mixer': return (
        <div className="h-full overflow-y-auto overscroll-contain">
          <div className={cx('h-full', view.family || view.held ? 'min-h-[190px]' : 'min-h-[132px]')}><StageMixer view={view} actions={actions} clock={clock} place="bolso" /></div>
        </div>
      )
      case 'repertorio': return slots.repertoire
      case 'pads': return <PadPanel {...pads} place="aba" open onClose={noop} />
      case 'letra': return <PocketWords words={words} clock={clock} onFull={actions.openLyrics} />
    }
  }

  return (
    <div
      data-stage-pocket={layout} onMouseDownCapture={keepPointerFocusOff}
      className={cx(
        'group/palco relative grid h-dvh w-full min-w-0 overflow-hidden bg-ps-ink font-ps-sans text-ps-bone select-none short:pr-[env(safe-area-inset-right)] short:pl-[env(safe-area-inset-left)]',
        GRID[layout],
      )}
    >
      <PocketBar
        app={view.app} editing={channels ? view.channelEditMode : view.editMode} editsChannels={channels} actions={actions} alert={outputAlertText(outputWarning, view.outputs)} tracksMenu={slots.tracksMenu}
        className={cx('[grid-area:bar] pt-[env(safe-area-inset-top)]', layout !== 'deitado' && 'border-b border-ps-line')}
      />
      <PocketSong view={view} actions={actions} next={!phone} squeeze={layout === 'deitado'} className={cx('z-20 [grid-area:song]', SONG[layout])} />
      <PocketNow view={view} clock={clock} onCancel={actions.cancelArm} className={cx('[grid-area:now]', NOW[layout])} />
      {!phone && (
        // Na janela larga e sem seções, a faixa AGORA não existe: a onda sobe pro lugar dela.
        <div ref={more} data-pocket-sections="" className={cx(SCROLL, 'px-3 pt-2.5', layout === 'lado' && 'border-r border-ps-line pb-2.5', layout === 'lado' && view.sections.length === 0 ? '[grid-area:2/1/4/2]' : '[grid-area:deck]')}>
          {deck}
        </div>
      )}

      <nav aria-label="Partes do palco" className={cx('flex min-w-0 items-stretch gap-2 [grid-area:tabs]', TABS[layout])}>
        <PocketTabs
          id={id} tabs={tabsFor(phone)} value={tab} onChange={choose} className="min-w-0 flex-1"
          solo={view.channels.some((c) => c.soloed)} pad={view.activePad}
        />
        {/* Com as seções à vista o EDITAR da barra é delas, e os canais têm o deles; fora do MIXER ele guarda o lugar (as abas não andam). */}
        {!phone && <ChannelEditToggle on={view.channelEditMode} onToggle={() => actions.toggleChannelEditMode()} className={cx('self-center', (tab !== 'mixer' || view.channels.length === 0) && 'invisible')} />}
      </nav>

      <main id={`${id}-painel`} role="tabpanel" aria-labelledby={`${id}-aba-${tab}`} data-pocket-part={tab} className={cx('min-h-0 min-w-0 [grid-area:main]', MAIN[layout])}>
        {part()}
      </main>

      <PocketDock view={view} actions={actions} clock={clock} pulse={pulse} className="z-10 [grid-area:dock]" />
      {slots.channelEditPanel}
    </div>
  )
}
