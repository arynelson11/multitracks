// @vitest-environment jsdom
// As frases do fim do baixar chegam à tela (inicio-residuais-2): a Biblioteca com o useCloudLibrary
// de verdade, só a nuvem e o aparelho simulados. Antes, o hook escrevia a frase no andamento e zerava
// a música baixando no mesmo lote, e ninguém via "Nenhuma multitrack encontrada.", a falha de rede
// nem a frase da música que abriu sem ficar guardada no aparelho. Cancelar continua calado: foi a
// pessoa que pediu.
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import type { CloudSong, CloudStem } from '../lib/supabase'

const SONG = {
  id: 's1', name: 'Fé', artist: 'Ministério', bpm: 72, bpm_exact: null, key: 'G', cover_url: null, is_global: true, user_id: 'outro',
} as unknown as CloudSong
const STEM = { id: 'a', song_id: 's1', name: 'Bateria', file_url: 'https://r2/a.wav' } as unknown as CloudStem

const db = vi.hoisted(() => ({
  fetchSongs: vi.fn(), searchSongs: vi.fn(), fetchStems: vi.fn(), downloadStem: vi.fn(), deleteSongFromCloud: vi.fn(),
  cacheSongsList: vi.fn(), getCachedSongsList: vi.fn(), isSongCached: vi.fn(), removeCachedSong: vi.fn(), getCachedSongIds: vi.fn(),
  beginPartialSong: vi.fn(), putPartialStem: vi.fn(), readPartialStem: vi.fn(), finishPartialSong: vi.fn(), dropPartialSong: vi.fn(), sweepOldPartialSongs: vi.fn(),
  holdPartialSong: vi.fn(),
}))
vi.mock('../lib/supabase', () => ({
  fetchSongs: db.fetchSongs, searchSongs: db.searchSongs, fetchStems: db.fetchStems, deleteSongFromCloud: db.deleteSongFromCloud, updateSong: vi.fn(),
}))
// O pedido de cada faixa é simulado; a fila (runQueue) é a de verdade.
vi.mock('../lib/stemDownload', async (importOriginal) => ({ ...(await importOriginal<typeof import('../lib/stemDownload')>()), downloadStem: db.downloadStem }))
vi.mock('../lib/offlineCache', () => ({
  cacheSongsList: db.cacheSongsList, getCachedSongsList: db.getCachedSongsList,
  isSongCached: db.isSongCached, removeCachedSong: db.removeCachedSong, getCachedSongIds: db.getCachedSongIds, updateCachedSongMeta: vi.fn(),
  beginPartialSong: db.beginPartialSong, putPartialStem: db.putPartialStem, readPartialStem: db.readPartialStem,
  finishPartialSong: db.finishPartialSong, dropPartialSong: db.dropPartialSong, sweepOldPartialSongs: db.sweepOldPartialSongs,
  holdPartialSong: db.holdPartialSong,
  // A letra salva no editor avisa a lista da memória (v1.4.31); aqui ninguém salva.
  onCachedSongMeta: () => () => {},
}))
vi.mock('../lib/r2', () => ({ uploadToR2: vi.fn() }))
const auth = vi.hoisted(() => ({ isAdmin: false }))
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u' }, isAdmin: auth.isAdmin }) }))

const { LibraryModal } = await import('./LibraryModal')

beforeEach(() => {
  db.fetchSongs.mockResolvedValue([SONG])
  db.searchSongs.mockResolvedValue([SONG])
  db.cacheSongsList.mockResolvedValue(undefined)
  db.getCachedSongsList.mockResolvedValue([SONG])
  db.getCachedSongIds.mockResolvedValue(new Set())
  db.isSongCached.mockResolvedValue(false)
  db.beginPartialSong.mockResolvedValue(new Map())
  db.putPartialStem.mockResolvedValue(true)
  db.readPartialStem.mockImplementation(async (_id: string, _i: number, name: string) => new File(['x'], name))
  db.finishPartialSong.mockResolvedValue(true)
  db.dropPartialSong.mockResolvedValue(undefined)
  db.sweepOldPartialSongs.mockResolvedValue(undefined)
  db.holdPartialSong.mockReturnValue(() => {})
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  Reflect.deleteProperty(navigator, 'onLine')
  auth.isAdmin = false
})

