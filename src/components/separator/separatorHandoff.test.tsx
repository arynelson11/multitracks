// @vitest-environment jsdom
import type React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { OPEN_ERROR_TEXT, OPEN_MISSING_TEXT, OPEN_QUOTA_TEXT, type StageSeparationOpen, type StemStore } from '../../lib/separation/stageHandoff'
import { FakeAudioContext, resetWaves, savedSeparation } from './separatorTestKit'

const h = vi.hoisted(() => ({
  lib: { separations: [] as unknown[], saveSeparation: vi.fn<(d: unknown) => Promise<string | null>>(async () => 'sep_new'), deleteSeparation: vi.fn(), getSeparation: vi.fn(), isLoading: false },
  livre: { isLivre: false, canOpen: true, requestLimit: vi.fn(), noteSongOpened: vi.fn(), limit: null as string | null, closeLimit: vi.fn() },
  auth: { isAdmin: true, userPlan: 'essencial_mensal' },
}))
vi.mock('wavesurfer.js', async () => (await import('./separatorTestKit')).wavesurferModule())
vi.mock('../../lib/syncedTrackPlayer', async () => (await import('./separatorTestKit')).syncedPlayerModule())
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, userPlan: h.auth.userPlan, isAdmin: h.auth.isAdmin, loading: false }) }))
vi.mock('../../hooks/useSeparationLibrary', () => ({ useSeparationLibrary: () => h.lib }))
vi.mock('../../hooks/useLivre', () => ({
  useLivre: () => ({
    isLivre: h.livre.isLivre, stage: { used: 3, limit: 3 }, canOpenSong: () => h.livre.canOpen, canOpenNewSong: () => h.livre.canOpen,
    noteSongOpened: h.livre.noteSongOpened, live: { remainingMs: Infinity, limitMs: null }, canStartLive: () => true,
    limit: h.livre.limit, requestLimit: h.livre.requestLimit, closeLimit: h.livre.closeLimit,
  }),
}))
vi.mock('../../lib/r2', () => ({ uploadToR2: vi.fn(async () => ({ url: 'https://r2/temp.mp3' })) }))
// Sem o cliente do Supabase: o contador do mês do Livre (fetchMonthlyQuota) lê nulo e a separação segue.
vi.mock('../../lib/supabase', () => ({ getAuthHeaders: async () => ({}), supabase: null }))
vi.mock('../GuidedTour', () => ({ GuidedTour: () => null }))
// Os Planos abertos ficam marcados na página (pra provar que nunca abrem atrás de uma janela), com o fechar deles.
vi.mock('../PricingModal', () => ({
  PricingModal: ({ isOpen, onClose, hideOffer }: { isOpen: boolean; onClose(): void; hideOffer?: boolean }) => (isOpen ? (
    <div data-pricing-open="" data-hide-offer={String(!!hideOffer)}><button type="button" onClick={onClose}>Fechar os planos</button></div>
  ) : null),
}))
vi.mock('../livre/AdSlot', () => ({ AdSlot: () => null }))
// A tela de limite só aparece com o limite pedido (h.livre.limit); o "Ver os planos" dela chama o onSeePlans.
vi.mock('../livre/LimitGate', () => ({ LimitGate: (p: { onSeePlans(): void }) => <button type="button" onClick={p.onSeePlans}>Ver os planos</button> }))

import { SeparatorStudio } from '../SeparatorStudio'

type FetchFn = (url: string) => Promise<unknown>
let route: FetchFn
const okJson = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
const okAudio = (name: string) => ({ ok: true, status: 200, blob: async () => new Blob([name], { type: 'audio/wav' }) })

