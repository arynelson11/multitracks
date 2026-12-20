import { describe, expect, it } from 'vitest'
import { FAMILY_COLOR, channelFamily } from '../channelNames'
import { SEPARATOR_CLICK_NAME, VOICE_GUIDE_NAME } from '../generatedChannels'
import { loadOrder, orderTracks, sectionColor, separatedName, trackColor, trackKind, trackLabel } from './tracks'

// Como uma separação antiga gravou (até a v1.4.33).
const OLD = [
  { id: 'vocals', name: 'Vocais' }, { id: 'drums', name: 'Bateria' }, { id: 'bass', name: 'Baixo' }, { id: 'guitar', name: 'Guitarra' },
  { id: 'piano', name: 'Piano/TeCL' }, { id: 'other', name: 'Outros/Fx' }, { id: 'voiceguide', name: VOICE_GUIDE_NAME }, { id: 'metronome', name: SEPARATOR_CLICK_NAME },
]

describe('as faixas na tela da Separação', () => {
  it('separação antiga aparece com os nomes novos, na ordem do palco', () => {
    expect(orderTracks(OLD).map(trackLabel)).toEqual(['Click', 'Voz guia', 'Bateria', 'Baixo', 'Guitarra', 'Piano', 'Voz', 'Outros'])
    expect(trackLabel({ id: 'no_vocals', name: 'Instrumental' })).toBe('Instrumental')
  })

  it('faixa que este app não conhece usa o nome gravado, e sem nome, o id', () => {
    expect(trackLabel({ id: 'strings', name: 'Cordas' })).toBe('Cordas')
    expect(trackLabel({ id: 'strings', name: '' })).toBe('Strings')
    expect(separatedName('vocals')).toBe('Voz')
  })

  it('o nome novo de cada faixa continua sendo reconhecido pelo palco', () => {
    const familia = (id: string) => channelFamily({ id: 'x', name: separatedName(id) })
    expect(['vocals', 'drums', 'bass', 'guitar', 'piano'].map(familia)).toEqual(['vocal', 'bateria', 'baixo', 'guitarra', 'piano'])
  })

  it('a cor é a da família; Outros e Instrumental ficam no rosa, nunca no cinza de faixa calada', () => {
    expect(trackColor(OLD[1])).toBe(FAMILY_COLOR.bateria)
    expect(trackColor(OLD[7])).toBe(FAMILY_COLOR.click)
    expect(trackColor(OLD[5])).toBe('#ec4899')
    expect(trackColor({ id: 'no_vocals', name: 'Instrumental' })).toBe('#ec4899')
  })

  it('o desenho de cada instrumento', () => {
    expect(orderTracks(OLD).map(trackKind)).toEqual(['click', 'guia', 'bateria', 'baixo', 'guitarra', 'piano', 'voz', 'outros'])
  })

  it('carrega a bateria primeiro e o click e a voz guia no fim', () => {
    expect(loadOrder(OLD).map((t) => t.id)).toEqual(['drums', 'bass', 'guitar', 'piano', 'vocals', 'other', 'metronome', 'voiceguide'])
  })
})

describe('sectionColor', () => {
  it('a cor do tipo da seção, com número e nome composto', () => {
    expect(sectionColor('Verso 3')).toBe('#10b981')
    expect(sectionColor('Pré-Refrão 2')).toBe('#f59e0b')
    expect(sectionColor('Refrão')).toBe('#FF6B35')
    expect(sectionColor('Pós-Refrão')).toBe('#FF6B35')
    expect(sectionColor('Ponte 1')).toBe('#8b5cf6')
    expect(sectionColor('Breakdown')).toBe('#8b5cf6')
    expect(sectionColor('Final')).toBe('#ec4899')
    expect(sectionColor('Intro')).toBe('#3b82f6')
    expect(sectionColor('Interlúdio')).toBe('#3b82f6')
  })
})
