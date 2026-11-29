// @vitest-environment jsdom
// O gancho que segue o palco (Task 4), com um Holyrics falso e timers falsos. Os slides copiam a
// estrutura medida no Holyrics 2.30 (letra do catálogo, sem descrição), com textos sintéticos.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { HolyricsAction, HolyricsResult } from '../lib/holyrics/request'
import { getHolyricsStatus, holyricsCallVia, setHolyricsStatus } from '../lib/holyrics/settings'
import { HOLYRICS_LEAD_S, HOLYRICS_POLL_MS, holyricsTitleOf, useHolyricsFollow, type HolyricsFollowInput } from './useHolyricsFollow'

const RESULTS = [
  { id: '9', title: 'Música Teste (Ao Vivo)' },
  { id: '1795', title: 'Música Teste' },
]
// Título, 2 outros, refrão, 3 outros, refrão, 6 outros, refrão, vazio: 16 slides (number de 1 a 16).
const TEXTS = [
  'MÚSICA TESTE\nAutor Fictício', 'linha a1', 'linha a2', 'refrão x\nrefrão y',
  'linha b1', 'linha b2', 'linha b3', 'refrão x\nrefrão y',
  'linha c1', 'linha c2', 'linha c3', 'linha c4', 'linha c5', 'linha c6', 'refrão x\nrefrão y', '',
]
const SLIDES = TEXTS.map((text, i) => ({ number: i + 1, text, theme_id: 't', slide_description: null }))
const MARKERS = [
  { time: 0, name: 'Intro' }, { time: 10, name: 'Verso' }, { time: 30, name: 'Refrão' }, { time: 50, name: 'Verso 2' },
  { time: 70, name: 'Refrão' }, { time: 90, name: 'Ponte' }, { time: 110, name: 'Refrão' }, { time: 130, name: 'Final' },
]

interface FakeOpts {
  results?: { id: string; title: string }[]
  /** null: Holyrics sem o include_slides (antes da 2.21). */
  slides?: { number: number; text: string; slide_description?: string | null }[] | null
  descriptions?: { name: string; aliases?: string[] }[] | 'erro'
  hang?: (a: HolyricsAction, body: unknown) => boolean
  throwOn?: HolyricsAction
  /** Leituras da apresentação que ainda dão a apresentação de antes (o ShowLyrics demorando a valer). */
  staleReads?: number
  /** Holyrics que não manda o song_id: a apresentação traz o nome com o artista (no 2.30 o nome vem assim). */
  noSongId?: boolean
  /** As primeiras leituras com include_slides que nunca respondem (o prazo estoura). */
  hangReads?: number
  /** Holyrics antes da 2.23: o ShowLyrics ignora o initial_index e abre no 1º slide. */
  ignoreInitialIndex?: boolean
}

function fakeHolyrics(o: FakeOpts = {}) {
  const calls: { a: HolyricsAction; body: unknown }[] = []
  let showing: string | null = null
  let other: { type: string; song_id?: string } | null = null
  let slide = 0
  let slideType: string | undefined
  let stale = o.staleReads ?? 0
  let hangReads = o.hangReads ?? 0
  const call = vi.fn(async (a: HolyricsAction, body?: unknown): Promise<HolyricsResult> => {
    calls.push({ a, body })
    if (o.throwOn === a) throw new Error('canal caiu')
    if (o.hang?.(a, body)) return new Promise<HolyricsResult>(() => {})
    switch (a) {
      case 'SearchLyrics': return { ok: true, data: o.results ?? RESULTS }
      case 'ShowLyrics': {
        const b = body as { id: string; initial_index?: number }
        showing = String(b.id)
        other = null
        slide = o.ignoreInitialIndex ? 0 : b.initial_index ?? 0
        return { ok: true, data: undefined }
      }
      case 'ActionGoToIndex': slide = (body as { index: number }).index; return { ok: true, data: undefined }
      case 'GetCurrentPresentation': {
        if (hangReads > 0 && (body as { include_slides?: boolean } | undefined)?.include_slides) { hangReads--; return new Promise<HolyricsResult>(() => {}) }
        if (stale > 0) { stale--; return { ok: true, data: null } }
        if (other) return { ok: true, data: { id: 'o1', name: 'outra', ...other } }
        if (!showing) return { ok: true, data: null }
        const withSlides = (body as { include_slides?: boolean } | undefined)?.include_slides === true && o.slides !== null
        const ids = o.noSongId ? { name: 'Música Teste - Artista Fictício' } : { name: 'Música Teste - Artista Fictício', song_id: showing }
        return { ok: true, data: { id: 'p1', type: 'song', ...ids, slide_number: slide + 1, total_slides: 16, ...(slideType ? { slide_type: slideType } : {}), ...(withSlides ? { slides: o.slides ?? SLIDES } : {}) } }
      }
      case 'GetSlideDescriptions':
        return o.descriptions === 'erro' ? { ok: false, error: 'resposta', detail: 'unauthorized action', unauthorized: ['GetSlideDescriptions'] } : { ok: true, data: o.descriptions ?? [] }
      default: return { ok: true, data: undefined }
    }
  })
  const of = (a: HolyricsAction) => calls.filter((c) => c.a === a)
  const gotos = () => of('ActionGoToIndex').map((c) => (c.body as { index: number }).index)
  return {
    call, calls, of, gotos,
    showOther: (p: { type: string; song_id?: string }) => { other = p },
    /** O Esc no Holyrics: fecha a apresentação e a tela fica vazia (GetCurrentPresentation com data nulo). */
    esc: () => { showing = null; other = null },
    /** O operador passando o slide na mão no Holyrics. */
    setSlide: (n: number) => { slide = n },
    /** O tipo de tela que o Holyrics informa (F9 = blank, F10 = black); sem ele, o Holyrics antigo. */
    setSlideType: (t: string | undefined) => { slideType = t },
  }
}

