// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FOLLOWER_VIEWS, notesMark, readSeenNotes, readView, saveSeenNotes, saveView, shownView } from './prefs'

beforeEach(() => { localStorage.clear() })
afterEach(() => { vi.unstubAllGlobals() })

describe('preferências do celular da banda (por aparelho)', () => {
  it('guarda e lê a visão; sem nada guardado, ou com valor desconhecido, volta nulo', () => {
    expect(readView()).toBeNull()
    for (const v of FOLLOWER_VIEWS) {
      saveView(v)
      expect(readView()).toBe(v)
    }
    localStorage.setItem('ps-follower-view', 'outra')
    expect(readView()).toBeNull()
  })

  it('sem armazenamento (modo privado, cota), nada lança', () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('bloqueado') }, setItem() { throw new Error('bloqueado') } })
    expect(readView()).toBeNull()
    expect(readSeenNotes()).toBeNull()
    expect(() => { saveView('notes'); saveSeenNotes('x') }).not.toThrow()
  })

  it('a marca das anotações muda com o texto e não carrega o texto', () => {
    expect(notesMark('Ceia no fim')).toBe(notesMark('Ceia no fim'))
    expect(notesMark('Ceia no fim')).not.toBe(notesMark('Ceia no meio'))
    // Mesmo tamanho, letras trocadas de lugar.
    expect(notesMark('ab')).not.toBe(notesMark('ba'))
    expect(notesMark('Ceia no fim')).not.toMatch(/Ceia|fim/)
    saveSeenNotes(notesMark('Ceia no fim'))
    expect(readSeenNotes()).toBe(notesMark('Ceia no fim'))
  })
})

describe('visão que aparece', () => {
  const com = (lyrics: boolean, chords: boolean, picked = false) => ({ lyrics, chords, picked })

  it('LETRA sem letra mostra a cifra, e o contrário; sem nenhuma das duas, fica na escolhida', () => {
    expect(shownView('lyrics', com(false, true))).toBe('chords')
    expect(shownView('chords', com(true, false))).toBe('lyrics')
    expect(shownView('lyrics', com(false, false))).toBe('lyrics')
    expect(shownView('chords', com(false, false))).toBe('chords')
    expect(shownView('lyrics', com(true, true))).toBe('lyrics')
  })

  it('com o toque na aba nesta música, vale a aba; as outras visões nunca trocam sozinhas', () => {
    expect(shownView('lyrics', com(false, true, true))).toBe('lyrics')
    for (const v of ['section', 'setlist', 'notes'] as const) expect(shownView(v, com(false, true))).toBe(v)
  })
})
