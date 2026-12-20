// @vitest-environment jsdom
// O painel BPM E CLICK da tela da Separação.
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { clickTrack, fakeSession, SIX, type FakeSessionPatch } from '../../../../test/fakeSeparationSession'
import { ToolPanel } from '../ToolPanel'

afterEach(cleanup)

const ALL = { download: true, cloud: true, voiceGuide: true, bpmDetection: true }
const WITH_CLICK = [clickTrack(), ...SIX]
type Props = ComponentProps<typeof ToolPanel>
function mount(patch: FakeSessionPatch = {}, over: Partial<Props> = {}) {
  const p: Props = { tool: 'bpm', session: fakeSession(patch), plan: ALL, isAdmin: false, onBlocked: vi.fn(), onClose: vi.fn(), ...over }
  return { ...p, click: p.session.click, ...render(<ToolPanel {...p} />) }
}
const btn = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement
const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLButtonElement
const field = () => screen.getByLabelText('BPM') as HTMLInputElement

describe('BPM E CLICK: o BPM', () => {
  it('menos, mais, bater o tempo, 2× e ½×, com o nome do andamento', () => {
    const { click } = mount({ click: { bpm: '130' } })
    expect(screen.getByText('Allegro. O BPM é medido na bateria da música.')).toBeTruthy()
    fireEvent.click(btn('Diminuir o BPM')); expect(click.step).toHaveBeenLastCalledWith(-1)
    fireEvent.click(btn('Aumentar o BPM')); expect(click.step).toHaveBeenLastCalledWith(1)
    fireEvent.click(btn('Bater o tempo')); expect(click.tap).toHaveBeenCalledTimes(1)
    fireEvent.click(btn('Dobrar o BPM')); expect(click.scale).toHaveBeenLastCalledWith(2)
    fireEvent.click(btn('Metade do BPM')); expect(click.scale).toHaveBeenLastCalledWith(0.5)
  })

  it('o número aparece com vírgula, e o digitado só vale ao sair do campo ou no Enter', () => {
    const { click } = mount({ click: { bpm: '68.5' } })
    expect(field().value).toBe('68,5')
    fireEvent.change(field(), { target: { value: '9' } })
    fireEvent.change(field(), { target: { value: '98' } })
    expect(click.setBpm).not.toHaveBeenCalled()
    fireEvent.blur(field())
    expect(click.setBpm).toHaveBeenLastCalledWith('98')
    field().focus()
    fireEvent.change(field(), { target: { value: '70,5' } })
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(document.activeElement).not.toBe(field())
    expect(click.setBpm).toHaveBeenLastCalledWith('70,5')
  })

  it('campo vazio, com texto ou sem mudança não mexe no BPM', () => {
    const { click } = mount()
    for (const value of ['', 'abc', '68']) {
      fireEvent.change(field(), { target: { value: `${value} ` } })
      fireEvent.change(field(), { target: { value } })
      fireEvent.blur(field())
      expect(field().value).toBe('68')
    }
    fireEvent.focus(field()); fireEvent.blur(field())
    expect(click.setBpm).not.toHaveBeenCalled()
  })

  it('tocar num botão com o número pela metade: o digitado vale antes da ação do botão', () => {
    const calls: string[] = []
    mount({ click: { setBpm: vi.fn((t: string) => { calls.push(`digitou ${t}`) }), step: vi.fn((d: number) => { calls.push(`passo ${d}`) }) } })
    field().focus()
    fireEvent.change(field(), { target: { value: '90' } })
    // No iPhone o foco continua no campo ao tocar num botão.
    fireEvent.pointerDown(btn('Aumentar o BPM')); fireEvent.click(btn('Aumentar o BPM'))
    expect(calls).toEqual(['digitou 90', 'passo 1'])
  })

  it('sem BPM ainda, com a detecção no plano: criar o click já espera a medida', () => {
    const { click } = mount({ click: { bpm: '120', bpmKnown: false, grid: null } })
    fireEvent.click(btn('CRIAR A FAIXA DE CLICK'))
    expect(click.generate).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('sem BPM e sem a detecção: o campo fica vazio e a frase diz o que fazer; criar o click pede o BPM antes', () => {
    const { click } = mount({ click: { bpm: '120', bpmKnown: false, grid: null } }, { plan: { ...ALL, bpmDetection: false } })
    expect(field().value).toBe('')
    expect(screen.getByText('O BPM desta música ainda não foi medido. Detecte, bata o tempo ou digite o número.')).toBeTruthy()
    fireEvent.click(btn('CRIAR A FAIXA DE CLICK'))
    expect(click.generate).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toBe('Diga o BPM antes de criar o click: detecte, bata o tempo ou digite o número.')
    expect(document.activeElement).toBe(field())
    // 120 digitado de propósito vale.
    fireEvent.change(field(), { target: { value: '120' } })
    fireEvent.blur(field())
    expect(click.setBpm).toHaveBeenCalledWith('120')
  })
})

describe('BPM E CLICK: detectar', () => {
  it('mede, mostra a frase do resultado, e enquanto mede espera', () => {
    const { click } = mount({ click: { info: '68.01 BPM medido na faixa Bateria.' } })
    fireEvent.click(btn('DETECTAR O BPM DA MÚSICA')); expect(click.detect).toHaveBeenCalledTimes(1)
    expect(screen.getByText('68,01 BPM medido na faixa Bateria.')).toBeTruthy()
    cleanup()
    mount({ click: { busy: 'bpm' } })
    expect(btn('ANALISANDO A MÚSICA').disabled).toBe(true)
    expect(btn('CRIAR A FAIXA DE CLICK').disabled).toBe(true)
  })

  it('fora do plano continua tocável, diz o motivo e chama quem monta', () => {
    const p = mount({}, { plan: { ...ALL, bpmDetection: false } })
    const detect = btn('DETECTAR O BPM DA MÚSICA')
    expect(detect.disabled).toBe(false)
    expect(detect.title).toBe('Detecção de BPM disponível nos planos pagos')
    fireEvent.click(detect)
    expect(p.onBlocked).toHaveBeenCalledWith('bpmDetection')
    expect(p.click.detect).not.toHaveBeenCalled()
    // O click é de todos os planos.
    fireEvent.click(btn('CRIAR A FAIXA DE CLICK'))
    expect(p.click.generate).toHaveBeenCalledTimes(1)
  })
})

describe('BPM E CLICK: compasso, acento e som', () => {
  it('os seis compassos, e tocar no que já está não mexe em nada', () => {
    const { click } = mount()
    for (const m of ['3/4', '4/4', '5/4', '6/8', '7/8', '12/8']) expect(radio(m)).toBeTruthy()
    fireEvent.click(radio('6/8')); expect(click.setMeter).toHaveBeenLastCalledWith('6/8')
    fireEvent.click(radio('4/4')); expect(click.setMeter).toHaveBeenCalledTimes(1)
  })

  it('mover o 1 só aparece com o acento ligado, e mostra o sinal', () => {
    const { click } = mount({ click: { shift: 2 } })
    expect(screen.getByText('+2')).toBeTruthy()
    fireEvent.click(btn('Um tempo para trás')); expect(click.moveOne).toHaveBeenLastCalledWith(-1)
    fireEvent.click(btn('Um tempo para a frente')); expect(click.moveOne).toHaveBeenLastCalledWith(1)
    fireEvent.click(screen.getByRole('switch', { name: 'Acento no tempo 1' })); expect(click.setAccent).toHaveBeenCalledWith(false)
    cleanup()
    mount({ click: { accent: false } })
    expect(screen.queryByText('Mover o “1”')).toBeNull()
  })

  it('sete sons e quatro subdivisões, com Acentos; o Saw não tem 1/16 e diz por quê', () => {
    const { click } = mount()
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual([
      '3/4', '4/4', '5/4', '6/8', '7/8', '12/8', 'Classic', 'Blip', 'Woodblock', 'Cowbell', 'Percussive', 'Gentle', 'Saw', 'Acentos', '1/4', '1/8', '1/16',
    ])
    fireEvent.click(radio('Woodblock')); expect(click.setSel).toHaveBeenLastCalledWith({ type: 'Woodblock' })
    fireEvent.click(radio('Acentos')); expect(click.setSel).toHaveBeenLastCalledWith({ subdivision: 'accents' })
    cleanup()
    const saw = mount({ click: { sel: { type: 'Saw', subdivision: 'eighth' } } })
    expect(radio('1/16').disabled).toBe(true)
    expect(radio('1/16').title).toBe('O som Saw não tem 1/16.')
    fireEvent.click(radio('1/16'))
    expect(saw.click.setSel).not.toHaveBeenCalled()
  })

  it('tocar no som já escolhido repete a prova só enquanto não há click (com ele, nada é refeito à toa)', () => {
    const a = mount()
    fireEvent.click(radio('Classic')); expect(a.click.setSel).toHaveBeenCalledWith({ type: 'Classic' })
    cleanup()
    const b = mount({ stems: WITH_CLICK })
    fireEvent.click(radio('Classic')); fireEvent.click(radio('1/4'))
    expect(b.click.setSel).not.toHaveBeenCalled()
  })
})

describe('BPM E CLICK: a faixa', () => {
  it('cria quando não há, refaz quando há', () => {
    const a = mount()
    const create = btn('CRIAR A FAIXA DE CLICK')
    expect(create.className).toContain('bg-ps-or ')
    fireEvent.click(create); expect(a.click.generate).toHaveBeenCalledTimes(1)
    cleanup()
    mount({ stems: WITH_CLICK })
    expect(btn('REFAZER O CLICK').className).not.toContain('bg-ps-or ')
  })

  it('refazendo, o pé espera e o resto do painel continua mexendo (a última mudança é a que vale)', () => {
    mount({ stems: WITH_CLICK, click: { busy: 'click' } })
    expect(btn('REFAZENDO O CLICK').disabled).toBe(true)
    expect(btn('Aumentar o BPM').disabled).toBe(false)
    expect(radio('Cowbell').disabled).toBe(false)
    cleanup()
    mount({ click: { busy: 'click' } })
    expect(btn('CRIANDO O CLICK').disabled).toBe(true)
  })

  it('o ajuste fino só anda com a faixa de click, e mostra o sinal e os ms', () => {
    const a = mount({ click: { offsetMs: 20 } })
    expect(screen.getByText('+20 ms')).toBeTruthy()
    expect(btn('Adiantar o click 10 ms').disabled).toBe(true)
    expect(btn('Atrasar o click 10 ms').disabled).toBe(true)
    expect(a.click.nudge).not.toHaveBeenCalled()
    cleanup()
    const b = mount({ stems: WITH_CLICK, click: { offsetMs: -10 } })
    expect(screen.getByText('-10 ms')).toBeTruthy()
    fireEvent.click(btn('Adiantar o click 10 ms')); expect(b.click.nudge).toHaveBeenLastCalledWith(-10)
    fireEvent.click(btn('Atrasar o click 10 ms')); expect(b.click.nudge).toHaveBeenLastCalledWith(10)
  })

  it('o erro aparece em alerta', () => {
    mount({ click: { message: 'Não deu pra gerar o click. Tenta de novo.' } })
    expect(screen.getByRole('alert').textContent).toBe('Não deu pra gerar o click. Tenta de novo.')
  })
})
