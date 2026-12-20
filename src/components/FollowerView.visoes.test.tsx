// @vitest-environment jsdom
// O celular da banda na linguagem do palco (2026-12-20): as cinco visões (SEÇÃO, LETRA, CIFRA,
// REPERTÓRIO e ANOTAÇÕES), o que aparece pra quem só segue e o que é só de quem controla. Músicas,
// letras e anotações inventadas.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { FollowerView } from './FollowerView'
import { buildPayload, INITIAL_STATE, readHostState, type FollowerState } from '../hooks/useLiveSync'
import { oldLanguageClasses } from '../test/psLanguage'
import type { WsMessage } from '../types'

type HostStatePayload = Extract<WsMessage, { type: 'HOST_STATE' }>['payload']

const TRAVESSAO = String.fromCharCode(0x2014)
const ABAS = ['SEÇÃO', 'LETRA', 'CIFRA', 'REPERTÓRIO', 'ANOTAÇÕES']
const NOTAS = '1. Abertura sem pausa\n2. Ceia depois da 3ª música\n\nBateria entra só no refrão'

const BASE: FollowerState = {
  ...INITIAL_STATE,
  isPlaying: true,
  currentTime: 83,
  songName: 'Banda Exemplo - Manhã de Domingo',
  currentMarker: { id: 'm2', time: 60, label: 'Refrão', color: '#FF6B35' },
  nextMarkerLabel: 'Ponte',
  nextSong: { name: 'Casa Cheia', originalKey: 'D', pitch: 2, bpm: 72 },
  lyrics: 'Primeira frase inventada\nSegunda frase inventada',
  chords: 'Tom: E\nE  B  C#m  A\nPrimeira frase inventada',
  originalKey: 'E',
  pitch: 2,
  setlist: ['Portas Abertas', 'Banda Exemplo - Manhã de Domingo', 'Casa Cheia', 'Sem Tom'],
  setlistKeys: ['G', 'F#', 'E', null],
  activeIndex: 1,
  sections: [{ label: 'Verso', color: '#10b981' }, { label: 'Refrão', color: '#FF6B35' }, { label: 'Ponte', color: '#8b5cf6' }],
  channels: [{ id: 'c1', name: 'Bateria', volume: 1, muted: false, soloed: false }, { id: 'c2', name: 'Baixo', volume: 0.8, muted: true, soloed: false }],
  notes: NOTAS,
}
/** Quem só segue e quem controla (no Studio, com as seções). */
const SEGUE: FollowerState = { ...BASE, controlEnabled: false, bandSectionsEnabled: true }
const CONTROLA: FollowerState = { ...BASE, controlEnabled: true, bandSectionsEnabled: true }

function mount(state: FollowerState, isConnected = true) {
  const sendCommand = vi.fn()
  const ui = (s: FollowerState, connected = isConnected) => <FollowerView state={s} isConnected={connected} sendCommand={sendCommand} />
  const r = render(ui(state))
  return { sendCommand, container: r.container, unmount: r.unmount, update: (s: FollowerState, connected?: boolean) => r.rerender(ui(s, connected)) }
}
const aba = (nome: string) => screen.getByRole('tab', { name: new RegExp(`^${nome}`) })
const abrir = (nome: string) => fireEvent.click(aba(nome))
const painel = () => screen.getByRole('tabpanel')
const aberta = () => ABAS.filter((a) => aba(a).getAttribute('aria-selected') === 'true')
const temAviso = () => aba('ANOTAÇÕES').querySelector('[data-novo]') !== null

