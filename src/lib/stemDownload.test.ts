// O baixar das faixas da Biblioteca (v1.4.27): a fila contínua (item 1).
import { describe, expect, it } from 'vitest'
import { isAbortError, runQueue } from './stemDownload'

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
