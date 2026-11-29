// A cifra acompanha o TOM do app (v1.4.31): a transposição dos acordes do texto colado, com a letra,
// a tablatura e o resto intactos. Cifras e letras inventadas (nenhuma cifra real no repositório).
import { describe, expect, it } from 'vitest'
import { CHORD_SHEET_KEYS, chordKeyName, chordSheetForStage, chordSheetKey, prefersFlats, setChordSheetKey, stageSheetKey, transposeChordSheet } from './chordTranspose'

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

  // Revisão da cifra, M3: um sinal desconhecido deixava a linha toda no tom antigo.
  it('aceita N.C., ||:, :||, * soltos ou colados no acorde', () => {
    expect(t('[Intro] E  B  N.C.  A', 2)).toBe('[Intro] F# C# N.C.  B')
    expect(t(':|| E  B', 2)).toBe(':|| F# C#')
    expect(t('||: E  B :||', 2)).toBe('||: F# C# :||')
    expect(t('E  B*', 2)).toBe('F# C#*')
    expect(t('E  B  *', 2)).toBe('F# C# *')
    // Só sinais, sem acorde: não é linha de acordes.
    expect(t('N.C.  ||:  *', 2)).toBe('N.C.  ||:  *')
  })

  it('um rótulo "Palavra:" no começo da linha vale como o de colchetes', () => {
    expect(t('Intro: E  B  C#m  A', 2)).toBe('Intro: F# C# D#m  B')
    expect(t('Primeira Parte: E  B', 2)).toBe('Primeira Parte: F# C#')
    // Com letra depois do rótulo, é letra.
    expect(t('Refrão: E agora vamos', 2)).toBe('Refrão: E agora vamos')
    // A afinação do violão não é acorde.
    expect(t('Afinação: E A D G B E', 2)).toBe('Afinação: E A D G B E')
    expect(t('Capotraste: 2', 2)).toBe('Capotraste: 2')
  })

  // Revisão da cifra, M9c: o tab vira espaço (parada de 8, a mesma do pre) antes de transpor.
  it('tab na linha de acordes vira espaço com parada de 8, sem quebrar o alinhamento', () => {
    expect(t('E\tB\tC#m', 2)).toBe('F#      C#      D#m')
    expect(t('[Intro]\tE  B', 2)).toBe('[Intro] F# C#')
    // A linha de letra com tab fica igual.
    expect(t('Uma\tfrase inventada', 2)).toBe('Uma\tfrase inventada')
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
    // Revisão da cifra, M5: com capotraste, a forma dos acordes muda junto.
    expect(t('Tom: Bb (forma dos acordes no tom de G)', 2)).toBe('Tom: C (forma dos acordes no tom de A)')
    expect(t('Tom: E (forma dos acordes no tom de C#m)', 1, true)).toBe('Tom: F (forma dos acordes no tom de Dm)')
  })

  // Revisão da cifra, M4: o sustenido e o bemol de verdade (♯ e ♭) e "E menor".
  it('lê ♯ e ♭ como # e b, e "E menor" como Em', () => {
    expect(chordSheetKey('Tom: C\u266f')).toBe('C#')
    expect(chordSheetKey('Tom: B\u266dm')).toBe('Bbm')
    expect(chordSheetKey('Tom: E menor')).toBe('Em')
    expect(chordSheetKey('Tom: E Menor\nEm  C')).toBe('Em')
    expect(chordSheetKey('Tom: E maior')).toBe('E')
    expect(t('C\u266f  F\u266fm  B\u266d', 2)).toBe('D#  G#m  C')
    expect(t('Tom: E menor\nEm  C', 2)).toBe('Tom: F# menor\nF#m D')
    expect(t('Tom: C\u266f\nC\u266f  G\u266f', 2)).toBe('Tom: D#\nD#  A#')
    // A linha que não é de acordes fica com o ♯ dela.
    expect(t('Uma frase com \u266f no meio', 2)).toBe('Uma frase com \u266f no meio')
  })

  it('a cifra em "E menor" numa música em E está no tom; com ♯ também', () => {
    expect(chordSheetForStage('Tom: E menor\nEm  C', 'E', 0)).toBe('Tom: E menor\nEm  C')
    expect(chordSheetForStage('Tom: C\u266f\nC\u266f  G\u266f', 'C#', 0)).toBe('Tom: C\u266f\nC\u266f  G\u266f')
  })
})

