// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import { DeskFrame, usePainter } from './deskFrame'

afterEach(cleanup)

describe('o quadro da mesa', () => {
  it('chama quem desenha com o mesmo instante e larga quem saiu', () => {
    const f = new DeskFrame()
    const a = vi.fn()
    const b = vi.fn()
    const drop = f.add(a)
    f.add(b)
    const tick = { t: 3, playing: true, left: 120 }
    f.run(tick)
    expect(a).toHaveBeenCalledWith(tick)
    expect(b).toHaveBeenCalledWith(tick)
    drop()
    f.run(tick)
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(2)
  })

  it('usePainter desenha logo depois de renderizar e depois a cada quadro, sempre com o mais novo', () => {
    const f = new DeskFrame()
    f.run({ t: 7, playing: false, left: 0 })
    const first = vi.fn()
    const { rerender, unmount } = renderHook(({ p }) => usePainter(f, p), { initialProps: { p: first } })
    expect(first).toHaveBeenLastCalledWith({ t: 7, playing: false, left: 0 })
    const second = vi.fn()
    rerender({ p: second })
    first.mockClear()
    f.run({ t: 8, playing: true, left: 0 })
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenLastCalledWith({ t: 8, playing: true, left: 0 })
    unmount()
    second.mockClear()
    f.run({ t: 9, playing: true, left: 0 })
    expect(second).not.toHaveBeenCalled()
  })
})
