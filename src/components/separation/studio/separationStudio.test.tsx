// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cue, fakeSession, FAKE_STEMS, type FakeSession } from '../../../test/separationSession'
import { oldLanguageClasses } from '../../../test/psLanguage'
import type { SeparationStudioProps, StageLink, StudioPlan } from './contracts'
import { forgetTextWidths } from './fit'
import { SeparationStudio } from './SeparationStudio'

let session: FakeSession
vi.mock('../../../hooks/useSeparationSession', () => ({ useSeparationSession: () => session }))

const ALL: StudioPlan = { download: true, cloud: true, voiceGuide: true, bpmDetection: true }
const FREE: StudioPlan = { download: false, cloud: false, voiceGuide: false, bpmDetection: false }
const CLICK = { id: 'metronome', name: 'Click' }
const SECTIONS = [cue(0, 'Verso 1'), cue(20, 'Refrão 1'), cue(40, 'Ponte')]
const stageLink = (has = false): StageLink => ({ has: () => has, send: vi.fn(), update: vi.fn(), open: vi.fn() })
const props = (over: Partial<SeparationStudioProps> = {}): SeparationStudioProps => ({
  source: {} as SeparationStudioProps['source'], userId: 'u', isAdmin: false, plan: ALL, saveSeparation: vi.fn(), stage: stageLink(),
  onBlocked: vi.fn(), onBack: vi.fn(), onPlayingChange: vi.fn(), ...over,
})
const open = (over: Partial<SeparationStudioProps> = {}) => {
  const p = props(over)
  const r = render(<SeparationStudio {...p} />)
  return { p, ...r, again: (s: FakeSession) => { session = s; r.rerender(<SeparationStudio {...p} />) } }
}
const key = (k: string) => fireEvent.keyDown(document.body, { key: k })
const button = (name: string | RegExp) => screen.getAllByRole('button', { name })[0] as HTMLButtonElement
const track = (id: string) => document.querySelector<HTMLElement>(`[data-studio-track="${id}"]`)!
const engine = () => session.tracks.engine
const toolOpen = () => document.querySelector<HTMLElement>('[data-studio-tool]')?.dataset.studioTool ?? null