// O tom em que a cifra está (a linha "Tom:" ou, sem ela, o tom original da música) e o tom que o palco
// toca (o original mais o TOM do app): o celular da banda e o teleprompter mostram a cifra nele.
describe('chordSheetForStage: a cifra no tom que o palco toca', () => {
  const CIFRA = 'Tom: E\n\n[Intro] E  B  C#m  A\n\nE              B\nUma frase inventada'

  it('TOM em ORIG e a cifra no tom original: o texto de hoje', () => {
    expect(chordSheetForStage(CIFRA, 'E', 0)).toBe(CIFRA)
    expect(chordSheetForStage('E  B\nUma frase', 'E', 0)).toBe('E  B\nUma frase')
  })

  it('com o TOM mexido, a cifra sai no tom do palco e a linha "Tom:" mostra esse tom', () => {
    // E + 3 = G: sustenido.
    expect(chordSheetForStage(CIFRA, 'E', 3)).toBe('Tom: G\n\n[Intro] G  D  Em   C\n\nG              D\nUma frase inventada')
    // E + 1 = F: bemol.
    expect(chordSheetForStage(CIFRA, 'E', 1)).toBe('Tom: F\n\n[Intro] F  C  Dm   Bb\n\nF              C\nUma frase inventada')
    // E + 2 = F#: sustenido, como o palco escreve o tom (Ruling cifra-sustenido).
    expect(chordSheetForStage(CIFRA, 'E', 2)).toBe('Tom: F#\n\n[Intro] F# C# D#m  B\n\nF#             C#\nUma frase inventada')
    // C + 1 = C#: sustenido também.
    expect(chordSheetForStage('Tom: C\nC  F  G  Am', 'C', 1)).toBe('Tom: C#\nC# F# G# A#m')
  })

  it('sem a linha "Tom:", a cifra está no tom original da música', () => {
    expect(chordSheetForStage('E  B\nUma frase', 'E', -2)).toBe('D  A\nUma frase')
  })

  it('a cifra colada em outro tom vai pro tom do palco', () => {
    // A cifra em G, a música em E: o palco toca E.
    expect(chordSheetForStage('Tom: G\nG  D  Em  C', 'E', 0)).toBe('Tom: E\nE  B  C#m A')
    // E com o TOM em +1: F.
    expect(chordSheetForStage('Tom: G\nG  D  Em  C', 'E', 1)).toBe('Tom: F\nF  C  Dm  Bb')
  })

  // O tom que o app detecta é só a tônica ("C#", sem dizer se é menor: detectKey em AudioAnalyzer.ts),
  // e o TOM do palco também (KEY_NAMES). Então vale a tônica: a cifra em C#m numa música em C# está no tom.
  it('vale a tônica: a cifra em C#m numa música em C# (o tom detectado não diz se é menor)', () => {
    expect(chordSheetForStage('Tom: C#m\nC#m  A  E', 'C#', 0)).toBe('Tom: C#m\nC#m  A  E')
    expect(chordSheetForStage('Tom: C#m\nC#m  A  E', 'C#m', 0)).toBe('Tom: C#m\nC#m  A  E')
    // C# + 1 = D, e a cifra continua menor: Dm, com bemol.
    expect(chordSheetForStage('Tom: C#m\nC#m  A  E', 'C#', 1)).toBe('Tom: Dm\nDm   Bb F')
  })

  it('a música marcada no maior relativo (Am e C) também segue a tônica: o palco toca C', () => {
    expect(chordSheetForStage('Tom: Am\nAm  F  C', 'C', 0)).toBe('Tom: Cm\nCm  Ab Eb')
  })

  it('sem a linha "Tom:", o modo vem do tom original escrito (Dm usa bemol)', () => {
    expect(chordSheetForStage('Dm  Bb  C', 'Dm', 2)).toBe('Em  C   D')
    expect(chordSheetForStage('Dm  Bb  C', 'Dm', 5)).toBe('Gm  Eb  F')
  })

  it('o tom original escrito de outro jeito (bemol, solfejo) também vale', () => {
    expect(chordSheetForStage('Tom: Bb\nBb  F', 'A#', 0)).toBe('Tom: Bb\nBb  F')
    expect(chordSheetForStage('E  B', 'Mi', 3)).toBe('G  D')
  })

  it('sem o tom original, segue só o TOM do app (a cifra no tom original)', () => {
    expect(chordSheetForStage('E  B', null, 0)).toBe('E  B')
    expect(chordSheetForStage('E  B', null, 2)).toBe('F# C#')
    expect(chordSheetForStage('Tom: Bb\nBb  F', null, 2)).toBe('Tom: C\nC   G')
  })

  it('texto vazio ou sem acordes fica como está', () => {
    expect(chordSheetForStage('', 'E', 2)).toBe('')
    expect(chordSheetForStage('Só uma frase', 'E', 2)).toBe('Só uma frase')
  })
})

