// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SendOptions, SendResult, StageUpdate } from '../components/separation/studio/contracts'
import { writeSepPrefs } from '../lib/separation/sepPrefs'
import { SEND_ERROR_TEXT, sectionsKey, separationMarkers } from '../lib/separation/stageHandoff'
import type { Marker } from '../types'
import type { SavedSeparation } from './useSeparationLibrary'
import type { StageLinkInput } from './useStageLink'

// O aparelho de mentira das trocas que esperam (idb-keyval).
const idb = vi.hoisted(() => ({ db: new Map<string, unknown>(), full: false }))
vi.mock('idb-keyval', () => ({
  get: async (k: string) => idb.db.get(k),
  update: async (k: string, f: (v: unknown) => unknown) => {
    if (idb.full) throw new DOMException('cheio', 'QuotaExceededError')
    idb.db.set(k, f(idb.db.get(k)))
  },
}))

import { useStageLink } from './useStageLink'

type Song = StageLinkInput['playlist'][number]
const song = (id: string, sepId?: string, over: Partial<Song> = {}) => ({ id, name: id, channels: [], ...(sepId ? { separation: { id: sepId, createdAt: 1 } } : {}), ...over }) as unknown as Song

const sep = (over: Partial<SavedSeparation> = {}): SavedSeparation => ({
  id: 'sep_1', songName: 'Águas', artist: 'Banda da casa', bpm: '72', songKey: 'G', voiceCues: [], createdAt: 1_700_000_000_000,
  stems: [
    { id: 'metronome', name: 'Metrônomo', url: 'blob:click', color: '#e2e8f0', state: { muted: false, soloed: false, volume: 0.8, pan: 0 } },
    { id: 'vocals', name: 'Voz', url: 'https://r2/v.wav', color: '#06b6d4', state: { muted: true, soloed: false, volume: 1, pan: 0.2 } },
    { id: 'drums', name: 'Bateria', url: 'https://r2/d.wav', color: '#f59e0b' },
  ],
  ...over,
})

const CUES: SavedSeparation['voiceCues'] = [
  { id: 'c4', time: 8, label: '1', file: 'Song Sections/Portugese - 1.wav' },
  { id: 'c3', time: 12, label: 'Pré-Refrão 2', file: 'Song Sections/Portugese - Pre Chorus 2.wav' },
  { id: 'c1', time: 0, label: 'Intro', file: 'Song Sections/Portugese - Intro.wav' },
  { id: 'c2', time: 4, label: 'Suave', file: 'Dynamic Cues/Portugese - Softly.wav' },
]

/** O palco de mentira: o que o App passa pra ligação, com o aparelho e o que foi chamado, na ordem. */
function palco(over: Partial<StageLinkInput> = {}) {
  const disk = new Map<string, string>()
  const log: string[] = []
  /** As seções de cada música depois de mexidas, como o motor deixaria. */
  const sections = new Map<string, Marker[]>()
  let n = 0
  const base: StageLinkInput = {
    userId: 'u1', separatorOpen: true,
    isReady: true, isRestoring: false, isPlaying: false, isCountingIn: false, isOnAir: () => false, playlist: [song('a')], activeSongIndex: 0,
    putStagedStem: vi.fn(async (file: File) => { const id = `f${++n}`; disk.set(id, file.name); log.push(`grava ${file.name}`); return id }),
    discardStagedStems: vi.fn(async (ids: readonly string[]) => { for (const id of ids) disk.delete(id) }),
    loadFiles: vi.fn<StageLinkInput['loadFiles']>(async () => { log.push('palco abre'); return true }),
    savedSeparationIds: vi.fn(async () => [] as string[]),
    replaceAppChannel: vi.fn<StageLinkInput['replaceAppChannel']>(async () => ({ id: 'novo' }) as never),
    setSongMarkers: vi.fn<StageLinkInput['setSongMarkers']>((id, next) => {
      const now = sections.get(id) ?? props.playlist.find((s) => s.id === id)?.markers ?? []
      sections.set(id, typeof next === 'function' ? next(now) : next)
    }),
    jumpToSong: vi.fn(), startBehind: vi.fn(async () => { log.push('liga o motor') }), showStage: vi.fn(),
  }
  let props = { ...base, ...over }
  const view = renderHook((p: StageLinkInput) => useStageLink(p), { initialProps: props })
  const set = (patch: Partial<StageLinkInput>) => { props = { ...props, ...patch }; view.rerender(props) }
  return { view, set, disk, log, sections, get props() { return props }, link: () => view.result.current }
}