beforeEach(() => {
  resetWaves()
  h.lib.saveSeparation.mockReset()
  h.lib.saveSeparation.mockResolvedValue('sep_new')
  h.lib.separations = []
  h.livre.isLivre = false
  h.livre.canOpen = true
  h.livre.requestLimit.mockReset()
  h.livre.noteSongOpened.mockReset()
  h.livre.limit = null
  h.livre.closeLimit.mockReset()
  h.auth.isAdmin = true
  h.auth.userPlan = 'essencial_mensal'
  localStorage.setItem('sep_tour_seen', '1')
  ;(window as unknown as { AudioContext: unknown }).AudioContext = FakeAudioContext
  window.requestAnimationFrame = ((cb: FrameRequestCallback) => setTimeout(() => cb(0), 16) as unknown as number)
  window.cancelAnimationFrame = ((id: number) => clearTimeout(id)) as typeof window.cancelAnimationFrame
  route = async (url: string) => okAudio(url)
  vi.stubGlobal('fetch', vi.fn((url: string) => route(String(url))))
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

const flush = async (ms = 0) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)) }) }

// O aparelho falso (Ruling SEP-memoria, manutenção 2026-11-27): as faixas descem direto pra ele.
let disk: Map<string, File>
let stemStore: StemStore & { put: ReturnType<typeof vi.fn>; discard: ReturnType<typeof vi.fn> }
beforeEach(() => {
  disk = new Map()
  let n = 0
  stemStore = {
    put: vi.fn(async (file: File) => { const id = `st${++n}`; disk.set(id, file); return id }),
    discard: vi.fn(async (ids: readonly string[]) => { for (const id of ids) disk.delete(id) }),
  }
})

function mount(over: Partial<React.ComponentProps<typeof SeparatorStudio>> = {}) {
  const onOpenOnStage = vi.fn<(o: StageSeparationOpen) => void>()
  // A conta, o plano e o papel vêm do App (1b, sem useAuth no Separador); o mock do useAuth fica pros Planos.
  const utils = render(<SeparatorStudio onClose={vi.fn()} stageBusy={{ isPlaying: false, isCountingIn: false }} userId="u1" userPlan={h.auth.userPlan} isAdmin={h.auth.isAdmin} stageAvailable onOpenOnStage={onOpenOnStage} stemStore={stemStore} {...over} />)
  return { onOpenOnStage, ...utils }
}

/** Separa um arquivo de verdade pelo fluxo do Separador, com a IA respondendo pelo fetch falso. */
async function separateNew() {
  vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 5 })
  route = async (url: string) => {
    if (url.includes('/api/separate-audio')) return okJson({ prediction: { id: 'p1', status: 'starting' } })
    if (url.includes('/api/check-separation')) return okJson({ prediction: { status: 'succeeded', output: { vocals: 'https://ia/v.wav', drums: 'https://ia/d.wav' } } })
    if (url.includes('/api/upload-stem-from-url')) return okJson({ url: `https://r2/hosted_${Math.random().toString(36).slice(2, 6)}.wav` })
    return okAudio(url)
  }
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [new File(['a'], 'Louvor Novo.mp3', { type: 'audio/mpeg' })] } })
  fireEvent.click(screen.getByRole('button', { name: /Vocais, Instrumental/ }))
  await act(async () => { await vi.advanceTimersByTimeAsync(4500) })
  await act(async () => { await vi.advanceTimersByTimeAsync(100) })
}

