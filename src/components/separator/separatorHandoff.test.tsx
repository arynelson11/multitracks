// @vitest-environment jsdom
// O fluxo do Separador (plano de 2026-12-20): da lista e do andamento pra tela da separação, com as
// regras do plano em volta (cota, tela de limite, Planos, anúncio). A tela dela é uma de mentira, que
// mostra o que recebeu: as peças de verdade têm os testes delas em separation/studio.
import type React from 'react'
import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { EngineBusy } from '../../lib/livreRules'
import { readSepPrefs, writeSepPrefs } from '../../lib/separation/sepPrefs'
import type { BlockedFeature, SeparationStudioProps, StageLink } from '../separation/studio/contracts'
import type { TourStep } from '../GuidedTour'
import { savedSeparation } from './separatorTestKit'

const h = vi.hoisted(() => ({
  lib: { separations: [] as unknown[], saveSeparation: vi.fn<(d: unknown) => Promise<string | null>>(async () => 'sep_new'), deleteSeparation: vi.fn<(id: string) => Promise<boolean>>(async () => true), isLoading: false },
  livre: { isLivre: false, canOpen: true, canOpenSong: vi.fn(), requestLimit: vi.fn(), noteSongOpened: vi.fn(), limit: null as string | null, closeLimit: vi.fn(), busy: null as unknown },
  quota: vi.fn(async () => ({ usage: null as null | { used: number; resetsAt: string }, limit: 50 })),
  studio: null as unknown,
  opened: [] as unknown[],
  tour: null as unknown,
}))
vi.mock('../separation/studio/SeparationStudio', () => ({
  SeparationStudio: function FakeStudio(p: SeparationStudioProps) {
    h.studio = p
    // Cada montagem é uma separação aberta do zero.
    useEffect(() => { h.opened.push(p.source.songName) }, []) // eslint-disable-line react-hooks/exhaustive-deps
    return <div data-separation-studio="">{p.source.songName}{p.ad}</div>
  },
}))
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, userPlan: 'essencial_mensal', isAdmin: true, loading: false }) }))
vi.mock('../../hooks/useSeparationLibrary', () => ({ useSeparationLibrary: () => h.lib }))
vi.mock('../../hooks/useLivre', () => ({
  useLivre: (i: { busy: unknown }) => {
    h.livre.busy = i.busy
    return {
      isLivre: h.livre.isLivre, stage: { used: 3, limit: 3 }, canOpenSong: h.livre.canOpenSong, canOpenNewSong: () => h.livre.canOpen,
      noteSongOpened: h.livre.noteSongOpened, live: { remainingMs: Infinity, limitMs: null }, canStartLive: () => true,
      limit: h.livre.limit, requestLimit: h.livre.requestLimit, closeLimit: h.livre.closeLimit,
    }
  },
}))
vi.mock('../../lib/r2', () => ({ uploadToR2: vi.fn(async () => ({ url: 'https://r2/temp.mp3' })) }))
vi.mock('../../lib/supabase', () => ({ getAuthHeaders: async () => ({}), supabase: null }))
vi.mock('../../lib/separationUsage', async (orig) => ({ ...(await orig<typeof import('../../lib/separationUsage')>()), fetchMonthlyQuota: h.quota }))
vi.mock('../GuidedTour', () => ({ GuidedTour: (p: { steps: TourStep[]; onClose(): void }) => { h.tour = p.steps; return <button type="button" onClick={p.onClose}>Fechar o tour</button> } }))
// Os Planos abertos ficam marcados na página, com o fechar deles.
vi.mock('../PricingModal', () => ({
  PricingModal: ({ isOpen, onClose, hideOffer }: { isOpen: boolean; onClose(): void; hideOffer?: boolean }) => (isOpen ? (
    <div data-pricing-open="" data-hide-offer={String(!!hideOffer)}><button type="button" onClick={onClose}>Fechar os planos</button></div>
  ) : null),
}))
vi.mock('../livre/AdSlot', () => ({ AdSlot: (p: { placement: string; quiet: boolean; justSeparated?: boolean; onCta(): void }) => <button type="button" data-ad={p.placement} data-quiet={String(p.quiet)} data-just={String(!!p.justSeparated)} onClick={p.onCta}>Conhecer o Pro</button> }))
// A tela de limite só aparece com o limite pedido (h.livre.limit); o "Ver os planos" dela chama o onSeePlans.
vi.mock('../livre/LimitGate', () => ({ LimitGate: (p: { onSeePlans(): void }) => <button type="button" onClick={p.onSeePlans}>Ver os planos</button> }))