beforeEach(() => { localStorage.clear() })
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('a troca de visão é igual pra todos', () => {
  it('quem só segue e quem controla têm as mesmas cinco abas, e cada uma abre a visão dela', () => {
    for (const state of [SEGUE, CONTROLA]) {
      const { unmount } = mount(state)
      expect(screen.getAllByRole('tab')).toHaveLength(5)
      for (const a of ABAS) {
        abrir(a)
        expect(aberta()).toEqual([a])
      }
      unmount()
      localStorage.clear()
    }
  })

  it('a visão escolhida fica guardada no aparelho e volta ao reabrir', () => {
    const { unmount } = mount(SEGUE)
    expect(aberta()).toEqual(['LETRA'])
    abrir('ANOTAÇÕES')
    unmount()
    mount(SEGUE)
    expect(aberta()).toEqual(['ANOTAÇÕES'])
  })

  it('escolha guardada que não existe mais, ou aparelho sem armazenamento: abre na LETRA e segue trocando', () => {
    mount(SEGUE).unmount()
    for (let i = 0; i < localStorage.length; i++) localStorage.setItem(localStorage.key(i)!, 'qualquer coisa')
    localStorage.setItem('ps-follower-view', 'qualquer coisa')
    const primeira = mount(SEGUE)
    expect(aberta()).toEqual(['LETRA'])
    primeira.unmount()

    vi.stubGlobal('localStorage', { getItem() { throw new Error('bloqueado') }, setItem() { throw new Error('bloqueado') } })
    mount(SEGUE)
    expect(aberta()).toEqual(['LETRA'])
    abrir('REPERTÓRIO')
    expect(aberta()).toEqual(['REPERTÓRIO'])
  })

  it('as setas do teclado trocam de aba (um teclado ou pedal ligado no tablet)', () => {
    mount(SEGUE)
    fireEvent.keyDown(aba('LETRA'), { key: 'ArrowRight' })
    expect(aberta()).toEqual(['CIFRA'])
    fireEvent.keyDown(aba('CIFRA'), { key: 'End' })
    expect(aberta()).toEqual(['ANOTAÇÕES'])
    fireEvent.keyDown(aba('ANOTAÇÕES'), { key: 'ArrowRight' })
    expect(aberta()).toEqual(['SEÇÃO'])
  })
})

