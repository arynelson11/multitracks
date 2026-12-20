// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SEP_PREFS, dropSepPrefs, readSepPrefs, sepPrefsKey, writeSepPrefs } from './sepPrefs'

beforeEach(() => localStorage.clear())

describe('o que fica no aparelho por separação', () => {
  it('guarda e devolve por separação, sem misturar uma com a outra', () => {
    writeSepPrefs('a', { meter: '6/8', shift: -2 })
    writeSepPrefs('a', { offsetMs: 30 })
    writeSepPrefs('b', { bpmChosen: true })
    expect(readSepPrefs('a')).toEqual({ ...DEFAULT_SEP_PREFS, meter: '6/8', shift: -2, offsetMs: 30 })
    expect(readSepPrefs('b')).toEqual({ ...DEFAULT_SEP_PREFS, bpmChosen: true })
    expect(readSepPrefs('c')).toEqual(DEFAULT_SEP_PREFS)
    dropSepPrefs('a')
    expect(readSepPrefs('a')).toEqual(DEFAULT_SEP_PREFS)
  })

  it('registro estragado cai no padrão campo por campo', () => {
    localStorage.setItem(sepPrefsKey('a'), '{nao')
    expect(readSepPrefs('a')).toEqual(DEFAULT_SEP_PREFS)
    localStorage.setItem(sepPrefsKey('a'), JSON.stringify({ meter: '9/8', shift: 1.5, offsetMs: 9999, taken: { click: 7, guide: 'voz_guia_1.wav' } }))
    expect(readSepPrefs('a')).toEqual({ ...DEFAULT_SEP_PREFS, taken: { click: null, guide: 'voz_guia_1.wav' } })
  })

  it('sem id ou sem armazenamento, nada quebra', () => {
    writeSepPrefs(null, { shift: 1 })
    expect(readSepPrefs(null)).toEqual(DEFAULT_SEP_PREFS)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('cheio', 'QuotaExceededError') })
    expect(() => writeSepPrefs('a', { shift: 1 })).not.toThrow()
  })
})
