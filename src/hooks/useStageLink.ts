// A ligação da tela da Separação com o Multitracks (a StageLink de studio/contracts.ts, plano de
// 2026-12-20): saber se a música já foi levada, levar, atualizar o click e a voz guia e abrir no palco.
// A música separada só entra no repertório por aqui, quando a pessoa manda. Levar não fecha a
// Separação, não troca a música atual nem mexe no que está tocando: ela entra no fim do repertório.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { SendOptions, SendResult, StageLink, StageUpdate } from '../components/separation/studio/contracts'
import { SEPARATOR_CLICK_NAME, VOICE_GUIDE_NAME, isAppClickName } from '../lib/generatedChannels'
import { readSepPrefs } from '../lib/separation/sepPrefs'
import {
  fetchSeparationStems, findSeparationSong, isQuotaError, sectionsKey, sendError, sendErrorOf, separationChannelStates, separationMarkers, separationStageMeta, stemsToSend,
  type StoredStem,
} from '../lib/separation/stageHandoff'
import { addSwap, doneSwap, nextSwap, type StageSwap } from '../lib/separation/stageSwaps'
import type { useAudioEngine } from './useAudioEngine'
import type { SavedSeparation } from './useSeparationLibrary'

type Engine = ReturnType<typeof useAudioEngine>

export interface StageLinkInput extends Pick<Engine,
  'isReady' | 'isRestoring' | 'isPlaying' | 'isCountingIn' | 'isOnAir' | 'playlist' | 'activeSongIndex'
  | 'loadFiles' | 'putStagedStem' | 'discardStagedStems' | 'savedSeparationIds' | 'replaceAppChannel' | 'setSongMarkers'
> {
  userId: string | null
  /** A Separação está na tela: com o motor desligado, é quando o repertório salvo é lido. */
  separatorOpen: boolean
  /** Troca a música atual do palco, com a trava do Livre. */
  jumpToSong(index: number): void
  /** Liga o motor por trás da Separação: quem fechar ela volta pra onde estava. */
  startBehind(): Promise<void>
  /** Fecha a Separação e mostra o palco (ligando o motor, se precisar). */
  showStage(): void
}

const CANCELLED: SendResult = { ok: false, cancelled: true }
const NONE: readonly string[] = []

/** Espera a promessa; cancelado, desiste na hora (o que ela fazia segue por trás). */
function orCancelled<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(new DOMException('Cancelado', 'AbortError'))
    if (signal.aborted) { stop(); return }
    signal.addEventListener('abort', stop, { once: true })
    p.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
}

const release = (list: (() => void)[]) => { for (const go of list.splice(0)) go() }

