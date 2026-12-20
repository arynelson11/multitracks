// @vitest-environment jsdom
import type React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { SavedSeparation } from '../../hooks/useSeparationLibrary'
import { trackColor } from '../../lib/separation/tracks'
import { mixColor } from '../../lib/separation/waveform'
import { AUDIO_FILE_ACCEPT } from '../../lib/uploadContentType'
import { SeparatorHome } from './SeparatorHome'
import { SeparatorOptions } from './SeparatorOptions'
import { SeparatorProgress } from './SeparatorProgress'
import { PROGRESS_COPY, separationDate } from './separatorCopy'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { oldLanguageClasses } from '../../test/psLanguage'

const TRAVESSAO = String.fromCharCode(0x2014)

const stem = (id: string, color = '#06b6d4') => ({ id, name: id, url: `https://r2/${id}.wav`, color })
const SEP_A: SavedSeparation = {
  id: 'sep_a', songName: 'Grande é o Senhor', artist: 'Ministério Ao Vivo', bpm: '72', songKey: 'G#',
  stems: ['vocals', 'drums', 'bass', 'guitar', 'piano', 'other', 'metronome'].map((i) => stem(i)), voiceCues: [], createdAt: Date.UTC(2026, 9, 5, 15),
}
const SEP_B: SavedSeparation = { id: 'sep_b', songName: '', artist: '', bpm: '120', songKey: 'C', stems: [stem('vocals'), stem('no_vocals')], voiceCues: [], createdAt: Date.UTC(2026, 10, 18, 15) }

let onBack = vi.fn<() => void>(), onPick = vi.fn<(f: File) => void>(), onOpen = vi.fn<(s: SavedSeparation) => void>(), onDelete = vi.fn<(id: string) => void>()
beforeEach(() => { onBack = vi.fn(); onPick = vi.fn(); onOpen = vi.fn(); onDelete = vi.fn() })
// O canvas do jsdom não desenha (getContext nulo, sem aviso no console).
beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

const home = (over: Partial<React.ComponentProps<typeof SeparatorHome>> = {}) =>
  render(<SeparatorHome separations={[SEP_A, SEP_B]} loading={false} onBack={onBack} onPickFile={onPick} onOpen={onOpen} onDelete={onDelete} {...over} />)

const card = (id: string) => document.querySelector(`[data-separation-id="${id}"]`) as HTMLElement
const fileInput = () => document.querySelector('input[type="file"]') as HTMLInputElement
const mp3 = () => new File(['a'], 'louvor.mp3', { type: 'audio/mpeg' })

/** O canvas do jsdom não desenha: um contexto de mentira anota a cor de cada tira e quantas barras de onda. */
function fakeCanvas() {
  const tiras: string[] = []
  let barras = 0
  let fillStyle = ''
  const g = {
    setTransform() {}, clearRect() {}, beginPath() {}, roundRect() {}, rect() {},
    fill: () => { tiras.push(fillStyle) }, fillRect: () => { barras++ },
    set fillStyle(v: string) { fillStyle = v },
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => g) as never)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
  return { tiras, get barras() { return barras } }
}

