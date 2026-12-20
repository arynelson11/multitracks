// @vitest-environment jsdom
import { useRef } from 'react'
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetTextWidths, textWidth, useFit } from './fit'

beforeEach(() => forgetTextWidths())
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('largura do texto', () => {
  it('mede no canvas com a fonte pedida, uma vez por texto', () => {
    const measureText = vi.fn((s: string) => ({ width: s.length * 7 }))
    const g = { font: '', measureText }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(g as unknown as null)
    expect(textWidth('Refrão', '700 11px Inter')).toBe(42)
    expect(g.font).toBe('700 11px Inter')
    expect(textWidth('Refrão', '700 11px Inter')).toBe(42)
    expect(measureText).toHaveBeenCalledTimes(1)
    forgetTextWidths()
    textWidth('Refrão', '700 11px Inter')
    expect(measureText).toHaveBeenCalledTimes(2)
  })

  it('sem canvas, estima pelo tamanho da letra', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect(textWidth('1234567890', '700 10px Inter')).toBe(62)
  })
})

describe('useFit', () => {
  // A caixa tem 100 px; a cada passo o texto encolhe 30.
  const Box = ({ text, last }: { text: string; last: number }) => {
    const root = useRef<HTMLDivElement>(null)
    useFit(root, last, text)
    return <div ref={root} data-testid="r"><span data-fit-text="">{text}</span></div>
  }
  const setup = (full: number) => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100)
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
      return full - 30 * Number(this.closest('[data-fit]')?.getAttribute('data-fit') ?? 0)
    })
  }

  it('para no primeiro passo em que o texto cabe', () => {
    setup(150)
    const { getByTestId } = render(<Box text="Instrumental" last={3} />)
    expect(getByTestId('r').dataset.fit).toBe('2')
  })

  it('cabendo, não encolhe; não cabendo nunca, fica no último', () => {
    setup(90)
    const { getByTestId, unmount } = render(<Box text="Voz" last={3} />)
    expect(getByTestId('r').dataset.fit).toBe('0')
    unmount()
    setup(900)
    expect(render(<Box text="comprido" last={3} />).getByTestId('r').dataset.fit).toBe('3')
  })
})
