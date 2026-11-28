// O baixar das faixas da Biblioteca (v1.4.27): a fila contínua (item 1) e o prazo e as novas
// tentativas de cada faixa (item 2).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { STEM_IDLE_MS, STEM_RETRY_DELAYS_MS, StemDownloadError, downloadStem, fetchStemOnce, isAbortError, isRetryableStatus, runQueue, withRetries } from './stemDownload'

const tick = () => new Promise((r) => setTimeout(r, 0))

/** Uma tarefa por item que fica rodando até o teste soltar; o sinal abortado solta com erro. */
function heldTasks() {
  const running = new Map<number, { done(): void; fail(e: unknown): void; signal: AbortSignal }>()
  const started: number[] = []
  const task = (i: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
    started.push(i)
    running.set(i, { done: resolve, fail: reject, signal })
    signal.addEventListener('abort', () => reject(new DOMException('parou', 'AbortError')))
  })
  return { running, started, task }
}

describe('runQueue (item 1)', () => {
  it('até o limite ao mesmo tempo, e a próxima entra quando qualquer uma termina', async () => {
    const t = heldTasks()
    const all = runQueue([0, 1, 2, 3, 4, 5], 4, t.task)
    await tick()
    expect(t.started).toEqual([0, 1, 2, 3])
    t.running.get(2)!.done()
    await tick()
    expect(t.started).toEqual([0, 1, 2, 3, 4])
    for (const i of [0, 1, 3, 4]) t.running.get(i)!.done()
    await tick()
    t.running.get(5)!.done()
    await expect(all).resolves.toBeUndefined()
  })

  it('a primeira falha aborta as que rodam, nenhuma outra começa e a fila lança essa falha', async () => {
    const t = heldTasks()
    const all = runQueue([0, 1, 2, 3, 4, 5], 4, t.task)
    await tick()
    const boom = new Error('faixa 1 não existe')
    t.running.get(1)!.fail(boom)
    await expect(all).rejects.toBe(boom)
    for (const i of [0, 2, 3]) expect(t.running.get(i)!.signal.aborted).toBe(true)
    expect(t.started).toEqual([0, 1, 2, 3])
  })

  it('o Cancelar de fora para tudo e vira o erro do cancelar, nunca uma falha', async () => {
    const t = heldTasks()
    const person = new AbortController()
    const all = runQueue([0, 1, 2, 3, 4], 4, t.task, person.signal)
    await tick()
    person.abort()
    const err = await all.catch((e: unknown) => e)
    expect(isAbortError(err)).toBe(true)
    expect(t.started).toEqual([0, 1, 2, 3])
  })

  it('já cancelado não começa nada; lista vazia termina na hora', async () => {
    const t = heldTasks()
    const person = new AbortController()
    person.abort()
    expect(isAbortError(await runQueue([0, 1], 4, t.task, person.signal).catch((e: unknown) => e))).toBe(true)
    expect(t.started).toEqual([])
    await expect(runQueue([], 4, t.task)).resolves.toBeUndefined()
  })
})

// ---------- Item 2: prazo de inatividade e novas tentativas por faixa ----------

/** Um corpo que o teste vai mandando aos pedaços (e que não escuta o sinal, como um navegador teimoso). */
function controlledBody() {
  let ctrl!: ReadableStreamDefaultController<Uint8Array>
  const stream = new ReadableStream<Uint8Array>({ start(c) { ctrl = c } })
  return {
    response: (status = 200) => new Response(stream, { status, headers: { 'content-type': 'audio/mpeg' } }),
    push: (n: number) => ctrl.enqueue(new Uint8Array(n).fill(1)),
    close: () => ctrl.close(),
    fail: (e: unknown) => ctrl.error(e),
  }
}
const okBody = (n: number) => new Response(new Uint8Array(n).fill(7), { status: 200, headers: { 'content-type': 'audio/mpeg' } })
const status = (s: number) => new Response('erro', { status: s })