describe('Separador entregando a separação pro palco', () => {
  it('separação nova com o palco disponível baixa as faixas e chama onOpenOnStage com justSeparated', async () => {
    const { onOpenOnStage } = mount()
    await separateNew()
    expect(h.lib.saveSeparation).toHaveBeenCalledTimes(1)
    expect(onOpenOnStage).toHaveBeenCalledTimes(1)
    const o = onOpenOnStage.mock.calls[0][0]
    expect(o.justSeparated).toBe(true)
    expect(o.sep).toMatchObject({ id: 'sep_new', songName: 'Louvor Novo' })
    expect(typeof o.sep.createdAt).toBe('number')
    // Só a id e o nome vão pro App: as faixas já estão no aparelho.
    expect(o.stems?.map((st) => st.name)).toEqual(['Vocais.wav', 'Bateria.wav'])
    expect(o.stems?.map((st) => disk.get(st.id)?.name)).toEqual(['Vocais.wav', 'Bateria.wav'])
    // O player de reserva nunca apareceu.
    expect(document.querySelector('[data-separator-player]')).toBeNull()
  })

  it('separação nova sem registro salvo abre no player do Separador', async () => {
    h.lib.saveSeparation.mockResolvedValue(null)
    const { onOpenOnStage } = mount()
    await separateNew()
    expect(onOpenOnStage).not.toHaveBeenCalled()
    expect(document.querySelector('[data-separator-player]')).toBeTruthy()
  })

  it('sem stageAvailable a separação abre no player do Separador, como hoje', async () => {
    h.lib.separations = [savedSeparation()]
    const { onOpenOnStage } = mount({ stageAvailable: false })
    fireEvent.click(document.querySelector('[data-separation-id="sep_1"]')!)
    await flush(5)
    expect(onOpenOnStage).not.toHaveBeenCalled()
    expect(document.querySelector('[data-separator-player]')).toBeTruthy()
  })

  it('separação já no repertório: onOpenOnStage com stems nulo e o App só pula', async () => {
    const sep = savedSeparation()
    h.lib.separations = [sep]
    const fetchSpy = vi.mocked(fetch)
    const { onOpenOnStage } = mount({ stageSeparationIds: new Set(['sep_1']) })
    fetchSpy.mockClear()
    fireEvent.click(document.querySelector('[data-separation-id="sep_1"]')!)
    expect(onOpenOnStage).toHaveBeenCalledWith({ sep, stems: null, justSeparated: false })
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(stemStore.put).not.toHaveBeenCalled()
  })

  it('reabrir de Minhas separações baixa as faixas remotas e entrega sem justSeparated', async () => {
    h.lib.separations = [savedSeparation()]
    const { onOpenOnStage } = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(screen.getByText('Abrindo no palco')).toBeTruthy()
    await flush(5)
    expect(onOpenOnStage).toHaveBeenCalledTimes(1)
    expect(onOpenOnStage.mock.calls[0][0].justSeparated).toBe(false)
    expect(onOpenOnStage.mock.calls[0][0].stems).toHaveLength(3)
    expect(disk.size).toBe(3)
  })

  it('erro ao baixar mostra a frase e Tentar de novo, sem chamar onOpenOnStage', async () => {
    h.lib.separations = [savedSeparation()]
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})
    let n = 0
    route = async (url: string) => { if (++n === 2) throw new TypeError('Failed to fetch'); return okAudio(url) }
    const { onOpenOnStage } = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    await flush(5)
    expect(screen.getByRole('alert').textContent).toBe(OPEN_ERROR_TEXT)
    expect(onOpenOnStage).not.toHaveBeenCalled()
    expect(alertSpy).not.toHaveBeenCalled()
    // Tudo ou nada: a faixa que já tinha descido sai do aparelho.
    expect(stemStore.discard).toHaveBeenCalledWith(['st1'])
    expect(disk.size).toBe(0)
    route = async (url: string) => okAudio(url)
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await flush(5)
    expect(onOpenOnStage).toHaveBeenCalledTimes(1)
  })

  it('M2: disco cheio ao gravar a faixa mostra a frase do espaço e o Abrir aqui no Separador', async () => {
    h.lib.separations = [savedSeparation()]
    stemStore.put.mockImplementationOnce(async (file: File) => { disk.set('st1', file); return 'st1' })
    stemStore.put.mockImplementationOnce(async () => { throw new DOMException('cheio', 'QuotaExceededError') })
    const { onOpenOnStage } = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    await flush(5)
    expect(screen.getByRole('alert').textContent).toBe(OPEN_QUOTA_TEXT)
    expect(screen.getByRole('button', { name: 'Abrir aqui no Separador' })).toBeTruthy()
    expect(onOpenOnStage).not.toHaveBeenCalled()
    expect(disk.size).toBe(0)
  })

  it('M3: tirar as faixas que falha não vira erro solto (fica no console)', async () => {
    h.lib.separations = [savedSeparation()]
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    // O descarte devolve uma promessa que anota se alguém tratou a falha (o .catch do Separador). Sem o
    // .catch, ninguém trata: o ouvinte de unhandledRejection não pega nada neste ambiente (re-revisão).
    let tratada = false
    const falha = new DOMException('disco', 'UnknownError')
    const descarte = {
      then: (_ok?: (v: void) => unknown, erro?: (e: unknown) => unknown) => { if (erro) { tratada = true; erro(falha) } return Promise.resolve() },
      catch: (erro: (e: unknown) => unknown) => { tratada = true; erro(falha); return Promise.resolve() },
    }
    stemStore.discard.mockReturnValue(descarte as unknown as Promise<void>)
    try {
      // Sem quem receba no palco, as faixas que desceram saem pelo descarte do Separador.
      mount({ onOpenOnStage: undefined })
      fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
      await flush(20)
      expect(stemStore.discard).toHaveBeenCalledWith(['st1', 'st2', 'st3'])
      expect(tratada).toBe(true)
      expect(err.mock.calls.some((c) => c.some((x) => x === falha))).toBe(true)
    } finally {
      err.mockRestore()
    }
  })

  it('Voltar no meio de baixar cancela', async () => {
    h.lib.separations = [savedSeparation()]
    // A 1ª faixa desce e grava; a 2ª fica presa até o Voltar.
    let release!: () => void
    let n = 0
    route = (url: string) => (++n === 1 ? Promise.resolve(okAudio(url)) : new Promise((resolve) => { release = () => resolve(okAudio(url)) }))
    const { onOpenOnStage } = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    await flush(5)
    expect(stemStore.put).toHaveBeenCalledTimes(1)
    expect(disk.size).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(document.querySelector('[data-separator-home]')).toBeTruthy()
    route = async (url: string) => okAudio(url)
    release()
    await flush(5)
    expect(onOpenOnStage).not.toHaveBeenCalled()
    // O que desceu antes do Voltar não fica no aparelho.
    expect(stemStore.discard).toHaveBeenCalledWith(['st1'])
    expect(disk.size).toBe(0)
  })

  it('sem onde gravar as faixas (stemStore), a separação abre no player do Separador', async () => {
    h.lib.separations = [savedSeparation()]
    const { onOpenOnStage } = mount({ stemStore: undefined })
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    await flush(5)
    expect(onOpenOnStage).not.toHaveBeenCalled()
    expect(document.querySelector('[data-separator-player]')).toBeTruthy()
  })

  it('abrir no palco não grava a separação com faixas vazias', async () => {
    h.lib.separations = [savedSeparation()]
    const { onOpenOnStage, unmount } = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    await flush(5)
    expect(onOpenOnStage).toHaveBeenCalled()
    unmount()
    await flush(900)
    for (const [data] of h.lib.saveSeparation.mock.calls) expect((data as { stems: unknown[] }).stems.length).toBeGreaterThan(0)
  })

  it('Livre sem vaga: a tela de limite e nada vai pro palco', async () => {
    h.auth.isAdmin = false
    h.auth.userPlan = 'free'
    h.livre.isLivre = true
    h.livre.canOpen = false
    h.lib.separations = [savedSeparation({ createdAt: Date.UTC(2026, 8, 1) })]
    const { onOpenOnStage } = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    await flush(5)
    expect(h.livre.requestLimit).toHaveBeenCalledWith('stage-songs')
    expect(onOpenOnStage).not.toHaveBeenCalled()
    h.auth.userPlan = 'essencial_mensal'
  })
})