const ctl = () => {
  const ctrl = new AbortController()
  const progress: string[] = []
  const o: SendOptions = { signal: ctrl.signal, onProgress: (d, t) => { progress.push(`${d}/${t}`) }, onLoading: vi.fn() }
  return { ctrl, progress, o }
}
const audio = (body = 'a') => ({ ok: true, status: 200, blob: async () => new Blob([body], { type: 'audio/wav' }) })
const turn = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })

let fetchMock: ReturnType<typeof vi.fn>
beforeEach(() => {
  idb.db.clear(); idb.full = false
  fetchMock = vi.fn(async (url: string) => audio(url))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('a separação já está no repertório?', () => {
  it('com o motor de pé, vale o repertório aberto; a ligação só muda de identidade quando a resposta muda', () => {
    const p = palco({ playlist: [song('a'), song('b', 'sep_1')] })
    const first = p.link()
    expect(first.has('sep_1')).toBe(true)
    expect(first.has('sep_2')).toBe(false)
    // O repertório é um objeto novo a cada volume mexido e o tempo anda tocando: a tela não refaz por isso.
    p.set({ playlist: [song('a'), song('b', 'sep_1')], isPlaying: true })
    expect(p.link()).toBe(first)
    p.set({ playlist: [song('a')] })
    expect(p.link()).not.toBe(first)
    expect(p.link().has('sep_1')).toBe(false)
  })

  it('com o motor desligado (aberta pela tela inicial), vale o repertório salvo no aparelho', async () => {
    const p = palco({ isReady: false, playlist: [], savedSeparationIds: vi.fn(async () => ['sep_1']) })
    await turn()
    expect(p.link().has('sep_1')).toBe(true)
    expect(p.link().has('sep_2')).toBe(false)
    // Ligou e restaurou: a música que o repertório não trouxe deixa de contar.
    p.set({ isReady: true, isRestoring: true })
    expect(p.link().has('sep_1')).toBe(true)
    p.set({ isRestoring: false, playlist: [song('a')] })
    expect(p.link().has('sep_1')).toBe(false)
  })

  it('fora da Separação nada é lido do aparelho; a leitura que falha fica no console', async () => {
    const fechada = palco({ isReady: false, separatorOpen: false })
    await turn()
    expect(fechada.props.savedSeparationIds).not.toHaveBeenCalled()
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const p = palco({ isReady: false, savedSeparationIds: vi.fn(async () => { throw new Error('disco') }) })
    await turn()
    expect(p.link().has('sep_1')).toBe(false)
    expect(err).toHaveBeenCalled()
  })
})

describe('levar pro Multitracks', () => {
  it('baixa uma por vez, avisa antes de o palco abrir e põe no repertório, sem fechar nem trocar a música', async () => {
    const p = palco({ isPlaying: true })
    const { o, progress } = ctl()
    let r!: SendResult
    vi.mocked(o.onLoading).mockImplementation(() => { p.log.push('solta o áudio daqui') })
    await act(async () => { r = await p.link().send(sep(), o) })
    expect(r).toEqual({ ok: true })
    expect(progress).toEqual(['0/3', '1/3', '2/3', '3/3'])
    expect(p.log).toEqual(['grava Metrônomo.wav', 'grava Voz.wav', 'grava Bateria.wav', 'solta o áudio daqui', 'palco abre'])
    expect(p.props.loadFiles).toHaveBeenCalledWith([], 'Banda da casa - Águas', undefined, undefined, 'G', 72, expect.objectContaining({
      artist: 'Banda da casa', separation: { id: 'sep_1', createdAt: 1_700_000_000_000 }, signal: o.signal,
      storedStems: [{ id: 'f1', name: 'Metrônomo.wav' }, { id: 'f2', name: 'Voz.wav' }, { id: 'f3', name: 'Bateria.wav' }],
      // O volume, o pan e o mudo como estão na Separação.
      channelStates: [{ volume: 0.8, muted: false, soloed: false, pan: 0 }, { volume: 1, muted: true, soloed: false, pan: 0.2 }, undefined],
    }))
    // As faixas ficam: são da música.
    expect(p.props.discardStagedStems).not.toHaveBeenCalled()
    expect(p.disk.size).toBe(3)
    expect(p.props.startBehind).not.toHaveBeenCalled()
    expect(p.props.showStage).not.toHaveBeenCalled()
    expect(p.props.jumpToSong).not.toHaveBeenCalled()
    p.set({ playlist: [song('a'), song('b', 'sep_1')], isPlaying: false })
    expect(p.props.jumpToSong).not.toHaveBeenCalled()
  })

  it('as seções marcadas viram as seções da música no palco; a contagem e as dinâmicas não, e sem nenhuma ela vai sem', async () => {
    const levadas = async (over: Partial<SavedSeparation>) => {
      const p = palco()
      await act(async () => { await p.link().send(sep(over), ctl().o) })
      return vi.mocked(p.props.loadFiles).mock.calls[0][3]
    }
    expect(await levadas({ voiceCues: CUES })).toEqual([
      { id: 'c1', time: 0, label: 'Intro', color: '#3b82f6' },
      { id: 'c3', time: 12, label: 'Pré-Refrão 2', color: '#f59e0b' },
    ])
    expect(await levadas({ voiceCues: [CUES[0], CUES[3]] })).toBeUndefined()
  })

  it('o BPM 120 só vai quando foi escolhido na tela da Separação (sem isso, 120 quer dizer sem valor)', async () => {
    const bpmDe = async () => {
      const p = palco()
      await act(async () => { await p.link().send(sep({ bpm: '120' }), ctl().o) })
      return vi.mocked(p.props.loadFiles).mock.calls[0][5]
    }
    localStorage.clear()
    expect(await bpmDe()).toBeUndefined()
    writeSepPrefs('sep_1', { bpmChosen: true })
    expect(await bpmDe()).toBe(120)
    localStorage.clear()
  })

  it('com o motor desligado: solta o áudio daqui, liga por trás, espera o repertório voltar e só então abre', async () => {
    const p = palco({ isReady: false, playlist: [] })
    const { o } = ctl()
    vi.mocked(o.onLoading).mockImplementation(() => { p.log.push('solta o áudio daqui') })
    let r: SendResult | null = null
    void p.link().send(sep(), o).then((v) => { r = v })
    await turn(5)
    expect(p.log.slice(-2)).toEqual(['solta o áudio daqui', 'liga o motor'])
    p.set({ isReady: true, isRestoring: true })
    await turn(5)
    expect(p.props.loadFiles).not.toHaveBeenCalled()
    p.set({ isRestoring: false, playlist: [song('a')] })
    await turn(5)
    expect(p.props.loadFiles).toHaveBeenCalledTimes(1)
    expect(r).toEqual({ ok: true })
    expect(p.props.showStage).not.toHaveBeenCalled()
  })

  it('já no repertório: não baixa de novo; se o repertório que voltou já tinha, as faixas baixadas saem', async () => {
    const p = palco({ playlist: [song('b', 'sep_1')] })
    let r!: SendResult
    await act(async () => { r = await p.link().send(sep(), ctl().o) })
    expect(r).toEqual({ ok: true })
    expect(fetchMock).not.toHaveBeenCalled()

    const q = palco({ isReady: false, playlist: [] })
    let s: SendResult | null = null
    void q.link().send(sep(), ctl().o).then((v) => { s = v })
    await turn(5)
    q.set({ isReady: true, playlist: [song('b', 'sep_1')] })
    await turn(5)
    expect(s).toEqual({ ok: true })
    expect(q.props.loadFiles).not.toHaveBeenCalled()
    expect(q.disk.size).toBe(0)
  })

  it('cancelar: baixando, esperando o motor ou com o palco abrindo, nada fica no aparelho nem no repertório', async () => {
    // Baixando a 2ª.
    const p = palco()
    const a = ctl()
    let n = 0
    fetchMock.mockImplementation(async () => { if (++n === 2) a.ctrl.abort(); return audio() })
    let r!: SendResult
    await act(async () => { r = await p.link().send(sep(), a.o) })
    expect(r).toEqual({ ok: false, cancelled: true })
    expect(p.disk.size).toBe(0)
    expect(a.o.onLoading).not.toHaveBeenCalled()
    expect(p.props.loadFiles).not.toHaveBeenCalled()

    // Esperando o repertório voltar: responde na hora.
    fetchMock.mockImplementation(async () => audio())
    const q = palco({ isReady: false, playlist: [] })
    const b = ctl()
    let s: SendResult | null = null
    void q.link().send(sep(), b.o).then((v) => { s = v })
    await turn(5)
    q.set({ isReady: true, isRestoring: true })
    b.ctrl.abort()
    await turn(5)
    expect(s).toEqual({ ok: false, cancelled: true })
    expect(q.disk.size).toBe(0)
    q.set({ isRestoring: false })
    await turn(5)
    expect(q.props.loadFiles).not.toHaveBeenCalled()

    // Com o palco abrindo: o motor desfaz (signal) e as faixas saem.
    const c = ctl()
    const t = palco({ loadFiles: vi.fn<StageLinkInput['loadFiles']>(async () => { c.ctrl.abort(); return false }) })
    await act(async () => { r = await t.link().send(sep(), c.o) })
    expect(r).toEqual({ ok: false, cancelled: true })
    expect(t.disk.size).toBe(0)
  })

  it('cada erro vira a frase certa, e nada fica pela metade no aparelho', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const tenta = async (over: Partial<StageLinkInput>, s = sep()) => {
      const p = palco(over)
      const { o } = ctl()
      let r!: SendResult
      await act(async () => { r = await p.link().send(s, o) })
      expect(p.disk.size).toBe(0)
      return r
    }
    const falha = (kind: keyof typeof SEND_ERROR_TEXT) => ({ ok: false, error: { kind, text: SEND_ERROR_TEXT[kind] } })

    let n = 0
    fetchMock.mockImplementation(async () => { if (++n === 2) throw new TypeError('Failed to fetch'); return audio() })
    expect(await tenta({})).toEqual(falha('internet'))
    n = 0
    fetchMock.mockImplementation(async () => (++n === 2 ? { ok: false, status: 404, blob: async () => new Blob() } : audio()))
    expect(await tenta({})).toEqual(falha('sumiu'))
    fetchMock.mockImplementation(async () => audio())
    expect(await tenta({ putStagedStem: vi.fn(async () => { throw new DOMException('cheio', 'QuotaExceededError') }) })).toEqual(falha('sem-espaco'))
    // O palco: grande demais, nada decodificou, o disco encheu ao gravar o repertório e o motor que não ligou.
    expect(await tenta({ loadFiles: vi.fn<StageLinkInput['loadFiles']>(async (...a) => { a[6]?.onTooBig?.(); return false }) })).toEqual(falha('grande-demais'))
    expect(await tenta({ loadFiles: vi.fn<StageLinkInput['loadFiles']>(async () => false) })).toEqual(falha('falhou'))
    expect(await tenta({ loadFiles: vi.fn<StageLinkInput['loadFiles']>(async () => { throw new DOMException('cheio', 'QuotaExceededError') }) })).toEqual(falha('sem-espaco'))
    // Um TypeError do motor não é falta de internet: as faixas já estavam no aparelho.
    expect(await tenta({ loadFiles: vi.fn<StageLinkInput['loadFiles']>(async () => { throw new TypeError('x') }) })).toEqual(falha('falhou'))
    expect(await tenta({ isReady: false, startBehind: vi.fn(async () => { throw new Error('sem áudio') }) })).toEqual(falha('falhou'))
    // Sem nenhuma faixa que dê pra baixar.
    expect(await tenta({}, sep({ stems: [] }))).toEqual(falha('falhou'))
    expect(err).toHaveBeenCalled()
  })

  it('tirar as faixas que falha fica no console e não troca a resposta', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const ruim = new DOMException('disco', 'UnknownError')
    const p = palco({ loadFiles: vi.fn<StageLinkInput['loadFiles']>(async () => false), discardStagedStems: vi.fn(async () => { throw ruim }) })
    let r!: SendResult
    await act(async () => { r = await p.link().send(sep(), ctl().o) })
    expect(r).toMatchObject({ ok: false, error: { kind: 'falhou' } })
    expect(err.mock.calls.some((c) => c.includes(ruim))).toBe(true)
  })
})

