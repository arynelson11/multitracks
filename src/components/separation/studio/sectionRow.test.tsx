// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SectionSpan } from '../../../lib/separation/timeline'
import { pointer } from '../../../test/pointer'
import { DeskFrame } from './deskFrame'
import { forgetTextWidths } from './fit'
import { SectionRow, type SectionRowProps } from './SectionRow'

const SPANS: SectionSpan[] = [
  { id: 'v', label: 'Verso 1', start: 0, end: 20 }, { id: 'p', label: 'Pré-Refrão', start: 20, end: 30 }, { id: 'r', label: 'Refrão 1', start: 30, end: 60 },
]
const setup = (over: Partial<SectionRowProps> = {}) => {
  const p: SectionRowProps = { spans: SPANS, grid: { bpm: 60, beatsPerBar: 4, firstBar: 0 }, duration: 60, pps: 10, frame: new DeskFrame(), fonts: true, timeAt: (x) => x / 10, onGo: vi.fn(), onMove: vi.fn(), onHold: vi.fn(), ...over }
  const { container } = render(<SectionRow {...p} />)
  const block = (id: string) => container.querySelector<HTMLElement>(`[data-section="${id}"]`)!
  return { p, block, grip: (id: string) => block(id).querySelector<HTMLElement>('[data-section-grip]')! }
}
beforeEach(() => { forgetTextWidths(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('linha das seções', () => {
  it('cada parte ocupa o trecho dela na escala, e tocar nela vai pro começo', () => {
    const { p, block } = setup()
    expect([block('p').style.left, block('p').style.width]).toEqual(['201px', '98px'])
    fireEvent.click(screen.getByRole('button', { name: 'Ir para Pré-Refrão' }))
    expect(p.onGo).toHaveBeenCalledExactlyOnceWith(SPANS[1])
  })

  it('o nome que não cabe some do bloco, mas não do nome acessível', () => {
    const { block } = setup({ pps: 4 })
    expect(block('v').textContent).toBe('Verso 1')
    expect(block('p').textContent).toBe('')
    expect(screen.getByRole('button', { name: 'Ir para Pré-Refrão' }).hasAttribute('data-narrow')).toBe(true)
  })

  it('a parte que está tocando acende pelo quadro', () => {
    const { p, block } = setup()
    p.frame.run({ t: 25, playing: true, left: 0 })
    expect([block('v').dataset.now, block('p').dataset.now]).toEqual(['false', 'true'])
    p.frame.run({ t: 30, playing: true, left: 0 })
    expect([block('p').dataset.now, block('r').dataset.now]).toEqual(['false', 'true'])
  })
})

describe('arrastar o começo de uma seção', () => {
  it('gruda no tempo, fica entre as vizinhas e só muda ao soltar', () => {
    const { p, block, grip } = setup()
    pointer(grip('p'), 'down', { clientX: 200 })
    pointer(grip('p'), 'move', { clientX: 243 })
    expect(block('p').style.left).toBe('241px')
    expect(block('v').style.width).toBe('238px')
    expect(p.onMove).not.toHaveBeenCalled()
    pointer(grip('p'), 'move', { clientX: 590 })
    expect(block('p').style.left).toBe('291px')
    pointer(grip('p'), 'up', { clientX: 590 })
    expect(p.onMove).toHaveBeenCalledExactlyOnceWith('p', 29)
    expect(p.onGo).not.toHaveBeenCalled()
    expect(vi.mocked(p.onHold).mock.calls).toEqual([[true], [false]])
  })

  it('encostar sem arrastar vai pra seção; cancelar deixa como estava', () => {
    const { p, block, grip } = setup()
    pointer(grip('r'), 'down', { clientX: 300 })
    pointer(grip('r'), 'up', { clientX: 301 })
    expect(p.onGo).toHaveBeenCalledExactlyOnceWith(SPANS[2])
    pointer(grip('r'), 'down', { clientX: 300 })
    pointer(grip('r'), 'move', { clientX: 400 })
    pointer(grip('r'), 'cancel')
    expect(block('r').style.left).toBe('301px')
    expect(p.onMove).not.toHaveBeenCalled()
  })

  it('a que começa junto com a música também se arrasta, pelo risco dentro do bloco dela', () => {
    const { p, grip } = setup()
    expect(grip('v').dataset.atZero).toBe('')
    expect(grip('p').dataset.atZero).toBeUndefined()
    pointer(grip('v'), 'down', { clientX: 2 })
    pointer(grip('v'), 'move', { clientX: 41 })
    pointer(grip('v'), 'up', { clientX: 41 })
    expect(p.onMove).toHaveBeenCalledExactlyOnceWith('v', 4)
  })
})