const library = () => screen.getByRole('dialog', { name: 'Biblioteca na Nuvem' })
const row = () => document.querySelector('[data-library-row="s1"]') as HTMLElement

type OnDownload = ComponentProps<typeof LibraryModal>['onDownload']
// O palco que abre a música (v1.4.27: o onDownload diz se ela abriu).
async function openLibrary(onDownload: Mock<OnDownload> = vi.fn<OnDownload>(async () => true)) {
  render(<LibraryModal isOpen onClose={() => {}} onDownload={onDownload} />)
  await waitFor(() => expect(row()).toBeTruthy())
  return onDownload
}

/** A frase em alerta no alto da Biblioteca, fora da linha da música (a linha volta ao botão). */
async function seenNotice(text: string) {
  const notice = await within(library()).findByRole('alert')
  expect(notice.textContent).toBe(text)
  expect(row().contains(notice)).toBe(false)
  return notice
}

describe('Biblioteca: as frases do fim do baixar aparecem na tela (inicio-residuais-2)', () => {
  it('ABRIR sem internet com a música fora do aparelho: "Essa música não está no aparelho. Conecte à internet pra baixar."', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    // O índice do aparelho diz que ela está lá, mas a música não abre dele.
    db.getCachedSongIds.mockResolvedValue(new Set(['s1']))
    const onDownload = await openLibrary()
    fireEvent.click(await within(row()).findByRole('button', { name: /ABRIR/ }))
    await seenNotice('Essa música não está no aparelho. Conecte à internet pra baixar.')
    expect(onDownload).not.toHaveBeenCalled()
    expect(db.fetchStems).not.toHaveBeenCalled()
  })

  it('a música sem nenhuma faixa na nuvem: "Nenhuma multitrack encontrada."', async () => {
    db.fetchStems.mockResolvedValue([])
    const onDownload = await openLibrary()
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    await seenNotice('Nenhuma multitrack encontrada.')
    expect(onDownload).not.toHaveBeenCalled()
    expect(within(row()).getByRole('button', { name: /IMPORTAR/ })).toBeTruthy()
  })

  it('a rede falha no meio: "Não deu pra baixar a música. Confira a internet e tente de novo."', async () => {
    db.fetchStems.mockResolvedValue([STEM])
    const { StemDownloadError } = await import('../lib/stemDownload')
    db.downloadStem.mockRejectedValue(new StemDownloadError('Failed to fetch', true))
    const onDownload = await openLibrary()
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    await seenNotice('Não deu pra baixar a música. Confira a internet e tente de novo.')
    expect(onDownload).not.toHaveBeenCalled()
    expect(screen.queryByText('ADICIONADA')).toBeNull()
  })

  // Junção da v1.4.26 (observação da re-revisão inicio-residuais-2): o cacheSong devolve falso também
  // com o disco cheio ou na gravação que falha, então a frase diz a consequência, sem dizer a causa.
  it('a música abre mas não fica guardada no aparelho: ADICIONADA e a frase da consequência, em âmbar, sem afirmar a causa', async () => {
    db.fetchStems.mockResolvedValue([STEM])
    db.downloadStem.mockImplementation(async () => new Blob(['a']))
    // O aparelho não guarda (disco cheio na primeira faixa): a música abre da memória.
    db.putPartialStem.mockResolvedValue(false)
    const onDownload = await openLibrary()
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    const notice = await seenNotice('A música abriu, mas não ficou guardada neste aparelho: sem internet, ela não abre pela Biblioteca.')
    expect(notice.className).toContain('text-ps-alert')
    expect(notice.textContent).not.toMatch(/grande demais/i)
    expect(onDownload).toHaveBeenCalledTimes(1)
    expect(onDownload.mock.calls[0][0]).toHaveLength(1)
    expect(within(row()).getByText('ADICIONADA')).toBeTruthy()
  })

  // Junção da v1.4.26 (observação da re-revisão inicio-residuais-2): a frase diz que a música não está
  // no aparelho, então a linha deixa de oferecer ABRIR (que só repetiria a frase) e fica no OFFLINE
  // desligado, com a dica de sempre pra quem está sem internet.
  it('depois da frase do ABRIR sem internet, a linha não oferece ABRIR de novo: OFFLINE desligado com a dica', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    db.getCachedSongIds.mockResolvedValue(new Set(['s1']))
    await openLibrary()
    fireEvent.click(await within(row()).findByRole('button', { name: /ABRIR/ }))
    await seenNotice('Essa música não está no aparelho. Conecte à internet pra baixar.')
    await waitFor(() => expect(within(row()).queryByRole('button', { name: /ABRIR/ })).toBeNull())
    const offline = within(row()).getByRole('button', { name: 'OFFLINE' }) as HTMLButtonElement
    expect(offline.disabled).toBe(true)
    expect(offline.closest('[title]')?.getAttribute('title')).toBe('Conecte-se à internet para baixar esta música')
    expect(db.isSongCached).toHaveBeenCalledTimes(1)
  })

  // v1.4.27, item 3: o baixar pela metade com mais de 7 dias sai do aparelho quando a Biblioteca abre.
  it('abrir a Biblioteca limpa os baixar pela metade antigos, uma vez a cada abertura', async () => {
    const view = render(<LibraryModal isOpen onClose={() => {}} onDownload={vi.fn()} />)
    await waitFor(() => expect(row()).toBeTruthy())
    expect(db.sweepOldPartialSongs).toHaveBeenCalledTimes(1)
    view.rerender(<LibraryModal isOpen={false} onClose={() => {}} onDownload={vi.fn()} />)
    view.rerender(<LibraryModal isOpen onClose={() => {}} onDownload={vi.fn()} />)
    await waitFor(() => expect(db.sweepOldPartialSongs).toHaveBeenCalledTimes(2))
  })

  it('cancelar não mostra frase nenhuma (foi a pessoa que pediu)', async () => {
    db.fetchStems.mockResolvedValue([STEM])
    db.downloadStem.mockImplementation((_url: string, o: { signal: AbortSignal }) => new Promise((_resolve, reject) => {
      o.signal.addEventListener('abort', () => reject(new DOMException('cancelado', 'AbortError')))
    }))
    const onDownload = await openLibrary()
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    fireEvent.click(await within(row()).findByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(within(row()).getByRole('button', { name: /IMPORTAR/ })).toBeTruthy())
    expect(within(library()).queryByRole('alert')).toBeNull()
    expect(onDownload).not.toHaveBeenCalled()
  })
})