describe('abrir no Multitracks', () => {
  it('fecha a Separação e vai pra música; a que já é a atual não é trocada', () => {
    const p = palco({ playlist: [song('a'), song('b', 'sep_1')] })
    act(() => { p.link().open('sep_1') })
    expect(p.props.showStage).toHaveBeenCalledTimes(1)
    expect(p.props.jumpToSong).toHaveBeenCalledTimes(1)
    expect(p.props.jumpToSong).toHaveBeenCalledWith(1)
    // Uma vez só por pedido: trocar de música depois não puxa de volta.
    p.set({ activeSongIndex: 1 })
    p.set({ activeSongIndex: 0 })
    expect(p.props.jumpToSong).toHaveBeenCalledTimes(1)
    p.set({ activeSongIndex: 1 })
    act(() => { p.link().open('sep_1') })
    expect(p.props.jumpToSong).toHaveBeenCalledTimes(1)
  })

  it('P8: com a VS tocando ou na pré-contagem, espera parar', () => {
    const p = palco({ playlist: [song('a'), song('b', 'sep_1')], isPlaying: true })
    act(() => { p.link().open('sep_1') })
    expect(p.props.showStage).toHaveBeenCalledTimes(1)
    expect(p.props.jumpToSong).not.toHaveBeenCalled()
    p.set({ isPlaying: false, isCountingIn: true })
    expect(p.props.jumpToSong).not.toHaveBeenCalled()
    p.set({ isCountingIn: false })
    expect(p.props.jumpToSong).toHaveBeenCalledWith(1)
  })

  it('entre duas músicas do AUTO ela ainda espera; na parada seguinte vira a atual', () => {
    const p = palco({ playlist: [song('a'), song('b'), song('c', 'sep_1')], isPlaying: true })
    act(() => { p.link().open('sep_1') })
    p.set({ isPlaying: false, isOnAir: () => true })
    expect(p.props.jumpToSong).not.toHaveBeenCalled()
    p.set({ isPlaying: true, isOnAir: () => false, activeSongIndex: 1 })
    p.set({ isPlaying: false })
    expect(p.props.jumpToSong).toHaveBeenCalledWith(2)
  })

  it('um pedido que não achou a música não vale mais quando ela é levada de novo: levar nunca troca a atual', async () => {
    // O repertório salvo dizia que ela estava lá, mas ela não voltou dele.
    const p = palco()
    act(() => { p.link().open('sep_1') })
    expect(p.props.jumpToSong).not.toHaveBeenCalled()
    await act(async () => { await p.link().send(sep(), ctl().o) })
    p.set({ playlist: [song('a'), song('b', 'sep_1')] })
    expect(p.props.jumpToSong).not.toHaveBeenCalled()
  })

  it('com o motor desligado, espera o repertório voltar', () => {
    const p = palco({ isReady: false, playlist: [] })
    act(() => { p.link().open('sep_1') })
    p.set({ isReady: true, isRestoring: true, playlist: [song('a'), song('b', 'sep_1')] })
    expect(p.props.jumpToSong).not.toHaveBeenCalled()
    p.set({ isRestoring: false })
    expect(p.props.jumpToSong).toHaveBeenCalledWith(1)
  })
})

