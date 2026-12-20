// @vitest-environment jsdom
// O painel VOZ GUIA da tela da Separação: detectar, marcar, a lista com o tempo e a faixa no pé.
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { GUIDE_DYNAMICS, GUIDE_SECTIONS } from '../../../../lib/separation/voiceGuide'
import { fakeSession, guideTrack, SIX, type FakeSessionPatch } from '../../../../test/fakeSeparationSession'
import { ToolPanel } from '../ToolPanel'

afterEach(cleanup)

const ALL = { download: true, cloud: true, voiceGuide: true, bpmDetection: true }
const CUES = [
  { id: 'c1', time: 0.4, label: 'Intro', file: 'Song Sections/Portugese - Intro.wav' },
  { id: 'c2', time: 65.3, label: 'Refrão 1', file: 'Song Sections/Portugese - Chorus 1.wav' },
  { id: 'c3', time: 80, label: 'Bateria Entra', file: 'Dynamic Cues/Portugese - Drums In.wav' },
]
type Props = ComponentProps<typeof ToolPanel>
function mount(patch: FakeSessionPatch = {}, over: Partial<Props> = {}) {
  const p: Props = { tool: 'guia', session: fakeSession(patch), plan: ALL, isAdmin: false, onBlocked: vi.fn(), onClose: vi.fn(), ...over }
  return { ...p, ...render(<ToolPanel {...p} />) }
}
const btn = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement
const chips = () => [...document.querySelectorAll('[data-cue-chip]')].map((c) => c.textContent)

describe('VOZ GUIA: marcar', () => {
  it('mostra as doze mais usadas, e Mostrar todas abre as 43', () => {
    const { session } = mount()
    expect(chips()).toEqual(['Intro', 'Verso 1', 'Verso 2', 'Pré-Refrão', 'Refrão 1', 'Refrão 2', 'Ponte', 'Interlúdio', 'Solo', 'Instrumental', 'Tag', 'Final'])
    fireEvent.click(btn('Ponte'))
    expect(session.guide.add).toHaveBeenCalledWith(GUIDE_SECTIONS.find((g) => g.label === 'Ponte'))
    fireEvent.click(btn('Mostrar todas (43)'))
    expect(chips()).toEqual(GUIDE_SECTIONS.map((g) => g.label))
    fireEvent.click(btn('Mostrar só as mais usadas'))
    expect(chips()).toHaveLength(12)
  })

  it('as dinâmicas ficam na outra opção, as 22, sem o "Mostrar todas" e sem cor de seção', () => {
    const { session } = mount()
    fireEvent.click(screen.getByRole('radio', { name: 'DINÂMICAS' }))
    expect(chips()).toEqual(GUIDE_DYNAMICS.map((g) => g.label))
    expect(chips()).toHaveLength(22)
    expect(screen.queryByRole('button', { name: /^Mostrar/ })).toBeNull()
    expect(document.querySelector('[data-cue-chip] [data-cue-dot]')).toBeNull()
    fireEvent.click(btn('Crescendo'))
    expect(session.guide.add).toHaveBeenCalledWith(GUIDE_DYNAMICS.find((g) => g.label === 'Crescendo'))
  })

  it('cada parte leva a cor da seção dela; a contagem de 1 a 6 não é seção e não leva cor', () => {
    mount()
    const dot = (label: string) => btn(label).querySelector<HTMLElement>('[data-cue-dot]')
    expect(dot('Verso 1')!.style.backgroundColor).toBe('rgb(16, 185, 129)')
    expect(dot('Refrão 2')!.style.backgroundColor).toBe('rgb(255, 107, 53)')
    fireEvent.click(btn('Mostrar todas (43)'))
    expect(dot('3')).toBeNull()
  })

  it('detectar: analisa, e enquanto analisa espera', () => {
    const { session } = mount()
    fireEvent.click(btn('DETECTAR AS SEÇÕES'))
    expect(session.guide.detect).toHaveBeenCalledTimes(1)
    cleanup()
    mount({ guide: { busy: 'detect' } })
    expect(btn('ANALISANDO A MÚSICA').disabled).toBe(true)
    // Marcar à mão continua valendo no meio da análise.
    expect(btn('Verso 1').disabled).toBe(false)
  })
})