function setup(fake: ReturnType<typeof fakeHolyrics>, initial: Partial<HolyricsFollowInput> = {}) {
  let pos = 0
  let props: HolyricsFollowInput = {
    enabled: true, songId: 'a', songName: 'Música Teste', isPlaying: false, position: () => pos, markers: MARKERS, armed: false, ...initial,
  }
  const hook = renderHook((p: HolyricsFollowInput) => useHolyricsFollow(p, fake.call), { initialProps: props })
  return {
    set: (patch: Partial<HolyricsFollowInput>) => { props = { ...props, ...patch }; hook.rerender(props) },
    at: (s: number) => { pos = s },
    unmount: () => hook.unmount(),
  }
}

const flush = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
/** Leva a posição até `s` e deixa o gancho olhar (um tique e o envio). */
async function goTo(h: ReturnType<typeof setup>, s: number) { h.at(s); await flush(HOLYRICS_POLL_MS) }

beforeEach(() => { vi.useFakeTimers(); setHolyricsStatus(null) })
afterEach(() => { vi.useRealTimers() })

describe('holyricsTitleOf (revisão, achado 1)', () => {
  it('a música da Biblioteca e da separação ("Artista - Título") vale pelo título; o artista vem junto', () => {
    expect(holyricsTitleOf({ name: 'Artista Fictício - Música Teste' })).toEqual({ title: 'Música Teste', artist: 'Artista Fictício' })
    expect(holyricsTitleOf({ name: 'Música Teste', artist: 'Fulano' })).toEqual({ title: 'Música Teste', artist: 'Fulano' })
    expect(holyricsTitleOf({ name: 'Música Teste' })).toEqual({ title: 'Música Teste', artist: null })
    expect(holyricsTitleOf(undefined)).toEqual({ title: null, artist: null })
  })

  it('com o título dela, a música "Artista - Título" abre a letra no Holyrics', async () => {
    const fake = fakeHolyrics()
    setup(fake, { isPlaying: true, songName: holyricsTitleOf({ name: 'Artista Fictício - Música Teste' }).title })
    await flush(0)
    expect(fake.of('SearchLyrics').map((c) => c.body)).toEqual([{ text: 'Música Teste' }])
    expect(fake.of('ShowLyrics').map((c) => c.body)).toEqual([{ id: '1795' }])
  })
})

describe('useHolyricsFollow: a letra', () => {
  it('abre a letra só quando a música começa a tocar: busca pelo nome, abre a de título igual e lê os slides', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake)
    await flush(500)
    expect(fake.calls).toHaveLength(0)
    h.set({ isPlaying: true })
    await flush(0)
    expect(fake.calls.slice(0, 4)).toEqual([
      { a: 'SearchLyrics', body: { text: 'Música Teste' } },
      { a: 'ShowLyrics', body: { id: '1795' } },
      { a: 'GetCurrentPresentation', body: { include_slides: true } },
      { a: 'GetSlideDescriptions', body: undefined },
    ])
  })

  it('pausar e voltar não reabre; outra música reabre; o GetSlideDescriptions é um só na sessão', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    h.set({ isPlaying: false }); await flush(300)
    h.set({ isPlaying: true }); await flush(300)
    expect(fake.of('SearchLyrics')).toHaveLength(1)
    h.set({ songId: 'b', songName: 'Outra Música' }); await flush(300)
    expect(fake.of('SearchLyrics').map((c) => c.body)).toEqual([{ text: 'Música Teste' }, { text: 'Outra Música' }])
    h.set({ songId: 'a', songName: 'Música Teste' }); await flush(300)
    expect(fake.of('SearchLyrics')).toHaveLength(3)
    expect(fake.of('GetSlideDescriptions')).toHaveLength(1)
  })

  it('duas letras de título igual: desempata pelo artista da música; empatadas, não abre e não diz que faltou', async () => {
    const results = [{ id: '1', title: 'Música Teste', artist: 'Banda A' }, { id: '2', title: 'Música Teste', artist: 'Banda B' }]
    const fake = fakeHolyrics({ results })
    setup(fake, { isPlaying: true, songArtist: 'Banda B' })
    await flush(0)
    expect(fake.of('ShowLyrics').map((c) => c.body)).toEqual([{ id: '2' }])
    const tie = fakeHolyrics({ results })
    setup(tie, { isPlaying: true, songId: 'x', songArtist: null })
    await flush(0)
    expect(tie.of('ShowLyrics')).toHaveLength(0)
    expect(getHolyricsStatus()).toEqual({ ok: true, text: 'Conectado ao Holyrics.' })
  })

  it('nome sem título igual não abre nada e nenhuma seção mexe no Holyrics', async () => {
    const fake = fakeHolyrics({ results: [{ id: '9', title: 'Música Teste (Ao Vivo)' }] })
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    // Revisão, achado 7: as Configurações dizem que a letra não foi achada, com o título entre aspas curvas.
    expect(getHolyricsStatus()).toEqual({ ok: false, text: 'Conectado, mas não achei no Holyrics uma letra com o nome \u201cMúsica Teste\u201d.' })
    for (const s of [0, 12, 31, 55, 75]) await goTo(h, s)
    expect(fake.of('ShowLyrics')).toHaveLength(0)
    expect(fake.of('ActionGoToIndex')).toHaveLength(0)
    expect(fake.of('ActionGoToSlideDescription')).toHaveLength(0)
  })
})

