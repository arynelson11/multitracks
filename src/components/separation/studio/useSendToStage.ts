// O que a janela de levar faz: grava a separação antes, se ela ainda não foi gravada; leva as faixas com
// o andamento de verdade e o cancelar; guarda quais click, voz guia e seções foram; e troca só o que
// mudou deles quando a música já está no repertório. Com pouca memória, o áudio da tela sai enquanto o
// palco abre a música.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { SeparationSession } from '../../../hooks/useSeparationSession'
import { SEPARATOR_CLICK_NAME, VOICE_GUIDE_NAME } from '../../../lib/generatedChannels'
import { memoryClassNow } from '../../../lib/memoryProfile'
import { readSepPrefs, writeSepPrefs, type TakenParts } from '../../../lib/separation/sepPrefs'
import { sectionsKey, separationMarkers } from '../../../lib/separation/stageHandoff'
import { CLICK_ID, GUIDE_ID } from '../../../lib/separation/tracks'
import { SEND_COPY, type ChangedParts } from '../toolsCopy'
import type { SendResult, StageLink, StageUpdate } from './contracts'

export type SendPhase = 'perguntar' | 'guardando' | 'levando' | 'abrindo' | 'pronto' | 'erro' | 'no-repertorio' | 'atualizando' | 'atualizado' | 'erro-atualizar'

export interface SendState {
  phase: SendPhase
  /** Faixas já no aparelho, e quantas são. */
  done: number
  total: number
  cancelling: boolean
  error: string
}

const START: SendState = { phase: 'perguntar', done: 0, total: 0, cancelling: false, error: '' }

const keyOf = (s: SeparationSession, id: string): string | null => s.tracks.stems.find((t) => t.id === id)?.key ?? null
/** O click, a voz guia e as seções que estão na tela agora. */
const partsOf = (s: SeparationSession): TakenParts => ({ click: keyOf(s, CLICK_ID), guide: keyOf(s, GUIDE_ID), sections: sectionsKey(separationMarkers(s.guide.cues)) })

/** O que está aqui e não é o que foi levado. Sem saber o que foi (`taken` nulo), tudo conta. */
function changedSince(taken: TakenParts | null, now: TakenParts): ChangedParts {
  return {
    click: now.click !== null && now.click !== taken?.click, guide: now.guide !== null && now.guide !== taken?.guide,
    sections: now.sections !== '' && now.sections !== taken?.sections, known: taken !== null,
  }
}

/** O áudio do canal num arquivo com o nome que o palco reconhece como gerado pelo app. */
async function channelFile(s: SeparationSession, id: string, name: string): Promise<File> {
  const url = s.tracks.stems.find((t) => t.id === id)?.url
  const res = url ? await fetch(url) : null
  if (!res?.ok) throw new Error(`o áudio de ${name} não veio`)
  return new File([await res.blob()], `${name}.wav`, { type: 'audio/wav' })
}

export function useSendToStage(session: SeparationSession, stage: StageLink, onClose: () => void) {
  const { id } = session.save
  const [state, setState] = useState<SendState>(() => (stage.has(id) ? { ...START, phase: 'no-repertorio' } : START))
  const [taken, setTaken] = useState(() => readSepPrefs(id).taken)
  const [updated, setUpdated] = useState<ChangedParts | null>(null)
  const set = useCallback((p: Partial<SendState>) => setState((s) => ({ ...s, ...p })), [])

  const live = useRef({ session, stage, onClose, mounted: true })
  useLayoutEffect(() => { live.current = { ...live.current, session, stage, onClose } })
  /** O que está andando agora (um por vez). */
  const run = useRef<AbortController | null>(null)

  // O áudio que a tela soltou volta no erro, e quando a janela sai (CONTINUAR AQUI, o X, o Esc).
  const unloaded = useRef(false)
  const giveBack = useCallback(() => {
    if (!unloaded.current) return
    unloaded.current = false
    live.current.session.tracks.engine.reload()
  }, [])
  useEffect(() => {
    live.current.mounted = true
    return () => {
      live.current.mounted = false
      run.current?.abort()
      giveBack()
    }
  }, [giveBack])

  const send = useCallback(async () => {
    if (run.current) return
    const ctrl = new AbortController()
    run.current = ctrl
    const stop = (p: Partial<SendState> | null) => {
      run.current = null
      giveBack()
      if (p) set(p)
      else if (live.current.mounted) live.current.onClose()
    }

    if (!live.current.session.save.saved) {
      set({ ...START, phase: 'guardando' })
      const ok = await live.current.session.save.now()
      if (ctrl.signal.aborted) return stop(null)
      if (!ok) return stop({ phase: 'erro', error: SEND_COPY.saveError })
    }

    const now = live.current.session
    const sep = now.current()
    const going = partsOf(now)
    set({ ...START, phase: 'levando', total: sep.stems.length })
    let result: SendResult
    try {
      result = await live.current.stage.send(sep, {
        signal: ctrl.signal,
        onProgress: (done, total) => set({ done, total }),
        onLoading: () => {
          // Nunca a música decodificada duas vezes num aparelho com pouca memória.
          if (memoryClassNow() !== null && !unloaded.current) { unloaded.current = true; now.tracks.engine.unload() }
          set({ phase: 'abrindo' })
        },
      })
    } catch (e) {
      console.error('[Separação] a música não foi pro Multitracks', e)
      result = { ok: false, error: { kind: 'falhou', text: SEND_COPY.failed } }
    }
    if (!result.ok) return stop(result.cancelled ? null : { phase: 'erro', error: result.error.text })
    // Aqui o áudio continua solto: quem segura a música agora é o palco.
    run.current = null
    writeSepPrefs(sep.id, { taken: going })
    setTaken(going)
    set({ phase: 'pronto' })
  }, [set, giveBack])

  const cancel = useCallback(() => {
    run.current?.abort()
    set({ cancelling: true })
  }, [set])

  const changed = changedSince(taken, partsOf(session))
  const update = useCallback(async () => {
    if (run.current) return
    run.current = new AbortController()
    const { session: now, stage: to } = live.current
    const here = partsOf(now)
    const what = changedSince(taken, here)
    set({ phase: 'atualizando', error: '' })
    try {
      const parts: StageUpdate = {}
      if (what.click) parts.click = await channelFile(now, CLICK_ID, SEPARATOR_CLICK_NAME)
      if (what.guide) parts.guide = await channelFile(now, GUIDE_ID, VOICE_GUIDE_NAME)
      if (what.sections) parts.sections = { to: separationMarkers(now.guide.cues), from: taken?.sections ? [taken.sections] : [] }
      if (!(await to.update(id, parts))) throw new Error('o palco não trocou o canal')
      const next: TakenParts = {
        click: what.click ? here.click : taken?.click ?? null, guide: what.guide ? here.guide : taken?.guide ?? null,
        sections: what.sections ? here.sections : taken?.sections ?? '',
      }
      writeSepPrefs(id, { taken: next })
      setTaken(next)
      setUpdated(what)
      set({ phase: 'atualizado' })
    } catch (e) {
      console.error('[Separação] o Multitracks não foi atualizado', e)
      set({ phase: 'erro-atualizar', error: SEND_COPY.updateError })
    } finally {
      run.current = null
    }
  }, [id, taken, set])

  const open = useCallback(() => {
    live.current.stage.open(id)
    live.current.onClose()
  }, [id])

  return { ...state, changed, updated, send, cancel, update, open }
}