describe('Separador de reserva: Livre, Planos e o caminho que sobra (revisão sep-2)', () => {
  const livreUser = () => { h.auth.isAdmin = false; h.auth.userPlan = 'free'; h.livre.isLivre = true }
  const openReserve = async (sep = savedSeparation()) => {
    h.lib.separations = [sep]
    const utils = mount({ stageAvailable: false })
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    await flush(5)
    expect(document.querySelector('[data-separator-player]')).toBeTruthy()
    return utils
  }

  it('sep-2 I1: no Livre, Exportar abre a tela de limite download, nunca o formulário nem os Planos por baixo', async () => {
    livreUser()
    await openReserve()
    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }))
    expect(h.livre.requestLimit).toHaveBeenCalledWith('download')
    expect(screen.queryByRole('dialog', { name: 'Publicar na Nuvem' })).toBeNull()
    expect(document.querySelector('[data-pricing-open]')).toBeNull()
  })

  it('sep-2 I1: quem paga continua abrindo o formulário de publicar pelo Exportar', async () => {
    h.auth.isAdmin = false
    await openReserve()
    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }))
    expect(screen.getByRole('dialog', { name: 'Publicar na Nuvem' })).toBeTruthy()
    expect(h.livre.requestLimit).not.toHaveBeenCalled()
  })

  it('sep-2 M1: com o palco novo, o Separador não conta a separação de mês anterior (quem conta é o palco, na chegada)', async () => {
    livreUser()
    h.lib.separations = [savedSeparation({ createdAt: Date.UTC(2026, 8, 1) })]
    const { onOpenOnStage } = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    await flush(5)
    expect(onOpenOnStage).toHaveBeenCalledTimes(1)
    expect(h.livre.noteSongOpened).not.toHaveBeenCalled()
  })

  it('sep-2 M1: erro ao baixar pro palco não gasta a vaga do Livre', async () => {
    livreUser()
    h.lib.separations = [savedSeparation({ createdAt: Date.UTC(2026, 8, 1) })]
    route = async () => { throw new TypeError('Failed to fetch') }
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    await flush(5)
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(h.livre.noteSongOpened).not.toHaveBeenCalled()
  })

  it('sep-2 M1: no Separador de reserva a separação de mês anterior conta ao abrir, como antes', async () => {
    livreUser()
    await openReserve(savedSeparation({ createdAt: Date.UTC(2026, 8, 1) }))
    expect(h.livre.noteSongOpened).toHaveBeenCalledTimes(1)
  })

  it('sep-2 I3: faixa que não baixa: "Abrir aqui no Separador" abre no player de reserva, com a frase de faixa que não existe mais pro 4xx', async () => {
    h.lib.separations = [savedSeparation()]
    let n = 0
    route = async (url: string) => (++n === 2 ? { ok: false, status: 404, blob: async () => new Blob() } : okAudio(url))
    const { onOpenOnStage } = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    await flush(5)
    expect(screen.getByRole('alert').textContent).toBe(OPEN_MISSING_TEXT)
    expect(OPEN_MISSING_TEXT).not.toBe(OPEN_ERROR_TEXT)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir aqui no Separador' }))
    await flush(5)
    expect(document.querySelector('[data-separator-player]')).toBeTruthy()
    expect(onOpenOnStage).not.toHaveBeenCalled()
    expect([...document.querySelectorAll('[data-track-id]')].map((e) => e.getAttribute('data-track-id'))).toEqual(['vocals', 'drums', 'bass'])
  })

  it('sep-2 I3: sem internet continua a frase da internet, e o Abrir aqui no Separador também está lá', async () => {
    h.lib.separations = [savedSeparation()]
    route = async () => { throw new TypeError('Failed to fetch') }
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    await flush(5)
    expect(screen.getByRole('alert').textContent).toBe(OPEN_ERROR_TEXT)
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Abrir aqui no Separador' })).toBeTruthy()
  })

  it('sep-2 I3: no Livre, abrir aqui no Separador uma separação de mês anterior conta nesse momento', async () => {
    livreUser()
    h.lib.separations = [savedSeparation({ createdAt: Date.UTC(2026, 8, 1) })]
    route = async () => { throw new TypeError('Failed to fetch') }
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    await flush(5)
    expect(h.livre.noteSongOpened).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir aqui no Separador' }))
    await flush(5)
    expect(h.livre.noteSongOpened).toHaveBeenCalledTimes(1)
  })

  it('sep-2 M7: arquivo que não é de áudio na entrada mostra a frase, sem ir pras opções', async () => {
    mount()
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'], 'cifra.pdf', { type: 'application/pdf' })] } })
    expect(screen.getByRole('alert').textContent).toBe('Esse arquivo não é de áudio.')
    expect(document.querySelector('[data-separator-home]')).toBeTruthy()
  })

  it('sep-2 M5: o passo 4 do tour de reserva não fala mais do repertório do Multitracks', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/SeparatorStudio.tsx'), 'utf8')
    expect(src).not.toMatch(/repertório do Multitracks/)
    expect(src).toContain('Tudo que você separa fica salvo aqui. Reabra quando quiser e continue de onde parou.')
  })
})

