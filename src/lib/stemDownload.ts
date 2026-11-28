// O baixar das faixas da Biblioteca na Nuvem (v1.4.27, relato do dono: no celular e no iPad "fica
// baixando devagar"). Aqui ficam a fila das faixas de uma música e o pedido de cada faixa, com o
// prazo de inatividade e as novas tentativas, fora do hook, pra dar pra testar.

/** Quantas faixas descem ao mesmo tempo. */
export const STEM_PARALLEL = 4
/** Sem chegar nenhum byte por este tempo, a tentativa daquela faixa para (item 2). */
export const STEM_IDLE_MS = 30_000
/** Até 2 novas tentativas (3 no total), com estas esperas antes de cada uma (item 2). */
export const STEM_RETRY_DELAYS_MS: readonly number[] = [2_000, 5_000]

/**
 * A faixa que não desceu. `retry`: vale tentar de novo (a rede, o prazo, HTTP 408, 429 e 5xx); os
 * outros 4xx são definitivos (a faixa não existe mais, o endereço não vale). `status`: o HTTP, quando houve.
 */
export class StemDownloadError extends Error {
  readonly retry: boolean
  readonly status: number | null
  constructor(message: string, retry: boolean, status: number | null = null) {
    super(message)
    this.name = 'StemDownloadError'
    this.retry = retry
    this.status = status
  }
}

/** Repete em 408 (o servidor cansou de esperar), 429 (pediu calma) e 5xx; o resto dos 4xx não. */
export function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500
}

/** O erro do cancelar (o mesmo nome que o fetch usa quando o sinal aborta). */
export function abortError(): DOMException {
  return new DOMException('Cancelado', 'AbortError')
}

export function isAbortError(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'AbortError'
}

/**
 * Fila contínua (item 1): roda `task` em cada item, até `limit` ao mesmo tempo, e o próximo começa
 * assim que um termina. Antes eram lotes fechados de 4: cada lote esperava a faixa mais lenta, a 9ª
 * descia sozinha e a falha do começo só aparecia no fim. Na primeira falha, o sinal que as outras
 * recebem aborta, nenhuma outra começa e, quando todas assentarem, a fila lança essa falha. O sinal
 * de fora (o Cancelar da pessoa) para tudo do mesmo jeito, e a fila lança o erro do cancelar.
 */
export async function runQueue<T>(
  items: readonly T[],
  limit: number,
  task: (item: T, signal: AbortSignal) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) throw abortError()
  const stop = new AbortController()
  const onAbort = () => stop.abort()
  signal?.addEventListener('abort', onAbort)
  const failures: unknown[] = []
  let next = 0
  const worker = async () => {
    while (failures.length === 0 && !stop.signal.aborted && next < items.length) {
      const item = items[next++]
      try {
        await task(item, stop.signal)
      } catch (e) {
        failures.push(e)
        stop.abort()
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker))
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
  // O Cancelar da pessoa vence: as faixas que pararam por ele nunca viram falha.
  if (signal?.aborted) throw abortError()
  if (failures.length > 0) throw failures[0]
}

export interface StemFetchOptions {
  /** O Cancelar da pessoa (ou a fila parando por outra faixa): nunca vira nova tentativa. */
  signal?: AbortSignal
  /** Os bytes que já chegaram nesta tentativa. */
  onBytes?(loaded: number): void
  idleMs?: number
  fetchImpl?: typeof fetch
}

/**
 * Uma tentativa de baixar a faixa. O prazo de inatividade (`idleMs`, 30 s) vale desde o pedido,
 * esperando a resposta, e recomeça a cada pedaço que chega; esgotado, a tentativa para com um erro
 * que vale repetir. O sinal abortado para na hora e lança o erro do cancelar, mesmo com um corpo que
 * não escuta o sinal. Os pedaços viram um buffer só no fim (com um Blob feito de muitos pedaços, o
 * IndexedDB de alguns navegadores falhava calado), com o tipo da resposta ou `audio/wav`.
 */
