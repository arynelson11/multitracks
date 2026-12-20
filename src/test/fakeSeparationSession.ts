// Uma separação aberta de mentira, pros testes dos painéis e da janela de levar pro Multitracks: as
// seis faixas de exemplo e todas as ações espiadas. Cada teste troca só o que interessa.
import { vi } from 'vitest'
import type { SeparationClick } from '../hooks/separation/useSeparationClick'
import type { SeparationFiles } from '../hooks/separation/useSeparationFiles'
import type { SeparationGuide } from '../hooks/separation/useSeparationGuide'
import type { SeparationSave } from '../hooks/separation/useSeparationSave'
import type { SeparationTracks, SessionStem } from '../hooks/separation/useSeparationTracks'
import type { SeparationMeta, SeparationSession } from '../hooks/useSeparationSession'
import { CLICK_ID, GUIDE_ID, trackColor } from '../lib/separation/tracks'

const track = (id: string, name: string, key = `https://exemplo.test/${id}.mp3`, url = key): SessionStem => ({ id, name, url, key, color: trackColor({ id, name }) })
export const SIX: readonly SessionStem[] = [
  track('drums', 'Bateria'), track('bass', 'Baixo'), track('guitar', 'Guitarra'), track('piano', 'Piano'), track('vocals', 'Voz'), track('other', 'Outros'),
]
export const clickTrack = (key = 'click_1.wav', url = `https://exemplo.test/${key}`): SessionStem => track(CLICK_ID, 'Metrônomo', key, url)
export const guideTrack = (key = 'voz_guia_1.wav', url = `https://exemplo.test/${key}`): SessionStem => track(GUIDE_ID, 'Voz Guia', key, url)

export interface FakeSessionPatch {
  meta?: Partial<SeparationMeta>
  stems?: readonly SessionStem[]
  click?: Partial<SeparationClick>
  guide?: Partial<SeparationGuide>
  files?: Partial<SeparationFiles>
  save?: Partial<SeparationSave>
  engine?: Partial<SeparationTracks['engine']>
}

export function fakeSession(p: FakeSessionPatch = {}): SeparationSession {
  const stems = p.stems ?? SIX
  const meta: SeparationMeta = { songName: 'Porta Aberta', artist: 'Banda da casa', songKey: 'D', ...p.meta }
  const click: SeparationClick = {
    bpm: '68', bpmKnown: true, meter: '4/4', accent: true, shift: 0, offsetMs: 0, sel: { type: 'Classic', subdivision: 'quarter' },
    grid: { bpm: 68, beatsPerBar: 4, firstBar: 0 }, hasClick: stems.some((s) => s.id === CLICK_ID), info: '', busy: null, message: null,
    setBpm: vi.fn(), step: vi.fn(), tap: vi.fn(), scale: vi.fn(), setMeter: vi.fn(), setAccent: vi.fn(), moveOne: vi.fn(), nudge: vi.fn(),
    setSel: vi.fn(), detect: vi.fn(async () => {}), generate: vi.fn(async () => true), ...p.click,
  }
  const guide: SeparationGuide = {
    cues: [], pending: false, hasGuide: stems.some((s) => s.id === GUIDE_ID), busy: null, message: null,
    add: vi.fn(), remove: vi.fn(), setTime: vi.fn(), move: vi.fn(), clear: vi.fn(),
    detect: vi.fn(async () => {}), commit: vi.fn(async () => {}), render: vi.fn(async () => null), ...p.guide,
  }
  const files: SeparationFiles = {
    format: 'wav', setFormat: vi.fn(), downloadingId: null, downloadError: null, download: vi.fn(async () => {}),
    cloud: { cover: null, publishGlobal: false, saving: false, progress: 0, status: '', message: null },
    setCloud: vi.fn(), publish: vi.fn(async () => true), resetCloud: vi.fn(), ...p.files,
  }
  const save: SeparationSave = { id: 'sep_1', state: 'salvo', saved: true, now: vi.fn(async () => true), late: vi.fn(), ...p.save }
  const engine = { seek: vi.fn(), unload: vi.fn(), reload: vi.fn(), ...p.engine } as unknown as SeparationTracks['engine']
  const tracks: SeparationTracks = {
    engine, stems, master: 1, peaks: {},
    audio: { playing: false, waiting: false, duration: 180, progress: 1, status: Object.fromEntries(stems.map((s) => [s.id, 'pronta' as const])) },
    mix: Object.fromEntries(stems.map((s) => [s.id, { volume: 1, pan: 0, muted: false, soloed: false }])),
    setMix: vi.fn(), clearMix: vi.fn(), setMaster: vi.fn(), putGenerated: vi.fn(),
  }
  return {
    meta, setMeta: vi.fn(), tracks, click, guide, files, save, publish: vi.fn(async () => true),
    current: () => ({ id: save.id, createdAt: 1, ...meta, bpm: click.bpm, voiceCues: [...guide.cues], stems: stems.map((s) => ({ id: s.id, name: s.name, url: s.url, color: s.color })) }),
  }
}
