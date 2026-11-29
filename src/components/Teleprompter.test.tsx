// @vitest-environment jsdom
// Teleprompter na linguagem do palco (Parte 3, faixa C). Saiu de dentro do App.tsx sem mudar o que
// mostra: sem seções, esperando a seção, a seção atual com a letra, o progresso e o nome da música.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Teleprompter, type TeleprompterProps } from './Teleprompter'
import { oldLanguageClasses } from '../test/psLanguage'
import { stageKeyAction } from './stage/stageKeys'

afterEach(cleanup)

function abrir(props: Partial<TeleprompterProps> = {}) {
  const onClose = vi.fn()
  render(
    <Teleprompter
      songName="Grande é o Senhor" hasMarkers marker={{ label: 'Refrão', color: '#FF6B35', lyrics: 'Grande é o Senhor\ne mui digno de louvor' }}
      currentTime={30} duration={120} onClose={onClose} {...props}
    />,
  )
  return { onClose }
}

const texto = () => document.body.textContent ?? ''

describe('Teleprompter: nada some', () => {
  it('seção atual: selo com o nome na cor da seção e a letra grande', () => {
    abrir()
    const selo = screen.getByText('Refrão')
    expect(selo.style.color).toBe('rgb(255, 107, 53)')
    const letra = screen.getByRole('heading', { level: 1 })
    expect(letra.textContent).toBe('Grande é o Senhor\ne mui digno de louvor')
    expect(letra.className).toContain('whitespace-pre-wrap')
  })

  it('seção sem cor usa o verde de antes; sem letra mostra reticências', () => {
    abrir({ marker: { label: 'Verso' } })
    expect(screen.getByText('Verso').style.color).toBe('rgb(16, 185, 129)')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('…')
  })

  it('sem seções marcadas diz isso; com seções e nenhuma atual, espera a próxima', () => {
    abrir({ hasMarkers: false, marker: null })
    expect(texto()).toContain('Nenhuma seção marcada nesta música.')
    cleanup()
    abrir({ marker: null })
    expect(texto()).toContain('Esperando a próxima seção...')
  })

  it('progresso da música e o nome dela embaixo', () => {
    abrir()
    expect(screen.getByRole('progressbar', { name: 'Posição na música' }).getAttribute('aria-valuenow')).toBe('25')
    expect(texto()).toContain('Grande é o Senhor')
    cleanup()
    abrir({ duration: 0, songName: null })
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0')
    expect(texto()).toContain('Nenhuma música aberta')
  })

  // Revisão macro BC (BC2-M7): a barra anda contínua, sem arredondar pro porcento inteiro (numa
  // música de 4 min, o arredondado pulava a cada 2,4 s).
  it('a barra anda sem arredondar: 10 s de 240 s é 4,17%', () => {
    abrir({ currentTime: 10, duration: 240 })
    const fill = screen.getByRole('progressbar').firstElementChild as HTMLElement
    expect(fill.style.width).toBe('4.17%')
  })

  it('o X fecha; nenhuma tecla é tratada aqui (Espaço e Esc continuam com o palco)', () => {
    const { onClose } = abrir()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar o teleprompter' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

// A letra sincronizada no teleprompter (pedido do dono, 2026-11-29): a frase cantada grande, a
// próxima menor embaixo, pelo tempo da música. Frases sintéticas.
describe('Teleprompter: a letra sincronizada', () => {
  const LRC = '[ti:Música Teste]\n[00:05.00]Primeira frase de teste\n[00:09.50]Segunda frase de teste\n[00:14.00]\n[00:20.00]Terceira frase depois do intervalo'
  const ver = (currentTime: number, extra: Partial<TeleprompterProps> = {}) => {
    cleanup()
    abrir({ lyricsSynced: LRC, currentTime, ...extra })
    return { agora: screen.getByRole('heading', { level: 1 }).textContent, proxima: document.querySelector('[data-teleprompter-next]')?.textContent ?? null }
  }

  it('a frase que está sendo cantada, grande, e a próxima menor embaixo, pelo tempo', () => {
    expect(ver(5)).toEqual({ agora: 'Primeira frase de teste', proxima: 'Segunda frase de teste' })
    expect(ver(9.4)).toEqual({ agora: 'Primeira frase de teste', proxima: 'Segunda frase de teste' })
    expect(ver(9.5)).toEqual({ agora: 'Segunda frase de teste', proxima: 'Terceira frase depois do intervalo' })
  })

  it('antes da primeira frase e no trecho sem letra, os três pontos; a próxima já aparece embaixo', () => {
    expect(ver(2)).toEqual({ agora: '…', proxima: 'Primeira frase de teste' })
    expect(ver(15)).toEqual({ agora: '…', proxima: 'Terceira frase depois do intervalo' })
    expect(ver(25)).toEqual({ agora: 'Terceira frase depois do intervalo', proxima: null })
  })

  it('o selo da seção continua em cima; sem seção marcada, a letra aparece assim mesmo', () => {
    ver(5)
    expect(screen.getByText('Refrão')).toBeTruthy()
    const semSecao = ver(5, { hasMarkers: false, marker: null })
    expect(semSecao.agora).toBe('Primeira frase de teste')
    expect(texto()).not.toContain('Nenhuma seção marcada nesta música.')
  })

  it('sem letra sincronizada (ou sem frase com texto), fica como hoje: a letra da seção', () => {
    for (const lyricsSynced of [null, '', '[ar:Artista]\n[00:03.00]']) {
      cleanup()
      abrir({ lyricsSynced })
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Grande é o Senhor\ne mui digno de louvor')
      expect(document.querySelector('[data-teleprompter-next]')).toBeNull()
    }
  })
})

// A cifra no teleprompter (v1.4.31): com cifra, a escolha "Letra | Cifra" (o kit de abas do palco),
// lembrada por aparelho; a cifra em fonte mono, com os espaços como estão, no tom que o palco toca e no
// maior tamanho em que a linha mais comprida cabe na largura. Cifra inventada.
describe('Teleprompter: a cifra', () => {
  const CIFRA = 'Tom: E\n\n[Intro] E  B  C#m  A\n\nE              B\nUma frase inventada pro teste da cifra'
  const KEY = 'ps-teleprompter-view'
  const caixa = () => document.querySelector<HTMLElement>('[data-teleprompter-chords]')
  const cifra = () => caixa()?.querySelector('pre') ?? null
  const aba = (nome: 'Letra' | 'Cifra') => screen.getByRole('tab', { name: nome })

  beforeEach(() => localStorage.clear())
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollWidth')
  })

  it('sem cifra nada muda: sem abas, a letra de sempre', () => {
    for (const chords of [undefined, null, '', '   \n ']) {
      cleanup()
      abrir({ chords })
      expect(screen.queryByRole('tablist')).toBeNull()
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Grande é o Senhor\ne mui digno de louvor')
    }
  })

  it('com cifra: as abas Letra e Cifra, abrindo na Letra; a Cifra mostra a cifra em mono, com os espaços', () => {
    abrir({ chords: CIFRA, originalKey: 'E', pitch: 0 })
    expect(screen.getByRole('tablist', { name: 'Letra ou cifra' })).toBeTruthy()
    expect(aba('Letra').getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Grande é o Senhor\ne mui digno de louvor')
    expect(caixa()).toBeNull()
    fireEvent.click(aba('Cifra'))
    expect(aba('Cifra').getAttribute('aria-selected')).toBe('true')
    expect(cifra()?.textContent).toBe(CIFRA)
    expect(cifra()?.className).toContain('whitespace-pre')
    expect(cifra()?.className).toContain('font-ps-mono')
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    // A rolagem de lado fica só na caixa da cifra.
    expect(caixa()?.className).toContain('overflow-x-auto')
    fireEvent.click(aba('Letra'))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Grande é o Senhor\ne mui digno de louvor')
  })

  it('a cifra sai no tom que o palco toca, e a linha "Tom:" mostra esse tom', () => {
    abrir({ chords: CIFRA, originalKey: 'E', pitch: 3 })
    fireEvent.click(aba('Cifra'))
    expect(cifra()?.textContent).toBe('Tom: G\n\n[Intro] G  D  Em   C\n\nG              D\nUma frase inventada pro teste da cifra')
  })

  it('a escolha fica lembrada no aparelho', () => {
    abrir({ chords: CIFRA })
    fireEvent.click(aba('Cifra'))
    expect(localStorage.getItem(KEY)).toBe('chords')
    cleanup()
    abrir({ chords: CIFRA })
    expect(aba('Cifra').getAttribute('aria-selected')).toBe('true')
    expect(cifra()).toBeTruthy()
    // Música sem cifra: a letra, sem trocar a escolha guardada.
    cleanup()
    abrir({ chords: null })
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy()
    expect(localStorage.getItem(KEY)).toBe('chords')
  })

  it('o armazenamento que falha não quebra: abre na Letra e troca assim mesmo', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado') })
    abrir({ chords: CIFRA })
    expect(aba('Letra').getAttribute('aria-selected')).toBe('true')
    fireEvent.click(aba('Cifra'))
    expect(cifra()?.textContent).toBe(CIFRA)
  })

  it('o tamanho encolhe até a linha mais comprida caber na largura, entre o mínimo e o máximo', () => {
    // Medida falsa: a caixa com a largura do teste e o texto mono com 0,6 em por letra.
    let largura = 600
    const longest = Math.max(...CIFRA.split('\n').map((l) => l.length))
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true, get(this: HTMLElement) { return this.hasAttribute('data-teleprompter-chords') ? largura : 0 },
    })
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
      configurable: true, get(this: HTMLElement) { return this.tagName === 'PRE' ? parseFloat(this.style.fontSize) * 0.6 * longest : 0 },
    })
    const tamanho = () => parseFloat(cifra()?.style.fontSize ?? '0')
    const cabe = () => tamanho() * 0.6 * longest <= largura
    abrir({ chords: CIFRA })
    fireEvent.click(aba('Cifra'))
    expect(cabe()).toBe(true)
    expect(tamanho()).toBeGreaterThan(18)
    expect(tamanho()).toBeLessThan(48)
    expect((tamanho() + 1) * 0.6 * longest).toBeGreaterThan(largura)
    // Caixa estreita: o mínimo legível (e a rolagem de lado na caixa).
    cleanup()
    largura = 200
    abrir({ chords: CIFRA })
    expect(tamanho()).toBe(18)
    // Caixa larga: o máximo.
    cleanup()
    largura = 4000
    abrir({ chords: CIFRA })
    expect(tamanho()).toBe(48)
  })

  it('mede de novo só quando a largura muda: a altura que muda (a fonte, a barra de rolagem de lado) não mexe no tamanho', () => {
    let largura = 600
    const longest = Math.max(...CIFRA.split('\n').map((l) => l.length))
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true, get(this: HTMLElement) { return this.hasAttribute('data-teleprompter-chords') ? largura : 0 },
    })
    // Uma medida que não é exatamente linear (como a fonte de verdade pode ser): sem a guarda, mudar
    // de tamanho a cada aviso de altura faria o tamanho ir e voltar.
    let extra = 0
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
      configurable: true, get(this: HTMLElement) { return this.tagName === 'PRE' ? parseFloat(this.style.fontSize) * 0.6 * longest + extra : 0 },
    })
    const avisos: Array<() => void> = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(cb: () => void) { avisos.push(cb) }
      observe() {}
      disconnect() {}
    })
    const tamanho = () => parseFloat(cifra()?.style.fontSize ?? '0')
    abrir({ chords: CIFRA })
    fireEvent.click(aba('Cifra'))
    const antes = tamanho()
    expect(antes).toBeGreaterThan(18)
    // A altura mudou (o aviso chega com a mesma largura), e a medida do texto deu 1 px a mais: nada muda.
    extra = 30
    act(() => { avisos.forEach((cb) => cb()) })
    expect(tamanho()).toBe(antes)
    // A largura mudou: mede de novo.
    extra = 0
    largura = 300
    act(() => { avisos.forEach((cb) => cb()) })
    expect(tamanho()).toBeLessThan(antes)
  })

  it('na cifra, a área que rola guarda o lugar da barra de rolagem (a largura não muda quando ela aparece)', () => {
    abrir({ chords: CIFRA })
    expect(screen.getByRole('tabpanel').className).not.toContain('[scrollbar-gutter:stable]')
    fireEvent.click(aba('Cifra'))
    expect(screen.getByRole('tabpanel').className).toContain('[scrollbar-gutter:stable]')
  })

  // Revisão da cifra, M1: a caixa da cifra não encolhe na coluna (sem o shrink-0, o overflow-x deixava
  // ela rolar por dentro e o lugar da barra guardado no painel não valia). A rolagem de cima pra baixo
  // é a do painel.
  it('a caixa da cifra não encolhe: quem rola de cima pra baixo é o painel', () => {
    abrir({ chords: CIFRA })
    fireEvent.click(aba('Cifra'))
    expect(caixa()?.className).toContain('shrink-0')
    expect(screen.getByRole('tabpanel').className).toContain('overflow-y-auto')
  })

  // Revisão da cifra, M2: a cifra da próxima música abre no começo; mudar o tom mantém a rolagem.
  it('mudar o TOM mantém a rolagem; outra música volta pro começo', () => {
    const props = { songName: 'Canção A', hasMarkers: false, marker: null, currentTime: 0, duration: 100, onClose: () => {} }
    const view = render(<Teleprompter {...props} songId="a" chords={CIFRA} originalKey="E" pitch={0} />)
    fireEvent.click(aba('Cifra'))
    const painel = () => screen.getByRole('tabpanel')
    painel().scrollTop = 300
    view.rerender(<Teleprompter {...props} songId="a" chords={CIFRA} originalKey="E" pitch={2} />)
    expect(cifra()?.textContent?.startsWith('Tom: F#')).toBe(true)
    expect(painel().scrollTop).toBe(300)
    view.rerender(<Teleprompter {...props} songName="Canção B" songId="b" chords={'Tom: G\nG  D\nOutra frase inventada'} originalKey="G" pitch={0} />)
    expect(cifra()?.textContent).toBe('Tom: G\nG  D\nOutra frase inventada')
    expect(painel().scrollTop).toBe(0)
  })

  it('só classes da linguagem nova, também na cifra', () => {
    abrir({ chords: CIFRA })
    fireEvent.click(aba('Cifra'))
    expect(oldLanguageClasses(document.body)).toEqual([])
  })
})

