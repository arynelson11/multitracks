// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Cycle, TimelineGrid } from '../../../lib/separation/timeline'
import { pointer } from '../../../test/pointer'
import { DeskFrame } from './deskFrame'
import { drawRuler } from './drawRuler'
import { Ruler, type RulerProps } from './Ruler'

// 60 BPM em 4/4 a partir do zero: um tempo por segundo, 10 px por segundo.
const GRID: TimelineGrid = { bpm: 60, beatsPerBar: 4, firstBar: 0 }
const setup = (over: Partial<RulerProps> = {}) => {
  const p: RulerProps = {
    grid: GRID, duration: 100, pps: 10, width: 1000, cycle: { start: 20, end: 40 }, loopOn: false, playing: false, frame: new DeskFrame(), fonts: true,
    timeAt: (x) => Math.min(100, Math.max(0, x / 10)), onCycle: vi.fn(), onToggleLoop: vi.fn(), onSeek: vi.fn(), onHold: vi.fn(), ...over,
  }
  const { container, rerender } = render(<Ruler {...p} />)
  const $ = (s: string) => container.querySelector<HTMLElement>(s)!
  return { p, ruler: $('[data-studio-ruler]'), bar: $('[data-cycle]'), start: $('[data-cycle-edge="start"]'), end: $('[data-cycle-edge="end"]'), strip: $('[data-cycle-strip]'), $, rerender }
}
const drag = (el: Element, from: number, to: number, o: object = {}) => {
  pointer(el, 'down', { clientX: from, clientY: 5, ...o })
  pointer(el, 'move', { clientX: to, clientY: 5, ...o })
  pointer(el, 'up', { clientX: to, clientY: 5, ...o })
}
beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('régua: a agulha', () => {
  it('parada, encostar e arrastar já levam a agulha', () => {
    const { p, ruler } = setup()
    pointer(ruler, 'down', { clientX: 300, clientY: 25 })
    expect(p.onSeek).toHaveBeenLastCalledWith(30)
    pointer(ruler, 'move', { clientX: 412, clientY: 25 })
    expect(p.onSeek).toHaveBeenLastCalledWith(41.2)
    pointer(ruler, 'up', { clientX: 412, clientY: 25 })
    expect(vi.mocked(p.onHold).mock.calls).toEqual([[true], [false]])
  })

  it('tocando, só vai quando solta; e o gesto cancelado não vai', () => {
    const { p, ruler } = setup({ playing: true })
    pointer(ruler, 'down', { clientX: 300, clientY: 25 })
    pointer(ruler, 'move', { clientX: 500, clientY: 25 })
    expect(p.onSeek).not.toHaveBeenCalled()
    pointer(ruler, 'up', { clientX: 500, clientY: 25 })
    expect(p.onSeek).toHaveBeenCalledExactlyOnceWith(50)
    pointer(ruler, 'down', { clientX: 100, clientY: 25 })
    pointer(ruler, 'cancel')
    expect(p.onSeek).toHaveBeenCalledTimes(1)
  })
})

describe('régua: o ciclo', () => {
  it('arrastar na tira de cima marca um trecho colado nos tempos, e ele já nasce ligado', () => {
    const { p, strip, bar } = setup()
    pointer(strip, 'down', { clientX: 503, clientY: 5 })
    pointer(strip, 'move', { clientX: 618, clientY: 5 })
    expect(bar.style.left).toBe('500px')
    expect(bar.style.width).toBe('120px')
    expect(bar.dataset.on).toBe('true')
    expect(p.onCycle).not.toHaveBeenCalled()
    pointer(strip, 'up', { clientX: 618, clientY: 5 })
    expect(p.onCycle).toHaveBeenCalledExactlyOnceWith({ start: 50, end: 62 }, true)
    expect(p.onSeek).not.toHaveBeenCalled()
  })

  it('clicar na tira ou no trecho sem arrastar liga e desliga o loop', () => {
    const { p, strip, bar } = setup()
    drag(strip, 700, 702)
    drag(bar, 250, 250)
    expect(p.onToggleLoop).toHaveBeenCalledTimes(2)
    expect(p.onCycle).not.toHaveBeenCalled()
  })

  it('puxar uma ponta muda só ela; arrastar o meio leva o trecho inteiro; ligado continua ligado', () => {
    const { p, start, end, bar } = setup({ loopOn: true })
    drag(end, 400, 553)
    expect(p.onCycle).toHaveBeenLastCalledWith({ start: 20, end: 55 }, true)
    drag(start, 200, 900)
    expect(p.onCycle).toHaveBeenLastCalledWith({ start: 39, end: 40 }, true)
    drag(bar, 300, 350)
    expect(p.onCycle).toHaveBeenLastCalledWith({ start: 25, end: 45 }, true)
  })

  it('o gesto cancelado deixa o trecho como estava', () => {
    const { p, end, bar } = setup()
    pointer(end, 'down', { clientX: 400, clientY: 5 })
    pointer(end, 'move', { clientX: 600, clientY: 5 })
    expect(bar.style.width).toBe('400px')
    pointer(end, 'cancel')
    expect(bar.style.width).toBe('200px')
    expect(p.onCycle).not.toHaveBeenCalled()
  })

  it('no dedo a tira de cima é régua, e encostar numa ponta leva a agulha', () => {
    const { p, strip, end } = setup()
    const touch = { pointerType: 'touch' }
    drag(strip, 700, 700, touch)
    expect(p.onSeek).toHaveBeenLastCalledWith(70)
    drag(end, 400, 401, touch)
    expect(p.onSeek).toHaveBeenLastCalledWith(40)
    drag(end, 400, 480, touch)
    expect(p.onCycle).toHaveBeenLastCalledWith({ start: 20, end: 48 }, false)
    expect(p.onToggleLoop).not.toHaveBeenCalled()
  })

  it('sem trecho marcado não desenha nenhum, e sem grade nada gruda', () => {
    const { p, strip, $ } = setup({ cycle: null, grid: null })
    expect($('[data-cycle]')).toBeNull()
    drag(strip, 503, 618)
    const made = vi.mocked(p.onCycle).mock.calls[0][0] as Cycle
    expect(made.start).toBeCloseTo(50.3)
    expect(made.end).toBeCloseTo(61.8)
  })
})

describe('desenho da régua', () => {
  const draw = (grid: TimelineGrid | null, pps: number) => {
    const texts: string[] = []
    const g = { clearRect() {}, fillRect: vi.fn(), fillText: (t: string) => texts.push(t), globalAlpha: 1, fillStyle: '', font: '' }
    drawRuler(g as unknown as CanvasRenderingContext2D, { grid, pps, duration: 60, width: 600, height: 37, fromPx: 0, ink: '#fff', soft: '#999', mono: 'mono' })
    return { texts, marks: g.fillRect.mock.calls.length }
  }
  it('com grade escreve os compassos, com o relógio do lado quando há espaço; sem ela, o tempo', () => {
    expect(draw(GRID, 10).texts.slice(0, 4)).toEqual(['1', '2', '3', '4'])
    expect(draw(GRID, 40).texts.slice(0, 4)).toEqual(['1', '0:00', '2', '0:04'])
    expect(draw(null, 10).texts.slice(0, 3)).toEqual(['0:00', '0:10', '0:20'])
  })
})
