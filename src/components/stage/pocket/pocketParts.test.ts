// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readPocketTab, savePocketTab, shownTab, tabsFor } from './pocketParts'
import { useScrollMore } from './useScrollMore'

beforeEach(() => localStorage.clear())
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('partes do palco de bolso', () => {
  it('as seções só são aba no celular; fora dele, quem estava nelas vê o mixer', () => {
    expect(tabsFor(true)).toEqual(['secoes', 'mixer', 'repertorio', 'pads', 'letra'])
    expect(tabsFor(false)).toEqual(['mixer', 'repertorio', 'pads', 'letra'])
    expect(shownTab('secoes', false)).toBe('mixer')
    expect(shownTab('secoes', true)).toBe('secoes')
    expect(shownTab('pads', false)).toBe('pads')
  })

  it('lembra a aba; valor estranho ou aparelho que não deixa guardar volta pras seções, sem quebrar', () => {
    expect(readPocketTab()).toBe('secoes')
    savePocketTab('letra')
    expect(readPocketTab()).toBe('letra')
    localStorage.setItem('mt_palco_aba', 'outra-coisa')
    expect(readPocketTab()).toBe('secoes')
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('sem espaço') })
    expect(() => savePocketTab('mixer')).not.toThrow()
    expect(readPocketTab()).toBe('secoes')
  })
})

describe('aviso de que a parte continua embaixo', () => {
  const sizes = { scrollHeight: 400, clientHeight: 200 }
  function Box() {
    const more = useScrollMore<HTMLDivElement>()
    return createElement('div', { ref: more, 'data-box': '' }, createElement('p'))
  }
  it('marca enquanto há conteúdo embaixo, e desmarca no fim da rolagem', () => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => sizes.scrollHeight)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => sizes.clientHeight)
    render(createElement(Box))
    const box = document.querySelector<HTMLElement>('[data-box]')!
    expect(box.dataset.more).toBe('true')
    act(() => { box.scrollTop = 199; fireEvent.scroll(box) })
    expect(box.dataset.more).toBe('false')
    act(() => { box.scrollTop = 50; fireEvent.scroll(box) })
    expect(box.dataset.more).toBe('true')
  })
  it('cabendo tudo, nada é marcado', () => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => 200)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => 200)
    render(createElement(Box))
    expect(document.querySelector<HTMLElement>('[data-box]')?.dataset.more).toBe('false')
  })
})
