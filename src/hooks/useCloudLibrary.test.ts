// @vitest-environment jsdom
// Os textos do andamento da Biblioteca (inicio-1 I2, Ruling textos-biblioteca) e o aviso de espaço
// em disco, que era o aviso do navegador e vira frase na janela (inicio-1 M2).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { CloudSong, CloudStem } from '../lib/supabase'

const SONG = { id: 's1', name: 'Fé', artist: 'Ministério', bpm: 72, bpm_exact: null, key: 'G', cover_url: null, is_global: true, user_id: 'u' } as unknown as CloudSong
const stem = (id: string): CloudStem => ({ id, song_id: 's1', name: `Faixa ${id}`, file_url: `https://r2/${id}.wav` } as unknown as CloudStem)

const db = vi.hoisted(() => ({
  fetchSongs: vi.fn(), searchSongs: vi.fn(), fetchStems: vi.fn(), downloadStem: vi.fn(), deleteSongFromCloud: vi.fn(),
  cacheSongsList: vi.fn(), getCachedSongsList: vi.fn(), isSongCached: vi.fn(), removeCachedSong: vi.fn(), getCachedSongIds: vi.fn(),
  beginPartialSong: vi.fn(), putPartialStem: vi.fn(), readPartialStem: vi.fn(), finishPartialSong: vi.fn(), dropPartialSong: vi.fn(), sweepOldPartialSongs: vi.fn(),
  holdPartialSong: vi.fn(), onCachedSongMeta: vi.fn(),
}))
vi.mock('../lib/supabase', () => ({
  fetchSongs: db.fetchSongs, searchSongs: db.searchSongs, fetchStems: db.fetchStems, deleteSongFromCloud: db.deleteSongFromCloud,
}))
// O pedido de cada faixa é simulado; a fila (runQueue) é a de verdade.
vi.mock('../lib/stemDownload', async (importOriginal) => ({ ...(await importOriginal<typeof import('../lib/stemDownload')>()), downloadStem: db.downloadStem }))
vi.mock('../lib/offlineCache', () => ({
  cacheSongsList: db.cacheSongsList, getCachedSongsList: db.getCachedSongsList,
  isSongCached: db.isSongCached, removeCachedSong: db.removeCachedSong, getCachedSongIds: db.getCachedSongIds,
  beginPartialSong: db.beginPartialSong, putPartialStem: db.putPartialStem, readPartialStem: db.readPartialStem,
  finishPartialSong: db.finishPartialSong, dropPartialSong: db.dropPartialSong, sweepOldPartialSongs: db.sweepOldPartialSongs,
  holdPartialSong: db.holdPartialSong, onCachedSongMeta: db.onCachedSongMeta,
}))

const { useCloudLibrary } = await import('./useCloudLibrary')

const MB = 1024 * 1024
const deferred = <T,>() => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}

beforeEach(() => {
  db.fetchSongs.mockResolvedValue([SONG])
  db.searchSongs.mockResolvedValue([SONG])
  db.cacheSongsList.mockResolvedValue(undefined)
  db.getCachedSongsList.mockResolvedValue([])
  db.getCachedSongIds.mockResolvedValue(new Set())
  db.isSongCached.mockResolvedValue(false)
  // O aparelho que guarda tudo (o offlineCache de verdade tem o teste dele).
  db.beginPartialSong.mockResolvedValue(new Map())
  db.putPartialStem.mockResolvedValue(true)
  db.readPartialStem.mockImplementation(async (_id: string, _i: number, name: string) => new File(['x'], name))
  db.finishPartialSong.mockResolvedValue(true)
  db.dropPartialSong.mockResolvedValue(undefined)
  db.sweepOldPartialSongs.mockResolvedValue(undefined)
  db.holdPartialSong.mockReturnValue(() => {})
  db.onCachedSongMeta.mockReturnValue(() => {})
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  Reflect.deleteProperty(navigator, 'storage')
})

async function mounted() {
  const hook = renderHook(() => useCloudLibrary())
  await waitFor(() => expect(hook.result.current.songs).toHaveLength(1))
  return hook
}

