import { describe, expect, it } from 'vitest'
import { MAX_MARKERS, sanitizeMarkers } from '../_lib/cloudMarkers.js'

// As seções da Separação que vão na música salva na nuvem: só o que o palco usa, limpo.

describe('sanitizeMarkers', () => {
  it('guarda id, tempo, nome, cor e letra, em ordem de tempo', () => {
    expect(sanitizeMarkers([
      { id: 'b', time: 30.12345, label: 'Refrão', color: '#ef4444', extra: 'fora' },
      { id: 'a', time: 0, label: 'Intro', lyrics: 'Eu te louvo' },
    ])).toEqual([
      { id: 'a', time: 0, label: 'Intro', lyrics: 'Eu te louvo' },
      { id: 'b', time: 30.123, label: 'Refrão', color: '#ef4444' },
    ])
  })

  it('descarta o que não serve: sem nome, tempo inválido, cor que não é hex, item que não é objeto', () => {
    expect(sanitizeMarkers([
      null, 'x', { time: 1, label: '' }, { time: -1, label: 'A' }, { time: 'nada', label: 'B' }, { time: 99999, label: 'C' },
      { time: 5, label: 'Ponte', color: 'red; x' },
    ])).toEqual([{ id: 'm1', time: 5, label: 'Ponte' }])
  })

  it('corta textos longos e passa de no máximo 200 seções', () => {
    const many = Array.from({ length: MAX_MARKERS + 50 }, (_, n) => ({ id: `s${n}`, time: n, label: 'X'.repeat(100) }))
    const out = sanitizeMarkers(many)
    expect(out).toHaveLength(MAX_MARKERS)
    expect(out[0].label).toHaveLength(40)
  })

  it('o que não é lista vira vazio', () => {
    expect(sanitizeMarkers(undefined)).toEqual([])
    expect(sanitizeMarkers({ time: 1, label: 'A' })).toEqual([])
  })
})