// v1.4.27, item 4: enquanto baixa (e guarda), o app pede a tela acesa; sem a trava de tela (ou com o
// pedido recusado), no celular e no iPad a linha do andamento pede pra pessoa deixar a tela acesa.
describe('Biblioteca: a tela acesa enquanto baixa (v1.4.27, item 4)', () => {
  const KEEP_AWAKE = 'Deixe a tela acesa até terminar.'
  const touch = (coarse: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: coarse && q.includes('coarse'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
  function fakeLock() {
    const released: number[] = []
    const request = vi.fn(async () => {
      const n = request.mock.calls.length
      return { released: false, release: vi.fn(async () => { released.push(n) }), addEventListener() {} }
    })
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
    return { request, released }
  }
  /** As faixas descendo até o teste soltar (ou o Cancelar parar). */
  function heldStem() {
    let finish!: (b: Blob) => void
    let fail!: (e: unknown) => void
    db.downloadStem.mockImplementation((_url: string, o: { signal: AbortSignal }) => new Promise<Blob>((resolve, reject) => {
      finish = resolve
      fail = reject
      o.signal.addEventListener('abort', () => reject(new DOMException('cancelado', 'AbortError')))
    }))
    return { finish: (b: Blob) => finish(b), fail: (e: unknown) => fail(e) }
  }
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'wakeLock')
  })

  it('no celular sem a trava de tela, a linha do andamento ganha "Deixe a tela acesa até terminar."', async () => {
    touch(true)
    db.fetchStems.mockResolvedValue([STEM])
    heldStem()
    await openLibrary()
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    const status = await within(row()).findByRole('status')
    await waitFor(() => expect(status.textContent).toContain(KEEP_AWAKE))
  })

  it('no computador sem a trava, a linha não ganha a frase', async () => {
    touch(false)
    db.fetchStems.mockResolvedValue([STEM])
    heldStem()
    await openLibrary()
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    await within(row()).findByRole('button', { name: 'Cancelar' })
    await new Promise((r) => setTimeout(r, 0))
    expect(row().textContent).not.toContain(KEEP_AWAKE)
  })

  it('com a trava: pede a tela acesa ao começar, sem a frase, e solta no fim', async () => {
    touch(true)
    const lock = fakeLock()
    db.fetchStems.mockResolvedValue([STEM])
    const stem = heldStem()
    await openLibrary()
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    await waitFor(() => expect(lock.request).toHaveBeenCalledWith('screen'))
    expect(row().textContent).not.toContain(KEEP_AWAKE)
    stem.finish(new Blob(['a']))
    await waitFor(() => expect(lock.released).toEqual([1]))
  })

  // v1.4.27-fix, item 5 (revisão do baixar, M1): no iPhone e no iPad com o app aberto pela tela de
  // início, o WebKit já concedeu a trava sem manter a tela acesa; ali a frase aparece mesmo com ela.
  describe('no iPhone e no iPad', () => {
    const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
    const realUA = navigator.userAgent
    const asIphone = (homeScreen: boolean) => {
      Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => IPHONE })
      Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => homeScreen })
    }
    afterEach(() => {
      Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => realUA })
      Reflect.deleteProperty(navigator, 'standalone')
    })

    it('com o app aberto pela tela de início, a frase aparece também com a trava concedida', async () => {
      touch(true)
      asIphone(true)
      const lock = fakeLock()
      db.fetchStems.mockResolvedValue([STEM])
      heldStem()
      await openLibrary()
      fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
      await waitFor(() => expect(lock.request).toHaveBeenCalledWith('screen'))
      await waitFor(() => expect(within(row()).getByRole('status').textContent).toContain(KEEP_AWAKE))
    })

    it('no Safari (fora da tela de início), com a trava concedida, sem a frase', async () => {
      touch(true)
      asIphone(false)
      const lock = fakeLock()
      db.fetchStems.mockResolvedValue([STEM])
      heldStem()
      await openLibrary()
      fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
      await waitFor(() => expect(lock.request).toHaveBeenCalledWith('screen'))
      await new Promise((r) => setTimeout(r, 0))
      expect(row().textContent).not.toContain(KEEP_AWAKE)
    })
  })

  it('com a trava: solta no Cancelar e na falha', async () => {
    touch(true)
    const lock = fakeLock()
    db.fetchStems.mockResolvedValue([STEM])
    heldStem()
    await openLibrary()
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    await waitFor(() => expect(lock.request).toHaveBeenCalledTimes(1))
    fireEvent.click(within(row()).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(lock.released).toEqual([1]))

    const stem = heldStem()
    fireEvent.click(await within(row()).findByRole('button', { name: /IMPORTAR/ }))
    await waitFor(() => expect(lock.request).toHaveBeenCalledTimes(2))
    const { StemDownloadError } = await import('../lib/stemDownload')
    stem.fail(new StemDownloadError('HTTP 404', false, 404))
    await seenNotice('Não deu pra baixar a música. Confira a internet e tente de novo.')
    await waitFor(() => expect(lock.released).toEqual([1, 2]))
  })
})

