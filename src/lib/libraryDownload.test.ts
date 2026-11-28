// O baixar de uma música da Biblioteca direto pro aparelho (v1.4.27, item 3), com o aparelho de
// verdade (offlineCache) sobre um IndexedDB em memória; só o pedido de cada faixa é simulado.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CloudSong, CloudStem } from './supabase'

const mem = vi.hoisted(() => ({
  db: new Map<string, unknown>(), failSet: null as RegExp | null, writes: [] as string[],
  // A primeira leitura (ou gravação, ou apagar) da chave escolhida fica segurada até o teste soltar
  // (as corridas da v1.4.27-fix); `log` guarda a ordem das gravações e dos apagar que chegam ao disco.
  getHold: null as { key: string; until: Promise<void> } | null,
  setHold: null as { key: string; until: Promise<void> } | null,
  delHold: null as { key: string; until: Promise<void> } | null,
  log: [] as string[],
}))
vi.mock('idb-keyval', () => ({
  get: async (k: string) => {
    const hold = mem.getHold
    if (hold && hold.key === k) {
      mem.getHold = null
      await hold.until
    }
    return mem.db.get(k)
  },
  set: async (k: string, v: unknown) => {
    mem.writes.push(k)
    const hold = mem.setHold
    if (hold && hold.key === k) {
      mem.setHold = null
      await hold.until
    }
    if (mem.failSet?.test(k)) throw new DOMException('cota estourada (teste)', 'QuotaExceededError')
    mem.db.set(k, v)
    mem.log.push(`set ${k}`)
  },
  del: async (k: string) => {
    const hold = mem.delHold
    if (hold && hold.key === k) {
      mem.delHold = null
      await hold.until
    }
    mem.db.delete(k)
    mem.log.push(`del ${k}`)
  },
  keys: async () => [...mem.db.keys()],
}))
vi.mock('./supabase', () => ({}))
const net = vi.hoisted(() => ({ downloadStem: vi.fn(), fetchStemOnce: vi.fn() }))
vi.mock('./stemDownload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./stemDownload')>()), downloadStem: net.downloadStem, fetchStemOnce: net.fetchStemOnce,
}))

const { StemDownloadError, isAbortError } = await import('./stemDownload')
const { downloadSongToDevice } = await import('./libraryDownload')
const { getCachedStem, isSongCached } = await import('./offlineCache')

const SONG = { id: 's1', name: 'Fé', artist: 'Ministério', key: 'G', bpm: 72, cover_url: 'https://r2/capa.png', markers: null, created_at: '' } as unknown as CloudSong
const stem = (id: string): CloudStem => ({ id, song_id: 's1', name: `Faixa ${id}`, file_url: `https://r2/${id}.mp3`, order: 0 })
const STEMS = ['a', 'b', 'c', 'd'].map(stem)
const stemKey = (i: number) => `playback-studio:song:s1:stem:${i}`
const PARTIAL = 'playback-studio:song-partial:s1'
const INDEX = 'playback-studio:song:s1'
const audio = (id: string) => new Blob([`audio-${id}`], { type: 'audio/mpeg' })
const tick = () => new Promise((r) => setTimeout(r, 0))

/** Cada faixa fica descendo até o teste soltar; o sinal abortado para com o erro do cancelar. */
function heldNet() {
  const held = new Map<string, { resolve(b: Blob): void; reject(e: unknown): void }>()
  net.downloadStem.mockImplementation((url: string, o: { signal: AbortSignal }) => new Promise<Blob>((resolve, reject) => {
    held.set(url.split('/').pop()!.replace('.mp3', ''), { resolve, reject })
    o.signal.addEventListener('abort', () => reject(new DOMException('parou', 'AbortError')))
  }))
  return held
}
const instant = () => net.downloadStem.mockImplementation(async (url: string) => audio(url.split('/').pop()!.replace('.mp3', '')))
const urlsAsked = () => net.downloadStem.mock.calls.map((c) => String(c[0]).split('/').pop()!.replace('.mp3', ''))

