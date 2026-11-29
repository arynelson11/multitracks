// A regra dos nomes e dos slides do Holyrics (Task 2). Textos sintéticos ("linha a", "refrao x"),
// nunca a letra de um louvor de verdade (direito autoral).
import { describe, expect, it } from 'vitest'
import {
  descriptionNameFor, normalizeTitle, pickLyricsId, sectionKindOf, slideForSection, slidesForSections,
  type HolyricsSlide,
} from './match'

describe('normalizeTitle', () => {
  it('tira acento, caixa e pontuação', () => {
    expect(normalizeTitle('Ele é Deus!')).toBe(normalizeTitle('ele e deus'))
    expect(normalizeTitle('Ele é Deus!')).toBe('ele e deus')
  })

  it('junta os espaços e apara as pontas', () => {
    expect(normalizeTitle('  Ele   é \n Deus ')).toBe('ele e deus')
    expect(normalizeTitle('Pré-refrão')).toBe('pre refrao')
  })
})

describe('pickLyricsId', () => {
  const versoes = [
    { id: '10', title: 'Ele é Deus (Ao Vivo)' },
    { id: '20', title: 'Ele é Deus' },
    { id: '30', title: 'ELE E DEUS' },
  ]

  it('escolhe só o título igual depois de normalizar', () => {
    expect(pickLyricsId(versoes.slice(0, 2), 'Ele é Deus')).toBe('20')
  })

  // Revisão, achado 5: dois títulos iguais não abrem o primeiro às cegas.
  it('título igual empatado: ignora a arquivada e desempata pelo artista; continuando empatado, nulo', () => {
    expect(pickLyricsId(versoes, 'Ele é Deus')).toBeNull()
    const iguais = [
      { id: '1', title: 'Ele é Deus', artist: 'Banda A', archived: true },
      { id: '2', title: 'Ele é Deus', artist: 'Banda B', archived: false },
    ]
    expect(pickLyricsId(iguais, 'Ele é Deus')).toBe('2')
    expect(pickLyricsId([{ id: '1', title: 'Ele é Deus', archived: true }], 'Ele é Deus')).toBeNull()
    const doisArtistas = [{ id: '1', title: 'Ele é Deus', artist: 'Banda A' }, { id: '2', title: 'ELE É DEUS', artist: 'Banda B' }]
    expect(pickLyricsId(doisArtistas, 'Ele é Deus', 'banda b')).toBe('2')
    expect(pickLyricsId(doisArtistas, 'Ele é Deus', 'Banda C')).toBeNull()
    expect(pickLyricsId(doisArtistas, 'Ele é Deus', null)).toBeNull()
    expect(pickLyricsId([...doisArtistas, { id: '3', title: 'Ele é Deus', artist: 'Banda B' }], 'Ele é Deus', 'Banda B')).toBeNull()
  })

  it('o desempate vale com o artista do Holyrics contendo o da música, normalizado (re-revisão)', () => {
    const varios = [
      { id: '1', title: 'Ele é Deus', artist: 'Get Worship, One House, Fulano' },
      { id: '2', title: 'Ele é Deus', artist: 'Outra Banda' },
    ]
    expect(pickLyricsId(varios, 'Ele é Deus', 'Get Worship')).toBe('1')
    expect(pickLyricsId(varios, 'Ele é Deus', 'GET WORSHIP')).toBe('1')
    // Pedaço de palavra não conta.
    expect(pickLyricsId(varios, 'Ele é Deus', 'Worshi')).toBeNull()
    // Os dois contendo: continua empatado, nada abre.
    expect(pickLyricsId([...varios, { id: '3', title: 'Ele é Deus', artist: 'Get Worship' }], 'Ele é Deus', 'Get Worship')).toBeNull()
  })

  it('outra versão com nome parecido não serve: sem título igual dá nulo', () => {
    expect(pickLyricsId([{ id: '10', title: 'Ele é Deus (Ao Vivo)' }], 'Ele é Deus')).toBeNull()
    expect(pickLyricsId([], 'Ele é Deus')).toBeNull()
  })

  it('nome vazio nunca escolhe nada', () => {
    expect(pickLyricsId([{ id: '1', title: '' }], '  ')).toBeNull()
  })
})