describe('SeparatorHome', () => {
  it('entrada: Voltar, SEPARAR UMA MÚSICA com o filtro de áudio, e Minhas separações com a contagem', () => {
    home()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(onBack).toHaveBeenCalled()
    expect(screen.getByRole('heading', { level: 1, name: 'Minhas separações' })).toBeTruthy()
    expect(fileInput().accept).toBe(AUDIO_FILE_ACCEPT)
    // O botão abre o seletor do sistema.
    const abriu = vi.spyOn(fileInput(), 'click').mockImplementation(() => {})
    fireEvent.click(screen.getByRole('button', { name: 'SEPARAR UMA MÚSICA' }))
    expect(abriu).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).toContain('MP3, WAV ou AAC')
    expect(screen.getByText('2 salvas')).toBeTruthy()
    cleanup()
    home({ separations: [SEP_A] })
    expect(screen.getByText('1 salva')).toBeTruthy()
  })

  it('escolher um arquivo chama onPickFile com ele, e o mesmo arquivo pode ser escolhido de novo', () => {
    home()
    const file = mp3()
    fireEvent.change(fileInput(), { target: { files: [file] } })
    expect(onPick).toHaveBeenCalledWith(file)
    expect(fileInput().value).toBe('')
  })

  it('soltar um arquivo vale em qualquer lugar da tela, com o aviso enquanto ele está por cima', () => {
    home()
    const tela = document.querySelector('[data-separator-home]') as HTMLElement
    const file = mp3()
    // Em cima de um cartão, longe do botão. Sem o preventDefault o computador abriria o arquivo na janela.
    expect(fireEvent.dragOver(card('sep_a'), { dataTransfer: { types: ['Files'], files: [] } })).toBe(false)
    expect(screen.getByText('Solte a música pra separar')).toBeTruthy()
    fireEvent.dragLeave(tela, { relatedTarget: null })
    expect(screen.queryByText('Solte a música pra separar')).toBeNull()
    fireEvent.dragOver(tela, { dataTransfer: { types: ['Files'], files: [] } })
    // Vários de uma vez: separa o primeiro que é áudio.
    expect(fireEvent.drop(card('sep_a'), { dataTransfer: { types: ['Files'], files: [new File(['x'], 'cifra.pdf', { type: 'application/pdf' }), file] } })).toBe(false)
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick).toHaveBeenCalledWith(file)
    expect(onOpen).not.toHaveBeenCalled()
    expect(screen.queryByText('Solte a música pra separar')).toBeNull()
  })

  it('sep-2 M7: soltar ou escolher um arquivo que não é de áudio chama onReject, nunca onPickFile', () => {
    const onReject = vi.fn()
    home({ onReject })
    fireEvent.change(fileInput(), { target: { files: [new File(['x'], 'cifra.txt', { type: 'text/plain' })] } })
    expect(onReject).toHaveBeenCalledTimes(1)
    fireEvent.drop(card('sep_b'), { dataTransfer: { types: ['Files'], files: [new File(['x'], 'cifra.pdf', { type: 'application/pdf' })] } })
    expect(onReject).toHaveBeenCalledTimes(2)
    expect(onPick).not.toHaveBeenCalled()
  })

  it('sep-2 M6: as frases que informam ficam em mut (contraste), o dim fica pra metadado', () => {
    home({ separations: [] })
    const body = screen.getByText('Faça sua primeira separação e ela aparecerá aqui automaticamente.')
    expect(body.className).toContain('text-ps-mut')
    expect(body.className).not.toContain('text-ps-dim')
  })

  it('cartão mostra nome, artista, tom fora do C, BPM fora do 120, faixas e data; sem nome vira Sem título', () => {
    home()
    const a = card('sep_a')
    expect(a.textContent).toContain('Grande é o Senhor')
    expect(a.textContent).toContain('Ministério Ao Vivo')
    expect(a.textContent).toContain('72 BPM, G#')
    expect(a.textContent).toContain('7 faixas')
    expect(a.textContent).toContain(separationDate(SEP_A.createdAt))
    const b = card('sep_b')
    expect(b.textContent).toContain('Sem título')
    expect(b.textContent).not.toContain('BPM')
    expect(b.textContent).toContain('2 faixas')
  })

  it('a miniatura: uma tira por faixa, na ordem e na cor da tela da Separação; a onda só em quem tem thumb', () => {
    const desenho = fakeCanvas()
    home({ separations: [{ ...SEP_B, stems: [stem('drums', '#000000'), stem('vocals'), { ...stem('voiceguide', '#fbbf24'), name: 'Voz Guia' }] }] })
    expect(document.querySelectorAll('[data-separation-thumb]')).toHaveLength(1)
    // Voz guia, bateria e voz: a cor é a da família (a gravada na separação antiga não vale).
    const cor = (id: string, name: string) => mixColor('#0b0b0d', trackColor({ id, name }), 0.28)
    expect(desenho.tiras).toEqual([cor('voiceguide', 'Voz Guia'), cor('drums', 'drums'), cor('vocals', 'vocals')])
    // Sem miniatura gravada, só as tiras: nenhuma onda inventada.
    expect(desenho.barras).toBe(0)
    cleanup()
    const thumb = btoa(String.fromCharCode(...Array.from({ length: 120 }, (_, i) => i)))
    home({ separations: [{ ...SEP_B, stems: [{ ...stem('vocals'), thumb }, stem('drums')] }] })
    expect(desenho.barras).toBeGreaterThan(50)
  })

  it('a miniatura só ocupa memória perto da tela: longe dela, o desenho é solto', () => {
    fakeCanvas()
    let avisa: ((visivel: boolean) => void) | null = null
    let quem: unknown = null
    vi.stubGlobal('IntersectionObserver', class {
      constructor(cb: IntersectionObserverCallback, o: IntersectionObserverInit) { quem = o.root; avisa = (v) => cb([{ isIntersecting: v } as IntersectionObserverEntry], this as unknown as IntersectionObserver) }
      observe() {}
      disconnect() {}
    })
    home({ separations: [SEP_B] })
    const canvas = document.querySelector('[data-separation-thumb]') as HTMLCanvasElement
    // Perto de quem rola (a lista), não da janela: senão o cartão só desenharia já na tela.
    expect(quem).toBe(document.querySelector('[data-separator-scroll]'))
    avisa!(true)
    expect(canvas.width).toBe(400)
    avisa!(false)
    expect(canvas.width).toBe(0)
    vi.unstubAllGlobals()
  })

  it('o cartão inteiro abre, pelo teclado também; a lixeira pede dois toques e não abre o cartão', () => {
    vi.useFakeTimers()
    home()
    expect(card('sep_a').tagName).toBe('BUTTON')
    fireEvent.click(card('sep_a'))
    expect(onOpen).toHaveBeenCalledWith(SEP_A)
    onOpen.mockClear()
    const trash = screen.getByRole('button', { name: 'Excluir Grande é o Senhor' })
    // Um botão nunca fica dentro do outro.
    expect(card('sep_a').contains(trash)).toBe(false)
    fireEvent.click(trash)
    expect(onDelete).not.toHaveBeenCalled()
    vi.advanceTimersByTime(400)
    fireEvent.click(screen.getByRole('button', { name: 'Toque de novo para excluir Grande é o Senhor' }))
    expect(onDelete).toHaveBeenCalledWith('sep_a')
    expect(onOpen).not.toHaveBeenCalled()
    // Sem nome, a lixeira fala do "Sem título".
    expect(screen.getByRole('button', { name: 'Excluir Sem título' })).toBeTruthy()
  })

  it('carregando e vazio mostram as frases de hoje, e a contagem só aparece com a lista lida', () => {
    home({ loading: true, separations: [] })
    expect(screen.getByRole('status').textContent).toBe('Carregando as separações')
    expect(screen.queryByText('0 salvas')).toBeNull()
    cleanup()
    home({ separations: [] })
    expect(screen.getByText('Nenhuma separação salva ainda.')).toBeTruthy()
    expect(screen.getByText('Faça sua primeira separação e ela aparecerá aqui automaticamente.')).toBeTruthy()
    expect(screen.getByText('0 salvas')).toBeTruthy()
  })

  it('os alvos do tour continuam: sep-upload no botão e sep-biblioteca na lista; o tour e o aviso entram quando vêm', () => {
    home({ tour: <div data-tour-fake />, notice: <p role="alert">Erro no processamento: sem internet</p> })
    expect(document.querySelector('[data-tour="sep-upload"]')!.contains(screen.getByRole('button', { name: 'SEPARAR UMA MÚSICA' }))).toBe(true)
    expect(document.querySelector('[data-tour="sep-biblioteca"]')!.contains(card('sep_a'))).toBe(true)
    expect(document.querySelector('[data-tour-fake]')).toBeTruthy()
    // O erro vem antes da lista.
    const alerta = screen.getByRole('alert')
    expect(alerta.textContent).toBe('Erro no processamento: sem internet')
    expect(alerta.compareDocumentPosition(card('sep_a')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('SeparatorOptions', () => {
  it('opções: só as do plano, cada uma com o texto de hoje, e tocar chama onChoose', () => {
    const onChoose = vi.fn<(c: 2 | 4 | 6) => void>()
    render(<SeparatorOptions options={[4, 6]} onBack={onBack} onChoose={onChoose} />)
    expect(screen.queryByText('Vocais, Instrumental')).toBeNull()
    expect(screen.queryByText('Separação Básica')).toBeNull()
    expect(screen.getByText('Separação Avançada')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Vocais, Bateria, Baixo, Outros/ }))
    expect(onChoose).toHaveBeenCalledWith(4)
    fireEvent.click(screen.getByRole('button', { name: /Guitarra, Piano/ }))
    expect(onChoose).toHaveBeenCalledWith(6)
    expect(screen.getByText('6 faixas')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(onBack).toHaveBeenCalled()
  })

  it('quem paga vê a básica também', () => {
    render(<SeparatorOptions options={[2, 4, 6]} onBack={onBack} onChoose={vi.fn<(c: 2 | 4 | 6) => void>()} />)
    expect(screen.getByText('Separação Básica')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Vocais, Instrumental/ })).toBeTruthy()
    expect(screen.getByText('Selecione o nível de isolamento de instrumentos desejado')).toBeTruthy()
  })
})

describe('SeparatorProgress', () => {
  it('progresso: título, etapa e porcentagem', () => {
    render(<SeparatorProgress title="Analisando Frequências" subtitle={PROGRESS_COPY.subtitle} percent={42} detail="Extraindo instrumentos" />)
    const bar = screen.getByRole('progressbar')
    expect(bar.getAttribute('aria-valuenow')).toBe('42')
    expect(screen.getByText('42% concluído')).toBeTruthy()
    expect(screen.getByText('Extraindo instrumentos')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('nenhum texto com travessão nem classe do visual antigo nas três vistas', () => {
    home()
    render(<SeparatorOptions options={[2, 4, 6]} onBack={onBack} onChoose={vi.fn<(c: 2 | 4 | 6) => void>()} />)
    render(<SeparatorProgress title="Analisando Frequências" subtitle={PROGRESS_COPY.subtitle} percent={10} detail="x" />)
    expect(document.body.textContent).not.toContain(TRAVESSAO)
    expect(oldLanguageClasses(document.body)).toEqual([])
    for (const el of document.querySelectorAll('[title],[aria-label]')) {
      expect(el.getAttribute('title') ?? '').not.toContain(TRAVESSAO)
      expect(el.getAttribute('aria-label') ?? '').not.toContain(TRAVESSAO)
    }
  })
})

// Vocabulário (pedido do coordenador): a tela de progresso fala com quem usa, sem nome de serviço
// nem termo técnico (Replicate, R2, GPU, stems, roteamento, modelo), e diz "separação de faixas".
describe('textos do progresso da separação', () => {
  const TECNICO = /Replicate|\bR2\b|GPU|[Ss]tems?\b|roteamento|modelo de|Inteligência Artificial/
  it('as etapas e o subtítulo estão em português pra quem usa', () => {
    const textos = [PROGRESS_COPY.subtitle, ...Object.values(PROGRESS_COPY.steps)]
    for (const t of textos) expect(t).not.toMatch(TECNICO)
    expect(PROGRESS_COPY.subtitle).toBe('Separação de faixas com IA')
    expect(PROGRESS_COPY.steps.separating).toBe('Separando as faixas...')
    expect(PROGRESS_COPY.steps.waiting).toMatch(/multitracks/)
    for (const t of textos) expect(t).not.toContain(TRAVESSAO)
  })

  it('o Separador mostra as etapas do PROGRESS_COPY, sem frase técnica escrita na mão', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/SeparatorStudio.tsx'), 'utf8')
    for (const m of src.matchAll(/setProgressMsg\(([^)]*)\)/g)) {
      expect(m[1]).toMatch(/^(PROGRESS_COPY\.steps\.|'')/)
    }
    expect(src).not.toMatch(/setSaveStatus\('[^']*banco de dados/)
  })
})