function run(over: { song?: CloudSong | undefined; signal?: AbortSignal } = {}) {
  const progress: { bytes: number; done: number; total: number }[] = []
  const saving = vi.fn()
  const result = downloadSongToDevice({
    songId: 's1', song: 'song' in over ? over.song : SONG, stems: STEMS, signal: over.signal ?? new AbortController().signal,
    onProgress: (p) => progress.push(p), onSaving: saving,
  })
  return { result, progress, saving }
}

beforeEach(() => {
  mem.db.clear()
  mem.failSet = null
  mem.getHold = null
  mem.setHold = null
  mem.delHold = null
  mem.log.length = 0
  mem.writes.length = 0
  net.downloadStem.mockReset()
  net.fetchStemOnce.mockReset()
  net.fetchStemOnce.mockResolvedValue(new Blob(['capa'], { type: 'image/png' }))
})

describe('cada faixa vai pro aparelho assim que chega (item 3)', () => {
  it('a faixa que chega já está gravada, com o registro parcial; o índice só no fim, com todas e a capa', async () => {
    const held = heldNet()
    const r = run()
    await tick()
    expect(mem.db.get(PARTIAL)).toMatchObject({ songId: 's1', stems: STEMS.map((s) => ({ id: s.id, name: `${s.name}.mp3` })) })
    held.get('b')!.resolve(audio('b'))
    await tick()
    expect(mem.db.has(stemKey(1))).toBe(true)
    expect(mem.db.has(INDEX)).toBe(false)
    expect(await isSongCached('s1')).toBe(false)
    for (const id of ['a', 'c', 'd']) held.get(id)!.resolve(audio(id))
    expect(await r.result).toEqual({ kind: 'device' })
    expect(r.saving).toHaveBeenCalledTimes(1)
    expect(mem.db.has(INDEX)).toBe(true)
    expect(mem.db.has(PARTIAL)).toBe(false)
    expect((await getCachedStem('s1', 2))?.name).toBe('Faixa c.mp3')
    // A música abre do aparelho: nenhuma faixa volta pra memória.
    expect(r.progress.at(-1)).toEqual({ bytes: expect.any(Number), done: 4, total: 4 })
  })

  it('a falha definitiva deixa o parcial; o próximo IMPORTAR reaproveita as gravadas (mesma id e posição) e só baixa as que faltam', async () => {
    const held = heldNet()
    const first = run()
    await tick()
    held.get('a')!.resolve(audio('a'))
    held.get('b')!.resolve(audio('b'))
    await tick()
    held.get('c')!.reject(new StemDownloadError('HTTP 404', false, 404))
    await expect(first.result).rejects.toBeInstanceOf(StemDownloadError)
    expect(mem.db.has(PARTIAL)).toBe(true)
    expect([stemKey(0), stemKey(1)].every((k) => mem.db.has(k))).toBe(true)

    net.downloadStem.mockReset()
    instant()
    const again = run()
    expect(await again.result).toEqual({ kind: 'device' })
    expect(urlsAsked()).toEqual(['c', 'd'])
    // Começa contando as duas que já estavam no aparelho.
    expect(again.progress[0]).toMatchObject({ done: 2, total: 4 })
    expect(again.progress[0].bytes).toBe(audio('a').size + audio('b').size)
  })

  it('depois de recarregar (ou do app fechado) no meio, o IMPORTAR também reaproveita o que já tinha descido', async () => {
    const held = heldNet()
    const dead = new AbortController()
    void run({ signal: dead.signal }).result.catch(() => {})
    await tick()
    held.get('d')!.resolve(audio('d'))
    await tick()
    // A aba morreu aqui: o baixar de antes nunca termina. A Biblioteca abre de novo e a pessoa toca em IMPORTAR.
    net.downloadStem.mockReset()
    instant()
    expect(await run().result).toEqual({ kind: 'device' })
    expect(urlsAsked()).toEqual(['a', 'b', 'c'])
    // Solta o baixar "morto" no fim, pra marca de quem baixa agora (v1.4.27-fix) não passar pros outros testes.
    dead.abort()
    await tick()
  })

  it('o Cancelar da pessoa apaga as faixas parciais e o registro daquela música', async () => {
    const held = heldNet()
    const person = new AbortController()
    const r = run({ signal: person.signal })
    await tick()
    held.get('a')!.resolve(audio('a'))
    await tick()
    expect(mem.db.has(stemKey(0))).toBe(true)
    person.abort()
    expect(isAbortError(await r.result.catch((e: unknown) => e))).toBe(true)
    // O apagar corre sozinho depois do Cancelar (v1.4.27-fix, item 10).
    await vi.waitFor(() => expect([...mem.db.keys()]).toEqual([]))
  })

  it('o Cancelar durante o guardar no fim não deixa a música no aparelho', async () => {
    instant()
    const person = new AbortController()
    net.fetchStemOnce.mockImplementation((_url: string, o: { signal: AbortSignal }) => new Promise((_resolve, reject) => {
      o.signal.addEventListener('abort', () => reject(new DOMException('parou', 'AbortError')))
    }))
    const r = run({ signal: person.signal })
    await vi.waitFor(() => expect(r.saving).toHaveBeenCalled())
    person.abort()
    expect(isAbortError(await r.result.catch((e: unknown) => e))).toBe(true)
    await vi.waitFor(() => expect([...mem.db.keys()]).toEqual([]))
  })

  it('a capa que não vem não segura a música: ela fica no aparelho sem capa', async () => {
    instant()
    net.fetchStemOnce.mockRejectedValue(new StemDownloadError('Nenhum byte em 30 s', true))
    expect(await run().result).toEqual({ kind: 'device' })
    expect((mem.db.get(INDEX) as { coverBlob: unknown }).coverBlob).toBeNull()
  })

  it('o aparelho enche no meio: as que faltam ficam na memória e a música abre da memória, com as gravadas lidas de volta e o parcial apagado', async () => {
    const held = heldNet()
    const r = run()
    await tick()
    held.get('a')!.resolve(audio('a'))
    held.get('b')!.resolve(audio('b'))
    await tick()
    // A terceira a chegar (c) não cabe mais no aparelho.
    mem.failSet = /:stem:2$/
    held.get('c')!.resolve(audio('c'))
    await tick()
    mem.failSet = null
    held.get('d')!.resolve(audio('d'))
    const out = await r.result
    expect(out.kind).toBe('memory')
    const files = (out as { files: File[] }).files
    expect(files.map((f) => f.name)).toEqual(['Faixa a.mp3', 'Faixa b.mp3', 'Faixa c.mp3', 'Faixa d.mp3'])
    expect(await Promise.all(files.map((f) => f.text()))).toEqual(['audio-a', 'audio-b', 'audio-c', 'audio-d'])
    // Depois da falha, a d nem tentou gravar.
    expect(mem.writes.filter((k) => k === stemKey(3))).toEqual([])
    expect([...mem.db.keys()]).toEqual([])
    expect(r.saving).not.toHaveBeenCalled()
  })

  it('sem a música na lista (o índice precisa dela), nada vai pro aparelho e ela abre da memória', async () => {
    instant()
    const out = await run({ song: undefined }).result
    expect(out.kind).toBe('memory')
    expect((out as { files: File[] }).files).toHaveLength(4)
    expect(mem.writes).toEqual([])
  })
})