export async function fetchStemOnce(url: string, o: StemFetchOptions = {}): Promise<Blob> {
  if (o.signal?.aborted) throw abortError()
  const idleMs = o.idleMs ?? STEM_IDLE_MS
  const ctl = new AbortController()
  let idle = false
  let timer: ReturnType<typeof setTimeout> | null = null
  const arm = () => {
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => { idle = true; ctl.abort() }, idleMs)
  }
  const onAbort = () => ctl.abort()
  o.signal?.addEventListener('abort', onAbort)
  const stopped = new Promise<never>((_, reject) => {
    ctl.signal.addEventListener('abort', () => reject(abortError()), { once: true })
  })
  stopped.catch(() => { /* quem espera é a corrida abaixo */ })
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  try {
    arm()
    const res = await Promise.race([(o.fetchImpl ?? fetch)(url, { signal: ctl.signal }), stopped])
    if (!res.ok) throw new StemDownloadError(`HTTP ${res.status}`, isRetryableStatus(res.status), res.status)
    arm()
    const type = res.headers.get('content-type') || 'audio/wav'
    reader = res.body?.getReader() ?? null
    if (!reader) {
      // Sem leitura aos pedaços: o arquivo inteiro de uma vez, ainda dentro do prazo.
      const whole = await Promise.race([res.blob(), stopped])
      o.onBytes?.(whole.size)
      return new Blob([whole], { type: whole.type || type })
    }
    const chunks: Uint8Array[] = []
    let loaded = 0
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), stopped])
      if (done) break
      if (value && value.length > 0) {
        chunks.push(value)
        loaded += value.length
        arm()
        o.onBytes?.(loaded)
      }
    }
    reader = null
    const unified = new Uint8Array(loaded)
    let offset = 0
    for (const chunk of chunks) {
      unified.set(chunk, offset)
      offset += chunk.length
    }
    return new Blob([unified.buffer], { type })
  } catch (e) {
    if (o.signal?.aborted) throw abortError()
    if (idle) throw new StemDownloadError(`Nenhum byte em ${Math.round(idleMs / 1000)} s`, true)
    if (e instanceof StemDownloadError) throw e
    // O pedido que não saiu ou a conexão que caiu no meio: a rede, vale tentar de novo.
    throw new StemDownloadError(e instanceof Error ? e.message : String(e), true)
  } finally {
    if (timer !== null) clearTimeout(timer)
    o.signal?.removeEventListener('abort', onAbort)
    // Parou no meio: solta a conexão.
    if (reader) reader.cancel().catch(() => { /* já parou */ })
  }
}

export interface StemDownloadOptions extends Omit<StemFetchOptions, 'onBytes'> {
  /** O que já chegou da faixa: nunca volta pra trás numa nova tentativa. */
  onProgress?(loaded: number): void
  retryDelaysMs?: readonly number[]
}

/** Espera `ms`, ou lança o erro do cancelar assim que o sinal abortar. */
function waitOrAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return }
    const onAbort = () => { clearTimeout(timer); reject(abortError()) }
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve() }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Repete `attempt` como as faixas (v1.4.27-fix, item 13, a lista das faixas): até 2 novas tentativas,
 * depois de 2 s e de 5 s, só quando `retryable(erro)`. O Cancelar (o sinal) nunca vira nova tentativa,
 * nem na espera; a última falha sobe pra quem chamou.
 */
export async function withRetries<T>(attempt: () => Promise<T>, o: { retryable(e: unknown): boolean; signal?: AbortSignal; retryDelaysMs?: readonly number[] }): Promise<T> {
  const delays = o.retryDelaysMs ?? STEM_RETRY_DELAYS_MS
  for (let n = 0; ; n++) {
    if (o.signal?.aborted) throw abortError()
    try {
      return await attempt()
    } catch (e) {
      if (o.signal?.aborted) throw abortError()
      if (isAbortError(e) || !o.retryable(e) || n >= delays.length) throw e
      console.warn(`[Biblioteca] não deu certo (${e instanceof Error ? e.message : String(e)}); nova tentativa em ${delays[n] / 1000} s`)
      await waitOrAbort(delays[n], o.signal)
    }
  }
}

/**
 * Baixa a faixa com até 2 novas tentativas (item 2): depois de 2 s e de 5 s, só quando vale repetir
 * (a rede, o prazo de 30 s sem byte, HTTP 408, 429 e 5xx). Outro 4xx falha na hora. O Cancelar
 * (o sinal) nunca vira nova tentativa, nem no meio da faixa nem na espera. O número que vai pro
 * `onProgress` conta o que chegou na tentativa atual e não volta pra trás: numa nova tentativa ele
 * fica parado até ela passar do que a anterior tinha mostrado.
 */
export async function downloadStem(url: string, o: StemDownloadOptions = {}): Promise<Blob> {
  const delays = o.retryDelaysMs ?? STEM_RETRY_DELAYS_MS
  let shown = 0
  const onBytes = (loaded: number) => {
    if (loaded <= shown) return
    shown = loaded
    o.onProgress?.(shown)
  }
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchStemOnce(url, { signal: o.signal, idleMs: o.idleMs, fetchImpl: o.fetchImpl, onBytes })
    } catch (e) {
      if (isAbortError(e) || !(e instanceof StemDownloadError) || !e.retry || attempt >= delays.length) throw e
      console.warn(`[Biblioteca] a faixa não desceu (${e.message}); nova tentativa em ${delays[attempt] / 1000} s`)
      await waitOrAbort(delays[attempt], o.signal)
    }
  }
}
