// A tela do celular da banda no Modo Ao Vivo, na linguagem do palco (2026-12-20). Todo celular
// conectado vê a música, o tom, a seção, a letra, a cifra, o repertório e as Anotações; quem o
// computador liberou também controla. A tela só mostra o estado que chega do computador (useLiveSync) e
// manda os pedidos: quem decide é ele. Abre por http://<IP>:<porta>, fora de contexto seguro: nada aqui
// (nem no que é importado) pode usar API que só existe em HTTPS (scripts/verify-lan confere).
import { useEffect, useId, useMemo, useState } from 'react'
import { Columns3, Guitar, ListMusic, Radio, StickyNote } from 'lucide-react'
import type { FollowerState } from '../hooks/useLiveSync'
import { useFollowerScreen } from '../hooks/useFollowerScreen'
import { chordSheetForStage } from '../lib/chordTranspose'
import { parseLrc } from '../lib/holyrics/lyricsTime'
import { Icon } from './stage/icons'
import { ChordsView } from './follower/ChordsView'
import { EmptyView, TabName } from './follower/EmptyView'
import { FollowerFooter } from './follower/FollowerFooter'
import { FollowerTop } from './follower/FollowerTop'
import { LyricsView } from './follower/LyricsView'
import { NotesView } from './follower/NotesView'
import { notesMark, readSeenNotes, readView, saveSeenNotes, saveView, shownView } from './follower/prefs'
import type { FollowerViewId } from './follower/prefs'
import { SectionView } from './follower/SectionView'
import { SetlistView } from './follower/SetlistView'
import { MixerSheet, PadsSheet } from './follower/sheets'
import type { SendCommand } from './follower/types'
import { ViewTabs } from './follower/ViewTabs'

interface FollowerViewProps {
  state: FollowerState
  isConnected: boolean
  sendCommand: SendCommand
}

// Em pé: topo, visão, abas e rodapé, um embaixo do outro. Deitado (short: largo e baixo): as abas vão pra
// lateral direita, ao alcance do polegar, e a visão fica com toda a altura que sobra.
const ROOT =
  'grid h-[100dvh] grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto_auto] overflow-hidden bg-ps-ink font-ps-sans text-ps-bone select-none short:grid-cols-[minmax(0,1fr)_auto] short:grid-rows-[auto_minmax(0,1fr)_auto]'

const EMPTY_ICON = 'size-12'