describe('REPERTÓRIO pra todo mundo', () => {
  it('quem só segue vê o número, o nome e o tom de cada música, com a atual marcada', () => {
    mount(SEGUE)
    abrir('REPERTÓRIO')
    const itens = within(painel()).getAllByRole('listitem')
    expect(itens).toHaveLength(4)
    expect(itens[0].textContent).toContain('1')
    expect(itens[0].textContent).toContain('Portas Abertas')
    expect(itens[0].textContent).toContain('G')
    // O título como o palco mostra ("Artista - Título" separado), com o tom que a música toca.
    expect(within(itens[1]).getByText('Manhã de Domingo')).toBeTruthy()
    expect(within(itens[1]).getByText('F#')).toBeTruthy()
    expect(itens.map((li) => li.getAttribute('aria-current'))).toEqual([null, 'true', null, null])
    // Sem tom, nada no lugar dele.
    expect(itens[3].textContent).toContain('Sem Tom')
    expect(itens[3].textContent).not.toMatch(/null|undefined|\?/)
  })

  it('pra quem só segue a lista não tem botão e o toque não manda comando', () => {
    const { sendCommand } = mount(SEGUE)
    abrir('REPERTÓRIO')
    expect(within(painel()).queryAllByRole('button')).toHaveLength(0)
    for (const li of within(painel()).getAllByRole('listitem')) {
      fireEvent.click(li)
      for (const el of li.querySelectorAll('*')) fireEvent.click(el)
    }
    expect(sendCommand).not.toHaveBeenCalled()
  })

  it('parado, quem controla troca de música com um toque e continua na lista', () => {
    const { sendCommand } = mount({ ...CONTROLA, isPlaying: false })
    abrir('REPERTÓRIO')
    fireEvent.click(within(painel()).getByRole('button', { name: /Casa Cheia/ }))
    expect(sendCommand).toHaveBeenCalledTimes(1)
    expect(sendCommand).toHaveBeenCalledWith('select-song', { index: 2 })
    expect(aberta()).toEqual(['REPERTÓRIO'])
  })

  // A regra do palco (tocando, o que mexe na música pede dois toques): a lista fica aberta na mão do
  // músico, e um esbarrão não pode trocar a música no meio do culto.
  it('tocando, o primeiro toque só pergunta e o segundo troca; o toque que quica não conta', () => {
    vi.useFakeTimers()
    try {
      const { sendCommand } = mount(CONTROLA)
      abrir('REPERTÓRIO')
      const linha = () => within(painel()).getByRole('button', { name: /Casa Cheia/ })
      fireEvent.click(linha())
      expect(sendCommand).not.toHaveBeenCalled()
      expect(linha().textContent).toContain('TROCAR?')
      expect(linha().getAttribute('aria-label')).toBe('Toque de novo pra trocar para Casa Cheia')
      act(() => { vi.advanceTimersByTime(200) })
      fireEvent.click(linha())
      expect(sendCommand).not.toHaveBeenCalled()
      act(() => { vi.advanceTimersByTime(300) })
      fireEvent.click(linha())
      expect(sendCommand).toHaveBeenCalledTimes(1)
      expect(sendCommand).toHaveBeenCalledWith('select-song', { index: 2 })
      expect(linha().textContent).not.toContain('TROCAR?')
    } finally { vi.useRealTimers() }
  })

  it('a pergunta some sozinha em 3 s, ao tocar em outra música e quando a música de agora muda', () => {
    vi.useFakeTimers()
    try {
      const { sendCommand, update } = mount(CONTROLA)
      abrir('REPERTÓRIO')
      const linha = (nome: RegExp) => within(painel()).getByRole('button', { name: nome })
      const perguntando = () => within(painel()).queryAllByText('TROCAR?').length
      fireEvent.click(linha(/Casa Cheia/))
      fireEvent.click(linha(/Sem Tom/))
      expect(perguntando()).toBe(1)
      expect(linha(/Sem Tom/).textContent).toContain('TROCAR?')
      act(() => { vi.advanceTimersByTime(3000) })
      expect(perguntando()).toBe(0)
      fireEvent.click(linha(/Casa Cheia/))
      update({ ...CONTROLA, activeIndex: 3 })
      expect(perguntando()).toBe(0)
      expect(sendCommand).not.toHaveBeenCalled()
    } finally { vi.useRealTimers() }
  })

  it('o aviso em cima da lista diz quantos toques trocam', () => {
    const { update } = mount(CONTROLA)
    abrir('REPERTÓRIO')
    expect(painel().textContent).toContain('toque 2 vezes pra trocar')
    update({ ...CONTROLA, isPlaying: false })
    expect(painel().textContent).toContain('toque pra trocar')
    update(SEGUE)
    expect(painel().textContent).not.toContain('trocar')
  })

  it('perdeu o controle com a lista aberta: os botões somem e a lista continua', () => {
    const { update } = mount(CONTROLA)
    abrir('REPERTÓRIO')
    expect(within(painel()).getAllByRole('button')).toHaveLength(4)
    update(SEGUE)
    expect(within(painel()).queryAllByRole('button')).toHaveLength(0)
    expect(within(painel()).getAllByRole('listitem')).toHaveLength(4)
  })
})

