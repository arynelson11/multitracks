// @vitest-environment jsdom
// A linha das dinâmicas (e da contagem): cada fala da voz guia que não é seção, no lugar dela, pra ver,
// tocar e arrastar (pedido do dono, 2026-12-20: tudo aparente).
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pointer } from '../../../test/pointer'
import { DynamicsRow, type DynamicsRowProps } from './DynamicsRow'
import { forgetTextWidths } from './fit'

const CUES = [
  { id: 's', time: 8, label: 'Suave' }, { id: 'n', time: 9, label: '1' }, { id: 'b', time: 30, label: 'Bateria Entra' },
]
const setup = (over: Partial<DynamicsRowProps> = {}) => {
  const p: DynamicsRowProps = { cues: CUES, grid: { bpm: 60, beatsPerBar: 4, firstBar: 0 }, duration: 60, pps: 10, fonts: true, timeAt: (x) => x / 10, onGo: vi.fn(), onMove: vi.fn(), onHold: vi.fn(), ...over }
  const { container } = render(<DynamicsRow {...p} />)
  return { p, flag: (id: string) => container.querySelector<HTMLElement>(`[data-dynamic="${id}"]`)! }
}
beforeEach(() => { forgetTextWidths(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('linha das dinâmicas', () => {
  it('cada uma no tempo dela; a que não tem lugar pro nome vira só a marca, com o nome acessível', () => {
    const { flag } = setup()
    expect([flag('s'), flag('n'), flag('b')].map((e) => e.style.left)).toEqual(['80px', '90px', '300px'])
    expect([flag('s'), flag('n'), flag('b')].map((e) => e.textContent)).toEqual(['', '1', 'Bateria Entra'])
    expect(screen.getByRole('button', { name: 'Ir para Suave' })).toBe(flag('s'))
  })

  it('tocar vai pro ponto dela; encostar sem arrastar é tocar', () => {
    const { p, flag } = setup()
    fireEvent.click(flag('b'))
    expect(p.onGo).toHaveBeenLastCalledWith(30)
    pointer(flag('s'), 'down', { clientX: 80 })
    pointer(flag('s'), 'move', { clientX: 82 })
    pointer(flag('s'), 'up', { clientX: 82 })
    expect(p.onMove).not.toHaveBeenCalled()
  })

  it('arrastar cola no tempo, passa das outras e só muda ao soltar; o clique que vem depois não leva a agulha', () => {
    const { p, flag } = setup()
    pointer(flag('s'), 'down', { clientX: 80 })
    pointer(flag('s'), 'move', { clientX: 243 })
    expect(flag('s').style.left).toBe('240px')
    expect(p.onMove).not.toHaveBeenCalled()
    pointer(flag('s'), 'up', { clientX: 243 })
    fireEvent.click(flag('s'))
    expect(p.onMove).toHaveBeenCalledExactlyOnceWith('s', 24)
    expect(p.onGo).not.toHaveBeenCalled()
    expect(vi.mocked(p.onHold).mock.calls).toEqual([[true], [false]])
    // O clique seguinte volta a valer.
    fireEvent.click(flag('s'))
    expect(p.onGo).toHaveBeenCalledTimes(1)
  })

  it('nunca passa do fim da música, e cancelar deixa como estava', () => {
    const { p, flag } = setup()
    pointer(flag('b'), 'down', { clientX: 300 })
    pointer(flag('b'), 'move', { clientX: 900 })
    expect(flag('b').style.left).toBe('590px')
    pointer(flag('b'), 'cancel')
    expect(flag('b').style.left).toBe('300px')
    expect(p.onMove).not.toHaveBeenCalled()
  })
})
