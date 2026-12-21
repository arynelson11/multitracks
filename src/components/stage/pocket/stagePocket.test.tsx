// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type {
  OutputPlan, SongGrid, StageChannel, StageClock, StageSection, StageSong, StageView, TransitionView,
} from '../../../lib/stageContracts'
import { OUTPUT_WARNING_TEXT } from '../../../lib/outputPlan'
import type { PadPanelProps } from '../PadPanel'
import { RepertoirePanel } from '../RepertoirePanel'
import type { StageShellActions } from '../StageShell'
import type { PocketTab } from './pocketParts'
import type { SongWords } from './PocketWords'
import { StagePocket } from './StagePocket'
import type { PocketLayout, StagePocketProps } from './StagePocket'

const TRAVESSAO = String.fromCharCode(0x2014)
const LAYOUTS: PocketLayout[] = ['bolso', 'deitado', 'pilha', 'lado']
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

let frames = new Map<number, FrameRequestCallback>()
let nextId = 1
/** Um quadro de animação, como o navegador dá. */
const frame = (now = 1000) => act(() => {
  const due = [...frames.values()]
  frames = new Map()
  due.forEach((cb) => cb(now))
})
beforeEach(() => {
  frames = new Map()
  nextId = 1
  localStorage.clear()
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { const id = nextId++; frames.set(id, cb); return id })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id) })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const SECTIONS: StageSection[] = [
  { index: 0, label: 'Intro', color: '#3b82f6', start: 0, end: 8, bars: 4 },
  { index: 1, label: 'Verso', color: '#10b981', start: 8, end: 24, bars: 8 },
  { index: 2, label: 'Refrão', color: '#FF6B35', start: 24, end: 40, bars: 8 },
]
const GRID: SongGrid = { bpm: 120, firstDownbeat: 0, signature: '4/4', countEvery: 1, source: 'click', meterSource: 'acento' }
const SONG: StageSong = {
  id: 's1', name: 'Grande É o Senhor', artist: 'Adhemar de Campos', originalKey: 'G', pitch: 2, bpm: 120, signature: '4/4',
  duration: 40, position: 1, total: 3, prevName: null, nextName: 'Lugar Secreto', repertoireName: 'Culto de domingo',
}
const CHANNELS: StageChannel[] = [
  { id: 'c1', label: 'Click', color: '#94a3b8', role: 'click', volume: 1, muted: false, soloed: false, pan: 0, silenced: false },
  { id: 'c2', label: 'Bateria', color: '#d4a373', role: 'normal', volume: 0.8, muted: false, soloed: false, pan: 0, silenced: false },
]
const OUTPUTS: OutputPlan = { mode: 'stereo', channels: 2, vs: [0, 1], click: [0, 1], guide: [0, 1], panByRole: false, fellBackFrom: null }
const VIEW: StageView = {
  song: SONG, sections: SECTIONS, currentSection: 1, intent: null, transition: null, landed: null, grid: GRID, gridWarning: null,
  isReadingGrid: false, isPlaying: true, isCountingIn: false, precount: { enabled: false, beats: 4, times: [] }, endMode: 'continue',
  click: { channelId: 'c1', on: true }, channels: CHANNELS, master: { volume: 1, muted: false }, outputs: OUTPUTS,
  gates: { sections: true, infinite: true, maxRepeats: 8, bandSections: true }, editMode: false, channelEditMode: false,
  padPanelOpen: false, activePad: null, app: { online: true, isDesktop: false, isAdmin: false, userName: 'Ary', hostActive: false, livre: null },
}
const clockAt = (t: number): StageClock => ({ heardNow: () => t, position: () => t, level: () => 0, masterLevels: () => ({ l: 0, r: 0 }) })

