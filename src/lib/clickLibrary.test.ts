// @vitest-environment jsdom
// v1.4.32: o Saw não tem o arquivo do 1/16, e com Saw + 1/16 guardado no aparelho o click manual e o
// click IA falhavam. A tabela das combinações com arquivo é conferida contra a pasta de verdade.
import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CLICK_AVAILABLE, CLICK_SUBDIVISIONS, CLICK_TYPES, DEFAULT_CLICK, changeClickSelection, getClickSampleUrl,
  isClickAvailable, loadClickSelection, nearestAvailableClick, saveClickSelection, unavailableClickTitle,
} from './clickLibrary'

// No jsdom o import.meta.url não é file://: a pasta sai da raiz do repo, onde o vitest roda.
const CLICK_DIR = resolve(process.cwd(), 'public', 'Click Tracks')
const TRAVESSAO = String.fromCharCode(0x2014)
const KEY = 'clickLibrarySelection'

/** Nome do arquivo que o getClickSampleUrl pede (sem a pasta). */
function fileOf(type: string, subdivision: string): string {
  const url = getClickSampleUrl(type as never, subdivision as never)
  return decodeURIComponent(url.slice(url.lastIndexOf('/') + 1))
}

beforeEach(() => { localStorage.clear() })
afterEach(() => { vi.restoreAllMocks() })

describe('combinações com arquivo', () => {
  const files = new Set(readdirSync(CLICK_DIR))

  it('toda combinação marcada como disponível tem o arquivo em public/Click Tracks', () => {
    for (const { id: type } of CLICK_TYPES) {
      for (const sub of CLICK_AVAILABLE[type]) {
        expect(files.has(fileOf(type, sub)), fileOf(type, sub)).toBe(true)
      }
    }
  })

  it('toda combinação oferecida com arquivo está marcada como disponível (a tabela acompanha a pasta)', () => {
    for (const { id: type } of CLICK_TYPES) {
      for (const { id: sub } of CLICK_SUBDIVISIONS) {
        expect(isClickAvailable(type, sub), fileOf(type, sub)).toBe(files.has(fileOf(type, sub)))
      }
    }
  })

  it('o Saw 1/16 é a única combinação sem arquivo', () => {
    const missing = CLICK_TYPES.flatMap(({ id: type }) =>
      CLICK_SUBDIVISIONS.filter(({ id: sub }) => !isClickAvailable(type, sub)).map(({ id: sub }) => `${type}-${sub}`))
    expect(missing).toEqual(['Saw-sixteenth'])
  })
})

describe('nearestAvailableClick', () => {
  it('a combinação com arquivo fica como está', () => {
    expect(nearestAvailableClick('Saw', 'eighth')).toEqual({ type: 'Saw', subdivision: 'eighth' })
    expect(nearestAvailableClick('Woodblock', 'sixteenth')).toEqual({ type: 'Woodblock', subdivision: 'sixteenth' })
  })

  it('sem arquivo: o mesmo som com a subdivisão mais próxima', () => {
    expect(nearestAvailableClick('Saw', 'sixteenth')).toEqual({ type: 'Saw', subdivision: 'eighth' })
  })

  it('subdivisão desconhecida fica com a do padrão no mesmo som; som desconhecido volta pro padrão', () => {
    expect(nearestAvailableClick('Saw', 'trinta-e-dois')).toEqual({ type: 'Saw', subdivision: DEFAULT_CLICK.subdivision })
    expect(nearestAvailableClick('Cowbell', undefined)).toEqual({ type: 'Cowbell', subdivision: DEFAULT_CLICK.subdivision })
    expect(nearestAvailableClick('Digital', 'sixteenth')).toEqual(DEFAULT_CLICK)
    expect(nearestAvailableClick(42, 'quarter')).toEqual(DEFAULT_CLICK)
  })
})

describe('changeClickSelection', () => {
  it('trocar pro Saw com o 1/16 marcado leva a subdivisão pro 1/8', () => {
    expect(changeClickSelection({ type: 'Classic', subdivision: 'sixteenth' }, { type: 'Saw' })).toEqual({ type: 'Saw', subdivision: 'eighth' })
  })

  it('trocar pra um som que tem a subdivisão mantém a subdivisão', () => {
    expect(changeClickSelection({ type: 'Saw', subdivision: 'eighth' }, { type: 'Gentle' })).toEqual({ type: 'Gentle', subdivision: 'eighth' })
    expect(changeClickSelection({ type: 'Saw', subdivision: 'eighth' }, { subdivision: 'accents' })).toEqual({ type: 'Saw', subdivision: 'accents' })
  })

  it('pedir o 1/16 no Saw não passa', () => {
    expect(changeClickSelection({ type: 'Saw', subdivision: 'quarter' }, { subdivision: 'sixteenth' })).toEqual({ type: 'Saw', subdivision: 'eighth' })
  })
})

describe('loadClickSelection', () => {
  it('sem nada guardado, o padrão', () => {
    expect(loadClickSelection()).toEqual(DEFAULT_CLICK)
  })

  it('a escolha válida guardada volta igual', () => {
    saveClickSelection({ type: 'Percussive', subdivision: 'accents' })
    expect(loadClickSelection()).toEqual({ type: 'Percussive', subdivision: 'accents' })
  })

  it('Saw 1/16 guardado (antes da v1.4.32) vira Saw 1/8, que tem arquivo', () => {
    localStorage.setItem(KEY, JSON.stringify({ type: 'Saw', subdivision: 'sixteenth' }))
    const sel = loadClickSelection()
    expect(sel).toEqual({ type: 'Saw', subdivision: 'eighth' })
    expect(isClickAvailable(sel.type, sel.subdivision)).toBe(true)
  })

  it('JSON estragado, lixo e campos desconhecidos viram uma combinação com arquivo', () => {
    const casos: Array<[string, unknown]> = [
      ['{nao e json', DEFAULT_CLICK],
      ['null', DEFAULT_CLICK],
      ['"Saw"', DEFAULT_CLICK],
      ['[1,2]', DEFAULT_CLICK],
      [JSON.stringify({ type: 'wood', subdivision: 1 }), DEFAULT_CLICK],
      [JSON.stringify({ type: 'Digital', subdivision: 'accents' }), DEFAULT_CLICK],
      [JSON.stringify({ type: 'Blip', subdivision: 'meia' }), { type: 'Blip', subdivision: 'quarter' }],
    ]
    for (const [raw, esperado] of casos) {
      localStorage.setItem(KEY, raw)
      expect(loadClickSelection(), raw).toEqual(esperado)
    }
  })

  it('sem armazenamento (localStorage lança), o padrão', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado') })
    expect(loadClickSelection()).toEqual(DEFAULT_CLICK)
  })

  it('devolve uma cópia: mexer no resultado não muda o padrão', () => {
    const sel = loadClickSelection()
    sel.type = 'Saw'
    expect(DEFAULT_CLICK.type).toBe('Classic')
  })
})

describe('unavailableClickTitle', () => {
  it('frase curta, em português e sem travessão', () => {
    const t = unavailableClickTitle('Saw', 'sixteenth')
    expect(t).toBe('O som Saw não tem 1/16.')
    expect(t).not.toContain(TRAVESSAO)
  })
})