import { uploadToR2 } from '../../lib/r2'
import { SeparatorStudio } from '../SeparatorStudio'

type Props = React.ComponentProps<typeof SeparatorStudio>
type FetchFn = (url: string) => Promise<unknown>
let route: FetchFn
const okJson = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
const PARADO: EngineBusy = { isPlaying: false, isCountingIn: false }
/** O serviço de separação de mentira: aceita, termina na primeira consulta e o R2 guarda cada faixa. */
const separa: FetchFn = async (url) => {
  if (url.includes('/api/separate-audio')) return okJson({ prediction: { id: 'p1', status: 'starting' } })
  if (url.includes('/api/check-separation')) return okJson({ prediction: { status: 'succeeded', output: { vocals: 'https://ia/v.wav', drums: 'https://ia/d.wav' } } })
  if (url.includes('/api/upload-stem-from-url')) return okJson({ url: `https://r2/guardada_${++hosted}.wav` })
  throw new Error(`sem rota: ${url}`)
}
let hosted = 0

beforeEach(() => {
  h.lib.saveSeparation.mockReset()
  h.lib.saveSeparation.mockResolvedValue('sep_new')
  h.lib.deleteSeparation.mockReset()
  h.lib.deleteSeparation.mockResolvedValue(true)
  h.lib.separations = []
  h.livre.isLivre = false
  h.livre.canOpen = true
  h.livre.canOpenSong.mockReset()
  h.livre.canOpenSong.mockImplementation(() => h.livre.canOpen)
  h.livre.requestLimit.mockReset()
  h.livre.noteSongOpened.mockReset()
  h.livre.limit = null
  h.livre.closeLimit.mockReset()
  vi.mocked(uploadToR2).mockClear()
  h.quota.mockReset()
  h.quota.mockResolvedValue({ usage: null, limit: 50 })
  h.studio = null
  h.opened = []
  h.tour = null
  hosted = 0
  localStorage.setItem('sep_tour_seen', '1')
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null)
  route = separa
  vi.stubGlobal('fetch', vi.fn((url: string) => route(String(url))))
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const PAGO: Partial<Props> = { userPlan: 'essencial_mensal', isAdmin: false }
const LIVRE: Partial<Props> = { userPlan: 'free', isAdmin: false }
const livre = () => { h.livre.isLivre = true }

function mount(over: Partial<Props> = {}) {
  let props: Props = { onClose: vi.fn(), stageBusy: PARADO, userId: 'u1', userPlan: 'essencial_mensal', isAdmin: true, stage: null, ...over }
  const view = render(<SeparatorStudio {...props} />)
  return { ...view, props, set: (patch: Partial<Props>) => { props = { ...props, ...patch }; view.rerender(<SeparatorStudio {...props} />) } }
}

const studio = () => h.studio as SeparationStudioProps
const naTela = () => document.querySelector('[data-separation-studio]')
const naLista = () => document.querySelector('[data-separator-home]')
const planos = () => document.querySelector('[data-pricing-open]')
const abre = (id = 'sep_1') => fireEvent.click(document.querySelector(`[data-separation-id="${id}"]`)!)
const bloqueia = (f: BlockedFeature) => act(() => { studio().onBlocked(f) })
const tempo = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

/** Escolhe o arquivo e o número de faixas; a separação anda com o relógio de mentira. */
async function comeca(faixas: RegExp = /Voz, Instrumental/) {
  vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 5 })
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [new File(['a'], 'Louvor Novo.mp3', { type: 'audio/mpeg' })] } })
  fireEvent.click(screen.getByRole('button', { name: faixas }))
  await tempo(50)
}
async function separaUma(faixas?: RegExp) {
  await comeca(faixas)
  await tempo(4500)
  await tempo(100)
}