// v1.4.27-fix, item 8 (revisão do baixar, M4): a limpeza dos 7 dias e um IMPORTAR da mesma música não
// esperavam uma pela outra; a limpeza que já tinha lido o parcial velho apagava as faixas do baixar novo.
describe('a limpeza dos 7 dias e a música baixando agora (v1.4.27-fix, item 8)', () => {
  const OLD = () => Date.now() - 8 * 24 * 60 * 60 * 1000
  const seedOldPartial = () => {
    mem.db.set(PARTIAL, { songId: 's1', stems: STEMS.map((s) => ({ id: s.id, name: `${s.name}.mp3` })), savedAt: OLD() })
    mem.db.set(stemKey(0), audio('a'))
  }

  it('a limpeza que já tinha lido o parcial velho confere de novo antes de apagar e deixa o baixar novo em paz', async () => {
    const { sweepOldPartialSongs } = await import('./offlineCache')
    seedOldPartial()
    // A limpeza para logo antes de apagar (lendo se a música tem índice)...
    let release!: () => void
    mem.getHold = { key: INDEX, until: new Promise<void>((r) => { release = r }) }
    const sweep = sweepOldPartialSongs(Date.now())
    await tick()
    // ...e a pessoa toca em IMPORTAR na mesma música (a primeira faixa vem do aparelho).
    const held = heldNet()
    const r = run()
    await tick()
    release()
    await sweep
    for (const id of ['b', 'c', 'd']) held.get(id)!.resolve(audio(id))
    expect(await r.result).toEqual({ kind: 'device' })
    expect(urlsAsked()).toEqual(['b', 'c', 'd'])
    expect((await getCachedStem('s1', 0))?.name).toBe('Faixa a.mp3')
  })

  it('a limpeza chamada no meio do baixar pula a música; depois do fim (aqui, uma falha), ela volta a valer', async () => {
    const { sweepOldPartialSongs } = await import('./offlineCache')
    const held = heldNet()
    const first = run()
    await tick()
    // O registro do baixar em andamento envelhecido à mão: mesmo assim a limpeza não mexe nele.
    mem.db.set(PARTIAL, { ...(mem.db.get(PARTIAL) as object), savedAt: OLD() })
    held.get('a')!.resolve(audio('a'))
    await tick()
    await sweepOldPartialSongs(Date.now())
    expect(mem.db.has(PARTIAL)).toBe(true)
    expect(mem.db.has(stemKey(0))).toBe(true)
    held.get('b')!.reject(new StemDownloadError('HTTP 404', false, 404))
    await expect(first.result).rejects.toBeInstanceOf(StemDownloadError)
    // O baixar acabou: o parcial dele (velho) sai na próxima limpeza.
    mem.db.set(PARTIAL, { ...(mem.db.get(PARTIAL) as object), savedAt: OLD() })
    await sweepOldPartialSongs(Date.now())
    expect(mem.db.has(PARTIAL)).toBe(false)
    expect(mem.db.has(stemKey(0))).toBe(false)
  })
})