describe('useHolyricsFollow: as seções', () => {
  it('cada seção vai pro slide dela, 1 s antes, uma vez: 0, 1, 3, 4, 7, 8, 14 e nada no Final', async () => {
    expect(HOLYRICS_LEAD_S).toBe(1)
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    await goTo(h, 0)
    expect(fake.gotos()).toEqual([0])
    await goTo(h, 8.9)
    expect(fake.gotos()).toEqual([0])
    await goTo(h, 9)
    expect(fake.gotos()).toEqual([0, 1])
    for (const s of [9.5, 20, 29, 40, 49, 69, 89, 109, 129, 140]) await goTo(h, s)
    expect(fake.gotos()).toEqual([0, 1, 3, 4, 7, 8, 14])
  })

  it('antes de cada slide confere que a apresentação ainda é a letra aberta', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    await goTo(h, 9)
    const at = fake.calls.findIndex((c) => c.a === 'ActionGoToIndex' && (c.body as { index: number }).index === 1)
    expect(fake.calls[at - 1]).toEqual({ a: 'GetCurrentPresentation', body: {} })
  })

  it('o operador do Holyrics abriu outra coisa: nenhum slide mexe nela', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    await goTo(h, 0)
    fake.showOther({ type: 'verse' })
    await goTo(h, 9)
    fake.showOther({ type: 'song', song_id: '555' })
    await goTo(h, 29)
    expect(fake.gotos()).toEqual([0])
  })

  it('o 2º Refrão vai pro 2º bloco de Refrão (letra com descrição)', async () => {
    const slides = [
      { number: 1, text: 'MUSICA TESTE', slide_description: null },
      { number: 2, text: 'linha a', slide_description: 'Verse 1' },
      { number: 3, text: 'refrao x', slide_description: 'Chorus' },
      { number: 4, text: 'linha b', slide_description: 'Verse 2' },
      { number: 5, text: 'refrao x', slide_description: 'Chorus' },
    ]
    const markers = [{ time: 0, name: 'Verso' }, { time: 20, name: 'Refrão' }, { time: 40, name: 'Verso' }, { time: 60, name: 'Refrão' }]
    const fake = fakeHolyrics({ slides })
    const h = setup(fake, { isPlaying: true, markers })
    await flush(0)
    for (const s of [0, 19, 39, 59]) await goTo(h, s)
    expect(fake.gotos()).toEqual([1, 2, 3, 4])
  })

  it('o pulo pra trás manda a seção de destino uma vez, sem repetir a cada tique', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    await goTo(h, 75)
    expect(fake.gotos()).toEqual([7])
    await goTo(h, 12)
    await flush(1000)
    expect(fake.gotos()).toEqual([7, 1])
  })

  it('com pulo, repetição ou LOOP armado, a troca vai pela posição de verdade, sem a antecedência', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true, armed: true })
    await flush(0)
    await goTo(h, 69.5)
    expect(fake.gotos()).toEqual([4])
    await goTo(h, 70)
    expect(fake.gotos()).toEqual([4, 7])
    // LOOP no Refrão: perto do fim dele a Ponte não é mandada; na volta pro começo do Refrão, o slide
    // dele vai de novo uma vez (o operador pode ter passado os slides do bloco; revisão, achado 10).
    await goTo(h, 89.5)
    await goTo(h, 70.1)
    await goTo(h, 71)
    expect(fake.gotos()).toEqual([4, 7, 7])
  })

  // Revisão, achado 4: armar no último segundo levava a tela pra seção seguinte e de volta na hora.
  it('armar pulo ou LOOP dentro do segundo de antecedência não volta a tela sem a música voltar', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    await goTo(h, 69.2)
    expect(fake.gotos()).toEqual([7])
    h.set({ armed: true })
    await goTo(h, 69.5)
    await goTo(h, 69.9)
    expect(fake.gotos()).toEqual([7])
    // O LOOP do Verso 2 volta a música pro começo dele: aí sim a tela volta, uma vez.
    await goTo(h, 50.1)
    await goTo(h, 52)
    expect(fake.gotos()).toEqual([7, 4])
  })

  it('sem slides (Holyrics antes da 2.21), vai pelo nome da descrição equivalente; sem equivalente, nada', async () => {
    const fake = fakeHolyrics({ slides: null, descriptions: [{ name: 'Coro', aliases: [] }, { name: 'Estrofe', aliases: ['Verse'] }] })
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    for (const s of [0, 9, 29]) await goTo(h, s)
    expect(fake.of('ActionGoToIndex')).toHaveLength(0)
    expect(fake.of('ActionGoToSlideDescription').map((c) => c.body)).toEqual([{ name: 'Estrofe' }, { name: 'Coro' }])
    const old = fakeHolyrics({ slides: null, descriptions: 'erro' })
    const h2 = setup(old, { isPlaying: true })
    await flush(0)
    for (const s of [0, 9, 29]) await goTo(h2, s)
    expect(old.of('ActionGoToSlideDescription')).toHaveLength(0)
    expect(old.of('ActionGoToIndex')).toHaveLength(0)
  })

  it('o Holyrics levando até 2,5 s pra trocar a apresentação: lê de novo a cada 250 ms e guarda os slides', async () => {
    // No Holyrics 2.30 deste Mac, as duas primeiras leituras depois do ShowLyrics ainda vieram sem a letra.
    const fake = fakeHolyrics({ staleReads: 10 })
    const h = setup(fake, { isPlaying: true })
    await flush(3000)
    await goTo(h, 9)
    expect(fake.gotos()).toEqual([0, 1])
  })

  it('sem o song_id na apresentação, vale o nome que começa com o título', async () => {
    const fake = fakeHolyrics({ noSongId: true })
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    await goTo(h, 9)
    expect(fake.gotos()).toEqual([1])
  })

  it('a apresentação ainda não trocou logo depois do ShowLyrics: lê de novo e guarda os slides da letra aberta', async () => {
    const fake = fakeHolyrics({ staleReads: 1 })
    const h = setup(fake, { isPlaying: true })
    await flush(600)
    expect(fake.of('GetCurrentPresentation').filter((c) => (c.body as { include_slides?: boolean }).include_slides)).toHaveLength(2)
    await goTo(h, 9)
    expect(fake.gotos()).toEqual([0, 1])
  })
})