// Ruling v1426-faseB-extras (revisão da junção da v1.4.26, fora do escopo): nas telas de espera do
// Separador ("Abrindo no palco" e "Analisando Frequências") a tela de limite aparecia sem os Planos,
// e o "Ver os planos" dela não abria nada. Agora as duas têm os Planos, com o hideOffer de sempre.
describe('Separador: o "Ver os planos" da tela de limite abre os Planos também nas telas de espera', () => {
  it('na "Abrindo no palco": os Planos abrem, sem o desconto com o palco tocando atrás', async () => {
    h.livre.isLivre = true
    h.auth.isAdmin = false
    h.auth.userPlan = 'free'
    h.lib.separations = [savedSeparation()]
    route = () => new Promise(() => {})
    h.livre.limit = 'download'
    mount({ stageBusy: { isPlaying: true, isCountingIn: false } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(screen.getByText('Abrindo no palco')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ver os planos' }))
    expect(h.livre.closeLimit).toHaveBeenCalledTimes(1)
    const plans = document.querySelector('[data-pricing-open]')
    expect(plans).toBeTruthy()
    expect(plans?.getAttribute('data-hide-offer')).toBe('true')
    expect(screen.getByText('Abrindo no palco')).toBeTruthy()
  })

  // Revisão da v1.4.26, M3 (v1.4.27, item 10): antes o teste rodava como admin, e o hideOffer falso vinha
  // de não ser Livre, não da música parada. Agora monta o Livre de verdade (plano free, sem o papel de
  // admin, a opção de 4 faixas que o Livre tem) e confere os dois casos.
  // A tela de limite só aparece com a música parada (o useLivre segura o pedido tocando): os Planos
  // abrem parados e, se o palco começa a tocar atrás, o desconto sai (v1.4.27-fix, item 4, revisão do
  // motor M5: antes o teste forçava a tela de limite com o palco tocando, o que o app não faz).
  const PARADO = { isPlaying: false, isCountingIn: false }
  const livreAnalisando = async () => {
    h.livre.isLivre = true
    h.auth.isAdmin = false
    h.auth.userPlan = 'free'
    route = async (url: string) => (url.includes('/api/separate-audio') ? new Promise(() => {}) : okAudio(url))
    h.livre.limit = 'download'
    const view = mount({ stageBusy: PARADO })
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['a'], 'Louvor Novo.mp3', { type: 'audio/mpeg' })] } })
    expect(screen.queryByRole('button', { name: /Vocais, Instrumental/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Vocais, Bateria, Baixo, Outros/ }))
    await flush(5)
    expect(screen.getByText('Analisando Frequências')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ver os planos' }))
    expect(h.livre.closeLimit).toHaveBeenCalledTimes(1)
    // Como o useLivre de verdade: a tela de limite sai quando o "Ver os planos" fecha ela.
    h.livre.limit = null
    const hideOffer = () => document.querySelector('[data-pricing-open]')?.getAttribute('data-hide-offer')
    const busy = (stageBusy: { isPlaying: boolean; isCountingIn: boolean }) => view.rerender(
      <SeparatorStudio onClose={vi.fn()} stageBusy={stageBusy} userId="u1" userPlan={h.auth.userPlan} isAdmin={h.auth.isAdmin} stageAvailable onOpenOnStage={view.onOpenOnStage} stemStore={stemStore} />,
    )
    expect(screen.getByText('Analisando Frequências')).toBeTruthy()
    return { hideOffer, busy }
  }

  it('na "Analisando Frequências", no Livre: os Planos abrem com o desconto com a música parada', async () => {
    const { hideOffer } = await livreAnalisando()
    expect(hideOffer()).toBe('false')
  })

  it('na "Analisando Frequências", no Livre: o palco começa a tocar atrás (ou a pré-contagem) e o desconto sai', async () => {
    const { hideOffer, busy } = await livreAnalisando()
    expect(hideOffer()).toBe('false')
    busy({ isPlaying: true, isCountingIn: false })
    expect(hideOffer()).toBe('true')
    busy(PARADO)
    expect(hideOffer()).toBe('false')
    busy({ isPlaying: false, isCountingIn: true })
    expect(hideOffer()).toBe('true')
    expect(screen.getByText('Analisando Frequências')).toBeTruthy()
  })
})

