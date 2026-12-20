// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WavePeaks } from '../../../lib/separation/waveform'
import { DeskFrame } from './deskFrame'
import { forgetTextWidths } from './fit'
import { TrackLane, type TrackLaneProps } from './TrackLane'

const draws = vi.hoisted(() => vi.fn())
vi.mock('../../../lib/separation/waveform', async (real) => ({ ...(await real<object>()), drawWave: draws, canvasAt: (c: HTMLCanvasElement) => ({ canvas: c }) }))

const peaks: WavePeaks = { max: new Int8Array(10), min: new Int8Array(10), rms: new Int8Array(10) }
const props = (over: Partial<TrackLaneProps> = {}): TrackLaneProps => ({
  id: 'vocals', label: 'Voz', color: '#06b6d4', status: 'pronta', progress: 0, peaks, selected: false, silenced: false,
  pps: 10, width: 500, height: 88, duration: 60, grid: { bpm: 60, beatsPerBar: 4, firstBar: 0 }, cues: null, frame: new DeskFrame(), fonts: true,
  timeAt: (x) => x / 10, onPick: vi.fn(), onRetry: vi.fn(), ...over,
})
const region = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-track-region]')!
beforeEach(() => { draws.mockClear(); forgetTextWidths(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('pista da faixa', () => {
  it('a região tem o tamanho da música, e tocar nela escolhe a faixa e leva a agulha', () => {
    const p = props()
    const { container } = render(<TrackLane {...p} />)
    expect(region(container).style.width).toBe('600px')
    expect(region(container).textContent).toBe('Voz')
    fireEvent.click(region(container), { clientX: 120 })
    expect(p.onPick).toHaveBeenCalledExactlyOnceWith('vocals', 12)
  })

  it('a onda é desenhada só na parte à vista (com a folga), e de novo só quando algo muda', () => {
    const p = props()
    const { rerender } = render(<TrackLane {...p} />)
    const last = () => draws.mock.lastCall![1]
    expect(last()).toMatchObject({ peaks, width: 780, height: 60, fromPx: -140, pps: 10, color: '#06b6d4', silenced: false })
    expect(last().lines.slice(0, 3)).toEqual([0, 40, 80])
    const n = draws.mock.calls.length
    p.frame.run({ t: 1, playing: true, left: 0 })
    p.frame.run({ t: 2, playing: true, left: 0 })
    expect(draws).toHaveBeenCalledTimes(n)
    p.frame.run({ t: 2, playing: true, left: 300 })
    expect(draws).toHaveBeenCalledTimes(n + 1)
    expect(last().fromPx).toBe(160)
    rerender(<TrackLane {...p} silenced />)
    expect(last()).toMatchObject({ silenced: true, fromPx: 160 })
  })

  it('carregando mostra o andamento dela; as outras, que estão na fila', () => {
    const { container, rerender } = render(<TrackLane {...props({ status: 'carregando', progress: 0.42, peaks: null, duration: 0 })} />)
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('42')
    expect(region(container).textContent).toContain('Carregando')
    expect(region(container).style.width).toBe('500px')
    rerender(<TrackLane {...props({ status: 'esperando', peaks: null })} />)
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(region(container).textContent).toContain('Na fila')
  })

  it('a faixa que falhou diz isso na faixa dela, com Tentar de novo', () => {
    const p = props({ status: 'falhou', peaks: null })
    const { container } = render(<TrackLane {...p} />)
    expect(region(container).textContent).toContain('Esta faixa não carregou.')
    expect(container.querySelector('canvas')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo: Voz' }))
    expect(p.onRetry).toHaveBeenCalledExactlyOnceWith('vocals')
    expect(p.onPick).not.toHaveBeenCalled()
  })

  it('na voz guia, as falas aparecem no lugar delas; a que não cabe antes da próxima vira só o risco', () => {
    const cues = [{ id: 'a', time: 0, label: 'Verso 1' }, { id: 'b', time: 20, label: 'Refrão' }, { id: 'c', time: 21, label: 'Crescendo' }]
    const { container } = render(<TrackLane {...props({ id: 'voiceguide', label: 'Voz guia', cues })} />)
    const at = [...container.querySelectorAll<HTMLElement>('[data-cue]')]
    expect(at.map((e) => [e.style.left, e.textContent])).toEqual([['0px', 'Verso 1'], ['200px', ''], ['210px', 'Crescendo']])
    expect(region(container).textContent).not.toContain('Voz guia')
  })
})