describe('sectionKindOf', () => {
  it.each([
    ['Intro', 'intro'],
    ['Verso 2', 'verso'],
    ['Verse 1', 'verso'],
    ['Estrofe', 'verso'],
    ['Pré', 'pre'],
    ['Pré-refrão', 'pre'],
    ['Pre-Chorus 2', 'pre'],
    ['PreChorus', 'pre'],
    ['Refrão 3', 'refrao'],
    ['Chorus', 'refrao'],
    ['Coro', 'refrao'],
    ['Ponte', 'ponte'],
    ['Bridge', 'ponte'],
    ['Final', 'final'],
    ['Ending', 'final'],
    ['Outro', 'final'],
  ])('%s é %s', (name, kind) => {
    expect(sectionKindOf(name)).toBe(kind)
  })

  it('nome fora da tabela dá nulo', () => {
    expect(sectionKindOf('Solo')).toBeNull()
    expect(sectionKindOf('Ministração')).toBeNull()
    expect(sectionKindOf('')).toBeNull()
  })

  it('as aliases do Holyrics valem como sinônimo do nome', () => {
    expect(sectionKindOf('Louvor', ['Chorus'])).toBe('refrao')
    expect(sectionKindOf('Louvor', ['Qualquer'])).toBeNull()
  })
})

const described = (names: (string | null)[]): HolyricsSlide[] => names.map((description, index) => ({ index, description }))

describe('slideForSection (com descrição)', () => {
  const slides = described(['Verse', 'Verse', 'Chorus', 'Chorus', 'Verse', 'Chorus', 'Bridge'])

  it('o N-ésimo refrão vai pro começo do N-ésimo bloco de refrão', () => {
    expect(slideForSection(slides, 'refrao', 1)).toBe(2)
    expect(slideForSection(slides, 'refrao', 2)).toBe(5)
  })

  it('sem o N-ésimo bloco, vai pro primeiro; sem nenhum, nulo', () => {
    expect(slideForSection(slides, 'refrao', 3)).toBe(2)
    expect(slideForSection(slides, 'ponte', 1)).toBe(6)
    expect(slideForSection(slides, 'final', 1)).toBeNull()
  })

  it('a descrição que muda dentro do mesmo tipo começa outro bloco (Verse 1, Verse 2)', () => {
    const numerados = described(['Verse 1', 'Verse 2', 'Chorus', 'Verse 3', 'Chorus'])
    expect(slideForSection(numerados, 'verso', 1)).toBe(0)
    expect(slideForSection(numerados, 'verso', 2)).toBe(1)
    expect(slideForSection(numerados, 'verso', 3)).toBe(3)
  })

  it('descrição própria do Holyrics vale pelas aliases dela', () => {
    const proprios = described(['Parte A', 'Louvor', 'Parte A', 'Louvor'])
    const descriptions = [{ name: 'Louvor', aliases: ['Refrão'] }, { name: 'Parte A', aliases: ['Verso'] }]
    expect(slideForSection(proprios, 'refrao', 2, descriptions)).toBe(3)
    expect(slideForSection(proprios, 'verso', 1, descriptions)).toBe(0)
  })
})

describe('descriptionNameFor', () => {
  it('dá o nome da descrição do Holyrics equivalente ao tipo, pelo nome ou pelas aliases', () => {
    const descriptions = [{ name: 'Chorus', aliases: [] }, { name: 'Louvor', aliases: ['Ponte'] }]
    expect(descriptionNameFor('refrao', descriptions)).toBe('Chorus')
    expect(descriptionNameFor('ponte', descriptions)).toBe('Louvor')
    expect(descriptionNameFor('verso', descriptions)).toBeNull()
    expect(descriptionNameFor('verso', [])).toBeNull()
  })
})

// O caso real medido pelo coordenador no Holyrics 2.30 (letra importada do catálogo, sem
// descrição nenhuma), com textos sintéticos: título, 2 outros, 1 refrão, 3 outros, 1 refrão,
// 6 outros, 1 refrão, 1 vazio. 16 slides, índices de 0 a 15.
const TITULO = 'Música Teste'
const semDescricao = (texts: string[]): HolyricsSlide[] => texts.map((text, index) => ({ index, description: null, text }))
const REAL = semDescricao([
  'MÚSICA TESTE\nAutor Fictício, Outra Autora',
  'linha a1\nlinha a2', 'linha b1\nlinha b2',
  'refrão x\nrefrão y',
  'linha c1', 'linha c2', 'linha c3',
  'refrão x\nrefrão y',
  'linha d1', 'linha d2', 'linha d3', 'linha d4', 'linha d5', 'linha d6',
  'Refrão X!\nrefrão y',
  '',
])

