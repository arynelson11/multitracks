// As faixas da separação aberta: o motor, o mixer de cada uma, as ondas (com a miniatura do cartão) e
// o click e a voz guia gerados aqui, que tocam na hora pelo endereço local e sobem pra nuvem por trás.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { memoryClassNow } from '../../lib/memoryProfile'
import { SEPARATOR_CLICK_NAME, VOICE_GUIDE_NAME } from '../../lib/generatedChannels'
import { uploadToR2 } from '../../lib/r2'
import { MixEngine, type EngineSnapshot, type MixState } from '../../lib/separation/mixEngine'
import type { TrackStatus } from '../../lib/separation/trackLoader'
import { CLICK_ID, GUIDE_ID, isGenerated, loadOrder, orderTracks, trackColor } from '../../lib/separation/tracks'
import { computeWavePeaks, thumbOf, type WavePeaks } from '../../lib/separation/waveform'
import type { SavedSeparation, SavedStem } from '../useSeparationLibrary'

/** A separação que abre na tela. Sem `id`: acabou de ser feita e ainda não foi gravada. */
export type SeparationSource = Omit<SavedSeparation, 'id'> & { id: string | null }

/** `key`: qual áudio é. Nos gerados aqui, o nome do arquivo (o mesmo antes e depois de subir pra nuvem). */
export interface SessionStem extends SavedStem { key: string }
export type GeneratedId = typeof CLICK_ID | typeof GUIDE_ID

