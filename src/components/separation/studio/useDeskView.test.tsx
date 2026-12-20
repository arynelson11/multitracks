// @vitest-environment jsdom
import { useLayoutEffect } from 'react'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_PX_PER_SECOND } from '../../../lib/separation/timeline'
import { useDeskView, useZoomGestures, type DeskView } from './useDeskView'

// A tela de mentira: 1276 px de área, 276 de cabeçalho, 70 de régua e seções. A música tem 100 s.
const box = { area: 1276, head: 276, height: 600, top: 70, window: 1440 }
let needle = { t: 0, playing: false }
let view: DeskView
let el: HTMLDivElement

function Host({ duration = 100, lanes = 6 }: { duration?: number; lanes?: number }) {
  const { view: v, scroller, corner } = useDeskView({ duration, lanes, now: () => needle.t, playing: () => needle.playing })
  useZoomGestures(scroller, v)
  useLayoutEffect(() => { view = v; el = scroller.current! })
  return <div ref={scroller} onScroll={v.onScroll}><div ref={corner} data-corner="" /></div>
}
const size = (name: 'clientWidth' | 'clientHeight' | 'offsetWidth' | 'offsetHeight', get: (n: HTMLElement) => number) =>
  vi.spyOn(HTMLElement.prototype, name, 'get').mockImplementation(function (this: HTMLElement) { return get(this) })
let resize: () => void = () => {}

beforeEach(() => {
  Object.assign(box, { area: 1276, head: 276, height: 600, top: 70, window: 1440 })
  needle = { t: 0, playing: false }
  size('clientWidth', () => box.area)
  size('clientHeight', () => box.height)
  size('offsetWidth', () => box.head)
  size('offsetHeight', () => box.top)
  vi.stubGlobal('innerWidth', box.window)
  vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { resize = cb } observe() {} disconnect() {} })
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

/** Onde a agulha aparece, em px a partir do cabeçalho. */
const needleX = () => needle.t * view.pps - el.scrollLeft
const scrollTo = (x: number) => { el.scrollLeft = x; fireEvent.scroll(el) }