// Revisão da v1.4.26, M2 (v1.4.27, item 9): com os Planos abertos numa tela de espera, a entrega pro
// palco fechava o Separador no meio da escolha (no computador, a frase "Abrimos o pagamento..." sumia
// junto). Agora a entrega espera: guarda a separação e chama o onOpenOnStage quando os Planos fecham.
describe('Separador: a entrega pro palco espera os Planos abertos fecharem (item 9)', () => {
  it('na "Abrindo no palco": as faixas descem com os Planos abertos, nada vai pro palco até eles fecharem', async () => {
    h.lib.separations = [savedSeparation()]
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    route = async (url: string) => { await gate; return okAudio(url) }
    h.livre.limit = 'download'
    const { onOpenOnStage } = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(screen.getByText('Abrindo no palco')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ver os planos' }))
    expect(document.querySelector('[data-pricing-open]')).toBeTruthy()
    release()
    await flush(5)
    expect(onOpenOnStage).not.toHaveBeenCalled()
    expect(document.querySelector('[data-pricing-open]')).toBeTruthy()
    expect(disk.size).toBe(3)
    fireEvent.click(screen.getByRole('button', { name: 'Fechar os planos' }))
    await flush(0)
    expect(onOpenOnStage).toHaveBeenCalledTimes(1)
    const o = onOpenOnStage.mock.calls[0][0]
    expect(o.sep.id).toBe('sep_1')
    expect(o.justSeparated).toBe(false)
    expect(o.stems?.map((st) => st.name)).toEqual(['Vocais.wav', 'Bateria.wav', 'Baixo.wav'])
    // As faixas guardadas continuam no aparelho: são da entrega.
    expect(stemStore.discard).not.toHaveBeenCalled()
  })

  it('na "Analisando Frequências": a separação termina com os Planos abertos e só vai pro palco quando eles fecham', async () => {
    h.livre.limit = 'download'
    const { onOpenOnStage } = mount()
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 5 })
    route = async (url: string) => {
      if (url.includes('/api/separate-audio')) return okJson({ prediction: { id: 'p1', status: 'starting' } })
      if (url.includes('/api/check-separation')) return okJson({ prediction: { status: 'succeeded', output: { vocals: 'https://ia/v.wav', drums: 'https://ia/d.wav' } } })
      if (url.includes('/api/upload-stem-from-url')) return okJson({ url: `https://r2/hosted_${Math.random().toString(36).slice(2, 6)}.wav` })
      return okAudio(url)
    }
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['a'], 'Louvor Novo.mp3', { type: 'audio/mpeg' })] } })
    fireEvent.click(screen.getByRole('button', { name: /Vocais, Instrumental/ }))
    await act(async () => { await vi.advanceTimersByTimeAsync(50) })
    expect(screen.getByText('Analisando Frequências')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ver os planos' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(4500) })
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(h.lib.saveSeparation).toHaveBeenCalledTimes(1)
    expect(onOpenOnStage).not.toHaveBeenCalled()
    expect(document.querySelector('[data-pricing-open]')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar os planos' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(onOpenOnStage).toHaveBeenCalledTimes(1)
    expect(onOpenOnStage.mock.calls[0][0].justSeparated).toBe(true)
  })

  it('a entrega guardada que nunca sai (o Separador fecha antes dos Planos) tira as faixas do aparelho', async () => {
    h.lib.separations = [savedSeparation()]
    h.livre.limit = 'download'
    const { onOpenOnStage, unmount } = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver os planos' }))
    await flush(5)
    expect(disk.size).toBe(3)
    unmount()
    await flush(0)
    expect(onOpenOnStage).not.toHaveBeenCalled()
    expect(stemStore.discard).toHaveBeenCalledTimes(1)
    expect(disk.size).toBe(0)
  })
})
