// @vitest-environment jsdom
// As marcações e o canal de voz guia da separação aberta (plano de 2026-12-20): marcar cola no tempo da
// agulha, o tempo digitado vale como foi escrito, detectar escuta a voz, e o aviso de pendente só
// aparece quando algo mudou depois de gerar. As faixas e o motor são os de verdade.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { VOICE_COPY } from '../../components/separation/toolsCopy'
import type { TimelineGrid } from '../../lib/separation/timeline'
import { GUIDE_ID } from '../../lib/separation/tracks'
import { guideUrl, MissingVoice, type DecodeGuide, type VoiceCue } from '../../lib/separation/voiceGuide'
import { audioFile, cue, FakeAnalyst, FakeCloud, FakeDevice, gate, separation, stemUrl } from './separationTestKit'
import { useSeparationGuide, type SeparationGuide } from './useSeparationGuide'
import { useSeparationTracks, type SeparationSource } from './useSeparationTracks'

const r2 = vi.hoisted(() => ({ uploadToR2: vi.fn() }))
const voice = vi.hoisted(() => ({ renderVoiceGuideWav: vi.fn() }))
vi.mock('../../lib/r2', () => r2)
vi.mock('../../lib/separation/voiceGuide', async (orig) => ({ ...(await orig<typeof import('../../lib/separation/voiceGuide')>()), ...voice }))

