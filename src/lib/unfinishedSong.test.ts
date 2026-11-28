// A música que não terminou de abrir (v1.4.27, item 8): o registro provisório do loadFiles leva a
// marca `opening` até ela entrar no repertório; a restauração tira do repertório a que ficou com a
// marca (a aba morreu no meio da decodificação) e o palco diz isso numa frase.
import { describe, expect, it } from 'vitest'
import { ownChannelIds, splitUnfinished, unfinishedSongText } from './unfinishedSong'
import type { SavedSong } from './repertoireSchema'

const TRAVESSAO = String.fromCharCode(0x2014)
const song = (id: string, over: Partial<SavedSong> = {}): SavedSong => ({
  id, name: `Música ${id}`, duration: 0, channels: [
    { id: `${id}-a`, name: 'Bateria', volume: 1, muted: false, soloed: false, pan: 0, bus: '1/2' },
    { id: `${id}-b`, name: 'Baixo', volume: 1, muted: false, soloed: false, pan: 0, bus: '1/2', srcId: 'cloud-1', srcIdx: 1 },
  ], ...over,
})

describe('a música que não terminou de abrir (item 8)', () => {
  it('separa as músicas com a marca, sem mexer na ordem das outras', () => {
    const out = splitUnfinished([song('a'), song('b', { opening: true }), song('c')])
    expect(out.kept.map((s) => s.id)).toEqual(['a', 'c'])
    expect(out.unfinished.map((s) => s.id)).toEqual(['b'])
    expect(splitUnfinished([song('a')]).unfinished).toEqual([])
  })

  it('as cópias próprias são os canais sem o ponteiro pro cache da Biblioteca (esse fica, pro ABRIR)', () => {
    expect(ownChannelIds(song('x'))).toEqual(['x-a'])
  })

  it('a frase do palco, com o nome da música', () => {
    expect(unfinishedSongText(['Ministério - Grande és Tu'])).toBe(
      'Ministério - Grande és Tu não terminou de abrir e saiu do repertório. Neste aparelho, tente com menos músicas abertas.',
    )
    expect(unfinishedSongText(['A', 'B'])).toBe(
      'A não terminou de abrir e saiu do repertório. B não terminou de abrir e saiu do repertório. Neste aparelho, tente com menos músicas abertas.',
    )
    expect(unfinishedSongText(['A'])).not.toContain(TRAVESSAO)
  })
})