// v1.4.27, item 6 (revisão da v1.4.26, M1): a música baixada vai pro palco e a linha fica
// "Preparando as multitracks (3 de 9)..." enquanto o motor decodifica. ADICIONADA e a frase do fim
// só aparecem quando ela abriu; quando não abriu, o IMPORTAR (ou o ABRIR) volta e a frase diz isso.
describe('Biblioteca: ADICIONADA só quando a música abriu (v1.4.27, item 6)', () => {
  const NOT_OPENED = 'A música não abriu neste aparelho. Tente de novo.'
  type Progress = (done: number, total: number) => void
  /** O palco abrindo: o teste manda o andamento e decide se abriu. */
  function stage() {
    let report!: Progress
    let settle!: (ok: boolean) => void
    const onDownload = vi.fn((...args: unknown[]) => {
      report = args[9] as Progress
      return new Promise<boolean>((r) => { settle = r })
    })
    return { onDownload, report: (d: number, t: number) => report(d, t), settle: (ok: boolean) => settle(ok) }
  }
  beforeEach(() => {
    db.fetchStems.mockResolvedValue([STEM])
    db.downloadStem.mockResolvedValue(new Blob(['a']))
  })

  it('enquanto prepara: a frase com o andamento, sem ADICIONADA, sem IMPORTAR e sem Cancelar; ADICIONADA quando abre', async () => {
    const s = stage()
    await openLibrary(s.onDownload)
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    await waitFor(() => expect(s.onDownload).toHaveBeenCalledTimes(1))
    act(() => { s.report(3, 9) })
    await waitFor(() => expect(row().textContent).toContain('Preparando as multitracks (3 de 9)...'))
    expect(within(row()).queryByText('ADICIONADA')).toBeNull()
    expect(within(row()).queryByRole('button', { name: /IMPORTAR|ABRIR|Cancelar/ })).toBeNull()
    await act(async () => { s.settle(true) })
    expect(within(row()).getByText('ADICIONADA')).toBeTruthy()
    expect(within(library()).queryByRole('alert')).toBeNull()
  })

  it('a música que ficou no aparelho e não abre: sem ADICIONADA, o ABRIR aparece e "A música não abriu neste aparelho. Tente de novo." no alto', async () => {
    const s = stage()
    await openLibrary(s.onDownload)
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    await waitFor(() => expect(s.onDownload).toHaveBeenCalledTimes(1))
    await act(async () => { s.settle(false) })
    await seenNotice(NOT_OPENED)
    expect(within(row()).queryByText('ADICIONADA')).toBeNull()
    expect(within(row()).getByRole('button', { name: /ABRIR/ })).toBeTruthy()
  })

  it('a que não ficou guardada e nem abriu: o IMPORTAR volta, só com a frase de que não abriu', async () => {
    db.putPartialStem.mockResolvedValue(false)
    const onDownload = vi.fn(async () => false)
    await openLibrary(onDownload)
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    await seenNotice(NOT_OPENED)
    expect(within(row()).getByRole('button', { name: /IMPORTAR/ })).toBeTruthy()
    expect(within(row()).queryByText('ADICIONADA')).toBeNull()
    expect(onDownload.mock.calls[0]).toHaveLength(10)
  })

  // T5 (faixas juntas por família): no aparelho com pouca memória, a música grande demais não entra, e
  // o palco devolve a frase dela, que aparece no lugar da de sempre.
  it('a música grande demais pro aparelho: a frase que o palco devolve, e o IMPORTAR volta', async () => {
    const TOO_BIG = 'Essa música é grande demais pra este aparelho. No computador ela abre normal.'
    const onDownload = vi.fn(async () => TOO_BIG)
    await openLibrary(onDownload)
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    await seenNotice(TOO_BIG)
    expect(within(library()).queryByText(NOT_OPENED)).toBeNull()
    expect(within(row()).queryByText('ADICIONADA')).toBeNull()
    expect(within(row()).getByRole('button', { name: /IMPORTAR|ABRIR/ })).toBeTruthy()
  })

  it('o onDownload que lança vira "não abriu" (nada de rejeição solta)', async () => {
    db.putPartialStem.mockResolvedValue(false)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onDownload = vi.fn(async () => { throw new Error('o palco quebrou (teste)') })
    await openLibrary(onDownload)
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    await seenNotice(NOT_OPENED)
    expect(within(row()).getByRole('button', { name: /IMPORTAR/ })).toBeTruthy()
    errors.mockRestore()
  })

  // v1.4.27-fix, item 9 (revisão do baixar, M5): a falha do aparelho não culpa a internet.
  it('a faixa gravada que não volta do aparelho: "A música não abriu neste aparelho. Tente de novo.", não a frase da internet', async () => {
    db.finishPartialSong.mockResolvedValue(false)
    db.readPartialStem.mockResolvedValue(null)
    const onDownload = vi.fn(async () => true)
    await openLibrary(onDownload)
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    await seenNotice(NOT_OPENED)
    expect(onDownload).not.toHaveBeenCalled()
    expect(within(row()).getByRole('button', { name: /IMPORTAR/ })).toBeTruthy()
  })

  it('a música do aparelho (ABRIR) que não abre: o ABRIR volta, com a frase', async () => {
    db.getCachedSongIds.mockResolvedValue(new Set(['s1']))
    db.isSongCached.mockResolvedValue(true)
    const onDownload = vi.fn(async () => false)
    await openLibrary(onDownload)
    fireEvent.click(await within(row()).findByRole('button', { name: /ABRIR/ }))
    await seenNotice(NOT_OPENED)
    expect(within(row()).getByRole('button', { name: /ABRIR/ })).toBeTruthy()
    expect(within(row()).queryByText('ADICIONADA')).toBeNull()
  })

  it('a tela fica presa acesa também enquanto prepara, e solta quando a música abre', async () => {
    const released = vi.fn()
    const request = vi.fn(async () => ({ released: false, release: async () => { released() }, addEventListener() {} }))
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
    try {
      const s = stage()
      await openLibrary(s.onDownload)
      fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
      await waitFor(() => expect(s.onDownload).toHaveBeenCalledTimes(1))
      await new Promise((r) => setTimeout(r, 0))
      expect(request).toHaveBeenCalled()
      expect(released).not.toHaveBeenCalled()
      await act(async () => { s.settle(true) })
      await waitFor(() => expect(released).toHaveBeenCalledTimes(1))
    } finally {
      Reflect.deleteProperty(navigator, 'wakeLock')
    }
  })
})