// Revisão, achado 8: a leitura que estourava o prazo levava todo Verso pro primeiro slide de verso.
describe('useHolyricsFollow: sem os slides na abertura', () => {
  const descriptions = [{ name: 'Estrofe', aliases: ['Verse'] }, { name: 'Coro', aliases: [] }]

  it('a leitura depois do ShowLyrics que estoura o prazo é lida de novo, e as seções vão pelo índice', async () => {
    const fake = fakeHolyrics({ hangReads: 1, descriptions })
    const h = setup(fake, { isPlaying: true })
    await flush(2000)
    await goTo(h, 9)
    await goTo(h, 49)
    expect(fake.gotos()).toEqual([0, 1, 4])
    expect(fake.of('ActionGoToSlideDescription')).toHaveLength(0)
  })

  it('sem slides na abertura, a conferência da seção pede os slides e, vindo, vai pelo índice', async () => {
    const fake = fakeHolyrics({ staleReads: 12, descriptions })
    const h = setup(fake, { isPlaying: true })
    await flush(3500)
    await goTo(h, 9)
    expect(fake.gotos()).toEqual([0, 1])
    expect(fake.of('ActionGoToSlideDescription')).toHaveLength(0)
  })

  it('no caminho pelo nome da descrição, só a 1ª vez de cada tipo manda', async () => {
    const fake = fakeHolyrics({ slides: null, descriptions })
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    for (const s of [9, 29, 49, 69]) await goTo(h, s)
    expect(fake.of('ActionGoToSlideDescription').map((c) => c.body)).toEqual([{ name: 'Estrofe' }, { name: 'Coro' }])
  })
})

