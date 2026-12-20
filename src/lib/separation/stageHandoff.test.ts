import { describe, expect, it, vi } from 'vitest'
import type { SavedSeparation } from '../../hooks/useSeparationLibrary'
import { TOO_BIG_NOTE } from '../familyCopy'
import {
  SEND_ERROR_TEXT, SeparationFetchError, fetchSeparationStems, findSeparationSong, sectionsKey, sendError, sendErrorOf, separationChannelStates, separationMarkers, separationStageMeta,
  stemsToSend, type StemStore,
} from './stageHandoff'
import { sectionColor } from './tracks'

const TRAVESSAO = String.fromCharCode(0x2014)

const sep = (over: Partial<SavedSeparation> = {}): SavedSeparation => ({
  id: 'sep_1', songName: 'Águas', artist: '', bpm: '120', songKey: 'C', voiceCues: [], createdAt: 1_700_000_000_000,
  stems: [
    { id: 'vocals', name: 'Vocais', url: 'https://r2/v.wav', color: '#06b6d4', state: { muted: false, soloed: true, volume: 0.7, pan: 0.2 } },
    { id: 'metronome', name: 'Metrônomo', url: 'blob:local', color: '#e2e8f0' },
    { id: 'drums', name: 'Bateria', url: 'http://r2/d.wav', color: '#f59e0b' },
  ],
  ...over,
})

/** Só as da nuvem (Vocais e Bateria). */
const remotas = () => sep().stems.filter((s) => s.url.startsWith('http'))

const okResponse = (body: string, type = 'audio/wav') => ({ ok: true, status: 200, blob: async () => new Blob([body], { type }) }) as unknown as Response