const lastSegment = (url: string): string => url.split(/[?#]/)[0].split('/').pop() || url
/** O servidor põe a hora e as pastas na frente do nome: vale o nome que o canal tinha quando foi gerado. */
const generatedKey = (url: string): string => /(?:click|voz_guia)_\d+\.wav$/.exec(lastSegment(url))?.[0] ?? lastSegment(url)
const toSession = (s: SavedStem): SessionStem => ({ ...s, key: isGenerated(s) ? generatedKey(s.url) : s.url })

/** A faixa ainda vem (está na fila ou descendo). */
export const coming = (s: TrackStatus | undefined): boolean => s === 'esperando' || s === 'carregando'
/** Já se sabe o tamanho da música (ou nenhuma faixa vem mais pra dizer). */
export const sized = (s: EngineSnapshot): boolean => s.duration > 0 || !Object.values(s.status).some(coming)
/** Espera o motor chegar num estado (já resolvido se ele já está nele). */
export function engineReaches(engine: MixEngine, done: (s: EngineSnapshot) => boolean): Promise<void> {
  if (done(engine.getSnapshot())) return Promise.resolve()
  return new Promise((ok) => { const stop = engine.subscribe(() => { if (done(engine.getSnapshot())) { stop(); ok() } }) })
}

/** O mixer salvo; sem ele, 0 dB no centro. O click e a voz guia novos entram um pouco abaixo. */
const DEFAULT_MIX: MixState = { volume: 1, pan: 0, muted: false, soloed: false }
const GENERATED: Record<GeneratedId, { name: string; volume: number }> = {
  [CLICK_ID]: { name: SEPARATOR_CLICK_NAME, volume: 0.8 },
  [GUIDE_ID]: { name: VOICE_GUIDE_NAME, volume: 0.9 },
}

export interface SeparationTracks {
  engine: MixEngine
  audio: EngineSnapshot
  stems: readonly SessionStem[]
  mix: Readonly<Record<string, MixState>>
  master: number
  peaks: Readonly<Record<string, WavePeaks>>
  setMix(id: string, patch: Partial<MixState>): void
  /** Tira o mudo (ou o solo) de todas. */
  clearMix(what: 'muted' | 'soloed'): void
  setMaster(gain: number): void
  /** Põe (ou troca) o click ou a voz guia, sem parar a música. */
  putGenerated(id: GeneratedId, blob: Blob, fileName: string): void
}

export function useSeparationTracks(source: SeparationSource, i: {
  userId: string | null
  /** Um canal gerado terminou de subir depois que a tela fechou: quem grava a separação põe o endereço novo. */
  onLateUpload(id: string, key: string, url: string): void
}): SeparationTracks {
  const [engine] = useState(() => new MixEngine({ memory: memoryClassNow() }))
  const audio = useSyncExternalStore(engine.subscribe, engine.getSnapshot)
  const [stems, setStems] = useState<SessionStem[]>(() => orderTracks(source.stems.map(toSession)))
  const [mix, setMixes] = useState<Record<string, MixState>>(() => Object.fromEntries(source.stems.map((s) => [s.id, { ...DEFAULT_MIX, ...s.state }])))
  const [master, setMaster] = useState(1)
  const [waves, setWaves] = useState<Record<string, { key: string; peaks: WavePeaks }>>({})

  const live = useRef({ stems, onLateUpload: i.onLateUpload, open: true })
  useEffect(() => { live.current = { ...live.current, stems, onLateUpload: i.onLateUpload } })

  useEffect(() => { engine.setTracks(loadOrder(stems).map((s) => ({ id: s.id, key: s.key, url: s.url, generated: isGenerated(s) }))) }, [engine, stems])
  useEffect(() => { engine.setMix(mix, master) }, [engine, mix, master])
  // Fechou: para o som, solta o áudio e os endereços locais. (O StrictMode fecha e abre uma vez à toa.)
  useEffect(() => {
    live.current.open = true
    return () => {
      live.current.open = false
      engine.release()
      for (const s of live.current.stems) if (s.url.startsWith('blob:')) URL.revokeObjectURL(s.url)
    }
  }, [engine])

  // As ondas, uma faixa por vez, quando o áudio dela chega. A conta cede a vez à tela.
  const job = useMemo(() => {
    const next = loadOrder(stems).find((s) => audio.status[s.id] === 'pronta' && waves[s.id]?.key !== s.key)
    return next ? { id: next.id, key: next.key } : null
  }, [stems, audio.status, waves])
  const jobId = job?.id ?? null
  const jobKey = job?.key ?? null
  const buffer = jobId === null ? null : engine.bufferOf(jobId)
  useEffect(() => {
    // O click trocado nesta volta ainda tinha aqui o áudio de antes: a onda dele espera o novo chegar.
    if (jobId === null || jobKey === null || !buffer || engine.bufferOf(jobId) !== buffer) return
    const ctrl = new AbortController()
    void computeWavePeaks(buffer, { signal: ctrl.signal }).then((peaks) => {
      if (!peaks) return
      setWaves((w) => ({ ...w, [jobId]: { key: jobKey, peaks } }))
      // A miniatura do cartão sai da mesma conta, na primeira vez que a faixa abre.
      setStems((list) => (list.some((s) => s.id === jobId && s.key === jobKey && !s.thumb) ? list.map((s) => (s.id === jobId ? { ...s, thumb: thumbOf(peaks) } : s)) : list))
    })
    return () => ctrl.abort()
  }, [engine, jobId, jobKey, buffer])
  const peaks = useMemo(() => Object.fromEntries(Object.entries(waves).map(([id, w]) => [id, w.peaks])), [waves])

  const setMix = useCallback((id: string, patch: Partial<MixState>) => {
    setMixes((m) => ({ ...m, [id]: { ...(m[id] ?? DEFAULT_MIX), ...patch } }))
  }, [])
  const clearMix = useCallback((what: 'muted' | 'soloed') => {
    setMixes((m) => Object.fromEntries(Object.entries(m).map(([id, s]) => [id, { ...s, [what]: false }])))
  }, [])

  const folder = `${i.userId || 'anon'}/${source.id || 'tmp'}`
  const putGenerated = useCallback((id: GeneratedId, blob: Blob, fileName: string) => {
    // Ficou pronto depois de a tela fechar: não há onde entrar, e nada sobe à toa.
    if (!live.current.open) return
    const { name, volume } = GENERATED[id]
    const url = URL.createObjectURL(blob)
    const old = live.current.stems.find((s) => s.id === id)?.url
    if (old?.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(old), 5000)
    setStems((list) => orderTracks([...list.filter((s) => s.id !== id), { id, name, url, color: trackColor({ id, name }), key: fileName }]))
    setMixes((m) => ({ ...m, [id]: m[id] ?? { ...DEFAULT_MIX, volume } }))
    void uploadToR2('stems', `${folder}/${fileName}`, new File([blob], fileName, { type: 'audio/wav' })).then((up) => {
      if (up.error || !up.url) { console.warn('[Separação] o canal não subiu, fica só nesta sessão:', up.error); return }
      const remote = up.url
      if (!live.current.open) { live.current.onLateUpload(id, fileName, remote); return }
      setStems((list) => list.map((s) => (s.id === id && s.key === fileName ? { ...s, url: remote } : s)))
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    })
  }, [folder])

  return { engine, audio, stems, mix, master, peaks, setMix, clearMix, setMaster, putGenerated }
}