// Revisão, achado 9: digitar o código com a música tocando gastava a abertura com o código pela metade.
describe('useHolyricsFollow: endereço, código ou a chave mudando', () => {
  it('outro endereço ou código (outro canal) abre a letra de novo com ele', async () => {
    const half = fakeHolyrics()
    half.call.mockImplementation(async (a: HolyricsAction) => { half.calls.push({ a, body: undefined }); return { ok: false, error: 'codigo' } })
    const full = fakeHolyrics()
    const input: HolyricsFollowInput = { enabled: true, songId: 'a', songName: 'Música Teste', isPlaying: true, position: () => 0, markers: MARKERS }
    const hook = renderHook((p: { call: typeof half.call }) => useHolyricsFollow(input, p.call), { initialProps: { call: half.call } })
    await flush(0)
    expect(half.of('SearchLyrics')).toHaveLength(1)
    hook.rerender({ call: full.call })
    await flush(0)
    expect(full.of('ShowLyrics').map((c) => c.body)).toEqual([{ id: '1795' }])
  })

  it('desligar e ligar de novo com a música tocando abre a letra de novo', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    h.set({ enabled: false })
    await flush(300)
    h.set({ enabled: true })
    await flush(0)
    expect(fake.of('SearchLyrics')).toHaveLength(2)
  })
})

// Ajuste depois do teste do dono (2026-11-29): a tela vazia do Holyrics (o Esc) reabre a letra.
describe('useHolyricsFollow: tela vazia no Holyrics', () => {
  const shows = (fake: ReturnType<typeof fakeHolyrics>) => fake.of('ShowLyrics').map((c) => c.body)

  it('Esc e PLAY de novo: reabre a letra já achada direto no slide da seção atual', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    await goTo(h, 29)
    expect(fake.gotos()).toEqual([3])
    h.set({ isPlaying: false })
    fake.esc()
    await flush(300)
    h.set({ isPlaying: true })
    await flush(1000)
    expect(shows(fake)).toEqual([{ id: '1795' }, { id: '1795', initial_index: 3 }])
    expect(fake.of('SearchLyrics')).toHaveLength(1)
    expect(fake.gotos()).toEqual([3])
  })

  it('Holyrics que ignora o initial_index: depois de reabrir, vai pro slide da seção', async () => {
    const fake = fakeHolyrics({ ignoreInitialIndex: true })
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    await goTo(h, 29)
    h.set({ isPlaying: false })
    fake.esc()
    h.set({ isPlaying: true })
    await flush(1000)
    expect(fake.gotos()).toEqual([3, 3])
  })

  it('Esc no meio da música: a seção nova reabre a letra no slide dela', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    await goTo(h, 9)
    fake.esc()
    await goTo(h, 29)
    await flush(1000)
    expect(shows(fake)).toEqual([{ id: '1795' }, { id: '1795', initial_index: 3 }])
    await goTo(h, 49)
    expect(fake.gotos()).toEqual([1, 4])
  })

  it('com versículo, aviso ou outra música na tela: nem o PLAY nem a seção nova mexem', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    await goTo(h, 9)
    fake.showOther({ type: 'verse' })
    h.set({ isPlaying: false })
    await flush(300)
    h.set({ isPlaying: true })
    await flush(500)
    await goTo(h, 29)
    fake.showOther({ type: 'song', song_id: '555' })
    await goTo(h, 49)
    expect(shows(fake)).toEqual([{ id: '1795' }])
    expect(fake.gotos()).toEqual([1])
  })

  it('com a letra desta música na tela, pausar e dar PLAY não manda nada novo', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    await goTo(h, 29)
    h.set({ isPlaying: false })
    await flush(300)
    h.set({ isPlaying: true })
    await flush(1000)
    expect(shows(fake)).toEqual([{ id: '1795' }])
    expect(fake.gotos()).toEqual([3])
    expect(fake.of('SearchLyrics')).toHaveLength(1)
  })

  it('a letra que não estava no Holyrics: com a tela vazia no PLAY, busca de novo e abre se apareceu', async () => {
    const fake = fakeHolyrics({ results: [] })
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    await goTo(h, 29)
    expect(shows(fake)).toEqual([])
    h.set({ isPlaying: false })
    await flush(300)
    fake.call.mockClear()
    const later = fakeHolyrics()
    fake.call.mockImplementation(later.call)
    h.set({ isPlaying: true })
    await flush(1000)
    expect(later.of('SearchLyrics').map((c) => c.body)).toEqual([{ text: 'Música Teste' }])
    // Sem os slides ainda, abre no começo e, com eles lidos, vai pro slide da seção.
    expect(later.of('ShowLyrics').map((c) => c.body)).toEqual([{ id: '1795' }])
    expect(later.gotos()).toEqual([3])
  })

  it('desligado, nada (nem a leitura da tela)', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    h.set({ isPlaying: false, enabled: false })
    fake.esc()
    const before = fake.calls.length
    h.set({ isPlaying: true })
    await goTo(h, 29)
    expect(fake.calls.length).toBe(before)
  })
})