describe('slidesForSections (sem descrição: blocos de texto repetido)', () => {
  it('alinha as seções com os blocos do caso real: 0, 1, 3, 4, 7, 8, 14 e nada no Final', () => {
    const secoes = ['Intro', 'Verso', 'Refrão', 'Verso 2', 'Refrão', 'Ponte', 'Refrão', 'Final']
    expect(slidesForSections(REAL, secoes, TITULO)).toEqual([0, 1, 3, 4, 7, 8, 14, null])
  })

  it('Verso que encontra um bloco de refrão pela frente não manda nada', () => {
    expect(slidesForSections(REAL, ['Verso', 'Verso 2', 'Refrão', 'Refrão', 'Refrão'], TITULO)).toEqual([1, null, 3, 7, 14])
  })

  it('Refrão pula o bloco de outros até o próximo bloco de refrão', () => {
    expect(slidesForSections(REAL, ['Refrão', 'Verso', 'Refrão', 'Refrão'], TITULO)).toEqual([3, 4, 7, 14])
  })

  it('seção fora da tabela não manda nada e não mexe na ordem', () => {
    expect(slidesForSections(REAL, ['Verso', 'Solo', 'Refrão'], TITULO)).toEqual([1, null, 3])
  })

  it('sem o slide do título, a Intro não manda nada', () => {
    const semTitulo = REAL.slice(1).map((s, index) => ({ ...s, index }))
    expect(slidesForSections(semTitulo, ['Intro', 'Verso', 'Refrão'], TITULO)).toEqual([null, 0, 2])
  })

  describe('na dúvida, não mexe: só abre a letra', () => {
    it('a letra não tem nenhum bloco de refrão', () => {
      const corrida = semDescricao(['MUSICA TESTE', 'linha a', 'linha b', 'linha c', ''])
      expect(slidesForSections(corrida, ['Intro', 'Verso', 'Refrão'], TITULO)).toEqual([null, null, null])
    })

    it('a música do Playback Studio não tem nenhum Refrão', () => {
      expect(slidesForSections(REAL, ['Intro', 'Verso', 'Ponte', 'Final'], TITULO)).toEqual([null, null, null, null])
    })

    it('tem mais Refrão no Playback Studio que bloco de refrão na letra', () => {
      const secoes = ['Intro', 'Verso', 'Refrão', 'Verso', 'Refrão', 'Ponte', 'Refrão', 'Refrão', 'Final']
      expect(slidesForSections(REAL, secoes, TITULO)).toEqual(secoes.map(() => null))
    })

    it('pré-refrão tão repetido quanto o refrão, logo antes dele na música: esse Refrão não manda nada', () => {
      // Pré "ponte p" e refrão "refrao x" aparecem as duas vezes juntos: o bloco repetido começa no Pré.
      const juntos = semDescricao(['MUSICA TESTE', 'linha a', 'ponte p', 'refrao x', 'linha b', 'ponte p', 'refrao x', ''])
      expect(slidesForSections(juntos, ['Verso', 'Pré', 'Refrão', 'Verso', 'Pré', 'Refrão'], TITULO)).toEqual([1, null, null, 4, null, null])
      // Sem o Pré marcado na música, o Refrão vai pro começo do bloco (o pré-refrão, cantado logo antes).
      expect(slidesForSections(juntos, ['Verso', 'Refrão', 'Verso', 'Refrão'], TITULO)).toEqual([1, 2, 4, 5])
    })

    it('slides vazios repetidos no meio nunca viram refrão', () => {
      const vazios = semDescricao(['MUSICA TESTE', 'linha a', '', 'linha b', '', 'linha c'])
      expect(slidesForSections(vazios, ['Verso', 'Refrão'], TITULO)).toEqual([null, null])
    })
  })

  // Revisão, achado 2: o pré-refrão repetido entrava no bloco do refrão e o Refrão ia pro slide do Pré.
  it('bloco repetido com contagens diferentes: o refrão começa no 1º slide com a contagem maior', () => {
    const comPre = semDescricao([
      'MUSICA TESTE', 'linha a', 'pre p', 'refrao x', 'linha b', 'pre p', 'refrao x', 'linha c', 'refrao x', '',
    ])
    expect(slidesForSections(comPre, ['Verso', 'Pré', 'Refrão', 'Verso', 'Pré', 'Refrão', 'Ponte', 'Refrão'], TITULO)).toEqual([1, null, 3, 4, null, 6, 7, 8])
  })

  // Re-revisão: o slide que mais se repete só vale com um Pré logo antes do Refrão na música. Sem Pré,
  // o Refrão vai pro 1º slide do bloco, mesmo com contagens diferentes.
  it('refrão em 2 slides com o fim repetido: os Refrões vão pro 1º slide do bloco', () => {
    const fimRepetido = semDescricao([
      'MUSICA TESTE', 'linha a', 'refrao a', 'refrao b', 'linha b', 'refrao a', 'refrao b', 'ponte p', 'refrao a', 'refrao b', 'refrao b',
    ])
    expect(slidesForSections(fimRepetido, ['Intro', 'Verso', 'Refrão', 'Verso', 'Refrão', 'Ponte', 'Refrão'], TITULO)).toEqual([0, 1, 2, 4, 5, 7, 8])
  })

  // Ruling holyrics-fix3: sem Pré antes e com contagens diferentes, o 1º slide do bloco só vale se o
  // texto dele aparece em todos os blocos de refrão; senão esse Refrão não manda nada.
  it('último refrão escrito só com a 2ª metade: os dois primeiros não mandam nada e o último segue certo', () => {
    const soMetade = semDescricao([
      'MUSICA TESTE', 'linha a', 'refrao a', 'refrao b', 'linha b', 'refrao a', 'refrao b', 'ponte p', 'refrao b',
    ])
    expect(slidesForSections(soMetade, ['Intro', 'Verso', 'Refrão', 'Verso', 'Refrão', 'Ponte', 'Refrão'], TITULO)).toEqual([0, 1, null, 4, null, 7, 8])
  })

  it('pré-refrão dentro do Verso (a música não marca o Pré): os dois primeiros Refrões não mandam nada e o último segue certo', () => {
    const preNoVerso = semDescricao([
      'MUSICA TESTE', 'linha a1', 'linha a2', 'pre p', 'refrao a', 'refrao b', 'linha b1', 'linha b2', 'pre p', 'refrao a', 'refrao b',
      'ponte p', 'refrao a', 'refrao b',
    ])
    const secoes = ['Intro', 'Verso', 'Refrão', 'Verso', 'Refrão', 'Ponte', 'Refrão', 'Final']
    expect(slidesForSections(preNoVerso, secoes, TITULO)).toEqual([0, 1, null, 6, null, 11, 12, null])
  })

  it('controle: refrão de um slide só, o caso medido no Holyrics, segue igual', () => {
    expect(slidesForSections(REAL, ['Intro', 'Verso', 'Refrão', 'Verso 2', 'Refrão', 'Ponte', 'Refrão', 'Final'], TITULO)).toEqual([0, 1, 3, 4, 7, 8, 14, null])
  })

  // Revisão, achado 3: o slide vazio no meio começava bloco e deixava a tela em branco no verso.
  it('slide vazio no meio separa blocos e nunca é o começo de um', () => {
    const vazioNoMeio = semDescricao(['MUSICA TESTE', 'linha a', '', 'linha b', 'refrao x', '', 'linha c', 'refrao x', ''])
    expect(slidesForSections(vazioNoMeio, ['Verso', 'Verso', 'Refrão', 'Verso', 'Refrão'], TITULO)).toEqual([1, 3, 4, 6, 7])
    const vazioDepoisDoTitulo = semDescricao(['MUSICA TESTE', '', 'linha a', 'refrao x', 'linha b', 'refrao x'])
    expect(slidesForSections(vazioDepoisDoTitulo, ['Intro', 'Verso', 'Refrão', 'Verso', 'Refrão'], TITULO)).toEqual([0, 2, 3, 4, 5])
  })

  it('com algum slide de descrição equivalente, vale o caminho por descrição', () => {
    const slides: HolyricsSlide[] = [
      { index: 0, description: null, text: 'MUSICA TESTE' },
      { index: 1, description: 'Verse 1', text: 'linha a' },
      { index: 2, description: 'Chorus', text: 'refrao x' },
      { index: 3, description: 'Verse 2', text: 'linha b' },
      { index: 4, description: 'Chorus', text: 'refrao x' },
    ]
    expect(slidesForSections(slides, ['Intro', 'Verso', 'Refrão', 'Verso', 'Refrão', 'Refrão'], TITULO)).toEqual([null, 1, 2, 3, 4, 2])
  })
})