const makeActions = (): StageShellActions => ({
  togglePlay: vi.fn(), goToStart: vi.fn(), setEndMode: vi.fn(), togglePrecount: vi.fn(), cyclePrecountBeats: vi.fn(),
  toggleClick: vi.fn(), openMetronome: vi.fn(), tapSection: vi.fn(), stepSection: vi.fn(), cancelArm: vi.fn(),
  armRepeat: vi.fn(), toggleLoop: vi.fn(), seek: vi.fn(), seekBy: vi.fn(), changePitch: vi.fn(),
  prevSong: vi.fn(), nextSong: vi.fn(), setVolume: vi.fn(), toggleMute: vi.fn(), toggleSolo: vi.fn(),
  setPan: vi.fn(), setMasterVolume: vi.fn(), toggleMasterMute: vi.fn(), togglePadPanel: vi.fn(), openLyrics: vi.fn(),
  openRepertoires: vi.fn(), openTracks: vi.fn(), openLibrary: vi.fn(), toggleEditMode: vi.fn(), toggleChannelEditMode: vi.fn(), openHost: vi.fn(),
  openSettings: vi.fn(), goHome: vi.fn(), signOut: vi.fn(), openUpgrade: vi.fn(), openChannelEdit: vi.fn(), openLivreBadge: vi.fn(),
  reorderChannel: vi.fn(), removeChannel: vi.fn(),
  markSection: vi.fn(), nudgeSection: vi.fn(), removeSection: vi.fn(),
  setMeter: vi.fn(), redetectMeter: vi.fn(), setOriginalKey: vi.fn(), openOutputSettings: vi.fn(),
})
const PADS: Omit<PadPanelProps, 'open' | 'onClose' | 'place'> = {
  view: 'pads', onViewChange: vi.fn(), notes: NOTES, activeNote: null, songKeyIndex: 9, volume: 0.5, setName: 'Holy',
  onPlayNote: vi.fn(), onVolume: vi.fn(), onOpenSets: vi.fn(), onEditPads: vi.fn(),
}
const WORDS: SongWords = { lyrics: 'Grande é o Senhor\ne mui digno de louvor', lyricsSynced: '[00:08.00] Grande é o Senhor\n[00:12.00] e mui digno de louvor', chords: 'G      C\nGrande é o Senhor', originalKey: 'G', pitch: 2 }

type Patch = Partial<StageView>
function renderPocket(view: Patch = {}, extra: Partial<StagePocketProps> = {}) {
  const actions = makeActions()
  const build = (v: Patch, e: Partial<StagePocketProps>): StagePocketProps => ({
    layout: 'bolso', view: { ...VIEW, ...v }, actions, clock: clockAt(10), peaks: null, pads: PADS,
    slots: { repertoire: <p>painel do repertório</p> }, words: WORDS, keyboardEnabled: true, outputWarning: null, ...e,
  })
  const r = render(<StagePocket {...build(view, extra)} />)
  return { ...r, actions, rerender: (v: Patch = {}, e: Partial<StagePocketProps> = {}) => r.rerender(<StagePocket {...build({ ...view, ...v }, { ...extra, ...e })} />) }
}
const open = (tab: PocketTab) => fireEvent.click(document.querySelector<HTMLElement>(`[data-pocket-tab="${tab}"]`)!)
const shownPart = () => document.querySelector('[data-pocket-part]')?.getAttribute('data-pocket-part')
const bar = () => within(screen.getByRole('navigation', { name: 'Navegação do app' }))
const dock = () => within(document.querySelector<HTMLElement>('[data-pocket-dock]')!)

/** Tudo que tem de estar na tela em qualquer desenho e em qualquer aba ("quero tudo aparente", pedido do dono). */
function expectEverything() {
  for (const name of ['Pausar', 'Música anterior', 'Próxima música', 'CLICK', 'LOOP', 'Pré-contagem de 4 tempos', 'Mudo geral']) expect(dock().getByRole('button', { name })).toBeTruthy()
  expect(dock().getByTitle(/Arma a volta pro começo/)).toBeTruthy()
  expect(dock().getByRole('slider', { name: 'Volume principal' })).toBeTruthy()
  expect(document.querySelector('[data-pocket-time]')?.textContent).toContain('0:10')
  expect(document.querySelector('[data-song-name]')?.textContent).toBe('Grande É o Senhor')
  expect(screen.getByRole('button', { name: /^Tom atual A, original G/ })).toBeTruthy()
  for (const name of ['Descer meio tom', 'Subir meio tom']) expect(screen.getByRole('button', { name })).toBeTruthy()
  const now = document.querySelector('[data-pocket-now]')
  expect(now?.textContent).toContain('AGORA')
  expect(now?.textContent).toContain('Verso')
  expect(now?.textContent).toContain('PRÓXIMA')
  expect(now?.textContent).toContain('Refrão')
  for (const name of ['Início, com internet', 'Biblioteca', 'Faixas', /^Editar/, 'Configurações', 'Sair']) expect(bar().getByRole('button', { name })).toBeTruthy()
}

