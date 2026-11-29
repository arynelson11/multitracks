// O baixar pela metade no aparelho (v1.4.27, item 3): cada faixa vai pra chave dela assim que chega,
// com um registro parcial da música; o índice, que faz a música contar como no aparelho, só no fim.
// O IndexedDB aqui é um Map em memória.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CloudSong } from './supabase'

const mem = vi.hoisted(() => ({ db: new Map<string, unknown>(), failSet: null as RegExp | null }))
vi.mock('idb-keyval', () => ({
  get: async (k: string) => mem.db.get(k),
  set: async (k: string, v: unknown) => {
    if (mem.failSet?.test(k)) throw new DOMException('cota estourada (teste)', 'QuotaExceededError')
    mem.db.set(k, v)
  },
  del: async (k: string) => { mem.db.delete(k) },
  keys: async () => [...mem.db.keys()],
}))
vi.mock('./supabase', () => ({}))

const {
  PARTIAL_MAX_AGE_MS, beginPartialSong, dropPartialSong, finishPartialSong, getCachedSongIds, getCachedStem, isSongCached,
  putPartialStem, readPartialStem, removeCachedSong, sweepOldPartialSongs, updateCachedSongLyrics, onCachedSongMeta, getCachedSongsList,
} = await import('./offlineCache')

const SONG = { id: 's1', name: 'Fé', artist: 'Ministério', key: 'G', bpm: 72, cover_url: null, markers: null, created_at: '' } as unknown as CloudSong
const STEMS = [{ id: 'a', name: 'Bateria.mp3' }, { id: 'b', name: 'Baixo.mp3' }, { id: 'c', name: 'Guia.mp3' }]
const NAMES = STEMS.map((s) => s.name)
const stemKey = (i: number, song = 's1') => `playback-studio:song:${song}:stem:${i}`
const partialKey = (song = 's1') => `playback-studio:song-partial:${song}`
const indexKey = (song = 's1') => `playback-studio:song:${song}`
const blob = (n: number) => new Blob([new Uint8Array(n).fill(1)], { type: 'audio/mpeg' })
const DAY = 24 * 60 * 60 * 1000

beforeEach(() => {
  mem.db.clear()
  mem.failSet = null
})