export function FollowerView({ state, isConnected, sendCommand }: FollowerViewProps) {
  useFollowerScreen()
  const id = useId()
  const [choice, setChoice] = useState<FollowerViewId>(() => readView() ?? 'lyrics')
  // A música em que a pessoa tocou na aba: nela vale a aba, mesmo vazia (ver shownView).
  const [pickedIn, setPickedIn] = useState<string | null>(null)
  const [sheet, setSheet] = useState<'mixer' | 'pads' | null>(null)
  const song = `${state.activeIndex}|${state.songName ?? ''}`

  const lines = useMemo(() => {
    const parsed = state.lyricsSynced ? parseLrc(state.lyricsSynced) : []
    return parsed.some((l) => l.text.trim()) ? parsed : []
  }, [state.lyricsSynced])
  const hasLyrics = lines.length > 0 || !!state.lyrics?.trim()
  const hasChords = !!state.chords?.trim()
  // A cifra no tom que o palco toca (v1.4.31): o host manda a cifra como foi colada, o tom original e o TOM.
  const chords = useMemo(
    () => (state.chords ? chordSheetForStage(state.chords, state.originalKey, state.pitch) : ''),
    [state.chords, state.originalKey, state.pitch],
  )
  const view = shownView(choice, { lyrics: hasLyrics, chords: hasChords, picked: pickedIn === song })
  const choose = (next: FollowerViewId) => {
    setChoice(next)
    setPickedIn(song)
    saveView(next)
  }

  // Anotações vistas: com a aba aberta, o que está na tela já foi visto (ajuste na renderização, sem efeito).
  const notes = state.notes.trim() ? state.notes : ''
  const mark = useMemo(() => notesMark(notes.trim()), [notes])
  const [seenNotes, setSeenNotes] = useState(readSeenNotes)
  if (notes && view === 'notes' && seenNotes !== mark) setSeenNotes(mark)
  useEffect(() => { if (seenNotes !== null) saveSeenNotes(seenNotes) }, [seenNotes])

  // O computador tirou o controle (ou a música ficou sem canais): o painel aberto fecha e não volta sozinho.
  if (sheet && (!state.controlEnabled || (sheet === 'mixer' && state.channels.length === 0))) setSheet(null)

  const hasSection = !!state.currentMarker || !!state.nextMarkerLabel || !!state.armed || state.sections.length > 0
  /** Onde tem conteúdo agora, pra frase da visão vazia dizer o que fazer. */
  const elsewhere = hasSection
    ? <>Toque em <TabName>SEÇÃO</TabName> pra acompanhar em que parte a música está.</>
    : notes
      ? <>Toque em <TabName>ANOTAÇÕES</TabName> pra ler o recado de quem está no computador.</>
      : state.setlist.length > 0
        ? <>Toque em <TabName>REPERTÓRIO</TabName> pra ver a ordem das músicas.</>
        : <>O que for cadastrado no computador aparece aqui.</>

  function content() {
    // Repertório e Anotações não dependem da música de agora.
    if (view === 'setlist') {
      return state.setlist.length > 0
        ? <SetlistView state={state} onSelect={(index) => sendCommand('select-song', { index })} />
        : <EmptyView icon={<ListMusic className={EMPTY_ICON} />} title="O repertório está vazio">As músicas que entrarem no repertório do computador aparecem aqui.</EmptyView>
    }
    if (view === 'notes') {
      return notes
        ? <NotesView text={notes} />
        : <EmptyView icon={<StickyNote className={EMPTY_ICON} />} title="Nenhuma anotação ainda">O que for escrito em Anotações, no computador, aparece aqui na hora.</EmptyView>
    }
    if (!state.songName) {
      return isConnected
        ? <EmptyView icon={<Radio className={EMPTY_ICON} />} title="Esperando o computador">Assim que uma música abrir no computador, ela aparece aqui.</EmptyView>
        : <EmptyView icon={<Radio className={EMPTY_ICON} />} title="Procurando o computador">Confira se este celular está no mesmo Wi-Fi do computador e se o Modo Ao Vivo está ligado.</EmptyView>
    }
    if (view === 'section') {
      return hasSection
        ? <SectionView state={state} sendCommand={sendCommand} />
        : <EmptyView icon={<Columns3 className={EMPTY_ICON} />} title="Esta música ainda não tem seções">As partes marcadas no computador (Intro, Verso, Refrão) aparecem aqui, com a próxima e a contagem.</EmptyView>
    }
    if (view === 'chords') {
      return hasChords
        ? <ChordsView key={song} text={chords} note={choice === 'lyrics' ? 'Sem letra nesta música: esta é a cifra dela.' : undefined} />
        : <EmptyView icon={<Guitar className={EMPTY_ICON} />} title="Esta música ainda não tem cifra">{hasLyrics ? <>Ela tem letra: toque em <TabName>LETRA</TabName>.</> : elsewhere}</EmptyView>
    }
    return hasLyrics
      ? <LyricsView key={song} lines={lines} text={state.lyrics} time={state.currentTime} />
      : <EmptyView icon={<Icon name="lyrics" className={EMPTY_ICON} />} title="Esta música ainda não tem letra">{hasChords ? <>Ela tem cifra: toque em <TabName>CIFRA</TabName>.</> : elsewhere}</EmptyView>
  }

  return (
    // data-follower-view: a verificação da rede local (scripts/verify-lan) confere que a tela da banda montou.
    <div data-follower-view className={ROOT}>
      <FollowerTop state={state} isConnected={isConnected} sendCommand={sendCommand} showSection={view !== 'section'} className="short:col-start-1 short:row-start-1" />
      {/* Contêiner de medida (cqw e cqh): as visões escolhem o tamanho do texto pela área delas. */}
      <main className="min-h-0 min-w-0 [container-type:size] short:col-start-1 short:row-start-2 short:pl-[env(safe-area-inset-left)]">
        <div
          id={`${id}-painel`} role="tabpanel" aria-labelledby={`${id}-aba-${view}`} tabIndex={0}
          className="h-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or"
        >
          {content()}
        </div>
      </main>
      <ViewTabs
        id={id} value={view} onChange={choose} unreadNotes={notes !== '' && seenNotes !== mark} loop={state.activeLoop?.remaining ?? null}
        className="bg-ps-ink-0 px-1.5 py-1.5 short:col-start-2 short:row-span-2 short:row-start-1 short:border-l short:border-ps-line short:pr-[max(6px,env(safe-area-inset-right))]"
      />
      <FollowerFooter
        state={state} sendCommand={sendCommand} onOpenMixer={() => setSheet('mixer')} onOpenPads={() => setSheet('pads')}
        className="short:col-span-2 short:row-start-3"
      />
      {sheet === 'mixer' && <MixerSheet channels={state.channels} sendCommand={sendCommand} onClose={() => setSheet(null)} />}
      {sheet === 'pads' && <PadsSheet state={state} sendCommand={sendCommand} onClose={() => setSheet(null)} />}
    </div>
  )
}
