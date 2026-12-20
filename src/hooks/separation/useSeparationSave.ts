// Gravar a separação aberta em "Minhas separações": sozinha, 800 ms depois da última mudança, e ao
// sair. Sempre com a data dela (no Livre a data decide se ela é deste mês), nunca sem faixas, e uma
// gravação por vez, na ordem. O estado aparece ao lado do artista; tocar nele grava na hora.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MixState } from '../../lib/separation/mixEngine'
import type { SavedSeparation } from '../useSeparationLibrary'
import type { SeparationSource, SessionStem } from './useSeparationTracks'

export type SaveState = 'salvo' | 'salvando' | 'falhou'
/** O `saveSeparation` da biblioteca: devolve a id, ou nulo quando não gravou. */
export type SaveSeparation = (data: Omit<SavedSeparation, 'id' | 'createdAt'> & { id?: string; createdAt?: number }) => Promise<string | null>

/** O que é gravado. Um objeto novo quer dizer que algo mudou. */
export interface SeparationData {
  songName: string; artist: string; bpm: string; songKey: string
  stems: readonly SessionStem[]; mix: Readonly<Record<string, MixState>>; cues: SavedSeparation['voiceCues']
}

const SAVE_DELAY_MS = 800
const isRemote = (url: string) => /^https?:\/\//.test(url)

export interface SeparationSave {
  /** A id na biblioteca: a da separação, ou a que a primeira gravação vai usar. */
  id: string
  state: SaveState
  /** Já foi gravada alguma vez (só assim ela tem como ir pro Multitracks com a ligação). */
  saved: boolean
  /** Grava agora; verdadeiro se deu certo. */
  now(): Promise<boolean>
  /** Um canal que terminou de subir depois de a tela fechar. */
  late(stemId: string, key: string, url: string): void
}

/** A id de uma separação que ainda não foi gravada, no formato da biblioteca. */
export const newSeparationId = (): string => `sep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

/** `newId`: a id que a separação nova vai ter, quando quem monta já escolheu. */
export function useSeparationSave(source: SeparationSource, data: SeparationData, save: SaveSeparation, newId?: string): SeparationSave {
  // A id nasce uma vez só quando a separação nova não gravou: repetir a gravação nunca cria duas.
  const [id] = useState(() => source.id ?? newId ?? newSeparationId())
  const [savedData, setSavedData] = useState<SeparationData | null>(source.id ? data : null)
  const [phase, setPhase] = useState<'parado' | 'gravando' | 'falhou'>(source.id ? 'parado' : 'falhou')
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const live = useRef({ data, save })
  useLayoutEffect(() => { live.current = { data, save } })
  const { createdAt } = source

  const write = useCallback((d: SeparationData): Promise<boolean> => {
    const stems = d.stems.filter((s) => isRemote(s.url)).map((s) => ({
      id: s.id, name: s.name, url: s.url, color: s.color, state: d.mix[s.id], ...(s.thumb ? { thumb: s.thumb } : {}),
    }))
    if (stems.length === 0) return Promise.resolve(false)
    const run = queue.current.then(() => live.current.save({
      id, createdAt, songName: d.songName, artist: d.artist, bpm: d.bpm, songKey: d.songKey, stems, voiceCues: [...d.cues],
    })).then((saved) => saved !== null, (e: unknown) => { console.error('[Separação] não gravou', e); return false })
    queue.current = run
    return run
  }, [id, createdAt])

  const now = useCallback(async () => {
    const d = live.current.data
    setPhase('gravando')
    const ok = await write(d)
    setPhase(ok ? 'parado' : 'falhou')
    if (ok) setSavedData(d)
    return ok
  }, [write])

  const dirty = data !== savedData
  useEffect(() => {
    if (!dirty) return
    const t = window.setTimeout(() => { void now() }, SAVE_DELAY_MS)
    return () => window.clearTimeout(t)
  }, [data, dirty, now])
  // Ao sair, o último estado vai sempre, sem esperar os 800 ms.
  useEffect(() => () => { void write(live.current.data) }, [write])

  const late = useCallback((stemId: string, key: string, url: string) => {
    const d = live.current.data
    if (!d.stems.some((s) => s.id === stemId && s.key === key)) return
    const next = { ...d, stems: d.stems.map((s) => (s.id === stemId ? { ...s, url } : s)) }
    // Fica valendo: se o outro canal também terminar de subir depois, a gravação dele leva os dois.
    live.current = { ...live.current, data: next }
    void write(next)
  }, [write])

  return {
    id, saved: savedData !== null, now, late,
    state: phase === 'gravando' ? 'salvando' : phase === 'falhou' ? 'falhou' : dirty ? 'salvando' : 'salvo',
  }
}