describe('a faixa vai pro aparelho assim que chega (item 3)', () => {
  it('o registro parcial guarda as faixas na ordem do fetchStems e a data; sem o índice, a música não conta como no aparelho', async () => {
    const reuse = await beginPartialSong('s1', STEMS, 1000)
    expect(reuse.size).toBe(0)
    expect(mem.db.get(partialKey())).toEqual({ songId: 's1', stems: STEMS, savedAt: 1000 })
    expect(await putPartialStem('s1', 1, blob(5))).toBe(true)
    expect((mem.db.get(stemKey(1)) as Blob).size).toBe(5)
    expect(await isSongCached('s1')).toBe(false)
    expect([...(await getCachedSongIds())]).toEqual([])
  })

  it('o índice só entra com todas gravadas e conferidas (tudo ou nada); aí o registro parcial sai', async () => {
    await beginPartialSong('s1', STEMS, 1000)
    await putPartialStem('s1', 0, blob(3))
    await putPartialStem('s1', 2, blob(3))
    expect(await finishPartialSong('s1', SONG, NAMES, null)).toBe(false)
    expect(mem.db.has(indexKey())).toBe(false)
    expect(mem.db.has(partialKey())).toBe(true)
    await putPartialStem('s1', 1, blob(3))
    const cover = new Blob(['capa'], { type: 'image/png' })
    expect(await finishPartialSong('s1', SONG, NAMES, cover)).toBe(true)
    expect(mem.db.get(indexKey())).toEqual({ songId: 's1', song: SONG, stemNames: NAMES, coverBlob: cover })
    expect(mem.db.has(partialKey())).toBe(false)
    expect(await isSongCached('s1')).toBe(true)
    expect((await getCachedStem('s1', 1))?.name).toBe('Baixo.mp3')
    expect([...(await getCachedSongIds())]).toEqual(['s1'])
  })

  it('o índice que não grava (disco cheio) devolve falso e não fica pela metade', async () => {
    await beginPartialSong('s1', STEMS, 1000)
    for (let i = 0; i < 3; i++) await putPartialStem('s1', i, blob(2))
    mem.failSet = /^playback-studio:song:s1$/
    expect(await finishPartialSong('s1', SONG, NAMES, null)).toBe(false)
    expect(mem.db.has(indexKey())).toBe(false)
    expect(await isSongCached('s1')).toBe(false)
  })

  it('retomar reaproveita só as faixas gravadas com a mesma id na mesma posição; as outras saem do aparelho', async () => {
    await beginPartialSong('s1', STEMS, 1000)
    await putPartialStem('s1', 0, blob(4))
    await putPartialStem('s1', 1, blob(6))
    // Na nuvem, a posição 1 virou outra faixa e entrou mais uma no fim.
    const next = [STEMS[0], { id: 'x', name: 'Teclado.mp3' }, STEMS[2], { id: 'd', name: 'Click.mp3' }]
    const reuse = await beginPartialSong('s1', next, 5000)
    expect([...reuse]).toEqual([[0, 4]])
    expect(mem.db.has(stemKey(0))).toBe(true)
    expect(mem.db.has(stemKey(1))).toBe(false)
    expect(mem.db.get(partialKey())).toEqual({ songId: 's1', stems: next, savedAt: 5000 })
  })

  it('sem registro parcial (ou com arquivo vazio) nada é reaproveitado, e o que estava solto sai', async () => {
    mem.db.set(stemKey(0), blob(9))
    expect((await beginPartialSong('s1', STEMS, 1000)).size).toBe(0)
    expect(mem.db.has(stemKey(0))).toBe(false)
    await putPartialStem('s1', 0, blob(0))
    expect((await beginPartialSong('s1', STEMS, 2000)).size).toBe(0)
  })

  it('com o índice da música no aparelho, começar não apaga as faixas dela', async () => {
    await beginPartialSong('s1', STEMS, 1000)
    for (let i = 0; i < 3; i++) await putPartialStem('s1', i, blob(2))
    await finishPartialSong('s1', SONG, NAMES, null)
    await beginPartialSong('s1', STEMS, 3000)
    for (let i = 0; i < 3; i++) expect(mem.db.has(stemKey(i))).toBe(true)
  })

  it('gravar a faixa com o disco cheio devolve falso, sem lançar', async () => {
    await beginPartialSong('s1', STEMS, 1000)
    mem.failSet = /:stem:/
    expect(await putPartialStem('s1', 0, blob(3))).toBe(false)
    expect(mem.db.has(stemKey(0))).toBe(false)
  })

  it('ler de volta traz a faixa pra memória, com o nome do arquivo e o conteúdo', async () => {
    await beginPartialSong('s1', STEMS, 1000)
    await putPartialStem('s1', 2, blob(7))
    const f = await readPartialStem('s1', 2, 'Guia.mp3')
    expect(f?.name).toBe('Guia.mp3')
    expect(f?.type).toBe('audio/mpeg')
    expect((await f!.arrayBuffer()).byteLength).toBe(7)
    expect(await readPartialStem('s1', 0, 'Bateria.mp3')).toBeNull()
  })

  it('o Cancelar apaga as faixas parciais e o registro; com o índice da música, só o registro sai', async () => {
    await beginPartialSong('s1', STEMS, 1000)
    await putPartialStem('s1', 0, blob(3))
    await dropPartialSong('s1')
    expect([...mem.db.keys()]).toEqual([])

    await beginPartialSong('s1', STEMS, 1000)
    for (let i = 0; i < 3; i++) await putPartialStem('s1', i, blob(2))
    await finishPartialSong('s1', SONG, NAMES, null)
    mem.db.set(partialKey(), { songId: 's1', stems: STEMS, savedAt: 1 })
    await dropPartialSong('s1')
    expect(mem.db.has(partialKey())).toBe(false)
    for (let i = 0; i < 3; i++) expect(mem.db.has(stemKey(i))).toBe(true)
    expect(await isSongCached('s1')).toBe(true)
  })

  it('parciais com mais de 7 dias saem (a Biblioteca chama ao abrir); as mais novas ficam', async () => {
    expect(PARTIAL_MAX_AGE_MS).toBe(7 * DAY)
    const now = 100 * DAY
    await beginPartialSong('velha', STEMS, now - 8 * DAY)
    await putPartialStem('velha', 0, blob(3))
    await beginPartialSong('nova', STEMS, now - 6 * DAY)
    await putPartialStem('nova', 0, blob(3))
    await sweepOldPartialSongs(now)
    expect(mem.db.has(partialKey('velha'))).toBe(false)
    expect(mem.db.has(stemKey(0, 'velha'))).toBe(false)
    expect(mem.db.has(partialKey('nova'))).toBe(true)
    expect(mem.db.has(stemKey(0, 'nova'))).toBe(true)
  })

  it('tirar a música do aparelho também tira o registro parcial', async () => {
    await beginPartialSong('s1', STEMS, 1000)
    await putPartialStem('s1', 0, blob(3))
    await removeCachedSong('s1')
    expect([...mem.db.keys()]).toEqual([])
  })
})

