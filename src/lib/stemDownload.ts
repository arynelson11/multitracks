// O baixar das faixas da Biblioteca na Nuvem (v1.4.27, relato do dono: no celular e no iPad "fica
// baixando devagar"). Aqui fica a fila das faixas de uma música, fora do hook, pra dar pra testar.

/** Quantas faixas descem ao mesmo tempo. */
export const STEM_PARALLEL = 4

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
