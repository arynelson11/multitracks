// As marcações da separação aberta (seções e dinâmicas) e o canal de voz guia feito com elas. Marcar
// gruda no tempo da agulha; a voz só se ouve no canal, e mudar uma marcação avisa que falta atualizar.
import { useCallback, useMemo, useRef, useState } from 'react'
import { VOICE_COPY } from '../../components/separation/toolsCopy'
import type { Analyst } from '../../lib/separation/analysis'
import { snapToBeat, type TimelineGrid } from '../../lib/separation/timeline'
import { GUIDE_ID } from '../../lib/separation/tracks'
import { parseCueTime, renderVoiceGuideWav, voiceSourceTrack, type GuideAudio, type GuideCueOption, type VoiceCue } from '../../lib/separation/voiceGuide'
import type { SeparationTracks } from './useSeparationTracks'

export interface SeparationGuide {
  cues: readonly VoiceCue[]
  /** Há marcação que ainda não está no canal. */
  pending: boolean
  hasGuide: boolean
  busy: 'detect' | 'render' | null
  message: string | null
  /** Marca no tempo da agulha. */
  add(o: GuideCueOption): void
  remove(id: string): void
  /** O tempo digitado na lista ("1:05"). */
  setTime(id: string, raw: string): void
  move(id: string, time: number): void
  clear(): void
  detect(): Promise<void>
  commit(): Promise<void>
  /** O áudio da voz guia com as marcações de agora (o publicar na nuvem usa quando o canal não existe). */
  render(): Promise<Blob | null>
}

const byTime = (a: VoiceCue, b: VoiceCue) => a.time - b.time

/** Só decodifica as falas, na taxa em que a mistura é escrita (não toca nada). */
function guideDecoder(): BaseAudioContext {
  const Offline = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext
  return new Offline(1, 1, 44100)
}

export function useSeparationGuide(i: { initial: readonly VoiceCue[]; bpm: string; grid: TimelineGrid | null; tracks: SeparationTracks; analyst: Analyst }): SeparationGuide {
  const { tracks, grid, bpm, analyst } = i
  const { engine, stems, putGenerated } = tracks
  const { duration } = tracks.audio
  const hasGuide = stems.some((s) => s.id === GUIDE_ID)
  const [cues, setCues] = useState<readonly VoiceCue[]>(() => [...i.initial].sort(byTime))
  // As marcações que estão no canal (as salvas, quando a separação já veio com ele).
  const [committed, setCommitted] = useState<readonly VoiceCue[] | null>(hasGuide ? cues : null)
  const [busy, setBusy] = useState<'detect' | 'render' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const seq = useRef(0)

  const cache = useRef(new Map<string, GuideAudio>())
  const decode = useCallback(async (url: string): Promise<GuideAudio | null> => {
    const cached = cache.current.get(url)
    if (cached) return cached
    try {
      const buffer = await guideDecoder().decodeAudioData(await (await fetch(url)).arrayBuffer())
      cache.current.set(url, buffer)
      return buffer
    } catch (e) {
      console.error('Voz guia: a fala não carregou', url, e)
      return null
    }
  }, [])

  const edit = useCallback((f: (c: readonly VoiceCue[]) => readonly VoiceCue[]) => setCues((c) => [...f(c)].sort(byTime)), [])
  const move = useCallback((id: string, time: number) => edit((c) => c.map((x) => (x.id === id ? { ...x, time } : x))), [edit])
  const render = useCallback(() => renderVoiceGuideWav(cues, duration || 300, decode), [cues, duration, decode])

  const actions = useMemo(() => ({
    add: (o: GuideCueOption) => {
      const time = snapToBeat(engine.now(), grid, duration)
      seq.current += 1
      edit((c) => [...c, { id: `${Date.now()}-${seq.current}`, time, label: o.label, file: o.file }])
    },
    remove: (id: string) => edit((c) => c.filter((x) => x.id !== id)),
    setTime: (id: string, raw: string) => move(id, Math.min(parseCueTime(raw.replace(',', '.')), Math.max(0, duration - 0.5))),
    clear: () => setCues([]),
  }), [engine, grid, duration, edit, move])

  const detect = useCallback(async () => {
    setMessage(null)
    setBusy('detect')
    try {
      // A voz é a melhor fonte: em louvor, a entrada e a saída dela demarcam as partes melhor que a
      // energia da mistura, em que a bateria domina.
      const source = voiceSourceTrack(stems)
      const buffer = source ? engine.bufferOf(source.id) : null
      if (!buffer) throw new Error(source ? VOICE_COPY.waitTracks : 'Sem faixas para analisar')
      const found = await analyst.cues(buffer, bpm)
      setCues(found.map((c) => ({ ...c, time: snapToBeat(c.time, grid, duration) })).sort(byTime))
    } catch (e) {
      console.error('[Voz guia] a detecção falhou', e)
      setMessage(VOICE_COPY.detectError(e instanceof Error ? e.message : String(e)))
    } finally {
      setBusy(null)
    }
  }, [stems, engine, analyst, bpm, grid, duration])

  const commit = useCallback(async () => {
    if (cues.length === 0) { setMessage(VOICE_COPY.needCues); return }
    setMessage(null)
    setBusy('render')
    try {
      const blob = await render()
      if (!blob) throw new Error('a mistura saiu vazia')
      putGenerated(GUIDE_ID, blob, `voz_guia_${Date.now()}.wav`)
      setCommitted(cues)
    } catch (e) {
      console.error('[Voz guia] o canal não foi gerado', e)
      setMessage(VOICE_COPY.renderError)
    } finally {
      setBusy(null)
    }
  }, [cues, render, putGenerated])

  return { cues, hasGuide, pending: cues.length > 0 && cues !== committed, busy, message, move, render, detect, commit, ...actions }
}