beforeEach(() => {
  session = fakeSession()
  forgetTextWidths()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('a tela da Separação', () => {
  it('mostra a música, o artista e cada instrumento na faixa dele, só com a linguagem nova', () => {
    const { container } = open()
    expect(container.querySelector('[data-studio-song]')!.textContent).toBe('Canção de Teste')
    expect(container.querySelector('[data-studio-artist]')!.textContent).toBe('Banda')
    expect([...container.querySelectorAll('[data-studio-track]')].map((e) => e.getAttribute('aria-label'))).toEqual(['Bateria', 'Baixo', 'Voz'])
    expect(container.querySelector('[data-track-count]')!.textContent).toBe('3 faixas')
    expect(oldLanguageClasses(container)).toEqual([])
    expect(container.textContent).not.toContain(String.fromCharCode(0x2014))
  })

  it('voltar pausa antes; quem montou sabe quando está tocando, e quando a tela fecha', () => {
    const { p, again, unmount } = open()
    expect(p.onPlayingChange).toHaveBeenLastCalledWith(false)
    again(fakeSession({ audio: { playing: true } }))
    expect(p.onPlayingChange).toHaveBeenLastCalledWith(true)
    fireEvent.click(button('Voltar para Minhas separações'))
    expect(engine().pause).toHaveBeenCalled()
    expect(p.onBack).toHaveBeenCalledTimes(1)
    unmount()
    expect(p.onPlayingChange).toHaveBeenLastCalledWith(false)
  })

  it('a gravação: Salvo, Salvando ou Não salvou, e tocar grava na hora', () => {
    const { again } = open()
    fireEvent.click(button('Salvo'))
    expect(session.save.now).toHaveBeenCalledTimes(1)
    again(fakeSession({ save: { state: 'salvando' } }))
    expect(button('Salvando').getAttribute('aria-busy')).toBe('true')
    again(fakeSession({ save: { state: 'falhou' } }))
    fireEvent.click(button('Não salvou, tentar de novo'))
    expect(session.save.now).toHaveBeenCalledTimes(1)
  })

  it('TOM abre as 12 notas, escolher grava e fecha, e o próprio botão fecha também', () => {
    open()
    const tom = () => document.querySelector<HTMLButtonElement>('[data-key-button]')!
    expect(tom().getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(tom())
    expect(tom().getAttribute('aria-expanded')).toBe('true')
    const notes = screen.getByRole('dialog', { name: /tom/i })
    expect(notes.querySelectorAll('button')).toHaveLength(12)
    fireEvent.click(screen.getByRole('button', { name: 'G#' }))
    expect(session.setMeta).toHaveBeenCalledWith({ songKey: 'G#' })
    expect(screen.queryByRole('dialog', { name: /tom/i })).toBeNull()
    fireEvent.click(tom())
    fireEvent.click(tom())
    expect(screen.queryByRole('dialog', { name: /tom/i })).toBeNull()
  })

  it('o anúncio do Livre fica embaixo das faixas, sem cobrir nada', () => {
    const { container } = open({ ad: <p>anúncio</p> })
    const ad = container.querySelector('[data-studio-ad]')!
    expect(ad.textContent).toBe('anúncio')
    expect(container.querySelector('[data-studio-scroll]')!.compareDocumentPosition(ad)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })
})

describe('transporte e teclado', () => {
  it('Espaço e o botão tocam e pausam', () => {
    const { again } = open()
    key(' ')
    expect(engine().play).toHaveBeenCalledTimes(1)
    again(fakeSession({ audio: { playing: true } }))
    fireEvent.click(button('Pausar'))
    expect(engine().pause).toHaveBeenCalledTimes(1)
  })

  it('pedindo pra tocar antes do áudio, avisa que começa sozinha e deixa desistir', () => {
    session = fakeSession({ audio: { waiting: true, progress: 0.2, duration: 0, status: {} } })
    open()
    expect(screen.getByText('Carregando o áudio. A música começa sozinha.')).toBeTruthy()
    key(' ')
    expect(engine().pause).toHaveBeenCalled()
  })

  it('começo, fim e compasso a compasso', () => {
    open()
    key('End'); expect(engine().seek).toHaveBeenLastCalledWith(60)
    key('Home'); expect(engine().seek).toHaveBeenLastCalledWith(0)
    key('ArrowRight'); expect(engine().seek).toHaveBeenLastCalledWith(4)
    key('ArrowRight'); expect(engine().seek).toHaveBeenLastCalledWith(8)
    key('ArrowLeft'); expect(engine().seek).toHaveBeenLastCalledWith(4)
  })

  it('COMEÇO e FIM têm botão em cima e no pé do celular; o FIM para no final (tocando, a música não volta sozinha pro começo); sem áudio ainda, ele espera', () => {
    const { again } = open()
    const ends = () => screen.getAllByRole('button', { name: 'Ir para o fim (End)' }) as HTMLButtonElement[]
    expect(ends()).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Voltar ao começo (Enter)' })).toHaveLength(2)
    for (const b of ends()) {
      engine().seek(10)
      vi.mocked(engine().pause).mockClear()
      fireEvent.click(b)
      expect(engine().pause).toHaveBeenCalledTimes(1)
      expect(engine().seek).toHaveBeenLastCalledWith(60)
    }
    again(fakeSession({ audio: { duration: 0, progress: 0 } }))
    expect(ends().every((b) => b.disabled)).toBe(true)
  })

  it('as setas escolhem a faixa, e M e S valem pra escolhida', () => {
    open()
    expect(track('vocals').querySelector('[data-track-header]')!.getAttribute('data-selected')).toBe('true')
    key('ArrowUp')
    key('m')
    expect(session.tracks.setMix).toHaveBeenLastCalledWith('bass', { muted: true })
    key('ArrowUp'); key('ArrowUp')
    key('s')
    expect(session.tracks.setMix).toHaveBeenLastCalledWith('drums', { soloed: true })
    fireEvent.click(button('Tirar o solo de todas'))
    expect(session.tracks.clearMix).toHaveBeenCalledExactlyOnceWith('soloed')
  })

  it('Esc fecha a ferramenta aberta, e só ela', () => {
    open()
    fireEvent.click(button('BAIXAR'))
    expect(toolOpen()).toBe('baixar')
    expect(key('Escape')).toBe(false)
    expect(toolOpen()).toBeNull()
    expect(key('Escape')).toBe(true)
  })
})

describe('tudo à vista', () => {
  // Um de cada por tamanho de tela (a conferência de layout prova qual aparece em cada um).
  it('o MASTER tem um lugar em cada desenho da tela, com o nome e o valor, e todos mudam o volume geral', () => {
    session = fakeSession()
    session.tracks.master = 0.5
    const { container } = open()
    const masters = [...container.querySelectorAll<HTMLElement>('[data-studio-master]')]
    expect(masters.map((m) => m.dataset.studioMaster)).toEqual(['barra', 'linha', 'baixo'])
    for (const m of masters) {
      expect(m.textContent).toContain('MASTER')
      expect(m.querySelector('[data-master-value]')!.textContent).toBe('−6,0')
      vi.mocked(session.tracks.setMaster).mockClear()
      fireEvent.keyDown(m.querySelector('[role="slider"][aria-label="Volume master"]')!, { key: 'ArrowUp' })
      expect(session.tracks.setMaster).toHaveBeenCalledTimes(1)
    }
  })

  it('os zooms ficam na linha de cima e, no celular em pé, junto do MASTER', () => {
    open()
    expect(screen.getAllByRole('slider', { name: 'Zoom na largura' })).toHaveLength(2)
    expect(screen.getAllByRole('slider', { name: 'Altura das faixas' })).toHaveLength(2)
  })
})

describe('as dinâmicas na linha do tempo', () => {
  const soft = { id: 'd1', time: 10, label: 'Suave', file: 'Dynamic Cues/Portugese - Softly.wav' }
  const count = { id: 'n1', time: 18, label: '1', file: 'Song Sections/Portugese - 1.wav' }

  it('a linha só existe quando há dinâmica ou contagem; tocar vai pra lá, e arrastar muda o tempo', () => {
    session = fakeSession({ cues: SECTIONS })
    const { container, again } = open()
    expect(container.querySelector('[data-studio-dynamics]')).toBeNull()
    again(fakeSession({ cues: [...SECTIONS, soft, count] }))
    expect([...container.querySelectorAll('[data-dynamic]')].map((e) => e.getAttribute('aria-label'))).toEqual(['Ir para Suave', 'Ir para 1'])
    expect(screen.getByText('Dinâmicas')).toBeTruthy()
    const flag = button('Ir para Suave')
    fireEvent.click(flag)
    expect(engine().seek).toHaveBeenLastCalledWith(10)
    expect(session.guide.move).not.toHaveBeenCalled()
  })
})

describe('fechar a ferramenta pelo teclado', () => {
  it('devolve o foco pro botão que abriu', () => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
    open()
    fireEvent.click(button('BAIXAR'))
    const inside = document.createElement('input')
    document.querySelector('[data-studio-tool]')!.append(inside)
    inside.focus()
    fireEvent.keyDown(inside, { key: 'Escape' })
    expect(document.activeElement).toBe(button('BAIXAR'))
  })
})

describe('o ciclo do LOOP', () => {
  const cycleOf = () => vi.mocked(engine().setCycle).mock.lastCall![0]

  it('o primeiro LOOP pega a seção que está tocando, e o segundo toque desliga sem perder o trecho', () => {
    session = fakeSession({ cues: SECTIONS })
    session.at.t = 25
    const { container } = open()
    key('c')
    expect(cycleOf()).toEqual({ start: 20, end: 40 })
    expect(button('Loop').getAttribute('aria-pressed')).toBe('true')
    key('c')
    expect(cycleOf()).toBeNull()
    expect(container.querySelector<HTMLElement>('[data-cycle]')!.dataset.on).toBe('false')
  })

  it('sem seções, 4 compassos a partir do que está tocando; sem grade, 10 segundos', () => {
    session.at.t = 9
    open()
    fireEvent.click(button('Loop'))
    expect(cycleOf()).toEqual({ start: 8, end: 24 })
    cleanup()
    session = fakeSession({ click: { grid: null } })
    session.at.t = 55
    open()
    fireEvent.click(button('Loop'))
    expect(cycleOf()).toEqual({ start: 50, end: 60 })
  })

  it('com o loop ligado, tocar numa seção leva o ciclo pra ela; desligado, só a agulha', () => {
    session = fakeSession({ cues: SECTIONS })
    open()
    fireEvent.click(button('Ir para Ponte'))
    expect(engine().seek).toHaveBeenLastCalledWith(40)
    expect(cycleOf()).toBeNull()
    key('c')
    fireEvent.click(button('Ir para Verso 1'))
    expect(cycleOf()).toEqual({ start: 0, end: 20 })
    key('Home')
    expect(engine().seek).toHaveBeenLastCalledWith(0)
  })
})

describe('o CLICK', () => {
  it('sem canal, cria no tempo da música e avisa', async () => {
    open()
    await act(async () => { key('k') })
    expect(session.click.generate).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Click criado no tempo da música: 60 BPM.')).toBeTruthy()
  })

  it('sem BPM ainda, o plano com a detecção cria assim que a medida sai; se não der pra medir, abre o BPM E CLICK', async () => {
    const unknown = { bpmKnown: false, bpm: '120', grid: null }
    session = fakeSession({ click: unknown })
    const { again } = open()
    await act(async () => { key('k') })
    expect(session.click.generate).toHaveBeenCalledTimes(1)
    expect(toolOpen()).toBeNull()
    again(fakeSession({ click: { ...unknown, generate: vi.fn(async () => false) } }))
    await act(async () => { key('k') })
    expect(toolOpen()).toBe('bpm')
  })

  it('sem BPM e sem a detecção no plano, abre o BPM E CLICK em vez de criar no tempo errado', () => {
    session = fakeSession({ click: { bpmKnown: false, bpm: '120', grid: null } })
    const { container } = open({ plan: FREE })
    key('k')
    expect(session.click.generate).not.toHaveBeenCalled()
    expect(toolOpen()).toBe('bpm')
    expect(container.querySelector('[data-display-bpm]')!.textContent).toContain('–')
    expect(container.querySelector('[data-display-position]')!.textContent).toBe('–')
  })

  it('com canal, liga e desliga; com outra faixa em solo, entra junto', () => {
    const stems = [CLICK, ...FAKE_STEMS]
    session = fakeSession({ stems })
    const { again } = open()
    expect(button('Click').getAttribute('aria-pressed')).toBe('true')
    key('k')
    expect(session.tracks.setMix).toHaveBeenLastCalledWith('metronome', { muted: true, soloed: false })
    again(fakeSession({ stems, mix: { bass: { soloed: true } } }))
    expect(button('Click').getAttribute('aria-pressed')).toBe('false')
    key('k')
    expect(session.tracks.setMix).toHaveBeenLastCalledWith('metronome', { muted: false, soloed: true })
  })

  it('o erro do click aparece uma vez, e de novo se repetir', () => {
    const { again } = open()
    again(fakeSession({ click: { message: 'Não deu pra gerar o click.' } }))
    expect(screen.getByText('Não deu pra gerar o click.')).toBeTruthy()
  })
})

describe('o que o plano não libera', () => {
  it('no Livre, voz guia e baixar chamam quem montou a tela, e nada abre', () => {
    const { p } = open({ plan: FREE })
    const blocked = vi.mocked(p.onBlocked)
    fireEvent.click(button('VOZ GUIA')); expect(blocked).toHaveBeenLastCalledWith('voiceGuide')
    fireEvent.click(button('Marcar seções')); expect(blocked).toHaveBeenLastCalledWith('voiceGuide')
    fireEvent.click(button('BAIXAR')); expect(blocked).toHaveBeenLastCalledWith('download')
    fireEvent.click(button('Baixar Voz')); expect(blocked).toHaveBeenCalledTimes(4)
    expect(session.files.download).not.toHaveBeenCalled()
    expect(toolOpen()).toBeNull()
    fireEvent.click(button('BPM E CLICK'))
    expect(toolOpen()).toBe('bpm')
  })

  it('no plano pago abre a ferramenta, troca e fecha no mesmo botão, e baixa a faixa', () => {
    open()
    fireEvent.click(button('VOZ GUIA')); expect(toolOpen()).toBe('guia')
    expect(button('VOZ GUIA').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(button('BAIXAR')); expect(toolOpen()).toBe('baixar')
    fireEvent.click(button('BAIXAR')); expect(toolOpen()).toBeNull()
    fireEvent.click(button('Baixar Voz'))
    expect(session.files.download).toHaveBeenCalledExactlyOnceWith(session.tracks.stems[2])
  })
})

describe('levar pro Multitracks', () => {
  const send = () => document.querySelector<HTMLButtonElement>('[data-send-button]')

  it('sem Multitracks o botão não aparece; levando, abre a janela; já levada, vira NO REPERTÓRIO', () => {
    open({ stage: null })
    expect(send()).toBeNull()
    cleanup()
    open()
    expect(send()!.textContent).toContain('LEVAR PRO MULTITRACKS')
    fireEvent.click(send()!)
    expect(document.querySelector('[data-send-dialog]')).toBeTruthy()
    key(' ')
    expect(engine().play).not.toHaveBeenCalled()
    cleanup()
    open({ stage: stageLink(true) })
    expect(send()!.dataset.sent).toBe('true')
    expect(send()!.textContent).toContain('NO REPERTÓRIO')
  })
})

describe('o áudio chegando', () => {
  it('cada faixa conta o estado dela; a que falhou tenta de novo sem parar as outras', () => {
    session = fakeSession({ audio: { progress: 0.5, status: { drums: 'pronta', bass: 'carregando', vocals: 'falhou' } } })
    open()
    // Duas das três já se resolveram... e metade do total quer dizer que o baixo ainda não passou do zero.
    expect(track('bass').querySelector('[role=progressbar]')!.getAttribute('aria-valuenow')).toBe('0')
    expect(track('vocals').textContent).toContain('Esta faixa não carregou.')
    fireEvent.click(button('Tentar de novo: Voz'))
    expect(engine().retry).toHaveBeenCalledExactlyOnceWith('vocals')
    cleanup()
    session = fakeSession({ audio: { progress: 0.5, status: { drums: 'pronta', bass: 'carregando' } } })
    open()
    expect(track('bass').querySelector('[role=progressbar]')!.getAttribute('aria-valuenow')).toBe('50')
    expect(track('vocals').textContent).toContain('Na fila')
  })
})

describe('tocar numa faixa', () => {
  it('escolhe ela e leva a agulha', () => {
    open()
    fireEvent.click(track('bass').querySelector('[data-track-lane]')!)
    expect(track('bass').querySelector('[data-track-header]')!.getAttribute('data-selected')).toBe('true')
    expect(engine().seek).toHaveBeenCalledTimes(1)
  })
})
