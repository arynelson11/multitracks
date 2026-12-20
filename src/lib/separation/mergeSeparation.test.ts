import { describe, expect, it } from 'vitest'
import type { SavedSeparation } from '../../hooks/useSeparationLibrary'
import { mergeSeparation, sameSeparation } from './mergeSeparation'

const mix = (volume: number) => ({ muted: false, soloed: false, volume, pan: 0 })
const BASE: SavedSeparation = {
  id: 's', createdAt: 1, songName: 'Fé', artist: 'Banda', bpm: '120', songKey: 'C', voiceCues: [{ id: 'a', time: 0, label: 'Intro', file: 'Song Sections/I.wav' }],
  stems: [
    { id: 'vocals', name: 'Vocais', url: 'r2/v', color: '#1' },
    { id: 'metronome', name: 'Metrônomo', url: 'r2/click_1', color: '#2', state: mix(0.8), thumb: 'T1' },
  ],
}
const CUES = [...BASE.voiceCues, { id: 'b', time: 12, label: 'Verso', file: 'Song Sections/V.wav' }]
const stem = (s: SavedSeparation, id: string) => s.stems.find((x) => x.id === id)

describe('sameSeparation: só é mudança o que a pessoa (ou a tela) mudou', () => {
  it('igual ao registro, com outros objetos, o mixer padrão escrito e as marcações com outra id', () => {
    const open = structuredClone(BASE)
    open.stems[0].state = mix(1)
    open.voiceCues[0].id = 'outra'
    expect(sameSeparation(BASE, open)).toBe(true)
  })

  it('o canal que ainda não subiu (fora da lista) não é mudança; áudio, mixer, miniatura, marcação, nome e BPM são', () => {
    expect(sameSeparation(BASE, { ...BASE, stems: [BASE.stems[0]] })).toBe(true)
    const changes: Partial<SavedSeparation>[] = [
      { songName: 'Outra' }, { artist: '' }, { bpm: '72' }, { songKey: 'D' }, { voiceCues: CUES }, { voiceCues: [] },
      { stems: [{ ...BASE.stems[0], thumb: 'T0' }, BASE.stems[1]] }, { stems: [BASE.stems[0], { ...BASE.stems[1], state: mix(0.2) }] },
      { stems: [BASE.stems[0], { ...BASE.stems[1], url: 'r2/click_2' }] }, { stems: [...BASE.stems, { id: 'voiceguide', name: 'Voz Guia', url: 'r2/g', color: '#3' }] },
    ]
    for (const c of changes) expect(sameSeparation(BASE, { ...BASE, ...c }), JSON.stringify(c)).toBe(false)
  })
})

describe('mergeSeparation: o que esta tela mudou por cima do registro de agora', () => {
  it('o que a outra tela gravou fica; o que esta mudou entra', () => {
    const theirs: SavedSeparation = { ...BASE, songName: 'Nome certo', voiceCues: CUES, stems: [{ ...BASE.stems[0], state: mix(0.5) }, BASE.stems[1]] }
    expect(mergeSeparation(BASE, { ...BASE, songKey: 'D' }, theirs)).toEqual({ ...theirs, songKey: 'D' })
    // As duas mudaram a mesma coisa: vale a de quem grava por último.
    expect(mergeSeparation(BASE, { ...BASE, songName: 'Outro' }, theirs).songName).toBe('Outro')
    expect(mergeSeparation(BASE, { ...BASE, voiceCues: [] }, theirs).voiceCues).toEqual([])
  })

  it('o click que ainda está subindo não tira o antigo; quando sobe, entra no lugar dele, sem a miniatura velha', () => {
    const rising = { ...BASE, stems: [BASE.stems[0]] }
    expect(stem(mergeSeparation(BASE, rising, BASE), 'metronome')).toEqual(BASE.stems[1])
    const up = { ...BASE, stems: [BASE.stems[0], { ...BASE.stems[1], url: 'r2/click_2', thumb: undefined, state: mix(0.6) }] }
    const merged = stem(mergeSeparation(BASE, up, BASE), 'metronome')!
    expect(merged).toMatchObject({ url: 'r2/click_2', state: mix(0.6) })
    expect(merged.thumb).toBeUndefined()
  })

  it('a voz guia feita aqui e o click feito na outra tela ficam os dois', () => {
    const guide = { id: 'voiceguide', name: 'Voz Guia', url: 'r2/g', color: '#3' }
    const theirs = { ...BASE, stems: [BASE.stems[0], { ...BASE.stems[1], url: 'r2/click_9', thumb: 'T9' }] }
    const merged = mergeSeparation(BASE, { ...BASE, stems: [...BASE.stems, guide] }, theirs)
    expect(stem(merged, 'metronome')).toMatchObject({ url: 'r2/click_9', thumb: 'T9' })
    expect(stem(merged, 'voiceguide')).toEqual(guide)
  })

  it('a miniatura feita nesta abertura entra, e a data e a id são as do registro', () => {
    const mine = { ...BASE, createdAt: 99, stems: [{ ...BASE.stems[0], thumb: 'T0' }, BASE.stems[1]] }
    const merged = mergeSeparation(BASE, mine, BASE)
    expect(stem(merged, 'vocals')).toMatchObject({ url: 'r2/v', thumb: 'T0' })
    expect(merged).toMatchObject({ id: 's', createdAt: 1 })
  })
})