describe('palco de bolso: nada some', () => {
  it.each(LAYOUTS)('no desenho %s, com qualquer aba aberta', (layout) => {
    renderPocket({}, { layout })
    const tabs = screen.getAllByRole('tab').map((t) => t.getAttribute('data-pocket-tab') as PocketTab).filter(Boolean)
    for (const tab of tabs) {
      open(tab)
      expect(shownPart()).toBe(tab)
      expectEverything()
    }
  })

  it('no celular as seções são uma aba; no iPad em pé e na janela larga elas ficam sempre à vista, com as outras partes em abas', () => {
    const { rerender } = renderPocket()
    const names = () => screen.getAllByRole('tab').map((t) => t.getAttribute('data-pocket-tab'))
    expect(names()).toEqual(['secoes', 'mixer', 'repertorio', 'pads', 'letra'])
    for (const layout of ['pilha', 'lado'] as const) {
      rerender({}, { layout })
      expect(names()).toEqual(['mixer', 'repertorio', 'pads', 'letra'])
      expect(shownPart()).toBe('mixer')
      expect(document.querySelectorAll('[data-section-pad]')).toHaveLength(3)
      open('repertorio')
      expect(document.querySelectorAll('[data-section-pad]')).toHaveLength(3)
      open('mixer')
    }
  })

  it('girar o aparelho troca o desenho sem mexer no som e sem trocar de aba', () => {
    const { actions, rerender } = renderPocket()
    open('letra')
    for (const layout of ['deitado', 'pilha', 'lado', 'bolso'] as const) {
      rerender({}, { layout })
      expect(document.querySelector('[data-stage-pocket]')?.getAttribute('data-stage-pocket')).toBe(layout)
      expect(shownPart()).toBe('letra')
    }
    for (const [name, fn] of Object.entries(actions)) expect(fn, name).not.toHaveBeenCalled()
  })

  it('textos sem travessão, em todas as abas', () => {
    renderPocket({ app: { ...VIEW.app, isDesktop: true } }, { outputWarning: 'sink-timeout' })
    for (const tab of ['secoes', 'mixer', 'repertorio', 'pads', 'letra'] as const) {
      open(tab)
      expect(document.body.innerHTML).not.toContain(TRAVESSAO)
    }
  })
})