// A letra no tempo do playback (2026-11-29): a LRC da música casada com os slides, frase por frase.
describe('useHolyricsFollow: a letra no tempo do playback', () => {
  // Frases sintéticas casando com os slides do fake (título, a1, a2, refrão, b1, b2, b3, refrão, c1..c6, refrão, vazio).
  const LRC = [
    '[00:05.00]linha a1', '[00:08.00]linha a2', '[00:12.00]refrão x', '[00:14.00]refrão y', '[00:18.00]linha b1',
    '[00:21.00]linha b2', '[00:24.00]linha b3', '[00:28.00]refrão x', '[00:31.00]linha c1', '[00:40.00]refrão x',
  ].join('\n')

  it('com a LRC casando, cada frase vai pro slide dela 1 s antes, só quando muda; o refrão repetido segue em frente', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true, lyricsSynced: LRC })
    await flush(0)
    for (const s of [0, 3.9, 4, 7, 11, 13, 17, 20, 23, 27, 30, 39]) await goTo(h, s)
    expect(fake.gotos()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 14])
  })

  it('LOOP ou pulo pra trás recalculam pela posição', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true, lyricsSynced: LRC })
    await flush(0)
    for (const s of [4, 7, 11, 17, 20]) await goTo(h, s)
    expect(fake.gotos()).toEqual([1, 2, 3, 4, 5])
    await goTo(h, 4.5)
    expect(fake.gotos()).toEqual([1, 2, 3, 4, 5, 1])
  })

  it('com menos de 60% das frases casando, vale o modo pelas seções', async () => {
    const pouco = ['[00:05.00]linha a1', '[00:06.00]nada a ver um', '[00:07.00]nada a ver dois', '[00:08.00]nada a ver tres'].join('\n')
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true, lyricsSynced: pouco })
    await flush(0)
    for (const s of [4, 9, 29]) await goTo(h, s)
    expect(fake.gotos()).toEqual([0, 1, 3])
  })

  it('Esc e PLAY no modo pelo tempo: reabre a letra no slide da frase de agora', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true, lyricsSynced: LRC })
    await flush(0)
    for (const s of [4, 7, 11, 17, 20]) await goTo(h, s)
    h.set({ isPlaying: false })
    fake.esc()
    h.set({ isPlaying: true })
    await flush(1000)
    expect(fake.of('ShowLyrics').map((c) => c.body)).toEqual([{ id: '1795' }, { id: '1795', initial_index: 5 }])
    expect(fake.gotos()).toEqual([1, 2, 3, 4, 5])
  })

  it('pausa e PLAY sem Esc: nada novo', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true, lyricsSynced: LRC })
    await flush(0)
    for (const s of [4, 7]) await goTo(h, s)
    h.set({ isPlaying: false })
    await flush(300)
    h.set({ isPlaying: true })
    await flush(1000)
    expect(fake.of('ShowLyrics')).toHaveLength(1)
    expect(fake.gotos()).toEqual([1, 2])
  })
})