// v1.4.27-fix, item 14 (fora do escopo da revisão do baixar, entrou): tirar a música no meio fazia ela
// entrar no palco com faixas faltando. A lixeira da linha some enquanto ela baixa, grava ou prepara.
describe('Biblioteca: a lixeira some enquanto a música baixa, grava ou prepara (v1.4.27-fix, item 14)', () => {
  it('admin: o "Excluir da Nuvem" some baixando e preparando, e volta quando a música abre', async () => {
    auth.isAdmin = true
    db.fetchStems.mockResolvedValue([STEM])
    let finish!: (b: Blob) => void
    db.downloadStem.mockImplementation(() => new Promise<Blob>((r) => { finish = r }))
    let settle!: (ok: boolean) => void
    const onDownload = vi.fn(() => new Promise<boolean>((r) => { settle = r }))
    await openLibrary(onDownload)
    const trash = () => within(row()).queryByRole('button', { name: 'Excluir da Nuvem' })
    expect(trash()).toBeTruthy()
    fireEvent.click(within(row()).getByRole('button', { name: /IMPORTAR/ }))
    await within(row()).findByRole('button', { name: 'Cancelar' })
    expect(trash()).toBeNull()
    await act(async () => { finish(new Blob(['a'])) })
    await waitFor(() => expect(onDownload).toHaveBeenCalledTimes(1))
    expect(trash()).toBeNull()
    await act(async () => { settle(true) })
    expect(within(row()).getByText('ADICIONADA')).toBeTruthy()
    expect(trash()).toBeTruthy()
  })

  it('a música do aparelho: o "Tirar deste aparelho" some enquanto ela prepara (ABRIR)', async () => {
    db.getCachedSongIds.mockResolvedValue(new Set(['s1']))
    db.isSongCached.mockResolvedValue(true)
    let settle!: (ok: boolean) => void
    const onDownload = vi.fn(() => new Promise<boolean>((r) => { settle = r }))
    await openLibrary(onDownload)
    const trash = () => within(row()).queryByRole('button', { name: 'Tirar deste aparelho' })
    expect(await within(row()).findByRole('button', { name: 'Tirar deste aparelho' })).toBeTruthy()
    fireEvent.click(within(row()).getByRole('button', { name: /ABRIR/ }))
    await waitFor(() => expect(onDownload).toHaveBeenCalledTimes(1))
    expect(trash()).toBeNull()
    await act(async () => { settle(false) })
    expect(trash()).toBeTruthy()
  })
})