// Ruling T18-foco também no teleprompter (revisão da cifra, I1): ele é desenhado pelo App, fora da casca
// do palco, então segura o mousedown dos botões e das abas do mesmo jeito. Tocar em CIFRA não deixa o
// foco na aba: o Espaço continua tocando ou pausando e a seta do pedal continua armando a seção.
describe('Teleprompter: o toque não deixa o foco nas abas', () => {
  const CIFRA = 'Tom: E\nE  B\nUma frase inventada'
  /** O atalho do palco (a mesma regra do useStageShortcuts), escutando a janela na bolha. */
  function palco() {
    const acoes: string[] = []
    const onKey = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null
      const action = stageKeyAction({
        code: e.code, key: e.key, shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, repeat: e.repeat,
        defaultPrevented: e.defaultPrevented, targetTag: target?.tagName, targetEditable: false, targetRole: target?.getAttribute('role') ?? undefined,
      }, { editMode: false, sectionCount: 4 })
      if (action) { acoes.push(action.kind); e.preventDefault() }
    }
    window.addEventListener('keydown', onKey)
    return { acoes, sair: () => window.removeEventListener('keydown', onKey) }
  }
  const tocar = (el: Element) => {
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true, detail: 1 })
    el.dispatchEvent(down)
    fireEvent.click(el)
    return down
  }
  const tecla = (el: Element, code: string, key: string) => fireEvent.keyDown(el, { code, key })

  beforeEach(() => localStorage.clear())

  it('o mousedown na aba fica segurado, o foco que o Tab tinha deixado sai, e o Espaço e a seta continuam com o palco', () => {
    const p = palco()
    abrir({ chords: CIFRA })
    const letra = screen.getByRole('tab', { name: 'Letra' })
    const cifraTab = screen.getByRole('tab', { name: 'Cifra' })
    letra.focus() // como o Tab
    expect(tocar(cifraTab).defaultPrevented).toBe(true)
    expect(cifraTab.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(document.body)
    tecla(document.activeElement!, 'Space', ' ')
    tecla(document.activeElement!, 'ArrowRight', 'ArrowRight')
    expect(p.acoes).toEqual(['togglePlay', 'stepSection'])
    // A seta não trocou a aba.
    expect(cifraTab.getAttribute('aria-selected')).toBe('true')
    p.sair()
  })

  it('o X também não pega o foco no toque; pelo Tab, a aba fica com o Espaço e as setas dela', () => {
    const p = palco()
    abrir({ chords: CIFRA })
    expect(tocar(screen.getByRole('button', { name: 'Fechar o teleprompter' })).defaultPrevented).toBe(true)
    const letra = screen.getByRole('tab', { name: 'Letra' })
    letra.focus()
    tecla(letra, 'ArrowRight', 'ArrowRight')
    expect(screen.getByRole('tab', { name: 'Cifra' }).getAttribute('aria-selected')).toBe('true')
    expect(p.acoes).toEqual([])
    p.sair()
  })
})

describe('Teleprompter: linguagem do palco', () => {
  it('só classes da linguagem nova', () => {
    abrir()
    expect(oldLanguageClasses(document.body)).toEqual([])
  })
})