describe('stageHandoff', () => {
  it('separationStageMeta: 120 e C viram sem valor; 72.5 e G# ficam; artista entra no nome', () => {
    expect(separationStageMeta(sep())).toEqual({ name: 'Águas', artist: undefined, bpm: undefined, originalKey: undefined, separation: { id: 'sep_1', createdAt: 1_700_000_000_000 } })
    expect(separationStageMeta(sep({ bpm: '72.5', songKey: 'G#', artist: 'Hillsong' }))).toEqual({
      name: 'Hillsong - Águas', artist: 'Hillsong', bpm: 72.5, originalKey: 'G#', separation: { id: 'sep_1', createdAt: 1_700_000_000_000 },
    })
    expect(separationStageMeta(sep({ songName: '' })).name).toBe('Sem título')
    // BPM que não é número entre 20 e 300 e tom fora da lista: sem valor.
    expect(separationStageMeta(sep({ bpm: 'abc' })).bpm).toBeUndefined()
    expect(separationStageMeta(sep({ bpm: '10' })).bpm).toBeUndefined()
    expect(separationStageMeta(sep({ bpm: '400' })).bpm).toBeUndefined()
    expect(separationStageMeta(sep({ songKey: 'H' })).originalKey).toBeUndefined()
  })

  it('separationStageMeta: o 120 que a pessoa confirmou (ou a música mediu) vai pro palco como 120', () => {
    expect(separationStageMeta(sep(), true).bpm).toBe(120)
    expect(separationStageMeta(sep({ bpm: '' }), true).bpm).toBeUndefined()
  })

  it('separationChannelStates leva o mixer salvo e deixa vazio o que não tem', () => {
    expect(separationChannelStates(stemsToSend(sep()))).toEqual([{ muted: false, soloed: true, volume: 0.7, pan: 0.2 }, undefined, undefined])
  })

  const cue = (id: string, time: number, label: string, file = `Song Sections/Portugese - ${label}.wav`) => ({ id, time, label, file })

  it('separationMarkers: só o que dá nome a uma parte vira seção do palco, em ordem e na cor que tem aqui', () => {
    const cues = [
      cue('c', 60, 'Pré-Refrão 2'), cue('a', 0, 'Intro'), cue('n', 6, '1'), cue('d', 20, 'Suave', 'Dynamic Cues/Portugese - Softly.wav'), cue('b', 14.12, 'Verso 1'),
    ]
    expect(separationMarkers(cues)).toEqual([
      { id: 'a', time: 0, label: 'Intro', color: sectionColor('Intro') },
      { id: 'b', time: 14.12, label: 'Verso 1', color: sectionColor('Verso 1') },
      { id: 'c', time: 60, label: 'Pré-Refrão 2', color: sectionColor('Pré-Refrão 2') },
    ])
    // A lista que veio não muda de ordem.
    expect(cues[0].id).toBe('c')
    expect(separationMarkers([cue('n', 6, '4')])).toEqual([])
  })

  it('sectionsKey: igual pras mesmas seções nos mesmos lugares; muda com o tempo, o nome, uma a mais ou a letra escrita no palco', () => {
    const list = separationMarkers([cue('a', 0, 'Intro'), cue('b', 14.12, 'Verso 1')])
    const key = sectionsKey(list)
    expect(sectionsKey([])).toBe('')
    expect(key).not.toBe('')
    // Outra id, outra cor e outra ordem: são as mesmas seções.
    expect(sectionsKey([{ ...list[1], id: 'x', color: '#000' }, list[0]])).toBe(key)
    expect(sectionsKey([list[0], { ...list[1], time: 14.2 }])).not.toBe(key)
    expect(sectionsKey([list[0], { ...list[1], label: 'Verso 2' }])).not.toBe(key)
    expect(sectionsKey([list[0]])).not.toBe(key)
    expect(sectionsKey([list[0], { ...list[1], lyrics: 'Primeira linha' }])).not.toBe(key)
    expect(sectionsKey([list[0], { ...list[1], lyrics: '  ' }])).toBe(key)
    // Marca estragada no repertório não derruba a conta.
    expect(sectionsKey([...list, null as never, { id: 'z', time: Number.NaN, label: 'x' }])).toBe(key)
  })

  // Manutenção (2026-11-27, Ruling SEP-memoria): cada faixa é gravada no aparelho enquanto desce
  // e só a id volta; nunca ficam todas as faixas cruas na memória juntas.
  function fakeStore() {
    const disk = new Map<string, File>()
    let n = 0
    const store: StemStore & { disk: Map<string, File> } = {
      disk,
      put: vi.fn(async (file: File) => { const id = `id${++n}`; disk.set(id, file); return id }),
      discard: vi.fn(async (ids: readonly string[]) => { for (const id of ids) disk.delete(id) }),
    }
    return store
  }

  it('fetchSeparationStems baixa uma por vez, grava cada uma antes de baixar a próxima e conta o progresso', async () => {
    const store = fakeStore()
    let inFlight = 0
    let maxInFlight = 0
    const gravadasAoPedir: number[] = []
    const fetchImpl = vi.fn(async (url: string) => {
      gravadasAoPedir.push(store.disk.size)
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise((r) => setTimeout(r, 1))
      inFlight--
      return okResponse(url, url.includes('d.wav') ? '' : 'audio/wav')
    }) as unknown as typeof fetch
    const progress: string[] = []
    const stems = [...remotas(), { id: 'x', name: '', url: 'https://r2/x.wav', color: '#fff' }]
    const stored = await fetchSeparationStems(stems, { store, fetchImpl, onProgress: (d, t) => progress.push(`${d}/${t}`) })
    expect(maxInFlight).toBe(1)
    // A faixa n só é pedida depois de as n-1 de antes estarem gravadas no aparelho.
    expect(gravadasAoPedir).toEqual([0, 1, 2])
    expect(progress).toEqual(['0/3', '1/3', '2/3', '3/3'])
    // Volta só a id e o nome: os bytes ficam no aparelho.
    expect(stored).toEqual([{ id: 'id1', name: 'Vocais.wav' }, { id: 'id2', name: 'Bateria.wav' }, { id: 'id3', name: 'Faixa 3.wav' }])
    expect([...store.disk.values()].map((f) => [f.name, f.type])).toEqual([['Vocais.wav', 'audio/wav'], ['Bateria.wav', 'audio/wav'], ['Faixa 3.wav', 'audio/wav']])
    expect(store.discard).not.toHaveBeenCalled()
  })

  it('uma faixa que falha derruba o conjunto: nada é devolvido e o que foi gravado sai do aparelho', async () => {
    const store = fakeStore()
    let n = 0
    const fetchImpl = vi.fn(async () => (++n === 2 ? ({ ok: false, status: 404, blob: async () => new Blob() } as unknown as Response) : okResponse('a'))) as unknown as typeof fetch
    await expect(fetchSeparationStems(remotas(), { store, fetchImpl })).rejects.toThrow()
    expect(store.discard).toHaveBeenCalledWith(['id1'])
    expect(store.disk.size).toBe(0)
    const offline = vi.fn(async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch
    await expect(fetchSeparationStems(remotas(), { store, fetchImpl: offline })).rejects.toThrow()
    expect(store.disk.size).toBe(0)
  })

  it('gravar no aparelho falhou (disco cheio): derruba o conjunto e tira o que já tinha entrado', async () => {
    const store = fakeStore()
    const put = store.put as ReturnType<typeof vi.fn>
    put.mockImplementationOnce(async (file: File) => { store.disk.set('id1', file); return 'id1' })
    put.mockImplementationOnce(async () => { throw new DOMException('cheio', 'QuotaExceededError') })
    const fetchImpl = vi.fn(async () => okResponse('a')) as unknown as typeof fetch
    await expect(fetchSeparationStems(remotas(), { store, fetchImpl })).rejects.toThrow()
    expect(store.discard).toHaveBeenCalledWith(['id1'])
    expect(store.disk.size).toBe(0)
  })

  it('abort no meio para de baixar e tira o que foi gravado; abort depois da última também', async () => {
    const store = fakeStore()
    const ctrl = new AbortController()
    // O Voltar chega enquanto a 2ª faixa desce: a 1ª já estava gravada no aparelho e sai.
    let n = 0
    const fetchImpl = vi.fn(async () => { if (++n === 2) ctrl.abort(); return okResponse('a') }) as unknown as typeof fetch
    await expect(fetchSeparationStems(remotas(), { store, fetchImpl, signal: ctrl.signal })).rejects.toThrow()
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(store.put).toHaveBeenCalledTimes(1)
    expect(store.discard).toHaveBeenCalledWith(['id1'])
    expect(store.disk.size).toBe(0)
    // O Voltar chegou enquanto a última faixa gravava: nada fica no aparelho.
    const late = new AbortController()
    const lastStore = fakeStore()
    const put = lastStore.put as ReturnType<typeof vi.fn>
    put.mockImplementation(async (file: File) => { const id = `id${lastStore.disk.size + 1}`; lastStore.disk.set(id, file); if (lastStore.disk.size === 2) late.abort(); return id })
    await expect(fetchSeparationStems(remotas(), { store: lastStore, fetchImpl: vi.fn(async () => okResponse('a')) as unknown as typeof fetch, signal: late.signal })).rejects.toThrow()
    expect(lastStore.disk.size).toBe(0)
  })

  it('sem nenhuma faixa remota, não há o que abrir', async () => {
    const store = fakeStore()
    await expect(fetchSeparationStems([], { store, fetchImpl: vi.fn() as unknown as typeof fetch })).rejects.toThrow()
    expect(store.put).not.toHaveBeenCalled()
  })

  it('findSeparationSong acha a separação no repertório', () => {
    expect(findSeparationSong([{}, { separation: { id: 's1' } }], 's1')).toBe(1)
    expect(findSeparationSong([], 's1')).toBe(-1)
    expect(findSeparationSong([{ separation: { id: 's2' } }], 's1')).toBe(-1)
  })

  // LEVAR PRO MULTITRACKS (2026-12-20): o click e a voz guia recém-gerados tocam pelo endereço local e
  // sobem pra nuvem por trás. Levar não espera a subida.
  it('stemsToSend leva as da nuvem e as locais (blob:), na ordem; endereço vazio ou estranho fica', () => {
    expect(stemsToSend(sep()).map((s) => s.id)).toEqual(['vocals', 'metronome', 'drums'])
    const odd = sep({ stems: [{ id: 'a', name: 'A', url: '', color: '#fff' }, { id: 'b', name: 'B', url: 'file:///x.wav', color: '#fff' }] })
    expect(stemsToSend(odd)).toEqual([])
  })

  it('as locais são copiadas primeiro (o endereço delas some depois de subir) e as ids voltam na ordem das faixas', async () => {
    const store = fakeStore()
    const pedidas: string[] = []
    const fetchImpl = vi.fn(async (url: string) => { pedidas.push(url); return okResponse(url) }) as unknown as typeof fetch
    const stored = await fetchSeparationStems(stemsToSend(sep()), { store, fetchImpl })
    expect(pedidas).toEqual(['blob:local', 'https://r2/v.wav', 'http://r2/d.wav'])
    expect(stored).toEqual([{ id: 'id2', name: 'Vocais.wav' }, { id: 'id1', name: 'Metrônomo.wav' }, { id: 'id3', name: 'Bateria.wav' }])
  })

  it('sendErrorOf: cada falha com o tipo dela, e a frase pronta pra janela', () => {
    expect(sendErrorOf(new TypeError('Failed to fetch')).kind).toBe('internet')
    expect(sendErrorOf(new DOMException('caiu', 'NetworkError')).kind).toBe('internet')
    expect(sendErrorOf(new SeparationFetchError(503)).kind).toBe('internet')
    expect(sendErrorOf(new SeparationFetchError(404)).kind).toBe('sumiu')
    expect(sendErrorOf(new SeparationFetchError(403)).kind).toBe('sumiu')
    expect(sendErrorOf(new DOMException('cheio', 'QuotaExceededError')).kind).toBe('sem-espaco')
    // O Safari antigo: um objeto com o mesmo nome.
    expect(sendErrorOf({ name: 'QuotaExceededError' }).kind).toBe('sem-espaco')
    // O aparelho não gravou por outro motivo: nunca culpa a internet.
    expect(sendErrorOf(new DOMException('x', 'UnknownError')).kind).toBe('falhou')
    expect(sendErrorOf(undefined).kind).toBe('falhou')
    for (const [kind, text] of Object.entries(SEND_ERROR_TEXT)) {
      expect(sendError(kind as keyof typeof SEND_ERROR_TEXT)).toEqual({ kind, text })
      expect(text).not.toContain(TRAVESSAO)
      // A frase fala de Multitracks e de faixas, nunca de "stems" nem do "palco" de antes.
      expect(text).not.toMatch(/stems?|abr(a|ir) aqui no Separador/i)
    }
    expect(SEND_ERROR_TEXT.internet).toMatch(/internet/)
    expect(SEND_ERROR_TEXT['sem-espaco']).toMatch(/espaço/)
    expect(SEND_ERROR_TEXT['grande-demais']).toBe(TOO_BIG_NOTE)
  })
})