describe('Biblioteca: o andamento do baixar em frases pro usuário (inicio-1 I2)', () => {
  it('"Buscando as multitracks...", "Baixando as multitracks: 128,4 MB (1 de 2)" e "Guardando no aparelho..."', async () => {
    const stems = deferred<CloudStem[]>()
    db.fetchStems.mockReturnValue(stems.promise)
    const second = deferred<Blob>()
    db.downloadStem.mockImplementation(async (url: string, o: { onProgress(n: number): void }) => {
      if (url.endsWith('a.wav')) { o.onProgress(100 * MB); return new Blob(['a']) }
      o.onProgress(Math.ceil(28.4 * MB))
      return second.promise
    })
    const saving = deferred<boolean>()
    db.finishPartialSong.mockReturnValue(saving.promise)
    const hook = await mounted()
    let done!: Promise<unknown>
    act(() => { done = hook.result.current.downloadSong('s1') })
    await waitFor(() => expect(hook.result.current.downloadProgress).toBe('Buscando as multitracks...'))
    await act(async () => { stems.resolve([stem('a'), stem('b')]) })
    await waitFor(() => expect(hook.result.current.downloadProgress).toBe('Baixando as multitracks: 128,4 MB (1 de 2)'))
    await act(async () => { second.resolve(new Blob(['b'])) })
    await waitFor(() => expect(hook.result.current.downloadProgress).toBe('Guardando no aparelho...'))
    await act(async () => { saving.resolve(true); await done })
    // A última frase sempre aparece, até 250 ms depois (v1.4.27, item 5).
    await waitFor(() => expect(hook.result.current.downloadProgress).toBe(''))
  })

  it('sem nenhuma faixa na nuvem: "Nenhuma multitrack encontrada."', async () => {
    db.fetchStems.mockResolvedValue([])
    const hook = await mounted()
    await act(async () => { expect(await hook.result.current.downloadSong('s1')).toEqual({ refused: 'Nenhuma multitrack encontrada.' }) })
  })

  it('nenhuma frase do andamento usa "stem", "Rede", "cache", "offline", "Erro:" nem ponto no número, e todas saem de LIBRARY_PROGRESS', async () => {
    const { LIBRARY_PROGRESS } = await import('./useCloudLibrary')
    // As frases com número: a do baixar (bytes, feitas, total) e a do preparar (feitas, total, v1.4.27).
    const texts = Object.values(LIBRARY_PROGRESS).map((t) => (typeof t !== 'function' ? t : t.length === 3 ? (t as (...n: number[]) => string)(128.4 * MB, 11, 12) : (t as (...n: number[]) => string)(3, 9)))
    expect(texts).toContain('Baixando as multitracks: 128,4 MB (11 de 12)')
    expect(texts).toContain('Preparando as multitracks (3 de 9)...')
    expect(texts).toContain('A música não abriu neste aparelho. Tente de novo.')
    for (const t of texts) expect(t).not.toMatch(/stem|Rede|cache|offline|Erro:|\d\.\d/i)
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const src = readFileSync(join(process.cwd(), 'src/hooks/useCloudLibrary.ts'), 'utf8')
    expect(src).not.toMatch(/setDownloadProgress\(\s*[`'"][^`'"]/)
  })
})

// v1.4.27, item 1: em vez de lotes fechados de 4 (cada lote esperava a mais lenta e a falha do
// começo só aparecia no fim), uma fila contínua: até 4 descendo, a próxima começa assim que uma
// termina, e a primeira falha definitiva para as outras.
describe('Biblioteca: fila contínua de até 4 faixas (v1.4.27, item 1)', () => {
  const urls = (calls: unknown[][]) => calls.map((c) => String(c[0]).split('/').pop())
  /** Cada faixa fica descendo até o teste soltar; o sinal abortado para com o erro do cancelar, como o de verdade. */
  function heldDownloads() {
    const held = new Map<string, { resolve(b: Blob): void; reject(e: unknown): void; signal: AbortSignal }>()
    db.downloadStem.mockImplementation((url: string, o: { signal: AbortSignal }) => new Promise<Blob>((resolve, reject) => {
      held.set(String(url).split('/').pop()!, { resolve, reject, signal: o.signal })
      o.signal.addEventListener('abort', () => reject(new DOMException('parou', 'AbortError')))
    }))
    return held
  }

  it('até 4 descendo ao mesmo tempo; a 5ª começa assim que uma termina, sem esperar as outras', async () => {
    db.fetchStems.mockResolvedValue(['a', 'b', 'c', 'd', 'e', 'f'].map(stem))
    const held = heldDownloads()
    const hook = await mounted()
    let done!: Promise<unknown>
    act(() => { done = hook.result.current.downloadSong('s1') })
    await waitFor(() => expect(held.size).toBe(4))
    expect(urls(db.downloadStem.mock.calls)).toEqual(['a.wav', 'b.wav', 'c.wav', 'd.wav'])
    // A b termina com a, c e d ainda descendo: a e entra na hora.
    await act(async () => { held.get('b.wav')!.resolve(new Blob(['b'])) })
    await waitFor(() => expect(held.size).toBe(5))
    expect(urls(db.downloadStem.mock.calls)[4]).toBe('e.wav')
    for (const n of ['a', 'c', 'd', 'e']) await act(async () => { held.get(`${n}.wav`)!.resolve(new Blob([n])) })
    await waitFor(() => expect(held.size).toBe(6))
    let result: unknown
    await act(async () => { held.get('f.wav')!.resolve(new Blob(['f'])); result = await done })
    expect(result).toMatchObject({ cachedSourceId: 's1' })
    // Cada faixa na posição dela no aparelho (a b chegou primeiro) e o índice na ordem do fetchStems.
    expect(db.putPartialStem.mock.calls.map((c) => c[1])).toEqual([1, 0, 2, 3, 4, 5])
    expect(db.finishPartialSong.mock.calls[0][2]).toEqual(['a', 'b', 'c', 'd', 'e', 'f'].map((n) => `Faixa ${n}.wav`))
  })

  it('na primeira falha definitiva, as que estão descendo param, nenhuma outra começa e a música falha', async () => {
    db.fetchStems.mockResolvedValue(['a', 'b', 'c', 'd', 'e', 'f'].map(stem))
    const held = heldDownloads()
    const hook = await mounted()
    let done!: Promise<unknown>
    act(() => { done = hook.result.current.downloadSong('s1') })
    await waitFor(() => expect(held.size).toBe(4))
    let result: unknown
    const { StemDownloadError } = await import('../lib/stemDownload')
    await act(async () => { held.get('c.wav')!.reject(new StemDownloadError('HTTP 404', false, 404)); result = await done })
    for (const n of ['a', 'b', 'd']) expect(held.get(`${n}.wav`)!.signal.aborted).toBe(true)
    expect(held.has('e.wav')).toBe(false)
    expect(held.has('f.wav')).toBe(false)
    expect(result).toEqual({ refused: 'Não deu pra baixar a música. Confira a internet e tente de novo.' })
    expect(db.finishPartialSong).not.toHaveBeenCalled()
    expect(hook.result.current.downloadingSongId).toBeNull()
  })
})

describe('Biblioteca: abrir do aparelho em frases pro usuário (Ruling INICIO-residuais)', () => {
  it('"Abrindo do aparelho..." enquanto lê; sem a música no aparelho e sem internet, a frase diz o que fazer', async () => {
    db.getCachedSongsList.mockResolvedValue([SONG])
    const hook = await mounted()
    act(() => { window.dispatchEvent(new Event('offline')) })
    await waitFor(() => expect(hook.result.current.isOnline).toBe(false))
    const onDevice = deferred<boolean>()
    db.isSongCached.mockReturnValue(onDevice.promise)
    let pending!: Promise<unknown>
    act(() => { pending = hook.result.current.downloadSong('s1') })
    expect(hook.result.current.downloadProgress).toBe('Abrindo do aparelho...')
    let result: unknown
    await act(async () => { onDevice.resolve(false); result = await pending })
    expect(result).toEqual({ refused: 'Essa música não está no aparelho. Conecte à internet pra baixar.' })
    expect(hook.result.current.downloadingSongId).toBeNull()
    expect(db.fetchStems).not.toHaveBeenCalled()
    act(() => { window.dispatchEvent(new Event('online')) })
  })
})

describe('Biblioteca: espaço em disco vira frase na janela (inicio-1 M2)', () => {
  it('com menos de 150 MB livres não baixa e devolve a frase, sem o aviso do navegador', async () => {
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { estimate: async () => ({ usage: 0, quota: 100 * MB }) } })
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const hook = await mounted()
    let result: unknown
    await act(async () => { result = await hook.result.current.downloadSong('s1') })
    expect(result).toEqual({ refused: 'Espaço em disco insuficiente. Por favor, libere pelo menos 150MB no dispositivo.' })
    expect(alertSpy).not.toHaveBeenCalled()
    expect(db.fetchStems).not.toHaveBeenCalled()
    expect(hook.result.current.downloadingSongId).toBeNull()
  })
})

describe('Biblioteca: tirar deste aparelho não mexe na nuvem (inicio-1 M5)', () => {
  it("'device' com internet tira só do aparelho e a música continua na lista; 'cloud' exclui da nuvem", async () => {
    db.getCachedSongIds.mockResolvedValue(new Set(['s1']))
    db.removeCachedSong.mockResolvedValue(undefined)
    db.deleteSongFromCloud.mockResolvedValue(true)
    const hook = await mounted()
    await waitFor(() => expect(hook.result.current.cachedSongIds.has('s1')).toBe(true))
    await act(async () => { expect(await hook.result.current.removeSong('s1', 'device')).toBe(true) })
    expect(db.deleteSongFromCloud).not.toHaveBeenCalled()
    expect(db.removeCachedSong).toHaveBeenCalledWith('s1')
    expect(hook.result.current.cachedSongIds.has('s1')).toBe(false)
    expect(hook.result.current.songs.map((x) => x.id)).toEqual(['s1'])
    await act(async () => { await hook.result.current.removeSong('s1', 'cloud') })
    expect(db.deleteSongFromCloud).toHaveBeenCalledWith('s1')
    expect(hook.result.current.songs).toEqual([])
  })
})

// v1.4.27, item 5: a frase do andamento muda no máximo 4 vezes por segundo, e a última sempre aparece.
describe('Biblioteca: a frase do andamento sem piscar (v1.4.27, item 5)', () => {
  it('20 pedaços em uns 100 ms mudam a frase no máximo 2 vezes, e a última aparece', async () => {
    db.fetchStems.mockResolvedValue([stem('a')])
    const fed = deferred<void>()
    const finish = deferred<Blob>()
    db.downloadStem.mockImplementation(async (_url: string, o: { onProgress(n: number): void }) => {
      await fed.promise
      for (let i = 1; i <= 20; i++) {
        o.onProgress(i * MB)
        await new Promise((r) => setTimeout(r, 5))
      }
      return finish.promise
    })
    const seen: string[] = []
    const hook = renderHook(() => {
      const lib = useCloudLibrary()
      if (seen.at(-1) !== lib.downloadProgress) seen.push(lib.downloadProgress)
      return lib
    })
    await waitFor(() => expect(hook.result.current.songs).toHaveLength(1))
    let done!: Promise<unknown>
    act(() => { done = hook.result.current.downloadSong('s1') })
    await waitFor(() => expect(db.downloadStem).toHaveBeenCalled())
    const before = seen.length
    // Fora do act, como no aparelho: o React renderiza entre um pedaço e outro (dentro do act ele
    // juntaria tudo numa renderização só e o teste não provaria nada).
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    const actEnv = env.IS_REACT_ACT_ENVIRONMENT
    env.IS_REACT_ACT_ENVIRONMENT = false
    try {
      fed.resolve()
      await new Promise((r) => setTimeout(r, 150))
    } finally {
      env.IS_REACT_ACT_ENVIRONMENT = actEnv
    }
    const during = seen.slice(before).filter((t) => t.startsWith('Baixando'))
    expect(during.length).toBeLessThanOrEqual(2)
    await waitFor(() => expect(hook.result.current.downloadProgress).toBe('Baixando as multitracks: 20,0 MB (0 de 1)'))
    await act(async () => { finish.resolve(new Blob(['a'])); await done })
    await waitFor(() => expect(hook.result.current.downloadProgress).toBe(''))
  })
})

// v1.4.27-fix, item 13: a lista das faixas que falha pela rede repete como as faixas e, se continuar
// falhando, diz que não deu pra baixar; "Nenhuma multitrack encontrada." só com a lista vazia de verdade.
describe('Biblioteca: a lista das faixas que falha (v1.4.27-fix, item 13)', () => {
  const offline = () => Object.assign(new Error('TypeError: Failed to fetch'), { status: 0 })
  afterEach(() => { vi.useRealTimers() })

  it('a rede que falha na lista repete depois de 2 s e o baixar segue', async () => {
    db.fetchStems.mockRejectedValueOnce(offline()).mockResolvedValueOnce([stem('a')])
    db.downloadStem.mockResolvedValue(new Blob(['a']))
    const hook = await mounted()
    // O relógio falso só depois de montar (o waitFor da montagem usa o de verdade).
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    let result: unknown
    await act(async () => {
      const done = hook.result.current.downloadSong('s1')
      await vi.advanceTimersByTimeAsync(2_000)
      result = await done
    })
    expect(db.fetchStems).toHaveBeenCalledTimes(2)
    expect(result).toMatchObject({ cachedSourceId: 's1' })
  })

  it('a lista que continua falhando: "Não deu pra baixar a música. Confira a internet e tente de novo."', async () => {
    db.fetchStems.mockRejectedValue(offline())
    const hook = await mounted()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    let result: unknown
    await act(async () => {
      const done = hook.result.current.downloadSong('s1')
      await vi.advanceTimersByTimeAsync(7_000)
      result = await done
    })
    expect(db.fetchStems).toHaveBeenCalledTimes(3)
    expect(result).toEqual({ refused: 'Não deu pra baixar a música. Confira a internet e tente de novo.' })
  })

  it('o servidor que recusa a lista (401) não repete e diz que não deu pra baixar', async () => {
    db.fetchStems.mockRejectedValue(Object.assign(new Error('JWT expired'), { status: 401 }))
    const hook = await mounted()
    let result: unknown
    await act(async () => { result = await hook.result.current.downloadSong('s1') })
    expect(db.fetchStems).toHaveBeenCalledTimes(1)
    expect(result).toEqual({ refused: 'Não deu pra baixar a música. Confira a internet e tente de novo.' })
  })
})


describe('Biblioteca: a lista guardada não some quando o servidor responde vazio (2026-12-20)', () => {
  // O efeito da busca roda 300 ms depois de montar e também pede a lista.
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 400)) })

  it('servidor sem nenhuma música (sessão vencida ou falha): mostra a lista guardada e não grava por cima', async () => {
    db.fetchSongs.mockResolvedValue([])
    db.getCachedSongsList.mockResolvedValue([SONG])
    const { result } = renderHook(() => useCloudLibrary())
    await settle()
    expect(result.current.songs).toEqual([SONG])
    expect(db.cacheSongsList).not.toHaveBeenCalled()
  })

  it('servidor com músicas: mostra e guarda as dele', async () => {
    db.getCachedSongsList.mockResolvedValue([{ ...SONG, id: 'velha' }])
    const { result } = renderHook(() => useCloudLibrary())
    await settle()
    expect(result.current.songs).toEqual([SONG])
    expect(db.cacheSongsList).toHaveBeenCalledWith([SONG])
  })
})

