// A letra no tempo do playback (desenho, seção "A letra no tempo do playback", 2026-11-29): a LRC da
// música casada com os slides do Holyrics. Textos sintéticos, nunca a letra de um louvor de verdade.
import { describe, expect, it } from 'vitest'
import type { HolyricsSlide } from './match'
import { lineAt, lrcNow, parseLrc, pickSlide, timePlanFor, timeModeOn } from './lyricsTime'

const TITULO = 'Música Teste'
const slidesOf = (texts: string[]): HolyricsSlide[] => texts.map((text, index) => ({ index, description: null, text }))
// Título, 2 versos, refrão, verso, refrão, ponte, refrão, vazio.
const SLIDES = slidesOf([
  'MÚSICA TESTE\nAutor Fictício',
  'linha a um\nlinha a dois',
  'linha b um\nlinha b dois',
  'refrão x um\nrefrão x dois',
  'linha c um\nlinha c dois',
  'refrão x um\nrefrão x dois',
  'ponte p um\nponte p dois',
  'refrão x um\nrefrão x dois',
  '',
])

describe('parseLrc', () => {
  it('lê os tempos, várias marcas na mesma linha e ignora o cabeçalho', () => {
    const lrc = '[ar:Artista]\n[ti:Música]\n[00:05.20] Linha A\n[00:10.5]Linha B\n[01:02.123][01:30.00] Repete\nsem marca'
    expect(parseLrc(lrc)).toEqual([
      { time: 5.2, text: 'Linha A' },
      { time: 10.5, text: 'Linha B' },
      { time: 62.123, text: 'Repete' },
      { time: 90, text: 'Repete' },
    ])
  })

  it('texto vazio ou nada dá lista vazia', () => {
    expect(parseLrc('')).toEqual([])
  })
})

describe('timePlanFor', () => {
  it('cada frase vai pros slides que contêm ela; o refrão repetido tem os três slides; o título fica de fora', () => {
    const lines = parseLrc('[00:05.00]Linha A um\n[00:07.00]linha a dois!\n[00:10.00]Linha B um\n[00:15.00]Refrão X um\n[00:20.00]Linha C um\n[00:25.00]Música Teste')
    const plan = timePlanFor(lines, SLIDES, TITULO)
    expect(plan.lines.map((l) => l.slides)).toEqual([[1], [1], [2], [3, 5, 7], [4], []])
    expect(plan).toMatchObject({ matched: 5, total: 6 })
  })

  it('frase com palavras quase iguais (boa sobreposição) também acha o slide', () => {
    const plan = timePlanFor(parseLrc('[00:05.00]ponte p um dois\n[00:06.00]linha que nao existe aqui'), SLIDES, TITULO)
    expect(plan.lines.map((l) => l.slides)).toEqual([[6], []])
  })

  it('a linha sem texto (o intervalo) não conta nas frases', () => {
    const plan = timePlanFor(parseLrc('[00:01.00]\n[00:05.00]linha a um\n[00:09.00]♪'), SLIDES, TITULO)
    expect(plan).toMatchObject({ matched: 1, total: 1 })
    expect(plan.lines).toHaveLength(1)
  })
})

describe('timeModeOn', () => {
  it('vale com pelo menos 60% das frases casadas', () => {
    expect(timeModeOn({ lines: [], matched: 3, total: 5 })).toBe(true)
    expect(timeModeOn({ lines: [], matched: 2, total: 5 })).toBe(false)
    expect(timeModeOn({ lines: [], matched: 0, total: 0 })).toBe(false)
  })
})

describe('pickSlide', () => {
  it('o primeiro igual a partir do último mandado; sem nenhum depois, o primeiro', () => {
    expect(pickSlide([3, 5, 7], null)).toBe(3)
    expect(pickSlide([3, 5, 7], 2)).toBe(3)
    expect(pickSlide([3, 5, 7], 3)).toBe(3)
    expect(pickSlide([3, 5, 7], 4)).toBe(5)
    expect(pickSlide([3, 5, 7], 8)).toBe(3)
    expect(pickSlide([], 2)).toBeNull()
  })
})

describe('lineAt', () => {
  it('a última frase com slide cujo tempo menos a antecedência já passou', () => {
    const plan = timePlanFor(parseLrc('[00:05.00]linha a um\n[00:08.00]nao existe nada\n[00:10.00]linha b um'), SLIDES, TITULO)
    expect(lineAt(plan, 3.9, 1)).toBe(-1)
    expect(lineAt(plan, 4, 1)).toBe(0)
    // A frase sem slide não muda nada: continua a de antes.
    expect(lineAt(plan, 8.5, 1)).toBe(0)
    expect(lineAt(plan, 9, 1)).toBe(2)
    expect(lineAt(plan, 9.5, 0)).toBe(0)
  })

  // Rodada 1 da v1.4.29: depois de um pulo ou LOOP, a frase de antes do começo da seção não conta.
  it('com o começo da seção, a frase de antes dele não conta; antes da 1ª frase da seção, -1', () => {
    const plan = timePlanFor(parseLrc('[00:05.00]linha a um\n[00:12.00]linha b um'), SLIDES, TITULO)
    expect(lineAt(plan, 10.5, 1, 10)).toBe(-1)
    expect(lineAt(plan, 11, 1, 10)).toBe(1)
    expect(lineAt(plan, 10.5, 1)).toBe(0)
  })
})

describe('lrcNow (o teleprompter)', () => {
  const lines = parseLrc('[00:05.00]um\n[00:08.00]dois\n[00:10.00]\n[00:12.00]tres')
  it('a frase de agora (a última com tempo até o momento) e a próxima com texto; no intervalo, nula', () => {
    expect(lrcNow(lines, 1)).toEqual({ current: null, next: 'um' })
    expect(lrcNow(lines, 5)).toEqual({ current: 'um', next: 'dois' })
    expect(lrcNow(lines, 10.5)).toEqual({ current: null, next: 'tres' })
    expect(lrcNow(lines, 30)).toEqual({ current: 'tres', next: null })
    expect(lrcNow([], 3)).toEqual({ current: null, next: null })
  })
})