// Rodada 1 da v1.4.29 (revisão, Important): depois de um pulo ou LOOP, aparecia o slide da frase de
// antes do pulo (a última frase da gravação antes da posição, que é da seção anterior).
describe('useHolyricsFollow: pulo e LOOP no modo pelo tempo', () => {
  // Seções e frases alinhadas: a voz entra 1 s ou 2 s depois do começo de cada seção.
  const SECOES = [
    { time: 10, name: 'Verso' }, { time: 30, name: 'Refrão' }, { time: 45, name: 'Verso 2' }, { time: 60, name: 'Refrão' }, { time: 70, name: 'Ponte' },
  ]
  const LRC = [
    '[00:12.00]linha a1', '[00:20.00]linha a2', '[00:31.00]refrão x', '[00:33.00]refrão y', '[00:46.00]linha b1',
    '[00:50.00]linha b2', '[00:55.00]linha b3', '[00:61.00]refrão x', '[01:12.00]linha c1', '[01:20.00]linha c2',
  ].join('\n')
  const abrir = async (extra: Partial<HolyricsFollowInput> = {}) => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true, markers: SECOES, lyricsSynced: LRC, ...extra })
    await flush(0)
    return { fake, h }
  }

  it('reprodução normal, sem pulo: as mesmas trocas de antes', async () => {
    const { fake, h } = await abrir()
    for (let s = 0; s <= 85; s++) await goTo(h, s)
    expect(fake.gotos()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
  })

  it('LOOP armado no Refrão: na volta, a frase do pré-refrão de antes não vai pra tela', async () => {
    const { fake, h } = await abrir()
    for (const s of [11, 19, 30, 32, 40]) await goTo(h, s)
    expect(fake.gotos()).toEqual([1, 2, 3])
    h.set({ armed: true })
    await goTo(h, 44.9)
    await goTo(h, 30)
    await goTo(h, 30.5)
    await goTo(h, 31.2)
    expect(fake.gotos()).toEqual([1, 2, 3])
  })

  it('pulo agendado do Verso 2 pra Ponte: na chegada, a frase do 2º refrão não vai pra tela; a 1ª da Ponte vai, 1 s antes', async () => {
    const { fake, h } = await abrir()
    for (const s of [11, 19, 30, 45, 49]) await goTo(h, s)
    expect(fake.gotos()).toEqual([1, 2, 3, 4, 5])
    await goTo(h, 70)
    await goTo(h, 70.5)
    expect(fake.gotos()).toEqual([1, 2, 3, 4, 5])
    await goTo(h, 71)
    expect(fake.gotos()).toEqual([1, 2, 3, 4, 5, 8])
  })

  it('seção que começa antes da 1ª frase: até a voz entrar, a tela fica como estava', async () => {
    const { fake, h } = await abrir()
    await goTo(h, 70)
    await goTo(h, 70.9)
    expect(fake.gotos()).toEqual([])
    await goTo(h, 71)
    expect(fake.gotos()).toEqual([8])
  })

  // Rodada 1, Minor trazido pelo coordenador: o Esc pro pastor falar com o playback tocando não pode
  // ser desfeito pela frase seguinte; a letra volta só na próxima seção ou no próximo PLAY.
  it('Esc no meio da seção: a frase seguinte não reabre; a 1ª frase da próxima seção reabre nela', async () => {
    const { fake, h } = await abrir()
    for (const s of [11, 19, 30, 45]) await goTo(h, s)
    expect(fake.gotos()).toEqual([1, 2, 3, 4])
    fake.esc()
    await goTo(h, 49)
    await goTo(h, 54)
    await flush(1000)
    expect(fake.of('ShowLyrics').map((c) => c.body)).toEqual([{ id: '1795' }])
    expect(fake.gotos()).toEqual([1, 2, 3, 4])
    await goTo(h, 60)
    await flush(1000)
    expect(fake.of('ShowLyrics').map((c) => c.body)).toEqual([{ id: '1795' }, { id: '1795', initial_index: 7 }])
  })

  // Rodada 2: a 1ª frase com anacruse vem marcada um pouco antes do tempo forte (a seção fica no compasso).
  const ANACRUSE = [
    '[00:12.00]linha a1', '[00:20.00]linha a2', '[00:29.80]refrão x', '[00:33.80]refrão y', '[00:46.00]linha b1',
    '[00:50.00]linha b2', '[00:55.00]linha b3', '[00:59.80]refrão x', '[01:09.80]linha c1', '[01:20.00]linha c2',
  ].join('\n')

  it('LOOP no Refrão com a 1ª frase em 29,8 s e a seção em 30 s manda o slide do refrão na volta', async () => {
    const { fake, h } = await abrir({ lyricsSynced: ANACRUSE })
    for (const s of [11, 19, 29, 40]) await goTo(h, s)
    expect(fake.gotos()).toEqual([1, 2, 3])
    // O operador passou na mão pro slide seguinte; o LOOP armado volta pro começo do Refrão.
    fake.setSlide(4)
    h.set({ armed: true })
    await goTo(h, 44.9)
    await goTo(h, 30)
    expect(fake.gotos()).toEqual([1, 2, 3, 3])
  })

  it('pulo pra Ponte com anacruse: a 1ª frase da Ponte vai pra tela na chegada', async () => {
    const { fake, h } = await abrir({ lyricsSynced: ANACRUSE })
    for (const s of [11, 19, 29, 45, 49]) await goTo(h, s)
    expect(fake.gotos()).toEqual([1, 2, 3, 4, 5])
    await goTo(h, 70)
    expect(fake.gotos()).toEqual([1, 2, 3, 4, 5, 8])
  })

  it('tela vazia: a frase com anacruse da próxima seção, mandada ainda na seção de antes, já reabre', async () => {
    const { fake, h } = await abrir({ lyricsSynced: ANACRUSE })
    await goTo(h, 11)
    expect(fake.gotos()).toEqual([1])
    fake.esc()
    await goTo(h, 19)
    await flush(1000)
    expect(fake.of('ShowLyrics')).toHaveLength(1)
    await goTo(h, 28.8)
    await flush(1000)
    expect(fake.of('ShowLyrics').map((c) => c.body)).toEqual([{ id: '1795' }, { id: '1795', initial_index: 3 }])
  })

  it('sem seções marcadas, fica como antes (a última frase antes da posição)', async () => {
    const { fake, h } = await abrir({ markers: [] })
    await goTo(h, 70)
    // O refrão de 61 s, no 1º dos slides iguais (nada foi mandado antes).
    expect(fake.gotos()).toEqual([3])
  })
})

