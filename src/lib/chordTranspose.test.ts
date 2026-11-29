// A cifra acompanha o TOM do app (v1.4.31): a transposição dos acordes do texto colado, com a letra,
// a tablatura e o resto intactos. Cifras e letras inventadas (nenhuma cifra real no repositório).
import { describe, expect, it } from 'vitest'
import { chordSheetKey, transposeChordSheet } from './chordTranspose'

const t = (text: string, semitones: number, preferFlats = false) => transposeChordSheet(text, semitones, preferFlats)

describe('transposeChordSheet: os acordes', () => {
  it('acordes simples sobem e descem', () => {
    expect(t('C  G  Am  F', 2)).toBe('D  A  Bm  G')
    expect(t('D  A  Bm  G', -2)).toBe('C  G  Am  F')
  })

  it('com baixo: transpõe a raiz e o baixo', () => {
    expect(t('C/E  G/B  Am/G', 2)).toBe('D/F# A/C# Bm/A')
    expect(t('A9/C#  E/G#', -1, true)).toBe('Ab9/C  Eb/G')
  })

  it('com qualidade: a qualidade fica como está', () => {
    expect(t('Cmaj7  G7M  Asus4  Dadd9  Bdim  C°  Eaug  F+', 2)).toBe('Dmaj7  A7M  Bsus4  Eadd9  C#dim D°  F#aug G+')
    expect(t('A7(9)  C4  G9  Em7(11)  B7/9  Bm7(b5)', 1, true)).toBe('Bb7(9) Db4 Ab9 Fm7(11)  C7/9  Cm7(b5)')
    expect(t('E7(4/9)  A(9)/C#', 2)).toBe('F#7(4/9) B(9)/D#')
  })

  it('bemol ou sustenido: quem decide é o preferFlats', () => {
    expect(t('C  F  G', 1, true)).toBe('Db Gb Ab')
    expect(t('C  F  G', 1, false)).toBe('C# F# G#')
    // O acorde colado com bemol também é lido certo.
    expect(t('Bb  Eb  F', 2, false)).toBe('C   F   G')
    expect(t('Bb  Eb  F', 1, false)).toBe('B   E   F#')
  })

  it('0 semitons devolve o texto igual, e ±12 volta ao mesmo', () => {
    const cifra = 'Tom: Bb\n\n[Intro] Bb  F/A  Gm7  Eb\n\nBb          F/A\nUma frase inventada aqui\r\n'
    expect(t(cifra, 0)).toBe(cifra)
    expect(t(cifra, 12)).toBe(cifra)
    expect(t(cifra, -12, true)).toBe(cifra)
    expect(t(t(cifra, 5, false), -5, true)).toBe(cifra)
  })
})