describe('a vista da mesa', () => {
  it('abre com a música inteira na tela e as faixas dividindo a altura', () => {
    render(<Host />)
    expect(view).toMatchObject({ width: 1000, zoom: 0, sheet: 1000, lane: 88, phone: false, follow: true })
    expect(view.pps).toBeCloseTo(9.82)
    expect(el.scrollLeft).toBe(0)
  })

  it('o zoom segura a agulha no mesmo lugar da tela; CABER volta tudo', () => {
    needle.t = 40
    render(<Host />)
    const before = needleX()
    act(() => view.zoomTo(0.6))
    expect(view.zoom).toBe(0.6)
    expect(needleX()).toBeCloseTo(before, 0)
    act(() => view.setLaneZoom(1))
    expect(view.lane).toBe(230)
    act(() => view.fit())
    expect(view).toMatchObject({ zoom: 0, sheet: 1000, lane: 88 })
    expect(el.scrollLeft).toBe(0)
  })

  it('a agulha fora da tela não puxa a vista: o zoom e a mudança de largura seguram o que se vê', () => {
    needle.t = 2
    render(<Host />)
    act(() => view.zoomTo(0.8))
    scrollTo(5000)
    const left = el.scrollLeft / view.pps
    act(() => { box.area = 928; resize() })
    expect(view.width).toBe(652)
    expect(el.scrollLeft / view.pps).toBeCloseTo(left, 1)
  })

  it('abrir a ferramenta encolhe a área e a agulha fica onde estava', () => {
    needle.t = 50
    render(<Host />)
    act(() => view.zoomTo(0.7))
    const x = needleX()
    act(() => { box.area = 1100; resize() })
    expect(needleX()).toBeCloseTo(x, 0)
  })

  it('tocando, vira a página quando a agulha chega no fim da tela; parado, segurando a régua ou sem SEGUIR, não', () => {
    render(<Host />)
    act(() => view.zoomTo(1))
    expect(view.pps).toBe(MAX_PX_PER_SECOND)
    expect(view.turn(5, true)).toBe(0)
    expect(view.turn(5.5, true)).toBeCloseTo(5.5 * 170 - 60)
    el.scrollLeft = 0
    expect(view.turn(5.5, false)).toBe(0)
    view.hold(true)
    expect(view.turn(5.5, true)).toBe(0)
    view.hold(false)
    act(() => view.toggleFollow())
    expect(view.follow).toBe(false)
    expect(view.turn(5.5, true)).toBe(0)
  })

  it('rolar de lado com a música tocando desliga o SEGUIR; a virada da página e a rolagem pra baixo não', () => {
    render(<Host />)
    act(() => view.zoomTo(1))
    needle = { t: 6, playing: true }
    act(() => { view.turn(6, true); fireEvent.scroll(el) })
    expect(view.follow).toBe(true)
    act(() => { el.scrollTop = 300; fireEvent.scroll(el) })
    expect(view.follow).toBe(true)
    act(() => scrollTo(3000))
    expect(view.follow).toBe(false)
  })

  it('no celular em pé, sem o botão SEGUIR, rolar com o dedo só espera um pouco e a tela volta pra agulha', () => {
    Object.assign(box, { area: 390, head: 104 })
    vi.stubGlobal('innerWidth', 390)
    const clock = vi.spyOn(performance, 'now').mockReturnValue(10_000)
    render(<Host />)
    needle = { t: 2, playing: true }
    act(() => scrollTo(900))
    expect(view.follow).toBe(true)
    expect(view.turn(2, true)).toBe(900)
    clock.mockReturnValue(13_001)
    expect(view.turn(2, true)).toBeCloseTo(2 * view.pps - 286 * 0.06)
  })

  it('parado, rolar de lado não mexe no SEGUIR; pedir um tempo fora da tela traz ele', () => {
    render(<Host />)
    act(() => view.zoomTo(1))
    act(() => scrollTo(4000))
    expect(view.follow).toBe(true)
    act(() => view.reveal(10))
    expect(10 * view.pps - el.scrollLeft).toBeCloseTo(60)
    const at = el.scrollLeft
    act(() => view.reveal(10.5))
    expect(el.scrollLeft).toBe(at)
  })

  it('a faixa escolhida pelo teclado aparece inteira', () => {
    Object.assign(box, { height: 300 })
    render(<Host lanes={8} />)
    expect(view.lane).toBe(60)
    act(() => view.revealLane(7))
    expect(el.scrollTop).toBe(8 * 60 - 230)
    act(() => view.revealLane(0))
    expect(el.scrollTop).toBe(0)
  })

  it('no celular em pé abre de perto (uns 20 px por segundo) quando a duração chega, e guarda o zoom da pessoa', () => {
    Object.assign(box, { area: 390, head: 104, window: 390 })
    vi.stubGlobal('innerWidth', 390)
    const { rerender } = render(<Host duration={0} />)
    expect(view).toMatchObject({ phone: true, zoom: 0 })
    rerender(<Host duration={300} />)
    expect(view.pps).toBeCloseTo(20)
    expect(view.lane).toBe(104)
    act(() => view.zoomTo(0.9))
    rerender(<Host duration={301} />)
    expect(view.zoom).toBe(0.9)
  })

  it('o tempo embaixo do ponteiro desconta o cabeçalho e a rolagem', () => {
    render(<Host />)
    expect(view.timeAt(276)).toBe(0)
    act(() => view.zoomTo(1))
    act(() => scrollTo(1700))
    expect(view.timeAt(276 + 170)).toBeCloseTo(11)
    expect(view.timeAt(-2000)).toBe(0)
    expect(view.timeAt(99999)).toBe(100)
  })
})

describe('zoom no gesto', () => {
  const wheel = (init: WheelEventInit) => { const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init }); act(() => { el.dispatchEvent(e) }); return e }

  it('roda com Ctrl ou Cmd dá zoom embaixo do ponteiro; sem eles, rola', () => {
    render(<Host />)
    expect(wheel({ deltaY: -10 }).defaultPrevented).toBe(false)
    expect(view.zoom).toBe(0)
    act(() => view.zoomTo(0.5))
    const at = view.timeAt(276 + 400)
    expect(wheel({ deltaY: -10, ctrlKey: true, clientX: 276 + 400 }).defaultPrevented).toBe(true)
    expect(view.zoom).toBeCloseTo(0.56)
    expect(view.timeAt(276 + 400)).toBeCloseTo(at, 1)
    wheel({ deltaY: 5000, metaKey: true, clientX: 276 })
    expect(view.zoom).toBeCloseTo(0.47)
  })

  it('a pinça estica a música na mesma conta dos dedos', () => {
    render(<Host />)
    act(() => view.zoomTo(0.5))
    const pps = view.pps
    const touches = (gap: number) => [{ clientX: 700 - gap / 2, clientY: 0 }, { clientX: 700 + gap / 2, clientY: 0 }]
    const touch = (type: string, list: object[]) => { const e = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches: list }); act(() => { el.dispatchEvent(e) }); return e }
    touch('touchstart', touches(100))
    expect(touch('touchmove', touches(150)).defaultPrevented).toBe(true)
    expect(view.pps).toBeCloseTo(pps * 1.5)
    touch('touchend', [])
    expect(touch('touchmove', touches(400)).defaultPrevented).toBe(false)
    expect(view.pps).toBeCloseTo(pps * 1.5)
  })
})