describe('a separação abre na tela dela, nunca no palco', () => {
  it('terminou de separar: grava e abre na tela dela, com os nomes de agora e o endereço guardado no R2', async () => {
    const stage: StageLink = { has: vi.fn(() => false), send: vi.fn(), update: vi.fn(), open: vi.fn() }
    mount({ stage })
    await separaUma()
    expect(naTela()).toBeTruthy()
    expect(naLista()).toBeNull()
    expect(h.lib.saveSeparation).toHaveBeenCalledTimes(1)
    const gravada = h.lib.saveSeparation.mock.calls[0][0] as { createdAt: number }
    const faixas = [
      { id: 'vocals', name: 'Voz', url: 'https://r2/guardada_1.wav', color: '#06b6d4' },
      { id: 'drums', name: 'Bateria', url: 'https://r2/guardada_2.wav', color: '#d6b08a' },
    ].map((s) => ({ ...s, color: expect.stringMatching(/^#[0-9a-f]{6}$/i) }))
    expect(gravada).toEqual({ songName: 'Louvor Novo', artist: '', bpm: '120', songKey: 'C', createdAt: expect.any(Number), stems: faixas, voiceCues: [] })
    // A mesma que foi gravada, com a id e a data dela (no Livre a data decide se é deste mês).
    expect(studio().source).toEqual({ ...gravada, id: 'sep_new' })
    expect(studio().stage).toBe(stage)
    expect(stage.send).not.toHaveBeenCalled()
    expect(stage.open).not.toHaveBeenCalled()
  })

  it('a que não gravou abre mesmo assim, sem id: quem tenta gravar de novo é a tela dela', async () => {
    for (const falha of [() => h.lib.saveSeparation.mockResolvedValue(null), () => h.lib.saveSeparation.mockRejectedValue(new Error('sem rede'))]) {
      falha()
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      const { unmount } = mount()
      await separaUma()
      expect(studio().source).toMatchObject({ id: null, songName: 'Louvor Novo' })
      // Ela grava pela mesma biblioteca.
      h.lib.saveSeparation.mockReset()
      h.lib.saveSeparation.mockResolvedValue('sep_x')
      await expect(studio().saveSeparation({ ...savedSeparation(), id: 'sep_x' })).resolves.toBe('sep_x')
      unmount()
      vi.useRealTimers()
    }
  })

  it('a faixa que não foi guardada no R2 fica com o endereço do motor, e a separação abre', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    let copias = 0
    route = async (url) => (url.includes('upload-stem-from-url') && ++copias === 1 ? { ok: false, status: 500 } : separa(url))
    mount()
    await separaUma()
    expect(studio().source.stems.map((s) => s.url)).toEqual(['https://ia/v.wav', 'https://r2/guardada_1.wav'])
  })

  it('pela lista também, esteja ela no repertório ou não e com o palco tocando ou parado; nada é baixado', () => {
    const sep = savedSeparation()
    h.lib.separations = [sep]
    const stage: StageLink = { has: () => true, send: vi.fn(), update: vi.fn(), open: vi.fn() }
    mount({ stage, stageBusy: { isPlaying: true, isCountingIn: false } })
    abre()
    expect(naTela()).toBeTruthy()
    expect(studio().source).toBe(sep)
    expect(stage.open).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('Voltar volta pra lista; abrir outra é uma tela nova', () => {
    h.lib.separations = [savedSeparation(), savedSeparation({ id: 'sep_2', songName: 'Outra' })]
    const { props } = mount()
    abre()
    act(() => { studio().onPlayingChange(true) })
    expect(h.livre.busy).toEqual({ isPlaying: true, isCountingIn: false })
    act(() => { studio().onBack() })
    expect(naLista()).toBeTruthy()
    expect(props.onClose).not.toHaveBeenCalled()
    // O que tocava lá não conta mais.
    expect(h.livre.busy).toEqual(PARADO)
    abre('sep_2')
    expect(h.opened).toEqual(['Grande é o Senhor', 'Outra'])
    // Na lista, o Voltar sai do Separador.
    act(() => { studio().onBack() })
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(props.onClose).toHaveBeenCalledTimes(1)
  })

  it('tocar aqui ou no palco atrás: os dois contam pra tela de limite, e a pré-contagem do palco também', () => {
    h.lib.separations = [savedSeparation()]
    const { set } = mount()
    abre()
    set({ stageBusy: { isPlaying: true, isCountingIn: false } })
    expect(h.livre.busy).toEqual({ isPlaying: true, isCountingIn: false })
    set({ stageBusy: { isPlaying: false, isCountingIn: true } })
    expect(h.livre.busy).toEqual({ isPlaying: false, isCountingIn: true })
    act(() => { studio().onPlayingChange(true) })
    expect(h.livre.busy).toEqual({ isPlaying: true, isCountingIn: true })
  })
})

describe('Livre: as 3 músicas do mês e o anúncio', () => {
  const OUTRO_MES = Date.UTC(2026, 8, 1)

  it('separação de mês anterior conta ao abrir; a deste mês abre de graça', () => {
    livre()
    h.lib.separations = [savedSeparation({ createdAt: OUTRO_MES }), savedSeparation({ id: 'sep_2', createdAt: Date.now() })]
    mount(LIVRE)
    abre()
    expect(h.livre.canOpenSong).toHaveBeenCalledWith('sep:sep_1', { freeThisMonth: false })
    expect(h.livre.noteSongOpened).toHaveBeenCalledTimes(1)
    expect(h.livre.noteSongOpened).toHaveBeenCalledWith('sep:sep_1', { freeThisMonth: false })
    act(() => { studio().onBack() })
    abre('sep_2')
    expect(h.livre.noteSongOpened).toHaveBeenLastCalledWith('sep:sep_2', { freeThisMonth: true })
  })

  it('sem vaga: a tela das músicas do mês, a lista fica e nada é contado', () => {
    livre()
    h.livre.canOpen = false
    h.lib.separations = [savedSeparation({ createdAt: OUTRO_MES })]
    mount(LIVRE)
    abre()
    expect(h.livre.requestLimit).toHaveBeenCalledWith('stage-songs')
    expect(naLista()).toBeTruthy()
    expect(naTela()).toBeNull()
    expect(h.livre.noteSongOpened).not.toHaveBeenCalled()
  })

  it('quem paga não passa pela conta', () => {
    h.livre.canOpen = false
    h.lib.separations = [savedSeparation({ createdAt: OUTRO_MES })]
    mount(PAGO)
    abre()
    expect(naTela()).toBeTruthy()
    expect(h.livre.noteSongOpened).not.toHaveBeenCalled()
  })

  it('o anúncio do fim: só no Livre, logo depois de separar, e some ao abrir outra; "Conhecer o Pro" abre os Planos aqui', async () => {
    livre()
    h.lib.separations = [savedSeparation()]
    const { set } = mount(LIVRE)
    await separaUma(/Voz, Bateria, Baixo, Outros/)
    // Acabou de separar: é deste mês, abre sem contar.
    expect(h.livre.noteSongOpened).not.toHaveBeenCalled()
    const ad = document.querySelector('[data-separation-studio] [data-ad="separation-done"]') as HTMLElement
    expect(ad.dataset).toMatchObject({ just: 'true', quiet: 'true' })
    set({ stageBusy: { isPlaying: true, isCountingIn: false } })
    expect((document.querySelector('[data-ad]') as HTMLElement).dataset.quiet).toBe('false')
    set({ stageBusy: PARADO })
    fireEvent.click(screen.getByRole('button', { name: 'Conhecer o Pro' }))
    expect(planos()).toBeTruthy()
    act(() => { studio().onBack() })
    abre()
    expect(studio().ad).toBeUndefined()
  })

  it('quem paga nunca vê o anúncio', async () => {
    mount(PAGO)
    await separaUma()
    expect(studio().ad).toBeUndefined()
  })
})

describe('recurso fora do plano (onBlocked)', () => {
  const abreCom = (over: Partial<Props>) => { h.lib.separations = [savedSeparation()]; const v = mount(over); abre(); return v }

  it('o que cada conta libera', () => {
    abreCom(LIVRE)
    // A voz guia e o BPM pela IA são do Livre também (plans.ts).
    expect(studio().plan).toEqual({ download: false, cloud: false, voiceGuide: true, bpmDetection: true })
    cleanup()
    abreCom(PAGO)
    expect(studio().plan).toEqual({ download: true, cloud: true, voiceGuide: true, bpmDetection: true })
    cleanup()
    abreCom({ userPlan: 'free', isAdmin: true })
    expect(studio().plan).toEqual({ download: true, cloud: true, voiceGuide: true, bpmDetection: true })
    expect(studio().isAdmin).toBe(true)
  })

  it('sep-2 I1: no Livre, baixar e salvar na nuvem pedem a tela de limite, nunca os Planos', () => {
    livre()
    abreCom(LIVRE)
    bloqueia('download')
    bloqueia('cloud')
    expect(h.livre.requestLimit.mock.calls).toEqual([['download'], ['download']])
    expect(planos()).toBeNull()
  })

  it('quem paga sem o recurso vai direto pros Planos, tocando ou não', () => {
    abreCom(PAGO)
    act(() => { studio().onPlayingChange(true) })
    bloqueia('download')
    expect(planos()).toBeTruthy()
    expect(h.livre.requestLimit).not.toHaveBeenCalled()
  })

  it('voz guia e detectar o BPM no Livre: os Planos esperam a música parar, e tocando não mostram o desconto', () => {
    livre()
    const { set } = abreCom(LIVRE)
    act(() => { studio().onPlayingChange(true) })
    bloqueia('voiceGuide')
    expect(planos()).toBeNull()
    act(() => { studio().onPlayingChange(false) })
    expect(planos()?.getAttribute('data-hide-offer')).toBe('false')
    set({ stageBusy: { isPlaying: true, isCountingIn: false } })
    expect(planos()?.getAttribute('data-hide-offer')).toBe('true')
    set({ stageBusy: PARADO })
    fireEvent.click(screen.getByRole('button', { name: 'Fechar os planos' }))
    bloqueia('bpmDetection')
    expect(planos()).toBeTruthy()
    expect(h.livre.requestLimit).not.toHaveBeenCalled()
  })
})

describe('a cota do mês', () => {
  const CHEIA = { usage: { used: 3, resetsAt: '2027-01-01T03:00:00Z' }, limit: 3 }
  const sem402: FetchFn = async (url) => (url.includes('/api/separate-audio') ? { ok: false, status: 402, json: async () => ({ error: 'Limite do mês atingido.' }) } : separa(url))

  it('o contador lido antes: o Livre vai pra tela de limite, quem paga recebe a data e os Planos; nada sobe', async () => {
    h.quota.mockResolvedValue(CHEIA)
    livre()
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})
    mount(LIVRE)
    await comeca(/Voz, Bateria, Baixo, Outros/)
    expect(h.livre.requestLimit).toHaveBeenCalledWith('separations')
    expect(alertSpy).not.toHaveBeenCalled()
    expect(planos()).toBeNull()
    expect(naLista()).toBeTruthy()
    cleanup()
    vi.useRealTimers()
    h.livre.isLivre = false
    mount(PAGO)
    await comeca()
    expect(alertSpy).toHaveBeenCalledWith('Você já usou as 3 separações deste mês. O contador volta a zero em 01/01/2027.')
    expect(planos()).toBeTruthy()
    expect(naLista()).toBeTruthy()
    expect(uploadToR2).not.toHaveBeenCalled()
    cleanup()
    vi.useRealTimers()
    // Admin não tem cota.
    h.quota.mockClear()
    mount()
    await separaUma()
    expect(h.quota).not.toHaveBeenCalled()
    expect(naTela()).toBeTruthy()
  })

  it('o 402 do servidor: o Livre vai pra tela de limite; quem paga vê a frase na lista e os Planos', async () => {
    route = sem402
    livre()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mount(LIVRE)
    await comeca(/Voz, Bateria, Baixo, Outros/)
    expect(h.livre.requestLimit).toHaveBeenCalledWith('separations')
    expect(naLista()).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    cleanup()
    vi.useRealTimers()
    h.livre.isLivre = false
    mount(PAGO)
    await comeca()
    expect(planos()).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('Limite do mês atingido.')
  })
})

describe('a entrada, o andamento e os erros', () => {
  it('sep-2 M7: arquivo que não é de áudio mostra a frase, sem ir pras opções; a próxima música limpa ela', () => {
    mount()
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'], 'cifra.pdf', { type: 'application/pdf' })] } })
    expect(screen.getByRole('alert').textContent).toBe('Esse arquivo não é de áudio.')
    expect(naLista()).toBeTruthy()
    // Solto em cima da lista, vai pras opções.
    fireEvent.drop(naLista()!, { dataTransfer: { files: [new File(['a'], 'louvor.wav', { type: 'audio/wav' })] } })
    expect(document.querySelector('[data-separator-options]')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(naLista()).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('excluir leva junto o que ela guardava no aparelho; se não excluiu, a frase aparece e nada se perde', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 5 })
    h.lib.separations = [savedSeparation()]
    mount()
    const exclui = async () => {
      writeSepPrefs('sep_1', { meter: '6/8' })
      fireEvent.click(screen.getByRole('button', { name: 'Excluir Grande é o Senhor' }))
      await tempo(400)
      fireEvent.click(screen.getByRole('button', { name: 'Toque de novo para excluir Grande é o Senhor' }))
      await tempo(10)
    }
    h.lib.deleteSeparation.mockResolvedValue(false)
    await exclui()
    expect(h.lib.deleteSeparation).toHaveBeenCalledWith('sep_1')
    expect(screen.getByRole('alert').textContent).toBe('Não deu pra excluir agora. Confira a internet e tente de novo.')
    expect(readSepPrefs('sep_1').meter).toBe('6/8')
    h.lib.deleteSeparation.mockResolvedValue(true)
    await exclui()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(readSepPrefs('sep_1').meter).toBe('4/4')
  })

  it('a excluída não volta: o click que termina de subir depois (a tela dela já fechou) não grava de novo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 5 })
    h.lib.separations = [savedSeparation(), savedSeparation({ id: 'sep_2', songName: 'Outra' })]
    mount()
    abre()
    const gravar = studio().saveSeparation
    act(() => { studio().onBack() })
    fireEvent.click(screen.getByRole('button', { name: 'Excluir Grande é o Senhor' }))
    await tempo(400)
    fireEvent.click(screen.getByRole('button', { name: 'Toque de novo para excluir Grande é o Senhor' }))
    await tempo(10)
    await expect(gravar(savedSeparation())).resolves.toBeNull()
    expect(h.lib.saveSeparation).not.toHaveBeenCalled()
    await gravar(savedSeparation({ id: 'sep_2' }))
    expect(h.lib.saveSeparation).toHaveBeenCalledTimes(1)
  })

  it('as opções são as do plano; admin nunca tem a trava do Livre', () => {
    const opcoes = (over: Partial<Props>) => {
      mount(over)
      fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(['a'], 'a.mp3', { type: 'audio/mpeg' })] } })
      const n = [...document.querySelectorAll('[data-separator-options] section button .ps-num')].map((e) => e.textContent)
      cleanup()
      return n
    }
    expect(opcoes(LIVRE)).toEqual(['4 faixas', '6 faixas'])
    expect(opcoes(PAGO)).toEqual(['2 faixas', '4 faixas', '6 faixas'])
    expect(opcoes({ userPlan: 'free', isAdmin: true })).toEqual(['2 faixas', '4 faixas', '6 faixas'])
  })

  it('a separação que falha volta pra lista com a frase no topo, sem alert', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    route = async (url) => (url.includes('/api/check-separation') ? okJson({ prediction: { status: 'failed' } }) : separa(url))
    mount()
    await separaUma()
    expect(naLista()).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('A separação não deu certo. Tente de novo.')
    expect(alertSpy).not.toHaveBeenCalled()
    expect(h.lib.saveSeparation).not.toHaveBeenCalled()
  })

  it('a internet cai no meio: a tela avisa, continua perguntando sozinha e a separação abre', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    let perguntas = 0
    route = async (url) => {
      if (!url.includes('/api/check-separation')) return separa(url)
      perguntas += 1
      if (perguntas <= 3) throw new TypeError('Failed to fetch')
      return separa(url)
    }
    mount()
    await comeca()
    await tempo(4000 * 3)
    expect(screen.getByText('Sem resposta agora. A separação continua, e esta tela volta a acompanhar sozinha.')).toBeTruthy()
    expect(naLista()).toBeNull()
    await tempo(4100)
    expect(naTela()).toBeTruthy()
    expect(studio().source.stems).toHaveLength(2)
    expect(h.lib.saveSeparation).toHaveBeenCalledTimes(1)
  })

  it('o tour da primeira vez conta a regra nova: abre na tela da Separação e vai pro culto pelo LEVAR PRO MULTITRACKS', async () => {
    localStorage.removeItem('sep_tour_seen')
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 5 })
    mount()
    expect(h.tour).toBeNull()
    await tempo(600)
    const steps = h.tour as TourStep[]
    const texto = steps.map((s) => s.body).join('\n')
    expect(texto).toContain('A IA separa a música em alguns minutos e ela abre na tela da Separação, com cada instrumento na sua faixa.')
    expect(texto).toContain('Tudo que você separa fica salvo aqui. Reabra quando quiser. Pra tocar no culto, use LEVAR PRO MULTITRACKS.')
    expect(texto).not.toMatch(/abre no palco|painel SEPARAÇÃO|stems?\b/i)
    expect(texto).not.toContain(String.fromCharCode(0x2014))
    // Os alvos continuam na tela.
    expect(steps.flatMap((s) => (s.target ? [s.target] : []))).toEqual(['sep-upload', 'sep-biblioteca'])
    for (const s of steps) if (s.target) expect(document.querySelector(`[data-tour="${s.target}"]`)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar o tour' }))
    expect(localStorage.getItem('sep_tour_seen')).toBe('1')
    expect(screen.queryByRole('button', { name: 'Fechar o tour' })).toBeNull()
  })
})