let device: FakeDevice
let cloud: FakeCloud
let analyst: FakeAnalyst
beforeEach(() => {
  vi.useFakeTimers()
  device = new FakeDevice()
  cloud = new FakeCloud()
  analyst = new FakeAnalyst()
  r2.uploadToR2.mockImplementation(cloud.upload)
  voice.renderVoiceGuideWav.mockReset()
  voice.renderVoiceGuideWav.mockImplementation(async () => audioFile())
  vi.stubGlobal('AudioContext', device.Context)
  vi.stubGlobal('OfflineAudioContext', device.Context)
  vi.stubGlobal('fetch', device.fetch)
  URL.createObjectURL = device.createObjectURL
  URL.revokeObjectURL = device.revokeObjectURL
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => { cleanup(); cloud.close(); await vi.advanceTimersByTimeAsync(0); vi.useRealTimers(); vi.unstubAllGlobals() })

const settle = (ms = 50) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
/** Um tempo a cada meio segundo, o primeiro em 0,25 s. */
const GRID: TimelineGrid = { bpm: 120, beatsPerBar: 4, firstBar: 0.25 }
const CHORUS = { label: 'Refrão', file: 'Song Sections/Refrao.wav' }
const BRIDGE = { label: 'Ponte', file: 'Song Sections/Ponte.wav' }
const marked = (cues: VoiceCue[], ids = ['vocals', 'drums', 'bass']) => separation(ids, { voiceCues: cues })

function open(source: SeparationSource = separation(), grid: TimelineGrid | null = GRID) {
  const hook = renderHook(() => {
    const tracks = useSeparationTracks(source, { userId: 'u1', onLateUpload: () => {} })
    return { tracks, guide: useSeparationGuide({ initial: source.voiceCues, bpm: source.bpm, grid, tracks, analyst }) }
  })
  const guide = () => hook.result.current.guide
  return {
    guide, tracks: () => hook.result.current.tracks,
    touch: (f: (g: SeparationGuide) => void) => act(() => { f(guide()) }),
    /** Leva a agulha. */
    seek: (t: number) => act(() => { hook.result.current.tracks.engine.seek(t) }),
    list: () => guide().cues.map((c) => [c.label, c.time]),
    commit: () => act(() => guide().commit()),
  }
}
async function loaded(source?: SeparationSource, grid?: TimelineGrid | null) {
  const s = open(source, grid)
  await settle()
  return s
}

describe('marcar', () => {
  it('cola no tempo mais perto da agulha, parada ou tocando, e a lista fica na ordem da música', async () => {
    const s = await loaded()
    await s.seek(5.1)
    s.touch((g) => g.add(CHORUS))
    await act(async () => { s.tracks().engine.seek(2); await s.tracks().engine.play() })
    device.contexts[0].currentTime = 1.4
    s.touch((g) => g.add(BRIDGE))
    expect(s.list()).toEqual([['Ponte', 3.25], ['Refrão', 5.25]])
    expect(s.guide().cues[1].file).toBe(CHORUS.file)
  })

  it('sem a grade, fica exatamente onde a agulha está', async () => {
    const s = await loaded(undefined, null)
    await s.seek(5.1)
    s.touch((g) => g.add(CHORUS))
    expect(s.list()).toEqual([['Refrão', 5.1]])
  })

  it('duas marcações no mesmo instante são duas: tirar uma deixa a outra', async () => {
    const s = await loaded()
    s.touch((g) => { g.add(CHORUS); g.add(BRIDGE) })
    expect(new Set(s.guide().cues.map((c) => c.id)).size).toBe(2)
    s.touch((g) => g.remove(g.cues.find((c) => c.label === 'Ponte')!.id))
    expect(s.list()).toEqual([['Refrão', 0.25]])
  })

  it('arrastar muda o tempo e a ordem; limpar tira todas', async () => {
    const s = await loaded(marked([cue('b', 8, 'Refrão'), cue('a', 2, 'Verso')]))
    expect(s.list()).toEqual([['Verso', 2], ['Refrão', 8]])
    s.touch((g) => g.move('a', 12.25))
    expect(s.list()).toEqual([['Refrão', 8], ['Verso', 12.25]])
    s.touch((g) => g.clear())
    expect(s.list()).toEqual([])
  })
})

describe('o tempo digitado', () => {
  it.each([['0:12', 12], ['0:12,5', 12.5], ['0:12.5', 12.5], ['0:07', 7], ['9:00', 19.5]])('%s', async (raw, time) => {
    const s = await loaded(marked([cue('a', 2.25)]))
    s.touch((g) => g.setTime('a', raw))
    expect(s.list()).toEqual([['Verso', time]])
  })

  it('antes de a música carregar, vale o que foi digitado (a marcação não cai no começo)', async () => {
    const drums = gate()
    device.held.set(stemUrl('drums'), drums)
    const s = await loaded(marked([cue('a', 2.25)]))
    s.touch((g) => g.setTime('a', '0:12'))
    expect(s.list()).toEqual([['Verso', 12]])
  })

  it.each(['0:12', '0:12,2', ' 0:12 '])('sair do campo sem mexer (%s) deixa a marcação onde ela está, no tempo da música', async (shown) => {
    const s = await loaded(marked([cue('a', 12.25)], ['vocals', 'drums', 'voiceguide']))
    s.touch((g) => g.setTime('a', shown))
    expect(s.list()).toEqual([['Verso', 12.25]])
    expect(s.guide().pending).toBe(false)
    s.touch((g) => g.setTime('a', '0:12,0'))
    expect(s.list()).toEqual([['Verso', 12]])
  })
})

describe('detectar', () => {
  it('escuta a voz no BPM da tela e troca as marcações pelas achadas, em ordem: a seção cola no "1" (no palco o pulo entra nela no compasso), a contagem no tempo', async () => {
    device.seconds.set(stemUrl('vocals'), 17)
    const s = await loaded(marked([cue('velha', 1)]))
    act(() => { void s.guide().detect() })
    expect(s.guide().busy).toBe('detect')
    expect(analyst.searches).toMatchObject([{ seconds: 17, bpm: '98' }])
    analyst.searches[0].ok([cue('n2', 9.4, 'Refrão'), cue('n3', 7.1, '1'), cue('n1', 0, 'Intro')])
    await settle()
    expect(s.list()).toEqual([['Intro', 0], ['1', 7.25], ['Refrão', 10.25]])
    expect(s.guide()).toMatchObject({ busy: null, message: null, pending: true })
  })

  it('as dinâmicas marcadas à mão ficam: detectar troca só as seções e a contagem', async () => {
    const soft = { id: 'd', time: 5.25, label: 'Suave', file: 'Dynamic Cues/Suave.wav' }
    const s = await loaded(marked([cue('velha', 1), soft, cue('conta', 2, '1')]))
    act(() => { void s.guide().detect() })
    analyst.searches[0].ok([cue('n1', 0, 'Intro'), cue('n2', 8.3, 'Refrão')])
    await settle()
    expect(s.list()).toEqual([['Intro', 0], ['Suave', 5.25], ['Refrão', 8.25]])
  })

  it('a faixa que ainda não chegou e a conta que quebra dizem o motivo, e as marcações ficam', async () => {
    const vocals = gate()
    device.held.set(stemUrl('vocals'), vocals)
    const s = await loaded(marked([cue('a', 2.25)]))
    await act(() => s.guide().detect())
    expect(s.guide()).toMatchObject({ busy: null, message: VOICE_COPY.detectError(VOICE_COPY.waitTracks) })
    vocals.open()
    await settle()
    act(() => { void s.guide().detect() })
    expect(s.guide().message).toBeNull()
    analyst.searches[0].no()
    await settle()
    expect(s.guide()).toMatchObject({ busy: null, message: VOICE_COPY.detectError('a conta parou no meio') })
    expect(s.list()).toEqual([['Verso', 2.25]])
  })
})

describe('o canal', () => {
  it('gera com as marcações de agora, do tamanho da música, e entra nas faixas pelo endereço local', async () => {
    const s = await loaded(marked([cue('a', 2.25)]))
    expect(s.guide()).toMatchObject({ hasGuide: false, pending: true })
    await s.seek(5.1)
    s.touch((g) => g.add(CHORUS))
    act(() => { void s.guide().commit() })
    expect(s.guide().busy).toBe('render')
    await settle()
    expect(voice.renderVoiceGuideWav).toHaveBeenCalledWith([expect.objectContaining({ label: 'Verso', time: 2.25 }), expect.objectContaining({ label: 'Refrão', time: 5.25 })], 20, expect.any(Function))
    expect(s.tracks().stems.find((x) => x.id === GUIDE_ID)).toMatchObject({ name: 'Voz Guia', url: expect.stringMatching(/^blob:/) })
    expect(s.guide()).toMatchObject({ hasGuide: true, pending: false, busy: null, message: null })
  })

  it('com a música ainda descendo, espera a primeira faixa dizer o tamanho dela: nenhuma marcação do fim fica de fora', async () => {
    const drums = gate()
    device.held.set(stemUrl('drums'), drums)
    device.held.set(stemUrl('vocals'), gate())
    device.seconds.set(stemUrl('drums'), 400)
    const s = await loaded(marked([cue('a', 390)]))
    act(() => { void s.guide().commit() })
    await settle(5000)
    expect(voice.renderVoiceGuideWav).not.toHaveBeenCalled()
    expect(s.guide().busy).toBe('render')
    drums.open()
    await settle()
    expect(voice.renderVoiceGuideWav.mock.calls[0][1]).toBe(400)
    expect(s.guide()).toMatchObject({ hasGuide: true, pending: false, busy: null })
  })

  it('sem nenhuma faixa carregando (todas falharam), gera mesmo assim', async () => {
    for (const id of ['vocals', 'drums', 'bass']) device.broken.add(stemUrl(id))
    const s = await loaded(marked([cue('a', 2.25)]))
    await s.commit()
    expect(voice.renderVoiceGuideWav.mock.calls[0][1]).toBe(300)
    expect(s.guide().hasGuide).toBe(true)
  })

  it('sem marcação, pede pra marcar primeiro e não gera nada', async () => {
    const s = await loaded()
    await s.commit()
    expect(s.guide()).toMatchObject({ message: VOICE_COPY.needCues, busy: null, hasGuide: false })
    expect(voice.renderVoiceGuideWav).not.toHaveBeenCalled()
    s.touch((g) => g.add(CHORUS))
    await s.commit()
    expect(s.guide().message).toBeNull()
  })

  it.each([['a mistura sai vazia', async () => null], ['a mistura quebra', async () => { throw new Error('x') }]])('%s: a frase aparece e continua pendente', async (_, bad) => {
    voice.renderVoiceGuideWav.mockImplementationOnce(bad)
    const s = await loaded(marked([cue('a', 2.25)]))
    await s.commit()
    expect(s.guide()).toMatchObject({ message: VOICE_COPY.renderError, busy: null, pending: true, hasGuide: false })
  })

  it('uma fala que não carregou: a tela diz qual é, o canal de antes continua e fica pendente', async () => {
    const s = await loaded(marked([cue('a', 2.25)], ['voiceguide', 'vocals', 'drums', 'bass']))
    const before = s.tracks().stems.find((x) => x.id === GUIDE_ID)!.key
    s.touch((g) => g.add(CHORUS))
    voice.renderVoiceGuideWav.mockRejectedValueOnce(new MissingVoice('Refrão'))
    await s.commit()
    expect(s.guide()).toMatchObject({ message: 'A fala "Refrão" não carregou. Confira a internet e tente de novo.', busy: null, pending: true })
    expect(s.tracks().stems.find((x) => x.id === GUIDE_ID)!.key).toBe(before)
    expect(cloud.uploads).toHaveLength(0)
  })

  it('cada fala é baixada uma vez só; a que não vem é pedida de novo na próxima', async () => {
    const s = await loaded(marked([cue('a', 2.25)]))
    await s.commit()
    const decode = voice.renderVoiceGuideWav.mock.calls[0][2] as DecodeGuide
    const url = guideUrl('Song Sections/Verso.wav')
    const first = await decode(url)
    expect(first!.length).toBeGreaterThan(0)
    expect(await decode(url)).toBe(first)
    expect(device.timesFetched(url)).toBe(1)
    device.offline = true
    expect(await decode(guideUrl('Song Sections/Outra.wav'))).toBeNull()
    device.offline = false
    expect(await decode(guideUrl('Song Sections/Outra.wav'))).not.toBeNull()
  })
})

describe('o aviso de pendente', () => {
  const withGuide = ['vocals', 'drums', 'voiceguide']
  it('aberta já com o canal, não há nada pendente; sem marcação também não', async () => {
    expect((await loaded(marked([cue('a', 2.25)], withGuide))).guide().pending).toBe(false)
    expect((await loaded()).guide().pending).toBe(false)
  })

  it.each<[string, (g: SeparationGuide) => void]>([
    ['marcar', (g) => g.add(CHORUS)], ['tirar', (g) => g.remove('b')], ['arrastar', (g) => g.move('a', 4.25)], ['digitar o tempo', (g) => g.setTime('a', '0:09')],
  ])('%s depois de gerar deixa pendente, e atualizar o canal limpa', async (_, change) => {
    const s = await loaded(marked([cue('a', 2.25), cue('b', 6.25)], withGuide))
    s.touch(change)
    expect(s.guide().pending).toBe(true)
    await s.commit()
    expect(s.guide().pending).toBe(false)
  })

  it('levar a marcação pro mesmo lugar não é mudança', async () => {
    const s = await loaded(marked([cue('a', 2.25)], withGuide))
    const before = s.guide().cues
    s.touch((g) => g.move('a', 2.25))
    s.touch((g) => g.remove('não existe'))
    expect(s.guide().pending).toBe(false)
    // A mesma lista: também não há o que gravar.
    expect(s.guide().cues).toBe(before)
  })

  it('trocar uma fala por outra no mesmo lugar é mudança', async () => {
    const s = await loaded(marked([cue('a', 0.25)], withGuide))
    s.touch((g) => g.clear())
    s.touch((g) => g.add(CHORUS))
    expect(s.list()).toEqual([['Refrão', 0.25]])
    expect(s.guide().pending).toBe(true)
  })

  it('desfazer a mudança não deixa nada pendente: o canal já está igual às marcações', async () => {
    const s = await loaded(marked([cue('a', 2.25), cue('b', 6.25)], withGuide))
    s.touch((g) => g.add(CHORUS))
    expect(s.guide().pending).toBe(true)
    s.touch((g) => g.remove(g.cues.find((c) => c.label === 'Refrão')!.id))
    expect(s.guide().pending).toBe(false)
    s.touch((g) => g.move('a', 9))
    expect(s.guide().pending).toBe(true)
    s.touch((g) => g.move('a', 2.25))
    expect(s.guide().pending).toBe(false)
  })

  it('o que foi marcado enquanto o canal era gerado continua pendente', async () => {
    let done!: (b: Blob) => void
    voice.renderVoiceGuideWav.mockImplementationOnce(() => new Promise<Blob>((r) => { done = r }))
    const s = await loaded(marked([cue('a', 2.25)]))
    act(() => { void s.guide().commit() })
    await settle()
    s.touch((g) => g.add(CHORUS))
    done(audioFile())
    await settle()
    expect(s.guide()).toMatchObject({ hasGuide: true, pending: true })
  })
})
