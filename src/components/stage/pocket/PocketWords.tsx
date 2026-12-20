import { useMemo, useState } from 'react'
import { Guitar, Maximize2 } from 'lucide-react'
import { chordSheetForStage } from '../../../lib/chordTranspose'
import { parseLrc } from '../../../lib/holyrics/lyricsTime'
import type { StageClock } from '../../../lib/stageContracts'
import { ChordsView } from '../../follower/ChordsView'
import { EmptyView } from '../../follower/EmptyView'
import { LyricsView } from '../../follower/LyricsView'
import { Button, Segmented } from '../../ui'
import { Icon } from '../icons'
import { useFrame } from '../useFrame'

/** A letra e a cifra da música de agora, como estão no repertório. */
export interface SongWords { lyrics: string | null; lyricsSynced: string | null; chords: string | null; originalKey: string | null; pitch: number }

export interface PocketWordsProps {
  words: SongWords | null
  clock: Pick<StageClock, 'position'>
  /** O teleprompter, na tela inteira. */
  onFull(): void
}

/**
 * LETRA e CIFRA com o transporte à mão: as mesmas telas do celular da banda, lendo a música daqui. A letra
 * sincronizada rola sozinha, a cifra vem no TOM que o palco toca, e TELA CHEIA abre o teleprompter.
 */
export function PocketWords({ words, clock, onFull }: PocketWordsProps) {
  const [side, setSide] = useState<'letra' | 'cifra'>('letra')
  const [synced, sheet, sheetKey, pitch] = [words?.lyricsSynced ?? '', words?.chords ?? '', words?.originalKey ?? null, words?.pitch ?? 0]
  const lines = useMemo(() => {
    const parsed = synced ? parseLrc(synced) : []
    return parsed.some((l) => l.text.trim()) ? parsed : []
  }, [synced])
  const chords = useMemo(() => (sheet.trim() ? chordSheetForStage(sheet, sheetKey, pitch) : ''), [sheet, sheetKey, pitch])
  const hasLyrics = lines.length > 0 || !!words?.lyrics?.trim()
  const shown = side === 'cifra' && chords ? 'cifra' : hasLyrics ? 'letra' : chords ? 'cifra' : 'letra'

  // O tempo entra de meio em meio segundo: a LyricsView só precisa saber em que frase está.
  const [time, setTime] = useState(0)
  useFrame(() => {
    const t = Math.round(clock.position() * 4) / 4
    setTime((old) => (old === t ? old : t))
  }, shown === 'letra' && lines.length > 0)

  if (!hasLyrics && !chords) {
    return (
      <div className="h-full [container-type:size]">
        <EmptyView icon={<Icon name="lyrics" className="size-12" />} title="Esta música ainda não tem letra">A letra e a cifra entram pela Biblioteca, na música salva na nuvem.</EmptyView>
      </div>
    )
  }
  return (
    <div className="flex h-full flex-col gap-1.5 short:flex-row-reverse short:gap-3">
      <div className="flex shrink-0 items-center justify-between gap-3 short:flex-col short:items-stretch short:justify-start short:gap-2">
        {hasLyrics && chords
          ? <Segmented aria-label="Letra ou cifra" options={[{ value: 'letra', label: 'LETRA' }, { value: 'cifra', label: 'CIFRA' }]} value={shown} onChange={setSide} />
          : <span className="ps-label flex items-center gap-2">{shown === 'cifra' && <Guitar aria-hidden="true" className="size-4" />}{shown}</span>}
        <Button icon={<Maximize2 aria-hidden="true" className="size-4" />} title="Abre o teleprompter" onClick={onFull}>TELA CHEIA</Button>
      </div>
      <div className="min-h-0 min-w-0 flex-1 [container-type:size]">
        {shown === 'cifra' ? <ChordsView text={chords} /> : <LyricsView lines={lines} text={words?.lyrics ?? null} time={time} />}
      </div>
    </div>
  )
}
