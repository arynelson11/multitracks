// Manutenção (2026-11-27): a letra e a cifra vão pra música da id que o editor guardou ao abrir,
// no aparelho e na nuvem, mesmo que a música ativa tenha mudado; fora do repertório, nada é gravado.
import { describe, expect, it, vi } from 'vitest'
import { lyricsSaveBlocked, lyricsSongOf, saveSongLyrics } from './lyricsSave'
import type { Song } from '../types'

const DATA = { lyrics: 'Grande é o Senhor', lyricsSynced: null, chords: 'E  B' }
const PLAYLIST = [
  { id: 'ativa', name: 'Aclame ao Senhor', sourceId: 'cloud-ativa' },
  { id: 'aberta', name: 'Grande é o Senhor', sourceId: 'cloud-aberta' },
  { id: 'local', name: 'Do computador' },
]

function deps(over: Partial<Parameters<typeof saveSongLyrics>[2]> = {}) {
  return {
    playlist: PLAYLIST,
    setLocal: vi.fn(),
    fetchCloudSongs: vi.fn(async () => [{ id: 'cloud-ativa' }, { id: 'cloud-aberta' }]),
    updateSong: vi.fn(async () => true),
    updateCachedSong: vi.fn(async () => {}),
    ...over,
  }
}

describe('saveSongLyrics', () => {
  it('grava no aparelho e na nuvem a música da id, não a ativa', async () => {
    const d = deps()
    expect(await saveSongLyrics('aberta', DATA, d)).toBe(true)
    expect(d.setLocal).toHaveBeenCalledWith('aberta', DATA)
    expect(d.updateSong).toHaveBeenCalledWith('cloud-aberta', { lyrics: 'Grande é o Senhor', lyrics_synced: null, chords: 'E  B' })
  })

  // v1.4.31: o índice do cache offline e a lista da Biblioteca (pela id da nuvem) também recebem, com
  // ou sem a nuvem, pra música tirada do repertório e aberta de novo pela Biblioteca voltar com o que se salvou.
  it('grava também no cache offline e na lista da Biblioteca, pela id da nuvem, mesmo sem a nuvem', async () => {
    const d = deps()
    await saveSongLyrics('aberta', { lyrics: 'letra', lyricsSynced: '[00:01.00]letra', chords: 'E  B' }, d)
    expect(d.updateCachedSong).toHaveBeenCalledWith('cloud-aberta', { lyrics: 'letra', lyrics_synced: '[00:01.00]letra', chords: 'E  B' })
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const semNuvem = deps({ fetchCloudSongs: vi.fn(async () => { throw new Error('rede') }) })
    expect(await saveSongLyrics('aberta', DATA, semNuvem)).toBe(false)
    expect(semNuvem.updateCachedSong).toHaveBeenCalledWith('cloud-aberta', { lyrics: DATA.lyrics, lyrics_synced: null, chords: DATA.chords })
    // O cache que falha não derruba o Salvar: a nuvem continua.
    const cacheFalha = deps({ updateCachedSong: vi.fn(async () => { throw new Error('cota') }) })
    expect(await saveSongLyrics('aberta', DATA, cacheFalha)).toBe(true)
    expect(cacheFalha.updateSong).toHaveBeenCalled()
    err.mockRestore()
    // Sem a id da nuvem (música do computador) e fora do repertório: nada no cache.
    const local = deps()
    await saveSongLyrics('local', DATA, local)
    await saveSongLyrics('apagada', DATA, local)
    expect(local.updateCachedSong).not.toHaveBeenCalled()
  })

  it('música sem a id da nuvem fica só no aparelho', async () => {
    const d = deps()
    expect(await saveSongLyrics('local', DATA, d)).toBe(false)
    expect(d.setLocal).toHaveBeenCalledWith('local', DATA)
    expect(d.fetchCloudSongs).not.toHaveBeenCalled()
  })

  it('a nuvem falhou ou não achou: fica só no aparelho', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const falha = deps({ fetchCloudSongs: vi.fn(async () => { throw new Error('rede') }) })
    expect(await saveSongLyrics('aberta', DATA, falha)).toBe(false)
    expect(falha.setLocal).toHaveBeenCalledWith('aberta', DATA)
    err.mockRestore()
    const sumiu = deps({ fetchCloudSongs: vi.fn(async () => [{ id: 'cloud-ativa' }]) })
    expect(await saveSongLyrics('aberta', DATA, sumiu)).toBe(false)
    expect(sumiu.updateSong).not.toHaveBeenCalled()
  })

  it('a música saiu do repertório: nada é gravado, nem no aparelho nem na nuvem', async () => {
    const d = deps()
    expect(await saveSongLyrics('apagada', DATA, d)).toBe('missing')
    expect(d.setLocal).not.toHaveBeenCalled()
    expect(d.fetchCloudSongs).not.toHaveBeenCalled()
    expect(d.updateSong).not.toHaveBeenCalled()
  })
})

// Revisão das telas (M6): o editor guarda só o que precisa, nunca a música inteira (canais com o áudio
// decodificado, os nós do som e os arquivos).
describe('lyricsSongOf', () => {
  it('fica com a id, o nome, o artista, a duração, o tom original (o tom da cifra, v1.4.31) e os três textos, e mais nada', () => {
    const song = {
      id: 's1', name: 'Grande é o Senhor', artist: 'Adhemar de Campos', duration: 240, lyrics: 'letra', lyricsSynced: '[00:01.00]x', chords: 'E B',
      channels: [{ id: 'c', buffer: {}, gainNode: {} }], markers: [], pitch: 2, sourceId: 'cloud-1', originalKey: 'E',
    } as unknown as Song
    expect(lyricsSongOf(song)).toEqual({ id: 's1', name: 'Grande é o Senhor', artist: 'Adhemar de Campos', duration: 240, lyrics: 'letra', lyricsSynced: '[00:01.00]x', chords: 'E B', originalKey: 'E' })
    expect(Object.keys(lyricsSongOf({ id: 'x', name: 'Sem texto', duration: 0 } as unknown as Song)).sort()).toEqual(['artist', 'chords', 'duration', 'id', 'lyrics', 'lyricsSynced', 'name', 'originalKey'])
  })
})

// Re-revisão das telas: o Salvar da letra desliga e a guarda do clique barra pela mesma regra, numa função só.
describe('lyricsSaveBlocked', () => {
  it('barra salvando, com a música fora do repertório e quando o App disse que ela saiu; libera o resto', () => {
    const caso = (songInPlaylist: boolean, missingOnSave: boolean, saving: boolean) => lyricsSaveBlocked({ songInPlaylist, missingOnSave, saving })
    expect(caso(true, false, false)).toBe(false)
    expect(caso(true, false, true)).toBe(true)
    expect(caso(false, false, false)).toBe(true)
    expect(caso(true, true, false)).toBe(true)
    expect(caso(false, true, true)).toBe(true)
  })
})