describe('VOZ GUIA: a lista', () => {
  it('conta, vai pro ponto da música, tira e limpa', () => {
    const { session } = mount({ guide: { cues: CUES } })
    expect(screen.getByText('Marcações (3)')).toBeTruthy()
    fireEvent.click(btn('Ir para Refrão 1'))
    expect(session.tracks.engine.seek).toHaveBeenCalledWith(65.3)
    fireEvent.click(btn('Tirar Intro'))
    expect(session.guide.remove).toHaveBeenCalledWith('c1')
    fireEvent.click(btn('Limpar todas'))
    expect(session.guide.clear).toHaveBeenCalledTimes(1)
    cleanup()
    mount()
    expect(screen.getByText('Marcações (0)')).toBeTruthy()
    expect(screen.getByText('Nenhuma ainda.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Limpar todas' })).toBeNull()
  })

  it('o tempo digitado vale ao sair do campo e no Enter; sem dois-pontos, os dois últimos números são os segundos', () => {
    const { session } = mount({ guide: { cues: CUES } })
    const field = screen.getByLabelText('Tempo de Refrão 1') as HTMLInputElement
    expect(field.value).toBe('1:05')
    fireEvent.change(field, { target: { value: '1:10' } })
    expect(session.guide.setTime).not.toHaveBeenCalled()
    fireEvent.blur(field)
    expect(session.guide.setTime).toHaveBeenLastCalledWith('c2', '1:10')
    field.focus()
    fireEvent.change(field, { target: { value: '112' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(document.activeElement).not.toBe(field)
    expect(session.guide.setTime).toHaveBeenLastCalledWith('c2', '1:12')
  })

  it('passar pelo campo sem mudar nada, ou digitar o que não é tempo, não mexe na marcação', () => {
    const { session } = mount({ guide: { cues: CUES } })
    const field = screen.getByLabelText('Tempo de Refrão 1') as HTMLInputElement
    fireEvent.focus(field); fireEvent.blur(field)
    fireEvent.change(field, { target: { value: 'abc' } }); fireEvent.blur(field)
    expect(session.guide.setTime).not.toHaveBeenCalled()
    expect(field.value).toBe('1:05')
  })

  it('a seção leva a cor dela, e a dinâmica a da voz guia', () => {
    mount({ guide: { cues: CUES } })
    const dotOf = (id: string) => document.querySelector<HTMLElement>(`[data-cue-row="${id}"] [data-cue-dot]`)!.style.backgroundColor
    expect(dotOf('c2')).toBe('rgb(255, 107, 53)')
    expect(dotOf('c3')).toBe('rgb(168, 162, 158)')
  })
})

describe('VOZ GUIA: a faixa', () => {
  it('sem marcação não há o que criar; com ela, cria, e depois atualiza', () => {
    mount()
    expect(document.querySelector('[data-panel-foot]')).toBeNull()
    cleanup()
    const a = mount({ guide: { cues: CUES, pending: true } })
    const create = btn('CRIAR A FAIXA DE VOZ GUIA')
    expect(create.className).toContain('bg-ps-or ')
    expect(screen.queryByText('Você mudou as marcações. Atualize para ouvir.')).toBeNull()
    fireEvent.click(create)
    expect(a.session.guide.commit).toHaveBeenCalledTimes(1)
    cleanup()
    mount({ stems: [guideTrack(), ...SIX], guide: { cues: CUES, pending: false } })
    expect(btn('ATUALIZAR A VOZ GUIA').className).not.toContain('bg-ps-or ')
  })

  it('marcação nova que não está na faixa: avisa e acende o botão', () => {
    mount({ stems: [guideTrack(), ...SIX], guide: { cues: CUES, pending: true } })
    expect(screen.getByText('Você mudou as marcações. Atualize para ouvir.')).toBeTruthy()
    expect(btn('ATUALIZAR A VOZ GUIA').className).toContain('bg-ps-or ')
  })

  it('criando (ou atualizando) espera; o erro aparece em alerta', () => {
    mount({ guide: { cues: CUES, pending: true, busy: 'render' } })
    expect(btn('CRIANDO A VOZ GUIA').disabled).toBe(true)
    cleanup()
    mount({ stems: [guideTrack(), ...SIX], guide: { cues: CUES, pending: true, busy: 'render', message: 'Erro ao gerar canal de voz guia.' } })
    expect(btn('ATUALIZANDO A VOZ GUIA').disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toBe('Erro ao gerar canal de voz guia.')
  })

  it('fora do plano: detectar, marcar e criar continuam tocáveis e chamam quem monta; tirar continua valendo', () => {
    const p = mount({ guide: { cues: CUES, pending: true } }, { plan: { ...ALL, voiceGuide: false } })
    for (const name of ['DETECTAR AS SEÇÕES', 'Verso 1', 'CRIAR A FAIXA DE VOZ GUIA']) {
      vi.mocked(p.onBlocked).mockClear()
      expect(btn(name).disabled).toBe(false)
      fireEvent.click(btn(name))
      expect(p.onBlocked).toHaveBeenCalledWith('voiceGuide')
    }
    expect(btn('DETECTAR AS SEÇÕES').title).toBe('Voz guia disponível nos planos pagos')
    expect(p.session.guide.detect).not.toHaveBeenCalled()
    expect(p.session.guide.add).not.toHaveBeenCalled()
    expect(p.session.guide.commit).not.toHaveBeenCalled()
    fireEvent.click(btn('Tirar Intro'))
    expect(p.session.guide.remove).toHaveBeenCalledWith('c1')
  })

  it('a lista é uma lista de verdade, com uma linha por marcação', () => {
    mount({ guide: { cues: CUES } })
    const list = screen.getByRole('list', { name: 'Marcações (3)' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(3)
  })
})