// v1.4.27-fix, item 9 (revisão do baixar, M5): a falha do aparelho (a faixa gravada que não volta na
// leitura) aparecia como falha da internet. Agora tem erro próprio.
describe('a falha do aparelho no baixar (v1.4.27-fix, item 9)', () => {
  it('a faixa gravada que não volta na leitura lança o erro do aparelho, não o da rede', async () => {
    const { DeviceStorageError } = await import('./libraryDownload')
    const held = heldNet()
    const r = run()
    await tick()
    held.get('a')!.resolve(audio('a'))
    await tick()
    // O aparelho encheu: a b em diante ficam na memória, e a a (gravada) sumiu antes de voltar.
    mem.failSet = /:stem:1$/
    held.get('b')!.resolve(audio('b'))
    await tick()
    mem.failSet = null
    mem.db.delete(stemKey(0))
    held.get('c')!.resolve(audio('c'))
    held.get('d')!.resolve(audio('d'))
    const err = await r.result.catch((e: unknown) => e)
    expect(err).toBeInstanceOf(DeviceStorageError)
    expect(err).not.toBeInstanceOf(StemDownloadError)
    expect([...mem.db.keys()]).toEqual([])
  })
})

// v1.4.27-fix, item 16 (revisão do baixar, os testes que faltavam): o Cancelar com uma gravação no meio
// apaga depois de ela chegar ao disco, e o Cancelar depois de o índice gravado tira a música do aparelho.
describe('o Cancelar e o disco (v1.4.27-fix, item 16)', () => {
  const hold = () => {
    let release!: () => void
    const until = new Promise<void>((r) => { release = r })
    return { until, release: () => release() }
  }

  it('Cancelar com uma gravação no meio: a faixa que estava gravando sai do aparelho depois de chegar ao disco', async () => {
    const held = heldNet()
    const person = new AbortController()
    const write = hold()
    mem.setHold = { key: stemKey(0), until: write.until }
    const r = run({ signal: person.signal })
    await tick()
    held.get('a')!.resolve(audio('a'))
    await tick()
    person.abort()
    write.release()
    expect(isAbortError(await r.result.catch((e: unknown) => e))).toBe(true)
    await vi.waitFor(() => expect([...mem.db.keys()]).toEqual([]))
    expect(mem.log.indexOf(`del ${stemKey(0)}`)).toBeGreaterThan(mem.log.indexOf(`set ${stemKey(0)}`))
  })

  it('Cancelar depois de o índice gravado (no fim do guardar): a música sai do aparelho', async () => {
    instant()
    net.fetchStemOnce.mockResolvedValue(null)
    const person = new AbortController()
    // O guardar para no último passo (tirar o registro parcial), já com o índice gravado.
    const last = hold()
    mem.delHold = { key: PARTIAL, until: last.until }
    const r = run({ signal: person.signal })
    await vi.waitFor(() => expect(mem.db.has(INDEX)).toBe(true))
    person.abort()
    last.release()
    expect(isAbortError(await r.result.catch((e: unknown) => e))).toBe(true)
    await vi.waitFor(() => expect([...mem.db.keys()]).toEqual([]))
    expect(await isSongCached('s1')).toBe(false)
  })
})