describe('Os nomes dos tons da cifra', () => {
  // Ruling cifra-sustenido: no maior, F# e C# com sustenido, como o palco escreve os tons (KEY_NAMES) e
  // como é o costume no louvor; F, Bb, Eb e Ab com bemol. Os menores como o roteiro pediu.
  it('bemol nos tons F, Bb, Eb e Ab e nos menores Dm, Gm, Cm, Fm, Bbm e Ebm; o resto (F# e C# também), sustenido', () => {
    const flatMajors = [5, 10, 3, 8]
    const flatMinors = [2, 7, 0, 5, 10, 3]
    for (let s = 0; s < 12; s++) {
      expect(prefersFlats(s, false)).toBe(flatMajors.includes(s))
      expect(prefersFlats(s, true)).toBe(flatMinors.includes(s))
    }
    expect(chordKeyName(1, false)).toBe('C#')
    expect(chordKeyName(6, false)).toBe('F#')
    expect(chordKeyName(4, false)).toBe('E')
    expect(chordKeyName(1, true)).toBe('C#m')
    expect(chordKeyName(3, true)).toBe('Ebm')
    expect(chordKeyName(10, true)).toBe('Bbm')
  })

  it('a lista do editor: os 12 maiores e os 12 menores', () => {
    expect(CHORD_SHEET_KEYS).toEqual([
      'C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B',
      'Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm',
    ])
  })
})

describe('setChordSheetKey: o editor escreve a linha "Tom:" no topo', () => {
  it('sem a linha, entra no topo', () => {
    expect(setChordSheetKey('E  B\nUma frase', 'E')).toBe('Tom: E\nE  B\nUma frase')
  })

  it('com a linha, troca só o tom dela', () => {
    expect(setChordSheetKey('Tom: E\n\nE  B', 'G')).toBe('Tom: G\n\nE  B')
    expect(setChordSheetKey('Uma linha\ntom: C#m (forma dos acordes no tom de Am)\nC#m', 'Dm')).toBe('Uma linha\ntom: Dm (forma dos acordes no tom de Am)\nC#m')
  })

  it('troca também o "Tom: E menor" e o "Tom: C♯"', () => {
    expect(setChordSheetKey('Tom: E menor\nEm  C', 'G')).toBe('Tom: G\nEm  C')
    expect(setChordSheetKey('Tom: C\u266f\nX', 'D')).toBe('Tom: D\nX')
  })

  it('o tom que já está lá não muda nada', () => {
    expect(setChordSheetKey('Tom: E\nE  B', 'E')).toBe('Tom: E\nE  B')
  })
})

// "O palco toca em X" ao lado do "A cifra está em" (observação da revisão da cifra): o tom que a linha
// "Tom:" vai mostrar no palco, com o modo da cifra.
describe('stageSheetKey: o tom em que o palco mostra a cifra', () => {
  it('o tom original mais o TOM, com o modo e o nome da cifra', () => {
    expect(stageSheetKey('E  B', 'E', 0)).toBe('E')
    expect(stageSheetKey('E  B', 'E', 2)).toBe('F#')
    expect(stageSheetKey('E  B', 'E', 1)).toBe('F')
    expect(stageSheetKey('Tom: C#m\nC#m  A', 'C#', 1)).toBe('Dm')
    expect(stageSheetKey('Tom: G\nG  D', 'E', 0)).toBe('E')
    // Sem cifra ainda: o tom do palco pelo tom original.
    expect(stageSheetKey('', 'A#', 0)).toBe('Bb')
  })

  it('sem tom original nem linha "Tom:", nulo; com a linha e sem o original, segue só o TOM', () => {
    expect(stageSheetKey('E  B', null, 2)).toBeNull()
    expect(stageSheetKey('Tom: Bb\nBb  F', null, 2)).toBe('C')
  })
})
