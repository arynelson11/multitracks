// @vitest-environment jsdom
// O balão das 12 notas, preso no botão TOM do visor.
import { useRef, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { KeyPicker } from './KeyPicker'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

const onPick = vi.fn()
function Bar({ value = 'D' }: { value?: string }) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={anchor} onClick={() => setOpen((v) => !v)}>TOM</button>
      <button>Outro</button>
      <KeyPicker open={open} anchorRef={anchor} value={value} onPick={onPick} onClose={() => setOpen(false)} />
    </>
  )
}
const tom = () => screen.getByRole('button', { name: 'TOM' })
const balloon = () => screen.queryByRole('dialog', { name: 'Tom da música' })
const open = (value?: string) => { render(<Bar value={value} />); tom().focus(); fireEvent.click(tom()) }

describe('KeyPicker', () => {
  it('fechado não desenha nada; aberto mostra as 12 notas, com a de agora marcada e em foco', () => {
    render(<Bar />)
    expect(balloon()).toBeNull()
    fireEvent.click(tom())
    const notes = within(balloon()!).getAllByRole('button')
    expect(notes.map((n) => n.textContent)).toEqual(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])
    const now = within(balloon()!).getByRole('button', { name: 'D' })
    expect(now.getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(now)
  })

  it('tom que não está nas 12 notas: abre na primeira, sem nenhuma marcada', () => {
    open('Bm')
    expect(balloon()!.querySelector('[aria-pressed="true"]')).toBeNull()
    expect(document.activeElement?.textContent).toBe('C')
  })

  it('escolher troca, fecha e devolve o foco pro botão', () => {
    open()
    fireEvent.click(within(balloon()!).getByRole('button', { name: 'G#' }))
    expect(onPick).toHaveBeenCalledWith('G#')
    expect(balloon()).toBeNull()
    expect(document.activeElement).toBe(tom())
  })

  it('Esc fecha só o balão (o resto da tela não recebe a tecla) e devolve o foco', () => {
    const behind = vi.fn()
    window.addEventListener('keydown', behind)
    open()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(balloon()).toBeNull()
    expect(document.activeElement).toBe(tom())
    expect(behind).not.toHaveBeenCalled()
    window.removeEventListener('keydown', behind)
  })

  it('tocar fora fecha e não puxa o foco de onde a pessoa tocou; tocar dentro, não fecha', () => {
    open()
    fireEvent.pointerDown(balloon()!)
    expect(balloon()).not.toBeNull()
    const other = screen.getByRole('button', { name: 'Outro' })
    fireEvent.pointerDown(other); other.focus()
    expect(balloon()).toBeNull()
    expect(document.activeElement).toBe(other)
  })

  it('tocar no próprio TOM fecha (o toque não fecha e abre de novo)', () => {
    open()
    fireEvent.pointerDown(tom()); fireEvent.click(tom())
    expect(balloon()).toBeNull()
  })

  it('as setas andam pelas notas, 4 por linha, e nenhuma tecla chega aos atalhos da tela', () => {
    const behind = vi.fn()
    window.addEventListener('keydown', behind)
    open()
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key })
    press('ArrowRight'); expect(document.activeElement?.textContent).toBe('D#')
    press('ArrowDown'); expect(document.activeElement?.textContent).toBe('G')
    press('ArrowUp'); press('ArrowLeft'); expect(document.activeElement?.textContent).toBe('D')
    press('End'); expect(document.activeElement?.textContent).toBe('B')
    press('ArrowRight'); expect(document.activeElement?.textContent).toBe('B')
    press('Home'); expect(document.activeElement?.textContent).toBe('C')
    press(' ')
    expect(behind).not.toHaveBeenCalled()
    window.removeEventListener('keydown', behind)
  })

  it('fica embaixo do botão, alinhado pela direita e dentro da janela; sem espaço embaixo, sobe', () => {
    const rect = (r: Partial<DOMRect>) => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}), ...r }) as DOMRect
    const place = (anchor: Partial<DOMRect>) => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return this.textContent === 'TOM' ? rect(anchor) : rect({}) })
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(219)
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(162)
      open()
      const { left, top } = balloon()!.style
      cleanup()
      return { left, top }
    }
    // jsdom: janela de 1024 x 768.
    expect(place({ left: 700, right: 760, top: 10, bottom: 60 })).toEqual({ left: '541px', top: '68px' })
    expect(place({ left: 10, right: 60, top: 10, bottom: 60 })).toEqual({ left: '8px', top: '68px' })
    expect(place({ left: 700, right: 760, top: 700, bottom: 750 })).toEqual({ left: '541px', top: '530px' })
  })
})
