// A frase do andamento da Biblioteca muda no máximo 4 vezes por segundo, e a última sempre aparece
// (v1.4.27, item 5): antes ela mudava a cada pedaço que chegava e refazia a lista inteira.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PHRASE_INTERVAL_MS, createPhraseThrottle } from './phraseThrottle'

afterEach(() => { vi.useRealTimers() })

function watch() {
  vi.useFakeTimers()
  const shown: { at: number; text: string }[] = []
  const t = createPhraseThrottle((text) => shown.push({ at: Date.now(), text }))
  return { t, shown }
}

describe('a frase do andamento (item 5)', () => {
  it('no máximo 4 trocas por segundo, mesmo com um pedaço a cada 10 ms', async () => {
    expect(PHRASE_INTERVAL_MS).toBe(250)
    const { t, shown } = watch()
    const start = Date.now()
    for (let i = 0; i < 100; i++) {
      t.push(`Baixando ${i}`)
      await vi.advanceTimersByTimeAsync(10)
    }
    await vi.advanceTimersByTimeAsync(1_000)
    const firstSecond = shown.filter((s) => s.at - start < 1_000)
    expect(firstSecond.length).toBeLessThanOrEqual(4)
    for (let i = 1; i < shown.length; i++) expect(shown[i].at - shown[i - 1].at).toBeGreaterThanOrEqual(PHRASE_INTERVAL_MS)
    // A última sempre aparece.
    expect(shown.at(-1)?.text).toBe('Baixando 99')
  })

  it('a primeira aparece na hora; a última de uma rajada aparece no fim da janela', async () => {
    const { t, shown } = watch()
    t.push('Buscando')
    expect(shown.map((s) => s.text)).toEqual(['Buscando'])
    t.push('Baixando 1')
    t.push('Baixando 2')
    t.push('Guardando')
    expect(shown).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(PHRASE_INTERVAL_MS)
    expect(shown.map((s) => s.text)).toEqual(['Buscando', 'Guardando'])
    await vi.advanceTimersByTimeAsync(5_000)
    expect(shown).toHaveLength(2)
  })

  it('a mesma frase de novo não conta como troca', async () => {
    const { t, shown } = watch()
    t.push('A')
    t.push('B')
    t.push('A')
    await vi.advanceTimersByTimeAsync(1_000)
    expect(shown.map((s) => s.text)).toEqual(['A'])
  })

  it('depois de cancelar, a que estava esperando não aparece', async () => {
    const { t, shown } = watch()
    t.push('A')
    t.push('B')
    t.cancel()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(shown.map((s) => s.text)).toEqual(['A'])
  })
})