describe('ANOTAÇÕES pra todo mundo, só leitura', () => {
  it('quem só segue e quem controla leem o texto com as quebras de linha, sem campo pra escrever', () => {
    for (const state of [SEGUE, CONTROLA]) {
      const { unmount } = mount(state)
      abrir('ANOTAÇÕES')
      const texto = painel().querySelector('[data-anotacoes]')!
      expect(texto.textContent).toBe(NOTAS)
      expect(texto.className.split(/\s+/)).toContain('whitespace-pre-wrap')
      expect(within(painel()).queryByRole('textbox')).toBeNull()
      expect(within(painel()).queryAllByRole('button')).toHaveLength(0)
      unmount()
      localStorage.clear()
    }
  })

  it('texto no teto de 4.000 caracteres avisa que continua no computador', () => {
    const { update } = mount({ ...SEGUE, notes: 'a'.repeat(3999) })
    abrir('ANOTAÇÕES')
    expect(painel().textContent).not.toContain('computador')
    update({ ...SEGUE, notes: 'a'.repeat(4000) })
    expect(painel().textContent).toContain('continua no computador')
  })

  it('o ponto na aba avisa que mudou desde a última vez que a pessoa abriu', () => {
    const { update, unmount } = mount(SEGUE)
    // Nunca abriu e tem texto: avisa, também pro leitor de tela.
    expect(temAviso()).toBe(true)
    expect(aba('ANOTAÇÕES').textContent).toMatch(/novidade/)
    abrir('ANOTAÇÕES')
    expect(temAviso()).toBe(false)
    abrir('LETRA')
    expect(temAviso()).toBe(false)
    // O computador mudou o texto com a pessoa em outra aba.
    update({ ...SEGUE, notes: `${NOTAS}\nPastor sobe no fim` })
    expect(temAviso()).toBe(true)
    // Mudou com a aba aberta: já está na tela, não avisa depois.
    abrir('ANOTAÇÕES')
    update({ ...SEGUE, notes: 'Só violão na última' })
    abrir('LETRA')
    expect(temAviso()).toBe(false)
    // Reabriu o celular com o mesmo texto: continua visto.
    unmount()
    const de_novo = mount({ ...SEGUE, notes: 'Só violão na última' })
    expect(temAviso()).toBe(false)
    de_novo.update({ ...SEGUE, notes: 'Só violão na última, sem bateria' })
    expect(temAviso()).toBe(true)
  })

  it('sem texto não há aviso, e apagar o texto tira o aviso', () => {
    const { update } = mount({ ...SEGUE, notes: '' })
    expect(temAviso()).toBe(false)
    update({ ...SEGUE, notes: 'Recado' })
    expect(temAviso()).toBe(true)
    update({ ...SEGUE, notes: '   \n ' })
    expect(temAviso()).toBe(false)
  })

  it('o aparelho do músico não guarda o que está escrito nas anotações', () => {
    mount(SEGUE)
    abrir('ANOTAÇÕES')
    const guardado = Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i)!)).join('\n')
    expect(guardado).not.toContain('Ceia')
    expect(guardado).not.toContain('Abertura')
  })
})