describe('atualizar o click e a voz guia no Multitracks', () => {
  const click = new File(['c'], 'click_123.wav', { type: 'audio/wav' })
  const guide = new File(['g'], 'voz_guia_9.wav', { type: 'audio/wav' })
  const nomes = (p: ReturnType<typeof palco>) => vi.mocked(p.props.replaceAppChannel).mock.calls.map(([id, names, file]) => ({
    id, file: file.name, troca: ['Metrônomo', 'Click gerado', 'Click_IA_120bpm', 'Voz Guia', 'Bateria'].filter((n) => (typeof names === 'function' ? names(n) : names.includes(n))),
  }))
  const update = async (p: ReturnType<typeof palco>, files: StageUpdate, sepId = 'sep_1') => {
    let r: boolean | null = null
    await act(async () => { await Promise.race([p.link().update(sepId, files).then((v) => { r = v }), new Promise((res) => setTimeout(res, 20))]) })
    return r
  }

  it('troca só os dois canais, na música dela, com o nome que o palco reconhece', async () => {
    const p = palco({ playlist: [song('a'), song('b', 'sep_1')] })
    expect(await update(p, { click, guide })).toBe(true)
    // Um click do app por música: troca o da Separação, o que o motor gerou e o do Metrônomo.
    expect(nomes(p)).toEqual([
      { id: 'b', file: 'Metrônomo.wav', troca: ['Metrônomo', 'Click gerado', 'Click_IA_120bpm'] },
      { id: 'b', file: 'Voz Guia.wav', troca: ['Voz Guia'] },
    ])
    expect(p.props.showStage).not.toHaveBeenCalled()
    vi.mocked(p.props.replaceAppChannel).mockClear()
    expect(await update(p, { guide })).toBe(true)
    expect(nomes(p)).toEqual([{ id: 'b', file: 'Voz Guia.wav', troca: ['Voz Guia'] }])
    // Nada pra trocar.
    vi.mocked(p.props.replaceAppChannel).mockClear()
    expect(await update(p, {})).toBe(true)
    expect(p.props.replaceAppChannel).not.toHaveBeenCalled()
  })

  it('a música guardada sem abrir: a troca espera ela abrir, mesmo feita com o motor desligado, e as outras não esperam por ela', async () => {
    const fechada = song('b', 'sep_1', { held: { reason: 'caiu' } } as never)
    const p = palco({ isReady: false, playlist: [], savedSeparationIds: vi.fn(async () => ['sep_1', 'sep_2']) })
    expect(await update(p, { click })).toBe(true)
    expect(await update(p, { guide }, 'sep_2')).toBe(true)
    p.set({ isReady: true, playlist: [fechada, song('c', 'sep_2')] })
    await turn(5)
    expect(nomes(p)).toMatchObject([{ id: 'c', file: 'Voz Guia.wav' }])
    // Ela abriu ("Tentar abrir" do palco): entra a que esperava, uma vez só.
    p.set({ playlist: [song('b', 'sep_1'), song('c', 'sep_2')] })
    await turn(5)
    expect(nomes(p)).toMatchObject([{ id: 'c' }, { id: 'b', file: 'Metrônomo.wav' }])
    p.set({ isPlaying: true })
    p.set({ isPlaying: false })
    await turn(5)
    expect(p.props.replaceAppChannel).toHaveBeenCalledTimes(2)
    // Com o palco aberto também: quem pediu recebe a resposta na hora, como com a VS tocando.
    const q = palco({ playlist: [fechada] })
    expect(await update(q, { click })).toBe(true)
    expect(q.props.replaceAppChannel).not.toHaveBeenCalled()
    q.set({ playlist: [song('b', 'sep_1')] })
    await turn(5)
    expect(nomes(q)).toMatchObject([{ id: 'b', file: 'Metrônomo.wav' }])
  })

  it('falso quando não deu: a música saiu, o canal não abriu ou o disco encheu', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await update(palco(), { click })).toBe(false)
    const com = (replaceAppChannel: StageLinkInput['replaceAppChannel']) => palco({ playlist: [song('b', 'sep_1')], replaceAppChannel })
    expect(await update(com(vi.fn(async () => null)), { click })).toBe(false)
    expect(await update(com(vi.fn(async () => { throw new Error('não decodificou') })), { click })).toBe(false)
    idb.full = true
    expect(await update(com(vi.fn(async () => ({}) as never)), { click })).toBe(false)
  })

  it('com a VS tocando responde na hora e a troca entra quando ela para, só com o mais novo', async () => {
    const p = palco({ playlist: [song('b', 'sep_1')], isPlaying: true })
    expect(await update(p, { click })).toBe(true)
    const novo = new File(['c2'], 'click_456.wav', { type: 'audio/wav' })
    expect(await update(p, { click: novo, guide })).toBe(true)
    expect(p.props.replaceAppChannel).not.toHaveBeenCalled()
    p.set({ isPlaying: false })
    await turn(5)
    expect(nomes(p).map((c) => c.file)).toEqual(['Metrônomo.wav', 'Voz Guia.wav'])
    // O click mais novo (2 bytes), não o primeiro.
    expect(vi.mocked(p.props.replaceAppChannel).mock.calls[0][2].size).toBe(2)
    // Uma vez só: a próxima parada não troca de novo.
    p.set({ isPlaying: true })
    p.set({ isPlaying: false })
    await turn(5)
    expect(p.props.replaceAppChannel).toHaveBeenCalledTimes(2)
  })

  it('a VS que começa no meio da troca não prende quem pediu', async () => {
    let solta!: () => void
    const p = palco({ playlist: [song('b', 'sep_1')], replaceAppChannel: vi.fn(() => new Promise<never>((r) => { solta = () => r({} as never) })) })
    let r: boolean | null = null
    void p.link().update('sep_1', { click }).then((v) => { r = v })
    await turn(5)
    expect(r).toBeNull()
    p.set({ isPlaying: true })
    await turn(5)
    expect(r).toBe(true)
    p.set({ isPlaying: false })
    await act(async () => { solta() })
    await turn(5)
    expect(p.props.replaceAppChannel).toHaveBeenCalledTimes(1)
  })

  it('com o motor desligado não liga ele: guarda no aparelho e troca quando o Multitracks abrir, mesmo em outra sessão', async () => {
    const p = palco({ isReady: false, playlist: [], savedSeparationIds: vi.fn(async () => ['sep_1']) })
    expect(await update(p, { click })).toBe(true)
    expect(p.props.startBehind).not.toHaveBeenCalled()
    expect(p.props.replaceAppChannel).not.toHaveBeenCalled()
    p.view.unmount()

    const q = palco({ isReady: false, playlist: [], separatorOpen: false })
    q.set({ isReady: true, isRestoring: true })
    await turn(5)
    expect(q.props.replaceAppChannel).not.toHaveBeenCalled()
    q.set({ isRestoring: false, playlist: [song('a'), song('b', 'sep_1')] })
    await turn(5)
    expect(nomes(q)).toMatchObject([{ id: 'b', file: 'Metrônomo.wav' }])
    // A conta dela: outra conta não recebe.
    const r = palco({ userId: 'u2', playlist: [song('b', 'sep_1')] })
    await turn(5)
    expect(r.props.replaceAppChannel).not.toHaveBeenCalled()
  })

  describe('as seções', () => {
    const marks = (...l: [number, string][]) => separationMarkers(l.map(([time, label], k) => ({ id: `m${k}`, time, label, file: `Song Sections/Portugese - ${label}.wav` })))
    const A = marks([0, 'Intro'], [12, 'Verso'])
    const B = marks([0, 'Intro'], [16, 'Verso'])
    const C = marks([0, 'Intro'], [16, 'Verso'], [40, 'Refrão'])
    const com = (markers: Marker[] | undefined, over: Partial<StageLinkInput> = {}) => palco({ playlist: [song('a'), song('b', 'sep_1', { markers })], ...over })
    const doPalco = (p: ReturnType<typeof palco>) => p.sections.get('b')?.map((m) => `${m.time} ${m.label}`)

    it('entram quando o palco ainda tem as que foram daqui, ou não tem nenhuma; sem canal novo, nenhum é trocado', async () => {
      const p = com(A)
      expect(await update(p, { sections: { to: B, from: [sectionsKey(A)] } })).toBe(true)
      expect(doPalco(p)).toEqual(['0 Intro', '16 Verso'])
      expect(p.props.replaceAppChannel).not.toHaveBeenCalled()
      const vazia = com(undefined)
      expect(await update(vazia, { sections: { to: B, from: [] } })).toBe(true)
      expect(doPalco(vazia)).toEqual(['0 Intro', '16 Verso'])
    })

    it('as que a pessoa mexeu no palco ficam como estão lá, e o click e a voz guia entram do mesmo jeito', async () => {
      const mexidas = [A[0], { ...A[1], time: 13 }]
      const p = com(mexidas)
      expect(await update(p, { guide, sections: { to: B, from: [sectionsKey(A)] } })).toBe(true)
      expect(doPalco(p)).toEqual(['0 Intro', '13 Verso'])
      expect(nomes(p)).toMatchObject([{ id: 'b', file: 'Voz Guia.wav' }])
      // Levada antes desta tela existir, com seções marcadas à mão no palco: também ficam.
      const antiga = com(marks([5, 'Refrão']))
      expect(await update(antiga, { sections: { to: B, from: [] } })).toBe(true)
      expect(doPalco(antiga)).toEqual(['5 Refrão'])
    })

    it('com a VS tocando esperam a parada; duas atualizações seguidas deixam as últimas', async () => {
      const p = com(A, { isPlaying: true })
      expect(await update(p, { sections: { to: B, from: [sectionsKey(A)] } })).toBe(true)
      // A Separação já conta as B como levadas, mas o palco ainda está com as A.
      expect(await update(p, { guide, sections: { to: C, from: [sectionsKey(B)] } })).toBe(true)
      expect(p.props.setSongMarkers).not.toHaveBeenCalled()
      p.set({ isPlaying: false })
      await turn(5)
      expect(doPalco(p)).toEqual(['0 Intro', '16 Verso', '40 Refrão'])
      expect(nomes(p).map((c) => c.file)).toEqual(['Voz Guia.wav'])
    })

    it('uma atualização só do click, com as seções ainda na espera, não perde elas', async () => {
      const p = com(A, { isPlaying: true })
      await update(p, { sections: { to: B, from: [sectionsKey(A)] } })
      await update(p, { click })
      p.set({ isPlaying: false })
      await turn(5)
      expect(doPalco(p)).toEqual(['0 Intro', '16 Verso'])
      expect(nomes(p).map((c) => c.file)).toEqual(['Metrônomo.wav'])
    })

    it('o canal que não abriu: as seções também não entram, e tentar de novo leva tudo', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const p = com(A, { replaceAppChannel: vi.fn<StageLinkInput['replaceAppChannel']>(async () => null) })
      const tudo = { guide, sections: { to: B, from: [sectionsKey(A)] } }
      expect(await update(p, tudo)).toBe(false)
      expect(p.props.setSongMarkers).not.toHaveBeenCalled()
      p.set({ replaceAppChannel: vi.fn<StageLinkInput['replaceAppChannel']>(async () => ({}) as never) })
      expect(await update(p, tudo)).toBe(true)
      expect(doPalco(p)).toEqual(['0 Intro', '16 Verso'])
    })
  })
})
