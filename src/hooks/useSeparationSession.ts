// A separação aberta na tela dela (plano de 2026-12-20): junta as faixas com o motor, o BPM e o click,
// as marcações e a voz guia, baixar e publicar, e a gravação em "Minhas separações". Saiu do
// SeparatorStudio.tsx, que ficou só com o fluxo. Vive enquanto a tela dela está aberta: abrir outra é
// montar de novo. As regras de plano (o que o Livre pode, os Planos, as telas de limite) são da tela.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { memoryClassNow } from '../lib/memoryProfile'
import { createAnalyst } from '../lib/separation/analysis'
import { separationMarkers } from '../lib/separation/stageHandoff'
import type { SavedSeparation } from './useSeparationLibrary'
import { useSeparationClick, type SeparationClick } from './separation/useSeparationClick'
import { useSeparationFiles, type SeparationFiles } from './separation/useSeparationFiles'
import { useSeparationGuide, type SeparationGuide } from './separation/useSeparationGuide'
import { newSeparationId, useSeparationSave, type SaveSeparation, type SeparationData, type SeparationSave } from './separation/useSeparationSave'
import { useSeparationTracks, type SeparationSource, type SeparationTracks } from './separation/useSeparationTracks'

export type { SeparationSource } from './separation/useSeparationTracks'

export interface SeparationMeta { songName: string; artist: string; songKey: string }

export interface SeparationSession {
  meta: SeparationMeta
  setMeta(p: Partial<SeparationMeta>): void
  tracks: SeparationTracks
  click: SeparationClick
  guide: SeparationGuide
  files: SeparationFiles
  save: SeparationSave
  /** A separação como está agora, com o mixer e os canais gerados (os locais também), pra ir pro Multitracks. */
  current(): SavedSeparation
  publish(): Promise<boolean>
}

export function useSeparationSession(source: SeparationSource, i: {
  userId: string | null
  isAdmin: boolean
  /** Mede o BPM sozinho quando a bateria chega (planos com a detecção do BPM, hoje todos). */
  autoDetect: boolean
  saveSeparation: SaveSeparation
}): SeparationSession {
  const [meta, setMetaState] = useState<SeparationMeta>({ songName: source.songName, artist: source.artist || '', songKey: source.songKey || 'C' })
  const setMeta = useCallback((p: Partial<SeparationMeta>) => setMetaState((m) => ({ ...m, ...p })), [])
  const [analyst] = useState(() => createAnalyst({ mono: memoryClassNow() !== null }))
  useEffect(() => () => analyst.dispose(), [analyst])

  const late = useRef<SeparationSave['late']>(() => {})
  const onLateUpload = useCallback((id: string, key: string, url: string) => late.current(id, key, url), [])
  // A id da separação existe mesmo antes de gravar: tudo o que é dela usa a mesma.
  const [sepId] = useState(() => source.id ?? newSeparationId())
  const tracks = useSeparationTracks(source, { userId: i.userId, onLateUpload, sepId })
  const click = useSeparationClick({ sepId, initialBpm: source.bpm, tracks, analyst, autoDetect: i.autoDetect })
  const guide = useSeparationGuide({ initial: source.voiceCues ?? [], bpm: click.bpm, grid: click.grid, tracks, analyst })
  const files = useSeparationFiles({ userId: i.userId, isAdmin: i.isAdmin, songName: meta.songName })

  const { stems, mix } = tracks
  const { cues } = guide
  const { bpm } = click
  const data = useMemo<SeparationData>(() => ({ ...meta, bpm, stems, mix, cues: cues as SeparationData['cues'] }), [meta, bpm, stems, mix, cues])
  const save = useSeparationSave(source, data, i.saveSeparation, sepId)
  useEffect(() => { late.current = save.late })

  const { createdAt } = source
  const { id, now } = save
  const current = useCallback((): SavedSeparation => ({
    id, createdAt, ...meta, bpm, voiceCues: [...cues],
    stems: stems.map((s) => ({ id: s.id, name: s.name, url: s.url, color: s.color, state: mix[s.id] })),
  }), [id, createdAt, meta, bpm, cues, stems, mix])

  const { publish: send } = files
  const { render, hasGuide } = guide
  const publish = useCallback(async () => {
    // A voz guia vai junto mesmo sem o canal: ela é misturada na hora.
    // As seções vão como no LEVAR PRO MULTITRACKS: quem baixa da Biblioteca recebe elas no palco.
    const ok = await send({ ...meta, bpm, stems, voiceGuide: cues.length > 0 && !hasGuide ? render : null, markers: separationMarkers(cues) })
    if (ok) await now()
    return ok
  }, [send, meta, bpm, stems, cues, hasGuide, render, now])

  return { meta, setMeta, tracks, click, guide, files, save, current, publish }
}