describe('host de versão anterior (sem os campos novos)', () => {
  const antigo = (): HostStatePayload => {
    const payload: Partial<HostStatePayload> = { ...buildPayload(BASE) }
    delete payload.notes
    delete payload.setlistKeys
    return payload as HostStatePayload
  }

  it('o repertório aparece sem os tons, as anotações mostram a frase e nenhum lixo vai pra tela', () => {
    const { container } = mount(readHostState(antigo(), false))
    abrir('REPERTÓRIO')
    const itens = within(painel()).getAllByRole('listitem')
    expect(itens).toHaveLength(4)
    expect(itens[0].textContent).toBe('1Portas Abertas')
    expect(temAviso()).toBe(false)
    abrir('ANOTAÇÕES')
    expect(painel().textContent).toContain('Nenhuma anotação ainda')
    for (const a of ABAS) {
      abrir(a)
      expect(container.textContent).not.toMatch(/undefined|null|NaN|\[object/)
    }
  })

  it('campos estragados também não quebram a tela', () => {
    const estragado = { ...antigo(), notes: 12, setlistKeys: 'G', setlist: undefined, sections: null, channels: undefined } as unknown as HostStatePayload
    const { container } = mount(readHostState(estragado, true))
    for (const a of ABAS) {
      abrir(a)
      expect(container.textContent).not.toMatch(/undefined|null|NaN|\[object/)
    }
  })
})

describe('SEÇÃO', () => {
  it('mostra a seção atual grande e a próxima; a faixa de cima sai pra não repetir', () => {
    mount(SEGUE)
    abrir('SEÇÃO')
    expect(screen.getAllByText('Refrão')).toHaveLength(1)
    expect(within(painel()).getByText('Refrão')).toBeTruthy()
    expect(screen.getAllByText('Ponte')).toHaveLength(1)
    expect(within(painel()).queryAllByRole('button')).toHaveLength(0)
  })

  it('antes da primeira seção mostra a que vem, sem dizer que ela é a de agora', () => {
    mount({ ...SEGUE, currentMarker: null, nextMarkerLabel: 'Verso' })
    abrir('SEÇÃO')
    expect(within(painel()).getByText('Verso').style.color).toBe('rgb(16, 185, 129)')
    expect(painel().textContent).toContain('PRÓXIMA')
    expect(painel().textContent).not.toContain('AGORA')
  })

  it('com pulo armado mostra o alvo e a contagem grande, uma vez só', () => {
    mount({ ...SEGUE, armed: { index: 0, label: 'Verso', color: '#10b981', kind: 'proxima', plays: 1 }, countBeat: 3, countTotal: 4 })
    abrir('SEÇÃO')
    const faixa = screen.getByTestId('faixa-armada')
    expect(painel().contains(faixa)).toBe(true)
    expect(faixa.textContent).toContain('PRÓXIMA: Verso')
    expect(screen.getAllByTestId('bolinha-contagem').filter((b) => b.getAttribute('data-acesa') === 'true')).toHaveLength(3)
    expect(screen.queryByText('Ponte')).toBeNull()
  })

  it('quem controla, no Studio, repete N vezes, sem parar, volta pra seção e sai do loop', () => {
    const { sendCommand, update } = mount(CONTROLA)
    abrir('SEÇÃO')
    const p = within(painel())
    fireEvent.click(p.getByRole('button', { name: 'Repetir Refrão 2 vezes' }))
    expect(sendCommand).toHaveBeenLastCalledWith('arm-loop', { index: 1, value: 2 })
    fireEvent.click(p.getByRole('button', { name: 'Mais vezes' }))
    fireEvent.click(p.getByRole('button', { name: 'Repetir Ponte 3 vezes' }))
    expect(sendCommand).toHaveBeenLastCalledWith('arm-loop', { index: 2, value: 3 })
    for (let i = 0; i < 12; i++) fireEvent.click(p.getByRole('button', { name: 'Menos vezes' }))
    fireEvent.click(p.getByRole('button', { name: 'Repetir Verso 1 vez' }))
    expect(sendCommand).toHaveBeenLastCalledWith('arm-loop', { index: 0, value: 1 })
    for (let i = 0; i < 12; i++) fireEvent.click(p.getByRole('button', { name: 'Mais vezes' }))
    fireEvent.click(p.getByRole('button', { name: 'Repetir Verso 9 vezes' }))
    expect(sendCommand).toHaveBeenLastCalledWith('arm-loop', { index: 0, value: 9 })
    fireEvent.click(p.getByRole('button', { name: 'Repetir Refrão sem parar' }))
    expect(sendCommand).toHaveBeenLastCalledWith('arm-loop', { index: 1, value: -1 })
    fireEvent.click(p.getByRole('button', { name: 'Voltar pra Verso no fim da atual' }))
    expect(sendCommand).toHaveBeenLastCalledWith('arm-jump', { index: 0 })
    expect(p.queryByRole('button', { name: 'Sair da repetição' })).toBeNull()

    update({ ...CONTROLA, activeLoop: { index: 1, remaining: 2 } })
    expect(painel().textContent).toContain('faltam 2')
    update({ ...CONTROLA, activeLoop: { index: 1, remaining: 1 } })
    expect(painel().textContent).toContain('falta 1')
    update({ ...CONTROLA, activeLoop: { index: 1, remaining: 'infinite' } })
    expect(painel().textContent).toContain('sem parar')
    fireEvent.click(within(painel()).getByRole('button', { name: 'Sair da repetição' }))
    expect(sendCommand).toHaveBeenLastCalledWith('cancel-loop')
  })

  it('a repetição ligada aparece na aba SEÇÃO em qualquer visão (o palco antigo não manda o pulo armado)', () => {
    const { update } = mount({ ...CONTROLA, activeLoop: { index: 1, remaining: 2 } })
    expect(aberta()).toEqual(['LETRA'])
    const selo = () => aba('SEÇÃO').querySelector('[data-repeticao]')
    expect(selo()!.textContent).toBe('2')
    expect(aba('SEÇÃO').textContent).toContain('faltam 2 repetições')
    update({ ...CONTROLA, activeLoop: { index: 1, remaining: 'infinite' } })
    expect(selo()!.querySelector('svg')).not.toBeNull()
    expect(aba('SEÇÃO').textContent).toContain('repetindo sem parar')
    update(CONTROLA)
    expect(selo()).toBeNull()
  })

  it('sem o controle das seções (Pro) ou só seguindo, a lista de comandos não aparece', () => {
    for (const state of [{ ...CONTROLA, bandSectionsEnabled: false }, SEGUE]) {
      const { unmount } = mount(state)
      abrir('SEÇÃO')
      expect(within(painel()).queryAllByRole('button')).toHaveLength(0)
      unmount()
      localStorage.clear()
    }
  })

  it('quem só segue também sabe que a seção está repetindo sem parar', () => {
    mount({ ...SEGUE, activeLoop: { index: 1, remaining: 'infinite' } })
    abrir('SEÇÃO')
    expect(painel().textContent).toContain('repetindo sem parar')
  })
})

describe('LETRA e CIFRA', () => {
  it('a letra sincronizada destaca a frase de agora', () => {
    mount({ ...SEGUE, lyricsSynced: '[00:10.00] Frase um\n[01:20.00] Frase dois\n[01:40.00] Frase três\n[01:50.00]', currentTime: 83 })
    const agora = painel().querySelectorAll('[aria-current="true"]')
    expect(agora).toHaveLength(1)
    expect(agora[0].textContent).toBe('Frase dois')
    // Marca sem texto (só instrumental) vira uma nota, como antes.
    expect(painel().textContent).toContain('♪')
  })

  it('letra sincronizada sem a letra corrida também aparece na LETRA', () => {
    mount({ ...SEGUE, lyrics: null, lyricsSynced: '[00:10.00] Só sincronizada' })
    expect(aberta()).toEqual(['LETRA'])
    expect(painel().textContent).toContain('Só sincronizada')
  })

  it('música sem letra e com cifra mostra a cifra sozinha, avisando; a próxima com letra volta pra letra', () => {
    const { update } = mount({ ...SEGUE, lyrics: null })
    expect(aberta()).toEqual(['CIFRA'])
    expect(painel().textContent).toContain('Sem letra nesta música')
    update({ ...SEGUE, songName: 'Casa Cheia', activeIndex: 2 })
    expect(aberta()).toEqual(['LETRA'])
  })

  it('tocar na aba vale nesta música, mesmo vazia: a frase diz onde tem conteúdo', () => {
    const { update } = mount({ ...SEGUE, lyrics: null })
    abrir('LETRA')
    expect(aberta()).toEqual(['LETRA'])
    expect(painel().textContent).toContain('Esta música ainda não tem letra')
    expect(painel().textContent).toContain('CIFRA')
    // Na música seguinte sem letra, a cifra volta a aparecer sozinha.
    update({ ...SEGUE, lyrics: null, songName: 'Casa Cheia', activeIndex: 2 })
    expect(aberta()).toEqual(['CIFRA'])
  })
})

describe('visão sem conteúdo diz o que fazer', () => {
  const VAZIO: FollowerState = { ...SEGUE, lyrics: null, chords: null, currentMarker: null, nextMarkerLabel: null, sections: [], notes: '', setlist: [], setlistKeys: [], nextSong: null }

  it('cada aba vazia tem a frase dela', () => {
    mount(VAZIO)
    const frases: Record<string, RegExp> = {
      'SEÇÃO': /ainda não tem seções/, 'LETRA': /ainda não tem letra/, 'CIFRA': /ainda não tem cifra/,
      'REPERTÓRIO': /repertório está vazio/i, 'ANOTAÇÕES': /Nenhuma anotação ainda/,
    }
    for (const [a, frase] of Object.entries(frases)) {
      abrir(a)
      expect(painel().textContent, a).toMatch(frase)
    }
  })

  it('a LETRA vazia aponta a aba que tem conteúdo', () => {
    const { update } = mount({ ...VAZIO, setlist: BASE.setlist })
    expect(painel().textContent).toContain('REPERTÓRIO')
    update({ ...VAZIO, setlist: BASE.setlist, notes: NOTAS })
    expect(painel().textContent).toContain('ANOTAÇÕES')
  })

  it('sem música ainda: espera o computador; sem conexão, manda conferir o Wi-Fi', () => {
    const { update } = mount(INITIAL_STATE, true)
    expect(painel().textContent).toContain('Esperando o computador')
    update(INITIAL_STATE, false)
    expect(painel().textContent).toContain('Wi-Fi')
  })
})

describe('topo, rodapé e o que é só de quem controla', () => {
  it('quem só segue não tem nenhum botão de comando em visão nenhuma', () => {
    const { sendCommand } = mount(SEGUE)
    for (const a of ABAS) {
      abrir(a)
      expect(screen.queryAllByRole('button')).toHaveLength(0)
    }
    expect(sendCommand).not.toHaveBeenCalled()
  })

  it('quem controla tem o transporte, o tom, o MIXER e os PADS, com os mesmos comandos de sempre', () => {
    const { sendCommand, update } = mount(CONTROLA)
    fireEvent.click(screen.getByTitle('Música anterior'))
    expect(sendCommand).toHaveBeenLastCalledWith('prev')
    fireEvent.click(screen.getByTitle('Próxima música'))
    expect(sendCommand).toHaveBeenLastCalledWith('next')
    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }))
    expect(sendCommand).toHaveBeenLastCalledWith('toggle-play')
    update({ ...CONTROLA, isPlaying: false })
    expect(screen.getByRole('button', { name: 'Tocar' })).toBeTruthy()
    fireEvent.click(screen.getByTitle('Subir meio tom'))
    expect(sendCommand).toHaveBeenLastCalledWith('set-pitch', { value: 3 })
    fireEvent.click(screen.getByTitle('Descer meio tom'))
    expect(sendCommand).toHaveBeenLastCalledWith('set-pitch', { value: 1 })
    update({ ...CONTROLA, pitch: 12 })
    fireEvent.click(screen.getByTitle('Subir meio tom'))
    expect(sendCommand).toHaveBeenLastCalledWith('set-pitch', { value: 12 })
    expect(screen.getByTitle('Mixer')).toBeTruthy()
    expect(screen.getByTitle('Pads')).toBeTruthy()
    // Sem canais não há o que mixar.
    update({ ...CONTROLA, channels: [] })
    expect(screen.queryByTitle('Mixer')).toBeNull()
  })

  it('mixer: mudo e solo mandam o canal; pads: a nota e o volume', () => {
    const { sendCommand } = mount({ ...CONTROLA, activePad: 'D' })
    fireEvent.click(screen.getByTitle('Mixer'))
    const mixer = screen.getByRole('dialog', { name: 'Mixer' })
    expect(within(mixer).getByRole('slider', { name: 'Volume de Bateria' })).toBeTruthy()
    fireEvent.click(within(mixer).getByRole('button', { name: 'Mudo em Bateria' }))
    expect(sendCommand).toHaveBeenLastCalledWith('toggle-mute', { id: 'c1' })
    fireEvent.click(within(mixer).getByRole('button', { name: 'Solo em Baixo' }))
    expect(sendCommand).toHaveBeenLastCalledWith('toggle-solo', { id: 'c2' })
    expect(within(mixer).getByRole('button', { name: 'Mudo em Baixo' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(within(mixer).getByRole('button', { name: /Fechar/ }))
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByTitle('Pads'))
    const pads = screen.getByRole('dialog', { name: 'Pads' })
    expect(within(pads).getAllByRole('button', { name: /^Pad / })).toHaveLength(12)
    expect(within(pads).getByRole('button', { name: 'Pad D' }).getAttribute('aria-pressed')).toBe('true')
    // O pad no tom em que a música toca (E com +2) é marcado, como no painel do palco.
    fireEvent.click(within(pads).getByRole('button', { name: 'Pad F#, tom da música' }))
    expect(sendCommand).toHaveBeenLastCalledWith('play-pad', { id: 'F#' })
    fireEvent.change(within(pads).getByRole('slider', { name: 'Volume dos pads' }), { target: { value: '0.4' } })
    expect(sendCommand).toHaveBeenLastCalledWith('set-pad-volume', { value: 0.4 })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('o painel aberto fecha no toque fora e quando o controle é tirado', () => {
    const { update } = mount(CONTROLA)
    fireEvent.click(screen.getByTitle('Mixer'))
    fireEvent.click(screen.getByRole('dialog').parentElement!)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByTitle('Pads'))
    update(SEGUE)
    expect(screen.queryByRole('dialog')).toBeNull()
    // Voltou o controle: o painel não reabre sozinho.
    update(CONTROLA)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a conexão: LED musgo sincronizado, âmbar com "Reconectando" quando cai', () => {
    const { update } = mount(SEGUE)
    expect(screen.getByRole('img', { name: 'Sincronizado' })).toBeTruthy()
    expect(screen.queryByText('Reconectando')).toBeNull()
    update(SEGUE, false)
    expect(screen.queryByRole('img', { name: 'Sincronizado' })).toBeNull()
    const aviso = screen.getByText('Reconectando')
    expect(aviso.className).toContain('text-ps-alert')
    // Caiu: o que já estava na tela continua.
    expect(painel().textContent).toContain('Primeira frase inventada')
  })

  it('o TOM é o que o palco toca, com o quanto mudou; sem tom original não inventa', () => {
    const { container, update } = mount(SEGUE)
    const tom = () => container.querySelector('[data-tom]')!
    expect(within(tom() as HTMLElement).getByText('F#')).toBeTruthy()
    expect(tom().textContent).toContain('+2')
    update({ ...SEGUE, originalKey: 'Bb', pitch: 0 })
    expect(within(tom() as HTMLElement).getByText('A#')).toBeTruthy()
    update({ ...SEGUE, originalKey: null, pitch: 2 })
    expect(tom().textContent!.match(/\+2/g)).toHaveLength(1)
    update({ ...SEGUE, originalKey: null, pitch: 0 })
    expect(tom().textContent).toBe('TOM?')
  })

  it('o rodapé mostra a próxima música com tom e BPM, o estado e o tempo', () => {
    const { container, update } = mount(SEGUE)
    const rodape = container.querySelector('footer')!
    expect(rodape.textContent).toContain('Casa Cheia')
    expect(within(rodape).getByText('E')).toBeTruthy()
    expect(rodape.textContent).toContain('72 BPM')
    expect(rodape.textContent).toContain('TOCANDO')
    expect(rodape.textContent).toContain('1:23')
    update({ ...SEGUE, isPlaying: false, nextSong: null, activeIndex: 3 })
    expect(rodape.textContent).toContain('PAUSADO')
    expect(rodape.textContent).toContain('Fim do repertório')
    // Sem próxima, mas sem ser a última (o Livre que ficou sem música atual): não diz que acabou.
    update({ ...SEGUE, songName: null, nextSong: null, activeIndex: 3 })
    expect(rodape.textContent).not.toContain('Fim do repertório')
  })
})

describe('linguagem do palco', () => {
  it('nenhuma classe do visual antigo, nenhum texto cortado com reticências e nenhum travessão', () => {
    const armado: FollowerState = { ...CONTROLA, armed: { index: 2, label: 'Ponte', color: '#8b5cf6', kind: 'proxima', plays: 1 }, countBeat: 2, countTotal: 4, activeLoop: { index: 1, remaining: 2 } }
    for (const state of [SEGUE, armado, INITIAL_STATE, { ...SEGUE, lyrics: null, chords: null, notes: '', sections: [], currentMarker: null }]) {
      const { container, unmount } = mount(state)
      const conferir = (onde: string) => {
        expect(oldLanguageClasses(container), onde).toEqual([])
        expect(container.innerHTML, onde).not.toMatch(/\btruncate\b|text-ellipsis|line-clamp/)
        expect(container.innerHTML, onde).not.toContain(TRAVESSAO)
        expect(container.textContent, onde).not.toMatch(/\bstems?\b/i)
      }
      for (const a of ABAS) { abrir(a); conferir(a) }
      for (const t of ['Mixer', 'Pads']) {
        const b = screen.queryByTitle(t)
        if (!b) continue
        fireEvent.click(b)
        conferir(t)
        fireEvent.keyDown(document, { key: 'Escape' })
      }
      unmount()
      localStorage.clear()
    }
  })

  it('a raiz leva o data-follower-view (o scripts/verify-lan confere que a tela da banda montou)', () => {
    const { container } = mount(INITIAL_STATE, false)
    expect(container.querySelectorAll('[data-follower-view]')).toHaveLength(1)
  })
})