describe('Biblioteca: só a leitura mais nova da lista grava (2026-12-21)', () => {
  const OUTRA = { ...SONG, id: 's2', name: 'Outra' } as CloudSong

  it('a lista pedida antes, que chega depois, não troca a mais nova', async () => {
    const hook = await mounted()
    const old = deferred<CloudSong[]>()
    db.fetchSongs.mockReturnValueOnce(old.promise).mockResolvedValueOnce([SONG, OUTRA])
    let first!: Promise<void>
    act(() => { first = hook.result.current.refreshSongs() })
    await act(async () => { await hook.result.current.refreshSongs() })
    expect(hook.result.current.songs.map((s) => s.id)).toEqual(['s1', 's2'])
    await act(async () => { old.resolve([SONG]); await first })
    expect(hook.result.current.songs.map((s) => s.id)).toEqual(['s1', 's2'])
    expect(hook.result.current.isLoadingList).toBe(false)
  })

  it('a lista pedida antes de excluir não traz a música excluída de volta', async () => {
    db.deleteSongFromCloud.mockResolvedValue(true)
    db.removeCachedSong.mockResolvedValue(undefined)
    const hook = await mounted()
    const old = deferred<CloudSong[]>()
    db.fetchSongs.mockReturnValueOnce(old.promise)
    let reading!: Promise<void>
    act(() => { reading = hook.result.current.refreshSongs() })
    await act(async () => { await hook.result.current.removeSong('s1', 'cloud') })
    expect(hook.result.current.songs).toEqual([])
    await act(async () => { old.resolve([SONG]); await reading })
    expect(hook.result.current.songs).toEqual([])
    expect(hook.result.current.isLoadingList).toBe(false)
  })

  it('atualizar com uma busca digitada busca, e não troca pela lista toda', async () => {
    const hook = await mounted()
    db.searchSongs.mockResolvedValue([OUTRA])
    act(() => { hook.result.current.setSearchQuery('outra') })
    await waitFor(() => expect(hook.result.current.songs.map((s) => s.id)).toEqual(['s2']))
    db.fetchSongs.mockClear()
    await act(async () => { await hook.result.current.refreshSongs() })
    expect(db.fetchSongs).not.toHaveBeenCalled()
    expect(hook.result.current.songs.map((s) => s.id)).toEqual(['s2'])
  })
})