describe('transposeChordSheet: o que é linha de acordes', () => {
  it('rótulo entre colchetes seguido de acordes (o jeito do Cifra Club)', () => {
    expect(t('[Intro] E  B  C#m  A', 1, true)).toBe('[Intro] F  C  Dm   Bb')
    expect(t('[Primeira Parte] E  B', 2)).toBe('[Primeira Parte] F# C#')
    // Só o rótulo: nada muda.
    expect(t('[Refrão]', 2)).toBe('[Refrão]')
  })

  it('aceita |, (, ), x2, / e - soltos no meio dos acordes', () => {
    expect(t('| E  B | C#m  A | x2', 2)).toBe('| F# C# | D#m B | x2')
    expect(t('( E  B )  (2x)', 2)).toBe('( F# C# ) (2x)')
    expect(t('(E  B)', 2)).toBe('(F# C#)')
    expect(t('E - B / C#m', 2)).toBe('F# - C# / D#m')
  })

  it('a linha de letra nunca muda, nem com palavra parecida com acorde', () => {
    expect(t('A casa está cheia hoje', 2)).toBe('A casa está cheia hoje')
    expect(t('E agora vamos cantar', 2)).toBe('E agora vamos cantar')
    expect(t('Em cada canto uma voz', 2)).toBe('Em cada canto uma voz')
    expect(t('A  E  agora', 2)).toBe('A  E  agora')
  })

  it('a tablatura fica igual', () => {
    const tab = ['E|---0---2---|', 'B|--3-----3--|', 'G#|-----------|', 'e|-----', 'A|  0  2  |'].join('\n')
    expect(t(tab, 3)).toBe(tab)
  })

  it('"Parte 1 de 4" e afins ficam iguais', () => {
    expect(t('Parte 1 de 4', 2)).toBe('Parte 1 de 4')
    expect(t('Parte 2 de 4\nC  G', 2)).toBe('Parte 2 de 4\nD  A')
  })

  it('cifra inteira: só as linhas de acordes e o Tom mudam', () => {
    const cifra = [
      'Tom: E',
      '',
      '[Intro] E  B  C#m  A',
      '',
      '[Primeira Parte]',
      '',
      'E              B',
      'Uma frase inventada pra teste',
      'C#m           A',
      'E outra frase que segue o verso',
      '',
      'Parte 1 de 2',
      'E|---0---|',
    ].join('\n')
    expect(t(cifra, 1, true)).toBe([
      'Tom: F',
      '',
      '[Intro] F  C  Dm   Bb',
      '',
      '[Primeira Parte]',
      '',
      'F              C',
      'Uma frase inventada pra teste',
      'Dm            Bb',
      'E outra frase que segue o verso',
      '',
      'Parte 1 de 2',
      'E|---0---|',
    ].join('\n'))
  })
})

describe('transposeChordSheet: o alinhamento', () => {
  it('cada acorde fica na coluna em que estava', () => {
    expect(t('A    E    F#m', 1, true)).toBe('Bb   F    Gm')
    // O acorde que encolhe não puxa o próximo.
    expect(t('C#m  F#   B', -1)).toBe('Cm   F    A#')
    // Espaço no começo e no fim continuam.
    expect(t('   G     D   ', 2)).toBe('   A     E   ')
  })

  it('nunca cola dois acordes: no mínimo 1 espaço, e o resto volta pra coluna quando dá', () => {
    expect(t('A B C', 1, true)).toBe('Bb C Db')
    expect(t('A B     C', 1, true)).toBe('Bb C    Db')
    expect(t('E/G# A', 1, true)).toBe('F/A  Bb')
    expect(t('C/E G', 1, true)).toBe('Db/F Ab')
  })
})

describe('A linha "Tom:"', () => {
  it('chordSheetKey lê o tom da linha "Tom: X"', () => {
    expect(chordSheetKey('Tom: E\n\nE  B\nUma frase')).toBe('E')
    expect(chordSheetKey('Uma linha qualquer\ntom: C#m\nC#m  A')).toBe('C#m')
    expect(chordSheetKey('Tom: Bb (forma dos acordes no tom de G)')).toBe('Bb')
    expect(chordSheetKey('  TOM:Ebm')).toBe('Ebm')
  })

  it('sem a linha (ou com um tom que não dá pra ler), nulo', () => {
    expect(chordSheetKey('E  B\nUma frase')).toBeNull()
    expect(chordSheetKey('')).toBeNull()
    expect(chordSheetKey('Tom: alto e bom som')).toBeNull()
    expect(chordSheetKey('Tom: Amaj7')).toBeNull()
  })

  it('na transposição, a linha mostra o tom novo', () => {
    expect(t('Tom: E\nE  B', 2)).toBe('Tom: F#\nF# C#')
    expect(t('Tom: C#m\nC#m  A', 2, true)).toBe('Tom: Ebm\nEbm  B')
    expect(t('Tom: Bb (forma dos acordes no tom de G)', 2)).toBe('Tom: C (forma dos acordes no tom de G)')
  })
})