export function useStageLink(i: StageLinkInput): StageLink {
  const up = i.isReady && !i.isRestoring
  const quiet = !i.isPlaying && !i.isCountingIn
  // Levar e atualizar atravessam renderizações: leem sempre o palco de agora.
  const live = useRef({ ...i, up, quiet })
  useLayoutEffect(() => { live.current = { ...i, up, quiet } })

  // Quem espera o motor ficar de pé (levar) e quem desiste de esperar porque a VS começou (atualizar).
  const waiting = useRef<{ up: (() => void)[]; playing: (() => void)[] }>({ up: [], playing: [] })
  useEffect(() => { if (up) release(waiting.current.up) }, [up])
  useEffect(() => { if (!quiet) release(waiting.current.playing) }, [quiet])

  // ── Já está no repertório? ──
  // Com o motor de pé, o repertório aberto. Desligado (a Separação aberta pela tela inicial), o salvo.
  const [savedIds, setSavedIds] = useState(NONE)
  const readSaved = i.separatorOpen && !up
  useEffect(() => {
    if (!readSaved) return
    let alive = true
    live.current.savedSeparationIds().then(
      (list) => { if (alive) setSavedIds(list) },
      (e: unknown) => { console.error('[Separação] não deu pra ler o repertório salvo', e) },
    )
    return () => { alive = false }
  }, [readSaved])
  const idsKey = (up ? i.playlist.flatMap((s) => (s.separation ? [s.separation.id] : [])) : savedIds).join('\n')
  const ids = useMemo(() => new Set(idsKey.split('\n')), [idsKey])

  // O pedido de abrir no palco que espera a música e a parada da VS.
  const [arrival, setArrival] = useState<{ sepId: string } | null>(null)

  // ── Levar ──
  const send = useCallback(async (sep: SavedSeparation, { signal, onProgress, onLoading }: SendOptions): Promise<SendResult> => {
    const inStage = () => live.current.up && findSeparationSong(live.current.playlist, sep.id) >= 0
    if (inStage()) return { ok: true }
    // Um "abrir" de antes que não achou a música não pode puxar ela pra atual quando ela entrar agora.
    setArrival((a) => (a?.sepId === sep.id ? null : a))
    const tracks = stemsToSend(sep)
    const discard = (list: readonly string[]) => live.current.discardStagedStems(list)
    let stored: StoredStem[]
    try {
      stored = await fetchSeparationStems(tracks, { store: { put: (f) => live.current.putStagedStem(f), discard }, signal, onProgress })
    } catch (e) {
      if (signal.aborted) return CANCELLED
      console.error('[Separação] não deu pra baixar as faixas pro Multitracks', e)
      return { ok: false, error: sendErrorOf(e) }
    }
    // Daqui até a música entrar, qualquer saída tira as faixas do aparelho.
    let entered = false
    let tooBig = false
    try {
      onLoading()
      if (!live.current.up) {
        const ready = new Promise<void>((resolve) => { waiting.current.up.push(resolve) })
        if (!live.current.isReady) await orCancelled(live.current.startBehind(), signal)
        if (!live.current.up) await orCancelled(ready, signal)
      }
      // O repertório que acabou de voltar do aparelho pode já ter essa separação.
      if (inStage()) return { ok: true }
      const meta = separationStageMeta(sep, readSepPrefs(sep.id).bpmChosen)
      const markers = separationMarkers(sep.voiceCues)
      entered = await live.current.loadFiles([], meta.name, undefined, markers.length > 0 ? markers : undefined, meta.originalKey, meta.bpm, {
        artist: meta.artist, separation: meta.separation, channelStates: separationChannelStates(tracks), storedStems: stored, signal,
        onTooBig: () => { tooBig = true },
      })
      if (entered) return { ok: true }
      return signal.aborted ? CANCELLED : { ok: false, error: sendError(tooBig ? 'grande-demais' : 'falhou') }
    } catch (e) {
      if (signal.aborted) return CANCELLED
      console.error('[Separação] o palco não abriu as faixas', e)
      return { ok: false, error: sendError(isQuotaError(e) ? 'sem-espaco' : 'falhou') }
    } finally {
      if (!entered) await discard(stored.map((s) => s.id)).catch((e: unknown) => { console.error('[Separação] não deu pra tirar as faixas do aparelho', e) })
    }
  }, [])

  // ── Abrir no palco ──
  // A música vira a atual com a VS parada; tocando ou na pré-contagem, espera a parada (P8).
  const arrived = useRef<{ sepId: string } | null>(null)
  const open = useCallback((sepId: string) => {
    live.current.showStage()
    setArrival({ sepId })
  }, [])
  const at = arrival ? findSeparationSong(i.playlist, arrival.sepId) : -1
  const { activeSongIndex } = i
  useEffect(() => {
    if (!arrival || arrived.current === arrival || at < 0 || !up || !quiet) return
    // Calada entre duas músicas do AUTO: a próxima ainda vai entrar, e trocar a atual agora cancelaria ela.
    if (live.current.isOnAir()) return
    arrived.current = arrival
    if (at !== activeSongIndex) live.current.jumpToSong(at)
  }, [arrival, at, up, quiet, activeSongIndex])

  // ── Atualizar o click, a voz guia e as seções ──
  const queue = useRef<Promise<void>>(Promise.resolve())
  const refused = useRef(new Set<string>())
  const runSwaps = useCallback((): Promise<void> => {
    const put = async (songId: string, names: Parameters<Engine['replaceAppChannel']>[1], name: string, file: File | undefined) => {
      if (!file) return true
      try {
        return (await live.current.replaceAppChannel(songId, names, new File([file], `${name}.wav`, { type: file.type || 'audio/wav' }))) !== null
      } catch (e) {
        console.error('[Separação] o canal novo não entrou na música do palco', e)
        return false
      }
    }
    /** Nulo: a música está no repertório, mas guardada sem abrir (held), sem canais pra trocar. */
    const swap = async (s: StageSwap): Promise<boolean | null> => {
      const song = live.current.playlist.find((p) => p.separation?.id === s.sepId)
      if (!song) return false
      if (song.held) return null
      const click = await put(song.id, isAppClickName, SEPARATOR_CLICK_NAME, s.click)
      const guide = await put(song.id, [VOICE_GUIDE_NAME], VOICE_GUIDE_NAME, s.guide)
      if (!click || !guide) return false
      const { sections } = s
      // O que a pessoa ajustou no EDITAR do palco nunca é trocado.
      if (sections) {
        live.current.setSongMarkers(song.id, (now) => {
          const there = sectionsKey(now)
          return there === '' || sections.from.includes(there) ? [...sections.to] : now
        })
      }
      return true
    }
    const run = async () => {
      const { userId } = live.current
      // As da música que não abriu ficam guardadas até ela abrir.
      const later = new Set<string>()
      for (let s = await nextSwap(userId, later); s; s = await nextSwap(userId, later)) {
        const done = await swap(s)
        if (done === null) { later.add(s.id); continue }
        if (!done) refused.current.add(s.id)
        await doneSwap(userId, s.id)
      }
    }
    queue.current = queue.current.then(run).catch((e: unknown) => { console.error('[Separação] as trocas guardadas não terminaram', e) })
    return queue.current
  }, [])
  // O Multitracks abriu, a VS parou ou uma música guardada abriu: entram as que esperavam.
  const { userId } = i
  const heldKey = i.playlist.flatMap((s) => (s.held && s.separation ? [s.id] : [])).join('\n')
  useEffect(() => { if (up && quiet) void runSwaps() }, [up, quiet, userId, heldKey, runSwaps])

  const update = useCallback(async (sepId: string, { click, guide, sections }: StageUpdate): Promise<boolean> => {
    if (!click && !guide && !sections) return true
    const id = `${Date.now()}_${Math.random().toString(36).slice(2)}`
    try {
      await addSwap(live.current.userId, { id, sepId, ...(click ? { click } : {}), ...(guide ? { guide } : {}), ...(sections ? { sections } : {}) })
    } catch (e) {
      console.error('[Separação] não deu pra guardar o canal novo', e)
      return false
    }
    if (!live.current.up || !live.current.quiet) return true
    // A VS que começa no meio segura a troca até a parada; quem pediu não fica esperando.
    const started = new Promise<void>((resolve) => { waiting.current.playing.push(resolve) })
    await Promise.race([runSwaps(), started])
    return !refused.current.has(id)
  }, [runSwaps])

  return useMemo<StageLink>(() => ({ has: (sepId) => ids.has(sepId), send, update, open }), [ids, send, update, open])
}