// Ruling v1426-faseB-extras e revisão da v1.4.26 (M2 e M3): a tela de limite e os Planos por cima de
// qualquer tela do Separador, e a separação que termina não fecha a escolha de quem está nos Planos.
describe('os Planos e a tela de limite por cima de qualquer tela', () => {
  it('na lista, nas opções, no andamento e na separação aberta: "Ver os planos" fecha a tela de limite e abre os Planos', async () => {
    h.livre.limit = 'download'
    h.lib.separations = [savedSeparation()]
    mount(PAGO)
    const verOsPlanos = () => {
      h.livre.closeLimit.mockClear()
      fireEvent.click(screen.getByRole('button', { name: 'Ver os planos' }))
      expect(h.livre.closeLimit).toHaveBeenCalledTimes(1)
      expect(planos()).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Fechar os planos' }))
    }
    verOsPlanos()
    abre()
    verOsPlanos()
    act(() => { studio().onBack() })
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(['a'], 'a.mp3', { type: 'audio/mpeg' })] } })
    verOsPlanos()
    route = async (url) => (url.includes('/api/separate-audio') ? new Promise(() => {}) : separa(url))
    fireEvent.click(screen.getByRole('button', { name: /Voz, Instrumental/ }))
    await act(async () => { await new Promise((r) => setTimeout(r, 5)) })
    expect(screen.getByText('Analisando Frequências')).toBeTruthy()
    verOsPlanos()
  })

  it('no andamento, no Livre: o desconto só aparece com o palco parado atrás', async () => {
    livre()
    h.livre.limit = 'download'
    route = async (url) => (url.includes('/api/separate-audio') ? new Promise(() => {}) : separa(url))
    const { set } = mount(LIVRE)
    await comeca(/Voz, Bateria, Baixo, Outros/)
    fireEvent.click(screen.getByRole('button', { name: 'Ver os planos' }))
    h.livre.limit = null
    const semDesconto = () => planos()?.getAttribute('data-hide-offer')
    set({ stageBusy: PARADO })
    expect(semDesconto()).toBe('false')
    set({ stageBusy: { isPlaying: true, isCountingIn: false } })
    expect(semDesconto()).toBe('true')
    set({ stageBusy: { isPlaying: false, isCountingIn: true } })
    expect(semDesconto()).toBe('true')
    expect(screen.getByText('Analisando Frequências')).toBeTruthy()
  })

  it('a separação termina com os Planos abertos: eles continuam (os mesmos), com a tela dela por baixo', async () => {
    h.livre.limit = 'download'
    mount(PAGO)
    await comeca()
    fireEvent.click(screen.getByRole('button', { name: 'Ver os planos' }))
    const antes = planos()
    expect(antes).toBeTruthy()
    await tempo(4600)
    expect(naTela()).toBeTruthy()
    // O mesmo nó: a escolha que a pessoa fazia neles não recomeça.
    expect(planos()).toBe(antes)
    fireEvent.click(screen.getByRole('button', { name: 'Fechar os planos' }))
    expect(naTela()).toBeTruthy()
  })
})