afterEach(() => { vi.useRealTimers() })

describe('o prazo e as novas tentativas de cada faixa (item 2)', () => {
  it('os valores do roteiro: 30 s sem byte, até 2 novas tentativas com 2 s e 5 s', () => {
    expect(STEM_IDLE_MS).toBe(30_000)
    expect(STEM_RETRY_DELAYS_MS).toEqual([2_000, 5_000])
  })

  it('repete em 408, 429 e 5xx; os outros 4xx são definitivos', () => {
    for (const s of [408, 429, 500, 502, 503, 504]) expect(isRetryableStatus(s)).toBe(true)
    for (const s of [400, 401, 403, 404, 410]) expect(isRetryableStatus(s)).toBe(false)
  })

  it('uma tentativa junta os pedaços num arquivo só, com o tipo da resposta e os bytes contados', async () => {
    const body = controlledBody()
    const seen: number[] = []
    const got = fetchStemOnce('https://r2/a.mp3', { fetchImpl: async () => body.response(), onBytes: (n) => seen.push(n) })
    body.push(3)
    body.push(5)
    body.close()
    const blob = await got
    expect(blob.size).toBe(8)
    expect(blob.type).toBe('audio/mpeg')
    expect(seen).toEqual([3, 8])
  })

  it('30 s sem chegar nenhum byte param a tentativa; cada pedaço que chega recomeça o prazo', async () => {
    vi.useFakeTimers()
    const body = controlledBody()
    const fetchImpl = vi.fn(async () => body.response())
    const got = fetchStemOnce('https://r2/a.mp3', { fetchImpl }).catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(20_000)
    body.push(10)
    // 20 s + 29 s: o pedaço dos 20 s recomeçou o prazo, a tentativa continua.
    await vi.advanceTimersByTimeAsync(29_000)
    let settled = false
    void got.then(() => { settled = true })
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1_000)
    const err = await got
    expect(err).toBeInstanceOf(StemDownloadError)
    expect((err as StemDownloadError).retry).toBe(true)
  })

  it('o prazo vale também esperando a resposta do servidor', async () => {
    vi.useFakeTimers()
    const fetchImpl = vi.fn(() => new Promise<Response>(() => {}))
    const got = fetchStemOnce('https://r2/a.mp3', { fetchImpl }).catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(await got).toBeInstanceOf(StemDownloadError)
  })

  it('a rede que cai: até 2 novas tentativas, depois de 2 s e de 5 s, e a 3ª falha é definitiva', async () => {
    vi.useFakeTimers()
    const fetchImpl = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    const got = downloadStem('https://r2/a.mp3', { fetchImpl }).catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1_999)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(4_999)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    const err = await got
    expect(err).toBeInstanceOf(StemDownloadError)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  it('o prazo esgotado também ganha nova tentativa, e a que dá certo entrega a faixa', async () => {
    vi.useFakeTimers()
    const fetchImpl = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>(() => {}))
      .mockImplementationOnce(async () => okBody(4))
    const got = downloadStem('https://r2/a.mp3', { fetchImpl })
    await vi.advanceTimersByTimeAsync(30_000 + 2_000)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect((await got).size).toBe(4)
  })

  it('HTTP 408, 429 e 5xx repetem; 404 (e outro 4xx) falha na hora, sem nova tentativa', async () => {
    vi.useFakeTimers()
    for (const s of [408, 429, 503]) {
      const fetchImpl = vi.fn().mockResolvedValueOnce(status(s)).mockResolvedValueOnce(okBody(2))
      const got = downloadStem('https://r2/a.mp3', { fetchImpl })
      await vi.advanceTimersByTimeAsync(2_000)
      expect((await got).size).toBe(2)
      expect(fetchImpl).toHaveBeenCalledTimes(2)
    }
    for (const s of [403, 404]) {
      const fetchImpl = vi.fn().mockResolvedValue(status(s))
      const err = await downloadStem('https://r2/a.mp3', { fetchImpl }).catch((e: unknown) => e)
      expect(err).toBeInstanceOf(StemDownloadError)
      expect((err as StemDownloadError).retry).toBe(false)
      expect((err as StemDownloadError).status).toBe(s)
      await vi.advanceTimersByTimeAsync(10_000)
      expect(fetchImpl).toHaveBeenCalledTimes(1)
    }
  })

  it('o Cancelar nunca vira nova tentativa: nem no meio da faixa, nem na espera entre as tentativas', async () => {
    vi.useFakeTimers()
    const body = controlledBody()
    const person = new AbortController()
    const fetchImpl = vi.fn(async () => body.response())
    const during = downloadStem('https://r2/a.mp3', { fetchImpl, signal: person.signal }).catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(0)
    body.push(5)
    person.abort()
    expect(isAbortError(await during)).toBe(true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    const again = new AbortController()
    const failing = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    const waiting = downloadStem('https://r2/a.mp3', { fetchImpl: failing, signal: again.signal }).catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(1_000)
    again.abort()
    expect(isAbortError(await waiting)).toBe(true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(failing).toHaveBeenCalledTimes(1)
  })

  it('o número de bytes não volta pra trás numa nova tentativa: conta o que chegou na tentativa atual', async () => {
    vi.useFakeTimers()
    const first = controlledBody()
    const second = controlledBody()
    const fetchImpl = vi.fn().mockResolvedValueOnce(first.response()).mockResolvedValueOnce(second.response())
    const seen: number[] = []
    const got = downloadStem('https://r2/a.mp3', { fetchImpl, onProgress: (n) => seen.push(n) })
    await vi.advanceTimersByTimeAsync(0)
    first.push(100)
    first.push(100)
    first.push(100)
    await vi.advanceTimersByTimeAsync(0)
    first.fail(new TypeError('network error'))
    await vi.advanceTimersByTimeAsync(2_000)
    for (let i = 0; i < 4; i++) second.push(100)
    second.close()
    expect((await got).size).toBe(400)
    // 100, 200, 300 na primeira; na segunda, nada até passar de 300, e aí 400 (os 100 e 200 dela não aparecem).
    expect(seen).toEqual([100, 200, 300, 400])
  })
})

// v1.4.27-fix, item 13: a lista das faixas repete como as faixas (2 novas tentativas, 2 s e 5 s).
describe('withRetries (v1.4.27-fix, item 13)', () => {
  const flaky = (fails: number, err: unknown = new Error('rede')) => {
    let n = 0
    return vi.fn(async () => { if (n++ < fails) throw err; return 'ok' })
  }

  it('repete depois de 2 s e de 5 s enquanto vale repetir, e devolve quando dá certo', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const attempt = flaky(2)
    const got = withRetries(attempt, { retryable: () => true })
    await vi.advanceTimersByTimeAsync(0)
    expect(attempt).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(attempt).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(attempt).toHaveBeenCalledTimes(3)
    expect(await got).toBe('ok')
  })

  it('a 3ª falha é definitiva; o erro que não vale repetir falha na hora', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const always = flaky(9)
    const got = withRetries(always, { retryable: () => true }).catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(7_000)
    expect((await got as Error).message).toBe('rede')
    expect(always).toHaveBeenCalledTimes(3)
    const once = flaky(9)
    await expect(withRetries(once, { retryable: () => false })).rejects.toThrow('rede')
    expect(once).toHaveBeenCalledTimes(1)
  })

  it('o Cancelar na espera para na hora, sem nova tentativa', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const person = new AbortController()
    const attempt = flaky(9)
    const got = withRetries(attempt, { retryable: () => true, signal: person.signal }).catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(1_000)
    person.abort()
    expect(isAbortError(await got)).toBe(true)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(attempt).toHaveBeenCalledTimes(1)
  })
})