// Ruling holyrics-f9 (rodada 2 da v1.4.29): com o F9 (tela vazia, slide_type "blank"), o F10 (tela
// preta, "black") ou o fundo ("wallpaper"), o app não troca o slide; a próxima troca tenta de novo.
describe('useHolyricsFollow: F9, F10 e o fundo no Holyrics', () => {
  const LRC = ['[00:12.00]linha a1', '[00:20.00]linha a2', '[00:31.00]refrão x', '[00:46.00]linha b1'].join('\n')
  const SECOES = [{ time: 10, name: 'Verso' }, { time: 30, name: 'Refrão' }, { time: 45, name: 'Verso 2' }]
  const reads = (fake: ReturnType<typeof fakeHolyrics>) => fake.of('GetCurrentPresentation').length

  it('modo pelo tempo com a tela vazia do F9: a troca não manda nada e não repete a leitura no tique seguinte', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { isPlaying: true, markers: SECOES, lyricsSynced: LRC })
    await flush(0)
    await goTo(h, 11)
    expect(fake.gotos()).toEqual([1])
    fake.setSlideType('blank')
    await goTo(h, 19)
    const depois = reads(fake)
    for (const s of [19.5, 20, 25]) await goTo(h, s)
    expect(reads(fake)).toBe(depois)
    await goTo(h, 30)
    expect(reads(fake)).toBe(depois + 1)
    expect(fake.gotos()).toEqual([1])
    fake.setSlideType('default')
    await goTo(h, 45)
    expect(fake.gotos()).toEqual([1, 4])
  })

  it('com default ou sem slide_type (Holyrics antigo), manda como antes', async () => {
    for (const tipo of ['default', undefined]) {
      const fake = fakeHolyrics()
      fake.setSlideType(tipo)
      const h = setup(fake, { isPlaying: true, markers: SECOES, lyricsSynced: LRC })
      await flush(0)
      for (const s of [11, 19, 30, 45]) await goTo(h, s)
      expect(fake.gotos()).toEqual([1, 2, 3, 4])
    }
  })

  it('modo pelas seções com a tela preta do F10 ou o fundo: a seção nova não manda o slide', async () => {
    for (const tipo of ['black', 'wallpaper']) {
      const fake = fakeHolyrics()
      const h = setup(fake, { isPlaying: true })
      await flush(0)
      await goTo(h, 9)
      fake.setSlideType(tipo)
      await goTo(h, 29)
      const depois = reads(fake)
      await goTo(h, 35)
      expect(reads(fake)).toBe(depois)
      fake.setSlideType(undefined)
      await goTo(h, 49)
      expect(fake.gotos()).toEqual([1, 4])
    }
  })
})

describe('useHolyricsFollow: o Holyrics que falha nunca segura o palco', () => {
  it('pedido que nunca responde não segura o envio seguinte: no prazo, o próximo sai', async () => {
    const fake = fakeHolyrics({ hang: (a, body) => a === 'ActionGoToIndex' && (body as { index: number }).index === 1 })
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    await goTo(h, 9)
    expect(fake.gotos()).toEqual([1])
    await goTo(h, 29)
    expect(fake.gotos()).toEqual([1])
    await flush(1500)
    expect(fake.gotos()).toEqual([1, 3])
  })

  it('pedido que lança não quebra o gancho: vai pro estado das Configurações e a próxima música abre', async () => {
    const fake = fakeHolyrics({ throwOn: 'SearchLyrics' })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const h = setup(fake, { isPlaying: true })
    await flush(0)
    await goTo(h, 9)
    expect(getHolyricsStatus()).toEqual({ ok: false, text: 'O Holyrics não respondeu nesse endereço. Confira se ele está aberto e com o API Server ligado.' })
    expect(warn).toHaveBeenCalled()
    const before = fake.of('SearchLyrics').length
    h.set({ songId: 'b' })
    await flush(0)
    expect(fake.of('SearchLyrics')).toHaveLength(before + 1)
  })

  it('o erro vai pro console sem o código de acesso, mesmo quando o canal devolve a mensagem com ele', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const bridge = vi.fn(async (i: { token: string }) => { throw new Error(`falhou com token=${i.token}`) })
    const call = holyricsCallVia(bridge as never, { enabled: true, address: '127.0.0.1:8091', token: 'segredo-123' })
    renderHook(() => useHolyricsFollow({ enabled: true, songId: 'a', songName: 'Música Teste', isPlaying: true, position: () => 0, markers: MARKERS }, call))
    await flush(0)
    expect(warn).toHaveBeenCalled()
    expect(JSON.stringify(warn.mock.calls)).not.toContain('segredo-123')
  })

  it('o Holyrics respondendo deixa "Conectado" no estado das Configurações', async () => {
    const fake = fakeHolyrics()
    setup(fake, { isPlaying: true })
    await flush(0)
    expect(getHolyricsStatus()).toEqual({ ok: true, text: 'Conectado ao Holyrics.' })
  })

  it('desligado, parado ou na pré-contagem: nada', async () => {
    const fake = fakeHolyrics()
    const h = setup(fake, { enabled: false, isPlaying: true })
    for (const s of [0, 9, 29]) await goTo(h, s)
    h.set({ enabled: true, isPlaying: false })
    for (const s of [40, 49]) await goTo(h, s)
    expect(fake.calls).toHaveLength(0)
  })
})
