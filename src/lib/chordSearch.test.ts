// "Procurar a cifra" (v1.4.31): a busca do Google só no Cifra Club, pelo título e pelo artista.
// Nomes inventados.
import { describe, expect, it } from 'vitest'
import { chordSearchUrl } from './chordSearch'

const BASE = 'https://www.google.com/search?q='

describe('chordSearchUrl', () => {
  it('título e artista, mais "cifra site:cifraclub.com.br"', () => {
    expect(chordSearchUrl({ name: 'Canção de Teste', artist: 'Grupo Inventado' }))
      .toBe(BASE + encodeURIComponent('Canção de Teste Grupo Inventado cifra site:cifraclub.com.br'))
  })

  it('sem artista, só o título', () => {
    expect(chordSearchUrl({ name: 'Canção de Teste' })).toBe(BASE + encodeURIComponent('Canção de Teste cifra site:cifraclub.com.br'))
    expect(chordSearchUrl({ name: 'Canção de Teste', artist: '   ' })).toBe(BASE + encodeURIComponent('Canção de Teste cifra site:cifraclub.com.br'))
  })

  it('o nome "Artista - Título" da Biblioteca vira título e artista', () => {
    expect(chordSearchUrl({ name: 'Grupo Inventado - Canção de Teste' }))
      .toBe(BASE + encodeURIComponent('Canção de Teste Grupo Inventado cifra site:cifraclub.com.br'))
    expect(chordSearchUrl({ name: 'Grupo Inventado - Canção de Teste', artist: 'Grupo Inventado' }))
      .toBe(BASE + encodeURIComponent('Canção de Teste Grupo Inventado cifra site:cifraclub.com.br'))
  })

  it('caracteres especiais vão codificados', () => {
    const url = chordSearchUrl({ name: 'Ele & Eu #1?', artist: 'Banda/Teste' })
    expect(url).toBe(BASE + encodeURIComponent('Ele & Eu #1? Banda/Teste cifra site:cifraclub.com.br'))
    expect(url).not.toContain('&')
    expect(url).not.toContain('#')
  })
})
