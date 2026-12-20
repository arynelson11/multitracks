// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { faderToGain, gainToFader } from '../../../lib/faderScale'
import { pointer } from '../../../test/pointer'
import { oldLanguageClasses } from '../../../test/psLanguage'
import { DeskFrame } from './deskFrame'
import { PanDial } from './PanDial'
import { TrackHeader, type TrackHeaderProps } from './TrackHeader'
import { VolumeRail } from './VolumeRail'

beforeEach(() => {
  // O trilho vai de 100 a 218 px: o puxador anda 100 px, de 109 a 209.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 100, width: 118, top: 0, height: 28, right: 218, bottom: 28, x: 100, y: 0, toJSON: () => ({}) })
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers() })

const slider = (name: string) => screen.getByRole('slider', { name })
const touch = { pointerType: 'touch' } as const

describe('volume com o nível dentro', () => {
  const setup = (gain = 1, level = 0) => {
    const onChange = vi.fn()
    const frame = new DeskFrame()
    const read = vi.fn(() => level)
    render(<VolumeRail label="Volume, Voz" gain={gain} readLevel={read} frame={frame} onChange={onChange} />)
    return { onChange, frame, read, rail: slider('Volume, Voz') }
  }

  it('mostra o volume na escala do palco, com vírgula no texto', () => {
    const { rail } = setup(1)
    expect(rail.style.getPropertyValue('--f')).toBe('0.7500')
    expect(rail.getAttribute('aria-valuetext')).toBe('0,0 dB')
  })

  it('no mouse vai pro lugar do clique e segue o arrasto; dois cliques voltam a 0 dB', () => {
    const { rail, onChange } = setup(1)
    pointer(rail, 'down', { clientX: 159 })
    expect(onChange).toHaveBeenLastCalledWith(faderToGain(0.5))
    pointer(rail, 'move', { clientX: 400 })
    expect(onChange).toHaveBeenLastCalledWith(faderToGain(1))
    pointer(rail, 'up')
    onChange.mockClear()
    pointer(rail, 'move', { clientX: 120 })
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.doubleClick(rail)
    expect(onChange).toHaveBeenLastCalledWith(1)
  })

  it('no dedo, encostar não muda nada: só arrastando de lado, a partir de onde estava', () => {
    const { rail, onChange } = setup(1)
    pointer(rail, 'down', { ...touch, clientX: 120, clientY: 10 })
    pointer(rail, 'move', { ...touch, clientX: 121, clientY: 10 })
    expect(onChange).not.toHaveBeenCalled()
    pointer(rail, 'move', { ...touch, clientX: 140, clientY: 12 })
    expect(gainToFader(onChange.mock.lastCall![0])).toBeCloseTo(0.95)
  })

  it('descer a lista com o dedo em cima do volume não mexe nele, e o gesto cancelado volta', () => {
    const { rail, onChange } = setup(0.5)
    pointer(rail, 'down', { ...touch, clientX: 120, clientY: 10 })
    pointer(rail, 'move', { ...touch, clientX: 122, clientY: 40 })
    pointer(rail, 'move', { ...touch, clientX: 180, clientY: 60 })
    expect(onChange).not.toHaveBeenCalled()
    pointer(rail, 'up', touch)
    pointer(rail, 'down', { ...touch, clientX: 120, clientY: 10 })
    pointer(rail, 'move', { ...touch, clientX: 150, clientY: 10 })
    expect(onChange).toHaveBeenCalledTimes(1)
    pointer(rail, 'cancel', touch)
    expect(onChange).toHaveBeenLastCalledWith(0.5)
  })

  it('no teclado anda em dB', () => {
    const { rail, onChange } = setup(1)
    expect(fireEvent.keyDown(rail, { key: 'ArrowDown' })).toBe(false)
    expect(20 * Math.log10(onChange.mock.lastCall![0])).toBeCloseTo(-1)
    fireEvent.keyDown(rail, { key: 'ArrowRight' })
    expect(20 * Math.log10(onChange.mock.lastCall![0])).toBeCloseTo(1)
    fireEvent.keyDown(rail, { key: 'Home' })
    expect(onChange).toHaveBeenLastCalledWith(0)
    onChange.mockClear()
    fireEvent.keyDown(rail, { key: 'm' })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('o nível acende a cada quadro direto no DOM, e apaga aos poucos quando a música para', () => {
    const { rail, frame, read } = setup(1, 0.8)
    const level = rail.querySelector<HTMLElement>('[data-level]')!
    frame.run({ t: 1, playing: true, left: 0 })
    expect(Number(level.style.getPropertyValue('--v'))).toBeCloseTo(0.64)
    frame.run({ t: 1, playing: false, left: 0 })
    const fading = Number(level.style.getPropertyValue('--v'))
    expect(fading).toBeGreaterThan(0.4)
    expect(fading).toBeLessThan(0.64)
    for (let i = 0; i < 80; i++) frame.run({ t: 1, playing: false, left: 0 })
    expect(level.style.getPropertyValue('--v')).toBe('0.000')
    expect(read).toHaveBeenCalledTimes(1)
  })
})

describe('pan', () => {
  const setup = (pan = 0) => {
    const onChange = vi.fn()
    render(<PanDial label="Pan, Voz" pan={pan} onChange={onChange} />)
    return { onChange, dial: slider('Pan, Voz') }
  }

  it('arrasta pra cima e pra baixo, dois cliques centralizam', () => {
    const { dial, onChange } = setup(0.2)
    expect(dial.getAttribute('aria-valuetext')).toBe('R20')
    pointer(dial, 'down', { clientY: 100 })
    pointer(dial, 'move', { clientY: 50 })
    expect(onChange).toHaveBeenLastCalledWith(0.9)
    pointer(dial, 'up')
    fireEvent.doubleClick(dial)
    expect(onChange).toHaveBeenLastCalledWith(0)
  })

  it('setas do teclado e a roda do mouse, aos poucos', () => {
    const { dial, onChange } = setup()
    fireEvent.keyDown(dial, { key: 'ArrowLeft' })
    expect(onChange).toHaveBeenLastCalledWith(-0.05)
    const wheel = (deltaY: number) => { const e = new WheelEvent('wheel', { deltaY, cancelable: true, bubbles: true }); act(() => { dial.dispatchEvent(e) }); return e }
    onChange.mockClear()
    expect(wheel(-100).defaultPrevented).toBe(true)
    expect(onChange).toHaveBeenLastCalledWith(0.1)
    onChange.mockClear()
    for (let i = 0; i < 4; i++) wheel(10)
    expect(onChange).not.toHaveBeenCalled()
    wheel(10)
    expect(onChange).toHaveBeenCalledExactlyOnceWith(-0.05)
  })
})

describe('cabeçalho da faixa', () => {
  const props = (over: Partial<TrackHeaderProps> = {}): TrackHeaderProps => ({
    id: 'vocals', label: 'Voz', kind: 'voz', mix: { volume: 1, pan: 0, muted: false, soloed: false }, selected: false, silenced: false, low: false,
    downloadLocked: false, downloading: false, frame: new DeskFrame(), readLevel: () => 0, onSelect: vi.fn(), onMix: vi.fn(), onDownload: vi.fn(), ...over,
  })

  it('mudo e solo com nome e estado; eles não escolhem a faixa, e o resto do cabeçalho escolhe', () => {
    const p = props({ mix: { volume: 1, pan: 0, muted: true, soloed: false } })
    const { container } = render(<TrackHeader {...p} />)
    const m = screen.getByRole('button', { name: 'Mudo, Voz' })
    const s = screen.getByRole('button', { name: 'Solo, Voz' })
    expect([m.getAttribute('aria-pressed'), s.getAttribute('aria-pressed')]).toEqual(['true', 'false'])
    expect([m, s].every((b) => b.dataset.touchException === 'ms')).toBe(true)
    fireEvent.click(m)
    expect(p.onMix).toHaveBeenLastCalledWith('vocals', { muted: false })
    fireEvent.click(s)
    expect(p.onMix).toHaveBeenLastCalledWith('vocals', { soloed: true })
    expect(p.onSelect).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Escolher a faixa Voz' }))
    expect(p.onSelect).toHaveBeenCalledWith('vocals')
    expect(oldLanguageClasses(container)).toEqual([])
  })

  it('mexer no pan mostra o valor dele no lugar do volume por um instante', () => {
    vi.useFakeTimers()
    const p = props({ mix: { volume: 0.5, pan: 0, muted: false, soloed: false } })
    const { container, rerender } = render(<TrackHeader {...p} />)
    const text = () => container.querySelector('[data-track-value]')!.textContent
    expect(text()).toBe('−6,0')
    fireEvent.keyDown(slider('Pan, Voz'), { key: 'ArrowRight' })
    expect(p.onMix).toHaveBeenLastCalledWith('vocals', { pan: 0.05 })
    rerender(<TrackHeader {...p} mix={{ ...p.mix, pan: 0.05 }} />)
    expect(text()).toBe('R5')
    act(() => { vi.advanceTimersByTime(1000) })
    expect(text()).toBe('−6,0')
  })

  it('baixar a faixa; fora do plano mostra o cadeado e continua tocável', () => {
    const p = props()
    const { rerender } = render(<TrackHeader {...p} />)
    fireEvent.click(screen.getByRole('button', { name: 'Baixar Voz' }))
    expect(p.onDownload).toHaveBeenCalledWith('vocals')
    rerender(<TrackHeader {...p} downloadLocked />)
    const locked = screen.getByRole('button', { name: 'Baixar Voz' })
    expect(locked.title).toBe('Download disponível nos planos pagos')
    fireEvent.click(locked)
    expect(p.onDownload).toHaveBeenCalledTimes(2)
    rerender(<TrackHeader {...p} downloading />)
    expect((screen.getByRole('button', { name: 'Baixando Voz' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
