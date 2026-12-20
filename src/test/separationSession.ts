// Uma separação aberta de mentira pros testes das telas: os dados certos e funções espiãs, sem áudio.
import { vi } from 'vitest'
import type { SeparationSession } from '../hooks/useSeparationSession'
import type { SessionStem } from '../hooks/separation/useSeparationTracks'
import type { EngineSnapshot, MixEngine, MixState } from '../lib/separation/mixEngine'
import type { VoiceCue } from '../lib/separation/voiceGuide'

export interface FakeSessionInput {
  stems?: Array<{ id: string; name: string }>
  mix?: Record<string, Partial<MixState>>
  audio?: Partial<EngineSnapshot>
  cues?: VoiceCue[]
  click?: Partial<SeparationSession['click']>
  guide?: Partial<SeparationSession['guide']>
  files?: Partial<SeparationSession['files']>
  save?: Partial<SeparationSession['save']>
  meta?: Partial<SeparationSession['meta']>
}

export const FAKE_STEMS = [{ id: 'drums', name: 'Bateria' }, { id: 'bass', name: 'Baixo' }, { id: 'vocals', name: 'Voz' }]
export const cue = (time: number, label: string): VoiceCue => ({ id: `c${time}`, time, label, file: `Song Sections/${label}.mp3` })

export type FakeSession = SeparationSession & { at: { t: number } }

export function fakeSession(i: FakeSessionInput = {}): FakeSession {
  const stems: SessionStem[] = (i.stems ?? FAKE_STEMS).map((s) => ({ ...s, url: `https://r2/${s.id}.wav`, color: '#fff', key: s.id }))
  const audio: EngineSnapshot = { playing: false, waiting: false, duration: 60, status: Object.fromEntries(stems.map((s) => [s.id, 'pronta' as const])), progress: 1, ...i.audio }
  const at = { t: 0 }
  const engine = {
    playing: audio.playing, now: () => at.t, checkEnd: vi.fn(), play: vi.fn(async () => {}), pause: vi.fn(), seek: vi.fn((t: number) => { at.t = t }),
    setCycle: vi.fn(), retry: vi.fn(), level: () => 0, masterLevel: () => 0,
  } as unknown as MixEngine
  const mix = Object.fromEntries(stems.map((s) => [s.id, { volume: 1, pan: 0, muted: false, soloed: false, ...i.mix?.[s.id] }]))
  const none = () => vi.fn()
  return {
    at,
    meta: { songName: 'Canção de Teste', artist: 'Banda', songKey: 'E', ...i.meta },
    setMeta: none(),
    tracks: { engine, audio, stems, mix, master: 1, peaks: {}, setMix: none(), clearMix: none(), setMaster: none(), putGenerated: none() },
    click: {
      bpm: '60', bpmKnown: true, meter: '4/4', accent: true, shift: 0, offsetMs: 0, sel: { type: 'Classic', subdivision: 'quarter' }, grid: { bpm: 60, beatsPerBar: 4, firstBar: 0 },
      hasClick: false, info: '', busy: null, message: null, setBpm: none(), step: none(), tap: none(), scale: none(), setMeter: none(), setAccent: none(), moveOne: none(), nudge: none(), setSel: none(),
      detect: vi.fn(async () => {}), generate: vi.fn(async () => true), ...i.click,
    },
    guide: {
      cues: i.cues ?? [], pending: false, hasGuide: false, busy: null, message: null, add: none(), remove: none(), setTime: none(), move: none(), clear: none(),
      detect: vi.fn(async () => {}), commit: vi.fn(async () => {}), render: vi.fn(async () => null), ...i.guide,
    },
    files: {
      format: 'wav', setFormat: none(), downloadingId: null, downloadError: null, download: vi.fn(async () => {}), publish: vi.fn(async () => true), setCloud: none(), resetCloud: none(),
      cloud: { cover: null, publishGlobal: false, saving: false, progress: 0, status: '', message: null }, ...i.files,
    },
    save: { id: 'sep_1', state: 'salvo', saved: true, now: vi.fn(async () => true), late: none(), ...i.save },
    current: vi.fn(),
    publish: vi.fn(async () => true),
  }
}