describe('abas', () => {
  it('a última aba aberta volta na próxima vez; a primeira vez abre nas seções', () => {
    const first = renderPocket()
    expect(shownPart()).toBe('secoes')
    open('pads')
    first.unmount()
    renderPocket()
    expect(shownPart()).toBe('pads')
  })

  it('cada aba mostra a parte dela, e trocar de aba não chama ação nenhuma do palco', () => {
    const { actions } = renderPocket()
    open('mixer')
    expect(screen.getByRole('group', { name: 'Canal Bateria' })).toBeTruthy()
    expect(document.querySelector('[data-fader="principal"]')).toBeNull() // o PRINCIPAL mora no pé
    open('repertorio')
    expect(screen.getByText('painel do repertório')).toBeTruthy()
    open('pads')
    expect(screen.getByRole('button', { name: 'Pad A, tom da música' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Fechar pads' })).toBeNull() // é a tela da aba, não uma gaveta
    open('letra')
    expect(screen.getByRole('radio', { name: 'LETRA' })).toBeTruthy()
    for (const [name, fn] of Object.entries(actions)) expect(fn, name).not.toHaveBeenCalled()
  })

  it('setas, Home e End andam nas abas com o foco junto', () => {
    renderPocket()
    const list = screen.getByRole('tablist', { name: 'Partes do palco' })
    const tab = (name: RegExp) => within(list).getByRole('tab', { name })
    tab(/SEÇÕES/).focus()
    fireEvent.keyDown(tab(/SEÇÕES/), { key: 'ArrowRight' })
    expect(shownPart()).toBe('mixer')
    expect(document.activeElement).toBe(tab(/MIXER/))
    fireEvent.keyDown(tab(/MIXER/), { key: 'End' })
    expect(shownPart()).toBe('letra')
    fireEvent.keyDown(tab(/LETRA/), { key: 'ArrowRight' })
    expect(shownPart()).toBe('secoes')
  })

  it('canal em solo e pad tocando aparecem na aba, com outra parte aberta', () => {
    renderPocket({ channels: [CHANNELS[0], { ...CHANNELS[1], soloed: true }], activePad: 'A' })
    expect(screen.getByRole('tab', { name: 'MIXER, com canal em solo' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'PADS, tocando A' })).toBeTruthy()
  })
})

// Os alvos do tutorial do palco novo (TOUR_STEPS_NEW_STAGE, no App): passo sem alvo na tela é pulado em silêncio.
describe('tutorial', () => {
  const TARGETS = ['repertorios', 'faixas', 'biblioteca', 'metronomo', 'modos', 'play', 'secoes', 'mixer', 'pads', 'tom', 'precontagem', 'editar', 'inicio', 'config']
  it.each(LAYOUTS)('no desenho %s todo passo tem alvo, também com outra aba aberta antes', (layout) => {
    const { rerender } = renderPocket({}, { layout })
    open('letra')
    rerender({}, { layout, touring: true })
    for (const target of TARGETS) expect(document.querySelector(`[data-tour="${target}"]`), target).not.toBeNull()
    rerender({}, { layout, touring: false })
    expect(shownPart()).toBe('letra')
  })
})

describe('barra', () => {
  it('cada item chama a ação dele; HOST só no app de computador', () => {
    const { actions, rerender } = renderPocket()
    expect(bar().queryByRole('button', { name: 'Host' })).toBeNull()
    rerender({ app: { ...VIEW.app, isDesktop: true } })
    for (const [name, fn] of [['Início, com internet', 'goHome'], ['Biblioteca', 'openLibrary'], ['Faixas', 'openTracks'], ['Editar', 'toggleEditMode'], ['Host', 'openHost'], ['Configurações', 'openSettings']] as const) {
      fireEvent.click(bar().getByRole('button', { name }))
      expect(actions[fn], name).toHaveBeenCalledTimes(1)
    }
  })

  it('SAIR pede um segundo toque, e o primeiro desarma sozinho', () => {
    vi.useFakeTimers()
    const { actions } = renderPocket()
    fireEvent.click(bar().getByRole('button', { name: 'Sair' }))
    expect(actions.signOut).not.toHaveBeenCalled()
    expect(bar().getByRole('button', { name: 'Toque de novo pra sair da conta' }).textContent).toContain('SAIR?')
    act(() => { vi.advanceTimersByTime(10_000) })
    fireEvent.click(bar().getByRole('button', { name: 'Sair' }))
    expect(actions.signOut).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(500) })
    fireEvent.click(bar().getByRole('button', { name: 'Toque de novo pra sair da conta' }))
    expect(actions.signOut).toHaveBeenCalledTimes(1)
  })

  it('no celular o EDITAR vale pro que está na tela: no MIXER, os canais; no resto, as seções', () => {
    const { actions, rerender } = renderPocket()
    open('mixer')
    fireEvent.click(bar().getByRole('button', { name: 'Editar canais' }))
    expect(actions.toggleChannelEditMode).toHaveBeenCalledTimes(1)
    expect(actions.toggleEditMode).not.toHaveBeenCalled()
    rerender({ channelEditMode: true })
    expect(bar().getByRole('button', { name: 'Editar canais' }).getAttribute('aria-pressed')).toBe('true')
    open('pads')
    expect(bar().getByRole('button', { name: 'Editar' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('ligar o EDITAR das seções com outra aba aberta leva pra aba delas, e a aba lembrada continua a que a pessoa escolheu', () => {
    const { rerender, unmount } = renderPocket()
    open('repertorio')
    rerender({ editMode: true })
    expect(shownPart()).toBe('secoes')
    expect(screen.getByRole('group', { name: 'Marcar seção' })).toBeTruthy()
    unmount()
    renderPocket()
    expect(shownPart()).toBe('repertorio')
  })

  it('no iPad em pé e na janela larga o EDITAR é das seções, e o EDITAR CANAIS fica ao lado das abas, só no MIXER, sem mexer no lugar delas', () => {
    const { actions } = renderPocket({}, { layout: 'pilha' })
    fireEvent.click(bar().getByRole('button', { name: 'Editar' }))
    expect(actions.toggleEditMode).toHaveBeenCalledTimes(1)
    const toggle = screen.getByText('EDITAR CANAIS').closest('button')!
    fireEvent.click(toggle)
    expect(actions.toggleChannelEditMode).toHaveBeenCalledTimes(1)
    expect(toggle.className).not.toMatch(/\binvisible\b/)
    open('pads')
    expect(toggle.isConnected).toBe(true)
    expect(toggle.className).toMatch(/\binvisible\b/)
  })

  it('aviso das saídas com o texto inteiro, e o toque abre as saídas', () => {
    const { actions, rerender } = renderPocket()
    expect(document.querySelector('[data-output-alert]')).toBeNull()
    rerender({}, { outputWarning: 'sink-timeout' })
    const alert = document.querySelector<HTMLElement>('[data-output-alert]')!
    expect(alert.textContent).toContain(OUTPUT_WARNING_TEXT['sink-timeout'])
    fireEvent.click(alert)
    expect(actions.openOutputSettings).toHaveBeenCalledTimes(1)
  })
})

describe('música, tom e a seção de agora', () => {
  it('TOM: o que toca, − e + de meio em meio tom, e a grade que fecha no toque fora', () => {
    const { actions } = renderPocket()
    fireEvent.click(screen.getByRole('button', { name: 'Descer meio tom' }))
    expect(actions.changePitch).toHaveBeenLastCalledWith(1)
    fireEvent.click(screen.getByRole('button', { name: 'Subir meio tom' }))
    expect(actions.changePitch).toHaveBeenLastCalledWith(3)
    fireEvent.click(screen.getByRole('button', { name: /^Tom atual A/ }))
    expect(screen.getByRole('dialog', { name: 'Escolher tom' })).toBeTruthy()
    fireEvent.pointerDown(document.querySelector('[data-pocket-dock]')!)
    expect(screen.queryByRole('dialog', { name: 'Escolher tom' })).toBeNull()
  })

  it('mostra o lugar no repertório, o BPM e o compasso; com largura, a próxima música', () => {
    const { rerender } = renderPocket()
    const song = () => document.querySelector('[data-pocket-song]')!
    expect(song().textContent).toContain('1 de 3 · 120 BPM · 4/4')
    expect(song().querySelector('[data-pocket-next]')).toBeNull()
    expect(document.querySelector('[data-pocket-deck]')?.textContent).toContain('A SEGUIRLugar Secreto') // no celular, embaixo das seções
    rerender({}, { layout: 'lado' })
    expect(song().querySelector('[data-pocket-next]')?.textContent).toContain('Lugar Secreto')
    expect(document.querySelector('[data-pocket-deck]')?.textContent).not.toContain('Lugar Secreto')
  })

  it('AGORA conta o compasso pelo relógio, quadro a quadro', () => {
    let t = 8.5
    renderPocket({}, { clock: { ...clockAt(0), position: () => t } })
    const barText = () => document.querySelector('[data-now-bar]')?.textContent
    expect(barText()).toBe('1/8')
    t = 23
    frame()
    expect(barText()).toBe('8/8')
  })

  it('pulo armado: o aviso branco com a seção e a contagem, e o X cancela; em qualquer aba', () => {
    const transition: TransitionView = {
      from: 1, to: 2, kind: 'proxima', plays: 1, switchAt: 24, countTimes: [22, 22.5, 23, 23.5], countLabels: [1, 2, 3, 4], countTotal: 4, barsLeft: 1, committed: true, clickAudible: true, hasGrid: true,
    }
    const { actions } = renderPocket({ intent: { target: 2, plays: 1 }, transition }, { clock: clockAt(22.6) })
    frame()
    for (const tab of ['secoes', 'mixer', 'letra'] as const) {
      open(tab)
      const strip = within(document.querySelector<HTMLElement>('[data-pocket-now]')!)
      expect(strip.getByTestId('faixa-armada').textContent).toContain('Refrão')
      // 22,6 s: já soaram o 1 e o 2.
      expect(strip.getAllByTestId('bolinha-contagem').map((d) => d.getAttribute('data-acesa'))).toEqual(['true', 'true', 'false', 'false'])
    }
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar o pulo pra Refrão' }))
    expect(actions.cancelArm).toHaveBeenCalledTimes(1)
  })

  it('antes da primeira seção diz isso; sem seções a faixa não existe', () => {
    const { rerender } = renderPocket({ currentSection: -1 })
    expect(document.querySelector('[data-pocket-now]')?.textContent).toContain('A música ainda não chegou na primeira seção.')
    rerender({ sections: [], currentSection: -1 })
    expect(document.querySelector('[data-pocket-now]')).toBeNull()
  })
})

describe('pé: transporte e PRINCIPAL', () => {
  it('cada botão chama a ação dele, e o PRINCIPAL responde ao teclado e ao mudo', () => {
    const { actions } = renderPocket()
    for (const [name, fn] of [['Pausar', 'togglePlay'], ['CLICK', 'toggleClick'], ['LOOP', 'toggleLoop'], ['Música anterior', 'prevSong'], ['Próxima música', 'nextSong'], ['Pré-contagem de 4 tempos', 'togglePrecount'], ['Mudo geral', 'toggleMasterMute']] as const) {
      fireEvent.click(dock().getByRole('button', { name }))
      expect(actions[fn], name).toHaveBeenCalledTimes(1)
    }
    fireEvent.click(dock().getByTitle(/Arma a volta pro começo/))
    expect(actions.goToStart).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(dock().getByRole('slider', { name: 'Volume principal' }), { key: 'ArrowDown' })
    expect(vi.mocked(actions.setMasterVolume).mock.lastCall?.[0]).toBeLessThan(1)
  })

  it('sem próxima música, sem click e sem seções os botões ficam, desligados', () => {
    renderPocket({ song: { ...SONG, nextName: null }, click: { channelId: null, on: false }, sections: [], currentSection: -1 })
    for (const name of ['Próxima música', 'CLICK', 'LOOP']) expect((dock().getByRole('button', { name }) as HTMLButtonElement).disabled, name).toBe(true)
    expect((dock().getByRole('button', { name: 'Música anterior' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('o tempo anda com o relógio', () => {
    let t = 5
    renderPocket({}, { clock: { ...clockAt(0), position: () => t } })
    const time = () => document.querySelector('[data-pocket-time]')?.textContent
    expect(time()).toContain('0:05')
    t = 31
    frame()
    expect(time()).toContain('0:31')
    expect(time()).toContain('0:40')
  })
})

describe('seções', () => {
  it('a botoeira em grade mostra todas, sem paginar, e o toque arma; com a armada, o número da contagem entra no lugar da tecla', () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ index: i, label: `Parte ${i + 1}`, color: '#10b981', start: i * 2, end: i * 2 + 2, bars: 1 }))
    const { actions, rerender } = renderPocket({ sections: many, currentSection: 0 })
    expect(document.querySelectorAll('[data-section-pad]')).toHaveLength(14)
    expect(document.querySelector('[data-pads-more]')).toBeNull()
    fireEvent.click(document.querySelector<HTMLElement>('[data-section-pad="13"]')!)
    expect(actions.tapSection).toHaveBeenCalledWith(13)
    const pad = () => document.querySelector<HTMLElement>('[data-section-pad="3"]')!
    expect(pad().querySelector('[data-pad-key]')?.textContent).toBe('4')
    rerender({ intent: { target: 3, plays: 1 } })
    expect(pad().querySelector('[data-pad-key]')).toBeNull()
    expect(pad().querySelector('[data-pad-big]')).not.toBeNull()
    expect(pad().querySelector('[data-pad-tag]')?.textContent).toBe('PRÓXIMA')
  })

  it('sem grade, a espera da armada cabe no botão', () => {
    const transition: TransitionView = { from: 1, to: 2, kind: 'proxima', plays: 1, switchAt: null, countTimes: [], countLabels: [], countTotal: 0, barsLeft: null, committed: false, clickAudible: true, hasGrid: false }
    renderPocket({ grid: null, intent: { target: 2, plays: 1 }, transition })
    expect(document.querySelector('[data-section-pad="2"] [data-pad-meta]')?.textContent).toBe('no fim desta')
  })

  it('REPETIR, ◂ ▸, fim da música, PRÉ e METRÔNOMO chamam as ações deles, no celular e no iPad', () => {
    for (const layout of ['bolso', 'pilha'] as const) {
      const { actions, unmount } = renderPocket({}, { layout })
      const deck = within(document.querySelector<HTMLElement>('[data-pocket-deck]')!)
      fireEvent.click(deck.getByRole('button', { name: 'REPETIR' }))
      expect(actions.armRepeat).toHaveBeenCalledWith(1)
      fireEvent.click(deck.getByRole('button', { name: 'Armar seção anterior' }))
      fireEvent.click(deck.getByRole('button', { name: 'Armar seção seguinte' }))
      expect(vi.mocked(actions.stepSection).mock.calls).toEqual([[-1], [1]])
      fireEvent.click(deck.getByRole('radio', { name: 'PARAR' }))
      expect(actions.setEndMode).toHaveBeenCalledWith('stop')
      fireEvent.click(deck.getByRole('button', { name: 'Tempos da pré-contagem: 4' }))
      expect(actions.cyclePrecountBeats).toHaveBeenCalledTimes(1)
      fireEvent.click(deck.getByRole('button', { name: 'Metrônomo' }))
      expect(actions.openMetronome).toHaveBeenCalledTimes(1)
      unmount()
    }
  })

  it('EDITAR: marca, e o COMPASSO abre embaixo com o compasso de agora', () => {
    const { actions } = renderPocket({ editMode: true, isPlaying: false })
    fireEvent.click(screen.getByRole('button', { name: 'Marcar Ponte' }))
    expect(actions.markSection).toHaveBeenCalledWith('Ponte')
    const meter = screen.getByRole('button', { name: /^COMPASSO/ })
    expect(meter.textContent).toContain('4/4')
    expect(screen.queryByRole('dialog', { name: 'Compasso da música' })).toBeNull()
    fireEvent.click(meter)
    expect(screen.getByRole('dialog', { name: 'Compasso da música' })).toBeTruthy()
  })

  it('ferramentas do admin só pra admin', () => {
    const slots = { repertoire: null, adminTools: <p>ferramentas do admin</p> }
    const { rerender } = renderPocket({ editMode: true }, { slots })
    expect(screen.queryByText('ferramentas do admin')).toBeNull()
    rerender({ app: { ...VIEW.app, isAdmin: true } }, { slots })
    expect(screen.getByText('ferramentas do admin')).toBeTruthy()
  })
})

describe('mixer sem altura', () => {
  const sized = (height: number) => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.hasAttribute('data-mixer-scroll') ? height : 0 })
    // O jsdom não tem ResizeObserver: este avisa na hora, como o navegador faz antes de pintar.
    vi.stubGlobal('ResizeObserver', class { private cb: () => void; constructor(cb: () => void) { this.cb = cb } observe() { this.cb() } unobserve() {} disconnect() {} })
  }
  it.each([[320, 'false'], [240, 'false'], [239, 'coluna'], [126, 'coluna'], [125, 'linha'], [100, 'linha']])('canal de %s px: pan, M e S ao lado do fader = %s', (height, beside) => {
    sized(height)
    renderPocket()
    open('mixer')
    expect(document.querySelector('[data-channel-strip]')?.getAttribute('data-beside')).toBe(beside)
    // Em qualquer arrumação o canal tem tudo: pan, fader, M, S e o nome.
    const strip = within(screen.getByRole('group', { name: 'Canal Bateria' }))
    for (const name of ['Pan Bateria', 'Volume Bateria']) expect(strip.getByRole('slider', { name })).toBeTruthy()
    for (const name of ['Mudo', 'Solo']) expect(strip.getByTitle(name)).toBeTruthy()
    expect(strip.getByText('Bateria')).toBeTruthy()
  })
})

describe('letra e cifra', () => {
  it('a cifra vem no tom que o palco toca, e TELA CHEIA abre o teleprompter', () => {
    const { actions } = renderPocket()
    open('letra')
    expect(document.querySelector('[data-pocket-part="letra"]')?.textContent).toContain('Grande é o Senhor')
    fireEvent.click(screen.getByRole('radio', { name: 'CIFRA' }))
    // G com +2 toca em A: os acordes sobem junto.
    expect(document.querySelector('[data-pocket-part="letra"] pre')?.textContent).toMatch(/A\s+D/)
    fireEvent.click(screen.getByRole('button', { name: 'TELA CHEIA' }))
    expect(actions.openLyrics).toHaveBeenCalledTimes(1)
  })

  it('a letra sincronizada acende a frase de agora; sem letra nem cifra, diz por onde elas entram', () => {
    const { rerender } = renderPocket({}, { clock: clockAt(12.5) })
    open('letra')
    frame()
    expect(document.querySelector('[aria-current="true"]')?.textContent).toBe('e mui digno de louvor')
    rerender({}, { words: null })
    expect(screen.getByText('Esta música ainda não tem letra')).toBeTruthy()
  })
})

describe('repertório na aba', () => {
  const panel = (badge?: React.ReactNode) => (
    <RepertoirePanel
      place="aba" open songs={[{ id: 's1', name: 'Grande É o Senhor' }]} activeIndex={0} isPlaying={false} notes="" badge={badge}
      onNotesChange={vi.fn()} onSelect={vi.fn()} onReorder={vi.fn()} onRemove={vi.fn()} onRename={vi.fn()} onNew={vi.fn()} onExport={vi.fn()} onImport={vi.fn()} onClose={vi.fn()}
    />
  )
  it('é a tela da aba: sem o X, com as Anotações, e o selo do Livre no título', () => {
    renderPocket({}, { slots: { repertoire: panel(<span>LIVRE · 2 de 3</span>) } })
    open('repertorio')
    expect(screen.getByRole('button', { name: /^Grande É o Senhor/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Fechar repertório' })).toBeNull()
    expect(screen.getByLabelText('Anotações')).toBeTruthy()
    expect(screen.getByText('LIVRE · 2 de 3')).toBeTruthy()
  })
})

describe('teclado', () => {
  it('os atalhos do palco valem no palco de bolso, e desligam com uma janela aberta', () => {
    const { actions, rerender } = renderPocket()
    fireEvent.keyDown(document.body, { code: 'Space', key: ' ' })
    expect(actions.togglePlay).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document.body, { code: 'Digit3', key: '3' })
    expect(actions.tapSection).toHaveBeenCalledWith(2)
    rerender({}, { keyboardEnabled: false })
    fireEvent.keyDown(document.body, { code: 'Space', key: ' ' })
    expect(actions.togglePlay).toHaveBeenCalledTimes(1)
  })
})
