// As marcações da separação aberta (seções e dinâmicas) e o canal de voz guia feito com elas. Marcar
// gruda no tempo da agulha, e a seção detectada, no "1"; a voz só se ouve no canal, e mudar uma
// marcação avisa que falta atualizar.
import { useCallback, useMemo, useRef, useState } from 'react'
import { VOICE_COPY } from '../../components/separation/toolsCopy'
import type { Analyst } from '../../lib/separation/analysis'
import { isSectionCue, snapToBar, snapToBeat, type TimelineGrid } from '../../lib/separation/timeline'
import { GUIDE_ID } from '../../lib/separation/tracks'
import { MissingVoice, parseCueTime, renderVoiceGuideWav, voiceSourceTrack, type GuideAudio, type GuideCueOption, type VoiceCue } from '../../lib/separation/voiceGuide'
import { engineReaches, sized, type SeparationTracks } from './useSeparationTracks'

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
/** O campo mostra o tempo cortado ("0:12" pra quem está em 12,25 s): o mesmo texto de volta não é mudança. */
const asShown = (time: number, typed: number, raw: string): boolean => {
  const k = 10 ** (raw.trim().split('.')[1]?.length ?? 0)
  return Math.floor(time * k + 1e-6) === Math.round(typed * k)
}

/** As mesmas falas nos mesmos lugares: o canal já está igual às marcações. */
const sameCues = (a: readonly VoiceCue[], b: readonly VoiceCue[] | null): boolean =>
  b !== null && a.length === b.length && a.every((x, k) => x.file === b[k].file && Math.abs(x.time - b[k].time) < 1e-6)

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

  // A mesma lista de volta: nada mudou, então nada fica pendente nem é gravado.
  const edit = useCallback((f: (c: readonly VoiceCue[]) => readonly VoiceCue[]) => setCues((c) => { const n = f(c); return n === c ? c : [...n].sort(byTime) }), [])
  const move = useCallback((id: string, time: number) => edit((c) => (
    c.some((x) => x.id === id && Math.abs(x.time - time) > 1e-6) ? c.map((x) => (x.id === id ? { ...x, time } : x)) : c
  )), [edit])
  const render = useCallback(async () => {
    // Antes de a primeira faixa chegar não se sabe o tamanho da música, e o fim dela ficaria de fora.
    await engineReaches(engine, sized)
    return renderVoiceGuideWav(cues, engine.getSnapshot().duration || 300, decode)
  }, [engine, cues, decode])

  const actions = useMemo(() => ({
    add: (o: GuideCueOption) => {
      const time = snapToBeat(engine.now(), grid, duration)
      seq.current += 1
      const id = `${Date.now()}-${seq.current}`
      edit((c) => [...c, { id, time, label: o.label, file: o.file }])
    },
    remove: (id: string) => edit((c) => (c.some((x) => x.id === id) ? c.filter((x) => x.id !== id) : c)),
    setTime: (id: string, text: string) => {
      const raw = text.replace(',', '.')
      const typed = parseCueTime(raw)
      if (cues.some((x) => x.id === id && asShown(x.time, typed, raw))) return
      // Com a música ainda por carregar, não há fim pra respeitar.
      move(id, duration > 0 ? Math.min(typed, Math.max(0, duration - 0.5)) : typed)
    },
    clear: () => setCues([]),
  }), [engine, grid, duration, cues, edit, move])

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
      const placed = found.map((c) => ({ ...c, time: (isSectionCue(c) ? snapToBar : snapToBeat)(c.time, grid, duration) }))
      // Troca as seções e a contagem; as dinâmicas que a pessoa marcou não são dela, e ficam.
      setCues((now) => [...now.filter((c) => c.file.startsWith('Dynamic Cues/')), ...placed].sort(byTime))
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
      setMessage(e instanceof MissingVoice ? e.message : VOICE_COPY.renderError)
    } finally {
      setBusy(null)
    }
  }, [cues, render, putGenerated])

  return { cues, hasGuide, pending: cues.length > 0 && !sameCues(cues, committed), busy, message, move, render, detect, commit, ...actions }
}
