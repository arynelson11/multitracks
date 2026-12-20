// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, renderHook } from '@testing-library/react'
import { deskKeyAction, useDeskKeys } from './deskKeys'

const el = (html: string): Element => {
  document.body.innerHTML = html
  return document.body.querySelector('[data-x]') ?? document.body.firstElementChild ?? document.body
}
const act = (key: string, target: Element | null = document.body, over: Partial<KeyboardEvent> = {}) =>
  deskKeyAction({ key, target, altKey: false, ctrlKey: false, metaKey: false, isComposing: false, defaultPrevented: false, ...over })

afterEach(() => { cleanup(); document.body.innerHTML = '' })

describe('atalhos da mesa', () => {
  it('cada tecla faz a sua ação, maiúscula ou minúscula', () => {
    const map: Record<string, string> = {
      ' ': 'toggle', Enter: 'start', Home: 'start', End: 'end', c: 'loop', C: 'loop', k: 'click', K: 'click', m: 'mute', s: 'solo', z: 'fit',
      ArrowUp: 'trackUp', ArrowDown: 'trackDown', ArrowLeft: 'barBack', ArrowRight: 'barForward', '+': 'zoomIn', '=': 'zoomIn', '-': 'zoomOut', Escape: 'escape',
    }
    for (const [key, action] of Object.entries(map)) expect(act(key), key).toBe(action)
    expect(act('x')).toBeNull()
  })

  it('nunca com o foco em campo de texto, menos o Esc', () => {
    for (const html of ['<input data-x>', '<input data-x type="number">', '<textarea data-x></textarea>', '<select data-x></select>', '<div data-x contenteditable="true"></div>']) {
      const t = el(html)
      for (const key of [' ', 'c', 'm', 'ArrowLeft', 'Enter']) expect(act(key, t), html + key).toBeNull()
      expect(act('Escape', t)).toBe('escape')
    }
  })

  it('volume, pan e lente ficam com as setas, Home e End; o resto continua valendo', () => {
    for (const html of ['<div data-x role="slider"></div>', '<input data-x type="range">', '<button data-x role="radio"></button>', '<button data-x role="tab"></button>']) {
      const t = el(html)
      for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']) expect(act(key, t), html + key).toBeNull()
      expect(act(' ', t)).toBe('toggle')
      expect(act('c', t)).toBe('loop')
    }
  })

  it('o Espaço toca mesmo com um botão em foco, e o Enter continua sendo do botão', () => {
    const b = el('<button data-x>LOOP</button>')
    expect(act(' ', b)).toBe('toggle')
    expect(act('Enter', b)).toBeNull()
    expect(act('Enter', el('<a data-x href="#">x</a>'))).toBeNull()
  })

  it('com uma janela por cima, nada vale', () => {
    for (const html of ['<dialog open><button data-x></button></dialog>', '<div role="dialog" aria-modal="true"><button data-x></button></div>']) {
      const t = el(html)
      for (const key of [' ', 'Escape', 'c']) expect(act(key, t)).toBeNull()
    }
  })

  it('ignora Ctrl, Cmd, Alt, acento no meio e evento já tratado', () => {
    expect(act('c', document.body, { metaKey: true })).toBeNull()
    expect(act('s', document.body, { ctrlKey: true })).toBeNull()
    expect(act('m', document.body, { altKey: true })).toBeNull()
    expect(act('c', document.body, { isComposing: true })).toBeNull()
    expect(act('c', document.body, { defaultPrevented: true })).toBeNull()
  })
})

describe('useDeskKeys', () => {
  it('chama a ação, segura o que o navegador faria e para quando desliga', () => {
    const run = vi.fn()
    const { rerender } = renderHook(({ on }) => useDeskKeys(run, on), { initialProps: { on: true } })
    expect(fireEvent.keyDown(document.body, { key: ' ' })).toBe(false)
    expect(run).toHaveBeenCalledExactlyOnceWith('toggle')
    expect(fireEvent.keyDown(document.body, { key: 'x' })).toBe(true)
    rerender({ on: false })
    fireEvent.keyDown(document.body, { key: ' ' })
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('segurar a tecla só repete setas e zoom; o Espaço segurado não repete nem rola a página', () => {
    const run = vi.fn()
    renderHook(() => useDeskKeys(run, true))
    for (const key of [' ', 'c', 'k', 'm', 's', 'z']) expect(fireEvent.keyDown(document.body, { key, repeat: true }), key).toBe(false)
    expect(run).not.toHaveBeenCalled()
    for (const key of ['ArrowLeft', 'ArrowDown', '+', '-']) fireEvent.keyDown(document.body, { key, repeat: true })
    expect(run).toHaveBeenCalledTimes(4)
  })

  it('soltar o Espaço em cima de um botão não aperta o botão', () => {
    renderHook(() => useDeskKeys(vi.fn(), true))
    const b = el('<button data-x>LOOP</button>')
    expect(fireEvent.keyUp(b, { key: ' ' })).toBe(false)
    expect(fireEvent.keyUp(el('<textarea data-x></textarea>'), { key: ' ' })).toBe(true)
  })

  it('o Esc sem nada pra fechar segue pro resto do app', () => {
    const run = vi.fn((a: string) => a !== 'escape')
    renderHook(() => useDeskKeys(run, true))
    expect(fireEvent.keyDown(document.body, { key: 'Escape' })).toBe(true)
  })
})