// A correção antiga do Salvar da letra (v1.4.31): a letra, a sincronizada e a cifra salvas vão pro
// índice da música no aparelho, pra lista da Biblioteca guardada e pra lista da Biblioteca na memória.
describe('updateCachedSongLyrics: a letra salva no aparelho', () => {
  const PATCH = { lyrics: 'Letra nova', lyrics_synced: '[00:02.00]Letra nova', chords: 'E  A' }
  const LIST = 'playback-studio:songs-list'
  const OUTRA = { ...SONG, id: 's2', name: 'Outra' } as unknown as CloudSong

  it('o índice da música baixada e a lista guardada ficam com a letra nova; as outras não mudam', async () => {
    await beginPartialSong('s1', STEMS, 1000)
    for (let i = 0; i < 3; i++) await putPartialStem('s1', i, blob(3))
    await finishPartialSong('s1', SONG, NAMES, null)
    mem.db.set(LIST, [SONG, OUTRA])
    await updateCachedSongLyrics('s1', PATCH)
    expect((mem.db.get(indexKey()) as { song: CloudSong }).song).toEqual({ ...SONG, ...PATCH })
    expect(await getCachedSongsList()).toEqual([{ ...SONG, ...PATCH }, OUTRA])
  })

  it('música que não está baixada: só a lista guardada muda; sem lista, nada é criado', async () => {
    mem.db.set(LIST, [SONG])
    await updateCachedSongLyrics('s1', PATCH)
    expect(mem.db.has(indexKey())).toBe(false)
    expect(await getCachedSongsList()).toEqual([{ ...SONG, ...PATCH }])
    mem.db.delete(LIST)
    await updateCachedSongLyrics('s1', PATCH)
    expect(mem.db.has(LIST)).toBe(false)
  })

  it('avisa quem escuta (a lista da Biblioteca na memória), até sair', async () => {
    const ouvinte = vi.fn()
    const sair = onCachedSongMeta(ouvinte)
    await updateCachedSongLyrics('s1', PATCH)
    expect(ouvinte).toHaveBeenCalledWith('s1', PATCH)
    sair()
    await updateCachedSongLyrics('s1', PATCH)
    expect(ouvinte).toHaveBeenCalledTimes(1)
  })

  it('o aparelho que falha não derruba: quem escuta é avisado assim mesmo', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    mem.db.set(LIST, [SONG])
    mem.failSet = /songs-list/
    const ouvinte = vi.fn()
    const sair = onCachedSongMeta(ouvinte)
    await expect(updateCachedSongLyrics('s1', PATCH)).resolves.toBeUndefined()
    expect(ouvinte).toHaveBeenCalledWith('s1', PATCH)
    sair()
    err.mockRestore()
  })
})
