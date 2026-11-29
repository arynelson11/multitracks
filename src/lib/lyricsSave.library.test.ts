// @vitest-environment jsdom
// A correção antiga do Salvar da letra (v1.4.31): a letra, a sincronizada e a cifra salvas voltam
// quando a música sai do repertório e é aberta de novo pela Biblioteca, com e sem internet. Antes o
// Salvar gravava no repertório e no banco, mas não no índice do cache offline nem na lista da
// Biblioteca (a da memória e a guardada no aparelho), que é de onde a Biblioteca tira a letra ao abrir.
// O IndexedDB é um Map em memória; o cache offline, o Salvar e a Biblioteca são os de verdade.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { CloudSong } from './supabase'

const mem = vi.hoisted(() => ({ db: new Map<string, unknown>(), online: true, cloud: [] as unknown[] }))
vi.mock('idb-keyval', () => ({
  get: async (k: string) => mem.db.get(k),
  set: async (k: string, v: unknown) => { mem.db.set(k, v) },
  del: async (k: string) => { mem.db.delete(k) },
  keys: async () => [...mem.db.keys()],
}))
vi.mock('./supabase', () => ({
  fetchSongs: vi.fn(async () => { if (!mem.online) throw new Error('sem internet'); return mem.cloud }),
  searchSongs: vi.fn(async () => mem.cloud),
  fetchStems: vi.fn(async () => []),
  deleteSongFromCloud: vi.fn(async () => true),
}))
vi.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => mem.online }))

const { saveSongLyrics } = await import('./lyricsSave')
const { getCachedSong, updateCachedSongLyrics } = await import('./offlineCache')
const { useCloudLibrary } = await import('../hooks/useCloudLibrary')

const OLD = {
  id: 's1', name: 'Canção de Teste', artist: 'Grupo Inventado', key: 'E', bpm: 72, cover_url: null, markers: null, created_at: '',
  lyrics: 'Letra antiga', lyrics_synced: '[00:01.00]Letra antiga', chords: 'E  B\nLetra antiga',
} as unknown as CloudSong
const NEW = { lyrics: 'Letra nova inventada', lyricsSynced: '[00:02.00]Letra nova inventada', chords: 'Tom: E\nE  A\nLetra nova inventada' }
const LIST_KEY = 'playback-studio:songs-list'

/** A música baixada no aparelho (o índice e a faixa) e a lista da Biblioteca guardada, com a letra antiga. */
function seed() {
  mem.db.set('playback-studio:song:s1', { songId: 's1', song: { ...OLD }, stemNames: ['Bateria.mp3'], coverBlob: null })
  mem.db.set('playback-studio:song:s1:stem:0', new Blob([new Uint8Array(4).fill(1)], { type: 'audio/mpeg' }))
  mem.db.set(LIST_KEY, [{ ...OLD }])
}

/**
 * O Salvar do editor, pelo caminho do App: o repertório tem a música da Biblioteca (sourceId s1). Dentro
 * do act: no app, a tela desenha de novo entre o Salvar e a música aberta de novo pela Biblioteca.
 */
async function salvar(cloudOk: boolean) {
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  let result: unknown
  await act(async () => {
    result = await saveSongLyrics('p1', NEW, {
      playlist: [{ id: 'p1', sourceId: 's1' }],
      setLocal: vi.fn(),
      fetchCloudSongs: async () => { if (!cloudOk) throw new Error('sem internet'); return [{ id: 's1' }] },
      updateSong: async () => true,
      updateCachedSong: updateCachedSongLyrics,
    })
  })
  err.mockRestore()
  return result
}

async function biblioteca() {
  const hook = renderHook(() => useCloudLibrary())
  await waitFor(() => expect(hook.result.current.songs).toHaveLength(1))
  await waitFor(() => expect(hook.result.current.cachedSongIds.has('s1')).toBe(true))
  // A busca da Biblioteca roda 300 ms depois de montar e relê a lista: espera ela passar.
  await act(async () => { await new Promise((r) => setTimeout(r, 350)) })
  return hook
}

async function abrirPelaBiblioteca(hook: Awaited<ReturnType<typeof biblioteca>>) {
  let opened: unknown
  await act(async () => { opened = await hook.result.current.downloadSong('s1') })
  const o = opened as { lyrics: string | null; lyricsSynced: string | null; chords: string | null; cachedSourceId?: string }
  expect(o.cachedSourceId).toBe('s1')
  return { lyrics: o.lyrics, lyricsSynced: o.lyricsSynced, chords: o.chords }
}

beforeEach(() => {
  mem.db.clear()
  seed()
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Salvar a letra e a cifra: a Biblioteca abre a música com o que foi salvo', () => {
  it('com internet: a Biblioteca aberta antes de salvar já traz a letra, a sincronizada e a cifra novas', async () => {
    mem.online = true
    // A lista que a Biblioteca leu antes do Salvar (a nuvem ainda com a letra antiga).
    mem.cloud = [{ ...OLD }]
    const hook = await biblioteca()
    expect(await salvar(true)).toBe(true)
    expect(await abrirPelaBiblioteca(hook)).toEqual(NEW)
  })

  it('sem internet: a Biblioteca aberta, e depois de reabrir o app, traz o que foi salvo', async () => {
    mem.online = false
    const hook = await biblioteca()
    expect(await salvar(false)).toBe(false)
    expect(await abrirPelaBiblioteca(hook)).toEqual(NEW)
    // O app reaberto sem internet: a Biblioteca lê a lista guardada no aparelho.
    hook.unmount()
    const outra = await biblioteca()
    expect(await abrirPelaBiblioteca(outra)).toEqual(NEW)
  })

  it('o índice do cache offline também fica com o que foi salvo', async () => {
    mem.online = false
    expect(await salvar(false)).toBe(false)
    const cached = await getCachedSong('s1')
    expect({ lyrics: cached?.lyrics, lyricsSynced: cached?.lyricsSynced, chords: cached?.chords }).toEqual(NEW)
  })
})