// v1.4.27-fix, item 10 (revisão do baixar, M6): com o IndexedDB travado numa gravação, a fila não
// terminava: a linha ficava baixando e a tela presa acesa, e nem o Cancelar saía.
describe('a gravação que não responde (v1.4.27-fix, item 10)', () => {
  const never = new Promise<void>(() => {})

  it('o Cancelar não espera o disco: com a gravação parada, o baixar para na hora e o parcial sai depois do prazo', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const held = heldNet()
      const person = new AbortController()
      mem.setHold = { key: stemKey(0), until: never }
      const r = run({ signal: person.signal })
      await vi.advanceTimersByTimeAsync(0)
      held.get('a')!.resolve(audio('a'))
      await vi.advanceTimersByTimeAsync(0)
      person.abort()
      let out: unknown = 'preso'
      void r.result.catch((e: unknown) => { out = e })
      await vi.advanceTimersByTimeAsync(0)
      expect(isAbortError(out)).toBe(true)
      // O apagar espera a gravação parada (apaga depois de gravar), no máximo 30 s, e aí tira o parcial.
      expect(mem.db.has(PARTIAL)).toBe(true)
      await vi.advanceTimersByTimeAsync(30_000)
      expect(mem.db.has(PARTIAL)).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  // Atenção: aqui o IndexedDB simulado deixa a leitura de volta passar com a gravação da faixa 1 presa.
  // O do navegador não faz isso (faz uma operação depois da outra): com o disco travado de verdade, a
  // leitura e o apagar do parcial esperam a gravação presa e a linha para no fim do "Baixando" até o
  // Cancelar. O teste prova o prazo de 30 s e o caminho da memória do disco que só demora.
  it('a gravação que não responde em 30 s conta como disco cheio: a música abre da memória', async () => {
    const { STEM_WRITE_TIMEOUT_MS } = await import('./libraryDownload')
    expect(STEM_WRITE_TIMEOUT_MS).toBe(30_000)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      instant()
      mem.setHold = { key: stemKey(1), until: never }
      const r = run()
      await vi.advanceTimersByTimeAsync(29_000)
      let done = false
      void r.result.then(() => { done = true })
      await vi.advanceTimersByTimeAsync(0)
      expect(done).toBe(false)
      await vi.advanceTimersByTimeAsync(1_000)
      const out = await r.result
      expect(out.kind).toBe('memory')
      expect(await Promise.all((out as { files: File[] }).files.map((f) => f.text()))).toEqual(['audio-a', 'audio-b', 'audio-c', 'audio-d'])
      expect(mem.db.has(PARTIAL)).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

